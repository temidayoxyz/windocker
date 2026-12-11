export function remain(deadline: number | null, paused: number | null, now: number) {
  if (paused != null) return paused;
  if (deadline == null) return 0;
  return Math.max(0, deadline - now);
}

export function fmt(ms: number, elapsed = false) {
  // Countdowns round up so they never show 00:00 early; elapsed times (the
  // stopwatch) round down so they do not start at 00:01.
  const s = Math.max(0, elapsed ? Math.floor(ms / 1000) : Math.ceil(ms / 1000));
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  if (h > 0) return `${h}:${String(m % 60).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  return `${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}
