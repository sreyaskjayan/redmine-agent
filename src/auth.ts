import { randomBytes } from "node:crypto";
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { config } from "./config.js";
import { createRedmineClient, loginWithPassword, RedmineError, type RedmineUser } from "./redmine.js";

export interface Session {
  apiKey: string;
  user: RedmineUser;
  expiresAt: number;
}

const COOKIE = "sid";
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;

// In memory: a restart signs everyone out, and running several instances would need a shared store.
const sessions = new Map<string, Session>();
const attempts = new Map<string, { count: number; resetAt: number }>();

setInterval(() => {
  const now = Date.now();
  for (const [id, s] of sessions) if (s.expiresAt <= now) sessions.delete(id);
  for (const [key, a] of attempts) if (a.resetAt <= now) attempts.delete(key);
}, 60_000).unref();

const cookieOptions = { httpOnly: true, sameSite: "strict", secure: config.cookieSecure, path: "/" } as const;

function sessionId(req: Request) {
  const prefix = `${COOKIE}=`;
  const pair = req.headers.cookie?.split(";").map((c) => c.trim()).find((c) => c.startsWith(prefix));
  return pair?.slice(prefix.length);
}

export function getSession(req: Request): Session | undefined {
  const id = sessionId(req);
  const session = id ? sessions.get(id) : undefined;
  return session && session.expiresAt > Date.now() ? session : undefined;
}

export function destroySession(req: Request, res: Response) {
  const id = sessionId(req);
  if (id) sessions.delete(id);
  res.clearCookie(COOKIE, cookieOptions);
}

/** Counts an attempt before it is verified, so parallel requests cannot slip past the limit. */
function tooManyAttempts(key: string) {
  const now = Date.now();
  let entry = attempts.get(key);
  if (!entry || entry.resetAt <= now) attempts.set(key, (entry = { count: 0, resetAt: now + ATTEMPT_WINDOW_MS }));
  return ++entry.count > MAX_ATTEMPTS;
}

const loginBody = z.union([
  z.object({ username: z.string().trim().min(1), password: z.string().min(1) }),
  z.object({ apiKey: z.string().trim().min(1) }),
]);

export const authRouter = Router();

authRouter.post("/api/login", async (req, res) => {
  const body = loginBody.safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: "Enter a username and password, or an API key" });
  const creds = body.data;

  const limitKey = `${req.ip}|${"username" in creds ? creds.username.toLowerCase() : ""}`;
  if (tooManyAttempts(limitKey)) {
    return res.status(429).json({ error: "Too many failed attempts. Try again in 15 minutes." });
  }

  try {
    const { apiKey, user } =
      "username" in creds
        ? await loginWithPassword(creds.username, creds.password)
        : { apiKey: creds.apiKey, user: await createRedmineClient(creds.apiKey).currentUser() };

    attempts.delete(limitKey);
    destroySession(req, res); // never reuse an earlier session id
    const id = randomBytes(32).toString("base64url");
    sessions.set(id, { apiKey, user, expiresAt: Date.now() + SESSION_TTL_MS });
    res.cookie(COOKIE, id, { ...cookieOptions, maxAge: SESSION_TTL_MS });
    res.json({ user });
  } catch (e) {
    if (e instanceof RedmineError && e.status === 401) {
      return res.status(401).json({ error: "Redmine rejected these credentials" });
    }
    if (e instanceof RedmineError && e.status === 403) {
      return res.status(403).json({ error: e.message });
    }
    console.error("login failed:", e instanceof Error ? e.message : e);
    res.status(502).json({ error: "Could not verify the login with Redmine" });
  }
});

authRouter.post("/api/logout", (req, res) => {
  destroySession(req, res);
  res.json({ ok: true });
});

authRouter.get("/api/me", (req, res) => {
  const session = getSession(req);
  if (!session) return res.status(401).json({ error: "Not signed in" });
  res.json({ user: session.user });
});
