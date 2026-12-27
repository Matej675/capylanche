# PROGRESS

**Start time: 2026-12-27 01:55 UTC** (earliest end 08:55 UTC. The owner lifted the 10-hour limit at 12:44 UTC: "ignore the previous time limit, keep working until the game is fully finished, take your time to really polish it")

Current phase: critique and polish loops on Thunder Peak, automated checks, finishing documents.

## State (07:30 UTC)
- The whole game is playable from the title to the podium with only the phone (`tests/e2e.cjs`, built version under a subpath).
- Track 1 complete: 7 sections, 6 side routes, avalanche and mountain events. Tracks 2 and 3 are only started if track 1 is excellent and time is left.
- All background workers are finished. The main session does the rest; an independent critic is started for each loop.

## Usage limit
The account's 5-hour limit was hit at about 02:35 UTC with seven workers running, everything stood still until 06:27 UTC. Next reset 11:00 UTC, so: at most one or two helpers at a time, short prompts, small pictures.

## Tools
- `node tools/play.cjs`, `tools/gallery.cjs`, `tools/screens.cjs`: pictures of the race, a walk through all sections, the menus (need `npm run dev`)
- `npx tsx tools/simulate.ts 60 peak normal`: fast races without graphics, `tools/routes.ts peak hard`: gain per side route
- Tests: `tests/{pairing,controller,cosmetics,e2e,soak}.cjs`, run with `NODE_PATH=$(npm root -g) node tests/<name>.cjs`

## Critique loops
| Loop | Handling | Track | Snow+ice | Capybaras | Effects | Menus | Controller | Sound | Overall | Three worst problems |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 (08:00) | 7 | 6 | 7 | 6 | 5* | 8 | 7 | 8 (unheard) | 6 | avalanche never seen; race and village feel deserted; capybara is a limbless egg from behind |
| 2 (08:20) | 7.5 | 7 | 8 | 7 | 6.5 | 8 | 8 | 8 (unheard) | 7 | avalanche clouds cut off in straight lines and too small; bobble hat turns into a bald pink skull from behind; road wide, white and empty |
| 3 (08:40) | 7.5 | 6 | 7 | 6 | 6 | 8 | 7.5 | 7.5 (unheard) | 6.5 | avalanche hardly exists in the forward view; road looks empty, jumps are white on white; racers next to the camera block the view and turn black when hit |
| 4 (08:59) | 7.5 | 7 | 7 | 6.5 | 6.5 | 8.5 | 8 | 8 (unheard) | 7 | you ride alone too often; the avalanche from the front looks like cauliflower; raised arms on the podium stretch into wings |
| 5 (09:11) | 7.5 | 7 | 7 | 7 | 6 | 8.5 | 8 | 8 (unheard) | 7 | avalanche looks like cotton balls; road empty and floor/wall hard to tell apart on ice; no joy in the faces on the podium |

*Loop 1: five effect pictures were taken with a stuck camera (fault of the picture tool), so effects were scored provisionally.

## Known problems
- none noted

## What each loop changed
- **Loop 1:** camera looks back at the avalanche, more powder, rivals stay closer, filled stands, lanterns, spectators and bathers, capybara backs with shoulders and arms, snow sprays repainted, exact hats on all portraits.
- **Loop 2:** every cloud fades into the ground, the avalanche is one towering front that the camera frames, knitted hats keep their colour and pattern, road 10 to 15% narrower with trees, rocks, flag strings and village fences close by, a lodge closes the view after the finish, new podium view, side view of the yeti's blow, soft contact shadows, phone symbols deeper in colour.
- **Loop 3:** the avalanche stays 45-55 m behind the player and pours down both sides of the run in front of the camera, and it eats up the route line in the HUD; blue dye arrows and flags on every jump, seven more jumps and five more rocks on the main road; racers right in front of the camera dissolve; soot only in patches, red seat pad; ice shards smaller and never huge next to the camera; hard ring glows removed; half as many flag strings; rivals on the other side of the route line; lighter plate behind item pictures. Graphics memory from 488 to 327 MB.
- **Loop 4:** every rival keeps its own place around the player (somebody within reach 73-80 % of the time on Normal, alone 6 % instead of 17 %), nobody else rides the player's sled, heads of close chasers at the bottom edge; avalanche with a dark rolling edge, tumbling blocks and powder far above; three different cheers with bent arms and open mouths, winner clearly bigger, camera in the middle; neutral drift turns tighter, sideways landings wobble; empty item box small and faint; red warning edge thin; name board without seams.

## State at the 10-hour limit (2026-12-27, written 12:43 UTC)
Not finished. No work was done between about 09:17 and 12:42 UTC, so the time limit (11:55 UTC) passed during the pause.
- Loop 5 is scored, but its three worst problems are **not fixed**. Done since: clearer ice, name board as one picture, lower clapping paws (the last two not looked at yet), lake route slower.
- `src/render/fx/SnowWall.ts` (one continuous rolling snow wall for the avalanche) is written but **not connected and never run**.
- Handling, track, snow and ice, capybaras, effects and overall are still below 8.
- The full end-to-end test has **no complete pass on the current build**: the last run was cut off by a 400 s limit after 9 checks, the repeat never finished. Last complete pass: 14/14 at 07:55 on an older build.
- Pairing 33/33 and controller 33/33 passed around 09:05. Soak (10 races) 15/15 and cosmetics passed around 08:40, before the later changes.
- Graphics memory in a race: 327 MB (budget 350).
