import { Fragment, useEffect, useMemo, useState } from "react";
import type { ZModelEntry, ZProviderConfig, ZProviderEntry } from "../../shared/types";
import { api } from "../api";
import { ChevronDown, ChevronRight, RefreshCw } from "lucide-react";

/**
 * 危险操作的两步确认按钮:Tauri 的 WKWebView 里 window.confirm 不弹窗、静默返回 false,
 * 所以第一次点击只进入"待确认"态,再点一次才真正执行(3 秒不点自动复原)
 */
function DangerousButton({
  label,
  confirmLabel,
  disabled,
  onConfirm,
}: {
  label: string;
  confirmLabel: string;
  disabled?: boolean;
  onConfirm: () => void;
}) {
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    if (!armed) return;
    const t = window.setTimeout(() => setArmed(false), 3000);
    return () => window.clearTimeout(t);
  }, [armed]);

  return (
    <button
      className={"btn danger" + (armed ? " armed" : "")}
      disabled={disabled}
      onBlur={() => setArmed(false)}
      onClick={() => {
        if (!armed) {
          setArmed(true);
          return;
        }
        setArmed(false);
        onConfirm();
      }}
    >
      {armed ? confirmLabel : label}
    </button>
  );
}

/** 统一的变更执行器:调接口、拿写后的最新配置刷新列表、收集错误 */
type Act = (action: () => Promise<ZProviderConfig>) => Promise<boolean>;

/** limit 草稿解析:空串=null(删除字段),非负整数=数值,其余=undefined(非法) */
function toLimitValue(s: string): number | null | undefined {
  const t = s.trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isInteger(n) && n >= 0 ? n : undefined;
}

function limitToDraft(v: number | null): string {
  return v === null ? "" : String(v);
}

// 常用档位预置;数值与主流模型的实际配置对齐(K 按 1024,M 按 1048576)
const CONTEXT_PRESETS = [
  { label: "32K", value: 32768 },
  { label: "64K", value: 65536 },
  { label: "128K", value: 131072 },
  { label: "200K", value: 200000 },
  { label: "256K", value: 262144 },
  { label: "512K", value: 524288 },
  { label: "1M", value: 1048576 },
];

const OUTPUT_PRESETS = [
  { label: "4K", value: 4096 },
  { label: "8K", value: 8192 },
  { label: "16K", value: 16384 },
  { label: "32K", value: 32768 },
  { label: "64K", value: 65536 },
  { label: "128K", value: 131072 },
];

/**
 * 上限输入 = 预设下拉 + 自定义数字框。值是草稿字符串(与 toLimitValue 配合):
 * 匹配预设时隐藏数字框;resetKey 变化(外部刷新/保存回填)时退出自定义态
 */
function LimitInput({
  presets,
  value,
  resetKey,
  onChange,
}: {
  presets: { label: string; value: number }[];
  value: string;
  resetKey?: string;
  onChange: (v: string) => void;
}) {
  const [customMode, setCustomMode] = useState(false);

  useEffect(() => {
    setCustomMode(false);
  }, [resetKey]);

  const matched = presets.find((p) => String(p.value) === value);
  const selValue = customMode || (value !== "" && !matched) ? "custom" : value;

  return (
    <span className="limit-input">
      <select
        value={selValue}
        onChange={(e) => {
          const v = e.target.value;
          if (v === "custom") {
            setCustomMode(true);
          } else {
            setCustomMode(false);
            onChange(v);
          }
        }}
      >
        <option value="">未设置</option>
        {presets.map((p) => (
          <option key={p.value} value={p.value}>
            {p.label}
          </option>
        ))}
        <option value="custom">自定义…</option>
      </select>
      {selValue === "custom" && (
        <input
          className="price-input"
          type="number"
          min="0"
          value={value}
          placeholder="token 数"
          autoFocus
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </span>
  );
}

/** 单个模型行:limit 手改后点保存,模态开关即点即存 */
function ModelRow({
  providerId,
  m,
  act,
}: {
  providerId: string;
  m: ZModelEntry;
  act: Act;
}) {
  const [contextDraft, setContextDraft] = useState(limitToDraft(m.contextLimit));
  const [outputDraft, setOutputDraft] = useState(limitToDraft(m.outputLimit));

  useEffect(() => {
    setContextDraft(limitToDraft(m.contextLimit));
    setOutputDraft(limitToDraft(m.outputLimit));
  }, [m.contextLimit, m.outputLimit]);

  const ctx = toLimitValue(contextDraft);
  const out = toLimitValue(outputDraft);
  const dirty =
    ctx !== undefined && out !== undefined &&
    (ctx !== m.contextLimit || out !== m.outputLimit);

  return (
    <tr>
      <td>{m.name}</td>
      <td>
        <LimitInput
          presets={CONTEXT_PRESETS}
          value={contextDraft}
          resetKey={`ctx:${m.contextLimit}`}
          onChange={setContextDraft}
        />
      </td>
      <td>
        <LimitInput
          presets={OUTPUT_PRESETS}
          value={outputDraft}
          resetKey={`out:${m.outputLimit}`}
          onChange={setOutputDraft}
        />
      </td>
      <td onClick={(e) => e.stopPropagation()}>
        <input
          type="checkbox"
          checked={m.inputImage}
          title="modalities.input 含 image"
          onChange={(e) =>
            act(() =>
              api.setProviderModelInputModalities(providerId, m.name, e.target.checked, m.inputVideo),
            )
          }
        />
      </td>
      <td onClick={(e) => e.stopPropagation()}>
        <input
          type="checkbox"
          checked={m.inputVideo}
          title="modalities.input 含 video"
          onChange={(e) =>
            act(() =>
              api.setProviderModelInputModalities(providerId, m.name, m.inputImage, e.target.checked),
            )
          }
        />
      </td>
      <td>
        <button
          className="btn"
          disabled={!dirty}
          title={dirty ? "保存上下文/输出上限" : "修改后再保存"}
          onClick={() => act(() => api.setProviderModelLimits(providerId, m.name, ctx!, out!))}
        >
          保存
        </button>
        <DangerousButton
          label="删除"
          confirmLabel="确认删除?"
          onConfirm={() => act(() => api.removeProviderModel(providerId, m.name))}
        />
      </td>
    </tr>
  );
}

/** 一个供应商的模型配置表:增删改都在这里 */
function ModelConfigTable({
  providerId,
  models,
  onChanged,
}: {
  providerId: string;
  models: ZModelEntry[];
  onChanged: (c: ZProviderConfig) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [newContext, setNewContext] = useState("");
  const [newOutput, setNewOutput] = useState("");

  const act: Act = async (action) => {
    setError(null);
    try {
      onChanged(await action());
      return true;
    } catch (e) {
      setError(String(e));
      return false;
    }
  };

  const canAdd = newName.trim() !== "" && toLimitValue(newContext) !== undefined && toLimitValue(newOutput) !== undefined;

  const add = async () => {
    if (
      await act(() =>
        api.addProviderModel(
          providerId,
          newName.trim(),
          toLimitValue(newContext) ?? null,
          toLimitValue(newOutput) ?? null,
        ),
      )
    ) {
      setNewName("");
      setNewContext("");
      setNewOutput("");
    }
  };

  return (
    <div className="kv-block">
      <div className="kv-label">
        模型配置<span className="muted-note">新增默认仅文本输入,用开关打开图像/视频;留空的上限不会写入</span>
      </div>
      <table className="table inner-table model-table">
        <thead>
          <tr>
            <th>模型 ID</th>
            <th>上下文上限</th>
            <th>输出上限</th>
            <th>图像输入</th>
            <th>视频输入</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {models.map((m) => (
            <ModelRow key={m.name} providerId={providerId} m={m} act={act} />
          ))}
          {models.length === 0 && (
            <tr>
              <td colSpan={6} className="empty">
                暂无模型,可在下方添加
              </td>
            </tr>
          )}
        </tbody>
      </table>
      <div className="form-card">
        <div className="kv-label">新增模型</div>
        <div className="form-row">
          <label className="form-field grow">
            <span>模型 ID</span>
            <input
              className="text-input"
              value={newName}
              placeholder="如 glm-5.3"
              onChange={(e) => setNewName(e.target.value)}
            />
          </label>
          <label className="form-field">
            <span>上下文上限</span>
            <LimitInput
              presets={CONTEXT_PRESETS}
              value={newContext}
              onChange={setNewContext}
            />
          </label>
          <label className="form-field">
            <span>输出上限</span>
            <LimitInput
              presets={OUTPUT_PRESETS}
              value={newOutput}
              onChange={setNewOutput}
            />
          </label>
          <button className="btn primary" disabled={!canAdd} onClick={add}>
            添加
          </button>
        </div>
        {error && <div className="error-note">{error}</div>}
      </div>
    </div>
  );
}

/**
 * zcode 配置里的单个供应商:主行是名称/类型/启停开关,
 * 展开后管理 baseURL、API Key 与模型配置(密钥只在输入框里临时存在,提交即清空)
 */
function ProviderRow({ p, onChanged }: { p: ZProviderEntry; onChanged: (c: ZProviderConfig) => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [baseUrlDraft, setBaseUrlDraft] = useState(p.baseURL ?? "");
  const [keyDraft, setKeyDraft] = useState("");
  // 远程模型列表(从接口拉取)与勾选状态
  const [remoteModels, setRemoteModels] = useState<string[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [fetching, setFetching] = useState(false);

  const configured = useMemo(() => new Set(p.models.map((m) => m.name)), [p.models]);

  // 列表刷新(含本行保存成功)后让草稿跟上已保存的值
  useEffect(() => {
    setBaseUrlDraft(p.baseURL ?? "");
  }, [p.baseURL]);

  const toggleOpen = () => {
    const next = !open;
    setOpen(next);
    if (!next) {
      setRemoteModels(null);
      setPicked(new Set());
      setError(null);
    }
  };

  const pullRemote = async () => {
    setFetching(true);
    setError(null);
    try {
      const list = await api.fetchProviderModels(p.id);
      setRemoteModels(list);
      // 默认只勾选尚未配置的
      setPicked(new Set(list.filter((n) => !configured.has(n))));
    } catch (e) {
      setError(String(e));
    } finally {
      setFetching(false);
    }
  };

  const importPicked = async () => {
    if (await run(() => api.addProviderModels(p.id, [...picked]))) setPicked(new Set());
  };

  const run: Act = async (action) => {
    setBusy(true);
    setError(null);
    try {
      onChanged(await action());
      return true;
    } catch (e) {
      setError(String(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  return (
    <Fragment>
      <tr className="row-expandable" onClick={toggleOpen} title={p.id}>
        <td>
          <span className="expand-caret">
            {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
          </span>
          {p.name}
          <span className={"badge " + (p.builtin ? "info" : "plain")}>
            {p.builtin ? "内置" : "自定义"}
          </span>
          {!p.enabled && (
            <span className="badge warn">已停用</span>
          )}
          {p.systemDisabledReason && (
            <span className="muted-note">系统禁用:{p.systemDisabledReason}</span>
          )}
        </td>
        <td className="muted">{p.kind ?? "—"}</td>
        <td className="muted">{p.models.length > 0 ? `${p.models.length} 个模型` : "—"}</td>
        <td onClick={(e) => e.stopPropagation()}>
          <button
            role="switch"
            aria-checked={p.enabled}
            className={"switch" + (p.enabled ? " on" : "")}
            disabled={busy}
            title={p.enabled ? "点击禁用该供应商" : "点击启用该供应商"}
            onClick={() => run(() => api.setProviderEnabled(p.id, !p.enabled))}
          />
        </td>
      </tr>
      {open && (
        <tr className="detail-row">
          <td colSpan={4}>
            <div className="form-card">
              <div className="kv-label">连接配置</div>
              <div className="form-row">
                <label className="form-field grow">
                  <span>Base URL</span>
                  <input
                    className="text-input"
                    value={baseUrlDraft}
                    placeholder={p.baseURL ?? "未设置"}
                    onChange={(e) => setBaseUrlDraft(e.target.value)}
                  />
                </label>
                <button
                  className="btn"
                  disabled={busy || baseUrlDraft === (p.baseURL ?? "")}
                  onClick={() =>
                    run(() =>
                      api.setProviderBaseUrl(
                        p.id,
                        baseUrlDraft.trim() ? baseUrlDraft : null,
                      ),
                    )
                  }
                >
                  保存
                </button>
              </div>
              <div className="form-row">
                <label className="form-field grow">
                  <span>
                    API Key ·{" "}
                    {p.hasApiKey
                      ? p.apiKeyHint
                        ? `已设置 ••••${p.apiKeyHint}`
                        : "已设置"
                      : "未设置"}
                  </span>
                  <input
                    className="text-input"
                    type="password"
                    value={keyDraft}
                    placeholder="输入新 Key(不会显示已设置的)"
                    onChange={(e) => setKeyDraft(e.target.value)}
                  />
                </label>
                <button
                  className="btn"
                  disabled={busy || !keyDraft.trim()}
                  onClick={async () => {
                    if (await run(() => api.setProviderApiKey(p.id, keyDraft))) setKeyDraft("");
                  }}
                >
                  更新
                </button>
                {p.hasApiKey && (
                  <DangerousButton
                    label="清除"
                    confirmLabel="确认清除 Key?"
                    disabled={busy}
                    onConfirm={() => {
                      void run(() => api.setProviderApiKey(p.id, null)).then((ok) => {
                        if (ok) setKeyDraft("");
                      });
                    }}
                  />
                )}
              </div>
            </div>

            <ModelConfigTable providerId={p.id} models={p.models} onChanged={onChanged} />

            <div className="kv-row">
              <span className="kv-label">远程模型</span>
              <button
                className="btn"
                disabled={busy || fetching || !p.baseURL}
                title={p.baseURL ? "从该供应商的接口拉取可用模型列表" : "需先设置并保存 Base URL"}
                onClick={pullRemote}
              >
                {fetching ? "拉取中…" : "从接口拉取"}
              </button>
              {!p.hasApiKey && p.baseURL && (
                <span className="muted-note">未设置 API Key,将以匿名请求尝试</span>
              )}
            </div>

            {remoteModels !== null && (
              <div className="pick-block">
                <div className="pick-actions">
                  <span className="muted">
                    接口返回 {remoteModels.length} 个模型,已选 {picked.size} 个未配置项
                  </span>
                  <button
                    className="btn"
                    disabled={busy}
                    onClick={() =>
                      setPicked(new Set(remoteModels.filter((n) => !configured.has(n))))
                    }
                  >
                    全选未配置
                  </button>
                  <button
                    className="btn primary"
                    disabled={picked.size === 0 || busy}
                    onClick={importPicked}
                  >
                    导入选中({picked.size})
                  </button>
                  <button className="btn" onClick={() => setRemoteModels(null)}>
                    收起列表
                  </button>
                </div>
                <div className="pick-box">
                  {remoteModels.map((name) => {
                    const isConfigured = configured.has(name);
                    return (
                      <label key={name} className={"pick-item" + (isConfigured ? " configured" : "")}>
                        <input
                          type="checkbox"
                          disabled={isConfigured || busy}
                          checked={isConfigured || picked.has(name)}
                          onChange={(e) => {
                            const next = new Set(picked);
                            if (e.target.checked) next.add(name);
                            else next.delete(name);
                            setPicked(next);
                          }}
                        />
                        <span>{name}</span>
                        {isConfigured && <span className="badge info">已配置</span>}
                      </label>
                    );
                  })}
                  {remoteModels.length === 0 && (
                    <span className="muted">接口没有返回任何模型</span>
                  )}
                </div>
              </div>
            )}

            {error && <div className="error-note">{error}</div>}
          </td>
        </tr>
      )}
    </Fragment>
  );
}

export function ProviderPanel() {
  const [config, setConfig] = useState<ZProviderConfig | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const reload = async () => {
    setLoading(true);
    try {
      setConfig(await api.providerConfig());
      setError(null);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void reload();
  }, []);

  return (
    <div className="panel">
      <div className="panel-title-row">
        <div className="panel-title">
          zcode 供应商
          {config && <span className="panel-sub mono">{config.path}</span>}
        </div>
        <button
          className="btn"
          disabled={loading}
          title="重新读取配置文件(zcode CLI 等外部改动也一并生效)"
          onClick={() => void reload()}
        >
          <RefreshCw size={12} className={loading ? "spin" : undefined} />
          {loading ? "刷新中…" : "刷新"}
        </button>
      </div>
      <p className="panel-hint">
        修改直接写入 zcode 配置文件,每次写入前自动备份到同目录(config.json.bak-时间戳,保留最近
        5 份);正在运行的 zcode 会话可能需重启才生效。
      </p>
      {error && <p className="error-note">读取配置失败:{error}</p>}
      <table className="table">
        <thead>
          <tr>
            <th>供应商</th>
            <th>类型</th>
            <th>模型</th>
            <th>启用</th>
          </tr>
        </thead>
        <tbody>
          {config?.providers.map((p) => (
            <ProviderRow key={p.id} p={p} onChanged={setConfig} />
          ))}
          {config && config.providers.length === 0 && (
            <tr>
              <td colSpan={4} className="empty">
                配置文件里没有供应商
              </td>
            </tr>
          )}
          {!config && !error && (
            <tr>
              <td colSpan={4} className="empty">
                加载中…
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
