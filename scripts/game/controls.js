export function bindKeyboardControls(handlers) {
  document.addEventListener("keydown", (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const target = event.target;
    if (target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) return;
    const key = event.key.toLocaleLowerCase();
    if (key === "p") {
      event.preventDefault();
      handlers.togglePause();
    } else if (key === "m" || key === "escape") {
      event.preventDefault();
      handlers.openMenu();
    } else if (key === "s") {
      event.preventDefault();
      handlers.toggleSound();
    }
  });
}
