# Windocker 3 engineering record

Recovery point: 745eaf8. Work on codex/windocker-3. Release requires a validated installer and real product captures.

## Feature inventory and change boundaries

| Area | Source and integration | Protection and test strategy |
|---|---|---|
| Startup, exit and crash recovery | apps/dock/src/main.rs, guard.rs, recovery.rs, app/lifecycle.rs and windocker-shell taskbar | Preserve single instance, watchdog, restore and autostart. Verify exit after every benchmark. |
| Dock, pins, groups, folders, drag and previews | app/input, drag, folders, groups, previews, mirrors and rendering, windocker-core geometry, scene.rs | Style existing compositor surfaces. Keep hit testing, per-monitor positioning and native shell actions. Exercise scale and edge tests. |
| Miniatures and minimize animation | flight, thumbnails, windocker-hook | Keep capture and hook boundaries. Test reduced motion and fullscreen suppression on Windows. |
| Menu bar, notch, media, quota, accessories and weather | menubar/island, panels, usage, media, accessories/worker, weather and windocker-weather | Keep provider visibility, background workers, click targets and popup placement. Verify empty and unavailable states. |
| Search and tray | search_worker, windocker-search, tray/native, windocker-shell | Preserve hotkeys, indexing, Explorer interactions and IPC. Check focus and shutdown. |
| Companions | mascot/script, art, workout, groove, placement and app/companion | Keep saved character keys, motion state machine, placement and click-through. Export Settings previews from native render poses. |
| Preferences and updates | apps/settings/src/App.tsx, controls, settings Tauri commands, windocker-config | Keep patch queue, localized controls, display overrides and updater identity. Initial failure currently leaves a blank window. Test rejection and retry. |
| Distribution | scripts/build-installer.ps1, packaging, .github/workflows, windocker Astro site | Build Settings before embedding. Keep release links and signing checks. Capture real native windows before updating promotions. |

## Baseline

Local pre-change release artifacts measured 9,171,968 bytes for the dock and 10,303,488 bytes for Settings. Settings passed 91 tests.
The first measure.ps1 run saw four processes, 67.5 MiB combined private commit and 2,953.1 ms process CPU in 10 seconds during parallel compilation. Startup visibility timed out. Treat this as a noisy diagnostic only. The probe checks the input class and conflates workers with the dock. Repeat using the visible surface and a quiet machine.

## Implementation order

Repair measurement and failure recovery, establish shared materials and accessible controls, refine native surfaces, replace character art and verify behavior, then capture the tested product, document and package it. Preserve IDs and config keys to avoid migrations. Reuse native composition and CSS so new materials require no new service or renderer.
