use serde::Serialize;
use tauri::AppHandle;
use windows::UI::Notifications::Management::{
    UserNotificationListener, UserNotificationListenerAccessStatus,
};
use windows::UI::Notifications::{KnownNotificationBindings, NotificationKinds, UserNotification};

use crate::system::WinRtApartment;

const MAX_NOTIFICATIONS: u32 = 256;
const DISPLAY_LIMIT: usize = 50;
const WINDOWS_EPOCH_TICKS: i64 = 116_444_736_000_000_000;

#[derive(Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) enum Access {
    Allowed,
    Denied,
    NeedsConsent,
    Unavailable,
}

fn access(listener: &UserNotificationListener) -> Access {
    match listener.GetAccessStatus() {
        Ok(UserNotificationListenerAccessStatus::Allowed) => Access::Allowed,
        Ok(UserNotificationListenerAccessStatus::Denied) => Access::Denied,
        Ok(UserNotificationListenerAccessStatus::Unspecified) => Access::NeedsConsent,
        _ => Access::Unavailable,
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Notice {
    id: u32,
    app: String,
    title: String,
    body: String,
    created_at: i64,
}

#[derive(Serialize)]
pub(crate) struct NotificationFeed {
    access: Access,
    notices: Vec<Notice>,
}

fn text(value: &str, limit: usize) -> String {
    value
        .trim()
        .chars()
        .filter(|character| !character.is_control() || *character == '\n')
        .take(limit)
        .collect()
}

fn notice(item: UserNotification) -> Option<Notice> {
    let visual = item.Notification().ok()?.Visual().ok()?;
    let binding = visual
        .GetBinding(&KnownNotificationBindings::ToastGeneric().ok()?)
        .ok()?;
    let lines = binding.GetTextElements().ok()?;
    let mut content = (0..lines.Size().ok()?.min(8)).filter_map(|index| {
        let line = lines.GetAt(index).ok()?.Text().ok()?.to_string_lossy();
        let line = text(&line, 500);
        (!line.is_empty()).then_some(line)
    });
    let title = content.next()?;
    let body = text(&content.collect::<Vec<_>>().join("\n"), 1_200);
    let app = item
        .AppInfo()
        .and_then(|info| info.DisplayInfo())
        .and_then(|info| info.DisplayName())
        .map(|name| text(&name.to_string_lossy(), 100))
        .unwrap_or_else(|_| "Windows".into());
    Some(Notice {
        id: item.Id().ok()?,
        app,
        title,
        body,
        created_at: item
            .CreationTime()
            .ok()?
            .UniversalTime
            .saturating_sub(WINDOWS_EPOCH_TICKS)
            / 10_000,
    })
}

fn read_feed() -> Result<NotificationFeed, String> {
    let _apartment = WinRtApartment::enter();
    let Ok(listener) = UserNotificationListener::Current() else {
        return Ok(NotificationFeed {
            access: Access::Unavailable,
            notices: Vec::new(),
        });
    };
    let mut feed = NotificationFeed {
        access: access(&listener),
        notices: Vec::new(),
    };
    if feed.access != Access::Allowed {
        return Ok(feed);
    }
    let result = listener
        .GetNotificationsAsync(NotificationKinds::Toast)
        .and_then(|op| op.get());
    feed.access = access(&listener);
    if feed.access != Access::Allowed {
        return Ok(feed);
    }
    let items = result.map_err(|error| format!("Windows could not read notifications: {error}"))?;
    let size = items.Size().map_err(|error| error.to_string())?;
    feed.notices = (0..size.min(MAX_NOTIFICATIONS))
        .filter_map(|index| items.GetAt(index).ok().and_then(notice))
        .collect();
    feed.notices
        .sort_unstable_by_key(|item| std::cmp::Reverse((item.created_at, item.id)));
    feed.notices.truncate(DISPLAY_LIMIT);
    Ok(feed)
}

#[tauri::command]
pub(crate) async fn read_windows_notifications() -> Result<NotificationFeed, String> {
    tauri::async_runtime::spawn_blocking(read_feed)
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
pub(crate) async fn request_windows_notification_access(
    app: AppHandle,
) -> Result<NotificationFeed, String> {
    let (sender, receiver) = std::sync::mpsc::sync_channel(1);
    app.run_on_main_thread(move || {
        let request =
            UserNotificationListener::Current().and_then(|listener| listener.RequestAccessAsync());
        let _ = sender.send(request);
    })
    .map_err(|error| error.to_string())?;
    tauri::async_runtime::spawn_blocking(move || {
        let request = receiver
            .recv_timeout(std::time::Duration::from_secs(5))
            .map_err(|_| "Windows did not open the notification permission prompt.".to_string())?
            .map_err(|error| format!("Windows could not request notification access: {error}"))?;
        let _apartment = WinRtApartment::enter();
        request
            .get()
            .map_err(|error| format!("Windows could not grant notification access: {error}"))?;
        read_feed()
    })
    .await
    .map_err(|error| error.to_string())?
}

#[cfg(test)]
mod tests {
    use super::text;

    #[test]
    fn notification_text_preserves_lines_and_bounds_unicode() {
        assert_eq!(text("  🌿\0\nhello  ", 4), "🌿\nhe");
    }
}
