// `npm run dev:local [-- --port N]`: the app on localhost using only
// wrangler's local D1, R2, rate limits and email, nothing on Cloudflare
// (`npm run dev` uses the dev environment's remote database and bucket).
// Its data stays in .wrangler/state between runs, the same folder the
// scripts' local default uses, so `node scripts/invite.mjs` makes a code for
// it. Delete .wrangler/state to start again.

import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { localConfig, localVars, readWranglerConfig } from "./local-config.mjs";

const projectDir = path.resolve(import.meta.dirname, "..");
const stateDir = path.join(projectDir, ".wrangler", "state");
const configPath = path.join(projectDir, ".wrangler", "local", "wrangler.json");

const args = process.argv.slice(2);
const portAt = args.indexOf("--port");
const port = portAt === -1 ? 8787 : Number(args[portAt + 1]);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error("--port should be a port number.");
  process.exit(1);
}

/**
 * Runs wrangler and returns its output, stopping with it on a failure.
 * @param {string[]} wranglerArgs
 * @returns {string}
 */
function wrangler(wranglerArgs) {
  const run = spawnSync("npx", ["wrangler", ...wranglerArgs], { encoding: "utf8", cwd: projectDir });
  if (run.status !== 0) {
    console.error(run.stdout, run.stderr);
    process.exit(1);
  }
  return run.stdout;
}

const d1Flags = ["DB", "--local", "--persist-to", stateDir];

/**
 * How many migrations the local database has applied: the rows wrangler
 * keeps in d1_migrations (none if it hasn't made that table yet).
 * @returns {number}
 */
function appliedMigrations() {
  const run = spawnSync("npx", ["wrangler", "d1", "execute", ...d1Flags, "--json", "--command",
    "SELECT count(*) AS n FROM d1_migrations"], { encoding: "utf8", cwd: projectDir });
  return run.status === 0 ? JSON.parse(run.stdout)[0].results[0].n : 0;
}

// A migration could lose data, so copy the database first when there's one
// to lose (CLAUDE.md). Backups hold journal data; backups/ is git-ignored.
// Counted from the database, not read from wrangler's messages, which can
// change wording.
const hadDatabase = existsSync(path.join(stateDir, "v3", "d1"));
const migrations = readdirSync(path.join(projectDir, "migrations")).filter((f) => f.endsWith(".sql")).length;
const pending = !hadDatabase || appliedMigrations() < migrations;
if (pending && hadDatabase) {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backup = path.join(projectDir, "backups", `local-state-${stamp}`);
  cpSync(stateDir, backup, { recursive: true });
  console.log(`Copied the local database to ${path.relative(projectDir, backup)} before migrating.`);
}
if (pending) {
  wrangler(["d1", "migrations", "apply", ...d1Flags]);
  console.log("Applied new migrations to the local database.");
}

const config = localConfig(readWranglerConfig(readFileSync(path.join(projectDir, "wrangler.jsonc"), "utf8")), { projectDir, port });
config.vars = { ...config.vars, ...localVars(port) };
mkdirSync(path.dirname(configPath), { recursive: true });
writeFileSync(configPath, JSON.stringify(config, null, 2));

console.log(`Sign-up is invite-only: make a code with \`node scripts/invite.mjs\`.`);
const dev = spawn("npx", ["wrangler", "dev", "--config", configPath, "--persist-to", stateDir, "--port", String(port)], {
  stdio: "inherit",
  cwd: projectDir,
});
dev.on("exit", (code) => process.exit(code ?? 0));
// Ctrl-C reaches wrangler too (same process group); wait for it to stop.
process.on("SIGINT", () => {});
