// Draws the square: stalls in a ring, one string of bulbs around them, and the banknote
// that travels along it. It knows nothing about debts.
import { h } from "./web/dom.js";
import { stallArt } from "./web/stall-art.js";

const SVG = "http://www.w3.org/2000/svg";
export const s = (tag, props = {}, ...children) => {
  const node = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(props)) node.setAttribute(name, value);
  node.append(...children);
  return node;
};
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const BULBS = 7;
const ROOF = 0.13; // how far down the picture the roof starts

/** The note. It is worth zero, and it says so. */
function banknote() {
  const rosette = Array.from({ length: 9 }, (_, i) => s("ellipse", { cx: "60", cy: "28", rx: "17", ry: "7", transform: `rotate(${i * 20} 60 28)` }));
  const waves = Array.from({ length: 5 }, (_, i) => s("path", { d: `M8 ${12 + i * 8} q6.500 -7 13 0 t13 0 M86 ${12 + i * 8} q6.500 -7 13 0 t13 0` }));
  const word = (props, text) => { const node = s("text", props); node.textContent = text; return node; };
  return s("svg", { viewBox: "0 0 120 56", "aria-hidden": "true" },
    s("rect", { width: "120", height: "56", rx: "5", fill: "#fff1c9" }),
    s("g", { fill: "none", stroke: "#b3761c", "stroke-width": ".7" }, s("rect", { x: "4", y: "4", width: "112", height: "48", rx: "2.500" }), ...waves, ...rosette),
    s("circle", { cx: "60", cy: "28", r: "11.500", fill: "#fff1c9", stroke: "#b3761c", "stroke-width": "1" }),
    word({ x: "60", y: "34.500", class: "zero-peso", "text-anchor": "middle" }, "0"));
}

export class StreetView {
  constructor({ square, root, note, stalls, onPick, locked = false }) {
    Object.assign(this, { square, root, note, stalls, locked, at: null, landing: [] });
    note.append(banknote());
    this.string = s("svg", { class: "string", "aria-hidden": "true" });
    this.wire = s("path", { class: "wire" });
    this.legs = stalls.map(() => Array.from({ length: BULBS }, () => s("g", { class: "bulb" }, s("circle", { r: "9" }), s("circle", { r: "3" }))));
    this.string.append(this.wire, ...this.legs.flat());
    square.prepend(this.string);
    this.nodes = new Map();
    stalls.forEach((stall, index) => {
      const input = h("input", { type: "radio", name: "stall", value: stall.id, "aria-label": stall.name, onchange: () => onPick(stall.id) });
      const words = h("span", { class: "state" });
      const turn = index / stalls.length * 2 * Math.PI; // the first stall stands at the front
      const view = Math.abs(Math.sin(turn)) < 0.2 ? "front" : "side";
      const node = h("label", { class: "stall" }, input, stallArt(stall.trade, view), h("span", { class: "under" }, h("span", { class: "name" }, stall.name), h("span", { class: "short", "aria-hidden": "true" }, stall.name.split(" ")[0]), words));
      this.seat(node, index, Math.sin(turn), Math.cos(turn));
      node.style.setProperty("--stall", stall.color);
      root.append(node);
      this.nodes.set(stall.id, { node, input, words, art: node.querySelector(".art") });
    });
    new ResizeObserver(() => this.follow(0)).observe(square);
    // The last word on where a stall is: the moment it arrives. Holds on slow computers and without motion too.
    square.addEventListener("transitionend", (event) => { if (event.target.matches(".stall") && event.propertyName === "translate") this.follow(0); });
    for (const picture of root.querySelectorAll("img")) picture.addEventListener("load", () => this.follow(0), { once: true });
  }

  /** Where a stall stands in the ring. near is 1 at the front of the square and -1 at the back. */
  seat(node, index, side, near) {
    const set = (name, value) => node.style.setProperty(name, value.toFixed(3));
    set("--side", Math.abs(side) < 0.2 ? 0 : Math.sign(side));
    set("--near", near);
    set("--back", near > 0 ? 0 : 1);
    set("--slot", (index + 0.5) / this.stalls.length - 0.5);
    node.classList.toggle("looks-left", side > 0.2);
  }

  /** @param {Record<string, {lit?: boolean, words?: string, tone?: string}>} states */
  show(me, states, busy) {
    for (const stall of this.stalls) {
      const { node, input, words } = this.nodes.get(stall.id);
      const state = states[stall.id] || {};
      input.checked = stall.id === me;
      input.disabled = busy || this.locked;
      node.classList.toggle("mine", stall.id === me);
      if (!this.opening) node.classList.toggle("lit", Boolean(state.lit));
      node.dataset.tone = state.tone || "";
      const said = state.words || (stall.id === me ? "Your stall" : "");
      if (words.textContent !== said) words.textContent = said;
    }
  }

  // ---------------------------------------------------------------- the string of bulbs
  roof(id) {
    const box = this.nodes.get(id).art.getBoundingClientRect();
    const base = this.square.getBoundingClientRect();
    return { x: box.left - base.left + box.width / 2, y: box.top - base.top + box.height * ROOF, size: box.width };
  }

  /** The way from one stall to the next: along the string for neighbours, over the square for others. */
  way(from, to) {
    const a = this.roof(from);
    const b = this.roof(to);
    const gap = Math.abs(this.stalls.findIndex(({ id }) => id === from) - this.stalls.findIndex(({ id }) => id === to));
    const far = Math.hypot(a.x - b.x, a.y - b.y);
    const next = gap === 1 || (gap === this.stalls.length - 1 && !this.inRow);
    const bend = next ? far * 0.17 : -Math.min(110, far * 0.22);
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 + bend };
    // On a phone the words are between the front and the back stalls, so the string hugs the edge.
    const wide = this.square.clientWidth;
    if (next && wide <= 960 && Math.abs(a.y - b.y) > Math.abs(a.x - b.x)) mid.x = mid.x < wide / 2 ? -mid.x * 0.85 : wide + (wide - mid.x) * 0.85;
    // On a wide page the headline is between the two stalls at the back, so that string goes over it.
    if (next && wide > 960 && !this.inRow && Math.abs(mid.x - wide / 2) < wide * 0.05) mid.y = 40 - (a.y + b.y) / 2;
    return (t) => ({ x: (1 - t) ** 2 * a.x + 2 * t * (1 - t) * mid.x + t * t * b.x, y: (1 - t) ** 2 * a.y + 2 * t * (1 - t) * mid.y + t * t * b.y });
  }

  drawString() {
    const tops = this.stalls.map(({ id }) => this.roof(id).y);
    this.inRow = Math.max(...tops) - Math.min(...tops) < 12;
    let wire = "";
    this.stalls.forEach(({ id }, index) => {
      const last = index === this.stalls.length - 1;
      const way = this.way(id, this.stalls[(index + 1) % this.stalls.length].id);
      const hide = last && this.inRow; // stalls in one row: the string has two ends
      this.legs[index].forEach((bulb, place) => {
        const { x, y } = way((place + 1) / (BULBS + 1));
        bulb.setAttribute("transform", `translate(${x.toFixed(1)} ${(y + 5).toFixed(1)})`);
        bulb.classList.toggle("away", hide);
      });
      if (!hide) wire += Array.from({ length: 13 }, (_, i) => { const { x, y } = way(i / 12); return `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`; }).join("");
    });
    this.wire.setAttribute("d", wire);
    if (!this.flight) this.put(this.at);
    if (this.redraw) this.redraw();
  }

  /** The stalls change places: around the words, or in a row above them. */
  move(layout) {
    const stage = this.square.parentElement;
    if (stage.dataset.layout === layout) return;
    stage.dataset.layout = layout;
    this.string.classList.remove("ready");
    this.follow(1000);
  }

  /** Keep the string and the note on the stalls while the stalls move. */
  follow(ms = 0) {
    const until = this.until = Math.max(this.until || 0, performance.now() + (still() ? 0 : ms)); // a longer move goes on
    cancelAnimationFrame(this.frame);
    const step = () => {
      this.drawString();
      if (performance.now() < until) this.frame = requestAnimationFrame(step); else this.string.classList.add("ready");
    };
    step();
  }

  // ---------------------------------------------------------------- the note
  spot(point) {
    return `translate(${(point.x - this.note.offsetWidth / 2).toFixed(1)}px, ${(point.y - this.note.offsetHeight * 0.62).toFixed(1)}px)`;
  }

  place(id) {
    this.leaving = null;
    this.put(id);
  }

  put(id) {
    this.at = id;
    this.note.hidden = !id;
    if (id) this.note.style.transform = this.spot(this.roof(id));
  }

  /** Fly to another stall. */
  async fly(id, ms = 900) {
    if (!this.at || !id || this.at === id || still()) return this.place(id);
    const way = this.way(this.at, id);
    const frames = Array.from({ length: 17 }, (_, i) => ({ transform: `${this.spot(way(i / 16))} rotate(${(Math.sin(Math.PI * 2 * i / 16) * 8).toFixed(1)}deg)` }));
    this.flight?.cancel();
    this.at = id;
    const flight = this.note.animate(frames, { duration: ms, easing: "cubic-bezier(.5,.05,.25,1)" });
    this.flight = flight;
    await flight.finished.catch(() => {});
    if (this.flight !== flight) return; // a newer flight took over
    this.flight = null;
    this.place(id);
  }

  async vanish() {
    const leaving = this.leaving = {};
    if (!still() && this.at) {
      await wait(Math.max(0, this.until - performance.now())); // the stalls take their places first
      const here = this.note.style.transform;
      if (this.leaving !== leaving) return;
      this.square.classList.add("cheer");
      setTimeout(() => this.square.classList.remove("cheer"), 1600);
      await this.note.animate([{ opacity: 1, transform: here }, { opacity: 1, transform: `${here} translateY(-14px) scale(1.3)`, offset: 0.45 }, { opacity: 0, transform: `${here} translateY(-26px) scale(.6)` }], { duration: 1100, easing: "ease-in-out" }).finished.catch(() => {});
    }
    if (this.leaving === leaving) this.place(null); // unless a new round has begun
  }

  /** Once, when the page opens: the note goes around the ring and the lamps come on behind it. */
  async open(home) {
    const lit = (index) => { this.nodes.get(this.stalls[index].id).node.classList.add("lit"); };
    if (still() || document.hidden) { this.stalls.forEach((_, index) => lit(index)); this.place(home); return; }
    const mine = this.opening = {};
    for (const { node } of this.nodes.values()) node.classList.remove("lit");
    await Promise.all([...this.root.querySelectorAll("img")].map((picture) => picture.decode().catch(() => {})));
    const start = this.stalls.findIndex(({ id }) => id === home);
    this.place(home);
    for (let step = 0; step < this.stalls.length && this.opening === mine; step++) {
      const from = (start + step) % this.stalls.length;
      lit(from);
      this.light(from, true);
      await this.fly(this.stalls[(from + 1) % this.stalls.length].id, 720);
    }
    if (this.opening === mine) this.opening = null;
  }

  /** Stop the opening at once, for a visitor who is quicker than it. */
  ready() {
    if (!this.opening) return;
    this.opening = null;
    this.flight?.finish();
    this.stalls.forEach((_, index) => this.light(index, true));
  }

  light(index, on) {
    this.legs[index].forEach((bulb, place) => { bulb.style.transitionDelay = on ? `${place * 75}ms` : "0ms"; bulb.classList.toggle("lit", on); });
  }

  /** A sealed slip leaves a stall for its place in the middle. */
  deliver(id, place) {
    if (still() || !place) return;
    const from = this.roof(id);
    const square = this.square.getBoundingClientRect();
    const box = place.getBoundingClientRect();
    const to = { x: box.left - square.left + box.width / 2, y: box.top - square.top + box.height / 2 };
    const slip = h("span", { class: "slip-flying", "aria-hidden": "true" });
    this.square.append(slip);
    const at = (x, y, more) => `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) ${more}`;
    const flight = slip.animate([
      { opacity: 0, transform: at(from.x, from.y + from.size * 0.5, "scale(.6)") },
      { opacity: 1, transform: at(from.x, from.y, "scale(1)"), offset: 0.25 },
      { opacity: 1, transform: at(to.x, to.y, "scale(1.2)"), offset: 0.9 },
      { opacity: 0, transform: at(to.x, to.y, "scale(1.2)") }], { duration: 850, easing: "cubic-bezier(.4,.1,.3,1)" });
    this.landing.push(flight.finished.catch(() => {}).then(() => slip.remove()));
  }

  /** Wait for the slips in the air, so the result does not appear before them. */
  async landed() {
    await Promise.race([Promise.all(this.landing.splice(0)), wait(1000)]);
  }

  /** Draw the whole circle over the street. Only a sample street may show this. */
  ring(legs) {
    this.square.querySelector(".ring")?.remove();
    this.redraw = legs ? () => this.ring(legs) : null;
    this.square.classList.toggle("ringed", Boolean(legs));
    if (!legs || this.inRow) return; // in one row there is no room: the list in the middle says it
    const marker = s("marker", { id: "tip", viewBox: "0 0 10 10", refX: "7", refY: "5", markerWidth: "4.500", markerHeight: "4.500", orient: "auto-start-reverse" }, s("path", { d: "M0 0L10 5L0 10z" }));
    const ring = s("svg", { class: "ring", role: "img", "aria-label": legs.map((leg) => leg.label).join(". ") }, s("defs", {}, marker));
    this.square.append(ring);
    for (const leg of legs) {
      const way = this.way(leg.from, leg.to); // the string already is the circle, so the arrows follow it
      // Between a back stall and a front one, stay clear of the back stall's name.
      const [a, b] = [this.roof(leg.from), this.roof(leg.to)];
      const steep = Math.abs(a.y - b.y) > a.size * 0.8;
      const [start, end] = steep ? (a.y < b.y ? [0.45, 0.88] : [0.12, 0.55]) : [0.17, 0.83];
      const middle = !steep ? 0.5 : a.y < b.y ? 0.72 : 0.28;
      const line = Array.from({ length: 17 }, (_, i) => { const { x, y } = way(start + (end - start) * i / 16); return `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`; }).join("");
      ring.append(s("path", { d: line, "marker-end": "url(#tip)", ...(leg.swap ? { class: "swap" } : {}) }));
      const text = s("text", { x: way(middle).x, y: way(middle).y + 6 });
      text.textContent = leg.short;
      ring.append(text);
    }
  }
}
