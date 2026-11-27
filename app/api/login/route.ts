import { z } from "zod";
import { createRedmineClient, loginWithPassword, RedmineError } from "@/lib/redmine";
import { clearAttempts, createSession, tooManyAttempts } from "@/lib/session";

const loginBody = z.union([
  z.object({ username: z.string().trim().min(1), password: z.string().min(1) }),
  z.object({ apiKey: z.string().trim().min(1) }),
]);

/**
 * Rate-limit bucket. Next only fills x-forwarded-for when the client did not send one, so the
 * address can be spoofed: password attempts are counted per username alone so rotating the
 * header cannot bypass the limit. API-key attempts fall back to the reported address.
 */
function limitKey(req: Request, creds: z.infer<typeof loginBody>) {
  if ("username" in creds) return `user|${creds.username.toLowerCase()}`;
  return `key|${req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? ""}`;
}

export async function POST(req: Request) {
  const body = loginBody.safeParse(await req.json().catch(() => undefined));
  if (!body.success) return Response.json({ error: "Enter a username and password, or an API key" }, { status: 400 });
  const creds = body.data;

  const key = limitKey(req, creds);
  if (tooManyAttempts(key)) {
    return Response.json({ error: "Too many failed attempts. Try again in 15 minutes." }, { status: 429 });
  }

  try {
    const { apiKey, user } =
      "username" in creds
        ? await loginWithPassword(creds.username, creds.password)
        : { apiKey: creds.apiKey, user: await createRedmineClient(creds.apiKey).currentUser() };

    clearAttempts(key);
    await createSession(apiKey, user);
    return Response.json({ user });
  } catch (e) {
    if (e instanceof RedmineError && e.status === 401) {
      return Response.json({ error: "Redmine rejected these credentials" }, { status: 401 });
    }
    if (e instanceof RedmineError && e.status === 403) {
      return Response.json({ error: e.message }, { status: 403 });
    }
    console.error("login failed:", e instanceof Error ? e.message : e);
    return Response.json({ error: "Could not verify the login with Redmine" }, { status: 502 });
  }
}
