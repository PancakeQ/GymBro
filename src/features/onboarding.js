import { ROUTINE_PRESET_PACKS } from "../data/routines.js";
import { STORAGE_KEYS, applyBackupDataToState, parseAndValidateBackup, safeLoadStorage, safeSaveStorage, savePrefs } from "../core/storage.js";
import { escapeHtml } from "../core/metrics.js";
import { applyTheme } from "../ui/theme.js";
import { showToast } from "../ui/toast.js";

export function initOnboardingModule(ctx) {
  const { state, onComplete } = ctx;
  const modal = document.getElementById("onboarding-modal");
  const packListEl = document.getElementById("ob-pack-list");
  if (!modal || !packListEl) return { maybeShow: () => {} };

  let selectedPackId = "ppl";

  function renderPackOptions() {
    packListEl.innerHTML = ROUTINE_PRESET_PACKS.map((p) => {
      const active = p.id === selectedPackId;
      return `
        <button type="button" data-ob-pack="${p.id}" class="ob-pack-opt w-full text-left px-3 py-2.5 rounded-xl border flex items-center justify-between gap-2 ${
          active ? "gb-pill-accent border" : "bg-elevated border-border-subtle text-ink"
        }">
          <div class="min-w-0">
            <div class="font-bold text-xs text-ink">${escapeHtml(p.name)}</div>
            <div class="text-[11px] text-muted truncate">${escapeHtml(p.desc)}</div>
          </div>
          <span class="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-surface border border-border-subtle text-muted shrink-0">${escapeHtml(p.badge)}</span>
        </button>
      `;
    }).join("");

    packListEl.querySelectorAll(".ob-pack-opt").forEach((btn) => {
      btn.addEventListener("click", () => {
        selectedPackId = btn.dataset.obPack;
        renderPackOptions();
      });
    });
  }

  function closeOnboarding() {
    safeSaveStorage(STORAGE_KEYS.onboarded, true);
    modal.classList.add("hidden");
  }

  document.getElementById("ob-start-btn")?.addEventListener("click", () => {
    const g = document.getElementById("ob-gender")?.value === "female" ? "female" : "male";
    const h = Math.min(230, Math.max(120, parseFloat(document.getElementById("ob-height")?.value) || 175));
    const a = Math.min(100, Math.max(12, parseInt(document.getElementById("ob-age")?.value, 10) || 30));
    const u = document.getElementById("ob-unit")?.value === "lbs" ? "lbs" : "kg";

    state.prefs.profile = { gender: g, heightCm: h, age: a };
    state.prefs.defaultUnit = u;
    savePrefs(state.prefs);

    const pack = ROUTINE_PRESET_PACKS.find((p) => p.id === selectedPackId);
    if (pack) {
      state.routines = JSON.parse(JSON.stringify(pack.routines));
      safeSaveStorage(STORAGE_KEYS.routines, state.routines);
    }

    closeOnboarding();
    onComplete?.();
    showToast("設定完成！開始你的訓練吧");
  });

  document.getElementById("ob-skip-btn")?.addEventListener("click", () => {
    closeOnboarding();
    onComplete?.();
  });

  document.getElementById("ob-import-btn")?.addEventListener("click", () => {
    const inp = document.createElement("input");
    inp.type = "file";
    inp.accept = ".json,application/json";
    inp.addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = parseAndValidateBackup(reader.result);
          applyBackupDataToState(state, parsed.data);
          applyTheme(state.prefs.theme);
          closeOnboarding();
          onComplete?.();
          showToast("已成功匯入備份資料！");
        } catch (_) {
          showToast("JSON 格式不符，請確認選擇正確的 GymBro 備份檔");
        }
      };
      reader.readAsText(file);
    });
    inp.click();
  });

  function maybeShow() {
    const already = safeLoadStorage(STORAGE_KEYS.onboarded, false);
    const hasExistingData =
      state.workoutLogs.length > 0 || state.bodyLogs.length > 0 || state.nutritionLogs.length > 0;
    if (already || hasExistingData) return;
    renderPackOptions();
    modal.classList.remove("hidden");
  }

  return { maybeShow };
}
