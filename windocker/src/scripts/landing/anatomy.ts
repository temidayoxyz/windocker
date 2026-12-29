/**
 * Dock anatomy: picking a zone in the list lifts that part of the specimen
 * and updates the description. Pointer hover previews on fine pointers.
 */
export function initAnatomy() {
  const root = document.querySelector<HTMLElement>("[data-wd-anatomy]");
  if (!root) return;

  const buttons = Array.from(root.querySelectorAll<HTMLButtonElement>("[data-zone]"));
  const dock = root.querySelector<HTMLElement>(".wd-dock");
  const items = Array.from(dock?.querySelectorAll<HTMLElement>("[data-wd-dock-item]") ?? []);
  const indexEl = root.querySelector<HTMLElement>("[data-zone-index]");
  const titleEl = root.querySelector<HTMLElement>("[data-zone-title]");
  const detailEl = root.querySelector<HTMLElement>("[data-zone-detail]");
  if (buttons.length === 0) return;

  const select = (zone: string) => {
    const btn = buttons.find((b) => b.dataset.zone === zone) ?? buttons[0];
    if (!btn) return;
    for (const b of buttons) {
      const on = b === btn;
      b.setAttribute("aria-pressed", String(on));
      b.classList.toggle("is-on", on);
    }
    if (indexEl) indexEl.textContent = btn.dataset.index ?? "";
    if (titleEl) titleEl.textContent = btn.dataset.label ?? "";
    if (detailEl) detailEl.textContent = btn.dataset.detail ?? "";
    for (const item of items) item.classList.toggle("is-active", item.dataset.part === btn.dataset.zone);
  };

  for (const btn of buttons) {
    btn.addEventListener("click", () => select(btn.dataset.zone ?? ""));
    btn.addEventListener("pointerenter", (event) => {
      if (event.pointerType === "mouse") select(btn.dataset.zone ?? "");
    });
    btn.addEventListener("focus", () => select(btn.dataset.zone ?? ""));
  }

  select(buttons[0]?.dataset.zone ?? "start");
}
