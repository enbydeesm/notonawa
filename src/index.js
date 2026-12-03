// nōtonawa - Worker script
// Sits between your pages (in /public) and the database (env.DB).
// Anything under /api/ is handled here; everything else is served from /public.

import { getUser } from "./auth/user.js";
import { isAllowedOrigin, allowedInRecovery, rateLimitKey } from "./auth/guard.js";
import { needsConsent, allowedWithoutConsent } from "./consent/parse.js";
import { CONSENT_VERSION } from "./policy-version.js";
import { handleConsent } from "./consent/routes.js";
import { handleNotices } from "./notices/routes.js";
import { handleVersion } from "./version/routes.js";
import { json, notFound } from "./http.js";
import { errorResponse } from "./errors.js";
import { withSecurityHeaders } from "./security-headers.js";
import { handleAuth } from "./auth/routes.js";
import { handleAccount } from "./account/routes.js";
import { handleKeys } from "./keys/routes.js";
import { handleEncryption } from "./encryption/routes.js";
import { handleTies } from "./ties/routes.js";
import { handleWorkshops } from "./workshops/routes.js";
import { handleLocations } from "./locations/routes.js";
import { handleResources } from "./resources/routes.js";
import { handleTags } from "./tags/routes.js";
import { handleData } from "./data/routes.js";
import { handleMedia } from "./media/routes.js";
import { handleDrawings } from "./drawings/routes.js";
import { handlePoses } from "./poses/routes.js";
import { handlePosePresets } from "./pose-presets/routes.js";
import { handleVisuals } from "./visuals/routes.js";
import { handleStats } from "./stats/routes.js";
import { handleFeedback } from "./feedback/routes.js";
import { handleMarks } from "./marks/routes.js";
import { cleanUpMarks } from "./marks/db.js";
import { handleShares } from "./shares/routes.js";
import { handleConnections } from "./connections/routes.js";
import { handleRecords } from "./records/routes.js";
import { handleFiles } from "./files/routes.js";
import { handleIdentity } from "./identity/routes.js";
import { handleMailboxSend, handleMailboxes } from "./mailboxes/routes.js";
import { handleConvert } from "./convert/routes.js";
import { handleLink, handleLinkSignedOut, isLinkRoute } from "./link/routes.js";
import { handlePush } from "./push/routes.js";
import { pushNotices } from "./push/send.js";
import { formatRefusal } from "./format.js";
import { cleanUpMailboxes } from "./mailboxes/cleanup.js";
import { cleanUpShares } from "./shares/cleanup.js";
import { sweepOrphans } from "./media/storage.js";
import { cleanUp } from "./cleanup.js";
import { takeBackup } from "./backup/run.js";

export default {
  /**
   * @param {Request} request
   * @param {Env} env
   * @param {ExecutionContext} ctx for work after the answer (push notifications)
   * @returns {Promise<Response>}
   */
  async fetch(request, env, ctx) {
    // Errors are caught here, around everything (signing in included), so
    // even a failure gets a friendly answer with the security headers.
    let response;
    try {
      response = await respond(request, env, ctx);
    } catch (err) {
      response = errorResponse(err);
    }
    return withSecurityHeaders(response);
  },

  /**
   * The daily cron trigger (wrangler.jsonc): backs up the database (keeping
   * 30 days), then clears ended sessions and expired sign-in challenges,
   * shares and offers to connect that have ended, photo and share files left without a row,
   * expired intro mailboxes and messages left unfetched for 90 days, and
   * marks older than MARK_DAYS (src/marks/).
   * Each runs even if one before it fails.
   * Every 5 minutes (the other cron trigger): only sends notices posted
   * with --push as notifications (src/push/send.js).
   * @param {ScheduledController} controller
   * @param {Env} env
   */
  async scheduled(controller, env) {
    if (controller.cron === NOTICE_PUSH_CRON) {
      await pushNotices(env);
      return;
    }
    const jobs = [
      // The dev environment (wrangler.jsonc) has neither the key nor the bucket.
      ["backup", () => (env.BACKUP_PUBLIC_KEY && env.BACKUPS
        ? takeBackup(env.DB, env.BACKUPS, env.BACKUP_PUBLIC_KEY)
        : Promise.reject(new Error("BACKUP_PUBLIC_KEY or BACKUPS isn't set: no backup taken.")))],
      ["clean-up", () => cleanUp(env.DB)],
      ["share clean-up", () => cleanUpShares(env.DB, env.PHOTOS)],
      ["photo sweep", () => sweepOrphans(env.DB, env.PHOTOS)],
      ["mailbox clean-up", () => cleanUpMailboxes(env.DB)],
      ["mark clean-up", () => cleanUpMarks(env.DB)],
    ];
    let failed = false;
    for (const [name, job] of /** @type {[string, () => Promise<unknown>][]} */ (jobs)) {
      try {
        await job();
      } catch (err) {
        failed = true;
        console.error(`Daily ${name} failed:`, err instanceof Error ? err.message : err);
      }
    }
    // Shows the run as failed in Cloudflare's Cron Events.
    if (failed) throw new Error("A daily job failed (see the messages above).");
  },
};

/** wrangler.jsonc's cron for sending notices as notifications (not
 * exported: the runtime refuses a main module's export that isn't a handler). */
const NOTICE_PUSH_CRON = "*/5 * * * *";

/**
 * @param {Request} request
 * @param {Env} env
 * @param {ExecutionContext} ctx
 * @returns {Promise<Response>}
 */
async function respond(request, env, ctx) {
  const url = new URL(request.url);

  // Not an API request? Serve the page files.
  if (!url.pathname.startsWith("/api/")) {
    return env.ASSETS.fetch(request);
  }

  if (!isAllowedOrigin(request, env.ORIGIN)) {
    return json({ error: "Not allowed" }, 403);
  }

  // The version, for pages left open over a deploy: no session needed.
  const version = handleVersion(request, url);
  if (version) return version;

  // Leaving a message in a contact's mailbox: its token, no session, so it
  // isn't tied to the sender's account; a limit per address.
  const sent = await handleMailboxSend(request, env, url, ctx);
  if (sent) return sent;

  // Signing up, in and out: no session needed, but a limit on attempts.
  if (url.pathname.startsWith("/api/auth/")) {
    const { success } = await env.AUTH_RATE_LIMIT.limit({ key: rateLimitKey(request) });
    if (!success) return json({ error: "Too many attempts. Wait a minute and try again." }, 429);
    return (await handleAuth(request, env, url)) ?? notFound();
  }

  // Signing in on a new device with one that's signed in: a limit on
  // requests per address (the new device asks every few seconds), and the
  // new device's own routes, which need no session.
  if (isLinkRoute(url.pathname)) {
    const { success } = await env.LINK_RATE_LIMIT.limit({ key: rateLimitKey(request) });
    if (!success) return json({ error: "Too many attempts. Wait a minute and try again." }, 429);
    const signedOut = await handleLinkSignedOut(request, env, url);
    if (signedOut) return signedOut;
  }

  // Figure out who is asking. Every other API request needs a signed-in user.
  const user = await getUser(request, env);
  if (!user) {
    return json({ error: "Not signed in" }, 401);
  }
  if (user.session.kind === "recovery" && !allowedInRecovery(request.method, url.pathname)) {
    return json({ error: "Add a passkey to finish signing in.", recovery: true }, 403);
  }
  // The privacy policy changed in a way that needs agreeing to again:
  // nothing new is saved until they do (GET /api/consent tells the page).
  if (needsConsent(user.termsVersion, CONSENT_VERSION) && !allowedWithoutConsent(request.method, url.pathname)) {
    return json({ error: "Please agree to the updated privacy policy first.", consent: true }, 403);
  }
  // Each format has its own journal routes, and a format 1 journal being
  // converted can't change (src/format.js).
  const refused = formatRefusal(user, request.method, url.pathname);
  if (refused) return json({ error: refused.error, reload: refused.reload }, refused.status);

  return (
    (await handleConsent(request, env, user, url)) ??
    (await handleNotices(request, env, user, url)) ??
    (await handleAccount(request, env, user, url)) ??
    (await handleKeys(request, env, user, url)) ??
    (await handleEncryption(request, env, user, url)) ??
    (await handleTies(request, env, user, url)) ??
    (await handleWorkshops(request, env, user, url)) ??
    // Before resources: /api/locations/coords would look like an item there.
    (await handleLocations(request, env, user, url)) ??
    (await handleResources(request, env, user, url)) ??
    (await handleTags(request, env, user, url)) ??
    (await handleData(request, env, user, url)) ??
    (await handleMedia(request, env, user, url)) ??
    (await handleDrawings(request, env, user, url)) ??
    (await handlePoses(request, env, user, url)) ??
    (await handlePosePresets(request, env, user, url)) ??
    (await handleVisuals(request, env, user, url)) ??
    (await handleStats(request, env, user, url)) ??
    (await handleFeedback(request, env, user, url)) ??
    (await handleShares(request, env, user, url)) ??
    (await handleMarks(request, env, user, url)) ??
    (await handleConnections(request, env, user, url)) ??
    (await handleRecords(request, env, user, url)) ??
    (await handleFiles(request, env, user, url)) ??
    (await handleIdentity(request, env, user, url)) ??
    (await handleMailboxes(request, env, user, url)) ??
    (await handleConvert(request, env, user, url)) ??
    (await handleLink(request, env, user, url)) ??
    (await handlePush(request, env, user, url)) ??
    notFound()
  );
}
