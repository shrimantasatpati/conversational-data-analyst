export type ChartType = "bar" | "line" | "none";

export interface KpiCard {
  label: string;
  value: string;
  helper?: string;
}

export interface ChartSeries {
  key: string;
  label: string;
  color: string;
}

export interface ChartConfig {
  type: ChartType;
  title: string;
  xKey: string;
  yAxisLabel?: string;
  valuePrefix?: string;
  valueSuffix?: string;
  series: ChartSeries[];
}

export interface TableColumnSchema {
  name: string;
  type: string;
}

export interface TableSchemaInfo {
  tableName: string;
  rowCount: number;
  columns: TableColumnSchema[];
}

export interface AnalystQueryResponse {
  success: true;
  question: string;
  relevantTables: string[];
  sql: string;
  aiMode: "llm" | "deterministic";
  aiModel?: string;
  textualAnswer: string;
  kpis: KpiCard[];
  chart: ChartConfig | null;
  columns: string[];
  rows: Array<Record<string, string | number | null>>;
  executionMs: number;
}

export interface AnalystErrorPayload {
  success: false;
  error: {
    code: "VALIDATION_ERROR" | "UNSUPPORTED_QUESTION" | "UNSAFE_SQL" | "EXECUTION_ERROR";
    message: string;
    details?: string;
    suggestions?: string[];
  };
}

export interface ChatTurn {
  id: string;
  role: "user" | "assistant" | "error";
  question?: string;
  result?: AnalystQueryResponse;
  error?: AnalystErrorPayload["error"];
  timestamp: string;
}
