import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { TrendPoint } from "../../shared/types";
import { fmtBucket, fmtCost, fmtTokens } from "../format";
import { useResolvedTheme } from "../theme";

const SERIES = [
  { key: "inputTokens", name: "输入" },
  { key: "outputTokens", name: "输出" },
  { key: "cacheCreateTokens", name: "缓存写" },
  { key: "cacheReadTokens", name: "缓存读" },
] as const;

const PALETTES = {
  dark: {
    grid: "#262b38",
    tick: "#8b93a7",
    cost: "#f43f5e",
    series: ["#60a5fa", "#4ade80", "#fb923c", "#c084fc"],
  },
  light: {
    grid: "#e3e7ef",
    tick: "#67718a",
    cost: "#dc2626",
    series: ["#2563eb", "#16a34a", "#ea580c", "#9333ea"],
  },
} as const;

function TooltipBox({ active, payload, label }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="chart-tooltip">
      <div className="chart-tooltip-title">{fmtBucket(String(label))}</div>
      {payload.map((p: any) => (
        <div className="chart-tooltip-row" key={p.dataKey}>
          <span className="dot" style={{ background: p.stroke ?? p.color }} />
          <span>{p.name}</span>
          <span className="num">
            {p.dataKey === "cost" ? fmtCost(p.value) : fmtTokens(p.value)}
          </span>
        </div>
      ))}
    </div>
  );
}

export function TrendChart({ points }: { points: TrendPoint[] }) {
  const theme = useResolvedTheme();
  const palette = PALETTES[theme];
  const data = points.map((p) => ({ ...p, label: fmtBucket(p.bucket) }));
  const hourly = data[0]?.bucket.includes("T") ?? false;

  return (
    <div className="panel">
      <div className="panel-title">用量趋势{hourly ? "(按小时)" : "(按天)"}</div>
      <ResponsiveContainer width="100%" height={320}>
        <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
          <defs>
            {SERIES.map((s, i) => (
              <linearGradient id={`grad-${s.key}`} key={s.key} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={palette.series[i]} stopOpacity={0.45} />
                <stop offset="100%" stopColor={palette.series[i]} stopOpacity={0.04} />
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
            yAxisId="tokens"
            tickFormatter={(v) => fmtTokens(v)}
            tick={{ fill: palette.tick, fontSize: 11 }}
            tickLine={false}
            axisLine={false}
            width={52}
          />
          <YAxis
            yAxisId="cost"
            orientation="right"
            tickFormatter={(v) => "$" + v}
            tick={{ fill: palette.cost, fontSize: 11 }}
            tickLine={false}
            axisLine={false}
            width={52}
          />
          <Tooltip content={<TooltipBox />} />
          {SERIES.map((s, i) => (
            <Area
              key={s.key}
              yAxisId="tokens"
              type="monotone"
              dataKey={s.key}
              name={s.name}
              stroke={palette.series[i]}
              strokeWidth={1.5}
              fill={`url(#grad-${s.key})`}
              isAnimationActive={false}
            />
          ))}
          <Line
            yAxisId="cost"
            type="monotone"
            dataKey="cost"
            name="费用"
            stroke={palette.cost}
            strokeWidth={1.5}
            strokeDasharray="5 3"
            dot={false}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
      <div className="legend">
        {SERIES.map((s, i) => (
          <span className="legend-item" key={s.key}>
            <span className="dot" style={{ background: palette.series[i] }} />
            {s.name}
          </span>
        ))}
        <span className="legend-item">
          <span className="dot dash" style={{ background: palette.cost }} />
          费用
        </span>
      </div>
    </div>
  );
}
