# Windocker

Windocker is a macOS-inspired dock for Windows 10 and Windows 11. It sits on the top or bottom edge of the screen, launches and switches apps, and shows live tiles for the things you actually use. It runs locally. There is no Windocker account and no Windocker server.

## Install

Download the installer or the portable program from the [Windocker releases](https://github.com/temidayoxyz/windocker/releases).

1. Run the Windows setup program from the release.
2. Launch Windocker and choose how it should work with the Windows taskbar.
3. Choose whether Windocker should start when you sign in, then select **Start using Windocker** to apply your choices and show the dock.

Windows 11 includes the WebView2 runtime. On Windows 10, the installer can download it if needed. The portable `Windocker.exe` requires WebView2 and shares the installed app’s settings folder.

## Use the dock

Right-click the bar for Widgets, Settings, moving the dock, and Quit.

Open **Spotlight** from the system tray or press **Ctrl+Alt+Space** to find installed apps, run Windows commands, or calculate. If that shortcut is taken, Windocker tries **Ctrl+Shift+Space**. Settings shows the active shortcut.

Open **Windows Notifications & Tray** from the dock menu or add its tile from the Widget Gallery. The panel reads notifications on request when Windows grants access. System tray entries open the native controls that Windows exposes. [Windocker brand guidelines](docs/brand-guidelines.md)

Use **Pause dock** from the tray or Settings to hide the dock and restore the taskbar temporarily. Choose **Show dock** to resume it.

- Click a pinned app to launch it. Click it again to switch to it, or to minimize it if it is already in front.
- If an app has several windows, the click opens the list.
- Right-click a pin to unpin it, group it with the next pin, close a window, or end the task. Windocker will not end Explorer or itself.
- Drag a pin sideways to reorder it.
- Drop an `.exe` or a Start menu shortcut onto the dock to pin it.
- Scroll the volume tile to change the output volume. Click it to mute.
- Click the microphone tile to mute the mic.
- Open a tile for the larger card: weather city, timer, tasks, notes, calendar, GitHub, and the rest.

## Settings

Settings covers appearance, size, spacing, padding, distance from the screen edge, top or bottom, pill or full width, taskbar behavior, which display the dock uses, auto-hide, magnification, the 24-hour clock, and launch at startup.

Styles:

- **glass**, **ios**, and **midnight** use Windows acrylic blur behind the bar.
- **black** and **white** are solid.
- **clear** removes the bar so the tiles sit on the desktop.

Choose Primary for one dock on the main display, Follow Pointer for a dock that moves between displays, or All Monitors for one dock per logical display. Windows Duplicate mode uses one logical desktop.

Auto-hide collapses the window to a thin strip until the pointer reaches that edge.

While a borderless fullscreen app or game covers the display, Windocker hides and stops the regular updates. Maximized windows with a title bar are left alone.

## Widgets

Every included tile reads something real. If a source is missing, the tile says so.

| Area | Tiles |
| --- | --- |
| Apps | Apps, Search, Commands, Recycle Bin, Storage |
| System | CPU, Memory, Network, Top apps, Battery, Brightness, Quick toggles |
| Media | Volume, Microphone, Now playing |
| Clocks | Clock, Date, World clocks, Day progress |
| Productivity | Timer, Stopwatch, Focus, To-dos, Notes, Calendar, Screen Time |
| Weather | Current conditions, the next hours, and the day ahead, from Open-Meteo |
| Developer | GitHub contributions, with a personal access token stored only on this PC |
| Finance | Currency conversion from the Frankfurter ECB feed |

Quick toggles cover Wi-Fi, Bluetooth, the Windows light and dark theme, notification toasts, show desktop, the touch keyboard, and a screenshot saved under `Pictures\Windocker`.

Calendar can take an `https` iCal link. Screen Time counts the foreground app on this PC and ignores idle time after five minutes.

## Where settings live

Settings, notes, and tasks are in `%APPDATA%\com.windocker.app\config.json`. Startup and runtime errors are recorded in `windocker.log` in that same folder. Settings are written atomically. Windocker can recover the last valid backup and preserves damaged files in a Windows-protected archive. Provider credentials and private calendar URLs are encrypted for the current Windows user.

Quit from the tray icon, the dock menu, or Settings. Quitting puts the taskbar back.

## If the taskbar stays hidden

That can happen if Windocker is killed while the taskbar is hidden, before it can restore it. Run:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\restore-taskbar.ps1
```

Close Windocker before running the script. It shows the taskbar windows and preserves the Windows auto-hide preference.

## Updates

There is no update server. Quit Windocker from the tray, then run the newer setup program. Settings stay in your AppData folder.

## Build

Use Windows, a current stable MSVC Rust toolchain, Node.js 22.18 or newer, and the WebView2 runtime. The Windows workflow checks TypeScript, Rust formatting and lint, tests, advisories, and installer packaging.

```powershell
npm ci
npm run check
npm test
cargo test --manifest-path src-tauri/Cargo.toml --locked
npm run tauri dev
npm run tauri build
```

The installer is written to `src-tauri\target\release\bundle\nsis\Windocker_<version>_x64-setup.exe`. The portable executable is `src-tauri\target\release\Windocker.exe`. Attach both files to the GitHub release instead of committing them.

Release builds use thin LTO, `opt-level = s`, and stripped symbols.

## What this version does not do

These are left out on purpose, rather than shown as if they worked.

- Live desktop refraction. Glass styles use the Windows acrylic blur.
- Full Windows jump lists.
- A per-app volume mixer.
- Hosting icons from the system tray inside the dock. Windows does not provide a supported API for that.
- Accounts and statistics for Stripe, Shopify, and social networks.
- A signed auto-update feed.
- Changing Windows system files. Taskbar changes are the normal auto-hide setting, or hiding the taskbar window until Windocker quits.

Brightness only changes when the display exposes a Windows brightness control. External monitors often do not. Wi-Fi and Bluetooth use the Windows radio API and open Settings if that radio cannot be switched from an app.

## Performance

On this PC (12 logical processors, 125% display scaling), the release build used about **0.16% of total CPU** and **58 MB** of working set over a 15 second sample while the welcome card was open and the default tiles were updating about once a second. Private memory was about **19 MB**. A debug build on the same machine was about 0.2% and 62 MB. That is one sample, not a promise for every PC. Widgets that are not on the dock are not polled, and a borderless fullscreen app pauses the regular updates.
