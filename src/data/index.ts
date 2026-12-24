// The one place that reads the game's JSON files. Everything it exports has been checked.
import type { BaseLayout, Country } from '../sim/types.ts';
import buildings from '../../data/buildings.json' with { type: 'json' };
import grid from '../../data/grid.json' with { type: 'json' };
import fr from '../../data/bases/fr.json' with { type: 'json' };
import it from '../../data/bases/it.json' with { type: 'json' };
import nl from '../../data/bases/nl.json' with { type: 'json' };
import { validateBase, validateRules } from './validate.ts';

export const rules = validateRules(grid, buildings);
export const bases: Record<Country, BaseLayout> = {
  nl: validateBase(nl, rules, 'bases/nl'),
  it: validateBase(it, rules, 'bases/it'),
  fr: validateBase(fr, rules, 'bases/fr'),
};
