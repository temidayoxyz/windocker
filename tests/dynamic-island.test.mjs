import assert from "node:assert/strict";
import { test } from "node:test";
import {
  COLLAPSED_HEIGHT,
  COLLAPSED_MAX_WIDTH,
  COLLAPSED_MIN_WIDTH,
  EXPANDED_MAX_HEIGHT,
  collapsedPillWidth,
  expandedPillHeight,
  islandActivities,
  isTimeLikeTitle,
  springChannelSettled,
  springStep,
  stepSpringChannels,
} from "../src/dynamicIsland.ts";

const NOW = 1_000_000_000_000;

function config(overrides = {}) {
  return {
    timerDeadlineMs: null,
    timerPausedMs: null,
    stopwatchAccumMs: 0,
    stopwatchStartedMs: null,
    pomoDeadlineMs: null,
    pomoPausedMs: null,
    pomoPhase: "focus",
    pomoRunning: false,
    pomoFocusMin: 25,
    pomoBreakMin: 5,
    pomoRound: 1,
    pomoTotalRounds: 4,
    events: [],
    ...overrides,
  };
}

function snap(overrides = {}) {
  return {
    nowMs: NOW,
    batteryPct: null,
    batteryCharging: false,
    onAc: true,
    volume: 0.5,
    muted: false,
    micMuted: false,
    micAvailable: false,
    audioAvailable: true,
    audioDevice: "Speakers",
    media: null,
    remoteEvents: [],
    ...overrides,
  };
}

test("island stays hidden when nothing is active", () => {
  assert.deepEqual(islandActivities(config(), snap()), []);
});

test("now playing outranks timers, and a volume flash outranks media", () => {
  const media = { title: "Song", artist: "Singer", status: "playing", positionSec: 0, durationSec: 0 };
  const timers = config({ pomoRunning: true, pomoDeadlineMs: NOW + 90_000 });
  assert.equal(islandActivities(timers, snap({ media }))[0].id, "media");
  const flashed = islandActivities(timers, snap({ media }), { volume: 0.42, muted: false });
  assert.equal(flashed[0].id, "volume");
  assert.equal(flashed[0].title, "42%");
});

test("pomodoro shows the remaining time ceil-rounded with its round", () => {
  const [activity] = islandActivities(
    config({ pomoRunning: true, pomoDeadlineMs: NOW + 90_500, pomoRound: 2 }),
    snap(),
  );
  assert.equal(activity.id, "pomodoro");
  assert.equal(activity.title, "01:31");
  assert.equal(activity.detail, "Focus 2/4");
});

test("stopwatch floors elapsed time instead of starting at one second", () => {
  const justStarted = islandActivities(config({ stopwatchStartedMs: NOW - 400 }), snap());
  assert.equal(justStarted[0].title, "00:00");
  const running = islandActivities(config({ stopwatchStartedMs: NOW - 61_500 }), snap());
  assert.equal(running[0].title, "01:01");
});

test("paused timer and paused media still surface as activities", () => {
  const pausedTimer = islandActivities(config({ timerPausedMs: 125_000 }), snap());
  assert.deepEqual(pausedTimer.map((a) => a.id), ["timer"]);
  assert.equal(pausedTimer[0].title, "02:05");
  const pausedMedia = islandActivities(config(), snap({
    media: { title: "Song", artist: "", status: "paused", positionSec: 0, durationSec: 0 },
  }));
  assert.equal(pausedMedia[0].id, "media");
  assert.equal(pausedMedia[0].priority, 5);
});

test("charging and low battery surface, muted mic surfaces above them", () => {
  const charging = islandActivities(config(), snap({ batteryPct: 82, batteryCharging: true, onAc: false }));
  assert.equal(charging[0].detail, "Charging");
  const low = islandActivities(config(), snap({ batteryPct: 12, batteryCharging: false, onAc: false }));
  assert.equal(low[0].detail, "Battery low");
  const mic = islandActivities(config(), snap({ micAvailable: true, micMuted: true, batteryPct: 82, batteryCharging: true }));
  assert.equal(mic[0].id, "mic");
});

test("the next event within an hour surfaces with its countdown", () => {
  const soon = { id: "e1", title: "Design review", startMs: NOW + 30 * 60000, endMs: NOW + 60 * 60000, source: "calendar", allDay: false };
  const later = { id: "e2", title: "Dentist", startMs: NOW + 3 * 3600000, endMs: NOW + 4 * 3600000, source: "calendar", allDay: false };
  const activities = islandActivities(config({ events: [later, soon] }), snap());
  assert.equal(activities.length, 1);
  assert.equal(activities[0].title, "Design review");
  assert.equal(activities[0].detail, "In 30m");
});

test("critically damped spring settles monotonically without overshoot", () => {
  let channel = { value: 150, velocity: 0 };
  const target = 360;
  let previous = channel.value;
  for (let frame = 0; frame < 240; frame += 1) {
    channel = springStep(channel, target, 1 / 60);
    assert.ok(channel.value >= previous - 1e-9, `must not reverse: ${channel.value} < ${previous}`);
    assert.ok(channel.value <= target + 1e-9, `must not overshoot target: ${channel.value}`);
    previous = channel.value;
    if (springChannelSettled(channel, target)) break;
  }
  assert.ok(springChannelSettled(channel, target), "settles within 4 simulated seconds");
  // Downward morph is overshoot-free too.
  let down = { value: 360, velocity: 0 };
  for (let frame = 0; frame < 240; frame += 1) {
    down = springStep(down, 150, 1 / 60);
    assert.ok(down.value >= 150 - 1e-9, `must not overshoot below target: ${down.value}`);
    if (springChannelSettled(down, 150)) break;
  }
  assert.ok(springChannelSettled(down, 150));
});

test("spring step clamps dt to 50ms and preserves a carried velocity on retarget", () => {
  const start = { value: 150, velocity: 0 };
  const clamped = springStep(start, 360, 5); // 5s stall must behave as 50ms
  const halfStep = springStep(start, 360, 0.05);
  assert.equal(clamped.value, halfStep.value);
  assert.equal(clamped.velocity, halfStep.velocity);
  const moving = { value: 300, velocity: 400 };
  const retargeted = springStep(moving, 150, 1 / 60);
  assert.ok(retargeted.value > moving.value, "incoming velocity keeps carrying the pill");
  const channels = stepSpringChannels([moving, { value: 38, velocity: 0 }], [150, 38], 1 / 60);
  assert.equal(channels.length, 2);
  assert.equal(channels[1].value, 38);
});

test("collapsed pill width is content-driven and clamped to 150..260 at 38px high", () => {
  assert.equal(COLLAPSED_HEIGHT, 38);
  assert.ok(collapsedPillWidth("", "none") >= COLLAPSED_MIN_WIDTH);
  assert.ok(collapsedPillWidth("A very long track title that keeps going and going", "eq") <= COLLAPSED_MAX_WIDTH);
  assert.ok(collapsedPillWidth("x".repeat(100), "badge") <= COLLAPSED_MAX_WIDTH);
  const longer = collapsedPillWidth("Longer title here", "detail", "Some artist");
  const shorter = collapsedPillWidth("Short", "none");
  assert.ok(longer > shorter);
  assert.ok(
    collapsedPillWidth("A longer song title", "eq") <
    collapsedPillWidth("A longer song title", "detail", "An artist name"),
  );
});

test("expanded pill height grows by content block and never exceeds 210px", () => {
  const bare = expandedPillHeight({ rows: 1, mediaControls: false, volumeControls: false, timerControls: false });
  const full = expandedPillHeight({ rows: 5, mediaControls: true, volumeControls: true, timerControls: true });
  assert.ok(full > bare);
  assert.ok(full <= EXPANDED_MAX_HEIGHT);
  assert.equal(expandedPillHeight({ rows: 99, mediaControls: true, volumeControls: true, timerControls: true }), EXPANDED_MAX_HEIGHT);
  assert.ok(expandedPillHeight({ rows: 0, mediaControls: false, volumeControls: false, timerControls: false }) >= bare - 34);
});

test("time-like titles are recognised for tabular figures", () => {
  assert.ok(isTimeLikeTitle("01:31"));
  assert.ok(isTimeLikeTitle("123:04"));
  assert.ok(!isTimeLikeTitle("42%"));
  assert.ok(!isTimeLikeTitle("Now playing"));
});
