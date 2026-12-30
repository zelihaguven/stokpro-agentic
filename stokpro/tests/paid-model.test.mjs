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

/** Runs a request to its end while the clock is moved by hand, and says how long it took. */
async function finish(t, reply) {
  let done = false;
  reply.finally(() => { done = true; });
  let seconds = 0;
  for (; !done && seconds < 120; seconds += 1) {
    t.mock.timers.tick(1000);
    await new Promise(setImmediate);
  }
  assert.ok(done, "the request never ended");
  return { reply: await reply, seconds };
}
const quiet = (t) => { t.mock.method(console, "error", () => {}); t.mock.timers.enable({ apis: ["setTimeout", "Date"] }); };
const answers = (...list) => () => { const next = list.length > 1 ? list.shift() : list[0]; return next(); };
const good = () => new Response("data: [DONE]\n\n");
const busy = () => new Response("high demand", { status: 503 });
const quota = (delay) => () => new Response(JSON.stringify([{ error: { code: 429, details: [{ "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: delay }] } }]), { status: 429 });
/** Never answers, until the caller gives up. */
const silent = () => new Promise((_, fail) => { const { signal } = sent.at(-1); signal.addEventListener("abort", () => fail(signal.reason)); });

test("tries again when the provider is busy, and the visitor sees only the answer", async (t) => {
  quiet(t);
  const post = await load();
  provider = answers(busy, busy, good);
  const { reply } = await finish(t, post(request()));
  assert.equal(reply.status, 200);
  assert.equal(await reply.text(), "data: [DONE]\n\n");
  assert.equal(sent.length, 3);
});

test("gives up on a silent try and starts another", async (t) => {
  quiet(t);
  const post = await load();
  provider = answers(silent, good);
  const { reply } = await finish(t, post(request()));
  assert.equal(reply.status, 200);
  assert.equal(sent.length, 2);
});

test("stops before the host's 60 second limit, with a message a visitor can read", async (t) => {
  quiet(t);
  const post = await load();
  for (const never of [silent, busy]) {
    sent = [];
    provider = never;
    const { reply, seconds } = await finish(t, post(request()));
    assert.equal(reply.status, 503);
    assert.match(await reply.text(), /busy/);
    assert.ok(seconds < 55, `took ${seconds} seconds`);
    assert.equal(sent.length, 3);
  }
});

test("waits as long as the provider asks when the minute's quota is used up, if that fits", async (t) => {
  quiet(t);
  const post = await load();
  provider = answers(quota("12.5s"), good);
  const waited = await finish(t, post(request()));
  assert.equal(waited.reply.status, 200);
  assert.ok(waited.seconds >= 13, `took ${waited.seconds} seconds`);
  sent = [];
  provider = quota("3600s");
  const refused = await finish(t, post(request()));
  assert.equal(refused.reply.status, 429);
  assert.equal(sent.length, 1);
});

test("does not repeat a request the provider calls wrong, or one the visitor left", async (t) => {
  quiet(t);
  const post = await load();
  provider = () => new Response("bad key", { status: 400 });
  assert.equal((await finish(t, post(request()))).reply.status, 502);
  assert.equal(sent.length, 1);

  sent = [];
  const visitor = new AbortController();
  provider = () => { visitor.abort(); return busy(); };
  await finish(t, post(new Request(request(), { signal: visitor.signal })));
  assert.equal(sent.length, 1);
});

test("a long answer is not cut off once it has started", async (t) => {
  quiet(t);
  const post = await load();
  provider = good;
  const { reply } = await finish(t, post(request()));
  t.mock.timers.tick(59_000);
  assert.equal(sent[0].signal.aborted, false);
  assert.equal(await reply.text(), "data: [DONE]\n\n");
});

test("gives up on a refusal whose text never arrives", async (t) => {
  quiet(t);
  const post = await load();
  const stalled = () => {
    const { signal } = sent.at(-1);
    return new Response(new ReadableStream({ start(c) { signal.addEventListener("abort", () => c.error(signal.reason)); } }), { status: 503 });
  };
  provider = answers(stalled, good);
  assert.equal((await finish(t, post(request()))).reply.status, 200);
  assert.equal(sent.length, 2);
});

test("does not wait for a quota that leaves the next try no time", async (t) => {
  quiet(t);
  const post = await load();
  provider = quota("50s");
  const { reply } = await finish(t, post(request()));
  assert.equal(reply.status, 429);
  assert.equal(sent.length, 1);
});

test("keeps a broken key out of the server log", async (t) => {
  quiet(t);
  const post = await load();
  provider = () => { throw new TypeError('"Bearer secret-for-the-test" is an invalid header value'); };
  assert.equal((await finish(t, post(request()))).reply.status, 503);
  assert.doesNotMatch(JSON.stringify(console.error.mock.calls.map((c) => c.arguments)), /secret-for-the-test/);
});
