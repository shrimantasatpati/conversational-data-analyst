import { useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Database,
  KeyRound,
  Link2,
  Play,
  TableProperties
} from "lucide-react";
import type { TableSchemaInfo } from "../types/analyst";

interface SchemaPanelProps {
  tables: TableSchemaInfo[];
  loading: boolean;
  onQueryTable: (question: string) => void;
  disabled?: boolean;
}

const TABLE_PRIMARY_KEY_MAP: Record<string, string> = {
  branches: "branch_id",
  customers: "customer_id",
  onboarding_applications: "application_id",
  transactions: "transaction_id"
};

const TABLE_SAMPLE_QUESTIONS: Record<string, string> = {
  onboarding_applications: "Show monthly onboarding applications by customer segment.",
  branches: "Which branches have the highest rejection rate?",
  customers: "Show the top five customers by transaction value.",
  transactions: "Show monthly transaction volume and total value."
};

function getColumnKeyHint(tableName: string, columnName: string): "PK" | "FK" | null {
  const expectedPk = TABLE_PRIMARY_KEY_MAP[tableName];
  if (expectedPk && columnName === expectedPk) {
    return "PK";
  }
  const singularPrefix = tableName.replace(/ies$/, "y").replace(/s$/, "");
  if (columnName === "id" || columnName === `${singularPrefix}_id`) {
    return "PK";
  }
  if (columnName.endsWith("_id")) {
    return "FK";
  }
  return null;
}

function getSampleQuestionForTable(tableName: string): string {
  return (
    TABLE_SAMPLE_QUESTIONS[tableName] ??
    `Show a summary breakdown of ${tableName.replace(/_/g, " ")}.`
  );
}

export function SchemaPanel({
  tables,
  loading,
  onQueryTable,
  disabled = false
}: SchemaPanelProps) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const toggleTable = (tableName: string) => {
    setCollapsed((prev) => ({
      ...prev,
      [tableName]: !prev[tableName]
    }));
  };

  return (
    <aside className="schema-sidebar" aria-label="Database Schema Explorer">
      <div className="sidebar-header">
        <div className="sidebar-title">
          <Database size={16} />
          <span>Banking Datasets</span>
        </div>
        {!loading && (
          <span className="sidebar-count">{tables.length} tables</span>
        )}
      </div>

      {loading ? (
        <div className="schema-skeleton-list" aria-busy="true">
          <div className="schema-skeleton" />
          <div className="schema-skeleton" />
          <div className="schema-skeleton" />
        </div>
      ) : tables.length === 0 ? (
        <p className="muted-text">No tables available. Ensure backend API is reachable.</p>
      ) : (
        <div className="schema-list">
          {tables.map((table) => {
            const isCollapsed = Boolean(collapsed[table.tableName]);
            const sampleQuestion = getSampleQuestionForTable(table.tableName);

            return (
              <section className="schema-card" key={table.tableName}>
                <button
                  type="button"
                  className="schema-card-toggle"
                  onClick={() => toggleTable(table.tableName)}
                  aria-expanded={!isCollapsed}
                >
                  <span className="schema-name-wrap">
                    {isCollapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                    <TableProperties size={13} className="schema-table-icon" />
                    <strong className="schema-table-name">{table.tableName}</strong>
                  </span>
                  <span className="row-badge">
                    {table.rowCount.toLocaleString("en-US")} rows
                  </span>
                </button>

                {!isCollapsed && (
                  <>
                    <ul className="col-list">
                      {table.columns.map((col) => {
                        const keyHint = getColumnKeyHint(table.tableName, col.name);
                        return (
                          <li
                            className="col-row"
                            key={col.name}
                            title={`${col.name} (${col.type})${keyHint ? ` · ${keyHint}` : ""}`}
                          >
                            <span className="col-name-group">
                              {keyHint === "PK" && (
                                <span className="key-badge key-pk" title="Primary Key">
                                  <KeyRound size={10} />
                                  PK
                                </span>
                              )}
                              {keyHint === "FK" && (
                                <span className="key-badge key-fk" title="Foreign Key">
                                  <Link2 size={10} />
                                  FK
                                </span>
                              )}
                              <span className="col-name">{col.name}</span>
                            </span>
                            <span className="col-type-pill">{col.type}</span>
                          </li>
                        );
                      })}
                    </ul>

                    <div className="schema-card-footer">
                      <button
                        type="button"
                        className="query-table-btn"
                        onClick={() => onQueryTable(sampleQuestion)}
                        disabled={disabled}
                        title={sampleQuestion}
                      >
                        <Play size={11} />
                        <span>Query this table</span>
                      </button>
                    </div>
                  </>
                )}
              </section>
            );
          })}
        </div>
      )}
    </aside>
  );
}
