import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { destroySession, getSession } from "./auth.js";
import { createRedmineClient, RedmineError, type RedmineClient } from "./redmine.js";

const PAGE_SIZE = 25;

const offset = z.coerce.number().int().min(0).default(0);
const projectId = z.coerce.number().int().positive().optional();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional();
const mine = z.enum(["true", "false"]).optional();

/** Read-only endpoint: validates the query, then calls Redmine as the signed-in user. */
function read<S extends z.ZodTypeAny>(schema: S, load: (redmine: RedmineClient, query: z.infer<S>) => Promise<object>) {
  return async (req: Request, res: Response) => {
    const session = getSession(req);
    if (!session) return res.status(401).json({ error: "Not signed in" });

    const query = schema.safeParse(req.query);
    if (!query.success) return res.status(400).json({ error: "Invalid filter" });

    try {
      const result = await load(createRedmineClient(session.apiKey), query.data);
      res.json({ ...result, limit: PAGE_SIZE });
    } catch (e) {
      if (e instanceof RedmineError && e.status === 401) {
        destroySession(req, res); // key was revoked or the account locked
        return res.status(401).json({ error: "Redmine no longer accepts your session. Sign in again." });
      }
      if (e instanceof RedmineError && (e.status === 403 || e.status === 404)) {
        return res.status(e.status).json({ error: "You do not have access to this, or it does not exist." });
      }
      console.error("read failed:", e instanceof Error ? e.message : e);
      res.status(502).json({ error: "Could not load data from Redmine" });
    }
  };
}

export const dataRouter = Router();

dataRouter.get(
  "/api/projects",
  read(z.object({ offset }), (redmine, q) => redmine.listProjects(PAGE_SIZE, q.offset)),
);

dataRouter.get(
  "/api/issues",
  read(
    z.object({ offset, project_id: projectId, status: z.enum(["open", "closed", "all"]).optional(), mine }),
    (redmine, { mine, ...q }) =>
      redmine.listIssues({ ...q, assigned_to_id: mine === "true" ? "me" : undefined, limit: PAGE_SIZE }),
  ),
);

dataRouter.get(
  "/api/time-entries",
  read(z.object({ offset, project_id: projectId, from: date, to: date, mine }), (redmine, { mine, ...q }) =>
    redmine.listTimeEntries({ ...q, user_id: mine === "true" ? "me" : undefined, limit: PAGE_SIZE }),
  ),
);
