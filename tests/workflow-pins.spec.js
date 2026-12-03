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
