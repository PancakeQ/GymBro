import {
  BASE_EXERCISE_LIBRARY,
  EQUIPMENT_OPTIONS,
  formatEquipmentLabel,
  parseEquipmentState
} from "../data/exercises.js";
import { ROUTINE_PRESET_PACKS } from "../data/routines.js";
import { STORAGE_KEYS, safeLoadStorage, safeSaveStorage } from "../core/storage.js";
import {
  calcCompletedItemVolume,
  calcEpley1RM,
  detectSessionPRs,
  escapeHtml,
  formatClock,
  formatDurationShort,
  getBaseExerciseName,
  getExercisePR,
  getTodayISO,
  toKg
} from "../core/metrics.js";
import { showToast } from "../ui/toast.js";
import { bindLongPress } from "../ui/gestures.js";
import {
  WEIGHT_TIER_META,
  getRepsWheelOptions,
  getWeightStepForItem,
  getWeightTierForItem,
  getWeightWheelOptions,
  initWheelDrums,
  renderWheelPicker
} from "../ui/wheel.js";

export function initWorkoutModule(ctx) {
  const { state, onWorkoutSaved, onDataChanged, onGotoToday } = ctx;

  let todayDay = "ppl_push";
  let todayPlanItems = [];
  let expandedTodayIdx = null;
  let justExpandedIdx = null;
  let justAddedSetKey = null;
  let justCheckedSetKey = null;

  // Exercise Modal State
  let modalMode = "add";
  let modalTargetIdx = -1;
  let modalSelectedCats = new Set();
  let modalSelectedEquips = new Set();

  // Add/Edit Routine Modal State
  let comboModalMode = "preset";
  let selectedPackTab = "all";
  let selectedPresetKey = "";
  let editingComboKey = null;
  let activeExerciseSheetIdx = null;

  // Session & Rest Timers
  const workoutSession = {
    status: "idle",
    accumulatedSec: 0,
    startedAtMs: null,
    intervalId: null
  };

  const restTimer = {
    active: false,
    totalSec: 90,
    remainingSec: 0,
    endAtMs: null,
    intervalId: null
  };

  function getAllExercises() {
    return [...state.customExercises, ...BASE_EXERCISE_LIBRARY];
  }

  function getExerciseById(id) {
    return getAllExercises().find((e) => e.id === id) || BASE_EXERCISE_LIBRARY[0];
  }

  function getVisibleRoutines() {
    const vis = state.routines.filter((c) => c.visibleInToday !== false);
    return vis.length ? vis : state.routines;
  }

  function getRoutineByKey(key) {
    return state.routines.find((c) => c.key === key) || state.routines[0];
  }

  function getWeekStartISO(dateStr) {
    const d = dateStr ? new Date(dateStr + "T00:00:00") : new Date();
    const day = d.getDay();
    const diff = day === 0 ? -6 : 1 - day;
    d.setDate(d.getDate() + diff);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${dd}`;
  }

  function getWeeklyCountsMap() {
    const todayStr = document.getElementById("today-date")?.value || getTodayISO();
    const weekStart = getWeekStartISO(todayStr);
    const counts = {};
    let total = 0;
    state.workoutLogs.forEach((log) => {
      if (log.date >= weekStart && log.dayKey) {
        counts[log.dayKey] = (counts[log.dayKey] || 0) + 1;
        total += 1;
      }
    });
    return { counts, total };
  }

  function detectNextDay() {
    const { counts } = getWeeklyCountsMap();
    const visible = getVisibleRoutines();
    const uncompleted = visible.find((c) => !counts[c.key]);
    return uncompleted ? uncompleted.key : visible[0] ? visible[0].key : "";
  }

  function ensureSetRows(item) {
    if (Array.isArray(item.setRows) && item.setRows.length) return item.setRows;
    const s = Math.max(1, Math.min(12, parseInt(item.sets, 10) || 4));
    const parts = String(item.reps ?? "")
      .split(/[,，\s/]+/)
      .map((x) => x.trim())
      .filter(Boolean);
    const fallbackRep = parseInt(parts[0], 10) || 10;
    const baseW = parseFloat(item.weight) || 0;
    item.setRows = [];
    for (let i = 0; i < s; i++) {
      const repVal = parts[i] !== undefined ? parseInt(parts[i], 10) || fallbackRep : fallbackRep;
      item.setRows.push({ weight: baseW, reps: repVal, done: false });
    }
    return item.setRows;
  }

  function buildTodayItemsFromRoutine(routineKey) {
    const routine = getRoutineByKey(routineKey);
    if (!routine) return [];
    if (Array.isArray(routine.cards) && routine.cards.length) {
      return routine.cards.map((c) => ({
        libId: c.libId || "custom",
        name: c.name,
        cat: c.cat || "其他",
        equip: c.equip || "槓鈴 (Barbell)",
        customEquip: c.customEquip || "",
        weight: c.weight ?? 20,
        unit: c.unit || state.prefs.defaultUnit || "kg",
        weightTier: c.weightTier || "",
        reps: String(c.reps ?? "10"),
        sets: c.sets || 4,
        cue: c.cue || "保持動作控制與呼吸節奏",
        note: "",
        done: false
      }));
    }
    const sortedLogs = [...state.workoutLogs].sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    return (routine.ids || []).map((id) => {
      const lib = getExerciseById(id);
      let latestMatch = null;
      for (const log of sortedLogs) {
        const hit = (log.items || []).find(
          (it) =>
            (it.libId && it.libId === lib.id) ||
            (it.rawName && it.rawName.toLowerCase() === lib.name.toLowerCase()) ||
            (it.name && getBaseExerciseName(it).toLowerCase() === lib.name.toLowerCase())
        );
        if (hit) {
          latestMatch = hit;
          break;
        }
      }
      const latestW =
        latestMatch && Array.isArray(latestMatch.setRows) && latestMatch.setRows.length
          ? latestMatch.setRows[0].weight
          : latestMatch && !isNaN(parseFloat(latestMatch.weight))
          ? parseFloat(latestMatch.weight)
          : lib.weight ?? 20;
      const latestReps =
        latestMatch && Array.isArray(latestMatch.setRows) && latestMatch.setRows.length
          ? latestMatch.setRows.map((r) => r.reps).join(",")
          : latestMatch && (latestMatch.repsRaw || latestMatch.reps)
          ? String(latestMatch.repsRaw || latestMatch.reps)
          : String(lib.reps || 10);
      const latestSets =
        latestMatch && Array.isArray(latestMatch.setRows) && latestMatch.setRows.length
          ? latestMatch.setRows.length
          : (latestMatch && latestMatch.sets) || lib.sets || 4;

      return {
        libId: lib.id,
        name: lib.name,
        cat: lib.cat,
        equip: (latestMatch && latestMatch.equip) || lib.equip || "槓鈴 (Barbell)",
        customEquip: (latestMatch && latestMatch.customEquip) || "",
        weight: latestW,
        unit: (latestMatch && latestMatch.unit) || state.prefs.defaultUnit || lib.unit || "kg",
        weightTier: lib.weightTier || "",
        reps: latestReps,
        sets: latestSets,
        cue: lib.cue || "保持動作控制與呼吸節奏",
        note: "",
        done: false
      };
    });
  }

  function syncCurrentRoutineFromToday() {
    const routine = state.routines.find((c) => c.key === todayDay);
    if (!routine) return;
    routine.ids = todayPlanItems.map((it) => it.libId || "custom");
    routine.cards = todayPlanItems.map((it) => {
      const rows = ensureSetRows(it);
      return {
        libId: it.libId || "custom",
        name: it.name,
        cat: it.cat || "其他",
        equip: it.equip || "槓鈴 (Barbell)",
        customEquip: it.customEquip || "",
        weight: rows[0]?.weight ?? it.weight ?? 20,
        unit: it.unit || "kg",
        weightTier: it.weightTier || "",
        reps: rows.map((r) => r.reps).join(","),
        sets: rows.length,
        cue: it.cue || "保持動作控制與呼吸節奏"
      };
    });
    safeSaveStorage(STORAGE_KEYS.routines, state.routines);
    onDataChanged?.();
  }

  function saveTodayDraft() {
    try {
      if (!Array.isArray(todayPlanItems)) return;
      const dateEl = document.getElementById("today-date");
      const draft = {
        date: dateEl ? dateEl.value : getTodayISO(),
        dayKey: todayDay,
        items: todayPlanItems,
        expandedTodayIdx,
        session: {
          status: workoutSession.status,
          accumulatedSec: workoutSession.accumulatedSec,
          startedAtMs: workoutSession.startedAtMs
        },
        rest: {
          active: restTimer.active,
          totalSec: restTimer.totalSec,
          endAtMs: restTimer.endAtMs
        },
        savedAt: Date.now()
      };
      safeSaveStorage(STORAGE_KEYS.todayDraft, draft);
    } catch (_) {}
  }

  function clearTodayDraft() {
    try { localStorage.removeItem(STORAGE_KEYS.todayDraft); } catch (_) {}
  }

  function getLatestReferenceData(item) {
    const targetId = item.libId || "";
    const targetName = getBaseExerciseName(item).toLowerCase();
    const sorted = [...state.workoutLogs].sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    for (const log of sorted) {
      for (const it of log.items || []) {
        const idMatch = targetId && targetId !== "custom" && !targetId.startsWith("custom_") && it.libId === targetId;
        const nameMatch = targetName && getBaseExerciseName(it).toLowerCase() === targetName;
        if (idMatch || nameMatch) {
          const repsDisplay = Array.isArray(it.setRows) && it.setRows.length
            ? it.setRows.map((r) => r.reps).join(",")
            : it.repsRaw || it.reps || "-";
          const setsCount = Array.isArray(it.setRows) && it.setRows.length ? it.setRows.length : it.sets || 4;
          return {
            summary: `${it.weight} ${it.unit || "kg"} × ${repsDisplay} × ${setsCount}組`,
            note: it.note ? String(it.note).trim() : ""
          };
        }
      }
    }
    return { summary: "尚無歷史紀錄", note: "" };
  }

  function getLastSessionTotalVolume(dayKey) {
    const routine = getRoutineByKey(dayKey);
    const shortLower = routine ? routine.short.toLowerCase() : "";
    const sorted = [...state.workoutLogs].sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    const match = sorted.find((log) => {
      if (log.dayKey && log.dayKey === dayKey) return true;
      if (shortLower && log.title && log.title.toLowerCase().includes(shortLower)) return true;
      return false;
    });
    if (!match || !Array.isArray(match.items)) return null;
    const totalKg = match.items.reduce((sum, it) => sum + (it.volumeKg || 0), 0);
    return { totalKg: Math.round(totalKg), date: match.date };
  }

  function updateTodayVolumeDisplays() {
    let totalKg = 0;
    todayPlanItems.forEach((it, idx) => {
      const v = calcCompletedItemVolume(it);
      totalKg += v.kgVol;
      const el = document.getElementById(`today-card-vol-${idx}`);
      if (el) {
        if (v.kgVol > 0) {
          el.textContent =
            v.unit === "lbs"
              ? `${v.rawVol.toLocaleString()} lbs (約 ${v.kgVol.toLocaleString()} kg · ${v.doneCount}組)`
              : `${v.kgVol.toLocaleString()} kg (${v.doneCount}組 · ${v.totalReps}下)`;
        } else {
          el.textContent = "0 kg（勾選組別後計入）";
        }
      }
    });

    const totalEl = document.getElementById("today-total-volume");
    if (totalEl) totalEl.textContent = `${totalKg.toLocaleString()} kg`;

    const refEl = document.getElementById("today-last-volume-ref");
    if (refEl) {
      const lastRef = getLastSessionTotalVolume(todayDay);
      if (lastRef) {
        const diff = totalKg - lastRef.totalKg;
        const diffCls = diff >= 0 ? "text-done" : "text-warn";
        const diffText = `${diff >= 0 ? "+" : ""}${diff.toLocaleString()} kg`;
        refEl.innerHTML = `上次參考：${lastRef.totalKg.toLocaleString()} kg（${escapeHtml(lastRef.date)}） <span class="${diffCls} font-semibold">${diffText}</span>`;
      } else {
        refEl.textContent = "上次：尚無紀錄";
      }
    }
  }

  function updateTodayCounts() {
    const doneCount = todayPlanItems.filter((i) => i.done).length;
    const dEl = document.getElementById("today-done-count");
    const tEl = document.getElementById("today-total-count");
    if (dEl) dEl.textContent = String(doneCount);
    if (tEl) tEl.textContent = String(todayPlanItems.length);
    updateTodayVolumeDisplays();
  }

  function renderTodayPage() {
    const visibleRoutines = getVisibleRoutines();
    if (!visibleRoutines.some((c) => c.key === todayDay) && visibleRoutines.length) {
      todayDay = visibleRoutines[0].key;
      todayPlanItems = buildTodayItemsFromRoutine(todayDay);
    }

    const { counts, total } = getWeeklyCountsMap();
    const routine = getRoutineByKey(todayDay);

    const totalBadgeEl = document.getElementById("today-week-total-badge");
    if (totalBadgeEl) totalBadgeEl.textContent = `本週 ${total} 次`;

    const pillsEl = document.getElementById("today-week-pills");
    if (pillsEl) {
      pillsEl.innerHTML =
        state.routines
          .map((c) => {
            const cnt = counts[c.key] || 0;
            const isCurrent = todayDay === c.key;
            const cls = isCurrent
              ? "bg-accent border-accent text-accent-ink shadow-card"
              : "bg-elevated border-border-subtle text-ink hover:border-border-strong";
            const badgeCls = isCurrent
              ? "bg-black/15 text-accent-ink"
              : cnt > 0
              ? "gb-pill-done"
              : "bg-surface text-muted";
            return `
              <button type="button" data-today-day="${escapeHtml(c.key)}" class="today-pill-btn ripple-host longpress-card shrink-0 whitespace-nowrap border ${cls} rounded-xl px-3.5 py-1.5 text-xs font-bold flex items-center">
                <span>${escapeHtml(c.short)}</span>
                <span class="ml-1.5 px-1.5 py-0.5 rounded-full text-[10px] tabular-nums ${badgeCls}">${cnt}</span>
              </button>
            `;
          })
          .join("") +
        `
        <button id="today-add-combo-btn" type="button" class="ripple-host shrink-0 whitespace-nowrap border border-dashed border-accent/60 gb-pill-accent rounded-xl px-2.5 py-1.5 text-xs font-bold flex items-center justify-center" title="新增訓練課表">
          <svg class="w-4 h-4" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
        </button>
      `;

      pillsEl.querySelectorAll(".today-pill-btn").forEach((btn) => {
        let holdTriggered = false;
        let holdTimer = null;
        let sx = 0;
        let sy = 0;
        const holdMsPill = parseInt(state.prefs.holdMs, 10) || 400;
        const clearPillHold = () => {
          if (holdTimer) {
            clearTimeout(holdTimer);
            holdTimer = null;
          }
        };
        btn.addEventListener("contextmenu", (e) => e.preventDefault());
        btn.addEventListener("pointerdown", (e) => {
          holdTriggered = false;
          sx = e.clientX;
          sy = e.clientY;
          clearPillHold();
          holdTimer = setTimeout(() => {
            holdTriggered = true;
            openComboEditModal(btn.dataset.todayDay);
          }, holdMsPill);
        });
        btn.addEventListener("pointermove", (e) => {
          if (holdTimer && (Math.abs(e.clientX - sx) > 10 || Math.abs(e.clientY - sy) > 10)) clearPillHold();
        });
        btn.addEventListener("pointerup", clearPillHold);
        btn.addEventListener("pointercancel", clearPillHold);

        btn.addEventListener("click", () => {
          if (holdTriggered) {
            holdTriggered = false;
            return;
          }
          todayDay = btn.dataset.todayDay;
          todayPlanItems = buildTodayItemsFromRoutine(todayDay);
          expandedTodayIdx = null;
          justExpandedIdx = null;
          renderTodayPage();
        });
      });

      document.getElementById("today-add-combo-btn")?.addEventListener("click", openAddComboModal);
    }

    const subEl = document.getElementById("today-plan-subtitle");
    if (subEl && routine) {
      const escShort = String(routine.short || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const rawT = String(routine.title || "").trim();
      let cDesc = rawT.replace(new RegExp("^" + escShort + "(?:\\s*Day)?\\s*[：:·\\-]?\\s*", "i"), "").trim();
      subEl.innerHTML =
        `<span class="text-accent font-bold">${escapeHtml(routine.short || rawT)}</span>` +
        (cDesc ? `<span class="text-muted font-normal text-xs ml-1.5">${escapeHtml(cDesc)}</span>` : "");
    }

    const listEl = document.getElementById("today-exercises-list");
    if (!listEl) return;

    if (!todayPlanItems.length) {
      listEl.innerHTML = `<div class="bg-surface border border-dashed border-border-strong rounded-2xl p-6 text-center text-xs text-muted">此課表目前沒有動作，請點擊右上角「+」加入訓練動作。</div>`;
    } else {
      const repsWheelOpts = getRepsWheelOptions();
      listEl.innerHTML = todayPlanItems
        .map((item, idx) => {
          const rows = ensureSetRows(item);
          const isEditing = !!item.editing;
          const isExpanded = expandedTodayIdx === idx;
          const eqState = parseEquipmentState(item.equip, item.customEquip);
          const eqLabel = formatEquipmentLabel(item.equip, item.customEquip);
          const isMachineEquip = eqState.base === "機台 (Machine)";
          const doneSetsCount = rows.filter((r) => r.done).length;
          const allSetsDone = rows.length > 0 && doneSetsCount === rows.length;
          item.done = allSetsDone;

          const cardBorder = isEditing
            ? "border-accent ring-2 ring-accent/30 bg-surface"
            : allSetsDone
            ? "border-done/50 bg-surface"
            : isExpanded
            ? "border-accent/55 bg-surface"
            : "border-border-subtle bg-surface";

          const isLocked = allSetsDone && !item.unlockedForEdit;

          if (!isExpanded) {
            return `
              <div data-card-idx="${idx}" data-collapsed="true" data-locked="${isLocked ? "true" : "false"}" data-swipe-open="false" class="today-ex-card longpress-card relative rounded-2xl overflow-hidden select-none shadow-card">
                <div class="swipe-delete-bg absolute inset-[1px] rounded-2xl bg-danger opacity-0 flex items-center justify-start pl-3.5 transition-colors duration-150">
                  <button type="button" data-swipe-del-idx="${idx}" class="swipe-del-btn flex items-center gap-1.5 text-danger-ink font-semibold text-xs px-2.5 py-1.5 rounded-xl bg-black/20">
                    <svg class="w-4 h-4 shrink-0" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>
                    <span class="swipe-del-label">刪除</span>
                  </button>
                </div>
                <div class="swipe-card-front relative z-10 border ${cardBorder} rounded-2xl px-4 py-3 transition-transform duration-200 cursor-pointer touch-pan-y">
                  <div class="flex items-center justify-between gap-2">
                    <div class="flex items-center gap-2.5 flex-1 min-w-0">
                      <span data-drag-handle="${idx}" class="drag-handle px-1.5 py-1 rounded text-muted hover:text-ink cursor-grab active:cursor-grabbing select-none text-sm leading-none touch-none shrink-0" title="按住上下拖拉排序">⋮⋮</span>
                      <div class="flex flex-col items-start gap-1 min-w-0">
                        <span class="text-sm sm:text-base font-bold truncate max-w-full ${allSetsDone ? "text-done" : "text-ink"}">${escapeHtml(item.name)}</span>
                        <span class="px-2 py-0.5 rounded-md bg-elevated border border-border-subtle text-muted text-[10px] max-w-[170px] truncate">${escapeHtml(eqLabel)}</span>
                      </div>
                    </div>
                    <div class="flex items-center gap-2 shrink-0">
                      <span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold tabular-nums ${allSetsDone ? "gb-pill-done border" : "bg-elevated text-muted border border-border-subtle"}">
                        ${isLocked ? `<svg class="w-3 h-3 shrink-0" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>` : ""}
                        <span>${allSetsDone ? "已完成" : `${doneSetsCount}/${rows.length} 組`}</span>
                      </span>
                      <span class="w-6 h-6 rounded-lg bg-elevated border border-border-subtle text-muted flex items-center justify-center">
                        <svg class="w-3.5 h-3.5" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            `;
          }

          // EXPANDED VIEW
          const refData = getLatestReferenceData(item);
          const prData = getExercisePR(item, state.workoutLogs);
          const rowsHtml = rows
            .map((row, sIdx) => {
              const weightOpts = getWeightWheelOptions(row.weight, item.unit, item, state.prefs.weightRanges);
              const isNewSet = justAddedSetKey === `${idx}-${sIdx}`;
              const rowLocked = isLocked || !!row.done;
              return `
                <div data-set-row-idx="${sIdx}" data-row-locked="${rowLocked ? "true" : "false"}" class="set-row-item ${isNewSet ? "set-row-enter" : ""} grid grid-cols-12 items-center gap-1.5 px-1.5 py-1.5 rounded-xl border ${row.done ? "gb-pill-done" : "bg-elevated/70 border-border-subtle"}">
                  <div class="col-span-2 flex items-center justify-center">
                    <span class="w-7 h-7 rounded-lg border text-xs font-bold tabular-nums flex items-center justify-center ${row.done ? "gb-pill-done" : "bg-surface border-border-subtle text-muted"}">${sIdx + 1}</span>
                  </div>
                  <div class="col-span-4 flex items-center justify-center">
                    ${renderWheelPicker("weight", idx, sIdx, row.weight, weightOpts, item.unit, rowLocked)}
                  </div>
                  <div class="col-span-4 flex items-center justify-center">
                    ${renderWheelPicker("reps", idx, sIdx, row.reps, repsWheelOpts, "次", rowLocked)}
                  </div>
                  <div class="col-span-2 flex items-center justify-center">
                    <button type="button" data-idx="${idx}" data-set-idx="${sIdx}" ${isLocked ? "disabled" : ""} aria-label="${row.done ? `取消完成第 ${sIdx + 1} 組` : `完成第 ${sIdx + 1} 組`}" aria-pressed="${row.done ? "true" : "false"}" class="today-set-done-btn w-11 h-11 rounded-full border flex items-center justify-center ${justCheckedSetKey === `${idx}-${sIdx}` ? "check-just-done" : ""} ${isLocked ? "opacity-60 cursor-not-allowed" : ""} ${row.done ? "bg-done border-done text-done-ink" : "bg-elevated border-border-strong text-muted hover:border-accent hover:text-ink"}">
                      <svg class="w-5 h-5" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                    </button>
                  </div>
                </div>
              `;
            })
            .join("");

          const isJustExpanded = justExpandedIdx === idx;
          return `
            <div data-card-idx="${idx}" data-collapsed="false" data-locked="${isLocked ? "true" : "false"}" class="today-ex-card ${isJustExpanded ? "card-expand-anim card-animating-guard" : ""} border ${cardBorder} rounded-2xl p-4 space-y-3 select-none shadow-card">
              ${
                isLocked
                  ? `
                <div class="flex items-center justify-between gap-2 px-3 py-2 rounded-xl gb-pill-done border text-xs font-medium">
                  <div class="flex items-center gap-2 min-w-0">
                    <svg class="w-4 h-4 shrink-0" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                    <span class="truncate">已鎖定（長按或點右側解鎖）</span>
                  </div>
                  <button data-unlock-idx="${idx}" type="button" class="today-unlock-btn min-h-[34px] px-3 rounded-lg bg-surface border border-done/45 text-done text-xs font-bold whitespace-nowrap shrink-0">解鎖</button>
                </div>
              `
                  : ""
              }
              <div class="today-card-header space-y-2 cursor-pointer">
                <div class="flex items-center justify-between gap-2">
                  <div class="flex items-center gap-2 flex-1 min-w-0">
                    <span data-drag-handle="${idx}" class="drag-handle px-1 py-1 rounded text-muted hover:text-ink cursor-grab active:cursor-grabbing select-none text-sm leading-none touch-none shrink-0" title="排序">⋮⋮</span>
                    ${
                      isEditing
                        ? `<input type="text" value="${escapeHtml(item.name)}" data-field="name" data-idx="${idx}" class="today-input bg-elevated border border-accent rounded-lg px-2.5 py-1 text-sm font-bold text-ink flex-1 min-w-0" placeholder="動作名稱" />`
                        : `<div class="text-base font-bold leading-snug truncate ${allSetsDone ? "text-done" : "text-ink"}">${escapeHtml(item.name)}</div>`
                    }
                  </div>
                  <div class="flex items-center gap-1.5 shrink-0">
                    ${
                      allSetsDone && item.unlockedForEdit
                        ? `<button type="button" data-relock-idx="${idx}" class="today-relock-btn ripple-host min-h-[36px] px-2.5 py-1.5 rounded-xl gb-pill-done border text-xs font-semibold flex items-center gap-1"><svg class="w-3.5 h-3.5" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg><span>鎖定</span></button>`
                        : ""
                    }
                    ${
                      isEditing
                        ? `<button type="button" data-done-edit="${idx}" class="today-done-edit-btn ripple-host min-h-[36px] px-3 py-1.5 rounded-xl bg-done text-done-ink text-xs font-bold flex items-center gap-1"><svg class="w-3.5 h-3.5" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg><span>完成</span></button>`
                        : ""
                    }
                    <button data-more-idx="${idx}" type="button" ${isLocked ? "disabled" : ""} aria-label="更多動作選項" title="更多選項" class="today-more-btn w-10 h-10 rounded-xl bg-elevated border border-border-subtle text-muted hover:text-ink flex items-center justify-center ${isLocked ? "opacity-40 cursor-not-allowed" : ""}">
                      <svg class="w-5 h-5" aria-hidden="true" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>
                    </button>
                  </div>
                </div>

                ${
                  isEditing
                    ? `
                  <div class="flex flex-wrap items-center gap-2 pl-6">
                    <select data-idx="${idx}" aria-label="選擇器材" class="today-equip-select bg-elevated border border-accent rounded-lg px-2 py-1 text-xs text-ink">
                      ${EQUIPMENT_OPTIONS.map((opt) => `<option value="${escapeHtml(opt)}" ${opt === eqState.base ? "selected" : ""}>${escapeHtml(opt)}</option>`).join("")}
                    </select>
                    <input type="text" value="${escapeHtml(eqState.code)}" placeholder="機台編號（選填）" data-field="customEquip" data-idx="${idx}" class="today-input w-36 bg-elevated border border-accent rounded-lg px-2 py-1 text-ink text-xs ${isMachineEquip ? "" : "hidden"}" />
                  </div>
                `
                    : `
                  <div class="flex items-center flex-wrap gap-y-1.5 gap-x-2.5 pl-6">
                    <span class="px-2 py-0.5 rounded-md bg-elevated text-muted text-[11px] font-medium">${escapeHtml(item.cat)}</span>
                    <span class="px-2 py-0.5 rounded-md bg-elevated border border-border-subtle text-ink text-[11px]">${escapeHtml(eqLabel)}</span>
                    <button type="button" data-unit-idx="${idx}" ${isLocked ? "disabled" : ""} class="today-unit-toggle-btn inline-flex items-center gap-1 px-2 py-0.5 rounded-md gb-pill-accent border text-[11px] font-semibold ${isLocked ? "opacity-45 cursor-not-allowed" : ""}">
                      <span>${escapeHtml(item.unit || "kg")}</span>
                    </button>
                    <button type="button" data-tier-idx="${idx}" ${isLocked ? "disabled" : ""} class="today-tier-toggle-btn inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold ${(WEIGHT_TIER_META[getWeightTierForItem(item)] || WEIGHT_TIER_META.large).cls} ${isLocked ? "opacity-45 cursor-not-allowed" : ""}">
                      <span>${escapeHtml((WEIGHT_TIER_META[getWeightTierForItem(item)] || WEIGHT_TIER_META.large).short)} ±${getWeightStepForItem(item, item.unit)}</span>
                    </button>
                  </div>
                `
                }

                <div class="pl-6 space-y-0.5 tabular-nums">
                  <div class="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted">
                    <span>參考：${escapeHtml(refData.summary)}</span>
                    ${
                      prData.appearances > 0
                        ? `<span class="text-warn font-semibold">PR：${prData.maxWeightRaw} ${escapeHtml(prData.maxWeightUnit)} · 1RM ${prData.best1RMKg} kg</span>`
                        : ""
                    }
                  </div>
                  ${refData.note ? `<div class="text-[11px] text-muted">上次備註：${escapeHtml(refData.note)}</div>` : ""}
                </div>
              </div>

              <div>
                <input type="text" value="${escapeHtml(item.note)}" data-field="note" data-idx="${idx}" ${isLocked ? "disabled" : ""} placeholder="直接輸入體感備註…" aria-label="體感備註" class="today-input w-full bg-elevated border border-border-subtle focus:border-accent rounded-xl px-3 py-2 text-xs text-ink ${isLocked ? "opacity-55 cursor-not-allowed" : ""}" />
              </div>

              <div class="space-y-1.5">
                <div class="grid grid-cols-12 gap-2 px-2.5 text-[11px] text-muted font-medium text-center">
                  <div class="col-span-2">組別</div>
                  <div class="col-span-4">重量</div>
                  <div class="col-span-4">次數</div>
                  <div class="col-span-2">完成</div>
                </div>
                ${rowsHtml}
              </div>

              <div class="pt-2 border-t border-border-subtle flex flex-wrap items-center justify-between gap-2 text-xs">
                <div class="flex items-center gap-2">
                  <button type="button" data-idx="${idx}" ${isLocked ? "disabled" : ""} aria-label="減少一組" class="today-set-remove w-9 h-9 rounded-xl bg-elevated border border-border-strong text-ink flex items-center justify-center ${rows.length <= 1 || isLocked ? "opacity-40 pointer-events-none" : ""}">
                    <svg class="w-4 h-4" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><line x1="5" y1="12" x2="19" y2="12"/></svg>
                  </button>
                  <button type="button" data-idx="${idx}" ${isLocked ? "disabled" : ""} aria-label="新增一組" class="today-set-add ripple-host px-3 h-9 rounded-xl bg-elevated border border-accent/40 text-accent font-semibold flex items-center gap-1.5 ${isLocked ? "opacity-40 pointer-events-none" : ""}">
                    <svg class="w-4 h-4" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                    <span>新增一組</span>
                  </button>
                  <span class="text-[11px] text-muted tabular-nums ml-0.5">${rows.length} 組</span>
                </div>
                <div class="text-[11px] text-muted tabular-nums">
                  已完成容量：<span id="today-card-vol-${idx}" class="font-bold text-accent"></span>
                </div>
              </div>
            </div>
          `;
        })
        .join("");
    }

    if (justExpandedIdx !== null) {
      const animCard = listEl.querySelector(`.today-ex-card[data-card-idx="${justExpandedIdx}"]`);
      justExpandedIdx = null;
      if (animCard) {
        setTimeout(() => animCard.classList.remove("card-expand-anim", "card-animating-guard"), 290);
      }
    }
    justAddedSetKey = null;
    justCheckedSetKey = null;
    saveTodayDraft();
    updateTodayCounts();
    attachTodayListeners();
  }

  function attachTodayListeners() {
    initWheelDrums({
      getRow: (idx, sIdx) => {
        const item = todayPlanItems[idx];
        if (!item) return null;
        return ensureSetRows(item)[sIdx] || null;
      },
      onCommit: (idx, sIdx, type, newVal) => {
        const item = todayPlanItems[idx];
        if (!item) return;
        const rows = ensureSetRows(item);
        if (!rows[sIdx]) return;
        rows[sIdx][type] = newVal;
        item.weight = rows[0].weight;
        item.reps = rows.map((r) => r.reps).join(",");
        updateTodayVolumeDisplays();
        saveTodayDraft();
      }
    });

    document.querySelectorAll(".today-unit-toggle-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const idx = parseInt(btn.dataset.unitIdx, 10);
        const item = todayPlanItems[idx];
        if (!item || (item.done && !item.unlockedForEdit)) return;
        const rows = ensureSetRows(item);
        const oldUnit = item.unit || "kg";
        const nextUnit = oldUnit === "lbs" ? "kg" : "lbs";
        const factor = nextUnit === "lbs" ? 2.20462 : 0.453592;
        const step = getWeightStepForItem(item, nextUnit);
        rows.forEach((r) => {
          const converted = (parseFloat(r.weight) || 0) * factor;
          r.weight = Math.max(0, Math.round(converted / step) * step);
          r.weight = Math.round(r.weight * 10) / 10;
        });
        item.unit = nextUnit;
        item.weight = rows[0]?.weight ?? 0;
        syncCurrentRoutineFromToday();
        renderTodayPage();
        showToast(`已切換「${item.name}」單位為 ${nextUnit}`);
      });
    });

    document.querySelectorAll(".today-tier-toggle-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const idx = parseInt(btn.dataset.tierIdx, 10);
        const item = todayPlanItems[idx];
        if (!item || (item.done && !item.unlockedForEdit)) return;
        const order = ["small", "medium", "large"];
        const cur = getWeightTierForItem(item);
        const next = order[(order.indexOf(cur) + 1) % order.length];
        item.weightTier = next;
        syncCurrentRoutineFromToday();
        renderTodayPage();
        const meta = WEIGHT_TIER_META[next];
        showToast(`已切換為「${meta.label}」(±${getWeightStepForItem(item, item.unit)} ${item.unit})`);
      });
    });

    document.querySelectorAll(".today-unlock-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const idx = parseInt(btn.dataset.unlockIdx, 10);
        if (todayPlanItems[idx]) {
          todayPlanItems[idx].unlockedForEdit = true;
          renderTodayPage();
          showToast(`已解鎖「${todayPlanItems[idx].name}」`);
        }
      });
    });

    document.querySelectorAll(".today-relock-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const idx = parseInt(btn.dataset.relockIdx, 10);
        if (todayPlanItems[idx]) {
          todayPlanItems[idx].unlockedForEdit = false;
          todayPlanItems[idx].editing = false;
          renderTodayPage();
          showToast(`已重新鎖定「${todayPlanItems[idx].name}」`);
        }
      });
    });

    document.querySelectorAll(".today-done-edit-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const idx = parseInt(btn.dataset.doneEdit, 10);
        todayPlanItems[idx].editing = false;
        syncCurrentRoutineFromToday();
        renderTodayPage();
      });
    });

    document.querySelectorAll(".today-equip-select").forEach((sel) => {
      sel.addEventListener("change", () => {
        const idx = parseInt(sel.dataset.idx, 10);
        todayPlanItems[idx].equip = sel.value;
        if (sel.value !== "機台 (Machine)") todayPlanItems[idx].customEquip = "";
        syncCurrentRoutineFromToday();
        renderTodayPage();
      });
      sel.addEventListener("pointerdown", (e) => e.stopPropagation());
    });

    document.querySelectorAll(".today-set-done-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const idx = parseInt(btn.dataset.idx, 10);
        const sIdx = parseInt(btn.dataset.setIdx, 10);
        const item = todayPlanItems[idx];
        const rows = ensureSetRows(item);
        const wasAllDone = rows.length > 0 && rows.every((r) => r.done);
        if (wasAllDone && !item.unlockedForEdit) {
          showToast("此動作已完成並鎖定，長按或點「解鎖」即可修改");
          return;
        }
        if (rows[sIdx].done) {
          rows[sIdx].done = false;
          renderTodayPage();
          showToast(`已取消完成第 ${sIdx + 1} 組`, {
            undoLabel: "復原",
            durationMs: 4000,
            onUndo: () => {
              if (todayPlanItems[idx]?.setRows?.[sIdx]) {
                todayPlanItems[idx].setRows[sIdx].done = true;
                renderTodayPage();
              }
            }
          });
          return;
        }
        rows[sIdx].done = true;
        const nowAllDone = rows.length > 0 && rows.every((r) => r.done);
        justCheckedSetKey = `${idx}-${sIdx}`;
        if (workoutSession.status === "idle") startWorkoutSession(true);
        startRestTimer(parseInt(state.prefs.restSec, 10) || 90);
        if (nowAllDone) {
          item.unlockedForEdit = false;
          showToast(`已完成「${item.name}」並鎖定`);
        }
        renderTodayPage();
      });
    });

    document.querySelectorAll(".today-set-add").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const idx = parseInt(btn.dataset.idx, 10);
        const rows = ensureSetRows(todayPlanItems[idx]);
        const last = rows[rows.length - 1] || { weight: 0, reps: 10 };
        rows.push({ weight: last.weight, reps: last.reps, done: false });
        todayPlanItems[idx].sets = rows.length;
        todayPlanItems[idx].reps = rows.map((r) => r.reps).join(",");
        justAddedSetKey = `${idx}-${rows.length - 1}`;
        syncCurrentRoutineFromToday();
        renderTodayPage();
      });
    });

    document.querySelectorAll(".today-set-remove").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        if (btn.dataset.animating === "true") return;
        const idx = parseInt(btn.dataset.idx, 10);
        const rows = ensureSetRows(todayPlanItems[idx]);
        if (rows.length <= 1) return;
        btn.dataset.animating = "true";
        const card = btn.closest(".today-ex-card");
        const rowEls = card ? card.querySelectorAll(".set-row-item") : [];
        const lastRowEl = rowEls.length ? rowEls[rowEls.length - 1] : null;
        if (lastRowEl) {
          lastRowEl.classList.add("set-row-leaving");
          setTimeout(() => {
            rows.pop();
            todayPlanItems[idx].sets = rows.length;
            todayPlanItems[idx].reps = rows.map((r) => r.reps).join(",");
            syncCurrentRoutineFromToday();
            renderTodayPage();
          }, 240);
        } else {
          rows.pop();
          todayPlanItems[idx].sets = rows.length;
          todayPlanItems[idx].reps = rows.map((r) => r.reps).join(",");
          syncCurrentRoutineFromToday();
          renderTodayPage();
        }
      });
    });

    document.querySelectorAll(".today-input").forEach((inp) => {
      inp.addEventListener("input", () => {
        const idx = parseInt(inp.dataset.idx, 10);
        todayPlanItems[idx][inp.dataset.field] = inp.value;
        saveTodayDraft();
      });
      inp.addEventListener("pointerdown", (e) => e.stopPropagation());
      inp.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && inp.dataset.field !== "note") {
          const idx = parseInt(inp.dataset.idx, 10);
          todayPlanItems[idx].editing = false;
          syncCurrentRoutineFromToday();
          renderTodayPage();
        }
      });
    });

    document.querySelectorAll(".today-more-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        openExerciseActionSheet(parseInt(btn.dataset.moreIdx, 10));
      });
    });

    document.querySelectorAll(".swipe-del-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const idx = parseInt(btn.dataset.swipeDelIdx, 10);
        const removed = todayPlanItems[idx];
        if (!removed) return;
        const prevExpanded = expandedTodayIdx;
        if (expandedTodayIdx === idx) expandedTodayIdx = null;
        else if (expandedTodayIdx > idx) expandedTodayIdx--;
        todayPlanItems.splice(idx, 1);
        syncCurrentRoutineFromToday();
        renderTodayPage();
        showToast(`已移除「${removed.name}」`, {
          undoLabel: "復原",
          durationMs: 4000,
          onUndo: () => {
            todayPlanItems.splice(idx, 0, removed);
            expandedTodayIdx = prevExpanded;
            syncCurrentRoutineFromToday();
            renderTodayPage();
          }
        });
      });
    });

    const listEl = document.getElementById("today-exercises-list");
    const holdMs = parseInt(state.prefs.holdMs, 10) || 400;
    const SWIPE_REVEAL_PX = 96;

    const closeOtherSwipes = (exceptCard = null) => {
      document.querySelectorAll('.today-ex-card[data-swipe-open="true"]').forEach((c) => {
        if (c === exceptCard) return;
        const f = c.querySelector(".swipe-card-front");
        const bg = c.querySelector(".swipe-delete-bg");
        const lbl = c.querySelector(".swipe-del-label");
        if (f) {
          f.style.transition = "transform 180ms ease";
          f.style.transform = "translateX(0px)";
        }
        if (bg) bg.classList.add("opacity-0");
        if (lbl) lbl.textContent = "刪除";
        c.dataset.swipeOpen = "false";
      });
    };

    document.querySelectorAll(".today-ex-card").forEach((card) => {
      const front = card.querySelector(".swipe-card-front");
      const swipeBg = card.querySelector(".swipe-delete-bg");
      const swipeLbl = card.querySelector(".swipe-del-label");

      let holdTimer = null;
      let isPointerDown = false;
      let isDragging = false;
      let isSwiping = false;
      let didMove = false;
      let longPressTriggered = false;
      let startX = 0;
      let startY = 0;
      let lastY = 0;
      let baseSwipeX = 0;
      let currentSwipeX = 0;

      const clearHold = () => {
        if (holdTimer) {
          clearTimeout(holdTimer);
          holdTimer = null;
        }
      };

      card.addEventListener("contextmenu", (e) => {
        if (!e.target.closest("input, textarea")) e.preventDefault();
      });

      card.addEventListener("pointerdown", (e) => {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        const isCardLockedNow = card.dataset.locked === "true";
        if (!isCardLockedNow && (e.target.closest("button") || e.target.closest("input") || e.target.closest("select") || e.target.closest(".wheel-clip"))) return;
        const idx = parseInt(card.dataset.cardIdx, 10);

        isPointerDown = true;
        startX = e.clientX;
        startY = e.clientY;
        lastY = e.clientY;
        didMove = false;
        longPressTriggered = false;
        isSwiping = false;
        baseSwipeX = card.dataset.swipeOpen === "true" ? SWIPE_REVEAL_PX : 0;
        currentSwipeX = baseSwipeX;

        if (e.target.closest(".drag-handle") !== null) {
          closeOtherSwipes(null);
          isDragging = true;
          card.classList.add("ring-2", "ring-accent", "shadow-float", "opacity-90", "scale-[1.01]", "z-20", "relative");
          try { card.setPointerCapture(e.pointerId); } catch (_) {}
          return;
        }

        if (baseSwipeX === 0) {
          clearHold();
          holdTimer = setTimeout(() => {
            if (!isDragging && !isSwiping && !didMove) {
              longPressTriggered = true;
              const item = todayPlanItems[idx];
              const isCardLocked = card.dataset.locked === "true";
              const wasCollapsed = card.dataset.collapsed === "true";
              if (expandedTodayIdx !== idx) justExpandedIdx = idx;
              expandedTodayIdx = idx;
              if (wasCollapsed) {
                todayPlanItems.forEach((it) => { it.editing = false; });
                if (isCardLocked && item) item.unlockedForEdit = true;
                renderTodayPage();
              } else if (isCardLocked && item) {
                item.unlockedForEdit = true;
                item.editing = false;
                renderTodayPage();
              } else {
                todayPlanItems.forEach((it, i) => { it.editing = i === idx; });
                renderTodayPage();
              }
            }
          }, holdMs);
        }
      });

      card.addEventListener("pointermove", (e) => {
        if (!isPointerDown) return;
        if (e.pointerType === "mouse" && e.buttons === 0) {
          isPointerDown = false;
          clearHold();
          return;
        }
        const isCollapsed = card.dataset.collapsed === "true";
        const dx = e.clientX - startX;
        const dyFromStart = e.clientY - startY;

        if (!isDragging && !isSwiping && (Math.abs(dx) > 8 || Math.abs(dyFromStart) > 8)) {
          didMove = true;
          clearHold();
          if (isCollapsed && card.dataset.locked !== "true" && front && Math.abs(dx) > Math.abs(dyFromStart) * 1.15 && (dx > 0 || baseSwipeX > 0)) {
            closeOtherSwipes(card);
            isSwiping = true;
            front.style.transition = "none";
            try { card.setPointerCapture(e.pointerId); } catch (_) {}
          }
        }

        if (isSwiping && front) {
          const cardW = card.getBoundingClientRect().width || 320;
          currentSwipeX = Math.max(0, Math.min(cardW, baseSwipeX + dx));
          front.style.transform = `translateX(${currentSwipeX}px)`;
          const overDelete = currentSwipeX >= cardW * 0.55;
          if (swipeBg) swipeBg.classList.toggle("opacity-0", currentSwipeX <= 1);
          if (swipeLbl) swipeLbl.textContent = overDelete ? "放開刪除" : "刪除";
          return;
        }

        if (!isDragging) return;
        const dy = e.clientY - lastY;
        lastY = e.clientY;
        card.style.transform = `translateY(${e.clientY - startY}px)`;
        card.style.transition = "none";

        const cards = Array.from(listEl.querySelectorAll(".today-ex-card"));
        const currentIdx = cards.indexOf(card);
        const cardRect = card.getBoundingClientRect();
        const cardMid = cardRect.top + cardRect.height / 2;

        if (dy > 0 && currentIdx < cards.length - 1) {
          const nextCard = cards[currentIdx + 1];
          const nextRect = nextCard.getBoundingClientRect();
          if (cardMid > nextRect.top + nextRect.height / 2) {
            const [moved] = todayPlanItems.splice(currentIdx, 1);
            todayPlanItems.splice(currentIdx + 1, 0, moved);
            if (expandedTodayIdx === currentIdx) expandedTodayIdx = currentIdx + 1;
            else if (expandedTodayIdx === currentIdx + 1) expandedTodayIdx = currentIdx;
            listEl.insertBefore(nextCard, card);
            startY += nextRect.height + 12;
            card.style.transform = `translateY(${e.clientY - startY}px)`;
            document.querySelectorAll("#today-exercises-list .today-ex-card").forEach((c, i) => { c.dataset.cardIdx = String(i); });
          }
        } else if (dy < 0 && currentIdx > 0) {
          const prevCard = cards[currentIdx - 1];
          const prevRect = prevCard.getBoundingClientRect();
          if (cardMid < prevRect.top + prevRect.height / 2) {
            const [moved] = todayPlanItems.splice(currentIdx, 1);
            todayPlanItems.splice(currentIdx - 1, 0, moved);
            if (expandedTodayIdx === currentIdx) expandedTodayIdx = currentIdx - 1;
            else if (expandedTodayIdx === currentIdx - 1) expandedTodayIdx = currentIdx;
            listEl.insertBefore(card, prevCard);
            startY -= prevRect.height + 12;
            card.style.transform = `translateY(${e.clientY - startY}px)`;
            document.querySelectorAll("#today-exercises-list .today-ex-card").forEach((c, i) => { c.dataset.cardIdx = String(i); });
          }
        }
      });

      const finishPointer = (e) => {
        isPointerDown = false;
        clearHold();
        if (isSwiping && front) {
          isSwiping = false;
          const cardW = card.getBoundingClientRect().width || 320;
          front.style.transition = "transform 180ms ease, opacity 180ms ease";
          const idx = parseInt(card.dataset.cardIdx, 10);
          if (currentSwipeX >= cardW * 0.55) {
            front.style.transform = `translateX(${cardW}px)`;
            card.style.opacity = "0";
            const removed = todayPlanItems[idx];
            setTimeout(() => {
              if (expandedTodayIdx === idx) expandedTodayIdx = null;
              else if (expandedTodayIdx > idx) expandedTodayIdx--;
              todayPlanItems.splice(idx, 1);
              syncCurrentRoutineFromToday();
              renderTodayPage();
              if (removed) showToast(`已刪除「${removed.name}」`);
            }, 170);
          } else if (currentSwipeX >= 44) {
            front.style.transform = `translateX(${SWIPE_REVEAL_PX}px)`;
            card.dataset.swipeOpen = "true";
            if (swipeLbl) swipeLbl.textContent = "刪除";
          } else {
            front.style.transform = "translateX(0px)";
            card.dataset.swipeOpen = "false";
            if (swipeBg) swipeBg.classList.add("opacity-0");
          }
          return;
        }

        if (isDragging) {
          isDragging = false;
          card.style.transform = "";
          card.style.transition = "";
          syncCurrentRoutineFromToday();
          renderTodayPage();
          return;
        }

        if (!didMove && !longPressTriggered) {
          if (e.target.closest("button") || e.target.closest("input") || e.target.closest("select") || e.target.closest(".wheel-clip") || e.target.closest(".drag-handle")) return;
          const idx = parseInt(card.dataset.cardIdx, 10);
          if (card.dataset.collapsed === "true") {
            if (card.dataset.swipeOpen === "true" && front) {
              front.style.transition = "transform 180ms ease";
              front.style.transform = "translateX(0px)";
              card.dataset.swipeOpen = "false";
              if (swipeBg) swipeBg.classList.add("opacity-0");
              return;
            }
            closeOtherSwipes(null);
            expandedTodayIdx = idx;
            justExpandedIdx = idx;
            renderTodayPage();
          } else if (e.target.closest(".today-card-header") && !todayPlanItems[idx]?.editing) {
            if (todayPlanItems[idx]?.done) todayPlanItems[idx].unlockedForEdit = false;
            expandedTodayIdx = null;
            renderTodayPage();
          }
        }
      };

      card.addEventListener("pointerup", finishPointer);
      card.addEventListener("pointercancel", () => {
        clearHold();
        if (isSwiping && front) {
          isSwiping = false;
          front.style.transition = "transform 180ms ease";
          front.style.transform = card.dataset.swipeOpen === "true" ? `translateX(${SWIPE_REVEAL_PX}px)` : "translateX(0px)";
        }
        if (isDragging) {
          isDragging = false;
          card.style.transform = "";
          card.style.transition = "";
          renderTodayPage();
        }
      });
    });
  }

  // --- Workout Session & Rest Timers ---
  function getWorkoutElapsedSec() {
    if (workoutSession.status === "running" && workoutSession.startedAtMs) {
      return workoutSession.accumulatedSec + Math.floor((Date.now() - workoutSession.startedAtMs) / 1000);
    }
    return workoutSession.accumulatedSec;
  }

  function renderWorkoutSessionUI() {
    const elapsed = getWorkoutElapsedSec();
    const clockStr = formatClock(elapsed);
    const bar = document.getElementById("workout-session-bar");
    const icon = document.getElementById("session-status-icon");
    const label = document.getElementById("session-status-label");
    const display = document.getElementById("session-timer-display");
    const startBtn = document.getElementById("session-start-btn");
    const pauseBtn = document.getElementById("session-pause-btn");
    const finishBtn = document.getElementById("session-finish-btn");
    const headerPill = document.getElementById("header-workout-pill");
    const headerTime = document.getElementById("header-workout-time");
    const headerDot = document.getElementById("header-workout-dot");

    if (display) display.textContent = clockStr;
    if (headerTime) headerTime.textContent = clockStr;

    if (workoutSession.status === "idle") {
      if (bar) bar.className = "bg-surface border border-border-subtle rounded-xl px-3 py-1.5 flex items-center justify-between gap-2 flex-nowrap shadow-card";
      if (icon) icon.className = "w-2.5 h-2.5 rounded-full bg-muted shrink-0";
      if (label) { label.textContent = "待機"; label.className = "text-[11px] font-medium text-muted whitespace-nowrap"; }
      startBtn?.classList.remove("hidden");
      pauseBtn?.classList.add("hidden");
      finishBtn?.classList.add("hidden");
      if (headerPill) { headerPill.classList.add("hidden"); headerPill.classList.remove("flex"); }
    } else if (workoutSession.status === "running") {
      if (bar) bar.className = "gb-pill-done border rounded-xl px-3 py-1.5 flex items-center justify-between gap-2 flex-nowrap shadow-card";
      if (icon) icon.className = "w-2.5 h-2.5 rounded-full bg-done animate-pulse shrink-0";
      if (label) { label.textContent = "計時中"; label.className = "text-[11px] font-semibold text-done whitespace-nowrap"; }
      startBtn?.classList.add("hidden");
      if (pauseBtn) {
        pauseBtn.classList.remove("hidden");
        const pTxt = document.getElementById("session-pause-text");
        const pIco = document.getElementById("session-pause-icon");
        if (pTxt) pTxt.textContent = "暫停";
        if (pIco) pIco.innerHTML = '<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>';
      }
      finishBtn?.classList.remove("hidden");
      if (headerPill) { headerPill.classList.remove("hidden"); headerPill.classList.add("flex"); }
      if (headerDot) headerDot.className = "w-1.5 h-1.5 rounded-full bg-done animate-pulse";
    } else {
      if (bar) bar.className = "gb-pill-warn border rounded-xl px-3 py-1.5 flex items-center justify-between gap-2 flex-nowrap shadow-card";
      if (icon) icon.className = "w-2.5 h-2.5 rounded-full bg-warn shrink-0";
      if (label) { label.textContent = "已暫停"; label.className = "text-[11px] font-semibold text-warn whitespace-nowrap"; }
      startBtn?.classList.add("hidden");
      if (pauseBtn) {
        pauseBtn.classList.remove("hidden");
        const pTxt = document.getElementById("session-pause-text");
        const pIco = document.getElementById("session-pause-icon");
        if (pTxt) pTxt.textContent = "繼續";
        if (pIco) pIco.innerHTML = '<polygon points="6 4 20 12 6 20 6 4"/>';
      }
      finishBtn?.classList.remove("hidden");
      if (headerPill) { headerPill.classList.remove("hidden"); headerPill.classList.add("flex"); }
      if (headerDot) headerDot.className = "w-2 h-2 rounded-full bg-warn";
    }
  }

  function startWorkoutSession(silent = false) {
    if (workoutSession.status === "running") return;
    workoutSession.status = "running";
    workoutSession.startedAtMs = Date.now();
    if (workoutSession.intervalId) clearInterval(workoutSession.intervalId);
    workoutSession.intervalId = setInterval(renderWorkoutSessionUI, 500);
    renderWorkoutSessionUI();
    saveTodayDraft();
    if (!silent) showToast("開始計時！祝你今天訓練順利");
  }

  function togglePauseWorkoutSession() {
    if (workoutSession.status === "running") {
      workoutSession.accumulatedSec = getWorkoutElapsedSec();
      workoutSession.startedAtMs = null;
      workoutSession.status = "paused";
      if (workoutSession.intervalId) { clearInterval(workoutSession.intervalId); workoutSession.intervalId = null; }
      renderWorkoutSessionUI();
      saveTodayDraft();
      showToast("已暫停訓練計時");
    } else if (workoutSession.status === "paused") {
      startWorkoutSession(true);
      showToast("繼續訓練計時");
    }
  }

  function resetWorkoutSession() {
    if (workoutSession.intervalId) { clearInterval(workoutSession.intervalId); workoutSession.intervalId = null; }
    workoutSession.status = "idle";
    workoutSession.accumulatedSec = 0;
    workoutSession.startedAtMs = null;
    renderWorkoutSessionUI();
  }

  function playRestDoneChime() {
    if (state.prefs.restSound === "off") return;
    try { if (navigator.vibrate) navigator.vibrate([180, 90, 180]); } catch (_) {}
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const aCtx = new AudioCtx();
      const now = aCtx.currentTime;
      [880, 1174.66].forEach((freq, i) => {
        const osc = aCtx.createOscillator();
        const gain = aCtx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + i * 0.16);
        gain.gain.setValueAtTime(0.001, now + i * 0.16);
        gain.gain.exponentialRampToValueAtTime(0.18, now + i * 0.16 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.16 + 0.24);
        osc.connect(gain);
        gain.connect(aCtx.destination);
        osc.start(now + i * 0.16);
        osc.stop(now + i * 0.16 + 0.26);
      });
    } catch (_) {}
  }

  let restDoneFlashTimer = null;
  function triggerRestDoneFlash() {
    const ov = document.getElementById("rest-done-overlay");
    if (!ov) return;
    ov.classList.remove("hidden", "rest-done-overlay-anim");
    ov.classList.add("flex");
    void ov.offsetWidth;
    ov.classList.add("rest-done-overlay-anim");
    if (restDoneFlashTimer) clearTimeout(restDoneFlashTimer);
    restDoneFlashTimer = setTimeout(() => {
      ov.classList.add("hidden");
      ov.classList.remove("flex", "rest-done-overlay-anim");
    }, 2450);
  }

  document.getElementById("rest-done-overlay")?.addEventListener("click", () => {
    const ov = document.getElementById("rest-done-overlay");
    if (restDoneFlashTimer) clearTimeout(restDoneFlashTimer);
    if (ov) {
      ov.classList.add("hidden");
      ov.classList.remove("flex", "rest-done-overlay-anim");
    }
  });

  function renderRestTimerUI() {
    const bar = document.getElementById("rest-timer-bar");
    const disp = document.getElementById("rest-timer-display");
    const prog = document.getElementById("rest-timer-progress");
    if (!bar || !disp || !prog) return;
    if (!restTimer.active) {
      bar.classList.add("hidden");
      return;
    }
    bar.classList.remove("hidden");
    const rem = Math.max(0, Math.ceil((restTimer.endAtMs - Date.now()) / 1000));
    restTimer.remainingSec = rem;
    disp.textContent = formatClock(rem);
    const pct = restTimer.totalSec > 0 ? Math.max(0, Math.min(100, (rem / restTimer.totalSec) * 100)) : 0;
    prog.style.width = `${pct}%`;
    if (rem <= 0) {
      if (restTimer.intervalId) { clearInterval(restTimer.intervalId); restTimer.intervalId = null; }
      playRestDoneChime();
      stopRestTimer(true);
      triggerRestDoneFlash();
    }
  }

  function startRestTimer(seconds) {
    const sec = Math.max(5, parseInt(seconds, 10) || 90);
    restTimer.active = true;
    restTimer.totalSec = sec;
    restTimer.remainingSec = sec;
    restTimer.endAtMs = Date.now() + sec * 1000;
    if (restTimer.intervalId) clearInterval(restTimer.intervalId);
    restTimer.intervalId = setInterval(renderRestTimerUI, 250);
    renderRestTimerUI();
    saveTodayDraft();
  }

  function adjustRestTimer(deltaSec) {
    if (!restTimer.active) return;
    const curRem = Math.max(0, Math.ceil((restTimer.endAtMs - Date.now()) / 1000));
    const nextRem = Math.max(5, curRem + deltaSec);
    restTimer.totalSec = Math.max(restTimer.totalSec, nextRem);
    restTimer.endAtMs = Date.now() + nextRem * 1000;
    renderRestTimerUI();
  }

  function stopRestTimer(silent = false) {
    if (restTimer.intervalId) { clearInterval(restTimer.intervalId); restTimer.intervalId = null; }
    restTimer.active = false;
    restTimer.remainingSec = 0;
    restTimer.endAtMs = null;
    document.getElementById("rest-timer-bar")?.classList.add("hidden");
    saveTodayDraft();
    if (!silent) showToast("已略過組間休息");
  }

  // --- Save Today Workout (Q10-1, Q10-2, Q11) ---
  function showWorkoutSummaryModal(summaryData) {
    const modal = document.getElementById("workout-summary-modal");
    if (!modal) return;
    document.getElementById("summary-title").textContent = summaryData.title;
    document.getElementById("summary-duration").textContent = summaryData.durationText || "未計時";
    document.getElementById("summary-sets").textContent = `${summaryData.totalSets} 組`;
    document.getElementById("summary-volume").textContent = `${summaryData.totalVolumeKg.toLocaleString()} kg`;

    const deltaEl = document.getElementById("summary-delta-banner");
    if (deltaEl) {
      if (summaryData.prevVolumeKg !== null) {
        const diff = summaryData.totalVolumeKg - summaryData.prevVolumeKg;
        const cls = diff >= 0 ? "text-done" : "text-warn";
        deltaEl.innerHTML = `相較上次同課表（${escapeHtml(summaryData.prevDate)}）：<strong class="${cls}">${diff >= 0 ? "+" : ""}${diff.toLocaleString()} kg</strong>`;
        deltaEl.classList.remove("hidden");
      } else {
        deltaEl.classList.add("hidden");
      }
    }

    const prBox = document.getElementById("summary-pr-box");
    const prList = document.getElementById("summary-pr-list");
    if (prBox && prList) {
      if (summaryData.prs.length) {
        prList.innerHTML = summaryData.prs
          .map((p) => {
            const tags = [];
            if (p.beatWeight) tags.push(`最大重量 ${p.newMaxWeightRaw} ${escapeHtml(p.unit)}`);
            if (p.beat1RM) tags.push(`估算 1RM ${p.new1RMKg} kg`);
            return `
              <div class="gb-pill-warn border rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                <span class="font-bold text-ink truncate">${escapeHtml(p.name)}</span>
                <span class="font-bold text-warn shrink-0">${tags.join(" · ")}</span>
              </div>
            `;
          })
          .join("");
        prBox.classList.remove("hidden");
      } else {
        prBox.classList.add("hidden");
      }
    }

    modal.classList.remove("hidden");
  }

  document.getElementById("summary-close-btn")?.addEventListener("click", () => {
    document.getElementById("workout-summary-modal")?.classList.add("hidden");
  });
  document.getElementById("workout-summary-modal")?.addEventListener("click", (e) => {
    if (e.target === e.currentTarget) e.currentTarget.classList.add("hidden");
  });

  function executeSaveCompletedWorkout() {
    const dateVal = document.getElementById("today-date")?.value || getTodayISO();
    const routine = getRoutineByKey(todayDay);
    const elapsedSec = getWorkoutElapsedSec();
    const durationText = elapsedSec > 0 ? formatDurationShort(elapsedSec) : "";
    const prevRef = getLastSessionTotalVolume(todayDay);

    const completedItems = [];
    let totalDoneSets = 0;
    let totalVolumeKg = 0;

    todayPlanItems.forEach((it) => {
      const rows = ensureSetRows(it);
      const doneRows = rows.filter((r) => r.done);
      if (!doneRows.length) return;
      totalDoneSets += doneRows.length;

      const eqLabel = formatEquipmentLabel(it.equip, it.customEquip);
      const unit = it.unit || "kg";
      const setRowsPayload = doneRows.map((r) => ({
        weight: parseFloat(r.weight) || 0,
        reps: parseInt(r.reps, 10) || 0,
        done: true
      }));
      const rawVol = setRowsPayload.reduce((s, r) => s + r.weight * r.reps, 0);
      const volumeKg = Math.round(unit === "lbs" ? rawVol * 0.453592 : rawVol);
      totalVolumeKg += volumeKg;

      const maxWeight = Math.max(...setRowsPayload.map((r) => r.weight));
      const est1RM = Math.max(...setRowsPayload.map((r) => calcEpley1RM(toKg(r.weight, unit), r.reps)));
      const repsListStr = setRowsPayload.map((r) => r.reps).join(",");

      completedItems.push({
        libId: it.libId,
        cat: it.cat || "其他",
        rawName: it.name,
        name: `${it.name} [${eqLabel}]`,
        equip: it.equip,
        customEquip: it.customEquip || "",
        weight: maxWeight,
        unit,
        repsRaw: repsListStr,
        sets: setRowsPayload.length,
        reps: `${repsListStr} × ${setRowsPayload.length}組`,
        setRows: setRowsPayload,
        est1RM,
        volumeKg,
        note: it.note || ""
      });
    });

    if (!completedItems.length) {
      showToast("請至少勾選一組已完成再儲存");
      return;
    }

    const prs = detectSessionPRs(completedItems, state.workoutLogs);

    state.workoutLogs.unshift({
      id: "log_" + Date.now(),
      date: dateVal,
      dayKey: todayDay,
      title: routine ? routine.title : todayDay,
      durationSec: elapsedSec,
      durationText,
      items: completedItems
    });
    safeSaveStorage(STORAGE_KEYS.workoutLogs, state.workoutLogs);

    resetWorkoutSession();
    stopRestTimer(true);
    clearTodayDraft();

    todayDay = detectNextDay();
    todayPlanItems = buildTodayItemsFromRoutine(todayDay);
    expandedTodayIdx = null;
    renderTodayPage();
    onWorkoutSaved?.();
    onDataChanged?.();

    showWorkoutSummaryModal({
      title: routine ? routine.title : "今日訓練",
      durationText,
      totalSets: totalDoneSets,
      totalVolumeKg,
      prevVolumeKg: prevRef ? prevRef.totalKg : null,
      prevDate: prevRef ? prevRef.date : "",
      prs
    });
  }

  function requestSaveTodayWorkout() {
    let doneSets = 0;
    let uncheckedSets = 0;
    let doneExercises = 0;
    todayPlanItems.forEach((it) => {
      const rows = ensureSetRows(it);
      const d = rows.filter((r) => r.done).length;
      if (d > 0) doneExercises += 1;
      doneSets += d;
      uncheckedSets += rows.length - d;
    });

    if (doneSets === 0) {
      showToast("請至少勾選一組已完成再儲存");
      return;
    }

    if (uncheckedSets > 0) {
      const modal = document.getElementById("partial-finish-modal");
      const msgEl = document.getElementById("partial-finish-msg");
      if (msgEl) {
        msgEl.textContent = `將儲存 ${doneExercises} 個動作、共 ${doneSets} 組已完成紀錄（未勾選的 ${uncheckedSets} 組不會計入）。`;
      }
      modal?.classList.remove("hidden");
      return;
    }

    executeSaveCompletedWorkout();
  }

  document.getElementById("partial-finish-cancel")?.addEventListener("click", () => {
    document.getElementById("partial-finish-modal")?.classList.add("hidden");
  });
  document.getElementById("partial-finish-modal")?.addEventListener("click", (e) => {
    if (e.target === e.currentTarget) e.currentTarget.classList.add("hidden");
  });
  document.getElementById("partial-finish-confirm")?.addEventListener("click", () => {
    document.getElementById("partial-finish-modal")?.classList.add("hidden");
    executeSaveCompletedWorkout();
  });

  document.getElementById("session-start-btn")?.addEventListener("click", () => startWorkoutSession(false));
  document.getElementById("session-pause-btn")?.addEventListener("click", togglePauseWorkoutSession);
  document.getElementById("session-rest-btn")?.addEventListener("click", () => startRestTimer(parseInt(state.prefs.restSec, 10) || 90));
  document.getElementById("session-finish-btn")?.addEventListener("click", requestSaveTodayWorkout);
  document.getElementById("today-save-btn")?.addEventListener("click", requestSaveTodayWorkout);
  document.getElementById("header-workout-pill")?.addEventListener("click", () => onGotoToday?.());

  document.getElementById("rest-minus-btn")?.addEventListener("click", () => adjustRestTimer(-15));
  document.getElementById("rest-plus-btn")?.addEventListener("click", () => adjustRestTimer(15));
  document.getElementById("rest-skip-btn")?.addEventListener("click", () => stopRestTimer(false));
  document.querySelectorAll(".rest-preset-btn").forEach((btn) => {
    btn.addEventListener("click", () => startRestTimer(parseInt(btn.dataset.restPreset, 10) || 90));
  });

  // --- Exercise Action Sheet ---
  function closeExerciseActionSheet() {
    document.getElementById("exercise-action-sheet")?.classList.add("hidden");
    activeExerciseSheetIdx = null;
  }
  function openExerciseActionSheet(idx) {
    const item = todayPlanItems[idx];
    const sheet = document.getElementById("exercise-action-sheet");
    const titleEl = document.getElementById("ex-sheet-title");
    if (!item || !sheet) return;
    activeExerciseSheetIdx = idx;
    if (titleEl) titleEl.textContent = item.name || "動作選項";
    sheet.classList.remove("hidden");
  }
  document.getElementById("exercise-action-sheet")?.addEventListener("click", (e) => {
    if (e.target === e.currentTarget) closeExerciseActionSheet();
  });
  document.getElementById("ex-sheet-close-btn")?.addEventListener("click", closeExerciseActionSheet);
  document.getElementById("ex-sheet-swap-btn")?.addEventListener("click", () => {
    const idx = activeExerciseSheetIdx;
    closeExerciseActionSheet();
    if (idx !== null && todayPlanItems[idx]) openExerciseModal("swap", idx);
  });
  document.getElementById("ex-sheet-edit-btn")?.addEventListener("click", () => {
    const idx = activeExerciseSheetIdx;
    closeExerciseActionSheet();
    if (idx !== null && todayPlanItems[idx]) {
      todayPlanItems[idx].editing = true;
      renderTodayPage();
    }
  });
  document.getElementById("ex-sheet-delete-btn")?.addEventListener("click", () => {
    const idx = activeExerciseSheetIdx;
    closeExerciseActionSheet();
    if (idx === null || !todayPlanItems[idx]) return;
    const removed = todayPlanItems[idx];
    const prevExpanded = expandedTodayIdx;
    if (expandedTodayIdx === idx) expandedTodayIdx = null;
    else if (expandedTodayIdx > idx) expandedTodayIdx--;
    todayPlanItems.splice(idx, 1);
    syncCurrentRoutineFromToday();
    renderTodayPage();
    showToast(`已移除「${removed.name}」`, {
      undoLabel: "復原",
      durationMs: 4000,
      onUndo: () => {
        todayPlanItems.splice(idx, 0, removed);
        expandedTodayIdx = prevExpanded;
        syncCurrentRoutineFromToday();
        renderTodayPage();
      }
    });
  });

  // --- Exercise Library Modal ---
  function syncCustomMachineCodeVisibility(shouldFocus = false) {
    const sel = document.getElementById("custom-ex-equip");
    const wrap = document.getElementById("custom-ex-machine-wrap");
    const codeInp = document.getElementById("custom-ex-machine-code");
    if (!sel || !wrap) return;
    const isMachine = sel.value === "機台 (Machine)";
    wrap.classList.toggle("hidden", !isMachine);
    if (isMachine && shouldFocus && codeInp) setTimeout(() => codeInp.focus(), 30);
  }

  function populateCustomEquipDropdown() {
    const sel = document.getElementById("custom-ex-equip");
    if (!sel) return;
    sel.innerHTML = EQUIPMENT_OPTIONS.map((o) => `<option value="${escapeHtml(o)}">${escapeHtml(o)}</option>`).join("");
    syncCustomMachineCodeVisibility(false);
  }

  function syncModalFilterButtons() {
    document.querySelectorAll(".cat-btn").forEach((b) => {
      const val = b.dataset.cat;
      const active = val === "all" ? modalSelectedCats.size === 0 : modalSelectedCats.has(val);
      b.className = active
        ? "cat-btn px-3 py-1 rounded-full text-xs font-bold bg-accent text-accent-ink whitespace-nowrap shrink-0"
        : "cat-btn px-3 py-1 rounded-full text-xs font-medium bg-elevated text-muted whitespace-nowrap shrink-0";
    });
    document.querySelectorAll(".equip-filter-btn").forEach((b) => {
      const val = b.dataset.equip;
      const active = val === "all" ? modalSelectedEquips.size === 0 : modalSelectedEquips.has(val);
      b.className = active
        ? "equip-filter-btn px-3 py-1 rounded-full text-xs font-bold bg-done text-done-ink whitespace-nowrap shrink-0"
        : "equip-filter-btn px-3 py-1 rounded-full text-xs font-medium bg-elevated text-muted whitespace-nowrap shrink-0";
    });
  }

  function renderModalCards() {
    const q = (document.getElementById("modal-search")?.value || "").trim().toLowerCase();
    const grid = document.getElementById("modal-cards-grid");
    if (!grid) return;

    const filtered = getAllExercises().filter((ex) => {
      const matchCat = modalSelectedCats.size === 0 || modalSelectedCats.has(ex.cat);
      const eqBase = parseEquipmentState(ex.equip, ex.customEquip).base;
      const matchEquip = modalSelectedEquips.size === 0 || modalSelectedEquips.has(eqBase);
      const eqLabel = formatEquipmentLabel(ex.equip || "", ex.customEquip).toLowerCase();
      const matchText = !q || ex.name.toLowerCase().includes(q) || ex.cat.toLowerCase().includes(q) || eqLabel.includes(q);
      return matchCat && matchEquip && matchText;
    });

    if (!filtered.length) {
      grid.innerHTML = `<div class="col-span-full text-xs text-muted py-6 text-center">找不到符合條件的動作，可點右上角「+ 自訂動作」。</div>`;
      return;
    }

    grid.innerHTML = filtered
      .map((ex) => {
        const pr = getExercisePR(ex, state.workoutLogs);
        const statText =
          pr.appearances > 0
            ? `最佳：${pr.maxWeightRaw} ${pr.maxWeightUnit} · 1RM ${pr.best1RMKg} kg`
            : `預設：${ex.weight} ${state.prefs.defaultUnit || ex.unit} · ${ex.reps}×${ex.sets}`;
        return `
          <button type="button" data-pick-id="${escapeHtml(ex.id)}" class="pick-ex-card text-left bg-elevated hover:bg-border-subtle border border-border-subtle hover:border-accent rounded-xl p-3 flex flex-col justify-between gap-1.5">
            <div class="flex items-start justify-between gap-1.5">
              <span class="text-xs font-bold text-ink leading-snug">${escapeHtml(ex.name)}</span>
              <span class="px-1.5 py-0.5 rounded bg-surface text-muted text-[10px] shrink-0">${escapeHtml(ex.cat)}</span>
            </div>
            <div class="text-[11px] text-done">${escapeHtml(formatEquipmentLabel(ex.equip, ex.customEquip))}</div>
            <div class="text-[11px] text-accent font-medium truncate tabular-nums">${escapeHtml(statText)}</div>
          </button>
        `;
      })
      .join("");

    grid.querySelectorAll(".pick-ex-card").forEach((card) => {
      card.addEventListener("click", () => {
        const lib = getExerciseById(card.dataset.pickId);
        const newItem = {
          libId: lib.id,
          name: lib.name,
          cat: lib.cat,
          equip: lib.equip || "槓鈴 (Barbell)",
          customEquip: lib.customEquip || "",
          weight: lib.weight ?? 20,
          unit: state.prefs.defaultUnit || lib.unit || "kg",
          weightTier: lib.weightTier || "",
          reps: String(lib.reps || 10),
          sets: lib.sets || 4,
          cue: lib.cue || "保持動作控制與呼吸節奏",
          note: "",
          done: false
        };
        if (modalMode === "swap" && modalTargetIdx >= 0) {
          todayPlanItems[modalTargetIdx] = newItem;
          showToast(`已替換為 ${lib.name}`);
        } else {
          todayPlanItems.push(newItem);
          showToast(`已新增 ${lib.name}`);
        }
        document.getElementById("exercise-modal")?.classList.add("hidden");
        syncCurrentRoutineFromToday();
        renderTodayPage();
      });
    });
  }

  function openExerciseModal(mode, targetIdx) {
    modalMode = mode;
    modalTargetIdx = targetIdx;
    modalSelectedCats.clear();
    modalSelectedEquips.clear();
    const searchEl = document.getElementById("modal-search");
    if (searchEl) searchEl.value = "";
    document.getElementById("modal-new-form")?.classList.add("hidden");
    const titleEl = document.getElementById("modal-title");
    if (titleEl) titleEl.textContent = mode === "swap" ? "替換為其他動作" : "新增動作到課表";
    populateCustomEquipDropdown();
    const unitSel = document.getElementById("custom-ex-unit");
    if (unitSel) unitSel.value = state.prefs.defaultUnit || "kg";
    syncModalFilterButtons();
    renderModalCards();
    document.getElementById("exercise-modal")?.classList.remove("hidden");
  }

  document.getElementById("today-add-ex-btn")?.addEventListener("click", () => openExerciseModal("add", -1));
  document.getElementById("modal-close-btn")?.addEventListener("click", () => document.getElementById("exercise-modal")?.classList.add("hidden"));
  document.getElementById("exercise-modal")?.addEventListener("click", (e) => {
    if (e.target === e.currentTarget) e.currentTarget.classList.add("hidden");
  });
  document.getElementById("modal-search")?.addEventListener("input", renderModalCards);
  document.getElementById("custom-ex-equip")?.addEventListener("change", () => syncCustomMachineCodeVisibility(true));
  document.getElementById("modal-toggle-new-btn")?.addEventListener("click", () => {
    document.getElementById("modal-new-form")?.classList.toggle("hidden");
    syncCustomMachineCodeVisibility(false);
  });
  document.getElementById("custom-ex-cancel-btn")?.addEventListener("click", () => document.getElementById("modal-new-form")?.classList.add("hidden"));
  document.getElementById("custom-ex-save-btn")?.addEventListener("click", () => {
    const name = document.getElementById("custom-ex-name")?.value.trim();
    if (!name) { showToast("請輸入新動作名稱"); return; }
    const rawEquip = document.getElementById("custom-ex-equip")?.value;
    const codeInp = document.getElementById("custom-ex-machine-code");
    const machineCode = codeInp ? codeInp.value.trim().replace(/^機[台臺]\s*[-－—]?\s*/, "") : "";
    const newEx = {
      id: "custom_ex_" + Date.now(),
      name,
      cat: document.getElementById("custom-ex-cat")?.value || "胸",
      equip: rawEquip === "機台 (Machine)" && machineCode ? `機台-${machineCode}` : rawEquip,
      customEquip: rawEquip === "機台 (Machine)" ? machineCode : "",
      weight: parseFloat(document.getElementById("custom-ex-weight")?.value) || 20,
      unit: document.getElementById("custom-ex-unit")?.value || "kg",
      reps: document.getElementById("custom-ex-reps")?.value.trim() || "12",
      sets: parseInt(document.getElementById("custom-ex-sets")?.value, 10) || 4,
      weightTier: document.getElementById("custom-ex-tier")?.value || "medium",
      cue: "依當日體感控制離心與呼吸"
    };
    state.customExercises.unshift(newEx);
    safeSaveStorage(STORAGE_KEYS.customExercises, state.customExercises);
    document.getElementById("custom-ex-name").value = "";
    if (codeInp) codeInp.value = "";
    document.getElementById("modal-new-form")?.classList.add("hidden");

    const newItem = { ...newEx, libId: newEx.id, note: "", done: false };
    if (modalMode === "swap" && modalTargetIdx >= 0) todayPlanItems[modalTargetIdx] = newItem;
    else todayPlanItems.push(newItem);
    document.getElementById("exercise-modal")?.classList.add("hidden");
    syncCurrentRoutineFromToday();
    renderTodayPage();
    showToast(`已建立並套用「${newEx.name}」`);
  });

  document.querySelectorAll(".cat-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const val = btn.dataset.cat;
      if (val === "all") modalSelectedCats.clear();
      else if (modalSelectedCats.has(val)) modalSelectedCats.delete(val);
      else modalSelectedCats.add(val);
      syncModalFilterButtons();
      renderModalCards();
    });
  });

  document.querySelectorAll(".equip-filter-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const val = btn.dataset.equip;
      if (val === "all") modalSelectedEquips.clear();
      else if (modalSelectedEquips.has(val)) modalSelectedEquips.delete(val);
      else modalSelectedEquips.add(val);
      syncModalFilterButtons();
      renderModalCards();
    });
  });

  // --- Add / Edit Routine Modals ---
  function renderPackTabs() {
    const tabsEl = document.getElementById("combo-pack-tabs");
    if (!tabsEl) return;
    const tabs = [
      { id: "all", label: "全部" },
      ...ROUTINE_PRESET_PACKS.map((p) => ({ id: p.id, label: p.name.split(" ")[0] })),
      { id: "custom", label: "我的範本" }
    ];
    tabsEl.innerHTML = tabs
      .map((t) => {
        const active = selectedPackTab === t.id;
        return `<button type="button" data-pack-tab="${t.id}" class="pack-tab-btn px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 ${
          active ? "bg-accent text-accent-ink" : "bg-elevated text-muted hover:text-ink"
        }">${escapeHtml(t.label)}</button>`;
      })
      .join("");
    tabsEl.querySelectorAll(".pack-tab-btn").forEach((b) => {
      b.addEventListener("click", () => {
        selectedPackTab = b.dataset.packTab;
        renderPackTabs();
        renderTemplateList();
      });
    });
  }

  function prefillFromSelectedTemplate() {
    const preset = state.routineTemplates.find((p) => p.key === selectedPresetKey);
    const shortEl = document.getElementById("new-combo-short");
    const titleEl = document.getElementById("new-combo-title");
    if (preset && shortEl && titleEl) {
      shortEl.value = preset.short;
      titleEl.value = preset.title.includes("：") ? preset.title.split("：").slice(1).join("：") : preset.title;
    } else if (shortEl && titleEl) {
      shortEl.value = "";
      titleEl.value = "";
    }
  }

  function renderTemplateList() {
    const listEl = document.getElementById("combo-preset-list");
    if (!listEl) return;
    const filtered = state.routineTemplates.filter((p) => {
      if (selectedPackTab === "all") return true;
      if (selectedPackTab === "custom") return !p.packId || p.packId === "custom";
      return p.packId === selectedPackTab;
    });

    if (!filtered.length) {
      selectedPresetKey = "";
      listEl.innerHTML = `<div class="bg-elevated border border-dashed border-border-strong rounded-xl p-3 text-center text-[11px] text-muted">此分類尚無課表範本，長按任一課表膠囊即可存為範本。</div>`;
      return;
    }
    if (!filtered.some((p) => p.key === selectedPresetKey)) selectedPresetKey = filtered[0].key;

    listEl.innerHTML = filtered
      .map((p) => {
        const isSel = p.key === selectedPresetKey;
        const count = Array.isArray(p.cards) && p.cards.length ? p.cards.length : p.ids ? p.ids.length : 0;
        return `
          <div data-preset-key="${escapeHtml(p.key)}" class="preset-option-row flex items-center justify-between gap-2 px-3 py-2 rounded-xl border cursor-pointer ${
            isSel ? "gb-pill-accent border" : "bg-elevated border-border-subtle text-ink"
          }">
            <div class="flex items-center gap-2 min-w-0 flex-1">
              <span class="truncate font-medium">${escapeHtml(p.title)}</span>
              <span class="px-1.5 py-0.5 rounded bg-surface text-[10px] text-muted shrink-0">${count}動作</span>
            </div>
            <button type="button" data-rm-preset-key="${escapeHtml(p.key)}" class="preset-rm-btn px-1.5 py-0.5 rounded-lg text-muted hover:text-danger text-sm leading-none shrink-0" title="移除範本">×</button>
          </div>
        `;
      })
      .join("");

    listEl.querySelectorAll(".preset-option-row").forEach((row) => {
      row.addEventListener("click", (e) => {
        if (e.target.closest(".preset-rm-btn")) return;
        selectedPresetKey = row.dataset.presetKey;
        renderTemplateList();
        prefillFromSelectedTemplate();
      });
    });

    listEl.querySelectorAll(".preset-rm-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const key = btn.dataset.rmPresetKey;
        const idx = state.routineTemplates.findIndex((p) => p.key === key);
        if (idx >= 0) {
          const removedShort = state.routineTemplates[idx].short;
          state.routineTemplates.splice(idx, 1);
          safeSaveStorage(STORAGE_KEYS.routineTemplates, state.routineTemplates);
          renderTemplateList();
          prefillFromSelectedTemplate();
          showToast(`已移除範本「${removedShort}」`);
        }
      });
    });
  }

  function setComboModalMode(mode) {
    comboModalMode = mode;
    const presetBtn = document.getElementById("combo-mode-preset");
    const newBtn = document.getElementById("combo-mode-new");
    const picker = document.getElementById("combo-preset-picker");
    if (mode === "preset") {
      presetBtn.className = "py-2 rounded-lg font-bold bg-accent text-accent-ink";
      newBtn.className = "py-2 rounded-lg font-semibold text-muted hover:text-ink";
      picker?.classList.remove("hidden");
      renderPackTabs();
      renderTemplateList();
      prefillFromSelectedTemplate();
    } else {
      newBtn.className = "py-2 rounded-lg font-bold bg-accent text-accent-ink";
      presetBtn.className = "py-2 rounded-lg font-semibold text-muted hover:text-ink";
      picker?.classList.add("hidden");
      document.getElementById("new-combo-short").value = "";
      document.getElementById("new-combo-title").value = "";
    }
  }

  function openAddComboModal() {
    setComboModalMode(state.routineTemplates.length ? "preset" : "new");
    document.getElementById("combo-modal")?.classList.remove("hidden");
  }

  document.getElementById("combo-mode-preset")?.addEventListener("click", () => setComboModalMode("preset"));
  document.getElementById("combo-mode-new")?.addEventListener("click", () => setComboModalMode("new"));
  document.getElementById("combo-close-btn")?.addEventListener("click", () => document.getElementById("combo-modal")?.classList.add("hidden"));
  document.getElementById("combo-modal")?.addEventListener("click", (e) => {
    if (e.target === e.currentTarget) e.currentTarget.classList.add("hidden");
  });

  document.getElementById("combo-save-btn")?.addEventListener("click", () => {
    const shortName = document.getElementById("new-combo-short")?.value.trim();
    const titleName = document.getElementById("new-combo-title")?.value.trim();
    if (!shortName) { showToast("請輸入課表按鈕名稱"); return; }
    let baseIds = [];
    let baseCards = null;
    if (comboModalMode === "preset") {
      const src = state.routineTemplates.find((p) => p.key === selectedPresetKey);
      if (src) {
        baseIds = [...(src.ids || [])];
        if (Array.isArray(src.cards) && src.cards.length) baseCards = JSON.parse(JSON.stringify(src.cards));
      }
    }
    const newKey = "routine_" + Date.now();
    const obj = {
      key: newKey,
      short: shortName,
      title: titleName ? `${shortName}：${titleName}` : shortName,
      visibleInToday: true,
      ids: baseIds
    };
    if (baseCards) obj.cards = baseCards;
    state.routines.push(obj);
    safeSaveStorage(STORAGE_KEYS.routines, state.routines);
    document.getElementById("combo-modal")?.classList.add("hidden");
    todayDay = newKey;
    todayPlanItems = buildTodayItemsFromRoutine(todayDay);
    expandedTodayIdx = null;
    renderTodayPage();
    onDataChanged?.();
    showToast(`已新增並切換至「${shortName}」`);
  });

  function refreshComboEditPresetUI() {
    const routine = state.routines.find((c) => c.key === editingComboKey);
    const isPreset = routine ? state.routineTemplates.some((p) => p.key === routine.key || p.short === routine.short) : false;
    const lbl = document.getElementById("combo-save-as-preset-label");
    const unsetBtn = document.getElementById("combo-unset-preset-btn");
    if (lbl) lbl.textContent = isPreset ? "更新課表範本" : "存為課表範本";
    unsetBtn?.classList.toggle("hidden", !isPreset);
  }

  function openComboEditModal(key) {
    const routine = state.routines.find((c) => c.key === key);
    if (!routine) return;
    editingComboKey = key;
    document.getElementById("edit-combo-short").value = routine.short;
    document.getElementById("edit-combo-title").value = routine.title;
    document.getElementById("combo-edit-delete-btn")?.classList.toggle("hidden", state.routines.length <= 1);
    refreshComboEditPresetUI();
    document.getElementById("combo-edit-modal")?.classList.remove("hidden");
  }

  document.getElementById("combo-edit-close-btn")?.addEventListener("click", () => {
    editingComboKey = null;
    document.getElementById("combo-edit-modal")?.classList.add("hidden");
  });
  document.getElementById("combo-edit-modal")?.addEventListener("click", (e) => {
    if (e.target === e.currentTarget) {
      editingComboKey = null;
      e.currentTarget.classList.add("hidden");
    }
  });

  document.getElementById("combo-save-as-preset-btn")?.addEventListener("click", () => {
    if (!editingComboKey) return;
    if (editingComboKey === todayDay) syncCurrentRoutineFromToday();
    const routine = state.routines.find((c) => c.key === editingComboKey);
    if (!routine) return;
    const shortName = document.getElementById("edit-combo-short").value.trim() || routine.short;
    const titleName = document.getElementById("edit-combo-title").value.trim() || routine.title || shortName;
    const snapshot = {
      key: routine.key,
      short: shortName,
      title: titleName,
      packId: "custom",
      ids: [...(routine.ids || [])],
      cards: Array.isArray(routine.cards) ? JSON.parse(JSON.stringify(routine.cards)) : null
    };
    const idx = state.routineTemplates.findIndex((p) => p.key === routine.key || p.short === routine.short);
    if (idx >= 0) {
      state.routineTemplates[idx] = snapshot;
      showToast(`已更新範本「${shortName}」`);
    } else {
      state.routineTemplates.push(snapshot);
      showToast(`已將「${shortName}」存為課表範本`);
    }
    safeSaveStorage(STORAGE_KEYS.routineTemplates, state.routineTemplates);
    refreshComboEditPresetUI();
  });

  document.getElementById("combo-unset-preset-btn")?.addEventListener("click", () => {
    if (!editingComboKey) return;
    const routine = state.routines.find((c) => c.key === editingComboKey);
    const idx = routine ? state.routineTemplates.findIndex((p) => p.key === routine.key || p.short === routine.short) : -1;
    if (idx >= 0) {
      const name = state.routineTemplates[idx].short;
      state.routineTemplates.splice(idx, 1);
      safeSaveStorage(STORAGE_KEYS.routineTemplates, state.routineTemplates);
      refreshComboEditPresetUI();
      showToast(`已移除範本「${name}」`);
    }
  });

  document.getElementById("combo-edit-save-btn")?.addEventListener("click", () => {
    if (!editingComboKey) return;
    const routine = state.routines.find((c) => c.key === editingComboKey);
    const newShort = document.getElementById("edit-combo-short").value.trim();
    const newTitle = document.getElementById("edit-combo-title").value.trim();
    if (!newShort) { showToast("課表按鈕名稱不可為空"); return; }
    if (routine) {
      routine.short = newShort;
      routine.title = newTitle || newShort;
      safeSaveStorage(STORAGE_KEYS.routines, state.routines);
    }
    editingComboKey = null;
    document.getElementById("combo-edit-modal")?.classList.add("hidden");
    renderTodayPage();
    showToast(`已更新課表「${newShort}」`);
  });

  document.getElementById("combo-edit-delete-btn")?.addEventListener("click", () => {
    if (!editingComboKey || state.routines.length <= 1) return;
    const idx = state.routines.findIndex((c) => c.key === editingComboKey);
    if (idx >= 0) {
      const removedName = state.routines[idx].short;
      state.routines.splice(idx, 1);
      safeSaveStorage(STORAGE_KEYS.routines, state.routines);
      if (todayDay === editingComboKey) {
        todayDay = state.routines[0].key;
        todayPlanItems = buildTodayItemsFromRoutine(todayDay);
        expandedTodayIdx = null;
      }
      editingComboKey = null;
      document.getElementById("combo-edit-modal")?.classList.add("hidden");
      renderTodayPage();
      onDataChanged?.();
      showToast(`已刪除課表「${removedName}」`);
    }
  });

  // --- Draft Restore & Lifecycle ---
  function loadAndRestoreTodayDraft() {
    const draft = safeLoadStorage(STORAGE_KEYS.todayDraft, null);
    if (!draft || !Array.isArray(draft.items) || !draft.items.length) return false;
    todayDay = draft.dayKey && state.routines.some((c) => c.key === draft.dayKey) ? draft.dayKey : detectNextDay();
    if (draft.date) {
      const dateEl = document.getElementById("today-date");
      if (dateEl) dateEl.value = draft.date;
    }
    todayPlanItems = draft.items;
    expandedTodayIdx =
      typeof draft.expandedTodayIdx === "number" && draft.expandedTodayIdx < todayPlanItems.length
        ? draft.expandedTodayIdx
        : null;

    let hadActiveProgress = false;
    if (draft.session && (draft.session.status === "running" || draft.session.status === "paused")) {
      workoutSession.status = draft.session.status;
      workoutSession.accumulatedSec = draft.session.accumulatedSec || 0;
      workoutSession.startedAtMs = draft.session.startedAtMs || null;
      if (workoutSession.status === "running") {
        if (workoutSession.intervalId) clearInterval(workoutSession.intervalId);
        workoutSession.intervalId = setInterval(renderWorkoutSessionUI, 500);
      }
      hadActiveProgress = true;
    }
    if (draft.rest && draft.rest.active && draft.rest.endAtMs && draft.rest.endAtMs > Date.now()) {
      restTimer.active = true;
      restTimer.totalSec = draft.rest.totalSec || 90;
      restTimer.endAtMs = draft.rest.endAtMs;
      if (restTimer.intervalId) clearInterval(restTimer.intervalId);
      restTimer.intervalId = setInterval(renderRestTimerUI, 250);
      hadActiveProgress = true;
    }
    const anyDone = todayPlanItems.some((it) => Array.isArray(it.setRows) && it.setRows.some((r) => r.done));
    if (anyDone || hadActiveProgress) {
      setTimeout(() => showToast("已自動恢復未完成的訓練進度"), 350);
    }
    return true;
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) saveTodayDraft();
    else {
      if (workoutSession.status === "running") renderWorkoutSessionUI();
      if (restTimer.active) renderRestTimerUI();
    }
  });
  window.addEventListener("pagehide", saveTodayDraft);

  function reloadFromState() {
    todayDay = detectNextDay();
    todayPlanItems = buildTodayItemsFromRoutine(todayDay);
    expandedTodayIdx = null;
    renderTodayPage();
    renderWorkoutSessionUI();
    if (restTimer.active) renderRestTimerUI();
  }

  const restored = loadAndRestoreTodayDraft();
  if (!restored) {
    todayDay = detectNextDay();
    todayPlanItems = buildTodayItemsFromRoutine(todayDay);
  }

  return {
    getAllExercises,
    renderTodayPage,
    renderWorkoutSessionUI,
    renderRestTimerUI,
    isRestActive: () => restTimer.active,
    reloadFromState
  };
}
