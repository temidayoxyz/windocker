/** Accessible segmented tabs for the "Beyond the dock" stage. */
export function initTabs() {
  const roots = document.querySelectorAll<HTMLElement>("[data-wd-tabs]");

  for (const root of roots) {
    if (root.dataset.tabsReady === "true") continue;
    root.dataset.tabsReady = "true";

    const tabs = Array.from(root.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    const panels = Array.from(root.querySelectorAll<HTMLElement>('[role="tabpanel"]'));
    if (tabs.length === 0) continue;

    const activate = (tab: HTMLButtonElement, focus = false) => {
      const id = tab.getAttribute("aria-controls");
      for (const t of tabs) {
        const on = t === tab;
        t.setAttribute("aria-selected", String(on));
        t.tabIndex = on ? 0 : -1;
      }
      for (const panel of panels) {
        const on = panel.id === id;
        panel.hidden = !on;
        if (on) {
          panel.classList.remove("is-enter");
          void panel.offsetWidth;
          panel.classList.add("is-enter");
        }
      }
      if (focus) tab.focus();
    };

    tabs.forEach((tab, index) => {
      tab.addEventListener("click", () => activate(tab));
      tab.addEventListener("keydown", (event) => {
        const keys = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"];
        if (!keys.includes(event.key)) return;
        event.preventDefault();
        let next = index;
        if (event.key === "ArrowRight" || event.key === "ArrowDown") next = (index + 1) % tabs.length;
        else if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = (index - 1 + tabs.length) % tabs.length;
        else if (event.key === "Home") next = 0;
        else if (event.key === "End") next = tabs.length - 1;
        activate(tabs[next], true);
      });
    });

    // Deep links such as /#ai-usage open the matching tab.
    const fromHash = () => {
      const hash = window.location.hash.replace(/^#/, "");
      if (!hash) return;
      const match = tabs.find((tab) => tab.dataset.tabAnchor === hash);
      if (match) activate(match);
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
  }
}
