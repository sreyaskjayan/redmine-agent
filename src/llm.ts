import OpenAI from "openai";
import { config } from "./config.js";

// Provider-agnostic client: any OpenAI-compatible endpoint works by changing the .env values.
export const llm = new OpenAI({
  baseURL: config.llm.baseURL,
  apiKey: config.llm.apiKey || "not-set",
});

export const MODEL = config.llm.model;
