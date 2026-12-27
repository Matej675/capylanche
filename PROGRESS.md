# PROGRESS

**Start time: 2026-12-27 01:55 UTC** (earliest end 08:55 UTC, latest end 11:55 UTC)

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

*Loop 1: five effect pictures were taken with a stuck camera (fault of the picture tool), so effects were scored provisionally.

## Known problems
- none noted
