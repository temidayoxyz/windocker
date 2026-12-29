/**
 * Light-glass customizer: appearance, screen position, icon size and
 * magnification drive the live preview dock. Keys mirror real Windocker
 * settings (appearance themes, Icon size, Dock position, Magnification).
 */
interface ThemeInfo {
  label: string;
  light: boolean;
}

const THEMES: Record<string, ThemeInfo> = {
  light: { label: "Light", light: true },
  dark: { label: "Dark", light: false },
  frosted: { label: "Frosted glass", light: false },
  liquidGlass: { label: "Liquid Glass", light: false },
};

const POSITIONS: Record<string, string> = {
  bottom: "Bottom",
  left: "Left",
  right: "Right",
};

export function initCustomize() {
  const root = document.querySelector<HTMLElement>("[data-wd-customize]");
  if (!root) return;

  const stage = root.querySelector<HTMLElement>("[data-cu-stage]");
  const dock = root.querySelector<HTMLElement>("[data-cu-dock]");
  const themeButtons = Array.from(root.querySelectorAll<HTMLButtonElement>("[data-theme-btn]"));
  const posButtons = Array.from(root.querySelectorAll<HTMLButtonElement>("[data-pos-btn]"));
  const size = root.querySelector<HTMLInputElement>("[data-size]");
  const sizeOut = root.querySelector<HTMLElement>("[data-size-out]");
  const magnify = root.querySelector<HTMLButtonElement>("[data-magnify-toggle]");
  const reset = root.querySelector<HTMLButtonElement>("[data-cu-reset]");
  const summary = root.querySelector<HTMLElement>("[data-cu-summary]");
  if (!stage || !dock || !size) return;

  const defaults = { theme: "liquidGlass", position: "bottom", size: 48, magnify: true };
  const state = { ...defaults };

  const paintRange = () => {
    const min = Number(size.min);
    const max = Number(size.max);
    size.style.setProperty("--cu-p", String((state.size - min) / (max - min || 1)));
  };

  const apply = () => {
    stage.dataset.theme = state.theme;
    stage.dataset.position = state.position;

    const count = dock.querySelectorAll("[data-wd-dock-item]").length || 10;
    const side = state.position !== "bottom";
    // The preview must fit its stage: shrink the rendered item size when the
    // chosen setting would overflow, as noted under the stage. The real app
    // still honours the exact value in the readout.
    let itemPx = state.size;
    if (side) {
      const factor = count + 0.48 + count * 0.115 + 0.34;
      const stageH = stage.clientHeight || 480;
      const maxPx = Math.floor((stageH - 74) / factor);
      itemPx = Math.max(20, Math.min(state.size, maxPx));
    } else {
      const factor = count * 1.115 + 0.48 + 0.16;
      const stageW = stage.clientWidth || 640;
      const maxPx = Math.floor((stageW - 25) / factor);
      itemPx = Math.max(18, Math.min(state.size, maxPx));
    }
    dock.style.setProperty("--wd-dock-item", `${itemPx}px`);
    dock.classList.toggle("wd-dock--light", THEMES[state.theme]?.light === true);
    dock.classList.toggle("is-side", side);
    dock.toggleAttribute("data-magnify", state.magnify);

    for (const btn of themeButtons) {
      const on = btn.dataset.themeBtn === state.theme;
      btn.setAttribute("aria-pressed", String(on));
      btn.classList.toggle("is-on", on);
    }
    for (const btn of posButtons) {
      const on = btn.dataset.posBtn === state.position;
      btn.setAttribute("aria-pressed", String(on));
      btn.classList.toggle("is-on", on);
    }
    size.value = String(state.size);
    paintRange();
    if (sizeOut) sizeOut.textContent = `${state.size} px`;
    if (magnify) {
      magnify.setAttribute("aria-checked", String(state.magnify));
      magnify.classList.toggle("is-on", state.magnify);
    }
    if (summary) {
      summary.textContent = `${THEMES[state.theme]?.label ?? state.theme} · ${POSITIONS[state.position] ?? state.position} · ${state.size} px`;
    }
  };

  for (const btn of themeButtons) {
    btn.addEventListener("click", () => {
      state.theme = btn.dataset.themeBtn ?? defaults.theme;
      apply();
    });
  }
  for (const btn of posButtons) {
    btn.addEventListener("click", () => {
      state.position = btn.dataset.posBtn ?? defaults.position;
      apply();
    });
  }
  size.addEventListener("input", () => {
    const value = Number(size.value);
    if (Number.isFinite(value)) state.size = value;
    apply();
  });
  magnify?.addEventListener("click", () => {
    state.magnify = magnify.getAttribute("aria-checked") !== "true";
    apply();
  });
  reset?.addEventListener("click", () => {
    Object.assign(state, defaults);
    apply();
  });
  window.addEventListener(
    "resize",
    () => {
      apply();
    },
    { passive: true },
  );

  apply();
}
