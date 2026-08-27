import type { ModelStat } from "../../shared/types";
import { fmtCost, fmtNumber, fmtTokens } from "../format";

export function ModelTable({ stats }: { stats: ModelStat[] }) {
  return (
    <div className="panel">
      <div className="panel-title">按模型</div>
      <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>模型</th>
            <th className="num">请求</th>
            <th className="num">会话</th>
            <th className="num">输入</th>
            <th className="num">输出</th>
            <th className="num">缓存读</th>
            <th className="num">缓存写</th>
            <th className="num">费用</th>
          </tr>
        </thead>
        <tbody>
          {stats.map((m) => (
            <tr key={m.modelId}>
              <td>
                <span className="model-id">{m.modelId}</span>
                {!m.priced && <span className="badge warn">未配置价格</span>}
              </td>
              <td className="num">{fmtNumber(m.requests)}</td>
              <td className="num">{fmtNumber(m.sessions)}</td>
              <td className="num">{fmtTokens(m.inputTokens)}</td>
              <td className="num">{fmtTokens(m.outputTokens)}</td>
              <td className="num">{fmtTokens(m.cacheReadTokens)}</td>
              <td className="num">{fmtTokens(m.cacheCreateTokens)}</td>
              <td className="num">{fmtCost(m.cost)}</td>
            </tr>
          ))}
          {stats.length === 0 && (
            <tr>
              <td colSpan={8} className="empty">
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
