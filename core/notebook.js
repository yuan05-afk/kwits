// Checks what the AI read in a notebook. The AI says "line 3 is a debt of 12,500". This
// code looks at line 3 itself. An amount that is not written there is thrown out, so a
// wrong or tricked AI can never put a number into a slip. The owner still checks each row.

import { parsePesos } from "./money.js";

const TALLY = /\b[0-9A-HJKMNP-TV-Z]{5}(?:-[0-9A-HJKMNP-TV-Z]{5}){3}\b/i;

/** Split notes into numbered lines, leaving out the empty ones. */
export function notebookLines(notes) {
  return String(notes || "").split(/\r?\n/).map((text) => text.trim().slice(0, 400)).filter(Boolean).slice(0, 60)
    .map((text, index) => ({ line: index + 1, text }));
}

/** Every amount written on a line, in centavos. "5k" counts as 5,000. Tallies are skipped. */
export function amountsOn(text) {
  const plain = String(text).replace(new RegExp(TALLY, "gi"), " ");
  const found = new Set();
  for (const [, number, kilo] of plain.matchAll(/(?<![\w.,])(?:₱|php\s?|p)?(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)(k?)(?![\w]|[.,]\d)/gi)) {
    const centavos = kilo ? Math.round(Number(number.replaceAll(",", "")) * 100000) : parsePesos(number);
    if (centavos) found.add(centavos);
  }
  return [...found];
}

/** The tally written on a line, or an empty string. */
export const tallyOn = (text) => (TALLY.exec(text)?.[0] || "").toUpperCase();

const short = (value, max) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/**
 * Turn the AI's reading into rows for the owner to check.
 *
 * @param {string} notes the notebook
 * @param {{debts?, wants?, offers?}} reading rows from the AI, each with a line number
 * @returns {{debts, wants, offers, dropped: {line, reason}[]}}
 */
export function checkReading(notes, reading) {
  const lines = new Map(notebookLines(notes).map((item) => [item.line, item.text]));
  const dropped = [];
  const written = (row, amount) => {
    const text = lines.get(row.line);
    if (text === undefined) return dropped.push({ line: row.line, reason: "There is no such line." }) && null;
    const value = /^\s*[\d.]+\s*k\s*$/i.test(String(amount)) ? amountsOn(amount)[0] : parsePesos(amount);
    if (!value || !amountsOn(text).includes(value)) {
      return dropped.push({ line: row.line, reason: `The amount "${short(amount, 20)}" is not written on this line.` }) && null;
    }
    return { text, value };
  };
  const debts = [];
  for (const row of reading.debts || []) {
    const found = written(row, row.amount);
    if (!found || !["owe", "owed"].includes(row.dir)) continue;
    debts.push({ line: row.line, text: found.text, dir: row.dir, who: short(row.who, 60), what: short(row.what, 80), centavos: found.value, tally: tallyOn(found.text) });
  }
  const wants = [];
  for (const row of reading.wants || []) {
    const found = written(row, row.limit);
    if (found && short(row.note, 120)) wants.push({ line: row.line, text: found.text, note: short(row.note, 120), cap: found.value });
  }
  const offers = [];
  for (const row of reading.offers || []) {
    if (!lines.has(row.line)) dropped.push({ line: row.line, reason: "There is no such line." });
    else if (short(row.note, 120)) offers.push({ line: row.line, text: lines.get(row.line), note: short(row.note, 120) });
  }
  return { debts, wants: wants.slice(0, 6), offers: offers.slice(0, 6), dropped };
}
