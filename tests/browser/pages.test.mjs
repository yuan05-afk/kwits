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
    for (const site of ["kwits", "koryente"]) {
      await page.goto(street.sites[site]);
      await page.waitForTimeout(900);
      if (site === "koryente") { await press(page, "Read my notebook"); await page.getByRole("button", { name: "Seal my slip" }).waitFor(); }
      await page.evaluate(() => { for (const part of document.querySelectorAll("details")) part.open = true; });
      const wide = await page.evaluate(() => [...document.querySelectorAll("body *")].filter((node) => !node.closest("svg, .note-layer") && node.getBoundingClientRect().right > document.documentElement.clientWidth + 1).slice(0, 3).map((node) => node.className || node.tagName));
      assert.deepEqual(wide, [], `${site} at ${width}`);
      const small = await page.evaluate(() => [...document.querySelectorAll("button")].filter((node) => node.offsetParent && node.getBoundingClientRect().height < 43).map((node) => node.innerText));
      assert.deepEqual(small, [], `small buttons on ${site} at ${width}`);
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
  await page.route("**/street.json", async (route) => {
    const { streetKey, sampleKeys, ...real } = await (await route.fetch()).json();
    return route.fulfill({ json: { ...real, sample: false } });
  });
  await openKwits(page, street);
  assert.equal(await page.getByRole("radio", { name: "Rey's Talyer" }).isDisabled(), true);
  await press(page, "Find a way out");
  await page.getByText("Open your stall key file first.").waitFor();
  const open = (file) => page.getByLabel("Open your stall key file").setInputFiles({ name: "k.json", mimeType: "application/json", buffer: Buffer.from(typeof file === "string" ? file : JSON.stringify(file)) });
  await open("not json");
  await page.getByText("That is not a stall key file.").waitFor();
  await open({ stall: "reys_talyer", streetKey: keys.streetKey, privateKey: keys.stalls.koryente.privateKey });
  await page.getByText("That key does not belong to this stall").waitFor();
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

const touching = (page, pairs) => page.evaluate((pairs) => {
  const boxes = (selector) => [...document.querySelectorAll(selector)].flatMap((node) => {
    if (!node.getClientRects().length) return [];
    if (node.matches("button, a, .art")) { const box = node.getBoundingClientRect(); return [{ name: node.className || node.textContent, box }]; }
    const words = document.createRange();
    words.selectNodeContents(node);
    return [...words.getClientRects()].map((box) => ({ name: node.textContent, box }));
  });
  const found = [];
  for (const [first, second, slack = 0] of pairs) for (const a of boxes(first)) for (const b of boxes(second)) {
    if (a.name !== b.name && a.box.left + slack < b.box.right && b.box.left + slack < a.box.right && a.box.top + slack < b.box.bottom && b.box.top + slack < a.box.bottom) found.push(`${a.name} on ${b.name}`);
  }
  return [...new Set(found)];
}, pairs);

/** Resize, then wait until the stalls are at rest: ten frames in a row with nothing moving. */
async function resize(page, width, height) {
  await page.setViewportSize({ width, height });
  await page.evaluate((width) => new Promise((done) => {
    let still = 0; let last = "";
    const look = () => {
      const now = [...document.querySelectorAll(".stall, #headline, #pad")].map((node) => { const box = node.getBoundingClientRect(); return `${box.x},${box.y},${box.width}`; }).join();
      still = innerWidth === width && now === last ? still + 1 : 0;
      last = now;
      if (still < 10) requestAnimationFrame(look); else done();
    };
    look();
  }), width);
}

test("the opening fits one screen: words, button and all five stalls, and none on top of another", () => onStreet({}, async (page, street) => {
  await openKwits(page, street);
  for (const [width, height] of [[1917, 848], [1440, 810], [1024, 768], [820, 1180], [390, 844], [320, 640]]) {
    await resize(page, width, height);
    assert.deepEqual(await touching(page, [["#headline span, #lead, #find", ".stall .name, .stall .short"], ["#headline span, #lead, #find", ".stall .art", Math.min(width, height) * 0.03]]), [], `at ${width}`);
    if (height < 700) continue; // very small screens may scroll
    const outside = await page.evaluate(() => [...document.querySelectorAll("#find, .stall .art")].filter((node) => { const box = node.getBoundingClientRect(); return box.top < 40 || box.bottom > innerHeight || box.left < -2 || box.right > innerWidth + 2; }).length);
    assert.equal(outside, 0, `everything is in view at ${width}`);
  }
}));

test("the labels of the whole circle never cover a name, a button or each other", () => onStreet({}, async (page, street) => {
  await findWayOut(page, street);
  await press(page, "Yes, cancel it");
  await press(page, "Let the others say yes");
  await padSays(page, /debt gone/);
  await press(page, "Show the whole circle");
  for (const width of [320, 390, 768, 1024, 1280, 1920]) {
    await resize(page, width, 900);
    const labels = await page.locator(".ring text").count();
    const rows = await page.locator(".circle-list li:visible").count();
    assert.deepEqual([labels, rows], width > 1180 ? [5, 0] : [0, 5], `at ${width}`);
    assert.deepEqual(await touching(page, [[".ring text", ".stall .name, .stall .state, .pad h2 span, .pad p, .pad button, .pad a"], [".pad .small, .pad button", ".stall .art", 12]]), [], `at ${width}`);
    const alike = await page.evaluate(() => { const all = [...document.querySelectorAll(".ring text")].map((node) => node.getBoundingClientRect()); return all.some((a, i) => all.slice(i + 1).some((b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)); });
    assert.equal(alike, false, `labels at ${width}`);
  }
}));

test("the opening note goes once around the ring, and a quick visitor does not have to wait for it", () => onStreet({ reducedMotion: "no-preference" }, async (page, street) => {
  await openKwits(page, street);
  await press(page, "Find a way out");
  await page.getByRole("dialog").waitFor({ timeout: 3000 });
  await press(page, "Ask all four");
  assert.match(await padSays(page, /can go/), /41,200/);
  await press(page, "No");
  await press(page, "Start again");
  await page.getByRole("heading", { name: "When debts go in a circle, nobody has to pay." }).waitFor();
  assert.equal(await page.locator("#banknote").isVisible(), true);
}));

test("the circle to play with runs the real rules", () => onStreet({}, async (page, street) => {
  await openKwits(page, street);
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

test("the phone menu opens, goes to a part of the page, and closes", () => onStreet({ viewport: { width: 390, height: 844 } }, async (page, street) => {
  await openKwits(page, street);
  const menu = page.locator("#menu");
  await menu.locator("summary").click();
  await menu.getByRole("link", { name: "Who sees what" }).click();
  assert.equal(await menu.getAttribute("open"), null);
  assert.equal(new URL(page.url()).hash, "#who");
  await menu.locator("summary").click();
  await page.keyboard.press("Escape");
  assert.equal(await menu.getAttribute("open"), null);
}));

// A resize draws the string again and would hide a mistake, so each size gets its own page.
for (const reducedMotion of ["reduce", "no-preference"]) for (const [width, height] of [[1440, 810], [390, 844]]) test(`the string of lights never crosses the card (${width}, motion: ${reducedMotion})`, () => onStreet({ reducedMotion, viewport: { width, height } }, async (page, street) => {
  await openKwits(page, street);
  // A slow computer: one long frame, right when the stalls move.
  await page.evaluate(() => new MutationObserver(() => requestAnimationFrame(() => { const end = performance.now() + 400; while (performance.now() < end); })).observe(document.querySelector("[data-layout]"), { attributeFilter: ["data-layout"] }));
  await press(page, "Find a way out");
  await press(page, /Ask all/);
  await padSays(page, /can go/);
  await page.waitForTimeout(1300);
  const crossing = await page.evaluate(() => { const card = document.querySelector("#pad").getBoundingClientRect(); return [...document.querySelectorAll(".bulb")].filter((bulb) => { const box = bulb.getBoundingClientRect(); return box.bottom > card.top && box.right > card.left && box.left < card.right; }).length; });
  assert.equal(crossing, 0, "lights on the card");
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
