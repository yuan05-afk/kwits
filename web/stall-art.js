// A stall's picture: the same photograph lit and unlit, and the shop's own colour laid over
// the awning. The pictures are made by art/stalls.py.
import { h } from "./dom.js";
import { pictureFor } from "./trades.js";

/** @param {"front"|"side"} view  "side" looks to the right. Mirror it to look left. */
export function stallArt(trade, view = "front") {
  const name = pictureFor(trade);
  const picture = (state) => h("img", { class: state, src: new URL(`img/${name}-${view}-${state}.webp`, import.meta.url).href, alt: "", width: "640", height: "640", draggable: "false" });
  return h("span", { class: `art ${view}`, "aria-hidden": "true" }, picture("off"), picture("on"), h("span", { class: "cloth" }));
}
