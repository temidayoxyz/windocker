/**
 * Dock magnification + spring math (pure, unit-tested).
 *
 * Magnification approach (adapted from the closed-form technique used by
 * Muelle, MIT): an inverted-smoothstep falloff of cursor distance, sampled
 * across each icon's resting width, gives a per-icon scale. Icons are then
 * laid out left-to-right at their grown widths preserving resting gaps, and
 * the whole row is re-centred so growth at both dock edges stays equal.
 * Crucially every input is a RESTING layout position: the cursor is compared
 * against positions that magnification itself never changes, so the classic
 * "icon grows → cursor now over the neighbour → icon shrinks → …" feedback
 * loop cannot occur. Visual overlap is impossible by construction because
 * the layout pass preserves gaps exactly.
 */

export interface IconSlot {
  /** Resting (unmagnified) centre x in container coordinates. */
  center: number;
  /** Resting width in px. */
  width: number;
}

export interface MagnificationOptions {
  /** Cursor → icon-centre distance (px) at which influence reaches zero. */
  range: number;
  /** Scale of the icon centred exactly under the cursor at amount 1. */
  maxScale: number;
  /** 0..1 spring amount (hover envelope). Multiplies (maxScale-1). */
  amount: number;
}

/** Inverted smoothstep: 1 at d=0, 0 at d>=1, derivative 0 at both ends. */
export function falloff(d: number): number {
  const t = Math.min(1, Math.max(0, Math.abs(d)));
  return 1 - 3 * t * t + 2 * t * t * t;
}

const SAMPLES = 5;

export function computeMagnification(
  slots: IconSlot[],
  cursorX: number | null,
  opts: MagnificationOptions,
): { scales: number[]; shifts: number[] } {
  const n = slots.length;
  const scales = new Array<number>(n).fill(1);
  const shifts = new Array<number>(n).fill(0);
  if (n === 0 || cursorX == null || opts.amount <= 0 || opts.range <= 0 || opts.maxScale <= 1) {
    return { scales, shifts };
  }
  const grow = (opts.maxScale - 1) * opts.amount;
  for (let i = 0; i < n; i++) {
    const { center, width } = slots[i];
    let sum = 0;
    for (let s = 0; s < SAMPLES; s++) {
      const x = center - width / 2 + (width * s) / (SAMPLES - 1);
      sum += falloff((x - cursorX) / opts.range);
    }
    scales[i] = 1 + grow * (sum / SAMPLES);
  }
  // Sequential layout at grown widths, preserving resting gaps exactly.
  let cursorLeft = slots[0].center - slots[0].width / 2 - ((slots[0].width * scales[0]) / 2 - slots[0].width / 2);
  for (let i = 0; i < n; i++) {
    const grownW = slots[i].width * scales[i];
    const idealCenter = cursorLeft + grownW / 2;
    shifts[i] = idealCenter - slots[i].center;
    const restingRight = slots[i].center + slots[i].width / 2;
    const nextLeft = i + 1 < n ? slots[i + 1].center - slots[i + 1].width / 2 : restingRight;
    cursorLeft += grownW + (nextLeft - restingRight);
  }
  // Re-centre: split total growth evenly between both dock edges.
  const mid = (shifts[0] + shifts[n - 1]) / 2;
  for (let i = 0; i < n; i++) shifts[i] -= mid;
  return { scales, shifts };
}

/**
 * Exact critically-damped spring step (no overshoot, frame-rate independent).
 * ω is the natural frequency in rad/s (ω≈22 settles in ~250 ms).
 */
export interface SpringState {
  x: number;
  v: number;
}

export function springStep(state: SpringState, target: number, omega: number, dt: number): SpringState {
  const clamped = Math.min(0.05, Math.max(0, dt));
  const d0 = state.x - target;
  const c = state.v + omega * d0;
  const e = Math.exp(-omega * clamped);
  const inner = d0 + c * clamped;
  return {
    x: target + inner * e,
    v: e * (c - omega * inner),
  };
}

export function springSettled(state: SpringState, target: number, epsX = 0.0005, epsV = 0.005): boolean {
  return Math.abs(state.x - target) < epsX && Math.abs(state.v) < epsV;
}

/** Default hover-envelope tuning for the dock wave. */
export const MAGNIFICATION_DEFAULTS = {
  /** Scale under the cursor before the user's amount multiplier. */
  maxScale: 1.42,
  /** Influence radius in icon slots (× slot pitch). */
  rangeSlots: 2.6,
  /** Spring ω for the 0→1 hover envelope. */
  omega: 22,
} as const;
