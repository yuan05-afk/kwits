// The stall's HTML. Every value from shop.json is escaped.
import { pictureFor } from "../web/trades.js";

const safe = (text) => String(text).replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

// "Pandesal, 4 pesos each" becomes a name and a price. A line with no comma stays whole.
function goods(item) {
  const cut = item.indexOf(", ");
  return cut < 0 ? `<li><span>${safe(item)}</span></li>` : `<li><span>${safe(item.slice(0, cut))}</span> <span class="price">${safe(item.slice(cut + 2))}</span></li>`;
}

export function stallPage(shop, { kwits }) {
  const picture = pictureFor(shop.trade);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${safe(shop.name)}</title>
<link rel="icon" href="web/icon.svg">
<meta name="description" content="${safe(shop.trade)}. ${safe(shop.line)}">
<meta name="theme-color" content="#0b1f1a">
<link rel="preload" href="web/fonts/familjen.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="web/base.css">
<link rel="stylesheet" href="web/stall-art.css">
<link rel="stylesheet" href="stall.css">
<link rel="stylesheet" href="color.css">
<script type="module" src="page.js"></script>
</head>
<body>
<a class="skip" href="#ask">Skip to the counter</a>
<header class="bar night">
  <a class="brand" href="./">${safe(shop.name)}</a>
  <nav aria-label="On this page"><a class="wide" href="#ask">Ask the counter</a><a class="wide" href="#notebook">Owner's notebook</a><a href="${safe(kwits)}">Back to the street</a></nav>
</header>
<main>
  <section class="front night">
    <div class="shop"><span class="art front" aria-hidden="true"><img class="off" src="web/img/${picture}-front-off.webp" alt="" width="640" height="640"><img class="on" src="web/img/${picture}-front-on.webp" alt="" width="640" height="640"><span class="cloth"></span></span></div>
    <h1>${safe(shop.name)}</h1>
    <p class="lead">${safe(shop.line)}</p>
    <div class="row"><a class="button big" href="#ask">Ask the counter</a><a class="button quiet big" href="#notebook">Open the owner's notebook</a></div>
    ${shop.sample ? '<p class="small">A made-up shop. Its goods, notebook and debts are samples.</p>' : ""}
  </section>
  <section class="counter paper" id="ask">
    <div class="inner split">
      <section class="goods" aria-labelledby="goods-title">
        <h2 id="goods-title">On the counter</h2>
        <ul>${shop.sells.map(goods).join("")}</ul>
        <p class="hours">Open ${safe(shop.hours)}.</p>
      </section>
      <section class="talk" aria-labelledby="talk-title">
        <h2 id="talk-title">Ask the counter</h2>
        <p id="who-answers" class="small"></p>
        <div id="counter"></div>
        <details class="settings" open><summary>Use your own AI key</summary><div id="key"></div></details>
      </section>
    </div>
  </section>
  <section class="notebook night" id="notebook" hidden aria-labelledby="notebook-title">
    <div class="inner">
      <h2 id="notebook-title">The owner's notebook</h2>
      <p class="lead">Turn messy notes into a sealed slip. The notes stay in this page. Your AI reads them, and you check every row.</p>
      <ol class="steps" id="steps"><li aria-current="step">Write your notes</li><li>Check every row</li><li>Seal the slip</li></ol>
      <div class="desk">
        <div class="write paper">
          <label for="notes">Your notes, one debt or wish on each line</label>
          <textarea id="notes" rows="9" spellcheck="false"></textarea>
          <button type="button" id="read">Read my notebook</button>
          <p id="reading" role="status"></p>
        </div>
        <div class="check">
          <div class="nothing-yet" id="nothing-yet"><p>Your rows appear here.</p><p class="small">An amount that is not written in your notes is thrown out, even if the AI insists.</p></div>
          <form id="seal" hidden>
            <div id="draft"></div>
            <details><summary>Stall key file</summary>
              <p class="small">It proves the slip is yours. Never publish it.</p>
              <input type="file" id="keyfile" accept=".json,application/json" aria-label="Open the stall key file">
              <textarea id="keys" rows="3" spellcheck="false" aria-label="Stall key"></textarea>
            </details>
            <button type="submit" class="big">Seal my slip</button>
          </form>
          <div id="sealed" role="status"></div>
        </div>
      </div>
    </div>
  </section>
</main>
<footer class="night"><p class="small">This stall is on a street that uses <a href="${safe(kwits)}">Kwits</a> to cancel debts that go in a circle. No money moves.</p></footer>
</body>
</html>
`;
}
