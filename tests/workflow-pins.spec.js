// Fix: SEC-17 (zizmor unpinned-uses). A tag can be moved to other code; a
// commit SHA cannot. Reads the workflow files only: no browser, no server call.
const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const path = require("node:path");

const DIR = path.join(__dirname, "..", ".github", "workflows");

function usesLines() {
  return fs
    .readdirSync(DIR)
    .filter((name) => /\.ya?ml$/.test(name))
    .flatMap((name) =>
      fs
        .readFileSync(path.join(DIR, name), "utf8")
        .split(/\r?\n/)
        .filter((line) => /^\s*-?\s*uses:/.test(line))
        .map((line) => `${name}: ${line.trim()}`)
    );
}

test("the workflows use at least one action", () => {
  expect(usesLines().length).toBeGreaterThan(0);
});

test("every action is pinned to a full commit SHA", () => {
  const unpinned = usesLines().filter(
    (line) => !/uses:\s*["']?[\w.-]+\/[\w./-]+@[0-9a-f]{40}["']?(\s+#.*)?$/.test(line)
  );
  expect(unpinned).toEqual([]);
});

// LP3 (docs/build/LP3.md): CI runs once per pull request commit and caches the
// browser per Playwright version. Reads ci.yml as text: no YAML library.
const CI_LINES = fs.readFileSync(path.join(DIR, "ci.yml"), "utf8").split(/\r?\n/);

// The steps of the first job, each as its lines with ends trimmed.
function ciSteps() {
  const start = CI_LINES.findIndex((line) => /^ {4}steps:\s*$/.test(line));
  const steps = [];
  for (const line of CI_LINES.slice(start + 1)) {
    if (/^\S/.test(line) || /^ {1,4}\S/.test(line)) break;
    if (/^ {6}- /.test(line)) steps.push([]);
    if (steps.length && line.trim() !== "") steps[steps.length - 1].push(line.trim());
  }
  return steps.map((lines) => lines.map((line) => line.replace(/^- /, "")));
}

function stepIndex(steps, name) {
  return steps.findIndex((lines) => lines.includes(`name: ${name}`));
}

test("LP3-R1 ci.yml runs on pull requests to any branch and on pushes to main only", () => {
  const start = CI_LINES.findIndex((line) => /^on:\s*$/.test(line));
  expect(start).toBeGreaterThanOrEqual(0);
  const block = [];
  for (const line of CI_LINES.slice(start + 1)) {
    if (/^\S/.test(line)) break;
    if (line.trim() === "" || line.trim().startsWith("#")) continue;
    block.push(line.trimEnd());
  }
  expect(block).toEqual([
    "  push:",
    '    branches: ["main"]',
    "  pull_request:",
    '    branches: ["**"]',
  ]);
});

test("LP3-R2 ci.yml caches the browser per Playwright version and installs system packages every run", () => {
  const steps = ciSteps();
  const version = stepIndex(steps, "Read the Playwright version");
  const cache = stepIndex(steps, "Cache Playwright browsers");
  const deps = stepIndex(steps, "Install Playwright system dependencies");
  const download = stepIndex(steps, "Download Playwright browser");
  const run = steps.findIndex((lines) => lines.includes("run: npm run test:e2e"));
  expect([version, cache, deps, download, run].every((i) => i >= 0)).toBe(true);
  expect(version).toBeLessThan(cache);
  expect(cache).toBeLessThan(deps);
  expect(deps).toBeLessThan(download);
  expect(download).toBeLessThan(run);

  expect(steps[version]).toContain("id: pw");
  expect(steps[version].join("\n")).toContain("require('@playwright/test/package.json').version");

  expect(steps[cache]).toContain("id: pw-cache");
  expect(steps[cache].some((line) => /^uses: actions\/cache@[0-9a-f]{40}(\s+#.*)?$/.test(line))).toBe(true);
  expect(steps[cache]).toContain("path: ~/.cache/ms-playwright");
  expect(steps[cache]).toContain("key: playwright-${{ runner.os }}-${{ steps.pw.outputs.version }}");

  expect(steps[deps]).toContain("run: npx playwright install-deps chromium");
  expect(steps[deps].filter((line) => line.startsWith("if:"))).toEqual([]);

  expect(steps[download]).toContain("run: npx playwright install chromium");
  expect(steps[download]).toContain("if: steps.pw-cache.outputs.cache-hit != 'true'");

  expect(steps.filter((lines) => lines.join("\n").includes("--with-deps"))).toEqual([]);
});

test("LP3-R3 the first job is test, its tests limited to 3 minutes (job 6, LP6 revision 6)", () => {
  const start = CI_LINES.findIndex((line) => /^jobs:\s*$/.test(line));
  expect(start).toBeGreaterThanOrEqual(0);
  const rest = CI_LINES.slice(start + 1);
  const first = rest.findIndex((line) => /^ {2}\S/.test(line) && !line.trim().startsWith("#"));
  expect(rest[first].trimEnd()).toBe("  test:");
  const next = rest.findIndex((line, i) => i > first && (/^ {2}\S/.test(line) || /^\S/.test(line)));
  const job = rest.slice(first + 1, next === -1 ? undefined : next);
  expect(job.filter((line) => /^ {4}timeout-minutes:/.test(line)).map((line) => line.trimEnd())).toEqual([
    "    timeout-minutes: 6",
  ]);
  const step = job.findIndex((line) => line.trimEnd() === "      - name: Run Playwright specs (logic, ui, api-mocked)");
  expect(step).toBeGreaterThanOrEqual(0);
  expect(job[step + 1].trimEnd()).toBe("        timeout-minutes: 3");
});
