use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use windows::core::{Interface, BOOL, PCWSTR};
use windows::Win32::Foundation::{HWND, LPARAM, RECT};
use windows::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED};
use windows::Win32::Storage::FileSystem::FILE_ATTRIBUTE_NORMAL;
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, IPersistFile, CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED,
    STGM_READ,
};
use windows::Win32::System::Threading::{
    OpenProcess, QueryFullProcessImageNameW, TerminateProcess, PROCESS_NAME_WIN32,
    PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_TERMINATE,
};
use windows::Win32::UI::Shell::{
    IShellLinkW, SHGetFileInfoW, ShellLink, SHFILEINFOW, SHGFI_ICON, SHGFI_LARGEICON,
};
use windows::Win32::UI::WindowsAndMessaging::{
    BringWindowToTop, EnumWindows, GetClassNameW, GetForegroundWindow, GetWindowRect,
    GetWindowTextLengthW, GetWindowTextW, GetWindowThreadProcessId, IsIconic, IsWindowVisible,
    PrivateExtractIconsW, SetForegroundWindow, ShowWindowAsync, HICON, SW_MINIMIZE, SW_RESTORE,
};

use crate::model::{AppEntry, RunningWindow};
use crate::shell::{self, open_path};

static EXE_ICON_CACHE: Mutex<Option<HashMap<String, Option<String>>>> = Mutex::new(None);

pub fn load_cached_catalog(dir: &Path) -> Vec<AppEntry> {
    let path = dir.join("catalog.json");
    std::fs::read_to_string(path)
        .ok()
        .and_then(|t| serde_json::from_str::<Vec<AppEntry>>(&t).ok())
        .unwrap_or_default()
}

pub fn save_cached_catalog(dir: &Path, apps: &[AppEntry]) {
    let path = dir.join("catalog.json");
    if let Ok(json) = serde_json::to_string(apps) {
        let _ = crate::config::atomic_write(&path, json.as_bytes());
    }
}

struct ComApartment(bool);

impl ComApartment {
    fn initialize() -> Self {
        Self(unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED) }.is_ok())
    }
}

impl Drop for ComApartment {
    fn drop(&mut self) {
        if self.0 {
            unsafe { windows::Win32::System::Com::CoUninitialize() };
        }
    }
}

pub fn scan_apps() -> Vec<AppEntry> {
    let _com = ComApartment::initialize();
    let mut roots = Vec::new();
    if let Ok(appdata) = std::env::var("APPDATA") {
        roots.push(PathBuf::from(appdata).join("Microsoft\\Windows\\Start Menu\\Programs"));
    }
    if let Some(program_data) = std::env::var_os("PROGRAMDATA") {
        roots.push(PathBuf::from(program_data).join("Microsoft\\Windows\\Start Menu\\Programs"));
    }
    let mut found = Vec::new();
    for root in roots {
        walk(&root, &mut found);
    }
    found.push(explorer_entry());
    found.push(settings_entry());
    found.push(taskmgr_entry());
    found.sort_by_cached_key(|app| app.name.to_lowercase());
    let mut identities = std::collections::HashSet::new();
    found.retain(|app| identities.insert(app.id.clone()));
    found
}

fn walk(dir: &Path, out: &mut Vec<AppEntry>) {
    let Ok(read) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in read.flatten() {
        let path = entry.path();
        if entry.file_type().is_ok_and(|kind| kind.is_dir()) {
            use std::os::windows::fs::MetadataExt;
            if entry
                .metadata()
                .is_ok_and(|metadata| metadata.file_attributes() & 0x400 == 0)
            {
                walk(&path, out);
            }
            continue;
        }
        if path
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("")
            .eq_ignore_ascii_case("lnk")
        {
            let name = path
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("")
                .to_string();
            let lower = name.to_lowercase();
            if lower.contains("uninstall") || lower.contains("readme") || lower == "help" {
                continue;
            }
            if let Some(app) = lnk_app(&path, &name) {
                out.push(app);
            }
        }
    }
}

fn lnk_app(path: &Path, name: &str) -> Option<AppEntry> {
    let launch = path.to_string_lossy().to_string();
    let (exe_opt, icon_loc) = resolve_lnk_details(path)?;
    let exe = exe_opt.unwrap_or_default();
    if exe.starts_with(r"\\") {
        return None;
    }
    let icon = icon_loc
        .filter(|(p, _)| !p.starts_with(r"\\") && Path::new(p).exists())
        .and_then(|(p, idx)| highres_icon_index(&p, idx))
        .or_else(|| {
            if !exe.is_empty() && Path::new(&exe).exists() {
                highres_exe_icon(&exe)
            } else {
                None
            }
        })
        .or_else(|| file_icon(&launch))
        .or_else(|| {
            if !exe.is_empty() && Path::new(&exe).exists() {
                file_icon(&exe)
            } else {
                None
            }
        });
    Some(AppEntry {
        id: launch.to_lowercase(),
        name: name.to_string(),
        launch,
        exe,
        icon,
    })
}

fn explorer_entry() -> AppEntry {
    let exe = r"C:\Windows\explorer.exe".to_string();
    AppEntry {
        id: "explorer".into(),
        name: "File Explorer".into(),
        launch: exe.clone(),
        exe: exe.clone(),
        icon: highres_exe_icon(&exe).or_else(|| file_icon(&exe)),
    }
}

fn settings_entry() -> AppEntry {
    AppEntry {
        id: "ms-settings".into(),
        name: "Settings".into(),
        launch: "ms-settings:".into(),
        exe: r"C:\Windows\ImmersiveControlPanel\SystemSettings.exe".into(),
        icon: None,
    }
}

fn taskmgr_entry() -> AppEntry {
    let exe = r"C:\Windows\System32\Taskmgr.exe".to_string();
    AppEntry {
        id: "taskmgr".into(),
        name: "Activity Monitor".into(),
        launch: exe.clone(),
        exe: exe.clone(),
        icon: highres_exe_icon(&exe).or_else(|| file_icon(&exe)),
    }
}

type ShellLinkDetails = (Option<String>, Option<(String, i32)>);

fn resolve_lnk_details(path: &Path) -> Option<ShellLinkDetails> {
    let _com = ComApartment::initialize();
    unsafe {
        let Ok(link) = CoCreateInstance::<_, IShellLinkW>(&ShellLink, None, CLSCTX_INPROC_SERVER)
        else {
            return None;
        };
        let Ok(persist) = link.cast::<IPersistFile>() else {
            return None;
        };
        let wide: Vec<u16> = path
            .to_string_lossy()
            .encode_utf16()
            .chain(std::iter::once(0))
            .collect();
        if persist.Load(PCWSTR(wide.as_ptr()), STGM_READ).is_err() {
            return None;
        }
        let mut buf = [0u16; 520];
        let exe = if link.GetPath(&mut buf, std::ptr::null_mut(), 0).is_ok() {
            let end = buf.iter().position(|c| *c == 0).unwrap_or(buf.len());
            let text = String::from_utf16_lossy(&buf[..end]);
            if text.is_empty() {
                None
            } else {
                Some(text)
            }
        } else {
            None
        };
        let mut ibuf = [0u16; 520];
        let mut idx = 0i32;
        let icon_loc = if link.GetIconLocation(&mut ibuf, &mut idx).is_ok() {
            let end = ibuf.iter().position(|c| *c == 0).unwrap_or(ibuf.len());
            let text = String::from_utf16_lossy(&ibuf[..end]);
            if text.is_empty() {
                None
            } else {
                Some((text, idx))
            }
        } else {
            None
        };
        Some((exe, icon_loc))
    }
}

fn highres_icon_index(path: &str, index: i32) -> Option<String> {
    if path.is_empty() {
        return None;
    }
    unsafe {
        let mut buf = [0u16; 260];
        let units: Vec<u16> = path.encode_utf16().take(259).collect();
        if units.is_empty() {
            return None;
        }
        buf[..units.len()].copy_from_slice(&units);
        let mut hicon = [HICON::default(); 1];
        let mut icon_id = [0u32; 1];
        let count = PrivateExtractIconsW(
            &buf,
            index,
            96,
            96,
            Some(&mut hicon),
            Some(icon_id.as_mut_ptr()),
            0,
        );
        if count > 0 && !hicon[0].is_invalid() {
            return shell::icon_png(hicon[0]);
        }
        None
    }
}

fn highres_exe_icon(path: &str) -> Option<String> {
    if path.is_empty() || !path.to_lowercase().ends_with(".exe") {
        return None;
    }
    highres_icon_index(path, 0)
}

pub fn file_icon(path: &str) -> Option<String> {
    if path.is_empty() {
        return None;
    }
    unsafe {
        let wide: Vec<u16> = path.encode_utf16().chain(std::iter::once(0)).collect();
        let mut info = SHFILEINFOW::default();
        let got = SHGetFileInfoW(
            PCWSTR(wide.as_ptr()),
            FILE_ATTRIBUTE_NORMAL,
            Some(&mut info),
            std::mem::size_of::<SHFILEINFOW>() as u32,
            SHGFI_ICON | SHGFI_LARGEICON,
        );
        if got == 0 || info.hIcon.is_invalid() {
            return None;
        }
        shell::icon_png(info.hIcon)
    }
}

pub fn cached_exe_icon(path: &str) -> Option<String> {
    let key = path.to_lowercase();
    {
        let mut guard = EXE_ICON_CACHE.lock().unwrap_or_else(|e| e.into_inner());
        let map = guard.get_or_insert_with(HashMap::new);
        if let Some(found) = map.get(&key) {
            return found.clone();
        }
    }
    let icon = highres_exe_icon(path).or_else(|| file_icon(path));
    let mut guard = EXE_ICON_CACHE.lock().unwrap_or_else(|e| e.into_inner());
    let map = guard.get_or_insert_with(HashMap::new);
    if map.len() < 160 {
        map.insert(key, icon.clone());
    }
    icon
}

pub fn suggest_pins(apps: &[AppEntry]) -> Vec<String> {
    let wanted = [
        "windows terminal",
        "visual studio code",
        "google chrome",
        "microsoft edge",
        "notepad",
        "settings",
    ];
    let mut pins = vec!["explorer".to_string()];
    let mut seen_exes = std::collections::HashSet::from(["explorer.exe".to_string()]);
    for name in wanted {
        if let Some(app) = apps.iter().find(|a| a.name.eq_ignore_ascii_case(name)) {
            let exe = exe_key(&app.exe);
            if !pins.iter().any(|id| id == &app.id) && (exe.is_empty() || seen_exes.insert(exe)) {
                pins.push(app.id.clone());
            }
        }
    }
    pins.truncate(6);
    pins
}

struct EnumState {
    windows: Vec<RunningWindow>,
}

pub fn running_windows() -> Vec<RunningWindow> {
    let mut state = EnumState {
        windows: Vec::new(),
    };
    unsafe {
        let ptr = &mut state as *mut EnumState;
        let _ = EnumWindows(Some(enum_proc), LPARAM(ptr as isize));
    }
    state.windows
}

unsafe extern "system" fn enum_proc(hwnd: HWND, lparam: LPARAM) -> BOOL {
    let state = &mut *(lparam.0 as *mut EnumState);
    if !IsWindowVisible(hwnd).as_bool() || IsIconic(hwnd).as_bool() && window_title(hwnd).is_empty()
    {
        return true.into();
    }
    let mut cloaked = 0u32;
    let _ = DwmGetWindowAttribute(hwnd, DWMWA_CLOAKED, &mut cloaked as *mut _ as *mut _, 4);
    if cloaked != 0 {
        return true.into();
    }
    let mut class = [0u16; 64];
    let n = GetClassNameW(hwnd, &mut class);
    let class_name = String::from_utf16_lossy(&class[..n as usize]);
    if matches!(
        class_name.as_str(),
        "Shell_TrayWnd"
            | "Shell_SecondaryTrayWnd"
            | "Progman"
            | "WorkerW"
            | "Windows.UI.Core.CoreWindow"
            | "NotifyIconOverflowWindow"
    ) {
        return true.into();
    }
    let title = window_title(hwnd);
    if title.is_empty() {
        return true.into();
    }
    let mut pid = 0u32;
    GetWindowThreadProcessId(hwnd, Some(&mut pid));
    let exe = process_path(pid).unwrap_or_default();
    if exe.is_empty() {
        return true.into();
    }
    let lower = exe.to_lowercase();
    if pid == std::process::id() || lower.ends_with("applicationframehost.exe") {
        return true.into();
    }
    let name = Path::new(&exe)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("App")
        .to_string();
    let icon = cached_exe_icon(&exe);
    state.windows.push(RunningWindow {
        hwnd: hwnd.0 as i64,
        pid,
        exe,
        title,
        name,
        icon,
    });
    true.into()
}

fn window_title(hwnd: HWND) -> String {
    unsafe {
        let len = GetWindowTextLengthW(hwnd);
        if len <= 0 {
            return String::new();
        }
        let mut buf = vec![0u16; len as usize + 1];
        let n = GetWindowTextW(hwnd, &mut buf);
        String::from_utf16_lossy(&buf[..n as usize])
    }
}

struct OwnedProcess(windows::Win32::Foundation::HANDLE);

impl Drop for OwnedProcess {
    fn drop(&mut self) {
        unsafe {
            let _ = windows::Win32::Foundation::CloseHandle(self.0);
        }
    }
}

fn process_path_from_handle(handle: &OwnedProcess) -> Option<String> {
    let mut buf = vec![0u16; 512];
    loop {
        let mut size = buf.len() as u32;
        let result = unsafe {
            QueryFullProcessImageNameW(
                handle.0,
                PROCESS_NAME_WIN32,
                windows::core::PWSTR(buf.as_mut_ptr()),
                &mut size,
            )
        };
        match result {
            Ok(()) => return Some(String::from_utf16_lossy(&buf[..size as usize])),
            Err(error) if error.code().0 == 0x8007007a_u32 as i32 && buf.len() < 32_768 => {
                buf.resize(buf.len() * 2, 0);
            }
            Err(_) => return None,
        }
    }
}

fn process_path(pid: u32) -> Option<String> {
    let handle =
        OwnedProcess(unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) }.ok()?);
    process_path_from_handle(&handle)
}

pub fn window_process_id(hwnd_value: i64) -> Option<u32> {
    if hwnd_value == 0 {
        return None;
    }
    let hwnd = HWND(hwnd_value as *mut _);
    let mut pid = 0;
    let thread = unsafe { GetWindowThreadProcessId(hwnd, Some(&mut pid)) };
    (thread != 0 && pid != 0).then_some(pid)
}

pub fn entry_from_dropped(path: &str) -> Result<AppEntry, String> {
    let path = Path::new(path.trim().trim_matches('"'));
    if !path.is_file() {
        return Err("That file is not on this PC.".into());
    }
    let ext = path.extension().and_then(|ext| ext.to_str()).unwrap_or("");
    if ext.eq_ignore_ascii_case("lnk") {
        let name = path
            .file_stem()
            .and_then(|stem| stem.to_str())
            .unwrap_or("App");
        return lnk_app(path, name).ok_or_else(|| "That shortcut could not be read.".into());
    }
    if ext.eq_ignore_ascii_case("exe") {
        let name = path
            .file_stem()
            .and_then(|stem| stem.to_str())
            .unwrap_or("App")
            .to_string();
        let exe = path.to_string_lossy().to_string();
        return Ok(AppEntry {
            id: exe.to_lowercase(),
            name,
            launch: exe.clone(),
            exe: exe.clone(),
            icon: highres_exe_icon(&exe).or_else(|| file_icon(&exe)),
        });
    }
    Err("Drop an application or a shortcut onto the dock.".into())
}

pub fn launch(app: &AppEntry) -> Result<(), String> {
    open_path(&app.launch)
}

fn active_hwnd(hwnd: i64) -> Result<HWND, String> {
    window_process_id(hwnd)
        .filter(|pid| *pid != std::process::id())
        .map(|_| HWND(hwnd as *mut _))
        .ok_or_else(|| "That window is no longer available.".to_string())
}

pub fn activate(hwnd_value: i64, toggle: bool) -> Result<(), String> {
    let hwnd = active_hwnd(hwnd_value)?;
    unsafe {
        let foreground = GetForegroundWindow();
        if hwnd == foreground && !IsIconic(hwnd).as_bool() {
            if toggle {
                return minimize_window(hwnd_value);
            }
            return Ok(());
        }
        if IsIconic(hwnd).as_bool() && !ShowWindowAsync(hwnd, SW_RESTORE).as_bool() {
            return Err("Windows could not restore that window.".into());
        }
        if !SetForegroundWindow(hwnd).as_bool() {
            let _ = BringWindowToTop(hwnd);
            if GetForegroundWindow() != hwnd {
                return Err("Windows could not bring that window to the foreground.".into());
            }
        }
    }
    Ok(())
}

pub fn minimize_window(hwnd_value: i64) -> Result<(), String> {
    let hwnd = active_hwnd(hwnd_value)?;
    if unsafe { ShowWindowAsync(hwnd, SW_MINIMIZE) }.as_bool() {
        Ok(())
    } else {
        Err("Windows could not minimize that window.".into())
    }
}

pub fn close_window(hwnd_value: i64) -> Result<(), String> {
    let hwnd = active_hwnd(hwnd_value)?;
    unsafe {
        windows::Win32::UI::WindowsAndMessaging::PostMessageW(
            Some(hwnd),
            windows::Win32::UI::WindowsAndMessaging::WM_CLOSE,
            windows::Win32::Foundation::WPARAM(0),
            LPARAM(0),
        )
        .map_err(|error| error.to_string())
    }
}

pub fn end_task(hwnd_value: i64, expected_pid: u32) -> Result<(), String> {
    let pid = window_process_id(hwnd_value)
        .filter(|pid| *pid == expected_pid)
        .ok_or("That process is no longer available.")?;
    if pid == std::process::id() {
        return Err("Windocker will not end itself.".into());
    }
    unsafe {
        let handle = OwnedProcess(
            OpenProcess(
                PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_TERMINATE,
                false,
                pid,
            )
            .map_err(|error| error.to_string())?,
        );
        let path =
            process_path_from_handle(&handle).ok_or("Windows could not identify that process.")?;
        if exe_key(&path) == "explorer.exe" {
            return Err("Windocker will not end Windows Explorer.".into());
        }
        if window_process_id(hwnd_value) != Some(pid) {
            return Err("That window is no longer attached to the selected process.".into());
        }
        TerminateProcess(handle.0, 1).map_err(|error| error.to_string())
    }
}

pub fn foreground_app() -> Option<String> {
    unsafe {
        let hwnd = GetForegroundWindow();
        if hwnd.is_invalid() {
            return None;
        }
        let mut pid = 0u32;
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        if pid == std::process::id() {
            return None;
        }
        let path = process_path(pid)?;
        let name = exe_key(&path);
        if name == "windocker.exe" || name == "explorer.exe" || name == "searchhost.exe" {
            return None;
        }
        Some(name.trim_end_matches(".exe").to_string())
    }
}

pub fn exe_key(path: &str) -> String {
    Path::new(path)
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or(path)
        .to_lowercase()
}

#[allow(dead_code)]
pub fn window_rect(hwnd_value: i64) -> Option<RECT> {
    let hwnd = HWND(hwnd_value as *mut _);
    unsafe {
        let mut rect = RECT::default();
        GetWindowRect(hwnd, &mut rect).ok()?;
        Some(rect)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn scan_apps_returns_entries() {
        let start = std::time::Instant::now();
        let apps = scan_apps();
        println!(
            "scan_apps found {} apps in {:?}",
            apps.len(),
            start.elapsed()
        );
        assert!(!apps.is_empty());
    }

    #[test]
    fn valid_start_menu_shortcut_is_discovered() {
        let scratch = tempfile::tempdir().unwrap();
        let _com = ComApartment::initialize();
        let exe = std::env::current_exe().unwrap();
        let shortcut = scratch.path().join("Windocker fixture.lnk");
        let exe_wide: Vec<u16> = exe.to_string_lossy().encode_utf16().chain([0]).collect();
        let shortcut_wide: Vec<u16> = shortcut
            .to_string_lossy()
            .encode_utf16()
            .chain([0])
            .collect();
        unsafe {
            let link =
                CoCreateInstance::<_, IShellLinkW>(&ShellLink, None, CLSCTX_INPROC_SERVER).unwrap();
            link.SetPath(PCWSTR(exe_wide.as_ptr())).unwrap();
            let persist = link.cast::<IPersistFile>().unwrap();
            persist.Save(PCWSTR(shortcut_wide.as_ptr()), true).unwrap();
        }
        std::fs::write(scratch.path().join("Broken.lnk"), "invalid shortcut").unwrap();
        let mut entries = Vec::new();
        walk(scratch.path(), &mut entries);
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].name, "Windocker fixture");
        assert!(entries[0].exe.eq_ignore_ascii_case(&exe.to_string_lossy()));
    }
}
