# LP2 as-built

## Gate 1, the only gate (branch `build/LP2`, 2026-12-03, spec revision 2)

### What was built

- **A:** `tests/support/test.js`, the hermetic fixture.
- **B:** the one import line in `api-mocked`, `logic`, `ui` and `verified-execution`.
- **C:** `playwright.config.js`: 2 workers, no retry outside `LIVE_BASE_URL`, projects `api` and `browser`. Comments updated to match.
- **D:** `.github/dependabot.yml`, copied from the spec's block.
- **Tests:** `tests/suite.spec.js`, LP2-R1 to LP2-R3. 97 tests in 8 files.
- The builder's diff review found only the files 5.2 item 5 lists.

### Deviations and choices

1. **Contexts a test makes itself.** "Every browser context" includes `browser.newContext()` and `browser.newPage()`, which the `context` fixture alone does not reach. An automatic fixture covers them, and LP2-R1 checks one. No existing test makes its own context. Because the fixture is automatic, LP2-R2 and LP2-R3 also start the browser.
2. **`testMatch` is a regular expression** per project, and LP2-R2 tests it on the full path, as Playwright does. If it is changed to a glob string, LP2-R2 fails.
3. **`LIVE_BASE_URL` was not run.** LP2-R1 takes the host from `baseURL`, and would load `/` on the live host. The live run now also uses two workers.

### Run times and flake check

Whole command, including `npx` and server start, on Scott's desktop (Windows, Postgres 16 in Docker), at 6b1f499. Node 20 is v20.20.2 (`npx -y -p node@20 -- node -v`), Node 26 is v26.13.0. CI retries are off.

| Run | Time | Result |
|---|---|---|
| Full suite, Node 20, timed runs 1 to 3 | 20.7, 21.3, 20.6 s | 97 passed each |
| **Median** (budget 60 s) | **20.7 s** | |
| Full suite, Node 20, flake runs 4 and 5 | 20.3, 20.2 s | 97 passed each |
| `--project=api`, Node 20 | 10.3 s | 47 passed |
| Full suite, Node 26 | 18.3 s | 97 passed |
| CI job at 6b1f499 (budget 3 minutes) | 107 s | 97 passed |

Five full runs on Node 20, no failure, nothing rerun. The `api` project was also run once, before the commit, and passed.

### Fault check

Run on Scott's desktop, Node v20.20.2, at 6b1f499. Each fault alone, full suite, reverted with `git checkout` (G11's new file deleted), clean tree confirmed after each. None committed. "Did not run" is D-007: the `browser` project is skipped when an `api` test fails.

| Fault | Change | Suite result | Tests that failed |
|---|---|---|---|
| G1 | `context.route` call removed | 1 failed, 50 did not run, 46 passed | LP2-R1 |
| G2 | aborts only the two font hosts | 1 failed, 50 did not run, 46 passed | LP2-R1 |
| G3 | `route.continue()` in place of the abort | 1 failed, 50 did not run, 46 passed | LP2-R1 |
| G4 | `ui.spec.js` takes `test` from `@playwright/test` | 1 failed, 50 did not run, 46 passed | LP2-R3 |
| G5 | `retries` 1 under `CI` | 1 failed, 50 did not run, 46 passed | LP2-R2 |
| G6 | `api` gets `workers: 2` | 1 failed, 50 did not run, 46 passed | LP2-R2 |
| G7 | `browser` loses `dependencies` | 3 failed, 94 passed | LP2-R2, LP1-R1 (recommendation), I5 in `ui.spec.js` |
| G8 | `api-hardening.spec.js` dropped from `api` | 1 failed, 50 did not run, 27 passed | LP2-R2 |
| G9 | global `workers: 1` | 1 failed, 50 did not run, 46 passed | LP2-R2 |
| G10 | `workflow-pins.spec.js` dropped from `api` | 1 failed, 50 did not run, 44 passed | LP2-R2 |
| G11 | new `tests/zz-extra.spec.js` in neither project | 1 failed, 50 did not run, 46 passed | LP2-R2 |
| X1 | own fault: `browser.newContext()` not covered by the fixture | 1 failed, 50 did not run, 46 passed | LP2-R1 |

Result: all 11 faults caught by an LP2 test. X1 is the builder's, for deviation 1, and was caught too.

### Open

- Before merge: Scott and chat Claude review the fault results (5.2 item 7).
- After merge: Scott checks GitHub's Dependabot tab for errors (5.2 item 6).
- After acceptance: chat Claude's pull request retires O-1, O-3 and O-4 (5.3).
