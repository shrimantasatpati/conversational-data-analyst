import { Database } from "lucide-react";
import type { TableSchemaInfo } from "../types/analyst";

interface SchemaPanelProps {
  tables: TableSchemaInfo[];
  loading: boolean;
}

export function SchemaPanel({ tables, loading }: SchemaPanelProps) {
  return (
    <aside className="schema-sidebar">
      <div className="sidebar-title">
        <Database size={16} />
        <span>Banking Datasets (SQLite)</span>
      </div>

      {loading ? (
        <p className="muted-text">Loading schema...</p>
      ) : (
        <div className="schema-list">
          {tables.map((table) => (
            <div className="schema-card" key={table.tableName}>
              <div className="schema-card-head">
                <strong>{table.tableName}</strong>
                <span className="row-badge">{table.rowCount} rows</span>
              </div>
              <div className="col-tags">
                {table.columns.map((col) => (
                  <span className="col-tag" key={col.name} title={col.type}>
                    {col.name}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </aside>
  );
}
