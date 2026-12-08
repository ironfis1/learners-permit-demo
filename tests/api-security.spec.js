// Milestone LP1, Gate 1 (docs/specs/LP1.md section 4): pins the server-side
// controls that exist today. These tests talk to the API directly through
// Playwright's request fixture, not the page. Each test gets its own session
// (a fresh request context that loads "/") and its own rate-limit bucket (a
// unique X-Forwarded-For address from 198.51.100.0/24; with trust proxy set
// to 1, the last entry is the address the per-IP limiter keys on).
//
// No test here reaches api.anthropic.com: the webServer runs with
// ANTHROPIC_API_KEY empty (see playwright.config.js), so a recommendation
// request that gets past both limiters stops at 502 "not configured" before
// any network call. Every 502 below is also checked for that message.
//
// "Writes nothing" is checked against the database itself (DATABASE_URL must
// be set in the test runner's environment, as the config already requires).
const { test, expect } = require("@playwright/test");
const { Pool } = require("pg");
const { requireAdmin } = require("../src/middleware/session");
const { signedReview } = require("./support/signing");

// These tests depend on the test-env webServer values (admin token, low rate
// limits, no Anthropic key). Against a deployed instance they would spend on
// the real API and wipe real data, so they never run under LIVE_BASE_URL.
test.skip(!!process.env.LIVE_BASE_URL, "LP1 API security tests run only against the local test server.");

const ADMIN_TOKEN = "test-admin-token";
const NOT_CONFIGURED = /not configured with an Anthropic API key/;

let pool;
test.beforeAll(() => {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL must be set to run the LP1 API security tests.");
  pool = new Pool({ connectionString: process.env.DATABASE_URL });
});
test.afterAll(async () => {
  if (pool) await pool.end();
});

async function rowCount() {
  const r = await pool.query("SELECT count(*)::int AS n FROM decisions_log");
  return r.rows[0].n;
}

// One fixed host number per test (unique by construction), shifted by 100 on
// a retry so a retried test never lands in a bucket its first attempt used.
function ipFor(host) {
  const n = host + 100 * test.info().retry;
  if (n < 1 || n > 254) throw new Error("host number out of range: " + n);
  return "198.51.100." + n;
}

async function client(playwright, baseURL, ip, { session = true } = {}) {
  const ctx = await playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: { "X-Forwarded-For": ip, "CF-Connecting-IP": ip },
  });
  if (session) {
    const res = await ctx.get("/");
    expect(res.ok()).toBeTruthy();
    const cookies = (await ctx.storageState()).cookies;
    expect(cookies.some((c) => c.name === "sid")).toBeTruthy();
  }
  return ctx;
}

function validReview(overrides = {}) {
  return Object.assign(
    {
      id: 1,
      outcome: "correct",
      recommendation: { recommendation: "Dispatch tonight.", reasoning: "Because it is urgent.", confidence: 80 },
      stageAtTime: "learner",
    },
    overrides
  );
}

async function stateOf(ctx) {
  const res = await ctx.get("/api/state");
  expect(res.status()).toBe(200);
  return (await res.json()).reviewed;
}

test.describe("LP1-R1: no session cookie", () => {
  const cases = [
    { path: "/api/recommendation", data: { id: 1 }, host: 1 },
    { path: "/api/review", data: validReview(), host: 2 },
    { path: "/api/reset", data: {}, host: 3 },
  ];
  for (const { path, data, host } of cases) {
    test("LP1-R1: POST " + path + " with no session cookie gets 429 and writes nothing", async ({ playwright, baseURL }) => {
      // A row from a real session, so a reset that ignored the gate would visibly delete something.
      const seeded = await client(playwright, baseURL, ipFor(host + 10));
      expect((await seeded.post("/api/review", { data: await signedReview(seeded, validReview()) })).status()).toBe(201);
      const before = await rowCount();

      const anon = await client(playwright, baseURL, ipFor(host), { session: false });
      const res = await anon.post(path, { data });
      expect(res.status()).toBe(429);
      expect((await res.json()).error).toMatch(/No active session/);
      expect(await rowCount()).toBe(before);
      expect(await stateOf(seeded)).toHaveLength(1);
      await anon.dispose();
      await seeded.dispose();
    });
  }
});

test.describe("LP1-R2: admin reset token", () => {
  test("LP1-R2: no token, a wrong token and a same-length wrong token get 403 and leave every row; the right token gets 200 and empties the table", async ({ playwright, baseURL }) => {
    const visitor = await client(playwright, baseURL, ipFor(20));
    expect((await visitor.post("/api/review", { data: await signedReview(visitor, validReview()) })).status()).toBe(201);
    expect((await visitor.post("/api/review", { data: await signedReview(visitor, validReview({ id: 2 })) })).status()).toBe(201);
    const before = await rowCount();
    expect(before).toBeGreaterThanOrEqual(2);

    const admin = await client(playwright, baseURL, ipFor(21));
    const sameLengthWrong = "x".repeat(ADMIN_TOKEN.length);
    expect(sameLengthWrong).toHaveLength(ADMIN_TOKEN.length);
    for (const headers of [{}, { "X-Admin-Token": "wrong" }, { "X-Admin-Token": sameLengthWrong }]) {
      const res = await admin.post("/api/admin/reset", { headers });
      expect(res.status()).toBe(403);
      expect(await rowCount()).toBe(before);
    }

    const ok = await admin.post("/api/admin/reset", { headers: { "X-Admin-Token": ADMIN_TOKEN } });
    expect(ok.status()).toBe(200);
    expect(await rowCount()).toBe(0);
    await admin.dispose();
    await visitor.dispose();
  });

  test("LP1-R2: requireAdmin with ADMIN_RESET_TOKEN unset answers 503 and never calls next", async () => {
    const saved = process.env.ADMIN_RESET_TOKEN;
    delete process.env.ADMIN_RESET_TOKEN;
    try {
      for (const supplied of [undefined, "", ADMIN_TOKEN]) {
        let statusCode = null;
        let body = null;
        let nextCalled = false;
        const req = { get: (name) => (name.toLowerCase() === "x-admin-token" ? supplied : undefined) };
        const res = {
          status(code) { statusCode = code; return this; },
          json(b) { body = b; return this; },
        };
        requireAdmin(req, res, () => { nextCalled = true; });
        expect(statusCode).toBe(503);
        expect(body && body.error).toMatch(/not configured/);
        expect(nextCalled).toBe(false);
      }
    } finally {
      if (saved !== undefined) process.env.ADMIN_RESET_TOKEN = saved;
    }
  });
});

test("LP1-R3: one session's fourth POST /api/recommendation within the hour gets 429; the first three answer 502", async ({ playwright, baseURL }) => {
  const visitor = await client(playwright, baseURL, ipFor(30));
  for (let i = 1; i <= 3; i++) {
    const res = await visitor.post("/api/recommendation", { data: { id: 1 } });
    expect(res.status(), "request " + i).toBe(502);
    expect((await res.json()).error).toMatch(NOT_CONFIGURED);
  }
  const fourth = await visitor.post("/api/recommendation", { data: { id: 1 } });
  expect(fourth.status()).toBe(429);
  expect((await fourth.json()).error).toMatch(/this session/);
  await visitor.dispose();
});

test("LP1-R4: one address's seventh POST /api/recommendation within the hour gets 429 across seven fresh sessions; another address is not affected", async ({ playwright, baseURL }) => {
  const ip = ipFor(31);
  for (let i = 1; i <= 7; i++) {
    const visitor = await client(playwright, baseURL, ip);
    const res = await visitor.post("/api/recommendation", { data: { id: 1 } });
    if (i <= 6) {
      expect(res.status(), "session " + i).toBe(502);
      expect((await res.json()).error).toMatch(NOT_CONFIGURED);
    } else {
      expect(res.status(), "session " + i).toBe(429);
      expect((await res.json()).error).toMatch(/this network/);
    }
    await visitor.dispose();
  }
  const other = await client(playwright, baseURL, ipFor(32));
  const res = await other.post("/api/recommendation", { data: { id: 1 } });
  expect(res.status()).toBe(502);
  expect((await res.json()).error).toMatch(NOT_CONFIGURED);
  await other.dispose();
});

test("LP1-R5: GET /api/state returns only the caller's rows, and one session's POST /api/reset leaves another session's rows", async ({ playwright, baseURL }) => {
  const a = await client(playwright, baseURL, ipFor(33));
  const b = await client(playwright, baseURL, ipFor(34));
  expect((await a.post("/api/review", { data: await signedReview(a, validReview({ id: 1 })) })).status()).toBe(201);
  expect((await b.post("/api/review", { data: await signedReview(b, validReview({ id: 2 })) })).status()).toBe(201);

  const aRows = await stateOf(a);
  const bRows = await stateOf(b);
  expect(aRows.map((r) => r.scenarioId)).toEqual([1]);
  expect(bRows.map((r) => r.scenarioId)).toEqual([2]);

  expect((await a.post("/api/reset")).status()).toBe(200);
  expect(await stateOf(a)).toHaveLength(0);
  expect((await stateOf(b)).map((r) => r.scenarioId)).toEqual([2]);
  await a.dispose();
  await b.dispose();
});

test.describe("LP1-R6: POST /api/review input validation", () => {
  const rec = validReview().recommendation;
  const cases = [
    ["an unknown scenario id", validReview({ id: 9999 })],
    ["a missing scenario id", validReview({ id: undefined })],
    ["an outcome other than correct or incorrect", validReview({ outcome: "maybe" })],
    ["a missing outcome", validReview({ outcome: undefined })],
    ["a missing recommendation", validReview({ recommendation: undefined })],
    ["a recommendation with a non-string recommendation", validReview({ recommendation: { ...rec, recommendation: 42 } })],
    ["a recommendation with a missing reasoning", validReview({ recommendation: { recommendation: rec.recommendation, confidence: 80 } })],
    ["a recommendation with a string confidence", validReview({ recommendation: { ...rec, confidence: "80" } })],
    ["an invalid stageAtTime", validReview({ stageAtTime: "expert" })],
    ["a missing stageAtTime", validReview({ stageAtTime: undefined })],
    ["autoJudgment at learner", validReview({ stageAtTime: "learner", autoJudgment: true })],
    ["autoVerification at learner", validReview({ stageAtTime: "learner", autoVerification: true })],
    ["autoVerification at supervised", validReview({ stageAtTime: "supervised", autoVerification: true })],
    ["a verifiedExecution other than confirmed or failed", validReview({ verifiedExecution: "maybe" })],
  ];
  cases.forEach(([label, body], i) => {
    test("LP1-R6: " + label + " gets 400 and writes nothing", async ({ playwright, baseURL }) => {
      const visitor = await client(playwright, baseURL, ipFor(40 + i));
      const before = await rowCount();
      const res = await visitor.post("/api/review", { data: await signedReview(visitor, body) });
      expect(res.status()).toBe(400);
      expect(await rowCount()).toBe(before);
      expect(await stateOf(visitor)).toHaveLength(0);
      await visitor.dispose();
    });
  });

  test("LP1-R6: the unmodified base body gets 201, so each 400 above comes from its one change", async ({ playwright, baseURL }) => {
    const visitor = await client(playwright, baseURL, ipFor(70));
    for (const extra of [{}, { stageAtTime: "supervised", autoJudgment: true }, { stageAtTime: "licensed", autoVerification: true, verifiedExecution: "failed", outcome: "incorrect" }]) {
      const res = await visitor.post("/api/review", { data: await signedReview(visitor, validReview(extra)) });
      expect(res.status()).toBe(201);
    }
    expect(await stateOf(visitor)).toHaveLength(3);
    await visitor.dispose();
  });
});
