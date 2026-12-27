# PROGRESS

**Start time: 2026-12-27 01:55 UTC** (earliest end 08:55 UTC, latest end 11:55 UTC)

Current phase: 1-4 in parallel. Main session: world renderer (`src/render/world`, `Pipeline.ts`, `src/game`, `src/main.ts`).

## How the work is split
Seven background workers (names for SendMessage): `phone` (src/net, src/controller), `capy` (src/render/capybara), `sleds` (src/render/sled, src/render/items, item icons), `props` (src/render/props), `audio` (src/audio), `fx` (src/render/fx), `ui` (src/ui, src/stage, index.html). They do not run git; the main session commits. Contracts: `docs/ARCHITECTURE.md`, `src/game/types.ts`.

## Done
- Preflight
- Simulation core: track builder, Thunder Peak, sled physics, 8 items, 7 rivals, avalanche, slabs, ice wall, bridge, lake, icicles (`src/sim`)
- Tools: `tools/map.sh peak` (map picture), `npx tsx tools/simulate.ts 30 peak normal` (fast races), `npx tsx tools/routes.ts peak hard` (gain per side route)

## Next
- Renderer: pipeline, sky, fog, terrain, snow/ice, tunnels, bridge, cable, lake
- Game session: camera, input, HUD state, podium, ghost, tutorial
- Integrate workers' parts, then critique loops

## Usage limit
The account's 5-hour limit was hit at about 02:35 UTC with seven workers running, everything stood still until 06:27 UTC. Next reset 11:00 UTC. So: at most two workers at a time, economical prompts, main session does the integration.

## Known bugs
- none noted
