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
| Distribution | scripts/build-installer.ps1, packaging, .github/workflows, windocker Next.js site | Build Settings before embedding. Keep release links and signing checks. Capture real native windows before updating promotions. |

## Baseline

Local pre-change release artifacts measured 9,171,968 bytes for the dock and 10,303,488 bytes for Settings. Settings passed 91 tests.
The first measure.ps1 run saw four processes, 67.5 MiB combined private commit and 2,953.1 ms process CPU in 10 seconds during parallel compilation. Startup visibility timed out. Treat this as a noisy diagnostic only. The probe checks the input class and conflates workers with the dock. Repeat using the visible surface and a quiet machine.

## Implementation order

Repair measurement and failure recovery, establish shared materials and accessible controls, refine native surfaces, replace character art and verify behavior, then capture the tested product, document and package it. Preserve IDs and config keys to avoid migrations. Reuse native composition and CSS so new materials require no new service or renderer.

## Implementation and evidence

- Reused Windows Composition, the existing bar and dock windows, the per-display layout code, the Rust preference store, the React patch queue and the native companion scheduler. No new production dependency or background process. The app is an incremental revision of the existing source.
- Added the Tide icon, native glass palette and running indicators, a shared notch path and clip geometry, more compact quota rows and a localized inactive-player state. Settings gains Windows caption placement, line art, keyboard focus treatments, a thin scrollbar and a low-profile source link. Changes apply to the shared shell. Individual native menus and existing search layouts retain much of their previous structure.
- Seven new sprites use the established pose, workout and interaction machinery. Persisted character identifiers remain compatible. Changing those identifiers would have broken saved preferences. No user database migration.
- Settings now handles initial read failures, stale display reads and interrupted saves before imports. Rust stores recovery copies before overwriting invalid configuration. A loopback fixture now stays available until its synchronous client finishes. A Windows-only test caught unnecessary scrolling at 768px with five providers. Corrected the row budget and reran without changing the assertion.
- Local Windows checks: 96 Settings tests, 986 Rust tests passed with 191 ignored by the standard run, plus targeted native companion lifecycle, popup overflow and media control tests. Six isolated installer and release script checks passed. An initial packaging run encountered a loaded hook DLL. Subsequent desktop captures ran from separate binaries, outside the linker output directory.
- The corrected baseline recorded 5383 ms to a visible surface, 60.1 MiB private commit, 16.3 MiB private working set and 203.1 ms process CPU over 10 seconds across four dock processes. The first 3.0 candidate recorded 2046 ms, 62.8 MiB, 16.3 MiB and 1343.8 ms respectively. Builds were active and Settings was opened during testing. These samples are not a controlled comparison. No startup or idle savings claimed.

A second pair of runs used identical isolated profiles, disabled search, updates, weather, companions and Genie, and enabled the clock and Island. After 30 seconds of warmup, each dock and guard was sampled for 30 seconds.

| Candidate | Visible | Combined private commit | Process CPU over 30 s | Process count |
|---|---:|---:|---:|---:|
| Installed 2.0 binaries | 1,948 ms | 32.1 MiB | 78.1 ms | 2 |
| 3.0 candidate before the empty-library adjustment | 1,389 ms | 33.4 MiB | 671.9 ms | 2 |

CPU rose in these individual samples. Concurrent builds and uncontrolled desktop activity make attribution uncertain. These numbers exclude the separately launched WebView2 Settings app. Confirm with repeated quiet samples before drawing a performance conclusion.

- Physical clone/extend, unplug/reconnect, Windows 10, sleep/resume, a long soak, first-install and upgrade rollback on a clean profile, and complete provider interactions require additional verification. The project has not been independently rewritten from scratch or certified free of defects.
