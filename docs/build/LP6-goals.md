# LP6 goals and vision: move hosting from Upsun to Cloudflare (revision 2)

Draft for Scott's approval, 2026-12-08. Revision 1 (a container on Cloudflare, about $7 a month) is replaced. Scott's budget for hosting the demo is $0 beyond what he already pays, and on 2026-12-08 he chose this path: the app runs as a plain Cloudflare Worker on his existing Workers Paid account, with Postgres on Neon's free plan. Sized against main at f2d79d3, with a scratch run of the app on Cloudflare's runtime. LP6 changes no part of the definition of The Learner's Permit, so no canon change comes first (D-010).

Nothing in this doc is decided until Scott approves it. Approving it is a yes to every choice named under "What approving this doc decides". No spec is written before that yes.

## Vision

The demo moves from Upsun to Cloudflare, costs nothing beyond the plan Scott already pays for, and behaves as it does today: same page, same API, same `/mcp`, same limits, same hourly reset. A visitor should not be able to tell it moved, except by the address.

This is a port, not a lift. Upsun runs the app as one long-lived Node process. A Worker runs the same Express code on Cloudflare's runtime (workerd), in short-lived copies in many places at once. The app's routes, prompt, data and limits stay the same. Four things underneath them change, because the runtime requires it. The suite must prove the app on the runtime that ships, not only on Node.

## What runs today

| Piece | On Upsun today | Where it is set |
| --- | --- | --- |
| App | One `nodejs:20` process running `npm start` | `.upsun/config.yaml` |
| Database | Postgres 16, one table `decisions_log`, created by `initDb()` at start | `.upsun/config.yaml`, `.environment` |
| Secrets | `ANTHROPIC_API_KEY`, `SESSION_SECRET`, `ADMIN_RESET_TOKEN` | Upsun variables |
| Limits | 100 per session, 100 per IP, 150 app-wide, 60 per IP on `/mcp` (D-004) | Upsun variables and code defaults |
| Rate-limit counters | In the process's memory | `src/middleware/rateLimit.js` |
| Hourly reset | Upsun cron calling `POST /api/admin/reset` | `.upsun/config.yaml` |
| Deploy | Upsun deploys main after green CI (D-006) | Upsun's GitHub link |

LP6 Gate 1 (PR 48, merged, never deployed) added a container image, a container Worker and a CI `image` job for revision 1. Revision 2 removes those and keeps the parts that still apply (below).

## What the scratch run found

The app was run under `wrangler dev` (Cloudflare's runtime on a local machine) with Express served through Cloudflare's Node HTTP adapter. Bundle size: 679 KiB compressed, well under the 10 MB limit.

| Finding | Effect | Fix in this design |
| --- | --- | --- |
| Express 4's body parser pulls an old `iconv-lite` that fails on Cloudflare's runtime | Every request fails | Pin `iconv-lite` 0.6.3 through `overrides` in `package.json` |
| No network call may run while the code loads | `initDb()` at start fails, so `/api/state`, `/api/review` and the reset return 502 | Create the table on the first database call instead of at start |
| A database connection cannot be shared between requests | The `pg` pool breaks under load | One connection per request, through Hyperdrive (Cloudflare's database connection service) so each request does not pay a fresh connection to Neon |
| Each copy of the Worker has its own memory | The memory-store limits split into many small counters and stop bounding spend | One Durable Object holds every count, with the same numbers and windows. Scratch: counts held across copies and across a restart |
| **D-005 does not hold.** `process.exit(1)` does nothing on Cloudflare's runtime | With `SESSION_SECRET` unset in production, the app logs "Refusing to start" and then serves every request, signing cookies with the public development secret | The Worker refuses: without a real secret the deploy fails and every request gets 503. A test pins it |
| Static files are served by Cloudflare before Express runs | `GET /` no longer issues the session cookie. One browser test flaked once on this ("No active session") | The Worker issues the cookie on the page's first load, as Express does today |
| Visitors can send their own `X-Forwarded-For` | Without a fix, a spoofed header escapes the per-IP limit | Keep `forApp` from Gate 1: the address comes only from `CF-Connecting-IP` |

With those fixes made in a scratch copy, the 77 tests that can run against a deployed address gave 75 passes and 2 that passed on retry. 42 tests (`api-security`, `api-hardening`) start their own Node servers, so they have not yet run on Cloudflare's runtime. They include body-parsing and compression checks, which is exactly where the runtimes differ.

## The design

- **The app runs in a Worker** named `learners-permit-demo`, on Scott's existing Workers Paid account, at its free `workers.dev` address. `permit.reasinger.net` redirects there from Namecheap (Scott's answer of 2026-12-07 stands).
- **Postgres 16 on Neon's free plan,** reached through Hyperdrive with query caching off. Caching is on by default with a 60-second window, which would show a visitor stale state after a review, so it is turned off.
- **One Durable Object counts every limit.** Same four limits, same numbers (100, 100, 150, 60), same one-hour windows, written in `wrangler.jsonc` and pinned by a test. On Node (local runs and the existing tests) the memory store stays.
- **The hourly reset is a Worker cron** calling the same route with the same token.
- **Secrets are Worker secrets,** set once from Scott's machine.
- **Deploys come from Workers Builds,** Cloudflare's link to GitHub, after green CI on main (D-006). No deploy token in GitHub.
- **CI proves both runtimes.** The existing suite keeps running on Node 20. A new job runs the whole suite, including the tests that start their own servers, against the app under `wrangler dev` with a local Postgres.
- **No data moves.** All data is invented and reset hourly.

What Gate 1's merged work becomes:

| Kept | Removed |
| --- | --- |
| `cloudflare/client-ip.js` (`forApp`) and its test LP6-R1 | `Dockerfile`, `.dockerignore` and test LP6-R4 |
| The `spoof_check` in `burst-spend-check.yml` | The CI `image` job |
| `cloudflare/worker.mjs` and `wrangler.jsonc`, rewritten | The container Durable Object, and tests LP6-R2 and LP6-R3, rewritten for the new config |

## Cost: $0 extra

From Cloudflare's and Neon's published pricing, checked 2026-12-07 and 2026-12-08.

| Item | Included | Demo's use, worst case under its own limits | Extra |
| --- | --- | --- | --- |
| Workers Paid plan | Already paid by Scott | | $0 |
| Worker requests | 10 million a month | Page loads plus API calls, well under | $0 |
| Durable Object requests | 1 million a month | About 4 per recommendation; the 150-an-hour ceiling caps that near 450,000 | $0 |
| Durable Object storage (SQLite) | 5 GB | A few hundred rows | $0 |
| Hyperdrive | Unlimited queries on Paid | | $0 |
| Cron, static files, Workers Builds | Included | 720 cron runs a month | $0 |
| Neon free plan | 100 compute-hours, 1 GB | Hourly reset wakes it about 5 minutes each hour, about 15 compute-hours at the smallest size (0.25), plus visits. Gate 2 caps the size at 0.25 so it cannot scale up and burn hours faster | $0. Neon never bills a free project: if the hours ran out, the database would stop until the next month |

**The one way this costs money:** a flood of automated requests. Requests that are refused with 429 still count as Worker and Durable Object requests. Ten requests a second for a whole month would pass the included amounts by about $15. Upsun's flat fee hid that risk. The guard: the Worker refuses bursts from one address before they reach the Durable Object, using Cloudflare's built-in rate limiter (per location, 60-second window), and Scott sets a usage alert on the account. Anthropic spend is unchanged: D-004's worst hour is about $0.50, about $1.00 while Upsun and Cloudflare both run.

**What a visitor may notice:** Neon sleeps after 5 idle minutes. The first request after that waits while it wakes, which Neon puts at a few hundred milliseconds. The hourly reset keeps it awake for about 5 minutes of each hour. This is the only start-up delay; there is no container to boot.

## Measure of success

LP6 succeeds when the live demo runs on Cloudflare with the same behavior and spend bound as on Upsun, costs nothing extra, and Upsun is gone. Each criterion is pass or fail.

| # | Criterion | How it is checked |
| --- | --- | --- |
| 1 | Behavior is unchanged. | Every existing test passes on Node 20, and the whole suite passes against the app on Cloudflare's runtime in CI. |
| 2 | The app fails closed. | Without a real `SESSION_SECRET`, the deploy fails and every request gets 503. Test, plus a fault check. |
| 3 | Limits are one set of counters. | A test sends calls through separate Worker copies and gets 429 at the written number. Live: the burst check gives calls 1 to 100 a 200 and call 101 a 429. |
| 4 | A visitor cannot pick their own bucket. | LP6-R1; live, a spoofed `X-Forwarded-For` from a used-up address still gets 429. |
| 5 | The live demo works end to end. | Live: the page loads with a session cookie, a review survives a reload, `/mcp` lists its four tools, the hourly reset runs. |
| 6 | The first request to a sleeping database is quick. | Live: after 10 idle minutes, `GET /api/state` answers in under 2 seconds. |
| 7 | A merge to main deploys. | Gate 3's merge changes `og:url`; the live page shows it within 15 minutes. |
| 8 | Hosting costs $0 extra. | The Cloudflare and Neon usage pages after the first 7 days show no charges beyond the existing plan, recorded in the as-built note. |
| 9 | Upsun is retired. | Per D-016: project deleted, its Anthropic key revoked, `.upsun/` and `.environment` removed. |
| 10 | The suite stays within the standard. | Default run under 60 seconds on Node 20; each CI test step under 3 minutes (spec revision 6, approved by Scott 2026-12-11: package setup on GitHub's runner is outside the limit); no retries. |

## Scope

**In scope:** the Worker, Durable Object and `wrangler.jsonc`; the four runtime changes in `src/` (table creation, database connection, limit store, D-005 refusal); the session cookie on first load; the `iconv-lite` pin; removing the container pieces; the CI job on Cloudflare's runtime; tests and fault checks; Neon, Hyperdrive, secrets, Workers Builds, the usage alert and live checks (Scott, with exact commands from chat); `og:url`, README, decisions, the redirect, and retiring Upsun.

**Out of scope:** any change to routes, limits, prompt or data; moving the Node tests off Node 20 (next milestone); a custom domain on Cloudflare (needs `reasinger.net`'s DNS moved, which Scott did not choose); the sycophancy trap (issue #12), which waits behind LP6.

## Size

One milestone, three gates, each on Scott's go.

| Gate | Who | What | Main risk |
| --- | --- | --- | --- |
| 1: build | Claude Code on Scott's desktop | Runtime changes, Worker, Durable Object store, D-005 refusal, cookie, CI job on Cloudflare's runtime, removals, tests, faults. Deploys nothing. | The 42 server-starting tests on Cloudflare's runtime. Body parsing and compression may differ, and each difference is a code change found only in the build. This is the largest unknown and could add a day. |
| 2: cutover | Scott, with commands from chat | Neon project, Hyperdrive, secrets, Workers Builds, first deploy, usage alert, live checks 1 to 6. Upsun keeps serving throughout. | The first deploy. If a check fails, visitors still have Upsun. |
| 3: finish | Claude Code, then Scott | `og:url`, README, decisions, redirect at Namecheap; then Upsun retired per D-016. | None that touches visitors. |

About the same size as revision 1's Gates 1 and 2 together, plus the CI job. Gate 1 is bigger than revision 1's Gate 1 because `src/` changes.

## What approving this doc decides

Each line is a choice. A yes to this doc is a yes to each one.

1. The Worker runs on Scott's existing Workers Paid account. No new paid plan of any kind.
2. Postgres is on Neon's free plan, reached through Hyperdrive with caching off.
3. Limits move to one Durable Object, same numbers, written in `wrangler.jsonc`.
4. The four `src/` changes above are allowed. Behavior stays the same, proven on both runtimes.
5. D-005's refusal becomes "the deploy fails and every request gets 503".
6. A burst guard and a usage alert protect the $0 budget.
7. Gate 1's container pieces are removed.
8. `permit.reasinger.net` stays a redirect to `workers.dev`; Upsun overlaps for up to 14 days, then is retired per D-016.

**Decision recorded with the spec:** D-015 is rewritten to say the above in place of the container design. D-016 stands unchanged.
