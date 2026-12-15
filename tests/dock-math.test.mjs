import assert from "node:assert/strict";
import test from "node:test";
import { computeMagnification, falloff, springSettled, springStep } from "../src/dockMath.ts";

const slots = (count, pitch = 45, width = 40) =>
  Array.from({ length: count }, (_, i) => ({ center: 100 + i * pitch, width }));

test("falloff is 1 at centre, 0 at range edge, monotonic between", () => {
  assert.equal(falloff(0), 1);
  assert.equal(falloff(1), 0);
  assert.equal(falloff(2), 0);
  assert.ok(falloff(0.25) > falloff(0.5) && falloff(0.5) > falloff(0.75));
});

test("magnification peaks at the hovered icon and decays with distance", () => {
  const s = slots(7);
  const cursor = s[3].center;
  const { scales } = computeMagnification(s, cursor, { range: 120, maxScale: 1.42, amount: 1 });
  assert.ok(scales[3] > scales[2] && scales[2] > scales[1] && scales[1] > scales[0]);
  assert.ok(scales[3] > scales[4] && scales[4] > scales[5]);
  assert.equal(scales[0], scales[6]); // symmetric dock, symmetric cursor
  assert.ok(scales[3] <= 1.42);
});

test("magnified icons never overlap and resting gaps are preserved", () => {
  const s = slots(9);
  for (const cursor of [s[0].center, s[4].center - 12, s[8].center, 40, 500]) {
    const { scales, shifts } = computeMagnification(s, cursor, { range: 117, maxScale: 1.42, amount: 1 });
    const visual = s.map((slot, i) => ({
      left: slot.center + shifts[i] - (slot.width * scales[i]) / 2,
      right: slot.center + shifts[i] + (slot.width * scales[i]) / 2,
    }));
    for (let i = 1; i < visual.length; i++) {
      const gap = visual[i].left - visual[i - 1].right;
      assert.ok(gap >= -1e-9, `overlap at cursor ${cursor} icon ${i}: gap ${gap}`);
      assert.ok(Math.abs(gap - 5) < 1e-9, `gap changed at cursor ${cursor} icon ${i}: ${gap}`);
    }
  }
});

test("mid-dock growth expands both edges equally (dock stays centred)", () => {
  const s = slots(7);
  const { shifts } = computeMagnification(s, s[3].center, { range: 120, maxScale: 1.42, amount: 1 });
  assert.ok(Math.abs(shifts[0] + shifts[6]) < 1e-9, `edge shifts ${shifts[0]} / ${shifts[6]}`);
});

test("no cursor / zero amount / degenerate inputs are the identity", () => {
  const s = slots(3);
  for (const [cursor, opts] of [
    [null, { range: 100, maxScale: 1.4, amount: 1 }],
    [s[1].center, { range: 100, maxScale: 1.4, amount: 0 }],
    [s[1].center, { range: 0, maxScale: 1.4, amount: 1 }],
    [s[1].center, { range: 100, maxScale: 1, amount: 1 }],
  ]) {
    const { scales, shifts } = computeMagnification(s, cursor, opts);
    assert.deepEqual(scales, [1, 1, 1]);
    assert.deepEqual(shifts, [0, 0, 0]);
  }
  assert.deepEqual(computeMagnification([], 10, { range: 100, maxScale: 1.4, amount: 1 }), { scales: [], shifts: [] });
});

test("amount scales growth linearly", () => {
  const s = slots(5);
  const full = computeMagnification(s, s[2].center, { range: 120, maxScale: 1.42, amount: 1 });
  const half = computeMagnification(s, s[2].center, { range: 120, maxScale: 1.42, amount: 0.5 });
  assert.ok(Math.abs(half.scales[2] - 1 - (full.scales[2] - 1) / 2) < 1e-12);
});

test("critically damped spring: no overshoot, settles, frame-rate independent", () => {
  const target = 1;
  let state = { x: 0, v: 0 };
  for (let i = 0; i < 600; i++) {
    state = springStep(state, target, 22, 1 / 60);
    assert.ok(state.x <= target + 1e-12, `overshoot at step ${i}: ${state.x}`);
  }
  assert.ok(springSettled(state, target));

  // Two half-steps ≈ one full step (exact solution composes).
  const a = springStep({ x: 0.2, v: 0.4 }, 1, 18, 1 / 30);
  const b1 = springStep({ x: 0.2, v: 0.4 }, 1, 18, 1 / 60);
  const b = springStep(b1, 1, 18, 1 / 60);
  assert.ok(Math.abs(a.x - b.x) < 1e-9 && Math.abs(a.v - b.v) < 1e-9);

  // dt is clamped: a huge dt cannot explode the state.
  const clamped = springStep({ x: 0, v: 0 }, 1, 22, 5);
  assert.ok(Number.isFinite(clamped.x) && clamped.x <= 1);
});
