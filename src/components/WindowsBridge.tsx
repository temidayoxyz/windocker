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

export function WindowsBridge() {
  const [error, setError] = useState<string | null>(null);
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
      <NotificationList />
    </main>
  );
}
