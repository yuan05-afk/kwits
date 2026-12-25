// The stall's HTML. Every value from shop.json is escaped.
const safe = (text) => String(text).replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

export function stallPage(shop, { kwits }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${safe(shop.name)}</title>
<link rel="icon" href="web/icon.svg">
<meta name="description" content="${safe(shop.trade)}. ${safe(shop.line)}">
<link rel="stylesheet" href="web/base.css">
<link rel="stylesheet" href="stall.css">
<link rel="stylesheet" href="color.css">
<script type="module" src="page.js"></script>
</head>
<body>
${shop.sample ? '<p class="sample-note">A made-up shop. Its goods, notebook and debts are samples.</p>' : ""}
<header class="front">
  <div class="awning" aria-hidden="true"></div>
  <h1>${safe(shop.name)}</h1>
  <p class="line-of-trade">${safe(shop.line)}</p>
</header>
<main>
  <section class="goods" aria-labelledby="goods-title">
    <h2 id="goods-title">On the counter</h2>
    <ul>${shop.sells.map((item) => `<li>${safe(item)}</li>`).join("")}</ul>
    <p>Open ${safe(shop.hours)}.</p>
    <details class="settings" open><summary>Use your own AI key</summary><div id="key"></div></details>
  </section>
  <section class="talk" aria-labelledby="talk-title">
    <h2 id="talk-title">Ask the counter</h2>
    <div id="counter"></div>
    <p id="who-answers" class="small"></p>
  </section>
  <section class="notebook" id="notebook" hidden aria-labelledby="notebook-title">
    <h2 id="notebook-title">The owner's notebook</h2>
    <p>Notes stay in this page. The AI reads them on your key, you check every row, then this page seals them.</p>
    <label for="notes">Notes, one debt or wish on each line</label>
    <textarea id="notes" rows="9" spellcheck="false"></textarea>
    <div class="row"><button type="button" id="read">Read my notebook</button><p id="reading" role="status"></p></div>
    <form id="seal" hidden>
      <div id="draft"></div>
      <details><summary>Stall key file</summary>
        <p class="small">It proves the slip is yours. Never publish it.</p>
        <input type="file" id="keyfile" accept=".json,application/json" aria-label="Open the stall key file">
        <textarea id="keys" rows="3" spellcheck="false" aria-label="Stall key"></textarea>
      </details>
      <button type="submit">Seal my slip</button>
    </form>
    <p id="sealed" role="status"></p>
  </section>
</main>
<footer><p>This stall is on a street that uses <a href="${safe(kwits)}">Kwits</a> to cancel debts that go in a circle. No money moves.</p></footer>
</body>
</html>
`;
}
