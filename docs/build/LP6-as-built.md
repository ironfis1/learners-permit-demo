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
