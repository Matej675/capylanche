"""Home screen icons from the portrait of Miso. usage: python tools/app_icon.py"""
import os
from PIL import Image, ImageDraw, ImageFilter
R = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'icons'); N = 1024
bg = Image.new('RGB', (N, N)); d = ImageDraw.Draw(bg)
for y in range(N):
    t = y / N; a, b = (74, 140, 214), (236, 196, 176); d.line((0, y, N, y), fill=tuple(int(p + (q - p) * min(1, t * 1.15)) for p, q in zip(a, b)))
for pts, c in (([(0, 760), (190, 470), (330, 620), (560, 300), (800, 610), (900, 520), (1024, 700), (1024, 1024), (0, 1024)], (150, 180, 220)), ([(0, 900), (260, 780), (620, 860), (1024, 770), (1024, 1024), (0, 1024)], (246, 250, 255))): d.polygon(pts, fill=c)
d.polygon([(560, 300), (640, 402), (590, 440), (548, 400), (500, 452), (472, 418)], fill=(250, 252, 255))
bg = bg.filter(ImageFilter.GaussianBlur(3))
m = Image.open(f'{R}/capys/miso.webp').convert('RGBA'); m = m.crop(m.getbbox()); s = 800 / max(m.size); m = m.resize((int(m.width * s), int(m.height * s)), Image.LANCZOS)
sh = Image.new('RGBA', (N, N)); x, y = (N - m.width) // 2, N - m.height - 70; sh.paste((20, 30, 60, 130), (x + 14, y + 20), m.split()[3]); bg.paste(sh.filter(ImageFilter.GaussianBlur(22)), (0, 0), sh.filter(ImageFilter.GaussianBlur(22))); bg.paste(m, (x, y), m)
f = Image.new('RGBA', (N, 220)); fd = ImageDraw.Draw(f)
for i in range(12): fd.ellipse((i * 100 - 120, 60 + (i * 37 % 40), i * 100 + 90, 330), fill=(247, 251, 255, 255))
bg.paste(f, (0, N - 170), f.filter(ImageFilter.GaussianBlur(4)))
for n in (192, 512): bg.resize((n, n), Image.LANCZOS).save(f'{R}/app-{n}.png')
