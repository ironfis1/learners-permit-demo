# LP5 as built

Builder's record of what was built against `docs/build/LP5.md` and how it deviates (standard rule 4).

## Gate 1: spend and limits

Branch `build/LP5-gate1`, from main at e931c76.

### What was built

- **A.** `recommendationCeiling` in `src/middleware/rateLimit.js`: one-hour window, `RATE_LIMIT_RECOMMENDATIONS_PER_HOUR` (default 150), one key for every request, mounted on `POST /api/recommendation` after `perIpLimiter`; variable added to `.env.example`.
- **B.** `perIpMcpLimiter` in `src/middleware/rateLimit.js`: one-hour window, `RATE_LIMIT_MCP_PER_IP_PER_HOUR` (default 60), keyed by address; `POST /mcp` uses it in place of `perIpLimiter`; variable added to `.env.example`.
- **C.** `callAnthropic` throws on a text field over `MAX_ANSWER_CHARS` (4000) or a confidence that is not finite or outside 0 to 100, and returns only `recommendation`, `reasoning` and `confidence`.
- **D.** `get_decision`'s id description is built from `SCENARIOS`: "Scenario id (1-30)".
- **E.** `mcp-security` added to project `api`'s `testMatch` in `playwright.config.js` and to `API_FILES` in `tests/suite.spec.js`.
- **LP5-R1.** The ceiling stops calls from every address and session, and a call the per-IP limiter refused does not count.
- **LP5-R2.** `/mcp` and the recommendation route each use up only their own limit.
- **LP5-R3.** The route passes on only the three fields, accepts the bounds and answers the fixed 502 one past them.
- **LP5-R4.** `tools/list` gives `get_decision`'s id the description "Scenario id (1-30)".

### Deviations

None.

### Rule 16

With main's src, and only the new test file and the two config lines in place, all four LP5 tests failed:

- LP5-R1: address C got 200 instead of 429.
- LP5-R2: A's third `tools/list` got the per-IP 429.
- LP5-R3: the extra `note` and `tool` fields were passed through.
- LP5-R4: the description read "Scenario id (1-16)".

### Full runs

On Scott's desktop, Windows, Node v26.13.0, Postgres 16 in Docker, `npx playwright test`.

| Run | Result | Time |
|---|---|---|
| 1 | 109 passed, 1 failed (H1, 2 audit rows instead of 1) | 27.6 s (28.6 s for the whole command) |
| 2 | 110 passed, 0 failed | 21.6 s (22.6 s for the whole command) |

**Note on H1:** A race in the test setup, already on main at e931c76. resetState does not wait for the page's first GET /api/state, and a late response adds the reviewed row to the audit log a second time. Chat reproduced it on main with /api/state held back 700 ms. Not caused by Gate 1. It gets its own fix (standard rule 15).

### Open

- 3.4 item 2: fault check M1 to M8 on the desktop. Scott runs it separately.
- 3.4 item 3: three timed Node 20 runs. Scott runs them separately.
