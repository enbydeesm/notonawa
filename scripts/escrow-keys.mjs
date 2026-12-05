// Makes an offline key pair of one site: the operator escrow key, for
// operator recovery (public/js/crypto/escrow.js), or with --purpose mark the
// mark log's key (public/js/crypto/mark.js). Run it once per site and
// purpose, on the offline computer that keeps the private key:
//
//   node scripts/escrow-keys.mjs notonawa.app --out /media/offline/escrow-prod.enc
//   node scripts/escrow-keys.mjs dev.notonawa.app --out /media/offline/escrow-dev.enc
//   node scripts/escrow-keys.mjs localhost      (tests: scripts/escrow/localhost.enc)
//   node scripts/escrow-keys.mjs notonawa.app --purpose mark --out /media/offline/mark-prod.enc
//
// Keep the two purposes' keys apart: if one leaks, the other stays safe.
//
// It writes the public key into public/js/crypto/escrow-key.js. Commit that
// and deploy. Devices then seal new escrows to it, and seal existing ones
// again at their next unlock.
//
// The private key (an X-Wing seed) goes to --out, encrypted with a
// passphrase that you choose. Keep the file and the passphrase offline and
// apart. Never put the file on Cloudflare, in wrangler or in this repo (the
// script refuses a path inside it, except for localhost). Anyone with both
// opens every escrowed journal of that site (threat T47). Without both, no
// escrow of that site opens. Keep an old private key until no account has
// an escrow sealed to it.
//
// The localhost key is for tests and npm run dev:local only. Its seed file
// is in the repo, with the passphrase LOCALHOST_PASSPHRASE.

import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ESCROW_KEYS } from "../public/js/crypto/escrow-key.js";
import { MARK_KEYS } from "../public/js/crypto/mark-key.js";
import { ESCROW_SITES, LOCALHOST_PASSPHRASE, PURPOSES, newEscrowKey, escrowKeysModule, sealSeedFile } from "./escrow-lib.mjs";
import { MIN_PASSPHRASE } from "./backup-lib.mjs";
import { askHidden } from "./ask.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const args = process.argv.slice(2);
const site = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--out" && args[i - 1] !== "--purpose");
const outAt = args.indexOf("--out");
const purposeAt = args.indexOf("--purpose");
const purpose = /** @type {keyof typeof PURPOSES} */ (purposeAt === -1 ? "escrow" : args[purposeAt + 1]);

try {
  if (!Object.hasOwn(PURPOSES, purpose)) throw new Error(`The purpose is one of: ${Object.keys(PURPOSES).join(", ")}.`);
  const MODULE = path.join(ROOT, "public", "js", "crypto", PURPOSES[purpose].module);
  const current = purpose === "mark" ? MARK_KEYS : ESCROW_KEYS;
  if (!site || !ESCROW_SITES.includes(site)) throw new Error(`Name the site: ${ESCROW_SITES.join(", ")}.`);
  const local = site === "localhost";
  const out = path.resolve(outAt === -1 ? (local ? path.join(ROOT, "scripts", PURPOSES[purpose].folder, "localhost.enc") : "") : args[outAt + 1] ?? "");
  if (!local && outAt === -1) throw new Error("Give --out <file> on your offline media.");
  if (!local && (out === ROOT || out.startsWith(ROOT + path.sep))) throw new Error("Keep the private key out of this repo.");
  if (existsSync(out)) throw new Error(`${out} already exists. Move it somewhere safe first, then run this again.`);

  let passphrase = LOCALHOST_PASSPHRASE;
  if (!local) {
    passphrase = process.env.ESCROW_PASSPHRASE || await askHidden("Passphrase for the private key: ");
    if (passphrase.length < MIN_PASSPHRASE) throw new Error(`Use a passphrase of at least ${MIN_PASSPHRASE} characters.`);
    if (!process.env.ESCROW_PASSPHRASE && (await askHidden("Again, to check: ")) !== passphrase) throw new Error("The passphrases do not match.");
  }

  const key = await newEscrowKey();
  mkdirSync(path.dirname(out), { recursive: true });
  writeFileSync(out, await sealSeedFile(key.seed, passphrase), { mode: 0o600, flag: "wx" });
  key.seed.fill(0);
  writeFileSync(MODULE, escrowKeysModule({ ...current, [site]: { id: key.id, publicKey: key.publicKey } }, purpose));
  console.log(`Saved the private key, encrypted, in ${out}.`);
  console.log(`Wrote ${site}'s public key (id ${key.id}) into ${path.relative(process.cwd(), MODULE)}. Commit it and deploy.`);
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}
