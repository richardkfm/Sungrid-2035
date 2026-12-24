import { expect, test } from './fresh-browser.ts';

for (const [code, country] of [['nl', 'Netherlands'], ['it', 'Italy'], ['fr', 'France']] as const) {
  test(`${country}: losing the switchyard splits the base, rebuilding joins it`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) => route.abort());

    await page.goto('/art-scene/index.html');
    const loading = page.locator('#load');
    const list = page.locator('#list');
    await expect(loading).toBeHidden({ timeout: 90_000 });
    if (code !== 'nl') {
      // dispatchEvent instead of click: a software-drawn page is too slow for Playwright's stability checks.
      await page.locator(`[data-c=${code}]`).dispatchEvent('click');
      await expect(page.locator(`[data-c=${code}]`)).toHaveAttribute('aria-pressed', 'true');
      await expect(loading).toBeHidden({ timeout: 90_000 });
    }
    await expect(list).toContainText('Your grid');

    await list.locator('[data-id=hub]').dispatchEvent('click');
    await expect(list).toContainText('Destroyed', { timeout: 30_000 });
    await expect(list).toContainText('Cut off');

    await page.locator('#power').dispatchEvent('click');
    await page.locator('[data-hour=night]').dispatchEvent('click');
    await list.locator('#all').dispatchEvent('click');
    await expect(list).not.toContainText('Destroyed', { timeout: 30_000 });
    expect(errors).toEqual([]);
  });
}
