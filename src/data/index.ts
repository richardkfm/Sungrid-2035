// The one place that reads the game's JSON files. Everything it exports has been checked.
import buildings from '../../data/buildings.json' with { type: 'json' };
import computer from '../../data/computer.json' with { type: 'json' };
import factions from '../../data/factions.json' with { type: 'json' };
import grid from '../../data/grid.json' with { type: 'json' };
import italyMap from '../../data/maps/italy.json' with { type: 'json' };
import netherlandsMap from '../../data/maps/netherlands.json' with { type: 'json' };
import match from '../../data/match.json' with { type: 'json' };
import options from '../../data/options.json' with { type: 'json' };
import units from '../../data/units.json' with { type: 'json' };
import { validateChoices, validateLevels, validateMap, validateRules } from './validate.ts';

export const rules = validateRules({ factions, grid, match, buildings, units });
export const italy = validateMap(italyMap, 'maps/italy');
export const netherlands = validateMap(netherlandsMap, 'maps/netherlands');
/** Every map that can be played, in the order of the start screen. */
export const maps = { italy, netherlands };
export type MapId = keyof typeof maps;
export const levels = validateLevels(computer);
/** What the match options offer. */
export const choices = validateChoices(options, rules);
