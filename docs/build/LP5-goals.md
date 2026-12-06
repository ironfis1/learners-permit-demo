# LP5 goals and vision: MCP security

Approved by Scott on 2026-12-05, with the five open questions answered as recommended. The spec built from it is `docs/build/LP5.md`. Sized against main at 21c29dc. LP5 changes no part of the definition of The Learner's Permit, so no canon change comes first (D-010).

## Vision

LP5 makes sure nobody can use the demo's call to Claude, or its public MCP server, to steer the model, run up the bill, take the demo down, or reach someone else's AI agent.

"Nefarious" means three things here:

1. **Steering the call:** getting the app to send Claude something it should not. This is already closed. `POST /api/recommendation` reads only the scenario id, and the prompt is built from server data alone (LP1-R8 pins it). LP5 keeps it closed.
2. **Spending through the call:** draining the Anthropic budget, or burning through the console cap so the demo stops answering for every visitor.
3. **Relaying through MCP:** using `/mcp` to put text in front of someone else's agent. Today any visitor can write any text into the audit trail through `POST /api/review`, and `/mcp` serves every session's rows to any MCP client. That is a stored prompt injection, delivered by the demo.

The third one matters most to the story. The Learner's Permit says the work has to be real before the reasoning matters. Today the audit trail can show reasoning the model never wrote. The demo should hold itself to the rule it applies to the agent: what it shows as the model's work is the model's work.

**Audience:** the same technical leader LP4 is written for. Some of them will connect their own Claude to `/mcp` to try it. After LP5, they can: nothing `/mcp` serves was typed by an anonymous visitor, and no answer is large enough to flood their context.

## What main does today

Seven gaps, each checked against the code at 21c29dc. F1 is the one that lets the demo be used against someone else.

| ID | Gap | Where | Effect today |
| --- | --- | --- | --- |
| F1 | The audit trail holds text a visitor typed | `POST /api/review` stores `recommendation` and `reasoning` as the browser sends them, up to 4,000 characters each (LP1 change B). `get_audit_trail` and `get_decision` in `src/mcp/data.js` return them as stored. | Anyone can plant instructions that an agent connected to `/mcp` reads as the demo's own data, from every session (D-003). The page escapes the text (LP1-R15), so the page is safe; the MCP client is not. Issue #7 already notes that the review route trusts client text. |
| F2 | No app-wide ceiling on calls to Claude | `src/middleware/rateLimit.js`: a per-session limit (any GET issues a new session, D-004) and a per-IP limit | N addresses can spend N times the per-IP cap every hour, up to the console cap. Once the cap is hit, every visitor gets 502 until it resets. |
| F3 | The live per-IP limit is unconfirmed | D-004 says 30 per hour. Issue #18 reports live headers showing `RateLimit-Limit: 100`. `.upsun/config.yaml` sets only the per-session value, 15. | The written spend control may not be the one running. |
| F4 | `/mcp` shares the recommendation route's per-IP limiter | `src/mcp/server.js` mounts the same `perIpLimiter` instance, so one counter | MCP reads, which call no model, use up a visitor's recommendation budget, and the reverse. LP1 left this out of scope. |
| F5 | `/mcp` answers have no size bound | `get_audit_trail` returns every row of every session | At the review route's 300 per hour per address, one address can add about 2.4 MB of text an hour, all of it returned in one answer an agent reads into its context. |
| F6 | Model output passes through unchecked | `callAnthropic` returns the whole parsed object | Extra fields the model sends reach the page, `confidence` is not range-checked, and nothing caps length on this route. |
| F7 | A stale tool description | `get_decision` says "Scenario id (1-16)" | There are 30 scenarios. An agent is told the wrong range. |

**Checked and sound:** the prompt is built only from server data (LP1-R8); every error a caller sees is fixed text (LP1-R14); the page escapes stored text (LP1-R15); no MCP tool writes; the app sends no CORS headers and its cookie is `SameSite=Lax`, so a page on another site cannot drive the API or `/mcp` through a visitor's browser.

## Measure of success

LP5 succeeds when every recommendation `/mcp` serves is text the model wrote for that scenario, and the app itself, not only the console cap, puts a number on the worst hour of spend.

Each criterion is pass or fail:

| # | Criterion | How it is checked |
| --- | --- | --- |
| 1 | A review is stored only if its recommendation, reasoning and confidence are exactly what the server issued for that session and scenario. Anything else gets 400 and writes nothing. | A test changes each field in turn, and plants a marker string. Each gets 400, no row is written, and no `/mcp` answer contains the marker. |
| 2 | Calls to Claude have an app-wide hourly ceiling. Past it, every caller gets 429 with fixed text, whatever its address or session. | A test sets the ceiling low and reaches it from several addresses and sessions. The worst hour (ceiling times measured cost per call) is written in `docs/decisions.md`. |
| 3 | `/mcp` has its own limiter. MCP calls never use up the recommendation limit, and the reverse. | A test exhausts one and shows the other still answers. |
| 4 | `/mcp` answers are bounded: `get_audit_trail` returns at most a fixed number of rows, newest first, and the recommendation route returns only its three fields, with confidence 0 to 100. | Tests at the bound and one past it. |
| 5 | The prompt stays server-only, and nothing else about the demo changes. | LP1-R8 and every other existing test pass. The only edits allowed are the ones the signed recommendation needs, and the fault check shows they hide nothing. |
| 6 | The live limits are the written ones (issue #18). | After deploy, Scott records the live values and runs one short burst: one session reaches its cap, and a second session from the same address still answers. The spend of the burst is recorded from the console. |
| 7 | The suite stays within the standard: default run under 60 seconds on Node 20, CI under 3 minutes, no retries. | Measured as LP2 to LP4 measured it, recorded in the as-built note. |

## Scope

**In scope**

- **Signed recommendations (F1, F6).** The recommendation route returns exactly three fields plus a server signature over them, the session and the scenario id. The review route rejects any review whose signature does not match. The page carries the signature through unchanged. No new table: the signature is checked, not stored.
- **An app-wide hourly ceiling** on calls to Claude (F2), from an environment variable, with fixed 429 text.
- **A separate limiter for `/mcp`** (F4).
- **A row cap on `get_audit_trail`** (F5) and the corrected `get_decision` description (F7).
- **The live check from issue #18** (F3), run after LP5 deploys, against LP5's limits.
- Decisions recorded with the spec pull request (see the last section).

**Out of scope**

- Authentication on `/mcp`. It stays a public read view (D-001).
- Scoping `/mcp` to one visitor. It stays a combined view (D-003), now bounded by the row cap.
- Any MCP write tool, including issues #7 and #15. Letting the reviewer edit and store the recommendation text, tracked as issue #40. In LP5 the reviewer only accepts or denies.
- Hardening the prompt against visitor text. No visitor text reaches the prompt, and LP5 keeps it that way.
- Origin checks on `/mcp`. The MCP guard against DNS rebinding protects servers on a private network; `/mcp` is public and holds no credential.
- The console cap's value, which is Scott's setting.
- Any change to stages, thresholds, the Confirmation Floor or the permanent revoke.

## Size

One milestone, LP5, with two gates, each built on Scott's go. Gate 1 is small and touches no test helper. Gate 2 is the real work, because the suite's mocked recommendations skip the server and so carry no signature.

| Step | What it does | Main risk |
| --- | --- | --- |
| Gate 1: spend and limits | App-wide ceiling (F2), separate `/mcp` limiter (F4), three-field allowlist and confidence range on the recommendation route (F6), `get_decision` description (F7). | The existing limiter tests (LP1-R3, R4, R13) must keep passing, and the ceiling must never trip during the suite. |
| Gate 2: signed recommendations | Server signs each recommendation; review route checks it; page carries it (F1). Row cap on `get_audit_trail` (F5). | Test churn. `mockRecommendation` in `tests/helpers.js` answers in the browser, so it has to sign the way the server does, and every test that posts a review directly has to as well. The fault check has to show those edits hide nothing. |
| Live check (Scott, after deploy) | Issue #18's burst against LP5's limits, with the spend recorded. | A few dozen real calls. The console cap covers it. |
| Docs pull request (chat) | Records the live values and the worst-hour figure in `docs/decisions.md`; closes #18. | None. |

## Open questions and decisions

Five calls, each answered by Scott's approval of this doc as written.

| # | Question | Answer | Why |
| --- | --- | --- | --- |
| Q1 | How to keep visitor text out of the audit trail (F1)? | **Sign each recommendation.** The alternatives were to store each issued recommendation in a new table and have the review send no text, or to have `/mcp` stop serving recommendation and reasoning text. | Signing closes the gap at its source with no new table. Storing works too but adds a table and more test churn. Withholding text is the smallest change but leaves visitor text in the store and takes Show Your Work off `/mcp`. |
| Q2 | App-wide ceiling on calls to Claude | **150 per hour** | One visitor walking all 30 scenarios makes 30 calls, so 150 covers five full walks in the same hour. A sixth gets 429 until the hour turns. |
| Q3 | Limit for `/mcp` | **60 per hour per address**, its own counter | MCP calls cost nothing, and an agent exploring the tools makes many small calls. |
| Q4 | Row cap on `get_audit_trail` | **100 rows, newest first** | A real row is about 1 KB once only model text is stored, so an answer stays near 100 KB. |
| Q5 | When to run the issue #18 live check | **After LP5 deploys** | LP5 changes the limits, so proving today's limits first would spend on numbers about to change. |

**Decisions recorded with the spec pull request:**

- **D-004 revised:** the spend controls are the app-wide hourly ceiling, the per-IP limit and the console cap. The live values are filled in by the LP5 docs pull request.
- **D-014: the audit trail holds only what the model wrote.** A review is stored only with the server's signature over the recommendation it issued for that session and scenario. Reason: Show Your Work, and `/mcp` serves the audit trail to anyone (D-001, D-003).
