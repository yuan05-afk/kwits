// Receipts. When every owner has said yes, each leg of the circle has one statement, signed
// by the two shops it is about. A shop's receipt holds its own two statements and nothing
// about the rest of the circle.

const subtle = globalThis.crypto.subtle;
const FORMAT = "kwits-receipt-v1";
const utf8 = new TextEncoder();
const toB64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const fromB64 = (value) => Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
const ALGORITHM = { name: "ECDSA", hash: "SHA-256" };

export const newNoteId = () => [...globalThis.crypto.getRandomValues(new Uint8Array(8))].map((byte) => byte.toString(16).padStart(2, "0")).join("");

/** The exact words both shops sign for one leg. */
export function statement({ street, note, date }, leg) {
  const detail = leg.kind === "swap" ? { takes: leg.wantNote, gives: leg.offerNote }
    : { debts: [...leg.debts].sort((a, b) => (a.id < b.id ? -1 : 1)).map(({ id, centavos }) => ({ code: id, centavos })) };
  return JSON.stringify([FORMAT, street, note, date, leg.kind, leg.from, leg.to, leg.centavos, detail]);
}

/** One owner signs their own two legs. This is what pressing yes does. */
export async function signOwnLegs(note, circle, shop, signingKey) {
  const signed = {};
  for (const [index, leg] of circle.legs.entries()) {
    if (leg.from !== shop && leg.to !== shop) continue;
    signed[index] = toB64(await subtle.sign(ALGORITHM, signingKey, utf8.encode(statement(note, leg))));
  }
  return signed;
}

/** Check one signature on one leg. */
export async function checkLeg(note, leg, signature, publicKey) {
  try {
    const key = await subtle.importKey("jwk", publicKey, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
    return await subtle.verify(ALGORITHM, key, fromB64(signature), utf8.encode(statement(note, leg)));
  } catch {
    return false;
  }
}

/** The receipt one shop keeps. */
export function receiptFor(note, circle, shop, signatures) {
  const legs = [];
  for (const [index, leg] of circle.legs.entries()) {
    if (leg.from !== shop && leg.to !== shop) continue;
    legs.push({ statement: statement(note, leg), signatures: { [leg.from]: signatures[leg.from][index], [leg.to]: signatures[leg.to][index] } });
  }
  return { format: FORMAT, street: note.street, note: note.note, date: note.date, shop, legs };
}

/** Check a receipt someone was given: every statement signed by both of its shops. */
export async function checkReceipt(receipt, publicKeys) {
  if (receipt?.format !== FORMAT || !Array.isArray(receipt.legs) || receipt.legs.length !== 2) return false;
  for (const { statement: words, signatures } of receipt.legs) {
    let head;
    try { head = JSON.parse(words); } catch { return false; }
    const [from, to] = [head[5], head[6]];
    if (head[1] !== receipt.street || head[2] !== receipt.note || head[3] !== receipt.date || ![from, to].includes(receipt.shop) || from === to) return false;
    for (const shop of [from, to]) {
      try {
        const key = await subtle.importKey("jwk", publicKeys[shop], { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
        if (!await subtle.verify(ALGORITHM, key, fromB64(signatures[shop]), utf8.encode(words))) return false;
      } catch { return false; }
    }
  }
  return true;
}
