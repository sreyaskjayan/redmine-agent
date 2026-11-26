import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { RedmineError, type RedmineClient } from "../redmine.js";

const projectRef = z.union([z.string(), z.number()]).describe("Project id or identifier (slug)");
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");

/** Names of tools that change data in Redmine; the agent asks the user to confirm before running these. */
export const WRITE_TOOLS = new Set(["create_issue", "log_time"]);

/** Builds an MCP server whose tools all run as the user that owns `redmine`. */
export function createRedmineMcpServer(redmine: RedmineClient) {
  const server = new McpServer({ name: "redmine", version: "0.1.0" });

  // Wraps a handler: JSON result on success, readable error (so the model can self-correct) on failure.
  const run = <A>(fn: (args: A) => Promise<unknown>) => async (args: A) => {
    try {
      return { content: [{ type: "text" as const, text: JSON.stringify(await fn(args)) }] };
    } catch (e) {
      const msg = e instanceof RedmineError || e instanceof Error ? e.message : String(e);
      return { isError: true, content: [{ type: "text" as const, text: msg }] };
    }
  };
  const readOnly = { readOnlyHint: true };

  server.registerTool(
    "get_current_user",
    { description: "Get the Redmine user the requests run as.", inputSchema: {}, annotations: readOnly },
    run(() => redmine.currentUser()),
  );

  server.registerTool(
    "list_projects",
    {
      description: "List projects the user can access.",
      inputSchema: { limit: z.number().int().min(1).max(100).optional(), offset: z.number().int().min(0).optional() },
      annotations: readOnly,
    },
    run((a) => redmine.listProjects(a.limit, a.offset)),
  );

  server.registerTool(
    "list_issues",
    {
      description: "List issues, newest activity first. Defaults to open issues across all projects.",
      inputSchema: {
        project_id: projectRef.optional(),
        status: z.enum(["open", "closed", "all"]).optional(),
        assigned_to_id: z.union([z.number(), z.literal("me")]).optional(),
        limit: z.number().int().min(1).max(100).optional(),
        offset: z.number().int().min(0).optional(),
      },
      annotations: readOnly,
    },
    run((a) => redmine.listIssues(a)),
  );

  server.registerTool(
    "get_issue",
    {
      description: "Get one issue with description, spent/estimated hours and the latest comments.",
      inputSchema: { issue_id: z.number().int() },
      annotations: readOnly,
    },
    run((a) => redmine.getIssue(a.issue_id)),
  );

  server.registerTool(
    "list_time_entries",
    {
      description: "List logged time entries, filtered by project, issue, user and/or date range.",
      inputSchema: {
        project_id: projectRef.optional(),
        issue_id: z.number().int().optional(),
        user_id: z.union([z.number(), z.literal("me")]).optional(),
        from: date.optional(),
        to: date.optional(),
        limit: z.number().int().min(1).max(100).optional(),
        offset: z.number().int().min(0).optional(),
      },
      annotations: readOnly,
    },
    run((a) => redmine.listTimeEntries(a)),
  );

  server.registerTool(
    "get_lookups",
    {
      description:
        "Get ids and names of trackers, time entry activities, issue priorities and statuses. Call before create_issue or log_time to resolve names to ids.",
      inputSchema: {},
      annotations: readOnly,
    },
    run(() => redmine.getLookups()),
  );

  server.registerTool(
    "create_issue",
    {
      description: "Create a new issue in a project. Returns the created issue including its id.",
      inputSchema: {
        project_id: projectRef,
        subject: z.string().min(1),
        tracker_id: z.number().int().optional(),
        description: z.string().optional(),
        priority_id: z.number().int().optional(),
        assigned_to_id: z.number().int().optional(),
      },
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    run((a) => redmine.createIssue(a)),
  );

  server.registerTool(
    "log_time",
    {
      description:
        "Log time on an existing issue (issue_id) or directly on a project (project_id). To log time on a new issue, call create_issue first and use its id.",
      inputSchema: {
        issue_id: z.number().int().optional(),
        project_id: projectRef.optional(),
        hours: z.number().positive().max(24),
        activity_id: z.number().int().optional(),
        spent_on: date.optional().describe("Defaults to today"),
        comments: z.string().max(255).optional(),
      },
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    run((a) => redmine.logTime(a)),
  );

  return server;
}
