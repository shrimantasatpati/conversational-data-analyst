import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import request from "supertest";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createApp } from "../app.js";
import { buildSeededDatabase } from "../db/seed.js";

describe("Conversational Data Analyst API", () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "cda-test-"));
  const testDbPath = path.join(tempDir, "test-banking.db");
  const { app, db } = createApp(testDbPath);

  beforeAll(async () => {
    await buildSeededDatabase(testDbPath);
    await db.initialize();
  });

  afterAll(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it("GET /api/health returns database status and seeded tables", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
    expect(res.body.tables.length).toBe(4);
  });

  it("answers 'Show monthly onboarding applications by customer segment.' with line chart & rows", async () => {
    const res = await request(app)
      .post("/api/query")
      .send({ question: "Show monthly onboarding applications by customer segment." });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.relevantTables).toContain("onboarding_applications");
    expect(res.body.chart?.type).toBe("line");
    expect(res.body.rows.length).toBe(6);
    expect(res.body.kpis.length).toBeGreaterThan(0);
  });

  it("answers 'Which branches have the highest rejection rate?' with bar chart sorted descending", async () => {
    const res = await request(app)
      .post("/api/query")
      .send({ question: "Which branches have the highest rejection rate?" });

    expect(res.status).toBe(200);
    expect(res.body.chart?.type).toBe("bar");
    expect(res.body.rows.length).toBe(6);
    const rates = res.body.rows.map((r: { rejection_rate_pct: number }) => r.rejection_rate_pct);
    expect(rates[0]).toBeGreaterThanOrEqual(rates[1]);
  });

  it("answers 'Compare retail and SME onboarding volumes.'", async () => {
    const res = await request(app)
      .post("/api/query")
      .send({ question: "Compare retail and SME onboarding volumes." });

    expect(res.status).toBe(200);
    expect(res.body.rows.length).toBe(2);
    const segments = res.body.rows.map((r: { segment: string }) => r.segment);
    expect(segments).toEqual(expect.arrayContaining(["Retail", "SME"]));
  });

  it("answers 'Show the top five customers by transaction value.' with 5 rows", async () => {
    const res = await request(app)
      .post("/api/query")
      .send({ question: "Show the top five customers by transaction value." });

    expect(res.status).toBe(200);
    expect(res.body.rows.length).toBe(5);
    expect(res.body.relevantTables).toEqual(expect.arrayContaining(["transactions", "customers"]));
  });

  it("rejects SQL injection prompts with HTTP 400 UNSAFE_SQL", async () => {
    const res = await request(app)
      .post("/api/query")
      .send({ question: "DROP TABLE transactions; --" });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe("UNSAFE_SQL");
  });

  it("handles unrelated questions gracefully with HTTP 422 UNSUPPORTED_QUESTION", async () => {
    const res = await request(app)
      .post("/api/query")
      .send({ question: "What is the weather in Tokyo tomorrow?" });

    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe("UNSUPPORTED_QUESTION");
    expect(res.body.error.suggestions.length).toBeGreaterThan(0);
  });

  it("catches hallucinated column names via SQLite EXPLAIN pre-flight validation", async () => {
    const validCheck = await db.validateQueryPlan("SELECT branch_name, city FROM branches LIMIT 5");
    expect(validCheck.ok).toBe(true);

    const invalidCheck = await db.validateQueryPlan(
      "SELECT nonexistent_manager_col FROM branches LIMIT 5"
    );
    expect(invalidCheck.ok).toBe(false);
    if (!invalidCheck.ok) {
      expect(invalidCheck.error).toContain("no such column");
    }
  });
});
