import { useRef, useState } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend
} from "recharts";
import { Copy, Check } from "lucide-react";
import type { ChartConfig } from "../types/analyst";
import { copyChartAsPng } from "../utils/exportUtils";

interface ChartRendererProps {
  chart: ChartConfig;
  rows: Array<Record<string, string | number | null>>;
}

export function ChartRenderer({ chart, rows }: ChartRendererProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);

  if (chart.type === "none" || !rows.length) {
    return null;
  }

  const formatValue = (val: unknown): string => {
    const num = Number(val);
    if (Number.isNaN(num)) return String(val ?? "");
    const formatted = num >= 1000 ? num.toLocaleString("en-US", { maximumFractionDigits: 2 }) : String(num);
    return `${chart.valuePrefix ?? ""}${formatted}${chart.valueSuffix ?? ""}`;
  };

  const handleCopyChart = async () => {
    const ok = await copyChartAsPng(containerRef.current);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="chart-box" ref={containerRef}>
      <div className="panel-header">
        <h4>{chart.title}</h4>
        <button
          type="button"
          className="copy-pill"
          onClick={handleCopyChart}
          title="Copy chart as PNG (or download)"
        >
          {copied ? <Check size={14} /> : <Copy size={14} />}
          <span>{copied ? "Copied PNG" : "Copy Chart"}</span>
        </button>
      </div>

      <div className="chart-canvas">
        <ResponsiveContainer width="100%" height={300}>
          {chart.type === "line" ? (
            <LineChart data={rows} margin={{ top: 10, right: 20, left: 10, bottom: 16 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" />
              <XAxis dataKey={chart.xKey} stroke="#94a3b8" fontSize={12} />
              <YAxis stroke="#94a3b8" fontSize={12} tickFormatter={formatValue} />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#0f172a",
                  border: "1px solid rgba(56,189,248,0.4)",
                  borderRadius: "10px",
                  color: "#f8fafc"
                }}
                formatter={(value: number | string) => formatValue(value)}
              />
              <Legend />
              {chart.series.map((s) => (
                <Line
                  key={s.key}
                  type="monotone"
                  dataKey={s.key}
                  name={s.label}
                  stroke={s.color}
                  strokeWidth={2.5}
                  dot={{ r: 4 }}
                  activeDot={{ r: 6 }}
                />
              ))}
            </LineChart>
          ) : (
            <BarChart data={rows} margin={{ top: 10, right: 20, left: 10, bottom: 24 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" />
              <XAxis
                dataKey={chart.xKey}
                stroke="#94a3b8"
                fontSize={11}
                interval={0}
                angle={rows.length > 4 ? -14 : 0}
                textAnchor={rows.length > 4 ? "end" : "middle"}
                height={rows.length > 4 ? 54 : 30}
              />
              <YAxis stroke="#94a3b8" fontSize={12} tickFormatter={formatValue} />
              <Tooltip
                contentStyle={{
                  backgroundColor: "#0f172a",
                  border: "1px solid rgba(56,189,248,0.4)",
                  borderRadius: "10px",
                  color: "#f8fafc"
                }}
                formatter={(value: number | string) => formatValue(value)}
              />
              <Legend />
              {chart.series.map((s) => (
                <Bar
                  key={s.key}
                  dataKey={s.key}
                  name={s.label}
                  fill={s.color}
                  radius={[6, 6, 0, 0]}
                />
              ))}
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
    </div>
  );
}
