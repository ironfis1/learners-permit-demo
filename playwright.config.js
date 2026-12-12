// See TestPlan v3 Section 2/10: every spec requires a real running instance
// of the app backed by a real Postgres database - there's no static-file
// fallback anymore (the page fetches GET /api/state before its first
// render). By default this config starts the app itself via `npm start`
// against a local/CI database, so `DATABASE_URL` must already be set in the
// environment before `npx playwright test` runs.
//
// Day 5 (U3/U4): set LIVE_BASE_URL to point the whole suite at an already-
// deployed instance (e.g. https://learners-permit-demo.reasinger-ops.workers.dev) instead of spinning up a local
// server - this is what "regression pass against the live deployment, not
// just localhost" requires, per the QA-lead review in Day5 spec. Note this
// runs the real reset/review flow against whatever database that URL is
// backed by - reseed afterward if you point this at anything demo-facing.
const fs = require("fs");
const os = require("os");
const path = require("path");
const { defineConfig, devices } = require("@playwright/test");
const { RUNTIME, wranglerDev } = require("./tests/support/runtime");

const LIVE_BASE_URL = process.env.LIVE_BASE_URL;
const PORT = process.env.PORT || 3100;
const BASE_URL = LIVE_BASE_URL || `http://127.0.0.1:${PORT}`;

// The shared server's settings, the same on both runtimes.
const TEST_ENV = {
  PORT: String(PORT),
  // No Anthropic key on purpose - none of the gated specs
  // (logic/ui/api-mocked) ever call the real Anthropic route; C4/I1-I3
  // mock POST /api/recommendation directly instead. Set to empty
  // rather than left out: the server loads .env through dotenv,
  // which never overrides a variable already present, so the empty
  // value keeps a developer's local .env key out of test runs
  // (LP1 section 2: no test ever reaches api.anthropic.com).
  ANTHROPIC_API_KEY: "",
  // LP1 Gate 1 (tests/api-security.spec.js): a known admin token and
  // low rate limits, so the tests can prove the controls trip.
  ADMIN_RESET_TOKEN: "test-admin-token",
  RATE_LIMIT_PER_SESSION_PER_HOUR: "3",
  RATE_LIMIT_PER_IP_PER_HOUR: "6",
  // LP5 change K: a known secret, so the tests can sign recommendations
  // the way the server does (tests/support/signing.js).
  SESSION_SECRET: "test-session-secret",
};

// LP6 change J: under LP_RUNTIME=workerd the shared server is the Worker under
// `wrangler dev`, with a fresh Durable Object folder. The browser tests all
// come from one address, faster than any visitor, so this server raises the
// Worker's burst limit; LP6-R9 tests the shipped 60. It is ready once
// /api/state answers, so the table exists before any test counts rows.
function workerdServer() {
  const run = wranglerDev(
    PORT,
    Object.assign({}, TEST_ENV, {
      DATABASE_URL: process.env.DATABASE_URL,
      RATE_LIMIT_BURST_PER_10_SECONDS: "100000",
    }),
    fs.mkdtempSync(path.join(os.tmpdir(), "lp6-suite-"))
  );
  const quote = (s) => "'" + String(s).replace(/'/g, "'\\''") + "'";
  return {
    command: [run.command].concat(run.args.map(quote)).join(" "),
    url: BASE_URL + "/api/state",
    reuseExistingServer: false,
    timeout: 60000,
    env: run.env,
  };
}

module.exports = defineConfig({
  testDir: "./tests",
  // LP2 change C: the tests in one file run in order, one at a time. Two files
  // of browser tests may run at once: each test has its own browser context and
  // session, and rows are scoped by session.
  fullyParallel: false,
  workers: 2,
  // LP2 change C: no retry locally or in CI, so a flaky test shows up as red.
  // Runs against an already-deployed instance (LIVE_BASE_URL) hit real
  // network/render timing variance - give them a one-retry cushion instead of
  // chasing it with timeouts.
  retries: process.env.LIVE_BASE_URL ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: BASE_URL,
    trace: "retain-on-failure",
  },
  // LP2 change C (docs/decisions.md D-007): the api tests count every row in
  // decisions_log and one truncates it, so they run alone and first. Every spec
  // file must be in exactly one project (LP2-R2 in tests/suite.spec.js).
  projects: [
    {
      name: "api",
      testMatch: /[\\/](api-security|api-hardening|cloudflare|mcp-security|suite|workflow-pins)\.spec\.js$/,
      workers: 1,
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "browser",
      testMatch: /[\\/](api-mocked|categories|logic|ui|verified-execution)\.spec\.js$/,
      dependencies: ["api"],
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: LIVE_BASE_URL
    ? undefined // pointing at an already-deployed instance - nothing to boot locally
    : RUNTIME === "workerd"
      ? workerdServer()
      : {
          command: "npm start",
          url: BASE_URL,
          reuseExistingServer: !process.env.CI,
          timeout: 30000,
          env: TEST_ENV,
        },
});
