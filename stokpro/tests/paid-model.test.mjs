import test from "node:test";
import assert from "node:assert/strict";

const realFetch = globalThis.fetch;
let sent = [];
let provider = () => new Response("data: [DONE]\n\n");
globalThis.fetch = async (url, options) => { sent.push({ url, ...options }); return provider(); };
test.after(() => { globalThis.fetch = realFetch; });

const load = async () => { sent = []; return (await import(`../api/v1/chat/completions.mjs?${Math.random()}`)).POST; };
const request = ({ origin = "https://stokpro.test", ip = "1.1.1.1", body = { messages: [{ role: "user", content: "Hi" }] }, headers = {} } = {}) =>
  new Request("https://stokpro.test/api/v1/chat/completions", {
    method: "POST",
    headers: { host: "stokpro.test", origin, "x-real-ip": ip, ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

test("sends the site's key, and picks the model and the length itself", async () => {
  process.env.GEMINI_API_KEY = "secret-for-the-test";
  const post = await load();
  const reply = await post(request({ headers: { authorization: "Bearer visitor" }, body: { model: "expensive", max_tokens: 9e9, n: 50, messages: [{ role: "user", content: "Hi" }] } }));
  assert.equal(reply.status, 200);
  assert.equal(await reply.text(), "data: [DONE]\n\n");
  assert.equal(sent[0].headers.Authorization, "Bearer secret-for-the-test");
  const body = JSON.parse(sent[0].body);
  assert.deepEqual([body.model, body.max_tokens, body.n], ["models/gemini-3.5-flash-lite", 4096, undefined]);
});

test("refuses other sites, broken or huge requests, and a missing key, and calls nobody", async () => {
  const post = await load();
  assert.equal((await post(request({ origin: "https://elsewhere.test" }))).status, 403);
  assert.equal((await post(request({ body: "{oops" }))).status, 400);
  assert.equal((await post(request({ body: { messages: [] } }))).status, 400);
  assert.equal((await post(request({ body: { messages: ["x".repeat(200_001)] } }))).status, 413);
  delete process.env.GEMINI_API_KEY;
  assert.equal((await post(request())).status, 503);
  process.env.GEMINI_API_KEY = "secret-for-the-test";
  assert.equal(sent.length, 0);
});

test("slows down one visitor without stopping another", async () => {
  const post = await load();
  for (let i = 0; i < 60; i += 1) assert.equal((await post(request())).status, 200);
  const refused = await post(request());
  assert.equal(refused.status, 429);
  assert.match(refused.headers.get("content-type"), /^text\/plain/);
  assert.equal((await post(request({ ip: "2.2.2.2" }))).status, 200);
});

test("never shows the visitor the provider's error text", async (t) => {
  t.mock.method(console, "error", () => {});
  const post = await load();
  provider = () => new Response("account 12345 has no credit", { status: 429 });
  const reply = await post(request());
  assert.equal(reply.status, 429);
  assert.doesNotMatch(await reply.text(), /12345/);
  provider = () => new Response("data: [DONE]\n\n");
});
