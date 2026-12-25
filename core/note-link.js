// The note that owners pass to each other, as a link. There is no server: the circle and
// the yeses so far travel inside the link, locked with the street's key. Each owner opens
// it, checks it against their own slip, signs their own two legs, and passes it on.

import { isAmount } from "./money.js";
import { MAX_SHOPS } from "./circle.js";
import { checkLeg } from "./receipt.js";

const subtle = globalThis.crypto.subtle;
const FORMAT = "kwits-note-v1";
const utf8 = new TextEncoder();
const toUrl = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const fromUrl = (text) => Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), (char) => char.charCodeAt(0));

async function lockKey(streetKey) {
  const base = await subtle.importKey("raw", utf8.encode(streetKey), "HKDF", false, ["deriveKey"]);
  return subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: utf8.encode(FORMAT), info: utf8.encode("note") }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

/** Lock a note into text that fits in a link. */
export async function packNote({ note, circle, signatures }, streetKey) {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const legs = circle.legs.map(({ from, to, kind, centavos, debts, swap, wantNote, offerNote }) => (kind === "swap" ? { from, to, kind, centavos, swap, wantNote, offerNote } : { from, to, kind, centavos, debts }));
  const locked = await subtle.encrypt({ name: "AES-GCM", iv, additionalData: utf8.encode(FORMAT) }, await lockKey(streetKey), utf8.encode(JSON.stringify({ note, legs, signatures })));
  return `${toUrl(iv)}.${toUrl(locked)}`;
}

const text = (value, max = 300) => typeof value === "string" && value.length > 0 && value.length <= max;

/**
 * Open a note and check all of it: the ring closes, every leg has the same amount, and
 * every yes is a real signature. Anything wrong throws, so a bad note never half works.
 */
export async function openNote(packed, { street, streetKey, stalls }) {
  let inside;
  try {
    if (!text(packed, 12000)) throw new Error();
    const [iv, locked] = packed.split(".");
    inside = JSON.parse(new TextDecoder().decode(await subtle.decrypt({ name: "AES-GCM", iv: fromUrl(iv), additionalData: utf8.encode(FORMAT) }, await lockKey(streetKey), fromUrl(locked))));
  } catch {
    throw new Error("This note is damaged, or it belongs to another street.");
  }
  const { note, legs, signatures } = inside;
  const bad = () => { throw new Error("This note does not add up, so it was not opened."); };
  if (note?.street !== street || !/^[0-9a-f]{16}$/.test(note.note) || !/^\d{4}-\d{2}-\d{2}$/.test(note.date) || !Array.isArray(legs) || legs.length < 2 || legs.length > MAX_SHOPS) bad();
  const known = new Map(stalls.map((stall) => [stall.id, stall.publicKey]));
  const shops = legs.map((leg) => leg.from);
  if (new Set(shops).size !== shops.length) bad();
  legs.forEach((leg, index) => {
    if (!known.has(leg.from) || leg.to !== shops[(index + 1) % shops.length] || !isAmount(leg.centavos) || leg.centavos !== legs[0].centavos) bad();
    if (leg.kind === "swap") { if (!text(leg.swap) || !text(leg.wantNote) || !text(leg.offerNote)) bad(); return; }
    if (leg.kind !== "debt" || !Array.isArray(leg.debts) || !leg.debts.length || !leg.debts.every((part) => /^[0-9a-f]{32}$/.test(part.id) && isAmount(part.centavos))) bad();
    if (leg.debts.reduce((sum, part) => sum + part.centavos, 0) !== leg.centavos) bad();
  });
  const moneyLegs = legs.filter((leg) => leg.kind === "debt").length;
  if (!moneyLegs) bad();
  const signed = {};
  for (const shop of shops) {
    if (!signatures?.[shop]) continue;
    signed[shop] = {};
    for (const [index, leg] of legs.entries()) {
      if (leg.from !== shop && leg.to !== shop) continue;
      if (!await checkLeg(note, leg, signatures[shop][index], known.get(shop))) bad();
      signed[shop][index] = signatures[shop][index];
    }
  }
  const centavos = legs[0].centavos;
  return { note, signatures: signed, circle: { centavos, debtGone: centavos * moneyLegs, swaps: legs.length - moneyLegs, shops, legs } };
}

/**
 * Before an owner may say yes: is every debt in their two legs really on their own slip,
 * for at least that amount, and is a swap within their own limit?
 *
 * @returns {string} an empty string when it fits, or the reason in plain words
 */
export function fitsOwnSlip(circle, shop, slip) {
  for (const leg of circle.legs) {
    const dir = leg.from === shop ? "owe" : leg.to === shop ? "owed" : "";
    if (!dir) continue;
    if (leg.kind === "debt") {
      for (const part of leg.debts) {
        const mine = slip.debts.find((debt) => debt.code === part.id && debt.dir === dir);
        if (!mine || mine.centavos < part.centavos) return "This note has a debt that is not on your slip.";
      }
    } else if (dir === "owe") {
      const want = slip.words.wants.find((item) => item.note === leg.wantNote);
      if (!want || leg.centavos > slip.caps[want.id]) return "This note has a swap that is over your own limit, or not on your slip.";
    } else if (!slip.words.offers.some((item) => item.note === leg.offerNote)) {
      return "This note says you give something that is not on your slip.";
    }
  }
  return "";
}
