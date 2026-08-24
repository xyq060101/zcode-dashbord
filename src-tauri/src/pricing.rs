use crate::types::{PriceEntry, PricingMap};
use std::path::Path;

/// 内置的是估算价($/百万 token),仅供参考,请在界面里按实际价格修改
pub fn default_pricing() -> PricingMap {
    let mut m = PricingMap::new();
    m.insert(
        "glm-5.3".into(),
        PriceEntry { input: 0.6, output: 2.2, cache_read: 0.11, cache_write: 0.0 },
    );
    m.insert(
        "kimi-k3".into(),
        PriceEntry { input: 0.6, output: 2.5, cache_read: 0.15, cache_write: 0.0 },
    );
    m.insert(
        "x-preview-f-free".into(),
        PriceEntry { input: 0.0, output: 0.0, cache_read: 0.0, cache_write: 0.0 },
    );
    m
}

/// 首次启动迁移:app 配置目录还没有 pricing.json 时,优先复制 Web 版遗留的
/// data/pricing.json(仅本地开发时存在;release 包不把编译机路径烙进二进制),
/// 否则写入默认价
pub fn ensure_migrated(path: &Path) {
    if path.exists() {
        return;
    }
    #[cfg(debug_assertions)]
    {
        let legacy = Path::new(env!("CARGO_MANIFEST_DIR")).join("../data/pricing.json");
        if legacy.exists() {
            let _ = std::fs::copy(&legacy, path);
            return;
        }
    }
    let _ = save(path, &default_pricing());
}

pub fn load(path: &Path) -> PricingMap {
    match std::fs::read_to_string(path)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
    {
        Some(map) => map,
        None => {
            let d = default_pricing();
            let _ = save(path, &d);
            d
        }
    }
}

pub fn save(path: &Path, map: &PricingMap) -> std::io::Result<()> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir)?;
    }
    let mut json = serde_json::to_string_pretty(map).unwrap();
    json.push('\n');
    std::fs::write(path, json)
}

/// 非有限值(NaN/Inf)归 0,对齐旧版 `Number(x) || 0` 的清洗
pub fn clean(v: f64) -> f64 {
    if v.is_finite() { v } else { 0.0 }
}
