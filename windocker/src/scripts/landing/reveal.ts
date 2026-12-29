/**
 * Scroll-in reveals for the landing page. Elements marked `data-wd-reveal`
 * get `.is-in` once they approach the viewport; `data-delay` staggers groups.
 * With reduced motion (or no IntersectionObserver) everything shows at once.
 */
export function initLandingReveal() {
  const items = Array.from(document.querySelectorAll<HTMLElement>("[data-wd-reveal]"));
  if (!items.length) return;

  for (const el of items) {
    const delay = Number(el.dataset.delay ?? 0);
    if (delay > 0) el.style.setProperty("--wd-delay", `${delay}ms`);
  }

  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce || !("IntersectionObserver" in window)) {
    for (const el of items) el.classList.add("is-in");
    return;
  }

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add("is-in");
        observer.unobserve(entry.target);
      }
    },
    { rootMargin: "0px 0px -7% 0px", threshold: 0.06 },
  );

  for (const el of items) observer.observe(el);
}
