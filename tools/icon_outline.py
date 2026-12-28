"""Pale sticker outline around the item pictures so that they stand out on wood, ice and snow; thin ones are also made bigger and brighter.
Usage: python tools/icon_outline.py <folder with the untouched pictures> <target folder> [names]"""
import sys, os, numpy as np
from PIL import Image, ImageFilter
from scipy.ndimage import distance_transform_edt, gaussian_filter
src, dst = sys.argv[1:3]; THIN = {'rpg': (1.035, .70), 'harpoon': (1.035, .72)}
for n in sys.argv[3:] or ['boosters', 'grenade', 'harpoon', 'hotspring', 'mate', 'rpg', 'yeti', 'yuzu']:
    im = Image.open(f'{src}/{n}.webp').convert('RGBA'); zoom, gam = THIN.get(n, (.96, .94)); W = 512
    k = round(W * zoom); big = im.convert('RGBa').resize((k, k), Image.LANCZOS).convert('RGBA'); c = Image.new('RGBA', (W, W)); c.paste(big, ((W - k) // 2, (W - k) // 2)); a = np.asarray(c, float) / 255; rgb, al = a[..., :3], a[..., 3]
    # a pasted corner must not be cut off: keep a margin free
    solid = al > (.55 if n != 'yuzu' else .93); rgb = np.clip(rgb ** gam, 0, 1); l = rgb @ [.3, .59, .11]; rgb = np.clip(l[..., None] + (rgb - l[..., None]) * 1.12, 0, 1)
    d = distance_transform_edt(~solid); ring = np.clip(11.5 - d, 0, 1); dark = np.clip(gaussian_filter(np.clip(15 - d, 0, 1), 5) * .75, 0, 1); keep = np.where(solid, 1, np.where(d < 14, 0, al)); al2 = np.where(solid, np.clip(al, 0, 1), np.where(d < 2, al, keep * al))
    col = np.zeros((W, W, 3)); A = np.zeros((W, W))
    if n == 'yuzu': col, A = rgb * al[..., None], al.copy(); dark *= 0; al2 = np.where(solid & (gaussian_filter(solid.astype(float), 2) > .6), 1., 0.); al2 = gaussian_filter(al2, .8)   # keeps its glow
    for cc, m in (((.05, .08, .14), dark), ((1., .96, .87), ring)): col = np.array(cc) * m[..., None] + col * (1 - m[..., None]); A = m + A * (1 - m)
    col = rgb * al2[..., None] + col * (1 - al2[..., None]); A = al2 + A * (1 - al2)
    o = Image.fromarray((np.clip(np.dstack([np.where(A[..., None] > 1e-3, col / np.maximum(A[..., None], 1e-3), 0), A]), 0, 1) * 255 + .5).astype(np.uint8), 'RGBA')
    for s, suf in ((256, ''), (128, '_128')): o.convert('RGBa').resize((s, s), Image.LANCZOS).convert('RGBA').filter(ImageFilter.UnsharpMask(.7, 50, 0)).save(f'{dst}/{n}{suf}.webp', quality=90, method=6)
