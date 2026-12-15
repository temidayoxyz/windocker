import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import brandMark from "../../src-tauri/icons/64x64.png";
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
  type RuntimeState,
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
  if (!["main", "control"].includes(getCurrentWindow().label)) {
    return <button className="pill-btn" onClick={() => invoke("open_settings").catch(() => undefined)}>Open System Settings to edit {label}</button>;
  }

  const save = async (value: string) => {
    if (saving) return;
    setSaving(true);
    try {
      // Only clear the field if it still holds what was saved; text typed
      // while the save was in flight must not be discarded.
      if (await onSave(value)) setDraft((current) => current.trim() === value ? "" : current);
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

// A controlled field that follows external config changes (another dock
// window may have saved a newer value) without clobbering local typing, and
// only commits on blur when the user actually edited it. Uncontrolled
// defaultValue inputs instead kept showing the first window's value and
// committed that stale text on blur, reverting the other window's save.
function SyncedField({ value, onCommit, style, ...rest }: {
  value: string;
  onCommit?: (text: string) => void;
  style?: CSSProperties;
  name?: string;
  "aria-label"?: string;
  placeholder?: string;
  type?: string;
  min?: string | number;
  max?: string | number;
  step?: string | number;
  pattern?: string;
  maxLength?: number;
  required?: boolean;
}) {
  const [draft, setDraft] = useState(value);
  const [focused, setFocused] = useState(false);
  const dirty = useRef(false);
  const previousValue = useRef(value);
  useEffect(() => {
    if (value !== previousValue.current) {
      previousValue.current = value;
      if (!focused && !dirty.current) setDraft(value);
    }
  }, [value, focused]);
  return (
    <input
      {...rest}
      style={style}
      className="field"
      value={draft}
      onFocus={() => { setFocused(true); dirty.current = false; }}
      onChange={(event) => { setDraft(event.target.value); dirty.current = true; }}
      onBlur={() => {
        setFocused(false);
        if (dirty.current) {
          dirty.current = false;
          onCommit?.(draft);
        }
      }}
    />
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
  runtime: RuntimeState;
  onPatch: SavePatch;
  onCall: Call;
  error: string | null;
}) {
  const { config, runtime, onPatch, onCall, error } = props;
  const [tab, setTab] = useState<"appearance" | "dock" | "icons" | "automation">("appearance");
  const [changingDock, setChangingDock] = useState(false);
  const sections = [
    { id: "appearance", title: "Appearance", icon: "sun", description: "Choose how the dock looks on your desktop." },
    { id: "dock", title: "Dock & taskbar", icon: "list", description: "Choose where the dock appears and how it works with Windows." },
    { id: "icons", title: "App icons", icon: "grid", description: "Customize pinned and running apps." },
    { id: "automation", title: "Integrations", icon: "bolt", description: "Connect optional services and tune automatic actions." },
  ] as const;
  const page = sections.find((section) => section.id === tab) ?? sections[0];
  const activeStyle = STYLE_OPTIONS.find((option) => option.id === config.style)?.swatch ?? "#141b26";

  return (
    <section className="settings-workspace" aria-labelledby="settings-title">
      <aside className="settings-sidebar">
        <div className="settings-identity"><img className="settings-mark" src={brandMark} alt="" width={36} height={36} />Windocker</div>
        <nav className="settings-nav" aria-label="Settings sections">
          {sections.map((section) => (
            <button key={section.id} type="button" aria-current={tab === section.id ? "page" : undefined} onClick={() => setTab(section.id)}>
              <SfSymbol name={section.icon} size={15} />{section.title}
            </button>
          ))}
        </nav>
        <span className="settings-version">Version {runtime.version}</span>
      </aside>
      <div className="settings-content">
        <header className="settings-page-head">
          <h1 id="settings-title">{page.title}</h1>
          <p>{page.description}</p>
        </header>
        {error && <p className="desktop-panel-error" role="alert">{error}</p>}

      {tab === "appearance" && (
        <div className="settings-body">
          <div className="set-group">
            <div className="settings-preview" aria-label="Dock appearance preview">
              <div className="settings-preview-dock" style={{ "--preview-fill": activeStyle, "--preview-accent": config.accent } as React.CSSProperties}>
                {["finder", "safari", "terminal", "notes"].map((key) => <span key={key}><MacPackGlyph iconKey={key} pack={config.iconPack} /></span>)}
              </div>
            </div>
            <div className="set-kicker">Dock theme</div>
            <div className="swatch-grid">
              {STYLE_OPTIONS.map((st) => (
                <button
                  key={st.id}
                  className={`swatch-btn ${config.style === st.id ? "on" : ""}`}
                  aria-pressed={config.style === st.id}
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
                  aria-label={`Use accent color ${c}`}
                  aria-pressed={config.accent.toLowerCase() === c}
                  onClick={() => onPatch({ accent: c })}
                />
              ))}
              <input aria-label="Custom Accent" type="color" value={config.accent} onChange={(e) => onPatch({ accent: e.target.value })} />
            </div>
          </div>

          <SettingRange label="Dock size" min={0.75} max={1.45} step={0.01} value={config.scale} display={(value) => `${value.toFixed(2)}×`} onSave={(scale) => onPatch({ scale })} />
          <SettingRange label="Tile spacing" min={0} max={24} step={1} value={config.spacing} display={(value) => `${value}px`} onSave={(spacing) => onPatch({ spacing })} />
          <SettingRange label="Dock padding" min={2} max={20} step={1} value={config.padding} display={(value) => `${value}px`} onSave={(padding) => onPatch({ padding })} />
          <SettingRange label="Screen margin" min={0} max={48} step={1} value={config.edgeDistance} display={(value) => `${value}px`} onSave={(edgeDistance) => onPatch({ edgeDistance })} />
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
          {config.magnification && (
            <SettingRange label="Magnification strength" value={Math.round((config.magnificationAmount ?? 1) * 100)} min={0} max={160} step={5}
              display={(v) => `${v}%`}
              onSave={async (v) => onPatch({ magnificationAmount: v / 100 })} />
          )}
          <Toggle label="Hover icon labels" on={config.showLabels} set={(v) => onPatch({ showLabels: v })} />
          <Toggle label="Live window hover previews" on={config.previews} set={(v) => onPatch({ previews: v })} />
          <Toggle label="Dynamic Island notch (top-center live activities)" on={config.dynamicIsland} set={(v) => onPatch({ dynamicIsland: v })} />
        </div>
      )}

      {tab === "dock" && (
        <div className="settings-body">
          <div className="set-row">
            <span><strong>{runtime.paused ? "Dock paused" : "Dock active"}</strong><small className="settings-status-note">{runtime.paused ? "The Windows taskbar has been restored." : "Pause the dock until you’re ready to use it again."}</small></span>
            <button className="settings-action" type="button" disabled={changingDock} onClick={async () => {
              setChangingDock(true);
              try { await onCall("set_dock_paused", { paused: !runtime.paused }); }
              finally { setChangingDock(false); }
            }}>{runtime.paused ? "Resume dock" : "Pause dock"}</button>
          </div>
          <div className="set-row">
            <span><strong>Spotlight</strong><small className="settings-status-note">{runtime.shortcut ? <kbd className="settings-key">{runtime.shortcut}</kbd> : "Available from the Windocker tray menu."}</small></span>
            <button className="settings-action" type="button" onClick={() => void onCall("show_spotlight")}>Open Spotlight</button>
          </div>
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
            <SyncedField placeholder="e.g. London, Tokyo, New York" value={config.weatherQuery} onCommit={(text) => void onPatch({ weatherQuery: text })} />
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

        <footer className="settings-footer">
          <button type="button" className="settings-quit" onClick={() => void onCall("quit")}>Quit Windocker</button>
        </footer>
      </div>
    </section>
  );
}

function SettingRange({ label, value, min, max, step, display, onSave }: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: (value: number) => string;
  onSave: (value: number) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState<number | null>(null);
  const timer = useRef<number | null>(null);
  const generation = useRef(0);
  const pending = useRef<number | null>(null);
  const save = useRef(onSave);
  save.current = onSave;

  const commit = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    const next = pending.current;
    if (next === null) return;
    pending.current = null;
    const request = generation.current;
    void save.current(next).finally(() => {
      if (request === generation.current) setDraft(null);
    });
  };

  useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    const lastValue = pending.current;
    if (lastValue !== null) void save.current(lastValue);
    generation.current += 1;
  }, []);

  return (
    <label className="set-row">
      <span>{label}</span>
      <span className="settings-range">
        <input type="range" min={min} max={max} step={step} value={draft ?? value}
          onBlur={commit}
          onChange={(event) => {
            const next = event.currentTarget.valueAsNumber;
            setDraft(next);
            pending.current = next;
            generation.current += 1;
            if (timer.current !== null) window.clearTimeout(timer.current);
            timer.current = window.setTimeout(commit, 140);
          }}
        />
        <output>{display(draft ?? value)}</output>
      </span>
    </label>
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
            <SyncedField name="name" aria-label="Group name" value={group.name} maxLength={32} required />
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
      <CardBody key={widget.id} widget={widget} config={config} snap={snap} onPatch={onPatch} onCall={onCall} onClose={onClose} />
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
  onPatch: SavePatch;
  onCall: Call;
  onClose: () => void;
}) {
  const { widget, config, snap, onPatch, onCall, onClose } = props;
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
        <SyncedField placeholder="City name…" value={config.weatherQuery} onCommit={(text) => void onPatch({ weatherQuery: text })} />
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
    return <NoteEditor note={note} onCall={onCall} />;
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
          <SyncedField aria-label="Amount" name="amount" type="number" step="any" min={0} max={1_000_000_000} value={String(config.currencyAmount)} required />
          <SyncedField aria-label="Source currency code" name="from" pattern="[A-Za-z]{3}" maxLength={3} value={config.currencyFrom} required />
          <SyncedField aria-label="Target currency code" name="to" pattern="[A-Za-z]{3}" maxLength={3} value={config.currencyTo} required />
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

  if (widget.kind === "commands") {
    const actions = [
      { label: "Open Spotlight", command: "show_spotlight" },
      { label: "Toggle dark or light mode", command: "toggle_theme" },
      { label: "Take a screenshot", command: "screenshot", args: { mode: "screen" } },
      { label: "Show desktop", command: "show_desktop" },
      { label: "Lock screen", command: "lock_screen" },
      { label: "Empty Recycle Bin", command: "empty_recycle" },
      { label: "Open Task Manager", command: "open_task_manager" },
    ];
    return (
      <div className="list">
        {actions.map(({ label, command, args }) => (
          <button type="button" key={command} onClick={async () => {
            if (await onCall(command, args)) onClose();
          }}>{label}</button>
        ))}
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
        <SyncedField style={{ marginTop: 8 }} value={config.worldCities.join(", ")} onCommit={(text) => void onPatch({ worldCities: text.split(",").map((s) => s.trim()).filter(Boolean) })} />
      </div>
    );
  }

  return <p className="tiny">Live tile active on dock. Right-click to move or configure.</p>;
}

function NoteEditor({ note, onCall }: { note?: { id: string; text: string }; onCall: Call }) {
  const [draft, setDraft] = useState(note?.text ?? "");
  const [saved, setSaved] = useState(note?.text ?? "");
  const [saving, setSaving] = useState(false);
  const identity = useRef(note?.id);
  const adoptedText = useRef(note?.text ?? "");
  // Follow the backing note without discarding in-flight typing: a brand-new
  // note gaining its id (our own save completing) keeps the draft and only
  // adopts the saved baseline; a different note resets the editor; another
  // window's edit is adopted only while this editor is clean. (Previously
  // the editor was keyed by note id, so the new->created remount threw away
  // characters typed during the save.)
  useEffect(() => {
    const text = note?.text ?? "";
    if (identity.current !== note?.id) {
      const createdHere = identity.current === undefined && note?.id !== undefined;
      identity.current = note?.id;
      adoptedText.current = text;
      if (createdHere) {
        setSaved(text);
      } else {
        setDraft(text);
        setSaved(text);
      }
      return;
    }
    if (text !== adoptedText.current) {
      adoptedText.current = text;
      if (draft === saved) {
        setDraft(text);
        setSaved(text);
      }
    }
  }, [note?.id, note?.text, draft, saved]);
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
