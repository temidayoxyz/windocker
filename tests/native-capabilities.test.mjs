import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const app = JSON.parse(readFileSync(new URL("../src-tauri/tauri.conf.json", import.meta.url), "utf8"));
const cap = JSON.parse(readFileSync(new URL("../src-tauri/capabilities/default.json", import.meta.url), "utf8"));
const native = readFileSync(new URL("../src-tauri/src/lib.rs", import.meta.url), "utf8");

test("both dock roles can listen to state without renderer-side event emission", () => {
  assert.deepEqual(cap.windows, ["main", "dock-*"]);
  assert.ok(cap.permissions.includes("core:event:allow-listen"));
  assert.ok(cap.permissions.includes("core:event:allow-unlisten"));
  assert.ok(!cap.permissions.includes("core:event:allow-emit"));
});

test("every publicly registered command has an explicit dock capability", () => {
  const [, registered] = native.match(/invoke_handler\(tauri::generate_handler!\[([\s\S]*?)\]\)/);
  const expected = registered.split(",").map((value) => value.trim()).filter(Boolean)
    .map((name) => "allow-" + name.replaceAll("_", "-")).sort();
  const granted = cap.permissions.filter((id) => !id.includes(":")).sort();
  assert.deepEqual(granted, expected);
});

test("packaged assets prohibit arbitrary scripts and nested frames", () => {
  assert.match(app.app.security.csp, /script-src 'self'(?:;|$)/);
  assert.match(app.app.security.csp, /frame-src 'none'/);
  assert.doesNotMatch(app.app.security.csp, /unsafe-eval/);
});
