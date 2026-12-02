# Milestone LP1: security tests and input hardening for learners-permit-demo

Spec for Claude Code. Repo: `ironfis1/learners-permit-demo`. Follows `ironfis1/standards/STANDARD.md`.

| Revision | Date | Change |
|---|---|---|
| 1 | 2026-11-30 | Locked by Scott. Gate 1 built, verified and merged (PR #20, b8c7a0e). |
| 2 | 2026-12-01 | Gate 2 rewritten. Scott removed the learners-permit-mcp connector from his Claude account on 2026-12-01, so the server-generated-text tracking (old changes B and C, tests R9 to R12, faults G8 to G11) is dropped. Five problems the old Gate 2 text had, found by the scratch run (section 6), are fixed. Spec moved from `docs/specs/` to `docs/build/` (standard rule 1). |
| 3 | 2026-12-01 | Gate 2's timing acceptance revised after Claude Code's report: the pre-existing suite already takes 61.0 seconds on Scott's desktop, measured on Node 26 rather than the pinned Node 20. Timing now runs on Node 20 (rule 9), against a 75-second budget (override O-1, approved by Scott 2026-12-01). Branch protection added to acceptance (rule 20). Rule numbers updated to the standard's current numbering, and the Standard compliance table added (rule 10). No production change differs from revision 2. |
| 4 | 2026-12-02 | Default-run budget raised to 90 seconds, judged on the median of three runs (override O-1 revised). Revision 3's 75 seconds was set from a Node 26 measurement; on Node 20 the 73 pre-existing tests alone take 68.9 seconds and the full Gate 2 suite took 75.9 to 79.8 seconds. Body-parser failures defined for every status Express raises (413, 415, 400), after Claude Code found unsupported charsets, unsupported encodings and corrupt gzip still returned an HTML page with a stack trace. |
| 5 | 2026-12-02 | The no-outside-calls rule (section 2, 4.4 item 1) now applies to the LP1 tests. The 50 older browser tests request Google Fonts through `public/index.html`, which predates LP1; that is override O-4, fixed in the suite rework. Section 7 updated to cite O-4. No production change, test requirement or fault differs from revision 4. |

Status: **revision 5, awaiting Scott's lock.** Merging the revision's pull request locks it.

## 1. Why

The app is public, spends on the Anthropic API and writes to Postgres. Gate 1 pinned the controls that already exist. Gate 2 closes the gaps the 2026-11-30 Tier 2 review found on the exposed surface, as standard rule 17 requires for Tier 2: unlimited and unbounded writes to `POST /api/review`, database and upstream text returned to visitors, stored text rendered as HTML, and a session secret that fails open.

## 2. Rules for the build

- Build Gate 2 on branch `build/LP1-gate2`, end with a pull request, then stop (standard rule 3).
- Build only what this spec lists. If a requirement seems to need a change this spec does not name, stop and ask Scott for a spec revision (standard rule 2).
- Do not edit this spec or `docs/decisions.md`. At the end of the gate, add a Gate 2 section to `docs/build/LP1-as-built.md`: what was built, deviations, the fault check fault by fault, and the measured run times (standard rule 4).
- No LP1 test reaches anything outside 127.0.0.1; browser tests block every other host. The 50 older browser tests request Google Fonts (override O-4); do not change them in this milestone. No real secret in any test, fixture or workflow.
- No em dash character anywhere.
- Every test name starts with the requirement IDs it verifies, for example `LP1-R13: a reasoning over 4,000 characters gets 400`.
- Every test asserts required values as literals, never by importing the constant the code uses (standard rule 12). For example, assert `4001` characters get 400, not `MAX_REASONING + 1`.

## 3. Gate 1 (done)

`tests/api-security.spec.js`, LP1-R1 to LP1-R6, 23 tests. Faults G1 to G7 all caught. Record: `docs/build/LP1-as-built.md`. Nothing in Gate 2 may weaken a Gate 1 test.

## 4. Gate 2: input hardening

Production changes A to F, each only as described. Every change protects a named outcome; the faults in section 4.3 break each outcome more than one way (standard rule 7).

### 4.1 Changes

**A. Overridable Anthropic host (test support only).** Add an optional `LP_ANTHROPIC_BASE_URL`, default `https://api.anthropic.com`. `callAnthropic` posts to `${base}/v1/messages`. Use this name and no other: `ANTHROPIC_BASE_URL` is set by some tooling and must not be picked up by accident. Document it in `.env.example` as test-only, to stay unset on Upsun.

**B. Limits on `POST /api/review`.** Outcome: a visitor cannot write unbounded rows or unbounded text.
- Its own per-IP limiter, a separate instance from the recommendation limiter, from `RATE_LIMIT_REVIEW_PER_IP_PER_HOUR`, default 300.
- `express.json({ limit: "16kb" })` on this route.
- `recommendation.recommendation` and `recommendation.reasoning` at most 4,000 characters each. `confidence` a finite number from 0 to 100. Anything else gets 400 and writes nothing.
- Why 4,000 for both and not an integer rule: `max_tokens` is 1,000, so no real model answer can exceed 4,000 characters in either field, and the route already accepts any number for `confidence`. A tighter cap or an integer rule could reject a real visitor's review of a real answer.

**C. Fixed error text.** Outcome: no response to a visitor or an MCP caller carries database text, upstream text, the API key or a stack trace.
- Every 502 from `/api/state`, `/api/review`, `/api/reset`, `/api/admin/reset` and `/api/recommendation` carries a fixed message written in the route, never `err.message`. The existing "Server is not configured with an Anthropic API key yet." stays: it is fixed text, and Gate 1's LP1-R3 and LP1-R4 assert it.
- An upstream failure no longer puts the upstream body into the error. The server log gets the route name and, for an upstream failure, the HTTP status only.
- The four `/mcp` tools return a fixed error message, never `err.message`.
- One app-level error handler answers every body-parser failure with fixed JSON, keeping the status Express raises: 413 `{"error":"Request body too large."}` for a body over the limit; 415 `{"error":"Unsupported request body."}` for an unsupported charset or content encoding; 400 `{"error":"Malformed request body."}` for malformed JSON, a corrupt compressed body, or any other body-parser error. Without it, Express answers these with an HTML page that includes a stack trace whenever `NODE_ENV` is not `production`.

**D. Escape stored text in the page.** Outcome: text from a visitor or the model renders as text, never as markup. `public/index.html` gets one `escapeHtml` helper, used everywhere a recommendation, reasoning, confidence or error string goes into `innerHTML`. Today that is the recommendation block (action, reasoning, confidence badge), the error message after a failed recommendation, and the audit trail detail (reasoning, recommendation, confidence). Scenario data defined in the page itself is not escaped.

**E. `SESSION_SECRET` fails closed in production.** Outcome: production never runs with a guessable cookie secret. With `NODE_ENV=production`, `src/server.js` logs a fixed message and exits non-zero before listening if `SESSION_SECRET` is unset, empty or `dev-secret-change-me`. Outside production, behavior is unchanged. Upsun sets `NODE_ENV: production` in `.upsun/config.yaml`, so this applies there.

**F. CI time limit.** Add `timeout-minutes: 3` to the `test` job in `.github/workflows/ci.yml` (standard rule 13).

### 4.2 Tests

New file `tests/api-hardening.spec.js`. It skips itself under `LIVE_BASE_URL`, as Gate 1's file does.

**Do not add `ANTHROPIC_API_KEY` or `LP_ANTHROPIC_BASE_URL` to the `webServer` env in `playwright.config.js`.** LP1-R3 and LP1-R4 assert that a request past both limiters gets 502 "not configured", and a global stub would turn those into 200s. Tests that need the stub, a broken database or a production start each launch their own server: `node src/server.js` as a child process on a free port chosen at run time, with only the env that test needs, killed when the test ends.

The stub is a plain `http` server on 127.0.0.1, port chosen at run time, that records every request body and answers with a canned reply.

| ID | Requirement the tests prove |
|---|---|
| LP1-R7 | With `LP_ANTHROPIC_BASE_URL` unset, the resolved endpoint is the literal `https://api.anthropic.com/v1/messages`. Prove by reading the resolved value, not by a call. |
| LP1-R8 | Extra fields in the recommendation request body (`context`, `options`, `category` and a planted instruction string) never appear in the request the stub receives. The stub answers 200 and the route returns the canned recommendation. |
| LP1-R13 | `POST /api/review` gets 400 and writes nothing for: a recommendation over 4,000 characters, reasoning over 4,000, a `confidence` that is a string, below 0, above 100, or not finite. Exactly 4,000 characters and `confidence` 0 and 100 are accepted (201). A body over 16 KB gets 413 with the fixed JSON body. Past its own per-IP limit, set to 3 for this test's server, review gets 429. Reviews from one address do not consume that address's recommendation limit. |
| LP1-R14 | When the stub answers 401 with a body containing `test-key-not-real`, the 502 body is the fixed message and contains neither the key, `401`, nor any stub text. When `DATABASE_URL` points at a closed port, `/api/state`, `/api/review`, `/api/reset` and `/api/admin/reset` each answer 502 with their fixed message and no Postgres text, and an `/mcp` `get_audit_trail` call returns the fixed error with no Postgres text. A malformed JSON body and a corrupt gzip body each get 400, and an unsupported charset and an unsupported content encoding each get 415, all with the fixed JSON body and no stack trace or HTML. |
| LP1-R15 | A recommendation and reasoning containing `<img src=x onerror="window.__xss=1">` render as text in the recommendation block, after a failed recommendation's error message, and in the expanded audit trail detail: no `img` element is created in any of the three, and `window.__xss` stays undefined. |
| LP1-R16 | With `NODE_ENV=production`, starting the server with `SESSION_SECRET` unset, empty, or `dev-secret-change-me` exits non-zero without listening. With any other value it starts and listens. |

### 4.3 Fault check (acceptance, standard rule 11)

Apply each fault alone, run the full suite, revert with `git checkout`. Commit none. Each must fail at least one LP1-R7 to LP1-R16 test, not only an older one.

| Fault | Outcome it breaks | Change |
|---|---|---|
| G8 | Prompt built only from server data | Build the prompt from `{ ...scenario, ...req.body }` |
| G9 | Review text bounded | Remove the reasoning length check |
| G10 | Review text bounded | Change the recommendation cap to 40,000 |
| G11 | Review text bounded | Remove the `confidence` range check |
| G12 | Review writes bounded | Remove the review route's limiter |
| G13 | Review writes bounded | Remove the `16kb` limit from the review route's parser |
| G14 | No internal text to callers | The recommendation route's 502 returns `err.message` again, with the upstream body put back in the error |
| G15 | No internal text to callers | `/api/state`'s 502 returns `err.message` |
| G16 | No internal text to callers | One `/mcp` tool returns `err.message` |
| G17 | No internal text to callers | Remove the app-level body-parser error handler |
| G18 | Stored text renders as text | Remove `escapeHtml` from the recommendation block's reasoning |
| G19 | Stored text renders as text | Remove `escapeHtml` from the audit trail's recommendation |
| G20 | Stored text renders as text | Remove `escapeHtml` from the error message after a failed recommendation |
| G21 | No guessable secret in production | The production check accepts `dev-secret-change-me` |
| G22 | No guessable secret in production | The production check accepts an empty `SESSION_SECRET` |

### 4.4 Acceptance

1. All tests, old and new, pass in CI on the gate's pull request (GitHub `ubuntu-latest`, Node 20, Postgres 16 service, per `ci.yml`). No LP1 test makes a call outside 127.0.0.1. The older browser tests' Google Fonts requests are override O-4.
2. The fault check in 4.3, run on Scott's desktop (Windows, Postgres 16 in Docker, as Gate 1 was), results recorded fault by fault in the as-built note.
3. Run time (standard rule 13, with override O-1 in `docs/decisions.md`):
   - **Runtime and machine (standard rule 9):** the timed run is on Scott's desktop on **Node 20**, the version `package.json`, `.upsun/config.yaml` and CI use. The desktop's own Node is 26, so run the suite through Node 20 without installing it globally: `npx -y -p node@20 -- node node_modules/@playwright/test/cli.js test`. Record `node -v` from inside that run (for example `npx -y -p node@20 -- node -v`).
   - **Budget:** run the full default suite three times on Node 20 on Scott's desktop. The median is under **90 seconds** (O-1). The CI job is under 3 minutes.
   - **Record in the as-built note:** all three Node 20 wall times for the full run and their median, the Node 20 wall time for the 73 pre-existing tests alone, the Node 26 wall time for the full run, and the CI job time. Time the whole command, including `npx` and server start.
   - If the median is 90 seconds or more, stop and report it. Do not raise the parallelism or move tests on your own.
4. **Branch protection on main** (standard rule 20): done 2026-12-02. Chat Claude confirmed through the GitHub API: the `test` check required, admins included, merge commits only, linear history off.
5. A diff review confirms the only production changes are A to F.
6. **Before merging, Scott confirms `SESSION_SECRET` is set to a real value on the Upsun project** (`upsun variable:get SESSION_SECRET`). Change E makes the app refuse to start without it.
7. Scott and chat Claude review the fault results before merge.

## 5. Out of scope

- Authentication on `/mcp` (D-001).
- Splitting `/mcp` off the recommendation route's per-IP limiter.
- A deploy gate (D-006).
- Any change to the trust-model logic, stages or scoring.
- Dependency update grouping (standard rule 21). Deferred by override O-3 in `docs/decisions.md`.

## 6. Scratch run (standard rules 8 and 9)

Before this revision went to Scott, changes A to E were applied to a scratch copy of main at b8c7a0e and the suite was run, along with a sketch of R7, R8, R13 to R16 and faults G9, G14, G18 and G21.

- **Machine:** cloud sandbox, Linux, 2 cores, Node 22 (Node 20 was not available there), Postgres 16, Playwright 1.63 using the sandbox's Chromium build 1243 in place of the pinned 1234. The acceptance runs in 4.4 are on Node 20 in CI and on Scott's desktop, not here.
- **Result:** with A to E applied, all 73 existing tests pass, in 45.8 seconds. The sketched new tests add about 4.5 seconds. Each of the four faults tried was caught.
- **Revision 4 check of body-parser statuses** (same sandbox, the repo's installed Express and body-parser): an unsupported charset raises 415, an unsupported content encoding 415, a corrupt gzip body 400, malformed JSON 400, and a 17 KB body against the `16kb` limit 413. Change C keeps each of these statuses.
- **Revision 3 recheck on Node 20** (same sandbox, `npx -y -p node@20`, v20.20.2): the same 73 tests plus the 5 sketched tests pass in 53.5 seconds. The `npx` command in 4.4 item 3 runs as written.

Findings that changed this spec from the old Gate 2 text:

1. **The old text would have broken Gate 1.** It put the stub in the global `webServer` env, but LP1-R3 and LP1-R4 assert 502 "not configured". Tests that need the stub now start their own server (4.2).
2. **`/mcp` returns `err.message`.** The four tools in `src/mcp/server.js` pass database errors to the caller. Added to change C.
3. **Express leaks stack traces on bad bodies.** A 413 or malformed JSON gets Express's default HTML error page, which includes a stack trace whenever `NODE_ENV` is not `production`. Added to change C.
4. **The old caps could reject real reviews.** An integer-only `confidence` and a 1,000-character recommendation cap could reject a real visitor's review of a real model answer. Changed to 4,000 characters for both fields and a 0 to 100 number range (change B).
5. **The old escape list was short.** It missed the confidence badge and the error message after a failed recommendation, which also go into `innerHTML`. Listed in change D.

## 7. Standard compliance (standard rule 10)

Checked against `ironfis1/standards/STANDARD.md` at 73f1c62.

| Rule | How this spec meets it |
|---|---|
| 1. Spec in the repo at `docs/build/<milestone>.md` | This file. |
| 2. A requirement change in chat is not an instruction | Section 2. Revision 3 itself is the answer to a stop Claude Code reported. |
| 3. One gate, report, stop | Section 2. |
| 4. Builder never edits the spec; writes the as-built | Section 2; `docs/build/LP1-as-built.md`. |
| 5. `docs/decisions.md` with tier, exposure, decisions, overrides | Present; overrides O-1 to O-4. |
| 6. Tier 1 independent fault check by chat Claude | Does not apply: Tier 2. Recorded as override O-2. Chat Claude still reviews the fault results before merge (4.4 item 7). |
| 7. Name the outcome, break it more than one way | 4.1 names each change's outcome; 4.3 breaks each outcome two to four ways. |
| 8. Pinning files found, change set run in a scratch copy | Section 6 (revision 2). Revision 4's body-parser statuses checked in a scratch run against the repo's Express (section 6). |
| 9. Runtime and machine for each acceptance run | 4.4: CI on `ubuntu-latest` with Node 20; Scott's desktop with Node 20 through `npx`, Postgres 16 in Docker. |
| 10. Standard compliance table | This section. |
| 11. Gate accepted by named faults | 4.3, G8 to G22. |
| 12. Literal values in tests | Section 2. |
| 13. Default run under 60 seconds, CI under 3 minutes, `timeout-minutes` | CI: change F adds `timeout-minutes: 3`. Default run: 90 seconds on Node 20, median of three, by override O-1. Not hermetic for the 50 older browser tests (Google Fonts), by override O-4. |
| 14. Live services on a schedule, not on every change | No test calls a live service. Every LP1 test stays on 127.0.0.1; the older browser tests' font requests are override O-4. `live-regression.yml` and `burst-spend-check.yml` are manual. |
| 15. A flaky test is a defect | No known flaky test. A test that fails then passes on a rerun during the gate is reported in the as-built note. |
| 16. A fix includes a test that fails before and passes after | Each change A to F has tests (4.2) and named faults (4.3) that fail without it. |
| 17. Tier requirements | Tier 2: CI exists; Gate 1 and Gate 2 are the security tests on the exposed surface. |
| 18. A change in exposure is a gate | No exposure increase in this milestone. Removing the connector lowered it; D-001 records that reconnecting reopens the tier. |
| 19. Adopted or forked code | None in this repo. |
| 20. Main protected, test check required, merge commits only | Set and confirmed 2026-12-02 (4.4 item 4). |
| 21. Dependency updates grouped monthly | Deferred to a later milestone by override O-3. LP1 relies on no new library default: change B sets the body limit explicitly. |
