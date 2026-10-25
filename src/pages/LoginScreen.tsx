import { useState } from "react";
import type { FormEvent } from "react";
import { subsonicApi, SubsonicApiError } from "../api/subsonic";
import { useAuthStore } from "../store/authStore";
import { keyringAvailable } from "../utils/secretStore";

type TestState = "idle" | "testing" | "ok" | "error";

/**
 * Adds a scheme when none was typed: https:// for normal domain names, but
 * http:// for local addresses (IPs, localhost, *.local, *.lan, *.home), which
 * usually have no certificate. An explicitly typed http:// or https:// is kept.
 */
function normalizeServerUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const host = trimmed.split(/[/:]/)[0].toLowerCase();
  const isLocal =
    host === "localhost" ||
    /^\d{1,3}(\.\d{1,3}){3}$/.test(host) ||
    /\.(local|lan|home|internal)$/.test(host) ||
    !host.includes(".");
  return `${isLocal ? "http" : "https"}://${trimmed}`;
}

export default function LoginScreen() {
  const setCredentials = useAuthStore((s) => s.setCredentials);
  const savedServer = useAuthStore((s) => s.savedServer);
  const notice = useAuthStore((s) => s.notice);
  const [serverUrl, setServerUrl] = useState(savedServer?.serverUrl ?? "");
  const [username, setUsername] = useState(savedServer?.username ?? "");
  const [password, setPassword] = useState("");
  const [testState, setTestState] = useState<TestState>("idle");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const canSubmit = serverUrl.trim() && username.trim() && password;

  async function runTest(): Promise<boolean> {
    setTestState("testing");
    setError(null);
    const creds = {
      serverUrl: normalizeServerUrl(serverUrl),
      username: username.trim(),
      password,
    };
    try {
      await subsonicApi.ping(creds);
      setTestState("ok");
      return true;
    } catch (err) {
      setTestState("error");
      setError(
        err instanceof SubsonicApiError
          ? err.message
          : "Could not connect. Check the server URL, username, and password.",
      );
      return false;
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!canSubmit || submitting) return;
    setSubmitting(true);
    const ok = await runTest();
    if (ok) {
      await setCredentials({
        serverUrl: normalizeServerUrl(serverUrl),
        username: username.trim(),
        password,
      });
    }
    setSubmitting(false);
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-app-bg px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center gap-2">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-spotify-green text-2xl font-bold text-black">
            S
          </div>
          <h1 className="text-2xl font-bold text-text-primary">SpotiDrome</h1>
          <p className="text-center text-sm text-text-subtle">
            Connect to your Navidrome server
          </p>
        </div>

        {notice && (
          <div className="mb-4 rounded-md bg-yellow-500/10 px-3 py-2 text-sm text-yellow-300">
            {notice}
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          className="flex flex-col gap-4 rounded-xl bg-panel p-6 shadow-xl"
        >
          <Field
            label="Server URL"
            value={serverUrl}
            onChange={setServerUrl}
            placeholder="https://navidrome.example.com"
            autoFocus
          />
          <Field label="Username" value={username} onChange={setUsername} placeholder="admin" />
          <Field
            label="Password"
            value={password}
            onChange={setPassword}
            placeholder="••••••••"
            type="password"
          />

          {error && (
            <div className="rounded-md bg-red-500/10 px-3 py-2 text-sm text-red-400">
              {error}
            </div>
          )}
          {testState === "ok" && !submitting && (
            <div className="rounded-md bg-spotify-green/10 px-3 py-2 text-sm text-spotify-green">
              Connected successfully.
            </div>
          )}

          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={runTest}
              disabled={!canSubmit || testState === "testing"}
              className="flex-1 rounded-full border border-border px-4 py-2.5 text-sm font-semibold text-text-primary transition hover:border-text-primary disabled:cursor-not-allowed disabled:opacity-40"
            >
              {testState === "testing" ? "Testing…" : "Test connection"}
            </button>
            <button
              type="submit"
              disabled={!canSubmit || submitting}
              className="flex-1 rounded-full bg-spotify-green px-4 py-2.5 text-sm font-bold text-black transition hover:bg-spotify-green-dark disabled:cursor-not-allowed disabled:opacity-40"
            >
              {submitting ? "Connecting…" : "Log in"}
            </button>
          </div>
        </form>

        <p className="mt-4 text-center text-xs text-text-faint">
          {keyringAvailable()
            ? "Your password is kept in your system keyring (KWallet), never in plain text."
            : "Your password isn't saved in the browser version; you'll log in each session."}
        </p>
      </div>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  type = "text",
  autoFocus,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
  autoFocus?: boolean;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-xs font-semibold uppercase tracking-wide text-text-subtle">
        {label}
      </span>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoFocus={autoFocus}
        required
        className="rounded-md border border-border bg-panel-raised px-3 py-2.5 text-sm text-text-primary outline-none placeholder:text-text-faint focus:border-spotify-green"
      />
    </label>
  );
}
