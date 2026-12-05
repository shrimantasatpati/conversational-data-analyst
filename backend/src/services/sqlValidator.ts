export const ALLOWED_TABLES = [
  "branches",
  "customers",
  "onboarding_applications",
  "transactions"
] as const;

export const MAX_QUERY_ROWS = 200;

export interface SqlValidationResult {
  valid: boolean;
  sanitizedSql?: string;
  referencedTables: string[];
  reason?: string;
}

const FORBIDDEN_KEYWORDS = [
  "INSERT",
  "UPDATE",
  "DELETE",
  "DROP",
  "ALTER",
  "CREATE",
  "REPLACE",
  "TRUNCATE",
  "ATTACH",
  "DETACH",
  "PRAGMA",
  "VACUUM",
  "REINDEX",
  "EXPLAIN",
  "ANALYZE",
  "BEGIN",
  "COMMIT",
  "ROLLBACK",
  "SAVEPOINT",
  "RELEASE",
  "GRANT",
  "REVOKE",
  "LOAD_EXTENSION",
  "SQLITE_MASTER",
  "SQLITE_SCHEMA",
  "SQLITE_TEMP_MASTER"
];

function stripStringLiterals(sql: string): string {
  // Replace single-quoted and double-quoted literals so keyword checks don't false-positive on data values
  return sql
    .replace(/'(?:''|[^'])*'/g, "''")
    .replace(/"(?:""|[^"])*"/g, '""');
}

function extractCteNames(sqlNoStrings: string): Set<string> {
  const cteNames = new Set<string>();
  const trimmed = sqlNoStrings.trim();
  if (!/^WITH\b/i.test(trimmed)) {
    return cteNames;
  }

  const cteRegex = /(?:WITH|,)\s*([a-zA-Z_][a-zA-Z0-9_]*)\s+AS\s*\(/gi;
  let match: RegExpExecArray | null;
  while ((match = cteRegex.exec(sqlNoStrings)) !== null) {
    cteNames.add(match[1].toLowerCase());
  }
  return cteNames;
}

export function validateAndSanitizeSql(rawSql: string): SqlValidationResult {
  if (!rawSql || typeof rawSql !== "string") {
    return { valid: false, referencedTables: [], reason: "SQL query must be a non-empty string." };
  }

  let sql = rawSql.trim();

  // Strip optional single trailing semicolon
  if (sql.endsWith(";")) {
    sql = sql.slice(0, -1).trim();
  }

  if (!sql) {
    return { valid: false, referencedTables: [], reason: "SQL query cannot be empty." };
  }

  // Block SQL comments to prevent hidden payloads or parser bypass
  if (/--|\/\*/.test(sql)) {
    return {
      valid: false,
      referencedTables: [],
      reason: "SQL comments (-- or /* */) are not permitted."
    };
  }

  const sqlNoStrings = stripStringLiterals(sql);

  // Block stacked / multi-statement queries
  if (sqlNoStrings.includes(";")) {
    return {
      valid: false,
      referencedTables: [],
      reason: "Multiple SQL statements are not allowed."
    };
  }

  // Must start with SELECT or WITH
  if (!/^(SELECT|WITH)\b/i.test(sqlNoStrings)) {
    return {
      valid: false,
      referencedTables: [],
      reason: "Only read-only SELECT or WITH ... SELECT queries are permitted."
    };
  }

  // Check for any forbidden DDL/DML/system keywords outside string literals
  for (const kw of FORBIDDEN_KEYWORDS) {
    const kwRegex = new RegExp(`\\b${kw}\\b`, "i");
    if (kwRegex.test(sqlNoStrings)) {
      return {
        valid: false,
        referencedTables: [],
        reason: `Forbidden SQL keyword detected: ${kw}. Only read-only analytics queries are allowed.`
      };
    }
  }

  // Validate referenced tables against explicit whitelist (allowing CTE aliases)
  const cteNames = extractCteNames(sqlNoStrings);
  const allowedSet = new Set<string>(ALLOWED_TABLES);
  const referencedTables = new Set<string>();

  const tableRefRegex = /\b(?:FROM|JOIN)\s+([a-zA-Z_][a-zA-Z0-9_]*)/gi;
  let tableMatch: RegExpExecArray | null;
  while ((tableMatch = tableRefRegex.exec(sqlNoStrings)) !== null) {
    const candidate = tableMatch[1].toLowerCase();
    // Ignore subquery syntax like FROM (SELECT ...)
    if (candidate === "select") continue;
    if (cteNames.has(candidate)) continue;

    if (!allowedSet.has(candidate)) {
      return {
        valid: false,
        referencedTables: [],
        reason: `Access to table '${tableMatch[1]}' is not permitted. Allowed tables: ${ALLOWED_TABLES.join(", ")}.`
      };
    }
    referencedTables.add(candidate);
  }

  if (referencedTables.size === 0) {
    return {
      valid: false,
      referencedTables: [],
      reason: "Query must reference at least one authorized banking table."
    };
  }

  // Enforce safe row cap (LIMIT <= MAX_QUERY_ROWS)
  const limitMatch = /\bLIMIT\s+(\d+)\s*$/i.exec(sqlNoStrings);
  if (limitMatch) {
    const requestedLimit = Number(limitMatch[1]);
    if (requestedLimit > MAX_QUERY_ROWS) {
      sql = sql.replace(/\bLIMIT\s+\d+\s*$/i, `LIMIT ${MAX_QUERY_ROWS}`);
    }
  } else {
    sql = `${sql}\nLIMIT ${MAX_QUERY_ROWS}`;
  }

  return {
    valid: true,
    sanitizedSql: sql,
    referencedTables: Array.from(referencedTables)
  };
}
