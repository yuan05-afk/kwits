// Which of the six drawn stalls fits a shop. Used by the pages and by the Stall Kit.
const TRADES = [[/bak|bread|panader|food|carinder|eatery|cater/i, "bakery"], [/print|sign|tarp/i, "print"], [/motor|repair|mechan|auto|talyer|vulcan/i, "repair"], [/tailor|cloth|sew|dress/i, "tailor"], [/electr/i, "electric"]];
export const pictureFor = (trade) => TRADES.find(([word]) => word.test(trade))?.[1] || "store";
