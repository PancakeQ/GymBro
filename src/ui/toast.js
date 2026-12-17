let toastTimerId = null;
let toastUndoHandler = null;
let bound = false;

export function hideToast() {
  const el = document.getElementById("toast");
  const undoBtn = document.getElementById("toast-undo-btn");
  if (toastTimerId) {
    clearTimeout(toastTimerId);
    toastTimerId = null;
  }
  toastUndoHandler = null;
  if (undoBtn) undoBtn.classList.add("hidden");
  if (el) {
    el.classList.add("hidden");
    el.classList.remove("flex", "toast-anim");
  }
}

export function showToast(msg, opts = null) {
  const el = document.getElementById("toast");
  if (!el) return;
  const textEl = document.getElementById("toast-text");
  const undoBtn = document.getElementById("toast-undo-btn");

  if (!bound && undoBtn) {
    bound = true;
    undoBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const fn = toastUndoHandler;
      hideToast();
      if (typeof fn === "function") fn();
    });
  }

  if (textEl) textEl.textContent = msg;
  else el.textContent = msg;

  const hasUndo = !!(opts && typeof opts.onUndo === "function");
  toastUndoHandler = hasUndo ? opts.onUndo : null;
  if (undoBtn) {
    if (hasUndo) {
      undoBtn.textContent = opts.undoLabel || "復原";
      undoBtn.classList.remove("hidden");
    } else {
      undoBtn.classList.add("hidden");
    }
  }

  el.classList.remove("hidden", "toast-anim");
  el.classList.add("flex");
  void el.offsetWidth;
  el.classList.add("toast-anim");

  if (toastTimerId) clearTimeout(toastTimerId);
  const dur = opts && opts.durationMs ? opts.durationMs : hasUndo ? 4000 : 2600;
  toastTimerId = setTimeout(() => hideToast(), dur);
}
