// LP6 change D (docs/build/LP6.md): the Worker's bindings, set before the app
// loads. cloudflare/worker.mjs imports this file first, so src/server.js and
// src/middleware/limitStore.js see these globals when they load.
//
// The Hyperdrive binding is not touched here: reading its connection string
// while the code loads is not allowed on Cloudflare. The Worker sets
// DATABASE_URL from it on each request instead.
import { env } from "cloudflare:workers";

// src/server.js: do not create the table while the code loads.
globalThis.LP_WORKER = true;

// src/middleware/limitStore.js: keep every rate-limit count in this Durable Object.
globalThis.LP_LIMITS = env.LIMITS;
