import assert from "node:assert/strict";
import test from "node:test";
import { weatherCondition } from "../src/weatherCodes.ts";

test("WMO fog, drizzle, snow showers, and hail have the right label and glyph", () => {
  assert.deepEqual(weatherCondition(45), { label: "Fog", kind: "fog" });
  assert.deepEqual(weatherCondition(51), { label: "Drizzle", kind: "rain" });
  assert.deepEqual(weatherCondition(85), { label: "Snow showers", kind: "snow" });
  assert.deepEqual(weatherCondition(96), { label: "Thunderstorm with hail", kind: "storm" });
});

test("an unknown weather code is shown as unavailable", () => {
  assert.equal(weatherCondition(-1).label, "Weather unavailable");
});
