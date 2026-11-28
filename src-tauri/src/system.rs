use std::time::Instant;

use sysinfo::{Disks, Networks, ProcessRefreshKind, ProcessesToUpdate, System};

use crate::model::{DiskStat, ProcStat};

pub struct Metrics {
    pub sys: System,
    pub networks: Networks,
    sampled_at: Instant,
    pub disks: Disks,
}

impl Metrics {
    pub fn new() -> Self {
        let mut sys = System::new();
        sys.refresh_memory();
        sys.refresh_cpu_usage();
        let networks = Networks::new_with_refreshed_list();
        Self {
            sys,
            networks,
            sampled_at: Instant::now(),
            disks: Disks::new_with_refreshed_list(),
        }
    }

    pub fn refresh(
        &mut self,
        want_processes: bool,
    ) -> (
        f32,
        u64,
        u64,
        u64,
        u64,
        f32,
        u64,
        Vec<ProcStat>,
        Vec<ProcStat>,
    ) {
        self.sys.refresh_cpu_usage();
        self.sys.refresh_memory();
        let cpu = self.sys.global_cpu_usage();
        let ram_used = self.sys.used_memory();
        let ram_total = self.sys.total_memory();
        self.networks.refresh(true);
        let now = Instant::now();
        let elapsed = now.duration_since(self.sampled_at).as_secs_f64();
        self.sampled_at = now;
        let (rx, tx) = sum_net(&self.networks);
        let down = bytes_per_second(rx, elapsed);
        let up = bytes_per_second(tx, elapsed);
        let info = ProcessRefreshKind::nothing().with_cpu().with_memory();
        if want_processes {
            self.sys
                .refresh_processes_specifics(ProcessesToUpdate::All, true, info);
        } else if let Ok(pid) = sysinfo::get_current_pid() {
            self.sys
                .refresh_processes_specifics(ProcessesToUpdate::Some(&[pid]), true, info);
        }
        let (self_cpu, self_mem) = self_usage(&self.sys);
        let (top_cpu, top_ram) = if want_processes {
            top_processes(&self.sys)
        } else {
            (Vec::new(), Vec::new())
        };
        (
            cpu, ram_used, ram_total, down, up, self_cpu, self_mem, top_cpu, top_ram,
        )
    }

    pub fn reset_network_window(&mut self) {
        self.networks.refresh(true);
        self.sampled_at = Instant::now();
    }

    pub fn disk_stats(&mut self) -> Vec<DiskStat> {
        self.disks.refresh(true);
        self.disks
            .list()
            .iter()
            .map(|disk| DiskStat {
                name: disk.name().to_string_lossy().to_string(),
                mount: disk.mount_point().to_string_lossy().to_string(),
                total: disk.total_space(),
                free: disk.available_space(),
            })
            .collect()
    }
}

fn sum_net(networks: &Networks) -> (u64, u64) {
    let mut rx = 0u64;
    let mut tx = 0u64;
    for data in networks.list().values() {
        rx += data.received();
        tx += data.transmitted();
    }
    (rx, tx)
}

fn bytes_per_second(bytes: u64, elapsed: f64) -> u64 {
    if elapsed > 0.0 {
        (bytes as f64 / elapsed).round() as u64
    } else {
        0
    }
}

fn self_usage(sys: &System) -> (f32, u64) {
    let Ok(pid) = sysinfo::get_current_pid() else {
        return (0.0, 0);
    };
    let Some(proc) = sys.process(pid) else {
        return (0.0, 0);
    };
    (proc.cpu_usage(), proc.memory())
}

fn top_processes(sys: &System) -> (Vec<ProcStat>, Vec<ProcStat>) {
    let mut rows: Vec<(String, f32, u64)> = sys
        .processes()
        .values()
        .map(|proc| {
            (
                proc.name().to_string_lossy().to_string(),
                proc.cpu_usage(),
                proc.memory(),
            )
        })
        .filter(|(_, cpu, mem)| *cpu > 0.4 || *mem > 40 * 1024 * 1024)
        .collect();
    let mut by_cpu = rows.clone();
    by_cpu.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));
    by_cpu.truncate(3);
    rows.sort_by_key(|row| std::cmp::Reverse(row.2));
    rows.truncate(3);
    let cpu = by_cpu
        .into_iter()
        .map(|(name, value, _)| ProcStat { name, value })
        .collect();
    let ram = rows
        .into_iter()
        .map(|(name, _, mem)| ProcStat {
            name,
            value: mem as f32 / (1024.0 * 1024.0),
        })
        .collect();
    (cpu, ram)
}

pub(crate) struct WinRtApartment(bool);

impl WinRtApartment {
    pub(crate) fn enter() -> Self {
        use windows::Win32::System::WinRT::{RoInitialize, RO_INIT_MULTITHREADED};
        Self(unsafe { RoInitialize(RO_INIT_MULTITHREADED) }.is_ok())
    }
}

impl Drop for WinRtApartment {
    fn drop(&mut self) {
        if self.0 {
            unsafe { windows::Win32::System::WinRT::RoUninitialize() };
        }
    }
}

pub fn media() -> Option<crate::model::MediaNow> {
    let _apartment = WinRtApartment::enter();
    use windows::Media::Control::{
        GlobalSystemMediaTransportControlsSessionManager,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus,
    };
    let manager = GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
        .ok()?
        .get()
        .ok()?;
    let session = manager.GetCurrentSession().ok()?;
    let props = session.TryGetMediaPropertiesAsync().ok()?.get().ok()?;
    let title = props
        .Title()
        .ok()
        .map(|s| s.to_string())
        .unwrap_or_default();
    let artist = props
        .Artist()
        .ok()
        .map(|s| s.to_string())
        .unwrap_or_default();
    if title.is_empty() && artist.is_empty() {
        return None;
    }
    let status = session
        .GetPlaybackInfo()
        .ok()
        .and_then(|info| info.PlaybackStatus().ok())
        .map(|status| match status {
            GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing => "playing",
            GlobalSystemMediaTransportControlsSessionPlaybackStatus::Paused => "paused",
            _ => "stopped",
        })
        .unwrap_or("stopped")
        .to_string();
    let timeline = session.GetTimelineProperties().ok();
    let position_sec = timeline
        .as_ref()
        .and_then(|t| t.Position().ok())
        .map(|t| t.Duration as f64 / 10_000_000.0)
        .unwrap_or(0.0);
    let duration_sec = timeline
        .as_ref()
        .and_then(|t| t.EndTime().ok())
        .map(|t| t.Duration as f64 / 10_000_000.0)
        .unwrap_or(0.0);
    Some(crate::model::MediaNow {
        title,
        artist,
        status,
        position_sec,
        duration_sec,
    })
}

pub fn media_command(command: &str) -> Result<(), String> {
    let _apartment = WinRtApartment::enter();
    use windows::Media::Control::GlobalSystemMediaTransportControlsSessionManager;
    let manager = GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
        .map_err(|e| e.to_string())?
        .get()
        .map_err(|e| e.to_string())?;
    let session = manager
        .GetCurrentSession()
        .map_err(|_| "Nothing is playing.".to_string())?;
    let op = match command {
        "play" => session.TryPlayAsync().map_err(|e| e.to_string())?,
        "pause" => session.TryPauseAsync().map_err(|e| e.to_string())?,
        "next" => session.TrySkipNextAsync().map_err(|e| e.to_string())?,
        "previous" => session.TrySkipPreviousAsync().map_err(|e| e.to_string())?,
        "toggle" => {
            let playing = session
                .GetPlaybackInfo()
                .ok()
                .and_then(|info| info.PlaybackStatus().ok())
                .map(|s| {
                    s == windows::Media::Control::GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing
                })
                .unwrap_or(false);
            if playing {
                session.TryPauseAsync().map_err(|e| e.to_string())?
            } else {
                session.TryPlayAsync().map_err(|e| e.to_string())?
            }
        }
        _ => return Err("Unknown media command.".into()),
    };
    if op.get().map_err(|error| error.to_string())? {
        Ok(())
    } else {
        Err("The current player declined that media command.".into())
    }
}

pub fn radios() -> (Option<bool>, Option<bool>) {
    let _apartment = WinRtApartment::enter();
    use windows::Devices::Radios::{Radio, RadioKind, RadioState};
    let Ok(list) = Radio::GetRadiosAsync().and_then(|op| op.get()) else {
        return (None, None);
    };
    let mut wifi = None;
    let mut bluetooth = None;
    let count = list.Size().unwrap_or(0);
    for index in 0..count {
        let Ok(radio) = list.GetAt(index) else {
            continue;
        };
        let Ok(kind) = radio.Kind() else { continue };
        let on = radio.State().ok().map(|s| s == RadioState::On);
        if let Some(on) = on {
            if kind == RadioKind::WiFi {
                wifi = Some(wifi.unwrap_or(false) || on);
            } else if kind == RadioKind::Bluetooth {
                bluetooth = Some(bluetooth.unwrap_or(false) || on);
            }
        }
    }
    (wifi, bluetooth)
}

pub fn toggle_radio(kind_name: &str) -> Result<(), String> {
    use windows::Devices::Radios::{Radio, RadioAccessStatus, RadioKind, RadioState};
    let _apartment = WinRtApartment::enter();
    let wanted = match kind_name {
        "wifi" => RadioKind::WiFi,
        "bluetooth" => RadioKind::Bluetooth,
        _ => return Err("Unknown radio.".into()),
    };
    let access = Radio::RequestAccessAsync()
        .and_then(|operation| operation.get())
        .map_err(|error| error.to_string())?;
    if access != RadioAccessStatus::Allowed {
        return Err(
            "Windows denied access to the radio. Open Windows settings to change it.".into(),
        );
    }
    let list = Radio::GetRadiosAsync()
        .map_err(|e| e.to_string())?
        .get()
        .map_err(|e| e.to_string())?;
    let count = list.Size().map_err(|error| error.to_string())?;
    let radios: Vec<_> = (0..count)
        .filter_map(|index| list.GetAt(index).ok())
        .filter(|radio| radio.Kind().is_ok_and(|kind| kind == wanted))
        .collect();
    if radios.is_empty() {
        return Err("That radio is not available. Open Windows settings.".into());
    }
    let is_on = radios
        .iter()
        .any(|radio| radio.State().is_ok_and(|state| state == RadioState::On));
    let state = if is_on {
        RadioState::Off
    } else {
        RadioState::On
    };
    for radio in radios {
        let result = radio
            .SetStateAsync(state)
            .and_then(|operation| operation.get())
            .map_err(|error| error.to_string())?;
        if result != RadioAccessStatus::Allowed {
            return Err("Windows declined the radio change. Open Windows settings.".into());
        }
    }
    Ok(())
}

struct PhysicalMonitors(Vec<windows::Win32::Devices::Display::PHYSICAL_MONITOR>);

impl PhysicalMonitors {
    fn open(handle: isize) -> Result<Self, String> {
        use windows::Win32::Devices::Display::{
            GetNumberOfPhysicalMonitorsFromHMONITOR, GetPhysicalMonitorsFromHMONITOR,
            PHYSICAL_MONITOR,
        };
        use windows::Win32::Graphics::Gdi::HMONITOR;
        if handle == 0 {
            return Err("The display is no longer available.".into());
        }
        let monitor = HMONITOR(handle as *mut _);
        unsafe {
            let mut count = 0;
            GetNumberOfPhysicalMonitorsFromHMONITOR(monitor, &mut count)
                .map_err(|error| error.to_string())?;
            let mut physical = Self(vec![PHYSICAL_MONITOR::default(); count as usize]);
            if count > 0 {
                GetPhysicalMonitorsFromHMONITOR(monitor, &mut physical.0)
                    .map_err(|error| error.to_string())?;
            }
            Ok(physical)
        }
    }
}

impl Drop for PhysicalMonitors {
    fn drop(&mut self) {
        use windows::Win32::Devices::Display::DestroyPhysicalMonitors;
        if !self.0.is_empty() {
            let _ = unsafe { DestroyPhysicalMonitors(&self.0) };
        }
    }
}

fn brightness_range(handle: windows::Win32::Foundation::HANDLE) -> Option<(u32, u32, u32)> {
    let (mut min, mut current, mut max) = (0, 0, 0);
    if handle.is_invalid() {
        return None;
    }
    let read = unsafe {
        windows::Win32::Devices::Display::GetMonitorBrightness(
            handle,
            &mut min,
            &mut current,
            &mut max,
        )
    };
    (read != 0 && max > min).then_some((min, current.clamp(min, max.max(min)), max))
}

pub fn brightness(monitor: isize) -> Option<u32> {
    let displays = PhysicalMonitors::open(monitor).ok()?;
    let (min, current, max) = displays
        .0
        .iter()
        .find_map(|display| brightness_range(display.hPhysicalMonitor))?;
    Some((100 * u64::from(current - min) / u64::from(max - min)) as u32)
}

pub fn set_brightness(monitor: isize, percent: u32) -> Result<(), String> {
    use windows::Win32::Devices::Display::SetMonitorBrightness;
    let displays = PhysicalMonitors::open(monitor)?;
    let mut supported = false;
    let mut denied = false;
    for display in &displays.0 {
        let handle = display.hPhysicalMonitor;
        if let Some((min, _, max)) = brightness_range(handle) {
            supported = true;
            let value =
                min + ((u64::from(percent.min(100)) * u64::from(max - min) + 50) / 100) as u32;
            denied |= unsafe { SetMonitorBrightness(handle, value) } == 0;
        }
    }
    if !supported {
        return Err("This display does not expose a brightness control.".into());
    }
    if denied {
        return Err("A display rejected the brightness change.".into());
    }
    Ok(())
}

pub use crate::native_wifi::{connect as connect_wifi, list as list_wifi_networks};

pub fn list_bluetooth_devices() -> Result<Vec<crate::model::BluetoothDevice>, String> {
    use windows::Devices::Bluetooth::{
        BluetoothConnectionStatus, BluetoothDevice, BluetoothLEDevice,
    };
    use windows::Devices::Enumeration::{DeviceInformation, DeviceInformationKind};

    let _apartment = WinRtApartment::enter();
    let selectors = [
        (
            BluetoothDevice::GetDeviceSelectorFromPairingState(true),
            false,
        ),
        (
            BluetoothLEDevice::GetDeviceSelectorFromPairingState(true),
            false,
        ),
        (
            BluetoothDevice::GetDeviceSelectorFromConnectionStatus(
                BluetoothConnectionStatus::Connected,
            ),
            true,
        ),
        (
            BluetoothLEDevice::GetDeviceSelectorFromConnectionStatus(
                BluetoothConnectionStatus::Connected,
            ),
            true,
        ),
    ];
    let mut devices = std::collections::HashMap::<String, crate::model::BluetoothDevice>::new();
    let mut scanned = false;
    let mut failure = None;
    for (selector, connected) in selectors {
        let entries = match selector
            .and_then(|selector| {
                DeviceInformation::FindAllAsyncWithKindAqsFilterAndAdditionalProperties(
                    &selector,
                    None,
                    DeviceInformationKind::AssociationEndpoint,
                )
            })
            .and_then(|operation| operation.get())
        {
            Ok(entries) => entries,
            Err(error) => {
                failure = Some(error);
                continue;
            }
        };
        scanned = true;
        for index in 0..entries.Size().unwrap_or(0) {
            let Ok(device) = entries.GetAt(index) else {
                continue;
            };
            let Ok(id) = device.Id() else { continue };
            let id = id.to_string();
            let name = device
                .Name()
                .map(|value| value.to_string())
                .unwrap_or_default();
            let paired = device
                .Pairing()
                .and_then(|pairing| pairing.IsPaired())
                .unwrap_or(false);
            let address = bluetooth_address(&id);
            let device = devices
                .entry(address.clone().unwrap_or(id))
                .or_insert_with(|| crate::model::BluetoothDevice {
                    name: if name.is_empty() {
                        "Bluetooth device".into()
                    } else {
                        name
                    },
                    address: address.unwrap_or_default(),
                    connected: false,
                    paired: false,
                });
            device.connected |= connected;
            device.paired |= paired;
        }
    }
    if !scanned {
        return Err(failure
            .map(|error| format!("Bluetooth devices could not be listed: {error}"))
            .unwrap_or_else(|| "Bluetooth devices could not be listed.".into()));
    }

    let mut devices: Vec<_> = devices.into_values().collect();
    devices.sort_by(|a, b| {
        b.connected
            .cmp(&a.connected)
            .then(a.name.cmp(&b.name))
            .then(a.address.cmp(&b.address))
    });
    Ok(devices)
}

fn bluetooth_address(id: &str) -> Option<String> {
    let bytes = id.as_bytes();
    bytes.windows(17).rev().find_map(|window| {
        window
            .iter()
            .enumerate()
            .all(|(index, byte)| {
                if index % 3 == 2 {
                    *byte == b':'
                } else {
                    byte.is_ascii_hexdigit()
                }
            })
            .then(|| String::from_utf8_lossy(window).to_ascii_uppercase())
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rates_use_elapsed_time_and_round_bytes_per_second() {
        assert_eq!(bytes_per_second(3072, 1.5), 2048);
        assert_eq!(bytes_per_second(55, 0.0), 0);
    }

    #[test]
    fn bluetooth_uses_remote_address_from_device_identity() {
        assert_eq!(
            bluetooth_address("BluetoothLE#BluetoothLE11:23:34:45:a5:a6-aa:bb:cc:dd:ee:ff"),
            Some("AA:BB:CC:DD:EE:FF".into())
        );
        assert_eq!(bluetooth_address("unknown"), None);
    }
}
