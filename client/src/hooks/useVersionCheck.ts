import { useEffect } from "react";

const CHECK_INTERVAL_MS = 5 * 60 * 1000;
// The server version this tab last reloaded for. If the reload still brings
// back a bundle that does not match, reloading again would loop forever, so
// each server version gets one try.
const RELOAD_TARGET_KEY = "version_reload_target";

const CLIENT_VERSION = __APP_VERSION__;

async function fetchServerVersion(): Promise<string | null> {
  try {
    const res = await fetch("/api/version", { cache: "no-store" });
    if (!res.ok) return null;
    const data = (await res.json()) as { version?: unknown };
    return typeof data.version === "string" ? data.version : null;
  } catch {
    return null;
  }
}

function readReloadTarget(): string | null {
  try {
    return sessionStorage.getItem(RELOAD_TARGET_KEY);
  } catch {
    return null;
  }
}

function writeReloadTarget(version: string): boolean {
  try {
    sessionStorage.setItem(RELOAD_TARGET_KEY, version);
    return true;
  } catch {
    // Without storage there is no loop guard, so do not reload at all.
    return false;
  }
}

// Reloads the page when the backend reports a different version than the one
// this bundle was built from, so an open tab picks up a new deploy.
//
// The check runs on load, every few minutes, and when the tab comes back into
// view. A mismatch found on load or on return reloads right away, since the
// viewer is not in the middle of anything yet. A mismatch found while the
// viewer is looking at the page waits until they switch away, so the page does
// not change under them.
export function useVersionCheck(): void {
  useEffect(() => {
    // Local dev and Docker builds have no version to compare.
    if (CLIENT_VERSION === "dev") return;

    // Set when a mismatch was found while the viewer was looking at the page.
    let pendingVersion: string | null = null;
    let cancelled = false;

    const reload = (serverVersion: string) => {
      if (readReloadTarget() === serverVersion) return;
      if (!writeReloadTarget(serverVersion)) return;
      window.location.reload();
    };

    const check = async (reloadNow: boolean) => {
      const serverVersion = await fetchServerVersion();
      if (cancelled || !serverVersion || serverVersion === "dev") return;
      if (serverVersion === CLIENT_VERSION) return;

      if (reloadNow || document.hidden) reload(serverVersion);
      else pendingVersion = serverVersion;
    };

    const onVisibilityChange = () => {
      if (pendingVersion) {
        // The viewer either just left (reload out of sight) or just came back
        // (reload before they start reading).
        reload(pendingVersion);
        return;
      }
      if (!document.hidden) void check(true);
    };

    void check(true);
    const timer = setInterval(() => void check(false), CHECK_INTERVAL_MS);
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);
}
