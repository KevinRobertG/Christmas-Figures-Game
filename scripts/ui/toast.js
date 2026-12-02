export function showToast(message, kind = "info", duration = 3600, action = null) {
  const region = document.getElementById("toast-region");
  if (!region) return;
  const toast = document.createElement("div");
  toast.className = `toast${kind === "warning" ? " toast--warning" : ""}`;
  toast.setAttribute("role", kind === "warning" ? "alert" : "status");
  const copy = document.createElement("span");
  copy.textContent = message;
  toast.append(copy);
  if (action?.href && action?.label) {
    const link = document.createElement("a");
    link.className = "toast-action";
    link.href = action.href;
    link.textContent = action.label;
    toast.append(link);
  }
  region.append(toast);
  window.setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateX(12px)";
    window.setTimeout(() => toast.remove(), 220);
  }, duration);
}
