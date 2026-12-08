// 跑操場大亂鬥：直式 9:16、背後視角（偽 3D）跑操場，一路把一大群小怪、怪人、怪獸社長打飛
'use strict';
const W = 540, H = 960, K = W / 2;
const cv = document.getElementById('cv'), g = cv.getContext('2d');
const $ = id => document.getElementById(id);
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
// 遊戲字型：華康新綜藝體（綜藝節目字幕感），沒有就用源樣黑體 Heavy、再退回系統粗黑體
const FONT_S = '"DFPZongYiW5-B5","DFZongYiW5-B5","GenYoGothic TW TTF Bold","Microsoft JhengHei","PingFang TC",sans-serif';   // 小字用細一點的綜藝體，才不會糊在一起
const FONT = '"DFPZongYiW9-B5","DFZongYiW9-B5","GenYoGothic TW TTF Heavy","Microsoft JhengHei","PingFang TC",sans-serif';

// ================= 世界參數 =================
const SEG = 200, DD = 210, CAMD = 0.84, Y0 = 340, LAPS = 3;
const PZ = 660, CAMH = 1180, ROADW = 1000;   // 主角腳底約在 y≈745（畫面下方 78%，前方看得到一長段路）、身高約 220px
let camD = CAMD;                            // 鏡頭視角：衝刺、加速時稍微變廣（人物略縮、看得更遠），速度感才出得來
const UNIT = 13.3;                        // 精靈圖 1 game px = 13.3 世界單位
const LANES = 6;
const LANE_COL = ['#e53935', '#fb8c00', '#fdd835', '#43a047', '#1e88e5', '#8e24aa'];   // 彩色跑道（內→外）
const LANE_COL2 = ['#cf3330', '#ee8100', '#f2c62f', '#3c963f', '#1b7bd0', '#7f20a0'];
const laneX = i => -1 + (2 * i + 1) / LANES;

// ================= 圖片 =================
const IMG = {};
// ---- 載入進度：每個檔案照大小給權重（大圖佔比多），進度條才不會一下衝到九成又卡住 ----
let ldTot = 0, ldGot = 0, ldLast = performance.now(), ldDone = false, ldStep = 0;
function track(p, wt) { ldTot += wt; return p.then(v => { ldGot += wt; ldLast = performance.now(); loadUI(); return v; }); }
function loadUI() {
  if (ldDone) return;
  const pct = ldTot ? Math.min(100, Math.floor(ldGot / ldTot * 100)) : 0, wait = (performance.now() - ldLast) / 1000;
  $('ldFill').style.width = pct + '%'; $('ldPct').textContent = pct + '%';
  $('ldTip').textContent = wait > 20 ? '等很久了，可能是網路斷了' : wait > 6 ? '網路比較慢，還在載入中…' : '第一次要下載圖檔，之後再開就快了（點一下可開音效）';
  $('ldRetry').style.display = wait > 20 ? 'inline-block' : 'none';
  // 載入進度每跨越 25% / 50% / 75% 時，若音訊已解鎖則發出輕快上升提示音
  const step = Math.floor(pct / 25);
  if (step > ldStep && step <= 3) { ldStep = step; if (actx && actx.state === 'running') beep([523, 659, 784][step - 1], .09); }
}
const ldTimer = setInterval(loadUI, 500);
const decoded = (im, fn) => { im.decode ? im.decode().then(fn, fn) : fn(); };   // 先解碼好，第一次畫到這張圖才不會頓一下
// PNG 一律先試旁邊的 .webp（tools/make_webp.py 產生，小很多），沒有那個檔或瀏覽器不支援才用原本的 PNG
function loadPic(src, ok, fail) {
  const im = new Image(), webp = src.replace(/\.png(\?|$)/, '.webp$1'); let fb = webp !== src;
  im.onload = () => decoded(im, () => ok(im));
  im.onerror = () => { if (fb) { fb = false; im.src = src; } else fail(); };
  im.src = webp;
}
function loadImg(k, src) { return new Promise(r => loadPic(src, im => { IMG[k] = im; r(); }, r)); }

// ================= 音效（ElevenLabs）／音樂（Suno） =================
const SFX = {};
let musicEl = null, muted = false, curMusic = null, sfxN = 0;
// 跑操場專用的新音效（ElevenLabs 生成，放 audio/sfx/）：還沒放檔案的，自動改用右邊的舊音效
const SFX_NEW = {
  broom: 'melee', laser: 'beam', water: 'shot', spray: 'shot', horn: 'crash', wind: 'shot', spore: 'shot', quake: 'robot_beam', punch: 'hit',
  smack: 'crash', knock_out: 'ko', obstacle: 'hit', dodge: 'click', lap_bell: 'star', start_gun: 'round_start',
  sp_ten: 'charge', ten_launch: 'robot_beam', orb: 'shot', sp_syringe: 'summon', missile: 'shot', sp_cry: 'charge', sp_truck: 'truck',
};
// 音效：先用 WebAudio 把每個檔解碼成緩衝，播放時只接一個節點（手機上每次複製 Audio 元件會卡）；不支援或還沒解好時才退回 Audio 元件
let actx = null;
const AC = window.AudioContext || window.webkitAudioContext, SBUF = {}, SFB = {};
function loadBuf(k, url, fb) {
  if (!AC) return;
  try {
    actx = actx || new AC();
    fetch(url).then(r => r.ok ? r.arrayBuffer() : Promise.reject()).then(b => new Promise((ok, no) => actx.decodeAudioData(b, ok, no))).then(buf => { SBUF[k] = buf; }).catch(() => { if (fb) SFB[k] = fb; });
  } catch (_) { }
}
function loadSfx() {
  const pre = AC ? 'none' : 'auto';
  ['hit', 'melee', 'beam', 'truck', 'crash', 'shot', 'charge', 'ko', 'win', 'lose', 'round_start', 'click', 'star', 'summon', 'hurt', 'robot_beam'].forEach(k => { SFX[k] = new Audio('audio/' + k + '.mp3'); SFX[k].preload = pre; loadBuf(k, 'audio/' + k + '.mp3'); });
  for (const [k, fb] of Object.entries(SFX_NEW)) { const a = new Audio('audio/sfx/' + k + '.mp3'); a.preload = pre; a.onerror = () => { SFX[k] = SFX[fb]; }; SFX[k] = a; loadBuf(k, 'audio/sfx/' + k + '.mp3', fb); }
}
// 手機要在使用者點過畫面後才能出聲：第一次點擊時把音效引擎叫醒，並在讀取／標題／選角畫面補播音樂或提示音
let audioUnlocked = false;
function wakeAudio() {
  try {
    actx = actx || (AC ? new AC() : null);
    if (actx && actx.state === 'suspended') actx.resume();
    if (!audioUnlocked && !muted) {
      audioUnlocked = true;
      if (!ldDone) beep(587, .09);   // 讀取中點螢幕：立刻給一聲清脆回饋音
      else if (state === 'title' || state === 'select') { if (!musicEl) music('title'); else if (musicEl.paused) musicEl.play().catch(() => { }); }
    } else if (!muted && musicEl && musicEl.paused && !paused && (state === 'title' || state === 'select')) {
      musicEl.play().catch(() => { });
    }
  } catch (_) { }
}
addEventListener('pointerdown', wakeAudio, true); addEventListener('touchend', wakeAudio, true); addEventListener('keydown', wakeAudio, true);
// 倒數用的電子嗶聲（WebAudio 合成）：低音三聲，開跑時高音拉長
function beep(freq, dur, go) {
  if (muted) return;
  try {
    actx = actx || new AC(); if (actx.state === 'suspended') actx.resume();
    const t0 = actx.currentTime, out = actx.createGain(); out.connect(actx.destination);
    out.gain.setValueAtTime(0, t0); out.gain.linearRampToValueAtTime(.28, t0 + .01);
    out.gain.setValueAtTime(.28, t0 + dur * .75); out.gain.exponentialRampToValueAtTime(.001, t0 + dur);
    for (const [type, mul, v] of [['square', 1, .55], ['triangle', 2, .35]]) {
      const o = actx.createOscillator(), gn = actx.createGain(); o.type = type; o.frequency.setValueAtTime(freq * mul, t0);
      if (go) o.frequency.linearRampToValueAtTime(freq * mul * 1.02, t0 + dur);
      gn.gain.value = v; o.connect(gn); gn.connect(out); o.start(t0); o.stop(t0 + dur + .05);
    }
  } catch (_) { }
}
function sfx(k, vol, rate) {   // rate：播放速度（連音高一起變），同一個聲音連續出現才不會像機關槍
  if (muted || sfxN > 8) return;
  const v = vol == null ? .7 : vol;
  const buf = SBUF[k] || SBUF[SFB[k]];
  if (buf && actx && actx.state === 'running') {
    try { const src = actx.createBufferSource(), gn = actx.createGain(); src.buffer = buf; if (rate) src.playbackRate.value = rate; gn.gain.value = v; src.connect(gn); gn.connect(actx.destination); src.start(); sfxN++; setTimeout(() => sfxN = Math.max(0, sfxN - 1), 600); } catch (_) { }
    return;
  }
  const a = SFX[k]; if (!a) return;
  try { const c = a.cloneNode(); c.volume = clamp(v, 0, 1); if (rate) { c.preservesPitch = c.webkitPreservesPitch = c.mozPreservesPitch = false; c.playbackRate = rate; } sfxN++; setTimeout(() => sfxN = Math.max(0, sfxN - 1), 600); c.play().catch(() => { }); } catch (e) { }
}
let duckTimer = 0;
function duckMusic(dur) {   // 選角／按鈕播音效時短暫壓低背景音樂，讓音效更清楚響亮
  if (!musicEl || muted) return;
  const base = curMusic === 'title' ? .26 : .45;
  musicEl.volume = base * .45;
  clearTimeout(duckTimer);
  duckTimer = setTimeout(() => { if (musicEl) musicEl.volume = curMusic === 'title' ? .26 : .45; }, (dur || .55) * 1000);
}
function music(k) {
  curMusic = k;
  if (musicEl) { musicEl.pause(); musicEl = null; }
  if (!k || muted) return;
  musicEl = new Audio('audio/m_' + k + '.mp3'); musicEl.loop = k !== 'victory' && k !== 'defeat'; musicEl.volume = k === 'title' ? .26 : .45; musicEl.play().catch(() => { });
}

// ================= 角色資料 =================
// type：hero 主角群／kaijin 怪人／boss 怪獸社長／minion 小怪
const CH = {
  witch: {
    name: '豪鬼主任', type: 'hero', col: '#ff5b8a', port: 'img/p_witch.png', hp: 120, h: 48,
    atk: { kind: 'broom', front: 520, back: 260, dx: .55, cd: .5, dmg: 34, n: 3, sfx: 'broom' },
    sp: { kind: 'ten', dur: 4.6, label: '天・掃把飛行' },
    atkLines: ['作業交了沒！', '掃把伺候！', '操場不准亂跑！'], spLine: '天！！', hurtLines: ['我的老腰…！', '哼，算你狠！'],
    desc: '<b>普攻・掃把</b>：拿掃把打旁邊的人<br><i>絕招・天・掃把飛行</i>：背後浮現「天」字，騎上掃把往前飛，一路狂射粉紅光球！'
  },
  principal: {
    name: '校長', type: 'hero', col: '#ff3a5a', port: 'img/p_principal.png', hp: 120, h: 48,
    atk: { kind: 'laser', front: 1100, back: 300, dx: .8, cd: .7, dmg: 34, n: 2, sfx: 'laser' },
    sp: { kind: 'syringe', dur: 4.2, label: '針筒超人' },
    atkLines: ['雷射眼！比心！', '等一下來校長室！', '計畫寫了沒？'], spLine: '變身！針筒超人！', hurtLines: ['計畫還沒寫完…', '評鑑快到了啊！'],
    desc: '<b>普攻・雷射眼</b>：雙眼射雷射打飛旁邊的人<br><i>絕招・針筒超人</i>：變身直直往前飛，狂射針筒飛彈！'
  },
  editor: {
    name: '山頂小編', type: 'hero', col: '#4fc3f7', port: 'img/p_editor.png', hp: 130, h: 48,
    stamUse: .33, stamRegen: 1.5,   // 特別能跑：體力只耗三分之一
    atk: { kind: 'water', front: 900, back: 250, dx: .7, cd: .55, dmg: 8, n: 2, pow: .55, sfx: 'water' },   // 沒有攻擊性：水槍只能把人噴開
    sp: { kind: 'cry', dur: 4.2, label: '哭哭衝撞' },
    atkLines: ['水槍攻擊！', '噴你喔～', '小編也是會生氣的！'], spLine: '嗚嗚…我想下班啊！', hurtLines: ['為什麼又是我…', '嗚嗚嗚…'],
    desc: '<b>特長・超能跑</b>：體力幾乎用不完，一直衝刺<br><b>普攻・水槍</b>：沒什麼攻擊力，只能把人噴開<br><i>絕招・哭哭衝撞</i>：哭著急速往前衝，大水波眼淚撞飛身邊所有人！'
  },
  coach: {
    name: '總務主任', type: 'hero', col: '#ffd23f', port: 'img/p_coach.png', hp: 130, h: 48,
    atk: { kind: 'spray', front: 700, back: 300, dx: .75, cd: .6, dmg: 30, n: 4, sfx: 'spray' },
    sp: { kind: 'truck', dur: 4.6, label: '小貨車衝阿' },
    atkLines: ['防蚊噴霧！', '滅蚊高手出動！', '蚊子跟你都給我走！'], spLine: '小貨車，衝阿！！', hurtLines: ['哎唷我的老腰！', '是你撞我吧！'],
    desc: '<b>普攻・防蚊噴霧</b>：對旁邊的人狂噴防蚊液<br><i>絕招・小貨車</i>：召喚小貨車，站在車頂大喊衝阿，撞飛所有人！'
  },
  rhino: {
    name: '裝甲犀牛', type: 'kaijin', col: '#ff9800', hp: 220, h: 58, cruise: 7700, pts: 70,
    atk: { kind: 'horn', front: 650, back: 150, dx: .5, cd: 1.3, dmg: 26, n: 2, pow: 1.4, sfx: 'horn' },
    lines: ['衝撞！衝撞！', '誰都擋不住我！', '操場是我的跑道！']
  },
  typhoon: {
    name: '颱風怪人', type: 'kaijin', col: '#90a4ae', hp: 200, h: 60, cruise: 7400, pts: 70,
    atk: { kind: 'wind', front: 900, back: 400, dx: .9, cd: 1.6, dmg: 20, n: 4, pow: 1.2, sfx: 'wind' },
    lines: ['颱風來囉～', '把你吹飛！', '呼呼呼～']
  },
  virus: {
    name: '病毒怪人', type: 'kaijin', col: '#ab47bc', hp: 200, h: 56, cruise: 7300, pts: 70,
    atk: { kind: 'spore', front: 800, back: 400, dx: .8, cd: 1.4, dmg: 22, n: 3, pow: 1.1, sfx: 'spore' },
    lines: ['病毒擴散～嘿嘿嘿！', '咳咳！感冒光線！', '你逃不掉的！']
  },
  president: {
    name: '怪獸社長', type: 'boss', col: '#ff1744', hp: 420, h: 68, cruise: 8000, pts: 200,
    atk: { kind: 'quake', front: 900, back: 600, dx: 1.1, cd: 2.0, dmg: 34, n: 6, pow: 1.6, sfx: 'quake' },
    lines: ['本社長最強！', '全部給我趴下！', '這座操場是我的！哈哈哈！']
  },
  minion: {
    name: '小怪', type: 'minion', col: '#9e86c8', hp: 30, h: 36, pts: 10,
    atk: { kind: 'punch', front: 380, back: 200, dx: .42, cd: 1.4, dmg: 8, n: 1, pow: .8, sfx: 'punch' },
    lines: ['ㄍㄧㄍㄧ！', '嘎嘎！', '咿～！']
  },
};
const HEROES = ['witch', 'principal', 'editor', 'coach'];
const N_MINION = 34;

// ================= 跑道 =================
const SEGS = [];
function addRoad(n, curve) {
  const ease = 60;
  for (let i = 0; i < n; i++) {
    let c = curve;
    if (curve) { if (i < ease) c = curve * (i / ease); else if (i > n - ease) c = curve * ((n - i) / ease); }
    SEGS.push({ i: SEGS.length, curve: c, deco: [] });
  }
}
addRoad(150, 0); addRoad(300, -3.4); addRoad(300, 0); addRoad(300, -3.4); addRoad(150, 0);
const NSEG = SEGS.length, LEN = NSEG * SEG;
const segAt = i => SEGS[((i % NSEG) + NSEG) % NSEG];
const wrapRel = d => { d = ((d % LEN) + LEN) % LEN; return d > LEN / 2 ? d - LEN : d; };

// 路邊裝飾：化雨台、看台、樹、路燈、旗子、球門、加油布條（圖片：GPT 生成）
const DECO_W = { stage: 3900, center: 4600, robot: 1500, bleach: 3000, tree: 1500, tree2: 1300, tree3: 1300, tree4: 1200, flag: 700 };
function deco(i, k, x) { segAt(i).deco.push({ k, x }); }
(function buildDeco() {
  deco(70, 'stage', 1.95);                               // 化雨台：終點直線外側
  for (let i = 0; i < NSEG; i += 4) {
    const home = i < 150 || i >= 1050;
    if (home) { if (!(i > 40 && i < 100)) deco(i, 'bleach', 2.4); }
    else if (i % 12 === 0) deco(i, pick(['tree', 'tree2', 'tree3', 'tree4']), rnd(1.6, 2.2));
    if (i % 16 === 8) deco(i, 'flag', -1.35);
    if (i % 24 === 0 && !home) deco(i, pick(['tree', 'tree2', 'tree4']), rnd(2.6, 3.4));
    if (i % 36 === 18 && !home) deco(i, pick(['tree2', 'tree3']), rnd(-3.2, -2.4));
  }
})();

let OBS = [];
function buildObs() {
  OBS = [];
  for (let n = 0; n < 22; n++) {
    const k = Math.random() < .55 ? 'hurdle' : 'cone';
    OBS.push({ k, v: pick(['', '2', '3']), z: rnd(60, NSEG - 20) * SEG, x: laneX(Math.floor(rnd(0, LANES))), w: k === 'hurdle' ? .33 : .18, broken: 0, h: 0, vh: 0, vx: 0, rot: 0 });
  }
}

// ================= 遊戲狀態 =================
let S = null, state = 'title', heroSel = 'witch', paused = false;
const keys = {}, pressed = {};
const joy = { x: 0, y: 0, on: false };
let shake = 0, flash = 0, hitStop = 0, hsGap = 9;
function stopFor(v) { if (hsGap < .12 && v < .09) return; hitStop = Math.max(hitStop, v); }   // 連續命中時不要一下接一下地頓，看起來會像卡住
let punchX = 0, punchY = 0, punchT = 9, zoomP = 0, smackN = 0;   // 命中時鏡頭沿攻擊方向推一下、微微放大；smackN：同一格的撞擊聲數量

function makeRunner(key, isPlayer, lane, dist) {
  const d = CH[key];
  return {
    key, isPlayer, d, type: d.type, name: d.name, col: d.col, isHero: d.type === 'hero',
    hp: d.hp, hpMax: d.hp, x: laneX(lane) + rnd(-.08, .08), dist, speed: 0,
    cruise: isPlayer ? 7200 : d.cruise || (d.type === 'hero' ? rnd(6900, 7500) : rnd(5600, 7000)),
    stam: 100, tired: false, gauge: isPlayer ? 25 : rnd(0, 30),
    atkT: 0, atkCd: isPlayer ? 0 : rnd(.5, 2), queuedSide: 0, atkSide: 1, atkHit: false, ko: null, sp: null, spUsed: false, dodge: 0, dodgeCd: 0, dodgeDir: 1, inv: 0,
    finished: false, finishT: 0, anim: rnd(0, 4), kos: 0, pts: 0, downs: 0, laneT: lane, aiT: rnd(1, 3), say: null, trip: 0,
    aggr: d.type === 'minion' ? rnd(.6, 1.2) : rnd(.8, 1.3), lap: 0, scale: d.h / 48, sprintT: 0,
  };
}
function startRace() {
  buildObs();
  const R = [], me = makeRunner(heroSel, true, 2, 0);
  HEROES.filter(k => k !== heroSel).forEach((k, i) => R.push(makeRunner(k, false, [0, 5, 3][i], [900, 1500, 300][i])));
  ['rhino', 'typhoon', 'virus'].forEach((k, i) => R.push(makeRunner(k, false, [1, 4, 2][i], [3500, 6500, 11000][i])));
  R.push(makeRunner('president', false, 3, 16000));
  // 小怪一小隊一小隊（4～6 隻）擋在跑道上，平均散在整圈：遠遠就看得到前面一群，衝進去一次打飛一整隊
  const NSQ = 7;
  for (let i = 0, sq = 0; i < N_MINION; sq++) {
    const n = Math.min(N_MINION - i, 4 + (sq % 3)), lane0 = Math.floor(rnd(0, LANES - 2)), z0 = 1100 + sq * (LEN * .92 / NSQ) + rnd(-200, 200);
    for (let j = 0; j < n; j++, i++) R.push(makeRunner('minion', false, lane0 + (j % 3), z0 + Math.floor(j / 3) * 140 + rnd(-50, 50)));
  }
  R.push(me);
  S = { R, me, t: 0, count: 3.4, fx: [], proj: [], nums: [], feed: [], camX: me.x * ROADW, bgOff: 0, placeOrder: [], over: 0, resultShown: false, msg: null, combo: 0, comboT: 0, bestCombo: 0, target: null, targetT: 0 };
  state = 'race'; paused = false; camD = CAMD; zoomP = 0; punchT = 9; hitStop = 0; hsGap = 9;
  music('battle'); sfx('round_start');
}

// ================= 輸入：鍵盤、左邊香菇頭、右邊四顆按鈕 =================
// 部分手機瀏覽器會在 touchend 啟動雙點縮放。戰鬥按鍵已透過 pointer 事件處理。
let lastTap = null;
document.addEventListener('touchend', e => {
  const point = e.changedTouches[0];
  if (!point || !e.cancelable) return;
  const previous = lastTap;
  lastTap = { x: point.clientX, y: point.clientY, time: e.timeStamp };
  if (e.target.closest('#joy,.rb') || e.touches.length) {
    e.preventDefault();
    return;
  }
  if (previous && e.timeStamp - previous.time < 350 &&
      Math.hypot(point.clientX - previous.x, point.clientY - previous.y) < 40) {
    e.preventDefault();
    // 取消瀏覽器合成的 click 後，仍讓實際點到的選單按鈕收到第二下。
    const button = e.target.closest('button,.card,#bPause,#bMute');
    if (button && button.contains(document.elementFromPoint(point.clientX, point.clientY))) button.click();
  }
}, { passive: false });
document.addEventListener('dblclick', e => e.preventDefault());
const KEYMAP = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', KeyZ: 'atkl', KeyJ: 'atkl', KeyC: 'atkr', KeyL: 'atkr', KeyX: 'sp', KeyK: 'sp', Space: 'sp', ShiftLeft: 'up', Escape: 'esc', KeyP: 'esc', KeyM: 'mute' };
addEventListener('keydown', e => { const k = KEYMAP[e.code]; if (!k) return; e.preventDefault(); if (!keys[k]) pressed[k] = true; keys[k] = true; });
addEventListener('keyup', e => { const k = KEYMAP[e.code]; if (!k) return; keys[k] = false; });
document.querySelectorAll('.rb').forEach(b => {
  const k = b.dataset.k;
  b.addEventListener('pointerdown', e => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch (_) { } if (!keys[k]) pressed[k] = true; keys[k] = true; b.classList.add('on'); });
  const off = e => { e.preventDefault(); keys[k] = false; b.classList.remove('on'); };
  b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off);
});
(function joystick() {
  const base = $('joy'), knob = $('knob'); let id = null;
  const move = e => {
    const r = base.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, R = r.width / 2;
    let dx = (e.clientX - cx) / R, dy = (e.clientY - cy) / R; const m = Math.hypot(dx, dy); if (m > 1) { dx /= m; dy /= m; }
    joy.x = dx; joy.y = dy; knob.style.transform = `translate(${dx * 52}px,${dy * 52}px)`;
  };
  base.addEventListener('pointerdown', e => { e.preventDefault(); id = e.pointerId; try { base.setPointerCapture(id); } catch (_) { } joy.on = true; move(e); });
  base.addEventListener('pointermove', e => { if (e.pointerId === id) move(e); });
  const end = e => { if (e.pointerId !== id) return; id = null; joy.on = false; joy.x = joy.y = 0; knob.style.transform = ''; };
  base.addEventListener('pointerup', end); base.addEventListener('pointercancel', end);
})();
function playerInput() {
  const jx = joy.on ? joy.x : 0, jy = joy.on ? joy.y : 0;
  return {
    steer: clamp((keys.right ? 1 : 0) - (keys.left ? 1 : 0) + (Math.abs(jx) > .15 ? jx * 1.25 : 0), -1, 1),
    up: !!keys.up || jy < -.55, down: !!keys.down || jy > .6,
  };
}

// ================= 戰鬥 =================
function say(r, t, dur) { r.say = { t, life: dur || 1.6 }; }
function addNum(r, t, col, big) { S.nums.push({ r, y: 700 * r.scale, t: 0, txt: t, col, big, k: S.nums.filter(n => n.t < .05).length }); }   // 傷害數字：出現時定在畫面上那個位置往上飄，不留在跑道上
// 右側字卡：標籤（擊破／秒殺／擊飛／全滅…）＋對象＋分數，彈出來再滑走
function addFeed(name, who, tag, tagCol, pts, big) { S.feed.unshift({ who, name, tag, tagCol, pts, life: 3.5, t: 0, big }); if (S.feed.length > 5) S.feed.length = 5; }
function gainGauge(r, v) { if (r.sp) return; const b = r.gauge; r.gauge = Math.min(100, r.gauge + v); if (r.isPlayer && r.gauge > b) S.gaugePop = { v: Math.round((S.gaugePop && S.gaugePop.t < .5 ? S.gaugePop.v : 0) + r.gauge - b), t: 0 }; }
// 鏡頭被打一下：沿著攻擊方向推出去再彈回來，加一點點放大（HUD 不動）
function camPunch(dir, amp, zoom) {
  if (amp >= Math.abs(punchX) * Math.exp(-punchT * 14)) { punchX = dir * amp; punchY = -amp * .35; punchT = 0; }
  zoomP = Math.max(zoomP, zoom);
}
// 命中爆點：黏在被打的人身上（不會留在原地被主角跑過去、衝到鏡頭前）
function hitBurst(t, big) { addFx({ k: 'hit', fol: t, z: t.dist, x: t.x, y: 380 * t.scale, life: big ? .2 : .15, big, rot: rnd(0, 6) }); }
function smack(out) { if (smackN++ < 2) sfx(out ? 'knock_out' : 'smack', out ? .45 : .5, rnd(.92, 1.1)); }   // 同一格最多兩聲，音高略有變化
// chain：被打飛的人撞到別人（人體保齡球）
function knock(t, dir, pow, by, dmg, chain) {
  if (t.ko || t.sp || t.inv > 0 || t.dodge > 0) return;
  if (t.type === 'boss') pow *= .7;                       // 社長很重，比較不會飛
  const heavyT = t.type !== 'minion' && !t.isPlayer;       // 大隻的：怪人、社長、其他主角
  const light = !!by && by.isPlayer && !by.sp && pow < 1.3 && !chain;                       // 玩家的普通攻擊
  const fin = light && heavyT && t.stagBy === by && t.stagT > 0 && (t.stagN || 0) >= 2;      // 連續第三下：收尾重擊
  dmg = Math.round(dmg * rnd(.9, 1.15) * (t.isPlayer && by && by.sp ? .5 : 1) * (fin ? 1.5 : 1));   // 電腦放絕招打到玩家：傷害減半；收尾重擊 1.5 倍
  t.hp -= dmg;
  const out = t.hp <= 0, oneShot = out && t.hp + dmg >= t.hpMax;
  const mine = (by && by.isPlayer) || t.isPlayer;
  if (t.isPlayer && !out && !(by && by.sp)) {   // 玩家被普通攻擊：只踉蹌一下（閃白、減速、往旁邊歪），不會整個倒地
    t.speed *= .6; t.inv = .9; t.hitT = .16; t.atkT = 0; t.x = clamp(t.x + dir * .12, -1.45, 1.45);
    addNum(t, '-' + dmg, '#ff6b6b', false); smack(false);
    if (by) gainGauge(by, 8);
    hitBurst(t, false);
    stopFor(.05); shake = Math.max(shake, .12); camPunch(dir, 7, .02);
    if (Math.random() < .5) say(t, pick(['好痛！', '哇！', '可惡！', '別擋路！']), .8);
    if (navigator.vibrate) try { navigator.vibrate(20); } catch (_) { }
    return false;
  }
  if (by) { gainGauge(by, 8); if (by.isPlayer) { S.target = t; S.targetT = 5; } }
  if (by && !by.ko) {   // 打人的好處：打中回一點血；打倒就加速＋回比較多血
    const heal = out ? (t.type === 'minion' ? 8 : t.type === 'boss' ? 40 : 20) : 2;
    const before = by.hp; by.hp = Math.min(by.hpMax, by.hp + heal);
    if (out) { by.boost = Math.max(by.boost || 0, t.type === 'minion' ? 1.2 : 2.2); by.speed = Math.max(by.speed, by.cruise + 1500); }
    if (by.isPlayer && out && by.hp > before) addNum(by, '+' + Math.round(by.hp - before), '#5cff7a', true);   // 回血數字只在打倒時出現，平常不擠在爆點旁邊
    if (by.isPlayer && out) S.boostMsg = 1;
  }
  // 大隻的被玩家普通攻擊打中：前兩下只是硬直（不飛、不無敵、出手被打斷），可以接著連打；第三下才打飛
  if ((light || chain) && heavyT && !out && !fin) {
    if (light) { t.stagN = t.stagBy === by && t.stagT > 0 ? (t.stagN || 0) + 1 : 1; t.stagBy = by; t.stagT = .65; }
    t.stun = chain ? .1 : t.stagN >= 2 ? .16 : .12; t.stunDir = dir; t.hitT = .14; t.atkT = 0; t.atkCd = Math.max(t.atkCd, .45);
    if (by) { if (t.preSp == null) t.preSp = t.speed; t.speed = by.speed; }   // 硬直那一瞬間跟著打人的一起往前（才接得到下一下），硬直結束就回到原本的速度再慢一成
    t.x = clamp(t.x + dir * .03, -1.45, 1.45);
    addNum(t, '-' + dmg, by && by.isPlayer ? '#ffe14d' : '#ff6b6b', false); smack(false); hitBurst(t, false);
    if (mine && !chain) {
      stopFor(.04); camPunch(dir, 3, .012); shake = Math.max(shake, .05);
      if (navigator.vibrate) try { navigator.vibrate(15); } catch (_) { }
    }
    if (t.isHero && Math.random() < .25) say(t, pick(t.d.hurtLines));
    return false;
  }
  // 打飛：跟著打人的那一方一起往前飛（相對速度慢慢衰減），在畫面裡看得到他飛出去、落地、滑行，再被追過
  const carried = !t.isPlayer && !!by && by.isPlayer;   // 只有玩家打飛的才往前帶（為了留在畫面裡）；對手互毆照原本的算法，不然整群會跑得比原版快
  t.stagN = 0; t.stun = 0; t.preSp = null; t.aura = 0; t.auraOn = false; t.auraPop = 0;
  t.ko = { t: out ? (t.isPlayer ? 2.2 : 3.2) : 1.1 + pow * .2, h: 0, vh: (out ? 1900 : 1300) * (fin ? 1.25 : 1) * pow / Math.max(1, t.scale * .9), vx: dir * (carried ? .75 : 1.5) * pow, spin: 0, dir, out,
    by: carried ? by : null, rel: out || fin ? 1500 : 1100, bowl: !!by && by.isPlayer && !chain };
  if (carried) { t.speed = by.speed + t.ko.rel; t.ko.t += t.ko.vh / 1800; } else t.speed *= .25;   // 空中是被帶著往前飛（不算落後），倒地時間補上飛行時間，被打飛的代價才跟原本一樣
  t.atkT = 0; t.gauge = Math.min(100, t.gauge + 6);
  addNum(t, '-' + dmg, by && by.isPlayer ? '#ffe14d' : '#ff6b6b', out);
  if (out) {
    t.downs++;
    if (by) {
      by.kos++; by.pts += t.d.pts || 50; gainGauge(by, t.type === 'minion' ? 10 : 18);
      if (by.isPlayer) {
        const tag = by.sp ? ['絕招', '#ff4fa3'] : t.type === 'boss' ? ['討伐', '#9c4dff'] : chain ? ['撞飛', '#00a3c4'] : oneShot ? ['秒殺', '#ff3d3d'] : pow >= 1.3 ? ['擊飛', '#ff8f00'] : ['擊破', '#e53935'];
        addFeed(t.name, t.key, tag[0], tag[1], t.d.pts || 50, t.type !== 'minion');
        S.combo++; S.comboT = 3; S.comboPop = 0; S.bestCombo = Math.max(S.bestCombo, S.combo);
        if (t.type !== 'minion') { S.msg = { t: '擊破 ' + t.name + '！', life: 1.8 }; flash = .15; }
      }
    }
  }
  smack(out);
  if (fin && by.isPlayer) addFx({ k: 'tag', fol: t, z: t.dist, x: t.x, y: 620 * t.scale, life: .6, txt: '重擊！', col: '#ff8f00', big: true });
  t.hitT = .14;                                                       // 被打的人：閃白＋抖動
  const big = out || fin || heavyT;
  hitBurst(t, big);
  if (mine && !chain) {                                                // 打擊感：依輕重分級的停頓、有方向的鏡頭位移、手機震動
    const top = out && heavyT;
    stopFor(top ? .1 : big ? .07 : .05);
    if (by && by.isPlayer) camPunch(dir, top ? 9 : big ? 6 : 4, top ? .035 : .02);
    if (navigator.vibrate) try { navigator.vibrate(out ? 45 : 25); } catch (_) { }
  }
  if (t.isPlayer) { shake = .35; if (out) S.msg = { t: '被擊倒了！', life: 1.6 }; else if (Math.random() < .6) say(t, pick(t.d.hurtLines)); }
  else if (by && by.isPlayer) { shake = Math.max(shake, out ? .16 : .08); if (t.isHero && Math.random() < .5) say(t, pick(t.d.hurtLines)); }
  return out;
}
function zoneTargets(r, def, side) {
  const out = [];
  for (const o of S.R) {
    if (o === r || o.ko || o.sp) continue;
    if (!r.isPlayer && !o.isPlayer && o.type === r.type && r.type !== 'hero') continue;   // 小怪不打小怪、怪人不打怪人
    if (!r.isPlayer && !r.isHero && !o.isPlayer && !o.isHero) continue;                  // 怪物只打主角群
    const dz = wrapRel(o.dist - r.dist), dx = o.x - r.x;
    if (dz < -def.back || dz > def.front || Math.abs(dx) > def.dx) continue;
    if (side) {   // 出手是從正前方掃到左邊（或右邊）：正前方的人打得到，身後、另一側打不到
      if (dz < -120) continue;
      if (dx * side < -.2) continue;
    }
    out.push({ o, dz, dx, d: Math.abs(dz) / 1000 + Math.abs(dx) });
  }
  return out.sort((a, b) => a.d - b.d);
}
function attack(r, forceSide) {   // forceSide：玩家按「左打」-1／「右打」1
  if (r.atkCd > 0 || r.ko || r.sp || r.trip > 0 || r.stun > 0) return false;
  const def = r.d.atk, c = zoneTargets(r, def, forceSide || 0);
  const side = forceSide || (c.length ? (Math.sign(c[0].dx) || (r.x > 0 ? -1 : 1)) : r.atkSide);
  r.atkSide = side; r.atkT = .34; r.atkCd = r.isPlayer ? .20 : def.cd; r.atkHit = false;
  r.atkTg = r.isPlayer ? c.map(e => e.o) : null;   // 出手瞬間在範圍裡的人先記下來（見 resolveAttack）
  sfx(def.sfx, r.isPlayer ? .7 : .25);
  if (r.isPlayer && Math.random() < .3) say(r, pick(r.d.atkLines), 1.2);
  else if (!r.isPlayer && r.type !== 'minion' && Math.random() < .25) say(r, pick(r.isHero ? r.d.atkLines : r.d.lines), 1.4);
  const tg = c.length ? c[0].o : null, k = def.kind;
  if (k === 'laser') addFx({ k: 'laser', owner: r, tgt: tg, side, life: .32 });
  if (k === 'water') for (let i = 0; i < 12; i++) addFx({ k: 'drop', z: r.dist + 120, x: r.x + side * .12, y: 380, vz: r.speed + rnd(1500, 3200), vx: side * rnd(.9, 1.6) + (tg ? (tg.x - r.x) * .5 : 0), vy: rnd(-100, 500), life: rnd(.35, .55), delay: i * .015 });
  if (k === 'spray' || k === 'spore' || k === 'wind') for (let i = 0; i < 12; i++) addFx({ k: k === 'spray' ? 'mist' : k === 'spore' ? 'spore' : 'dust', z: r.dist + rnd(0, 300), x: r.x + side * rnd(.1, .3), y: rnd(250, 500), vz: r.speed + rnd(300, 1200), vx: side * rnd(.4, 1) * (k === 'wind' ? 1.6 : 1), vy: rnd(-60, 120), life: rnd(.6, 1), r0: rnd(60, 110) });
  if (k === 'broom' || k === 'punch' || k === 'horn') addFx({ k: 'swoosh', owner: r, side, life: .19, small: k === 'punch' });   // 弧形軌跡：預備完（0.05 秒後）才出現
  if (k === 'quake') { addFx({ k: 'ring', z: r.dist, x: r.x, life: .6, col: '#ff5252' }); const d = wrapRel(S.me.dist - r.dist); if (d < 2500 && d > -2500) shake = .3; }
  return true;
}
function resolveAttack(r) {
  const def = r.d.atk, c = zoneTargets(r, def, def.kind === 'quake' ? 0 : r.atkSide);
  // 衝刺時相對速度很快，出手時還在前面的人到判定那一格可能已經落到身後：出手時記下的人，判定時前後放寬一點，才不會「明明揮到卻沒中」
  if (r.atkTg) for (const o of r.atkTg) {
    if (o.ko || o.sp || c.some(e => e.o === o)) continue;
    const dz = wrapRel(o.dist - r.dist), dx = o.x - r.x;
    if (dz > -def.back - 320 && dz < def.front + 320 && Math.abs(dx) <= def.dx + .1) c.push({ o, dz, dx, d: 9 });
  }
  let kos = 0; c.slice(0, def.n || 1).forEach(t => { if (knock(t.o, Math.sign(t.dx) || r.atkSide, def.pow || 1, r, def.dmg)) kos++; });
  if (r.isPlayer && kos >= 3) { addFeed('一整群', null, '全滅', '#7c4dff', kos * 40, true); r.pts += kos * 40; S.msg = { t: kos + ' 人全滅！', life: 1.3 }; }
}
function special(r) {
  if (r.sp || r.ko || !r.isHero || r.gauge < 100) return false;
  const d = r.d.sp;
  r.gauge = 0; r.sp = { kind: d.kind, t: 0, dur: d.dur, n: 0, fired: false };
  r.atkT = 0; r.trip = 0; r.spUsed = true;
  say(r, r.d.spLine, 2.2);
  if (r.isPlayer) { flash = .25; S.msg = { t: '絕招・' + d.label + '！', life: 1.6 }; }
  sfx('sp_' + d.kind, r.isPlayer ? .9 : .4);
  return true;
}
const SPD = 60; // 絕招傷害
function updateSpecial(r, dt) {
  const s = r.sp; s.t += dt;
  if (s.kind === 'ten') {   // 豪鬼主任：騎上掃把起飛，一路連發粉紅光球（會追人）
    if (s.t >= .5) {
      if (!s.fired) { s.fired = true; sfx('ten_launch', r.isPlayer ? .7 : .3); if (r.isPlayer) { flash = .2; shake = .2; } }
      s.n -= dt;
      if (s.n <= 0) {
        s.n = .11;
        const near = S.R.filter(o => o !== r && !o.ko && !o.sp && wrapRel(o.dist - r.dist) > -300 && wrapRel(o.dist - r.dist) < 6000).sort((a, b) => wrapRel(a.dist - r.dist) - wrapRel(b.dist - r.dist));
        const tg = near.length ? near[Math.floor(Math.random() * Math.min(5, near.length))] : null, sd = Math.random() < .5 ? -1 : 1;
        addProj({ k: 'orb', owner: r, tgt: tg, z: r.dist + 100, x: r.x + sd * .12, y: 560, vz: r.speed + rnd(4500, 6500), vx: sd * rnd(.6, 1.4), life: 1.6 });
        if (Math.random() < .5) sfx('orb', r.isPlayer ? .22 : .08);
      }
      if (Math.random() < .6) addFx({ k: 'steam', z: r.dist - 150, x: r.x + rnd(-.08, .08), y: rnd(380, 520), vz: r.speed * .7, vx: rnd(-.15, .15), vy: rnd(-60, 60), life: .5, r0: rnd(30, 55) });   // 掃把尾巴的粉紅尾煙
      ram(r, 250, .35, 1.2);
    }
  }
  if (s.kind === 'syringe') {
    s.n -= dt;
    if (s.n <= 0) {
      s.n = .18;
      const ahead = S.R.filter(o => o !== r && !o.ko && !o.sp && wrapRel(o.dist - r.dist) > -200 && wrapRel(o.dist - r.dist) < 7000).sort((a, b) => wrapRel(a.dist - r.dist) - wrapRel(b.dist - r.dist));
      const tg = ahead.length ? ahead[Math.floor(Math.random() * Math.min(4, ahead.length))] : null;
      addProj({ k: 'missile', owner: r, tgt: tg, z: r.dist + 200, x: r.x + rnd(-.15, .15), y: 450, vz: r.speed + 6000, vx: rnd(-.6, .6), life: 1.8 });
      sfx('missile', r.isPlayer ? .3 : .12);
    }
    ram(r, 300, .4, 1.3);
  }
  if (s.kind === 'cry') {
    if (!r.say || r.say.life <= 0) say(r, pick(['我想下班啊！', '我想下班啊！！', '嗚嗚嗚…我想下班啊～！', '讓我下班啦！']), .9);   // 邊哭邊喊
    if (Math.random() < .15) addFx({ k: 'tear', z: r.dist + 50, x: r.x + rnd(-.08, .08), y: 560, vz: r.speed * .8, vx: rnd(-.9, .9), vy: rnd(300, 600), life: .6 });
    s.n -= dt;
    if (s.n <= 0) {
      s.n = .32; addFx({ k: 'ring', z: r.dist, x: r.x, life: .45 });
      for (const o of S.R) { if (o === r) continue; const dz = wrapRel(o.dist - r.dist), dx = o.x - r.x; if (dz > -500 && dz < 700 && Math.abs(dx) < .75) knock(o, Math.sign(dx) || 1, 1.4, r, SPD); }
    }
  }
  if (s.kind === 'truck') {
    if (s.t > 2.2 && !s.fired) { s.fired = true; say(r, '衝阿～！大家閃開～！', 1.6); }
    if (Math.random() < .5) addFx({ k: 'dust', z: r.dist - 100, x: r.x + rnd(-.3, .3), y: 30, vz: r.speed * .6, vx: rnd(-.3, .3), vy: rnd(60, 160), life: .6, r0: rnd(50, 90) });
    ram(r, 650, .62, 1.6);
  }
  if (s.t >= s.dur) { r.sp = null; r.speed = Math.min(r.speed, 10500); }
}
function ram(r, front, dxw, pow) {
  for (const o of S.R) { if (o === r) continue; const dz = wrapRel(o.dist - r.dist), dx = o.x - r.x; if (dz > -150 && dz < front && Math.abs(dx) < dxw) knock(o, Math.sign(dx) || (Math.random() < .5 ? -1 : 1), pow, r, SPD); }
  for (const ob of OBS) { if (ob.broken > 0) continue; const dz = wrapRel(ob.z - r.dist), dx = ob.x - r.x; if (dz > -100 && dz < front && Math.abs(dx) < dxw + ob.w / 2) breakObs(ob, Math.sign(dx) || 1); }
}
function breakObs(ob, dir) { ob.broken = 10; ob.h = 0; ob.vh = 1400; ob.vx = dir * 1.2; ob.rot = 0; sfx('obstacle', .3); }
function addFx(f) { f.t = 0; S.fx.push(f); }
function addProj(p) { p.t = 0; S.proj.push(p); }

// ================= 更新 =================
function updateRunner(r, dt, inp) {
  r.atkCd -= dt; r.dodgeCd -= dt; r.inv -= dt; r.hitT = (r.hitT || 0) - dt;
  if (r.say) { r.say.life -= dt; if (r.say.life <= 0) r.say = null; }
  if (r.stagT > 0) { r.stagT -= dt; if (r.stagT <= 0) r.stagN = 0; }
  if (r.ko) {
    const k = r.ko; k.t -= dt; k.vh -= 3600 * dt; k.h += k.vh * dt;
    if (k.h <= 0) {
      if (!k.landed) {   // 落地：揚塵，離主角近的話地面震一下
        k.landed = true;
        for (let i = 0; i < 4; i++) addFx({ k: 'dust', z: r.dist + rnd(-60, 60), x: r.x + rnd(-.08, .08), y: 20, vz: r.speed * .5, vx: rnd(-.4, .4), vy: rnd(60, 160), life: .4, r0: rnd(40, 70) });
        if (!r.isPlayer && Math.abs(wrapRel(r.dist - S.me.dist)) < 1800) shake = Math.max(shake, .05);
      }
      if (k.vh < -900 && !k.bounced) { k.bounced = true; k.h = 1; k.vh *= -.3; }   // 第一次落地彈一下，才有重量
      else { k.h = 0; k.vh = 0; }
    }
    const air = k.h > 0;
    if (air && k.by && !k.bounced) { k.rel *= Math.pow(.04, dt); if (!k.by.ko) r.speed = k.by.speed + k.rel; }   // 空中：跟著打人的一起前進，領先的速度慢慢收掉
    else r.speed = air ? Math.max(0, r.speed - 3600 * dt) : Math.max(0, r.speed * Math.pow(.002, dt) - 6000 * dt);   // 落地後急煞、滑一小段，被主角追過
    if (air) k.airT = (k.airT || 0) + dt; else k.tLand = (k.tLand || 0) + dt;
    r.x += k.vx * dt; k.vx *= Math.pow(.2, dt); k.spin += dt * (air && k.airT > .14 ? 14 : 0) * k.dir;           // 剛飛起來先維持清楚的姿勢，再開始翻
    r.x = clamp(r.x, -1.7, 1.7); r.dist += r.speed * dt;
    if (air && k.bowl) for (const o of S.R) {   // 人體保齡球：飛出去的人撞到前面的人（只傳一層）
      if (o === r || o === k.by || o.ko || o.sp || o.isPlayer || o.inv > 0) continue;
      if (Math.abs(wrapRel(o.dist - r.dist)) < 170 && Math.abs(o.x - r.x) < .16) { k.bowl = false; knock(o, Math.sign(o.x - r.x) || k.dir, .9, k.by, 16, true); break; }
    }
    if (k.t <= 0) { r.ko = null; r.speed = 1500; r.inv = r.isPlayer ? 2.2 : 1; if (k.out) r.hp = r.hpMax; }   // 玩家爬起來有比較久的無敵
    return;
  }
  if (r.trip > 0) { r.trip -= dt; r.speed = Math.max(0, r.speed - (r.isPlayer ? 5000 : 12000) * dt); r.dist += r.speed * dt; return; }
  if (r.stun > 0) {   // 硬直：不能出手、不能換道，但照樣往前
    r.stun -= dt; r.dist += r.speed * dt; r.anim += dt * 3;
    if (r.stun <= 0 && r.preSp != null) { r.speed = Math.min(r.speed, r.preSp * .9); r.preSp = null; }
    return;
  }
  if (r.sp) updateSpecial(r, dt);
  const sprinting = inp.up && !r.tired && !r.sp && !r.finished;
  if (sprinting) { r.stam -= 24 * (r.d.stamUse || 1) * dt; if (r.stam <= 0) { r.stam = 0; r.tired = true; } }
  else { r.stam = Math.min(100, r.stam + 15 * (r.d.stamRegen || 1) * dt); if (r.tired && r.stam >= 35) r.tired = false; }
  const auraOn = sprinting || r.boost > 0;   // 衝刺氣場：起跑那一下爆開（光圈＋氣焰放大），之後貼著身體燒
  if (auraOn && !r.auraOn && (r.aura || 0) < .3) { r.auraPop = 1; if (r.isPlayer) { zoomP = Math.max(zoomP, .018); sfx('wind', .3, 1.3); } }
  r.auraOn = auraOn; r.aura = clamp((r.aura || 0) + (auraOn ? dt * 6 : -dt * 3.5), 0, 1);
  if (r.auraPop > 0) r.auraPop = Math.max(0, r.auraPop - dt * 2.8);
  let tgt = r.cruise;
  if (sprinting) tgt = r.isPlayer ? 10400 : r.cruise + 2400;
  if (inp.down) tgt = 3800;
  if (Math.abs(r.x) > 1.14) tgt = Math.min(tgt, 4200);
  if (r.boost > 0) {   // 打倒人的加速獎勵
    r.boost -= dt; tgt = Math.max(tgt, (r.isPlayer ? 10400 : r.cruise + 2400) + 2600);
    if (Math.random() < .5) addFx({ k: 'dust', z: r.dist - 120, x: r.x + rnd(-.1, .1), y: 30, vz: r.speed * .5, vx: rnd(-.2, .2), vy: rnd(40, 120), life: .4, r0: rnd(40, 70) });
  }
  if (r.sp) tgt = { syringe: 17500, cry: 16000, truck: 15500, ten: 15000 }[r.sp.kind];
  if (r.finished) tgt = r.isPlayer ? 3000 : 5200;
  const acc = r.speed < tgt ? (r.sp || r.boost > 0 ? 14000 : 5200) : 7000;
  r.speed = r.speed < tgt ? Math.min(tgt, r.speed + acc * dt) : Math.max(tgt, r.speed - acc * dt);
  if (r.dodge > 0) { r.dodge -= dt; r.x += r.dodgeDir * 3.2 * dt; }
  r.x += (inp.steer || 0) * (r.sp ? 1.9 : 1.45) * dt;
  r.x -= segAt(Math.floor(r.dist / SEG)).curve * (r.speed / 10000) * (r.speed / 10000) * dt * .1;
  r.x = clamp(r.x, -1.45, 1.45);
  r.dist += r.speed * dt;
  r.anim += dt * (2 + r.speed / 900);
  const stp = Math.floor(r.anim);   // 玩家衝刺、加速時每踏一步腳下揚一小團塵（留在路面，被自己跑離）
  if (stp !== r._stp) { r._stp = stp; if (r.isPlayer && !r.sp && (sprinting || r.boost > 0)) addFx({ k: 'dust', z: r.dist - 60, x: r.x + rnd(-.05, .05), y: 14, vz: r.speed * .3, vx: rnd(-.14, .14), vy: rnd(50, 110), life: .28, r0: rnd(24, 38) }); }
  r.lean =(r.lean || 0) + ((inp.steer || 0) - (r.lean || 0)) * Math.min(1, dt * 8);   // 轉彎時身體往那邊倒
  if (!r.face) r.face = r.isPlayer ? 1 : (Math.random() < .5 ? -1 : 1);                 // 面向：往左跑就面向左
  if (r.lean < -.2) r.face = -1; else if (r.lean > .2) r.face = 1;
  r.gauge = Math.min(100, r.gauge + (r.isPlayer ? 2.4 : 1.5) * dt);
  if (r.atkT > 0) { r.atkT -= dt * (r.isPlayer ? 1.5 : 1); if (!r.atkHit && r.atkT < .22) { r.atkHit = true; resolveAttack(r); } }
  if (!r.sp && r.dodge <= 0) for (const ob of OBS) {
    if (ob.broken > 0) continue;
    const dz = wrapRel(ob.z - r.dist);
    if (dz > -r.speed * dt - 10 && dz <= 0 && Math.abs(ob.x - r.x) < ob.w / 2 + .06) {
      if (r.type === 'boss' || r.type === 'kaijin') { breakObs(ob, r.x > ob.x ? -1 : 1); break; }   // 怪人直接撞爛
      r.trip = r.isPlayer ? .35 : .75; r.speed *= r.isPlayer ? .6 : .3; breakObs(ob, r.x > ob.x ? -1 : 1); ob.broken = 6;   // 玩家只絆一下
      if (r.isPlayer) { shake = .25; say(r, pick(['哎呀！', '誰放的跨欄！', '痛痛痛…']), 1.2); }
      break;
    }
  }
}
function dodge(r, dir) {
  if (r.dodgeCd > 0 || r.ko || r.sp) return;
  r.dodge = .28; r.dodgeCd = 1.2; r.dodgeDir = dir || (r.x > 0 ? -1 : 1); sfx('dodge', .5);
  addFx({ k: 'dust', z: r.dist, x: r.x, y: 20, vz: r.speed * .7, vx: -r.dodgeDir * .4, vy: 80, life: .4, r0: 70 });
}
function aiInput(r, dt) {
  const inp = { up: false, down: false, steer: 0 };
  if (r.finished) return inp;
  r.aiT -= dt;
  const behind = S.me.dist - r.dist, base = r.cruise0 || (r.cruise0 = r.cruise);
  if (r.type === 'minion') r.cruise = clamp(base + (behind > 4000 ? 2600 : behind < -9000 ? -1500 : 0), 4500, 9800);
  else r.cruise = clamp(base + (behind > 3000 ? 1600 : behind < -6000 ? -1000 : 0), 5200, 9400);
  if (r.stam > 70 && Math.random() < dt * .35) r.sprintT = rnd(1, 2.5);
  if (r.sprintT > 0) { r.sprintT -= dt; inp.up = true; }
  if (r.type !== 'boss' && r.type !== 'kaijin') for (const ob of OBS) {
    if (ob.broken > 0) continue;
    const dz = wrapRel(ob.z - r.dist);
    if (dz > 0 && dz < 2600 && Math.abs(ob.x - laneX(r.laneT)) < ob.w / 2 + .12) { r.laneT = clamp(r.laneT + (r.laneT < 3 ? 1 : -1) * (Math.random() < .8 ? 1 : -1), 0, LANES - 1); break; }
  }
  if (r.aiT <= 0) {
    r.aiT = rnd(1.8, 4);
    const meRel = wrapRel(S.me.dist - r.dist);
    if (!r.isHero && Math.abs(meRel) < 2500 && Math.random() < .6 * r.aggr) r.laneT = clamp(Math.round((S.me.x + 1) * LANES / 2 - .5), 0, LANES - 1);
    else { const near = zoneTargets(r, { front: 1800, back: 600, dx: 1.2 }, 0)[0]; if (near && Math.random() < .5 * r.aggr) r.laneT = clamp(Math.round((near.o.x + 1) * LANES / 2 - .5), 0, LANES - 1); else if (Math.random() < .4) r.laneT = clamp(r.laneT + (Math.random() < .5 ? -1 : 1), 0, LANES - 1); }
  }
  const tx = laneX(r.laneT);
  inp.steer = r.x < tx - .04 ? .8 : r.x > tx + .04 ? -.8 : 0;
  if (r.atkCd <= 0 && zoneTargets(r, r.d.atk, 0).length && Math.random() < dt * 3 * r.aggr) attack(r);
  if (r.isHero && !r.spUsed && r.gauge >= 100 && S.t > 20 && Math.random() < dt * .5) special(r);
  return inp;
}
function update(dt) {
  if (S.count > 0) {
    const before = Math.ceil(S.count); S.count -= dt; const after = Math.ceil(S.count);
    if (after !== before && after > 0) beep(440, .32);                 // 嗶、嗶、嗶
    if (S.count <= 0) { beep(880, .9, true); sfx('start_gun', .7); }  // 嗶～！開跑
    return;
  }
  const me = S.me, R = S.R;
  if (me.ko || me.sp || me.trip > 0 || me.finished) me.queuedSide = 0;
  else if (pressed.atkl || pressed.atkr) me.queuedSide = pressed.atkr ? 1 : -1;
  punchT += dt; smackN = 0;
  if (hitStop > 0) {                                                   // 打中瞬間停頓一下（打擊感）：人和跑道凍住，爆點、數字、鏡頭照常演
    hitStop -= dt; hsGap = 0;
    for (const f of S.fx) if (f.fol) f.t = Math.min(f.life * .98, f.t + dt);
    for (const n of S.nums) n.t = Math.min(.85, n.t + dt);
    return;
  }
  zoomP *= Math.pow(.00002, dt); hsGap += dt;
  S.t += dt;
  const pin = me.finished ? { up: false, down: false, steer: 0 } : playerInput();
  if (!me.finished) {
    if (pressed.sp && special(me)) me.queuedSide = 0;
    const heldSide = keys.atkl && keys.atkr ? me.atkSide : keys.atkl ? -1 : keys.atkr ? 1 : 0;
    const side = me.queuedSide || heldSide;
    if (side && me.atkCd <= 0 && attack(me, side)) me.queuedSide = 0;
  }
  for (const r of R) updateRunner(r, dt, r.isPlayer ? pin : aiInput(r, dt));
  for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) {   // 互相推擠
    const a = R[i], b = R[j]; if (a.ko || b.ko) continue;
    const dz = wrapRel(a.dist - b.dist); if (dz > 160 || dz < -160) continue;
    const dx = a.x - b.x, mn = .12 * Math.max(a.scale, b.scale);
    if (Math.abs(dx) < mn) { const p = (mn - Math.abs(dx)) * .5 * (dx >= 0 ? 1 : -1); a.x += p; b.x -= p; }
  }
  for (const r of R) {
    const lap = Math.floor(r.dist / LEN);
    if (lap > r.lap) { r.lap = lap; if (r.isPlayer && lap < LAPS) { S.banner = { t: lap === LAPS - 1 ? '最後一圈' : '第 ' + (lap + 1) + ' 圈', sub: lap === LAPS - 1 ? '最後衝刺！擋路的全部打飛！' : '還剩 ' + (LAPS - lap) + ' 圈・擊破 ' + me.kos + ' 人', t0: 0 }; sfx('lap_bell', .7); } }
    // 被打飛的人不能「飛過終點」算完賽，要爬起來才算
    if (!r.finished && !r.ko && r.dist >= LAPS * LEN) { r.finished = true; r.finishT = S.t; S.placeOrder.push(r); if (r.isPlayer) { S.over = .01; sfx(S.placeOrder.length <= 3 ? 'win' : 'lose', .8); S.msg = { t: '終點！第 ' + S.placeOrder.length + ' 名', life: 3 }; } }
  }
  if (S.count <= 0 && !me.finished) for (const o of R) {   // 超越／被超越字卡、怪人從後面逼近的警告
    if (o === me || o.type === 'minion') continue;
    const ahead = o.dist > me.dist;
    if (o._ahead != null && o._ahead !== ahead && Math.abs(o.dist - me.dist) < 600 && S.t - (o._passT || -9) > 3) {
      o._passT = S.t;
      if (ahead) addFeed(o.name, o.key, '被超越', '#6d4c9f', 0, false);
      else { addFeed(o.name, o.key, '超越', '#2e9e4f', 20, o.type !== 'hero'); me.pts += 20; }
    }
    o._ahead = ahead;
    if ((o.type === 'kaijin' || o.type === 'boss') && !o.ko) {
      const behind = me.dist - o.dist;
      if (behind > 0 && behind < 2000 && o.speed > me.speed + 200 && S.t - (o._warnT || -99) > 25) { o._warnT = S.t; S.warn = { t: '⚠ ' + o.name + '逼近！', life: 2.4, t0: 0 }; }
    }
  }
  if (S.warn) { S.warn.life -= dt; S.warn.t0 += dt; if (S.warn.life <= 0) S.warn = null; }
  if (S.banner) { S.banner.t0 += dt; if (S.banner.t0 > 2) S.banner = null; }
  if (S.over > 0) { S.over += dt; if (S.over > 3 && !S.resultShown) showResult(); }
  for (const p of S.proj) {
    p.t += dt;
    if ((p.k === 'missile' || p.k === 'orb') && p.tgt && !p.tgt.ko) { const dz = wrapRel(p.tgt.dist - p.z); p.vx += clamp((p.tgt.x - p.x) * 14, -12, 12) * dt; p.vx *= Math.pow(.25, dt); if (dz < 0) p.vz = p.tgt.speed; }
    p.z += p.vz * dt; p.x += p.vx * dt;
    for (const o of R) {
      if (o === p.owner || o.ko || o.sp) continue;
      if (Math.abs(wrapRel(o.dist - p.z)) < 260 && Math.abs(o.x - p.x) < .2) { knock(o, Math.sign(o.x - p.owner.x) || 1, 1.4, p.owner, SPD); p.t = 99; addFx({ k: 'boom', z: p.z, x: p.x, y: 350, life: .35 }); break; }
    }
  }
  S.proj = S.proj.filter(p => p.t < p.life);
  for (const f of S.fx) { f.t += dt; if (f.fol) { f.z = f.fol.dist; f.x = f.fol.x; } if (f.vz != null) { f.z += f.vz * dt; f.x += (f.vx || 0) * dt; f.y += (f.vy || 0) * dt; if (f.k === 'drop' || f.k === 'tear') f.vy -= 1800 * dt; } }
  S.fx = S.fx.filter(f => f.t < f.life); if (S.fx.length > 350) S.fx.splice(0, S.fx.length - 350);
  for (const n of S.nums) n.t += dt; S.nums = S.nums.filter(n => n.t < .9);
  for (const f of S.feed) { f.life -= dt; f.t = (f.t || 0) + dt; } S.feed = S.feed.filter(f => f.life > 0);
  if (S.comboPop != null) S.comboPop += dt;
  if (S.gaugePop) S.gaugePop.t += dt;
  if (S.comboT > 0) { S.comboT -= dt; if (S.comboT <= 0) S.combo = 0; }
  if (S.targetT > 0) S.targetT -= dt;
  for (const ob of OBS) if (ob.broken > 0) { ob.broken -= dt; ob.vh -= 3600 * dt; ob.h = Math.max(0, ob.h + ob.vh * dt); ob.x += ob.vx * dt; ob.vx *= .97; ob.rot += dt * 8; if (ob.broken <= 0) { ob.h = 0; ob.x = clamp(ob.x, -.9, .9); ob.rot = 0; } }
  if (S.msg) { S.msg.life -= dt; if (S.msg.life <= 0) S.msg = null; }
  S.camX = lerp(S.camX, me.x * ROADW, 1 - Math.pow(.0005, dt));
  camD += (CAMD - .05 * clamp((me.speed - 8000) / 2400, 0, 1) - .03 * clamp((me.speed - 10400) / 4000, 0, 1) - camD) * Math.min(1, dt * 4);   // 衝刺：視角變廣約 6%，絕招／加速再多一點
  if (S.boostMsg > 0) S.boostMsg -= dt / .9;
  S.bgOff += segAt(Math.floor(me.dist / SEG)).curve * me.speed * dt * .0012;
  shake = Math.max(0, shake - dt); flash = Math.max(0, flash - dt);
}

// ================= 繪圖 =================
let P = [], basePct = 0, camZ = 0;
function scr(xw, z, yw) { const s = camD / z; return { x: K + (xw - S.camX) * s * K, y: Y0 + (CAMH - yw) * s * K, s }; }
function drawBg() {
  const sky = g.createLinearGradient(0, 0, 0, Y0);
  sky.addColorStop(0, '#2f8fe8'); sky.addColorStop(1, '#bfe6ff');
  g.fillStyle = sky; g.fillRect(0, 0, W, Y0 + 2);
  const im = IMG.bg_far || IMG.bg;
  if (im) {
    const far = im === IMG.bg_far, sh = far ? im.height : 400, dh = far ? Y0 + 10 : 260, dw = im.width * dh / sh;
    const off = ((-S.bgOff * 60) % dw + dw) % dw;
    g.imageSmoothingEnabled = true;
    for (let x = off - dw, n = Math.floor((-S.bgOff * 60) / dw); x < W; x += dw, n--) {   // 左右鏡像接圖，接縫不會斷
      if (far && (n & 1)) { g.save(); g.translate(x + dw, 0); g.scale(-1, 1); g.drawImage(im, 0, 0, im.width, sh, 0, Y0 - dh + 6, dw, dh); g.restore(); }
      else g.drawImage(im, 0, 0, im.width, sh, x, Y0 - dh + 6, dw, dh);
    }
    if (far) {   // 遠景巨大地標：怪獸基地、紅綠燈機器人（跟著遠景一起捲動）
      const P = dw * 2, base = Y0 + 8;
      const big = (k, p, hh) => { const f = propImg(k); if (!f) return; const sc = hh / f.h, x0 = ((p * P - S.bgOff * 60) % P + P) % P;
        for (const x of [x0 - P, x0, x0 + P]) if (x > -f.w * sc && x < W + f.w * sc) drawFrame(f, x, base, sc); };
      big('center', .22, dh * .62);
      big('robot', .72, dh * .8);
    }
  }
}
function computeSegs() {
  camZ = S.me.dist - PZ;
  const baseIdx = Math.floor(camZ / SEG); basePct = (camZ - baseIdx * SEG) / SEG;
  let x = 0, dx = -segAt(baseIdx).curve * basePct;
  P.length = 0;
  for (let n = 0; n < DD; n++) { const seg = segAt(baseIdx + n), z1 = (n - basePct) * SEG; P.push({ seg, z1, z2: z1 + SEG, x1: x, x2: x + dx }); x += dx; dx += seg.curve; }
}
function curveAt(rel) { const t = rel / SEG + basePct, n = Math.floor(t); if (n < 0 || n >= P.length) return null; const p = P[n]; return lerp(p.x1, p.x2, t - n); }
// 跑道原本每一段、每一條顏色各填一次，一格畫面要填兩千次，手機會卡。改成同顏色先收集、一次填完（約二十次）。
const RB = [{}, {}, {}, {}, {}, {}];   // 由下往上的圖層：草地、黑外框、紅土、白底、彩色跑道、起跑格紋
function qAdd(L, c, x1, y1, w1, a, b, x2, y2, w2) { (RB[L][c] || (RB[L][c] = [])).push(x1 + a * w1, y1, x2 + a * w2, y2, x2 + b * w2, y2, x1 + b * w1, y1); }
function drawRoad() {
  for (let n = P.length - 1; n >= 0; n--) {
    const p = P[n]; if (p.z2 <= 30) continue;
    const a = scr(p.x1, Math.max(p.z1, 30), 0), b = scr(p.x2, p.z2, 0);
    if (b.y >= H + 2) continue;
    const w1 = ROADW * a.s * K, w2 = ROADW * b.s * K, alt = Math.floor(p.seg.i / 6) % 2, si = p.seg.i;
    const gc = alt ? '#3f8f3a' : '#4a9e43'; (RB[0][gc] || (RB[0][gc] = [])).push(0, b.y, W, b.y, W, a.y + 1, 0, a.y + 1);
    qAdd(1, '#2a0a06', a.x, a.y, w1, -1.34, 1.34, b.x, b.y, w2);                 // 粗黑外框（卡通感）
    qAdd(2, alt ? '#b5523a' : '#c45d43', a.x, a.y, w1, -1.3, 1.3, b.x, b.y, w2);
    qAdd(3, '#fafafa', a.x, a.y, w1, -1.2, 1.2, b.x, b.y, w2);
    for (let i = 0; i < LANES; i++) { const l0 = -1.16 + i * (2.32 / LANES); qAdd(4, alt ? LANE_COL[i] : LANE_COL2[i], a.x, a.y, w1, l0 + .014, l0 + 2.32 / LANES - .014, b.x, b.y, w2); }
    if (si < 3) for (let c = 0; c < 16; c++) qAdd(5, (c + si) % 2 ? '#111' : '#fff', a.x, a.y, w1, -1.16 + c * 2.32 / 16, -1.16 + (c + 1) * 2.32 / 16, b.x, b.y, w2);
  }
  for (const layer of RB) for (const c in layer) {
    const q = layer[c]; if (!q.length) continue;
    g.fillStyle = c; g.beginPath();
    for (let i = 0; i < q.length; i += 8) { g.moveTo(q[i], q[i + 1]); g.lineTo(q[i + 2], q[i + 3]); g.lineTo(q[i + 4], q[i + 5]); g.lineTo(q[i + 6], q[i + 7]); g.closePath(); }
    g.fill(); q.length = 0;
  }
}
// ---- GPT 圖集（atlas.js + img/sheets/*.png）：每格有腳底錨點 ----
const FR = {}, VER = '20261208-run8';   // 圖集改版時換這個字串，玩家的瀏覽器才不會拿舊圖配新的切格座標
function loadAtlas() {
  if (typeof ATLAS === 'undefined') return Promise.resolve();
  const sheets = {};
  for (const [n, [sh, x, y, w, h, ax, ay]] of Object.entries(ATLAS)) { (sheets[sh] = sheets[sh] || []).push([n, x, y, w, h, ax, ay]); }
  return Promise.all(Object.entries(sheets).map(([sh, arr]) => track(new Promise(r => {
    loadPic('img/sheets/' + sh + '.png?v=' + VER, im => { for (const [n, x, y, w, h, ax, ay] of arr) FR[n] = { im, x, y, w, h, ax, ay, sh }; r(); }, r);
  }), Math.max(...arr.map(a => a[1] + a[3])) * Math.max(...arr.map(a => a[2] + a[4]))))).then(normSheets);   // 權重＝這張圖的像素面積
}
// GPT 每張圖的人物大小不一：攻擊／絕招圖以跑步圖的身高為準，避免出招時突然變小或變大
function normSheets() {
  const maxH = {};
  for (const f of Object.values(FR)) maxH[f.sh] = Math.max(maxH[f.sh] || 0, f.h);
  for (const f of Object.values(FR)) {
    const m = /^(.+)_(atkl|atkr|super)$/.exec(f.sh); if (!m || !maxH[m[1] + '_run']) continue;
    f.k = clamp(maxH[m[1] + '_run'] / maxH[f.sh], .75, 1.5);
  }
}
const F = (k, ...names) => { for (const n of names) { const f = FR[k + '_' + n]; if (f) return f; } return null; };
// 看台、旗子是四格循環動畫；其他道具是單張
const propImg = (k, phase) => {
  if (phase != null && FR['pr_' + k + '1']) { const i = Math.floor(phase) % 4; return FR['pr_' + k + (i ? i : '')] || FR['pr_' + k]; }
  return FR['pr_' + k] || null;
};
const FXMAP = { ten: 'ten_aura', orb: 'light_orb', missile: 'syringe_missile', water: 'water_splash', jet: 'water_jet', mist: 'spray_mist', steam: 'pink_steam', boom: 'impact_burst', ring: 'shockwave', laser: 'eye_laser', tear: 'tears', wind: 'wind_swirl', virus: 'virus_burst', dark: 'dark_burst' };
const fxImg = (k, i) => FR['fx_' + (FXMAP[k] || k) + (i == null ? 2 : clamp(Math.floor(i), 0, 3))] || null;
// 每個角色以自己的跑步圖高度當基準，換算成世界尺寸（主角 640）
const UNITC = {};
function unitOf(k) { if (UNITC[k]) return UNITC[k]; const f = F(k, 'r0', 'r1'); return UNITC[k] = f ? (CH[k] ? CH[k].h / 48 : 1) * 640 / f.h : UNIT; }
function drawFrame(f, sx, sy, sc, flip, rot, alpha) {   // sc：每個圖集像素對應幾個螢幕像素
  if (!f) return;
  if (f.k) sc *= f.k;
  const w = f.w * sc, h = f.h * sc; if (w < 1 || h < 1) return;
  g.save(); g.translate(sx, sy);
  if (alpha != null) g.globalAlpha = alpha;
  if (rot) { g.translate(0, -f.ay * sc * .5); g.rotate(rot); g.translate(0, f.ay * sc * .5); }
  if (flip) g.scale(-1, 1);
  g.imageSmoothingEnabled = true;
  g.drawImage(f.im, f.x, f.y, f.w, f.h, -f.ax * sc, -f.ay * sc, w, h);
  g.restore();
}
// 騎乘用掃把（從背後看：柄往前方延伸，竹枝掃頭朝向鏡頭、在她腳下）
function drawBroom(x, footY, hs, rot, flip) {
  g.save(); g.translate(x, footY - hs * .28); g.rotate(rot); if (flip) g.scale(-1, 1);
  g.lineJoin = 'round'; g.lineCap = 'round';
  g.lineWidth = hs * .07; g.strokeStyle = '#2a0a06'; g.beginPath(); g.moveTo(-hs * .05, hs * .06); g.lineTo(hs * .12, -hs * .32); g.stroke();
  g.lineWidth = hs * .04; g.strokeStyle = '#a0682e'; g.stroke();
  g.beginPath(); g.moveTo(-hs * .05, hs * .02);
  g.quadraticCurveTo(-hs * .32, hs * .1, -hs * .26, hs * .34); g.quadraticCurveTo(-hs * .05, hs * .42, hs * .14, hs * .3); g.quadraticCurveTo(hs * .12, hs * .1, -hs * .05, hs * .02);
  g.fillStyle = '#e0b25a'; g.fill(); g.lineWidth = hs * .025; g.strokeStyle = '#2a0a06'; g.stroke();
  g.lineWidth = hs * .012; g.strokeStyle = '#a87a2a';
  for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(-hs * .06 + i * hs * .03, hs * .06); g.lineTo(-hs * .2 + i * hs * .07, hs * .33); g.stroke(); }
  g.fillStyle = '#8a3b1a'; g.fillRect(-hs * .1, hs * .0, hs * .12, hs * .05);
  g.restore();
}
// 白色剪影（被打中閃白用），每格做一次後快取
const WHITE = new Map();
function whiteOf(f) {
  let w = WHITE.get(f); if (w) return w;
  const c = document.createElement('canvas'); c.width = f.w; c.height = f.h; const x = c.getContext('2d');
  x.drawImage(f.im, f.x, f.y, f.w, f.h, 0, 0, f.w, f.h); x.globalCompositeOperation = 'source-in'; x.fillStyle = '#fff'; x.fillRect(0, 0, f.w, f.h);
  w = { im: c, x: 0, y: 0, w: f.w, h: f.h, ax: f.ax, ay: f.ay, k: f.k }; WHITE.set(f, w); return w;
}
const RUNC = {}, runN = k => RUNC[k] || (RUNC[k] = FR[k + '_r7'] ? 8 : 4);
const q4 = (t, dur) => Math.min(3, Math.max(0, Math.floor(t / dur * 4)));
function frameFor(r) {
  const k = r.key, n = runN(k), run = () => F(k, 'r' + (Math.floor(r.anim * n / 4) % n), 'r0');
  if (r.sp) {
    const st = r.sp.t;
    if (r.sp.kind === 'syringe') return st < .5 ? { f: F(k, 'sp' + q4(st, .5)), flip: r.face < 0 } : { f: F('syringe', 'f' + (Math.floor(r.anim) % 4)) || F(k, 'sp3'), fly: true, flip: r.face < 0 };
    if (r.sp.kind === 'truck') return { f: F('truck', 'd' + (Math.floor(st * 8) % 4)), truck: true, flip: r.face < 0, rider: F(k, 'sp' + (st < .6 ? q4(st, .6) : 2 + Math.floor(st * 3) % 2)) };
    if (r.sp.kind === 'cry') return { f: run(), running: true };
    if (r.sp.kind === 'ten') {
      if (st < .5) return { f: F(k, 'sp' + q4(st, .5)), flip: r.face < 0 };
      const bi = Math.floor(r.anim) % 4, b = F(k, 'broom_broom' + bi, 'broom' + bi);   // GPT 騎掃把圖（圖集裡的名字是 witch_broom_broom0～3；沒有才用跑步圖＋程式畫掃把）
      return b ? { f: b, fly: true, flip: r.face < 0 } : { f: F(k, 'r1', 'r0'), fly: true, broom: true, flip: r.face < 0 };
    }
  }
  if (r.ko) {
    const k0 = r.ko;
    if (k0.h > 0) return { f: F(k, 'air' + (Math.floor(Math.abs(k0.spin) / 1.6) % 4)) || F(k, 'r0'), air: true, flip: k0.dir < 0 };
    const lie = k0.tLand || 0;   // 倒地時間改在 updateRunner 用 dt 累計（原本每畫一格加 1/60，120Hz 螢幕會快一倍）
    return { f: F(k, 'ko' + Math.min(3, Math.floor(lie * 8))) || F(k, 'air3'), flip: k0.dir < 0 };
  }
  if (r.trip > 0) return { f: F(k, r.isPlayer ? 'air0' : 'ko0', 'air0') };   // 玩家絆到只是踉蹌，不趴地
  if (r.stun > 0) return { f: run(), stun: true };                              // 硬直：身體被打歪、壓扁一下
  if (r.atkT > 0) {   // 邊跑邊打：攻擊圖照樣跟著跑步節奏彈跳、擺動，不會停下來
    const i = q4(.34 - r.atkT, .34);
    return { f: r.atkSide < 0 ? F(k, 'al' + i) || F(k, 'ar' + i) : F(k, 'ar' + i) || F(k, 'al' + i), flip: r.atkSide < 0 && !F(k, 'al0'), running: true, atk: true };
  }
  if (r.finished && r.speed < 3500) return { f: F(k, 'sp2', 'r0') };
  return { f: run(), running: true };
}
function drawRunner(r, sx, sy, s) {
  const u = unitOf(r.key), sc = u * s * K, fr = frameFor(r), h = r.ko ? r.ko.h : 0, hs = 640 * r.scale * s * K;  // hs：身高（螢幕像素）
  if (r.ko && r.ko.out && r.ko.t < 1 && r.hitT <= 0 && Math.floor(r.ko.t * 10) % 2) return;     // 擊破後閃爍
  if (r.hitT > 0) sx += (Math.random() - .5) * 640 * r.scale * s * K * .09;      // 被打中：抖一下
  const shs = 1 / (1 + h * s * K / hs * 1.6);   // 飛得越高影子越小
  g.fillStyle = '#00000080'; g.beginPath(); g.ellipse(sx, sy, (fr.truck ? hs * .9 : hs * .26) * shs, (fr.truck ? hs * .18 : hs * .065) * shs, 0, 0, 7); g.fill();   // 腳下的影子：小而清楚，人物像踩在地上
  if (r.aura > .02 && !r.ko && !r.sp && !fr.truck && (r.isPlayer || r.type !== 'minion')) drawAura(sx, sy, hs, r.aura * (r.isPlayer ? 1 : .6), S.t + r.scale * 7, r.auraPop || 0, r.boost > 0);
  if (r.sp && r.sp.kind === 'ten') {      // 豪鬼主任：背後的「天」與粉紅氣場
    const a = Math.min(1, r.sp.t * 2) * (r.sp.t > r.sp.dur - .4 ? (r.sp.dur - r.sp.t) / .4 : 1), pulse = 1 + Math.sin(r.sp.t * 18) * .04;
    const by = sy - (fr.fly ? hs * .45 + Math.sin(r.anim * 2) * hs * .04 : 0);   // 飛起來時光暈跟著她
    g.save(); g.globalAlpha = a * .45; g.fillStyle = '#ff719e'; g.beginPath(); g.ellipse(sx, by - hs * .55, hs * .8 * pulse, hs * .9 * pulse, 0, 0, 7); g.fill(); g.restore();
    const im = fxImg('ten', r.sp.t < 1 ? r.sp.t * 3 : 2 + Math.floor(r.sp.t * 6) % 2);
    if (im) drawFrame(im, sx, by - hs * .55, hs * 1.7 * pulse / im.w, false, 0, a);
    if (!fr.fly) { const st = fxImg('steam', r.sp.t * 8 % 4); if (st) drawFrame(st, sx, by - hs * .45, Math.min(hs * 1.2 / st.w, hs * .9 / st.h), false, 0, a * .7); }
  }
  let yy = sy - h * s * K;
  if (fr.fly) yy -= hs * .45 + Math.sin(r.anim * 2) * hs * .04;
  if (fr.bob) yy -= Math.abs(Math.sin(r.anim * 3)) * hs * .06;
  let rot = 0, kx = 1, ky = 1, bx = 0;
  if (fr.running) {   // 跑步：腳貼著影子、每一步小小起伏（不要整個人彈離地面）、轉彎微微傾斜
    const n8 = runN(r.key) === 8 && !fr.atk;   // 8 格跑步圖本身就畫了壓低與騰空：程式的起伏只留三成，並對齊圖上的最低／最高格
    const ph = (r.anim - (n8 ? .75 : 0)) * Math.PI / 2, b = Math.abs(Math.sin(ph)), spd = clamp(r.speed / 6000, .3, 1.3) * (n8 ? .3 : 1);
    yy -= b * hs * .035 * spd;
    ky = 1 + (b - .35) * .04 * spd; kx = 1 - (b - .35) * .025 * spd;
    rot = Math.sin(ph) * .025 * spd + (r.lean || 0) * .12;
    bx = Math.sin(ph) * hs * .01;
  }
  if (fr.stun) { const q = clamp(r.stun / .12, 0, 1); rot = (r.stunDir || 1) * .17 * q; ky = 1 - .07 * q; kx = 1 + .05 * q; }
  if (fr.fly) rot = (r.lean || 0) * .35 + Math.sin(r.anim * 2) * .04;   // 飛行：轉彎時往那邊壓
  if (fr.broom) drawBroom(sx, yy, hs, rot, fr.flip);                     // 還沒有騎掃把圖：先畫掃把墊在她下面
  const alpha = r.inv > 0 && !r.ko ? (Math.floor(r.inv * 12) % 2 ? .5 : 1) : r.dodge > 0 ? .6 : null;
  let topY = yy - hs * 1.05;
  if (fr.truck && fr.f) {
    const tsc = hs * 1.25 / fr.f.h, trot = (r.lean || 0) * .12; drawFrame(fr.f, sx, yy, tsc, fr.flip, trot, alpha);
    const roof = yy - fr.f.ay * tsc + fr.f.h * tsc * .12;
    if (fr.rider) drawFrame(fr.rider, sx, roof, sc * .9, fr.flip, trot, alpha);
    topY = roof - hs;
  } else if (fr.f && r.hitT > .08) {                                   // 被打中的瞬間：整個人閃白（約 0.06 秒）、壓扁一下
    g.save(); g.translate(sx, yy); g.scale(1.08, .92); drawFrame(fr.f, 0, 0, sc, fr.flip, rot, alpha); drawFrame(whiteOf(fr.f), 0, 0, sc, fr.flip, rot, .85); g.restore();
  } else if (fr.f) {
    if (kx !== 1 || ky !== 1) { g.save(); g.translate(sx + bx, yy); g.scale(kx, ky); drawFrame(fr.f, 0, 0, sc, fr.flip, rot, alpha); g.restore(); }
    else drawFrame(fr.f, sx, yy, sc, fr.flip, rot, alpha);
  }
  else { const w = hs * .45; g.fillStyle = r.col; g.strokeStyle = '#2a0a06'; g.lineWidth = 3; g.fillRect(sx - w / 2, yy - hs, w, hs); g.strokeRect(sx - w / 2, yy - hs, w, hs); }
  if (r.sp && r.sp.kind === 'cry') drawTearStreams(sx + bx, yy, hs, r.sp.t, Math.min(1, r.sp.t * 4) * (r.sp.t > r.sp.dur - .3 ? (r.sp.dur - r.sp.t) / .3 : 1));
  if (r.sp && r.sp.kind === 'ten') {      // 「天」字浮現在她的背上（鏡頭在她背後）
    const a = Math.min(1, r.sp.t * 2) * (r.sp.t > r.sp.dur - .4 ? (r.sp.dur - r.sp.t) / .4 : 1), pulse = 1 + Math.sin(r.sp.t * 18) * .05;
    const tsz = hs * (fr.fly ? .4 : .62) * pulse, ty = yy - hs * (fr.fly ? .5 : .34);
    g.save(); g.globalAlpha = a * (fr.fly ? .8 : 1); g.font = tsz + 'px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = '#ff4fa3'; g.shadowBlur = 24; g.lineJoin = 'round';
    g.lineWidth = tsz * .16; g.strokeStyle = '#2a0a06'; g.strokeText('天', sx, ty);
    g.lineWidth = tsz * .08; g.strokeStyle = '#ff2d7a'; g.strokeText('天', sx, ty);
    g.shadowBlur = 0; g.fillStyle = '#fff3f8'; g.fillText('天', sx, ty); g.restore();
  }
  if (!r.isPlayer && s * K > .06 && !fr.truck && r.type !== 'minion') {   // 名牌 + 血條
    const fs = Math.max(11, Math.min(17, s * K * 50));
    g.font = fs + 'px ' + FONT; g.textAlign = 'center'; g.lineWidth = 3; g.strokeStyle = '#000';
    g.strokeText(r.name, sx, topY - 8); g.fillStyle = r.col; g.fillText(r.name, sx, topY - 8);
    const bw = Math.max(36, hs * .5); g.fillStyle = '#000'; g.fillRect(sx - bw / 2 - 1, topY - 4, bw + 2, 6); g.fillStyle = r.type === 'boss' ? '#ff1744' : '#ff9100'; g.fillRect(sx - bw / 2, topY - 3, bw * clamp(r.hp / r.hpMax, 0, 1), 4);
  }
  if (r.say) drawBubble(r.say.t, sx, topY - (r.type === 'minion' ? 0 : 14), r.isPlayer);
}// 小編哭哭衝刺：紙袋兩側噴出兩道大水波眼淚，往外甩、往後落，波紋一直流動
// 衝刺氣場：一圈往上竄的鋸齒氣焰包住人物（外層金黃、內層亮白），鋸齒一直往上流動。
// a：強度 0～1；pop：剛爆氣的那一下（1→0），氣焰放大、腳下一圈光圈往外擴；hot：打倒人後的加速，顏色更亮更高
function drawAura(sx, sy, hs, a, t, pop, hot) {
  const HH = hs * (1.34 + (hot ? .14 : 0) + pop * .35), WW = hs * (.4 + (hot ? .04 : 0) + pop * .18);
  // 一層氣焰＝水滴形的本體＋兩側一道道往上竄的火舌，整層一次填色（重疊的地方不會變深）
  const layer = (k, ph, sway, nT) => {
    const H2 = HH * k, W2 = WW * k, by = sy + hs * .05, tipX = sx + sway * hs;
    g.beginPath(); g.moveTo(sx, by);
    g.bezierCurveTo(sx - W2 * 1.55, by, sx - W2 * 1.15, by - H2 * .55, tipX, by - H2);
    g.bezierCurveTo(sx + W2 * 1.15, by - H2 * .55, sx + W2 * 1.55, by, sx, by); g.closePath();
    for (let side = -1; side <= 1; side += 2) for (let i = 0; i < nT; i++) {
      const v = ((i + (side > 0 ? .5 : 0)) / nT + ph) % 1, sz = Math.pow(Math.sin(Math.PI * v), .6) * (.75 + .25 * Math.sin(i * 5.1 + side)) * hs * k;
      const w = W2 * 1.02 * Math.pow(Math.sin(Math.PI * Math.pow(.08 + v * .84, .72)), .9), bx = sx + side * w * .86 + sway * v * v * hs, y = by - (.06 + v * .8) * H2;
      g.moveTo(bx - side * sz * .06, y + sz * .16);
      g.quadraticCurveTo(bx + side * sz * .2, y + sz * .02, bx + side * sz * .13, y - sz * .34);   // 外緣鼓出去再收到尖端
      g.quadraticCurveTo(bx + side * sz * .02, y - sz * .12, bx - side * sz * .1, y - sz * .2);     // 內緣彎回本體
      g.closePath();
    }
  };
  g.save(); g.lineJoin = 'round';
  if (pop > 0) {   // 爆氣光圈：貼著地面往外擴的橢圓
    const q = 1 - pop, rx = hs * (.35 + q * 1.5);
    g.globalAlpha = pop * a; g.strokeStyle = '#fff6b0'; g.lineWidth = 2 + pop * hs * .05;
    g.beginPath(); g.ellipse(sx, sy, rx, rx * .26, 0, 0, 7); g.stroke();
    g.globalAlpha = pop * a * .5; g.strokeStyle = '#ffd22e'; g.lineWidth = 1.5 + pop * hs * .025;
    g.beginPath(); g.ellipse(sx, sy, rx * .7, rx * .7 * .26, 0, 0, 7); g.stroke();
  }
  const ph = t * .9, sway = Math.sin(t * 6.3) * .04, fl = 1 + Math.sin(t * 31) * .025;   // fl：整體微微閃動
  layer(1.07 * fl, ph, sway, 4);                                   // 最外一圈亮邊：在任何顏色的跑道上都看得出輪廓
  g.globalAlpha = a * .8; g.fillStyle = '#fffbe0'; g.fill();
  layer(fl, ph, sway, 4);
  g.globalAlpha = a * (.62 + pop * .2); g.fillStyle = hot ? '#ffb412' : '#ff9d00'; g.fill();
  layer(.82 * fl, ph * 1.3 + .3, sway * .7, 3);
  g.globalAlpha = a * (.6 + pop * .2); g.fillStyle = hot ? '#ffe45c' : '#ffd21e'; g.fill();
  layer(.62, ph * 1.7 + .6, -sway * .5, 3);
  g.globalAlpha = a * (.55 + pop * .3); g.fillStyle = '#fffbd6'; g.fill();
  g.strokeStyle = '#fffbe0'; g.lineCap = 'round'; g.lineWidth = Math.max(1.5, hs * .014);   // 幾道往上竄的亮線
  for (let i = 0; i < 5; i++) {
    const p = (t * 1.9 + i * .37) % 1, x = sx + Math.sin(i * 2.4 + 1) * WW * 1.05, y = sy - p * HH * .9;
    g.globalAlpha = a * (1 - p) * .85; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - hs * .1); g.stroke();
  }
  g.restore();
}
function drawTearStreams(cx, footY, hs, t, a) {
  if (a <= 0) return;
  const headY = footY - hs * .8, N = 22;
  g.save(); g.globalAlpha = a; g.lineJoin = 'round'; g.lineCap = 'round';
  for (const side of [-1, 1]) {
    const top = [], bot = [], mid = [];
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const x = cx + side * (hs * .2 + u * hs * 1.15);
      const y = headY - Math.sin(u * Math.PI * .8) * hs * .32 + u * u * hs * .75;
      const w = hs * (.05 + .13 * u) * (1 + .3 * Math.sin(u * 14 - t * 22 + side));
      top.push([x, y - w]); bot.push([x, y + w]); mid.push([x, y - w * .35]);
    }
    g.beginPath(); top.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
    for (let i = N; i >= 0; i--) g.lineTo(bot[i][0], bot[i][1]); g.closePath();
    g.fillStyle = '#4fc3f7'; g.fill(); g.lineWidth = Math.max(2, hs * .025); g.strokeStyle = '#0b3d66'; g.stroke();
    g.beginPath(); mid.slice(2, N - 3).forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
    g.lineWidth = Math.max(1.5, hs * .022); g.strokeStyle = '#e1f5fe'; g.stroke();
    for (let k = 0; k < 5; k++) {   // 末端甩出的大水珠
      const p = (t * 3 + k / 5) % 1, ex = bot[N][0] + side * p * hs * .5, ey = bot[N][1] - hs * .1 + p * p * hs * .6, rr = hs * (.07 - p * .04);
      g.beginPath(); g.arc(ex, ey, Math.max(1, rr), 0, 7); g.fillStyle = '#81d4fa'; g.fill(); g.lineWidth = Math.max(1.5, hs * .018); g.strokeStyle = '#0b3d66'; g.stroke();
    }
  }
  g.restore();
}
function drawBubble(t, x, y, big) {
  g.font = (big ? 21 : 15) + 'px ' + FONT;
  const w = g.measureText(t).width + 20, h = big ? 34 : 26;
  x = clamp(x, w / 2 + 4, W - w / 2 - 4); y = clamp(y, h + 160, H - 260);
  g.fillStyle = '#fff'; g.strokeStyle = '#2a0a06'; g.lineWidth = 3;
  g.beginPath(); g.roundRect(x - w / 2, y - h, w, h, 10); g.fill(); g.stroke();
  g.beginPath(); g.moveTo(x - 6, y - 1); g.lineTo(x, y + 9); g.lineTo(x + 6, y - 1); g.fill();
  g.fillStyle = '#2a0a06'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x, y - h / 2 + 1); g.textBaseline = 'alphabetic';
}
function blob(c, x, y, r, a) { g.globalAlpha = a; g.fillStyle = c; g.beginPath(); g.arc(x, y, Math.max(.5, r), 0, 7); g.fill(); g.globalAlpha = 1; }
function drawFxImg(k, x, y, size, a, rot, i) { const f = fxImg(k, i); if (!f) return false; g.save(); g.globalAlpha = clamp(a, 0, 1); g.translate(x, y); if (rot) g.rotate(rot); const hh = size * f.h / f.w; g.drawImage(f.im, f.x, f.y, f.w, f.h, -size / 2, -hh / 2, size, hh); g.restore(); return true; }
function drawEntities() {
  const list = [];
  const push = (rel, x, fn) => { if (rel < 60 || rel > (DD - 2) * SEG) return; const c = curveAt(rel); if (c == null) return; list.push({ rel, x, c, fn }); };
  for (let n = 1; n < P.length; n++) for (const d of P[n].seg.deco) if (P[n].z1 > 700) push(P[n].z1, d.x, (sx, sy, s) => {
    const anim = d.k === 'bleach' || d.k === 'flag' ? performance.now() / 1000 * (d.k === 'flag' ? 7 : 4) + d.x * 3 : null;
    const im = propImg(d.k, anim), w = DECO_W[d.k] * ROADW / 1700 * s * K; if (w < 2) return;
    if (im) {
      drawFrame(im, sx, sy, w / im.w);   // 化雨台、怪獸基地的字已畫在圖上
    }
    else { g.fillStyle = '#5a6b4a'; g.fillRect(sx - w / 2, sy - w * .5, w, w * .5); }
  });
  for (const ob of OBS) {
    const rel = wrapRel(ob.z - camZ); if (rel < 0) continue;
    push(rel, ob.x, (sx, sy, s) => {
      const im = (ob.broken && propImg(ob.k + '_down')) || propImg(ob.k + (ob.v || '')) || propImg(ob.k), w = (ob.k === 'hurdle' ? ob.w * ROADW * 2 * .92 : 300) * s * K;
      g.save(); g.translate(sx, sy - ob.h * s * K); if (ob.rot) g.rotate(ob.rot);
      if (im) drawFrame(im, 0, 0, w / im.w);
      else { g.fillStyle = ob.k === 'hurdle' ? '#eee' : '#ff6d00'; g.fillRect(-w / 2, -w * .4, w, w * .4); }
      g.restore();
    });
  }
  for (const r of S.R) push(wrapRel(r.dist - camZ), r.x, (sx, sy, s) => drawRunner(r, sx, sy, s));
  for (const p of S.proj) {
    push(wrapRel(p.z - camZ), p.x, (sx, sy, s) => {
      const yy = sy - p.y * s * K, rr = (p.k === 'orb' ? 120 : 90) * s * K;
      const pf = performance.now() / 90 + p.z;
      if (p.k === 'orb') {   // 粉紅光球：外圈粉紅光暈＋把金色光球染成粉紅
        const gl = g.createRadialGradient(sx, yy, 0, sx, yy, rr * 1.1); gl.addColorStop(0, '#fff0f8'); gl.addColorStop(.35, '#ff7ec4cc'); gl.addColorStop(1, '#ff4fa300');
        g.fillStyle = gl; g.beginPath(); g.arc(sx, yy, rr * 1.1, 0, 7); g.fill();
        g.filter = 'hue-rotate(-80deg) saturate(1.6)'; const ok = drawFxImg('orb', sx, yy, rr * 1.2, 1, 0, pf % 4); g.filter = 'none';
        if (!ok) { const gr = g.createRadialGradient(sx, yy, 0, sx, yy, rr * 1.6); gr.addColorStop(0, '#fff'); gr.addColorStop(.4, '#ffe9a8'); gr.addColorStop(1, '#ff4fa300'); g.fillStyle = gr; g.beginPath(); g.arc(sx, yy, rr * 1.6, 0, 7); g.fill(); } }
      else if (!drawFxImg('missile', sx, yy, rr * 1.6, 1, p.vx * .4, pf % 4)) { g.fillStyle = '#fff'; g.fillRect(sx - rr * .25, yy - rr, rr * .5, rr * 1.4); }
    });
  }
  for (const f of S.fx) {
    if (f.k === 'laser' || f.k === 'swoosh') {
      const r = f.owner;
      push(wrapRel(r.dist - camZ) + 1, r.x, (sx, sy, s) => {
        const sc = UNIT * s * K * r.scale, a = 1 - f.t / f.life;
        if (f.k === 'swoosh') {   // 揮出去最快那一段的弧形軌跡（新月形殘影）：從正前方掃到左／右邊，前端粗、尾巴細
          const tt = f.t - .05; if (tt < 0) return;
          const p = Math.min(1, tt / (f.life - .05)), sw = Math.min(1, p * 2.4), a0 = -Math.PI / 2 - .25 * f.side, a1 = a0 + 1.9 * sw * f.side;
          const R0 = (f.small ? 15 : 27) * sc, cx = sx + f.side * 3 * sc, cy = sy - 27 * sc, N = 14;   // 半徑大約是掃把揮到的距離
          const moon = (rad, thick, tail) => { g.beginPath(); for (let i = 0; i <= N; i++) { const u = i / N, an = lerp(lerp(a0, a1, tail), a1, u), w = thick * Math.sin(Math.PI * Math.pow(u, 1.7)); g.lineTo(cx + Math.cos(an) * (rad + w), cy + Math.sin(an) * (rad + w)); } for (let i = N; i >= 0; i--) { const u = i / N, an = lerp(lerp(a0, a1, tail), a1, u), w = thick * Math.sin(Math.PI * Math.pow(u, 1.7)); g.lineTo(cx + Math.cos(an) * (rad - w * .55), cy + Math.sin(an) * (rad - w * .55)); } g.closePath(); };
          g.save(); g.lineJoin = 'round';
          g.globalAlpha = (1 - p * p) * .28; g.fillStyle = '#ffe58a'; moon(R0 * 1.02, R0 * .24, 0); g.fill();              // 淡的長殘影
          g.globalAlpha = 1 - p * p; moon(R0, R0 * .17, .35); g.lineWidth = Math.max(2, R0 * .05); g.strokeStyle = '#2a0a06'; g.stroke(); g.fillStyle = '#fffbe6'; g.fill();   // 亮的刀光
          g.restore();
        } else {
          const ex = sx + f.side * 2 * sc, ey = sy - 42 * sc; let tx, ty;
          if (f.tgt) { const tr = wrapRel(f.tgt.dist - camZ), c = curveAt(tr); if (c != null && tr > 60) { const q = scr(c + f.tgt.x * ROADW, tr, 400 + (f.tgt.ko ? f.tgt.ko.h : 0)); tx = q.x; ty = q.y; } }
          if (tx == null) { tx = sx + f.side * 300; ty = ey - 30; }
          g.save(); g.globalAlpha = a; g.lineCap = 'round';
          g.strokeStyle = '#2a0a06'; g.lineWidth = 14 * a + 5; g.beginPath(); g.moveTo(ex, ey); g.lineTo(tx, ty); g.stroke();
          g.strokeStyle = '#ff3a5a'; g.lineWidth = 10 * a + 2; g.stroke();
          g.strokeStyle = '#ffe0ea'; g.lineWidth = 3; g.stroke();
          g.restore();
        }
      });
      continue;
    }
    if (f.delay && f.t < f.delay) continue;
    push(wrapRel(f.z - camZ), f.x, (sx, sy, s) => {
      const a = 1 - f.t / f.life, yy = sy - (f.y || 0) * s * K, u = s * K;
      const ph = f.t / f.life * 4;
      if (f.k === 'drop') { if (!drawFxImg('water', sx, yy, 160 * u, a, 0, ph)) blob('#4fc3f7', sx, yy, 40 * u, 1); }
      else if (f.k === 'tear') { if (!drawFxImg('tear', sx, yy, 160 * u, a, 0, ph)) blob('#81d4fa', sx, yy, 34 * u, 1); }
      else if (f.k === 'mist' || f.k === 'spore' || f.k === 'steam' || f.k === 'dust') {
        const size = f.r0 * (1 + f.t * 1.5) * 2.4 * u;
        if (f.k !== 'dust' && f.k !== 'steam' && drawFxImg(f.k === 'spore' ? 'virus' : f.k, sx, yy, size * .7, a * .8, 0, ph)) return;
        blob({ mist: '#b9f6ca', spore: '#ce93d8', steam: '#ff7ec4', dust: '#d7ccc8' }[f.k], sx, yy, size / 2.4, a * .55);
      }
      else if (f.k === 'ring' && fxImg('ring')) { const rr = (300 + f.t * 2400) * u, im = fxImg('ring', ph); drawFrame(im, sx, sy, rr * 2.2 / im.w, false, 0, a); }
      else if (f.k === 'ring') { g.globalAlpha = a; const rr = (300 + f.t * 2400) * u; g.lineWidth = 9; g.strokeStyle = '#2a0a06'; g.beginPath(); g.ellipse(sx, sy, rr, rr * .3, 0, 0, 7); g.stroke(); g.lineWidth = 5; g.strokeStyle = f.col || '#80deea'; g.stroke(); g.globalAlpha = 1; }
      else if (f.k === 'hit') {   // 命中爆點：一般命中只有小爆點；打飛／擊破才加放射線與狀聲字。大小有螢幕上限，不會蓋住人
        const p = f.t / f.life, D = (f.big ? clamp(380 * u, 60, 104) : clamp(250 * u, 38, 64)) * (.8 + p * .45), R = D * .62;
        const hy = yy - (f.fol && f.fol.ko ? f.fol.ko.h * u : 0);
        if (f.big) {
          g.save(); g.translate(sx, hy); g.rotate(f.rot);
          g.globalAlpha = 1 - p; g.strokeStyle = '#fff'; g.lineCap = 'round';
          for (let i = 0; i < 10; i++) { const an = i / 10 * Math.PI * 2, r0 = R * (.6 + p * .5), r1 = R * (1.25 + (i % 3) * .16); g.lineWidth = Math.max(1.5, R * .07 * (1 - p)); g.beginPath(); g.moveTo(Math.cos(an) * r0, Math.sin(an) * r0); g.lineTo(Math.cos(an) * r1, Math.sin(an) * r1); g.stroke(); }
          g.restore();
        }
        if (!drawFxImg('boom', sx, hy, D * (p < .25 ? .7 + p * 1.6 : 1.1), p < .6 ? 1 : (1 - p) / .4, f.rot * .2, p < .2 ? 1 : 1 + p * 2.5)) blob('#ffd54f', sx, hy, D * .4, 1 - p);
        if (f.big) {
          const ts = Math.max(20, D * .42) * (p < .15 ? .6 + p * 3 : 1);
          g.save(); g.globalAlpha = p < .7 ? 1 : (1 - p) / .3; g.translate(sx + D * .5, hy - D * .55); g.rotate(-.2);
          g.font = ts + 'px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
          g.lineWidth = ts * .22; g.strokeStyle = '#2a0a06'; g.strokeText('碰！', 0, 0);
          g.fillStyle = '#ff4040'; g.fillText('碰！', 0, 0); g.restore(); g.textBaseline = 'alphabetic';
        }
      }
      else if (f.k === 'star' || f.k === 'boom') {
        const rr = Math.min(64, (f.k === 'boom' ? 260 : 200) * (0.6 + f.t * 2) * u);   // 靠近鏡頭時不要放大到蓋住主角
        if (!drawFxImg('boom', sx, yy, rr * 2.2, a, 0, ph)) { g.globalAlpha = a; g.fillStyle = '#ffd54f'; g.beginPath(); for (let i = 0; i < 16; i++) { const an = i / 16 * Math.PI * 2, rad = i % 2 ? rr * .45 : rr; g.lineTo(sx + Math.cos(an) * rad, yy + Math.sin(an) * rad); } g.fill(); g.globalAlpha = 1; }
      }
      else if (f.k === 'tag') {   // 被打的人頭上彈出字卡：重擊！／擊破！／秒殺！
        const p = f.t / f.life, pop = p < .12 ? .4 + p / .12 * .8 : p < .22 ? 1.2 - (p - .12) / .1 * .2 : 1;
        const sz = Math.max(16, Math.min(f.big ? 46 : 34, (f.big ? 120 : 90) * u)) * pop;
        g.save(); g.globalAlpha = p < .75 ? 1 : (1 - p) / .25; g.translate(sx, yy - p * 50 * Math.min(1, u * 4)); g.rotate(-.06);
        g.font = sz + 'px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle';
        const w = g.measureText(f.txt).width + sz * .7, h = sz * 1.35;
        g.fillStyle = '#2a0a06'; rr(-w / 2 - 3, -h / 2 - 3, w + 6, h + 6, h * .28); g.fill();
        g.fillStyle = f.col; rr(-w / 2, -h / 2, w, h, h * .25); g.fill();
        g.fillStyle = '#ffffff55'; rr(-w / 2 + 3, -h / 2 + 3, w - 6, h * .38, h * .2); g.fill();
        g.lineJoin = 'round'; g.lineWidth = sz * .16; g.strokeStyle = '#2a0a06'; g.strokeText(f.txt, 0, 1); g.fillStyle = '#fff'; g.fillText(f.txt, 0, 1);
        g.restore(); g.textBaseline = 'alphabetic';
      }
      else if (f.k === 'break') {
        const sz = Math.max(18, 110 * u) * (1 + Math.min(.3, f.t)); g.globalAlpha = a; g.font = sz + 'px ' + FONT; g.textAlign = 'center';
        g.lineWidth = 6; g.strokeStyle = '#2a0a06'; g.strokeText('擊破！', sx, yy - f.t * 60); g.fillStyle = '#ff5252'; g.fillText('擊破！', sx, yy - f.t * 60); g.globalAlpha = 1;
      }
    });
  }
  for (const n of S.nums) if (n.sx == null) {   // 傷害數字：第一格先算出畫面位置，之後就留在畫面上往上飄（不跟著跑道衝向鏡頭）
    push(wrapRel(n.r.dist - camZ), n.r.x, (sx, sy, s) => { const u = s * K; n.sx = clamp(sx + 200 * u, 30, W - 30); n.sy = sy - n.y * u - (n.r.ko ? n.r.ko.h * u : 0) - n.k * 26; n.sz = Math.max(16, Math.min(40, 100 * u)) * (n.big ? 1.3 : 1); });
  }
  list.sort((a, b) => b.rel - a.rel);
  for (const e of list) { const q = scr(e.c + e.x * ROADW, e.rel, 0); if (q.y > H + 400) continue; e.fn(q.x, q.y, q.s); }
  for (const n of S.nums) {
    if (n.sx == null) continue;
    const pop = n.t < .08 ? 1.5 - n.t / .08 * .5 : 1, sz = n.sz * pop, yy = n.sy - (1 - Math.pow(1 - Math.min(1, n.t / .6), 2)) * 34;
    g.globalAlpha = clamp(1 - (n.t - .5) * 2.5, 0, 1); g.font = sz + 'px ' + FONT; g.textAlign = 'center'; g.lineJoin = 'round';
    g.lineWidth = 5; g.strokeStyle = '#2a0a06'; g.strokeText(n.txt, n.sx, yy); g.fillStyle = n.col; g.fillText(n.txt, n.sx, yy); g.globalAlpha = 1;
  }
}

// ================= HUD（照參考影片：資訊要多） =================
function rr(x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }
function panel(x, y, w, h) { g.fillStyle = '#1a1020d9'; g.strokeStyle = '#2a0a06'; g.lineWidth = 3; g.beginPath(); g.roundRect(x, y, w, h, 10); g.fill(); g.stroke(); g.strokeStyle = '#ffffff22'; g.lineWidth = 1; g.beginPath(); g.roundRect(x + 3, y + 3, w - 6, h - 6, 8); g.stroke(); }
function txt(t, x, y, size, col, align, stroke) { const sm = size < 24; g.font = size + 'px ' + (sm ? FONT_S : FONT); g.textAlign = align || 'left'; g.lineJoin = 'round'; g.lineWidth = stroke == null ? (sm ? Math.max(2.5, size * .2) : Math.max(4, size * .2)) : sm ? Math.min(stroke, 3) : stroke; g.strokeStyle = '#2a0a06'; if (g.lineWidth > 0 && stroke !== 0) g.strokeText(t, x, y); g.fillStyle = col; g.fillText(t, x, y); }
// 加速中：畫面四周白色速度線往外衝
function drawSpeedLines(a, sides) {
  g.save(); g.globalAlpha = .75 * a; g.strokeStyle = '#fff'; g.lineCap = 'round';
  const cx = W / 2, cy = Y0 + 40, t = performance.now() / 1000;
  for (let i = 0; i < 26; i++) {
    const an = i / 26 * Math.PI * 2 + Math.sin(i * 7.3) * .1, ph = (t * 3 + i * .37) % 1;
    if (sides && Math.abs(Math.cos(an)) < .62) continue;
    const r0 = 150 + ph * 230, r1 = r0 + 70 + (i % 3) * 35;
    g.lineWidth = 3 + (i % 3) * 2; g.beginPath(); g.moveTo(cx + Math.cos(an) * r0, cy + Math.sin(an) * r0 * 1.4); g.lineTo(cx + Math.cos(an) * r1, cy + Math.sin(an) * r1 * 1.4); g.stroke();
  }
  g.restore();
}
// 名次：「第」小字＋大號漸層數字＋「名」＋「/32」，粗黑框＋白內框（跟開跑大字同風格）
function rankText(place, total, x, y) {
  const big = 40, sm = 20, top = place <= 3;
  const cols = place === 1 ? ['#fffbe0', '#ffd23f', '#ff8a00'] : top ? ['#ffffff', '#ffe08a', '#ffa64d'] : ['#ffffff', '#bfe9ff', '#4fa8ff'];
  g.save(); g.lineJoin = 'round'; g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  const part = (t, size, gx, fill) => {
    g.font = size + 'px ' + FONT;
    g.lineWidth = size * .3; g.strokeStyle = '#2a0a06'; g.strokeText(t, gx, y);
    if (fill) { g.lineWidth = size * .12; g.strokeStyle = '#fff'; g.strokeText(t, gx, y); }
    if (fill) { const gr = g.createLinearGradient(0, y - size * .85, 0, y); gr.addColorStop(0, cols[0]); gr.addColorStop(.5, cols[1]); gr.addColorStop(1, cols[2]); g.fillStyle = gr; } else g.fillStyle = '#fff3d6';
    g.fillText(t, gx, y); return g.measureText(t).width;
  };
  let cx = x; cx += part('第', sm, cx, false) + 3; cx += part(String(place), big, cx, true) + 3; cx += part('名', sm, cx, false) + 6;
  g.font = '16px ' + FONT; g.lineWidth = 4; g.strokeStyle = '#2a0a06'; g.strokeText('/' + total, cx, y); g.fillStyle = '#e8dcff'; g.fillText('/' + total, cx, y);
  g.restore();
}
function bar(x, y, w, h, v, c, label) {
  g.fillStyle = '#000'; g.fillRect(x - 2, y - 2, w + 4, h + 4); g.fillStyle = '#3a2f3f'; g.fillRect(x, y, w, h);
  g.fillStyle = c; g.fillRect(x, y, w * clamp(v, 0, 1), h); g.fillStyle = '#ffffff33'; g.fillRect(x, y, w * clamp(v, 0, 1), h / 3);
  if (label) txt(label, x + 5, y + h - 2, h - 1, '#fff', 'left', 3);
}
function drawHUD() {
  const me = S.me, order = rankOrder(), place = order.indexOf(me) + 1, total = S.R.length;
  // 左上：頭像、血、體力、絕招、圈數、時間、擊破數
  panel(8, 8, 252, 128);
  if (IMG.port) { g.imageSmoothingEnabled = true; g.drawImage(IMG.port, 16, 16, 58, 58); g.strokeStyle = '#2a0a06'; g.lineWidth = 3; g.strokeRect(16, 16, 58, 58); }
  txt(me.name, 82, 34, 18, me.col);
  bar(82, 42, 168, 14, me.hp / me.hpMax, me.hp / me.hpMax < .3 ? '#ff5252' : '#e53935', '血 ' + Math.max(0, Math.ceil(me.hp)) + '/' + me.hpMax);
  bar(82, 62, 168, 12, me.stam / 100, me.tired ? (Math.floor(S.t * 6) % 2 ? '#e57373' : '#9e9e9e') : '#29b6f6', me.tired ? '累了…' : '體力');
  const full = me.gauge >= 100 && !me.sp;
  bar(16, 82, 234, 15, me.gauge / 100, full ? (Math.floor(S.t * 8) % 2 ? '#ff4fa3' : '#ffd23f') : '#ff80c8', full ? '絕招 OK！' : '絕招・' + me.d.sp.label + ' ' + Math.floor(me.gauge) + '%');
  txt('圈 ' + Math.min(LAPS, Math.floor(me.dist / LEN) + 1) + '/' + LAPS, 16, 124, 17, '#fff');
  txt('⏱ ' + fmtT(S.t), 92, 124, 17, '#fff');
  txt('擊破 ' + me.kos, 176, 124, 17, '#ffd23f');
  // 名次
  panel(8, 142, 160, 46); rankText(place, total, 18, 178);
  // 鎖定目標
  if (S.target && S.targetT > 0) {
    const t = S.target; panel(8, 194, 212, 50);
    const pk = IMG['port_' + t.key]; if (pk) g.drawImage(pk, 14, 199, 40, 40);
    txt(t.name, 60, 214, 15, t.col); bar(60, 222, 150, 12, t.hp / t.hpMax, '#ff9100', Math.max(0, Math.ceil(t.hp)) + '/' + t.hpMax);
  }
  // 分數
  panel(W / 2 - 4, 8, 86, 40); txt(String(me.pts), W / 2 + 39, 36, 22, '#ffd23f', 'center');
  // 右上：速度 + 小地圖
  panel(W - 194, 56, 186, 156);
  txt(String(Math.round(me.speed / 330)), W - 158, 96, 30, '#fff', 'center'); txt('km/h', W - 158, 114, 12, '#ccc', 'center', 2);
  const mx = W - 124, my = 66, mw = 106, mh = 136;
  g.strokeStyle = '#2a0a06'; g.lineWidth = 12; trackPath(mx, my, mw, mh); g.stroke();
  g.strokeStyle = '#ff7043'; g.lineWidth = 8; trackPath(mx, my, mw, mh); g.stroke();
  const ord = { minion: 0, kaijin: 1, hero: 2, boss: 3 };
  const sorted = S.R.slice().sort((a, b) => (ord[a.type] + (a.isPlayer ? 9 : 0)) - (ord[b.type] + (b.isPlayer ? 9 : 0)));
  for (const r of sorted) {
    const p = mapPos(r.dist, mx, my, mw, mh), rad = r.isPlayer ? 6 : r.type === 'boss' ? 5 : r.type === 'minion' ? 2.2 : 3.6;
    g.fillStyle = r.isPlayer ? '#fff' : r.type === 'minion' ? '#b9a5e0' : r.col; g.beginPath(); g.arc(p.x, p.y, rad, 0, 7); g.fill();
    if (r.isPlayer || r.type === 'boss') { g.strokeStyle = r.isPlayer ? '#e53935' : '#fff'; g.lineWidth = 2; g.stroke(); }
  }
  // 右側：擊破字卡（從右邊彈進來：彩色標籤＋頭像＋名字＋分數，最新的在最上面）
  let fy = S.banner ? 304 : 240;   // 有圈數大標題時字卡往下讓開
  for (const f of S.feed) {
    const tin = Math.min(1, f.t / .18), slide = (1 - tin) * (1 - tin) * 230, pop = f.t < .18 ? 1 : f.t < .3 ? 1 + Math.sin((f.t - .18) / .12 * Math.PI) * .12 : 1;
    g.save(); g.globalAlpha = clamp(f.life * 2, 0, 1);
    const tw = 206, x0 = W - tw - 8 + slide, h = f.big ? 34 : 30;
    g.translate(x0 + tw / 2, fy - 6); g.scale(pop, pop); g.translate(-(x0 + tw / 2), -(fy - 6));
    panel(x0, fy - h / 2 - 6, tw, h);
    g.font = '900 15px ' + FONT; const lw = g.measureText(f.tag).width + 14;
    g.fillStyle = '#2a0a06'; rr(x0 + 4, fy - h / 2 - 3, lw + 2, h - 6, 6); g.fill();
    g.fillStyle = f.tagCol; rr(x0 + 5, fy - h / 2 - 2, lw, h - 8, 5); g.fill();
    txt(f.tag, x0 + 5 + lw / 2, fy + 2, 15, '#fff', 'center', 3);
    let nx = x0 + lw + 12;
    const pk = f.who && IMG['port_' + f.who]; if (pk) { g.drawImage(pk, nx, fy - h / 2 - 2, h - 8, h - 8); nx += h - 5; }
    txt(f.name, nx, fy + 2, f.big ? 15 : 14, f.big ? '#ffccbc' : '#fff', 'left', 3);
    if (f.pts) txt('+' + f.pts, x0 + tw - 7, fy + 2, 15, '#ffd23f', 'right', 3);
    g.restore(); fy += h + 6;
  }
  if (S.combo >= 2) {   // 連斬數：每多斬一個就彈一下
    const cp = S.comboPop == null ? 1 : S.comboPop, sc = cp < .1 ? 1.5 - cp * 5 : 1;
    txt(S.combo + ' 連斬！', W / 2, 300, Math.round((40 + Math.min(24, S.combo * 2)) * sc), S.combo >= 10 ? '#ff5a1f' : '#ffd23f', 'center', 8);
  }
  if (S.gaugePop && S.gaugePop.t < .9) {   // 絕招量表增加：「+8%」往上飄
    const p = S.gaugePop.t / .9; g.globalAlpha = p < .7 ? 1 : (1 - p) / .3;
    txt('+' + S.gaugePop.v + '%', 258, 96 - p * 18, Math.round(17 * (p < .12 ? 1.4 - p * 3.3 : 1)), '#ff80c8', 'left', 4); g.globalAlpha = 1;
  }
  if (S.count > 0 || S.t < 1.4) drawStartLights();
  if (S.count > 0) { const n = Math.ceil(S.count); if (n <= 3) popText(String(n), 430, 170, 1 - (S.count - n + 1), ['#fff7c2', '#ffd23f', '#ff9800']); }
  else if (S.t < 1.1) popText('開跑！', 430, 128, S.t / 1.1, ['#ffffff', '#ffe066', '#ff5a1f'], true);
  if (S.me.boost > 0) drawSpeedLines(Math.min(1, S.me.boost * 2));
  else if (!S.me.ko && S.me.speed > 8600) drawSpeedLines(clamp((S.me.speed - 8600) / 1800, 0, 1) * .3, true);   // 衝刺：只有畫面兩側淡淡的速度線，中間留白
  if (S.boostMsg > 0) popText('加速！', 255, 56, 1 - S.boostMsg, ['#ffffff', '#9dffb0', '#18c24a']);
  if (S.msg) bigText(S.msg.t, '#ffd23f', 42, 370);
  if (S.warn) {   // 上方紅色警告條：怪人從後面逼近
    const a = Math.min(1, S.warn.t0 * 5, S.warn.life * 3), blink = .75 + Math.sin(S.warn.t0 * 14) * .25;
    g.save(); g.globalAlpha = a; g.font = '15px ' + FONT; const w = Math.min(172, g.measureText(S.warn.t).width + 24), cx = 257;
    g.fillStyle = '#2a0a06'; rr(cx - w / 2 - 2, 148, w + 4, 32, 16); g.fill();
    g.fillStyle = 'rgba(200,30,40,' + blink + ')'; rr(cx - w / 2, 150, w, 28, 14); g.fill();
    txt(S.warn.t, cx, 170, 15, '#fff', 'center', 3); g.restore();
  }
  if (S.banner) {   // 進入新的一圈：橫幅大標題＋副標
    const b = S.banner, p = b.t0 / 2, a = p < .1 ? p / .1 : p > .85 ? (1 - p) / .15 : 1, sl = p < .12 ? (1 - p / .12) * 60 : 0;
    g.save(); g.globalAlpha = clamp(a, 0, 1);
    const band = g.createLinearGradient(0, 0, W, 0); band.addColorStop(0, '#1a102000'); band.addColorStop(.2, '#1a1020e6'); band.addColorStop(.8, '#1a1020e6'); band.addColorStop(1, '#1a102000');
    g.fillStyle = band; g.fillRect(0, 186, W, 96);
    g.fillStyle = '#ffd23f'; g.fillRect(W * .15, 188, W * .7, 2); g.fillRect(W * .15, 278, W * .7, 2);
    txt(b.t, W / 2 - sl, 240, 48, '#ffe066', 'center', 8);
    txt(b.sub, W / 2 + sl, 268, 17, '#fff', 'center', 4); g.restore();
  }
  const b = $('bSp'); if (b) { b.classList.toggle('full', full); b.classList.toggle('gain', !full && !!S.gaugePop && S.gaugePop.t < .25); $('spPct').textContent = full ? 'OK!' : Math.floor(me.gauge) + '%'; }
}
function fmtT(t) { const m = Math.floor(t / 60), s = Math.floor(t % 60); return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s; }
// 起跑燈號：從上方吊下來，3→亮一顆紅、2→兩顆、1→三顆紅，開跑→全部變綠，再收上去
function drawStartLights() {
  const n = S.count > 0 ? Math.ceil(S.count) : 0, go = S.count <= 0;
  const drop = S.count > 3 ? 1 - (S.count - 3) / .4 : go ? 1 - clamp((S.t - .9) / .5, 0, 1) : 1;
  const bw = 250, bh = 92, x = W / 2 - bw / 2, y = 222 - (1 - Math.max(0, drop)) * 330;
  g.save();
  g.fillStyle = '#2a0a06'; g.fillRect(W / 2 - 60, y - 34, 8, 34); g.fillRect(W / 2 + 52, y - 34, 8, 34); g.fillRect(W / 2 - 80, y - 40, 160, 8);   // 短吊架
  g.beginPath(); g.roundRect(x - 6, y - 6, bw + 12, bh + 12, 22); g.fillStyle = '#2a0a06'; g.fill();
  g.beginPath(); g.roundRect(x, y, bw, bh, 18); g.fillStyle = '#3b3f48'; g.fill();
  g.fillStyle = '#ffffff22'; g.fillRect(x + 10, y + 8, bw - 20, 8);
  for (let i = 0; i < 3; i++) {
    const cx = x + 47 + i * 78, cy = y + bh / 2, on = go || (n > 0 && i < 4 - n);
    const col = go ? ['#b9ffb0', '#35e04a', '#0b7a1c'] : on ? ['#ffd0c8', '#ff3b2f', '#8a0d07'] : ['#555', '#2c2c2c', '#151515'];
    if (on) { g.shadowColor = go ? '#3dff5a' : '#ff3b2f'; g.shadowBlur = 30; }
    g.beginPath(); g.arc(cx, cy, 33, 0, 7); g.fillStyle = '#111'; g.fill(); g.shadowBlur = 0;
    const gr = g.createRadialGradient(cx - 9, cy - 10, 3, cx, cy, 28); gr.addColorStop(0, col[0]); gr.addColorStop(.5, col[1]); gr.addColorStop(1, col[2]);
    g.beginPath(); g.arc(cx, cy, 27, 0, 7); g.fillStyle = gr; g.fill();
    g.lineWidth = 4; g.strokeStyle = '#2a0a06'; g.stroke();
  }
  g.restore();
}
// 卡通大字：彈跳放大進場、漸層填色、粗黑外框＋白內框、斜放、陰影；p＝0→1 的動畫進度
function popText(t, y, size, p, cols, burst) {
  const s = p < .18 ? .4 + p / .18 * .8 : p < .3 ? 1.2 - (p - .18) / .12 * .2 : 1, a = p > .8 ? (1 - p) / .2 : 1;
  g.save(); g.globalAlpha = clamp(a, 0, 1); g.translate(W / 2, y); g.rotate(-.06); g.scale(s, s);
  if (burst) {   // 背後放射光芒
    g.save(); g.rotate(p * 1.5); g.fillStyle = '#ffd23f55';
    for (let i = 0; i < 14; i++) { g.rotate(Math.PI * 2 / 14); g.beginPath(); g.moveTo(0, 0); g.lineTo(-22, -260); g.lineTo(22, -260); g.closePath(); g.fill(); }
    g.restore();
  }
  g.font = size + 'px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  g.fillStyle = '#2a0a06'; g.fillText(t, 6, 10);                                  // 落地陰影
  g.lineWidth = size * .2; g.strokeStyle = '#2a0a06'; g.strokeText(t, 0, 0);       // 粗黑外框
  g.lineWidth = size * .09; g.strokeStyle = '#fff'; g.strokeText(t, 0, 0);         // 白內框
  const gr = g.createLinearGradient(0, -size * .45, 0, size * .45); gr.addColorStop(0, cols[0]); gr.addColorStop(.45, cols[1]); gr.addColorStop(1, cols[2]);
  g.fillStyle = gr; g.fillText(t, 0, 0);
  g.restore(); g.textBaseline = 'alphabetic';
}
function bigText(t, c, size, y) { if (t) txt(t, W / 2, y, size, c, 'center', 12); }
// 小地圖：直立的操場橢圓，起點在右邊直線中間、逆時針跑
function mapPos(dist, mx, my, mw, mh) {
  const u = (((dist % LEN) + LEN) % LEN) / SEG, r = mw / 2, L = mh - mw, cx = mx + r, cy0 = my + r;
  if (u < 150) return { x: cx + r, y: cy0 + L / 2 - (u / 150) * L / 2 };
  if (u < 450) { const a = -(u - 150) / 300 * Math.PI; return { x: cx + Math.cos(a) * r, y: cy0 + Math.sin(a) * r }; }
  if (u < 750) return { x: cx - r, y: cy0 + (u - 450) / 300 * L };
  if (u < 1050) { const a = Math.PI - (u - 750) / 300 * Math.PI; return { x: cx + Math.cos(a) * r, y: cy0 + L + Math.sin(a) * r }; }
  return { x: cx + r, y: cy0 + L - (u - 1050) / 150 * L / 2 };
}
function trackPath(mx, my, mw, mh) { const r = mw / 2; g.beginPath(); g.moveTo(mx + mw, my + mh - r); g.lineTo(mx + mw, my + r); g.arc(mx + r, my + r, r, 0, Math.PI, true); g.lineTo(mx, my + mh - r); g.arc(mx + r, my + mh - r, r, Math.PI, 0, true); g.closePath(); }
function rankOrder() { return S.placeOrder.concat(S.R.filter(r => !r.finished).sort((a, b) => b.dist - a.dist)); }

function render() {
  const sh = shake > 0 ? shake * 22 : 0, pk = Math.exp(-punchT * 14) * Math.cos(punchT * 34), z = 1 + zoomP;   // 隨機抖動＋沿攻擊方向推出去再彈回＋微微放大（以主角附近為中心）
  g.setTransform(z, 0, 0, z, W / 2 * (1 - z) + rnd(-sh, sh) + punchX * pk, 640 * (1 - z) + rnd(-sh, sh) + punchY * pk);
  computeSegs(); drawBg(); drawRoad(); drawEntities();
  g.setTransform(1, 0, 0, 1, 0, 0);
  if (flash > 0) { g.fillStyle = 'rgba(255,240,250,' + Math.min(.6, flash * 2) + ')'; g.fillRect(0, 0, W, H); }
  if (!S.demo) drawHUD();
}
// 標題／選角背景：一群人慢慢跑
function startDemo() {
  OBS = [];
  const R = HEROES.concat(['rhino', 'typhoon', 'virus', 'president']).map((k, i) => makeRunner(k, false, i % LANES, 500 + i * 450));
  for (let i = 0; i < 12; i++) R.push(makeRunner('minion', false, i % LANES, rnd(300, 6000)));
  const me = makeRunner('witch', false, 2, 0); R.push(me);
  S = { R, me, t: 0, count: 0, fx: [], proj: [], nums: [], feed: [], camX: 0, bgOff: 0, placeOrder: [], demo: true };
  camD = CAMD; zoomP = 0; punchT = 9;
}
function updateDemo(dt) { S.t += dt; for (const r of S.R) { r.speed = 5200 + (r === S.me ? 0 : (r.cruise % 7) * 60); r.dist += r.speed * dt; r.anim += dt * (2 + r.speed / 900); } S.bgOff += segAt(Math.floor(S.me.dist / SEG)).curve * S.me.speed * dt * .0012; }

// ================= 畫面流程 =================
function showResult() {
  S.resultShown = true;
  const order = rankOrder(), me = S.me, place = order.indexOf(me) + 1;
  music(place <= 3 ? 'victory' : 'defeat');
  $('resT').textContent = place === 1 ? '🏆 第一名！' : place <= 3 ? '第 ' + place + ' 名！好棒！' : '第 ' + place + ' 名…再接再厲！';
  let rows = '';
  order.filter(r => r.type !== 'minion' || r.finished).slice(0, 12).forEach(r => { rows += `<tr class="${r.isPlayer ? 'me' : ''}"><td>${order.indexOf(r) + 1}</td><td>${r.name}</td><td>${r.finished ? fmtT(r.finishT) : '還在跑'}</td><td>擊破 ${r.kos}</td></tr>`; });
  $('resBody').innerHTML = `<table>${rows}</table><div style="margin-top:10px;color:#ffd23f">分數 ${me.pts}　擊破 ${me.kos}　最高 ${S.bestCombo} 連斬<br>被擊倒 ${me.downs} 次</div>`;
  $('result').classList.add('on'); $('ctl').classList.remove('on');
  state = 'result';
}
const HERO_SEL_SFX = { witch: ['broom', 1.9], principal: ['laser', 1.75], editor: ['water', 1.9], coach: ['spray', 2.0] };
function buildSelect() {
  const box = $('cards'); box.innerHTML = '';
  for (const k of HEROES) {
    const h = CH[k], d = document.createElement('div'); d.className = 'card' + (k === heroSel ? ' sel' : '');
    d.innerHTML = `<img src="${(IMG['port_' + k] || {}).src || h.port}"><div class="nm pop">${h.name}</div><div class="mv">${h.desc}</div>`;   // 用載入時已經抓好的那張（webp），不要再抓一次 PNG
    d.onclick = () => {
      heroSel = k;
      duckMusic(.6);
      sfx('click', 1.4);
      const hs = HERO_SEL_SFX[k];
      if (hs) sfx(hs[0], hs[1], 1.05);   // 切換不同角色播放響亮的專屬招牌音效
      document.querySelectorAll('.card').forEach(c => c.classList.remove('sel')); d.classList.add('sel');
    };
    box.appendChild(d);
  }
}
function go() {
  sfx('lap_bell', 1.45); $('select').classList.remove('on'); $('result').classList.remove('on');
  IMG.port = IMG['port_' + heroSel];
  $('ctl').classList.add('on');
  startRace();
}
function toSelect() { sfx('click', 1.35); $('result').classList.remove('on'); $('pause').classList.remove('on'); $('ctl').classList.remove('on'); S = null; state = 'select'; paused = false; $('select').classList.add('on'); buildSelect(); music('title'); }
$('bStart').onclick = () => { duckMusic(.5); sfx('star', 1.5); $('title').classList.remove('on'); $('select').classList.add('on'); state = 'select'; buildSelect(); if (!musicEl || curMusic !== 'title') music('title'); };
$('bGo').onclick = go;
$('bAgain').onclick = go;
$('bSel').onclick = toSelect;
$('bPause').onclick = () => { if (state !== 'race') return; paused = true; $('pause').classList.add('on'); if (musicEl) musicEl.pause(); };
$('bResume').onclick = () => { paused = false; $('pause').classList.remove('on'); if (musicEl && !muted) musicEl.play().catch(() => { }); };
$('bQuit').onclick = toSelect;
$('bMute').onclick = () => { muted = !muted; $('bMute').textContent = muted ? '🔇' : '🔊'; if (muted) { if (musicEl) musicEl.pause(); } else music(curMusic); };

function fit() { const s = Math.min(innerWidth / W, innerHeight / H); $('wrap').style.transform = `translate(-50%,-50%) scale(${s})`; }
addEventListener('resize', fit); fit();

// ================= 主迴圈 =================
let last = performance.now();
function loop(now) {
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  try {
    if (pressed.esc && state === 'race') (paused ? $('bResume') : $('bPause')).onclick();
    if (pressed.mute) $('bMute').onclick();
    if (state === 'race' && S && !S.demo) { if (!paused) update(dt); render(); }
    else if (state === 'result' && S) { for (const r of S.R) updateRunner(r, dt, r.isPlayer ? {} : aiInput(r, dt)); S.camX = lerp(S.camX, S.me.x * ROADW, .1); render(); }
    else { if (!S || !S.demo) startDemo(); updateDemo(dt); render(); }
  } catch (e) { console.error(e); }
  for (const k in pressed) pressed[k] = false;
  requestAnimationFrame(loop);
}
const PORTS = { minion: 'img/p_minion.png', rhino: 'img/p_rhino.png', typhoon: 'img/p_typhoon.png', virus: 'img/p_virus.png', president: 'img/p_shacho.png', witch: 'img/p_witch.png', principal: 'img/p_principal.png', editor: 'img/p_editor.png', coach: 'img/p_coach.png' };
loadSfx();   // 提早載入音效，讓讀取完成與選角立刻有聲
Promise.all([
  loadAtlas(),
  track(loadImg('bg', 'img/bg_school.jpg'), 350000), track(loadImg('bg_far', 'img/bg_far.jpg'), 150000),
  ...Object.entries(PORTS).map(([k, u]) => track(loadImg('port_' + k, u), 100000)),
]).then(() => {
  ldDone = true; clearInterval(ldTimer); $('load').style.display = 'none';
  if (!muted) {
    sfx('star', .75);
    if (actx && actx.state === 'running') { beep(784, .11); setTimeout(() => beep(1046, .18), 95); }
    music('title');
  }
  requestAnimationFrame(loop);
});
$('ldRetry').onclick = () => location.reload();
loadUI();
