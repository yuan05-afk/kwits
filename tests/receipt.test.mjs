import test from "node:test";
import assert from "node:assert/strict";
import { checkLeg, checkReceipt, newNoteId, receiptFor, signOwnLegs } from "../core/receipt.js";
import { importSigningKey, newStallKeys } from "../core/slips.js";

const shops = ["a", "b", "c"];
const keys = Object.fromEntries(await Promise.all(shops.map(async (id) => [id, await newStallKeys()])));
const publicKeys = Object.fromEntries(shops.map((id) => [id, keys[id].publicKey]));
const note = { street: "s", note: newNoteId(), date: "2026-12-27" };
const circle = { centavos: 500, shops, legs: [
  { from: "a", to: "b", kind: "debt", centavos: 500, debts: [{ id: "x", centavos: 500 }] },
  { from: "b", to: "c", kind: "debt", centavos: 500, debts: [{ id: "y", centavos: 500 }] },
  { from: "c", to: "a", kind: "swap", centavos: 500, swap: "s", wantNote: "food", offerNote: "bread" }] };
const signatures = {};
for (const id of shops) signatures[id] = await signOwnLegs(note, circle, id, await importSigningKey(keys[id].privateKey));

test("a receipt checks out, and shows only the shop's own two legs", async () => {
  for (const id of shops) {
    const receipt = receiptFor(note, circle, id, signatures);
    assert.equal(await checkReceipt(receipt, publicKeys), true);
    assert.equal(receipt.legs.length, 2);
  }
  assert.ok(!JSON.stringify(receiptFor(note, circle, "a", signatures)).includes('\\"y\\"'), "a never sees the debt between b and c");
});

test("a changed receipt fails", async () => {
  const good = receiptFor(note, circle, "a", signatures);
  const bad = (change) => { const copy = structuredClone(good); change(copy); return checkReceipt(copy, publicKeys); };
  assert.equal(await bad((r) => { r.legs[0].statement = r.legs[0].statement.replaceAll("500", "900"); }), false);
  assert.equal(await bad((r) => { r.legs[0].signatures.b = r.legs[0].signatures.a; }), false);
  assert.equal(await bad((r) => { r.shop = "c"; }), false);
  assert.equal(await bad((r) => { r.date = "2027-01-01"; }), false);
  assert.equal(await bad((r) => { r.legs.pop(); }), false);
  assert.equal(await checkReceipt(null, publicKeys), false);
  assert.equal(await checkLeg({ ...note, note: "other" }, circle.legs[0], signatures.a[0], publicKeys.a), false, "a yes to one note is not a yes to another");
});
