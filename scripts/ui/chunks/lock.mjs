// The walkthrough's lock chunk. Locking and unlocking: the passkey, the recovery code, setting up a key, and after the operator's reset.

import { FORMAT, HELP_LINE, account, check, freshAccount, go, run, script, send, sleep, sql } from "../harness.mjs";
import { APP_VERSION } from "../../../public/js/releases.js";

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
  check("loading a page locks the journal: Unlock shows instead, at the same address, without the nav, not even while it loads", await run(`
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
    $("#unlock-passkey").click(); await calm(2500);
    for (let i = 0; i < 100 && $("#unlock-choose"); i++) await wait(50);
    await calm(300); window.fetch = realFetch;
    const login = JSON.parse(sent.find(([url]) => url.endsWith("/api/auth/login/verify"))[1]);
    return [location.pathname, document.title, $("#view h1").textContent, login.prf, JSON.stringify(login.response.clientExtensionResults),
      sent.some(([, body]) => body.includes("results"))];`),
    ["/plans", "Plans · nōtonawa", "Plans", true, JSON.stringify({ prf: {} }), false]);
  await go("/", { unlock: false });
  check("the recovery code unlocks too; a wrong one says so", await run(`
    [...document.querySelectorAll("[data-unlock-show=code]")][0].click(); await wait(100);
    $("#unlock-code-input").value = "0000-0000-0000-0000-0000-0000-0000-0000"; $("#unlock-code-form button[type=submit]").click(); await calm(1200);
    const wrong = $("#unlock-code-message").textContent;
    $("#unlock-code-input").value = ${JSON.stringify(account.currentCode)}; $("#unlock-code-form button[type=submit]").click(); await calm(1500);
    for (let i = 0; i < 100 && !$("#tie-count"); i++) await wait(50);
    return [wrong, $("#tie-count") !== null, leakyFields()];`),
    ["That recovery code doesn't unlock your journal.", true, []]);
  check(FORMAT === 2 ? "nothing is kept in the browser's storage but the theme, the time of last use and the sealed cache"
    : "nothing is kept in the browser's storage but the theme and the time of last use",
    // push-asked is the walkthrough's own (harness.mjs), keeping the notifications offer away.
    await run(`$("#view").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
      return [Object.keys(localStorage).filter((k) => k !== "theme" && k !== "push-asked" && k !== "notonawa-last-use"),
      /^\\d+$/.test(localStorage.getItem("notonawa-last-use") ?? ""), sessionStorage.length,
      (await indexedDB.databases()).map((d) => d.name.replace(/notonawa-.*/, "notonawa-<user>"))];`),
    [[], true, 0, FORMAT === 2 ? ["notonawa-<user>"] : []]);

  // An account from before encryption: no key yet.
  const userId = await run(`return (await (await fetch("/api/keys")).json()).user_id;`);
  // Format 2's cache: IndexedDB in the crypto Worker, in a real browser (the
  // unit tests use one in memory). While converting, the records routes are
  // open to this format 1 account. (A format 2 run uses the cache
  // throughout.)
  if (FORMAT === 1) {
  sql(`UPDATE users SET converting_since = '2026-11-14T00:00:00Z' WHERE id = '${userId}'`);
  check("format 2: the Worker saves records sealed into its own IndexedDB cache, reads and syncs them; locking and wiping delete it",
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
    $("#recovery-saved").click(); $("dialog[open] button.primary").click(); await calm(1500); return code;`);
  check("setting up shows a new recovery code, then the journal", [setupCode !== recoveryCode,
    await run(`for (let i = 0; i < 100 && !$("#tie-count"); i++) await wait(50); return $("#tie-count") !== null;`)], [true, true]);
  check("…and the key is wrapped for both again", await keysNow(), [true, true, true]);
  account.currentCode = setupCode ?? "";

  // The operator gives the account a new recovery code (someone locked out).
  const operatorCode = script("recovery-code.mjs", userId, "--quiet");
  check("after the operator's reset, the recovery wrap no longer matches the code", await keysNow(), [true, true, false]);
  await go("/", { unlock: false });
  const afterReset = await run(`
    $("#unlock-passkey").click(); await calm(3000);
    const shownCode = $("#recovery-code")?.textContent; const intro = $("dialog[open] p")?.textContent;
    $("#recovery-saved").click(); $("dialog[open] button.primary").click(); await calm(1200);
    for (let i = 0; i < 100 && !$("#tie-count"); i++) await wait(50);
    return [shownCode, intro, $("#tie-count") !== null];`);
  check("unlocking with the passkey then makes a new code, as the old one shouldn't keep working",
    [afterReset[0] !== operatorCode && /^([0-9A-Z]{4}-){7}[0-9A-Z]{4}$/.test(afterReset[0] ?? ""), afterReset[1], afterReset[2]],
    [true, "Your recovery code was replaced, so here's a new one that also unlocks your journal.", true]);
  check("…and the recovery wrap matches again", await keysNow(), [true, true, true]);
  account.currentCode = afterReset[0] ?? "";

  console.log("How long it stays unlocked");
  // An account from before "Stay unlocked for": asked once, after unlocking.
  sql(`UPDATE users SET unlock_minutes = NULL WHERE id = '${userId}'`);
  await go("/");
  await run("for (let i = 0; i < 30 && !$('#unlock-prompt-time'); i++) await wait(100);");
  check("an account that hasn't chosen is asked how long to stay unlocked, on 1 hour, saying it's in Settings", await run(`
    const d = $("dialog.unlock-prompt[open]");
    return [$("#unlock-prompt-heading")?.textContent, $("#unlock-prompt-time").value,
      [...$("#unlock-prompt-time").options].map((o) => o.textContent), d.querySelector(".hint").textContent, leakyFields()];`),
    ["Stay unlocked for longer", "60", ["10 minutes", "1 hour", "8 hours", "1 day"], "You can change this any time in Settings.", []]);
  await run(`$("#unlock-prompt-time").value = "480"; $("#unlock-prompt-save").click(); await calm(800);`);
  check("…saving the choice on the account", sql(`SELECT unlock_minutes FROM users WHERE id = '${userId}'`)[0]?.unlock_minutes, 480);
  await go("/");
  check("…and it isn't asked again", await run(`return $("#unlock-prompt-time") === null;`), true);
  check("Settings shows the choice under Notifications, and changes it at once", await run(`
    if (!$("dialog.menu-panel[open]")) await openMenu(); $(".menu-settings").click(); await calm(500);
    const label = $("label[for=settings-unlock]").textContent, before = $("#settings-unlock").value;
    $("#settings-unlock").value = "10"; $("#settings-unlock").dispatchEvent(new Event("change")); await calm(800);
    const message = $("#settings-message").textContent;
    $("#settings-title").closest("dialog").close(); await calm(300);
    return [label, before, message];`), ["Stay unlocked for", "480", ""]);
  check("…saved on the account", sql(`SELECT unlock_minutes FROM users WHERE id = '${userId}'`)[0]?.unlock_minutes, 10);

  // Locking by time, faked by moving the page's clock on (the check runs on
  // coming back to the page). Its open forms open again at the next unlock.
  // Further on each time: coming back to the page counts as use, at the
  // time the page then had.
  const lockByTime = `const realNow = Date.now; window.skipAhead = (window.skipAhead ?? 0) + 2 * 24 * 3600 * 1000;
    Date.now = () => realNow() + window.skipAhead;
    document.dispatchEvent(new Event("visibilitychange"));
    for (let i = 0; i < 50 && !$("#unlock-choose"); i++) await wait(100);
    await calm(300); Date.now = realNow; localStorage.removeItem("notonawa-last-use");
    return [$("#unlock-choose") !== null, document.querySelectorAll("dialog[open]").length];`;
  await run(`$("#add-tie").click(); await calm(600); set("#tie-title", "Kept through a lock"); set("#tie-tie_type", "floor");
    set("#tie-notes", "half-written notes");`);
  check("not used for longer than chosen, it locks, closing the tie form", await run(lockByTime), [true, 0]);
  check("…keeping nothing it was typed in on the server or in the browser's storage",
    await run(`return [await plainOnServer("half-written notes"), JSON.stringify({ ...localStorage }).includes("half-written")];`), [false, false]);
  await run(`$("#unlock-passkey").click(); for (let i = 0; i < 50 && !$("#tie-form"); i++) await wait(100); await calm(600);`);
  check("unlocking opens the tie form again as it was left, counting as changed", await run(`
    return [$("#tie-title")?.value, $("#tie-tie_type")?.value, $("#tie-notes")?.value, $("#tie-form-heading")?.textContent,
      $("#tie-save").getAttribute("aria-disabled")];`), ["Kept through a lock", "floor", "half-written notes", "Add a tie", "false"]);
  check("…closing it asks first", await run(`
    $("#tie-close").click(); await calm(300);
    const asked = [...document.querySelectorAll("dialog[open]")].at(-1)?.querySelector("h2")?.textContent;
    [...document.querySelectorAll("dialog[open] button")].find((b) => b.textContent === "Discard changes").click(); await calm(300);
    return [asked, $("#tie-form") === null];`), ["Discard your changes?", true]);

  // The poser over a new tie: both open again, the poser over the form.
  await run(`$("#add-tie").click(); await calm(600); set("#tie-title", "Posed through a lock");
    $("#tie-add-visual").click(); await calm(300); $("#tie-add-pose").click();
    for (let i = 0; i < 100 && !document.querySelector("dialog.pose-editor[open]"); i++) await wait(100);
    await calm(500);`);
  check("the poser locks too, closing with the form", await run(lockByTime), [true, 0]);
  await run(`$("#unlock-passkey").click();
    for (let i = 0; i < 100 && !document.querySelector("dialog.pose-editor[open]"); i++) await wait(100); await calm(800);`);
  check("unlocking opens the tie form, then the poser over it", await run(`
    const open = [...document.querySelectorAll("dialog[open]")];
    return [$("#tie-title")?.value, open.some((d) => d.id === "" && d.querySelector("#tie-form")), open.at(-1)?.classList.contains("pose-editor")];`),
    ["Posed through a lock", true, true]);
  check("…whose pose, saved, waits in the form's visuals", await run(`
    $("#pose-save").click(); await calm(800);
    return [document.querySelector("dialog.pose-editor[open]") === null, document.querySelectorAll("#tie-visuals .photo-tile").length];`), [true, 1]);
  await run(`$("#tie-close").click(); await calm(300);
    [...document.querySelectorAll("dialog[open] button")].find((b) => b.textContent === "Discard changes")?.click(); await calm(300);`);
  check("…and a form closed before the next lock isn't opened again", await run(`${lockByTime.replace(/return .*$/s, "")}
    $("#unlock-passkey").click(); for (let i = 0; i < 50 && $("#unlock-choose"); i++) await wait(100); await calm(800);
    return document.querySelectorAll("dialog[open]").length;`), 0);
  // People's dialog, part of the view: editing "Me".
  await go("/people");
  await run(`[...document.querySelectorAll("#list .name-button")][0].click(); await calm(500);
    set("#person-pronouns", "they/them"); set("#person-notes", "kept person notes");`);
  check("People's dialog locks too", await run(lockByTime), [true, 0]);
  await run(`$("#unlock-passkey").click(); for (let i = 0; i < 50 && !$("#person-dialog[open]"); i++) await wait(100); await calm(600);`);
  check("…and opens again editing the same person, as it was left", await run(`
    return [$("#person-dialog")?.open, $("#person-form-heading")?.textContent, $("#person-name").value, $("#person-pronouns").value,
      $("#person-notes").value, $("#person-self-badge").hidden, $("#form button[type=submit]").getAttribute("aria-disabled")];`),
    [true, "Edit person", "Me", "they/them", "kept person notes", false, "false"]);
  await run(`$("#person-dialog [data-cancel-edit]").click(); await calm(300);
    [...document.querySelectorAll("dialog[open] button")].find((b) => b.textContent === "Discard changes")?.click(); await calm(300);`);
  sql(`UPDATE users SET unlock_minutes = 60 WHERE id = '${userId}'`);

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
