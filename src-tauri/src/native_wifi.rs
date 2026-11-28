use std::time::{Duration, Instant};

use windows::core::{GUID, PCWSTR};
use windows::Win32::Foundation::{HANDLE, WIN32_ERROR};
use windows::Win32::NetworkManagement::WiFi::*;

use crate::model::WifiNetwork;

struct Client(HANDLE);

impl Client {
    fn open() -> Result<Self, String> {
        let mut handle = HANDLE::default();
        let mut version = 0;
        wlan_result(unsafe { WlanOpenHandle(2, None, &mut version, &mut handle) })?;
        Ok(Self(handle))
    }

    fn networks(&self) -> Result<Vec<Network>, String> {
        let mut interfaces = WlanAllocation::<WLAN_INTERFACE_INFO_LIST>::default();
        wlan_result(unsafe { WlanEnumInterfaces(self.0, None, &mut interfaces.0) })?;
        if interfaces.0.is_null() {
            return Err("Windows did not return wireless adapters.".into());
        }
        let count = unsafe { (*interfaces.0).dwNumberOfItems };
        if count == 0 {
            return Err("No wireless adapter is available.".into());
        }
        let rows = unsafe {
            std::ptr::addr_of!((*interfaces.0).InterfaceInfo).cast::<WLAN_INTERFACE_INFO>()
        };
        let interfaces = unsafe { std::slice::from_raw_parts(rows, count as usize) };

        let mut found = Vec::new();
        let mut failure = None;
        let mut queried = false;
        for interface in interfaces {
            match self.visible_networks(&interface.InterfaceGuid) {
                Ok(mut networks) => {
                    found.append(&mut networks);
                    queried = true;
                }
                Err(error) => failure = Some(error),
            }
        }
        if queried {
            Ok(found)
        } else {
            Err(failure.unwrap_or_else(|| "No wireless adapter responded.".into()))
        }
    }

    fn visible_networks(&self, interface: &GUID) -> Result<Vec<Network>, String> {
        let mut networks = WlanAllocation::<WLAN_AVAILABLE_NETWORK_LIST>::default();
        wlan_result(unsafe {
            WlanGetAvailableNetworkList(self.0, interface, 0, None, &mut networks.0)
        })?;
        if networks.0.is_null() {
            return Err("Windows did not return wireless networks.".into());
        }
        let count = unsafe { (*networks.0).dwNumberOfItems };
        if count == 0 {
            return Ok(Vec::new());
        }
        let rows =
            unsafe { std::ptr::addr_of!((*networks.0).Network).cast::<WLAN_AVAILABLE_NETWORK>() };
        let networks = unsafe { std::slice::from_raw_parts(rows, count as usize) };
        Ok(networks
            .iter()
            .filter_map(|network| Network::from_windows(*interface, network))
            .collect())
    }

    fn current_matches(&self, network: &Network) -> Result<bool, String> {
        let mut current = WlanAllocation::<core::ffi::c_void>::default();
        let mut size = 0;
        let result = unsafe {
            WlanQueryInterface(
                self.0,
                &network.interface,
                wlan_intf_opcode_current_connection,
                None,
                &mut size,
                &mut current.0,
                None,
            )
        };
        if result == 5023 || result == 1168 {
            return Ok(false);
        }
        wlan_result(result)?;
        if size < std::mem::size_of::<WLAN_CONNECTION_ATTRIBUTES>() as u32 || current.0.is_null() {
            return Ok(false);
        }
        let attributes = unsafe { &*current.0.cast::<WLAN_CONNECTION_ATTRIBUTES>() };
        Ok(attributes.isState == wlan_interface_state_connected
            && ssid_bytes(&attributes.wlanAssociationAttributes.dot11Ssid)
                == ssid_bytes(&network.ssid)
            && network
                .profile
                .as_ref()
                .is_none_or(|profile| wide_name(profile) == wide_name(&attributes.strProfileName)))
    }
}

impl Drop for Client {
    fn drop(&mut self) {
        unsafe { WlanCloseHandle(self.0, None) };
    }
}

struct WlanAllocation<T>(*mut T);

impl<T> Default for WlanAllocation<T> {
    fn default() -> Self {
        Self(std::ptr::null_mut())
    }
}

impl<T> Drop for WlanAllocation<T> {
    fn drop(&mut self) {
        if !self.0.is_null() {
            unsafe { WlanFreeMemory(self.0.cast()) };
        }
    }
}

struct Network {
    interface: GUID,
    ssid: DOT11_SSID,
    bss_type: DOT11_BSS_TYPE,
    profile: Option<[u16; 256]>,
    connectable: bool,
    secured: bool,
    entry: WifiNetwork,
}

impl Network {
    fn from_windows(interface: GUID, network: &WLAN_AVAILABLE_NETWORK) -> Option<Self> {
        let raw_ssid = ssid_bytes(&network.dot11Ssid);
        if raw_ssid.is_empty() {
            return None;
        }
        let profile = (network.dwFlags & WLAN_AVAILABLE_NETWORK_HAS_PROFILE != 0
            && network.strProfileName[0] != 0)
            .then_some(network.strProfileName);
        let secured = network.bSecurityEnabled.as_bool();
        let security = if secured {
            match network.dot11DefaultAuthAlgorithm.0 {
                1 | 2 => "WEP",
                3..=5 => "WPA",
                6 | 7 => "WPA2",
                8 | 9 | 11 => "WPA3",
                10 => "Enhanced Open",
                _ => "Secured",
            }
        } else {
            "Open"
        };

        Some(Self {
            interface,
            ssid: network.dot11Ssid,
            bss_type: network.dot11BssType,
            connectable: network.bNetworkConnectable.as_bool(),
            profile,
            secured,
            entry: WifiNetwork {
                id: network_id(interface, network),
                ssid: String::from_utf8_lossy(raw_ssid).into_owned(),
                signal: network.wlanSignalQuality.min(100),
                security: security.into(),
                connected: network.dwFlags & WLAN_AVAILABLE_NETWORK_CONNECTED != 0,
            },
        })
    }
}

fn wide_name(name: &[u16]) -> &[u16] {
    name.split(|unit| *unit == 0).next().unwrap_or_default()
}

fn ssid_bytes(ssid: &DOT11_SSID) -> &[u8] {
    &ssid.ucSSID[..(ssid.uSSIDLength as usize).min(ssid.ucSSID.len())]
}

fn network_id(interface: GUID, network: &WLAN_AVAILABLE_NETWORK) -> String {
    use std::hash::{Hash, Hasher};
    let mut hash = std::collections::hash_map::DefaultHasher::new();
    interface.hash(&mut hash);
    ssid_bytes(&network.dot11Ssid).hash(&mut hash);
    network.dot11BssType.0.hash(&mut hash);
    network.dot11DefaultAuthAlgorithm.0.hash(&mut hash);
    wide_name(&network.strProfileName).hash(&mut hash);
    format!("{:016x}", hash.finish())
}

fn wlan_result(code: u32) -> Result<(), String> {
    match code {
        0 => Ok(()),
        5 => Err("Windows denied Wi-Fi access. Check location permission or open Windows Wi-Fi settings.".into()),
        1062 => Err("The Windows WLAN AutoConfig service is stopped.".into()),
        2150899714 => Err("Wi-Fi is turned off on this adapter.".into()),
        _ => Err(format!("Windows Wi-Fi error {code}: {}", WIN32_ERROR(code).to_hresult().message())),
    }
}

pub fn list() -> Result<Vec<WifiNetwork>, String> {
    let mut networks = Client::open()?.networks()?;
    networks.sort_by(|a, b| {
        b.entry
            .connected
            .cmp(&a.entry.connected)
            .then(b.entry.signal.cmp(&a.entry.signal))
            .then(a.entry.ssid.cmp(&b.entry.ssid))
    });
    let mut seen = std::collections::HashSet::new();
    Ok(networks
        .into_iter()
        .filter_map(|network| {
            seen.insert(network.entry.id.clone())
                .then_some(network.entry)
        })
        .take(60)
        .collect())
}

pub fn connect(id: &str) -> Result<(), String> {
    let client = Client::open()?;
    let mut network = client
        .networks()?
        .into_iter()
        .find(|network| network.entry.id == id)
        .ok_or("This network is no longer available. Refresh the network list.")?;
    if network.entry.connected {
        return Ok(());
    }
    if !network.connectable {
        return Err("Windows cannot connect to this network. Open Wi-Fi settings.".into());
    }
    let mut parameters = WLAN_CONNECTION_PARAMETERS {
        dot11BssType: network.bss_type,
        ..Default::default()
    };
    if let Some(profile) = &network.profile {
        parameters.wlanConnectionMode = wlan_connection_mode_profile;
        parameters.strProfile = PCWSTR(profile.as_ptr());
    } else if !network.secured {
        parameters.wlanConnectionMode = wlan_connection_mode_discovery_unsecure;
        parameters.pDot11Ssid = &mut network.ssid;
    } else {
        return Err(
            "This network needs a saved profile. Open Windows Wi-Fi settings to enter credentials."
                .into(),
        );
    }
    wlan_result(unsafe { WlanConnect(client.0, &network.interface, &parameters, None) })?;

    let deadline = Instant::now() + Duration::from_secs(8);
    while Instant::now() < deadline {
        if client.current_matches(&network)? {
            return Ok(());
        }
        std::thread::sleep(Duration::from_millis(250));
    }
    Err("Windows did not confirm the connection. Check Wi-Fi settings.".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wifi_identity_uses_raw_ssid_and_saved_profile() {
        let mut first = WLAN_AVAILABLE_NETWORK::default();
        first.dot11Ssid.uSSIDLength = 1;
        first.dot11Ssid.ucSSID[0] = 0x80;
        let mut second = first;
        second.dot11Ssid.ucSSID[0] = 0x81;
        let interface = GUID::from_u128(9);
        assert_ne!(
            network_id(interface, &first),
            network_id(interface, &second)
        );
        first = second;
        second.strProfileName[0] = b'P' as u16;
        assert_ne!(
            network_id(interface, &first),
            network_id(interface, &second)
        );
        assert_ne!(
            network_id(interface, &first),
            network_id(GUID::from_u128(10), &first)
        );
    }
}
