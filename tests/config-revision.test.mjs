import assert from "node:assert/strict";
import test from "node:test";
import { acceptsConfigRevision } from "../src/configRevision.ts";

test("a delayed command response cannot replace a newer event", () => {
  assert.equal(acceptsConfigRevision(12, 11), false);
  assert.equal(acceptsConfigRevision(12, 12), true);
  assert.equal(acceptsConfigRevision(12, 13), true);
});

test("the first configuration can initialize an empty webview", () => {
  assert.equal(acceptsConfigRevision(undefined, 0), true);
});
