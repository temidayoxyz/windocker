use base64::{engine::general_purpose::STANDARD, Engine};
use serde::{Deserialize, Serialize};
use windows::core::PCWSTR;
use windows::Win32::Foundation::{LocalFree, HLOCAL};
use windows::Win32::Security::Cryptography::{
    CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
};

use crate::model::Config;

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Credentials {
    github: String,
    calendar: String,
    deepseek: String,
}

struct WindowsBlob(CRYPT_INTEGER_BLOB);

impl Drop for WindowsBlob {
    fn drop(&mut self) {
        if !self.0.pbData.is_null() {
            unsafe {
                std::ptr::write_bytes(self.0.pbData, 0, self.0.cbData as usize);
                let _ = LocalFree(Some(HLOCAL(self.0.pbData.cast())));
            }
        }
    }
}

fn transform(bytes: &mut [u8], protect: bool) -> Result<Vec<u8>, String> {
    let input = CRYPT_INTEGER_BLOB {
        cbData: u32::try_from(bytes.len()).map_err(|_| "Settings data is too large.")?,
        pbData: bytes.as_mut_ptr(),
    };
    let mut output = WindowsBlob(CRYPT_INTEGER_BLOB::default());
    unsafe {
        let result = if protect {
            CryptProtectData(
                &input,
                PCWSTR::null(),
                None,
                None,
                None,
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut output.0,
            )
        } else {
            CryptUnprotectData(
                &input,
                None,
                None,
                None,
                None,
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut output.0,
            )
        };
        result.map_err(|_| {
            "Windows could not process the protected settings for this user.".to_string()
        })?;
        if output.0.cbData == 0 {
            return Ok(Vec::new());
        }
        if output.0.pbData.is_null() {
            return Err("Windows returned invalid protected data.".into());
        }
        Ok(std::slice::from_raw_parts(output.0.pbData, output.0.cbData as usize).to_vec())
    }
}

pub(crate) fn seal(bytes: &[u8]) -> Result<String, String> {
    let mut buffer = bytes.to_vec();
    let encrypted = transform(&mut buffer, true);
    buffer.fill(0);
    encrypted.map(|data| STANDARD.encode(data))
}

pub(crate) fn encode(cfg: &Config) -> Result<Vec<u8>, String> {
    let mut disk = serde_json::to_value(cfg).map_err(|error| error.to_string())?;
    disk["userApps"] = serde_json::to_value(&cfg.user_apps).map_err(|error| error.to_string())?;
    if cfg.github_configured || cfg.calendar_configured || cfg.deepseek_configured {
        let credentials = Credentials {
            github: cfg.github_token.clone(),
            calendar: cfg.ical_url.clone(),
            deepseek: cfg.deepseek_key.clone(),
        };
        let mut json = serde_json::to_vec(&credentials).map_err(|error| error.to_string())?;
        let sealed = seal(&json);
        json.fill(0);
        disk["protectedCredentials"] = serde_json::Value::String(sealed?);
    }
    serde_json::to_vec_pretty(&disk).map_err(|error| error.to_string())
}

pub(crate) fn decode(mut disk: serde_json::Value) -> Result<Config, String> {
    let protected = disk
        .as_object_mut()
        .and_then(|object| object.remove("protectedCredentials"));
    let mut cfg = serde_json::from_value::<Config>(disk)
        .map_err(|_| "Invalid settings fields.".to_string())?;
    if let Some(protected) = protected {
        let envelope = protected
            .as_str()
            .ok_or("Invalid protected credential data.")?;
        let mut encrypted = STANDARD
            .decode(envelope)
            .map_err(|_| "Invalid protected credential data.")?;
        let mut json = transform(&mut encrypted, false)?;
        let decoded = serde_json::from_slice::<Credentials>(&json);
        json.fill(0);
        let decoded = decoded.map_err(|_| "Invalid protected credentials.")?;
        cfg.github_token = decoded.github;
        cfg.ical_url = decoded.calendar;
        cfg.deepseek_key = decoded.deepseek;
    }
    update_flags(&mut cfg);
    Ok(cfg)
}

pub(crate) fn update_flags(cfg: &mut Config) {
    cfg.github_configured = !cfg.github_token.is_empty();
    cfg.calendar_configured = !cfg.ical_url.is_empty();
    cfg.deepseek_configured = !cfg.deepseek_key.is_empty();
}
