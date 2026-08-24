// 前后端共享的类型定义

/** 单个模型的价格,$/百万 token */
export interface PriceEntry {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

/** modelId -> 价格;未收录的模型视为"未配置价格",费用按 0 计 */
export type PricingMap = Record<string, PriceEntry>;

export interface Summary {
  requests: number;
  sessions: number;
  inputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  cacheReadTokens: number;
  cacheCreateTokens: number;
  cost: number;
  /** 出现过但没配置单价的模型列表 */
  unpricedModels: string[];
}

export interface TrendPoint {
  /** 分桶键,小时桶为 "2026-08-21T14:00",天桶为 "2026-08-21" */
  bucket: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheCreateTokens: number;
  cost: number;
}

/** 按模型拆分的趋势点;models 覆盖该桶内出现过的所有模型 */
export interface ModelTrendPoint {
  bucket: string;
  /** modelId -> 该桶内总 token(input+output+缓存)与费用 */
  models: Record<string, { tokens: number; cost: number }>;
}

/** 按供应商拆分的趋势点;键为 provider_id,展示名由前端映射 */
export interface ProviderTrendPoint {
  bucket: string;
  /** providerId -> 该桶内总 token(input+output+缓存)与费用 */
  providers: Record<string, { tokens: number; cost: number }>;
}

export interface ModelStat {
  modelId: string;
  requests: number;
  sessions: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheCreateTokens: number;
  cost: number;
  priced: boolean;
}

export interface ProjectStat {
  directory: string;
  name: string;
  requests: number;
  sessions: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  cost: number;
}

/** 供应商下单个模型的明细(前端展开行用) */
export interface ProviderModelStat {
  modelId: string;
  requests: number;
  sessions: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheCreateTokens: number;
  totalTokens: number;
  cost: number;
}

/** 按供应商(provider_id)汇总的统计;name 来自 zcode 配置文件,未收录时等于 providerId */
export interface ProviderStat {
  providerId: string;
  name: string;
  requests: number;
  sessions: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheCreateTokens: number;
  totalTokens: number;
  cost: number;
  /** 该时间范围内 status='error' 的请求数(含被主统计过滤掉的非 completed 行) */
  errors: number;
  /** 该供应商下各模型的明细,按总 tokens 降序 */
  models: ProviderModelStat[];
}

export interface RequestRow {
  /** model_usage.id 在 zcode 库里是 TEXT(如 usage_model_xxx) */
  id: string;
  startedAt: number;
  modelId: string;
  agent: string | null;
  status: string;
  durationMs: number | null;
  timeToFirstTokenMs: number | null;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheCreateTokens: number;
  cost: number;
  project: string;
  title: string | null;
  /** session.task_type;'subagent_child' = 该行来自子代理会话(zcode-Explore 等) */
  taskType?: string | null;
}

/** 请求日志的一个分组 = 一个根会话(主会话)及其子代理会话的全部请求 */
export interface RequestGroup {
  sessionId: string;
  title: string | null;
  project: string;
  requests: RequestRow[];
}

export interface RequestLogResponse {
  /** 本页的会话分组,按最近活动倒序 */
  groups: RequestGroup[];
  /** 范围内根会话总数(分页单位是根会话) */
  total: number;
  page: number;
  pageSize: number;
}

/** 单个工具的调用统计(tool_usage 表) */
export interface ToolStat {
  toolName: string;
  calls: number;
  errors: number;
  cancelled: number;
  avgMs: number | null;
  maxMs: number | null;
}

/** 一组同类型错误(error_type + error_code 相同) */
export interface ErrorGroup {
  errorType: string | null;
  errorCode: string | null;
  count: number;
  sampleMessage: string | null;
}

export interface ErrorStats {
  total: number;
  completed: number;
  error: number;
  cancelled: number;
  /** 用户手动取消的次数(包含在 cancelled 内) */
  cancelledByUser: number;
  /** 触发过重试的请求数 */
  retriedRequests: number;
  /** 上下文超限的请求数 */
  contextExceeded: number;
  groups: ErrorGroup[];
}

/** 单个模型的延迟指标(epoch ms) */
export interface LatencyStat {
  modelId: string;
  requests: number;
  avgMs: number | null;
  p50Ms: number | null;
  p95Ms: number | null;
  ttftP50Ms: number | null;
  ttftP95Ms: number | null;
}

/** 活跃热力图单元格:dow 0=周日…6=周六,hour 0-23,本地时间 */
export interface HeatCell {
  dow: number;
  hour: number;
  calls: number;
}

/** 供应商下单个模型的配置(config.json 里 models 映射的扁平化视图) */
export interface ZModelEntry {
  /** models 映射的 key,即模型名 */
  name: string;
  /** limit.context(上下文上限 token);字段缺失时为 null */
  contextLimit: number | null;
  /** limit.output */
  outputLimit: number | null;
  /** modalities.input 数组里含 "image" */
  inputImage: boolean;
  /** modalities.input 数组里含 "video" */
  inputVideo: boolean;
}

/** zcode 配置文件(~/.zcode/v2/config.json)里的单个供应商条目;apiKey 不回传明文 */
export interface ZProviderEntry {
  id: string;
  name: string;
  kind: string | null;
  source: string | null;
  /** id 以 "builtin:" 开头的是 zcode 内置供应商 */
  builtin: boolean;
  /** enabled 字段缺失视为启用(自定义供应商通常没有这个字段) */
  enabled: boolean;
  systemDisabledReason: string | null;
  baseURL: string | null;
  hasApiKey: boolean;
  /** apiKey 尾 4 位;密钥过短时为 null,界面只显示"已设置" */
  apiKeyHint: string | null;
  /** 该供应商可用的模型配置列表 */
  models: ZModelEntry[];
}

/** get_provider_config 的响应;path 用于界面提示配置文件位置 */
export interface ZProviderConfig {
  path: string;
  providers: ZProviderEntry[];
}

/** add_provider 的响应;newId 是新生成的供应商 key,前端用它定位并展开新行 */
export interface ZProviderAddResult {
  config: ZProviderConfig;
  newId: string;
}
