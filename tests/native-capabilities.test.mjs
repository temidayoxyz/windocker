import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const app = JSON.parse(readFileSync(new URL("../src-tauri/tauri.conf.json", import.meta.url), "utf8"));
const readRole = (name) => JSON.parse(readFileSync(new URL(`../src-tauri/capabilities/${name}.json`, import.meta.url), "utf8"));
const dock = readRole("default");
const control = readRole("control");
const spotlight = readRole("spotlight");
const roles = [dock, control, spotlight];
const native = readFileSync(new URL("../src-tauri/src/lib.rs", import.meta.url), "utf8");

test("each window role can listen to state without renderer-side event emission", () => {
  assert.deepEqual(dock.windows, ["main", "dock-*"]);
  assert.deepEqual(control.windows, ["control"]);
  assert.deepEqual(spotlight.windows, ["spotlight"]);
  for (const role of roles) {
    assert.ok(role.permissions.includes("core:event:allow-listen"));
    assert.ok(role.permissions.includes("core:event:allow-unlisten"));
    assert.ok(!role.permissions.includes("core:event:allow-emit"));
  }
});

test("every registered custom command belongs to an explicit window role", () => {
  const [, registered] = native.match(/invoke_handler\(tauri::generate_handler!\[([\s\S]*?)\]\)/);
  const expected = registered.split(",").map((value) => value.trim()).filter(Boolean)
    .map((name) => "allow-" + name.split("::").at(-1).replaceAll("_", "-")).sort();
  const granted = [...new Set(roles.flatMap((role) => role.permissions.filter((id) => !id.includes(":"))))].sort();
  assert.deepEqual(granted, expected);
});

test("settings owns runtime visibility and Spotlight cannot access settings or the filesystem directly", () => {
  for (const id of ["allow-patch-config", "allow-set-dock-paused", "allow-quit", "allow-list-folder", "allow-open-file"]) {
    assert.ok(!spotlight.permissions.includes(id));
  }
  assert.ok(control.permissions.includes("allow-set-dock-paused"));
  assert.ok(!dock.permissions.includes("allow-set-dock-paused"));
  assert.ok(!control.permissions.includes("allow-fit-window"));
});

test("packaged assets prohibit arbitrary scripts and nested frames", () => {
  assert.match(app.app.security.csp, /script-src 'self'(?:;|$)/);
  assert.match(app.app.security.csp, /frame-src 'none'/);
  assert.doesNotMatch(app.app.security.csp, /unsafe-eval/);
});
