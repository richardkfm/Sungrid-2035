<h1><picture><source media="(prefers-color-scheme: dark)" srcset="docs/images/logo-on-dark.svg"><img src="docs/images/logo-on-light.svg" alt="Sungrid 2035" width="520"></picture></h1>

A real-time strategy game that runs in your browser. You build a base in an Italian valley or a Dutch polder, and every building in it hangs on one working power grid under the ground. So does the other company's. Whoever builds the stronger grid can lock the other one out of it.

**[Play it now](https://richardkfm.github.io/Sungrid-2035/)**: nothing to install, no account. Against the computer or online against a friend.

![Tanks fight their way into an Assembly base and destroy a Grid Node](docs/images/battle.webp)

There is also [a video of a match](https://richardkfm.github.io/Sungrid-2035/media/sungrid-2035.mp4) (57 seconds, no sound). It was filmed before the buildings, units and interface got their present look.

**Jump to:** [Play against the computer](#one-player-against-the-computer) · [Play against a friend](#one-against-one-with-a-friend) · [Controls](#controls) · [Roadmap](#roadmap)

## What makes it different

- **The grid is the battlefield.** Factories, lasers and drones need electricity. When demand is higher than supply, the frequency falls from 50 Hz and buildings are switched off one after another.
- **Buildings are the targets.** Cables run underground and cannot be attacked. A hub joins everything around it, so losing the only one splits a base into parts that must survive alone.
- **Every energy source has a price.** Solar costs nothing to run, but needs space, fades under clouds and gives nothing at night. Gas is steady at any hour, but burns Credits all the time and needs an outpost that you have to defend.
- **Two factions.** The Consortium holds its base together with a few large Switchyards. The Assembly spreads many small Grid Nodes, builds turbines that give most under clouds, and raids with fast missile cars.
- **Two ways to win.** Charge enough batteries to lock the enemy out of the grid, which is what the game is mainly about. Or take their base apart.
- **A fair computer opponent.** It has three levels, gives the same orders as you and knows only what it has seen.

| | |
| --- | --- |
| ![A Consortium base with solar fields, a gas plant, factories and two Switchyards](docs/images/base.jpg) | ![An Assembly base with a wind turbine and small Grid Nodes](docs/images/assembly.jpg) |
| A Consortium base after eight minutes | An Assembly base: wind turbine and small Grid Nodes |
| ![The power view with cables between the buildings](docs/images/power.jpg) | ![An oil outpost outside the base, with a tanker and Haulers beside it](docs/images/gas.jpg) |
| The power view: cables, supply and use | An oil outpost outside the base |
| ![The start screen with the Dutch town: a church at the end of a canal, tall houses on both sides and a windmill](docs/images/start-netherlands.jpg) | ![A Dutch town in the match: brick houses along a straight canal with a white drawbridge](docs/images/netherlands.jpg) |
| The second map: swipe Italy away | The Netherlands: canals, bridges and small towns |

## How to play

Open **[the game](https://richardkfm.github.io/Sungrid-2035/)** in a browser with WebGL 2, which current browsers have. It is made for a computer with a mouse and keyboard, and can be played by touch on a phone. If it runs slowly, set "Picture" under "Settings" on the start screen to "Low".

### One player: against the computer

| The start screen | A new match |
| --- | --- |
| ![The start screen: a printed Italian hill town in front of the sun, arrows below it to change the map, and New match, Play online, How to play and Settings](docs/images/start.jpg) | ![A new match: two posters to choose the faction, the opponent and the match options below](docs/images/new-match.jpg) |

1. **Choose the map.** Swipe the town on the start screen away, or press the arrows below it: Italy or the Netherlands. Then press "New match".
2. **Choose who you lead.** For a first match, take the Consortium. The computer leads the other faction.
3. **Choose the opponent:** Easy, Normal or Hard. Take Easy for your first match.
4. **Change the match options** beside it if you like: the map, game speed, whether there are nights, starting Credits, and whether a Grid Lockdown wins. Online, the one who opens the game chooses them.
5. **Press "Start match".** `Esc` pauses at any time.

**Italy** has hills, groves and cliffs. **The Netherlands** is flat and a quarter wider: canals stop everything on the ground and are crossed on bridges, where nothing can be built. Only infantry gets between the houses of the towns. Drones fly over all of it. There is no oil, so a Gas Plant lives on a Fracking Site on a gas source, which works like the Oil Outpost in Italy.

You begin with a Headquarters, a hub for the cables, a Solar Field, a Salvage Yard and a few units. A guide in the corner of the screen leads you to a win without attacking anybody:

1. **Build a second Solar Field.** Click it in the build panel, then click a place near your base. A line shows the cable that will connect it.
2. **Train two more Haulers,** so that you have four. They collect scrap by themselves, and scrap is your first income.
3. **Protect your grid** with three Gun Turrets on the side towards the middle of the map, where attacks come from. They need a Barracks, and 6 MW each.
4. **Add another hub:** a second Switchyard, or a third Grid Node. Then one lost building does not black out the base.
5. **Grow to four Solar Fields and eight Gun Turrets.**
6. **Build ten Battery Halls and six Solar Fields.** The charge of six full halls is enough for a Grid Lockdown, but more halls get there sooner. Speed is your best protection: later the enemy has weapons that reach further than your turrets.
7. **Sell surplus power.** Send a unit to a yellow diamond on the map and build a Grid Link there. Put spare Credits into more Gun Turrets, as long as there is power for them.
8. **Hold the charge** for 150 seconds, and you win.

Every match opens on the town from the start screen, and the camera flies from there to your base. Nobody plays until it has arrived. Any click, key or touch skips the flight.

Repair what is damaged and replace what you lose. The guide reminds you of both. In simulated matches against the Normal computer, a player who acted only every 15 seconds won 19 of 20 this way.

"Turn off" on the guide hides it. "Guide" in the settings, on the start screen or in the pause menu, turns it on and off at any time.

![Placing a Solar Field: a yellow line shows its cable to the Switchyard](docs/images/place.jpg)

### One against one: with a friend

You need no account and install nothing. Each of you opens the game on their own device.

| Invite | Get ready |
| --- | --- |
| ![The invite screen with a link to copy and a code](docs/images/online-invite.jpg) | ![The lobby with both players, one of them ready](docs/images/online-ready.jpg) |

1. **Open a game.** Press "Play online", enter your name and press "Open a game".
2. **Invite your friend.** Press "Copy link" and send it. Leave the page open, because the invite works only as long as it is.
3. **Your friend joins.** They open the link and press "Join game". Or they press "Play online" on the start screen and type in the six-letter code.
4. **Each of you chooses a faction.** Both may take the same one.
5. **Both press "Ready".** The match starts, and chance decides who begins in which corner.

Good to know:

- An online match cannot be paused. It goes on while you have the menu open.
- If the connection breaks, the match waits and goes on when it is back. After a minute you can choose to end it without a result. Leaving on purpose loses the match.
- The two browsers connect directly, so the other player can see your internet address. Play with people you know. The public [PeerJS](https://peerjs.com) service introduces the browsers to each other and relays when a network allows nothing else.

### Winning

- **Grid Lockdown:** charge as much as six full Battery Halls hold, and keep it for 150 seconds. More halls get there sooner. The enemy is warned from half charge on and will come for them, so protect them well.
- **Destruction:** a side also loses when all its buildings that make units are gone. These are the Headquarters, Barracks, Vehicle Works, Drone Pads and Swarm Hangars.

The game is mainly about the first one: the better grid wins. The computer decides for itself: about one time in three it stays at home and charges instead of attacking.

Fighting leaves something behind for the side that holds the ground. A destroyed vehicle leaves 40% of its price as a wreck, a building 50%. Select Haulers and right click or tap the wreck to fetch it. They load three times as much there as at a scrap pile and then clear the wrecks around it.

### Selling power

![A Grid Link on a connection point outside the base](docs/images/grid-link.jpg)

- Two connection points to the national grid lie outside the bases. They are yellow diamonds on the map. Send a unit there and build a **Grid Link** on one, 1,000 Credits, one per player.
- It sells up to 60 MW of power that you do not use. Your batteries fill first, and only the rest is sold. Press `M`, or use the power view, to sell first instead.
- That is the choice: a full battery brings you closer to a Grid Lockdown, sold power pays for more buildings and their protection.
- A MW brings 5 Credits a minute in full sun and up to 10 under clouds or at night. The price is the same for both players and falls the more they sell together.
- Stored power cannot be sold, and nobody can buy power in a shortage. The link stands alone out there, and the computer raids it on Normal and Hard, so guard it.

### Keeping the power on

![Clouds cut the solar supply: the scale shows 24 MW missing, and the Vehicle Works has no power](docs/images/shortage.jpg)

- Watch the line at the top. It says how much power you have to spare or are missing. The bar beside it fills with what your buildings need, up to everything you make. The circle fills with the charge for a Grid Lockdown, and beside it is the frequency. Red means that something is about to be switched off, or already is.
- Press `G` for the power view. The map turns dark violet, and light runs along the cables. It shows what each building supplies or uses, what is stored, and how the frequency has changed.
- When a hub is destroyed, the power view shows where it stood, what is dark and what still runs. "Rebuild the hub" puts a new one in the same place.
- Build a second hub early, so that one lost building does not black out the whole base.
- The game announces clouds 45 seconds ahead. Batteries, hydrogen or gas carry you through them, and through the night.
- Defences need power too. A Gun Turret takes 6 MW, so eight of them use a little more than one Solar Field gives in full sun. Without power, or where no cable reaches, it shoots at 40% speed. A Laser takes 12 MW, reaches further and is useless in a blackout.

### Day and night

![The base at night: lit windows and yards, green charge lights on the Battery Halls, and headlights in the dark](docs/images/night.jpg)

- A match starts by day. After five minutes the sun goes down, and two and a half minutes later it is day again, over and over. The game announces the dusk 30 seconds ahead. You can switch nights off in the match options.
- Solar Fields give nothing in the dark. Wind Turbines, gas and hydrogen carry on, and a full Battery Hall covers what is missing.
- Units and buildings see about two thirds as far. A Sensor Mast with power sees as far as by day.
- Vehicles drive with headlights, so a moving one is seen as far as by day. Parked vehicles, soldiers and drones are not. Shots and explosions are seen from far away, too.
- A building without power is dark, and you can see it from above.

### The two factions

Choose yours when you set up a match. The computer leads the other one. Online, each player chooses in the lobby. Both share most units and buildings, and differ in these:

| | Consortium | Assembly |
| --- | --- | --- |
| Hub | **Switchyard:** reaches 60 m, sturdy, 500 Credits. Two hold a base | **Grid Node:** reaches 35 m, fragile, 200 Credits. Set several in a ring |
| Clouds | **Hydrogen Plant:** a very large store for long cloudy spells and for the night | **Wind Turbine:** 12 MW in clear weather, 20 MW under clouds. Cheap and easy to destroy |
| Advanced, with a Data Centre | **Rail Tank:** the longest gun, slow and expensive, 1,200 Credits | **Swarm Truck:** six drones at a time from far away, 600 Credits |
| Against buildings from the air | **Drone Pad** with Strike Drones | None. The Swarm Truck does this work |
| Against armour and buildings | **Hybrid Tank:** heavy armour, 800 Credits. Wins head on | **Raider:** four missiles on a fast car, 550 Credits. Reaches further, but has a thin skin and is helpless against infantry |

### The Data Centre

- It comes after the Vehicle Works, costs 1,200 Credits and needs 24 MW. You can have one.
- The Consortium can add a **Swarm Hangar** after it, 700 Credits and 8 MW, which builds and reloads Swarms.
- While it has power, the Vehicle Works builds the advanced unit of your faction, and it earns 140 Credits a minute.
- Without power, or when it is destroyed, no advanced units can be built, and those you have shoot half as often. So it is the first thing to protect, also from a blackout.
- It runs one of two programmes, and you can switch in its panel. **Command** prepares a cyber attack in three minutes: for 300 Credits it switches off one enemy building you have seen for 20 seconds, or for 10 when the enemy has a running Data Centre. Hubs and the Headquarters are out of reach. **Forecast** shows clouds 90 seconds ahead instead of 45.
- Against swarms, combine Lasers with a Jammer. Neither stops them alone.

A **Sensor Mast** sees 90 m far for 500 Credits and 3 MW. It warns of attacks and shows targets to weapons that reach further than their crew sees.

### Units

| Unit | Good for |
| --- | --- |
| Rifle Squad | Cheap, strong against infantry |
| Missile Team | Stops tanks and drones, helpless against infantry |
| Engineer | Repairs buildings and vehicles for free, puts out burning wells |
| Scout Buggy | Fast eyes, hunts Haulers and infantry |
| Wheeled Carrier | Fast autocannon against infantry and light vehicles, can hit drones |
| Hybrid Tank | Consortium only. Breaks armour and buildings |
| Raider | Assembly only. Fast, hits armour and buildings from afar, helpless against infantry |
| Strike Drone | Consortium only. Flies over everything and hits one building hard, then reloads at its pad |
| Jammer | Hits all enemy drones within 32 m at once, nothing on the ground |
| Rail Tank | Consortium only, needs a Data Centre. Reaches 42 m, further than any turret, once another unit shows it the target. Infantry beats it |
| Swarm | Consortium only, needs a Swarm Hangar and a running Data Centre. Twelve small drones that fight as one against anything on the ground, best against light vehicles, and fly home to reload |
| Swarm Truck | Assembly only, needs a Data Centre. Launches six drones up to 55 m far, each flies once. Weak when somebody gets close |
| Battery Truck | Assembly only. Parked beside your buildings it joins their grid: up to 12 MW for 75 seconds when power is short, then it recharges from surplus |
| Hauler | Collects scrap for Credits |

### Controls

On a computer, map and cards are in a sidebar on the right. The setting "Build menu" moves them into the corners. Sound, voices and music each have their own volume in the settings.

| Input | What it does |
| --- | --- |
| Left click, drag | Select. Double click takes all of that type on screen, `Shift` adds |
| Right click | Move, attack, collect scrap, repair, or set a gathering point. With `Alt`, only move |
| `A`, then click | Attack-move: fight everything on the way |
| `S` | Stop |
| `B`, `V` | Build panel, train panel. The letters on the cards order them |
| `G` | Power view |
| `M` | Surplus power: batteries first, or market first. Needs a Grid Link |
| `K`, `L` | Repair, sell: click your buildings one after another. Right click ends it |
| `Ctrl` + `A` | All fighters on screen. Again: all of them |
| `N` | All units of the selected type on screen. Again: on the whole map |
| `Ctrl` + `1` to `9` | Save a group (`Shift` works too). The number selects it, twice or with `Alt` jumps to it |
| Tap `Space`, `H`, `Home` | Jump to the last alert, to your base, to the selected units |
| `Shift` + `F1` to `F4` | Save a camera place. `F1` to `F4` jump to it |
| Hold the right button and move | Scroll that way, faster the further you move the mouse |
| Hold `Space` and move the mouse | Pull the map along, with or without a mouse button |
| Arrows, screen edge | Move the camera. The mouse wheel zooms, and close to the ground the view gets flatter; comma, full stop or the middle button turn it |
| `Esc` | Cancel, or open the menu |

On a phone, map and buttons are at the bottom:

| | | |
| --- | --- | --- |
| ![The start screen on a phone](docs/images/phone-start.jpg) | ![A base on a phone](docs/images/phone-match.jpg) | ![The build cards on a phone](docs/images/phone-build.jpg) |

| Input | What it does |
| --- | --- |
| Tap | Select. With units selected: move, attack, collect scrap or repair |
| Drag, pinch | Move the map, zoom |
| Hold, then drag | Draw a frame around units |
| Build | Tap a card, then "Build". Move the building with your finger, then "Build here" |
| Army | Select the fighters on screen. Again: all of them |

## Roadmap

The game is an early version, and its name is a working title. Values and balance still change. The next steps have an order but no dates.

**Playable today**

- Two factions, the Consortium and the Assembly, each with buildings and units of its own
- Base building, combat, weather, day and night, fog of war and Grid Lockdown
- Two maps: the hills of Italy, and the Netherlands with straight canals, bridges and small brick towns
- A Data Centre with advanced units for each faction, among them drone swarms, and a Jammer against them. It also prepares cyber attacks or forecasts clouds
- An energy market: sell surplus power or bank it for a Grid Lockdown
- Three computer opponents
- A match against the computer is saved in your browser, so you can leave and continue it later
- Units that answer, an announcer, and techno that follows the match: it grows with your base, gets harder in a fight and sinks with the grid frequency
- Online matches, one against one

**Next: the last unit of the Assembly**

- The Mobile Rig. Until then the Assembly uses the Laser and Oil Outpost as the Consortium does

**After that: new countries**

- France, with its own landscape
- Buildings of their own for each country

**Later**

- Online matches with 3 and 4 players
- Final art

**Ideas, not decided**

- Carriers that transport infantry
- Shadows that move with the time of day

Found a bug or have an idea? [Open an issue](https://github.com/richardkfm/Sungrid-2035/issues).

## For developers

The game is written in TypeScript with [Three.js](https://threejs.org). You need Node 22.18 or newer.

```sh
npm install
npm run dev        # then open the page it prints
npm run check      # types, tests and build
npm run test:e2e   # plays in a real browser, needs `npx playwright install chromium` once
node scripts/duel.ts 4 normal hard 1   # 4 matches between two computer players, from seed 1
node scripts/duel.ts 4 normal normal 1 assembly consortium netherlands   # the same with factions and a map
```

Add these to the address when testing:

- `?stats` shows frames per second, draw calls and triangles, like "Frame rate" in the settings
- `?seed=7` repeats the same match conditions
- `?speed=5` runs the match faster, up to 20

To try online play alone, run `npx peerjs --host 127.0.0.1 --port 9417` beside `npm run dev` and add `?exchange=9417` to the address. The invite link then works in a second window.

[CLAUDE.md](CLAUDE.md) holds the rules for working in this repository and the known gaps.

### Where things are

| Folder | What it holds |
| --- | --- |
| `data/` | All values: factions, units, buildings, match rules, computer levels |
| `src/sim/` | The simulation: whole numbers only, 10 steps per second |
| `src/ai/` | The computer opponent. Sees only what a player sees |
| `src/data/` | Loads and checks the JSON files |
| `src/net/` | Online matches: invite, lobby, and keeping both computers in step |
| `src/app/` | Joins the parts. The simulation runs in a Web Worker |
| `src/render/`, `src/ui/` | Picture and interface |
| `public/game/` | The models and the two maps |
| `public/art-scene/` | The interactive 3D scene from the concept |
| `public/media/`, `docs/images/` | The video and pictures on this page |
| `public/game/voices/` | What units and the announcer say, spoken by the open speech model [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M) (Apache 2.0). All other sounds and the music are made live in the browser |
| `tools/` | Scripts that generate the models, the maps, the voices, the logo with its icons, and the printed pictures in the menus |
| `tests/replays/` | Recorded matches that every change is compared with |

## Credits

The music, "Signal from the Ground", is a homage to "Abandoned" from *Signals, Vol. II* by [Jameson Nathan Jones](https://jamesonnathanjones.bandcamp.com). It was written for this game: no recording, melody or chord sequence was taken from his work, and he had no part in it. The start screen plays it as a recording, and matches play it live, so that it follows your base, your fights and your grid.

## Licence

No licence has been chosen yet. You are welcome to play and to read the code. Please ask before you reuse any of it.
