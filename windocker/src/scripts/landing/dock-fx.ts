/**
 * Pointer-driven dock magnification for every `.wd-dock` on the page.
 * Icons grow around the pointer and neighbours slide aside, as in the app.
 * Works for both horizontal and side (vertical) docks, runs on rAF and
 * settles smoothly when the pointer leaves. No-op for reduced motion.
 */
const PEAK = 0.42;

export function initDockFx() {
  const docks = document.querySelectorAll<HTMLElement>(".wd-dock");
  const canHover = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  if (!canHover) return;

  for (const dock of docks) {
    if (dock.dataset.fxDock === "true") continue;
    dock.dataset.fxDock = "true";

    const items = Array.from(dock.querySelectorAll<HTMLElement>("[data-wd-dock-item]"));
    if (items.length === 0) continue;
    const icons = items.map((item) => item.querySelector<HTMLElement>(".wd-dock-icon"));

    let frame = 0;
    let pointer: number | null = null;
    let active = false;

    const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const isVertical = () => getComputedStyle(dock).flexDirection === "column";

    const clear = () => {
      for (let i = 0; i < items.length; i += 1) {
        items[i].style.translate = "";
        items[i].style.zIndex = "";
        if (icons[i]) icons[i]!.style.transform = "";
      }
      dock.classList.remove("is-tracking");
      active = false;
    };

    const step = () => {
      frame = 0;
      if (pointer === null || reduced() || !dock.hasAttribute("data-magnify")) {
        if (active) clear();
        return;
      }

      dock.classList.add("is-tracking");
      active = true;

      const rect = dock.getBoundingClientRect();
      const vertical = isVertical();
      const origin = vertical ? rect.top : rect.left;
      const size = vertical
        ? Math.max(items[0].offsetHeight, 1)
        : Math.max(items[0].offsetWidth, 1);
      const sigma = size * 1.5;
      const inv = 1 / (2 * sigma * sigma);

      const extras: number[] = [];
      let total = 0;

      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        const center = origin + (vertical ? item.offsetTop + item.offsetHeight / 2 : item.offsetLeft + item.offsetWidth / 2);
        const d = pointer - center;
        const scale = 1 + PEAK * Math.exp(-(d * d) * inv);
        const extra = (scale - 1) * size;
        extras[i] = extra;
        total += extra;
        const icon = icons[i];
        if (icon) icon.style.transform = scale > 1.002 ? `scale(${scale.toFixed(3)})` : "";
      }

      const half = total / 2;
      let acc = 0;
      for (let i = 0; i < items.length; i += 1) {
        const shift = acc + extras[i] / 2 - half;
        acc += extras[i];
        items[i].style.translate = vertical
          ? `0 ${shift.toFixed(2)}px`
          : `${shift.toFixed(2)}px 0`;
        items[i].style.zIndex = extras[i] > 1 ? "3" : "";
      }
    };

    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(step);
    };

    dock.addEventListener(
      "pointermove",
      (event) => {
        if (event.pointerType !== "mouse") return;
        if (!dock.hasAttribute("data-magnify") || reduced()) return;
        pointer = isVertical() ? event.clientY : event.clientX;
        schedule();
      },
      { passive: true },
    );

    const release = () => {
      if (pointer === null) return;
      pointer = null;
      schedule();
    };
    dock.addEventListener("pointerleave", release);
    dock.addEventListener("pointercancel", release);
    window.addEventListener("resize", release, { passive: true });
  }
}
