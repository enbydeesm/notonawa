// Copies the browser libraries the pages use from node_modules into
// public/js/vendor/ (there's no build step), with their type definitions
// beside them for the type checker: mediabunny, which reads and re-encodes
// videos (video-prep.js), three.js, which draws the poser's figure
// (pose-scene.js), uqr, which works out a share link's QR code (qr.js;
// only its encode(), which is pure arithmetic: we draw the squares
// ourselves), and hpke with @panva/hpke-noble, the post-quantum (X-Wing)
// public-key encryption for contacts. Their versions are pinned in
// package.json.
//
// three.js is too big to copy whole (about 2 MB, fetched every time the
// poser opens, as nothing is cached): only the parts named in
// scripts/vendor/three-entry.mjs are bundled, minified, by esbuild (which
// comes with wrangler). Its types are ours, in scripts/vendor/three.d.ts,
// covering just those parts. hpke is bundled the same way, from
// hpke-entry.mjs (with the @noble libraries it uses), typed by hpke.d.ts.
//
// @mediabunny/aac-encoder, FFmpeg's AAC encoder as WebAssembly, encodes a
// video's sound where the browser can't (Chrome on Linux; video-prep.js
// loads it only then). The package's bundle is split in two files: the
// page's side, aac-encoder.js, using our mediabunny.js (so it registers
// with the copy the app uses) and starting its Worker with
// scripts/vendor/aac-worker-start.mjs, and that Worker,
// aac-encoder-worker.js, the only script public/_headers lets compile
// WebAssembly. The package's bundle starts it from a blob: URL, which the
// CSP refuses. Typed by aac-encoder.d.ts.
//
//   node scripts/vendor.mjs           copy them again (after updating a package)
//   node scripts/vendor.mjs --check   fail if a copy differs (npm run check)

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { buildSync } from "esbuild";

/**
 * Each file in public/js/vendor/: copied from node_modules (from), maybe
 * edited, or made by make().
 * @type {{ to: string, from?: string, edit?: (text: string) => string, make?: () => string }[]}
 */
const FILES = [
  { from: "mediabunny/dist/bundles/mediabunny.min.mjs", to: "mediabunny.js" },
  // Its references to the WebCodecs type packages are left out: the
  // browser types we check against already have WebCodecs.
  {
    from: "mediabunny/dist/mediabunny.d.ts", to: "mediabunny.d.ts",
    edit: (text) => text.replace(/^\/\/\/ <reference types="[^"]+" \/>\n/gm, ""),
  },
  { to: "three.js", make: () => bundle("three-entry.mjs") },
  { to: "three.d.ts", make: () => readFileSync(new URL("./vendor/three.d.ts", import.meta.url), "utf8") },
  { from: "uqr/dist/index.mjs", to: "uqr.js" },
  { from: "uqr/dist/index.d.mts", to: "uqr.d.ts" },
  // hpke's and the @noble libraries' own files carry no licence notice
  // (noble-curves and noble-post-quantum do), so the bundle starts with one.
  { to: "hpke.js", make: () => bundle("hpke-entry.mjs", hpkeNotice()) },
  { to: "hpke.d.ts", make: () => readFileSync(new URL("./vendor/hpke.d.ts", import.meta.url), "utf8") },
  { to: "aac-encoder.js", make: aacPage },
  { to: "aac-encoder-worker.js", make: aacWorker },
  { to: "aac-encoder.d.ts", make: () => readFileSync(new URL("./vendor/aac-encoder.d.ts", import.meta.url), "utf8") },
];

/**
 * The names an entry file in scripts/vendor/ exports, and everything they
 * use, as one minified module, after any banner.
 * @param {string} entry
 * @param {string} [banner]
 */
function bundle(entry, banner) {
  const result = buildSync({
    // fileURLToPath, not .pathname, which keeps spaces as %20.
    entryPoints: [fileURLToPath(new URL(`./vendor/${entry}`, import.meta.url))],
    bundle: true, minify: true, format: "esm", target: "es2022", write: false, legalComments: "inline",
    nodePaths: [fileURLToPath(new URL("../node_modules", import.meta.url))],
    ...(banner ? { banner: { js: banner } } : {}),
  });
  return result.outputFiles[0].text;
}

const AAC_BUNDLE = fileURLToPath(new URL("../node_modules/@mediabunny/aac-encoder/dist/bundles/mediabunny-aac-encoder.mjs", import.meta.url));
// Where the package's bundle starts its Worker: the Worker's whole code as a
// template literal, given to a function that makes a blob: URL of it.
const AAC_WORKER = /function Worker2\(\) \{\n\s*return inlineWorker\(`([\s\S]*?)`, cache\);\n\}/;

/**
 * The package's bundle split in two (its sources import files it doesn't
 * publish, so they can't be built here): the Worker's code, taken out of the
 * literal it's kept in, and the page's side, with that literal's function
 * starting our file instead (aac-worker-start.mjs) and mediabunny left as an
 * import of our own mediabunny.js, so the encoder registers with the copy the
 * app uses.
 */
function splitAac() {
  const text = readFileSync(AAC_BUNDLE, "utf8");
  const found = AAC_WORKER.exec(text);
  if (!found) throw new Error("@mediabunny/aac-encoder's bundle has changed: its Worker wasn't found.");
  // The literal's escapes undone exactly as the browser would: it's a plain
  // template literal (no ${}), so this only reads it, at build time.
  if (/(^|[^\\])\$\{/.test(found[1])) throw new Error("@mediabunny/aac-encoder's Worker literal has substitutions.");
  const worker = /** @type {string} */ (new Function(`return \`${found[1]}\`;`)());
  if (!text.includes('from "mediabunny";')) throw new Error("@mediabunny/aac-encoder's bundle has changed: no mediabunny import.");
  const page = text.replace(found[0], "function Worker2() {\n  return createWorker();\n}")
    .replaceAll('from "mediabunny";', 'from "./mediabunny.js";')
    .replace(/^/, `import createWorker from ${JSON.stringify(fileURLToPath(new URL("./vendor/aac-worker-start.mjs", import.meta.url)))};\n`);
  return { worker, page };
}

const aac = splitAac();

/** The encoder's page side, minified, its mediabunny import pointed at ours. */
function aacPage() {
  const result = buildSync({
    stdin: { contents: aac.page, loader: "js", resolveDir: fileURLToPath(new URL(".", import.meta.url)) },
    bundle: true, minify: true, format: "esm", target: "es2022", write: false, legalComments: "inline",
    external: ["./mediabunny.js"], logLevel: "error",
    banner: { js: aacNotice() },
  });
  return result.outputFiles[0].text;
}

/** The encoder's Worker, a classic script, already minified by the package. */
function aacWorker() {
  return `${aacNotice()}\n${aac.worker}`;
}

/** The encoder's MPL-2.0 notice, and FFmpeg's LGPL one (its WebAssembly). */
function aacNotice() {
  const { version } = JSON.parse(readFileSync(new URL("../node_modules/@mediabunny/aac-encoder/package.json", import.meta.url), "utf8"));
  return `/*! @mediabunny/aac-encoder ${version} - MPL-2.0 (c) Vanilagy and contributors, https://mozilla.org/MPL/2.0/ - `
    + "source: https://github.com/Vanilagy/mediabunny/tree/main/packages/aac-encoder */\n"
    + "/*! Includes FFmpeg's AAC encoder (https://ffmpeg.org/), LGPL-2.1-or-later, built as WebAssembly by the package above */";
}

/** The MIT notices of hpke and the @noble libraries, with their versions. */
function hpkeNotice() {
  /** @param {string} name */
  const version = (name) => JSON.parse(readFileSync(new URL(`../node_modules/${name}/package.json`, import.meta.url), "utf8")).version;
  const noble = ["hashes", "ciphers", "curves", "post-quantum"].map((p) => `@noble/${p} ${version(`@noble/${p}`)}`);
  return `/*! hpke ${version("hpke")} and @panva/hpke-noble ${version("@panva/hpke-noble")} - MIT License (c) 2025 Filip Skokan */\n`
    + `/*! ${noble.join(", ")} - MIT License (c) Paul Miller (paulmillr.com) */`;
}

/** @param {URL} file */
const read = (file) => {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return null;
  }
};

const check = process.argv.includes("--check");
let stale = 0;
for (const { from, to, edit = (text) => text, make } of FILES) {
  const target = new URL(`../public/js/vendor/${to}`, import.meta.url);
  const text = make ? make() : edit(readFileSync(new URL(`../node_modules/${from}`, import.meta.url), "utf8"));
  if (!check) writeFileSync(target, text);
  else if (read(target) !== text) {
    console.error(`public/js/vendor/${to} differs from what node_modules makes. Run: node scripts/vendor.mjs`);
    stale++;
  }
}
if (stale) process.exit(1);
