export function fmtTokens(n: number | null | undefined): string {
  const v = n ?? 0;
  const abs = Math.abs(v);
  if (abs >= 1e9) return (v / 1e9).toFixed(2) + "B";
  if (abs >= 1e6) return (v / 1e6).toFixed(2) + "M";
  if (abs >= 1e3) return (v / 1e3).toFixed(1) + "k";
  return String(v);
}

export function fmtNumber(n: number | null | undefined): string {
  return (n ?? 0).toLocaleString("zh-CN");
}

export function fmtCost(n: number | null | undefined): string {
  const v = n ?? 0;
  if (v !== 0 && Math.abs(v) < 0.01) return "$" + v.toFixed(4);
  return "$" + v.toFixed(2);
}

/** 占比:part/total,total 为 0 时返回 "-" */
export function fmtPercent(part: number, total: number): string {
  if (!total) return "-";
  return `${((part / total) * 100).toFixed(1)}%`;
}

export function fmtDuration(ms: number | null | undefined): string {
  if (ms == null) return "-";
  if (ms < 1000) return `${Math.round(ms)}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  return `${Math.floor(ms / 60_000)}m${Math.round((ms % 60_000) / 1000)}s`;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** 趋势图分桶键 → 展示标签 */
export function fmtBucket(bucket: string): string {
  // "2026-08-21T14:00:00"(小时)或 "2026-08-21"(天)
  const m = bucket.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):00:00)?$/);
  if (!m) return bucket;
  const md = `${m[2]}-${m[3]}`;
  return m[4] != null ? `${md} ${m[4]}:00` : md;
}

export function fmtTimestamp(epochMs: number): string {
  const d = new Date(epochMs);
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
