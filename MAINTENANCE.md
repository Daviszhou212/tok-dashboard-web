# TokDashboard 维护文档

## 1. 项目概览

- `Tok Dashboard Web` 是一个本地运行的网页仪表盘，用于包装
  `tokscale` CLI 并展示 token / 成本统计。
- 后端由 `server.js` 提供本地 HTTP 服务，默认监听 `127.0.0.1:8788`。
- 前端位于 `web/`，负责刷新、筛选、图表渲染和表格展示。

## 2. 关键文件

- `server.js`：服务入口、`tokscale` 调用、summary 构建、服务端价格重算。
- `start.bat`：Windows 启动脚本。
- `web/index.html`：页面骨架。
- `web/app.js`：前端数据请求和图表渲染。
- `web/styles.css`：样式。
- `data/summary.json`：当前汇总结果。
- `data/raw/<timestamp>/`：原始快照和中间产物。
- `logs/refresh-error-*.log`：刷新失败日志。

## 3. 启动与日常操作

1. 在项目目录运行 `start.bat`，或手动执行 `node server.js --open`。
2. 打开 `http://127.0.0.1:8788`。
3. 点击“刷新数据”，或直接调用 `POST /api/refresh`。
4. 使用 `GET /api/summary` 检查汇总是否生成成功。

## 4. 当前定价系统

### 4.1 快照来源

- 当前服务端价格快照基于以下官方页面，核验日期为 `2026-03-06`：
  - `https://developers.openai.com/api/docs/models`
  - `https://developers.openai.com/api/docs/pricing`
  - `https://openai.com/api/pricing/`
- 当前只采用 OpenAI `Standard` 文本 token 价格。

### 4.2 当前版本

- `PRICING_OVERRIDE_VERSION = "2026-03-06-openai-standard-pricing-v2"`
- `PRICING_OVERRIDE_EFFECTIVE_DATE = "2026-03-06"`
- `PRICING_OVERRIDE_VERIFIED_AT = "2026-03-06"`
- `PRICING_TIER = "standard"`

### 4.3 覆盖范围

- 已直接收录的模型族包括：
  - GPT-5 / GPT-5 Pro / GPT-5 Mini / GPT-5 Nano
  - GPT-5 Chat Latest
  - GPT-5 Codex / GPT-5.1 Codex / GPT-5.1 Codex Max / GPT-5.1 Codex Mini /
    GPT-5.2 Codex / GPT-5.3 Codex
  - GPT-4.1 / GPT-4.1 Mini / GPT-4.1 Nano
  - GPT-4o / GPT-4o Mini / 部分 preview 变体
  - `o1` / `o1-mini` / `o1-pro` / `o3` / `o3-mini` / `o3-pro` /
    `o3-deep-research` / `o4-mini` / `o4-mini-deep-research`
  - `gpt-realtime` / `gpt-audio` / `gpt-image` / `computer-use-preview`
  - `codex-mini-latest` / `gpt-5-search-api`

### 4.4 别名规则

- 仅保留兼容性别名，不再把新模型硬映射到旧模型价格：
  - `chatgpt5.3-codex -> gpt-5.3-codex`
  - `chatgpt-5.3-codex -> gpt-5.3-codex`

### 4.5 明确不覆盖的内容

- 不包含 `Flex` / `Priority` / `Batch` 价格。
- 不包含工具调用费、文件搜索存储费、容器费、视频费用等非 token 成本。
- 不建模 `gpt-5.4` / `gpt-5.4-pro` 超过 272K input token 的长上下文加价。
- 没有官方标准文本 token 定价的模型不做猜测映射。
  当前已知例子：`gpt-5.3-codex-spark`。

### 4.6 summary 中的诊断字段

`GET /api/summary` 返回的 `summary.pricingOverride` 当前包含：

- `version`
- `effectiveDate`
- `verifiedAt`
- `appliedAt`
- `tier`
- `sourceUrls`
- `aliases`
- `supportedModels`
- `unmappedModels`
- `fallbackApplied`
- `notes`
- `codexApiPricing`
- `pricing`
- `pricingPerMillionTokens`

其中：

- `supportedModels` 表示当前服务端已知价格的模型集合。
- `unmappedModels` 表示本次 summary 中出现、但没有官方标准文本 token 价格的模型。
- `fallbackApplied = true` 只会出现在“旧 summary 缺少可重建 raw 数据，只能按现有模型表比例回写”的兜底路径中。

## 5. 成本重算规则

- 所有模型成本统一在服务端计算，前端不自行计算。
- 当前只按以下字段重算：
  - `input`
  - `output`
  - `cacheRead`
  - `cacheWrite`
- 若命中已知模型价格，则使用服务端价格表。
- 若未命中价格表，则回退到 `tokscale` 原始 `cost`。
- 未命中的模型会被记录到 `pricingOverride.unmappedModels`。

## 6. 刷新与缓存重建

1. `POST /api/refresh` 会运行：
   - `tokscale --json ...`
   - `tokscale monthly --json ...`
   - `tokscale sources`
   - `tokscale graph --output <graph.json> ...`
2. 原始产物写入 `data/raw/<timestamp>/`。
3. 汇总结果写入 `data/summary.json`。
4. `GET /api/summary` 如果发现旧 `pricingOverride.version`，
   会优先尝试基于 raw 文件重建 summary。
5. 若 raw 文件缺失，则走 fallback 路径，重算模型成本并在
   `pricingOverride.fallbackApplied` 中标记。

## 7. 更新价格表的固定流程

1. 打开 OpenAI 官方 `Models` 和 `Pricing` 页面核对最新模型与 `Standard` 价格。
2. 更新 `server.js` 中的：
   - `PRICING_OVERRIDE_*`
   - `PRICING_SOURCE_URLS`
   - `PRICING_MODEL_ALIASES`
   - `PRICING_PER_MILLION_TABLE`
3. 若行为变化，更新 `README.md` 与本文件。
4. 运行 `node --check server.js`。
5. 启动服务并请求一次 `GET /api/summary`，确认旧缓存会按新版本重算。
6. 检查 `pricingOverride.unmappedModels`，确认是否出现新模型需要人工补录。

## 8. 故障排查

### 8.1 `node` 或 `tokscale` 不存在

- 先执行 `where node`、`where tokscale`。
- 再检查 `start.bat` 中的回退路径是否存在。

### 8.2 页面提示没有数据

- 检查 `data/summary.json` 是否存在。
- 若不存在，先触发一次 `/api/refresh`。

### 8.3 成本数字异常

- 先看 `summary.pricingOverride.version` 是否是当前版本。
- 再看 `summary.pricingOverride.unmappedModels` 是否出现未收录模型。
- 若是 `gpt-5.4` / `gpt-5.4-pro`，还要考虑是否存在长上下文加价未建模。

### 8.4 `/api/refresh` 失败

- 查看 `logs/refresh-error-*.log`。
- 检查对应 `data/raw/<timestamp>/` 是否有 `overview.json`、`monthly.json`、
  `graph.json`。

## 9. 发布前检查

- `node --check server.js` 通过。
- `GET /api/summary` 成功返回，且 `pricingOverride.version` 为当前版本。
- `pricingOverride.sourceUrls`、`supportedModels`、`unmappedModels` 存在。
- 模型榜单和来源榜单中的成本值看起来合理。
- `README.md` 与本文件中的版本说明和代码一致。

