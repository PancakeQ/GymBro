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

let sheetDragBound = false;
/**
 * Allow mobile bottom sheets (`.modal-backdrop-anim`) to be dragged down from their top handle/header to dismiss.
 */
export function initSheetDragDismiss() {
  if (sheetDragBound) return;
  sheetDragBound = true;

  document.querySelectorAll(".modal-backdrop-anim").forEach((backdrop) => {
    const panel = backdrop.firstElementChild;
    if (!panel) return;

    let dragging = false;
    let startY = 0;
    let curDy = 0;

    panel.addEventListener("pointerdown", (e) => {
      if (window.innerWidth >= 640) return;
      if (e.target.closest("button, input, select, textarea, a")) return;
      const rect = panel.getBoundingClientRect();
      const relY = e.clientY - rect.top;
      const scrollEl = panel.querySelector(".sheet-scroll");
      const atTop = !scrollEl || scrollEl.scrollTop <= 0;
      if (relY > 64 && !atTop) return;

      dragging = true;
      startY = e.clientY;
      curDy = 0;
      panel.style.transition = "none";
    });

    panel.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      const dy = e.clientY - startY;
      if (dy <= 0) {
        curDy = 0;
        panel.style.transform = "";
        return;
      }
      curDy = dy;
      panel.style.transform = `translateY(${dy}px)`;
    });

    const endDrag = () => {
      if (!dragging) return;
      dragging = false;
      panel.style.transition = "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)";
      if (curDy > 80) {
        panel.style.transform = "translateY(100%)";
        setTimeout(() => {
          backdrop.classList.add("hidden");
          panel.style.transform = "";
          panel.style.transition = "";
        }, 180);
      } else {
        panel.style.transform = "translateY(0)";
        setTimeout(() => {
          panel.style.transform = "";
          panel.style.transition = "";
        }, 220);
      }
    };

    panel.addEventListener("pointerup", endDrag);
    panel.addEventListener("pointercancel", endDrag);
  });
}
