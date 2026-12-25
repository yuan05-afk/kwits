// Sealed slips. A stall publishes one small file. Its words (what the shop would take or
// give) are readable. Its debts are locked with the street's key, so a stranger who opens
// the file sees only noise of a fixed size: not a debt, an amount, or how many there are.
//
// Inside the lock, a debt has no shop names. Both shops wrote the same tally on their own
// notes, and each posts the same code made from it. The code says "these two match".
//
// What this does NOT hide: someone who holds the street's key and takes the page apart can
// work out who owes whom on that street, because each file comes from its shop's own
// address. So a street is a group that already knows each other. See docs/privacy.md.

const PADDED_BYTES = 2048;
const FORMAT = "kwits-slip-v1";
const utf8 = new TextEncoder();
const text = new TextDecoder("utf-8", { fatal: true });
const subtle = globalThis.crypto.subtle;

const toB64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const fromB64 = (value) => Uint8Array.from(atob(value), (char) => char.charCodeAt(0));

/** Make a new street key: 26 letters and digits, 130 random bits. */
export function newStreetKey() {
  const letters = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(26));
  return [...bytes].map((byte) => letters[byte % 32]).join("");
}

/** A tally is long enough that nobody can guess it from an invoice number. */
export function newTally() {
  return newStreetKey().slice(0, 20).replace(/(.{5})(?=.)/g, "$1-");
}

export function cleanTally(tally) {
  const clean = String(tally || "").toUpperCase().replace(/[^0-9A-Z]/g, "");
  if (clean.length < 16) throw new Error("A tally needs at least 16 letters and digits.");
  return clean;
}

async function derive(streetKey, purpose) {
  if (!/^[0-9A-HJKMNP-TV-Z]{26}$/.test(streetKey || "")) throw new Error("That is not a street key.");
  const base = await subtle.importKey("raw", utf8.encode(streetKey), "HKDF", false, ["deriveKey"]);
  const how = { name: "HKDF", hash: "SHA-256", salt: utf8.encode(FORMAT), info: utf8.encode(purpose) };
  return purpose === "lock"
    ? subtle.deriveKey(how, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"])
    : subtle.deriveKey(how, base, { name: "HMAC", hash: "SHA-256", length: 256 }, false, ["sign"]);
}

/** The sealed code both shops get from the same tally. */
export async function sealedCode(streetKey, tally) {
  const mac = new Uint8Array(await subtle.sign("HMAC", await derive(streetKey, "code"), utf8.encode(cleanTally(tally))));
  return [...mac.slice(0, 16)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

// The signed part, always written the same way.
const signedPart = (slip) => utf8.encode(JSON.stringify([slip.format, slip.stall, slip.made, slip.words, slip.iv, slip.locked]));

/**
 * Seal one stall's slip.
 *
 * @param {object} owner {debts: [{dir, centavos, tally}], wants: [{id, note, cap}], offers: [{id, note}]}
 * @param {{stall: string, streetKey: string, signingKey: CryptoKey, made?: string}} how
 */
export async function sealSlip(owner, { stall, streetKey, signingKey, made = new Date().toISOString().slice(0, 10) }) {
  const debts = [];
  for (const { dir, centavos, tally } of owner.debts) debts.push({ code: await sealedCode(streetKey, tally), dir, centavos });
  debts.sort((a, b) => (a.code < b.code ? -1 : 1));
  const inside = utf8.encode(JSON.stringify({ debts, caps: Object.fromEntries(owner.wants.map((want) => [want.id, want.cap])) }));
  if (inside.length > PADDED_BYTES) throw new Error("This slip is too long. Seal fewer debts at a time.");
  const padded = new Uint8Array(PADDED_BYTES).fill(32); // spaces: JSON.parse ignores them
  padded.set(inside);
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const locked = await subtle.encrypt({ name: "AES-GCM", iv, additionalData: utf8.encode(`${FORMAT}|${stall}|${made}`) }, await derive(streetKey, "lock"), padded);
  const pick = (list) => list.map(({ id, note }) => ({ id, note }));
  const slip = { format: FORMAT, stall, made, words: { wants: pick(owner.wants), offers: pick(owner.offers) }, iv: toB64(iv), locked: toB64(locked) };
  const signature = await subtle.sign({ name: "ECDSA", hash: "SHA-256" }, signingKey, signedPart(slip));
  return { ...slip, signature: toB64(signature) };
}

const isText = (value, max) => typeof value === "string" && value.length > 0 && value.length <= max;
const isList = (list) => Array.isArray(list) && list.length <= 12
  && list.every((item) => item && /^[a-z]\d{1,2}$/.test(item.id) && isText(item.note, 300));

/**
 * Check that a slip really comes from the stall the street knows, and open it.
 * It throws for a slip that was changed, forged, or locked with another street's key.
 */
export async function openSlip(slip, { stall, publicKey, streetKey }) {
  if (slip?.format !== FORMAT || slip.stall !== stall || !isText(slip.made, 10) || !isText(slip.iv, 40)
    || !isText(slip.locked, 4096) || !isText(slip.signature, 200) || !isList(slip.words?.wants) || !isList(slip.words?.offers)) {
    throw new Error("This slip is not written the way the street expects.");
  }
  const key = await subtle.importKey("jwk", publicKey, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
  let real = false;
  try {
    real = await subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, fromB64(slip.signature), signedPart(slip));
  } catch { /* unreadable text is simply not a signature */ }
  if (!real) throw new Error("This slip is not signed by its stall.");
  let inside;
  try {
    const opened = await subtle.decrypt({ name: "AES-GCM", iv: fromB64(slip.iv), additionalData: utf8.encode(`${FORMAT}|${stall}|${slip.made}`) },
      await derive(streetKey, "lock"), fromB64(slip.locked));
    inside = JSON.parse(text.decode(opened));
  } catch {
    throw new Error("This slip belongs to another street.");
  }
  return { stall, debts: inside.debts, caps: inside.caps, words: slip.words };
}

/** Make a stall's signing keys, as JSON the owner can keep in a file. */
export async function newStallKeys() {
  const pair = await subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const strip = ({ kty, crv, x, y, d }) => (d ? { kty, crv, x, y, d } : { kty, crv, x, y });
  return { privateKey: strip(await subtle.exportKey("jwk", pair.privateKey)), publicKey: strip(await subtle.exportKey("jwk", pair.publicKey)) };
}

export function importSigningKey(jwk) {
  return subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
}
