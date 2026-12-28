// "Use your own AI". The key is saved by the kit's own store, in this browser, and is sent
// only to the provider named here.

import { API_KEY_PROVIDERS, providerForApiKey } from "../runtime/ui.js";
import { deleteByokProfile, getSelectedByokProfile, loadTabByokSetup, saveTabByokSetup, upsertByokProfile } from "../runtime/byok.js";
import { normalizeModelName } from "../runtime/model.js";
import { OpenRouterConnect } from "../runtime/openrouter-connect.js";
import { OtariConnect } from "../runtime/otari-connect.js";
import { h } from "./dom.js";

export function keyPanel(assistant) {
  const saved = getSelectedByokProfile();
  const setup = loadTabByokSetup(saved);
  const note = h("p", { class: "key-note", role: "status" });
  const say = (text) => { note.textContent = text; };
  const key = h("input", { type: "password", id: "api-key", autocomplete: "off", spellcheck: "false", "data-agent-check": "key", value: setup.key || "" });
  const model = h("input", { type: "text", id: "model", autocomplete: "off", spellcheck: "false", value: assistant.isSample ? "" : setup.model || "" });
  const router = h("input", { type: "url", id: "router", autocomplete: "off", spellcheck: "false", value: assistant.isSample ? "" : setup.router || "" });
  const more = h("details", { class: "key-more" }, h("summary", {}, "Provider address and model"),
    h("label", { for: "router" }, "Address"), router, h("label", { for: "model" }, "Model"), model);

  let filled = providerForApiKey(key.value);
  key.addEventListener("input", () => {
    const provider = providerForApiKey(key.value);
    if (provider && provider !== filled) {
      router.value = provider.router;
      model.value = provider.model;
      say(`${provider.name} key. It will use ${provider.model}.`);
    } else if (!provider && key.value.trim()) {
      if (filled) { router.value = ""; model.value = ""; }
      more.open = true;
      say("This page does not know that kind of key. Fill in the provider's address and model.");
    }
    filled = provider;
  });

  const save = () => {
    const value = key.value.trim();
    if (!value) { say("Paste a key first, or keep using the sample run."); key.focus(); return; }
    const address = router.value.trim() || assistant.engine.byokRouter;
    let url;
    try { url = new URL(address); } catch { say("The provider's address is not a full web address."); more.open = true; router.focus(); return; }
    if (url.protocol !== "https:" && !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
      say("Use an https address, so your key is not sent in the open."); more.open = true; router.focus(); return;
    }
    const { profile } = upsertByokProfile({ id: saved?.id, name: providerForApiKey(value)?.name || url.hostname, key: value, model: normalizeModelName(model.value), router: address });
    saveTabByokSetup(profile);
    say("Saved in this browser. Reloading.");
    location.reload();
  };
  const forget = () => {
    if (saved) deleteByokProfile(saved.id);
    saveTabByokSetup(null);
    location.reload();
  };
  const connect = [];
  if (OtariConnect.isAvailable()) connect.push(h("button", { type: "button", class: "quiet", onclick: () => OtariConnect.connect(say, "us") }, "Connect Otari"));
  if (OpenRouterConnect.isAvailable()) connect.push(h("button", { type: "button", class: "quiet", onclick: () => OpenRouterConnect.connect(OpenRouterConnect.keyLabel("Kwits"), say) }, "Connect OpenRouter"));

  const form = h("form", { class: "key-panel", onsubmit: (event) => { event.preventDefault(); save(); } },
    h("label", { for: "api-key" }, "API key"), key,
    h("p", { class: "key-help" }, "Any OpenAI-compatible provider works. The key stays in this browser and goes only to that provider."),
    more, note,
    h("div", { class: "row" },
      h("button", { type: "submit", "data-agent-check": "key-save" }, "Save and use this key"),
      ...connect,
      setup.key ? h("button", { type: "button", class: "quiet", onclick: forget }, "Remove my key") : null),
    h("p", { class: "key-help" }, "Get a key: ", ...API_KEY_PROVIDERS.filter((item) => item.button !== false).flatMap((item, index) => [
      index ? ", " : "", h("a", { href: item.keyUrl, target: "_blank", rel: "noopener noreferrer" }, item.name)]), "."));
  if (assistant.signIn) say(assistant.signIn.message);
  return form;
}
