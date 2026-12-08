# playground-brawl
跑操場大亂鬥：繞操場跑三圈、邊跑邊打的校園亂鬥賽跑遊戲

## 改圖之後要做的事

- 圖檔的原始檔是 `img/sheets/*.png` 與 `img/p_*.png`；遊戲實際載的是旁邊同名的 `.webp`（小很多），載不到才退回 PNG。改了 PNG 之後請跑 `python3 tools/make_webp.py` 重新產生 webp（需要 Pillow）。
- 改了圖或 `atlas.js`，請把 `game.js` 的 `VER` 與 `index.html` 兩個 `?v=` 換成新的字串，玩家的瀏覽器才會抓新檔。
- 8 格跑步圖：`python3 tools/cut_run8.py art/<角色>_run8_src.png <角色> <身高px>` 會切圖並改寫 `atlas.js` 裡該角色的跑步格。
