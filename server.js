const http = require("node:http");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const { spawn, exec } = require("node:child_process");

const HOST = "127.0.0.1";
const PORT = 8787;
const ROOT_DIR = __dirname;
const WEB_DIR = path.join(ROOT_DIR, "web");
const DATA_DIR = path.join(ROOT_DIR, "data");
const LOG_DIR = path.join(ROOT_DIR, "logs");
const RAW_DIR = path.join(DATA_DIR, "raw");
const SUMMARY_PATH = path.join(DATA_DIR, "summary.json");

const SOURCE_FLAGS = {
  opencode: "--opencode",
  claude: "--claude",
  codex: "--codex",
  gemini: "--gemini",
  cursor: "--cursor",
  amp: "--amp",
  droid: "--droid",
  openclaw: "--openclaw",
};

const ALLOWED_SOURCES = Object.keys(SOURCE_FLAGS);
const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
};

function nowStamp() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  const h = String(d.getHours()).padStart(2, "0");
  const min = String(d.getMinutes()).padStart(2, "0");
  const s = String(d.getSeconds()).padStart(2, "0");
  return `${y}${m}${day}-${h}${min}${s}`;
}

async function ensureDirs() {
  await fsp.mkdir(WEB_DIR, { recursive: true });
  await fsp.mkdir(DATA_DIR, { recursive: true });
  await fsp.mkdir(LOG_DIR, { recursive: true });
  await fsp.mkdir(RAW_DIR, { recursive: true });
}

function stripAnsi(value) {
  return String(value ?? "")
    .replace(/\x1B(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~])/g, "")
    .replace(/\r/g, "");
}

function toNumber(value) {
  const num = Number(value ?? 0);
  return Number.isFinite(num) ? num : 0;
}

function totalTokensFromParts(input, output, cacheRead, cacheWrite, reasoning) {
  return (
    toNumber(input) +
    toNumber(output) +
    toNumber(cacheRead) +
    toNumber(cacheWrite) +
    toNumber(reasoning)
  );
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload, null, 2);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Length": Buffer.byteLength(body),
  });
  res.end(body);
}

function sendError(res, statusCode, message, detail) {
  sendJson(res, statusCode, {
    ok: false,
    code: statusCode,
    message,
    detail: detail ? String(detail) : undefined,
  });
}

function readBody(req, maxSize = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > maxSize) {
        reject(new Error("Request body too large"));
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function parseJsonSafe(text, fieldName) {
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`解析 ${fieldName} 失败: ${error.message}`);
  }
}

function validDate(dateText) {
  return typeof dateText === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dateText);
}

function buildFilterArgs(refreshOptions) {
  const args = [];
  const preset = typeof refreshOptions?.preset === "string" ? refreshOptions.preset : "all";
  const since = refreshOptions?.since;
  const until = refreshOptions?.until;
  const year = refreshOptions?.year;

  if (preset === "today") args.push("--today");
  if (preset === "week") args.push("--week");
  if (preset === "month") args.push("--month");

  if (validDate(since)) args.push("--since", since);
  if (validDate(until)) args.push("--until", until);

  if (typeof year === "string" && /^\d{4}$/.test(year)) {
    args.push("--year", year);
  }
  if (typeof year === "number" && Number.isInteger(year) && year > 1000 && year < 3000) {
    args.push("--year", String(year));
  }

  const sourceFilters = Array.isArray(refreshOptions?.sourceFilters)
    ? [...new Set(refreshOptions.sourceFilters.map((v) => String(v).toLowerCase()))]
    : [];
  const selectedSources = sourceFilters.filter((source) => ALLOWED_SOURCES.includes(source));
  if (selectedSources.length > 0 && selectedSources.length < ALLOWED_SOURCES.length) {
    for (const source of selectedSources) {
      args.push(SOURCE_FLAGS[source]);
    }
  }

  return { args, selectedSources, preset };
}

function runCommand(command, args, timeoutMs = 180000) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: ROOT_DIR,
      windowsHide: true,
      shell: false,
      env: process.env,
    });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      reject(new Error(`命令超时: ${command} ${args.join(" ")}`));
    }, timeoutMs);

    child.stdout.on("data", (buf) => {
      stdout += buf.toString();
    });
    child.stderr.on("data", (buf) => {
      stderr += buf.toString();
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, stdout, stderr, command, args });
    });
  });
}

async function runTokscaleJson(args, rawPath) {
  const result = await runCommand("tokscale", args);
  await fsp.writeFile(rawPath, stripAnsi(result.stdout || result.stderr), "utf8");
  if (result.code !== 0) {
    throw new Error(
      `tokscale 执行失败(${result.code}): ${args.join(" ")}\n${stripAnsi(result.stderr || result.stdout)}`
    );
  }
  const cleaned = stripAnsi(result.stdout).trim();
  return parseJsonSafe(cleaned, args.join(" "));
}

async function runTokscaleText(args, rawPath) {
  const result = await runCommand("tokscale", args);
  const cleaned = stripAnsi(result.stdout || result.stderr);
  await fsp.writeFile(rawPath, cleaned, "utf8");
  if (result.code !== 0) {
    throw new Error(
      `tokscale 执行失败(${result.code}): ${args.join(" ")}\n${stripAnsi(result.stderr || result.stdout)}`
    );
  }
  return cleaned;
}

function aggregateSourcesFromContributions(contributions) {
  const sourceMap = new Map();
  for (const day of contributions ?? []) {
    for (const entry of day.sources ?? []) {
      const key = String(entry.source || "unknown");
      if (!sourceMap.has(key)) {
        sourceMap.set(key, {
          source: key,
          input: 0,
          output: 0,
          cacheRead: 0,
          cacheWrite: 0,
          reasoning: 0,
          tokens: 0,
          cost: 0,
          messages: 0,
          models: new Set(),
        });
      }
      const target = sourceMap.get(key);
      const input = toNumber(entry.tokens?.input);
      const output = toNumber(entry.tokens?.output);
      const cacheRead = toNumber(entry.tokens?.cacheRead);
      const cacheWrite = toNumber(entry.tokens?.cacheWrite);
      const reasoning = toNumber(entry.tokens?.reasoning);

      target.input += input;
      target.output += output;
      target.cacheRead += cacheRead;
      target.cacheWrite += cacheWrite;
      target.reasoning += reasoning;
      target.tokens += totalTokensFromParts(input, output, cacheRead, cacheWrite, reasoning);
      target.cost += toNumber(entry.cost);
      target.messages += toNumber(entry.messages);
      if (entry.modelId) target.models.add(String(entry.modelId));
    }
  }

  return [...sourceMap.values()]
    .map((entry) => ({
      source: entry.source,
      input: entry.input,
      output: entry.output,
      cacheRead: entry.cacheRead,
      cacheWrite: entry.cacheWrite,
      reasoning: entry.reasoning,
      tokens: entry.tokens,
      cost: entry.cost,
      messages: entry.messages,
      modelCount: entry.models.size,
    }))
    .sort((a, b) => b.cost - a.cost);
}

function mapModelEntries(entries) {
  return (entries ?? []).map((item) => {
    const input = toNumber(item.input);
    const output = toNumber(item.output);
    const cacheRead = toNumber(item.cacheRead);
    const cacheWrite = toNumber(item.cacheWrite);
    const reasoning = toNumber(item.reasoning);
    return {
      source: String(item.source || "unknown"),
      model: String(item.model || "unknown"),
      provider: String(item.provider || "unknown"),
      input,
      output,
      cacheRead,
      cacheWrite,
      reasoning,
      total: totalTokensFromParts(input, output, cacheRead, cacheWrite, reasoning),
      messageCount: toNumber(item.messageCount),
      cost: toNumber(item.cost),
    };
  });
}

function mapDailyContributions(contributions) {
  return (contributions ?? []).map((item) => {
    const input = toNumber(item.tokenBreakdown?.input);
    const output = toNumber(item.tokenBreakdown?.output);
    const cacheRead = toNumber(item.tokenBreakdown?.cacheRead);
    const cacheWrite = toNumber(item.tokenBreakdown?.cacheWrite);
    const reasoning = toNumber(item.tokenBreakdown?.reasoning);
    return {
      date: String(item.date),
      input,
      output,
      cacheRead,
      cacheWrite,
      reasoning,
      total: toNumber(item.totals?.tokens),
      cost: toNumber(item.totals?.cost),
      messages: toNumber(item.totals?.messages),
      intensity: toNumber(item.intensity),
    };
  });
}

function mapMonthlyEntries(entries) {
  return (entries ?? []).map((item) => {
    const input = toNumber(item.input);
    const output = toNumber(item.output);
    const cacheRead = toNumber(item.cacheRead);
    const cacheWrite = toNumber(item.cacheWrite);
    return {
      month: String(item.month),
      input,
      output,
      cacheRead,
      cacheWrite,
      total: totalTokensFromParts(input, output, cacheRead, cacheWrite, 0),
      messageCount: toNumber(item.messageCount),
      cost: toNumber(item.cost),
      models: Array.isArray(item.models) ? item.models.map((v) => String(v)) : [],
    };
  });
}

function buildWindowInfo(body, graphData, filterInfo) {
  const graphRange = graphData?.meta?.dateRange ?? {};
  const result = {
    preset: filterInfo.preset || "all",
    since: validDate(body?.since) ? body.since : graphRange.start || null,
    until: validDate(body?.until) ? body.until : graphRange.end || null,
    year: body?.year ?? null,
    sourceFilters: filterInfo.selectedSources,
  };
  return result;
}

async function refreshData(refreshOptions) {
  const t0 = Date.now();
  const timestamp = nowStamp();
  const runRawDir = path.join(RAW_DIR, timestamp);
  await fsp.mkdir(runRawDir, { recursive: true });
  const filterInfo = buildFilterArgs(refreshOptions || {});
  const commonArgs = filterInfo.args;

  const overviewArgs = ["--json", ...commonArgs];
  const monthlyArgs = ["monthly", "--json", ...commonArgs];
  const graphPath = path.join(runRawDir, "graph.json");
  const graphArgs = ["graph", "--output", graphPath, ...commonArgs];
  const sourcesArgs = ["sources"];

  const overviewPath = path.join(runRawDir, "overview.json");
  const monthlyPath = path.join(runRawDir, "monthly.json");
  const sourcesPath = path.join(runRawDir, "sources.txt");
  const requestPath = path.join(runRawDir, "request.json");

  await fsp.writeFile(
    requestPath,
    JSON.stringify(
      {
        at: new Date().toISOString(),
        refreshOptions,
        args: {
          overviewArgs,
          monthlyArgs,
          graphArgs,
          sourcesArgs,
        },
      },
      null,
      2
    ),
    "utf8"
  );

  const overview = await runTokscaleJson(overviewArgs, overviewPath);
  const monthly = await runTokscaleJson(monthlyArgs, monthlyPath);
  await runTokscaleText(sourcesArgs, sourcesPath);
  await runTokscaleText(graphArgs, path.join(runRawDir, "graph.log.txt"));
  const graphRaw = await fsp.readFile(graphPath, "utf8");
  const graph = parseJsonSafe(graphRaw, "graph output");

  const models = mapModelEntries(overview.entries);
  const daily = mapDailyContributions(graph.contributions);
  const monthlyData = mapMonthlyEntries(monthly.entries);
  const sources = aggregateSourcesFromContributions(graph.contributions);

  const totals = {
    input: toNumber(overview.totalInput),
    output: toNumber(overview.totalOutput),
    cacheRead: toNumber(overview.totalCacheRead),
    cacheWrite: toNumber(overview.totalCacheWrite),
    tokens: totalTokensFromParts(
      overview.totalInput,
      overview.totalOutput,
      overview.totalCacheRead,
      overview.totalCacheWrite,
      0
    ),
    messages: toNumber(overview.totalMessages),
    cost: toNumber(overview.totalCost),
  };

  const summary = {
    generatedAt: new Date().toISOString(),
    window: buildWindowInfo(refreshOptions, graph, filterInfo),
    totals,
    models,
    daily,
    monthly: monthlyData,
    sources,
    stats: {
      activeDays: toNumber(graph.summary?.activeDays),
      totalDays: toNumber(graph.summary?.totalDays),
      averagePerDayCost: toNumber(graph.summary?.averagePerDay),
      maxSingleDayCost: toNumber(graph.summary?.maxCostInSingleDay),
      sourceCount: Array.isArray(graph.summary?.sources) ? graph.summary.sources.length : 0,
      modelCount: Array.isArray(graph.summary?.models) ? graph.summary.models.length : models.length,
    },
    raw: {
      folder: path.relative(ROOT_DIR, runRawDir).replace(/\\/g, "/"),
      files: {
        overview: path.relative(ROOT_DIR, overviewPath).replace(/\\/g, "/"),
        monthly: path.relative(ROOT_DIR, monthlyPath).replace(/\\/g, "/"),
        graph: path.relative(ROOT_DIR, graphPath).replace(/\\/g, "/"),
        sources: path.relative(ROOT_DIR, sourcesPath).replace(/\\/g, "/"),
      },
    },
    performance: {
      totalMs: Date.now() - t0,
      reportMs: toNumber(overview.processingTimeMs),
      monthlyMs: toNumber(monthly.processingTimeMs),
    },
  };

  await fsp.writeFile(SUMMARY_PATH, JSON.stringify(summary, null, 2), "utf8");
  return summary;
}

async function serveStatic(req, res, pathname) {
  let filePath = pathname === "/" ? "/index.html" : pathname;
  filePath = decodeURIComponent(filePath);
  const absPath = path.normalize(path.join(WEB_DIR, filePath));
  if (!absPath.startsWith(WEB_DIR)) {
    sendError(res, 403, "禁止访问该路径");
    return;
  }
  if (!fs.existsSync(absPath) || fs.statSync(absPath).isDirectory()) {
    sendError(res, 404, "静态文件不存在");
    return;
  }

  const ext = path.extname(absPath).toLowerCase();
  const mime = MIME_TYPES[ext] || "application/octet-stream";
  const buf = await fsp.readFile(absPath);
  res.writeHead(200, {
    "Content-Type": mime,
    "Cache-Control": "no-store",
    "Content-Length": buf.length,
  });
  res.end(buf);
}

async function handleApi(req, res, pathname) {
  if (pathname === "/api/summary" && req.method === "GET") {
    if (!fs.existsSync(SUMMARY_PATH)) {
      sendError(res, 404, "尚未生成数据，请先点击“刷新数据”");
      return;
    }
    const text = await fsp.readFile(SUMMARY_PATH, "utf8");
    const summary = parseJsonSafe(text, "summary.json");
    sendJson(res, 200, { ok: true, summary });
    return;
  }

  if (pathname === "/api/refresh" && req.method === "POST") {
    try {
      const bodyText = await readBody(req);
      const body = bodyText ? parseJsonSafe(bodyText, "refresh request") : {};
      const summary = await refreshData(body);
      sendJson(res, 200, { ok: true, summary });
    } catch (error) {
      const logPath = path.join(LOG_DIR, `refresh-error-${nowStamp()}.log`);
      const text = `${new Date().toISOString()}\n${error.stack || error.message || String(error)}\n`;
      await fsp.writeFile(logPath, text, "utf8");
      sendError(
        res,
        500,
        "刷新失败，请查看 logs 目录中的错误日志",
        path.relative(ROOT_DIR, logPath).replace(/\\/g, "/")
      );
    }
    return;
  }

  sendError(res, 404, "API 路由不存在");
}

function openBrowser(targetUrl) {
  const escaped = targetUrl.replace(/&/g, "^&");
  exec(`cmd /c start "" "${escaped}"`);
}

async function bootstrap() {
  await ensureDirs();

  const server = http.createServer(async (req, res) => {
    try {
      const reqUrl = new URL(req.url, `http://${req.headers.host || `${HOST}:${PORT}`}`);
      const pathname = reqUrl.pathname;
      if (pathname.startsWith("/api/")) {
        await handleApi(req, res, pathname);
      } else {
        await serveStatic(req, res, pathname);
      }
    } catch (error) {
      sendError(res, 500, "服务内部错误", error.message);
    }
  });

  server.listen(PORT, HOST, () => {
    const url = `http://${HOST}:${PORT}`;
    console.log(`[tok] 服务已启动: ${url}`);
    console.log(`[tok] 数据目录: ${DATA_DIR}`);
    console.log(`[tok] 日志目录: ${LOG_DIR}`);
    if (process.argv.includes("--open")) {
      openBrowser(url);
    }
  });
}

bootstrap().catch((error) => {
  console.error("[tok] 启动失败:", error);
  process.exit(1);
});

