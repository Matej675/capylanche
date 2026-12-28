# Capylanche

A 3D arcade race for the tablet: capybaras on sleds, from the summit of Thunder Peak down to the village. **The tablet is the screen, the phone is the controller.** Scan the code on the tablet with the phone and race.

**Just want to play it? Read [FINISH.md](FINISH.md).** It explains every tap and needs no computer.

## What is in it
- One long downhill track with seven sections, six side routes, an avalanche, falling snow slabs, breaking ice and weather that turns
- Eight capybaras, six sleds, seven hat and four scarf choices, eight colours
- Eight items, from a cup of mate to a real rocket launcher
- Seven rivals with their own driving styles, three difficulties
- Quick race, time trial against your own best run, a short playable lesson
- Music and sound that follow the race

## Controls (on the phone, held sideways)
| Control | In a race | In the menus |
|---|---|---|
| Joystick, left thumb | Steer | Move the selection |
| Big button | Hold with the stick to a side: drift. Let go: boost. In the air: trick | Confirm |
| Button above it | Use the item. Swipe down: use it backwards | Back |
| Small button | Brake | |
| Top corner | Pause | |

On the ski lift cable and on the mine rails the sled tips to one side by itself: steer gently against it to stay on. Pressing the big button right at the edge of a jump does a trick, and every trick gives a push on landing.

## For developers
Node 22 or newer.

```
npm ci
npm run dev          # http://127.0.0.1:5173
npm run build        # type check + production build into dist/
```

The build is fully static and uses relative paths, so it runs under any subpath. Two pages: `index.html` (tablet) and `controller.html` (phone).

| Folder | Content |
|---|---|
| `src/tuning.ts` | Every gameplay number, with comments |
| `src/sim` | The race itself: sleds, track, rivals, items, mountain events. No graphics |
| `src/game` | Connects a race to picture, sound and camera |
| `src/render` | World, capybaras, sleds, effects |
| `src/ui`, `src/stage` | Menus, HUD and the 3D scenes behind them |
| `src/net`, `src/controller` | Pairing, and the phone page |
| `src/audio` | Sound engine and list of sounds |
| `tools` | Blender, effect and sound scripts, race simulations, screenshot tools (`gallery.cjs` for races, `screens.cjs` for menus) |
| `tests` | Automated browser checks |

`docs/ARCHITECTURE.md` goes deeper. Adding `?debug=1` to the address opens a hidden panel with a frame-time graph, autopilot, any item, teleport to a section and a fixed random seed.

### Checks
```
npx tsx tools/simulate.ts 60 peak normal     # fast races without graphics
npx tsx tools/routes.ts peak hard            # what each side route gains
npx tsx tools/open.ts                        # a way down is always open
npx tsx tools/company.ts 12 normal 0.96      # how many rivals are around the player
npx tsx tools/bends.ts                       # length and radius of every bend
NODE_PATH=$(npm root -g) node tools/cost.cjs 5000 high     # draw calls and triangles at a place on the course
NODE_PATH=$(npm root -g) node tools/memory.cjs high        # graphics memory
NODE_PATH=$(npm root -g) node tests/live-pairing.cjs # pairs through the real public servers; the other tests use a local one
NODE_PATH=$(npm root -g) node tests/pairing.cjs     # also: controller, cosmetics, menus, ghost, e2e, soak
```
The browser checks need Playwright. `e2e` starts its own server and plays the built game from a subfolder, so run `npm run build` first. All others, and the picture tools, need `npm run dev` running.

## Notes
[PROGRESS.md](PROGRESS.md) has the measurements and critique scores, [DECISIONS.md](DECISIONS.md) the choices and why, [CREDITS.md](CREDITS.md) every outside asset with its licence.
