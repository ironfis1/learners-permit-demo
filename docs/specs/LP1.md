# Milestone LP1: security tests and the /mcp fix for learners-permit-demo

Spec for Claude Code. Repo: `ironfis1/learners-permit-demo`. Written 2026-11-30 from section 4 of `claude/tier2-review-2026-11-30.md` in the "Testing strategy and cleanup" project. This file is the copy Claude Code builds from; it lives at `docs/specs/LP1.md` and is committed with Gate 1.

Status: **locked 2026-11-30** (Scott). No open questions.

## 1. Why

The app is public, spends on the Anthropic API, and writes to Postgres. Its 50 Playwright tests drive the page and test none of the server's controls: a fault check on 2026-11-30 broke the admin token check, the session gate, the per-session rate limit and the visitor reset's session scope, and the suite stayed green for all four.

Separately, `/mcp` returns every visitor's stored rows to anyone, and `POST /api/review` stores whatever recommendation text the client sends. Scott's Claude account has the learners-permit-mcp connector attached, so text any visitor posts can reach Scott's Claude. Scott's decision 2026-11-30: no lockdown. `/mcp` stays public and unauthenticated and the connector stays attached. The fix is to stop visitor-written text from ever coming out of `/mcp`.

## 2. Rules for the build

- Build one gate at a time, each on its own branch (`lp1/gate-1`, `lp1/gate-2`), ending in a pull request. Then stop and wait for Scott's go.
- Build only what the gate lists. Never decide a question this spec leaves open; stop and ask Scott.
- Gate 1 changes no file under `src/` or `public/`. Gate 2 changes production code only as section 5 states.
- No test ever reaches `api.anthropic.com`. Gate 1 runs with `ANTHROPIC_API_KEY` unset, so the recommendation route stops before any network call. Gate 2 sets `ANTHROPIC_API_KEY=test-key-not-real` only together with `LP_ANTHROPIC_BASE_URL` pointing at the local stub.
- No real secret in any test, fixture or workflow.
- No em dash character anywhere.
- Every test name starts with the requirement IDs it verifies, for example `LP1-R2: a wrong admin token gets 403`.
- At the end of each gate, add a short note to `docs/specs/LP1-as-built.md`: what was built, deviations, and the fault check result fault by fault. Do not edit this spec, and do not edit `docs/decisions.md` after Gate 1 creates it.

## 3. Decisions

Gate 1 creates `docs/decisions.md` in the repo with exactly this text:

> **D-001: `/mcp` stays public.** `/mcp` stays unauthenticated and reachable by anyone, and the learners-permit-mcp connector stays attached to Scott's Claude account (Scott, 2026-11-30).
>
> **D-002: `/mcp` returns only text the server generated.** A reviewed row carries its recommendation text out of `/mcp` only when that text is exactly what `POST /api/recommendation` generated for the same session and scenario. Any other row is returned with its recommendation withheld. Visitor-written text is still stored and still shown to the visitor who wrote it, in their own session.
>
> **D-003: `/mcp` shows all sessions combined.** The MCP tools read across every session, by design: they are a public view of a demo with fake data. One visitor's rows can move a category's stage in that view until the hourly reset. Accepted.
>
> **D-004: The spend controls are the per-IP limit and the console cap.** The per-session limit is a convenience; any GET issues a new session, so it does not stop a script. The per-IP limit (30 per hour) and the Anthropic console spend cap are the controls.
>
> **D-005: `SESSION_SECRET` fails closed in production.** With `NODE_ENV=production`, the server refuses to start if `SESSION_SECRET` is unset or still the development default.
>
> **D-006: Deploys stay manual for LP1.** `upsun push` does not wait for CI. A deploy gate is out of scope for this milestone and stays an open item.

## 4. Gate 1: pin the controls that exist today

No production code change. Every test in this gate must pass against the current code.

### Build

- `tests/api-security.spec.js`, using Playwright's `request` fixture (already installed; no new dependency). Each test gets its own session by loading `/` with a fresh request context, and its own rate-limit bucket by sending a unique `X-Forwarded-For` address from `198.51.100.0/24`. With `trust proxy` set to 1, the last entry is the address the limiter uses.
- In `playwright.config.js`, add to the `webServer` env only: `ADMIN_RESET_TOKEN=test-admin-token`, `RATE_LIMIT_PER_SESSION_PER_HOUR=3`, `RATE_LIMIT_PER_IP_PER_HOUR=6`. `ANTHROPIC_API_KEY` stays unset, so a request that gets past both limiters gets 502 ("not configured") without any network call. Existing specs mock the recommendation route in the browser and must stay green with these values.
- `docs/decisions.md` with the section 3 text.

| ID | Requirement the tests prove |
|---|---|
| LP1-R1 | With no session cookie, `POST /api/recommendation`, `POST /api/review` and `POST /api/reset` each get 429 and write nothing. |
| LP1-R2 | `POST /api/admin/reset` with no token or a wrong token gets 403 and leaves every row in place; a same-length wrong token also gets 403; the right token gets 200 and empties the table. Calling `requireAdmin` directly with `ADMIN_RESET_TOKEN` unset answers 503 and never calls `next`. |
| LP1-R3 | One session's fourth `POST /api/recommendation` within the hour gets 429 (limit 3 in the test env). The first three get past the limiter and answer 502. |
| LP1-R4 | One address's seventh `POST /api/recommendation` within the hour gets 429 across seven fresh sessions (limit 6). A different address in the same run is not affected. |
| LP1-R5 | Two sessions each review a scenario: `GET /api/state` returns only the caller's rows, and session A's `POST /api/reset` leaves session B's rows in place. |
| LP1-R6 | `POST /api/review` gets 400 and writes nothing for: an unknown scenario id, an outcome other than `correct` or `incorrect`, a missing or malformed recommendation, an invalid `stageAtTime`, `autoJudgment` at `learner`, `autoVerification` below `licensed`, and a `verifiedExecution` other than `confirmed` or `failed`. |

### Acceptance

1. All tests, old and new, pass in CI on the gate's pull request.
2. Fault check. Apply each change one at a time, run the full suite, revert. Each must fail at least one LP1 test, not only an old one. Commit none.

| Fault | Change |
|---|---|
| G1 | In `requireAdmin`, `const match = true;` |
| G2 | In `requireSession`, `if (false)` in place of `if (!sid)` |
| G3 | Remove `perSessionLimiter,` from the recommendation route |
| G4 | Remove `perIpLimiter,` from the recommendation route |
| G5 | `/api/state` query: `WHERE $1::text IS NOT NULL` in place of `WHERE session_id = $1` |
| G6 | `/api/reset`: `WHERE $1::text IS NOT NULL` in place of `WHERE session_id = $1` |
| G7 | `/api/review`: `if (false)` in place of the outcome check |

3. Scott and chat Claude review the test list and fault results before the go for Gate 2.

## 5. Gate 2: the /mcp fix and the input limits

Production changes, each only as described.

### Change A: overridable Anthropic host

Add an optional `LP_ANTHROPIC_BASE_URL`, default `https://api.anthropic.com`. `callAnthropic` posts to `${base}/v1/messages`. Use this name and no other: `ANTHROPIC_BASE_URL` is set by some tooling and must not be picked up by accident. Document it in `.env.example` as test-only, to stay unset on Upsun.

### Change B: remember what the server generated

- `initDb` adds a table, idempotently: `generated_recommendations (id SERIAL PRIMARY KEY, session_id TEXT NOT NULL, scenario_id INTEGER NOT NULL, recommendation JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`, and a column `decisions_log.server_generated BOOLEAN NOT NULL DEFAULT false`.
- After a successful parse, `POST /api/recommendation` inserts the parsed `{recommendation, reasoning, confidence}` for the caller's session and scenario. A failed insert does not fail the visitor's request.
- `POST /api/review` sets `server_generated` true only when the submitted `recommendation`, `reasoning` and `confidence` all equal those of the latest generated row for the same session and scenario. Otherwise false. Nothing else about review changes.
- `POST /api/reset` also deletes the caller's generated rows. `POST /api/admin/reset` truncates both tables.
- `npm run seed` writes its rows with `server_generated` true: seed text is operator-written and lives in the repo.

### Change C: /mcp withholds visitor text

In `src/mcp/data.js`, `get_decision` and `get_audit_trail` return `recommendation` only for rows with `server_generated` true. For any other row they return `recommendation: null` and `recommendationWithheld: true`. Every other field is unchanged. `/mcp` stays public (D-001).

### Change D: limits on POST /api/review

- Its own per-IP limiter, a separate instance, `RATE_LIMIT_REVIEW_PER_IP_PER_HOUR`, default 300.
- `express.json({ limit: "16kb" })` on this route.
- `recommendation.recommendation` at most 1,000 characters, `reasoning` at most 4,000, `confidence` an integer from 0 to 100. Anything else gets 400 and writes nothing.

### Change E: fixed error text to the visitor

Every 502 from `/api/state`, `/api/review`, `/api/reset`, `/api/admin/reset` and `/api/recommendation` carries a fixed message from the route, never `err.message`, Postgres text or upstream body text. The server log gets the route name and, for an upstream failure, the HTTP status only. The existing "Server is not configured with an Anthropic API key yet." message may stay, since it is fixed text.

### Change F: escape stored text in the page

`public/index.html` gets one `escapeHtml` helper, used everywhere a recommendation, reasoning or server error string goes into `innerHTML`. Scenario data defined in the page itself is not escaped.

### Change G: SESSION_SECRET fails closed

With `NODE_ENV=production`, `src/server.js` logs a fixed message and exits non-zero before listening if `SESSION_SECRET` is unset or equals `dev-secret-change-me`. Outside production, behavior is unchanged.

### Tests

A local stub for the Messages API, started on 127.0.0.1 before the web server, records every request and answers with a canned reply. The `webServer` env gains `ANTHROPIC_API_KEY=test-key-not-real` and `LP_ANTHROPIC_BASE_URL` pointing at the stub, both together. LP1-R3 and LP1-R4 keep passing with these set: past the limiters, the route now answers from the stub.

| ID | Requirement the tests prove |
|---|---|
| LP1-R7 | With `LP_ANTHROPIC_BASE_URL` unset, the resolved endpoint is `https://api.anthropic.com/v1/messages`. Prove by reading the resolved value, not by a call. |
| LP1-R8 | Extra fields in the recommendation request body (`context`, `options`, `category`, a planted instruction string) never appear in the prompt the stub receives. |
| LP1-R9 | A row reviewed with exactly the text the server generated comes out of `get_decision` and `get_audit_trail` with its recommendation. |
| LP1-R10 | A row reviewed with text the server did not generate (edited, invented, or for a scenario never requested in that session) comes out of both tools with `recommendation: null` and `recommendationWithheld: true`, and the planted string appears nowhere in the MCP response. The visitor's own `GET /api/state` still returns it. |
| LP1-R11 | Generated text from session A, submitted by session B for the same scenario, is withheld. |
| LP1-R12 | Visitor reset removes the caller's generated rows only; admin reset empties both tables. |
| LP1-R13 | `/api/review` gets 400 for a recommendation over 1,000 characters, reasoning over 4,000, a non-integer confidence, or confidence outside 0 to 100; 413 for a body over 16 KB; 429 past its own per-IP limit, set low in the test env. Reviews do not consume the recommendation route's limit. |
| LP1-R14 | When the stub answers 401 with a body containing `test-key-not-real`, and when Postgres is unreachable, every 502 body is one of the fixed messages and contains no key, upstream text or database text. |
| LP1-R15 | A recommendation and reasoning containing `<img src=x onerror=...>` render as text in the page and the audit trail: no element is created and no script runs. |
| LP1-R16 | Starting the server with `NODE_ENV=production` and `SESSION_SECRET` unset, or set to the default, exits non-zero without listening. With a real secret it starts. |

### Acceptance

1. All tests pass in CI. No test makes a call outside 127.0.0.1.
2. Fault check, same procedure as Gate 1:

| Fault | Change |
|---|---|
| G8 | `get_audit_trail` returns `row.recommendation` regardless of `server_generated` |
| G9 | `get_decision` returns `row.recommendation` regardless of `server_generated` |
| G10 | `/api/review` sets `server_generated` to true always |
| G11 | The generated-row lookup ignores `session_id` |
| G12 | Remove the reasoning length cap |
| G13 | Remove the review route's limiter |
| G14 | A 502 returns `err.message` again |
| G15 | Remove `escapeHtml` from the audit-trail reasoning |
| G16 | The production check accepts the default secret |
| G17 | Build the prompt from `{ ...scenario, ...req.body }` |

3. A diff review confirms the only production changes are A to G.
4. **Before merging, Scott confirms `SESSION_SECRET` is set on the Upsun project** (`upsun variable:get SESSION_SECRET`). Change G makes the app refuse to start without it.
5. Scott and chat Claude review before merge.

## 6. Out of scope

- Authentication on `/mcp` (D-001).
- Splitting the MCP route off the recommendation route's per-IP limiter.
- A deploy gate (D-006).
- Any change to the trust-model logic, stages or scoring.
- Installing the testing standard.

## 7. After the milestone

Chat Claude reruns the 2026-11-30 fault checks (L1 to L5) and the G faults independently against the merged code and reports to Scott.
