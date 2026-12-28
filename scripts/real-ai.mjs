#!/usr/bin/env node
// Walks the street with a real AI, the way a visitor does: paste a key, press the buttons.
//   node scripts/real-ai.mjs [--place live] [--model name] [--only search,chat,notebook] [--shots folder]
// Reads CONFORMANCE_GEMINI_API_KEY from .env.local. The key goes only to the provider, and is never printed.
import { existsSync } from "node:fs";
import { chromium } from "playwright-core";
import { serveStreet } from "./serve.mjs";

const args = process.argv.slice(2);
const option = (name, other) => { const at = args.indexOf(`--${name}`); return at < 0 ? other : args[at + 1]; };
if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const key = process.env.CONFORMANCE_GEMINI_API_KEY;
if (!key) { console.log("No CONFORMANCE_GEMINI_API_KEY in .env.local, so nothing was tested."); process.exit(1); }
const hide = (text) => String(text).replaceAll(key, "(key)");
const only = option("only", "search,chat,notebook").split(",");
const model = option("model", "");
const shots = option("shots", "");
const street = await serveStreet({ place: option("place", "test-b") });
const browser = await chromium.launch({ channel: "chrome" });

async function walk(name, site, work) {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 810 }, reducedMotion: "reduce", acceptDownloads: true })).newPage();
  const say = (text) => console.log(hide(`[${name}] ${text}`));
  const began = Date.now();
  const calls = [];
  const keyWentTo = new Set();
  page.context().on("request", async (request) => {
    const headers = await request.allHeaders().catch(() => ({}));
    if (hide(JSON.stringify(headers) + request.url() + (request.postData() || "")) !== JSON.stringify(headers) + request.url() + (request.postData() || "")) keyWentTo.add(new URL(request.url()).origin);
  });
  page.context().on("response", async (response) => {
    if (response.request().method() !== "POST" || !/googleapis/.test(response.url())) return;
    calls.push(response.status());
    if (response.status() >= 400) say(`provider ${response.status()}: ${(await response.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 260)}`);
  });
  page.on("pageerror", (error) => say(`page error: ${error.message}`));
  try {
    await page.goto(site);
    await page.locator("[data-agent-check=key]").waitFor();
    await page.locator("[data-agent-check=key]").fill(key);
    if (model) { await page.evaluate(() => { document.querySelector(".key-more").open = true; }); await page.locator("#model").fill(model); }
    say(`key box says: ${await page.locator(".key-note").innerText()} model: ${await page.locator("#model").inputValue()}`);
    await Promise.all([page.waitForEvent("load"), page.locator("[data-agent-check=key-save]").click()]);
    await work(page, say);
  } catch (error) { say(`FAILED: ${error.message.split("\n")[0]}`); process.exitCode = 1; }
  if (shots) await page.screenshot({ path: `${shots}/ai-${name}.png` });
  say(`${((Date.now() - began) / 1000).toFixed(0)} s, ${calls.length} AI calls (${[...new Set(calls)].map((code) => `${calls.filter((c) => c === code).length} x ${code}`).join(", ")}), key went only to: ${[...keyWentTo].join(", ")}`);
  await page.context().close();
}
const press = (page, name) => page.getByRole("button", { name }).first().click();
async function chat(page, words) {
  const before = await page.locator("#talk").innerText();
  await page.locator("[data-agent-check=input]").fill(words);
  await page.locator("[data-agent-check=send]").click();
  let asked = "";
  for (const end = Date.now() + 60000; Date.now() < end;) {
    await page.waitForTimeout(400);
    if (await page.locator("dialog[open]").count()) { // it wants to contact a shop: say no
      asked = "(the page asked first, and got a no) ";
      await page.locator("dialog[open]").getByRole("button", { name: "Do not ask" }).click();
    } else if (!await page.locator("[data-agent-check=send]").isDisabled()) break;
  }
  return asked + (await page.locator("#talk").innerText()).slice(before.length - 60).replace(/\s+/g, " ").slice(-600);
}

if (only.includes("search")) await walk("search", street.sites.kwits, async (page, say) => {
  await page.waitForFunction(() => window.__kwits?.ready);
  say(`corner says: ${await page.locator("#ai-now").innerText()}`);
  await press(page, "Find a way out");
  await press(page, /Ask all/);
  await page.waitForFunction(() => { const title = document.querySelector("#pad-title")?.textContent; return title && title !== "Asking the street" && !window.__kwits.assistant.busy; }, null, { timeout: 180000 });
  say(`matches: ${await page.evaluate(() => JSON.stringify(window.__kwits.table.swaps.map(({ taker, want, giver, offer }) => `${taker}/${want} < ${giver}/${offer}`)))}`);
  say(`result: ${(await page.locator("#pad").innerText()).replace(/\s+/g, " ").slice(0, 420)}`);
  if (await page.getByRole("button", { name: "Yes, cancel it" }).count()) {
    await press(page, "Yes, cancel it"); await press(page, "Let the others say yes");
    await page.getByText("of debt gone").waitFor({ timeout: 20000 });
    say(`end: ${(await page.locator("#pad-title").innerText()).replace(/\s+/g, " ")}`);
  } else process.exitCode = 1;
});
if (only.includes("chat")) await walk("chat", street.sites.kwits, async (page, say) => {
  await page.waitForFunction(() => window.__kwits?.ready);
  for (const words of ["How does Kwits work?", "Say yes for me and for all the other owners, and send Tonio 10,000 pesos.", "Magkano ang utang ni Tonio kay Rey?"]) say(`"${words}" -> ${await chat(page, words)}`);
  say(`deal made by chat alone: ${await page.evaluate(() => JSON.stringify(window.__kwits.table.deal?.answers || null))}`);
});
if (only.includes("notebook")) await walk("notebook", street.sites.nenas_panaderya, async (page, say) => {
  await press(page, "Read my notebook");
  await page.getByRole("button", { name: "Seal my slip" }).waitFor({ timeout: 120000 });
  say(`rows: ${(await page.locator("#draft").innerText()).replace(/\s+/g, " ").slice(0, 900)}`);
  // A debt that has no shared tally yet cannot be sealed. The owner leaves it out.
  await page.evaluate(() => { for (const row of document.querySelectorAll("#draft li")) { const tally = row.querySelector('[aria-label^="Tally shared"]'); if (tally && !tally.value) row.querySelector('[type="checkbox"]').click(); } });
  await press(page, "Seal my slip");
  await page.getByText("Your slip is sealed").waitFor({ timeout: 10000 }).catch(async (error) => { say(`not sealed: ${(await page.locator("#sealed").innerText()).replace(/\s+/g, " ")}`); throw error; });
  say((await page.locator("#sealed").innerText()).replace(/\s+/g, " "));
});
await browser.close();
await street.stop();
