import type { ProjectStat } from "../../shared/types";
import { fmtCost, fmtNumber, fmtTokens } from "../format";

export function ProjectTable({ stats }: { stats: ProjectStat[] }) {
  return (
    <div className="panel">
      <div className="panel-title">按项目</div>
      <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>项目</th>
            <th className="num">请求</th>
            <th className="num">会话</th>
            <th className="num">输入</th>
            <th className="num">输出</th>
            <th className="num">总 tokens</th>
            <th className="num">费用</th>
          </tr>
        </thead>
        <tbody>
          {stats.map((p) => (
            <tr key={p.directory}>
              <td title={p.directory}>{p.name}</td>
              <td className="num">{fmtNumber(p.requests)}</td>
              <td className="num">{fmtNumber(p.sessions)}</td>
              <td className="num">{fmtTokens(p.inputTokens)}</td>
              <td className="num">{fmtTokens(p.outputTokens)}</td>
              <td className="num">{fmtTokens(p.totalTokens)}</td>
              <td className="num">{fmtCost(p.cost)}</td>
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
