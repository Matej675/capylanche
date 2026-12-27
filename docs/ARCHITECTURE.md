# Architecture and shared contracts

Read `CAPYLANCHE_PROMPT.md` first: it is the brief. This file says how the parts fit together.

## Conventions
- Units: metres, seconds, radians. Three.js world: **Y up**. A model's **forward is +Z**, its left is +X. Heading `yaw`: forward = (sin yaw, 0, cos yaw), so `object.rotation.y = yaw`.
- glTF (`.glb`) for models, WebP/JPG textures (converted to KTX2 later by one build tool), OGG/MP3 for audio. Everything is bundled under `public/`.
- All URLs are relative to the page: use `import.meta.env.BASE_URL` (vite `base: './'`).
- TypeScript strict. No default exports needed. Comments short, explaining why.
- No Three.js or DOM import inside `src/sim` or `src/shared`.
- Look: semi-realistic and rich with the clarity and charm of a top kart racer. Not low poly, not flat shaded, not plastic. One UI style: carved warm wood + frosted ice + a little snow, with the chosen scarf colour as accent.
- Lighting reference for assets: low warm sun, cool blue shadows, snow bounce. PBR metal/rough materials. Renderer: linear HDR, ACES/AgX-like tone mapping in our own post pass.

## Pieces and owners
| Path | What | 
|---|---|
| `src/shared/` | roster (capybaras, sleds, hats...), phone protocol |
| `src/tuning.ts`, `src/sim/` | physics, track, items, rivals, race rules. Runs at 120 Hz, also in Node |
| `src/net/`, `src/controller/`, `controller.html` | phone link and phone controller |
| `src/render/capybara/` | capybara model view + cosmetics |
| `src/render/sled/`, `src/render/items/` | sled views, item models |
| `src/render/props/` | trees, rocks, cabins, lift, lanterns, crowd, yeti |
| `src/render/` (rest) | world, snow/ice materials, effects, camera, post-processing |
| `src/audio/` | audio engine, music |
| `src/ui/` | tablet menus and HUD |
| `tools/blender/` | bpy scripts that generate models |
| `dev/` | small preview pages, never shipped |

## Tools on this machine
- Blender as a Python module: `/tmp/claude-0/s/516623735224/scratchpad/bvenv/bin/python script.py` (bpy 5.3.1, numpy, pillow, scipy, soundfile). No GPU: Cycles on CPU, keep samples and sizes modest. 4 cores are shared by several workers, so do not run more than one heavy job at a time.
- Playwright + Chromium: `require('playwright')` in a `.cjs` script from any folder. Launch args for WebGL: `['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']`. Rendering is slow: use 1280x800 or smaller, single frames, always with timeouts. Never judge frame rate here.
- Vite dev server is already running at `http://127.0.0.1:5173/` (serves `index.html`, `controller.html`, `dev/*.html`). Do not stop it. Start your own on another port if you need one, and stop only that one.
- Put temporary files and screenshots in `/tmp/claude-0/s/516623735224/scratchpad/<your area>/`, not in the repo.

## Rules for every worker
- Edit only files in your own area. Need a change elsewhere? Say so in your final report.
- **Do not run git** (no add/commit/push/checkout). The main session commits.
- Assets: CC0 preferred, CC BY only with exact credit. Never anything ripped, non-commercial or unclear. No logins. kenney.nl refuses downloads, skip it. Give source URL + author + licence for each asset in your final report, and write them to `docs/credits/<area>.md`.
- Look at your own output (screenshots, spectrograms) and be harsh. "Good enough for a prototype" is a failure. Iterate until it would pass in a released game.
- Never hang: timeouts on everything. Be honest in the report about what was not tested.

## Rendering pipeline (`src/render/Pipeline.ts`)
`Pipeline` owns the `WebGLRenderer`, HDR target with MSAA, bloom and the final grading pass. Scenes never set `renderer.toneMapping`; output is linear HDR and graded in the post pass (AgX-like). Usage: `pipeline.render(scene, camera, look)` where `look` (see `src/render/look.ts`) has exposure, bloom, vignette, radial blur, tint.
Menu scenes and races share one pipeline and one canvas (`#view`). DOM (HUD, menus) lies above in `#ui`.
Fog: `src/render/fog.ts` patches three's fog chunks globally with height fog + sun glow, so every material that supports fog matches.

## Game flow
`src/main.ts` creates Pipeline, HostLink, AudioEngine, the asset library and the UI. The UI (`src/ui`) owns the flow title -> pairing -> mode -> capybara -> sled -> track -> race -> results and calls `GameApi`; the race session (`src/game`) calls `UiApi`. Contracts are in `src/game/types.ts`.
`src/game/assets.ts`: `getAssets()` returns the shared loaded capybaras, sleds, items and props.
