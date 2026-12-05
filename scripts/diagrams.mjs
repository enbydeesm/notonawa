// Renders every Mermaid diagram in the repo's Markdown files (architecture.md,
// threat-model.md and any other with a ```mermaid block) with mermaid-cli, in
// headless Chrome, and fails if one doesn't render. Run by `npm run check`.
//
//   npm run diagrams             check they render (nothing is kept)
//   npm run diagrams -- --out D  keep the rendered Markdown and SVGs in D
//
// Uses the Chrome in CHROME_PATH, as the walkthrough does, or else Google
// Chrome where it's usually installed (puppeteer's own isn't downloaded).

import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";

const ROOT = new URL("..", import.meta.url).pathname;
const CHROMES = ["/usr/bin/google-chrome", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"];

const chrome = process.env.CHROME_PATH || CHROMES.find((path) => existsSync(path));
if (!chrome) {
  console.error("diagrams: no Chrome found; set CHROME_PATH to Google Chrome.");
  process.exit(1);
}

const outAt = process.argv.indexOf("--out");
const work = mkdtempSync(`${tmpdir()}/notonawa-diagrams-`);
const out = outAt === -1 ? work : process.argv[outAt + 1];
const config = `${work}/puppeteer.json`;
writeFileSync(config, JSON.stringify({ executablePath: chrome, args: ["--no-sandbox"] }));

const docs = readdirSync(ROOT).filter((name) => name.endsWith(".md") && readFileSync(`${ROOT}${name}`, "utf8").includes("```mermaid"));
let failed = 0;
for (const doc of docs) {
  const { status, stderr } = spawnSync("npx", ["mmdc", "-q", "-p", config, "-i", `${ROOT}${doc}`, "-o", `${out}/${doc}`],
    { encoding: "utf8" });
  if (status === 0) {
    console.log(`diagrams: ${doc} renders`);
  } else {
    failed++;
    console.error(`diagrams: ${doc} doesn't render:\n${stderr.trim()}`);
  }
}
rmSync(work, { recursive: true, force: true });
if (!docs.length) console.warn("diagrams: no Markdown file has a Mermaid diagram");
process.exit(failed ? 1 : 0);
