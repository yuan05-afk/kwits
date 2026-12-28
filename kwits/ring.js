// Draws the street as one ring: a shop at each point, and between them the lines of debt.
// It shows how tangled things are. It knows nothing about who owes whom.
import { h } from "./web/dom.js";
import { band, still } from "./web/engraving.js";

const TURN = 2 * Math.PI;
const GREEN = "11, 107, 71";
const INK = "16, 20, 18";
const mix = (a, b, t) => a + (b - a) * t;
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
/** Where the shops stand, as parts of a turn. The first is at the bottom. A tall ring leaves its sides free for words. */
const PLACES = { round: [0, 0.2, 0.4, 0.6, 0.8, 1], tall: [0, 0.115, 0.415, 0.585, 0.885, 1] };

export class Ring {
  /** @param {{square: HTMLElement, place: HTMLElement, root: HTMLElement, stalls: object[], onPick: Function, locked?: boolean}} parts */
  constructor({ square, place, root, stalls, onPick, locked = false }) {
    Object.assign(this, { square, spot: place, root, stalls, locked, at: null, legs: null, grown: stalls.length });
    this.canvas = h("canvas", { "aria-hidden": "true" });
    this.pen = this.canvas.getContext("2d");
    square.prepend(this.canvas);
    this.nodes = new Map(stalls.map((stall) => {
      const input = h("input", { type: "radio", name: "stall", value: stall.id, "aria-label": stall.name, onchange: () => onPick(stall.id) });
      const words = h("span", { class: "state" });
      const node = h("label", { class: "shop" }, input, h("span", { class: "name" }, stall.name), h("span", { class: "short", "aria-hidden": "true" }, stall.name.split(" ")[0]), words);
      root.append(node);
      return [stall.id, { node, input, words, tone: "" }];
    }));
    // Every number that can change moves like a soft spring, so a new move can begin at any time.
    this.now = {};
    this.speed = {};
    this.goal = { calm: 0, ink: 1, green: 0, token: 0 };
    new ResizeObserver(() => { this.measure(); this.jump(["x", "y", "rx", "ry", "tall", "soft"]); this.start(); }).observe(square);
    this.measure();
    this.jump();
  }

  // ---------------------------------------------------------------- where things are
  measure() {
    const base = this.square.getBoundingClientRect();
    const box = this.spot.getBoundingClientRect();
    this.width = base.width;
    this.height = base.height;
    Object.assign(this.goal, { x: box.left - base.left + box.width / 2, y: box.top - base.top + box.height / 2, rx: box.width / 2, ry: box.height / 2, tall: box.height > box.width * 1.2 ? 1 : 0, soft: this.square.parentElement.dataset.layout === "open" ? 1 : 0 });
    const sharp = Math.min(devicePixelRatio || 1, 2);
    if (this.canvas.width !== Math.round(base.width * sharp) || this.canvas.height !== Math.round(base.height * sharp)) {
      this.canvas.width = Math.round(base.width * sharp);
      this.canvas.height = Math.round(base.height * sharp);
    }
    this.sharp = sharp;
  }

  /** A point on the ring. place counts shops: 0 is the first shop, 0.5 is halfway to the second. */
  point(place) {
    const { x, y, rx, ry, tall, soft } = this.now;
    const count = this.stalls.length;
    const whole = Math.floor(place);
    const index = ((whole % count) + count) % count;
    const turn = (list) => mix(list[index], list[index + 1], place - whole);
    const even = Array.from({ length: count + 1 }, (_, i) => i / count);
    const a = TURN * (count === 5 ? mix(turn(PLACES.round), turn(PLACES.tall), tall) : turn(even));
    // Around words the ring is a little squarer than an ellipse, so its corners leave room for them.
    const bend = 2 / (2 + 0.7 * soft);
    const round = (value, power) => Math.sign(value) * Math.abs(value) ** power;
    const [side, near] = [Math.sin(a), Math.cos(a)];
    const [nx, ny] = [round(side, 2 - bend) / rx, round(near, 2 - bend) / ry];
    const far = Math.hypot(nx, ny) || 1;
    return { x: x + rx * round(side, bend), y: y + ry * round(near, bend), nx: nx / far, ny: ny / far };
  }

  jump(names = Object.keys(this.goal)) { for (const name of names) { this.now[name] = this.goal[name]; this.speed[name] = 0; } }

  /** Draw until everything has arrived, then stop. Nothing runs while the page is at rest. */
  start() {
    if (still()) this.jump();
    if (this.frame) return;
    let last = performance.now();
    const step = (time) => {
      const passed = Math.min(0.05, Math.max(0.001, (time - last) / 1000));
      last = time;
      let moving = Boolean(this.trip || this.growing);
      for (const name of Object.keys(this.goal)) {
        const away = this.now[name] - this.goal[name];
        const pull = name === "calm" || name === "green" ? 4.5 : 7.5;
        const kept = Math.exp(-pull * passed);
        const push = (this.speed[name] + pull * away) * passed;
        this.now[name] = this.goal[name] + (away + push) * kept;
        this.speed[name] = (this.speed[name] - pull * push) * kept;
        if (Math.abs(away) > 0.002 || Math.abs(this.speed[name]) > 0.002) moving = true; else { this.now[name] = this.goal[name]; this.speed[name] = 0; }
      }
      this.draw();
      this.frame = moving ? requestAnimationFrame(step) : 0;
      this.square.classList.toggle("resting", !moving);
    };
    this.square.classList.remove("resting");
    this.draw();
    this.frame = requestAnimationFrame(step);
  }

  draw() {
    const { pen, sharp, now } = this;
    if (!now.rx) return;
    pen.setTransform(sharp, 0, 0, sharp, 0, 0);
    pen.clearRect(0, 0, this.width, this.height);
    const reach = TURN * Math.sqrt((now.rx ** 2 + now.ry ** 2) / 2) / this.stalls.length;
    const amp = Math.min(32, reach * mix(0.062, 0.05, now.tall)) * (1 - now.calm);
    const lines = this.width < 700 ? 14 : 22;
    const color = `rgb(${INK.split(", ").map((part, i) => Math.round(mix(Number(part), Number(GREEN.split(", ")[i]), now.green))).join(",")})`;
    this.stalls.forEach((_, index) => {
      const grown = Math.min(1, Math.max(0, this.grown - index));
      const at = (u) => this.point(index + u);
      band(pen, at, { lines, amp: amp * Math.min(1, grown * 1.4), until: grown, color, alpha: mix(0.62, 0.16, now.calm) * now.ink, width: 0.75 });
      if (now.calm > 0.02) band(pen, at, { lines: 1, amp: 0, color, alpha: now.calm * now.ink, width: 1 + now.calm });
    });
    this.stalls.forEach(({ id }, index) => this.shop(id, index));
    if (this.legs) for (const leg of this.legs) this.leg(leg);
    if (now.token > 0.01) this.token();
  }

  shop(id, index) {
    const { pen } = this;
    const entry = this.nodes.get(id);
    const { x, y, nx, ny } = this.point(index);
    const mine = entry.node.classList.contains("mine");
    const color = entry.tone === "yes" ? `rgb(${GREEN})` : entry.tone === "no" ? "#a5341d" : entry.tone === "off" ? "#a3ada7" : `rgb(${INK})`;
    pen.beginPath();
    pen.arc(x, y, mine ? 7 : 5.5, 0, TURN);
    pen.fillStyle = mine || entry.filled ? color : "#f7f8f7";
    pen.fill();
    pen.lineWidth = 1.75;
    pen.strokeStyle = color;
    pen.stroke();
    // The name stands outside the ring, next to its point.
    const side = Math.abs(nx) < 0.3 ? 0 : Math.sign(nx);
    const [wide, high] = [entry.node.offsetWidth, entry.node.offsetHeight];
    const gap = 22;
    const free = side ? x + nx * gap - (side < 0 ? wide : 0) : x - wide / 2;
    const left = Math.min(this.width - wide - 6, Math.max(6, free));
    // No room beside the point: then above or below it, still outside the ring.
    const tight = side && Math.abs(left - free) > 2;
    const top = tight ? (ny > 0 ? y + 14 : y - high - 14) : side ? y + ny * (gap + high / 2) - high / 2 : y + ny * gap - (ny < 0 ? high : 0);
    entry.node.dataset.side = side < 0 ? "left" : side > 0 ? "right" : "middle";
    entry.node.style.transform = `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px)`;
  }

  /** The note that goes around. It is worth zero, and it says so. */
  token() {
    const { pen, now } = this;
    const { x, y } = this.point(this.where || 0);
    pen.beginPath();
    pen.arc(x, y, 15 * now.token, 0, TURN);
    pen.fillStyle = `rgb(${INK})`;
    pen.fill();
    pen.lineWidth = 3;
    pen.strokeStyle = "#f7f8f7";
    pen.stroke();
    pen.fillStyle = "#fff";
    pen.font = `600 ${(16 * now.token).toFixed(1)}px Hanken, sans-serif`;
    pen.textAlign = "center";
    pen.textBaseline = "alphabetic";
    pen.fillText("0", x, y + 5.6 * now.token);
  }

  // ---------------------------------------------------------------- what the page tells it
  /** @param {Record<string, {tone?: string, filled?: boolean, words?: string}>} states */
  show(me, states, busy) {
    for (const stall of this.stalls) {
      const entry = this.nodes.get(stall.id);
      const state = states[stall.id] || {};
      entry.input.checked = stall.id === me;
      entry.input.disabled = busy || this.locked;
      entry.node.classList.toggle("mine", stall.id === me);
      entry.tone = state.tone || "";
      entry.filled = Boolean(state.filled);
      entry.node.dataset.tone = entry.tone;
      const said = state.words || (stall.id === me ? "Your shop" : "");
      if (entry.words.textContent !== said) entry.words.textContent = said;
    }
    this.start();
  }

  /** How things stand. calm: 0 is a tangle and 1 is one line. ink: how strong it is drawn. */
  mood({ calm, ink, green = 0 }) {
    Object.assign(this.goal, { calm, ink, green });
    this.start();
  }

  /** The ring stands around the words, or beside them. Says whether it has to move. */
  move(layout) {
    const stage = this.square.parentElement;
    if (stage.dataset.layout === layout) return false;
    stage.dataset.layout = layout;
    this.measure();
    this.start();
    return true;
  }

  place(id) {
    this.trip = null;
    this.at = id;
    if (id) this.where = this.stalls.findIndex((stall) => stall.id === id);
    this.goal.token = id ? 1 : 0;
    this.square.dataset.note = id || "";
    this.start();
  }

  /** Go along the ring to another shop, the short way. */
  async fly(id, ms = 800) {
    if (!this.at || !id || this.at === id || still()) return this.place(id);
    const count = this.stalls.length;
    const from = this.where;
    const to = this.stalls.findIndex((stall) => stall.id === id);
    let far = ((to - from) % count + count) % count;
    if (far > count / 2) far -= count;
    this.at = id;
    const trip = this.trip = {};
    this.start();
    const began = performance.now();
    await new Promise((done) => {
      const step = () => {
        if (this.trip !== trip) return done(); // a newer trip took over
        const t = Math.min(1, (performance.now() - began) / ms);
        this.where = from + far * (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);
        if (t < 1 && !document.hidden) requestAnimationFrame(step); else done();
      };
      step();
    });
    if (this.trip === trip) this.place(id);
  }

  async vanish() {
    this.place(null);
    if (!still()) await wait(900);
  }

  /** Once, when the page opens: the debts are drawn, shop after shop. */
  async open(home, quick = false) {
    this.place(home);
    if (quick || document.hidden) { this.jump(); this.draw(); }
    if (still() || quick || document.hidden) return;
    const mine = this.growing = {};
    this.grown = 0;
    this.start();
    const began = performance.now();
    await new Promise((done) => {
      const step = () => {
        if (this.growing !== mine) return done();
        const t = Math.min(1, (performance.now() - began) / 1300);
        this.grown = this.stalls.length * (1 - (1 - t) ** 2.4);
        if (t < 1 && !document.hidden) requestAnimationFrame(step); else done();
      };
      step();
    });
    if (this.growing === mine) this.ready();
  }

  /** Finish the opening at once, for a visitor who is quicker than it. */
  ready() {
    this.growing = null;
    this.grown = this.stalls.length;
    this.start();
  }

  /** Write the whole circle on the ring. Only a sample street may show this.
      Says false when a debt goes between two shops that are not neighbours: then a list is clearer. */
  ring(legs) {
    for (const { label } of this.legs || []) label.remove();
    this.legs = null;
    this.square.querySelector(".legs")?.remove();
    const count = this.stalls.length;
    const index = (id) => this.stalls.findIndex((stall) => stall.id === id);
    const next = (leg) => { const far = ((index(leg.to) - index(leg.from)) % count + count) % count; return far === 1 ? 1 : far === count - 1 ? -1 : 0; };
    const drawn = Boolean(legs) && legs.every(next);
    if (drawn) {
      const box = h("div", { class: "legs", role: "img", "aria-label": legs.map((leg) => leg.label).join(". ") });
      this.square.append(box);
      this.legs = legs.map((leg) => {
        const way = next(leg);
        const label = h("span", { class: leg.swap ? "leg swap" : "leg" }, leg.short);
        box.append(label);
        return { label, way, place: index(leg.from) + way / 2 };
      });
    }
    this.start();
    return drawn;
  }

  leg({ label, way, place }) {
    const { pen } = this;
    const { x, y } = this.point(place);
    label.style.transform = `translate(${(x - label.offsetWidth / 2).toFixed(1)}px, ${(y - label.offsetHeight / 2).toFixed(1)}px)`;
    const tip = this.point(place + way * 0.36);
    const back = this.point(place + way * 0.33);
    const a = Math.atan2(tip.y - back.y, tip.x - back.x);
    pen.beginPath();
    for (const turn of [2.55, 0, -2.55]) pen.lineTo(tip.x + (turn ? 11 : 0) * Math.cos(a + turn), tip.y + (turn ? 11 : 0) * Math.sin(a + turn));
    pen.strokeStyle = `rgb(${GREEN})`;
    pen.lineWidth = 2;
    pen.lineJoin = "round";
    pen.stroke();
  }
}
