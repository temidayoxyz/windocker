import assert from "node:assert/strict";
import { test } from "node:test";
import { calculate } from "../src/calculator.ts";

test("calculator preserves arithmetic precedence without JavaScript evaluation", () => {
  assert.equal(calculate("24 * 60"), 1440);
  assert.equal(calculate("2*(3 + .5)"), 7);
  assert.equal(calculate("-2**2 + 2**3**2"), 508);
  assert.equal(calculate("1 + -2"), -1);
});

test("calculator rejects malformed and non-finite expressions", () => {
  for (const input of ["", "1 / 0", "(2+3", "2 + 3 4", "Number(3)", "1.2.3 + 1", "1+"]) {
    assert.equal(calculate(input), null, input);
  }
});
