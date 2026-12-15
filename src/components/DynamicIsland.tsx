import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useMemo, useRef, useState } from "react";
import { emptySnap } from "../App";
import { acceptsConfigRevision } from "../configRevision";
import {
  COLLAPSED_HEIGHT,
  EXPANDED_RADIUS,
  EXPANDED_WIDTH,
  ISLAND_WINDOW_HEIGHT,
  ISLAND_WINDOW_WIDTH,
  collapsedPillWidth,
  expandedPillHeight,
  islandActivities,
  isTimeLikeTitle,
  springChannelSettled,
  stepSpringChannels,
  type CollapsedTrailing,
  type IslandActivity,
  type SpringChannel,
  type VolumeFlash,
} from "../dynamicIsland";
import { SfSymbol } from "../icons/MacIcons";
import type { Config, Snapshot } from "../types";
import "./dynamic-island.css";

// The native island window is fixed-size (440x220, centred at the top by
// Rust and hidden in fullscreen); only this inner pill animates. Width,
// height and corner radius share one critically-damped spring so the
// shape settles together with no overshoot, and no window resize ever
// happens on hover/expand.
const COLLAPSED_RADIUS = 19;

type TimerActionPayload =
  | { kind: "focus-pause"; deadlineMs: number }
  | { kind: "focus-start" }
  | { kind: "timer-pause"; deadlineMs: number }
  | { kind: "timer-resume" }
  | { kind: "stopwatch-pause"; startedMs: number }
  | { kind: "stopwatch-start" };

// Pause/resume payloads mirror the dock widgets exactly (Widgets.tsx):
// timer_action takes { action } with a kebab-case `kind` tag
// (src-tauri/src/lib.rs TimerAction serde). Returns null when the
// activity has no safe action (e.g. a paused stopwatch, whose activity
// only surfaces while running).
function timerActionFor(activityId: string, config: Config): TimerActionPayload | null {
  if (activityId === "pomodoro") {
    if (config.pomoRunning && config.pomoDeadlineMs != null) {
      return { kind: "focus-pause", deadlineMs: config.pomoDeadlineMs };
    }
    return config.pomoPausedMs != null ? { kind: "focus-start" } : null;
  }
  if (activityId === "timer") {
    if (config.timerDeadlineMs != null && config.timerPausedMs == null) {
      return { kind: "timer-pause", deadlineMs: config.timerDeadlineMs };
    }
    return config.timerPausedMs != null ? { kind: "timer-resume" } : null;
  }
  if (activityId === "stopwatch") {
    return config.stopwatchStartedMs != null
      ? { kind: "stopwatch-pause", startedMs: config.stopwatchStartedMs }
      : null;
  }
  return null;
}

export function DynamicIsland() {
  const [config, setConfig] = useState<Config | null>(null);
  const [snap, setSnap] = useState<Snapshot>(emptySnap);
  const [expanded, setExpanded] = useState(false);
  const [flash, setFlash] = useState<(VolumeFlash & { until: number }) | null>(null);
  const [rendered, setRendered] = useState<number[]>([150, COLLAPSED_HEIGHT, COLLAPSED_RADIUS]);
  const [volDraft, setVolDraft] = useState<number | null>(null);
  const channelsRef = useRef<SpringChannel[]>([
    { value: 150, velocity: 0 },
    { value: COLLAPSED_HEIGHT, velocity: 0 },
    { value: COLLAPSED_RADIUS, velocity: 0 },
  ]);
  const lastFit = useRef("");
  const previousAudio = useRef<{ volume: number; muted: boolean } | null>(null);
  const volumeTimer = useRef<number | undefined>(undefined);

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

  useEffect(() => () => window.clearTimeout(volumeTimer.current), []);

  // Release a drafted slider value once the snapshot catches up with it.
  useEffect(() => {
    if (volDraft != null && Math.abs(snap.volume - volDraft) < 0.015) setVolDraft(null);
  }, [snap.volume, volDraft]);

  const enabled = config?.dynamicIsland === true;
  const activities = useMemo(
    () => (config && enabled
      ? islandActivities(config, snap, flash ? { volume: flash.volume, muted: flash.muted } : null)
      : []),
    [config, enabled, snap, flash],
  );
  const hasActivities = activities.length > 0;
  const primary: IslandActivity | null = hasActivities ? activities[0] : null;

  const mediaPlaying =
    snap.media?.status === "playing" && activities.some((a) => a.id === "media");
  const trailing: CollapsedTrailing = mediaPlaying
    ? "eq"
    : activities.length > 1
      ? "badge"
      : primary?.detail
        ? "detail"
        : "none";
  const mediaControls = activities.some((a) => a.id === "media");
  const volumeControls = flash != null && snap.audioAvailable;
  const timerActivity =
    activities.find((a) => a.id === "timer" || a.id === "pomodoro" || a.id === "stopwatch") ?? null;
  const timerAction = config && timerActivity ? timerActionFor(timerActivity.id, config) : null;

  const targetWidth = expanded
    ? EXPANDED_WIDTH
    : collapsedPillWidth(primary?.title ?? "", trailing, primary?.detail ?? "");
  const targetHeight = expanded
    ? expandedPillHeight({
        rows: Math.min(5, Math.max(0, activities.length - 1)),
        mediaControls,
        volumeControls,
        timerControls: timerAction != null,
      })
    : COLLAPSED_HEIGHT;
  const targetRadius = expanded ? EXPANDED_RADIUS : COLLAPSED_RADIUS;

  // Drive width/height/radius toward the target with the shared spring.
  // Channels persist across retargets in a ref, so interrupting a morph
  // (hover in/out, changing title) keeps the current velocity.
  useEffect(() => {
    if (!hasActivities) return;
    const targets = [targetWidth, targetHeight, targetRadius];
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      channelsRef.current = targets.map((value) => ({ value, velocity: 0 }));
      setRendered(targets);
      return;
    }
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = (now - last) / 1000; // springStep clamps dt to 50ms
      last = now;
      const next = stepSpringChannels(channelsRef.current, targets, dt);
      const settled = next.every((channel, i) => springChannelSettled(channel, targets[i]));
      channelsRef.current = settled
        ? targets.map((value) => ({ value, velocity: 0 }))
        : next;
      setRendered(channelsRef.current.map((channel) => channel.value));
      if (!settled) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [hasActivities, targetWidth, targetHeight, targetRadius]);

  const sendFit = (visible: boolean) => {
    const key = `${visible}:${ISLAND_WINDOW_WIDTH}x${ISLAND_WINDOW_HEIGHT}`;
    if (key === lastFit.current) return;
    lastFit.current = key;
    invoke("fit_island", { width: ISLAND_WINDOW_WIDTH, height: ISLAND_WINDOW_HEIGHT, visible }).catch(() => undefined);
  };

  // Report the fixed window size once per visibility flip (rounded-key dedup).
  useEffect(() => {
    sendFit(hasActivities);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasActivities]);

  if (!config || !enabled || !primary) {
    return <div className="dynamic-island-root" aria-hidden="true" />;
  }

  const openActivity = (activity: IslandActivity) => {
    if (!activity.widgetKind) return;
    const widget = config.widgets.find((item) => item.kind === activity.widgetKind);
    if (!widget) return;
    invoke("open_island_target", { widgetId: widget.id }).catch(() => undefined);
  };

  // media command strings verified in src-tauri/src/system.rs media_command:
  // "previous" | "toggle" | "next" (there is no "play_pause").
  const sendMedia = (command: "previous" | "toggle" | "next") => {
    invoke("media", { command }).catch(() => undefined);
  };

  const onVolumeSlider = (pct: number) => {
    const value = Math.min(100, Math.max(0, pct)) / 100;
    setVolDraft(value);
    window.clearTimeout(volumeTimer.current);
    volumeTimer.current = window.setTimeout(() => {
      invoke("set_volume", { value }).catch(() => undefined);
    }, 120);
  };

  const mediaProgress =
    snap.media && snap.media.durationSec > 0
      ? Math.min(100, Math.max(0, (snap.media.positionSec / snap.media.durationSec) * 100))
      : null;
  const sliderValue = Math.round((volDraft ?? (snap.muted ? 0 : snap.volume)) * 100);
  const [pillWidth, pillHeight, pillRadius] = rendered;

  return (
    <div className="dynamic-island-root">
      <div
        className={`island-pill${expanded ? " expanded" : ""}`}
        style={{
          width: pillWidth,
          height: pillHeight,
          borderRadius: `0 0 ${pillRadius}px ${pillRadius}px`,
        }}
        onMouseEnter={() => setExpanded(true)}
        onMouseLeave={() => setExpanded(false)}
      >
        {expanded ? (
          <div className="island-expanded">
            <button
              type="button"
              className="island-header"
              onClick={() => openActivity(primary)}
            >
              <SfSymbol name={primary.icon} size={17} className="island-icon" />
              <span className="island-row-text">
                <span className={`island-row-title${isTimeLikeTitle(primary.title) ? " time-like" : ""}`}>
                  {primary.title}
                </span>
                {primary.detail && <span className="island-row-detail">{primary.detail}</span>}
              </span>
            </button>

            {activities.slice(1, 6).map((activity) => (
              <button
                key={activity.id}
                type="button"
                className="island-row"
                onClick={() => openActivity(activity)}
              >
                <SfSymbol name={activity.icon} size={16} className="island-icon" />
                <span className="island-row-text">
                  <span className={`island-row-title${isTimeLikeTitle(activity.title) ? " time-like" : ""}`}>
                    {activity.title}
                  </span>
                  {activity.detail && <span className="island-row-detail">{activity.detail}</span>}
                </span>
              </button>
            ))}

            {mediaControls && snap.media && (
              <div className="island-controls island-media-controls">
                <button type="button" className="island-ctl" title="Previous" onClick={() => sendMedia("previous")}>
                  <SfSymbol name="prev" size={14} />
                </button>
                <button
                  type="button"
                  className="island-ctl island-ctl-primary"
                  title={snap.media.status === "playing" ? "Pause" : "Play"}
                  onClick={() => sendMedia("toggle")}
                >
                  <SfSymbol name={snap.media.status === "playing" ? "pause" : "play"} size={14} />
                </button>
                <button type="button" className="island-ctl" title="Next" onClick={() => sendMedia("next")}>
                  <SfSymbol name="next" size={14} />
                </button>
                {mediaProgress != null && (
                  <span className="island-progress" aria-hidden="true">
                    <i style={{ width: `${mediaProgress}%` }} />
                  </span>
                )}
              </div>
            )}

            {volumeControls && (
              <div className="island-controls island-volume-controls">
                <button
                  type="button"
                  className="island-ctl"
                  title={snap.muted ? "Unmute" : "Mute"}
                  disabled={!snap.audioAvailable}
                  onClick={() => invoke("toggle_mute").catch(() => undefined)}
                >
                  <SfSymbol name={snap.muted || sliderValue === 0 ? "volume-mute" : "volume"} size={14} />
                </button>
                <input
                  aria-label="Volume"
                  className="island-volume-slider"
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  disabled={!snap.audioAvailable}
                  value={sliderValue}
                  onChange={(e) => onVolumeSlider(Number(e.target.value))}
                />
                <span className="island-volume-pct">{snap.muted ? "Muted" : `${sliderValue}%`}</span>
              </div>
            )}

            {timerActivity && timerAction && (
              <div className="island-controls island-timer-controls">
                <button
                  type="button"
                  className="island-ctl"
                  title={timerAction.kind.includes("pause") ? "Pause" : "Resume"}
                  onClick={() => invoke("timer_action", { action: timerAction }).catch(() => undefined)}
                >
                  <SfSymbol name={timerAction.kind.includes("pause") ? "pause" : "play"} size={14} />
                </button>
                <span className="island-timer-label">
                  {timerActivity.id === "pomodoro" ? "Focus" : timerActivity.id === "timer" ? "Timer" : "Stopwatch"}
                </span>
              </div>
            )}
          </div>
        ) : (
          <button type="button" className="island-compact" onClick={() => openActivity(primary)}>
            <SfSymbol name={primary.icon} size={15} className="island-icon" />
            <span className={`island-compact-title${isTimeLikeTitle(primary.title) ? " time-like" : ""}`}>
              {primary.title}
            </span>
            {trailing === "eq" ? (
              <span className="island-eq" aria-hidden="true"><i /><i /><i /><i /></span>
            ) : trailing === "badge" ? (
              <span className="island-more">+{activities.length - 1}</span>
            ) : trailing === "detail" ? (
              <span className="island-compact-detail">{primary.detail}</span>
            ) : null}
            {flash && primary.id === "volume" && (
              <span className="island-volbar" aria-hidden="true">
                <i style={{ width: `${Math.round((flash.muted ? 0 : flash.volume) * 100)}%` }} />
              </span>
            )}
          </button>
        )}
      </div>
    </div>
  );
}
