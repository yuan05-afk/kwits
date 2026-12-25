// The page's questions: "May I ask another site?" and "This cannot be undone. Go ahead?"
import { h } from "./dom.js";

/**
 * Ask in a dialog and wait. Closing it, or pressing Escape, is always a no.
 *
 * @param {{title: string, body: (Node|string)[], choices: {label, value, main?: boolean}[], no: string}} question
 */
export function ask({ title, body, choices, no }) {
  return new Promise((resolve) => {
    let answer = null;
    const back = document.activeElement;
    const pick = (value) => { answer = value; dialog.close(); };
    const dialog = h("dialog", { class: "asking paper", "aria-labelledby": "asking-title" },
      h("h2", { id: "asking-title" }, title), ...body,
      h("div", { class: "row" },
        ...choices.map((choice) => h("button", { type: "button", class: choice.main ? "" : "quiet", onclick: () => pick(choice.value) }, choice.label)),
        h("button", { type: "button", class: "quiet", onclick: () => pick(null) }, no)));
    dialog.addEventListener("close", () => { dialog.remove(); back?.focus?.(); resolve(answer); });
    document.body.append(dialog);
    dialog.showModal();
  });
}

export async function askAction(items) {
  const lines = items.map((item) => h("p", {}, item.summary || item.description || String(item.action || item.name || "This action").replaceAll("_", " ")));
  return (await ask({ title: "Go ahead with this?", body: [...lines, h("p", {}, "It cannot be undone.")], choices: [{ label: "Yes, go ahead", value: true, main: true }], no: "No" })) === true;
}
