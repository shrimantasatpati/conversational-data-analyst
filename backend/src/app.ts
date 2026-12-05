import express, { type Express } from "express";
import cors from "cors";
import helmet from "helmet";
import { BankingDatabase } from "./db/database.js";
import { createAnalystRouter } from "./routes/analystRoutes.js";
import { env } from "./config/env.js";

export function createApp(dbPath = env.DB_PATH): { app: Express; db: BankingDatabase } {
  const app = express();
  const db = new BankingDatabase(dbPath);

  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGIN.split(",").map((s) => s.trim())
    })
  );
  app.use(express.json({ limit: "64kb" }));

  app.use("/api", createAnalystRouter(db));

  return { app, db };
}
