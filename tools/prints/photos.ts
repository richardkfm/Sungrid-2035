// Takes the photos that build.py turns into line prints: two computers play a while, and the game's own scene draws what they built.
//   npm run build && node tools/prints/photos.ts [name ...]
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { preview } from 'vite';
import { Computer } from '../../src/ai/computer.ts';
import { levels, maps, rules, type MapId } from '../../src/data/index.ts';
import { Match } from '../../src/sim/match.ts';
import { TOWNS } from '../../src/render/camera.ts';
import { viewFor } from '../../src/sim/view.ts';

type Point = readonly [x: number, y: number, z: number];

/** Where the camera stands and looks, in metres from the middle of the map. */
const PHOTOS: { name: string; map?: MapId; seed: number; width: number; height: number; from: Point; to: Point; angle: number }[] = [
  // A match opens with the same view, so its numbers stand with the camera.
  { name: 'town', seed: 7, ...TOWNS.italy },
  { name: 'netherlands', map: 'netherlands', seed: 7, ...TOWNS.netherlands },
  { name: 'consortium', seed: 21, width: 1600, height: 1200, from: [-196, 40, 268], to: [-136, 20, 110], angle: 38 },
  { name: 'assembly', seed: 7, width: 1440, height: 1200, from: [246, 40, -70], to: [120, 14, -190], angle: 34 },
  { name: 'consortium-netherlands', map: 'netherlands', seed: 21, width: 1600, height: 1200, from: [-176, 27, 330], to: [-217, 17, 110], angle: 24 },
  { name: 'assembly-netherlands', map: 'netherlands', seed: 7, width: 1440, height: 1200, from: [262, 32, -66], to: [150, 15, -230], angle: 28 },
];
/** Eleven minutes, when both bases have grown. */
const TICKS = 6500;
const OUT = fileURLToPath(new URL('./out/', import.meta.url));

function played(seed: number, map: MapId) {
  const match = new Match(rules, maps[map], seed, ['consortium', 'assembly']);
  const computers = [new Computer(1, levels.normal, seed ^ 0x5bd1e995, 'assembly'), new Computer(0, levels.normal, seed ^ 0x1b873593, 'consortium')];
  while (!match.result && match.world.tick < TICKS) {
    for (const c of computers) for (const order of c.think(match.world)) match.order(c.player, order);
    match.step();
  }
  const view = viewFor(match.world, 0, [], undefined, true);
  return { ...view, weather: { ...view.weather, sunPermille: rules.match.weather.clearSunPermille }, sight: [...view.sight].map(() => 2) };
}

mkdirSync(OUT, { recursive: true });
const server = await preview({ preview: { port: 4198, strictPort: true } });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const wanted = process.argv.slice(2);
for (const { name, map = 'italy', seed, width, height, from, to, angle } of PHOTOS) {
  if (wanted.length > 0 && !wanted.includes(name)) continue;
  const page = await browser.newPage({ viewport: { width, height } });
  page.setDefaultTimeout(180_000);
  await page.addInitScript((map) => localStorage.setItem('sungrid.settings', JSON.stringify({ quality: 'high', options: { map } })), map);
  await page.goto('http://localhost:4198/');
  await page.waitForFunction(() => 'sungrid' in window);
  const photo = await page.evaluate(({ view, from, to, angle }) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { scene } = (window as any).sungrid;
    const { rig } = scene;
    rig.step = () => {
      rig.camera.fov = angle;
      rig.camera.updateProjectionMatrix();
      rig.camera.position.set(...from);
      rig.camera.lookAt(...to);
      rig.camera.updateMatrixWorld();
    };
    Object.assign(rig.now, { x: to[0], y: to[1], z: to[2], distance: 200 });
    Object.assign(scene.scene.fog, { near: 460, far: 1150 });
    scene.markers.group.visible = false;
    scene.update({ ...view, sight: new Uint8Array(view.sight) });
    const canvas = document.querySelector<HTMLCanvasElement>('canvas.world')!;
    const nothing = { selected: new Set(), hovered: 0, power: false, violet: false, ghost: undefined, pings: [], lost: [] };
    // A few frames, so that shadows, fog and turrets have settled.
    for (let i = 0, now = performance.now(); i < 12; i++) scene.frame(now + i * 100, nothing);
    return canvas.toDataURL('image/png');
  }, { view: played(seed, map), from, to, angle });
  writeFileSync(`${OUT}${name}.png`, Buffer.from(photo.split(',')[1]!, 'base64'));
  console.log(name);
  await page.close();
}
await browser.close();
await server.close();
