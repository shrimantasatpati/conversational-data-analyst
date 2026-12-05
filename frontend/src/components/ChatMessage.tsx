import { useState } from "react";
import { Copy, Check, Code2, Table as TableIcon, AlertTriangle, Sparkles } from "lucide-react";
import type { ChatTurn } from "../types/analyst";
import { ChartRenderer } from "./ChartRenderer";
import { copyTextToClipboard, rowsToCsv } from "../utils/exportUtils";

interface ChatMessageProps {
  turn: ChatTurn;
  onSelectSuggestion: (question: string) => void;
}

export function ChatMessage({ turn, onSelectSuggestion }: ChatMessageProps) {
  const [copiedAnswer, setCopiedAnswer] = useState(false);
  const [copiedCsv, setCopiedCsv] = useState(false);
  const [showSql, setShowSql] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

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

  const res = turn.result;
  if (!res) return null;

  const handleCopyAnswer = async () => {
    const ok = await copyTextToClipboard(res.textualAnswer);
    if (ok) {
      setCopiedAnswer(true);
      setTimeout(() => setCopiedAnswer(false), 2000);
    }
  };

  const handleCopyCsv = async () => {
    const csv = rowsToCsv(res.columns, res.rows);
    const ok = await copyTextToClipboard(csv);
    if (ok) {
      setCopiedCsv(true);
      setTimeout(() => setCopiedCsv(false), 2000);
    }
  };

  const handleCopySql = async () => {
    const ok = await copyTextToClipboard(res.sql);
    if (ok) {
      setCopiedSql(true);
      setTimeout(() => setCopiedSql(false), 2000);
    }
  };

  return (
    <div className="msg-row msg-row-bot">
      <div className="analyst-card">
        <div className="analyst-meta-bar">
          <div className="meta-left">
            <span className="meta-pill">
              <Sparkles size={13} />
              {res.aiMode === "llm" ? "LLM Planner" : "Deterministic Planner"}
            </span>
            <span className="meta-pill">Tables: {res.relevantTables.join(", ")}</span>
            <span className="meta-pill">{res.executionMs} ms</span>
          </div>
          <div className="meta-actions">
            <button type="button" className="copy-pill" onClick={handleCopyAnswer}>
              {copiedAnswer ? <Check size={14} /> : <Copy size={14} />}
              <span>{copiedAnswer ? "Copied Answer" : "Copy Answer"}</span>
            </button>
            <button type="button" className="copy-pill" onClick={() => setShowSql((prev) => !prev)}>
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

        {res.chart && <ChartRenderer chart={res.chart} rows={res.rows} />}

        {res.rows.length > 0 && (
          <div className="table-box">
            <div className="panel-header">
              <span className="table-title">
                <TableIcon size={15} />
                Query Data ({res.rows.length} rows)
              </span>
              <button type="button" className="copy-pill" onClick={handleCopyCsv}>
                {copiedCsv ? <Check size={14} /> : <Copy size={14} />}
                <span>{copiedCsv ? "Copied CSV" : "Copy CSV"}</span>
              </button>
            </div>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    {res.columns.map((col) => (
                      <th key={col}>{col}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {res.rows.map((row, idx) => (
                    <tr key={idx}>
                      {res.columns.map((col) => (
                        <td key={col}>
                          {row[col] === null || row[col] === undefined ? "—" : String(row[col])}
                        </td>
                      ))}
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
