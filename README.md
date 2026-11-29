# Redmine Agent

An AI assistant for people who already use [Redmine](https://www.redmine.org/). Connect this self-hosted web app to your existing Redmine instance, and users can sign in with their current accounts. They can ask about projects, issues and logged time in plain language, or have the assistant create issues and log time. Every change needs the user's approval before it runs.

This app works alongside Redmine and doesn't replace it. You still manage users and projects in Redmine.

It works with OpenAI-compatible chat completions endpoints that support streaming and tool calling.

## Features

- **Chat with Redmine:** streamed replies show each tool call as it happens.
- **Approve every change:** creating an issue or logging time pauses the chat and shows the exact values, with Approve and Decline buttons.
- **Your Redmine permissions:** each request uses the signed-in user's own API key, so there is no shared admin account.
- **Saved chats:** conversations are stored in SQLite. You can reopen them later, even if an action is still waiting for approval.
- **Browse without AI:** view projects, issues and logged time, with filters for issues and time entries. These pages don't call the LLM.
- **Choice of model:** change the endpoint, API key and model in `.env`.

Example prompts:

- "What issues are assigned to me?"
- "How much time did I log last week?"
- "Log 2 hours of development on issue #123 for yesterday"

## What you can do

| | View | Create |
| --- | :---: | :---: |
| Projects | Yes | No |
| Issues | Yes | Yes |
| Logged time | Yes | Yes |
| User accounts | No | No |

You can view projects, issues and logged time on their own pages or through chat. Creating issues and logging time is only available through chat. What you can see and do also depends on your Redmine permissions.

## Getting started

### Requirements

- Node.js 22.13 or later on the 22.x line, or 24 or later. Chat history uses the built-in `node:sqlite` module.
- An existing Redmine instance that the app's server can reach, with its REST API enabled under **Administration → Settings → API** (a Redmine administrator can do this)
- An existing Redmine account for each user
- An OpenAI-compatible LLM endpoint and a model that supports tool calling

### Install

```bash
git clone https://github.com/sreyaskjayan/redmine-agent.git
cd redmine-agent
npm install
cp .env.example .env
```

Edit `.env` and set at least `REDMINE_URL`, `LLM_MODEL` and, if your provider needs one, `LLM_API_KEY`. For local development over plain HTTP, also set `COOKIE_SECURE=false`.

```bash
npm run dev
```

Open <http://localhost:3000> and sign in with your Redmine username and password, or with a Redmine API key. Accounts with two-factor authentication must use an API key, which you can find on Redmine's **My account** page.

### Run in production

```bash
npm run build
npm start
```

Serve the app over HTTPS and leave `COOKIE_SECURE=true`. If you use a reverse proxy, make sure it doesn't buffer responses, or chat replies won't stream. The app already sends `X-Accel-Buffering: no` for nginx.

Keep the SQLite database on persistent storage. `GET /api/health` returns `{"ok":true}` when the app is running, but doesn't check Redmine, the LLM or the database.

## Configuration

Set these in `.env`:

| Variable | Default | Description |
| --- | --- | --- |
| `REDMINE_URL` | None (required) | Base URL of your Redmine instance |
| `LLM_MODEL` | None (required for chat) | Model name, as your provider spells it. `.env.example` uses `gpt-4.1`. |
| `LLM_API_KEY` | Empty | API key for the LLM endpoint |
| `LLM_BASE_URL` | `https://api.openai.com/v1` | Base URL of the OpenAI-compatible endpoint |
| `DATABASE_PATH` | `./data/redmine-agent.db` | SQLite file for chat history, created on first use |
| `COOKIE_SECURE` | `true` | Limits the session cookie to HTTPS. Set to `false` only for local development over HTTP. |

The default port is 3000. Next.js **doesn't read `PORT` from `.env`**, so pass the port on the command line or set `PORT` in your shell or process manager:

```bash
npm run dev -- -p 4000
npm start -- -p 4000
```

## How it works

```mermaid
flowchart LR
    Browser -->|message or decision| Chat["/api/chat"]
    Chat -->|NDJSON stream| Browser
    Chat <--> Agent[Agent loop]
    Chat <--> DB[(SQLite)]
    Agent <--> LLM[LLM endpoint]
    Agent <--> MCP[In-process MCP server]
    MCP <-->|user's API key| Redmine[Redmine REST API]
```

1. The browser sends a new message or an approval decision. The server loads the conversation history from SQLite.
2. The agent sends the conversation and the available tools to the LLM, and streams the reply to the browser.
3. Read-only tools run straight away through an in-process [Model Context Protocol](https://modelcontextprotocol.io/) (MCP) server. The MCP server isn't exposed over the network.
4. If the model calls a tool that makes changes, the server pauses until you approve or decline it. This check is in the server code and doesn't rely on the model asking first.
5. The agent continues until it has an answer, needs your approval or reaches the limit of 10 steps per run.

### Tools

| Tool | What it does | Needs approval |
| --- | --- | :---: |
| `get_current_user` | Gets the signed-in Redmine user | No |
| `list_projects` | Lists projects the user can access | No |
| `list_issues` | Lists issues by project, status or assignee | No |
| `get_issue` | Gets an issue's details and recent comments | No |
| `list_time_entries` | Lists time entries by project, issue, user or date | No |
| `get_lookups` | Gets trackers, activities, priorities and statuses | No |
| `create_issue` | Creates an issue | **Yes** |
| `log_time` | Logs time on an issue or project | **Yes** |

To add a tool, add its Redmine call to `lib/redmine.ts` and register it in `lib/mcp/redmine-server.ts`. **If it changes data, also add its name to `WRITE_TOOLS`; otherwise, it will run without approval.** For the chat UI, add its labels to `TOOL_LABELS` and, if it needs approval, `ACTION_TITLES` in `app/(app)/chat/chat.tsx`.

## Security and privacy

- **Credentials:** the app sends passwords to Redmine to verify them and doesn't store them. API keys are kept in server memory and aren't sent to the LLM. Use HTTPS for both the app and Redmine.
- **Sessions:** sessions last up to 8 hours. Their cookies are `HttpOnly` and `SameSite=Strict`, and are `Secure` by default.
- **Sign-in limits:** the app allows 5 attempts per 15 minutes before blocking more; a successful sign-in resets the count. Password attempts are counted by username. API key attempts are counted by the reported client address, which can be spoofed, so add rate limiting at your reverse proxy if the app is public.
- **Data sent to the LLM:** your chat messages, your Redmine name and login, and tool results go to the configured endpoint. Tool results can include issue descriptions, comments and time entries. Choose a provider you trust with this data, or host the model yourself.
- **Chat history:** conversations, including tool results, are stored unencrypted in SQLite. The app only shows users their own chats, but anyone who can read the database file can read them all. Restrict access to the file and its backups.

## Limitations

- Run only one instance. Sessions, sign-in limits and the lock that prevents simultaneous runs in a chat are all kept in memory. Restarting the app signs everyone out, but doesn't delete saved chats.
- The app can't currently create users or projects. Use Redmine for both.
- It also can't edit or delete existing issues or time entries.
- Conversations are sent to the model in full, so very long chats can exceed its context window. If that happens, start a new chat.

## Development

| Command | Description |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run build` | Create a production build |
| `npm start` | Serve the production build |
| `npm run typecheck` | Check types without generating files |

```text
app/
  (app)/              Signed-in pages: chat, projects, issues and time
  api/                API routes for chat, conversations, sign-in and health
  login/              Sign-in page
components/           Shared UI: sidebar, filters and tables
lib/
  agent.ts            Agent loop and approvals
  mcp/                Redmine MCP server and tool definitions
  redmine.ts          Redmine REST client
  llm.ts              LLM client
  session.ts          Sessions and sign-in limits
  db.ts               SQLite connection and schema
  conversations.ts    Chat history queries
  data.ts             Data loading for the browse pages
  config.ts           Most environment settings
```

Built with Next.js, React, TypeScript, Tailwind CSS, the MCP TypeScript SDK, the OpenAI Node SDK, Zod and SQLite.
