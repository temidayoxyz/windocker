# Windocker Overhaul — Audit

Date: 2026-12-15 · Branch: `overhaul/dock-notch-redesign` · Baseline commit: `42d02a4` (v1.9.0 dev)

Evidence base: full source audit of this repo (`docs/audit-notes/.audit-windocker.md`),
Muelle at `0f494ed` (MIT), Nectar at `b447ab7` v1.13.0 (GPL-3.0-only — concepts only, no code copied),
REA checked and **not available** in this environment (no binary, no Ghidra/JDK; upstream Windows-x64 lane is
experimental read-only Ghidra P0; `npx rea-agents doctor` fails on Node v25.2.1 vs required `^22.23.4 || ^24.22.1`).
Nothing below claims REA verification. Reference screenshots supplied by the owner informed §6.

Baseline checks (run before changes): `npm run check` pass · `npm test` 25/25 · `cargo test` 45/45.

---

## 1. What the app is

Tauri 2 + React 19. One Rust process owns all OS truth; WebView2 windows render UI:
`main` dock (860×96 declared, content-sized at runtime), `island` (Dynamic Island, always created),
`dock-<hash>` per extra monitor (`display_mode=all`, the default), `control` settings, `spotlight`,
`windows-bridge`. 71 IPC commands. Config in `%APPDATA%\com.windocker.app\config.json`
(atomic write + `.bak`, revision counter, DPAPI-sealed credentials).

Threads: 200 ms poll (cursor/fullscreen/auto-hide/monitor sync), 1 s snapshot builder,
6× 1 s remote-service workers, blocking hotkey loop, one-shot catalog scan.
~34 widget kinds rendered by one ~950-line `Tile` if-chain (`src/components/Widgets.tsx`).

Strengths to preserve: careful placement diffing (`applied_bounds`), persisted taskbar backup adopted on
relaunch, verified taskbar restore loop, config corruption recovery, fullscreen pause for the dock,
per-window capability scoping with contract tests, honest README ("what this version does not do").

## 2. Dock instability — root causes (ranked)

### RC1 · HIGH — Window previews resize the native window on every slow hover crossing
Chain: pin hover → 260 ms dwell → `setPreview` → stage grows → `ResizeObserver` → `fit_window`
(`src/App.tsx:322`) → `css_h` update (`lib.rs:2108`) → `SetWindowPos` + `SetWindowRgn` redraw
(`shell.rs:397,406`). Grow is sent immediately; only shrink is deferred 500 ms (`App.tsx:307-315` —
the code's own comment admits the white-flash "blinking"). Cross-icon swaps and the multi-window
tab row re-trigger height changes per icon. Previews default ON. **This is the visible "dancing".**

### RC2 · HIGH — Content-sized, screen-centred window shifts icons under a stationary cursor
`x = left + (usable_w − width)/2` (`lib.rs:528`). Any width change (running app appears at the 1 s
snapshot sweep, timer % digits…) shifts every icon by Δ/2. With a stationary cursor this flips the
hovered icon → magnification and preview retarget → feeds RC1. No anchor hysteresis exists.
(Mac/muelle docks also centre-expand, but their magnification measures the cursor in *resting*
coordinates and never mixes window resizes into hover.)

### RC3 · MED-HIGH — Magnification is discrete index steps, not cursor distance
`magFor` (`Widgets.tsx:292-299`): hovered = 1.24, neighbours 1.12 / 1.04, distance >2 = 1.0, driven
only by per-icon `onMouseEnter`. Transform-only (no layout resize — ruled out as a cause), but:
boundary crossings instantly swap targets while the 170 ms CSS transition is mid-flight (chase/jitter
at every icon edge); the magnified glyph visually overlaps neighbouring hit boxes across 5 px gaps;
the wave collapses in gaps; standalone Launchpad never magnifies. Also `setHoverIdx` re-renders the
whole pin tree per crossing (zero `React.memo` in `src/`).

### RC4 · MED — Auto-hide teleports on a 200 ms poll with ±8 px hysteresis (`lib.rs:594-604,1339-1365`)
Only when auto-hide is on (default off). Contributes to "jumpiness" reports in that mode.

### RC5 · MED contributor — 1 Hz snapshots re-render the whole dock; hover state re-renders all pins

### Ruled out
The poll thread does **not** spam `SetWindowPos` (`applied_bounds` guard, `lib.rs:637-660`).
DPI handling in `dock_rect`/`place` is consistent; preview rect rounding ±1 px at 125–150% is cosmetic.

## 3. Notch / Dynamic Island findings

- Priority activity pill (volume flash > media > pomodoro > timer > stopwatch > mic > battery > event <1h),
  compact ⇄ hover-expanded ≤5 rows at 340 px (`dynamicIsland.ts`, `dynamic-island.css`).
- Animation is **native window resizing**: `ResizeObserver → fit_island → place_island → SetWindowPos`
  per toggle (`DynamicIsland.tsx:77-86`, `lib.rs:3135-3158`). CSS transitions only radius/padding, so the
  box jumps. No spring, no shared geometry animation (Nectar/Muelle both keep HWND fixed and animate inside).
- No fullscreen check — the island overlays borderless fullscreen apps/games, unlike the dock.
- Window always created in setup even when disabled (an idle WebView2 process for a hidden feature).
- Collapsed pill is content-sized with `min-width:156px`; shape is a floating rounded rect, not flush
  to the top edge (native `y=monitor top` is flush, but the full-height/2 region rounding leaves
  corner gaps at the edge and the pill reads as a floating badge).

## 4. Taskbar safety verdict: recoverable on relaunch, not crash-safe in place

Sound mechanisms: saves per-tray visibility + appbar state, forces `ABS_AUTOHIDE`, hides via
`ShowWindowAsync` (`shell.rs:262-299`); restore on quit/pause/mode-change; persisted
`taskbar-backup.json` adopted next launch (`shell.rs:160-174`) with a verified restore loop.

Gaps:
1. `panic = "abort"` (release profile) → a panic runs **no** restore. A panic *hook* can still restore
   before abort — not currently installed.
2. Backup is persisted **after** hiding the trays (`shell.rs:294-298`): a kill in between loses the baseline.
   Fix: write-ahead persist before any visibility change.
3. Killed-and-never-relaunched remains uncovered by design; `scripts/restore-taskbar.ps1` is the manual
   path (documented in README). Not claimed as tested beyond code inspection.

## 5. Performance findings

- 200 ms poll forever (cursor, fullscreen probe, monitor-sig every 1.2 s). Defensible for auto-hide
  latency; not parked when idle.
- 1 s snapshot: `EnumWindows` + per-window `OpenProcess` every second; fresh COM `Audio::open()` per
  snapshot; WinRT radio queries per second when the quick widget exists (default on); full `Snapshot`
  cloned per dock window. Sent even to auto-hide-collapsed docks.
- ≥2 WebViews always (`main` + always-created `island`), +1 per monitor in default `all` mode.
- README baseline (owner's PC, release): ~0.16% total CPU, ~58 MB working set, ~19 MB private over 15 s
  with welcome card open. Treat as directional; re-measure after changes (§docs/PERFORMANCE.md).

## 6. Reference analysis (screenshots supplied by owner + code studies)

From the screenshots: notch flush to the top edge with deep bottom-corner radius; collapsed notch is
content-driven and symmetric (left status cluster, centred clock, right media thumb; audio-bars glyph
while playing); expanded notch is a panel hanging from the top edge with a header row, inner cards,
progress bars and a footer meta line (AI-usage example: provider cards with % used, bars, reset times);
dock is a tight near-black pill, large corner radius, dark squircle tiles with even gaps, short dash
running-indicators, divider before the end zone.

From Muelle code (MIT): closed-form magnification — inverted smoothstep `f(d)=1−3d²+2d³`, its integral
gives per-icon shifts with both dock edges expanding equally (total width constant mid-dock); cursor
always measured in **resting** dock coordinates; fixed pre-expanded window, transform-only per-frame
motion; hysteresis; exact critically-damped spring `e^(−ωt)` with real elapsed time; event-driven
updates with unchanged-input skip; sanitised forward-compatible config.

From Nectar code (GPL-3.0 — concepts only): HWND never resizes — one fixed window, animated inner pill;
one shared critically-damped shell spring (stiffness 400 / damping 40) for width+height+radii;
collapsed ≈30×44 px logical; per-panel size table from one pure function; dock has **no magnification**
(fixed hover lift) — a deliberate anti-jitter choice; pausable polling.

Licensing: Muelle MIT (concepts/formulas may be adapted with attribution noted); Nectar GPL-3.0-only —
no code/CSS/assets transplanted; values independently re-tuned for Windocker's rendering stack.
Screenshots are design references only; no assets bundled.

## 7. Design-system / settings findings

- `brand.css` tokens (11) are used only by auxiliary panels; dock `styles.css` mixes ~200 hex /
  ~115 rgba literals and inline style vars. No shared motion tokens.
- Settings: 4 sections, debounced sliders, but accent picker commits undebounced and every commit is a
  full clone + DPAPI + two fsync writes. Onboarding is strong; "close = quit" is surprising and its
  "Quitting restores it" copy is silent about crash behaviour.
- Duplication: Launchpad button ×2, pin buttons ×3 near-identical, Tile/CardBody split rendering.

## 8. Test coverage

Strong: config corruption/migration, iCal/weather logic, island activity derivation, capability contracts.
Gaps: zero component tests; no tests for magnification math, `dock_rect` anchoring, `place()` transitions,
taskbar persist ordering, or island placement.

## 9. Fix order (implemented in this overhaul)

1. Decouple previews from native window resizing (reserved stage space) + no-redraw resize path.
2. Continuous resting-coordinate magnification (Muelle integral) applied via direct DOM transforms in a
   time-based spring loop that stops when settled; recompute on layout change from last cursor position.
3. Island: fixed-size window, inner-pill spring animation, fullscreen-aware, lazy-created only when enabled,
   richer expanded panels (media controls, volume, timers) via scoped commands.
4. Taskbar: write-ahead backup + panic-hook restore.
5. Perf diet: skip snapshots to collapsed docks, cache audio enumerator, idle-aware loop stopping.
6. Design tokens + magnification-strength setting (migrated config field).
7. Tests for the new pure math; docs; before/after measurements honestly labelled.
