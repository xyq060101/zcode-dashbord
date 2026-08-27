import type { ErrorStats } from "../../shared/types";
import { fmtNumber, fmtPercent } from "../format";
import { PartyPopper } from "lucide-react";

const ZERO: ErrorStats = {
  total: 0,
  completed: 0,
  error: 0,
  cancelled: 0,
  cancelledByUser: 0,
  retriedRequests: 0,
  contextExceeded: 0,
  groups: [],
};

export function ErrorPanel({ stats }: { stats: ErrorStats | null }) {
  const s = stats ?? ZERO;
  return (
    <div className="panel">
      <div className="panel-title">
        错误与取消<span className="panel-sub">含所有状态的请求</span>
      </div>
      <div className="stat-chips">
        <div className="stat-chip">
          <span className="stat-chip-label">总请求</span>
          <span className="stat-chip-value">{fmtNumber(s.total)}</span>
        </div>
        <div className="stat-chip">
          <span className="stat-chip-label">错误</span>
          <span className={`stat-chip-value ${s.error ? "text-err" : ""}`}>
            {fmtNumber(s.error)}
            <span className="stat-chip-hint">{fmtPercent(s.error, s.total)}</span>
          </span>
        </div>
        <div className="stat-chip">
          <span className="stat-chip-label">取消</span>
          <span className="stat-chip-value">
            {fmtNumber(s.cancelled)}
            <span className="stat-chip-hint">手动 {fmtNumber(s.cancelledByUser)}</span>
          </span>
        </div>
        <div className="stat-chip">
          <span className="stat-chip-label">触发重试</span>
          <span className="stat-chip-value">{fmtNumber(s.retriedRequests)}</span>
        </div>
        <div className="stat-chip">
          <span className="stat-chip-label">上下文超限</span>
          <span className="stat-chip-value">{fmtNumber(s.contextExceeded)}</span>
        </div>
      </div>
      <div className="table-wrap">
      <table className="table">
        <thead>
          <tr>
            <th>类型</th>
            <th>错误码</th>
            <th className="num">次数</th>
            <th>最近错误消息</th>
          </tr>
        </thead>
        <tbody>
          {s.groups.map((g, i) => (
            <tr key={i}>
              <td className="mono">{g.errorType || "-"}</td>
              <td className="mono">{g.errorCode || "-"}</td>
              <td className="num">{fmtNumber(g.count)}</td>
              <td className="title-cell muted" title={g.sampleMessage ?? undefined}>
                {g.sampleMessage || "-"}
              </td>
            </tr>
          ))}
          {s.groups.length === 0 && (
            <tr>
              <td colSpan={4} className="empty">
                <span className="empty-note">
                  <PartyPopper size={14} />
                  没有错误记录
                </span>
              </td>
            </tr>
          )}
        </tbody>
      </table>
      </div>
    </div>
  );
}
