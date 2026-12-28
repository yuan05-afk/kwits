// The stall's HTML. Every value from shop.json is escaped.
const safe = (text) => String(text).replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

// "Pandesal, 4 pesos each" becomes a name and a price. A line with no comma stays whole.
function goods(item) {
  const cut = item.indexOf(", ");
  return cut < 0 ? `<li><span>${safe(item)}</span></li>` : `<li><span>${safe(item.slice(0, cut))}</span> <span class="price">${safe(item.slice(cut + 2))}</span></li>`;
}

export function stallPage(shop, { kwits }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${safe(shop.name)}</title>
<meta name="description" content="${safe(shop.trade)}. ${safe(shop.line)}">
<meta name="theme-color" content="#f7f8f7">
<link rel="icon" href="web/icon.svg">
<link rel="preload" href="web/fonts/hanken-grotesk.woff2" as="font" type="font/woff2" crossorigin>
<script src="web/first.js"></script>
<link rel="stylesheet" href="web/base.css">
<link rel="stylesheet" href="stall.css">
<script type="module" blocking="render" src="web/site.js"></script>
<script type="module" blocking="render" src="page.js"></script>
</head>
<body>
<a class="skip" href="#ask">Skip to the counter</a>
<header class="bar">
  <div class="inner">
    <a class="brand" href="./">${safe(shop.name)}</a>
    <nav class="wide" aria-label="On this page"><a href="#ask">Ask the counter</a><a href="#notebook">Owner's notebook</a></nav>
    <a class="side" href="${safe(kwits)}">Back to Kwits</a>
    <details class="menu" id="menu"><summary>Menu</summary><nav aria-label="On this page"><a href="#ask">Ask the counter</a><a href="#notebook">Owner's notebook</a><a href="${safe(kwits)}">Back to Kwits</a></nav></details>
  </div>
</header>
<main>
  <section class="front inner">
    <div class="intro rise-all">
      <h1>${safe(shop.name)}</h1>
      <p class="lead">${safe(shop.line)}</p>
      <div class="row"><a class="button big" href="#ask">Ask the counter</a><a class="button quiet big" href="#notebook">Open the owner's notebook</a></div>
      ${shop.sample ? '<p class="small">A made-up shop. Its goods, notebook and debts are samples.</p>' : ""}
    </div>
    <div class="stamp" id="stamp" aria-hidden="true"></div>
  </section>
  <section class="part" id="ask">
    <div class="inner split">
      <section class="goods" aria-labelledby="goods-title">
        <h2 id="goods-title">On the counter</h2>
        <ul class="lines">${shop.sells.map(goods).join("")}</ul>
        <p class="small">${safe(shop.trade)}. Open ${safe(shop.hours)}.</p>
      </section>
      <section class="talk" aria-labelledby="talk-title">
        <h2 id="talk-title">Ask the counter</h2>
        <p id="who-answers" class="small">Getting the counter ready.</p>
        <div id="counter" class="arrives"></div>
        <details class="settings" open><summary>Use your own AI key</summary><div id="key" class="arrives"></div></details>
      </section>
    </div>
  </section>
  <section class="part" id="notebook" hidden aria-labelledby="notebook-title">
    <div class="inner">
      <div class="split">
        <h2 id="notebook-title">The owner's notebook</h2>
        <div class="words"><p class="lead">Turn messy notes into a sealed slip. The notes stay in this page. Your AI reads them, and you check every row.</p>
        <ol class="steps" id="steps"><li aria-current="step">Write your notes</li><li>Check every row</li><li>Seal the slip</li></ol></div>
      </div>
      <div class="split desk">
        <div class="write sheet">
          <label for="notes">Your notes, one debt or wish on each line</label>
          <textarea id="notes" rows="9" spellcheck="false"></textarea>
          <button type="button" id="read">Read my notebook</button>
          <p id="reading" class="small" role="status"></p>
        </div>
        <div class="check">
          <div class="nothing-yet" id="nothing-yet"><h3>Your rows appear here</h3><p class="small">An amount that is not written in your notes is thrown out, even if the AI insists.</p></div>
          <form id="seal" hidden>
            <div id="draft"></div>
            <details><summary>Shop key file</summary>
              <p class="small">It proves the slip is yours. Never publish it.</p>
              <input type="file" id="keyfile" accept=".json,application/json" aria-label="Open the shop key file">
              <textarea id="keys" rows="3" spellcheck="false" aria-label="Shop key"></textarea>
            </details>
            <button type="submit" class="big">Seal my slip</button>
          </form>
          <div id="sealed" role="status"></div>
        </div>
      </div>
    </div>
  </section>
</main>
<footer class="night"><div class="inner"><h2>${safe(shop.name)}</h2><p class="small">This shop is on a street that uses <a href="${safe(kwits)}">Kwits</a> to cancel debts that go in a circle. No money moves.</p></div></footer>
</body>
</html>
`;
}
