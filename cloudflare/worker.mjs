// LP6 change H (docs/build/LP6.md, docs/decisions.md D-015): the demo as one
// Cloudflare Worker. The Express app in src/server.js runs inside it through
// Cloudflare's Node HTTP adapter; static files are served by Workers Static
// Assets; every rate-limit count lives in the Limits Durable Object.
//
// The imports run in this order: setup.mjs sets the globals the app reads
// while it loads, so it comes first.
import "./setup.mjs";
import { httpServerHandler } from "cloudflare:node";
import { forApp } from "./client-ip.js";
import "../src/server.js";

export { Limits } from "./limits.mjs";

// src/server.js listens on 3000 when PORT is unset.
const app = httpServerHandler({ port: 3000 });

// Change E: D-005 on Cloudflare. process.exit() does nothing on this runtime,
// so the app's own refusal cannot stop it. Without a real SESSION_SECRET the
// Worker answers every request 503 and runs no reset, so no session cookie is
// ever signed with the public development secret.
const DEV_SESSION_SECRET = "dev-secret-change-me";
const NOT_CONFIGURED_BODY = '{"error":"The demo is not configured."}';
const REFUSAL_LOG = "Refusing to serve: SESSION_SECRET is unset or still the development default.";
let refusalLogged = false;

function refuses(env) {
  const secret = env.SESSION_SECRET;
  if (secret && secret !== DEV_SESSION_SECRET) return false;
  if (!refusalLogged) {
    refusalLogged = true;
    console.error(REFUSAL_LOG);
  }
  return true;
}

function notConfigured() {
  return new Response(NOT_CONFIGURED_BODY, {
    status: 503,
    headers: { "content-type": "application/json" },
  });
}

// Each request, and each scheduled run, reaches Postgres through Hyperdrive.
// The connection string may only be read while handling one.
function useHyperdrive(env) {
  if (env.HYPERDRIVE) process.env.DATABASE_URL = env.HYPERDRIVE.connectionString;
}

// Change F: the burst guard. A flood from one address is answered here, before
// it reaches the Durable Object, so it costs Worker requests only. Counted in
// this copy's memory, per CF-Connecting-IP, in 10-second windows. This is not a
// spend limit: the app's limiters, counted in the Durable Object, are.
const BURST_WINDOW_MS = 10 * 1000;
const BURST_MAX_ADDRESSES = 10000;
const BURST_BODY = '{"error":"Too many requests from this network. Try again in a moment."}';
const burst = new Map();

function overBurst(request, env) {
  const limit = Number(env.RATE_LIMIT_BURST_PER_10_SECONDS || 60);
  const address = request.headers.get("CF-Connecting-IP") || "unknown";
  const now = Date.now();
  if (burst.size > BURST_MAX_ADDRESSES) burst.clear();
  let entry = burst.get(address);
  if (!entry || entry.resetAt <= now) {
    entry = { count: 0, resetAt: now + BURST_WINDOW_MS };
    burst.set(address, entry);
  }
  entry.count += 1;
  return entry.count > limit;
}

// Change G: Static Assets would serve the page without running the app, so
// wrangler.jsonc sends "/" to the Worker first. The page comes from the
// assets; the session cookie comes from the app, as it does on Node.
async function pageWithSession(request, env, ctx) {
  const [page, fromApp] = await Promise.all([
    env.ASSETS.fetch(request),
    app.fetch(forApp(request), env, ctx),
  ]);
  if (fromApp.body) await fromApp.body.cancel();
  const headers = new Headers(page.headers);
  for (const cookie of fromApp.headers.getSetCookie()) headers.append("Set-Cookie", cookie);
  return new Response(page.body, { status: page.status, statusText: page.statusText, headers });
}

export default {
  async fetch(request, env, ctx) {
    if (refuses(env)) return notConfigured();
    useHyperdrive(env);

    const { pathname } = new URL(request.url);
    if ((pathname.startsWith("/api/") || pathname === "/mcp") && overBurst(request, env)) {
      return new Response(BURST_BODY, {
        status: 429,
        headers: { "content-type": "application/json" },
      });
    }

    if (pathname === "/" && (request.method === "GET" || request.method === "HEAD")) {
      return pageWithSession(request, env, ctx);
    }

    return app.fetch(forApp(request), env, ctx);
  },

  // The hourly reset, as Upsun's cron ran it before LP6. A failure throws, so it shows in
  // the Worker's logs.
  async scheduled(controller, env, ctx) {
    if (refuses(env)) throw new Error(REFUSAL_LOG);
    useHyperdrive(env);
    const res = await app.fetch(
      new Request("http://app/api/admin/reset", {
        method: "POST",
        headers: { "X-Admin-Token": env.ADMIN_RESET_TOKEN || "" },
      }),
      env,
      ctx
    );
    if (res.status < 200 || res.status > 299) {
      throw new Error("Hourly reset failed with status " + res.status);
    }
  },
};
