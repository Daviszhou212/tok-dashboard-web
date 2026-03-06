# Tok Dashboard Web

Tok Dashboard Web 是一个本地运行的轻量仪表盘，用来包装
`tokscale` CLI，并在浏览器里查看 token、成本、来源和趋势数据。

它的定位是个人效率工具：本地启动、按需刷新、快速查看汇总，不必每次都
回到终端读原始报表。

## 更新说明

### v0.3.0 (2026-03-06)

- 服务端成本重算已升级为基于 OpenAI 官方 `Standard` 价格的快照式模型目录，
  不再仅靠 `gpt-5.2-codex` 单条规则和临时别名覆盖。
- 价格表已直接覆盖 GPT-5 / GPT-5 Codex / GPT-4.1 / GPT-4o / o-series /
  realtime / audio / image 等官方文本 token 定价模型族。
- `GET /api/summary` 返回的 `pricingOverride` 新增 `tier`、`sourceUrls`、
  `verifiedAt`、`supportedModels`、`unmappedModels`、`codexApiPricing`
  等诊断信息。
- 没有官方标准文本 token 定价的模型将继续回退到 `tokscale` 原始成本，
  同时出现在 `unmappedModels` 中，避免静默混算。
- 前端新增 `Codex API 价格` 面板，展示 Codex 相关模型的官方 API 快照价格。

### v0.2.0 (2026-02-10)

- 首次引入服务端价格覆盖和历史 summary 自动重算能力。
- `summary` 中的 `models` / `sources` / `daily` / `monthly` / `totals`
  成本统一改为服务端重算结果。

## Pricing Notes

- 当前价格快照基于 2026-03-06 核验的 OpenAI 官方页面：
  `https://developers.openai.com/api/docs/models`
  `https://developers.openai.com/api/docs/pricing`
  `https://openai.com/api/pricing/`
- 当前只按 `Standard` 文本 token 价格重算。
- 不包含 `Flex` / `Priority` / `Batch`、工具调用费、容器费、Web search
  工具费、视频费、存储费等非当前 summary 可可靠推导的成本。
- `gpt-5.4` / `gpt-5.4-pro` 超过 272K input token 的长上下文加价规则暂不建模。

## Features

- 本地 HTTP 仪表盘，展示 `tokscale` 数据
- 一键刷新（`/api/refresh`）和缓存汇总读取（`/api/summary`）
- 按模型、来源、日期和月份查看 token / 成本趋势
- 服务端统一重算成本，避免前端直接依赖上游 `cost`
- 新增 `Codex API 价格` 面板，集中展示 Codex 相关模型的官方 API 快照价格
- 浏览器内导出 JSON
- 支持 `system / light / dark` 主题切换

## Tech Stack

- Node.js（后端服务与进程编排）
- Vanilla HTML / CSS / JavaScript（前端）
- ECharts（图表）
- `tokscale` CLI（数据来源）

## Prerequisites

- 推荐 Node.js 18+
- `tokscale` 已安装并可通过 `PATH` 调用

可选：

- `bun`（仅当你的本地 `tokscale` 安装路径依赖 Bun）

## Quick Start

### Windows（推荐）

```bat
start.bat
```

### 手动启动

```bash
node server.js --open
```

启动后打开：

```text
http://127.0.0.1:8788
```

## Dashboard Overview

当前页面主要包含这些区域：

- 顶部指标卡：总 Tokens、总成本、总消息数、数据时间
- 趋势图：按日趋势、来源成本占比
- 模型排行：按成本 / 总量 / 消息数排序
- `Codex API 价格`：Codex 相关模型的 `Standard` / `Priority` 快照价格
- 按日明细表：逐日查看 token 和成本变化

## Refresh and Filters

- 页面顶部的“刷新数据”会调用 `POST /api/refresh`
- 时间窗口支持：
  - `全部`
  - `今天`
  - `最近 7 天`
  - `本月`
- 也支持自定义 `since` / `until` 日期区间
- 来源筛选支持：
  `opencode`、`claude`、`codex`、`gemini`、`cursor`、`amp`、`droid`、`openclaw`

示例请求：

```json
{
  "preset": "week",
  "since": "2026-03-01",
  "until": "2026-03-06",
  "sourceFilters": ["codex", "opencode"]
}
```

## API Endpoints

### `GET /api/summary`

返回当前缓存的汇总结果。

- 成功时返回 `{ ok: true, summary }`
- 若本地尚无数据，会返回 404，提示先刷新

### `POST /api/refresh`

运行 `tokscale` 并重建汇总。

- 会生成新的 `data/raw/<timestamp>/` 原始快照
- 会重写 `data/summary.json`
- 成功时直接返回最新 `summary`

## Pricing System

成本不是直接使用 `tokscale` 原始 `cost`，而是由服务端按 OpenAI 官方价格快照重算。

- 当前采用 2026-03-06 核验的 OpenAI `Standard` 文本 token 价格
- 支持 GPT-5 / GPT-5 Codex / GPT-4.1 / GPT-4o / o-series / realtime / audio / image
- 未覆盖模型不会强行猜测，会保留 fallback 成本并记录到
  `summary.pricingOverride.unmappedModels`
- `gpt-5.3-codex-spark` 当前在官方 Codex 文档中仍属于研究预览，不在 API 正式价格表内

`summary.pricingOverride` 当前会附带这些诊断信息：

- `version`
- `effectiveDate`
- `verifiedAt`
- `tier`
- `sourceUrls`
- `supportedModels`
- `unmappedModels`
- `codexApiPricing`

## Codex API Pricing Panel

`Codex API 价格` 面板读取的是服务端返回的
`summary.pricingOverride.codexApiPricing`，不是前端写死的数据。

它会展示：

- Codex 相关模型名称和 API 状态
- `Standard` / `Priority` 输入、缓存输入、输出价格
- 当前 summary 中最近使用过的 Codex 模型标记
- 官方来源链接

如果某个模型当前不在官方 API 正式价格表内，会显示为“暂未在 API 上线”。

## Troubleshooting

### `start.bat` 无法启动

- 先确认 `node` 和 `tokscale` 可执行：

```bat
where node
where tokscale
```

- 再确认端口 `8788` 未被占用：

```bat
netstat -ano | findstr :8788
```

### 页面出现 `Failed to fetch`

- 确认你访问的是 `http://127.0.0.1:8788`
- 不要直接打开 `web/index.html`
- 先在浏览器访问 `http://127.0.0.1:8788/api/summary`
  验证服务是否在线

### `/api/refresh` 失败

- 检查 `logs/refresh-error-*.log`
- 检查对应 `data/raw/<timestamp>/` 是否生成了
  `overview.json`、`monthly.json`、`graph.json`
- 如果前端显示的是浏览器原生 `Failed to fetch`，通常是本地服务未启动或地址不对

## Project Structure

```text
.
├── server.js
├── start.bat
├── web/
│   ├── index.html
│   ├── styles.css
│   ├── app.js
│   └── lib/echarts.min.js
├── data/
└── logs/
```

## Data and Privacy

- 本项目默认只面向本地使用。
- 运行时生成的 summary、raw 快照和日志不应提交到版本库。
- 不要提交个人会话数据或本机绝对路径。

## Upstream Acknowledgement

This dashboard depends on the `tokscale` CLI for usage data.

- Upstream repository: <https://github.com/junhoyeo/tokscale>
- License: MIT

This project is an independent wrapper/dashboard and is not an official
`tokscale` distribution.

## Third-Party Notices

See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## License

This repository is licensed under the MIT License. See [LICENSE](LICENSE).

