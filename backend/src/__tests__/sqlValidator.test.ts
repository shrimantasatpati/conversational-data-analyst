import { describe, it, expect } from "vitest";
import { validateAndSanitizeSql, MAX_QUERY_ROWS } from "../services/sqlValidator.js";

describe("SQL Safety Validator", () => {
  it("allows valid single SELECT queries against whitelisted tables and appends LIMIT", () => {
    const res = validateAndSanitizeSql(
      "SELECT branch_name, city FROM branches ORDER BY branch_name ASC;"
    );
    expect(res.valid).toBe(true);
    expect(res.referencedTables).toEqual(["branches"]);
    expect(res.sanitizedSql).toContain(`LIMIT ${MAX_QUERY_ROWS}`);
  });

  it("allows WITH CTE queries referencing whitelisted tables", () => {
    const res = validateAndSanitizeSql(`
      WITH branch_totals AS (
        SELECT branch_id, COUNT(*) AS cnt FROM onboarding_applications GROUP BY branch_id
      )
      SELECT b.branch_name, bt.cnt
      FROM branch_totals bt
      JOIN branches b ON bt.branch_id = b.branch_id
      LIMIT 10
    `);
    expect(res.valid).toBe(true);
    expect(res.referencedTables).toEqual(["onboarding_applications", "branches"]);
    expect(res.sanitizedSql).toContain("LIMIT 10");
  });

  it("clamps overly large LIMIT values to MAX_QUERY_ROWS", () => {
    const res = validateAndSanitizeSql("SELECT * FROM transactions LIMIT 99999");
    expect(res.valid).toBe(true);
    expect(res.sanitizedSql).toMatch(new RegExp(`LIMIT ${MAX_QUERY_ROWS}$`));
  });

  it("blocks destructive DDL and DML statements", () => {
    expect(validateAndSanitizeSql("DROP TABLE transactions").valid).toBe(false);
    expect(validateAndSanitizeSql("DELETE FROM customers WHERE customer_id = 1").valid).toBe(false);
    expect(validateAndSanitizeSql("UPDATE branches SET city = 'X'").valid).toBe(false);
    expect(validateAndSanitizeSql("INSERT INTO branches VALUES (99,'X','X','X','X',2025)").valid).toBe(false);
  });

  it("blocks stacked multi-statement SQL injection attempts", () => {
    const res = validateAndSanitizeSql("SELECT * FROM branches; DROP TABLE customers;");
    expect(res.valid).toBe(false);
    expect(res.reason).toContain("Multiple SQL statements");
  });

  it("blocks SQL comments and SQLite system catalog queries", () => {
    expect(validateAndSanitizeSql("SELECT * FROM branches -- bypass").valid).toBe(false);
    expect(validateAndSanitizeSql("SELECT /* comment */ * FROM branches").valid).toBe(false);
    expect(validateAndSanitizeSql("SELECT name FROM sqlite_master").valid).toBe(false);
    expect(validateAndSanitizeSql("PRAGMA table_info(customers)").valid).toBe(false);
  });

  it("blocks unauthorized table names", () => {
    const res = validateAndSanitizeSql("SELECT * FROM admin_secrets");
    expect(res.valid).toBe(false);
    expect(res.reason).toContain("not permitted");
  });
});
