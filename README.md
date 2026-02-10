# Tok Dashboard Web

Tok Dashboard Web is a lightweight web dashboard that wraps the `tokscale` CLI and presents usage/cost analytics in a clean browser UI.

It is built for personal productivity: run locally, refresh data on demand, and inspect token/cost trends without opening a terminal report each time.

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
