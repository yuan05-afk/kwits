// The stall's page: its goods, its counter, and the owner's notebook.
import { ask, askAction } from "./web/asking.js";
import { h } from "./web/dom.js";
import { seal } from "./web/engraving.js";
import { cleanTally, importSigningKey, newTally, sealSlip } from "./core/slips.js";
import { parsePesos, pesos } from "./core/money.js";
import { notebook } from "./notebook-page.js";
import { SAMPLE, SHOP_ID } from "./stall-config.js";

const count = (rows, word) => `${rows.length} ${word}${rows.length === 1 ? "" : "s"}`;

const $ = (id) => document.getElementById(id);
const NAME = document.querySelector("h1").textContent;
$("stamp").append(seal(SHOP_ID, NAME[0]));

async function start() {
  try {
    const { Assistant, chat, keyPanel } = await import("./web/talking.js");
    const assistant = new Assistant({
      askContact: async (info) => (await ask({ title: `Ask ${info.peerLabel}?`, body: [h("p", {}, info.requestText)], choices: [{ label: "Yes, ask", value: "allow", main: true }], no: "No" })) || "decline",
      askAction,
    });
    await assistant.start();
    const counter = chat({
      assistant, label: `Ask ${NAME}`, placeholder: "Ask about goods or hours", them: NAME,
      suggestions: ["What do you sell, and when are you open?", "What would you take instead of cash?"],
    });
    $("counter").replaceChildren(counter.element);
    $("who-answers").textContent = assistant.isSample
      ? "A sample script answers now, not an AI. Add a key to talk to a real one."
      : assistant.needsKey ? "Add your own AI key to talk to this counter." : `${assistant.modelName} answers, on your key.`;
    $("key").append(keyPanel(assistant));
    $("key").closest("details").open = assistant.needsKey;
    $("read").addEventListener("click", async () => {
      notebook.open($("notes").value);
      $("read").disabled = true;
      $("reading").textContent = "Reading your notes";
      const answer = await counter.send("Read my notebook and draft my slip.");
      $("read").disabled = false;
      $("reading").textContent = notebook.rows ? "Your rows are ready. Check every one." : answer ? "No rows were drafted. The counter's last message says why." : "The AI could not be reached. The counter's last message says why.";
    });
  } catch (error) {
    $("counter").replaceChildren(h("p", { class: "problem" }, `The assistant could not start. ${error.message}`));
  }
  $("ask").classList.add("ready");
  // Shown only now: before the counter was ready, a visitor (or the organizers' checker)
  // could take the notes box for the message box.
  $("notebook").hidden = false;
  if (location.hash === "#notebook") $("notebook").scrollIntoView(); // they came for this part before it was here
}
$("notes").addEventListener("input", () => notebook.open($("notes").value));

/** Which of the three steps the owner is at. */
function step(now) {
  [...$("steps").children].forEach((item, index) => {
    item.classList.toggle("done", index < now);
    if (index === now) item.setAttribute("aria-current", "step"); else item.removeAttribute("aria-current");
  });
}

function draw() {
  const rows = notebook.rows;
  const out = $("draft");
  out.replaceChildren();
  $("seal").hidden = !rows;
  $("nothing-yet").hidden = Boolean(rows);
  $("sealed").replaceChildren();
  step(rows ? 1 : 0);
  if (!rows) return;
  const keep = () => h("input", { type: "checkbox", checked: true, "aria-label": "Keep this row" });
  const item = (source, text, ...fields) => {
    const box = keep();
    const node = h("li", {}, h("label", {}, box, h("span", {}, text)), ...fields, h("q", { class: "source" }, source));
    return { node, box };
  };
  const list = (title, items) => items.length ? h("section", {}, h("h3", {}, title), h("ul", {}, ...items.map((entry) => entry.node))) : null;
  rows.view = {
    debts: rows.debts.map((debt) => {
      const tally = h("input", { type: "text", value: debt.tally, "aria-label": `Tally shared with ${debt.who}`, placeholder: "Tally both shops wrote down", spellcheck: "false" });
      const make = h("button", { type: "button", class: "quiet", onclick: () => { tally.value = newTally(); } }, "Make a tally");
      const entry = item(debt.text, debt.dir === "owe" ? `I owe ${debt.who} ${pesos(debt.centavos)}` : `${debt.who} owes me ${pesos(debt.centavos)}`, h("div", { class: "tally" }, tally, debt.tally ? null : make));
      return { ...entry, debt, tally };
    }),
    wants: rows.wants.map((want) => {
      const cap = h("input", { type: "text", inputmode: "decimal", value: pesos(want.cap), "aria-label": `Most I would take: ${want.note}` });
      return { ...item(want.text, want.note, h("div", { class: "tally" }, h("span", {}, "up to"), cap)), want, cap };
    }),
    offers: rows.offers.map((offer) => ({ ...item(offer.text, offer.note), offer })),
  };
  for (const part of [list("Debts", rows.view.debts), list("Instead of cash, I would take", rows.view.wants), list("I can give", rows.view.offers)]) if (part) out.append(part);
  if (rows.dropped.length) out.append(h("p", { class: "problem" }, `${rows.dropped.length} row${rows.dropped.length > 1 ? "s were" : " was"} left out: ${rows.dropped.map((entry) => `line ${entry.line}, ${entry.reason}`).join(" ")}`));
}
notebook.addEventListener("change", draw);

$("seal").addEventListener("submit", async (event) => {
  event.preventDefault();
  const say = (text) => { $("sealed").replaceChildren(h("p", { class: "problem" }, text)); };
  try {
    const { debts, wants, offers } = notebook.rows.view;
    const keys = JSON.parse($("keys").value);
    const owner = {
      debts: debts.filter((entry) => entry.box.checked).map(({ debt, tally }) => {
        try { cleanTally(tally.value); } catch { throw new Error(`The debt with ${debt.who} needs a tally that both of you wrote down. Make one and share it, or untick this debt.`); }
        return { dir: debt.dir, centavos: debt.centavos, tally: tally.value };
      }),
      wants: wants.filter((entry) => entry.box.checked).map(({ want, cap }, index) => {
        const centavos = parsePesos(cap.value);
        if (!centavos) throw new Error(`The limit for "${want.note}" is not an amount.`);
        return { id: `w${index + 1}`, note: want.note, cap: centavos };
      }),
      offers: offers.filter((entry) => entry.box.checked).map(({ offer }, index) => ({ id: `o${index + 1}`, note: offer.note })),
    };
    const slip = await sealSlip(owner, { stall: SHOP_ID, streetKey: keys.streetKey, signingKey: await importSigningKey(keys.privateKey) });
    const link = h("a", { href: URL.createObjectURL(new Blob([JSON.stringify(slip, null, 2)], { type: "application/json" })), download: "slip.json", class: "button" }, "Download slip.json");
    $("sealed").replaceChildren(h("div", { class: "done sheet" }, h("h3", {}, "Your slip is sealed"), h("p", {}, `It holds ${count(owner.debts, "debt")}, ${count(owner.wants, "want")} and ${count(owner.offers, "offer")}. Put this file next to your page to publish it.`), link));
    step(2);
    $("sealed").scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  } catch (error) {
    say(error instanceof SyntaxError ? "Open the shop key file first." : error.message);
  }
});
$("keyfile").addEventListener("change", async (event) => { $("keys").value = (await event.target.files[0]?.text()) || ""; });
if (SAMPLE) {
  const read = async (file) => (await fetch(file)).text();
  [$("notes").value, $("keys").value] = await Promise.all([read("sample-notebook.txt"), read("sample-keys.json")]);
}
notebook.open($("notes").value);
await start();
