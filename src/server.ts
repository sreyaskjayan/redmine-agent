import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { runAgent, type ChatMessage } from "./agent.js";
import { authRouter, destroySession, getSession } from "./auth.js";
import { config } from "./config.js";
import { dataRouter } from "./data.js";
import { RedmineError } from "./redmine.js";

const app = express();
app.use(express.json({ limit: "2mb" })); // history carries tool results, so allow more than the default

const webDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../web");
app.use(express.static(webDir));

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

app.use(authRouter);
app.use(dataRouter);

// Only user/assistant/tool messages are accepted from the client; the system prompt is server-owned.
const chatBody = z.object({
  messages: z.array(z.object({ role: z.enum(["user", "assistant", "tool"]) }).passthrough()).min(1),
  decisions: z.record(z.string(), z.boolean()).optional(),
});

// Runs as the signed-in user: the Redmine API key comes from the server-side session.
app.post("/api/chat", async (req, res) => {
  const session = getSession(req);
  if (!session) return res.status(401).json({ error: "Not signed in" });

  const body = chatBody.safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: "Invalid request body" });

  try {
    const result = await runAgent({
      messages: body.data.messages as ChatMessage[],
      decisions: body.data.decisions,
      redmineKey: session.apiKey,
    });
    res.json(result);
  } catch (e) {
    if (e instanceof RedmineError && (e.status === 401 || e.status === 403)) {
      destroySession(req, res); // key was revoked or the account locked
      return res.status(401).json({ error: "Redmine no longer accepts your session. Sign in again." });
    }
    console.error("chat failed:", e instanceof Error ? e.message : e);
    res.status(502).json({ error: e instanceof Error ? e.message : "Chat failed" });
  }
});

app.listen(config.port, () => {
  console.log(`redmine-agent listening on http://localhost:${config.port}`);
});
