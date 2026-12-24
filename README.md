# Sungrid 2035

A 3D base-building strategy game for desktop browsers. Your buildings run on a real power grid buried under your base. Destroy the right building and the enemy's base falls apart into pieces that must survive alone.

Sungrid 2035 is a working title. One map is playable today: Italy, against the computer on three levels, or online against a friend.

- [Game concept](https://claude.ai/artifact/3X2LYEukmR9Z7Yod5PgGGi) (private link)
- [Rules for working in this repository](CLAUDE.md)

## Play

Needs Node 22.18 or newer and a desktop browser with WebGL 2.

```sh
npm install
npm run dev        # then open the page it prints
```

"How to play" on the start screen lists the rules and keys. Picture quality "Medium" is meant for integrated graphics. The picture gives up sharpness, then shadows, before it gives up smoothness.

Add these to the address when testing:

- `?stats` shows frames per second, draw calls and triangles, like "Show frame rate" in the settings
- `?seed=7` repeats the same match conditions
- `?speed=5` runs the match faster, up to 20

### Online

"Play online", then "Open a game", gives a link for a friend. Both press "Ready" and the match starts. The two browsers connect directly. The public [PeerJS](https://peerjs.com) service introduces them and relays when a network allows nothing else, so there is no server to run.

To try it alone, run `npx peerjs --host 127.0.0.1 --port 9417` beside `npm run dev` and add `?exchange=9417` to the address. The invite link then works in a second window.

## Work on it

```sh
npm run check      # types, tests and build
npm run test:e2e   # plays in a real browser, needs `npx playwright install chromium` once
node scripts/duel.ts 4 normal hard 1   # 4 matches between two computer players, from seed 1
```

## Where things are

| Folder | What it holds |
| --- | --- |
| `data/` | All values: units, buildings, match rules, computer levels |
| `src/sim/` | The simulation: whole numbers only, 10 steps per second |
| `src/ai/` | The computer opponent. Sees only what a player sees |
| `src/data/` | Loads and checks the JSON files |
| `src/net/` | Online matches: invite, lobby, and keeping both computers in step |
| `src/app/` | Joins the parts. The simulation runs in a Web Worker |
| `src/render/`, `src/ui/` | Picture and interface |
| `public/game/` | The models and the Italy map |
| `public/art-scene/` | The interactive 3D scene from the concept |
| `tools/` | Scripts that generate the models and maps |
| `tests/replays/` | Recorded matches that every change is compared with |

## Build order

1. Done: duel, base building, movement and combat, Grid Lockdown, Italy against the computer
2. Netherlands and France
3. Two factions and final art
4. Online multiplayer: one against one is done, 3 and 4 players are open
