import { Assistant } from "./web/assistant.js";
import { ask, askAction } from "./web/asking.js";
import { chat } from "./web/chat.js";
import { h } from "./web/dom.js";
import { keyPanel } from "./web/key-panel.js";
import { table } from "./the-table.js";
const assistant = new Assistant({
  askContact: async (info) => (await ask({ title: `Ask ${info.peerLabel}?`, body: [h("p", {}, info.requestText)], choices: [{ label: "Yes, ask", value: "allow", main: true }], no: "No" })) || "decline",
  askAction,
});
await assistant.start();
const talk = chat({ assistant, label: "Ask Kwits", placeholder: "Ask", them: "Kwits" });
document.getElementById("talk").append(talk.element);
document.getElementById("key").append(keyPanel(assistant));
document.getElementById("find").addEventListener("click", async () => {
  await table.bringOwnSlip();
  const others = table.street.stalls.filter(({ id }) => id !== table.me).map(({ name }) => name);
  await talk.send(`I own ${table.stall(table.me).name}. Find a way out. Ask ${others.join(", ")}.`);
  document.getElementById("state").textContent = JSON.stringify(table.summary(), null, 1);
});
window.__kwits = { table, assistant };
