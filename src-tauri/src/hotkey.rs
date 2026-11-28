use std::sync::mpsc;
use std::thread::{self, JoinHandle};
use std::time::Duration;

use tauri::AppHandle;
use windows::Win32::Foundation::{LPARAM, WPARAM};
use windows::Win32::System::Threading::GetCurrentThreadId;
use windows::Win32::UI::Input::KeyboardAndMouse::{
    RegisterHotKey, UnregisterHotKey, MOD_ALT, MOD_CONTROL, MOD_NOREPEAT, MOD_SHIFT, VK_SPACE,
};
use windows::Win32::UI::WindowsAndMessaging::{
    GetMessageW, PeekMessageW, PostThreadMessageW, MSG, PM_NOREMOVE, WM_HOTKEY, WM_QUIT,
};

const HOTKEY_ID: i32 = 1;

pub(crate) struct Hotkey {
    thread_id: u32,
    worker: Option<JoinHandle<()>>,
    pub(crate) label: &'static str,
}

impl Hotkey {
    pub(crate) fn start(app: &AppHandle) -> Option<Self> {
        let (registered, result) = mpsc::sync_channel(1);
        let app = app.clone();
        let worker = thread::Builder::new()
            .name("windocker-spotlight".into())
            .spawn(move || {
                let mut message = MSG::default();
                // A thread must have a message queue before other threads can post to it.
                let _ = unsafe { PeekMessageW(&mut message, None, 0, 0, PM_NOREMOVE) };
                let shortcuts = [
                    (MOD_CONTROL | MOD_ALT, "Ctrl+Alt+Space"),
                    (MOD_CONTROL | MOD_SHIFT, "Ctrl+Shift+Space"),
                ];
                let Some((_, label)) = shortcuts.into_iter().find(|(modifiers, _)| unsafe {
                    RegisterHotKey(
                        None,
                        HOTKEY_ID,
                        *modifiers | MOD_NOREPEAT,
                        u32::from(VK_SPACE.0),
                    )
                    .is_ok()
                }) else {
                    let _ = registered.send(None);
                    return;
                };

                if registered
                    .send(Some((unsafe { GetCurrentThreadId() }, label)))
                    .is_ok()
                {
                    while unsafe { GetMessageW(&mut message, None, 0, 0) }.0 > 0 {
                        if message.message == WM_HOTKEY && message.wParam.0 == HOTKEY_ID as usize {
                            super::lifecycle::open_background(&app, |app| {
                                super::lifecycle::open_spotlight(app, true)
                            });
                        }
                    }
                }
                let _ = unsafe { UnregisterHotKey(None, HOTKEY_ID) };
            })
            .ok()?;
        let (thread_id, label) = result.recv_timeout(Duration::from_secs(2)).ok()??;
        Some(Self {
            thread_id,
            worker: Some(worker),
            label,
        })
    }
}

impl Drop for Hotkey {
    fn drop(&mut self) {
        if unsafe { PostThreadMessageW(self.thread_id, WM_QUIT, WPARAM(0), LPARAM(0)) }.is_ok() {
            if let Some(worker) = self.worker.take() {
                let _ = worker.join();
            }
        }
    }
}
