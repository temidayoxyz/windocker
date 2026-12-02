import { invoke } from "@tauri-apps/api/core";
import { useEffect, useRef, useState } from "react";
import brandMark from "../../src-tauri/icons/64x64.png";
import { SfSymbol } from "../icons/MacIcons";
import "./desktop-panels.css";
import "./windows-bridge.css";

interface Notice {
  id: number;
  app: string;
  title: string;
  body: string;
  createdAt: number;
}

interface NotificationFeed {
  access: "allowed" | "denied" | "needsConsent" | "unavailable";
  notices: Notice[];
}

interface TrayEntry {
  id: string;
  name: string;
  canOpen: boolean;
  kind: "clock" | "desktop" | "tray";
}

function NotificationList() {
  const [feed, setFeed] = useState<NotificationFeed | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  const read = async (request = false) => {
    if (busy.current) return;
    busy.current = true;
    setLoading(true);
    setError(null);
    try {
      setFeed(await invoke<NotificationFeed>(request
        ? "request_windows_notification_access"
        : "read_windows_notifications"));
    } catch (failure) {
      setFeed(null);
      setError(String(failure));
    } finally {
      busy.current = false;
      setLoading(false);
    }
  };

  return (
    <section className="bridge-section" aria-labelledby="notifications-heading">
      <div className="bridge-section-head">
        <div>
          <h2 id="notifications-heading">Notifications</h2>
          <p>Read recent Windows notifications. Windocker keeps them in this panel.</p>
        </div>
        <button className="bridge-action" type="button" disabled={loading}
          onClick={() => void read(feed?.access === "needsConsent")}>
          {loading ? "Reading…" : feed?.access === "needsConsent" ? "Allow access" : feed ? "Refresh" : "Read notifications"}
        </button>
      </div>
      {error && <p role="alert" className="bridge-error">{error}</p>}
      {feed?.access === "needsConsent" && <p role="status" className="bridge-empty">Windows needs your permission to share notification content.</p>}
      {feed?.access === "denied" && <p role="status" className="bridge-empty">Windows denied notification access. You can review notification access in Windows Settings.</p>}
      {feed?.access === "unavailable" && <p role="status" className="bridge-empty">Windows notification access is unavailable in this session.</p>}
      {feed?.access === "allowed" && feed.notices.length === 0 && <p role="status" className="bridge-empty">There are no readable notifications in Windows Notification Center.</p>}
      {feed?.access === "allowed" && feed.notices.length > 0 && (
        <ul className="bridge-notifications">
          {feed.notices.map((notice) => (
            <li key={notice.id} className="bridge-notification">
              <div className="bridge-meta">
                <span>{notice.app}</span>
                <span>{new Date(notice.createdAt).toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" })}</span>
              </div>
              <strong>{notice.title}</strong>
              {notice.body && <p>{notice.body}</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function TrayList() {
  const [items, setItems] = useState<TrayEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [revision, refresh] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    invoke<TrayEntry[]>("read_windows_tray")
      .then((data) => { if (active) setItems(data); })
      .catch((failure) => { if (active) { setItems([]); setError(String(failure)); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [revision]);

  const open = async (id: string) => {
    setError(null);
    setOpening(id);
    try {
      await invoke("open_windows_tray_item", { id });
    } catch (failure) {
      setError(String(failure));
    } finally {
      setOpening(null);
    }
  };

  return (
    <section className="bridge-section" aria-labelledby="tray-heading">
      <div className="bridge-section-head">
        <div>
          <h2 id="tray-heading">System tray</h2>
          <p>Open the tray controls that Windows makes available.</p>
        </div>
        <button className="bridge-action" type="button" disabled={loading || opening !== null}
          onClick={() => refresh((previous) => previous + 1)}>{loading ? "Loading…" : "Refresh"}</button>
      </div>
      {error && <p role="alert" className="bridge-error">{error}</p>}
      {!loading && items.length === 0 && !error && <p role="status" className="bridge-empty">Windows hasn’t exposed any tray items right now.</p>}
      <ul className="bridge-tray-list" aria-busy={loading}>
        {items.map((item) => (
          <li key={item.id}>
            <button type="button" className="bridge-tray-item" disabled={!item.canOpen || loading || opening !== null}
              onClick={() => void open(item.id)}>
              <span className="bridge-tray-icon"><SfSymbol name={item.kind === "clock" ? "clock" : item.kind === "desktop" ? "minimize" : "grid"} size={17} /></span>
              <span>{item.name}</span>
              <span className="bridge-tray-detail">{opening === item.id ? "Opening…" : item.canOpen ? <SfSymbol name="chevron" size={14} /> : "Read only"}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function WindowsBridge() {
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"notifications" | "tray">("notifications");
  useEffect(() => {
    void invoke("auxiliary_ready").catch((failure) => setError(String(failure)));
  }, []);

  return (
    <main className="desktop-panel windows-bridge">
      <header className="bridge-header">
        <img src={brandMark} alt="" width={40} height={40} />
        <div><span>Windocker</span><h1>Windows bridge</h1></div>
        <button type="button" className="bridge-close" aria-label="Close Windows bridge"
          onClick={() => void invoke("close_auxiliary").catch((failure) => setError(String(failure)))}>
          <SfSymbol name="close" size={17} />
        </button>
      </header>
      {error && <p role="alert" className="bridge-error">{error}</p>}
      <nav className="bridge-tabs" aria-label="Windows bridge views">
        <button type="button" aria-pressed={tab === "notifications"} onClick={() => setTab("notifications")}>Notifications</button>
        <button type="button" aria-pressed={tab === "tray"} onClick={() => setTab("tray")}>System tray</button>
      </nav>
      <div hidden={tab !== "notifications"}><NotificationList /></div>
      {tab === "tray" && <TrayList />}
    </main>
  );
}
