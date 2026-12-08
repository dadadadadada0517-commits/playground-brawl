#!/usr/bin/env python3
"""把 GPT 生的 8 格跑步表（綠幕、2 列 x 4 格）切成 img/sheets/<name>_run.png，並改寫 atlas.js 裡的 <name>_r0～r7。

用法：python3 tools/cut_run8.py art/witch_run8_src.png witch 246
  第三個參數：第 1 格（著地、最高的那格）縮放後的高度（像素），要跟原本 4 格跑步圖的 r0 一樣高，
  這樣遊戲裡人物大小、攻擊圖的比例都不會變。
錨點：x＝身體中線；y＝地面。各格離地高度見 LIFT（沒列的格腳貼地）。
"""
import re, sys
import numpy as np
from PIL import Image

src, name, H0 = sys.argv[1], sys.argv[2], int(sys.argv[3])
LIFT = {1: 7, 5: 7, 3: 36, 7: 36}   # 第 2、6 格（壓低）墊高一點點，頭才不會一格掉太多；第 4、8 格騰空
im = np.asarray(Image.open(src).convert('RGB')).astype(np.float32)
r, g, b = im[..., 0], im[..., 1], im[..., 2]
spill = g - np.maximum(r, b)
alpha = np.clip(1 - (spill - 24) / 110, 0, 1)                       # 綠幕去背：越綠越透明
g2 = np.where(spill > 0, np.maximum(r, b) + np.minimum(spill, 10) * (alpha >= 1), g)   # 邊緣去綠邊
rgba = np.dstack([r, np.minimum(g, g2), b, alpha * 255]).astype(np.uint8)
solid = alpha > .5

def runs(mask, n):
    """mask：一維布林（該列／該行有沒有東西）；回傳最長的 n 段 [起, 迄)"""
    seg, s = [], None
    for i, v in enumerate(list(mask) + [False]):
        if v and s is None: s = i
        if not v and s is not None: seg.append((s, i)); s = None
    return sorted(sorted(seg, key=lambda t: t[0] - t[1])[:n])

frames = []
for (y0, y1) in runs(solid.sum(1) > 3, 2):
    for (x0, x1) in runs(solid[y0:y1].sum(0) > 2, 4):
        ys = np.where(solid[y0:y1, x0:x1].sum(1) > 0)[0]
        frames.append((x0, y0 + ys[0], x1, y0 + ys[-1] + 1))
assert len(frames) == 8, frames
sc = H0 / (frames[0][3] - frames[0][1])
out, x, meta = [], 2, []
for i, (x0, y0, x1, y1) in enumerate(frames):
    cell = Image.fromarray(rgba[y0:y1, x0:x1], 'RGBA')
    w, h = max(1, round((x1 - x0) * sc)), max(1, round((y1 - y0) * sc))
    cell = cell.resize((w, h), Image.LANCZOS)
    a = np.asarray(cell)
    dark = (a[..., 3] > 128) & (a[..., :3].max(2) < 90)             # 頭髮＋洋裝（深色）在身體中段的重心＝身體中線
    band = dark[int(h * .2):int(h * .6)]
    cols = np.where(band.sum(0) > 0)[0]
    ax = int(round((band.sum(0) * np.arange(w)).sum() / max(1, band.sum()))) if len(cols) else w // 2
    out.append((cell, x)); meta.append((x, w, h, ax, h + LIFT.get(i, 0))); x += w + 4
Hs = max(m[2] for m in meta) + 4
sheet = Image.new('RGBA', (x - 2, Hs), (0, 0, 0, 0))
for cell, px in out: sheet.alpha_composite(cell, (px, 2))
sheet.save(f'img/sheets/{name}_run.png', optimize=True)

lines = [f"  '{name}_r{i}':['{name}_run',{px},2,{w},{h},{ax},{ay}]," for i, (px, w, h, ax, ay) in enumerate(meta)]
txt = open('atlas.js', encoding='utf-8', newline='').read()
nl = '\r\n' if '\r\n' in txt else '\n'   # atlas.js 原本是 CRLF，寫回去要保持一樣
txt = txt.replace('\r\n', '\n')
old = re.findall(rf"^  '{name}_r\d':\[.*\],\n", txt, flags=re.M)
assert old, 'atlas.js 裡找不到原本的跑步格'
txt = txt.replace(old[0], '\n'.join(lines) + '\n', 1)
for o in old[1:]: txt = txt.replace(o, '', 1)
open('atlas.js', 'w', encoding='utf-8', newline='').write(txt.replace('\n', nl))
print('scale %.3f' % sc, sheet.size); print('\n'.join(lines))
