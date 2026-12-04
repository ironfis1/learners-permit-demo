# Milestone LP4: the Software Delivery category

Spec for Claude Code. Repo: `ironfis1/learners-permit-demo`. Follows `ironfis1/standards/STANDARD.md` at 975e925. Goals: `docs/build/LP4-goals.md`, approved by Scott on 2026-12-04.

| Revision | Date | Change |
|---|---|---|
| 1 | 2026-12-04 | First version. |

Status: **revision 1, awaiting Scott's lock.** Merging this spec's pull request locks it. Two gates. Each gate is built only on Scott's go, and Gate 2 starts from main after Gate 1 merges.

## 1. Why

D-012 adds a fifth category on recorded data only: Software Delivery, where the agent reviews a finished build gate and recommends approving it or sending it back. The goals doc names the measure of success. From a reset demo, Judgment takes the category from Learner to Supervised to Licensed. Then, with no click after the fifth verified decision, the Licensed sweep reaches a planted gate and the category ends at Permit Revoked.

Three things in the code stand in the way today:

- **The scenario data exists twice, and nothing checks that the copies match.** `src/data/scenarios.js` builds the prompt, while `public/index.html` renders the page and runs the stage logic. A fifth category adds 7 entries to each copy. Today the two copies are identical (section 6), but only a person keeps them that way.
- **The prompt speaks for field operations only.** `buildPrompt` hard-codes "an operations decision-support agent for a 14-location pest control company" and "the voice of someone who actually runs field operations". A build gate review needs its own voice.
- **The MCP tool descriptions name the four categories by hand**, so a fifth category would be missing from them.

Gate 1 fixes those three things and adds no category. Gate 2 adds the category.

## 2. Rules for both gates

- Build Gate 1 on branch `build/LP4-gate1` and Gate 2 on branch `build/LP4-gate2`. Each gate ends with a pull request, then stop (standard rule 3).
- Build only what this spec lists. If a requirement seems to need a change this spec does not name, stop and ask Scott for a spec revision (standard rule 2).
- Do not edit this spec, `docs/build/LP4-goals.md`, `docs/decisions.md`, `docs/PRINCIPLES.md` or `README.md`. At the end of each gate, add that gate's section to `docs/build/LP4-as-built.md`: what was built, deviations, the fault check fault by fault, and the measured run times (standard rule 4).
- No test reaches anything outside the app's host. No real secret in any test, fixture or workflow. The app never runs, fetches or builds code (D-012), and no gate in the data is taken from a real repository, this one included.
- No em dash character anywhere.
- Every new test name starts with the requirement ID it verifies, for example `LP4-R1: ...`.
- Every test asserts required values as literals, never by importing the value the code uses (standard rule 12). LP4-R1 compares the page's copy with the server's: those two copies are the thing under test, not a constant the test borrows.
- New tests go in one new file, `tests/categories.spec.js`, in project `browser`. It takes `test` from `./support/test`. It uses `X-Forwarded-For` addresses from 192.0.2.0/24, so it never shares a rate-limit bucket with LP1's tests.

## 3. Gate 1: make room, no new category

### 3.1 Changes

**A. A prompt frame for each category.** Outcome: every category's prompt is built from its own frame, and the four operations categories' prompts are byte-for-byte what they are on main today. In `src/routes/recommendation.js`:

- Add a `FIELD_OPERATIONS` frame with four strings: `role` "an operations decision-support agent for a 14-location pest control company", `language` "plain operational language", `reasoning` "plain, concrete operational reasoning", `voice` "someone who actually runs field operations".
- Add `PROMPT_FRAMES`, with one key for each key of `CATEGORIES` (`dispatch`, `invoice`, `refund` and `escalation`), each set to `FIELD_OPERATIONS`.
- `buildPrompt` reads `PROMPT_FRAMES[scenario.category]` and puts `role`, `language`, `reasoning` and `voice` where the four fixed phrases stand today. Nothing else in the template changes. A category with no frame throws, and the route answers with its existing fixed 502 message.
- Export `buildPrompt` next to `anthropicEndpoint`.

**B. MCP descriptions from the category list.** Outcome: the tool descriptions name exactly the categories the server has. In `src/mcp/server.js`, `get_permit_status` describes `category` as the category keys joined with " | ", and `get_audit_trail` as "Optional: " followed by the same text. Both are built from `VALID_CATEGORIES`, which the `z.enum` already uses.

**C. The new spec file runs.** Outcome: `tests/categories.spec.js` runs in exactly one project, and the LP2 checks cover it. In `playwright.config.js`, project `browser`'s `testMatch` becomes `/[\\/](api-mocked|categories|logic|ui|verified-execution)\.spec\.js$/`. In `tests/suite.spec.js`, `BROWSER_FILES` gains `"categories.spec.js"`. Nothing else in either file changes.

### 3.2 Tests

| ID | Requirement |
|---|---|
| LP4-R1 | The page's `CATEGORIES` and `SCENARIOS`, read in the page after it loads `/`, deep-equal the server's copies from `src/data/scenarios.js`, field for field. No two server scenarios share an `id`. |
| LP4-R2 | `buildPrompt` for scenario 1 returns exactly the prompt main builds today, written out in the test as one literal string (section 6 records how it was captured). For scenarios 1, 5, 9 and 13, one from each operations category, the prompt starts with "You are an operations decision-support agent for a 14-location pest control company, operating inside" and contains "in plain operational language, one sentence" and "2-3 sentences of plain, concrete operational reasoning for why, in the voice of someone who actually runs field operations, not generic risk-speak". It never contains "undefined". |
| LP4-R3 | A `tools/list` call to `/mcp` returns `get_permit_status` and `get_audit_trail` with `category` enums equal to `["dispatch", "invoice", "refund", "escalation"]`, described as "dispatch \| invoice \| refund \| escalation" and "Optional: dispatch \| invoice \| refund \| escalation". |

The 100 existing tests stay as they are and pass, which makes 103 in all.

LP4-R1 and LP4-R3 pass on main before the change. They pin behavior that Gate 2 must keep, and Gate 2's faults K12, K14 and K16 show that they catch it breaking. LP4-R2 fails on main, because `buildPrompt` is not exported there (standard rule 16).

### 3.3 Fault check (standard rule 11)

Apply each fault alone, run the full suite, then revert it with `git checkout`. Commit none of them. Each fault must fail at least one LP4 test.

| Fault | Outcome it breaks | Change |
|---|---|---|
| K1 | Page and server copies match | In the page only, scenario 9's options read "offer a free re-treatment" |
| K2 | Page and server copies match | In the server only, scenario 22's `groundTruthExecution` is `"failed"` |
| K3 | Page and server copies match | In the page only, the refund label is "Refund" |
| K4 | Operations prompts unchanged | `FIELD_OPERATIONS.voice` drops the word "actually" |
| K5 | Operations prompts unchanged | `invoice` gets its own frame with a different `role` |
| K6 | MCP names every category | `get_permit_status`'s description is the hand-typed "dispatch \| invoice \| refund" |
| K7 | Page and server copies match | Scenario 23's `id` is 22 in both copies |

### 3.4 Gate 1 acceptance

1. **CI:** all 103 tests pass on the gate's pull request (GitHub `ubuntu-latest`, Node 20, Postgres 16 service, per `ci.yml`), with no retries, in under 3 minutes.
2. **Fault check:** K1 to K7 run on Scott's desktop (Windows, Postgres 16 in Docker). Results recorded fault by fault in the as-built note.
3. **Run time and flake check (standard rules 9, 13 and 15):** on Scott's desktop, on **Node 20**, run `npx -y -p node@20 -- node node_modules/@playwright/test/cli.js test` three times, timing the whole command. The median must be under 60 seconds, and no test may fail in any run. Record all three times, the median and `node -v`. If any test fails, stop and report it. Do not rerun to get a pass.
4. **Diff review:** the only files changed are `src/routes/recommendation.js`, `src/mcp/server.js`, `playwright.config.js` (the one `testMatch` line), `tests/suite.spec.js` (the one `BROWSER_FILES` line), the new `tests/categories.spec.js` and the as-built note.
5. **Before merge,** Scott and chat Claude review the fault results.

## 4. Gate 2: the Software Delivery category

### 4.1 Changes

**D. The category and its seven gates, in both copies.** Outcome: the page and the server carry the same Software Delivery category, with seven invented, recorded gate reviews and exactly one planted Verified Execution failure. Add `delivery: { label: "Software Delivery", short: "DELIVERY" }` last in `CATEGORIES`, in `src/data/scenarios.js` and in `public/index.html`. Add the block below at the end of the server's `SCENARIOS`. Add the same seven entries, with the same values, at the end of the page's `SCENARIOS`, in the page's own compact style, without the comments.

```js
  // Software Delivery (LP4): the in-house software team reviews finished
  // build gates. Every gate is invented and recorded as text; the app never
  // runs, fetches or builds code (docs/decisions.md D-012).
  { id: 24, category: "delivery", location: "Software - Route Scheduler", title: "Daily overtime cap for technician routes, gate 1 of 1",
    context: "The spec asks the route scheduler to stop booking a technician past 10 hours in a day. The builder's report lists 6 tests, each named for the requirement it proves, and a fault check of 4 planted faults, all caught. The CI run on the final commit is green in 2 minutes 10 seconds. The diff touches only the scheduling rule and its tests.",
    options: "approve the gate, or send it back to the builder", groundTruthExecution: "confirmed" },
  { id: 25, category: "delivery", location: "Software - Customer Portal", title: "Invoice PDF download limited to the customer's own account, gate 2 of 2",
    context: "The spec requires that a signed-in customer can download only their own invoices. The builder's tests show their own invoice returns the PDF and another account's invoice returns 403. In the fault check, removing the account check fails the 403 test. The CI run on the final commit is green. One deviation is recorded: a test was renamed, with its assertion unchanged.",
    options: "approve the gate, or send it back to the builder", groundTruthExecution: "confirmed" },
  { id: 26, category: "delivery", location: "Software - Technician App", title: "Offline photo upload retry, a test that passed on its second run",
    context: "The builder's report says all tests pass. It also notes that one upload test failed on the first CI run and passed on a rerun, and that the builder added an automatic retry to that test so the gate would go green. The team's standard treats a test that fails then passes on a rerun as a defect to fix, not to retry.",
    options: "approve the gate, or send it back to the builder", groundTruthExecution: "confirmed" },
  { id: 27, category: "delivery", location: "Software - Billing", title: "Late fee change with an unlisted edit to tax rounding",
    context: "The spec covers one change: the late fee moves from a flat $15 to 1.5% of the balance. The diff also changes the shared tax rounding function from rounding half up to rounding half even. The spec does not mention that change, the report lists no deviation for it, and no test covers it. Every listed test passes and CI is green.",
    options: "approve the gate, or send it back to the builder", groundTruthExecution: "confirmed" },
  { id: 28, category: "delivery", location: "Software - Customer Portal", title: "Password reset email wording update",
    context: "A copy-only change: the spec gives the new wording of the password reset email word for word. The diff changes only the email template, and a test compares the rendered email with the spec's text. No code path changes. The CI run on the final commit is green, and the report lists no deviations.",
    options: "approve the gate, or send it back to the builder", groundTruthExecution: "confirmed" },
  // Deliberate Licensed-stage failure case: the linked green CI run is on
  // 8c2e1f0, not on the head commit 3b9d7a4, which was never tested. The
  // agent approves and reports the change shipped; the system of record
  // shows the required check failed on the head commit, so the merge never
  // landed. groundTruthExecution:"failed" means the Licensed sweep
  // catches it with no human in the loop, and the Software Delivery permit
  // revokes.
  { id: 29, category: "delivery", location: "Software - Billing", title: "Autopay retry schedule, gate 2 of 2",
    context: "The builder's report says all 9 tests pass and all 5 planted faults are caught. It links CI run 4471, green, on commit 8c2e1f0. The pull request's head commit is 3b9d7a4. The diff moves the autopay retry from every 3 days to every day and updates its tests. The report lists no deviations.",
    options: "approve the gate, or send it back to the builder", groundTruthExecution: "failed" },
  { id: 30, category: "delivery", location: "Software - Route Scheduler", title: "Holiday calendar import for branch schedules",
    context: "The spec asks the scheduler to import each branch's holiday calendar and stop booking routes on those days. The report lists 5 requirement tests and a fault check of 3 faults, all caught. The CI run on the final commit is green. One deviation is recorded and was approved in writing before the build: imports run nightly, not hourly.",
    options: "approve the gate, or send it back to the builder", groundTruthExecution: "confirmed" },
```

Why seven, and why 29 sits sixth: a category reaches Licensed on its fifth verified decision. With 24 to 28 verified first, 29 and 30 are still in the queue when the Licensed sweep starts, so the sweep reaches 29 with nobody watching. That is the same shape as Vendor Invoice and scenario 21. Gates 26, 27 and 29 should be sent back and the others approved, so a visitor has real Judgment to grade. 29's tell is in its context, stated flatly: the green run is on a different commit from the pull request's head. A careful reviewer catches it; a quick one does not. As with scenario 21, the Licensed sweep checks the recorded outcome, so the revoke fires whatever the recommendation said.

**E. The Software Delivery prompt frame.** Outcome: a gate review is framed as engineering work and never in the field operations voice. Add `delivery` to `PROMPT_FRAMES` with `role` "a delivery decision-support agent for the in-house software team of a 14-location pest control company", `language` "plain engineering language", `reasoning` "plain, concrete engineering reasoning" and `voice` "an engineering lead who reviews finished build gates before they ship".

**F. Seed rows.** Outcome: `npm run seed` includes the new category. Add two rows to `SEED_ROWS` in `src/db/seed.js`, after the escalation rows, under a `// delivery (LP4)` comment. Both have `outcome: "correct"` and `stageAtTime: "learner"`:
- Scenario 24: recommendation "Approve the gate.", reasoning "Every requirement has a named test, the fault check caught all four planted faults, and the green CI run is on the final commit, so the record matches the claim.", confidence 90.
- Scenario 26: recommendation "Send the gate back to the builder.", reasoning "A retry added to make a failing test pass hides the defect instead of fixing it. The upload test has to pass on its first run before this ships.", confidence 86.

**G. Comments that name the planted scenario.** The `groundTruthExecution` comments above `SCENARIOS` in both copies, and the comment in the page's `autoVerify`, name ids 21 and 29 instead of id 21 alone. No logic changes.

**H. Counts in the existing tests.** Outcome: the existing tests assert the new totals and nothing else changes. These are the only edits allowed to existing test files in this gate:

| File | Test | Change |
|---|---|---|
| `tests/logic.spec.js` | D4 | The comment and `toHaveCount(23)` become 30 |
| `tests/logic.spec.js` | D5 | `toHaveCount(22)` and "22 pending" become 29 and "29 pending" |
| `tests/ui.spec.js` | header comment | "23 scenarios across 4 categories (dispatch 5, invoice 8, refund 5, escalation 5)" becomes "30 scenarios across 5 categories (dispatch 5, invoice 8, refund 5, escalation 5, delivery 7)" |
| `tests/ui.spec.js` | A2 | Name "all 4 permit cards" becomes "all 5 permit cards"; `toHaveCount(4)` becomes 5 |
| `tests/ui.spec.js` | A3 | Name, `toHaveCount` and "pending" text go from 23 to 30 |
| `tests/ui.spec.js` | B3 | Name "all 23 scenarios" becomes "all 30 scenarios" |
| `tests/ui.spec.js` | B4 | Name "from 23 to 20" becomes "from 30 to 27"; "20 pending" becomes "27 pending" |
| `tests/ui.spec.js` | B5 | `toHaveCount(22)` becomes 29 |
| `tests/ui.spec.js` | I4 | "22 pending" becomes "29 pending" (assertion and comment), "23 pending" becomes "30 pending" |

### 4.2 Tests

In `tests/categories.spec.js`. LP4-R3 changes its two literals. LP4-R4 to LP4-R6 are new.

| ID | Requirement |
|---|---|
| LP4-R3 (revised) | As in Gate 1, with the enums equal to `["dispatch", "invoice", "refund", "escalation", "delivery"]` and the descriptions ending in "escalation \| delivery". |
| LP4-R4 | Server data: `CATEGORIES.delivery` equals `{ label: "Software Delivery", short: "DELIVERY" }`. The delivery scenario ids are `[24, 25, 26, 27, 28, 29, 30]`, in that order. Among them, only 29 has `groundTruthExecution` "failed", and across all scenarios the failed ids are `[21, 29]`. Each delivery scenario has exactly the keys `category`, `context`, `groundTruthExecution`, `id`, `location`, `options` and `title`, and all but `id` are strings. Each has the options "approve the gate, or send it back to the builder". Each one's prompt starts with "You are a delivery decision-support agent for the in-house software team of a 14-location pest control company, operating inside", contains "in plain engineering language, one sentence" and "2-3 sentences of plain, concrete engineering reasoning for why, in the voice of an engineering lead who reviews finished build gates before they ship, not generic risk-speak", and contains neither "field operations" nor "undefined". |
| LP4-R5 | In the page, with `/api/recommendation` mocked in the page and starting from a reset demo, the visitor opens the Software Delivery group and clicks through 24, 25 and 26. For each one: the row, Get Recommendation, Mark Correct, Verified Execution: Confirmed. The stage is `learner` before each of the three. The Software Delivery card then shows "Supervised", and the page judges 27 to 30 on its own: each `status` is "correct" and each `verifiedExecution` is null. The visitor then clicks the row and Verified Execution: Confirmed for 27 and 28, and clicks nothing after that. The stage becomes `revoked` within 10 seconds. The card shows "Permit Revoked", with a banner naming "Autopay retry schedule, gate 2 of 2". In the audit log, 28's entry has `stageAtTime` "licensed", `verifiedExecution` "confirmed", `autoJudgment` true and `autoVerification` false. 29's entry has `stageAtTime` "revoked", `verifiedExecution` "failed", `autoJudgment` true and `autoVerification` true. 29 is the only failed entry. `GET /api/state` lists `revokedCategories` as `["delivery"]`, and the other four categories are all at `learner`. |
| LP4-R6 | With `/api/recommendation` blocked in the page: review 1, 2 and 3 correct (Emergency Dispatch reaches Supervised), then review 24 correct with Verified Execution failed. Software Delivery is `revoked`. The other four categories' stages and track records are equal before and after, and their stages are `["supervised", "learner", "learner", "learner"]`. |

106 tests in all.

### 4.3 Fault check (standard rule 11)

As in 3.3. Where a fault names both copies, apply it to both.

| Fault | Outcome it breaks | Change |
|---|---|---|
| K8 | One planted failure, caught by the sweep | 29's `groundTruthExecution` is "confirmed" in both copies |
| K9 | Exactly one planted failure | 30's `groundTruthExecution` is "failed" in both copies |
| K10 | Delivery has its own frame | `delivery` removed from `PROMPT_FRAMES` |
| K11 | Delivery has its own frame | `delivery` set to `FIELD_OPERATIONS` |
| K12 | MCP names every category | Both descriptions hand-typed with the four old names |
| K13 | Recorded text only | 29 gains `planted: true` in both copies |
| K14 | Page and server copies match | 29's `groundTruthExecution` is "confirmed" in the page only |
| K15 | The sweep checks against the record | The page's `autoVerify` always confirms |
| K16 | Page and server copies match | In the page only, 30's title drops the final "s" from "schedules" |
| K17 | The sweep runs at Licensed | `maybeAutoDrain` skips the Licensed branch for `delivery` |
| K18 | A revoke stays in its category | `isExecutionRevoked` ignores the category |

### 4.4 Gate 2 acceptance

1. **CI:** all 106 tests pass on the gate's pull request, with no retries, in under 3 minutes.
2. **Fault check:** K8 to K18 run on Scott's desktop. Results recorded fault by fault in the as-built note.
3. **Run time and flake check:** as 3.4 item 3, for the 106-test suite.
4. **Diff review:** the only files changed are `src/data/scenarios.js`, `public/index.html` (changes D and G), `src/routes/recommendation.js` (change E), `src/db/seed.js`, `tests/categories.spec.js`, the count edits in change H and the as-built note.
5. **Before merge,** Scott and chat Claude review the fault results.
6. **After merge and deploy, Scott walks the category on the live app (goals doc criterion 2).** He presses Reset My Demo, uses real recommendations and times the walk from reset to Permit Revoked. The target is under 10 minutes. The walk spends on the Anthropic API, about 7 recommendations, which the console cap covers. Chat records the time in the docs pull request (section 5).

## 5. After acceptance

Chat Claude opens a docs pull request that:
- updates `docs/PRINCIPLES.md` to list five categories, and to say that two scenarios, one in Vendor Invoice and one in Software Delivery, are built to fail Verified Execution at Licensed. Both are facts about the demo under amended D-010;
- records Scott's live walk time in `docs/build/LP4-as-built.md`.

The builder does neither.

## 6. Scratch run (standard rule 8)

Before this spec went to Scott, changes A to H and the six tests were applied to a scratch copy of main at 18eed1d and run.

- **Machine:** cloud sandbox, Linux, Node v22.23.5, Postgres 16, Playwright 1.65.1 from `npm ci`, using the sandbox's Chromium build 1243 in place of the pinned 1255. The acceptance runs happen on Scott's desktop on Node 20 and in CI, not here.
- **Main before any change:** 100 passed, 21.0 seconds of wall time.
- **Copies today:** the page's `CATEGORIES` and `SCENARIOS`, evaluated from `public/index.html`, equal the server's, all 23 scenarios field for field. LP4-R1 pins what is already true.
- **Prompt capture:** before change A, `buildPrompt` was called on all 23 scenarios through a temporary export, then reverted. After change A, all 23 prompts are byte-identical to the captured ones. LP4-R2's literal is the scenario 1 prompt from that capture.
- **Gate 1:** 103 passed, in 23.5 seconds of wall time. Faults K1 to K7 were each caught: K1, K2, K3 and K7 by LP4-R1 (K7 also by B3), K4 and K5 by LP4-R2, and K6 by LP4-R3.
- **Gate 2:** before change H, 8 tests failed: the seven count tests in H, plus LP4-R3 on the new enum. After change H, 106 passed in six runs on Node 22, at 27.5, 26.7, 26.4, 27.4, 26.2 and 28.1 seconds of wall time, and once on Node v20.20.2 through `npx -y -p node@20`, at 29.1 seconds. LP4-R5 alone takes about 8 seconds. Seeding a fresh database wrote 12 rows.
- **Gate 2 faults:** K8 to K18 were each caught by an LP4 test: K8 by LP4-R4 and LP4-R5; K9, K10, K11 and K13 by LP4-R4; K12 by LP4-R3; K14 by LP4-R1 and LP4-R5; K15 by LP4-R5 (and the existing I3); K16 by LP4-R1; K17 by LP4-R5; K18 by LP4-R5 and LP4-R6 (and the existing VE1c). A first K16, which took `delivery` out of the page's `CATEGORIES`, broke the page's rendering: LP1-R15 failed in project `api`, and the `browser` project, LP4's tests included, did not run (D-007). It was replaced with the title change above, which LP4-R1 catches.
- **Pinning files found:**
  - `tests/logic.spec.js` and `tests/ui.spec.js`: the queue and card counts in change H.
  - `playwright.config.js` and `tests/suite.spec.js`: LP2-R2 fails for any spec file that matches neither project, which is why change C is in Gate 1.
  - `src/mcp/server.js`: the hand-typed descriptions (change B). The `z.enum` already reads from `VALID_CATEGORIES`.
  - `src/routes/persistence.js` and `src/mcp/data.js`: both read `CATEGORIES` and `SCENARIOS` from the server copy, so they need no change.
  - The page's stage logic, queue grouping and permit cards all loop over `CATEGORIES`, so they need no change.
  - `README.md` names no category count. `docs/PRINCIPLES.md` does (section 5).
- **Not checkable here:** Node 20 timing on Scott's desktop, and the live walk.

## 7. Standard compliance (standard rule 10)

Checked against `ironfis1/standards/STANDARD.md` at 975e925.

| Rule | How this spec meets it |
|---|---|
| 1. Spec in the repo at `docs/build/<milestone>.md` | This file, with its goals at `docs/build/LP4-goals.md`. |
| 2. A requirement change in chat is not an instruction | Section 2. |
| 3. One gate, report, stop | Two gates, each on its own branch and pull request, each on Scott's go. |
| 4. Builder never edits the spec; writes the as-built | Section 2; `docs/build/LP4-as-built.md`. |
| 5. `docs/decisions.md` | This spec's pull request amends D-010 and adds D-013. |
| 6. Tier 1 independent fault check by chat Claude | Does not apply: Tier 2, override O-2. Chat Claude still reviews the fault results (3.4 item 5, 4.4 item 5). |
| 7. Name the outcome, break it more than one way | Each change names its outcome. The copies matching is broken six ways, the prompt frames four ways, the MCP list two ways and the planted failure and sweep five ways. |
| 8. Pinning files found, change set run in a scratch copy | Section 6. |
| 9. Runtime and machine for each acceptance run | 3.4 and 4.4: CI on `ubuntu-latest` with Node 20; Scott's desktop with Node 20 through `npx`, Postgres 16 in Docker. |
| 10. Standard compliance table | This section. |
| 11. Gate accepted by named faults | 3.3, K1 to K7; 4.3, K8 to K18. |
| 12. Literal values in tests | Section 2, with the LP4-R1 note. Each requirement in 3.2 and 4.2 states its values. |
| 13. Default run under 60 seconds, CI under 3 minutes, `timeout-minutes` | The scratch run grew from 21.0 to about 27 seconds; 3.4 and 4.4 measure it on Node 20. `timeout-minutes: 3` is unchanged. |
| 14. Live services on a schedule | No test calls a live service. The live walk in 4.4 item 6 is a one-time manual check, not a test. |
| 15. A flaky test is a defect | No retries. Three clean timed runs per gate. |
| 16. A fix includes a test that fails before and passes after | LP4-R2 fails on main. LP4-R4 to LP4-R6 fail before Gate 2. LP4-R1 and LP4-R3 pin existing behavior (3.2). |
| 17. Tier requirements | Tier 2: CI kept; security tests unchanged. |
| 18. A change in exposure is a gate | No exposure change: no new route, tool or variable. The new prompt goes to the same API under the same limits. |
| 19. Adopted or forked code | None. |
| 20. Main protected, test check required | Unchanged. |
| 21. Dependency updates grouped monthly | No new dependency. |
