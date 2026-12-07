# Fix 2026-12-07: audit trail row added twice by a late state fetch

Author: chat Claude, 2026-12-07. Builder: Claude Code. Branch: `fix/audit-row-race`, from main after this brief merges.

## Why

The LP5 Gate 1 desktop run (`docs/build/LP5-as-built.md`) had one failure on main's own code: `tests/ui.spec.js` H1 saw 2 audit rows where it expects 1. A fresh run passed. A flaky test is a defect (standard rule 15), so this brief fixes its cause.

This is a fix, so it has no milestone spec. This brief says exactly what to change. Claude Code does not edit this file; any deviation goes in the PR description.

## Cause

`resetState` in `tests/helpers.js` reloads the page and returns when `reload()` resolves, on the load event. The page's `hydrateFromServer` fetch of `GET /api/state` can still be in flight then. If the test stores a review before the server answers that fetch, the answer contains the new row, and `hydrateFromServer` adds it to `auditLog` on top of the row the review already added. The audit trail shows it twice.

Reproduced in the cloud sandbox: holding `GET /api/state` back 700 ms gives 2 rows every time.

Since LP5 Gate 2, H1 to H4 post unsigned reviews, which the server refuses with 400, so H1 itself can no longer show the duplicate. The race is still there for any test that stores a signed review after `resetState`. The new test H5 signs its review for that reason.

A visitor cannot hit this: the queue is only rendered after hydration finishes, so there is nothing to review before then.

## Change

The page marks the end of hydration, and `resetState` waits for the mark. Exactly this diff, checked in the cloud sandbox on 2026-12-07 against main at 7a971af:

```diff
--- a/public/index.html
+++ b/public/index.html
@@ -1211,6 +1211,9 @@ hydrateFromServer().finally(()=>{
   // from persisted history - resume draining immediately rather than
   // waiting on the visitor to touch something.
   maybeAutoDrainAll();
+  // Hydration is done and the first render has run: tests wait for this
+  // before they act, so a late GET /api/state cannot add a row twice.
+  document.documentElement.dataset.hydrated = "true";
 });
 </script>
 </body>
--- a/tests/helpers.js
+++ b/tests/helpers.js
@@ -26,6 +26,15 @@ async function resetState(page) {
     }
   });
   await page.reload();
+  await waitForHydration(page);
+}
+
+// The page's first GET /api/state can still be in flight when reload()
+// resolves. A review stored before the server answers it comes back in that
+// answer and is added to the audit trail a second time. Wait until the page
+// has hydrated and rendered (public/index.html sets data-hydrated on <html>).
+async function waitForHydration(page) {
+  await page.waitForFunction(() => document.documentElement.dataset.hydrated === "true");
 }
 
 // TestPlan v4 (3-tier automation model): Supervised and Licensed both fetch
--- a/tests/ui.spec.js
+++ b/tests/ui.spec.js
@@ -14,6 +14,7 @@
 // completion, so it swaps the block for a real (mocked) response.
 const { test, expect } = require("./support/test");
 const { resetState, mockRecommendation, blockRecommendation } = require("./helpers");
+const { signedFor } = require("./support/signing");
 
 test.beforeEach(async ({ page }) => {
   await blockRecommendation(page);
@@ -165,6 +166,22 @@ test.describe("Group H - Audit Trail", () => {
     const thirdEntryStageLabel = page.locator(".audit-row").nth(0).locator(".right span").last();
     await expect(thirdEntryStageLabel).toHaveText("Supervised");
   });
+
+  test("H5: a review made while the page's first state fetch is in flight appears in the audit trail once", async ({ page }) => {
+    // Hold GET /api/state 700 ms, so the server answers it after the review below is stored.
+    await page.route("**/api/state", async (route) => {
+      await new Promise((resolve) => setTimeout(resolve, 700));
+      await route.continue();
+    });
+    await resetState(page);
+    const signed = await signedFor(page, 1, { recommendation: "x", reasoning: "y", confidence: 80 });
+    await page.evaluate(async (rec) => {
+      state[1].recommendation = rec;
+      await review(1, true);
+    }, signed);
+    await page.waitForLoadState("networkidle");
+    expect(await page.locator(".audit-row").count()).toBe(1);
+  });
 });
 
 test.describe("Group I - Auto-Drain (Supervised/Licensed automation)", () => {

`waitForHydration` waits on `document.documentElement.dataset.hydrated` and nothing else. Every test that calls `resetState` gets the wait. VE2 in `tests/verified-execution.spec.js` reloads on its own and already waits for its hydrated row, so it needs no change. The other bare `goto` and `reload` calls in the suite (the two LP1-R15 tests in `api-hardening.spec.js`, `categories.spec.js` LP4-R1, `mcp-security.spec.js` LP5-R8) either only read or store their review long after the page's first fetch has answered on an empty session, so they need no change either.

## Before and after check (standard rule 16)

1. Apply only the `tests/ui.spec.js` part of the diff to main. Run `npx playwright test tests/ui.spec.js -g "H5" --project=browser --no-deps`. Expected: 1 failed, `Expected: 1`, `Received: 2`.
2. Apply the rest of the diff. Run the same command. Expected: 1 passed.

Sandbox result: before, 5 runs with `--repeat-each 5`, all 5 failed with `Received: 2`; after, all 5 passed.

## Faults (standard rule 11)

Apply each to the fixed code alone, run the command in step 1 above, then revert.

| Fault | Change | Expected |
|---|---|---|
| R1 | In `tests/helpers.js`, delete the line `  await waitForHydration(page);` | H5 fails, `Received: 2` |
| R2 | In `public/index.html`, add `  document.documentElement.dataset.hydrated = "true";` as the first line inside `async function hydrateFromServer(){`, before `try{` | H5 fails, `Received: 2` |

Sandbox result: R1 and R2 each failed H5 with `Received: 2`.

## Full suite

Sandbox, Node v22.23.5: 115 passed in 32.2 and 31.0 seconds. Main at 7a971af, same machine: 114 passed in 31.6 seconds. The extra wait costs nothing measurable; H5 adds about 1.2 seconds (the 700 ms hold and the network idle wait).

## How the builder works

1. `git fetch`, `git switch -c fix/audit-row-race origin/main`.
2. Run the before and after check, then R1 and R2, then the full suite.
3. Commit the diff, push, and open one PR to `main` with the before and after output, the fault results and the full-suite line pasted in. Stop. Scott merges.

Where: Scott's desktop, Node 20 through `npx -y -p node@20`, Postgres 16 in Docker (`lp-pg`).

## Done when

- H5 fails before and passes after; R1 and R2 are each caught.
- The full suite passes on Scott's desktop (115 passed) and CI is green on the PR.

## Out of scope

- H1 to H4 post unsigned reviews that the server refuses with 400 (they still pass, because they check the page, not the stored row). Signing them is its own change.
- Any change to how a visitor's page hydrates.
