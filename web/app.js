const SOURCE_OPTIONS = [
  "opencode",
  "claude",
  "codex",
  "gemini",
  "cursor",
  "amp",
  "droid",
  "openclaw",
];

const THEME_STORAGE_KEY = "tok-theme";
const THEME_MODES = ["system", "light", "dark"];

const CHART_THEME = {
  light: {
    colors: ["#4f7cff", "#0f766e", "#7c9cff", "#5b7fff", "#299caa", "#8296c9", "#9cb3ff"],
    text: "#1f2937",
    muted: "#6b7280",
    axis: "#7c8798",
    grid: "rgba(15, 23, 42, 0.1)",
    tooltipBg: "rgba(255, 255, 255, 0.96)",
    tooltipBorder: "rgba(15, 23, 42, 0.14)",
    tooltipShadow: "rgba(15, 23, 42, 0.12)",
    barFrom: "#6e8bff",
    barTo: "#4f7cff",
    barShadow: "rgba(79, 124, 255, 0.2)",
    line: "#0f766e",
    lineAreaFrom: "rgba(15, 118, 110, 0.2)",
    lineAreaTo: "rgba(15, 118, 110, 0.02)",
    pieBorder: "#f7f9fc",
    backgroundBar: "rgba(15, 23, 42, 0.06)",
    axisPointer: "rgba(79, 124, 255, 0.35)",
  },
  dark: {
    colors: ["#8ea9ff", "#78c2b8", "#b8c6ff", "#9db0ff", "#89d0c8", "#cad4f7", "#a9bbff"],
    text: "#e5e9f0",
    muted: "#b5becb",
    axis: "#8d98a9",
    grid: "rgba(229, 233, 240, 0.14)",
    tooltipBg: "rgba(23, 29, 38, 0.96)",
    tooltipBorder: "rgba(229, 233, 240, 0.2)",
    tooltipShadow: "rgba(0, 0, 0, 0.35)",
    barFrom: "#9db0ff",
    barTo: "#7890ff",
    barShadow: "rgba(157, 176, 255, 0.26)",
    line: "#78c2b8",
    lineAreaFrom: "rgba(120, 194, 184, 0.24)",
    lineAreaTo: "rgba(120, 194, 184, 0.03)",
    pieBorder: "#1f2631",
    backgroundBar: "rgba(229, 233, 240, 0.08)",
    axisPointer: "rgba(142, 169, 255, 0.5)",
  },
};

const state = {
  summary: null,
  modelSort: "cost",
  themeMode: "system",
  theme: "light",
  charts: {
    daily: null,
    source: null,
    model: null,
  },
};

const el = {
  statusLine: document.getElementById("statusLine"),
  themeToggle: document.getElementById("themeToggle"),
  themeLabel: document.getElementById("themeLabel"),
  refreshBtn: document.getElementById("refreshBtn"),
  exportBtn: document.getElementById("exportBtn"),
  presetSelect: document.getElementById("presetSelect"),
  sinceInput: document.getElementById("sinceInput"),
  untilInput: document.getElementById("untilInput"),
  sourceFilters: document.getElementById("sourceFilters"),
  metricTokens: document.getElementById("metricTokens"),
  metricCost: document.getElementById("metricCost"),
  metricMessages: document.getElementById("metricMessages"),
  metricGeneratedAt: document.getElementById("metricGeneratedAt"),
  modelsTableBody: document.querySelector("#modelsTable tbody"),
  codexPricingMeta: document.getElementById("codexPricingMeta"),
  codexPricingTableBody: document.querySelector("#codexPricingTable tbody"),
  dailyTableBody: document.querySelector("#dailyTable tbody"),
  dailyChart: document.getElementById("dailyChart"),
  sourceChart: document.getElementById("sourceChart"),
  modelChart: document.getElementById("modelChart"),
  modelSortButtons: document.querySelectorAll("[data-model-sort]"),
};

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => {
    if (char === "&") return "&amp;";
    if (char === "<") return "&lt;";
    if (char === ">") return "&gt;";
    if (char === '"') return "&quot;";
    return "&#39;";
  });
}

function fmtNum(value) {
  return Number(value || 0).toLocaleString("zh-CN");
}

function fmtMoney(value) {
  return `$${Number(value || 0).toLocaleString("zh-CN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function fmtTime(ts) {
  if (!ts) return "-";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return String(ts);
  return d.toLocaleString("zh-CN", { hour12: false });
}

function fmtPricePerMillion(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return "—";
  return `$${num.toLocaleString("zh-CN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 3,
  })}`;
}

function setStatus(text, type = "muted") {
  el.statusLine.textContent = text;
  el.statusLine.className = `status-line ${type}`;
}

function normalizeThemeMode(mode) {
  return THEME_MODES.includes(mode) ? mode : "system";
}

function getStoredThemeMode() {
  try {
    return normalizeThemeMode(localStorage.getItem(THEME_STORAGE_KEY) || "system");
  } catch {
    return "system";
  }
}

function getSystemTheme() {
  if (typeof window.matchMedia !== "function") return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function resolveTheme(mode) {
  return mode === "system" ? getSystemTheme() : mode;
}

function persistThemeMode(mode) {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, mode);
  } catch {
    // ignore
  }
}

function updateThemeLabel() {
  if (!el.themeLabel) return;
  if (state.themeMode === "system") {
    el.themeLabel.textContent = `主题：跟随系统（${state.theme === "dark" ? "深色" : "浅色"}）`;
  } else if (state.themeMode === "dark") {
    el.themeLabel.textContent = "主题：深色";
  } else {
    el.themeLabel.textContent = "主题：浅色";
  }
  if (el.themeToggle) {
    el.themeToggle.title = "点击切换主题模式（跟随系统 / 浅色 / 深色）";
  }
}

function rerenderChartsForTheme() {
  if (!state.summary) return;
  renderDailyChart(state.summary);
  renderSourceChart(state.summary);
  renderModelChart(state.summary);
}

function applyTheme(mode, { persist = true, rerender = true } = {}) {
  const normalized = normalizeThemeMode(mode);
  const resolved = resolveTheme(normalized);
  state.themeMode = normalized;
  state.theme = resolved;
  document.documentElement.setAttribute("data-theme-mode", normalized);
  document.documentElement.setAttribute("data-theme", resolved);
  updateThemeLabel();
  if (persist) persistThemeMode(normalized);
  if (rerender) rerenderChartsForTheme();
}

function cycleThemeMode() {
  const idx = THEME_MODES.indexOf(state.themeMode);
  const next = THEME_MODES[(idx + 1) % THEME_MODES.length];
  applyTheme(next, { persist: true, rerender: true });
}

function initTheme() {
  applyTheme(getStoredThemeMode(), { persist: false, rerender: false });
  if (typeof window.matchMedia !== "function") return;
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const onChange = () => {
    if (state.themeMode === "system") {
      applyTheme("system", { persist: false, rerender: true });
    }
  };
  if (typeof media.addEventListener === "function") {
    media.addEventListener("change", onChange);
  } else if (typeof media.addListener === "function") {
    media.addListener(onChange);
  }
}

function getChartTheme() {
  return CHART_THEME[state.theme] || CHART_THEME.light;
}

function initSourceFilters() {
  const frag = document.createDocumentFragment();
  SOURCE_OPTIONS.forEach((source) => {
    const wrap = document.createElement("label");
    wrap.className = "source-chip";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = source;
    const text = document.createElement("span");
    text.textContent = source;
    wrap.appendChild(input);
    wrap.appendChild(text);
    frag.appendChild(wrap);
  });
  el.sourceFilters.appendChild(frag);
}

function getSelectedSources() {
  const selected = [];
  el.sourceFilters.querySelectorAll("input[type=checkbox]").forEach((input) => {
    if (input.checked) selected.push(input.value);
  });
  return selected;
}

function collectRefreshPayload() {
  const payload = {
    preset: el.presetSelect.value || "all",
    sourceFilters: getSelectedSources(),
  };

  if (el.sinceInput.value) payload.since = el.sinceInput.value;
  if (el.untilInput.value) payload.until = el.untilInput.value;
  return payload;
}

async function fetchSummary() {
  const res = await fetch("/api/summary", { cache: "no-store" });
  const data = await res.json();
  if (!res.ok || !data.ok) {
    throw new Error(data.message || `读取失败: ${res.status}`);
  }
  return data.summary;
}

async function refreshData() {
  const payload = collectRefreshPayload();
  setStatus("正在刷新数据，请稍候...");
  el.refreshBtn.disabled = true;
  try {
    const res = await fetch("/api/refresh", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      throw new Error(data.message || `刷新失败: ${res.status}`);
    }
    state.summary = data.summary;
    renderAll();
    setStatus(`刷新完成，更新时间：${fmtTime(data.summary.generatedAt)}`);
  } catch (error) {
    setStatus(`刷新失败：${error.message}`, "error");
  } finally {
    el.refreshBtn.disabled = false;
  }
}

function renderMetrics(summary) {
  const totals = summary?.totals || {};
  el.metricTokens.textContent = fmtNum(totals.tokens);
  el.metricCost.textContent = fmtMoney(totals.cost);
  el.metricMessages.textContent = fmtNum(totals.messages);
  el.metricGeneratedAt.textContent = fmtTime(summary?.generatedAt);
}

function renderModelsTable(summary) {
  const rows = [...(summary?.models || [])];
  rows.sort((a, b) => {
    if (state.modelSort === "messageCount") return b.messageCount - a.messageCount;
    if (state.modelSort === "total") return b.total - a.total;
    return b.cost - a.cost;
  });
  el.modelsTableBody.innerHTML = rows
    .map(
      (row) => `
      <tr>
        <td>${row.source}</td>
        <td>${row.model}</td>
        <td>${fmtNum(row.input)}</td>
        <td>${fmtNum(row.output)}</td>
        <td>${fmtNum(row.cacheRead)}</td>
        <td>${fmtNum(row.cacheWrite)}</td>
        <td>${fmtNum(row.total)}</td>
        <td>${fmtNum(row.messageCount)}</td>
        <td>${fmtMoney(row.cost)}</td>
      </tr>
    `
    )
    .join("");
}

function renderDailyTable(summary) {
  const rows = [...(summary?.daily || [])];
  rows.sort((a, b) => a.date.localeCompare(b.date));
  el.dailyTableBody.innerHTML = rows
    .map(
      (row) => `
      <tr>
        <td>${row.date}</td>
        <td>${fmtNum(row.input)}</td>
        <td>${fmtNum(row.output)}</td>
        <td>${fmtNum(row.cacheRead)}</td>
        <td>${fmtNum(row.cacheWrite)}</td>
        <td>${fmtNum(row.total)}</td>
        <td>${fmtNum(row.messages)}</td>
        <td>${fmtMoney(row.cost)}</td>
      </tr>
    `
    )
    .join("");
}

function getCodexUsageSet(summary) {
  const used = new Set();
  for (const row of summary?.models || []) {
    used.add(String(row?.model || "").trim().toLowerCase());
  }
  return used;
}

function renderCodexPricing(summary) {
  const pricing = summary?.pricingOverride?.codexApiPricing;
  const rows = Array.isArray(pricing?.models) ? pricing.models : [];
  const usedModels = getCodexUsageSet(summary);
  const usedCount = rows.filter((row) => usedModels.has(String(row?.modelId || "").toLowerCase())).length;
  const sourceLinks = (pricing?.sourceUrls || [])
    .map(
      (url, index) =>
        `<a href="${escapeHtml(url)}" target="_blank" rel="noreferrer">官方来源 ${index + 1}</a>`
    )
    .join("");

  el.codexPricingMeta.innerHTML = `
    <span class="meta-chip"><strong>核验日期</strong><span>${escapeHtml(pricing?.verifiedAt || "-")}</span></span>
    <span class="meta-chip"><strong>模型数</strong><span>${fmtNum(rows.length)}</span></span>
    <span class="meta-chip"><strong>最近使用</strong><span>${fmtNum(usedCount)}</span></span>
    <span class="meta-chip meta-chip-wide"><strong>说明</strong><span>${escapeHtml(
      pricing?.note || "当前没有 Codex API 价格快照。"
    )}</span></span>
    <span class="meta-links">${sourceLinks}</span>
  `;

  el.codexPricingTableBody.innerHTML = rows
    .map((row) => {
      const standard = row?.tiers?.standard || {};
      const priority = row?.tiers?.priority || {};
      const usedBadge = usedModels.has(String(row?.modelId || "").toLowerCase())
        ? '<span class="model-badge is-used">最近使用</span>'
        : "";
      const statusClass =
        row?.apiStatus === "available"
          ? "is-available"
          : row?.apiStatus === "deprecated"
            ? "is-deprecated"
            : "is-unavailable";

      return `
        <tr>
          <td>
            <div class="model-cell">
              <div class="model-title-line">
                <strong>${escapeHtml(row?.label || row?.modelId || "-")}</strong>
                ${usedBadge}
              </div>
              <span class="model-id">${escapeHtml(row?.modelId || "-")}</span>
            </div>
          </td>
          <td><span class="status-pill ${statusClass}">${escapeHtml(row?.apiStatusLabel || "-")}</span></td>
          <td>${fmtPricePerMillion(standard.input)}</td>
          <td>${fmtPricePerMillion(standard.cachedInput)}</td>
          <td>${fmtPricePerMillion(standard.output)}</td>
          <td>${fmtPricePerMillion(priority.input)}</td>
          <td>${fmtPricePerMillion(priority.cachedInput)}</td>
          <td>${fmtPricePerMillion(priority.output)}</td>
          <td class="note-cell">${escapeHtml(row?.notes || "-")}</td>
        </tr>
      `;
    })
    .join("");
}

function ensureChart(id, holder) {
  if (!state.charts[id]) {
    state.charts[id] = echarts.init(holder);
  }
  return state.charts[id];
}

function updateModelSortButtons() {
  el.modelSortButtons.forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.modelSort === state.modelSort);
  });
}

function renderDailyChart(summary) {
  const daily = [...(summary?.daily || [])].sort((a, b) => a.date.localeCompare(b.date));
  const chart = ensureChart("daily", el.dailyChart);
  const t = getChartTheme();
  const tokenGradient = new echarts.graphic.LinearGradient(0, 0, 0, 1, [
    { offset: 0, color: t.barFrom },
    { offset: 1, color: t.barTo },
  ]);
  const costArea = new echarts.graphic.LinearGradient(0, 0, 0, 1, [
    { offset: 0, color: t.lineAreaFrom },
    { offset: 1, color: t.lineAreaTo },
  ]);

  chart.setOption(
    {
      backgroundColor: "transparent",
      color: t.colors,
      animationDuration: 320,
      animationDurationUpdate: 200,
      animationEasing: "cubicOut",
      tooltip: {
        trigger: "axis",
        backgroundColor: t.tooltipBg,
        borderColor: t.tooltipBorder,
        borderWidth: 1,
        textStyle: { color: t.text },
        extraCssText: `box-shadow: 0 8px 20px ${t.tooltipShadow};`,
        axisPointer: {
          type: "line",
          lineStyle: { color: t.axisPointer },
        },
      },
      legend: {
        top: 6,
        data: ["Tokens", "Cost"],
        textStyle: { color: t.muted },
      },
      grid: { left: 56, right: 64, top: 52, bottom: 48 },
      xAxis: {
        type: "category",
        data: daily.map((d) => d.date),
        axisLabel: { rotate: 28, color: t.axis },
        axisLine: { lineStyle: { color: t.grid } },
        axisTick: { show: false },
      },
      yAxis: [
        {
          type: "value",
          name: "Tokens",
          nameTextStyle: { color: t.muted },
          axisLabel: { color: t.axis },
          splitLine: { lineStyle: { color: t.grid } },
        },
        {
          type: "value",
          name: "Cost($)",
          nameTextStyle: { color: t.muted },
          axisLabel: { color: t.axis },
          splitLine: { show: false },
        },
      ],
      series: [
        {
          name: "Tokens",
          type: "bar",
          data: daily.map((d) => d.total),
          barMaxWidth: 16,
          itemStyle: {
            color: tokenGradient,
            borderRadius: [6, 6, 3, 3],
            shadowBlur: 8,
            shadowColor: t.barShadow,
          },
        },
        {
          name: "Cost",
          type: "line",
          yAxisIndex: 1,
          data: daily.map((d) => Number((d.cost || 0).toFixed(4))),
          smooth: 0.32,
          symbol: "circle",
          symbolSize: 6,
          lineStyle: { width: 2, color: t.line },
          itemStyle: { color: t.line },
          areaStyle: { color: costArea },
        },
      ],
    },
    { notMerge: true }
  );
}

function renderSourceChart(summary) {
  const rows = summary?.sources || [];
  const chart = ensureChart("source", el.sourceChart);
  const t = getChartTheme();
  chart.setOption(
    {
      backgroundColor: "transparent",
      color: t.colors,
      animationDuration: 300,
      animationDurationUpdate: 180,
      animationEasing: "cubicOut",
      tooltip: {
        trigger: "item",
        backgroundColor: t.tooltipBg,
        borderColor: t.tooltipBorder,
        borderWidth: 1,
        textStyle: { color: t.text },
        extraCssText: `box-shadow: 0 8px 20px ${t.tooltipShadow};`,
      },
      legend: {
        bottom: 0,
        textStyle: { color: t.muted },
        itemGap: 14,
      },
      series: [
        {
          name: "来源成本",
          type: "pie",
          radius: ["40%", "70%"],
          center: ["50%", "44%"],
          padAngle: 1,
          itemStyle: {
            borderColor: t.pieBorder,
            borderWidth: 2,
          },
          data: rows.map((r) => ({ name: r.source, value: Number((r.cost || 0).toFixed(6)) })),
          label: {
            color: t.text,
            formatter: ({ name, value }) =>
              `${name}: $${Number(value).toLocaleString("zh-CN", {
                maximumFractionDigits: 4,
              })}`,
          },
          labelLine: { lineStyle: { color: t.grid } },
        },
      ],
    },
    { notMerge: true }
  );
}

function renderModelChart(summary) {
  const rows = [...(summary?.models || [])];
  rows.sort((a, b) => {
    if (state.modelSort === "messageCount") return b.messageCount - a.messageCount;
    if (state.modelSort === "total") return b.total - a.total;
    return b.cost - a.cost;
  });
  const topRows = rows.slice(0, 15);
  const chart = ensureChart("model", el.modelChart);
  if (!topRows.length) {
    chart.clear();
    return;
  }
  const t = getChartTheme();
  const valKey =
    state.modelSort === "messageCount" ? "messageCount" : state.modelSort === "total" ? "total" : "cost";
  const barGradient = new echarts.graphic.LinearGradient(0, 0, 1, 0, [
    { offset: 0, color: t.barFrom },
    { offset: 1, color: t.barTo },
  ]);

  chart.setOption(
    {
      backgroundColor: "transparent",
      color: t.colors,
      animationDuration: 320,
      animationDurationUpdate: 200,
      animationEasing: "cubicOut",
      tooltip: {
        trigger: "axis",
        axisPointer: {
          type: "shadow",
          shadowStyle: { color: t.backgroundBar },
        },
        backgroundColor: t.tooltipBg,
        borderColor: t.tooltipBorder,
        borderWidth: 1,
        textStyle: { color: t.text },
        extraCssText: `box-shadow: 0 8px 20px ${t.tooltipShadow};`,
      },
      grid: { left: 286, right: 24, top: 24, bottom: 24 },
      xAxis: {
        type: "value",
        axisLabel: { color: t.axis },
        splitLine: { lineStyle: { color: t.grid } },
      },
      yAxis: {
        type: "category",
        data: topRows.map((r) => `${r.source}:${r.model}`),
        inverse: true,
        axisLabel: {
          color: t.muted,
          width: 250,
          overflow: "truncate",
        },
        axisTick: { show: false },
        axisLine: { lineStyle: { color: t.grid } },
      },
      series: [
        {
          type: "bar",
          data: topRows.map((r) => r[valKey]),
          barMaxWidth: 18,
          showBackground: true,
          backgroundStyle: { color: t.backgroundBar },
          itemStyle: {
            color: barGradient,
            borderRadius: [0, 8, 8, 0],
            shadowBlur: 8,
            shadowColor: t.barShadow,
          },
        },
      ],
    },
    { notMerge: true }
  );
}

function renderAll() {
  if (!state.summary) return;
  updateModelSortButtons();
  renderMetrics(state.summary);
  renderModelsTable(state.summary);
  renderCodexPricing(state.summary);
  renderDailyTable(state.summary);
  renderDailyChart(state.summary);
  renderSourceChart(state.summary);
  renderModelChart(state.summary);
}

function exportSummary() {
  if (!state.summary) {
    setStatus("没有可导出的数据，请先刷新。", "error");
    return;
  }
  const blob = new Blob([JSON.stringify(state.summary, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `tok-summary-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function bindEvents() {
  el.refreshBtn.addEventListener("click", refreshData);
  el.exportBtn.addEventListener("click", exportSummary);
  if (el.themeToggle) {
    el.themeToggle.addEventListener("click", cycleThemeMode);
  }

  window.addEventListener("resize", () => {
    Object.values(state.charts).forEach((chart) => chart && chart.resize());
  });

  el.modelSortButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      state.modelSort = btn.dataset.modelSort;
      updateModelSortButtons();
      if (!state.summary) return;
      renderModelsTable(state.summary);
      renderModelChart(state.summary);
    });
  });
}

async function bootstrap() {
  initTheme();
  initSourceFilters();
  bindEvents();
  updateModelSortButtons();
  try {
    const summary = await fetchSummary();
    state.summary = summary;
    renderAll();
    setStatus(`已加载最近数据：${fmtTime(summary.generatedAt)}`);
  } catch {
    setStatus("尚无数据，请点击“刷新数据”开始。");
  }
}

bootstrap();
