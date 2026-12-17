import { DEFAULT_ROUTINES, DEFAULT_ROUTINE_TEMPLATES } from "../data/routines.js";
import { DEFAULT_NUTRITION_PRESETS } from "../data/foods.js";

export const STORAGE_KEYS = {
  workoutLogs: "gymbro_v2_workout_logs",
  bodyLogs: "gymbro_v2_body_logs",
  nutritionLogs: "gymbro_v2_nutrition_logs",
  nutritionPresets: "gymbro_v2_nutrition_presets",
  customExercises: "gymbro_v2_custom_exercises",
  routines: "gymbro_v2_routines",
  routineTemplates: "gymbro_v2_routine_templates",
  prefs: "gymbro_v2_prefs",
  todayDraft: "gymbro_v2_today_draft",
  onboarded: "gymbro_v2_onboarded",
  lastBackupAt: "gymbro_v2_last_backup_at"
};

export const DEFAULT_WEIGHT_RANGES = {
  small: { minKg: 0, maxKg: 30 },
  medium: { minKg: 0, maxKg: 80 },
  large: { minKg: 0, maxKg: 180 }
};

export const DEFAULT_PREFS = {
  theme: "midnight",
  defaultUnit: "kg",
  restSec: 90,
  restSound: "on",
  holdMs: 400,
  profile: {
    gender: "male",
    heightCm: 175,
    age: 30
  },
  nutActivity: 1.45,
  nutDeficit: -200,
  weightRanges: JSON.parse(JSON.stringify(DEFAULT_WEIGHT_RANGES))
};

export function safeLoadStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (_) {
    return fallback;
  }
}

export function safeSaveStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (_) {}
}

export function sanitizeWeightRanges(raw) {
  const out = {};
  ["small", "medium", "large"].forEach((tier) => {
    const def = DEFAULT_WEIGHT_RANGES[tier];
    const src = (raw && raw[tier]) || {};
    let minKg = parseFloat(src.minKg);
    let maxKg = parseFloat(src.maxKg);
    if (!Number.isFinite(minKg) || minKg < 0) minKg = def.minKg;
    if (!Number.isFinite(maxKg) || maxKg <= minKg) maxKg = Math.max(minKg + 10, def.maxKg);
    minKg = Math.min(490, Math.round(minKg * 10) / 10);
    maxKg = Math.min(500, Math.max(minKg + 1, Math.round(maxKg * 10) / 10));
    out[tier] = { minKg, maxKg };
  });
  return out;
}

export function loadPrefs() {
  const saved = safeLoadStorage(STORAGE_KEYS.prefs, {});
  const merged = {
    ...DEFAULT_PREFS,
    ...(saved && typeof saved === "object" ? saved : {}),
    profile: {
      ...DEFAULT_PREFS.profile,
      ...(saved?.profile || {})
    },
    weightRanges: sanitizeWeightRanges(saved?.weightRanges)
  };
  if (merged.theme === "carbon") merged.theme = "midnight";
  return merged;
}

export function savePrefs(prefs) {
  safeSaveStorage(STORAGE_KEYS.prefs, prefs);
}

export function createInitialAppState() {
  const workoutLogs = safeLoadStorage(STORAGE_KEYS.workoutLogs, []);
  const bodyLogs = safeLoadStorage(STORAGE_KEYS.bodyLogs, []);
  const nutritionLogs = safeLoadStorage(STORAGE_KEYS.nutritionLogs, []);
  const savedPresets = safeLoadStorage(STORAGE_KEYS.nutritionPresets, null);
  const nutritionPresets = Array.isArray(savedPresets)
    ? savedPresets
    : JSON.parse(JSON.stringify(DEFAULT_NUTRITION_PRESETS));
  const customExercises = safeLoadStorage(STORAGE_KEYS.customExercises, []);
  const savedRoutines = safeLoadStorage(STORAGE_KEYS.routines, null);
  const routines = Array.isArray(savedRoutines) && savedRoutines.length
    ? savedRoutines
    : JSON.parse(JSON.stringify(DEFAULT_ROUTINES));
  const savedTemplates = safeLoadStorage(STORAGE_KEYS.routineTemplates, null);
  const routineTemplates = Array.isArray(savedTemplates)
    ? savedTemplates
    : JSON.parse(JSON.stringify(DEFAULT_ROUTINE_TEMPLATES));

  return {
    workoutLogs: Array.isArray(workoutLogs) ? workoutLogs : [],
    bodyLogs: Array.isArray(bodyLogs) ? bodyLogs : [],
    nutritionLogs: Array.isArray(nutritionLogs) ? nutritionLogs : [],
    nutritionPresets,
    customExercises: Array.isArray(customExercises) ? customExercises : [],
    routines,
    routineTemplates,
    prefs: loadPrefs()
  };
}

export function recordLastBackupTimestamp() {
  const iso = new Date().toISOString();
  safeSaveStorage(STORAGE_KEYS.lastBackupAt, iso);
  return iso;
}

export function getLastBackupTimestamp() {
  return safeLoadStorage(STORAGE_KEYS.lastBackupAt, null);
}

export function getDaysSinceLastBackup() {
  const iso = getLastBackupTimestamp();
  if (!iso) return null;
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 0) return 0;
  return Math.floor(ms / 86400000);
}

export function buildBackupPayload(state) {
  return {
    app: "GymBro",
    version: "2.0",
    exportedAt: new Date().toISOString(),
    data: {
      workoutLogs: state.workoutLogs,
      bodyLogs: state.bodyLogs,
      nutritionLogs: state.nutritionLogs,
      nutritionPresets: state.nutritionPresets,
      customExercises: state.customExercises,
      routines: state.routines,
      routineTemplates: state.routineTemplates,
      preferences: state.prefs
    }
  };
}

export function parseAndValidateBackup(rawText) {
  const parsed = JSON.parse(String(rawText || ""));
  const d = parsed && parsed.data ? parsed.data : parsed;
  if (!d || typeof d !== "object") {
    throw new Error("INVALID_STRUCTURE");
  }
  const hasAny =
    Array.isArray(d.workoutLogs) ||
    Array.isArray(d.bodyLogs) ||
    Array.isArray(d.nutritionLogs) ||
    Array.isArray(d.routines) ||
    Array.isArray(d.combosConfig) ||
    Array.isArray(d.customExercises);
  if (!hasAny) {
    throw new Error("INVALID_STRUCTURE");
  }
  return {
    exportedAt: parsed.exportedAt || null,
    version: parsed.version || "1.0",
    data: {
      workoutLogs: Array.isArray(d.workoutLogs) ? d.workoutLogs : [],
      bodyLogs: Array.isArray(d.bodyLogs) ? d.bodyLogs : [],
      nutritionLogs: Array.isArray(d.nutritionLogs) ? d.nutritionLogs : [],
      nutritionPresets: Array.isArray(d.nutritionPresets) ? d.nutritionPresets : null,
      customExercises: Array.isArray(d.customExercises) ? d.customExercises : [],
      routines: Array.isArray(d.routines) ? d.routines : (Array.isArray(d.combosConfig) ? d.combosConfig : null),
      routineTemplates: Array.isArray(d.routineTemplates)
        ? d.routineTemplates
        : (Array.isArray(d.presetCombos) ? d.presetCombos : null),
      preferences: d.preferences || null
    }
  };
}

export function applyBackupDataToState(state, data) {
  if (Array.isArray(data.workoutLogs)) {
    state.workoutLogs = data.workoutLogs;
    safeSaveStorage(STORAGE_KEYS.workoutLogs, state.workoutLogs);
  }
  if (Array.isArray(data.bodyLogs)) {
    state.bodyLogs = data.bodyLogs;
    safeSaveStorage(STORAGE_KEYS.bodyLogs, state.bodyLogs);
  }
  if (Array.isArray(data.nutritionLogs)) {
    state.nutritionLogs = data.nutritionLogs;
    safeSaveStorage(STORAGE_KEYS.nutritionLogs, state.nutritionLogs);
  }
  if (Array.isArray(data.nutritionPresets)) {
    state.nutritionPresets = data.nutritionPresets;
    safeSaveStorage(STORAGE_KEYS.nutritionPresets, state.nutritionPresets);
  }
  if (Array.isArray(data.customExercises)) {
    state.customExercises = data.customExercises;
    safeSaveStorage(STORAGE_KEYS.customExercises, state.customExercises);
  }
  if (Array.isArray(data.routines) && data.routines.length) {
    state.routines = data.routines;
    safeSaveStorage(STORAGE_KEYS.routines, state.routines);
  }
  if (Array.isArray(data.routineTemplates)) {
    state.routineTemplates = data.routineTemplates;
    safeSaveStorage(STORAGE_KEYS.routineTemplates, state.routineTemplates);
  }
  if (data.preferences && typeof data.preferences === "object") {
    state.prefs = {
      ...DEFAULT_PREFS,
      ...state.prefs,
      ...data.preferences,
      profile: {
        ...DEFAULT_PREFS.profile,
        ...(state.prefs.profile || {}),
        ...(data.preferences.profile || {})
      },
      weightRanges: sanitizeWeightRanges(data.preferences.weightRanges || state.prefs.weightRanges)
    };
    savePrefs(state.prefs);
  }
  safeSaveStorage(STORAGE_KEYS.onboarded, true);
  recordLastBackupTimestamp();
}
