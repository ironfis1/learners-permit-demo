# Milestone LP6: move hosting from Upsun to Cloudflare

Spec for Claude Code. Repo: `ironfis1/learners-permit-demo`. Follows `ironfis1/standards/STANDARD.md` at 03f3f95. Goals: `docs/build/LP6-goals.md`, awaiting Scott's approval.

| Revision | Date | Change |
|---|---|---|
| 1 | 2026-12-07 | First version, written on the goals doc's recommended answers to Q1 and Q3, and Scott's answer to Q2: `permit.reasinger.net`, as a redirect to the `workers.dev` address. |

Status: **revision 1, awaiting Scott's lock.** Merging this spec's pull request approves the goals doc and locks the spec. Three gates, each on Scott's go. Gate 1 is built by Claude Code. Gate 2 is run by Scott with exact commands from chat. Gate 3 is built by Claude Code after Gate 2 passes.

## 1. Why

The demo moves from Upsun to Cloudflare with no change to what it does. The Node app runs unchanged in one Cloudflare Container behind a small Worker; Postgres moves to Neon (goals Q1).

LP6 succeeds when the live demo runs on Cloudflare with the same behavior and the same spend bound as on Upsun, the limits are written in the repo, and Upsun is gone.

- **Gate 1, build:** the image, the Worker, `wrangler.jsonc`, a CI job that builds and starts the image, a spoof check in the burst workflow, and tests. Deploys nothing.
- **Gate 2, cutover:** accounts, secrets, first deploy, Workers Builds, live checks. Upsun keeps serving the old address throughout.
- **Gate 3, finish:** the page's address, the README, the last live checks, then Upsun's files removed once Scott retires it (goals Q3).

## 2. Rules for all gates

- Build Gate 1 on branch `build/LP6-gate1` and Gate 3 on `build/LP6-gate3`. Each ends with a pull request, then stop (standard rule 3).
- Build only what this spec lists. If a requirement seems to need a change this spec does not name, stop and ask Scott for a spec revision (standard rule 2).
- Do not edit this spec, `docs/build/LP6-goals.md`, `docs/decisions.md` or `docs/PRINCIPLES.md`. At the end of each gate, add that gate's section to `docs/build/LP6-as-built.md` (standard rule 4).
- Nothing under `src/` changes in Gates 1 and 2. Nothing under `public/` changes until Gate 3.
- No test reaches anything outside 127.0.0.1. No real secret in any test, fixture, workflow or config file. No test spends on the Anthropic API.
- **Scott's local `.env` is never deleted, moved, renamed or overwritten** by any LP6 step, command or prompt. It is untracked (`.gitignore`) and holds a key that has no other copy. No step runs `git clean` with `-x` or `-X`, which would delete it. `.environment`, which Gate 3 removes, is a different file: Upsun's tracked startup script. Secrets for Cloudflare are typed or piped into `wrangler secret put`, never written into `.env` or read from it.
- No new npm dependency. `wrangler` is run with `npx wrangler@4.171.1`, never added to `package.json`, so CI's install and Upsun's build are unchanged.
- No em dash character anywhere.
- **One name.** Everything LP6 creates is named `learners-permit-demo`, the repo's name: the Worker, the local image tag, the Neon project, the Anthropic key, and Scott's local clone (renamed from its old folder name before Gate 1). Where a system allows no hyphen, it is `learners_permit_demo`. Two names stay as they are, because changing them changes the app or its tests: the MCP server's name, `learners-permit-mcp`, which clients see, and the CI database names. The public link is `permit.reasinger.net`, a redirect to the `workers.dev` address (goals Q2).
- Every new test name starts with the requirement ID it verifies, for example `LP6-R1: ...`. Tests assert literals (standard rule 12).
- New tests go in one new file, `tests/cloudflare.spec.js`, in project `api`, taking `test` from `@playwright/test`. It reads files and calls `forApp` directly: no browser, no server.

## 3. Gate 1: build

### 3.1 Changes

**A. The image.** Outcome: the app as it is, in production mode, with production dependencies only, as a non-root user, and nothing else from the repo. New file `Dockerfile`, with a header comment citing LP6, and exactly these instructions:

```dockerfile
FROM node:20-slim
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8080
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY src ./src
COPY public ./public
USER node
EXPOSE 8080
CMD ["node", "src/server.js"]
```

New file `.dockerignore`, an allowlist, exactly:

```
*
!package.json
!package-lock.json
!src/
!public/
```

So `.env`, `tests/`, `docs/` and `.git/` never reach the image. `NODE_ENV=production` turns on the D-005 refusal.

**B. The visitor's address.** Outcome: the app's `req.ip` is the address Cloudflare's edge saw, and a visitor cannot choose their own rate-limit bucket. New file `cloudflare/client-ip.js`, CommonJS, exporting `forApp(request)`: it returns a new `Request` with the same method, URL, headers and body, except that `X-Forwarded-For` is removed and, if the request has `CF-Connecting-IP`, set to exactly that value. With no `CF-Connecting-IP`, the result has no `X-Forwarded-For`. A header comment says why: `src/server.js` trusts one hop, so the last `X-Forwarded-For` entry is the address every limiter keys on.

**C. The Worker and its Durable Object.** Outcome: every request reaches one container running the current image, the container is started with the app's settings and nothing else, it sleeps only when no rate-limit count can be lost, and the hourly reset still runs. New file `cloudflare/worker.mjs`, using the Durable Object Container API (`this.ctx.container`; the older `@cloudflare/containers` package is deprecated and is not used):

- `APP_PORT` 8080. `INACTIVITY_MS` written as `65 * 60 * 1000`, with a comment that it is longer than the limiters' one-hour window.
- `PASSED_TO_APP`, exactly and in this order: `ANTHROPIC_API_KEY`, `SESSION_SECRET`, `ADMIN_RESET_TOKEN`, `DATABASE_URL`, `RATE_LIMIT_PER_SESSION_PER_HOUR`, `RATE_LIMIT_PER_IP_PER_HOUR`, `RATE_LIMIT_RECOMMENDATIONS_PER_HOUR`, `RATE_LIMIT_MCP_PER_IP_PER_HOUR`. A comment says `LP_ANTHROPIC_BASE_URL` is never passed.
- Class `App extends DurableObject`. Its `fetch(request)`:
  1. If the container is running and `inspect()` shows an image other than `this.ctx.container.images.base`, `destroy()` it. (A Durable Object-managed container does not take part in Cloudflare's rollouts, so without this a deploy never replaces the running app.)
  2. If the container is not running, `start({ image, instance: "lite", enableInternet: true, env })`, where `env` holds each `PASSED_TO_APP` name that is set, as a string.
  3. `setInactivityTimeout(INACTIVITY_MS)`.
  4. Wait until `HEAD /learners-permit-demo-og.png` on port 8080 answers 2xx, polling every 200 ms, at most 100 times. Concurrent requests share one wait. HEAD on a static file issues no session.
  5. Forward the request to port 8080 and return the answer unchanged.
  6. If step 4 times out or step 5 throws, answer 503 with the body exactly `{"error":"The demo is starting. Try again in a moment."}` and `content-type: application/json`, and start a fresh wait on the next request.
- Default export:
  - `fetch(request, env)` returns `env.APP.getByName("main").fetch(forApp(request))`.
  - `scheduled(controller, env)` sends `POST http://app/api/admin/reset` with `X-Admin-Token: env.ADMIN_RESET_TOKEN` through `env.APP.getByName("main")`, and throws if the answer is not 2xx, so the failure shows in the Worker's logs.
- `"main"` is the only Durable Object name in the file.

**D. `wrangler.jsonc`.** Outcome: the deployment is described in the repo, including every live limit. New file at the repo root. Whole-line `//` comments only, so a test can strip them and parse JSON. Its keys:

| Key | Value |
|---|---|
| `name` | `"learners-permit-demo"` |
| `main` | `"cloudflare/worker.mjs"` |
| `compatibility_date` | `"2026-12-01"` |
| `workers_dev` | `true` |
| `containers` | `[{ "class_name": "App", "scheduling_policy": "durable_object", "images": { "base": { "dockerfile": "./Dockerfile" } } }]` |
| `durable_objects` | `{ "bindings": [{ "name": "APP", "class_name": "App" }] }` |
| `exports` | `{ "App": { "type": "durable-object", "storage": "sqlite" } }` |
| `triggers` | `{ "crons": ["0 * * * *"] }` |
| `vars` | `RATE_LIMIT_PER_SESSION_PER_HOUR` `"100"`, `RATE_LIMIT_PER_IP_PER_HOUR` `"100"`, `RATE_LIMIT_RECOMMENDATIONS_PER_HOUR` `"150"`, `RATE_LIMIT_MCP_PER_IP_PER_HOUR` `"60"` |
| `observability` | `{ "enabled": true }` |

A comment above `vars` says these are the live limits of D-004. A comment at the top says secrets are set with `wrangler secret put`, never here. `max_instances` is not set: Wrangler rejects it for Durable Object-managed containers, and the single name `"main"` is what keeps it to one container.

**E. CI job `image`.** Outcome: every pull request builds the image and proves it starts, fails closed and serves the app. In `.github/workflows/ci.yml`, after job `test`, add job `image`: `runs-on: ubuntu-latest`, `timeout-minutes: 3`, a `postgres:16` service as in `test` (database `learners_permit_image`), `DATABASE_URL` pointing at it on 127.0.0.1, and these steps:

1. `actions/checkout`, pinned to the same SHA as in `test`, with `persist-credentials: false`.
2. `Build the image`: `docker build -t learners-permit-demo .`
3. `The image refuses to start without SESSION_SECRET`: run it with `--network host` and only `DATABASE_URL`; the step passes only if it exits 1 and its output contains `Refusing to start: SESSION_SECRET is unset or still the development default in production.`
4. `The image serves the page and the state as a non-root user`: run it detached as `app` with `DATABASE_URL` and `SESSION_SECRET=ci-image-secret-not-for-production`; poll `GET /` up to 50 times, 200 ms apart; then `GET /` with a cookie jar, `GET /api/state` with that jar must return exactly `{"reviewed":[],"revokedCategories":[]}`, and `docker exec app whoami` must print `node`.
5. `Container log on failure`, `if: failure()`: `docker logs app || true`.

Job `test` does not change, so LP3-R1 to LP3-R3 still hold. Scott adds `image` as a required check on main (section 4, step 8).

**F. Spoof check in `burst-spend-check.yml`.** Outcome: the live check can show that a visitor who writes their own `X-Forwarded-For` does not escape the per-IP limit. Add input `spoof_check` (string, default `"false"`), passed to the step as `SPOOF`. When it is `"true"`, after visitors A and B and before the existing no-200 check, visitor C loads the page for a fresh session and makes one `POST /api/recommendation` for id 1 with `X-Forwarded-For: 192.0.2.77`. The job fails with an error naming visitor C unless that call answers 429. Nothing else in the workflow changes.

**G. The new spec file runs.** In `playwright.config.js`, project `api`'s `testMatch` becomes `/[\\/](api-security|api-hardening|cloudflare|mcp-security|suite|workflow-pins)\.spec\.js$/`. In `tests/suite.spec.js`, `API_FILES` gains `"cloudflare.spec.js"` after `"api-hardening.spec.js"`. Nothing else in either file changes.

### 3.2 Tests

| ID | Requirement |
|---|---|
| LP6-R1 | `forApp` on a `POST` to `https://demo.example/api/recommendation?x=1` with `X-Forwarded-For: 203.0.113.9, 10.0.0.1`, `CF-Connecting-IP: 198.51.100.7`, `cookie: sid=abc`, `content-type: application/json` and body `{"id":3}`: the result's `X-Forwarded-For` is exactly `198.51.100.7`, and its method, URL, cookie, content type and body are unchanged. `forApp` on a request with `X-Forwarded-For: 203.0.113.9` and no `CF-Connecting-IP`: the result has no `X-Forwarded-For`. |
| LP6-R2 | `wrangler.jsonc`, comments stripped and parsed: `main` is `"cloudflare/worker.mjs"`; `vars` deep-equals the four limits of change D; `triggers` deep-equals `{ crons: ["0 * * * *"] }`; `containers` and `durable_objects` deep-equal change D's values. |
| LP6-R3 | `cloudflare/worker.mjs`, read as text: every `getByName("...")` names `"main"`, and there are exactly two; it contains `.fetch(forApp(request))`, `const INACTIVITY_MS = 65 * 60 * 1000;` and `instance: "lite"`; the names in `PASSED_TO_APP` are exactly change C's eight, in order; the text `"LP_ANTHROPIC_BASE_URL"` does not appear. |
| LP6-R4 | `Dockerfile`, comment and blank lines dropped, equals change A's eleven lines exactly; `.dockerignore`, blank lines dropped, equals change A's five lines exactly. |

The 115 existing tests stay as they are and pass, which makes 119. All four new tests fail on main before the change (standard rule 16): LP6-R1 because `cloudflare/client-ip.js` does not exist, the others because their files do not.

### 3.3 Fault check (standard rule 11)

Apply each fault alone, run the full suite, then revert it with `git checkout`. Commit none of them. Each fault must fail at least one LP6 test.

| Fault | Outcome it breaks | Change |
|---|---|---|
| M1 | The app sees the edge's address | The Worker forwards `request` instead of `forApp(request)` |
| M2 | A visitor cannot pick their bucket | `forApp` appends `CF-Connecting-IP` to the visitor's `X-Forwarded-For` instead of replacing it |
| M3 | The test-only stub override never reaches production | `"LP_ANTHROPIC_BASE_URL"` added to `PASSED_TO_APP` |
| M4 | The live limits are the written ones | `RATE_LIMIT_PER_IP_PER_HOUR` set to `"30"` in `wrangler.jsonc` |
| M5 | Only the app reaches the image | The `*` line removed from `.dockerignore` |
| M6 | The image fails closed | `ENV NODE_ENV=production` removed from the `Dockerfile` |
| M7 | The hourly reset still runs | The `triggers` entry removed from `wrangler.jsonc` |
| M8 | A sleep never loses a live count | `INACTIVITY_MS` set to `30 * 60 * 1000` |
| M9 | One container | The cron handler uses `getByName("reset")` |
| M10 | The app runs as a non-root user | `USER node` removed from the `Dockerfile` |

M6 and M10 should also fail CI job `image`. The builder notes, for each, whether the job was run against the fault (by pushing it to a scratch branch with a pull request, then closing it) or not.

### 3.4 Gate 1 acceptance

1. **CI:** both jobs pass on the gate's pull request. Job `test`: all 119 tests, no retries, under 3 minutes. Job `image`: under 3 minutes.
2. **Fault check:** M1 to M10 on Scott's desktop (Windows, Postgres 16 in Docker). Results recorded fault by fault in the as-built note.
3. **Run time and flake check (standard rules 9, 13 and 15):** on Scott's desktop, on **Node 20**, run `npx -y -p node@20 -- node node_modules/@playwright/test/cli.js test` three times, timing the whole command. The median must be under 60 seconds, and no test may fail in any run. Record all three times, the median and `node -v`. If any test fails, stop and report it. Do not rerun to get a pass.
4. **The image on Scott's desktop:** `docker build -t learners-permit-demo .` succeeds, and a container from it, run against the `lp-pg` database with a `SESSION_SECRET`, answers `GET /` with 200. Record the image size.
5. **Diff review:** the only files changed are `Dockerfile`, `.dockerignore`, `cloudflare/client-ip.js`, `cloudflare/worker.mjs`, `wrangler.jsonc`, `.github/workflows/ci.yml`, `.github/workflows/burst-spend-check.yml`, `playwright.config.js` (the one `testMatch` line), `tests/suite.spec.js` (the one `API_FILES` line), the new `tests/cloudflare.spec.js` and the as-built note.
6. **Before merge,** Scott and chat Claude review the fault results.

Merging Gate 1 deploys nothing to Cloudflare, since Workers Builds is not yet connected. Upsun deploys main as before and ignores the new files.

## 4. Gate 2: cutover (Scott, with commands from chat)

Chat gives Scott each command whole and ready to paste, at the time, in PowerShell from his local clone, `learners-permit-demo` (section 2), on main after Gate 1 merges. Docker Desktop must be running for step 4. Upsun is not touched in this gate.

1. **Cloudflare:** the Workers Paid plan on Scott's account (Containers need it).
2. **Neon (goals Q1):** a project named `learners-permit-demo` on the free plan, Postgres 16, region AWS US East (Ohio), with a database named `learners_permit_demo` (Postgres names take no hyphen). Keep its connection string for `pg` (with `sslmode=require`). Nothing is created in it by hand: `initDb()` makes the table on the app's first start.
3. **Anthropic:** a new API key named `learners-permit-demo` for the Cloudflare deployment, in the same workspace as the current key, and Scott confirms the console spend cap covers it. The Upsun key is revoked when Upsun is retired.
4. **First deploy:** `npx wrangler@4.171.1 login`, then `npx wrangler@4.171.1 deploy` from Scott's desktop. The Worker answers 503 until the secrets are set, because the app refuses to start without `SESSION_SECRET`.
5. **Secrets:** `npx wrangler@4.171.1 secret put` for `ANTHROPIC_API_KEY`, `DATABASE_URL`, `SESSION_SECRET` and `ADMIN_RESET_TOKEN`. The last two are new random values made with Node's `crypto.randomBytes(32)` and piped straight in, so they never show on screen.
6. **Workers Builds:** connect the Worker to `ironfis1/learners-permit-demo`, branch `main`, deploy command `npx wrangler deploy`, builds for other branches turned off. From here on, a merge to main deploys to Cloudflare, as it does to Upsun.
7. **Live checks** against the `workers.dev` address:

| # | Check | Pass |
|---|---|---|
| L1 | `GET /`, `GET /api/state` with the cookie from it, and `tools/list` on `POST /mcp` | 200, 200 with `{"reviewed":[],"revokedCategories":[]}`, 200 listing four tools |
| L2 | In a browser: scenario 1, Get Recommendation, Mark Correct, Verified Execution: Confirmed, then reload | The review is on the audit trail after the reload |
| L3 | `burst-spend-check.yml` with the new address, `calls_per_session` 101, `spoof_check` true | Visitor A: calls 1 to 100 answer 200, call 101 answers 429. Visitor B: every call 429. Visitor C: 429. Scott notes the spend from the Anthropic console |
| L4 | Right after L3, one recommendation call from Scott's own machine, a different address | 200 |
| L5 | After the next top of the hour | The Worker's logs show the scheduled run with no error, and the L2 review is gone from `GET /api/state` |

L3 and L4 together show the per-IP limit is keyed by the real visitor: A's address used it up, a spoofed address on the same connection did not escape it, and a different real address was not caught by it. L3 makes about 100 real calls, about $0.33 at D-004's measured cost.

8. **Required check:** Scott adds `image` to main's required checks.
9. **The public link (goals Q2):** `reasinger.net`'s DNS stays where it is. Scott adds `permit.reasinger.net` at that host with a permanent redirect, path kept, to the `workers.dev` address. Chat gives the exact steps once the address is known. **L-R:** `https://permit.reasinger.net/` and `https://permit.reasinger.net/api/state` each answer 301 with a `Location` on the `workers.dev` address and the same path. `/mcp` clients are given the `workers.dev` address, because a 301 does not carry a POST.

If any live check fails, stop. Nothing changes for visitors: the old address still serves from Upsun. Chat records the results in the as-built note.

## 5. Gate 3: finish

### 5.1 Changes (Claude Code, on Scott's go after Gate 2 passes)

**H. The page names its new address.** In `public/index.html`, `og:url` and `og:image` use the `workers.dev` address from Gate 2, the address that serves the page. `permit.reasinger.net` is the link to share; it redirects there (section 4, step 9).

**I.** Not used: with the public link a redirect, `wrangler.jsonc` gets no custom domain.

**J. Text that names Upsun as the host.** Comments only, no code: `src/server.js` (the `trust proxy` comment says the hop is the Worker, which sets `X-Forwarded-For` from `CF-Connecting-IP`; the setting stays 1), `src/db/pool.js` (`DATABASE_URL` comes from a Worker secret), `src/mcp/server.js` and `src/routes/recommendation.js` (the routing layer). `package.json`'s `description`. `README.md`: the deploy section describes Cloudflare and Neon with the `wrangler` commands, and the live limits point to `wrangler.jsonc`. `.github/workflows/live-regression.yml` and `playwright.config.js`: the example address in comments and the input description.

### 5.2 Acceptance

1. CI green on both jobs; all 119 tests pass. The diff touches only the files named in 5.1 and the as-built note, and in `src/` changes comments only.
2. **L6:** after the merge, the live page shows the new `og:url` within 15 minutes, which shows a merge replaces the running container (change C, step 1). L-R is repeated.
3. **L7:** after 7 days, chat records the Cloudflare usage from the dashboard, scaled to a month (goals criterion 7: at most $10).

### 5.3 Retiring Upsun (goals Q3, D-016)

Upsun keeps serving the old address, unchanged, until Scott has updated his public links, at most 14 days after Gate 2. Then, with commands from chat: Scott deletes the Upsun project and revokes the Upsun Anthropic key. Before the delete, Scott confirms the Cloudflare deployment has passed L1 to L6 and that nothing he needs lives only on Upsun (its variables hold no value that is not also set on Cloudflare or kept elsewhere). The delete removes Upsun's database with it; its data is invented and is not kept. Then a last pull request (chat) removes `.upsun/` and `.environment`, removes the Upsun lines left in the README, and updates `docs/decisions.md` (section 6). Removing `.upsun/` before the Upsun project is deleted would break Upsun's next build, so the order holds.

## 6. Decisions

This spec's pull request adds **D-015** and **D-016** to `docs/decisions.md`. The retiring pull request (5.3) rewrites the Tier and exposure section for Cloudflare and Neon, revises D-006 (Workers Builds deploys main), and revises D-004 to say the live limits are the values in `wrangler.jsonc`.

## 7. Scratch run (standard rule 8)

Before this spec went to Scott, changes A to G and the four tests were applied to a scratch copy of main at 971d422 and run. The patch is kept outside the repo for chat's review.

- **Machine:** cloud sandbox, Linux, Node v22.23.5 for the suite, Postgres 16, Docker 29.9.3, Wrangler 4.171.1, Playwright 1.65.1 from `npm ci` using the sandbox's Chromium build 1243 in place of the pinned 1255.
- **Image:** builds from `node:20-slim` and runs Node v20.20.2. Without `SESSION_SECRET` it exits 1 with the D-005 line. With one it serves `GET /` 200, `GET /api/state` 200 with an empty state, `POST /api/admin/reset` 200 with the token, and `tools/list` on `/mcp` 200. It runs as `node` and used 36 MiB of memory at rest, well inside `lite`'s 256 MiB. The sandbox's network proxy kept `npm ci` from reaching the registry inside `docker build`, so the scratch image copied in `node_modules` installed outside it; CI job `image` runs the real `Dockerfile`. CI job `image`'s steps 3 and 4 were run by hand against that image and passed.
- **Found while building the image:** with no network, `npm ci` printed "Exit handler never called!" and the `RUN` step still succeeded, so the image built with no `node_modules` and failed only at start. CI job `image` starts the container, so it catches an image like that before merge.
- **Worker, Durable Object and container, locally under `wrangler dev`:** the Worker started the container through the Durable Object; `GET /` answered 200 in 0.9 s from cold, `GET /api/state` 200 against Postgres, and the scheduled handler ran the reset. `inspect()` reports the same image reference as `images.base`, which change C step 1 compares.
- **Found under `wrangler dev`:** with the request forwarded as is (fault M1), three calls each sending a different `X-Forwarded-For` all passed a per-IP limit of 2, so a visitor could pick their own bucket. With `forApp`, the third call got 429. On first reload, one request failed with "Container port connection closed unexpectedly"; change C step 6 turns that into the fixed 503.
- **Found in Wrangler's config check:** `max_instances` is rejected for Durable Object-managed containers.
- **Suite:** with changes A to G, 119 passed in 34.9 seconds of wall time. LP6-R1 to LP6-R4 each failed with the new files absent (LP6-R1 at load; the other three with their file missing). M1 to M10 were each caught: M1, M3, M8 and M9 by LP6-R3; M2 by LP6-R1; M4 and M7 by LP6-R2; M5, M6 and M10 by LP6-R4. CI job `image` was not run against M6 or M10 here.
- **Pinning files found:** `playwright.config.js` and `tests/suite.spec.js` (LP2-R2 needs every spec file in exactly one project, change G); `tests/workflow-pins.spec.js` (every `uses:` pinned to a SHA, and LP3-R1 to LP3-R3 read the first job of `ci.yml`, so `image` goes after `test`); `public/index.html` (the Upsun address in `og:url` and `og:image`, change H); `.upsun/config.yaml` and `.environment` (removed only after Upsun is deleted, 5.3).
- **Not checkable here:** a real Cloudflare deploy, Workers Builds, Neon, the edge's own `X-Forwarded-For` handling, whether a deploy replaces the running container (L6), Node 20 timing on Scott's desktop, and the live checks.

## 8. Standard compliance (standard rule 10)

Checked against `ironfis1/standards/STANDARD.md` at 03f3f95.

| Rule | How this spec meets it |
|---|---|
| 1. Spec in the repo at `docs/build/<milestone>.md` | This file, with its goals at `docs/build/LP6-goals.md`. |
| 2. A requirement change in chat is not an instruction | Section 2. |
| 3. One gate, report, stop | Three gates, each on Scott's go; Gates 1 and 3 each on their own branch and pull request. |
| 4. Builder never edits the spec; writes the as-built | Section 2; `docs/build/LP6-as-built.md`. Chat adds Gate 2's results. |
| 5. `docs/decisions.md` | D-015 with this spec; D-004, D-006 and the Tier section at retirement (section 6). |
| 6. Tier 1 independent fault check by chat Claude | Does not apply: Tier 2, override O-2. Chat Claude still reviews the fault results (3.4 item 6). |
| 7. Name the outcome, break it more than one way | Each change names its outcome. The address handling is broken two ways (M1, M2), what reaches the container three ways (M3, M5, M10), the limits three ways (M4, M8, M9). |
| 8. Pinning files found, change set run in a scratch copy | Section 7. |
| 9. Runtime and machine for each acceptance run | 3.4: CI on `ubuntu-latest` with Node 20; Scott's desktop with Node 20 through `npx`, Postgres 16 in Docker. |
| 10. Standard compliance table | This section. |
| 11. Gate accepted by named faults | 3.3, M1 to M10. Gates 2 and 3 are accepted by live checks L1 to L7. |
| 12. Literal values in tests | Each requirement in 3.2 states its values. |
| 13. Default run under 60 seconds, CI under 3 minutes, `timeout-minutes` | Four file-reading tests add about a second. Job `image` has its own `timeout-minutes: 3`. |
| 14. Live services on a schedule | No test calls a live service. The live checks are one-time manual runs. |
| 15. A flaky test is a defect | No retries. Three clean timed runs. |
| 16. A fix includes a test that fails before and passes after | LP6-R1 to LP6-R4 fail on main (3.2). |
| 17. Tier requirements | Tier 2: CI kept and extended to the image. |
| 18. A change in exposure is a gate | Gate 2 is that gate. The routes and tools do not change. New places hold the secrets (Cloudflare) and the data (Neon), and Workers Builds reads the public repo. No new credential reaches one of Scott's accounts. The tier stays 2. |
| 19. Adopted or forked code | None. |
| 20. Main protected, test check required | Unchanged, and `image` becomes a required check (section 4, step 8). |
| 21. Dependency updates grouped monthly | No new npm dependency. `wrangler` is pinned in the commands. The `node:20-slim` base image is not yet in Dependabot's groups; moving off Node 20 is the milestone after LP6 (goals, out of scope). |
