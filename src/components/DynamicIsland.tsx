import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useMemo, useRef, useState } from "react";
import { emptySnap } from "../App";
import { acceptsConfigRevision } from "../configRevision";
import { islandActivities, type IslandActivity, type VolumeFlash } from "../dynamicIsland";
import { SfSymbol } from "../icons/MacIcons";
import type { Config, Snapshot } from "../types";
import "./dynamic-island.css";

export function DynamicIsland() {
  const [config, setConfig] = useState<Config | null>(null);
  const [snap, setSnap] = useState<Snapshot>(emptySnap);
  const [expanded, setExpanded] = useState(false);
  const [flash, setFlash] = useState<(VolumeFlash & { until: number }) | null>(null);
  const pillRef = useRef<HTMLDivElement | null>(null);
  const lastFit = useRef("");
  const previousAudio = useRef<{ volume: number; muted: boolean } | null>(null);

  useEffect(() => {
    let disposed = false;
    const unlisten: (() => void)[] = [];
    const keep = async (subscription: Promise<() => void>) => {
      const off = await subscription;
      if (disposed) off();
      else unlisten.push(off);
    };
    void keep(listen<Config>("config", ({ payload }) => {
      if (!disposed) setConfig((current) => acceptsConfigRevision(current?.revision, payload.revision) ? payload : current);
    }));
    void keep(listen<Snapshot>("snapshot", ({ payload }) => {
      if (!disposed) setSnap(payload);
    }));
    void invoke<{ config: Config }>("bootstrap").then((boot) => {
      if (!disposed) setConfig(boot.config);
    }).catch(() => undefined);
    return () => {
      disposed = true;
      unlisten.forEach((off) => off());
    };
  }, []);

  // Volume/mute changes flash in the island briefly, like a system HUD.
  useEffect(() => {
    const previous = previousAudio.current;
    previousAudio.current = { volume: snap.volume, muted: snap.muted };
    if (!previous || !snap.audioAvailable) return;
    if (previous.volume === snap.volume && previous.muted === snap.muted) return;
    setFlash({ volume: snap.volume, muted: snap.muted, until: Date.now() + 2200 });
  }, [snap.volume, snap.muted, snap.audioAvailable]);

  useEffect(() => {
    if (!flash) return;
    const timer = window.setTimeout(() => setFlash(null), Math.max(0, flash.until - Date.now()));
    return () => window.clearTimeout(timer);
  }, [flash]);

  const enabled = config?.dynamicIsland === true;
  const activities = useMemo(
    () => (config && enabled
      ? islandActivities(config, snap, flash ? { volume: flash.volume, muted: flash.muted } : null)
      : []),
    [config, enabled, snap, flash],
  );

  const sendFit = (width: number, height: number, visible: boolean) => {
    const key = `${visible}:${Math.round(width)}x${Math.round(height)}`;
    if (key === lastFit.current) return;
    lastFit.current = key;
    invoke("fit_island", { width, height, visible }).catch(() => undefined);
  };

  useEffect(() => {
    if (activities.length === 0) sendFit(360, 44, false);
  }, [activities.length]);

  useEffect(() => {
    const el = pillRef.current;
    if (!el || activities.length === 0) return;
    const report = () => sendFit(el.offsetWidth, el.offsetHeight, true);
    const observer = new ResizeObserver(report);
    observer.observe(el);
    report();
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activities.length > 0, expanded]);

  if (!config || !enabled || activities.length === 0) {
    return <div className="dynamic-island-root" aria-hidden="true" />;
  }

  const openActivity = (activity: IslandActivity) => {
    if (!activity.widgetKind) return;
    const widget = config.widgets.find((item) => item.kind === activity.widgetKind);
    if (!widget) return;
    invoke("open_island_target", { widgetId: widget.id }).catch(() => undefined);
  };

  const primary = activities[0];
  return (
    <div className="dynamic-island-root">
      <div
        ref={pillRef}
        className={`island-pill${expanded ? " expanded" : ""}`}
        onMouseEnter={() => setExpanded(true)}
        onMouseLeave={() => setExpanded(false)}
      >
        {expanded ? (
          activities.slice(0, 5).map((activity) => (
            <button
              key={activity.id}
              type="button"
              className="island-row"
              onClick={() => openActivity(activity)}
            >
              <SfSymbol name={activity.icon} size={16} className="island-icon" />
              <span className="island-row-text">
                <span className="island-row-title">{activity.title}</span>
                {activity.detail && <span className="island-row-detail">{activity.detail}</span>}
              </span>
            </button>
          ))
        ) : (
          <button type="button" className="island-compact" onClick={() => openActivity(primary)}>
            <SfSymbol name={primary.icon} size={15} className="island-icon" />
            <span className="island-compact-title">{primary.title}</span>
            {activities.length > 1 && <span className="island-more">+{activities.length - 1}</span>}
          </button>
        )}
      </div>
    </div>
  );
}
