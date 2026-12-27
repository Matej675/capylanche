# CAPYLANCHE: overnight build brief

You are the whole studio: game designer, engine programmer, 3D artist, sound designer, UI designer and QA. Build a complete, polished 3D arcade racing game in which capybaras race sleds down an icy mountain. You have about 8 hours and a large token budget. The owner is asleep and cannot answer anything. The owner has **only an Android tablet and a phone**, no computer, so everything they must do has to work in a browser on those.

**The bar:** someone who picks this up should think it is a real released game, not an AI prototype. If you must choose, one brilliant track beats three average ones, and a fun sled beats any extra feature.

**Feel in one sentence:** Mario Kart's instant fun and chaos, on a steep, beautiful, dangerous mountain, with real explosives and capybaras who stay completely calm throughout.

---

## 1. Rules for working unattended (read first, they override everything else)

1. **Never ask a question or wait for an answer.** Do not use question dialogs or plan mode, and do not end a turn with "shall I continue?". When something is unclear, choose what makes the game more fun, note it in `DECISIONS.md` and carry on.
2. **Do the preflight in section 2 first.** It brings any permission problem to the surface while the owner is still awake.
3. **If an action is blocked or denied, do not repeat it and do not try to sneak around the block.** Note it in `BLOCKED.md` and reach the same goal by a different, ordinary route, or skip it. Several blocks in a row can make the session stop and wait for a human, so after one block move to clearly safe work.
4. **Avoid actions that tend to be blocked:** `sudo` or admin installs, global installs, piping a download into a shell, force push, `git reset --hard`, mass deletion, touching files outside this project folder, changing system or Claude settings, and anything needing a login, account, payment or API key.
5. **Save your work online as you go, but never publish it.** You are probably in a cloud session whose machine can be paused or replaced, and unpushed work can be lost. After every commit, do a normal push to **this session's own working branch** only. Never push to `main`, merge, force push, open the game to the public or change repo settings. Those steps belong to the owner (section 13). If a push fails, note it, keep working and try again at the next commit.
6. **No command may hang.** Use non-interactive flags (`--yes`, `CI=1`). Run dev servers in the background. Give every long command and every test a timeout. Stop only processes you started.
7. **Nothing may block progress.** If one problem takes more than 30 minutes, use a simpler solution, log it and move on. If an asset site is down, use another source or make the asset yourself.
8. **Survive usage limits.** Reaching a limit is expected. When you are running again, continue from `PROGRESS.md` as if nothing happened. If this session has a tool that sends a message back into this same session later, use it in the preflight to schedule about five short check-ins roughly 90 minutes apart, saying "Reread PROGRESS.md and continue if unfinished". Never schedule anything that starts a second session, because two sessions would overwrite each other. Cancel leftover check-ins when you finish.
9. **Survive context loss.** Keep `PROGRESS.md` current: start time, current phase, what is done, what is next, known bugs. After any context compaction, usage-limit pause or restart, reread this file and `PROGRESS.md`, then continue.
10. **Always keep a working game.** Commit after each working step. Never leave the main branch broken. If an experiment fails, return to the last good commit with a normal revert.
11. **Be honest in your notes.** Never write that something was tested if it was not. You cannot measure frame rate on the real tablet, so say so.

Use subagents for work that splits cleanly, such as sound, menus, or an independent critic. Have only one agent edit a given file at a time.

---

## 2. Preflight (first 10 minutes, while the owner is still watching)

Try each kind of action you will need, once, quickly:

- Save the current time as the start time in `PROGRESS.md`
- Check the git setup, make a first commit and push it to this session's working branch, to prove that saving works
- Schedule the check-ins from rule 8 if that tool exists
- Create the project and install npm packages
- Install a browser for Playwright, or use the installed Chrome or Edge if that fails
- Start the dev server in the background, open the page, take a screenshot and look at it
- Check whether WebGL uses a real graphics card. A cloud machine has none, so rendering will be slow: take single, well-chosen screenshots with a stopped clock, run gameplay simulations without rendering, and never judge frame rate from this machine
- Download one small CC0 file from each asset source you plan to use
- Check for Blender, or a portable copy or the `bpy` Python package that installs without admin rights
- Check for `ffmpeg`, or a local npm or Python version of it

Then print exactly: **`PREFLIGHT DONE - you can go to sleep`**, with one line on anything unavailable and what you will use instead. Continue straight away without waiting for a reply.

---

## 3. Platform and technology

- **Display:** Samsung Galaxy Tab S10+, Chrome, landscape, fullscreen. The screen is 2800 x 1752 at up to 120 Hz.
- **Controller:** a phone in the browser, held in landscape. It may be iPhone or Android, so support both. **The phone is the only way to play.** The tablet is purely the screen: do not build on-screen driving controls for it.
- **Stack:** Vite, TypeScript in strict mode, Three.js with WebGL2. Prefer reliability over experimental WebGPU.
- **Hosting:** a fully static build that works on GitHub Pages under a subpath. Use relative paths. No server of our own.
- **Connection:** WebRTC between phone and tablet, paired by QR code, plus a short room code as backup. Send steering state on an unordered, no-retransmit channel, and send button presses reliably.
- **Reference:** the owner's earlier racing game is at `https://matej675.github.io/Mario/`, with source probably at `https://github.com/matej675/Mario`. If it can be cloned without a login, clone it into a separate reference folder, read how QR pairing works and reuse the good parts. **Never modify that repo.** If it is not reachable, write pairing from scratch.
- Physics is a **custom arcade controller**, not a general rigid-body engine. Run it at a fixed timestep of 120 Hz with interpolated rendering, so it behaves the same at any frame rate.
- Put every gameplay number in one well-commented `tuning.ts`.

---

## 4. Phone controller

**No tilt steering, and no left/right buttons.** Steering is a **fixed joystick on the phone**. The tablet shows only the game and HUD, with no touch controls on it.

### Layout (phone in landscape)

- **Left thumb: fixed joystick**
  - The base stays in one place. It never jumps to where the thumb lands.
  - While racing, only left and right matter. Up and down do nothing, so nobody brakes by accident.
  - Analog: a small push is a gentle turn, a full push is a full turn
- **Right thumb:**
  - **DRIFT / JUMP**: the largest button, in the natural thumb position
  - **ITEM**: large, just above it, showing a picture of the item held. Tap to use it forward. Swipe down on it to use it backward.
  - **BRAKE**: smaller, lower and out of the way
- **Top corner:** a tiny pause button.

There is no gas button because gravity does that job. Do not add more buttons.

### Joystick details

- The touch area is clearly larger than the drawn base. Once grabbed, it keeps following the thumb even outside the circle, with the knob held at the edge.
- Dead zone about 8%, then a gentle curve: precise near the centre, full steering at about 90% of travel.
- The knob springs back when released, and steering returns to centre quickly without a snap.
- Very light smoothing only. It must not feel delayed.
- A push of roughly 30% or more sets the direction when a drift starts.

### Behaviour

- Full multi-touch: steer, drift and use an item at the same time with no lost input.
- The layout fits every common phone size, clear of notches, rounded corners and browser bars.
- React visually on the same frame as the touch. Vibrate where supported for drift levels, hits, landings and explosions, and hide the vibration setting where it is not.
- Block scrolling, zooming, text selection, long-press menus and accidental back swipes. Keep both screens awake where supported.
- In portrait, show a friendly "turn your phone" picture.
- Outside a race, the phone is the menu remote: the joystick moves the selection in all directions, with confirm and back buttons.
- The player looks at the tablet, not the phone, so controls must be easy to find by feel: large, well separated and never moving.
- If the phone disconnects, pause within a second, show "Reconnecting" with the QR code, and resume with a 3-2-1.

### Look

Simple but beautiful, and clearly from the same game: a carved-wood joystick base with an icy rim and a round frosted knob, and chunky wood and ice buttons with soft bevels, a little snow on the top edge and bold icons. No text on the main controls. Pressing a button sinks it with a small puff of snow. Accents take the colour of the chosen scarf. No clutter.

### Testing input

Support the keyboard for automated tests and debugging only. Do not show it in the game.

---

## 5. Sled handling (the most important part)

Get this fun on a plain grey test slope before making anything pretty. A single sled with no items and no rivals must already be enjoyable for five minutes.

- **Speed:** gravity pulls the sled down constantly. It should feel very fast. Displayed speed is around 90 km/h normally and 140 km/h or more when boosting.
- **Steering:** responsive and predictable, with a weighty, slidy feel. Never twitchy.
- **Drift:** press DRIFT while pushing the joystick to a side. The sled hops, swings its tail out and holds a controllable slide. Steering into the drift tightens it and steering out widens it. Holding it charges three clear levels, blue then orange then purple, with changing sparks of ice, sound and vibration. Release to get a boost that matches the level.
- **Surfaces:** packed snow is normal, powder is slower with big spray, blue ice is slippery and fast, rock scrapes and slows you.
- **Jumps:** ramps give real air time. Tap DRIFT at the lip or in the air for a trick, and landing it gives a boost. Tricks are one button with a random stylish animation. A badly angled landing causes a wobble, not a full stop.
- **Slipstream:** follow closely behind a rival for about a second to earn a boost, shown by wind lines.
- **Start boost:** press DRIFT at the right moment of the countdown.
- **Forgiving:** glancing walls slides you along them. Falling off means a quick, funny rescue within 2 seconds. No collision should make the player stand still for long.
- **Assist option:** gentle steering help, on by default at Easy, and switchable.

**Feel tools:** field of view that widens with speed, spring camera, slight camera roll, landing squash, short hit-stop on big hits, tasteful shake with an off switch, speed lines, snow spray, and wind that grows louder. Input must feel immediate: no easing that adds noticeable delay.

---

## 6. Items

Collected from floating ice-block crates on the track. Hold one item at a time. Roulette of about a second. Better catch-up items for those further back, and mostly defensive ones for the leader. Every item must be readable at a glance, sound great and be explained by its picture alone.

| Item | What it does |
|---|---|
| **RPG** | A **real rocket launcher** that appears on the capybara's shoulder. Fires a fast rocket with flame, smoke trail and light homing. A direct hit is a proper fiery explosion that launches the sled into the air. A near miss shoves it sideways. |
| **Grenade** | A **real grenade**. Thrown forward or dropped behind, it bounces down the slope, beeps, then explodes after 2 seconds with fire, smoke, debris and a shockwave. Nearby sleds go flying. |
| **Rocket boosters** | Two rockets strap onto the sled. Huge speed for 3 seconds with heavy steering and big flames. |
| **Harpoon** | Hooks the racer ahead, reels you in and slingshots you past while slowing them. |
| **Hot spring** | Drops a steaming puddle of melted ice behind you. Whoever hits it spins. |
| **Yuzu shield** | A glowing yuzu fruit orbits you and blocks one hit. Tap again to throw it. |
| **Mate** | A cup of steaming mate gives one instant speed boost. The basic common item. |
| **Yeti call** | Rare, back of the pack only. A horn sounds and a huge yeti leaps out to chase and swat the leader. The leader gets a clear warning and can escape with a well-timed drift boost or shield. |

**Important: the RPG and grenade are normal explosives with real fire, smoke, sparks and blast. They are NOT snow, ice or snowball themed.** They leave scorch marks and a shallow crater decal on the snow.

Keep it slapstick: no blood or injury. Capybaras tumble, come back smoky with singed fur, and keep the same calm face.

**Fairness:** after being hit, a racer gets about 2 seconds of protection. No single hit should cost more than about 2.5 seconds. Show a warning when a rocket is coming from behind.

---

## 7. Driver interactions

Keep these simple. They should happen naturally without new buttons.

- **Side slam:** steer into a neighbour to bump them. Heavier sleds push harder. Sparks, a thud and a wobble.
- **Slipstream and slingshot** as described above.
- **Rivalries:** each rival remembers who hit them last. They glare, get a small angry icon above the head, and are more likely to aim at that racer.
- **Reactions:** capybaras look at racers beside them, duck from rockets, and wave smugly when overtaking.
- **Chain chaos:** explosions affect everyone nearby, including the one who fired.

### Rivals

Seven computer rivals and the player, so 8 racers. They must feel like real opponents: they drift, take jumps, choose side routes, use items sensibly, bump and make believable mistakes. Give each a different driving style. Three difficulties. Catch-up help must be subtle and never obviously unfair. They follow the same physics as the player.

---

## 8. The mountain

Races run from the summit to the village at the bottom, not in laps. A race lasts roughly 2 to 3 minutes.

### Track 1: Thunder Peak (must be perfect before anything else is started)

One continuous descent with clearly different sections:

1. **Summit start:** wind, flags, a huge view, a steep opening drop
2. **Pine forest:** flowing drift corners between snowy trees
3. **Glacier:** blue ice, crevasses and a big jump over a canyon
4. **Split:** three clearly different ways down, listed below
5. **Frozen waterfall:** a banked half-pipe turn into a giant ramp
6. **Avalanche run:** the avalanche starts behind the pack and chases everybody through the last steep stretch
7. **Village finish:** lanterns, fireworks, a cheering capybara crowd in a steaming hot spring

### Side routes

Harder, but about 1.5 to 3 seconds faster when done well, and slower when done badly. Each needs a visible hint at its entrance.

- **Ice cave:** narrow, glowing blue, falling icicles
- **Abandoned mine:** ride minecart rails, with sudden turns and a jump over a gap
- **Ski lift cable:** a ramp leads onto a cable you grind above the track
- **Broken bridge:** needs a boost to clear the gap
- **Frozen lake:** the direct line, but the ice cracks more with every sled

### A mountain that changes

Use a few prepared, dramatic events instead of fully destructible terrain:

- An explosion near a cracked ice wall opens a shortcut
- A rocket or grenade can finish off the weak bridge
- Snow slabs fall onto part of the road and force a different line
- Weather shifts slowly from clear to snowfall during the race

There must always be at least one open route. Test this.

### Tracks 2 and 3 (only after track 1 passes section 12)

- **Aurora Ridge:** night, northern lights, lantern-lit track, glowing ice caves
- **Smoking Summit:** a snowy volcano at sunset, with hot springs, geysers used as launchers, and black rock against white snow

Do not ship an unfinished extra track. Leave it out instead.

---

## 9. Graphics

**Target:** semi-realistic and rich, with the clarity, colour and charm of a top kart racer. Real snow, real ice, real light, with slightly exaggerated shapes. **Not low poly, not flat shaded, not plastic.** It must obviously be a snowy, icy mountain.

- **Snow:** layered PBR textures, fine normal detail, soft blue shadows, subtle sparkle, a hint of light passing through, drifts, sled tracks that remain visible for a while. Avoid blank white: use shadow, texture, rock and trees for contrast.
- **Ice:** reflections from an environment map, deep blue colour, cracks and trapped bubbles, fresnel edges.
- **Light:** HDRI sky plus a low warm sun against cool shadows, good shadow maps near the player, fog for depth, light shafts where cheap, filmic tone mapping and colour grading.
- **World:** large layered mountains in the distance, dense snowy pines with wind movement, rocks, cliffs, cabins, flags, fences, ski lift, lanterns, spectators. No visible tiling, floating objects, seams or sudden pop-in.
- **Effects:** snow spray, falling snow, drift ice sparks, boost flames, heat shimmer, and convincing explosions built from flash, fireball, smoke, sparks, debris, shockwave and a brief light.
- **Post-processing:** bloom, antialiasing, light vignette and speed-based radial blur. Keep it subtle and cheap.

### Capybaras

They are the stars, so spend real time here. They must be recognisable as capybaras straight away: blunt rectangular snout, small round ears set high and back, sleepy half-closed eyes, barrel body, coarse brown fur.

- Look for a suitably licensed model first. If none is good enough, model one in Blender through Python, with sculpted shapes, proper UVs, baked fur texture and normals, and shell or card fur if affordable.
- Rigged or cleanly procedural animation: leaning, drifting, holding on in the air, tricks, aiming, throwing, being hit, celebrating, blinking, ears and scarf moving in the wind.
- **Eight capybaras** sharing a base model but clearly different in size, fur colour, face and personality. As rivals, each wears its own signature hat and scarf.
- The choice of capybara is only about looks. All stats come from the sled, which keeps it simple.

### Cosmetics

- **Hats:** none, bobble hat, ushanka, earmuffs, headband, ski goggles on the forehead, and a yuzu balanced on the head
- **Scarves:** none, short scarf, long scarf, chunky knitted scarf
- **Colours:** eight good-looking colours that apply to the hat and scarf
- They must fit every capybara with no poking through ears or fur, look like real knitted wool or fur, and move: scarves flap with speed and bobbles bounce.
- The player's choices show in the race, on the podium and in the menus.

### Sleds

Six clearly different sleds with real materials and their own look, sound and drift spray. They must be easy to tell apart from behind.

| Sled | Character |
|---|---|
| **Classic wooden** | Balanced, for beginners |
| **Racing bob** | Highest top speed, slow to accelerate |
| **Rubber ring** | Quick acceleration, bouncy, light |
| **Steel skeleton** | Sharpest handling, low weight |
| **Log sled** | Heavy, wins every bump, slow to turn |
| **Hot tub** | A steaming wooden tub on runners. Heavy and fast, wide drifts |

Four stats: **speed, acceleration, handling, weight**. Differences are small, about 5% between extremes, so every sled can win. Check this in the race simulations.

### Performance on the tablet

- Aim for a stable 60 fps on High, with a 120 Hz option on lower quality.
- Rough budget: 250 draw calls, 700,000 visible triangles, 350 MB of texture memory. Use instancing, level of detail, culling, compressed textures and pooled effects.
- Never render at the full native resolution by default. Use dynamic resolution with a cap.
- Low, Medium, High and Auto quality settings. Auto measures real frame times and adjusts.
- No stutter during a race: compile shaders and load assets behind the loading screen. No memory growth over ten races in a row.

---

## 10. Sound and music

- **Music:** an energetic main theme, menu music, a different feel per track, and a more intense final stretch. Layers or tempo should react to first place, final stretch and the avalanche. Loops must be seamless.
- **Effects:** sled on snow, powder, ice, rock and rails, each different and changing with speed; wind; drift charging with rising levels; boosts; every item; deep, punchy explosions with echo off the mountain; impacts; ice cracking; the avalanche rumble; crowd; menu clicks; countdown; finish fanfare.
- **Capybaras:** short, funny squeaks, whistles, clicks and grunts. Not too often.
- Position sounds in 3D, add variation so repeats do not annoy, add gentle reverb in caves, and lower the music under big moments.
- Mix properly: no clipping, nothing painfully loud. Separate volumes for music, effects and voices.
- Unlock audio on the first tap, because browsers require it.

Simple oscillator beeps are not acceptable as final sounds. Use recorded CC0 sounds or carefully layered synthesis.

---

## 11. Menus and game structure

- **Title screen:** live 3D scene with a capybara relaxing in a hot spring under falling snow, logo and music.
- **Pairing:** after one tap on the tablet for fullscreen and sound, show a large QR code, a short room code, clear steps and a happy confirmation. A phone that was paired before should reconnect quickly.
- **Modes:** Quick Race; Grand Prix with points, if there is more than one track; Time Trial with your best ghost.
- **Screen 1, capybara:** a grid of eight on one side and the chosen one large in 3D on the other. Below it, three simple rows for **hat**, **scarf** and **colour**, changed with the phone's joystick. Every change appears at once, with a small happy reaction.
- **Screen 2, sled:** laid out like the vehicle choice in a classic kart racer. Move the phone's joystick left and right through the six sleds, with your dressed capybara sitting on the selected one on a slowly rotating snowy platform. Four stat bars animate as you switch. One big "Ready" button.
- Both screens remember the last choice, so a returning player can press Ready twice and race. A small "Random" button is allowed. Nothing else.
- **Track and difficulty select** with a real preview picture.
- **Race intro:** short, skippable camera sweep, then 3-2-1-GO.
- **HUD:** position in big type, item slot, progress line down the mountain with racer icons, time, speed and incoming-rocket warning. Nothing else.
- **Finish:** slow-motion crossing, podium scene with the capybaras, results, times, new records, "Race again" as the default button.
- **Pause and settings:** volumes, quality, camera shake, steering assist, vibration, joystick and button size, reset progress.
- **First run:** a 30-second playable tutorial taught through icons, skippable.
- **Unlocks:** nearly everything is available from the start. Only two hats and one sled are earned by playing. Save progress locally with safe error handling.
- Smooth transitions, no default browser look, readable from arm's length on the tablet, one consistent visual style. English text.

---

## 12. How to work

### Order and rough time

| Phase | Hours | Goal |
|---|---|---|
| 0 | 0.2 | Preflight |
| 1 | 1.2 | Grey-box slope, sled handling, camera, keyboard, phone controller with joystick, and pairing |
| 2 | 1.3 | Full track 1 in simple shapes, side routes, jumps, 7 rivals, finish |
| 3 | 1.0 | All items, collisions, events, balance |
| 4 | 2.0 | Real graphics: capybaras, snow, ice, world, light, effects |
| 5 | 0.8 | Sound and music |
| 6 | 0.7 | Menus, capybara and sled selection, cosmetics, HUD, tutorial, results, saving |
| 7 | 0.8 | Critique and polish loop, performance, bug fixing |
| Extra | remaining | Tracks 2 and 3, then more polish |

If behind, cut in this order: track 3, track 2, unlocks, Time Trial ghost, frozen lake route, ski lift route. Never cut handling, sound, the controller, or the polish phase.

### Test as you go

- Add a hidden debug mode (`?debug=1`) with a frame-time graph, autopilot, any item on demand, teleport to a section, and a fixed random seed.
- Write automated checks for: the build and type check; a full 8-racer race finishing with no console errors; every route being completable; no racer staying stuck; every item working; pairing between two browser pages, including disconnect and reconnect; joystick plus two buttons held together; the joystick keeping hold outside its circle; every hat and scarf on every capybara; ten races in a row without memory growth.
- Simulate at least 50 fast races with the renderer off to balance rivals, items and routes. Track finish times, win spread and the gain from each side route.

### Look at your own work

Do not judge graphics from code. Take screenshots of every section, menu, item and character at the tablet's 16:10 shape and of the controller at common phone sizes, then open and study them. Take short bursts of frames for motion.

Run this loop **at least five times** in the later phases:

1. Capture fresh screenshots and simulated race data
2. Have an independent critic (a subagent that did not write the code) score 1 to 10 for handling, track, snow and ice, capybaras, effects, menus, controller, sound and overall "real game" feel, naming the three worst problems
3. Fix those three
4. Commit and note the scores in `PROGRESS.md`

Be harsh. A 7 means "clearly made by an amateur". Aim for 9. Since you cannot hear audio, check it by levels, clipping, loop points and spectrograms, and state that a human still has to listen.

### Assets

- You may use online resources freely. Prefer CC0: Poly Haven, ambientCG, Kenney, Quaternius, OpenGameArt. CC BY is fine with credit. Check every single licence.
- Never use ripped game assets, Nintendo material, or anything with an unclear or non-commercial licence. All names, characters and items must be original.
- No accounts or logins. Download only from the asset's own site, and only model, image, audio and font files, never executables from asset sites.
- Bundle everything locally, so the game does not depend on other sites while running, apart from the pairing service.
- Record each asset with its source and licence in `CREDITS.md`, and show credits in the menu.
- Different sources must look like one game. Adjust colours and materials until they do.

### Definition of done

- [ ] Production build and type check pass, and the built version (not just the dev server) was tested under a subpath
- [ ] A full race can be played from title to podium using only the phone controller
- [ ] Handling is smooth, and drift, jump, trick, slipstream and boost all work
- [ ] All 8 items work, and the RPG and grenade are real fiery explosives
- [ ] Track 1 has at least 4 working side routes, balanced as described
- [ ] The avalanche and at least 2 other mountain events work, and a route is always open
- [ ] 7 rivals race believably at 3 difficulties and never get permanently stuck
- [ ] The fixed joystick on the phone works exactly as described, and the tablet shows no driving controls
- [ ] 8 recognisable, animated capybaras
- [ ] 6 distinct, balanced sleds and a finished sled selection screen
- [ ] Hats, scarves and colours work, fit every capybara and appear in races
- [ ] Complete music and sound, with volume settings
- [ ] Every menu in section 11 is finished and in one style
- [ ] Phone disconnect and reconnect work
- [ ] No console errors, placeholder art, placeholder text or dead buttons
- [ ] At least five critique loops are recorded, with every final score at 8 or more, or an honest reason why not
- [ ] Draw calls, triangles and memory are within budget, measured and written down
- [ ] `README.md`, `CREDITS.md`, `PROGRESS.md`, `DECISIONS.md` and `FINISH.md` are complete

If all of this is done with time left, keep running the critique loop and improving the weakest thing.

---

## 13. Finishing (the only part that needs the owner, under 15 minutes)

Before stopping, prepare everything so the remaining work is tiny:

1. Commit the final version, make the production build and push it to this session's working branch
2. Prepare a GitHub Pages workflow file that publishes when the work reaches `main`
3. Write `FINISH.md` for someone who is not a professional developer and **only has an Android tablet and a phone**. Use exact taps in the browser, no terminal:
   - bring the working branch into `main` on github.com
   - turn on GitHub Pages with GitHub Actions as the source
   - find the game's link, open it in Chrome and add it to the home screen
   - pair the phone by scanning the QR code
4. Add a 10-minute test checklist for the real tablet and phone: frame rate, joystick feel, button positions, delay, sound balance, difficulty
5. List the most useful values in `tuning.ts` to change if something feels wrong

Your last message must contain: what was built, the definition-of-done list with evidence for each item, what could not be tested, known problems, and one clear next step. Then offer to bring the work into `main` once the owner says yes.

Start now with the preflight.
