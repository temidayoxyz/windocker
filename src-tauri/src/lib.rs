mod apps;
mod config;
mod credentials;
mod hotkey;
mod lifecycle;
mod model;
mod native_wifi;
mod services;
mod shell;
mod system;
mod windows_notifications;
mod windows_tray;

use chrono::Timelike;
use std::collections::{HashMap, HashSet};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use tauri::{AppHandle, Emitter, Manager, State, WebviewWindow};
use tauri_plugin_autostart::ManagerExt;

use crate::config::Store;
use crate::model::{
    AiProviderStat, AppEntry, CalEvent, Config, CurrencyNow, GithubNow, Patch, RoundRect, Snapshot,
    WallpaperItem, WeatherNow, Widget,
};
use crate::shell::TaskbarMode;

struct ScreenDay {
    day: String,
    total: u64,
    hours: Vec<u64>,
    apps: HashMap<String, u64>,
    path: std::path::PathBuf,
}

struct Remote {
    weather: Option<WeatherNow>,
    weather_at: Option<Instant>,
    weather_query: String,
    github: Option<GithubNow>,
    github_at: Option<Instant>,
    github_token: String,
    currency: Option<CurrencyNow>,
    currency_at: Option<Instant>,
    currency_key: String,
    ai_usage: Vec<AiProviderStat>,
    ai_at: Option<Instant>,
    events: Vec<CalEvent>,
    events_at: Option<Instant>,
    ical_url: String,
    wallpaper_path: String,
    wallpaper_thumb: Option<String>,
    paused_events: HashMap<(String, i64), i64>,
    ical_error: Option<String>,
    deepseek_key: String,
}

#[derive(Clone)]
struct Placement {
    css_w: f64,
    css_h: f64,
    display_ready: bool,
    render_ready: bool,
    collapsed: bool,
    fullscreen: bool,
    scale: f64,
    screen_w: f64,
    screen_h: f64,
    monitor: isize,
    bounds: (i32, i32, i32, i32),
    last_window_bounds: (i32, i32, i32, i32),
    last_metrics: Option<(f64, f64, f64)>,
    regions: Vec<RoundRect>,
    applied_regions: Option<Vec<shell::WindowRegion>>,
    panel_open: bool,
    show_processes: bool,
    applied_bounds: Option<(i32, i32, i32, i32)>,
    reveal_until: Option<Instant>,
    leave_since: Option<Instant>,
}

impl Default for Placement {
    fn default() -> Self {
        Self {
            css_w: 960.0,
            css_h: 112.0,
            display_ready: false,
            render_ready: false,
            collapsed: false,
            fullscreen: false,
            scale: 1.0,
            screen_w: 1280.0,
            screen_h: 720.0,
            monitor: 0,
            bounds: (0, 0, 1280, 720),
            last_window_bounds: (0, 0, 1280, 720),
            last_metrics: None,
            regions: Vec::new(),
            applied_regions: None,
            panel_open: false,
            show_processes: false,
            applied_bounds: None,
            reveal_until: None,
            leave_since: None,
        }
    }
}

struct Core {
    store: Store,
    catalog: Mutex<Vec<AppEntry>>,
    previews: Mutex<HashMap<String, PreviewThumb>>,
    screen: Mutex<ScreenDay>,
    remote: Mutex<Remote>,
    placements: Mutex<HashMap<String, Placement>>,
    island: Mutex<IslandState>,
    monitor_sig: Mutex<String>,
    desired_docks: Mutex<HashSet<String>>,
    monitor_sync_needed: AtomicBool,
    running: AtomicBool,
    paused: AtomicBool,
    panels: Mutex<()>,
    shortcut: Mutex<Option<hotkey::Hotkey>>,
    last_foreground: Mutex<Option<(i64, u32)>>,
    startup_registration: Mutex<()>,
}

const MAX_LOG_BYTES: u64 = 256 * 1024;

fn rotate_log(path: &std::path::Path) {
    // Keep a single rotated generation; if the rename fails, truncate so a
    // persistent error loop still cannot grow the log without bound.
    let backup = path.with_extension("log.bak");
    let _ = std::fs::remove_file(&backup);
    if std::fs::rename(path, &backup).is_err() {
        let _ = std::fs::write(path, b"");
    }
}

fn log_line(dir: &std::path::Path, message: &str) {
    let message: String = message.chars().take(2048).collect();
    let line = format!(
        "{} {message}\n",
        chrono::Local::now().format("%Y-%m-%d %H:%M:%S")
    );
    let path = dir.join("windocker.log");
    if std::fs::metadata(&path).is_ok_and(|meta| meta.len() > MAX_LOG_BYTES) {
        rotate_log(&path);
    }
    if let Ok(mut file) = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(path)
    {
        use std::io::Write;
        let _ = file.write_all(line.as_bytes());
    }
}

fn show_primary_dock(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        if let Some(core) = app.try_state::<Arc<Core>>() {
            if let Some(placement) = core
                .placements
                .lock()
                .unwrap_or_else(|error| error.into_inner())
                .get_mut("main")
            {
                placement.collapsed = false;
                placement.reveal_until = Some(Instant::now() + Duration::from_secs(3));
            }
            place(&core, &window);
        } else {
            let _ = window.show();
        }
    }
}

#[tauri::command]
async fn open_settings(app: AppHandle) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || lifecycle::open_control(&app))
        .await
        .map_err(|error| error.to_string())?
}

fn now_ms() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

fn today() -> String {
    chrono::Local::now().format("%Y-%m-%d").to_string()
}

impl ScreenDay {
    fn load(dir: &std::path::Path) -> Self {
        let path = dir.join("screen-time.json");
        let day = today();
        let mut hours = vec![0u64; 24];
        let mut apps = HashMap::new();
        let mut total = 0u64;
        if let Ok(text) = std::fs::read_to_string(&path) {
            if let Ok(value) = serde_json::from_str::<serde_json::Value>(&text) {
                if value["day"].as_str() == Some(&day) {
                    total = value["total"].as_u64().unwrap_or(0);
                    if let Some(list) = value["hours"].as_array() {
                        for (index, item) in list.iter().take(24).enumerate() {
                            hours[index] = item.as_u64().unwrap_or(0);
                        }
                    }
                    if let Some(map) = value["apps"].as_object() {
                        for (key, item) in map {
                            apps.insert(key.clone(), item.as_u64().unwrap_or(0));
                        }
                    }
                }
            }
        }
        Self {
            day,
            total,
            hours,
            apps,
            path,
        }
    }

    fn roll(&mut self) {
        let day = today();
        if day != self.day {
            self.day = day;
            self.total = 0;
            self.hours = vec![0; 24];
            self.apps.clear();
        }
    }

    fn add(&mut self, name: &str, seconds: u64) {
        self.roll();
        self.total += seconds;
        let hour = chrono::Local::now().hour() as usize;
        if hour < 24 {
            self.hours[hour] += seconds;
        }
        *self.apps.entry(name.to_string()).or_insert(0) += seconds;
    }

    fn save(&self) {
        let value = serde_json::json!({
            "day": self.day,
            "total": self.total,
            "hours": self.hours,
            "apps": self.apps,
        });
        if let Err(error) = config::atomic_write(&self.path, value.to_string().as_bytes()) {
            if let Some(dir) = self.path.parent() {
                log_line(dir, &format!("Screen time save failed: {error}"));
            }
        }
    }
}

fn idle_too_long() -> bool {
    use windows::Win32::System::SystemInformation::GetTickCount;
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};
    unsafe {
        let mut info = LASTINPUTINFO {
            cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32,
            dwTime: 0,
        };
        if !GetLastInputInfo(&mut info).as_bool() {
            return false;
        }
        GetTickCount().wrapping_sub(info.dwTime) > 5 * 60 * 1000
    }
}

fn hwnd_of(window: &WebviewWindow) -> Option<windows::Win32::Foundation::HWND> {
    let raw = window.hwnd().ok()?;
    Some(windows::Win32::Foundation::HWND(raw.0))
}

fn monitor_interface(name: &str) -> Option<String> {
    use windows::core::PCWSTR;
    use windows::Win32::Graphics::Gdi::{
        EnumDisplayDevicesW, DISPLAY_DEVICEW, DISPLAY_DEVICE_ACTIVE,
    };
    use windows::Win32::UI::WindowsAndMessaging::EDD_GET_DEVICE_INTERFACE_NAME;

    let adapter: Vec<u16> = name.encode_utf16().chain(std::iter::once(0)).collect();
    for index in 0.. {
        let mut device = DISPLAY_DEVICEW {
            cb: std::mem::size_of::<DISPLAY_DEVICEW>() as u32,
            ..Default::default()
        };
        if !unsafe {
            EnumDisplayDevicesW(
                PCWSTR(adapter.as_ptr()),
                index,
                &mut device,
                EDD_GET_DEVICE_INTERFACE_NAME,
            )
        }
        .as_bool()
        {
            break;
        }
        if device.StateFlags.contains(DISPLAY_DEVICE_ACTIVE) && device.DeviceID[0] != 0 {
            let length = device
                .DeviceID
                .iter()
                .position(|part| *part == 0)
                .unwrap_or(device.DeviceID.len());
            return Some(String::from_utf16_lossy(&device.DeviceID[..length]));
        }
    }
    None
}

fn monitor_label(monitor: &tauri::Monitor) -> String {
    use std::hash::{Hash, Hasher};
    let mut hash = std::collections::hash_map::DefaultHasher::new();
    if let Some(name) = monitor.name() {
        match monitor_interface(name) {
            Some(identity) => identity.hash(&mut hash),
            None => name.hash(&mut hash),
        }
    } else {
        let position = monitor.position();
        (position.x, position.y).hash(&mut hash);
    }
    format!("dock-{:016x}", hash.finish())
}

fn selected_monitor(window: &WebviewWindow, display_mode: &str) -> Option<tauri::Monitor> {
    if window.label().starts_with("dock-") {
        return window
            .available_monitors()
            .ok()?
            .into_iter()
            .find(|monitor| monitor_label(monitor) == window.label());
    }
    let primary = window.primary_monitor().ok().flatten();
    if display_mode != "follow" && primary.is_some() {
        return primary;
    }
    let monitors = window.available_monitors().ok()?;
    let (x, y) = shell::cursor_pos();
    let chosen = (display_mode == "follow")
        .then(|| {
            monitors.iter().find(|monitor| {
                let pos = monitor.position();
                let size = monitor.size();
                x >= pos.x
                    && y >= pos.y
                    && x < pos.x + size.width as i32
                    && y < pos.y + size.height as i32
            })
        })
        .flatten()
        .cloned();
    chosen.or(primary).or_else(|| monitors.into_iter().next())
}

fn apply_visuals(core: &Core, window: &WebviewWindow) {
    let Some(hwnd) = hwnd_of(window) else { return };
    let cfg = core.store.snapshot_config();
    let glass = matches!(
        cfg.style.as_str(),
        "liquid-glass" | "glass" | "ios" | "midnight"
    );
    let dark = !matches!(cfg.style.as_str(), "ios" | "white");
    shell::set_acrylic(hwnd, cfg.native_blur && glass, dark);
}

fn dock_windows(app: &AppHandle) -> Vec<WebviewWindow> {
    app.webview_windows()
        .into_iter()
        .filter(|(label, _)| label == "main" || label.starts_with("dock-"))
        .map(|(_, win)| win)
        .collect()
}

fn compute_monitor_sig(window: &WebviewWindow) -> String {
    let Ok(monitors) = window.available_monitors() else {
        return String::new();
    };
    let primary = window.primary_monitor().ok().flatten();
    let mut signatures: Vec<_> = monitors
        .iter()
        .map(|monitor| {
            let pos = monitor.position();
            let size = monitor.size();
            let work = monitor.work_area();
            format!(
                "{}:{},{}:{}x{}@{}:{:?}",
                monitor_label(monitor),
                pos.x,
                pos.y,
                size.width,
                size.height,
                (monitor.scale_factor() * 100.0).round() as i32,
                work
            )
        })
        .collect();
    signatures.sort();
    signatures.push(primary.as_ref().map(monitor_label).unwrap_or_default());
    signatures.join("|")
}

fn secondary_labels(
    all_displays: bool,
    main: &str,
    displays: impl IntoIterator<Item = (String, (i32, i32))>,
) -> HashSet<String> {
    if !all_displays {
        return HashSet::new();
    }
    let mut displays: Vec<_> = displays.into_iter().collect();
    displays.sort_unstable();
    let mut occupied = HashSet::new();
    if let Some((_, origin)) = displays.iter().find(|(label, _)| label == main) {
        occupied.insert(*origin);
    }
    displays
        .into_iter()
        .filter(|(label, origin)| label != main && occupied.insert(*origin))
        .map(|(label, _)| label)
        .collect()
}

fn sync_monitors(app: &AppHandle, core: &Arc<Core>) {
    let cfg = core.store.snapshot_config();
    let Some(main_win) = app.get_webview_window("main") else {
        return;
    };
    let Ok(monitors) = main_win.available_monitors() else {
        return;
    };
    if monitors.is_empty() {
        return;
    }
    let primary = main_win
        .primary_monitor()
        .ok()
        .flatten()
        .or_else(|| monitors.first().cloned());
    let primary_label = primary.as_ref().map(monitor_label).unwrap_or_default();
    let desired = secondary_labels(
        cfg.first_launch_complete && cfg.display_mode == "all",
        &primary_label,
        monitors.iter().map(|monitor| {
            let position = monitor.position();
            (monitor_label(monitor), (position.x, position.y))
        }),
    );
    *core
        .desired_docks
        .lock()
        .unwrap_or_else(|error| error.into_inner()) = desired.clone();
    let sig = compute_monitor_sig(&main_win);
    *core
        .monitor_sig
        .lock()
        .unwrap_or_else(|error| error.into_inner()) = sig;

    for (label, window) in app.webview_windows() {
        if label.starts_with("dock-") && !desired.contains(&label) {
            clear_preview_for(core, &label);
            let _ = window.hide();
            let _ = window.close();
            core.placements
                .lock()
                .unwrap_or_else(|error| error.into_inner())
                .remove(&label);
        }
    }

    for label in desired {
        if app.get_webview_window(&label).is_none() {
            match tauri::WebviewWindowBuilder::new(
                app,
                &label,
                tauri::WebviewUrl::App("index.html".into()),
            )
            .title("Windocker")
            .transparent(true)
            .decorations(false)
            .shadow(false)
            .always_on_top(true)
            .skip_taskbar(true)
            .resizable(false)
            .visible(false)
            .focused(false)
            .inner_size(860.0, 96.0)
            .build()
            {
                Ok(window) => {
                    let _ = window.set_background_color(Some(tauri::window::Color(0, 0, 0, 0)));
                }
                Err(error) => {
                    log_error(core, "could not create secondary dock", &error.to_string())
                }
            }
        }
    }
}

fn monitor_metrics(placement: &Placement) -> serde_json::Value {
    serde_json::json!({
        "screenCssWidth": placement.screen_w,
        "screenCssHeight": placement.screen_h,
        "monitorScale": placement.scale,
    })
}

fn dock_rect(
    work: (i32, i32, i32, i32),
    css_size: (f64, f64),
    scale: f64,
    edge_distance: u32,
    top_edge: bool,
) -> (i32, i32, i32, i32) {
    let (left, top, usable_w, usable_h) = work;
    let width = ((css_size.0 * scale).round() as i32).clamp(1, usable_w);
    let height = ((css_size.1 * scale).round() as i32).clamp(1, usable_h);
    let edge = ((edge_distance as f64 * scale) as i32).min(usable_h - height);
    let x = left + (usable_w - width) / 2;
    let y = if top_edge {
        top + edge
    } else {
        top + usable_h - height - edge
    };
    (x, y, width, height)
}

fn place(core: &Core, window: &WebviewWindow) {
    let cfg = core.store.snapshot_config();
    let Some(monitor) = selected_monitor(window, &cfg.display_mode) else {
        return;
    };
    let pos = monitor.position();
    let size = monitor.size();
    let work = monitor.work_area();
    let (mx, my, mw, mh) = (pos.x, pos.y, size.width as i32, size.height as i32);
    if mw == 0 || mh == 0 {
        return;
    }
    let scale = monitor.scale_factor();
    let native_monitor = shell::monitor_handle_at(mx + mw / 2, my + mh / 2);
    let mut placements = core
        .placements
        .lock()
        .unwrap_or_else(|error| error.into_inner());
    let placement = placements.entry(window.label().to_owned()).or_default();
    if placement.monitor != native_monitor {
        placement.collapsed = false;
        placement.fullscreen = false;
    }
    placement.monitor = native_monitor;
    placement.scale = scale;
    let dock_active = cfg.first_launch_complete
        && core.running.load(Ordering::Acquire)
        && !core.paused.load(Ordering::Acquire);
    let should_show = dock_active && placement.display_ready && !placement.fullscreen;
    let system_taskbar_untouched =
        !dock_active || !placement.render_ready || cfg.taskbar_mode == "untouched";
    let (left, top, usable_w, usable_h) = if system_taskbar_untouched {
        (
            work.position.x,
            work.position.y,
            work.size.width as i32,
            work.size.height as i32,
        )
    } else {
        (mx, my, mw, mh)
    };
    if usable_w <= 0 || usable_h <= 0 {
        return;
    }
    placement.screen_w = usable_w as f64 / scale;
    placement.screen_h = usable_h as f64 / scale;
    let top_edge = cfg.edge == "top";
    let (x, y, width, height) = dock_rect(
        (left, top, usable_w, usable_h),
        (placement.css_w, placement.css_h),
        scale,
        cfg.edge_distance,
        top_edge,
    );
    let bounds = (x, y, x + width, y + height);
    let working_bottom = top + usable_h;
    placement.bounds = (left, top, left + usable_w, working_bottom);
    // Auto-hide collapse is a frontend slide (the pill translates out of
    // the fixed window), never a native teleport: the window geometry is
    // identical collapsed or revealed, so hide/show cannot flash, jump or
    // recentre the dock. (Muelle does the same with a spring `slide`.)
    let regions = if cfg.native_blur {
        placement
            .regions
            .iter()
            .map(|rect| {
                let px = |value: f64| (value * scale).round() as i32;
                let x = px(rect.x);
                let y = px(rect.y);
                (
                    x,
                    y,
                    px(rect.x + rect.w) - x,
                    px(rect.y + rect.h) - y,
                    px(rect.r),
                )
            })
            .collect()
    } else {
        Vec::new()
    };
    let change_regions = placement.applied_regions.as_deref() != Some(&regions);
    if !should_show {
        placement.applied_regions = None;
    } else if change_regions {
        placement.applied_regions = Some(regions.clone());
    }
    let changed_metrics = (placement.scale, placement.screen_w, placement.screen_h);
    let metrics = monitor_metrics(placement);
    let send_metrics = placement.last_metrics != Some(changed_metrics);
    placement.last_metrics = Some(changed_metrics);
    placement.last_window_bounds = bounds;
    let physical_bounds = (x, y, width, height);
    let move_window = placement.applied_bounds != Some(physical_bounds);
    placement.applied_bounds = should_show.then_some(physical_bounds);
    drop(placements);

    if send_metrics {
        let _ = core_event(window, "monitor", metrics);
    }
    if !should_show {
        clear_preview_for(core, window.label());
        let _ = window.hide();
        return;
    }
    let hwnd = hwnd_of(window);
    if !window.is_visible().unwrap_or(false) {
        let _ = window.show();
    }
    if let Some(hwnd) = hwnd {
        if move_window {
            shell::place_window(hwnd, x, y, width, height);
        }
        if change_regions {
            shell::set_round_regions(hwnd, &regions);
        }
    } else {
        let _ = window.set_size(tauri::PhysicalSize::new(width as u32, height as u32));
        let _ = window.set_position(tauri::PhysicalPosition::new(x, y));
    }
}

fn core_event<S: serde::Serialize + Clone>(
    window: &WebviewWindow,
    name: &str,
    data: S,
) -> tauri::Result<()> {
    window.emit_to(
        tauri::EventTarget::webview_window(window.label()),
        name,
        data,
    )
}

fn log_error(core: &Core, context: &str, message: &str) {
    if let Some(dir) = core.store.path.parent() {
        log_line(dir, &format!("{context}: {message}"));
    }
}

fn publish(app: &AppHandle, cfg: &Config) {
    if let Err(error) = app.emit("config", cfg) {
        eprintln!("Could not publish committed settings: {error}");
    }
}

fn update_config(
    app: &AppHandle,
    core: &Core,
    edit: impl FnOnce(&mut Config),
) -> Result<Config, String> {
    let cfg = core.store.with_mut(edit)?;
    publish(app, &cfg);
    Ok(cfg)
}

fn apply_taskbar(core: &Core) {
    let cfg = core.store.snapshot_config();
    let main_rendered = core
        .placements
        .lock()
        .unwrap_or_else(|error| error.into_inner())
        .get("main")
        .is_some_and(|placement| placement.render_ready);
    if cfg.first_launch_complete
        && main_rendered
        && core.running.load(Ordering::Acquire)
        && !core.paused.load(Ordering::Acquire)
    {
        shell::apply_taskbar(TaskbarMode::parse(&cfg.taskbar_mode));
    } else {
        shell::restore_taskbar();
    }
}

/// Installs (once) a panic hook that restores the Windows taskbar before
/// the previously installed hook runs. Release builds set
/// `panic = "abort"` (Cargo.toml): the hook still executes before the
/// process aborts, so this is the last chance to undo a taskbar
/// hide/autohide if any thread panics. Without it an abort strands
/// Explorer with the tray hidden (recovery would need a relaunch
/// adopting taskbar-backup.json). The AtomicBool guard keeps re-entry
/// from chaining hooks onto themselves.
fn install_taskbar_restore_panic_hook() {
    static INSTALLED: AtomicBool = AtomicBool::new(false);
    if INSTALLED.swap(true, Ordering::AcqRel) {
        return;
    }
    let previous = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        shell::restore_taskbar_best_effort();
        previous(info);
    }));
}

pub fn run() {
    let application = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            if !args.iter().any(|arg| arg == "--autostart") {
                lifecycle::restore_or_reveal(app);
            }
        }))
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--autostart"]),
        ))
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let dir = app.path().app_config_dir()?;
            shell::init_taskbar_backup(dir.clone());
            install_taskbar_restore_panic_hook();
            let store = Store::open(dir.clone()).map_err(std::io::Error::other)?;
            if !store.path.exists() {
                let guess = services::default_city_for_timezone();
                if !guess.is_empty() {
                    store
                        .with_mut(|cfg| cfg.weather_query = guess)
                        .map_err(std::io::Error::other)?;
                }
            }
            let screen = ScreenDay::load(&dir);
            let cached_apps = apps::load_cached_catalog(&dir);
            log_line(&dir, "Windocker started");
            let core = Arc::new(Core {
                store,
                catalog: Mutex::new(cached_apps),
                previews: Mutex::new(HashMap::new()),
                screen: Mutex::new(screen),
                remote: Mutex::new(Remote {
                    weather: None,
                    weather_at: None,
                    weather_query: String::new(),
                    github: None,
                    github_at: None,
                    github_token: String::new(),
                    currency: None,
                    currency_at: None,
                    currency_key: String::new(),
                    ai_usage: Vec::new(),
                    ai_at: None,
                    events: Vec::new(),
                    events_at: None,
                    ical_url: String::new(),
                    wallpaper_path: String::new(),
                    wallpaper_thumb: None,
                    paused_events: HashMap::new(),
                    ical_error: None,
                    deepseek_key: String::new(),
                }),
                placements: Mutex::new(HashMap::from([("main".to_string(), Placement::default())])),
                island: Mutex::new(IslandState::default()),
                monitor_sig: Mutex::new(String::new()),
                desired_docks: Mutex::new(HashSet::new()),
                monitor_sync_needed: AtomicBool::new(true),
                running: AtomicBool::new(true),
                paused: AtomicBool::new(false),
                panels: Mutex::new(()),
                shortcut: Mutex::new(None),
                last_foreground: Mutex::new(None),
                startup_registration: Mutex::new(()),
            });
            app.manage(core.clone());
            *core
                .shortcut
                .lock()
                .unwrap_or_else(|error| error.into_inner()) = hotkey::Hotkey::start(app.handle());
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_background_color(Some(tauri::window::Color(0, 0, 0, 0)));
                apply_visuals(&core, &window);
                place(&core, &window);
            }
            // No Dynamic Island window here: it is created lazily by
            // place_island the first time the island is enabled, so
            // installs that never enable it pay no extra WebView.
            let fallback_icon = [10u8, 132, 255, 255].repeat(16 * 16);
            let tray_icon = app
                .default_window_icon()
                .cloned()
                .unwrap_or_else(|| tauri::image::Image::new(&fallback_icon, 16, 16));
            let show =
                tauri::menu::MenuItem::with_id(app, "show", "Show dock", true, None::<&str>)?;
            let pause =
                tauri::menu::MenuItem::with_id(app, "pause", "Pause dock", true, None::<&str>)?;
            let spotlight =
                tauri::menu::MenuItem::with_id(app, "spotlight", "Spotlight", true, None::<&str>)?;
            let settings =
                tauri::menu::MenuItem::with_id(app, "settings", "Settings", true, None::<&str>)?;
            let separator = tauri::menu::PredefinedMenuItem::separator(app)?;
            let quit =
                tauri::menu::MenuItem::with_id(app, "quit", "Quit Windocker", true, None::<&str>)?;
            let menu = tauri::menu::Menu::with_items(
                app,
                &[&show, &pause, &spotlight, &settings, &separator, &quit],
            )?;
            let _ = tauri::tray::TrayIconBuilder::with_id("windocker")
                .icon(tray_icon)
                .tooltip("Windocker")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_tray_icon_event(|tray, event| {
                    if let tauri::tray::TrayIconEvent::Click {
                        button: tauri::tray::MouseButton::Left,
                        button_state: tauri::tray::MouseButtonState::Up,
                        ..
                    } = event
                    {
                        lifecycle::restore_or_reveal(tray.app_handle());
                    }
                })
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => lifecycle::restore_or_reveal(app),
                    "pause" => {
                        if let Some(core) = app.try_state::<Arc<Core>>() {
                            lifecycle::change_pause(app, &core, true);
                        }
                    }
                    "spotlight" => {
                        lifecycle::open_background(app, |app| {
                            lifecycle::open_spotlight(app, false)
                        });
                    }
                    "settings" => {
                        lifecycle::open_background(app, lifecycle::open_control);
                    }
                    "quit" => lifecycle::request_quit(app),
                    _ => {}
                })
                .build(app)?;
            if core.store.snapshot_config().launch_at_startup {
                if let Err(error) = app.autolaunch().enable() {
                    log_error(&core, "startup registration", &error.to_string());
                }
            }
            let scan_handle = app.handle().clone();
            let scan_core = core.clone();
            let scan_dir = dir.clone();

            std::thread::spawn(move || {
                let found = apps::scan_apps();
                apps::save_cached_catalog(&scan_dir, &found);
                let existing = scan_core.store.snapshot_config();
                let mut recovered = Vec::new();
                let ids = existing
                    .pins
                    .iter()
                    .filter_map(|pin| match pin {
                        model::Pin::App { id } => Some(id),
                        _ => None,
                    })
                    .chain(
                        existing
                            .groups
                            .iter()
                            .flat_map(|group| group.app_ids.iter()),
                    );
                for id in ids {
                    if !found
                        .iter()
                        .chain(existing.user_apps.iter())
                        .any(|app| &app.id == id)
                        && std::path::Path::new(id).is_absolute()
                    {
                        if let Ok(entry) = apps::entry_from_dropped(id) {
                            recovered.push(entry);
                        }
                    }
                }
                if !existing.pins_initialized || !recovered.is_empty() {
                    match update_config(&scan_handle, &scan_core, |cfg| {
                        if !cfg.pins_initialized {
                            if cfg.pins.is_empty() {
                                cfg.pins = apps::suggest_pins(&found)
                                    .into_iter()
                                    .map(|id| model::Pin::App { id })
                                    .collect();
                            }
                            cfg.pins_initialized = true;
                        }
                        for entry in recovered {
                            if !cfg.user_apps.iter().any(|app| app.id == entry.id) {
                                cfg.user_apps.push(entry);
                            }
                        }
                    }) {
                        Ok(_) => {}
                        Err(error) => log_error(&scan_core, "app catalog migration", &error),
                    }
                }
                *scan_core
                    .catalog
                    .lock()
                    .unwrap_or_else(|error| error.into_inner()) = found;
                let _ = scan_handle.emit("catalog", catalog_payload(&scan_core));
            });

            let poll_handle = app.handle().clone();
            let poll_core = core.clone();
            std::thread::spawn(move || poll(poll_handle, poll_core));
            start_native_snapshots(app.handle().clone(), core.clone());
            start_remote_workers(&core);
            if !core.store.snapshot_config().first_launch_complete {
                lifecycle::open_background(app.handle(), lifecycle::open_control);
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::DragDrop(tauri::DragDropEvent::Drop { paths, .. }) = event {
                if window.label() == "main" || window.label().starts_with("dock-") {
                    let app = window.app_handle().clone();
                    if let Some(state) = app.try_state::<Arc<Core>>() {
                        let core = state.inner().clone();
                        let paths = paths.clone();
                        let label = window.label().to_owned();
                        tauri::async_runtime::spawn_blocking(move || {
                            for path in paths {
                                if let Err(error) = pin_native_path(&app, &core, &path) {
                                    if let Some(window) = app.get_webview_window(&label) {
                                        let _ = core_event(&window, "dock-error", error);
                                    }
                                }
                            }
                        });
                    }
                }
            }

            let app = window.app_handle();
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                let incomplete_setup = window.label() == lifecycle::CONTROL
                    && app
                        .try_state::<Arc<Core>>()
                        .is_some_and(|core| !core.store.snapshot_config().first_launch_complete);
                if window.label() == "main" || incomplete_setup {
                    api.prevent_close();
                    lifecycle::request_quit(app);
                }
            }
            if matches!(event, tauri::WindowEvent::Focused(false))
                && window.label() == lifecycle::SPOTLIGHT
            {
                let _ = window.hide();
            }
        })
        .invoke_handler(tauri::generate_handler![
            bootstrap,
            open_settings,
            lifecycle::auxiliary_ready,
            lifecycle::close_auxiliary,
            lifecycle::set_dock_paused,
            lifecycle::show_spotlight,
            lifecycle::show_windows_bridge,
            windows_notifications::read_windows_notifications,
            windows_notifications::request_windows_notification_access,
            windows_tray::read_windows_tray,
            windows_tray::open_windows_tray_item,
            patch_config,
            timer_action,
            fit_window,
            set_panel_activity,
            add_widget,
            remove_widget,
            reorder_widgets,
            set_widget_settings,
            pin_app,
            pin_exe,
            pin_folder,
            unpin_app,
            move_pin,
            list_folder,
            quick_preview,
            open_file,
            reveal_in_explorer,
            group_apps,
            ungroup_apps,
            rename_group,
            launch_app,
            activate_window,
            minimize_window,
            close_window,
            end_task,
            set_volume,
            toggle_mute,
            toggle_mic,
            media,
            set_brightness,
            toggle_radio,
            list_wifi_networks,
            connect_wifi,
            list_bluetooth_devices,
            open_quick_settings,
            toggle_theme,
            toggle_toasts,
            empty_recycle,
            search,
            screenshot,
            open_screenshots,
            show_desktop,
            lock_screen,
            open_task_manager,
            open_keyboard,
            open_start,
            list_wallpapers,
            set_wallpaper,
            add_todo,
            toggle_todo,
            delete_todo,
            save_note,
            delete_note,
            add_event,
            delete_event,
            quit,
            preview_window,
            clear_preview,
            fit_island,
            open_island_target
        ])
        .build(tauri::generate_context!());
    let app = match application {
        Ok(app) => app,
        Err(error) => {
            shell::restore_taskbar();
            let message: Vec<u16> = format!("Windocker could not start. {error}")
                .encode_utf16()
                .chain(std::iter::once(0))
                .collect();
            unsafe {
                use windows::Win32::UI::WindowsAndMessaging::{MessageBoxW, MB_ICONERROR, MB_OK};
                MessageBoxW(
                    None,
                    windows::core::PCWSTR(message.as_ptr()),
                    windows::core::w!("Windocker"),
                    MB_OK | MB_ICONERROR,
                );
            }
            return;
        }
    };
    app.run(|app, event| {
        if let tauri::RunEvent::Exit = event {
            shell::restore_taskbar();
            if let Some(core) = app.try_state::<Arc<Core>>() {
                core.running.store(false, Ordering::SeqCst);
                core.shortcut
                    .lock()
                    .unwrap_or_else(|error| error.into_inner())
                    .take();
                core.screen
                    .lock()
                    .unwrap_or_else(|error| error.into_inner())
                    .save();
            }
        }
    });
}

fn catalog_payload(core: &Core) -> Vec<AppEntry> {
    let mut catalog = core.store.snapshot_config().user_apps.clone();
    let by_id: HashSet<_> = catalog.iter().map(|entry| entry.id.clone()).collect();
    let found = core
        .catalog
        .lock()
        .unwrap_or_else(|error| error.into_inner());
    catalog.extend(
        found
            .iter()
            .filter(|entry| !by_id.contains(&entry.id))
            .cloned(),
    );
    catalog
}

fn kinds(cfg: &Config) -> Vec<String> {
    cfg.widgets.iter().map(|w| w.kind.clone()).collect()
}

fn has(kinds: &[String], kind: &str) -> bool {
    kinds.iter().any(|item| item == kind)
}

#[derive(serde::Deserialize)]
#[serde(
    tag = "kind",
    rename_all = "kebab-case",
    rename_all_fields = "camelCase"
)]
enum TimerAction {
    TimerStart { minutes: u32 },
    TimerPause { deadline_ms: i64 },
    TimerResume,
    TimerReset,
    StopwatchStart,
    StopwatchPause { started_ms: i64 },
    StopwatchReset,
    FocusStart,
    FocusPause { deadline_ms: i64 },
    FocusSkip { phase: String, round: u32 },
    FocusReset,
}

fn next_focus_phase(cfg: &mut Config) {
    if cfg.pomo_phase == "break" {
        cfg.pomo_round = cfg.pomo_round % cfg.pomo_total_rounds.max(1) + 1;
        cfg.pomo_phase = "focus".into();
    } else {
        cfg.pomo_phase = "break".into();
    }
    cfg.pomo_running = false;
    cfg.pomo_deadline_ms = None;
    cfg.pomo_paused_ms = None;
}

fn apply_timer_action(cfg: &mut Config, action: TimerAction, now: i64) -> Result<(), String> {
    match action {
        TimerAction::TimerStart { minutes } => {
            if !(1..=1440).contains(&minutes) {
                return Err("Choose a timer between 1 minute and 24 hours.".into());
            }
            cfg.timer_deadline_ms = Some(now + i64::from(minutes) * 60_000);
            cfg.timer_paused_ms = None;
        }
        TimerAction::TimerPause { deadline_ms }
            if cfg.timer_deadline_ms == Some(deadline_ms) && deadline_ms > now =>
        {
            cfg.timer_paused_ms = Some(deadline_ms - now);
            cfg.timer_deadline_ms = None;
        }
        TimerAction::TimerResume if cfg.timer_deadline_ms.is_none() => {
            let remaining = cfg
                .timer_paused_ms
                .take()
                .filter(|ms| *ms > 0)
                .unwrap_or(60_000);
            cfg.timer_deadline_ms = Some(now.saturating_add(remaining));
        }
        TimerAction::TimerReset => {
            cfg.timer_deadline_ms = None;
            cfg.timer_paused_ms = None;
        }
        TimerAction::StopwatchStart if cfg.stopwatch_started_ms.is_none() => {
            cfg.stopwatch_started_ms = Some(now);
        }
        TimerAction::StopwatchPause { started_ms }
            if cfg.stopwatch_started_ms == Some(started_ms) =>
        {
            cfg.stopwatch_started_ms = None;
            cfg.stopwatch_accum_ms = cfg
                .stopwatch_accum_ms
                .saturating_add(now.saturating_sub(started_ms).max(0));
        }
        TimerAction::StopwatchReset => {
            cfg.stopwatch_started_ms = None;
            cfg.stopwatch_accum_ms = 0;
        }
        TimerAction::FocusStart if !cfg.pomo_running => {
            let minutes = if cfg.pomo_phase == "break" {
                cfg.pomo_break_min
            } else {
                cfg.pomo_focus_min
            };
            let remaining = cfg
                .pomo_paused_ms
                .take()
                .filter(|ms| *ms > 0)
                .unwrap_or(i64::from(minutes) * 60_000);
            cfg.pomo_deadline_ms = Some(now.saturating_add(remaining));
            cfg.pomo_running = true;
        }
        TimerAction::FocusPause { deadline_ms }
            if cfg.pomo_running
                && cfg.pomo_deadline_ms == Some(deadline_ms)
                && deadline_ms > now =>
        {
            cfg.pomo_running = false;
            cfg.pomo_deadline_ms = None;
            cfg.pomo_paused_ms = Some(deadline_ms - now);
        }
        TimerAction::FocusSkip { phase, round }
            if cfg.pomo_phase == phase && cfg.pomo_round == round =>
        {
            next_focus_phase(cfg);
        }
        TimerAction::FocusReset => {
            cfg.pomo_phase = "focus".into();
            cfg.pomo_round = 1;
            cfg.pomo_running = false;
            cfg.pomo_deadline_ms = None;
            cfg.pomo_paused_ms = None;
        }
        _ => {}
    }
    Ok(())
}

#[tauri::command]
fn timer_action(
    app: AppHandle,
    core: State<Arc<Core>>,
    action: TimerAction,
) -> Result<Config, String> {
    let cfg = core
        .store
        .try_with_mut(|cfg| apply_timer_action(cfg, action, now_ms()))?;
    publish(&app, &cfg);
    Ok(cfg)
}

fn advance_timers(cfg: &mut Config, now: i64) -> (bool, bool) {
    let quick_expired =
        cfg.timer_paused_ms.is_none() && cfg.timer_deadline_ms.is_some_and(|at| at <= now);
    if quick_expired {
        cfg.timer_deadline_ms = None;
    }
    let focus_expired = cfg.pomo_running && cfg.pomo_deadline_ms.is_some_and(|at| at <= now);
    if focus_expired {
        next_focus_phase(cfg);
    }
    (quick_expired, focus_expired)
}

fn process_timers(app: &AppHandle, core: &Core, cfg: &Config) {
    let now = now_ms();
    let quick_due =
        cfg.timer_paused_ms.is_none() && cfg.timer_deadline_ms.is_some_and(|at| at <= now);
    let focus_due = cfg.pomo_running && cfg.pomo_deadline_ms.is_some_and(|at| at <= now);
    if !quick_due && !focus_due {
        return;
    }
    let mut message = None;
    match core.store.try_with_mut(|updated| {
        let was_break = updated.pomo_phase == "break";
        message = match advance_timers(updated, now) {
            (true, true) => Some("Timer and Focus interval finished."),
            (true, false) => Some("Timer finished."),
            (false, true) if was_break => Some("Break finished."),
            (false, true) => Some("Focus interval finished."),
            (false, false) => None,
        };
        Ok(())
    }) {
        Ok(updated) => {
            if let Some(message) = message {
                publish(app, &updated);
                shell::beep();
                let _ = app.emit("timer-completed", message);
            }
        }
        Err(error) => log_error(core, "could not save completed timers", &error),
    }
}

fn record_screen_interval(
    screen: &mut ScreenDay,
    remainder: &mut HashMap<String, Duration>,
    last_foreground: Option<&str>,
    elapsed: Duration,
) {
    if screen.day != today() {
        screen.roll();
        remainder.clear();
        return;
    }
    if let Some(name) = last_foreground.filter(|_| elapsed < Duration::from_secs(4)) {
        let partial = remainder.entry(name.to_owned()).or_default();
        *partial += elapsed;
        let seconds = partial.as_secs();
        if seconds > 0 {
            screen.add(name, seconds);
            *partial -= Duration::from_secs(seconds);
        }
    }
}

fn poll(app: AppHandle, core: Arc<Core>) {
    let mut tick: u32 = 0;
    let mut last_sample = Instant::now();
    let mut last_save = Instant::now();
    let mut screen_remainder = HashMap::new();
    let mut prior_foreground = None;
    while core.running.load(Ordering::Acquire) {
        tick = tick.wrapping_add(1);
        let cfg = core.store.snapshot_config();
        if !cfg.first_launch_complete {
            last_sample = Instant::now();
            std::thread::sleep(Duration::from_millis(200));
            continue;
        }
        let fs_monitor = shell::foreground_fullscreen_monitor();
        let foreground = shell::foreground_hwnd();
        if let Some(pid) =
            apps::window_process_id(foreground).filter(|pid| *pid != std::process::id())
        {
            *core
                .last_foreground
                .lock()
                .unwrap_or_else(|error| error.into_inner()) = Some((foreground, pid));
        }
        let cursor = shell::cursor_pos();
        let windows = dock_windows(&app);
        let mut need_place = cfg.display_mode == "follow";
        let mut collapse_changes: Vec<(String, bool)> = Vec::new();
        let mut any_collapsed = false;
        {
            let mut placements = core
                .placements
                .lock()
                .unwrap_or_else(|error| error.into_inner());
            for window in &windows {
                let Some(placement) = placements.get_mut(window.label()) else {
                    continue;
                };
                let fullscreen = fs_monitor.is_some_and(|active| active == placement.monitor);
                let (left, top, right, bottom) = placement.bounds;
                let (x, y) = cursor;
                let (dock_left, dock_top, dock_right, dock_bottom) = placement.last_window_bounds;
                let over_dock = !placement.collapsed
                    && x >= dock_left - 8
                    && x <= dock_right + 8
                    && y >= dock_top - 8
                    && y <= dock_bottom + 8;
                let edge_hit = x >= left
                    && x < right
                    && y >= top
                    && y < bottom
                    && if cfg.edge == "top" {
                        y < top + 18
                    } else {
                        y >= bottom - 18
                    };
                // Hide intent (Muelle-style): leaving the dock only *arms*
                // the collapse; it commits after 350 ms of continuous
                // absence, so sweeping past the dock or resting near its
                // edge never makes it pop in/out. Reveal on edge contact
                // is immediate. Already-collapsed stays collapsed.
                let want_collapse = cfg.auto_hide
                    && cfg.first_launch_complete
                    && !placement.panel_open
                    && placement
                        .reveal_until
                        .is_none_or(|until| Instant::now() >= until)
                    && !fullscreen
                    && !over_dock
                    && !edge_hit;
                let previous_collapsed = placement.collapsed;
                let collapsed = if !want_collapse {
                    placement.leave_since = None;
                    false
                } else if placement.collapsed {
                    true
                } else {
                    match placement.leave_since {
                        None => {
                            placement.leave_since = Some(Instant::now());
                            false
                        }
                        Some(since) if since.elapsed() >= Duration::from_millis(350) => true,
                        Some(_) => false,
                    }
                };
                need_place |=
                    fullscreen != placement.fullscreen || collapsed != placement.collapsed;
                placement.fullscreen = fullscreen;
                placement.collapsed = collapsed;
                any_collapsed |= collapsed;
                if collapsed != previous_collapsed {
                    collapse_changes.push((window.label().to_owned(), collapsed));
                }
            }
        }
        // Tell each frontend immediately so it can slide (reveal must not
        // wait for the next 1 s snapshot).
        if !collapse_changes.is_empty() {
            let worker_app = app.clone();
            let _ = app.run_on_main_thread(move || {
                for (label, collapsed) in collapse_changes {
                    if let Some(window) = worker_app.get_webview_window(&label) {
                        let _ = core_event(&window, "dock-collapsed", collapsed);
                    }
                }
            });
        }

        let monitor_sync_needed = core.monitor_sync_needed.swap(false, Ordering::AcqRel);
        if monitor_sync_needed || tick.is_multiple_of(6) {
            let actual_docks: HashSet<_> = windows
                .iter()
                .filter(|window| window.label() != "main")
                .map(|window| window.label().to_owned())
                .collect();
            let pending_reconciliation = actual_docks
                != *core
                    .desired_docks
                    .lock()
                    .unwrap_or_else(|error| error.into_inner());
            let changed = app.get_webview_window("main").is_some_and(|main| {
                let current = compute_monitor_sig(&main);
                !current.is_empty()
                    && current
                        != *core
                            .monitor_sig
                            .lock()
                            .unwrap_or_else(|error| error.into_inner())
            });
            if (monitor_sync_needed || changed || pending_reconciliation)
                && core.running.load(Ordering::Acquire)
            {
                // Reconcile on the polling thread so creation cannot block the WebView2 event loop.
                sync_monitors(&app, &core);
                let handle = app.clone();
                let state = core.clone();
                let _ = app.run_on_main_thread(move || {
                    if !state.running.load(Ordering::Acquire) {
                        return;
                    }
                    for window in dock_windows(&handle) {
                        apply_visuals(&state, &window);
                        place(&state, &window);
                    }
                    place_island(&handle, &state);
                });
            }
        }
        if need_place {
            let app = app.clone();
            let worker_app = app.clone();
            let core = core.clone();
            let _ = app.run_on_main_thread(move || {
                if !core.running.load(Ordering::Acquire) {
                    return;
                }
                for window in dock_windows(&worker_app) {
                    place(&core, &window);
                }
                place_island(&worker_app, &core);
            });
        }
        if tick.is_multiple_of(5) {
            process_timers(&app, &core, &cfg);
            let elapsed = last_sample.elapsed();
            last_sample = Instant::now();
            let foreground = (!idle_too_long()).then(apps::foreground_app).flatten();
            let mut screen = core
                .screen
                .lock()
                .unwrap_or_else(|error| error.into_inner());
            record_screen_interval(
                &mut screen,
                &mut screen_remainder,
                prior_foreground.as_deref(),
                elapsed,
            );
            prior_foreground = foreground;
            if last_save.elapsed() >= Duration::from_secs(30) {
                screen.save();
                last_save = Instant::now();
            }
        }
        if tick.is_multiple_of(8)
            && cfg.first_launch_complete
            && cfg.taskbar_mode == "hidden"
            && core.running.load(Ordering::Acquire)
        {
            shell::ensure_taskbar_hidden();
        }
        // While a dock is collapsed, watch the edge faster so reveal feels
        // instant (Muelle edge-watch does the same); otherwise 200 ms.
        std::thread::sleep(Duration::from_millis(if any_collapsed { 80 } else { 200 }));
    }
}

fn start_native_snapshots(app: AppHandle, core: Arc<Core>) {
    std::thread::spawn(move || {
        let _apartment = system::WinRtApartment::enter();
        let mut metrics = system::Metrics::new();
        // Reused across ticks instead of reopening the MMDevice
        // enumerator every second. Reopened when the previous open
        // failed or the built snapshot reports no audio output (below).
        let mut cached_audio: Option<shell::Audio> = None;
        let mut sent_collapsed: HashMap<String, bool> = HashMap::new();
        while core.running.load(Ordering::Acquire) {
            let cfg = core.store.snapshot_config();
            let placements = core
                .placements
                .lock()
                .unwrap_or_else(|error| error.into_inner())
                .clone();
            if cfg.first_launch_complete
                && !core.paused.load(Ordering::Acquire)
                && placements
                    .values()
                    .any(|placement| placement.render_ready && !placement.fullscreen)
            {
                if cached_audio.is_none() {
                    cached_audio = shell::Audio::open().ok();
                }
                let snapshot = build_snapshot(&core, &mut metrics, &cfg, cached_audio.as_ref());
                if !snapshot.audio_available {
                    // No (working) output endpoint in the cached
                    // enumerator: drop it so the next tick reopens.
                    // This is also how a newly available default device
                    // is picked up. Switching between two available
                    // endpoints keeps the old one until it disappears;
                    // acceptable for a 1s status read.
                    cached_audio = None;
                }
                let want_brightness = cfg.widgets.iter().any(|widget| widget.kind == "brightness");
                let mut brightness_by_monitor = HashMap::new();
                for window in dock_windows(&app) {
                    let Some(placement) = placements.get(window.label()) else {
                        continue;
                    };
                    if !placement.render_ready || placement.fullscreen {
                        continue;
                    }
                    // Collapsed (auto-hide tip only) docks get no 1s
                    // snapshot: nothing is visible to update, and the
                    // reveal tick refreshes within a second. Panels are
                    // never collapsed by the poll, but check anyway so an
                    // open panel always stays live. The transition into
                    // collapsed is still sent once so the frontend can
                    // slide the pill away.
                    let label = window.label();
                    if placement.collapsed
                        && !placement.panel_open
                        && sent_collapsed.get(label).copied() == Some(true)
                    {
                        continue;
                    }
                    let mut snapshot = snapshot.clone();
                    snapshot.screen_css_width = placement.screen_w;
                    snapshot.screen_css_height = placement.screen_h;
                    snapshot.monitor_scale = placement.scale;
                    snapshot.fullscreen = placement.fullscreen;
                    snapshot.collapsed = placement.collapsed;
                    if want_brightness {
                        snapshot.brightness = *brightness_by_monitor
                            .entry(placement.monitor)
                            .or_insert_with(|| system::brightness(placement.monitor));
                    }
                    let _ = core_event(&window, "snapshot", snapshot);
                    sent_collapsed.insert(label.to_owned(), placement.collapsed);
                }
                if let Some(island) = app.get_webview_window(lifecycle::ISLAND) {
                    let shown = core
                        .island
                        .lock()
                        .unwrap_or_else(|error| error.into_inner())
                        .shown;
                    if shown {
                        let mut island_snapshot = snapshot.clone();
                        if let Some(placement) = placements.get("main") {
                            island_snapshot.screen_css_width = placement.screen_w;
                            island_snapshot.screen_css_height = placement.screen_h;
                            island_snapshot.monitor_scale = placement.scale;
                            island_snapshot.fullscreen = placement.fullscreen;
                        }
                        let _ = core_event(&island, "snapshot", island_snapshot);
                    }
                }
            } else {
                metrics.reset_network_window();
            }
            std::thread::sleep(Duration::from_secs(1));
        }
    });
}

fn check_meeting_auto_pause(core: &Core, cfg: &Config) {
    let now = now_ms();
    let mut remote = core
        .remote
        .lock()
        .unwrap_or_else(|error| error.into_inner());
    remote
        .paused_events
        .retain(|_, at| now - *at < 2 * 86_400_000);
    let remote_events = if remote.ical_url == cfg.ical_url && remote.ical_error.is_none() {
        remote.events.as_slice()
    } else {
        &[]
    };
    let events = cfg.events.iter().chain(remote_events);
    let trigger = events
        .filter(|ev| !ev.all_day && ev.start_ms <= now && ev.end_ms > now)
        .map(|ev| ((ev.id.clone(), ev.start_ms), ev.start_ms))
        .find(|(identity, _)| !remote.paused_events.contains_key(identity));
    drop(remote);
    if let Some((identity, _)) = trigger {
        if system::media_command("pause").is_ok() {
            core.remote
                .lock()
                .unwrap_or_else(|error| error.into_inner())
                .paused_events
                .insert(identity, now);
        }
    }
}

fn start_remote_workers(core: &Arc<Core>) {
    for service in [
        "weather",
        "github",
        "currency",
        "calendar",
        "ai-limits",
        "wallpaper",
    ] {
        let core = core.clone();
        std::thread::spawn(move || {
            while core.running.load(Ordering::Acquire) {
                refresh_remote(&core, service);
                if service == "calendar" {
                    let cfg = core.store.snapshot_config();
                    if cfg.auto_pause_meeting {
                        check_meeting_auto_pause(&core, &cfg);
                    }
                }
                std::thread::sleep(Duration::from_secs(1));
            }
        });
    }
}

fn stale(stamp: Option<Instant>, seconds: u64) -> bool {
    stamp.is_none_or(|at| at.elapsed() >= Duration::from_secs(seconds))
}

fn refresh_remote(core: &Core, service: &str) {
    let cfg = core.store.snapshot_config();
    if !cfg.first_launch_complete {
        return;
    }
    let active = kinds(&cfg);
    let lock = || {
        core.remote
            .lock()
            .unwrap_or_else(|error| error.into_inner())
    };
    match service {
        "weather"
            if active
                .iter()
                .any(|kind| matches!(kind.as_str(), "today" | "weather" | "weather-details")) =>
        {
            let should_fetch = {
                let remote = lock();
                remote.weather_query != cfg.weather_query
                    || stale(
                        remote.weather_at,
                        if remote
                            .weather
                            .as_ref()
                            .is_some_and(|weather| weather.error.is_some())
                        {
                            30
                        } else {
                            900
                        },
                    )
            };
            if should_fetch {
                let value = (!cfg.weather_query.trim().is_empty())
                    .then(|| services::weather(&cfg.weather_query));
                if core.store.snapshot_config().weather_query == cfg.weather_query {
                    let mut remote = lock();
                    let success = value.as_ref().is_none_or(|weather| weather.error.is_none());
                    if !success {
                        log_error(core, "weather", "forecast request failed");
                    }
                    remote.weather = value;
                    remote.weather_at = Some(Instant::now());
                    remote.weather_query = cfg.weather_query.clone();
                }
            }
        }
        "github" if has(&active, "github") => {
            let should_fetch = {
                let remote = lock();
                let retry = if remote
                    .github
                    .as_ref()
                    .is_some_and(|value| value.error.is_some())
                {
                    60
                } else {
                    900
                };
                remote.github_token != cfg.github_token || stale(remote.github_at, retry)
            };
            if should_fetch {
                let value = services::github(&cfg.github_token);
                if core.store.snapshot_config().github_token == cfg.github_token {
                    let mut remote = lock();
                    remote.github = Some(value);
                    remote.github_at = Some(Instant::now());
                    remote.github_token = cfg.github_token.clone();
                }
            }
        }
        "currency" if has(&active, "currency") => {
            let key = format!(
                "{}:{}",
                cfg.currency_from.trim().to_uppercase(),
                cfg.currency_to.trim().to_uppercase()
            );
            let should_fetch = {
                let remote = lock();
                let retry = if remote
                    .currency
                    .as_ref()
                    .is_some_and(|value| value.error.is_some())
                {
                    60
                } else {
                    1800
                };
                remote.currency_key != key || stale(remote.currency_at, retry)
            };
            if should_fetch {
                let value =
                    services::currency(&cfg.currency_from, &cfg.currency_to, cfg.currency_amount);
                let latest = core.store.snapshot_config();
                if latest
                    .currency_from
                    .trim()
                    .eq_ignore_ascii_case(&value.from)
                    && latest.currency_to.trim().eq_ignore_ascii_case(&value.to)
                {
                    let mut remote = lock();
                    remote.currency = Some(value);
                    remote.currency_at = Some(Instant::now());
                    remote.currency_key = key;
                }
            }
        }
        "calendar" if has(&active, "calendar") || cfg.auto_pause_meeting => {
            let should_fetch = {
                let remote = lock();
                remote.ical_url != cfg.ical_url
                    || stale(
                        remote.events_at,
                        if remote.ical_error.is_some() { 30 } else { 900 },
                    )
            };
            if should_fetch {
                let result = services::ical(&cfg.ical_url);
                if core.store.snapshot_config().ical_url == cfg.ical_url {
                    let mut remote = lock();
                    if remote.ical_url != cfg.ical_url {
                        remote.events.clear();
                    }
                    match result {
                        Ok(events) => {
                            remote.events = events;
                            remote.ical_error = None;
                        }
                        Err(error) => {
                            remote.ical_error = Some(error);
                            log_error(core, "calendar", "feed refresh failed");
                        }
                    }
                    remote.events_at = Some(Instant::now());
                    remote.ical_url = cfg.ical_url.clone();
                }
            }
        }
        "ai-limits" if has(&active, "ai-limits") => {
            let should_fetch = {
                let remote = lock();
                remote.deepseek_key != cfg.deepseek_key || stale(remote.ai_at, 60)
            };
            if should_fetch {
                let value = services::ai_usage_stats(&cfg.deepseek_key);
                if core.store.snapshot_config().deepseek_key == cfg.deepseek_key {
                    let mut remote = lock();
                    remote.ai_usage = value;
                    remote.ai_at = Some(Instant::now());
                    remote.deepseek_key = cfg.deepseek_key.clone();
                }
            }
        }
        "wallpaper" if has(&active, "wallpaper") => {
            let path = shell::current_wallpaper_path().unwrap_or_default();
            if path != lock().wallpaper_path {
                let thumb = if path.is_empty() {
                    None
                } else {
                    shell::thumbnail_data_url(&path, 72)
                };
                let mut remote = lock();
                remote.wallpaper_thumb = thumb;
                remote.wallpaper_path = path;
            }
        }
        _ => {}
    }
}

fn build_snapshot(
    core: &Core,
    metrics: &mut system::Metrics,
    cfg: &Config,
    audio: Option<&shell::Audio>,
) -> Snapshot {
    let active = kinds(cfg);
    let want_proc = has(&active, "top")
        || core
            .placements
            .lock()
            .unwrap_or_else(|error| error.into_inner())
            .values()
            .any(|placement| placement.show_processes);
    let (cpu, ram_used, ram_total, down, up, self_cpu, self_mem, top_cpu, top_ram) =
        metrics.refresh(want_proc);
    let (battery_pct, battery_charging, on_ac) = shell::battery();
    let (volume, muted, mic_muted, audio_device) = if let Some(audio) = audio {
        (
            audio.volume(),
            audio.muted(),
            audio.mic_muted(),
            audio.device_name().to_string(),
        )
    } else {
        (0.0, false, false, "No audio output".to_string())
    };
    let (wifi_on, bluetooth_on) = if has(&active, "quick") {
        system::radios()
    } else {
        (None, None)
    };
    let brightness = None;
    let media = if has(&active, "now-playing") {
        system::media()
    } else {
        None
    };
    let disks = if has(&active, "storage") {
        metrics.disk_stats()
    } else {
        Vec::new()
    };
    let (recycle_count, recycle_bytes) = if has(&active, "recycle") {
        shell::recycle()
    } else {
        (0, 0)
    };
    let running = if has(&active, "apps") || has(&active, "launchpad") {
        apps::running_windows()
    } else {
        Vec::new()
    };
    let mut screen = core.screen.lock().unwrap_or_else(|e| e.into_inner());
    screen.roll();
    let mut screen_apps: Vec<_> = screen
        .apps
        .iter()
        .map(|(name, seconds)| model::AppTime {
            name: name.clone(),
            seconds: *seconds,
        })
        .collect();
    screen_apps.sort_by_key(|app| std::cmp::Reverse(app.seconds));
    screen_apps.truncate(8);
    let remote = core.remote.lock().unwrap_or_else(|e| e.into_inner());
    let placements = core.placements.lock().unwrap_or_else(|e| e.into_inner());
    let placement = placements.get("main").cloned().unwrap_or_default();
    Snapshot {
        now_ms: now_ms(),
        cpu,
        ram_used,
        ram_total,
        net_down: down,
        net_up: up,
        battery_pct,
        battery_charging,
        on_ac,
        volume,
        muted,
        mic_muted,
        mic_available: audio.is_some_and(shell::Audio::mic_available),
        audio_available: audio.is_some_and(shell::Audio::output_available),
        audio_device,
        wifi_on,
        bluetooth_on,
        brightness,
        toasts_enabled: shell::toasts_enabled(),
        light_theme: shell::light_theme(),
        wallpaper_thumb: remote.wallpaper_thumb.clone(),
        running,
        media,
        disks,
        top_cpu,
        top_ram,
        recycle_count,
        recycle_bytes,
        screen_today_sec: screen.total,
        screen_hours: screen.hours.clone(),
        screen_apps,
        clocks: if has(&active, "world-clock") {
            services::city_clocks(&cfg.world_cities)
                .into_iter()
                .map(|(label, time, offset)| model::CityClock {
                    label,
                    time,
                    offset,
                })
                .collect()
        } else {
            Vec::new()
        },
        weather: remote
            .weather
            .clone()
            .filter(|_| remote.weather_query == cfg.weather_query),
        github: remote
            .github
            .clone()
            .filter(|_| remote.github_token == cfg.github_token),
        currency: remote
            .currency
            .clone()
            .filter(|value| {
                value.from.eq_ignore_ascii_case(cfg.currency_from.trim())
                    && value.to.eq_ignore_ascii_case(cfg.currency_to.trim())
            })
            .map(|mut value| {
                value.amount = cfg.currency_amount;
                value
            }),
        ai_usage: remote
            .ai_usage
            .iter()
            .filter(|provider| provider.id != "deepseek" || remote.deepseek_key == cfg.deepseek_key)
            .cloned()
            .collect(),
        remote_events: if remote.ical_url == cfg.ical_url {
            remote.events.clone()
        } else {
            Vec::new()
        },
        ical_error: remote
            .ical_error
            .clone()
            .filter(|_| remote.ical_url == cfg.ical_url),
        self_cpu,
        self_mem,
        foreground_hwnd: shell::foreground_hwnd(),
        fullscreen: placement.fullscreen,
        collapsed: placement.collapsed,
        screen_css_width: placement.screen_w,
        screen_css_height: placement.screen_h,
        monitor_scale: placement.scale,
    }
}

fn find_app(core: &Core, id: &str) -> Option<AppEntry> {
    if let Some(entry) = core
        .store
        .snapshot_config()
        .user_apps
        .iter()
        .find(|entry| entry.id == id)
        .cloned()
    {
        return Some(entry);
    }
    core.catalog
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .iter()
        .find(|a| a.id == id)
        .cloned()
}

#[tauri::command]
fn bootstrap(window: WebviewWindow, core: State<Arc<Core>>) -> serde_json::Value {
    serde_json::json!({
        "config": core.store.snapshot_config().as_ref(),
        "catalog": if matches!(window.label(), lifecycle::CONTROL | lifecycle::ISLAND) { Vec::new() } else { catalog_payload(&core) },
        "runtime": lifecycle::runtime_state(&core),
        "monitor": core.placements.lock().unwrap_or_else(|error| error.into_inner()).get(window.label()).map(monitor_metrics),
    })
}

#[tauri::command]
fn patch_config(
    window: WebviewWindow,
    app: AppHandle,
    core: State<Arc<Core>>,
    patch: Patch,
) -> Result<Config, String> {
    if patch.first_launch_complete.is_some()
        && (window.label() != lifecycle::CONTROL || patch.first_launch_complete != Some(true))
    {
        return Err("Finish setup in the Windocker setup window.".into());
    }
    if !matches!(window.label(), "main" | lifecycle::CONTROL)
        && (patch.github_token.is_some()
            || patch.deepseek_key.is_some()
            || patch.ical_url.is_some())
    {
        return Err("Open Windocker Settings to change credentials.".into());
    }
    let registration = patch.launch_at_startup.map(|_| {
        core.startup_registration
            .lock()
            .unwrap_or_else(|error| error.into_inner())
    });
    let previous = core.store.snapshot_config();
    let mut revert_registry_to = None;
    if let Some(enabled) = patch.launch_at_startup {
        let auto = app.autolaunch();
        let was_enabled = auto
            .is_enabled()
            .map_err(|error| format!("Windows could not read startup registration: {error}"))?;
        if enabled != was_enabled {
            if enabled {
                auto.enable()
            } else {
                auto.disable()
            }
            .map_err(|error| format!("Windows could not update startup registration: {error}"))?;
            revert_registry_to = Some(was_enabled);
        }
    }
    let cfg = match core.store.apply_patch(patch) {
        Ok(cfg) => cfg,
        Err(error) => {
            if let Some(was_enabled) = revert_registry_to {
                let auto = app.autolaunch();
                let rollback = if was_enabled {
                    auto.enable()
                } else {
                    auto.disable()
                };
                if let Err(rollback_error) = rollback {
                    log_error(
                        &core,
                        "could not restore startup registration",
                        &rollback_error.to_string(),
                    );
                }
            }
            return Err(error);
        }
    };
    drop(registration);
    if cfg.first_launch_complete != previous.first_launch_complete
        || cfg.taskbar_mode != previous.taskbar_mode
    {
        apply_taskbar(&core);
    }
    if cfg.display_mode != previous.display_mode
        || cfg.first_launch_complete != previous.first_launch_complete
    {
        core.monitor_sync_needed.store(true, Ordering::Release);
    }
    for win in dock_windows(&app) {
        if cfg.style != previous.style || cfg.native_blur != previous.native_blur {
            apply_visuals(&core, &win);
        }
        if cfg.display_mode != previous.display_mode
            || cfg.edge != previous.edge
            || cfg.edge_distance != previous.edge_distance
            || cfg.taskbar_mode != previous.taskbar_mode
            || cfg.auto_hide != previous.auto_hide
            || cfg.native_blur != previous.native_blur
            || cfg.first_launch_complete != previous.first_launch_complete
        {
            place(&core, &win);
        }
    }
    if cfg.dynamic_island != previous.dynamic_island
        || cfg.first_launch_complete != previous.first_launch_complete
    {
        place_island(&app, &core);
    }
    publish(&app, &cfg);
    Ok(cfg)
}

#[tauri::command]
fn set_panel_activity(
    window: WebviewWindow,
    core: State<Arc<Core>>,
    open: bool,
    show_processes: bool,
) {
    {
        let mut placements = core
            .placements
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        let placement = placements.entry(window.label().to_owned()).or_default();
        placement.panel_open = open;
        placement.show_processes = open && show_processes;
        if open {
            placement.collapsed = false;
        }
    }
    if open {
        place(&core, &window);
    }
}

#[tauri::command]
fn fit_window(
    window: WebviewWindow,
    core: State<Arc<Core>>,
    width: f64,
    height: f64,
    ready: Option<bool>,
    regions: Option<Vec<RoundRect>>,
) {
    if !width.is_finite() || !height.is_finite() {
        return;
    }
    let became_ready = {
        let mut placements = core
            .placements
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        let placement = placements.entry(window.label().to_string()).or_default();
        let ready = ready.unwrap_or(true);
        let changed = !placement.display_ready || placement.render_ready != ready;
        let next_w = width.clamp(40.0, 4000.0);
        let next_h = height.clamp(24.0, 1200.0);
        let new_regions = regions.map(|regions| {
            regions
                .into_iter()
                .take(64)
                .filter(|rect| {
                    rect.w > 0.0
                        && rect.h > 0.0
                        && rect.r >= 0.0
                        && [rect.x, rect.y, rect.w, rect.h, rect.r]
                            .iter()
                            .all(|value| value.is_finite() && value.abs() < 8192.0)
                })
                .collect::<Vec<_>>()
        });
        if !changed
            && next_w == placement.css_w
            && next_h == placement.css_h
            && new_regions
                .as_ref()
                .is_none_or(|areas| *areas == placement.regions)
        {
            return;
        }
        if let Some(regions) = new_regions {
            placement.regions = regions;
        }
        let became_ready = !placement.render_ready && ready;
        placement.display_ready = true;
        placement.render_ready = ready;
        placement.css_w = next_w;
        placement.css_h = next_h;
        became_ready
    };
    place(&core, &window);
    if became_ready && window.label() == "main" {
        apply_taskbar(&core);
    }
}

#[tauri::command]
fn add_widget(app: AppHandle, core: State<Arc<Core>>, kind: String) -> Result<Config, String> {
    let known = [
        "apps",
        "launchpad",
        "cpu",
        "ram",
        "system-rings",
        "network",
        "battery",
        "volume",
        "mic",
        "now-playing",
        "brightness",
        "quick",
        "windows-bridge",
        "clock",
        "flip-clock",
        "analog-clock",
        "today",
        "world-clock",
        "date",
        "timer",
        "stopwatch",
        "pomodoro",
        "notes",
        "todos",
        "calendar",
        "screen-time",
        "weather",
        "weather-details",
        "recycle",
        "search",
        "commands",
        "storage",
        "github",
        "currency",
        "ai-limits",
        "screenshot",
        "wallpaper",
        "top",
        "day-progress",
        "spacer",
    ];
    if !known.contains(&kind.as_str()) {
        return Err("Unknown widget.".into());
    }
    update_config(&app, &core, |cfg| {
        cfg.widgets.push(Widget {
            id: config::new_id("w"),
            kind,
            settings: serde_json::json!({}),
        });
    })
}

#[tauri::command]
fn remove_widget(app: AppHandle, core: State<Arc<Core>>, id: String) -> Result<Config, String> {
    update_config(&app, &core, |cfg| {
        cfg.widgets.retain(|w| w.id != id);
    })
}

#[tauri::command]
fn reorder_widgets(
    app: AppHandle,
    core: State<Arc<Core>>,
    ids: Vec<String>,
) -> Result<Config, String> {
    update_config(&app, &core, |cfg| {
        let mut next = Vec::new();
        let mut seen = HashSet::new();
        for id in ids {
            if !seen.insert(id.clone()) {
                continue;
            }
            if let Some(index) = cfg.widgets.iter().position(|w| w.id == id) {
                next.push(cfg.widgets[index].clone());
            }
        }
        for widget in &cfg.widgets {
            if !next.iter().any(|w| w.id == widget.id) {
                next.push(widget.clone());
            }
        }
        cfg.widgets = next;
    })
}

#[tauri::command]
fn set_widget_settings(
    app: AppHandle,
    core: State<Arc<Core>>,
    id: String,
    settings: serde_json::Value,
) -> Result<Config, String> {
    update_config(&app, &core, |cfg| {
        if let Some(widget) = cfg.widgets.iter_mut().find(|w| w.id == id) {
            widget.settings = settings;
        }
    })
}

fn pin_native_path(app: &AppHandle, core: &Core, path: &std::path::Path) -> Result<Config, String> {
    if path.is_dir() {
        return store_folder_pin(app, core, path.to_path_buf(), None);
    }
    let raw = path.to_str().ok_or("The app path is not valid Unicode.")?;
    let entry = apps::entry_from_dropped(raw)?;
    let cfg = update_config(app, core, |cfg| {
        cfg.pins_initialized = true;
        if let Some(saved) = cfg.user_apps.iter_mut().find(|saved| saved.id == entry.id) {
            *saved = entry.clone();
        } else {
            cfg.user_apps.push(entry.clone());
        }
        if !cfg.pins.iter().any(|pin| pin_id(pin) == entry.id) {
            cfg.pins.push(model::Pin::App {
                id: entry.id.clone(),
            });
        }
    })?;
    let _ = app.emit("catalog", catalog_payload(core));
    Ok(cfg)
}

fn store_folder_pin(
    app: &AppHandle,
    core: &Core,
    path: std::path::PathBuf,
    name: Option<String>,
) -> Result<Config, String> {
    if !path.is_absolute() || !path.is_dir() {
        return Err("That folder does not exist or cannot be read.".into());
    }
    let canonical = std::fs::canonicalize(&path).map_err(|_| "That folder cannot be accessed.")?;
    let id = format!("folder:{}", canonical.to_string_lossy().to_lowercase());
    let label = name.unwrap_or_else(|| {
        path.file_name()
            .and_then(|name| name.to_str())
            .unwrap_or_else(|| path.to_str().unwrap_or("Folder"))
            .to_owned()
    });
    let path = path.to_string_lossy().into_owned();
    update_config(app, core, |cfg| {
        cfg.pins_initialized = true;
        if !cfg.pins.iter().any(|pin| pin_id(pin) == id) {
            cfg.pins.push(model::Pin::Folder {
                id,
                name: label,
                path,
            });
        }
    })
}

#[tauri::command]
async fn pin_folder(
    app: AppHandle,
    core: State<'_, Arc<Core>>,
    path: String,
    name: Option<String>,
) -> Result<Config, String> {
    let core = core.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let path = shell::known_folder(&path)?;
        store_folder_pin(&app, &core, path, name)
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn pin_exe(
    app: AppHandle,
    core: State<'_, Arc<Core>>,
    path: String,
) -> Result<Config, String> {
    let core = core.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let running = apps::running_windows();
        let executable = running
            .iter()
            .find(|window| window.exe.eq_ignore_ascii_case(&path))
            .ok_or("That running application is no longer available.")?;
        pin_native_path(&app, &core, std::path::Path::new(&executable.exe))
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
fn pin_app(app: AppHandle, core: State<Arc<Core>>, id: String) -> Result<Config, String> {
    if find_app(&core, &id).is_none() {
        return Err("That app is no longer in the catalog.".into());
    }
    update_config(&app, &core, |cfg| {
        cfg.pins_initialized = true;
        if !cfg.pins.iter().any(|pin| pin_id(pin) == id) {
            cfg.pins.push(model::Pin::App { id });
        }
    })
}

fn pin_id(pin: &model::Pin) -> &str {
    match pin {
        model::Pin::App { id } | model::Pin::Group { id } | model::Pin::Folder { id, .. } => id,
    }
}

#[tauri::command]
fn unpin_app(app: AppHandle, core: State<Arc<Core>>, id: String) -> Result<Config, String> {
    update_config(&app, &core, |cfg| {
        cfg.pins_initialized = true;
        cfg.pins.retain(|pin| pin_id(pin) != id);
        cfg.groups.retain(|group| group.id != id);
    })
}

fn move_pin_in(cfg: &mut Config, from: &str, to: &str) -> Result<(), String> {
    let from = cfg
        .pins
        .iter()
        .position(|pin| pin_id(pin) == from)
        .ok_or("That pin was removed.")?;
    let to = cfg
        .pins
        .iter()
        .position(|pin| pin_id(pin) == to)
        .ok_or("The destination pin was removed.")?;
    let pin = cfg.pins.remove(from);
    cfg.pins.insert(to, pin);
    Ok(())
}

#[tauri::command]
fn move_pin(
    app: AppHandle,
    core: State<Arc<Core>>,
    from: String,
    to: String,
) -> Result<Config, String> {
    let cfg = core
        .store
        .try_with_mut(|cfg| move_pin_in(cfg, &from, &to))?;
    publish(&app, &cfg);
    Ok(cfg)
}

fn approved_stack_path(core: &Core, requested: &str) -> Result<std::path::PathBuf, String> {
    resolve_stack_path(&core.store.snapshot_config().pins, requested)
}

fn resolve_stack_path(pins: &[model::Pin], requested: &str) -> Result<std::path::PathBuf, String> {
    let path = std::path::Path::new(requested);
    if !path.is_absolute() {
        return Err("Select a path from a folder stack.".into());
    }
    let resolved =
        std::fs::canonicalize(path).map_err(|_| "The stack item is missing or inaccessible.")?;
    let allowed = pins.iter().any(|pin| {
        if let model::Pin::Folder { path, .. } = pin {
            std::fs::canonicalize(path).is_ok_and(|root| resolved.starts_with(root))
        } else {
            false
        }
    });
    if allowed {
        Ok(resolved)
    } else {
        Err("That path is outside your pinned folder stacks.".into())
    }
}

#[tauri::command]
async fn list_folder(
    core: State<'_, Arc<Core>>,
    path: String,
    offset: Option<usize>,
    limit: Option<usize>,
) -> Result<Vec<model::FolderItem>, String> {
    let core = core.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let dir = approved_stack_path(&core, &path)?;
        if !dir.is_dir() {
            return Err("Folder not found.".into());
        }
        let read = std::fs::read_dir(dir).map_err(|e| e.to_string())?;
        let mut items = Vec::new();
        for entry in read.flatten() {
            let p = entry.path();
            let name = entry.file_name().to_string_lossy().to_string();
            if name.starts_with('.') || name.eq_ignore_ascii_case("desktop.ini") {
                continue;
            }
            let Ok(meta) = entry.metadata() else {
                continue;
            };
            let is_dir = meta.is_dir();
            let size = if is_dir { 0 } else { meta.len() };
            let modified_ms = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as i64)
                .unwrap_or(0);
            let ext = if is_dir {
                String::new()
            } else {
                p.extension()
                    .and_then(|e| e.to_str())
                    .unwrap_or("")
                    .to_lowercase()
            };
            items.push(model::FolderItem {
                name,
                path: p.to_string_lossy().to_string(),
                is_dir,
                size,
                modified_ms,
                ext,
            });
        }
        items.sort_by(|a, b| {
            b.is_dir
                .cmp(&a.is_dir)
                .then(b.modified_ms.cmp(&a.modified_ms))
                .then(a.name.to_lowercase().cmp(&b.name.to_lowercase()))
        });
        Ok(items
            .into_iter()
            .skip(offset.unwrap_or(0))
            .take(limit.unwrap_or(72).clamp(1, 100))
            .collect())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn quick_preview(
    core: State<'_, Arc<Core>>,
    path: String,
) -> Result<model::QuickPreview, String> {
    let core = core.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let p = approved_stack_path(&core, &path)?;
        if !p.exists() {
            return Err("File not found.".into());
        }
        let name = p
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("File")
            .to_string();
        let meta = std::fs::metadata(&p).map_err(|e| e.to_string())?;
        if meta.is_dir() {
            let count = std::fs::read_dir(&p)
                .map_err(|_| "Cannot read this folder.")?
                .count();
            return Ok(model::QuickPreview {
                name,
                path,
                kind: "dir".into(),
                size: 0,
                content: None,
                child_count: Some(count),
            });
        }
        let size = meta.len();
        let ext = p
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("")
            .to_lowercase();
        if matches!(
            ext.as_str(),
            "png" | "jpg" | "jpeg" | "webp" | "gif" | "bmp"
        ) {
            let thumb = shell::thumbnail_data_url(&p.to_string_lossy(), 420)
                .ok_or("This image could not be decoded safely.")?;
            return Ok(model::QuickPreview {
                name,
                path,
                kind: "image".into(),
                size,
                content: Some(thumb),
                child_count: None,
            });
        }
        if matches!(
            ext.as_str(),
            "txt"
                | "md"
                | "json"
                | "rs"
                | "ts"
                | "tsx"
                | "js"
                | "jsx"
                | "py"
                | "toml"
                | "yaml"
                | "yml"
                | "css"
                | "html"
                | "log"
                | "csv"
                | "ini"
                | "ps1"
                | "cmd"
                | "sh"
                | "xml"
        ) {
            use std::io::Read as _;
            let mut sample = Vec::with_capacity(6144);
            if std::fs::File::open(&p)
                .and_then(|file| file.take(6144).read_to_end(&mut sample))
                .is_ok()
            {
                let text = String::from_utf8_lossy(&sample).to_string();
                return Ok(model::QuickPreview {
                    name,
                    path,
                    kind: "text".into(),
                    size,
                    content: Some(text),
                    child_count: None,
                });
            }
        }
        Ok(model::QuickPreview {
            name,
            path,
            kind: "binary".into(),
            size,
            content: None,
            child_count: None,
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]

async fn open_file(core: State<'_, Arc<Core>>, path: String) -> Result<(), String> {
    let core = core.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let checked = approved_stack_path(&core, &path)?;
        shell::open_path(&checked.to_string_lossy())
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn reveal_in_explorer(core: State<'_, Arc<Core>>, path: String) -> Result<(), String> {
    let core = core.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        let checked = approved_stack_path(&core, &path)?;
        shell::reveal_path(&checked.to_string_lossy())
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
fn group_apps(
    app: AppHandle,
    core: State<Arc<Core>>,
    first: String,
    second: String,
) -> Result<Config, String> {
    let cfg = core.store.try_with_mut(|cfg| {
        if first == second {
            return Err("Choose two different pinned apps.".into());
        }
        let first_index = cfg
            .pins
            .iter()
            .position(|pin| matches!(pin, model::Pin::App { id } if id == &first));
        let second_index = cfg
            .pins
            .iter()
            .position(|pin| matches!(pin, model::Pin::App { id } if id == &second));
        let (Some(first_index), Some(second_index)) = (first_index, second_index) else {
            return Err("One of the selected apps is no longer pinned.".into());
        };
        cfg.pins.remove(first_index.max(second_index));
        cfg.pins.remove(first_index.min(second_index));
        let id = config::new_id("g");
        cfg.groups.push(model::Group {
            id: id.clone(),
            name: "Folder".into(),
            app_ids: vec![first, second],
        });
        cfg.pins
            .insert(first_index.min(second_index), model::Pin::Group { id });
        Ok(())
    })?;
    publish(&app, &cfg);
    Ok(cfg)
}

#[tauri::command]
fn ungroup_apps(app: AppHandle, core: State<Arc<Core>>, id: String) -> Result<Config, String> {
    let cfg = core.store.try_with_mut(|cfg| {
        let index = cfg
            .pins
            .iter()
            .position(|pin| matches!(pin, model::Pin::Group { id: group_id } if group_id == &id))
            .ok_or("That group is no longer pinned.")?;
        let group_index = cfg
            .groups
            .iter()
            .position(|group| group.id == id)
            .ok_or("That group could not be found.")?;
        let group = cfg.groups.remove(group_index);
        cfg.pins.remove(index);
        let mut existing: HashSet<String> =
            cfg.pins.iter().map(|pin| pin_id(pin).to_owned()).collect();
        let restored = group
            .app_ids
            .into_iter()
            .filter(|id| existing.insert(id.clone()))
            .map(|id| model::Pin::App { id });
        cfg.pins.splice(index..index, restored);
        Ok(())
    })?;
    publish(&app, &cfg);
    Ok(cfg)
}

#[tauri::command]
fn rename_group(
    app: AppHandle,
    core: State<Arc<Core>>,
    id: String,
    name: String,
) -> Result<Config, String> {
    let name = required_text(&name, 32, "a group name")?;
    update_config(&app, &core, |cfg| {
        if let Some(group) = cfg.groups.iter_mut().find(|g| g.id == id) {
            group.name = name;
        }
    })
}

#[tauri::command]
async fn launch_app(core: State<'_, Arc<Core>>, id: String) -> Result<(), String> {
    let Some(app) = find_app(&core, &id) else {
        return Err("That app is not on this PC.".into());
    };
    tauri::async_runtime::spawn_blocking(move || apps::launch(&app))
        .await
        .map_err(|e| e.to_string())?
}

fn verify_window(hwnd: i64, pid: u32) -> Result<(), String> {
    if apps::window_process_id(hwnd) == Some(pid) && pid != std::process::id() {
        Ok(())
    } else {
        Err("That window is no longer available.".into())
    }
}

#[tauri::command]
async fn activate_window(hwnd: i64, pid: u32, toggle: Option<bool>) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        verify_window(hwnd, pid)?;
        apps::activate(hwnd, toggle.unwrap_or(true))
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn minimize_window(hwnd: i64, pid: u32) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        verify_window(hwnd, pid)?;
        apps::minimize_window(hwnd)
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn close_window(hwnd: i64, pid: u32) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        verify_window(hwnd, pid)?;
        apps::close_window(hwnd)
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn end_task(hwnd: i64, pid: u32) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        verify_window(hwnd, pid)?;
        apps::end_task(hwnd, pid)
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
fn set_volume(value: f32) -> Result<(), String> {
    shell::with_audio(|audio| audio.set_volume(value))
}

#[tauri::command]
fn toggle_mute() -> Result<(), String> {
    shell::with_audio(|audio| {
        let muted = audio.muted();
        audio.set_muted(!muted)
    })
}

#[tauri::command]
fn toggle_mic() -> Result<(), String> {
    shell::with_audio(|audio| {
        let muted = audio.mic_muted();
        audio.set_mic_muted(!muted)
    })
}

#[tauri::command]
async fn media(command: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || system::media_command(&command))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn set_brightness(
    window: WebviewWindow,
    core: State<'_, Arc<Core>>,
    value: u32,
) -> Result<(), String> {
    let monitor = core
        .placements
        .lock()
        .unwrap_or_else(|error| error.into_inner())
        .get(window.label())
        .map(|placement| placement.monitor)
        .filter(|monitor| *monitor != 0)
        .ok_or("The dock is not assigned to a display.")?;
    tauri::async_runtime::spawn_blocking(move || system::set_brightness(monitor, value))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn toggle_radio(kind: String) -> Result<(), String> {
    let k = kind.clone();
    let res = tauri::async_runtime::spawn_blocking(move || system::toggle_radio(&k))
        .await
        .map_err(|e| e.to_string())?;
    match res {
        Ok(()) => Ok(()),
        Err(err) => {
            let _ = shell::open_url(if kind == "bluetooth" {
                "ms-settings:bluetooth"
            } else {
                "ms-settings:network-wifi"
            });
            Err(err)
        }
    }
}

#[tauri::command]
fn toggle_theme() -> Result<(), String> {
    shell::set_light_theme(!shell::light_theme())
}

#[tauri::command]
fn toggle_toasts() -> Result<(), String> {
    let enabled = shell::toasts_enabled().unwrap_or(true);
    shell::set_toasts_enabled(!enabled)
}

#[tauri::command]
async fn empty_recycle() -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(shell::empty_recycle)
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn search(window: WebviewWindow, query: String) -> Result<(), String> {
    let allow_local_path = window.label() != lifecycle::SPOTLIGHT;
    tauri::async_runtime::spawn_blocking(move || {
        let query = query.trim();
        if query.is_empty() {
            return Ok(());
        }
        let path = std::path::Path::new(query);
        if allow_local_path && path.is_absolute() && path.exists() {
            shell::open_path(query)
        } else {
            let mut url =
                url::Url::parse("https://www.google.com/search").expect("static search URL");
            url.query_pairs_mut().append_pair("q", query);
            shell::open_url(url.as_str())
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn screenshot(core: State<'_, Arc<Core>>, mode: String) -> Result<String, String> {
    let previous = *core
        .last_foreground
        .lock()
        .unwrap_or_else(|error| error.into_inner());
    tauri::async_runtime::spawn_blocking(move || {
        let path = match mode.as_str() {
            "window" => {
                let current = shell::foreground_hwnd();
                let candidate = apps::window_process_id(current)
                    .filter(|pid| *pid != std::process::id())
                    .map(|pid| (current, pid))
                    .or(previous)
                    .ok_or("No window is available for capture.")?;
                verify_window(candidate.0, candidate.1)?;
                shell::capture_window(candidate.0)?
            }
            "screen" => shell::capture_virtual_screen()?,
            _ => return Err("Choose screen or window capture.".into()),
        };
        Ok(path.display().to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn open_screenshots() -> Result<(), String> {
    shell::open_screenshots_folder()
}

#[tauri::command]
fn show_desktop() {
    shell::show_desktop();
}

#[tauri::command]
fn lock_screen() -> Result<(), String> {
    shell::lock_screen()
}

#[tauri::command]
fn open_task_manager() -> Result<(), String> {
    shell::open_path("taskmgr.exe")
}

#[tauri::command]
fn open_keyboard() -> Result<(), String> {
    shell::open_path("osk.exe")
}

#[tauri::command]
fn open_start() {
    shell::open_start_menu();
}

#[tauri::command]
async fn list_wallpapers() -> Vec<WallpaperItem> {
    tauri::async_runtime::spawn_blocking(|| {
        shell::list_wallpapers()
            .into_iter()
            .filter_map(|(path, name)| {
                shell::thumbnail_data_url(&path, 120).map(|thumb| WallpaperItem {
                    path,
                    name,
                    thumb,
                })
            })
            .collect()
    })
    .await
    .unwrap_or_default()
}

#[tauri::command]
async fn set_wallpaper(core: State<'_, Arc<Core>>, path: String) -> Result<(), String> {
    let p = path.clone();
    let thumb = tauri::async_runtime::spawn_blocking(move || {
        let resolved = std::fs::canonicalize(&p).map_err(|_| "Wallpaper file was not found.")?;
        let available = shell::list_wallpapers()
            .into_iter()
            .any(|(item, _)| std::fs::canonicalize(item).is_ok_and(|item| item == resolved));
        if !available {
            return Err("Choose a wallpaper from the wallpaper gallery.".into());
        }
        shell::set_wallpaper(&p)?;
        Ok::<Option<String>, String>(shell::thumbnail_data_url(&p, 72))
    })
    .await
    .map_err(|e| e.to_string())??;
    let mut remote = core.remote.lock().unwrap_or_else(|e| e.into_inner());
    remote.wallpaper_thumb = thumb;
    remote.wallpaper_path = path;
    Ok(())
}

fn required_text(value: &str, max: usize, field: &str) -> Result<String, String> {
    let trimmed = value.trim();
    if trimmed.is_empty() || trimmed.chars().count() > max {
        return Err(format!("Enter {field} between 1 and {max} characters."));
    }
    Ok(trimmed.to_owned())
}

#[tauri::command]
fn add_todo(app: AppHandle, core: State<Arc<Core>>, text: String) -> Result<Config, String> {
    let text = required_text(&text, 200, "a reminder")?;
    update_config(&app, &core, |cfg| {
        cfg.todos.insert(
            0,
            model::Todo {
                id: config::new_id("t"),
                text,
                done: false,
            },
        );
    })
}

#[tauri::command]
fn toggle_todo(app: AppHandle, core: State<Arc<Core>>, id: String) -> Result<Config, String> {
    update_config(&app, &core, |cfg| {
        if let Some(todo) = cfg.todos.iter_mut().find(|t| t.id == id) {
            todo.done = !todo.done;
        }
    })
}

#[tauri::command]
fn delete_todo(app: AppHandle, core: State<Arc<Core>>, id: String) -> Result<Config, String> {
    update_config(&app, &core, |cfg| {
        cfg.todos.retain(|t| t.id != id);
    })
}

#[tauri::command]
fn save_note(
    app: AppHandle,
    core: State<Arc<Core>>,
    id: String,
    text: String,
) -> Result<Config, String> {
    if text.chars().count() > 4000 {
        return Err("Keep notes within 4000 characters.".into());
    }
    update_config(&app, &core, |cfg| {
        if let Some(note) = cfg.notes.iter_mut().find(|n| n.id == id) {
            note.text = text;
            note.updated_ms = now_ms();
        } else {
            cfg.notes.insert(
                0,
                model::Note {
                    id: config::new_id("n"),
                    text,
                    updated_ms: now_ms(),
                },
            );
        }
    })
}

#[tauri::command]
fn delete_note(app: AppHandle, core: State<Arc<Core>>, id: String) -> Result<Config, String> {
    update_config(&app, &core, |cfg| {
        cfg.notes.retain(|n| n.id != id);
    })
}

#[tauri::command]
fn add_event(
    app: AppHandle,
    core: State<Arc<Core>>,
    title: String,
    start_ms: i64,
    end_ms: i64,
) -> Result<Config, String> {
    let title = required_text(&title, 120, "an event title")?;
    if chrono::DateTime::from_timestamp_millis(start_ms).is_none()
        || chrono::DateTime::from_timestamp_millis(end_ms).is_none()
        || end_ms <= start_ms
    {
        return Err("Choose a valid event start and end time.".into());
    }
    update_config(&app, &core, |cfg| {
        cfg.events.push(CalEvent {
            id: config::new_id("e"),
            title,
            start_ms,
            end_ms,
            source: "local".into(),
            all_day: false,
        });
    })
}

#[tauri::command]
fn delete_event(app: AppHandle, core: State<Arc<Core>>, id: String) -> Result<Config, String> {
    update_config(&app, &core, |cfg| {
        cfg.events.retain(|e| e.id != id);
    })
}

#[tauri::command]
fn quit(app: AppHandle) {
    lifecycle::request_quit(&app);
}

#[tauri::command]
async fn list_wifi_networks() -> Result<Vec<model::WifiNetwork>, String> {
    tauri::async_runtime::spawn_blocking(system::list_wifi_networks)
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn connect_wifi(id: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || system::connect_wifi(&id))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn list_bluetooth_devices() -> Result<Vec<model::BluetoothDevice>, String> {
    tauri::async_runtime::spawn_blocking(system::list_bluetooth_devices)
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
fn open_quick_settings(kind: String) -> Result<(), String> {
    let uri = match kind.as_str() {
        "bluetooth" => "ms-settings:bluetooth",
        "wifi" => "ms-availablenetworks:",
        "display" => "ms-settings:display",
        _ => return Err("Unknown Windows settings panel.".into()),
    };
    shell::open_path(uri)
}

#[derive(Clone, Copy)]
struct IslandState {
    css_w: f64,
    css_h: f64,
    reported_visible: bool,
    shown: bool,
    applied: Option<(i32, i32, i32, i32)>,
    /// When lazy island-window creation was last requested; used to
    /// retry a failed/slow build after 5s instead of respawning a
    /// creation attempt on every place_island call.
    create_requested_at: Option<Instant>,
}

impl Default for IslandState {
    fn default() -> Self {
        Self {
            css_w: 360.0,
            css_h: 44.0,
            reported_visible: false,
            shown: false,
            applied: None,
            create_requested_at: None,
        }
    }
}

/// Positions the Dynamic Island notch at the top-center of the selected
/// monitor and shows/hides it according to reported live activities.
/// Hidden while the main dock reports a fullscreen app on its monitor.
fn place_island(app: &AppHandle, core: &Core) {
    let cfg = core.store.snapshot_config();
    let enabled = cfg.dynamic_island
        && cfg.first_launch_complete
        && core.running.load(Ordering::Acquire)
        && !core.paused.load(Ordering::Acquire);
    let (css_w, css_h, reported, shown) = {
        let state = core
            .island
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        (
            state.css_w,
            state.css_h,
            state.reported_visible,
            state.shown,
        )
    };
    let main_fullscreen = core
        .placements
        .lock()
        .unwrap_or_else(|error| error.into_inner())
        .get("main")
        .map(|placement| placement.fullscreen)
        .unwrap_or(false);
    let Some(window) = app.get_webview_window(lifecycle::ISLAND) else {
        // Lazy creation (replaces the unconditional setup-time creation):
        // build the window only once the island is enabled and not under
        // a fullscreen app. Its frontend then reports via fit_island,
        // which re-enters place_island and places/shows it. `reported`
        // cannot gate creation — it is only set by fit_island, which
        // needs the window to exist.
        if enabled && !main_fullscreen {
            let now = Instant::now();
            let mut state = core
                .island
                .lock()
                .unwrap_or_else(|error| error.into_inner());
            let due = state
                .create_requested_at
                .is_none_or(|at| now.duration_since(at) >= Duration::from_secs(5));
            if due {
                state.create_requested_at = Some(now);
                drop(state);
                lifecycle::open_background(app, lifecycle::ensure_island_window);
            }
        }
        return;
    };
    if !enabled || !reported || main_fullscreen {
        if shown {
            let _ = window.hide();
            core.island
                .lock()
                .unwrap_or_else(|error| error.into_inner())
                .shown = false;
        }
        return;
    }
    let main = app.get_webview_window("main");
    let monitor = main
        .as_ref()
        .and_then(|window| selected_monitor(window, &cfg.display_mode))
        .or_else(|| window.primary_monitor().ok().flatten());
    let Some(monitor) = monitor else { return };
    let scale = monitor.scale_factor();
    let position = monitor.position();
    let size = monitor.size();
    let width = ((css_w * scale).round() as i32).clamp(40, size.width as i32);
    let height = ((css_h * scale).round() as i32).clamp(24, size.height as i32);
    let x = position.x + (size.width as i32 - width) / 2;
    let y = position.y;
    let bounds = (x, y, width, height);
    let moved = {
        let mut state = core
            .island
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        let moved = state.applied != Some(bounds);
        state.applied = Some(bounds);
        state.shown = true;
        moved
    };
    if !shown {
        let _ = window.show();
    }
    if moved {
        if let Some(hwnd) = hwnd_of(&window) {
            shell::place_window(hwnd, x, y, width, height);
            // No SetWindowRgn here: the window surface is a fixed 440x220
            // transparent canvas and the pill's notch shape is owned by CSS.
            // A full-window round region clipped the pill's square top
            // corners and fought layered transparency (white artifact
            // outside the pill). Click-through outside the pill comes from
            // the frontend's pointer-events:none root.
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct PreviewThumb {
    thumb: isize,
    hwnd: i64,
    rect: [i32; 4],
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum PreviewPlan {
    /// Same source window: move the existing thumbnail in place (no
    /// unregister/register cycle, so no blank flash).
    Update { thumb: isize, rect_changed: bool },
    /// Different source: register the new thumbnail first, then drop the old.
    Replace { old: Option<isize> },
}

fn plan_preview(current: Option<PreviewThumb>, hwnd: i64, rect: [i32; 4]) -> PreviewPlan {
    match current {
        Some(current) if current.hwnd == hwnd => PreviewPlan::Update {
            thumb: current.thumb,
            rect_changed: current.rect != rect,
        },
        current => PreviewPlan::Replace {
            old: current.map(|entry| entry.thumb),
        },
    }
}

#[tauri::command]
fn preview_window(
    window: WebviewWindow,
    core: State<Arc<Core>>,
    hwnd: i64,
    pid: u32,
    bounds: [f64; 4],
) -> Result<(), String> {
    let [x, y, w, h] = bounds;
    verify_window(hwnd, pid)?;
    if [x, y, w, h]
        .iter()
        .any(|value| !value.is_finite() || value.abs() > 8192.0)
        || w <= 0.0
        || h <= 0.0
    {
        return Err("That preview is outside the dock.".into());
    }
    let Some(dest) = hwnd_of(&window) else {
        return Ok(());
    };
    let scale = core
        .placements
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .get(window.label())
        .map(|p| p.scale)
        .unwrap_or(1.0);
    let rect = windows::Win32::Foundation::RECT {
        left: (x * scale) as i32,
        top: (y * scale) as i32,
        right: ((x + w) * scale) as i32,
        bottom: ((y + h) * scale) as i32,
    };
    let rect_values = [rect.left, rect.top, rect.right, rect.bottom];
    let label = window.label().to_owned();
    let current = core
        .previews
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .get(&label)
        .copied();
    match plan_preview(current, hwnd, rect_values) {
        PreviewPlan::Update {
            thumb,
            rect_changed,
        } => {
            if rect_changed {
                shell::update_preview(thumb, rect)?;
                core.previews
                    .lock()
                    .unwrap_or_else(|e| e.into_inner())
                    .insert(
                        label,
                        PreviewThumb {
                            thumb,
                            hwnd,
                            rect: rect_values,
                        },
                    );
            }
            Ok(())
        }
        PreviewPlan::Replace { .. } => {
            // Register the replacement before unregistering the old thumbnail
            // so the preview box never flashes empty while switching windows.
            let thumb = shell::register_preview(
                dest,
                windows::Win32::Foundation::HWND(hwnd as *mut _),
                rect,
            )?;
            let old = core
                .previews
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .insert(
                    label,
                    PreviewThumb {
                        thumb,
                        hwnd,
                        rect: rect_values,
                    },
                );
            if let Some(old) = old {
                shell::clear_preview(old.thumb);
            }
            Ok(())
        }
    }
}

fn clear_preview_for(core: &Core, label: &str) {
    if let Some(entry) = core
        .previews
        .lock()
        .unwrap_or_else(|error| error.into_inner())
        .remove(label)
    {
        shell::clear_preview(entry.thumb);
    }
}

#[tauri::command]
fn clear_preview(window: WebviewWindow, core: State<Arc<Core>>) {
    clear_preview_for(&core, window.label());
}

#[tauri::command]
fn fit_island(
    window: WebviewWindow,
    app: AppHandle,
    core: State<Arc<Core>>,
    width: f64,
    height: f64,
    visible: bool,
) -> Result<(), String> {
    if window.label() != lifecycle::ISLAND {
        return Err("Only the Dynamic Island can report its size.".into());
    }
    if !width.is_finite() || !height.is_finite() {
        return Err("Invalid Dynamic Island size.".into());
    }
    {
        let mut state = core
            .island
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        state.css_w = width.clamp(120.0, 900.0);
        state.css_h = height.clamp(36.0, 420.0);
        state.reported_visible = visible;
    }
    place_island(&app, &core);
    Ok(())
}

#[tauri::command]
fn open_island_target(
    window: WebviewWindow,
    app: AppHandle,
    core: State<Arc<Core>>,
    widget_id: String,
) -> Result<(), String> {
    if window.label() != lifecycle::ISLAND {
        return Err("Only the Dynamic Island can open dock widgets.".into());
    }
    if !core
        .store
        .snapshot_config()
        .widgets
        .iter()
        .any(|widget| widget.id == widget_id)
    {
        return Err("That widget is no longer in the dock.".into());
    }
    lifecycle::restore_or_reveal(&app);
    if let Some(main) = app.get_webview_window("main") {
        let _ = core_event(&main, "open-island-widget", widget_id);
    }
    Ok(())
}

#[cfg(test)]
mod regression_tests {
    use super::*;

    #[test]
    fn preview_plan_reuses_thumbnail_for_same_window() {
        let current = PreviewThumb {
            thumb: 7,
            hwnd: 42,
            rect: [10, 20, 110, 120],
        };
        assert_eq!(
            plan_preview(Some(current), 42, [10, 20, 110, 120]),
            PreviewPlan::Update {
                thumb: 7,
                rect_changed: false
            }
        );
        assert_eq!(
            plan_preview(Some(current), 42, [12, 20, 112, 120]),
            PreviewPlan::Update {
                thumb: 7,
                rect_changed: true
            }
        );
        assert_eq!(
            plan_preview(Some(current), 99, [10, 20, 110, 120]),
            PreviewPlan::Replace { old: Some(7) }
        );
        assert_eq!(
            plan_preview(None, 99, [10, 20, 110, 120]),
            PreviewPlan::Replace { old: None }
        );
    }

    #[test]
    fn log_rotates_once_it_exceeds_the_size_cap() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("windocker.log");
        std::fs::write(&path, vec![b'x'; (MAX_LOG_BYTES + 1) as usize]).unwrap();
        log_line(dir.path(), "boom");
        let rotated = dir.path().join("windocker.log.bak");
        assert!(rotated.is_file());
        assert!(std::fs::metadata(&rotated).unwrap().len() > MAX_LOG_BYTES);
        let current = std::fs::read_to_string(&path).unwrap();
        assert!(current.len() < 4096);
        assert!(current.contains("boom"));
    }

    #[test]
    fn secondary_windows_follow_the_primary_by_identity() {
        let names = [
            ("dock-a".to_owned(), (-1600, 0)),
            ("dock-b".to_owned(), (0, 0)),
            ("dock-c".to_owned(), (1536, 0)),
        ];
        assert_eq!(
            secondary_labels(true, "dock-b", names.clone()),
            HashSet::from(["dock-a".into(), "dock-c".into()])
        );
        assert_eq!(
            secondary_labels(true, "dock-a", names.clone()),
            HashSet::from(["dock-b".into(), "dock-c".into()])
        );
        assert!(secondary_labels(false, "dock-b", names).is_empty());
        assert!(secondary_labels(true, "dock-b", [("dock-b".to_owned(), (0, 0))]).is_empty());
    }

    #[test]
    fn mirrored_display_targets_share_a_single_dock() {
        let mirrored = [
            ("dock-mirror".to_owned(), (0, 0)),
            ("dock-primary".to_owned(), (0, 0)),
            ("dock-extended".to_owned(), (1536, 0)),
            ("dock-extended-mirror".to_owned(), (1536, 0)),
        ];
        assert_eq!(
            secondary_labels(true, "dock-primary", mirrored),
            HashSet::from(["dock-extended".to_owned()])
        );
    }

    #[test]
    fn dock_geometry_respects_work_area_origin_and_per_monitor_dpi() {
        let work = (-1600, 52, 1600, 848);
        assert_eq!(
            dock_rect(work, (400.0, 100.0), 1.5, 8, true),
            (-1100, 64, 600, 150)
        );
        assert_eq!(
            dock_rect(work, (400.0, 100.0), 1.5, 8, false),
            (-1100, 738, 600, 150)
        );
        assert_eq!(
            dock_rect(work, (4000.0, 800.0), 1.5, 8, true),
            (-1600, 52, 1600, 848)
        );
    }

    #[test]
    fn moving_a_pin_keeps_a_pin_added_by_another_window() {
        let mut cfg = Config {
            pins: ["a", "b", "new"]
                .into_iter()
                .map(|id| model::Pin::App { id: id.into() })
                .collect(),
            ..Config::default()
        };
        move_pin_in(&mut cfg, "a", "b").unwrap();
        assert_eq!(
            cfg.pins.iter().map(pin_id).collect::<Vec<_>>(),
            ["b", "a", "new"]
        );
        assert!(move_pin_in(&mut cfg, "a", "missing").is_err());
        assert_eq!(
            cfg.pins.iter().map(pin_id).collect::<Vec<_>>(),
            ["b", "a", "new"]
        );
    }

    #[test]
    fn timer_completion_advances_each_due_timer_only_once() {
        let mut cfg = Config {
            timer_deadline_ms: Some(100),
            pomo_running: true,
            pomo_deadline_ms: Some(100),
            pomo_phase: "break".into(),
            pomo_round: 4,
            ..Config::default()
        };
        assert_eq!(advance_timers(&mut cfg, 99), (false, false));
        assert_eq!(advance_timers(&mut cfg, 100), (true, true));
        assert_eq!(cfg.pomo_phase, "focus");
        assert_eq!(cfg.pomo_round, 1);
        assert_eq!(cfg.timer_deadline_ms, None);
        assert_eq!(cfg.pomo_deadline_ms, None);
        assert_eq!(advance_timers(&mut cfg, 100), (false, false));
    }

    #[test]
    fn stopwatch_and_focus_actions_ignore_duplicate_or_stale_pause_requests() {
        let mut config = Config::default();
        apply_timer_action(&mut config, TimerAction::StopwatchStart, 100).unwrap();
        apply_timer_action(&mut config, TimerAction::StopwatchStart, 200).unwrap();
        apply_timer_action(
            &mut config,
            TimerAction::StopwatchPause { started_ms: 100 },
            400,
        )
        .unwrap();
        apply_timer_action(
            &mut config,
            TimerAction::StopwatchPause { started_ms: 100 },
            500,
        )
        .unwrap();
        assert_eq!(config.stopwatch_accum_ms, 300);

        apply_timer_action(&mut config, TimerAction::FocusStart, 1_000).unwrap();
        let deadline = config.pomo_deadline_ms.unwrap();
        apply_timer_action(
            &mut config,
            TimerAction::FocusPause {
                deadline_ms: deadline,
            },
            2_000,
        )
        .unwrap();
        let remaining = config.pomo_paused_ms.unwrap();
        apply_timer_action(&mut config, TimerAction::FocusStart, 50_000).unwrap();
        assert_eq!(config.pomo_deadline_ms, Some(50_000 + remaining));
        apply_timer_action(
            &mut config,
            TimerAction::FocusPause {
                deadline_ms: deadline,
            },
            51_000,
        )
        .unwrap();
        assert!(config.pomo_running);
        assert_eq!(
            advance_timers(&mut config, 50_000 + remaining),
            (false, true)
        );
        assert_eq!(config.pomo_phase, "break");
    }

    #[test]
    fn screen_time_accumulates_partial_seconds_across_app_switches() {
        let temp = tempfile::tempdir().unwrap();
        let mut screen = ScreenDay::load(temp.path());
        let mut remainder = HashMap::new();
        record_screen_interval(
            &mut screen,
            &mut remainder,
            Some("editor"),
            Duration::from_millis(600),
        );
        record_screen_interval(
            &mut screen,
            &mut remainder,
            Some("browser"),
            Duration::from_millis(500),
        );
        record_screen_interval(
            &mut screen,
            &mut remainder,
            Some("editor"),
            Duration::from_millis(500),
        );
        record_screen_interval(
            &mut screen,
            &mut remainder,
            Some("editor"),
            Duration::from_secs(20),
        );
        assert_eq!(screen.apps.get("editor"), Some(&1));
        assert_eq!(screen.total, 1);
        assert_eq!(remainder.get("browser"), Some(&Duration::from_millis(500)));
    }

    #[test]
    fn stack_access_stays_inside_approved_roots() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path().join("stack");
        std::fs::create_dir(&root).unwrap();
        std::fs::write(root.join("inside.txt"), "inside").unwrap();
        std::fs::write(dir.path().join("outside.txt"), "outside").unwrap();
        let pins = [model::Pin::Folder {
            id: "fixture".into(),
            name: "Stack".into(),
            path: root.to_string_lossy().into_owned(),
        }];
        assert!(resolve_stack_path(&pins, &root.join("inside.txt").to_string_lossy()).is_ok());
        assert!(resolve_stack_path(
            &pins,
            &root.join("..").join("outside.txt").to_string_lossy()
        )
        .is_err());
    }
}
