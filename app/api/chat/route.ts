import { z } from "zod";
import { pendingActions, runAgent } from "@/lib/agent";
import type { ChatEvent } from "@/lib/chat-events";
import { appendMessage, createConversation, getConversation, getMessages, titleFrom } from "@/lib/conversations";
import { RedmineError } from "@/lib/redmine";
import { forgetSession, getSession } from "@/lib/session";

// The server owns the history: the client sends only its new message or its approve/decline decisions.
const chatBody = z
  .object({
    conversationId: z.string().uuid().optional(),
    message: z.string().trim().min(1).max(8000).optional(),
    decisions: z.record(z.string(), z.boolean()).optional(),
  })
  .refine((b) => Boolean(b.message) !== Boolean(b.decisions), "Send either a message or decisions");

// One run at a time per conversation, so two tabs cannot interleave messages.
const g = globalThis as typeof globalThis & { __redmineAgentRuns?: Set<string> };
const running = (g.__redmineAgentRuns ??= new Set());

const error = (status: number, message: string) => Response.json({ error: message }, { status });

// Runs as the signed-in user: the Redmine API key comes from the server-side session.
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return error(401, "Not signed in");

  const parsed = chatBody.safeParse(await req.json().catch(() => undefined));
  if (!parsed.success) return error(400, "Invalid request body");
  const body = parsed.data;

  let conversation = body.conversationId ? getConversation(body.conversationId, session.user.id) : undefined;
  if (body.conversationId && !conversation) return error(404, "Conversation not found");

  const history = conversation ? getMessages(conversation.id) : [];
  const pending = pendingActions(history);
  if (body.message && pending.length) return error(409, "Approve or decline the pending action first");
  if (body.decisions && !pending.length) return error(409, "Nothing is waiting for a decision");

  conversation ??= createConversation(session.user.id, titleFrom(body.message ?? ""));
  const conv = conversation;
  if (running.has(conv.id)) return error(409, "This conversation is already running");
  running.add(conv.id);

  const encoder = new TextEncoder();
  let open = true;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      // The run keeps going if the browser goes away, so every message still gets stored.
      const send = (event: ChatEvent) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          open = false;
        }
      };

      try {
        send({ type: "conversation", id: conv.id, title: conv.title });
        const messages = [...history];
        if (body.message) {
          const user = { role: "user" as const, content: body.message };
          appendMessage(conv.id, user);
          messages.push(user);
          send({ type: "message", message: user });
        }

        for await (const event of runAgent({ messages, decisions: body.decisions, redmineKey: session.apiKey })) {
          if (event.type === "message") appendMessage(conv.id, event.message);
          send(event);
        }
        send({ type: "done" });
      } catch (e) {
        if (e instanceof RedmineError && (e.status === 401 || e.status === 403)) {
          await forgetSession().catch(() => {}); // key was revoked or the account locked
          send({ type: "error", error: "Redmine no longer accepts your session. Sign in again.", signedOut: true });
        } else {
          console.error("chat failed:", e instanceof Error ? e.message : e);
          send({ type: "error", error: e instanceof Error ? e.message : "Chat failed" });
        }
      } finally {
        running.delete(conv.id);
        if (open) controller.close();
      }
    },
    cancel() {
      open = false;
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no", // keep nginx from buffering the stream
    },
  });
}
