import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect, useRef, useState } from "react";
import { calculate } from "../calculator";
import { MAC_ICON_KEYS, MacPackGlyph, SfSymbol, WeatherGlyph } from "../icons/MacIcons";
import {
  ACCENT_PRESETS,
  CATALOG,
  CATEGORIES,
  ICON_PACKS,
  STYLE_OPTIONS,
  type AppEntry,
  type BluetoothDevice,
  type Config,
  type ConfigPatch,
  type FolderItem,
  type QuickPreview,
  type Snapshot,
  type WallpaperItem,
  type Widget,
  type WifiNetwork,
} from "../types";
import { AppIcon, bytes, executableKey, fmt, mins, sky, winsFor } from "./Widgets";

type Call = (cmd: string, args?: Record<string, unknown>) => Promise<boolean>;
type SavePatch = (patch: ConfigPatch) => Promise<boolean>;

function nativeMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function SecretField({ label, configured, onSave }: {
  label: string;
  configured: boolean;
  onSave: (value: string) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  if (getCurrentWindow().label !== "main") {
    return <button className="pill-btn" onClick={() => invoke("open_settings").catch(() => undefined)}>Open System Settings to edit {label}</button>;
  }

  const save = async (value: string) => {
    if (saving) return;
    setSaving(true);
    try {
      if (await onSave(value)) setDraft("");
    } finally {
      setSaving(false);
    }
  };
  return (
    <form className="set-group" onSubmit={(event) => { event.preventDefault(); void save(draft.trim()); }}>
      <label className="set-kicker">
        {label}
        <input
          className="field"
          type="password"
          autoComplete="off"
          maxLength={8192}
          placeholder={configured ? "Saved on this PC" : "Enter a value"}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
      </label>
      <div className="actions">
        <button className="primary" type="submit" disabled={saving || !draft.trim()}>Save</button>
        {configured && <button className="ghost danger" type="button" disabled={saving} onClick={() => void save("")}>Remove</button>}
      </div>
    </form>
  );
}

export function Welcome({ config, onDone }: { config: Config; onDone: (patch: ConfigPatch) => void }) {
  const [mode, setMode] = useState(config.taskbarMode);
  const [pack, setPack] = useState(config.iconPack);
  return (
    <section className="card mac-sheet">
      <div className="sheet-titlebar">
        <div className="traffic-lights"><span className="tl red" /><span className="tl yellow" /><span className="tl green" /></div>
        <h2>Welcome to Windocker</h2>
        <span />
      </div>
      <p className="tiny">Transform your Windows desktop into a macOS-inspired dock with native macOS icon packs and live bento widgets. Quitting always restores your Windows taskbar.</p>
      <div className="set-group">
        <div className="set-kicker">Windows Taskbar</div>
        <div className="seg">
          {(["autohide", "hidden", "untouched"] as const).map((item) => (
            <button key={item} className={mode === item ? "on" : ""} onClick={() => setMode(item)}>
              {item === "autohide" ? "Auto-hide" : item === "hidden" ? "Replace & Hide" : "Keep Visible"}
            </button>
          ))}
        </div>
      </div>
      <div className="set-group">
        <div className="set-kicker">macOS Icon Pack</div>
        <div className="seg">
          {ICON_PACKS.map((p) => (
            <button key={p.id} className={pack === p.id ? "on" : ""} onClick={() => setPack(p.id)}>
              {p.name}
            </button>
          ))}
        </div>
      </div>
      <div className="actions">
        <button className="primary" onClick={() => onDone({ taskbarMode: mode, iconPack: pack })}>Start Using Dock</button>
      </div>
    </section>
  );
}

export function Picker(props: {
  config: Config;
  filter: string;
  category: string;
  onFilter: (v: string) => void;
  onCategory: (v: string) => void;
  onAdd: (kind: string) => void;
  onRemove: (id: string) => void;
  onClose: () => void;
}) {
  const items = CATALOG.filter(
    (item) =>
      (props.category === "All" || item.category === props.category) &&
      `${item.name} ${item.blurb} ${item.category}`.toLowerCase().includes(props.filter.toLowerCase())
  );
  return (
    <section className="card picker mac-sheet">
      <div className="panel-head">
        <div className="row">
          <div className="traffic-lights"><button className="tl red" onClick={props.onClose} title="Close" /><span className="tl yellow" /><span className="tl green" /></div>
          <h2>Widget Gallery</h2>
          <span className="pill-count">{CATALOG.length} widgets</span>
        </div>
        <button className="x" aria-label="Close panel" onClick={props.onClose}>×</button>
      </div>
      <input className="field" placeholder="Search widgets (e.g. AI, Focus, Flip Clock, Notes, Weather)…" value={props.filter} onChange={(e) => props.onFilter(e.target.value)} />
      <div className="cats">
        <button className={props.category === "All" ? "on" : ""} onClick={() => props.onCategory("All")}>All</button>
        {CATEGORIES.map((cat) => (
          <button key={cat} className={props.category === cat ? "on" : ""} onClick={() => props.onCategory(cat)}>
            {cat}
          </button>
        ))}
      </div>
      <div className="grid">
        {items.map((item) => {
          const count = props.config.widgets.filter((w) => w.kind === item.kind).length;
          const existing = props.config.widgets.find((w) => w.kind === item.kind);
          return (
            <article key={item.kind} className={existing ? "added" : ""}>
              <div className="picker-item-head">
                <strong>{item.name}</strong>
                <span className="tiny-tag">{item.category}</span>
              </div>
              <div className="tiny">{item.blurb}</div>
              <div className="actions between">
                <span className="tiny">{count > 0 ? `${count} on dock` : "Ready to add"}</span>
                <div className="row-tight">
                  {existing && (
                    <button className="ghost sm" onClick={() => props.onRemove(existing.id)}>Remove</button>
                  )}
                  <button className="primary sm" onClick={() => props.onAdd(item.kind)}>{existing ? "+ Another" : "Add"}</button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

export function Settings(props: {
  config: Config;
  snap: Snapshot;
  onPatch: SavePatch;
  onClose: () => void;
}) {
  const { config, snap, onPatch } = props;
  const [tab, setTab] = useState<"appearance" | "dock" | "icons" | "automation">("appearance");

  return (
    <section className="card picker mac-sheet">
      <div className="panel-head">
        <div className="row">
          <div className="traffic-lights"><button className="tl red" onClick={props.onClose} title="Close" /><span className="tl yellow" /><span className="tl green" /></div>
          <h2>System Settings</h2>
        </div>
        <button className="x" aria-label="Close panel" onClick={props.onClose}>×</button>
      </div>

      <div className="cats">
        <button className={tab === "appearance" ? "on" : ""} onClick={() => setTab("appearance")}>Appearance</button>
        <button className={tab === "icons" ? "on" : ""} onClick={() => setTab("icons")}>Icons & Style</button>
        <button className={tab === "dock" ? "on" : ""} onClick={() => setTab("dock")}>Dock & Taskbar</button>
        <button className={tab === "automation" ? "on" : ""} onClick={() => setTab("automation")}>Smart & Keys</button>
      </div>

      {tab === "appearance" && (
        <div className="settings-body">
          <div className="set-group">
            <div className="set-kicker">Dock Theme</div>
            <div className="swatch-grid">
              {STYLE_OPTIONS.map((st) => (
                <button
                  key={st.id}
                  className={`swatch-btn ${config.style === st.id ? "on" : ""}`}
                  onClick={() => onPatch({ style: st.id })}
                >
                  <span className="swatch-dot" style={{ background: st.swatch }} />
                  <span>{st.name}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="set-row">
            <span>Accent Color</span>
            <div className="row-tight">
              {ACCENT_PRESETS.map((c) => (
                <button
                  key={c}
                  className={`accent-dot ${config.accent.toLowerCase() === c ? "on" : ""}`}
                  style={{ background: c }}
                  onClick={() => onPatch({ accent: c })}
                />
              ))}
              <input aria-label="Custom Accent" type="color" value={config.accent} onChange={(e) => onPatch({ accent: e.target.value })} />
            </div>
          </div>

          <div className="set-row"><span>Dock Size ({config.scale.toFixed(2)}×)</span><input type="range" min={0.75} max={1.45} step={0.01} value={config.scale} onChange={(e) => onPatch({ scale: Number(e.target.value) })} /></div>
          <div className="set-row"><span>Tile Spacing ({config.spacing}px)</span><input type="range" min={0} max={24} step={1} value={config.spacing} onChange={(e) => onPatch({ spacing: Number(e.target.value) })} /></div>
          <div className="set-row"><span>Dock Padding ({config.padding}px)</span><input type="range" min={2} max={20} step={1} value={config.padding} onChange={(e) => onPatch({ padding: Number(e.target.value) })} /></div>
          <div className="set-row"><span>Screen Margin ({config.edgeDistance}px)</span><input type="range" min={0} max={48} step={1} value={config.edgeDistance} onChange={(e) => onPatch({ edgeDistance: Number(e.target.value) })} /></div>
          <Toggle label="Windows Desktop Acrylic Blur" on={config.nativeBlur} set={(v) => onPatch({ nativeBlur: v })} />
        </div>
      )}

      {tab === "icons" && (
        <div className="settings-body">
          <div className="set-group">
            <div className="set-kicker">macOS Icon Pack</div>
            <div className="grid-2">
              {ICON_PACKS.map((p) => (
                <button
                  key={p.id}
                  className={`pack-card ${config.iconPack === p.id ? "on" : ""}`}
                  onClick={() => onPatch({ iconPack: p.id })}
                >
                  <div className="pack-preview">
                    <span className="mini-pack-icon"><MacPackGlyph iconKey="finder" pack={p.id} /></span>
                    <span className="mini-pack-icon"><MacPackGlyph iconKey="safari" pack={p.id} /></span>
                    <span className="mini-pack-icon"><MacPackGlyph iconKey="terminal" pack={p.id} /></span>
                    <span className="mini-pack-icon"><MacPackGlyph iconKey="notes" pack={p.id} /></span>
                  </div>
                  <strong>{p.name}</strong>
                  <span className="tiny">{p.desc}</span>
                </button>
              ))}
            </div>
          </div>
          <Toggle label="Frame Windows icons in macOS squircles" on={config.squircleWrap} set={(v) => onPatch({ squircleWrap: v })} />
          <Toggle label="Show running unpinned apps in dock" on={config.showRunningApps} set={(v) => onPatch({ showRunningApps: v })} />
          <Toggle label="Show macOS divider lines" on={config.dockDivider} set={(v) => onPatch({ dockDivider: v })} />
          <Toggle label="Cursor magnification wave" on={config.magnification} set={(v) => onPatch({ magnification: v })} />
          <Toggle label="Hover icon labels" on={config.showLabels} set={(v) => onPatch({ showLabels: v })} />
          <Toggle label="Live window hover previews" on={config.previews} set={(v) => onPatch({ previews: v })} />
        </div>
      )}

      {tab === "dock" && (
        <div className="settings-body">
          <div className="set-row"><span>Screen Edge</span><div className="seg"><button className={config.edge === "bottom" ? "on" : ""} onClick={() => onPatch({ edge: "bottom" })}>Bottom</button><button className={config.edge === "top" ? "on" : ""} onClick={() => onPatch({ edge: "top" })}>Top</button></div></div>
          <div className="set-row"><span>Bar Shape</span><div className="seg"><button className={config.layout === "pill" ? "on" : ""} onClick={() => onPatch({ layout: "pill" })}>Floating Pill</button><button className={config.layout === "full" ? "on" : ""} onClick={() => onPatch({ layout: "full" })}>Full Width</button></div></div>
          <div className="set-row"><span>Windows Taskbar</span><div className="seg">{(["untouched", "autohide", "hidden"] as const).map((mode) => <button key={mode} className={config.taskbarMode === mode ? "on" : ""} onClick={() => onPatch({ taskbarMode: mode })}>{mode === "untouched" ? "Leave" : mode === "autohide" ? "Auto-hide" : "Replace"}</button>)}</div></div>
          <div className="set-row"><span>Monitor</span><div className="seg"><button className={config.displayMode === "primary" ? "on" : ""} onClick={() => onPatch({ displayMode: "primary" })}>Primary</button><button className={config.displayMode === "follow" ? "on" : ""} onClick={() => onPatch({ displayMode: "follow" })}>Follow Pointer</button><button className={config.displayMode === "all" ? "on" : ""} onClick={() => onPatch({ displayMode: "all" })}>All Monitors</button></div></div>
          <Toggle label="Auto-hide Dock" on={config.autoHide} set={(v) => onPatch({ autoHide: v })} />
          <Toggle label="24-hour clock" on={config.clock24h} set={(v) => onPatch({ clock24h: v })} />
          <Toggle label="Launch at Windows startup" on={config.launchAtStartup} set={(v) => onPatch({ launchAtStartup: v })} />
        </div>
      )}

      {tab === "automation" && (
        <div className="settings-body">
          <Toggle label="Auto-pause media when calendar meeting begins" on={config.autoPauseMeeting} set={(v) => onPatch({ autoPauseMeeting: v })} />
          <div className="set-group">
            <div className="set-kicker">Weather City</div>
            <input className="field" placeholder="e.g. London, Tokyo, New York" defaultValue={config.weatherQuery} onBlur={(e) => onPatch({ weatherQuery: e.target.value })} />
          </div>
          <div className="set-group">
            <SecretField label="GitHub personal access token" configured={config.githubConfigured} onSave={(githubToken) => onPatch({ githubToken })} />
          </div>
          <div className="set-group">
            <SecretField label="DeepSeek API key" configured={config.deepseekConfigured} onSave={(deepseekKey) => onPatch({ deepseekKey })} />
            <SecretField label="Calendar feed URL" configured={config.calendarConfigured} onSave={(icalUrl) => onPatch({ icalUrl })} />
          </div>
        </div>
      )}

      <div className="panel-foot">
        <span className="tiny">Windocker · {snap.selfCpu.toFixed(1)}% CPU · {bytes(snap.selfMem)}</span>
        <button className="ghost danger" onClick={() => invoke("quit")}>Quit Windocker</button>
      </div>
    </section>
  );
}

export function LaunchpadModal({
  config,
  apps,
  onCall,
  onClose,
}: {
  config: Config;
  apps: Map<string, AppEntry>;
  onCall: Call;
  onClose: () => void;
}) {
  const [q, setQ] = useState("");
  const pinned = new Set(config.pins.flatMap((p) => (p.type === "app" ? [p.id] : [])));
  const list = [...apps.values()]
    .filter((a) => a.name.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name))
    .slice(0, 72);

  return (
    <section className="card picker mac-sheet">
      <div className="panel-head">
        <div className="row">
          <div className="traffic-lights"><button className="tl red" aria-label="Close panel" onClick={onClose} /><span className="tl yellow" /><span className="tl green" /></div>
          <h2>Launchpad</h2>
        </div>
        <button className="x" aria-label="Close panel" onClick={onClose}>×</button>
      </div>
      <input className="field" autoFocus placeholder="Search installed Windows apps…" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="launchpad-modal-grid">
        {list.map((app) => {
          const isPinned = pinned.has(app.id);
          return (
            <div key={app.id} className="lp-item">
              <button
                className="lp-launch"
                onClick={() => {
                  void onCall("launch_app", { id: app.id }).then((success) => { if (success) onClose(); });
                }}
              >
                <AppIcon app={app} pack={config.iconPack} squircleWrap={config.squircleWrap} customIcons={config.customIcons} />
                <span className="tiny truncate">{app.name}</span>
              </button>
              <button
                className={`lp-pin ${isPinned ? "on" : ""}`}
                title={isPinned ? "Remove from Dock" : "Pin to Dock"}
                onClick={() => onCall(isPinned ? "unpin_app" : "pin_app", { id: app.id })}
              >
                {isPinned ? "Pinned" : "+ Dock"}
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function WidgetCard(props: {
  id: string;
  config: Config;
  snap: Snapshot;
  apps: Map<string, AppEntry>;
  onPatch: SavePatch;
  onCall: Call;
  onClose: () => void;
}) {
  const { id, config, snap, apps, onPatch, onCall, onClose } = props;

  if (id === "wifi") {
    return <WifiPanel snap={snap} onCall={onCall} onClose={onClose} />;
  }

  if (id === "bluetooth") {
    return <BluetoothPanel snap={snap} onCall={onCall} onClose={onClose} />;
  }

  if (id.startsWith("stack:")) {
    const stackId = id.slice(6);
    const pin = config.pins.find((p) => p.type === "folder" && p.id === stackId);
    if (pin && pin.type === "folder") {
      return <StackPanel key={pin.id} name={pin.name} rootPath={pin.path} onCall={onCall} onClose={onClose} />;
    }
  }

  if (id.startsWith("icon:")) {
    const appId = id.slice(5);
    const app = apps.get(appId);
    const current = config.customIcons?.[appId] || "auto";
    return (
      <section className="card mac-sheet">
        <div className="panel-head">
          <h2>macOS Icon for {app?.name || "App"}</h2>
          <button className="x" aria-label="Close panel" onClick={onClose}>×</button>
        </div>
        <div className="icon-pick-grid">
          {MAC_ICON_KEYS.map((item) => (
            <button
              key={item.key}
              className={`icon-pick-btn ${current === item.key ? "on" : ""}`}
              onClick={() => {
                const next = { ...(config.customIcons || {}) };
                if (item.key === "auto") delete next[appId];
                else next[appId] = item.key;
                void onPatch({ customIcons: next }).then((success) => { if (success) onClose(); });
              }}
            >
              {item.key === "auto" ? (
                <span className="auto-glyph">Auto</span>
              ) : (
                <span className="mini-pack-icon"><MacPackGlyph iconKey={item.key} pack={config.iconPack === "native" ? "sequoia" : config.iconPack} /></span>
              )}
              <span className="tiny truncate">{item.label}</span>
            </button>
          ))}
        </div>
      </section>
    );
  }

  if (id.startsWith("group:")) {
    const group = config.groups.find((g) => g.id === id.slice(6));
    return (
      <section className="card mac-sheet">
        <div className="panel-head"><h2>{group?.name || "Folder"}</h2><button className="x" aria-label="Close panel" onClick={onClose}>×</button></div>
        {group && (
          <form className="row" onSubmit={async (event) => {
            event.preventDefault();
            const name = String(new FormData(event.currentTarget).get("name") ?? "").trim();
            if (name) await onCall("rename_group", { id: group.id, name });
          }}>
            <input className="field" name="name" aria-label="Group name" defaultValue={group.name} maxLength={32} required />
            <button className="pill-btn" type="submit">Rename</button>
          </form>
        )}
        <div className="list" style={{ marginTop: 8 }}>
          {group?.appIds.map((appId) => {
            const app = apps.get(appId);
            return (
              <button key={appId} onClick={async () => { if (await onCall("launch_app", { id: appId })) onClose(); }}>
                <span className="row">
                  <span className="mini-pack-icon"><AppIcon app={app} pack={config.iconPack} squircleWrap={config.squircleWrap} customIcons={config.customIcons} /></span>
                  <span>{app?.name || appId}</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>
    );
  }

  if (id.startsWith("windows:") || id.startsWith("exe:")) {
    const isExe = id.startsWith("exe:");
    const key = isExe ? id.slice(4) : id.slice(8);
    const app = isExe ? undefined : apps.get(key);
    const windows = isExe
      ? snap.running.filter((w) => executableKey(w.exe) === key)
      : app ? winsFor(app, snap.running) : [];
    return (
      <section className="card mac-sheet">
        <div className="panel-head"><h2>{app?.name || windows[0]?.name || "Windows"}</h2><button className="x" aria-label="Close panel" onClick={onClose}>×</button></div>
        <div className="list">
          {windows.map((w) => (
            <div key={w.hwnd} className="set-row window-action-row">
              <button className="truncate" onClick={async () => {
                if (await onCall("activate_window", { hwnd: w.hwnd, pid: w.pid, toggle: false })) onClose();
              }}>{w.title || w.name}</button>
              <div className="row-tight">
                <button className="win-ctrl-btn" aria-label={`Minimize ${w.title || w.name}`} onClick={() => onCall("minimize_window", { hwnd: w.hwnd, pid: w.pid })}>
                  <SfSymbol name="minimize" size={11} />
                </button>
                <button className="win-ctrl-btn danger" aria-label={`Close ${w.title || w.name}`} onClick={() => onCall("close_window", { hwnd: w.hwnd, pid: w.pid })}>
                  <SfSymbol name="close" size={11} />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    );
  }

  const widget = config.widgets.find((w) => w.id === id);
  if (!widget) return null;
  return (
    <section className="card mac-sheet">
      <div className="panel-head">
        <h2>{CATALOG.find((c) => c.kind === widget.kind)?.name || widget.kind}</h2>
        <button className="x" aria-label="Close panel" onClick={onClose}>×</button>
      </div>
      <CardBody key={widget.id} widget={widget} config={config} snap={snap} apps={apps} onPatch={onPatch} onCall={onCall} onClose={onClose} />
    </section>
  );
}

function StackPanel({
  name,
  rootPath,
  onCall,
  onClose,
}: {
  name: string;
  rootPath: string;
  onCall: Call;
  onClose: () => void;
}) {
  const [locations, setLocations] = useState([rootPath]);
  const curPath = locations[locations.length - 1] ?? rootPath;
  const [items, setItems] = useState<FolderItem[]>([]);
  const [offset, setOffset] = useState(0);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState("");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [preview, setPreview] = useState<QuickPreview | null>(null);
  const [previewStatus, setPreviewStatus] = useState("");
  const listRequest = useRef(0);
  const previewRequest = useRef(0);

  useEffect(() => {
    const request = ++listRequest.current;
    setLoading(true);
    setListError("");
    invoke<FolderItem[]>("list_folder", { path: curPath, offset, limit: 49 })
      .then((page) => {
        if (listRequest.current !== request) return;
        setItems((previous) => [...previous.slice(0, offset), ...page.slice(0, 48)]);
        setMore(page.length > 48);
      })
      .catch((error) => {
        if (listRequest.current === request) setListError(nativeMessage(error));
      })
      .finally(() => {
        if (listRequest.current === request) setLoading(false);
      });
    return () => { listRequest.current += 1; };
  }, [curPath, offset]);

  useEffect(() => () => { previewRequest.current += 1; }, []);

  const closePreview = () => {
    previewRequest.current += 1;
    setPreview(null);
    setPreviewStatus("");
  };

  const openPreview = async (item: FolderItem) => {
    const request = ++previewRequest.current;
    setPreview(null);
    setPreviewStatus("Loading preview…");
    try {
      const loaded = await invoke<QuickPreview>("quick_preview", { path: item.path });
      if (previewRequest.current !== request) return;
      setPreview(loaded);
      setPreviewStatus("");
    } catch (error) {
      if (previewRequest.current === request) setPreviewStatus(nativeMessage(error));
    }
  };

  const canGoUp = locations.length > 1;
  const navigate = (next: string[]) => {
    listRequest.current += 1;
    setItems([]);
    setOffset(0);
    setMore(false);
    setLoading(true);
    closePreview();
    setLocations(next);
  };
  const goUp = () => navigate(locations.slice(0, -1));
  return (
    <section className="card picker mac-sheet stack-sheet">
      <div className="panel-head">
        <div className="row">
          <div className="traffic-lights"><button className="tl red" aria-label="Close panel" onClick={onClose} /><span className="tl yellow" /><span className="tl green" /></div>
          {canGoUp && (
            <button className="pill-btn sm" onClick={goUp}>← Back</button>
          )}
          <h2 className="truncate">{curPath === rootPath ? name : curPath.split(/[/\\]/).pop()}</h2>
        </div>
        <div className="row-tight">
          <button className="win-ctrl-btn" onClick={() => setView(view === "grid" ? "list" : "grid")} title={view === "grid" ? "List view" : "Grid view"}>
            <SfSymbol name={view === "grid" ? "list" : "grid"} size={13} />
          </button>
          <button className="win-ctrl-btn" onClick={async () => { if (await onCall("open_file", { path: curPath })) onClose(); }} title="Open in Explorer">
            <SfSymbol name="external" size={13} />
          </button>
          <button className="win-ctrl-btn danger" onClick={onClose} title="Close">
            <SfSymbol name="close" size={12} />
          </button>
        </div>
      </div>

      {loading && items.length === 0 ? (
        <p className="tiny muted" role="status">Loading folder…</p>
      ) : listError && items.length === 0 ? (
        <p className="tiny" role="alert">{listError}</p>
      ) : items.length === 0 ? (
        <p className="tiny muted">This folder is empty.</p>
      ) : (
        <div className={view === "grid" ? "stack-grid" : "stack-list"}>
          {items.map((item) => (
            <div key={item.path} className={`stack-item ${preview?.path === item.path ? "on" : ""}`}>
              <button
                className="stack-main"
                onClick={async () => {
                  if (item.isDir) {
                    navigate([...locations, item.path]);
                  } else if (await onCall("open_file", { path: item.path })) {
                    onClose();
                  }
                }}
              >
                <span className={`stack-glyph ${item.isDir ? "dir" : ""}`}>
                  <SfSymbol name={item.isDir ? "folder" : "file"} size={view === "grid" ? 20 : 14} />
                </span>
                <span className="stack-meta">
                  <span className="tiny-bold truncate">{item.name}</span>
                  <span className="tiny muted">{item.isDir ? "Folder" : bytes(item.size)}</span>
                </span>
              </button>
              <button className="win-ctrl-btn stack-eye" onClick={() => void openPreview(item)} aria-label={`Quick preview ${item.name}`} title="Quick Preview">
                <SfSymbol name="eye" size={12} />
              </button>
            </div>
          ))}
        </div>
      )}

      {more && <button className="pill-btn" disabled={loading} onClick={() => setOffset(items.length)}>{loading ? "Loading…" : "Load more"}</button>}
      {listError && items.length > 0 && <p role="alert" className="tiny">{listError}</p>}
      {previewStatus && <p className="tiny" role="status">{previewStatus}</p>}
      {preview && (
        <div className="quick-preview-box">
          <div className="panel-head" style={{ marginBottom: 6 }}>
            <span className="tiny-bold truncate">{preview.name} · {preview.kind === "dir" ? `${preview.childCount ?? 0} items` : bytes(preview.size)}</span>
            <div className="row-tight">
              <button className="pill-btn sm" onClick={() => onCall("reveal_in_explorer", { path: preview.path })}>Reveal</button>
              <button className="pill-btn sm" onClick={async () => { if (await onCall("open_file", { path: preview.path })) onClose(); }}>Open</button>
              <button className="win-ctrl-btn" onClick={closePreview} aria-label="Close preview"><SfSymbol name="close" size={11} /></button>
            </div>
          </div>
          {preview.kind === "image" && preview.content && (
            <img src={preview.content} alt={preview.name} className="qp-img" />
          )}
          {preview.kind === "text" && preview.content != null && (
            <pre className="qp-text">{preview.content}</pre>
          )}
          {preview.kind === "dir" && (
            <p className="tiny muted">Folder containing {preview.childCount ?? 0} item(s).</p>
          )}
          {preview.kind === "binary" && (
            <p className="tiny muted">Binary file ({bytes(preview.size)}). Click Open to launch with default app.</p>
          )}
        </div>
      )}
    </section>
  );
}

function useRadioList<T>(command: string, enabled: boolean | null) {
  const [items, setItems] = useState<T[]>([]);
  const [loading, setLoading] = useState(enabled !== false);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(enabled !== false);
    setError("");
    if (enabled === false) {
      setItems([]);
      return;
    }
    invoke<T[]>(command)
      .then((value) => { if (active) setItems(value); })
      .catch((failure) => { if (active) setError(nativeMessage(failure)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [command, enabled, version]);
  return { items, loading, error, refresh: () => setVersion((current) => current + 1) };
}

function WifiPanel({ snap, onCall, onClose }: { snap: Snapshot; onCall: Call; onClose: () => void }) {
  const { items: nets, loading, error, refresh } = useRadioList<WifiNetwork>("list_wifi_networks", snap.wifiOn);
  const [connecting, setConnecting] = useState<string | null>(null);
  const connect = async (id: string) => {
    if (connecting) return;
    setConnecting(id);
    try {
      if (await onCall("connect_wifi", { id })) refresh();
    } finally {
      setConnecting(null);
    }
  };

  return (
    <section className="card mac-sheet">
      <div className="panel-head">
        <div className="row">
          <SfSymbol name="wifi" size={16} />
          <h2>Wi-Fi</h2>
        </div>
        <div className="row-tight">
          <button
            className={`mac-switch ${snap.wifiOn ? "on" : ""}`}
            onClick={() => onCall("toggle_radio", { kind: "wifi" })}
            title={snap.wifiOn ? "Turn Wi-Fi Off" : "Turn Wi-Fi On"}
          >
            <span />
          </button>
          <button className="x" aria-label="Close panel" onClick={onClose}>×</button>
        </div>
      </div>
      {snap.wifiOn === false ? (
        <p className="tiny muted">Wi-Fi is turned off.</p>
      ) : loading ? (
        <p className="tiny muted">Scanning networks…</p>
      ) : error ? (
        <p className="tiny" role="alert">{error}</p>
      ) : nets.length === 0 ? (
        <p className="tiny muted">No Wi-Fi networks found.</p>
      ) : (
        <div className="list">
          {nets.map((net) => (
            <button
              key={net.id}
              disabled={net.connected || connecting != null}
              onClick={() => void connect(net.id)}
            >
              <span className="row truncate">
                <SfSymbol name="wifi" size={13} />
                <span className="truncate">{net.ssid}</span>
              </span>
              <span className="row-tight">
                {net.connected ? (
                  <span className="tiny" style={{ color: "var(--up)", fontWeight: 600 }}>Connected</span>
                ) : (
                  <span className="tiny muted">{connecting === net.id ? "Connecting…" : `${net.signal}% · ${net.security}`}</span>
                )}
              </span>
            </button>
          ))}
        </div>
      )}
      <div className="row" style={{ marginTop: 10, justifyContent: "space-between" }}>
        <button className="pill-btn" onClick={refresh}>Refresh</button>
        <button className="pill-btn" onClick={async () => { if (await onCall("open_quick_settings", { kind: "wifi" })) onClose(); }}>
          Windows Wi-Fi Settings…
        </button>
      </div>
    </section>
  );
}

function BluetoothPanel({ snap, onCall, onClose }: { snap: Snapshot; onCall: Call; onClose: () => void }) {
  const { items: devices, loading, error, refresh } = useRadioList<BluetoothDevice>("list_bluetooth_devices", snap.bluetoothOn);

  return (
    <section className="card mac-sheet">
      <div className="panel-head">
        <div className="row">
          <SfSymbol name="bluetooth" size={16} />
          <h2>Bluetooth</h2>
        </div>
        <div className="row-tight">
          <button
            className={`mac-switch ${snap.bluetoothOn ? "on" : ""}`}
            onClick={() => onCall("toggle_radio", { kind: "bluetooth" })}
            title={snap.bluetoothOn ? "Turn Bluetooth Off" : "Turn Bluetooth On"}
          >
            <span />
          </button>
          <button className="x" aria-label="Close panel" onClick={onClose}>×</button>
        </div>
      </div>
      {snap.bluetoothOn === false ? (
        <p className="tiny muted">Bluetooth is turned off.</p>
      ) : loading ? (
        <p className="tiny muted">Loading devices…</p>
      ) : error ? (
        <p className="tiny" role="alert">{error}</p>
      ) : devices.length === 0 ? (
        <p className="tiny muted">No paired Bluetooth devices found.</p>
      ) : (
        <div className="list">
          {devices.map((dev, index) => (
            <button
              key={dev.address || `${dev.name}-${index}`}
              onClick={async () => {
                if (await onCall("open_quick_settings", { kind: "bluetooth" })) onClose();
              }}
            >
              <span className="row truncate">
                <SfSymbol name="bluetooth" size={13} />
                <span className="truncate">{dev.name}</span>
              </span>
              <span className="tiny" style={dev.connected ? { color: "var(--accent)", fontWeight: 600 } : undefined}>
                {dev.connected ? "Connected" : dev.paired ? "Paired" : "Nearby"}
              </span>
            </button>
          ))}
        </div>
      )}
      <div className="row" style={{ marginTop: 10, justifyContent: "space-between" }}>
        <button className="pill-btn" onClick={refresh}>Refresh</button>
        <button className="pill-btn" onClick={async () => { if (await onCall("open_quick_settings", { kind: "bluetooth" })) onClose(); }}>
          Bluetooth Settings…
        </button>
      </div>
    </section>
  );
}

function CardBody(props: {
  widget: Widget;
  config: Config;
  snap: Snapshot;
  apps: Map<string, AppEntry>;
  onPatch: SavePatch;
  onCall: Call;
  onClose: () => void;
}) {
  const { widget, config, snap, apps, onPatch, onCall, onClose } = props;
  const [text, setText] = useState("");
  const [wallpapers, setWallpapers] = useState<WallpaperItem[] | null>(null);

  useEffect(() => {
    if (widget.kind === "wallpaper" && wallpapers === null) {
      invoke<WallpaperItem[]>("list_wallpapers").then(setWallpapers).catch(() => setWallpapers([]));
    }
  }, [widget.kind, wallpapers]);

  if (widget.kind === "wallpaper") {
    return (
      <div>
        {wallpapers === null ? (
          <p className="tiny">Scanning Windows & Pictures wallpapers…</p>
        ) : wallpapers.length === 0 ? (
          <p className="tiny">No wallpaper images found in C:\Windows\Web\Wallpaper or Pictures.</p>
        ) : (
          <div className="wp-grid">
            {wallpapers.map((wp) => (
              <button key={wp.path} className="wp-card" onClick={() => onCall("set_wallpaper", { path: wp.path })}>
                <img src={wp.thumb} alt={wp.name} />
                <span className="tiny truncate">{wp.name}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (widget.kind === "brightness") {
    return (
      <div>
        {snap.brightness == null && <p className="tiny">Windows reported no direct brightness control for this display.</p>}
        <button className="pill-btn" onClick={() => onCall("open_quick_settings", { kind: "display" })}>Open Windows Display Settings</button>
      </div>
    );
  }

  if (widget.kind === "now-playing") {
    const media = snap.media;
    const pct = media && media.durationSec > 0 ? Math.min(100, (media.positionSec / media.durationSec) * 100) : 0;
    return (
      <div>
        <div className="value">{media?.title || "Nothing is playing"}</div>
        <div className="tiny" style={{ marginTop: 4 }}>{media?.artist || "Play music in Spotify, Apple Music, or your browser."}</div>
        <div className="track" style={{ width: "100%", marginTop: 12 }}><span style={{ width: `${pct}%`, background: "var(--accent)" }} /></div>
        <div className="actions">
          <button className="ghost" onClick={() => onCall("media", { command: "previous" })}><SfSymbol name="prev" size={14} /></button>
          <button className="primary" onClick={() => onCall("media", { command: "toggle" })}>{media?.status === "playing" ? "Pause" : "Play"}</button>
          <button className="ghost" onClick={() => onCall("media", { command: "next" })}><SfSymbol name="next" size={14} /></button>
        </div>
      </div>
    );
  }

  if (widget.kind === "weather" || widget.kind === "weather-details" || widget.kind === "today") {
    const w = snap.weather;
    return (
      <div>
        <input className="field" placeholder="City name…" defaultValue={config.weatherQuery} onBlur={(e) => onPatch({ weatherQuery: e.target.value })} />
        {w?.error && <p className="tiny">{w.error}</p>}
        {w && !w.error && (
          <div className="weather-hero">
            <WeatherGlyph code={w.code} size={32} />
            <div>
              <div className="value">{w.city} · {Math.round(w.tempC)}°C</div>
              <div className="tiny">{sky(w.code)} · Wind {Math.round(w.wind)} km/h · Humidity {Math.round(w.humidity)}% · H {Math.round(w.hi)}° / L {Math.round(w.lo)}°</div>
              {w.sunrise && <div className="tiny">Sunrise {w.sunrise} · Sunset {w.sunset}</div>}
            </div>
          </div>
        )}
        <div className="list">
          {w?.hourly.map((h) => (
            <div key={h.label} className="set-row">
              <span className="row-tight"><WeatherGlyph code={h.code} size={14} /> {h.label}</span>
              <span>{Math.round(h.tempC)}°</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (widget.kind === "ai-limits") {
    return (
      <div>
        <div className="list">
          {snap.aiUsage.map((a) => (
            <div key={a.id} className="ai-detail-card">
              <div className="set-row">
                <strong>{a.name}</strong>
                <span className="tiny">{a.model}</span>
              </div>
              <div className="set-row"><span>{a.primaryLabel}</span><span>{a.primaryMeta}</span></div>
              {a.secondaryLabel && <div className="set-row"><span>{a.secondaryLabel}</span><span>{a.secondaryMeta}</span></div>}
              <div className="tiny">{a.detail}</div>
            </div>
          ))}
        </div>
        <SecretField label="DeepSeek API key" configured={config.deepseekConfigured} onSave={(deepseekKey) => onPatch({ deepseekKey })} />
      </div>
    );
  }

  if (widget.kind === "todos") {
    return (
      <div>
        <form className="row" onSubmit={async (event) => {
          event.preventDefault();
          const draft = text.trim();
          if (draft && await onCall("add_todo", { text: draft })) {
            setText((current) => current.trim() === draft ? "" : current);
          }
        }}>
          <input className="field" aria-label="Reminder" value={text} placeholder="Add a reminder…" maxLength={200} required onChange={(e) => setText(e.target.value)} />
          <button className="primary" type="submit">Add</button>
        </form>
        <div className="list" style={{ marginTop: 8 }}>
          {config.todos.map((todo) => (
            <div key={todo.id} className="set-row">
              <label className="row">
                <input type="checkbox" checked={todo.done} onChange={() => onCall("toggle_todo", { id: todo.id })} />
                <span style={{ textDecoration: todo.done ? "line-through" : "none" }}>{todo.text}</span>
              </label>
              <button className="ghost danger" aria-label={`Delete reminder ${todo.text}`} onClick={() => onCall("delete_todo", { id: todo.id })}>Delete</button>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (widget.kind === "notes") {
    const note = config.notes[0];
    return <NoteEditor key={note?.id || "new"} note={note} onCall={onCall} />;
  }

  if (widget.kind === "calendar") {
    const events = [...config.events, ...snap.remoteEvents].sort((a, b) => a.startMs - b.startMs);
    return (
      <div>
        <form
          className="list"
          onSubmit={async (event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const data = new FormData(form);
            const title = String(data.get("title") || "").trim();
            const when = String(data.get("when") || "");
            const start = new Date(when).getTime();
            if (!title || !Number.isFinite(start)) return;
            if (await onCall("add_event", { title, startMs: start, endMs: start + 3600000 })) {
              const current = new FormData(form);
              if (current.get("when") === when && String(current.get("title")).trim() === title) form.reset();
            }
          }}
        >
          <input className="field" name="title" aria-label="Event title" placeholder="New event title" maxLength={120} required />
          <input className="field" name="when" aria-label="Event date and time" type="datetime-local" required />
          <button className="primary" type="submit">Add Event</button>
        </form>
        <SecretField label="Calendar feed URL" configured={config.calendarConfigured} onSave={(icalUrl) => onPatch({ icalUrl })} />
        {snap.icalError && <p className="tiny" role="status">{snap.icalError}</p>}
        <div className="list" style={{ marginTop: 8 }}>
          {events.map((event) => (
            <div key={event.id} className="set-row">
              <span>{event.allDay
                ? `${new Date(event.startMs).toLocaleDateString([], { month: "short", day: "numeric" })} · All day`
                : new Date(event.startMs).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })} · {event.title}</span>
              {event.source === "local" && <button className="danger" onClick={() => onCall("delete_event", { id: event.id })}>Delete</button>}
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (widget.kind === "timer") {
    return (
      <div className="actions">
        {[1, 5, 10, 15, 25].map((m) => (
          <button key={m} className="ghost" onClick={() => onCall("timer_action", { action: { kind: "timer-start", minutes: m } })}>{m}m</button>
        ))}
        <button className="primary" onClick={() => onCall("timer_action", { action: { kind: "timer-reset" } })}>Reset</button>
      </div>
    );
  }

  if (widget.kind === "stopwatch") {
    const running = config.stopwatchStartedMs != null;
    return (
      <div className="actions">
        <button className="primary" onClick={() => onCall("timer_action", { action: running ? { kind: "stopwatch-pause", startedMs: config.stopwatchStartedMs } : { kind: "stopwatch-start" } })}>
          {running ? "Pause" : "Start"}
        </button>
        <button className="ghost" onClick={() => onCall("timer_action", { action: { kind: "stopwatch-reset" } })}>Reset</button>
      </div>
    );
  }

  if (widget.kind === "pomodoro") {
    return (
      <div>
        <div className="actions">
          <button className="primary" onClick={() => onCall("timer_action", { action: config.pomoRunning && config.pomoDeadlineMs != null
            ? { kind: "focus-pause", deadlineMs: config.pomoDeadlineMs }
            : { kind: "focus-start" } })}
          >{config.pomoRunning ? "Pause" : config.pomoPausedMs != null ? "Resume" : config.pomoPhase === "break" ? "Start Break" : "Start Focus"}</button>
          <button className="ghost" onClick={() => onCall("timer_action", { action: { kind: "focus-reset" } })}>Reset</button>
        </div>
        <div className="set-row"><span>Focus length ({config.pomoFocusMin}m)</span><input type="range" min={5} max={90} value={config.pomoFocusMin} onChange={(e) => onPatch({ pomoFocusMin: Number(e.target.value) })} /></div>
        <div className="set-row"><span>Break length ({config.pomoBreakMin}m)</span><input type="range" min={1} max={30} value={config.pomoBreakMin} onChange={(e) => onPatch({ pomoBreakMin: Number(e.target.value) })} /></div>
      </div>
    );
  }

  if (widget.kind === "github") {
    return (
      <div>
        <SecretField label="GitHub personal access token" configured={config.githubConfigured} onSave={(githubToken) => onPatch({ githubToken })} />
        {snap.github?.error && <p className="tiny">{snap.github.error}</p>}
        {snap.github && !snap.github.error && <p>{snap.github.login} · {snap.github.total} in the past year · {snap.github.streak}d streak</p>}
        <div className="contrib" aria-hidden>
          {snap.github?.cells.slice(-98).map((n, i) => (
            <span key={i} style={{ background: n === 0 ? undefined : `rgba(48,209,88,${0.25 + Math.min(n, 12) / 16})` }} />
          ))}
        </div>
      </div>
    );
  }

  if (widget.kind === "currency") {
    return (
      <div>
        <form className="row" onSubmit={async (event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const currencyAmount = Number(data.get("amount"));
          const currencyFrom = String(data.get("from")).toUpperCase();
          const currencyTo = String(data.get("to")).toUpperCase();
          await onPatch({ currencyAmount, currencyFrom, currencyTo });
        }}>
          <input className="field" aria-label="Amount" name="amount" type="number" step="any" min={0} max={1_000_000_000} defaultValue={config.currencyAmount} required />
          <input className="field" aria-label="Source currency code" name="from" pattern="[A-Za-z]{3}" maxLength={3} defaultValue={config.currencyFrom} required />
          <input className="field" aria-label="Target currency code" name="to" pattern="[A-Za-z]{3}" maxLength={3} defaultValue={config.currencyTo} required />
          <button className="primary" type="submit">Convert</button>
        </form>
        {snap.currency?.error && <p className="tiny">{snap.currency.error}</p>}
        {snap.currency && !snap.currency.error && <p>{snap.currency.amount.toLocaleString()} {snap.currency.from} = {(snap.currency.amount * snap.currency.rate).toLocaleString(undefined, { maximumFractionDigits: 4 })} {snap.currency.to}</p>}
      </div>
    );
  }

  if (widget.kind === "screen-time") {
    const max = Math.max(1, ...snap.screenHours);
    return (
      <div>
        <div className="hours">{snap.screenHours.map((n, i) => <i key={i} style={{ height: `${(n / max) * 100}%` }} title={`${i}:00`} />)}</div>
        <div className="list" style={{ marginTop: 8 }}>
          {snap.screenApps.map((a) => <div key={a.name} className="set-row"><span>{a.name}</span><span>{mins(a.seconds)}</span></div>)}
        </div>
      </div>
    );
  }

  if (widget.kind === "storage") {
    return <div className="list">{snap.disks.map((d) => <div key={d.mount} className="set-row"><span>{d.mount || d.name}</span><span>{bytes(d.free)} free of {bytes(d.total)}</span></div>)}</div>;
  }

  if (widget.kind === "recycle") {
    return <div><p>{snap.recycleCount} items · {bytes(snap.recycleBytes)}</p><button className="ghost danger" onClick={() => onCall("empty_recycle")}>Empty macOS Trash</button></div>;
  }

  if (widget.kind === "battery") {
    const isWave = (widget.settings?.style as string) !== "pill";
    return (
      <div className="set-row">
        <span>Battery Style</span>
        <div className="seg">
          <button className={isWave ? "on" : ""} onClick={() => onCall("set_widget_settings", { id: widget.id, settings: { style: "wave" } })}>Liquid Wave</button>
          <button className={!isWave ? "on" : ""} onClick={() => onCall("set_widget_settings", { id: widget.id, settings: { style: "pill" } })}>Solid Squircle</button>
        </div>
      </div>
    );
  }

  if (widget.kind === "top" || widget.kind === "system-rings") {
    return (
      <div>
        {snap.topCpu.map((p) => <div key={p.name} className="set-row"><span>{p.name}</span><span>{p.value.toFixed(1)}% CPU</span></div>)}
        {snap.topRam.map((p) => <div key={p.name + "r"} className="set-row"><span>{p.name}</span><span>{p.value.toFixed(0)} MB</span></div>)}
        <div className="actions"><button className="primary" onClick={() => onCall("open_task_manager")}>Open Task Manager</button></div>
      </div>
    );
  }

  if (widget.kind === "search") {
    return (
      <form onSubmit={async (event) => { event.preventDefault(); if (text.trim() && await onCall("search", { query: text })) onClose(); }}>
        <input className="field" autoFocus placeholder="Search web or open C:\path…" value={text} onChange={(e) => setText(e.target.value)} />
      </form>
    );
  }

  if (widget.kind === "commands") {
    const matches = [...apps.values()].filter((a) => a.name.toLowerCase().includes(text.toLowerCase())).slice(0, 6);
    const trimmed = text.trim();
    const calcResult = calculate(trimmed);
    const sysCmds = [
      { key: "theme", label: "Toggle Dark / Light Mode", run: () => onCall("toggle_theme") },
      { key: "screenshot", label: "Take Screenshot", run: () => onCall("screenshot", { mode: "screen" }) },
      { key: "desktop", label: "Show Desktop", run: () => onCall("show_desktop") },
      { key: "lock", label: "Lock Screen", run: () => onCall("lock_screen") },
      { key: "trash", label: "Empty Trash", run: () => onCall("empty_recycle") },
      { key: "taskmgr", label: "Open Activity / Task Manager", run: () => onCall("open_task_manager") },
    ].filter((c) => !trimmed || c.key.includes(trimmed.toLowerCase()) || c.label.toLowerCase().includes(trimmed.toLowerCase()));

    return (
      <div>
        <input
          className="field"
          autoFocus
          placeholder="Spotlight: app, math (24*60), lock, theme, screenshot…"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={async (event) => {
            if (event.key !== "Enter" || !trimmed || calcResult != null) return;
            const success = matches[0]
              ? await onCall("launch_app", { id: matches[0].id })
              : sysCmds[0] ? await sysCmds[0].run() : await onCall("search", { query: trimmed });
            if (success) onClose();
          }}
        />
        {calcResult != null && <div className="spotlight-calc">= {calcResult}</div>}
        <div className="list" style={{ marginTop: 8 }}>
          {matches.map((a) => (
            <button key={a.id} onClick={async () => { if (await onCall("launch_app", { id: a.id })) onClose(); }}>
              <span className="row">
                <span className="mini-pack-icon"><AppIcon app={a} pack={config.iconPack} squircleWrap={config.squircleWrap} customIcons={config.customIcons} /></span>
                <span>{a.name}</span>
              </span>
              <span className="tiny">App</span>
            </button>
          ))}
          {sysCmds.slice(0, 4).map((c) => (
            <button key={c.key} onClick={async () => { if (await c.run()) onClose(); }}>
              <span>{c.label}</span>
              <span className="tiny">Action</span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  if (widget.kind === "world-clock") {
    return (
      <div>
        <div className="list">
          {snap.clocks.map((city) => (
            <div key={city.label} className="set-row">
              <span>{city.label}</span>
              <span>{city.time} <span className="tiny">UTC{city.offset}</span></span>
            </div>
          ))}
        </div>
        <input className="field" style={{ marginTop: 8 }} defaultValue={config.worldCities.join(", ")} onBlur={(e) => onPatch({ worldCities: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })} />
      </div>
    );
  }

  return <p className="tiny">Live tile active on dock. Right-click to move or configure.</p>;
}

function NoteEditor({ note, onCall }: { note?: { id: string; text: string }; onCall: Call }) {
  const [draft, setDraft] = useState(note?.text ?? "");
  const [saved, setSaved] = useState(note?.text ?? "");
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (saving || draft === saved || (!note && !draft.trim())) return;
    setSaving(true);
    try {
      if (await onCall("save_note", { id: note?.id || "", text: draft })) setSaved(draft);
    } finally {
      setSaving(false);
    }
  };
  return (
    <form onSubmit={(event) => { event.preventDefault(); void save(); }}>
      <textarea aria-label="Note text" value={draft} maxLength={4000} placeholder="First line becomes the dock title…" onChange={(event) => setDraft(event.target.value)} />
      <div className="actions"><button className="primary" type="submit" disabled={saving || draft === saved}>Save Note</button></div>
    </form>
  );
}

function Toggle({ label, on, set }: { label: string; on: boolean; set: (v: boolean) => void }) {
  return (
    <div className="set-row">
      <span>{label}</span>
      <button className={`mac-switch ${on ? "on" : ""}`} onClick={() => set(!on)} role="switch" aria-checked={on} aria-label={label}>
        <span />
      </button>
    </div>
  );
}

export { fmt };
