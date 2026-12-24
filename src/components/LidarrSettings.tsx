import { useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import {
  lidarrApi,
  LidarrError,
  type LidarrProfile,
  type LidarrRootFolder,
} from "../api/lidarr";
import { useLidarrStore } from "../store/lidarrStore";
import { normalizeServerUrl } from "../utils/serverUrl";
import { openExternal } from "../utils/openExternal";
import { showError, showInfo } from "../store/toastStore";

interface Options {
  version: string;
  rootFolders: LidarrRootFolder[];
  qualityProfiles: LidarrProfile[];
  metadataProfiles: LidarrProfile[];
}

const inputClass =
  "w-full rounded-md border border-border bg-panel px-3 py-2 text-sm text-text-primary outline-none placeholder:text-text-faint focus:border-spotify-green";

/**
 * Settings › Lidarr: connect SpotiDrome to Lidarr so artists you don't have
 * can be added from artist pages. The API key is stored in KWallet.
 */
export default function LidarrSettings() {
  const { settings, apiKey: savedKey, loaded, load, save, remove } = useLidarrStore();
  const [url, setUrl] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [options, setOptions] = useState<Options | null>(null);
  const [rootFolderPath, setRootFolderPath] = useState("");
  const [qualityProfileId, setQualityProfileId] = useState(0);
  const [metadataProfileId, setMetadataProfileId] = useState(0);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!loaded || !settings) return;
    setUrl(settings.url);
    setRootFolderPath(settings.rootFolderPath);
    setQualityProfileId(settings.qualityProfileId);
    setMetadataProfileId(settings.metadataProfileId);
  }, [loaded, settings]);

  const normalizedUrl = url.trim() ? normalizeServerUrl(url) : "";
  const keyToUse = apiKey.trim() || savedKey || "";

  async function connect() {
    setBusy(true);
    setError(null);
    try {
      const conn = { url: normalizedUrl, apiKey: keyToUse };
      const [status, rootFolders, qualityProfiles, metadataProfiles] = await Promise.all([
        lidarrApi.status(conn),
        lidarrApi.rootFolders(conn),
        lidarrApi.qualityProfiles(conn),
        lidarrApi.metadataProfiles(conn),
      ]);
      setOptions({ version: status.version, rootFolders, qualityProfiles, metadataProfiles });
      // Keep saved choices if they still exist, otherwise take Lidarr's first option.
      setRootFolderPath((p) => (rootFolders.some((r) => r.path === p) ? p : rootFolders[0]?.path ?? ""));
      setQualityProfileId((id) =>
        qualityProfiles.some((q) => q.id === id) ? id : qualityProfiles[0]?.id ?? 0,
      );
      setMetadataProfileId((id) =>
        metadataProfiles.some((m) => m.id === id) ? id : metadataProfiles[0]?.id ?? 0,
      );
    } catch (err) {
      setOptions(null);
      setError(err instanceof LidarrError ? err.message : "Couldn't connect to Lidarr.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSave() {
    try {
      await save({ url: normalizedUrl, rootFolderPath, qualityProfileId, metadataProfileId }, keyToUse);
      setApiKey("");
      showInfo("Lidarr settings saved");
    } catch (err) {
      showError("Couldn't save the Lidarr API key to KWallet", err);
    }
  }

  const canConnect = Boolean(normalizedUrl && keyToUse) && !busy;
  const canSave = Boolean(options && rootFolderPath && qualityProfileId && metadataProfileId);

  return (
    <div className="flex flex-col gap-3 px-3 py-3">
      <p className="text-xs text-text-faint">
        Lets you add artists you don't have to Lidarr from artist pages. They're added for new
        releases only; nothing is downloaded until you choose albums in Lidarr.
      </p>

      <label className="flex flex-col gap-1">
        <span className="text-sm font-medium text-text-primary">Lidarr address</span>
        <input
          className={inputClass}
          value={url}
          onChange={(e) => {
            setUrl(e.target.value);
            setOptions(null);
          }}
          placeholder="192.168.4.100:8686"
        />
      </label>

      <label className="flex flex-col gap-1">
        <span className="flex items-center justify-between text-sm font-medium text-text-primary">
          API key
          {normalizedUrl && (
            <button
              type="button"
              onClick={() => openExternal(`${normalizedUrl}/settings/general`)}
              className="flex items-center gap-1 text-xs font-normal text-text-subtle hover:text-text-primary hover:underline"
              title="Opens Lidarr's Settings › General page, where the API key is"
            >
              Find it in Lidarr <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </button>
          )}
        </span>
        <input
          className={inputClass}
          type="password"
          value={apiKey}
          onChange={(e) => {
            setApiKey(e.target.value);
            setOptions(null);
          }}
          placeholder={savedKey ? "Saved in KWallet (enter a new one to replace it)" : "Paste the API key"}
          autoComplete="off"
        />
      </label>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={connect}
          disabled={!canConnect}
          className="rounded-full border border-border px-4 py-1.5 text-xs font-semibold text-text-primary transition hover:border-text-primary disabled:cursor-not-allowed disabled:opacity-40"
        >
          {busy ? "Connecting…" : "Connect"}
        </button>
        {options && (
          <span className="text-xs text-spotify-green">Connected to Lidarr {options.version}</span>
        )}
        {error && <span className="text-xs text-red-400">{error}</span>}
      </div>

      {options && (
        <div className="flex flex-col gap-2">
          <Select
            label="Root folder"
            value={rootFolderPath}
            onChange={setRootFolderPath}
            options={options.rootFolders.map((r) => ({ value: r.path, label: r.path }))}
          />
          <Select
            label="Quality profile"
            value={String(qualityProfileId)}
            onChange={(v) => setQualityProfileId(Number(v))}
            options={options.qualityProfiles.map((q) => ({ value: String(q.id), label: q.name }))}
          />
          <Select
            label="Metadata profile"
            value={String(metadataProfileId)}
            onChange={(v) => setMetadataProfileId(Number(v))}
            options={options.metadataProfiles.map((m) => ({ value: String(m.id), label: m.name }))}
          />
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {options && (
          <button
            type="button"
            onClick={handleSave}
            disabled={!canSave}
            className="rounded-full bg-spotify-green px-4 py-1.5 text-xs font-bold text-black transition hover:bg-spotify-green-dark disabled:cursor-not-allowed disabled:opacity-40"
          >
            Save
          </button>
        )}
        {settings && (
          <button
            type="button"
            onClick={() => {
              remove();
              setUrl("");
              setApiKey("");
              setOptions(null);
            }}
            className="rounded-full border border-border px-4 py-1.5 text-xs font-semibold text-text-subtle transition hover:border-red-400 hover:text-red-400"
          >
            Disconnect Lidarr
          </button>
        )}
        {settings && !options && (
          <span className="self-center text-xs text-text-faint">Saved: {settings.url}</span>
        )}
      </div>
    </div>
  );
}

function Select({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <label className="flex items-center justify-between gap-4">
      <span className="text-sm text-text-primary">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="max-w-[60%] rounded-md border border-border bg-panel px-2 py-1.5 text-sm text-text-primary outline-none focus:border-spotify-green"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
