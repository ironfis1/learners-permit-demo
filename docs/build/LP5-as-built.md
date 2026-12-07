# LP5 as built

Builder's record of what was built against `docs/build/LP5.md` and how it deviates (standard rule 4).

## Gate 1: spend and limits

Branch `build/LP5-gate1`, from main at e931c76.

### What was built

- **A.** `recommendationCeiling` in `src/middleware/rateLimit.js`: one-hour window, `RATE_LIMIT_RECOMMENDATIONS_PER_HOUR` (default 150), one key for every request, mounted on `POST /api/recommendation` after `perIpLimiter`; variable added to `.env.example`.
- **B.** `perIpMcpLimiter` in `src/middleware/rateLimit.js`: one-hour window, `RATE_LIMIT_MCP_PER_IP_PER_HOUR` (default 60), keyed by address; `POST /mcp` uses it in place of `perIpLimiter`; variable added to `.env.example`.
- **C.** `callAnthropic` throws on a text field over `MAX_ANSWER_CHARS` (4000) or a confidence that is not finite or outside 0 to 100, and returns only `recommendation`, `reasoning` and `confidence`.
- **D.** `get_decision`'s id description is built from `SCENARIOS`: "Scenario id (1-30)".
- **E.** `mcp-security` added to project `api`'s `testMatch` in `playwright.config.js` and to `API_FILES` in `tests/suite.spec.js`.
- **LP5-R1.** The ceiling stops calls from every address and session, and a call the per-IP limiter refused does not count.
- **LP5-R2.** `/mcp` and the recommendation route each use up only their own limit.
- **LP5-R3.** The route passes on only the three fields, accepts the bounds and answers the fixed 502 one past them.
- **LP5-R4.** `tools/list` gives `get_decision`'s id the description "Scenario id (1-30)".

### Deviations

None.

### Rule 16

With main's src, and only the new test file and the two config lines in place, all four LP5 tests failed:

- LP5-R1: address C got 200 instead of 429.
- LP5-R2: A's third `tools/list` got the per-IP 429.
- LP5-R3: the extra `note` and `tool` fields were passed through.
- LP5-R4: the description read "Scenario id (1-16)".

### Full runs

On Scott's desktop, Windows, Node v26.13.0, Postgres 16 in Docker, `npx playwright test`.

| Run | Result | Time |
|---|---|---|
| 1 | 109 passed, 1 failed (H1, 2 audit rows instead of 1) | 27.6 s (28.6 s for the whole command) |
| 2 | 110 passed, 0 failed | 21.6 s (22.6 s for the whole command) |

**Note on H1:** A race in the test setup, already on main at e931c76. resetState does not wait for the page's first GET /api/state, and a late response adds the reviewed row to the audit log a second time. Chat reproduced it on main with /api/state held back 700 ms. Not caused by Gate 1. It gets its own fix (standard rule 15).

### Desktop acceptance (3.4 items 2 and 3)

On Scott's desktop, Windows, Node v20.20.2 (`npx -y -p node@20 -- node -v`), Postgres 16 in Docker, at 0922263, git status clean before every run. Every suite run with `npx -y -p node@20 -- node node_modules/@playwright/test/cli.js test`.

**Timing and flake check (3.4 item 3).** Each whole command timed with bash `time`.

| Run | Result | Whole command | Playwright-reported |
|---|---|---|---|
| 1 | 110 passed, 0 failed | 25.861 s | 24.4 s |
| 2 | 110 passed, 0 failed | 25.281 s | 24.0 s |
| 3 | 110 passed, 0 failed | 23.520 s | 22.2 s |
| Median | | 25.281 s | 24.0 s |

**Fault check (3.4 item 2).** Each fault applied alone to a clean tree, full suite run, then `git checkout HEAD -- .`. Nothing committed. A failure in project `api` stops project `browser` (D-007), so 56 tests did not run each time.

| Fault | Change | Passed | Failed | Did not run | Caught by |
|---|---|---|---|---|---|
| M1 | Deleted `recommendationCeiling,` from the `router.post` middleware list in `src/routes/recommendation.js` | 53 | 1 | 56 | LP5-R1 |
| M2 | `keyGenerator: () => "all",` became `keyGenerator: (req) => req.ip,` in `src/middleware/rateLimit.js` | 53 | 1 | 56 | LP5-R1 |
| M3 | Swapped the lines so `recommendationCeiling,` comes before `perIpLimiter,` in `src/routes/recommendation.js` | 53 | 1 | 56 | LP5-R1 |
| M4 | `const { perIpMcpLimiter } = require(...)` became `const { perIpLimiter: perIpMcpLimiter } = require(...)` in `src/mcp/server.js` | 53 | 1 | 56 | LP5-R2 |
| M5 | `callAnthropic`'s final `return { recommendation, reasoning, confidence }` block became `return parsed;` | 53 | 1 | 56 | LP5-R3 |
| M6 | `\|\| parsed.confidence > 100) {` became `) {` in `callAnthropic` | 53 | 1 | 56 | LP5-R3 |
| M7 | `.describe(SCENARIO_ID_DESCRIPTION)` became `.describe("Scenario id (1-16)")` in `src/mcp/server.js` | 53 | 1 | 56 | LP5-R4 |
| M8 | `max: Number(process.env.RATE_LIMIT_RECOMMENDATIONS_PER_HOUR \|\| 150),` became `max: 150,` in `src/middleware/rateLimit.js` | 53 | 1 | 56 | LP5-R1 |

Every fault was caught by the expected test and by no other.

### Open

- 3.4 item 2: fault check M1 to M8 on the desktop. Done, see Desktop acceptance above.
- 3.4 item 3: three timed Node 20 runs. Done, see Desktop acceptance above.

## Gate 2: signed recommendations

Branch `build/LP5-gate2`, from main at 44f21e4.

### What was built

- **F.** New `src/signing.js` (header cites D-014): `signRecommendation` returns the hex HMAC-SHA256, keyed with `SESSION_SECRET` (falling back to `dev-secret-change-me`), of `JSON.stringify(["lp5-recommendation", String(sessionId), Number(scenarioId), rec.recommendation, rec.reasoning, rec.confidence])`. `isSignedRecommendation` is true only if `rec.signature` is a string equal to that, compared with `crypto.timingSafeEqual` after a length check. The key is read at call time.
- **G.** `POST /api/recommendation` answers with the three fields plus `signature: signRecommendation(req.sessionId, scenario.id, answer)`.
- **H.** `POST /api/review` checks the signature after every existing check and before the insert, answers 400 with "recommendation was not issued by this server for this session and scenario." and writes nothing. The insert stores only `recommendation`, `reasoning` and `confidence`.
- **I.** `public/index.html` unchanged. LP5-R8 passes with the page as it is.
- **J.** `AUDIT_TRAIL_MAX_ROWS` (100) in `src/mcp/data.js`. `getAuditTrail` filters by category first, then keeps the first 100 rows of the newest-first list.
- **K.** New `tests/support/signing.js` (`SHARED_SECRET`, `sign`, `sessionIdFrom`, `signedReview`, `signedFor`, `signedAnswer`); `SESSION_SECRET: "test-session-secret"` in the webServer env; `mockRecommendation` answers with `signedAnswer`; the signed reviews in `api-security.spec.js` (LP1-R1 seeded row, LP1-R2, LP1-R5, LP1-R6 base body and every LP1-R6 400 case with a recommendation); in `api-hardening.spec.js` LP1-R8's `signature` matcher, LP1-R13's shared-server cases signed with the shared secret, its limit test and LP1-R14's review case signed with "lp1-gate2-test-secret", LP1-R15's first test answered with `signedAnswer`, and LP1-R13's non-finite case left unsigned; VE2 signs its recommendation with `signedFor`.
- **Tests.** LP5-R3 revised (every 200 body also carries `signature` matching `/^[0-9a-f]{64}$/`); LP5-R5 to LP5-R8 added. `tests/mcp-security.spec.js` opens a `pg` pool on `DATABASE_URL` in `beforeAll` and closes it in `afterAll`.

### Deviations

None from the change list. Points of reading, recorded so the reviewer can check them:

1. **LP1-R13's 413 case is signed.** Change K says LP1-R13's rejected cases on the shared server are signed; the 413 body-size case is one of them, so it is signed too. Its body is still over 16 KB, so its 413 still comes from the size limit.
2. **Require lines.** Each edited test file gains the one `require` of `tests/support/signing.js` that its signed calls need.
3. **LP5-R3's title** now ends "within bounds, plus a signature" in place of "and only within bounds". Its ID and its assertions otherwise are as Gate 1 wrote them.
4. **LP5-R7's timestamps.** The 105 rows are written with `reviewed_at` one second apart, starting after the later of `now()` and the newest existing row, so each is newer than any other row.
5. **LP5-R8's selection.** Scenario 1 is selected with the page's own `selectDecision(1)`, as LP1-R15 does.

### Rule 16

With the Gate 2 tests and change K in place but main's src (44f21e4), `npx playwright test tests/mcp-security.spec.js --project api --no-deps`: 4 failed, 4 passed.

- **LP5-R3 failed:** the 200 body had no `signature`.
- **LP5-R5 failed:** the recommendation had no `signature`, so it did not equal the three fields plus `sign(SECRET, session, 1, fields)`.
- **LP5-R6 failed:** A's recommendation had no `signature` (its first check, that the issued recommendation carries one, received `undefined`), so no planted review was posted.
- **LP5-R7 failed:** `get_audit_trail` returned 110 rows (the 105 inserted plus 5 already in the table), not 100.
- **LP5-R8 passed,** as required: it pins existing behavior.
- LP5-R1, LP5-R2 and LP5-R4 passed, as expected.

Then the src changes F, G, H and J were added.

### Full run

On Scott's desktop, Windows, Node v26.13.0 (`node -v`), Postgres 16 in Docker, `npx playwright test`, run once.

| Result | Playwright-reported | Whole command |
|---|---|---|
| 114 passed, 0 failed | 26.3 s | 27.4 s |

### Diff review (4.4 item 4)

Changed: `src/signing.js` (new), `src/routes/recommendation.js`, `src/routes/persistence.js`, `src/mcp/data.js`, `tests/mcp-security.spec.js`, the change K files (`tests/support/signing.js` new, `playwright.config.js`, `tests/helpers.js`, `tests/api-security.spec.js`, `tests/api-hardening.spec.js`, `tests/verified-execution.spec.js`) and this note. `public/index.html` is unchanged.

### Desktop acceptance (4.4 items 2, 3 and 6)

On Scott's desktop, Windows, Node v20.20.2 (`npx -y -p node@20 -- node -v`), Postgres 16 in Docker, at d095678, git status clean before every run. Every suite run with `npx -y -p node@20 -- node node_modules/@playwright/test/cli.js test`.

**Timing and flake check (4.4 item 3).** Each whole command timed with bash `time`.

| Run | Result | Whole command | Playwright-reported |
|---|---|---|---|
| 1 | 114 passed, 0 failed | 29.170 s | 27.7 s |
| 2 | 114 passed, 0 failed | 29.070 s | 27.9 s |
| 3 | 114 passed, 0 failed | 28.670 s | 27.4 s |
| Median | | 29.070 s | 27.7 s |

**Fault check (4.4 item 2).** Each fault applied alone to a clean tree, full suite run, then `git checkout HEAD -- .`. Nothing committed. A failure in project `api` stops project `browser` (D-007), so 56 tests did not run each time.

| Fault | Change | Passed | Failed | Did not run | Caught by |
|---|---|---|---|---|---|
| M9 | Deleted the three-line `if (!isSignedRecommendation(req.sessionId, scenario.id, recommendation)) {` block that returns the "not issued" 400 in `src/routes/persistence.js` | 57 | 1 | 56 | LP5-R6 |
| M10 | Deleted `String(sessionId),` from the payload array in `src/signing.js` | 46 | 12 | 56 | LP5-R5, LP5-R6, LP1-R1 (3), LP1-R2, LP1-R5, LP1-R6, LP1-R13 (2), LP1-R14, LP1-R15 |
| M11 | Deleted `Number(scenarioId),` from the payload array in `src/signing.js` | 46 | 12 | 56 | LP5-R5, LP5-R6, LP1-R1 (3), LP1-R2, LP1-R5, LP1-R6, LP1-R13 (2), LP1-R14, LP1-R15 |
| M12 | Deleted `rec.confidence,` from the payload array in `src/signing.js` | 46 | 12 | 56 | LP5-R5, LP5-R6, LP1-R1 (3), LP1-R2, LP1-R5, LP1-R6, LP1-R13 (2), LP1-R14, LP1-R15 |
| M13 | `JSON.stringify(storedRecommendation)` became `JSON.stringify(recommendation)` in `src/routes/persistence.js` | 56 | 2 | 56 | LP5-R5, LP5-R8 |
| M14 | In `persistReview` in `public/index.html`, `recommendation: st.recommendation, stageAtTime,` became `recommendation: {recommendation: st.recommendation.recommendation, reasoning: st.recommendation.reasoning, confidence: st.recommendation.confidence}, stageAtTime,` | 56 | 2 | 56 | LP1-R15, LP5-R8 |
| M15 | `filtered.slice(0, AUDIT_TRAIL_MAX_ROWS).map(` became `filtered.map(` in `src/mcp/data.js` | 57 | 1 | 56 | LP5-R7 |
| M16 | `filtered.slice(0, AUDIT_TRAIL_MAX_ROWS).map(` became `filtered.slice(-AUDIT_TRAIL_MAX_ROWS).map(` in `src/mcp/data.js` | 57 | 1 | 56 | LP5-R7 |
| M17 | `if (!rec \|\| typeof rec.signature !== "string") return false;` became `if (!rec) return false;` and `if (rec.signature === undefined) return true;` in `src/signing.js` | 57 | 1 | 56 | LP5-R6 |
| M18 | `return process.env.SESSION_SECRET \|\| DEV_SESSION_SECRET;` became `return DEV_SESSION_SECRET;` in `src/signing.js` | 47 | 11 | 56 | LP5-R5, LP1-R1 (3), LP1-R2, LP1-R5, LP1-R6, LP1-R13 (2), LP1-R14, LP1-R15 |
| M19 | `if (recommendation.reasoning.length > MAX_REASONING_CHARS) {` became `if (false) {` in `src/routes/persistence.js` | 57 | 1 | 56 | LP1-R13 |
| M20 | `if (autoVerification && stageAtTime !== "licensed" && stageAtTime !== "revoked") {` became `if (false) {` in `src/routes/persistence.js` | 56 | 2 | 56 | LP1-R6 (2) |

Every fault gave the expected failed count and was caught by each of its expected tests.

**SESSION_SECRET on Upsun (4.4 item 6).** `upsun variable:list -p rrshddwezjuei -e main` lists `env:SESSION_SECRET` at project level, marked sensitive (value hidden). Its value was not printed or fetched. The live URL from `upsun environment:url -p rrshddwezjuei -e main --primary --pipe` answered a GET with 200. Production refuses to start with `SESSION_SECRET` unset or the development default (D-005), so it is set to a real value. Nothing on Upsun was changed.

### Open

- 4.4 item 2: fault check M9 to M20 on Scott's desktop. Done, see Desktop acceptance above.
- 4.4 item 3: three timed Node 20 runs of the 114-test suite on Scott's desktop. Done, see Desktop acceptance above.
- 4.4 item 6: Scott confirms `SESSION_SECRET` is still set to a real value on the Upsun project. Done, see Desktop acceptance above.

## Live check (section 5 item 1, issue #18)

Run by Scott on 2026-12-06 after Gate 2 deployed (main 590f0c4), recorded by chat Claude.

**Live values.** From `upsun variable:list -p rrshddwezjuei -e main`: `RATE_LIMIT_PER_SESSION_PER_HOUR` 100 at environment level, `RATE_LIMIT_PER_IP_PER_HOUR` 100 at project level. `RATE_LIMIT_RECOMMENDATIONS_PER_HOUR` and `RATE_LIMIT_MCP_PER_IP_PER_HOUR` are not set, so the code defaults apply: 150 and 60. Scott chose to keep 100 and 100 (D-004).

**Deviation from section 5.** The spec sized the check for 15 per session and 30 per IP: 16 calls per session, about 30 real calls. With both live limits at 100, that run could not reach either limit, so the check was resized to `calls_per_session` 101, about 100 real calls. Because both limits are 100, the second session from the same address cannot get a 200, so the spec's pass line "the first call answers 200" became "the first call answers 429".

**Run.** `burst-spend-check.yml` against `https://main-bvxea6i-rrshddwezjuei.us-3.platformsh.site` with `calls_per_session` 101, run 47718528082, 2026-12-06 23:50 to 23:59 UTC, success.

| Session | Calls | Result |
|---|---|---|
| Visitor A | 1 to 100 | 200, `ratelimit-limit: 100`, `ratelimit-remaining` 99 down to 0 |
| Visitor A | 101 | 429 |
| Visitor B (same runner address, new session) | 1 to 101 | 429, `ratelimit-remaining: 0` |

Totals in the log: 100 answers of 200 and 102 of 429, as expected.

**What it proves.** One address gets 100 calls in an hour and no more, and a new session from that address does not reset it: the per-IP limit holds on live. Visitor A's 100 answers of 200 also show the live per-session limit is not the 15 in `.upsun/config.yaml`; the environment variable wins. It does not show the per-session limit on its own, because at 100 and 100 both limits engage on the same call and the run logs status and headers, not the 429 body. The per-session limit is a convenience (D-004) and is covered by the suite. The app-wide ceiling was not reached (100 of 150).

**Spend.** $0.33 in the Anthropic console for the run, about $0.0033 per call. Worst hour at the ceiling: 150 calls, about $0.50 (D-004).

