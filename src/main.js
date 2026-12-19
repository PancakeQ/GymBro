import "./styles/tokens.css";
import "./styles/app.css";

import { createInitialAppState } from "./core/storage.js";
import { getTodayISO } from "./core/metrics.js";
import { applyTheme, onThemeChange } from "./ui/theme.js";
import { initDelegatedRipple, initSheetDragDismiss } from "./ui/gestures.js";
import { hydrateStaticIcons, setBottomNavIcons } from "./ui/icons.js";
import { initWorkoutModule } from "./features/workout.js";
import { initBodyModule } from "./features/body.js";
import { initRecordsModule } from "./features/records.js";
import { initNutritionModule } from "./features/nutrition.js";
import { initSettingsModule } from "./features/settings.js";
import { initOnboardingModule } from "./features/onboarding.js";

function bootstrap() {
  hydrateStaticIcons();
  initDelegatedRipple();
  initSheetDragDismiss();

  const state = createInitialAppState();
  applyTheme(state.prefs.theme || "midnight");

  const todayISO = getTodayISO();
  const tdEl = document.getElementById("today-date");
  const bdEl = document.getElementById("body-date");
  const ldEl = document.getElementById("log-date");
  if (tdEl) tdEl.value = todayISO;
  if (bdEl) bdEl.value = todayISO;
  if (ldEl) ldEl.value = todayISO;

  let activeMainTab = "today";
  let lastNonSettingsTab = "today";

  const sections = {
    today: document.getElementById("section-today"),
    body: document.getElementById("section-body"),
    records: document.getElementById("section-records"),
    nutrition: document.getElementById("section-nutrition"),
    settings: document.getElementById("section-settings")
  };

  let workoutMod;
  let bodyMod;
  let recordsMod;
  let nutritionMod;
  let settingsMod;

  function switchTab(tab) {
    if (tab !== "settings") lastNonSettingsTab = tab;
    activeMainTab = tab;

    Object.keys(sections).forEach((k) => {
      const sec = sections[k];
      if (!sec) return;
      if (k === tab) {
        sec.classList.remove("hidden", "tab-enter");
        void sec.offsetWidth;
        sec.classList.add("tab-enter");
      } else {
        sec.classList.add("hidden");
        sec.classList.remove("tab-enter");
      }
    });

    document.querySelectorAll(".desktop-tab-btn").forEach((btn) => {
      const on = btn.dataset.tab === tab;
      btn.className = on
        ? "desktop-tab-btn px-4 py-2 rounded-full text-xs sm:text-sm font-bold whitespace-nowrap bg-accent text-accent-ink"
        : "desktop-tab-btn px-4 py-2 rounded-full text-xs sm:text-sm font-medium whitespace-nowrap bg-surface text-muted hover:text-ink";
    });

    document.querySelectorAll(".mob-tab-btn").forEach((btn) => {
      const on = btn.dataset.mobTab === tab;
      btn.className = on
        ? "mob-tab-btn mob-tab-active flex flex-col items-center justify-center gap-0.5 py-1 rounded-2xl text-accent"
        : "mob-tab-btn flex flex-col items-center justify-center gap-0.5 py-1 rounded-2xl text-muted";
      const label = btn.querySelector("span:last-child");
      if (label) label.className = on ? "text-xs font-bold" : "text-xs font-medium";
    });
    setBottomNavIcons(tab);

    if (tab === "body") bodyMod?.renderBodySection();
    if (tab === "records") recordsMod?.setRecordPage(recordsMod.getActiveRecordPage());
    if (tab === "nutrition") nutritionMod?.updateNutritionCalc();
    if (tab === "settings") settingsMod?.renderSettingsPage();

    const scroller = document.getElementById("app-scroll");
    if (scroller) scroller.scrollTop = 0;
  }

  workoutMod = initWorkoutModule({
    state,
    onGotoToday: () => switchTab("today"),
    onWorkoutSaved: () => {
      recordsMod?.renderCharts();
      recordsMod?.renderHistory(document.getElementById("history-search")?.value || "");
    },
    onDataChanged: () => settingsMod?.updateBackupStats()
  });

  bodyMod = initBodyModule({
    state,
    onBodyWeightChanged: () => nutritionMod?.updateNutritionCalc(),
    onDataChanged: () => settingsMod?.updateBackupStats()
  });

  recordsMod = initRecordsModule({
    state,
    getAllExercises: () => workoutMod.getAllExercises(),
    onLogsChanged: () => workoutMod.reloadFromState(),
    onDataChanged: () => settingsMod?.updateBackupStats()
  });

  nutritionMod = initNutritionModule({
    state,
    onGotoBody: () => switchTab("body"),
    onDataChanged: () => settingsMod?.updateBackupStats()
  });

  settingsMod = initSettingsModule({
    state,
    onThemeApplied: () => {
      if (activeMainTab === "body") bodyMod.renderBodyChart();
      if (activeMainTab === "records") recordsMod.renderCharts();
    },
    onProfileOrUnitChanged: () => {
      bodyMod.renderBodySection();
      nutritionMod.updateNutritionCalc();
      workoutMod.renderTodayPage();
    },
    onRoutinesChanged: () => workoutMod.reloadFromState(),
    onFullReload: () => {
      workoutMod.reloadFromState();
      bodyMod.renderBodySection();
      recordsMod.renderCharts();
      recordsMod.renderHistory(document.getElementById("history-search")?.value || "");
      nutritionMod.updateNutritionCalc();
      nutritionMod.renderNutritionPresets();
      nutritionMod.renderNutritionLogs();
      settingsMod.renderSettingsPage();
    }
  });

  const onboardingMod = initOnboardingModule({
    state,
    onComplete: () => {
      workoutMod.reloadFromState();
      bodyMod.renderBodySection();
      nutritionMod.updateNutritionCalc();
      settingsMod.renderSettingsPage();
    }
  });

  // Navigation Listeners
  document.querySelectorAll(".desktop-tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });
  document.querySelectorAll(".mob-tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.mobTab));
  });
  document.getElementById("open-settings-btn")?.addEventListener("click", () => switchTab("settings"));
  document.getElementById("settings-back-btn")?.addEventListener("click", () => switchTab(lastNonSettingsTab || "today"));

  // Re-render charts whenever theme resolves dynamically
  onThemeChange(() => {
    if (!document.getElementById("section-body")?.classList.contains("hidden")) bodyMod.renderBodyChart();
    if (!document.getElementById("section-records")?.classList.contains("hidden")) recordsMod.renderCharts();
  });

  let lastKnownTodayISO = todayISO;
  const manualDatePicked = { body: false, log: false };
  bdEl?.addEventListener("change", () => {
    manualDatePicked.body = bdEl.value !== getTodayISO();
  });
  ldEl?.addEventListener("change", () => {
    manualDatePicked.log = ldEl.value !== getTodayISO();
  });

  function syncDatesToRealToday() {
    const realToday = getTodayISO();
    if (realToday === lastKnownTodayISO) return;
    const prevToday = lastKnownTodayISO;
    lastKnownTodayISO = realToday;

    workoutMod?.syncDateIfNeeded(prevToday, realToday);

    if (bdEl && (!manualDatePicked.body || bdEl.value === prevToday || !bdEl.value)) {
      bdEl.value = realToday;
      manualDatePicked.body = false;
      bodyMod?.renderBodySection();
    }
    if (ldEl && (!manualDatePicked.log || ldEl.value === prevToday || !ldEl.value)) {
      ldEl.value = realToday;
      manualDatePicked.log = false;
      nutritionMod?.renderNutritionLogs();
    }
  }

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) syncDatesToRealToday();
  });
  window.addEventListener("focus", syncDatesToRealToday);
  window.addEventListener("pageshow", syncDatesToRealToday);
  setInterval(syncDatesToRealToday, 60000);

  // Initial Renders
  setBottomNavIcons("today");
  workoutMod.renderTodayPage();
  workoutMod.renderWorkoutSessionUI();
  if (workoutMod.isRestActive()) workoutMod.renderRestTimerUI();
  bodyMod.renderBodySection();
  nutritionMod.updateNutritionCalc();
  nutritionMod.renderNutritionPresets();
  nutritionMod.renderNutritionLogs();
  settingsMod.renderSettingsPage();
  onboardingMod.maybeShow();
}

bootstrap();
