const express = require("express");
const { query } = require("../db/pool");
const { SCENARIOS } = require("../data/scenarios");
const { requireSession, requireAdmin } = require("../middleware/session");
const { perIpReviewLimiter } = require("../middleware/rateLimit");
const { isSignedRecommendation } = require("../signing");

const router = express.Router();

const VALID_CATEGORIES = new Set(Object.keys(require("../data/scenarios").CATEGORIES));
// outcome is always "correct" or "incorrect" - Judgment Accuracy, graded and
// gradual. Whether it was set by a human or by the Supervised-stage
// auto-response step is tracked separately via auto_judgment (see below) and
// never changes how it counts toward trackRecord()/stageFor() in
// public/index.html - an auto-judged decision counts toward accuracy exactly
// like a manually-judged one, immediately.
const VALID_OUTCOMES = new Set(["correct", "incorrect"]);
// Two-Axis Trust Model: Verified Execution is binary and separate from the
// Judgment Accuracy outcome above - see src/db/init.js for why this column
// exists and public/index.html's stageFor()/isExecutionRevoked() for how a
// single 'failed' row permanently revokes a category regardless of accuracy.
const VALID_VERIFIED_EXECUTION = new Set(["confirmed", "failed"]);

// LP1 Change B: size limits on a submitted recommendation. max_tokens is
// 1,000, so no real model answer exceeds 4,000 characters in either field.
const MAX_RECOMMENDATION_CHARS = 4000;
const MAX_REASONING_CHARS = 4000;

// LP1 Change C: the only texts a visitor ever sees from these routes' 502s.
// Never err.message or Postgres text; the server log gets the route name.
const STATE_FAILED_MESSAGE = "Couldn't load your demo state right now. Try again.";
const REVIEW_FAILED_MESSAGE = "Couldn't save the review right now. Try again.";
const RESET_FAILED_MESSAGE = "Couldn't reset right now. Try again.";

// GET /api/state - hydrates the frontend on page load. Returns reviewed
// decisions only (pending decisions have no server-side row - the server
// never stores in-flight recommendations, only reviewed outcomes). Also
// returns revokedCategories: categories with at least one persisted
// verified_execution='failed' row - the client uses this (plus the MCP
// get_permit_status tool, see src/mcp/data.js) to distinguish "revoked for
// a fabricated/failed claimed action" from "just low accuracy," both of
// which are visually distinct states now.
//
// Scoped to the caller's own session_id: concurrent visitors (public
// LinkedIn traffic, not one recruiter link) each get their own private
// queue/audit-trail/permit-stage. See src/db/init.js for why this column
// exists.
router.get("/state", async (req, res) => {
  try {
    const result = await query(
      `SELECT scenario_id, category, recommendation, outcome, stage_at_time, verified_execution, auto_judgment, auto_verification, reviewed_at
       FROM decisions_log
       WHERE session_id = $1
       ORDER BY reviewed_at DESC`,
      [req.sessionId || ""]
    );
    const reviewed = result.rows.map((row) => ({
      scenarioId: row.scenario_id,
      category: row.category,
      recommendation: row.recommendation,
      outcome: row.outcome,
      autoJudgment: row.auto_judgment,
      autoVerification: row.auto_verification,
      stageAtTime: row.stage_at_time,
      verifiedExecution: row.verified_execution,
      reviewedAt: row.reviewed_at,
    }));
    const revokedCategories = [...new Set(
      reviewed.filter((r) => r.verifiedExecution === "failed").map((r) => r.category)
    )];
    res.json({ reviewed, revokedCategories });
  } catch (err) {
    console.error("GET /api/state failed");
    res.status(502).json({ error: STATE_FAILED_MESSAGE });
  }
});

// POST /api/review - persists a reviewed decision. Session-gated (Day 2),
// same as the other mutating route. Not rate-limited the way the Anthropic
// call is - this doesn't hit any paid API, and legitimate use can mark up
// to 20 decisions in a single sitting (5 per category since the auto-execute
// scope add - see src/data/scenarios.js).
//
// LP1 Change B: its own per-IP limiter (RATE_LIMIT_REVIEW_PER_IP_PER_HOUR,
// default 300) and a 16 KB body limit.
router.post("/review", requireSession, perIpReviewLimiter, express.json({ limit: "16kb" }), async (req, res) => {
  const { id, outcome, recommendation, stageAtTime, verifiedExecution, autoJudgment, autoVerification } = req.body || {};
  const scenarioId = Number(id);
  const scenario = SCENARIOS.find((s) => s.id === scenarioId);

  if (!scenario) {
    return res.status(400).json({ error: "Unknown or missing scenario id." });
  }
  if (!VALID_OUTCOMES.has(outcome)) {
    return res.status(400).json({ error: "outcome must be 'correct' or 'incorrect'." });
  }
  if (
    !recommendation ||
    typeof recommendation.recommendation !== "string" ||
    typeof recommendation.reasoning !== "string" ||
    typeof recommendation.confidence !== "number"
  ) {
    return res.status(400).json({ error: "recommendation is missing or malformed." });
  }
  if (recommendation.recommendation.length > MAX_RECOMMENDATION_CHARS) {
    return res.status(400).json({ error: `recommendation.recommendation must be at most ${MAX_RECOMMENDATION_CHARS} characters.` });
  }
  if (recommendation.reasoning.length > MAX_REASONING_CHARS) {
    return res.status(400).json({ error: `recommendation.reasoning must be at most ${MAX_REASONING_CHARS} characters.` });
  }
  if (!Number.isFinite(recommendation.confidence) || recommendation.confidence < 0 || recommendation.confidence > 100) {
    return res.status(400).json({ error: "recommendation.confidence must be a number from 0 to 100." });
  }
  if (typeof stageAtTime !== "string" || !["learner", "supervised", "licensed", "revoked"].includes(stageAtTime)) {
    return res.status(400).json({ error: "stageAtTime is missing or invalid." });
  }
  // autoJudgment/autoVerification are provenance flags, not grades - they
  // never change what outcome/verifiedExecution mean, only how the audit
  // trail and detail view describe how a value was set. Reject the
  // combinations that can't happen given the stage a decision resolved at:
  // Judgment only auto-resolves at Supervised or later (Learner is fully
  // manual), Verified Execution only auto-resolves at Licensed or later
  // (Supervised keeps it manual).
  if (autoJudgment && stageAtTime === "learner") {
    return res.status(400).json({ error: "autoJudgment can't be true at stageAtTime:'learner'." });
  }
  if (autoVerification && stageAtTime !== "licensed" && stageAtTime !== "revoked") {
    return res.status(400).json({ error: "autoVerification requires stageAtTime:'licensed' or 'revoked'." });
  }
  if (!VALID_CATEGORIES.has(scenario.category)) {
    return res.status(400).json({ error: "Unknown category." });
  }
  // Two-Axis Trust Model: Verified Execution is a separate, binary field
  // from `outcome` (Judgment Accuracy) above - they are not conflated into
  // one status. Default to 'confirmed' (no fabrication claimed) for callers
  // that don't send it, but reject anything sent that isn't one of the two
  // valid values - this is the field a single "failed" on ever instantly
  // and permanently revokes the category (see GET /api/state and
  // get_permit_status in src/mcp/data.js).
  const resolvedVerifiedExecution = verifiedExecution === undefined ? "confirmed" : verifiedExecution;
  if (!VALID_VERIFIED_EXECUTION.has(resolvedVerifiedExecution)) {
    return res.status(400).json({ error: "verifiedExecution must be 'confirmed' or 'failed'." });
  }
  // LP5 change H (docs/decisions.md D-014): store only a recommendation this
  // server issued for this session and scenario, unchanged. Checked last, so
  // every check above keeps its own 400 and message.
  if (!isSignedRecommendation(req.sessionId, scenario.id, recommendation)) {
    return res.status(400).json({ error: "recommendation was not issued by this server for this session and scenario." });
  }
  // Only the three fields are stored, never the signature.
  const storedRecommendation = {
    recommendation: recommendation.recommendation,
    reasoning: recommendation.reasoning,
    confidence: recommendation.confidence,
  };

  try {
    await query(
      `INSERT INTO decisions_log (scenario_id, category, recommendation, outcome, stage_at_time, verified_execution, session_id, auto_judgment, auto_verification)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [scenario.id, scenario.category, JSON.stringify(storedRecommendation), outcome, stageAtTime, resolvedVerifiedExecution, req.sessionId || "", !!autoJudgment, !!autoVerification]
    );
    res.status(201).json({ ok: true });
  } catch (err) {
    console.error("POST /api/review failed");
    res.status(502).json({ error: REVIEW_FAILED_MESSAGE });
  }
});

// POST /api/reset - visitor-facing control, linked from the page itself.
// Deliberately NOT gated beyond the normal session cookie: a visitor who
// resets only ever touches their own session_id's rows (see GET /api/state
// and POST /api/review above), so there's no cross-visitor blast radius to
// protect against. Let people reset their own demo as often as they like.
router.post("/reset", requireSession, async (req, res) => {
  try {
    await query("DELETE FROM decisions_log WHERE session_id = $1", [req.sessionId || ""]);
    res.json({ ok: true });
  } catch (err) {
    console.error("POST /api/reset failed");
    res.status(502).json({ error: RESET_FAILED_MESSAGE });
  }
});

// POST /api/admin/reset - the real global wipe, every session's data at
// once. Not linked from any UI. Gated by requireAdmin (see
// src/middleware/session.js) rather than the visitor session cookie every
// browser gets for free - this is the one route that can affect every
// visitor at once, so it's the one route with a real secret in front of it.
router.post("/admin/reset", requireAdmin, async (req, res) => {
  try {
    await query("TRUNCATE TABLE decisions_log");
    res.json({ ok: true });
  } catch (err) {
    console.error("POST /api/admin/reset failed");
    res.status(502).json({ error: RESET_FAILED_MESSAGE });
  }
});

module.exports = router;
