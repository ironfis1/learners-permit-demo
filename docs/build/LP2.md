# Milestone LP2: suite cleanup for learners-permit-demo

Spec for Claude Code. Repo: `ironfis1/learners-permit-demo`. Follows `ironfis1/standards/STANDARD.md` at 975e925.

| Revision | Date | Change |
|---|---|---|
| 1 | 2026-12-02 | First version. |
| 2 | 2026-12-03 | Fix PR #28 merged first and added `tests/workflow-pins.spec.js` (2 tests). The revision 1 `testMatch` lists would have dropped it from the run with no failure. It now goes in project `api`, LP2-R2 checks that every spec file runs in exactly one project, faults G10 and G11 break that, and the counts move from 92 and 95 to 94 and 97. |

Status: **revision 2, awaiting Scott's lock.** Merging the revision's pull request locks it.

## 1. Why

LP1 left three overrides of the standard open in `docs/decisions.md`. This milestone closes them, and changes no production code.

- **O-1 (rule 13):** the default run takes about 71 seconds on Node 20 on Scott's desktop, against a 60-second standard. Every test runs one at a time.
- **O-4 (rule 13, hermetic):** the 50 older browser tests load `public/index.html`, which requests Google Fonts. If that request hangs, every one of those tests times out.
- **O-3 (rule 21):** no grouped monthly dependency updates.

It also turns off CI's one automatic retry, which hides a flaky test instead of reporting it (rule 15).

## 2. Rules for the build

- Build on branch `build/LP2`, end with a pull request, then stop (standard rule 3). This milestone is one gate.
- Build only what this spec lists. If a requirement seems to need a change this spec does not name, stop and ask Scott for a spec revision (standard rule 2).
- Do not edit this spec, `docs/decisions.md` or `README.md`. At the end, write `docs/build/LP2-as-built.md`: what was built, deviations, the fault check fault by fault, and the measured run times (standard rule 4).
- No change under `src/`, `public/`, `.upsun/` or `.github/workflows/`. No change to `tests/api-security.spec.js`, `tests/api-hardening.spec.js`, `tests/workflow-pins.spec.js`, `tests/helpers.js` or `tests/support/lp1-servers.js`.
- No test reaches anything outside the app's host. No real secret in any test, fixture or workflow.
- No em dash character anywhere.
- Every new test name starts with the requirement ID it verifies, for example `LP2-R1: a page in the default run reaches no host but the app`.
- Every test asserts required values as literals, never by importing the value the code uses (standard rule 12). For example, assert `workers` is `2`, not a constant read from the config.

## 3. Changes

**A. Hermetic fixture.** Outcome: a browser test in the default run reaches no host but the app. New file `tests/support/test.js` exports `test` and `expect`. `test` is `@playwright/test`'s `test` extended so every browser context aborts, with `route.abort("blockedbyclient")`, each request whose hostname differs from the hostname of `baseURL`. Taking the host from `baseURL` keeps `LIVE_BASE_URL` runs working against the live host.

**B. Older browser specs use the fixture.** Outcome: no browser spec can bypass change A. In `tests/api-mocked.spec.js`, `tests/logic.spec.js`, `tests/ui.spec.js` and `tests/verified-execution.spec.js`, the line `const { test, expect } = require("@playwright/test");` becomes `const { test, expect } = require("./support/test");`. Nothing else in those files changes.

**C. Run configuration.** Outcome: the default run is under 60 seconds, never retries locally or in CI, the tests that count rows across the whole table never run beside another test, and every spec file in `tests/` runs in exactly one project, so no test file drops out of the run. In `playwright.config.js`:
- `workers: 2` (was 1). `fullyParallel` stays `false`, so the tests in one file still run in order, one at a time.
- `retries: process.env.LIVE_BASE_URL ? 1 : 0` (was 1 under `CI` as well).
- `projects` becomes two projects, both using `devices["Desktop Chrome"]`:
  - `api`: `testMatch` covers `api-security.spec.js`, `api-hardening.spec.js`, `suite.spec.js` and `workflow-pins.spec.js`; `workers: 1`; no dependencies. `workflow-pins.spec.js` reads the workflow files only, with no browser and no server call, so it costs the `api` project nothing.
  - `browser`: `testMatch` covers `api-mocked.spec.js`, `logic.spec.js`, `ui.spec.js` and `verified-execution.spec.js`; `dependencies: ["api"]`.

  Why this split: the LP1 tests assert "writes nothing" by counting every row in `decisions_log`, and one of them truncates the table. Beside a browser test, those counts move (section 6). The browser tests are safe to run two at a time: each gets its own browser context and session, rows are scoped by session, and each one mocks `/api/recommendation` inside the page. Consequence, recorded as D-007: when an `api` test fails, Playwright skips the `browser` project. The run is red either way, and the security results always come first.

**D. Grouped monthly dependency updates.** Outcome: Dependabot proposes one grouped pull request per month per ecosystem, minor and patch only, for releases at least 5 days old. New file `.github/dependabot.yml`, exactly:

```yaml
# LP2 change D (standard rule 21): dependency updates grouped monthly, minor
# and patch only, each release at least 5 days old. A major version is not
# proposed here; it is handled as a fix under its own spec.
version: 2
updates:
  - package-ecosystem: "npm"
    directory: "/"
    schedule:
      interval: "monthly"
    cooldown:
      default-days: 5
    groups:
      npm-minor-and-patch:
        update-types: ["minor", "patch"]
    ignore:
      - dependency-name: "*"
        update-types: ["version-update:semver-major"]
  - package-ecosystem: "github-actions"
    directory: "/"
    schedule:
      interval: "monthly"
    cooldown:
      default-days: 5
    groups:
      actions-minor-and-patch:
        update-types: ["minor", "patch"]
    ignore:
      - dependency-name: "*"
        update-types: ["version-update:semver-major"]
```

No test reads this file. GitHub parses it on merge (section 5 item 6).

## 4. Tests

New file `tests/suite.spec.js`, in the `api` project. It takes `test` from `./support/test`.

| ID | Requirement |
|---|---|
| LP2-R1 | A page loads `/` and then calls `fetch("https://example.com/", { mode: "no-cors" })`. Both `example.com` and `fonts.googleapis.com` show up as failed requests whose error text starts with `net::ERR_BLOCKED_BY_CLIENT`. No request to any host other than `baseURL`'s finishes. |
| LP2-R2 | Loading `playwright.config.js` fresh, once with `CI=1` and once with `CI` unset (`LIVE_BASE_URL` unset both times): `retries` is `0`; `workers` is `2`; project `api` has `workers` `1` and no dependencies; project `browser` has `dependencies` equal to `["api"]`. `api`'s `testMatch` matches `api-security.spec.js`, `api-hardening.spec.js`, `suite.spec.js` and `workflow-pins.spec.js` and not the four browser specs; `browser`'s matches `api-mocked.spec.js`, `logic.spec.js`, `ui.spec.js` and `verified-execution.spec.js` and not the four `api` files. Every `*.spec.js` file directly in `tests/`, listed from the directory at run time, is matched by exactly one of the two projects. |
| LP2-R3 | The source of `api-mocked.spec.js`, `logic.spec.js`, `ui.spec.js`, `verified-execution.spec.js` and `suite.spec.js` contains `require("./support/test")` and does not contain `require("@playwright/test")`. This is a text match on the file, not a parse. Build the forbidden string at run time, so `suite.spec.js` does not match itself. |

All 94 existing tests stay as they are and pass.

## 5. Acceptance

### 5.1 Fault check (standard rule 11)

Apply each fault alone, run the full suite, then revert it with `git checkout`. Commit none of them. Each fault must fail at least one LP2 test.

| Fault | Outcome it breaks | Change |
|---|---|---|
| G1 | No host but the app | The fixture's `context.route` call removed |
| G2 | No host but the app | The fixture aborts only `fonts.googleapis.com` and `fonts.gstatic.com` |
| G3 | No host but the app | The fixture calls `route.continue()` in place of `route.abort("blockedbyclient")` |
| G4 | No spec bypasses the fixture | `ui.spec.js` takes `test` from `@playwright/test` again |
| G5 | Never retries | `retries` is 1 again under `CI` |
| G6 | Row-counting tests run alone | Project `api` gets `workers: 2` |
| G7 | Row-counting tests run alone | `browser` loses `dependencies: ["api"]` |
| G8 | Row-counting tests run alone | `api-hardening.spec.js` dropped from `api`'s `testMatch` |
| G9 | Default run under 60 seconds | Global `workers: 1` |
| G10 | Every spec file runs in exactly one project | `workflow-pins.spec.js` dropped from `api`'s `testMatch` |
| G11 | Every spec file runs in exactly one project | A new file `tests/zz-extra.spec.js` holding one passing test, matched by neither project |

### 5.2 Gate acceptance

1. **CI:** all 97 tests pass on the gate's pull request (GitHub `ubuntu-latest`, Node 20, Postgres 16 service, per `ci.yml`), with no retries. The CI job takes under 3 minutes.
2. **Fault check:** the 5.1 faults are run on Scott's desktop (Windows, Postgres 16 in Docker, as LP1 was). Results are recorded fault by fault in the as-built note.
3. **Run time (standard rules 9 and 13):**
   - **Runtime and machine:** Scott's desktop on **Node 20**, run through `npx -y -p node@20 -- node node_modules/@playwright/test/cli.js test`. Record `node -v` from inside that run.
   - **Budget:** run the full default suite three times. The median must be under **60 seconds**. Time the whole command, including `npx` and server start.
   - **Record in the as-built note:** all three Node 20 wall times and their median, the Node 20 wall time for `--project=api` alone, the Node 26 wall time for the full run, and the CI job time.
   - If the median is 60 seconds or more, stop and report it. Do not raise `workers` or move tests on your own.
4. **Flake check (standard rule 15):** run the full suite two more times on top of the three timed runs, for five runs on Node 20 in all, with no failure in any of them. If any test fails in any run, stop and report the test and the run. Do not rerun it to get a pass.
5. **Diff review:** the only files changed are `playwright.config.js`, the four import lines in change B, the new `tests/support/test.js`, `tests/suite.spec.js` and `.github/dependabot.yml`, and the as-built note.
6. **After merge, Scott checks** that GitHub reports the Dependabot configuration with no errors (repo Insights, Dependency graph, Dependabot tab).
7. **Before merge,** Scott and chat Claude review the fault results.

### 5.3 After acceptance

Chat Claude opens a docs pull request that retires O-1, O-3 and O-4 in `docs/decisions.md`, using the measured times, and removes the rule 13 item under "Open against the standard". The builder does not edit `docs/decisions.md`.

## 6. Scratch run (standard rule 8)

Before this spec went to Scott, changes A to D and the three tests were applied to a scratch copy of main at d5a1396 and run.

- **Machine:** cloud sandbox, Linux, Postgres 16, Playwright 1.62.1 using the sandbox's Chromium headless shell build 1243 in place of the pinned 1234. Node 20.20.2 through `npx -y -p node@20`. The acceptance runs in 5.2 happen on Scott's desktop and in CI, not here.
- **Before (revision 1):** 92 tests, one worker, 66 seconds on Node 20 (Scott's desktop measured 71.1 seconds median for the same suite).
- **After (revision 1):** 95 tests passed in all three timed Node 20 runs: 33, 31 and 31 seconds of wall time. The `api` project alone took 11 seconds. Seven full runs with this configuration had no failure.
- **Faults:** G1 to G9 were each caught by an LP2 test (revision 1, before G10 and G11 existed). G1, G2 and G3 failed LP2-R1, G4 failed LP2-R3, and G5 to G9 failed LP2-R2.
- **Why the split:** an earlier trial with every file in one project at 4 workers failed 1 or 2 "writes nothing" tests in 3 of 3 runs (for example, `LP1-R6` expected a count of 5 and got 6). At 3 workers it failed once in 2 runs. The failures came from browser tests writing rows while the LP1 counters were open.
- **Revision 2 check (2026-12-03, same sandbox, main at 52d233c with PR #28):** change C's two projects applied to a scratch copy and listed with `playwright test --list`: 94 tests in 7 files, `workflow-pins.spec.js` in `api`. With `workflow-pins.spec.js` left out of `api`'s `testMatch` (the revision 1 lists): 92 tests in 6 files and no error, which is the silent drop G10 and G11 now catch. The full timed run was not repeated: the two added tests read two files and take under half a second.
- **Blocked request text:** Chromium reports an aborted `blockedbyclient` request as `net::ERR_BLOCKED_BY_CLIENT.Inspector`, which is why LP2-R1 matches on the prefix.
- **Pinning files found:** `playwright.config.js` (workers, retries, projects). `ci.yml` and `live-regression.yml` both run `npm run test:e2e` with no project or worker flags, so they need no change. `README.md` named the Upsun variables without their `env:` prefix and said to deploy with `upsun push`; both are fixed in this spec's own pull request, not by the builder.

## 7. Standard compliance (standard rule 10)

Checked against `ironfis1/standards/STANDARD.md` at 975e925.

| Rule | How this spec meets it |
|---|---|
| 1. Spec in the repo at `docs/build/<milestone>.md` | This file. |
| 2. A requirement change in chat is not an instruction | Section 2. |
| 3. One gate, report, stop | Section 2: one gate. |
| 4. Builder never edits the spec; writes the as-built | Section 2; `docs/build/LP2-as-built.md`. |
| 5. `docs/decisions.md` with tier, exposure, decisions, overrides | Present. This spec's pull request adds D-007 and corrects D-006 and O-4. 5.3 retires O-1, O-3 and O-4 after acceptance. |
| 6. Tier 1 independent fault check by chat Claude | Does not apply: Tier 2, override O-2. Chat Claude still reviews the fault results (5.2 item 7). |
| 7. Name the outcome, break it more than one way | Section 3 names each change's outcome. 5.1 breaks the hermetic outcome three ways, the isolation outcome three ways and the every-file-runs outcome two ways. |
| 8. Pinning files found, change set run in a scratch copy | Section 6. |
| 9. Runtime and machine for each acceptance run | 5.2: CI on `ubuntu-latest` with Node 20; Scott's desktop with Node 20 through `npx`, Postgres 16 in Docker. |
| 10. Standard compliance table | This section. |
| 11. Gate accepted by named faults | 5.1, G1 to G11. |
| 12. Literal values in tests | Section 2; section 4 states each value. |
| 13. Default run hermetic and under 60 seconds, CI under 3 minutes, `timeout-minutes` | Changes A to C; 5.2 item 3. `timeout-minutes: 3` in `ci.yml` stays from LP1. |
| 14. Live services on a schedule, not on every change | No test calls a live service. `live-regression.yml` stays manual. |
| 15. A flaky test is a defect | Change C removes CI's retry; 5.2 item 4 requires five clean runs. |
| 16. A fix includes a test that fails before and passes after | LP2-R1 to LP2-R3 fail on main before the change (no fixture, retries under CI, one project). |
| 17. Tier requirements | Tier 2: CI exists; security tests unchanged. |
| 18. A change in exposure is a gate | No exposure change. |
| 19. Adopted or forked code | None. |
| 20. Main protected, test check required, merge commits only | Set 2026-12-02 (LP1). |
| 21. Dependency updates grouped monthly, minor and patch, after a wait | Change D. Library defaults: change C sets `workers`, `retries` and `fullyParallel` explicitly rather than relying on defaults. |
