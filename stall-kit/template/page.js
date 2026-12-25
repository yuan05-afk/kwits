// The stall's page: its goods, its counter, and the owner's notebook.
import { Assistant } from "./web/assistant.js";
import { ask, askAction } from "./web/asking.js";
import { chat } from "./web/chat.js";
import { h } from "./web/dom.js";
import { keyPanel } from "./web/key-panel.js";
import { cleanTally, importSigningKey, newTally, sealSlip } from "./core/slips.js";
import { parsePesos, pesos } from "./core/money.js";
import { notebook } from "./notebook-page.js";
import { SAMPLE, SHOP_ID } from "./stall-config.js";

const $ = (id) => document.getElementById(id);
const shop = await (await fetch("shop.json")).json();

const assistant = new Assistant({
  askContact: async (info) => (await ask({ title: `Ask ${info.peerLabel}?`, body: [h("p", {}, info.requestText)], choices: [{ label: "Yes, ask", value: "allow", main: true }], no: "No" })) || "decline",
  askAction,
});
try {
  await assistant.start();
  const counter = chat({
    assistant, label: `Ask ${shop.name}`, placeholder: "Ask about goods, hours, or a swap", them: shop.name,
    suggestions: ["What do you sell, and when are you open?", "What would you take instead of cash?"],
  });
  $("counter").append(counter.element);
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
    $("reading").textContent = notebook.rows ? "Check every row below." : answer ? "No rows were drafted. The counter's last message says why." : "The AI could not be reached. The counter's last message says why.";
  });
} catch (error) {
  $("counter").append(h("p", { class: "problem" }, `The assistant could not start. ${error.message}`));
}

// Shown only now: before the counter was ready, a visitor (or the organizers' checker)
// could take the notes box for the message box.
$("notebook").hidden = false;
$("notes").addEventListener("input", () => notebook.open($("notes").value));
if (SAMPLE) $("notes").value = await (await fetch("sample-notebook.txt")).text();
notebook.open($("notes").value);

function draw() {
  const rows = notebook.rows;
  const out = $("draft");
  out.replaceChildren();
  $("seal").hidden = !rows;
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
  const say = (text) => { $("sealed").textContent = text; };
  try {
    const { debts, wants, offers } = notebook.rows.view;
    const keys = JSON.parse($("keys").value);
    const owner = {
      debts: debts.filter((entry) => entry.box.checked).map(({ debt, tally }) => {
        try { cleanTally(tally.value); } catch { throw new Error(`The debt with ${debt.who} needs a tally that both of you wrote down.`); }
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
    const link = h("a", { href: URL.createObjectURL(new Blob([JSON.stringify(slip, null, 2)], { type: "application/json" })), download: "slip.json" }, "Download slip.json");
    $("sealed").replaceChildren(`Sealed: ${owner.debts.length} debts, ${owner.wants.length} wants, ${owner.offers.length} offers. Put this file next to your page to publish it. `, link);
  } catch (error) {
    say(error instanceof SyntaxError ? "Open the stall key file first." : error.message);
  }
});
$("keyfile").addEventListener("change", async (event) => { $("keys").value = (await event.target.files[0]?.text()) || ""; });
if (SAMPLE) $("keys").value = await (await fetch("sample-keys.json")).text();
