import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { LaunchpadModal, Picker, WidgetCard } from "./components/Panels";
import { Tile, type MenuItem } from "./components/Widgets";
import { SfSymbol } from "./icons/MacIcons";
import { acceptsConfigRevision } from "./configRevision";
import {
  MAGNIFICATION_DEFAULTS,
  computeMagnification,
  springSettled,
  springStep,
  type IconSlot,
  type SpringState,
} from "./dockMath";
import type { AppEntry, Config, RunningWindow, RuntimeState, Snapshot } from "./types";

export const emptySnap = (): Snapshot => ({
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
  collapsed: false,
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
  const [panel, setPanel] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ offset: number; items: MenuItem[] } | null>(null);
  const [preview, setPreview] = useState<{ title: string; windows: RunningWindow[] } | null>(null);
  const [toast, setToast] = useState<{ text: string; id: number } | null>(null);
  const [filter, setFilter] = useState("");
  const [category, setCategory] = useState("All");
  const stageRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const lastLayout = useRef("");
  const lastSentSize = useRef<{ w: number; h: number } | null>(null);
  const shrinkTimer = useRef<number | null>(null);
  const [netHistory, setNetHistory] = useState(() => Array<number>(24).fill(0));
  const showPrevTimer = useRef<number | null>(null);
  const hidePrevTimer = useRef<number | null>(null);

  // Dock magnification: continuous cursor-distance wave measured in RESTING
  // layout coordinates (see dockMath.ts). Applied as direct DOM transforms
  // from a self-terminating rAF spring loop — no React state per mousemove.
  const magRef = useRef<{
    raf: number | null;
    amount: SpringState;
    cursorX: number | null;
    slots: IconSlot[] | null;
    els: HTMLElement[] | null;
    lastT: number;
    cursorSeen: number | null;
  }>({ raf: null, amount: { x: 0, v: 0 }, cursorX: null, slots: null, els: null, lastT: 0, cursorSeen: null });
  const magConfig = useRef<{ enabled: boolean; userAmount: number }>({ enabled: false, userAmount: 1 });

  const magClear = () => {
    const mag = magRef.current;
    for (const el of mag.els ?? []) {
      el.style.removeProperty("--dock-icon-scale");
      el.style.removeProperty("--dock-icon-shift");
      el.style.removeProperty("--dock-icon-lift");
      el.style.zIndex = "";
    }
    mag.els = null;
    mag.slots = null;
  };

  const magMeasure = (): boolean => {
    const pill = pillRef.current;
    const mag = magRef.current;
    if (!pill) return false;
    const els = Array.from(pill.querySelectorAll<HTMLElement>(".app-hit"));
    // Measure with transforms cleared so rects are resting layout boxes.
    for (const el of els) {
      el.style.setProperty("--dock-icon-scale", "1");
      el.style.setProperty("--dock-icon-shift", "0px");
      el.style.setProperty("--dock-icon-lift", "0px");
      el.style.zIndex = "";
    }
    const pr = pill.getBoundingClientRect();
    mag.slots = els.map((el) => {
      const r = el.getBoundingClientRect();
      return { center: r.left - pr.left + r.width / 2, width: r.width };
    });
    mag.els = els;
    return true;
  };

  const magFrame = (now: number) => {
    const mag = magRef.current;
    const { enabled, userAmount } = magConfig.current;
    const dt = mag.lastT ? (now - mag.lastT) / 1000 : 1 / 60;
    mag.lastT = now;
    const target = enabled && mag.cursorX != null && userAmount > 0 ? 1 : 0;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    mag.amount = reduced
      ? { x: target, v: 0 }
      : springStep(mag.amount, target, MAGNIFICATION_DEFAULTS.omega, dt);
    if (!mag.slots || !mag.els) magMeasure();
    const slots = mag.slots ?? [];
    const avgW = slots.length ? slots.reduce((sum, s) => sum + s.width, 0) / slots.length : 40;
    const { scales, shifts } = computeMagnification(slots, mag.cursorX, {
      range: avgW * MAGNIFICATION_DEFAULTS.rangeSlots + 10,
      maxScale: 1 + (MAGNIFICATION_DEFAULTS.maxScale - 1) * userAmount,
      amount: mag.amount.x,
    });
    (mag.els ?? []).forEach((el, i) => {
      el.style.setProperty("--dock-icon-scale", scales[i].toFixed(3));
      el.style.setProperty("--dock-icon-shift", `${shifts[i].toFixed(2)}px`);
      el.style.setProperty("--dock-icon-lift", `${((scales[i] - 1) * 5).toFixed(2)}px`);
      el.style.zIndex = scales[i] > 1.02 ? String(10 + Math.round((scales[i] - 1) * 50)) : "";
    });
    const settled = reduced || springSettled(mag.amount, target);
    const cursorMoved = mag.cursorSeen !== mag.cursorX;
    mag.cursorSeen = mag.cursorX;
    if (settled && !cursorMoved) {
      mag.raf = null;
      mag.lastT = 0;
      if (target === 0) magClear();
      return;
    }
    mag.raf = requestAnimationFrame(magFrame);
  };

  const magKick = () => {
    const mag = magRef.current;
    if (mag.raf == null) {
      mag.lastT = 0;
      mag.raf = requestAnimationFrame(magFrame);
    }
  };

  useEffect(() => {
    magConfig.current = {
      enabled: config?.magnification === true,
      userAmount: Math.min(1.6, Math.max(0, config?.magnificationAmount ?? 1)),
    };
    if (!magConfig.current.enabled || magConfig.current.userAmount <= 0) {
      if (magRef.current.raf != null) cancelAnimationFrame(magRef.current.raf);
      magRef.current.raf = null;
      magRef.current.amount = { x: 0, v: 0 };
      magClear();
    } else {
      magKick();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config?.magnification, config?.magnificationAmount]);

  // Invalidate resting measurements when the pill layout changes (icons
  // added/removed, scale/spacing edits) and recompute under a stationary
  // cursor instead of waiting for the next mousemove.
  useLayoutEffect(() => {
    const pill = pillRef.current;
    if (!pill) return;
    const observer = new ResizeObserver(() => {
      const mag = magRef.current;
      mag.slots = null;
      mag.els = null;
      if (mag.cursorX != null) magKick();
    });
    observer.observe(pill);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config?.widgets.length, config?.pins.length, snap.running.length, config?.scale, config?.spacing]);

  useEffect(() => () => {
    if (magRef.current.raf != null) cancelAnimationFrame(magRef.current.raf);
  }, []);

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
    if (!config?.previews || panel || menu || windows.length === 0) return;
    if (hidePrevTimer.current != null) {
      window.clearTimeout(hidePrevTimer.current);
      hidePrevTimer.current = null;
    }
    if (preview) {
      const unchanged = preview.title === title
        && preview.windows.length === windows.length
        && preview.windows.every((window, index) => window.hwnd === windows[index].hwnd && window.pid === windows[index].pid);
      if (!unchanged) setPreview({ title, windows });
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
    // Generous hide delay: crossing the small gaps between magnified icons
    // (or to a non-running app) must not toggle the popover — and with it
    // the dock window height — on every slow mouse movement.
    hidePrevTimer.current = window.setTimeout(() => {
      setPreview(null);
      invoke("clear_preview").catch(() => undefined);
    }, 400);
  };

  const errorMessage = (error: unknown) => error instanceof Error ? error.message : String(error);
  // A fresh id per toast means repeating the same message still resets the
  // dismiss timer; with a bare string React would bail out on the identical
  // value and the repeat would vanish on the first toast's schedule.
  const showToast = (text: string) => setToast((current) => ({ text, id: (current?.id ?? 0) + 1 }));
  const fail = (error: unknown) => showToast(errorMessage(error));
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
      register(curWin.listen<boolean>("dock-collapsed", ({ payload }) => {
        // Instant auto-hide transitions (the 1s snapshot may be skipped
        // while collapsed); drives the pill slide in styles.css.
        if (!stop) setSnap((current) => current.collapsed === payload ? current : { ...current, collapsed: payload });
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
      register(listen<RuntimeState>("runtime-state", ({ payload }) => {
        if (stop || !payload.paused) return;
        setPanel(null);
        setMenu(null);
        closePreviewNow();
      })),
      register(listen<string>("timer-completed", ({ payload }) => {
        if (!stop) showToast(payload);
      })),
      register(listen<string>("open-island-widget", ({ payload }) => {
        if (!stop) setPanel(payload);
      })),
      register(curWin.listen<string>("dock-error", ({ payload }) => {
        if (!stop) fail(payload);
      })),
    ];
    const timeout = window.setTimeout(() => {
      if (!stop) setStartupError("Windocker took too long to respond. Try again.");
    }, 8000);
    Promise.all(subscriptions)
      .then(() => invoke<{ config: Config; catalog: AppEntry[]; monitor?: MonitorMetrics }>("bootstrap"))
      .then((boot) => {
        if (stop) return;
        setStartupError(null);
        acceptConfig(boot.config);
        if (!catalogReceived) setCatalog(boot.catalog);
        if (boot.monitor) setMonMetrics((current) => current ?? boot.monitor ?? null);
      })
      .catch((error: unknown) => {
        if (!stop) setStartupError(errorMessage(error));
      })
      .finally(() => window.clearTimeout(timeout));

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenu(null);
        setPanel(null);
        closePreviewNow();
      }
    };
    const onBlur = () => setMenu(null);
    window.addEventListener("keydown", onKey);
    window.addEventListener("blur", onBlur);

    return () => {
      stop = true;
      window.clearTimeout(timeout);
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
    if (!preview) return;
    const open = preview.windows.flatMap((prior) => {
      const match = snap.running.find((window) => window.hwnd === prior.hwnd && window.pid === prior.pid);
      return match ? [match] : [];
    });
    if (!open.length) {
      // The last previewed window closed: clear the native thumbnail too,
      // not just the React popover.
      setPreview(null);
      invoke("clear_preview").catch(() => undefined);
      return;
    }
    if (open.length === preview.windows.length && open.every((window, index) => window.title === preview.windows[index].title)) {
      return;
    }
    setPreview({ title: preview.title, windows: open });
  }, [snap.running, preview]);

  // If another dock window removed the widget/group/stack this window has
  // open, close the dangling panel instead of leaving panel activity (and
  // preview blocking) on forever with nothing rendered.
  useEffect(() => {
    if (!panel || !config) return;
    if (panel === "picker" || panel === "launchpad" || panel === "wifi" || panel === "bluetooth") return;
    const exists = panel.startsWith("group:")
      ? config.groups.some((group) => group.id === panel.slice(6))
      : panel.startsWith("stack:")
        ? config.pins.some((pin) => pin.type === "folder" && pin.id === panel.slice(6))
        : panel.startsWith("windows:") || panel.startsWith("exe:") || panel.startsWith("icon:")
          ? true
          : config.widgets.some((widget) => widget.id === panel);
    if (!exists) setPanel(null);
  }, [panel, config]);

  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el || (!config && !startupError)) return;
    let frame = 0;
    const send = () => {
      const pill = pillRef.current;
      if (pill) pill.dataset.overflow = String(pill.scrollWidth > pill.clientWidth + 2);
      const r = el.getBoundingClientRect();
      const regions = Array.from(el.children).flatMap((node) => {
        const surface = node.classList.contains("dock-menu-row") ? menuRef.current : node;
        const rect = surface?.getBoundingClientRect();
        if (!rect || rect.width <= 4 || rect.height <= 4) return [];
        const radius = node.classList.contains("dock-menu-row") ? 14 : 24;
        return [{ x: Math.round(rect.left), y: Math.round(rect.top), w: Math.round(rect.width), h: Math.round(rect.height), r: radius }];
      });
      const layout = { width: Math.ceil(r.width), height: Math.ceil(r.height), ready: config !== null, regions };
      const key = JSON.stringify(layout);
      if (key === lastLayout.current) return;
      // Defer height-only shrinks (the preview popover toggling): resizing
      // the native window repaints white for a frame, which read as the dock
      // blinking while the cursor moved across icons. If the height comes
      // back within 500ms the shrink is never sent at all.
      const last = lastSentSize.current;
      if (last && layout.width === last.w && layout.height < last.h) {
        if (shrinkTimer.current == null) {
          shrinkTimer.current = window.setTimeout(() => {
            shrinkTimer.current = null;
            send();
          }, 500);
        }
        return;
      }
      if (shrinkTimer.current != null) {
        window.clearTimeout(shrinkTimer.current);
        shrinkTimer.current = null;
      }
      lastLayout.current = key;
      lastSentSize.current = { w: layout.width, h: layout.height };
      invoke("fit_window", layout).catch(() => {
        if (lastLayout.current === key) {
          lastLayout.current = "";
          lastSentSize.current = null;
        }
      });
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
  }, [config?.style, config?.layout, config?.edge, config?.widgets.length, config?.pins.length, snap.running.length, snap.collapsed, monMetrics?.monitorScale, startupError, panel, menu, preview, toast]);

  useLayoutEffect(() => {
    if (menu) menuRef.current?.querySelector("button")?.focus({ preventScroll: true });
  }, [menu]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    setNetHistory((history) => [...history.slice(1), snap.netDown]);
  }, [snap.nowMs, snap.netDown]);

  const dialogReady = config !== null;
  const dockInteractionOpen = panel !== null || menu !== null;
  const processDetails = config?.widgets.some((widget) => widget.id === panel && widget.kind === "system-rings") ?? false;
  useEffect(() => {
    if (dialogReady) void call("set_panel_activity", { open: dockInteractionOpen, showProcesses: processDetails });
  }, [dialogReady, dockInteractionOpen, processDetails]);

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
  const openCard = typeof panel === "string" && !["picker", "launchpad"].includes(panel) ? panel : null;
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
    "--preview-reserve": "150px",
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
    const dock = pillRef.current?.getBoundingClientRect();
    const anchor = event.currentTarget.getBoundingClientRect();
    const x = event.clientX || anchor.left + anchor.width / 2;
    const settings = { label: "Windocker Settings…", run: () => call("open_settings") };
    const danger = items.findIndex((item) => item.danger);
    const insertAt = danger === -1 ? items.length : danger;
    setPanel(null);
    closePreviewNow();
    setMenu({
      offset: dock ? x - dock.left - dock.width / 2 : 0,
      items: [...items.slice(0, insertAt), settings, ...items.slice(insertAt)],
    });
  };

  const moveWidget = (id: string, delta: number) => {
    const ids = config.widgets.map((w) => w.id);
    const index = ids.indexOf(id);
    const next = index + delta;
    if (index < 0 || next < 0 || next >= ids.length) return;
    [ids[index], ids[next]] = [ids[next], ids[index]];
    call("reorder_widgets", { ids });
  };

  const openWidget = (id: string, kind: string, toggle: boolean) => {
    if (kind === "windows-bridge") {
      setPanel(null);
      void call("show_windows_bridge");
      return;
    }
    setPanel((current) => toggle && current === id ? null : id);
  };

  return (
    <div
      ref={stageRef}
      className="stage"
      data-style={config.style}
      data-edge={config.edge}
      data-layout={config.layout}
      data-mag={config.magnification ? "1" : "0"}
      data-previews={config.previews ? "1" : "0"}
      data-collapsed={snap.collapsed ? "1" : "0"}
      style={vars}
      onMouseDown={() => setMenu(null)}
      onContextMenu={(event) =>
        onMenu(event, [
          { label: "Widget Gallery…", run: () => setPanel("picker") },
          { label: "Launchpad…", run: () => setPanel("launchpad") },
          { label: "Spotlight…", run: () => call("show_spotlight") },
          { label: "Windows Notifications & Tray…", run: () => call("show_windows_bridge") },
          {
            label: config.edge === "bottom" ? "Move Dock to Top" : "Move Dock to Bottom",
            run: () => call("patch_config", { patch: { edge: config.edge === "bottom" ? "top" : "bottom" } }),
          },
          { label: "Quit Windocker", run: () => invoke("quit"), danger: true },
        ])
      }
    >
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
      {menu && (
        <div className="dock-menu-row" style={{ "--dock-menu-offset": `${menu.offset}px` } as React.CSSProperties}>
          <div className="menu" ref={menuRef} role="menu" aria-label="Dock actions"
            onMouseDown={(event) => event.stopPropagation()}
            onContextMenu={(event) => { event.preventDefault(); event.stopPropagation(); }}
            onKeyDown={(event) => {
              const items = Array.from(event.currentTarget.querySelectorAll("button"));
              const active = items.indexOf(document.activeElement as HTMLButtonElement);
              const direction = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
              if (!direction) return;
              event.preventDefault();
              items[(active + direction + items.length) % items.length]?.focus();
            }}
          >
            {menu.items.map((item, index) => (
              <button key={`${item.label}-${index}`} role="menuitem" className={item.danger ? "danger" : ""}
                onClick={() => {
                  setMenu(null);
                  item.run();
                }}
              >{item.label}</button>
            ))}
          </div>
        </div>
      )}
      <div className="pill" ref={pillRef}
        onPointerMove={(event) => {
          if (event.pointerType === "touch" || !magConfig.current.enabled) return;
          const pill = event.currentTarget;
          const pr = pill.getBoundingClientRect();
          const mag = magRef.current;
          mag.cursorX = event.clientX - pr.left;
          const count = pill.querySelectorAll(".app-hit").length;
          if (!mag.slots || !mag.els || mag.els.length !== count) magMeasure();
          magKick();
        }}
        onPointerLeave={() => {
          magRef.current.cursorX = null;
          magKick();
        }}
        onWheel={(event) => {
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
            onOpen={() => openWidget(widget.id, widget.kind, true)}
            onMenu={(event) =>
              onMenu(event, [
                { label: "Configure / Open", run: () => openWidget(widget.id, widget.kind, false) },
                { label: "Move Left", run: () => moveWidget(widget.id, -1) },
                { label: "Move Right", run: () => moveWidget(widget.id, 1) },
                { label: "Widget Gallery…", run: () => setPanel("picker") },
                { label: "Remove Tile", run: () => call("remove_widget", { id: widget.id }), danger: true },
              ])
            }
            onCall={call}
            setPanel={setPanel}
            launchpadOpen={panel === "launchpad"}
            onToggleLaunchpad={() => setPanel((current) => current === "launchpad" ? null : "launchpad")}
            movePin={movePin}
            openMenu={onMenu}
            onPreviewHover={onPreviewHover}
            onPreviewLeave={onPreviewLeave}
          />
        ))}
      </div>
      {toast && <div className="toast" role="status">{toast.text}</div>}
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
    let sentBounds = "";
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect();
        if (r.width > 20 && r.height > 20) {
          const bounds = [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)];
          const key = bounds.join(",");
          // ResizeObserver and window resize can both fire for the same
          // layout; don't re-send (and re-register) unchanged bounds.
          if (key === sentBounds) return;
          sentBounds = key;
          invoke("preview_window", {
            hwnd: active.hwnd,
            pid: active.pid,
            bounds,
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
