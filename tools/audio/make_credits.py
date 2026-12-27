"""Writes docs/credits/audio.md from the sound ids used in make_sfx.py / orch.py and the licence records saved with each download."""
import re, os, json
W = os.environ.get('AUDIO_WORK', '/tmp/claude-0/s/516623735224/scratchpad/audio') + '/fs/'; H = os.path.dirname(os.path.abspath(__file__))
code = open(H + '/make_sfx.py').read(); ids = sorted({i for i in re.findall(r'\b\d{4,6}\b', code) if os.path.exists(W + i + '.json')} | {'507468', '784885'}, key=int); rows = []
for i in ids:
    j = json.load(open(W + i + '.json')); assert 'CC0' in j['licence'], i
    rows.append(f"| [{i}]({j['url']}) | {j['title'].replace('|', '/')} | {j['user']} | {j['licence']} |")
open(H + '/../../docs/credits/audio.md', 'w').write(f'''# Audio credits

All music, arrangements and sound designs were made for CAPYLANCHE. The melodies are original.
Nothing was taken from another game, film or record.

Every recording used is **CC0 1.0** (public domain dedication, no attribution required). The names are listed as a thank-you
and so that the licence can be checked. For Freesound, the licence was read on each sound's own page before the download.

The files in `public/audio` are edited, layered and mixed versions, built by `tools/audio/make_sfx.py`, `make_music.py` and `pack.py`.

## Instruments (all music, stingers and musical effects)

| Sample set | Author | Licence | Source |
|---|---|---|---|
| VSCO 2 Community Edition (strings, brass, woodwinds, harp, percussion) | Versilian Studios, Sam Gossner and contributors | CC0 1.0 | https://github.com/sgossner/VSCO-2-CE |
| Versilian Community Sample Library, VCSL (mallets, ocarina, recorders, harmonica, strumstick, kalimba, bells, drums, percussion) | Versilian Studios, Sam Gossner and contributors | CC0 1.0 | https://github.com/sgossner/VCSL |
| Virtuosity Drums (drum kit) | Versilian Studios, Karoryfer Samples | CC0 1.0 | https://github.com/sfzinstruments/virtuosity_drums |
| Button Accordion | FreePats project | CC0 1.0 | https://freepats.zenvoid.org |
| Ukulele | Mateusz Dąbrowski, FreePats project | CC0 1.0 | https://freepats.zenvoid.org |
| Electric bass (picked, fingered) | Andrea Biasior, FreePats project | CC0 1.0 | https://freepats.zenvoid.org |
| Electric guitar FSBS | FreePats project | CC0 1.0 | https://freepats.zenvoid.org |

The alphorn is built from the two Freesound recordings 507468 and 784885 below.

## Recordings from Freesound ({len(rows)})

| Sound | Title | Author | Licence |
|---|---|---|---|
''' + '\n'.join(rows) + '\n')
print(len(rows), 'recordings credited')
