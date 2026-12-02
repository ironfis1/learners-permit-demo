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
