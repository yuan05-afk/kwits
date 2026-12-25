// The all-agree step. A circle is only a suggestion until every owner in it says yes.
// One no ends it, and the debts stay exactly as they were.
//
// Each function returns a new agreement and never changes the old one.

import { cancelCircle } from "./circle.js";

/** Start an agreement for a circle over a list of debts. */
export function propose(debts, circle) {
  const next = cancelCircle(debts, circle); // throws now if the circle does not fit
  return Object.freeze({
    status: "waiting",
    circle,
    before: Object.freeze(debts.map((debt) => Object.freeze({ ...debt }))),
    after: Object.freeze(next.map((debt) => Object.freeze({ ...debt }))),
    answers: Object.freeze(Object.fromEntries(circle.shops.map((shop) => [shop, null]))),
  });
}

/** Record one owner's answer: true for yes, false for no. */
export function answer(agreement, shop, yes) {
  if (agreement.status !== "waiting") throw new Error("This circle is already closed.");
  if (!Object.hasOwn(agreement.answers, shop)) throw new Error("This shop is not in the circle.");
  if (typeof yes !== "boolean") throw new TypeError("An answer is yes or no.");
  const answers = Object.freeze({ ...agreement.answers, [shop]: yes });
  const all = Object.values(answers);
  let status = "waiting";
  if (all.includes(false)) status = "refused";
  else if (all.every((value) => value === true)) status = "settled";
  return Object.freeze({ ...agreement, answers, status });
}

/** The debts as they stand now: changed only when everyone said yes. */
export function debtsNow(agreement) {
  return agreement.status === "settled" ? agreement.after : agreement.before;
}

/**
 * What one owner may see: their own two legs and how many shops have answered.
 * It never names a shop that is not their direct neighbour in the circle.
 */
export function ownSide(agreement, shop) {
  const { circle, answers, status } = agreement;
  if (!Object.hasOwn(answers, shop)) return null;
  const gives = circle.legs.find((leg) => leg.from === shop);
  const gets = circle.legs.find((leg) => leg.to === shop);
  const side = (leg, other) => ({ shop: leg[other], kind: leg.kind, centavos: leg.centavos, ...(leg.swap ? { swap: leg.swap } : {}) });
  return {
    shop,
    status,
    mine: answers[shop],
    shops: circle.shops.length,
    yes: Object.values(answers).filter((value) => value === true).length,
    owes: side(gives, "to"), // the leg this shop stops owing, or takes in goods
    owed: side(gets, "from"), // the leg this shop stops collecting, or gives in goods
  };
}
