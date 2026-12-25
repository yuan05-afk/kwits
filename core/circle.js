// The circle finder. Plain code: no AI, no network, no clock. The same slips always give
// the same circle.
//
// A leg means "from owes to". A real debt is a leg. A swap is a leg too: a shop that
// takes goods from another shop would owe it for them, so {taker -> giver} can close a
// gap that no real debt closes. A circle cancels the same amount on every leg, so what
// each shop stops owing always equals what it stops being owed (or gets in goods).

import { assertAmount, isAmount } from "./money.js";

/** One visitor message can reach 4 partner sites, so a circle has at most 5 shops. */
export const MAX_SHOPS = 5;

/**
 * Pair up the slips. A debt counts only when both shops posted the same sealed code,
 * one as "owe" and one as "owed", for the same amount.
 *
 * @param {{stall: string, debts: {code: string, dir: "owe"|"owed", centavos: number}[]}[]} slips
 * @returns {{debts: {id, from, to, centavos}[], unmatched: {stall, code}[], disputed: {code, stalls}[]}}
 */
export function matchSlips(slips) {
  const byCode = new Map();
  for (const { stall, debts } of slips) {
    for (const debt of debts) {
      if (!isAmount(debt.centavos) || !["owe", "owed"].includes(debt.dir)) continue;
      const found = byCode.get(debt.code) || [];
      found.push({ stall, dir: debt.dir, centavos: debt.centavos });
      byCode.set(debt.code, found);
    }
  }
  const debts = [];
  const unmatched = [];
  const disputed = [];
  for (const [code, sides] of [...byCode].sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (sides.length === 1) {
      unmatched.push({ stall: sides[0].stall, code });
      continue;
    }
    const owe = sides.find((side) => side.dir === "owe");
    const owed = sides.find((side) => side.dir === "owed");
    const agree = sides.length === 2 && owe && owed && owe.stall !== owed.stall && owe.centavos === owed.centavos;
    if (agree) debts.push({ id: code, from: owe.stall, to: owed.stall, centavos: owe.centavos });
    else disputed.push({ code, stalls: [...new Set(sides.map((side) => side.stall))] });
  }
  return { debts, unmatched, disputed };
}

// Join parallel debts between the same two shops, so a circle can use all of them at once.
function legsBetween(debts, swaps) {
  const legs = new Map();
  for (const debt of debts) {
    if (debt.from === debt.to || !isAmount(debt.centavos)) continue;
    const key = `${debt.from}\n${debt.to}`;
    const leg = legs.get(key) || { from: debt.from, to: debt.to, kind: "debt", centavos: 0, debts: [] };
    leg.centavos += debt.centavos;
    leg.debts.push({ id: debt.id, centavos: debt.centavos });
    legs.set(key, leg);
  }
  const all = [...legs.values()];
  for (const swap of swaps) {
    if (swap.taker === swap.giver || !isAmount(swap.cap)) continue;
    all.push({ from: swap.taker, to: swap.giver, kind: "swap", centavos: swap.cap, swap: swap.id });
  }
  return all;
}

// More real debt gone is better. Then fewer swaps, then fewer shops, then a fixed order.
function better(a, b) {
  if (!b) return true;
  if (a.debtGone !== b.debtGone) return a.debtGone > b.debtGone;
  if (a.swaps !== b.swaps) return a.swaps < b.swaps;
  if (a.legs.length !== b.legs.length) return a.legs.length < b.legs.length;
  return a.key < b.key;
}

/**
 * Find the circle that cancels the most real debt, or null when there is none.
 *
 * It tries every simple circle of up to maxShops shops, which is quick at this size.
 *
 * @param {{debts: object[], swaps?: {id, taker, giver, cap}[], maxShops?: number}} input
 * @returns {{centavos, debtGone, shops: string[], legs: object[], swaps: number, key: string} | null}
 */
export function findCircle({ debts, swaps = [], maxShops = MAX_SHOPS }) {
  const legs = legsBetween(debts, swaps);
  const out = new Map();
  for (const leg of legs) out.set(leg.from, [...(out.get(leg.from) || []), leg]);
  const shops = [...new Set(legs.flatMap((leg) => [leg.from, leg.to]))].sort();
  let best = null;

  const walk = (start, at, path, seen) => {
    for (const leg of out.get(at) || []) {
      if (leg.to === start) {
        const circle = [...path, leg];
        const moneyLegs = circle.filter((item) => item.kind === "debt").length;
        if (!moneyLegs) continue; // goods for goods clears no debt
        const centavos = Math.min(...circle.map((item) => item.centavos));
        const candidate = {
          centavos,
          debtGone: centavos * moneyLegs,
          swaps: circle.length - moneyLegs,
          shops: circle.map((item) => item.from),
          legs: circle,
          key: circle.map((item) => `${item.from}>${item.kind}${item.swap || ""}`).join("|"),
        };
        if (better(candidate, best)) best = candidate;
      } else if (path.length + 1 < maxShops && leg.to > start && !seen.has(leg.to)) {
        // Every circle is walked once, from its first shop in name order.
        walk(start, leg.to, [...path, leg], new Set([...seen, leg.to]));
      }
    }
  };
  for (const shop of shops) walk(shop, shop, [], new Set([shop]));
  if (!best) return null;
  return {
    ...best,
    legs: best.legs.map((leg) => ({
      from: leg.from,
      to: leg.to,
      kind: leg.kind,
      centavos: best.centavos,
      ...(leg.kind === "swap" ? { swap: leg.swap } : { debts: takeFrom(leg.debts, best.centavos) }),
    })),
  };
}

// Spread the cancelled amount over the debts between two shops, in a fixed order.
function takeFrom(debts, centavos) {
  const parts = [];
  let left = centavos;
  for (const debt of [...debts].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    if (!left) break;
    const part = Math.min(left, debt.centavos);
    parts.push({ id: debt.id, centavos: part });
    left -= part;
  }
  return parts;
}

/**
 * Take the circle out of the debts and return the new list. The old list never changes.
 * It throws when the circle does not fit the debts, so nothing is ever half cancelled.
 */
export function cancelCircle(debts, circle) {
  assertAmount(circle.centavos, "The circle's amount");
  const left = new Map(debts.map((debt) => [debt.id, { ...debt }]));
  for (const leg of circle.legs) {
    if (leg.centavos !== circle.centavos) throw new Error("Every leg of a circle must have the same amount.");
    if (leg.kind === "swap") continue;
    let sum = 0;
    for (const part of leg.debts) {
      const debt = left.get(part.id);
      assertAmount(part.centavos, "A part of a debt");
      if (!debt || debt.from !== leg.from || debt.to !== leg.to || part.centavos > debt.centavos) {
        throw new Error("The circle does not match these debts.");
      }
      debt.centavos -= part.centavos;
      sum += part.centavos;
    }
    if (sum !== leg.centavos) throw new Error("A leg's parts do not add up.");
  }
  return [...left.values()].filter((debt) => debt.centavos > 0);
}

/**
 * What the circle does for each shop. "stopsOwing" plus goods given always equals
 * "stopsCollecting" plus goods got: nobody ends up richer or poorer.
 */
export function perShop(circle) {
  const sides = new Map();
  const side = (shop) => {
    if (!sides.has(shop)) sides.set(shop, { shop, stopsOwing: 0, stopsCollecting: 0, givesGoods: 0, getsGoods: 0 });
    return sides.get(shop);
  };
  for (const leg of circle.legs) {
    side(leg.from)[leg.kind === "swap" ? "getsGoods" : "stopsOwing"] += leg.centavos;
    side(leg.to)[leg.kind === "swap" ? "givesGoods" : "stopsCollecting"] += leg.centavos;
  }
  return [...sides.values()];
}
