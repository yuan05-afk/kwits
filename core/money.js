// Money is always a whole number of centavos. No floating point ever touches an amount.

export const MAX_CENTAVOS = 100_000_000_00; // one hundred million pesos: far above any stall debt

/** True for an amount a debt may have: a whole number of centavos above zero. */
export function isAmount(value) {
  return Number.isSafeInteger(value) && value > 0 && value <= MAX_CENTAVOS;
}

/** Throw unless the value is a valid amount. */
export function assertAmount(value, what = "Amount") {
  if (!isAmount(value)) throw new RangeError(`${what} must be a whole number of centavos above zero.`);
  return value;
}

/**
 * Read an amount as a person writes it: "12,500", "P1,250.50", "₱ 800".
 * Returns centavos, or null when the text is not exactly one clear amount.
 */
export function parsePesos(text) {
  const match = /^\s*(?:₱|php|p)?\s*(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?\s*(?:pesos?)?\s*$/i.exec(String(text ?? ""));
  if (!match) return null;
  const pesos = Number(match[1].replaceAll(",", ""));
  const centavos = pesos * 100 + Number((match[2] || "").padEnd(2, "0"));
  return isAmount(centavos) ? centavos : null;
}

/** Show centavos as pesos: 1030000 becomes "₱10,300", 1050 becomes "₱10.50". */
export function pesos(centavos) {
  const whole = Math.trunc(centavos / 100);
  const rest = Math.abs(centavos % 100);
  const sign = centavos < 0 && whole === 0 ? "-" : "";
  return `₱${sign}${whole.toLocaleString("en-US")}${rest ? `.${String(rest).padStart(2, "0")}` : ""}`;
}
