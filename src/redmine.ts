import { config } from "./config.js";

export class RedmineError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export interface RedmineUser {
  id: number;
  login: string;
  name: string;
}

const toUser = (u: any): RedmineUser => ({ id: u.id, login: u.login, name: `${u.firstname} ${u.lastname}` });

/**
 * Verifies a username and password against Redmine and returns that user's API key.
 * Redmine rejects password auth for accounts with two-factor authentication; those must sign in with an API key.
 */
export async function loginWithPassword(username: string, password: string, baseUrl = config.redmineUrl) {
  const basic = Buffer.from(`${username}:${password}`).toString("base64");
  const res = await fetch(`${baseUrl}/users/current.json`, {
    headers: { Authorization: `Basic ${basic}`, Accept: "application/json" },
  });
  if (!res.ok) throw new RedmineError(res.status, `Redmine ${res.status}: ${res.statusText}`);
  const { user } = (await res.json()) as { user: any };
  if (!user.api_key) {
    throw new RedmineError(403, "Redmine did not return an API key for this account. Sign in with an API key instead.");
  }
  return { apiKey: user.api_key as string, user: toUser(user) };
}

type Params = Record<string, string | number | undefined>;

const MAX_LIMIT = 100;

/** Redmine REST client bound to one user's API key, so every call runs with that user's permissions. */
export function createRedmineClient(apiKey: string, baseUrl = config.redmineUrl) {
  async function request<T>(method: "GET" | "POST", path: string, params?: Params, body?: unknown): Promise<T> {
    const url = new URL(`${baseUrl}${path}`);
    for (const [k, v] of Object.entries(params ?? {})) {
      if (v !== undefined && v !== "") url.searchParams.set(k, String(v));
    }
    const res = await fetch(url, {
      method,
      headers: {
        "X-Redmine-API-Key": apiKey,
        Accept: "application/json",
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      let detail = res.statusText;
      try {
        const err = (await res.json()) as { errors?: string[] };
        if (err.errors?.length) detail = err.errors.join("; ");
      } catch {}
      throw new RedmineError(res.status, `Redmine ${res.status}: ${detail}`);
    }
    return (await res.json()) as T;
  }

  const page = (limit = 25, offset = 0) => ({ limit: Math.min(limit, MAX_LIMIT), offset });

  return {
    async currentUser() {
      const { user } = await request<any>("GET", "/users/current.json");
      return toUser(user);
    },

    async listProjects(limit?: number, offset?: number) {
      const r = await request<any>("GET", "/projects.json", page(limit, offset));
      return {
        total: r.total_count as number,
        projects: r.projects.map((p: any) => ({
          id: p.id,
          identifier: p.identifier,
          name: p.name,
          description: p.description || undefined,
        })),
      };
    },

    async listIssues(f: {
      project_id?: string | number;
      status?: "open" | "closed" | "all";
      assigned_to_id?: number | "me";
      limit?: number;
      offset?: number;
    }) {
      const status_id = f.status === "closed" ? "closed" : f.status === "all" ? "*" : "open";
      const r = await request<any>("GET", "/issues.json", {
        project_id: f.project_id,
        status_id,
        assigned_to_id: f.assigned_to_id,
        sort: "updated_on:desc",
        ...page(f.limit, f.offset),
      });
      return { total: r.total_count as number, issues: r.issues.map(trimIssue) };
    },

    async getIssue(id: number) {
      const { issue } = await request<any>("GET", `/issues/${id}.json`, { include: "journals" });
      return {
        ...trimIssue(issue),
        description: issue.description || undefined,
        spent_hours: issue.spent_hours,
        estimated_hours: issue.estimated_hours,
        notes: (issue.journals ?? [])
          .filter((j: any) => j.notes)
          .slice(-5)
          .map((j: any) => ({ by: j.user?.name, at: j.created_on, notes: j.notes })),
      };
    },

    async listTimeEntries(f: {
      project_id?: string | number;
      issue_id?: number;
      user_id?: number | "me";
      from?: string;
      to?: string;
      limit?: number;
      offset?: number;
    }) {
      const r = await request<any>("GET", "/time_entries.json", { ...f, ...page(f.limit, f.offset) });
      const entries = r.time_entries.map((t: any) => ({
        id: t.id,
        date: t.spent_on,
        hours: t.hours,
        user: t.user?.name,
        project: t.project?.name,
        issue_id: t.issue?.id,
        activity: t.activity?.name,
        comments: t.comments || undefined,
      }));
      return {
        total: r.total_count as number,
        hours_on_page: entries.reduce((s: number, e: { hours: number }) => s + e.hours, 0),
        entries,
      };
    },

    async createIssue(i: {
      project_id: string | number;
      subject: string;
      tracker_id?: number;
      description?: string;
      priority_id?: number;
      assigned_to_id?: number;
    }) {
      const { issue } = await request<any>("POST", "/issues.json", undefined, { issue: i });
      return trimIssue(issue);
    },

    async logTime(t: {
      issue_id?: number;
      project_id?: string | number;
      hours: number;
      activity_id?: number;
      spent_on?: string;
      comments?: string;
    }) {
      if (!t.issue_id && !t.project_id) throw new Error("issue_id or project_id is required");
      const { time_entry: e } = await request<any>("POST", "/time_entries.json", undefined, { time_entry: t });
      return { id: e.id, date: e.spent_on, hours: e.hours, issue_id: e.issue?.id, project: e.project?.name, activity: e.activity?.name };
    },

    /** Ids the model needs to fill tracker_id / activity_id / priority_id / status. */
    async getLookups() {
      const [trackers, activities, priorities, statuses] = await Promise.all([
        request<any>("GET", "/trackers.json"),
        request<any>("GET", "/enumerations/time_entry_activities.json"),
        request<any>("GET", "/enumerations/issue_priorities.json"),
        request<any>("GET", "/issue_statuses.json"),
      ]);
      const pick = (xs: any[]) => xs.map((x) => ({ id: x.id, name: x.name }));
      return {
        trackers: pick(trackers.trackers),
        time_entry_activities: pick(activities.time_entry_activities),
        issue_priorities: pick(priorities.issue_priorities),
        issue_statuses: pick(statuses.issue_statuses),
      };
    },
  };
}

export type RedmineClient = ReturnType<typeof createRedmineClient>;

function trimIssue(i: any) {
  return {
    id: i.id,
    project: i.project?.name,
    tracker: i.tracker?.name,
    status: i.status?.name,
    priority: i.priority?.name,
    subject: i.subject,
    assigned_to: i.assigned_to?.name,
    done_ratio: i.done_ratio,
    updated_on: i.updated_on,
  };
}
