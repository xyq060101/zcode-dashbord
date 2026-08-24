import { Fragment, useState } from "react";
import type { ProviderStat } from "../../shared/types";
import { fmtCost, fmtNumber, fmtTokens } from "../format";
import { ChevronDown, ChevronRight } from "lucide-react";

export function ProviderTable({ stats }: { stats: ProviderStat[] }) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const toggle = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="panel">
      <div className="panel-title">按供应商</div>
      <table className="table">
        <thead>
          <tr>
            <th>供应商</th>
            <th className="num">请求</th>
            <th className="num">会话</th>
            <th className="num">输入</th>
            <th className="num">输出</th>
            <th className="num">缓存读</th>
            <th className="num">缓存写</th>
            <th className="num">总 tokens</th>
            <th className="num">费用</th>
            <th className="num">错误</th>
          </tr>
        </thead>
        <tbody>
          {stats.map((p) => (
            <Fragment key={p.providerId}>
              <tr
                className={`row-expandable${expanded.has(p.providerId) ? " row-expanded" : ""}`}
                onClick={() => toggle(p.providerId)}
                title={p.providerId}
              >
                <td>
                  <span className="expand-caret">
                    {expanded.has(p.providerId) ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                  </span>
                  {p.name}
                  {p.models.length > 0 && <span className="muted-note">({p.models.length} 模型)</span>}
                </td>
                <td className="num">{fmtNumber(p.requests)}</td>
                <td className="num">{fmtNumber(p.sessions)}</td>
                <td className="num">{fmtTokens(p.inputTokens)}</td>
                <td className="num">{fmtTokens(p.outputTokens)}</td>
                <td className="num">{fmtTokens(p.cacheReadTokens)}</td>
                <td className="num">{fmtTokens(p.cacheCreateTokens)}</td>
                <td className="num">{fmtTokens(p.totalTokens)}</td>
                <td className="num">{fmtCost(p.cost)}</td>
                <td className="num">{p.errors > 0 ? fmtNumber(p.errors) : "—"}</td>
              </tr>
              {expanded.has(p.providerId) && p.models.length > 0 && (
                <tr className="detail-row">
                  <td colSpan={10}>
                    <table className="table inner-table">
                      <thead>
                        <tr>
                          <th>模型</th>
                          <th className="num">请求</th>
                          <th className="num">会话</th>
                          <th className="num">输入</th>
                          <th className="num">输出</th>
                          <th className="num">缓存读</th>
                          <th className="num">缓存写</th>
                          <th className="num">总 tokens</th>
                          <th className="num">费用</th>
                        </tr>
                      </thead>
                      <tbody>
                        {p.models.map((m) => (
                          <tr key={m.modelId}>
                            <td>{m.modelId}</td>
                            <td className="num">{fmtNumber(m.requests)}</td>
                            <td className="num">{fmtNumber(m.sessions)}</td>
                            <td className="num">{fmtTokens(m.inputTokens)}</td>
                            <td className="num">{fmtTokens(m.outputTokens)}</td>
                            <td className="num">{fmtTokens(m.cacheReadTokens)}</td>
                            <td className="num">{fmtTokens(m.cacheCreateTokens)}</td>
                            <td className="num">{fmtTokens(m.totalTokens)}</td>
                            <td className="num">{fmtCost(m.cost)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
          {stats.length === 0 && (
            <tr>
              <td colSpan={10} className="empty">
                该时间范围内没有数据
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
