// Reads the mark from a photo, a screenshot or a video that someone passed
// on, and
// with the offline mark key opens what the mark log holds for it: which
// account opened which share's file, and when (public/js/crypto/mark.js).
// Run it on the offline computer that keeps the mark key:
//
//   node scripts/mark-open.mjs <picture> [--remote | --dev]             the mark id, and whether the log has it
//   node scripts/mark-open.mjs <picture> --key <file> [--remote | --dev] and its record, opened
//   node scripts/mark-open.mjs --id <mark id> --key <file> [--remote]    a mark id read before
//
// The passphrase comes from MARK_PASSPHRASE, or the script asks for it.
// Each record opened is noted, with the time, in <key file>.log, beside
// the key, so there is a list of every look-up.
//
// A <picture> can also be a video (MP4, MOV or WebM): the mark then reads
// from the mean of its frames, or else from one frame. Headless Chrome
// decodes either (scripts/mark/pixels.mjs): set CHROME_PATH on Linux. A
// mark reads best from the largest copy there is.

import { appendFileSync, readFileSync } from "node:fs";
import { d1, targetFlags } from "./d1.mjs";
import { decodeMark, decodeVideo } from "./mark/decode.mjs";
import { readPixels, readVideoFrames } from "./mark/pixels.mjs";
import { markIdHex, openMarkRecord } from "../public/js/crypto/mark.js";
import { openSeedFile, LOCALHOST_PASSPHRASE } from "./escrow-lib.mjs";
import { targetName } from "./d1-target.mjs";
import { askHidden } from "./ask.mjs";

const args = process.argv.slice(2);
const flags = targetFlags(args);

/**
 * The value after a flag, if the flag is there.
 * @param {string} flag
 */
function valueOf(flag) {
  return args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined;
}

const picture = args.find((a, i) => !a.startsWith("--") && !["--persist-to", "--key", "--id"].includes(args[i - 1]));
const keyFile = valueOf("--key");

try {
  let id = valueOf("--id");
  if (picture) {
    const video = /\.(mp4|m4v|mov|webm)$/i.test(picture);
    const found = video ? decodeVideo(await readVideoFrames(picture)) : decodeMark(await readPixels(picture));
    if (!found) {
      console.log(`No mark found in that ${video ? "video" : "picture"}.`);
      process.exit(0);
    }
    id = markIdHex(found.id);
    console.log(`Mark ${id} (sync ${found.z.toFixed(1)} standard deviations, chip ${found.chip.toFixed(2)} pixels).`);
  }
  if (!id || !/^[0-9a-f]{16}$/.test(id)) throw new Error("Give a picture, or --id with a mark id of 16 hex characters.");

  const [row] = d1(`SELECT sealed, created_at FROM marks WHERE id = '${id}'`, flags).results;
  if (!row) {
    console.log(`The mark log of ${targetName(flags)} has no mark ${id}: it is older than the log keeps, or from another site.`);
    process.exit(0);
  }
  console.log(`Logged ${row.created_at}.`);
  if (!keyFile) {
    console.log("Give --key <the mark private key file> to open its record.");
    process.exit(0);
  }

  const local = keyFile.endsWith("scripts/mark/localhost.enc");
  const passphrase = local ? LOCALHOST_PASSPHRASE : process.env.MARK_PASSPHRASE || await askHidden("Mark private key passphrase: ");
  const seed = await openSeedFile(readFileSync(keyFile), passphrase);
  try {
    const record = await openMarkRecord(row.sealed, id, seed);
    // The test key's look-ups are not worth a list, and its folder is the repo.
    if (!local) appendFileSync(`${keyFile}.log`, `${new Date().toISOString()} opened mark ${id} of ${targetName(flags)}\n`);
    console.log(JSON.stringify(record, null, 2));
  } finally {
    seed.fill(0);
  }
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}
