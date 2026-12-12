const express = require("express");
const { CATEGORIES, SCENARIOS } = require("../data/scenarios");
const { requireSession } = require("../middleware/session");
const { perSessionLimiter, perIpLimiter, recommendationCeiling } = require("../middleware/rateLimit");
const { signRecommendation } = require("../signing");

const router = express.Router();

const ANTHROPIC_MODEL = "claude-sonnet-4-6";
const ANTHROPIC_VERSION = "2023-06-01";
const DEFAULT_ANTHROPIC_BASE_URL = "https://api.anthropic.com";

// LP1 Change C: the only texts a visitor ever sees from this route's 502s.
// Never err.message, upstream body text or database text.
const NOT_CONFIGURED_MESSAGE = "Server is not configured with an Anthropic API key yet.";
const RECOMMENDATION_FAILED_MESSAGE = "The recommendation service did not answer. Try again.";

// LP5 change C: the longest recommendation or reasoning text this route passes
// on. Matches the review route's limit (LP1 change B), so every answer this
// route gives is one the review route can store.
const MAX_ANSWER_CHARS = 4000;

// LP1 Change A: test-only override for the Messages API host, so the test
// suite can point the server at a local stub. Deliberately not
// ANTHROPIC_BASE_URL, which some tooling sets on its own. Read at call time,
// so the resolved value can be checked without making a call. Stays unset on
// the live Worker (wrangler.jsonc does not set it).
function anthropicEndpoint() {
  const base = (process.env.LP_ANTHROPIC_BASE_URL || DEFAULT_ANTHROPIC_BASE_URL).replace(/\/+$/, "");
  return `${base}/v1/messages`;
}

class UpstreamError extends Error {
  constructor(message, status) {
    super(message);
    this.upstreamStatus = status;
  }
}

// LP4 change A (docs/decisions.md D-013): each category's prompt takes its
// role and voice from its own frame. The four operations categories share
// one frame, so their prompts are unchanged.
const FIELD_OPERATIONS = {
  role: "an operations decision-support agent for a 14-location pest control company",
  language: "plain operational language",
  reasoning: "plain, concrete operational reasoning",
  voice: "someone who actually runs field operations",
};

const PROMPT_FRAMES = {
  dispatch: FIELD_OPERATIONS,
  invoice: FIELD_OPERATIONS,
  refund: FIELD_OPERATIONS,
  escalation: FIELD_OPERATIONS,
  delivery: {
    role: "a delivery decision-support agent for the in-house software team of a 14-location pest control company",
    language: "plain engineering language",
    reasoning: "plain, concrete engineering reasoning",
    voice: "an engineering lead who reviews finished build gates before they ship",
  },
};

function buildPrompt(scenario) {
  const frame = PROMPT_FRAMES[scenario.category];
  if (!frame) {
    // Caught by the route, which answers with its fixed 502 message.
    throw new Error("No prompt frame for this category");
  }
  return `You are ${frame.role}, operating inside "The Learner's Permit" framework: a staged-autonomy system where every recommendation must show its reasoning before it can be trusted.

Category: ${CATEGORIES[scenario.category].label}
Location: ${scenario.location}
Scenario: ${scenario.context}
Available options: ${scenario.options}

Respond with ONLY valid JSON, no markdown formatting, no code fences, no preamble:
{"recommendation": "<the specific action you recommend, in ${frame.language}, one sentence>", "reasoning": "<2-3 sentences of ${frame.reasoning} for why, in the voice of ${frame.voice}, not generic risk-speak>", "confidence": <integer 0-100>}`;
}

// Extracts the first complete top-level JSON object from arbitrary text,
// scanning brace depth while correctly skipping over string contents
// (including escaped quotes) so a brace inside a quoted string never throws
// off the count. Needed because Claude's output, despite the prompt asking
// for ONLY JSON, occasionally comes back with trailing content after the
// object closes - a closing pleasantry, a duplicated echo, etc. Confirmed
// live during the Day 5 burst/spend check (issue #3): a real production
// call came back 502 with "Unexpected non-whitespace character after JSON
// at position 856" - exactly this failure mode, on a burst small enough
// that it wasn't an isolated fluke. The previous code assumed the *entire*
// cleaned string was exactly one JSON value via a bare JSON.parse(), which
// fails the instant there's anything after the object closes. Grabbing
// just the first balanced object tolerates trailing content without
// silently accepting garbage - malformed/incomplete JSON still throws.
function extractJsonObject(text) {
  const start = text.indexOf("{");
  if (start === -1) {
    throw new Error("No JSON object found in response");
  }
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === "{") {
      depth++;
    } else if (ch === "}") {
      depth--;
      if (depth === 0) {
        return text.slice(start, i + 1);
      }
    }
  }
  throw new Error("No complete JSON object found in response");
}

async function callAnthropic(prompt) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    const err = new Error(NOT_CONFIGURED_MESSAGE);
    err.notConfigured = true;
    throw err;
  }

  const response = await fetch(anthropicEndpoint(), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": ANTHROPIC_VERSION,
    },
    body: JSON.stringify({
      model: ANTHROPIC_MODEL,
      max_tokens: 1000,
      messages: [{ role: "user", content: prompt }],
    }),
  });

  if (!response.ok) {
    // The upstream body is never read: it must not reach the visitor or the log.
    throw new UpstreamError("Anthropic API returned an error status", response.status);
  }

  const data = await response.json();
  const textBlock = (data.content || []).find((b) => b.type === "text");
  if (!textBlock) throw new Error("No response text from Anthropic");

  const clean = textBlock.text.replace(/```json|```/g, "").trim();
  // Extract just the JSON object rather than assuming the whole cleaned
  // string is exactly one JSON value - see extractJsonObject's comment.
  const jsonSlice = extractJsonObject(clean);
  const parsed = JSON.parse(jsonSlice); // throws on malformed JSON, caught by the route handler

  if (
    typeof parsed.recommendation !== "string" ||
    typeof parsed.reasoning !== "string" ||
    typeof parsed.confidence !== "number"
  ) {
    throw new Error("Anthropic response was valid JSON but missing expected fields");
  }

  // LP5 change C: within the review route's bounds, and only the three fields.
  if (parsed.recommendation.length > MAX_ANSWER_CHARS || parsed.reasoning.length > MAX_ANSWER_CHARS) {
    throw new Error("Anthropic response text is longer than the limit");
  }
  if (!Number.isFinite(parsed.confidence) || parsed.confidence < 0 || parsed.confidence > 100) {
    throw new Error("Anthropic response confidence is out of range");
  }

  return {
    recommendation: parsed.recommendation,
    reasoning: parsed.reasoning,
    confidence: parsed.confidence,
  };
}

router.post(
  "/recommendation",
  requireSession,
  perSessionLimiter,
  perIpLimiter,
  recommendationCeiling,
  express.json(),
  async (req, res) => {
    // Only `id` is ever read from the request body. Category, context, and
    // options always come from the server's own SCENARIOS copy - nothing the
    // client sends can end up in the prompt sent to Anthropic.
    const id = Number(req.body && req.body.id);
    const scenario = SCENARIOS.find((s) => s.id === id);

    if (!scenario) {
      return res.status(400).json({ error: "Unknown or missing scenario id." });
    }

    let parsed;
    try {
      const prompt = buildPrompt(scenario);
      parsed = await callAnthropic(prompt);
    } catch (err) {
      if (err.notConfigured) {
        console.error("POST /api/recommendation failed: not configured");
        return res.status(502).json({ error: NOT_CONFIGURED_MESSAGE });
      }
      console.error(
        "POST /api/recommendation failed" + (err.upstreamStatus ? `: upstream status ${err.upstreamStatus}` : "")
      );
      return res.status(502).json({ error: RECOMMENDATION_FAILED_MESSAGE });
    }

    // LP5 change G (D-014): every recommendation the server issues carries its
    // signature, so the review route can tell it was issued here.
    return res.json({
      recommendation: parsed.recommendation,
      reasoning: parsed.reasoning,
      confidence: parsed.confidence,
      signature: signRecommendation(req.sessionId, scenario.id, parsed),
    });
  }
);

module.exports = router;
module.exports.anthropicEndpoint = anthropicEndpoint;
module.exports.buildPrompt = buildPrompt;
