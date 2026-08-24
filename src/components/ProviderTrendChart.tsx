import { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { ProviderTrendPoint } from "../../shared/types";
import { fmtBucket, fmtCost, fmtTokens } from "../format";
import { useResolvedTheme } from "../theme";

type Metric = "tokens" | "cost";

interface Palette {
  grid: string;
  tick: string;
  series: string[];
}

/** 最多展示前 8 个供应商,其余合并为"其他" */
const TOP_N = 8;
const OTHER = "其他";

const PALETTES: Record<"dark" | "light", Palette> = {
  dark: {
    grid: "#262b38",
    tick: "#8b93a7",
    // 前 8 色给具体供应商,最后一色灰色固定给"其他"
    series: ["#60a5fa", "#4ade80", "#fb923c", "#c084fc", "#f472b6", "#facc15", "#2dd4bf", "#a3e635", "#94a3b8"],
  },
  light: {
    grid: "#e3e7ef",
    tick: "#67718a",
    series: ["#2563eb", "#16a34a", "#ea580c", "#9333ea", "#db2777", "#ca8a04", "#0d9488", "#65a30d", "#64748b"],
  },
};

function colorAt(palette: Palette, i: number): string {
  return palette.series[Math.min(i, palette.series.length - 1)];
}

function TooltipBox({ active, payload, label, metric }: any) {
  if (!active || !payload?.length) return null;
  const fmt = metric === "cost" ? fmtCost : fmtTokens;
  const rows = payload.filter((p: any) => p.value > 0).sort((a: any, b: any) => b.value - a.value);
  const total = rows.reduce((s: number, p: any) => s + p.value, 0);
  return (
    <div className="chart-tooltip">
      <div className="chart-tooltip-title">{fmtBucket(String(label))}</div>
      {rows.map((p: any) => (
        <div className="chart-tooltip-row" key={p.name}>
          <span className="dot" style={{ background: p.stroke ?? p.color ?? p.fill }} />
          <span>{p.name}</span>
          <span className="num">{fmt(p.value)}</span>
        </div>
      ))}
      {rows.length > 1 && (
        <div className="chart-tooltip-row">
          <span className="muted">合计</span>
          <span className="num">{fmt(total)}</span>
        </div>
      )}
    </div>
  );
}

export function ProviderTrendChart({
  points,
  names,
}: {
  points: ProviderTrendPoint[];
  /** providerId -> 展示名(来自按供应商表格的数据) */
  names: Record<string, string>;
}) {
  const theme = useResolvedTheme();
  const palette = PALETTES[theme];
  const [metric, setMetric] = useState<Metric>("tokens");

  // 按区间内总 token 排序,取前 TOP_N 个供应商,其余合并为"其他"
  const series = useMemo(() => {
    const totals = new Map<string, number>();
    for (const p of points) {
      for (const [id, v] of Object.entries(p.providers)) {
        totals.set(id, (totals.get(id) ?? 0) + v.tokens);
      }
    }
    const sorted = [...totals.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
    return sorted.length > TOP_N ? [...sorted.slice(0, TOP_N), OTHER] : sorted;
  }, [points]);

  const labelOf = (id: string) => names[id] ?? id;

  // dataKey 用函数取值,避免键被 Recharts 当成嵌套路径
  const data = useMemo(() => {
    const topSet = new Set(series.filter((s) => s !== OTHER));
    return points.map((p) => {
      const row: Record<string, number | string> = { bucket: p.bucket, label: fmtBucket(p.bucket) };
      for (const id of series) row[id] = 0;
      for (const [id, v] of Object.entries(p.providers)) {
        const key = topSet.has(id) ? id : series.includes(OTHER) ? OTHER : null;
        if (key != null) row[key] = (row[key] as number) + v[metric];
      }
      return row;
    });
  }, [points, series, metric]);

  const hourly = String(data[0]?.bucket ?? "").includes("T");
  const fmt = metric === "cost" ? fmtCost : fmtTokens;

  return (
    <div className="panel">
      <div className="panel-title-row">
        <div className="panel-title">
          供应商用量趋势<span className="panel-sub">{hourly ? "按小时 · 堆叠" : "按天 · 堆叠"}</span>
        </div>
        <div className="seg">
          <button
            className={`chip ${metric === "tokens" ? "active" : ""}`}
            onClick={() => setMetric("tokens")}
          >
            Token
          </button>
          <button
            className={`chip ${metric === "cost" ? "active" : ""}`}
            onClick={() => setMetric("cost")}
          >
            费用
          </button>
        </div>
      </div>
      {series.length === 0 ? (
        <div className="empty">暂无数据</div>
      ) : (
        <>
          <ResponsiveContainer width="100%" height={320}>
            <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
              <defs>
                {series.map((_, i) => (
                  <linearGradient id={`provider-trend-${i}`} key={i} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={colorAt(palette, i)} stopOpacity={0.45} />
                    <stop offset="100%" stopColor={colorAt(palette, i)} stopOpacity={0.04} />
                  </linearGradient>
                ))}
              </defs>
              <CartesianGrid stroke={palette.grid} strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fill: palette.tick, fontSize: 11 }}
                tickLine={false}
                axisLine={{ stroke: palette.grid }}
                minTickGap={24}
              />
              <YAxis
                tickFormatter={(v) => fmt(v)}
                tick={{ fill: palette.tick, fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                width={56}
              />
              <Tooltip content={<TooltipBox metric={metric} />} />
              {series.map((id, i) => (
                <Area
                  key={id}
                  stackId="providers"
                  type="monotone"
                  dataKey={(row: any) => row[id]}
                  name={labelOf(id)}
                  stroke={colorAt(palette, i)}
                  strokeWidth={1.5}
                  fill={`url(#provider-trend-${i})`}
                  isAnimationActive={false}
                />
              ))}
            </AreaChart>
          </ResponsiveContainer>
          <div className="legend">
            {series.map((id, i) => (
              <span className="legend-item" key={id} title={id}>
                <span className="dot" style={{ background: colorAt(palette, i) }} />
                {labelOf(id)}
              </span>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
