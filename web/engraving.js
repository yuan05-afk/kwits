// The one picture idea of Kwits: fine lines, like the ones engraved on a banknote.
// Tangled lines are debt. One calm line is a debt that is gone.
const SVG = "http://www.w3.org/2000/svg";
export const s = (tag, props = {}, ...children) => {
  const node = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(props)) node.setAttribute(name, value);
  node.append(...children);
  return node;
};
export const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

const TURN = 2 * Math.PI;
/** How far one line of a band is from the middle, from -1 to 1. All lines meet at both ends. */
export function weave(u, phase, turns = 1.5) {
  return Math.sin(Math.PI * u) ** 0.75 * (0.74 * Math.sin(TURN * (turns * u + phase)) + 0.26 * Math.sin(TURN * (2 * turns * u - phase)));
}

/** Draw a band of lines along a path. at(u) gives a point and the direction across the path. */
export function band(pen, at, { lines, amp, from = 0, until = 1, color, alpha = 0.62, width = 0.7, first = 0, of = lines, steps = 90 }) {
  if (until <= 0 || !lines) return;
  const points = Array.from({ length: steps + 1 }, (_, i) => { const u = from + (until - from) * i / steps; return { u, ...at(u) }; });
  pen.strokeStyle = color;
  pen.globalAlpha = alpha;
  pen.lineWidth = width;
  for (let line = first; line < first + lines; line++) {
    pen.beginPath();
    for (const { u, x, y, nx, ny } of points) { const off = amp * weave(u, line / of); pen.lineTo(x + nx * off, y + ny * off); }
    pen.stroke();
  }
  pen.globalAlpha = 1;
}

/** Each shop's own seal. The same name always gives the same pattern. */
export function seal(id, letter = "") {
  let seed = 7;
  for (const char of id) seed = (seed * 31 + char.charCodeAt(0)) >>> 0;
  const petals = 5 + seed % 5;
  const inner = 7 + (seed >> 4) % 6;
  const curve = (radius, depth, waves, turn) => Array.from({ length: 181 }, (_, i) => {
    const a = TURN * i / 180;
    const r = radius + depth * Math.sin(waves * a + turn);
    return `${i ? "L" : "M"}${(50 + r * Math.cos(a)).toFixed(2)} ${(50 + r * Math.sin(a)).toFixed(2)}`;
  }).join("") + "Z";
  const paths = [...Array.from({ length: 12 }, (_, i) => curve(38, 9, petals, TURN * i / 12)), ...Array.from({ length: 8 }, (_, i) => curve(23.5, 4, inner, TURN * i / 8))];
  const word = s("text", { x: "50", y: "50", "text-anchor": "middle", "dominant-baseline": "central" });
  word.textContent = letter;
  return s("svg", { viewBox: "0 0 100 100", class: "seal", "aria-hidden": "true" }, ...paths.map((d) => s("path", { d })), word);
}
