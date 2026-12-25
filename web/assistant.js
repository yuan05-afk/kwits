// Runs a site's published agent network in this page, without the kit's own chat screen.
// It keeps the kit's rules: the key stays in this browser, every contact with another site
// is asked about first, and anything that cannot be undone needs a yes.

import { Engine } from "../runtime/engine.js";
import { TraceBus } from "../runtime/trace.js";
import { getSelectedByokProfile, loadTabByokSetup } from "../runtime/byok.js";
import { OpenRouterConnect } from "../runtime/openrouter-connect.js";
import { OtariConnect } from "../runtime/otari-connect.js";

/** Take a key out of the address bar, and never use one that came in a link. */
function cleanAddress() {
  const params = new URLSearchParams(location.search);
  if (!params.has("key")) return;
  params.delete("key");
  const query = params.toString();
  history.replaceState(null, "", location.pathname + (query ? `?${query}` : "") + location.hash);
}

export class Assistant {
  /**
   * @param {object} hooks
   * @param {(info) => Promise<"allow"|"always"|"decline">} hooks.askContact asked before another site is contacted
   * @param {(items) => Promise<boolean>} hooks.askAction asked before something that cannot be undone
   * @param {(event) => void} [hooks.onEvent] every step of a turn
   */
  constructor(hooks) {
    this.hooks = hooks;
    this.trace = new TraceBus();
    this.busy = false;
    this.signIn = null;
  }

  async start() {
    this.signIn = (await OpenRouterConnect.finish()) || (await OtariConnect.finish());
    cleanAddress();
    const setup = loadTabByokSetup(getSelectedByokProfile());
    this.engine = new Engine({
      originUrl: location.origin + new URL("./", location.href).pathname.replace(/\/$/, ""),
      trace: this.trace,
      sandboxWorkerUrl: new URL("../runtime/sandbox-worker.js", import.meta.url).href,
      byokKey: setup.key,
      routerOverride: setup.router,
      modelOverride: setup.model,
    });
    this.engine.onConsent = (info) => this.hooks.askContact(info);
    this.engine.onActionConfirm = (items) => this.hooks.askAction(items);
    const { manifest, network } = await this.engine.loadTop();
    this.manifest = manifest;
    this.network = network;
    return this;
  }

  /** True while the labelled sample script answers in place of a real AI. */
  get isSample() {
    return this.engine.mockLLM === true;
  }

  /** True while the visitor has not given a key of their own. */
  get needsKey() {
    return !this.engine.byokKey;
  }

  /** The model that answers now, in words. */
  get modelName() {
    if (this.isSample) return "Sample script";
    return this.engine.modelOverride || this.network.config.llm_config?.model_name || "";
  }

  /** Send one message and return the answer. Throws with a message a person can read. */
  async send(text) {
    if (this.busy) throw new Error("Still working on the last message.");
    this.busy = true;
    try {
      let result = null;
      for await (const event of this.engine.streamTurn(text)) {
        this.hooks.onEvent?.(event);
        if (event.type === "turn.completed") result = event.result;
      }
      if (!result) throw new Error("The answer stopped before it was finished.");
      return result;
    } finally {
      this.busy = false;
    }
  }

  forget() {
    this.engine.resetHistory();
  }
}
