import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { env } from "../config/env.js";
import type { BankingDatabase } from "../db/database.js";
import { AnalystService, SqlSchemaError, UnsafeSqlError } from "../services/analystService.js";
import { UnsafeQuestionError, UnsupportedQuestionError } from "../services/nl2sql.js";
import type { AnalystErrorResponse } from "../types/api.js";

const queryBodySchema = z.object({
  question: z
    .string({ required_error: "Question is required." })
    .trim()
    .min(3, "Please enter a question of at least 3 characters.")
    .max(500, "Question must be 500 characters or fewer.")
});

export function createAnalystRouter(db: BankingDatabase): Router {
  const router = Router();
  const analystService = new AnalystService(db);

  router.get("/health", async (_req: Request, res: Response) => {
    try {
      const schema = await db.getSchemaSummary();
      const aiMode =
        env.LLM_PROVIDER !== "mock" && env.LLM_API_KEY.trim().length > 0
          ? `${env.LLM_PROVIDER}:${env.LLM_MODEL}`
          : "deterministic";
      res.json({
        status: "ok",
        database: "sqlite",
        aiMode,
        tables: schema.map((t) => ({ name: t.tableName, rows: t.rowCount }))
      });
    } catch (err) {
      res.status(500).json({
        status: "error",
        message: err instanceof Error ? err.message : "Database health check failed."
      });
    }
  });

  router.get("/schema", async (_req: Request, res: Response) => {
    try {
      const tables = await db.getSchemaSummary();
      res.json({ success: true, tables });
    } catch (err) {
      const errorBody: AnalystErrorResponse = {
        success: false,
        error: {
          code: "EXECUTION_ERROR",
          message: "Failed to retrieve database schema.",
          details: err instanceof Error ? err.message : undefined
        }
      };
      res.status(500).json(errorBody);
    }
  });

  router.post("/query", async (req: Request, res: Response) => {
    const parsed = queryBodySchema.safeParse(req.body);
    if (!parsed.success) {
      const errorBody: AnalystErrorResponse = {
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: parsed.error.issues[0]?.message ?? "Invalid request payload."
        }
      };
      res.status(400).json(errorBody);
      return;
    }

    try {
      const response = await analystService.analyzeQuestion(parsed.data.question);
      res.json(response);
    } catch (err) {
      if (err instanceof UnsafeQuestionError || err instanceof UnsafeSqlError) {
        const errorBody: AnalystErrorResponse = {
          success: false,
          error: {
            code: "UNSAFE_SQL",
            message: err.message
          }
        };
        res.status(400).json(errorBody);
        return;
      }

      if (err instanceof UnsupportedQuestionError || err instanceof SqlSchemaError) {
        const errorBody: AnalystErrorResponse = {
          success: false,
          error: {
            code: "UNSUPPORTED_QUESTION",
            message: err.message,
            suggestions:
              err instanceof UnsupportedQuestionError ? err.suggestions : undefined
          }
        };
        res.status(422).json(errorBody);
        return;
      }

      const errorBody: AnalystErrorResponse = {
        success: false,
        error: {
          code: "EXECUTION_ERROR",
          message: "Unable to complete analytical query.",
          details: err instanceof Error ? err.message : undefined
        }
      };
      res.status(500).json(errorBody);
    }
  });

  return router;
}
