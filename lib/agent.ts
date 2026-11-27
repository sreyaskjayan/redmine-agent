import { randomUUID } from "node:crypto";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type OpenAI from "openai";
import { llm, MODEL } from "./llm";
import { createRedmineClient } from "./redmine";
import { createRedmineMcpServer, WRITE_TOOLS } from "./mcp/redmine-server";

export type ChatMessage = OpenAI.Chat.Completions.ChatCompletionMessageParam;

/** A write tool call waiting for the user's approval. */
export interface PendingAction {
  id: string;
  name: string;
  args: unknown;
}

/** What a run reports while it works. Every `message` is new and belongs at the end of the conversation. */
export type AgentEvent =
  | { type: "message"; message: ChatMessage }
  | { type: "delta"; text: string }
  | { type: "pending"; actions: PendingAction[] };

const MAX_STEPS = 10;

function systemPrompt(user: { name: string; login: string }) {
  return `You are an assistant for Redmine project management. You are acting for ${user.name} (login: ${user.login}). Today is ${new Date().toISOString().slice(0, 10)}.

You can view projects, issues and logged time, create issues, and log time on new or existing issues.
- Use the tools for every fact about Redmine; never invent ids, hours or issues.
- Resolve names to ids first: list_projects for projects, get_lookups for trackers, activities, priorities and statuses.
- To log time on a new issue, call create_issue first, then log_time with the returned issue id.
- Resolve relative dates ("yesterday", "last week") from today's date and pass them as YYYY-MM-DD.
- If a required detail is ambiguous or missing (which project, how many hours), ask the user instead of guessing.
- Write actions are shown to the user for approval before they run. Do not ask for confirmation in text yourself.
- Keep answers short; use lists for several issues or time entries.`;
}

/** Opens an in-process MCP server+client pair whose Redmine calls run as the owner of `apiKey`. */
async function openRedmineTools(apiKey: string) {
  const redmine = createRedmineClient(apiKey);
  const user = await redmine.currentUser(); // also rejects an invalid key early
  const server = createRedmineMcpServer(redmine);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "redmine-agent", version: "0.1.0" });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

  const { tools } = await client.listTools();
  const toolDefs: OpenAI.Chat.Completions.ChatCompletionTool[] = tools.map((t) => ({
    type: "function",
    function: { name: t.name, description: t.description, parameters: t.inputSchema as Record<string, unknown> },
  }));

  return { client, user, toolDefs, close: () => Promise.all([client.close(), server.close()]) };
}

/** Tool calls of the last assistant message that have no tool result yet. */
function unanswered(messages: ChatMessage[]) {
  const idx = messages.map((m) => m.role).lastIndexOf("assistant");
  const last = messages[idx];
  if (!last || last.role !== "assistant" || !last.tool_calls?.length) return [];
  const answered = new Set(messages.slice(idx + 1).flatMap((m) => (m.role === "tool" ? [m.tool_call_id] : [])));
  return last.tool_calls.flatMap((tc) => (tc.type === "function" && !answered.has(tc.id) ? [tc] : []));
}

function parseArgs(raw: string): unknown {
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    return undefined;
  }
}

/** Write calls in `messages` that still wait for an approve/decline decision. */
export function pendingActions(messages: ChatMessage[]): PendingAction[] {
  return unanswered(messages).flatMap((tc) => {
    const args = parseArgs(tc.function.arguments);
    return WRITE_TOOLS.has(tc.function.name) && args !== undefined ? [{ id: tc.id, name: tc.function.name, args }] : [];
  });
}

/** One streamed model turn: yields text as it arrives, then the complete assistant message. */
async function* complete(
  messages: ChatMessage[],
  tools: OpenAI.Chat.Completions.ChatCompletionTool[],
): AsyncGenerator<AgentEvent, OpenAI.Chat.Completions.ChatCompletionAssistantMessageParam> {
  const stream = await llm.chat.completions.create({ model: MODEL, messages, tools, stream: true });
  let content = "";
  const calls: { id: string; name: string; args: string }[] = [];

  for await (const chunk of stream) {
    const delta = chunk.choices[0]?.delta;
    if (!delta) continue;
    if (delta.content) {
      content += delta.content;
      yield { type: "delta", text: delta.content };
    }
    // Tool calls arrive in fragments keyed by index; arguments are concatenated.
    for (const tc of delta.tool_calls ?? []) {
      const call = (calls[tc.index] ??= { id: "", name: "", args: "" });
      if (tc.id) call.id = tc.id;
      if (tc.function?.name && !call.name) call.name = tc.function.name;
      if (tc.function?.arguments) call.args += tc.function.arguments;
    }
  }

  const toolCalls = calls.filter(Boolean).map((c) => ({
    id: c.id || `call_${randomUUID()}`, // some compatible providers omit ids
    type: "function" as const,
    function: { name: c.name, arguments: c.args },
  }));
  // Keep only portable fields; provider-specific extras can be rejected when sent back.
  return { role: "assistant", content: content || null, ...(toolCalls.length ? { tool_calls: toolCalls } : {}) };
}

/**
 * Runs the tool loop on top of `messages` (the stored conversation, without the system prompt).
 * Yields each new message as soon as it exists, so the caller can store it, and stops early with
 * a `pending` event when write calls need the user's decision.
 * `decisions` maps a pending write call id to approve (true) / decline (false).
 */
export async function* runAgent(opts: {
  messages: ChatMessage[];
  redmineKey: string;
  decisions?: Record<string, boolean>;
}): AsyncGenerator<AgentEvent> {
  if (!MODEL) throw new Error("LLM_MODEL is not set");
  const { client, user, toolDefs, close } = await openRedmineTools(opts.redmineKey);
  const messages = [...opts.messages];
  const decisions = opts.decisions ?? {};

  function add(message: ChatMessage): AgentEvent {
    messages.push(message);
    return { type: "message", message };
  }
  const toolResult = (tool_call_id: string, content: string): ChatMessage => ({ role: "tool", tool_call_id, content });

  try {
    for (let step = 0; step < MAX_STEPS; step++) {
      const todo = unanswered(messages);

      if (todo.length) {
        const awaiting: PendingAction[] = [];
        for (const tc of todo) {
          const { name, arguments: raw } = tc.function;
          const args = parseArgs(raw);
          if (args === undefined) {
            yield add(toolResult(tc.id, "Invalid JSON in tool arguments."));
          } else if (WRITE_TOOLS.has(name) && decisions[tc.id] === undefined) {
            awaiting.push({ id: tc.id, name, args });
          } else if (WRITE_TOOLS.has(name) && decisions[tc.id] === false) {
            yield add(toolResult(tc.id, "The user declined this action. Do not retry it."));
          } else {
            const res = await client.callTool({ name, arguments: args as Record<string, unknown> });
            const text = (res.content as { type: string; text?: string }[]).map((c) => c.text ?? "").join("\n");
            yield add(toolResult(tc.id, res.isError ? `Error: ${text}` : text));
          }
        }
        if (awaiting.length) {
          yield { type: "pending", actions: awaiting };
          return;
        }
        continue;
      }

      const msg = yield* complete([{ role: "system", content: systemPrompt(user) }, ...messages], toolDefs);
      yield add(msg);
      if (!msg.tool_calls?.length) return;
    }
    yield add({ role: "assistant", content: "I stopped after too many steps. Please try a more specific request." });
  } finally {
    await close();
  }
}
