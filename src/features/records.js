import Chart from "chart.js/auto";
import { STORAGE_KEYS, safeSaveStorage } from "../core/storage.js";
import {
  calcExerciseVolume,
  calcLoggedItemVolume,
  escapeHtml,
  extractRoutineDesc,
  formatSetRowsSummary,
  getBaseExerciseName,
  getLoggedItemBestMetrics,
  inferItemPart,
  isDateInPeriod
} from "../core/metrics.js";
import { showToast } from "../ui/toast.js";
import { openConfirmDeleteModal } from "../ui/modal.js";
import { bindLongPress } from "../ui/gestures.js";
import { getChartThemeColors } from "../ui/theme.js";
import { updateSlidingThumb } from "../ui/animations.js";

let strengthChartInstance = null;
let volumeChartInstance = null;

let activeRecordPage = 0; // 0: strength charts, 1: history
let activeStrengthPart = "all";
let activeStrengthPeriod = "all";
let activeGranularity = "day"; // "day" | "week" | "month"
let customStartDate = "";
let customEndDate = "";
let activeVolumeExercise = "";
let editingHistoryId = null;
let historyDraft = null;

export function initRecordsModule(ctx) {
  const { state, getAllExercises, onLogsChanged, onDataChanged } = ctx;
  const RECORD_PAGE_IDS = ["record-page-strength", "record-page-history"];

  function syncRecordsViewportHeight() {
    const vp = document.getElementById("records-swipe-viewport");
    const activeEl = document.getElementById(RECORD_PAGE_IDS[activeRecordPage]);
    if (!vp || !activeEl) return;
    const h = activeEl.offsetHeight;
    if (h > 0) vp.style.height = `${h}px`;
  }

  if (typeof ResizeObserver !== "undefined") {
    const ro = new ResizeObserver(() => syncRecordsViewportHeight());
    RECORD_PAGE_IDS.forEach((pid) => {
      const el = document.getElementById(pid);
      if (el) ro.observe(el);
    });
  }

  function renderVolumeExerciseChart(chronoLogs) {
    const canvas = document.getElementById("volumeChart");
    const sel = document.getElementById("volume-exercise-select");
    if (!canvas || !sel) return;
    const c2d = canvas.getContext("2d");
    const theme = getChartThemeColors();

    const loggedNames = [];
    const seen = new Set();
    chronoLogs.forEach((log) => {
      if (!isDateInPeriod(log.date, activeStrengthPeriod, customStartDate, customEndDate)) return;
      (log.items || []).forEach((it) => {
        const part = inferItemPart(it);
        if (activeStrengthPart !== "all" && part !== activeStrengthPart) return;
        const baseName = getBaseExerciseName(it);
        if (baseName && !seen.has(baseName)) {
          seen.add(baseName);
          loggedNames.push(baseName);
        }
      });
    });

    if (!loggedNames.length && typeof getAllExercises === "function") {
      getAllExercises().forEach((ex) => {
        if (activeStrengthPart !== "all" && ex.cat !== activeStrengthPart) return;
        const baseName = getBaseExerciseName(ex);
        if (baseName && !seen.has(baseName)) {
          seen.add(baseName);
          loggedNames.push(baseName);
        }
      });
    }

    if (!loggedNames.length) {
      sel.innerHTML = `<option value="">尚無動作項目</option>`;
      activeVolumeExercise = "";
    } else {
      if (!activeVolumeExercise || !loggedNames.includes(activeVolumeExercise)) {
        activeVolumeExercise = loggedNames[0];
      }
      sel.innerHTML = loggedNames
        .map((name) => `<option value="${escapeHtml(name)}" ${name === activeVolumeExercise ? "selected" : ""}>${escapeHtml(name)}</option>`)
        .join("");
    }

    const dateMap = new Map();
    let periodMaxWeight = null;
    let periodBest1RMKg = 0;
    let periodPeakVol = 0;

    if (activeVolumeExercise) {
      chronoLogs.forEach((log) => {
        if (!isDateInPeriod(log.date, activeStrengthPeriod, customStartDate, customEndDate)) return;
        let dayVol = 0;
        let dayMaxWeightKg = 0;
        let dayMaxWeightRaw = 0;
        let dayUnit = "kg";
        let dayBest1RMKg = 0;
        const summaries = [];
        let matched = false;

        (log.items || []).forEach((it) => {
          if (getBaseExerciseName(it) !== activeVolumeExercise) return;
          matched = true;
          dayVol += calcLoggedItemVolume(it).kgVol;
          const m = getLoggedItemBestMetrics(it);
          if (m.maxWeightKg > dayMaxWeightKg) {
            dayMaxWeightKg = m.maxWeightKg;
            dayMaxWeightRaw = m.maxWeightRaw;
            dayUnit = m.unit;
          }
          if (m.best1RMKg > dayBest1RMKg) dayBest1RMKg = m.best1RMKg;
          summaries.push(formatSetRowsSummary(it));
        });

        if (matched && dayVol > 0) {
          const prev = dateMap.get(log.date);
          const mergedVol = Math.round((prev ? prev.vol : 0) + dayVol);
          const useNewMax = !prev || dayMaxWeightKg > prev.maxWeightKg;
          const entry = {
            vol: mergedVol,
            maxWeightKg: useNewMax ? dayMaxWeightKg : prev.maxWeightKg,
            maxWeightRaw: useNewMax ? dayMaxWeightRaw : prev.maxWeightRaw,
            unit: useNewMax ? dayUnit : prev.unit,
            best1RMKg: Math.max(prev ? prev.best1RMKg : 0, dayBest1RMKg),
            summaries: prev ? [...prev.summaries, ...summaries] : summaries
          };
          dateMap.set(log.date, entry);

          if (!periodMaxWeight || entry.maxWeightKg > periodMaxWeight.kg) {
            periodMaxWeight = {
              kg: entry.maxWeightKg,
              raw: entry.maxWeightRaw,
              unit: entry.unit,
              date: log.date
            };
          }
          if (entry.best1RMKg > periodBest1RMKg) periodBest1RMKg = entry.best1RMKg;
          if (entry.vol > periodPeakVol) periodPeakVol = entry.vol;
        }
      });
    }

    const sortedDates = Array.from(dateMap.keys()).sort();
    const vLabels = sortedDates.length ? sortedDates.map((d) => d.slice(5)) : ["尚無紀錄"];
    const vDetails = sortedDates.map((d) => dateMap.get(d));
    const vData = sortedDates.length ? vDetails.map((d) => d.vol) : [0];

    const maxWEl = document.getElementById("ex-kpi-max-weight");
    const maxWDateEl = document.getElementById("ex-kpi-max-weight-date");
    const best1RMEl = document.getElementById("ex-kpi-best-1rm");
    const peakVolEl = document.getElementById("ex-kpi-peak-vol");
    if (maxWEl) {
      maxWEl.textContent = periodMaxWeight ? `${periodMaxWeight.raw} ${periodMaxWeight.unit}` : "--";
    }
    if (maxWDateEl) {
      maxWDateEl.textContent = periodMaxWeight ? periodMaxWeight.date : "尚無紀錄";
    }
    if (best1RMEl) {
      best1RMEl.textContent = periodBest1RMKg > 0 ? `${periodBest1RMKg} kg` : "--";
    }
    if (peakVolEl) {
      peakVolEl.textContent = periodPeakVol > 0 ? `${periodPeakVol.toLocaleString()} kg` : "--";
    }

    if (volumeChartInstance) volumeChartInstance.destroy();
    volumeChartInstance = new Chart(c2d, {
      type: "bar",
      data: {
        labels: vLabels,
        datasets: [
          {
            label: activeVolumeExercise ? `${activeVolumeExercise} 容量 (kg)` : "訓練容量 (kg)",
            data: vData,
            backgroundColor: theme.s1,
            borderRadius: 10,
            maxBarThickness: 30
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { labels: { color: theme.legend, font: { size: 11 } } },
          tooltip: {
            backgroundColor: theme.tooltipBg,
            titleColor: theme.ink,
            bodyColor: theme.ink,
            borderColor: theme.border,
            borderWidth: 1,
            callbacks: {
              label: (ctxTip) => `訓練容量：${Number(ctxTip.parsed.y || 0).toLocaleString()} kg`,
              afterBody: (items) => {
                const idx = items?.[0]?.dataIndex;
                const d = typeof idx === "number" ? vDetails[idx] : null;
                if (!d) return [];
                const lines = [`當日最高重量：${d.maxWeightRaw} ${d.unit}`];
                if (d.best1RMKg > 0) lines.push(`當日估算 1RM：${d.best1RMKg} kg`);
                d.summaries.slice(0, 2).forEach((s) => lines.push(`明細：${s}`));
                return lines;
              }
            }
          }
        },
        scales: {
          x: { ticks: { color: theme.tick, font: { size: 12 } }, grid: { color: theme.grid } },
          y: {
            ticks: { color: theme.tick, font: { size: 12 } },
            grid: { color: theme.grid },
            title: { display: true, text: "容量 (kg)", color: theme.tick, font: { size: 12 } }
          }
        }
      }
    });
  }

  function getBucketKey(dateStr, gran) {
    if (!dateStr) return "";
    if (gran === "month") return dateStr.slice(0, 7);
    if (gran === "week") {
      const d = new Date(dateStr + "T00:00:00");
      const day = d.getDay();
      const diff = day === 0 ? -6 : 1 - day;
      d.setDate(d.getDate() + diff);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, "0");
      const dd = String(d.getDate()).padStart(2, "0");
      return `${y}-${m}-${dd}`;
    }
    return dateStr;
  }

  function formatBucketLabel(key, gran) {
    if (gran === "month") return key.replace("-", "/");
    if (gran === "week") return `${key.slice(5).replace("-", "/")}週`;
    return key.slice(5);
  }

  function renderCharts() {
    const canvas = document.getElementById("strengthChart");
    if (!canvas) return;
    const c2d = canvas.getContext("2d");
    const theme = getChartThemeColors();

    const chronoLogs = [...state.workoutLogs].sort((a, b) => a.date.localeCompare(b.date));
    const MAIN_PARTS = ["下肢", "胸", "背", "肩"];
    const PART_COLORS = {
      下肢: theme.s1,
      胸: theme.s4,
      背: theme.s2,
      肩: theme.s3,
      手臂: theme.s1,
      核心: theme.s2
    };

    const targetParts = activeStrengthPart === "all" ? MAIN_PARTS : [activeStrengthPart];
    const bucketPartVol = new Map();

    chronoLogs.forEach((log) => {
      if (!isDateInPeriod(log.date, activeStrengthPeriod, customStartDate, customEndDate)) return;
      const bKey = getBucketKey(log.date, activeGranularity);
      if (!bKey) return;
      (log.items || []).forEach((it) => {
        const part = inferItemPart(it);
        if (!targetParts.includes(part)) return;
        const vol = calcLoggedItemVolume(it).kgVol;
        if (vol <= 0) return;
        if (!bucketPartVol.has(bKey)) bucketPartVol.set(bKey, {});
        const entry = bucketPartVol.get(bKey);
        entry[part] = (entry[part] || 0) + Math.round(vol);
      });
    });

    const sortedBuckets = Array.from(bucketPartVol.keys()).sort();
    const labels = sortedBuckets.length ? sortedBuckets.map((k) => formatBucketLabel(k, activeGranularity)) : ["尚無紀錄"];
    const datasets = targetParts.map((part) => ({
      label: `${part} 容量 (kg)`,
      data: sortedBuckets.length
        ? sortedBuckets.map((k) => {
            const v = bucketPartVol.get(k)[part];
            return v > 0 ? v : null;
          })
        : [null],
      borderColor: PART_COLORS[part] || theme.s1,
      backgroundColor: PART_COLORS[part] || theme.s1,
      borderWidth: 2,
      tension: 0.28,
      spanGaps: true,
      pointRadius: sortedBuckets.length <= 12 ? 3.5 : 0,
      pointHoverRadius: 5,
      pointHitRadius: 12
    }));

    const bucketTotals = sortedBuckets
      .map((k) => {
        const entry = bucketPartVol.get(k);
        return targetParts.reduce((sum, p) => sum + (entry[p] || 0), 0);
      })
      .filter((v) => v > 0);

    const granMeta = {
      day: { latest: "最近單日", cmp: "較前日" },
      week: { latest: "最近單週", cmp: "較上週" },
      month: { latest: "最近單月", cmp: "較上月" }
    }[activeGranularity] || { latest: "最近單日", cmp: "較前日" };

    const latestLabelEl = document.getElementById("part-kpi-latest-label");
    const latestVolEl = document.getElementById("part-kpi-latest-vol");
    const peakVolEl = document.getElementById("part-kpi-peak-vol");
    const growthEl = document.getElementById("part-kpi-growth");
    const growthSubEl = document.getElementById("part-kpi-growth-sub");

    if (latestLabelEl) latestLabelEl.textContent = granMeta.latest;
    if (latestVolEl) {
      latestVolEl.textContent = bucketTotals.length
        ? `${bucketTotals[bucketTotals.length - 1].toLocaleString()} kg`
        : "--";
    }
    if (peakVolEl) {
      peakVolEl.textContent = bucketTotals.length
        ? `${Math.max(...bucketTotals).toLocaleString()} kg`
        : "--";
    }
    if (growthSubEl) growthSubEl.textContent = granMeta.cmp;
    if (growthEl) {
      if (bucketTotals.length >= 2) {
        const prev = bucketTotals[bucketTotals.length - 2];
        const cur = bucketTotals[bucketTotals.length - 1];
        if (prev > 0) {
          const pct = ((cur - prev) / prev) * 100;
          growthEl.textContent = `${pct >= 0 ? "+" : ""}${pct.toFixed(1)}%`;
          growthEl.className = `text-lg sm:text-xl font-extrabold mt-0.5 tabular-nums ${pct >= 0 ? "text-done" : "text-warn"}`;
        } else {
          growthEl.textContent = "--";
          growthEl.className = "text-lg sm:text-xl font-extrabold text-muted mt-0.5 tabular-nums";
        }
      } else {
        growthEl.textContent = "--";
        growthEl.className = "text-lg sm:text-xl font-extrabold text-muted mt-0.5 tabular-nums";
      }
    }

    const granOrder = ["day", "week", "month"];
    const granIdx = Math.max(0, granOrder.indexOf(activeGranularity));
    updateSlidingThumb(document.getElementById("strength-granularity-pills"), granIdx, 3);
    document.querySelectorAll(".gran-btn").forEach((b) => {
      const on = b.dataset.gran === activeGranularity;
      b.className = on
        ? "gran-btn relative z-10 py-1.5 rounded-full font-bold text-accent-ink transition-colors"
        : "gran-btn relative z-10 py-1.5 rounded-full font-semibold text-muted hover:text-ink transition-colors";
    });

    if (strengthChartInstance) strengthChartInstance.destroy();
    strengthChartInstance = new Chart(c2d, {
      type: "line",
      data: { labels, datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { labels: { color: theme.legend, font: { size: 11 } } },
          tooltip: {
            backgroundColor: theme.tooltipBg,
            titleColor: theme.ink,
            bodyColor: theme.ink,
            borderColor: theme.border,
            borderWidth: 1
          }
        },
        scales: {
          x: { ticks: { color: theme.tick, font: { size: 12 } }, grid: { color: theme.grid } },
          y: {
            ticks: { color: theme.tick, font: { size: 12 } },
            grid: { color: theme.grid },
            title: { display: true, text: "總訓練容量 (kg)", color: theme.tick, font: { size: 12 } }
          }
        }
      }
    });

    renderVolumeExerciseChart(chronoLogs);
  }

  function formatHistoryTitleHtml(log) {
    if (log && typeof log === "object") {
      if (log.routineName) {
        const name = String(log.routineName).trim();
        const note =
          log.routineNote !== undefined
            ? String(log.routineNote || "").trim()
            : extractRoutineDesc(name, log.title);
        return (
          `<span class="text-accent font-bold">${escapeHtml(name)}</span>` +
          (note ? `<span class="text-muted font-normal text-xs ml-2">${escapeHtml(note)}</span>` : "")
        );
      }
      const t = String(log.title || "").trim();
      if (!t) return "";
      const match = t.match(/^([^：:·]+?)\s*[：:·]\s*(.+)$/);
      if (match) {
        return `<span class="text-accent font-bold">${escapeHtml(match[1].trim())}</span><span class="text-muted font-normal text-xs ml-2">${escapeHtml(match[2].trim())}</span>`;
      }
      if (log.dayKey) {
        const r = (state.routines || []).find((c) => c.key === log.dayKey);
        if (r && r.short && r.short.trim().toLowerCase() !== t.toLowerCase()) {
          return `<span class="text-accent font-bold">${escapeHtml(r.short.trim())}</span><span class="text-muted font-normal text-xs ml-2">${escapeHtml(t)}</span>`;
        }
      }
      return `<span class="text-accent font-bold">${escapeHtml(t)}</span>`;
    }
    const t = String(log || "").trim();
    if (!t) return "";
    const match = t.match(/^([^：:·]+?)\s*[：:·]\s*(.+)$/);
    if (match) {
      return `<span class="text-accent font-bold">${escapeHtml(match[1].trim())}</span><span class="text-muted font-normal text-xs ml-2">${escapeHtml(match[2].trim())}</span>`;
    }
    return `<span class="text-accent font-bold">${escapeHtml(t)}</span>`;
  }

  function renderHistory(query = "") {
    const container = document.getElementById("history-list");
    if (!container) return;
    const q = query.trim().toLowerCase();

    const allSortedDesc = [...state.workoutLogs].sort((a, b) => b.date.localeCompare(a.date));
    const latestLogId = allSortedDesc.length ? allSortedDesc[0].id : null;

    const filteredLogs = allSortedDesc
      .filter((log) => isDateInPeriod(log.date, activeStrengthPeriod, customStartDate, customEndDate))
      .filter((log) => {
        if (!q) return true;
        if (
          (log.date && log.date.toLowerCase().includes(q)) ||
          (log.title && log.title.toLowerCase().includes(q)) ||
          (log.routineName && log.routineName.toLowerCase().includes(q)) ||
          (log.routineNote && log.routineNote.toLowerCase().includes(q))
        ) return true;
        return (log.items || []).some(
          (i) => (i.name && i.name.toLowerCase().includes(q)) || (i.note && i.note.toLowerCase().includes(q))
        );
      });

    if (!filteredLogs.length) {
      container.innerHTML = `<div class="text-xs text-muted py-4 text-center">${
        q ? `找不到符合「${escapeHtml(query)}」的訓練紀錄。` : "所選週期內尚無訓練紀錄。"
      }</div>`;
      return;
    }

    container.innerHTML = filteredLogs
      .map((log) => {
        const sessionVol = (log.items || []).reduce((sum, it) => sum + calcLoggedItemVolume(it).kgVol, 0);
        const isLatest = log.id === latestLogId;
        const isEdit = editingHistoryId === log.id && historyDraft;

        if (!isEdit) {
          return `
            <div data-hist-id="${escapeHtml(log.id)}" class="history-log-card longpress-card ${isLatest ? "ring-1 ring-done/45 bg-elevated" : "bg-elevated/75"} rounded-2xl p-3.5 space-y-2 cursor-pointer">
              <div class="space-y-1">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div class="flex flex-wrap items-center gap-1.5 tabular-nums">
                    ${isLatest ? `<span class="px-2.5 py-0.5 rounded-full gb-pill-done font-bold text-[10px]">最新</span>` : ""}
                    <span class="text-xs font-bold text-ink">${escapeHtml(log.date)}</span>
                    <span class="px-2.5 py-0.5 rounded-full gb-pill-accent text-[10px] font-semibold">容量 ${sessionVol.toLocaleString()} kg</span>
                    ${log.durationText ? `<span class="px-2.5 py-0.5 rounded-full gb-pill-done text-[10px] font-semibold">${escapeHtml(log.durationText)}</span>` : ""}
                  </div>
                </div>
                <div class="text-sm leading-snug">${formatHistoryTitleHtml(log)}</div>
              </div>
              <ul class="text-xs text-ink space-y-1 tabular-nums">
                ${(log.items || [])
                  .map(
                    (i) =>
                      `<li>• <strong>${escapeHtml(i.name)}</strong>：<span class="text-muted">${escapeHtml(formatSetRowsSummary(i))}</span>${
                        i.note ? ` <span class="text-warn">（${escapeHtml(i.note)}）</span>` : ""
                      }</li>`
                  )
                  .join("")}
              </ul>
            </div>
          `;
        }

        return `
          <div data-hist-id="${escapeHtml(log.id)}" class="bg-elevated border-2 border-accent rounded-xl p-3.5 space-y-3 text-xs">
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div>
                <label class="block text-[10px] text-muted mb-0.5">訓練日期</label>
                <input type="date" data-hfield="date" value="${escapeHtml(historyDraft.date)}" class="hist-draft-meta w-full bg-surface border border-border-strong rounded-lg px-2.5 py-1.5 text-ink" />
              </div>
              <div class="sm:col-span-2">
                <label class="block text-[10px] text-muted mb-0.5">課表標題</label>
                <input type="text" data-hfield="title" value="${escapeHtml(historyDraft.title)}" class="hist-draft-meta w-full bg-surface border border-border-strong rounded-lg px-2.5 py-1.5 text-ink" />
              </div>
            </div>

            <div class="space-y-2">
              <div class="flex items-center justify-between">
                <span class="text-[11px] font-semibold text-muted">動作明細 (${historyDraft.items.length})</span>
                <button type="button" class="hist-add-item-btn px-2.5 py-1 rounded-lg gb-pill-accent border text-[11px] font-semibold">+ 新增動作</button>
              </div>
              ${historyDraft.items
                .map(
                  (it, iIdx) => `
                  <div class="bg-surface border border-border-subtle rounded-xl p-2.5 space-y-2">
                    <div class="flex items-center gap-2">
                      <input type="text" data-iidx="${iIdx}" data-ifield="name" value="${escapeHtml(it.name)}" placeholder="動作名稱" class="hist-draft-item flex-1 bg-elevated border border-border-strong rounded-lg px-2 py-1 text-ink font-medium" />
                      <button type="button" data-rm-iidx="${iIdx}" class="hist-rm-item-btn px-2 py-1 rounded-lg bg-elevated border border-border-subtle text-muted hover:text-danger" title="移除此動作">×</button>
                    </div>
                    <div class="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <div>
                        <label class="block text-[10px] text-muted mb-0.5">代表重量</label>
                        <div class="flex gap-1">
                          <input type="number" step="0.5" data-iidx="${iIdx}" data-ifield="weight" value="${escapeHtml(it.weight)}" class="hist-draft-item w-full bg-elevated border border-border-strong rounded-lg px-2 py-1 text-ink tabular-nums" />
                          <select data-iidx="${iIdx}" data-ifield="unit" class="hist-draft-item bg-elevated border border-border-strong rounded-lg px-1.5 py-1 text-ink">
                            <option value="kg" ${(it.unit || "kg") === "kg" ? "selected" : ""}>kg</option>
                            <option value="lbs" ${it.unit === "lbs" ? "selected" : ""}>lbs</option>
                          </select>
                        </div>
                      </div>
                      <div>
                        <label class="block text-[10px] text-muted mb-0.5">次數 (逗號分隔)</label>
                        <input type="text" data-iidx="${iIdx}" data-ifield="repsRaw" value="${escapeHtml(it.repsRaw || "")}" placeholder="12,12,12" class="hist-draft-item w-full bg-elevated border border-border-strong rounded-lg px-2 py-1 text-ink tabular-nums" />
                      </div>
                      <div>
                        <label class="block text-[10px] text-muted mb-0.5">組數</label>
                        <input type="number" min="1" max="12" data-iidx="${iIdx}" data-ifield="sets" value="${escapeHtml(it.sets || 4)}" class="hist-draft-item w-full bg-elevated border border-border-strong rounded-lg px-2 py-1 text-ink tabular-nums" />
                      </div>
                      <div>
                        <label class="block text-[10px] text-muted mb-0.5">備註</label>
                        <input type="text" data-iidx="${iIdx}" data-ifield="note" value="${escapeHtml(it.note || "")}" placeholder="備註…" class="hist-draft-item w-full bg-elevated border border-border-strong rounded-lg px-2 py-1 text-ink" />
                      </div>
                    </div>
                  </div>
                `
                )
                .join("")}
            </div>

            <div class="flex items-center justify-between gap-2 pt-2 border-t border-border-subtle">
              <button type="button" data-del-log-id="${escapeHtml(log.id)}" class="history-del-log px-2.5 py-1.5 rounded-lg gb-pill-danger border text-xs font-semibold">刪除這筆</button>
              <div class="flex gap-2">
                <button type="button" class="hist-edit-cancel-btn px-3 py-1.5 rounded-lg bg-surface border border-border-strong text-muted text-xs">取消</button>
                <button type="button" data-save-log-id="${escapeHtml(log.id)}" class="hist-edit-save-btn px-4 py-1.5 rounded-lg bg-done text-done-ink text-xs font-bold">儲存修改</button>
              </div>
            </div>
          </div>
        `;
      })
      .join("");

    container.querySelectorAll(".history-log-card").forEach((card) => {
      bindLongPress(
        card,
        () => {
          const id = card.dataset.histId;
          const orig = state.workoutLogs.find((l) => l.id === id);
          if (orig) {
            editingHistoryId = id;
            historyDraft = JSON.parse(JSON.stringify(orig));
            renderHistory(document.getElementById("history-search")?.value || "");
            showToast("已進入訓練紀錄編輯模式");
          }
        },
        () => state.prefs.holdMs
      );
    });

    container.querySelectorAll(".hist-draft-meta").forEach((inp) => {
      inp.addEventListener("input", () => {
        if (historyDraft) historyDraft[inp.dataset.hfield] = inp.value;
      });
    });

    container.querySelectorAll(".hist-draft-item").forEach((inp) => {
      const evt = inp.tagName === "SELECT" ? "change" : "input";
      inp.addEventListener(evt, () => {
        if (!historyDraft) return;
        const iIdx = parseInt(inp.dataset.iidx, 10);
        const field = inp.dataset.ifield;
        if (historyDraft.items[iIdx]) {
          historyDraft.items[iIdx][field] = field === "weight" || field === "sets" ? parseFloat(inp.value) || 0 : inp.value;
          if (field === "name") historyDraft.items[iIdx].rawName = inp.value;
          if (field === "weight" || field === "repsRaw" || field === "sets") {
            delete historyDraft.items[iIdx].setRows;
          }
        }
      });
    });

    container.querySelectorAll(".hist-add-item-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (!historyDraft) return;
        historyDraft.items.push({
          libId: "custom",
          cat: "其他",
          rawName: "自訂動作",
          name: "自訂動作",
          weight: 20,
          unit: "kg",
          repsRaw: "12,12,12",
          sets: 3,
          reps: "12,12,12 × 3組",
          volumeKg: 720,
          note: ""
        });
        renderHistory(document.getElementById("history-search")?.value || "");
      });
    });

    container.querySelectorAll(".hist-rm-item-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (!historyDraft) return;
        const iIdx = parseInt(btn.dataset.rmIidx, 10);
        historyDraft.items.splice(iIdx, 1);
        renderHistory(document.getElementById("history-search")?.value || "");
      });
    });

    container.querySelectorAll(".hist-edit-cancel-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        editingHistoryId = null;
        historyDraft = null;
        renderHistory(document.getElementById("history-search")?.value || "");
      });
    });

    container.querySelectorAll(".hist-edit-save-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (!historyDraft) return;
        const id = btn.dataset.saveLogId;
        const realIdx = state.workoutLogs.findIndex((l) => l.id === id);
        if (realIdx >= 0) {
          historyDraft.items = historyDraft.items.map((it) => {
            const sets = Math.max(1, parseInt(it.sets, 10) || 1);
            const repsRaw = String(it.repsRaw || "").trim() || "10";
            const unit = it.unit || "kg";
            const weight = parseFloat(it.weight) || 0;
            const v = Array.isArray(it.setRows) && it.setRows.length
              ? calcLoggedItemVolume(it)
              : calcExerciseVolume(weight, repsRaw, sets, unit);
            return {
              ...it,
              weight,
              unit,
              sets,
              repsRaw,
              reps: `${repsRaw} × ${sets}組`,
              volumeKg: v.kgVol
            };
          });
          if (state.workoutLogs[realIdx].title !== historyDraft.title) {
            delete historyDraft.routineName;
            delete historyDraft.routineNote;
          }
          state.workoutLogs[realIdx] = JSON.parse(JSON.stringify(historyDraft));
          safeSaveStorage(STORAGE_KEYS.workoutLogs, state.workoutLogs);
        }
        editingHistoryId = null;
        historyDraft = null;
        renderHistory(document.getElementById("history-search")?.value || "");
        renderCharts();
        onLogsChanged?.();
        onDataChanged?.();
        showToast("已更新訓練紀錄");
      });
    });

    container.querySelectorAll(".history-del-log").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.delLogId;
        const target = state.workoutLogs.find((l) => l.id === id);
        openConfirmDeleteModal(
          "刪除訓練紀錄",
          `確定要刪除「${target ? `${target.date} ${target.title}` : "這筆訓練"}」嗎？`,
          () => {
            const realIdx = state.workoutLogs.findIndex((l) => l.id === id);
            if (realIdx >= 0) {
              state.workoutLogs.splice(realIdx, 1);
              safeSaveStorage(STORAGE_KEYS.workoutLogs, state.workoutLogs);
            }
            editingHistoryId = null;
            historyDraft = null;
            renderHistory(document.getElementById("history-search")?.value || "");
            renderCharts();
            onLogsChanged?.();
            onDataChanged?.();
            showToast("已刪除該筆訓練紀錄");
          }
        );
      });
    });
  }

  function setRecordPage(pageIdx) {
    activeRecordPage = Math.max(0, Math.min(1, pageIdx));
    const track = document.getElementById("records-track");
    if (track) track.style.transform = `translateX(-${activeRecordPage * 100}%)`;

    document.querySelectorAll("#rec-dots [data-rec-dot]").forEach((d, idx) => {
      d.className =
        idx === activeRecordPage
          ? "w-4 h-1.5 rounded-full bg-accent transition-[width,background-color]"
          : "w-1.5 h-1.5 rounded-full bg-border-strong transition-[width,background-color]";
    });

    updateSlidingThumb(document.getElementById("rec-seg-tabs"), activeRecordPage, 2);
    document.querySelectorAll("#rec-seg-tabs [data-rec-tab]").forEach((b, idx) => {
      const isActive = idx === activeRecordPage;
      b.setAttribute("aria-selected", isActive ? "true" : "false");
      b.className = isActive
        ? "rec-seg-btn relative z-10 min-h-[38px] px-3 py-1 rounded-full text-sm font-bold text-accent-ink transition-colors"
        : "rec-seg-btn relative z-10 min-h-[38px] px-3 py-1 rounded-full text-sm font-semibold text-muted hover:text-ink transition-colors";
    });

    if (activeRecordPage === 0) renderCharts();
    if (activeRecordPage === 1) renderHistory(document.getElementById("history-search")?.value || "");
    requestAnimationFrame(syncRecordsViewportHeight);
  }

  document.querySelectorAll("#rec-dots [data-rec-dot]").forEach((dot) => {
    dot.addEventListener("click", () => setRecordPage(parseInt(dot.dataset.recDot, 10)));
  });

  document.querySelectorAll("#rec-seg-tabs [data-rec-tab]").forEach((tabBtn) => {
    tabBtn.addEventListener("click", () => setRecordPage(parseInt(tabBtn.dataset.recTab, 10)));
  });

  // Touch swipe inside Records viewport
  (function setupRecordsSwipe() {
    const vp = document.getElementById("records-swipe-viewport");
    if (!vp) return;
    let startX = 0;
    let startY = 0;
    let isTracking = false;
    vp.addEventListener(
      "touchstart",
      (e) => {
        if (e.touches.length !== 1) return;
        startX = e.touches[0].clientX;
        startY = e.touches[0].clientY;
        isTracking = true;
      },
      { passive: true }
    );
    vp.addEventListener(
      "touchend",
      (e) => {
        if (!isTracking || !e.changedTouches.length) return;
        isTracking = false;
        const dx = e.changedTouches[0].clientX - startX;
        const dy = e.changedTouches[0].clientY - startY;
        if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.2) {
          if (dx < 0) setRecordPage(activeRecordPage + 1);
          else setRecordPage(activeRecordPage - 1);
        }
      },
      { passive: true }
    );
  })();

  document.getElementById("volume-exercise-select")?.addEventListener("change", (e) => {
    activeVolumeExercise = e.target.value;
    const chronoLogs = [...state.workoutLogs].sort((a, b) => a.date.localeCompare(b.date));
    renderVolumeExerciseChart(chronoLogs);
  });

  function refreshAllForPeriod() {
    renderCharts();
    renderHistory(document.getElementById("history-search")?.value || "");
    requestAnimationFrame(syncRecordsViewportHeight);
  }

  document.querySelectorAll(".period-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeStrengthPeriod = btn.dataset.period;
      document.querySelectorAll(".period-btn").forEach((b) => {
        const on = b.dataset.period === activeStrengthPeriod;
        b.className = on
          ? "period-btn px-3 py-1 rounded-full text-xs font-bold bg-accent text-accent-ink whitespace-nowrap shrink-0"
          : "period-btn px-3 py-1 rounded-full text-xs font-semibold bg-elevated text-muted hover:text-ink whitespace-nowrap shrink-0";
      });
      const customBox = document.getElementById("strength-custom-range");
      if (activeStrengthPeriod === "custom") {
        customBox?.classList.remove("hidden");
      } else {
        customBox?.classList.add("hidden");
        refreshAllForPeriod();
      }
    });
  });

  document.getElementById("strength-apply-custom")?.addEventListener("click", () => {
    customStartDate = document.getElementById("strength-start-date").value;
    customEndDate = document.getElementById("strength-end-date").value;
    refreshAllForPeriod();
  });

  document.querySelectorAll(".gran-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeGranularity = btn.dataset.gran || "day";
      renderCharts();
    });
  });

  document.querySelectorAll(".part-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeStrengthPart = btn.dataset.part;
      document.querySelectorAll(".part-btn").forEach((b) => {
        const on = b.dataset.part === activeStrengthPart;
        b.className = on
          ? "part-btn px-4 py-1.5 rounded-full text-sm font-bold bg-accent text-accent-ink whitespace-nowrap"
          : "part-btn px-4 py-1.5 rounded-full text-sm font-semibold bg-elevated text-muted hover:text-ink whitespace-nowrap";
      });
      renderCharts();
    });
  });

  document.getElementById("history-search")?.addEventListener("input", (e) => {
    renderHistory(e.target.value);
  });

  return {
    setRecordPage,
    getActiveRecordPage: () => activeRecordPage,
    renderCharts,
    renderHistory
  };
}
