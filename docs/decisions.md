# Decisions

**D-001: `/mcp` stays public.** `/mcp` stays unauthenticated and reachable by anyone, and the learners-permit-mcp connector stays attached to Scott's Claude account (Scott, 2026-11-30).

**D-002: `/mcp` returns only text the server generated.** A reviewed row carries its recommendation text out of `/mcp` only when that text is exactly what `POST /api/recommendation` generated for the same session and scenario. Any other row is returned with its recommendation withheld. Visitor-written text is still stored and still shown to the visitor who wrote it, in their own session.

**D-003: `/mcp` shows all sessions combined.** The MCP tools read across every session, by design: they are a public view of a demo with fake data. One visitor's rows can move a category's stage in that view until the hourly reset. Accepted.

**D-004: The spend controls are the per-IP limit and the console cap.** The per-session limit is a convenience; any GET issues a new session, so it does not stop a script. The per-IP limit (30 per hour) and the Anthropic console spend cap are the controls.

**D-005: `SESSION_SECRET` fails closed in production.** With `NODE_ENV=production`, the server refuses to start if `SESSION_SECRET` is unset or still the development default.

**D-006: Deploys stay manual for LP1.** `upsun push` does not wait for CI. A deploy gate is out of scope for this milestone and stays an open item.
