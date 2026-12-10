use std::path::Path;

// The Windows key has one name per user, shared by every copy of Kestral, so it
// only goes when this data folder was the one using it.
pub fn retire(dir: &Path) {
    if std::fs::remove_file(dir.join("hello.json")).is_err() {
        return;
    }
    #[cfg(windows)]
    {
        use windows::core::HSTRING;
        use windows::Security::Credentials::KeyCredentialManager;
        unsafe {
            let _ = windows::Win32::System::Com::CoInitializeEx(None, windows::Win32::System::Com::COINIT_MULTITHREADED);
        }
        if let Ok(op) = KeyCredentialManager::DeleteAsync(&HSTRING::from("Kestral vault")) {
            let _ = op.get();
        }
    }
}
