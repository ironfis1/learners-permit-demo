const { Client } = require("pg");

// Upsun doesn't inject a single connection-string env var - it exposes
// discrete POSTGRESQL_* vars per the "postgresql" relationship in
// .upsun/config.yaml. The .environment file at the app root (auto-sourced
// by Upsun) assembles those into DATABASE_URL, per Upsun's documented
// pattern for Node apps. Locally, set DATABASE_URL directly in .env against
// whatever Postgres instance you're using for dev.
//
// LP6 change B (docs/build/LP6.md): no pool. Cloudflare's runtime does not let
// a database connection be shared between requests, so every query opens its
// own client and closes it. DATABASE_URL is read at call time, because the
// Worker sets it from its Hyperdrive binding on each request.

// Set once ensureSchema has succeeded in this process or Worker copy.
let schemaReady = false;

async function withClient(connectionString, fn) {
  const client = new Client({ connectionString });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

async function query(text, params) {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("Database is not configured (no connection string).");
  }
  if (!schemaReady) {
    // Required here, not at the top: init.js requires this file for query().
    const { ensureSchema } = require("./init");
    await withClient(connectionString, (client) => ensureSchema(client));
    schemaReady = true;
  }
  return withClient(connectionString, (client) => client.query(text, params));
}

module.exports = { query };
