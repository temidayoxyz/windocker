use std::collections::hash_map::DefaultHasher;
use std::hash::{Hash, Hasher};
use std::sync::Mutex;

use serde::Serialize;
use windows::core::{w, Interface};
use windows::Win32::Foundation::HWND;
use windows::Win32::System::Com::{CoCreateInstance, CLSCTX_INPROC_SERVER};
use windows::Win32::System::Ole::{SafeArrayAccessData, SafeArrayDestroy, SafeArrayUnaccessData};
use windows::Win32::UI::Accessibility::{
    CUIAutomation8, IUIAutomation, IUIAutomation2, IUIAutomationElement,
    IUIAutomationInvokePattern, IUIAutomationTreeWalker, UIA_ButtonControlTypeId,
    UIA_InvokePatternId,
};
use windows::Win32::UI::WindowsAndMessaging::{FindWindowW, IsWindowVisible};

use crate::system::WinRtApartment;

const MAX_NODES: usize = 500;
const MAX_ITEMS: usize = 48;
static SCAN: Mutex<()> = Mutex::new(());

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct TrayEntry {
    id: String,
    name: String,
    can_open: bool,
    kind: &'static str,
}

fn classify(class: &str, automation_id: &str, in_legacy_tray: bool) -> bool {
    if class.starts_with("SystemTray.") {
        automation_id == "SystemTrayIcon"
    } else {
        in_legacy_tray
    }
}

fn runtime_key(element: &IUIAutomationElement, root: HWND) -> Option<String> {
    unsafe {
        let array = element.GetRuntimeId().ok()?;
        if array.is_null() {
            return None;
        }
        let count = (*array).rgsabound[0].cElements as usize;
        let mut key = None;
        let mut data = std::ptr::null_mut();
        if (*array).cDims == 1
            && (1..=64).contains(&count)
            && SafeArrayAccessData(array, &mut data).is_ok()
        {
            if !data.is_null() {
                let mut hash = DefaultHasher::new();
                (root.0 as usize).hash(&mut hash);
                std::slice::from_raw_parts(data.cast::<i32>(), count).hash(&mut hash);
                key = Some(format!("{:016x}", hash.finish()));
            }
            let _ = SafeArrayUnaccessData(array);
        }
        let _ = SafeArrayDestroy(array);
        key
    }
}

struct Scan {
    walker: IUIAutomationTreeWalker,
    nodes: usize,
    entries: Vec<(TrayEntry, Option<IUIAutomationInvokePattern>)>,
}

impl Scan {
    fn walk(&mut self, element: &IUIAutomationElement, root: HWND, depth: usize, legacy: bool) {
        if depth > 12 || self.nodes >= MAX_NODES || self.entries.len() >= MAX_ITEMS {
            return;
        }
        self.nodes += 1;
        let class = unsafe { element.CurrentClassName() }
            .unwrap_or_default()
            .to_string();
        let legacy = legacy || class == "TrayNotifyWnd" || class == "NotifyIconOverflowWindow";
        let id = unsafe { element.CurrentAutomationId() }
            .unwrap_or_default()
            .to_string();
        if classify(&class, &id, legacy)
            && unsafe { element.CurrentControlType() }.ok() == Some(UIA_ButtonControlTypeId)
        {
            let name = unsafe { element.CurrentName() }
                .unwrap_or_default()
                .to_string();
            let label = name.trim().chars().take(160).collect::<String>();
            if let Some(id) = runtime_key(element, root)
                .filter(|id| !self.entries.iter().any(|(entry, _)| entry.id == *id))
            {
                if !label.is_empty() {
                    let enabled =
                        unsafe { element.CurrentIsEnabled() }.is_ok_and(|state| state.as_bool());
                    let pattern = enabled
                        .then(|| unsafe { element.GetCurrentPatternAs(UIA_InvokePatternId) }.ok())
                        .flatten();
                    let kind = match class.as_str() {
                        "SystemTray.OmniButtonLeft" => "clock",
                        "SystemTray.ShowDesktopButton" => "desktop",
                        _ => "tray",
                    };
                    self.entries.push((
                        TrayEntry {
                            id,
                            name: label,
                            can_open: pattern.is_some(),
                            kind,
                        },
                        pattern,
                    ));
                }
            }
            return;
        }
        let mut child = unsafe { self.walker.GetFirstChildElement(element) }.ok();
        while let Some(node) = child {
            if self.nodes >= MAX_NODES || self.entries.len() >= MAX_ITEMS {
                break;
            }
            self.walk(&node, root, depth + 1, legacy);
            child = unsafe { self.walker.GetNextSiblingElement(&node) }.ok();
        }
    }
}

fn scan_tray() -> Result<Vec<(TrayEntry, Option<IUIAutomationInvokePattern>)>, String> {
    let automation: IUIAutomation =
        unsafe { CoCreateInstance(&CUIAutomation8, None, CLSCTX_INPROC_SERVER) }
            .map_err(|error| format!("Windows tray accessibility is unavailable: {error}"))?;
    if let Ok(options) = automation.cast::<IUIAutomation2>() {
        unsafe {
            let _ = options.SetConnectionTimeout(800);
            let _ = options.SetTransactionTimeout(800);
        }
    }
    let root = unsafe { FindWindowW(w!("Shell_TrayWnd"), None) }
        .map_err(|_| "Windows Explorer is not exposing its system tray.".to_string())?;
    let walker = unsafe { automation.RawViewWalker() }.map_err(|error| error.to_string())?;
    let mut scan = Scan {
        walker,
        nodes: 0,
        entries: Vec::new(),
    };
    let tray = unsafe { automation.ElementFromHandle(root) }.map_err(|error| error.to_string())?;
    scan.walk(&tray, root, 0, false);
    for (class, legacy) in [
        (w!("NotifyIconOverflowWindow"), true),
        (w!("TopLevelWindowForOverflowXamlIsland"), false),
    ] {
        if let Some(hwnd) = unsafe { FindWindowW(class, None) }
            .ok()
            .filter(|window| unsafe { IsWindowVisible(*window).as_bool() })
        {
            if let Ok(overflow) = unsafe { automation.ElementFromHandle(hwnd) } {
                scan.walk(&overflow, hwnd, 0, legacy);
            }
        }
    }
    Ok(scan.entries)
}

#[tauri::command]
pub(crate) async fn read_windows_tray() -> Result<Vec<TrayEntry>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let _scan = SCAN.lock().unwrap_or_else(|error| error.into_inner());
        let _apartment = WinRtApartment::enter();
        Ok(scan_tray()?.into_iter().map(|(entry, _)| entry).collect())
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
pub(crate) async fn open_windows_tray_item(id: String) -> Result<(), String> {
    if id.len() != 16 || !id.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        return Err("Refresh the Windows tray and select an item.".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let _scan = SCAN.lock().unwrap_or_else(|error| error.into_inner());
        let _apartment = WinRtApartment::enter();
        let (_, pattern) = scan_tray()?
            .into_iter()
            .find(|(entry, _)| entry.id == id)
            .ok_or("The Windows tray changed. Refresh it and try again.")?;
        let pattern = pattern.ok_or("Windows does not expose an open action for this item.")?;
        unsafe { pattern.Invoke() }
            .map_err(|error| format!("Windows could not open the tray item: {error}"))
    })
    .await
    .map_err(|error| error.to_string())?
}

#[cfg(test)]
mod tests {
    use super::classify;

    #[test]
    fn taskbar_buttons_and_unrelated_shell_controls_are_not_tray_items() {
        assert!(classify("SystemTray.NormalButton", "SystemTrayIcon", false));
        assert!(!classify("SystemTray.NormalButton", "Start", false));
        assert!(!classify("Taskbar.TaskListButton", "Button", false));
        assert!(classify("ToolbarWindow32", "", true));
    }
}
