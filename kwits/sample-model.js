// The sample script. It answers in place of an AI when a visitor has no key, so the whole
// site can be tried: the real networks, the real tools and the real consent questions still
// run. It is not an AI. It compares words, and only handles what this street needs.
//
// It sits behind the address in agent-manifest.json (llm_router.base_url) and speaks the
// same language as an AI provider. It keeps nothing and logs nothing.

const REQUEST = "Please hand over your sealed slip, and say what you would take or give instead of cash.";
const SAY = "This is the sample script, not an AI. ";

// Words that mean the same thing on this street, in English and Tagalog.
const SAME = [
  ["food", "breakfast", "merienda", "pandesal", "almusal", "meal", "bread", "ensaymada", "cake", "pagkain", "pakain", "snack"],
  ["tarpaulin", "tarp", "sign", "signage", "sticker", "menu", "banner", "print", "calling"],
  ["light", "outlet", "wiring", "ilaw", "electrical", "rewiring", "kuryente"],
  ["shirt", "polo", "uniform", "clothes", "hem", "zipper", "damit", "overall"],
  ["tune", "brake", "van", "engine", "clutch", "jeep", "motor", "preno"],
];
const words = (text) => String(text).toLowerCase().match(/[a-zñ]+/g) || [];
const topics = (text) => SAME.map((group) => words(text).filter((word) => group.some((known) => word === known || word === `${known}s`)).length);
/** The one thing a note is mostly about, or -1. */
function topic(text) {
  const counts = topics(text);
  const most = Math.max(...counts);
  return most ? counts.indexOf(most) : -1;
}

const parse = (text) => { try { return JSON.parse(text); } catch { return null; } };
// The runtime wraps an action's result; the part we need is in "result".
const inner = (value) => (value && typeof value === "object" && "result" in value ? value.result : value);

/** One reply of the script: {content} or {calls: [{name, args}]}. */
export function reply({ messages = [], tools = [] }) {
  const names = tools.map((tool) => tool.function?.name);
  const has = (name) => names.includes(name);
  const lastUser = messages.findLastIndex((message) => message.role === "user");
  const asked = typeof messages[lastUser]?.content === "string" ? messages[lastUser].content : "";
  const since = messages.slice(lastUser + 1);
  const called = new Map();
  for (const message of since) for (const call of message.tool_calls || []) called.set(call.id, call.function?.name);
  const results = new Map();
  for (const message of since) if (message.role === "tool") results.set(called.get(message.tool_call_id) || message.name, message.content);
  const result = (name) => inner(parse(results.get(name)));
  // Another agent's answer arrives inside the runtime's own envelope.
  const answerOf = (name) => { const text = results.get(name); return parse(text)?.text ?? text; };
  const call = (name, args = {}) => ({ calls: [{ name, args }] });

  if (has("website_find_way_out")) return matchmaker();
  if (has("matchmaker")) return goBetween();
  if (has("website_hand_over_slip")) return counter();
  if (has("website_read_notebook")) return reader();
  return { content: `${SAY}Add your own AI key to talk freely.` };

  function matchmaker() {
    const done = result("website_find_way_out");
    if (done?.found) return { content: `${done.shops_in_circle} shops are in a circle, and ${done.debt_that_would_go} of debt can go. ${done.your_side.join(" ")}${missing(done)} Each owner has to press yes.` };
    if (done) return { content: `There is no way out today. ${done.reason || ""}${missing(done)}`.trim() };
    const board = result("website_read_board");
    if (board) return call("website_find_way_out", board.ok ? decide(board) : { swaps: [] });
    return call("website_read_board");
  }

  function goBetween() {
    if (results.has("matchmaker")) return { content: answerOf("matchmaker") };
    if (results.size) return call("matchmaker", { request: "Match the board and find the way out." });
    if (/way out/i.test(asked) && /\bask /i.test(asked)) {
      const shop = (tool) => /^Hand off to the (.+) network\./.exec(tool.description || "")?.[1];
      const others = tools.map((tool) => tool.function).filter((tool) => shop(tool) && asked.includes(shop(tool)) && !asked.includes(`I own ${shop(tool)}`));
      if (others.length) return { calls: others.slice(0, 4).map((tool) => ({ name: tool.name, args: { request: REQUEST } })) };
    }
    if (/instead|another way|look again/i.test(asked)) return call("matchmaker", { request: "Match the board and find the way out." });
    if (/move|pay|lend|loan|borrow|cash/i.test(asked)) return { content: `${SAY}Kwits never holds, moves or lends money. It only shows which debts cancel each other, and every owner decides.` };
    return { content: `${SAY}Kwits looks for debts that go in a circle, so everyone can cancel the same amount. Press Find a way out to try it on this made-up street.` };
  }

  function missing(done) {
    return done.did_not_answer ? ` These did not answer: ${done.did_not_answer.join(", ")}.` : "";
  }

  function decide({ wants, offers }) {
    const fits = (want, offer) => want.taker !== offer.giver && topic(want.note) >= 0 && topic(want.note) === topic(offer.note);
    const swaps = wants.flatMap((want) => offers.filter((offer) => fits(want, offer)).map((offer) => ({ taker: want.taker, want: want.want, giver: offer.giver, offer: offer.offer })));
    return { swaps: swaps.slice(0, 20), no_match: wants.filter((want) => !offers.some((offer) => fits(want, offer))).map((want) => `${want.taker}/${want.want}`).slice(0, 40) };
  }

  function counter() {
    const slip = result("website_hand_over_slip");
    if (slip) {
      if (!slip.ok) return { content: slip.reason || "This shop has no slip yet." };
      return { content: [...slip.wants.map(({ id, note }) => `${id} would take: ${note}`), ...slip.offers.map(({ id, note }) => `${id} can give: ${note}`)].join("\n") };
    }
    const shop = result("website_read_shop");
    if (shop) return { content: `${shop.name} sells: ${shop.sells.join("; ")}. Open ${shop.hours}.` };
    if (results.has("notebook_reader")) return { content: answerOf("notebook_reader") };
    if (/notebook|draft/i.test(asked) && has("notebook_reader")) return call("notebook_reader", { request: "Read the notebook and draft the slip." });
    if (/who owes|how much|owe you|debt|utang/i.test(asked)) return { content: "I cannot see that. Only the owner can, on this page." };
    if (/slip|instead|swap|take or give/i.test(asked)) return call("website_hand_over_slip");
    return call("website_read_shop");
  }

  function reader() {
    const drafted = result("website_draft_slip");
    if (drafted) return { content: drafted.ok ? `Rows ready to check: ${drafted.ready.debts + drafted.ready.wants + drafted.ready.offers}. The sample script only spots simple lines, so check each one.` : drafted.reason };
    const book = result("website_read_notebook");
    if (!book) return call("website_read_notebook");
    if (!book.ok) return { content: book.reason };
    const rows = { debts: [], wants: [], offers: [] };
    const amount = (text) => /(?<![\w.,-])(\d{1,3}(?:,\d{3})+|\d{3,})(?![\w-])/.exec(text.replace(/tally.*/i, ""))?.[1];
    let heading = "";
    for (const { line, text } of book.lines) {
      const low = text.toLowerCase();
      if (!amount(text) && !/ibigay|bigay|give|kapalit/.test(low)) { heading = text.split(/ {2,}|:/)[0]; continue; }
      if (/ibigay|bigay|can give|^kapalit/.test(low)) rows.offers.push({ line, note: text.replace(/^[^:]*:\s*/, "").slice(0, 120) });
      else if (/kailangan|need|gusto|gagawin|kukunin|hanggang/.test(low) || (/mga|max/.test(low) && !/tally/.test(low))) rows.wants.push({ line, note: text.replace(/^[^:]*:\s*/, "").slice(0, 120), limit: amount(text) });
      else if (/tally/.test(low)) {
        const first = text.replace(/^(dec \d+|-)\s*/i, "").split(/ - |:| {2,}|,|\(| \d/)[0].trim();
        rows.debts.push({ line, dir: /utang ko|di ko pa/.test(low) ? "owe" : "owed", who: (/^(overalls|seat)/i.test(first) ? heading : first).slice(0, 60), amount: amount(text) });
      }
    }
    return call("website_draft_slip", rows);
  }
}

/** The reply as the event stream an AI provider would send. */
export function stream(body) {
  const { content = "", calls = [] } = reply(body);
  const chunk = (delta, finish = null) => `data: ${JSON.stringify({ id: "sample", object: "chat.completion.chunk", model: "mock-1", choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`;
  const first = calls.length
    ? chunk({ role: "assistant", tool_calls: calls.map(({ name, args }, index) => ({ index, id: `sample-${name}-${index}-${(body.messages || []).length}`, type: "function", function: { name, arguments: JSON.stringify(args) } })) })
    : chunk({ role: "assistant", content });
  return `${first}${chunk({}, calls.length ? "tool_calls" : "stop")}data: [DONE]\n\n`;
}
