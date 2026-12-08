# Helper for tools/build-registry.mjs: shrinks downloaded logos to size x size (padded to a square) and writes png or webp.
# Usage: python -I tools/resize-logos.py <input-dir> <output-dir> <png|webp> <size>
# Input is treated as untrusted: PIL checks the format itself; a broken file is skipped and reported.
import os, sys
from PIL import Image
src, dst, fmt, size = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4])
os.makedirs(dst, exist_ok=True)
bad = []
for name in sorted(os.listdir(src)):
    base = os.path.splitext(name)[0]
    try:
        im = Image.open(os.path.join(src, name)); im.load()
        im = im.convert('RGBA')
        w, h = im.size
        s = max(w, h)
        sq = Image.new('RGBA', (s, s), (0, 0, 0, 0)); sq.paste(im, ((s - w) // 2, (s - h) // 2))
        sq = sq.resize((size, size), Image.LANCZOS)
        out = os.path.join(dst, base + '.' + fmt)
        if fmt == 'webp': sq.save(out, 'WEBP', quality=82, method=6)
        else: sq.save(out, 'PNG', optimize=True)
    except Exception as e:
        bad.append(name + ': ' + str(e)[:80])
for b in bad: print('BAD ' + b)
print('resized', len(os.listdir(dst)))
