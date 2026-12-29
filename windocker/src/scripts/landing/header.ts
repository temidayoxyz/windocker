/** Sticky landing header: mobile sheet + subtle elevation once scrolled. */
export function initLandingHeader() {
  const head = document.querySelector<HTMLElement>("[data-wd-head]");
  if (!head) return;

  const burger = head.querySelector<HTMLButtonElement>("[data-wd-burger]");
  const nav = head.querySelector<HTMLElement>("[data-wd-mnav]");
  if (!burger || !nav) return;

  const setOpen = (open: boolean) => {
    burger.setAttribute("aria-expanded", String(open));
    burger.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    nav.hidden = !open;
    head.classList.toggle("is-open", open);
  };

  burger.addEventListener("click", () => setOpen(burger.getAttribute("aria-expanded") !== "true"));
  nav.addEventListener("click", (event) => {
    if (event.target instanceof Element && event.target.closest("a")) setOpen(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && burger.getAttribute("aria-expanded") === "true") {
      setOpen(false);
      burger.focus();
    }
  });
  window.addEventListener(
    "resize",
    () => {
      if (window.innerWidth > 1000 && burger.getAttribute("aria-expanded") === "true") setOpen(false);
    },
    { passive: true },
  );

  const onScroll = () => head.classList.toggle("is-stuck", window.scrollY > 8);
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });
}
