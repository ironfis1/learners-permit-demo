# Decisions

Standing decisions for learners-permit-demo, per `ironfis1/standards/STANDARD.md` rule 5.

## Tier and exposure

**Tier 2** (confirmed against the code in the 2026-11-30 Tier 2 review).

- **Who can reach it:** anyone, at the public Upsun URL. No sign-in.
- **What it can reach:** three Upsun project variables (`ANTHROPIC_API_KEY`, `SESSION_SECRET`, `ADMIN_RESET_TOKEN`) and one Postgres 16 database holding demo data: fake scenarios and whatever visitors post. Nothing personal. It does not touch any of Scott's accounts.
- **Exposed surface:** `GET /api/state`, `POST /api/review`, `POST /api/reset`, `POST /api/recommendation`, `POST /api/admin/reset`, `POST /mcp` (four read-only tools) and the static page.
- **Money:** every recommendation call spends on the Anthropic API. The Anthropic console spend cap on this app's key is set and has been since before the public deploy (Scott, 2026-12-01).
- **What would change the tier:** real or personal data, a credential that reaches one of Scott's accounts, any Claude account of Scott's connecting to `/mcp` (standard rule 18), or any other system reading from or writing to this app (D-011).

## Decisions

**D-001: `/mcp` stays public.** `/mcp` stays unauthenticated and reachable by anyone, as a public view of the demo. Scott removed the learners-permit-mcp connector from his Claude account on 2026-12-01, so nothing personal reads from it. Reconnecting any of Scott's Claude accounts to `/mcp` is an exposure change and reopens the tier (standard rule 18). (Revised 2026-12-01; the 2026-11-30 text said the connector stays attached.)

**D-002: Withdrawn 2026-12-01.** The 2026-11-30 decision that `/mcp` return only server-generated text existed only to protect Scott's connector. With the connector removed, it is dropped from LP1 (`docs/build/LP1.md` revision 2).

**D-003: `/mcp` shows all sessions combined.** The MCP tools read across every session, by design: they are a public view of a demo with fake data. One visitor's rows can move a category's stage in that view until the hourly reset. Accepted.

**D-004: The spend controls are the app-wide ceiling, the per-IP limit and the console cap.** The per-session limit is a convenience; any GET issues a new session, so it does not stop a script. The app's controls are the per-IP limit (30 per hour by default) and an app-wide ceiling on calls to Claude (150 per hour by default, LP5); the Anthropic console spend cap is the backstop. The ceiling turns a burst from many addresses into an hour of 429s for every visitor instead of an empty budget. (Revised 2026-12-05 with the LP5 spec; the earlier text named only the per-IP limit and the console cap.)

Live values, from the LP5 live check on 2026-12-06: `RATE_LIMIT_PER_SESSION_PER_HOUR` 100 (environment level; it overrides the 15 in `.upsun/config.yaml`), `RATE_LIMIT_PER_IP_PER_HOUR` 100 (project level), `RATE_LIMIT_RECOMMENDATIONS_PER_HOUR` 150 and `RATE_LIMIT_MCP_PER_IP_PER_HOUR` 60 (not set on Upsun, so the code defaults). Scott decided on 2026-12-06 to keep 100 per session and 100 per IP rather than return them to the code defaults of 15 and 30: the ceiling, not the per-IP limit, now bounds the hourly spend. The live check's 100 calls cost $0.33 in the Anthropic console, about $0.0033 per call. The worst hour is 150 calls, about $0.50; held every hour, about $12 a day, under the console cap.

**D-005: `SESSION_SECRET` fails closed in production.** With `NODE_ENV=production`, the server refuses to start if `SESSION_SECRET` is unset, empty or still the development default.

**D-006: Deploys run on merge to main.** Upsun deploys main when it changes on GitHub (observed 2026-12-02: after the LP1 Gate 2 and #26 merges, `upsun push -e main` reported production already up to date with both). Main is protected with the CI `test` check required (standard rule 20), so a merge, and with it a deploy, waits for green tests. A formal deploy gate is a Tier 1 requirement (standard rule 17), not a Tier 2 one. (Corrected 2026-12-02; the earlier text said deploys were manual through `upsun push`.) On Cloudflare, Workers Builds deploys main, and its build watch paths (Include `*`, Exclude `docs/*` and `*.md`, set in the dashboard 2026-12-13, issue #56) skip a push that changes only those files: the PR 57 merge (62aa110) made no build and no deployment. Cloudflare still builds a push with no file changes, 3000 or more file changes, or 20 or more commits.

**D-007: The row-counting tests run alone and first.** The LP1 tests in `api-security.spec.js` and `api-hardening.spec.js` count every row in `decisions_log` and one truncates it, so they run in their own Playwright project with one worker, before the browser tests run two at a time (LP2 change C). When one of them fails, Playwright skips the browser tests. Accepted: the run is red either way, and the security results are always reported. (Scott, 2026-12-02, by locking LP2.)

**D-008: CI runs once per pull request commit, with no install retry.** `ci.yml` runs on pull requests to any branch and on pushes to main only, so a branch push with no pull request runs no CI; builders open the pull request to get a run. The Playwright browser is cached per Playwright version, and system packages install in their own step. A slow install is not retried: it fails the run, the log names the step, and Scott reruns it by hand. Reason: on PR #29 the push run at 0d98318 timed out in the browser install after 171 seconds, and a retry would hide a slow mirror the way a test retry hides a flaky test (standard rule 15). (Scott, by locking LP3.) A commit that changes only documentation, every path under `docs/` or ending in `.md`, skips both suites: job `changes` lists the files, and jobs `test` and `workerd` are skipped by their `if:`, which GitHub counts as passing for a required check. A plain path filter would leave the required checks waiting forever. Any other change, including documentation and code together, runs both, and if `changes` fails both run. Reason: a docs-only change cannot break a test, and no test reads those files. (Scott, 2026-12-13, by merging LP3 revision 2.)

**D-009: The hermetic fixture also covers contexts a test makes itself.** `tests/support/test.js` blocks other hosts in the `context` fixture and, through an automatic fixture, in any context made with `browser.newContext()` or `browser.newPage()` during the test. LP2-R1 checks both. A consequence: every test that takes `test` from that file starts a browser, including the file-reading tests in `suite.spec.js`. Accepted: the cost is a fraction of a second, and no browser test can step outside the fixture. (LP2 deviation 1, reviewed by chat Claude and Scott before the 2026-12-04 merge.)

**D-010: The demo owns its experiments; `docs/PRINCIPLES.md` restates the definition.** The path from lab to production runs one way. (1) A feature or idea is built and tested in this demo first. It needs no change to the definition of The Learner's Permit, and no pull request in another repo, before it starts. The one condition is that it follows the Two-Axis Trust Model: Judgment Accuracy and Verified Execution stay separate and are never averaged together. (2) After an experiment, Scott decides whether its lesson goes into the definition, which he keeps outside this repo. (3) Production is Scott's Pipeline Sentinel and its judge, in a separate project. A lesson reaches them only through the definition, by Scott's choice, never straight from this demo (D-011). `docs/PRINCIPLES.md` is the definition's public statement for this demo. It may state facts about the demo at any time, such as its categories, its scenarios, which scenarios are planted, and the experiments it runs. What it says The Learner's Permit is changes only after the definition does, by pull request; Scott's merge is the approval. (Scott, 2026-12-04; amended 2026-12-04 for LP4; revised 2026-12-12, because the earlier text was misread as requiring a change to the definition before a feature could be built here.)

**D-011: Nothing depends on this app.** No other system reads a permit status from `/mcp` or the HTTP API, or writes to this app. The exposure in D-001 stays as it is (public, invented data, no account of Scott's connected), and an outage here stops nothing else. (Scott, 2026-12-04.)

**D-012: The next scenario is a fifth category, on recorded data only.** A software-delivery category (reviewing a finished build gate: approve it or send it back) is added the same way as the four that exist, with one planted Verified Execution failure. Invented, recorded data only: the app never runs model-written code. It is sized, and its measure of success named, before its spec is locked. (Scott, 2026-12-04.)

**D-013: The fifth category belongs to the same invented company, and every category has its own prompt frame.** Software Delivery is the work of the invented pest control company's in-house software team. `buildPrompt` takes its role and voice from a frame for each category: the four operations categories share one frame, so their prompts did not change, and Software Delivery has its own. No category speaks in another's voice. A Verified Execution failure in Software Delivery is a permanent revoke, as in the other four. (Scott, 2026-12-04, in the LP4 goals doc, `docs/build/LP4-goals.md`.)

**D-014: The audit trail holds only what the model wrote.** `POST /api/recommendation` signs each answer it issues, with an HMAC keyed by `SESSION_SECRET` over the session, the scenario, and the exact text and confidence. `POST /api/review` stores a recommendation only with a matching signature, and stores its three fields only. Reasons: Show Your Work means what the demo shows as the model's work is the model's work, and `/mcp` serves the audit trail to anyone (D-001, D-003), so text a visitor typed there would reach other people's agents. In this demo the reviewer only accepts or denies. Letting the reviewer edit the text is a future feature (issue #40) that keeps the model's original separate. (Scott, 2026-12-05, approving the LP5 goals doc, `docs/build/LP5-goals.md`.)

**D-015: The demo is hosted on Cloudflare, as a Worker, at no extra cost.** Revised 2026-12-08 (LP6 revision 2); the 2026-12-07 version ran the unchanged app in a container at about $7 a month and was never deployed. The Express app runs as one Cloudflare Worker, `learners-permit-demo`, on Scott's existing Workers Paid plan, through Cloudflare's Node HTTP adapter; static files are served by Workers Static Assets. Postgres 16 is on Neon's free plan, reached through Hyperdrive with query caching off. Every rate-limit count lives in one Durable Object, so the Worker's many copies share one set of counters; the live limits, and the Worker's burst guard, are the values in `wrangler.jsonc`. The Worker replaces any `X-Forwarded-For` a visitor sends with `CF-Connecting-IP`, so a visitor cannot choose their own rate-limit bucket. Without a real `SESSION_SECRET` the Worker answers every request 503 and runs no reset, because `process.exit()` does nothing on Cloudflare's runtime (D-005). The suite runs on Node and, in CI, on Cloudflare's runtime. The public link is `permit.reasinger.net`, a redirect to the `workers.dev` address; `/mcp` clients use the `workers.dev` address. Upsun keeps serving the old address for at most 14 days after the cutover, then is deleted (D-016). Reasons: leaving Upsun is about cost and the budget is $0 extra; a container would cost about $1.75 a month beyond the plan. (Scott, by approving `docs/build/LP6-goals.md` revision 2 on 2026-12-08 and locking `docs/build/LP6.md` revision 2.)

**D-016: Upsun is deprovisioned after the cutover, in a fixed order.** (1) Cloudflare passes LP6 live checks L1 to L6. (2) Upsun keeps serving the old address, unchanged, for at most 14 days while public links move to `permit.reasinger.net`. (3) Scott deletes the Upsun project, which takes its database and variables with it; the data is invented and is not kept. (4) Scott revokes the Anthropic key Upsun used. (5) A pull request removes `.upsun/` and `.environment` from the repo. Removing those files before step 3 would break Upsun's next build, so the order holds. Nothing on Scott's own machine is deleted as part of this, including any local `.env`. (Scott, by locking `docs/build/LP6.md`.)

### Candidates to test here

Not decided, not scheduled.

1. A reviewer's correction, with a few words of why, feeding the next recommendation in that category.
2. A model that grades Judgment, with a deterministic check that the grade was applied as stated.

## Overrides of the standard

Rule numbers refer to `ironfis1/standards/STANDARD.md` at 73f1c62.

**O-1: Retired 2026-12-04.** The 90-second default run budget is gone; rule 13's 60 seconds applies. LP2 split the suite into an `api` project at one worker and a `browser` project at two, and measured the full default run on Node 20 on Scott's desktop at 20.7 seconds median of three (20.7, 21.3, 20.6), with the CI job at 107 seconds (`docs/build/LP2-as-built.md`).

**O-2: Rule 6 does not apply (Tier 1 only).** This repo is Tier 2. Chat Claude still reviews fault results before a merge, as each spec states.

**O-3: Retired 2026-12-04.** `.github/dependabot.yml` (LP2 change D) groups npm and GitHub Actions updates monthly, minor and patch only, at least 5 days after release. Its first grouped pull request, #30, opened and merged on 2026-12-04.

**O-4: Retired 2026-12-04.** Every browser test takes `test` from `tests/support/test.js`, which aborts each request to a host other than `baseURL`'s, so the Google Fonts request no longer reaches the network (LP2 changes A and B; LP2-R1 and LP2-R3 check it). The fonts are still linked from `public/index.html`; the tests just never fetch them.

## Open against the standard

None.
