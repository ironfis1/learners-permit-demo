# Decisions

Standing decisions for learners-permit-demo, per `ironfis1/standards/STANDARD.md` rule 5.

## Tier and exposure

**Tier 2** (confirmed against the code in the 2026-11-30 Tier 2 review).

- **Who can reach it:** anyone, at the public Upsun URL. No sign-in.
- **What it can reach:** three Upsun project variables (`ANTHROPIC_API_KEY`, `SESSION_SECRET`, `ADMIN_RESET_TOKEN`) and one Postgres 16 database holding demo data: fake scenarios and whatever visitors post. Nothing personal. It does not touch any of Scott's accounts.
- **Exposed surface:** `GET /api/state`, `POST /api/review`, `POST /api/reset`, `POST /api/recommendation`, `POST /api/admin/reset`, `POST /mcp` (four read-only tools) and the static page.
- **Money:** every recommendation call spends on the Anthropic API. The Anthropic console spend cap on this app's key is set and has been since before the public deploy (Scott, 2026-12-01).
- **What would change the tier:** real or personal data, a credential that reaches one of Scott's accounts, or any Claude account of Scott's connecting to `/mcp` (standard rule 18).

## Decisions

**D-001: `/mcp` stays public.** `/mcp` stays unauthenticated and reachable by anyone, as a public view of the demo. Scott removed the learners-permit-mcp connector from his Claude account on 2026-12-01, so nothing personal reads from it. Reconnecting any of Scott's Claude accounts to `/mcp` is an exposure change and reopens the tier (standard rule 18). (Revised 2026-12-01; the 2026-11-30 text said the connector stays attached.)

**D-002: Withdrawn 2026-12-01.** The 2026-11-30 decision that `/mcp` return only server-generated text existed only to protect Scott's connector. With the connector removed, it is dropped from LP1 (`docs/build/LP1.md` revision 2).

**D-003: `/mcp` shows all sessions combined.** The MCP tools read across every session, by design: they are a public view of a demo with fake data. One visitor's rows can move a category's stage in that view until the hourly reset. Accepted.

**D-004: The spend controls are the per-IP limit and the console cap.** The per-session limit is a convenience; any GET issues a new session, so it does not stop a script. The per-IP limit (30 per hour) and the Anthropic console spend cap are the controls.

**D-005: `SESSION_SECRET` fails closed in production.** With `NODE_ENV=production`, the server refuses to start if `SESSION_SECRET` is unset, empty or still the development default.

**D-006: Deploys run on merge to main.** Upsun deploys main when it changes on GitHub (observed 2026-12-02: after the LP1 Gate 2 and #26 merges, `upsun push -e main` reported production already up to date with both). Main is protected with the CI `test` check required (standard rule 20), so a merge, and with it a deploy, waits for green tests. A formal deploy gate is a Tier 1 requirement (standard rule 17), not a Tier 2 one. (Corrected 2026-12-02; the earlier text said deploys were manual through `upsun push`.)

**D-007: The row-counting tests run alone and first.** The LP1 tests in `api-security.spec.js` and `api-hardening.spec.js` count every row in `decisions_log` and one truncates it, so they run in their own Playwright project with one worker, before the browser tests run two at a time (LP2 change C). When one of them fails, Playwright skips the browser tests. Accepted: the run is red either way, and the security results are always reported. (Scott, 2026-12-02, by locking LP2.)

**D-008: CI runs once per pull request commit, with no install retry.** `ci.yml` runs on pull requests to any branch and on pushes to main only, so a branch push with no pull request runs no CI; builders open the pull request to get a run. The Playwright browser is cached per Playwright version, and system packages install in their own step. A slow install is not retried: it fails the run, the log names the step, and Scott reruns it by hand. Reason: on PR #29 the push run at 0d98318 timed out in the browser install after 171 seconds, and a retry would hide a slow mirror the way a test retry hides a flaky test (standard rule 15). (Scott, by locking LP3.)

## Overrides of the standard

Rule numbers refer to `ironfis1/standards/STANDARD.md` at 73f1c62.

**O-1: Default run budget is 90 seconds, not 60 (rule 13).** Measured on Node 20 on Scott's desktop, median of three runs. The CI limit of 3 minutes stands. Reason: the suite is mostly Playwright browser tests run one at a time against one shared Postgres, because the UI tests reset global state. On Node 20 the 73 tests that existed before LP1 Gate 2 take 68.9 seconds on Scott's desktop, and run-to-run variation there is about 4 seconds. Getting under 60 means per-worker databases or a smaller browser suite, which is a milestone of its own: the suite rework, an open item below. (Scott approved an override 2026-12-01 at 75 seconds; raised to 90 on 2026-12-02 after the Node 20 measurement.)

**O-2: Rule 6 does not apply (Tier 1 only).** This repo is Tier 2. Chat Claude still reviews fault results before a merge, as each spec states.

**O-3: Dependency grouping deferred (rule 21).** No Dependabot configuration yet. Reason: outside LP1's scope. To be added in a later milestone.

**O-4: Older browser tests request Google Fonts (rule 13, hermetic default run).** `public/index.html` links fonts.googleapis.com, and the 50 browser tests written before LP1 (`api-mocked`, `logic`, `ui`, `verified-execution`) do not block outside hosts. The 23 Gate 1 tests request `/` through Playwright's request client to get a session, but never load the page in a browser, so they never request the fonts. The LP1-R15 tests block every host except 127.0.0.1. Checked by chat Claude on 2026-12-02 (cloud sandbox, Linux, Node 22, Postgres 16, Chromium headless shell 1243, against PR #24 at 3dd1472): with the font requests failing, all 50 older tests pass; with a font request that never answers, `page.goto("/")` waits on the stylesheet and times out, so every one of those tests would fail. A network that hangs on fonts.googleapis.com breaks the default run. Fixed in the suite rework: self-host the fonts, or block outside hosts in the Playwright config. (Scott, 2026-12-02.)

## Open against the standard

- Rule 13: suite rework to bring the default run back toward 60 seconds and retire O-1, and to make the browser tests hermetic and retire O-4 (self-host the fonts, or block outside hosts in the Playwright config). A later milestone.

