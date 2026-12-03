// LP2 change A: the hermetic test fixture. Every browser context aborts each
// request to a host other than the app's. The host comes from baseURL, so a
// LIVE_BASE_URL run keeps working against the live host.
const base = require("@playwright/test");

async function blockOtherHosts(context, baseURL) {
  const appHost = new URL(baseURL).hostname;
  await context.route(
    (url) => url.hostname !== appHost,
    (route) => route.abort("blockedbyclient")
  );
  return context;
}

const test = base.test.extend({
  // The context behind the page fixture.
  context: async ({ context, baseURL }, use) => {
    await use(await blockOtherHosts(context, baseURL));
  },
  // A context a test makes itself, with browser.newContext() or browser.newPage().
  browserContextGuard: [
    async ({ browser, baseURL }, use) => {
      const newContext = browser.newContext;
      browser.newContext = async (...args) => blockOtherHosts(await newContext.apply(browser, args), baseURL);
      await use();
      browser.newContext = newContext;
    },
    { auto: true },
  ],
});

module.exports = { test, expect: base.expect };
