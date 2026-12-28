# DECISIONS

Choices made without asking, because the brief says to choose what makes the game more fun and write it down.

## Scope
- **One track, polished.** Aurora Ridge and Smoking Summit are left out. The brief prefers one brilliant track to three average ones, and the account's usage limit stopped all work for four of the ten hours. Nothing in the game mentions the missing tracks. Grand Prix needs more than one track, so it does not appear in the menu.
- **Six side routes** instead of five: the cracked ice wall that an explosion opens is a route of its own.
- **Unlocks are tiny**, as asked: ushanka (finish 3 races), balanced yuzu (win a race), hot tub (three different side routes, or top 3 on Normal). Everything else is open from the start.

## Technology
- **Shared simulation core.** All race logic (`src/sim`) has no Three.js or browser dependency, so the same code runs in the game and in fast races without graphics. Fixed 120 steps per second, drawn with interpolation.
- **Six public servers for pairing, used at the same time.** They only introduce the two devices to each other, then the game runs directly between tablet and phone. At first this was the PeerJS server alone. On the first day online that server accepted connections but passed no messages on, so no phone could pair. Now every message also goes through five independent Nostr relays, and any single one is enough. Relays are readable by anyone, so the messages are encrypted with a key made from the room code. A four-character code keeps out curious readers, not a determined attacker, and there is nothing private in them beyond network addresses.
- **WebGL2, not WebGPU**, as the brief prefers reliability.
- **Images are WebP, not GPU-compressed (KTX2).** The transcoder would add a download, a worker and a new way to fail, and texture memory stays under the budget without it (figures in `PROGRESS.md`).
- **Reflections come from the finished picture itself.** Ice and hot water mark their pixels, and the last pass follows the mirrored line of sight through the depth buffer. No extra draw calls, and only pixels with ice cost anything. What is outside the screen cannot be mirrored. On Low quality it is off.
- **Dynamic resolution** draws at most a capped share of the tablet's 2800 x 1752 pixels and adjusts to the measured frame time.

## Look
- **Own models from Blender scripts** (`tools/blender/`), through the `bpy` Python package in a temporary folder. No suitable capybara with a clear licence was found, so capybaras, sleds, items, hats, scarves, yeti and village are all made for this game. `tools/fx/pack.py` still names a helper script (`sprites.py`) that was only in the temporary folder; the finished pictures it made are in `public/textures/fx`.
- **Capybaras share one body** and are bent into eight characters by smooth functions, so every hat and scarf fits all of them.
- **The finish crowd is one simplified, baked model drawn as copies**, with plain capsules for the shadows. That gives full stands for a handful of draw calls.
- **Sunset over the last quarter** of the mountain, so the lantern-lit village has a mood of its own.

## Play
- **The avalanche gets a 1.1 second look back, in mid-air.** It breaks loose while the player flies over the frozen waterfall, so looking back costs no steering. Without it nobody would ever see the avalanche. Three critics disliked the earlier version, which took the controls away on the road.
- **The avalanche carries you along** instead of stopping you, because no hit may make the player stand still.
- **The yeti runs beside the sled**, not between the camera and the sled, where it filled the whole screen.
- **Rivals stay closer to the player.** Catch-up help is small (today's numbers: see "Only some rivals have a favourite place" below). Before that change the player was often alone on the mountain.
- **No "Final stretch!" board, no place names, no rival heads at the bottom edge.** The brief says position, item, route line, time, speed and rocket warning, "nothing else". The final stretch is told by the faster music, which starts earlier. The one exception is the short "Avalanche!" call, because it explains why the camera looks back.

- **The course rolls.** 28 crests and dips were added late, after critics called it flat. The height at every jump and side route stayed the same, so nothing else had to change.
- **An avalanche gallery** (a wooden roof over the road) stands in the avalanche section, as on real mountain roads. It gives the run a landmark and a moment of cover.
- **The avalanche has its own blue warning** at the bottom of the screen. The brief lists only the rocket warning there, but the danger comes from behind and could not be seen otherwise.
- **Rivals take their places by race order.** If the player is last with nobody in sight, the nearest ones wait a little. That way there is always somebody to catch.
- **Braking is a small show**: heels in the snow, a wave of powder and a coarse scraping sound, so the button is never mistaken for a fault.
- **The avalanche runs at its own pace** (about 115 km/h) and hurries only when it falls far behind. A clean run keeps it some 30 metres away, a crash lets it catch up. Being swallowed costs about two seconds, never the race. Earlier it simply copied the player's speed and was no threat.
- **Every rival has its own place around the player** (some a little ahead, some behind) that slowly drifts, so somebody is nearly always within reach.
- **Blue dye lines and red and blue safety nets** mark the road, as on a real downhill course. White snow against white snow was hard to read.
- **Cheering capybaras look at the camera with half-open eyes** that close now and then, and their mouths stay nearly shut. An open, shouting mouth was tried and dropped: they are supposed to stay completely calm.
- **Tight hairpins, narrow spots and slaloms** came late, after a critic could drive the whole course without braking. Total bend angles stayed the same, so the rest of the course did not move.
- **The computer drivers follow the line with the least bending**, not the shortest one, which cut corners to a radius nobody could drive.
- **A piste machine works on the road** below the lake. It is slow, loud, has a beacon, and always leaves more than half the road free.
- **Computer drivers predict their slide.** They work out where the sled will be when it reaches a rock, pick one side and keep it. Before that they steered for a point ahead and slid into rocks at hairpin exits.
- **No rock stands at the exit of a hairpin** on the side where every sled slides out. Sleds that still meet a rock are led around it and never stop dead.
- **The avalanche lets go after about two seconds**, then falls back for a moment. Otherwise a slow sled would stay in the white for seven seconds.
- **The camera stays inside tunnels.** When a sled scrapes along the wall, the camera is held a metre away from the rock.
- **The brake always wins over a boost**, so the button never seems broken.
- **Tree edges use alpha-to-coverage** instead of hard cut-outs. It uses the smoothing samples that are paid for anyway.
- **Rivals keep their places closer around the player.** Each has a wished place, from a little ahead to a little behind. Stronger help works only out of sight, and over the last third the places move back, so the end of the race is earned.
- **The avalanche is one soft cloud wall.** Its clouds are sorted from back to front and blended. Hard edges looked like paper cut-outs.
- **The half-pipe mirrors only things that stand on the ice.** A flat mirror cannot follow a curved wall and showed a straight edge.
- **Poles and trees close to the camera fade out**, so nothing blocks the view of the player.
- **Thrown snow takes on the colour of the drift charge.** Glowing sparks alone cannot be seen on a white slope.
- **Straw bales in the village are soft.** They cost a little speed but never break a drift.
- **Snow clouds are computed as volumes and stored as pictures** lit from three sides. Real volumetric clouds would be too slow for the tablet.
- **Two rivals chase whoever leads.** Without it the last third was empty as soon as the player drove well. They are at most 4.5 % quicker, only until they are about nine metres behind, and they lose that help the moment they pass.
- **Characters have their own pace.** Bruno (rams a lot) and Olga (careful, few side routes) almost never won. Their pace is now 1.5 and 3 % higher, that of the daredevils a little lower.
- **Banked bends pull gently.** The bank looked steep but felt flat. The pull only works across the road, so nobody gains speed from it.
- **Drift clouds stay almost white.** The cloud is almost white, the sparks at the runners show the charge. A strongly coloured cloud hid the sled.

- **The thumb may roll between buttons.** Sliding from DRIFT onto the item or the brake presses that button too, so no thumb has to be lifted. The three buttons and their places stay as the brief describes them.
- **The launcher follows the shot.** The barrel points along the flight path, forwards or backwards, so you can see where it goes.
- **Music changes with the place.** Two extra layers over the same chords for ice and village. They share the bar lines of the race theme, so they never sound switched on.
- **The nearest nine spectators per pose get real fur,** the rest a painted one. Costs under 60,000 triangles, only at the finish.
- **The avalanche takes two seconds, not the race.** Being caught costs time but always ends with a burst back onto the road, near its middle.
- **The third drift level comes after 2.5 s.** It was so late that many good drivers never saw it.
- **Mine boards are built in the game, not in the model.** Ready-made straight wall pieces left gaps in every bend.
- **Ice blocks beside the jumps are only for the eye.** They stand hardly above the snow and never stop a sled.
- **The last bend is a drift.** The village has one bend of 39 m radius between the houses, right before the show jump. Straw bales lie on its outside. The last boost of the race is earned there.
- **The camera rises half a metre while a rival is hidden behind the driver.** Otherwise the one you want to hit is the one you cannot see.
- **Rivals keep waiting for slow players in the first half.** One critic wanted less of it. Measured with less, a slower player had nobody near for a third to half of the race.

## Sources
- **Kenney.nl refuses automated downloads**, so it is not used. See `BLOCKED.md`.
- **Drift radius follows the road.** Most bends have a radius of 50 to 125 m, the hairpins about 25 m. A drift with the stick in the middle now runs at about 40 to 50 m, steered out at more than 100 m, steered in as tight as before. So the stick is free in both directions.
- **Shadows come from stand-ins.** Road, land and poles throw their shadow through coarse copies that only the shadow map sees. The wide shadow map only holds land; trees and sleds cast within the sharp one (128 m).
- **Clouds fade against the real slope, nets fade next to the camera, the driver stays visible inside the avalanche.** Being caught must read as "I am in it", not as a white screen.
- **Avalanche run with bends.** It was almost straight. Four sweeping bends keep it fast, but now you drift with the avalanche behind you. The heading at the end is unchanged, so the village did not move.
- **On Hard nobody waits for you.** The rivals' favourite places no longer move back towards the finish on Hard; on Easy and Normal a little less than before.
- **The ice cave is long and fast.** 412 m with real bends, but clean blue ice that carries the sled. Done well it gains about 2.4 s.
- **Only some rivals have a favourite place near the player.** The others race for themselves and are only slowed or helped beyond 55 m: helped by 6 % at most, slowed by 7.5 % at most on Normal (Easy 8.8 %, Hard 6.3 %). Your place at the finish depends on your driving.
- **Lamp light in tunnels is baked into the walls.** Real lamps would cost too much on the tablet, and there would be too many of them.
- **Each capybara has its own coat pattern**, so you can tell them apart from behind at speed.
- **A resting finger throws the item forward.** After 0.16 s without sliding down there is nothing left to wait for.
- **The first drift level does not dip the music.** It happens every few seconds, and the pumping would be tiring.
- **Speed blur in its own half-size pass.** Costs one more small full-screen pass, but gives smooth streaks instead of noise.
- **True places on the route line.** Heads may overlap a little; a wrong place would be worse.
- **Faces stay calm.** A critic asked for strain and joy; the brief wants the same calm face throughout. So a boost flutters the cheeks, a trick gives a blissful half-closed look, nothing more.
- **Sleds differ for real, but no one is best.** Top speeds lie within 2.1 %, paid back through acceleration (0.84 to 1.30), handling (0.93 to 1.09) and how fast a drift charges (0.86 to 1.16). In 900 simulated races every sled wins 14 to 19 %. Before, top speeds were almost equal and the choice hardly mattered.
- **Hairpins of different size.** Five with the same radius felt copied. Now 20 to 28 m and one that opens, so each asks for a different drift.
- **Mirror only on roads that are ice from edge to edge.** Small ice patches in snow showed broken bits of reflection; blue ice alone reads better there.
- **Longer ice cave and mine.** They are the big side routes; about 450 m each makes them a place, not a corridor, and driven well they gain 2.5 to 3 s on Hard.
- **Signature sounds instead of more voices.** Three clips of their own per capybara tell them apart better than one shared set at different pitch.
- **A slope always wins.** A sled that faces uphill is turned back downhill by gravity, for the player and for rivals; after 7 seconds without headway everyone is put back on the road. Before, a rival could circle against a rock for two minutes.
- **The camera looks a little into the bend** (up to about 14 degrees). More made the picture swim, less hid the way ahead.
- **Tricks stay random.** A critic wanted the stick to choose the trick, but the brief asks for one button with a random animation. So the trick is a surprise and never the same twice in a row, only the direction of the spin follows the stick.
- **Sleds made to measure.** Big capybaras get a sled up to 14 % wider. That part is looks only.
- **Level floor in the mine.** Rails and timber frames stand level, so the banked floor was wrong and swallowed half the sleepers.
- **The finale is the fastest part.** On the village street everybody rides 17 % faster (rising over the first 70 metres). Lap times drop by about a second, the finish feels like one.
- **The joystick keeps its fixed centre.** A critic wanted the place where the thumb lands to count as neutral. The brief says the base stays in one place and never jumps to the thumb, so steering is always measured from the painted centre.
- **Hats without a head.** In the dressing room hats, goggles and scarves are shown alone. On a brown head they were hard to tell apart.
- **Two sets of tunes, one band.** Drums, bass, chords and the layers for first place, ice, village and avalanche are shared; only the melody layer changes from race to race. Doubling everything would have cost 7 MB more. My own limit for the sound files went from 17 to 19 MB (now 18.0).
- **Landmarks are only for the eye.** The plane, the hut and the ice arch have no collision and stand outside the road, so they change nothing in the race.
- **Sleds collide by their real size.** Contact uses the length and width of each sled and the way it points, with 5 cm of air. Checked over 900 races: every sled wins between 15 and 19 %.
- **Real snow only up close.** A tree with modelled snow costs about 12,000 triangles, so only trees within 21 metres get it (not on Low). Further away the flat version looks the same.
- **One paw aims, one steers.** With a launcher on the shoulder the right paw holds its grip and the left keeps the rein, also in a drift.
- **Portraits show favourite clothes.** The cards show each capybara in its own outfit, the big model wears what the player has chosen. A small face with the player's hat on the card looked like a head without a body.
- **No spectators in the avalanche zone.** Bales, barrels and flags only: nobody would stand there.
- **Two landmarks over the road.** A mine trestle at 3000 m and a rock arch at 3143 m break up the plain middle of the race. They have no collision, and no flag strings hang near them.
- **Evening starts earlier.** The light turns warm from a little over half way, so the second half looks different from the first.
- **Zigzag drifts charge at half speed on a straight.** Only if the other drift ended less than 1.3 seconds before. Real bends are not affected.
- **The camera keeps out of rock.** On the open road it stays a little inside the visible wall, even when the sled hugs it.
- **A thumb roll stays a forward throw.** A critic wanted drift, item and back in one roll to throw backwards. The thumb makes that movement by accident, so backwards stays a clear swipe down, as the brief says.
- **Nothing solid-looking stands on the road without collision.** Stations became a gate the road runs under, walls stand along the edge. A test tool checks it.
- **Snow slabs fall from a rim you can see.** They wait there for the whole race, so an attentive player can expect them.
- **Longer air, bigger boost.** A trick pays by the time in the air: short hops little, the canyon and the waterfall a lot. One button and random tricks stay as the brief wants, the choice is which jump to take.
- **A close rival becomes see-through as a whole.** Anything that covers the player fades evenly. A dot pattern looked broken, and hiding it would be unfair because it can still be hit.
- **Ice breaks, snow flies.** On ice an explosion leaves cracks and splinters, in snow a crater. A snow crater on a lake looked wrong.
- **A rescue is a crane hook, not a floating sled.** Cable, pulley and four slings make clear at a glance that somebody is helping; it still takes under 2 seconds.
- **Things right in front of the camera turn see-through** (trees as a whole, snow blocks, rivals). They fade away completely now; a lasting ghost of a tree looked broken.
- **A frozen bay with a ship and a hollow giant tree** instead of more trees: every part of the track should have one thing you remember. They use the existing textures, so they cost no texture memory. The road through the tree is narrower (6.6 m to each side); the simulations showed no extra falls.

- **Rails want balance.** The sled tips to one side by itself and the stick holds it upright. Without that the cable and the mine were free time; now they pay about 2 seconds ridden well and cost 1 to 2 ridden badly. Steering help on Easy holds the sled upright.
- **Rivals may fall behind a clearly faster player.** Help for the pursuers went from 8.5 % to 5 % and now builds up over 16 m instead of 7. A faster player should win by a gap you can feel; the race still stays close for equal riders.
- **The avalanche shows the road again before it gives the speed back.** The white-out is the fun part, driving blind at 90 km/h is not.
- **During the look back the stick stays the player's.** Only while it rests does the sled hold the road by itself.
- **Second wind for the pursuers.** If the player leads with nobody within 10 m for 6 seconds, the two best rivals make fewer mistakes and ride up to 10 % faster while they are more than 10 to 22 m back, and keep their rockets for the player. It stops as soon as they are close. In 24 simulated races a clearly faster player still wins as often as before, but rides alone much less.
- **Steering answers faster (45 ms).** The drift, the grip and the 8 % dead zone did not change.
- **Landmarks are made from the capybara itself.** The snow figure, the ice figure and the totem heads use the same sculpted shape as the racers, so they fit the style, are our own work and need no new textures.
- **Rivals are faster by nature and wait, instead of slower and pulled along.** Same difficulty, but they are in the picture: on Normal seven favourite places from 28 m ahead to 9 m behind you, which fall back by 46 m over the last third so that good driving wins. All help together stays below 12 %.
- **One misfortune at a time.** The avalanche does not bury a sled that was just hit, and a buried sled cannot be hit. Two penalties in a row felt unfair and cost more than the 2.5 seconds a single hit may cost.
- **Rivals wait for a slow player, but only in the first half.** Two critics disagreed with each other's result, so it was measured: without any waiting a slow player rides alone in last place for up to two minutes; with waiting all the way driving well hardly paid. Now the help fades by half between 55 % and 85 % of the way on Normal: company early, a real race at the end (average place 7.4 at 88 % pace, 3.9 at 100 %, 2.4 at 105 %).
- **Steering help is worked out from the raw stick in every step.** It must feel the same at 30, 60 and 120 pictures a second.
- **Places change only with a lead of 2 m.** Side by side the number used to flicker with a sound each time. On the last 40 m every centimetre counts.
