import { useEffect, useState } from "react";
import type { PriceEntry, PricingMap } from "../../shared/types";
import { api } from "../api";

interface Row {
  modelId: string;
  input: string;
  output: string;
  cacheRead: string;
  cacheWrite: string;
}

function toRow(modelId: string, e?: Partial<PriceEntry>): Row {
  return {
    modelId,
    input: String(e?.input ?? 0),
    output: String(e?.output ?? 0),
    cacheRead: String(e?.cacheRead ?? 0),
    cacheWrite: String(e?.cacheWrite ?? 0),
  };
}

/** 模型单价编辑面板(原"单价设置"弹窗的页面化版本);保存后由 App 触发统计刷新 */
export function PricingPanel({ onSaved }: { onSaved: () => void }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [newModel, setNewModel] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([api.pricing(), api.models({})])
      .then(([pricing, models]) => {
        const ids = new Set<string>([...Object.keys(pricing), ...models.map((m) => m.modelId)]);
        setRows([...ids].sort().map((id) => toRow(id, pricing[id])));
      })
      .catch((e) => setError(String(e)));
  }, []);

  const update = (i: number, field: keyof Omit<Row, "modelId">, value: string) => {
    setRows(rows.map((r, j) => (j === i ? { ...r, [field]: value } : r)));
  };

  const save = async () => {
    setSaving(true);
    try {
      const map: PricingMap = {};
      for (const r of rows) {
        if (!r.modelId.trim()) continue;
        map[r.modelId.trim()] = {
          input: Number(r.input) || 0,
          output: Number(r.output) || 0,
          cacheRead: Number(r.cacheRead) || 0,
          cacheWrite: Number(r.cacheWrite) || 0,
        };
      }
      await api.savePricing(map);
      onSaved();
    } catch (e) {
      setError(String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="panel">
      <div className="panel-title">模型单价</div>
      <p className="panel-hint">
        单位:$ / 百万 tokens。缓存写指 cache creation。未配置的模型费用按 0 计。
      </p>
      <table className="table">
        <thead>
          <tr>
            <th>模型 ID</th>
            <th>输入 $/M</th>
            <th>输出 $/M</th>
            <th>缓存读 $/M</th>
            <th>缓存写 $/M</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.modelId + i}>
              <td className="model-id">{r.modelId}</td>
              {(["input", "output", "cacheRead", "cacheWrite"] as const).map((f) => (
                <td key={f}>
                  <input
                    className="price-input"
                    type="number"
                    min="0"
                    step="0.01"
                    value={r[f]}
                    onChange={(e) => update(i, f, e.target.value)}
                  />
                </td>
              ))}
            </tr>
          ))}
          {rows.length === 0 && !error && (
            <tr>
              <td colSpan={5} className="empty">
                加载中…
              </td>
            </tr>
          )}
        </tbody>
      </table>
      <div className="add-model">
        <input
          placeholder="新增模型 ID,如 glm-5.3"
          value={newModel}
          onChange={(e) => setNewModel(e.target.value)}
        />
        <button
          onClick={() => {
            if (newModel.trim() && !rows.some((r) => r.modelId === newModel.trim())) {
              setRows([...rows, toRow(newModel.trim())]);
            }
            setNewModel("");
          }}
        >
          添加
        </button>
      </div>
      {error && <p className="error-note">{error}</p>}
      <div className="panel-actions">
        <button className="btn primary" disabled={saving} onClick={save}>
          {saving ? "保存中…" : "保存单价"}
        </button>
      </div>
    </div>
  );
}
