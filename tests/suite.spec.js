// Milestone LP2 (docs/build/LP2.md section 4): tests of the suite itself.
// Required values are asserted as literals (standard rule 12).
const { test, expect } = require("./support/test");
const fs = require("node:fs");
const path = require("node:path");

const CONFIG = path.join(__dirname, "..", "playwright.config.js");
const API_FILES = ["api-security.spec.js", "api-hardening.spec.js", "cloudflare.spec.js", "mcp-security.spec.js", "suite.spec.js", "workflow-pins.spec.js"];
const BROWSER_FILES = ["api-mocked.spec.js", "categories.spec.js", "logic.spec.js", "ui.spec.js", "verified-execution.spec.js"];

test("LP2-R1: a page in the default run reaches no host but the app", async ({ page, browser, baseURL }) => {
  const appHost = new URL(baseURL).hostname;
  const ownContext = await browser.newContext();
  // The page fixture, and a page from a context the test makes itself.
  for (const p of [page, await ownContext.newPage()]) {
    const failed = [];
    const finishedElsewhere = [];
    p.on("requestfailed", (req) => failed.push({ host: new URL(req.url()).hostname, text: req.failure().errorText }));
    p.on("requestfinished", (req) => {
      if (new URL(req.url()).hostname !== appHost) finishedElsewhere.push(req.url());
    });
    await p.goto(baseURL + "/");
    await p.evaluate(() => fetch("https://example.com/", { mode: "no-cors" }).catch(() => {}));
    for (const host of ["example.com", "fonts.googleapis.com"]) {
      await expect.poll(() => failed.filter((f) => f.host === host).length, { message: host }).toBeGreaterThan(0);
      for (const f of failed.filter((x) => x.host === host)) expect(f.text, host).toMatch(/^net::ERR_BLOCKED_BY_CLIENT/);
    }
    expect(finishedElsewhere).toEqual([]);
  }
  await ownContext.close();
});

// Loads playwright.config.js fresh, with CI set or unset and LIVE_BASE_URL unset.
function loadConfig(ci) {
  const saved = { CI: process.env.CI, LIVE_BASE_URL: process.env.LIVE_BASE_URL };
  const id = require.resolve(CONFIG);
  const cached = require.cache[id];
  try {
    delete process.env.LIVE_BASE_URL;
    if (ci === undefined) delete process.env.CI;
    else process.env.CI = ci;
    delete require.cache[id];
    return require(CONFIG);
  } finally {
    if (cached) require.cache[id] = cached;
    else delete require.cache[id];
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
}

// testMatch is a regular expression, which Playwright tests on the full path.
function matches(project, file) {
  return project.testMatch.test(path.join(__dirname, file));
}

test("LP2-R2: no retries, two workers, the api project alone and first, and every spec file in exactly one project", () => {
  for (const ci of ["1", undefined]) {
    const config = loadConfig(ci);
    const label = "CI=" + ci;
    expect(config.retries, label).toBe(0);
    expect(config.workers, label).toBe(2);
    expect(config.projects.map((p) => p.name).sort(), label).toEqual(["api", "browser"]);
    const api = config.projects.find((p) => p.name === "api");
    const browser = config.projects.find((p) => p.name === "browser");
    expect(api.workers, label).toBe(1);
    expect(api.dependencies || [], label).toEqual([]);
    expect(browser.dependencies, label).toEqual(["api"]);
    for (const file of API_FILES) {
      expect(matches(api, file), label + " api " + file).toBe(true);
      expect(matches(browser, file), label + " browser " + file).toBe(false);
    }
    for (const file of BROWSER_FILES) {
      expect(matches(browser, file), label + " browser " + file).toBe(true);
      expect(matches(api, file), label + " api " + file).toBe(false);
    }
    const files = fs.readdirSync(__dirname).filter((name) => name.endsWith(".spec.js"));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      expect([api, browser].filter((p) => matches(p, file)), label + " " + file).toHaveLength(1);
    }
  }
});

test("LP2-R3: the browser specs and this file take test from the hermetic fixture", () => {
  const required = 'require("./support/test")';
  // Built at run time, so this file does not match itself.
  const forbidden = "require(" + JSON.stringify(["@playwright", "test"].join("/")) + ")";
  for (const file of [...BROWSER_FILES, "suite.spec.js"]) {
    const source = fs.readFileSync(path.join(__dirname, file), "utf8");
    expect(source.includes(required), file).toBe(true);
    expect(source.includes(forbidden), file).toBe(false);
  }
});
