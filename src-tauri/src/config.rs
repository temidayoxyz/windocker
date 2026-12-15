use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use crate::model::{Config, Patch, Pin};

pub struct Store {
    pub(crate) path: PathBuf,
    config: Mutex<Arc<Config>>,
}

fn decode(bytes: &[u8]) -> Result<Option<Config>, String> {
    let Ok(value) = serde_json::from_slice::<serde_json::Value>(bytes) else {
        return Ok(None);
    };
    let Some(object) = value.as_object() else {
        return Ok(None);
    };
    let has_protected_credentials = object.contains_key("protectedCredentials");
    match crate::credentials::decode(value) {
        Ok(cfg) => Ok(Some(cfg)),
        Err(error) if has_protected_credentials => Err(error),
        Err(_) => Ok(None),
    }
}

fn uniquify_ids<'a>(ids: impl IntoIterator<Item = &'a mut String>, prefix: &str) -> bool {
    let mut seen = std::collections::HashSet::new();
    let mut changed = false;
    for id in ids {
        if id.is_empty() || !seen.insert(id.clone()) {
            *id = new_id(prefix);
            seen.insert(id.clone());
            changed = true;
        }
    }
    changed
}

fn repair_ids(cfg: &mut Config) -> bool {
    let mut changed = uniquify_ids(cfg.widgets.iter_mut().map(|item| &mut item.id), "w");
    changed |= uniquify_ids(cfg.todos.iter_mut().map(|item| &mut item.id), "t");
    changed |= uniquify_ids(cfg.notes.iter_mut().map(|item| &mut item.id), "n");
    changed |= uniquify_ids(cfg.events.iter_mut().map(|item| &mut item.id), "e");

    let mut groups = std::collections::HashSet::new();
    for group in &mut cfg.groups {
        if group.id.is_empty() || !groups.insert(group.id.clone()) {
            let duplicate_was_pinned = cfg
                .pins
                .iter()
                .any(|pin| matches!(pin, Pin::Group { id } if *id == group.id));
            group.id = new_id("g");
            groups.insert(group.id.clone());
            if duplicate_was_pinned {
                cfg.pins.push(Pin::Group {
                    id: group.id.clone(),
                });
            }
            changed = true;
        }
    }
    let length = cfg.pins.len();
    let mut seen = std::collections::HashSet::new();
    cfg.pins.retain(|pin| {
        let (kind, id) = match pin {
            Pin::App { id } => (0, id),
            Pin::Group { id } => (1, id),
            Pin::Folder { id, .. } => (2, id),
        };
        seen.insert((kind, id.clone()))
    });
    changed || length != cfg.pins.len()
}

fn read_optional(path: &Path) -> io::Result<Option<Vec<u8>>> {
    match fs::read(path) {
        Ok(bytes) => Ok(Some(bytes)),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error),
    }
}

pub(crate) fn atomic_write(path: &Path, bytes: &[u8]) -> io::Result<()> {
    let parent = path.parent().ok_or_else(|| {
        io::Error::new(
            io::ErrorKind::InvalidInput,
            "A destination directory is required",
        )
    })?;
    let mut pending = tempfile::NamedTempFile::new_in(parent)?;
    pending.write_all(bytes)?;
    pending.as_file().sync_all()?;
    pending.persist(path).map_err(|error| error.error)?;
    Ok(())
}

impl Store {
    pub fn open(dir: PathBuf) -> Result<Self, String> {
        fs::create_dir_all(&dir)
            .map_err(|error| format!("Cannot access the settings folder: {error}"))?;
        let path = dir.join("config.json");
        let backup_path = dir.join("config.json.bak");
        let primary =
            read_optional(&path).map_err(|error| format!("Cannot read settings: {error}"))?;
        let parsed_primary = primary.as_deref().map(decode).transpose();
        let is_corrupt = primary.is_some() && !matches!(&parsed_primary, Ok(Some(Some(_))));
        // The backup is only a fallback: an unreadable or damaged backup must
        // never block a valid primary, nor brick startup when both are damaged.
        let backup = read_optional(&backup_path).ok().flatten();
        let restore_backup = !matches!(&parsed_primary, Ok(Some(Some(_))));
        let mut config = match parsed_primary {
            Ok(Some(Some(cfg))) => cfg,
            _ => match backup.as_deref().map(decode).transpose() {
                Ok(Some(Some(cfg))) => cfg,
                // Damaged settings (e.g. a credential envelope sealed for another
                // user) fall back to defaults; the damaged bytes are preserved
                // below so nothing is silently discarded.
                _ => Config::default(),
            },
        };
        if config.version > Config::default().version {
            return Err("This settings file was created by a newer Windocker version.".into());
        }
        let previous_config = config.clone();
        let had_config = primary.is_some() || backup.is_some();
        if is_corrupt {
            let preserved = dir.join(format!("config.corrupt-{}.dpapi", uuid::Uuid::new_v4()));
            // Best effort: preserving the damaged bytes must not stop startup
            // now that unrecoverable settings fall back to defaults above.
            if let Ok(encoded) = crate::credentials::seal(primary.as_deref().unwrap()) {
                let _ = atomic_write(&preserved, encoded.as_bytes());
            }
        }

        let has_legacy_credentials = |bytes: &[u8]| {
            serde_json::from_slice::<serde_json::Value>(bytes)
                .ok()
                .is_some_and(|value| {
                    ["githubToken", "deepseekKey", "icalUrl"]
                        .iter()
                        .any(|key| value.get(*key).is_some())
                })
        };
        let mut migrated = primary.as_deref().is_some_and(has_legacy_credentials);
        if config.version < 4 {
            config.icon_pack = clean_icon_pack(&config.icon_pack);
            migrated = true;
        }
        if config.version < 5 {
            config.pins_initialized = config.first_launch_complete || !config.pins.is_empty();
            if !config.pomo_running {
                config.pomo_paused_ms = config
                    .pomo_deadline_ms
                    .take()
                    .map(|deadline| deadline.saturating_sub(chrono::Utc::now().timestamp_millis()))
                    .filter(|remaining| *remaining > 0);
            }
            if config.timer_paused_ms.is_some() {
                config.timer_deadline_ms = None;
            }
            config.version = 5;
            migrated = true;
        }
        migrated |= repair_ids(&mut config);
        if config
            .pins
            .iter()
            .any(|pin| matches!(pin, Pin::App { id } if id == "explorer"))
        {
            let count = config.pins.len();
            config
                .pins
                .retain(|pin| !matches!(pin, Pin::App { id } if id.ends_with("file explorer.lnk")));
            migrated |= count != config.pins.len();
        }
        let rounds = config.pomo_total_rounds.clamp(1, 12);
        let round = config.pomo_round.clamp(1, rounds);
        migrated |= rounds != config.pomo_total_rounds || round != config.pomo_round;
        config.pomo_total_rounds = rounds;
        config.pomo_round = round;

        if let Some(legacy_backup) = backup
            .as_deref()
            .filter(|bytes| has_legacy_credentials(bytes))
        {
            if let Some(backup_config) = decode(legacy_backup).ok().flatten() {
                atomic_write(&backup_path, &crate::credentials::encode(&backup_config)?)
                    .map_err(|error| format!("Cannot protect the settings backup: {error}"))?;
            }
        }
        if migrated || (restore_backup && had_config) {
            if migrated && !restore_backup {
                atomic_write(&backup_path, &crate::credentials::encode(&previous_config)?)
                    .map_err(|error| {
                        format!("Cannot back up settings before migration: {error}")
                    })?;
            }
            atomic_write(&path, &crate::credentials::encode(&config)?)
                .map_err(|error| format!("Cannot recover settings: {error}"))?;
        }

        Ok(Self {
            path,
            config: Mutex::new(Arc::new(config)),
        })
    }

    pub fn with_mut(&self, edit: impl FnOnce(&mut Config)) -> Result<Config, String> {
        self.try_with_mut(|cfg| {
            edit(cfg);
            Ok(())
        })
    }

    pub fn try_with_mut(
        &self,
        edit: impl FnOnce(&mut Config) -> Result<(), String>,
    ) -> Result<Config, String> {
        let mut current = self
            .config
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        let mut updated = current.as_ref().clone();
        edit(&mut updated)?;
        if updated == **current {
            return Ok(current.as_ref().clone());
        }
        updated.revision = current.revision.wrapping_add(1);
        crate::credentials::update_flags(&mut updated);
        let bytes = crate::credentials::encode(&updated)?;

        if self.path.is_file() {
            let previous = crate::credentials::encode(&current)?;
            atomic_write(&self.path.with_extension("json.bak"), &previous)
                .map_err(|error| format!("Could not back up settings: {error}"))?;
        }
        atomic_write(&self.path, &bytes)
            .map_err(|error| format!("Could not save settings: {error}"))?;
        *current = Arc::new(updated);
        Ok(current.as_ref().clone())
    }

    pub fn snapshot_config(&self) -> Arc<Config> {
        self.config
            .lock()
            .unwrap_or_else(|error| error.into_inner())
            .clone()
    }

    pub fn apply_patch(&self, patch: Patch) -> Result<Config, String> {
        let calendar_url = patch.ical_url.as_deref().map(sanitize_url).transpose()?;
        if [&patch.github_token, &patch.deepseek_key]
            .iter()
            .any(|key| key.as_ref().is_some_and(|value| value.len() > 4096))
        {
            return Err("The provider credential is too long.".into());
        }
        self.with_mut(|cfg| {
            if let Some(v) = patch.style {
                cfg.style = clean_style(&v);
            }
            if let Some(v) = patch.accent {
                if is_hex(&v) {
                    cfg.accent = v;
                }
            }
            if let Some(v) = patch.edge {
                if v == "top" || v == "bottom" {
                    cfg.edge = v;
                }
            }
            if let Some(v) = patch.layout {
                if v == "pill" || v == "full" {
                    cfg.layout = v;
                }
            }
            if let Some(v) = patch.scale {
                cfg.scale = v.clamp(0.75, 1.45);
            }
            if let Some(v) = patch.magnification_amount {
                cfg.magnification_amount = v.clamp(0.0, 1.6);
            }
            if let Some(v) = patch.spacing {
                cfg.spacing = v.min(24);
            }
            if let Some(v) = patch.padding {
                cfg.padding = v.min(24);
            }
            if let Some(v) = patch.edge_distance {
                cfg.edge_distance = v.min(80);
            }
            if let Some(v) = patch.auto_hide {
                cfg.auto_hide = v;
            }
            if let Some(v) = patch.magnification {
                cfg.magnification = v;
            }
            if let Some(v) = patch.show_labels {
                cfg.show_labels = v;
            }
            if let Some(v) = patch.previews {
                cfg.previews = v;
            }
            if let Some(v) = patch.dynamic_island {
                cfg.dynamic_island = v;
            }
            if let Some(v) = patch.lock_dock {
                cfg.lock_dock = v;
            }
            if let Some(v) = patch.taskbar_mode {
                if matches!(v.as_str(), "untouched" | "autohide" | "hidden") {
                    cfg.taskbar_mode = v;
                }
            }
            if let Some(v) = patch.display_mode {
                if matches!(v.as_str(), "primary" | "follow" | "all") {
                    cfg.display_mode = v;
                }
            }
            if let Some(v) = patch.clock_24h {
                cfg.clock_24h = v;
            }
            if let Some(v) = patch.launch_at_startup {
                cfg.launch_at_startup = v;
            }
            if let Some(v) = patch.icon_pack {
                cfg.icon_pack = clean_icon_pack(&v);
            }
            if let Some(v) = patch.squircle_wrap {
                cfg.squircle_wrap = v;
            }
            if let Some(v) = patch.show_running_apps {
                cfg.show_running_apps = v;
            }
            if let Some(v) = patch.dock_divider {
                cfg.dock_divider = v;
            }
            if let Some(v) = patch.native_blur {
                cfg.native_blur = v;
            }
            if let Some(v) = patch.auto_pause_meeting {
                cfg.auto_pause_meeting = v;
            }
            if let Some(v) = patch.custom_icons {
                cfg.custom_icons = v;
            }
            if let Some(v) = patch.weather_query {
                cfg.weather_query = v.chars().take(80).collect();
            }
            if let Some(v) = patch.github_token {
                cfg.github_token = v.trim().to_string();
            }
            if let Some(v) = calendar_url {
                cfg.ical_url = v;
            }
            if let Some(v) = patch.deepseek_key {
                cfg.deepseek_key = v.trim().to_string();
            }
            if let Some(v) = patch.currency_from {
                cfg.currency_from = v.chars().take(6).collect();
            }
            if let Some(v) = patch.currency_to {
                cfg.currency_to = v.chars().take(6).collect();
            }
            if let Some(v) = patch.currency_amount {
                cfg.currency_amount = v.clamp(0.0, 1_000_000_000.0);
            }
            if let Some(v) = patch.world_cities {
                cfg.world_cities = v.into_iter().take(4).collect();
            }
            if let Some(v) = patch.first_launch_complete {
                cfg.first_launch_complete = v;
            }
            if let Some(v) = patch.timer_deadline_ms {
                cfg.timer_deadline_ms = v;
            }
            if let Some(v) = patch.timer_paused_ms {
                cfg.timer_paused_ms = v;
            }
            if let Some(v) = patch.stopwatch_accum_ms {
                cfg.stopwatch_accum_ms = v.max(0);
            }
            if let Some(v) = patch.stopwatch_started_ms {
                cfg.stopwatch_started_ms = v;
            }
            if let Some(v) = patch.pomo_deadline_ms {
                cfg.pomo_deadline_ms = v;
            }
            if let Some(v) = patch.pomo_paused_ms {
                cfg.pomo_paused_ms = v.map(|ms| ms.max(0));
            }
            if let Some(v) = patch.pomo_phase {
                if v == "focus" || v == "break" {
                    cfg.pomo_phase = v;
                }
            }
            if let Some(v) = patch.pomo_running {
                cfg.pomo_running = v;
            }
            if let Some(v) = patch.pomo_focus_min {
                cfg.pomo_focus_min = v.clamp(1, 180);
            }
            if let Some(v) = patch.pomo_break_min {
                cfg.pomo_break_min = v.clamp(1, 60);
            }
            if let Some(v) = patch.pomo_round {
                cfg.pomo_round = v.clamp(1, 12);
            }
            if let Some(v) = patch.pomo_total_rounds {
                cfg.pomo_total_rounds = v.clamp(1, 12);
            }
            cfg.pomo_round = cfg.pomo_round.clamp(1, cfg.pomo_total_rounds);
        })
    }
}

fn clean_style(v: &str) -> String {
    match v {
        "liquid-glass" | "glass" | "ios" | "midnight" | "black" | "white" | "clear" => {
            v.to_string()
        }
        _ => "liquid-glass".into(),
    }
}

fn clean_icon_pack(v: &str) -> String {
    match v {
        "windocker" | "squircle" | "dark" | "original" => v.to_string(),
        "glass" => "squircle".into(),
        "native" => "original".into(),
        _ => "windocker".into(),
    }
}

fn is_hex(v: &str) -> bool {
    let s = v.strip_prefix('#').unwrap_or(v);
    s.len() == 6 && s.chars().all(|c| c.is_ascii_hexdigit())
}

fn sanitize_url(value: &str) -> Result<String, String> {
    let value = value.trim();
    if value.is_empty() {
        return Ok(String::new());
    }
    let invalid = || "Enter a valid HTTPS calendar URL.".to_string();
    if value.len() > 8192 {
        return Err(invalid());
    }
    let url = url::Url::parse(value).map_err(|_| invalid())?;
    if url.scheme() != "https"
        || url.host_str().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return Err(invalid());
    }
    Ok(url.into())
}

pub fn new_id(prefix: &str) -> String {
    format!("{prefix}-{}", uuid::Uuid::new_v4())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn explicit_null_clears_deadlines_without_changing_omitted_fields() {
        let dir = tempfile::tempdir().unwrap();
        let store = Store::open(dir.path().to_path_buf()).unwrap();
        store
            .with_mut(|c| {
                c.timer_deadline_ms = Some(101);
                c.timer_paused_ms = Some(202);
                c.stopwatch_started_ms = Some(303);
                c.pomo_deadline_ms = Some(404);
            })
            .unwrap();
        store
            .apply_patch(
                serde_json::from_value(serde_json::json!({
                    "timerDeadlineMs": null,
                    "stopwatchStartedMs": null,
                    "pomoDeadlineMs": null
                }))
                .unwrap(),
            )
            .unwrap();
        let saved = store.snapshot_config();
        assert_eq!(saved.timer_deadline_ms, None);
        assert_eq!(saved.timer_paused_ms, Some(202));
        assert_eq!(saved.stopwatch_started_ms, None);
        assert_eq!(saved.pomo_deadline_ms, None);
    }

    #[test]
    fn magnification_amount_defaults_to_one_and_clamps_to_the_supported_range() {
        let dir = tempfile::tempdir().unwrap();
        let store = Store::open(dir.path().to_path_buf()).unwrap();
        assert_eq!(store.snapshot_config().magnification_amount, 1.0);
        for (given, expected) in [(2.5, 1.6), (-1.0, 0.0), (0.5, 0.5), (1.6, 1.6), (0.0, 0.0)] {
            let saved = store
                .apply_patch(
                    serde_json::from_value(serde_json::json!({
                        "magnificationAmount": given
                    }))
                    .unwrap(),
                )
                .unwrap();
            assert_eq!(saved.magnification_amount, expected, "input {given}");
        }
    }

    #[test]
    fn failed_disk_write_keeps_the_published_config_unchanged() {
        let dir = tempfile::tempdir().unwrap();
        let store = Store::open(dir.path().to_path_buf()).unwrap();
        fs::create_dir(&store.path).unwrap();
        let previous = store.snapshot_config().weather_query.clone();
        assert!(store
            .with_mut(|c| c.weather_query = "Test city".into())
            .is_err());
        assert_eq!(store.snapshot_config().weather_query, previous);
    }

    #[test]
    fn concurrent_writes_keep_the_latest_complete_revision_on_disk() {
        let dir = tempfile::tempdir().unwrap();
        let store = Store::open(dir.path().to_path_buf()).unwrap();
        std::thread::scope(|scope| {
            for worker in 0..4 {
                let store = &store;
                scope.spawn(move || {
                    for item in 0..4 {
                        store
                            .with_mut(|cfg| {
                                cfg.todos.push(crate::model::Todo {
                                    id: new_id("t"),
                                    text: format!("Worker {worker}, item {item}"),
                                    done: false,
                                })
                            })
                            .unwrap();
                    }
                });
            }
        });
        let reopened = Store::open(dir.path().to_path_buf())
            .unwrap()
            .snapshot_config();
        assert_eq!(reopened.revision, 16);
        assert_eq!(reopened.todos.len(), 16);
        assert_eq!(
            reopened
                .todos
                .iter()
                .map(|todo| &todo.id)
                .collect::<std::collections::HashSet<_>>()
                .len(),
            16
        );
    }

    #[test]
    fn corrupt_primary_recovers_last_backup_and_preserves_damaged_bytes() {
        let dir = tempfile::tempdir().unwrap();
        let store = Store::open(dir.path().to_path_buf()).unwrap();
        store
            .with_mut(|cfg| cfg.weather_query = "Lagos".into())
            .unwrap();
        store
            .with_mut(|cfg| cfg.weather_query = "London".into())
            .unwrap();
        fs::write(&store.path, b"incomplete config").unwrap();
        let recovered = Store::open(dir.path().to_path_buf()).unwrap();
        assert_eq!(recovered.snapshot_config().weather_query, "Lagos");
        assert!(fs::read_dir(dir.path())
            .unwrap()
            .flatten()
            .any(|entry| entry
                .file_name()
                .to_string_lossy()
                .starts_with("config.corrupt-")));
    }

    #[test]
    fn damaged_credential_envelope_recovers_an_intact_backup() {
        let dir = tempfile::tempdir().unwrap();
        let store = Store::open(dir.path().to_path_buf()).unwrap();
        store
            .with_mut(|cfg| cfg.github_token = "backup-credential".into())
            .unwrap();
        store
            .with_mut(|cfg| cfg.weather_query = "Lagos".into())
            .unwrap();

        let mut broken: serde_json::Value =
            serde_json::from_slice(&fs::read(&store.path).unwrap()).unwrap();
        broken["protectedCredentials"] = serde_json::Value::String("invalid base64!".into());
        fs::write(&store.path, serde_json::to_vec(&broken).unwrap()).unwrap();

        let recovered = Store::open(dir.path().to_path_buf()).unwrap();
        assert_eq!(
            recovered.snapshot_config().github_token,
            "backup-credential"
        );
        assert_eq!(
            recovered.snapshot_config().weather_query,
            Config::default().weather_query
        );
    }

    #[test]
    fn damaged_credential_envelope_without_backup_recovers_to_defaults() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("config.json");
        fs::write(
            &path,
            br#"{"version":5,"weatherQuery":"Lagos","protectedCredentials":"invalid base64!"}"#,
        )
        .unwrap();

        let recovered = Store::open(dir.path().to_path_buf()).unwrap();
        let cfg = recovered.snapshot_config();
        assert_eq!(cfg.weather_query, Config::default().weather_query);
        assert!(cfg.github_token.is_empty());
        // The damaged bytes are preserved (sealed) instead of being silently dropped.
        assert!(fs::read_dir(dir.path())
            .unwrap()
            .flatten()
            .any(|entry| entry
                .file_name()
                .to_string_lossy()
                .starts_with("config.corrupt-")));
        // And the recovered settings are usable/reopenable.
        assert!(Store::open(dir.path().to_path_buf()).is_ok());
    }

    #[test]
    fn damaged_credential_envelopes_in_primary_and_backup_recover_to_defaults() {
        let dir = tempfile::tempdir().unwrap();
        for name in ["config.json", "config.json.bak"] {
            fs::write(
                dir.path().join(name),
                br#"{"version":5,"protectedCredentials":"invalid base64!"}"#,
            )
            .unwrap();
        }

        let recovered = Store::open(dir.path().to_path_buf()).unwrap();
        assert_eq!(
            recovered.snapshot_config().weather_query,
            Config::default().weather_query
        );
    }

    #[test]
    fn unreadable_backup_does_not_block_a_valid_primary() {
        let dir = tempfile::tempdir().unwrap();
        let store = Store::open(dir.path().to_path_buf()).unwrap();
        store
            .with_mut(|cfg| cfg.weather_query = "Lagos".into())
            .unwrap();
        store
            .with_mut(|cfg| cfg.weather_query = "London".into())
            .unwrap();
        // Replace the backup file with a directory so reading it fails.
        let backup_path = store.path.with_extension("json.bak");
        fs::remove_file(&backup_path).unwrap();
        fs::create_dir(&backup_path).unwrap();

        let reopened = Store::open(dir.path().to_path_buf()).unwrap();
        assert_eq!(reopened.snapshot_config().weather_query, "London");
    }

    #[test]
    fn legacy_provider_key_is_migrated_without_exposing_it_to_the_frontend_or_backup() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("config.json");
        fs::write(&path, br#"{"version":4,"firstLaunchComplete":true,"githubToken":"synthetic-key-for-test","weatherQuery":"Lagos"}"#).unwrap();
        let store = Store::open(dir.path().to_path_buf()).unwrap();
        let cfg = store.snapshot_config();
        assert!(cfg.github_configured);
        assert_eq!(cfg.weather_query, "Lagos");
        assert!(!serde_json::to_string(cfg.as_ref())
            .unwrap()
            .contains("synthetic-key-for-test"));
        for path in [&path, &path.with_extension("json.bak")] {
            let text = fs::read_to_string(path).unwrap();
            assert!(text.contains("protectedCredentials"));
            assert!(!text.contains("synthetic-key-for-test"));
        }
        assert_eq!(
            Store::open(dir.path().to_path_buf())
                .unwrap()
                .snapshot_config()
                .github_token,
            "synthetic-key-for-test"
        );
    }
}
