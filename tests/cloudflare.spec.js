// Milestone LP6 revision 2 (docs/build/LP6.md section 3.2): the demo as a
// Cloudflare Worker. LP6-R1 to LP6-R4 and LP6-R8 run on both runtimes; the
// rest start or call the Worker and run under LP_RUNTIME=workerd only
// (tests/support/runtime.js, CI job workerd).
//
// No test reaches anything outside 127.0.0.1. Required values are asserted as
// literals (standard rule 12).
const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { Client } = require("pg");
const { RUNTIME } = require("./support/runtime");
const { startStub, startApp } = require("./support/lp1-servers");
const { signedReview } = require("./support/signing");

const ROOT = path.join(__dirname, "..");

function read(name) {
  return fs.readFileSync(path.join(ROOT, name), "utf8");
}

// wrangler.jsonc with its whole-line comments stripped, parsed as JSON.
function wranglerConfig() {
  const json = read("wrangler.jsonc")
    .split(/\r?\n/)
    .filter((line) => !/^\s*\/\//.test(line))
    .join("\n");
  return JSON.parse(json);
}

function workerdOnly() {
  test.skip(RUNTIME !== "workerd", "Starts or calls the Cloudflare Worker; runs under LP_RUNTIME=workerd.");
}

const NOT_CONFIGURED = '{"error":"The demo is not configured."}';
const REFUSAL_LOG = "Refusing to serve: SESSION_SECRET is unset or still the development default.";
const BURST_BODY = '{"error":"Too many requests from this network. Try again in a moment."}';
const PER_IP_MESSAGE = "Rate limit reached for this network. Try again later.";
const EMPTY_STATE = '{"reviewed":[],"revokedCategories":[]}';

// GET / from address, and the sid cookie it issued, as "sid=...".
async function sessionCookie(url, address) {
  const res = await fetch(url + "/", { headers: { "CF-Connecting-IP": address } });
  await res.text();
  expect(res.status).toBe(200);
  const sid = res.headers.getSetCookie().find((cookie) => cookie.startsWith("sid="));
  expect(sid, "GET / issued no sid cookie").toBeTruthy();
  return sid.split(";")[0];
}

// One recommendation for scenario 1 from address, on a fresh session.
async function recommend(url, address, extraHeaders = {}) {
  const cookie = await sessionCookie(url, address);
  const res = await fetch(url + "/api/recommendation", {
    method: "POST",
    headers: Object.assign(
      { cookie, "content-type": "application/json", "CF-Connecting-IP": address },
      extraHeaders
    ),
    body: '{"id":1}',
  });
  return { status: res.status, body: await res.text() };
}

test("LP6-R1: forApp sets X-Forwarded-For to CF-Connecting-IP only, and changes nothing else", async () => {
  const { forApp } = require("../cloudflare/client-ip.js");

  const request = new Request("https://demo.example/api/recommendation?x=1", {
    method: "POST",
    headers: {
      "X-Forwarded-For": "203.0.113.9, 10.0.0.1",
      "CF-Connecting-IP": "198.51.100.7",
      cookie: "sid=abc",
      "content-type": "application/json",
    },
    body: '{"id":3}',
  });
  const result = forApp(request);
  expect(result.headers.get("X-Forwarded-For")).toBe("198.51.100.7");
  expect(result.method).toBe("POST");
  expect(result.url).toBe("https://demo.example/api/recommendation?x=1");
  expect(result.headers.get("cookie")).toBe("sid=abc");
  expect(result.headers.get("content-type")).toBe("application/json");
  expect(await result.text()).toBe('{"id":3}');

  const noEdge = forApp(
    new Request("https://demo.example/", { headers: { "X-Forwarded-For": "203.0.113.9" } })
  );
  expect(noEdge.headers.has("X-Forwarded-For")).toBe(false);
  expect(noEdge.headers.get("X-Forwarded-For")).toBe(null);
});

test("LP6-R2: wrangler.jsonc is exactly the Worker of change I", () => {
  const config = wranglerConfig();
  expect(Object.keys(config).sort()).toEqual([
    "assets",
    "compatibility_date",
    "compatibility_flags",
    "define",
    "durable_objects",
    "hyperdrive",
    "main",
    "migrations",
    "name",
    "observability",
    "triggers",
    "vars",
    "workers_dev",
  ]);
  expect(config.name).toBe("learners-permit-demo");
  expect(config.main).toBe("cloudflare/worker.mjs");
  expect(config.compatibility_date).toBe("2026-12-01");
  expect(config.compatibility_flags).toEqual(["nodejs_compat"]);
  expect(config.workers_dev).toBe(true);
  expect(config.assets).toEqual({ directory: "./public", binding: "ASSETS", run_worker_first: ["/"] });
  expect(config.durable_objects).toEqual({ bindings: [{ name: "LIMITS", class_name: "Limits" }] });
  expect(config.migrations).toEqual([{ tag: "v1", new_sqlite_classes: ["Limits"] }]);
  expect(config.triggers).toEqual({ crons: ["0 * * * *"] });
  expect(config.vars).toEqual({
    RATE_LIMIT_BURST_PER_10_SECONDS: "60",
    RATE_LIMIT_PER_SESSION_PER_HOUR: "100",
    RATE_LIMIT_PER_IP_PER_HOUR: "100",
    RATE_LIMIT_RECOMMENDATIONS_PER_HOUR: "150",
    RATE_LIMIT_MCP_PER_IP_PER_HOUR: "60",
  });
  expect(config.hyperdrive).toHaveLength(1);
  expect(config.hyperdrive[0].binding).toBe("HYPERDRIVE");
});

test("LP6-R3: eight first queries at once against an empty schema all succeed and make one table", async () => {
  const base = process.env.DATABASE_URL;
  if (!base) throw new Error("DATABASE_URL must be set to run LP6-R3.");
  const admin = new Client({ connectionString: base });
  await admin.connect();
  const modules = [require.resolve("../src/db/pool.js"), require.resolve("../src/db/init.js")];
  const forget = () => modules.forEach((name) => delete require.cache[name]);
  try {
    await admin.query("DROP SCHEMA IF EXISTS lp6_r3 CASCADE");
    await admin.query("CREATE SCHEMA lp6_r3");
    const url = new URL(base);
    url.searchParams.set("options", "-c search_path=lp6_r3");
    process.env.DATABASE_URL = url.toString();
    forget();
    const { query } = require("../src/db/pool.js");

    const results = await Promise.allSettled(Array.from({ length: 8 }, () => query("SELECT 1")));
    expect(results.filter((r) => r.status === "rejected").map((r) => String(r.reason))).toEqual([]);

    const tables = await admin.query(
      "SELECT count(*)::int AS n FROM pg_tables WHERE schemaname = 'lp6_r3' AND tablename = 'decisions_log'"
    );
    expect(tables.rows[0].n).toBe(1);
  } finally {
    process.env.DATABASE_URL = base;
    forget();
    await admin.query("DROP SCHEMA IF EXISTS lp6_r3 CASCADE");
    await admin.end();
  }
});

test("LP6-R4: iconv-lite is pinned to 0.7.3, one copy in the lockfile", () => {
  expect(JSON.parse(read("package.json")).overrides).toEqual({ "iconv-lite": "0.7.3" });
  const lock = JSON.parse(read("package-lock.json"));
  const copies = Object.entries(lock.packages)
    .filter(([name]) => name === "node_modules/iconv-lite" || name.endsWith("/node_modules/iconv-lite"))
    .map(([name, entry]) => [name, entry.version]);
  expect(copies).toEqual([["node_modules/iconv-lite", "0.7.3"]]);
});

for (const [label, secret] of [
  ["unset", undefined],
  ["empty", ""],
  ["dev-secret-change-me", "dev-secret-change-me"],
]) {
  test("LP6-R5: with SESSION_SECRET " + label + ", the Worker answers every request 503 and runs no reset", async () => {
    workerdOnly();
    const env = {};
    if (secret !== undefined) env.SESSION_SECRET = secret;
    const app = await startApp(env);
    try {
      expect(await app.ready(), app.output()).toBe(true);
      expect(app.output()).toContain("Ready on http://127.0.0.1:" + app.port);
      const calls = [
        ["GET", "/", undefined],
        ["GET", "/api/state", undefined],
        ["POST", "/mcp", '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'],
      ];
      for (const [method, where, body] of calls) {
        const res = await fetch(app.url + where, {
          method,
          headers: body ? { "content-type": "application/json", accept: "application/json, text/event-stream" } : {},
          body,
        });
        expect(res.status, method + " " + where).toBe(503);
        expect(await res.text(), method + " " + where).toBe(NOT_CONFIGURED);
        expect(res.headers.get("content-type"), method + " " + where).toBe("application/json");
        expect(res.headers.getSetCookie(), method + " " + where).toEqual([]);
      }
      const scheduled = await fetch(app.url + "/__scheduled?cron=0+*+*+*+*");
      await scheduled.text();
      expect(scheduled.status).toBe(500);
      await expect.poll(() => app.output(), { timeout: 5000 }).toContain(REFUSAL_LOG);
    } finally {
      await app.stop();
    }
  });
}

test("LP6-R6: a .env beside the config never reaches the Worker", async () => {
  workerdOnly();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lp6-r6-"));
  try {
    const config = wranglerConfig();
    config.main = path.join(ROOT, "cloudflare", "worker.mjs");
    config.assets = Object.assign({}, config.assets, { directory: path.join(ROOT, "public") });
    const configPath = path.join(dir, "wrangler.jsonc");
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
    fs.writeFileSync(path.join(dir, ".env"), "SESSION_SECRET=from-a-dot-env-file\n");

    const app = await startApp({}, { config: configPath });
    try {
      expect(await app.ready(), app.output()).toBe(true);
      const res = await fetch(app.url + "/api/state");
      expect(res.status).toBe(503);
      expect(await res.text()).toBe(NOT_CONFIGURED);
    } finally {
      await app.stop();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("LP6-R7: the per-IP count is shared across Worker starts and cannot be dodged with X-Forwarded-For", async () => {
  workerdOnly();
  const stub = await startStub();
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "lp6-r7-"));
  const env = {
    SESSION_SECRET: "lp6-r7-test-secret",
    ANTHROPIC_API_KEY: "test-key-not-real",
    LP_ANTHROPIC_BASE_URL: stub.url,
    RATE_LIMIT_PER_IP_PER_HOUR: "2",
    DATABASE_URL: process.env.DATABASE_URL,
  };
  try {
    const first = await startApp(env, { persistTo: folder });
    try {
      expect(await first.ready(), first.output()).toBe(true);
      for (let i = 0; i < 2; i++) {
        const res = await recommend(first.url, "198.18.0.71");
        expect(res.status, res.body).toBe(200);
      }
    } finally {
      await first.stop();
    }

    const second = await startApp(env, { persistTo: folder });
    try {
      expect(await second.ready(), second.output()).toBe(true);
      const again = await recommend(second.url, "198.18.0.71");
      expect(again.status, again.body).toBe(429);
      expect(JSON.parse(again.body).error).toBe(PER_IP_MESSAGE);

      const spoofed = await recommend(second.url, "198.18.0.71", { "X-Forwarded-For": "192.0.2.77" });
      expect(spoofed.status, spoofed.body).toBe(429);
      expect(JSON.parse(spoofed.body).error).toBe(PER_IP_MESSAGE);

      const other = await recommend(second.url, "198.18.0.72");
      expect(other.status, other.body).toBe(200);
    } finally {
      await second.stop();
    }

    expect(stub.requests.length).toBe(3);
  } finally {
    await stub.stop();
    fs.rmSync(folder, { recursive: true, force: true });
  }
});

test("LP6-R8: GET / answers the page and issues the signed session cookie", async ({ baseURL }) => {
  const res = await fetch(baseURL + "/");
  expect(res.status).toBe(200);
  expect(res.headers.get("content-type")).toContain("text/html");
  expect(await res.text()).toContain("<title>");
  const cookies = res.headers.getSetCookie();
  expect(cookies).toHaveLength(1);
  expect(cookies[0]).toMatch(
    /^sid=s%3A[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[^;]+; Max-Age=86400; Path=\/; Expires=[^;]+; HttpOnly; SameSite=Lax$/
  );

  const reset = await fetch(baseURL + "/api/reset", {
    method: "POST",
    headers: { cookie: cookies[0].split(";")[0] },
  });
  await reset.text();
  expect(reset.status).toBe(200);
});

test("LP6-R9: the burst guard answers the 61st call in 10 seconds from one address with 429", async () => {
  workerdOnly();
  const app = await startApp({ SESSION_SECRET: "lp6-r9-test-secret", DATABASE_URL: process.env.DATABASE_URL });
  try {
    expect(await app.ready(), app.output()).toBe(true);
    const state = async (address) => {
      const res = await fetch(app.url + "/api/state", { headers: { "CF-Connecting-IP": address } });
      return { status: res.status, body: await res.text() };
    };

    const statuses = [];
    for (let i = 0; i < 60; i++) statuses.push((await state("198.18.0.91")).status);
    expect(statuses).toEqual(new Array(60).fill(200));

    const over = await state("198.18.0.91");
    expect(over.status).toBe(429);
    expect(over.body).toBe(BURST_BODY);

    expect((await state("198.18.0.92")).status).toBe(200);
  } finally {
    await app.stop();
  }
});

test("LP6-R10: the scheduled run empties the audit trail", async ({ playwright, baseURL }) => {
  workerdOnly();
  const ctx = await playwright.request.newContext({ baseURL });
  try {
    expect((await ctx.get("/")).status()).toBe(200);
    const body = await signedReview(ctx, {
      id: 1,
      outcome: "correct",
      recommendation: { recommendation: "Dispatch tonight.", reasoning: "LP6-R10 review.", confidence: 80 },
      stageAtTime: "learner",
    });
    expect((await ctx.post("/api/review", { data: body })).status()).toBe(201);
    const before = await (await ctx.get("/api/state")).json();
    expect(before.reviewed.map((r) => r.recommendation.reasoning)).toEqual(["LP6-R10 review."]);

    const scheduled = await fetch(baseURL + "/__scheduled?cron=0+*+*+*+*");
    await scheduled.text();
    expect(scheduled.status).toBe(200);

    expect(await (await ctx.get("/api/state")).text()).toBe(EMPTY_STATE);
  } finally {
    await ctx.dispose();
  }
});
