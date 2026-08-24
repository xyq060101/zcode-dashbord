# ZCode 使用统计(zcode-dashbord)

Tauri 2 桌面应用,统计本机 zcode 的 AI 大模型使用情况:汇总卡片 + 用量趋势图 + 按模型/项目/供应商明细 + 请求日志,并支持可编辑的模型单价来估算费用。

## 快速开始

```bash
npm install
npm run dev        # 开发模式:自动起 vite 并打开 Tauri 桌面窗口
```

打包桌面应用(macOS 产出 .app 与 .dmg):

```bash
npm run build      # 产物在 src-tauri/target/release/bundle/
```

> 需要 Rust 工具链(`rustup`)。开发时 vite 固定占用 5173 端口,被占用会直接报错退出。

## 下载安装

从 [Releases](https://github.com/xyq060101/zcode-dashbord/releases) 下载 dmg 安装。应用未签名未公证,首次打开若提示「已损坏，无法打开」，这是 macOS Gatekeeper 对未签名应用的隔离拦截（文件本身没有损坏）。此类提示不会出现「仍要打开」按钮，请安装后在终端执行：

```bash
xattr -cr "/Applications/ZCode Dashbord.app"
```

执行后即可正常打开。

## 数据来源

只读打开 zcode 的本地数据库(不影响 zcode 运行):

- 默认路径:`~/.zcode/cli/db/db.sqlite`,可用环境变量 `ZCODE_DB_PATH` 覆盖
- `model_usage` 表:每次模型调用一行(模型、各类 token、时间、耗时、状态)
- `session` 表:会话标题与项目目录;子代理会话通过 `parent_id` 归属到父会话的项目
- 统计只计入 `status = 'completed'` 的请求
- 供应商展示名与模型列表读写自 `~/.zcode/v2/config.json`(`ZCODE_CONFIG_PATH` 可覆盖),「供应商与模型」面板可管理该文件(写前自动备份);数据库始终只读

## 功能

- **时间范围**:今天 / 近 7 天 / 近 30 天 / 全部 / 自定义日期区间
- **汇总卡片**:请求数、会话数、输入/输出/缓存/总 tokens、估算费用
- **趋势图**:Recharts 双 Y 轴面积图(输入/输出/缓存写/缓存读 + 费用虚线);范围 ≤24h 按小时分桶,否则按天
- **按模型 / 按项目 / 按供应商**:请求数、会话数、token 明细与费用;未配置单价的模型会标注提示
- **请求日志**:按根会话分组的树形明细(时间、模型、项目、会话标题、Agent、状态、耗时、tokens、费用),子代理请求缩进挂在父会话下
- **工具 / 错误 / 延迟 / 活跃热力图**:工具调用统计、错误分组、延迟百分位、星期×小时热力图
- **供应商与模型**:面板内管理 zcode 供应商配置(查看/启停、编辑 baseURL 与 apiKey、增删改模型、从供应商接口拉取模型列表勾选导入;apiKey 不回传前端),并编辑每个模型的单价($/百万 token,含缓存读写);单价保存在应用配置目录(`~/Library/Application Support/io.github.xyq060101.zcode-dashbord/pricing.json`),首次启动自动迁移旧版 `data/pricing.json`

> 内置的 glm/kimi 系列单价为估算值,请按实际价格在「单价设置」中修改;未配置的模型费用按 0 计。

## 技术栈

前端 Vite + React + TypeScript + Recharts;后端为 Tauri 2 + Rust(rusqlite 只读直查),前端通过 invoke 调用,无 HTTP 层。

## 目录结构

```
src-tauri/  Rust 后端:types.rs(serde 类型)、queries.rs(SQL 聚合)、pricing.rs(单价存取)、db.rs(只读连接)、providers.rs/zconfig.rs(zcode 供应商配置读写)、lib.rs(invoke 命令)
src/        前端页面与组件(components/)
shared/     前后端共享类型(前端直接引用;Rust 端 types.rs 与之对应)
server/     旧 Web 版 Express 后端的遗留副本,已不再被引用,可删除
data/       旧版 pricing.json,仅作首次启动迁移源
```

## 许可证

[MIT](LICENSE)
