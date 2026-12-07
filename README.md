# Learner's Permit — Live Decision Console

The Learner's Permit demo, wrapped as a real Node/Express app so it can run outside a Claude.ai artifact context and eventually deploy to Upsun. Originally a standalone HTML artifact (`learners_permit_demo.html`); this repo is the multi-day build that turns it into a deployable, testable, publicly-shareable app.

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

**Live limits (checked 2026-12-06):** 100 per session (environment-level variable, which overrides the 15 in `.upsun/config.yaml`), 100 per IP (project-level variable), 150 app-wide and 60 per IP on `/mcp` (code defaults, not set on Upsun). Measured cost is about $0.0033 per recommendation, so the worst hour the ceiling allows is about $0.50. See D-004 in `docs/decisions.md`.

**Confirmation:** step 1 is done. The spend cap is set on this app's Anthropic API key in the console, and has been since before the public deploy (confirmed by Scott, 2026-12-01).

## Deploying to Upsun (Day 3)

`.upsun/config.yaml` defines a `nodejs:20` app with a small `postgresql:16` service bound via the `postgresql` relationship. Upsun doesn't inject a single `DATABASE_URL` - the `.environment` file at the repo root assembles one at container start from the discrete `POSTGRESQL_*` vars the relationship exposes (Upsun's documented pattern; see comments in that file).

Secrets are never committed to `.upsun/config.yaml` (it's in Git). Set them as project variables before or after the first push:

```
upsun variable:create --level project --name env:ANTHROPIC_API_KEY --value <your key> --sensitive true
upsun variable:create --level project --name env:SESSION_SECRET --value "$(openssl rand -hex 32)" --sensitive true
# optional, defaults are already sane:
upsun variable:create --level project --name env:RATE_LIMIT_PER_SESSION_PER_HOUR --value 15
upsun variable:create --level project --name env:RATE_LIMIT_PER_IP_PER_HOUR --value 30
upsun variable:create --level project --name env:RATE_LIMIT_RECOMMENDATIONS_PER_HOUR --value 150
upsun variable:create --level project --name env:RATE_LIMIT_MCP_PER_IP_PER_HOUR --value 60
```

Then push and get the live URL:

```
upsun push
upsun url
```

After the first deploy, Upsun deploys main from GitHub whenever it changes, so a merged pull request goes live without `upsun push` (`docs/decisions.md` D-006). To check the variables, use `upsun variable:list`; `upsun variable:get` needs the full name, `env:` prefix included.

To seed realistic demo data on the live environment: `upsun ssh -- "npm run seed"`.

Every visitor gets their own private queue/audit-trail/permit-stage, keyed to their session cookie - there's no shared global state to step on. A "Reset My Demo" button is right in the page header; it hits `POST /api/reset` and clears only the calling visitor's own rows. Click it as many times as you like.

To wipe *everyone's* history at once (the real global reset, not exposed in any UI): `curl -X POST https://<live-url>/api/admin/reset -H "X-Admin-Token: $ADMIN_RESET_TOKEN"`. This is gated by `ADMIN_RESET_TOKEN` (see `.env.example`), a separate secret from the session cookie every visitor gets automatically - only the person holding that token can trigger it.

## MCP server (Day 4)

`POST /mcp` exposes four read-only tools over the SDK's stateless Streamable HTTP transport (no SSE, no session state - a deliberate choice, not an untested fallback: none of these tools need streaming, and it sidesteps any risk of a routing layer buffering/timing out a long-lived connection): `list_pending_decisions`, `get_decision`, `get_permit_status`, `get_audit_trail`. Same `perIpLimiter` rate-limit posture as the HTTP API. Verified live via a Claude Desktop custom connector pointed at the deployed `/mcp` URL.

## Tests / CI (Day 4)

`npm run test:e2e` runs the Playwright suite (`tests/logic.spec.js`, `ui.spec.js`, `api-mocked.spec.js`) against a real local instance of the app - requires `DATABASE_URL` pointed at a Postgres instance (no `ANTHROPIC_API_KEY` needed, since these specs never call the real Anthropic route). `.github/workflows/ci.yml` runs the same suite on every push/PR against a disposable `postgres:16` service container. Full test catalog, including groups not yet wired into the CI gate (persistence/hydration, session-gate/rate-limit, MCP tools, preview-environment cloning): `Learners_Permit_Demo_TestPlan_v3.md`.

## Status

This is a work-in-progress, multi-day build. Full spec: `Upsun_Trial_LearnersPermit_Plan_v3.md` and the per-day spec files (`Day1-Wrap-App.md` through `Day5-Polish-CostCheck-Outreach.md`) in the Drive LearnersPermit folder.

- **Day 1:** wrapped in Express, folder scaffolding for later days, local run parity with the original artifact.
- **Day 2:** `/api/recommendation` route holds the Anthropic key server-side and builds the prompt from the server's own trusted scenario data (client sends only a scenario id). Silent session-cookie gate plus per-session/per-IP rate limiting protect the route without adding any friction for a real visitor - see `Day2-Server-Side-API-Controls.md` for the full reasoning. Spend cap on the Anthropic key itself is a manual step, tracked above, and is done.
- **Day 3:** real persistence via a small Upsun-managed PostgreSQL service (`decisions_log` table). `GET /api/state` hydrates the frontend on load; `POST /api/review` writes through on every review. `npm run seed` populates realistic demo data on demand. Deployed to Upsun.
- **Public launch pivot:** moved from "one recruiter link" to "public LinkedIn traffic." `decisions_log` rows are now scoped by `session_id` so concurrent visitors never see or affect each other's data. `POST /api/reset` (visitor-facing, linked from the page as "Reset My Demo") clears only the caller's own session - no auth beyond the normal session cookie, since it can't spill over. `POST /api/admin/reset` is the real global wipe, gated by a separate `ADMIN_RESET_TOKEN` secret (constant-time comparison, see `src/middleware/session.js`), not linked from any UI.
- **Day 4 (this commit):** preview-environment data-cloning demo (branch push → Upsun clones production's Postgres data automatically, confirmed via matching `/api/state` output including timestamps; isolation confirmed via a visible code-only change present on the preview URL and absent from production). MCP server exposing 4 read-only tools (see above). Test plan reconciled to v3 and a real CI gate wired up via GitHub Actions - see above. The gate caught a real bug on its first run (malformed-JSON handling in `getRecommendation()`), fixed and reverified.
- **Day 5:** stability/cost check, final regression pass, proactive outreach handoff.
