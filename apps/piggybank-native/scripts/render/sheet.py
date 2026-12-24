# Contact sheet: python3 sheet.py out.png <columns> <width> files...
import sys
from PIL import Image, ImageDraw
out, cols, w, files = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4:]
ims = []
for f in files:
    i = Image.open(f).convert('RGB'); i = i.resize((w, max(1, i.height * w // i.width)), Image.LANCZOS)
    t = Image.new('RGB', (w, i.height + 18), 'white'); t.paste(i, (0, 18)); ImageDraw.Draw(t).text((4, 3), f.split('/')[-1][:-4][:40], fill='black'); ims.append(t)
rows = [ims[k:k + cols] for k in range(0, len(ims), cols)]
s = Image.new('RGB', (cols * (w + 8), sum(max(i.height for i in r) + 8 for r in rows)), (160, 160, 160)); y = 0
for r in rows:
    for k, i in enumerate(r): s.paste(i, (k * (w + 8), y))
    y += max(i.height for i in r) + 8
s.save(out)
