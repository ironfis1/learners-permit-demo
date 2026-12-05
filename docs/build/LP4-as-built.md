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
