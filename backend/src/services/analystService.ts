import type { BankingDatabase } from "../db/database.js";
import type { AnalystQueryResponse } from "../types/api.js";
import { generateQueryPlan } from "./nl2sql.js";
import { validateAndSanitizeSql } from "./sqlValidator.js";

export class UnsafeSqlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnsafeSqlError";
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
    const validation = validateAndSanitizeSql(plan.sql);

    if (!validation.valid || !validation.sanitizedSql) {
      throw new UnsafeSqlError(validation.reason ?? "Generated SQL failed safety validation.");
    }

    const result = await this.db.executeReadOnlySelect(validation.sanitizedSql);
    const { textualAnswer, kpis } = plan.buildSummary(result.rows);

    return {
      success: true,
      question,
      relevantTables: validation.referencedTables,
      sql: validation.sanitizedSql,
      aiMode: plan.aiMode,
      textualAnswer,
      kpis,
      chart: result.rows.length > 0 ? plan.chart : null,
      columns: result.columns,
      rows: result.rows,
      executionMs: result.executionMs
    };
  }
}
