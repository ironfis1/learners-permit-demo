# LP6 goals and vision: move hosting from Upsun to Cloudflare

Draft for Scott's approval, 2026-12-07. The spec built from it is `docs/build/LP6.md`. Sized against main at 971d422. LP6 changes no part of the definition of The Learner's Permit, so no canon change comes first (D-010).

## Vision

The demo moves from Upsun to Cloudflare and behaves exactly as it does today: same page, same API, same `/mcp`, same limits, same hourly reset. A visitor should not be able to tell it moved, except by the address.

LP6 is a hosting move, not a rewrite. The Node app that runs on Upsun is the app that runs on Cloudflare, byte for byte. The suite that proves the app today keeps proving the app that ships.

Two things get better on the way:

1. **The live limits live in the repo.** Today the per-session and per-IP values that bound spend sit in Upsun variables, where D-004 had to go and read them (issue #18). On Cloudflare they are plain values in `wrangler.jsonc`, pinned by a test.
2. **The deploy holds no credential in GitHub.** Cloudflare builds and deploys main from its own side, as Upsun does today, so the public repo's Actions never hold a deploy token.

## What runs today

| Piece | On Upsun today | Where it is set |
| --- | --- | --- |
| App | One `nodejs:20` container running `npm start` | `.upsun/config.yaml` |
| Database | Postgres 16 service, one table `decisions_log`, created by `initDb()` on boot | `.upsun/config.yaml`, `.environment` builds `DATABASE_URL` |
| Secrets | `ANTHROPIC_API_KEY`, `SESSION_SECRET`, `ADMIN_RESET_TOKEN` | Upsun project variables |
| Limits | 100 per session, 100 per IP, 150 app-wide, 60 per IP on `/mcp` (D-004) | Upsun variables, two of them; the rest are code defaults |
| Rate-limit counters | In the app's memory (`express-rate-limit` memory store), one process | `src/middleware/rateLimit.js` |
| Visitor address | `trust proxy` of 1 hop, so `req.ip` is the last `X-Forwarded-For` entry, which Upsun's router sets | `src/server.js` |
| Hourly reset | Upsun cron, `POST /api/admin/reset` with the admin token, every hour on the hour | `.upsun/config.yaml` |
| Deploy | Upsun deploys main when it changes; main needs green CI (D-006) | Upsun's GitHub link |
| Address | `main-bvxea6i-rrshddwezjuei.us-3.platformsh.site`, also in the page's `og:url` and `og:image` | `public/index.html` |

## The design, and why

**The app runs in a Cloudflare Container, behind a small Worker.** The Worker sends every request to one Durable Object named `main`, which runs one container built from a new `Dockerfile`. This is the only option that keeps the app unchanged:

- **Workers alone (no container)** would run the app on Cloudflare's own runtime, not Node. The suite runs on Node, so it would stop proving what ships. Worse, a Worker runs in many places at once, so the in-memory rate limits would split into many small counters and stop bounding spend. They would have to be rebuilt on Durable Objects, and `/mcp`'s transport would need proving on the new runtime. That is a rewrite of the spend controls LP5 just finished.
- **One container, one Durable Object name,** gives one Node process, as on Upsun. The memory-store counters keep their meaning.

**The container sleeps only after 65 minutes with no requests.** A sleep wipes the in-memory counters. Every limit has a one-hour window, so after 65 idle minutes no count that still applies can be lost. In practice the hourly reset wakes it every hour, so it stays up. A deploy or host restart still wipes the counters, as an Upsun deploy does today.

**The Worker sets the visitor's address.** Cloudflare's edge puts the visitor's address in `CF-Connecting-IP`, which the visitor cannot set. The Worker drops any `X-Forwarded-For` the visitor sent and writes that address in its place, so `trust proxy` of 1 keeps working. The scratch run showed why this matters: with the request passed through as is, a visitor who sends a different `X-Forwarded-For` on each call never hits the per-IP limit. That is the one way this move could quietly break D-004.

**Postgres moves to Neon's free plan (Q1).** Containers have no lasting disk, and Cloudflare's own database (D1) is SQLite, which would mean rewriting every query and running the suite against an engine production does not use. Neon is managed Postgres 16 with a free plan: 100 compute-hours a month, 1 GB of storage, and it sleeps after 5 idle minutes. The demo's table is tiny and is wiped every hour, and the hourly reset wakes the database for about 5 minutes each time, about 15 compute-hours a month.

**Secrets become Worker secrets,** set once from Scott's machine with `wrangler secret put`, passed to the container at start. Only the eight names the app reads are passed. The test-only `LP_ANTHROPIC_BASE_URL` is never passed, and a test pins that.

**The hourly reset becomes a Worker cron** on the same schedule, calling the same route with the same token.

**Deploys come from Workers Builds,** Cloudflare's own link to GitHub. It builds the image and deploys when main changes, as Upsun does. Main stays protected, so a deploy still waits for green CI (D-006). A new CI job, `image`, builds the `Dockerfile` and runs the container against Postgres on every pull request, so an image that cannot start never reaches main.

**No data moves.** All data is invented and reset every hour. The new database starts empty, as it does after any reset.

## Measure of success

LP6 succeeds when the live demo runs on Cloudflare with the same behavior and the same spend bound as on Upsun, the limits are written in the repo, and Upsun is gone.

Each criterion is pass or fail:

| # | Criterion | How it is checked |
| --- | --- | --- |
| 1 | The app is unchanged. | Nothing under `src/` or `public/` changes in Gates 1 and 2. All 115 existing tests pass. |
| 2 | The image starts and fails closed. | The new CI job `image`: without `SESSION_SECRET` the container exits with the D-005 refusal; with one it serves `GET /` and `GET /api/state` with 200, as a non-root user. |
| 3 | A visitor cannot pick their own rate-limit bucket. | A test on the Worker's address function; live, a spoofed `X-Forwarded-For` from an address that has used its limit still gets 429. |
| 4 | The live limits are the written ones. | `wrangler.jsonc` holds 100, 100, 150 and 60, pinned by a test. Live, the burst check gives calls 1 to 100 a 200 and call 101 a 429, and one call from Scott's own machine, a different address, still gets 200. |
| 5 | The live demo works end to end. | Live: the page loads, a recommendation is reviewed and survives a reload, `/mcp` lists its four tools, and the hourly reset runs on the hour. |
| 6 | A merge to main deploys the new code. | Gate 3's merge changes the page's `og:url`; the live page shows the new value within 15 minutes. |
| 7 | Hosting costs at most $10 a month at the demo's traffic. | Cloudflare usage after the first 7 days, scaled to a month, recorded in the as-built note. Estimate: about $7 (below). |
| 8 | Upsun is retired. | The Upsun project is deleted, its Anthropic key revoked, and `.upsun/` and `.environment` removed from the repo. |
| 9 | The suite stays within the standard. | Default run under 60 seconds on Node 20, CI under 3 minutes per job, no retries. |

## Cost

From Cloudflare's and Neon's published pricing, checked 2026-12-07.

| Item | Monthly |
| --- | --- |
| Workers Paid plan (required for Containers) | $5.00 |
| Container, `lite` (256 MiB, 1/16 vCPU, 2 GB disk), up all month: memory past the 25 GiB-hours included | about $1.42 |
| Disk past the 200 GB-hours included | about $0.32 |
| CPU, billed on use; an idle Node process is near the 375 vCPU-minutes included | under $0.25 |
| Worker requests, Durable Object, cron | inside the plan |
| Neon free plan | $0 |
| **Total** | **about $7** |

The scratch run measured the app at 36 MiB of memory, so `lite` has room. Anthropic spend is unchanged: D-004's worst hour is about $0.50. While Upsun and Cloudflare both run (Q3), each has its own ceiling, so the worst hour is about $1.00.

## Scope

**In scope**

- A `Dockerfile` and `.dockerignore` for the app as it is.
- The Worker, its Durable Object and `wrangler.jsonc`.
- The CI job `image`, and a spoof check added to `burst-spend-check.yml`.
- Tests that pin the Worker's address handling and the config values.
- Setting up Cloudflare and Neon, the secrets, Workers Builds, and the live checks (Scott, with exact commands from chat).
- Pointing the page's `og:url` and `og:image` at the new address, updating the README and the decisions, and retiring Upsun.

**Out of scope**

- Any change to the app's behavior, routes, limits, prompt or data.
- Moving off Node 20. Node 20 left long-term support in April 2026, so the image starts on an unsupported runtime, exactly as Upsun's `nodejs:20` does today. Moving to Node 24 changes the runtime under every test and every timing, so it is its own milestone, next after LP6.
- Moving rate limiting into Durable Objects. One container keeps the current counters correct.
- Upsun's preview environments (the Day 4 data-cloning demo). Cloudflare has no equivalent for a container app, and no part of The Learner's Permit depends on them.
- The sycophancy trap (issue #12), which waits behind LP6.

## Size

One milestone, LP6, three gates. Each gate goes on Scott's go.

| Gate | Who | What it does | Main risk |
| --- | --- | --- | --- |
| 1: build | Claude Code on Scott's desktop | `Dockerfile`, Worker, `wrangler.jsonc`, CI job `image`, the spoof check, tests. Deploys nothing; Upsun keeps serving. | Containers API changes. Cloudflare deprecated its first Containers package this year; the spec uses the current Durable Object API, which the scratch run exercised. |
| 2: cutover | Scott, with commands from chat | Cloudflare and Neon accounts, secrets, Workers Builds, first deploy, live checks 1 to 5. Upsun keeps serving the old address throughout. | The first deploy. If a live check fails, nothing changes for visitors: the old address still works. |
| 3: finish | Claude Code, then Scott | `og:url` and `og:image`, README, decisions, comments that name Upsun; live check 6. After Scott retires Upsun, remove `.upsun/` and `.environment`. | None that touches visitors. |

**Rollback.** Until Upsun is deleted, the old address keeps working, so rollback is doing nothing. After that, rollback is a revert pull request, which Workers Builds deploys like any merge.

## Open questions

Three choices, each with a recommendation. Scott answered Q2 on 2026-12-07: the demo's public link is `permit.reasinger.net`. That domain's DNS is not on Cloudflare, and a Worker custom domain needs it there (a CNAME setup needs Cloudflare's Business plan), so the link is a redirect at the domain's current DNS host to the Worker's `workers.dev` address. Approving this doc as written takes the recommendations for Q1 and Q3.

| # | Question | Recommended | Why | Other options |
| --- | --- | --- | --- | --- |
| Q1 | Where does Postgres live? | **Neon, free plan,** Postgres 16, AWS US East (Ohio) | Same engine and version as CI and Upsun, no cost, nothing to run. | Postgres inside the container: no new vendor, but every restart or deploy wipes all visitors' data, and the container needs a bigger, costlier instance. PlanetScale Postgres, billed through Cloudflare: one bill, but a paid plan for a table that holds an hour of invented data. |
| Q2 | What address does the demo use? | **A hostname on a domain Scott owns. Answered: `permit.reasinger.net`, as a redirect to the `workers.dev` address** | This move breaks every link to the Upsun address. A hostname Scott owns is the last address change, whatever hosts it later. | The free `learners-permit-demo.<account>.workers.dev` address. No setup, but it is tied to Cloudflare, so a later move breaks links again. |
| Q3 | What happens to the Upsun address? | **Leave Upsun running, unchanged, until Scott has updated his public links, at most 14 days, then delete it** | Old links keep working while they are updated. No redirect to build. | Delete Upsun at cutover: no overlap cost, but every link to the old address breaks at once. |

**Decision recorded with the spec pull request:**

- **D-015: the demo is hosted on Cloudflare.** One container running the unchanged Node app, behind a Worker, with Postgres on Neon. The Worker sets the visitor's address from `CF-Connecting-IP`. The live limits are written in `wrangler.jsonc`.

At Gate 3, D-006 (deploys) and the Tier and exposure section are rewritten for Cloudflare, and D-004 points to `wrangler.jsonc` for the live values.
