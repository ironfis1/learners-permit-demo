const rateLimit = require("express-rate-limit");
const { storeFor } = require("./limitStore");

const HOUR_MS = 1000 * 60 * 60;

// Per-session limiter: keyed on the signed session cookie set in session.js.
// This is the primary control, since it follows a real visitor around
// regardless of IP (shared office networks, mobile carriers, etc.) without
// being easy to churn the way an IP can be.
const perSessionLimiter = rateLimit({
  windowMs: HOUR_MS,
  store: storeFor("perSessionLimiter"),
  max: Number(process.env.RATE_LIMIT_PER_SESSION_PER_HOUR || 15),
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.sessionId || "no-session",
  message: { error: "Rate limit reached for this session. Try again later." },
});

// Per-IP limiter: a second layer in case sessions get churned (cookies
// cleared, private browsing, etc.). Looser than the per-session limit since
// it's meant to catch abuse patterns, not normal multi-tab browsing.
const perIpLimiter = rateLimit({
  windowMs: HOUR_MS,
  store: storeFor("perIpLimiter"),
  max: Number(process.env.RATE_LIMIT_PER_IP_PER_HOUR || 30),
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Rate limit reached for this network. Try again later." },
});

// LP1 Change B: POST /api/review gets its own per-IP limiter, a separate
// instance with its own counter, so reviews never consume the
// recommendation route's limit (or the reverse).
const perIpReviewLimiter = rateLimit({
  windowMs: HOUR_MS,
  store: storeFor("perIpReviewLimiter"),
  max: Number(process.env.RATE_LIMIT_REVIEW_PER_IP_PER_HOUR || 300),
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Review limit reached for this network. Try again later." },
});

// LP5 change A: an app-wide ceiling on calls to Claude. One key for every
// request, so the count is shared by every address and session. Mounted after
// perIpLimiter, so a call another limiter refused never uses it up.
const recommendationCeiling = rateLimit({
  windowMs: HOUR_MS,
  store: storeFor("recommendationCeiling"),
  max: Number(process.env.RATE_LIMIT_RECOMMENDATIONS_PER_HOUR || 150),
  standardHeaders: false,
  legacyHeaders: false,
  keyGenerator: () => "all",
  message: { error: "The demo has reached its hourly limit for recommendations. Try again later." },
});

// LP5 change B: POST /mcp gets its own per-IP limiter, a separate instance
// with its own counter, so MCP calls never use up the recommendation limit
// (or the reverse).
const perIpMcpLimiter = rateLimit({
  windowMs: HOUR_MS,
  store: storeFor("perIpMcpLimiter"),
  max: Number(process.env.RATE_LIMIT_MCP_PER_IP_PER_HOUR || 60),
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "MCP limit reached for this network. Try again later." },
});

module.exports = { perSessionLimiter, perIpLimiter, perIpReviewLimiter, recommendationCeiling, perIpMcpLimiter };
