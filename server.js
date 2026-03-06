const http = require("node:http");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const { spawn, exec } = require("node:child_process");

const HOST = "127.0.0.1";
const PORT = 8788;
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

const PRICING_OVERRIDE_VERSION = "2026-03-06-openai-standard-pricing-v2";
const PRICING_OVERRIDE_EFFECTIVE_DATE = "2026-03-06";
const PRICING_OVERRIDE_VERIFIED_AT = "2026-03-06";
const PRICING_TIER = "standard";
const PRICING_SOURCE_URLS = Object.freeze([
  "https://developers.openai.com/api/docs/models",
  "https://developers.openai.com/api/docs/pricing",
  "https://openai.com/api/pricing/",
]);
const CODEX_PRICING_SOURCE_URLS = Object.freeze([
  "https://developers.openai.com/codex/pricing",
  "https://developers.openai.com/api/docs/pricing",
]);

const PRICING_MODEL_ALIASES = Object.freeze({
  "chatgpt5.3-codex": "gpt-5.3-codex",
  "chatgpt-5.3-codex": "gpt-5.3-codex",
});

// Keep the official USD / 1M token prices readable, then derive per-token costs below.
const PRICING_PER_MILLION_TABLE = Object.freeze(
  Object.fromEntries(
    Object.entries({
      "gpt-5.4": { input: 2.5, cachedInput: 0.25, output: 15 },
      "gpt-5.4-pro": { input: 30, output: 180 },
      "gpt-5.2": { input: 1.75, cachedInput: 0.175, output: 14 },
      "gpt-5.1": { input: 1.25, cachedInput: 0.125, output: 10 },
      "gpt-5": { input: 1.25, cachedInput: 0.125, output: 10 },
      "gpt-5-mini": { input: 0.25, cachedInput: 0.025, output: 2 },
      "gpt-5-nano": { input: 0.05, cachedInput: 0.005, output: 0.4 },
      "gpt-5.3-chat-latest": { input: 1.75, cachedInput: 0.175, output: 14 },
      "gpt-5.2-chat-latest": { input: 1.75, cachedInput: 0.175, output: 14 },
      "gpt-5.1-chat-latest": { input: 1.25, cachedInput: 0.125, output: 10 },
      "gpt-5-chat-latest": { input: 1.25, cachedInput: 0.125, output: 10 },
      "gpt-5.3-codex": { input: 1.75, cachedInput: 0.175, output: 14 },
      "gpt-5.2-codex": { input: 1.75, cachedInput: 0.175, output: 14 },
      "gpt-5.1-codex-max": { input: 1.25, cachedInput: 0.125, output: 10 },
      "gpt-5.1-codex": { input: 1.25, cachedInput: 0.125, output: 10 },
      "gpt-5-codex": { input: 1.25, cachedInput: 0.125, output: 10 },
      "gpt-5.2-pro": { input: 21, output: 168 },
      "gpt-5-pro": { input: 15, output: 120 },
      "gpt-4.1": { input: 2, cachedInput: 0.5, output: 8 },
      "gpt-4.1-mini": { input: 0.4, cachedInput: 0.1, output: 1.6 },
      "gpt-4.1-nano": { input: 0.1, cachedInput: 0.025, output: 0.4 },
      "gpt-4o": { input: 2.5, cachedInput: 1.25, output: 10 },
      "gpt-4o-2024-05-13": { input: 5, output: 15 },
      "gpt-4o-mini": { input: 0.15, cachedInput: 0.075, output: 0.6 },
      "gpt-realtime": { input: 4, cachedInput: 0.4, output: 16 },
      "gpt-realtime-1.5": { input: 4, cachedInput: 0.4, output: 16 },
      "gpt-realtime-mini": { input: 0.6, cachedInput: 0.06, output: 2.4 },
      "gpt-4o-realtime-preview": { input: 5, cachedInput: 2.5, output: 20 },
      "gpt-4o-mini-realtime-preview": { input: 0.6, cachedInput: 0.3, output: 2.4 },
      "gpt-audio": { input: 2.5, output: 10 },
      "gpt-audio-1.5": { input: 2.5, output: 10 },
      "gpt-audio-mini": { input: 0.6, output: 2.4 },
      "gpt-4o-audio-preview": { input: 2.5, output: 10 },
      "gpt-4o-mini-audio-preview": { input: 0.15, output: 0.6 },
      o1: { input: 15, cachedInput: 7.5, output: 60 },
      "o1-pro": { input: 150, output: 600 },
      "o3-pro": { input: 20, output: 80 },
      o3: { input: 2, cachedInput: 0.5, output: 8 },
      "o3-deep-research": { input: 10, cachedInput: 2.5, output: 40 },
      "o4-mini": { input: 1.1, cachedInput: 0.275, output: 4.4 },
      "o4-mini-deep-research": { input: 2, cachedInput: 0.5, output: 8 },
      "o3-mini": { input: 1.1, cachedInput: 0.55, output: 4.4 },
      "o1-mini": { input: 1.1, cachedInput: 0.55, output: 4.4 },
      "gpt-5.1-codex-mini": { input: 0.25, cachedInput: 0.025, output: 2 },
      "codex-mini-latest": { input: 1.5, cachedInput: 0.375, output: 6 },
      "gpt-5-search-api": { input: 1.25, cachedInput: 0.125, output: 10 },
      "gpt-4o-mini-search-preview": { input: 0.15, output: 0.6 },
      "gpt-4o-search-preview": { input: 2.5, output: 10 },
      "computer-use-preview": { input: 3, output: 12 },
      "gpt-image-1.5": { input: 5, cachedInput: 1.25, output: 10 },
      "chatgpt-image-latest": { input: 5, cachedInput: 1.25, output: 10 },
      "gpt-image-1": { input: 5, cachedInput: 1.25 },
      "gpt-image-1-mini": { input: 2, cachedInput: 0.2 },
    }).map(([modelId, pricing]) => [modelId, freezePricingPerMillion(pricing)])
  )
);

const PRICING_TABLE = Object.freeze(
  Object.fromEntries(
    Object.entries(PRICING_PER_MILLION_TABLE).map(([modelId, pricing]) => [
      modelId,
      Object.freeze({
        inputCostPerToken: toPerTokenPrice(pricing.input),
        outputCostPerToken: toPerTokenPrice(pricing.output),
        cacheReadInputTokenCost: toPerTokenPrice(pricing.cachedInput),
        cacheCreationInputTokenCost: toPerTokenPrice(pricing.cacheCreationInput),
      }),
    ])
  )
);

const PRICING_SUPPORTED_MODELS = Object.freeze(Object.keys(PRICING_TABLE).sort((a, b) => a.localeCompare(b)));
const PRICING_NOTES = Object.freeze([
  "Uses the OpenAI API Standard text-token pricing snapshot verified on 2026-03-06.",
  "Does not include Flex, Priority, Batch, tool-call, storage, container, video, or other non-token charges.",
  "Does not model the gpt-5.4 / gpt-5.4-pro long-context surcharge beyond 272K input tokens.",
  "Models without an official standard text-token price remain on fallbackCost and are listed in unmappedModels.",
]);
const CODEX_API_PRICING = Object.freeze([
  freezeCodexApiModel({
    modelId: "gpt-5.3-codex",
    label: "GPT-5.3 Codex",
    apiStatus: "available",
    apiStatusLabel: "API 可用",
    notes: "当前最强的 Codex agentic coding 模型。",
    tiers: {
      standard: { input: 1.75, cachedInput: 0.175, output: 14 },
      priority: { input: 3.5, cachedInput: 0.35, output: 28 },
    },
  }),
  freezeCodexApiModel({
    modelId: "gpt-5.2-codex",
    label: "GPT-5.2 Codex",
    apiStatus: "available",
    apiStatusLabel: "API 可用",
    notes: "上一代长时程 agentic coding 模型。",
    tiers: {
      standard: { input: 1.75, cachedInput: 0.175, output: 14 },
      priority: { input: 3.5, cachedInput: 0.35, output: 28 },
    },
  }),
  freezeCodexApiModel({
    modelId: "gpt-5.1-codex-max",
    label: "GPT-5.1 Codex Max",
    apiStatus: "available",
    apiStatusLabel: "API 可用",
    notes: "更适合长时间运行任务。",
    tiers: {
      standard: { input: 1.25, cachedInput: 0.125, output: 10 },
      priority: { input: 2.5, cachedInput: 0.25, output: 20 },
    },
  }),
  freezeCodexApiModel({
    modelId: "gpt-5.1-codex",
    label: "GPT-5.1 Codex",
    apiStatus: "available",
    apiStatusLabel: "API 可用",
    notes: "GPT-5.1 的 Codex 优化版本。",
    tiers: {
      standard: { input: 1.25, cachedInput: 0.125, output: 10 },
      priority: { input: 2.5, cachedInput: 0.25, output: 20 },
    },
  }),
  freezeCodexApiModel({
    modelId: "gpt-5-codex",
    label: "GPT-5 Codex",
    apiStatus: "available",
    apiStatusLabel: "API 可用",
    notes: "GPT-5 系列早期 Codex 版本。",
    tiers: {
      standard: { input: 1.25, cachedInput: 0.125, output: 10 },
      priority: { input: 2.5, cachedInput: 0.25, output: 20 },
    },
  }),
  freezeCodexApiModel({
    modelId: "gpt-5.1-codex-mini",
    label: "GPT-5.1 Codex Mini",
    apiStatus: "available",
    apiStatusLabel: "API 可用",
    notes: "更便宜的 Codex 小模型。",
    tiers: {
      standard: { input: 0.25, cachedInput: 0.025, output: 2 },
    },
  }),
  freezeCodexApiModel({
    modelId: "codex-mini-latest",
    label: "codex-mini-latest",
    apiStatus: "deprecated",
    apiStatusLabel: "已弃用",
    notes: "较早期的 Codex CLI 优化模型。",
    tiers: {
      standard: { input: 1.5, cachedInput: 0.375, output: 6 },
    },
  }),
  freezeCodexApiModel({
    modelId: "gpt-5.3-codex-spark",
    label: "GPT-5.3 Codex Spark",
    apiStatus: "unavailable",
    apiStatusLabel: "暂未在 API 上线",
    notes: "官方 Codex Pricing 页面注明研究预览，仅 ChatGPT Pro 提供。",
    tiers: {},
  }),
]);

function freezePricingPerMillion(pricing) {
  return Object.freeze({
    input: toNumber(pricing?.input),
    output: toNumber(pricing?.output),
    cachedInput: toNumber(pricing?.cachedInput),
    cacheCreationInput: toNumber(pricing?.cacheCreationInput),
  });
}

function freezeCodexApiModel(entry) {
  const tiers = entry?.tiers || {};
  return Object.freeze({
    modelId: String(entry?.modelId || ""),
    label: String(entry?.label || entry?.modelId || ""),
    apiStatus: String(entry?.apiStatus || "available"),
    apiStatusLabel: String(entry?.apiStatusLabel || "API 可用"),
    notes: String(entry?.notes || ""),
    tiers: Object.freeze(
      Object.fromEntries(
        Object.entries(tiers).map(([tier, pricing]) => [tier, freezePricingPerMillion(pricing)])
      )
    ),
  });
}

function toPerTokenPrice(pricePerMillionTokens) {
  return toNumber(pricePerMillionTokens) / 1_000_000;
}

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

function normalizeModelIdForPricing(modelId) {
  return String(modelId ?? "").trim().toLowerCase();
}

function resolvePricingModelId(modelId) {
  const normalized = normalizeModelIdForPricing(modelId);
  return PRICING_MODEL_ALIASES[normalized] || normalized;
}

function getPricingRule(modelId) {
  const pricingKey = resolvePricingModelId(modelId);
  return PRICING_TABLE[pricingKey] || null;
}

function calculateModelCost(modelId, input, output, cacheRead, cacheWrite, fallbackCost = 0) {
  const pricing = getPricingRule(modelId);
  if (!pricing) return toNumber(fallbackCost);
  return (
    toNumber(input) * toNumber(pricing.inputCostPerToken) +
    toNumber(output) * toNumber(pricing.outputCostPerToken) +
    toNumber(cacheRead) * toNumber(pricing.cacheReadInputTokenCost) +
    toNumber(cacheWrite) * toNumber(pricing.cacheCreationInputTokenCost)
  );
}

function computeContributionEntryCost(entry) {
  const input = toNumber(entry?.tokens?.input);
  const output = toNumber(entry?.tokens?.output);
  const cacheRead = toNumber(entry?.tokens?.cacheRead);
  const cacheWrite = toNumber(entry?.tokens?.cacheWrite);
  return calculateModelCost(entry?.modelId, input, output, cacheRead, cacheWrite, entry?.cost);
}

function computeContributionCost(contribution) {
  const sources = Array.isArray(contribution?.sources) ? contribution.sources : [];
  if (sources.length === 0) return toNumber(contribution?.totals?.cost);
  return sources.reduce((sum, entry) => sum + computeContributionEntryCost(entry), 0);
}

function monthKeyFromDate(dateText) {
  const text = String(dateText ?? "");
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text.slice(0, 7);
  if (/^\d{4}-\d{2}$/.test(text)) return text;
  return text.length >= 7 ? text.slice(0, 7) : "unknown";
}

function sortModelIds(values) {
  return [...new Set(values)].sort((a, b) => a.localeCompare(b));
}

function addUnmappedModel(target, modelId) {
  const raw = String(modelId ?? "").trim();
  if (!raw || getPricingRule(raw)) return;
  target.add(raw);
}

function collectUnmappedModelsFromTokscaleData(overview, graph) {
  const missing = new Set();
  for (const entry of overview?.entries ?? []) {
    addUnmappedModel(missing, entry?.model);
  }
  for (const day of graph?.contributions ?? []) {
    for (const entry of day?.sources ?? []) {
      addUnmappedModel(missing, entry?.modelId);
    }
  }
  return sortModelIds(missing);
}

function collectUnmappedModelsFromSummary(summary) {
  const missing = new Set();
  for (const entry of summary?.models ?? []) {
    addUnmappedModel(missing, entry?.model);
  }
  return sortModelIds(missing);
}

function buildPricingOverrideMeta(options = {}) {
  const appliedAt = options.appliedAt || new Date().toISOString();
  const unmappedModels = sortModelIds(options.unmappedModels || []);
  return {
    version: PRICING_OVERRIDE_VERSION,
    effectiveDate: PRICING_OVERRIDE_EFFECTIVE_DATE,
    verifiedAt: PRICING_OVERRIDE_VERIFIED_AT,
    appliedAt,
    tier: PRICING_TIER,
    sourceUrls: PRICING_SOURCE_URLS,
    aliases: PRICING_MODEL_ALIASES,
    supportedModels: PRICING_SUPPORTED_MODELS,
    unmappedModels,
    fallbackApplied: Boolean(options.fallbackApplied),
    notes: PRICING_NOTES,
    codexApiPricing: {
      verifiedAt: PRICING_OVERRIDE_VERIFIED_AT,
      sourceUrls: CODEX_PRICING_SOURCE_URLS,
      note: "API key 模式按 token 计费；以下展示 Codex 相关模型的官方 API 价格快照。",
      models: CODEX_API_PRICING,
    },
    pricing: PRICING_TABLE,
    pricingPerMillionTokens: PRICING_PER_MILLION_TABLE,
  };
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
      target.cost += calculateModelCost(
        entry.modelId,
        input,
        output,
        cacheRead,
        cacheWrite,
        entry.cost
      );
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
      cost: calculateModelCost(item.model, input, output, cacheRead, cacheWrite, item.cost),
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
      total: totalTokensFromParts(input, output, cacheRead, cacheWrite, reasoning),
      cost: computeContributionCost(item),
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

function mapMonthlyFromContributions(contributions, fallbackEntries) {
  const monthMap = new Map();
  for (const day of contributions ?? []) {
    const month = monthKeyFromDate(day.date);
    if (!monthMap.has(month)) {
      monthMap.set(month, {
        month,
        input: 0,
        output: 0,
        cacheRead: 0,
        cacheWrite: 0,
        messageCount: 0,
        cost: 0,
        models: new Set(),
      });
    }
    const target = monthMap.get(month);
    target.input += toNumber(day.tokenBreakdown?.input);
    target.output += toNumber(day.tokenBreakdown?.output);
    target.cacheRead += toNumber(day.tokenBreakdown?.cacheRead);
    target.cacheWrite += toNumber(day.tokenBreakdown?.cacheWrite);
    target.messageCount += toNumber(day.totals?.messages);
    target.cost += computeContributionCost(day);
    for (const sourceEntry of day.sources ?? []) {
      if (sourceEntry.modelId) target.models.add(String(sourceEntry.modelId));
    }
  }

  if (monthMap.size === 0) {
    return mapMonthlyEntries(fallbackEntries);
  }

  return [...monthMap.values()]
    .map((entry) => ({
      month: entry.month,
      input: entry.input,
      output: entry.output,
      cacheRead: entry.cacheRead,
      cacheWrite: entry.cacheWrite,
      total: totalTokensFromParts(entry.input, entry.output, entry.cacheRead, entry.cacheWrite, 0),
      messageCount: entry.messageCount,
      cost: entry.cost,
      models: [...entry.models],
    }))
    .sort((a, b) => a.month.localeCompare(b.month));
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

function sumCost(rows) {
  return (rows ?? []).reduce((sum, row) => sum + toNumber(row.cost), 0);
}

function buildSummaryFromTokscaleData({
  overview,
  monthly,
  graph,
  refreshOptions,
  filterInfo,
  generatedAt,
  rawMeta,
  performance,
  existingWindow,
}) {
  const models = mapModelEntries(overview?.entries);
  const daily = mapDailyContributions(graph?.contributions);
  const monthlyData = mapMonthlyFromContributions(graph?.contributions, monthly?.entries);
  const sources = aggregateSourcesFromContributions(graph?.contributions);
  const unmappedModels = collectUnmappedModelsFromTokscaleData(overview, graph);

  const totals = {
    input: toNumber(overview?.totalInput),
    output: toNumber(overview?.totalOutput),
    cacheRead: toNumber(overview?.totalCacheRead),
    cacheWrite: toNumber(overview?.totalCacheWrite),
    tokens: totalTokensFromParts(
      overview?.totalInput,
      overview?.totalOutput,
      overview?.totalCacheRead,
      overview?.totalCacheWrite,
      0
    ),
    messages: toNumber(overview?.totalMessages),
    cost: sumCost(models),
  };

  const averagePerDayCost = daily.length > 0 ? sumCost(daily) / daily.length : 0;
  const maxSingleDayCost = daily.length > 0 ? Math.max(...daily.map((item) => toNumber(item.cost))) : 0;

  return {
    generatedAt: generatedAt || new Date().toISOString(),
    window: existingWindow || buildWindowInfo(refreshOptions, graph, filterInfo),
    totals,
    models,
    daily,
    monthly: monthlyData,
    sources,
    stats: {
      activeDays: toNumber(graph?.summary?.activeDays),
      totalDays: toNumber(graph?.summary?.totalDays),
      averagePerDayCost,
      maxSingleDayCost,
      sourceCount: sources.length,
      modelCount: models.length,
    },
    raw: rawMeta,
    performance: {
      totalMs: toNumber(performance?.totalMs),
      reportMs: toNumber(performance?.reportMs),
      monthlyMs: toNumber(performance?.monthlyMs),
    },
    pricingOverride: buildPricingOverrideMeta({
      appliedAt: generatedAt || new Date().toISOString(),
      unmappedModels,
    }),
  };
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

  const summary = buildSummaryFromTokscaleData({
    overview,
    monthly,
    graph,
    refreshOptions,
    filterInfo,
    generatedAt: new Date().toISOString(),
    rawMeta: {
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
  });

  await fsp.writeFile(SUMMARY_PATH, JSON.stringify(summary, null, 2), "utf8");
  return summary;
}

function resolveProjectPath(relativePath) {
  if (typeof relativePath !== "string" || relativePath.length === 0) return null;
  const normalized = path.normalize(path.join(ROOT_DIR, relativePath));
  if (!normalized.startsWith(ROOT_DIR)) return null;
  return normalized;
}

function hasCurrentPricingOverride(summary) {
  return (
    summary?.pricingOverride?.version === PRICING_OVERRIDE_VERSION &&
    Array.isArray(summary?.pricingOverride?.codexApiPricing?.models)
  );
}

async function rebuildSummaryFromRawFiles(summary) {
  const rawFiles = summary?.raw?.files || {};
  const overviewPath = resolveProjectPath(rawFiles.overview);
  const monthlyPath = resolveProjectPath(rawFiles.monthly);
  const graphPath = resolveProjectPath(rawFiles.graph);
  const safeMonthlyPath = monthlyPath && fs.existsSync(monthlyPath) ? monthlyPath : null;

  if (!overviewPath || !graphPath) return null;
  if (!fs.existsSync(overviewPath) || !fs.existsSync(graphPath)) return null;

  try {
    const overviewText = await fsp.readFile(overviewPath, "utf8");
    const graphText = await fsp.readFile(graphPath, "utf8");
    const monthlyText = safeMonthlyPath
      ? await fsp.readFile(safeMonthlyPath, "utf8")
      : "{\"entries\":[]}";
    const overview = parseJsonSafe(overviewText, "raw overview");
    const monthly = parseJsonSafe(monthlyText, "raw monthly");
    const graph = parseJsonSafe(graphText, "raw graph");

    const filterInfo = {
      preset: typeof summary?.window?.preset === "string" ? summary.window.preset : "all",
      selectedSources: Array.isArray(summary?.window?.sourceFilters) ? summary.window.sourceFilters : [],
    };

    return buildSummaryFromTokscaleData({
      overview,
      monthly,
      graph,
      refreshOptions: {},
      filterInfo,
      generatedAt: String(summary?.generatedAt || new Date().toISOString()),
      rawMeta: summary?.raw || {
        folder: path.relative(ROOT_DIR, path.dirname(graphPath)).replace(/\\/g, "/"),
        files: rawFiles,
      },
      performance: summary?.performance || {},
      existingWindow: summary?.window || null,
    });
  } catch {
    return null;
  }
}

function applySummaryOverrideFallback(summary) {
  const next = summary && typeof summary === "object" ? JSON.parse(JSON.stringify(summary)) : {};
  const models = Array.isArray(next.models) ? next.models : [];

  const patchedModels = models.map((item) => {
    const input = toNumber(item.input);
    const output = toNumber(item.output);
    const cacheRead = toNumber(item.cacheRead);
    const cacheWrite = toNumber(item.cacheWrite);
    return {
      ...item,
      cost: calculateModelCost(item.model, input, output, cacheRead, cacheWrite, item.cost),
    };
  });

  const oldTotalCost = toNumber(next?.totals?.cost);
  const newTotalCost = sumCost(patchedModels);
  const scale = oldTotalCost > 0 ? newTotalCost / oldTotalCost : 1;

  next.models = patchedModels;
  next.totals = {
    ...(next.totals || {}),
    cost: newTotalCost,
  };

  if (Array.isArray(next.sources)) {
    next.sources = next.sources.map((item) => ({
      ...item,
      cost: toNumber(item.cost) * scale,
    }));
  }

  if (Array.isArray(next.daily)) {
    next.daily = next.daily.map((item) => ({
      ...item,
      cost: toNumber(item.cost) * scale,
    }));
  }

  const dailyCosts = Array.isArray(next.daily) ? next.daily.map((item) => toNumber(item.cost)) : [];
  const maxSingleDayCost = dailyCosts.length > 0 ? Math.max(...dailyCosts) : 0;
  const averagePerDayCost =
    dailyCosts.length > 0 ? dailyCosts.reduce((sum, cost) => sum + cost, 0) / dailyCosts.length : 0;

  next.stats = {
    ...(next.stats || {}),
    averagePerDayCost,
    maxSingleDayCost,
  };
  next.pricingOverride = buildPricingOverrideMeta({
    appliedAt: String(next.generatedAt || new Date().toISOString()),
    unmappedModels: collectUnmappedModelsFromSummary(next),
    fallbackApplied: true,
  });

  return next;
}

async function ensureSummaryPricingOverride(summary) {
  if (hasCurrentPricingOverride(summary)) {
    return summary;
  }

  const rebuilt = await rebuildSummaryFromRawFiles(summary);
  if (rebuilt) {
    await fsp.writeFile(SUMMARY_PATH, JSON.stringify(rebuilt, null, 2), "utf8");
    return rebuilt;
  }

  const fallback = applySummaryOverrideFallback(summary);
  await fsp.writeFile(SUMMARY_PATH, JSON.stringify(fallback, null, 2), "utf8");
  return fallback;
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
    const summary = await ensureSummaryPricingOverride(parseJsonSafe(text, "summary.json"));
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
