//! Stores the Navidrome password in the OS keyring (KWallet / GNOME Keyring
//! via the Secret Service API) instead of in the webview's plain-text storage.
//! Keyring calls can block (e.g. while KWallet shows an unlock prompt), so
//! they run on a blocking thread rather than the UI thread.

const SERVICE: &str = "SpotiDrome";

fn entry(account: &str) -> Result<keyring::Entry, String> {
  keyring::Entry::new(SERVICE, account).map_err(|e| e.to_string())
}

/// Returns the saved password, or `None` if nothing is stored for `account`.
#[tauri::command]
pub async fn secret_get(account: String) -> Result<Option<String>, String> {
  tauri::async_runtime::spawn_blocking(move || match entry(&account)?.get_password() {
    Ok(password) => Ok(Some(password)),
    Err(keyring::Error::NoEntry) => Ok(None),
    Err(error) => Err(error.to_string()),
  })
  .await
  .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn secret_set(account: String, password: String) -> Result<(), String> {
  tauri::async_runtime::spawn_blocking(move || {
    entry(&account)?.set_password(&password).map_err(|e| e.to_string())
  })
  .await
  .map_err(|e| e.to_string())?
}

/// Removes the saved password; succeeds if there was nothing to remove.
#[tauri::command]
pub async fn secret_delete(account: String) -> Result<(), String> {
  tauri::async_runtime::spawn_blocking(move || match entry(&account)?.delete_credential() {
    Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
    Err(error) => Err(error.to_string()),
  })
  .await
  .map_err(|e| e.to_string())?
}
