import type { ToolStat } from "../../shared/types";
import { fmtDuration, fmtNumber, fmtPercent } from "../format";

export function ToolStatsPanel({ stats }: { stats: ToolStat[] }) {
  // 第一名的调用量作为比例条的满格基准
  const maxCalls = stats[0]?.calls ?? 0;
  return (
    <div className="panel">
      <div className="panel-title">
        工具调用统计<span className="panel-sub">{fmtNumber(stats.length)} 种工具</span>
      </div>
      <table className="table">
        <thead>
          <tr>
            <th>工具</th>
            <th className="num">调用</th>
            <th className="num">取消</th>
            <th className="num">错误</th>
            <th className="num">错误率</th>
            <th className="num">平均耗时</th>
            <th className="num">最大耗时</th>
          </tr>
        </thead>
        <tbody>
          {stats.map((t) => (
            <tr key={t.toolName}>
              <td>
                <div className="bar-cell">
                  <div
                    className="bar-fill"
                    style={{ width: `${maxCalls ? (t.calls / maxCalls) * 100 : 0}%` }}
                  />
                  <span className="mono" title={t.toolName}>
                    {t.toolName}
                  </span>
                </div>
              </td>
              <td className="num">{fmtNumber(t.calls)}</td>
              <td className="num muted">{t.cancelled || "-"}</td>
              <td className="num">
                {t.errors ? <span className="badge err">{fmtNumber(t.errors)}</span> : "-"}
              </td>
              <td className="num muted">{t.errors ? fmtPercent(t.errors, t.calls) : "-"}</td>
              <td className="num">{fmtDuration(t.avgMs)}</td>
              <td className="num">{fmtDuration(t.maxMs)}</td>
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
  );
}
