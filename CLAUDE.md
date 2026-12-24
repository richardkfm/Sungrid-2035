# Rules for this repository

Sungrid 2035 (working title) is a 3D browser RTS for desktop. The computer opponent comes first and online multiplayer later, so the simulation must give every computer the same result from day one. The build order is in README.md. Start a step only when Richard has asked for it.

## Commands

- `npm run check`: types, tests, build. Run it before every commit.
- `npx vitest run tests/sim/grid.test.ts`: one test file.
- `npm run test:e2e`: the art scene in a real browser. Slow without a graphics card, so run it when `public/art-scene/` changes.
- `npm run replay:record`: save new fingerprints for the recorded matches.

## Structure

- `src/sim/` imports nothing from outside its own folder. `src/render/`, `src/ui/` and `src/net/` may import from it, never the other way round.
- `src/data/` is the only place that reads `data/*.json`. The simulation receives checked rules as arguments.
- `public/art-scene/` is a finished reference for look and models. Take ideas and assets from it, but write game code in `src/`.

## Simulation

- Whole numbers only: kW, kW x ticks, mHz, permille. Divide with `floorDiv`, `ceilDiv` or `permille` from `src/sim/int.ts`. Convert to MW and Hz for display only.
- No clock, no `Math.random`, no `Math.sin` and similar. When chance is needed, add a seeded whole-number generator to the match state.
- Everything that affects the outcome lives in the state that `Match.hash()` covers. Break ties by a fixed order, never by chance.
- Players, the network and the computer opponent all act through `Order` in `src/sim/match.ts`. The computer opponent gets no shortcuts.
- `WorldEvent` stands in for combat and construction in tests. Replace its kinds as those systems arrive.

## Tests

- Every change to `src/sim/` or `data/` replays the recorded matches in `tests/replays/`. If one differs and you did not mean it to, fix the change. If you meant it, run `npm run replay:record` and say in the pull request what changed for players.
- To add a recording, copy one, edit `base`, `ticks` and `timeline`, set `hashes` to `[]` and record.
- `tests/sim/grid.test.ts` compares the grid rule with the art scene. When the game rule is meant to move on, drop the comparison instead of changing the scene.

## Values

- All unit and building values live in `data/`, never in code. They are first guesses to be tested.
- Unknown fields, fractions and missing values are refused on load. Extend `src/data/validate.ts` with every new field.

## Design limits

- Buildings are the targets. Cables run underground and cannot be attacked.
- The game does not praise or punish any energy source. Each one has real strengths and a weakness the enemy can use.
- Gas costs Credits for as long as it burns. Solar and wind cost nothing to run.
- Write all code fresh. Copy no code or rule files from OpenRA or Sungrid Protocol (GPLv3), and use no Red Alert names or units.

## Known gaps

- The Hydrogen Plant is a steady 20 MW source, as in the art scene. The concept wants a store that loses half.
- Cables come from the base file. Joining neighbours automatically arrives with base building.
- Costs, units and the buildings missing from `data/buildings.json` are not entered yet.
