import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, Plus } from "lucide-react";
import { lidarrApi, lidarrSearchPageUrl, normalizeArtistName, pickExactMatch } from "../api/lidarr";
import { useLidarrStore } from "../store/lidarrStore";
import { showError, showInfo } from "../store/toastStore";
import { openExternal } from "../utils/openExternal";

/**
 * Adds an artist to Lidarr for new releases only (no downloads). Only adds on
 * an exact name match; otherwise opens Lidarr's own search page instead.
 */
export default function AddToLidarrButton({ name }: { name: string }) {
  const navigate = useNavigate();
  const settings = useLidarrStore((s) => s.settings);
  const apiKey = useLidarrStore((s) => s.apiKey);
  // Built here (not in a store selector) so the selector result stays stable.
  const connection = settings && apiKey ? { url: settings.url, apiKey } : null;
  const knownArtists = useLidarrStore((s) => s.knownArtists);
  const markAdded = useLidarrStore((s) => s.markAdded);
  const [busy, setBusy] = useState(false);

  const pill = "flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold transition";

  if (!settings || !connection) {
    return (
      <button
        type="button"
        onClick={() => navigate("/settings")}
        className={`${pill} border border-border text-text-subtle hover:text-text-primary`}
        title="Connect Lidarr in Settings to add artists"
      >
        Set up Lidarr
      </button>
    );
  }

  if (knownArtists?.has(normalizeArtistName(name))) {
    return (
      <span className={`${pill} text-spotify-green`}>
        <Check className="h-3.5 w-3.5" aria-hidden="true" /> In Lidarr
      </span>
    );
  }

  async function add() {
    if (!connection || !settings) return;
    setBusy(true);
    try {
      const results = await lidarrApi.lookup(connection, name);
      const match = pickExactMatch(results, name);
      if (!match) {
        openExternal(lidarrSearchPageUrl(settings.url, name));
        showInfo(`No exact match for ${name}. Opened Lidarr's search so you can pick.`);
        return;
      }
      if (match.id) {
        markAdded(name);
        showInfo(`${name} is already in Lidarr`);
        return;
      }
      await lidarrApi.addArtist(connection, match, settings);
      markAdded(name);
      showInfo(`Added ${name} to Lidarr (new releases only, nothing downloaded)`);
    } catch (err) {
      showError(`Couldn't add ${name} to Lidarr`, err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={add}
      disabled={busy}
      className={`${pill} bg-spotify-green text-black hover:bg-spotify-green-dark disabled:opacity-50`}
    >
      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
      {busy ? "Adding…" : "Add to Lidarr"}
    </button>
  );
}
