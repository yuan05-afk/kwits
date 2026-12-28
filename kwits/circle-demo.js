// A circle of three to play with. It runs the same circle finder as the street.
// The drawing is exact: one line is 100 pesos, and a green line is one that can go.
import { findCircle } from "./core/circle.js";
import { pesos } from "./core/money.js";
import { h } from "./web/dom.js";
import { band } from "./web/engraving.js";

const FRIENDS = [{ id: "ana", name: "Ana" }, { id: "ben", name: "Ben" }, { id: "carla", name: "Carla" }];
const START = [800, 500, 1200];
const SIZE = 460;
const HIGH = 392;
const RADIUS = 164;

export function circleDemo(amounts, picture) {
  const legs = FRIENDS.map((from, index) => ({ from, to: FRIENDS[(index + 1) % 3], pesos: START[index], gone: 0 }));
  const said = h("p", { class: "verdict", role: "status" });
  const swap = h("input", { type: "checkbox", id: "bread", onchange: () => draw() });
  const gap = h("label", { class: "gap", for: "bread" }, swap, h("span", {}, "Carla would take Ana's bread instead of cash"));
  for (const leg of legs) {
    leg.input = h("input", { type: "range", min: "0", max: "2000", step: "100", value: String(leg.pesos), id: `owes-${leg.from.id}`, oninput: () => { leg.pesos = Number(leg.input.value); draw(); } });
    leg.shown = h("output", { for: `owes-${leg.from.id}` });
    amounts.append(h("div", { class: "amount" }, h("label", { for: `owes-${leg.from.id}` }, `${leg.from.name} owes ${leg.to.name}`), leg.shown, leg.input));
  }
  amounts.append(gap);

  const sharp = Math.min(devicePixelRatio || 1, 2);
  const canvas = h("canvas", { width: SIZE * sharp, height: HIGH * sharp, role: "img", "aria-label": "Three friends in a circle. One line is 100 pesos of debt. Green lines can go." });
  const pen = canvas.getContext("2d");
  pen.scale(sharp, sharp);
  picture.append(h("figure", {}, canvas, h("figcaption", { class: "small key" }, h("span", { class: "goes" }, "can go"), h("span", { class: "stays" }, "stays"), h("span", {}, "One line is ₱100"))), said);

  /** The first friend is at the top, and the debts go around with the clock. */
  const point = (place, far = RADIUS) => {
    const a = 2 * Math.PI * (place / 3) - Math.PI / 2;
    return { x: SIZE / 2 + far * Math.cos(a), y: HIGH / 2 + far * Math.sin(a), nx: Math.cos(a), ny: Math.sin(a) };
  };

  function paint() {
    pen.clearRect(0, 0, SIZE, HIGH);
    legs.forEach((leg, index) => {
      const at = (u) => point(index + 0.085 + u * 0.83);
      const all = leg.pesos / 100;
      const green = leg.gone / 100;
      const shape = { of: Math.max(all, 1), amp: 4 + all * 1.15, width: 1.1, alpha: 0.9 };
      if (leg.bread) { pen.setLineDash([5, 5]); band(pen, at, { ...shape, lines: 1, amp: 0, color: "#0b6b47", width: 2 }); pen.setLineDash([]); }
      else if (!all) { pen.setLineDash([2, 6]); band(pen, at, { ...shape, lines: 1, amp: 0, color: "#7d8882" }); pen.setLineDash([]); }
      else {
        band(pen, at, { ...shape, lines: all - green, first: green, color: "#101412" });
        band(pen, at, { ...shape, lines: green, color: "#0b6b47", width: 1.4, alpha: 1 });
      }
      const tip = at(1.015); const back = at(0.97);
      const a = Math.atan2(tip.y - back.y, tip.x - back.x);
      pen.beginPath();
      for (const turn of [2.55, 0, -2.55]) pen.lineTo(tip.x + (turn ? 11 : 0) * Math.cos(a + turn), tip.y + (turn ? 11 : 0) * Math.sin(a + turn));
      pen.strokeStyle = leg.gone ? "#0b6b47" : "#101412"; pen.lineWidth = 2; pen.lineJoin = "round"; pen.stroke();
    });
    pen.textAlign = "center"; pen.textBaseline = "alphabetic"; pen.fillStyle = "#101412"; pen.font = "560 18px Hanken, sans-serif";
    FRIENDS.forEach(({ name }, index) => { const { x, y } = point(index); pen.fillText(name, x, y + 6); });
    pen.font = "450 16px Hanken, sans-serif"; pen.fillStyle = "#56605a";
    legs.forEach((leg, index) => { const { x, y } = point(index + 0.5, RADIUS * (index === 1 ? 0.74 : 0.52)); pen.fillText(leg.words, x, y + 5); });
  }

  function draw() {
    const [, , last] = legs;
    gap.classList.toggle("needed", last.pesos === 0);
    const debts = legs.map((leg) => ({ id: leg.from.id, from: leg.from.id, to: leg.to.id, centavos: leg.pesos * 100 })).filter((debt) => debt.centavos);
    const swaps = swap.checked && !last.pesos ? [{ id: "bread", taker: "carla", giver: "ana", cap: 200000 }] : [];
    const circle = findCircle({ debts, swaps });
    const amount = circle ? circle.centavos / 100 : 0;
    for (const leg of legs) {
      leg.bread = leg === last && swaps.length > 0;
      leg.gone = leg.bread ? 0 : Math.min(amount, leg.pesos);
      leg.input.style.setProperty("--at", leg.pesos / 2000);
      leg.input.style.setProperty("--gone", leg.gone / 2000);
      leg.shown.textContent = pesos(leg.pesos * 100);
      leg.words = leg.bread ? "bread" : !leg.pesos ? "nothing" : !amount ? pesos(leg.pesos * 100) : leg.pesos === amount ? "all gone" : `${pesos((leg.pesos - amount) * 100)} left`;
    }
    said.replaceChildren(...(circle
      ? [h("strong", {}, `${pesos(circle.debtGone)} of debt can go.`), circle.swaps ? ` Carla gets ${pesos(circle.centavos)} of bread, and no money moves.` : ` ${pesos(circle.centavos)} comes off each debt, and no money moves.`]
      : [h("strong", {}, "The circle is open."), last.pesos ? " One of them owes nothing, so nothing can cancel." : " Carla owes nothing. Goods can close the gap: tick the box."]));
    paint();
  }
  draw();
  document.fonts?.ready.then(paint); // the names are drawn, so they wait for the typeface
}
