// The simulation thread: runs the match ten times a second and sends the player's view after every tick the page can keep up with.
import { Computer } from '../ai/computer.ts';
import { italy, levels, rules } from '../data/index.ts';
import { Match } from '../sim/match.ts';
import type { GameEvent } from '../sim/world.ts';
import { viewFor } from '../sim/view.ts';
import type { FromSimulation, ToSimulation } from './messages.ts';

/** Real time between two ticks. Shorter only when somebody tests with ?speed=. */
let tickMs = 1000 / rules.match.ticksPerSecond;
let demo = false;
/** Tells views of this match from late ones of the match before. */
let matchNumber = 0;
/** After a long pause (a hidden tab), carry on from here instead of racing to catch up. */
const MOST_CATCH_UP = 20;

const scope = self as unknown as { postMessage(message: FromSimulation, transfer: Transferable[]): void; onmessage: ((e: MessageEvent<ToSimulation>) => void) | null };
let match: Match | undefined;
let computers: Computer[] = [];
let paused = false;
let next = 0;
/** One view at a time: a slow page gets fewer, newer views instead of a growing queue. */
let waiting = false;
let unsent = false;
let unsentEvents: GameEvent[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;

scope.onmessage = ({ data }) => {
  if (data.kind === 'start') {
    match = new Match(rules, italy, data.seed);
    computers = [new Computer(1, levels[data.level], data.seed ^ 0x5bd1e995)];
    // Behind the menu, two computers play each other.
    if (data.demo) computers.push(new Computer(0, levels[data.level], data.seed ^ 0x1b873593));
    demo = data.demo;
    matchNumber = data.match;
    tickMs = 1000 / rules.match.ticksPerSecond / data.speed;
    paused = waiting = unsent = false;
    unsentEvents = [];
    send([]);
    next = performance.now() + tickMs;
    clearTimeout(timer);
    loop();
  } else if (data.kind === 'order') {
    match?.order(0, data.order);
    // Giving up ends the match outside of a tick.
    if (match?.result) send([]);
  }
  else if (data.kind === 'shown') {
    if (data.match !== matchNumber) return;
    waiting = false;
    if (unsent) send([]);
  } else {
    paused = data.paused;
    next = performance.now() + tickMs;
    clearTimeout(timer);
    loop();
  }
};

function loop(): void {
  // Resuming or a new match starts it again.
  if (!match || paused || match.result) return;
  timer = setTimeout(loop, Math.max(1, next - performance.now()));
  if (performance.now() < next) return;
  const events: GameEvent[] = [];
  let ticks = 0;
  try {
    while (performance.now() >= next && ticks < MOST_CATCH_UP && !match.result) {
      for (const c of computers) for (const order of c.think(match.world)) match.order(c.player, order);
      match.step();
      events.push(...match.world.events);
      next += tickMs;
      ticks++;
    }
  } catch (error) {
    clearTimeout(timer);
    scope.postMessage({ kind: 'failed', message: error instanceof Error ? error.message : String(error) }, []);
    return;
  }
  if (performance.now() > next + tickMs) next = performance.now() + tickMs;
  send(events);
}

function send(events: GameEvent[]): void {
  if (!match) return;
  unsentEvents.push(...events);
  unsent = waiting;
  if (waiting) return;
  waiting = true;
  const view = viewFor(match.world, 0, unsentEvents, match.result, demo);
  unsentEvents = [];
  scope.postMessage({ kind: 'view', match: matchNumber, view }, [view.sight.buffer]);
}
