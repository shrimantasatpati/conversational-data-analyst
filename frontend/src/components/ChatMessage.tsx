import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  Code2,
  Copy,
  Cpu,
  FileText,
  Sparkles,
  Table as TableIcon
} from "lucide-react";
import type { ChatTurn } from "../types/analyst";
import { ChartRenderer } from "./ChartRenderer";
import { copyTextToClipboard, rowsToCsv, rowsToMarkdown } from "../utils/exportUtils";

interface ChatMessageProps {
  turn: ChatTurn;
  onSelectSuggestion: (question: string) => void;
  theme?: "dark" | "light";
}

interface SortConfig {
  key: string;
  direction: "asc" | "desc";
}

function isNumericValue(val: string | number | null | undefined): boolean {
  if (typeof val === "number") return Number.isFinite(val);
  if (typeof val === "string" && val.trim() !== "") {
    return !Number.isNaN(Number(val));
  }
  return false;
}

function formatCellValue(val: string | number | null | undefined): string {
  if (val === null || val === undefined) return "—";
  if (typeof val === "number") {
    return Number.isInteger(val)
      ? val.toLocaleString("en-US")
      : val.toLocaleString("en-US", { maximumFractionDigits: 2 });
  }
  return String(val);
}

export function ChatMessage({
  turn,
  onSelectSuggestion,
  theme = "dark"
}: ChatMessageProps) {
  const [copiedAnswer, setCopiedAnswer] = useState(false);
  const [copiedCsv, setCopiedCsv] = useState(false);
  const [copiedMd, setCopiedMd] = useState(false);
  const [showSql, setShowSql] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);
  const [sortConfig, setSortConfig] = useState<SortConfig | null>(null);

  const res = turn.result;

  const sortedRows = useMemo(() => {
    if (!res?.rows) return [];
    if (!sortConfig) return res.rows;

    const { key, direction } = sortConfig;
    const factor = direction === "asc" ? 1 : -1;

    return [...res.rows].sort((a, b) => {
      const va = a[key];
      const vb = b[key];

      const aNull = va === null || va === undefined || va === "";
      const bNull = vb === null || vb === undefined || vb === "";
      if (aNull && bNull) return 0;
      if (aNull) return 1;
      if (bNull) return -1;

      if (isNumericValue(va) && isNumericValue(vb)) {
        return (Number(va) - Number(vb)) * factor;
      }

      return (
        String(va).localeCompare(String(vb), undefined, {
          numeric: true,
          sensitivity: "base"
        }) * factor
      );
    });
  }, [res?.rows, sortConfig]);

  if (turn.role === "user") {
    return (
      <div className="msg-row msg-row-user">
        <div className="user-bubble">{turn.question}</div>
      </div>
    );
  }

  if (turn.role === "error" && turn.error) {
    return (
      <div className="msg-row msg-row-bot">
        <div className="error-card">
          <div className="error-head">
            <AlertTriangle size={18} />
            <strong>
              {turn.error.code === "UNSAFE_SQL"
                ? "Blocked by SQL Safety Guard"
                : "Could Not Process Query"}
            </strong>
          </div>
          <p>{turn.error.message}</p>
          {turn.error.suggestions && turn.error.suggestions.length > 0 && (
            <div className="suggestion-wrap">
              <span className="muted-text">Try asking:</span>
              <div className="chip-group">
                {turn.error.suggestions.map((s) => (
                  <button
                    key={s}
                    type="button"
                    className="prompt-chip"
                    onClick={() => onSelectSuggestion(s)}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (!res) return null;

  const handleSortColumn = (col: string) => {
    setSortConfig((prev) => {
      if (!prev || prev.key !== col) {
        return { key: col, direction: "asc" };
      }
      if (prev.direction === "asc") {
        return { key: col, direction: "desc" };
      }
      return null;
    });
  };

  const handleCopyAnswer = async () => {
    const ok = await copyTextToClipboard(res.textualAnswer);
    if (ok) {
      setCopiedAnswer(true);
      setTimeout(() => setCopiedAnswer(false), 2000);
    }
  };

  const handleCopyCsv = async () => {
    const csv = rowsToCsv(res.columns, sortedRows);
    const ok = await copyTextToClipboard(csv);
    if (ok) {
      setCopiedCsv(true);
      setTimeout(() => setCopiedCsv(false), 2000);
    }
  };

  const handleCopyMarkdown = async () => {
    const md = rowsToMarkdown(res.columns, sortedRows);
    const ok = await copyTextToClipboard(md);
    if (ok) {
      setCopiedMd(true);
      setTimeout(() => setCopiedMd(false), 2000);
    }
  };

  const handleCopySql = async () => {
    const ok = await copyTextToClipboard(res.sql);
    if (ok) {
      setCopiedSql(true);
      setTimeout(() => setCopiedSql(false), 2000);
    }
  };

  const numericColumns = new Set(
    res.columns.filter((col) =>
      res.rows.some((row) => typeof row[col] === "number")
    )
  );

  return (
    <div className="msg-row msg-row-bot">
      <div className="analyst-card">
        <div className="analyst-meta-bar">
          <div className="meta-left">
            <span className="meta-pill">
              <Sparkles size={13} />
              {res.aiMode === "llm" ? "LLM Planner" : "Deterministic Planner"}
            </span>
            {res.aiModel && (
              <span className="meta-pill meta-pill-model" title="Active Planner Model">
                <Cpu size={13} />
                {res.aiModel}
              </span>
            )}
            <span className="meta-pill meta-pill-neutral">
              Tables: {res.relevantTables.join(", ")}
            </span>
            <span className="meta-pill meta-pill-mono">{res.executionMs} ms</span>
          </div>
          <div className="meta-actions">
            <button type="button" className="copy-pill" onClick={handleCopyAnswer}>
              {copiedAnswer ? <Check size={14} /> : <Copy size={14} />}
              <span>{copiedAnswer ? "Copied Answer" : "Copy Answer"}</span>
            </button>
            <button
              type="button"
              className="copy-pill"
              onClick={() => setShowSql((prev) => !prev)}
              aria-expanded={showSql}
            >
              <Code2 size={14} />
              <span>{showSql ? "Hide SQL" : "View SQL"}</span>
            </button>
          </div>
        </div>

        <p className="textual-answer">{res.textualAnswer}</p>

        {res.kpis.length > 0 && (
          <div className="kpi-grid">
            {res.kpis.map((kpi) => (
              <div className="kpi-card" key={kpi.label}>
                <span className="kpi-label">{kpi.label}</span>
                <strong className="kpi-value">{kpi.value}</strong>
                {kpi.helper && <span className="kpi-helper">{kpi.helper}</span>}
              </div>
            ))}
          </div>
        )}

        {showSql && (
          <div className="sql-drawer">
            <div className="panel-header">
              <span>Validated Read-Only SQL</span>
              <button type="button" className="copy-pill" onClick={handleCopySql}>
                {copiedSql ? <Check size={14} /> : <Copy size={14} />}
                <span>{copiedSql ? "Copied SQL" : "Copy SQL"}</span>
              </button>
            </div>
            <pre>{res.sql}</pre>
          </div>
        )}

        {res.chart && (
          <ChartRenderer chart={res.chart} rows={res.rows} theme={theme} />
        )}

        {res.rows.length > 0 && (
          <div className="table-box">
            <div className="panel-header">
              <span className="table-title">
                <TableIcon size={15} />
                <span>Query Data</span>
                <span className="row-count-chip">{res.rows.length} rows</span>
              </span>
              <div className="table-actions">
                <button
                  type="button"
                  className="copy-pill"
                  onClick={handleCopyMarkdown}
                  title="Copy table as GitHub-Flavored Markdown"
                >
                  {copiedMd ? <Check size={14} /> : <FileText size={14} />}
                  <span>{copiedMd ? "Copied MD" : "Copy Markdown"}</span>
                </button>
                <button
                  type="button"
                  className="copy-pill"
                  onClick={handleCopyCsv}
                  title="Copy table as CSV"
                >
                  {copiedCsv ? <Check size={14} /> : <Copy size={14} />}
                  <span>{copiedCsv ? "Copied CSV" : "Copy CSV"}</span>
                </button>
              </div>
            </div>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    {res.columns.map((col) => {
                      const isSorted = sortConfig?.key === col;
                      const ariaSort = isSorted
                        ? sortConfig.direction === "asc"
                          ? "ascending"
                          : "descending"
                        : "none";
                      const isNumCol = numericColumns.has(col);

                      return (
                        <th
                          key={col}
                          scope="col"
                          aria-sort={ariaSort}
                          className={isNumCol ? "col-numeric" : undefined}
                        >
                          <button
                            type="button"
                            className={`sort-header-btn ${isSorted ? "is-sorted" : ""}`}
                            onClick={() => handleSortColumn(col)}
                            title={`Sort by ${col}`}
                          >
                            <span>{col}</span>
                            {isSorted ? (
                              sortConfig.direction === "asc" ? (
                                <ArrowUp size={13} />
                              ) : (
                                <ArrowDown size={13} />
                              )
                            ) : (
                              <ArrowUpDown size={12} className="sort-idle-icon" />
                            )}
                          </button>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {sortedRows.map((row, idx) => (
                    <tr key={idx}>
                      {res.columns.map((col) => {
                        const val = row[col];
                        const isNum = numericColumns.has(col) || typeof val === "number";
                        return (
                          <td key={col} className={isNum ? "col-numeric" : undefined}>
                            {formatCellValue(val)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
