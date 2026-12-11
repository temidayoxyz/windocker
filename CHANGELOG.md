# Changelog

## 1.9.0

Windocker 1.9 adds a Dynamic Island: a floating notch pinned to the top-center of your screen that surfaces live activities at a glance.

### Added

- **Dynamic Island notch.** A pill attached to the top edge shows what Windocker is busy with right now: the playing track, running or paused Focus/Timer/Stopwatch countdowns, a brief volume or mute HUD when you change output, a muted-microphone reminder, charging or low battery, and your next calendar event within the hour. Hover to expand it into a list of everything active, and click an item to open the related dock widget. The island follows your display-mode setting (primary monitor, or the monitor your cursor/dock is on), hides while the dock is paused, and can be turned off in Settings under **Dynamic Island notch**. It is on by default for existing configurations.

### Verification

- 45 Rust tests, 25 frontend tests, strict Clippy (`-D warnings`), TypeScript checks, `cargo audit` (0 vulnerabilities), and production packaging (frontend build and NSIS installer) pass.

## 1.8.0

Windocker 1.8 fixes dock flicker while moving the mouse across the dock, and includes every reliability fix from 1.7.0.

### Fixed

- **The dock no longer blinks or shakes while hovering icons.** Moving the cursor across running-app icons repeatedly blanked the window-preview thumbnail and flashed the dock window itself. The preview thumbnail is now moved in place instead of being unregistered and re-registered on every update (and replacements are registered before the old one is dropped, so the preview box never flashes empty), redundant preview updates from resize events are ignored, the preview survives brief crossings between icons instead of toggling, and brief preview show/hide cycles no longer resize the dock window.

### Verification

- 45 Rust tests, 17 frontend tests, strict Clippy (`-D warnings`), TypeScript checks, and production packaging (frontend build and NSIS installer) pass.

## 1.7.0

Windocker 1.7 is a reliability release: it fixes several ways settings, the taskbar, or a window could get stuck, and polishes timers, Spotlight, and panel editing.

### Fixed

- **Settings no longer brick startup when credentials are damaged.** If the protected credential envelope in `config.json` cannot be read (for example it was sealed for another Windows user after the settings folder was copied), Windocker now starts with default settings, preserves the damaged file as a sealed `config.corrupt-*.dpapi` copy, and lets you re-enter credentials in setup. An unreadable settings backup likewise no longer blocks an otherwise valid configuration.
- **The Windows taskbar survives force-quitting Windocker.** The original taskbar visibility and auto-hide state are now saved before the taskbar is hidden and restored on the next launch, so ending the Windocker process while the taskbar is hidden no longer leaves it gone until Explorer restarts.
- **One bad calendar event no longer empties the calendar.** Events with an unknown time zone, an invalid recurrence rule, or an end before their start are skipped individually instead of failing the whole feed, and long-running recurring series no longer exhaust the expansion limit before reaching the visible window.
- **Weather hi/lo always belong to today.** A missing field in today's forecast now surfaces as unavailable instead of silently showing tomorrow's high and low next to today's sunrise and sunset.
- **Panel and dock state stays consistent across windows.** Removing a widget, folder, or stack that is open in another dock window now closes that panel instead of leaving the dock stuck reporting an open panel. Previews clear their native thumbnail when the last previewed window closes, and repeating the same toast message extends how long it stays visible.
- **Editing fields stop losing or reverting text.** Text typed while a secret or note is saving is kept; weather city, world-clock cities, currency, and folder-name fields follow saves from other windows instead of overwriting them with stale values when you merely tab through.
- **Timers and volume respond correctly.** The stopwatch now shows elapsed seconds without starting at 00:01, and scrolling the volume tile steps once per wheel movement instead of collapsing a fast scroll into a single step.
- **Screenshots and icons render correctly.** A screenshot that saved successfully is no longer reported as failed when revealing it in Explorer fails; phone photos keep their EXIF orientation in thumbnails and previews; and icons larger than 128px are scaled down whole instead of showing only their top-left corner.
- **Spotlight findability improved.** Searches now match joined words (searching `vscode` finds Visual Studio Code, `office365` finds Office 365), acronyms (`vsc`), and names with special letters (`strasse` finds Straße, `soren` finds Søren). An exact executable-name match now ranks above a name-prefix match, and a failed Spotlight action announces its error once instead of twice.
- **Calculator results are cleaner.** Expressions such as `0.1 + 0.2` display `0.3` instead of `0.30000000000000004`, and Spotlight now calculates percentages (`50%`), implicit multiplication (`2(3+4)`), and scientific notation (`1e3 + 1`).
- **The diagnostic log is bounded.** `windocker.log` rotates to a single backup file at 256 KiB instead of growing without limit when an error repeats.

### Verification

- 44 Rust tests, 17 frontend tests, strict Clippy (`-D warnings`), TypeScript checks, and the production frontend build pass. New regression tests cover damaged-credential recovery, unreadable backups, bad calendar events, weather row alignment, EXIF orientation, oversized icons, taskbar backup persistence, log rotation, calculator forms, and Spotlight ranking.

## 1.6.0

- Added the Windows bridge to the dock menu and Widget Gallery. Read Windows notifications on request and open the system tray controls that Explorer exposes.
- Adopted the interlocking-bracket icon and the royal-blue and mint palette across setup, Settings, Spotlight, and the Windows bridge.

## 1.5.1

### Fixed

- The Windows icon now opens Launchpad on the first click and closes it on the next.
- Right-click menus open inward from the dock and keep the dock in place. Tile and app menus include **Windocker Settings**.
- Hover magnification keeps icon click targets steady, and Windows restores the rounded acrylic shape when the dock reappears after auto-hide.

### Verification

Installed Windows checks covered menus and Launchpad on both dock edges at 100% and 125% display scaling. The checks also covered hover magnification, acrylic restoration after auto-hide, and opening Settings from a tile menu.

## 1.5.0

Windocker 1.5 introduces dedicated setup and Settings windows, plus a keyboard launcher for Windows.

### Added

- Guided first-run setup for the Windows taskbar and startup preferences. The Windows taskbar stays as it is by default, and launching at sign-in is opt-in.
- A separate Settings window with a live dock appearance preview and controls for pausing, resuming, and quitting the dock.
- Spotlight for installed apps, Windows actions, calculations, and web searches. Open it from the tray or press **Ctrl+Alt+Space**. Windocker tries **Ctrl+Shift+Space** if the first shortcut is in use.

### Fixed

- The dock activates after setup completes. Pausing or quitting restores the Windows taskbar.
- Settings, Spotlight, and secondary docks open without blocking the Windows webview event loop. Display changes reconcile dock windows with the selected monitor mode.
- The installer asks you to quit Windocker before upgrading or uninstalling so it can restore the taskbar and finish saving.

### Verification and known limits

Installed checks covered setup, activation, Spotlight, pause and resume, restart, upgrade, uninstall, and taskbar restoration. Extended mode was verified with two displays at 125% and 100% scaling. Duplicate mode has automated coverage. Live Duplicate mode and monitor reconnection still need hardware verification.

## 1.4.1

Windocker 1.4.1 improves dock, taskbar, and settings reliability on Windows 10 and Windows 11.

### Fixes

- Restored the original Windows taskbar visibility and auto-hide setting when Windocker exits. Improved dock placement, fullscreen detection, and reconciliation when displays change, including mirrored displays and displays with different scaling.
- Fixed pointer and keyboard pin reordering. The dock now scrolls horizontally when it runs out of room, and previews close when their source windows disappear.
- Added Folder Stack pagination, prevented older navigation requests from replacing the current folder, and expanded image preview support.
- Fixed Timer, Stopwatch, and Focus pause, resume, reset, and completion behavior across dock windows.
- Improved Windows startup registration, app launching, screenshot saves, default audio and microphone handling, Wi-Fi, Bluetooth, and monitor brightness controls.
- Improved calendar recurrence and timezone handling, meeting auto-pause, weather forecasts, currency conversion, GitHub contribution streaks, and local AI activity reporting.

### Security and data

- Settings writes now use atomic replacement and recover from the last valid backup if the primary file is damaged. User-added apps and deliberately empty pin lists are preserved across restarts.
- On first launch, Windocker migrates existing provider credentials and private calendar URLs into storage protected by the current Windows user account. Native command permissions and Folder Stack file access have also been tightened.

### Verification and known limits

The release passed 33 Rust tests, nine frontend tests, strict Clippy, TypeScript checks, and Windows x64 packaging. Installed workflow tests covered taskbar restoration, Windows startup registration, dock overflow, pin reordering, and Folder Stacks.

Physical Duplicate and Extend transitions and live device operations still need verification on suitable hardware. Calendar feeds with unmapped custom timezone definitions or `THISANDFUTURE` recurrence overrides remain unsupported.

## 1.4.0

Dock Stacks & Finder-lite update:

- **Folder Dock Stacks**: Drag and drop any folder onto the dock (or right-click Launchpad to pin **Downloads**, **Documents**, or **Desktop**) to create expandable Dock Stacks with Grid/List views, subfolder navigation, and Explorer integration.
- **Quick Preview (Finder-lite)**: Preview images, text/code/config files, and folder summaries directly inside any Dock Stack before opening or revealing in Windows Explorer.

## 1.3.1

Hotfix for v1.3.0 multi-monitor, icon catalog, Launchpad search, and hover clipping:

- **Instant App Catalog & Icons (`catalog.json` cache)**: Cached scanned Start Menu apps locally and skipped slow/unreachable UNC network shortcuts so Launchpad search and pinned app icons load immediately with zero `?` placeholders.
- **Hover Magnification & Tooltip Clipping Fix**: Removed `overflow-x: auto` from `.tile.apps` (which forced `overflow-y` clipping in CSS), restoring full unclipped magnification and hover labels.
- **Per-Monitor Auto-Hide Bounds**: Fixed `autoHide` edge detection in Extend mode to check cursor bounds per-monitor rather than globally.

## 1.3.0

Multi-monitor rendering fix, native-first icon philosophy, and refined dock UI:

- **Multi-Monitor Rendering & Hotplug Fix**:
  - Defaulted `displayMode` to `"all"` (with automatic v3→v4 migration when hiding the Windows taskbar) so extended monitors never show a blank taskbar space.
  - Fixed secondary monitor WebView2 rendering by calling `window.show()` (`ICoreWebView2Controller::put_IsVisible(TRUE)`) before atomic Win32 `SetWindowPos` placement.
  - Added per-monitor screen/DPI metric events (`monitor`), per-monitor borderless-fullscreen detection, and automatic monitor hotplug/resolution/arrangement change detection in the background loop.
  - Guarded Welcome and Settings modals to open only on the primary dock instance.
- **Native-First Icon System**:
  - Prioritized authentic extracted Windows application icons (including 96×96 `.lnk` `GetIconLocation` extraction) instead of overwriting recognizable app branding with generic macOS icons.
  - Replaced legacy macOS icon packs with four cohesive Windocker styles: **Windocker** (default), **Squircle Frame**, **Dark Frame**, and **Original**.
  - Reserved custom Windocker vector icons for shell utilities lacking native `.exe` icons (Launcher, Trash, Folders, Settings).
- **Refined Dock UI & Window Controls**:
  - Added active/focused window indicator (`foregroundHwnd`) with an accent glow pill under the currently active app, distinct from background running dots.
  - Added purpose-built Minimize and Close icon controls in the live DWM window preview card and multi-window switcher.
  - Added clean horizontal overflow scrolling in the app dock for large numbers of pinned/running apps.

## 1.2.0

Multi-Monitor & Window Engine update, plus non-blocking async architecture:

- **Non-Blocking Async Architecture**: Moved blocking Windows API, Wi-Fi/Bluetooth, brightness, wallpaper, and app-launch commands off the main UI thread (`spawn_blocking`), dispatched background placement onto the main thread (`run_on_main_thread`), and fixed quit/teardown so Windocker never triggers Windows "Not Responding" Ghost Windows.
- **Per-Monitor Dock Instances (`All Monitors`)**: Added **All Monitors** mode in System Settings → Dock & Taskbar to spawn an independent synchronized dock on every connected display.
- **DWM Live Window Thumbnail Previews**: Hovering any running app icon displays a live hardware-accelerated DWM thumbnail preview card with window title, multi-window switcher tabs, click-to-focus, and quick close.
- **Middle-Click Close & Shift+Click New Instance**: Middle-click any running app icon on the dock to close its window; Shift+click any pinned or running app to launch a new instance.

## 1.1.1

Quality-of-life, multi-monitor, icon accuracy, and stability hotfix for 1.1.0:

- **Taskbar Hidden by Default**: Sets `taskbarMode` to `"hidden"` (with automatic migration from 1.1.0) and polls to re-hide `Shell_TrayWnd` and `Shell_SecondaryTrayWnd` so Windows 11 Extend-mode taskbars stay hidden.
- **Hover Tooltips & Bottom Spacing**: Expanded transparent stage headroom so magnified hover app labels are never clipped, and reduced bottom edge padding so the dock sits closer to the screen edge.
- **Icon Deduplication & Accuracy**: Fixed duplicate File Explorer pins, stopped `opencode.exe` from matching VS Code, added a dedicated **Telegram** squircle icon, and updated the Launchpad icon to a macOS-squircle Windows 11 emblem.
- **Wi-Fi & Bluetooth Device Pickers**: Split Control Center Wi-Fi and Bluetooth pills so clicking the chevron opens a device/network list with radio toggle, Wi-Fi network connect, Bluetooth paired/connected status, and Windows Settings shortcut.
- **Smooth Launchpad & Clean Quit**: Fixed Launchpad search height to prevent flicker, replaced separate size/position calls with atomic Win32 `SetWindowPos` (eliminating mid-screen jumps on launch), and hid the window + stopped background polling on exit to prevent "Not Responding" white frames.

## 1.1.0

Major macOS-style dock, icon pack, and LumaBar-inspired bento widget upgrade for Windows 10 and Windows 11.

### macOS Icon Packs & App Dock

- Four selectable icon packs: **macOS Sequoia**, **macOS Dark**, **Tahoe Glass**, and **Windows Native**.
- Built-in macOS squircle icon replacements for common Windows apps (File Explorer → Finder, Edge → Safari, Windows Terminal/PowerShell → Terminal, Notepad/Notes → Notes, Task Manager → Activity Monitor, VS Code, Settings, Calculator, Mail, Music, Photos, Chrome, Firefox, Discord, Docker, GitHub), macOS folder icons for groups, and dynamic empty/full macOS Trash.
- Optional squircle framing for any unmapped Windows `.exe`, plus right-click **Change macOS Icon…** per pinned app.
- Cursor-proximity parabolic magnification wave, launch bounce animation, hover tooltip labels, and automatic display of unpinned running Windows apps after a dock divider.
- Dedicated **Launchpad** modal with instant search and one-click Pin/Launch.
- Higher-resolution 96×96 Windows icon extraction (`PrivateExtractIconsW`) and transparent icon alpha preservation.

### Dock Styles & macOS UI

- Seven themes: **Liquid Glass**, **macOS Dark**, **iOS Frosted**, **Midnight**, **Pure Black**, **Pure White**, and **Clear**, with optional Windows Desktop Acrylic Blur toggle.
- Redesigned **System Settings**, **Widget Gallery**, **Welcome**, and popover sheets with macOS traffic-light titlebars, pill switches, accent presets, and `Esc` / blur dismissal.

### LumaBar-Inspired Bento Widgets

- **Control Center (`quick`)**: Wi-Fi and Bluetooth capsules, Dark/Light mode switch, and notification toast mute toggle.
- **Audio & Brightness (`volume`, `brightness`)**: Active Windows playback device name readout and inline macOS pill sliders.
- **Productivity (`pomodoro`, `timer`, `stopwatch`, `todos`, `notes`, `calendar`, `screen-time`)**: Red-bordered Focus `1/4` card and blue-bordered Timer card with inline Play/Pause/Skip controls, checkable inline To-dos, macOS Notes preview card, and optional meeting auto-pause.
- **Clocks & Weather (`today`, `clock`, `flip-clock`, `analog-clock`, `date`, `world-clock`, `day-progress`, `weather`, `weather-details`)**: Split-flap Flip Clock, minimal Analog Clock, Today + Weather bento tile, 3×10 dot-matrix Day Progress, and Weather Details (wind, precipitation, humidity, sunrise/sunset, H/L).
- **System, AI & Utilities (`system-rings`, `battery`, `ai-limits`, `screenshot`, `wallpaper`, `recycle`, `commands`)**: Dual CPU/RAM circular rings, Liquid Wave and Solid Squircle battery styles, local Claude/Gemini/Codex activity + optional DeepSeek balance, 3-button Capture bar, desktop Wallpaper thumbnail & switcher, and Spotlight command/math/app launcher.

## 1.0.0

First public release of Windocker, a macOS-inspired dock for Windows 10 and Windows 11.

### Dock

- Pill and full-width layouts on the top or bottom edge.
- Size, spacing, padding, and distance from the screen edge.
- Pinned apps, running indicators, launch, switch, minimize, reorder, group, and drop-to-pin.
- Glass, iOS, midnight, black, white, and clear styles. Glass styles use Windows acrylic.
- Auto-hide, and a taskbar that can auto-hide, hide, or stay untouched. Quitting restores it.

### Widgets

Live tiles for apps, search, commands, Recycle Bin, storage, CPU, memory, network, top apps, battery, brightness, quick toggles, volume, microphone, now playing, clock, date, world clocks, day progress, timer, stopwatch, focus, to-dos, notes, calendar, screen time, weather, GitHub, and currency.

### Also in this release

- First-launch taskbar choice, settings, system tray, and optional startup.
- Settings stored locally in `%APPDATA%\com.windocker.app`. No account and no Windocker server.
- NSIS installer and a portable executable. WebView2 is required.

On the development PC, the release build used about 0.16% of total CPU and 58 MB of working set during a 15 second sample with the welcome card open.
