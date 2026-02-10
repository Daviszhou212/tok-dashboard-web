# Tok Dashboard Web

Tok Dashboard Web is a lightweight web dashboard that wraps the `tokscale` CLI and presents usage/cost analytics in a clean browser UI.

It is built for personal productivity: run locally, refresh data on demand, and inspect token/cost trends without opening a terminal report each time.

## 版本更新

### v0.2.0 (2026-02-10)

- 成本计算新增服务端价格覆盖规则：`gpt-5.3-codex` / `chatgpt5.3-codex` 按 `gpt-5.2-codex` 单价重算。
- `summary` 结果中的 `models` / `sources` / `daily` / `monthly` / `totals` 成本统一改为服务端重算结果，不再直接使用 `tokscale` 返回的 `cost`。
- `GET /api/summary` 增加历史缓存自动重算能力，确保旧数据也按新规则统一展示。
- `summary` 新增 `pricingOverride` 字段，记录覆盖版本、生效日期、别名映射与单价信息。

## Features

- Local HTTP dashboard for `tokscale` data
- One-click refresh (`/api/refresh`) and cached summary endpoint (`/api/summary`)
- Cost and token metrics, model ranking, source breakdown, daily trends
- JSON export from the browser
- System-aware theme mode with manual switching (`system / light / dark`)

## Tech Stack

- Node.js (backend server + process orchestration)
- Vanilla HTML/CSS/JavaScript (frontend)
- ECharts (charts)
- tokscale CLI (data source)

## Prerequisites

- Node.js 18+ recommended
- `tokscale` installed and available in `PATH`

Optional:

- `bun` (only if your local `tokscale` install path uses Bun binaries)

## Quick Start

### Windows (recommended)

```bat
start.bat
```

### Manual start

```bash
node server.js --open
```

Then open:

```text
http://127.0.0.1:8787
```

## Project Structure

```text
.
├─ server.js                 # Local API + static server
├─ start.bat                 # Windows startup helper
├─ web/
│  ├─ index.html             # UI shell
│  ├─ styles.css             # Theme and component styles
│  ├─ app.js                 # Frontend logic + chart rendering
│  └─ lib/echarts.min.js     # Third-party chart library
├─ data/                     # Runtime data output (ignored)
└─ logs/                     # Runtime logs (ignored)
```

## Data and Privacy

- This project is designed for local usage.
- Runtime files (generated reports, raw snapshots, logs) are intentionally excluded from git.
- Do not commit personal session outputs or absolute local paths.

## Upstream Acknowledgement

This dashboard depends on the `tokscale` CLI for usage data.

- Upstream repository: <https://github.com/junhoyeo/tokscale>
- License: MIT

This project is an independent wrapper/dashboard and is not an official `tokscale` distribution.

## Third-Party Notices

See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## License

This repository is licensed under the MIT License. See [LICENSE](LICENSE).
