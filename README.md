<img align="left" src="assets/brand/windocker-1024.png" alt="" width="72" />

# Windocker 3

A glass dock, menu bar and searchable launcher for Windows. Keep daily apps near the pointer, switch between open windows and glance at media controls without leaving your work.

[Download for Windows x64](https://github.com/temidayoxyz/windocker/releases/latest/download/Windocker-Setup.exe) · [Release history](https://github.com/temidayoxyz/windocker/releases) · [Report an issue](https://github.com/temidayoxyz/windocker/issues)

![Detail of the Windocker dock showing running applications](windocker/src/assets/tide/dock.png)

## Get started

1. Use **64-bit Windows 10 version 1903 or newer, or Windows 11**. Settings uses the Microsoft Edge WebView2 runtime.
2. Download `Windocker-Setup.exe` from Releases. Check the version and provenance before opening the per-user installer. If Windows warns about the publisher, verify the file before proceeding.
3. Open Windocker from Start. In **Dock**, choose a screen edge, size, spacing and display. Try intelligent hiding if you want more space when a window reaches the dock.
4. Open **Appearance** to choose a material. Windows transparency settings and the available compositor features affect how glass looks. For a solid surface, disable Windows transparency effects.

![Windocker 3 Dock settings](windocker/src/assets/tide/settings.png)

## Everyday controls

| Area | Try this |
| --- | --- |
| Dock | Click to launch or switch, click the foreground app again to minimize, or right-click for its jump list. Drag files onto compatible apps and folders. |
| Windows | Choose when window previews appear. Hover to inspect a window, click to switch or press Escape to dismiss. Enable minimized thumbnails to keep windows beside the dock. |
| Menu bar | Enable the top strip for media, system monitoring and status controls. Set visibility separately from the dock. |
| Island | Choose how the compact player opens. Media controls depend on an active Windows media session. Usage indicators require a supported provider. |
| Companions | Pick Pip, Sprig, Kite, Reef, Comet, Echo or Beacon. Keep a companion visible or let it appear for events. Existing saved character slots carry over. |
| Search | In Spotlight or Both mode use **Win+S**. Launchpad-only mode retains the Windows Search shortcut. Try a calculation, an app or an indexed filename. |
| System | Manage startup, language and whether Windocker checks for or installs updates. |

![Compact media island](windocker/src/assets/tide/bar.png)

<details>
<summary>See Island controls and optional hover expansion</summary>

![Island preferences](windocker/src/assets/tide/island-settings.png)

</details>

## Preferences and recovery

- **Keep your setup.** Quit Windocker before manually copying `%APPDATA%\Windocker\config.json`. Prefer Settings for changes. If the file is damaged, preserve it and any recovery copies before restoring a known-good backup.
- **Missing taskbar?** Quit the dock normally. If Explorer still has no taskbar, run `windocker.exe --restore` from the installation directory.
- **Search missing files?** Check the Windows Search indexing scope and exclusions in Settings. Search history is local and can be cleared.
- **Problem after a monitor change?** Check the selected display and edge. Include display order, scaling percentages, Windows build and whether the screens were extended or duplicated in a bug report.

## Build on Windows

Install Rust with the MSVC toolchain, Visual Studio C++ Build Tools, Windows SDK, WebView2, Node.js and pnpm. Run from the repository root.

```powershell
pnpm --dir apps/settings install --frozen-lockfile
pnpm --dir apps/settings test
pnpm --dir apps/settings build
cargo fmt --all --check
cargo test --workspace --locked
cargo clippy --workspace --locked --all-targets -- -D warnings
```

Run `cargo run -p windocker` for the native dock or `pnpm --dir apps/settings tauri dev` for Settings. The dock takes over the taskbar. Quit before packaging so the running executable does not block the build.

```powershell
pwsh -NoProfile -File scripts/build-installer.ps1
```

The installer is under Cargo’s target directory in `release/bundle/nsis`. A local build without an updater signing key is for testing. For the Astro website, run `pnpm --dir windocker install --frozen-lockfile`, then `pnpm --dir windocker check` and `pnpm --dir windocker build`.

## Contribute

Start with the [feature inventory](WINDOCKER-3.md). Native rendering and window behavior live in `apps/dock`, Settings in `apps/settings`, shared configuration and platform services in `crates`, and the website in `windocker`. Keep pull requests focused. Include reproduction steps, regression tests, screenshots of visual changes and any Windows configurations you could not test. Remove personal details from captures and diagnostic files.

Distributed under the [MIT license](LICENSE).

## Privacy and optional connections

The dock runs locally. These features can contact other services.

- **Updates:** Settings asks GitHub Releases for a newer version when it
  opens, and once a day, a couple of minutes after you turn on the computer,
  Windocker does the same in the background and installs what it finds. Turn off
  the installing in Settings → System
  → *Install updates automatically*, or everything with *Check for updates
  automatically*.
- **AI provider usage:** while a supported client is running, Windocker reads its
  existing local sign-in and asks that provider for available plan limits
  every five minutes while visible, or when you press Refresh. For Gemini CLI
  and Antigravity, Gemini Pro and Flash quotas are shown separately when
  available; Antigravity is queried through its local service. Credentials stay
  in memory and are never stored by Windocker.
  Claude Desktop's optional fallback reads only local account metadata and
  saved quota observations; it never decrypts Desktop credentials or adds HTTP
  requests. Missing, ambiguous or expired observations are not displayed.
  For Z.ai Coding Plan, Windocker reads
  the key from OpenCode's local `auth.json` or `ZAI_API_KEY` /
  `ZHIPU_API_KEY`, then sends it to Z.ai's quota service. Turn usage queries
  off in Settings → Menu bar → *Show AI provider usage*.

- **Weather:** when enabled, approximate Windows coordinates are sent to
  Open-Meteo for a cached forecast (every 30 minutes while visible, or 60 in
  energy saver). Settings resolves the current device's city through
  BigDataCloud after Windows location consent, caching the name at the same
  approximate coordinates. No IP fallback is used. BigDataCloud may use
  anonymous location/IP pairings to improve its geolocation data. Manual city
  search uses Open-Meteo only when submitted. Turning weather off stops these
  requests.

Weather data: [Open-Meteo](https://open-meteo.com/) · location search:
[GeoNames](https://www.geonames.org/) via Open-Meteo ·
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
Temperatures are rounded and hourly values grouped for display.
Automatic city names: [BigDataCloud](https://www.bigdatacloud.com/docs/free-api/free-reverse-geocode-to-city-api).

Search happens on your PC: what you type is not sent anywhere, and a web search
opens your browser only when you choose that result. What you open from it is
remembered in `%APPDATA%\Windocker\search-history.tsv` to rank it higher; turn that
off, or clear it, in Settings → Search.
