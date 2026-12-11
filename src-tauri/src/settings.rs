use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;

use serde::{Deserialize, Serialize};

// App-level preferences the Rust side needs to know about (the window-close
// behaviour). Kept tiny and separate from the vault so it can be read before unlock.
#[derive(Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct AppSettings {
    pub minimize_to_tray: bool,
    pub onboarded: bool,
}

pub struct SettingsStore {
    path: PathBuf,
    // Mirrored as an atomic so the window-close handler can read it without a
    // lock on the UI thread.
    pub minimize_to_tray: AtomicBool,
    // Set when the user picks Exit from the tray, so the next close really quits
    // instead of hiding to the tray again.
    pub quitting: AtomicBool,
    inner: Mutex<AppSettings>,
}

impl SettingsStore {
    pub fn load(path: PathBuf) -> Self {
        let mut settings: AppSettings = std::fs::read(&path)
            .ok()
            .and_then(|b| serde_json::from_slice(&b).ok())
            .unwrap_or_default();
        if !settings.onboarded {
            settings.minimize_to_tray = true;
            settings.onboarded = true;
        }
        Self {
            minimize_to_tray: AtomicBool::new(settings.minimize_to_tray),
            quitting: AtomicBool::new(false),
            inner: Mutex::new(settings),
            path,
        }
    }

    fn persist(&self, s: &AppSettings) -> crate::error::Result<()> {
        let bytes = serde_json::to_vec_pretty(s).map_err(|e| crate::error::AppError::Other(e.to_string()))?;
        Ok(crate::util::atomic_write(&self.path, &bytes)?)
    }

    pub fn get(&self) -> AppSettings {
        self.inner.lock().unwrap().clone()
    }

    pub fn set_minimize_to_tray(&self, enabled: bool) -> crate::error::Result<()> {
        let mut s = self.inner.lock().unwrap();
        let next = AppSettings { minimize_to_tray: enabled, ..s.clone() };
        self.persist(&next)?;
        *s = next;
        self.minimize_to_tray.store(enabled, Ordering::SeqCst);
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn load(json: Option<&str>) -> bool {
        let dir = std::env::temp_dir().join(format!("kst-settings-{}", rand::random::<u64>()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("app_settings.json");
        if let Some(j) = json {
            std::fs::write(&path, j).unwrap();
        }
        let on = SettingsStore::load(path).minimize_to_tray.load(Ordering::SeqCst);
        let _ = std::fs::remove_dir_all(&dir);
        on
    }

    #[test]
    fn tray_is_on_unless_the_user_chose_quit() {
        assert!(load(None));
        assert!(load(Some(r#"{"minimizeToTray":false,"onboarded":false}"#)));
        assert!(!load(Some(r#"{"minimizeToTray":false,"onboarded":true}"#)));
        assert!(load(Some(r#"{"minimizeToTray":true,"onboarded":true}"#)));
    }
}
