"""The rendered shadow of the small menu boards reaches past the edge of their picture and leaves a grey box there.
This cuts the board out and gives it a soft shadow that is gone before the picture ends.
usage: python clean_shadow.py <picture.webp> ..."""
import sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, shift, label


def clean(a, blur=5.0, dx=2.0, dy=4.5, strength=0.62):
    """a = float RGBA 0..1, not premultiplied"""
    al = a[..., 3]; solid = al > 0.86; lab, n = label(solid)
    if n > 1:
        size = np.bincount(lab.ravel()); size[0] = 0; solid = np.isin(lab, np.nonzero(size > max(400, size.max() * 0.004))[0])
    body = np.clip((gaussian_filter(solid.astype(float), 0.7) - 0.25) / 0.6, 0, 1) * np.clip((al - 0.55) / 0.35, 0, 1)
    h, w = al.shape; pad = 40
    m = np.pad(body, pad); sh = shift(gaussian_filter(m, blur), (dy, dx), order=1)[pad:-pad, pad:-pad] * strength
    y, x = np.mgrid[0:h, 0:w]; edge = np.minimum.reduce([x + 0.5, y + 0.5, w - x - 0.5, h - y - 0.5]); r = np.clip(edge / 11.0, 0, 1); sh = sh * r * r * (3 - 2 * r)
    out = np.empty_like(a); alpha = body + sh * (1 - body); dark = np.array([0.03, 0.06, 0.13])
    out[..., :3] = (a[..., :3] * body[..., None] + dark * (sh * (1 - body))[..., None]) / np.maximum(alpha, 1e-4)[..., None]; out[..., 3] = alpha
    return out


if __name__ == '__main__':
    for f in sys.argv[1:]:
        a = np.asarray(Image.open(f).convert('RGBA')).astype(np.float32) / 255
        Image.fromarray((np.clip(clean(a), 0, 1) * 255 + 0.5).astype(np.uint8)).save(f, quality=90, method=6); print(f)
