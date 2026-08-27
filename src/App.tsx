import { useEffect, useMemo, useRef, useState } from "react";
import type {
  ErrorStats,
  HeatCell,
  LatencyStat,
  ModelStat,
  ModelTrendPoint,
  ProjectStat,
  ProviderStat,
  ProviderTrendPoint,
  Summary,
  ToolStat,
  TrendPoint,
} from "../shared/types";
import { api } from "./api";
import { fmtNumber } from "./format";
import { ActivityHeatmap } from "./components/ActivityHeatmap";
import { DateRangePicker, useRange } from "./components/DateRangePicker";
import { Dropdown, type DropdownOption } from "./components/Dropdown";
import { ErrorPanel } from "./components/ErrorPanel";
import { LatencyPanel } from "./components/LatencyPanel";
import { ModelTable } from "./components/ModelTable";
import { ModelTrendChart } from "./components/ModelTrendChart";
import { PricingPanel } from "./components/PricingPanel";
import { ProjectTable } from "./components/ProjectTable";
import { ProviderPanel } from "./components/ProviderPanel";
import { ProviderTable } from "./components/ProviderTable";
import { ProviderTrendChart } from "./components/ProviderTrendChart";
import { RequestLog } from "./components/RequestLog";
import { SummaryCards } from "./components/SummaryCards";
import { ToolStatsPanel } from "./components/ToolStatsPanel";
import { TrendChart } from "./components/TrendChart";
import { getThemeMode, setThemeMode, type ThemeMode } from "./theme";
import {
  ChartNoAxesColumn,
  ClipboardList,
  Contrast,
  DollarSign,
  Moon,
  PictureInPicture2,
  RefreshCw,
  ScrollText,
  Settings,
  Stethoscope,
  Sun,
  type LucideIcon,
} from "lucide-react";

const THEME_OPTIONS: { value: ThemeMode; label: string; icon: LucideIcon }[] = [
  { value: "auto", label: "自动", icon: Contrast },
  { value: "light", label: "浅色", icon: Sun },
  { value: "dark", label: "深色", icon: Moon },
];

const REFRESH_OPTIONS = [5, 30, 60, 120];
const REFRESH_KEY = "refreshSec";
const REFRESH_DROPDOWN_OPTIONS: DropdownOption<number>[] = REFRESH_OPTIONS.map((s) => ({
  value: s,
  label: `${s} 秒`,
}));

function getRefreshSec(): number {
  const v = Number(localStorage.getItem(REFRESH_KEY));
  return REFRESH_OPTIONS.includes(v) ? v : 5;
}

// 内容分区:面板较多,按主题拆成标签页避免整页无限滚动
const TABS = [
  { value: "overview", label: "总览", icon: ChartNoAxesColumn },
  { value: "breakdown", label: "用量明细", icon: ClipboardList },
  { value: "health", label: "健康与性能", icon: Stethoscope },
  { value: "log", label: "请求日志", icon: ScrollText },
  { value: "settings", label: "供应商与模型", icon: Settings },
  { value: "pricing", label: "模型单价", icon: DollarSign },
] as const;
type Tab = (typeof TABS)[number]["value"];
const TAB_KEY = "activeTab";

function getInitialTab(): Tab {
  const v = localStorage.getItem(TAB_KEY);
  return TABS.some((t) => t.value === v) ? (v as Tab) : "overview";
}

export default function App() {
  const rangeState = useRange();
  const { range } = rangeState;
  const [summary, setSummary] = useState<Summary | null>(null);
  const [trend, setTrend] = useState<TrendPoint[]>([]);
  const [modelTrend, setModelTrend] = useState<ModelTrendPoint[]>([]);
  const [providerTrend, setProviderTrend] = useState<ProviderTrendPoint[]>([]);
  const [models, setModels] = useState<ModelStat[]>([]);
  const [projects, setProjects] = useState<ProjectStat[]>([]);
  const [providers, setProviders] = useState<ProviderStat[]>([]);
  // 趋势图图例用展示名,映射关系直接取自供应商表格的数据
  const providerNames = useMemo(
    () => Object.fromEntries(providers.map((p) => [p.providerId, p.name])),
    [providers],
  );
  const [tools, setTools] = useState<ToolStat[]>([]);
  const [errors, setErrors] = useState<ErrorStats | null>(null);
  const [latency, setLatency] = useState<LatencyStat[]>([]);
  const [activity, setActivity] = useState<HeatCell[]>([]);
  const [reloadKey, setReloadKey] = useState(0);
  const [refreshSec, setRefreshSecState] = useState<number>(getRefreshSec);
  const [themeMode, setThemeModeState] = useState<ThemeMode>(getThemeMode);
  const [tab, setTab] = useState<Tab>(getInitialTab);
  const themeOpt = THEME_OPTIONS.find((o) => o.value === themeMode);
  const mainRef = useRef<HTMLDivElement>(null);

  const switchTab = (t: Tab) => {
    setTab(t);
    localStorage.setItem(TAB_KEY, t);
    mainRef.current?.scrollTo({ top: 0 });
  };

  const setRefreshSec = (sec: number) => {
    localStorage.setItem(REFRESH_KEY, String(sec));
    setRefreshSecState(sec);
  };

  // 定时刷新:到点触发一次重新加载
  useEffect(() => {
    if (!refreshSec) return;
    const id = window.setInterval(() => setReloadKey((k) => k + 1), refreshSec * 1000);
    return () => window.clearInterval(id);
  }, [refreshSec]);

  const setTheme = (mode: ThemeMode) => {
    setThemeMode(mode);
    setThemeModeState(mode);
  };

  // 只有切换时间范围时才清空旧数据;定时刷新等触发的 reload 静默替换,避免闪烁
  const lastRangeRef = useRef(range);
  useEffect(() => {
    let alive = true;
    if (lastRangeRef.current !== range) {
      lastRangeRef.current = range;
      setSummary(null);
      setTrend([]);
      setModelTrend([]);
      setProviderTrend([]);
      setModels([]);
      setProjects([]);
      setProviders([]);
      setTools([]);
      setErrors(null);
      setLatency([]);
      setActivity([]);
    }
    Promise.all([
      api.summary(range),
      api.trend(range),
      api.modelTrend(range),
      api.providerTrend(range),
      api.models(range),
      api.projects(range),
      api.providers(range),
      api.tools(range),
      api.errors(range),
      api.latency(range),
      api.activity(range),
    ]).then(([s, t, mt, pt, m, p, pv, tl, e, lat, act]) => {
      if (!alive) return;
      setSummary(s);
      setTrend(t);
      setModelTrend(mt);
      setProviderTrend(pt);
      setModels(m);
      setProjects(p);
      setProviders(pv);
      setTools(tl);
      setErrors(e);
      setLatency(lat);
      setActivity(act);
    });
    return () => {
      alive = false;
    };
  }, [range, reloadKey]);

  return (
    <div className="app">
      <header className="header">
        <div>
          <h1>
            ZCode 使用统计
            <span className="version-badge" title="应用版本">
              v{__APP_VERSION__}
            </span>
          </h1>
          <div className="subtitle">zcode · 本地数据实时统计</div>
        </div>
        <div className="header-actions">
          <DateRangePicker {...rangeState} />
          <Dropdown
            value={refreshSec}
            options={REFRESH_DROPDOWN_OPTIONS}
            onChange={setRefreshSec}
            icon={RefreshCw}
            title="定时刷新"
          />
          <Dropdown
            value={themeMode}
            options={THEME_OPTIONS}
            onChange={setTheme}
            icon={themeOpt?.icon}
            title="主题(自动跟随系统)"
          />
          <button className="chip" onClick={() => api.setMiniVisible(true)} title="收起到置顶胶囊(关闭主窗口)">
            <PictureInPicture2 size={13} />
            收起
          </button>
        </div>
      </header>

      <main>
        <nav className="tabs" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.value}
              role="tab"
              aria-selected={tab === t.value}
              className={"tab" + (tab === t.value ? " active" : "")}
              onClick={() => switchTab(t.value)}
            >
              <t.icon size={14} />
              {t.label}
              {t.value === "health" && errors && errors.error > 0 && (
                <span className="tab-badge err">{fmtNumber(errors.error)}</span>
              )}
            </button>
          ))}
        </nav>

        {/* tabs 固定在外层 main,只有这一层滚动:滚动条不会贯穿 tab 栏 */}
        <div className="main-scroll" ref={mainRef}>
        {tab === "overview" && (
          <>
            <SummaryCards summary={summary} />
            <TrendChart points={trend} />
            <ModelTrendChart points={modelTrend} />
            <ProviderTrendChart points={providerTrend} names={providerNames} />
            <ActivityHeatmap cells={activity} />
          </>
        )}

        {tab === "breakdown" && (
          <>
            <div className="grid-2">
              <ModelTable stats={models} />
              <ProjectTable stats={projects} />
            </div>
            <ProviderTable stats={providers} />
          </>
        )}

        {tab === "health" && (
          <>
            <div className="grid-2">
              <ErrorPanel stats={errors} />
              <LatencyPanel stats={latency} />
            </div>
            <ToolStatsPanel stats={tools} />
          </>
        )}

        {tab === "log" && <RequestLog range={range} reloadKey={reloadKey} />}

        {tab === "settings" && <ProviderPanel />}

        {tab === "pricing" && (
          <PricingPanel onSaved={() => setReloadKey((k) => k + 1)} />
        )}
        </div>
      </main>
    </div>
  );
}
