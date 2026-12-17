export function bindLongPress(el, onTrigger, getHoldMs = () => 400) {
  let timer = null;
  let sx = 0;
  let sy = 0;
  const clear = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  };
  el.addEventListener("pointerdown", (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    const hitInteractive = e.target.closest("button, input, select, textarea, a");
    if (hitInteractive && hitInteractive !== el) return;
    sx = e.clientX;
    sy = e.clientY;
    clear();
    const holdMs = parseInt(getHoldMs(), 10) || 400;
    timer = setTimeout(() => {
      timer = null;
      if (navigator.vibrate) {
        try { navigator.vibrate(15); } catch (_) {}
      }
      onTrigger();
    }, holdMs);
  });
  el.addEventListener("pointermove", (e) => {
    if (timer && (Math.abs(e.clientX - sx) > 10 || Math.abs(e.clientY - sy) > 10)) clear();
  });
  el.addEventListener("pointerup", clear);
  el.addEventListener("pointercancel", clear);
  el.addEventListener("pointerleave", clear);
  el.addEventListener("contextmenu", (e) => e.preventDefault());
}

let rippleBound = false;
export function initDelegatedRipple() {
  if (rippleBound) return;
  rippleBound = true;
  document.addEventListener(
    "pointerdown",
    (e) => {
      const target = e.target.closest(".ripple-host");
      if (!target || target.disabled) return;
      const rect = target.getBoundingClientRect();
      const size = Math.max(rect.width, rect.height);
      const ripple = document.createElement("span");
      ripple.className = "tap-ripple";
      ripple.style.width = `${size}px`;
      ripple.style.height = `${size}px`;
      ripple.style.left = `${e.clientX - rect.left - size / 2}px`;
      ripple.style.top = `${e.clientY - rect.top - size / 2}px`;
      target.appendChild(ripple);
      setTimeout(() => ripple.remove(), 500);
    },
    { passive: true }
  );
}
