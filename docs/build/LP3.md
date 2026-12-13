# Milestone LP3: CI runs once per commit and caches the browser

Spec for Claude Code. Repo: `ironfis1/learners-permit-demo`. Follows `ironfis1/standards/STANDARD.md` at 975e925.

| Revision | Date | Change |
|---|---|---|
| 1 | 2026-12-04 | First version. |
| 2 | 2026-12-13 | Change C: a commit that changes only documentation skips jobs `test` and `workerd`. Tests LP3-R4 to LP3-R6, faults H14 to H25, acceptance 5.3. Asked for and approved by Scott on 2026-12-13 ("Yes, lets change D-008"); merging the pull request locks it. Written and built by chat in the same pull request, as LP6 revision 6 was. |

Status: revision 1 locked and built (see `LP3-as-built.md`). **Revision 2, awaiting Scott's lock:** merging its pull request locks it.

## 1. Why

On PR #29, the push run at 0d98318 hit the 3-minute CI limit in `npx playwright install --with-deps chromium`, still unfinished after 171 seconds, and no test ran. The same step took 28, 53 and 55 seconds in the runs that finished. A rerun passed, but the cause is unexplained and the required check was red until someone reran it by hand.

Two things in `ci.yml` make this likelier than it needs to be:

- **Every pull request commit runs CI twice,** once for `push` and once for `pull_request`, because both triggers cover every branch. Each run is another chance at a slow download, and either red run blocks the merge.
- **Every run downloads the browser and installs its system packages in one step.** The log cannot show which part was slow, and nothing is reused between runs.

This milestone changes `ci.yml` only. No production code changes.

## 2. Rules for the build

- Build on branch `build/LP3`, end with a pull request, then stop (standard rule 3). This milestone is one gate.
- Build only what this spec lists. If a requirement seems to need a change this spec does not name, stop and ask Scott for a spec revision (standard rule 2).
- Do not edit this spec, `docs/decisions.md` or `README.md`. At the end, write `docs/build/LP3-as-built.md`: what was built, deviations, the fault check fault by fault, and the measured times (standard rule 4).
- Change only `.github/workflows/ci.yml` and `tests/workflow-pins.spec.js`, plus the as-built note. No change under `src/`, `public/` or `.upsun/`, and none to `live-regression.yml`, `playwright.config.js` or any other test file.
- In `tests/workflow-pins.spec.js`, the two existing tests stay exactly as they are. New tests are added below them.
- No em dash character anywhere.
- Every new test name starts with the requirement ID it verifies.
- Every test asserts required values as literals (standard rule 12).

## 3. Changes

All in `.github/workflows/ci.yml`. The job keeps the id `test`, because branch protection requires the check by that name, and keeps `timeout-minutes: 3`.

**A. One run per pull request commit.** Outcome: each commit on a pull request runs CI exactly once, and main runs CI after every merge. The `on:` block becomes exactly:

```yaml
on:
  push:
    branches: ["main"]
  pull_request:
    branches: ["**"]
```

Consequence, recorded as D-008: a push to a branch with no pull request runs no CI. Builders open the pull request to get a run.

**B. Browser cached per Playwright version.** Outcomes: a run whose Playwright version is already cached downloads no browser; a cached browser is never used with a different Playwright version; system packages install on every run, in a step of their own. The single step `Install Playwright browsers` is replaced by these four steps, in this order, after `Install dependencies` and before `Run Playwright specs`:

```yaml
      - name: Read the Playwright version
        id: pw
        run: echo "version=$(node -p "require('@playwright/test/package.json').version")" >> "$GITHUB_OUTPUT"

      - name: Cache Playwright browsers
        id: pw-cache
        uses: actions/cache@0057852bfaa89a56745cba8c7296529d2fc39830 # v4.3.0
        with:
          path: ~/.cache/ms-playwright
          key: playwright-${{ runner.os }}-${{ steps.pw.outputs.version }}

      - name: Install Playwright system dependencies
        run: npx playwright install-deps chromium

      - name: Download Playwright browser
        if: steps.pw-cache.outputs.cache-hit != 'true'
        run: npx playwright install chromium
```

The version comes from the installed `@playwright/test`, so a Dependabot bump that changes it changes the key, and the next run downloads the matching browser. `actions/cache` is pinned to a full commit SHA, which the existing pin test requires; the SHA above is the `v4.3.0` tag, matching the v4 line of the repo's other actions.

**C. Documentation-only commits skip both suites (revision 2).** Outcomes: a pull request or a push to main that changes only documentation reports `test` and `workerd` as passing without running them; any other change, including documentation and code together, runs both; and if the check that decides fails, both run. Documentation means a path under `docs/` or ending in `.md`, the same files the Workers Builds watch paths skip (issue #56).

Why not a plain `paths-ignore`: `test` and `workerd` are required checks on main. A workflow that never starts on a docs-only pull request leaves both checks waiting forever, so the pull request cannot merge. A job skipped by its `if:` still reports, as skipped, and GitHub counts a skipped required check as passing.

The change, in `ci.yml`:

- A job `changes`, placed **last** in the file so job `test` stays first (LP3-R3), with `timeout-minutes: 2` and output `docs_only` from step `decide`. It checks out with `fetch-depth: 2` and `persist-credentials: false`. Step `List changed files` writes `git diff --name-only --no-renames "$base" HEAD` to `changed-files.txt`, where `base` is `HEAD^1` on a pull request (GitHub's merge commit, whose first parent is the base branch) and `github.event.before` on a push (fetched with `git fetch --depth=1`, passed through `env`, never written into the script). `--no-renames` lists a moved file under both paths, so moving code into `docs/` still counts as a code change. Step `Decide whether only docs changed` (`id: decide`) writes `docs_only=true` only when the list is not empty and every line matches `^docs/` or `\.md$`; otherwise `docs_only=false`.
- Jobs `test` and `workerd` each get `needs: changes` and `if: ${{ !cancelled() && needs.changes.outputs.docs_only != 'true' }}`. Without `!cancelled()`, a failed `changes` job would skip both suites, and skipped counts as passing. With it, a failed `changes` leaves `docs_only` empty and both suites run.

Cost: on a code change, the two suites start after `changes` finishes, about 10 to 15 seconds later (UNVERIFIED until the first run; 5.3 records it). Free on GitHub's public-repo runners.

**Not in this change, recorded as D-008:** no automatic retry of the install. A retry would hide a slow mirror the same way a test retry hides a flaky test (standard rule 15), and two attempts do not fit in 3 minutes. A slow install still fails the run; it should now be rare, and the log names the step.

## 4. Tests

Added to `tests/workflow-pins.spec.js`, which already runs in project `api` and reads workflow files with no browser and no server. It keeps taking `test` from `@playwright/test`. Read `ci.yml` as text; do not add a YAML library.

| ID | Requirement |
|---|---|
| LP3-R1 | The `on:` block of `ci.yml` (its lines up to the next top-level key, blank and comment lines left out) is exactly the four lines in change A. |
| LP3-R2 | `ci.yml` has the four steps of change B, found by name, in that order, all before the step that runs `npm run test:e2e`. The version step has `id: pw` and reads `require('@playwright/test/package.json').version`. The cache step has `id: pw-cache`, uses `actions/cache` at a 40-character SHA, has `path: ~/.cache/ms-playwright` and has `key: playwright-${{ runner.os }}-${{ steps.pw.outputs.version }}`. The system dependencies step runs `npx playwright install-deps chromium` and has no `if:`. The download step runs `npx playwright install chromium` with `if: steps.pw-cache.outputs.cache-hit != 'true'`. No step in `ci.yml` contains `--with-deps`. |
| LP3-R3 | The first job under `jobs:` has the id `test`, and it has `timeout-minutes: 3`. |
| LP3-R4 | (Revision 2.) Jobs `test` and `workerd` each have exactly `needs: changes` and `if: ${{ !cancelled() && needs.changes.outputs.docs_only != 'true' }}`. Job `changes` has output `docs_only: ${{ steps.decide.outputs.docs_only }}` and no `needs:` or `if:`. |
| LP3-R5 | (Revision 2.) The script of step `Decide whether only docs changed`, run in bash on a list of files, writes `docs_only=true` for `docs/decisions.md`; for `docs/build/LP3.md` and `README.md`; and for `docs/fixes/notes.txt`; and `docs_only=false` for `docs/decisions.md` with `src/server.js`; `src/server.js`; `src/docs/x.js`; `docsx/a.js`; `scripts/build.cmd`; `README.md` with `.github/workflows/ci.yml`; and an empty list. Skipped on Windows, which has no bash by default (standard rule 13). |
| LP3-R6 | (Revision 2.) Job `changes` checks out with `fetch-depth: 2` and `persist-credentials: false`. Step `List changed files` uses `HEAD^1` on a pull request, fetches and uses `$BEFORE` otherwise, takes `BEFORE` from `github.event.before` through `env`, has no `${{` in its script, and runs `git diff --name-only --no-renames "$base" HEAD > changed-files.txt`. |

The 97 existing tests stay as they are and pass. 100 tests in all, 50 in project `api`.

## 5. Acceptance

### 5.1 Fault check (standard rule 11)

Apply each fault alone to `ci.yml`, run the full suite, then revert it with `git checkout`. Commit none of them. Each fault must fail at least one LP3 test.

| Fault | Outcome it breaks | Change |
|---|---|---|
| H1 | Once per pull request commit | `push` branches back to `["**"]` |
| H2 | Once per pull request commit | `pull_request` trigger removed |
| H3 | Main runs after every merge | `push` trigger removed |
| H4 | Cached browser, no download | Cache step removed |
| H5 | Never a stale browser | Cache key without the Playwright version |
| H6 | Cached browser, no download | Download step's `if:` removed |
| H7 | Cached browser, no download | Download step's `if:` inverted to `== 'true'` |
| H8 | System packages every run | System dependencies step given the download step's `if:` |
| H9 | System packages in their own step | Download step back to `install --with-deps chromium` |
| H10 | Never a stale browser | Version step writes a hard-coded `1.62.1` |
| H11 | Required check unchanged | Job `timeout-minutes` raised to `10` |
| H12 | Required check unchanged | Job id renamed from `test` to `tests` |
| H13 | Every action pinned | Cache step uses `actions/cache@v4` |
| H14 | A failed decision never skips tests | `!cancelled() &&` removed from job `test`'s `if:` |
| H15 | Code changes run both suites | `needs: changes` removed from job `workerd` |
| H16 | A failed decision never skips tests | Both `if:` lines test `== 'false'` instead of `!= 'true'` |
| H17 | Code changes run both suites | Pattern `^docs/` loses its `^` |
| H18 | Code changes run both suites | Empty list counted as docs only (`-s` test removed) |
| H19 | Code changes run both suites | `--no-renames` removed |
| H20 | Code changes run both suites | Decide step always writes `docs_only=true` |
| H21 | Code changes run both suites | Pattern `\.md$` becomes `md$` |
| H22 | The whole change is checked | Pull request base `HEAD^1` becomes `HEAD` |
| H23 | The whole change is checked | `fetch-depth: 2` removed |
| H24 | Code changes run both suites | Job output `docs_only` hard-coded to `"true"` |
| H25 | The whole change is checked | `BEFORE` taken from `github.event.pull_request.base.sha` |

### 5.2 Gate acceptance

1. **CI, first commit (cache miss):** on the gate's pull request, the first commit has exactly one `test` run, triggered by `pull_request`. The download step runs. All 100 tests pass with no retries, and the job takes under 3 minutes. Record the job time and the times of the system dependencies and download steps.
2. **CI, second commit (cache hit):** the as-built note's commit has exactly one `test` run. Its cache step reports a hit and its download step is skipped. All 100 tests pass. Record the job time and the system dependencies step time.
3. **Fault check:** the 5.1 faults are run on Scott's desktop (Windows, Postgres 16 in Docker). Results are recorded fault by fault in the as-built note.
4. **Run time and flake check (standard rules 9, 13 and 15):** on Scott's desktop on **Node 20**, through `npx -y -p node@20 -- node node_modules/@playwright/test/cli.js test`, run the full default suite three times. Time the whole command. The median must be under 60 seconds, and no test may fail in any run. Record all three times, the median and `node -v`. If any test fails, stop and report it; do not rerun to get a pass.
5. **Diff review:** the only files changed are `.github/workflows/ci.yml`, `tests/workflow-pins.spec.js` (additions only) and the as-built note.
6. **After merge, Scott checks** that the push run on main appears, passes and saves the browser cache (its cache step's post-job log line), so pull requests opened later can start with a cache hit.
7. **Before merge,** Scott and chat Claude review the fault results.

### 5.3 Revision 2 acceptance

1. **Fault check:** H14 to H25, each applied alone to `ci.yml` and reverted, each fails the LP3 test the as-built note names. Run in the chat sandbox (Linux, Node 22) before the pull request opened; recorded in the as-built note.
2. **The revision's own pull request** changes `ci.yml` and a test file, so its run must show job `changes` with `docs_only=false`, and `test` and `workerd` both running and passing.
3. **Scott checks after merge:** the push run on main for the merge does the same as item 2 (the merge brings in code).
4. **The next docs-only pull request** shows job `changes` with `docs_only=true` and `test` and `workerd` as skipped, and GitHub lets it merge. Its merge's push run on main shows the same. Until then, that a skipped required check counts as passing rests on GitHub's documentation, UNVERIFIED in this repo.
5. **Before merge,** Scott and chat Claude review the fault results (O-2).

## 6. Scratch run (standard rule 8)

Before this spec went to Scott, change A, change B and the three tests were applied to a scratch copy of PR #29 at 0d98318, the content main will have once LP2 merges.

- **Machine:** cloud sandbox, Linux, Node v22.23.5, Playwright 1.62.1 from `npm ci`. Only `tests/workflow-pins.spec.js` was run, with `LIVE_BASE_URL` pointed at an unused port so no web server or database was needed; those tests read files only. The acceptance runs in 5.2 happen on Scott's desktop and in CI, not here.
- **Result:** `actionlint` passed on the changed `ci.yml`. All 5 tests in `workflow-pins.spec.js` passed in about 1 second. `playwright test --list` showed 100 tests in 8 files.
- **Faults:** H1 to H13 were each applied alone and each failed the LP3 test the table names: H1 to H3 failed LP3-R1, H4 to H10 failed LP3-R2, H11 and H12 failed LP3-R3, and H13 failed LP3-R2 and the existing pin test. The clean file failed nothing.
- **Version read:** `node -p "require('@playwright/test/package.json').version"` prints `1.62.1` after `npm ci`; the package exports its `package.json`, so the subpath is allowed.
- **Pinning files found:**
  - `tests/workflow-pins.spec.js`: requires every `uses:` line to be pinned to a full SHA. The new cache step is.
  - Branch protection: requires the check named `test`. The job id stays `test` (LP3-R3).
  - `playwright.config.js`: `workflow-pins.spec.js` is already in project `api`, and LP2-R2 lists it there. No config change is needed, which is why the tests go in this file and not a new one.
  - `.github/dependabot.yml`: the `github-actions` group will propose `actions/cache` minor and patch updates monthly, like the other actions.
  - `live-regression.yml` has the same combined install step and no `timeout-minutes`. It is manual and does not gate merges, so it is left alone here.
- **Not checkable here:** how long `install-deps` takes on `ubuntu-latest`, and whether a pull request's second run restores the first run's cache. GitHub lets a pull request's runs restore caches saved by earlier runs of the same pull request or by the default branch; 5.2 items 1, 2 and 6 measure it.
- **Cache safety:** a fork's pull request can only save caches scoped to its own pull request, so it cannot replace the browser that main's runs restore. `ci.yml` deploys nothing (Upsun deploys from main, D-006).

**Revision 2 pins found:** LP3-R3 requires `test` to be the first job, so job `changes` goes last; LP3-R1's `on:` block does not change; the pin test requires the new checkout step's SHA, which is the one the other jobs use; branch protection requires `test` and `workerd` by name (checked through the GitHub API on 2026-12-13: contexts `test` and `workerd`, strict false, admins enforced), and neither name changes. No test reads a `.md` file or anything under `docs/`, so skipping the suites on those files skips no check of them.

## 7. Standard compliance (standard rule 10)

Checked against `ironfis1/standards/STANDARD.md` at 975e925.

| Rule | How this spec meets it |
|---|---|
| 1. Spec in the repo at `docs/build/<milestone>.md` | This file. |
| 2. A requirement change in chat is not an instruction | Section 2. |
| 3. One gate, report, stop | Section 2: one gate. |
| 4. Builder never edits the spec; writes the as-built | Section 2; `docs/build/LP3-as-built.md`. |
| 5. `docs/decisions.md` | This spec's pull request adds D-008. |
| 6. Tier 1 independent fault check by chat Claude | Does not apply: Tier 2, override O-2. Chat Claude still reviews the fault results (5.2 item 7). |
| 7. Name the outcome, break it more than one way | Section 3 names each outcome. 5.1 breaks once-per-commit three ways, the cache four ways, the version key two ways and the required check two ways. |
| 8. Pinning files found, change set run in a scratch copy | Section 6. |
| 9. Runtime and machine for each acceptance run | 5.2: CI on `ubuntu-latest` with Node 20; Scott's desktop with Node 20 through `npx`, Postgres 16 in Docker. |
| 10. Standard compliance table | This section. |
| 11. Gate accepted by named faults | 5.1, H1 to H13. |
| 12. Literal values in tests | Section 4 states each value. |
| 13. Default run under 60 seconds, CI under 3 minutes, `timeout-minutes` | `timeout-minutes: 3` kept and tested (LP3-R3). The three added tests read one file each. |
| 14. Live services on a schedule | No test calls a live service. |
| 15. A flaky test is a defect | No retry added, to tests or to the install (D-008). 5.2 item 4 requires three clean runs. |
| 16. A fix includes a test that fails before and passes after | LP3-R1 and LP3-R2 fail on main before the change (both triggers on every branch, one combined install step). |
| 17. Tier requirements | Tier 2: CI kept; security tests unchanged. |
| 18. A change in exposure is a gate | No exposure change. |
| 19. Adopted or forked code | None. |
| 20. Main protected, test check required | The required check keeps its name (LP3-R3). |
| 21. Dependency updates grouped monthly | `actions/cache` is covered by the existing `github-actions` group. |

Revision 2, checked against `ironfis1/standards/STANDARD.md` at 3db2f52: rule 7, three outcomes in change C, broken twelve ways (H14 to H25); rule 8, pins listed after section 6; rule 11, faults H14 to H25; rule 12, LP3-R4 to LP3-R6 assert literals; rule 13, LP3-R5 skipped on win32 with the reason, the three tests read one file and run a short bash script; rule 14, no live service; rule 16, LP3-R4 to LP3-R6 fail on main before the change; rule 20, required check names unchanged. Rule 4 (builder never edits the spec): chat wrote this revision and the build in one pull request, as with LP6 revision 6; nothing in the build departs from this text.
