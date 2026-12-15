use std::sync::atomic::Ordering;
use std::sync::Arc;

use tauri::{AppHandle, Emitter, Manager, State, WebviewWindow};

use super::{clear_preview_for, core_event, dock_windows, place, shell, Core};

pub(crate) const CONTROL: &str = "control";
pub(crate) const SPOTLIGHT: &str = "spotlight";
pub(crate) const WINDOWS_BRIDGE: &str = "windows-bridge";
pub(crate) const ISLAND: &str = "island";

#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct RuntimeState {
    paused: bool,
    shortcut: Option<&'static str>,
    version: &'static str,
}

pub(crate) fn runtime_state(core: &Core) -> RuntimeState {
    RuntimeState {
        paused: core.paused.load(Ordering::Acquire),
        version: env!("CARGO_PKG_VERSION"),
        shortcut: core
            .shortcut
            .lock()
            .unwrap_or_else(|error| error.into_inner())
            .as_ref()
            .map(|shortcut| shortcut.label),
    }
}

fn focus(window: &WebviewWindow) -> Result<(), String> {
    if window.is_minimized().map_err(|error| error.to_string())? {
        window.unminimize().map_err(|error| error.to_string())?;
    }
    window.show().map_err(|error| error.to_string())?;
    window.set_focus().map_err(|error| error.to_string())
}

pub(crate) fn open_control(app: &AppHandle) -> Result<(), String> {
    let core = app.state::<Arc<Core>>();
    let _panels = core
        .panels
        .lock()
        .unwrap_or_else(|error| error.into_inner());
    if !core.running.load(Ordering::Acquire) {
        return Ok(());
    }
    if let Some(window) = app.get_webview_window(CONTROL) {
        return if window.is_visible().map_err(|error| error.to_string())? {
            focus(&window)
        } else {
            Ok(())
        };
    }
    let title = if core.store.snapshot_config().first_launch_complete {
        "Windocker Settings"
    } else {
        "Set up Windocker"
    };
    tauri::WebviewWindowBuilder::new(app, CONTROL, tauri::WebviewUrl::App("index.html".into()))
        .title(title)
        .center()
        .inner_size(760.0, 590.0)
        .min_inner_size(460.0, 430.0)
        .background_color(tauri::window::Color(19, 24, 32, 255))
        .visible(false)
        .build()
        .map(|_| ())
        .map_err(|error| format!("Windocker could not open its settings: {error}"))
}

pub(crate) fn open_spotlight(app: &AppHandle, toggle: bool) -> Result<(), String> {
    let core = app.state::<Arc<Core>>();
    if !core.store.snapshot_config().first_launch_complete {
        return open_control(app);
    }
    let _panels = core
        .panels
        .lock()
        .unwrap_or_else(|error| error.into_inner());
    if !core.running.load(Ordering::Acquire) {
        return Ok(());
    }
    if let Some(window) = app.get_webview_window(SPOTLIGHT) {
        if toggle && window.is_focused().unwrap_or(false) {
            return window.hide().map_err(|error| error.to_string());
        }
        let _ = core_event(&window, "spotlight-reset", ());
        return focus(&window);
    }
    tauri::WebviewWindowBuilder::new(app, SPOTLIGHT, tauri::WebviewUrl::App("index.html".into()))
        .title("Windocker Spotlight")
        .center()
        .inner_size(590.0, 390.0)
        .resizable(false)
        .decorations(false)
        .skip_taskbar(true)
        .always_on_top(true)
        .background_color(tauri::window::Color(19, 24, 32, 255))
        .visible(false)
        .build()
        .map(|_| ())
        .map_err(|error| format!("Windocker could not open Spotlight: {error}"))
}

/// Creates the hidden Dynamic Island window if needed. The window is a
/// FIXED 440x220 surface: the frontend animates the pill inside it instead
/// of resizing the native window per state change. It stays hidden until
/// its frontend reports live activities via `fit_island`; placement and
/// visibility are then driven by `place_island` in lib.rs. Creation is
/// lazy (on first enabled placement), not at startup.
pub(crate) fn ensure_island_window(app: &AppHandle) -> Result<(), String> {
    if app.get_webview_window(ISLAND).is_some() {
        return Ok(());
    }
    tauri::WebviewWindowBuilder::new(app, ISLAND, tauri::WebviewUrl::App("index.html".into()))
        .title("Windocker Dynamic Island")
        .inner_size(440.0, 220.0)
        .resizable(false)
        .decorations(false)
        .shadow(false)
        .transparent(true)
        .background_color(tauri::window::Color(0, 0, 0, 0))
        .skip_taskbar(true)
        .always_on_top(true)
        .focusable(false)
        .visible(false)
        .build()
        .map(|_| ())
        .map_err(|error| format!("Windocker could not create the Dynamic Island: {error}"))
}

pub(crate) fn open_background(
    app: &AppHandle,
    open: impl FnOnce(&AppHandle) -> Result<(), String> + Send + 'static,
) {
    // WebView2 can deadlock when a new window is built inside a native event callback.
    let handle = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        if let Err(error) = open(&handle) {
            if let Some(core) = handle.try_state::<Arc<Core>>() {
                super::log_error(&core, "could not open desktop panel", &error);
            }
        }
    });
}

pub(crate) fn restore_or_reveal(app: &AppHandle) {
    let Some(core) = app.try_state::<Arc<Core>>() else {
        return;
    };
    if !core.store.snapshot_config().first_launch_complete {
        open_background(app, open_control);
        return;
    }
    change_pause(app, &core, false);
    super::show_primary_dock(app);
}

pub(crate) fn change_pause(app: &AppHandle, core: &Core, paused: bool) {
    if !core.running.load(Ordering::Acquire)
        || !core.store.snapshot_config().first_launch_complete
        || core.paused.swap(paused, Ordering::AcqRel) == paused
    {
        return;
    }
    if paused {
        for window in dock_windows(app) {
            clear_preview_for(core, window.label());
            let _ = window.hide();
        }
        shell::restore_taskbar();
    } else {
        {
            let mut placements = core
                .placements
                .lock()
                .unwrap_or_else(|error| error.into_inner());
            let reveal_until = std::time::Instant::now() + std::time::Duration::from_secs(3);
            for placement in placements.values_mut() {
                placement.collapsed = false;
                placement.reveal_until = Some(reveal_until);
                placement.applied_bounds = None;
            }
        }
        for window in dock_windows(app) {
            place(core, &window);
        }
        super::apply_taskbar(core);
    }
    super::place_island(app, core);
    let _ = app.emit("runtime-state", runtime_state(core));
    if let Some(tray) = app.tray_by_id("windocker") {
        let _ = tray.set_tooltip(Some(if paused {
            "Windocker · Dock paused"
        } else {
            "Windocker"
        }));
    }
}

pub(crate) fn request_quit(app: &AppHandle) {
    if let Some(core) = app.try_state::<Arc<Core>>() {
        if !core.running.swap(false, Ordering::AcqRel) {
            return;
        }
        for window in app.webview_windows().into_values() {
            let _ = window.hide();
        }
    }
    shell::restore_taskbar();
    app.exit(0);
}

#[tauri::command]
pub(crate) fn auxiliary_ready(window: WebviewWindow) -> Result<(), String> {
    if !matches!(window.label(), CONTROL | SPOTLIGHT | WINDOWS_BRIDGE) {
        return Err("This window cannot be activated as a panel.".into());
    }
    focus(&window)
}

#[tauri::command]
pub(crate) fn close_auxiliary(window: WebviewWindow) -> Result<(), String> {
    match window.label() {
        CONTROL | WINDOWS_BRIDGE => window.close(),
        SPOTLIGHT => window.hide(),
        _ => return Err("This window cannot be closed as a panel.".into()),
    }
    .map_err(|error| error.to_string())
}

#[tauri::command]
pub(crate) fn set_dock_paused(
    app: AppHandle,
    core: State<Arc<Core>>,
    paused: bool,
) -> RuntimeState {
    change_pause(&app, &core, paused);
    runtime_state(&core)
}

#[tauri::command]
pub(crate) async fn show_spotlight(app: AppHandle) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || open_spotlight(&app, false))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
pub(crate) async fn show_windows_bridge(app: AppHandle) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let core = app.state::<Arc<Core>>();
        let _panels = core
            .panels
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        if !core.running.load(Ordering::Acquire)
            || !core.store.snapshot_config().first_launch_complete
        {
            return Ok(());
        }
        if let Some(window) = app.get_webview_window(WINDOWS_BRIDGE) {
            return if window.is_visible().map_err(|error| error.to_string())? {
                focus(&window)
            } else {
                Ok(())
            };
        }
        tauri::WebviewWindowBuilder::new(
            &app,
            WINDOWS_BRIDGE,
            tauri::WebviewUrl::App("index.html".into()),
        )
        .title("Windocker Windows bridge")
        .center()
        .inner_size(560.0, 530.0)
        .min_inner_size(360.0, 370.0)
        .background_color(tauri::window::Color(16, 21, 38, 255))
        .visible(false)
        .build()
        .map(|_| ())
        .map_err(|error| format!("Windocker could not open the Windows bridge: {error}"))
    })
    .await
    .map_err(|error| error.to_string())?
}
