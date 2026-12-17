import { ROUTINE_PRESET_PACKS } from "../data/routines.js";
import {
  DEFAULT_WEIGHT_RANGES,
  STORAGE_KEYS,
  applyBackupDataToState,
  buildBackupPayload,
  getDaysSinceLastBackup,
  getLastBackupTimestamp,
  parseAndValidateBackup,
  recordLastBackupTimestamp,
  safeSaveStorage,
  sanitizeWeightRanges,
  savePrefs
} from "../core/storage.js";
import { escapeHtml } from "../core/metrics.js";
import { THEMES, applyTheme } from "../ui/theme.js";
import { showToast } from "../ui/toast.js";
import { openConfirmDeleteModal } from "../ui/modal.js";

export function initSettingsModule(ctx) {
  const { state, onThemeApplied, onProfileOrUnitChanged, onRoutinesChanged, onFullReload } = ctx;
  let pendingImportPayload = null;

  function renderThemePicker() {
    const grid = document.getElementById("theme-picker-grid");
    const sysBtn = document.getElementById("theme-system-btn");
    if (!grid) return;

    const currentPref = state.prefs.theme || "carbon";
    if (sysBtn) {
      const isSys = currentPref === "system";
      sysBtn.className = isSys
        ? "min-h-[34px] px-3 py-1 rounded-xl border text-xs font-bold gb-pill-accent"
        : "min-h-[34px] px-3 py-1 rounded-xl border text-xs font-semibold bg-elevated border-border-strong text-muted hover:text-ink";
    }

    grid.innerHTML = THEMES.map((t) => {
      const active = currentPref === t.id;
      const dots = t.swatches
        .map((hex) => `<span class="w-4 h-4 rounded-full border border-black/20" style="background-color:${hex}"></span>`)
        .join("");
      return `
        <button type="button" data-theme-id="${t.id}" class="theme-card-btn ripple-host text-left p-3 rounded-xl border transition-colors ${
          active ? "border-accent bg-elevated ring-2 ring-accent/35" : "border-border-subtle bg-elevated/60 hover:bg-elevated"
        }">
          <div class="flex items-center justify-between gap-1.5">
            <span class="text-xs font-bold text-ink truncate">${escapeHtml(t.name)}</span>
            ${active ? `<span class="w-2 h-2 rounded-full bg-accent shrink-0"></span>` : ""}
          </div>
          <div class="text-[11px] text-muted mt-0.5 truncate">${escapeHtml(t.desc)}</div>
          <div class="flex items-center gap-1.5 mt-2">${dots}</div>
        </button>
      `;
    }).join("");

    grid.querySelectorAll(".theme-card-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.prefs.theme = btn.dataset.themeId;
        savePrefs(state.prefs);
        applyTheme(state.prefs.theme);
        renderThemePicker();
        onThemeApplied?.();
        showToast(`已切換主題：${THEMES.find((x) => x.id === state.prefs.theme)?.name || state.prefs.theme}`);
      });
    });
  }

  document.getElementById("theme-system-btn")?.addEventListener("click", () => {
    state.prefs.theme = "system";
    savePrefs(state.prefs);
    applyTheme("system");
    renderThemePicker();
    onThemeApplied?.();
    showToast("已切換為跟隨系統深淺色");
  });

  function syncSettingsInputs() {
    const gEl = document.getElementById("pref-gender");
    const hEl = document.getElementById("pref-height");
    const aEl = document.getElementById("pref-age");
    if (gEl) gEl.value = state.prefs.profile.gender || "male";
    if (hEl) hEl.value = String(state.prefs.profile.heightCm || 175);
    if (aEl) aEl.value = String(state.prefs.profile.age || 30);

    const uEl = document.getElementById("pref-default-unit");
    const rEl = document.getElementById("pref-rest-sec");
    const sEl = document.getElementById("pref-rest-sound");
    const holdEl = document.getElementById("pref-hold-ms");
    if (uEl) uEl.value = state.prefs.defaultUnit || "kg";
    if (rEl) rEl.value = String(state.prefs.restSec || 90);
    if (sEl) sEl.value = state.prefs.restSound || "on";
    if (holdEl) holdEl.value = String(state.prefs.holdMs || 400);

    ["small", "medium", "large"].forEach((tier) => {
      const minEl = document.getElementById(`range-${tier}-min`);
      const maxEl = document.getElementById(`range-${tier}-max`);
      if (minEl) minEl.value = String(state.prefs.weightRanges[tier].minKg);
      if (maxEl) maxEl.value = String(state.prefs.weightRanges[tier].maxKg);
    });
    const sumEl = document.getElementById("settings-ranges-summary");
    if (sumEl) {
      const s = state.prefs.weightRanges.small;
      const m = state.prefs.weightRanges.medium;
      const l = state.prefs.weightRanges.large;
      sumEl.textContent = `小 ${s.minKg}–${s.maxKg} · 中 ${m.minKg}–${m.maxKg} · 大 ${l.minKg}–${l.maxKg} kg`;
    }
  }

  function updateBackupStats() {
    const badge = document.getElementById("backup-stats-badge");
    if (badge) {
      badge.textContent = `訓練 ${state.workoutLogs.length} · 體態 ${state.bodyLogs.length} · 飲食 ${state.nutritionLogs.length} · 課表 ${state.routines.length}`;
    }
    const lastEl = document.getElementById("backup-last-at");
    const bannerEl = document.getElementById("backup-reminder-banner");
    const lastIso = getLastBackupTimestamp();
    const days = getDaysSinceLastBackup();
    if (lastEl) {
      lastEl.textContent = lastIso ? `上次備份：${lastIso.slice(0, 10)}（${days === 0 ? "今天" : `${days} 天前`}）` : "上次備份：尚未備份";
    }
    const hasData = state.workoutLogs.length > 0 || state.bodyLogs.length > 0 || state.nutritionLogs.length > 0;
    if (bannerEl) {
      const showReminder = hasData && (days === null || days >= 14);
      bannerEl.classList.toggle("hidden", !showReminder);
      const txtEl = document.getElementById("backup-reminder-text");
      if (txtEl && days !== null && days >= 14) {
        txtEl.textContent = `距離上次備份已過 ${days} 天，建議匯出 JSON 備份以防遺失資料`;
      }
    }
  }

  function renderSettingsPackButtons() {
    const wrap = document.getElementById("settings-pack-buttons");
    if (!wrap) return;
    wrap.innerHTML = ROUTINE_PRESET_PACKS.map(
      (pack) => `
      <button type="button" data-pack-id="${pack.id}" class="settings-pack-btn ripple-host text-left p-2.5 rounded-xl bg-surface hover:bg-border-subtle border border-border-subtle">
        <div class="text-xs font-bold text-ink">${escapeHtml(pack.name)}</div>
        <div class="text-[10px] text-muted mt-0.5">${escapeHtml(pack.badge)}</div>
      </button>
    `
    ).join("");
    wrap.querySelectorAll(".settings-pack-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const pack = ROUTINE_PRESET_PACKS.find((p) => p.id === btn.dataset.packId);
        if (!pack) return;
        state.routines = JSON.parse(JSON.stringify(pack.routines));
        safeSaveStorage(STORAGE_KEYS.routines, state.routines);
        onRoutinesChanged?.();
        updateBackupStats();
        showToast(`已套用「${pack.name}」課表`);
      });
    });
  }

  // Bind profile & preference inputs
  ["pref-gender", "pref-height", "pref-age"].forEach((id) => {
    document.getElementById(id)?.addEventListener("change", () => {
      state.prefs.profile = {
        gender: document.getElementById("pref-gender")?.value === "female" ? "female" : "male",
        heightCm: Math.min(230, Math.max(120, parseFloat(document.getElementById("pref-height")?.value) || 175)),
        age: Math.min(100, Math.max(12, parseInt(document.getElementById("pref-age")?.value, 10) || 30))
      };
      savePrefs(state.prefs);
      syncSettingsInputs();
      onProfileOrUnitChanged?.();
      showToast("已更新個人資料");
    });
  });

  document.getElementById("pref-default-unit")?.addEventListener("change", (e) => {
    state.prefs.defaultUnit = e.target.value === "lbs" ? "lbs" : "kg";
    savePrefs(state.prefs);
    onProfileOrUnitChanged?.();
    showToast(`已將預設重量單位改為 ${state.prefs.defaultUnit}`);
  });

  document.getElementById("pref-rest-sec")?.addEventListener("change", (e) => {
    state.prefs.restSec = parseInt(e.target.value, 10) || 90;
    savePrefs(state.prefs);
    showToast(`預設組間休息已改為 ${state.prefs.restSec} 秒`);
  });

  document.getElementById("pref-rest-sound")?.addEventListener("change", (e) => {
    state.prefs.restSound = e.target.value === "off" ? "off" : "on";
    savePrefs(state.prefs);
    showToast(state.prefs.restSound === "on" ? "已開啟休息結束提示音" : "已切換為靜音模式");
  });

  document.getElementById("pref-hold-ms")?.addEventListener("change", (e) => {
    state.prefs.holdMs = parseInt(e.target.value, 10) || 400;
    savePrefs(state.prefs);
    showToast("已更新長按靈敏度");
  });

  // Weight Ranges Collapsible
  const rangesToggle = document.getElementById("settings-ranges-toggle");
  const rangesBody = document.getElementById("settings-ranges-body");
  const rangesChev = document.getElementById("settings-ranges-chevron");
  rangesToggle?.addEventListener("click", () => {
    const isOpen = !rangesBody.classList.contains("hidden");
    rangesBody.classList.toggle("hidden", isOpen);
    rangesToggle.setAttribute("aria-expanded", isOpen ? "false" : "true");
    if (rangesChev) rangesChev.style.transform = isOpen ? "rotate(0deg)" : "rotate(180deg)";
  });

  document.querySelectorAll(".weight-range-input").forEach((inp) => {
    inp.addEventListener("change", () => {
      const next = {
        small: {
          minKg: parseFloat(document.getElementById("range-small-min")?.value),
          maxKg: parseFloat(document.getElementById("range-small-max")?.value)
        },
        medium: {
          minKg: parseFloat(document.getElementById("range-medium-min")?.value),
          maxKg: parseFloat(document.getElementById("range-medium-max")?.value)
        },
        large: {
          minKg: parseFloat(document.getElementById("range-large-min")?.value),
          maxKg: parseFloat(document.getElementById("range-large-max")?.value)
        }
      };
      state.prefs.weightRanges = sanitizeWeightRanges(next);
      savePrefs(state.prefs);
      syncSettingsInputs();
      onRoutinesChanged?.();
      showToast("已更新重量滾輪區間");
    });
  });

  document.getElementById("reset-weight-ranges-btn")?.addEventListener("click", () => {
    state.prefs.weightRanges = sanitizeWeightRanges(DEFAULT_WEIGHT_RANGES);
    savePrefs(state.prefs);
    syncSettingsInputs();
    onRoutinesChanged?.();
    showToast("已恢復預設重量滾輪區間");
  });

  // Export JSON v2.0
  document.getElementById("backup-export-btn")?.addEventListener("click", () => {
    const now = new Date();
    const pad2 = (n) => String(n).padStart(2, "0");
    const dateTag = `${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}`;
    const payload = buildBackupPayload(state);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `GymBro_Backup_${dateTag}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    recordLastBackupTimestamp();
    updateBackupStats();
    showToast(`已匯出備份檔 GymBro_Backup_${dateTag}.json`);
  });

  // Import JSON
  const importBtn = document.getElementById("backup-import-btn");
  const importFileInp = document.getElementById("backup-import-file");
  const importConfirmBox = document.getElementById("backup-import-confirm");
  const importSummaryEl = document.getElementById("backup-import-summary");

  importBtn?.addEventListener("click", () => {
    if (!importFileInp) return;
    importFileInp.value = "";
    importFileInp.click();
  });

  importFileInp?.addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = parseAndValidateBackup(reader.result);
        pendingImportPayload = parsed.data;
        const d = parsed.data;
        const timeLabel = parsed.exportedAt ? parsed.exportedAt.slice(0, 10) : "未知日期";
        if (importSummaryEl) {
          importSummaryEl.innerHTML = `<strong>準備還原備份（${escapeHtml(timeLabel)} · v${escapeHtml(parsed.version)}）：</strong>訓練紀錄 <strong>${d.workoutLogs.length}</strong> 筆、體態紀錄 <strong>${d.bodyLogs.length}</strong> 筆、飲食紀錄 <strong>${d.nutritionLogs.length}</strong> 筆、自訂動作 <strong>${d.customExercises.length}</strong> 個。確認後將覆蓋目前資料。`;
        }
        importConfirmBox?.classList.remove("hidden");
      } catch (_) {
        showToast("JSON 格式不符，請確認選擇正確的 GymBro 備份檔");
      }
    };
    reader.readAsText(file);
  });

  document.getElementById("backup-import-cancel")?.addEventListener("click", () => {
    pendingImportPayload = null;
    importConfirmBox?.classList.add("hidden");
  });

  document.getElementById("backup-import-apply")?.addEventListener("click", () => {
    if (!pendingImportPayload) return;
    applyBackupDataToState(state, pendingImportPayload);
    pendingImportPayload = null;
    importConfirmBox?.classList.add("hidden");
    applyTheme(state.prefs.theme);
    renderThemePicker();
    syncSettingsInputs();
    updateBackupStats();
    onFullReload?.();
    showToast("已成功還原所有備份資料！");
  });

  // Wipe All Data
  document.getElementById("settings-wipe-all-btn")?.addEventListener("click", () => {
    openConfirmDeleteModal(
      "清除本機所有資料",
      "確定要清除所有訓練、體態、飲食與自訂設定嗎？此動作無法復原。",
      () => {
        Object.values(STORAGE_KEYS).forEach((k) => {
          try { localStorage.removeItem(k); } catch (_) {}
        });
        window.location.reload();
      }
    );
  });

  function renderSettingsPage() {
    renderThemePicker();
    syncSettingsInputs();
    renderSettingsPackButtons();
    updateBackupStats();
  }

  return {
    renderSettingsPage,
    updateBackupStats,
    syncSettingsInputs
  };
}
