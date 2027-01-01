// The computer opponent. It sees what a player sees and answers with the same orders a player gives.
import { ceilDiv, distance, floorDiv, mixHash, nextRandom, permille } from '../sim/int.ts';
import { builds, usesGrid } from '../sim/construction.ts';
import { worksAlone } from '../sim/grid.ts';
import { hackable } from '../sim/programmes.ts';
import { CELL_CM, type FactionId, type Order, type PlayerId, type UnitType } from '../sim/types.ts';
import type { Unit, World } from '../sim/world.ts';
import { fill } from '../sim/save.ts';
import { Eyes, type KnownBuilding, type Point } from './eyes.ts';

export interface ComputerLevel {
  name: string;
  about: string;
  thinkEveryTicks: number;
  haulers: number;
  trainAhead: number;
  firstAttackTicks: number;
  attackEveryTicks: number;
  /** Worth of an army that is ready to attack, and how much more it wants each time. */
  attackCredits: number;
  attackGrowth: number;
  /** Credits it leaves lying around. A weaker opponent spends less well. */
  spareCredits: number;
  /** Army worth it wants for every minute played before it puts more into buildings. */
  armyCreditsPerMinute: number;
  /** It leaves the enemy alone until then. */
  scoutFromTicks: number;
  picksTargets: boolean;
  usesDrones: boolean;
  buildAtOnce: number;
  /** When it turns to batteries for a Grid Lockdown: one that wants to win by surplus, and one that has not won by force until then. */
  surplusFromTicks: number;
  surplusLateTicks: number;
  /** Army worth it is content with while it wants to win by energy. */
  surplusArmyCredits: number;
  /** Worth of the party it sends against a Grid Link while its army gathers. 0 for a level that never raids. */
  raidCredits: number;
  /** When it wants a Data Centre. 0 for a level that does without. */
  advancedFromTicks: number;
}

/** How many of each building it wants, in this order. */
type Plan = [type: string, count: number][];

const OPENING: Plan = [['barracks', 1], ['gunTurret', 1], ['solarField', 2], ['vehicleWorks', 1]];
const CLEAN: Plan = [
  ['switchyard', 2], ['batteryHall', 1], ['solarField', 3], ['gridLink', 1], ['dataCentre', 1], ['swarmHangar', 1], ['vehicleWorks', 2], ['laser', 1], ['sensorMast', 1], ['salvageYard', 2], ['dronePad', 1], ['batteryHall', 2],
  ['solarField', 4], ['gunTurret', 2], ['hydrogenPlant', 1], ['laser', 2], ['solarField', 5], ['laser', 4], ['vehicleWorks', 3], ['solarField', 7], ['batteryHall', 7], ['solarField', 9],
];
const FOSSIL: Plan = [
  ['switchyard', 2], ['fuelOutpost', 1], ['gasPlant', 1], ['pipeline', 1], ['gridLink', 1], ['dataCentre', 1], ['swarmHangar', 1], ['vehicleWorks', 2], ['gunTurret', 2], ['laser', 1], ['sensorMast', 1], ['salvageYard', 2], ['dronePad', 1],
  ['gasPlant', 2], ['gunTurret', 3], ['laser', 2], ['batteryHall', 1], ['solarField', 3], ['fuelOutpost', 2], ['pipeline', 2], ['laser', 3], ['vehicleWorks', 3], ['batteryHall', 7], ['solarField', 6],
];

// Turbines carry it through clouds, so batteries and further Solar Fields can wait.
const ASSEMBLY_CLEAN: Plan = [
  ['gridNode', 3], ['windTurbine', 1], ['gridLink', 1], ['dataCentre', 1], ['vehicleWorks', 2], ['windTurbine', 3], ['laser', 1], ['sensorMast', 1], ['salvageYard', 2], ['gridNode', 4], ['batteryHall', 1],
  ['windTurbine', 5], ['gunTurret', 2], ['gridNode', 6], ['laser', 2], ['solarField', 3], ['vehicleWorks', 3], ['laser', 4], ['gridNode', 8], ['solarField', 6], ['batteryHall', 7], ['solarField', 9],
];
const ASSEMBLY_FOSSIL: Plan = [
  ['gridNode', 3], ['fuelOutpost', 1], ['gasPlant', 1], ['pipeline', 1], ['gridLink', 1], ['dataCentre', 1], ['vehicleWorks', 2], ['gridNode', 4], ['gunTurret', 2], ['laser', 1], ['sensorMast', 1], ['salvageYard', 2],
  ['gasPlant', 2], ['gridNode', 6], ['gunTurret', 3], ['laser', 2], ['windTurbine', 3], ['solarField', 3], ['fuelOutpost', 2], ['pipeline', 2], ['gridNode', 8], ['laser', 3], ['vehicleWorks', 3], ['batteryHall', 7], ['solarField', 6],
];

/** How each faction holds its base together, what it builds after the opening, and what breaks armour and buildings for it.
 *  `perCarrier`: how many of those one Wheeled Carrier covers. Raiders cannot deal with infantry, so each gets its own.
 *  `advanced`: what it adds with a Data Centre, two and one more for every `perAdvanced` breakers. */
const WAYS: Record<FactionId, { hub: string; mostHubs: number; breaker: string; perCarrier: number; advanced: string; perAdvanced: number; clean: Plan; fossil: Plan }> = {
  consortium: { hub: 'switchyard', mostHubs: 5, breaker: 'tank', perCarrier: 2, advanced: 'railTank', perAdvanced: 3, clean: CLEAN, fossil: FOSSIL },
  assembly: { hub: 'gridNode', mostHubs: 12, breaker: 'raider', perCarrier: 1, advanced: 'swarmTruck', perAdvanced: 4, clean: ASSEMBLY_CLEAN, fossil: ASSEMBLY_FOSSIL },
};
/** Beyond this it stores power for cloudy spells instead of adding turbines. */
const MOST_TURBINES = 8;

/** Enough for the clouds. More only serve a Grid Lockdown. */
const HALLS_FOR_CLOUDS = 2;

/** How much a loss would hurt: the reason this game is about choosing the right building. */
const TARGET_WORTH: Record<string, number> = {
  switchyard: 100, gasPlant: 80, batteryHall: 60, pipeline: 70, fuelOutpost: 75, hydrogenPlant: 55, solarField: 45, vehicleWorks: 70, headquarters: 40,
  dataCentre: 90, swarmHangar: 60, gridNode: 50, windTurbine: 30, gridLink: 65, barracks: 45, dronePad: 50, salvageYard: 60, sensorMast: 35, laser: 15, gunTurret: 5,
};

/** Credits in a wreck that are worth sending a hauler for. */
const WORTH_A_TRIP = 150;

/** One in so many wants to win by a surplus of energy instead of by force. */
const SURPLUS_ONE_IN = 3;
/** Solar Fields for a Grid Lockdown, and the surplus in clear weather that charges one more Battery Hall. */
const MOST_SOLAR = 12;
const SURPLUS_PER_HALL_KW = 14_000;

/** Share of what its base needs that has to keep running at night, and what nights leave of sun and wind over a whole day, in permille. */
const RUNS_AT_NIGHT = 700;
const LEFT_BY_NIGHTS = 800;

/** Surplus in clear weather that makes a Grid Link worth its price. */
const SURPLUS_FOR_MARKET_KW = 25_000;
/** It sells first once its stores are this full, in permille, and fills them again below the second value. The clouds always come back. */
const STORED_ENOUGH = 700;
const STORED_TOO_LITTLE = 300;

/** Battery Halls that come before the Data Centre when it goes for a Grid Lockdown. */
const HALLS_BEFORE_DATA = 3;
/** With an army worth this much it waits for an advanced unit it can nearly pay, instead of spending on another ordinary one. */
const SAFE_ARMY_CREDITS = 3500;
const NEARLY_CREDITS = 700;
/** Jammers it wants, and how long after it last saw drones. */
const JAMMERS = 2;
const DRONES_REMEMBERED_TICKS = 1800;

/** What it switches off when its army arrives, or when it is attacked itself, and how close the army has to be. */
const HACK_WORTH: Record<string, number> = { laser: 100, dataCentre: 60, vehicleWorks: 30 };
const HACK_NEAR_CM = 6500;

/** With an army worth this much it saves for the next Swarm. */
const ENOUGH_FOR_SWARMS_CREDITS = 2000;
/** Swarms it keeps, and how far they stay from Jammers and from buildings that shoot at drones. */
const SWARMS = 3;
const SWARM_AVOIDS_CM = 4800;

/** Attacks never need to be larger than this. */
const MOST_ATTACK_CREDITS = 15000;

/** Every so many trips, the scout looks whether the enemy sells power. */
const MARKET_TRIP_EVERY = 3;

export class Computer {
  readonly player: PlayerId;
  /** Seeded like the match, so its choices can be replayed. */
  rng: number;
  private readonly level: ComputerLevel;
  private readonly faction: FactionId;
  private readonly way: (typeof WAYS)[FactionId];
  private plan: Plan;
  /** Wants to win by energy: it defends itself and leaves the enemy alone. */
  readonly peaceful: boolean;
  private readonly wave = new Set<number>();
  /** A few vehicles on their way to the enemy's Grid Link, and when the next party may leave. */
  private readonly party = new Set<number>();
  private partyGoal = 0;
  private nextRaid = 0;
  private waveGoal: KnownBuilding | undefined;
  private waveStrength = 0;
  private waves = 0;
  /** Strength of the last attack that was beaten off. */
  private beaten = 0;
  private nextAttack: number;
  /** Hundredths of enemy vehicles and squads seen at once, fading by one with every thought. */
  private metArmour = 0;
  private metFoot = 0;
  /** Tick when it last saw enemy drones. */
  private metDrones = -DRONES_REMEMBERED_TICKS;
  private scoutStep = 0;
  private nextScout = 0;
  /** Drones still to be trained for this flight, and when the next one may start. */
  private flight = 0;
  private nextFlight = 0;

  constructor(player: PlayerId, level: ComputerLevel, seed: number, faction: FactionId = 'consortium') {
    this.player = player;
    this.level = level;
    this.rng = seed | 0;
    this.faction = faction;
    this.way = WAYS[faction];
    this.plan = [...OPENING, ...(nextRandom(this, 2) === 0 ? this.way.clean : this.way.fossil)];
    this.nextAttack = level.firstAttackTicks;
    this.peaceful = nextRandom(this, SURPLUS_ONE_IN) === 0;
  }

  /** Which way it chose to power its base. */
  get usesFossil(): boolean {
    return this.plan.some(([type]) => type === 'gasPlant');
  }

  /** Fingerprint of everything it remembers, for replays and later for network play. */
  hash(): number {
    return mixHash(this.rng, [[...this.wave], [...this.party], this.partyGoal, this.nextRaid, this.waveGoal ?? 0, this.waveStrength, this.waves, this.beaten, this.nextAttack, this.scoutStep, this.nextScout, this.flight, this.nextFlight, this.metArmour, this.metFoot, this.metDrones]);
  }

  /** What it has to know to go on in a saved match. Its level and faction are not in it. Copy it before the next thought. */
  get memory() {
    const { rng, peaceful, usesFossil, wave, party, partyGoal, nextRaid, waveGoal, waveStrength, waves, beaten, nextAttack, metArmour, metFoot, metDrones, scoutStep, nextScout, flight, nextFlight } = this;
    return { rng, peaceful, usesFossil, wave, party, partyGoal, nextRaid, waveGoal, waveStrength, waves, beaten, nextAttack, metArmour, metFoot, metDrones, scoutStep, nextScout, flight, nextFlight };
  }

  /** The same computer again. Takes over the parts of `memory`. */
  static from(memory: Computer['memory'], player: PlayerId, level: ComputerLevel, faction: FactionId): Computer {
    const computer = fill(new Computer(player, level, 0, faction), memory);
    computer.plan = [...OPENING, ...(memory.usesFossil ? computer.way.fossil : computer.way.clean)];
    return computer;
  }

  think(world: World): Order[] {
    if ((world.tick + this.player * 5) % this.level.thinkEveryTicks !== 0) return [];
    const eyes = new Eyes(world, this.player);
    return [...this.construct(eyes), ...this.recruit(eyes), ...this.maintain(eyes), ...this.trade(eyes), ...this.salvage(eyes), ...this.scout(eyes), ...this.command(eyes), ...this.hack(eyes), ...this.fly(eyes), ...this.swarm(eyes)];
  }

  // ---- base

  private construct(eyes: Eyes): Order[] {
    if (eyes.buildings((_, b) => !b.done).length >= this.level.buildAtOnce) return [];
    const type = this.nextBuilding(eyes);
    if (!type || eyes.credits < eyes.rules.buildings[type]!.credits + this.level.spareCredits) return [];
    if (type === 'pipeline') {
      const outpost = eyes.buildings((t, b) => t.offGrid === 'well' && b.done && !eyes.hasPipeline(b.id))[0];
      return outpost ? [{ kind: 'pipeline', outpost: outpost.id }] : [];
    }
    const spot = type === 'fuelOutpost' ? this.oilSpot(eyes) : type === 'gridLink' ? this.wantedConnection(eyes) : this.place(eyes, type);
    if (spot) return [{ kind: 'build', type, ...spot }];
    // No room left where cables reach. Another hub opens up new ground.
    const { hub, mostHubs } = this.way;
    const more = type !== 'fuelOutpost' && type !== 'gridLink' && eyes.count(hub) < mostHubs ? this.place(eyes, hub) : undefined;
    return more ? [{ kind: 'build', type: hub, ...more }] : [];
  }

  /** Whether it is building up for a Grid Lockdown. */
  private charging(eyes: Eyes): boolean {
    return eyes.rules.match.lockdown.wins && eyes.tick >= this.surplusFrom;
  }

  private get surplusFrom(): number {
    return this.peaceful ? this.level.surplusFromTicks : this.level.surplusLateTicks;
  }

  /** Whether it is time for a Data Centre and there is none. */
  private wantsData(eyes: Eyes): boolean {
    const { advancedFromTicks } = this.level;
    return advancedFromTicks > 0 && eyes.tick >= advancedFromTicks && eyes.count('dataCentre') === 0;
  }

  /** Whether most of its base would stand still in the coming night. */
  private fearsNight(eyes: Eyes): boolean {
    const { wantedKw, storesKw, nightKw } = eyes.power();
    return eyes.rules.match.night.falls && permille(wantedKw, RUNS_AT_NIGHT) > nightKw + storesKw;
  }

  /** Battery Halls for a Grid Lockdown, and enough sun to fill them. One hall more than needed, because clouds take a little out of each, and more for what a night takes. */
  private forSurplus(eyes: Eyes): string | undefined {
    const { lockdown, night } = eyes.rules.match;
    const halls = eyes.count('batteryHall');
    if (halls >= HALLS_BEFORE_DATA && this.wantsData(eyes) && eyes.unlocked('dataCentre')) return 'dataCentre';
    const { clearKw, wantedKw, fuelKw, nightKw } = eyes.power();
    const drain = night.falls ? Math.max(0, wantedKw - nightKw) * (night.nightTicks + night.twilightTicks) : 0;
    const most = ceilDiv(lockdown.storedKwTicks + drain, eyes.rules.buildings.batteryHall!.store!.capacityKwTicks) + 1;
    const madeKw = night.falls ? permille(clearKw, LEFT_BY_NIGHTS) : clearKw;
    if (madeKw + fuelKw - wantedKw < Math.min(most, halls + 1) * SURPLUS_PER_HALL_KW && eyes.count('solarField') < MOST_SOLAR) return 'solarField';
    return halls < most ? 'batteryHall' : undefined;
  }

  /** `inSight`: leaves out a Grid Link while nobody sees its connection point. */
  private nextBuilding(eyes: Eyes, inSight = true): string | undefined {
    const { supplyKw, wantedKw, clearKw, fuelKw, storesKw } = eyes.power();
    if (eyes.count(this.way.hub) === 0) return this.way.hub;
    if (eyes.count('salvageYard') === 0) return 'salvageYard';
    // Short of power, or about to be when the clouds come.
    if (wantedKw > supplyKw && eyes.count('solarField') < 9) {
      const cloudy = clearKw >= wantedKw;
      if (!cloudy) return 'solarField';
      if (eyes.unlocked('windTurbine') && eyes.count('windTurbine') < MOST_TURBINES) return 'windTurbine';
      if (storesKw < 52000 && eyes.tick > 2400) return 'batteryHall';
    }
    const opened = OPENING.every(([type, count]) => eyes.count(type) >= count);
    if (opened && !eyes.enemyLockdown && this.fearsNight(eyes)) {
      // Turbines turn at night, too, and need nobody to charge them.
      return eyes.unlocked('windTurbine') && eyes.count('windTurbine') < MOST_TURBINES ? 'windTurbine' : 'batteryHall';
    }
    const surplus = opened && this.charging(eyes) ? this.forSurplus(eyes) : undefined;
    if (surplus) return surplus;
    // Now only an army helps.
    if (opened && eyes.enemyLockdown) return undefined;
    for (const [type, count] of this.plan) {
      if (eyes.count(type) >= count) continue;
      if (type === 'fuelOutpost' && !eyes.oil().some((o) => !o.taken && o.burning === 0)) continue;
      if (type === 'pipeline' && !eyes.buildings((t, b) => t.offGrid === 'well' && b.done && !eyes.hasPipeline(b.id)).length) continue;
      if (type === 'gasPlant' && eyes.count('fuelOutpost') === 0) continue;
      if (type === 'gridLink' && !((inSight ? this.wantedConnection(eyes)?.seen : this.wantedConnection(eyes)) && clearKw + fuelKw - wantedKw >= SURPLUS_FOR_MARKET_KW)) continue;
      if (type === 'dataCentre' && !this.wantsData(eyes)) continue;
      if (type === 'batteryHall' && !eyes.rules.match.lockdown.wins && eyes.count(type) >= HALLS_FOR_CLOUDS) continue;
      if (eyes.unlocked(type)) return type;
    }
    return undefined;
  }

  /** Looks for free ground in growing squares around the base, or on the side facing the enemy for defences. */
  private place(eyes: Eyes, type: string): Point | undefined {
    const kind = eyes.rules.buildings[type]!;
    const home = eyes.home;
    const enemy = eyes.enemyStart;
    let from = home;
    let outside = false;
    if (kind.sensorCm) from = towards(home, enemy, 4200);
    else if (kind.weapon) {
      // Guard what stands outside first, then the front of the base.
      const guards = eyes.buildings((t) => t.weapon !== undefined);
      const alone = eyes.buildings((t) => t.offGrid === 'well' || t.exportKw !== undefined).find((o) => !guards.some((g) => near(eyes.middle(g), eyes.middle(o), 5000)));
      if (alone && worksAlone(kind)) {
        from = eyes.middle(alone);
        outside = true;
      } else from = towards(home, enemy, 4200 + nextRandom(this, 1200));
    } else if (kind.dropOff && eyes.count(type) > 0) {
      // A second yard belongs beside the next scrap, as far out as the base reaches.
      from = eyes.scrapSites().sort((a, b) => gap(a, home) - gap(b, home))[1] ?? home;
    } else if (kind.hubReachCm) from = (type === 'gridNode' && eyes.leastJoined()) || towards(home, enemy, 2000);
    const cx = floorDiv(from.x, CELL_CM) + nextRandom(this, 5) - 2;
    const cy = floorDiv(from.y, CELL_CM) + nextRandom(this, 5) - 2;
    for (let r = 0; r < 22; r++) {
      for (let y = cy - r; y <= cy + r; y++) {
        const edge = y === cy - r || y === cy + r;
        for (let x = cx - r; x <= cx + r; x += edge || r === 0 ? 1 : 2 * r) {
          if (!eyes.fits(type, x, y)) continue;
          if (outside || !usesGrid(kind) || eyes.cables(type, x, y) > 0) return { x, y };
        }
      }
    }
    return undefined;
  }

  private oilSpot(eyes: Eyes): Point | undefined {
    const spot = this.wantedOil(eyes);
    return spot?.seen ? { x: spot.x, y: spot.y } : undefined;
  }

  private wantedOil(eyes: Eyes) {
    const { home } = eyes;
    return eyes.oil().filter((o) => !o.taken && o.burning === 0).sort((a, b) => gap(a.at, home) - gap(b.at, home))[0];
  }

  private wantedConnection(eyes: Eyes) {
    const { home } = eyes;
    return eyes.connections().filter((c) => !c.taken).sort((a, b) => gap(a.at, home) - gap(b.at, home))[0];
  }

  /** Sells when it goes for the enemy by force, and banks for a Grid Lockdown or for the clouds. */
  private trade(eyes: Eyes): Order[] {
    const first = !this.charging(eyes) && eyes.buildings((t, b) => t.exportKw !== undefined && b.done).length > 0 && eyes.storedPermille() >= (eyes.sellsFirst ? STORED_TOO_LITTLE : STORED_ENOUGH);
    return first === eyes.sellsFirst ? [] : [{ kind: 'market', sellFirst: first }];
  }

  private maintain(eyes: Eyes): Order[] {
    const orders: Order[] = [];
    for (const b of eyes.buildings((t, o) => o.done && !o.repairing && o.hp * 4 < t.hp * 3)) {
      if (eyes.credits > 150) orders.push({ kind: 'repair', building: b.id, on: true });
    }
    return orders;
  }

  /** Sends haulers to wrecks where nobody shoots. At most half of them, because the piles pay for sure. */
  private salvage(eyes: Eyes): Order[] {
    if (!this.level.picksTargets) return [];
    const wrecks = eyes.wrecks();
    if (wrecks.length === 0) return [];
    const haulers = eyes.units((t) => t.cargo !== undefined);
    const wanted = new Set(wrecks.map((s) => s.id));
    let spare = floorDiv(haulers.length, 2) - haulers.filter((u) => wanted.has(u.target)).length;
    const threats: Point[] = [...eyes.visibleEnemies().filter((e) => e.type.weapon).map((e) => e.unit), ...eyes.knownBuildings().filter((k) => k.kind.weapon)];
    const free = haulers.filter((u) => u.task === 'harvest' && u.cargo === 0 && !wanted.has(u.target));
    const orders: Order[] = [];
    for (const s of wrecks.filter((w) => w.amount >= WORTH_A_TRIP && !threats.some((t) => near(t, w, 6000))).sort((a, b) => b.amount - a.amount)) {
      const hauler = spare > 0 && !haulers.some((u) => u.target === s.id) ? best(free, (u) => -gap(u, s)) : undefined;
      if (!hauler) continue;
      free.splice(free.indexOf(hauler), 1);
      spare--;
      orders.push({ kind: 'harvest', units: [hauler.id], scrap: s.id });
    }
    return orders;
  }

  // ---- units

  private recruit(eyes: Eyes): Order[] {
    const orders: Order[] = [];
    let { credits } = eyes;
    // The opening buildings come first, everything else shares with the army.
    const opening = OPENING.some(([type, count]) => eyes.count(type) < count);
    const train = (from: string, unit: string): boolean => {
      const cost = eyes.rules.units[unit]!.credits;
      const at = eyes.buildings((_, b) => b.type === from && b.done && b.queue.length < this.level.trainAhead).sort((a, b) => a.queue.length - b.queue.length)[0];
      if (!at || credits < cost + this.level.spareCredits || eyes.unitCount + orders.length >= eyes.rules.match.unitLimit) return false;
      credits -= cost;
      orders.push({ kind: 'train', building: at.id, unit });
      return true;
    };
    const count = (type: string) => eyes.units((_, u) => u.type === type).length + eyes.buildings().reduce((n, b) => n + b.queue.filter((q) => q === type).length, 0);

    if (count('hauler') < this.level.haulers) {
      if (!train('salvageYard', 'hauler') && count('hauler') < 2) return orders;
    }
    if (opening && eyes.tick < 2400 && credits < 1700) return orders;
    if (count('engineer') < 1 && eyes.tick > 2000) train('barracks', 'engineer');
    // Scouts die often. A new one every two minutes is enough.
    if (count('buggy') < 1 && eyes.tick >= this.nextScout && train('vehicleWorks', 'buggy')) this.nextScout = eyes.tick + 1200;

    const enemies = eyes.visibleEnemies();
    // What it has met lately counts too, and fades slowly.
    const lately = (before: number, now: number) => Math.max(now * 100, before - 1);
    this.metArmour = lately(this.metArmour, enemies.filter((e) => e.type.armour === 'heavy' || e.type.armour === 'light').length);
    this.metFoot = lately(this.metFoot, enemies.filter((e) => e.type.armour === 'infantry').length);
    const armour = floorDiv(this.metArmour, 100);
    const foot = floorDiv(this.metFoot, 100);
    const rifles = count('rifle');
    const missiles = count('missile');
    // An army that keeps up with the clock comes first. Beyond that it saves for the next building.
    const worth = this.worth(eyes, this.army(eyes));
    const charging = this.charging(eyes);
    const enough = charging ? this.level.surplusArmyCredits * (this.peaceful ? 1 : 2) : this.level.armyCreditsPerMinute * floorDiv(eyes.tick, 600) + 500;
    // A Data Centre is worth a thinner army for a while.
    const rising = !opening && this.wantsData(eyes) && !eyes.enemyLockdown;
    const saving = worth > (rising ? floorDiv(enough, 2) : enough) && this.nextBuilding(eyes) !== undefined;
    if (saving && credits < 2600) return orders;
    const { breaker, perCarrier, advanced, perAdvanced } = this.way;
    const breakers = count(breaker);
    if (enemies.some((e) => e.type.armour === 'air')) this.metDrones = eyes.tick;
    if (this.level.usesDrones && eyes.tick - this.metDrones < DRONES_REMEMBERED_TICKS && count('jammer') < JAMMERS) train('vehicleWorks', 'jammer');
    // It parks where it leaves the works, which is close enough to join the grid.
    if (eyes.count('dataCentre') > 0 && builds(eyes.rules, this.faction, 'batteryTruck') && count('batteryTruck') === 0) train('vehicleWorks', 'batteryTruck');
    if (eyes.online && eyes.count('swarmHangar') > 0 && count('swarm') < SWARMS) {
      const price = eyes.rules.units.swarm!.credits;
      if (!train('swarmHangar', 'swarm') && credits < price + this.level.spareCredits && worth > ENOUGH_FOR_SWARMS_CREDITS && !this.threat(eyes)) return orders;
    }
    if (eyes.online && eyes.count('vehicleWorks') > 0 && count(advanced) < 2 + floorDiv(breakers, perAdvanced)) {
      const price = eyes.rules.units[advanced]!.credits;
      if (!train('vehicleWorks', advanced) && credits < price + this.level.spareCredits && credits > price - NEARLY_CREDITS && worth > SAFE_ARMY_CREDITS && !this.threat(eyes)) return orders;
    }
    train('vehicleWorks', count('carrier') * perCarrier < breakers + foot ? 'carrier' : breaker);
    const vehicles = breakers + count('carrier');
    if (rifles + missiles < 6 + vehicles) train('barracks', missiles * 2 < rifles + armour - foot ? 'missile' : 'rifle');
    // Drones come in flights of four, and a lost flight is not replaced at once.
    if (this.level.usesDrones && eyes.count('dronePad') > 0 && (this.flight > 0 || eyes.tick >= this.nextFlight) && this.strikeGoal(eyes)) {
      if (this.flight === 0) {
        this.flight = 4;
        this.nextFlight = eyes.tick + 2400;
      }
      if (train('dronePad', 'drone')) this.flight--;
    }
    return orders;
  }

  private army(eyes: Eyes): Unit[] {
    return eyes.units((t, u) => t.weapon !== undefined && t.move !== 'air' && u.type !== 'buggy');
  }

  private scout(eyes: Eyes): Order[] {
    if (eyes.tick < this.level.scoutFromTicks) return [];
    const buggy = eyes.units((_, u) => u.type === 'buggy' && u.task === 'idle')[0];
    if (!buggy) return [];
    // Wells and connection points have to be in sight when it builds there. Until then the scout keeps looking around.
    const next = this.nextBuilding(eyes, false);
    const site = next === 'fuelOutpost' ? this.wantedOil(eyes) : next === 'gridLink' ? this.wantedConnection(eyes) : undefined;
    if (site) return site.seen ? [] : [{ kind: 'move', units: [buggy.id], ...site.at, attack: false }];
    const theirs = this.raids(eyes) && this.scoutStep % MARKET_TRIP_EVERY === 0 ? eyes.connections().filter((c) => !c.taken).sort((a, b) => gap(a.at, eyes.enemyStart) - gap(b.at, eyes.enemyStart))[0] : undefined;
    if (theirs && !theirs.seen) {
      this.scoutStep++;
      return [{ kind: 'move', units: [buggy.id], ...theirs.at, attack: false }];
    }
    const places = [...eyes.scrapSites(), ...eyes.connections().map((c) => c.at), towards(eyes.enemyStart, eyes.home, 6500), eyes.enemyStart];
    const goal = places[this.scoutStep++ % places.length]!;
    return [{ kind: 'move', units: [buggy.id], x: goal.x, y: goal.y, attack: false }];
  }

  private command(eyes: Eyes): Order[] {
    const army = this.army(eyes);
    const alive = new Set(army.map((u) => u.id));
    const attacking = this.wave.size > 0;
    for (const id of this.wave) if (!alive.has(id)) this.wave.delete(id);
    if (attacking && this.wave.size === 0) this.lose(eyes);
    const orders: Order[] = [];

    orders.push(...this.raid(eyes, army));
    const threat = this.threat(eyes);
    if (threat) {
      const defenders = army.filter((u) => !this.party.has(u.id)).filter((u) => !this.wave.has(u.id) || gap(u, eyes.home) < 12000);
      const free = defenders.filter((u) => u.focus === 0 && gap(u, threat) > 1500);
      if (free.length > 0) orders.push({ kind: 'move', units: ids(free), ...point(threat), attack: true });
    }

    if (this.wave.size > 0) orders.push(...this.lead(eyes, army.filter((u) => this.wave.has(u.id))));
    const waiting = army.filter((u) => !this.wave.has(u.id) && !this.party.has(u.id));
    if (this.wave.size === 0 && !threat) {
      const worth = this.worth(eyes, waiting);
      // It wants more after every attack, and half as much again as what was beaten off. The longer it waits, the less it settles for.
      // Otherwise two worn out sides never meet again.
      const waited = floorDiv(Math.max(0, eyes.tick - this.nextAttack), this.level.attackEveryTicks);
      const planned = this.level.attackCredits + Math.max(0, this.waves - waited) * this.level.attackGrowth;
      const wanted = Math.min(Math.max(planned, permille(this.beaten, Math.max(0, 1500 - waited * 100))), MOST_ATTACK_CREDITS);
      const full = eyes.unitCount >= eyes.rules.match.unitLimit - 3;
      // One strong blow against the Battery Halls instead of a trickle, unless the clock is already running.
      const strike = eyes.enemyCountdown || (eyes.enemyLockdown && worth >= Math.max(this.level.attackCredits * 2, this.beaten));
      if (strike || (!(this.peaceful && eyes.rules.match.lockdown.wins) && eyes.tick >= this.nextAttack && (worth >= wanted || full))) {
        for (const u of waiting) this.wave.add(u.id);
        this.waveStrength = worth;
        this.waveGoal = undefined;
        this.waves++;
      }
    }
    if (!threat && this.wave.size === 0) {
      const post = towards(eyes.home, eyes.enemyStart, 6000);
      const far = waiting.filter((u) => u.task === 'idle' && gap(u, post) > 3000);
      if (far.length > 0) orders.push({ kind: 'move', units: ids(far), ...post, attack: true });
    }
    return orders;
  }

  private raids(eyes: Eyes): boolean {
    return this.level.raidCredits > 0 && !(this.peaceful && eyes.rules.match.lockdown.wins);
  }

  /** Sends a few vehicles against a Grid Link, which stands alone outside the enemy's base. */
  private raid(eyes: Eyes, army: Unit[]): Order[] {
    const known = eyes.knownBuildings();
    const guard = (at: Point) => known.filter((k) => k.kind.weapon && gap(k, at) < 5000).reduce((sum, k) => sum + k.kind.credits, 0);
    if (this.party.size === 0) {
      const goal = known.find((k) => k.kind.exportKw);
      if (!goal || !this.raids(eyes) || eyes.enemyLockdown || eyes.tick < this.nextRaid || this.threat(eyes)) return [];
      const free = army.filter((u) => !this.wave.has(u.id));
      const party: Unit[] = [];
      const vehicles = eyes.units((t) => t.armour !== 'infantry');
      const first = (u: Unit) => (u.type === this.way.breaker ? 0 : 1);
      for (const u of free.filter((v) => vehicles.includes(v)).sort((a, b) => first(a) - first(b))) if (this.worth(eyes, party) < this.level.raidCredits) party.push(u);
      const strength = this.worth(eyes, party);
      // As much again stays behind for the base.
      if (strength < this.level.raidCredits || this.worth(eyes, free) < strength * 2 || guard(goal) * 2 > strength) return [];
      for (const u of party) this.party.add(u.id);
      this.partyGoal = goal.id;
      this.nextRaid = eyes.tick + this.level.attackEveryTicks;
    }
    const group = army.filter((u) => this.party.has(u.id));
    const goal = known.find((k) => k.id === this.partyGoal);
    const met = eyes.visibleEnemies().filter((e) => e.type.weapon && group.some((u) => gap(e.unit, u) < 5000)).reduce((sum, e) => sum + e.type.credits, goal ? guard(goal) : 0);
    if (!goal || group.length === 0 || met * 4 > this.worth(eyes, group) * 5) {
      this.party.clear();
      return group.length > 0 ? [{ kind: 'move', units: ids(group), ...towards(eyes.home, eyes.enemyStart, 5000), attack: false }] : [];
    }
    const close = group.filter((u) => gap(u, goal) < 4500 && u.target !== goal.id);
    const marching = group.filter((u) => gap(u, goal) >= 4500 && u.focus === 0 && (u.task === 'idle' || gap({ x: u.goalX, y: u.goalY }, goal) > 3000));
    const orders: Order[] = [];
    if (close.length > 0) orders.push({ kind: 'attack', units: ids(close), target: goal.id });
    if (marching.length > 0) orders.push({ kind: 'move', units: ids(marching), ...point(goal), attack: true });
    return orders;
  }

  /** `by`: the strength it met, if that was more than its own. */
  private lose(eyes: Eyes, by = 0): void {
    this.beaten = Math.max(this.waveStrength, by);
    this.nextAttack = eyes.tick + this.level.attackEveryTicks;
  }

  /** Leads the attacking group: gather, go for one building, go home when it is beaten. */
  private lead(eyes: Eyes, group: Unit[]): Order[] {
    const known = eyes.knownBuildings();
    const middle = { x: floorDiv(group.reduce((s, u) => s + u.x, 0), group.length), y: floorDiv(group.reduce((s, u) => s + u.y, 0), group.length) };
    const strength = this.worth(eyes, group);
    const met = eyes.visibleEnemies().filter((e) => e.type.weapon && gap(e.unit, middle) < 7000).reduce((sum, e) => sum + e.type.credits, 0);
    // Turning round in time saves an army for the next attempt. With the clock running there is none.
    const outnumbered = this.level.picksTargets && met * 4 > strength * 5;
    if ((strength * 3 < this.waveStrength || outnumbered) && !eyes.enemyCountdown) {
      this.wave.clear();
      this.lose(eyes, met);
      return [{ kind: 'move', units: ids(group), ...towards(eyes.home, eyes.enemyStart, 5000), attack: false }];
    }
    // A Lockdown has to be broken, whatever the plan was.
    if (eyes.enemyLockdown && this.waveGoal && !this.waveGoal.kind.lockdown && known.some((k) => k.kind.lockdown)) this.waveGoal = undefined;
    if (this.waveGoal && !known.some((k) => k.id === this.waveGoal!.id)) this.waveGoal = undefined;
    this.waveGoal ??= this.pickTarget(eyes, known, middle);
    const goal: Point = this.waveGoal ?? eyes.enemyStart;
    // Wait for the slow ones before the last stretch.
    const late = group.filter((u) => gap(u, middle) > 3500);
    if (late.length * 3 > group.length && gap(middle, goal) > 9000) return [{ kind: 'move', units: ids(group), ...point(middle), attack: true }];
    const close = group.filter((u) => gap(u, goal) < 4500);
    const fighting = eyes.visibleEnemies().some((e) => e.type.weapon && gap(e.unit, middle) < 4000);
    const orders: Order[] = [];
    if (this.waveGoal && close.length > 0 && !fighting) {
      const idle = close.filter((u) => u.target !== this.waveGoal!.id);
      if (idle.length > 0) orders.push({ kind: 'attack', units: ids(idle), target: this.waveGoal.id });
    }
    const marching = group.filter((u) => !close.includes(u) && u.focus === 0 && (u.task === 'idle' || gap({ x: u.goalX, y: u.goalY }, goal) > 3000));
    if (marching.length > 0) orders.push({ kind: 'move', units: ids(marching), ...point(goal), attack: true });
    if (!this.waveGoal && close.length > 0 && !fighting) {
      // Nothing known here: search the rest of the plateau.
      const search = { x: goal.x + (nextRandom(this, 17) - 8) * 1000, y: goal.y + (nextRandom(this, 17) - 8) * 1000 };
      orders.push({ kind: 'move', units: ids(close.filter((u) => u.task === 'idle')), ...search, attack: true });
    }
    return orders;
  }

  private pickTarget(eyes: Eyes, known: KnownBuilding[], from: Point): KnownBuilding | undefined {
    const score = (k: KnownBuilding): number => {
      if (eyes.enemyLockdown && k.kind.lockdown) return 1000 - floorDiv(gap(k, from), 100);
      const worth = this.level.picksTargets ? (TARGET_WORTH[k.type] ?? 20) : 20;
      return worth - floorDiv(gap(k, from), 400);
    };
    return best(known, score);
  }

  /** A cyber attack opens the way for its army: a Laser close to where it fights. At home it slows the attackers down. */
  private hack(eyes: Eyes): Order[] {
    if (!eyes.hackReady || eyes.credits < eyes.rules.match.hack.credits) return [];
    const wave = this.army(eyes).filter((u) => this.wave.has(u.id));
    const besieged = this.threat(eyes) !== undefined;
    const goal = best(eyes.knownBuildings().filter((k) => hackable(k.kind) && HACK_WORTH[k.type] && (wave.some((u) => gap(u, k) < HACK_NEAR_CM) || (besieged && k.kind.brain))), (k) => HACK_WORTH[k.type]!);
    return goal ? [{ kind: 'hack', target: goal.id }] : [];
  }

  private fly(eyes: Eyes): Order[] {
    const ready = eyes.units((t, u) => u.type === 'drone' && u.task === 'idle' && u.ammo === t.ammo);
    if (ready.length < 3) return [];
    const goal = this.strikeGoal(eyes);
    return goal ? [{ kind: 'attack', units: ids(ready), target: goal.id }] : [];
  }

  /** Swarms hunt what is out in the open: whoever comes close to the base first, then what stands against the army, then Haulers. */
  private swarm(eyes: Eyes): Order[] {
    const ready = eyes.units((t, u) => u.type === 'swarm' && u.task === 'idle' && u.ammo === t.ammo);
    if (ready.length === 0) return [];
    const weapon = eyes.rules.units.swarm!.weapon!;
    const enemies = eyes.visibleEnemies();
    const guards: Point[] = [...enemies.filter((e) => e.type.weapon?.kind === 'pulse').map((e) => e.unit), ...eyes.knownBuildings().filter((k) => k.kind.weapon && k.kind.weapon.vs.air > 0)];
    const own = eyes.buildings().map((b) => eyes.middle(b));
    const army = this.army(eyes);
    const score = ({ unit, type }: { unit: Unit; type: UnitType }): number => {
      const close = (all: Point[], within: number) => all.some((p) => gap(p, unit) < within);
      return floorDiv(type.credits * weapon.vs[type.armour], 1000) + (close(own, 5500) ? 1000 : close(army, 5000) ? 500 : 0) + (type.cargo ? 300 : 0) - floorDiv(gap(unit, ready[0]!), 50);
    };
    const goal = best(enemies.filter((e) => weapon.vs[e.type.armour] > 0 && !guards.some((g) => gap(g, e.unit) < SWARM_AVOIDS_CM)), score);
    return goal ? [{ kind: 'attack', units: ids(ready), target: goal.unit.id }] : [];
  }

  /** A building worth a flight that no known turret covers. */
  private strikeGoal(eyes: Eyes): KnownBuilding | undefined {
    const known = eyes.knownBuildings();
    const guards = known.filter((k) => k.kind.weapon);
    return best(known.filter((k) => !guards.some((g) => gap(g, k) < 4800)), (k) => TARGET_WORTH[k.type] ?? 0);
  }

  /** The enemy unit closest to one of its own buildings, if any is close. */
  private threat(eyes: Eyes): Point | undefined {
    const own = eyes.buildings().map((b) => eyes.middle(b));
    let closest: Point | undefined;
    let closestGap = 5500;
    for (const { unit, type } of eyes.visibleEnemies()) {
      if (!type.weapon || type.move === 'air') continue;
      for (const at of own) {
        const g = gap(at, unit);
        if (g < closestGap) [closest, closestGap] = [unit, g];
      }
    }
    return closest;
  }

  private worth(eyes: Eyes, units: Unit[]): number {
    return units.reduce((s, u) => s + eyes.rules.units[u.type]!.credits, 0);
  }
}

const ids = (units: Unit[]): number[] => units.map((u) => u.id);
const point = ({ x, y }: Point): Point => ({ x, y });
const gap = (a: Point, b: Point): number => distance(a.x, a.y, b.x, b.y);
const near = (a: Point, b: Point, within: number): boolean => gap(a, b) <= within;

function towards(from: Point, to: Point, by: number): Point {
  const d = Math.max(1, gap(from, to));
  return { x: from.x + floorDiv((to.x - from.x) * by, d), y: from.y + floorDiv((to.y - from.y) * by, d) };
}

function best<T>(items: T[], score: (item: T) => number): T | undefined {
  let top: T | undefined;
  let topScore = -Infinity;
  for (const item of items) {
    const s = score(item);
    if (s > topScore) [top, topScore] = [item, s];
  }
  return top;
}
