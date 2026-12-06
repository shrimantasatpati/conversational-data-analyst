import { useEffect, useRef, useState } from "react";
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
import { BarChart3, Check, Copy, TrendingUp } from "lucide-react";
import type { ChartConfig } from "../types/analyst";
import { copyChartAsPng } from "../utils/exportUtils";

interface ChartRendererProps {
  chart: ChartConfig;
  rows: Array<Record<string, string | number | null>>;
  theme?: "dark" | "light";
}

export function ChartRenderer({ chart, rows, theme = "dark" }: ChartRendererProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);
  const [chartMode, setChartMode] = useState<"bar" | "line">(
    chart.type === "line" ? "line" : "bar"
  );

  useEffect(() => {
    setChartMode(chart.type === "line" ? "line" : "bar");
  }, [chart.type, chart.title]);

  if (chart.type === "none" || !rows.length) {
    return null;
  }

  const isLight = theme === "light";
  const gridStroke = isLight ? "rgba(15, 23, 42, 0.08)" : "rgba(148, 163, 184, 0.14)";
  const axisStroke = isLight ? "#64748b" : "#94a3b8";
  const tooltipStyle = isLight
    ? {
        backgroundColor: "#ffffff",
        border: "1px solid rgba(2, 132, 199, 0.35)",
        borderRadius: "10px",
        color: "#0f172a",
        boxShadow: "0 8px 24px rgba(15, 23, 42, 0.08)"
      }
    : {
        backgroundColor: "#0f172a",
        border: "1px solid rgba(56, 189, 248, 0.4)",
        borderRadius: "10px",
        color: "#f8fafc",
        boxShadow: "0 8px 24px rgba(2, 6, 23, 0.45)"
      };

  const formatValue = (val: unknown): string => {
    const num = Number(val);
    if (Number.isNaN(num)) return String(val ?? "");
    const formatted =
      num >= 1000
        ? num.toLocaleString("en-US", { maximumFractionDigits: 2 })
        : String(num);
    return `${chart.valuePrefix ?? ""}${formatted}${chart.valueSuffix ?? ""}`;
  };

  const handleCopyChart = async () => {
    const bgColor = isLight ? "#ffffff" : "#0d1424";
    const ok = await copyChartAsPng(containerRef.current, bgColor);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="chart-box" ref={containerRef}>
      <div className="panel-header chart-header">
        <div className="chart-title-group">
          <h4>{chart.title}</h4>
          {chart.yAxisLabel && <span className="chart-subtitle">{chart.yAxisLabel}</span>}
        </div>
        <div className="chart-controls">
          <div className="segmented-toggle" role="group" aria-label="Chart visualization type">
            <button
              type="button"
              className={`seg-btn ${chartMode === "bar" ? "is-active" : ""}`}
              onClick={() => setChartMode("bar")}
              aria-pressed={chartMode === "bar"}
              title="Switch to Bar Chart"
            >
              <BarChart3 size={13} />
              <span>Bar</span>
            </button>
            <button
              type="button"
              className={`seg-btn ${chartMode === "line" ? "is-active" : ""}`}
              onClick={() => setChartMode("line")}
              aria-pressed={chartMode === "line"}
              title="Switch to Line Chart"
            >
              <TrendingUp size={13} />
              <span>Line</span>
            </button>
          </div>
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
      </div>

      <div className="chart-canvas">
        <ResponsiveContainer width="100%" height={300}>
          {chartMode === "line" ? (
            <LineChart data={rows} margin={{ top: 10, right: 20, left: 10, bottom: 16 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
              <XAxis dataKey={chart.xKey} stroke={axisStroke} fontSize={12} />
              <YAxis stroke={axisStroke} fontSize={12} tickFormatter={formatValue} />
              <Tooltip
                contentStyle={tooltipStyle}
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
              <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
              <XAxis
                dataKey={chart.xKey}
                stroke={axisStroke}
                fontSize={11}
                interval={0}
                angle={rows.length > 4 ? -14 : 0}
                textAnchor={rows.length > 4 ? "end" : "middle"}
                height={rows.length > 4 ? 54 : 30}
              />
              <YAxis stroke={axisStroke} fontSize={12} tickFormatter={formatValue} />
              <Tooltip
                contentStyle={tooltipStyle}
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
