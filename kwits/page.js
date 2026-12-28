// The page: turns what is on the table into one decision at a time.
import { ask, askAction } from "./web/asking.js";
import { h } from "./web/dom.js";
import { parsePesos, pesos } from "./core/money.js";
import { seal, still } from "./web/engraving.js";
import { Ring } from "./ring.js";
import { table } from "./the-table.js";

const $ = (id) => document.getElementById(id);
const { street } = table;
const name = (id) => table.stall(id).name;
const list = (names) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
const button = (label, onclick, quiet) => h("button", { type: "button", class: quiet ? "quiet" : "", onclick }, label);
const COUNT_ONCE = "Write it in your notebook and seal a new slip, so it is not counted twice.";
const RULES = "Kwits moves no money. Your invoices stay as they are, and trading goods can still be taxed. Not legal or tax advice.";

let mode = "start"; // start, asking, deal, refused, none, lost, settled
let busy = false; // true while the note flies or the AI works
let askAll = false; // the visitor said yes to all stalls, for this one search
let problem = "";
let asked = false; // the visitor let Kwits contact at least one stall in this search
let bringing = null; // the owner's own slip, on its way
const openSlips = new Set(); // the stalls whose own slip the visitor chose to read here
const contact = {}; // what happened with each stall in this search

const view = new Ring({ square: $("square"), place: $("ring-place"), root: $("street"), stalls: street.stalls, locked: !street.sample, onPick: (id) => table.sitAt(id) });

// ---------------------------------------------------------------- the street
function drawStreet() {
  const states = {};
  for (const { id } of street.stalls) {
    const said = table.deal?.answers[id];
    if (table.deal && said === undefined) states[id] = { tone: "off", words: "Not in it" };
    else if (said === true) states[id] = { filled: true, tone: "yes", words: "Said yes" };
    else if (said === false) states[id] = { tone: "no", words: "Said no" };
    else if (contact[id] === "gone") states[id] = { tone: "no", words: "No answer" };
    else if (contact[id] === "asking") states[id] = { words: "Asking" };
    else if (contact[id] === "in") states[id] = { filled: mode === "asking", words: table.deal && mode !== "asking" ? "To answer" : "Slip is in" };
    else states[id] = { words: table.deal && mode !== "asking" ? "To answer" : "" };
  }
  view.show(table.me, states, busy);
  view.mood(mood());
  $("minding").textContent = street.sample ? `You run ${name(table.me)}. Pick another shop to switch.` : table.ready ? `You run ${name(table.me)}.` : "Open your shop key file below to start.";
  for (const row of document.querySelectorAll(".asks li")) {
    const is = contact[row.dataset.id] || "";
    row.dataset.is = is;
    row.lastChild.textContent = { asking: "Asking", in: "Slip is in", gone: "No answer" }[is] || "Waiting";
  }
}

/** Debt is a tangle. It gets calmer with every yes, and becomes one line when the last owner agrees. */
function mood() {
  if (mode === "settled") return { calm: 1, ink: 1, green: 1 };
  if (mode === "deal") { const said = Object.values(table.deal.answers); return { calm: 0.72 * said.filter((yes) => yes === true).length / said.length, ink: 1 }; }
  if (mode === "asking") return { calm: 0, ink: 0.3 + 0.7 * Object.values(contact).filter((is) => is === "in").length / street.stalls.length };
  return { calm: 0, ink: mode === "start" ? 1 : 0.4 };
}

// ---------------------------------------------------------------- the pad
let shown = "start"; // the mode on screen
let settledFor = ""; // whose side of the result is on screen

// The ring goes around the words at the start and at the end. While there is a decision, it stands beside it.
const narrow = matchMedia("(max-width: 1180px)");
const layoutNow = () => (mode === "start" || (mode === "settled" && !narrow.matches) ? "open" : "side");
narrow.addEventListener("change", () => { view.move(layoutNow()); showCircle?.(); });
let showCircle = null; // draws the whole circle again after a change of layout

const CLEAR = 520; // how long the ring needs to leave the words free
function pad(...content) {
  const node = $("pad");
  $("opening").hidden = content.length > 0;
  node.hidden = !content.length;
  node.replaceChildren(...content.flat().filter(Boolean));
  if (mode === shown) return;
  shown = mode;
  // The ring moves first, and the words wait until it is out of their way.
  const moves = view.move(layoutNow());
  if (!still()) for (const part of [node.hidden ? $("opening") : node, $("progress")]) part.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500, delay: moves ? CLEAR : 0, fill: "backwards", easing: "cubic-bezier(.22,1,.36,1)" });
}
const votes = (answers) => {
  const all = Object.values(answers);
  const yes = all.filter((said) => said === true).length;
  return h("div", { class: "votes" }, h("span", { "aria-hidden": "true" }, ...all.map((_, index) => h("i", { class: index < yes ? "yes" : "" }))), h("p", {}, `${yes} of ${all.length} owners have agreed.`));
};
const title = (text) => h("h2", { id: "pad-title" }, text);
const again = () => button("Start again", () => { reset(); }, true);

function reset() {
  for (const id of Object.keys(contact)) delete contact[id];
  showCircle = null;
  view.ring(null);
  mode = "start";
  asked = false;
  table.clear();
  progress("");
  view.place(table.me);
  $("headline").focus({ preventScroll: true });
  toStage();
}

function drawPad() {
  if (mode === "start") return pad();
  if (mode === "asking") {
    return pad(title("Asking the street"), h("p", {}, "Each shop hands over a sealed slip. Your AI reads only what they would take or give."),
      h("ul", { class: "asks" }, ...street.stalls.map(({ id }) => { const row = h("li", {}, h("span", {}, name(id)), h("span", {}, "Waiting")); row.dataset.id = id; return row; })));
  }
  if (mode === "lost") {
    return pad(title(table.fromLink || /note|signed/i.test(problem) ? "That did not work" : "The search stopped"), h("p", {}, problem || "The AI did not finish the search."), h("p", {}, "Nothing changed for anyone."),
      h("div", { class: "row" }, button("Try again", find), button("Look without AI, debts only", withoutAi, true), again()));
  }
  if (mode === "none") return noCircle();
  if (mode === "refused") return refused();
  if (mode === "settled") return shown === "settled" && settledFor === table.me ? null : settled(); // a press on this screen is not undone
  return deal();
}

function deal() {
  const { circle, answers } = table.deal;
  const side = table.sideOf(table.me);
  const total = circle.shops.length;
  if (!side) return pad(title(`${pesos(circle.debtGone)} of debt can go`), h("p", {}, "Your shop is not in this circle, so nothing changes for you. Pick a shop that is in it."), h("div", { class: "row" }, again()));
  if (side.mine === true) {
    return pad(title("You said yes"), votes(answers), h("p", {}, "Nothing changes until all of them agree."),
      h("p", {}, street.sample ? "On this sample street you can play the other owners too: pick a shop, or let them all agree." : "Send the note to the next owner. They open it, look at their own side, and pass it on."),
      h("div", { class: "row" }, street.sample ? button("Let the others say yes", othersSayYes) : null, button("Pass the note as a link", passNote, street.sample), button("Cancel it all", () => refuse(), true)),
      h("div", { id: "pass" }));
  }
  return pad(title(`${pesos(circle.debtGone)} of debt can go`),
    h("p", {}, `${total} shops are in a circle. This is your side, ${name(table.me)}:`),
    h("ul", { class: "side" }, ...side.words.map((words) => h("li", {}, words))),
    leftOut(),
    side.takesSwap ? lowerForm(side.takesSwap) : null,
    h("div", { class: "row" }, button("Yes, cancel it", sayYes), button("No", () => refuse(), true)),
    votes(answers), h("p", { class: "small" }, `One no cancels everything. ${RULES}`));
}

/** The note itself, as a link. Everything is inside it, locked, so no server is needed. */
async function passNote() {
  const link = `${location.origin}${location.pathname}#note=${await table.pack()}`;
  const field = h("input", { type: "text", readonly: true, value: link, "aria-label": "Link with the note", onfocus: (event) => event.target.select() });
  const said = h("p", { class: "small", role: "status" }, "Only someone with this street's key can open it. It carries every yes so far.");
  $("pass")?.replaceChildren(h("div", { class: "copy" }, field, button("Copy", async () => {
    try { await navigator.clipboard.writeText(link); said.textContent = "Copied. Send it to the next owner."; } catch { field.focus(); said.textContent = "Press Ctrl and C to copy it."; }
  }, true)), said);
  field.focus();
}

/** Name the shops that are missing, so nobody thinks this is the whole street. */
function leftOut() {
  if (!table.found) return null; // this circle came in a note from another owner
  const gone = street.stalls.filter(({ id }) => !table.found.opened.includes(id)).map((stall) => stall.name);
  return gone.length ? h("p", {}, `${list(gone)} did not hand over a slip, so ${gone.length > 1 ? "they were" : "it was"} left out.`) : null;
}

function lowerForm(swap) {
  const input = h("input", { id: "lower", type: "text", inputmode: "decimal", value: pesos(table.deal.circle.centavos) });
  const note = h("p", { class: "small", role: "status" });
  const change = () => {
    const centavos = parsePesos(input.value);
    if (!centavos) { note.textContent = "Write an amount in pesos, such as 5,000."; input.focus(); return; }
    if (centavos >= table.deal.circle.centavos) { note.textContent = "That is not lower. The amount stays as it is."; input.focus(); return; }
    const [taker, want] = swap.id.split(">")[0].split("/");
    act(async () => { await table.lower(taker, want, centavos); showResult(); });
  };
  return h("details", {}, h("summary", {}, "Take less of it"), h("div", { class: "fields" }, h("label", { for: "lower" }, "Most I would take, in pesos"), input), h("div", { class: "row" }, button("Use this limit", change, true)), note);
}

function insteadForm() {
  const words = h("input", { id: "instead", type: "text", maxlength: "120", placeholder: "For example: food for our Saturday crew" });
  const cap = h("input", { id: "instead-cap", type: "text", inputmode: "decimal", placeholder: "5,000" });
  const note = h("p", { class: "small", role: "status" });
  const look = () => {
    const centavos = parsePesos(cap.value);
    if (words.value.trim().length < 3) { note.textContent = "Say what you would take."; words.focus(); return; }
    if (!centavos) { note.textContent = "Write the most you would take, in pesos, such as 5,000."; cap.focus(); return; }
    try { table.wantInstead(table.me, words.value, centavos); } catch (error) { note.textContent = error.message; return; }
    search(`I own ${name(table.me)}. I would take this instead: "${words.value.trim()}". Look again.`);
  };
  return h("form", { onsubmit: (event) => { event.preventDefault(); look(); } },
    h("div", { class: "fields" }, h("label", { for: "instead" }, "What would you take instead of cash?"), words, h("label", { for: "instead-cap" }, "Up to, in pesos"), cap),
    note, h("div", { class: "row" }, h("button", { type: "submit" }, "Look again with this")));
}

function refused() {
  const refuser = Object.entries(table.deal.answers).find(([, said]) => said === false)[0];
  const swap = refuser === table.me ? table.sideOf(table.me)?.takesSwap || table.sideOf(table.me)?.givesSwap : null;
  const takes = refuser === table.me && table.sideOf(table.me)?.takesSwap;
  const retry = (left) => act(async () => { await table.without(left); showResult(); });
  return pad(title(refuser === table.me ? "You said no" : `${name(refuser)} said no`),
    h("p", {}, "The whole circle is off. Every debt stays exactly as it was."),
    takes ? insteadForm() : null,
    h("div", { class: "row" },
      swap ? button("Look again without this swap", () => retry({ swap: swap.id }), Boolean(takes)) : button(`Look again without ${refuser === table.me ? "my shop" : name(refuser)}`, () => retry({ shop: refuser })),
      again()));
}

function noCircle() {
  if (!asked) return pad(title("No shop was asked"), h("p", {}, "You said no, so Kwits contacted nobody. Nothing changed for anyone."), h("div", { class: "row" }, button("Ask the street", find), again()));
  if (!table.found?.opened.length) {
    return pad(title("No shop answered"), h("p", {}, "Every site on this street may be offline, or your connection is. Nothing changed for anyone."), h("div", { class: "row" }, button("Ask the street again", find), again()));
  }
  const missing = leftOut();
  return pad(title("No way out today"),
    h("p", {}, "The debts and swaps on the table do not close into a circle. Nothing changed for anyone."),
    missing,
    h("p", {}, "One more swap may close it."), insteadForm(), h("div", { class: "row" }, missing ? button("Ask the street again", find, true) : null, again()));
}

function settled() {
  const { circle } = table.deal;
  const receipt = table.receipt();
  settledFor = table.me;
  const whole = h("ol", { class: "circle-list" }, ...circle.legs.map((leg) => h("li", {}, h("span", {}, leg.kind === "swap" ? `${name(leg.from)} takes goods from ${name(leg.to)}` : `${name(leg.from)} owed ${name(leg.to)}`), h("strong", {}, pesos(leg.centavos)))));
  const count = h("span", { class: "count" }, (circle.debtGone / 100).toLocaleString("en-US"));
  showCircle = null;
  const side = table.sideOf(table.me);
  const print = h("p", { class: "small", role: "status" }, COUNT_ONCE);
  const link = receipt && h("a", { class: "button", href: URL.createObjectURL(new Blob([JSON.stringify(receipt, null, 2)], { type: "application/json" })), download: `kwits-receipt-${table.me}.json` }, "Download my signed receipt");
  pad(h("h2", { id: "pad-title", class: "settled" }, count, " ", h("span", { class: "rest" }, "pesos of debt gone. 0 pesos moved.")),
    h("p", { class: "mine" }, side ? side.words.join(" ") : "Your shop was not in this circle."),
    h("div", { class: "row" }, link, street.sample ? ringButton(circle, whole, print) : button("Copy the finished note for the others", passNote, true), again()), street.sample ? whole : null, h("div", { id: "pass" }), print);
  return count;
}

function ringButton(circle, whole, print) {
  const legs = circle.legs.map((leg) => ({
    from: leg.from, to: leg.to, swap: leg.kind === "swap", short: leg.kind === "swap" ? "goods instead" : pesos(leg.centavos),
    label: leg.kind === "swap" ? `${name(leg.from)} takes ${pesos(leg.centavos)} of goods from ${name(leg.to)}` : `${name(leg.from)} owed ${name(leg.to)} ${pesos(leg.centavos)}`,
  }));
  let on = false;
  // On the ring itself when there is room, and as a list when there is not.
  showCircle = () => { const drawn = view.ring(on && layoutNow() === "open" ? legs : null); whole.classList.toggle("shown", on && !drawn); };
  const toggle = h("button", { type: "button", class: "quiet", "aria-pressed": "false", onclick: () => {
    on = !on;
    showCircle();
    toggle.setAttribute("aria-pressed", String(on));
    print.textContent = on ? "Only this sample street shows it. A real owner sees just their own side." : COUNT_ONCE;
  } }, "Show the whole circle");
  return toggle;
}

// ---------------------------------------------------------------- what happens
const progress = (text) => { $("progress").textContent = text; };
const draw = () => { drawStreet(); drawPad(); lock(); };
const lock = () => { $("find").disabled = busy; for (const item of $("pad").querySelectorAll("button, input")) item.disabled = busy; };

/** Run one thing at a time, and never leave the page stuck. */
async function act(work) {
  if (busy) return;
  busy = true;
  drawStreet();
  lock();
  try { await work(); } catch (error) { problem = error.message; mode = "lost"; } finally { busy = false; draw(); }
}

function showResult() {
  for (const { id } of street.stalls) { if (table.found?.opened.includes(id)) contact[id] = "in"; else if (asked) contact[id] = "gone"; else delete contact[id]; }
  mode = table.deal ? "deal" : "none";
  progress("");
  draw();
  view.place(table.deal && table.sideOf(table.me) ? table.me : null);
  $("pad").focus({ preventScroll: true });
  toStage();
}

/** The decision may be above the screen, for example when the owner asked in the chat. */
function toStage() {
  if (scrollY > 80) scrollTo({ top: 0, behavior: still() ? "auto" : "smooth" });
}

/** Send one message to the go-between and wait for its circle. */
async function search(message) {
  await act(async () => {
    table.found = null;
    table.deal = null;
    problem = "";
    mode = "asking";
    view.ring(null);
    draw();
    progress("Waiting for the first answer.");
    const slow = setTimeout(() => progress("Still working. Some AI models need up to 90 seconds."), 15000);
    try {
      await starting; // a quick visitor can press before the go-between is here
      const answer = await talk.send(message);
      if (table.found) return showResult();
      problem = answer ? "The AI answered without looking for a circle." : "The AI could not be reached, or it stopped before the end. The go-between's last message says why.";
      mode = "lost";
      progress("");
    } finally {
      clearTimeout(slow);
      askAll = false;
    }
  });
}

/** A stall is a separate site, even your own, so nothing is fetched before a yes. */
function agreed() {
  const { me } = table;
  asked = true;
  if (table.slips[me]) return null;
  return bringing ||= table.bringOwnSlip()
    .then(() => { contact[me] = "in"; }, () => { contact[me] = "gone"; })
    .finally(() => { bringing = null; drawStreet(); });
}

async function find() {
  if (busy) return;
  if (!table.ready) { progress("Open your shop key file first."); $("stall-key")?.focus(); return; }
  view.ready();
  const { me } = table;
  for (const id of Object.keys(contact)) delete contact[id];
  view.place(null);
  table.clear();
  asked = false;
  const others = street.stalls.filter(({ id }) => id !== me).slice(0, 4).map((stall) => stall.name);
  await search(`I own ${name(me)}. Find a way out. Ask ${others.join(", ")}.`);
}

async function withoutAi() {
  if (busy) return;
  const answer = await ask({
    title: "Open the sealed slips?",
    body: [h("p", {}, `Kwits wants to fetch the slips of ${list(street.stalls.map((stall) => stall.name))} from their own sites. It sends them nothing. Plain code then looks for a circle of debts.`)],
    choices: [{ label: "Open the slips", value: "all", main: true }], no: "Do not open",
  });
  if (answer !== "all" || busy) return;
  asked = true;
  await act(async () => { await table.lookWithoutAi(); showResult(); });
}

/** The next owner in street order who has not answered. The order says nothing about debts. */
function nextOwner() {
  const ids = street.stalls.map((stall) => stall.id);
  const from = ids.indexOf(table.me);
  return [...ids.slice(from + 1), ...ids.slice(0, from + 1)].find((id) => table.deal.answers[id] === null);
}

async function agree(id) {
  await table.yes(id);
  drawStreet();
  if (table.deal.status !== "settled") return;
  await view.fly(table.me);
  mode = "settled";
  const count = settled();
  drawStreet();
  toStage();
  await Promise.all([view.vanish(), countUp(count, table.deal.circle.debtGone / 100, narrow.matches ? 0 : CLEAR)]);
}

async function sayYes() {
  await act(() => agree(table.me));
  if (mode !== "deal" || table.deal?.status !== "waiting") return;
  view.fly(nextOwner()); // it flies while the page is ready for the next press
}

const othersSayYes = () => act(async () => {
  for (let id = nextOwner(); id; id = nextOwner()) {
    await view.fly(id, 750);
    await agree(id);
    if (table.deal.status !== "waiting") break;
    drawPad();
    lock();
  }
});

function refuse() {
  if (busy) return;
  mode = "refused";
  table.no(table.me);
  view.place(null);
  progress("");
  draw();
  $("pad").focus({ preventScroll: true });
}

/** Count up. Every digit keeps its place meanwhile, so the number does not shake. */
async function countUp(node, total, wait = 0) {
  if (still()) return;
  const write = (value) => node.replaceChildren(...value.toLocaleString("en-US").split("").map((sign) => h("i", { class: sign === "," ? "comma" : "" }, sign)));
  write(0);
  const start = performance.now() + wait;
  await new Promise((done) => {
    const step = (now) => {
      const t = Math.min(1, Math.max(0, (now - start) / 1100));
      if (!node.isConnected || t === 1) return done();
      write(Math.round(total * (1 - (1 - t) ** 3)));
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
    setTimeout(done, 1600 + wait); // a hidden tab gets no frames
  });
  node.textContent = total.toLocaleString("en-US");
}

// ---------------------------------------------------------------- your slip
async function drawSlip() {
  const { me } = table;
  if (!table.ready) return $("slip").replaceChildren(keyFile());
  if (!openSlips.has(me)) {
    return $("slip").replaceChildren(h("p", {}, `It stays on ${name(me)}'s own site until you open it. Only you see the amounts here.`), h("div", { class: "row" }, button("Open my slip", async (event) => { event.currentTarget.disabled = true; openSlips.add(me); await drawSlip(); $("slip").focus({ preventScroll: true }); })));
  }
  try {
    const slip = await table.ownSlip(me);
    if (me !== table.me) return;
    $("slip").replaceChildren(
      h("div", { class: "sums" }, h("p", {}, "You owe", h("strong", {}, pesos(slip.owes))), h("p", {}, "You are owed", h("strong", {}, pesos(slip.owed)))),
      slip.wants.length ? h("div", {}, h("h3", {}, "Instead of cash, you would take"), h("ul", {}, ...slip.wants.map((want) => h("li", {}, `${want.note}, up to ${pesos(want.cap)}`)))) : "",
      slip.offers.length ? h("div", {}, h("h3", {}, "You can give"), h("ul", {}, ...slip.offers.map((offer) => h("li", {}, offer.note)))) : "",
      h("p", { class: "small" }, "Only you see these amounts. The other shops see a locked slip. ", h("a", { href: `${table.stall(me).origin}/` }, `Open ${name(me)}`), " to change it."));
  } catch {
    if (me === table.me) $("slip").replaceChildren(h("p", {}, `${name(me)} is not answering, so its slip cannot be read now.`), h("div", { class: "row" }, button("Try again", () => drawSlip())));
  }
}

// ---------------------------------------------------------------- the go-between
async function askContact(info) {
  const stall = street.stalls.find(({ origin }) => new URL(origin).host === info.peerOrigin);
  if (!stall) return "decline";
  if (askAll) { await agreed(); return "allow"; }
  const others = street.stalls.filter(({ id }) => id !== table.me && contact[id] !== "in");
  const every = mode === "asking" && others.length > 1;
  const count = ["", "one", "two", "three", "four"][others.length] || others.length;
  const answer = await ask({
    title: every ? "Ask the other shops?" : `Ask ${stall.name}?`,
    body: [
      h("p", {}, `Kwits wants to ${table.slips[table.me] ? "" : `open your slip at ${name(table.me)}, then `}visit ${every ? list(others.map((item) => item.name)) : stall.name}, and run ${every ? "their agents" : "its agent"} here, on your AI.`),
      h("p", {}, "It will send this, and nothing about your own debts:"), h("blockquote", {}, info.requestText)],
    choices: [...(every ? [{ label: `Ask all ${count}`, value: "all", main: true }] : []), { label: `Ask ${every ? "only " : ""}${stall.name}`, value: "allow", main: !every }],
    no: "Do not ask",
  });
  if (answer === "all") askAll = true;
  else if (answer !== "allow") return "decline";
  await agreed();
  return "allow";
}

function onEvent(event) {
  const stall = event.tool && street.stalls.find(({ id }) => id === event.tool.name);
  if (stall && event.source?.agent === "go_between") {
    if (event.type === "tool.started") contact[stall.id] = "asking";
    if (event.type === "tool.failed") contact[stall.id] = "gone";
    if (event.type === "tool.completed") contact[stall.id] = /declined|^Skipped|^Error/.test(event.resultPreview) ? "gone" : "in";
    const waiting = street.stalls.filter(({ id }) => contact[id] === "asking").map((item) => item.name);
    if (mode === "asking") progress(waiting.length ? `Asking ${list(waiting)}.` : "All answers are in. Matching what shops would take and give.");
    drawStreet();
  }
  if (event.type === "tool.started" && event.tool?.name === "website_find_way_out") progress("Plain code is looking for the circle.");
}

/** A note in the address: another owner sent it. */
async function takeNote() {
  const packed = /^#note=([\w.-]+)$/.exec(location.hash)?.[1];
  if (!packed) return;
  if (!table.streetKey) { progress("A note is waiting for you. Open your shop key file to read it."); return; }
  history.replaceState(null, "", location.pathname + location.search);
  try {
    await table.unpack(packed);
    mode = table.deal.status === "settled" ? "settled" : "deal";
    draw();
    if (mode === "deal") view.place(table.me);
    progress(mode === "deal" ? "Another owner passed you this note." : "Every owner said yes.");
  } catch (error) {
    if (table.deal) return progress(error.message); // a bad link never wipes a circle in progress
    problem = error.message;
    mode = "lost";
    draw();
  }
}
addEventListener("hashchange", takeNote);

/** A real street: this owner's key file says which stall is theirs. */
function keyFile() {
  const said = h("p", { class: "small", role: "status" });
  const file = h("input", { type: "file", id: "stall-key", accept: ".json,application/json", onchange: async () => {
    try { await table.useKeyFile(await file.files[0].text()); said.textContent = ""; await takeNote(); } catch (error) { said.textContent = error.message; }
  } });
  return h("div", {}, h("label", { for: "stall-key" }, "Open your shop key file"), file, h("p", { class: "small" }, "It stays in this page and is never sent anywhere."), said);
}

let talk = { send: async () => null };

$("sample-note").hidden = !street.sample;
$("find").addEventListener("click", find);
table.addEventListener("change", ({ detail }) => {
  if (detail === "me") { drawSlip(); if (mode === "start") { view.ready(); view.fly(table.me); } else if (!busy) view.place(mode === "deal" && table.deal?.answers[table.me] === null ? table.me : view.at); }
  if (busy) return drawStreet(); // the running step draws the pad when it knows the outcome
  if (detail === "found") return showResult(); // the owner asked in the chat
  draw();
});
for (const link of $("links").querySelectorAll("a")) link.querySelector(".stamp").append(seal(link.dataset.id, link.dataset.letter));
// Leaving the page would lose a circle in progress, so then the other pages open in a new tab.
document.addEventListener("click", (event) => { const link = event.target.closest?.("a[href]"); if (link && !link.download && !link.hash && ["asking", "deal"].includes(mode)) link.target = "_blank"; });
draw();
drawSlip();

/** The page is drawn. Now get the go-between. */
async function start() {
  try {
    const { Assistant, chat, keyPanel } = await import("./web/talking.js");
    const assistant = new Assistant({ askContact, askAction, onEvent });
    window.__kwits = { table, assistant, ready: false };
    await assistant.start();
    talk = chat({
      assistant, label: "Message to the go-between", placeholder: "Ask, or offer a swap", them: "Kwits",
      greeting: "I look for debts that go in a circle. I never move money, and I cannot agree for you.",
      suggestions: ["How does Kwits work?", "Can you move the money for us?"],
    });
    $("talk").replaceChildren(talk.element);
    $("key").append(keyPanel(assistant));
    $("own-ai").open = assistant.needsKey;
    $("ai-now").textContent = assistant.isSample ? "Sample run, no AI key" : assistant.modelName;
    $("who-answers").textContent = assistant.isSample
      ? "A sample script answers now, not an AI. It runs the same agents, rules and tools."
      : `${assistant.modelName} answers, on your key.`;
    window.__kwits.ready = true;
  } catch (error) {
    $("ai-now").textContent = "Not connected";
    $("talk").replaceChildren(h("p", { class: "problem" }, `The go-between could not start. ${error.message}`));
  }
  $("side").classList.add("ready");
}
const starting = start();
await takeNote();
if (mode === "start") view.open(table.ready ? table.me : street.stalls[0].id, document.documentElement.dataset.came === "inside");
