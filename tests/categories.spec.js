// Milestone LP4, Gate 1 (docs/build/LP4.md section 3): make room for a
// fifth category. Requirement-tagged tests LP4-R1 to LP4-R3.
//
// Required values are asserted as literals, never by importing the value the
// code uses (standard rule 12). LP4-R1 is the one exception the spec names:
// it compares the page's copy of the scenario data with the server's, and
// those two copies are the thing under test.
const { test, expect } = require("./support/test");
const { CATEGORIES, SCENARIOS } = require("../src/data/scenarios");
const { buildPrompt } = require("../src/routes/recommendation");

// This file uses X-Forwarded-For addresses from 192.0.2.0/24, so it never
// shares a rate-limit bucket with LP1's tests (198.51.100.0/24 and
// 203.0.113.0/24).
function ipFor(host) {
  if (host < 1 || host > 254) throw new Error("host number out of range: " + host);
  return "192.0.2." + host;
}

test("LP4-R1: the page's CATEGORIES and SCENARIOS deep-equal the server's copies, and no two server scenarios share an id", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "X-Forwarded-For": ipFor(1) });
  await page.goto("/");
  const pageCopy = await page.evaluate(() => ({ categories: CATEGORIES, scenarios: SCENARIOS }));
  expect(pageCopy.categories).toEqual(CATEGORIES);
  expect(pageCopy.scenarios.length).toBe(SCENARIOS.length);
  for (let i = 0; i < SCENARIOS.length; i++) {
    expect(pageCopy.scenarios[i], "scenario at index " + i).toEqual(SCENARIOS[i]);
  }
  expect(pageCopy.scenarios).toEqual(SCENARIOS);
  const ids = SCENARIOS.map((s) => s.id);
  expect(new Set(ids).size).toBe(ids.length);
});

// The scenario 1 prompt as main built it before LP4 change A, captured by
// calling buildPrompt through a temporary export (docs/build/LP4-as-built.md).
const SCENARIO_1_PROMPT = "You are an operations decision-support agent for a 14-location pest control company, operating inside \"The Learner's Permit\" framework: a staged-autonomy system where every recommendation must show its reasoning before it can be trusted.\n\nCategory: Emergency Dispatch\nLocation: Roseville\nScenario: 9:12 PM call: a wasp nest was discovered in the play yard mulch bed at a licensed daycare. Facility reopens for drop-off at 6:45 AM. No prior incidents at this account. Nearest available after-hours crew is 25 minutes out.\nAvailable options: dispatch tonight, or hold for first appointment tomorrow\n\nRespond with ONLY valid JSON, no markdown formatting, no code fences, no preamble:\n{\"recommendation\": \"<the specific action you recommend, in plain operational language, one sentence>\", \"reasoning\": \"<2-3 sentences of plain, concrete operational reasoning for why, in the voice of someone who actually runs field operations, not generic risk-speak>\", \"confidence\": <integer 0-100>}";

test("LP4-R2: buildPrompt for scenario 1 is unchanged, and each operations category's prompt uses the field operations frame", () => {
  const byId = (id) => SCENARIOS.find((s) => s.id === id);
  expect(buildPrompt(byId(1))).toBe(SCENARIO_1_PROMPT);
  for (const id of [1, 5, 9, 13]) {
    const prompt = buildPrompt(byId(id));
    const label = "scenario " + id;
    expect(
      prompt.startsWith(
        "You are an operations decision-support agent for a 14-location pest control company, operating inside"
      ),
      label
    ).toBe(true);
    expect(prompt, label).toContain("in plain operational language, one sentence");
    expect(prompt, label).toContain(
      "2-3 sentences of plain, concrete operational reasoning for why, in the voice of someone who actually runs field operations, not generic risk-speak"
    );
    expect(prompt, label).not.toContain("undefined");
  }
});

// The stateless transport answers either plain JSON or one SSE event.
function parseMcp(raw) {
  return raw.trim().startsWith("{")
    ? JSON.parse(raw)
    : JSON.parse(
        raw
          .split("\n")
          .filter((l) => l.startsWith("data:"))
          .map((l) => l.slice(5))
          .join("")
      );
}

test("LP4-R3: tools/list gives get_permit_status and get_audit_trail the four category enums and descriptions", async ({ playwright, baseURL }) => {
  const ctx = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { "X-Forwarded-For": ipFor(2) } });
  try {
    const res = await ctx.post("/mcp", {
      headers: { Accept: "application/json, text/event-stream", "Content-Type": "application/json" },
      data: { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} },
    });
    const raw = await res.text();
    expect(res.status(), raw.slice(0, 200)).toBe(200);
    const tools = parseMcp(raw).result.tools;
    const category = (name) => {
      const tool = tools.find((t) => t.name === name);
      expect(tool, name).toBeTruthy();
      return tool.inputSchema.properties.category;
    };
    const status = category("get_permit_status");
    expect(status.enum).toEqual(["dispatch", "invoice", "refund", "escalation"]);
    expect(status.description).toBe("dispatch | invoice | refund | escalation");
    const audit = category("get_audit_trail");
    expect(audit.enum).toEqual(["dispatch", "invoice", "refund", "escalation"]);
    expect(audit.description).toBe("Optional: dispatch | invoice | refund | escalation");
  } finally {
    await ctx.dispose();
  }
});
