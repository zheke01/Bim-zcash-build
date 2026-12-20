/**
 * Produce the two things the deploy consumes:
 *
 *   dist/worker/index.js  — the bundled Worker (entry + room + logic)
 *   dist/client/**        — the static files, served before the Worker runs
 *
 * The client is bundled into one file so that a single content hash covers
 * every module it imports. The hash is stamped into index.html (as `?v=` on the
 * script URL and a `<meta name="build">` tag) and published in `version.json`
 * alongside a manifest of every other client asset, so a cached tab can notice
 * a release and reload exactly once.
 *
 * The deploy discovers the entry itself and rewrites `wrangler.jsonc` from
 * trusted metadata, so these PATHS are the contract — not this repo's config.
 * `cloudflare:workers` stays external: it is a runtime module, not a package.
 */

import { createHash } from "node:crypto";
import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const app = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = resolve(app, "dist");

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });

const result = await Bun.build({
  entrypoints: [resolve(app, "src/worker.ts")],
  outdir: resolve(dist, "worker"),
  naming: "index.js",
  target: "browser",
  format: "esm",
  // Keep the runtime module unresolved; bundling it would break the DO class.
  external: ["cloudflare:workers"],
  // Readable stack traces in Workers Logs are worth more than a few saved KB for
  // a game this size.
  minify: false,
  sourcemap: "none",
});

if (!result.success) {
  for (const log of result.logs) console.error(log);
  throw new Error("worker bundle failed");
}

await cp(resolve(app, "public"), resolve(dist, "client"), { recursive: true });

const clientDir = resolve(dist, "client");

// One bundle, one hash. The sources and the declaration file are build inputs,
// not served assets.
const clientBundle = await Bun.build({
  entrypoints: [resolve(app, "public/client.js")],
  outdir: clientDir,
  naming: "client.js",
  target: "browser",
  format: "esm",
  minify: false,
  sourcemap: "none",
});

if (!clientBundle.success) {
  for (const log of clientBundle.logs) console.error(log);
  throw new Error("client bundle failed");
}

await rm(resolve(clientDir, "room-code.js"), { force: true });
await rm(resolve(clientDir, "audio.js"), { force: true });
await rm(resolve(clientDir, "payment-ui.js"), { force: true });
await rm(resolve(clientDir, "i18n.js"), { force: true });
await rm(resolve(clientDir, "tree-export.js"), { force: true });
// Keep license notices accessible; the encoder modules live inside client.js.
for (const file of await readdir(resolve(clientDir, "vendor/qr"))) {
  if (file.endsWith(".js")) await rm(resolve(clientDir, "vendor/qr", file));
}
await rm(resolve(clientDir, "audio.d.ts"), { force: true });
await rm(resolve(clientDir, "room-code.d.ts"), { force: true });

const sha = (buf) => createHash("sha256").update(buf).digest("hex").slice(0, 12);

async function listFiles(dir, prefix = "") {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...(await listFiles(resolve(dir, entry.name), rel)));
    else out.push(rel);
  }
  return out;
}

// Manifest of every other ship-able asset (artwork lands here in a later PR).
const assets = {};
for (const rel of (await listFiles(clientDir)).sort()) {
  if (rel === "index.html" || rel === "version.json") continue;
  assets[rel] = sha(await readFile(resolve(clientDir, rel)));
}

const indexPath = resolve(clientDir, "index.html");
const html = await readFile(indexPath, "utf8");
// Include the unstamped HTML to avoid a self-referential hash. Any asset or
// HTML change advances the release version, not just changes to client.js.
const entry = sha(JSON.stringify({ html: sha(html), assets }));
if (!html.includes('src="/client.js"')) {
  throw new Error('index.html no longer has src="/client.js"; the version stamp cannot be applied');
}

const stamped = html
  .replace('src="/client.js"', `src="/client.js?v=${entry}"`)
  .replaceAll(/(src|href)="(\/art\/[^"]+\.webp)"/g, (_, attr, path) => `${attr}="${path}?v=${entry}"`)
  .replace("</head>", `<meta name="build" content="${entry}"></head>`);

await writeFile(indexPath, stamped);
await writeFile(resolve(clientDir, "version.json"), `${JSON.stringify({ v: entry, assets }, null, 2)}\n`);

console.log(`built dist/worker/index.js + dist/client/ (build ${entry})`);
