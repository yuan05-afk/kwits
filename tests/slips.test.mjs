import test from "node:test";
import assert from "node:assert/strict";
import { importSigningKey, newStallKeys, newStreetKey, newTally, openSlip, sealSlip, sealedCode } from "../core/slips.js";
import { wayOut } from "../core/way-out.js";

const streetKey = newStreetKey();
const keys = { baker: await newStallKeys(), printer: await newStallKeys(), wirer: await newStallKeys() };
const stalls = Object.entries(keys).map(([id, pair]) => ({ id, name: id, publicKey: pair.publicKey }));
const [t1, t2] = [newTally(), newTally()];
const owners = {
  baker: { debts: [{ dir: "owe", centavos: 900_00, tally: t1 }], wants: [], offers: [{ id: "o1", note: "breakfast" }] },
  printer: { debts: [{ dir: "owed", centavos: 900_00, tally: t1.toLowerCase().replaceAll("-", " ") }, { dir: "owe", centavos: 700_00, tally: t2 }], wants: [], offers: [] },
  wirer: { debts: [{ dir: "owed", centavos: 700_00, tally: t2 }], wants: [{ id: "w1", note: "food for the crew", cap: 650_00 }], offers: [] },
};
const seal = async (id, owner = owners[id], key = streetKey, signer = id) =>
  sealSlip(owner, { stall: id, streetKey: key, signingKey: await importSigningKey(keys[signer].privateKey) });
const slips = { baker: await seal("baker"), printer: await seal("printer"), wirer: await seal("wirer") };
const swap = { taker: "wirer", want: "w1", giver: "baker", offer: "o1" };
const find = (extra = {}) => wayOut({ slips, swaps: [swap], stalls, streetKey, ...extra });

test("slips, a swap and plain code find the way out", async () => {
  const { circle } = await find();
  assert.equal(circle.centavos, 650_00);
  assert.equal(circle.debtGone, 1300_00);
  assert.equal((await find({ swaps: [] })).circle, null);
});

test("a published slip shows no amount, tally, code, shop or count of debts", async () => {
  const many = { ...owners.printer, debts: Array.from({ length: 12 }, (_, i) => ({ dir: "owe", centavos: 100 + i, tally: newTally() })) };
  const [few, lots] = [await seal("printer"), await seal("printer", many)];
  assert.equal(few.locked.length, lots.locked.length, "one debt and twelve look the same");
  const seen = JSON.stringify(slips);
  for (const secret of [t1, t2, await sealedCode(streetKey, t1), "90000", "70000", "65000", "centavos"]) assert.ok(!seen.includes(secret), secret);
  assert.notEqual((await seal("baker")).locked, slips.baker.locked, "the same slip never looks the same twice");
});

test("changed, forged, swapped and foreign slips are left out", async () => {
  const open = (slip, stall = "baker", key = streetKey) => openSlip(slip, { stall, publicKey: keys[stall].publicKey, streetKey: key });
  await assert.rejects(open({ ...slips.baker, words: { wants: [], offers: [{ id: "o1", note: "gold bars" }] } }), /not signed/);
  await assert.rejects(open(slips.printer), /not written/);
  await assert.rejects(open({ ...slips.printer, stall: "baker" }), /not signed/);
  await assert.rejects(open(await seal("baker", owners.baker, streetKey, "printer")), /not signed/);
  await assert.rejects(open(await seal("baker", owners.baker, newStreetKey())), /another street/);
  await assert.rejects(open(slips.baker, "baker", newStreetKey()), /another street/);
  for (const junk of [null, {}, "x", { ...slips.baker, signature: "%%%" }, { ...slips.baker, words: null }]) await assert.rejects(open(junk));
  const forged = await find({ slips: { ...slips, baker: { ...slips.baker, made: "2020-01-01" } } });
  assert.equal(forged.circle, null);
  assert.deepEqual(forged.leftOut.map((item) => item.stall), ["baker"]);
});

test("the AI cannot invent a want, an offer, a stall or an amount", async () => {
  for (const bad of [{ want: "w9" }, { offer: "o9" }, { giver: "bank" }, { taker: "baker" }, { want: "__proto__" }, { giver: "wirer" }]) {
    const result = await find({ swaps: [{ ...swap, ...bad, centavos: 1, cap: 99999999 }] });
    assert.equal(result.circle, null, JSON.stringify(bad));
    assert.equal(result.refused.length, 1);
  }
  const loud = await find({ swaps: [{ ...swap, cap: 99_999_999, centavos: 5 }] });
  assert.equal(loud.circle.centavos, 650_00, "the owner's own limit wins");
});

test("an owner can lower a limit but never raise it", async () => {
  assert.equal((await find({ limits: { "wirer/w1": 200_00 } })).circle.centavos, 200_00);
  assert.equal((await find({ limits: { "wirer/w1": 5000_00 } })).circle.centavos, 650_00);
  assert.equal((await find({ limits: { "wirer/w1": 0 } })).circle, null);
});

test("short or guessable tallies are refused", async () => {
  for (const weak of ["", "INV-0042", "12500", null]) await assert.rejects(sealedCode(streetKey, weak), /at least 16/);
  await assert.rejects(sealedCode("password", t1), /not a street key/);
});

test("a refused swap or shop is left out, and a typed want counts with its own limit", async () => {
  const id = "wirer/w1>baker/o1";
  assert.equal((await find({ not: { shops: [], swaps: [id] } })).circle, null);
  for (const shop of ["baker", "printer", "wirer"]) assert.equal((await find({ not: { shops: [shop], swaps: [] } })).circle, null);
  const typed = { wirer: [{ id: "w9", note: "a birthday cake", cap: 300_00 }] };
  const { circle } = await find({ typed, swaps: [{ ...swap, want: "w9" }], not: { shops: [], swaps: [id] } });
  assert.equal(circle.centavos, 300_00);
});
