import { useAuthStore } from "../store/authStore";
import { useThemeStore, type Theme } from "../store/themeStore";
import {
  useSettingsStore,
  type ReplayGainMode,
  type TrackNotificationMode,
} from "../store/settingsStore";
import { isTauriApp } from "../utils/platformFetch";
import LidarrSettings from "../components/LidarrSettings";

const BUILD_TIME_LABEL = new Date(__BUILD_TIME__).toLocaleString(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

const THEME_OPTIONS: { value: Theme; label: string; swatch: string }[] = [
  { value: "midnight", label: "Midnight", swatch: "#0a0a0a" },
  { value: "dim", label: "Dim", swatch: "#17202a" },
  { value: "charcoal", label: "Charcoal", swatch: "#262626" },
  { value: "light", label: "Light", swatch: "#ffffff" },
];

export default function Settings() {
  const credentials = useAuthStore((s) => s.credentials);
  const logout = useAuthStore((s) => s.logout);
  const theme = useThemeStore((s) => s.theme);
  const setTheme = useThemeStore((s) => s.setTheme);
  const scrobbleEnabled = useSettingsStore((s) => s.scrobbleEnabled);
  const setScrobbleEnabled = useSettingsStore((s) => s.setScrobbleEnabled);
  const trackNotifications = useSettingsStore((s) => s.trackNotifications);
  const setTrackNotifications = useSettingsStore((s) => s.setTrackNotifications);
  const replayGain = useSettingsStore((s) => s.replayGain);
  const setReplayGain = useSettingsStore((s) => s.setReplayGain);

  return (
    <div className="mx-auto max-w-2xl px-6 pb-8 pt-6 sm:px-8">
      <h1 className="mb-8 text-2xl font-bold text-text-primary">Settings</h1>

      <Section title="Appearance">
        <Row label="Theme" description="Changes the app's background and surface colors.">
          <div className="flex items-center gap-2">
            {THEME_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setTheme(opt.value)}
                title={opt.label}
                aria-label={`${opt.label} theme`}
                aria-pressed={theme === opt.value}
                className={`h-7 w-7 rounded-full border-2 ring-1 ring-inset ring-border transition ${
                  theme === opt.value
                    ? "border-spotify-green"
                    : "border-transparent hover:border-text-faint"
                }`}
                style={{ backgroundColor: opt.swatch }}
              />
            ))}
          </div>
        </Row>
      </Section>

      <Section title="Account">
        <Row label="Server URL">
          <span className="text-sm text-text-subtle">{credentials?.serverUrl}</span>
        </Row>
        <Row label="Username">
          <span className="text-sm text-text-subtle">{credentials?.username}</span>
        </Row>
        <Row label="Log out" description="Clears saved credentials and returns to the login screen.">
          <button
            type="button"
            onClick={logout}
            className="rounded-full border border-border px-4 py-1.5 text-xs font-semibold text-text-subtle transition hover:border-red-400 hover:text-red-400"
          >
            Log out / change server
          </button>
        </Row>
      </Section>

      <Section title="Playback">
        <Row
          label="Scrobble plays to Navidrome"
          description="Reports each played track back to Navidrome so play counts and history stay accurate."
        >
          <Toggle checked={scrobbleEnabled} onChange={setScrobbleEnabled} label="Scrobble plays" />
        </Row>
        {isTauriApp() && (
          <Row
            label="Track change notifications"
            description="A desktop notification with cover art when a new song starts."
          >
            <select
              value={trackNotifications}
              onChange={(e) => setTrackNotifications(e.target.value as TrackNotificationMode)}
              aria-label="Track change notifications"
              className="rounded-md border border-border bg-panel-raised px-2 py-1.5 text-sm text-text-primary outline-none focus:border-spotify-green"
            >
              <option value="background">When SpotiDrome is in the background</option>
              <option value="always">Always</option>
              <option value="off">Off</option>
            </select>
          </Row>
        )}
        {isTauriApp() && (
          <Row
            label="Volume levelling (ReplayGain)"
            description="Evens out loudness using ReplayGain tags in your files. Files without tags play unchanged."
          >
            <select
              value={replayGain}
              onChange={(e) => setReplayGain(e.target.value as ReplayGainMode)}
              aria-label="Volume levelling (ReplayGain)"
              className="rounded-md border border-border bg-panel-raised px-2 py-1.5 text-sm text-text-primary outline-none focus:border-spotify-green"
            >
              <option value="track">Per song</option>
              <option value="album">Per album</option>
              <option value="off">Off</option>
            </select>
          </Row>
        )}
      </Section>

      {isTauriApp() && (
        <Section title="Lidarr">
          <LidarrSettings />
        </Section>
      )}

      <Section title="About">
        <Row label="Version">
          <span className="text-sm text-text-subtle">SpotiDrome v{__APP_VERSION__}</span>
        </Row>
        <Row label="Built" description="Changes with every rebuild, so you can tell if you're on the latest copy.">
          <span className="text-sm text-text-subtle">{BUILD_TIME_LABEL}</span>
        </Row>
      </Section>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-8">
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-text-subtle">
        {title}
      </h2>
      <div className="flex flex-col gap-1 rounded-lg bg-panel-raised p-2">{children}</div>
    </section>
  );
}

function Row({
  label,
  description,
  children,
}: {
  label: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-6 rounded-md px-3 py-3">
      <div className="min-w-0">
        <p className="text-sm font-medium text-text-primary">{label}</p>
        {description && <p className="mt-0.5 text-xs text-text-faint">{description}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-6 w-11 rounded-full transition ${
        checked ? "bg-spotify-green" : "bg-panel-hover"
      }`}
    >
      <span
        className={`absolute left-0 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
          checked ? "translate-x-[22px]" : "translate-x-0.5"
        }`}
      />
    </button>
  );
}
