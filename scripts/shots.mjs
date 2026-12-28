#!/usr/bin/env node
// Takes pictures of every state, for checking by eye. All sizes run side by side.
//   node scripts/shots.mjs <folder> [1440x810 390x844 ...]
import { chromium } from "playwright-core";
import { serveStreet } from "./serve.mjs";

const [out, ...sizes] = process.argv.slice(2);
const street = await serveStreet({ place: process.env.KWITS_PLACE || "test-b" });
const browser = await chromium.launch({ channel: "chrome" });

async function walk(size) {
  const [width, height] = size.split("x").map(Number);
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: width < 700 });
  page.on("console", (m) => { if (["error", "warning"].includes(m.type())) console.log(size, m.type(), m.text().slice(0, 300)); });
  page.on("pageerror", (e) => console.log(size, "pageerror", e.stack));
  const shot = (name, more = {}) => page.screenshot({ path: `${out}/${width}-${name}.png`, ...more });
  const press = (name) => page.getByRole("button", { name }).click();
  await page.goto(street.sites.kwits);
  await page.waitForFunction(() => window.__kwits?.ready);
  await page.waitForTimeout(1300); await shot("1-opening");
  await page.waitForTimeout(3400); await shot("2-start");
  await press("Find a way out");
  await page.getByRole("button", { name: /Ask all/ }).waitFor(); await page.waitForTimeout(600); await shot("3-ask");
  await press(/Ask all/); await page.waitForTimeout(900); await shot("4-asking");
  await page.getByRole("button", { name: "Yes, cancel it" }).waitFor({ timeout: 60000 }); await page.waitForTimeout(1100); await shot("5-deal");
  await press("Yes, cancel it"); await page.waitForTimeout(1100); await shot("6-yes");
  await press("Let the others say yes"); await page.waitForTimeout(1300); await shot("7-flying");
  const whole = page.getByRole("button", { name: "Show the whole circle" });
  await whole.waitFor({ timeout: 20000 }); await page.waitForFunction(() => !document.querySelector("#pad button").disabled); await page.waitForTimeout(700); await shot("8-settled");
  await whole.click(); await page.waitForTimeout(700); await shot("9-whole");
  await page.goto(street.sites.kwits); await page.waitForTimeout(900);
  await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 500) { scrollTo({ top: y, behavior: "instant" }); await new Promise((r) => setTimeout(r, 60)); } scrollTo({ top: 0, behavior: "instant" }); });
  await page.waitForTimeout(3600); await shot("10-page", { fullPage: true });
  for (const name of ["how", "privacy"]) {
    await page.goto(new URL(`${name}.html`, street.sites.kwits + "/").href); await page.waitForTimeout(500);
    await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 500) { scrollTo({ top: y, behavior: "instant" }); await new Promise((r) => setTimeout(r, 60)); } scrollTo({ top: 0, behavior: "instant" }); });
    await page.waitForTimeout(1300); await shot(`13-${name}`, { fullPage: true });
  }
  await page.goto(street.sites.nenas_panaderya); await page.waitForTimeout(2300); await shot("11-stall");
  await press("Read my notebook"); await page.getByRole("button", { name: "Seal my slip" }).waitFor(); await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" })); await page.waitForTimeout(700); await shot("12-stall-page", { fullPage: true });
  await page.close();
}
await Promise.all((sizes.length ? sizes : ["1440x810", "390x844"]).map(walk));
await browser.close(); await street.stop();
