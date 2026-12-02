# LP1 as-built

## Gate 1 (branch `lp1/gate-1`, 2026-11-30)

### What was built

- `tests/api-security.spec.js`: 23 tests covering LP1-R1 to LP1-R6. They use Playwright's `request` fixture (no new dependency). Each test makes its own session by loading `/` in a fresh request context, and uses its own `X-Forwarded-For` address from 198.51.100.0/24, a fixed host number per test, shifted by 100 on a retry.
  - LP1-R1: 3 tests, one per route (`/api/recommendation`, `/api/review`, `/api/reset`).
  - LP1-R2: 2 tests. One drives the admin route with no token, a wrong token, a same-length wrong token, then the right token. The other calls `requireAdmin` directly with `ADMIN_RESET_TOKEN` unset.
  - LP1-R3, LP1-R4, LP1-R5: 1 test each.
  - LP1-R6: 14 tests, one per invalid body, plus 1 control test showing the unmodified base body gets 201.
- `playwright.config.js`: the `webServer` env gains `ADMIN_RESET_TOKEN=test-admin-token`, `RATE_LIMIT_PER_SESSION_PER_HOUR=3`, `RATE_LIMIT_PER_IP_PER_HOUR=6`.
- `docs/decisions.md` with the section 3 text (D-001 to D-006).
- `docs/specs/LP1.md` committed unchanged.
- No file under `src/` or `public/` changed.

### Deviations

1. **`ANTHROPIC_API_KEY: ""` added to the `webServer` env.** The spec lists only three variables for that env. The server loads `.env` through dotenv, and a developer's local `.env` can hold a real key. Leaving the variable out of the env would let dotenv load that key, and then LP1-R3 and LP1-R4 would call api.anthropic.com. dotenv never overrides a variable that is already present, so the empty value keeps the key unset, as section 2 requires. CI has no `.env`, so this changes nothing there.
2. **The spec file skips itself when `LIVE_BASE_URL` is set.** `live-regression.yml` runs the whole suite against a deployed URL. There these tests would spend on the real API, wipe real data with the admin route and fail on the production limits.
3. **"Writes nothing" and "leaves every row" are checked by counting `decisions_log` rows directly** through `pg`, using the test runner's `DATABASE_URL`. CI already sets it globally, and the config header already requires it locally.
4. **Extra cases beyond the requirement table.** LP1-R1 also confirms that a seeded session's row survives the anonymous reset. LP1-R6 adds missing-field variants and the 201 control test.

### Test run

Run locally against `postgres:16` in Docker, with `ANTHROPIC_API_KEY` empty: 73 passed (50 existing, 23 new). The CI run on the pull request is still to come.

### Fault check

Each fault was applied alone, the full suite was run, and the fault was reverted with `git checkout`. None was committed.

| Fault | Change | Suite result | LP1 tests that failed |
|---|---|---|---|
| G1 | `requireAdmin`: `const match = true;` | 1 failed, 72 passed | LP1-R2 (wrong tokens get 403) |
| G2 | `requireSession`: `if (false)` | 3 failed, 70 passed | LP1-R1 x3 (recommendation, review, reset) |
| G3 | remove `perSessionLimiter,` | 1 failed, 72 passed | LP1-R3 |
| G4 | remove `perIpLimiter,` | 1 failed, 72 passed | LP1-R4 |
| G5 | `/api/state`: `WHERE $1::text IS NOT NULL` | 52 failed | LP1-R5, LP1-R1 x3, LP1-R6 x15, plus most existing UI specs (every session now sees every row) |
| G6 | `/api/reset`: `WHERE $1::text IS NOT NULL` | 1 failed, 72 passed | LP1-R5 |
| G7 | `/api/review`: `if (false)` for the outcome check | 2 failed, 71 passed | LP1-R6 (invalid outcome, missing outcome) |

Result: all 7 faults caught by at least one LP1 test.

## Gate 2 (branch `build/LP1-gate2`, 2026-12-02, spec revision 4)

### What was built

- Changes A to F, in `src/routes/recommendation.js`, `src/routes/persistence.js`, `src/middleware/rateLimit.js`, `src/mcp/server.js`, `src/server.js`, `public/index.html`, `.env.example` and `.github/workflows/ci.yml`. The builder's diff review found no other production change.
- `tests/api-hardening.spec.js`: 19 tests for LP1-R7, R8 and R13 to R16. `tests/support/lp1-servers.js`: the stub and the child-process app launcher.
- `playwright.config.js`, the Gate 1 tests, the spec and `docs/decisions.md` are unchanged by the build.

### Deviations and choices

1. **The older browser tests request Google Fonts: override O-4 in `docs/decisions.md`.** `public/index.html` links fonts.googleapis.com (this predates LP1), so the 50 older browser tests try to reach it. The two LP1-R15 tests block every host except 127.0.0.1. The older browser tests do not. Spec revision 5 limits acceptance item 1 to the LP1 tests and leaves the older ones to the suite rework, under O-4.
2. **Extra test.** A second LP1-R15 test covers the confidence badge and the audit trail's confidence, which change D lists and the R15 row does not. It serves the row through a mocked `/api/state`, since the review route now refuses a string confidence.
3. **Extra cases.** LP1-R14 calls all four `/mcp` tools. LP1-R7 also sets `ANTHROPIC_BASE_URL` and checks it is ignored, and checks that `LP_ANTHROPIC_BASE_URL` is used.
4. **Body-parser errors are recognised by their `type`, or by a zlib error code** for a corrupt compressed body. Other errors go to Express as before, such as a static file's 416, so they can still show a stack trace outside production.
5. **Base URL.** A trailing slash on `LP_ANTHROPIC_BASE_URL` is dropped. `anthropicEndpoint` is exported so LP1-R7 can read the resolved value.
6. **Server log.** A missing API key logs "POST /api/recommendation failed: not configured", a fixed suffix after the route name.
7. **Earlier uncommitted work.** Most of the gate was already in the working tree, uncommitted, from an earlier session that stopped on timing. It was reviewed against revisions 3 and 4 and then changed.

No test failed and then passed on a rerun.

### Run times

Whole command, including `npx` and server start, on Scott's desktop (Windows, Postgres 16 in Docker). Node 20 is v20.20.2 (`npx -y -p node@20 -- node -v`), Node 26 is v26.13.0. Every run passed.

| Run | Time |
|---|---|
| Full suite, Node 20, three runs | 69.9, 71.1, 71.4 s |
| **Median** (budget 90 s) | **71.1 s** |
| 73 pre-existing tests, Node 20 | 64.5 s |
| Full suite, Node 26 | 68.1 s |
| CI job at 491dd59 (budget 3 minutes) | 98 s, 92 passed |

Earlier runs, before deviation 1's blocking was added to the LP1-R15 tests: at 491dd59, Node 20 took 73.5, 72.9 and 72.6 s, the 73 tests 67.5 s and Node 26 78.7 s. One more full run before that commit took 75.9 s. The revision 3 stop report has 79.8, 77.4 and 75.9 s.

### Fault check

Run on Scott's desktop on Node v20.20.2. Each fault was applied alone, the full suite was run, and the fault was reverted with `git checkout`, with a clean tree confirmed after each. None was committed. G8 to G17, G21 and G22 ran at 491dd59. G18 to G20 ran there too and were caught, and were rerun at 17e565d after the LP1-R15 tests changed; the rerun is shown.

| Fault | Change | Suite result | Tests that failed |
|---|---|---|---|
| G8 | prompt built from `{ ...scenario, ...req.body }` | 1 failed, 91 passed | LP1-R8: extra fields in the recommendation request body never appear in the request the stub receives |
| G9 | reasoning length check removed | 1 failed, 91 passed | LP1-R13: reasoning over 4,000 characters gets 400 and writes nothing |
| G10 | recommendation cap 40,000 | 1 failed, 91 passed | LP1-R13: a recommendation over 4,000 characters gets 400 and writes nothing |
| G11 | `confidence` range check removed (finite check kept) | 2 failed, 90 passed | LP1-R13: a confidence below 0 gets 400 and writes nothing; LP1-R13: a confidence above 100 gets 400 and writes nothing |
| G12 | `perIpReviewLimiter` removed from the route | 1 failed, 91 passed | LP1-R13: past its own per-IP limit of 3 the review route gets 429, and reviews do not consume the recommendation limit |
| G13 | `express.json()` with no limit | 1 failed, 91 passed | LP1-R13: a body over 16 KB gets 413 with the fixed JSON body and writes nothing |
| G14 | upstream status and body back in the error, 502 returns `err.message` | 1 failed, 91 passed | LP1-R14: when the upstream answers 401 with the key in its body, the 502 body is the fixed message |
| G15 | `/api/state` 502 returns `err.message` | 1 failed, 91 passed | LP1-R14: with Postgres on a closed port, each route's 502 and each /mcp tool error is fixed text; every body-parser failure gets its status and fixed JSON |
| G16 | `get_audit_trail` returns `err.message` | 1 failed, 91 passed | LP1-R14: with Postgres on a closed port, each route's 502 and each /mcp tool error is fixed text; every body-parser failure gets its status and fixed JSON |
| G17 | app-level error handler removed | 2 failed, 90 passed | LP1-R13: a body over 16 KB gets 413 with the fixed JSON body and writes nothing; LP1-R14: with Postgres on a closed port, each route's 502 and each /mcp tool error is fixed text; every body-parser failure gets its status and fixed JSON |
| G18 | `escapeHtml` removed from the block's reasoning | 1 failed, 91 passed | LP1-R15: a recommendation, reasoning and error containing an img onerror payload render as text in the recommendation block, the error message and the audit trail |
| G19 | `escapeHtml` removed from the audit trail's recommendation | 1 failed, 91 passed | LP1-R15: a recommendation, reasoning and error containing an img onerror payload render as text in the recommendation block, the error message and the audit trail |
| G20 | `escapeHtml` removed from the error message | 1 failed, 91 passed | LP1-R15: a recommendation, reasoning and error containing an img onerror payload render as text in the recommendation block, the error message and the audit trail |
| G21 | check accepts `dev-secret-change-me` | 1 failed, 91 passed | LP1-R16: with NODE_ENV=production and SESSION_SECRET dev-secret-change-me, the server exits non-zero without listening |
| G22 | check accepts an empty secret | 1 failed, 91 passed | LP1-R16: with NODE_ENV=production and SESSION_SECRET empty, the server exits non-zero without listening |

Result: all 15 faults caught by at least one LP1-R7 to LP1-R16 test.

### Open before merge

- Scott confirms `SESSION_SECRET` on Upsun (4.4 item 6). Not checked by the builder.
- Scott and chat Claude review the fault results (4.4 item 7).
- Deviation 1: nothing open. Scott decided it as O-4 (2026-12-02, spec revision 5).
