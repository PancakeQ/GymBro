const prefersReducedMotion = () =>
  typeof window !== "undefined" &&
  window.matchMedia &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Smoothly animate a numeric readout from its previous stored value to targetValue.
 */
export function animateNumber(el, targetValue, { format = (v) => String(Math.round(v)), duration = 360 } = {}) {
  if (!el) return;
  const target = Number(targetValue) || 0;
  const prev = Number(el.dataset.animVal);
  const start = Number.isFinite(prev) ? prev : target;

  if (el._animRaf) {
    cancelAnimationFrame(el._animRaf);
    el._animRaf = null;
  }

  if (prefersReducedMotion() || start === target || duration <= 0) {
    el.dataset.animVal = String(target);
    el.textContent = format(target);
    return;
  }

  const diff = target - start;
  const t0 = performance.now();

  const step = (now) => {
    const p = Math.min(1, (now - t0) / duration);
    const eased = 1 - Math.pow(1 - p, 3);
    const cur = start + diff * eased;
    el.textContent = format(cur);
    if (p < 1) {
      el._animRaf = requestAnimationFrame(step);
    } else {
      el._animRaf = null;
      el.dataset.animVal = String(target);
      el.textContent = format(target);
    }
  };

  el._animRaf = requestAnimationFrame(step);
}

/**
 * Trigger a subtle tactile haptic pulse when supported by the device.
 */
export function triggerHaptic(ms = 12) {
  try {
    if (typeof navigator !== "undefined" && navigator.vibrate) {
      navigator.vibrate(ms);
    }
  } catch (_) {}
}

/**
 * Move a `.seg-thumb` inside a segmented control container cleanly across `count` segments.
 */
export function updateSlidingThumb(containerEl, activeIndex, count) {
  if (!containerEl || !count) return;
  const thumb = containerEl.querySelector(".seg-thumb");
  if (!thumb) return;
  const idx = Math.max(0, Math.min(count - 1, activeIndex));
  const padPx = count === 2 ? 3 : 2;
  thumb.style.width = `calc(${100 / count}% - ${padPx}px)`;
  thumb.style.transform = `translateX(${idx * 100}%)`;
}
