import { fmt, remain } from "./timefmt.ts";
import { springStep as dockSpringStep } from "./dockMath.ts";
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

/* ------------------------------------------------------------------ */
/* Fixed-window pill geometry + critically-damped spring               */
/*                                                                     */
/* The island window itself is a fixed 440x220 surface owned by the    */
/* native side; only this inner pill morphs (width/height/radius),    */
/* so hover/expand never resizes the HWND. All helpers below are pure  */
/* and unit-tested (tests/dynamic-island.test.mjs).                    */
/* ------------------------------------------------------------------ */

export const ISLAND_WINDOW_WIDTH = 440;
export const ISLAND_WINDOW_HEIGHT = 220;

export const COLLAPSED_MIN_WIDTH = 150;
export const COLLAPSED_MAX_WIDTH = 260;
export const COLLAPSED_HEIGHT = 38;
export const EXPANDED_WIDTH = 360;
export const EXPANDED_MAX_HEIGHT = 210;
export const EXPANDED_RADIUS = 20;

export type CollapsedTrailing = "eq" | "badge" | "detail" | "none";

/** Content-driven collapsed width, clamped to 150..260px. */
export function collapsedPillWidth(
  title: string,
  trailing: CollapsedTrailing,
  detail = "",
): number {
  const titlePx = Math.min(title.length * 7.2, 150);
  const trailingPx =
    trailing === "eq" || trailing === "badge"
      ? 30
      : trailing === "detail"
        ? Math.min(detail.length * 6, 60) + 8
        : 0;
  const estimated = 44 + titlePx + trailingPx;
  return Math.min(COLLAPSED_MAX_WIDTH, Math.max(COLLAPSED_MIN_WIDTH, estimated));
}

export interface ExpandedHeightParts {
  rows: number;
  mediaControls: boolean;
  volumeControls: boolean;
  timerControls: boolean;
}

/** Expanded pill height from its content blocks, clamped to at most 210px. */
export function expandedPillHeight(parts: ExpandedHeightParts): number {
  const rows = Math.max(0, Math.min(5, Math.floor(parts.rows)));
  let height = 12 + 46; // top padding + header
  if (rows > 0) height += 6 + rows * 34 + (rows - 1) * 2;
  if (parts.mediaControls) height += 6 + 38;
  if (parts.volumeControls) height += 6 + 36;
  if (parts.timerControls) height += 6 + 32;
  height += 12; // bottom padding
  return Math.min(EXPANDED_MAX_HEIGHT, Math.max(96, height));
}

/** Titles rendered from a countdown/elapsed clock get tabular figures. */
export function isTimeLikeTitle(title: string): boolean {
  return /^\d{1,3}:\d{2}/.test(title.trim());
}

/* Critically damped spring (zeta = 1): delegates to the single exact
 * implementation in dockMath.ts so the dock wave and the island pill share
 * one spring (dockMath.springStep, dt clamped to 50ms). */

export const ISLAND_SPRING_OMEGA = 16; // rad/s, re-tuned for this pill (~0.5s settle)
export const SPRING_MAX_DT_SEC = 0.05;

export interface SpringChannel {
  value: number;
  velocity: number;
}

export function springStep(
  channel: SpringChannel,
  target: number,
  dtSec: number,
  omega: number = ISLAND_SPRING_OMEGA,
): SpringChannel {
  const next = dockSpringStep({ x: channel.value, v: channel.velocity }, target, omega, dtSec);
  return { value: next.x, velocity: next.v };
}

export function stepSpringChannels(
  channels: readonly SpringChannel[],
  targets: readonly number[],
  dtSec: number,
  omega: number = ISLAND_SPRING_OMEGA,
): SpringChannel[] {
  return channels.map((channel, i) => springStep(channel, targets[i], dtSec, omega));
}

export function springChannelSettled(
  channel: SpringChannel,
  target: number,
  valueEpsilon = 0.05,
  velocityEpsilon = 1,
): boolean {
  return (
    Math.abs(channel.value - target) <= valueEpsilon &&
    Math.abs(channel.velocity) <= velocityEpsilon
  );
}

export function springChannelsSettled(
  channels: readonly SpringChannel[],
  targets: readonly number[],
): boolean {
  return channels.every((channel, i) => springChannelSettled(channel, targets[i]));
}
