import { redirect } from "next/navigation";
import { z } from "zod";
import { createRedmineClient, RedmineError, type RedmineClient } from "./redmine";
import { forgetSession, requireSession } from "./session";

export const PAGE_SIZE = 25;

const offset = z.coerce.number().int().min(0).default(0);
const projectId = z.coerce.number().int().positive().optional();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional();
const mine = z.enum(["true", "false"]).optional();

export const projectsQuery = z.object({ offset });
export const issuesQuery = z.object({
  offset,
  project_id: projectId,
  status: z.enum(["open", "closed", "all"]).optional(),
  mine,
});
export const timeQuery = z.object({ offset, project_id: projectId, from: date, to: date, mine });

export type SearchParams = Record<string, string | string[] | undefined>;

export type ViewResult<Q, T> = { query: Q; data: T; error?: undefined } | { query?: Q; data?: undefined; error: string };

/** Read-only page data: validates the URL query, then calls Redmine as the signed-in user. */
export async function loadView<S extends z.ZodTypeAny, T>(
  schema: S,
  searchParams: SearchParams,
  load: (redmine: RedmineClient, query: z.infer<S>) => Promise<T>,
): Promise<ViewResult<z.infer<S>, T>> {
  const session = await requireSession();

  const query = schema.safeParse(searchParams);
  if (!query.success) return { error: "Invalid filter" };

  try {
    return { query: query.data, data: await load(createRedmineClient(session.apiKey), query.data) };
  } catch (e) {
    if (e instanceof RedmineError && (e.status === 403 || e.status === 404)) {
      return { query: query.data, error: "You do not have access to this, or it does not exist." };
    }
    if (!(e instanceof RedmineError && e.status === 401)) {
      console.error("read failed:", e instanceof Error ? e.message : e);
      return { query: query.data, error: "Could not load data from Redmine" };
    }
  }
  // 401: the key was revoked or the account locked. redirect() throws, so it stays outside the try.
  await forgetSession();
  redirect("/login");
}

export const loadProjects = (sp: SearchParams) =>
  loadView(projectsQuery, sp, (redmine, q) => redmine.listProjects(PAGE_SIZE, q.offset));

export const loadIssues = (sp: SearchParams) =>
  loadView(issuesQuery, sp, (redmine, { mine, ...q }) =>
    redmine.listIssues({ ...q, assigned_to_id: mine === "true" ? "me" : undefined, limit: PAGE_SIZE }),
  );

export const loadTimeEntries = (sp: SearchParams) =>
  loadView(timeQuery, sp, (redmine, { mine, ...q }) =>
    redmine.listTimeEntries({ ...q, user_id: mine === "true" ? "me" : undefined, limit: PAGE_SIZE }),
  );
