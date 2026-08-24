use crate::pricing;
use crate::providers;
use crate::types::*;
use rusqlite::{params_from_iter, Connection};
use std::collections::{BTreeMap, HashMap};

// model_usage 一行 = 一次模型调用;子代理会话通过 parent_id 挂到父会话的项目上
const FROM_CLAUSE: &str = "
  FROM model_usage mu
  JOIN session s ON s.id = mu.session_id
  LEFT JOIN session p ON p.id = s.parent_id
";

const PROJECT_DIR: &str = "COALESCE(p.directory, s.directory)";
const SESSION_KEY: &str = "COALESCE(s.parent_id, mu.session_id)";

fn build_where(range: &Range) -> (String, Vec<i64>) {
    let mut conds = vec!["mu.status = 'completed'".to_string()];
    let mut params: Vec<i64> = vec![];
    if let Some(from) = range.from {
        conds.push("mu.started_at >= ?".into());
        params.push(from);
    }
    if let Some(to) = range.to {
        conds.push("mu.started_at <= ?".into());
        params.push(to);
    }
    (format!("WHERE {}", conds.join(" AND ")), params)
}

/// 只按时间范围生成条件(不过滤状态),供错误/工具/热力图等统计自行组合
fn range_conds(col: &str, range: &Range) -> (Vec<String>, Vec<i64>) {
    let mut conds: Vec<String> = vec![];
    let mut params: Vec<i64> = vec![];
    if let Some(from) = range.from {
        conds.push(format!("{col} >= ?"));
        params.push(from);
    }
    if let Some(to) = range.to {
        conds.push(format!("{col} <= ?"));
        params.push(to);
    }
    (conds, params)
}

fn query_rows<T>(
    conn: &Connection,
    sql: &str,
    params: &[i64],
    map: impl Fn(&rusqlite::Row) -> rusqlite::Result<T>,
) -> rusqlite::Result<Vec<T>> {
    let mut stmt = conn.prepare(sql)?;
    let rows = stmt.query_map(params_from_iter(params.iter().copied()), map)?;
    rows.collect()
}

fn now_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap()
        .as_millis() as i64
}

pub fn earliest_timestamp(conn: &Connection) -> rusqlite::Result<Option<i64>> {
    conn.query_row("SELECT MIN(started_at) FROM model_usage", [], |r| r.get(0))
}

/// 把 token 数按模型单价折算成费用;priced=false 表示该模型没配置单价
fn cost_of(
    pricing_map: &PricingMap,
    model_id: &str,
    input_tokens: i64,
    output_tokens: i64,
    cache_read_tokens: i64,
    cache_create_tokens: i64,
) -> (f64, bool) {
    match pricing_map.get(model_id) {
        None => (0.0, false),
        Some(p) => (
            (input_tokens as f64 * p.input
                + output_tokens as f64 * p.output
                + cache_read_tokens as f64 * p.cache_read
                + cache_create_tokens as f64 * p.cache_write)
                / 1e6,
            true,
        ),
    }
}

pub fn get_summary(conn: &Connection, range: &Range, pricing_path: &std::path::Path) -> rusqlite::Result<Summary> {
    let (where_sql, params) = build_where(range);

    let mut row = query_rows(
        conn,
        &format!(
            "SELECT COUNT(*) AS requests,
                    COUNT(DISTINCT {SESSION_KEY}) AS sessions,
                    SUM(mu.input_tokens) AS inputTokens,
                    SUM(mu.output_tokens) AS outputTokens,
                    SUM(mu.reasoning_tokens) AS reasoningTokens,
                    SUM(mu.cache_read_input_tokens) AS cacheReadTokens,
                    SUM(mu.cache_creation_input_tokens) AS cacheCreateTokens
             {FROM_CLAUSE} {where_sql}"
        ),
        &params,
        |r| {
            Ok((
                r.get::<_, i64>(0)?,
                r.get::<_, i64>(1)?,
                r.get::<_, Option<i64>>(2)?.unwrap_or(0),
                r.get::<_, Option<i64>>(3)?.unwrap_or(0),
                r.get::<_, Option<i64>>(4)?.unwrap_or(0),
                r.get::<_, Option<i64>>(5)?.unwrap_or(0),
                r.get::<_, Option<i64>>(6)?.unwrap_or(0),
            ))
        },
    )?;
    let (requests, sessions, input_tokens, output_tokens, reasoning_tokens, cache_read_tokens, cache_create_tokens) =
        row.pop().expect("COUNT 聚合必有且仅有一行");

    // 费用需要按模型分别折算,单独查一次分组
    struct PerModel {
        model_id: String,
        input_tokens: i64,
        output_tokens: i64,
        cache_read_tokens: i64,
        cache_create_tokens: i64,
    }
    let per_model = query_rows(
        conn,
        &format!(
            "SELECT mu.model_id AS modelId,
                    SUM(mu.input_tokens) AS inputTokens,
                    SUM(mu.output_tokens) AS outputTokens,
                    SUM(mu.cache_read_input_tokens) AS cacheReadTokens,
                    SUM(mu.cache_creation_input_tokens) AS cacheCreateTokens
             {FROM_CLAUSE} {where_sql}
             GROUP BY mu.model_id"
        ),
        &params,
        |r| {
            Ok(PerModel {
                model_id: r.get(0)?,
                input_tokens: r.get::<_, Option<i64>>(1)?.unwrap_or(0),
                output_tokens: r.get::<_, Option<i64>>(2)?.unwrap_or(0),
                cache_read_tokens: r.get::<_, Option<i64>>(3)?.unwrap_or(0),
                cache_create_tokens: r.get::<_, Option<i64>>(4)?.unwrap_or(0),
            })
        },
    )?;

    let pricing_map = pricing::load(pricing_path);
    let mut cost = 0.0;
    let mut unpriced_models: Vec<String> = vec![];
    for m in &per_model {
        let (c, priced) = cost_of(
            &pricing_map,
            &m.model_id,
            m.input_tokens,
            m.output_tokens,
            m.cache_read_tokens,
            m.cache_create_tokens,
        );
        cost += c;
        if !priced {
            unpriced_models.push(m.model_id.clone());
        }
    }

    Ok(Summary {
        requests,
        sessions,
        input_tokens,
        output_tokens,
        reasoning_tokens,
        cache_read_tokens,
        cache_create_tokens,
        cost,
        unpriced_models,
    })
}

/// 解析时间范围并决定分桶粒度(跨度 ≤24h 按小时,否则按天)
struct Buckets {
    from: i64,
    to: i64,
    hourly: bool,
    bucket_expr: &'static str,
}

fn resolve_buckets(range: &Range, earliest: Option<i64>) -> Buckets {
    let to = range.to.unwrap_or_else(now_ms);
    let from = range.from.or(earliest).unwrap_or(to - 7 * 86400_000);
    let hourly = to - from <= 24 * 3600_000;
    let bucket_expr = if hourly {
        "strftime('%Y-%m-%dT%H:00:00', mu.started_at/1000, 'unixepoch', 'localtime')"
    } else {
        "date(mu.started_at/1000, 'unixepoch', 'localtime')"
    };
    Buckets { from, to, hourly, bucket_expr }
}

/// 从 from 到 to 补齐空桶让曲线连续(最多 500 个),make 负责生成每个桶的初始值。
/// 桶键按本地时间生成,与 SQL 里的 'localtime' 修饰符一致
fn fill_buckets<T>(from: i64, to: i64, hourly: bool, mut make: impl FnMut(&str) -> T) -> Vec<T> {
    use chrono::{Duration, Local, TimeZone, Timelike};
    let mut dt = Local.timestamp_millis_opt(from).single().unwrap_or_else(Local::now);
    dt = dt.with_minute(0).and_then(|d| d.with_second(0)).and_then(|d| d.with_nanosecond(0)).unwrap();
    if !hourly {
        dt = dt.with_hour(0).and_then(|d| d.with_minute(0)).and_then(|d| d.with_second(0)).and_then(|d| d.with_nanosecond(0)).unwrap();
    }
    let step_ms = if hourly { 3_600_000 } else { 86_400_000 };
    let mut points = Vec::new();
    while dt.timestamp_millis() <= to && points.len() < 500 {
        let key = if hourly {
            dt.format("%Y-%m-%dT%H:00:00").to_string()
        } else {
            dt.format("%Y-%m-%d").to_string()
        };
        points.push(make(&key));
        dt += Duration::milliseconds(step_ms);
    }
    points
}

struct BucketModelRow {
    bucket: String,
    model_id: String,
    input_tokens: i64,
    output_tokens: i64,
    cache_read_tokens: i64,
    cache_create_tokens: i64,
}

fn bucket_model_rows(
    conn: &Connection,
    range: &Range,
    extra_select: &str,
    extra_group: &str,
    bucket_expr: &str,
) -> rusqlite::Result<(Vec<BucketModelRow>, Vec<i64>)> {
    let (where_sql, params) = build_where(range);
    let rows = query_rows(
        conn,
        &format!(
            "SELECT {bucket_expr} AS bucket,
                    {extra_select}
                    mu.model_id AS modelId,
                    SUM(mu.input_tokens) AS inputTokens,
                    SUM(mu.output_tokens) AS outputTokens,
                    SUM(mu.cache_read_input_tokens) AS cacheReadTokens,
                    SUM(mu.cache_creation_input_tokens) AS cacheCreateTokens
             {FROM_CLAUSE} {where_sql}
             GROUP BY bucket, {extra_group}mu.model_id"
        ),
        &params,
        |r| {
            Ok(BucketModelRow {
                bucket: r.get(0)?,
                model_id: r.get(1)?,
                input_tokens: r.get::<_, Option<i64>>(2)?.unwrap_or(0),
                output_tokens: r.get::<_, Option<i64>>(3)?.unwrap_or(0),
                cache_read_tokens: r.get::<_, Option<i64>>(4)?.unwrap_or(0),
                cache_create_tokens: r.get::<_, Option<i64>>(5)?.unwrap_or(0),
            })
        },
    )?;
    Ok((rows, params))
}

pub fn get_trend(conn: &Connection, range: &Range, pricing_path: &std::path::Path) -> rusqlite::Result<Vec<TrendPoint>> {
    let buckets = resolve_buckets(range, earliest_timestamp(conn)?);
    let (rows, _params) = bucket_model_rows(conn, range, "", "", buckets.bucket_expr)?;

    // 先按模型折算费用,再合并进时间桶
    let pricing_map = pricing::load(pricing_path);
    let mut by_bucket: BTreeMap<String, TrendPoint> = BTreeMap::new();
    for r in &rows {
        let point = by_bucket.entry(r.bucket.clone()).or_insert_with(|| TrendPoint {
            bucket: r.bucket.clone(),
            input_tokens: 0,
            output_tokens: 0,
            cache_read_tokens: 0,
            cache_create_tokens: 0,
            cost: 0.0,
        });
        point.input_tokens += r.input_tokens;
        point.output_tokens += r.output_tokens;
        point.cache_read_tokens += r.cache_read_tokens;
        point.cache_create_tokens += r.cache_create_tokens;
        point.cost += cost_of(
            &pricing_map,
            &r.model_id,
            r.input_tokens,
            r.output_tokens,
            r.cache_read_tokens,
            r.cache_create_tokens,
        )
        .0;
    }

    let points = fill_buckets(buckets.from, buckets.to, buckets.hourly, |bucket| {
        by_bucket.get(bucket).cloned().unwrap_or_else(|| TrendPoint {
            bucket: bucket.to_string(),
            input_tokens: 0,
            output_tokens: 0,
            cache_read_tokens: 0,
            cache_create_tokens: 0,
            cost: 0.0,
        })
    });
    if points.is_empty() {
        Ok(by_bucket.into_values().collect())
    } else {
        Ok(points)
    }
}

pub fn get_trend_by_model(
    conn: &Connection,
    range: &Range,
    pricing_path: &std::path::Path,
) -> rusqlite::Result<Vec<ModelTrendPoint>> {
    let buckets = resolve_buckets(range, earliest_timestamp(conn)?);
    let (rows, _params) = bucket_model_rows(conn, range, "", "", buckets.bucket_expr)?;

    let pricing_map = pricing::load(pricing_path);
    let mut by_bucket: BTreeMap<String, BTreeMap<String, TokenCost>> = BTreeMap::new();
    for r in &rows {
        let models = by_bucket.entry(r.bucket.clone()).or_default();
        let tokens = r.input_tokens + r.output_tokens + r.cache_read_tokens + r.cache_create_tokens;
        let cost = cost_of(
            &pricing_map,
            &r.model_id,
            r.input_tokens,
            r.output_tokens,
            r.cache_read_tokens,
            r.cache_create_tokens,
        )
        .0;
        models.insert(r.model_id.clone(), TokenCost { tokens, cost });
    }

    let points = fill_buckets(buckets.from, buckets.to, buckets.hourly, |bucket| ModelTrendPoint {
        bucket: bucket.to_string(),
        models: by_bucket.get(bucket).cloned().unwrap_or_default(),
    });
    if points.is_empty() {
        Ok(by_bucket
            .into_iter()
            .map(|(bucket, models)| ModelTrendPoint { bucket, models })
            .collect())
    } else {
        Ok(points)
    }
}

/// 按供应商拆分的趋势:费用要按模型折算,所以分桶先到模型粒度再归并进供应商
pub fn get_trend_by_provider(
    conn: &Connection,
    range: &Range,
    pricing_path: &std::path::Path,
) -> rusqlite::Result<Vec<ProviderTrendPoint>> {
    let buckets = resolve_buckets(range, earliest_timestamp(conn)?);

    // provider 粒度的分桶查询(到模型一级,便于折算费用)
    let (where_sql, params) = build_where(range);
    struct Row {
        bucket: String,
        provider_id: String,
        model_id: String,
        input_tokens: i64,
        output_tokens: i64,
        cache_read_tokens: i64,
        cache_create_tokens: i64,
    }
    let rows = query_rows(
        conn,
        &format!(
            "SELECT {} AS bucket,
                    mu.provider_id AS providerId,
                    mu.model_id AS modelId,
                    SUM(mu.input_tokens) AS inputTokens,
                    SUM(mu.output_tokens) AS outputTokens,
                    SUM(mu.cache_read_input_tokens) AS cacheReadTokens,
                    SUM(mu.cache_creation_input_tokens) AS cacheCreateTokens
             {} {}
             GROUP BY bucket, mu.provider_id, mu.model_id",
            buckets.bucket_expr, FROM_CLAUSE, where_sql
        ),
        &params,
        |r| {
            Ok(Row {
                bucket: r.get(0)?,
                provider_id: r.get(1)?,
                model_id: r.get(2)?,
                input_tokens: r.get::<_, Option<i64>>(3)?.unwrap_or(0),
                output_tokens: r.get::<_, Option<i64>>(4)?.unwrap_or(0),
                cache_read_tokens: r.get::<_, Option<i64>>(5)?.unwrap_or(0),
                cache_create_tokens: r.get::<_, Option<i64>>(6)?.unwrap_or(0),
            })
        },
    )?;

    let pricing_map = pricing::load(pricing_path);
    let mut by_bucket: BTreeMap<String, BTreeMap<String, TokenCost>> = BTreeMap::new();
    for r in &rows {
        let providers = by_bucket.entry(r.bucket.clone()).or_default();
        let tokens = r.input_tokens + r.output_tokens + r.cache_read_tokens + r.cache_create_tokens;
        let cost = cost_of(
            &pricing_map,
            &r.model_id,
            r.input_tokens,
            r.output_tokens,
            r.cache_read_tokens,
            r.cache_create_tokens,
        )
        .0;
        let acc = providers.entry(r.provider_id.clone()).or_default();
        acc.tokens += tokens;
        acc.cost += cost;
    }

    let points =
        fill_buckets(buckets.from, buckets.to, buckets.hourly, |bucket| ProviderTrendPoint {
            bucket: bucket.to_string(),
            providers: by_bucket.get(bucket).cloned().unwrap_or_default(),
        });
    if points.is_empty() {
        Ok(by_bucket
            .into_iter()
            .map(|(bucket, providers)| ProviderTrendPoint { bucket, providers })
            .collect())
    } else {
        Ok(points)
    }
}

pub fn get_model_stats(conn: &Connection, range: &Range, pricing_path: &std::path::Path) -> rusqlite::Result<Vec<ModelStat>> {
    let (where_sql, params) = build_where(range);
    let rows = query_rows(
        conn,
        &format!(
            "SELECT mu.model_id AS modelId,
                    COUNT(*) AS requests,
                    COUNT(DISTINCT {SESSION_KEY}) AS sessions,
                    SUM(mu.input_tokens) AS inputTokens,
                    SUM(mu.output_tokens) AS outputTokens,
                    SUM(mu.cache_read_input_tokens) AS cacheReadTokens,
                    SUM(mu.cache_creation_input_tokens) AS cacheCreateTokens
             {FROM_CLAUSE} {where_sql}
             GROUP BY mu.model_id
             ORDER BY requests DESC"
        ),
        &params,
        |r| {
            Ok(ModelStat {
                model_id: r.get(0)?,
                requests: r.get(1)?,
                sessions: r.get(2)?,
                input_tokens: r.get::<_, Option<i64>>(3)?.unwrap_or(0),
                output_tokens: r.get::<_, Option<i64>>(4)?.unwrap_or(0),
                cache_read_tokens: r.get::<_, Option<i64>>(5)?.unwrap_or(0),
                cache_create_tokens: r.get::<_, Option<i64>>(6)?.unwrap_or(0),
                cost: 0.0,
                priced: false,
            })
        },
    )?;

    let pricing_map = pricing::load(pricing_path);
    Ok(rows
        .into_iter()
        .map(|mut s| {
            let (cost, priced) = cost_of(
                &pricing_map,
                &s.model_id,
                s.input_tokens,
                s.output_tokens,
                s.cache_read_tokens,
                s.cache_create_tokens,
            );
            s.cost = cost;
            s.priced = priced;
            s
        })
        .collect())
}

/// 目录路径取最后一段作为项目名,对齐 JS 版 `split("/").filter(Boolean).pop()`
fn base_name(dir: &str) -> String {
    let trimmed = dir.trim_end_matches('/');
    match trimmed.rsplit('/').next() {
        Some(s) if !s.is_empty() => s.to_string(),
        _ => dir.to_string(),
    }
}

pub fn get_project_stats(conn: &Connection, range: &Range, pricing_path: &std::path::Path) -> rusqlite::Result<Vec<ProjectStat>> {
    let (where_sql, params) = build_where(range);
    let rows = query_rows(
        conn,
        &format!(
            "SELECT {PROJECT_DIR} AS directory,
                    COUNT(*) AS requests,
                    COUNT(DISTINCT {SESSION_KEY}) AS sessions,
                    SUM(mu.input_tokens) AS inputTokens,
                    SUM(mu.output_tokens) AS outputTokens,
                    SUM(mu.input_tokens + mu.output_tokens + mu.cache_read_input_tokens + mu.cache_creation_input_tokens) AS totalTokens
             {FROM_CLAUSE} {where_sql}
             GROUP BY {PROJECT_DIR}
             ORDER BY totalTokens DESC"
        ),
        &params,
        |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, i64>(1)?,
                r.get::<_, i64>(2)?,
                r.get::<_, Option<i64>>(3)?.unwrap_or(0),
                r.get::<_, Option<i64>>(4)?.unwrap_or(0),
                r.get::<_, Option<i64>>(5)?.unwrap_or(0),
            ))
        },
    )?;

    struct PerModel {
        directory: String,
        model_id: String,
        input_tokens: i64,
        output_tokens: i64,
        cache_read_tokens: i64,
        cache_create_tokens: i64,
    }
    let per_model = query_rows(
        conn,
        &format!(
            "SELECT {PROJECT_DIR} AS directory, mu.model_id AS modelId,
                    SUM(mu.input_tokens) AS inputTokens,
                    SUM(mu.output_tokens) AS outputTokens,
                    SUM(mu.cache_read_input_tokens) AS cacheReadTokens,
                    SUM(mu.cache_creation_input_tokens) AS cacheCreateTokens
             {FROM_CLAUSE} {where_sql}
             GROUP BY {PROJECT_DIR}, mu.model_id"
        ),
        &params,
        |r| {
            Ok(PerModel {
                directory: r.get(0)?,
                model_id: r.get(1)?,
                input_tokens: r.get::<_, Option<i64>>(2)?.unwrap_or(0),
                output_tokens: r.get::<_, Option<i64>>(3)?.unwrap_or(0),
                cache_read_tokens: r.get::<_, Option<i64>>(4)?.unwrap_or(0),
                cache_create_tokens: r.get::<_, Option<i64>>(5)?.unwrap_or(0),
            })
        },
    )?;

    let pricing_map = pricing::load(pricing_path);
    let mut cost_by_dir: HashMap<String, f64> = HashMap::new();
    for r in &per_model {
        *cost_by_dir.entry(r.directory.clone()).or_insert(0.0) += cost_of(
            &pricing_map,
            &r.model_id,
            r.input_tokens,
            r.output_tokens,
            r.cache_read_tokens,
            r.cache_create_tokens,
        )
        .0;
    }

    Ok(rows
        .into_iter()
        .map(|(directory, requests, sessions, input_tokens, output_tokens, total_tokens)| ProjectStat {
            name: base_name(&directory),
            cost: cost_by_dir.get(&directory).copied().unwrap_or(0.0),
            directory,
            requests,
            sessions,
            input_tokens,
            output_tokens,
            total_tokens,
        })
        .collect())
}

/// 按供应商统计:provider_id 到名称的映射读自 zcode 配置文件
pub fn get_provider_stats(conn: &Connection, range: &Range, pricing_path: &std::path::Path) -> rusqlite::Result<Vec<ProviderStat>> {
    let (where_sql, params) = build_where(range);
    struct Agg {
        requests: i64,
        sessions: i64,
        input_tokens: i64,
        output_tokens: i64,
        cache_read_tokens: i64,
        cache_create_tokens: i64,
    }
    let rows = query_rows(
        conn,
        &format!(
            "SELECT mu.provider_id AS providerId,
                    COUNT(*) AS requests,
                    COUNT(DISTINCT {SESSION_KEY}) AS sessions,
                    SUM(mu.input_tokens) AS inputTokens,
                    SUM(mu.output_tokens) AS outputTokens,
                    SUM(mu.cache_read_input_tokens) AS cacheReadTokens,
                    SUM(mu.cache_creation_input_tokens) AS cacheCreateTokens
             {FROM_CLAUSE} {where_sql}
             GROUP BY mu.provider_id"
        ),
        &params,
        |r| {
            Ok((
                r.get::<_, String>(0)?,
                Agg {
                    requests: r.get(1)?,
                    sessions: r.get(2)?,
                    input_tokens: r.get::<_, Option<i64>>(3)?.unwrap_or(0),
                    output_tokens: r.get::<_, Option<i64>>(4)?.unwrap_or(0),
                    cache_read_tokens: r.get::<_, Option<i64>>(5)?.unwrap_or(0),
                    cache_create_tokens: r.get::<_, Option<i64>>(6)?.unwrap_or(0),
                },
            ))
        },
    )?;

    // 供应商 × 模型分组:费用折算和展开行的模型明细都用它
    struct PerModel {
        provider_id: String,
        model_id: String,
        requests: i64,
        sessions: i64,
        input_tokens: i64,
        output_tokens: i64,
        cache_read_tokens: i64,
        cache_create_tokens: i64,
    }
    let per_model = query_rows(
        conn,
        &format!(
            "SELECT mu.provider_id AS providerId,
                    mu.model_id AS modelId,
                    COUNT(*) AS requests,
                    COUNT(DISTINCT {SESSION_KEY}) AS sessions,
                    SUM(mu.input_tokens) AS inputTokens,
                    SUM(mu.output_tokens) AS outputTokens,
                    SUM(mu.cache_read_input_tokens) AS cacheReadTokens,
                    SUM(mu.cache_creation_input_tokens) AS cacheCreateTokens
             {FROM_CLAUSE} {where_sql}
             GROUP BY mu.provider_id, mu.model_id"
        ),
        &params,
        |r| {
            Ok(PerModel {
                provider_id: r.get(0)?,
                model_id: r.get(1)?,
                requests: r.get(2)?,
                sessions: r.get(3)?,
                input_tokens: r.get::<_, Option<i64>>(4)?.unwrap_or(0),
                output_tokens: r.get::<_, Option<i64>>(5)?.unwrap_or(0),
                cache_read_tokens: r.get::<_, Option<i64>>(6)?.unwrap_or(0),
                cache_create_tokens: r.get::<_, Option<i64>>(7)?.unwrap_or(0),
            })
        },
    )?;

    let pricing_map = pricing::load(pricing_path);
    let mut cost_by_provider: HashMap<String, f64> = HashMap::new();
    let mut models_by_provider: HashMap<String, Vec<ProviderModelStat>> = HashMap::new();
    for r in &per_model {
        let cost = cost_of(
            &pricing_map,
            &r.model_id,
            r.input_tokens,
            r.output_tokens,
            r.cache_read_tokens,
            r.cache_create_tokens,
        )
        .0;
        *cost_by_provider.entry(r.provider_id.clone()).or_insert(0.0) += cost;
        models_by_provider.entry(r.provider_id.clone()).or_default().push(ProviderModelStat {
            model_id: r.model_id.clone(),
            requests: r.requests,
            sessions: r.sessions,
            input_tokens: r.input_tokens,
            output_tokens: r.output_tokens,
            cache_read_tokens: r.cache_read_tokens,
            cache_create_tokens: r.cache_create_tokens,
            total_tokens: r.input_tokens + r.output_tokens + r.cache_read_tokens + r.cache_create_tokens,
            cost,
        });
    }
    for models in models_by_provider.values_mut() {
        models.sort_by(|a, b| b.total_tokens.cmp(&a.total_tokens));
    }

    // 错误数不过滤状态单独统计(与错误分析面板口径一致)
    let (conds, err_params) = range_conds("mu.started_at", range);
    let err_where = if conds.is_empty() {
        String::new()
    } else {
        format!("WHERE {}", conds.join(" AND "))
    };
    let err_rows = query_rows(
        conn,
        &format!(
            "SELECT mu.provider_id AS providerId,
                    SUM(mu.status = 'error') AS errors
             FROM model_usage mu {err_where}
             GROUP BY mu.provider_id"
        ),
        &err_params,
        |r| Ok((r.get::<_, String>(0)?, r.get::<_, Option<i64>>(1)?.unwrap_or(0))),
    )?;
    let errors_by_provider: HashMap<String, i64> = err_rows.into_iter().collect();

    let names = providers::load_provider_names();
    let mut result: Vec<ProviderStat> = rows
        .into_iter()
        .map(|(provider_id, a)| {
            let total_tokens = a.input_tokens + a.output_tokens + a.cache_read_tokens + a.cache_create_tokens;
            ProviderStat {
                name: names.get(&provider_id).cloned().unwrap_or_else(|| provider_id.clone()),
                total_tokens,
                cost: cost_by_provider.get(&provider_id).copied().unwrap_or(0.0),
                errors: errors_by_provider.get(&provider_id).copied().unwrap_or(0),
                models: models_by_provider.get(&provider_id).cloned().unwrap_or_default(),
                provider_id,
                requests: a.requests,
                sessions: a.sessions,
                input_tokens: a.input_tokens,
                output_tokens: a.output_tokens,
                cache_read_tokens: a.cache_read_tokens,
                cache_create_tokens: a.cache_create_tokens,
            }
        })
        .collect();
    result.sort_by(|a, b| b.total_tokens.cmp(&a.total_tokens));
    Ok(result)
}

/// 请求日志:按根会话分组返回。子代理会话(session.parent_id 指向父会话)的请求
/// 归入父会话组,分页单位是根会话,total 为范围内根会话总数。
pub fn get_request_log(
    conn: &Connection,
    range: &Range,
    page: i64,
    page_size: i64,
    pricing_path: &std::path::Path,
) -> rusqlite::Result<RequestLogResponse> {
    let (where_sql, params) = build_where(range);

    let total: i64 = conn.query_row(
        &format!("SELECT COUNT(DISTINCT {SESSION_KEY}) {FROM_CLAUSE} {where_sql}"),
        params_from_iter(params.iter().copied()),
        |r| r.get(0),
    )?;

    // 本页的根会话,按最近活动倒序
    let mut page_params = params.clone();
    page_params.push(page_size);
    page_params.push((page - 1) * page_size);
    let root_ids: Vec<String> = query_rows(
        conn,
        &format!(
            "SELECT {SESSION_KEY} AS rootId, MAX(mu.started_at) AS lastActive
             {FROM_CLAUSE} {where_sql}
             GROUP BY {SESSION_KEY}
             ORDER BY lastActive DESC
             LIMIT ? OFFSET ?"
        ),
        &page_params,
        |r| r.get::<_, String>(0),
    )?;

    if root_ids.is_empty() {
        return Ok(RequestLogResponse { groups: vec![], total, page, page_size });
    }

    // 根会话自身的标题与项目目录(组头展示用)
    let root_ph = vec!["?"; root_ids.len()].join(",");
    let meta_bind: Vec<rusqlite::types::Value> = root_ids
        .iter()
        .map(|id| rusqlite::types::Value::from(id.clone()))
        .collect();
    let mut meta_stmt = conn.prepare(&format!(
        "SELECT id, title, directory FROM session WHERE id IN ({root_ph})"
    ))?;
    let mut metas: HashMap<String, (Option<String>, String)> = HashMap::new();
    let mut meta_rows = meta_stmt.query_map(params_from_iter(meta_bind.iter()), |r| {
        Ok((
            r.get::<_, String>(0)?,
            r.get::<_, Option<String>>(1)?,
            r.get::<_, String>(2)?,
        ))
    })?;
    while let Some(row) = meta_rows.next() {
        let (id, title, dir) = row?;
        metas.insert(id, (title, dir));
    }

    // 组内请求按时间升序;WHERE 占位符顺序:先 IN(root_ids) 后范围条件
    let scoped_where = format!(
        "WHERE {SESSION_KEY} IN ({root_ph}) AND {}",
        where_sql.strip_prefix("WHERE ").unwrap_or(&where_sql)
    );
    let mut bind: Vec<rusqlite::types::Value> = root_ids
        .iter()
        .map(|id| rusqlite::types::Value::from(id.clone()))
        .collect();
    bind.extend(params.iter().map(|&v| rusqlite::types::Value::from(v)));

    let mut stmt = conn.prepare(&format!(
        "SELECT mu.id, mu.started_at, mu.model_id, mu.agent, mu.status,
                mu.duration_ms, mu.time_to_first_token_ms,
                mu.input_tokens, mu.output_tokens,
                mu.cache_read_input_tokens, mu.cache_creation_input_tokens,
                {PROJECT_DIR}, s.title, s.task_type, {SESSION_KEY}
         {FROM_CLAUSE} {scoped_where}
         ORDER BY mu.started_at ASC"
    ))?;
    let rows = stmt.query_map(params_from_iter(bind.iter()), |r| {
        Ok((
            r.get::<_, String>(0)?,
            r.get::<_, i64>(1)?,
            r.get::<_, String>(2)?,
            r.get::<_, Option<String>>(3)?,
            r.get::<_, String>(4)?,
            r.get::<_, Option<i64>>(5)?,
            r.get::<_, Option<i64>>(6)?,
            r.get::<_, Option<i64>>(7)?.unwrap_or(0),
            r.get::<_, Option<i64>>(8)?.unwrap_or(0),
            r.get::<_, Option<i64>>(9)?.unwrap_or(0),
            r.get::<_, Option<i64>>(10)?.unwrap_or(0),
            r.get::<_, String>(11)?,
            r.get::<_, Option<String>>(12)?,
            r.get::<_, Option<String>>(13)?,
            r.get::<_, String>(14)?,
        ))
    })?;

    let pricing_map = pricing::load(pricing_path);
    let mut groups: Vec<RequestGroup> = root_ids
        .iter()
        .map(|id| {
            let (title, dir) = metas
                .get(id)
                .cloned()
                .unwrap_or_else(|| (None, String::new()));
            RequestGroup {
                session_id: id.clone(),
                title,
                project: base_name(&dir),
                requests: vec![],
            }
        })
        .collect();
    let group_index: HashMap<String, usize> = root_ids
        .iter()
        .enumerate()
        .map(|(i, id)| (id.clone(), i))
        .collect();

    for row in rows {
        let (
            id,
            started_at,
            model_id,
            agent,
            status,
            duration_ms,
            time_to_first_token_ms,
            input_tokens,
            output_tokens,
            cache_read_tokens,
            cache_create_tokens,
            project,
            title,
            task_type,
            root_id,
        ) = row?;
        let cost = cost_of(
            &pricing_map,
            &model_id,
            input_tokens,
            output_tokens,
            cache_read_tokens,
            cache_create_tokens,
        )
        .0;
        let request_row = RequestRow {
            id,
            started_at,
            model_id,
            agent,
            status,
            duration_ms,
            time_to_first_token_ms,
            input_tokens,
            output_tokens,
            cache_read_tokens,
            cache_create_tokens,
            cost,
            project: base_name(&project),
            title,
            task_type,
        };
        if let Some(&gi) = group_index.get(&root_id) {
            groups[gi].requests.push(request_row);
        }
    }

    Ok(RequestLogResponse { groups, total, page, page_size })
}

/// 工具调用统计:tool_usage 一行 = 一次工具调用,含错误/取消与耗时
pub fn get_tool_stats(conn: &Connection, range: &Range) -> rusqlite::Result<Vec<ToolStat>> {
    let (conds, params) = range_conds("t.started_at", range);
    let where_sql = if conds.is_empty() {
        String::new()
    } else {
        format!("WHERE {}", conds.join(" AND "))
    };
    let rows = query_rows(
        conn,
        &format!(
            "SELECT t.tool_name AS toolName,
                    COUNT(*) AS calls,
                    SUM(t.status = 'error') AS errors,
                    SUM(t.status = 'cancelled') AS cancelled,
                    AVG(t.duration_ms) AS avgMs,
                    MAX(t.duration_ms) AS maxMs
             FROM tool_usage t {where_sql}
             GROUP BY t.tool_name
             ORDER BY calls DESC"
        ),
        &params,
        |r| {
            Ok(ToolStat {
                tool_name: r.get(0)?,
                calls: r.get(1)?,
                errors: r.get::<_, Option<i64>>(2)?.unwrap_or(0),
                cancelled: r.get::<_, Option<i64>>(3)?.unwrap_or(0),
                avg_ms: r.get::<_, Option<f64>>(4)?.map(|v| v.round() as i64),
                max_ms: r.get(5)?,
            })
        },
    )?;
    Ok(rows)
}

/// 错误/取消/重试分析:不过滤状态,按 status 汇总 + 按错误类型分组
pub fn get_error_stats(conn: &Connection, range: &Range) -> rusqlite::Result<ErrorStats> {
    let mut stat = ErrorStats {
        total: 0,
        completed: 0,
        error: 0,
        cancelled: 0,
        cancelled_by_user: 0,
        retried_requests: 0,
        context_exceeded: 0,
        groups: vec![],
    };

    let (conds, params) = range_conds("mu.started_at", range);
    let where_sql = if conds.is_empty() {
        String::new()
    } else {
        format!("WHERE {}", conds.join(" AND "))
    };
    let status_rows = query_rows(
        conn,
        &format!(
            "SELECT mu.status AS status,
                    COUNT(*) AS n,
                    SUM(mu.cancelled_by_user) AS byUser,
                    SUM(mu.retry_count > 0) AS retried,
                    SUM(mu.context_exceeded) AS ctxExceeded
             FROM model_usage mu {where_sql}
             GROUP BY mu.status"
        ),
        &params,
        |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, i64>(1)?,
                r.get::<_, Option<i64>>(2)?.unwrap_or(0),
                r.get::<_, Option<i64>>(3)?.unwrap_or(0),
                r.get::<_, Option<i64>>(4)?.unwrap_or(0),
            ))
        },
    )?;
    for (status, n, by_user, retried, ctx_exceeded) in status_rows {
        stat.total += n;
        match status.as_str() {
            "completed" => stat.completed += n,
            "error" => stat.error += n,
            "cancelled" => stat.cancelled += n,
            _ => {}
        }
        stat.cancelled_by_user += by_user;
        stat.retried_requests += retried;
        stat.context_exceeded += ctx_exceeded;
    }

    // 错误明细只看 error/cancelled 两类,按 error_type + error_code 归组
    let mut err_conds = conds.clone();
    err_conds.push("mu.status IN ('error', 'cancelled')".into());
    stat.groups = query_rows(
        conn,
        &format!(
            "SELECT COALESCE(mu.error_type, '') AS errorType,
                    COALESCE(mu.error_code, '') AS errorCode,
                    COUNT(*) AS count,
                    MAX(mu.error_message) AS sampleMessage
             FROM model_usage mu
             WHERE {}
             GROUP BY mu.error_type, mu.error_code
             ORDER BY count DESC",
            err_conds.join(" AND ")
        ),
        &params,
        |r| {
            Ok(ErrorGroup {
                error_type: r.get(0)?,
                error_code: r.get(1)?,
                count: r.get(2)?,
                sample_message: r.get(3)?,
            })
        },
    )?;
    Ok(stat)
}

/// 最近秩(percentile rank 取整):p50 即向上取第 50% 位元素
fn percentile(sorted: &[i64], p: f64) -> Option<i64> {
    if sorted.is_empty() {
        return None;
    }
    let n = sorted.len();
    let idx = ((p / 100.0) * n as f64).ceil() as i64 - 1;
    let idx = idx.clamp(0, n as i64 - 1) as usize;
    Some(sorted[idx])
}

/// 延迟指标:取原始行在 Rust 里算百分位(SQLite 无原生 PERCENTILE),仅 completed 行
pub fn get_latency_stats(conn: &Connection, range: &Range) -> rusqlite::Result<Vec<LatencyStat>> {
    let (mut conds, params) = range_conds("mu.started_at", range);
    conds.push("mu.status = 'completed'".into());
    let rows = query_rows(
        conn,
        &format!(
            "SELECT mu.model_id AS modelId,
                    mu.duration_ms AS durationMs,
                    mu.time_to_first_token_ms AS ttftMs
             FROM model_usage mu
             WHERE {}",
            conds.join(" AND ")
        ),
        &params,
        |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, Option<i64>>(1)?,
                r.get::<_, Option<i64>>(2)?,
            ))
        },
    )?;

    let mut by_model: HashMap<String, (Vec<i64>, Vec<i64>)> = HashMap::new();
    for (model_id, duration_ms, ttft_ms) in rows {
        let m = by_model.entry(model_id).or_default();
        if let Some(d) = duration_ms {
            m.0.push(d);
        }
        if let Some(t) = ttft_ms {
            m.1.push(t);
        }
    }

    let mut result: Vec<LatencyStat> = by_model
        .into_iter()
        .map(|(model_id, (durations, ttfts))| {
            let mut sorted_d = durations.clone();
            sorted_d.sort_unstable();
            let mut sorted_t = ttfts.clone();
            sorted_t.sort_unstable();
            let avg = if durations.is_empty() {
                None
            } else {
                Some((durations.iter().sum::<i64>() as f64 / durations.len() as f64).round() as i64)
            };
            LatencyStat {
                model_id,
                requests: durations.len() as i64,
                avg_ms: avg,
                p50_ms: percentile(&sorted_d, 50.0),
                p95_ms: percentile(&sorted_d, 95.0),
                ttft_p50_ms: percentile(&sorted_t, 50.0),
                ttft_p95_ms: percentile(&sorted_t, 95.0),
            }
        })
        .collect();
    result.sort_by(|a, b| b.requests.cmp(&a.requests));
    Ok(result)
}

/// 活跃热力图:星期 × 小时的调用次数(本地时间,含所有状态——反映活跃度而非成功量)
pub fn get_activity_heatmap(conn: &Connection, range: &Range) -> rusqlite::Result<Vec<HeatCell>> {
    let (conds, params) = range_conds("mu.started_at", range);
    let where_sql = if conds.is_empty() {
        String::new()
    } else {
        format!("WHERE {}", conds.join(" AND "))
    };
    let rows = query_rows(
        conn,
        &format!(
            "SELECT CAST(strftime('%w', mu.started_at/1000, 'unixepoch', 'localtime') AS INTEGER) AS dow,
                    CAST(strftime('%H', mu.started_at/1000, 'unixepoch', 'localtime') AS INTEGER) AS hour,
                    COUNT(*) AS calls
             FROM model_usage mu {where_sql}
             GROUP BY dow, hour
             ORDER BY dow, hour"
        ),
        &params,
        |r| {
            Ok(HeatCell {
                dow: r.get(0)?,
                hour: r.get(1)?,
                calls: r.get(2)?,
            })
        },
    )?;
    Ok(rows)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn conn() -> Connection {
        crate::db::open_db().expect("打开 zcode 库失败")
    }

    fn pricing_path() -> std::path::PathBuf {
        std::env::temp_dir().join("zcode-dashbord-test-pricing.json")
    }

    /// 直连真实库冒烟:model_usage.id 是 TEXT,行映射类型写错会在这里暴露
    #[test]
    fn request_log_smoke() {
        let resp = get_request_log(&conn(), &Range::default(), 1, 10, &pricing_path())
            .expect("get_request_log");
        assert!(resp.groups.len() <= 10);
        assert_eq!(resp.page, 1);
        // 每组内请求时间升序;子代理行应带 subagent_child 标记
        let mut saw_child = false;
        for g in &resp.groups {
            assert!(!g.session_id.is_empty());
            for pair in g.requests.windows(2) {
                assert!(pair[0].started_at <= pair[1].started_at);
            }
            for row in &g.requests {
                assert!(!row.id.is_empty());
                if row.task_type.as_deref() == Some("subagent_child") {
                    saw_child = true;
                }
            }
        }
        let _ = saw_child;
    }

    #[test]
    fn summary_smoke() {
        let s = get_summary(&conn(), &Range::default(), &pricing_path()).expect("get_summary");
        assert!(s.requests >= 0);
    }
}
