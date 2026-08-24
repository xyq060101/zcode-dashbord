import type { Summary } from "../../shared/types";
import { fmtCost, fmtNumber, fmtTokens } from "../format";

export function SummaryCards({ summary }: { summary: Summary | null }) {
  const cards = summary
    ? [
        { label: "请求数", value: fmtNumber(summary.requests), hint: `${fmtNumber(summary.sessions)} 个会话` },
        { label: "输入 tokens", value: fmtTokens(summary.inputTokens), hint: `含推理 ${fmtTokens(summary.reasoningTokens)}` },
        { label: "输出 tokens", value: fmtTokens(summary.outputTokens), hint: "" },
        {
          label: "缓存 tokens",
          value: fmtTokens(summary.cacheReadTokens + summary.cacheCreateTokens),
          hint: `读 ${fmtTokens(summary.cacheReadTokens)} · 写 ${fmtTokens(summary.cacheCreateTokens)}`,
        },
        { label: "总 tokens", value: fmtTokens(summary.inputTokens + summary.outputTokens + summary.cacheReadTokens + summary.cacheCreateTokens), hint: "" },
        {
          label: "估算费用",
          value: fmtCost(summary.cost),
          hint:
            summary.unpricedModels.length > 0
              ? `${summary.unpricedModels.length} 个模型未配置单价`
              : "",
          warn: summary.unpricedModels.length > 0,
        },
      ]
    : Array.from({ length: 6 }, () => ({ label: "", value: "…", hint: "" }));

  return (
    <div className="cards">
      {cards.map((c, i) => (
        <div className="card" key={i}>
          <div className="card-label">{c.label}</div>
          <div className="card-value">{c.value}</div>
          <div className={"card-hint" + (c.warn ? " warn" : "")}>{c.hint}</div>
        </div>
      ))}
    </div>
  );
}
