#!/usr/bin/env python3
"""把 img/sheets/*.png 與 img/p_*.png 各轉一份 .webp 放在旁邊（畫質 90，透明度不壓）。

遊戲會先載 .webp（大約只有 PNG 的十分之一大），載不到才退回 .png，
所以 PNG 仍是原始檔；改了 PNG 之後要重跑一次這支，不然畫面會是舊的 webp：

    python3 tools/make_webp.py

需要 Pillow（pip install pillow）。
"""
import glob, os
from PIL import Image

src = sorted(glob.glob('img/sheets/*.png') + glob.glob('img/p_*.png'))
a = b = 0
for f in src:
    out = f[:-4] + '.webp'
    Image.open(f).convert('RGBA').save(out, 'WEBP', quality=90, method=6, alpha_quality=100)
    a += os.path.getsize(f); b += os.path.getsize(out)
keep = {f[:-4] + '.webp' for f in src}
for f in glob.glob('img/sheets/*.webp') + glob.glob('img/p_*.webp'):
    if f not in keep: os.remove(f); print('刪掉沒有對應 PNG 的', f)
print(f'{len(src)} 張：PNG {a / 1e6:.1f} MB → WebP {b / 1e6:.1f} MB')
