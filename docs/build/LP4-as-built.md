# LP4 as-built

## Gate 1 (branch `build/LP4-gate1`, 2026-12-04, spec revision 1)

### What was built

- **A:** `src/routes/recommendation.js` gains `FIELD_OPERATIONS` with the spec's four strings and `PROMPT_FRAMES` with `dispatch`, `invoice`, `refund` and `escalation` each set to it. `buildPrompt` reads `PROMPT_FRAMES[scenario.category]` and puts `role`, `language`, `reasoning` and `voice` where the four fixed phrases stood. A category with no frame throws inside the route's existing `try`, so the route answers with its fixed 502 message. `buildPrompt` is exported next to `anthropicEndpoint`.
- **B:** `src/mcp/server.js` builds `CATEGORY_LIST` from `VALID_CATEGORIES` joined with " | ". `get_permit_status` describes `category` with it, and `get_audit_trail` with "Optional: " followed by it.
- **C:** project `browser`'s `testMatch` gains `categories`; `BROWSER_FILES` in `tests/suite.spec.js` gains `"categories.spec.js"`.
- **Tests:** new `tests/categories.spec.js`, LP4-R1 to LP4-R3, one test each, taking `test` from `./support/test` and using `X-Forwarded-For` addresses 192.0.2.1 and 192.0.2.2. 103 tests in all.
- **Prompt capture:** before change A, `buildPrompt` was called on all 23 scenarios by compiling main's `recommendation.js` with a temporary export in a scratch script (the repo file was not edited). After change A, all 23 prompts are byte-identical to the captured ones. LP4-R2's literal is the scenario 1 prompt from that capture.

### Deviations and notes

1. **Built on Scott's laptop (SAR-Laptop), not his desktop.** It has no Docker and no Postgres, so the full suite could not run here. Acceptance items 2 and 3 are only partly met: see "Fault check" and "Open".
2. **Fault check against the LP4 file only.** Each fault was run against `tests/categories.spec.js` alone (`--project browser --no-deps`), on Node v24.23.0, with no `DATABASE_URL`. LP4-R1 to LP4-R3 need no database: the page's constants load even when `GET /api/state` answers 502, and `tools/list` reads no rows. The existing tests the spec's scratch run also saw fail (B3 for K7) need a database and were not run.
3. **LP4-R1 compares scenario by scenario first,** so a failure names the index that differs, then compares the whole arrays.
4. **Before the change (standard rule 16):** with main's `recommendation.js`, LP4-R2 failed (`buildPrompt` is not exported) and LP4-R1 and LP4-R3 passed.

### Fault check (3.4 item 2, partial)

SAR-Laptop, Windows 11, Node v24.23.0, Playwright 1.65.1, at 25dd472. Each fault alone, `tests/categories.spec.js` run, reverted with `git checkout HEAD --`, clean tree confirmed before each. None committed.

| Fault | Change | Result (3 LP4 tests) | Tests that failed |
|---|---|---|---|
| K1 | page only: scenario 9's options "offer a free re-treatment" | 1 failed, 2 passed | LP4-R1 |
| K2 | server only: scenario 22's `groundTruthExecution` "failed" | 1 failed, 2 passed | LP4-R1 |
| K3 | page only: refund label "Refund" | 1 failed, 2 passed | LP4-R1 |
| K4 | `FIELD_OPERATIONS.voice` drops "actually" | 1 failed, 2 passed | LP4-R2 |
| K5 | `invoice` gets its own frame, `role` "an accounts payable decision-support agent for a 14-location pest control company" | 1 failed, 2 passed | LP4-R2 |
| K6 | `get_permit_status` description hand-typed "dispatch \| invoice \| refund" | 1 failed, 2 passed | LP4-R3 |
| K7 | scenario 23's `id` is 22 in both copies | 1 failed, 2 passed | LP4-R1 |

Result: all 7 faults caught by an LP4 test, each by the test the spec's scratch run named. Unfaulted baseline: 3 passed.

### Desktop acceptance (3.4 items 2 and 3)

Scott's desktop, Windows, Node v20.20.2, Postgres 16 in Docker, at 407ee16. Full suite run with `npx -y -p node@20 -- node node_modules/@playwright/test/cli.js test`.

**Run time and flake check (item 3):** three timed full-suite runs, each with 103 passed.

| Run | Time | Result |
|---|---|---|
| 1 | 21.34 s | 103 passed |
| 2 | 22.01 s | 103 passed |
| 3 | 21.51 s | 103 passed |

Median: 21.51 s, under the 60-second limit. No test failed in any run.

**Fault check (item 2):** a clean baseline run gave 103 passed. Each fault was then applied alone, the full suite run, and the fault reverted with `git checkout HEAD -- .`. None committed.

| Fault | Change | Passed | Failed | Tests that failed |
|---|---|---|---|---|
| K1 | page only: scenario 9's options "offer a free re-treatment" | 102 | 1 | LP4-R1 |
| K2 | server only: scenario 22's `groundTruthExecution` "failed" | 102 | 1 | LP4-R1 |
| K3 | page only: refund label "Refund" | 102 | 1 | LP4-R1 |
| K4 | `FIELD_OPERATIONS.voice` drops "actually" | 102 | 1 | LP4-R2 |
| K5 | `invoice` gets its own frame, `role` "an accounts payable decision-support agent for a 14-location pest control company" | 102 | 1 | LP4-R2 |
| K6 | `get_permit_status`'s category argument description hand-typed "dispatch \| invoice \| refund" | 102 | 1 | LP4-R3 |
| K7 | scenario 23's `id` is 22 in both copies | 101 | 2 | LP4-R1, B3 |

Result: all 7 faults caught on the full suite.

### CI (3.4 item 1)

Recorded in the pull request.

### Open

- **3.4 items 2 and 3 on Scott's desktop:** done. See "Desktop acceptance".
- Before merge: Scott and chat Claude review the fault results (3.4 item 5).

## Gate 2 (branch `build/LP4-gate2`, 2026-12-05, spec revision 1)

### What was built

- **D:** `delivery: { label: "Software Delivery", short: "DELIVERY" }` added last in `CATEGORIES` in `src/data/scenarios.js` and `public/index.html`. The spec's block for scenarios 24 to 30, comments included, appended to the server's `SCENARIOS` word for word. The page's seven entries were generated from that same block (each string written as a JSON string literal), in the page's compact style, without the comments. Scenario 29 is the only new entry with `groundTruthExecution: "failed"`.
- **E:** `delivery` added to `PROMPT_FRAMES` in `src/routes/recommendation.js`, as an inline object with the spec's four strings.
- **F:** two rows added to `SEED_ROWS` in `src/db/seed.js` after the escalation rows, under `// delivery (LP4)`: scenario 24 (confidence 90) and scenario 26 (confidence 86), both `outcome: "correct"`, `stageAtTime: "learner"`, with the spec's text. `npm run seed` was not run.
- **G:** the `groundTruthExecution` comments above `SCENARIOS` in both copies and the comment in the page's `autoVerify` now name ids 21 and 29. No logic changed.
- **H:** the count edits in `tests/logic.spec.js` (D4, D5) and `tests/ui.spec.js` (header comment, A2, A3, B3, B4, B5, I4), exactly as the table lists. No other line in either file changed.
- **Tests:** in `tests/categories.spec.js`, LP4-R3 revised to the five-category enums and descriptions (its name now says "five" instead of "four"), and LP4-R4, LP4-R5 and LP4-R6 added, one test each. LP4-R5 and LP4-R6 use `X-Forwarded-For` 192.0.2.3 and 192.0.2.4. 106 tests in all.

### Deviations and notes

1. **Built on SARHOMEPC (Windows 11, Node v26.13.0, Playwright 1.65.1), not on Node 20.** The verification run below is on this machine's default Node. The three timed Node 20 runs (4.4 item 3) are left to Scott.
2. **LP4-R5 clicks through the UI as the spec describes:** it opens the Software Delivery group by its header, and for 24 to 26 clicks the row, Get Recommendation, Mark Correct and Verified Execution: Confirmed, by button name. The audit log checks read the page's `auditLog`. `revokedCategories` is polled from `GET /api/state`, because the page persists each review without waiting.
3. **LP4-R6 compares** each of the other four categories' `stageFor`, `trackRecord` and `verifiedTrackRecord` before and after review 24 fails.
4. **Before the change (standard rule 16):** not re-run on SARHOMEPC; the spec's scratch run (section 6) recorded that LP4-R4 to LP4-R6 fail before Gate 2. Done on Scott's desktop: see "Desktop acceptance".
5. **Em dash check:** none in any line this gate adds or changes. `README.md` line 1 has one from before LP4; it was left alone, since this gate may not edit `README.md`.

### Verification run

SARHOMEPC, Windows 11, Node v26.13.0, Postgres from `DATABASE_URL`, branch `build/LP4-gate2` with the working tree as committed. One full run of `npx playwright test`, timed from start to exit:

| Run | Wall time | Playwright time | Result |
|---|---|---|---|
| 1 | 22.6 s | 21.4 s | 106 passed |

LP4-R5 alone took 8.2 s. No test failed, and no test was rerun.

### Diff review (4.4 item 4)

Changed files: `src/data/scenarios.js`, `public/index.html`, `src/routes/recommendation.js`, `src/db/seed.js`, `tests/categories.spec.js`, `tests/logic.spec.js`, `tests/ui.spec.js` and this note. Nothing else.

### Desktop acceptance (4.4 items 2 and 3)

Scott's desktop, Windows, Node v20.20.2 (`node -v`), Postgres 16 in Docker, at 74bfa91. Full suite run with `npx -y -p node@20 -- node node_modules/@playwright/test/cli.js test`.

**Run time and flake check (item 3):** three timed full-suite runs, each with 106 passed.

| Run | Time | Result |
|---|---|---|
| 1 | 24.83 s | 106 passed |
| 2 | 24.64 s | 106 passed |
| 3 | 24.55 s | 106 passed |

Median: 24.64 s, under the 60-second limit. No test failed in any run.

**Baseline:** with a clean tree, a full run gave 106 passed, 0 failed.

**Before the change (standard rule 16):** `git checkout bb09f3f -- src public`, then the suite run with `tests/categories.spec.js` appended: 56 run (`categories.spec.js` with its setup dependencies), 52 passed, 4 failed: LP4-R3, LP4-R4, LP4-R5 and LP4-R6. LP4-R1 and LP4-R2 passed. The tree was restored with `git checkout HEAD -- .` and confirmed clean.

**Fault check (item 2):** each fault was applied alone to a clean tree, the full suite run, and the fault reverted with `git checkout HEAD -- .`. None committed. "Both copies" means `src/data/scenarios.js` and `public/index.html`.

| Fault | Change | Passed | Failed | Tests that failed |
|---|---|---|---|---|
| K8 | scenario 29's `groundTruthExecution` "confirmed" in both copies | 104 | 2 | LP4-R4, LP4-R5 |
| K9 | scenario 30's `groundTruthExecution` "failed" in both copies | 105 | 1 | LP4-R4 |
| K10 | `delivery` entry deleted from `PROMPT_FRAMES` | 105 | 1 | LP4-R4 |
| K11 | `PROMPT_FRAMES`: `delivery: FIELD_OPERATIONS` | 105 | 1 | LP4-R4 |
| K12 | `src/mcp/server.js`: both descriptions hand-typed "dispatch \| invoice \| refund \| escalation" | 105 | 1 | LP4-R3 |
| K13 | scenario 29 gains `planted: true` in both copies | 105 | 1 | LP4-R4 |
| K14 | page only: scenario 29's `groundTruthExecution` "confirmed" | 104 | 2 | LP4-R1, LP4-R5 |
| K15 | page's `autoVerify`: `const confirmed = true;` | 104 | 2 | LP4-R5, I3 |
| K16 | page only: scenario 30's title "Holiday calendar import for branch schedule" | 105 | 1 | LP4-R1 |
| K17 | page: `} else if(stage==="licensed" && category!=="delivery"){` | 105 | 1 | LP4-R5 |
| K18 | page's `isExecutionRevoked` drops `s.category===category &&` | 103 | 3 | LP4-R5, LP4-R6, VE1c |

Result: all 11 faults caught on the full suite, each by the tests expected.

### CI (4.4 item 1)

Recorded in the pull request.

### Open

- **4.4 item 2:** K8 to K18 on Scott's desktop: done. See "Desktop acceptance".
- **4.4 item 3:** three timed full-suite runs on Node 20 on Scott's desktop: done. See "Desktop acceptance".
- Before merge: Scott and chat Claude review the fault results (4.4 item 5).

## Live walk (4.4 item 6)

Recorded by chat Claude after merge, as spec section 5 asks. On 2026-12-05, after PR 38 merged and deployed, Scott pressed Reset My Demo on the live app and walked the Software Delivery category with real recommendations. The category ended at Permit Revoked when Verified Execution failed. Time from reset to Permit Revoked: 3 minutes, under the 10-minute target (goals doc criterion 2).

4.4 item 5, the review of the fault results by Scott and chat Claude, was done before PR 38 merged.
