// The walkthrough's people chunk. The People page.

import { FORMAT, check, freshAccount, go, run } from "../harness.mjs";

export default async function () {
  await freshAccount({ meDefault: true });
  console.log("People");
  await go("/people");
  check("nav marks the current page", await run(`return [...document.querySelectorAll("nav a.nav-tab")].map((a) => a.getAttribute("aria-label") + (a.getAttribute("aria-current") ? "*" : ""));`),
    ["Ties", "Plans", "Education", "People*", "Locations", "Calendar", "Analytics"]);
  check("the tabs are icons, all on one row with the menu at the right", await run(`
    const tabs = [...document.querySelectorAll("nav a.nav-tab")]; const menu = $(".nav-menu");
    const top = (el) => { const r = el.getBoundingClientRect(); return Math.round((r.top + r.bottom) / 2 / 4); };
    return [tabs.every((a) => a.querySelector("svg") && a.textContent.trim() === "" && a.title === a.getAttribute("aria-label")),
      new Set([...tabs, menu].map(top)).size, menu.getBoundingClientRect().right > $("nav").getBoundingClientRect().right - parseFloat(getComputedStyle($("nav")).paddingRight) - 4];`),
    [true, 1, true]);
  check("a new journal starts with 'Me'; add people from the + card, one with a default role", await run(`
    const first = [personNames(), personCard("Me"), !!document.querySelector(".name-title .badge")];
    const roles = [...$("#person-default_role").options].map((o) => o.text);
    $("#add-person").click(); await calm(300);
    const adding = [$("#person-dialog").open, $("#person-form-heading").textContent, personButtons(), $("#person-dialog button[type=submit]").textContent];
    set("#person-name", "Sam"); set("#person-pronouns", "they/them"); set("#person-default_role", "bottom"); await submit();
    const closed = !$("#person-dialog").open;
    $("#add-person").click(); await calm(300); set("#person-name", "Alex"); await submit();
    return [first, roles, adding, closed, personCard("Sam"), personNames()];`),
    [[["Me"], ["Me", null, null, false, [], 1], true], ["None", "Top", "Bottom", "Self tie", "Spotter", "Photographer"],
      [true, "Add a person", ["Close"], "Add person"], true, ["Sam", "they/them", "Bottom", false, [], 1], ["Me", "Alex", "Sam"]]);
  check("'This is me' is a badge just after the heading, only on my own profile, which can't be archived or deleted", await run(`
    $("#add-person").click(); await calm(300); const onAdd = $("#person-self-badge").hidden; $("[data-cancel-edit]").click(); await calm(200);
    await openPerson("Sam"); const onSam = [$("#person-self-badge").hidden, personButtons()]; $("[data-cancel-edit]").click(); await calm(200);
    await openPerson("Me"); const badge = $("#person-self-badge").getBoundingClientRect(), heading = $("#person-form-heading").getBoundingClientRect();
    const mid = (r) => (r.top + r.bottom) / 2;
    const onMe = [$("#person-self-badge").hidden, !$("[name=is_self]"), Math.abs(mid(badge) - mid(heading)) < 4,
      badge.left - heading.right >= 0 && badge.left - heading.right < 24, personButtons()];
    $("[data-cancel-edit]").click(); await calm(200);
    const me = (await store.listItems("people", false)).find((p) => p.is_self);
    const refusal = (promise) => promise.then(() => "saved", (err) => err.message);
    const refused = [await refusal(store.deleteItem("people", me.id)), await refusal(store.archiveItem("people", me.id))];
    return [onAdd, onSam, onMe, $("#person-dialog").open, refused];`),
    [true, [true, ["Delete person", "Archive person", "Close"]], [false, true, true, true, ["Share my profile", "Close"]], false,
      Array(2).fill("Your own profile can't be deleted or archived. You can rename it.")]);
  check("the + comes first on its card; Default then Educator (the cap after its box) sit above Name at the right, on Me and anyone else; Scene Name beside Name", await run(`
    const add = $("#add-person"), label = $("#add-person-label"), addCard = add.closest(".card");
    const plusFirst = [addCard.firstElementChild === add, add.getBoundingClientRect().left - addCard.getBoundingClientRect().left < 40,
      label.getBoundingClientRect().left - add.getBoundingClientRect().right < 24];
    const box = (el) => el.getBoundingClientRect();
    const layout = () => {
      const educator = $("[name=is_educator]").closest("label"), dflt = $("#person-default-flag");
      return [box(educator).right > box($("#person-scene")).right - 4, box(dflt).right <= box(educator).left,
        Math.abs(box(dflt).top - box(educator).top) < 3, box(educator).bottom <= box($("label[for=person-name]")).top,
        educator.querySelector("input").compareDocumentPosition(educator.querySelector("svg")) === Node.DOCUMENT_POSITION_FOLLOWING,
        Math.abs(box($("#person-name")).top - box($("#person-scene")).top) < 2, Math.abs(box($("#person-name")).width - box($("#person-scene")).width) < 2,
        $("label[for=person-scene]").textContent];
    };
    await openPerson("Me"); const me = [layout(), $("#person-is_default").checked]; $("[data-cancel-edit]").click(); await calm(200);
    await openPerson("Sam"); const sam = [layout(), $("#person-is_default").checked]; $("[data-cancel-edit]").click(); await calm(200);
    return [plusFirst, me, sam];`),
    [[true, true, true], [[true, true, true, true, true, true, true, "Scene Name"], true], [[true, true, true, true, true, true, true, "Scene Name"], false]]);
  check("pronouns and social names aren't capitalized as they're typed, a scene name starts with a capital; the platform's text is smaller", await run(`
    $("#add-person").click(); await calm(300); $("#person-add-alias").click();
    const caps = [$("#person-pronouns").autocapitalize, $(".alias-name").autocapitalize, $("#person-scene").autocapitalize];
    const smaller = parseFloat(getComputedStyle($(".alias-platform")).fontSize) < parseFloat(getComputedStyle($("#person-pronouns")).fontSize);
    $("[data-cancel-edit]").click(); await calm(200);
    return [caps, smaller];`), [["none", "none", "sentences"], true]);
  check("P15: tapping a name opens their details, with where they're based, educator and social names", await run(`
    await openPerson("Sam");
    const state = [$("#person-form-heading").textContent, $("#person-name").value, $("#person-dialog button[type=submit]").textContent,
      $("label[for=person-city]").textContent, $("label[for=person-state_province]").textContent, $("label[for=person-country]").textContent,
      $("#person-aliases-label").textContent];
    set("#person-notes", "Prefers floor work"); set("#person-city", "Seattle"); set("#person-state_province", "WA"); set("#person-country", "usa");
    set("#person-scene", "Sammy"); set("[name=is_educator]", true);
    for (let i = 0; i < 3; i++) $("#person-add-alias").click();
    const rows = [...document.querySelectorAll(".alias-row")];
    const platforms = [...rows[0].querySelector("select").options].map((o) => o.text);
    const fill = (row, platform, name) => { row.querySelector("select").value = platform; row.querySelector("input").value = name; };
    fill(rows[0], "fetlife", "knotsam"); fill(rows[1], "instagram", "@sam");
    const fields = leakyFields();
    await submit();
    const sam = (await store.listItems("people", "false")).find((p) => p.name === "Sam");
    const stored = [!(await plainOnServer("Seattle")), !(await plainOnServer("knotsam")), sam.is_educator];
    const samCard = personCard("Sam"); const notesShown = document.querySelector("#list").innerText.includes("Prefers floor work");
    await openPerson("Sam");
    const refilled = [[...document.querySelectorAll(".alias-row")].map((r) => r.querySelector("select").value + ":" + r.querySelector("input").value),
      $("#person-scene").value, $("#person-notes").value, [$("#person-city").value, $("#person-state_province").value, $("#person-country").value],
      $("[name=is_educator]").checked];
    $("[data-cancel-edit]").click(); await calm(200);
    return [state, platforms, fields, stored, samCard, notesShown, refilled];`),
    [["Edit person", "Sam", "Save changes", "Based in City", "State", "Country", "Aliases & Links"],
      ["FetLife", "Instagram", "X/Twitter", "Bluesky", "Discord", "Website", "Other"], [], [true, true, 1],
      ["Sam", "they/them", "Bottom", true, ["based in Seattle, WA, US", "Sammy · FetLife: knotsam · Instagram: @sam"], 1], false,
      [["fetlife:knotsam", "instagram:@sam"], "Sammy", "Prefers floor work", ["Seattle", "WA", "US"], true]]);
  check("a card's other names have their platform's logo instead of its name, no 'aka', each kept with its logo when the line wraps", await run(`
    const line = () => [...document.querySelectorAll(".name-button")].find((b) => b.textContent === "Sam").closest(".item").querySelector(".aka-line");
    const akas = [...line().querySelectorAll(".aka-item")];
    const shown = akas.map((i) => [i.querySelector("svg.platform-icon") ? 1 : 0, i.lastChild.textContent]);
    const icon = akas[1].querySelector("svg");
    // The logo in the accent, the names in the line's own grey.
    const accent = getComputedStyle(icon).color !== getComputedStyle(line()).color;
    // Narrow enough to wrap: the break comes before a logo, never between it and its name.
    const list = $("#list"); list.style.width = "190px"; await wait(50);
    const together = [...line().querySelectorAll(".aka-item")].every((i) => i.getClientRects().length === 1);
    const lines = new Set([...line().querySelectorAll(".aka-item svg")].map((s) => Math.round(s.getBoundingClientRect().top))).size;
    list.style.width = ""; await wait(50);
    return [shown, akas.map((i) => getComputedStyle(i).display), accent, together, lines > 1, line().textContent.startsWith("aka")];`),
    [[[0, "Sammy"], [1, "knotsam"], [1, "@sam"]], ["inline-block", "inline-block", "inline-block"], true, true, true, false]);
  check("with scene names first, the card's name is the scene name and the name comes first on the line under it; with only, the name isn't on the card", await run(`
    const sceneMode = async (label) => {
      await openMenu(); $(".menu-settings").click(); await calm(500);
      [...document.querySelectorAll("#settings-scene-names .setting-choice")].find((b) => b.textContent === label).click(); await calm(600);
      $(".settings-dialog .dialog-cancel").click(); await calm(500);
    };
    const akaOf = (name) => [...document.querySelectorAll(".name-button")].find((b) => b.textContent === name)?.closest(".item").querySelector(".aka-line")?.textContent ?? null;
    await sceneMode("First"); const first = akaOf("Sammy");
    await sceneMode("Only"); const only = akaOf("Sammy");
    await sceneMode("Last"); const last = akaOf("Sam");
    return [first, only, last];`),
    ["Sam · FetLife: knotsam · Instagram: @sam", "FetLife: knotsam · Instagram: @sam", "Sammy · FetLife: knotsam · Instagram: @sam"]);
  check("Aliases & Links' dropdown has each platform's logo before its name (a space for those without), the chosen one's too", await run(`
    await openPerson("Sam");
    const sel = $(".alias-row select");
    const opts = [...sel.options].map((o) => [o.querySelector("svg.platform-icon") ? "logo" : o.querySelector(".platform-icon") ? "space" : "none", o.text]);
    const shut = [getComputedStyle(sel).appearance, !!sel.querySelector("selectedcontent svg.platform-icon"), sel.querySelector("selectedcontent")?.textContent];
    $("[data-cancel-edit]").click(); await calm(200);
    return [opts, shut];`),
    [[["logo", "FetLife"], ["logo", "Instagram"], ["logo", "X/Twitter"], ["logo", "Bluesky"], ["logo", "Discord"], ["space", "Website"], ["space", "Other"]],
      ["base-select", true, "FetLife"]]);
  await run(`await store.saveItem("people", null, { name: "Toby", based_in: "Toronto, ON, Canada" }); return 1;`);
  await go("/people");
  check("someone saved with the old Based in has it split into City, State and Country (after unlocking, on either format)", await run(`
    const tobyCard = personCard("Toby");
    await openPerson("Toby"); const fields = [$("#person-city").value, $("#person-state_province").value, $("#person-country").value];
    $("[data-cancel-edit]").click(); await calm(200);
    const toby = (await store.listItems("people", "false")).find((p) => p.name === "Toby");
    await store.deleteItem("people", toby.id);
    return [tobyCard[4], fields, [toby.based_in ?? null, toby.city, toby.state_province, toby.country]];`),
    [["based in Toronto, ON, CA"], ["Toronto", "ON", "CA"], [null, "Toronto", "ON", "CA"]]);
  await go("/people");
  check("T46: a saved profile, website or Other's link has Open link after its box; Discord doesn't, and editing hides it; the card leaves the website off", await run(`
    await openPerson("Sam");
    for (let i = 0; i < 3; i++) $("#person-add-alias").click();
    const rows = [...document.querySelectorAll(".alias-row")];
    const fill = (row, platform, name) => { const s = row.querySelector("select"); s.value = platform; s.dispatchEvent(new Event("change")); row.querySelector("input").value = name; };
    const placeholders = ["website", "discord", "bluesky", "other"].map((p) => { fill(rows[2], p, ""); return rows[2].querySelector("input").placeholder; });
    fill(rows[2], "website", "sam.example/rope"); fill(rows[3], "discord", "sam#1"); fill(rows[4], "bluesky", "@sam");
    // Only the two saved before have one until it's saved.
    const unsaved = document.querySelectorAll(".alias-open").length;
    await submit();
    await openPerson("Sam");
    const links = [...document.querySelectorAll(".alias-row")].map((r) => r.querySelector(".alias-open")?.getAttribute("href") ?? null);
    const open = $(".alias-open");
    const safe = [open.target, open.rel, open.getAttribute("aria-label")];
    const box = (el) => el.getBoundingClientRect();
    const inBox = box(open).left >= box($(".alias-name")).right;
    // Narrower than the name box, with "Shibari Study"-length text still fitting.
    const narrow = box($(".alias-platform")).width < box($(".alias-name")).width;
    $(".alias-name").value = "otherhandle"; $(".alias-name").dispatchEvent(new Event("input"));
    const afterEdit = [!document.querySelector(".alias-row").querySelector(".alias-open"), document.querySelectorAll(".alias-open").length];
    $("[data-cancel-edit]").click(); await calm(200);
    // The card has the new handles, but not the website (only the dialog has it).
    const samLine = [...document.querySelectorAll(".name-button")].find((b) => b.textContent === "Sam").closest(".item").querySelector(".aka-line").textContent;
    return [placeholders, unsaved, links, safe, inBox, narrow, afterEdit, samLine];`),
    [["Website link", "Name or handle", "Name or handle", "Name, handle or link"], 2,
      ["https://fetlife.com/knotsam", "https://www.instagram.com/sam/", "https://sam.example/rope", null, "https://bsky.app/profile/sam.bsky.social"],
      ["_blank", "noopener noreferrer", "Open FetLife link"], true, true, [true, 3],
      "Sammy · FetLife: knotsam · Instagram: @sam · Discord: sam#1 · Bluesky: @sam"]);
  check("T46, P25: Open link never shows the address it goes to, and a card's other names link nowhere", await run(`
    await openPerson("Sam");
    const opens = [...document.querySelectorAll(".alias-open")];
    const hidden = opens.length > 0 && opens.every((a) => !a.textContent.includes(a.getAttribute("href")) && !/https?:|\\.com/.test(a.textContent));
    $("[data-cancel-edit]").click(); await calm(200);
    const line = [...document.querySelectorAll(".name-button")].find((b) => b.textContent === "Sam").closest(".item").querySelector(".aka-line");
    return [hidden, line.querySelector("a") === null];`), [true, true]);
  check("on my own profile only, a ? by Name says it's the name sharing suggests", await run(`
    await openPerson("Sam"); const onSam = $("#person-name-label .info-button").hidden; $("[data-cancel-edit]").click(); await calm(200);
    await openPerson("Me"); const button = $("#person-name-label .info-button");
    const shown = [button.hidden, $("#person-name-info").hidden]; button.click();
    const opened = [button.getAttribute("aria-expanded"), $("#person-name-info").hidden, $("#person-name-info").textContent];
    $("[data-cancel-edit]").click(); await calm(200);
    $("#add-person").click(); await calm(300); const onAdd = [button.hidden, $("#person-name-info").hidden]; $("[data-cancel-edit]").click(); await calm(200);
    return [onSam, shown, opened, onAdd];`),
    [true, [false, true], ["true", false, "This name will be the default name used when sharing your profile. You can always edit it in the share dialog."], [true, true]]);
  check("my profile has About me, apart from private notes; others' cards and a new person don't show it while empty", await run(`
    await openPerson("Me");
    const beside = (label, hint) => Math.abs(label.getBoundingClientRect().top - hint.getBoundingClientRect().top) < 6
      && hint.getBoundingClientRect().left > label.getBoundingClientRect().right;
    const shown = [$("#person-about-field").hidden, $("#person-about-label").textContent, $("#person-about-hint").textContent,
      $("#person-about").readOnly, $("label[for=person-notes]").textContent, $("#person-notes-hint").textContent,
      beside($("#person-about-label"), $("#person-about-hint")), beside($("label[for=person-notes]"), $("#person-notes-hint"))];
    set("#person-about", "Rigger, mostly floor"); await submit();
    const me = (await store.listItems("people", "false")).find((p) => p.is_self);
    await openPerson("Me"); const refilled = $("#person-about").value; $("[data-cancel-edit]").click(); await calm(200);
    await openPerson("Sam"); const onSam = $("#person-about-field").hidden; $("[data-cancel-edit]").click(); await calm(200);
    $("#add-person").click(); await calm(300); const onAdd = $("#person-about-field").hidden; $("[data-cancel-edit]").click(); await calm(200);
    return [shown, !(await plainOnServer("mostly floor")), refilled, onSam, onAdd, leakyFields()];`),
    [[false, "About me", "What a profile invite may optionally share.", false, "Private notes", "These are never shared.", true, true],
      true, "Rigger, mostly floor", true, true, []]);
  check("people: a search card (by name or alias) and sorts by name or date added (newest first to start), with me always on top", await run(`
    const box = $(".list-search"); const sort = (k) => $(".sort-button[data-sort=" + k + "]");
    const label = (k) => sort(k).getAttribute("aria-label");
    const search = async (q) => { box.value = q; box.dispatchEvent(new Event("input")); await wait(50); return personNames(); };
    const start = [personNames(), label("created"), label("name")];
    sort("name").click(); await wait(50); const az = [personNames(), label("name")];
    sort("name").click(); await wait(50); const za = [personNames(), label("name")];
    sort("created").click(); await wait(50); const back = label("created");
    const found = await search("SA"); const byAlias = await search("KNOT"); const none = [await search("zz"), $("#list .empty")?.textContent];
    await search("");
    return [start, az, za, back, found, byAlias, none, box.closest(".card").id, $("#people-search").previousElementSibling.classList.contains("add-card"), leakyFields()];`),
    [[["Me", "Alex", "Sam"], "Sorted newest first", "Sort by name"], [["Me", "Alex", "Sam"], "Sorted A to Z"],
      [["Me", "Sam", "Alex"], "Sorted Z to A"], "Sorted newest first", ["Sam"], ["Sam"], [[], "No matches."], "people-search", true, []]);
  check("archiving from the dialog closes it and hides them from the list", await run(`
    await openPerson("Alex"); $("#person-dialog [aria-label='Archive person']").click(); await calm(800);
    return [$("#person-dialog").open, personNames()];`), [false, ["Me", "Sam"]]);
  check("an archived person's dialog offers Restore", await run(`
    set("#show-archived", true); await calm(600); const names = personNames();
    await openPerson("Alex"); const buttons = personButtons(); $("[data-cancel-edit]").click(); await calm(200);
    return [names, buttons];`), [["Alex"], ["Delete person", "Restore person", "Close"]]);
  check("tapping a person's row, not just their name, opens them", await run(`
    $("#list .item").click(); await calm(500);
    const opened = [$("#person-dialog").open, $("#person-name").value, personButtons()];
    $("[data-cancel-edit]").click(); await calm(200);
    return opened;`), [true, "Alex", ["Delete person", "Restore person", "Close"]]);

  // Until profile invites are built, only an import puts About on someone
  // else's card: this adds one through the API, as an import would.
  await run(`
    await store.saveItem("people", null, { name: "Robin", about: "Teaches on weekends" });`);
  await go("/people");
  check("someone else's About shows as theirs, read-only", await run(`
    await openPerson("Robin");
    const shown = [$("#person-about-field").hidden, $("#person-about-label").textContent, $("#person-about").readOnly, $("#person-about").value];
    $("[data-cancel-edit]").click(); await calm(200);
    return shown;`), [false, "About them", true, "Teaches on weekends"]);

  // A connected account's profile update (format 2: format 1's connections
  // send none). Seeded as a contact on Robin with one waiting; contacts
  // between two accounts for real are the contacts chunk's (proven: its key confirmed, as an update shows only then).
  if (FORMAT === 2) {
    await run(`
      const { records, save } = await import("/js/store/v2/journal.js");
      const robin = records("person").find((p) => p.body.name === "Robin");
      const now = new Date().toISOString().replace(/\\.\\d+Z$/, "Z");
      await save({ writes: [{ kind: "contact", id: crypto.randomUUID(), body: { state: "active", invited: false, answered: true,
        person_id: robin.id, name: "Robin", pair_key: "p".repeat(43), sent: 0, received: 1, fields: {}, proven: true, created_at: now, updated_at: now,
        pending_profile: { v: 1, name: "Robin B", pronouns: "they/them", about: "Teaches on Sundays" } } }] });`);
    await go("/people");
    check("an update from their account marks the card, and their dialog offers to review it", await run(`
      const badge = [...document.querySelectorAll("#list .item")].map((i) => [i.querySelector(".name-button").textContent,
        i.querySelector(".update-badge")?.textContent ?? null]).find(([name]) => name === "Robin");
      await openPerson("Robin");
      const offered = [$("#person-linked").hidden, $("#person-update-badge").hidden, $("#person-update-badge").textContent];
      return [badge, offered];`), [["Robin", "Updates available"], [false, false, "Updates available"]]);
    check("reviewing shows what they share now, field by field, and Save puts what I chose on the card", await run(`
      $("#person-update-badge").click(); await calm(400);
      const shown = [$("#update-heading").textContent, $("#update-name").textContent,
        [...document.querySelectorAll(".profile-update .merge-field legend")].map((l) => l.textContent), $("#update-about-note").textContent,
        leakyFields()];
      document.querySelector('input[name="update-name"][value="mine"]').click();
      $("#update-save").click(); for (let i = 0; i < 50 && $(".profile-update"); i++) await wait(100);
      await calm(500);
      await openPerson("Robin");
      const onCard = [$("#person-name").value, $("#person-pronouns").value, $("#person-about").value, $("#person-update-badge").hidden];
      $("[data-cancel-edit]").click(); await calm(200);
      const badge = [...document.querySelectorAll("#list .update-badge")].length;
      return [shown, onCard, badge];`),
    [["Updated info from Robin", "Robin B", ["Name", "Pronouns"], "Their About replaces what's in About them on the card.", []],
      ["Robin", "they/them", "Teaches on Sundays", true], 0]);
  }
}
