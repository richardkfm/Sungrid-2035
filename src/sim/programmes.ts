// What a Data Centre works on: cyber attacks, or a longer look ahead at the clouds.
import { usesGrid } from './construction.ts';
import type { BuildingType, PlayerId } from './types.ts';
import type { Player, Weather, World } from './world.ts';

/** Hubs and the Headquarters are out of reach, or one attack would darken a whole base. Wells and pumps have nothing to switch off. */
export const hackable = (type: BuildingType): boolean => usesGrid(type) && type.hubReachCm === undefined && type.steadyKw === undefined;

/** Another programme starts from nothing. Otherwise everybody would switch to and fro and have both. */
export function choose(world: World, id: PlayerId, grid: boolean): void {
  const player = world.players[id];
  if (player.gridProgramme === grid) return;
  player.gridProgramme = grid;
  player.hackCharge = 0;
}

export function stepProgrammes(world: World, player: Player): void {
  const { hack, weather } = world.rules.match;
  if (player.gridProgramme) {
    if (world.weather.phase === 'clear' && forecast(world, player).phase === 'warning') world.alert(player.id, 'cloudsEarly', 0, 0, weather.earlyWarningTicks);
    return;
  }
  // The work is lost with the building, and only waits while there is no power.
  if (player.hackCharge > 0 && world.buildingsOf(player.id, (t, b) => t.brain === true && b.done).length === 0) player.hackCharge = 0;
  if (player.hackCharge >= hack.chargeTicks || !world.online(player.id)) return;
  player.hackCharge++;
  if (player.hackCharge === hack.chargeTicks) world.alert(player.id, 'hackReady', 0, 0);
}

/** Switches off one building the player knows. Costs nothing when it turns out to be gone. */
export function hack(world: World, id: PlayerId, target: number): void {
  const player = world.players[id];
  const enemy = world.players[id === 0 ? 1 : 0];
  const { chargeTicks, credits, ticks, guardedTicks } = world.rules.match.hack;
  if (!player.known.has(target) || player.gridProgramme || player.hackCharge < chargeTicks || !world.online(id)) return;
  const b = world.buildings.get(target);
  if (!b) {
    player.known.delete(target);
    return;
  }
  const node = enemy.grid.node(target);
  if (!node || !hackable(world.buildingType(b)) || !world.spend(id, credits)) return;
  player.hackCharge = 0;
  node.hacked = world.online(enemy.id) ? guardedTicks : ticks;
  const at = world.middle(b);
  world.alert(enemy.id, 'hacked', at.x, at.y, 0, b.type);
}

/** The weather as this player knows it. How long a clear sky lasts is known to nobody. */
export function forecast(world: World, player: Player): Weather {
  const { weather } = world;
  if (weather.phase !== 'clear') return weather;
  const { warningTicks, earlyWarningTicks } = world.rules.match.weather;
  const ticksLeft = weather.ticksLeft + warningTicks;
  if (player.gridProgramme && ticksLeft <= earlyWarningTicks && world.online(player.id)) return { ...weather, phase: 'warning', ticksLeft };
  return { ...weather, ticksLeft: 0 };
}
