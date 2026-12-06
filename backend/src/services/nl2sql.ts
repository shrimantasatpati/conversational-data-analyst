import { env } from "../config/env.js";
import type { ChartConfig, KpiCard } from "../types/api.js";

export interface QueryPlan {
  relevantTables: string[];
  sql: string;
  aiMode: "llm" | "deterministic";
  aiModel?: string;
  chart: ChartConfig | null;
  buildSummary: (rows: Array<Record<string, string | number | null>>) => {
    textualAnswer: string;
    kpis: KpiCard[];
  };
}

export class UnsafeQuestionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnsafeQuestionError";
  }
}

export class UnsupportedQuestionError extends Error {
  public readonly suggestions: string[];
  constructor(message: string, suggestions: string[]) {
    super(message);
    this.name = "UnsupportedQuestionError";
    this.suggestions = suggestions;
  }
}

const SUGGESTED_QUESTIONS = [
  "Show monthly onboarding applications by customer segment.",
  "Which branches have the highest rejection rate?",
  "Compare retail and SME onboarding volumes.",
  "Show the top five customers by transaction value.",
  "What are the top onboarding rejection reasons?",
  "Show monthly transaction volume and total value."
];

const NUMBER_WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  fifteen: 15,
  twenty: 20
};

function extractTopN(question: string, fallback = 5): number {
  const numMatch = /\btop\s+(\d+)\b/i.exec(question);
  if (numMatch) {
    return Math.min(25, Math.max(1, Number(numMatch[1])));
  }
  const wordMatch = /\btop\s+(one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty)\b/i.exec(question);
  if (wordMatch) {
    return NUMBER_WORDS[wordMatch[1].toLowerCase()] ?? fallback;
  }
  return fallback;
}

function formatUsd(val: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0
  }).format(val);
}

function detectMaliciousPrompt(question: string): void {
  const q = question.trim();
  if (
    /\b(drop\s+table|delete\s+from|truncate\s+table|alter\s+table|insert\s+into|update\s+\w+\s+set|attach\s+database|pragma\s+|sqlite_master|sqlite_schema)\b/i.test(
      q
    ) ||
    /(--|\/\*|\*\/|;\s*(drop|delete|insert|update|alter))/i.test(q)
  ) {
    throw new UnsafeQuestionError(
      "Blocked potentially unsafe SQL or destructive database instruction. Only read-only banking analytics questions are permitted."
    );
  }
}

function planQueryDeterministically(question: string): QueryPlan {
  const q = question.toLowerCase();

  // 1. Monthly onboarding applications by customer segment
  if (
    /(month|monthly|trend|over time)/i.test(q) &&
    /(onboard|application|segment)/i.test(q)
  ) {
    return {
      relevantTables: ["onboarding_applications"],
      aiMode: "deterministic",
      sql: `SELECT
  strftime('%Y-%m', submitted_at) AS month,
  SUM(CASE WHEN segment = 'Retail' THEN 1 ELSE 0 END) AS retail,
  SUM(CASE WHEN segment = 'SME' THEN 1 ELSE 0 END) AS sme,
  SUM(CASE WHEN segment = 'Corporate' THEN 1 ELSE 0 END) AS corporate,
  COUNT(*) AS total_applications
FROM onboarding_applications
GROUP BY strftime('%Y-%m', submitted_at)
ORDER BY month ASC`,
      chart: {
        type: "line",
        title: "Monthly Onboarding Applications by Customer Segment",
        xKey: "month",
        yAxisLabel: "Applications",
        series: [
          { key: "retail", label: "Retail", color: "#38bdf8" },
          { key: "sme", label: "SME", color: "#818cf8" },
          { key: "corporate", label: "Corporate", color: "#34d399" }
        ]
      },
      buildSummary: (rows) => {
        const total = rows.reduce((acc, r) => acc + Number(r.total_applications ?? 0), 0);
        const retail = rows.reduce((acc, r) => acc + Number(r.retail ?? 0), 0);
        const sme = rows.reduce((acc, r) => acc + Number(r.sme ?? 0), 0);
        const latest = rows[rows.length - 1];
        return {
          textualAnswer: `Across ${rows.length} months, ${total} onboarding applications were submitted—led by Retail (${retail}) and SME (${sme}). In the latest month (${latest?.month ?? "N/A"}), total volume reached ${latest?.total_applications ?? 0} applications.`,
          kpis: [
            { label: "Total Applications", value: String(total), helper: `${rows.length} months tracked` },
            { label: "Retail Volume", value: String(retail), helper: `${Math.round((retail / Math.max(1, total)) * 100)}% share` },
            { label: "SME Volume", value: String(sme), helper: `${Math.round((sme / Math.max(1, total)) * 100)}% share` },
            { label: "Latest Month", value: String(latest?.total_applications ?? 0), helper: String(latest?.month ?? "") }
          ]
        };
      }
    };
  }

  // 2. Branch rejection rates
  if (
    /(branch|branches)/i.test(q) &&
    /(reject|rejection|approval|approve|rate|worst|highest)/i.test(q)
  ) {
    return {
      relevantTables: ["onboarding_applications", "branches"],
      aiMode: "deterministic",
      sql: `SELECT
  b.branch_name,
  b.city,
  COUNT(*) AS total_applications,
  SUM(CASE WHEN oa.status = 'Rejected' THEN 1 ELSE 0 END) AS rejected_count,
  SUM(CASE WHEN oa.status = 'Approved' THEN 1 ELSE 0 END) AS approved_count,
  ROUND(100.0 * SUM(CASE WHEN oa.status = 'Rejected' THEN 1 ELSE 0 END) / COUNT(*), 2) AS rejection_rate_pct
FROM onboarding_applications oa
JOIN branches b ON oa.branch_id = b.branch_id
GROUP BY b.branch_id, b.branch_name, b.city
ORDER BY rejection_rate_pct DESC, total_applications DESC`,
      chart: {
        type: "bar",
        title: "Branch Rejection Rate (%)",
        xKey: "branch_name",
        yAxisLabel: "Rejection Rate (%)",
        valueSuffix: "%",
        series: [
          { key: "rejection_rate_pct", label: "Rejection Rate %", color: "#f87171" }
        ]
      },
      buildSummary: (rows) => {
        const top = rows[0];
        const lowest = rows[rows.length - 1];
        const totalApps = rows.reduce((acc, r) => acc + Number(r.total_applications ?? 0), 0);
        const totalRejected = rows.reduce((acc, r) => acc + Number(r.rejected_count ?? 0), 0);
        const avgRate = ((totalRejected / Math.max(1, totalApps)) * 100).toFixed(1);
        return {
          textualAnswer: `${top?.branch_name ?? "Top branch"} (${top?.city ?? ""}) has the highest rejection rate at ${top?.rejection_rate_pct ?? 0}% (${top?.rejected_count ?? 0} of ${top?.total_applications ?? 0} applications), compared to ${lowest?.branch_name ?? "lowest"} at ${lowest?.rejection_rate_pct ?? 0}%.`,
          kpis: [
            { label: "Highest Rejection Branch", value: String(top?.branch_name ?? "N/A"), helper: `${top?.rejection_rate_pct ?? 0}% rejected` },
            { label: "Lowest Rejection Branch", value: String(lowest?.branch_name ?? "N/A"), helper: `${lowest?.rejection_rate_pct ?? 0}% rejected` },
            { label: "Network Avg Rate", value: `${avgRate}%`, helper: `${totalRejected} / ${totalApps} apps` }
          ]
        };
      }
    };
  }

  // 3. Compare retail and SME onboarding volumes (or general segment comparison)
  if (
    /(retail|sme|corporate|segment)/i.test(q) &&
    /(compare|volume|onboard|application|breakdown|split)/i.test(q)
  ) {
    const filterOnlyRetailSme = /\bretail\b/i.test(q) && /\bsme\b/i.test(q) && !/\bcorporate\b/i.test(q);
    const whereClause = filterOnlyRetailSme ? "WHERE segment IN ('Retail', 'SME')" : "";
    return {
      relevantTables: ["onboarding_applications"],
      aiMode: "deterministic",
      sql: `SELECT
  segment,
  COUNT(*) AS total_applications,
  SUM(CASE WHEN status = 'Approved' THEN 1 ELSE 0 END) AS approved,
  SUM(CASE WHEN status = 'Rejected' THEN 1 ELSE 0 END) AS rejected,
  SUM(CASE WHEN status = 'Pending' THEN 1 ELSE 0 END) AS pending,
  ROUND(100.0 * SUM(CASE WHEN status = 'Approved' THEN 1 ELSE 0 END) / COUNT(*), 2) AS approval_rate_pct
FROM onboarding_applications
${whereClause}
GROUP BY segment
ORDER BY total_applications DESC`,
      chart: {
        type: "bar",
        title: filterOnlyRetailSme
          ? "Retail vs. SME Onboarding Volumes"
          : "Onboarding Volumes by Customer Segment",
        xKey: "segment",
        yAxisLabel: "Applications",
        series: [
          { key: "approved", label: "Approved", color: "#34d399" },
          { key: "rejected", label: "Rejected", color: "#f87171" },
          { key: "pending", label: "Pending", color: "#fbbf24" }
        ]
      },
      buildSummary: (rows) => {
        const retail = rows.find((r) => r.segment === "Retail");
        const sme = rows.find((r) => r.segment === "SME");
        const total = rows.reduce((acc, r) => acc + Number(r.total_applications ?? 0), 0);
        const diff = Number(retail?.total_applications ?? 0) - Number(sme?.total_applications ?? 0);
        return {
          textualAnswer:
            retail && sme
              ? `Retail leads onboarding with ${retail.total_applications} applications (${retail.approval_rate_pct}% approved) compared to SME with ${sme.total_applications} applications (${sme.approval_rate_pct}% approved)—a volume gap of ${Math.abs(diff)} applications.`
              : `Analyzed ${total} onboarding applications across ${rows.length} customer segments.`,
          kpis: [
            { label: "Total Compared", value: String(total) },
            ...(retail
              ? [{ label: "Retail Volume", value: String(retail.total_applications), helper: `${retail.approval_rate_pct}% approval` }]
              : []),
            ...(sme
              ? [{ label: "SME Volume", value: String(sme.total_applications), helper: `${sme.approval_rate_pct}% approval` }]
              : [])
          ]
        };
      }
    };
  }

  // 4. Top N customers by transaction value
  if (
    /(customer|customers|client|clients|account)/i.test(q) &&
    /(top|highest|largest|biggest|transaction|value|spend|volume|amount)/i.test(q)
  ) {
    const topN = extractTopN(q, 5);
    return {
      relevantTables: ["transactions", "customers", "branches"],
      aiMode: "deterministic",
      sql: `SELECT
  c.customer_code,
  c.full_name,
  c.segment,
  b.branch_name,
  COUNT(t.transaction_id) AS tx_count,
  ROUND(SUM(t.amount), 2) AS total_transaction_value
FROM transactions t
JOIN customers c ON t.customer_id = c.customer_id
JOIN branches b ON c.branch_id = b.branch_id
WHERE t.status = 'Completed'
GROUP BY c.customer_id, c.customer_code, c.full_name, c.segment, b.branch_name
ORDER BY total_transaction_value DESC
LIMIT ${topN}`,
      chart: {
        type: "bar",
        title: `Top ${topN} Customers by Completed Transaction Value`,
        xKey: "full_name",
        yAxisLabel: "Total Value (USD)",
        valuePrefix: "$",
        series: [
          { key: "total_transaction_value", label: "Transaction Value (USD)", color: "#38bdf8" }
        ]
      },
      buildSummary: (rows) => {
        const leader = rows[0];
        const combined = rows.reduce((acc, r) => acc + Number(r.total_transaction_value ?? 0), 0);
        const totalTx = rows.reduce((acc, r) => acc + Number(r.tx_count ?? 0), 0);
        return {
          textualAnswer: `The top ${rows.length} customers generated ${formatUsd(combined)} across ${totalTx} completed transactions. ${leader?.full_name ?? "The top customer"} (${leader?.segment ?? ""}) ranks #1 with ${formatUsd(Number(leader?.total_transaction_value ?? 0))}.`,
          kpis: [
            { label: "Rank #1 Customer", value: String(leader?.full_name ?? "N/A"), helper: formatUsd(Number(leader?.total_transaction_value ?? 0)) },
            { label: `Top ${rows.length} Combined`, value: formatUsd(combined), helper: `${totalTx} completed txns` },
            { label: "Top Segment", value: String(leader?.segment ?? "N/A"), helper: String(leader?.branch_name ?? "") }
          ]
        };
      }
    };
  }

  // 5. Rejection reasons breakdown
  if (/(reason|reasons|why)/i.test(q) && /(reject|rejected|rejection|fail)/i.test(q)) {
    return {
      relevantTables: ["onboarding_applications"],
      aiMode: "deterministic",
      sql: `SELECT
  COALESCE(rejection_reason, 'Unspecified') AS rejection_reason,
  COUNT(*) AS rejected_applications,
  ROUND(100.0 * COUNT(*) / (SELECT COUNT(*) FROM onboarding_applications WHERE status = 'Rejected'), 2) AS share_pct
FROM onboarding_applications
WHERE status = 'Rejected'
GROUP BY rejection_reason
ORDER BY rejected_applications DESC`,
      chart: {
        type: "bar",
        title: "Onboarding Rejection Reasons",
        xKey: "rejection_reason",
        yAxisLabel: "Rejected Applications",
        series: [{ key: "rejected_applications", label: "Rejected Count", color: "#fb923c" }]
      },
      buildSummary: (rows) => {
        const top = rows[0];
        const total = rows.reduce((acc, r) => acc + Number(r.rejected_applications ?? 0), 0);
        return {
          textualAnswer: `Out of ${total} rejected applications, the leading cause is "${top?.rejection_reason ?? "N/A"}" accounting for ${top?.rejected_applications ?? 0} rejections (${top?.share_pct ?? 0}%).`,
          kpis: [
            { label: "Total Rejections", value: String(total) },
            { label: "Primary Cause", value: String(top?.rejection_reason ?? "N/A"), helper: `${top?.share_pct ?? 0}% of rejections` }
          ]
        };
      }
    };
  }

  // 6. Monthly transaction trend
  if (/(month|monthly|trend)/i.test(q) && /(transaction|transactions|value|volume|payment|revenue)/i.test(q)) {
    return {
      relevantTables: ["transactions"],
      aiMode: "deterministic",
      sql: `SELECT
  strftime('%Y-%m', created_at) AS month,
  COUNT(*) AS transaction_count,
  ROUND(SUM(amount), 2) AS total_value
FROM transactions
WHERE status = 'Completed'
GROUP BY strftime('%Y-%m', created_at)
ORDER BY month ASC`,
      chart: {
        type: "line",
        title: "Monthly Completed Transaction Value (USD)",
        xKey: "month",
        yAxisLabel: "Total Value (USD)",
        valuePrefix: "$",
        series: [{ key: "total_value", label: "Completed Value (USD)", color: "#34d399" }]
      },
      buildSummary: (rows) => {
        const totalVal = rows.reduce((acc, r) => acc + Number(r.total_value ?? 0), 0);
        const totalCount = rows.reduce((acc, r) => acc + Number(r.transaction_count ?? 0), 0);
        return {
          textualAnswer: `Across ${rows.length} months, completed banking transactions totaled ${formatUsd(totalVal)} across ${totalCount} transactions.`,
          kpis: [
            { label: "Total Completed Value", value: formatUsd(totalVal) },
            { label: "Transaction Count", value: String(totalCount) },
            { label: "Avg Ticket Size", value: formatUsd(totalVal / Math.max(1, totalCount)) }
          ]
        };
      }
    };
  }

  // 7. Transactions by channel or type
  if (/(channel|upi|neft|wire|card|tx_type|type)/i.test(q) && /(transaction|payment|value|volume|count)/i.test(q)) {
    const groupByType = /\btype\b|tx_type/i.test(q) && !/channel/i.test(q);
    const col = groupByType ? "tx_type" : "channel";
    return {
      relevantTables: ["transactions"],
      aiMode: "deterministic",
      sql: `SELECT
  ${col},
  COUNT(*) AS transaction_count,
  ROUND(SUM(amount), 2) AS total_value,
  ROUND(AVG(amount), 2) AS avg_value
FROM transactions
WHERE status = 'Completed'
GROUP BY ${col}
ORDER BY total_value DESC`,
      chart: {
        type: "bar",
        title: `Completed Transactions by ${groupByType ? "Type" : "Channel"}`,
        xKey: col,
        yAxisLabel: "Total Value (USD)",
        valuePrefix: "$",
        series: [{ key: "total_value", label: "Total Value (USD)", color: "#818cf8" }]
      },
      buildSummary: (rows) => {
        const top = rows[0];
        return {
          textualAnswer: `${top?.[col] ?? "Top channel"} leads completed transaction value with ${formatUsd(Number(top?.total_value ?? 0))} across ${top?.transaction_count ?? 0} transactions.`,
          kpis: [
            { label: `Top ${groupByType ? "Type" : "Channel"}`, value: String(top?.[col] ?? "N/A"), helper: formatUsd(Number(top?.total_value ?? 0)) },
            { label: "Avg Ticket", value: formatUsd(Number(top?.avg_value ?? 0)) }
          ]
        };
      }
    };
  }

  // 8. Branch overview / customer distribution / KYC status
  if (/(branch|branches|kyc|customer)/i.test(q) && /(count|how many|status|summary|overview|list|performance|total)/i.test(q)) {
    if (/kyc/i.test(q)) {
      return {
        relevantTables: ["customers"],
        aiMode: "deterministic",
        sql: `SELECT
  kyc_status,
  COUNT(*) AS customer_count
FROM customers
GROUP BY kyc_status
ORDER BY customer_count DESC`,
        chart: {
          type: "bar",
          title: "Customer KYC Status Breakdown",
          xKey: "kyc_status",
          yAxisLabel: "Customers",
          series: [{ key: "customer_count", label: "Customers", color: "#38bdf8" }]
        },
        buildSummary: (rows) => {
          const total = rows.reduce((acc, r) => acc + Number(r.customer_count ?? 0), 0);
          const verified = rows.find((r) => r.kyc_status === "Verified");
          return {
            textualAnswer: `Out of ${total} banking customers, ${verified?.customer_count ?? 0} are KYC Verified.`,
            kpis: [
              { label: "Total Customers", value: String(total) },
              { label: "Verified KYC", value: String(verified?.customer_count ?? 0) }
            ]
          };
        }
      };
    }

    return {
      relevantTables: ["branches", "customers", "transactions"],
      aiMode: "deterministic",
      sql: `SELECT
  b.branch_name,
  b.city,
  COUNT(DISTINCT c.customer_id) AS customer_count,
  COUNT(t.transaction_id) AS tx_count,
  ROUND(COALESCE(SUM(t.amount), 0), 2) AS total_tx_value
FROM branches b
LEFT JOIN customers c ON b.branch_id = c.branch_id
LEFT JOIN transactions t ON b.branch_id = t.branch_id AND t.status = 'Completed'
GROUP BY b.branch_id, b.branch_name, b.city
ORDER BY total_tx_value DESC`,
      chart: {
        type: "bar",
        title: "Branch Performance by Transaction Value",
        xKey: "branch_name",
        yAxisLabel: "Value (USD)",
        valuePrefix: "$",
        series: [{ key: "total_tx_value", label: "Completed Value (USD)", color: "#38bdf8" }]
      },
      buildSummary: (rows) => {
        const top = rows[0];
        return {
          textualAnswer: `${top?.branch_name ?? "Top branch"} (${top?.city ?? ""}) leads branch transaction volume with ${formatUsd(Number(top?.total_tx_value ?? 0))} across ${top?.customer_count ?? 0} active customers.`,
          kpis: [
            { label: "Active Branches", value: String(rows.length) },
            { label: "Top Branch", value: String(top?.branch_name ?? "N/A"), helper: formatUsd(Number(top?.total_tx_value ?? 0)) }
          ]
        };
      }
    };
  }

  // 9. Transaction status summary (failed / reversed / completed)
  if (/(failed|reversed|status)/i.test(q) && /(transaction|transactions|payment)/i.test(q)) {
    return {
      relevantTables: ["transactions"],
      aiMode: "deterministic",
      sql: `SELECT
  status,
  COUNT(*) AS tx_count,
  ROUND(SUM(amount), 2) AS total_value
FROM transactions
GROUP BY status
ORDER BY tx_count DESC`,
      chart: {
        type: "bar",
        title: "Transaction Status Distribution",
        xKey: "status",
        yAxisLabel: "Transactions",
        series: [{ key: "tx_count", label: "Transaction Count", color: "#38bdf8" }]
      },
      buildSummary: (rows) => {
        const total = rows.reduce((acc, r) => acc + Number(r.tx_count ?? 0), 0);
        const failed = rows.find((r) => r.status === "Failed");
        return {
          textualAnswer: `Out of ${total} recorded transactions, ${failed?.tx_count ?? 0} failed (${formatUsd(Number(failed?.total_value ?? 0))}).`,
          kpis: [
            { label: "Total Transactions", value: String(total) },
            { label: "Failed Count", value: String(failed?.tx_count ?? 0), helper: formatUsd(Number(failed?.total_value ?? 0)) }
          ]
        };
      }
    };
  }

  throw new UnsupportedQuestionError(
    "I couldn't map that question to the banking datasets (branches, customers, onboarding_applications, transactions). Try asking about onboarding trends, branch rejection rates, segment volumes, or top customer transactions.",
    SUGGESTED_QUESTIONS
  );
}

function stripSqlFences(sql: string): string {
  return sql
    .replace(/^```(?:sql)?\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
}

function buildFallbackKpisFromRows(
  rows: Array<Record<string, string | number | null>>,
  chart: ChartConfig | null
): KpiCard[] {
  const kpis: KpiCard[] = [{ label: "Rows Returned", value: String(rows.length) }];
  if (!rows.length) return kpis;

  const first = rows[0];
  const labelKey = chart?.xKey && first[chart.xKey] !== undefined ? chart.xKey : Object.keys(first)[0];
  const numericKey = Object.keys(first).find((k) => typeof first[k] === "number" && k !== "branch_id" && k !== "customer_id");

  if (numericKey) {
    const sum = rows.reduce((acc, r) => acc + Number(r[numericKey] ?? 0), 0);
    const isMoney = /amount|value|revenue|spend/i.test(numericKey);
    const isPct = /pct|rate|percent/i.test(numericKey);
    const topVal = Number(first[numericKey] ?? 0);

    kpis.push({
      label: `Top ${String(first[labelKey] ?? "Result")}`,
      value: isMoney ? formatUsd(topVal) : isPct ? `${topVal}%` : topVal.toLocaleString("en-US")
    });
    if (!isPct) {
      kpis.push({
        label: `Total ${numericKey.replace(/_/g, " ")}`,
        value: isMoney ? formatUsd(sum) : sum.toLocaleString("en-US", { maximumFractionDigits: 2 })
      });
    }
  }
  return kpis.slice(0, 4);
}

async function planQueryWithLlm(question: string, schemaPrompt: string): Promise<QueryPlan> {
  const systemPrompt = `You are a Banking Conversational Data Analyst SQL generator for SQLite.
Available tables and columns:
${schemaPrompt}

Relationships & Enum Values:
- customers.branch_id -> branches.branch_id
- onboarding_applications.customer_id -> customers.customer_id, onboarding_applications.branch_id -> branches.branch_id
- transactions.customer_id -> customers.customer_id, transactions.branch_id -> branches.branch_id
- segment IN ('Retail', 'SME', 'Corporate')
- onboarding_applications.status IN ('Approved', 'Rejected', 'Pending')
- transactions.status IN ('Completed', 'Failed', 'Reversed')
- Dates are ISO 'YYYY-MM-DD' strings; use strftime('%Y-%m', col) for monthly grouping.

Rules:
- If the question is NOT related to the banking schema above, return {"status":"unsupported","reason":"..."}.
- Otherwise generate ONLY ONE valid read-only SQLite SELECT or WITH...SELECT query.
- Never use INSERT, UPDATE, DELETE, DROP, ALTER, PRAGMA, comments (-- or /*), or multiple statements.
- Output strict JSON only with keys:
  {
    "status": "ok" | "unsupported",
    "reason": string,
    "relevantTables": string[],
    "sql": string,
    "chartType": "bar" | "line" | "none",
    "chartTitle": string,
    "xKey": string,
    "yKeys": [{"key": string, "label": string}],
    "valuePrefix": string,
    "valueSuffix": string
  }`;

  const response = await fetch(`${env.LLM_BASE_URL.replace(/\/$/, "")}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${env.LLM_API_KEY}`
    },
    body: JSON.stringify({
      model: env.LLM_MODEL,
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: question }
      ]
    })
  });

  if (!response.ok) {
    throw new Error(`LLM provider returned HTTP ${response.status}`);
  }

  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = payload.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error("Empty response from LLM provider.");
  }

  const parsed = JSON.parse(content) as {
    status?: "ok" | "unsupported";
    reason?: string;
    relevantTables?: string[];
    sql?: string;
    chartType?: "bar" | "line" | "none";
    chartTitle?: string;
    xKey?: string;
    yKeys?: Array<{ key: string; label: string }>;
    valuePrefix?: string;
    valueSuffix?: string;
  };

  if (parsed.status === "unsupported" || !parsed.sql) {
    throw new UnsupportedQuestionError(
      parsed.reason ||
        "That question does not map to the banking datasets (branches, customers, onboarding_applications, transactions).",
      SUGGESTED_QUESTIONS
    );
  }

  const palette = ["#38bdf8", "#818cf8", "#34d399", "#fb923c"];
  const chart: ChartConfig | null =
    !parsed.chartType || parsed.chartType === "none" || !parsed.xKey || !parsed.yKeys?.length
      ? null
      : {
          type: parsed.chartType,
          title: parsed.chartTitle || "Query Results",
          xKey: parsed.xKey,
          valuePrefix: parsed.valuePrefix || undefined,
          valueSuffix: parsed.valueSuffix || undefined,
          series: parsed.yKeys.map((y, idx) => ({
            key: y.key,
            label: y.label,
            color: palette[idx % palette.length]
          }))
        };

  return {
    relevantTables: parsed.relevantTables ?? [],
    sql: stripSqlFences(parsed.sql),
    aiMode: "llm",
    aiModel: `${env.LLM_PROVIDER}:${env.LLM_MODEL}`,
    chart,
    buildSummary: (rows) => ({
      textualAnswer: `Returned ${rows.length} rows from ${parsed.relevantTables?.join(", ") || "the banking database"}.`,
      kpis: buildFallbackKpisFromRows(rows, chart)
    })
  };
}

export async function synthesizeLlmSummary(
  question: string,
  sql: string,
  rows: Array<Record<string, string | number | null>>,
  fallback: { textualAnswer: string; kpis: KpiCard[] }
): Promise<{ textualAnswer: string; kpis: KpiCard[] }> {
  if (env.LLM_PROVIDER === "mock" || !env.LLM_API_KEY.trim()) {
    return fallback;
  }

  try {
    const sampleRows = rows.slice(0, 30);
    const response = await fetch(`${env.LLM_BASE_URL.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${env.LLM_API_KEY}`
      },
      body: JSON.stringify({
        model: env.LLM_MODEL,
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              "You are a factual Banking Data Analyst. Summarize ONLY the provided SQL query results in 1-2 crisp sentences and up to 3 KPI cards. Never invent numbers not present in the rows. Return JSON: {\"textualAnswer\": string, \"kpis\": [{\"label\": string, \"value\": string, \"helper\": string}]}"
          },
          {
            role: "user",
            content: JSON.stringify({ question, sql, totalRows: rows.length, rows: sampleRows })
          }
        ]
      })
    });

    if (!response.ok) return fallback;
    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = payload.choices?.[0]?.message?.content;
    if (!content) return fallback;

    const parsed = JSON.parse(content) as {
      textualAnswer?: string;
      kpis?: KpiCard[];
    };

    return {
      textualAnswer: parsed.textualAnswer?.trim() || fallback.textualAnswer,
      kpis: Array.isArray(parsed.kpis) && parsed.kpis.length > 0 ? parsed.kpis.slice(0, 4) : fallback.kpis
    };
  } catch {
    return fallback;
  }
}

export async function repairSqlWithLlm(
  question: string,
  schemaPrompt: string,
  failedSql: string,
  sqliteError: string
): Promise<string | null> {
  if (env.LLM_PROVIDER === "mock" || !env.LLM_API_KEY.trim()) {
    return null;
  }

  try {
    const response = await fetch(`${env.LLM_BASE_URL.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${env.LLM_API_KEY}`
      },
      body: JSON.stringify({
        model: env.LLM_MODEL,
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content: `You are a SQLite SQL repair assistant. Fix the SQL query so it executes cleanly against this exact schema:
${schemaPrompt}

Rules:
- Return ONLY ONE valid read-only SQLite SELECT or WITH...SELECT query.
- Use ONLY exact table and column names from the schema above.
- Output strict JSON only: {"sql": string}`
          },
          {
            role: "user",
            content: JSON.stringify({ question, failedSql, sqliteError })
          }
        ]
      })
    });

    if (!response.ok) return null;
    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = payload.choices?.[0]?.message?.content;
    if (!content) return null;

    const parsed = JSON.parse(content) as { sql?: string };
    return parsed.sql ? stripSqlFences(parsed.sql) : null;
  } catch {
    return null;
  }
}

export async function generateQueryPlan(question: string, schemaPrompt: string): Promise<QueryPlan> {
  detectMaliciousPrompt(question);

  if (env.LLM_PROVIDER !== "mock" && env.LLM_API_KEY.trim().length > 0) {
    try {
      return await planQueryWithLlm(question, schemaPrompt);
    } catch (err) {
      if (err instanceof UnsupportedQuestionError) {
        throw err;
      }
      // Gracefully fall back to deterministic query planner if external LLM call fails
      return planQueryDeterministically(question);
    }
  }

  return planQueryDeterministically(question);
}
