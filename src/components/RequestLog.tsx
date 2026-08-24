import { Fragment, useEffect, useRef, useState } from "react";
import type { RequestGroup, RequestLogResponse, RequestRow } from "../../shared/types";
import { api, type Range } from "../api";
import { fmtCost, fmtDuration, fmtNumber, fmtTimestamp, fmtTokens } from "../format";

const STATUS_CLASS: Record<string, string> = {
  completed: "ok",
  error: "err",
  cancelled: "warn",
  running: "info",
};

/** 每页根会话数(分页单位是主会话分组,不是请求行) */
const PAGE_SIZE = 10;

const isSubagentRow = (r: RequestRow) => r.taskType === "subagent_child";

function GroupHead({ group }: { group: RequestGroup }) {
  const input = group.requests.reduce((s, r) => s + r.inputTokens, 0);
  const output = group.requests.reduce((s, r) => s + r.outputTokens, 0);
  const cost = group.requests.reduce((s, r) => s + r.cost, 0);
  return (
    <>
      <span className="group-title" title={group.title ?? group.sessionId}>
        {group.title ?? "(无标题会话)"}
      </span>
      <span className="group-meta">
        <span>{group.project}</span>
        <span>{fmtNumber(group.requests.length)} 条</span>
        <span>
          {fmtTokens(input)} → {fmtTokens(output)}
        </span>
        <span>{fmtCost(cost)}</span>
      </span>
    </>
  );
}

export function RequestLog({ range, reloadKey }: { range: Range; reloadKey: number }) {
  const [data, setData] = useState<RequestLogResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  /** 默认全部收起,只展示会话分组头;点开的会话记在这里 */
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  useEffect(() => {
    setPage(1);
    setExpanded(new Set());
  }, [range]);

  // 切换范围/翻页时才清空旧数据;定时刷新触发的 reload 保留旧数据,拿到新数据后原位替换,避免闪烁
  const prevQueryRef = useRef<{ range: Range; page: number } | null>(null);
  useEffect(() => {
    let alive = true;
    const prev = prevQueryRef.current;
    prevQueryRef.current = { range, page };
    if (!prev || prev.range !== range || prev.page !== page) {
      setData(null);
      setError(null);
    }
    api.requests(range, page, PAGE_SIZE).then(
      (d) => {
        if (alive) setData(d);
      },
      (e) => {
        if (alive) setError(String(e));
      },
    );
    return () => {
      alive = false;
    };
  }, [range, page, reloadKey]);

  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  const toggleGroup = (sessionId: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(sessionId)) next.delete(sessionId);
      else next.add(sessionId);
      return next;
    });

  return (
    <div className="panel">
      <div className="panel-title">
        请求日志
        {data && <span className="panel-sub">{fmtNumber(data.total)} 个会话</span>}
      </div>
      <table className="table">
        <thead>
          <tr>
            <th>时间</th>
            <th>模型</th>
            <th>项目</th>
            <th>会话</th>
            <th>Agent</th>
            <th>状态</th>
            <th className="num">耗时</th>
            <th className="num">输入</th>
            <th className="num">输出</th>
            <th className="num">缓存读</th>
            <th className="num">费用</th>
          </tr>
        </thead>
        <tbody>
          {(data?.groups ?? []).map((g) => {
            const open = expanded.has(g.sessionId);
            return (
              <Fragment key={g.sessionId}>
                <tr className="row-expandable group-head" onClick={() => toggleGroup(g.sessionId)}>
                  <td colSpan={11}>
                    <div className="group-head-inner">
                      <span className="expand-caret">{open ? "▾" : "▸"}</span>
                      <GroupHead group={g} />
                    </div>
                  </td>
                </tr>
                {open &&
                  g.requests.map((r) => {
                    const child = isSubagentRow(r);
                    return (
                      <tr key={r.id} className={child ? "child-row" : undefined}>
                        <td className={"mono" + (child ? " child-indent" : "")}>
                          {child && <span className="child-mark">↳</span>}
                          {fmtTimestamp(r.startedAt)}
                        </td>
                        <td>{r.modelId}</td>
                        <td title={r.project}>{r.project}</td>
                        <td className="title-cell" title={r.title ?? ""}>
                          {r.title ?? "-"}
                        </td>
                        <td>
                          <span className={"agent-chip" + (child ? " subagent" : "")}>
                            {r.agent ?? "-"}
                          </span>
                        </td>
                        <td>
                          <span className={"badge " + (STATUS_CLASS[r.status] ?? "")}>{r.status}</span>
                        </td>
                        <td className="num">{fmtDuration(r.durationMs)}</td>
                        <td className="num">{fmtTokens(r.inputTokens)}</td>
                        <td className="num">{fmtTokens(r.outputTokens)}</td>
                        <td className="num">{fmtTokens(r.cacheReadTokens)}</td>
                        <td className="num">{fmtCost(r.cost)}</td>
                      </tr>
                    );
                  })}
              </Fragment>
            );
          })}
          {!data && !error && (
            <tr>
              <td colSpan={11} className="empty">
                加载中…
              </td>
            </tr>
          )}
          {error && (
            <tr>
              <td colSpan={11} className="empty">
                加载失败:{error}
              </td>
            </tr>
          )}
          {data && data.groups.length === 0 && (
            <tr>
              <td colSpan={11} className="empty">
                该时间范围内没有数据
              </td>
            </tr>
          )}
        </tbody>
      </table>
      {totalPages > 1 && (
        <div className="pager">
          <button disabled={page <= 1} onClick={() => setPage(page - 1)}>
            上一页
          </button>
          <span>
            {page} / {totalPages}
          </span>
          <button disabled={page >= totalPages} onClick={() => setPage(page + 1)}>
            下一页
          </button>
        </div>
      )}
    </div>
  );
}
