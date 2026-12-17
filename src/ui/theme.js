export const THEMES = [
  {
    id: "midnight",
    name: "Midnight Neon",
    desc: "深邃午夜＋電光青與洋紅",
    swatches: ["#080B14", "#131826", "#22D3EE", "#F43F8E"]
  },
  {
    id: "light",
    name: "Studio Light",
    desc: "純淨高對比淺色",
    swatches: ["#F4F6FA", "#FFFFFF", "#0284C7", "#E11D48"]
  },
  {
    id: "emerald",
    name: "Midnight Emerald",
    desc: "深夜暗綠運動風",
    swatches: ["#08110E", "#0F1C17", "#34D399", "#38BDF8"]
  },
  {
    id: "amber",
    name: "Obsidian Amber",
    desc: "曜石黑＋暖橘力量感",
    swatches: ["#110E0B", "#1B1612", "#F59E0B", "#FB7185"]
  }
];

let activeThemePref = "midnight";
let themeChangeListeners = [];
let mediaQueryBound = false;

export function resolveEffectiveTheme(pref) {
  if (pref === "system") {
    const prefersLight = window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches;
    return prefersLight ? "light" : "midnight";
  }
  if (THEMES.some((t) => t.id === pref)) return pref;
  return "midnight";
}

export function applyTheme(pref = "midnight") {
  activeThemePref = pref;
  const resolved = resolveEffectiveTheme(pref);
  document.documentElement.dataset.theme = resolved;

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    const cs = getComputedStyle(document.documentElement);
    const canvas = cs.getPropertyValue("--gb-canvas").trim() || "#080B14";
    metaTheme.setAttribute("content", canvas);
  }

  if (!mediaQueryBound && window.matchMedia) {
    mediaQueryBound = true;
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const handler = () => {
      if (activeThemePref === "system") {
        applyTheme("system");
      }
    };
    if (mq.addEventListener) mq.addEventListener("change", handler);
  }

  themeChangeListeners.forEach((cb) => {
    try { cb(resolved, pref); } catch (_) {}
  });
}

export function onThemeChange(cb) {
  if (typeof cb === "function") themeChangeListeners.push(cb);
}

export function getChartThemeColors() {
  const cs = getComputedStyle(document.documentElement);
  const val = (name, fallback) => cs.getPropertyValue(name).trim() || fallback;
  return {
    grid: val("--chart-grid", "rgba(139, 151, 176, 0.10)"),
    tick: val("--chart-tick", "#8B97B0"),
    legend: val("--chart-legend", "#CBD5E1"),
    tooltipBg: val("--chart-tooltip-bg", "#1C2336"),
    ink: val("--gb-ink", "#F4F7FB"),
    border: val("--gb-border", "rgba(255, 255, 255, 0.08)"),
    accent: val("--gb-accent", "#22D3EE"),
    highlight: val("--gb-highlight", "#F43F8E"),
    done: val("--gb-done", "#2DD4BF"),
    warn: val("--gb-warn", "#FBBF24"),
    s1: val("--chart-s1", "#22D3EE"),
    s2: val("--chart-s2", "#2DD4BF"),
    s3: val("--chart-s3", "#FBBF24"),
    s4: val("--chart-s4", "#F43F8E")
  };
}
