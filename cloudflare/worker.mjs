// LP6 change C (docs/build/LP6.md, docs/decisions.md D-015): every request
// reaches one container running the current image, through one Durable Object
// named "main", so the app's in-memory rate limits stay one set of counters.
// Uses the Durable Object Container API (this.ctx.container); the older
// @cloudflare/containers package is deprecated and is not used.
import { DurableObject } from "cloudflare:workers";
import { forApp } from "./client-ip.js";

const APP_PORT = 8080;

// Longer than the limiters' one-hour window, so a sleep, which wipes the
// in-memory counters, never loses a count that still applies.
const INACTIVITY_MS = 65 * 60 * 1000;

// The settings the app reads, and nothing else. LP_ANTHROPIC_BASE_URL, the
// test-only stub override, is never passed.
const PASSED_TO_APP = [
  "ANTHROPIC_API_KEY",
  "SESSION_SECRET",
  "ADMIN_RESET_TOKEN",
  "DATABASE_URL",
  "RATE_LIMIT_PER_SESSION_PER_HOUR",
  "RATE_LIMIT_PER_IP_PER_HOUR",
  "RATE_LIMIT_RECOMMENDATIONS_PER_HOUR",
  "RATE_LIMIT_MCP_PER_IP_PER_HOUR",
];

// HEAD on a static file issues no session.
const READY_PATH = "/learners-permit-demo-og.png";
const READY_POLL_MS = 200;
const READY_POLL_MAX = 100;

const STARTING_BODY = '{"error":"The demo is starting. Try again in a moment."}';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class App extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    // One wait for the app to answer, shared by concurrent requests.
    this.ready = null;
  }

  async fetch(request) {
    const container = this.ctx.container;
    const image = container.images.base;

    // 1. A Durable Object-managed container does not take part in Cloudflare's
    // rollouts, so without this a deploy never replaces the running app.
    if (container.running) {
      const info = await container.inspect();
      if (info.image !== image) {
        await container.destroy();
        this.ready = null;
      }
    }

    // 2. Start the container with the app's settings and nothing else.
    if (!container.running) {
      const env = {};
      for (const name of PASSED_TO_APP) {
        if (this.env[name] !== undefined && this.env[name] !== null) env[name] = String(this.env[name]);
      }
      this.ready = null;
      container.start({ image, instance: "lite", enableInternet: true, env });
    }

    // 3.
    container.setInactivityTimeout(INACTIVITY_MS);

    try {
      // 4. Wait until the app answers.
      if (!this.ready) this.ready = this.waitForApp();
      if (!(await this.ready)) throw new Error("The app did not answer in time.");

      // 5. Forward the request and return the answer unchanged.
      return await container.getTcpPort(APP_PORT).fetch(request);
    } catch {
      // 6. The next request starts a fresh wait.
      this.ready = null;
      return new Response(STARTING_BODY, {
        status: 503,
        headers: { "content-type": "application/json" },
      });
    }
  }

  async waitForApp() {
    const port = this.ctx.container.getTcpPort(APP_PORT);
    for (let i = 0; i < READY_POLL_MAX; i++) {
      try {
        const res = await port.fetch("http://app" + READY_PATH, { method: "HEAD" });
        if (res.status >= 200 && res.status < 300) return true;
      } catch {
        // Not listening yet.
      }
      await sleep(READY_POLL_MS);
    }
    return false;
  }
}

export default {
  fetch(request, env) {
    return env.APP.getByName("main").fetch(forApp(request));
  },

  // The hourly reset, as Upsun's cron ran it. A failure throws, so it shows in
  // the Worker's logs.
  async scheduled(controller, env) {
    const res = await env.APP.getByName("main").fetch(
      new Request("http://app/api/admin/reset", {
        method: "POST",
        headers: { "X-Admin-Token": env.ADMIN_RESET_TOKEN },
      })
    );
    if (res.status < 200 || res.status > 299) {
      throw new Error("Hourly reset failed: HTTP " + res.status);
    }
  },
};
