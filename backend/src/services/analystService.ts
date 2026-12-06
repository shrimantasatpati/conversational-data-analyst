import type { BankingDatabase } from "../db/database.js";
import type { AnalystQueryResponse } from "../types/api.js";
import { generateQueryPlan, repairSqlWithLlm, synthesizeLlmSummary } from "./nl2sql.js";
import { validateAndSanitizeSql } from "./sqlValidator.js";

export class UnsafeSqlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnsafeSqlError";
  }
}

export class SqlSchemaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SqlSchemaError";
  }
}

export class AnalystService {
  constructor(private readonly db: BankingDatabase) {}

  async analyzeQuestion(question: string): Promise<AnalystQueryResponse> {
    const schemaInfo = await this.db.getSchemaSummary();
    const schemaPrompt = schemaInfo
      .map(
        (t) =>
          `${t.tableName} (${t.rowCount} rows): ${t.columns.map((c) => `${c.name} ${c.type}`).join(", ")}`
      )
      .join("\n");

    const plan = await generateQueryPlan(question, schemaPrompt);
    const initialValidation = validateAndSanitizeSql(plan.sql);

    if (!initialValidation.valid || !initialValidation.sanitizedSql) {
      throw new UnsafeSqlError(initialValidation.reason ?? "Generated SQL failed safety validation.");
    }

    let sanitizedSql = initialValidation.sanitizedSql;
    let referencedTables = initialValidation.referencedTables;

    // Pre-flight schema check via SQLite EXPLAIN QUERY PLAN (catches hallucinated columns/syntax)
    let schemaCheck = await this.db.validateQueryPlan(sanitizedSql);
    if (!schemaCheck.ok && plan.aiMode === "llm") {
      const repairedSql = await repairSqlWithLlm(
        question,
        schemaPrompt,
        sanitizedSql,
        schemaCheck.error
      );
      if (repairedSql) {
        const repairedValidation = validateAndSanitizeSql(repairedSql);
        if (!repairedValidation.valid || !repairedValidation.sanitizedSql) {
          throw new UnsafeSqlError(
            repairedValidation.reason ?? "Repaired SQL failed safety validation."
          );
        }
        sanitizedSql = repairedValidation.sanitizedSql;
        referencedTables = repairedValidation.referencedTables;
        schemaCheck = await this.db.validateQueryPlan(sanitizedSql);
      }
    }

    if (!schemaCheck.ok) {
      throw new SqlSchemaError(
        `Generated SQL could not be verified against the banking schema (${schemaCheck.error}). Please rephrase your question.`
      );
    }

    const result = await this.db.executeReadOnlySelect(sanitizedSql);
    const fallbackSummary = plan.buildSummary(result.rows);
    const { textualAnswer, kpis } =
      plan.aiMode === "llm"
        ? await synthesizeLlmSummary(question, sanitizedSql, result.rows, fallbackSummary)
        : fallbackSummary;

    return {
      success: true,
      question,
      relevantTables: referencedTables,
      sql: sanitizedSql,
      aiMode: plan.aiMode,
      aiModel: plan.aiModel,
      textualAnswer,
      kpis,
      chart: result.rows.length > 0 ? plan.chart : null,
      columns: result.columns,
      rows: result.rows,
      executionMs: result.executionMs
    };
  }
}
