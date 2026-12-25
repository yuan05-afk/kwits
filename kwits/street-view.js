// Draws the street and flies the banknote. It knows nothing about debts.
import { h } from "./web/dom.js";

const SVG = "http://www.w3.org/2000/svg";
const s = (tag, props = {}, ...children) => {
  const node = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(props)) node.setAttribute(name, value);
  node.append(...children);
  return node;
};
const GOODS = [[/bak|bread|panader|food|carinder/i, "bakery"], [/print|sign/i, "print"], [/motor|repair|mechan|auto/i, "repair"], [/tailor|cloth|sew/i, "tailor"], [/electric/i, "electric"]];
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

function art(stall, index) {
  const goods = GOODS.find(([word]) => word.test(stall.trade))?.[1] || "shop";
  const stripes = Array.from({ length: 8 }, (_, i) => s("path", { d: `M${10 + i * 22.5} 62 L${22 + i * 19.5} 22 h19.5 L${32.5 + i * 22.5} 62 v9 a11.25 11.25 0 0 1 -22.5 0z`, fill: i % 2 ? "#f3efe2" : "var(--stall)" }));
  const hem = Array.from({ length: 8 }, (_, i) => s("path", { d: `M${10 + i * 22.5} 62 h22.5 v9 a11.25 11.25 0 0 1 -22.5 0z`, fill: "#0c171c", opacity: ".2" }));
  return s("svg", { viewBox: "0 0 200 250", class: "art", "aria-hidden": "true" },
    s("g", { class: "glow" },
      s("path", { d: "M100 60 L-10 236 H210 Z", fill: "#ffc65c", opacity: ".13" }),
      s("ellipse", { cx: "100", cy: "240", rx: "104", ry: "13", fill: "var(--stall)", opacity: ".3" })),
    s("path", { d: "M18 60h7v178h-7zM175 60h7v178h-7z", fill: "#7b5a35" }),
    s("path", { d: "M25 108h150v78H25z", fill: "#14262d" }),
    s("path", { d: "M25 128h150v3H25zM25 150h150v3H25z", fill: "#21404a" }),
    s("use", { href: `#keeper-${(index % 5) + 1}`, x: goods === "print" ? "100" : "62", y: "104", width: "76", height: "84.700" }),
    s("use", { href: `#goods-${goods}`, x: "22", y: "134", width: "156", height: "54.600" }),
    s("path", { d: "M12 187h176v9H12z", fill: "#a87a47" }), s("path", { d: "M18 196h164v42H18z", fill: "var(--stall)" }),
    s("path", { d: "M18 196h164v42H18z", fill: "#0c171c", opacity: ".38" }), s("path", { d: "M18 196h164v5H18z", fill: "#0c171c", opacity: ".4" }),
    s("path", { d: "M36 107h10v5H36zM154 107h10v5h-10z", fill: "#51707a" }), s("path", { d: "M34 118a7 7 0 1 0 14 0a7 7 0 1 0-14 0M152 118a7 7 0 1 0 14 0a7 7 0 1 0-14 0", fill: "#ffe7a8" }),
    ...stripes, ...hem);
}

export class StreetView {
  constructor({ root, note, stalls, onPick, locked = false }) {
    Object.assign(this, { root, note, stalls, locked });
    this.nodes = new Map();
    stalls.forEach((stall, index) => {
      const input = h("input", { type: "radio", name: "stall", value: stall.id, onchange: () => onPick(stall.id) });
      const under = h("span", { class: "under" });
      const node = h("label", { class: "stall" }, input, h("span", { class: "booth" }, art(stall, index), h("span", { class: "name" }, stall.name)), under);
      node.style.setProperty("--stall", stall.color);
      root.append(node);
      this.nodes.set(stall.id, { node, input, under });
    });
    // The pad above changes size, so keep the note on its stall whenever the street moves.
    const settle = () => { if (!this.flight) this.place(this.at); this.redraw?.(); };
    new ResizeObserver(settle).observe(root.parentElement);
    addEventListener("resize", settle);
  }

  /** @param {Record<string, {lit?: boolean, dark?: boolean, words?: string, yes?: boolean}>} states */
  show(me, states, busy) {
    for (const stall of this.stalls) {
      const { node, input, under } = this.nodes.get(stall.id);
      const state = states[stall.id] || {};
      input.checked = stall.id === me;
      input.disabled = busy || this.locked;
      node.classList.toggle("lit", Boolean(state.lit));
      node.classList.toggle("dark", Boolean(state.dark));
      under.replaceChildren(...[stall.id === me ? h("span", { class: "you" }, "Your stall") : null, state.words ? h("span", { class: state.yes ? "said-yes" : "" }, state.words) : null].filter(Boolean));
    }
  }

  spot(id) {
    const box = this.nodes.get(id).node.querySelector(".art").getBoundingClientRect();
    const base = this.note.parentElement.getBoundingClientRect();
    const size = this.note.getBoundingClientRect().width || 96;
    return { x: box.left - base.left + box.width / 2 - size / 2, y: box.top - base.top - size * 0.2 };
  }

  place(id) {
    this.at = id;
    if (!id) { this.note.hidden = true; return; }
    this.note.hidden = false;
    const { x, y } = this.spot(id);
    this.note.style.transform = `translate(${x}px, ${y}px)`;
  }

  /** Fly from where the note is to another stall, in an arc. */
  async fly(id, ms = 900) {
    if (!this.at || this.at === id || still()) return this.place(id);
    const from = this.spot(this.at);
    const to = this.spot(id);
    const lift = Math.min(130, 40 + Math.hypot(to.x - from.x, to.y - from.y) / 5);
    const frames = Array.from({ length: 13 }, (_, i) => {
      const t = i / 12;
      return { transform: `translate(${from.x + (to.x - from.x) * t}px, ${from.y + (to.y - from.y) * t - Math.sin(Math.PI * t) * lift}px) rotate(${Math.sin(Math.PI * 2 * t) * 9}deg)` };
    });
    this.flight?.cancel();
    this.at = id;
    const flight = this.note.animate(frames, { duration: ms, easing: "cubic-bezier(.45,.05,.3,1)" });
    this.flight = flight;
    await flight.finished.catch(() => {});
    if (this.flight !== flight) return; // a newer flight took over
    this.flight = null;
    this.place(id);
  }

  async vanish() {
    if (!still() && this.at) {
      const { x, y } = this.spot(this.at);
      await this.note.animate([{ opacity: 1, transform: `translate(${x}px, ${y}px)` }, { opacity: 0, transform: `translate(${x}px, ${y - 70}px) scale(1.6)` }], { duration: 900, easing: "ease-out" }).finished.catch(() => {});
    }
    this.place(null);
  }

  /** Draw the whole circle over the street. Only a sample street may show this. */
  ring(legs) {
    this.root.querySelector(".ring")?.remove();
    this.redraw = legs ? () => this.ring(legs) : null;
    if (!legs) return;
    const marker = s("marker", { id: "tip", viewBox: "0 0 10 10", refX: "8", refY: "5", markerWidth: "5", markerHeight: "5", orient: "auto-start-reverse" }, s("path", { d: "M0 0L10 5L0 10z", fill: "#ffc65c", stroke: "none" }));
    const ring = s("svg", { class: "ring", role: "img", "aria-label": legs.map((leg) => leg.label).join(". ") }, s("defs", {}, marker));
    this.root.append(ring);
    const base = ring.getBoundingClientRect(); // not the street's own box: the browser starts the drawing below the legend
    const point = (id, side) => { const box = this.nodes.get(id).node.querySelector(".art").getBoundingClientRect(); return { x: box.left - base.left + box.width * (side ? 0.5 + side * 0.16 : 0.5), y: box.top - base.top + (side ? box.height * 0.94 : box.height * 0.07) }; };
    for (const leg of legs) {
      const right = this.nodes.get(leg.from).node.getBoundingClientRect().left < this.nodes.get(leg.to).node.getBoundingClientRect().left;
      // Goods go over the roofs, debts along the counters.
      const a = point(leg.from, leg.swap ? 0 : right ? 1 : -1);
      const b = point(leg.to, leg.swap ? 0 : right ? -1 : 1);
      const lift = leg.swap ? 44 : 26 + Math.abs(b.x - a.x) / 6;
      ring.append(s("path", { d: `M${a.x} ${a.y} C${a.x} ${a.y - lift} ${b.x} ${b.y - lift} ${b.x} ${b.y}`, "marker-end": "url(#tip)", ...(leg.swap ? { class: "swap" } : {}) }));
      // On a phone the stalls stand in two rows. The goods label then goes over the roof it points to, clear of the amounts.
      const twoRows = leg.swap && Math.abs(a.y - b.y) > 60;
      const text = s("text", twoRows ? { x: b.x, y: b.y - 12 } : { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - lift * 0.75 - 8 });
      text.textContent = leg.short;
      ring.append(text);
    }
  }
}
