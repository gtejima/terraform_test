// CloudFront 経由で同一オリジンの /data/ 以下から測定データを取得する
const DATA_BASE = "data/";

const selectEl = document.getElementById("file-select");
const statusEl = document.getElementById("status");
const statsEl = document.getElementById("stats");
const tbodyEl = document.querySelector("#data-table tbody");
let chart;
let viChart;
let currentRows = [];

function setStatus(msg, isError = false) {
  statusEl.textContent = msg;
  statusEl.className = isError ? "error" : "";
}

async function fetchText(path) {
  const res = await fetch(DATA_BASE + path, { cache: "no-store" });
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.text();
}

function parseCsv(text) {
  const lines = text.trim().split(/\r?\n/);
  const header = lines.shift().split(",").map((h) => h.trim());
  const idx = {
    t: header.indexOf("timestamp"),
    v: header.indexOf("voltage_V"),
    a: header.indexOf("current_A"),
  };
  if (Object.values(idx).some((i) => i < 0)) {
    throw new Error("CSV ヘッダーは timestamp,voltage_V,current_A が必要です");
  }
  return lines.filter(Boolean).map((line) => {
    const cols = line.split(",");
    const v = parseFloat(cols[idx.v]);
    const a = parseFloat(cols[idx.a]);
    return { t: cols[idx.t], v, a, p: v * a };
  });
}

async function loadIndex() {
  setStatus("一覧を読み込み中...");
  try {
    const list = JSON.parse(await fetchText("index.json"));
    selectEl.innerHTML = "";
    list
      .sort((x, y) => x.key.localeCompare(y.key))
      .forEach((item) => {
        const name = item.key.replace(/^data\//, "");
        const opt = document.createElement("option");
        opt.value = name;
        opt.textContent = name;
        selectEl.appendChild(opt);
      });
    if (list.length === 0) {
      setStatus("データがありません。upload_data.sh でアップロードしてください。");
      return;
    }
    await loadFile(selectEl.value);
  } catch (e) {
    setStatus(`一覧の取得に失敗: ${e.message}`, true);
  }
}

async function loadFile(name) {
  setStatus(`${name} を読み込み中...`);
  try {
    const rows = parseCsv(await fetchText(encodeURIComponent(name)));
    currentRows = rows;
    renderStats(rows);
    renderChart(rows);
    renderViChart(rows);
    renderTable(rows);
    setStatus(`${name}: ${rows.length} 件`);
  } catch (e) {
    setStatus(`読み込み失敗: ${e.message}`, true);
  }
}

function renderStats(rows) {
  const avg = (k) => rows.reduce((s, r) => s + r[k], 0) / rows.length;
  const max = (k) => Math.max(...rows.map((r) => r[k]));
  const min = (k) => Math.min(...rows.map((r) => r[k]));
  const items = [
    ["平均電圧", `${avg("v").toFixed(3)} V`],
    ["電圧 範囲", `${min("v").toFixed(2)} – ${max("v").toFixed(2)} V`],
    ["平均電流", `${avg("a").toFixed(3)} A`],
    ["最大電流", `${max("a").toFixed(3)} A`],
    ["平均電力", `${avg("p").toFixed(2)} W`],
  ];
  statsEl.innerHTML = items
    .map(([l, v]) => `<div class="stat"><div class="label">${l}</div><div class="value">${v}</div></div>`)
    .join("");
}

function renderChart(rows) {
  const labels = rows.map((r) => r.t.replace(/^.*T/, ""));
  const data = {
    labels,
    datasets: [
      { label: "電圧 [V]", data: rows.map((r) => r.v), borderColor: "#1f77b4", yAxisID: "yV", pointRadius: 0 },
      { label: "電流 [A]", data: rows.map((r) => r.a), borderColor: "#ff7f0e", yAxisID: "yA", pointRadius: 0 },
    ],
  };
  if (chart) chart.destroy();
  chart = new Chart(document.getElementById("chart"), {
    type: "line",
    data,
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      scales: {
        yV: { type: "linear", position: "left", title: { display: true, text: "電圧 [V]" } },
        yA: { type: "linear", position: "right", title: { display: true, text: "電流 [A]" }, grid: { drawOnChartArea: false } },
      },
    },
  });
}

// scripts/plot_fuel_cell_iv.py と同じ集計: step 刻みの電流値ごとに ±halfWidth 内の電圧の平均・標準偏差を求める
const IV_MAX_BINS = 2000;

function binAverage(rows, step, halfWidth) {
  const maxI = Math.max(...rows.map((r) => r.a));
  const nBins = Math.min(Math.round(maxI / step) + 1, IV_MAX_BINS);
  const bins = [];
  for (let k = 0; k < nBins; k++) {
    const center = k * step;
    const vs = rows.filter((r) => Math.abs(r.a - center) <= halfWidth + 1e-9).map((r) => r.v);
    if (vs.length === 0) continue;
    const mean = vs.reduce((s, v) => s + v, 0) / vs.length;
    const sd = vs.length > 1 ? Math.sqrt(vs.reduce((s, v) => s + (v - mean) ** 2, 0) / (vs.length - 1)) : 0;
    bins.push({ x: center, y: mean, sd, n: vs.length });
  }
  return bins;
}

const errorBarPlugin = {
  id: "errorBars",
  afterDatasetsDraw(c) {
    const { ctx, scales } = c;
    c.data.datasets.forEach((ds, i) => {
      if (!ds.errorBars || !c.isDatasetVisible(i)) return;
      ctx.save();
      ctx.strokeStyle = ds.borderColor;
      ctx.lineWidth = 1.2;
      const cap = 3;
      for (const p of ds.data) {
        const px = scales.x.getPixelForValue(p.x);
        const top = scales.y.getPixelForValue(p.y + p.sd);
        const bot = scales.y.getPixelForValue(p.y - p.sd);
        ctx.beginPath();
        ctx.moveTo(px, top);
        ctx.lineTo(px, bot);
        ctx.moveTo(px - cap, top);
        ctx.lineTo(px + cap, top);
        ctx.moveTo(px - cap, bot);
        ctx.lineTo(px + cap, bot);
        ctx.stroke();
      }
      ctx.restore();
    });
  },
};

function readIvParams() {
  const step = parseFloat(document.getElementById("iv-step").value);
  const half = parseFloat(document.getElementById("iv-half").value);
  return {
    step: Number.isFinite(step) && step > 0 ? step : 0.2,
    half: Number.isFinite(half) && half >= 0 ? half : 0.05,
  };
}

function renderViChart(rows) {
  const { step, half } = readIvParams();
  const bins = binAverage(rows, step, half);
  const decimals = Math.min((String(step).split(".")[1] || "").length, 4);
  const yValues = rows.map((r) => r.v).concat(bins.flatMap((b) => [b.y - b.sd, b.y + b.sd]));
  const yPad = (Math.max(...yValues) - Math.min(...yValues)) * 0.05 || 0.01;

  if (viChart) viChart.destroy();
  viChart = new Chart(document.getElementById("vi-chart"), {
    type: "scatter",
    data: {
      datasets: [
        {
          label: "測定値",
          data: rows.map((r) => ({ x: r.a, y: r.v })),
          pointRadius: 2.5,
          pointBackgroundColor: "#c8c8c8",
          pointBorderColor: "#c8c8c8",
          order: 2,
        },
        {
          label: `平均 ± 標準偏差 (±${half} A 幅)`,
          data: bins,
          errorBars: true,
          showLine: true,
          borderColor: "#1f77b4",
          backgroundColor: "#1f77b4",
          borderWidth: 1.5,
          pointRadius: 4,
          order: 1,
        },
      ],
    },
    plugins: [errorBarPlugin],
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        tooltip: {
          callbacks: {
            label: (ctx) => {
              const p = ctx.raw;
              return p.sd === undefined
                ? `I=${p.x.toFixed(3)} A, V=${p.y.toFixed(3)} V`
                : `I=${p.x.toFixed(decimals)} A: V=${p.y.toFixed(4)} ± ${p.sd.toFixed(4)} V (N=${p.n})`;
            },
          },
        },
      },
      scales: {
        x: {
          type: "linear",
          min: 0,
          title: { display: true, text: "電流 I [A]" },
          border: { dash: [4, 4] },
          // 目盛りを平均値のプロット点 (step 刻み) に合わせる
          afterBuildTicks: (axis) => {
            if (bins.length > 0) axis.ticks = bins.map((b) => ({ value: b.x }));
          },
          ticks: { callback: (v) => Number(v).toFixed(decimals) },
        },
        y: {
          type: "linear",
          min: Math.min(...yValues) - yPad,
          max: Math.max(...yValues) + yPad,
          title: { display: true, text: "電圧 V [V]" },
          border: { dash: [4, 4] },
        },
      },
    },
  });
  renderIvTable(bins, decimals);
}

function renderIvTable(bins, decimals) {
  const tbody = document.querySelector("#iv-table tbody");
  tbody.innerHTML = "";
  for (const b of bins) {
    const tr = document.createElement("tr");
    [b.x.toFixed(decimals), b.y.toFixed(4), b.sd.toFixed(4), String(b.n)].forEach((val) => {
      const td = document.createElement("td");
      td.textContent = val;
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  }
}

function renderTable(rows) {
  tbodyEl.innerHTML = "";
  for (const r of rows) {
    const tr = document.createElement("tr");
    [r.t, r.v.toFixed(3), r.a.toFixed(3), r.p.toFixed(3)].forEach((val) => {
      const td = document.createElement("td");
      td.textContent = val;
      tr.appendChild(td);
    });
    tbodyEl.appendChild(tr);
  }
}

selectEl.addEventListener("change", () => loadFile(selectEl.value));
document.getElementById("reload-btn").addEventListener("click", loadIndex);
for (const id of ["iv-step", "iv-half"]) {
  document.getElementById(id).addEventListener("change", () => {
    if (currentRows.length > 0) renderViChart(currentRows);
  });
}
loadIndex();
