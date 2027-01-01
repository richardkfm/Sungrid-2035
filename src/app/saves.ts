// The one saved match: what is in it, and where the browser keeps it. Only the simulation thread reads it,
// because it holds the whole match, also what the fog hides. The page gets a `SaveInfo`.
import { Computer } from '../ai/computer.ts';
import { levels, maps } from '../data/index.ts';
import { readOptions, rulesFor, USUAL, type MatchOptions } from '../data/options.ts';
import type { LevelId } from '../data/validate.ts';
import type { Match } from '../sim/match.ts';
import { restoreMatch, saveMatch, type SavedMatch } from '../sim/save.ts';
import type { FactionId } from '../sim/types.ts';

/** Control groups by key. */
export type Groups = [key: string, units: number[]][];

/** What the page may know about the saved match. */
export interface SaveInfo {
  level: LevelId;
  factions: [FactionId, FactionId];
  options: MatchOptions;
  tick: number;
  groups: Groups;
}

export interface Save extends Omit<SaveInfo, 'tick'> {
  match: SavedMatch;
  computer: Computer['memory'];
}

/** A copy of everything, which the running match no longer changes. */
export const makeSave = (about: Omit<SaveInfo, 'tick'>, match: Match, computer: Computer): Save =>
  structuredClone({ ...about, match: saveMatch(match), computer: computer.memory });

/** What was saved before an option existed keeps the rest. */
export function infoOf({ level, factions, groups, options: saved, match }: Save): SaveInfo {
  const options = readOptions({ ...USUAL, ...saved });
  if (!options || !Object.hasOwn(levels, level)) throw new Error('the match options have changed');
  return { level, factions, options, groups, tick: match.tick };
}

/** The match again, ready to go on. Throws when the save does not fit this version of the game. */
export function openSave(save: Save): { info: SaveInfo; match: Match; computer: Computer } {
  const copy = structuredClone(save);
  const info = infoOf(copy);
  const { level, factions, options } = info;
  return { info, match: restoreMatch(rulesFor(options), maps[options.map], factions, copy.match), computer: Computer.from(copy.computer, 1, levels[level], factions[1]) };
}

const STORE = 'matches';
const KEY = 'last';

/** Does one thing with the place where the browser keeps the match. It may be blocked, and is then simply forgotten. */
async function withStore<T>(mode: IDBTransactionMode, use: (store: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  try {
    const db = await (opened ??= new Promise((resolve, reject) => {
      const request = indexedDB.open('sungrid', 1);
      request.onupgradeneeded = () => void request.result.createObjectStore(STORE);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    }));
    return await new Promise((resolve, reject) => {
      const request = use(db.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } catch {
    return undefined;
  }
}
let opened: Promise<IDBDatabase> | undefined;

export const readSave = (): Promise<Save | undefined> => withStore('readonly', (store) => store.get(KEY) as IDBRequest<Save | undefined>);
export const writeSave = (save: Save): void => void withStore('readwrite', (store) => store.put(save, KEY));
export const removeSave = (): void => void withStore('readwrite', (store) => store.delete(KEY));
