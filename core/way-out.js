// From sealed slips to one suggestion. The AI only points at pairs like "Koryente's want w1
// fits the bakery's offer o1". This code checks each one, takes every amount from the
// owners' own slips, and finds the circle.

import { findCircle, matchSlips } from "./circle.js";
import { openSlip } from "./slips.js";

/**
 * @param {object} input
 * @param {Record<string, object>} input.slips sealed slips by stall id
 * @param {{taker, want, giver, offer}[]} input.swaps the AI's suggestions
 * @param {{id, name, publicKey}[]} input.stalls the street's own list
 * @param {string} input.streetKey
 * @param {Record<string, number>} [input.limits] lower limits an owner typed, by "stall/want"
 * @param {Record<string, {id, note, cap}[]>} [input.typed] wants an owner typed just now
 * @param {{shops: string[], swaps: string[]}} [input.not] shops and swaps an owner said no to
 */
export async function wayOut({ slips, swaps = [], stalls, streetKey, limits = {}, typed = {}, not = { shops: [], swaps: [] } }) {
  const opened = [];
  const leftOut = [];
  for (const { id, publicKey } of stalls) {
    if (!slips[id]) continue;
    try {
      const slip = await openSlip(slips[id], { stall: id, publicKey, streetKey });
      const extra = Object.hasOwn(typed, id) ? typed[id] : [];
      slip.words = { ...slip.words, wants: [...slip.words.wants, ...extra.map(({ id: want, note }) => ({ id: want, note }))] };
      slip.caps = { ...slip.caps, ...Object.fromEntries(extra.map(({ id: want, cap }) => [want, cap])) };
      opened.push(slip);
    } catch (error) {
      leftOut.push({ stall: id, reason: error.message });
    }
  }
  const byStall = new Map(opened.map((slip) => [slip.stall, slip]));
  const good = [];
  const refused = [];
  const seen = new Set();
  for (const swap of swaps) {
    const id = `${swap.taker}/${swap.want}>${swap.giver}/${swap.offer}`;
    const taker = byStall.get(swap.taker);
    const giver = byStall.get(swap.giver);
    const want = taker?.words.wants.find((item) => item.id === swap.want);
    const offer = giver?.words.offers.find((item) => item.id === swap.offer);
    if (seen.has(id)) continue;
    seen.add(id);
    if (!want || !offer || swap.taker === swap.giver) {
      refused.push({ ...swap, reason: !taker || !giver ? "That stall's slip is not here." : "No such want or offer on that stall's slip." });
      continue;
    }
    const own = Object.hasOwn(taker.caps, want.id) ? taker.caps[want.id] : 0;
    const lower = limits[`${swap.taker}/${swap.want}`];
    good.push({ id, taker: swap.taker, want: want.id, giver: swap.giver, offer: offer.id, wantNote: want.note, offerNote: offer.note, cap: lower === undefined ? own : Math.min(own, lower) });
  }
  const { debts, unmatched, disputed } = matchSlips(opened);
  const open = (...shops) => shops.every((shop) => !not.shops.includes(shop));
  const circle = findCircle({
    debts: debts.filter((debt) => open(debt.from, debt.to)),
    swaps: good.filter((swap) => open(swap.taker, swap.giver) && !not.swaps.includes(swap.id)),
  });
  return { opened: opened.map((slip) => slip.stall), leftOut, debts, unmatched, disputed, swaps: good, refused, circle };
}
