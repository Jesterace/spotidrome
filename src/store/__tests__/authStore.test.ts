import { beforeEach, describe, expect, it, vi } from "vitest";
import { setDesktopApp, tick } from "../../test/helpers";

// A fake system keyring standing in for KWallet.
const keyring = vi.hoisted(() => ({ entries: new Map<string, string>(), error: null as string | null }));
vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(async (cmd: string, args: Record<string, string>) => {
    if (keyring.error) throw keyring.error;
    if (cmd === "secret_get") return keyring.entries.get(args.account) ?? null;
    if (cmd === "secret_set") keyring.entries.set(args.account, args.password);
    if (cmd === "secret_delete") keyring.entries.delete(args.account);
    return null;
  }),
}));

const KEY = "spotidrome.config";
const ACCOUNT = "jared@https://music.example.com";
const server = { serverUrl: "https://music.example.com", username: "jared" };

async function startApp() {
  vi.resetModules();
  const { useAuthStore } = await import("../authStore");
  await useAuthStore.getState().init();
  return useAuthStore;
}

beforeEach(() => {
  keyring.entries.clear();
  keyring.error = null;
  setDesktopApp(true);
});

describe("password storage", () => {
  it("moves an old plain-text password into the keyring", async () => {
    localStorage.setItem(KEY, JSON.stringify({ ...server, password: "hunter2" }));
    const A = await startApp();
    expect(A.getState().isConfigured).toBe(true);
    expect(A.getState().credentials?.password).toBe("hunter2");
    expect(localStorage.getItem(KEY)).not.toContain("hunter2");
    expect(keyring.entries.get(ACCOUNT)).toBe("hunter2");
  });

  it("logs in from the keyring on the next launch", async () => {
    localStorage.setItem(KEY, JSON.stringify(server));
    keyring.entries.set(ACCOUNT, "hunter2");
    const A = await startApp();
    expect(A.getState().isConfigured).toBe(true);
    expect(A.getState().credentials?.password).toBe("hunter2");
  });

  it("asks to log in (prefilled) when the keyring has no password", async () => {
    localStorage.setItem(KEY, JSON.stringify(server));
    const A = await startApp();
    expect(A.getState().isConfigured).toBe(false);
    expect(A.getState().savedServer?.username).toBe("jared");
    expect(A.getState().notice).toMatch(/wasn't found/);
  });

  it("never falls back to plain text when the keyring fails", async () => {
    localStorage.setItem(KEY, JSON.stringify(server));
    keyring.error = "org.freedesktop.secrets not available";
    const A = await startApp();
    expect(A.getState().isConfigured).toBe(false);
    expect(A.getState().notice).toMatch(/Couldn't read your password from KWallet/);
    await A.getState().setCredentials({ ...server, password: "x1" });
    expect(A.getState().isConfigured).toBe(true);
    expect(localStorage.getItem(KEY)).not.toContain("x1");
  });

  it("login saves the password to the keyring only", async () => {
    const A = await startApp();
    await A.getState().setCredentials({ ...server, password: "newpass" });
    expect(keyring.entries.get(ACCOUNT)).toBe("newpass");
    expect(localStorage.getItem(KEY)).not.toContain("newpass");
  });

  it("logout removes the keyring entry and saved server", async () => {
    localStorage.setItem(KEY, JSON.stringify(server));
    keyring.entries.set(ACCOUNT, "hunter2");
    const A = await startApp();
    A.getState().logout();
    await tick(10);
    expect(A.getState().isConfigured).toBe(false);
    expect(keyring.entries.has(ACCOUNT)).toBe(false);
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("the browser version never saves the password anywhere", async () => {
    setDesktopApp(false);
    const A = await startApp();
    await A.getState().setCredentials({ ...server, password: "web" });
    expect(localStorage.getItem(KEY)).not.toContain("web");
    expect(keyring.entries.size).toBe(0);
  });

  it("Android restores its saved login without the desktop keyring", async () => {
    vi.stubGlobal("navigator", { userAgent: "Android" });
    try {
      const A = await startApp();
      await A.getState().setCredentials({ ...server, password: "offline" });
      const restarted = await startApp();
      expect(restarted.getState().isConfigured).toBe(true);
      expect(restarted.getState().credentials?.password).toBe("offline");
      expect(keyring.entries.size).toBe(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
