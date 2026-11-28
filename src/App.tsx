import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { useEffect, useMemo, useRef, useState } from "react";
import { LaunchpadModal, Picker, Settings, Welcome, WidgetCard } from "./components/Panels";
import { Tile, type MenuItem } from "./components/Widgets";
import { SfSymbol } from "./icons/MacIcons";
import { acceptsConfigRevision } from "./configRevision";
import type { AppEntry, Config, RunningWindow, Snapshot } from "./types";

const emptySnap = (): Snapshot => ({
  nowMs: Date.now(),
  cpu: 0,
  ramUsed: 0,
  ramTotal: 1,
  netDown: 0,
  netUp: 0,
  batteryPct: null,
  batteryCharging: false,
  onAc: true,
  volume: 0,
  muted: false,
  micMuted: false,
  micAvailable: false,
  audioAvailable: false,
  audioDevice: "Speakers",
  wifiOn: null,
  bluetoothOn: null,
  brightness: null,
  toastsEnabled: null,
  lightTheme: false,
  wallpaperThumb: null,
  running: [],
  media: null,
  disks: [],
  topCpu: [],
  topRam: [],
  recycleCount: 0,
  recycleBytes: 0,
  screenTodaySec: 0,
  screenHours: Array(24).fill(0),
  screenApps: [],
  clocks: [],
  weather: null,
  github: null,
  currency: null,
  aiUsage: [],
  remoteEvents: [],
  icalError: null,
  selfCpu: 0,
  selfMem: 0,
  foregroundHwnd: 0,
  fullscreen: false,
  screenCssWidth: 1280,
  screenCssHeight: 800,
  monitorScale: 1,
});

function pillColor(style: string) {
  if (style === "white") return "rgba(255, 255, 255, 0.92)";
  if (style === "ios") return "rgba(244, 246, 251, 0.72)";
  if (style === "midnight") return "rgba(7, 10, 18, 0.84)";
  if (style === "black") return "rgba(18, 18, 20, 0.94)";
  if (style === "clear") return "transparent";
  if (style === "glass") return "rgba(22, 24, 29, 0.74)";
  return "linear-gradient(180deg, rgba(36, 40, 50, 0.72) 0%, rgba(16, 18, 24, 0.78) 100%)";
}

export default function App() {
  const [config, setConfig] = useState<Config | null>(null);
  const [startupError, setStartupError] = useState<string | null>(null);
  const [startupAttempt, setStartupAttempt] = useState(0);
  const [catalog, setCatalog] = useState<AppEntry[]>([]);
  const [snap, setSnap] = useState<Snapshot>(emptySnap);
  const [monMetrics, setMonMetrics] = useState<{ screenCssWidth: number; screenCssHeight: number; monitorScale: number } | null>(null);
  const [panel, setPanel] = useState<"welcome" | "picker" | "settings" | "launchpad" | string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);
  const [preview, setPreview] = useState<{ title: string; windows: RunningWindow[] } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [category, setCategory] = useState("All");
  const stageRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLDivElement>(null);
  const [netHistory, setNetHistory] = useState(() => Array<number>(24).fill(0));
  const showPrevTimer = useRef<number | null>(null);
  const hidePrevTimer = useRef<number | null>(null);

  const clearPreviewTimers = () => {
    if (showPrevTimer.current != null) {
      window.clearTimeout(showPrevTimer.current);
      showPrevTimer.current = null;
    }
    if (hidePrevTimer.current != null) {
      window.clearTimeout(hidePrevTimer.current);
      hidePrevTimer.current = null;
    }
  };

  const closePreviewNow = () => {
    clearPreviewTimers();
    setPreview(null);
    invoke("clear_preview").catch(() => undefined);
  };

  const onPreviewHover = (title: string, windows: RunningWindow[]) => {
    if (!config?.previews || panel || windows.length === 0) return;
    if (hidePrevTimer.current != null) {
      window.clearTimeout(hidePrevTimer.current);
      hidePrevTimer.current = null;
    }
    if (preview) {
      setPreview({ title, windows });
      return;
    }
    if (showPrevTimer.current != null) window.clearTimeout(showPrevTimer.current);
    showPrevTimer.current = window.setTimeout(() => {
      setPreview({ title, windows });
    }, 260);
  };

  const onPreviewLeave = () => {
    if (showPrevTimer.current != null) {
      window.clearTimeout(showPrevTimer.current);
      showPrevTimer.current = null;
    }
    if (hidePrevTimer.current != null) window.clearTimeout(hidePrevTimer.current);
    hidePrevTimer.current = window.setTimeout(() => {
      setPreview(null);
      invoke("clear_preview").catch(() => undefined);
    }, 140);
  };

  const errorMessage = (error: unknown) => error instanceof Error ? error.message : String(error);
  const fail = (error: unknown) => setToast(errorMessage(error));
  const acceptConfig = (incoming: Config) => {
    setConfig((current) => acceptsConfigRevision(current?.revision, incoming.revision ?? 0) ? incoming : current);
  };

  const call = async (cmd: string, args?: Record<string, unknown>): Promise<boolean> => {
    try {
      const next = await invoke<Config | void>(cmd, args);
      if (next && typeof next === "object" && "widgets" in next) acceptConfig(next);
      return true;
    } catch (error) {
      fail(error);
      return false;
    }
  };

  useEffect(() => {
    let stop = false;
    const un: Array<() => void> = [];
    const curWin = getCurrentWebviewWindow();
    const isMain = curWin.label === "main";
    const register = async (listener: Promise<() => void>) => {
      const off = await listener;
      if (stop) off();
      else un.push(off);
    };
    type MonitorMetrics = { screenCssWidth: number; screenCssHeight: number; monitorScale: number };
    let catalogReceived = false;
    setStartupError(null);
    const subscriptions = [
      register(curWin.listen<Snapshot>("snapshot", ({ payload }) => {
        if (!stop) setSnap(payload);
      })),
      register(curWin.listen<MonitorMetrics>("monitor", ({ payload }) => {
        if (!stop) setMonMetrics(payload);
      })),
      register(listen<AppEntry[]>("catalog", ({ payload }) => {
        if (stop) return;
        catalogReceived = true;
        setCatalog(payload);
      })),
      register(listen<Config>("config", ({ payload }) => {
        if (!stop) acceptConfig(payload);
      })),
      register(listen<string>("timer-completed", ({ payload }) => {
        if (!stop) setToast(payload);
      })),
      register(curWin.listen<string>("dock-error", ({ payload }) => {
        if (!stop) fail(payload);
      })),
    ];
    if (isMain) subscriptions.push(register(curWin.listen("open-settings", () => {
      if (!stop) setPanel("settings");
    })));
    Promise.all(subscriptions)
      .then(() => invoke<{ config: Config; catalog: AppEntry[]; monitor?: MonitorMetrics }>("bootstrap"))
      .then((boot) => {
        if (stop) return;
        acceptConfig(boot.config);
        if (!catalogReceived) setCatalog(boot.catalog);
        if (boot.monitor) setMonMetrics((current) => current ?? boot.monitor ?? null);
        if (isMain && !boot.config.firstLaunchComplete) setPanel("welcome");
      })
      .catch((error: unknown) => {
        if (!stop) setStartupError(errorMessage(error));
      });

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenu(null);
        setPanel((current) => current === "welcome" ? current : null);
        closePreviewNow();
      }
    };
    const onBlur = () => setMenu(null);
    window.addEventListener("keydown", onKey);
    window.addEventListener("blur", onBlur);

    return () => {
      stop = true;
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("blur", onBlur);
      un.forEach((f) => f());
      clearPreviewTimers();
    };
  }, [startupAttempt]);

  useEffect(() => {
    if (panel) closePreviewNow();
  }, [panel]);

  useEffect(() => {
    setPreview((current) => {
      if (!current) return null;
      const open = current.windows.flatMap((prior) => {
        const match = snap.running.find((window) => window.hwnd === prior.hwnd && window.pid === prior.pid);
        return match ? [match] : [];
      });
      if (!open.length) return null;
      if (open.length === current.windows.length && open.every((window, index) => window.title === current.windows[index].title)) {
        return current;
      }
      return { title: current.title, windows: open };
    });
  }, [snap.running]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    let frame = 0;
    let lastW = 0;
    let lastH = 0;
    const send = () => {
      const pill = pillRef.current;
      if (pill) pill.dataset.overflow = String(pill.scrollWidth > pill.clientWidth + 2);
      const r = el.getBoundingClientRect();
      const kids = Array.from(el.children).reduce(
        (sum, child) => sum + Math.max(child.getBoundingClientRect().height, child.scrollHeight),
        0
      );
      const width = Math.ceil(Math.max(el.scrollWidth, r.width) + 12);
      const height = Math.ceil(Math.max(el.scrollHeight, r.height, kids + 40));
      if (Math.abs(width - lastW) >= 4 || Math.abs(height - lastH) >= 4) {
        lastW = width;
        lastH = height;
        invoke("fit_window", { width, height }).catch(() => undefined);
      }
      if (config?.nativeBlur && pillRef.current) {
        const rects: { x: number; y: number; w: number; h: number; r: number }[] = [];
        for (const node of Array.from(el.children)) {
          const rect = node.getBoundingClientRect();
          if (rect.width > 4 && rect.height > 4) {
            rects.push({ x: rect.left, y: rect.top, w: rect.width, h: rect.height, r: 24 });
          }
        }
        invoke("set_regions", { rects }).catch(() => undefined);
      }
    };
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(send);
    });
    ro.observe(el);
    send();
    return () => {
      ro.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [config?.style, config?.layout, config?.edge, config?.widgets.length, config?.pins.length, snap.running.length, config?.nativeBlur, monMetrics?.monitorScale, startupError, panel, menu, preview]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    setNetHistory((history) => [...history.slice(1), snap.netDown]);
  }, [snap.nowMs, snap.netDown]);

  const dialogReady = config !== null;
  const processDetails = config?.widgets.some((widget) => widget.id === panel && widget.kind === "system-rings") ?? false;
  useEffect(() => {
    if (dialogReady) void call("set_panel_activity", { open: panel !== null, showProcesses: processDetails });
  }, [dialogReady, panel, processDetails]);

  const apps = useMemo(() => new Map(catalog.map((a) => [a.id, a])), [catalog]);

  const movePin = (from: string, to: string) => {
    if (from !== to) void call("move_pin", { from, to });
  };

  if (!config) {
    return (
      <main ref={stageRef} className="startup-status" aria-live="polite">
        {startupError ? (
          <>
            <p>Windocker could not load its settings. {startupError}</p>
            <button type="button" onClick={() => setStartupAttempt((attempt) => attempt + 1)}>Retry</button>
            <button type="button" onClick={() => void call("quit")}>Quit</button>
          </>
        ) : <p>Loading Windocker…</p>}
      </main>
    );
  }
  const openCard = typeof panel === "string" && !["welcome", "picker", "settings", "launchpad"].includes(panel) ? panel : null;
  const isLight = config.style === "white" || config.style === "ios";
  const vars = {
    "--accent": config.accent,
    "--scale": String(config.scale),
    "--h": `calc(46px * ${config.scale})`,
    "--gap": `${config.spacing}px`,
    "--pad": `${config.padding}px`,
    "--screen": `${monMetrics?.screenCssWidth ?? snap.screenCssWidth}px`,
    "--screen-height": `${monMetrics?.screenCssHeight ?? 768}px`,
    "--text": isLight ? "#16161a" : "#f5f6fa",
    "--muted": isLight ? "rgba(20, 22, 28, 0.56)" : "rgba(240, 244, 252, 0.6)",
    "--pill": pillColor(config.style),
    "--chip": isLight ? "rgba(255, 255, 255, 0.62)" : "rgba(255, 255, 255, 0.06)",
    "--chip-hover": isLight ? "rgba(255, 255, 255, 0.85)" : "rgba(255, 255, 255, 0.11)",
    "--card": isLight ? "rgba(248, 250, 253, 0.94)" : "rgba(22, 24, 30, 0.92)",
    "--line": isLight ? "rgba(0, 0, 0, 0.1)" : "rgba(255, 255, 255, 0.13)",
    "--sheen": isLight ? "rgba(255, 255, 255, 0.72)" : "rgba(255, 255, 255, 0.2)",
    "--up": "#30d158",
  } as React.CSSProperties;

  const onMenu = (event: React.MouseEvent, items: MenuItem[]) => {
    event.preventDefault();
    event.stopPropagation();
    setMenu({ x: event.clientX, y: event.clientY, items });
  };

  const moveWidget = (id: string, delta: number) => {
    const ids = config.widgets.map((w) => w.id);
    const index = ids.indexOf(id);
    const next = index + delta;
    if (index < 0 || next < 0 || next >= ids.length) return;
    [ids[index], ids[next]] = [ids[next], ids[index]];
    call("reorder_widgets", { ids });
  };

  return (
    <div
      ref={stageRef}
      className="stage"
      data-style={config.style}
      data-edge={config.edge}
      data-layout={config.layout}
      data-mag={config.magnification ? "1" : "0"}
      style={vars}
      onMouseDown={() => setMenu(null)}
      onContextMenu={(event) =>
        onMenu(event, [
          { label: "Widget Gallery…", run: () => setPanel("picker") },
          { label: "Launchpad…", run: () => setPanel("launchpad") },
          { label: "System Settings…", run: () => call("open_settings") },
          {
            label: config.edge === "bottom" ? "Move Dock to Top" : "Move Dock to Bottom",
            run: () => call("patch_config", { patch: { edge: config.edge === "bottom" ? "top" : "bottom" } }),
          },
          { label: "Quit Windocker", run: () => invoke("quit"), danger: true },
        ])
      }
    >
      {panel === "welcome" && (
        <Welcome
          config={config}
          onDone={async (patch) => {
            if (await call("patch_config", { patch: { ...patch, firstLaunchComplete: true } })) setPanel(null);
          }}
        />
      )}
      {panel === "picker" && (
        <Picker
          config={config}
          filter={filter}
          category={category}
          onFilter={setFilter}
          onCategory={setCategory}
          onAdd={(kind) => call("add_widget", { kind })}
          onRemove={(id) => call("remove_widget", { id })}
          onClose={() => setPanel(null)}
        />
      )}
      {panel === "settings" && (
        <Settings config={config} snap={snap} onPatch={(patch) => call("patch_config", { patch })} onClose={() => setPanel(null)} />
      )}
      {panel === "launchpad" && (
        <LaunchpadModal config={config} apps={apps} onCall={call} onClose={() => setPanel(null)} />
      )}
      {openCard && (
        <WidgetCard
          id={openCard}
          config={config}
          snap={snap}
          apps={apps}
          onPatch={(patch) => call("patch_config", { patch })}
          onCall={call}
          onClose={() => {
            setPanel(null);
            invoke("clear_preview").catch(() => undefined);
          }}
        />
      )}
      {preview && !panel && (
        <WindowPreviewPop
          title={preview.title}
          windows={preview.windows}
          onEnter={() => {
            if (hidePrevTimer.current != null) {
              window.clearTimeout(hidePrevTimer.current);
              hidePrevTimer.current = null;
            }
          }}
          onLeave={onPreviewLeave}
          onActivate={(hwnd, pid) => {
            call("activate_window", { hwnd, pid, toggle: false });
            closePreviewNow();
          }}
          onMinimizeWin={(hwnd, pid) => {
            call("minimize_window", { hwnd, pid });
            closePreviewNow();
          }}
          onCloseWin={(hwnd, pid) => {
            call("close_window", { hwnd, pid });
            closePreviewNow();
          }}
        />
      )}
      <div className="pill" ref={pillRef} inert={panel === "welcome"} onWheel={(event) => {
        const pill = event.currentTarget;
        if (pill.dataset.overflow !== "true" || event.deltaX !== 0) return;
        if (event.target instanceof Element && event.target.closest("input, .volume-card")) return;
        pill.scrollLeft += event.deltaY;
      }}>
        {config.widgets.map((widget) => (
          <Tile
            key={widget.id}
            widget={widget}
            config={config}
            snap={snap}
            apps={apps}
            netHistory={netHistory}
            onOpen={() => setPanel((cur) => (cur === widget.id ? null : widget.id))}
            onMenu={(event) =>
              onMenu(event, [
                { label: "Configure / Open", run: () => setPanel(widget.id) },
                { label: "Move Left", run: () => moveWidget(widget.id, -1) },
                { label: "Move Right", run: () => moveWidget(widget.id, 1) },
                { label: "Widget Gallery…", run: () => setPanel("picker") },
                { label: "Remove Tile", run: () => call("remove_widget", { id: widget.id }), danger: true },
              ])
            }
            onCall={call}
            setPanel={setPanel}
            movePin={movePin}
            openMenu={onMenu}
            onPreviewHover={onPreviewHover}
            onPreviewLeave={onPreviewLeave}
          />
        ))}
      </div>
      {menu && (
        <div
          className="menu"
          style={{
            left: Math.min(menu.x, window.innerWidth - 200),
            top: Math.max(8, Math.min(menu.y, window.innerHeight - menu.items.length * 34 - 16)),
          }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          {menu.items.map((item, index) => (
            <button
              key={`${item.label}-${index}`}
              className={item.danger ? "danger" : ""}
              onClick={() => {
                item.run();
                setMenu(null);
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}

function WindowPreviewPop({
  title,
  windows,
  onEnter,
  onLeave,
  onActivate,
  onMinimizeWin,
  onCloseWin,
}: {
  title: string;
  windows: RunningWindow[];
  onEnter: () => void;
  onLeave: () => void;
  onActivate: (hwnd: number, pid: number) => void;
  onMinimizeWin: (hwnd: number, pid: number) => void;
  onCloseWin: (hwnd: number, pid: number) => void;
}) {
  const [selected, setSelected] = useState<number | null>(null);
  const boxRef = useRef<HTMLButtonElement>(null);
  const active = windows.find((window) => window.hwnd === selected) ?? windows[0];

  useEffect(() => {
    const el = boxRef.current;
    if (!el || !active) return;
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect();
        if (r.width > 20 && r.height > 20) {
          invoke("preview_window", {
            hwnd: active.hwnd,
            pid: active.pid,
            bounds: [r.left, r.top, r.width, r.height],
          }).catch(() => undefined);
        }
      });
    };
    const observer = new ResizeObserver(update);
    observer.observe(el);
    window.addEventListener("resize", update);
    update();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [active?.hwnd, active?.pid]);

  if (!active) return null;

  return (
    <div className="card win-preview-pop" onMouseEnter={onEnter} onMouseLeave={onLeave}>
      <div className="win-preview-head">
        <span className="tiny-bold truncate">{active.title || title}</span>
        <div className="row-tight">
          <button className="win-ctrl-btn" onClick={() => onMinimizeWin(active.hwnd, active.pid)} title="Minimize window">
            <SfSymbol name="minimize" size={11} />
          </button>
          <button className="win-ctrl-btn danger" onClick={() => onCloseWin(active.hwnd, active.pid)} title="Close window">
            <SfSymbol name="close" size={11} />
          </button>
        </div>
      </div>
      {windows.length > 1 && (
        <div className="win-preview-tabs">
          {windows.map((w, i) => (
            <button
              key={w.hwnd}
              className={`win-tab ${w.hwnd === active.hwnd ? "on" : ""}`}
              aria-label={w.title || `Window ${i + 1}`}
              aria-pressed={w.hwnd === active.hwnd}
              onClick={() => setSelected(w.hwnd)}
            >
              {i + 1}
            </button>
          ))}
        </div>
      )}
      <button
        ref={boxRef}
        className="win-preview-box"
        onClick={() => onActivate(active.hwnd, active.pid)}
        title="Click to focus window"
      />
    </div>
  );
}
