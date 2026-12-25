import { chromium } from "playwright-core";
import { serveStreet } from "../../scripts/serve.mjs";
const down = process.argv.slice(2);
const street = await serveStreet({ down });
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage();
page.on("console", (m) => { if (["error", "warning"].includes(m.type())) console.log("console", m.type(), m.text().slice(0, 300)); });
page.on("pageerror", (e) => console.log("pageerror", e.message));
await page.goto(street.sites.kwits);
await page.waitForFunction(() => window.__kwits, null, { timeout: 10000 });
const t = Date.now();
await page.click("#find");
for (let i = 0; i < 4; i++) { await page.getByRole("button", { name: "Yes, ask" }).click({ timeout: 8000 }); await page.waitForTimeout(150); }
await page.waitForFunction(() => document.getElementById("state").textContent, null, { timeout: 60000 });
console.log(Date.now() - t, "ms");
console.log(await page.textContent(".log"));
console.log(await page.textContent("#state"));
console.log("stall requests:", street.seen.filter((r) => r.site !== "kwits" && /slip|manifest|network/.test(r.path)).map((r) => r.site + r.path).join("\n"));
await browser.close(); await street.stop();
