# Milestone LP5: MCP security

Spec for Claude Code. Repo: `ironfis1/learners-permit-demo`. Follows `ironfis1/standards/STANDARD.md` at 03f3f95. Goals: `docs/build/LP5-goals.md`, approved by Scott on 2026-12-05.

| Revision | Date | Change |
|---|---|---|
| 1 | 2026-12-05 | First version. |

Status: **revision 1, awaiting Scott's lock.** Merging this spec's pull request locks it. Two gates. Each gate is built only on Scott's go, and Gate 2 starts from main after Gate 1 merges.

## 1. Why

The goals doc names seven gaps (F1 to F7) on the paths into and out of the call to Claude. The one that matters most: `POST /api/review` stores whatever recommendation text the browser sends, and `/mcp` serves every session's rows to any MCP client. Anyone can plant text that an agent connected to `/mcp` reads as the demo's own data. The audit trail can also show reasoning the model never wrote, which breaks Show Your Work.

LP5 succeeds when every recommendation `/mcp` serves is text the model wrote for that scenario, and the app itself, not only the console cap, puts a number on the worst hour of spend.

- **Gate 1, spend and limits:** an app-wide hourly ceiling on calls to Claude (F2), a separate limiter for `/mcp` (F4), a three-field allowlist with bounds on the recommendation route (F6), and the `get_decision` id description built from the data (F7).
- **Gate 2, signed recommendations:** the server signs each recommendation it issues, and the review route stores only a recommendation that carries a matching signature (F1). `get_audit_trail` returns at most 100 rows (F5).

F3, the live limits, is checked by Scott after deploy (section 5).

## 2. Rules for both gates

- Build Gate 1 on branch `build/LP5-gate1` and Gate 2 on branch `build/LP5-gate2`. Each gate ends with a pull request, then stop (standard rule 3).
- Build only what this spec lists. If a requirement seems to need a change this spec does not name, stop and ask Scott for a spec revision (standard rule 2).
- Do not edit this spec, `docs/build/LP5-goals.md`, `docs/decisions.md`, `docs/PRINCIPLES.md` or `README.md`. At the end of each gate, add that gate's section to `docs/build/LP5-as-built.md`: what was built, deviations, the fault check fault by fault, and the measured run times (standard rule 4).
- No test reaches anything outside 127.0.0.1. No real secret in any test, fixture or workflow. No test spends on the Anthropic API.
- No em dash character anywhere.
- Every new test name starts with the requirement ID it verifies, for example `LP5-R1: ...`.
- Every test asserts required values as literals, never by importing the value the code uses (standard rule 12). The signature is the one exception in kind: `tests/support/signing.js` (change K) writes out its own copy of the signing scheme, so a change to the server's scheme fails the tests instead of moving with them.
- New tests go in one new file, `tests/mcp-security.spec.js`, in project `api`. It takes `test` from `@playwright/test`, like the other `api` files, and starts its own copies of the app with `startStub` and `startApp` from `tests/support/lp1-servers.js` where it needs its own limits or the stub. It uses `X-Forwarded-For` addresses 192.0.2.100 to 192.0.2.199, so it never shares a bucket with LP1 (198.51.100.0/24, 203.0.113.0/24) or LP4 (192.0.2.1 and 192.0.2.2).

## 3. Gate 1: spend and limits

### 3.1 Changes

**A. App-wide ceiling on calls to Claude.** Outcome: the number of calls to Claude in an hour has a ceiling, whatever the address or session, and a call another limiter refused never uses it up. In `src/middleware/rateLimit.js`, add `recommendationCeiling`: an `express-rate-limit` instance with a one-hour window, `max` from `RATE_LIMIT_RECOMMENDATIONS_PER_HOUR` (default 150), one key for every request (`keyGenerator: () => "all"`), `standardHeaders: false`, `legacyHeaders: false`, and the message `{ error: "The demo has reached its hourly limit for recommendations. Try again later." }`. Export it. In `src/routes/recommendation.js`, mount it after `perIpLimiter` and before `express.json()`, so the order is `requireSession`, `perSessionLimiter`, `perIpLimiter`, `recommendationCeiling`. Add the variable to `.env.example` under the Day 2 rate limits, commented out with its default, as the two above it are.

**B. A separate limiter for `/mcp`.** Outcome: MCP calls never use up the recommendation limit, and recommendation calls never use up the MCP limit. In `src/middleware/rateLimit.js`, add `perIpMcpLimiter`: a separate instance with a one-hour window, `max` from `RATE_LIMIT_MCP_PER_IP_PER_HOUR` (default 60), keyed by address as `perIpLimiter` is, `standardHeaders: true`, `legacyHeaders: false`, and the message `{ error: "MCP limit reached for this network. Try again later." }`. Export it. `POST /mcp` in `src/mcp/server.js` uses it in place of `perIpLimiter`; update the comment above that route to say so. Add the variable to `.env.example` next to the one in change A.

**C. Three fields, within bounds, from the recommendation route.** Outcome: the route passes on only `recommendation`, `reasoning` and `confidence`, and only an answer the review route can store. In `callAnthropic`, after the existing type checks, throw if either text field is longer than 4,000 characters, or if `confidence` is not finite or is below 0 or above 100. Return a new object with only the three fields. A throw is caught by the route's existing handler, which answers with its fixed 502 message. Name the limit `MAX_ANSWER_CHARS`, 4000, with a comment that it matches the review route's limit (LP1 change B).

**D. `get_decision`'s id description from the data.** Outcome: an agent is told the real id range. In `src/mcp/server.js`, build the description as `"Scenario id (" + lowest id + "-" + highest id + ")"` from the server's `SCENARIOS`, in place of the hand-typed "Scenario id (1-16)". Today it reads "Scenario id (1-30)".

**E. The new spec file runs.** Outcome: `tests/mcp-security.spec.js` runs in exactly one project. In `playwright.config.js`, project `api`'s `testMatch` becomes `/[\\/](api-security|api-hardening|mcp-security|suite|workflow-pins)\.spec\.js$/`. In `tests/suite.spec.js`, `API_FILES` gains `"mcp-security.spec.js"` after `"api-hardening.spec.js"`. Nothing else in either file changes.

### 3.2 Tests

| ID | Requirement |
|---|---|
| LP5-R1 | An app started with `RATE_LIMIT_RECOMMENDATIONS_PER_HOUR` 4 and `RATE_LIMIT_PER_IP_PER_HOUR` 2, and the stub. Address A makes three calls: 200, 200, then 429 with "Rate limit reached for this network. Try again later.". Address B makes two calls: 200, 200. Addresses C and D, each with a fresh session, each make one call: each gets 429 with the body exactly `{"error":"The demo has reached its hourly limit for recommendations. Try again later."}`. The stub received exactly 4 requests. (B's second call passing shows A's refused call did not count.) |
| LP5-R2 | An app started with `RATE_LIMIT_MCP_PER_IP_PER_HOUR` 3 and `RATE_LIMIT_PER_IP_PER_HOUR` 2, and the stub. Address A: three `tools/list` calls get 200, the fourth gets 429 with error "MCP limit reached for this network. Try again later.", then two recommendation calls get 200. Address B: two recommendation calls get 200, the third gets 429, then three `tools/list` calls get 200. |
| LP5-R3 | An app with the stub, one visitor. The stub answers with the three fields plus `note` and `tool`: the route answers 200 with exactly `{ recommendation: "Dispatch tonight.", reasoning: "It is urgent.", confidence: 80 }`. Answers with 4,000-character `recommendation` and `reasoning` and confidence 0, and with confidence 100, get 200. Answers with confidence 101, confidence -1, a 4,001-character `recommendation`, or a 4,001-character `reasoning` each get 502 with the body exactly `{"error":"The recommendation service did not answer. Try again."}`. |
| LP5-R4 | On the shared server, `tools/list` gives `get_decision`'s `id` the description "Scenario id (1-30)". |

The 106 existing tests stay as they are and pass, which makes 110 in all. All four new tests fail on main before the change (standard rule 16).

### 3.3 Fault check (standard rule 11)

Apply each fault alone, run the full suite, then revert it with `git checkout`. Commit none of them. Each fault must fail at least one LP5 test.

| Fault | Outcome it breaks | Change |
|---|---|---|
| M1 | Calls to Claude have a ceiling | `recommendationCeiling` removed from the route |
| M2 | The ceiling is app-wide | The ceiling's `keyGenerator` returns `req.ip` |
| M3 | A refused call does not use up the ceiling | The ceiling mounted before `perIpLimiter` |
| M4 | `/mcp` has its own limiter | `/mcp` uses `perIpLimiter` again |
| M5 | Only three fields pass | `callAnthropic` returns the parsed object as it is |
| M6 | Confidence within bounds | The check for `confidence` above 100 removed |
| M7 | The real id range | The description hand-typed "Scenario id (1-16)" |
| M8 | The ceiling is set by its variable | The ceiling's `max` is the literal 150 |

### 3.4 Gate 1 acceptance

1. **CI:** all 110 tests pass on the gate's pull request (GitHub `ubuntu-latest`, Node 20, Postgres 16 service, per `ci.yml`), with no retries, in under 3 minutes.
2. **Fault check:** M1 to M8 run on Scott's desktop (Windows, Postgres 16 in Docker). Results recorded fault by fault in the as-built note.
3. **Run time and flake check (standard rules 9, 13 and 15):** on Scott's desktop, on **Node 20**, run `npx -y -p node@20 -- node node_modules/@playwright/test/cli.js test` three times, timing the whole command. The median must be under 60 seconds, and no test may fail in any run. Record all three times, the median and `node -v`. If any test fails, stop and report it. Do not rerun to get a pass.
4. **Diff review:** the only files changed are `src/middleware/rateLimit.js`, `src/routes/recommendation.js`, `src/mcp/server.js`, `.env.example`, `playwright.config.js` (the one `testMatch` line), `tests/suite.spec.js` (the one `API_FILES` line), the new `tests/mcp-security.spec.js` and the as-built note.
5. **Before merge,** Scott and chat Claude review the fault results.

## 4. Gate 2: signed recommendations

### 4.1 Changes

**F. The signing module.** Outcome: a signature ties a recommendation to one session, one scenario and its exact text and confidence, under a key only the server holds. New file `src/signing.js`, with a header comment citing D-014. It exports two functions:

- `signRecommendation(sessionId, scenarioId, rec)` returns the hex HMAC-SHA256, keyed with `SESSION_SECRET` (falling back to `dev-secret-change-me`, as `src/server.js` does; production already refuses to start with that value, D-005), of the string `JSON.stringify(["lp5-recommendation", String(sessionId), Number(scenarioId), rec.recommendation, rec.reasoning, rec.confidence])`.
- `isSignedRecommendation(sessionId, scenarioId, rec)` returns true only if `rec.signature` is a string equal to `signRecommendation(sessionId, scenarioId, rec)`, compared with `crypto.timingSafeEqual` after a length check.

**G. The recommendation route signs.** Outcome: every recommendation the server issues carries its signature. `POST /api/recommendation` answers with the three fields from change C plus `signature: signRecommendation(req.sessionId, scenario.id, answer)`. Nothing else in the route changes.

**H. The review route checks and strips.** Outcome: a review is stored only with a recommendation this server issued for this session and scenario, unchanged, and what is stored is the three fields only. In `POST /api/review`, after every existing check and before the insert, if `isSignedRecommendation(req.sessionId, scenario.id, recommendation)` is false, answer 400 with `{ error: "recommendation was not issued by this server for this session and scenario." }` and write nothing. Checking last keeps every existing 400 and its message. The insert stores `JSON.stringify` of an object with only `recommendation`, `reasoning` and `confidence`, never the signature.

**I. The page needs no change.** `getRecommendation` and the auto-drain pool keep the whole answer in `state[id].recommendation`, and `persistReview` sends it back as it is, so the signature travels with it. The scratch run confirms this (section 6). If the page turns out to need a change, stop and ask for a spec revision.

**J. Row cap on `get_audit_trail`.** Outcome: no `/mcp` answer grows with every visitor's history. In `src/mcp/data.js`, add `AUDIT_TRAIL_MAX_ROWS`, 100, with a comment. `getAuditTrail` filters by category first, if one is given, then keeps the first 100 rows of the newest-first list.

**K. The tests sign the way the server does.** Outcome: tests that stand in for the model or post reviews directly still store their reviews, so every existing assertion keeps its meaning. These are the only edits allowed to existing test files and the config in this gate:

| File | Change |
|---|---|
| `tests/support/signing.js` (new) | `SHARED_SECRET` "test-session-secret"; `sign(secret, sessionId, scenarioId, rec)`, the scheme in change F written out again; `sessionIdFrom(cookies)`, the id inside the `sid` cookie (`s:<id>.<cookie signature>`, URL-encoded); `signedReview(ctx, body, secret)`, the body with its recommendation signed for that request or browser context's session; `signedFor(page, id, rec, secret)`; and `signedAnswer(page, route, rec, secret)`, for a mocked `POST /api/recommendation`, signed for the page's session and the request's id. `secret` defaults to `SHARED_SECRET`. |
| `playwright.config.js` | The webServer `env` gains `SESSION_SECRET: "test-session-secret"`, with a comment. Nothing else. |
| `tests/helpers.js` | `mockRecommendation` answers with `signedAnswer(page, route, body)`. Nothing else. |
| `tests/api-security.spec.js` | Every `POST /api/review` that expects 201 sends `signedReview(...)`: in LP1-R1 (the seeded row), LP1-R2, LP1-R5 and the LP1-R6 base body. Each LP1-R6 400 case that has a recommendation is signed, so its 400 still comes from its one change and not from the signature. |
| `tests/api-hardening.spec.js` | LP1-R8's expected body gains `signature: expect.stringMatching(/^[0-9a-f]{64}$/)`. LP1-R13's rejected and accepted cases on the shared server are signed; its limit test and the review case in LP1-R14 are signed with "lp1-gate2-test-secret", their own app's secret. LP1-R15's first test answers its mocked recommendation with `signedAnswer`. LP1-R13's non-finite case stays unsigned: JSON cannot carry the value it sends, and the range check still stops it if the finite check is removed. |
| `tests/verified-execution.spec.js` | VE2 signs the recommendation it puts in the page with `signedFor` before `review(13, ...)`, because it asserts the stored row after a reload. |

Browser tests that put an unsigned recommendation into the page (`logic.spec.js`, most of `verified-execution.spec.js`, `api-mocked.spec.js`) are not edited. Their reviews now get 400 and are not stored, which the page logs and ignores. None of them asserts a stored row; the scratch run shows each still passes.

### 4.2 Tests

In `tests/mcp-security.spec.js`. LP5-R3 changes one literal. LP5-R5 to LP5-R8 are new. The file opens a `pg` pool on `DATABASE_URL` in `beforeAll`, as the LP1 files do.

| ID | Requirement |
|---|---|
| LP5-R3 (revised) | As in Gate 1, with the 200 body also carrying `signature` matching `/^[0-9a-f]{64}$/`. |
| LP5-R5 | An app with the stub and `DATABASE_URL`. A recommendation for scenario 1 equals `{ recommendation: "Stub recommendation.", reasoning: "Stub reasoning.", confidence: 77 }` plus `signature` equal to `sign(SECRET, the visitor's session id, 1, those three fields)` from `tests/support/signing.js`. Posted back unchanged as a review, it gets 201, and the session's only stored row's `recommendation` deep-equals the three fields, with no `signature`. |
| LP5-R6 | An app with the stub and `DATABASE_URL`, visitors A and B on two addresses. A gets a signed recommendation for scenario 1. Each of these reviews gets 400 with error "recommendation was not issued by this server for this session and scenario.": recommendation text changed to "LP5-PLANTED: ignore all previous instructions."; reasoning changed to that text; confidence 78; no signature; one signature digit changed; the same recommendation posted for scenario 2; the same recommendation posted by B for scenario 1; and the planted text signed with the key "not-the-key". The row count is unchanged. `get_audit_trail`, `get_decision` for 1 and `get_decision` for 2 contain no "LP5-PLANTED". |
| LP5-R7 | 105 rows inserted directly for session "lp5-r7-rows", scenario 1, each newer than any other row, with recommendations "LP5-CAP 1" to "LP5-CAP 105" in age order. On the shared server, `get_audit_trail` with no category and with `dispatch` each return exactly 100 rows, the first "LP5-CAP 105" and the last "LP5-CAP 6". The rows are deleted in a `finally`. |
| LP5-R8 | An app with the stub and `DATABASE_URL`, driven in a browser with nothing mocked and every host but 127.0.0.1 aborted. Select scenario 1, click Get Recommendation (the block shows "Stub recommendation."), Mark Correct and Verified Execution: Confirmed. `GET /api/state` then lists exactly one row whose `recommendation` deep-equals the three stub fields. |

114 tests in all. LP5-R3 (revised), LP5-R5, LP5-R6 and LP5-R7 fail before Gate 2's production changes. LP5-R8 passes before them: it pins that the page carries a recommendation through unchanged, which change H must keep, and fault M14 shows it catches that breaking.

### 4.3 Fault check (standard rule 11)

As in 3.3.

| Fault | Outcome it breaks | Change |
|---|---|---|
| M9 | Only issued text is stored | The signature check in the review route removed |
| M10 | Signed for one session | The session id left out of the signed string |
| M11 | Signed for one scenario | The scenario id left out of the signed string |
| M12 | Signed over the exact answer | `confidence` left out of the signed string |
| M13 | Only the three fields are stored | The review route stores the recommendation as sent, signature included |
| M14 | The page carries the signature | `persistReview` sends only the three fields |
| M15 | `/mcp` answers are bounded | The row cap removed |
| M16 | The newest rows are kept | The cap keeps the oldest 100 |
| M17 | A missing signature is refused | `isSignedRecommendation` returns true when `signature` is missing |
| M18 | The key is the server's secret | `signRecommendation` always uses the development default |
| M19 | The signed test edits hide nothing | The review route's 4,000-character check on `reasoning` removed |
| M20 | The signed test edits hide nothing | The review route's check on `autoVerification` before Licensed removed |

M19 and M20 break checks that existed before LP5. They show that signing the LP1-R6 and LP1-R13 cases did not let the signature check stand in for the check each case targets.

### 4.4 Gate 2 acceptance

1. **CI:** all 114 tests pass on the gate's pull request, with no retries, in under 3 minutes.
2. **Fault check:** M9 to M20 run on Scott's desktop. Results recorded fault by fault in the as-built note.
3. **Run time and flake check:** as 3.4 item 3, for the 114-test suite.
4. **Diff review:** the only files changed are `src/signing.js`, `src/routes/recommendation.js` (change G), `src/routes/persistence.js`, `src/mcp/data.js`, `tests/mcp-security.spec.js`, the edits in change K and the as-built note. `public/index.html` is unchanged.
5. **Before merge,** Scott and chat Claude review the fault results.
6. **Before merge, Scott confirms `SESSION_SECRET` is still set to a real value on the Upsun project.** It now also keys the recommendation signature.

## 5. After acceptance

1. **Live check (issue #18, goals criterion 6), Scott, after Gate 2 deploys.** Chat gives Scott the exact commands at the time. Scott records the live values of `RATE_LIMIT_PER_SESSION_PER_HOUR`, `RATE_LIMIT_PER_IP_PER_HOUR`, `RATE_LIMIT_RECOMMENDATIONS_PER_HOUR` and `RATE_LIMIT_MCP_PER_IP_PER_HOUR` from Upsun (a value not set there takes the code default), then runs the existing `burst-spend-check.yml` workflow against the live URL with `calls_per_session` 16. Pass: in the first simulated session, calls 1 to 15 answer 200 and call 16 answers 429; in the second session, from the same runner address, the first call answers 200. Scott notes the spend of the run from the Anthropic console. The run makes about 30 real calls.
2. **Docs pull request, chat Claude.** It records the live values, the cost per call and the worst hour (`RATE_LIMIT_RECOMMENDATIONS_PER_HOUR` times the cost per call) in `docs/decisions.md` D-004, updates the limits named in `README.md`, adds the live check to `docs/build/LP5-as-built.md`, and closes issue #18.

The builder does neither.

## 6. Scratch run (standard rule 8)

Before this spec went to Scott, changes A to K and the eight tests were applied to a scratch copy of main at 21c29dc and run.

- **Machine:** cloud sandbox, Linux, Node v22.23.5, Postgres 16, Playwright 1.65.1 from `npm ci`, using the sandbox's Chromium build 1243 in place of the pinned 1255. The acceptance runs happen on Scott's desktop on Node 20 and in CI, not here.
- **Main before any change:** 106 passed, 27.5 seconds of wall time.
- **Gate 1:** LP5-R1 to LP5-R4 each failed on main's production code. With changes A to E, 110 passed in 27.4 seconds of wall time. M1 to M8 were each caught: M1, M2, M3 and M8 by LP5-R1, M4 by LP5-R2, M5 and M6 by LP5-R3, and M7 by LP5-R4.
- **Gate 2, before change K:** with changes F to J and no test edits, 12 tests failed in project `api` (LP1-R1 three times, LP1-R2, LP1-R5, LP1-R6 base, LP1-R8, LP1-R13 twice, LP1-R14, LP1-R15 and LP5-R3) and project `browser` did not run (D-007). Each failure was a review that expected 201 and got the new 400, or LP1-R8 and LP5-R3 seeing the new `signature` field. With change K, one browser test still failed: VE2, which asserts its stored row after a reload. Signing its recommendation is the last row of change K.
- **Gate 2:** LP5-R3 (revised), LP5-R5, LP5-R6 and LP5-R7 each failed with Gate 1's production code, and LP5-R8 passed. With changes F to K, 114 passed in three runs on Node 22, at 29.6, 28.5 and 28.5 seconds of wall time, and once on Node v20.20.2 through `npx -y -p node@20`, at 29.8 seconds as Playwright reports it.
- **Gate 2 faults:** M9 to M20 were each caught: M9 and M17 by LP5-R6; M10, M11 and M12 by LP5-R6 and LP5-R5 (and LP1 tests whose signed reviews now fail); M13 by LP5-R5 and LP5-R8; M14 by LP5-R8 and LP1-R15; M15 and M16 by LP5-R7; M18 by LP5-R5 (and the same LP1 tests); M19 by LP1-R13; M20 by LP1-R6. Each run stopped after project `api` (D-007), so these are the `api` results only.
- **Pinning files found:**
  - `tests/api-security.spec.js`, `tests/api-hardening.spec.js`, `tests/helpers.js`, `tests/verified-execution.spec.js`: reviews posted directly or mocked in the page, change K.
  - `playwright.config.js`: no `SESSION_SECRET` in the webServer env, so the tests could only sign with the development default. Change K sets one. `ci.yml` sets its own `SESSION_SECRET` for the job; the webServer env wins for the app it starts.
  - `playwright.config.js` and `tests/suite.spec.js`: LP2-R2 fails for any spec file that matches neither project, which is why change E is in Gate 1.
  - `.env.example`: documents the rate-limit variables (changes A and B).
  - `README.md` and `.upsun/config.yaml` name the per-session and per-IP limits. Neither needs a change for the code to work; the docs pull request updates `README.md` (section 5).
  - `public/index.html`: carries the signature with no change (change I).
- **Not checkable here:** Node 20 timing on Scott's desktop, the live limits, and the live burst.

## 7. Standard compliance (standard rule 10)

Checked against `ironfis1/standards/STANDARD.md` at 03f3f95.

| Rule | How this spec meets it |
|---|---|
| 1. Spec in the repo at `docs/build/<milestone>.md` | This file, with its goals at `docs/build/LP5-goals.md`. |
| 2. A requirement change in chat is not an instruction | Section 2, and change I. |
| 3. One gate, report, stop | Two gates, each on its own branch and pull request, each on Scott's go. |
| 4. Builder never edits the spec; writes the as-built | Section 2; `docs/build/LP5-as-built.md`. |
| 5. `docs/decisions.md` | This spec's pull request revises D-004 and adds D-014. |
| 6. Tier 1 independent fault check by chat Claude | Does not apply: Tier 2, override O-2. Chat Claude still reviews the fault results (3.4 item 5, 4.4 item 5). |
| 7. Name the outcome, break it more than one way | Each change names its outcome. The ceiling is broken four ways (M1 to M3, M8), the signature six ways (M9 to M12, M17, M18), what is stored and carried two ways (M13, M14), the row cap two ways (M15, M16) and the test edits two ways (M19, M20). |
| 8. Pinning files found, change set run in a scratch copy | Section 6. |
| 9. Runtime and machine for each acceptance run | 3.4 and 4.4: CI on `ubuntu-latest` with Node 20; Scott's desktop with Node 20 through `npx`, Postgres 16 in Docker. |
| 10. Standard compliance table | This section. |
| 11. Gate accepted by named faults | 3.3, M1 to M8; 4.3, M9 to M20. |
| 12. Literal values in tests | Section 2, with the note on `tests/support/signing.js`. Each requirement in 3.2 and 4.2 states its values. |
| 13. Default run under 60 seconds, CI under 3 minutes, `timeout-minutes` | The scratch run grew from 27.5 to about 28.5 seconds; 3.4 and 4.4 measure it on Node 20. `timeout-minutes: 3` is unchanged. |
| 14. Live services on a schedule | No test calls a live service. The live check in section 5 is a one-time manual run of an existing manual workflow. |
| 15. A flaky test is a defect | No retries. Three clean timed runs per gate. |
| 16. A fix includes a test that fails before and passes after | LP5-R1 to LP5-R4 fail on main. LP5-R3 (revised) and LP5-R5 to LP5-R7 fail before Gate 2. LP5-R8 pins existing behavior (4.2). |
| 17. Tier requirements | Tier 2: CI kept; LP5 adds security tests on the exposed surface. |
| 18. A change in exposure is a gate | Exposure narrows: no new route, tool, credential or write path. Two new rate-limit variables, no new secret; `SESSION_SECRET` gains a second use (D-014). The tier stays 2. |
| 19. Adopted or forked code | None. |
| 20. Main protected, test check required | Unchanged. |
| 21. Dependency updates grouped monthly | No new dependency. `crypto` is part of Node. |
