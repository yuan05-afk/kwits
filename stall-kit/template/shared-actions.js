// The two things this stall shares, on its own page and with the street's Kwits site.
const FOLDER = new URL("./", import.meta.url);

async function readJson(name) {
  const response = await fetch(new URL(name, FOLDER), { cache: "no-store" });
  if (!response.ok) throw new Error(`${name} answered ${response.status}.`);
  return response.json();
}
const NOTHING = { type: "object", properties: {}, additionalProperties: false };

export const readShop = {
  name: "read_shop",
  description: "Read the shop's name, trade, goods with prices, and opening hours. Changes nothing.",
  effect: "read",
  inputSchema: NOTHING,
  execute: () => readJson("shop.json"),
};

/** @param {string} id the shop's id: its slip travels in a private field with that name */
export const handOverSlip = (id) => ({
  name: "hand_over_slip",
  description: "Hand over the shop's sealed slip, privately, and read what the shop would take (wants) or give (offers) instead of cash. The debts stay sealed. Changes nothing.",
  effect: "read",
  inputSchema: NOTHING,
  slyData: { writes: [`slip_${id}`] },
  async execute() {
    let slip;
    try { slip = await readJson("slip.json"); } catch { return { ok: false, reason: "This shop has no sealed slip yet." }; }
    return { ok: true, wants: slip.words.wants, offers: slip.words.offers, sealed_on: slip.made, sly_data: { [`slip_${id}`]: slip } };
  },
});
