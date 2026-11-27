import type { AgentEvent } from "./agent";

/** One line of the /api/chat response (newline-delimited JSON). */
export type ChatEvent =
  | { type: "conversation"; id: string; title: string }
  | AgentEvent
  | { type: "error"; error: string; signedOut?: boolean }
  | { type: "done" };
