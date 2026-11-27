import { randomUUID } from "node:crypto";
import type { ChatMessage } from "./agent";
import { db } from "./db";

export interface Conversation {
  id: string;
  title: string;
  updatedAt: number;
}

const toConversation = (row: Record<string, unknown>): Conversation => ({
  id: String(row.id),
  title: String(row.title),
  updatedAt: Number(row.updated_at),
});

/** Short title from the first message; no model call. */
export function titleFrom(text: string) {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > 80 ? `${line.slice(0, 79)}…` : line || "New chat";
}

export function createConversation(userId: number, title: string): Conversation {
  const id = randomUUID();
  const now = Date.now();
  db()
    .prepare("INSERT INTO conversations (id, user_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)")
    .run(id, userId, title, now, now);
  return { id, title, updatedAt: now };
}

export function listConversations(userId: number, limit = 100): Conversation[] {
  return db()
    .prepare("SELECT id, title, updated_at FROM conversations WHERE user_id = ? ORDER BY updated_at DESC LIMIT ?")
    .all(userId, limit)
    .map(toConversation);
}

/** The conversation, only if it belongs to `userId`. */
export function getConversation(id: string, userId: number): Conversation | undefined {
  const row = db().prepare("SELECT id, title, updated_at FROM conversations WHERE id = ? AND user_id = ?").get(id, userId);
  return row ? toConversation(row) : undefined;
}

export function getMessages(conversationId: string): ChatMessage[] {
  return db()
    .prepare("SELECT data FROM messages WHERE conversation_id = ? ORDER BY id")
    .all(conversationId)
    .map((row) => JSON.parse(String(row.data)) as ChatMessage);
}

export function appendMessage(conversationId: string, message: ChatMessage) {
  const now = Date.now();
  db()
    .prepare("INSERT INTO messages (conversation_id, data, created_at) VALUES (?, ?, ?)")
    .run(conversationId, JSON.stringify(message), now);
  db().prepare("UPDATE conversations SET updated_at = ? WHERE id = ?").run(now, conversationId);
}

/** Deletes the conversation (and its messages) if it belongs to `userId`. */
export function deleteConversation(id: string, userId: number) {
  return db().prepare("DELETE FROM conversations WHERE id = ? AND user_id = ?").run(id, userId).changes > 0;
}
