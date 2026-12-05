import { describe, it, expect } from "vitest";
import { localConfig, localVars, readWranglerConfig } from "../../scripts/local-config.mjs";

// Shaped like wrangler.jsonc: production's bindings remote, and env.dev.
const real = readWranglerConfig(`{
  // The Worker
  "main": "src/index.js",
  "assets": { "directory": "./public", "binding": "ASSETS" },
  "vars": { "RP_ID": "notonawa.app", "ORIGIN": "https://notonawa.app" },
  "ratelimits": [{ "name": "AUTH_RATE_LIMIT", "namespace_id": "1001", "simple": { "limit": 20, "period": 60 } }],
  "triggers": { "crons": ["17 3 * * *"] },
  "r2_buckets": [{ "binding": "PHOTOS", "bucket_name": "notonawa-photos", "remote": true }],
  "send_email": [{ "name": "FEEDBACK_EMAIL", "destination_address": "contact@notonawa.app" }],
  "d1_databases": [{ "binding": "DB", "database_name": "notonawa", "database_id": "abc", "remote": true }],
  "routes": [{ "pattern": "notonawa.app", "custom_domain": true }],
  "workers_dev": false,
  "dev": { "host": "localhost:8787", "port": 8787 },
  "env": { "dev": { "name": "notonawa-dev" } }
}`);

describe("readWranglerConfig", () => {
  it("strips whole-line comments but keeps // inside strings", () => {
    const text = '{\n  // a comment\n  "url": "https://example.com"\n}';
    expect(readWranglerConfig(text)).toEqual({ url: "https://example.com" });
  });
});

describe("localConfig", () => {
  const local = localConfig(real, { projectDir: "/work/app/", port: 8790 });

  it("leaves no binding remote", () => {
    expect(JSON.stringify(local)).not.toContain('"remote"');
    expect(local.d1_databases.length).toBeGreaterThan(0);
    expect(local.r2_buckets.length).toBeGreaterThan(0);
  });

  it("keeps every top-level binding and drops the other environments", () => {
    for (const key of ["d1_databases", "r2_buckets", "ratelimits", "send_email", "triggers", "assets", "vars"]) {
      expect(local[key]).toBeDefined();
    }
    expect(local.d1_databases[0].database_id).toBe(real.d1_databases[0].database_id);
    expect(local.env).toBeUndefined();
  });

  it("makes paths absolute", () => {
    expect(local.main).toBe("/work/app/src/index.js");
    expect(local.assets.directory).toBe("/work/app/public");
    expect(local.d1_databases[0].migrations_dir).toBe("/work/app/migrations");
  });

  it("claims no domain and serves this port", () => {
    expect(local.routes).toEqual([]);
    expect(local.workers_dev).toBe(false);
    expect(local.dev.host).toBe("localhost:8790");
    expect(local.dev.port).toBe(8790);
  });

  it("doesn't change the config it was given", () => {
    expect(real.d1_databases[0].remote).toBe(true);
    expect(real.main).toBe("src/index.js");
    expect(real.env).toBeDefined();
  });
});

describe("localVars", () => {
  it("is localhost, with no backups or push notifications", () => {
    expect(localVars(8790)).toEqual({
      RP_ID: "localhost",
      ORIGIN: "http://localhost:8790",
      BACKUP_PUBLIC_KEY: "",
      VAPID_PUBLIC_KEY: "",
    });
  });
});
