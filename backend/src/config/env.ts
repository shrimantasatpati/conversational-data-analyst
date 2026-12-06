import path from "node:path";
import dotenv from "dotenv";
import { z } from "zod";

dotenv.config({ path: path.resolve(process.cwd(), ".env") });
dotenv.config({ path: path.resolve(process.cwd(), "../.env") });

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  CORS_ORIGIN: z.string().default("http://localhost:5173"),
  DB_PATH: z.string().default("./data/banking.db"),
  LLM_PROVIDER: z.enum(["mock", "groq", "openai", "gemini"]).default("mock"),
  LLM_API_KEY: z.string().optional().default(""),
  LLM_MODEL: z.string().optional().default(""),
  LLM_BASE_URL: z.string().optional().default("")
});

const parsed = envSchema.parse(process.env);

const DEFAULT_PROVIDER_CONFIG: Record<string, { baseUrl: string; model: string }> = {
  groq: {
    baseUrl: "https://api.groq.com/openai/v1",
    model: "llama-3.3-70b-versatile"
  },
  gemini: {
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    model: "gemini-2.5-flash"
  },
  openai: {
    baseUrl: "https://api.openai.com/v1",
    model: "gpt-4o-mini"
  }
};

const defaults = DEFAULT_PROVIDER_CONFIG[parsed.LLM_PROVIDER] ?? {
  baseUrl: "",
  model: ""
};

export const env = {
  ...parsed,
  LLM_BASE_URL: parsed.LLM_BASE_URL.trim() || defaults.baseUrl,
  LLM_MODEL: parsed.LLM_MODEL.trim() || defaults.model
};
