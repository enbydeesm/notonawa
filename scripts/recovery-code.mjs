// Gives an account a new recovery code, replacing its old one. Use it to move
// an account that has no passkey yet (like the one from before passkeys) or
// to help someone locked out who asks you to. Prints the code; only a hash of
// the login secret derived from it is stored, as when the app makes one.
//
// Only help someone who set a recovery email, and only once they've shown the
// address is theirs: find their account with --email, then email a one-time
// code to that address from your own mailbox and ask them to send it back. A
// message that merely comes "from" the address proves nothing; those can be
// faked. Without a recovery email there's no way to tell the account is theirs.
//
// If the account has operator recovery off, this restores signing in only.
// The journal's encryption key is not wrapped for the new code (we cannot:
// we never have the key). The person still needs a passkey that unlocks,
// or their own earlier recovery code: the old recovery wrap stays for that.
// The app sees that the wrap no longer matches the code, and makes a new
// code the next time they unlock. With neither, they can start a new key
// from the Unlock screen, losing what the old one encrypted.
//
// If operator recovery is on (key_escrows, public/js/crypto/escrow.js),
// give --key <file>: the escrow private key of that site, from the offline
// media (scripts/escrow-keys.mjs), and its passphrase. The script opens the
// escrow and wraps the data key for the new code, so the code opens the
// journal. The app replaces that code as soon as it is used. Do this on
// the offline computer. Every run adds a row to the account's recovery log
// and a notice, with a push, so the account hears of it.
//
//   node scripts/recovery-code.mjs [--remote]                    list accounts
//   node scripts/recovery-code.mjs --email <address> [--remote]  find the account with that recovery email
//   node scripts/recovery-code.mjs <user-id> [--remote]          set a new code
//   node scripts/recovery-code.mjs <user-id> --key <file> [--remote]  set a new code that opens the journal
// (--dev in place of --remote: the dev environment's accounts.)

import { d1, targetFlags } from "./d1.mjs";
import { newRecoveryCode, readRecoveryCode, loginSecret } from "../public/js/recovery.js";
import { readRecoveryEmail, hashRecoveryEmail } from "../public/js/recovery-email.js";
import { sha256Hex } from "../src/auth/session.js";
import { readFileSync } from "node:fs";
import { recoverFromEscrow, openSeedFile } from "./escrow-lib.mjs";
import { sqlText } from "./notice-lib.mjs";
import { askHidden } from "./ask.mjs";

/** What the account sees after a recovery. */
const RECOVERY_NOTICE = "We gave your account a new recovery code, as you asked. If you did not ask, contact us at once.";

const args = process.argv.slice(2);
const flags = targetFlags(args);
const emailAt = args.indexOf("--email");
const userId = args.find((a, i) => !a.startsWith("--") && !["--persist-to", "--email", "--key"].includes(args[i - 1]));

if (emailAt !== -1) {
  const email = readRecoveryEmail(args[emailAt + 1]);
  if (!email) {
    console.error("That doesn't look like an email address.");
    process.exit(1);
  }
  // Each account's hash has its own salt, so every one has to be checked.
  // About a third of a second each.
  const { results } = d1(
    `SELECT id, created_at, recovery_email_hash, recovery_email_salt FROM users
     WHERE recovery_email_hash IS NOT NULL ORDER BY created_at`, flags);
  const matches = [];
  for (const user of results) {
    if (await hashRecoveryEmail(email, String(user.recovery_email_salt)) === user.recovery_email_hash) {
      matches.push({ id: user.id, created_at: user.created_at });
    }
  }
  if (matches.length === 0) {
    console.log(`No account has ${email} as its recovery email (checked ${results.length}).`);
    process.exit(0);
  }
  console.table(matches);
  console.log("Before giving it a new recovery code, check the address is theirs: email a one-time code to it\n" +
    "from your own mailbox and ask them to send it back. Then run again with the user id.");
  process.exit(0);
}

if (!userId) {
  const { results } = d1(
    `SELECT u.id, u.created_at, (SELECT count(*) FROM passkeys p WHERE p.user_id = u.id) AS passkeys,
            u.recovery_email_hash IS NOT NULL AS recovery_email
     FROM users u ORDER BY u.created_at`, flags);
  console.table(results);
  console.log("Run again with a user id to give that account a new recovery code, or with --email <address>\n" +
    "to find the account with that recovery email.");
  process.exit(0);
}

if (!/^[\w-]+$/.test(userId)) {
  console.error("That doesn't look like a user id.");
  process.exit(1);
}

const [account] = d1(
  `SELECT u.id, u.recovery_email_hash IS NOT NULL AS has_email, e.sealed
   FROM users u LEFT JOIN key_escrows e ON e.user_id = u.id WHERE u.id = '${userId}'`, flags).results;
if (!account) {
  console.error(`No account with id ${userId}.`);
  process.exit(1);
}

/** @type {{ code: string, hash: string, wrap: import("../public/js/crypto/keys.js").Wrap | null }} */
let made;
if (account.sealed) {
  // Operator recovery is on: open the escrow with the offline private key,
  // and wrap the data key for the new code, so the code opens the journal.
  if (!account.has_email) {
    console.error("This account has no recovery email, so there is no way to check that it is theirs. Stopped.");
    process.exit(1);
  }
  const keyAt = args.indexOf("--key");
  if (keyAt === -1) {
    console.error("This account has operator recovery on. Give --key <the escrow private key file>.");
    process.exit(1);
  }
  const passphrase = process.env.ESCROW_PASSPHRASE || await askHidden("Escrow private key passphrase: ");
  try {
    const seed = await openSeedFile(readFileSync(args[keyAt + 1]), passphrase);
    made = await recoverFromEscrow(String(account.sealed), userId, seed);
    seed.fill(0);
  } catch (err) {
    console.error(`Couldn't open the escrow: ${err instanceof Error ? err.message : err}`);
    process.exit(1);
  }
} else {
  const code = newRecoveryCode();
  made = { code, hash: await sha256Hex(await loginSecret(readRecoveryCode(code) ?? code)), wrap: null };
}

// The new code's hash, its wrap (with an escrow), a row in the account's
// recovery log, and a notice that says so (with a push), so the account
// hears of a recovery that it did not ask for. If this fails partway, run
// the script again: each run makes a new code and replaces the wrap.
const { wrap } = made;
d1([
  `UPDATE users SET recovery_secret_hash = '${made.hash}' WHERE id = '${userId}'`,
  ...(wrap
    ? [`DELETE FROM key_wraps WHERE user_id = '${userId}' AND kind = 'recovery'`,
      `INSERT INTO key_wraps (id, user_id, kind, passkey_id, recovery_secret_hash, salt, iv, wrapped, version)
       VALUES ('${wrap.id}', '${userId}', 'recovery', NULL, '${made.hash}', '${wrap.salt}', '${wrap.iv}', '${wrap.wrapped}', ${wrap.version})`]
    : []),
  `INSERT INTO operator_recoveries (id, user_id, unlocked) VALUES ('${crypto.randomUUID()}', '${userId}', ${wrap ? 1 : 0})`,
  `INSERT INTO notices (id, user_id, message, level, push) VALUES ('${crypto.randomUUID()}', '${userId}',
     ${sqlText(RECOVERY_NOTICE)}, 'warning', 1)`,
].join(";\n"), flags);

if (args.includes("--quiet")) console.log(made.code);
else {
  console.log(`New recovery code: ${made.code}\nSign in with "Use a recovery code", then add a passkey.`);
  console.log(wrap
    ? "It opens their journal. The app replaces it with a new code as soon as they use it."
    : "It signs in only: operator recovery is off, so it does not open their journal.");
}
