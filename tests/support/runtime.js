// LP6 change J (docs/build/LP6.md): the suite runs on either runtime.
// LP_RUNTIME=workerd runs every server the tests start as the Cloudflare Worker
// under `wrangler dev`; otherwise they run on Node, as before.
//
// `wrangler dev` reads a .env file beside its config as Worker variables unless
// told not to, so every `wrangler dev` started here sets
// CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV=false (LP6-R6 proves it). It always reads
// a .dev.vars file, so none is ever created.
const path = require("path");

const RUNTIME = process.env.LP_RUNTIME === "workerd" ? "workerd" : "node";

if (RUNTIME === "workerd" && process.platform === "win32") {
  throw new Error("LP_RUNTIME=workerd runs on Linux or macOS only (CI job workerd).");
}

const ROOT = path.join(__dirname, "..", "..");

// Settings that are not Worker variables: the database comes through the local
// Hyperdrive connection string, and wrangler picks the port.
const NOT_VARS = ["DATABASE_URL", "PORT", "NODE_ENV"];

// With no database, a connection that is always refused: every database route
// answers 502, as the Node app does with DATABASE_URL unset.
const NO_DATABASE = "postgres://none:none@127.0.0.1:1/none";

// The command, arguments and environment that run the Worker on port with vars.
function wranglerDev(port, vars, persistTo, config) {
  const command = process.env.LP_WRANGLER || "npx -y wrangler@4.171.1";
  const args = [
    "dev",
    "--config",
    config || path.join(ROOT, "wrangler.jsonc"),
    "--ip",
    "127.0.0.1",
    "--port",
    String(port),
    "--inspector-port",
    "0",
    "--persist-to",
    persistTo,
    "--test-scheduled",
    "--show-interactive-dev-session=false",
  ];
  for (const [name, value] of Object.entries(vars)) {
    if (NOT_VARS.includes(name) || value === undefined) continue;
    args.push("--var", name + ":" + value);
  }
  const env = Object.assign({}, process.env, {
    CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV: "false",
    WRANGLER_SEND_METRICS: "false",
    CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE: vars.DATABASE_URL || NO_DATABASE,
  });
  return { command, args, env };
}

// The text with terminal colour codes removed.
function plain(text) {
  return String(text).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "");
}

module.exports = { RUNTIME, wranglerDev, plain };
