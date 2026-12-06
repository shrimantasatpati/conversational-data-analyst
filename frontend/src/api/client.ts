import type {
  AnalystErrorPayload,
  AnalystQueryResponse,
  TableSchemaInfo
} from "../types/analyst";

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, "") ||
  (import.meta.env.PROD ? "/api" : "http://localhost:4000/api");

export class ApiRequestError extends Error {
  public readonly payload: AnalystErrorPayload["error"];
  constructor(payload: AnalystErrorPayload["error"]) {
    super(payload.message);
    this.name = "ApiRequestError";
    this.payload = payload;
  }
}

export async function fetchSchema(): Promise<TableSchemaInfo[]> {
  const res = await fetch(`${API_BASE_URL}/schema`);
  if (!res.ok) {
    throw new Error(`Failed to fetch schema (HTTP ${res.status})`);
  }
  const data = (await res.json()) as { success: boolean; tables: TableSchemaInfo[] };
  return data.tables;
}

export async function submitAnalystQuery(question: string): Promise<AnalystQueryResponse> {
  const res = await fetch(`${API_BASE_URL}/query`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question })
  });

  const payload = (await res.json()) as AnalystQueryResponse | AnalystErrorPayload;

  if (!res.ok || !payload.success) {
    if ("error" in payload) {
      throw new ApiRequestError(payload.error);
    }
    throw new ApiRequestError({
      code: "EXECUTION_ERROR",
      message: `Unexpected server error (HTTP ${res.status}).`
    });
  }

  return payload;
}
