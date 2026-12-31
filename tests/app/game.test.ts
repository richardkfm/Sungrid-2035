import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Game } from '../../src/app/game.ts';
import type { FromSimulation, ToSimulation } from '../../src/app/messages.ts';
import { finish } from '../../src/sim/construction.ts';
import type { Match } from '../../src/sim/match.ts';
import { viewFor } from '../../src/sim/view.ts';
import { freeSpot, newMatch, own, run, seconds } from '../sim/helpers.ts';

/** What the page would tell the simulation. */
let said: ToSimulation[] = [];
let worker: { onmessage(e: { data: FromSimulation }): void };
beforeEach(() => {
  said = [];
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('Worker', class {
    onmessage = () => {};
    constructor() {
      worker = this;
    }
    postMessage(message: ToSimulation): void {
      said.push(message);
    }
  });
});
afterEach(() => vi.unstubAllGlobals());

const orders = () => said.flatMap((m) => (m.kind === 'order' ? [m.order] : []));

function follow(match: Match): { game: Game; look(): void } {
  const game = new Game();
  // The page gets a copy, never the state itself.
  const look = () => worker.onmessage({ data: { kind: 'view', match: 0, view: structuredClone(viewFor(match.world, 0, match.world.events, undefined)) } });
  run(match, seconds(5));
  look();
  return { game, look };
}

/** The enemy destroys the hub, and the page hears of it. */
function loseHub(match: Match, look: () => void): { x: number; y: number } {
  const hub = own(match, 0, 'switchyard');
  const at = match.world.middle(hub);
  match.world.hurtBuilding(hub, hub.hp, 1);
  look();
  return at;
}

test('a hub the enemy destroyed is remembered with its place and what it joined', () => {
  const match = newMatch();
  const { game, look } = follow(match);
  expect(game.lostHubs).toEqual([]);
  const joined = match.world.players[0].grid.cables.flat().filter((id) => id !== own(match, 0, 'switchyard').id);
  const middle = loseHub(match, look);
  expect(game.lostHubs).toHaveLength(1);
  expect(game.lostHubs[0]).toMatchObject({ type: 'switchyard', middle });
  expect(new Set(game.lostHubs[0]!.joined)).toEqual(new Set(joined));
});

test('a hub the player sold is not', () => {
  const match = newMatch();
  const { game, look } = follow(match);
  match.order(0, { kind: 'sell', building: own(match, 0, 'switchyard').id });
  match.step();
  look();
  expect(match.world.buildingsOf(0, (_, b) => b.type === 'switchyard')).toEqual([]);
  expect(game.lostHubs).toEqual([]);
});

test('rebuilding orders the same hub on the same place, and a new one ends the news', () => {
  const match = newMatch();
  const { game, look } = follow(match);
  const { x, y } = own(match, 0, 'switchyard');
  loseHub(match, look);
  game.rebuildHub();
  expect(orders()).toHaveLength(1);
  match.order(0, orders()[0]!);
  match.step();
  look();
  expect(game.newHub).toMatchObject({ type: 'switchyard', x, y, done: false });
  expect(game.lostHubs).toHaveLength(1);
  finish(match.world, own(match, 0, 'switchyard'));
  look();
  expect(game.newHub).toBeUndefined();
  expect(game.lostHubs).toEqual([]);
});

test('a second hub that stood before does not hide the loss, which stays news while something is dark', () => {
  const match = newMatch();
  const world = match.world;
  world.players[0].milliCredits = 100_000_000;
  match.order(0, { kind: 'build', type: 'switchyard', ...freeSpot(match, 'switchyard') });
  match.step();
  for (const b of world.buildingsOf(0, (_, o) => !o.done)) finish(world, b);
  const { game, look } = follow(match);
  loseHub(match, look);
  expect(game.lostHubs).toHaveLength(1);
  run(match, seconds(60));
  look();
  // The other hub does not reach the Salvage Yard.
  expect(game.lostHubs).toHaveLength(1);
  match.order(0, { kind: 'sell', building: own(match, 0, 'salvageYard').id });
  match.step();
  look();
  expect(game.lostHubs).toEqual([]);
});
