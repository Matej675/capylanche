# joins pictures into one sheet: sheet.py out.jpg cols width files...
import sys
from PIL import Image
out, cols, w = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]); ims = [Image.open(f).convert('RGB') for f in sys.argv[4:]]
ims = [i.resize((w, round(i.height * w / i.width)), Image.LANCZOS) for i in ims]; h = max(i.height for i in ims); rows = -(-len(ims) // cols)
o = Image.new('RGB', (w * cols, h * rows)); [o.paste(i, (w * (k % cols), h * (k // cols))) for k, i in enumerate(ims)]; o.save(out, quality=88)
