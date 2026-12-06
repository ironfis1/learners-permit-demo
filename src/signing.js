// LP5 change F (docs/decisions.md D-014): signed recommendations.
//
// The recommendation route signs each answer it issues, and the review route
// stores a recommendation only with a matching signature. The signature is an
// HMAC-SHA256 keyed by SESSION_SECRET over the session, the scenario, and the
// exact text and confidence, so a review can only store text this server
// issued for that session and scenario, unchanged. The signature is checked,
// never stored.
//
// The key falls back to the development default, as src/server.js does.
// Production refuses to start with that value (D-005).
const crypto = require("crypto");

const DEV_SESSION_SECRET = "dev-secret-change-me";

function signingKey() {
  return process.env.SESSION_SECRET || DEV_SESSION_SECRET;
}

// The hex HMAC-SHA256 of one recommendation, for one session and scenario.
function signRecommendation(sessionId, scenarioId, rec) {
  const payload = JSON.stringify([
    "lp5-recommendation",
    String(sessionId),
    Number(scenarioId),
    rec.recommendation,
    rec.reasoning,
    rec.confidence,
  ]);
  return crypto.createHmac("sha256", signingKey()).update(payload).digest("hex");
}

// True only if rec.signature is the signature this server would issue for
// this session, scenario and recommendation. Constant-time comparison.
function isSignedRecommendation(sessionId, scenarioId, rec) {
  if (!rec || typeof rec.signature !== "string") return false;
  const expected = Buffer.from(signRecommendation(sessionId, scenarioId, rec));
  const supplied = Buffer.from(rec.signature);
  return supplied.length === expected.length && crypto.timingSafeEqual(supplied, expected);
}

module.exports = { signRecommendation, isSignedRecommendation };
