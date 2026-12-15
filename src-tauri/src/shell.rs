use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use windows::core::{BOOL, PCWSTR};
use windows::Win32::Foundation::{HWND, LPARAM, POINT, RECT, WIN32_ERROR, WPARAM};
use windows::Win32::Graphics::Dwm::{
    DwmRegisterThumbnail, DwmUnregisterThumbnail, DwmUpdateThumbnailProperties,
    DWM_THUMBNAIL_PROPERTIES, DWM_TNP_OPACITY, DWM_TNP_RECTDESTINATION, DWM_TNP_VISIBLE,
};
use windows::Win32::Graphics::Gdi::{
    BitBlt, CreateCompatibleBitmap, CreateCompatibleDC, CreateRoundRectRgn, DeleteDC, DeleteObject,
    GetDC, GetDIBits, RedrawWindow, ReleaseDC, SelectObject, SetWindowRgn, BITMAPINFO,
    BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS, HBITMAP, HDC, HRGN, RDW_ALLCHILDREN, RDW_ERASE,
    RDW_INVALIDATE, RDW_UPDATENOW, RGN_OR, SRCCOPY,
};
use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
use windows::Win32::Media::Audio::{
    eCapture, eMultimedia, eRender, IMMDeviceEnumerator, MMDeviceEnumerator,
};
use windows::Win32::System::Com::{CoCreateInstance, CLSCTX_ALL};
use windows::Win32::System::Diagnostics::Debug::MessageBeep;
use windows::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};
use windows::Win32::System::Registry::{
    RegCloseKey, RegCreateKeyExW, RegOpenKeyExW, RegQueryValueExW, RegSetValueExW, HKEY,
    HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_READ, KEY_SET_VALUE, REG_DWORD,
    REG_OPTION_NON_VOLATILE, REG_SZ,
};
use windows::Win32::UI::Input::KeyboardAndMouse::{keybd_event, KEYEVENTF_KEYUP, VK_LWIN};
use windows::Win32::UI::Shell::{
    SHEmptyRecycleBinW, SHQueryRecycleBinW, ShellExecuteW, APPBARDATA, SHERB_NOPROGRESSUI,
    SHQUERYRBINFO,
};
use windows::Win32::UI::WindowsAndMessaging::{
    FindWindowExW, FindWindowW, GetForegroundWindow, GetSystemMetrics, GetWindowLongPtrW,
    GetWindowRect, IsWindowVisible, SendMessageTimeoutW, SetWindowPos, SystemParametersInfoW,
    GWL_STYLE, HWND_BROADCAST, HWND_TOPMOST, MB_OK, SMTO_ABORTIFHUNG, SM_CXVIRTUALSCREEN,
    SM_CYVIRTUALSCREEN, SM_XVIRTUALSCREEN, SM_YVIRTUALSCREEN, SPIF_SENDCHANGE, SPIF_UPDATEINIFILE,
    SPI_SETDESKWALLPAPER, SWP_NOACTIVATE, SWP_NOREDRAW, SWP_SHOWWINDOW, SW_HIDE, SW_SHOWNORMAL,
    WM_SETTINGCHANGE, WS_CAPTION,
};

const ABM_GETSTATE: u32 = 4;
const ABM_SETSTATE: u32 = 10;
const ABS_AUTOHIDE: isize = 1;
const WCA_ACCENT_POLICY: u32 = 19;
const ACCENT_DISABLED: u32 = 0;
const ACCENT_ENABLE_ACRYLICBLURBEHIND: u32 = 4;

#[repr(C)]
struct AccentPolicy {
    accent_state: u32,
    accent_flags: u32,
    gradient_color: u32,
    animation_id: u32,
}

#[repr(C)]
struct WindowCompositionAttributeData {
    attribute: u32,
    data: *mut std::ffi::c_void,
    size_of_data: usize,
}

type SetWindowCompositionAttributeFn =
    unsafe extern "system" fn(HWND, *mut WindowCompositionAttributeData) -> BOOL;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum TaskbarMode {
    Untouched,
    AutoHide,
    Hidden,
}

impl TaskbarMode {
    pub fn parse(value: &str) -> Self {
        match value {
            "hidden" => Self::Hidden,
            "untouched" => Self::Untouched,
            _ => Self::AutoHide,
        }
    }

    fn as_str(self) -> &'static str {
        match self {
            Self::Untouched => "untouched",
            Self::AutoHide => "autohide",
            Self::Hidden => "hidden",
        }
    }
}

struct TaskbarBackup {
    mode: TaskbarMode,
    appbar_state: Option<isize>,
    windows: Vec<(isize, bool)>,
}

static BACKUP: std::sync::Mutex<TaskbarBackup> = std::sync::Mutex::new(TaskbarBackup {
    mode: TaskbarMode::Untouched,
    appbar_state: None,
    windows: Vec::new(),
});

#[derive(Serialize, Deserialize)]
struct PersistedTaskbar {
    mode: String,
    appbar_state: Option<isize>,
    windows: Vec<(isize, bool)>,
}

static TASKBAR_STATE_DIR: std::sync::Mutex<Option<PathBuf>> = std::sync::Mutex::new(None);

fn taskbar_state_path(dir: &Path) -> PathBuf {
    dir.join("taskbar-backup.json")
}

fn write_persisted_taskbar(dir: &Path, backup: &TaskbarBackup) {
    let path = taskbar_state_path(dir);
    if backup.mode == TaskbarMode::Untouched
        && backup.appbar_state.is_none()
        && backup.windows.is_empty()
    {
        let _ = std::fs::remove_file(path);
        return;
    }
    let persisted = PersistedTaskbar {
        mode: backup.mode.as_str().to_string(),
        appbar_state: backup.appbar_state,
        windows: backup.windows.clone(),
    };
    if let Ok(bytes) = serde_json::to_vec(&persisted) {
        let _ = crate::config::atomic_write(&path, &bytes);
    }
}

fn read_persisted_taskbar(dir: &Path) -> Option<TaskbarBackup> {
    let persisted: PersistedTaskbar =
        serde_json::from_slice(&std::fs::read(taskbar_state_path(dir)).ok()?).ok()?;
    Some(TaskbarBackup {
        mode: TaskbarMode::parse(&persisted.mode),
        appbar_state: persisted.appbar_state,
        windows: persisted.windows,
    })
}

fn persist_taskbar_backup(backup: &TaskbarBackup) {
    let dir = TASKBAR_STATE_DIR
        .lock()
        .unwrap_or_else(|error| error.into_inner())
        .clone();
    if let Some(dir) = dir {
        write_persisted_taskbar(&dir, backup);
    }
}

/// Adopts the taskbar baseline saved by a previous run. Without this, being
/// killed while the taskbar is hidden lost the original visibility (the tray
/// stayed hidden in Explorer, and a relaunch in hidden mode would have saved
/// the already-hidden tray as the "original" state to restore to).
pub fn init_taskbar_backup(dir: PathBuf) {
    let persisted = read_persisted_taskbar(&dir);
    *TASKBAR_STATE_DIR
        .lock()
        .unwrap_or_else(|error| error.into_inner()) = Some(dir);
    if let Some(saved) = persisted {
        let mut backup = BACKUP.lock().unwrap_or_else(|error| error.into_inner());
        if backup.mode == TaskbarMode::Untouched
            && backup.appbar_state.is_none()
            && backup.windows.is_empty()
        {
            *backup = saved;
        }
    }
}

fn tray_windows() -> Vec<HWND> {
    let mut out = Vec::new();
    unsafe {
        if let Ok(hwnd) = FindWindowW(windows::core::w!("Shell_TrayWnd"), None) {
            if !hwnd.is_invalid() {
                out.push(hwnd);
            }
        }
        let mut after = HWND::default();
        loop {
            match FindWindowExW(
                None,
                Some(after),
                windows::core::w!("Shell_SecondaryTrayWnd"),
                None,
            ) {
                Ok(hwnd) if !hwnd.is_invalid() => {
                    out.push(hwnd);
                    after = hwnd;
                }
                _ => break,
            }
        }
    }
    out
}

fn appbar_state(message: u32, hwnd: HWND, state: isize) -> isize {
    let mut data = APPBARDATA {
        cbSize: std::mem::size_of::<APPBARDATA>() as u32,
        hWnd: hwnd,
        lParam: LPARAM(state),
        ..Default::default()
    };
    unsafe { windows::Win32::UI::Shell::SHAppBarMessage(message, &mut data) as isize }
}

fn queue_taskbar_visibility(hwnd: HWND, visible: bool) {
    use windows::Win32::UI::WindowsAndMessaging::{ShowWindowAsync, SW_SHOWNA};
    let _ = unsafe { ShowWindowAsync(hwnd, if visible { SW_SHOWNA } else { SW_HIDE }) };
}

fn taskbar_visibility(hwnd: HWND, visible: bool) {
    if unsafe { IsWindowVisible(hwnd) }.as_bool() != visible {
        queue_taskbar_visibility(hwnd, visible);
    }
}

fn restore_tray_windows(trays: &[HWND], saved_windows: &[(isize, bool)]) {
    let saved: Vec<_> = trays
        .iter()
        .filter_map(|hwnd| {
            saved_windows
                .iter()
                .find(|(id, _)| *id == hwnd.0 as isize)
                .map(|(_, visible)| (*hwnd, *visible))
        })
        .collect();
    if saved.is_empty() {
        return;
    }
    // Explorer may still have a hide request queued during its appbar transition.
    for (hwnd, visible) in &saved {
        queue_taskbar_visibility(*hwnd, *visible);
    }
    let mut consecutive_matches = 0;
    for _ in 0..10 {
        std::thread::sleep(std::time::Duration::from_millis(60));
        let mut all_restored = true;
        for (hwnd, visible) in &saved {
            if unsafe { IsWindowVisible(*hwnd) }.as_bool() != *visible {
                queue_taskbar_visibility(*hwnd, *visible);
                all_restored = false;
            }
        }
        consecutive_matches = if all_restored {
            consecutive_matches + 1
        } else {
            0
        };
        if consecutive_matches == 2 {
            return;
        }
    }
}

fn update_taskbar(backup: &mut TaskbarBackup, mode: TaskbarMode) {
    let trays = tray_windows();
    let primary = unsafe { FindWindowW(windows::core::w!("Shell_TrayWnd"), None) }.ok();
    if mode == TaskbarMode::Untouched {
        if let (Some(hwnd), Some(state)) = (primary, backup.appbar_state.take()) {
            appbar_state(ABM_SETSTATE, hwnd, state);
        }
        restore_tray_windows(&trays, &backup.windows);
        backup.windows.clear();
        backup.mode = mode;
        persist_taskbar_backup(backup);
        return;
    }

    backup
        .windows
        .retain(|(saved, _)| trays.iter().any(|hwnd| *saved == hwnd.0 as isize));
    for hwnd in &trays {
        let id = hwnd.0 as isize;
        if !backup.windows.iter().any(|(saved, _)| *saved == id) {
            backup
                .windows
                .push((id, unsafe { IsWindowVisible(*hwnd) }.as_bool()));
        }
    }
    let mut primary_current = None;
    if let Some(hwnd) = primary {
        let current = appbar_state(ABM_GETSTATE, hwnd, 0);
        backup.appbar_state.get_or_insert(current);
        primary_current = Some(current);
    }
    // Write-ahead: persist the ORIGINAL visibility/appbar baseline BEFORE
    // changing anything in Explorer. If this process is killed or aborts
    // mid-change, the next launch adopts this file (init_taskbar_backup)
    // and can restore the pre-Windocker state; persisting afterwards
    // (the previous order) lost the baseline in exactly that window.
    backup.mode = mode;
    persist_taskbar_backup(backup);
    if let (Some(hwnd), Some(current)) = (primary, primary_current) {
        if current & ABS_AUTOHIDE == 0 {
            appbar_state(ABM_SETSTATE, hwnd, current | ABS_AUTOHIDE);
        }
    }
    for hwnd in trays {
        taskbar_visibility(hwnd, mode == TaskbarMode::AutoHide);
    }
}

pub fn apply_taskbar(mode: TaskbarMode) {
    let mut backup = BACKUP.lock().unwrap_or_else(|e| e.into_inner());
    if mode != TaskbarMode::Untouched || backup.mode != TaskbarMode::Untouched {
        update_taskbar(&mut backup, mode);
    }
}

pub fn restore_taskbar() {
    apply_taskbar(TaskbarMode::Untouched);
}

/// Best-effort restore for the panic hook: try-lock only, never blocks. If
/// the panicking thread itself held BACKUP, locking would deadlock instead
/// of aborting; skipping is safe because the write-ahead persisted backup
/// lets the next launch adopt and restore the baseline.
pub fn restore_taskbar_best_effort() {
    if let Ok(mut backup) = BACKUP.try_lock() {
        if backup.mode != TaskbarMode::Untouched {
            update_taskbar(&mut backup, TaskbarMode::Untouched);
        }
    }
}

pub fn ensure_taskbar_hidden() {
    let mut backup = BACKUP.lock().unwrap_or_else(|e| e.into_inner());
    if backup.mode == TaskbarMode::Hidden {
        update_taskbar(&mut backup, TaskbarMode::Hidden);
    }
}

pub fn set_acrylic(hwnd: HWND, enabled: bool, dark: bool) {
    unsafe {
        let Ok(module) = windows::Win32::System::LibraryLoader::GetModuleHandleW(
            windows::core::w!("user32.dll"),
        ) else {
            return;
        };
        let Some(symbol) = windows::Win32::System::LibraryLoader::GetProcAddress(
            module,
            windows::core::s!("SetWindowCompositionAttribute"),
        ) else {
            return;
        };
        let set: SetWindowCompositionAttributeFn = std::mem::transmute(symbol);
        let color = if dark { 0x99121418 } else { 0x88FFFFFF };
        let mut policy = AccentPolicy {
            accent_state: if enabled {
                ACCENT_ENABLE_ACRYLICBLURBEHIND
            } else {
                ACCENT_DISABLED
            },
            accent_flags: 2,
            gradient_color: color,
            animation_id: 0,
        };
        let mut data = WindowCompositionAttributeData {
            attribute: WCA_ACCENT_POLICY,
            data: &mut policy as *mut _ as *mut _,
            size_of_data: std::mem::size_of::<AccentPolicy>(),
        };
        let _ = set(hwnd, &mut data);
    }
}

pub type WindowRegion = (i32, i32, i32, i32, i32);

pub fn set_round_regions(hwnd: HWND, rects: &[WindowRegion]) {
    unsafe {
        if rects.is_empty() {
            let _ = SetWindowRgn(hwnd, None, true);
            return;
        }
        let mut combined: Option<HRGN> = None;
        for (x, y, w, h, r) in rects {
            if *w < 2 || *h < 2 {
                continue;
            }
            let radius = (*r).max(0);
            let rgn = CreateRoundRectRgn(*x, *y, x + w + 1, y + h + 1, radius * 2, radius * 2);
            if rgn.is_invalid() {
                continue;
            }
            combined = Some(match combined {
                None => rgn,
                Some(prev) => {
                    let dest = CreateRoundRectRgn(0, 0, 1, 1, 0, 0);
                    let combined = !dest.is_invalid()
                        && windows::Win32::Graphics::Gdi::CombineRgn(
                            Some(dest),
                            Some(prev),
                            Some(rgn),
                            RGN_OR,
                        )
                        .0 != windows::Win32::Graphics::Gdi::ERROR;
                    let _ = DeleteObject(rgn.into());
                    if combined {
                        let _ = DeleteObject(prev.into());
                        dest
                    } else {
                        if !dest.is_invalid() {
                            let _ = DeleteObject(dest.into());
                        }
                        prev
                    }
                }
            });
        }
        if let Some(rgn) = combined {
            if SetWindowRgn(hwnd, Some(rgn), true) == 0 {
                let _ = DeleteObject(rgn.into());
            }
        }
    }
}

pub fn place_window(hwnd: HWND, x: i32, y: i32, w: i32, h: i32) {
    unsafe {
        // SWP_NOREDRAW defers painting until the RedrawWindow below, so the
        // window never presents the blank/white frame Win32 otherwise
        // erases to while a resized topmost dock settles (the flash seen
        // whenever fit_window grows/shrinks the dock window).
        let _ = SetWindowPos(
            hwnd,
            Some(HWND_TOPMOST),
            x,
            y,
            w.max(40),
            h.max(24),
            SWP_NOACTIVATE | SWP_SHOWWINDOW | SWP_NOREDRAW,
        );
        let _ = RedrawWindow(
            Some(hwnd),
            None,
            None,
            RDW_INVALIDATE | RDW_ERASE | RDW_UPDATENOW | RDW_ALLCHILDREN,
        );
    }
}

pub fn foreground_hwnd() -> i64 {
    unsafe { GetForegroundWindow().0 as i64 }
}

pub fn foreground_fullscreen_monitor() -> Option<isize> {
    unsafe {
        let hwnd = GetForegroundWindow();
        if hwnd.is_invalid() {
            return None;
        }
        let mut class = [0u16; 64];
        let n = windows::Win32::UI::WindowsAndMessaging::GetClassNameW(hwnd, &mut class);
        let class_name = String::from_utf16_lossy(&class[..n as usize]);
        if matches!(
            class_name.as_str(),
            "Shell_TrayWnd"
                | "Shell_SecondaryTrayWnd"
                | "Progman"
                | "WorkerW"
                | "Windows.UI.Core.CoreWindow"
        ) {
            return None;
        }
        let mut rect = RECT::default();
        if GetWindowRect(hwnd, &mut rect).is_err() {
            return None;
        }
        let monitor = windows::Win32::Graphics::Gdi::MonitorFromWindow(
            hwnd,
            windows::Win32::Graphics::Gdi::MONITOR_DEFAULTTONEAREST,
        );
        let mut info = windows::Win32::Graphics::Gdi::MONITORINFO {
            cbSize: std::mem::size_of::<windows::Win32::Graphics::Gdi::MONITORINFO>() as u32,
            ..Default::default()
        };
        if !windows::Win32::Graphics::Gdi::GetMonitorInfoW(monitor, &mut info).as_bool() {
            return None;
        }
        let area = info.rcMonitor;
        let covers = rect.left <= area.left + 4
            && rect.top <= area.top + 4
            && rect.right >= area.right - 4
            && rect.bottom >= area.bottom - 4;
        if !covers {
            return None;
        }
        let style = GetWindowLongPtrW(hwnd, GWL_STYLE) as u32;
        if style & WS_CAPTION.0 == 0 {
            Some(monitor.0 as isize)
        } else {
            None
        }
    }
}

pub fn monitor_handle_at(x: i32, y: i32) -> isize {
    unsafe {
        windows::Win32::Graphics::Gdi::MonitorFromPoint(
            POINT { x, y },
            windows::Win32::Graphics::Gdi::MONITOR_DEFAULTTONEAREST,
        )
        .0 as isize
    }
}

pub fn cursor_pos() -> (i32, i32) {
    unsafe {
        let mut pt = POINT::default();
        let _ = windows::Win32::UI::WindowsAndMessaging::GetCursorPos(&mut pt);
        (pt.x, pt.y)
    }
}

pub fn beep() {
    unsafe {
        let _ = MessageBeep(MB_OK);
    }
}

pub fn open_start_menu() {
    unsafe {
        keybd_event(
            VK_LWIN.0 as u8,
            0,
            windows::Win32::UI::Input::KeyboardAndMouse::KEYBD_EVENT_FLAGS(0),
            0,
        );
        keybd_event(VK_LWIN.0 as u8, 0, KEYEVENTF_KEYUP, 0);
    }
}

pub fn show_desktop() {
    unsafe {
        keybd_event(
            VK_LWIN.0 as u8,
            0,
            windows::Win32::UI::Input::KeyboardAndMouse::KEYBD_EVENT_FLAGS(0),
            0,
        );
        keybd_event(
            b'D',
            0,
            windows::Win32::UI::Input::KeyboardAndMouse::KEYBD_EVENT_FLAGS(0),
            0,
        );
        keybd_event(b'D', 0, KEYEVENTF_KEYUP, 0);
        keybd_event(VK_LWIN.0 as u8, 0, KEYEVENTF_KEYUP, 0);
    }
}

pub fn lock_screen() -> Result<(), String> {
    unsafe { windows::Win32::System::Shutdown::LockWorkStation() }
        .map_err(|error| format!("Windows could not lock the workstation: {error}"))
}

fn shell_path(path: &str) -> std::borrow::Cow<'_, str> {
    if path.encode_utf16().count() >= 260 {
        return path.into();
    }
    if let Some(network) = path.strip_prefix(r"\\?\UNC\") {
        return format!(r"\\{network}").into();
    }
    path.strip_prefix(r"\\?\").unwrap_or(path).into()
}

pub fn open_path(path: &str) -> Result<(), String> {
    if path.trim().is_empty() || path.contains('\0') {
        return Err("A valid application, path, or URL is required.".into());
    }
    let wide: Vec<u16> = shell_path(path)
        .encode_utf16()
        .chain(std::iter::once(0))
        .collect();
    let outcome = unsafe {
        ShellExecuteW(
            None,
            windows::core::w!("open"),
            PCWSTR(wide.as_ptr()),
            None,
            None,
            SW_SHOWNORMAL,
        )
    };
    let code = outcome.0 as isize;
    if code > 32 {
        Ok(())
    } else {
        let reason = match code {
            2 | 3 => "the file or location could not be found",
            5 => "access was denied",
            31 => "no application is associated with this item",
            _ => "the Windows shell rejected the request",
        };
        Err(format!(
            "Could not open this item because {reason} (error {code})."
        ))
    }
}

pub fn open_url(url: &str) -> Result<(), String> {
    open_path(url)
}

pub fn reveal_path(path: &str) -> Result<(), String> {
    use windows::Win32::System::Com::{
        CoInitializeEx, CoTaskMemFree, CoUninitialize, COINIT_APARTMENTTHREADED,
    };
    use windows::Win32::UI::Shell::{SHOpenFolderAndSelectItems, SHParseDisplayName};
    if path.contains('\0') {
        return Err("The selected path is invalid.".into());
    }
    let wide: Vec<u16> = shell_path(path)
        .encode_utf16()
        .chain(std::iter::once(0))
        .collect();
    unsafe {
        let initialized = CoInitializeEx(None, COINIT_APARTMENTTHREADED).is_ok();
        let mut item = std::ptr::null_mut();
        let result = SHParseDisplayName(PCWSTR(wide.as_ptr()), None, &mut item, 0, None)
            .and_then(|_| SHOpenFolderAndSelectItems(item, None, 0));
        CoTaskMemFree(Some(item.cast()));
        if initialized {
            CoUninitialize();
        }
        result.map_err(|error| format!("Windows could not reveal the selected item: {error}"))
    }
}

pub fn known_folder(name: &str) -> Result<PathBuf, String> {
    use windows::Win32::System::Com::CoTaskMemFree;
    use windows::Win32::UI::Shell::{
        FOLDERID_Desktop, FOLDERID_Documents, FOLDERID_Downloads, FOLDERID_Pictures,
        SHGetKnownFolderPath, KF_FLAG_DEFAULT,
    };
    let id = match name.to_ascii_lowercase().as_str() {
        "desktop" => FOLDERID_Desktop,
        "documents" => FOLDERID_Documents,
        "downloads" => FOLDERID_Downloads,
        "pictures" => FOLDERID_Pictures,
        _ => return Err("That Windows folder is unavailable.".into()),
    };
    unsafe {
        let native = SHGetKnownFolderPath(&id, KF_FLAG_DEFAULT, None)
            .map_err(|error| format!("Windows could not resolve the selected folder: {error}"))?;
        let result = native.to_string().map(PathBuf::from);
        CoTaskMemFree(Some(native.0.cast()));
        result.map_err(|_| "Windows returned an invalid folder path.".into())
    }
}

pub fn recycle() -> (u64, u64) {
    unsafe {
        let mut info = SHQUERYRBINFO {
            cbSize: std::mem::size_of::<SHQUERYRBINFO>() as u32,
            ..Default::default()
        };
        if SHQueryRecycleBinW(None, &mut info).is_ok() {
            return (info.i64NumItems.max(0) as u64, info.i64Size.max(0) as u64);
        }
    }
    (0, 0)
}

pub fn empty_recycle() -> Result<(), String> {
    unsafe { SHEmptyRecycleBinW(None, None, SHERB_NOPROGRESSUI).map_err(|e| e.to_string()) }
}

fn open_key(write: bool) -> Result<HKEY, String> {
    unsafe {
        let mut key = HKEY::default();
        reg_ok(RegCreateKeyExW(
            HKEY_CURRENT_USER,
            windows::core::w!("Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize"),
            None,
            None,
            REG_OPTION_NON_VOLATILE,
            if write {
                KEY_READ | KEY_SET_VALUE
            } else {
                KEY_READ
            },
            None,
            &mut key,
            None,
        ))?;
        Ok(key)
    }
}

pub fn light_theme() -> bool {
    unsafe {
        let Ok(key) = open_key(false) else {
            return false;
        };
        let mut data = [0u8; 4];
        let mut size = data.len() as u32;
        let mut kind = REG_DWORD;
        let ok = RegQueryValueExW(
            key,
            windows::core::w!("AppsUseLightTheme"),
            None,
            Some(&mut kind),
            Some(data.as_mut_ptr()),
            Some(&mut size),
        );
        let _ = RegCloseKey(key);
        ok.0 == 0 && u32::from_ne_bytes(data) == 1
    }
}

pub fn set_light_theme(light: bool) -> Result<(), String> {
    unsafe {
        let key = open_key(true)?;
        let value = u32::from(light).to_ne_bytes();
        let r1 = RegSetValueExW(
            key,
            windows::core::w!("AppsUseLightTheme"),
            None,
            REG_DWORD,
            Some(&value),
        );
        let r2 = RegSetValueExW(
            key,
            windows::core::w!("SystemUsesLightTheme"),
            None,
            REG_DWORD,
            Some(&value),
        );
        let _ = RegCloseKey(key);
        reg_ok(r1)?;
        reg_ok(r2)?;
        let wide: Vec<u16> = "ImmersiveColorSet"
            .encode_utf16()
            .chain(std::iter::once(0))
            .collect();
        let _ = SendMessageTimeoutW(
            HWND_BROADCAST,
            WM_SETTINGCHANGE,
            WPARAM(0),
            LPARAM(wide.as_ptr() as isize),
            SMTO_ABORTIFHUNG,
            200,
            None,
        );
        Ok(())
    }
}

pub fn toasts_enabled() -> Option<bool> {
    unsafe {
        let mut key = HKEY::default();
        if RegOpenKeyExW(
            HKEY_CURRENT_USER,
            windows::core::w!("Software\\Microsoft\\Windows\\CurrentVersion\\PushNotifications"),
            None,
            KEY_READ,
            &mut key,
        )
        .0 != 0
        {
            return None;
        }
        let mut data = [0u8; 4];
        let mut size = 4u32;
        let mut kind = REG_DWORD;
        let ok = RegQueryValueExW(
            key,
            windows::core::w!("ToastEnabled"),
            None,
            Some(&mut kind),
            Some(data.as_mut_ptr()),
            Some(&mut size),
        );
        let _ = RegCloseKey(key);
        if ok.0 == 0 {
            Some(u32::from_ne_bytes(data) != 0)
        } else {
            Some(true)
        }
    }
}

pub fn set_toasts_enabled(enabled: bool) -> Result<(), String> {
    unsafe {
        let mut key = HKEY::default();
        reg_ok(RegCreateKeyExW(
            HKEY_CURRENT_USER,
            windows::core::w!("Software\\Microsoft\\Windows\\CurrentVersion\\PushNotifications"),
            None,
            None,
            REG_OPTION_NON_VOLATILE,
            KEY_SET_VALUE,
            None,
            &mut key,
            None,
        ))?;
        let value = u32::from(enabled).to_ne_bytes();
        let result = RegSetValueExW(
            key,
            windows::core::w!("ToastEnabled"),
            None,
            REG_DWORD,
            Some(&value),
        );
        let _ = RegCloseKey(key);
        reg_ok(result)
    }
}

fn read_reg_string(root: HKEY, subkey: &str, value_name: &str) -> Option<String> {
    unsafe {
        let wide_sub: Vec<u16> = subkey.encode_utf16().chain(std::iter::once(0)).collect();
        let wide_val: Vec<u16> = value_name
            .encode_utf16()
            .chain(std::iter::once(0))
            .collect();
        let mut key = HKEY::default();
        if RegOpenKeyExW(root, PCWSTR(wide_sub.as_ptr()), None, KEY_READ, &mut key).0 != 0 {
            return None;
        }
        let mut kind = REG_SZ;
        let mut size = 0u32;
        let _ = RegQueryValueExW(
            key,
            PCWSTR(wide_val.as_ptr()),
            None,
            Some(&mut kind),
            None,
            Some(&mut size),
        );
        if size == 0 || size > 4096 {
            let _ = RegCloseKey(key);
            return None;
        }
        let mut buf = vec![0u16; (size as usize).div_ceil(2)];
        let ok = RegQueryValueExW(
            key,
            PCWSTR(wide_val.as_ptr()),
            None,
            Some(&mut kind),
            Some(buf.as_mut_ptr() as *mut u8),
            Some(&mut size),
        );
        let _ = RegCloseKey(key);
        if ok.0 != 0 {
            return None;
        }
        let end = buf.iter().position(|c| *c == 0).unwrap_or(buf.len());
        let s = String::from_utf16_lossy(&buf[..end]).trim().to_string();
        if s.is_empty() {
            None
        } else {
            Some(s)
        }
    }
}

pub fn current_wallpaper_path() -> Option<String> {
    read_reg_string(HKEY_CURRENT_USER, "Control Panel\\Desktop", "WallPaper")
}

pub fn set_wallpaper(path: &str) -> Result<(), String> {
    if !std::path::Path::new(path).exists() {
        return Err("Wallpaper file was not found.".into());
    }
    let wide: Vec<u16> = path.encode_utf16().chain(std::iter::once(0)).collect();
    unsafe {
        SystemParametersInfoW(
            SPI_SETDESKWALLPAPER,
            0,
            Some(wide.as_ptr() as *mut _),
            SPIF_UPDATEINIFILE | SPIF_SENDCHANGE,
        )
        .map_err(|e| e.to_string())
    }
}

pub fn thumbnail_data_url(path: &str, size: u32) -> Option<String> {
    let file = std::fs::File::open(path).ok()?;
    if file.metadata().ok()?.len() > 64 * 1024 * 1024 {
        return None;
    }
    let mut reader = image::ImageReader::new(std::io::BufReader::new(file))
        .with_guessed_format()
        .ok()?;
    let mut limits = image::Limits::default();
    limits.max_image_width = Some(8192);
    limits.max_image_height = Some(8192);
    limits.max_alloc = Some(128 * 1024 * 1024);
    reader.limits(limits.clone());
    // Apply EXIF orientation explicitly: decode() does not auto-rotate, so
    // phone photos stored sideways would be cropped on the wrong axis.
    let mut decoder = reader.into_decoder().ok()?;
    use image::ImageDecoder;
    let orientation = decoder.orientation().ok()?;
    let mut reserve = limits;
    reserve.reserve(decoder.total_bytes()).ok()?;
    let mut img = image::DynamicImage::from_decoder(decoder).ok()?;
    img.apply_orientation(orientation);
    let thumb = img.resize_to_fill(size, size, image::imageops::FilterType::Triangle);
    let mut bytes = Vec::new();
    thumb
        .write_to(
            &mut std::io::Cursor::new(&mut bytes),
            image::ImageFormat::Png,
        )
        .ok()?;
    use base64::Engine;
    Some(format!(
        "data:image/png;base64,{}",
        base64::engine::general_purpose::STANDARD.encode(bytes)
    ))
}

pub fn list_wallpapers() -> Vec<(String, String)> {
    let mut dirs = Vec::new();
    if let Some(windows_dir) = std::env::var_os("SystemRoot") {
        dirs.push(PathBuf::from(windows_dir).join("Web").join("Wallpaper"));
    }
    if let Ok(pics) = known_folder("pictures") {
        dirs.push(pics.join("Wallpapers"));
        dirs.push(pics);
    }
    let mut out = Vec::new();
    fn collect(dir: &std::path::Path, out: &mut Vec<(String, String)>, depth: u8) {
        if depth > 2 || out.len() >= 18 {
            return;
        }
        let Ok(rd) = std::fs::read_dir(dir) else {
            return;
        };
        for entry in rd.flatten() {
            let p = entry.path();
            if p.is_dir() {
                collect(&p, out, depth + 1);
                continue;
            }
            let ext = p
                .extension()
                .and_then(|e| e.to_str())
                .unwrap_or("")
                .to_lowercase();
            if matches!(ext.as_str(), "jpg" | "jpeg" | "png" | "webp") {
                let name = p
                    .file_stem()
                    .and_then(|s| s.to_str())
                    .unwrap_or("Wallpaper")
                    .to_string();
                out.push((p.to_string_lossy().to_string(), name));
                if out.len() >= 18 {
                    break;
                }
            }
        }
    }
    for d in dirs {
        collect(&d, &mut out, 0);
    }
    out
}

pub struct Audio {
    render: Option<IAudioEndpointVolume>,
    capture: Option<IAudioEndpointVolume>,
    device_name: String,
}

pub fn with_audio<T>(f: impl FnOnce(&Audio) -> Result<T, String>) -> Result<T, String> {
    use windows::Win32::System::Com::{CoInitializeEx, CoUninitialize, COINIT_APARTMENTTHREADED};
    let initialized = unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED) }.is_ok();
    let result = Audio::open().and_then(|audio| f(&audio));
    if initialized {
        unsafe { CoUninitialize() };
    }
    result
}

impl Audio {
    pub fn open() -> Result<Self, String> {
        unsafe {
            let enumerator: IMMDeviceEnumerator =
                CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)
                    .map_err(|e| e.to_string())?;
            let render_dev = enumerator
                .GetDefaultAudioEndpoint(eRender, eMultimedia)
                .ok();
            let device_name = render_dev.as_ref().and_then(|device| device.GetId().ok())
                .and_then(|pwstr| {
                    let s = pwstr.to_string().ok();
                    windows::Win32::System::Com::CoTaskMemFree(Some(pwstr.0 as *const _));
                    s
                })
                .and_then(|id| {
                    let guid = id.rsplit('.').next()?;
                    let key = format!(
                        "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\MMDevices\\Audio\\Render\\{guid}\\Properties"
                    );
                    read_reg_string(
                        HKEY_LOCAL_MACHINE,
                        &key,
                        "{b3f8fa53-0004-438e-9003-51a46e139bfc},6",
                    )
                    .or_else(|| {
                        read_reg_string(
                            HKEY_LOCAL_MACHINE,
                            &key,
                            "{a45c254e-df1c-4efd-8020-67d146a850e0},14",
                        )
                    })
                })
                .unwrap_or_else(|| {
                    if render_dev.is_some() { "Speakers".to_string() } else { "No audio output".to_string() }
                });
            let render = render_dev.and_then(|device| {
                device
                    .Activate::<IAudioEndpointVolume>(CLSCTX_ALL, None)
                    .ok()
            });
            let capture = enumerator
                .GetDefaultAudioEndpoint(eCapture, eMultimedia)
                .ok()
                .and_then(|dev| dev.Activate::<IAudioEndpointVolume>(CLSCTX_ALL, None).ok());
            Ok(Self {
                render,
                capture,
                device_name,
            })
        }
    }

    pub fn output_available(&self) -> bool {
        self.render.is_some()
    }

    pub fn mic_available(&self) -> bool {
        self.capture.is_some()
    }

    pub fn device_name(&self) -> &str {
        &self.device_name
    }

    pub fn volume(&self) -> f32 {
        unsafe {
            self.render
                .as_ref()
                .and_then(|device| device.GetMasterVolumeLevelScalar().ok())
                .unwrap_or(0.0)
        }
    }

    pub fn set_volume(&self, value: f32) -> Result<(), String> {
        unsafe {
            self.render
                .as_ref()
                .ok_or("No audio output is available.")?
                .SetMasterVolumeLevelScalar(value.clamp(0.0, 1.0), std::ptr::null())
                .map_err(|e| e.to_string())
        }
    }

    pub fn muted(&self) -> bool {
        unsafe {
            self.render
                .as_ref()
                .and_then(|device| device.GetMute().ok())
                .is_some_and(|muted| muted.as_bool())
        }
    }

    pub fn set_muted(&self, muted: bool) -> Result<(), String> {
        unsafe {
            self.render
                .as_ref()
                .ok_or("No audio output is available.")?
                .SetMute(muted, std::ptr::null())
                .map_err(|e| e.to_string())
        }
    }

    pub fn mic_muted(&self) -> bool {
        unsafe {
            self.capture
                .as_ref()
                .and_then(|c| c.GetMute().ok())
                .map(|b| b.as_bool())
                .unwrap_or(false)
        }
    }

    pub fn set_mic_muted(&self, muted: bool) -> Result<(), String> {
        unsafe {
            let Some(capture) = &self.capture else {
                return Err("No microphone endpoint is available.".into());
            };
            capture
                .SetMute(muted, std::ptr::null())
                .map_err(|e| e.to_string())
        }
    }
}

pub fn battery() -> (Option<u8>, bool, bool) {
    unsafe {
        let mut status = SYSTEM_POWER_STATUS::default();
        if GetSystemPowerStatus(&mut status).is_err() {
            return (None, false, true);
        }
        let pct = if status.BatteryLifePercent == 255 {
            None
        } else {
            Some(status.BatteryLifePercent)
        };
        let charging = status.BatteryFlag & 8 != 0;
        let on_ac = status.ACLineStatus == 1;
        (pct, charging, on_ac)
    }
}

fn preview_properties(rect: RECT) -> DWM_THUMBNAIL_PROPERTIES {
    DWM_THUMBNAIL_PROPERTIES {
        dwFlags: DWM_TNP_RECTDESTINATION | DWM_TNP_VISIBLE | DWM_TNP_OPACITY,
        rcDestination: rect,
        rcSource: RECT::default(),
        opacity: 255,
        fVisible: true.into(),
        fSourceClientAreaOnly: false.into(),
    }
}

pub fn register_preview(dest: HWND, src: HWND, rect: RECT) -> Result<isize, String> {
    unsafe {
        let thumb = DwmRegisterThumbnail(dest, src).map_err(|e| e.to_string())?;
        if let Err(error) = DwmUpdateThumbnailProperties(thumb, &preview_properties(rect)) {
            let _ = DwmUnregisterThumbnail(thumb);
            return Err(error.to_string());
        }
        Ok(thumb)
    }
}

/// Moves an existing thumbnail without unregistering it, so repositioning a
/// preview never flashes a blank box.
pub fn update_preview(thumb: isize, rect: RECT) -> Result<(), String> {
    unsafe {
        DwmUpdateThumbnailProperties(thumb, &preview_properties(rect)).map_err(|e| e.to_string())
    }
}

pub fn clear_preview(thumb: isize) {
    unsafe {
        let _ = DwmUnregisterThumbnail(thumb);
    }
}

fn reg_ok(code: WIN32_ERROR) -> Result<(), String> {
    if code.0 == 0 {
        Ok(())
    } else {
        Err(format!("Windows registry returned error {}.", code.0))
    }
}

fn dib_from_dc(
    hdc: HDC,
    bitmap: HBITMAP,
    width: i32,
    height: i32,
    force_opaque: bool,
) -> Option<Vec<u8>> {
    unsafe {
        let header = BITMAPINFOHEADER {
            biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
            biWidth: width,
            biHeight: -height,
            biPlanes: 1,
            biBitCount: 32,
            biCompression: BI_RGB.0,
            ..Default::default()
        };
        let mut info = BITMAPINFO {
            bmiHeader: header,
            bmiColors: [windows::Win32::Graphics::Gdi::RGBQUAD::default(); 1],
        };
        let mut pixels = vec![0u8; (width * height * 4) as usize];
        let lines = GetDIBits(
            hdc,
            bitmap,
            0,
            height as u32,
            Some(pixels.as_mut_ptr() as *mut _),
            &mut info,
            DIB_RGB_COLORS,
        );
        if lines != height {
            return None;
        }
        let (rgba, _) = pixels.as_chunks_mut::<4>();
        let all_zero_alpha = !force_opaque && rgba.iter().all(|px| px[3] == 0);
        for px in rgba {
            px.swap(0, 2);
            if force_opaque || all_zero_alpha {
                px[3] = 255;
            }
        }
        let image = image::RgbaImage::from_raw(width as u32, height as u32, pixels)?;
        let mut png = Vec::new();
        image::DynamicImage::ImageRgba8(image)
            .write_to(&mut std::io::Cursor::new(&mut png), image::ImageFormat::Png)
            .ok()?;
        Some(png)
    }
}

fn capture_bitmap(
    width: i32,
    height: i32,
    draw: impl FnOnce(HDC, HDC) -> bool,
) -> Result<Vec<u8>, String> {
    if width <= 0 || height <= 0 || i64::from(width) * i64::from(height) > 64_000_000 {
        return Err("The selected capture dimensions are unavailable or too large.".into());
    }
    unsafe {
        let desktop = GetDC(None);
        if desktop.is_invalid() {
            return Err("Windows could not provide a screen device context.".into());
        }
        let memory = CreateCompatibleDC(Some(desktop));
        if memory.is_invalid() {
            ReleaseDC(None, desktop);
            return Err("Windows could not allocate a capture device context.".into());
        }
        let bitmap = CreateCompatibleBitmap(desktop, width, height);
        let output = if bitmap.is_invalid() {
            None
        } else {
            let previous = SelectObject(memory, bitmap.into());
            let drawn = !previous.is_invalid() && draw(memory, desktop);
            if !previous.is_invalid() {
                SelectObject(memory, previous);
            }
            let output = drawn
                .then(|| dib_from_dc(memory, bitmap, width, height, true))
                .flatten();
            let _ = DeleteObject(bitmap.into());
            output
        };
        let _ = DeleteDC(memory);
        ReleaseDC(None, desktop);
        output.ok_or_else(|| "Windows could not capture the requested image.".into())
    }
}

fn screenshots_folder() -> Result<PathBuf, String> {
    let dir = known_folder("pictures")?.join("Windocker");
    std::fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
    Ok(dir)
}

fn save_screenshot(dir: &Path, prefix: &str, png: &[u8]) -> Result<PathBuf, String> {
    let path = dir.join(format!(
        "{prefix}-{}-{}.png",
        chrono::Local::now().format("%Y%m%d-%H%M%S"),
        uuid::Uuid::new_v4()
    ));
    crate::config::atomic_write(&path, png).map_err(|error| error.to_string())?;
    Ok(path)
}

pub fn capture_virtual_screen() -> Result<PathBuf, String> {
    use windows::Win32::Graphics::Gdi::CAPTUREBLT;
    let (x, y, width, height) = unsafe {
        (
            GetSystemMetrics(SM_XVIRTUALSCREEN),
            GetSystemMetrics(SM_YVIRTUALSCREEN),
            GetSystemMetrics(SM_CXVIRTUALSCREEN),
            GetSystemMetrics(SM_CYVIRTUALSCREEN),
        )
    };
    let png = capture_bitmap(width, height, |memory, desktop| unsafe {
        BitBlt(
            memory,
            0,
            0,
            width,
            height,
            Some(desktop),
            x,
            y,
            SRCCOPY | CAPTUREBLT,
        )
        .is_ok()
    })?;
    let path = save_screenshot(&screenshots_folder()?, "screenshot", &png)?;
    // The capture succeeded once saved; revealing it is a courtesy, so a
    // reveal failure must not report the screenshot itself as failed.
    let _ = reveal_path(&path.to_string_lossy());
    Ok(path)
}

pub fn capture_window(hwnd: i64) -> Result<PathBuf, String> {
    use windows::Win32::Storage::Xps::{PrintWindow, PRINT_WINDOW_FLAGS};
    use windows::Win32::UI::WindowsAndMessaging::{IsHungAppWindow, PW_RENDERFULLCONTENT};
    let hwnd = HWND(hwnd as *mut _);
    let mut rect = RECT::default();
    unsafe { GetWindowRect(hwnd, &mut rect) }.map_err(|error| error.to_string())?;
    let width = rect.right - rect.left;
    let height = rect.bottom - rect.top;
    let png = capture_bitmap(width, height, |memory, desktop| unsafe {
        (!IsHungAppWindow(hwnd).as_bool()
            && PrintWindow(hwnd, memory, PRINT_WINDOW_FLAGS(PW_RENDERFULLCONTENT)).as_bool())
            || BitBlt(
                memory,
                0,
                0,
                width,
                height,
                Some(desktop),
                rect.left,
                rect.top,
                SRCCOPY,
            )
            .is_ok()
    })?;
    let path = save_screenshot(&screenshots_folder()?, "window", &png)?;
    // As above: opening the saved file is best-effort, not part of capture success.
    let _ = open_path(&path.to_string_lossy());
    Ok(path)
}

pub fn open_screenshots_folder() -> Result<(), String> {
    open_path(&screenshots_folder()?.to_string_lossy())
}

fn scale_png_to_fit(png: &[u8], max_dimension: u32) -> Option<Vec<u8>> {
    let image = image::load_from_memory(png).ok()?;
    if image.width() <= max_dimension && image.height() <= max_dimension {
        return Some(png.to_vec());
    }
    let scaled = image.thumbnail(max_dimension, max_dimension);
    let mut bytes = Vec::new();
    scaled
        .write_to(
            &mut std::io::Cursor::new(&mut bytes),
            image::ImageFormat::Png,
        )
        .ok()?;
    Some(bytes)
}

pub fn icon_png(icon: windows::Win32::UI::WindowsAndMessaging::HICON) -> Option<String> {
    use windows::Win32::Graphics::Gdi::{GetObjectW, BITMAP};
    use windows::Win32::UI::WindowsAndMessaging::{DestroyIcon, GetIconInfo, ICONINFO};
    unsafe {
        let mut info = ICONINFO::default();
        if GetIconInfo(icon, &mut info).is_err() {
            let _ = DestroyIcon(icon);
            return None;
        }
        let mut bm = BITMAP::default();
        let bytes = GetObjectW(
            info.hbmColor.into(),
            std::mem::size_of::<BITMAP>() as i32,
            Some(&mut bm as *mut _ as *mut _),
        );
        if bytes == 0 || bm.bmWidth <= 0 || bm.bmHeight <= 0 {
            let _ = DeleteObject(info.hbmColor.into());
            let _ = DeleteObject(info.hbmMask.into());
            let _ = DestroyIcon(icon);
            return None;
        }
        // Read the whole bitmap, then downscale: clamping the dimensions here
        // used to fetch only the top-left crop of icons larger than 128px.
        let width = bm.bmWidth;
        let height = bm.bmHeight.abs();
        let hdc = GetDC(None);
        let png = dib_from_dc(hdc, info.hbmColor, width, height, false)
            .and_then(|bytes| scale_png_to_fit(&bytes, 128).or(Some(bytes)));
        ReleaseDC(None, hdc);
        let _ = DeleteObject(info.hbmColor.into());
        let _ = DeleteObject(info.hbmMask.into());
        let _ = DestroyIcon(icon);
        png.map(|bytes| {
            use base64::Engine;
            format!(
                "data:image/png;base64,{}",
                base64::engine::general_purpose::STANDARD.encode(bytes)
            )
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn screenshots_have_distinct_paths_even_when_saved_in_the_same_second() {
        let folder = tempfile::tempdir().unwrap();
        let first = save_screenshot(folder.path(), "screenshot", b"first").unwrap();
        let second = save_screenshot(folder.path(), "screenshot", b"second").unwrap();
        assert_ne!(first, second);
        assert_eq!(std::fs::read(first).unwrap(), b"first");
        assert_eq!(std::fs::read(second).unwrap(), b"second");
    }

    #[test]
    fn oversized_png_is_scaled_to_fit_instead_of_cropped() {
        let mut image = image::RgbaImage::new(256, 256);
        for y in 128..256 {
            for x in 128..256 {
                image.put_pixel(x, y, image::Rgba([0, 0, 255, 255]));
            }
        }
        let mut png = Vec::new();
        image::DynamicImage::ImageRgba8(image)
            .write_to(&mut std::io::Cursor::new(&mut png), image::ImageFormat::Png)
            .unwrap();

        let scaled = image::load_from_memory(&scale_png_to_fit(&png, 128).unwrap()).unwrap();
        assert_eq!((scaled.width(), scaled.height()), (128, 128));
        let rgba = scaled.to_rgba8();
        // Bottom-right content survives scaling; a crop would have lost it.
        let corner = rgba.get_pixel(127, 127).0;
        assert!(corner[2] > 200 && corner[0] < 80, "corner was {corner:?}");
    }

    #[test]
    fn thumbnail_applies_exif_orientation() {
        // Stored pixels: top half red, bottom half blue. EXIF orientation 6
        // means "rotate 90 degrees clockwise to display", so the displayed
        // image has blue on the left and red on the right.
        let mut image = image::RgbImage::new(200, 100);
        for y in 0..100 {
            for x in 0..200 {
                image.put_pixel(
                    x,
                    y,
                    if y < 50 {
                        image::Rgb([255, 0, 0])
                    } else {
                        image::Rgb([0, 0, 255])
                    },
                );
            }
        }
        let mut jpeg = Vec::new();
        image::DynamicImage::ImageRgb8(image)
            .write_to(
                &mut std::io::Cursor::new(&mut jpeg),
                image::ImageFormat::Jpeg,
            )
            .unwrap();
        // Insert an EXIF APP1 segment right after the SOI marker.
        let mut tiff = Vec::new();
        tiff.extend_from_slice(b"II*\0"); // little-endian, magic 42
        tiff.extend_from_slice(&8u32.to_le_bytes()); // IFD0 at offset 8
        tiff.extend_from_slice(&1u16.to_le_bytes()); // one entry
        tiff.extend_from_slice(&0x0112u16.to_le_bytes()); // Orientation tag
        tiff.extend_from_slice(&3u16.to_le_bytes()); // SHORT
        tiff.extend_from_slice(&1u32.to_le_bytes()); // one value
        tiff.extend_from_slice(&6u16.to_le_bytes()); // value 6
        tiff.extend_from_slice(&[0, 0]); // padding to 4-byte value field
        tiff.extend_from_slice(&0u32.to_le_bytes()); // no next IFD
        let mut app1 = Vec::new();
        app1.extend_from_slice(b"\xFF\xE1");
        app1.extend_from_slice(&((2 + 6 + tiff.len()) as u16).to_be_bytes());
        app1.extend_from_slice(b"Exif\0\0");
        app1.extend_from_slice(&tiff);
        let mut oriented = Vec::new();
        oriented.extend_from_slice(&jpeg[..2]);
        oriented.extend_from_slice(&app1);
        oriented.extend_from_slice(&jpeg[2..]);

        let folder = tempfile::tempdir().unwrap();
        let path = folder.path().join("photo.jpg");
        std::fs::write(&path, &oriented).unwrap();
        let data_url = thumbnail_data_url(path.to_str().unwrap(), 72).unwrap();
        use base64::Engine;
        let png_bytes = base64::engine::general_purpose::STANDARD
            .decode(data_url.strip_prefix("data:image/png;base64,").unwrap())
            .unwrap();
        let thumb = image::load_from_memory(&png_bytes).unwrap().to_rgba8();
        let left = thumb.get_pixel(10, 36).0;
        let right = thumb.get_pixel(62, 36).0;
        assert!(left[2] > 150 && left[0] < 100, "left pixel was {left:?}");
        assert!(
            right[0] > 150 && right[2] < 100,
            "right pixel was {right:?}"
        );
    }

    #[test]
    fn persisted_taskbar_backup_round_trips_and_clears_when_restored() {
        let dir = tempfile::tempdir().unwrap();
        let hidden = TaskbarBackup {
            mode: TaskbarMode::Hidden,
            appbar_state: Some(2),
            windows: vec![(123, true), (456, false)],
        };
        write_persisted_taskbar(dir.path(), &hidden);
        let restored = read_persisted_taskbar(dir.path()).unwrap();
        assert_eq!(restored.mode, TaskbarMode::Hidden);
        assert_eq!(restored.appbar_state, Some(2));
        assert_eq!(restored.windows, vec![(123, true), (456, false)]);

        let untouched = TaskbarBackup {
            mode: TaskbarMode::Untouched,
            appbar_state: None,
            windows: Vec::new(),
        };
        write_persisted_taskbar(dir.path(), &untouched);
        assert!(read_persisted_taskbar(dir.path()).is_none());
        assert!(!taskbar_state_path(dir.path()).exists());
    }

    #[test]
    fn canonical_windows_paths_are_translated_for_shell_operations() {
        assert_eq!(
            shell_path(r"\\?\C:\Users\Sample.txt"),
            r"C:\Users\Sample.txt"
        );
        assert_eq!(
            shell_path(r"\\?\UNC\server\shared\file.txt"),
            r"\\server\shared\file.txt"
        );
        assert_eq!(shell_path("ms-settings:"), "ms-settings:");
    }
}
