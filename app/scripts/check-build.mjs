/** Build regression: HTML and asset-only edits must advance the release fingerprint. */
import assert from "node:assert/strict";
import { readFile, writeFile, rm } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const html = resolve("public/index.html");
const original = await readFile(html);
const fixture = resolve("public/__release-test.txt");
const version = async () => JSON.parse(await readFile("dist/client/version.json", "utf8")).v;
const rebuild = () => execFileSync(process.execPath, ["run", "scripts/build.mjs"], { stdio: "inherit" });
const baseline = await version();
try {
  rebuild();
  assert.equal(await version(), baseline, "identical inputs must have identical fingerprints");
  await writeFile(fixture, "asset-only change");
  rebuild();
  assert.notEqual(await version(), baseline, "a non-JS asset must advance the release");
  await rm(fixture);
  await writeFile(html, Buffer.concat([original, Buffer.from("\n<!-- HTML-only change -->\n")]));
  rebuild();
  assert.notEqual(await version(), baseline, "an HTML-only change must advance the release");
} finally {
  await rm(fixture, { force: true });
  await writeFile(html, original);
  rebuild();
}
assert.equal(await version(), baseline, "original build must be restored");
console.log("release fingerprint regression checks passed");

// No mainnet address literal in the shipped JS or HTML. Runtime guards also
// reject mainnet input; this scan is a defense against accidental fixtures.
for (const path of ["dist/client/client.js", "dist/client/index.html", "dist/worker/index.js"]) {
  const code = await readFile(path, "utf8");
  assert.doesNotMatch(code, /(?:\bu1[qpzry9x8gf2tvdw0s3jn54khce6mua7l]{50,}|\bzs1[qpzry9x8gf2tvdw0s3jn54khce6mua7l]{60,}|\bt[13][1-9A-HJ-NP-Za-km-z]{33}\b)/, path);
}
console.log("testnet-only release scan passed");
