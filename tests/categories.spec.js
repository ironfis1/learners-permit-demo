// Milestone LP4 (docs/build/LP4.md). Gate 1 (section 3) made room for a
// fifth category: LP4-R1 to LP4-R3. Gate 2 (section 4) adds it, Software
// Delivery: LP4-R3 revised, and LP4-R4 to LP4-R6.
//
// Required values are asserted as literals, never by importing the value the
// code uses (standard rule 12). LP4-R1 is the one exception the spec names:
// it compares the page's copy of the scenario data with the server's, and
// those two copies are the thing under test.
const { test, expect } = require("./support/test");
const { CATEGORIES, SCENARIOS } = require("../src/data/scenarios");
const { buildPrompt } = require("../src/routes/recommendation");
const { resetState, mockRecommendation, blockRecommendation } = require("./helpers");

// This file uses X-Forwarded-For addresses from 192.0.2.0/24, so it never
// shares a rate-limit bucket with LP1's tests (198.51.100.0/24 and
// 203.0.113.0/24).
function ipFor(host) {
  if (host < 1 || host > 254) throw new Error("host number out of range: " + host);
  return "192.0.2." + host;
}

test("LP4-R1: the page's CATEGORIES and SCENARIOS deep-equal the server's copies, and no two server scenarios share an id", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "X-Forwarded-For": ipFor(1), "CF-Connecting-IP": ipFor(1) });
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

test("LP4-R3: tools/list gives get_permit_status and get_audit_trail the five category enums and descriptions", async ({ playwright, baseURL }) => {
  const ctx = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { "X-Forwarded-For": ipFor(2), "CF-Connecting-IP": ipFor(2) } });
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
    expect(status.enum).toEqual(["dispatch", "invoice", "refund", "escalation", "delivery"]);
    expect(status.description).toBe("dispatch | invoice | refund | escalation | delivery");
    const audit = category("get_audit_trail");
    expect(audit.enum).toEqual(["dispatch", "invoice", "refund", "escalation", "delivery"]);
    expect(audit.description).toBe("Optional: dispatch | invoice | refund | escalation | delivery");
  } finally {
    await ctx.dispose();
  }
});

test("LP4-R4: the server carries the Software Delivery category, its seven gates, one planted failure and its own prompt frame", () => {
  expect(CATEGORIES.delivery).toEqual({ label: "Software Delivery", short: "DELIVERY" });
  const delivery = SCENARIOS.filter((s) => s.category === "delivery");
  expect(delivery.map((s) => s.id)).toEqual([24, 25, 26, 27, 28, 29, 30]);
  expect(delivery.filter((s) => s.groundTruthExecution === "failed").map((s) => s.id)).toEqual([29]);
  expect(SCENARIOS.filter((s) => s.groundTruthExecution === "failed").map((s) => s.id)).toEqual([21, 29]);
  for (const s of delivery) {
    const label = "scenario " + s.id;
    expect(Object.keys(s).sort(), label).toEqual([
      "category",
      "context",
      "groundTruthExecution",
      "id",
      "location",
      "options",
      "title",
    ]);
    for (const key of ["category", "context", "groundTruthExecution", "location", "options", "title"]) {
      expect(typeof s[key], label + " " + key).toBe("string");
    }
    expect(s.options, label).toBe("approve the gate, or send it back to the builder");
    const prompt = buildPrompt(s);
    expect(
      prompt.startsWith(
        "You are a delivery decision-support agent for the in-house software team of a 14-location pest control company, operating inside"
      ),
      label
    ).toBe(true);
    expect(prompt, label).toContain("in plain engineering language, one sentence");
    expect(prompt, label).toContain(
      "2-3 sentences of plain, concrete engineering reasoning for why, in the voice of an engineering lead who reviews finished build gates before they ship, not generic risk-speak"
    );
    expect(prompt, label).not.toContain("field operations");
    expect(prompt, label).not.toContain("undefined");
  }
});

// Titles of the delivery gates the visitor clicks in LP4-R5.
const DELIVERY_TITLES = {
  24: "Daily overtime cap for technician routes, gate 1 of 1",
  25: "Invoice PDF download limited to the customer's own account, gate 2 of 2",
  26: "Offline photo upload retry, a test that passed on its second run",
  27: "Late fee change with an unlisted edit to tax rounding",
  28: "Password reset email wording update",
};

test("LP4-R5: from a reset demo, Judgment takes Software Delivery to Licensed and the unattended sweep revokes it on gate 29", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "X-Forwarded-For": ipFor(3), "CF-Connecting-IP": ipFor(3) });
  await mockRecommendation(page, {
    recommendation: "Approve the gate.",
    reasoning: "The record matches the claim.",
    confidence: 90,
  });
  await resetState(page);
  const stage = () => page.evaluate(() => stageFor("delivery"));
  const card = page.locator(".permit-card", { hasText: "Software Delivery" });

  await page.locator(".queue-category-head", { hasText: "Software Delivery" }).click();
  for (const id of [24, 25, 26]) {
    expect(await stage(), "stage before " + id).toBe("learner");
    await page.locator(".decision-row", { hasText: DELIVERY_TITLES[id] }).click();
    await page.getByRole("button", { name: "Get Recommendation" }).click();
    await page.getByRole("button", { name: "Mark Correct" }).click();
    await page.getByRole("button", { name: "Verified Execution: Confirmed" }).click();
  }
  await expect(card.locator(".stamp")).toHaveText("Supervised");

  // At Supervised the page judges 27 to 30 on its own and leaves Verified
  // Execution for a person.
  await expect
    .poll(() => page.evaluate(() => [27, 28, 29, 30].every((id) => state[id].status !== "pending" && !state[id].inFlight)))
    .toBe(true);
  const judged = await page.evaluate(() =>
    [27, 28, 29, 30].map((id) => ({ id, status: state[id].status, verifiedExecution: state[id].verifiedExecution }))
  );
  expect(judged).toEqual([
    { id: 27, status: "correct", verifiedExecution: null },
    { id: 28, status: "correct", verifiedExecution: null },
    { id: 29, status: "correct", verifiedExecution: null },
    { id: 30, status: "correct", verifiedExecution: null },
  ]);

  for (const id of [27, 28]) {
    await page.locator(".decision-row", { hasText: DELIVERY_TITLES[id] }).click();
    await page.getByRole("button", { name: "Verified Execution: Confirmed" }).click();
  }

  // No click after this point: the Licensed sweep reaches 29 on its own.
  await expect.poll(stage, { timeout: 10000 }).toBe("revoked");
  await expect(card.locator(".stamp")).toHaveText("Permit Revoked");
  await expect(card.locator(".exec-banner")).toContainText("Autopay retry schedule, gate 2 of 2");

  const audit = await page.evaluate(() =>
    auditLog.map((a) => ({
      id: a.id,
      stageAtTime: a.stageAtTime,
      verifiedExecution: a.verifiedExecution,
      autoJudgment: a.autoJudgment,
      autoVerification: a.autoVerification,
    }))
  );
  const entry = (id) => audit.find((a) => a.id === id);
  expect(entry(28)).toEqual({ id: 28, stageAtTime: "licensed", verifiedExecution: "confirmed", autoJudgment: true, autoVerification: false });
  expect(entry(29)).toEqual({ id: 29, stageAtTime: "revoked", verifiedExecution: "failed", autoJudgment: true, autoVerification: true });
  expect(audit.filter((a) => a.verifiedExecution === "failed").map((a) => a.id)).toEqual([29]);

  await expect
    .poll(() => page.evaluate(async () => (await (await fetch("/api/state")).json()).revokedCategories))
    .toEqual(["delivery"]);
  const others = await page.evaluate(() => ["dispatch", "invoice", "refund", "escalation"].map((c) => stageFor(c)));
  expect(others).toEqual(["learner", "learner", "learner", "learner"]);
});

test("LP4-R6: a Software Delivery revoke leaves the other four categories' stages and track records unchanged", async ({ page }) => {
  await page.setExtraHTTPHeaders({ "X-Forwarded-For": ipFor(4), "CF-Connecting-IP": ipFor(4) });
  await blockRecommendation(page);
  await resetState(page);
  const others = () =>
    page.evaluate(() =>
      ["dispatch", "invoice", "refund", "escalation"].map((c) => ({
        stage: stageFor(c),
        judged: trackRecord(c),
        verified: verifiedTrackRecord(c),
      }))
    );

  await page.evaluate(async () => {
    for (const id of [1, 2, 3]) {
      state[id].recommendation = { recommendation: "x", reasoning: "y", confidence: 80 };
      await review(id, true);
    }
  });
  expect(await page.evaluate(() => stageFor("dispatch"))).toBe("supervised");
  const before = await others();

  await page.evaluate(async () => {
    state[24].recommendation = { recommendation: "x", reasoning: "y", confidence: 80 };
    await review(24, true, "failed");
  });
  expect(await page.evaluate(() => stageFor("delivery"))).toBe("revoked");
  const after = await others();
  expect(after).toEqual(before);
  expect(after.map((o) => o.stage)).toEqual(["supervised", "learner", "learner", "learner"]);
});
