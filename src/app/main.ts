// Puts the pieces together: loading, the menu, one match after another, and the frame loop.
import '@fontsource/familjen-grotesk/latin-500.css';
import '@fontsource/familjen-grotesk/latin-600.css';
import '@fontsource/familjen-grotesk/latin-700.css';
import '../ui/style.css';
import { levels, maps, rules, type MapId } from '../data/index.ts';
import { sameOptions } from '../data/options.ts';
import { PeerExchange } from '../net/exchange.ts';
import { readCode, Room } from '../net/room.ts';
import { FILES, loadAssets, loadGround, type Ground } from '../render/assets.ts';
import { GameScene, toMap, toScene, type Highlights } from '../render/scene.ts';
import { cornerFor } from '../sim/construction.ts';
import { CELL_CM, type FactionId } from '../sim/types.ts';
import { Controls } from '../ui/controls.ts';
import { el, setText } from '../ui/dom.ts';
import { Hud, SHORT_WAIT_MS } from '../ui/hud.ts';
import { Lobby } from '../ui/lobby.ts';
import { Menu, loadSettings, otherFaction } from '../ui/menu.ts';
import { Minimap } from '../ui/minimap.ts';
import { Opening } from '../ui/opening.ts';
import { Sound } from '../ui/sound.ts';
import { BUILD_ORDER, clock, speakOf, TRAIN_ORDER } from '../ui/words.ts';
import { BackGuard } from './back.ts';
import { Game } from './game.ts';
import { OPENING_MS, type Opponent } from './messages.ts';

const query = new URLSearchParams(location.search);
/** Port of an exchange on this computer, for tests. */
const localExchange = Number(query.get('exchange')) || undefined;
const TITLE = document.title;
const app = document.getElementById('app')!;
const loading = document.getElementById('loading')!;
const loadingBar = loading.querySelector('i')!;

async function run(): Promise<void> {
  const settings = loadSettings();
  let files = 0;
  const loaded = () => void (loadingBar.style.width = `${(++files / FILES) * 100}%`);
  const loadingAssets = loadAssets('./game/', loaded);
  /** The grounds of the maps that can be played right away. */
  const grounds = new Map<MapId, Ground>();
  const underway = new Map<MapId, Promise<void>>();
  /** Loads a map, unless that has been done. */
  const prepare = (map: MapId): Promise<void> => {
    const work = underway.get(map) ?? loadGround('./game/', map, loadingAssets, loaded).then((ground) => void grounds.set(map, ground));
    underway.set(map, work);
    // The connection may be back at the next try.
    work.catch(() => underway.delete(map));
    return work;
  };
  const [assets] = await Promise.all([loadingAssets, prepare(settings.options.map)]);
  const canvas = el('canvas.world');
  app.append(canvas);
  const scene = new GameScene(canvas, assets, settings.quality);
  const minimap = new Minimap();
  const opening = new Opening();
  let shown: MapId | undefined;
  const portrait = (names: string[]) => scene.portraits(names, 192, 132, '#181a20');
  const show = (map: MapId) => {
    if (map === shown) return;
    const fuel = shown && maps[shown].fuel;
    shown = map;
    const { near, nearRange } = grounds.get(map)!;
    const picture = near.image as HTMLImageElement;
    const scale = picture.width / nearRange[1];
    scene.useMap(map, grounds.get(map)!);
    minimap.useMap(maps[map], picture, [-nearRange[0] * scale, -nearRange[0] * scale, (maps[map].size * CELL_CM * scale) / 100]);
    opening.useMap(map);
    speakOf(maps[map].fuel);
    if (fuel && fuel !== maps[map].fuel) for (const [name, url] of portrait(['fuelOutpost'])) portraits.set(name, url);
  };
  show(settings.options.map);
  const portraits = portrait([...Object.values(BUILD_ORDER).flat(), 'headquarters', 'pipeline', ...Object.values(TRAIN_ORDER).flat(), 'tanker', 'swarmDrone']);
  const sound = new Sound(settings);
  const game = new Game();
  const hud = new Hud(game, sound, portraits);
  const controls = new Controls(game, scene, canvas, hud.selectionBox, sound);
  const menu = new Menu(settings);
  hud.mapSlot.append(minimap.canvas);
  controls.useMinimap(minimap);
  const stats = el('div.stats');
  app.append(hud.root, opening.root, menu.root, stats);
  hud.root.hidden = true;

  let playing = false;
  let ended = false;
  /** The online game, from the invite to the last match with the same opponent. */
  let room: Room | undefined;
  let startsAt = 0;
  /** Counts matches, so that a late end screen does not cover the next one. */
  let round = 0;
  const applySettings = () => {
    sound.setVolumes(settings);
    controls.edgeScroll = settings.edgeScroll;
    document.body.classList.toggle('sidebar', settings.panels === 'sidebar');
    hud.guide = settings.guide;
    stats.hidden = !settings.showStats && !query.has('stats');
  };
  applySettings();

  /** The other player went away on purpose. */
  let left = false;
  /** The question whether to go on waiting is on the screen. */
  let asking = false;
  const speed = Math.max(1, Math.min(20, Math.floor(Number(query.get('speed')) || 1)));
  const fixedSeed = Math.floor(Math.abs(Number(query.get('seed')))) || undefined;
  /** What the end screen calls the opponent. */
  let against = '';

  const start = (opponent: Opponent) => {
    const online = opponent.kind === 'online' ? opponent.start : undefined;
    playing = true;
    ended = left = asking = false;
    round++;
    hud.opponent = online && room?.them?.name;
    const saved = opponent.kind === 'saved' ? opponent.save : undefined;
    // From now on these are also the settings for the next match, as if the player had just chosen them.
    if (saved) {
      Object.assign(settings, { level: saved.level, faction: saved.factions[0], options: saved.options });
      menu.save();
    }
    against = online ? `against ${hud.opponent}` : levels[settings.level].name;
    startsAt = online ? performance.now() + OPENING_MS : 0;
    const factions: [FactionId, FactionId] = [settings.faction, otherFaction(settings.faction)];
    const options = online?.options ?? settings.options;
    // Nobody gets here, or is ready online, before the map has been loaded.
    show(options.map);
    game.start(opponent, online?.seed ?? fixedSeed ?? Math.floor(Math.random() * 2 ** 31), online?.factions ?? factions, online?.speed ?? speed, options);
    sound.begin(game.faction, game.land.fuel);
    scene.reset();
    hud.reset();
    document.body.classList.add('playing');
    hud.root.hidden = controls.blocked = false;
    controls.pings.length = 0;
    controls.reset();
    // The second player starts in the opposite corner, turned by half a circle.
    const side = online?.player === 1 ? -1 : 1;
    const [x, y] = game.land.starts[0]!.map((v) => (side === 1 ? v : game.land.size - v)) as [number, number];
    Object.assign(scene.rig.goal, { distance: 165, yaw: 0 });
    scene.rig.lookAt(toScene((x + 3 * side) * CELL_CM), toScene(y * CELL_CM), true);
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const usual = canvas.clientWidth;
      document.body.classList.add('opening');
      scene.rig.glide(OPENING_MS / 1000, canvas.clientWidth - usual);
      game.pause(true);
    }
    sound.calm(false);
    menu.hide();
    back.arm();
  };
  /** Leaves the match behind. The screens outside of one cover the whole page. */
  const stop = () => {
    playing = ended = left = asking = false;
    round++;
    startsAt = 0;
    hud.opponent = undefined;
    hud.root.hidden = controls.blocked = true;
    controls.reset();
    scene.rig.arrive();
    document.body.classList.remove('playing', 'opening');
    game.stop();
    sound.begin(undefined);
  };
  const toStartScreen = () => {
    if (room) leaveRoom();
    stop();
    menu.showStart();
  };
  const pause = () => {
    if (menu.failed || !playing || !game.view || game.view.result) return;
    if (menu.open) return resume();
    // Nothing runs during the opening. Going back skips it, and a hidden page shows the rest of it later.
    if (scene.rig.gliding) return document.hidden ? undefined : scene.rig.arrive();
    game.pause(true);
    sound.calm(game.paused);
    controls.blocked = true;
    menu.showPause(room !== undefined, unreachable(), `${clock(game.view.tick)} minutes, ${game.view.unitCount} of ${rules.match.unitLimit} units`);
  };
  const unreachable = () => room !== undefined && (game.net?.waiting ?? 0) > SHORT_WAIT_MS;
  const resume = () => {
    asking = false;
    game.pause(false);
    sound.calm(ended);
    controls.blocked = false;
    menu.hide();
  };

  /** Going back never throws away a match: it opens the menu, or closes it again. */
  const back = new BackGuard(() => {
    if (!playing || menu.failed) return false;
    if (!ended) pause();
    else if (menu.open) toStartScreen();
    return true;
  });
  for (const touch of ['pointerup', 'click']) window.addEventListener(touch, () => playing && back.arm());

  const inviteFor = (code: string) => {
    const url = new URL(location.pathname, location.origin);
    url.searchParams.set('join', code);
    if (localExchange) url.searchParams.set('exchange', String(localExchange));
    return url.href;
  };
  const lobby = new Lobby(menu, inviteFor);
  const wantsMore = el('p.note', { role: 'status' });
  /** Tells somebody who is looking at another tab. */
  const callBack = (news: string) => {
    if (!document.hidden) return;
    document.title = `${news}. ${TITLE}`;
    sound.finish(true);
  };
  const leaveRoom = () => {
    const old = room;
    room = undefined;
    old?.leave();
    // A reload should not try the old invite again.
    if (query.has('join')) history.replaceState(history.state, '', location.pathname);
    document.title = TITLE;
  };
  const enter = (host: boolean, name: string): Room => {
    if (host) leaveRoom();
    else room?.leave();
    const r = new Room(new PeerExchange(localExchange), { host, name, faction: settings.faction, build: __RULES__, match: settings.options, ...(localExchange ? { seed: fixedSeed, speed } : {}) });
    room = r;
    let lastNews = '';
    r.onChange = () => {
      if (r !== room) return;
      // The host may have chosen another map.
      if (r.them) prepare(r.options.map).catch(() => undefined);
      if (!playing) lobby.showRoom(r);
      setText(wantsMore, r.them?.ready ? `${r.them.name} wants to play again.` : r.them ? '' : (r.note ?? r.problem ?? ''));
      const news = r.them && r.state === 'lobby' ? (r.them.ready ? `${r.them.name} is ready` : `${r.them.name} is here`) : '';
      // The one who sent the invite is often looking at another tab.
      if (news && news !== lastNews) callBack(news);
      lastNews = news;
    };
    r.onStart = (online) => {
      start({ kind: 'online', start: online });
      callBack('The match has started');
    };
    r.onPacket = (match, packet) => game.receive(match, packet);
    r.onBack = () => game.sendAgain();
    r.onSilent = () => {
      if (r !== room || !playing || ended) return;
      asking = true;
      controls.blocked = true;
      menu.showStillWaiting(r.them!.name);
      callBack(`Still waiting for ${r.them!.name}`);
    };
    r.onGone = (why) => {
      if (r !== room || ended) return;
      if (why === 'left') {
        left = true;
        return game.opponentLeft();
      }
      finish();
      menu.showEnd(game.view!, against, again, false, wantsMore);
    };
    lobby.showRoom(r, true);
    return r;
  };
  game.onOver = () => {
    room?.finish();
    if (playing) callBack('The match is over');
  };
  game.onPacket = (match, packet) => room?.sendPacket(match, packet);
  lobby.onOpen = (name) => void enter(true, name).open();
  lobby.onJoin = (name, code) => void enter(false, name).join(code);
  /** Ready for a match only once its map is here, because the match starts as soon as both are. */
  const getReady = async () => {
    const r = room;
    if (!r) return;
    const wanted = r.options;
    try {
      await prepare(wanted.map);
    } catch (error) {
      leaveRoom();
      return menu.showFailure(error instanceof Error ? error.message : String(error));
    }
    if (r === room && r.state === 'lobby' && sameOptions(r.options, wanted)) r.setReady(true);
  };
  lobby.onReady = (ready) => (ready ? void getReady() : room?.setReady(false));
  lobby.onFaction = (faction) => {
    settings.faction = faction;
    menu.save();
    room?.setFaction(faction);
  };
  lobby.onOptions = (options) => {
    settings.options = options;
    menu.save();
    room?.setOptions(options);
  };
  lobby.onLeave = () => {
    const failed = room?.state === 'closed';
    leaveRoom();
    if (failed) lobby.showEntrance();
    else menu.showStart();
  };
  /** No more orders in this match. */
  const finish = () => {
    ended = true;
    controls.blocked = true;
    hud.opponent = undefined;
  };
  /** Back to the lobby after a match, already ready for the next one. Or to the entrance when the other player is gone for good. */
  const again = () => {
    stop();
    if (!room || room.state === 'closed') return lobby.onLeave?.();
    lobby.showRoom(room, true);
    // Starts the match at once when the other player is already waiting for it.
    if (room.state === 'lobby') void getReady();
  };
  window.addEventListener('beforeunload', (e) => {
    // The host's invite works only as long as this page is open.
    if (room && room.state !== 'closed' && (room.host || (playing && !ended))) e.preventDefault();
  });
  window.addEventListener('pagehide', () => room?.leave());

  menu.onMap = prepare;
  menu.onStart = (level) => start({ kind: 'computer', level });
  menu.onContinue = (save) => start({ kind: 'saved', save });
  menu.onOnline = () => lobby.showEntrance();
  menu.onResume = resume;
  menu.onGiveUp = () => {
    // Without a connection the order would reach nobody.
    if (unreachable()) return room?.abandon();
    resume();
    game.order({ kind: 'surrender' });
  };
  menu.onAbandon = () => {
    // It may have come back while the menu was open.
    if (unreachable()) room?.abandon();
    else resume();
  };
  menu.onQuit = toStartScreen;
  menu.onSettings = applySettings;
  hud.onGuideOff = () => {
    settings.guide = false;
    menu.save();
  };
  hud.onMenu = pause;
  hud.onStop = () => controls.stop();
  hud.onArmy = () => controls.selectArmy();
  hud.onPlaceHere = () => controls.placeHere();
  hud.onAlertClick = (x, y) => scene.rig.lookAt(toScene(x), toScene(y));
  controls.onMenu = pause;
  scene.onEvent = (event, near) => {
    sound.event(event, near);
  };
  game.onSelect = () => {
    const b = game.chosenBuilding;
    sound.selected(game.squad, b?.owner === game.view?.player ? b : undefined);
  };
  game.onOrder = (order) => sound.ordered(order, game.squad);
  game.onRefused = (why) => hud.refuse(why);
  game.onFailure = (message) => {
    ended = true;
    leaveRoom();
    menu.showFailure(message);
  };
  game.onSaved = (save) => menu.useSave(save);
  game.onView = (view) => {
    scene.update(view);
    // The match goes on, so the question has answered itself.
    if (asking && !view.result) resume();
    sound.follow(view);
    hud.events(view.events);
    hud.update(view);
    for (const e of view.events) if (e.kind === 'alert' && (e.x || e.y) && e.alert !== 'unitReady' && e.alert !== 'buildingDone') minimap.ping(e.x, e.y);
    if (view.tick % 2 === 0) minimap.draw(view, scene.outline().map((p) => ({ x: toMap(p.x), y: toMap(p.z) })), game.power);
    if (view.result && !ended) {
      finish();
      sound.result(view.result.winner === view.player);
      const played = room;
      const thisRound = round;
      setTimeout(() => {
        if (round !== thisRound || room !== played) return;
        if (played) menu.showEnd(view, against, again, left, wantsMore);
        else menu.showEnd(view, against, () => menu.onStart?.(settings.level));
      }, 2600);
    }
  };
  window.addEventListener('pointerdown', () => sound.wake());
  window.addEventListener('keydown', () => sound.wake());
  // A match against the computer does not go on while nobody is looking. One against a person has to.
  document.addEventListener('visibilitychange', () => {
    sound.hide(document.hidden);
    if (!document.hidden) document.title = TITLE;
    if (playing && room) return;
    if (document.hidden && playing && !menu.open) pause();
  });
  canvas.addEventListener('webglcontextlost', () => menu.showFailure('the graphics card stopped answering'));

  let before = performance.now();
  let failed = false;
  /** What to draw besides the match itself. */
  const highlights = (): Highlights => {
    const { placing } = game;
    const spot = placing && game.view ? game.preview(placing, toMap(controls.pointer.x), toMap(controls.pointer.z)) : undefined;
    const corner = placing && spot ? cornerFor(rules, placing, spot.cx, spot.cy) : undefined;
    const at = placing && corner ? scene.placeOf({ type: placing, x: corner[0], y: corner[1] }) : undefined;
    hud.placeProblem = spot?.problem;
    hud.placeJoins = !placing || !spot || game.joins(placing, spot.cables);
    return {
      selected: game.selected, hovered: controls.hovered, power: game.power || placing !== undefined, violet: game.power, pings: controls.pings,
      lost: game.lostHubs.map(({ middle, joined }) => ({ x: toScene(middle.x), z: toScene(middle.y), joined })),
      ghost: placing && at && spot ? { type: placing, x: at.x, z: at.z, ok: !spot.problem, cables: spot.cables } : undefined,
    };
  };
  const frame = (now: number) => {
    if (failed) return;
    requestAnimationFrame(frame);
    const seconds = Math.min(0.1, (now - before) / 1000);
    before = now;
    try {
      // Behind a page of the menu nothing needs to be drawn.
      if (menu.covers) return;
      controls.step(seconds);
      // On a slow device the camera may still be on its way when an online match begins.
      if (startsAt && now > startsAt) scene.rig.arrive();
      if (!scene.rig.gliding && document.body.classList.contains('opening')) {
        document.body.classList.remove('opening');
        if (!menu.open) game.pause(false);
      }
      scene.frame(now, highlights());
      opening.show(scene.rig.print, canvas.clientWidth, canvas.clientHeight);
      hud.showOnline(game.net, startsAt - now);
      menu.followConnection(unreachable());
      hud.drawLabels((b) => {
        const p = scene.placeOf(b);
        return scene.project(p.x, p.y + 6, p.z);
      }, ({ x, y }) => scene.project(toScene(x), scene.heightAt(toScene(x), toScene(y)) + 2, toScene(y)));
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
  // The first picture takes a moment, better now than when the match begins.
  scene.frame(before, highlights());
  toStartScreen();
  const invited = readCode(query.get('join') ?? '');
  if (invited) lobby.showEntrance(invited);
  loading.remove();
  requestAnimationFrame(frame);
  // For the browser tests and for looking inside from the console.
  Object.assign(window, { sungrid: { game, scene, controls, sound, get room() { return room; } } });
}

run().catch((error: unknown) => {
  loading.textContent = error instanceof Error && /WebGL/i.test(error.message) ? 'This game needs WebGL 2. Turn on hardware acceleration in your browser and reload.' : `The game could not start: ${String(error)}`;
  console.error(error);
});
