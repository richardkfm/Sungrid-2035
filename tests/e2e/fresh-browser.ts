// A browser of its own for every test. Without a graphics card, the drawing work that a closed page leaves behind
// can block the next page in the same browser for minutes.
import { test as base } from '@playwright/test';

export { expect, type Page } from '@playwright/test';

export const test = base.extend({
  context: async ({ playwright, launchOptions, baseURL, viewport }, use) => {
    const browser = await playwright.chromium.launch(launchOptions);
    await use(await browser.newContext({ baseURL, viewport }));
    await browser.close();
  },
});
