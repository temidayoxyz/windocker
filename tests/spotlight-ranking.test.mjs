import assert from "node:assert/strict";
import { test } from "node:test";
import { findSpotlightApps, rankSpotlightText } from "../src/components/spotlightRanking.ts";

function entry(name, exe = "C:\\Program Files\\example.exe") {
  return { id: name, name, exe, icon: null, launch: exe };
}

test("Spotlight favors exact names, then prefixes, over broad matches", () => {
  const apps = [entry("GitHub Desktop"), entry("Desktop Toolkit"), entry("Desktop")];
  assert.deepEqual(findSpotlightApps(apps, "desktop").map((app) => app.name), [
    "Desktop", "Desktop Toolkit", "GitHub Desktop",
  ]);
});

test("Spotlight accepts word prefixes and folds diacritics", () => {
  assert.equal(rankSpotlightText("Éditeur de code", "editeur"), 1);
  assert.equal(rankSpotlightText("Visual Studio Code", "vis cod"), 2);
  assert.equal(rankSpotlightText("Visual Studio", "terminal"), Infinity);
});

test("Spotlight can find executable basenames without matching unrelated paths", () => {
  const apps = [entry("Resource Monitor", "C:\\Windows\\System32\\resmon.exe")];
  assert.equal(findSpotlightApps(apps, "resmon")[0]?.name, "Resource Monitor");
  assert.deepEqual(findSpotlightApps(apps, "system32"), []);
  assert.deepEqual(findSpotlightApps(apps, "   "), []);
});
