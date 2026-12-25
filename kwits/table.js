// Everything the page knows: whose stall you mind, the slips that arrived, the circle, and
// who said yes. The agent's two tools and the page's buttons both work on this one object.

import { answer, debtsNow, ownSide, propose } from "./core/agreement.js";
import { checkLeg, newNoteId, receiptFor, signOwnLegs } from "./core/receipt.js";
import { importSigningKey, openSlip } from "./core/slips.js";
import { pesos } from "./core/money.js";
import { wayOut } from "./core/way-out.js";

export class Table extends EventTarget {
  constructor(street, { fetchSlip } = {}) {
    super();
    this.street = street;
    this.fetchSlip = fetchSlip || (async (stall) => {
      const response = await fetch(`${stall.origin}/slip.json`, { cache: "no-store", credentials: "omit", signal: AbortSignal.timeout(8000) });
      if (!response.ok) throw new Error(`answered ${response.status}`);
      return response.json();
    });
    this.me = street.stalls[0].id;
    this.clear();
  }

  clear() {
    this.slips = {};
    this.swaps = [];
    this.typed = {};
    this.limits = {};
    this.not = { shops: [], swaps: [] };
    this.found = null;
    this.deal = null;
    this.note = null;
    this.signatures = {};
    this.changed("clear");
  }

  stall(id) {
    return this.street.stalls.find((stall) => stall.id === id);
  }

  changed(what) {
    this.dispatchEvent(new CustomEvent("change", { detail: what }));
  }

  /** Mind another stall. Only a sample street lets one person play every owner. */
  sitAt(id) {
    if (!this.stall(id)) throw new Error("No such stall.");
    this.me = id;
    this.changed("me");
  }

  /** The owner's own slip comes straight from their own site. No agent is needed for it. */
  async bringOwnSlip() {
    this.slips[this.me] = await this.fetchSlip(this.stall(this.me));
    this.changed("slip");
  }

  /** What this owner's own slip says: totals and wishes, for their eyes only. */
  async ownSlip(id = this.me) {
    const stall = this.stall(id);
    const slip = await openSlip(await this.fetchSlip(stall), { stall: id, publicKey: stall.publicKey, streetKey: this.street.streetKey });
    const sum = (dir) => slip.debts.filter((debt) => debt.dir === dir).reduce((total, debt) => total + debt.centavos, 0);
    return { owes: sum("owe"), owed: sum("owed"), debts: slip.debts.length, wants: slip.words.wants.map((want) => ({ ...want, cap: slip.caps[want.id] })), offers: slip.words.offers };
  }

  /** Without an AI: fetch the slips with plain code, and look for debts only. */
  async lookWithoutAi() {
    await Promise.all(this.street.stalls.map(async (stall) => {
      try { this.slips[stall.id] = await this.fetchSlip(stall); } catch { /* it stays out, and the page says so */ }
    }));
    this.swaps = [];
    await this.again();
  }

  /** Keep the sealed slips that came with the agents' private data. */
  takeSlips(slyData = {}) {
    for (const { id } of this.street.stalls) {
      const slip = slyData[`slip_${id}`];
      if (slip && typeof slip === "object") this.slips[id] = slip;
    }
  }

  async look() {
    return wayOut({ slips: this.slips, swaps: this.swaps, stalls: this.street.stalls, streetKey: this.street.streetKey, limits: this.limits, typed: this.typed, not: this.not });
  }

  /** What every shop would take or give, without any debt or amount. The AI reads this. */
  async board(slyData) {
    this.takeSlips(slyData);
    const { opened, leftOut } = await this.look();
    this.changed("slip");
    if (!opened.length) return { ok: false, reason: "No sealed slip has arrived yet. Ask the stalls first." };
    const names = (id) => this.stall(id).name;
    return {
      ok: true,
      shops: opened.map((id) => ({
        shop: id, name: names(id),
        wants: [...this.slips[id].words.wants, ...(this.typed[id] || [])].filter((want) => !this.saidNo(id, want.id)).map(({ id: want, note }) => ({ id: want, note })),
        offers: this.slips[id].words.offers.map(({ id: offer, note }) => ({ id: offer, note })),
      })),
      not_here: this.street.stalls.filter(({ id }) => !opened.includes(id)).map(({ id, name }) => ({ name, why: leftOut.find((item) => item.stall === id)?.reason || "It did not hand over a slip." })),
    };
  }

  saidNo(taker, want) {
    return this.not.shops.includes(taker) || this.not.swaps.some((id) => id.startsWith(`${taker}/${want}>`));
  }

  /** The AI points at swaps that fit. Plain code does the rest. */
  async find(swaps, slyData) {
    this.takeSlips(slyData);
    this.swaps = swaps;
    await this.again();
    return this.summary();
  }

  /** Look again with what is already on the table. No AI is needed. */
  async again() {
    this.found = await this.look();
    this.signatures = {};
    this.deal = this.found.circle ? propose(this.found.debts, this.withWords(this.found.circle)) : null;
    this.note = this.deal ? { street: this.street.id, note: newNoteId(), date: new Date().toISOString().slice(0, 10) } : null;
    this.changed("found");
  }

  withWords(circle) {
    return { ...circle, legs: circle.legs.map((leg) => {
      if (leg.kind !== "swap") return leg;
      const swap = this.found.swaps.find((item) => item.id === leg.swap);
      return { ...leg, wantNote: swap.wantNote, offerNote: swap.offerNote };
    }) };
  }

  /** What the AI may know of the result: this owner's side only. */
  summary() {
    const missing = this.street.stalls.filter(({ id }) => !this.found.opened.includes(id)).map(({ name }) => name);
    const extra = { ...(missing.length ? { did_not_answer: missing } : {}), ...(this.found.refused.length ? { swaps_that_do_not_exist: this.found.refused.length } : {}) };
    if (!this.deal) return { found: false, reason: "The debts and swaps on the table do not close into a circle.", ...extra };
    const { circle } = this.deal;
    const mine = this.sideOf(this.me);
    return {
      found: true, shops_in_circle: circle.shops.length, debt_that_would_go: pesos(circle.debtGone), money_that_moves: pesos(0),
      your_side: mine ? mine.words : ["Your stall is not in this circle, so nothing changes for you."],
      next: "Every owner in the circle must press yes on this page. One no cancels everything.", ...extra,
    };
  }

  /** One owner's side of the deal, in words, or null when they are not in it. */
  sideOf(id) {
    const side = this.deal && ownSide(this.deal, id);
    if (!side) return null;
    const { circle } = this.deal;
    const name = (shop) => this.stall(shop).name;
    const amount = pesos(circle.centavos);
    const swapLeg = circle.legs.find((leg) => leg.kind === "swap" && (leg.from === id || leg.to === id) && [side.owes, side.owed].some((part) => part.swap === leg.swap));
    const words = [
      side.owes.kind === "swap"
        ? `You get ${amount} worth from ${name(side.owes.shop)}: ${circle.legs.find((leg) => leg.from === id).offerNote}.`
        : `You stop owing ${name(side.owes.shop)} ${amount}.`,
      side.owed.kind === "swap"
        ? `You give ${name(side.owed.shop)} ${amount} worth: ${circle.legs.find((leg) => leg.to === id).offerNote}.`
        : `${name(side.owed.shop)} stops owing you ${amount}.`,
    ];
    return { ...side, words, takesSwap: side.owes.kind === "swap" ? { ...swapLeg, id: side.owes.swap } : null, givesSwap: side.owed.kind === "swap" ? { id: side.owed.swap } : null };
  }

  /** The owner of this stall says yes: their stall key signs their own two legs. */
  async yes(id = this.me) {
    const { deal, note } = this;
    if (!deal) throw new Error("There is no circle to agree to.");
    const next = answer(deal, id, true); // throws before anything is signed
    const signed = await signOwnLegs(note, deal.circle, id, await importSigningKey(this.street.sampleKeys[id].privateKey));
    for (const [index, signature] of Object.entries(signed)) {
      if (!await checkLeg(note, deal.circle.legs[index], signature, this.stall(id).publicKey)) throw new Error("This stall key does not belong to this stall.");
    }
    if (this.deal !== deal) throw new Error("The circle changed while you were signing. Look at it again.");
    this.signatures[id] = signed;
    this.deal = next;
    this.changed(next.status === "settled" ? "settled" : "answer");
  }

  /** The owner says no. Everything stays as it was. */
  no(id = this.me) {
    this.deal = answer(this.deal, id, false);
    this.signatures = {};
    this.changed("refused");
  }

  /** After a no: leave out that swap or that shop, and look again with plain code. */
  async without({ swap, shop }) {
    if (swap) this.not.swaps.push(swap);
    if (shop) this.not.shops.push(shop);
    await this.again();
  }

  /** An owner lowers how much they would take in goods. */
  async lower(id, want, centavos) {
    this.limits[`${id}/${want}`] = centavos;
    await this.again();
  }

  /** An owner types something else they would take. The AI has to match it next. */
  wantInstead(id, note, cap) {
    const mine = this.typed[id] || [];
    if (mine.length >= 5) throw new Error("Five new wishes is the most for one visit.");
    this.typed[id] = [...mine, { id: `w${20 + mine.length}`, note: String(note).trim().slice(0, 120), cap }];
    this.changed("typed");
  }

  receipt(id = this.me) {
    if (this.deal?.status !== "settled" || !this.signatures[id]) return null;
    return receiptFor(this.note, this.deal.circle, id, this.signatures);
  }

  debts() {
    return this.deal ? debtsNow(this.deal) : [];
  }
}
