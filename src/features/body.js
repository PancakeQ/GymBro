import Chart from "chart.js/auto";
import { STORAGE_KEYS, safeSaveStorage } from "../core/storage.js";
import { escapeHtml, getTodayISO, isDateInPeriod } from "../core/metrics.js";
import { showToast } from "../ui/toast.js";
import { openConfirmDeleteModal } from "../ui/modal.js";
import { bindLongPress } from "../ui/gestures.js";
import { getChartThemeColors } from "../ui/theme.js";

let bodyChartInstance = null;
let activeBodyMetric = "weight";
let activeBodyPeriod = "all";
let editingBodyIdx = null;
let bodyDraft = null;

export function getHealthRangesForGender(gender) {
  if (gender === "female") {
    return { genderLabel: "女性", fatMin: 18, fatMax: 28, fatHigh: 33, visceralMax: 7, visceralHigh: 12 };
  }
  return { genderLabel: "男性", fatMin: 10, fatMax: 20, fatHigh: 25, visceralMax: 9, visceralHigh: 14 };
}

function getBodyFatAdvice(fatPct, gender) {
  const r = getHealthRangesForGender(gender);
  if (isNaN(fatPct)) {
    return { text: `健康範圍 ${r.fatMin}–${r.fatMax}%`, cls: "text-[11px] text-muted mt-1 leading-snug" };
  }
  if (fatPct < r.fatMin) {
    return { text: `偏低（健康範圍 ${r.fatMin}–${r.fatMax}%）`, cls: "text-[11px] text-accent mt-1 leading-snug" };
  }
  if (fatPct <= r.fatMax) {
    return { text: `標準健康（${r.fatMin}–${r.fatMax}%）`, cls: "text-[11px] text-done mt-1 leading-snug" };
  }
  if (fatPct <= r.fatHigh) {
    return { text: `略偏高（健康 ${r.fatMin}–${r.fatMax}%），建議 Recomp`, cls: "text-[11px] text-warn mt-1 leading-snug" };
  }
  return { text: `偏高（>${r.fatHigh}%），建議熱量赤字＋規律重訓`, cls: "text-[11px] text-danger mt-1 leading-snug" };
}

export function initBodyModule(ctx) {
  const { state, onBodyWeightChanged, onDataChanged } = ctx;

  function syncBodySaveButtonState() {
    const btn = document.getElementById("body-save-btn");
    if (!btn) return;
    const dateVal = document.getElementById("body-date")?.value || getTodayISO();
    const alreadyLogged = state.bodyLogs.some((b) => b.date === dateVal);
    if (alreadyLogged) {
      btn.disabled = true;
      btn.textContent = "此日已記錄";
      btn.className = "min-h-[44px] px-5 py-2 rounded-xl bg-elevated border border-border-subtle text-muted text-xs sm:text-sm font-semibold cursor-not-allowed opacity-70";
    } else {
      btn.disabled = false;
      btn.textContent = "儲存體態";
      btn.className = "ripple-host min-h-[44px] px-5 py-2 rounded-xl bg-accent text-accent-ink text-xs sm:text-sm font-bold";
    }
  }

  function renderBodyChart() {
    const canvas = document.getElementById("bodyTrendChart");
    if (!canvas) return;
    const c2d = canvas.getContext("2d");
    const theme = getChartThemeColors();
    const sorted = [...state.bodyLogs]
      .filter((d) => isDateInPeriod(d.date, activeBodyPeriod))
      .sort((a, b) => a.date.localeCompare(b.date));

    const metricMeta = {
      weight: { label: "體重 (kg)", unit: "kg", color: theme.s1 },
      fat: { label: "體脂率 (%)", unit: "%", color: theme.s3 },
      visceral: { label: "內臟脂肪等級", unit: "等級", color: theme.s4 },
      muscle: { label: "骨骼肌 (kg)", unit: "kg", color: theme.s2 },
      waist: { label: "腰圍 (cm)", unit: "cm", color: theme.s1 }
    };
    const meta = metricMeta[activeBodyMetric] || metricMeta.weight;
    const labels = sorted.length ? sorted.map((d) => d.date.slice(5)) : ["尚無紀錄"];
    const values = sorted.length
      ? sorted.map((d) => {
          const v = parseFloat(d[activeBodyMetric]);
          return isNaN(v) ? null : v;
        })
      : [null];

    const validVals = values.filter((v) => v !== null && !isNaN(v));
    const latestVal = validVals.length ? validVals[validVals.length - 1] : null;
    const firstVal = validVals.length ? validVals[0] : null;

    const latestEl = document.getElementById("rec-body-latest");
    const deltaEl = document.getElementById("rec-body-delta");
    if (latestEl) latestEl.textContent = latestVal !== null ? `${latestVal} ${meta.unit}` : "--";
    if (deltaEl) {
      if (validVals.length >= 2) {
        const diff = (latestVal - firstVal).toFixed(1);
        const good = activeBodyMetric === "muscle" ? parseFloat(diff) >= 0 : parseFloat(diff) <= 0;
        deltaEl.textContent = `${diff > 0 ? "+" : ""}${diff} ${meta.unit}`;
        deltaEl.className = `text-lg font-extrabold mt-0.5 whitespace-nowrap tabular-nums ${good ? "text-done" : "text-warn"}`;
      } else {
        deltaEl.textContent = validVals.length === 1 ? "首筆基準" : "尚待累積";
        deltaEl.className = "text-lg font-extrabold text-muted mt-0.5 whitespace-nowrap tabular-nums";
      }
    }

    const gradient = c2d.createLinearGradient(0, 0, 0, 240);
    gradient.addColorStop(0, `${meta.color}38`);
    gradient.addColorStop(1, `${meta.color}00`);

    if (bodyChartInstance) bodyChartInstance.destroy();
    bodyChartInstance = new Chart(c2d, {
      type: "line",
      data: {
        labels,
        datasets: [
          {
            label: meta.label,
            data: values,
            borderColor: meta.color,
            backgroundColor: gradient,
            fill: true,
            borderWidth: 2.2,
            tension: 0.3,
            spanGaps: true,
            pointRadius: validVals.length <= 12 ? 3 : 0,
            pointHoverRadius: 5,
            pointHitRadius: 14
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
            borderWidth: 1
          }
        },
        scales: {
          x: { ticks: { color: theme.tick, font: { size: 11 } }, grid: { color: theme.grid } },
          y: {
            ticks: { color: theme.tick, font: { size: 11 } },
            grid: { color: theme.grid },
            title: { display: true, text: meta.unit, color: theme.tick, font: { size: 11 } }
          }
        }
      }
    });
  }

  function renderBodySection() {
    const hr = getHealthRangesForGender(state.prefs.profile.gender);
    const sorted = [...state.bodyLogs].sort((a, b) => a.date.localeCompare(b.date));
    const latest = sorted[sorted.length - 1];
    const prev = sorted.length >= 2 ? sorted[sorted.length - 2] : null;

    if (latest) {
      const w = parseFloat(latest.weight) || 0;
      const f = parseFloat(latest.fat);
      const v = parseFloat(latest.visceral);

      document.getElementById("kpi-body-weight").textContent = `${w.toFixed(1)} kg`;
      if (prev && prev.weight) {
        const diffW = (w - parseFloat(prev.weight)).toFixed(1);
        document.getElementById("kpi-body-weight-diff").textContent = `${diffW > 0 ? "+" : ""}${diffW} kg (較前次)`;
      } else {
        document.getElementById("kpi-body-weight-diff").textContent = latest.date;
      }

      const adviceEl = document.getElementById("kpi-body-fat-advice");
      if (!isNaN(f)) {
        document.getElementById("kpi-body-fat").textContent = `${f.toFixed(1)} %`;
        const fatKg = (w * (f / 100)).toFixed(1);
        const leanKg = (w - parseFloat(fatKg)).toFixed(1);
        document.getElementById("kpi-body-lean").textContent = `${leanKg} / ${fatKg} kg`;
        if (prev && !isNaN(parseFloat(prev.fat))) {
          const diffF = (f - parseFloat(prev.fat)).toFixed(1);
          document.getElementById("kpi-body-fat-diff").textContent = `${diffF > 0 ? "+" : ""}${diffF} % (較前次)`;
        } else {
          document.getElementById("kpi-body-fat-diff").textContent = "";
        }
        const adv = getBodyFatAdvice(f, state.prefs.profile.gender);
        if (adviceEl) {
          adviceEl.textContent = adv.text;
          adviceEl.className = adv.cls;
        }
      } else {
        document.getElementById("kpi-body-fat").textContent = "-- %";
        document.getElementById("kpi-body-lean").textContent = "-- / --";
        document.getElementById("kpi-body-fat-diff").textContent = "";
        const adv = getBodyFatAdvice(NaN, state.prefs.profile.gender);
        if (adviceEl) {
          adviceEl.textContent = adv.text;
          adviceEl.className = adv.cls;
        }
      }

      if (!isNaN(v)) {
        document.getElementById("kpi-body-visceral").textContent = `${v}`;
        document.getElementById("kpi-body-visceral-status").textContent =
          v <= hr.visceralMax ? `標準健康（1–${hr.visceralMax}）` : v <= hr.visceralHigh ? "偏高，建議持續減脂" : "過高，需積極控制";
      } else {
        document.getElementById("kpi-body-visceral").textContent = "--";
        document.getElementById("kpi-body-visceral-status").textContent = `建議範圍 1–${hr.visceralMax}`;
      }
    } else {
      document.getElementById("kpi-body-weight").textContent = "-- kg";
      document.getElementById("kpi-body-weight-diff").textContent = "尚無紀錄";
      document.getElementById("kpi-body-fat").textContent = "-- %";
      document.getElementById("kpi-body-lean").textContent = "-- / --";
      document.getElementById("kpi-body-fat-diff").textContent = "";
      document.getElementById("kpi-body-visceral").textContent = "--";
      const adv = getBodyFatAdvice(NaN, state.prefs.profile.gender);
      const adviceEl = document.getElementById("kpi-body-fat-advice");
      if (adviceEl) {
        adviceEl.textContent = adv.text;
        adviceEl.className = adv.cls;
      }
      document.getElementById("kpi-body-visceral-status").textContent = `建議範圍 1–${hr.visceralMax}`;
    }

    const tableEl = document.getElementById("body-log-table");
    if (!state.bodyLogs.length) {
      tableEl.innerHTML = `<div class="text-muted py-3 text-center">尚無體態紀錄，請在上方輸入今日數據。</div>`;
    } else {
      const indexed = state.bodyLogs
        .map((item, realIdx) => ({ item, realIdx }))
        .sort((a, b) => b.item.date.localeCompare(a.item.date));

      tableEl.innerHTML = indexed
        .map(({ item, realIdx }) => {
          const isEdit = editingBodyIdx === realIdx && bodyDraft;
          if (!isEdit) {
            return `
              <div data-body-idx="${realIdx}" class="body-log-card longpress-card flex flex-wrap items-center justify-between gap-2 bg-elevated border border-border-subtle rounded-xl px-3.5 py-2.5 cursor-pointer">
                <div class="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
                  <span class="font-bold text-ink">${escapeHtml(item.date)}</span>
                  <span class="text-done font-bold">${escapeHtml(item.weight)} kg</span>
                  <span class="text-accent">體脂 ${item.fat ? escapeHtml(item.fat) + "%" : "--"}</span>
                  <span class="text-warn">內臟 ${item.visceral ? escapeHtml(item.visceral) : "--"}</span>
                  <span class="text-muted">骨骼肌 ${item.muscle ? escapeHtml(item.muscle) + "kg" : "--"}</span>
                  <span class="text-muted">腰圍 ${item.waist ? escapeHtml(item.waist) + "cm" : "--"}</span>
                  ${item.note ? `<span class="text-muted italic">${escapeHtml(item.note)}</span>` : ""}
                </div>
                <span class="text-[10px] text-muted shrink-0">長按編輯</span>
              </div>
            `;
          }
          return `
            <div data-body-idx="${realIdx}" class="bg-elevated border-2 border-accent rounded-xl p-3 space-y-2.5">
              <div class="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                <div>
                  <label class="block text-[10px] text-muted mb-0.5">日期</label>
                  <input type="date" data-bfield="date" value="${escapeHtml(bodyDraft.date)}" class="body-draft-inp w-full bg-surface border border-border-strong rounded-lg px-2 py-1 text-ink" />
                </div>
                <div>
                  <label class="block text-[10px] text-muted mb-0.5">體重 (kg)</label>
                  <input type="number" step="0.1" data-bfield="weight" value="${escapeHtml(bodyDraft.weight)}" class="body-draft-inp w-full bg-surface border border-border-strong rounded-lg px-2 py-1 text-ink" />
                </div>
                <div>
                  <label class="block text-[10px] text-muted mb-0.5">體脂率 (%)</label>
                  <input type="number" step="0.1" data-bfield="fat" value="${escapeHtml(bodyDraft.fat || "")}" class="body-draft-inp w-full bg-surface border border-border-strong rounded-lg px-2 py-1 text-ink" />
                </div>
                <div>
                  <label class="block text-[10px] text-muted mb-0.5">內臟脂肪</label>
                  <input type="number" step="0.5" data-bfield="visceral" value="${escapeHtml(bodyDraft.visceral || "")}" class="body-draft-inp w-full bg-surface border border-border-strong rounded-lg px-2 py-1 text-ink" />
                </div>
                <div>
                  <label class="block text-[10px] text-muted mb-0.5">骨骼肌 (kg)</label>
                  <input type="number" step="0.1" data-bfield="muscle" value="${escapeHtml(bodyDraft.muscle || "")}" class="body-draft-inp w-full bg-surface border border-border-strong rounded-lg px-2 py-1 text-ink" />
                </div>
                <div>
                  <label class="block text-[10px] text-muted mb-0.5">腰圍 (cm)</label>
                  <input type="number" step="0.5" data-bfield="waist" value="${escapeHtml(bodyDraft.waist || "")}" class="body-draft-inp w-full bg-surface border border-border-strong rounded-lg px-2 py-1 text-ink" />
                </div>
              </div>
              <input type="text" data-bfield="note" value="${escapeHtml(bodyDraft.note || "")}" placeholder="備註…" class="body-draft-inp w-full bg-surface border border-border-strong rounded-lg px-2.5 py-1.5 text-xs text-ink" />
              <div class="flex items-center justify-between gap-2 pt-1 border-t border-border-subtle">
                <button data-body-del="${realIdx}" type="button" class="body-edit-del-btn px-2.5 py-1 rounded-lg gb-pill-danger border text-xs font-semibold">刪除這筆</button>
                <div class="flex gap-2">
                  <button type="button" class="body-edit-cancel-btn px-3 py-1 rounded-lg bg-surface border border-border-strong text-muted text-xs">取消</button>
                  <button data-body-save="${realIdx}" type="button" class="body-edit-save-btn px-3.5 py-1 rounded-lg bg-done text-done-ink text-xs font-bold">儲存修改</button>
                </div>
              </div>
            </div>
          `;
        })
        .join("");

      tableEl.querySelectorAll(".body-log-card").forEach((card) => {
        bindLongPress(
          card,
          () => {
            const idx = parseInt(card.dataset.bodyIdx, 10);
            editingBodyIdx = idx;
            bodyDraft = JSON.parse(JSON.stringify(state.bodyLogs[idx]));
            renderBodySection();
            showToast("已進入體態紀錄編輯模式");
          },
          () => state.prefs.holdMs
        );
      });

      tableEl.querySelectorAll(".body-draft-inp").forEach((inp) => {
        inp.addEventListener("input", () => {
          if (bodyDraft) bodyDraft[inp.dataset.bfield] = inp.value;
        });
      });

      tableEl.querySelectorAll(".body-edit-cancel-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          editingBodyIdx = null;
          bodyDraft = null;
          renderBodySection();
        });
      });

      tableEl.querySelectorAll(".body-edit-save-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          const idx = parseInt(btn.dataset.bodySave, 10);
          if (!bodyDraft || !bodyDraft.weight) {
            showToast("體重不可為空");
            return;
          }
          bodyDraft.weight = parseFloat(bodyDraft.weight).toFixed(1);
          state.bodyLogs[idx] = JSON.parse(JSON.stringify(bodyDraft));
          safeSaveStorage(STORAGE_KEYS.bodyLogs, state.bodyLogs);
          editingBodyIdx = null;
          bodyDraft = null;
          renderBodySection();
          onBodyWeightChanged?.();
          onDataChanged?.();
          showToast("已更新體態紀錄");
        });
      });

      tableEl.querySelectorAll(".body-edit-del-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          const idx = parseInt(btn.dataset.bodyDel, 10);
          const target = state.bodyLogs[idx];
          openConfirmDeleteModal(
            "刪除體態紀錄",
            `確定要刪除 ${target ? target.date : "這筆"} 的體態紀錄嗎？`,
            () => {
              state.bodyLogs.splice(idx, 1);
              safeSaveStorage(STORAGE_KEYS.bodyLogs, state.bodyLogs);
              editingBodyIdx = null;
              bodyDraft = null;
              renderBodySection();
              onBodyWeightChanged?.();
              onDataChanged?.();
              showToast("已刪除該筆體態紀錄");
            }
          );
        });
      });
    }

    syncBodySaveButtonState();
    renderBodyChart();
  }

  document.getElementById("body-date")?.addEventListener("change", syncBodySaveButtonState);

  document.getElementById("body-save-btn")?.addEventListener("click", () => {
    const date = document.getElementById("body-date").value || getTodayISO();
    if (state.bodyLogs.some((b) => b.date === date)) {
      syncBodySaveButtonState();
      showToast(`${date} 已有體態紀錄，請長按下方紀錄進行編輯`);
      return;
    }
    const weight = document.getElementById("body-weight").value;
    if (!weight) {
      showToast("請至少填寫今日體重");
      return;
    }
    const entry = {
      date,
      weight: parseFloat(weight).toFixed(1),
      fat: document.getElementById("body-fat").value,
      visceral: document.getElementById("body-visceral").value,
      muscle: document.getElementById("body-muscle").value,
      waist: document.getElementById("body-waist").value,
      note: document.getElementById("body-note").value.trim()
    };
    state.bodyLogs.push(entry);
    safeSaveStorage(STORAGE_KEYS.bodyLogs, state.bodyLogs);
    document.getElementById("body-note").value = "";
    renderBodySection();
    onBodyWeightChanged?.();
    onDataChanged?.();
    showToast(`已儲存 ${date} 體態紀錄`);
  });

  document.querySelectorAll(".body-metric-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeBodyMetric = btn.dataset.bodyMetric;
      document.querySelectorAll(".body-metric-btn").forEach((b) => {
        const on = b.dataset.bodyMetric === activeBodyMetric;
        b.className = on
          ? "body-metric-btn px-3 py-1.5 rounded-xl text-xs font-bold bg-accent text-accent-ink whitespace-nowrap shrink-0"
          : "body-metric-btn px-3 py-1.5 rounded-xl text-xs font-semibold bg-elevated border border-border-subtle text-muted hover:text-ink whitespace-nowrap shrink-0";
      });
      renderBodyChart();
    });
  });

  document.querySelectorAll(".body-period-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeBodyPeriod = btn.dataset.bodyPeriod;
      document.querySelectorAll(".body-period-btn").forEach((b) => {
        const on = b.dataset.bodyPeriod === activeBodyPeriod;
        b.className = on
          ? "body-period-btn px-2.5 py-1 rounded-lg text-[11px] font-bold bg-accent text-accent-ink whitespace-nowrap"
          : "body-period-btn px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-elevated border border-border-subtle text-muted hover:text-ink whitespace-nowrap";
      });
      renderBodyChart();
    });
  });

  return {
    renderBodySection,
    renderBodyChart
  };
}
