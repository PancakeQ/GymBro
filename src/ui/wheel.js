import { escapeHtml } from "../core/metrics.js";

export const WHEEL_ITEM_H = 40;

export const WEIGHT_TIER_META = {
  small: {
    label: "小區間",
    short: "小區間",
    kgStep: 0.5,
    lbsStep: 1,
    cls: "gb-pill-done"
  },
  medium: {
    label: "中區間",
    short: "中區間",
    kgStep: 1,
    lbsStep: 2.5,
    cls: "gb-pill-accent"
  },
  large: {
    label: "大區間",
    short: "大區間",
    kgStep: 2.5,
    lbsStep: 5,
    cls: "gb-pill-warn"
  }
};

export function getWeightTierForItem(item) {
  if (item && (item.weightTier === "small" || item.weightTier === "medium" || item.weightTier === "large")) {
    return item.weightTier;
  }
  const id = String((item && item.libId) || "").toLowerCase();
  const name = String((item && item.name) || "").toLowerCase();
  const equip = String((item && item.equip) || "").toLowerCase();

  const isDumbbell = equip.includes("啞鈴") || equip.includes("dumbbell") || id.startsWith("db_") || id.includes("_db_");
  const isCable = equip.includes("cable") || equip.includes("滑輪") || id.includes("cable") || id.includes("facepull") || id.includes("tricep");
  const isLightIso =
    id.includes("fly") ||
    id.includes("lateral") ||
    id.includes("curl") ||
    (isDumbbell && (name.includes("fly") || name.includes("飛鳥") || name.includes("側平舉") || name.includes("raise") || name.includes("curl") || name.includes("彎舉")));
  const isMediumIso = isCable || isDumbbell;

  if (isLightIso) return "small";
  if (isMediumIso) return "medium";
  return "large";
}

export function getWeightStepForItem(item, unitOverride) {
  const unit = unitOverride || (item && item.unit) || "kg";
  const tier = getWeightTierForItem(item);
  const meta = WEIGHT_TIER_META[tier] || WEIGHT_TIER_META.large;
  return unit === "lbs" ? meta.lbsStep : meta.kgStep;
}

export function getWeightWheelOptions(centerWeight, unit, item, weightRangesPref) {
  const tier = getWeightTierForItem(item);
  const step = getWeightStepForItem(item, unit);
  const range = (weightRangesPref && weightRangesPref[tier]) || { minKg: 0, maxKg: 180 };
  const curNum = parseFloat(centerWeight) || 0;

  let minVal;
  let maxVal;
  if (unit === "lbs") {
    minVal = Math.max(0, Math.floor((range.minKg * 2.20462) / step) * step);
    maxVal = Math.max(minVal + step * 5, Math.ceil((range.maxKg * 2.20462) / step) * step);
  } else {
    minVal = Math.max(0, Math.floor(range.minKg / step) * step);
    maxVal = Math.max(minVal + step * 5, Math.ceil(range.maxKg / step) * step);
  }

  const opts = [];
  for (let v = minVal; v <= maxVal + 0.0001; v += step) {
    opts.push(Math.round(v * 10) / 10);
  }
  if (!opts.some((v) => Math.abs(v - curNum) < 0.01)) {
    opts.push(Math.round(curNum * 10) / 10);
    opts.sort((a, b) => a - b);
  }
  return opts;
}

export function getRepsWheelOptions() {
  const opts = [];
  for (let i = 0; i <= 30; i++) opts.push(i);
  for (let i = 35; i <= 60; i += 5) opts.push(i);
  return opts;
}

export function renderWheelPicker(type, idx, sIdx, currentVal, options, suffix, isLocked = false) {
  const curNum = parseFloat(currentVal) || 0;
  const itemsHtml = options
    .map((val) => {
      const isSel = Math.abs(val - curNum) < 0.01;
      return `<div data-wheel-val="${val}" class="wheel-item pr-6 pl-1 transition-colors ${isSel ? "text-lg font-extrabold text-ink" : "text-sm text-muted opacity-65"}">${val}</div>`;
    })
    .join("");

  return `
    <div class="wheel-slot">
      <div class="wheel-clip relative flex items-center justify-center border ${isLocked ? "border-done/35 opacity-60 pointer-events-none" : "border-border-strong"} rounded-xl px-0">
        <div class="wheel-band hidden pointer-events-none absolute inset-x-0 top-[40px] h-[40px] border-y"></div>
        <div data-wheel-type="${type}" data-idx="${idx}" data-set-idx="${sIdx}" class="wheel-drum w-full relative z-10">
          <div class="wheel-track">
            <div class="h-[40px] shrink-0"></div>
            ${itemsHtml}
            <div class="h-[40px] shrink-0"></div>
          </div>
        </div>
        <span class="pointer-events-none select-none absolute right-2 top-1/2 -translate-y-1/2 w-5 text-center text-xs leading-none text-muted flex items-center justify-center z-20">${escapeHtml(suffix)}</span>
      </div>
    </div>
  `;
}

export function closeAllWheels(exceptClip = null) {
  document.querySelectorAll(".wheel-clip.wheel-open").forEach((c) => {
    if (c === exceptClip) return;
    c.classList.remove("wheel-open");
    const b = c.querySelector(".wheel-band");
    if (b) b.classList.add("hidden");
  });
}

let docWheelListenerBound = false;

export function initWheelDrums({ getRow, onCommit }) {
  if (!docWheelListenerBound) {
    docWheelListenerBound = true;
    document.addEventListener("pointerdown", (e) => {
      if (!e.target.closest(".wheel-clip")) closeAllWheels(null);
    });
  }

  document.querySelectorAll(".wheel-drum").forEach((drum) => {
    const clip = drum.closest(".wheel-clip");
    const band = clip ? clip.querySelector(".wheel-band") : null;
    const track = drum.querySelector(".wheel-track");
    if (!clip || !track) return;

    const idx = parseInt(drum.dataset.idx, 10);
    const sIdx = parseInt(drum.dataset.setIdx, 10);
    const type = drum.dataset.wheelType;
    const row = getRow(idx, sIdx);
    if (!row) return;

    const targetVal = parseFloat(row[type]) || 0;
    const items = Array.from(track.querySelectorAll(".wheel-item"));
    const maxOffset = Math.max(0, (items.length - 1) * WHEEL_ITEM_H);

    let matchIndex = 0;
    let minDiff = Infinity;
    items.forEach((el, i) => {
      const d = Math.abs(parseFloat(el.dataset.wheelVal) - targetVal);
      if (d < minDiff) {
        minDiff = d;
        matchIndex = i;
      }
    });

    let currentOffset = matchIndex * WHEEL_ITEM_H;
    let activeIdx = matchIndex;
    let isDragging = false;
    let hasDragged = false;
    let activePointerId = null;
    let startY = 0;
    let startOffset = 0;
    let collapseTimer = null;
    let inertiaRaf = null;
    let wasBrakedFromInertia = false;
    let moveSamples = [];

    const stopInertia = () => {
      if (inertiaRaf !== null) {
        cancelAnimationFrame(inertiaRaf);
        inertiaRaf = null;
        return true;
      }
      return false;
    };

    const highlightIndex = (selIndex) => {
      activeIdx = selIndex;
      items.forEach((el, i) => {
        el.className =
          i === selIndex
            ? "wheel-item pr-6 pl-1 transition-colors text-lg font-extrabold text-ink"
            : "wheel-item pr-6 pl-1 transition-colors text-sm text-muted opacity-65";
      });
    };

    const setTrackOffset = (offset, animate = false) => {
      currentOffset = Math.max(0, Math.min(maxOffset, offset));
      track.style.transition = animate ? "transform 120ms cubic-bezier(0.22, 1, 0.36, 1)" : "none";
      track.style.transform = `translateY(${-currentOffset}px)`;
    };

    const openWheel = () => {
      closeAllWheels(clip);
      if (collapseTimer) {
        clearTimeout(collapseTimer);
        collapseTimer = null;
      }
      if (!clip.classList.contains("wheel-open")) {
        clip.classList.add("wheel-open");
        if (band) band.classList.remove("hidden");
      }
    };

    const scheduleCollapse = (delay = 220) => {
      if (isDragging || inertiaRaf !== null) return;
      if (collapseTimer) clearTimeout(collapseTimer);
      collapseTimer = setTimeout(() => {
        if (isDragging || inertiaRaf !== null) return;
        clip.classList.remove("wheel-open");
        if (band) band.classList.add("hidden");
      }, delay);
    };

    const commitIndex = (selIndex, collapseDelay = 220) => {
      stopInertia();
      const clamped = Math.max(0, Math.min(items.length - 1, selIndex));
      highlightIndex(clamped);
      setTrackOffset(clamped * WHEEL_ITEM_H, true);
      const newVal = parseFloat(items[clamped].dataset.wheelVal);
      onCommit(idx, sIdx, type, newVal);
      scheduleCollapse(collapseDelay);
    };

    const launchInertia = (initialVelPxPerMs) => {
      stopInertia();
      let vel = Math.max(-2.6, Math.min(2.6, initialVelPxPerMs));
      let lastTs = performance.now();
      const DECEL = 0.0028;

      const step = (ts) => {
        const dt = Math.min(32, Math.max(1, ts - lastTs));
        lastTs = ts;
        const nextOffset = currentOffset + vel * dt;

        if (nextOffset <= 0) {
          setTrackOffset(0, false);
          inertiaRaf = null;
          commitIndex(0, 260);
          return;
        }
        if (nextOffset >= maxOffset) {
          setTrackOffset(maxOffset, false);
          inertiaRaf = null;
          commitIndex(items.length - 1, 260);
          return;
        }

        setTrackOffset(nextOffset, false);
        highlightIndex(Math.max(0, Math.min(items.length - 1, Math.round(currentOffset / WHEEL_ITEM_H))));

        const sign = vel >= 0 ? 1 : -1;
        const mag = Math.max(0, Math.abs(vel) - DECEL * dt);
        vel = sign * mag;

        if (mag < 0.045) {
          inertiaRaf = null;
          commitIndex(Math.round(currentOffset / WHEEL_ITEM_H), 260);
          return;
        }
        inertiaRaf = requestAnimationFrame(step);
      };

      inertiaRaf = requestAnimationFrame(step);
    };

    setTrackOffset(currentOffset, false);

    drum.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
      wasBrakedFromInertia = stopInertia();
      isDragging = true;
      hasDragged = false;
      activePointerId = e.pointerId;
      startY = e.clientY;
      startOffset = currentOffset;
      moveSamples = [{ y: e.clientY, t: performance.now() }];
      openWheel();
      try {
        drum.setPointerCapture(e.pointerId);
      } catch (_) {}
    });

    drum.addEventListener("pointermove", (e) => {
      if (!isDragging || e.pointerId !== activePointerId) return;
      const dy = e.clientY - startY;
      if (Math.abs(dy) > 3) hasDragged = true;
      const now = performance.now();
      moveSamples.push({ y: e.clientY, t: now });
      if (moveSamples.length > 6) moveSamples.shift();
      setTrackOffset(startOffset - dy, false);
      const nearest = Math.max(0, Math.min(items.length - 1, Math.round(currentOffset / WHEEL_ITEM_H)));
      if (nearest !== activeIdx) highlightIndex(nearest);
    });

    const endDrag = (e) => {
      if (!isDragging || e.pointerId !== activePointerId) return;
      isDragging = false;
      activePointerId = null;

      if (!hasDragged) {
        if (wasBrakedFromInertia) {
          wasBrakedFromInertia = false;
          commitIndex(Math.round(currentOffset / WHEEL_ITEM_H), 400);
          return;
        }
        const rect = drum.getBoundingClientRect();
        const relY = e.clientY - rect.top;
        const stepDelta = relY < 40 ? -1 : relY > 80 ? 1 : 0;
        commitIndex(activeIdx + stepDelta, 600);
        return;
      }

      const now = performance.now();
      const recent = moveSamples.filter((s) => now - s.t <= 100);
      let velOffsetPerMs = 0;
      if (recent.length >= 2) {
        const first = recent[0];
        const last = recent[recent.length - 1];
        const dt = Math.max(8, last.t - first.t);
        velOffsetPerMs = -(last.y - first.y) / dt;
      }

      if (Math.abs(velOffsetPerMs) > 0.24) {
        launchInertia(velOffsetPerMs * 1.12);
      } else {
        commitIndex(Math.round(currentOffset / WHEEL_ITEM_H), 200);
      }
    };

    drum.addEventListener("pointerup", endDrag);
    drum.addEventListener("pointercancel", endDrag);
  });
}
