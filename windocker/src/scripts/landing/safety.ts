/**
 * Reversible taskbar demo: windocker replaces the Windows taskbar while it
 * runs and hands it back on quit. The switch flips between the two desks;
 * it turns on by itself once the desk scrolls into view (unless the visitor
 * already touched it or prefers reduced motion, in which case it starts on).
 */
export function initSafety() {
  const root = document.querySelector<HTMLElement>("[data-wd-safety]");
  const desk = root?.querySelector<HTMLElement>("[data-sf-desk]");
  const toggle = root?.querySelector<HTMLButtonElement>("[data-sf-switch]");
  const status = root?.querySelector<HTMLElement>("[data-sf-status]");
  const mode = root?.querySelector<HTMLElement>("[data-sf-mode]");
  if (!root || !desk || !toggle) return;

  let touched = false;

  const set = (on: boolean) => {
    toggle.setAttribute("aria-checked", String(on));
    root.dataset.state = on ? "on" : "off";
    desk.dataset.state = on ? "on" : "off";
    if (status) {
      status.textContent = on
        ? "Windocker is running — the dock and menu bar are in, the taskbar is tucked away."
        : "Windocker is off — the Windows taskbar is back, untouched.";
    }
    if (mode) mode.textContent = on ? "On" : "Off";
  };

  toggle.addEventListener("click", () => {
    touched = true;
    set(toggle.getAttribute("aria-checked") !== "true");
  });

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduced || !("IntersectionObserver" in window)) {
    set(true);
    return;
  }

  set(false);
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        observer.disconnect();
        window.setTimeout(() => {
          if (!touched) set(true);
        }, 700);
      }
    },
    { threshold: 0.5 },
  );
  observer.observe(desk);
}
