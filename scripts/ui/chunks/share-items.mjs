// The walkthrough's share-items chunk: one account shares a tie, a plan and
// a workshop (Share in each one's dialog: what to tick, the name to show
// for me, the code), and a second adds them (/open): who's who (Me, one of
// my people, or a new person even when one of mine has the name), which of
// my locations and plans the tie's are, its drawing and photo, and one that
// looks like it's already in the journal, added again as another copy. The
// photo comes out with an invisible mark, logged, that a screenshot keeps.

import { check, freshAccount, go, loadPage, run, send, sql } from "../harness.mjs";
import { seedJournal, seedTie } from "../seed.mjs";
import { decodeMark } from "../../mark/decode.mjs";
import { markIdHex, openMarkRecord } from "../../../public/js/crypto/mark.js";
import { openSeedFile, LOCALHOST_PASSPHRASE } from "../../escrow-lib.mjs";
import { readFileSync } from "node:fs";

// Opens a share's link in a fresh load of the page (see shares.mjs).
async function openLink(/** @type {string} */ link) {
  await loadPage("/signin");
  await go(link);
}

// Makes the share from the Share dialog that's open, leaving its link (the
// path from /open on) in \`link\`.
const MAKE = (/** @type {Record<string, string | boolean>} */ choices) => `
  for (let i = 0; i < 50 && !$("#share-item-make"); i++) await wait(100);
  if ($("#share-item-link-part").hidden) $("#share-item-to-link").click();
  ${Object.entries(choices).map(([sel, v]) => `set(${JSON.stringify(sel)}, ${JSON.stringify(v)});`).join(" ")}
  $("#share-item-make").click();
  for (let i = 0; i < 50 && !$("#share-code-link"); i++) await wait(100);
  const full = $("#share-code-link")?.value ?? "";
  const link = full.slice(full.indexOf("/open"));
  $("#share-code-done").click(); await calm(200);`;

// Waits for /open to show what was shared, or say why not.
const OPENED = `for (let i = 0; i < 80 && !$("#open-item") && !$("#open-said"); i++) await wait(100);`;
// Clicks Add to my journal and waits for it to be added or to say why not.
const ADD = `$("#open-add").click();
  for (let i = 0; i < 80 && !$("#open-done") && !$("#open-add-copy") && !$("#open-message.error"); i++) await wait(100);`;

export default async function () {
  await freshAccount();
  console.log("Sharing ties, plans and workshops");
  const ids = await seedJournal();
  const tieId = await seedTie(ids);
  await run(`
    await store.addDrawing({ tie_id: ${JSON.stringify(tieId)} }, { data: { v: 1, strokes: [{ c: "red", w: 2, p: [10, 20, 30, 40] }] }, caption: "The wrap" });
    // A photo, drawn here (as photo-prep.js would leave one) and uploaded:
    // large enough, and with enough in it, for its mark to read back.
    const canvas = new OffscreenCanvas(900, 600);
    const g = canvas.getContext("2d");
    const light = g.createLinearGradient(0, 0, 900, 600);
    light.addColorStop(0, "#c33"); light.addColorStop(1, "#fd9");
    g.fillStyle = light; g.fillRect(0, 0, 900, 600);
    for (let i = 0; i < 12; i++) {
      g.fillStyle = "hsl(" + i * 30 + " 50% " + (30 + i * 4) + "%)";
      g.beginPath(); g.arc(80 + i * 70, 150 + (i % 4) * 100, 40 + (i % 3) * 25, 0, 7); g.fill();
    }
    const full = await (await canvas.convertToBlob({ type: "image/jpeg" })).arrayBuffer();
    const { uploadPhoto } = await import("/js/store/index.js");
    await uploadPhoto({ item: { tie_id: ${JSON.stringify(tieId)} }, prepared: { thumb: full.slice(0), full, mime: "image/jpeg" }, caption: "Front" });
    // Its cost and event link are sealed, as the form seals them.
    await store.saveWorkshop(null, ({ title: "Floor intensive", start_date: "2026-03-01", end_date: "2026-03-02",
      cost: "EUR 180.00", event_url: "https://example.com/floor-intensive",
      educators: [{ person_id: ${JSON.stringify(ids.sam)}, role: "top" }], participants: [{ person_id: ${JSON.stringify(ids.me)}, role: "bottom" }] }));`);

  await go("/");
  check("a saved tie has Share; its dialog ticks everything it has, photos too (saying nothing of my 1 GB), asks the name to show for me, and explains behind ?s", await run(`
    for (let i = 0; i < 50 && !$(".tie-card"); i++) await wait(100);
    $(".tie-card .tie-date").click();
    for (let i = 0; i < 50 && !$("#tie-share"); i++) await wait(100);
    $("#tie-share").click();
    for (let i = 0; i < 50 && !$("#share-item-make"); i++) await wait(100);
    const fields = [...document.querySelectorAll(".share-item .share-field")].map((l) => [l.innerText, l.querySelector("input").checked]);
    const tips = [...document.querySelectorAll(".share-item .info-text")].map((t) => [t.id, t.hidden]);
    $("[aria-controls=share-item-my-name-info]").click();
    const nameTip = $("#share-item-my-name-info").hidden ? null : $("#share-item-my-name-info").textContent;
    return [fields, $("#share-item-my-name").value, $("label[for=share-item-my-name]").textContent, $("#share-item-always").textContent,
      tips, nameTip, document.querySelectorAll(".share-item p.hint").length, document.querySelector(".share-item").innerText.includes("1 GB"),
      $("#share-item-expires").value, $("#share-item-uses").value, leakyFields(), ways()];
    function ways() {
      // How to share it, below what to share: the link's choices only once Share with link is chosen.
      const before = [[...document.querySelectorAll(".share-ways button")].map((b) => b.textContent), $("#share-item-link-part").hidden,
        $("#share-item-connection-part").hidden];
      $("#share-item-to-link").click();
      return [...before, $("#share-item-link-part").hidden, $("#share-item-to-link").getAttribute("aria-pressed")];
    }`),
  [[["Title: Floor session", true], ["Mins: 45", true], ["Location: Studio", true], ["Plans: Hip harness", true],
    ["People and their roles: you (top), Sam (bottom)", true], ["How did it go?: 4/5", true], ["Notes", true],
    ["Album link", true], ["Drawings and poses: 1 drawing", true], ["Photos and videos: 1 photo", true], ["Tags: Futomomo", true]],
  "", "Your profile name", "Share date and type and…",
  [["share-item-intro", true], ["share-item-my-name-info", true], ["share-item-label-info", true]],
  "The name shared for the 'Me' rows on this tie.", 0,
  false, "7d", "one", [],
  [["Send to connection", "Share with link"], true, true, false, "true"]]);
  check("T27: it needs a name for me while people are shared", await run(`
    set("#share-item-label", "For Sam"); $("#share-item-make").click(); await calm(500);
    return $("#share-item-status").textContent;`), "Couldn't share it: Type the name to show for you.");
  const tieLink = await run(`${MAKE({ "#share-item-my-name": "Jude", "#share-item-album_url": false, "#share-item-uses": "any" })}
    return link;`);
  check("making it shows its code", /^\/open#[\w-]{22}\.[\w-]{43}$/.test(tieLink), true);
  await run(`[...document.querySelectorAll("dialog[open] .dialog-cancel")].pop()?.click(); await calm(300);`);

  await go("/plans");
  const planLink = await run(`
    for (let i = 0; i < 50 && !$(".plan-card"); i++) await wait(100);
    [...document.querySelectorAll(".plan-card")].find((c) => c.querySelector(".tie-title").innerText === "Hip harness").querySelector(".tie-place").click();
    await calm(400); $("#plan-share").click();
    for (let i = 0; i < 50 && !$("#share-item-make"); i++) await wait(100);
    const legend = [$("#share-item-always").textContent, !!$("#share-item-my-name")];
    ${MAKE({ "#share-item-label": "Plan for Sam" })}
    $("[data-cancel-edit]").click(); await calm(200);
    return [legend, link];`);
  check("a plan's Share says its title is always shared, and asks no name (it has no people)", planLink[0], ["Share title and…", false]);

  await go("/education");
  const workshopLink = await run(`
    for (let i = 0; i < 50 && !$(".workshop-card"); i++) await wait(100);
    $(".workshop-card .tie-title").click(); await calm(1000);
    $("#workshop-share").click();
    for (let i = 0; i < 50 && !$("#share-item-make"); i++) await wait(100);
    const people = [...document.querySelectorAll(".share-item .share-field")].find((l) => l.innerText.startsWith("Educators"))?.innerText;
    const field = (key) => [$("#share-item-" + key)?.closest(".share-field").innerText, $("#share-item-" + key)?.checked];
    const money = [field("event_url"), field("cost")];
    ${MAKE({ "#share-item-my-name": "Jude", "#share-item-label": "Workshop" })}
    [...document.querySelectorAll("dialog[open] .dialog-cancel")].pop()?.click(); await calm(200);
    return [people, link, money];`);
  check("a workshop's Share lists its educators and participants", workshopLink[0],
    "Educators and people, with their roles: Sam (top), you (bottom)");
  check("…and offers its event link and its cost, both ticked", workshopLink[2],
    [["Event link", true], ["Cost: €180", true]]);
  await go("/data");
  check("Shared by me lists them by kind", await run(`
    for (let i = 0; i < 30 && document.querySelectorAll(".share-row").length < 3; i++) await wait(100);
    return [...document.querySelectorAll(".share-row .share-type")].map((m) => m.textContent);`),
  ["Workshop", "Plan", "Tie"]);

  // Someone else adds them: Sam, who has a different Jude, and a Studio.
  await freshAccount();
  const mine = await run(`
    const jude = await store.saveItem("people", null, { name: "Jude" });
    const studio = await store.saveItem("locations", null, { name: "Studio" });
    return { jude, studio };`);
  await openLink(tieLink);
  check("the tie's preview shows what was ticked (not the album link) with its photo's thumbnail, and the key gone from the address", await run(`
    ${OPENED}
    for (let i = 0; i < 50 && !$("#open-thumbs img"); i++) await wait(100);
    return [location.pathname + location.hash, $("#open-title")?.textContent, $("#open-place")?.textContent, $("#open-plans")?.textContent,
      $("#open-people")?.textContent, $("#open-notes")?.textContent, $("#open-visuals")?.textContent,
      $("#open-thumbs img")?.src.startsWith("blob:"), $("#open-thumbs figcaption")?.textContent,
      document.body.innerText.includes("Open album"), leakyFields()];`),
  ["/open", "Floor session", "At Studio", "Plans: Hip harness", "With: Jude (top), Sam (bottom)", "Smooth transitions", "1 photo, 1 drawing",
    true, "Front", false, []]);
  check("each person, the location and the plan start from a suggestion: names that match mine, else new", await run(`
    const label = (i) => $("label[for=open-person-" + i + "]").innerText;
    return [label(0), $("#open-person-0").value, label(1), $("#open-person-1").value, $("#open-person-1-name").hidden,
      $("#open-person-1-name").value, $("#open-location").value, $("#open-plan-0").value];`),
  ["Jude Top · shared this", `person:${mine.jude}`, "Sam Bottom", "new", false, "Sam", mine.studio, "new"]);
  check("two people can't both be me", await run(`
    set("#open-person-0", "me"); set("#open-person-1", "me"); $("#open-add").click(); await calm(300);
    return $("#open-message").textContent;`), "Jude and Sam can't both be you: someone is on a tie once.");
  check("adding it with Sam as Me and Jude as a new person saves the tie, linked to my journal, its photo and its drawing, in order", await run(`
    set("#open-person-0", "new"); set("#open-person-1", "me");
    ${ADD}
    const said = [$("#open-done")?.textContent, $("#open-to-view")?.getAttribute("href")];
    const [tie] = (await store.findTies({})).ties;
    const people = await store.listItems("people", "false");
    const drawings = await store.listDrawings({ tie_id: tie.id });
    const media = await store.listMedia({ tie_id: tie.id });
    const photo = media[0] && new Uint8Array(await store.openMediaPart(media[0], "full"));
    const photos = media.map((m) => [m.kind, m.mime, m.caption, m.position < drawings[0].position]);
    const roleOf = (p) => (p.is_self ? "Me" : p.id === ${JSON.stringify(mine.jude)} ? "my Jude" : p.name) + " " ;
    return [said, tie.title, tie.tie_type, tie.duration_minutes, tie.success_rating, tie.notes, tie.album_url, tie.location_id, tie.tags,
      tie.plans.map((p) => p.plan_title),
      tie.participants.map((p) => roleOf(people.find((x) => x.id === p.person_id)) + p.role).sort(),
      people.filter((p) => p.name === "Jude").length, drawings.map((d) => [d.data.strokes.length, d.caption]),
      photos, photo?.[0] === 0xff && photo?.[1] === 0xd8];`),
  [["The tie is in your journal.", "/"], "Floor session", "floor", 45, 4, "Smooth transitions", null, mine.studio, ["Futomomo"], ["Hip harness"],
    ["Jude top", "Me bottom"], 2, [[1, "The wrap"]], [["photo", "image/jpeg", "Front", false]], true]);

  // A screenshot of the added photo, shown at 70 %, holds its mark: logged,
  // and opened with the offline key (the localhost one) to this account and
  // this share's file.
  const shown = await run(`
    const [tie] = (await store.findTies({})).ties;
    const [photo] = await store.listMedia({ tie_id: tie.id });
    const img = document.createElement("img");
    img.src = URL.createObjectURL(new Blob([await store.openMediaPart(photo, "full")], { type: "image/jpeg" }));
    await img.decode();
    img.style.width = Math.round(img.naturalWidth * 0.7) + "px";
    img.style.position = "fixed"; img.style.left = "0"; img.style.top = "0"; img.style.zIndex = "99999";
    document.body.append(img);
    await wait(100);
    return { width: img.width, height: img.height };`);
  const shot = await send("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, ...shown, scale: 1 } });
  const pixels = await run(`
    const png = Uint8Array.from(atob("${shot.result.data}"), (c) => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([png], { type: "image/png" }));
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const g = canvas.getContext("2d"); g.drawImage(bitmap, 0, 0);
    const data = g.getImageData(0, 0, bitmap.width, bitmap.height).data;
    let text = "";
    for (let i = 0; i < data.length; i += 0x8000) text += String.fromCharCode(...data.subarray(i, i + 0x8000));
    document.querySelector("body > img:last-child")?.remove();
    return { width: bitmap.width, height: bitmap.height, data: btoa(text) };`);
  const found = decodeMark({ ...pixels, data: new Uint8ClampedArray(Buffer.from(pixels.data, "base64")) });
  const markId = found ? markIdHex(found.id) : "";
  const [logged] = markId ? sql(`SELECT sealed FROM marks WHERE id = '${markId}'`) : [];
  const seed = await openSeedFile(readFileSync(new URL("../../mark/localhost.enc", import.meta.url)), LOCALHOST_PASSPHRASE);
  const record = logged ? await openMarkRecord(logged.sealed, markId, seed) : null;
  const [newest] = sql("SELECT id FROM users ORDER BY created_at DESC, rowid DESC LIMIT 1");
  check("P30: a screenshot of the added photo holds its mark, logged, which opens offline to this account and this share",
    [Boolean(found), Boolean(logged), record?.user === newest.id, record?.share === tieLink.slice(6, 28)],
    [true, true, true, true]);

  // With the mark log out of order, the shared photo does not open: a mark
  // that the log does not hold is no use. The table comes back after.
  const marksBefore = sql("SELECT count(*) AS n FROM marks")[0].n;
  sql("ALTER TABLE marks RENAME TO marks_off");
  try {
    await openLink(tieLink);
    check("T55: when the mark log refuses, the shared photo does not open, and no mark is logged", await run(`
      ${OPENED}
      await calm(3000);
      return [$("#open-title")?.textContent, document.querySelectorAll("#open-thumbs .photo-thumb").length, document.querySelectorAll("#open-thumbs img").length];`),
    ["Floor session", 1, 0]);
  } finally {
    sql("ALTER TABLE marks_off RENAME TO marks");
  }
  check("…and the log holds no new row", sql("SELECT count(*) AS n FROM marks")[0].n, marksBefore);

  // The same tie again, all from my journal now: it looks like it's there already.
  const newJude = await run(`return (await store.listItems("people", "false")).find((p) => p.name === "Jude" && p.id !== ${JSON.stringify(mine.jude)}).id;`);
  await openLink(tieLink);
  check("adding the same tie again says it looks like it's already there, and Add another copy adds it", await run(`
    ${OPENED}
    set("#open-person-0", "person:${newJude}"); set("#open-person-1", "me");
    const plan = $("#open-plan-0").selectedOptions[0].text;
    ${ADD}
    const said = [$("#open-message").textContent, !!$("#open-add-copy"), plan];
    $("#open-add-copy").click(); for (let i = 0; i < 80 && !$("#open-done"); i++) await wait(100);
    const total = (await store.findTies({})).total;
    return [said, $("#open-done")?.textContent, total];`),
  [["This tie looks like one already in your journal.", true, "Hip harness"], "The tie is in your journal.", 2]);

  await openLink(planLink[1]);
  check("a shared plan matching one of mine says so too, and adds another copy with its type and difficulty", await run(`
    ${OPENED}
    const shown = [$("#open-title").textContent, $("#open-when").textContent];
    ${ADD}
    const asked = $("#open-message").textContent;
    $("#open-add-copy").click(); for (let i = 0; i < 80 && !$("#open-done"); i++) await wait(100);
    const plans = (await store.listItems("plans", "false")).filter((p) => p.title === "Hip harness");
    return [shown, asked, $("#open-done")?.textContent, plans.map((p) => [p.plan_type, p.est_difficulty]).sort()];`),
  [["Hip harness", "Harness"], "This plan looks like one already in your journal.", "The plan is in your journal.",
    [["harness", 3], ["idea", null]]]);

  await openLink(workshopLink[1]);
  check("a shared workshop asks about its educators and participants, and saves them as chosen", await run(`
    ${OPENED}
    const shown = [$("#open-when").textContent, $("#open-educators").textContent, $("#open-people").textContent,
      $("label[for=open-person-0]").innerText, $("label[for=open-person-1]").innerText,
      $("#open-cost").textContent, $("#open-event a").getAttribute("href")];
    set("#open-person-0", "me"); set("#open-person-1", "person:${newJude}");
    ${ADD}
    const [w] = await store.listWorkshops();
    // Opened already (format 1's store opens them; format 2's never sealed them apart).
    const opened = w;
    const me = (await store.listItems("people", "false")).find((p) => p.is_self).id;
    return [shown, $("#open-done")?.textContent, w.title,
      w.educators.map((p) => [p.person_id === me ? "me" : p.person_name, p.role]), w.participants.map((p) => [p.person_name, p.role]),
      [!(await plainOnServer("EUR 180")), !(await plainOnServer("floor-intensive")), opened.cost, opened.event_url]];`),
  [["Mar 1 – 2, 2026", "Educators: Sam (top)", "People: Jude (bottom)",
    "Sam Top · educator", "Jude Bottom · participant · shared this", "Cost: €180", "https://example.com/floor-intensive"],
  "The workshop is in your journal.", "Floor intensive", [["me", "top"]], [["Jude", "bottom"]],
  [true, true, "EUR 180.00", "https://example.com/floor-intensive"]]);
}
