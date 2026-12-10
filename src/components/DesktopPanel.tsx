import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { useEffect, useState } from "react";
import { acceptsConfigRevision } from "../configRevision";
import type { AppEntry, Config, RuntimeState } from "../types";
import { Onboarding } from "./Onboarding";
import { Settings } from "./Panels";
import { Spotlight } from "./Spotlight";
import "./desktop-panels.css";

export function DesktopPanel({ view }: { view: "control" | "spotlight" }) {
  const [config, setConfig] = useState<Config | null>(null);
  const [runtime, setRuntime] = useState<RuntimeState | null>(null);
  const [catalog, setCatalog] = useState<AppEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [spotlightSession, setSpotlightSession] = useState(0);

  const acceptConfig = (incoming: Config) => {
    setConfig((current) => acceptsConfigRevision(current?.revision, incoming.revision) ? incoming : current);
  };
  const call = async (command: string, args?: Record<string, unknown>) => {
    setError(null);
    try {
      const result = await invoke<Config | RuntimeState | void>(command, args);
      if (result && "widgets" in result) acceptConfig(result);
      if (result && "paused" in result) setRuntime(result);
      return true;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
      return false;
    }
  };

  useEffect(() => {
    let disposed = false;
    let catalogUpdated = false;
    const unlisten: (() => void)[] = [];
    const window = getCurrentWebviewWindow();
    const keep = async (subscription: Promise<() => void>) => {
      const off = await subscription;
      if (disposed) off();
      else unlisten.push(off);
    };
    setLoadError(null);
    const subscriptions = [
      keep(listen<Config>("config", ({ payload }) => { if (!disposed) acceptConfig(payload); })),
      keep(listen<RuntimeState>("runtime-state", ({ payload }) => { if (!disposed) setRuntime(payload); })),
    ];
    if (view === "spotlight") {
      subscriptions.push(
        keep(listen<AppEntry[]>("catalog", ({ payload }) => {
          if (disposed) return;
          catalogUpdated = true;
          setCatalog(payload);
        })),
        keep(window.listen("spotlight-reset", () => {
          if (disposed) return;
          setError(null);
          setSpotlightSession((current) => current + 1);
        })),
      );
    }
    const timeout = globalThis.setTimeout(() => {
      if (!disposed) setLoadError("Windocker took too long to respond. Try loading this window again.");
    }, 8000);
    Promise.all(subscriptions)
      .then(() => invoke<{ config: Config; runtime: RuntimeState; catalog: AppEntry[] }>("bootstrap"))
      .then((initial) => {
        if (disposed) return;
        setLoadError(null);
        acceptConfig(initial.config);
        setRuntime(initial.runtime);
        if (view === "spotlight" && !catalogUpdated) setCatalog(initial.catalog);
      })
      .catch((failure: unknown) => {
        if (!disposed) setLoadError(failure instanceof Error ? failure.message : String(failure));
      })
      .finally(() => globalThis.clearTimeout(timeout));
    return () => {
      disposed = true;
      globalThis.clearTimeout(timeout);
      unlisten.forEach((off) => off());
    };
  }, [view, retry]);

  const loaded = (config !== null && runtime !== null) || loadError !== null;
  useEffect(() => {
    if (loaded) void invoke("auxiliary_ready").catch((failure: unknown) => setError(String(failure)));
  }, [loaded]);

  const close = () => { void call("close_auxiliary"); };
  if (!config || !runtime) {
    return (
      <main className="desktop-panel desktop-panel-loading" aria-live="polite">
        <h1>Windocker</h1>
        <p>{loadError ?? "Loading Windocker…"}</p>
        {loadError && <div className="desktop-panel-actions">
          <button type="button" onClick={() => setRetry((current) => current + 1)}>Try again</button>
          <button type="button" onClick={close}>Close</button>
        </div>}
        {error && <p role="alert">{error}</p>}
      </main>
    );
  }

  if (view === "spotlight") {
    return <main className="desktop-panel desktop-spotlight">
      <Spotlight key={spotlightSession} apps={catalog} onCall={call} onClose={close} failureHandledByParent />
      {error && <p role="alert" className="desktop-spotlight-error">{error}</p>}
    </main>;
  }
  if (!config.firstLaunchComplete) {
    return <main className="desktop-panel desktop-setup">
      <Onboarding shortcut={runtime.shortcut} onComplete={async (patch) => {
        if (!await call("patch_config", { patch })) return false;
        close();
        return true;
      }} />
      {error && <p role="alert" className="desktop-panel-error">{error}</p>}
    </main>;
  }
  return <main className="desktop-panel desktop-settings">
    <Settings config={config} runtime={runtime} onPatch={(patch) => call("patch_config", { patch })}
      onCall={call} error={error} />
  </main>;
}
