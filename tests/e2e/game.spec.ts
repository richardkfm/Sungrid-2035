import { expect, test, type Page } from './fresh-browser.ts';

interface Inside {
  sungrid: {
    game: import('../../src/app/game.ts').Game;
    scene: import('../../src/render/scene.ts').GameScene;
    sound: import('../../src/ui/sound.ts').Sound;
  };
}
declare const window: Window & Inside;

/** What an integrated graphics card can draw 60 times a second. */
const MOST_CALLS = 150;
const MOST_TRIANGLES = 1_000_000;

const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).dispatchEvent('click');

async function open(page: Page, query: string, quality = 'low', shows = '.card', faction?: string, map = 'italy'): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  // Machines without a graphics card draw the low picture several times faster. Only the drawing budget needs the medium one.
  await page.addInitScript(([quality, map]) => localStorage.setItem('sungrid.settings', JSON.stringify({ quality, options: { map } })), [quality, map]);
  await page.goto(`/?${query}`);
  await expect(page.locator('#loading')).toHaveCount(0, { timeout: 90_000 });
  // dispatchEvent instead of click: a software-drawn page is too slow for Playwright's stability checks.
  await press(page, 'New match');
  if (faction) await page.getByRole('radio', { name: faction }).dispatchEvent('click');
  await press(page, 'Start match');
  await expect(page.locator(shows).first()).toBeVisible();
  await page.waitForFunction(() => window.sungrid.game.view !== undefined);
  return errors;
}

/** Puts a building on the first free place near the Headquarters, the way a click does. */
const build = (page: Page, type: string) => page.evaluate((wanted) => {
  const { game } = window.sungrid;
  const hq = game.ownBuildings.find((b) => b.type === 'headquarters')!;
  for (let r = 6; r < 16; r++) {
    for (let a = 0; a < 24; a++) {
      const x = (hq.x + 3 + Math.round(Math.cos(a / 4) * r)) * 400;
      const y = (hq.y + 2 + Math.round(Math.sin(a / 4) * r)) * 400;
      const spot = game.preview(wanted, x, y);
      if (spot.problem || spot.cables.length === 0) continue;
      game.startPlacing(wanted);
      return game.placing === wanted && game.place(x, y, false);
    }
  }
  return false;
}, type);

/**
 * The tick a paused match stopped at. Up to two older views still arrive after the pause, each only once the page
 * has drawn the one before. A slow page needs long for that, so this counts drawn frames as well as time.
 */
async function settledTick(page: Page): Promise<number> {
  const seen = await page.evaluateHandle(() => ({ tick: -1, frames: 0, since: 0 }));
  // Called once per drawn frame.
  await page.waitForFunction((seen) => {
    const { tick } = window.sungrid.game.view!;
    if (tick !== seen.tick) Object.assign(seen, { tick, frames: 0, since: performance.now() });
    else seen.frames++;
    return seen.frames >= 5 && performance.now() - seen.since >= 600;
  }, seen, { polling: 'raf', timeout: 30_000 });
  return seen.evaluate((s) => s.tick);
}

test('a player can build, train, see the power view, pause and give up', async ({ page }) => {
  const errors = await open(page, 'seed=5&speed=3');
  expect(await build(page, 'barracks')).toBe(true);
  await page.waitForFunction(() => window.sungrid.game.ownBuildings.some((b) => b.type === 'barracks' && b.done));
  await page.keyboard.press('v');
  await page.locator('[data-type=rifle]').dispatchEvent('click');
  // Slow presses on the selection panel must count, although the numbers in it change all the time.
  await page.evaluate(() => {
    const { game } = window.sungrid;
    game.select([game.ownBuildings.find((b) => b.type === 'salvageYard')!.id]);
    game.train('hauler');
  });
  const undo = page.getByText('Cancel last');
  await expect(undo).toBeVisible();
  const spot = (await undo.boundingBox())!;
  await page.mouse.move(spot.x + 10, spot.y + 8);
  await page.mouse.down();
  await page.waitForTimeout(250);
  await page.mouse.up();
  await expect(undo).toHaveCount(0);
  await page.waitForFunction(() => window.sungrid.game.ownUnits.filter((u) => u.type === 'rifle').length === 3);
  await page.keyboard.press('g');
  await expect(page.locator('.grid-panel')).toContainText('One grid');
  await expect(page.locator('.labels')).toContainText('MW');
  await page.keyboard.press('g');
  // The panels change with the next view, and none comes while the match is paused.
  await expect(page.locator('.grid-panel')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page.locator('.menu')).toContainText('Paused');
  const tick = await settledTick(page);
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => window.sungrid.game.view!.tick)).toBe(tick);
  // The other layout is one setting away, and the picture then fills the window.
  const width = () => page.locator('canvas.world').evaluate((c) => c.clientWidth);
  expect(await width()).toBeLessThan(1000);
  await press(page, 'Settings');
  await page.getByRole('radio', { name: 'Corners' }).dispatchEvent('click');
  expect(await width()).toBe(1000);
  await press(page, 'Back');
  await expect(page.locator('.card[data-type=rifle]')).toBeVisible();
  await page.getByText('Give up').dispatchEvent('click');
  await expect(page.locator('.menu')).toContainText('Defeat', { timeout: 15_000 });
  expect(errors).toEqual([]);
});

test('a match goes on after leaving it, and after closing the page without warning', async ({ page }) => {
  const errors = await open(page, 'seed=5&speed=3');
  expect(await build(page, 'barracks')).toBe(true);
  await page.waitForFunction(() => window.sungrid.game.ownBuildings.some((b) => b.type === 'barracks' && b.done));
  const squad = await page.evaluate(() => {
    const { game } = window.sungrid;
    game.select(game.ownUnits.slice(0, 2).map((u) => u.id));
    game.group('1');
    return [...game.selected];
  });
  await page.keyboard.press('Escape');
  const tick = await settledTick(page);
  await page.getByText('Save and leave').dispatchEvent('click');
  const onward = page.getByRole('button', { name: 'Continue', exact: true });
  await expect(onward).toContainText('Italy');

  const goOn = async () => {
    await page.reload();
    await expect(page.locator('#loading')).toHaveCount(0, { timeout: 90_000 });
    await onward.dispatchEvent('click');
    await page.waitForFunction(() => window.sungrid.game.view !== undefined);
    return page.evaluate(() => {
      const { game } = window.sungrid;
      return { tick: game.view!.tick, barracks: game.ownBuildings.some((b) => b.type === 'barracks' && b.done), group: game.groups.get('1') };
    });
  };
  const first = await goOn();
  expect(first).toMatchObject({ barracks: true, group: squad });
  expect(first.tick).toBeGreaterThanOrEqual(tick);
  // Nobody pauses or leaves this time.
  await page.waitForFunction((t) => window.sungrid.game.view!.tick > t + 250, first.tick);
  expect((await goOn()).tick).toBeGreaterThan(first.tick + 50);

  // A match that is over is not offered again.
  await page.keyboard.press('Escape');
  await page.getByText('Give up').dispatchEvent('click');
  await expect(page.locator('.menu')).toContainText('Defeat', { timeout: 15_000 });
  await press(page, 'Start screen');
  await expect(page.locator('.start')).toBeVisible();
  await expect(onward).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('the Assembly has its own cards, and its turbine joins a Grid Node', async ({ page }) => {
  const errors = await open(page, 'seed=5&speed=3', 'low', '.card', 'Assembly');
  await expect(page.locator('.card[data-type=gridNode]')).toBeVisible();
  await expect(page.locator('.card[data-type=switchyard]')).toHaveCount(0);
  await expect(page.locator('.card[data-type=windTurbine]')).toContainText('+12–20 MW');
  // The letter on the card works, too.
  await page.keyboard.press('c');
  await expect(page.locator('.mode')).toContainText('Wind Turbine');
  await page.keyboard.press('Escape');
  expect(await build(page, 'windTurbine')).toBe(true);
  await page.waitForFunction(() => window.sungrid.game.ownBuildings.some((b) => b.type === 'windTurbine' && b.outputKw === 12_000));
  await expect(page.locator('.sky')).toContainText('wind 60%');
  await page.keyboard.press('g');
  await expect(page.locator('.grid-panel')).toContainText('One grid, 6 buildings');
  expect(errors).toEqual([]);
});

test('the guide leads to a Grid Lockdown and can be turned off and on', async ({ page }) => {
  await open(page, 'seed=5');
  const guide = page.locator('.guide.panel');
  await expect(guide).toContainText('Build a second Solar Field');
  await expect(guide).toContainText('To win, fill your Battery Halls');
  await guide.getByText('Turn off').dispatchEvent('click');
  await expect(guide).toBeHidden();
  await expect(page.locator('.feed')).toContainText('Guide turned off');
  await page.keyboard.press('Escape');
  await press(page, 'Settings');
  await expect(page.locator('#guide')).not.toBeChecked();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('sungrid.settings')!).guide)).toBe(false);
  await page.locator('#guide').check();
  await press(page, 'Back');
  await page.getByText('Continue').click();
  await expect(guide).toBeVisible();
});

test('match options change the match and are remembered', async ({ page }) => {
  await open(page, 'seed=5');
  await page.keyboard.press('Escape');
  await page.getByText('Save and leave').click();
  const option = (group: string, name: string) => page.getByRole('radiogroup', { name: group }).getByRole('radio', { name, exact: true });
  const chosen = [['Speed', 'Very fast'], ['Starting Credits', '10,000'], ['Nights', 'Off'], ['Grid Lockdown', 'Off']] as const;
  await press(page, 'New match');
  for (const [group, name] of chosen) await option(group, name).dispatchEvent('click');
  // Leaving the page and coming back keeps them.
  await press(page, 'Back');
  await press(page, 'New match');
  for (const [group, name] of chosen) await expect(option(group, name)).toBeChecked();
  await press(page, 'Start match');
  await page.waitForFunction(() => window.sungrid.game.view?.lockdown.wins === false);
  await expect(page.locator('.guide.panel')).not.toContainText('To win');
  expect(await page.evaluate(() => window.sungrid.game.view!.credits)).toBeGreaterThanOrEqual(10_000);
  const ticks = await page.evaluate(async () => {
    const { game } = window.sungrid;
    const [from, since] = [game.view!.tick, performance.now()];
    await new Promise((done) => setTimeout(done, 6000));
    return ((game.view!.tick - from) * 1000) / (performance.now() - since);
  });
  expect(ticks).toBeGreaterThan(12.5);
  expect(ticks).toBeLessThan(17.5);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('sungrid.settings')!).options)).toEqual({ map: 'italy', speed: 'faster', credits: 10_000, lockdown: false, nights: false });
});

test('keys as in C&C: groups, camera places, selecting alike, repair and sell', async ({ page }) => {
  const errors = await open(page, 'seed=5');
  const selected = () => page.evaluate(() => window.sungrid.game.squad.map((u) => u.type).sort().join());
  const goal = () => page.evaluate(() => ({ ...window.sungrid.scene.rig.goal }));
  const clear = () => page.evaluate(() => window.sungrid.game.select([]));
  await page.evaluate(() => {
    const { game } = window.sungrid;
    game.select([game.ownUnits.find((u) => u.type === 'rifle')!.id]);
  });
  await page.keyboard.press('n');
  expect(await selected()).toBe('rifle,rifle');
  await page.keyboard.press('Control+2');
  await clear();
  await page.keyboard.press('2');
  expect(await selected()).toBe('rifle,rifle');
  await clear();
  await page.keyboard.press('Control+a');
  expect(await selected()).toBe('buggy,rifle,rifle');

  await page.keyboard.press('Shift+F2');
  const saved = await goal();
  await page.evaluate(() => window.sungrid.scene.rig.lookAt(0, 0));
  await page.keyboard.press('F2');
  expect(await goal()).toEqual(saved);
  await page.evaluate(() => window.sungrid.scene.rig.lookAt(0, 0));
  await page.keyboard.press('Alt+2');
  expect((await goal()).x).not.toBe(0);

  const click = async (type: string) => {
    await page.evaluate((wanted) => {
      const { game, scene } = window.sungrid;
      const { x, z } = scene.placeOf(game.ownBuildings.find((b) => b.type === wanted)!);
      scene.rig.lookAt(x, z, true);
    }, type);
    await page.waitForTimeout(1500);
    const box = (await page.locator('canvas.world').boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  };
  await page.keyboard.press('k');
  await expect(page.locator('.mode')).toContainText('Repair');
  await click('headquarters');
  await expect(page.locator('.mode')).toContainText('Nothing to repair');
  await page.keyboard.press('l');
  // The page hangs for longer than a message stays. It has to be seen all the same.
  await page.evaluate(() => {
    const { game } = window.sungrid;
    const tell = game.onRefused!;
    game.onRefused = (why) => {
      game.onRefused = tell;
      tell(why);
      for (const since = performance.now(); performance.now() - since < 2200;);
    };
  });
  await click('headquarters');
  await expect(page.locator('.mode')).toContainText('cannot be sold');
  await click('solarField');
  await page.waitForFunction(() => !window.sungrid.game.ownBuildings.some((b) => b.type === 'solarField'));
  // The tool stays in hand until it is put away, and Escape does that before it opens the menu.
  expect(await page.evaluate(() => window.sungrid.game.tool)).toBe('sell');
  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => window.sungrid.game.tool)).toBeUndefined();
  await expect(page.locator('.menu')).toBeHidden();
  expect(errors).toEqual([]);
});

test('a match opens with the printed town, and nobody plays until the camera has arrived or a click skips it', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const errors = await open(page, 'seed=5', 'low', '.print');
  const look = () => page.evaluate(() => {
    const { game, scene } = window.sungrid;
    return { gliding: scene.rig.gliding, tick: game.view!.tick, selected: game.selected.size };
  });
  await expect(page.locator('.hud')).toBeHidden();
  const box = (await page.locator('canvas.world').boundingBox())!;
  expect(box.width).toBe(1000);
  await page.waitForFunction(() => window.sungrid.scene.rig.print === 0);
  await expect(page.locator('.print')).toBeHidden();
  expect(await look()).toEqual({ gliding: true, tick: 0, selected: 0 });
  await page.mouse.click(box.width / 2, box.height / 2);
  expect(await look()).toMatchObject({ gliding: false, selected: 0 });
  await expect(page.locator('.hud')).toBeVisible();
  await page.waitForFunction(() => window.sungrid.game.view!.tick > 3);
  // From here on the match is like any other.
  await page.keyboard.press('Escape');
  await expect(page.locator('.menu')).toContainText('Paused');
  expect(errors).toEqual([]);
});

test('mouse: a click selects the Headquarters and a right click sends the buggy', async ({ page }) => {
  const errors = await open(page, 'seed=5');
  const at = (id: number) => page.evaluate((i) => window.sungrid.scene.screenOf(i), id);
  const buggy = await page.evaluate(() => {
    const { game, scene } = window.sungrid;
    const u = game.ownUnits.find((o) => o.type === 'buggy')!;
    scene.rig.lookAt(u.x / 100 - 256, u.y / 100 - 256, true);
    return u.id;
  });
  await page.waitForTimeout(1500);
  const p = (await at(buggy))!;
  await page.mouse.click(p.x, p.y);
  await expect(page.locator('.chosen')).toContainText('Scout Buggy');
  const start = await page.evaluate((id) => window.sungrid.game.unit(id)!.x, buggy);
  await page.mouse.click(p.x - 120, p.y + 60, { button: 'right' });
  // Compare places, not the task: on a slow machine the short trip can be over before the first look.
  await page.waitForFunction(([id, x]) => window.sungrid.game.unit(id!)!.x < x! - 300, [buggy, start], { timeout: 30_000 });
  await page.evaluate(() => {
    const { game, scene } = window.sungrid;
    const { x, z } = scene.placeOf(game.ownBuildings.find((b) => b.type === 'headquarters')!);
    scene.rig.lookAt(x, z, true);
  });
  await page.waitForTimeout(1500);
  const box = (await page.locator('canvas.world').boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator('.chosen')).toContainText('Headquarters');
  // The buggy answered both, and the recordings were found and unpacked.
  expect(await page.evaluate(() => window.sungrid.sound.heard)).toEqual(expect.arrayContaining(['buggy select', 'buggy move']));
  expect(errors).toEqual([]);
});

/** The start screen with sound, which browsers allow only after a real click. */
async function startScreen(page: Page): Promise<void> {
  await page.addInitScript(() => localStorage.setItem('sungrid.settings', JSON.stringify({ quality: 'low' })));
  await page.goto('/?seed=5');
  await expect(page.locator('#loading')).toHaveCount(0, { timeout: 90_000 });
  await page.mouse.click(4, 4);
}
const plays = (page: Page, what: 'recording' | 'live') => page.waitForFunction((what) => window.sungrid.sound.playing === what, what, { timeout: 30_000 });

test('the recording plays on the start screen, and the live music in a match', async ({ page }) => {
  await startScreen(page);
  await plays(page, 'recording');
  await press(page, 'New match');
  await press(page, 'Start match');
  await plays(page, 'live');
  await page.waitForFunction(() => window.sungrid.game.view !== undefined);
  await page.keyboard.press('Escape');
  await page.getByText('Give up').dispatchEvent('click');
  await expect(page.locator('.menu')).toContainText('Defeat', { timeout: 15_000 });
  await press(page, 'Start screen');
  await plays(page, 'recording');
});

test('without the recording, the live music plays on the start screen', async ({ page }) => {
  await page.route('**/signal-from-the-ground.mp3', (route) => route.abort());
  await startScreen(page);
  await plays(page, 'live');
});

test('mouse: holding the right button scrolls, and holding Space pulls the map', async ({ page }) => {
  const errors = await open(page, 'seed=5');
  const goal = () => page.evaluate(() => ({ ...window.sungrid.scene.rig.goal }));
  const task = () => page.evaluate(() => {
    const { x, y } = window.sungrid.game.ownUnits.find((u) => u.type === 'buggy')!;
    return { x, y };
  });
  await page.evaluate(() => {
    const { game, scene } = window.sungrid;
    game.select([game.ownUnits.find((u) => u.type === 'buggy')!.id]);
    scene.rig.lookAt(0, 0, true);
  });
  const parked = await task();
  await page.mouse.move(500, 350);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(600, 350);
  // It goes on while the mouse rests, away from where the button went down.
  await page.waitForFunction(() => window.sungrid.scene.rig.goal.x > 20);
  await page.mouse.up({ button: 'right' });
  const rest = await goal();
  expect(rest.z).toBeCloseTo(0);
  await page.waitForTimeout(1000);
  expect(await goal()).toEqual(rest);
  // Scrolling is no order.
  expect(await task()).toEqual(parked);

  // With Space the ground follows the pointer, so the view goes the other way, with and without a button.
  await page.mouse.move(500, 350);
  await page.keyboard.down('Space');
  await page.mouse.move(600, 350, { steps: 4 });
  const pulled = await goal();
  expect(pulled.x).toBeLessThan(rest.x - 5);
  await page.mouse.down();
  await page.mouse.move(700, 350, { steps: 4 });
  await page.mouse.up();
  expect((await goal()).x).toBeLessThan(pulled.x - 5);
  expect(await page.evaluate(() => window.sungrid.game.selected.size)).toBe(1);
  await page.waitForTimeout(300);
  const before = await goal();
  await page.evaluate(() => (window.sungrid.game.lastAlert = { x: 40_000, y: 40_000 }));
  await page.keyboard.up('Space');
  expect(await goal()).toEqual(before);
  // A tap still jumps to the last alert.
  await page.keyboard.press('Space');
  expect((await goal()).x).toBeCloseTo(144);
  expect(errors).toEqual([]);
});

test('going back opens the menu instead of leaving the match', async ({ page }) => {
  const errors = await open(page, 'seed=5');
  const back = () => page.evaluate(() => history.back());
  const menu = page.locator('.menu');
  await back();
  await expect(menu).toContainText('Paused');
  await page.getByText('Continue').click();
  await expect(menu).toBeHidden();
  // The click has armed it again, and going back with the menu open closes it.
  await page.keyboard.press('Escape');
  await expect(menu).toContainText('Paused');
  await back();
  await expect(menu).toBeHidden();
  // The same match goes on.
  const tick = await page.evaluate(() => window.sungrid.game.view!.tick);
  await page.waitForFunction((t) => window.sungrid.game.view!.tick > t, tick);
  await page.mouse.click(300, 300);
  await back();
  await expect(menu).toContainText('Paused');
  // From the start screen the browser goes back to where the player came from.
  await page.getByText('Save and leave').click();
  await expect(menu).toContainText('New match');
  expect(errors).toEqual([]);
  await back();
  await page.waitForURL('about:blank');
});

test('a click on a scrap pile shows what is left in it', async ({ page }) => {
  const errors = await open(page, 'seed=5');
  const look = (seen: boolean) => page.evaluate((wanted) => {
    const { game, scene } = window.sungrid;
    const hq = game.ownBuildings.find((b) => b.type === 'headquarters')!;
    const away = (s: { x: number; y: number }) => Math.hypot(s.x - hq.x * 400, s.y - hq.y * 400);
    const piles = [...game.view!.scrap].sort((a, b) => away(a) - away(b));
    const pile = wanted ? piles[0]! : piles[piles.length - 1]!;
    scene.rig.lookAt(pile.x / 100 - 256, pile.y / 100 - 256, true);
  }, seen);
  const click = async () => {
    await page.waitForTimeout(1500);
    const box = (await page.locator('canvas.world').boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  };
  await look(true);
  await click();
  await expect(page.locator('.chosen')).toContainText('Scrap pile');
  await expect(page.locator('.chosen')).toContainText(/[\d,]+ of 15,500 Credits left/);
  await page.screenshot({ path: test.info().outputPath('pile.png') });
  // The far one is where the enemy lives.
  await look(false);
  await click();
  await expect(page.locator('.chosen')).toContainText('Out of sight');
  expect(errors).toEqual([]);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 393, height: 760 }, hasTouch: true });

  test('fingers build, move the map and send a unit', async ({ page }) => {
    const errors = await open(page, 'seed=5&speed=3', 'low', '.pads');
    const press = async (selector: string) => {
      // The cards open with the next view, which takes a moment on a busy machine.
      const button = page.locator(selector).first();
      await expect(button).toBeVisible();
      await button.scrollIntoViewIfNeeded();
      const box = (await button.boundingBox())!;
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    };
    await press('.pads button');
    await press('.card[data-type=barracks]');
    await expect(page.locator('.tip')).toContainText('Uses 5 MW');
    await press('.tip .primary');
    // The buttons come with the next view. The building starts on a place where it can stand.
    await expect(page.locator('.confirm .primary')).toBeVisible();
    await expect(page.locator('.confirm .primary')).toBeEnabled();
    await press('.confirm .primary');
    await page.waitForFunction(() => window.sungrid.game.ownBuildings.some((b) => b.type === 'barracks'));

    const fingers = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...points: [number, number][]) => fingers.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
    const goal = () => page.evaluate(() => ({ ...window.sungrid.scene.rig.goal }));
    // The cards are one row. A finger swipes it and the map stays where it is.
    await press('.pads button >> nth=1');
    const row = page.locator('.cards:visible');
    const { x, y, height } = (await row.boundingBox())!;
    expect(height).toBeLessThan(110);
    const unmoved = await goal();
    const across = (from: number): [number, number] => [x + from, y + height / 2];
    await Promise.all([touch('touchStart', across(300)), ...[270, 240, 210, 180, 150, 120, 90].map((at) => touch('touchMove', across(at))), touch('touchEnd')]);
    await expect.poll(() => row.evaluate((e) => e.scrollLeft)).toBeGreaterThan(100);
    expect(await goal()).toEqual(unmoved);
    // What cannot be trained yet says what it needs.
    await expect(page.locator('.card[data-type=buggy] .needs')).toHaveText('Vehicle Works');
    await press('.pads button >> nth=1');
    await expect(row).toHaveCount(0);

    const before = await goal();
    // Sent together: waiting for a slow page between two steps would turn the drag into a long press.
    await Promise.all([touch('touchStart', [200, 400]), touch('touchMove', [160, 380]), touch('touchMove', [120, 360]), touch('touchEnd')]);
    await expect.poll(async () => (await goal()).x).toBeGreaterThan(before.x + 3);
    await Promise.all([touch('touchStart', [170, 400], [230, 400]), touch('touchMove', [140, 400], [260, 400]), touch('touchEnd')]);
    await expect.poll(async () => (await goal()).distance).toBeLessThan(before.distance - 20);

    // Nothing but the picture takes much room. The power view shows all figures only when asked.
    const heightOf = async (selector: string) => (await page.locator(selector).boundingBox())!.height;
    expect(await heightOf('.topline')).toBeLessThanOrEqual(50);
    await press('.pads button >> nth=2');
    await expect(page.locator('.grid-panel')).toBeVisible();
    expect(await heightOf('.grid-panel')).toBeLessThan(170);
    await expect(page.locator('.grid-panel .needed li').first()).toBeHidden();
    await press('.grid-panel .more');
    await expect(page.locator('.grid-panel .needed li').first()).toBeVisible();
    await press('.pads button >> nth=2');
    await expect(page.locator('.grid-panel')).toBeHidden();
    await page.evaluate(() => window.sungrid.game.select(window.sungrid.game.ownUnits.map((u) => u.id)));
    await expect(page.locator('.chosen')).toBeVisible();
    expect(await heightOf('.chosen')).toBeLessThan(135);
    await page.evaluate(() => window.sungrid.game.select([]));

    const buggy = await page.evaluate(() => {
      const { game, scene } = window.sungrid;
      const u = game.ownUnits.find((o) => o.type === 'buggy')!;
      scene.rig.lookAt(u.x / 100 - 256, u.y / 100 - 256, true);
      return u.id;
    });
    await page.waitForTimeout(1500);
    const at = (await page.evaluate((id) => window.sungrid.scene.screenOf(id), buggy))!;
    await touch('touchStart', [at.x - 60, at.y - 40]);
    await page.waitForTimeout(700);
    await touch('touchMove', [at.x + 60, at.y + 40]);
    await touch('touchEnd');
    await expect.poll(() => page.evaluate((id) => window.sungrid.game.selected.has(id), buggy)).toBe(true);
    await page.evaluate(() => window.sungrid.game.select([]));
    await page.touchscreen.tap(at.x, at.y);
    await expect(page.locator('.chosen')).toContainText('Scout Buggy');
    const start = await page.evaluate((id) => window.sungrid.game.unit(id)!.y, buggy);
    await page.touchscreen.tap(at.x, at.y - 120);
    await page.waitForFunction(([id, y]) => window.sungrid.game.unit(id!)!.y < y! - 300, [buggy, start], { timeout: 30_000 });
    expect(errors).toEqual([]);
  });
});

/** Swipes over the print on the start screen from right to left, or the other way. */
async function swipe(page: Page, way: -1 | 1): Promise<void> {
  const { x, y, width, height } = (await page.locator('.sky.swipes').boundingBox())!;
  const at = (share: number) => [x + width * (0.5 + way * share), y + height * 0.55] as const;
  await page.mouse.move(...at(-0.2));
  await page.mouse.down();
  for (const share of [-0.1, 0, 0.1, 0.2]) await page.mouse.move(...at(share));
  await page.mouse.up();
}

test('a swipe over the town changes the map, and the match is played there', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  // Settings from before there was a choice of maps and nights.
  await page.addInitScript(() => localStorage.getItem('sungrid.settings') ?? localStorage.setItem('sungrid.settings', JSON.stringify({ quality: 'low', options: { speed: 'fast', credits: 6000, lockdown: true } })));
  await page.goto('/?seed=5');
  await expect(page.locator('#loading')).toHaveCount(0, { timeout: 90_000 });
  const place = page.locator('.place');
  await expect(place).toContainText('Italy');
  await swipe(page, 1);
  await expect(place).toContainText('Italy');
  await swipe(page, -1);
  await expect(place).toContainText('The Netherlands');
  // The arrows do the same, and the choice is remembered.
  await page.getByRole('button', { name: 'Map before' }).dispatchEvent('click');
  await expect(place).toContainText('Italy');
  await page.keyboard.press('ArrowRight');
  await expect(place).toContainText('The Netherlands');
  await page.reload();
  await expect(page.locator('#loading')).toHaveCount(0, { timeout: 90_000 });
  await expect(place).toContainText('The Netherlands');
  await press(page, 'New match');
  await expect(page.getByRole('radio', { name: 'Netherlands' })).toBeChecked();
  // The posters of both sides show the chosen map, also when it is changed here.
  const posters = () => page.locator('.posters img').evaluateAll((all) => all.map((img) => (img as HTMLImageElement).src));
  const dutch = await posters();
  for (const src of dutch) expect(src).toContain('netherlands');
  await page.getByRole('radio', { name: 'Italy' }).dispatchEvent('click');
  for (const src of await posters()) expect(src).not.toContain('netherlands');
  await page.getByRole('radio', { name: 'Netherlands' }).dispatchEvent('click');
  expect(await posters()).toEqual(dutch);
  await press(page, 'Start match');
  await page.waitForFunction(() => window.sungrid.game.view !== undefined);
  expect(await page.evaluate(() => window.sungrid.game.land.country)).toBe('nl');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('sungrid.settings')!).options)).toEqual({ map: 'netherlands', speed: 'fast', credits: 6000, lockdown: true, nights: true });
  await expect(page.locator('.card[data-type=fuelOutpost]')).toContainText('Fracking Site');
  // Back to Italy in the same page: its ground and its names return.
  await page.keyboard.press('Escape');
  await page.getByText('Save and leave').click();
  await swipe(page, 1);
  await press(page, 'New match');
  await press(page, 'Start match');
  await page.waitForFunction(() => window.sungrid.game.land.country === 'it' && window.sungrid.game.view !== undefined);
  await expect(page.locator('.card[data-type=fuelOutpost]')).toContainText('Oil Outpost');
  expect(errors).toEqual([]);
});

for (const map of ['italy', 'netherlands']) test(`a long match in ${map} stays within what integrated graphics can draw`, async ({ page }) => {
  const errors = await open(page, 'seed=5&speed=20', 'medium', '.card', undefined, map);
  await page.evaluate(() => window.sungrid.scene.rig.zoom(9));
  let calls = 0;
  let triangles = 0;
  let light = 1000;
  for (let i = 0; i < 24; i++) {
    await page.waitForTimeout(1000);
    if (i % 4 === 0) await build(page, ['barracks', 'solarField', 'vehicleWorks', 'batteryHall', 'gunTurret', 'solarField'][i / 4]!);
    const now = await page.evaluate(() => {
      const { game, scene } = window.sungrid;
      for (const unit of ['rifle', 'tank', 'missile']) if (game.trainerFor(unit)) game.train(unit);
      return { ...scene.stats, light: game.view!.daylightPermille };
    });
    light = Math.min(light, now.light);
    calls = Math.max(calls, now.calls);
    triangles = Math.max(triangles, now.triangles);
  }
  const { frameMs, pixelRatio } = await page.evaluate(() => window.sungrid.scene.stats);
  console.log(`${calls} draw calls, ${triangles} triangles, ${frameMs.toFixed(0)} ms a frame at ${(pixelRatio * 100).toFixed(0)}% resolution, darkest with ${light / 10}% daylight`);
  expect(calls).toBeGreaterThan(5);
  expect(calls).toBeLessThan(MOST_CALLS);
  expect(triangles).toBeLessThan(MOST_TRIANGLES);
  expect(errors).toEqual([]);
});
