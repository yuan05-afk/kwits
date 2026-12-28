import test from "node:test";
import assert from "node:assert/strict";
import { openSlip } from "../../core/slips.js";
import { findWayOut, onStreet, openKwits, padSays, sample } from "./help.mjs";

const keys = sample("sample-keys.json");
const publicKeys = Object.fromEntries(Object.entries(keys.stalls).map(([id, pair]) => [id, pair.publicKey]));
const press = (page, name) => page.getByRole("button", { name, exact: typeof name === "string" }).click();
const debts = (page) => page.evaluate(() => window.__kwits.table.debts().map((debt) => [debt.from, debt.to, debt.centavos]).sort());

test("a slow AI: the page says so, stays usable and still finishes", () => onStreet({ slow: 2600 }, async (page, street) => {
  await openKwits(page, street);
  await press(page, "Find a way out");
  await press(page, /Ask all/);
  await page.getByText("Some AI models need up to 90 seconds").waitFor({ timeout: 25000 });
  assert.equal(await page.getByRole("radio", { name: "Rey's Talyer" }).isDisabled(), true);
  await padSays(page, /41,200/);
}));

test("keyboard only, from start to receipt", () => onStreet({}, async (page, street) => {
  await openKwits(page, street);
  const tabTo = async (name) => {
    for (let index = 0; index < 60; index++) {
      const now = await page.evaluate(() => document.activeElement?.innerText || document.activeElement?.value || "");
      if (now.trim() === name) return;
      await page.keyboard.press("Tab");
    }
    assert.fail(`Tab never reached "${name}"`);
  };
  await tabTo("Find a way out"); await page.keyboard.press("Enter");
  await page.getByRole("dialog").waitFor();
  await tabTo("Ask all four"); await page.keyboard.press("Enter");
  await padSays(page, /can go/);
  assert.equal(await page.evaluate(() => document.activeElement.id), "pad", "focus moves to the result");
  await tabTo("Yes, cancel it"); await page.keyboard.press("Space");
  await padSays(page, /You said yes/);
  await tabTo("Let the others say yes"); await page.keyboard.press("Enter");
  await padSays(page, /debt gone/);
  await tabTo("Download my signed receipt");
}));

test("fits phones, tablets and wide screens, with every closed part opened", () => onStreet({}, async (page, street) => {
  for (const width of [320, 390, 768, 1024, 1920]) {
    await page.setViewportSize({ width, height: 800 });
    for (const [site, path] of [["kwits", "/"], ["kwits", "/how.html"], ["kwits", "/privacy.html"], ["koryente", "/"]]) {
      await page.goto(street.sites[site] + path);
      await page.waitForTimeout(900);
      if (site === "koryente") { await press(page, "Read my notebook"); await page.getByRole("button", { name: "Seal my slip" }).waitFor(); }
      await page.evaluate(() => { for (const part of document.querySelectorAll("details")) part.open = true; });
      const wide = await page.evaluate(() => [...document.querySelectorAll("body *")].filter((node) => !node.closest("svg, .square") && node.getBoundingClientRect().right > document.documentElement.clientWidth + 1).slice(0, 3).map((node) => node.className || node.tagName));
      assert.deepEqual(wide, [], `${site}${path} at ${width}`);
      const small = await page.evaluate(() => [...document.querySelectorAll("button")].filter((node) => node.offsetParent && node.getBoundingClientRect().height < 43).map((node) => node.innerText));
      assert.deepEqual(small, [], `small buttons on ${site}${path} at ${width}`);
    }
  }
}));

test("an owner reads a notebook, checks the rows and seals a slip that opens", () => onStreet({}, async (page, street) => {
  await page.goto(street.sites.reys_talyer);
  await press(page, "Read my notebook");
  await page.getByRole("button", { name: "Seal my slip" }).waitFor();
  assert.equal(await page.locator("#draft li").count() >= 4, true);
  await press(page, "Seal my slip");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Download slip.json" }).click()]);
  const slip = JSON.parse(await (await import("node:fs/promises")).readFile(await download.path(), "utf8"));
  const opened = await openSlip(slip, { stall: "reys_talyer", publicKey: publicKeys.reys_talyer, streetKey: keys.streetKey });
  assert.deepEqual(opened.debts.map((debt) => debt.centavos).sort(), [1030000, 450000, 680000]);
}));

test("a link with a key in it is cleaned and the key is not used", () => onStreet({}, async (page, street) => {
  await openKwits(page, street, "/?key=sk-test-from-a-link&x=1");
  assert.equal(page.url(), `${street.sites.kwits}/?x=1`);
  assert.equal(await page.evaluate(() => window.__kwits.assistant.isSample), true);
}));

test("eight visitors at once each get their own street", () => onStreet({}, async (page, street) => {
  const pages = await Promise.all(Array.from({ length: 8 }, async () => (await page.context().browser().newContext({ reducedMotion: "reduce" })).newPage()));
  await Promise.all(pages.map(async (visitor, index) => {
    await findWayOut(visitor, street);
    if (index % 2) { await press(visitor, "No"); await padSays(visitor, /You said no/); } else { await press(visitor, "Yes, cancel it"); await press(visitor, "Let the others say yes"); await padSays(visitor, /debt gone/); }
  }));
}));

test("on a real street an owner needs their own key file, and can play only their own stall", () => onStreet({}, async (page, street) => {
  // The street comes with the page. Change it before the page's own code reads it.
  await page.addInitScript(() => document.addEventListener("readystatechange", () => {
    const place = document.getElementById("street-data");
    if (document.readyState !== "interactive" || !place) return;
    const { streetKey, sampleKeys, ...real } = JSON.parse(place.textContent);
    place.firstChild.data = JSON.stringify({ ...real, sample: false });
  }));
  await openKwits(page, street);
  assert.equal(await page.getByRole("radio", { name: "Rey's Talyer" }).isDisabled(), true);
  await press(page, "Find a way out");
  await page.getByText("Open your shop key file first.").waitFor();
  const open = (file) => page.getByLabel("Open your shop key file").setInputFiles({ name: "k.json", mimeType: "application/json", buffer: Buffer.from(typeof file === "string" ? file : JSON.stringify(file)) });
  await open("not json");
  await page.getByText("That is not a shop key file.").waitFor();
  await open({ stall: "reys_talyer", streetKey: keys.streetKey, privateKey: keys.stalls.koryente.privateKey });
  await page.getByText("That key does not belong to this shop").waitFor();
  await open({ stall: "reys_talyer", streetKey: keys.streetKey, privateKey: keys.stalls.reys_talyer.privateKey });
  await press(page, "Open my slip");
  await page.locator("#slip").getByText("₱11,300").waitFor();
  await press(page, "Find a way out");
  await press(page, /Ask all/);
  await padSays(page, /can go/);
  await press(page, "Yes, cancel it");
  await padSays(page, /You said yes/);
  assert.equal(await page.getByRole("button", { name: "Let the others say yes" }).count(), 0);
  await press(page, "Pass the note as a link");
  assert.match(await page.getByLabel("Link with the note").inputValue(), /#note=/);
}));

test("the server never sends a file from outside a site's folder", () => onStreet({}, async (page, street) => {
  const { request } = await import("node:http");
  const status = (path) => new Promise((done) => request({ host: "localhost", port: new URL(street.sites.nenas_panaderya).port, path }, (answer) => { answer.resume(); done(answer.statusCode); }).end());
  for (const path of ["/../kwits/street.json", "/..%2fkwits%2fstreet.json", "/%2e%2e/%2e%2e/%2e%2e/package.json", "/..%5c..%5c..%5cpackage.json", "/%"]) assert.equal(await status(path), 404, path);
  assert.equal(await status("/shop.json"), 200);
  assert.ok(street.sites.kwits);
}));

test("a new Stall Kit shop, with no sample script, passes the official checker", async () => {
  const { mkdtempSync, rmSync } = await import("node:fs");
  const { createServer } = await import("node:http");
  const { spawn } = await import("node:child_process");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { makeStall } = await import("../../stall-kit/make-stall.mjs");
  const { sendFile } = await import("../../scripts/serve.mjs");
  const out = mkdtempSync(join(tmpdir(), "stall-"));
  makeStall({ id: "kit_check", name: "Kit Check Store", trade: "Sari-sari store", line: "Open late.", hours: "6 to 10", sells: ["Rice"] }, { out, kwits: "https://kwits.example" });
  const server = createServer((request, response) => sendFile(out, new URL(request.url, "http://x").pathname, request, response));
  try {
    await new Promise((ready) => server.listen(4118, "localhost", ready));
    const text = await new Promise((done) => { let all = ""; const child = spawn(process.execPath, ["vendor/agentic-web/conformance/check_site.mjs", "http://localhost:4118/", "--local-site"]); child.stdout.on("data", (part) => { all += part; }); child.on("close", () => done(all)); });
    assert.match(text, /Result: PASS/);
  } finally { server.closeAllConnections(); server.close(); rmSync(out, { recursive: true, force: true }); }
});

/** Words on words: every visible text on the page is compared with every other one. */
const textOnText = (page) => page.evaluate(() => {
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const all = [];
  while (walk.nextNode()) {
    const node = walk.currentNode;
    const parent = node.parentElement;
    if (!node.data.trim() || parent.closest(".bar, .skip, .who, script, option, textarea") || !parent.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const words = document.createRange();
    words.selectNodeContents(node);
    // The box of a line is taller than its ink, so a little is taken off above and below.
    // Words that are scrolled out of the conversation are not on the screen.
    const frame = parent.closest(".log")?.getBoundingClientRect() || { top: -Infinity, bottom: Infinity };
    for (const box of words.getClientRects()) {
      const trim = box.height * 0.2;
      const [t, b] = [Math.max(box.top + trim, frame.top), Math.min(box.bottom - trim, frame.bottom)];
      if (box.width > 1 && b > t) all.push({ parent, text: node.data.trim().slice(0, 30), l: box.left, r: box.right, t, b });
    }
  }
  const found = [];
  all.forEach((a, i) => { for (const b of all.slice(i + 1)) if (a.parent !== b.parent && a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1) found.push(`"${a.text}" on "${b.text}"`); });
  return found;
});

/** Lines under words: looks at the pixels that were really drawn behind each of these parts. */
const linesUnder = (page, selector) => page.evaluate((selector) => {
  const canvas = document.querySelector("#square canvas");
  const pen = canvas.getContext("2d");
  const base = canvas.getBoundingClientRect();
  const sharp = canvas.width / base.width;
  let looked = 0;
  const found = [];
  for (const node of document.querySelectorAll(selector)) {
    if (!node.checkVisibility()) continue;
    const words = document.createRange();
    words.selectNodeContents(node);
    for (const box of node.matches("button, a") ? [node.getBoundingClientRect()] : words.getClientRects()) {
      const [x, y, w, h] = [box.left - base.left, box.top - base.top + box.height * 0.15, box.width, box.height * 0.7].map((value) => Math.round(value * sharp));
      if (w < 1 || h < 1) continue;
      looked++;
      const { data } = pen.getImageData(x, y, w, h);
      for (let i = 3; i < data.length; i += 4) if (data[i] > 20) { found.push(node.textContent.slice(0, 30)); break; }
    }
  }
  if (!looked) found.push("nothing was looked at");
  return [...new Set(found)];
}, selector);

/** Resize, then wait until the ring is at rest. */
async function resize(page, width, height) {
  await page.setViewportSize({ width, height });
  await rest(page);
}
const rest = (page) => page.evaluate(() => new Promise((done) => {
  let still = 0; let last = "";
  const look = () => {
    const now = [...document.querySelectorAll(".shop, #headline, #pad")].map((node) => { const box = node.getBoundingClientRect(); return `${box.x},${box.y},${box.width}`; }).join();
    still = now === last && document.querySelector("#square.resting") ? still + 1 : 0;
    last = now;
    if (still < 10) requestAnimationFrame(look); else done();
  };
  look();
}));
const NAMES = ".shop .name, .shop .short, .shop .state";

test("the opening fits one screen: words, button and all five shops, and no line behind them", () => onStreet({}, async (page, street) => {
  await openKwits(page, street);
  for (const [width, height] of [[1917, 848], [1440, 810], [1280, 720], [1024, 768], [820, 1180], [390, 844], [360, 740], [320, 640]]) {
    await resize(page, width, height);
    assert.deepEqual(await linesUnder(page, `#headline span, #lead, #find, #minding, #sample-note, ${NAMES}`), [], `at ${width}`);
    assert.deepEqual(await textOnText(page), [], `at ${width}`);
    if (height < 700) continue; // very small screens may scroll
    const outside = await page.evaluate(() => [...document.querySelectorAll("#find, .shop")].filter((node) => { const box = node.getBoundingClientRect(); return box.top < 60 || box.bottom > innerHeight || box.left < 0 || box.right > innerWidth; }).length);
    assert.equal(outside, 0, `everything is in view at ${width}`);
  }
}));

test("no text on another text, on any page, at any width", () => onStreet({}, async (page, street) => {
  for (const [site, path] of [["kwits", "/"], ["kwits", "/how.html"], ["kwits", "/privacy.html"], ["koryente", "/"]]) {
    await page.goto(street.sites[site] + path);
    await page.waitForTimeout(700);
    if (site === "koryente") { await press(page, "Read my notebook"); await page.getByRole("button", { name: "Seal my slip" }).waitFor(); }
    await page.evaluate(() => { for (const part of document.querySelectorAll("details")) part.open = true; for (const part of document.querySelectorAll(".waits")) part.classList.add("here"); });
    for (const width of [320, 390, 600, 768, 900, 1024, 1280, 1920]) {
      await page.setViewportSize({ width, height: 800 });
      await page.waitForTimeout(120);
      assert.deepEqual(await textOnText(page), [], `${site}${path} at ${width}`);
    }
  }
}));

test("the whole circle: amounts on the ring when there is room, a list when there is not, never on top of anything", () => onStreet({}, async (page, street) => {
  await findWayOut(page, street);
  await press(page, "Yes, cancel it");
  await press(page, "Let the others say yes");
  await padSays(page, /debt gone/);
  await press(page, "Show the whole circle");
  for (const width of [320, 390, 768, 1024, 1200, 1280, 1920]) {
    await resize(page, width, 900);
    const labels = await page.locator(".leg").count();
    const rows = await page.locator(".circle-list li:visible").count();
    assert.deepEqual([labels, rows], width > 1180 ? [5, 0] : [0, 5], `at ${width}`);
    assert.deepEqual(await textOnText(page), [], `at ${width}`);
    assert.deepEqual(await linesUnder(page, `.pad .count, .pad p, .pad button, .pad a, ${NAMES}`), [], `at ${width}`);
  }
}));

test("a quick visitor does not have to wait for the opening", () => onStreet({ reducedMotion: "no-preference" }, async (page, street) => {
  await openKwits(page, street);
  await press(page, "Find a way out");
  await page.getByRole("dialog").waitFor({ timeout: 3000 });
  await press(page, "Ask all four");
  assert.match(await padSays(page, /can go/), /41,200/);
  await press(page, "No");
  await press(page, "Start again");
  await page.getByRole("heading", { name: "When debts go in a circle, nobody has to pay." }).waitFor();
  assert.equal(await page.locator("#square").getAttribute("data-note"), "nenas_panaderya");
}));

test("the circle to play with runs the real rules", () => onStreet({}, async (page, street) => {
  await page.goto(`${street.sites.kwits}/how.html`);
  const set = (label, value) => page.getByLabel(label).fill(String(value));
  await page.getByText("₱1,500 of debt can go.").waitFor();
  await set("Ben owes Carla", 700);
  await page.getByText("₱2,100 of debt can go.").waitFor();
  await set("Carla owes Ana", 0);
  await page.getByText("The circle is open.").waitFor();
  await page.getByLabel("Carla would take Ana's bread instead of cash").check();
  await page.getByText("₱1,400 of debt can go.").waitFor();
  await page.getByText("Carla gets ₱700 of bread").waitFor();
  await set("Ana owes Ben", 0);
  await page.getByText("The circle is open.").waitFor();
}));

test("the phone menu goes to a page and to a part of a page, and closes", () => onStreet({ viewport: { width: 390, height: 844 } }, async (page, street) => {
  await openKwits(page, street);
  const menu = page.locator("#menu");
  await menu.locator("summary").click();
  await page.keyboard.press("Escape");
  assert.equal(await menu.getAttribute("open"), null);
  await menu.locator("summary").click();
  await menu.getByRole("link", { name: "The shops" }).click();
  assert.equal(await menu.getAttribute("open"), null);
  assert.equal(new URL(page.url()).hash, "#shops");
  await menu.locator("summary").click();
  await menu.getByRole("link", { name: "Who sees what" }).click();
  await page.getByText("could work out who owes whom").waitFor();
  assert.equal(new URL(page.url()).pathname, "/privacy.html");
  await menu.locator("summary").click();
  await menu.getByRole("link", { name: "Use your own AI" }).click();
  await page.getByLabel("API key", { exact: true }).waitFor();
}));

// Each size gets its own page, because a resize draws the ring again and would hide a mistake.
for (const reducedMotion of ["reduce", "no-preference"]) for (const [width, height] of [[1440, 810], [1024, 768], [390, 844]]) test(`the ring never crosses the decision (${width}, motion: ${reducedMotion})`, () => onStreet({ reducedMotion, viewport: { width, height } }, async (page, street) => {
  await openKwits(page, street);
  // A slow computer: one long frame, right when the ring moves.
  await page.evaluate(() => new MutationObserver(() => requestAnimationFrame(() => { const end = performance.now() + 400; while (performance.now() < end); })).observe(document.querySelector("[data-layout]"), { attributeFilter: ["data-layout"] }));
  await press(page, "Find a way out");
  await press(page, /Ask all/);
  await padSays(page, /can go/);
  await rest(page);
  assert.deepEqual(await linesUnder(page, `.pad h2, .pad p, .pad li, .pad button, ${NAMES}`), []);
  assert.deepEqual(await textOnText(page), []);
}));

for (const width of [1280, 390]) test(`while the ring moves, it never runs over words you can see (${width})`, () => onStreet({ reducedMotion: "no-preference", viewport: { width, height: 844 } }, async (page, street) => {
  await openKwits(page, street);
  // Look at every frame: is there a drawn line behind words that are already visible?
  await page.evaluate(() => {
    const canvas = document.querySelector("#square canvas");
    const pen = canvas.getContext("2d");
    const bad = window.__bad = [];
    window.__frames = 0;
    const look = () => {
      const base = canvas.getBoundingClientRect();
      const sharp = canvas.width / base.width;
      const pad = document.querySelector("#pad");
      if (!pad.hidden && getComputedStyle(pad).opacity > 0.15) {
        window.__frames++;
        for (const node of pad.querySelectorAll("h2, p, button, a, li")) {
          const box = node.getBoundingClientRect();
          if (box.width < 1 || node.closest(".circle-list")) continue;
          const words = document.createRange(); words.selectNodeContents(node);
          for (const ink of words.getClientRects()) {
            const [x, y, w, h] = [ink.left - base.left, ink.top - base.top + 4, ink.width, ink.height - 8].map((value) => Math.round(value * sharp));
            if (w < 1 || h < 1) continue;
            const { data } = pen.getImageData(x, y, w, h);
            for (let i = 3; i < data.length; i += 16) if (data[i] > 60) { bad.push(node.textContent.slice(0, 30)); break; }
          }
        }
      }
      requestAnimationFrame(look);
    };
    look();
  });
  await press(page, "Find a way out");
  await press(page, /Ask all/);
  await padSays(page, /can go/);
  await press(page, "Yes, cancel it");
  await press(page, "Let the others say yes");
  await page.waitForFunction(() => document.querySelector(".count")?.textContent === "41,200");
  await rest(page);
  assert.ok(await page.evaluate(() => window.__frames) > 20, "frames were looked at");
  assert.deepEqual(await page.evaluate(() => [...new Set(window.__bad)]), []);
}));

for (const reducedMotion of ["reduce", "no-preference"]) test(`a question never moves under your finger (motion: ${reducedMotion})`, () => onStreet({ reducedMotion }, async (page, street) => {
  await openKwits(page, street);
  await page.evaluate(() => {
    const open = HTMLDialogElement.prototype.showModal;
    const places = window.__places = [];
    HTMLDialogElement.prototype.showModal = function () {
      open.call(this);
      const look = () => { places.push(this.querySelector("button").getBoundingClientRect().y); if (places.length < 30) requestAnimationFrame(look); };
      look();
    };
  });
  await press(page, "Find a way out");
  await page.waitForFunction(() => window.__places.length === 30);
  const places = await page.evaluate(() => window.__places);
  assert.ok(Math.max(...places) - Math.min(...places) < 1, `the button moved: ${Math.min(...places)} to ${Math.max(...places)}`);
}));

test("nothing jumps while a page loads, on a slow phone and on a desktop", () => onStreet({ reducedMotion: "no-preference" }, async (page, street) => {
  await page.addInitScript(() => { window.__jumps = 0; new PerformanceObserver((list) => { for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.__jumps += entry.value; }).observe({ type: "layout-shift", buffered: true }); });
  await page.route(/\/assets\/.*\.js$/, async (route) => { await new Promise((done) => setTimeout(done, 250)); return route.continue(); });
  for (const [width, height] of [[390, 844], [1440, 810]]) for (const [site, path] of [["kwits", "/"], ["kwits", "/how.html"], ["kwits", "/privacy.html"], ["koryente", "/"], ["kwits", "/#shops"], ["kwits", "/#ai"]]) {
    await page.setViewportSize({ width, height });
    await page.goto("about:blank");
    await page.goto(street.sites[site] + path);
    await page.waitForTimeout(1500);
    const jumps = await page.evaluate(() => window.__jumps);
    assert.ok(jumps < 0.02, `${site}${path} at ${width} moved by ${jumps.toFixed(3)}`);
    if (path.includes("#")) assert.ok(await page.evaluate(() => { const box = document.querySelector(location.hash).getBoundingClientRect(); return box.top > -5 && box.top < innerHeight * 0.6; }), `${path} at ${width} stays on the part you asked for`);
  }
}));

test("a press before the go-between has loaded still works", () => onStreet({}, async (page, street) => {
  await page.route(/\/assets\/talking-.*\.js$/, async (route) => { await new Promise((done) => setTimeout(done, 1500)); return route.continue(); });
  await page.goto(street.sites.kwits);
  await press(page, "Find a way out");
  await press(page, /Ask all/);
  await padSays(page, /41,200/);
}));

test("going from page to page glides, keeps its direction, and never replays the opening", () => onStreet({ reducedMotion: "no-preference" }, async (page, street) => {
  await page.addInitScript(() => addEventListener("pagereveal", (event) => { window.__glide = event.viewTransition ? "waiting" : "none"; event.viewTransition?.ready.then(() => { 
    const when = (part) => { const time = document.getAnimations().find((one) => one.effect.pseudoElement === `::view-transition-${part}(root)`).effect.getComputedTiming(); return { start: time.delay, end: time.endTime }; };
    window.__crossing = when("old").end > when("new").start;
    window.__glide = [...event.viewTransition.types].join() || "no direction"; }, (error) => { window.__glide = error.message; }); }));
  const glide = async () => { await page.waitForFunction(() => window.__glide && window.__glide !== "waiting"); return page.evaluate(() => [window.__glide, document.documentElement.dataset.came || "alone"]); };
  await openKwits(page, street);
  assert.deepEqual(await glide(), ["none", "alone"], "the first visit opens by itself");
  await page.waitForTimeout(400);
  const go = async (name, path) => { await page.locator("nav.wide").getByRole("link", { name }).click(); await page.waitForURL(`**${path}`); };
  await go("How it works", "/how.html");
  assert.deepEqual(await glide(), ["forward", "inside"]);
  assert.equal(await page.evaluate(() => window.__crossing), false, "the old words are gone before the new ones come");
  await page.waitForTimeout(700);
  await go("Who sees what", "/privacy.html");
  assert.deepEqual(await glide(), ["forward", "inside"]);
  await page.waitForTimeout(700);
  await page.locator(".brand").click();
  await page.waitForFunction(() => location.pathname === "/" && window.__glide);
  assert.deepEqual(await glide(), ["back", "inside"]);
  await page.reload();
  assert.deepEqual(await glide(), ["none", "alone"], "a reload opens by itself again");
}));

test("a browser that cannot glide between pages plays the opening instead", () => onStreet({ reducedMotion: "no-preference" }, async (page, street) => {
  await page.route(/\/assets\/style-.*\.css$/, async (route) => { const response = await route.fetch(); return route.fulfill({ response, body: (await response.text()).replace(/@view-transition\s*\{[^}]*\}/g, "") }); });
  await openKwits(page, street);
  await page.locator("nav.wide").getByRole("link", { name: "How it works" }).click();
  await page.waitForURL("**/how.html");
  assert.deepEqual(await page.evaluate(() => [document.documentElement.dataset.came || "alone", getComputedStyle(document.querySelector("h1")).animationName]), ["alone", "rise"]);
}));

test("a second page brings almost nothing over the network", () => onStreet({}, async (page, street) => {
  await openKwits(page, street);
  const brought = async (path) => { await page.goto(street.sites.kwits + path); await page.waitForTimeout(500); return page.evaluate(() => performance.getEntriesByType("resource").filter((entry) => /assets\//.test(entry.name) && entry.transferSize > 0).map((entry) => entry.name)); };
  await brought("/how.html");
  assert.deepEqual((await brought("/")).filter((name) => !name.includes("agent-runner")), [], "every file was already here");
  assert.deepEqual([...street.contacted], [], "and no shop was contacted to save time");
}));
