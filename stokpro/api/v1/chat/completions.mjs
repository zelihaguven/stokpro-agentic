// Pays for the assistant's model calls, so a visitor needs no key. Vercel runs this file
// on the server. The key is the GEMINI_API_KEY environment variable and never reaches the page.
// Anyone can call this address, so it takes only this site's requests, picks the model
// itself, and limits size and pace. The counts below live in one server's memory, so they
// slow abuse down but do not stop it: the real cap is the monthly spend cap set on the project in Google AI Studio.
const PROVIDER = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
const MODEL = "models/gemini-3.5-flash-lite";
const MAX_BYTES = 200_000;
const MAX_TOKENS = 4096;
const WINDOW_MS = 10 * 60 * 1000;
const PER_VISITOR = 60; // One order takes about 10 calls.
const PER_SERVER = 400;
// Google often says it is busy, or says nothing at all, and answers the next try at once.
const TRIES = 3;
const TRY_MS = 16_000; // For the start of the answer. Slow answers that worked took up to 12 seconds.
const LEAST_MS = 10_000; // A try with less time than this is not worth starting.
const PAUSE_MS = 1000; // Doubles after each try.
const TOTAL_MS = 52_000; // Vercel stops the function at 60 seconds and shows its own error.

let windowStart = 0;
let total = 0;
const visitors = new Map();

function overLimit(visitor, now) {
  if (now - windowStart > WINDOW_MS) {
    windowStart = now;
    total = 0;
    visitors.clear();
  }
  const mine = (visitors.get(visitor) ?? 0) + 1;
  visitors.set(visitor, mine);
  total += 1;
  return mine > PER_VISITOR || total > PER_SERVER;
}

/** The chat shows a plain-text refusal to the visitor as it is written. */
const refuse = (status, text) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

function sameSite(request) {
  try {
    return new URL(request.headers.get("origin")).host === request.headers.get("host");
  } catch {
    return false;
  }
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** One try: { reply } or { status, text }. A good answer is limited only until it starts, so a long one is not cut off. */
async function ask(options, visitorSignal, ms) {
  const tooSlow = new AbortController();
  const timer = setTimeout(() => tooSlow.abort(new DOMException("No answer in time", "TimeoutError")), ms);
  try {
    const reply = await fetch(PROVIDER, { ...options, signal: AbortSignal.any([visitorSignal, tooSlow.signal]) });
    return reply.ok ? { reply } : { status: reply.status, text: await reply.text() };
  } catch (error) {
    // The error's own words can repeat the key, so they are left out.
    return { status: 0, text: `${error.name} ${error.cause?.code ?? ""}` };
  } finally {
    clearTimeout(timer);
  }
}

/** How long to wait before the next try, or null when another try cannot help. */
function pauseAfter(status, text, tries) {
  if (status === 429) {
    const seconds = text.match(/"retryDelay":\s*"([\d.]+)s"/)?.[1];
    return seconds ? Number(seconds) * 1000 + 500 : null;
  }
  return status === 0 || status >= 500 ? PAUSE_MS * 2 ** (tries - 1) : null;
}

/** Asks until the provider answers. Returns its answer, or { status } of the last refusal, 0 for silence. */
async function askUntilAnswered(options, visitorSignal) {
  const end = Date.now() + TOTAL_MS;
  for (let tries = 1; ; tries += 1) {
    const { reply, status, text } = await ask(options, visitorSignal, Math.min(TRY_MS, end - Date.now()));
    if (reply) return reply;
    if (visitorSignal.aborted) return { ok: false, status };
    // The provider's own words may describe the account, so only the server log gets them.
    console.error("Provider refused", status, `try ${tries}`, text.slice(0, 500));
    const pause = pauseAfter(status, text, tries);
    if (tries === TRIES || pause === null || Date.now() + pause + LEAST_MS > end) return { ok: false, status };
    await sleep(pause);
  }
}

export async function POST(request) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return refuse(503, "The assistant is switched off. You can add your own key in Assistant settings.");
  if (!sameSite(request)) return refuse(403, "This address only serves its own page.");
  const visitor = request.headers.get("x-real-ip") ?? "unknown";
  if (overLimit(visitor, Date.now())) {
    return refuse(429, "The free assistant is busy. Try again in 10 minutes, or add your own key in Assistant settings.");
  }

  const text = await request.text();
  if (text.length > MAX_BYTES) return refuse(413, "This chat is too long. Press New chat and try again.");
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = null;
  }
  if (!Array.isArray(body?.messages) || body.messages.length === 0) return refuse(400, "The request has no messages.");

  const { messages, tools, tool_choice } = body;
  const reply = await askUntilAnswered({
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model: MODEL, messages, tools, tool_choice, stream: true, max_tokens: MAX_TOKENS }),
  }, request.signal);
  if (!reply.ok) {
    if (reply.status === 429) return refuse(429, "The free assistant has reached its limit. Try again in a minute, or add your own key in Assistant settings.");
    if (reply.status === 0 || reply.status >= 500) return refuse(503, "The AI provider is busy. Try again in a minute, or add your own key in Assistant settings.");
    return refuse(502, "The AI provider refused the request. You can add your own key in Assistant settings.");
  }
  return new Response(reply.body, { headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store" } });
}
