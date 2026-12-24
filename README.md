# Sungrid 2035

A 3D base-building strategy game for desktop browsers. Your buildings run on a real power grid buried under your base. Destroy the right building and the enemy's base falls apart into pieces that must survive alone.

Sungrid 2035 is a working title. There is nothing to play yet: this repository holds the structure, the grid rule, its tests and the art scene.

- [Game concept](https://claude.ai/artifact/3X2LYEukmR9Z7Yod5PgGGi) (private link)
- [Rules for working in this repository](CLAUDE.md)

## Start

Needs Node 22.18 or newer.

```sh
npm install
npm run dev        # then open the art scene from the page it prints
npm run check      # types, tests and build
npm run test:e2e   # opens the art scene in a real browser, needs `npx playwright install chromium` once
```

## Where things are

| Folder | What it holds |
| --- | --- |
| `data/` | Building values, grid limits and sample bases as JSON |
| `src/sim/` | The simulation: whole numbers only, 10 steps per second |
| `src/data/` | Loads and checks the JSON files |
| `src/render/`, `src/ui/`, `src/net/` | Picture, interface and network, still empty |
| `public/art-scene/` | The interactive 3D scene from the concept, with its models |
| `tools/model-kit/` | Blender scripts that generate the models |
| `tests/replays/` | Recorded matches that every change is compared with |

## Build order

1. Five-minute duel: two ready-made bases, one squad each
2. Base building
3. Movement and scale: 300 units
4. First release: Netherlands, against the computer
5. Italy and France, Grid Lockdown
6. Two factions and final art
7. Online multiplayer for 2 to 4 players
