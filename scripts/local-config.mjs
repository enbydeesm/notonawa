// The app's wrangler.jsonc made into a config that runs entirely on this
// computer: wrangler's own local D1, R2, rate limits and email, never
// Cloudflare's. Used by `npm run dev:local` (scripts/dev-local.mjs) and the
// UI walkthrough (scripts/ui/harness.mjs). Pure, so it's unit tested.

/**
 * A path inside the project, made absolute (no node:path: the type check has
 * no Node types).
 * @param {string} projectDir absolute
 * @param {string} relative e.g. "src/index.js" or "./public"
 */
function inProject(projectDir, relative) {
  return `${projectDir.replace(/\/+$/, "")}/${relative.replace(/^\.\//, "")}`;
}

/**
 * Reads wrangler.jsonc. Only whole-line comments are stripped (the file has
 * URLs with // in them).
 * @param {string} text
 * @returns {any}
 */
export function readWranglerConfig(text) {
  return JSON.parse(text.replace(/^\s*\/\/.*$/gm, ""));
}

/**
 * A copy of the top-level config (production's bindings, so a binding added
 * later comes along) for wrangler dev on localhost. Paths are made absolute,
 * as the copy is written elsewhere; no binding is remote; no routes, so it
 * can never claim a domain. wrangler dev rewrites each request's Origin to
 * dev.host (see wrangler.jsonc), so that's this port's address.
 * @param {any} config from readWranglerConfig
 * @param {{ projectDir: string, port: number }} options
 * @returns {any}
 */
export function localConfig(config, { projectDir, port }) {
  const local = structuredClone(config);
  delete local.env;
  local.main = inProject(projectDir, config.main);
  local.assets.directory = inProject(projectDir, config.assets.directory);
  for (const db of local.d1_databases ?? []) {
    db.migrations_dir = inProject(projectDir, db.migrations_dir ?? "migrations");
  }
  for (const binding of [...(local.d1_databases ?? []), ...(local.r2_buckets ?? [])]) delete binding.remote;
  local.routes = [];
  local.workers_dev = false;
  local.dev = { ...local.dev, host: `localhost:${port}`, port };
  return local;
}

/**
 * The vars that differ locally, laid over production's in the generated
 * config. Passkeys are made for localhost; no daily backup sealed with
 * production's key; no push notifications offered (there's no private key
 * here to send them with).
 * @param {number} port
 * @returns {Record<string, string>}
 */
export function localVars(port) {
  return {
    RP_ID: "localhost",
    ORIGIN: `http://localhost:${port}`,
    BACKUP_PUBLIC_KEY: "",
    VAPID_PUBLIC_KEY: "",
  };
}
