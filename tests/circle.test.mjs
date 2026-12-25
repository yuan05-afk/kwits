import test from "node:test";
import assert from "node:assert/strict";
import { cancelCircle, findCircle, matchSlips, perShop } from "../core/circle.js";
import { answer, debtsNow, ownSide, propose } from "../core/agreement.js";
import { parsePesos, pesos } from "../core/money.js";

const debt = (id, from, to, centavos) => ({ id, from, to, centavos });

// Small seeded random numbers, so a failure can be repeated.
function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const net = (debts) => {
  const totals = {};
  for (const { from, to, centavos } of debts) {
    totals[from] = (totals[from] || 0) - centavos;
    totals[to] = (totals[to] || 0) + centavos;
  }
  return totals;
};
const SHOPS = ["a", "b", "c", "d", "e"];
function market(random) {
  const pick = () => SHOPS[Math.floor(random() * SHOPS.length)];
  const debts = [];
  const swaps = [];
  for (let i = 0; i < 1 + random() * 9; i++) {
    const [from, to] = [pick(), pick()];
    if (from !== to) debts.push(debt(`d${i}`, from, to, 1 + Math.floor(random() * 2_000_000)));
  }
  for (let i = 0; i < random() * 4; i++) {
    const [taker, giver] = [pick(), pick()];
    if (taker !== giver) swaps.push({ id: `s${i}`, taker, giver, cap: 1 + Math.floor(random() * 2_000_000) });
  }
  return { debts, swaps };
}
// A second, slower way to find the best circle: try every ordered list of shops.
function bestByBruteForce({ debts, swaps }, maxShops) {
  let best = 0;
  const orders = (list, rest) => {
    if (list.length >= 2 && list.length <= maxShops) {
      let options = [{ min: Infinity, money: 0 }];
      list.forEach((from, i) => {
        const to = list[(i + 1) % list.length];
        const money = debts.filter((d) => d.from === from && d.to === to).reduce((sum, d) => sum + d.centavos, 0);
        const legs = swaps.filter((s) => s.taker === from && s.giver === to).map((s) => ({ min: s.cap, money: 0 }));
        if (money) legs.push({ min: money, money: 1 });
        options = options.flatMap((o) => legs.map((l) => ({ min: Math.min(o.min, l.min), money: o.money + l.money })));
      });
      for (const o of options) best = Math.max(best, o.money ? o.min * o.money : 0);
    }
    if (list.length < maxShops) rest.forEach((s) => orders([...list, s], rest.filter((r) => r !== s)));
  };
  orders([], SHOPS);
  return best;
}

test("three shops that owe each other in a ring are all cleared", () => {
  const debts = [debt("1", "baker", "printer", 500_00), debt("2", "printer", "mechanic", 500_00), debt("3", "mechanic", "baker", 500_00)];
  const circle = findCircle({ debts });
  assert.equal(circle.centavos, 500_00);
  assert.equal(circle.debtGone, 1500_00);
  assert.deepEqual(cancelCircle(debts, circle), []);
});

test("the smallest leg sets the amount and the rest stays owed", () => {
  const debts = [debt("1", "a", "b", 900), debt("2", "b", "c", 701), debt("3", "c", "a", 800)];
  const circle = findCircle({ debts });
  assert.equal(circle.centavos, 701);
  assert.deepEqual(cancelCircle(debts, circle).map((d) => d.centavos), [199, 99]);
});

test("a line of debts has no circle until a swap closes the gap", () => {
  const debts = [debt("1", "a", "b", 900), debt("2", "b", "c", 700)];
  assert.equal(findCircle({ debts }), null);
  const circle = findCircle({ debts, swaps: [{ id: "s", taker: "c", giver: "a", cap: 650 }] });
  assert.equal(circle.centavos, 650);
  assert.equal(circle.debtGone, 1300, "goods are not counted as debt gone");
  assert.equal(circle.swaps, 1);
});

test("goods for goods is not a debt circle", () => {
  assert.equal(findCircle({ debts: [], swaps: [{ id: "1", taker: "a", giver: "b", cap: 5 }, { id: "2", taker: "b", giver: "a", cap: 5 }] }), null);
});

test("a circle never has more shops than one message can reach", () => {
  const ring = ["a", "b", "c", "d", "e", "f"].map((from, i, all) => debt(String(i), from, all[(i + 1) % 6], 100));
  assert.equal(findCircle({ debts: ring }), null);
  assert.equal(findCircle({ debts: ring, maxShops: 6 }).centavos, 100);
});

test("bad amounts never enter a circle", () => {
  for (const bad of [0, -5, 1.5, NaN, Infinity, "100", null, 2 ** 60]) {
    assert.equal(findCircle({ debts: [debt("1", "a", "b", bad), debt("2", "b", "a", 100)] }), null, String(bad));
    assert.equal(findCircle({ debts: [debt("1", "a", "b", 100)], swaps: [{ id: "s", taker: "b", giver: "a", cap: bad }] }), null, String(bad));
  }
});

test("4,000 random markets: money in equals money out, in whole centavos, and the best circle is found", () => {
  let found = 0;
  for (let seed = 1; seed <= 4000; seed++) {
    const { debts, swaps } = market(seeded(seed));
    const copy = structuredClone({ debts, swaps });
    const circle = findCircle({ debts, swaps });
    assert.equal(circle?.debtGone || 0, bestByBruteForce({ debts, swaps }, 5), `seed ${seed}: best circle`);
    assert.deepEqual({ debts, swaps }, copy, "the finder changes nothing");
    if (!circle) continue;
    found++;
    const after = cancelCircle(debts, circle);
    assert.ok(after.every((d) => Number.isSafeInteger(d.centavos) && d.centavos > 0));
    const sum = (list) => list.reduce((total, d) => total + d.centavos, 0);
    assert.equal(sum(debts) - sum(after), circle.debtGone);
    for (const side of perShop(circle)) {
      assert.equal(side.stopsOwing + side.getsGoods, side.stopsCollecting + side.givesGoods, `seed ${seed}: ${side.shop} balances`);
    }
    // A shop's net position moves only by the goods it gave or got.
    const [was, now] = [net(debts), net(after)];
    for (const side of perShop(circle)) {
      assert.equal((now[side.shop] || 0) - (was[side.shop] || 0), side.getsGoods * -1 + side.givesGoods);
    }
  }
  assert.ok(found > 1500, `only ${found} markets had a circle`);
});

test("one refusal changes nothing, whoever says it and whenever", () => {
  const debts = [debt("1", "a", "b", 900), debt("2", "b", "c", 700), debt("3", "c", "a", 800)];
  const circle = findCircle({ debts });
  for (const refuser of circle.shops) {
    for (let before = 0; before < circle.shops.length; before++) {
      let deal = propose(debts, circle);
      const others = circle.shops.filter((s) => s !== refuser).slice(0, before);
      for (const shop of others) deal = answer(deal, shop, true);
      deal = answer(deal, refuser, false);
      assert.equal(deal.status, "refused");
      assert.deepEqual(debtsNow(deal), debts);
      assert.throws(() => answer(deal, circle.shops[0], true), /already closed/);
    }
  }
});

test("debts change only after the last yes", () => {
  const debts = [debt("1", "a", "b", 900), debt("2", "b", "c", 700), debt("3", "c", "a", 800)];
  let deal = propose(debts, findCircle({ debts }));
  for (const shop of ["a", "b"]) {
    deal = answer(deal, shop, true);
    assert.equal(deal.status, "waiting");
    assert.deepEqual(debtsNow(deal), debts);
  }
  deal = answer(deal, "c", true);
  assert.equal(deal.status, "settled");
  assert.deepEqual(debtsNow(deal).map((d) => [d.id, d.centavos]), [["1", 200], ["3", 100]]);
  assert.throws(() => answer(deal, "stranger", true));
});

test("an outsider or a non-answer is refused", () => {
  const debts = [debt("1", "a", "b", 5), debt("2", "b", "a", 5)];
  const deal = propose(debts, findCircle({ debts }));
  assert.throws(() => answer(deal, "z", true), /not in the circle/);
  assert.throws(() => answer(deal, "toString", true), /not in the circle/);
  for (const value of ["yes", 1, undefined, null]) assert.throws(() => answer(deal, "a", value), /yes or no/);
});

test("an owner sees only their own neighbours", () => {
  const ring = SHOPS.map((from, i) => debt(String(i), from, SHOPS[(i + 1) % 5], 100));
  const side = ownSide(propose(ring, findCircle({ debts: ring })), "c");
  const text = JSON.stringify(side);
  assert.equal(side.owes.shop, "d");
  assert.equal(side.owed.shop, "b");
  assert.ok(!text.includes('"a"') && !text.includes('"e"'), text);
});

test("a made-up or doubled circle is refused before anyone is asked", () => {
  const debts = [debt("1", "a", "b", 900), debt("2", "b", "a", 700)];
  const circle = findCircle({ debts });
  const bigger = structuredClone(circle);
  bigger.centavos = 800;
  for (const leg of bigger.legs) { leg.centavos = 800; leg.debts[0].centavos = 800; }
  assert.throws(() => propose(debts, bigger), /does not match/);
  assert.throws(() => propose([debts[0]], circle), /does not match/);
});

test("a debt counts only when both shops posted it for the same amount", () => {
  const slip = (stall, ...debts) => ({ stall, debts: debts.map(([code, dir, centavos]) => ({ code, dir, centavos })) });
  const result = matchSlips([
    slip("a", ["x", "owe", 100], ["fake", "owed", 999], ["y", "owe", 50], ["self", "owe", 5], ["self", "owed", 5], ["both", "owe", 7]),
    slip("b", ["x", "owed", 100], ["y", "owed", 60], ["both", "owe", 7]),
  ]);
  assert.deepEqual(result.debts, [debt("x", "a", "b", 100)]);
  assert.deepEqual(result.unmatched, [{ stall: "a", code: "fake" }]);
  assert.deepEqual(result.disputed.map((d) => d.code), ["both", "self", "y"]);
});

test("amounts are read exactly or not at all", () => {
  const good = { "12,500": 1250000, "₱10,300": 1030000, "P1,250.5": 125050, "800": 80000, " php 3.05 ": 305, "250 pesos": 25000 };
  for (const [text, value] of Object.entries(good)) assert.equal(parsePesos(text), value, text);
  for (const text of ["", "0", "-5", "12,50", "1.234", "1e5", "10k", "12 500", "₱", "1,000,000,000", "NaN", null, "5 or 6"]) {
    assert.equal(parsePesos(text), null, String(text));
  }
  assert.equal(pesos(1030000), "₱10,300");
  assert.equal(pesos(1050), "₱10.50");
});
