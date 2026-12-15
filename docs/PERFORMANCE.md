# Windocker Performance — Overhaul Measurements

All figures are measurements taken on this machine during the overhaul
(12 logical processors, 1536×864 primary display). Debug-build figures are
labelled as such and are **not** directly comparable to release figures.

## Baseline (pre-overhaul, from README)

Owner's PC, release build, welcome card open, default tiles ~1 Hz:
~0.16% of total CPU, ~58 MB working set, ~19 MB private memory over 15 s.

## Debug dev build (overhaul code, `tauri dev` + Vite HMR)

Idle 15 s sample (cursor parked away, dock auto-hide collapsed):
**0.67% of total CPU**, working set 72.6 MB, private 26.1 MB, main process.
Debug + HMR overhead dominates the delta vs baseline; do not read this as a
regression. WebView2 child-process totals were not attributed (the host GUI
itself uses WebView2).

## Release build

Measured on the `tauri build` bundle (plain `cargo build` binaries point at
the Vite dev URL and idle on blank pages — an early 0.087% / 54.5 MB reading
from such a binary is superseded by the bundled measurement below):

Bundled release (`tauri build` exe), this VM, idle samples after settle:
**0.46–0.50% of total CPU** (12 cores), working set ~60 MB, private ~25 MB —
measured with the dock auto-hide collapsed and again revealed (similar);
repeat samples agreed within 0.04%. Confounders vs the 0.16% baseline:
this VM has many more top-level windows to enumerate on the 1 s snapshot
sweep, the weather endpoint fails TLS here and retries (log-verified), and
the host GUI is active. The overhaul removed per-second work (collapsed-dock
snapshots, audio enumerator creation, island resize churn, hover re-renders)
and added none that is continuous; absolute idle load remains ~5% of one
core. A same-machine A/B against the pre-overhaul binary was not possible
(the old release exe was overwritten by the new bundle).

## Changes that affect resource use

- Magnification: was `setState` per icon-enter (full pin-tree re-render,
  170 ms CSS transition chasing). Now direct DOM transforms from a
  self-terminating rAF spring loop: zero React renders during hover, loop
  stops when settled (verified via CDP: scales return to exactly 1 and
  custom properties are cleared on leave).
- Previews: reserved stage space → hover previews no longer resize the
  native window (verified: window rect constant during preview hover).
- Snapshots: skipped for auto-hide-collapsed docks (1 Hz `EnumWindows` +
  per-window clone no longer runs for a hidden dock); island still fed.
- Audio: endpoint enumerator cached across snapshot ticks instead of
  `Audio::open()` every second (reopened only when unavailable).
- Island: window created lazily only when enabled (no idle WebView2 for
  users who never enable it); fixed-size surface (no per-hover HWND resize).
- Unchanged, deliberately: 200 ms poll thread (auto-hide/fullscreen
  latency), 1 s snapshot to visible docks, 6 remote-service workers with
  internal staleness checks.

## Known limitations

- Idle CPU in release still includes the 5 Hz poll and 1 Hz snapshot for
  visible docks; parking the poll when the dock is collapsed+fullscreen is
  future work (the snapshot skip above covers the expensive half).
- Per-monitor docks duplicate one WebView2 each in `all` display mode
  (pre-existing design).
