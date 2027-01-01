// The simulation thread: runs the match ten times a second and sends the player's view after every tick the page can keep up with.
import { Computer } from '../ai/computer.ts';
import { choices, levels, maps, rules } from '../data/index.ts';
import { rulesFor } from '../data/options.ts';
import { Lockstep } from '../net/lockstep.ts';
import { Match } from '../sim/match.ts';
import type { PlayerId } from '../sim/types.ts';
import type { GameEvent } from '../sim/world.ts';
import { viewFor } from '../sim/view.ts';
import { OPENING_MS, type FromSimulation, type ToSimulation } from './messages.ts';
import { infoOf, makeSave, openSave, readSave, removeSave, writeSave, type Save, type SaveInfo } from './saves.ts';

/** Real time between two ticks. Depends on the chosen speed, and on ?speed= in tests. */
let tickMs = 1000 / rules.match.ticksPerSecond;
/** After a long pause (a hidden tab), carry on from here instead of racing to catch up. */
const MOST_CATCH_UP = 20;
const NET_EVERY_MS = 500;
/** A hidden page takes no views while an online match goes on. Older news is dropped then. */
const MOST_EVENTS = 400;
/** A page that is closed without warning loses no more than this. Leaving and pausing save as well. */
const SAVE_EVERY_TICKS = 100;

const scope = self as unknown as { postMessage(message: FromSimulation, transfer: Transferable[]): void; onmessage: ((e: MessageEvent<ToSimulation>) => void) | null };
let match: Match | undefined;
/** Whose view the page gets. */
let player: PlayerId = 0;
/** Tells views of this match from late ones of the match before. */
let matchNumber = 0;
/** Only in matches against it. */
let computer: Computer | undefined;
/** The saved match. Also kept here, so that leaving a match and going on works where the browser stores nothing. */
let save: Save | undefined;
/** What is saved beside the state of the match. Only in matches against the computer. */
let about: Omit<SaveInfo, 'tick'> | undefined;
let savedTick = 0;
/** The player did something since then, even if no tick has passed. */
let unsaved = false;
/** Only in online matches. */
let lockstep: Lockstep | undefined;
let paused = false;
let next = 0;
/** One view at a time: a slow page gets fewer, newer views instead of a growing queue. */
let waiting = false;
let unsent = false;
let unsentEvents: GameEvent[] = [];
let toldOver = false;
let netAt = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

scope.onmessage = ({ data }) => {
  switch (data.kind) {
    case 'start':
      return start(data);
    case 'stop':
      keep();
      match = lockstep = undefined;
      return clearTimeout(timer);
    case 'order': {
      if (lockstep) return lockstep.give(data.order);
      if (!match) return;
      const before = match.world.events.length;
      match.order(0, data.order);
      unsaved = true;
      unsentEvents.push(...match.world.events.slice(before));
      // Giving up ends the match outside of a tick.
      if (match.result) send([]);
      return;
    }
    case 'shown':
      if (data.match !== matchNumber) return;
      waiting = false;
      if (unsent) send([]);
      return;
    case 'pause':
      // Nobody can stop the other player's match.
      if (lockstep) return;
      paused = data.paused;
      if (paused) keep();
      next = performance.now() + tickMs;
      return loop();
    case 'groups':
      if (about) about.groups = data.groups;
      unsaved = true;
      return;
    case 'packet':
      if (!lockstep || data.match !== matchNumber) return;
      lockstep.receive(data.packet, performance.now());
      // It may be the one the match is waiting for.
      if (lockstep.waiting(performance.now()) > 0 || lockstep.drifted) loop();
      return;
    case 'sendAgain':
      return lockstep?.sendAgain();
    case 'opponentLeft':
      if (!lockstep || !match) return;
      match.order(player === 0 ? 1 : 0, { kind: 'surrender' });
      return send([]);
  }
};

void readSave().then((stored) => {
  if (save || match) return;
  try {
    // Opening it is the only way to know whether it still fits after the game has been updated.
    if (stored) openSave(stored);
    save = stored;
  } catch (error) {
    console.warn('The saved match does not fit this version of the game:', error);
  }
  tellSaved();
});

/** Saves the match, unless that has just been done. Online matches are not saved: they need the other player. */
function keep(): void {
  if (!match || match.result || !about || !computer || (match.world.tick === savedTick && !unsaved)) return;
  savedTick = match.world.tick;
  unsaved = false;
  save = makeSave(about, match, computer);
  writeSave(save);
  tellSaved();
}

function tellSaved(): void {
  scope.postMessage({ kind: 'saved', save: save && infoOf(save) }, []);
}

function start({ match: number, seed, speed, against, factions, options }: Extract<ToSimulation, { kind: 'start' }>): void {
  matchNumber = number;
  computer = about = undefined;
  savedTick = 0;
  unsaved = false;
  if (against.kind === 'saved') {
    try {
      const opened = openSave(save!);
      ({ match, computer } = opened);
      ({ tick: savedTick, ...about } = opened.info);
    } catch (error) {
      return fail(error instanceof Error ? error.message : String(error));
    }
  } else match = new Match(rulesFor(options), maps[options.map], seed, factions);
  tickMs = 100_000 / rules.match.ticksPerSecond / speed / choices.speeds[options.speed].percent;
  player = against.kind === 'online' ? against.start.player : 0;
  lockstep = undefined;
  if (against.kind === 'computer') {
    computer = new Computer(1, levels[against.level], seed ^ 0x5bd1e995, factions[1]);
    about = { level: against.level, factions, options, groups: [] };
  }
  paused = waiting = unsent = toldOver = false;
  unsentEvents = [];
  send([]);
  const now = performance.now();
  next = now + tickMs;
  if (against.kind === 'online') {
    next = now + OPENING_MS;
    lockstep = new Lockstep(match, player, tickMs, against.start.roundTrip, next, (packet) => scope.postMessage({ kind: 'packet', match: number, packet }, []));
    lockstep.begin(now);
    netAt = 0;
  }
  loop();
}

function loop(): void {
  clearTimeout(timer);
  // Resuming or a new match starts it again.
  if (!match || paused || match.result) return;
  const { tick } = match.world;
  let events: GameEvent[];
  try {
    events = lockstep ? lockstep.run(performance.now()) : playAlone(match);
  } catch (error) {
    return fail(error instanceof Error ? error.message : String(error));
  }
  if (lockstep) {
    if (lockstep.drifted) return fail('the two computers no longer agree about the match');
    next = lockstep.dueAt;
    reportNet(lockstep);
  }
  if (match.world.tick !== tick || match.result) send(events);
  if (match.world.tick - savedTick >= SAVE_EVERY_TICKS) keep();
  const now = performance.now();
  // While waiting for the other player, a packet starts the next round. The timer only keeps the page informed.
  timer = setTimeout(loop, lockstep && lockstep.waiting(now) > 0 ? 100 : Math.max(1, next - now));
}

/** Every tick that is due in a match against the computer. */
function playAlone(match: Match): GameEvent[] {
  const events: GameEvent[] = [];
  for (let i = 0; i < MOST_CATCH_UP && performance.now() >= next && !match.result; i++) {
    const before = match.world.events.length;
    if (computer) for (const order of computer.think(match.world)) match.order(computer.player, order);
    events.push(...match.world.events.slice(before));
    match.step();
    events.push(...match.world.events);
    next += tickMs;
  }
  if (performance.now() > next + tickMs) next = performance.now() + tickMs;
  return events;
}

function fail(message: string): void {
  match = lockstep = undefined;
  scope.postMessage({ kind: 'failed', message }, []);
}

function reportNet(steps: Lockstep): void {
  const now = performance.now();
  if (now - netAt < NET_EVERY_MS) return;
  netAt = now;
  scope.postMessage({ kind: 'net', match: matchNumber, state: { roundTrip: Math.round(steps.roundTrip), delay: Math.round(steps.delay * tickMs), waiting: Math.round(steps.waiting(now)) } }, []);
}

function send(events: GameEvent[]): void {
  if (!match) return;
  if (match.result && !toldOver) {
    toldOver = true;
    // A match that is over cannot go on.
    if (about) {
      save = undefined;
      removeSave();
      tellSaved();
    }
    scope.postMessage({ kind: 'over', match: matchNumber }, []);
  }
  unsentEvents.push(...events);
  if (unsentEvents.length > MOST_EVENTS) unsentEvents = unsentEvents.slice(-MOST_EVENTS);
  unsent = waiting;
  if (waiting) return;
  waiting = true;
  const view = viewFor(match.world, player, unsentEvents, match.result);
  unsentEvents = [];
  scope.postMessage({ kind: 'view', match: matchNumber, view }, [view.sight.buffer]);
}
