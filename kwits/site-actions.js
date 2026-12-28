// The go-between's two tools. Neither can agree, cancel a debt or change an amount.
import { table } from "./the-table.js";

const slips = table.street.stalls.map(({ id }) => `slip_${id}`);
const id = (description) => ({ type: "string", minLength: 1, maxLength: 60, description });

export function registerActions(actions) {
  actions.register({
    name: "read_board",
    description: "After the shops answered: list what every shop would take (wants) and can give (offers), with ids. It shows no debts and no amounts. Changes nothing.",
    effect: "read",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    slyData: { reads: slips },
    execute: (args, { slyData }) => table.board(slyData),
  });
  actions.register({
    name: "find_way_out",
    description: "Look for the circle that cancels the most debt, using the swaps that fit. Plain code decides the circle and the amounts. It shows a suggestion on the page and changes no debt.",
    effect: "read",
    slyData: { reads: slips },
    inputSchema: {
      type: "object", additionalProperties: false, required: ["swaps"],
      properties: { swaps: { type: "array", maxItems: 20, description: "Every want that an offer of another shop really meets, or an empty list.", items: {
        type: "object", additionalProperties: false, required: ["taker", "want", "giver", "offer"],
        properties: { taker: id("The shop whose want it is, from website_read_board."), want: id("The want's id, such as w1."), giver: id("The other shop, whose offer meets it."), offer: id("The offer's id, such as o1.") },
      } }, no_match: { type: "array", maxItems: 40, items: { type: "string", maxLength: 80 }, description: "Every want that no offer fits, each written as taker/want, such as my_shop/w1." } },
    },
    execute: ({ swaps, no_match: unmet }, { slyData }) => table.find(swaps, slyData, unmet),
  });
}
