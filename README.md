# Kwits

*Kwits* is what Filipinos say when a debt is settled: we're even.

Small shops often owe each other in a circle, and nobody has cash. Kwits lets the shops' own websites find that circle, so the debts cancel and no money moves. When the circle has a gap, goods or work can close it: "the electrician would take breakfast for the crew".

**Try it: [kwits.vercel.app](https://kwits.vercel.app).** No sign-up and no key needed. Press **Find a way out**.

The street, shops and debts in this repository are **made up**.

## How it works

| Step | Who decides |
|---|---|
| Each shop's own site hands over a sealed slip, after you say yes | The shop's agent, on its own address |
| Match what shops would take with what others can give | AI |
| Find the circle and the largest amount everyone can cancel | Plain code (`core/circle.js`) |
| Agree | People. Each owner sees only their own side. One no cancels everything |
| Receipt | Plain code, signed by both shops in each debt |

The AI never sets an amount and never says yes for an owner. Kwits never holds, moves or lends money. Invoices stay as they are, and trading goods can still be taxed. This is not legal or tax advice.

Every shop is its own website, and Kwits contacts none of them, not even your own, until you say yes. There is no database. Owners pass the note to each other as a locked link. Read [who can see what](docs/privacy.md), including the honest limit.

## Run it

Needs Node 22 and Chrome.

```sh
npm install
npm run setup         # fetches the agentic-web kit
npm run build
npm run serve         # Kwits on http://127.0.0.1:4100, shops on localhost:4101 to 4105
npm test              # rules, slips, receipts, notes
npm run test:browser  # the whole street in Chrome: attacks, offline shops, keyboard, phones
npm run conformance   # the challenge's own checker on all six sites
npm run real-ai       # the street with a real model, if .env.local has CONFORMANCE_GEMINI_API_KEY
npm run build live    # the public sites, with their hosting settings, into dist/live
```

Without a key, a labelled sample script answers in place of an AI. It runs the same agents, rules and tools. With your own key, the page talks straight to your provider.

## Stall Kit: give a shop its own agent site

```sh
node stall-kit/make-stall.mjs my-shop/ --kwits https://your-kwits.example
```

1. Write `my-shop/shop.json` with `id`, `name`, `trade`, `line`, `hours` and `sells`. See `street/sample/stalls/`.
2. Run the command. It makes the site and a private `stall-keys.json`. Keep that file to yourself.
3. Open the page, paste your notes, and press **Read my notebook**. Check every row, then seal.
4. Put `slip.json` in your shop folder and run the command again. The `site` folder works on any static host.

An amount that is not written in your notes is thrown out, even if the AI insists. After a circle is settled, write it in your notebook and seal a new slip, so the debt is not counted twice.

## Credits

Built on the [agentic-web](https://github.com/cognizant-ai-labs/agentic-web) kit (Apache 2.0). Font: Hanken Grotesk (SIL Open Font License). The line drawings are original and made by `web/engraving.js` while you watch.

The code in this repository is under the [MIT licence](LICENSE).
