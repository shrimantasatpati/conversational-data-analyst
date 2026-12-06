import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import initSqlJs, { type Database, type SqlJsStatic } from "sql.js";
import { buildSeededDatabase } from "./seed.js";
import type { TableSchemaInfo } from "../types/api.js";
import { ALLOWED_TABLES } from "../services/sqlValidator.js";

const require = createRequire(import.meta.url);

export class BankingDatabase {
  private sqlModule: SqlJsStatic | null = null;
  private dbBinary: Uint8Array | null = null;
  private readonly dbPath: string;

  constructor(dbPath: string) {
    this.dbPath = path.resolve(process.cwd(), dbPath);
  }

  async initialize(): Promise<void> {
    if (!this.sqlModule) {
      const wasmPath = require.resolve("sql.js/dist/sql-wasm.wasm");
      this.sqlModule = await initSqlJs({
        locateFile: () => wasmPath
      });
    }

    if (this.dbBinary) {
      return;
    }

    if (fs.existsSync(this.dbPath)) {
      this.dbBinary = new Uint8Array(fs.readFileSync(this.dbPath));
      return;
    }

    // In read-only serverless environments (e.g. Vercel), seed purely in memory if disk write is unavailable
    try {
      this.dbBinary = await buildSeededDatabase(this.dbPath);
    } catch {
      this.dbBinary = await buildSeededDatabase();
    }
  }

  private openReadOnlySession(): Database {
    if (!this.sqlModule || !this.dbBinary) {
      throw new Error("Database not initialized. Call initialize() first.");
    }
    // Open an ephemeral isolated copy in memory and enforce SQLite query_only pragma
    const db = new this.sqlModule.Database(this.dbBinary);
    db.run("PRAGMA query_only = ON;");
    return db;
  }

  async validateQueryPlan(sql: string): Promise<{ ok: true } | { ok: false; error: string }> {
    await this.initialize();
    const db = this.openReadOnlySession();
    try {
      db.exec(`EXPLAIN QUERY PLAN ${sql}`);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "SQLite schema validation failed."
      };
    } finally {
      db.close();
    }
  }

  async executeReadOnlySelect(sql: string): Promise<{
    columns: string[];
    rows: Array<Record<string, string | number | null>>;
    executionMs: number;
  }> {
    await this.initialize();
    const db = this.openReadOnlySession();
    const start = performance.now();

    try {
      const results = db.exec(sql);
      const executionMs = Number((performance.now() - start).toFixed(2));

      if (!results.length) {
        return { columns: [], rows: [], executionMs };
      }

      const first = results[0];
      const columns = first.columns;
      const rows = first.values.map((tuple) => {
        const record: Record<string, string | number | null> = {};
        columns.forEach((col, i) => {
          const val = tuple[i];
          if (val instanceof Uint8Array) {
            record[col] = Buffer.from(val).toString("utf-8");
          } else {
            record[col] = val ?? null;
          }
        });
        return record;
      });

      return { columns, rows, executionMs };
    } finally {
      db.close();
    }
  }

  async getSchemaSummary(): Promise<TableSchemaInfo[]> {
    await this.initialize();
    const db = this.openReadOnlySession();
    try {
      const tables: TableSchemaInfo[] = [];
      for (const tableName of ALLOWED_TABLES) {
        const pragmaRes = db.exec(`PRAGMA table_info(${tableName});`);
        const countRes = db.exec(`SELECT COUNT(*) AS cnt FROM ${tableName};`);

        const columns =
          pragmaRes[0]?.values.map((row) => ({
            name: String(row[1]),
            type: String(row[2] || "TEXT")
          })) ?? [];

        const rowCount = Number(countRes[0]?.values[0]?.[0] ?? 0);
        tables.push({ tableName, rowCount, columns });
      }
      return tables;
    } finally {
      db.close();
    }
  }
}
