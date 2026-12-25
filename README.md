# Learner's Permit - Live Decision Console

The Learner's Permit demo, wrapped as a real Node/Express app so it can run outside a Claude.ai artifact context and run as a public demo, now a Cloudflare Worker (`docs/decisions.md` D-015). Originally a standalone HTML artifact (`learners_permit_demo.html`); this repo is the multi-day build that turns it into a deployable, testable, publicly-shareable app.

## Run it

```
npm install
cp .env.example .env
# edit .env and set ANTHROPIC_API_KEY and DATABASE_URL (any local/hosted Postgres instance)
npm start
```

Visit `http://localhost:3000` (or whatever `PORT` is set to). "Get Recommendation" now works from any browser, not just inside a Claude.ai artifact - the API call is server-side as of Day 2. Reviewed decisions persist to Postgres as of Day 3; run `npm run seed` against a clean database to pre-populate realistic demo data.

## Security note (Day 2)

Before this app is ever deployed somewhere publicly reachable:

1. Set a hard spend/usage cap on the Anthropic API key in the [Anthropic console](https://console.anthropic.com/) - this is a manual step, not something the code can enforce, and it's the backstop if the app-level rate limits below get bypassed somehow.
2. Set a real `SESSION_SECRET` (not the `dev-secret-change-me` default) via `openssl rand -hex 32`.
3. Confirm the rate limits are set to sane values for the deployment. Code defaults: `RATE_LIMIT_PER_SESSION_PER_HOUR` 15, `RATE_LIMIT_PER_IP_PER_HOUR` 30, `RATE_LIMIT_RECOMMENDATIONS_PER_HOUR` 150 (app-wide ceiling on calls to Claude), `RATE_LIMIT_MCP_PER_IP_PER_HOUR` 60.

**Live limits:** the values under `vars` in `wrangler.jsonc` are the live limits: per session, per IP, app-wide and per IP on `/mcp`, plus the Worker's burst guard per address (`RATE_LIMIT_BURST_PER_10_SECONDS`), which answers a flood before it reaches the app. Measured cost is about $0.0033 per recommendation, so the worst hour the app-wide ceiling allows is about $0.50. See D-004 in `docs/decisions.md`.

**Confirmation:** step 1 is done. The spend cap is set on this app's Anthropic API key in the console, and has been since before the public deploy (confirmed by Scott, 2026-12-01).

## Deploying to Cloudflare (LP6)

The live demo is one Cloudflare Worker, `learners-permit-demo`, at https://learners-permit-demo.reasinger-ops.workers.dev. `permit.reasinger.net` redirects there permanently, path kept; MCP clients use the `workers.dev` address, because a 301 does not carry a POST. `docs/build/LP6.md` is the spec and `docs/decisions.md` D-015 the decision.

- **The Worker.** `cloudflare/worker.mjs` runs the same Express app on Cloudflare's runtime (workerd), configured by `wrangler.jsonc`. The files in `public/` are served as static assets; `/` goes to the Worker first so the app issues the session cookie. Every copy of the Worker counts against one set of rate-limit counters, kept in a Durable Object (`cloudflare/limits.mjs`). An hourly cron trigger runs the global reset. If `SESSION_SECRET` is unset or the development default, every request answers 503.
- **Neon.** Postgres 16 on Neon's free plan: project `learners-permit-demo`, database `learners_permit_demo`. Nothing is created in it by hand; the app's first query makes the table.
- **Hyperdrive.** The configuration `learners-permit-demo` connects the Worker to Neon's direct (not pooled) connection string, with query caching off. Its id is in `wrangler.jsonc` under `hyperdrive`, bound as `HYPERDRIVE`; the Worker reads the connection string on each request.

`wrangler` is never a dependency of this repo: it runs as `npx wrangler@4.171.1`. Every `wrangler` command, not only `wrangler dev`, loads `.env` (and `.env.local`) from the folder it runs in into its own environment unless `--env-file` names another file. So every command below carries `--env-file=.env.none`, with that file present and empty in the folder you run from (keep it out of Git, for example in `.git/info/exclude`). The file must exist: Node also reads `--env-file` and stops with "not found" when it is missing. Never create a `.dev.vars` file: `wrangler dev` always reads it.

Sign in, and check the account is the one with Workers Paid:

```
npx wrangler@4.171.1 login --env-file=.env.none
npx wrangler@4.171.1 whoami --env-file=.env.none
```

Create the Hyperdrive configuration from Neon's direct connection string, held in a shell variable so it never shows on screen, then put the id it prints into `wrangler.jsonc`:

```
npx wrangler@4.171.1 hyperdrive create learners-permit-demo --caching-disabled --connection-string="$NEON_DIRECT_URL" --env-file=.env.none
```

Deploy, then set the three secrets. Secrets are typed or piped into `wrangler secret put`, never written into a file or into `wrangler.jsonc`. `SESSION_SECRET` and `ADMIN_RESET_TOKEN` are random values piped straight in:

```
npx wrangler@4.171.1 deploy --env-file=.env.none
npx wrangler@4.171.1 secret put ANTHROPIC_API_KEY --env-file=.env.none
node -e "process.stdout.write(require('crypto').randomBytes(32).toString('hex'))" | npx wrangler@4.171.1 secret put SESSION_SECRET --env-file=.env.none
node -e "process.stdout.write(require('crypto').randomBytes(32).toString('hex'))" | npx wrangler@4.171.1 secret put ADMIN_RESET_TOKEN --env-file=.env.none
npx wrangler@4.171.1 secret list --env-file=.env.none
```

After that, Workers Builds deploys main from GitHub whenever it changes, so a merged pull request goes live without running `wrangler deploy` (`docs/decisions.md` D-006).

Every visitor gets their own private queue/audit-trail/permit-stage, keyed to their session cookie - there's no shared global state to step on. A "Reset My Demo" button is right in the page header; it hits `POST /api/reset` and clears only the calling visitor's own rows. Click it as many times as you like.

To wipe *everyone's* history at once (the real global reset, not exposed in any UI): `curl -X POST https://learners-permit-demo.reasinger-ops.workers.dev/api/admin/reset -H "X-Admin-Token: $ADMIN_RESET_TOKEN"`. This is gated by `ADMIN_RESET_TOKEN` (see `.env.example`), a separate secret from the session cookie every visitor gets automatically - only the person holding that token can trigger it.

## MCP server (Day 4)

`POST /mcp` exposes four read-only tools over the SDK's stateless Streamable HTTP transport (no SSE, no session state - a deliberate choice, not an untested fallback: none of these tools need streaming, and it sidesteps any risk of a routing layer buffering/timing out a long-lived connection): `list_pending_decisions`, `get_decision`, `get_permit_status`, `get_audit_trail`. Same `perIpLimiter` rate-limit posture as the HTTP API. Verified live via a Claude Desktop custom connector pointed at the deployed `/mcp` URL.

## Tests / CI (Day 4)

`npm run test:e2e` runs the Playwright suite (`tests/logic.spec.js`, `ui.spec.js`, `api-mocked.spec.js`) against a real local instance of the app - requires `DATABASE_URL` pointed at a Postgres instance (no `ANTHROPIC_API_KEY` needed, since these specs never call the real Anthropic route). `.github/workflows/ci.yml` runs the same suite on every push/PR against a disposable `postgres:16` service container. Full test catalog, including groups not yet wired into the CI gate (persistence/hydration, session-gate/rate-limit, MCP tools, preview-environment cloning): `Learners_Permit_Demo_TestPlan_v3.md`.

The suite runs on two runtimes (`tests/support/runtime.js`). By default every server the tests start is the app on Node (`npm start`); CI job `test` runs it that way on Node 24, and a desktop run uses the Node installed there, 22.12 or newer (`engines` in `package.json`). With `LP_RUNTIME=workerd`, every server is the Cloudflare Worker under `npx -y wrangler@4.171.1 dev`, with the local Hyperdrive connection pointed at the test database, `.env` loading turned off, and no `.dev.vars` file. That mode runs on Linux or macOS only; CI job `workerd` also runs on Node 24 (`wrangler` 4.171.1 needs 22.12 or newer). The tests in `tests/cloudflare.spec.js` that start or call the Worker are skipped on Node. Main requires both jobs.

## Status

This is a work-in-progress, multi-day build. Days 3 to 5 and LP1 to LP5 ran on Upsun, which was retired on 2026-12-16 after the move to Cloudflare (D-016); the lines below that name it are history. Full spec: `Upsun_Trial_LearnersPermit_Plan_v3.md` and the per-day spec files (`Day1-Wrap-App.md` through `Day5-Polish-CostCheck-Outreach.md`) in the Drive LearnersPermit folder.

- **Day 1:** wrapped in Express, folder scaffolding for later days, local run parity with the original artifact.
- **Day 2:** `/api/recommendation` route holds the Anthropic key server-side and builds the prompt from the server's own trusted scenario data (client sends only a scenario id). Silent session-cookie gate plus per-session/per-IP rate limiting protect the route without adding any friction for a real visitor - see `Day2-Server-Side-API-Controls.md` for the full reasoning. Spend cap on the Anthropic key itself is a manual step, tracked above, and is done.
- **Day 3:** real persistence via a small Upsun-managed PostgreSQL service (`decisions_log` table). `GET /api/state` hydrates the frontend on load; `POST /api/review` writes through on every review. `npm run seed` populates realistic demo data on demand. Deployed to Upsun.
- **Public launch pivot:** moved from "one recruiter link" to "public LinkedIn traffic." `decisions_log` rows are now scoped by `session_id` so concurrent visitors never see or affect each other's data. `POST /api/reset` (visitor-facing, linked from the page as "Reset My Demo") clears only the caller's own session - no auth beyond the normal session cookie, since it can't spill over. `POST /api/admin/reset` is the real global wipe, gated by a separate `ADMIN_RESET_TOKEN` secret (constant-time comparison, see `src/middleware/session.js`), not linked from any UI.
- **Day 4 (this commit):** preview-environment data-cloning demo (branch push → Upsun clones production's Postgres data automatically, confirmed via matching `/api/state` output including timestamps; isolation confirmed via a visible code-only change present on the preview URL and absent from production). MCP server exposing 4 read-only tools (see above). Test plan reconciled to v3 and a real CI gate wired up via GitHub Actions - see above. The gate caught a real bug on its first run (malformed-JSON handling in `getRecommendation()`), fixed and reverified.
- **Day 5:** stability/cost check, final regression pass, proactive outreach handoff.
