// What nobody controls: sight, sun, clouds and night, burning wells, and the flow of power and fuel.
import { ceilDiv, clamp, floorDiv, nextRandom, permille } from './int.ts';
import { pipelineOf } from './construction.ts';
import { CELL_CM, type MatchRules } from './types.ts';
import type { Player, World } from './world.ts';

/** Cell offsets inside a circle, by radius in cells. */
const circles = new Map<number, [number, number][]>();
function circle(radius: number): [number, number][] {
  let cells = circles.get(radius);
  if (!cells) {
    cells = [];
    for (let y = -radius; y <= radius; y++) for (let x = -radius; x <= radius; x++) if (x * x + y * y <= radius * radius + radius) cells.push([x, y]);
    circles.set(radius, cells);
  }
  return cells;
}

export function updateSight(world: World, player: Player): void {
  const { size } = world.map;
  player.visible.fill(0);
  player.glimpsed.fill(0);
  const mark = (cells: Uint8Array, xCm: number, yCm: number, sightCm: number) => {
    const cx = floorDiv(xCm, CELL_CM);
    const cy = floorDiv(yCm, CELL_CM);
    for (const [dx, dy] of circle(floorDiv(sightCm, CELL_CM))) {
      const x = cx + dx;
      const y = cy + dy;
      if (x >= 0 && y >= 0 && x < size && y < size) cells[y * size + x] = 1;
    }
  };
  const dark = 1000 - daylightPermille(world.rules.match, world.tick);
  const share = 1000 - permille(1000 - world.rules.match.night.sightPermille, dark);
  /** Whoever looks with bare eyes sees less at night, and lights as far as ever. */
  const look = (xCm: number, yCm: number, sightCm: number) => {
    mark(player.visible, xCm, yCm, permille(sightCm, share));
    if (dark > 0) mark(player.glimpsed, xCm, yCm, sightCm);
  };
  for (const u of world.units.values()) if (u.owner === player.id) look(u.x, u.y, world.unitType(u).sightCm);
  const enemy = world.players[player.id === 0 ? 1 : 0];
  for (const b of world.buildings.values()) {
    const at = world.middle(b);
    const type = world.buildingType(b);
    if (b.owner === player.id) {
      if (!b.done) mark(player.visible, at.x, at.y, 1200);
      else if (type.sensorCm && player.grid.powered(b.id)) mark(player.visible, at.x, at.y, type.sensorCm);
      else look(at.x, at.y, type.sightCm);
    } else if (enemy.exposed && type.lockdown) mark(player.visible, at.x, at.y, 1200);
  }
  for (let c = 0; c < player.visible.length; c++) if (player.visible[c]) player.explored[c] = 1;
  for (const b of world.buildings.values()) {
    if (b.owner !== player.id && !player.known.has(b.id) && world.seesBuilding(player.id, b)) player.known.set(b.id, { id: b.id, type: b.type, x: b.x, y: b.y });
  }
  for (const k of player.known.values()) {
    if (world.buildings.has(k.id)) continue;
    const at = world.middle(k);
    if (world.sees(player.id, at.x, at.y)) player.known.delete(k.id);
  }
}

export function lockdownCharge(world: World, player: Player): number {
  let sum = 0;
  for (const n of player.grid.nodes) if (world.rules.buildings[n.type]?.lockdown && !n.dark) sum += n.chargeKwTicks;
  return sum;
}

export function stepWeather(world: World): void {
  const rules = world.rules.match.weather;
  const w = world.weather;
  const between = ([low, high]: [number, number]) => low + nextRandom(world, high - low + 1);
  if (--w.ticksLeft <= 0) {
    if (w.phase === 'clear') {
      w.phase = 'warning';
      w.ticksLeft = rules.warningTicks;
      for (const p of world.players) world.alert(p.id, 'cloudsComing', 0, 0);
    } else if (w.phase === 'warning') {
      w.phase = 'cloud';
      w.ticksLeft = between(rules.cloudTicks);
    } else {
      w.phase = 'clear';
      w.ticksLeft = between(rules.clearTicks);
      for (const p of world.players) world.alert(p.id, 'cloudsGone', 0, 0);
    }
  }
  const goal = w.phase === 'cloud' ? rules.cloudSunPermille : rules.clearSunPermille;
  const stride = ceilDiv(rules.clearSunPermille - rules.cloudSunPermille, rules.fadeTicks);
  w.sunPermille = clamp(goal, w.sunPermille - stride, w.sunPermille + stride);
  for (const seep of world.oil) if (seep.burning > 0) seep.burning--;
}

/** How light it is: 1000 by day, 0 at night, and in between at dusk and dawn. It follows from the clock alone, so both players have the same night. */
export function daylightPermille({ night }: MatchRules, tick: number): number {
  if (!night.falls) return 1000;
  const { dayTicks, twilightTicks, nightTicks } = night;
  const dusk = (tick % (dayTicks + 2 * twilightTicks + nightTicks)) - dayTicks;
  if (dusk <= 0) return 1000;
  if (dusk < twilightTicks) return 1000 - floorDiv(dusk * 1000, twilightTicks);
  return Math.max(0, floorDiv((dusk - twilightTicks - nightTicks) * 1000, twilightTicks));
}

/** The next change that matters to the players: when it gets dark, or when the day is back. */
export function nextTwilight({ night }: MatchRules, tick: number): { kind: 'dusk' | 'day'; ticksLeft: number } | undefined {
  if (!night.falls) return undefined;
  const whole = night.dayTicks + 2 * night.twilightTicks + night.nightTicks;
  const now = tick % whole;
  return now < night.dayTicks ? { kind: 'dusk', ticksLeft: night.dayTicks - now } : { kind: 'day', ticksLeft: whole - now };
}

export function stepNight(world: World): void {
  const { night } = world.rules.match;
  const next = nextTwilight(world.rules.match, world.tick);
  const news = next?.kind === 'dusk' && next.ticksLeft === night.warningTicks ? 'nightComing' : next?.kind === 'day' && next.ticksLeft === night.twilightTicks ? 'dayComing' : undefined;
  if (news) for (const p of world.players) world.alert(p.id, news, 0, 0);
}

/** What Solar Fields get: the sun behind the clouds, and nothing at night. */
export const sunlightPermille = (world: World): number => permille(world.weather.sunPermille, daylightPermille(world.rules.match, world.tick));

/** Wind follows the clouds: it picks up as the sun goes and drops when the sky clears. */
export function windPermille({ weather: w }: MatchRules, sunPermille: number): number {
  return w.cloudWindPermille + floorDiv((w.clearWindPermille - w.cloudWindPermille) * (sunPermille - w.cloudSunPermille), w.clearSunPermille - w.cloudSunPermille);
}

/** Wrecks nobody collects crumble away. */
export function rustWrecks(world: World): void {
  if (world.tick % world.rules.match.ticksPerSecond !== 0) return;
  for (const s of world.scrap.values()) {
    if (!s.wreck) continue;
    s.amount -= world.rules.match.wreckRustPerSecond;
    if (s.amount <= 0) world.scrap.delete(s.id);
  }
}

/** Shares the oil among running Gas Plants, charges for it, and lets the grid settle. */
export function stepPower(world: World, player: Player): void {
  const rules = world.rules.match;
  let flow = 0;
  for (const b of world.buildingsOf(player.id, (t, o) => t.offGrid === 'well' && o.done)) {
    if (pipelineOf(world, b.id)?.done) flow += rules.pipelineFuelPermille;
    else if (world.units.has(b.tanker)) flow += rules.tankerFuelPermille;
  }
  const plants = world.buildingsOf(player.id, (t, b) => t.fuelKw !== undefined && b.done && b.running);
  const fuelPermille = new Map<number, number>();
  const starved = plants[0];
  if (starved && (flow === 0 || player.milliCredits === 0)) {
    const at = world.middle(starved);
    world.alert(player.id, 'noFuel', at.x, at.y, 600);
  }
  if (plants.length > 0 && player.milliCredits > 0) {
    const share = Math.min(1000, floorDiv(flow, plants.length));
    for (const b of plants) fuelPermille.set(b.id, share);
    const milliPerTick = floorDiv(rules.fuelCreditsPerMinute * share, 60 * rules.ticksPerSecond);
    player.milliCredits = Math.max(0, player.milliCredits - milliPerTick * plants.length);
  }
  const wasDark = player.grid.nodes.filter((n) => n.dark).length;
  const short = () => player.grid.nodes.find((n) => n.shed && !player.grid.standsAlone(n));
  const wasShed = short() !== undefined;
  player.grid.step({ sunPermille: sunlightPermille(world), windPermille: windPermille(rules, world.weather.sunPermille), fuelPermille });
  const dark = player.grid.nodes.filter((n) => n.dark);
  if (dark.length > wasDark) alertAt('blackout', dark[0]!.id);
  const shed = short();
  if (shed && !wasShed) alertAt('shortage', shed.id);

  function alertAt(kind: 'blackout' | 'shortage', id: number): void {
    const b = world.buildings.get(id);
    if (!b) return;
    const at = world.middle(b);
    world.alert(player.id, kind, at.x, at.y, 200);
  }
}

/** Power all grids of a player sell right now. */
export const soldKw = (player: Player): number => player.grid.islands.reduce((sum, i) => sum + i.soldKw, 0);

/** What a MW brings in one minute, in thousandths of a Credit. Dear under clouds and no dearer at night, and cheaper the more both players sell. */
export function priceMilli({ market, weather: w }: MatchRules, sunPermille: number, offeredKw: number): number {
  const scarce = floorDiv((market.cloudCredits - market.clearCredits) * 1000 * (w.clearSunPermille - Math.max(w.cloudSunPermille, sunPermille)), w.clearSunPermille - w.cloudSunPermille);
  return floorDiv((market.clearCredits * 1000 + scarce) * Math.max(0, market.glutKw - offeredKw), market.glutKw);
}

/** Pays both players for what they sell, at one price. */
export function stepMarket(world: World): void {
  const rules = world.rules.match;
  const offers = world.players.map(soldKw);
  const price = priceMilli(rules, sunlightPermille(world), offers[0]! + offers[1]!);
  for (const p of world.players) {
    const milli = floorDiv(offers[p.id]! * price, 1000 * 60 * rules.ticksPerSecond);
    p.milliCredits += milli;
    p.stats.milliSold += milli;
  }
}

/** Computing time that a Data Centre rents out while it has power. */
export function stepRent(world: World, player: Player): void {
  for (const b of world.buildingsOf(player.id, (t, o) => t.earnsPerMinute !== undefined && o.done && player.grid.powered(o.id))) {
    const milli = floorDiv(world.buildingType(b).earnsPerMinute! * 1000, 60 * world.rules.match.ticksPerSecond);
    player.milliCredits += milli;
    player.stats.milliRented += milli;
  }
}

/** Counts down a Grid Lockdown. True when it is complete. */
export function stepLockdown(world: World, player: Player): boolean {
  const { storedKwTicks, holdPermille, ticks, wins } = world.rules.match.lockdown;
  if (!wins) return false;
  const charge = lockdownCharge(world, player);
  const enemy = player.id === 0 ? 1 : 0;
  const running = player.lockdownTicks > 0;
  // Everyone sees the Battery Halls of a player who is halfway there.
  const exposed = charge * 2 >= storedKwTicks;
  if (exposed && !player.exposed) world.alert(enemy, 'enemyCharging', 0, 0, 600);
  player.exposed = exposed;
  if (charge >= (running ? floorDiv(storedKwTicks * holdPermille, 1000) : storedKwTicks)) {
    if (!running) {
      world.alert(player.id, 'lockdownStart', 0, 0);
      world.alert(enemy, 'enemyLockdown', 0, 0);
    }
    player.lockdownTicks++;
  } else if (running) {
    player.lockdownTicks = 0;
    world.alert(player.id, 'lockdownStop', 0, 0);
    world.alert(enemy, 'enemyLockdownStop', 0, 0);
  }
  return player.lockdownTicks >= ticks;
}
