// The walkthrough's lock chunk. Locking and unlocking: the passkey, the recovery code, setting up a key, and after the operator's reset.

import { FORMAT, HELP_LINE, account, check, freshAccount, go, run, script, send, sleep, sql } from "../harness.mjs";
import { APP_VERSION } from "../../../public/js/releases.js";

// Waits until the page shows the journal (a busy machine unlocks slowly), at most 15 seconds.
const UNLOCKED = `for (let i = 0; i < 150 && $("#unlock-choose"); i++) await wait(100);
  await calm(1500);`;

export default async function () {
  const recoveryCode = await freshAccount();
  console.log("Locking and unlocking");
  const keysNow = () => run(`const k = await (await fetch("/api/keys")).json();
    return [k.has_key, k.passkey !== null, k.recovery?.current ?? null];`);
  check("signing up made a key, wrapped for the passkey and the recovery code", await keysNow(), [true, true, true]);
  // What the visible view is: its heading, and the Unlock card showing (if any).
  const shown = `return [document.title, $("#view h1").textContent || $("#view h1 .logo")?.getAttribute("aria-label"), getComputedStyle($("nav")).display === "none",
    [...document.querySelectorAll("#view > section.card")].find((c) => !c.hidden)?.id ?? null, $("#tie-count") !== null];`;
  // Watching from the page's very start whether the nav is ever shown
  // while it loads (it's drawn before the view is chosen).
  const { identifier } = await send("Page.addScriptToEvaluateOnNewDocument", { source: `
    window.navShownWhileLoading = false;
    new MutationObserver(() => {
      const nav = document.querySelector("main > nav");
      if (nav && !nav.hidden) window.navShownWhileLoading = true;
    }).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });` });
  await go("/plans", { unlock: false });
  await send("Page.removeScriptToEvaluateOnNewDocument", { identifier });
  check("T28: loading a page locks the journal: Unlock shows instead, at the same address, without the nav, not even while it loads", await run(`
    return [location.pathname, ...(() => { ${shown} })(), window.navShownWhileLoading];`),
    ["/plans", "Unlock · nōtonawa", "nōtonawa", true, "unlock-choose", false, false]);
  check("Unlock shows the logo", await run(`return logo("#view h1 .logo");`), [true, "nōtonawa", ["/img/logo-mark-v5.svg", "/img/logo-word-v4.svg"], "rgb(238, 238, 238)"]);
  check("Unlock says who to email for help, on its own centred line", await run(HELP_LINE),
    ["Trouble signing in?\nEmail contact@notonawa.app for assistance.", "mailto:contact@notonawa.app", true, "center"]);
  check("Unlock shows the app's version at the bottom, and a gap under the logo about as tall as its button", await run(`
    const v = $("#unlock-version");
    const gap = $("#unlock-choose").getBoundingClientRect().top - $("#view h1 .logo").getBoundingClientRect().bottom;
    const button = $("#unlock-passkey").getBoundingClientRect().height;
    return [v.textContent, v === $("#view").lastElementChild, gap >= button, gap < button + 40];`), [`Version ${APP_VERSION}`, true, true, true]);
  check("unlocking with the passkey shows the page, and sends no PRF output anywhere", await run(`
    const sent = []; const realFetch = window.fetch;
    window.fetch = (url, options) => { sent.push([String(url), options?.body ?? ""]); return realFetch(url, options); };
    $("#unlock-passkey").click(); await calm(2500); ${UNLOCKED} window.fetch = realFetch;
    const login = JSON.parse(sent.find(([url]) => url.endsWith("/api/auth/login/verify"))[1]);
    return [location.pathname, document.title, $("#view h1").textContent, login.prf, JSON.stringify(login.response.clientExtensionResults),
      sent.some(([, body]) => body.includes("results"))];`),
    ["/plans", "Plans · nōtonawa", "Plans", true, JSON.stringify({ prf: {} }), false]);
  await go("/", { unlock: false });
  check("the recovery code unlocks too; a wrong one says so", await run(`
    [...document.querySelectorAll("[data-unlock-show=code]")][0].click(); await wait(100);
    $("#unlock-code-input").value = "0000-0000-0000-0000-0000-0000-0000-0000"; $("#unlock-code-form button[type=submit]").click(); await calm(1200);
    const wrong = $("#unlock-code-message").textContent;
    $("#unlock-code-input").value = ${JSON.stringify(account.currentCode)}; $("#unlock-code-form button[type=submit]").click(); await calm(1500); ${UNLOCKED}
    return [wrong, $("#tie-count") !== null, leakyFields()];`),
    ["That recovery code doesn't unlock your journal.", true, []]);
  check(FORMAT === 2 ? "nothing is kept in the browser's storage but the theme and the sealed cache" : "nothing is kept in the browser's storage but the theme",
    // push-asked is the walkthrough's own (harness.mjs), keeping the notifications offer away.
    await run(`return [Object.keys(localStorage).filter((k) => k !== "theme" && k !== "push-asked"), sessionStorage.length,
      (await indexedDB.databases()).map((d) => d.name.replace(/notonawa-.*/, "notonawa-<user>"))];`),
    [[], 0, FORMAT === 2 ? ["notonawa-<user>"] : []]);
  check("T28: locking ends the crypto Worker: what was waiting fails, and a new one holds no key", await run(`
    const vault = await import("/js/vault.js");
    const waiting = vault.seal("tie", Array.from({ length: 200 }, (_, i) => ({ id: "t" + i, title: "x", notes: "y".repeat(5000) })));
    vault.lock();
    const failed = await waiting.then(() => "sealed", (err) => err.message);
    const after = await vault.seal("tie", [{ id: "t1", title: "x", notes: "y" }]).then(() => "sealed", (err) => err.message);
    return [failed, after];`), ["Locked.", "Your journal is locked."]);
  await go("/");

  // An account from before encryption: no key yet.
  const userId = await run(`return (await (await fetch("/api/keys")).json()).user_id;`);
  // Format 2's cache: IndexedDB in the crypto Worker, in a real browser (the
  // unit tests use one in memory). While converting, the records routes are
  // open to this format 1 account. (A format 2 run uses the cache
  // throughout.)
  if (FORMAT === 1) {
  sql(`UPDATE users SET converting_since = '2026-11-14T00:00:00Z' WHERE id = '${userId}'`);
  check("T28: format 2: the Worker saves records sealed into its own IndexedDB cache, reads and syncs them; locking and wiping delete it",
    await run(`
    const vault = await import("/js/vault.js");
    const { wipeCaches } = await import("/js/cache/db.js");
    await vault.openCache();
    const body = { tie_date: "2026-11-14", tie_type: "floor", title: "Cached" };
    const saved = await vault.saveRecords({ writes: [{ kind: "tie", id: "ui-cache-1", base_version: 0, body }] });
    const read = (await vault.readCache(["ui-cache-1"]))[0]?.body?.title;
    const names = (await indexedDB.databases()).map((d) => d.name);
    const sealedInCache = await new Promise((resolve, reject) => {
      const open = indexedDB.open(names[0]);
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const get = open.result.transaction("records").objectStore("records").get("ui-cache-1");
        get.onsuccess = () => { open.result.close(); resolve(get.result.body.startsWith("e2.") && !get.result.body.includes("Cached")); };
      };
    });
    const synced = (await vault.syncCache()).records.map((r) => r.body.title);
    vault.lock();
    await wipeCaches();
    return [saved, read, names, sealedInCache, synced, (await indexedDB.databases()).length];`),
    [{ saved: [{ kind: "tie", id: "ui-cache-1", version: 1 }] }, "Cached", [`notonawa-${userId}`], true, ["Cached"], 0]);
  sql(`UPDATE users SET converting_since = NULL WHERE id = '${userId}'`);
  sql(`DELETE FROM records WHERE owner_id = '${userId}'`);
  }
  sql(`DELETE FROM key_wraps WHERE user_id = '${userId}'`);
  await go("/", { unlock: false });
  check("an account without a key is asked to set one up after the passkey", await run(`
    $("#unlock-passkey").click(); await calm(2500); return [...(() => { ${shown} })()].slice(3);`), ["unlock-setup", false]);
  const setupCode = await run(`
    $("#unlock-setup-go").click(); await calm(2000); const code = $("#recovery-code")?.textContent;
    $("#recovery-saved").click(); $("dialog[open] button.primary").click(); await calm(1500); ${UNLOCKED} return code;`);
  check("setting up shows a new recovery code, then the journal", [setupCode !== recoveryCode, await run(`return $("#tie-count") !== null;`)], [true, true]);
  check("…and the key is wrapped for both again", await keysNow(), [true, true, true]);
  account.currentCode = setupCode ?? "";

  // The operator gives the account a new recovery code (someone locked out),
  // with operator recovery off: the code only signs in. (The account chunk
  // runs a recovery with it on.)
  sql(`DELETE FROM key_escrows WHERE user_id = '${userId}'`);
  const logged = () => sql(`SELECT (SELECT COUNT(*) FROM notices WHERE user_id = '${userId}') AS n,
    (SELECT COUNT(*) FROM operator_recoveries WHERE user_id = '${userId}') AS r, recovery_secret_hash AS h
    FROM users WHERE id = '${userId}'`)[0];
  const before = logged();
  let refused = "";
  try { script("recovery-code.mjs", userId, "--quiet"); } catch (err) { refused = String(err); }
  check("T11: the operator's script refuses an account with no recovery email, changing nothing",
    [refused.includes("no recovery email"), JSON.stringify(logged())], [true, JSON.stringify(before)]);
  // The hash's value doesn't matter here: the operator checks the address by email.
  sql(`UPDATE users SET recovery_email_hash = 'x', recovery_email_salt = 'x' WHERE id = '${userId}'`);
  const operatorCode = script("recovery-code.mjs", userId, "--quiet");
  check("T49: the script's notice comes with a push", sql(`SELECT push FROM notices WHERE user_id = '${userId}'
    ORDER BY rowid DESC LIMIT 1`)[0]?.push, 1);
  check("T49: after the operator's reset, the recovery wrap no longer matches the code", await keysNow(), [true, true, false]);
  await go("/", { unlock: false });
  const afterReset = await run(`
    $("#unlock-passkey").click(); await calm(3000);
    const shownCode = $("#recovery-code")?.textContent; const intro = $("dialog[open] p")?.textContent;
    $("#recovery-saved").click(); $("dialog[open] button.primary").click(); await calm(1200); ${UNLOCKED}
    return [shownCode, intro, $("#tie-count") !== null];`);
  check("unlocking with the passkey then makes a new code, as the old one shouldn't keep working",
    [afterReset[0] !== operatorCode && /^([1-9A-HJ-NP-Za-km-z]{4}-){10}[1-9A-HJ-NP-Za-km-z]{4}$/.test(afterReset[0] ?? ""), afterReset[1], afterReset[2]],
    [true, "Your recovery code was replaced, so here's a new one that also unlocks your journal.", true]);
  check("…and the recovery wrap matches again", await keysNow(), [true, true, true]);
  account.currentCode = afterReset[0] ?? "";

  // A deploy while the page was open: the server's version is faked newer
  // by answering /api/version for it. A mark on the page tells whether it
  // was reloaded (a reload loses it).
  console.log("Reloading after a deploy");
  const fakeNewer = (then) => run(`
    window.oldPage = true; const realFetch = window.fetch;
    window.fetch = (url, options) => String(url).endsWith("/api/version")
      ? Promise.resolve(new Response(JSON.stringify({ version: "9999.01.01.001" }), { headers: { "content-type": "application/json" } }))
      : realFetch(url, options);
    ${then}`);
  const afterwards = async () => { await sleep(2500); return run(`return [window.oldPage === true, location.pathname, $("#unlock-choose") !== null];`); };
  await go("/plans", { unlock: false });
  check("Unlock doesn't reload when the server is on this page's version", await run(`
    window.oldPage = true; document.dispatchEvent(new Event("visibilitychange")); await calm(800);
    return window.oldPage === true;`), true);
  await fakeNewer(`document.dispatchEvent(new Event("visibilitychange"));`);
  check("…but on a newer one, coming back to the page reloads it, still locked at the same address", await afterwards(), [false, "/plans", true]);
  await fakeNewer(`$("#unlock-passkey").click();`);
  check("…and tapping Unlock reloads it rather than unlocking the old version", await afterwards(), [false, "/plans", true]);
  await run(`await fetch("/api/auth/logout", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });`);
  await go("/signin", { unlock: false });
  await fakeNewer(`document.dispatchEvent(new Event("visibilitychange"));`);
  check("…and the sign-in page reloads too", await afterwards(), [false, "/signin", false]);
}
