// A plain conversation: a list of lines, a box and a button. Both Kwits and the stalls use it.
import { h, paragraphs } from "./dom.js";
import { EnterKey } from "../runtime/enter-key.js";

export function chat({ assistant, label, placeholder, greeting, suggestions = [], you = "You", them }) {
  const log = h("div", { class: "log", role: "log", "aria-live": "polite", "aria-label": label });
  const line = (who, content, kind) => {
    const item = h("div", { class: `line ${kind}` }, h("span", { class: "who" }, who), h("div", { class: "said" }, content));
    log.append(item);
    log.scrollTop = log.scrollHeight;
    return item;
  };
  const input = h("textarea", { rows: "1", "aria-label": label, placeholder, "data-agent-check": "input", maxlength: "2000" });
  const button = h("button", { type: "submit", "data-agent-check": "send" }, "Send");
  const status = h("p", { class: "chat-status", role: "status" });

  async function send(text) {
    const words = String(text || "").trim();
    if (!words || assistant.busy) return null;
    input.value = "";
    line(you, paragraphs(words), "you");
    button.disabled = true;
    status.textContent = "Working on it";
    try {
      const result = await assistant.send(words);
      line(them, paragraphs(result.text || "Done."), "them");
      return result;
    } catch (error) {
      line(them, paragraphs(error.message), "them problem");
      return null;
    } finally {
      button.disabled = false;
      status.textContent = "";
    }
  }
  const form = h("form", { class: "say", onsubmit: (event) => { event.preventDefault(); send(input.value); } }, input, button);
  input.addEventListener("keydown", (event) => {
    if (EnterKey.sendsMessage(event)) { event.preventDefault(); send(input.value); }
  });
  if (greeting) line(them, paragraphs(greeting), "them");
  const ideas = h("div", { class: "ideas" }, ...suggestions.map((text) => h("button", { type: "button", class: "quiet", onclick: () => send(text) }, text)));
  return { element: h("div", { class: "chat" }, log, status, ideas, form), send, line, status, input };
}
