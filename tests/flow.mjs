// The whole story in a real browser: count, offer, order, cancel, decline.
// Both sites, the consent card, the order window and the runtime are real. Only the AI
// model is played by a script, so this does not show how a real model behaves.
//   npm run test:flow             (needs Playwright, and the contest repository as in scripts/build.mjs)
//   SHOTS=<folder> npm run test:flow   also saves screenshots
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");
const root = fileURLToPath(new URL("..", import.meta.url));
const contest = process.env.AGENTIC_WEB ?? `${root}/../agentic-web`;
const STOKPRO = "http://localhost:8081";
const LABELS = "http://127.0.0.1:8080";

const serve = (site, port, host) =>
  spawn(process.execPath, [`${contest}/skills/agentify-website/scripts/serve_site.mjs`, `${root}/${site}`, "--port", port, "--open-as", host], { stdio: "ignore" });
const servers = [serve("labelmaker", "8080", "127.0.0.1"), serve("stokpro", "8081", "localhost")];

/** Plays the model: picks the next tool call or answer from the conversation so far. */
function reply({ messages, tools = [] }) {
  const names = tools.map((t) => t.function.name);
  const lastUser = messages.findLastIndex((m) => m.role === "user");
  const asked = JSON.stringify(messages[lastUser].content);
  const results = messages.slice(lastUser + 1).filter((m) => m.role === "tool").map((m) => m.content);
  const parsed = (text) => { try { return JSON.parse(text); } catch { return null; } };
  const call = (name, args = {}) => {
    assert.ok(names.includes(name), `${name} is offered. Offered: ${names}`);
    return { name, args };
  };

  if (messages[0].content.includes("Corner Label Works website")) {
    if (results.length) return JSON.stringify(parsed(results[0]).result ?? parsed(results[0])[0]?.result ?? parsed(results[0]));
    return asked.includes("order 50") ? call("website_place_order", { material: "label", qty: 50, delivery: "fast" }) : call("website_get_offer", { material: "label", qty: 50 });
  }
  if (asked.includes("sewn so far")) {
    return results.length ? "I filled in the form. Check it and press Save count." : call("website_fill_count_form", { sewn: 200, left: 280 });
  }
  const ordering = asked.includes("fast delivery");
  if (!results.length) return call("labelmaker", { request: ordering ? "The visitor chose fast delivery. Please order 50 labels now." : "What do 50 labels cost, and how fast can they arrive?" });
  if (results.length === 1) {
    const text = parsed(results[0])?.text ?? results[0];
    const data = parsed(text);
    if (!data) return `No answer: ${text}`;
    if (!data.ok) return `Not ordered: ${data.reason}`;
    if (ordering) return call("website_record_order", { orderId: data.orderId, qty: data.qty, leadDays: data.leadDays });
    return call("website_check_offer", { qty: data.qty, offers: data.options.map(({ delivery, leadDays, price }) => ({ delivery, leadDays, price })) });
  }
  return `Result: ${results.at(-1)}`;
}

const chunk = (delta, finish = null) => `data: ${JSON.stringify({ id: "x", object: "chat.completion.chunk", created: 1, model: "script", choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`;
function answer(body) {
  const next = reply(body);
  const parts = typeof next === "string"
    ? [chunk({ role: "assistant", content: next }), chunk({}, "stop")]
    : [chunk({ role: "assistant", tool_calls: [{ index: 0, id: `c${body.messages.length}`, type: "function", function: { name: next.name, arguments: JSON.stringify(next.args) } }] }), chunk({}, "tool_calls")];
  return `${parts.join("")}data: [DONE]\n\n`;
}

// A dead proxy: whatever the script does not answer fails here and never reaches a provider.
const browser = await chromium.launch({ proxy: { server: "http://127.0.0.1:9", bypass: "localhost,127.0.0.1" } });
const pages = [];
const errors = [];
let modelError = null;

/** Opens StokPro with a made-up key and every model request answered by the script. */
async function open({ key = true } = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const calls = { labels: 0 };
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
  await context.route(/^https:/, async (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (request.url().endsWith("/chat/completions")) {
      try {
        return await route.fulfill({ status: 200, headers: { ...cors, "content-type": "text/event-stream" }, body: answer(request.postDataJSON()) });
      } catch (error) {
        modelError = error;
      }
    }
    if (request.url().endsWith("/models")) return route.fulfill({ status: 200, headers: cors, json: { data: [{ id: "models/gemini-3.5-flash-lite" }] } });
    return route.fulfill({ status: 404, headers: cors, body: "" });
  });
  context.on("request", (request) => { if (request.url().startsWith(LABELS)) calls.labels += 1; });
  context.setDefaultTimeout(8000);
  const page = await context.newPage();
  pages.push(page);
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(STOKPRO);
  await page.locator("#assistant-status").getByText("To start").waitFor();
  if (!key) return { context, page, calls };
  await page.getByRole("button", { name: "Get prices" }).click();
  await page.getByRole("button", { name: "Connect the assistant" }).click();
  await page.fill("#ns-key", "AIzaMadeUpKeyForTheTest");
  // Saving a key reloads the page. The greeting shows that the chat is ready again.
  await Promise.all([page.waitForEvent("load"), page.click("#ns-apply")]);
  await page.locator("#ns-msgs").getByText("Tell me today").waitFor();
  const ask = async (text) => { await page.fill("#ns-input", text); await page.click("#ns-send"); };
  const said = (text) => page.locator("#ns-msgs").getByText(text).last().waitFor({ timeout: 8000 });
  const headline = () => page.locator("#headline").innerText();
  const card = (label) => page.locator(".ns-consent-actions button", { hasText: label }).last().click({ timeout: 8000 });
  const shot = (name) => (process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }) : null);
  return { context, page, calls, ask, said, headline, card, shot };
}

/** Asks for the order and answers in the label maker's window. */
async function order({ context, page, ask, card, shot }, button, start = () => ask("Order 50 labels with fast delivery.")) {
  await start();
  await card(/^Allow$/);
  const prompt = page.locator(".ns-action-window button").first();
  await prompt.waitFor({ timeout: 8000 });
  await shot("order-prompt");
  const [popup] = await Promise.all([context.waitForEvent("page"), prompt.click()]);
  await popup.getByRole("button", { name: button }).waitFor({ timeout: 8000 });
  assert.equal(new URL(popup.url()).origin, LABELS);
  const text = await popup.locator("main").innerText();
  if (process.env.SHOTS) await popup.screenshot({ path: `${process.env.SHOTS}/order-window.png` });
  await popup.getByRole("button", { name: button }).click();
  return text;
}

const steps = {
  async "I already ordered: an order from elsewhere counts, and a mistake can be removed"() {
    const { context, page } = await open({ key: false });
    const shot = (name) => (process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }) : null);
    const headline = () => page.locator("#headline").innerText();
    const write = page.getByRole("button", { name: "Write it down" });
    await page.getByText("I already ordered").click();
    await write.click();
    assert.match(await page.locator("#ordered-message").innerText(), /How many labels\? Type a whole number/);
    await page.fill("[name=qty]", "50");
    await page.fill("[name=leadDays]", "2");
    await write.click();
    assert.match(await page.locator("#ordered-message").innerText(), /order number, or who/);
    await page.fill("[name=orderId]", "CLW-0M9BFM6");
    await shot("already-form");
    await write.click();
    assert.equal(await headline(), "50 labels are on the way");
    await page.reload();
    assert.equal(await headline(), "50 labels are on the way");
    await shot("already-done");
    await page.getByRole("button", { name: "Remove" }).click();
    assert.equal(await headline(), "Buy 50 labels");
    await context.close();
  },
  async "the label maker's own page takes an order, and Cancel or Escape orders nothing"() {
    const { context, page } = await open({ key: false });
    const shot = (name) => (process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }) : null);
    await page.goto(LABELS);
    await page.fill("#qty", "70");
    const start = page.getByRole("button", { name: "Order 100 labels, fast delivery" });
    const box = page.getByRole("dialog");
    await start.click();
    assert.match(await box.innerText(), /100 \(2 × 50\)[\s\S]*fast, 2 working days[\s\S]*\$21\.00/);
    await shot("own-order");
    await box.getByRole("button", { name: "Cancel" }).click();
    assert.equal(await box.count(), 0);
    await start.click();
    await page.keyboard.press("Escape");
    assert.equal(await box.count(), 0);
    await start.click();
    await box.getByRole("button", { name: "Order 100 labels" }).click();
    assert.match(await box.innerText(), /Ordered\s+Your order number is CLW-/);
    await shot("own-ordered");
    await box.getByRole("button", { name: "Close" }).click();
    assert.equal(await box.count(), 0);
    await context.close();
  },
  async "without a key, the example shows the whole order and changes nothing"() {
    const { context, page, calls } = await open({ key: false });
    const saved = await page.evaluate(() => localStorage.getItem("stokpro.v1"));
    assert.equal(await page.locator("#next-time").innerText(), "Next time, buy 550 for 500 shirts.");
    await page.getByRole("button", { name: "See an example" }).click();
    const example = page.getByRole("dialog");
    const shot = (name) => (process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }) : null);
    for (const [name, press] of [["example-1", "Allow"], ["example-2", "Order 50"], ["example-3", "Order 50 labels"]]) {
      await example.getByText("Nobody is contacted and nothing is ordered").waitFor();
      await shot(name);
      await example.getByRole("button", { name: press, exact: true }).click();
    }
    await example.getByRole("heading", { name: "50 labels are on the way" }).waitFor();
    await shot("example-4");
    await example.getByRole("button", { name: "Close example" }).click();
    assert.equal(await page.locator("#headline").innerText(), "Buy 50 labels");
    assert.equal(await page.evaluate(() => localStorage.getItem("stokpro.v1")), saved);
    assert.equal(calls.labels, 0);
    await context.close();
  },
  async "typing mistakes in the count: Enter, empty box, odd number, fix"() {
    const { context, page } = await open({ key: false });
    await page.setViewportSize({ width: 1366, height: 768 });
    const shot = (name) => (process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }) : null);
    const focused = () => page.evaluate(() => document.activeElement.name);
    const message = () => page.locator("#message").innerText();
    await page.fill("[name=sewn]", "310");
    await page.press("[name=sewn]", "Enter");
    assert.equal(await focused(), "left");
    await page.press("[name=left]", "Enter");
    assert.match(await message(), /^Labels left in the box: type a whole number/);
    assert.equal(await focused(), "left");
    await page.fill("[name=left]", "20");
    await page.press("[name=left]", "Enter");
    assert.match(await message(), /110 more shirts, but 260 labels are gone\. That means 150 spoiled or lost/);
    assert.equal(await page.locator("#headline").innerText(), "Buy 50 labels", "nothing is saved before Yes");
    const seen = await page.getByRole("button", { name: "Yes, save it" }).boundingBox();
    assert.ok(seen.y > 0 && seen.y + seen.height <= 768, "the question is in sight on a small laptop");
    await shot("odd-number");
    await page.getByRole("button", { name: "Yes, save it" }).click();
    assert.equal(await page.locator("#headline").innerText(), "Buy 300 labels");
    await page.getByRole("button", { name: "Fix last count" }).click();
    assert.deepEqual([await page.inputValue("[name=sewn]"), await page.inputValue("[name=left]")], ["310", "20"]);
    await page.fill("[name=left]", "170");
    await shot("fixing");
    await page.getByRole("button", { name: "Save the fix" }).click();
    assert.equal(await page.locator("#saved").innerText(), "Day 3 saved: 310 sewn, 170 left.");
    assert.equal(await page.evaluate(() => scrollY), 0);
    assert.equal(await page.inputValue("[name=day]"), "4");
    await shot("fixed");
    await context.close();
  },
  async "a sentence fills in the form and saves nothing"() {
    const s = await open();
    const saved = await s.page.evaluate(() => localStorage.getItem("stokpro.v1"));
    await s.ask("200 sewn so far, 280 labels left.");
    await s.said("press Save count");
    assert.deepEqual([await s.page.inputValue("[name=sewn]"), await s.page.inputValue("[name=left]"), await s.page.inputValue("[name=day]")], ["200", "280", "2"]);
    assert.equal(await s.page.evaluate(() => localStorage.getItem("stokpro.v1")), saved);
    await s.context.close();
  },
  async "Get prices, Allow, then Order: the buttons on the page are enough"() {
    const s = await open();
    await s.shot("start");
    await s.page.getByRole("button", { name: "Get prices" }).click();
    await s.page.locator(".ns-consent-actions").waitFor();
    assert.equal(s.calls.labels, 0, "nothing reaches the label maker before Allow");
    await s.shot("card");
    await s.card(/^Allow$/);
    await s.page.locator(".offer").first().waitFor();
    const offers = await s.page.locator(".offer").allInnerTexts();
    assert.match(offers[0], /\$15\.00\s+Fast, 2 working days\s+Arrives in time\s+Order 50/);
    assert.match(offers[1], /\$6\.00\s+Normal, 5 working days\s+Too late\s+Order anyway/);
    await s.said("arrives in time");
    await s.shot("offers");
    await order(s, "Order 50 labels", () => s.page.getByRole("button", { name: "Order 50" }).click());
    await s.said("on the way");
    assert.equal(await s.headline(), "50 labels are on the way");
    assert.equal(await s.page.locator(".offer").count(), 0);
    await s.context.close();
  },
  async "declining the card contacts nobody"() {
    const s = await open();
    await s.ask("Ask the label maker for the 50 labels I am short.");
    await s.card(/^Decline$/);
    await s.said("The user declined");
    assert.equal(s.calls.labels, 0);
    await s.context.close();
  },
  async "a confirmed order is on the way, survives a reload, and arrives"() {
    const s = await open();
    const text = await order(s, "Order 50 labels");
    assert.match(text, /50 \(1 × 50\)[\s\S]*fast, 2 working days[\s\S]*\$15\.00/);
    await s.said("on the way");
    assert.equal(await s.headline(), "50 labels are on the way");
    await s.page.waitForTimeout(600);
    await s.shot("on-the-way");
    const [saved] = await s.page.evaluate(() => JSON.parse(localStorage.getItem("stokpro.v1")).orders);
    assert.deepEqual([saved.qty, saved.leadDays, saved.status], [50, 2, "on the way"]);
    await s.page.reload();
    assert.equal(await s.headline(), "50 labels are on the way");
    await s.page.getByRole("button", { name: "They arrived" }).click();
    assert.equal(await s.headline(), "You have enough labels");
    assert.equal(await s.page.locator("#orders li").count(), 0);
    await s.context.close();
  },
  async "cancelling in the window changes nothing"() {
    const s = await open();
    await order(s, "Cancel");
    await s.said("Not ordered: The visitor cancelled");
    assert.equal(await s.headline(), "Buy 50 labels");
    const saved = JSON.parse(await s.page.evaluate(() => localStorage.getItem("stokpro.v1")));
    assert.ok(!saved || saved.orders.length === 0);
    await s.context.close();
  },
};

let failed = 0;
try {
  await new Promise((resolve) => setTimeout(resolve, 800));
  await Promise.all(Object.entries(steps).filter(([name]) => name.includes(process.argv[2] ?? "")).map(async ([name, step]) => {
    try {
      await step();
      console.log(`ok   ${name}`);
    } catch (error) {
      failed += 1;
      console.log(`FAIL ${name}\n     ${error.message}`);
    }
  }));
  if (failed) {
    for (const page of pages.filter((p) => !p.isClosed())) console.log(`---- chat\n${await page.locator("#agent-app").innerText()}`);
  }
  if (modelError) { failed += 1; console.log(`FAIL script: ${modelError.message}`); }
  if (errors.length) { failed += 1; console.log(`FAIL page errors: ${errors.join("; ")}`); }
} finally {
  await browser.close();
  for (const server of servers) server.kill();
}
process.exitCode = failed ? 1 : 0;
