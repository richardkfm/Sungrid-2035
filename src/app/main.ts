// Puts the pieces together: loading, the menu, one match after another, and the frame loop.
import '@fontsource/barlow-semi-condensed/latin-400.css';
import '@fontsource/barlow-semi-condensed/latin-500.css';
import '@fontsource/barlow-semi-condensed/latin-600.css';
import '../ui/style.css';
import { italy, rules } from '../data/index.ts';
import type { LevelId } from '../data/validate.ts';
import { loadAssets } from '../render/assets.ts';
import { GameScene, toMap, toScene } from '../render/scene.ts';
import { cornerFor } from '../sim/construction.ts';
import { CELL_CM } from '../sim/types.ts';
import { Controls } from '../ui/controls.ts';
import { el } from '../ui/dom.ts';
import { Hud } from '../ui/hud.ts';
import { Menu, loadSettings } from '../ui/menu.ts';
import { Minimap } from '../ui/minimap.ts';
import { Sound } from '../ui/sound.ts';
import { BUILD_ORDER, TRAIN_ORDER } from '../ui/words.ts';
import { Game } from './game.ts';

const query = new URLSearchParams(location.search);
const app = document.getElementById('app')!;
const loading = document.getElementById('loading')!;
const loadingBar = loading.querySelector('i')!;

async function run(): Promise<void> {
  const settings = loadSettings();
  const assets = await loadAssets('./game/', 'italy', (share) => (loadingBar.style.width = `${share * 100}%`));
  const canvas = el('canvas.world');
  app.append(canvas);
  const scene = new GameScene(canvas, assets, settings.quality);
  const portraits = scene.portraits([...BUILD_ORDER, 'headquarters', 'pipeline', ...TRAIN_ORDER, 'tanker'], 192, 132, '#39474c');
  const sound = new Sound(settings.volume);
  const game = new Game();
  const hud = new Hud(game, sound, portraits);
  const controls = new Controls(game, scene, canvas, hud.selectionBox, sound);
  const menu = new Menu(settings);
  const { near, nearRange } = assets.ground;
  const picture = near.image as HTMLImageElement;
  const scale = picture.width / nearRange[1];
  const minimap = new Minimap(picture, [-nearRange[0] * scale, -nearRange[0] * scale, (italy.size * CELL_CM * scale) / 100]);
  hud.mapSlot.append(minimap.canvas);
  controls.useMinimap(minimap);
  const stats = el('div.stats');
  app.append(hud.root, menu.root, stats);
  hud.root.hidden = true;

  let playing = false;
  let ended = false;
  let level: LevelId = settings.level;
  const applySettings = () => {
    sound.setVolume(settings.volume);
    controls.edgeScroll = settings.edgeScroll;
    stats.hidden = !settings.showStats && !query.has('stats');
  };
  applySettings();

  const start = (demo: boolean, chosen: LevelId = 'normal') => {
    const seed = Number(query.get('seed')) || Math.floor(Math.random() * 2 ** 31);
    playing = !demo;
    ended = false;
    level = chosen;
    scene.reset();
    hud.reset();
    game.start(chosen, seed, demo, Math.min(20, Number(query.get('speed')) || 1));
    document.body.classList.toggle('playing', !demo);
    hud.root.hidden = demo;
    controls.blocked = demo;
    controls.pings.length = 0;
    const [x, y] = demo ? [italy.size / 2, italy.size / 2] : italy.starts[0]!;
    Object.assign(scene.rig.goal, demo ? { distance: 150, yaw: 0 } : { distance: 165, yaw: 0 });
    scene.rig.lookAt(toScene((x + (demo ? 0 : 3)) * CELL_CM), toScene(y * CELL_CM), true);
    scene.rig.tilt = demo ? 12 : undefined;
    if (demo) menu.showStart();
    else menu.hide();
  };
  const pause = () => {
    if (menu.failed || !playing || !game.view || game.view.result) return;
    if (menu.open) return resume();
    game.pause(true);
    controls.blocked = true;
    menu.showPause();
  };
  const resume = () => {
    game.pause(false);
    controls.blocked = false;
    menu.hide();
  };

  menu.onStart = (chosen) => start(false, chosen);
  menu.onResume = resume;
  menu.onGiveUp = () => {
    resume();
    game.order({ kind: 'surrender' });
  };
  menu.onQuit = () => start(true);
  menu.onSettings = applySettings;
  hud.onMenu = pause;
  hud.onStop = () => controls.stop();
  hud.onAlertClick = (x, y) => scene.rig.lookAt(toScene(x), toScene(y));
  controls.onMenu = pause;
  scene.onEvent = (event, near) => {
    if (playing) sound.event(event, near);
  };
  game.onRefused = (why) => hud.refuse(why);
  game.onFailure = (message) => menu.showFailure(message);
  game.onView = (view) => {
    scene.update(view);
    if (!playing) {
      // The two computers behind the start screen never stop.
      if (view.result) start(true);
      return;
    }
    hud.events(view.events);
    hud.update(view);
    for (const e of view.events) if (e.kind === 'alert' && (e.x || e.y) && e.alert !== 'unitReady' && e.alert !== 'buildingDone') minimap.ping(e.x, e.y);
    if (view.tick % 2 === 0) minimap.draw(view, scene.outline().map((p) => ({ x: toMap(p.x), y: toMap(p.z) })));
    if (view.result && !ended) {
      ended = true;
      controls.blocked = true;
      sound.finish(view.result.winner === view.player);
      setTimeout(() => playing && game.view?.result && menu.showEnd(game.view, level), 2600);
    }
  };
  window.addEventListener('pointerdown', () => sound.wake());
  window.addEventListener('keydown', () => sound.wake());
  // A match does not go on while nobody is looking.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      if (!playing) game.pause(false);
    } else if (playing && !menu.open) pause();
    else game.pause(true);
  });
  canvas.addEventListener('webglcontextlost', () => menu.showFailure('the graphics card stopped answering'));

  let before = performance.now();
  let failed = false;
  const frame = (now: number) => {
    if (failed) return;
    requestAnimationFrame(frame);
    const seconds = Math.min(0.1, (now - before) / 1000);
    before = now;
    try {
      // A slow sway, with the hill town in the distance.
      if (!playing) scene.rig.goal.yaw = 0.02 + Math.sin(now / 14_000) * 0.14;
      controls.step(seconds);
      const { placing } = game;
      const spot = placing && game.view ? game.preview(placing, toMap(controls.pointer.x), toMap(controls.pointer.z)) : undefined;
      const corner = placing && spot ? cornerFor(rules, placing, spot.cx, spot.cy) : undefined;
      const at = placing && corner ? scene.placeOf({ type: placing, x: corner[0], y: corner[1] }) : undefined;
      scene.frame(now, {
        selected: game.selected, hovered: controls.hovered, power: game.power || placing !== undefined, pings: controls.pings,
        ghost: placing && at && spot ? { type: placing, x: at.x, z: at.z, ok: !spot.problem, cables: spot.cables } : undefined,
      });
      hud.placeProblem = spot?.problem;
      hud.placeJoins = !placing || !spot || game.joins(placing, spot.cables);
      hud.drawLabels((b) => {
        const p = scene.placeOf(b);
        return scene.project(p.x, p.y + 6, p.z);
      });
      if (!stats.hidden) {
        const s = scene.stats;
        stats.textContent = `${(1000 / s.frameMs).toFixed(0)} fps · ${s.frameMs.toFixed(1)} ms · ${s.calls} draw calls · ${(s.triangles / 1000).toFixed(0)}k triangles · resolution ${(s.pixelRatio * 100).toFixed(0)}%`;
      }
    } catch (error) {
      failed = true;
      menu.showFailure(error instanceof Error ? error.message : String(error));
      throw error;
    }
  };
  start(true);
  loading.remove();
  requestAnimationFrame(frame);
  // For the browser tests and for looking inside from the console.
  Object.assign(window, { sungrid: { game, scene, controls } });
}

run().catch((error: unknown) => {
  loading.textContent = error instanceof Error && /WebGL/i.test(error.message) ? 'This game needs WebGL 2. Turn on hardware acceleration in your browser and reload.' : `The game could not start: ${String(error)}`;
  console.error(error);
});
