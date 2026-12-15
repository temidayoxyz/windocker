# Windocker — Feature Roadmap (post-overhaul state)

Legend: ✅ present · 🔧 improved in overhaul · ⏭ deferred (with reason)

## Dock

| Feature | State | Notes |
|---|---|---|
| Pinned apps, running apps, indicators | ✅ | dash→pill active indicator retained |
| Launch/activate/minimize, multi-window chooser | ✅ | unchanged semantics |
| Context menus (pin/unpin/group/close/end task) | ✅ | unchanged |
| Reorder (drag + Alt+arrows), drop-to-pin | ✅ | unchanged |
| Window hover previews (live DWM thumbs) | 🔧 | no longer resizes the native window (reserved space) |
| Cursor magnification | 🔧 | continuous resting-coordinate wave, strength setting, all app icons incl. running extras |
| Window previews dwell | ✅ | 260ms show / 400ms hide retained (now harmless) |
| Multi-monitor (primary/follow/all) | ✅ | unchanged; follow-mode teleport documented in audit |
| Auto-hide, fullscreen pause | ✅ | unchanged; collapsed docks no longer receive 1s snapshots |
| Jump lists | ⏭ | Muelle reads undocumented destlist layouts — too fragile to adopt |
| Badges (notification counts) | ⏭ | Muelle reads `wpndatabase.db` directly — fragile; revisit via supported APIs only |
| Genie minimize effect | ⏭ | native composition feature; wrong stack/cost for Tauri |

## Notch / Dynamic Island

| Feature | State | Notes |
|---|---|---|
| Live activities (volume flash, media, timers, pomodoro, mic, battery, next event) | ✅ | priorities unchanged |
| Collapsed ⇄ expanded morph | 🔧 | fixed HWND, inner-pill spring, flush-to-edge notch shape |
| Media controls (prev/play-pause/next, progress) | 🔧 new in expanded | via scoped `media` command |
| Volume slider + mute in expanded | 🔧 new | via scoped `set_volume`/`toggle_mute` |
| Timer/pomodoro/stopwatch pause-resume in expanded | 🔧 new | via scoped `timer_action` |
| Equalizer bars while playing | 🔧 new | CSS bars, reduced-motion safe |
| Control Centre panel (Nectar) | ⏭ | dock already has Control Center tile; duplicating in notch deferred |
| File shelf (Nectar) | ⏭ | folder stacks exist; a drop-shelf is a separate product decision |
| Album-art palette tint (Nectar) | ⏭ | media snapshot carries no artwork today; needs GSMTC thumbnail pipeline first |
| AI-usage expanded card (reference screenshot) | ⏭ | data exists (`aiUsage`); candidate next island panel — needs empty-state design |
| Fullscreen awareness | 🔧 | island now hides with the dock in fullscreen |

## Platform / quality

| Item | State |
|---|---|
| Taskbar write-ahead backup + panic-hook restore | 🔧 (kill −9 still needs relaunch/script — documented honestly) |
| No-redraw window resize | 🔧 |
| Lazy island window (no WebView when disabled) | 🔧 |
| Audio enumerator caching | 🔧 |
| Config forward-compat (`#[serde(default)]`) + clamps | ✅ pattern extended for `magnificationAmount` |
| REA binary analysis | ⏭ unavailable in this environment (see audit) |
