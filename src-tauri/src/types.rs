use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// 单个模型的价格,$/百万 token
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PriceEntry {
    pub input: f64,
    pub output: f64,
    pub cache_read: f64,
    pub cache_write: f64,
}

/// modelId -> 价格;未收录的模型视为"未配置价格",费用按 0 计
pub type PricingMap = BTreeMap<String, PriceEntry>;

/// 时间范围(epoch ms,闭区间),来自前端筛选
#[derive(Debug, Clone, Copy, Default, Deserialize)]
pub struct Range {
    pub from: Option<i64>,
    pub to: Option<i64>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Summary {
    pub requests: i64,
    pub sessions: i64,
    pub input_tokens: i64,
    pub output_tokens: i64,
    pub reasoning_tokens: i64,
    pub cache_read_tokens: i64,
    pub cache_create_tokens: i64,
    pub cost: f64,
    /// 出现过但没配置单价的模型列表
    pub unpriced_models: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrendPoint {
    pub bucket: String,
    pub input_tokens: i64,
    pub output_tokens: i64,
    pub cache_read_tokens: i64,
    pub cache_create_tokens: i64,
    pub cost: f64,
}

#[derive(Debug, Clone, Serialize, Default)]
pub struct TokenCost {
    pub tokens: i64,
    pub cost: f64,
}

/// 按模型拆分的趋势点;models 覆盖该桶内出现过的所有模型
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelTrendPoint {
    pub bucket: String,
    pub models: BTreeMap<String, TokenCost>,
}

/// 按供应商拆分的趋势点;键为 provider_id,展示名由前端映射
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderTrendPoint {
    pub bucket: String,
    pub providers: BTreeMap<String, TokenCost>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelStat {
    pub model_id: String,
    pub requests: i64,
    pub sessions: i64,
    pub input_tokens: i64,
    pub output_tokens: i64,
    pub cache_read_tokens: i64,
    pub cache_create_tokens: i64,
    pub cost: f64,
    pub priced: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectStat {
    pub directory: String,
    pub name: String,
    pub requests: i64,
    pub sessions: i64,
    pub input_tokens: i64,
    pub output_tokens: i64,
    pub total_tokens: i64,
    pub cost: f64,
}

/// 供应商下单个模型的明细(前端展开行用)
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderModelStat {
    pub model_id: String,
    pub requests: i64,
    pub sessions: i64,
    pub input_tokens: i64,
    pub output_tokens: i64,
    pub cache_read_tokens: i64,
    pub cache_create_tokens: i64,
    pub total_tokens: i64,
    pub cost: f64,
}

/// 按供应商(provider_id)汇总的统计;name 来自 zcode 配置文件,未收录时等于 provider_id
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderStat {
    pub provider_id: String,
    pub name: String,
    pub requests: i64,
    pub sessions: i64,
    pub input_tokens: i64,
    pub output_tokens: i64,
    pub cache_read_tokens: i64,
    pub cache_create_tokens: i64,
    pub total_tokens: i64,
    pub cost: f64,
    /// 该时间范围内 status='error' 的请求数(含被主统计过滤掉的非 completed 行)
    pub errors: i64,
    /// 该供应商下各模型的明细,按总 tokens 降序
    pub models: Vec<ProviderModelStat>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RequestRow {
    /// model_usage.id 在 zcode 库里是 TEXT(如 usage_model_xxx),不是整数
    pub id: String,
    pub started_at: i64,
    pub model_id: String,
    pub agent: Option<String>,
    pub status: String,
    pub duration_ms: Option<i64>,
    pub time_to_first_token_ms: Option<i64>,
    pub input_tokens: i64,
    pub output_tokens: i64,
    pub cache_read_tokens: i64,
    pub cache_create_tokens: i64,
    pub cost: f64,
    pub project: String,
    pub title: Option<String>,
    /// session.task_type;'subagent_child' 表示该行来自子代理会话(zcode-Explore 等)
    pub task_type: Option<String>,
}

/// 请求日志分组 = 一个根会话及其子代理会话的全部请求
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RequestGroup {
    pub session_id: String,
    pub title: Option<String>,
    pub project: String,
    pub requests: Vec<RequestRow>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RequestLogResponse {
    pub groups: Vec<RequestGroup>,
    /// 范围内根会话总数(分页单位是根会话)
    pub total: i64,
    pub page: i64,
    pub page_size: i64,
}

/// 单个工具的调用统计(tool_usage 表)
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolStat {
    pub tool_name: String,
    pub calls: i64,
    pub errors: i64,
    pub cancelled: i64,
    pub avg_ms: Option<i64>,
    pub max_ms: Option<i64>,
}

/// 一组同类型错误(error_type + error_code 相同);空串与 null 的区分沿用了旧版口径(COALESCE 为空串)
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ErrorGroup {
    pub error_type: String,
    pub error_code: String,
    pub count: i64,
    pub sample_message: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ErrorStats {
    pub total: i64,
    pub completed: i64,
    pub error: i64,
    pub cancelled: i64,
    /// 用户手动取消的次数(包含在 cancelled 内)
    pub cancelled_by_user: i64,
    /// 触发过重试的请求数
    pub retried_requests: i64,
    /// 上下文超限的请求数
    pub context_exceeded: i64,
    pub groups: Vec<ErrorGroup>,
}

/// 单个模型的延迟指标(epoch ms)
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LatencyStat {
    pub model_id: String,
    pub requests: i64,
    pub avg_ms: Option<i64>,
    pub p50_ms: Option<i64>,
    pub p95_ms: Option<i64>,
    pub ttft_p50_ms: Option<i64>,
    pub ttft_p95_ms: Option<i64>,
}

/// 活跃热力图单元格:dow 0=周日…6=周六,hour 0-23,本地时间
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HeatCell {
    pub dow: i64,
    pub hour: i64,
    pub calls: i64,
}

/// 供应商下单个模型的配置(config.json 里 models 映射的扁平化视图)
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ZModelEntry {
    /// models 映射的 key,即模型名
    pub name: String,
    /// limit.context(上下文上限 token);字段缺失时为 None
    pub context_limit: Option<i64>,
    /// limit.output
    pub output_limit: Option<i64>,
    /// modalities.input 数组里含 "image"
    pub input_image: bool,
    /// modalities.input 数组里含 "video"
    pub input_video: bool,
}

/// zcode 配置文件(~/.zcode/v2/config.json)里的单个供应商条目。
/// 只是配置的只读投影:apiKey 绝不回传明文,只有 hasApiKey 和尾号 hint
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ZProviderEntry {
    pub id: String,
    pub name: String,
    pub kind: Option<String>,
    pub source: Option<String>,
    /// id 以 "builtin:" 开头的是 zcode 内置供应商
    pub builtin: bool,
    /// enabled 字段缺失视为启用(自定义供应商通常没有这个字段)
    pub enabled: bool,
    pub system_disabled_reason: Option<String>,
    /// 显式改名:serde 的 camelCase 会把 base_url 变成 baseUrl,
    /// 而 zcode 配置和前端约定都是 baseURL(大写 URL)
    #[serde(rename = "baseURL")]
    pub base_url: Option<String>,
    pub has_api_key: bool,
    /// apiKey 尾 4 位;密钥过短时为 None,前端显示"已设置"
    pub api_key_hint: Option<String>,
    /// 该供应商可用的模型配置列表
    pub models: Vec<ZModelEntry>,
}

/// get_provider_config 的响应;path 用于界面提示配置文件位置
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ZProviderConfig {
    pub path: String,
    pub providers: Vec<ZProviderEntry>,
}
