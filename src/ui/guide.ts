// What the guide in a match suggests next. The order was tested against the Normal computer, by a player who acts only every 15 seconds.
import { rules } from '../data/index.ts';
import type { FactionId } from '../sim/types.ts';
import type { BuildingView, UnitView } from '../sim/view.ts';

export interface Situation {
  faction: FactionId;
  buildings: Pick<BuildingView, 'type' | 'hp' | 'done' | 'repairing' | 'queue'>[];
  units: Pick<UnitView, 'type'>[];
  /** Whether a Grid Lockdown wins this match. */
  lockdown: boolean;
  /** Whether nights fall in this match. */
  nights: boolean;
  touch: boolean;
}

/** Below this share of its strength a building is worth a reminder. */
const DAMAGED_PERMILLE = 800;

interface Step {
  type: string;
  count: number;
  text: string;
}

function plan(faction: FactionId, lockdown: boolean, nights: boolean): Step[] {
  const step = (type: string, count: number, text: string): Step => ({ type, count, text });
  return [
    step('solarField', 2, 'Build a second Solar Field'),
    step('hauler', 4, 'Train two more Haulers, so that you have four'),
    step('barracks', 1, 'Build a Barracks. It unlocks Gun Turrets'),
    step('gunTurret', 3, 'Build three Gun Turrets, facing the middle of the map'),
    faction === 'assembly' ? step('gridNode', 3, 'Add a third Grid Node, in case one is lost') : step('switchyard', 2, 'Add a second Switchyard, in case one is lost'),
    ...(nights ? [step('batteryHall', 1, 'Build a Battery Hall. It keeps the power on at night, when Solar Fields stop')] : []),
    step('solarField', 3, 'Build a third Solar Field'),
    step('gunTurret', 6, 'Protect your grid with six Gun Turrets'),
    step('solarField', 4, 'Build a fourth Solar Field'),
    step('gunTurret', 8, 'Protect your grid with eight Gun Turrets'),
    // Six full ones would do, but more of them fill sooner, before the enemy has its strongest units.
    ...(lockdown ? [step('batteryHall', 8, 'Build eight Battery Halls'), step('solarField', 6, 'Build six Solar Fields, to fill the batteries sooner'), step('batteryHall', 10, 'Build ten Battery Halls. Together they fill sooner')] : [step('batteryHall', 2, 'Build two Battery Halls for clouds and nights')]),
    step('gridLink', 1, 'Sell surplus power: send a unit to a yellow diamond on the map and build a Grid Link there'),
    step('gunTurret', 20, 'Put spare Credits into more Gun Turrets, up to 20'),
  ];
}

/** Counts how far the player once was, so that it can tell a loss from a step that is still to come. */
export class Guide {
  private readonly most = new Map<string, number>();

  reset(): void {
    this.most.clear();
  }

  /** Everything still to do. The first one is next, the last one is the goal. */
  open({ faction, buildings, units, lockdown, nights, touch }: Situation): string[] {
    const count = (type: string) => type === 'hauler'
      ? units.filter((u) => u.type === type).length + buildings.reduce((sum, b) => sum + b.queue.filter((q) => q === type).length, 0)
      : buildings.filter((b) => b.type === type).length;
    const out: string[] = [];
    if (buildings.some((b) => b.done && !b.repairing && b.hp * 1000 < rules.buildings[b.type]!.hp * DAMAGED_PERMILLE)) {
      out.push(touch ? 'Repair your damaged buildings: tap one, then Repair' : 'Repair your damaged buildings: press K, then click them');
    }
    const steps = plan(faction, lockdown, nights);
    const told = new Set<string>();
    for (const { type, count: wanted, text } of steps) {
      const now = count(type);
      const most = Math.max(now, this.most.get(type) ?? 0);
      this.most.set(type, most);
      if (now >= wanted) continue;
      if (most < wanted) out.push(text);
      // The Grid Link stands alone outside, and a second one is often lost as well. Building it again is up to the player.
      else if (type !== 'gridLink' && !told.has(type)) {
        told.add(type);
        const goal = Math.max(...steps.filter((s) => s.type === type && s.count <= most).map((s) => s.count));
        out.push(`Replace what you lost: ${(rules.buildings[type] ?? rules.units[type]!).name}, ${now} of ${goal}`);
      }
    }
    out.push(lockdown ? `To win, fill your Battery Halls and hold the charge for ${rules.match.lockdown.ticks / rules.match.ticksPerSecond} seconds` : 'Keep the power on and sell the surplus');
    return out;
  }
}
