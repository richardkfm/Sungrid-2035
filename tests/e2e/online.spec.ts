import type { Browser, BrowserContext } from '@playwright/test';
import { expect, test as base, type Page } from './fresh-browser.ts';
import { record } from './recorder.ts';

interface Inside {
  sungrid: { game: import('../../src/app/game.ts').Game; room: import('../../src/net/room.ts').Room | undefined };
}
declare const window: Window & Inside;

const EXCHANGE = 9417;

/** Two people at two computers: a browser each, so that neither slows down the other's page. */
const test = base.extend<{ people: [Page, Page] }>({
  people: async ({ playwright, launchOptions, baseURL, viewport }, use, info) => {
    // Test machines cannot look up the disguised local addresses browsers use by default.
    const args = [...(launchOptions.args ?? []), '--disable-features=WebRtcHideLocalIpsWithMdns'];
    const browsers: Browser[] = [];
    const pages: Page[] = [];
    const records: (() => Promise<string>)[] = [];
    for (const name of ['Anna', 'Ben']) {
      const browser = await playwright.chromium.launch({ ...launchOptions, args });
      const context: BrowserContext = await browser.newContext({ baseURL, viewport });
      await context.addInitScript((n) => localStorage.setItem('sungrid.settings', JSON.stringify({ quality: 'low', name: n })), name);
      browsers.push(browser);
      const page = await context.newPage();
      records.push(await record(page, name));
      pages.push(page);
    }
    await use(pages as [Page, Page]);
    if (info.status !== info.expectedStatus) {
      const both = (await Promise.all(records.map((r) => r()))).join('\n').split('\n').sort().join('\n');
      console.log(`What both connections did in "${info.title}":\n${both}`);
    }
    for (const b of browsers) await b.close();
  },
});

// These tests are about the connection. Two pages at once are a lot for a machine without a graphics card, so the picture is small.
test.use({ viewport: { width: 900, height: 500 } });

const watch = (page: Page): string[] => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  return errors;
};
const load = async (page: Page, url: string) => {
  await page.goto(url);
  await expect(page.locator('#loading')).toHaveCount(0, { timeout: 90_000 });
};
// dispatchEvent instead of click: a software-drawn page is too slow for Playwright's stability checks.
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).dispatchEvent('click');
const state = (page: Page) => page.evaluate(() => {
  const { view } = window.sungrid.game;
  return { tick: view!.tick, player: view!.player, own: window.sungrid.game.ownBuildings.length, enemy: view!.buildings.filter((b) => b.owner !== view!.player).length };
});
const reach = (page: Page, tick: number) => page.waitForFunction((t) => (window.sungrid.game.view?.tick ?? 0) >= t, tick, { timeout: 60_000 });

async function meet([anna, ben]: [Page, Page], query = ''): Promise<void> {
  await load(anna, `/?exchange=${EXCHANGE}${query}`);
  await press(anna, 'Play online');
  await press(anna, 'Open a game');
  const link = anna.getByLabel('Invite link');
  await expect(link).toBeVisible({ timeout: 30_000 });
  await load(ben, await link.inputValue());
  await press(ben, 'Join game');
  for (const [page, other] of [[anna, 'Ben'], [ben, 'Anna']] as const) await expect(page.locator('.seats')).toContainText(other, { timeout: 30_000 });
}
async function begin([anna, ben]: [Page, Page]): Promise<void> {
  await press(anna, 'Ready');
  await expect(ben.locator('.seats .ready')).toContainText('Anna');
  await press(ben, 'Ready');
  for (const page of [anna, ben]) await expect(page.locator('.menu')).toBeHidden();
}

test('two players meet through an invite, play, give up and play again', async ({ people }) => {
  const [anna, ben] = people;
  const errors = [watch(anna), watch(ben)];
  await meet(people);
  // The countdown lasts three seconds, less than a slow machine may need for the first picture. So note it when it appears.
  await anna.evaluate(() => {
    const banner = document.querySelector<HTMLElement>('.banner')!;
    new MutationObserver(() => banner.textContent && (banner.dataset.seen ??= banner.textContent)).observe(banner, { childList: true, characterData: true, subtree: true });
  });
  await ben.getByRole('radio', { name: 'Assembly' }).dispatchEvent('click');
  await expect(anna.locator('.seats')).toContainText('Assembly, not ready');
  // The one who opened the game chooses the options, the other one reads them.
  await anna.getByRole('radio', { name: '6,000' }).dispatchEvent('click');
  await expect(ben.locator('.agreed')).toContainText('6,000 starting Credits');
  await anna.getByRole('radio', { name: 'Netherlands' }).dispatchEvent('click');
  await expect(ben.locator('.agreed')).toContainText('The Netherlands');
  await expect(ben.locator('.options')).toHaveCount(0);
  await begin(people);
  await expect(anna.locator('.banner')).toHaveAttribute('data-seen', /^Against Ben/, { timeout: 30_000 });
  for (const page of people) await reach(page, 10);
  const [a, b] = [await state(anna), await state(ben)];
  expect(a.player + b.player).toBe(1);
  for (const page of people) expect(await page.evaluate(() => window.sungrid.game.view!.credits)).toBeGreaterThanOrEqual(6000);
  for (const page of people) expect(await page.evaluate(() => window.sungrid.game.land.country)).toBe('nl');
  // Each sees the own base and nothing of the other one.
  expect([a.own, a.enemy, b.own, b.enemy]).toEqual([4, 0, 5, 0]);
  for (const [page, faction] of [[anna, 'consortium'], [ben, 'assembly']] as const) expect(await page.evaluate(() => window.sungrid.game.faction)).toBe(faction);
  // An order works for the one who gave it, and the menu stops nobody.
  await ben.evaluate(() => window.sungrid.game.train('hauler'));
  await ben.waitForFunction(() => window.sungrid.game.ownBuildings.some((o) => o.queue.includes('hauler')));
  await ben.keyboard.press('Escape');
  // A test machine may drop the connection for a moment. The game dials again after six seconds of silence and then goes on.
  await expect(ben.locator('.menu')).toContainText('The match goes on', { timeout: 20_000 });
  // Past the first comparison of both matches.
  await reach(ben, (await state(ben)).tick + 60);
  await press(ben, 'Give up');
  await expect(ben.locator('.menu')).toContainText('Defeat', { timeout: 20_000 });
  await expect(anna.locator('.menu')).toContainText('Victory', { timeout: 20_000 });
  await press(ben, 'Play again');
  await expect(anna.locator('.menu')).toContainText('Ben wants to play again');
  await press(anna, 'Play again');
  await expect(anna.locator('.menu')).toBeHidden({ timeout: 20_000 });
  for (const page of people) await reach(page, 10);
  // Leaving hands the win to the other side.
  await anna.evaluate(() => window.sungrid.room!.leave());
  await expect(ben.locator('.menu')).toContainText('The other player left the match', { timeout: 20_000 });
  expect(errors).toEqual([[], []]);
});

test('a broken connection comes back and the match goes on', async ({ people }) => {
  const [anna, ben] = people;
  await meet(people);
  await begin(people);
  for (const page of people) await reach(page, 20);
  // Ben does not dial again before the test has looked at the menu. Otherwise the connection may be back first.
  const redial = (allowed: boolean) => ben.evaluate((a) => void ((window.sungrid.room as unknown as { dialling: boolean }).dialling = !a), allowed);
  await redial(false);
  await ben.evaluate(() => {
    (window.sungrid.room as unknown as { link: { close(): void } }).link.close();
    // A slow machine may have been waiting for a moment already. That is over soon and must not pass for this break.
    window.sungrid.game.net = undefined;
  });
  await expect(ben.locator('.banner')).toContainText('Waiting for Anna', { timeout: 15_000 });
  await ben.keyboard.press('Escape');
  await expect(ben.locator('.menu')).toContainText('waiting for the other player');
  await redial(true);
  const { tick } = await state(anna);
  for (const page of people) await reach(page, tick + 70);
  await expect(ben.locator('.banner')).toBeHidden();
  // The open menu follows, so that giving up is offered again.
  await expect(ben.locator('.menu')).toContainText('The match goes on');
  await expect(ben.getByRole('button', { name: 'Give up', exact: true })).toBeVisible();
});

test('an old invite is explained', async ({ people }) => {
  const [anna] = people;
  await load(anna, `/?exchange=${EXCHANGE}&join=ABC234`);
  await press(anna, 'Join game');
  await expect(anna.locator('.menu')).toContainText('no open game with this code', { timeout: 30_000 });
});
