// LP5 change K (docs/build/LP5.md section 4.1): the tests sign the way the
// server does. This file writes out its own copy of the signing scheme in
// src/signing.js (change F) instead of importing it, so a change to the
// server's scheme fails the tests instead of moving with them (standard rule
// 12, and the note in LP5 section 2).
const crypto = require("crypto");

// The shared webServer's SESSION_SECRET (playwright.config.js).
const SHARED_SECRET = "test-session-secret";

// The hex HMAC-SHA256, keyed with secret, of the session, the scenario and the
// exact text and confidence.
function sign(secret, sessionId, scenarioId, rec) {
  const payload = JSON.stringify([
    "lp5-recommendation",
    String(sessionId),
    Number(scenarioId),
    rec.recommendation,
    rec.reasoning,
    rec.confidence,
  ]);
  return crypto.createHmac("sha256", secret).update(payload).digest("hex");
}

// The session id inside the sid cookie. The cookie holds
// "s:<id>.<cookie signature>", URL-encoded.
function sessionIdFrom(cookies) {
  const cookie = cookies.find((c) => c.name === "sid");
  if (!cookie) throw new Error("no sid cookie");
  const value = decodeURIComponent(cookie.value);
  if (!value.startsWith("s:")) throw new Error("sid cookie is not signed: " + value);
  const dot = value.lastIndexOf(".");
  if (dot < 0) throw new Error("sid cookie has no signature: " + value);
  return value.slice(2, dot);
}

// The cookies of a request context (APIRequestContext) or a browser context.
async function cookiesOf(ctx) {
  if (typeof ctx.cookies === "function") return ctx.cookies();
  return (await ctx.storageState()).cookies;
}

// The review body with its recommendation signed for that request or browser
// context's session and the body's scenario id.
async function signedReview(ctx, body, secret = SHARED_SECRET) {
  if (!body || !body.recommendation) return body;
  const sessionId = sessionIdFrom(await cookiesOf(ctx));
  const signature = sign(secret, sessionId, body.id, body.recommendation);
  return Object.assign({}, body, { recommendation: Object.assign({}, body.recommendation, { signature }) });
}

// The recommendation, signed for the page's session and scenario id.
async function signedFor(page, id, rec, secret = SHARED_SECRET) {
  const sessionId = sessionIdFrom(await page.context().cookies());
  return Object.assign({}, rec, { signature: sign(secret, sessionId, id, rec) });
}

// Answers a mocked POST /api/recommendation with rec, signed for the page's
// session and the request's scenario id.
async function signedAnswer(page, route, rec, secret = SHARED_SECRET) {
  const request = route.request();
  const id = Number((request.postDataJSON() || {}).id);
  const body = await signedFor(page, id, rec, secret);
  return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
}

module.exports = { SHARED_SECRET, sign, sessionIdFrom, signedReview, signedFor, signedAnswer };
