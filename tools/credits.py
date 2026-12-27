"""Merges docs/credits/*.md into CREDITS.md and public/credits.json (the in-game credits screen). usage: python tools/credits.py"""
import json, os, re
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); D = f'{R}/docs/credits'
ORDER = ['capybara', 'yeti', 'world', 'props', 'sleds', 'effects', 'audio', 'controller', 'code']
TITLES = {'capybara': 'Capybaras, hats and scarves', 'yeti': 'The yeti', 'world': 'Snow, ice, rock and sky', 'props': 'Village, forest and mine', 'sleds': 'Sleds and items', 'effects': 'Explosions and smoke', 'audio': 'Music and sound', 'controller': 'Menus and phone controller', 'code': 'Software'}
strip = lambda s: re.sub(r'\[([^\]]+)\]\([^)]+\)', r'\1', s).replace('**', '').replace('`', '').strip()
md = ['# Credits', '', 'CAPYLANCHE: all characters, names, items, melodies and the track are original and were made for this game.', 'Everything taken from others is listed below with its author and licence. Only CC0, OFL and MIT material is used.', 'This file is put together from `docs/credits/` by `tools/credits.py`.', '']
out = []
for k in ORDER:
    f = f'{D}/{k}.md'
    if not os.path.exists(f): print('missing', k); continue
    t = open(f).read().strip(); md += [re.sub(r'^(#+) ', r'#\1 ', t, flags=re.M), '']; items = []; head = None
    for line in t.split('\n'):
        if not line.startswith('|'): head = None; continue
        c = [x.strip() for x in line.strip('|').split('|')]
        if set(''.join(c)) <= set('-: '): continue
        if head is None: head = [strip(x).lower() for x in c]; continue
        row = dict(zip(head, c)); who = strip(row.get('author', '')); lic = strip(row.get('licence', ''))
        if not who: continue
        what = strip(row.get('title') or row.get('asset') or row.get('sample set') or c[0]); items.append({'what': what[:70], 'who': who, 'licence': lic})
    # Sounds: one line per author instead of 141 lines
    if k == 'audio':
        sets = [i for i in items if not re.fullmatch(r'', i['what']) and 'Versilian' in i['who'] or 'FreePats' in i['who']]; rest = {}
        for i in items:
            if i not in sets: rest.setdefault(i['who'], []).append(i['what'])
        items = sets + [{'what': 'Freesound recordings', 'who': ', '.join(sorted(rest, key=str.lower)), 'licence': 'CC0'}]
    if k in ('capybara', 'yeti') and not items: items = [{'what': 'Modelled, furred and animated for this game', 'who': '', 'licence': ''}]
    out.append({'title': TITLES[k], 'items': items})
open(f'{R}/CREDITS.md', 'w').write('\n'.join(md)); json.dump({'sections': out}, open(f'{R}/public/credits.json', 'w'), ensure_ascii=False, separators=(',', ':')); print({s['title']: len(s['items']) for s in out})
