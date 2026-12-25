// What leaks? Runs a real search in Chrome and looks at everything that left the page.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { matchSlips } from "../../core/circle.js";
import { openSlip, sealedCode } from "../../core/slips.js";
import { serveStreet } from "../../scripts/serve.mjs";
import { findWayOut, PLACE } from "./help.mjs";

const read = (path) => JSON.parse(readFileSync(new URL(`../../street/sample/${path}`, import.meta.url), "utf8"));
const { stalls: ids } = read("street.json");
const keys = read("sample-keys.json");
const owners = Object.fromEntries(ids.map((id) => [id, read(`stalls/${id}/owner.json`)]));
const sentToAi = [];
let street; let browser; let page;

before(async () => {
  street = await serveStreet({ place: PLACE, model: async (body) => { sentToAi.push(JSON.stringify(body)); return null; } });
  browser = await chromium.launch({ channel: "chrome" });
  page = await browser.newPage();
  await findWayOut(page, street);
});
after(async () => { await browser?.close(); await street?.stop(); });

test("the AI provider never gets a debt, a tally, a sealed code or another owner's side", async () => {
  const all = sentToAi.join("\n");
  assert.ok(sentToAi.length >= 10, `${sentToAi.length} AI requests were recorded`);
  assert.ok(all.includes("You stop owing Tonio Print & Tarp"), "the owner's own side does reach their AI");
  for (const owner of Object.values(owners)) for (const debt of owner.debts) {
    assert.ok(!all.includes(debt.tally) && !all.includes(await sealedCode(keys.streetKey, debt.tally)));
    for (const written of [String(debt.centavos), (debt.centavos / 100).toLocaleString("en-US")]) if (written !== "10,300") assert.ok(!all.includes(written), written);
  }
  for (const pair of [["Tonio Print & Tarp", "Rey's Talyer"], ["Rey's Talyer", "Luz Tailoring"], ["Luz Tailoring", "Koryente Electrical"]]) {
    assert.ok(!all.includes(`owing ${pair[1]}`) && !all.includes(`${pair[0]} owes`), pair.join(" and "));
  }
  assert.ok(!all.includes(keys.streetKey) && !all.includes("locked"), "no key and no sealed slip");
});

test("a stranger who opens every published file finds no debt", async () => {
  for (const id of ids) {
    const slip = await (await fetch(`${street.sites[id]}/slip.json`)).text();
    for (const debt of owners[id].debts) for (const secret of [debt.tally, debt.who, debt.what, String(debt.centavos)]) assert.ok(!slip.includes(secret));
    await assert.rejects(openSlip(JSON.parse(slip), { stall: id, publicKey: keys.stalls[id].publicKey, streetKey: "0".repeat(26) }), /another street/);
  }
});

test("KNOWN LIMIT: someone who holds the street's key can work out who owes whom", async () => {
  // This must stay true to the text in docs/privacy.md and on the page. If it ever fails,
  // the design got better, and the words should change.
  const slips = [];
  for (const id of ids) slips.push(await openSlip(await (await fetch(`${street.sites[id]}/slip.json`)).json(), { stall: id, publicKey: keys.stalls[id].publicKey, streetKey: keys.streetKey }));
  const { debts } = matchSlips(slips);
  assert.equal(debts.length, 6);
  assert.ok(debts.some((debt) => debt.from === "tonio_print" && debt.to === "reys_talyer" && debt.centavos === 1030000));
});

test("the notebook never leaves its stall, and other sites are refused the slip", async () => {
  const asked = street.seen.map((request) => request.site + request.path);
  assert.ok(!asked.some((path) => path.includes("sample-notebook") || path.includes("sample-keys")), "Kwits never asked for a notebook or a key");
  const config = await (await fetch(`${street.sites.koryente}/stall-config.js`)).text();
  assert.ok(config.includes(`CALLERS = ["${street.sites.kwits}"]`));
});

test("no key ever goes to our server", () => {
  assert.equal(street.seen.filter((request) => request.auth).length, 0);
});
