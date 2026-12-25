import test from "node:test";
import assert from "node:assert/strict";
import { fitsOwnSlip, openNote, packNote } from "../core/note-link.js";
import { newNoteId, signOwnLegs } from "../core/receipt.js";
import { importSigningKey, newStallKeys, newStreetKey } from "../core/slips.js";

const streetKey = newStreetKey();
const ids = ["a", "b", "c"];
const keys = Object.fromEntries(await Promise.all(ids.map(async (id) => [id, await newStallKeys()])));
const stalls = ids.map((id) => ({ id, publicKey: keys[id].publicKey }));
const note = { street: "s", note: newNoteId(), date: "2026-12-27" };
const [x, y] = ["1".repeat(32), "2".repeat(32)];
const circle = { centavos: 500, shops: ids, legs: [
  { from: "a", to: "b", kind: "debt", centavos: 500, debts: [{ id: x, centavos: 500 }] },
  { from: "b", to: "c", kind: "debt", centavos: 500, debts: [{ id: y, centavos: 500 }] },
  { from: "c", to: "a", kind: "swap", centavos: 500, swap: "c/w1>a/o1", wantNote: "food", offerNote: "bread" }] };
const sign = async (id, what = circle) => signOwnLegs(note, what, id, await importSigningKey(keys[id].privateKey));
const where = { street: "s", streetKey, stalls };
const trip = async (change = () => {}, signatures = {}) => {
  const copy = structuredClone({ note, circle, signatures });
  change(copy);
  return openNote(await packNote(copy, streetKey), where);
};

test("a note keeps its circle and yeses from owner to owner", async () => {
  let open = await trip();
  for (const id of ids) {
    open.signatures[id] = await signOwnLegs(open.note, open.circle, id, await importSigningKey(keys[id].privateKey));
    open = await openNote(await packNote(open, streetKey), where);
  }
  assert.deepEqual(Object.keys(open.signatures), ids);
  assert.equal(open.circle.debtGone, 1000);
});

test("without the street's key a note is noise", async () => {
  const packed = await packNote({ note, circle, signatures: {} }, streetKey);
  assert.match(packed, /^[\w-]+\.[\w-]+$/, "it fits in a link");
  await assert.rejects(openNote(packed, { ...where, streetKey: newStreetKey() }), /another street/);
  for (const junk of ["", "x", "a.b", packed.slice(0, -4), `${packed}AA`, "z".repeat(20000), null]) await assert.rejects(openNote(junk, where), /damaged/);
});

test("a note someone changed is not opened", async () => {
  const no = (change, signatures) => assert.rejects(trip(change, signatures), /does not add up/);
  await no((n) => { n.circle.legs[0].centavos = 400; });
  await no((n) => { for (const leg of n.circle.legs) leg.centavos = 900; });
  await no((n) => { n.circle.legs[1].to = "a"; });
  await no((n) => { n.circle.legs.pop(); });
  await no((n) => { n.circle.legs[0].from = "stranger"; });
  await no((n) => { n.circle.legs[0].debts = []; });
  await no((n) => { n.note.street = "other"; });
  await no((n) => { delete n.circle.legs[2].offerNote; });
  await no(() => {}, { b: await sign("a") });
  const bigger = structuredClone(circle);
  for (const leg of bigger.legs) { leg.centavos = 900; if (leg.debts) leg.debts[0].centavos = 900; }
  await no((n) => { n.circle = bigger; }, { a: await sign("a") });
});

test("an owner's own slip has the last word", () => {
  const slip = { debts: [{ code: y, dir: "owed", centavos: 500 }], caps: { w1: 500 }, words: { wants: [{ id: "w1", note: "food" }], offers: [] } };
  assert.equal(fitsOwnSlip(circle, "c", slip), "");
  assert.match(fitsOwnSlip(circle, "c", { ...slip, debts: [{ code: y, dir: "owed", centavos: 499 }] }), /not on your slip/);
  assert.match(fitsOwnSlip(circle, "c", { ...slip, debts: [{ code: y, dir: "owe", centavos: 500 }] }), /not on your slip/);
  assert.match(fitsOwnSlip(circle, "c", { ...slip, caps: { w1: 499 } }), /over your own limit/);
  assert.match(fitsOwnSlip(circle, "a", { debts: [{ code: x, dir: "owe", centavos: 500 }], caps: {}, words: { wants: [], offers: [] } }), /you give something/);
});
