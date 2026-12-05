# nōtonawa: security tests that are not automated

Automated tests check most mitigations in [threat-model.md](threat-model.md).
Each threat there has a **Tests** line that names its tests. This file lists the
checks that need Cloudflare or a person. Each check names the threats it covers.

Do the Cloudflare checks after each production deploy. Do the manual checks
before each release, and at the yearly review of the threat model.

## Checks on Cloudflare

The local tests pin the configuration in `wrangler.jsonc`. These checks make
sure that Cloudflare applies it.

**CF1. The rate limits apply (T3, T22, T36, P7).** Send 21 sign-in requests
from one address to the dev site:

```sh
for i in $(seq 21); do
  curl -s -o /dev/null -w '%{http_code}\n' -X POST https://dev.notonawa.app/api/auth/login/options \
    -H 'content-type: application/json' -H 'origin: https://dev.notonawa.app' -d '{}'
done
```

The first 20 give 200. The 21st gives 429. Wait one minute, then send one
more. It gives 200.

**CF2. Cloudflare keeps no request logs (T22, T26, P1, P2, P7).** In the
Cloudflare dashboard, open each Worker (`notonawa` and `notonawa-dev`). Under
Observability, Workers Logs and Traces are off. Under Logpush, there is no job.

**CF3. No private key is on Cloudflare (T31, T47, T57).** Run
`npx wrangler secret list` and `npx wrangler secret list --env dev`. The only
secret is `VAPID_PRIVATE_KEY`. The backup private keys, the escrow seeds and
the mark seeds are not there.

**CF4. The deployed headers are the tested ones (T2, T18, T27, P25).** Run
`curl -sI https://notonawa.app/` and `curl -sI https://notonawa.app/api/version`.
Compare each header with `public/_headers` and `src/security-headers.js`.
`Content-Security-Policy`, `Referrer-Policy: no-referrer` and
`Strict-Transport-Security` must be present.

**CF5. The daily backup runs, and old ones go (T31, T38, P19).** Open the R2
bucket of the backups in the dashboard. A backup from the last 24 hours
is there. No backup is older than 30 days.

**CF6. The database history lasts 30 days (P8, P19).** Run
`npx wrangler d1 time-travel info DB`. Make sure that the account's plan keeps
D1 Time Travel for 30 days, as [PRIVACY.md](PRIVACY.md) says.

## Manual checks

**M1. Deploys go only through the deploy script (T18).** Each production
version in `npx wrangler deployments list` has a tag from
`npm run deploy:prod`. An untagged version needs an explanation.

**M2. A person reviews each dependency update (T19).** A version in
`package.json` changes. Before you commit it, read its changelog and the diff of
`public/js/vendor/`.

**M3. Private keys stay off Cloudflare and out of git (T31, T47, T54, T57).**
- **The backup private keys** (DE21 in `backups/backup-private-key-v2.enc`,
  and DE57 for the older backups in `backups/backup-private-key.enc`) are
  on the operator's computer, where `restore-backup.mjs` looks for them.
  Each file is sealed with its passphrase. Keep one more copy of each file
  somewhere safe (for example, a password manager), and keep each
  passphrase apart from its file. Run `git check-ignore backups/` (it
  prints the folder) and `git log --all --oneline -- backups/` (it prints
  nothing).
- **The escrow seeds** (C22) and **the mark seeds** (C23) are on offline
  media only, never on the computer that deploys. `escrow-keys.mjs` makes
  both (the mark seed with `--purpose mark`) and refuses a path in the
  repo. Keep the two kinds apart from each other, and keep each passphrase
  apart from its file.
- CF3 checks that no private key is a Cloudflare secret.

**M4. The operator proves the recovery email before a recovery (T11, T49).**
Before you run `scripts/recovery-code.mjs`, send a one-time code to the address.
Send it from your own mailbox. The person must send the code back. A message that
only comes "from" the address proves nothing.

**M5. People hear of a policy change before it applies (P27, P29).** Post a
notice with `scripts/notice.mjs` before the change. Rebuild the policy with
`--require-consent` when people must agree again.

**M6. You watch errors live only (T22).** Use `npx wrangler tail` to watch
errors. Do not turn on stored logs to debug.
