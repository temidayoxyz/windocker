# Windocker — Architecture (current → improved)

## Current (v1.9.0, verified in code)

```
┌──────────────────────────── Rust process (Windocker.exe) ─────────────────────────────┐
│ setup: Store (config.json + DPAPI), ScreenDay, catalog cache, taskbar backup init      │
│ threads: poll 200ms │ snapshots 1s │ 6× remote workers │ hotkey loop │ catalog scan    │
│ windows: main (+dock-<hash>/monitor) │ island │ control │ spotlight │ windows-bridge   │
│ IPC: 71 commands; per-window events snapshot/monitor; broadcast config/catalog         │
└──────────────┬──────────────────────────────────────────────┬───────────────────────────┘
        invoke/events (JSON)                          Win32: EnumWindows, DWM thumbs,
                                                        Shell_TrayWnd hide/restore, acrylic
┌──────────────▼──────────────────────────────────────────────▼───────────────────────────┐
│ React 19 (WebView2 x N)  App.tsx dock · DynamicIsland.tsx · Panels/Widgets · Spotlight  │
│ layout loop: ResizeObserver(stage) → fit_window/fit_island → Rust place() → SetWindowPos│
└─────────────────────────────────────────────────────────────────────────────────────────┘
```

Key current behaviours that caused defects: the React stage **is** the window size (any popover,
menu or running-app change resizes/recentres the HWND); magnification is React state per hovered
index; the island window is resized per expand/collapse.

## Improved (this overhaul)

```
┌──────────────────────────── Rust process ────────────────────────────────┐
│ unchanged ownership: windows, taskbar, discovery, services, config store │
│ + write-ahead taskbar backup · panic-hook restore · collapsed-dock       │
│   snapshot skip · audio enumerator cache · lazy island window            │
└──────────────┬────────────────────────────────────────────────────────────┘
┌──────────────▼────────────────────────────────────────────────────────────┐
│ React: pure math module (dockMath.ts: smoothstep falloff + integral      │
│ shift + exact critically-damped spring) shared by tests and UI.          │
│ Dock: fixed reserved stage geometry (preview space always reserved when  │
│ previews on) → preview/menu toggles no longer resize the HWND.           │
│ Magnification: pointermove → resting-layout centres → rAF spring loop    │
│ (real dt, stops when settled) → direct DOM transforms, zero re-renders.  │
│ Island: fixed-size HWND at top-centre; inner pill springs between        │
│ collapsed/expanded sizes in-page; hidden in fullscreen; created lazily.  │
└───────────────────────────────────────────────────────────────────────────┘
```

### Invariants introduced

1. **Resting-coordinate measurement.** Magnification inputs are layout boxes (`offsetLeft/Width`),
   never transformed visuals. Layout cannot change from magnification itself, so no feedback loop.
2. **Window geometry is discrete-state only.** The dock HWND changes size only on user-level state
   changes (panel open/close, pin/widget edits, monitor/DPI change) — never on hover. The island
   HWND never changes size at all after creation.
3. **Animation is time-based and self-terminating.** One spring primitive (exact critically-damped
   solution) drives dock amount, island shell and island radii; loops run only while unsettled.
4. **Taskbar baseline is written ahead** (persist before hide) and restored from a panic hook.
5. **Scoped island capabilities** stay minimal: new panel controls reuse existing audited commands
   (`media`, `set_volume`, `toggle_mute`, `timer_action`) via island-only permissions; the contract
   test is updated to assert the exact allow-list.

### Deliberately not adopted

- Muelle's native Composition dock / genie effects (72k lines; wrong stack for a Tauri app).
- Nectar's multi-entry frontend or framer-motion (GPL + a JS animation runtime for two springs).
- Muelle's watchdog process / undocumented jump-list & badge DB reads.
- Full-width always-on dock window (changes click-through assumptions; revisit if RC2 symptoms persist).
- REA-based binary analysis (unavailable here; see OVERHAUL_AUDIT.md).

### Config migration

New field `magnification_amount: f64` (0.0–1.6, default 1.0). The config container already uses
`#[serde(default)]`, so existing files load with the default; `ConfigPatch` accepts it and the patch
sanitiser clamps it. No existing values are rewritten on load.
