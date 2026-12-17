export const THEMES = [
  {
    id: "carbon",
    name: "Carbon Graphite",
    desc: "預設深灰碳黑＋天藍",
    swatches: ["#0D1014", "#151921", "#38BDF8", "#10B981"]
  },
  {
    id: "light",
    name: "Studio Light",
    desc: "純淨高對比淺色",
    swatches: ["#F4F6F9", "#FFFFFF", "#0284C7", "#059669"]
  },
  {
    id: "emerald",
    name: "Midnight Emerald",
    desc: "深夜暗綠運動風",
    swatches: ["#08110E", "#0F1C17", "#34D399", "#2DD4BF"]
  },
  {
    id: "amber",
    name: "Obsidian Amber",
    desc: "曜石黑＋暖橘力量感",
    swatches: ["#110E0B", "#1B1612", "#F59E0B", "#10B981"]
  }
];

let activeThemePref = "carbon";
let themeChangeListeners = [];
let mediaQueryBound = false;

export function resolveEffectiveTheme(pref) {
  if (pref === "system") {
    const prefersLight = window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches;
    return prefersLight ? "light" : "carbon";
  }
  if (THEMES.some((t) => t.id === pref)) return pref;
  return "carbon";
}

export function applyTheme(pref = "carbon") {
  activeThemePref = pref;
  const resolved = resolveEffectiveTheme(pref);
  document.documentElement.dataset.theme = resolved;

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    const cs = getComputedStyle(document.documentElement);
    const canvas = cs.getPropertyValue("--gb-canvas").trim() || "#0D1014";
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
    grid: val("--chart-grid", "rgba(142, 152, 168, 0.12)"),
    tick: val("--chart-tick", "#8E98A8"),
    legend: val("--chart-legend", "#CBD5E1"),
    tooltipBg: val("--chart-tooltip-bg", "#1E242E"),
    ink: val("--gb-ink", "#F3F5F8"),
    border: val("--gb-border", "#272E3A"),
    accent: val("--gb-accent", "#38BDF8"),
    done: val("--gb-done", "#10B981"),
    warn: val("--gb-warn", "#F59E0B"),
    s1: val("--chart-s1", "#38BDF8"),
    s2: val("--chart-s2", "#10B981"),
    s3: val("--chart-s3", "#F59E0B"),
    s4: val("--chart-s4", "#F472B6")
  };
}
