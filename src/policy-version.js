// Made by scripts/privacy-html.mjs from PRIVACY.md. Don't edit it: rebuild.
//
// POLICY_VERSION: the policy as it is now, which new accounts agree to (when
//   it was built). Versions are ISO times, so later ones sort after earlier ones.
// CONSENT_VERSION: the oldest version that still counts as agreeing.
//   Anyone who agreed to an earlier one is asked to agree again
//   (--require-consent moves it up to the current version).
// CONSENT_SUMMARY: what changed, shown when they're asked.
// POLICY_HASH: the wording the version is for (without the date).

export const POLICY_VERSION = "2026-12-03T20:16:26Z";
export const CONSENT_VERSION = "2026-12-03T20:16:26Z";
export const CONSENT_SUMMARY = "Operator recovery: unless you turn it off, we keep a locked copy of your encryption key that only we can open, offline, so we can restore your journal if you lose every passkey and your recovery code. This means we can open your journal. You can turn it off in Account. Marks on shared photos: a photo shared with you carries an invisible mark, and we keep a locked note of which account opened it for two years, so that a copy passed on can be traced.";
export const POLICY_HASH = "c308f4fceb4a784d4e3e54d368f9519bdbc568d8ce4138654f6cc4e18f85a595";
