import type { LatencyStat } from "../../shared/types";
import { fmtDuration, fmtNumber } from "../format";

export function LatencyPanel({ stats }: { stats: LatencyStat[] }) {
  return (
    <div className="panel">
      <div className="panel-title">
        模型延迟<span className="panel-sub">端到端耗时 · 首 token 延迟</span>
      </div>
      <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>模型</th>
            <th className="num">请求</th>
            <th className="num">平均</th>
            <th className="num">P50</th>
            <th className="num">P95</th>
            <th className="num">首token P50</th>
            <th className="num">首token P95</th>
          </tr>
        </thead>
        <tbody>
          {stats.map((m) => (
            <tr key={m.modelId}>
              <td>
                <span className="model-id">{m.modelId}</span>
              </td>
              <td className="num">{fmtNumber(m.requests)}</td>
              <td className="num">{fmtDuration(m.avgMs)}</td>
              <td className="num">{fmtDuration(m.p50Ms)}</td>
              <td className="num">{fmtDuration(m.p95Ms)}</td>
              <td className="num">{fmtDuration(m.ttftP50Ms)}</td>
              <td className="num">{fmtDuration(m.ttftP95Ms)}</td>
            </tr>
          ))}
          {stats.length === 0 && (
            <tr>
              <td colSpan={7} className="empty">
                该时间范围内没有数据
              </td>
            </tr>
          )}
        </tbody>
      </table>
      </div>
    </div>
  );
}
