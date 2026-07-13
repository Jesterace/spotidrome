import { useAuthStore } from "../store/authStore";
import type { SubsonicCredentials } from "../api/subsonic";

/** Only call this from within the authenticated app shell, where credentials are guaranteed. */
export function useCredentials(): SubsonicCredentials {
  const credentials = useAuthStore((s) => s.credentials);
  if (!credentials) {
    throw new Error("useCredentials called before authentication");
  }
  return credentials;
}
