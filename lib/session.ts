import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { config } from "./config";
import type { RedmineUser } from "./redmine";

export interface Session {
  apiKey: string;
  user: RedmineUser;
  expiresAt: number;
}

const COOKIE = "sid";
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;

interface Store {
  sessions: Map<string, Session>;
  attempts: Map<string, { count: number; resetAt: number }>;
}

// In memory: a restart signs everyone out, and running several instances would need a shared store.
// Kept on globalThis so dev-mode module reloads do not wipe it.
const g = globalThis as typeof globalThis & { __redmineAgentStore?: Store };
const store = (g.__redmineAgentStore ??= createStore());

function createStore(): Store {
  const s: Store = { sessions: new Map(), attempts: new Map() };
  setInterval(() => {
    const now = Date.now();
    for (const [id, x] of s.sessions) if (x.expiresAt <= now) s.sessions.delete(id);
    for (const [key, a] of s.attempts) if (a.resetAt <= now) s.attempts.delete(key);
  }, 60_000).unref();
  return s;
}

const cookieOptions = { httpOnly: true, sameSite: "strict", secure: config.cookieSecure, path: "/" } as const;

async function sessionId() {
  return (await cookies()).get(COOKIE)?.value;
}

export async function getSession(): Promise<Session | undefined> {
  const id = await sessionId();
  const session = id ? store.sessions.get(id) : undefined;
  return session && session.expiresAt > Date.now() ? session : undefined;
}

/** For pages: the signed-in session, or a redirect to the login page. */
export async function requireSession(): Promise<Session> {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

/**
 * Drops the session on the server. Server Components cannot change cookies, so the stale
 * cookie stays in the browser until the next sign-in replaces it; it no longer matches anything.
 */
export async function forgetSession() {
  const id = await sessionId();
  if (id) store.sessions.delete(id);
}

/** Route handlers only: drops the session and clears the cookie. */
export async function destroySession() {
  await forgetSession();
  (await cookies()).set(COOKIE, "", { ...cookieOptions, maxAge: 0 });
}

/** Route handlers only. Never reuses an earlier session id. */
export async function createSession(apiKey: string, user: RedmineUser) {
  await forgetSession();
  const id = randomBytes(32).toString("base64url");
  store.sessions.set(id, { apiKey, user, expiresAt: Date.now() + SESSION_TTL_MS });
  (await cookies()).set(COOKIE, id, { ...cookieOptions, maxAge: SESSION_TTL_MS / 1000 });
}

/** Counts an attempt before it is verified, so parallel requests cannot slip past the limit. */
export function tooManyAttempts(key: string) {
  const now = Date.now();
  let entry = store.attempts.get(key);
  if (!entry || entry.resetAt <= now) store.attempts.set(key, (entry = { count: 0, resetAt: now + ATTEMPT_WINDOW_MS }));
  return ++entry.count > MAX_ATTEMPTS;
}

export function clearAttempts(key: string) {
  store.attempts.delete(key);
}
