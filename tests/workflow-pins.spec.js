// Fix: SEC-17 (zizmor unpinned-uses). A tag can be moved to other code; a
// commit SHA cannot. Reads the workflow files only: no browser, no server call.
const { test, expect } = require("@playwright/test");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { execFileSync } = require("node:child_process");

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

// LP3 revision 2 (docs/build/LP3.md change C, D-008): a commit that changes only
// documentation skips both suites, and anything else runs them.

// The lines of one top-level job, by id, ends trimmed.
function ciJob(id) {
  const start = CI_LINES.findIndex((line) => line.trimEnd() === `  ${id}:`);
  if (start === -1) return [];
  const next = CI_LINES.findIndex((line, i) => i > start && (/^ {2}\S/.test(line) || /^\S/.test(line)));
  return CI_LINES.slice(start + 1, next === -1 ? undefined : next).map((line) => line.trimEnd());
}

// The script of the step with this name in job changes, as bash would get it.
function changesStepScript(name) {
  const job = ciJob("changes");
  const at = job.indexOf(`      - name: ${name}`);
  if (at === -1) return "";
  const lines = [];
  let inRun = false;
  for (const line of job.slice(at + 1)) {
    if (/^ {6}- /.test(line) || /^ {0,5}\S/.test(line)) break;
    if (line === "        run: |") {
      inRun = true;
      continue;
    }
    if (inRun) {
      if (line !== "" && !line.startsWith("          ")) break;
      lines.push(line.slice(10));
    }
  }
  return lines.join("\n");
}

test("LP3-R4 jobs test and workerd skip only when job changes says docs only, and run if it fails", () => {
  for (const id of ["test", "workerd"]) {
    const job = ciJob(id).filter((line) => !line.trim().startsWith("#"));
    expect(job.filter((line) => /^ {4}needs:/.test(line))).toEqual(["    needs: changes"]);
    expect(job.filter((line) => /^ {4}if:/.test(line))).toEqual([
      "    if: ${{ !cancelled() && needs.changes.outputs.docs_only != 'true' }}",
    ]);
  }
  const changes = ciJob("changes");
  expect(changes).toContain("      docs_only: ${{ steps.decide.outputs.docs_only }}");
  expect(changes.filter((line) => /^ {4}(needs|if):/.test(line))).toEqual([]);
});

test("LP3-R5 the decision is docs only for files under docs/ or ending in .md, and nothing else", () => {
  test.skip(process.platform === "win32", "runs the step's script in bash, which Windows does not have by default");
  const script = changesStepScript("Decide whether only docs changed");
  expect(script).not.toBe("");
  const cases = [
    [["docs/decisions.md"], "true"],
    [["docs/build/LP3.md", "README.md"], "true"],
    [["docs/fixes/notes.txt"], "true"],
    [["docs/decisions.md", "src/server.js"], "false"],
    [["src/server.js"], "false"],
    [["src/docs/x.js"], "false"],
    [["docsx/a.js"], "false"],
    [["scripts/build.cmd"], "false"],
    [["README.md", ".github/workflows/ci.yml"], "false"],
    [[], "false"],
  ];
  for (const [files, expected] of cases) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lp3-r5-"));
    try {
      fs.writeFileSync(path.join(dir, "changed-files.txt"), files.map((f) => `${f}\n`).join(""));
      const output = path.join(dir, "output.txt");
      fs.writeFileSync(output, "");
      execFileSync("bash", ["-e", "-c", script], { cwd: dir, env: { ...process.env, GITHUB_OUTPUT: output } });
      expect(`${files.join(", ")}: ${fs.readFileSync(output, "utf8")}`).toBe(`${files.join(", ")}: docs_only=${expected}\n`);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

test("LP3-R6 the changed files are the whole merge for a pull request and the whole push on main, renames as two paths", () => {
  const job = ciJob("changes");
  expect(job).toContain("          fetch-depth: 2");
  expect(job).toContain("          persist-credentials: false");
  const script = changesStepScript("List changed files");
  expect(script).toContain('if [ "$EVENT_NAME" = "pull_request" ]; then');
  expect(script).toContain('  base="HEAD^1"');
  expect(script).toContain('  git fetch --depth=1 origin "$BEFORE"');
  expect(script).toContain('  base="$BEFORE"');
  expect(script).toContain('git diff --name-only --no-renames "$base" HEAD > changed-files.txt');
  expect(job).toContain("          BEFORE: ${{ github.event.before }}");
  expect(script).not.toContain("${{");
});
