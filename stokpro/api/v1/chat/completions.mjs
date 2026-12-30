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
  let reply;
  try {
    reply = await fetch(PROVIDER, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({ model: MODEL, messages, tools, tool_choice, stream: true, max_tokens: MAX_TOKENS }),
      signal: request.signal,
    });
  } catch {
    return refuse(502, "The AI provider did not answer. Try again in a moment.");
  }
  if (!reply.ok) {
    // The provider's own words may describe the account, so only the server log gets them.
    console.error("Provider refused", reply.status, (await reply.text()).slice(0, 500));
    if (reply.status === 429) return refuse(429, "Today's free assistant is used up. You can add your own key in Assistant settings.");
    return refuse(502, "The AI provider refused the request. You can add your own key in Assistant settings.");
  }
  return new Response(reply.body, { headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store" } });
}
