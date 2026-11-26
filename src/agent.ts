import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type OpenAI from "openai";
import { llm, MODEL } from "./llm.js";
import { createRedmineClient } from "./redmine.js";
import { createRedmineMcpServer, WRITE_TOOLS } from "./mcp/redmine-server.js";

export type ChatMessage = OpenAI.Chat.Completions.ChatCompletionMessageParam;

/** A write tool call waiting for the user's approval. */
export interface PendingAction {
  id: string;
  name: string;
  args: unknown;
}

export interface AgentResult {
  /** Full conversation (without the system prompt). The client sends it back with the next request. */
  messages: ChatMessage[];
  /** Final assistant text. Absent when the run paused for confirmation. */
  reply?: string;
  /** Write calls that need approve/decline decisions before the run can continue. */
  pending?: PendingAction[];
}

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

/**
 * Runs the tool loop. Stateless: all state lives in `messages`.
 * `decisions` maps a pending write call id to approve (true) / decline (false).
 */
export async function runAgent(opts: {
  messages: ChatMessage[];
  redmineKey: string;
  decisions?: Record<string, boolean>;
}): Promise<AgentResult> {
  if (!MODEL) throw new Error("LLM_MODEL is not set");
  const { client, user, toolDefs, close } = await openRedmineTools(opts.redmineKey);
  const messages = [...opts.messages];
  const decisions = opts.decisions ?? {};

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
            messages.push(toolResult(tc.id, "Invalid JSON in tool arguments."));
          } else if (WRITE_TOOLS.has(name) && decisions[tc.id] === undefined) {
            awaiting.push({ id: tc.id, name, args });
          } else if (WRITE_TOOLS.has(name) && decisions[tc.id] === false) {
            messages.push(toolResult(tc.id, "The user declined this action. Do not retry it."));
          } else {
            const res = await client.callTool({ name, arguments: args as Record<string, unknown> });
            const text = (res.content as { type: string; text?: string }[]).map((c) => c.text ?? "").join("\n");
            messages.push(toolResult(tc.id, res.isError ? `Error: ${text}` : text));
          }
        }
        if (awaiting.length) return { messages, pending: awaiting };
        continue;
      }

      const completion = await llm.chat.completions.create({
        model: MODEL,
        messages: [{ role: "system", content: systemPrompt(user) }, ...messages],
        tools: toolDefs,
      });
      const msg = completion.choices[0].message;
      // Keep only portable fields; provider-specific extras can be rejected when sent back.
      messages.push({
        role: "assistant",
        content: msg.content,
        ...(msg.tool_calls?.length ? { tool_calls: msg.tool_calls } : {}),
      });
      if (!msg.tool_calls?.length) return { messages, reply: msg.content ?? "" };
    }
    return { messages, reply: "I stopped after too many steps. Please try a more specific request." };
  } finally {
    await close();
  }
}
