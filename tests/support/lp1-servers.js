// Helpers for tests/api-hardening.spec.js (LP1 Gate 2, docs/build/LP1.md
// section 4.2): a local stand-in for the Anthropic Messages API, and separate
// copies of the app started with only the env a test needs.
//
// The shared webServer in playwright.config.js is left alone on purpose:
// Gate 1's LP1-R3 and LP1-R4 assert that it has no Anthropic key.
const http = require("http");
const net = require("net");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");
const { RUNTIME, wranglerDev, plain } = require("./runtime");

const SERVER = path.join(__dirname, "..", "..", "src", "server.js");

// A free port on 127.0.0.1, chosen at run time.
function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.unref();
    probe.on("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

// The stub: a plain http server on 127.0.0.1 that records every request body
// and answers POST /v1/messages with a canned reply, or with whatever
// stub.respond is set to.
async function startStub() {
  const stub = {
    requests: [],
    respond: null,
    url: null,
  };
  const server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk) => (raw += chunk));
    req.on("end", () => {
      let body = raw;
      try {
        body = JSON.parse(raw);
      } catch (err) {
        // keep the raw text
      }
      stub.requests.push({ method: req.method, url: req.url, headers: req.headers, body });
      const reply = stub.respond || {
        status: 200,
        body: {
          id: "msg_stub",
          type: "message",
          role: "assistant",
          content: [
            {
              type: "text",
              text: JSON.stringify({
                recommendation: "Stub recommendation.",
                reasoning: "Stub reasoning.",
                confidence: 77,
              }),
            },
          ],
        },
      };
      const text = JSON.stringify(reply.body);
      res.writeHead(reply.status, { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(text) });
      res.end(text);
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  stub.url = "http://127.0.0.1:" + server.address().port;
  stub.stop = () => new Promise((resolve) => server.close(resolve));
  return stub;
}

// Starts node src/server.js on a free port with a minimal env (only what the
// test passes, plus what Windows needs to run node), from an empty temp
// directory so dotenv finds no .env file.
//
// LP6 change J: under LP_RUNTIME=workerd it starts the Worker instead
// (startWorker below). options.persistTo shares the Worker's Durable Object
// storage between two starts; options.config runs another wrangler config.
async function startApp(env, options = {}) {
  if (RUNTIME === "workerd") return startWorker(env, options);
  const port = await freePort();
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "lp1-app-"));
  const base = {};
  for (const k of ["PATH", "Path", "SYSTEMROOT", "SystemRoot", "TEMP", "TMP"]) {
    if (process.env[k] !== undefined) base[k] = process.env[k];
  }
  const child = spawn(process.execPath, [SERVER], {
    cwd,
    env: Object.assign(base, { PORT: String(port) }, env),
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  child.stdout.on("data", (d) => (output += d));
  child.stderr.on("data", (d) => (output += d));
  let exitCode;
  const exited = new Promise((resolve) =>
    child.on("exit", (code, signal) => {
      exitCode = code === null ? signal : code;
      resolve(exitCode);
    })
  );
  const url = "http://127.0.0.1:" + port;

  // Resolves true once the app answers HTTP, false if it exits first.
  async function ready(timeoutMs = 15000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (exitCode !== undefined) return false;
      try {
        if ((await fetch(url + "/")).status === 200) return true;
      } catch (err) {
        // not listening yet
      }
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error("app on port " + port + " neither answered nor exited in " + timeoutMs + " ms:\n" + output);
  }

  async function stop() {
    if (exitCode === undefined) {
      child.kill();
      await exited;
    }
    fs.rmSync(cwd, { recursive: true, force: true });
  }

  return { url, port, ready, stop, exited, output: () => output, hasExited: () => exitCode !== undefined };
}

// The Worker under `wrangler dev` on a free port, with the test's env as Worker
// variables, in its own process group so stop() ends wrangler and workerd
// together. Same shape as startApp's Node result.
async function startWorker(env, options) {
  const port = await freePort();
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "lp6-worker-"));
  const run = wranglerDev(port, env, options.persistTo || cwd, options.config);
  const parts = run.command.split(/\s+/).filter(Boolean);
  const child = spawn(parts[0], parts.slice(1).concat(run.args), {
    cwd,
    env: run.env,
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
  });
  let output = "";
  child.stdout.on("data", (d) => (output += d));
  child.stderr.on("data", (d) => (output += d));
  let exitCode;
  const exited = new Promise((resolve) =>
    child.on("exit", (code, signal) => {
      exitCode = code === null ? signal : code;
      resolve(exitCode);
    })
  );
  const url = "http://127.0.0.1:" + port;
  const readyLine = "Ready on " + url;

  // Resolves true once wrangler reports Ready on this port and the Worker
  // answers HTTP (any status: a Worker refusing under D-005 answers 503),
  // false if it exits first. Waiting for wrangler's line, not only for an
  // answer, keeps another process that briefly holds the port from answering.
  async function ready(timeoutMs = 60000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (exitCode !== undefined) return false;
      if (plain(output).includes(readyLine)) {
        try {
          await fetch(url + "/");
          return true;
        } catch (err) {
          // not answering yet
        }
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error("Worker on port " + port + " neither became ready nor exited in " + timeoutMs + " ms:\n" + plain(output));
  }

  function signal(name) {
    try {
      process.kill(-child.pid, name);
    } catch (err) {
      // the group has already gone
    }
  }

  async function stop() {
    if (exitCode === undefined) {
      signal("SIGTERM");
      const timer = setTimeout(() => signal("SIGKILL"), 5000);
      await exited;
      clearTimeout(timer);
    }
    fs.rmSync(cwd, { recursive: true, force: true });
  }

  return { url, port, ready, stop, exited, output: () => plain(output), hasExited: () => exitCode !== undefined };
}

module.exports = { startStub, startApp };
