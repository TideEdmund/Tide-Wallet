"""Replace the wallet panel inside the finished Chrome Web Store images with fresh panel frames,
keeping the photo backgrounds, headlines and frame glow untouched.
Fresh frames: node tools/store-shots-raw.cjs store/raw-new  (raw-01-home.png ... raw-05-chat.png, 800x1600)
Run: python tools/store-swap-panels.py
Panel rectangles were found by matching the unchanged bottom bar / top bar of old and new frames:
  screenshots 1280x800: 384x768 at (801, 17);  marquee 1400x560: 336x672 at (958, 47), cut by the bottom edge."""
import os, shutil
from PIL import Image, ImageDraw
HERE = os.path.dirname(os.path.abspath(__file__))
S = os.path.join(HERE, '..', 'store')
RAW = os.path.join(S, 'raw-new')
BAK = os.path.join(S, 'before-panel-swap')
os.makedirs(BAK, exist_ok=True)

def paste(target, raw, box, radius, inset=2):
    x, y, w, h = box
    big = Image.open(target).convert('RGBA')
    if not os.path.exists(os.path.join(BAK, os.path.basename(target))):
        shutil.copy2(target, BAK)
    p = Image.open(raw).convert('RGBA').resize((w, h), Image.LANCZOS)
    m = Image.new('L', (w, h), 0)
    ImageDraw.Draw(m).rounded_rectangle([inset, inset, w - 1 - inset, h - 1 - inset], radius=radius, fill=255)
    big.paste(p, (x, y), m)
    big.convert('RGB').save(target, optimize=True)
    print('ok', os.path.basename(target))

for k in ['01-home', '02-rails', '03-approve', '04-report', '05-chat']:
    paste(os.path.join(S, 'screenshot-' + k + '.png'), os.path.join(RAW, 'raw-' + k + '.png'), (801, 17, 384, 768), 18)
paste(os.path.join(S, 'marquee-1400x560.png'), os.path.join(RAW, 'raw-01-home.png'), (958, 47, 336, 672), 16)
