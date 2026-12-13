# LP3 as-built

## Gate 1, the only gate (branch `build/LP3`, 2026-12-04, spec revision 1)

### What was built

- **A:** `ci.yml` `on:` block: `push` on main only, `pull_request` on every branch.
- **B:** the step `Install Playwright browsers` replaced by the spec's four steps: read the Playwright version, cache `~/.cache/ms-playwright` with `actions/cache` at the v4.3.0 SHA, install system dependencies, download the browser on a cache miss.
- **Tests:** LP3-R1 to LP3-R3 added below the two existing tests in `tests/workflow-pins.spec.js`, which are unchanged. 100 tests in all, 50 in project `api`.
- **Diff review:** against main, only `.github/workflows/ci.yml` (18 lines added, 3 removed), `tests/workflow-pins.spec.js` (80 lines added, none removed) and this note.

### Deviations and notes

1. **Playwright is 1.65.1, not 1.62.1.** Dependabot's group update (PR #30) merged to main before this build, so the cache key is `playwright-Linux-1.65.1`. The spec's scratch run used 1.62.1. Fault H10 still writes the hard-coded `1.62.1` the spec names.
2. **LP3-R2 checks the steps of the first job only,** split at each `- ` under `steps:`. The `--with-deps` check covers every step of that job, which is the only job in `ci.yml`.
3. **Before the change, on main's `ci.yml`,** LP3-R1 and LP3-R2 failed and LP3-R3 passed (standard rule 16). LP3-R3 guards an existing value.
4. **Second CI run.** This note is the second commit, so its own run (5.2 item 2) is recorded in the pull request, not here.

### CI, first commit (5.2 item 1)

At d2852f6, one run: `pull_request`, run 47347149824. No `push` run.

| Step | Time |
|---|---|
| Cache Playwright browsers | 0 s, "Cache not found for input keys: playwright-Linux-1.65.1" |
| Install Playwright system dependencies | 11 s |
| Download Playwright browser | 9 s (ran) |
| Run Playwright specs | 31 s, 100 passed, no retries |
| Post Cache Playwright browsers | 4 s, "Cache saved with key: playwright-Linux-1.65.1" |
| **Job** (budget 3 minutes) | **80 s** |

### Run times and flake check (5.2 item 4)

Whole command, including `npx` and server start, on Scott's desktop (Windows, Postgres 16 in Docker), at d2852f6. Node v20.20.2 (`npx -y -p node@20 -- node -v`), Playwright 1.65.1.

| Run | Time | Result |
|---|---|---|
| Full suite, Node 20, runs 1 to 3 | 18.7, 20.7, 20.5 s | 100 passed each |
| **Median** (budget 60 s) | **20.5 s** | |

No test failed in any run; nothing was rerun.

### Fault check (5.2 item 3)

Run on Scott's desktop, Node v20.20.2, at d2852f6. Each fault alone in `ci.yml`, full suite, reverted with `git checkout`, clean tree confirmed after each. None committed. "Did not run" is D-007: the `browser` project is skipped when an `api` test fails.

| Fault | Change | Suite result | Tests that failed |
|---|---|---|---|
| H1 | `push` branches back to `["**"]` | 1 failed, 50 did not run, 49 passed | LP3-R1 |
| H2 | `pull_request` trigger removed | 1 failed, 50 did not run, 49 passed | LP3-R1 |
| H3 | `push` trigger removed | 1 failed, 50 did not run, 49 passed | LP3-R1 |
| H4 | cache step removed | 1 failed, 50 did not run, 49 passed | LP3-R2 |
| H5 | cache key without the Playwright version | 1 failed, 50 did not run, 49 passed | LP3-R2 |
| H6 | download step's `if:` removed | 1 failed, 50 did not run, 49 passed | LP3-R2 |
| H7 | download step's `if:` inverted to `== 'true'` | 1 failed, 50 did not run, 49 passed | LP3-R2 |
| H8 | system dependencies step given the download step's `if:` | 1 failed, 50 did not run, 49 passed | LP3-R2 |
| H9 | download step back to `install --with-deps chromium` | 1 failed, 50 did not run, 49 passed | LP3-R2 |
| H10 | version step writes a hard-coded `1.62.1` | 1 failed, 50 did not run, 49 passed | LP3-R2 |
| H11 | job `timeout-minutes` raised to `10` | 1 failed, 50 did not run, 49 passed | LP3-R3 |
| H12 | job id renamed from `test` to `tests` | 1 failed, 50 did not run, 49 passed | LP3-R3 |
| H13 | cache step uses `actions/cache@v4` | 2 failed, 50 did not run, 48 passed | LP3-R2, "every action is pinned to a full commit SHA" |

Result: all 13 faults caught by an LP3 test, each by the test the spec's scratch run named.

### Open

- Before merge: Scott and chat Claude review the fault results (5.2 item 7).
- After merge: Scott checks that the push run on main passes and saves the browser cache (5.2 item 6).

## Revision 2 (branch `claude/project-thread-rc0qeu`, 2026-12-13)

Written and built by chat in one pull request, as LP6 revision 6 was.

### What was built

- **C:** job `changes` added last in `ci.yml`; jobs `test` and `workerd` given `needs: changes` and the `if:` in change C. `docs/decisions.md` D-008 extended.
- **Tests:** LP3-R4 to LP3-R6 added at the end of `tests/workflow-pins.spec.js`, with `node:os` and `node:child_process` required at the top. The five tests above them are unchanged.

### Deviations

None.

### Before the change (standard rule 16)

With main's `ci.yml` (62aa110) and the new tests, LP3-R4, LP3-R5 and LP3-R6 fail; LP3-R1 to LP3-R3 and the two pin tests pass.

### Fault check (5.3 item 1)

Chat sandbox, Linux, Node v22.23.5, Playwright from `npm ci`, `tests/workflow-pins.spec.js` only (it reads files and runs bash; no server). Each fault applied alone to `ci.yml`, then the file restored.

| Fault | Failed |
|---|---|
| H14 | LP3-R4 |
| H15 | LP3-R4 |
| H16 | LP3-R4 |
| H17 | LP3-R5 |
| H18 | LP3-R5 |
| H19 | LP3-R6 |
| H20 | LP3-R5 |
| H21 | LP3-R5 |
| H22 | LP3-R6 |
| H23 | LP3-R6 |
| H24 | LP3-R4 |
| H25 | LP3-R6 |
| clean | nothing; 8 of 8 passed |

### CI on this pull request (5.3 item 2)

Recorded in the pull request.
