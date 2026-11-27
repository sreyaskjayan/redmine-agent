// Next.js loads .env itself; PORT is read by `next dev` / `next start`.
export const config = {
  // The session cookie is HTTPS-only unless explicitly disabled for local http development.
  cookieSecure: process.env.COOKIE_SECURE !== "false",
  llm: {
    baseURL: process.env.LLM_BASE_URL ?? "https://api.openai.com/v1",
    apiKey: process.env.LLM_API_KEY ?? "",
    model: process.env.LLM_MODEL ?? "",
  },
  redmineUrl: (process.env.REDMINE_URL ?? "").replace(/\/+$/, ""),
};
