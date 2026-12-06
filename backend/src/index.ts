import { createApp } from "./app.js";
import { env } from "./config/env.js";

async function bootstrap() {
  const { app, db } = createApp();
  await db.initialize();

  app.listen(env.PORT, () => {
    const activeLlm =
      env.LLM_PROVIDER !== "mock" && env.LLM_API_KEY
        ? `${env.LLM_PROVIDER} (${env.LLM_MODEL})`
        : "deterministic (local fallback)";
    console.log(`Conversational Data Analyst API listening on http://localhost:${env.PORT}`);
    console.log(`AI Mode: ${activeLlm}`);
  });
}

bootstrap().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
