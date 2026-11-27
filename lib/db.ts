import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

// All SQL lives here and in conversations.ts, so moving to Postgres later stays contained.

const g = globalThis as typeof globalThis & { __redmineAgentDb?: DatabaseSync };

/** Opened on first use (not at import), so `next build` never touches the database. */
export function db() {
  return (g.__redmineAgentDb ??= open());
}

function open() {
  const file = process.env.DATABASE_PATH || path.join(process.cwd(), "data", "redmine-agent.db");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const conn = new DatabaseSync(file);
  conn.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS conversations (
      id         TEXT PRIMARY KEY,
      user_id    INTEGER NOT NULL,          -- Redmine user id
      title      TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS conversations_user ON conversations (user_id, updated_at DESC);

    CREATE TABLE IF NOT EXISTS messages (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      conversation_id TEXT NOT NULL REFERENCES conversations (id) ON DELETE CASCADE,
      data            TEXT NOT NULL,        -- one chat message as JSON
      created_at      INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS messages_conversation ON messages (conversation_id, id);
  `);
  return conn;
}
