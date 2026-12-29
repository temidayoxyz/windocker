/**
 * Genie chapter: replays a window folding into its dock icon with the Web
 * Animations API. Plays once when the stage scrolls into view and any time
 * the visitor presses Replay. Reduced motion gets an instant fold/unfold.
 */
export function initGenie() {
  const root = document.querySelector<HTMLElement>("[data-wd-genie]");
  if (!root) return;

  const stage = root.querySelector<HTMLElement>("[data-genie-stage]");
  const win = root.querySelector<HTMLElement>("[data-genie-window]");
  const target = root.querySelector<HTMLElement>("[data-genie-target]");
  const replay = root.querySelector<HTMLButtonElement>("[data-genie-replay]");
  if (!stage || !win || !target) return;

  let anim: Animation | null = null;
  const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const reset = () => {
    anim?.cancel();
    anim = null;
    win.style.visibility = "";
    win.style.opacity = "";
    win.style.transform = "";
    win.style.filter = "";
    win.style.clipPath = "";
    root.classList.remove("is-folding", "is-folded");
    target.classList.remove("is-hit");
  };

  const fold = () => {
    reset();
    root.classList.add("is-folded");
    target.classList.add("is-hit");
    if (reduced()) return;

    const w = win.getBoundingClientRect();
    const t = target.getBoundingClientRect();
    if (w.width === 0 || w.height === 0 || t.width === 0) return;

    // The window's transform-origin is its bottom centre (see CSS).
    const dx = t.left + t.width / 2 - (w.left + w.width / 2);
    const dy = t.top + t.height * 0.52 - w.bottom;
    const sx = Math.max(0.05, (t.width * 0.54) / w.width);
    const sy = Math.max(0.015, (t.height * 0.22) / w.height);
    const tilt = dx > 0 ? 1.6 : -1.6;

    root.classList.add("is-folding");
    anim = win.animate(
      [
        {
          transform: "translate3d(0, 0, 0) scale(1, 1) rotate(0deg)",
          opacity: 1,
          filter: "blur(0px)",
          clipPath: "inset(0% 0% 0% 0% round 16px)",
          offset: 0,
        },
        {
          transform: `translate3d(${(dx * 0.12).toFixed(1)}px, ${(dy * 0.05).toFixed(1)}px, 0) scale(${(1 - (1 - sx) * 0.16).toFixed(3)}, ${(1 - (1 - sy) * 0.1).toFixed(3)}) rotate(${tilt * 0.5}deg)`,
          opacity: 1,
          filter: "blur(0px)",
          clipPath: "inset(0% 0% 0% 0% round 16px)",
          offset: 0.3,
        },
        {
          transform: `translate3d(${(dx * 0.5).toFixed(1)}px, ${(dy * 0.4).toFixed(1)}px, 0) scale(${(sx + (1 - sx) * 0.3).toFixed(3)}, ${(sy + (1 - sy) * 0.36).toFixed(3)}) rotate(${tilt}deg)`,
          opacity: 0.95,
          filter: "blur(0.3px)",
          clipPath: "inset(6% 9% 8% 9% round 26px)",
          offset: 0.64,
        },
        {
          transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${sx.toFixed(3)}, ${sy.toFixed(3)}) rotate(0deg)`,
          opacity: 0.35,
          filter: "blur(1.2px)",
          clipPath: "inset(18% 25% 18% 25% round 40px)",
          offset: 1,
        },
      ],
      { duration: 1250, easing: "cubic-bezier(0.32, 0.04, 0.2, 1)", fill: "forwards" },
    );

    anim.onfinish = () => {
      win.style.visibility = "hidden";
      root.classList.remove("is-folding");
      root.classList.add("is-folded");
      target.classList.add("is-hit");
    };
  };

  replay?.addEventListener("click", () => {
    if (reduced()) {
      const folded = root.classList.toggle("is-folded");
      target.classList.toggle("is-hit", folded);
      return;
    }
    fold();
  });

  if (!reduced() && "IntersectionObserver" in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          observer.disconnect();
          window.setTimeout(fold, 450);
        }
      },
      { threshold: 0.5 },
    );
    observer.observe(stage);
  }
}
