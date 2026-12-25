// What the assistant can do on this page. The last two work here only.
import { handOverSlip, readShop } from "./shared-actions.js";
import { SHOP_ID } from "./stall-config.js";
import { notebook } from "./notebook-page.js";

const row = (properties, required) => ({ type: "object", additionalProperties: false, properties, required });
const line = { type: "integer", minimum: 1, maximum: 60, description: "The line number from website_read_notebook." };

export function registerActions(actions) {
  actions.register(readShop);
  actions.register(handOverSlip(SHOP_ID));
  actions.register({
    name: "read_notebook",
    description: "Read the numbered lines of the notebook that is open on this page. Changes nothing.",
    effect: "read",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    execute: () => notebook.read(),
  });
  actions.register({
    name: "draft_slip",
    description: "Put the rows you read into the draft on this page, for the owner to check. An amount that is not written on its line is dropped. This seals nothing and sends nothing.",
    effect: "write",
    inputSchema: row({
      debts: { type: "array", maxItems: 20, items: row({ line, dir: { type: "string", enum: ["owe", "owed"], description: "owe: this shop has to pay. owed: this shop gets paid." }, who: { type: "string", maxLength: 60 }, what: { type: "string", maxLength: 80 }, amount: { type: "string", maxLength: 20, description: "Exactly as written on the line." } }, ["line", "dir", "who", "amount"]) },
      wants: { type: "array", maxItems: 6, items: row({ line, note: { type: "string", maxLength: 120 }, limit: { type: "string", maxLength: 20, description: "Exactly as written on the line." } }, ["line", "note", "limit"]) },
      offers: { type: "array", maxItems: 6, items: row({ line, note: { type: "string", maxLength: 120 } }, ["line", "note"]) },
    }, ["debts", "wants", "offers"]),
    execute: (rows) => notebook.draft(rows),
  });
}
