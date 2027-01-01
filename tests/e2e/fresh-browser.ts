// A browser of its own for every test. Without a graphics card, the drawing work that a closed page leaves behind
// can block the next page in the same browser for minutes. Matches open without the flight from the town to the base, which has its own test.
import { test as base } from '@playwright/test';

export { expect, type Page } from '@playwright/test';

export const test = base.extend({
  context: async ({ playwright, launchOptions, baseURL, viewport, hasTouch }, use) => {
    const browser = await playwright.chromium.launch(launchOptions);
    await use(await browser.newContext({ baseURL, viewport, hasTouch, reducedMotion: 'reduce' }));
    await browser.close();
  },
});
