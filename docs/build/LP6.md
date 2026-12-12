# Milestone LP6: move hosting from Upsun to Cloudflare

Spec for Claude Code. Repo: `ironfis1/learners-permit-demo`. Follows `ironfis1/standards/STANDARD.md` at 03f3f95. Goals: `docs/build/LP6-goals.md` revision 2, approved by Scott on 2026-12-08, all eight choices.

| Revision | Date | Change |
|---|---|---|
| 1 | 2026-12-07 | A container on Cloudflare (about $7 a month). Gate 1 built and merged (PR 48), never deployed. |
| 2 | 2026-12-08 | Replaces revision 1. The app runs as a plain Worker on Scott's existing Workers Paid plan, with Postgres on Neon's free plan, at $0 extra (goals revision 2). Gate 1 is rebuilt; revision 1's container pieces are removed. |
| 3 | 2026-12-08 | CI job `workerd` runs on Node 22, not Node 20: `wrangler` 4.171.1 requires Node 22.12 or newer, and its first run on PR 50 stopped at "Fetch wrangler". Job `test` and Scott's desktop runs stay on Node 20. Approved by Scott on 2026-12-08. |
| 4 | 2026-12-08 | Test LP1-R15 waits for the stored review (`POST /api/review` answering 201) before it reloads the page. The page shows the audit row before its POST lands, so the reload could read the state first; CI job `workerd` failed that way on PR 50. A test race, not an app change. Approved by Scott on 2026-12-08. |
| 5 | 2026-12-11 | The `https` half of the public link moves from Gate 2 to Gate 3. Scott's Namecheap cPanel has no AutoSSL, and Namecheap's own free certificate lasts one year and then costs money, so `https://permit.reasinger.net` had no certificate at Gate 2. Gate 2 sets the redirect and checks it over `http`; Gate 3 adds a free Let's Encrypt certificate and runs L-R over `https`. Approved by Scott on 2026-12-11. |
| 6 | 2026-12-11 | In both CI jobs the 3-minute limit moves from the job to its test step, and each job gets 6 minutes. GitHub's Ubuntu package mirror stalled the system-package step of job `workerd` past the job's 3 minutes on PR 50 and PR 52 (2 of 5 runs), before any test ran. LP3-R3 checks both limits on job `test`. Goals criterion 10 reads "each CI test step under 3 minutes". Approved by Scott on 2026-12-11. |

Status: **revision 6, locked.** Scott locked revision 2 on 2026-12-08, with the three choices in section 6, approved revisions 3 and 4 the same day, and approved revisions 5 and 6 on 2026-12-11. Three gates, each on Scott's go. Gate 1 is built by Claude Code. Gate 2 is run by Scott with exact commands from chat. Gate 3 is built by Claude Code after Gate 2 passes.

## 1. Why

The demo leaves Upsun because Upsun costs money. On Cloudflare it runs as one Worker on the plan Scott already pays for, with Postgres on Neon's free plan, so it costs nothing extra (goals, "Cost").

A Worker runs the same Express code on Cloudflare's runtime (workerd), not on Node, in many short-lived copies. The goals' scratch run found what that breaks; this spec fixes each break and proves the app on both runtimes.

LP6 succeeds when the live demo runs on Cloudflare with the same behavior and spend bound as on Upsun, costs nothing extra, and Upsun is gone (goals, "Measure of success", criteria 1 to 10).

- **Gate 1, build:** the Worker, its Durable Object and config, four runtime changes in `src/`, a CI job that runs the whole suite on Cloudflare's runtime, and tests. Revision 1's container pieces are removed. Deploys nothing.
- **Gate 2, cutover:** Neon, Hyperdrive, a new Anthropic key, secrets, first deploy, Workers Builds, a usage alert, live checks. Upsun keeps serving the old address throughout.
- **Gate 3, finish:** the page's address, the README, comments, the public link; then Upsun is retired (D-016).

## 2. Rules for all gates

- Build Gate 1 on branch `build/LP6-gate1-rev2` and Gate 3 on `build/LP6-gate3`. Each ends with a pull request, then stop (standard rule 3).
- Build only what this spec lists. If a requirement seems to need a change this spec does not name, stop and ask Scott for a spec revision (standard rule 2).
- Do not edit this spec, `docs/build/LP6-goals.md`, `docs/decisions.md` or `docs/PRINCIPLES.md`. At the end of each gate, add that gate's section to `docs/build/LP6-as-built.md` under a heading that says revision 2; the revision 1 sections stay as they are (standard rule 4).
- The app's behavior does not change: same routes, bodies, statuses, limits, prompt and data. The `src/` changes are only the ones in 3.1. Nothing under `public/` changes until Gate 3.
- No test reaches anything outside 127.0.0.1. No real secret in any test, fixture, workflow or config file. No test spends on the Anthropic API.
- **Scott's local `.env` is never deleted, moved, renamed, read or overwritten** by any LP6 step, command, prompt or test. It is untracked and holds a key that has no other copy. No step runs `git clean` with `-x` or `-X`. `wrangler dev` reads a `.env` file as Worker variables unless told not to, so every `wrangler dev` the tests start sets `CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV=false` (change I), and LP6-R6 proves it. `wrangler dev` always reads a `.dev.vars` file, so no step creates one. Secrets for Cloudflare are typed or piped into `wrangler secret put`, never written into a file.
- No new npm dependency. `wrangler` is run as `npx wrangler@4.171.1` (or `npx -y wrangler@4.171.1` in CI), never added to `package.json`. The `iconv-lite` override (change A) pins a package already in the tree.
- No em dash character anywhere.
- **One name.** Everything LP6 creates is `learners-permit-demo`: the Worker, the Neon project, the Hyperdrive configuration, the Anthropic key. Where a system allows no hyphen, `learners_permit_demo`. The MCP server's name, `learners-permit-mcp`, and the CI database names stay. The public link is `permit.reasinger.net`, a redirect to the `workers.dev` address.
- Keep Windows paths out of the repo.
- Every new test name starts with the requirement ID it verifies. Tests assert literals (standard rule 12).

## 3. Gate 1: build

### 3.1 Changes

The scratch patch for all of these, run as described in section 7, is kept outside the repo for chat's review.

**A. `iconv-lite` pinned.** Outcome: request bodies parse on Cloudflare's runtime. Express 4's body parser uses `iconv-lite` 0.4, which fails to load there. In `package.json`, add `"overrides": { "iconv-lite": "0.7.3" }` (the version the MCP SDK already uses), and update `package-lock.json` with `npm install`, so the lockfile holds one copy, `node_modules/iconv-lite` at 0.7.3.

**B. The table and the database connection.** Outcome: the app reaches Postgres one request at a time, which Cloudflare requires, and many copies starting at once against an empty database never collide.

- `src/db/pool.js`: no pool. `query(text, params)` opens a `pg` `Client` on `DATABASE_URL` (read at call time), runs the query and closes the client in a `finally`. On the first call in each process or Worker copy it first runs `ensureSchema` on its own client, and sets a module flag once that succeeds. With `DATABASE_URL` unset, it throws `Database is not configured (no connection string).` as today. It exports `query` only (nothing imports `pool`).
- `src/db/init.js`: the four SQL statements stay. New `ensureSchema(client)`: `BEGIN`; `SELECT pg_advisory_xact_lock(6006)`; read `information_schema.columns` for `table_schema = current_schema()`, `table_name = 'decisions_log'`, `column_name = 'auto_verification'`; if no row, run the four statements and log the existing "decisions_log table ready" line; `COMMIT`; on any error `ROLLBACK` and rethrow. `initDb()` becomes `query("SELECT 1")` (which runs `ensureSchema`), so `src/db/seed.js` is unchanged. A comment says why: `ALTER TABLE` takes an exclusive lock even when the column exists, and without the advisory lock concurrent first queries fail with "relation already exists" (the scratch run reproduced it 10 times in 10).
- `src/server.js`: `start()` calls `initDb()` before `listen`, exactly as today, unless `globalThis.LP_WORKER` is set. On Cloudflare no network call may run while the code loads, so the Worker leaves the table to the first query. The D-005 check and `process.exit(1)` stay for Node.

**C. One set of rate-limit counters.** Outcome: every copy of the Worker counts against the same limits, with the same numbers and windows as today, and a count outlives the copy that made it.

- New `src/middleware/limitStore.js`: `storeFor(limiterName)` returns `undefined` when `globalThis.LP_LIMITS` is not set (so express-rate-limit keeps its memory store on Node), else a `DurableObjectStore`. That class implements express-rate-limit's store: `localKeys = false`, `prefix` is the limiter name plus `:`, `init(options)` keeps `windowMs`, and `increment`, `decrement` and `resetKey` call `hit(prefix + key, windowMs)`, `undo(prefix + key)` and `clear(prefix + key)` on `LP_LIMITS.getByName("limits")`. `increment` returns `{ totalHits, resetTime: new Date(resetTime) }`.
- `src/middleware/rateLimit.js`: each of the five limiters gets `store: storeFor("<its const name>")`. Nothing else changes.
- New `cloudflare/limits.mjs`: class `Limits extends DurableObject`, SQLite storage, table `hits (key TEXT PRIMARY KEY, count INTEGER NOT NULL, reset_at INTEGER NOT NULL)`. `hit(key, windowMs)`: if the row exists and `reset_at` is in the future, add one; otherwise start at 1 with `reset_at = now + windowMs`; return `{ totalHits, resetTime }`. `undo(key)` lowers the count by one, never below 0. `clear(key)` deletes the row.

**D. The Worker's bindings, before the app loads.** New `cloudflare/setup.mjs`, imported first by the Worker: sets `globalThis.LP_WORKER = true` and `globalThis.LP_LIMITS = env.LIMITS`, using `env` from `cloudflare:workers`. It does not touch the Hyperdrive binding: reading its connection string while the code loads is not allowed (the scratch run's first attempt failed that way).

**E. D-005 on Cloudflare.** Outcome: no session cookie is ever signed with the public development secret. `process.exit()` does nothing on Cloudflare's runtime, so the app's own refusal cannot stop it (goals, "What the scratch run found"). In the Worker, if `env.SESSION_SECRET` is unset, empty or `dev-secret-change-me`: every request, on any path the Worker sees, answers 503 with the body exactly `{"error":"The demo is not configured."}` and `content-type: application/json`, and no `Set-Cookie`; the scheduled handler throws; and the Worker logs `Refusing to serve: SESSION_SECRET is unset or still the development default.` once per copy. This replaces "the deploy fails" in goals choice 5; see section 6, item 1.

**F. The burst guard.** Outcome: a flood from one address is answered by the Worker before it reaches the Durable Object, so it costs Worker requests only (goals, "Cost"). For paths starting `/api/` and for `/mcp`, the Worker counts calls per `CF-Connecting-IP` (or `"unknown"`) in its own memory, in 10-second windows. Past `RATE_LIMIT_BURST_PER_10_SECONDS` calls (from `wrangler.jsonc`, 60) in one window it answers 429 with the body exactly `{"error":"Too many requests from this network. Try again in a moment."}`. The map is cleared if it passes 10,000 addresses. A comment says it is not a spend limit; the app's limiters are. See section 6, item 2.

**G. The session cookie on the page's first load.** Outcome: `GET /` issues the signed session cookie, as it does on Upsun. Static Assets would serve the page without running the app, so `wrangler.jsonc` sends `/` to the Worker first. For `GET` or `HEAD` on `/`, the Worker fetches the page from `env.ASSETS` and the same request from the app, cancels the app's body, and returns the page with each `Set-Cookie` the app gave.

**H. The Worker.** `cloudflare/worker.mjs` is rewritten. It imports `./setup.mjs`, then `httpServerHandler` from `cloudflare:node`, `forApp` from `./client-ip.js` (unchanged from revision 1), then `../src/server.js`; it re-exports `Limits` from `./limits.mjs`. `httpServerHandler({ port: 3000 })` (the port `src/server.js` listens on with `PORT` unset). Default export:

- `fetch(request, env, ctx)`, in this order: change E's refusal; set `process.env.DATABASE_URL` from `env.HYPERDRIVE.connectionString` when the binding exists; change F's guard; change G for `/`; otherwise the app's answer to `forApp(request)`.
- `scheduled(controller, env, ctx)`: change E's refusal; set `DATABASE_URL` as above; send `POST http://app/api/admin/reset` with `X-Admin-Token: env.ADMIN_RESET_TOKEN` through the app, and throw `Hourly reset failed with status <n>` unless 2xx.

**I. `wrangler.jsonc`.** Rewritten. Whole-line `//` comments only, so a test can strip them and parse JSON. Exactly these keys:

| Key | Value |
|---|---|
| `name` | `"learners-permit-demo"` |
| `main` | `"cloudflare/worker.mjs"` |
| `compatibility_date` | `"2026-12-01"` |
| `compatibility_flags` | `["nodejs_compat"]` |
| `workers_dev` | `true` |
| `define` | `{ "__dirname": "\"/bundle\"" }`, with a comment: Express reads `__dirname` at load and Cloudflare's runtime does not set it; static files never go through Express there |
| `assets` | `{ "directory": "./public", "binding": "ASSETS", "run_worker_first": ["/"] }` |
| `hyperdrive` | `[{ "binding": "HYPERDRIVE", "id": "00000000000000000000000000000000" }]`, with a comment that Gate 2 puts the real id here and that query caching is off on the configuration |
| `durable_objects` | `{ "bindings": [{ "name": "LIMITS", "class_name": "Limits" }] }` |
| `migrations` | `[{ "tag": "v1", "new_sqlite_classes": ["Limits"] }]` |
| `triggers` | `{ "crons": ["0 * * * *"] }` |
| `vars` | `RATE_LIMIT_BURST_PER_10_SECONDS` `"60"`, `RATE_LIMIT_PER_SESSION_PER_HOUR` `"100"`, `RATE_LIMIT_PER_IP_PER_HOUR` `"100"`, `RATE_LIMIT_RECOMMENDATIONS_PER_HOUR` `"150"`, `RATE_LIMIT_MCP_PER_IP_PER_HOUR` `"60"` |
| `observability` | `{ "enabled": true }` |

A comment at the top says secrets are set with `wrangler secret put`, never here. `.gitignore` gains `.wrangler/`.

**J. The suite runs on either runtime.** Outcome: the tests that prove the app on Node prove the Worker too.

- New `tests/support/runtime.js`: `RUNTIME` is `"workerd"` when `LP_RUNTIME=workerd`, else `"node"`; under `workerd` on Windows it throws `LP_RUNTIME=workerd runs on Linux or macOS only (CI job workerd).` `wranglerDev(port, vars, persistTo, config)` returns the command (from `LP_WRANGLER`, default `npx -y wrangler@4.171.1`), the arguments `dev --config <config, default the repo's wrangler.jsonc> --ip 127.0.0.1 --port <port> --inspector-port 0 --persist-to <persistTo> --test-scheduled --show-interactive-dev-session=false`, one `--var NAME:value` for each var except `DATABASE_URL`, `PORT` and `NODE_ENV`, and an environment of `process.env` plus `CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV=false`, `WRANGLER_SEND_METRICS=false` and `CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE` set to the var `DATABASE_URL`, or to `postgres://none:none@127.0.0.1:1/none` when there is none (the Node app's no-database behavior: every database route 502s). `plain(text)` strips terminal colour codes.
- `tests/support/lp1-servers.js`: `startApp(env, options = {})`. Under `workerd` it spawns `wranglerDev(port, env, options.persistTo || cwd, options.config)` as its own process group, stops it by signalling the group, waits up to 60 seconds in `ready()`, and returns its output through `plain`. Under `node` nothing changes.
- `playwright.config.js`: the webServer's settings move to a `TEST_ENV` constant, unchanged. Under `workerd` the webServer runs `wranglerDev(PORT, TEST_ENV plus DATABASE_URL and RATE_LIMIT_BURST_PER_10_SECONDS "100000", <fresh temp dir>)`, waits for `/api/state` (so the table exists before tests count rows), with a 60-second timeout and no reuse. The browser tests all come from one address, faster than any visitor, which is why the shared server raises the burst limit; LP6-R9 tests the shipped 60. Under `node` the webServer is unchanged. Projects, workers and retries do not change.
- Every test that sets `X-Forwarded-For` to stand for a visitor also sets `CF-Connecting-IP` to the same address: `tests/api-security.spec.js`, `tests/api-hardening.spec.js`, `tests/mcp-security.spec.js`, `tests/categories.spec.js` (eight places). On Node the extra header is ignored.
- `tests/api-hardening.spec.js`: the LP1-R16 describe block is skipped under `workerd` with the reason `On Cloudflare's runtime D-005 is checked by LP6-R5.` Nothing else in it changes.

**K. CI.** In `.github/workflows/ci.yml`, job `image` is removed and job `workerd` is added after `test`: the same as `test` (runner, Postgres 16 service with database `learners_permit_workerd`, pinned actions, `npm ci`, Playwright cache and install steps, report upload on failure named `playwright-report-workerd`), with Node 22 (revision 3: `wrangler` 4.171.1 requires Node 22.12 or newer; the app itself runs on Cloudflare's runtime in this job), `timeout-minutes: 3` (revision 6: 6 on the job and 3 on the test step, in both jobs), `env` `DATABASE_URL`, `PORT: 3100` and `LP_RUNTIME: workerd`, a step `Fetch wrangler` running `npx -y wrangler@4.171.1 --version` before the tests, and the test step named `Run the whole suite against the Worker`. Job `test` does not change, so LP3-R1 to LP3-R3 hold.

**L. Removed.** `Dockerfile` and `.dockerignore`.

**M. `burst-spend-check.yml`, spoof check.** Visitor B's fast 429s would open the Worker's burst window, so before visitor C the step runs `sleep 11`, and visitor C passes only if the answer is 429 and its body contains `"Rate limit reached for this network. Try again later."`, the per-IP limit's message. Nothing else changes.

### 3.2 Tests

All in `tests/cloudflare.spec.js` (rewritten), project `api`. LP6-R1 to LP6-R4 and LP6-R8 run on both runtimes; the rest start or call the Worker and are skipped on Node with the reason `Starts or calls the Cloudflare Worker; runs under LP_RUNTIME=workerd.`

| ID | Requirement |
|---|---|
| LP6-R1 | Unchanged from revision 1: `forApp` sets `X-Forwarded-For` to `CF-Connecting-IP` only and changes nothing else. |
| LP6-R2 | `wrangler.jsonc`, comments stripped and parsed: its keys are exactly change I's thirteen, and `name`, `main`, `compatibility_date`, `compatibility_flags`, `workers_dev`, `assets`, `durable_objects`, `migrations`, `triggers` and `vars` deep-equal change I's values; `hyperdrive` has one entry with `binding` `"HYPERDRIVE"`. |
| LP6-R3 | With `DATABASE_URL` pointed at a fresh schema `lp6_r3` (through `options=-c search_path`), a freshly loaded `src/db/pool.js` runs eight `query` calls at once: none rejects, and the schema then holds exactly one `decisions_log`. The schema is dropped afterward. |
| LP6-R4 | `package.json`'s `overrides` deep-equals `{ "iconv-lite": "0.7.3" }`, and `package-lock.json` has exactly one `iconv-lite` entry, `node_modules/iconv-lite` at 0.7.3. |
| LP6-R5 | For `SESSION_SECRET` unset, empty and `dev-secret-change-me` (three tests): once wrangler reports `Ready on http://127.0.0.1:<port>`, `GET /`, `GET /api/state` and `POST /mcp` each answer 503 with the exact body of change E and no `Set-Cookie`; `/__scheduled` answers 500; the output holds change E's log line. |
| LP6-R6 | A copy of `wrangler.jsonc` with absolute `main` and `assets.directory`, in its own temp folder beside a `.env` holding `SESSION_SECRET=from-a-dot-env-file`, started with no `SESSION_SECRET` var: `GET /api/state` answers 503 with change E's body. |
| LP6-R7 | Per-IP limit 2, a stub for Anthropic, one persistence folder. Worker 1: address `198.18.0.71` makes two recommendations, both 200; Worker 1 stops. Worker 2, same folder: the same address gets 429 with `Rate limit reached for this network. Try again later.`, and again with `X-Forwarded-For: 192.0.2.77`; address `198.18.0.72` gets 200. The stub saw exactly 3 calls. |
| LP6-R8 | Against the suite's server: `GET /` answers 200, `text/html`, a body with `<title>`, and a `Set-Cookie` matching `^sid=s%3A<uuid>\.[^;]+; Max-Age=86400; Path=/; Expires=[^;]+; HttpOnly; SameSite=Lax$`; then `POST /api/reset` with that cookie answers 200. |
| LP6-R9 | Its own Worker with the shipped burst limit: 60 `GET /api/state` from `198.18.0.91` all answer 200, the 61st answers 429 with change F's exact body, and `198.18.0.92` still gets 200. |
| LP6-R10 | Against the suite's server: a signed review (201) shows in the state; `/__scheduled?cron=0+*+*+*+*` answers 200; the state is then exactly `{"reviewed":[],"revokedCategories":[]}`. |

The 115 existing tests stay and pass on both runtimes, except LP1-R16's four, which run on Node only. Totals: on Node 120 passed and 7 skipped (LP6-R5 to R7, R9, R10); under `workerd` 123 passed and 4 skipped (LP1-R16). On main before the change (standard rule 16), LP6-R2 to R4 fail on Node, and every LP6 test but R1 and R8 fails under `workerd`. LP6-R1 is revision 1's test. LP6-R8 passes on main because the Node app sets the cookie; it guards change G, and fault M10 shows it catches its loss.

### 3.3 Fault check (standard rule 11)

Apply each fault alone, run the suite in the runtime named, then revert it with `git checkout`. Commit none of them. Each must fail at least the LP6 test named.

| Fault | Outcome it breaks | Change | Runtime | Caught by |
|---|---|---|---|---|
| M1 | The app sees the edge's address | The Worker's last line passes `request` instead of `forApp(request)` | workerd | LP6-R7 |
| M2 | A visitor cannot pick their bucket | `forApp` appends `CF-Connecting-IP` to the visitor's `X-Forwarded-For` | Node | LP6-R1 |
| M3 | One set of counters | `storeFor` ignores `LP_LIMITS` | workerd | LP6-R7 |
| M4 | The live limits are the written ones | `RATE_LIMIT_PER_IP_PER_HOUR` `"30"` in `wrangler.jsonc` | Node | LP6-R2 |
| M5 | D-005 on Cloudflare | The Worker's refusal check always passes | workerd | LP6-R5, LP6-R6 |
| M6 | Tests never read a `.env` | `CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV` removed from `runtime.js` | workerd | LP6-R6 |
| M7 | The hourly reset is scheduled | `triggers` removed from `wrangler.jsonc` | Node | LP6-R2 |
| M8 | The hourly reset runs | The scheduled handler does not call the app | workerd | LP6-R10 |
| M9 | Copies starting at once never collide | The advisory lock removed from `ensureSchema` | Node | LP6-R3 |
| M10 | The first load issues the cookie | Change G's `Set-Cookie` copy removed | workerd | LP6-R7, LP6-R8, LP6-R10 |
| M11 | Bodies parse on Cloudflare | The `iconv-lite` override removed | Node | LP6-R4 |
| M12 | A flood stops at the Worker | Change F's guard not applied | workerd | LP6-R9 |
| M13 | The app reaches Postgres on Cloudflare | `DATABASE_URL` not set from Hyperdrive in `fetch` | workerd | the suite's server never becomes ready; every test fails |
| M14 | The test-only stub override never reaches production | `"LP_ANTHROPIC_BASE_URL"` added to `vars` | Node | LP6-R2 |

The `workerd` harness does not run on Windows. The builder runs the Node faults (M2, M4, M7, M9, M11, M14) on Scott's desktop. Chat runs all fourteen in its Linux sandbox on the pull request's head and records them, and CI job `workerd` runs the clean suite on every push.

### 3.4 Gate 1 acceptance

1. **CI:** both jobs pass on the gate's pull request, no retries, each under 3 minutes. Job `test`: 120 passed, 7 skipped. Job `workerd`: 123 passed, 4 skipped. Record each job's duration. If `workerd` passes 3 minutes, stop and report: that is a spec revision, not a timeout change.
2. **Faults:** as in 3.3, recorded fault by fault in the as-built note (desktop for the Node faults, chat for the rest).
3. **Run time and flake check (standard rules 9, 13 and 15):** on Scott's desktop, on Node 20, with `$env:DATABASE_URL` set to the CI-style local database, run `npx -y -p node@20 -- node node_modules/@playwright/test/cli.js test` three times, timing the whole command. The median must be under 60 seconds and no test may fail in any run. Record the three times, the median and `node -v`. Do not rerun to get a pass.
4. **Diff review:** the only files changed are `package.json`, `package-lock.json`, `.gitignore`, `src/db/pool.js`, `src/db/init.js`, `src/server.js`, `src/middleware/rateLimit.js`, the new `src/middleware/limitStore.js`, `cloudflare/worker.mjs`, the new `cloudflare/setup.mjs` and `cloudflare/limits.mjs`, `wrangler.jsonc`, `.github/workflows/ci.yml`, `.github/workflows/burst-spend-check.yml`, `playwright.config.js`, `tests/support/lp1-servers.js`, the new `tests/support/runtime.js`, `tests/cloudflare.spec.js`, the four spec files of change J, the as-built note, and the deleted `Dockerfile` and `.dockerignore`.
5. **Before merge,** Scott and chat review the fault results.

## 4. Gate 2: cutover (Scott, with commands from chat)

Chat gives Scott each command whole and ready to paste, at the time, in PowerShell from his local clone on main after Gate 1 merges. Upsun is not touched. Nothing here creates or changes a paid plan.

1. **Sign in:** `npx wrangler@4.171.1 login`, on the Cloudflare account that already has Workers Paid. `npx wrangler@4.171.1 whoami` shows that account.
2. **Neon:** a project `learners-permit-demo` on the free plan, Postgres 16, AWS US East (Ohio), database `learners_permit_demo`, compute size capped at 0.25 so it cannot burn hours faster. Keep its direct connection string (not the pooled one; Hyperdrive pools). Nothing is created in it by hand: the first query makes the table.
3. **Hyperdrive:** `npx wrangler@4.171.1 hyperdrive create learners-permit-demo --caching-disabled` with the Neon connection string, passed so it never shows on screen. The output's id is not a secret.
4. **The id in the repo:** chat opens a one-line pull request that puts that id in `wrangler.jsonc`, then Scott merges it once CI is green (LP6-R2 checks the binding name, not the id). Scott pulls main.
5. **Anthropic:** a new key `learners-permit-demo`, in the same workspace, and Scott confirms the console spend cap covers it. The Upsun key is revoked when Upsun is retired.
6. **First deploy:** `npx wrangler@4.171.1 deploy`. Until step 7, every request answers 503 (change E).
7. **Secrets:** `npx wrangler@4.171.1 secret put` for `ANTHROPIC_API_KEY`, `SESSION_SECRET` and `ADMIN_RESET_TOKEN`. The last two are new random values from Node's `crypto.randomBytes(32)`, piped straight in.
8. **Workers Builds:** connect the Worker to `ironfis1/learners-permit-demo`, branch `main`, deploy command `npx wrangler deploy`, other branches off. From here a merge to main deploys.
9. **Usage alert:** a Cloudflare notification for usage-based billing on the account, sent to Scott. Chat gives the exact path at the time.
10. **Live checks** against the `workers.dev` address:

| # | Check | Pass |
|---|---|---|
| L1 | `GET /`, `GET /api/state` with the cookie from it, `tools/list` on `POST /mcp` | 200 with a `sid` cookie, 200 with `{"reviewed":[],"revokedCategories":[]}`, 200 listing four tools |
| L2 | In a browser: scenario 1, Get Recommendation, Mark Correct, Verified Execution: Confirmed, reload | The review is on the audit trail after the reload |
| L3 | `burst-spend-check.yml` with the new address, `calls_per_session` 101, `spoof_check` true | A: calls 1 to 100 answer 200, call 101 429. B: every call 429. C: 429 with the per-IP message. Scott notes the spend from the Anthropic console |
| L4 | Right after L3, one recommendation from Scott's own machine | 200 |
| L5 | After the next top of the hour | The Worker's logs show the scheduled run with no error, and the L2 review is gone |
| L6 | After 10 minutes with no requests, `GET /api/state`, timed | Under 2 seconds (Neon waking) |

L3 makes about 100 real calls, about $0.33 at D-004's measured cost.

11. **Required check:** Scott adds `workerd` to main's required checks.
12. **The public link:** at Namecheap cPanel, `permit.reasinger.net` redirects permanently, path kept, to the `workers.dev` address. Chat gives the exact steps. **L-R-http (revision 5):** `http://permit.reasinger.net/` answers 301 to the same path on `workers.dev`. The `https` check, L-R, moves to Gate 3 (5.2). `/mcp` clients use the `workers.dev` address, because a 301 does not carry a POST.

If any live check fails, stop. Visitors still have Upsun. Chat records the results in the as-built note.

## 5. Gate 3: finish

### 5.1 Changes (Claude Code, on Scott's go after Gate 2 passes)

**N. The page names its new address.** In `public/index.html`, `og:url` and `og:image` use the `workers.dev` address.

**O. Text that names Upsun as the host.** Comments only, no code: `src/server.js` (the `trust proxy` comment: the hop is the Worker, which sets `X-Forwarded-For` from `CF-Connecting-IP`; the setting stays 1), `src/db/pool.js`, `src/mcp/server.js`, `src/routes/recommendation.js`. `package.json`'s `description`. `README.md`: the deploy section describes the Worker, Neon and Hyperdrive with the `wrangler` commands, the live limits point to `wrangler.jsonc`, and the two runtimes of the suite are explained. `.github/workflows/live-regression.yml` and `playwright.config.js`: the example address in comments and the input description; the input description also says the burst guard can answer 429 to a full browser run from one address.

### 5.2 Acceptance

1. CI green on both jobs, same totals as Gate 1. The diff touches only the files in 5.1 and the as-built note, and in `src/` changes comments only.
2. **The certificate (revision 5):** before L-R, Scott installs a free Let's Encrypt certificate for `permit.reasinger.net` with `acme.sh` over his cPanel account's SSH, deployed through cPanel's own interface so it renews itself before each expiry. Chat gives the exact commands. No paid certificate, and the redirect stays as Gate 2 set it. **L-R:** `https://permit.reasinger.net/` and `/api/state` each answer 301 to the same path on `workers.dev`.
3. **L7:** after the merge, the live page shows the new `og:url` within 15 minutes. L-R is repeated.
4. **L8:** after 7 days, chat records Cloudflare's and Neon's usage pages: no charge beyond the existing plan (goals criterion 8).

### 5.3 Retiring Upsun (D-016)

Unchanged from revision 1: Upsun serves the old address, unchanged, for at most 14 days after Gate 2. Then, with commands from chat, Scott deletes the Upsun project and revokes its Anthropic key, after confirming L1 to L7 passed and nothing he needs lives only on Upsun. Then a last pull request removes `.upsun/` and `.environment` and the Upsun lines left in the README, and updates `docs/decisions.md` (section 6).

## 6. Decisions and new choices

This spec's pull request rewrites **D-015** in `docs/decisions.md` for revision 2. **D-016** stands. The retiring pull request (5.3) rewrites the Tier and exposure section for Cloudflare, Neon and Hyperdrive, revises D-006 (Workers Builds deploys main; main needs `test` and `workerd`), D-004 (the live limits are the values in `wrangler.jsonc`) and D-005 (on Cloudflare the Worker answers 503).

Writing this spec surfaced three choices the approved goals did not make. Scott said yes to all three on 2026-12-08, with the lock:

1. **D-005 on Cloudflare: 503 on every request, not a failed deploy.** The goals said "the deploy fails and every request gets 503". A Worker that refuses at load also refuses before Gate 2 can set its secrets, and that refusal cannot be run in a test. The 503 can be, and it holds whatever the deploy does. Recommended.
2. **The burst guard counts in each Worker copy's memory, 60 calls per 10 seconds per address, set in `wrangler.jsonc`.** The goals named Cloudflare's built-in rate limiter. Cloudflare does not publish a price for it, and the budget is $0, so this spec uses a counter it controls. A flood spread across many copies is counted less strictly; the app's limiters still hold the spend. Recommended.
3. **The Cloudflare-runtime tests run in CI and chat's sandbox, not on Scott's Windows desktop.** Scott's desktop keeps running the Node suite for the timing and the Node faults. Recommended.

## 7. Scratch run (standard rule 8)

Before this spec went to Scott, changes A to M and the ten tests were applied to a scratch copy of main at f2d79d3 and run.

- **Machine:** cloud sandbox, Linux, Node v22.23.5 (which hid that `wrangler` 4.171.1 refuses Node 20; revision 3), Postgres 16, Wrangler 4.171.1, Playwright 1.65.1 with the sandbox's Chromium build 1243 in place of the pinned 1255.
- **Suite:** Node: 120 passed, 7 skipped, four runs at 38 to 40 seconds, against an empty database each time. `workerd`: 123 passed, 4 skipped, 77 to 82 seconds, three runs, against an empty database. The api project takes about 55 seconds of that, mostly about 20 Worker starts at about 2.5 seconds each. CI's duration is not yet measured (3.4 item 1).
- **Every LP1 body-parsing, compression and error-text test passed on Cloudflare's runtime** once change A was in.
- **Found while building:** reading the Hyperdrive connection string while the code loads stops the Worker; concurrent first queries collide 10 times in 10 without the advisory lock; tests counting rows before the app's first query failed until the webServer waited on `/api/state`; the browser tests trip a 60-in-10-seconds burst guard because they all share one address; one start-up check flaked once with a 403 from another process that briefly held the port, fixed by waiting for wrangler's `Ready on` line; `wrangler dev` reads `.dev.vars` even with `CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV=false`; without `.gitignore`'s `.wrangler/`, each `wrangler dev` leaves build files in the working tree.
- **Faults:** M1 to M14 each caught as 3.3 lists, all run under `workerd`, each on `tests/cloudflare.spec.js`; M13 stops the suite's server from becoming ready.
- **Before the change:** on main, LP6-R2 to R4 fail on Node; under `workerd` only LP6-R1 and LP6-R8 pass.
- **Not checkable here:** a real deploy, Workers Builds, Hyperdrive against Neon, Neon's wake time, the edge's `CF-Connecting-IP`, Cloudflare's billing, CI's job time, and Node 20 timing on Scott's desktop.

## 8. Standard compliance (standard rule 10)

Checked against `ironfis1/standards/STANDARD.md` at 03f3f95.

| Rule | How this spec meets it |
|---|---|
| 1. Spec in the repo | This file, with goals at `docs/build/LP6-goals.md`. |
| 2. A requirement change in chat is not an instruction | Section 2. |
| 3. One gate, report, stop | Three gates, each on Scott's go; Gates 1 and 3 on their own branches. |
| 4. Builder never edits the spec; writes the as-built | Section 2. Chat adds Gate 2's results. |
| 5. `docs/decisions.md` | D-015 rewritten with this spec; D-004, D-005, D-006 and the Tier section at retirement (section 6). |
| 6. Tier 1 independent fault check | Does not apply: Tier 2, override O-2. Chat runs the `workerd` faults itself (3.3). |
| 7. Name the outcome, break it more than one way | Each change names its outcome. The counters are broken three ways (M1, M3, M4), D-005 two (M5, M6), the reset two (M7, M8), the database two (M9, M13). |
| 8. Pinning files found, scratch run | Section 7. Pinning files: `playwright.config.js` and `tests/suite.spec.js` (LP2-R2; no new spec file), `tests/workflow-pins.spec.js` (pinned SHAs; `test` stays the first job), `public/index.html` (Gate 3), `.upsun/` and `.environment` (5.3). |
| 9. Runtime and machine for each run | 3.4: CI `ubuntu-latest`, job `test` on Node 20 and job `workerd` on Node 22 driving Cloudflare's runtime; Scott's desktop, Node 20 through `npx`. |
| 10. Compliance table | This section. |
| 11. Gate accepted by named faults | 3.3, M1 to M14. Gates 2 and 3 by live checks L1 to L8. |
| 12. Literal values in tests | 3.2 states each value. |
| 13. Default run under 60 seconds, CI under 3 minutes | Node default run about 40 seconds in scratch. Revision 6: each job's test step has `timeout-minutes: 3` and the job 6, so package setup on a slow mirror does not count against the suite; 3.4 stops if a test step exceeds it. |
| 14. Live services on a schedule | No test calls a live service. |
| 15. A flaky test is a defect | No retries. The one flake found in scratch was fixed at its cause (section 7). |
| 16. A fix includes a test that fails before | 3.2, last paragraph. |
| 17. Tier requirements | Tier 2: CI kept, and now on both runtimes. |
| 18. A change in exposure is a gate | Gate 2. Routes and tools do not change. New places hold secrets (Cloudflare) and data (Neon through Hyperdrive); Workers Builds reads the public repo. No new credential reaches one of Scott's accounts. Tier stays 2. |
| 19. Adopted or forked code | None. |
| 20. Main protected | `workerd` becomes a required check (section 4, step 11). |
| 21. Dependency updates | No new dependency. The `iconv-lite` override must be kept in step when Dependabot moves Express; LP6-R4 fails if the lockfile changes it. |
