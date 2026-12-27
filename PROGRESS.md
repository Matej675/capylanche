# PROGRESS

**Start time: 2026-12-27 01:55 UTC** (earliest end 08:55 UTC. The owner lifted the 10-hour limit at 12:44 UTC: "ignore the previous time limit, keep working until the game is fully finished, take your time to really polish it")

Current phase (18:05 UTC): second polishing stretch without a time limit. Loop 9 is worked in; loop 10 with new pictures is next. Repeat until all scores are 8 or more, then all tests again on the final build.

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
| 6 (13:21) | 7.5 | 6.5 | 7.5 | 7.5 | 7 | 8.5 | 7.5 | 8 (unheard) | 7 | race goes quiet once you fall back; avalanche shows no threat from the driver's seat; course looks flat and empty |
| 7 (14:05) | 7.3 | 6.8 | 7.6 | 7.6 | 7.0 | 8.4 | 7.8 | 7.8 (unheard) | 7.2 | avalanche is no threat and looks quilted; the course asks nothing of the driver; jagged trees, grey spray and puffs over the player up close |
| 8 (15:10) | 7.6 | 7.0 | 7.6 | 7.8 | 6.7 | 8.5 | 8.1 | 8.0 (unheard) | 7.3 | avalanche looked like paper cut-outs; often alone on a white plain; world errors (ice lumps on walls, reflection edge in the half-pipe, mine braces without a beam) |
| 9 (16:40) | 7.3 | 7.6 | 6.9 | 7.8 | 7.6 | 8.3 | 8.3 | 8.0 (unheard) | 7.5 | drift circle much tighter than the bends; ice paint and reflections with hard edges; sleds float without a visible contact shadow |

*Loop 1: five effect pictures were taken with a stuck camera (fault of the picture tool), so effects were scored provisionally.

## Known problems
- none noted

## What each loop changed
- **Loop 1:** camera looks back at the avalanche, more powder, rivals stay closer, filled stands, lanterns, spectators and bathers, capybara backs with shoulders and arms, snow sprays repainted, exact hats on all portraits.
- **Loop 2:** every cloud fades into the ground, the avalanche is one towering front that the camera frames, knitted hats keep their colour and pattern, road 10 to 15% narrower with trees, rocks, flag strings and village fences close by, a lodge closes the view after the finish, new podium view, side view of the yeti's blow, soft contact shadows, phone symbols deeper in colour.
- **Loop 3:** the avalanche stays 45-55 m behind the player and pours down both sides of the run in front of the camera, and it eats up the route line in the HUD; blue dye arrows and flags on every jump, seven more jumps and five more rocks on the main road; racers right in front of the camera dissolve; soot only in patches, red seat pad; ice shards smaller and never huge next to the camera; hard ring glows removed; half as many flag strings; rivals on the other side of the route line; lighter plate behind item pictures. Graphics memory from 488 to 327 MB.
- **Loop 4:** every rival keeps its own place around the player (somebody within reach 73-80 % of the time on Normal, alone 6 % instead of 17 %), nobody else rides the player's sled, heads of close chasers at the bottom edge; avalanche with a dark rolling edge, tumbling blocks and powder far above; three different cheers with bent arms and open mouths, winner clearly bigger, camera in the middle; neutral drift turns tighter, sideways landings wobble; empty item box small and faint; red warning edge thin; name board without seams.
- **Loop 5:** the avalanche is one rolling wall of snow with two arms down both sides (`SnowWall.ts`), powder is only its dressing; red and blue safety nets and blue dye lines on the whole course; real blue ice instead of streaks; podium with a golden cup, happy closed eyes and warm light; tunnels closed at the bottom; pale outline on item pictures, hanging harpoon rope, lighter launcher smoke, less speed blur; a trick that is not finished on landing wobbles instead of boosting; heads on the route line step aside.
- **Loop 6:** 28 crests and dips along the course (heights at jumps and side routes unchanged); a wooden avalanche gallery the road runs through; evening light breaks through at the avalanche; lumps of snow overtake the camera and a blue avalanche warning appears at the bottom edge; rivals take their places by race order and wait a little when the player is last (somebody 4-60 m ahead 81 % of the time, nobody near 2 %); heads on the route line stand in race order; DRIFT pressed just before touchdown prepares a drift instead of an unfinished trick; the yeti cut picks a side without trees; cup held in both paws, contact shadows; spectators have faces.
- **Between 6 and 7:** real reflections on ice and hot water, a visible and audible brake, bigger flames, the yeti's shadow, a larger brake button, faces in the crowd, cave mouth and sail cliff repaired.
- **Loop 7:** five hairpins with 25 m radius, three narrow spots, slaloms between ice blocks, trees and rocks, a piste machine that crawls over the road and swings its blade; rivals drive a real minimum-bending line instead of the shortest path. The avalanche has its own pace: a clean run stays about 30 m ahead, one crash brings it within a few metres, being swallowed means a white-out and about two lost seconds. Its skin, all snow spray and all smoke come from newly computed volumes (`tools/fx/billow.py`) and are lit by sun and sky. Smooth tree edges, powder and fire between camera and driver turn thin, launcher stowed while tumbling, brake beats boost, sled bars match their real speeds, sharper logo, podium faces look at the camera, steady sounds step back for important cues.
- **Loop 8:** avalanche clouds are sorted and blended softly into one rolling mass, with a dark foot and light through the crest; computer drivers keep places closer around the player (2 to 2.8 of them 4 to 50 m ahead, before 1.1 to 1.5), stronger help only out of sight; clean ice walls, half-pipe and mine roof; a failed trick costs 12 % instead of half the speed; the frozen waterfall is a wall of ice columns with icicles; explosions burst out with rays and dark smoke in the first frame; thrown snow takes on the colour of the drift charge (blue, orange, violet), which was invisible on white before; straw bales as a small slalom in the village; soft crowd figures, round snow on the hot spring rocks, podium heads turned so the eyes show. The screenshot tool now really steers the player (before, the autopilot kept overriding it; the game itself was not affected).
- **Loop 9:** the biggest find of the whole day: **sun shadows had been broken since 08:46** (commit `3d90749`: after the memory diet the shadow cameras never got their real size and covered 10 m instead of 128 m). Every critic from loop 3 on judged a world without shadows, which explains "flat" and "floating" in every report. They work again, and cheap stand-ins on their own layer now cast them (about half the draw calls of a plain shadow pass). Also: crevasses had a wall facing the wrong way and a lid of white land just below, so they looked like flat snow; now they are deep blue holes with a snow lip. Drift circles fit the bends (computer drivers now use the whole stick instead of holding full counter-steer, orange boosts doubled). Catch-up help is weaker, on Hard nothing is given away at the end. Avalanche run with sweeping bends (40, 72, 74, 52 degrees), worn paint and soft reflections on ice, runner lines under the sleds, smoke ribbons behind explosion fragments, race display gone at once on the podium, sharp shadows in the menu scenes, title hero in profile.
