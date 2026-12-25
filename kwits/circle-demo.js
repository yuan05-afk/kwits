// A circle of three to play with. It runs the same circle finder as the street.
import { findCircle } from "./core/circle.js";
import { pesos } from "./core/money.js";
import { h } from "./web/dom.js";
import { s } from "./street-view.js";

const FRIENDS = [{ id: "ana", name: "Ana", x: 200, y: 62 }, { id: "ben", name: "Ben", x: 330, y: 290 }, { id: "carla", name: "Carla", x: 70, y: 290 }];
const START = [800, 500, 1200];

export function circleDemo(amounts, picture) {
  const legs = FRIENDS.map((from, index) => ({ from, to: FRIENDS[(index + 1) % 3], pesos: START[index] }));
  const said = h("p", { class: "verdict", role: "status" });
  const swap = h("input", { type: "checkbox", id: "bread", onchange: () => draw() });
  const gap = h("label", { class: "gap", for: "bread" }, swap, h("span", {}, "Carla would take Ana's bread instead of cash"));

  const drawing = s("svg", { viewBox: "0 0 400 360", role: "img", "aria-label": "Three friends in a circle, with an arrow for each debt" },
    s("defs", {}, s("marker", { id: "to", viewBox: "0 0 10 10", refX: "6", refY: "5", markerUnits: "userSpaceOnUse", markerWidth: "20", markerHeight: "20", orient: "auto" }, s("path", { d: "M0 0L10 5L0 10z" }))));
  for (const leg of legs) {
    const dx = leg.to.x - leg.from.x;
    const dy = leg.to.y - leg.from.y;
    const far = Math.hypot(dx, dy);
    const at = (space) => `${leg.from.x + dx * space / far} ${leg.from.y + dy * space / far}`;
    leg.line = s("path", { d: `M${at(50)}L${at(far - 56)}`, "marker-end": "url(#to)" });
    leg.gone = s("path", { d: `M${at(50)}L${at(far - 66)}`, class: "gone" });
    leg.words = s("text", { x: (leg.from.x + leg.to.x) / 2 + (dy ? (leg.from.x + leg.to.x > 400 ? 62 : -62) : 0), y: (leg.from.y + leg.to.y) / 2 + (dy ? -6 : 36), "text-anchor": "middle" });
    drawing.append(leg.line, leg.gone, leg.words);
    leg.input = h("input", { type: "range", min: "0", max: "2000", step: "100", value: String(leg.pesos), id: `owes-${leg.from.id}`, oninput: () => { leg.pesos = Number(leg.input.value); draw(); } });
    leg.shown = h("output", { for: `owes-${leg.from.id}` });
    amounts.append(h("div", { class: "amount" }, h("label", { for: `owes-${leg.from.id}` }, `${leg.from.name} owes ${leg.to.name}`), leg.shown, leg.input));
  }
  for (const { name, x, y } of FRIENDS) { const word = s("text", { x, y: y + 6, class: "friend", "text-anchor": "middle" }); word.textContent = name; drawing.append(s("circle", { cx: x, cy: y, r: "38" }), word); }
  amounts.append(gap);
  picture.append(drawing, said);

  function draw() {
    const [, , last] = legs;
    gap.classList.toggle("needed", last.pesos === 0);
    const debts = legs.map((leg) => ({ id: leg.from.id, from: leg.from.id, to: leg.to.id, centavos: leg.pesos * 100 })).filter((debt) => debt.centavos);
    const swaps = swap.checked && !last.pesos ? [{ id: "bread", taker: "carla", giver: "ana", cap: 200000 }] : [];
    const circle = findCircle({ debts, swaps });
    const amount = circle ? circle.centavos / 100 : 0;
    for (const leg of legs) {
      const bread = leg === last && swaps.length > 0;
      leg.input.style.setProperty("--at", leg.pesos / 2000);
      leg.shown.textContent = pesos(leg.pesos * 100);
      leg.line.style.strokeWidth = leg.pesos ? 4 + leg.pesos / 125 : 3;
      leg.line.classList.toggle("none", !leg.pesos && !bread);
      leg.line.classList.toggle("bread", bread);
      leg.gone.style.strokeWidth = amount && !bread ? 4 + amount / 125 : 0;
      leg.words.textContent = bread ? "bread" : leg.pesos ? (amount ? (leg.pesos - amount ? `${pesos((leg.pesos - amount) * 100)} left` : "all gone") : pesos(leg.pesos * 100)) : "nothing";
    }
    said.replaceChildren(...(circle
      ? [h("strong", {}, `${pesos(circle.debtGone)} of debt can go.`), circle.swaps ? ` Carla gets ${pesos(circle.centavos)} of bread, and no money moves.` : ` ${pesos(circle.centavos)} comes off each debt, and no money moves.`]
      : [h("strong", {}, "The circle is open."), last.pesos ? " One of them owes nothing, so nothing can cancel." : " Carla owes nothing. Goods can close the gap: tick the box."]));
  }
  draw();
}
