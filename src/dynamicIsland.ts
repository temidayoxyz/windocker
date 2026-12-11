import { fmt, remain } from "./timefmt.ts";
import type { Config, Snapshot } from "./types";

export interface IslandActivity {
  id: string;
  icon: string;
  title: string;
  detail: string;
  /** Dock widget kind to open on click, when the user has that widget. */
  widgetKind: string | null;
  priority: number;
}

export interface VolumeFlash {
  volume: number;
  muted: boolean;
}

const EVENT_WINDOW_MS = 60 * 60 * 1000;

/**
 * Derives the live activities shown in the Dynamic Island from the same
 * config + snapshot the dock widgets render from. Sorted by priority;
 * an empty result means the island stays hidden.
 */
export function islandActivities(
  config: Config,
  snap: Snapshot,
  volumeFlash?: VolumeFlash | null,
): IslandActivity[] {
  const activities: IslandActivity[] = [];
  const now = snap.nowMs;

  if (volumeFlash && snap.audioAvailable) {
    activities.push({
      id: "volume",
      icon: volumeFlash.muted ? "volume-mute" : "volume",
      title: volumeFlash.muted ? "Muted" : `${Math.round(volumeFlash.volume * 100)}%`,
      detail: snap.audioDevice || "Volume",
      widgetKind: "volume",
      priority: 0,
    });
  }

  const media = snap.media;
  if (media && (media.status === "playing" || media.status === "paused") && (media.title || media.artist)) {
    const playing = media.status === "playing";
    activities.push({
      id: "media",
      icon: "music",
      title: media.title || "Now playing",
      detail: [media.artist, playing ? "Playing" : "Paused"].filter(Boolean).join(" · "),
      widgetKind: "now-playing",
      priority: playing ? 1 : 5,
    });
  }

  if (config.pomoRunning) {
    const left = remain(config.pomoDeadlineMs, null, now);
    activities.push({
      id: "pomodoro",
      icon: "focus",
      title: fmt(left),
      detail: `${config.pomoPhase === "break" ? "Break" : "Focus"} ${config.pomoRound}/${config.pomoTotalRounds}`,
      widgetKind: "pomodoro",
      priority: 2,
    });
  } else if (config.pomoPausedMs != null) {
    activities.push({
      id: "pomodoro",
      icon: "pause",
      title: fmt(config.pomoPausedMs),
      detail: `${config.pomoPhase === "break" ? "Break" : "Focus"} paused`,
      widgetKind: "pomodoro",
      priority: 6,
    });
  }

  if (config.timerDeadlineMs != null && config.timerPausedMs == null) {
    activities.push({
      id: "timer",
      icon: "timer",
      title: fmt(remain(config.timerDeadlineMs, null, now)),
      detail: "Timer",
      widgetKind: "timer",
      priority: 3,
    });
  } else if (config.timerPausedMs != null) {
    activities.push({
      id: "timer",
      icon: "pause",
      title: fmt(config.timerPausedMs),
      detail: "Timer paused",
      widgetKind: "timer",
      priority: 7,
    });
  }

  if (config.stopwatchStartedMs != null) {
    const elapsed = config.stopwatchAccumMs + Math.max(0, now - config.stopwatchStartedMs);
    activities.push({
      id: "stopwatch",
      icon: "timer",
      title: fmt(elapsed, true),
      detail: "Stopwatch",
      widgetKind: "stopwatch",
      priority: 4,
    });
  }

  if (snap.micAvailable && snap.micMuted) {
    activities.push({
      id: "mic",
      icon: "mic-off",
      title: "Mic muted",
      detail: "Microphone",
      widgetKind: "volume",
      priority: 8,
    });
  }

  if (snap.batteryPct != null && snap.batteryCharging) {
    activities.push({
      id: "battery",
      icon: "bolt",
      title: `${Math.round(snap.batteryPct)}%`,
      detail: "Charging",
      widgetKind: "battery",
      priority: 9,
    });
  } else if (snap.batteryPct != null && snap.batteryPct <= 20 && !snap.onAc) {
    activities.push({
      id: "battery",
      icon: "battery",
      title: `${Math.round(snap.batteryPct)}%`,
      detail: "Battery low",
      widgetKind: "battery",
      priority: 10,
    });
  }

  const nextEvent = [...config.events, ...snap.remoteEvents]
    .filter((event) => event.endMs > now && event.startMs <= now + EVENT_WINDOW_MS)
    .sort((a, b) => a.startMs - b.startMs)[0];
  if (nextEvent) {
    const minutes = Math.round((nextEvent.startMs - now) / 60000);
    activities.push({
      id: "event",
      icon: "calendar",
      title: nextEvent.title || "Event",
      detail: nextEvent.startMs <= now ? "Happening now" : minutes <= 0 ? "Starting now" : `In ${minutes}m`,
      widgetKind: "calendar",
      priority: 11,
    });
  }

  return activities.sort((a, b) => a.priority - b.priority);
}
