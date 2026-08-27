import { useMemo, useState } from "react";
import { CalendarRange } from "lucide-react";
import type { Range } from "../api";
import { Dropdown, type DropdownOption } from "./Dropdown";

export type Preset = "today" | "yesterday" | "7d" | "30d" | "all" | "custom";

const PRESETS: Array<{ key: Preset; label: string }> = [
  { key: "today", label: "今天" },
  { key: "yesterday", label: "昨天" },
  { key: "7d", label: "近 7 天" },
  { key: "30d", label: "近 30 天" },
  { key: "all", label: "全部" },
];

function startOfToday(): number {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function startOfYesterday(): number {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** 自定义范围明细:日期由日历选取,时刻精确到秒;结束后也可取「此刻」 */
export interface CustomRange {
  fromDate: string; // YYYY-MM-DD
  toDate: string; // YYYY-MM-DD;结束后为「此刻」时可空
  fromTime: string; // HH:MM:SS
  toTime: string; // HH:MM:SS
  endNow: boolean; // 结束 = 刷新那一刻:查询不传上界,服务端按当次时刻截取
}

const EMPTY_CUSTOM: CustomRange = {
  fromDate: "",
  toDate: "",
  fromTime: "00:00:00",
  toTime: "23:59:59",
  endNow: false,
};

const TIME_RE = /^(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?$/;

/** 宽松解析用户敲入的时刻(可省略秒),合法则归一化为 HH:MM:SS,否则返回 null */
function normTime(raw: string): string | null {
  const m = TIME_RE.exec(raw.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  const s = Number(m[3] ?? 0);
  if (h > 23 || mi > 59 || s > 59) return null;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(h)}:${p(mi)}:${p(s)}`;
}

function stamp(date?: string, time?: string): number | undefined {
  if (!date || !time) return undefined;
  const ms = new Date(`${date}T${time}`).getTime();
  return Number.isFinite(ms) ? ms : undefined;
}

/** 把 preset(+自定义范围)换算成查询范围 */
export function useRange(): {
  preset: Preset;
  setPreset: (p: Preset) => void;
  custom: CustomRange;
  setCustom: (patch: Partial<CustomRange>) => void;
  resetCustom: () => void;
  range: Range;
} {
  const [preset, setPresetState] = useState<Preset>("today");
  const [custom, setCustomState] = useState<CustomRange>(EMPTY_CUSTOM);

  const setPreset = (p: Preset) => {
    setPresetState(p);
    if (p !== "custom") setCustomState(EMPTY_CUSTOM);
  };

  const setCustom = (patch: Partial<CustomRange>) => {
    setCustomState((c) => ({ ...c, ...patch }));
    if (patch.fromDate !== undefined || patch.toDate !== undefined) setPresetState("custom");
  };

  const resetCustom = () => setCustomState(EMPTY_CUSTOM);

  // 用 useMemo 稳定 range 的对象身份,避免依赖它的 useEffect 无限循环。
  // 预设范围不设 to:上界由服务端按每次查询的时刻决定,定时刷新才能查到新产生的数据;
  // 自定义选了「此刻」同理也不设 to。固定的结束时刻按含该整秒计(+999ms),
  // 与旧版「当天 23:59:59」的上界口径一致。
  const range = useMemo(() => {
    const now = Date.now();
    switch (preset) {
      case "today":
        return { from: startOfToday() };
      // 昨天的数据不会新增,固定上界为今天零点
      case "yesterday":
        return { from: startOfYesterday(), to: startOfToday() };
      case "7d":
        return { from: now - 7 * 86400_000 };
      case "30d":
        return { from: now - 30 * 86400_000 };
      case "custom": {
        const from = stamp(custom.fromDate, custom.fromTime);
        // 「此刻」不传上界;没选完结束日期也不传(避免半选状态拦掉全部数据)
        const to =
          !custom.endNow ? stamp(custom.toDate, custom.toTime) : undefined;
        return { from, to: to === undefined ? undefined : to + 999 };
      }
      default:
        return {};
    }
  }, [preset, custom]);

  return { preset, setPreset, custom, setCustom, resetCustom, range };
}

const DOW = ["一", "二", "三", "四", "五", "六", "日"];

function toKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate(),
  ).padStart(2, "0")}`;
}

function parseKey(s: string): Date {
  return new Date(s + "T00:00:00");
}

type RangeCalendarProps = {
  custom: CustomRange;
  onChange: (patch: Partial<CustomRange>) => void;
  onClear: () => void;
  onDone: () => void;
};

type CalMode = "days" | "months" | "years";
const YEARS_PER_PAGE = 12;

/**
 * 秒级时刻输入:草稿只在编辑中生效;失焦/回车校验归一化后提交,
 * 非法输入标红,失焦回退到已提交值。
 */
function TimeField({
  value,
  disabled,
  onCommit,
}: {
  value: string;
  disabled?: boolean;
  onCommit: (t: string) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const invalid = draft !== null && normTime(draft) === null;
  return (
    <input
      className={"cal-time-input" + (invalid ? " invalid" : "")}
      value={draft ?? value}
      disabled={disabled}
      placeholder="--:--:--"
      spellCheck={false}
      aria-label="时刻"
      onFocus={(e) => e.currentTarget.select()}
      onBlur={() => {
        if (draft !== null) {
          const n = normTime(draft);
          if (n) onCommit(n);
        }
        setDraft(null);
      }}
      onChange={(e) => setDraft(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
    />
  );
}

/** 范围日历:先点开始再点结束,替代原生 date input;标题里的年/月可点开快选面板 */
function RangeCalendar({ custom, onChange, onClear, onDone }: RangeCalendarProps) {
  const { fromDate, toDate, fromTime, toTime, endNow } = custom;
  const now = new Date();
  const nowY = now.getFullYear();
  const nowM = now.getMonth();
  const [view, setView] = useState(() => (fromDate ? parseKey(fromDate) : new Date()));
  const [mode, setMode] = useState<CalMode>("days");
  // 悬停预览:未选完结束时,鼠标扫过的日期实时勾出候选区间
  const [hoverKey, setHoverKey] = useState<string | null>(null);
  // 年份面板按 12 年一页翻页
  const [yearPage, setYearPage] = useState(
    () => Math.floor(view.getFullYear() / YEARS_PER_PAGE) * YEARS_PER_PAGE,
  );
  const vy = view.getFullYear();
  const vm = view.getMonth();
  const todayKey = toKey(now);

  // 统计是历史数据,不允许翻到未来年/月
  const canNext =
    mode === "days"
      ? vy < nowY || (vy === nowY && vm < nowM)
      : mode === "months"
        ? vy < nowY
        : yearPage + YEARS_PER_PAGE <= nowY;

  const shift = (dir: number) => {
    if (mode === "days") setView(new Date(vy, vm + dir, 1));
    else if (mode === "months") setView(new Date(vy + dir, vm, 1));
    else setYearPage((p) => p + dir * YEARS_PER_PAGE);
  };

  // 快选年/月可能落到未来(比如当前 8 月却选了 12 月),统一夹回当前月
  const pickView = (y: number, m: number) => {
    if (y > nowY || (y === nowY && m > nowM)) {
      setView(new Date(nowY, nowM, 1));
    } else {
      setView(new Date(y, m, 1));
    }
    setMode("days");
  };

  // 固定 6 行网格,周一起始;非本月格子留空
  const pad = (new Date(vy, vm, 1).getDay() + 6) % 7;
  const cells: Array<Date | null> = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(vy, vm, 1 - pad + i);
    cells.push(d.getMonth() === vm ? d : null);
  }

  const complete = !!fromDate && (!!toDate || endNow);
  const pick = (key: string) => {
    if (!fromDate || complete) onChange({ fromDate: key, toDate: "", endNow: false });
    else if (key >= fromDate) onChange({ toDate: key });
    else onChange({ fromDate: key, toDate: "", endNow: false });
  };  const hint =
    !fromDate
      ? "请选择开始日期"
      : !complete
        ? "请选择结束日期或点「此刻」"
        : endNow
          ? `${fromDate.slice(5)} ~ 此刻`
          : `${fromDate.slice(5)} ~ ${toDate.slice(5)}`;

  return (
    <div className="range-calendar">
      <div className="cal-head">
        <button
          type="button"
          className="cal-nav"
          onClick={() => shift(-1)}
          aria-label={mode === "days" ? "上个月" : mode === "months" ? "上一年" : "上一组年份"}
        >
          ‹
        </button>
        {mode === "years" ? (
          <span className="cal-title">
            {yearPage} - {yearPage + YEARS_PER_PAGE - 1}
          </span>
        ) : (
          <span className="cal-switch">
            <button
              type="button"
              className={"cal-switch-btn" + (mode === "months" ? " dimmed" : "")}
              onClick={() => {
                setYearPage(Math.floor(vy / YEARS_PER_PAGE) * YEARS_PER_PAGE);
                setMode("years");
              }}
            >
              {vy} 年
            </button>
            <button
              type="button"
              className="cal-switch-btn"
              onClick={() => setMode(mode === "months" ? "days" : "months")}
            >
              {vm + 1} 月
            </button>
          </span>
        )}
        <button
          type="button"
          className="cal-nav"
          onClick={() => shift(1)}
          aria-label={mode === "days" ? "下个月" : mode === "months" ? "下一年" : "下一组年份"}
          disabled={!canNext}
        >
          ›
        </button>
      </div>
      {mode === "days" && (
        <div className="cal-grid" onMouseLeave={() => setHoverKey(null)}>
          {DOW.map((d) => (
            <span key={d} className="cal-dow">
              {d}
            </span>
          ))}
          {cells.map((d, i) => {
            if (!d) return <span key={`blank-${i}`} />;
            const key = toKey(d);
            const future = key > todayKey;
            // 只选了开始、还没选结束时,起点显示为浅色待定态;鼠标扫过处实时预览候选区间
            const selecting = !!fromDate && !complete;
            const pending = selecting && key === fromDate;
            const preview = selecting && !!hoverKey && hoverKey >= fromDate && key > fromDate && key <= hoverKey;
            const previewTo = selecting && !!hoverKey && hoverKey >= fromDate && key === hoverKey;
            const edge = (!pending && key === fromDate) || (!endNow && key === toDate);
            const inRange =
              !!fromDate && !!toDate && !endNow && key > fromDate && key < toDate;
            const cls =
              "cal-day" +
              (future ? " disabled" : "") +
              (inRange ? " in-range" : "") +
              (preview ? " preview" : "") +
              (previewTo ? " preview-to" : "") +
              (pending ? " edge pending" : "") +
              (!pending && edge ? " edge" : "") +
              (key === todayKey ? " today" : "");
            return (
              <button
                key={key}
                type="button"
                className={cls}
                disabled={future}
                onMouseEnter={() => setHoverKey(key)}
                onClick={() => pick(key)}
              >
                {d.getDate()}
              </button>
            );
          })}
        </div>
      )}

      {mode === "months" && (
        <div className="cal-panel">
          {Array.from({ length: 12 }, (_, m) => {
            const future = vy === nowY && m > nowM;
            const cls =
              "cal-cell" +
              (m === vm ? " selected" : "") +
              (vy === nowY && m === nowM ? " today" : "") +
              (future ? " disabled" : "");
            return (
              <button key={m} type="button" className={cls} disabled={future} onClick={() => pickView(vy, m)}>
                {m + 1} 月
              </button>
            );
          })}
        </div>
      )}

      {mode === "years" && (
        <div className="cal-panel">
          {Array.from({ length: YEARS_PER_PAGE }, (_, i) => {
            const y = yearPage + i;
            const future = y > nowY;
            const cls =
              "cal-cell" +
              (y === vy ? " selected" : "") +
              (y === nowY ? " today" : "") +
              (future ? " disabled" : "");
            return (
              <button key={y} type="button" className={cls} disabled={future} onClick={() => pickView(y, vm)}>
                {y}
              </button>
            );
          })}
        </div>
      )}

      <div className="cal-times">
        <label className="cal-time">
          <span>开始</span>
          <TimeField value={fromTime} onCommit={(t) => onChange({ fromTime: t })} />
        </label>
        <label className="cal-time">
          <span>结束</span>
          <TimeField
            value={toTime}
            disabled={endNow}
            onCommit={(t) => onChange({ toTime: t })}
          />
          <button
            type="button"
            className={"cal-now" + (endNow ? " on" : "")}
            title={endNow ? "结束时刻固定到所选值" : "结束时间随每次刷新走到当前一刻"}
            onClick={() => onChange({ endNow: !endNow })}
          >
            此刻
          </button>
        </label>
      </div>

      <div className="cal-foot">
        <span className="cal-hint">{hint}</span>
        <span className="cal-actions">
          <button type="button" className="cal-btn" onClick={onClear}>
            清空
          </button>
          <button type="button" className="cal-btn primary" onClick={onDone} disabled={!complete}>
            确定
          </button>
        </span>
      </div>
    </div>
  );
}

export function DateRangePicker(props: ReturnType<typeof useRange>) {
  const { preset, setPreset, custom, setCustom, resetCustom } = props;

  // 自定义范围时触发器/选项显示紧凑的 MM-DD 区间,未选完则用省略号占位
  const options = useMemo<DropdownOption<Preset>[]>(() => {
    const { fromDate, toDate, endNow } = custom;
    const picked = fromDate || toDate;
    const customLabel = !picked
      ? "自定义"
      : `${fromDate ? fromDate.slice(5) : "…"} ~ ${endNow ? "此刻" : toDate ? toDate.slice(5) : "…"}`;
    return [
      ...PRESETS.map((p) => ({ value: p.key, label: p.label })),
      { value: "custom", label: customLabel, keepOpen: true },
    ];
  }, [custom]);

  return (
    <Dropdown
      value={preset}
      options={options}
      onChange={setPreset}
      icon={CalendarRange}
      title="时间范围"
      extra={({ close }) =>
        preset === "custom" ? (
          <RangeCalendar custom={custom} onChange={setCustom} onClear={resetCustom} onDone={close} />
        ) : null
      }
    />
  );
}
