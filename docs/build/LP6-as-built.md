# LP6 as built

Deviations from `docs/build/LP6.md` and the record of each gate's runs (standard rule 4).

## Gate 1: build

**Branch:** `build/LP6-gate1`, from main at 819bdc8.

### What was built

- **A. The image.** New `Dockerfile`: a header comment citing LP6 change A and D-005, then the eleven instructions of change A exactly. New `.dockerignore`: the five-line allowlist of change A exactly.
- **B. The visitor's address.** New `cloudflare/client-ip.js` (CommonJS), exporting `forApp(request)`. It copies the headers, deletes `X-Forwarded-For`, sets it to `CF-Connecting-IP` when that header is present, and returns `new Request(request, { headers })`, so the method, URL and body are kept. The header comment says why: `src/server.js` trusts one hop, so the last `X-Forwarded-For` entry is the address every limiter keys on.
- **C. The Worker and its Durable Object.** New `cloudflare/worker.mjs`, on the Durable Object Container API (`this.ctx.container`). `APP_PORT` 8080, `INACTIVITY_MS` written as `65 * 60 * 1000` with the comment, `PASSED_TO_APP` with the eight names in the spec's order, and a comment that `LP_ANTHROPIC_BASE_URL` is never passed. `App.fetch` follows steps 1 to 6: it destroys a running container whose `inspect()` image differs from `images.base`; starts one with `{ image, instance: "lite", enableInternet: true, env }` holding each set name as a string; sets the inactivity timeout; waits on `HEAD /learners-permit-demo-og.png` (200 ms apart, at most 100 polls, one shared wait); forwards to port 8080 and returns the answer unchanged; and on a timeout or a throw answers 503 with the fixed JSON body and `content-type: application/json`, clearing the wait so the next request starts a fresh one. The default export's `fetch` returns `env.APP.getByName("main").fetch(forApp(request))`; `scheduled` sends `POST http://app/api/admin/reset` with `X-Admin-Token` through the same object and throws on a non-2xx answer. `"main"` is the only Durable Object name.
- **D. `wrangler.jsonc`.** New, at the repo root, with the keys and values of change D, whole-line `//` comments only: secrets are set with `wrangler secret put` (top), the live limits of D-004 (above `vars`), and why `max_instances` is not set.
- **E. CI job `image`.** Added to `.github/workflows/ci.yml` after job `test`: `ubuntu-latest`, `timeout-minutes: 3`, a `postgres:16` service with database `learners_permit_image`, `DATABASE_URL` on 127.0.0.1, and the five steps of change E. `actions/checkout` is pinned to 11d5960a326750d5838078e36cf38b85af677262, the same SHA as job `test`, with `persist-credentials: false`. Job `test` is unchanged.
- **F. Spoof check.** `.github/workflows/burst-spend-check.yml` gains input `spoof_check` (string, default `"false"`), passed to the step as `SPOOF`. When it is `"true"`, after visitors A and B and before the no-200 check, visitor C loads the page for a fresh session and makes one `POST /api/recommendation` for id 1 with `X-Forwarded-For: 192.0.2.77`. The job fails with an error naming visitor C unless that call answers 429. Visitor C's landing page is checked for 200 in the same way as A's and B's.
- **G.** `playwright.config.js`: project `api`'s `testMatch` includes `cloudflare`. `tests/suite.spec.js`: `API_FILES` gains `"cloudflare.spec.js"` after `"api-hardening.spec.js"`. One line each.

### Tests

New file `tests/cloudflare.spec.js`, project `api`, `test` from `@playwright/test`, no browser and no server:

- **LP6-R1:** `forApp` on the spec's POST gives `X-Forwarded-For` exactly `198.51.100.7`, with method, URL, cookie, content type and body `{"id":3}` unchanged; with `X-Forwarded-For: 203.0.113.9` and no `CF-Connecting-IP`, the result has no `X-Forwarded-For`.
- **LP6-R2:** `wrangler.jsonc`, whole-line comments stripped and parsed: `main`, `vars`, `triggers`, `containers` and `durable_objects` deep-equal change D's literals.
- **LP6-R3:** `cloudflare/worker.mjs` as text: exactly two `getByName(...)` calls, both `"main"`; contains `.fetch(forApp(request))`, `const INACTIVITY_MS = 65 * 60 * 1000;` and `instance: "lite"`; `PASSED_TO_APP` is exactly the eight names in order; `"LP_ANTHROPIC_BASE_URL"` does not appear.
- **LP6-R4:** `Dockerfile` without comment and blank lines equals change A's eleven lines; `.dockerignore` without blank lines equals its five lines.

### Deviations

1. **LP6-R1 fails at run time, not at load, when `cloudflare/client-ip.js` is missing.** The test `require`s the module inside its body, so with the file absent only LP6-R1 fails ("Cannot find module '../cloudflare/client-ip.js'") and the other three run and fail on their own missing files. Section 3.2 and the scratch run describe LP6-R1 failing at load. The outcome is the same: the test fails before the change.

### Rule 16 check

On Scott's desktop (SARHOMEPC, Windows 11, Node v26.13.0). With `tests/cloudflare.spec.js` and change G in place, `Dockerfile`, `.dockerignore`, `wrangler.jsonc` and `cloudflare/` were moved out of the repo and `npx playwright test tests/cloudflare.spec.js` was run: **4 failed.**

| Test | Failure |
|---|---|
| LP6-R1 | `Error: Cannot find module '../cloudflare/client-ip.js'` |
| LP6-R2 | `ENOENT` opening `wrangler.jsonc` |
| LP6-R3 | `ENOENT` opening `cloudflare/worker.mjs` |
| LP6-R4 | `ENOENT` opening `Dockerfile` |

The files were put back, and `git status` showed them again.

### Full run

SARHOMEPC, Windows 11, Postgres 16 in Docker (`lp-pg`), each command timed from start to exit.

1. **First step 4 run, failed:** `npx playwright test` on `node -v` v26.13.0 with `DATABASE_URL` unset: **3 failed, 12 passed, 104 did not run,** in 4.5 s. Cause: the test process needs `DATABASE_URL` in its environment (`playwright.config.js` header). The server read its own settings from `.env`, but the test process does not. The failures were LP5-R1 (`DATABASE_URL must be set to run the LP5 MCP security tests.`), LP1-R1 (no session cookie) and LP1-R7. The `browser` project was skipped behind them (D-007). All four LP6 tests passed. The build stopped and reported this to Scott.
2. **Node v26.13.0, `DATABASE_URL` set:** after Scott gave the connection string, `npx playwright test` was run once more on Node v26.13.0 with `DATABASE_URL=postgres://testuser:testpass@localhost:5432/learners_permit_ci` (the `lp-pg` CI database, not from `.env`): 119 passed, 0 failed, 26.9 s.
3. **Step 4 redone on Node 20, as Scott directed:** `npx -y -p node@20 -- node node_modules/@playwright/test/cli.js test`, `node -v` **v20.20.2**, the same `DATABASE_URL`: **119 passed, 0 failed,** in 30.6 s of wall time (Playwright reported 29.4 s). No retries.

The rule 16 check above was run on Node v26.13.0, before Scott asked for every Playwright command to run on Node 20.

### Desktop acceptance (3.4 items 2 to 4)

**Machine:** SARHOMEPC, Windows 11 Home, Postgres 16 in Docker (`lp-pg`), Docker 29.7.2. **Node:** `npx -y -p node@20 -- node -v` printed **v20.20.2**. Every run was `npx -y -p node@20 -- node node_modules/@playwright/test/cli.js test` with `DATABASE_URL=postgres://testuser:testpass@localhost:5432/learners_permit_ci` set in the same command, so every run used the `learners_permit_ci` database. Branch `build/LP6-gate1` at c60dfab; `git status` was clean before the runs.

#### Run time and flake check (item 3)

Each whole command timed from start to exit.

| Run | Wall time | Playwright reported | Passed | Failed |
|---|---|---|---|---|
| 1 | 32.0 s | 30.7s | 119 | 0 |
| 2 | 30.9 s | 29.6s | 119 | 0 |
| 3 | 30.7 s | 29.4s | 119 | 0 |

**Median:** 30.9 s wall time (Playwright 29.6 s), under 60 seconds. No test failed in any run, no retries, no flaky tests.

#### Fault check (item 2)

Each fault applied alone, the full suite run once, then reverted with `git checkout -- <file>`; `git status` was clean after every revert. "Did not run" is the `browser` project, skipped behind a failure in project `api` (D-007).

| Fault | Change | Passed | Failed | Did not run | LP6 test that caught it |
|---|---|---|---|---|---|
| M1 | `cloudflare/worker.mjs`: the default `fetch` forwards `request` instead of `forApp(request)` | 61 | 1 | 57 | LP6-R3 |
| M2 | `cloudflare/client-ip.js`: `CF-Connecting-IP` appended to the visitor's `X-Forwarded-For` instead of replacing it | 61 | 1 | 57 | LP6-R1 |
| M3 | `cloudflare/worker.mjs`: `"LP_ANTHROPIC_BASE_URL"` added to `PASSED_TO_APP` | 61 | 1 | 57 | LP6-R3 |
| M4 | `wrangler.jsonc`: `RATE_LIMIT_PER_IP_PER_HOUR` `"30"` | 61 | 1 | 57 | LP6-R2 |
| M5 | `.dockerignore`: the `*` line removed | 61 | 1 | 57 | LP6-R4 |
| M6 | `Dockerfile`: `ENV NODE_ENV=production` removed | 61 | 1 | 57 | LP6-R4 |
| M7 | `wrangler.jsonc`: the `triggers` entry (and its comment line) removed | 61 | 1 | 57 | LP6-R2 |
| M8 | `cloudflare/worker.mjs`: `INACTIVITY_MS = 30 * 60 * 1000` | 61 | 1 | 57 | LP6-R3 |
| M9 | `cloudflare/worker.mjs`: the scheduled handler uses `getByName("reset")` | 61 | 1 | 57 | LP6-R3 |
| M10 | `Dockerfile`: `USER node` removed | 61 | 1 | 57 | LP6-R4 |

In every fault run the one failing test was the LP6 test named; no other test failed.

For M6 and M10: CI job `image` was not run against this fault here; chat ran the image job's checks against it by hand: without NODE_ENV the image started instead of refusing (step 3 fails), and without USER node whoami printed root (step 4 fails).

#### The image (item 4)

| Check | Result |
|---|---|
| `docker build -t learners-permit-demo .` | succeeded (exit 0) |
| `docker image ls learners-permit-demo` | `learners-permit-demo:latest`, ID e0c2d8d2cc47, disk usage 329MB, content size 75.8MB |
| `GET /` (`curl.exe` to `http://127.0.0.1:8080/`), container run with `DATABASE_URL` on `host.docker.internal` (`learners_permit_ci` on `lp-pg`) and `SESSION_SECRET=desktop-check-not-a-secret` | 200, within 10 seconds |
| `docker exec lp6-image whoami` | `node` |

The container was then removed with `docker rm -f lp6-image`. Nothing was deployed and wrangler was not run.

## Revision 2, Gate 1

**Branch:** `build/LP6-gate1-rev2`, from main at 54c8ed8. Built from `docs/build/LP6.md` revision 2, sections 2 and 3.

### What was built

- **A. `iconv-lite` pinned.** `package.json` gains `"overrides": { "iconv-lite": "0.7.3" }`. `npm install` left one copy in `package-lock.json`, `node_modules/iconv-lite` at 0.7.3; the MCP SDK's nested copy and Express's 0.4.24 are gone. No other lockfile entry changed.
- **B. The table and the database connection.** `src/db/pool.js` has no pool: `query(text, params)` reads `DATABASE_URL` at call time, opens a `pg` `Client`, runs the query and closes the client in a `finally`. The first call in each process or Worker copy first runs `ensureSchema` on its own client and sets a module flag once it succeeds. It exports `query` only. `src/db/init.js` keeps the four statements and adds `ensureSchema(client)`: `BEGIN`, `SELECT pg_advisory_xact_lock(6006)`, the `information_schema.columns` check for `auto_verification` in `current_schema()`, the four statements and the existing log line only when the column is missing, `COMMIT`, and `ROLLBACK` and rethrow on any error, with the comment the spec names. `initDb()` is `query("SELECT 1")`; `src/db/seed.js` is unchanged. `src/server.js` skips `initDb()` when `globalThis.LP_WORKER` is set; the D-005 check and `process.exit(1)` are unchanged.
- **C. One set of rate-limit counters.** New `src/middleware/limitStore.js` with `storeFor(limiterName)` and the `DurableObjectStore` class as specified (`localKeys = false`, `prefix` the limiter name plus `:`, `init` keeps `windowMs`, `increment`, `decrement` and `resetKey` call `hit`, `undo` and `clear` on `LP_LIMITS.getByName("limits")`). Each of the five limiters in `src/middleware/rateLimit.js` gains `store: storeFor("<its const name>")` and nothing else. New `cloudflare/limits.mjs`: `Limits extends DurableObject`, SQLite table `hits` as specified, `hit`, `undo` (never below 0) and `clear`.
- **D.** New `cloudflare/setup.mjs`: sets `globalThis.LP_WORKER = true` and `globalThis.LP_LIMITS = env.LIMITS` from `cloudflare:workers`; it does not touch Hyperdrive.
- **E to H. The Worker.** `cloudflare/worker.mjs` rewritten: imports `./setup.mjs`, `httpServerHandler` from `cloudflare:node`, `forApp` from `./client-ip.js` (unchanged) and `../src/server.js`, in that order; re-exports `Limits`; `httpServerHandler({ port: 3000 })`. `fetch` runs, in order: the D-005 refusal (503, the exact body, `content-type: application/json`, no `Set-Cookie`, the log line once per copy); `process.env.DATABASE_URL` from `env.HYPERDRIVE.connectionString` when the binding exists; the burst guard for `/api/` paths and `/mcp` (per `CF-Connecting-IP` or `"unknown"`, 10-second windows, limit from `RATE_LIMIT_BURST_PER_10_SECONDS`, the exact 429 body, map cleared past 10,000 addresses, with the comment that it is not a spend limit); `GET` and `HEAD` on `/` from `env.ASSETS` with each `Set-Cookie` from the app's answer, whose body is cancelled; otherwise the app's answer to `forApp(request)`. `scheduled` runs the refusal (throws), sets `DATABASE_URL`, sends `POST http://app/api/admin/reset` with `X-Admin-Token` through the app, and throws `Hourly reset failed with status <n>` unless 2xx.
- **I. `wrangler.jsonc`** rewritten with exactly the thirteen keys and values of change I, whole-line comments only, the secrets comment at the top and the `define` and `hyperdrive` comments. `.gitignore` gains `.wrangler/`.
- **J. The suite on either runtime.** New `tests/support/runtime.js` (`RUNTIME`, the Windows refusal, `wranglerDev`, `plain`). `tests/support/lp1-servers.js`: `startApp(env, options = {})` starts the Worker under `workerd` as its own process group and is unchanged on Node. `playwright.config.js`: the settings moved to `TEST_ENV`, unchanged; under `workerd` the webServer is `wrangler dev` with `DATABASE_URL` and `RATE_LIMIT_BURST_PER_10_SECONDS` `"100000"`, a fresh temp folder, waiting on `/api/state`, 60 seconds, no reuse. `CF-Connecting-IP` is set beside `X-Forwarded-For` in `tests/api-security.spec.js`, `tests/api-hardening.spec.js`, `tests/mcp-security.spec.js` and `tests/categories.spec.js`. The LP1-R16 describe block is skipped under `workerd` with the spec's reason.
- **K. CI.** Job `image` removed. Job `workerd` added after `test`, as specified: Postgres 16 with `learners_permit_workerd`, the same pinned actions, Node 20, `npm ci`, the Playwright cache and install steps, `Fetch wrangler`, `Run the whole suite against the Worker`, `playwright-report-workerd` on failure, `timeout-minutes: 3`, env `DATABASE_URL`, `PORT: 3100` and `LP_RUNTIME: workerd`. Job `test` is unchanged.
- **L.** `Dockerfile` and `.dockerignore` deleted.
- **M.** `burst-spend-check.yml`: `sleep 11` before visitor C, and visitor C passes only on 429 with `"Rate limit reached for this network. Try again later."` in the body.
- **Tests.** `tests/cloudflare.spec.js` rewritten with LP6-R1 to LP6-R10 of section 3.2, project `api`. LP6-R1 is revision 1's test, unchanged. LP6-R5 to R7, R9 and R10 call `test.skip` on Node with the spec's reason.

### Step 3: full run

SARHOMEPC, Windows 11 Home, Postgres 16.15 in Docker (`lp-pg`), `DATABASE_URL=postgres://testuser:testpass@localhost:5432/learners_permit_ci`, `LP_RUNTIME` unset, `npx -y -p node@20 -- node node_modules/@playwright/test/cli.js test` once: **120 passed, 7 skipped, 0 failed** (Playwright 31.0 s). The seven skipped are LP6-R5 (three), R6, R7, R9 and R10.

### Fault check (section 3.3, Node faults)

Same machine and command. Each fault applied alone to the committed build (3ee89c7), the full suite run once, then reverted with `git checkout -- <file>`; `git status` was clean after every revert. "Did not run" is the `browser` project, skipped behind a failure in project `api` (D-007).

| Fault | Change | Passed | Failed | Skipped | Did not run | Failed test |
|---|---|---|---|---|---|---|
| M2 | `cloudflare/client-ip.js`: the `X-Forwarded-For` delete removed and `set` changed to `append`, so `CF-Connecting-IP` is appended to the visitor's header | 62 | 1 | 7 | 57 | LP6-R1 |
| M4 | `wrangler.jsonc`: `RATE_LIMIT_PER_IP_PER_HOUR` `"30"` | 62 | 1 | 7 | 57 | LP6-R2 |
| M7 | `wrangler.jsonc`: `triggers` and its comment line removed | 62 | 1 | 7 | 57 | LP6-R2 |
| M9 | `src/db/init.js`: the `pg_advisory_xact_lock(6006)` line removed | 62 | 1 | 7 | 57 | LP6-R3 |
| M11 | `package.json`: `overrides` removed (lockfile untouched) | 62 | 1 | 7 | 57 | LP6-R4 |
| M14 | `wrangler.jsonc`: `"LP_ANTHROPIC_BASE_URL": "http://127.0.0.1:1"` added to `vars` | 62 | 1 | 7 | 57 | LP6-R2 |

Each fault failed the LP6 test the table in 3.3 names, and no other test. The `workerd` faults (M1, M3, M5, M6, M8, M10, M12, M13) are chat's, in its Linux sandbox (section 3.3).

### Run time and flake check (section 3.4 item 3)

Same machine. `npx -y -p node@20 -- node -v` printed **v20.20.2**. Each run was the step 3 command in PowerShell with `$env:DATABASE_URL` set as above, the whole command timed with `Measure-Command`, on the committed build.

| Run | Measure-Command | Playwright reported | Passed | Skipped | Failed |
|---|---|---|---|---|---|
| 1 | 32.99 s | 31.8 s | 120 | 7 | 0 |
| 2 | 32.67 s | 31.5 s | 120 | 7 | 0 |
| 3 | 33.94 s | 32.8 s | 120 | 7 | 0 |

**Median:** 32.99 s, under 60 seconds. No test failed in any run; no retries.

### Choices the spec did not dictate

1. **`src/db/pool.js` no longer warns at load when `DATABASE_URL` is unset.** It is read at call time now, and on the Worker it is always unset while the code loads. `src/server.js` still warns in its listen callback.
2. **A failed `ROLLBACK` in `ensureSchema` is ignored,** so the original error is the one rethrown.
3. **The burst guard falls back to 60** if `RATE_LIMIT_BURST_PER_10_SECONDS` is missing, so a missing variable never turns the guard off. Windows are per address: each address's window starts with its first call.
4. **The scheduled handler sends `X-Admin-Token: ""`** when `ADMIN_RESET_TOKEN` is unset, rather than the text `undefined`; the app answers 503 either way and the handler throws. With the refusal it throws an error whose message is the refusal log line.
5. **`limitStore.js` also exports the `DurableObjectStore` class,** beside `storeFor`. Nothing imports it.
6. **`Limits.hit`** writes a new or expired row with one `INSERT ... ON CONFLICT DO UPDATE`.
7. **`startApp` under `workerd`:** `ready()` resolves true once wrangler prints `Ready on http://127.0.0.1:<port>` and the Worker answers HTTP with any status (a refusing Worker answers 503). `stop()` sends SIGTERM to the process group and SIGKILL after 5 seconds. The Worker runs from its own temp folder, also its persistence folder unless `options.persistTo` is given.
8. **Under `workerd` the shared webServer's command** is `wranglerDev`'s command and arguments joined with POSIX single quotes, since Playwright runs it through a shell.
9. **CI job `workerd`'s `DATABASE_URL`** uses `127.0.0.1` rather than `localhost`, the host revision 1's `image` job used, so the Worker's local Hyperdrive connection does not depend on how `localhost` resolves.
10. **LP6-R3** points `DATABASE_URL` at the schema with `options=-c search_path=lp6_r3` in the URL's query, reloads `pool.js` and `init.js` from a cleared `require` cache, runs eight `query("SELECT 1")` with `Promise.allSettled`, counts `decisions_log` in `pg_tables` for that schema, and drops the schema and restores `DATABASE_URL` in a `finally`.
11. **LP6-R5** sends `tools/list` as the `POST /mcp` body. **LP6-R7** gets each session with `GET /` from the same `CF-Connecting-IP` and asks for scenario 1. **LP6-R10** stores a signed review of scenario 1 with the shared server's secret.

### Deviations

1. **Seven places, not eight.** Change J says `CF-Connecting-IP` goes beside `X-Forwarded-For` in "eight places" across the four files. Main has seven places that set `X-Forwarded-For` for a visitor (one each in `api-security`, `api-hardening` and `mcp-security`, four in `categories`), and all seven were changed. No other test file sets the header.
2. **The first fault pass was discarded.** In the first pass the build was not yet committed, so `git checkout -- <file>` reverted each file to main and with it this gate's own edits to `wrangler.jsonc`, `src/db/init.js` and `package.json`. M2 and M4 ran on the intact build; M7, M9, M11 and M14 ran on a mixed tree, so those results were not used. The three files were rewritten to the same content, the build was committed locally (3ee89c7) before step 8 so that `git checkout` restores the build, and all six faults were run again. The table above is that second pass. The step 3 run happened before the mix-up, on the same content; the three timing runs, all 120 passed and 7 skipped, ran on the committed build.
3. **Two commits.** The build is one commit (3ee89c7) and this note a second, because of item 2.
4. **The `workerd` mode was not run here,** by design (sections 3.3 and 6, item 3). Job `workerd` in CI is its first run.
5. **Spec revision 3, applied by chat.** CI job `workerd`'s first run on this pull request stopped at "Fetch wrangler": `wrangler` 4.171.1 requires Node 22.12 or newer and the job ran Node 20, as revision 2 specified. Scott approved revision 3 on 2026-12-08; chat changed the job's `node-version` to `"22"` and updated the spec in the same commit. Chat also ran the eight `workerd` faults (M1, M3, M5, M6, M8, M10, M12, M13) and repeated the six Node faults on this branch at bc3b3fd in its Linux sandbox (Node v22.23.5): each was caught by the test 3.3 names (M10 also failed 38 other API tests, M13 kept the suite's server from becoming ready). Clean runs there: Node mode 120 passed, 7 skipped; `workerd` mode 123 passed, 4 skipped.
6. **Spec revision 4, applied by chat.** CI job `workerd`'s run at 76fadeb gave 65 passed, 1 failed, 4 skipped, 57 did not run, in 152 s. The failure was LP1-R15 timing out after `page.reload()` with no audit row. The page shows the row as soon as the reviewer clicks, before `POST /api/review` is stored, so a reload can read `/api/state` first. Chat reproduced the failure on both runtimes by delaying each `decisions_log` insert by 0.5 s with a database trigger, and the fixed test (wait for the POST to answer 201, then reload) passed on both with the delay in place. The trigger was removed. Scott approved revision 4 on 2026-12-08.

## Revision 2, Gate 2

**Run by Scott on 2026-12-11 from his local clone on main, with commands from chat.** Spec `docs/build/LP6.md` revision 4, then revision 5 for step 12. Recorded by chat. Upsun was not touched.

### Steps

1. **Sign in.** `npx wrangler@4.171.1 login` and `whoami` showed one account, the one with Workers Paid, with Workers write access.
2. **Neon.** Created with the Neon CLI (`neonctl`): project `learners-permit-demo`, free plan, Postgres 16, AWS US East (Ohio) (`aws-us-east-2`), database `learners_permit_demo`, compute fixed at 0.25. Nothing was created in it by hand.
3. **Hyperdrive.** `learners-permit-demo`, created with `--caching-disabled`. The direct connection string went from the Neon CLI into a shell variable and straight into `wrangler hyperdrive create`, so it was never shown. `wrangler hyperdrive get` confirmed `"caching": { "disabled": true }` and Neon's direct host, not the pooled one.
4. **The id in the repo.** PR 51 put the id in `wrangler.jsonc`; CI green on both jobs (`workerd` 2 min 20 s); merged.
5. **Anthropic.** A new key `learners-permit-demo`, created by Scott in the demo's workspace.
6. **First deploy.** `wrangler deploy` uploaded the Worker, its two static files and the hourly trigger. Address: `https://learners-permit-demo.reasinger-ops.workers.dev`.
7. **Secrets.** `ANTHROPIC_API_KEY` typed into wrangler's hidden prompt; `SESSION_SECRET` and `ADMIN_RESET_TOKEN` piped from `crypto.randomBytes(32)`. `wrangler secret list` showed the three names.
8. **Workers Builds.** Connected to `ironfis1/learners-permit-demo`, production branch `main`, deploy command `npx wrangler deploy`, preview builds off.
9. **Usage alert.** A Cloudflare budget alert, threshold $1, to Scott. The plan fee does not count toward it, so any usage-based charge sends an email.
10. **Live checks:** below.
11. **Required check.** Main's required checks are `test` and `workerd` (checked by chat on GitHub).
12. **The public link.** `permit.reasinger.net` was created in cPanel and redirects permanently, path kept, to the `workers.dev` address. Over `http` it answers 301 to `https://learners-permit-demo.reasinger-ops.workers.dev/`. Over `https` there is no certificate yet (revision 5, below).

### Live checks

| # | Result |
|---|---|
| L1 | Pass. `GET /` 200 with a `sid` cookie; `GET /api/state` 200, `{"reviewed":[],"revokedCategories":[]}`, 1.83 s (first query after deploy); `tools/list` on `POST /mcp` 200 with the four tools |
| L2 | Pass, reported by Scott: the review stayed on the audit trail after a reload |
| L3 | Pass. Run 48807226950 of `burst-spend-check.yml`, `calls_per_session` 101, `spoof_check` true: visitor A calls 1 to 100 answered 200 and call 101 429; visitor B all 101 calls 429; visitor C 429 with the per-IP message. Read by chat from the run's log. Spend $0.32, reported by Scott from the Anthropic console |
| L4 | Pass, reported by Scott: one recommendation from his machine right after L3 |
| L5 | Pass, reported by Scott: after the 10:00 AM (Indianapolis) scheduled run, the L2 review was gone |
| L6 | Pass, reported by Scott; he did not give the timed figure |
| L-R-http | Pass: `http://permit.reasinger.net/` answers 301 to the `workers.dev` address |

### Deviations

1. **Wrangler reads `.env` unless told not to.** Every `wrangler` command, not only `wrangler dev`, loads `.env` and `.env.local` from the folder it runs in into its own process environment, unless `--env-file` names other files. Chat found this in wrangler 4.171.1's source after steps 1 to 3, so those commands read Scott's `.env` into memory; the file was not changed, moved or sent. From step 6 on, every `wrangler` command carried `--env-file=.env.none` with that file present and empty (in the clone's `.git/info/exclude`). The file must exist: Node also reads `--env-file` and stops with "not found" when it is missing, which is what the first try did. Chat proved in its sandbox that with the flag a `.env` value does not reach wrangler.
2. **Local side effects.** `wrangler hyperdrive create` offered to add the binding to `wrangler.jsonc` and Scott accepted; that local edit was discarded with `git restore` (PR 51 made the change). The Neon CLI wrote a `.neon` context file in the clone; it is in `.git/info/exclude`.
3. **Step 12 over `https` (spec revision 5).** cPanel lists `permit.reasinger.net` with no certificate, has no AutoSSL, and Namecheap's own free certificate lasts one year and then costs money. Scott chose on 2026-12-11 to close Gate 2 with the `http` redirect checked and to add a free Let's Encrypt certificate in Gate 3, where L-R runs over `https`.
4. **The Cloudflare connector was not used.** Every step ran from Scott's clone or the dashboards, as the spec says.

Upsun still serves the old address. D-016's 14 days start 2026-12-11.

## Revision 2, Gate 3

**Built by Claude Code on 2026-12-11 on branch `build/LP6-gate3`, from spec `docs/build/LP6.md` revision 5, changes N and O (section 5.1).** Live address: https://learners-permit-demo.reasinger-ops.workers.dev

### Changes per file

- **`public/index.html` (change N):** `og:url` is `https://learners-permit-demo.reasinger-ops.workers.dev/` and `og:image` is `https://learners-permit-demo.reasinger-ops.workers.dev/learners-permit-demo-og.png`. Nothing else on the page changed.
- **`src/server.js` (comments only):** the `trust proxy` comment names the Worker as the one hop, which sets `X-Forwarded-For` to the visitor's `CF-Connecting-IP` and nothing else (`cloudflare/client-ip.js`). The setting stays 1.
- **`src/db/pool.js` (comments only):** `DATABASE_URL` on Cloudflare is the Hyperdrive binding's connection string to Neon, set by the Worker on each request. The `.upsun/` and `.environment` explanation is gone.
- **`src/mcp/server.js` (comments only):** "Upsun's routing layer" became "the hosting layer in front of the app".
- **`src/routes/recommendation.js` (comments only):** `LP_ANTHROPIC_BASE_URL` stays unset on the live Worker (`wrangler.jsonc` does not set it).
- **`package.json`:** `description` ends "running as a Cloudflare Worker." in place of "(Upsun trial build).".
- **`README.md`:** the deploy section "Deploying to Cloudflare (LP6)" describes the Worker, Neon and Hyperdrive, with every command as `npx wrangler@4.171.1 ... --env-file=.env.none`. It explains that every `wrangler` command loads `.env` from the folder it runs in unless `--env-file` names another file, so `.env.none` must be present and empty, and says never to create `.dev.vars`. The live limits point to `vars` in `wrangler.jsonc`, the admin reset example uses the live address, and a new paragraph under "Tests / CI" explains the suite's two runtimes (Node, and `LP_RUNTIME=workerd` in CI job `workerd`). The Upsun history lines in "Status" and the intro are unchanged (section 5.3).
- **`.github/workflows/live-regression.yml`:** the example address in the comments and in the `base_url` input description is the `workers.dev` address. The input description and the comments also say that the Worker's burst guard can answer 429 to a full browser run from one address. The reseed comment no longer names `upsun ssh`.
- **`playwright.config.js`:** the example address in the `LIVE_BASE_URL` comment is the `workers.dev` address.

### Test run

Scott's Windows desktop, PowerShell, `DATABASE_URL` set in the shell to the CI database string (not from `.env`), Postgres 16 in a local Docker container. `npx -y -p node@20 -- node -v` gave v20.20.2. `npx -y -p node@20 -- node node_modules/@playwright/test/cli.js test`: **120 passed, 7 skipped, no retries or flaky tests, 32.9 s** (34.0 s wall). The first attempt had no Postgres running, so every database test failed with `ECONNREFUSED` on port 5432. Scott started the container and the same command was run again. That rerun is the result above.

### Deviations

1. **The README title's em dash is now a hyphen**, to meet the spec's "No em dash character anywhere" in a file this gate edits.
2. **Upsun text outside the files 5.1 names was left as it is:** `.env.example` (two comments), `.github/workflows/ci.yml` line 18 (Postgres 16 "to match the version deployed on Upsun"), and `cloudflare/worker.mjs` (the hourly reset "as Upsun's cron ran it", which reads as history). The README intro ("eventually deploy to Upsun") was also left, as a history line for 5.3. These are candidates for the retiring pull request (5.3).
3. **The README's live-environment seed line (`upsun ssh -- "npm run seed"`)** was removed with the rest of the Upsun deploy section and not replaced. The Worker has no shell, and the spec names no seeding path on Cloudflare.
4. **No `wrangler` command was run** in this gate. The README's commands are the ones Gate 2 used, as recorded above. The Hyperdrive example takes the connection string from a shell variable (`$NEON_DIRECT_URL`).
5. **CI's `workerd` job is the first run of this gate's changes on Cloudflare's runtime.** Only the Node suite ran here (section 6, item 3).
6. **Spec revision 6, applied by chat** (approved by Scott on 2026-12-11). In `.github/workflows/ci.yml` both jobs get `timeout-minutes: 6` and their test steps `timeout-minutes: 3`; LP3-R3 in `tests/workflow-pins.spec.js` checks both on job `test`; the spec and goals criterion 10 say so. Chat checked LP3-R3 passes with the change and fails with the test step's limit removed.

### Acceptance, recorded by chat

- **Certificate and L-R (5.2 item 2), 2026-12-11.** Namecheap had already put a certificate on `permit.reasinger.net` on its own and turned on an `http` to `https` redirect above the subdomain's folder. Two lines at the top of the subdomain's `.htaccess` let `/.well-known/acme-challenge/` through to the folder (a backup of the file was kept). `acme.sh` in Scott's cPanel account then got a Let's Encrypt certificate (Let's Encrypt followed the redirect to `https`) and installed it through cPanel's interface; `acme.sh`'s daily job renews it, first around 2027-02-08. Cost $0. **L-R: pass.** `https://permit.reasinger.net/` and `/api/state` each answered 301 to the same path on the `workers.dev` address.
- **L7 (5.2 item 3), 2026-12-12: pass.** After PR 53 merged, Workers Builds deployed it with no manual step, and the live page's `og:url` read `https://learners-permit-demo.reasinger-ops.workers.dev/`. L-R repeated: `/` and `/api/state` on `https://permit.reasinger.net` each answered 301 to the same path on `workers.dev`.
- **L8 (5.2 item 4), 2026-12-18: pass.** Seven days after Gate 2, Scott read the usage pages and reported: Cloudflare's Billable Usage page showed $0 usage cost for every product in the current billing period, no $1 budget alert email had been sent, and Neon showed $0 with usage he described as tiny (no compute-hours figure recorded). The only cost is the Workers Paid plan Scott already had. Goals criterion 8 is met.

## Revision 2, retiring Upsun (5.3, D-016)

**2026-12-16, run by Scott with commands from chat.** Before deleting, Scott checked that the Upsun project had no custom domain, that the Worker answered 200, and that Upsun's Anthropic key was not the Worker's key `learners-permit-demo` (compared by the key's last characters, printed from the Upsun container, against the console's key list). Then:

1. **D-016 step 3:** `upsun project:delete` removed the Upsun project with its database and variables. The old address answered 502 afterwards.
2. **D-016 step 4:** Scott deleted Upsun's Anthropic key in the console. The Worker kept serving recommendations.
3. **D-016 step 5, this pull request (written by chat on Scott's go):** removes `.upsun/` and `.environment`, the `.upsun/local/` line in `.gitignore`, and the Upsun text the Gate 3 as-built listed for this step (`.env.example`, the Postgres comment in `ci.yml`, the reset comment in `cloudflare/worker.mjs`, the README intro). The README's day-by-day history keeps its Upsun lines, now marked as history. `docs/decisions.md` gets the spec's section 6 updates: the Tier and exposure section for Cloudflare, Neon and Hyperdrive; D-004 (live limits in `wrangler.jsonc`); D-005 (the Worker's 503); D-006 (Workers Builds, `test` and `workerd` required); and D-016 marked done.

## LP6 complete

L8 passed on 2026-12-18, the last check in the spec. The demo runs on Cloudflare at $0 extra a month, and Upsun is retired.
