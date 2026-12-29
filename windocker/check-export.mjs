import { existsSync, readFileSync, readdirSync } from "node:fs";
import assert from "node:assert/strict";
const read = (p) => readFileSync(p, "utf8");
const root = read("out/index.html");
const sections = root.split('<main id="main">')[1].split("</main>")[0];
assert.equal((sections.match(/<section\b/g) || []).length, 8);
for (const id of ["notch", "companions", "dock", "genie", "beyond", "customize", "faq"])
  assert.ok(sections.includes('id="' + id + '"'), id);
assert.ok(
  root.includes(
    'href="https://github.com/temidayoxyz/windocker/releases/latest/download/Windocker-Setup.exe"',
  ),
);
for (const file of readdirSync("out", { recursive: true }).filter((f) => f.endsWith(".html"))) {
  const html = read("out/" + file);
  for (const [, url] of html.matchAll(/(?:href|src)="(\/[^"]*)"/g)) {
    assert.ok(url.startsWith("/windocker/"), file + " " + url);
    const target = "out/" + url.slice("/windocker/".length).split(/[?#]/)[0];
    assert.ok(existsSync(target), file + " " + target);
  }
  assert.ok(!html.includes("localhost:4321"));
}
console.log("Eight sections, installer URL, local links and assets verified");
