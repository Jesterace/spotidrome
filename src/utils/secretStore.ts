import { isTauriApp } from "./platformFetch";

/**
 * Password storage in the OS keyring (KWallet on KDE), via Tauri commands in
 * src-tauri/src/secrets.rs. Outside the desktop app there is no keyring, so
 * the password is never persisted there at all.
 */
export const keyringAvailable = isTauriApp;

export function accountKey(serverUrl: string, username: string): string {
  return `${username}@${serverUrl}`;
}

export async function loadPassword(account: string): Promise<string | null> {
  if (!isTauriApp()) return null;
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<string | null>("secret_get", { account });
}

export async function savePassword(account: string, password: string): Promise<void> {
  if (!isTauriApp()) return;
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("secret_set", { account, password });
}

export async function deletePassword(account: string): Promise<void> {
  if (!isTauriApp()) return;
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("secret_delete", { account });
}

/** Tauri command errors arrive as plain strings; turn anything into readable text. */
export function errorText(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "string") return err;
  return "unknown error";
}
