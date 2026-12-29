"use client";
export default function Theme() {
  function toggle() {
    const root = document.documentElement;
    const value = getComputedStyle(root).colorScheme === "dark" ? "light" : "dark";
    root.dataset.theme = value;
    try {
      localStorage.setItem("windocker-theme", value);
    } catch {}
  }
  return (
    <button
      type="button"
      className="theme"
      aria-label="Switch light and dark theme"
      onClick={toggle}
    >
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      >
        <path className="moon" d="M21 13a9 9 0 1 1-10-10 8 8 0 0 0 10 10Z" />
        <g className="sun">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M19 5l-1.5 1.5m-11 11L5 19" />
        </g>
      </svg>
    </button>
  );
}
