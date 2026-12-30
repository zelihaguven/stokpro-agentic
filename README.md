# StokPro

Small sewing workshops run out of labels in the middle of an order: 500 labels are bought for 500 shirts, but some get lost or spoiled. StokPro works out from an end of day count how many labels to buy and by when, and its assistant asks the label maker's assistant for prices and delivery times. The order is confirmed in the label maker's own window.

[![The video without sound: labels run out at shirt 454 of 500, StokPro says to buy 50, two agents talk after the visitor allows it, and the order is confirmed at the label maker](docs/video.gif)](docs/video.mp4)

*[Watch it with music](docs/video.mp4), 46 seconds: the problem, one order, how the two sites talk, and the code behind it. Its screens are from one real order on the live sites, with the waits cut.*

![One order: the page says to buy 50 labels, the assistant asks the label maker, two deliveries come back, the buyer confirms, and the labels are on the way](docs/order.gif)

*A real run: a live AI model answered. The sites ran on one computer.*

Made for the [Open Agentic Web Challenge](https://github.com/cognizant-ai-labs/agentic-web), a hackathon by Cognizant AI Lab. Try it at https://stokpro-agentic.vercel.app. All shop names, stock and prices are made up. Nothing is paid or sent.

| Folder | Site |
| --- | --- |
| `stokpro/` | The count, the forecast, the orders, and an assistant |
| `labelmaker/` | A made-up label maker with prices, Order buttons, and an assistant |

## What it does

1. **Says what to buy.** "Buy 50 labels. They must arrive within 2 working days." The sum behind it is on the page.
2. **Gets prices.** The assistant asks the label maker's assistant, after the visitor allows it. The page marks which delivery arrives in time.
3. **Orders.** The visitor confirms in the label maker's own window. StokPro writes the order down.
4. **Catches typing mistakes.** If 150 labels vanish in a day, it asks before it saves. The last count can be fixed.

![Typing 20 instead of 170: the page asks whether 150 labels were really lost, and the number is corrected](docs/fix.gif)

No AI account? The count, the forecast, "I already ordered" and **See an example** work without one. The example is written by hand and says so. On the [live site](https://stokpro-agentic.vercel.app) the assistant needs no key either: the site pays for its model calls.

## How it meets the challenge

| The challenge asks for | Where it is |
| --- | --- |
| A public `.json` file that describes the agent network | `stokpro/stokpro.network.json`, `labelmaker/labelmaker.network.json` |
| A runtime that runs it in the browser | `runtime/` in each site |
| An interface to use the agents | The assistant beside each page, and the **Get prices** and **Order** buttons |
| An interface to set the AI model and key | **Assistant settings** on each page |
| Agents that work across sites | StokPro's agent calls the label maker's agent, on another address, after the visitor allows it |

The count and the forecast work without a key. `stokpro/js/forecast.js` does all the arithmetic; the AI model does none.

## Run it

Needs Node.js 22 and the contest repository next to this one. The files hold the live addresses, so the second command brings back the local ones, and a visitor's own key for the assistant:

```shell
git clone https://github.com/cognizant-ai-labs/agentic-web ../agentic-web
git checkout 633da3f -- stokpro/agent-manifest.json stokpro/stokpro.hocon stokpro/stokpro.network.json stokpro/index.html labelmaker/bridge/bridge-actions.js
node ../agentic-web/skills/agentify-website/scripts/serve_site.mjs labelmaker --port 8080 --open-as 127.0.0.1
node ../agentic-web/skills/agentify-website/scripts/serve_site.mjs stokpro --port 8081 --open-as localhost
```

Run each server in its own terminal, then open http://localhost:8081/. Before you commit, go back to the live addresses with `git restore --source=HEAD --staged --worktree stokpro labelmaker`, which also drops your other uncommitted changes in those folders. For the assistant, open **Assistant settings** and add your own key. Use one with a low spending limit. The default with a Google AI Studio key is `models/gemini-3.8-flash`; other models and providers can be picked there. The whole order was tried once each, through OpenRouter, with Gemini 3.8 Flash and Claude Haiku 5.5. A Google AI Studio key pasted on the page has not been tried yet. Your messages and the page data the assistant reads go to the provider you pick. To stop, select **Delete setup** and close the tab.

Try:

1. "200 sewn so far, 280 labels left."
2. Press **Get prices**, then **Allow** in the assistant.
3. Press **Order 50**, then **Allow**, and confirm in the label maker's window.

## Test it

```shell
npm test                    # the forecast, the saved record and the shop's rules
npm run test:flow           # the whole story in a browser, with a scripted model (needs Playwright and the local addresses)
npm run build -- --check    # the agent networks
```

## Put it online

Each folder is its own static site and needs its own address: on a shared address the assistant would not ask before contacting the label maker. On Vercel, make two projects from this repository, with the root directories `labelmaker` and `stokpro`. `vercel.json` sets the headers. This project runs that way at https://stokpro-agentic.vercel.app and https://corner-label-works.vercel.app. For your own copy, once both addresses are known:

```shell
npm run addresses -- https://<stokpro address> https://<label maker address>
npm run build
```

**Letting visitors use the assistant without a key.** Add `--site-pays` to the addresses command and set `GEMINI_API_KEY` as a secret environment variable on the StokPro project only. `stokpro/api/v1/chat/completions.mjs` then calls Gemini (`models/gemini-3.5-flash-lite`) from the server; the key never reaches the page. When Gemini is busy, it tries up to three times. It serves only its own page's requests, fixes the model, and limits each visitor, but scripts can fake those headers, so also set a monthly spend cap in Google AI Studio. Tried on Vercel with a real free tier key on 30 December 2026: all five test orders went through, in 44 to 74 seconds. That key was limited to 15 requests a minute and one order takes about 11, so turn on billing if several visitors may come at once.

Deploy `labelmaker/` first, then `stokpro/`, and check both with `conformance/check_site.mjs` from the contest repository.

Network addresses: `<stokpro address>/stokpro` and `<label maker address>/labelmaker`. The label maker shares `get_offer` and `place_order` with StokPro's address only.

## Limits

- One order and one material, in one browser. The count and the orders are saved only there. The only server code passes the assistant's messages to Gemini.
- The assistant works only while the page is open.
- The visitor allows every contact with the label maker on a card, and confirms every order in its window.

## Licenses

This project is under Apache 2.0 (`LICENSE`).

`runtime/` in both sites, and the parts of `site.js`, `styles.css` and the `.hocon` files adapted from the contest repository's templates, are under Apache 2.0 (`runtime/LICENSE.txt`). The Figtree font is under the SIL Open Font License (`fonts/LICENSE.txt`).
