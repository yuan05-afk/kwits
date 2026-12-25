import { chromium } from "playwright-core";
import { readFileSync } from "node:fs";
import { serveStreet } from "../../scripts/serve.mjs";

export const PLACE = process.env.KWITS_PLACE || "test-a";
export const sample = (path) => JSON.parse(readFileSync(new URL(`../../street/sample/${path}`, import.meta.url), "utf8"));

export async function openKwits(page, street, path = "/") {
  await page.goto(street.sites.kwits + path);
  await page.waitForFunction(() => window.__kwits?.ready, null, { timeout: 15000 });
}
export async function findWayOut(page, street) {
  await openKwits(page, street);
  await page.getByRole("button", { name: "Find a way out" }).click();
  await page.getByRole("button", { name: /Ask all/ }).click();
  await padSays(page, /./);
}
/** Wait until the search is over, then until the pad's heading fits. */
export async function padSays(page, words) {
  await page.waitForFunction(([source, flags]) => {
    const title = document.querySelector("#pad-title")?.textContent || "";
    return title && title !== "Asking the street" && window.__kwits?.ready && !window.__kwits.assistant.busy && new RegExp(source, flags).test(title);
  }, [words.source, words.flags], { timeout: 60000 });
  return page.locator("#pad-title").innerText();
}

/** One street and one browser for a test. Everything is closed after it, pass or fail. */
export async function onStreet(options, work) {
  const { down, slow, model, ...context } = options;
  const street = await serveStreet({ place: PLACE, down, slow, model });
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: "reduce", ...context })).newPage();
    // Which stalls this browser contacted. Seen from the browser, so it also works on the live street.
    const contacted = new Set();
    page.context().on("request", (request) => { for (const [id, origin] of Object.entries(street.sites)) if (id !== "kwits" && request.url().startsWith(origin)) contacted.add(id); });
    street.contacted = contacted;
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.stack));
    page.on("console", (message) => { if (message.type() === "error" && !/Failed to load resource|ERR_CONNECTION_REFUSED/.test(message.text())) errors.push(message.text()); });
    await work(page, street, errors);
    if (errors.length) throw new Error(`The page reported errors:\n${errors.join("\n")}`);
  } finally {
    await browser.close();
    await street.stop();
  }
}

/** An AI reply in the provider's own format: words, or tool calls. */
export function aiSays({ content = "", calls = [] }) {
  const delta = calls.length ? { role: "assistant", tool_calls: calls.map(([name, args], index) => ({ index, id: `t${index}-${Math.random()}`, type: "function", function: { name, arguments: JSON.stringify(args) } })) } : { role: "assistant", content };
  return `data: ${JSON.stringify({ model: "test", choices: [{ index: 0, delta, finish_reason: calls.length ? "tool_calls" : "stop" }] })}\n\ndata: [DONE]\n\n`;
}
