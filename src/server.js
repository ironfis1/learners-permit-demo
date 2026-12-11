require("dotenv").config();

const express = require("express");
const cookieParser = require("cookie-parser");
const path = require("path");

const { issueSessionOnGet } = require("./middleware/session");
const recommendationRoute = require("./routes/recommendation");
const persistenceRoute = require("./routes/persistence");
const mcpRoute = require("./mcp/server");
const { initDb } = require("./db/init");

const app = express();
const PORT = process.env.PORT || 3000;
const DEV_SESSION_SECRET = "dev-secret-change-me";
const SESSION_SECRET = process.env.SESSION_SECRET || DEV_SESSION_SECRET;

// LP1 Change E (docs/decisions.md D-005): in production, refuse to start
// with SESSION_SECRET unset, empty or the development default, which would let
// anyone sign their own session cookie. Outside production, behavior is
// unchanged.
if (
  process.env.NODE_ENV === "production" &&
  (!process.env.SESSION_SECRET || process.env.SESSION_SECRET === DEV_SESSION_SECRET)
) {
  console.error("Refusing to start: SESSION_SECRET is unset or still the development default in production.");
  process.exit(1);
}

// Day 5 burst/spend sanity check surfaced this: a proxy sits in front of
// the app (then Upsun's router, now the Cloudflare Worker), so without telling
// Express that, req.ip is always the proxy's own address - every visitor, not just concurrent ones,
// collapses into a single bucket for perIpLimiter (see
// src/middleware/rateLimit.js), which is keyed on req.ip via
// express-rate-limit's default keyGenerator. Confirmed directly: two
// separate sessions with two different (spoofed) client IPs drained the
// *same* RateLimit-Remaining counter instead of getting their own. In
// production that means the per-IP limit silently behaves as one shared cap
// across all concurrent traffic, not a per-visitor one - exactly the kind of
// thing that trips during a real recruiter-traffic burst.
//
// `1` = trust exactly one hop: the Worker (cloudflare/worker.mjs), which sets
// X-Forwarded-For to the visitor's CF-Connecting-IP and nothing else
// (cloudflare/client-ip.js), so express derives req.ip from that entry and no
// further back than that. Deliberately not `true` (trust every hop) - express-rate-limit's own
// validation flags that as ERR_ERL_PERMISSIVE_TRUST_PROXY, since it lets a
// client trivially spoof its own X-Forwarded-For to dodge the limiter
// entirely. If the path in front of the app is ever more than one hop deep,
// this number needs to grow to match - it's a hop *count*, not a boolean.
app.set("trust proxy", Number(process.env.TRUST_PROXY_HOPS || 1));

app.use(cookieParser(SESSION_SECRET));
app.use(issueSessionOnGet); // silently issues a session cookie on GET requests only

app.use("/api", recommendationRoute);
app.use("/api", persistenceRoute);
app.use("/", mcpRoute); // registers POST/GET/DELETE /mcp

app.use(express.static(path.join(__dirname, "..", "public")));

// LP1 Change C: every body-parser failure gets fixed JSON. Without this,
// Express answers them with an HTML page that includes a stack trace whenever
// NODE_ENV is not production. A body-parser error carries a type, except a
// corrupt compressed body, which carries a zlib code. Anything else (such as a
// static-file 416) goes on to Express as before.
app.use((err, req, res, next) => {
  const isBodyFailure = err && (typeof err.type === "string" || /^Z_/.test(err.code || ""));
  if (!isBodyFailure) return next(err);
  if (err.status === 413) return res.status(413).json({ error: "Request body too large." });
  if (err.status === 415) return res.status(415).json({ error: "Unsupported request body." });
  return res.status(400).json({ error: "Malformed request body." });
});

async function start() {
  // LP6 change B: on Cloudflare no network call may run while the code loads,
  // so the Worker (cloudflare/setup.mjs sets LP_WORKER) leaves the table to the
  // first query.
  if (!globalThis.LP_WORKER) {
    try {
      await initDb();
    } catch (err) {
      console.error(
        "Database init failed - /api/state, /api/review, and /api/admin/reset will return 502 until this is fixed:",
        err.message
      );
    }
  }

  app.listen(PORT, () => {
    console.log(`Learner's Permit demo listening on port ${PORT}`);
    if (!process.env.ANTHROPIC_API_KEY) {
      console.warn(
        "ANTHROPIC_API_KEY is not set - /api/recommendation will return 502 until it is."
      );
    }
    if (!process.env.DATABASE_URL) {
      console.warn(
        "No DATABASE_URL set - persistence endpoints will return 502 until it is."
      );
    }
  });
}

start();
