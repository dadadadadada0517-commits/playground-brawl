#!/usr/bin/env python3
"""把 GPT 生的 8 格跑步表（綠幕、2 列 x 4 格）切成 img/sheets/<name>_run.png，並改寫 atlas.js 裡的 <name>_r0～r7。

用法：python3 tools/cut_run8.py art/witch_run8_src.png witch 246
  其他角色（2026-12-08 實際用的指令；身高＝原本 4 格圖 r0 的高度）：
      python3 tools/cut_run8.py art/principal_run8_src.png principal 258 --anchor head --lift src
      python3 tools/cut_run8.py art/editor_run8_src.png    editor    244 --anchor head --lift src
      python3 tools/cut_run8.py art/minion_run8_src.png    minion    251 --anchor head --lift src
      python3 tools/cut_run8.py art/president_run8_src.png president 259 --anchor head --lift src
      python3 tools/cut_run8.py art/rhino_run8_src.png     rhino     229 --anchor head --lift src
      python3 tools/cut_run8.py art/typhoon_run8_src.png   typhoon   245 --anchor head --lift src
      python3 tools/cut_run8.py art/virus_run8_src.png     virus     234 --anchor head --lift src --key blue
      python3 tools/cut_run8.py art/coach_run8_src.png     coach     225 --anchor head --lift src --key magenta
  第三個參數：第 1 格（著地、最高的那格）縮放後的高度（像素），要跟原本 4 格跑步圖的 r0 一樣高，
  這樣遊戲裡人物大小、攻擊圖的比例都不會變。
  --key green|blue|magenta：去背底色（角色身上有綠色就請 GPT 改用藍底或洋紅底畫）
  --anchor dark|head：身體中線怎麼找。dark＝深色（頭髮、洋裝）的重心，豪鬼主任用；head＝頭頂那一段的中心，其他角色用
  --lift table|src：各格離地多高。table＝用下面的 LIFT 表（照身高 246 調的，其他身高等比例；豪鬼主任用）；
                    src＝照原圖畫的位置（那一列腳最低的格當地面，其他格離它多高就墊多高），其他角色用
錨點：x＝身體中線；y＝地面。
"""
import re, sys
import numpy as np
from PIL import Image

src, name, H0 = sys.argv[1], sys.argv[2], int(sys.argv[3])
opt = dict(zip(sys.argv[4::2], sys.argv[5::2]))
KEY, ANCHOR, LIFTM = opt.get('--key', 'green'), opt.get('--anchor', 'dark'), opt.get('--lift', 'table')
LIFT = {1: 7, 5: 7, 3: 36, 7: 36}   # 第 2、6 格（壓低）墊高一點點，頭才不會一格掉太多；第 4、8 格騰空
im = np.asarray(Image.open(src).convert('RGB')).astype(np.float32)
kis = {'green': [1], 'blue': [2], 'magenta': [0, 2]}[KEY]           # 底色用到哪些色版
ch = [im[..., 0], im[..., 1], im[..., 2]]
kc = np.minimum.reduce([ch[i] for i in kis]); oth = np.maximum.reduce([ch[i] for i in range(3) if i not in kis])
spill = kc - oth
alpha = np.clip(1 - (spill - 24) / 110, 0, 1)                       # 去背：越接近底色越透明
lim = np.where(spill > 0, oth + np.minimum(spill, 10) * (alpha >= 1), 255)   # 邊緣去掉底色的色邊
for i in kis: ch[i] = np.minimum(ch[i], lim)
rgba = np.dstack(ch + [alpha * 255]).astype(np.uint8)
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
base = [max(f[3] for f in frames[:4])] * 4 + [max(f[3] for f in frames[4:])] * 4   # 每一列的地面＝那一列腳最低的位置
sc = H0 / (frames[0][3] - frames[0][1])
out, x, meta = [], 2, []
for i, (x0, y0, x1, y1) in enumerate(frames):
    cell = Image.fromarray(rgba[y0:y1, x0:x1], 'RGBA')
    w, h = max(1, round((x1 - x0) * sc)), max(1, round((y1 - y0) * sc))
    cell = cell.resize((w, h), Image.LANCZOS)
    a = np.asarray(cell)
    if ANCHOR == 'head':                                            # 頭頂那一段最寬的一塊的中心＝身體中線（手舉高、拿東西都不會拉偏）
        prof = (a[:max(4, int(H0 * .14)), :, 3] > 128).sum(0) > 0
        x0h, x1h = max(runs(prof, 1) or [(0, w)], key=lambda t: t[1] - t[0])
        ax = (x0h + x1h) // 2
    else:
        dark = (a[..., 3] > 128) & (a[..., :3].max(2) < 90)         # 頭髮＋洋裝（深色）在身體中段的重心＝身體中線
        band = dark[int(h * .2):int(h * .6)]
        cols = np.where(band.sum(0) > 0)[0]
        ax = int(round((band.sum(0) * np.arange(w)).sum() / max(1, band.sum()))) if len(cols) else w // 2
    lift = round((base[i] - y1) * sc) if LIFTM == 'src' else round(LIFT.get(i, 0) * H0 / 246)
    out.append((cell, x)); meta.append((x, w, h, ax, h + lift)); x += w + 4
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
pos = txt.index(old[0])                                             # 先把舊的跑步格全部拿掉，再把新的 8 行放回原位（重跑也不會亂序）
for o in old: txt = txt.replace(o, '', 1)
txt = txt[:pos] + '\n'.join(lines) + '\n' + txt[pos:]
open('atlas.js', 'w', encoding='utf-8', newline='').write(txt.replace('\n', nl))
print('scale %.3f' % sc, sheet.size); print('\n'.join(lines))
