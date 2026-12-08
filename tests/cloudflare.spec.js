// Milestone LP6 (docs/build/LP6.md section 3.2): the Cloudflare image, Worker
// and config. Reads files and calls forApp directly: no browser, no server.
// Required values are asserted as literals (standard rule 12).
const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..");

function read(name) {
  return fs.readFileSync(path.join(ROOT, name), "utf8");
}

function lines(name) {
  return read(name).split(/\r?\n/).map((line) => line.trimEnd());
}

test("LP6-R1: forApp sets X-Forwarded-For to CF-Connecting-IP only, and changes nothing else", async () => {
  const { forApp } = require("../cloudflare/client-ip.js");

  const request = new Request("https://demo.example/api/recommendation?x=1", {
    method: "POST",
    headers: {
      "X-Forwarded-For": "203.0.113.9, 10.0.0.1",
      "CF-Connecting-IP": "198.51.100.7",
      cookie: "sid=abc",
      "content-type": "application/json",
    },
    body: '{"id":3}',
  });
  const result = forApp(request);
  expect(result.headers.get("X-Forwarded-For")).toBe("198.51.100.7");
  expect(result.method).toBe("POST");
  expect(result.url).toBe("https://demo.example/api/recommendation?x=1");
  expect(result.headers.get("cookie")).toBe("sid=abc");
  expect(result.headers.get("content-type")).toBe("application/json");
  expect(await result.text()).toBe('{"id":3}');

  const noEdge = forApp(
    new Request("https://demo.example/", { headers: { "X-Forwarded-For": "203.0.113.9" } })
  );
  expect(noEdge.headers.has("X-Forwarded-For")).toBe(false);
  expect(noEdge.headers.get("X-Forwarded-For")).toBe(null);
});

test("LP6-R2: wrangler.jsonc holds the live limits, the hourly reset and one container class", () => {
  const json = lines("wrangler.jsonc")
    .filter((line) => !/^\s*\/\//.test(line))
    .join("\n");
  const config = JSON.parse(json);
  expect(config.main).toBe("cloudflare/worker.mjs");
  expect(config.vars).toEqual({
    RATE_LIMIT_PER_SESSION_PER_HOUR: "100",
    RATE_LIMIT_PER_IP_PER_HOUR: "100",
    RATE_LIMIT_RECOMMENDATIONS_PER_HOUR: "150",
    RATE_LIMIT_MCP_PER_IP_PER_HOUR: "60",
  });
  expect(config.triggers).toEqual({ crons: ["0 * * * *"] });
  expect(config.containers).toEqual([
    {
      class_name: "App",
      scheduling_policy: "durable_object",
      images: { base: { dockerfile: "./Dockerfile" } },
    },
  ]);
  expect(config.durable_objects).toEqual({ bindings: [{ name: "APP", class_name: "App" }] });
});

test("LP6-R3: the Worker uses one Durable Object name, forwards forApp(request) and passes only the app's settings", () => {
  const source = read("cloudflare/worker.mjs");

  const names = [...source.matchAll(/getByName\(([^)]*)\)/g)].map((m) => m[1]);
  expect(names).toEqual(['"main"', '"main"']);

  expect(source).toContain(".fetch(forApp(request))");
  expect(source).toContain("const INACTIVITY_MS = 65 * 60 * 1000;");
  expect(source).toContain('instance: "lite"');

  const block = source.match(/const PASSED_TO_APP = \[([^\]]*)\];/);
  expect(block).not.toBeNull();
  const passed = [...block[1].matchAll(/"([^"]*)"/g)].map((m) => m[1]);
  expect(passed).toEqual([
    "ANTHROPIC_API_KEY",
    "SESSION_SECRET",
    "ADMIN_RESET_TOKEN",
    "DATABASE_URL",
    "RATE_LIMIT_PER_SESSION_PER_HOUR",
    "RATE_LIMIT_PER_IP_PER_HOUR",
    "RATE_LIMIT_RECOMMENDATIONS_PER_HOUR",
    "RATE_LIMIT_MCP_PER_IP_PER_HOUR",
  ]);

  expect(source.includes('"LP_ANTHROPIC_BASE_URL"')).toBe(false);
});

test("LP6-R4: the Dockerfile and .dockerignore are exactly the spec's", () => {
  expect(lines("Dockerfile").filter((line) => line.trim() !== "" && !line.trim().startsWith("#"))).toEqual([
    "FROM node:20-slim",
    "WORKDIR /app",
    "ENV NODE_ENV=production",
    "ENV PORT=8080",
    "COPY package.json package-lock.json ./",
    "RUN npm ci --omit=dev && npm cache clean --force",
    "COPY src ./src",
    "COPY public ./public",
    "USER node",
    "EXPOSE 8080",
    'CMD ["node", "src/server.js"]',
  ]);
  expect(lines(".dockerignore").filter((line) => line.trim() !== "")).toEqual([
    "*",
    "!package.json",
    "!package-lock.json",
    "!src/",
    "!public/",
  ]);
});
