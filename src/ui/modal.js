let pendingDeleteAction = null;
let deleteModalBound = false;

export function closeConfirmDeleteModal() {
  pendingDeleteAction = null;
  const modal = document.getElementById("confirm-delete-modal");
  if (modal) modal.classList.add("hidden");
}

export function openConfirmDeleteModal(title, msg, onConfirm) {
  const modal = document.getElementById("confirm-delete-modal");
  const titleEl = document.getElementById("confirm-delete-title");
  const msgEl = document.getElementById("confirm-delete-msg");
  if (!modal) return;

  if (!deleteModalBound) {
    deleteModalBound = true;
    document.getElementById("confirm-delete-cancel")?.addEventListener("click", closeConfirmDeleteModal);
    modal.addEventListener("click", (e) => {
      if (e.target === modal) closeConfirmDeleteModal();
    });
    document.getElementById("confirm-delete-ok")?.addEventListener("click", () => {
      const fn = pendingDeleteAction;
      closeConfirmDeleteModal();
      if (typeof fn === "function") fn();
    });
  }

  pendingDeleteAction = onConfirm;
  if (titleEl) titleEl.textContent = title || "確認刪除？";
  if (msgEl) msgEl.textContent = msg || "刪除後無法復原。";
  modal.classList.remove("hidden");
}
