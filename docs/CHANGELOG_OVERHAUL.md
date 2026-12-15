# Overhaul Changelog

Branch `overhaul/dock-notch-redesign` (from v1.9.0 dev, `42d02a4`).
Licence note: Muelle (MIT) concepts/formulas adapted; Nectar (GPL-3.0-only)
studied for concepts only — no code, CSS or assets copied. Reference
screenshots used for design study only.

## Dock stability (the "dancing")
- Live window previews no longer resize the native window: the stage permanently
  reserves preview space when previews are enabled (`--preview-reserve`).
  Verified live: dock window rect constant through preview hover.
- Magnification rebuilt as a continuous cursor-distance wave in resting layout
  coordinates (inverted-smoothstep falloff + gap-preserving layout integral,
  growth re-centred between edges; `src/dockMath.ts`). Applied via DOM
  transforms from a time-based critically-damped spring loop that stops when
  settled — no React re-renders on mousemove, no feedback loop possible.
  Verified live via CDP: hovered icon 1.40×, neighbours 1.27×/1.06×, symmetric
  edge shifts, exact settle to 1.0.
- New setting: magnification strength 0–160% (`magnificationAmount`, migrated
  config field with clamp + tests).
- Magnification wave now includes standalone Launchpad and running-app icons.
- Native resize uses `SWP_NOREDRAW` + `RedrawWindow` (no white flash).

## Dynamic Island notch
- Fixed-size native window (440×220, lazily created only when enabled);
  inner pill morphs width/height/radius on one shared critically-damped
  spring. No HWND resize on hover (the old stepping/jumping is gone).
- Flush-to-top-edge notch shape (square top corners, deep bottom radius),
  solid near-black surface; equalizer bars while media plays; tabular
  countdowns; volume bar on flash.
- Expanded panel: header + remaining activities (no duplicate primary row),
  media transport + progress, volume slider/mute, timer/pomodoro/stopwatch
  pause-resume — via scoped existing commands (`media`, `set_volume`,
  `toggle_mute`, `timer_action`); capability allow-list test updated to an
  exact assertion.
- Island now hides during borderless fullscreen (like the dock) and its
  window no longer carries a full-window region (fixes clipped top corners
  and a white artifact outside the pill).
- One spring implementation total (`dockMath.ts`), shared by dock + island.

## Taskbar safety
- Backup persisted write-ahead (before hiding trays / changing appbar state),
  closing the kill-in-between baseline-loss race.
- Panic hook restores the taskbar before abort (best-effort try-lock; skips
  only if the panicking thread itself held the backup mutex — write-ahead
  persisted backup then covers recovery on next launch).

## Performance
- 1 Hz snapshots skipped for collapsed (auto-hidden) docks.
- Audio endpoint enumerator cached across snapshot ticks.
- Island WebView2 only exists when the feature is enabled.
  See docs/PERFORMANCE.md for measurements and honest limits.

## Addendum — auto-hide slide (post-release feedback)

Owner testing showed the dock still felt like it "danced"/popped up on hover
with Auto-hide enabled. Root cause, compared against Muelle/Nectar:
Windocker's collapse was an instant native teleport (window jumped to a
4 px tip), Muelle slides a spring-shifted dock inside a fixed window with
enter/leave halos + hide delay and defaults auto-hide **off**; Nectar's
default dock mode is `smart` (sticks unless covered).

Fix: collapse is now a frontend slide of the pill inside a fixed-size
window (320 ms spring-ease, 4 px tip peeking), native geometry identical
hidden or shown; 350 ms hide-intent before committing a collapse, instant
reveal on edge contact, `dock-collapsed` event for immediate frontend
updates, 80 ms edge polling while collapsed (200 ms otherwise). Auto-hide
default remains off (dock sticks, matching both references).

## Tests
- New: `tests/dock-math.test.mjs` (7 tests: falloff, no-overlap property sweep,
  edge centring, spring no-overshoot/composition), island spring/geometry
  tests (+5), Rust config clamp test (+1). Suites: JS 37/37, Rust 46/46,
  `tsc` clean, `cargo clippy -D warnings` clean, `cargo fmt` clean.
- Not covered by automation (needs live Explorer/HWNDs): taskbar hide/restore
  ordering, `place()` transitions — verified by code inspection + runtime
  smoke test only. Kill −9 recovery still relies on relaunch adopting the
  persisted backup, or `scripts/restore-taskbar.ps1`.
