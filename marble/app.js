// sim.js
// 賽道與彈珠物理。不碰畫面，瀏覽器和 Node 都能跑。
// 做法：賽道是一條中心線，每個取樣點帶有座標框架；彈珠在框架裡和 U 形斷面碰撞，所以不會卡在接縫。
(function (root) {
  const DS = 0.25, R = 0.5, G = 20, DT = 1 / 240, FPS = 60, COUNT = 8, BOWL = 0.05;

  // 自己算三角函數：各家瀏覽器內建的尾數會差一點點，滾久了連冠軍都會換人。
  // 只用加減乘除，每台裝置算出來才會一模一樣（算法取自 Sun 的 fdlibm，可自由使用；|x| 在十萬以內）。這個檔案不要用 Math.sin / cos / tan / pow
  const kSin = (x, y) => { const z = x * x, v = z * x, r = 8.33333333332248946124e-3 + z * (-1.98412698298579493134e-4 + z * (2.75573137070700676789e-6 + z * (-2.50507602534068634195e-8 + z * 1.58969099521155010221e-10))); return x - ((z * (0.5 * y - v * r) - y) - v * -1.66666666666666324348e-1); };
  const kCos = (x, y) => { const z = x * x, r = z * (4.16666666666666019037e-2 + z * (-1.38888888888741095749e-3 + z * (2.48015872894767294178e-5 + z * (-2.75573143513906633035e-7 + z * (2.08757232129817482790e-9 + z * -1.13596475577881948265e-11))))), h = 0.5 * z, w = 1 - h; return w + (((1 - w) - h) + (z * r - x * y)); };
  function wave(x, shift) {
    let n = 0, a = x, b = 0;
    if (x > 0.7853981633974483 || x < -0.7853981633974483) { // 先扣掉整數個直角
      n = Math.round(x * 6.36619772367581382433e-1); const r = x - n * 1.57079632673412561417, w = n * 6.07710050650619224932e-11; a = r - w; b = (r - a) - w;
    }
    const q = (n + shift) & 3, v = q & 1 ? kCos(a, b) : kSin(a, b); return q & 2 ? -v : v;
  }
  const sin = x => wave(x, 0), cos = x => wave(x, 1);

  // 零件：len 長度、turn 轉彎角度（右為正）、pitch 下坡角（弧度）、w 半寬
  const PIECES = [
    { kind: 'start', len: 16, pitch: 0.16 },
    { kind: 'straight', len: 14, pitch: 0.2 },
    { kind: 'bumper', len: 28, pitch: 0.27, w: 4.2 },
    { kind: 'curve', len: 24, turn: 90, pitch: 0.16 },
    { kind: 'helix', len: 60, turn: -360, pitch: 0.15 },
    { kind: 'boost', len: 18, pitch: 0.1 },
    { kind: 'jump', len: 26 },
    { kind: 'curve', len: 18, turn: 70, pitch: 0.12 },
    { kind: 'curve', len: 32, turn: -140, pitch: 0.12 },
    { kind: 'curve', len: 18, turn: 70, pitch: 0.12 },
    { kind: 'bowl', len: 28, pitch: 0.14 },
    { kind: 'hammer', len: 30, pitch: 0.2, w: 3.4 },
    { kind: 'curve', len: 48, turn: 180, pitch: 0.15 },
    { kind: 'gate', len: 16, pitch: 0.17, w: 3 },
    { kind: 'fork', len: 38, pitch: 0.23, w: 4.2 },
    { kind: 'curve', len: 26, turn: 90, pitch: 0.16 },
    { kind: 'flipper', len: 28, pitch: 0.25, w: 3.7 },
    { kind: 'tramp', len: 32, pitch: 0.2, w: 3.2 },
    { kind: 'finish', len: 34, pitch: 0.12 },
    { kind: 'runout', len: 16, pitch: 0.07, w: 0.62 },
  ];

  // 搭軌道用的零件。id 是存檔代碼，改了舊存檔會讀不回來
  const KIT = [
    { id: 's', name: '直線', kind: 'straight', len: 18, pitch: 0.18 },
    { id: 'd', name: '陡坡', kind: 'steep', len: 24, pitch: 0.36 },
    { id: 'l', name: '左彎', kind: 'curve', len: 24, turn: -90, pitch: 0.16 },
    { id: 'r', name: '右彎', kind: 'curve', len: 24, turn: 90, pitch: 0.16 },
    { id: 'L', name: '左迴轉', kind: 'curve', len: 46, turn: -180, pitch: 0.15 },
    { id: 'R', name: '右迴轉', kind: 'curve', len: 46, turn: 180, pitch: 0.15 },
    { id: 'q', name: '左螺旋', kind: 'helix', len: 60, turn: -360, pitch: 0.15 },
    { id: 'e', name: '右螺旋', kind: 'helix', len: 60, turn: 360, pitch: 0.15 },
    { id: 'j', name: '跳台', kind: 'jump', len: 26 },
    { id: 'b', name: '加速帶', kind: 'boost', len: 18, pitch: 0.1 },
    { id: 'p', name: '釘板', kind: 'pins', len: 28, pitch: 0.27, w: 4.6 },
    { id: 'w', name: '轉盤', kind: 'spinner', len: 38, pitch: 0.28, w: 4.3 },
    { id: 'o', name: '大漏斗', kind: 'bowl', len: 28, pitch: 0.14, max: 3 },
    { id: 't', name: '彈跳床', kind: 'tramp', len: 32, pitch: 0.2, w: 3.2 },
    { id: 'u', name: '碰碰柱', kind: 'bumper', len: 28, pitch: 0.27, w: 4.2 },
    { id: 'h', name: '擺錘', kind: 'hammer', len: 30, pitch: 0.2, w: 3.4 },
    { id: 'a', name: '活塞', kind: 'piston', len: 28, pitch: 0.22, w: 3.4 },
    { id: 'v', name: '撥片', kind: 'flipper', len: 28, pitch: 0.25, w: 3.7 },
    { id: 'n', name: '風洞', kind: 'wind', len: 26, pitch: 0.2, w: 3.2 },
    { id: 'm', name: '傳送門', kind: 'portal', len: 30, pitch: 0.18, w: 3.4 },
    { id: 'z', name: '階梯', kind: 'stairs', len: 26, pitch: 0.3 },
    { id: 'c', name: '升降帶', kind: 'lift', len: 26, pitch: -0.26, max: 3 },
    { id: 'f', name: '窄道', kind: 'funnel', len: 26, pitch: 0.16 },
    { id: 'k', name: '岔路', kind: 'fork', len: 38, pitch: 0.23, w: 4.2 },
    { id: 'g', name: '閘門', kind: 'gate', len: 16, pitch: 0.17, w: 3, max: 1 },
  ];
  const byId = Object.fromEntries(KIT.map(k => [k.id, k])), MAX = 24;
  // 'slrp…' → 完整零件列表，起點和終點自動補上
  const expand = code => [PIECES[0], ...[...code].filter(c => byId[c]).map(c => byId[c]), ...PIECES.slice(-2)];

  // 兩段軌道水平重疊、垂直距離又不夠，就是相撞
  function clash(track) {
    const F = track.F, step = 5;
    for (let i = 0; i < F.length; i += step) for (let j = i + 60; j < F.length; j += step) {
      const a = F[i], b = F[j], dy = a.P[1] - b.P[1];
      if (a.w > RAD && track.bowls.some(q => i < q.i1 && i >= q.i0 && j < q.i1 + 60)) continue; // 大漏斗和它自己的出口
      if (b.w > RAD && track.bowls.some(q => j >= q.i0 && j < q.i1 && i > q.i0 - 60)) continue;
      if (dy > 5 || dy < -5) continue;
      const x = a.P[0] - b.P[0], z = a.P[2] - b.P[2], r = a.w + b.w + 1;
      if (x * x + z * z < r * r) return true;
    }
    return false;
  }
  // 能不能在第 at 個位置插入零件 id
  function fits(code, at, id) {
    if (code.length >= MAX || (byId[id].max && [...code].filter(c => c === id).length >= byId[id].max)) return false;
    return !clash(buildTrack(expand(code.slice(0, at) + id + code.slice(at))));
  }

  // 分享連結：#race=賽道代碼-場次。代碼空白就是官方賽道
  const toLink = (code, seed) => `#race=${code}-${(seed >>> 0).toString(36)}`;
  // 連結可能是別人亂改的，每一項都要檢查，不對就回傳 null
  function fromLink(hash) {
    const m = /^#race=([a-zA-Z]*)-([0-9a-z]{1,7})$/.exec(hash || ''); if (!m) return null;
    const code = m[1], seed = parseInt(m[2], 36), all = [...code];
    if (seed > 0xffffffff || code.length > MAX || all.some(c => !Object.hasOwn(byId, c) || (byId[c].max && all.filter(q => q === c).length > byId[c].max))) return null;
    return code && clash(buildTrack(expand(code))) ? null : { code, seed };
  }

  // 大漏斗：半徑 RAD 的碗，球繞著圈往下，從中間 HOLE 的洞掉到下一段。h(r) 是碗面高度，g(r) 是坡度
  const RAD = 7, HOLE = 1.25, SPAN = RAD - HOLE, LEAD = 8, ZONE = 10;
  const bowlH = r => { const u = (RAD - Math.min(RAD, Math.max(HOLE, r))) / SPAN; return -(1.6 * u + 1.6 * u * u); };
  const bowlG = r => { const u = (RAD - Math.min(RAD, Math.max(HOLE, r))) / SPAN; return (1.6 + 3.2 * u) / SPAN; };
  const bowlAt = (track, s) => track.bowls.find(q => s >= q.z0 && s < q.z1);
  // 階梯：踏面比坡道平緩，每 STEP 長掉一階
  const STEP = 2.6, TREAD = sin(0.3) / cos(0.3) - 0.09;
  const stairAt = (track, s) => { for (const q of track.stairs) if (s > q.s0 && s < q.s1) return ((s - q.s0) % STEP) * TREAD; return -1; };

  // 會動的機關都是時間的函數，物理和畫面共用同一套
  const pushOf = (q, t) => { const u = sin(q.om * t + q.ph); return u > 0 ? q.reach * Math.min(1, u * 1.6) : 0; };
  // 撥片：平常斜斜指向下游，每隔一段時間往回揮一下
  const flipOf = (q, t) => { const u = ((t + q.ph) % q.T) / 0.42; return 0.75 - (u < 1 ? 1.15 * sin(Math.PI * u) : 0); };
  const windOf = (q, t) => { const u = sin(1.5 * t + q.ph); return u > 0 ? q.dir * 15 * u : 0; };

  // 終點的格子：第 k 名停在這裡，一顆一格
  const CELL = 1.36, cellAt = (track, k) => track.length - 0.75 - k * CELL;

  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function smooth(a, win) {
    const k = Math.round(win / DS / 2), out = new Array(a.length);
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < a.length; i++) {
        let s = 0;
        for (let j = -k; j <= k; j++) s += a[Math.max(0, Math.min(a.length - 1, i + j))];
        out[i] = s / (2 * k + 1);
      }
      a = out.slice();
    }
    return a;
  }

  function buildTrack(pieces = PIECES) {
    let kap = [], pit = [], wid = [];
    const parts = [], pins = [], spinners = [], boosts = [], dividers = [], bowls = [], tramps = [], hammers = [], stairs = [], belts = [], pistons = [], flippers = [], winds = [], portals = [];
    let s = 0;
    for (const p of pieces) {
      const n = Math.round(p.len / DS), w = p.w || 2.7, s0 = s;
      for (let i = 0; i < n; i++) {
        const u = i / n;
        kap.push(((p.turn || 0) * Math.PI / 180) / p.len);
        pit.push(p.kind === 'jump' ? (u < 0.3 ? 0.03 : u < 0.62 ? 0.52 : 0.1) : p.pitch);
        wid.push(p.kind === 'funnel' ? (u < 0.55 ? 2.7 - 1.65 * (u / 0.55) : u < 0.75 ? 1.05 : 2.7) : p.kind === 'bowl' ? (u < 0.12 ? 2.7 : u < 0.66 ? 1.5 : 2.4) : p.kind === 'finish' ? (u < 0.5 ? 2.7 : u < 0.76 ? 2.7 - 2.08 * (u - 0.5) / 0.26 : 0.62) : w); // 終點收成一次只過一顆
      }
      if (p.kind === 'pins') {
        let row = 0;
        for (let q = s0 + 4; q < s0 + p.len - 3; q += 3.3, row++)
          for (const x of row % 2 ? [-2.6, 0, 2.6] : [-1.3, 1.3]) pins.push({ s: q, x, r: 0.24 });
      }
      if (p.kind === 'spinner') [[11, 1.3], [26, -1.3]].forEach(([d, om]) => spinners.push({ s: s0 + d, om, L: 1.7, r: 0.18 }));
      if (p.kind === 'boost') boosts.push({ s0: s0 + 5, s1: s0 + 11, x0: -1.6, x1: 1.6 });
      if (p.kind === 'bowl') bowls.push({ i0: Math.round((s0 + LEAD) / DS), i1: Math.round((s0 + LEAD + ZONE) / DS), z0: s0 + LEAD, z1: s0 + LEAD + ZONE });
      if (p.kind === 'tramp') for (const d of [5, 13, 21]) tramps.push({ s0: s0 + d, s1: s0 + d + 4 });
      if (p.kind === 'bumper') [[5, -1.6], [9, 1.7], [13, -1.8], [17, 1.8], [21, -1.6], [25, 1.5]].forEach(([d, x]) => pins.push({ s: s0 + d, x, r: 0.7, kick: 4.6 }));
      if (p.kind === 'hammer') [[8, 1.7, 0], [15, -1.9, 1], [22, 1.8, 2]].forEach(([d, om, ph]) => hammers.push({ s: s0 + d, om, ph, L: 4.6, r: 0.75, A: 0.55 }));
      if (p.kind === 'piston') [[6, -1], [11, 1], [16, -1], [21, 1]].forEach(([d, side], i) => pistons.push({ s: s0 + d, side, w: p.w, reach: 3.6, half: 1.5, om: 2.6, ph: i * 1.9 }));
      if (p.kind === 'flipper') [[9, 0], [20, 1.1]].forEach(([d, ph]) => { for (const side of [-1, 1]) flippers.push({ s: s0 + d, side, x: side * (p.w - 0.25), L: 1.95, r: 0.2, T: 1.9, ph: ph + (side > 0 ? 0.5 : 0) }); });
      if (p.kind === 'wind') [[3, 1], [13, -1]].forEach(([d, dir], i) => winds.push({ s0: s0 + d, s1: s0 + d + 9, dir, w: p.w, ph: i * 2.2 }));
      if (p.kind === 'portal') portals.push({ s: s0 + 9, x: -1.75, to: s0 + 24, good: true }, { s: s0 + 9, x: 1.75, to: s0 + 2, good: false });
      if (p.kind === 'stairs') stairs.push({ s0: s0 + 1, s1: s0 + 1 + STEP * 9 });
      if (p.kind === 'lift') belts.push({ s0: s0 - 0.5, s1: s0 + p.len + 0.5, v: 6.5 });
      if (p.kind === 'fork') {
        dividers.push({ s0: s0 + 6, s1: s0 + 31, r: 0.2 });
        pins.push({ s: s0 + 6, x: 0, r: 0.2, hidden: true });
        boosts.push({ s0: s0 + 13, s1: s0 + 19, x0: 0.9, x1: 2.9 });
        [11, 16, 21, 26].forEach((d, i) => pins.push({ s: s0 + d, x: i % 2 ? -2.6 : -2.45, r: 0.24 }));
      }
      s += n * DS;
      parts.push({ kind: p.kind, s0, s1: s });
    }
    kap = smooth(kap, 5); pit = smooth(pit, 4); wid = smooth(wid, 3);
    const bank = smooth(kap.map(k => Math.max(-0.35, Math.min(0.35, k * 3.2))), 9);

    const N = kap.length, F = [];
    let th = 0, x = 0, y = 0, z = 0, q = 0;
    for (let i = 0; i < N; i++) {
      const bw = bowls[q];
      if (bw && i >= bw.i0) { // 碗的範圍：中心線直接移到洞的正上方，出口從洞底重新開始
        const sn = sin(th), cs = cos(th);
        if (i === bw.i0) { const a = 2.6, d = RAD - 1.5 - 0.2; bw.c = [x + sn * a + cs * d, y - 1.3, z - cs * a + sn * d]; bw.rim = F[i - 1]; }
        if (i < bw.i1) { F.push({ P: [bw.c[0], bw.c[1] + bowlH(HOLE) * (i - bw.i0) / (bw.i1 - bw.i0), bw.c[2]], T: [sn, 0, -cs], U: [0, 1, 0], R: [cs, 0, sn], w: RAD + 0.4 }); continue; }
        x = bw.c[0] - sn * 1.6; z = bw.c[2] + cs * 1.6; y = bw.c[1] + bowlH(HOLE) - 2.4; q++;
      }
      const cp = cos(pit[i]), sp = sin(pit[i]), sn = sin(th), cs = cos(th);
      const T = [sn * cp, -sp, -cs * cp], R0 = [cs, 0, sn];
      const U0 = [R0[1] * T[2] - R0[2] * T[1], R0[2] * T[0] - R0[0] * T[2], R0[0] * T[1] - R0[1] * T[0]];
      const cb = cos(bank[i]), sb = sin(bank[i]);
      F.push({
        P: [x, y, z], T,
        U: U0.map((u, k) => u * cb + R0[k] * sb),
        R: R0.map((r, k) => r * cb - U0[k] * sb), w: wid[i],
      });
      x += T[0] * DS; y += T[1] * DS; z += T[2] * DS; th += kap[i] * DS;
    }
    const lift = 7 - Math.min(...F.map(f => f.P[1]));
    F.forEach(f => (f.P[1] += lift)); bowls.forEach(b => (b.c[1] += lift));
    const fin = parts.find(p => p.kind === 'finish'), gate = parts.find(p => p.kind === 'gate');
    return { F, parts, pins, spinners, boosts, dividers, bowls, tramps, hammers, stairs, belts, pistons, flippers, winds, portals, length: (N - 1) * DS, finishS: fin.s1 - 3, gateS: gate ? gate.s1 - 4 : undefined, startS: 11 };
  }

  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const lerp = (o, a, b, t) => { o[0] = a[0] + (b[0] - a[0]) * t; o[1] = a[1] + (b[1] - a[1]) * t; o[2] = a[2] + (b[2] - a[2]) * t; };
  function frameAt(track, s, o = {}) {
    const q = Math.max(0, Math.min(track.length - 1e-6, s)) / DS, i = Math.floor(q), t = q - i;
    const a = track.F[i], b = track.F[i + 1];
    if (!o.P) { o.P = [0, 0, 0]; o.T = [0, 0, 0]; o.U = [0, 0, 0]; o.R = [0, 0, 0]; }
    lerp(o.P, a.P, b.P, t); lerp(o.T, a.T, b.T, t); lerp(o.U, a.U, b.U, t); lerp(o.R, a.R, b.R, t);
    o.w = a.w + (b.w - a.w) * t; o.dw = (b.w - a.w) / DS;
    return o;
  }
  const floorY = x => BOWL * x * x;
  function place(track, s, x, h = 0) {
    const f = frameAt(track, s), y = floorY(x) + h;
    return [0, 1, 2].map(k => f.P[k] + f.R[k] * x + f.U[k] * y);
  }

  // 一口氣算完整場
  function race(track, seed, maxT = 150) { const g = play(track, seed, maxT); let r; do r = g.next(); while (!r.done); return r.value; }
  // 逐格算：每格停一次。drive = { me, input: { x: -1~1, dash } } 時，玩家可以輕推自己選的那顆，其他球由電腦駕駛
  const DASH = 3, NUDGE = 7, RIVAL = 0.1, PUSH = 0.65; // RIVAL：對手閃障礙的平均技術，0 是不操控、1 是高手。PUSH：對手三次衝刺每次用掉的機率
  // 對手的駕駛：看前面 5 公尺找空檔，遇到加速帶和好的傳送門就靠過去
  function lane(track, s, x) {
    const gate = track.portals.find(q => q.good && q.s > s && q.s - s < 12); if (gate) return gate.x;
    const pad = track.boosts.find(q => q.s1 > s && q.s0 - s < 16); if (pad) return (pad.x0 + pad.x1) / 2;
    let best = 0, room = -1; const pins = track.pins.filter(p => p.s > s + 0.5 && p.s < s + 5); if (!pins.length) return 0;
    for (let q = -3; q <= 3; q += 0.5) { let g = 9; for (const p of pins) g = Math.min(g, Math.abs(p.x - q)); g -= Math.abs(q - x) * 0.15; if (g > room) { room = g; best = q; } }
    return best;
  }
  function* play(track, seed, maxT = 150, drive = null, live = {}) {
    const rand = rng(seed), slots = [...Array(COUNT).keys()];
    for (let i = COUNT - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [slots[i], slots[j]] = [slots[j], slots[i]]; }
    const balls = slots.map(k => {
      const s = track.startS - 0.6 - Math.floor(k / 4) * 1.15, x = (k % 4 - 1.5) * 1.18 + (rand() - 0.5) * 0.1;
      return { p: place(track, s, x, R), v: [0, 0, 0], s, best: s, bestT: 0, done: 0, slot: k };
    });
    const pins = track.pins.map(p => ({ ...p, c: place(track, p.s, p.x), U: frameAt(track, p.s).U }));
    const spins = track.spinners.map(p => { const f = frameAt(track, p.s); return { ...p, c: f.P, U: f.U, R: f.R, T: f.T }; });
    balls.forEach((b, i) => Object.assign(b, { i, dashes: DASH, dashT: 0 }));
    // 有人操控的比賽，對手也會自己閃和衝刺，每顆技術不同。亂數另外用一組，才不會動到純物理的場次
    if (drive) { const r = rng(seed ^ 0x5bd1e995), hard = drive.level || RIVAL, len = track.finishS - track.startS; for (const b of balls) if (b.i !== drive.me) b.ai = { x: 0, dash: false, skill: hard * (0.4 + 0.8 * r()), wait: Math.floor(r() * 14), off: 0, plan: [0, 1, 2].filter(() => r() < (drive.push ?? PUSH)).map(k => track.startS + len * (0.06 + 0.3 * k + 0.26 * r())) }; }
    const helm = b => !drive ? null : b.i === drive.me ? drive.input : b.ai;
    const think = b => {
      const u = b.ai; if (!u || b.done || t < 0.3) return;
      if (u.plan.length && b.s > u.plan[0]) { u.plan.shift(); u.dash = true; }
      if (u.wait-- > 0) return; u.wait = Math.round(20 - 14 * u.skill);
      if (b.bowl) { const dx = b.p[0] - b.bowl.c[0], dz = b.p[2] - b.bowl.c[2]; u.x = (dz * b.v[0] - dx * b.v[2] > 0 ? -1 : 1) * u.skill * 0.6; return; }
      const g = frameAt(track, b.s), x = (b.p[0] - g.P[0]) * g.R[0] + (b.p[1] - g.P[1]) * g.R[1] + (b.p[2] - g.P[2]) * g.R[2];
      u.off = (rand2() - 0.5) * 2.4 * (1 - u.skill); u.x = Math.max(-1, Math.min(1, (lane(track, b.s, x) + u.off - x) * 1.1 * u.skill));
    };
    const rand2 = rng(seed ^ 0x2545f491);
    const hams = track.hammers.map(p => { const f = frameAt(track, p.s); return { ...p, f, c: f.P.map((v, k) => v + f.U[k] * 5.55) }; });
    const flips = track.flippers.map(p => ({ ...p, f: frameAt(track, p.s), c: place(track, p.s, p.x) }));
    const fx = []; // 機關被撞到的時刻：[秒, 種類, 第幾個]
    const frames = [], hits = [], f = {}, d = [0, 0, 0], n = [0, 0, 0];
    const stuck = [];
    let came = 0, firstAtGate = 0, gateOpen = 0, rescues = 0, t = 0, step = 0, endT = maxT;
    const every = Math.round(1 / DT / FPS);

    // 沿法線推開並反彈；sv 是障礙物表面速度
    const bounce = (b, nn, depth, e, sv = 0) => {
      const vn = dot(b.v, nn) - sv;
      for (let k = 0; k < 3; k++) b.p[k] += nn[k] * depth;
      if (vn < 0) {
        const j = -(1 + (vn < -0.8 ? e : 0)) * vn;
        for (let k = 0; k < 3; k++) b.v[k] += nn[k] * j;
      }
      return -vn;
    };
    const hit = (v, kind) => { if (v > 1.6) hits.push([t, Math.min(1, v / 9), kind]); };

    // 在大漏斗裡：碗面是旋轉面，不走中心線那一套
    function swirl(b) {
      const q = b.bowl, c = q.c, dx = b.p[0] - c[0], dz = b.p[2] - c[2], r = Math.sqrt(dx * dx + dz * dz) || 1e-6, ex = dx / r, ez = dz / r;
      if (r < HOLE) b.fall = true;
      if (b.fall) { // 掉進洞裡，順著管子落到下一段
        if (r > HOLE - R) { const o = r - HOLE + R, vr = b.v[0] * ex + b.v[2] * ez; b.p[0] -= ex * o; b.p[2] -= ez * o; if (vr > 0) { b.v[0] -= ex * vr * 1.3; b.v[2] -= ez * vr * 1.3; } }
        const k = 1 - 5 * DT; b.v[0] *= k; b.v[2] *= k;
        const g = frameAt(track, q.z1 + 1.6);
        if (b.p[1] < g.P[1] + R + 0.9) { b.bowl = null; b.fall = false; b.s = q.z1 + 1.6; b.min = q.z1 + R; for (let k = 0; k < 3; k++) b.v[k] += g.T[k] * 2; }
        return;
      }
      if (r > RAD - R) { const o = Math.min(0.03, r - RAD + R), vr = b.v[0] * ex + b.v[2] * ez; b.p[0] -= ex * o; b.p[2] -= ez * o; if (vr > 0) { b.v[0] -= ex * vr * 1.25; b.v[2] -= ez * vr * 1.25; hit(vr, 0); } }
      const sl = bowlG(r), k = 1 / Math.sqrt(1 + sl * sl), gap = (b.p[1] - c[1] - bowlH(r)) * k - R;
      if (gap < 0.02) {
        n[0] = -sl * ex * k; n[1] = k; n[2] = -sl * ez * k;
        if (gap < 0) hit(bounce(b, n, -gap, 0.35) * 0.7, 0);
        for (let j = 0; j < 3; j++) b.v[j] += (2 / 7) * G * DT * ((j === 1 ? 1 : 0) - n[1] * n[j]);
        const sp = Math.sqrt(dot(b.v, b.v)), drag = 1 - DT * (0.13 + 0.0105 * sp); for (let j = 0; j < 3; j++) b.v[j] *= drag;
        const u = helm(b); if (u && sp > 0.5) { const a = Math.max(-1, Math.min(1, u.x)) * 5 * DT / sp, vx = b.v[0], vz = b.v[2]; b.v[0] -= vz * a; b.v[2] += vx * a; }
      }
      b.s = Math.max(b.s, q.z0 + (ZONE - 0.3) * Math.max(0, Math.min(1, (RAD - R - r) / (RAD - R - HOLE))));
      b.best = Math.max(b.best, b.s); if (t - b.inT < 16) b.bestT = t;
      else if (t - b.bestT > 2) { rescues++; stuck.push([b.s, 0, t]); b.bestT = t; b.v[0] -= ex * 3; b.v[2] -= ez * 3; }
    }

    while (t < endT) {
      if (drive && step % every === 0) balls.forEach(think);
      if (step % every === 0) { frames.push(balls.map(b => [b.p[0], b.p[1], b.p[2], b.s])); if (drive) { Object.assign(live, { frames, hits, fx, balls, gateOpen, t }); yield live; } }
      for (const b of balls) {
        b.v[1] -= G * DT;
        for (let k = 0; k < 3; k++) b.p[k] += b.v[k] * DT;
        if (b.bowl) { swirl(b); continue; }
        for (let it = 0; it < 2; it++) {
          frameAt(track, b.s, f);
          for (let k = 0; k < 3; k++) d[k] = b.p[k] - f.P[k];
          b.s = Math.max(b.min || 0, Math.min(track.length, b.s + Math.max(-1, Math.min(1, dot(d, f.T)))));
          const q = bowlAt(track, b.s + DS); if (q) { b.bowl = q; b.inT = t; b.s = q.z0; break; }
        }
        if (b.bowl) continue;
        frameAt(track, b.s, f);
        for (let k = 0; k < 3; k++) d[k] = b.p[k] - f.P[k];
        const rise = stairAt(track, b.s), tr = rise < 0 ? 0 : TREAD, x = dot(d, f.R), y = dot(d, f.U) - Math.max(0, rise), sl = 2 * BOWL * x, c = 1 / Math.sqrt(1 + sl * sl + tr * tr);
        const gap = (y - floorY(x)) * c - R;
        if (gap < 0.02) {
          for (let k = 0; k < 3; k++) n[k] = (f.U[k] - f.R[k] * sl - f.T[k] * tr) * c;
          const pad = track.tramps.findIndex(q => b.s > q.s0 && b.s < q.s1);
          if (pad >= 0) { const vn = dot(b.v, n), up = Math.max(8, Math.min(9.5, -vn * 0.85)); for (let k = 0; k < 3; k++) { b.p[k] += n[k] * Math.max(0, -gap); b.v[k] += n[k] * (up - vn); } fx.push([t, 'tramp', pad]); hits.push([t, 0.8, 3]); continue; }
          if (gap < 0) hit(bounce(b, n, -gap, 0.3) * 0.7, 0);
          // 滾動的球有轉動慣量，沿斜面的重力只有 5/7 有效
          for (let k = 0; k < 3; k++) b.v[k] += (2 / 7) * G * DT * ((k === 1 ? 1 : 0) - n[1] * n[k]);
          const sp = Math.sqrt(dot(b.v, b.v)), drag = 1 - DT * (0.03 + 0.0105 * sp + (b.done ? 0.25 : 0));
          for (let k = 0; k < 3; k++) b.v[k] *= drag;
        }
        const u = helm(b);
        if (u && !b.done && t > 0.3) {
          const a = Math.max(-1, Math.min(1, u.x)) * (gap < 0.15 ? NUDGE : NUDGE / 3) * DT;
          if (u.dash && b.dashes > 0 && b.dashT <= 0) { b.dashes--; b.dashT = 0.35; fx.push([t, 'dash', b.i]); } u.dash = false;
          for (let k = 0; k < 3; k++) b.v[k] += f.R[k] * a;
          if (b.dashT > 0) { b.dashT -= DT; if (dot(b.v, f.T) < 19) for (let k = 0; k < 3; k++) b.v[k] += f.T[k] * 17 * DT; }
        }
        const over = Math.abs(x) - (f.w - R);
        if (over > 0) {
          const sg = Math.sign(x), l = 1 / Math.sqrt(1 + f.dw * f.dw);
          for (let k = 0; k < 3; k++) n[k] = (-sg * f.R[k] + f.dw * f.T[k]) * l;
          hit(bounce(b, n, over * l, 0.4), 0);
        }
        for (const v of track.dividers) if (b.s > v.s0 && b.s < v.s1 && Math.abs(x) < R + v.r) {
          const sg = x < 0 ? -1 : 1;
          for (let k = 0; k < 3; k++) n[k] = sg * f.R[k];
          hit(bounce(b, n, R + v.r - Math.abs(x), 0.4), 0);
        }
        for (const q of track.boosts) if (b.s > q.s0 && b.s < q.s1 && x > q.x0 && x < q.x1 && gap < 0.1 && dot(b.v, f.T) < 17)
          for (let k = 0; k < 3; k++) b.v[k] += f.T[k] * 16 * DT;
        for (const q of track.belts) if (b.s > q.s0 && b.s < q.s1 && gap < 0.15) { // 輸送帶：帶著球用固定速度往上走
          const a = Math.max(-30, Math.min(30, (q.v - dot(b.v, f.T)) * 10)) * DT; for (let k = 0; k < 3; k++) b.v[k] += f.T[k] * a;
        }
        if (b.min && b.s <= b.min) { const vb = dot(b.v, f.T); if (vb < 0.5) for (let k = 0; k < 3; k++) b.v[k] += f.T[k] * (0.5 - vb); }
        for (let i = 0; i < track.pistons.length; i++) { // 活塞：從牆裡推出來的方塊
          const q = track.pistons[i], ds = b.s - q.s; if (Math.abs(ds) > q.half + R || y > 1.8) continue;
          const e = pushOf(q, t), px = q.side * x - (q.w - e - R), ps = q.half + R - Math.abs(ds); if (e < 0.05 || px <= 0) continue;
          if (px < ps + 0.4) { for (let k = 0; k < 3; k++) n[k] = -q.side * f.R[k]; const v = bounce(b, n, Math.min(px, 0.05), 0.25, (pushOf(q, t + DT) - e) / DT); if (v > 1.6) { hit(v, 0); fx.push([t, 'piston', i]); } }
          else { const g = Math.sign(ds) || -1; for (let k = 0; k < 3; k++) n[k] = g * f.T[k]; hit(bounce(b, n, Math.min(ps, 0.05), 0.25), 0); }
        }
        for (const q of track.winds) if (b.s > q.s0 && b.s < q.s1) { const a = windOf(q, t) * DT; for (let k = 0; k < 3; k++) b.v[k] += f.R[k] * a; }
        for (let i = 0; i < track.portals.length; i++) { const q = track.portals[i]; // 傳送門：保留速度，出口在另一段
          if (Math.abs(b.s - q.s) > 0.25 || Math.abs(x - q.x) > 0.95 || y > 2.2) continue;
          const sp = Math.max(4, dot(b.v, f.T)), g = frameAt(track, q.to), at = place(track, q.to, 0, R + 0.35); b.s = b.best = q.to; b.bestT = t;
          for (let k = 0; k < 3; k++) { b.p[k] = at[k]; b.v[k] = g.T[k] * sp + g.R[k] * (rand() - 0.5) * 3; } fx.push([t, 'portal', i]); hits.push([t, 0.8, 4]); break;
        }
        for (let i = 0; i < flips.length; i++) {
          const q = flips[i]; if (Math.abs(q.s - b.s) > 3.2 || y > 1.7) continue;
          const a = flipOf(q, t), om = (flipOf(q, t + DT) - a) / DT, ca = -q.side * cos(a), sa = sin(a);
          for (let k = 0; k < 3; k++) d[k] = b.p[k] - q.c[k];
          const lr = dot(d, q.f.R), lt = dot(d, q.f.T), u = Math.max(0, Math.min(q.L, lr * ca + lt * sa)), ex = lr - u * ca, ey = lt - u * sa, L = Math.sqrt(ex * ex + ey * ey) || 1e-6;
          if (L >= R + q.r) continue;
          const nx = ex / L, ny = ey / L, da = cos(a), dr = q.side * sin(a); // 端點對角度的導數
          for (let k = 0; k < 3; k++) n[k] = q.f.R[k] * nx + q.f.T[k] * ny;
          const v = bounce(b, n, Math.min(0.06, R + q.r - L), 0.15, om * u * (dr * nx + da * ny)); if (v > 2.5) { hit(v, 1); fx.push([t, 'flipper', i]); }
          const back = dot(b.v, f.T); if (back < -5) for (let k = 0; k < 3; k++) b.v[k] -= f.T[k] * (back + 5);
        }
        for (let i = 0; i < hams.length; i++) {
          const q = hams[i]; if (Math.abs(q.s - b.s) > 2) continue;
          const w = q.om * t + q.ph, a = q.A * sin(w), sa = sin(a), ca = cos(a);
          for (let k = 0; k < 3; k++) d[k] = b.p[k] - q.c[k] - q.L * (sa * q.f.R[k] - ca * q.f.U[k]);
          if (dot(d, d) > (R + q.r) * (R + q.r)) continue;
          const dr = dot(d, q.f.R), dt = dot(d, q.f.T), L = Math.sqrt(dr * dr + dt * dt) || 1e-6, up = dot(d, q.f.U), need = Math.sqrt(Math.max(0, (R + q.r) * (R + q.r) - up * up));
          for (let k = 0; k < 3; k++) n[k] = (q.f.R[k] * dr + q.f.T[k] * dt) / L;
          const v = bounce(b, n, Math.max(0, need - L), 0.35, q.A * q.om * cos(w) * q.L * ca * dr / L); hit(v, 1); if (v > 1.6) fx.push([t, 'hammer', i]);
        }
        if (b.s < 0.6 || b.s > track.length - 0.6) {
          const sg = b.s < 1 ? 1 : -1;
          for (let k = 0; k < 3; k++) n[k] = sg * f.T[k];
          bounce(b, n, 0.02, 0.3);
        }
        for (let i = 0; i < pins.length; i++) { const q = pins[i];
          if (Math.abs(q.s - b.s) > 1.5) continue;
          for (let k = 0; k < 3; k++) d[k] = b.p[k] - q.c[k];
          const h = dot(d, q.U);
          if (h > 1.7) continue;
          for (let k = 0; k < 3; k++) d[k] -= q.U[k] * h;
          const L = Math.sqrt(dot(d, d)) || 1e-6;
          if (L < R + q.r && q.kick) {
            for (let k = 0; k < 3; k++) n[k] = d[k] / L; bounce(b, n, R + q.r - L, 0.3); const vn = dot(b.v, n);
            if (vn < q.kick) for (let k = 0; k < 3; k++) b.v[k] += n[k] * (q.kick - vn);
            const back = dot(b.v, f.T); if (back < -0.6) for (let k = 0; k < 3; k++) b.v[k] -= f.T[k] * (back + 0.6); // 往回彈太遠會卡住，收斂一點
            fx.push([t, 'bumper', i]); hits.push([t, 0.8, 3]);
          } else if (L < R + q.r) { for (let k = 0; k < 3; k++) n[k] = d[k] / L; hit(bounce(b, n, R + q.r - L, 0.35), 1); }
        }
        for (const q of spins) {
          if (Math.abs(q.s - b.s) > 3.5) continue;
          const a = q.om * t, ca = cos(a), sa = sin(a);
          for (let k = 0; k < 3; k++) d[k] = b.p[k] - q.c[k];
          const lr = dot(d, q.R), lt = dot(d, q.T);
          if (dot(d, q.U) > 1.7) continue;
          const u = Math.max(-q.L, Math.min(q.L, lr * ca + lt * sa));
          const ex = lr - u * ca, ey = lt - u * sa, L = Math.sqrt(ex * ex + ey * ey) || 1e-6;
          if (L < R + q.r) {
            const nx = ex / L, ny = ey / L;
            for (let k = 0; k < 3; k++) n[k] = q.R[k] * nx + q.T[k] * ny;
            hit(bounce(b, n, R + q.r - L, 0.1, q.om * u * (-sa * nx + ca * ny)), 1);
          }
        }
        if (!gateOpen && b.s > track.gateS - R) {
          for (let k = 0; k < 3; k++) n[k] = -f.T[k];
          hit(bounce(b, n, b.s - track.gateS + R, 0.2), 0);
          firstAtGate = firstAtGate || t;
        }
        if (!gateOpen && b.s > track.gateS - 9) b.bestT = t;
        if (!b.done && b.s >= track.finishS) { b.done = t; b.rank = came++; }
        if (b.done && b.s > cellAt(track, b.rank)) { for (let k = 0; k < 3; k++) n[k] = -f.T[k]; hit(bounce(b, n, Math.min(0.05, b.s - cellAt(track, b.rank)), 0.08), 1); }
        // 五秒沒前進就輕推一把
        if (b.s > b.best + 0.6) { b.best = b.s; b.bestT = t; }
        else if (!b.done && t - b.bestT > 5) {
          rescues++; stuck.push([b.s, x, t]); b.bestT = t;
          for (let k = 0; k < 3; k++) b.v[k] += f.T[k] * 3 + f.U[k] * 5 + f.R[k] * (rand() - 0.5) * 6;
        }
      }
      for (let i = 0; i < COUNT; i++) for (let j = i + 1; j < COUNT; j++) {
        const a = balls[i], b = balls[j];
        for (let k = 0; k < 3; k++) d[k] = b.p[k] - a.p[k];
        const L = Math.sqrt(dot(d, d));
        if (L >= 2 * R || L < 1e-9) continue;
        for (let k = 0; k < 3; k++) { n[k] = d[k] / L; a.p[k] -= n[k] * (R - L / 2); b.p[k] += n[k] * (R - L / 2); }
        const vn = dot(b.v, n) - dot(a.v, n);
        if (vn < 0) {
          const q = -(vn < -0.5 ? 1.65 : 1) * vn / 2;
          for (let k = 0; k < 3; k++) { a.v[k] -= n[k] * q; b.v[k] += n[k] * q; }
          hit(-vn, 2);
        }
      }
      // 閘門：到齊 6 顆，或第一顆等了 4.5 秒就打開
      if (firstAtGate && !gateOpen && (t - firstAtGate > 4.5 || balls.filter(b => b.s > track.gateS - 6).length >= 6)) gateOpen = t;
      step++; t = step * DT;
      if (endT === maxT && balls.every(b => b.done)) endT = t + 10;
      if (endT !== maxT && endT > t + 0.8 && balls.every(b => b.done && b.s > cellAt(track, b.rank) - 0.2 && dot(b.v, b.v) < 0.1)) endT = t + 0.8; // 全部停進格子就收工
    }
    const time = b => b.done || Infinity;
    const order = balls.map((_, i) => i).sort((a, b) => time(balls[a]) - time(balls[b]) || balls[b].s - balls[a].s);
    return { seed, frames, hits, fx, order, times: balls.map(b => b.done), slots, rescues, stuck, gateOpen, duration: (frames.length - 1) / FPS };
  }

  const api = { DS, R, FPS, COUNT, PIECES, KIT, MAX, byId, expand, clash, fits, toLink, fromLink, buildTrack, frameAt, place, floorY, bowlAt, bowlH, stairAt, RAD, HOLE, STEP, TREAD, CELL, cellAt, pushOf, flipOf, windOf, race, play, DASH, rng, sin, cos };
  if (typeof module !== 'undefined') module.exports = api; else root.Marble = api;
})(typeof window !== 'undefined' ? window : globalThis);

;
// daily.js
// 每日同一場：全世界同一天看同一條賽道、同一場比賽。以 UTC 換日（台灣早上 8 點），不需要伺服器
(function (root) {
  const DAY = 86400000;
  // 每天輪流用的賽道，空字串是官方賽道。改這張表或 sim.js 都會讓當天的結果改變，盡量在換日前後上線
  const TRACKS = ['', 'souj', 'rvzjmo', 'qbotnw', 'dcwrkoz', 'kuhoj', 'qpowb', 'rjtoz'];
  const dayOf = ms => Math.floor(ms / DAY), left = ms => DAY - ms % DAY;
  const raceOf = day => ({ day, code: TRACKS[day % TRACKS.length], seed: (Math.imul(day, 2654435761) ^ 0x3c6ef372) >>> 0 });
  const blank = () => ({ day: -1, pick: 0, hit: false, seen: true, run: 0, hot: 0, n: 0, win: 0 });
  // 存檔可能是舊的或壞的，讀不懂就從頭開始
  function read(s) {
    const me = blank(); if (!s || typeof s !== 'object') return me;
    for (const k of ['day', 'pick', 'run', 'hot', 'n', 'win']) if (Number.isInteger(s[k]) && s[k] >= 0) me[k] = s[k];
    me.hit = s.hit === true; me.seen = s.seen !== false; if (me.pick > 7) me.pick = 0; return me;
  }
  // 按下開始就算猜定了，中途離開也不能改猜。run 是連續來幾天，hot 是連續猜中幾場（漏掉一天不會斷）
  function guess(me, day, pick, hit) {
    if (me.day === day) return me;
    return { day, pick, hit, seen: false, run: me.day === day - 1 ? me.run + 1 : 1, hot: hit ? me.hot + 1 : 0, n: me.n + 1, win: me.win + hit };
  }
  const api = { TRACKS, dayOf, left, raceOf, read, guess };
  if (typeof module !== 'undefined') module.exports = api; else root.Daily = api;
})(typeof window !== 'undefined' ? window : globalThis);

;
// tracks.js
// 隨機賽道的名單，由 node studio/tracks.js 產生，每條都試跑過。不要手改
(function (root) { const list = 'LcmvuRzo Ldcmhwpg Lhartlv LjvusoRt Llomucp Lpmwezc Lqghmz Lsweadqp Lwaczjg LwpRa Lzhrtu RLchavts RLvjrdtw Raeocfnr Raerpuz Rfloqhvz Rmnhwoz Rqptwvmg RsnLlwu Rvwrpae Rwofpg abhwge aboenhk agpencRz ahulRb aopte aszqujhg atLzRgk auLpR aufcmdqg bazhnkoe bcarno bcpstgrm boclez bodmLcna buoqzgwl bvoeutjn cRoLp cRwgan cahmwzgl cfuvwr cjuwrR cltomL cnLkepf cngbqzph coeLhg cpwrune crtvRng cvgkswLt cwoaqL cwsalpe cwseojRL dflLoup dvrkgwlh eapmu ehnvtw ejuwca enpwR eohwtgvc erfmpu etafp eudocr eujlroth evcup ezlajpg fRuwvg fcvotRa fmuLgaot ftRhow gamhluv gotcsrj govaclb hLocjwnl hRqpagsz hlvueos hpakmrjc hpgvfuqm htdqow hwofed jLaunge jRhmdo jgrsbmho jhspvegc jlpgcamh jmuzkrgd jovmrtdR jphrlnts juoRcptg jwzgtLor kRazspf katLo kbrafom klfnov kmzqesu kotmLRzg kurlofm lauwoc lftojwhu ljhmgo ljoubhc lnocfwt lodbtam lpwbtage ltenokRa ltqhoksd ltucjvfb luLknpe luageof lwazjrtg lzwcnobv matzfwoR mczotpdq meocdzwu mfLgpue mjlpwzk mqehnazg mqzRvwh mradzvob muvetang mvutoqj nLgvqfza nLhtpwf ncbqwove ndhoaRk nhosvltg njdoLvu nlqovjhR nortac noves npheosf nskpol ntemLsco nuocrew oRbetcrh oaful ocwztrf ogmetu ojgLkfzh okajcReu oljLwz omwzsev owjdnaem pazRv peguzsn pgnhkmcR phRwok pknugqR poljda porzqfu ptrgqswR puolmz pvcuztq pzhwLrtc qLpozu qhtzupa qjuvLhk qmtnLjzk qtcaghf qufgsma qzprlvg rcLwRagb rchvpbn rgmqzkns rhcjnow rhumvlg rmtwzck rpughn rqRmshga ruLvsa rvluod rvsukwR rzwmeoj scuwehot seLhumk sqwcupa srjozcd srvotda svhwqmeu tRmnoqdh tboswqf tdbcroq teolmkgw thjlLo tkvarmhn toblcps tomLra tqjLmfp tsLomb tvrdoek tvzjReo uLhfmep ualovrjz ubgkrztR uczkrpqw uelang ueqalm uevfRa ugpmarb uhrpnfkd ukLezavc ulrpqfsw uoblRv upvtRho upvtcldq utlzdgnc uveRthzg uvmpekc uwLhv waRupq wepujgz wfuLstgz wgchRe whnfkgl wrclgqtL wvpLhd wvpuqLt wzaRdnhu zLRvmtua zLhol zRumpw zaLepwsm zbdovqun zcLwob zcnhefaw zlfaok zoflnrhe ztnoLm ztvoRbwr zwmcLvf'.split(' '); if (typeof module !== 'undefined') module.exports = list; else root.TRACKS = list; })(typeof window !== 'undefined' ? window : globalThis);

;
// odds.js
// 每條賽道試跑 200 場，八個起跑位置各贏幾次。由 node studio/odds.js 產生，不要手改
(function (root) { const table = {}; for (const x of ':22,28,35,27,11,25,25,27 LcmvuRzo:21,27,20,23,28,29,27,25 Ldcmhwpg:36,38,12,15,38,21,19,21 Lhartlv:49,50,11,5,36,30,14,5 LjvusoRt:28,32,11,6,47,28,33,15 Llomucp:14,19,35,30,14,30,20,38 Lpmwezc:48,35,17,11,39,29,15,6 Lqghmz:4,45,16,22,34,28,26,25 Lsweadqp:31,38,18,20,26,31,24,12 Lwaczjg:27,32,24,6,46,25,32,8 LwpRa:47,40,8,9,45,27,20,4 Lzhrtu:24,39,20,11,34,23,29,20 RLchavts:7,19,49,35,8,11,16,55 RLvjrdtw:14,24,42,20,14,25,28,33 Raeocfnr:23,19,33,46,11,27,24,17 Raerpuz:17,20,39,51,15,18,22,18 Rfloqhvz:40,39,10,8,39,27,18,19 Rmnhwoz:30,23,23,22,20,23,23,36 Rqptwvmg:17,23,33,30,16,23,25,33 RsnLlwu:9,17,37,31,15,19,23,49 Rvwrpae:14,23,27,24,17,37,28,30 Rwofpg:18,22,26,41,20,26,20,27 abhwge:22,25,34,38,11,25,25,20 aboenhk:16,18,34,56,9,21,26,20 agpencRz:26,25,29,38,1,19,33,29 ahulRb:11,7,68,68,2,3,13,28 aopte:20,16,32,45,6,23,22,36 aszqujhg:27,14,39,39,9,16,33,23 atLzRgk:33,29,30,28,4,20,35,21 auLpR:13,7,63,66,1,6,20,24 aufcmdqg:20,18,48,39,7,10,29,29 bazhnkoe:67,68,8,10,7,23,11,6 bcarno:50,39,16,18,19,18,20,20 bcpstgrm:27,37,29,25,21,17,23,21 boclez:45,25,14,20,18,25,25,28 bodmLcna:22,29,19,32,21,19,27,31 buoqzgwl:29,21,30,25,23,21,25,26 bvoeutjn:33,19,7,19,31,28,40,23 cRoLp:27,18,16,10,48,31,28,22 cRwgan:24,16,37,28,28,17,27,23 cahmwzgl:26,30,33,29,20,14,25,23 cfuvwr:32,50,28,29,23,8,15,15 cjuwrR:37,56,42,28,19,6,4,8 cltomL:4,18,24,30,27,34,26,37 cnLkepf:45,45,29,46,18,5,4,8 cngbqzph:27,22,24,35,30,19,16,27 coeLhg:22,18,27,20,25,29,26,33 cpwrune:30,43,37,36,11,19,17,7 crtvRng:37,30,33,27,17,20,18,18 cvgkswLt:30,33,34,24,27,16,16,20 cwoaqL:32,25,30,33,15,20,24,21 cwsalpe:20,24,30,59,19,10,14,24 cwseojRL:34,37,24,39,16,14,14,22 dflLoup:22,14,14,19,33,27,37,34 dvrkgwlh:24,29,28,37,23,20,19,20 eapmu:21,23,37,24,16,29,23,27 ehnvtw:17,14,26,42,11,19,30,41 ejuwca:5,27,36,52,9,18,14,39 enpwR:17,39,21,25,8,41,26,23 eohwtgvc:30,28,21,20,32,27,21,21 erfmpu:18,22,28,24,34,29,30,15 etafp:28,23,21,17,36,32,21,22 eudocr:11,21,31,31,15,21,31,39 eujlroth:20,21,39,32,9,20,21,38 evcup:11,25,23,31,13,39,18,40 ezlajpg:25,28,17,19,27,20,38,26 fRuwvg:27,34,37,24,16,21,27,14 fcvotRa:24,9,21,22,25,39,25,35 fmuLgaot:28,36,22,20,25,23,27,19 ftRhow:21,23,21,21,35,32,23,24 gamhluv:3,20,59,63,3,12,18,22 gotcsrj:30,20,17,20,23,28,29,33 govaclb:22,23,19,29,29,20,34,24 hLocjwnl:18,7,53,86,6,0,0,30 hRqpagsz:27,28,47,44,8,14,2,30 hlvueos:20,6,82,42,6,4,4,36 hpakmrjc:25,8,78,46,12,5,1,25 hpgvfuqm:33,15,39,35,15,16,9,38 htdqow:23,11,48,64,5,5,5,39 hwofed:33,9,49,58,15,5,1,30 jLaunge:36,40,33,21,15,22,12,21 jRhmdo:29,31,32,20,16,30,20,22 jgrsbmho:20,19,22,21,27,27,40,24 jhspvegc:29,37,36,27,15,22,19,15 jlpgcamh:34,34,23,30,23,19,16,21 jmuzkrgd:34,26,21,26,21,30,24,18 jovmrtdR:26,30,25,23,25,25,18,28 jphrlnts:31,35,46,33,15,8,18,14 juoRcptg:33,28,25,29,17,18,22,28 jwzgtLor:24,18,20,33,31,25,28,21 kRazspf:11,36,54,23,25,6,22,23 katLo:8,25,70,48,8,3,20,18 kbrafom:4,7,84,72,1,4,3,25 klfnov:8,35,10,34,27,2,28,56 kmzqesu:0,21,101,23,8,0,6,41 kotmLRzg:27,17,22,26,25,24,34,25 kurlofm:6,32,49,17,18,3,28,47 lauwoc:36,41,10,18,25,24,24,22 lftojwhu:10,22,25,40,12,15,30,46 ljhmgo:26,19,33,32,23,30,21,16 ljoubhc:19,31,35,20,15,21,27,32 lnocfwt:7,20,25,32,24,26,20,46 lodbtam:11,30,27,35,26,18,24,29 lpwbtage:33,31,34,19,37,18,18,10 ltenokRa:15,14,36,27,24,37,26,21 ltqhoksd:26,23,28,29,15,32,26,21 ltucjvfb:32,35,19,17,23,12,21,41 luLknpe:34,29,16,10,43,23,28,17 luageof:14,30,26,19,23,29,31,28 lwazjrtg:32,43,30,15,32,19,19,10 lzwcnobv:34,36,22,13,32,30,28,5 matzfwoR:28,49,39,17,38,10,12,7 mczotpdq:33,13,12,25,51,22,23,21 meocdzwu:22,9,26,26,41,25,11,40 mfLgpue:9,35,33,21,35,28,27,12 mjlpwzk:42,28,37,13,28,13,25,14 mqehnazg:17,22,31,32,24,26,30,18 mqzRvwh:51,38,31,9,41,14,15,1 mradzvob:17,20,27,29,9,28,40,30 muvetang:25,31,30,26,18,24,22,24 mvutoqj:25,21,17,29,23,32,29,24 nLgvqfza:33,20,22,29,21,29,26,20 nLhtpwf:36,24,22,36,16,30,23,13 ncbqwove:19,34,35,35,18,15,23,21 ndhoaRk:24,26,36,27,22,22,18,25 nhosvltg:31,21,19,28,25,23,28,25 njdoLvu:16,7,8,15,51,30,32,41 nlqovjhR:29,24,20,32,23,21,26,25 nortac:28,11,15,30,37,23,23,33 noves:31,8,11,20,35,35,29,31 npheosf:32,50,42,22,11,21,11,11 nskpol:32,25,27,20,11,30,35,20 ntemLsco:30,22,33,22,20,17,27,29 nuocrew:21,35,30,22,22,25,22,23 oRbetcrh:20,16,14,14,34,12,62,28 oaful:24,22,18,10,41,12,46,27 ocwztrf:21,20,10,9,35,21,54,30 ogmetu:25,23,22,23,28,21,30,28 ojgLkfzh:22,24,19,17,33,15,33,37 okajcReu:23,19,15,18,36,20,42,27 oljLwz:12,20,10,11,34,13,62,38 omwzsev:18,11,17,11,50,22,44,27 owjdnaem:21,20,13,12,32,15,62,25 pazRv:42,36,35,36,3,18,23,7 peguzsn:27,31,25,32,17,18,25,25 pgnhkmcR:26,27,36,29,17,28,19,18 phRwok:24,38,35,31,15,26,19,12 pknugqR:30,30,42,25,13,23,24,13 poljda:30,28,33,25,12,32,27,13 porzqfu:37,45,27,24,15,26,19,7 ptrgqswR:28,35,20,29,14,34,21,19 puolmz:29,41,29,36,16,14,17,18 pvcuztq:34,36,26,44,14,18,18,10 pzhwLrtc:34,39,38,31,11,25,15,7 qLpozu:25,37,15,15,39,26,24,19 qhtzupa:30,36,16,16,37,34,22,9 qjuvLhk:36,27,21,9,44,25,21,17 qmtnLjzk:107,1,4,6,74,0,5,3 qtcaghf:49,28,20,9,40,22,22,10 qufgsma:24,32,29,17,23,23,27,25 qzprlvg:31,25,23,22,31,25,27,16 rcLwRagb:22,26,27,30,20,14,29,32 rchvpbn:41,29,36,9,31,17,19,18 rgmqzkns:18,21,52,52,10,7,18,22 rhcjnow:21,11,29,37,24,23,27,28 rhumvlg:28,12,33,30,32,29,19,17 rmtwzck:4,17,40,34,3,7,26,69 rpughn:14,33,30,33,9,27,29,25 rqRmshga:20,24,25,34,20,19,30,28 ruLvsa:8,14,33,42,13,31,8,51 rvluod:11,13,26,61,9,16,25,39 rvsukwR:11,4,19,63,5,16,35,47 rzwmeoj:21,21,33,23,8,24,28,42 scuwehot:25,45,57,29,6,14,10,14 seLhumk:30,32,31,31,25,15,14,22 sqwcupa:46,37,42,32,15,16,10,2 srjozcd:28,16,14,13,30,30,34,35 srvotda:29,27,18,35,24,26,20,21 svhwqmeu:20,29,27,33,17,20,28,26 tRmnoqdh:27,20,10,30,27,26,31,29 tboswqf:22,9,8,20,40,31,33,37 tdbcroq:15,12,14,10,33,45,28,43 teolmkgw:17,27,25,19,31,24,29,28 thjlLo:23,25,33,26,28,21,23,21 tkvarmhn:24,17,36,44,9,16,32,22 toblcps:28,9,11,15,38,23,31,45 tomLra:31,13,6,18,28,47,27,30 tqjLmfp:37,32,38,38,13,23,15,4 tsLomb:14,13,11,21,44,27,32,38 tvrdoek:15,33,27,22,30,18,24,31 tvzjReo:21,43,34,26,25,17,15,19 uLhfmep:3,78,35,26,6,16,10,26 ualovrjz:10,73,37,40,6,5,8,21 ubgkrztR:17,28,26,32,14,26,26,31 uczkrpqw:3,33,40,50,7,17,19,31 uelang:11,53,27,31,9,14,28,27 ueqalm:3,58,38,58,2,10,10,21 uevfRa:3,80,33,37,4,7,9,27 ugpmarb:18,32,28,27,22,20,28,25 uhrpnfkd:5,46,38,37,12,21,15,26 ukLezavc:6,34,55,45,6,8,16,30 ulrpqfsw:5,55,39,40,7,19,15,20 uoblRv:18,29,28,37,13,22,25,28 upvtRho:9,40,44,36,10,22,10,29 upvtcldq:8,49,45,40,7,10,13,28 utlzdgnc:14,31,25,33,21,25,19,32 uveRthzg:10,49,24,40,22,16,13,26 uvmpekc:5,53,38,42,10,19,10,23 uwLhv:6,67,33,41,5,12,11,25 waRupq:51,18,50,19,30,3,4,25 wepujgz:37,19,45,23,24,9,14,29 wfuLstgz:39,28,23,38,33,8,5,26 wgchRe:46,28,33,21,29,0,15,28 whnfkgl:30,25,34,27,30,9,19,26 wrclgqtL:40,27,24,28,36,1,11,33 wvpLhd:45,24,46,19,27,3,9,27 wvpuqLt:33,23,52,27,28,3,9,25 wzaRdnhu:49,28,32,22,33,2,3,31 zLRvmtua:32,45,39,30,15,12,12,15 zLhol:27,14,13,37,24,31,32,22 zRumpw:25,46,50,34,10,11,13,11 zaLepwsm:28,26,50,40,9,16,19,12 zbdovqun:16,5,4,13,51,38,34,39 zcLwob:26,31,46,25,15,22,26,9 zcnhefaw:30,27,42,33,13,14,21,20 zlfaok:23,25,26,30,19,28,22,27 zoflnrhe:28,15,21,28,26,25,29,28 ztnoLm:31,14,7,16,35,28,39,30 ztvoRbwr:21,14,9,21,34,35,30,36 zwmcLvf:39,36,46,39,9,11,14,6'.split(' ')) { const [c, v] = x.split(':'); table[c] = v.split(',').map(Number); }
  // 賠率：樣本不多，所以先往平均值拉一點；平均拿回九成二，金幣才不會越猜越多
  const BACK = 0.92, PRIOR = 48, odds = code => { const a = table[code]; if (!a) return null; const n = a.reduce((s, v) => s + v, 0); return a.map(v => { const x = Math.min(25, BACK * (n + PRIOR) / (v + PRIOR / 8)); return x < 10 ? Math.round(x * 10) / 10 : Math.round(x); }); };
  if (typeof module !== 'undefined') module.exports = { table, odds }; else root.Odds = { table, odds }; })(typeof window !== 'undefined' ? window : globalThis);

;
// balls.js
// 8 顆球的塗鴉：噴漆底、半調網點、滴流，正面一個圖案、背面一個塗鴉字
// 固定的八位選手；BALLS 是這場實際上場的八顆，其中一顆會換成玩家自己的球
const ROSTER = [
  { name: '烈焰', color: '#f0281c', pop: '#ffc21a', dark: '#7d0716', word: 'BOOM', icon: 'flame' },
  { name: '狂電', color: '#ff7a0f', pop: '#fff04a', dark: '#a12a00', word: 'ZAP!', icon: 'bolt' },
  { name: '瘋仔', color: '#ffe01a', pop: '#ff3fa4', dark: '#e08a00', word: 'LOL', icon: 'smile' },
  { name: '黏怪', color: '#2fc53a', pop: '#d6ff3a', dark: '#0a5a2a', word: 'SLIME', icon: 'slime' },
  { name: '巨浪', color: '#19cfe6', pop: '#ffffff', dark: '#0a6f9c', word: 'POP', icon: 'wave' },
  { name: '星爆', color: '#2a4bf0', pop: '#6ff0ff', dark: '#0d1470', word: 'STAR', icon: 'star' },
  { name: '霸王', color: '#a532e6', pop: '#ffd83a', dark: '#4a0d80', word: 'KING', icon: 'crown' },
  { name: '骷髏', color: '#f4f1ea', pop: '#ff2b6a', dark: '#b8b2a6', word: 'YO!', icon: 'skull' },
];
const BALLS = ROSTER.slice();

// own：玩家自己的球，{ canvas 已畫好底色圖案, pop, word, icon }，只疊上貼紙和塗鴉字
function paintBall(i, own) {
  const b = own || ROSTER[i], c = own ? own.canvas : document.createElement('canvas'), W = 1024, H = 512, INK = '#0b0b10'; if (!own) { c.width = W; c.height = H; }
  const g = c.getContext('2d'), rand = Marble.rng(90 + i * 7), R = (a, z) => a + rand() * (z - a);
  g.lineJoin = g.lineCap = 'round';
  const circle = (x, y, r, f) => { g.fillStyle = f; for (const o of [-W, 0, W]) { g.beginPath(); g.arc(x + o, y, r, 0, 7); g.fill(); } };

  if (!own) {
  // 底：主色加粗獷的噴漆刷痕
  g.fillStyle = b.color; g.fillRect(0, 0, W, H);
  for (const [y, col, w] of [[70, b.dark, 90], [455, b.dark, 110], [130, b.pop, 26]]) {
    g.strokeStyle = col; g.lineWidth = w; g.beginPath();
    for (let x = -20; x <= W + 20; x += 16) g.lineTo(x, y + Math.sin(x / W * Math.PI * 4 + i) * 26); g.stroke();
  }
  // 半調網點
  for (let x = 0; x < W; x += 32) for (let k = 0; k < 4; k++) circle(x + (k % 2) * 16, 400 - k * 22, 9 - k * 2, b.dark);
  // 潑墨與滴流
  for (let k = 0; k < 9; k++) {
    const x = R(0, W), y = R(110, 400), col = [b.pop, INK, '#fff'][k % 3]; circle(x, y, R(8, 20), col);
    for (let n = 0; n < 9; n++) { const a = R(0, 6.28), d = R(22, 62); circle(x + Math.cos(a) * d, y + Math.sin(a) * d, R(2, 6), col); }
  }
  }
  for (let x = 30; x < W; x += R(60, 120)) { const l = R(20, 110); g.strokeStyle = b.pop; g.lineWidth = R(9, 16); g.beginPath(); g.moveTo(x, 135); g.lineTo(x, 135 + l); g.stroke(); }

  // 貼紙式畫法：粗黑描邊、白外框、填色
  const poly = (...p) => { const q = new Path2D(); p.forEach(([x, y], n) => (n ? q.lineTo(x, y) : q.moveTo(x, y))); q.closePath(); return q; };
  const curve = d => new Path2D(d);
  const sticker = (q, fill) => { g.strokeStyle = '#fff'; g.lineWidth = 46; g.stroke(q); g.strokeStyle = INK; g.lineWidth = 28; g.stroke(q); g.fillStyle = fill; g.fill(q); };
  const ink = (q, w = 14, col = INK) => { g.strokeStyle = col; g.lineWidth = w; g.stroke(q); };
  const blob = (q, col = INK) => { g.fillStyle = col; g.fill(q); };
  const oval = (x, y, rx, ry = rx) => { const q = new Path2D(); q.ellipse(x, y, rx, ry, 0, 0, 7); return q; };
  const cross = (x, y, r) => ink(curve(`M${x - r} ${y - r}L${x + r} ${y + r}M${x + r} ${y - r}L${x - r} ${y + r}`), 20);
  const icons = {
    flame() { sticker(curve('M0-150C20-90 95-60 100 25C104 95 55 135 0 135C-60 135-105 92-98 20C-94-20-66-40-60-80C-40-62-30-50-28-30C-6-60-8-110 0-150Z'), b.pop); blob(curve('M5-30C15 5 55 20 52 65C50 100 28 115 0 115C-32 115-52 95-48 60C-45 35-25 30-20 5C-5 15 5-5 5-30Z'), '#fff'); blob(oval(-20, 62, 9, 15)); blob(oval(20, 62, 9, 15)); },
    bolt() { sticker(poly([35, -150], [-85, 25], [-15, 25], [-45, 150], [90, -40], [15, -40]), b.pop); ink(poly([18, -95], [-40, 0]), 12, '#fff'); },
    smile() { sticker(oval(0, 0, 125), '#fff36a'); cross(-45, -30, 22); cross(45, -30, 22); ink(curve('M-68 32Q0 108 68 32'), 18); blob(curve('M10 66Q14 128 38 128Q62 124 52 52Z'), b.pop); ink(curve('M10 66Q14 128 38 128Q62 124 52 52'), 10); },
    slime() { sticker(curve('M-125 20C-125-80-70-130 0-130C70-130 125-80 125 20L125 75Q108 105 92 75L88 60Q70 40 62 70L58 125Q38 155 20 125L16 75Q0 55-14 78L-20 100Q-40 125-56 98L-62 62Q-78 45-88 70Q-108 110-125 75Z'), b.pop); blob(oval(-42, -30, 32, 38), '#fff'); blob(oval(42, -30, 32, 38), '#fff'); ink(oval(-42, -30, 32, 38), 9); ink(oval(42, -30, 32, 38), 9); blob(oval(-34, -22, 13)); blob(oval(34, -38, 13)); ink(curve('M-28 32Q0 50 28 32'), 12); },
    wave() { sticker(curve('M-140 90C-130-40-60-130 40-120C120-110 140-40 95-5C95-45 60-62 32-40C-10-5 30 60 140 60L140 100L-140 100Z'), '#2a7bff'); ink(curve('M-100 78C-85-15-40-80 30-82'), 16, '#fff'); ink(curve('M-55 85C-50 40-35 5-8-20'), 14, '#fff'); for (const [x, y, r] of [[95, -100, 18], [128, -60, 11], [62, -5, 12]]) { blob(oval(x, y, r), '#fff'); ink(oval(x, y, r), 8); } },
    star() { const p = []; for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5 - Math.PI / 2, r = k % 2 ? 62 : 148; p.push([Math.cos(a) * r, Math.sin(a) * r]); } sticker(poly(...p), b.pop); blob(curve('M-62-28L-6-28L6-28L62-28L56 6Q34 22 10 2L-10 2Q-34 22-56 6Z')); ink(curve('M-44-14L-30-2'), 7, '#fff'); ink(curve('M22-14L36-2'), 7, '#fff'); ink(curve('M-24 38Q4 58 30 34'), 11); },
    crown() { sticker(poly([-125, 85], [-140, -75], [-65, 0], [0, -130], [65, 0], [140, -75], [125, 85]), b.pop); ink(curve('M-108 50L108 50'), 14); for (const [x, y, f] of [[0, -8, '#ff2b6a'], [-72, 28, '#19cfe6'], [72, 28, '#19cfe6']]) { blob(oval(x, y, 15), f); ink(oval(x, y, 15), 7); } },
    skull() { sticker(curve('M-115-20C-115-100-60-140 0-140C60-140 115-100 115-20C115 25 92 45 70 55L70 115L-70 115L-70 55C-92 45-115 25-115-20Z'), '#ffffff'); blob(oval(-46, -18, 33, 38)); blob(oval(46, -18, 33, 38)); blob(oval(-40, -12, 11), b.pop); blob(oval(40, -12, 11), b.pop); blob(poly([0, 18], [-15, 46], [15, 46])); ink(curve('M-32 78L-32 112M0 78L0 112M32 78L32 112'), 11); },
  };
  g.save(); g.translate(256, 256); g.rotate(-0.08); icons[b.icon](); g.restore();
  g.save(); g.translate(768, 262); g.rotate(-0.12); g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `${b.word.length > 4 ? 170 : 210}px Bangers,Impact,sans-serif`; const fit = Math.min(1, 370 / g.measureText(b.word).width); g.scale(fit, fit);
  g.strokeStyle = '#fff'; g.lineWidth = 50; g.strokeText(b.word, 0, 0); g.strokeStyle = INK; g.lineWidth = 32; g.strokeText(b.word, 0, 0); g.fillStyle = INK; g.fillText(b.word, 9, 11);
  g.fillStyle = i === 7 || i === 4 ? (i === 4 ? '#ffe83a' : b.pop) : b.pop; g.fillText(b.word, 0, 0); g.restore();
  return c;
}
// 選球按鈕用的小圖：裁出正面圖案
function ballBadge(c) { const o = document.createElement('canvas'); o.width = o.height = 120; o.getContext('2d').drawImage(c, 61, 61, 390, 390, 0, 0, 120, 120); return o.toDataURL('image/png'); }

;
// mine.js
// 我的彈珠：顏色、圖案、材質、金幣和解鎖
// 金幣只能玩出來，不能買、不能下注，也不能換錢
const SKINS = {
  color: [['red', '紅', '#e8262a'], ['orange', '橘', '#ff7a0f'], ['yellow', '黃', '#ffd21a'], ['green', '綠', '#23b545'], ['sky', '天藍', '#19b8f0'], ['blue', '藍', '#2446e8'], ['purple', '紫', '#9a32e6'], ['white', '白', '#f2f0ea'],
    ['black', '黑', '#17181d', 80], ['pink', '粉紅', '#ff6fa8', 80], ['mint', '薄荷', '#5fe3b4', 80], ['gold', '金', '#d99a1c', 120], ['wine', '酒紅', '#86122e', 120], ['navy', '深藍', '#101f63', 120], ['lime', '螢光綠', '#a6f01e', 120], ['lilac', '淡紫', '#b9a2ff', 120],
    // 最後一格是段位：升到那個段位才有，買不到
    ['silver', '銀', '#aeb9c8', 0, 1], ['rose', '玫瑰金', '#e0917f', 0, 2], ['ice', '冰晶', '#9ff0ff', 0, 3], ['magenta', '霓虹桃', '#ff2bd6', 0, 4]],
  style: [['plain', '單色'], ['stripe', '條紋', 150], ['dot', '圓點', 150], ['half', '雙色', 200], ['check', '棋盤', 250], ['swirl', '漩渦', 300], ['star', '星星', 300], ['splash', '潑漆', 400]],
  // 塗鴉：正面圖案加背面的字，疊在上面的圖案之上
  tag: [['none', '不加'], ['flame', '火焰', 200, 'HOT!'], ['smile', '鬼臉', 200, 'HAHA'], ['wave', '浪花', 250, 'SURF'], ['bolt', '閃電', 300, 'FAST'], ['slime', '史萊姆', 300, 'EWW'], ['star', '墨鏡星', 350, 'WOW'], ['skull', '骷髏', 400, 'RIP'], ['crown', '皇冠', 500, 'BOSS']],
  // 玻璃芯大小、種類（0 玻璃 1 列印 2 果凍 3 金屬 4 夜光）、粗糙、金屬、反射強度
  finish: [['glass', '玻璃', 0, [0.7, 0, 0.06, 0, 0.8]], ['matte', '3D 列印', 300, [1, 1, 0.55, 0, 0.7]], ['jelly', '果凍', 450, [1, 2, 0.04, 0, 1.1]], ['metal', '金屬', 600, [1, 3, 0.26, 1, 1.5]], ['neon', '夜光', 800, [1, 4, 0.3, 0, 0.5]]],
};
// 每樣東西統一成 { id, name, price, v }
for (const k in SKINS) SKINS[k] = SKINS[k].map(a => (k === 'color' ? { id: a[0], name: a[1], v: a[2], price: a[3] || 0, div: a[4] || 0 } : { id: a[0], name: a[1], price: a[2] || 0, v: a[3] }));
// 聯賽段位：聯賽冠軍 3 顆星、亞軍 2 顆、季軍 1 顆，集滿 need 顆就升段，不會降。level、push 是對手的技術和衝刺機率，用 studio/division.js 試過
const DIVS = [
  { name: '銅', en: 'Bronze', color: '#e0925a', need: 3, level: 0.01, push: 0.35, pay: [100, 60, 30] },
  { name: '銀', en: 'Silver', color: '#cfd9e6', need: 4, level: 0.1, push: 0.65, pay: [125, 75, 40] },
  { name: '金', en: 'Gold', color: '#ffc23a', need: 5, level: 0.25, push: 0.8, pay: [150, 90, 45] },
  { name: '鑽石', en: 'Diamond', color: '#9ff0ff', need: 6, level: 0.45, push: 0.9, pay: [175, 105, 55] },
  { name: '傳奇', en: 'Legend', color: '#ff7be5', need: 0, level: 0.7, push: 1, pay: [200, 120, 60] },
];
const skinOf = (kind, id) => SKINS[kind].find(x => x.id === id) || SKINS[kind][0];

const ordinal = n => n + (['th', 'st', 'nd', 'rd'][n] || 'th');
const cleanName = s => [...String(s || '').replace(/[<>&"'`\\]/g, '').trim()].slice(0, 10).join('');
const hexRGB = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));

// 自己畫的球面圖：左右相接，不留接縫
function paintMine(look) {
  const c = document.createElement('canvas'), W = 1024, H = 512; c.width = W; c.height = H;
  const g = c.getContext('2d'), hex = skinOf('color', look.color).v, [r, gr, b] = hexRGB(hex), lum = (r * 0.3 + gr * 0.59 + b * 0.11) / 255;
  const pop = lum > 0.72 ? '#15161c' : '#ffffff', rand = Marble.rng(77);
  g.fillStyle = hex; g.fillRect(0, 0, W, H); g.fillStyle = g.strokeStyle = pop; g.lineJoin = 'round';
  const wrap = draw => { for (const o of [-W, 0, W]) { g.save(); g.translate(o, 0); draw(); g.restore(); } };
  const disc = (x, y, q) => wrap(() => { g.beginPath(); g.ellipse(x, y, q / Math.max(0.35, Math.sin(y / H * Math.PI)), q, 0, 0, 7); g.fill(); });
  ({
    plain() {},
    stripe() { for (let i = 0; i < 6; i++) g.fillRect(i * W / 6, 0, W / 12, H); },
    dot() { for (let j = 0; j < 5; j++) for (let i = 0; i < 8; i++) disc((i + (j % 2) / 2) * W / 8, 76 + j * 90, 26); },
    half() { g.fillRect(0, H / 2, W, H / 2); },
    check() { for (let i = 0; i < 12; i++) for (let j = 0; j < 6; j++) if ((i + j) % 2) g.fillRect(i * W / 12, j * H / 6, W / 12 + 1, H / 6 + 1); },
    swirl() { g.lineWidth = 46; for (let i = -4; i < 8; i++) { g.beginPath(); for (let y = -20; y <= H + 20; y += 12) g.lineTo(i * W / 4 + y * 1.3 + Math.sin(y / 70) * 26, y); g.stroke(); } },
    star() { for (let j = 0; j < 3; j++) for (let i = 0; i < 6; i++) { const x = (i + (j % 2) / 2) * W / 6, y = 130 + j * 126; wrap(() => { g.beginPath(); for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5 - Math.PI / 2, q = k % 2 ? 22 : 52; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.fill(); }); } },
    splash() { for (let k = 0; k < 16; k++) { const x = rand() * W, y = 70 + rand() * 372; disc(x, y, 18 + rand() * 30); for (let n = 0; n < 9; n++) { const a = rand() * 6.28, d = 40 + rand() * 52; disc(x + Math.cos(a) * d, y + Math.sin(a) * d, 3 + rand() * 9); } } },
  })[look.style]();
  const tag = skinOf('tag', look.tag);
  if (tag.v) { // 塗鴉用原本的配色，和球色太接近就換一個
    const far = h => hexRGB(h).reduce((s, v, i) => s + Math.abs(v - [r, gr, b][i]), 0), pop = [ROSTER.find(x => x.icon === tag.id).pop, '#ffd83a', '#19e6ff'].find(h => far(h) > 170);
    paintBall(tag.price, { canvas: c, pop, word: tag.v, icon: tag.id });
  }
  return c;
}

function makeMine() {
  const KEY = 'marble-me', PAY = [50, 30, 20, 10, 10, 10, 10, 10], free = Object.entries(SKINS).flatMap(([k, l]) => l.filter(x => !x.price && !x.div).map(x => k + ':' + x.id));
  const me = { look: { color: 'red', style: 'plain', tag: 'none', finish: 'glass' }, name: '', own: [], coins: 0, streak: 0, day: '', div: 0, stars: 0 };
  try {
    const s = JSON.parse(localStorage.getItem(KEY)) || {};
    me.own = (Array.isArray(s.own) ? s.own : []).filter(x => typeof x === 'string'); me.coins = Math.max(0, Math.floor(+s.coins) || 0); me.streak = Math.max(0, Math.floor(+s.streak) || 0); me.day = String(s.day || ''); me.name = cleanName(s.name);
    me.div = Math.min(DIVS.length - 1, Math.max(0, Math.floor(+s.div) || 0)); me.stars = Math.min(Math.max(0, DIVS[me.div].need - 1), Math.max(0, Math.floor(+s.stars) || 0));
    for (const k in SKINS) { const x = skinOf(k, s.look && s.look[k]); if (x.div ? me.div >= x.div : !x.price || me.own.includes(k + ':' + x.id)) me.look[k] = x.id; }
  } catch {}
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(me)); } catch {} };
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
  function pay(sum, parts) {
    if (me.day !== today()) { me.day = today(); sum += 50; parts.push(say('今天第一場 50', 'first race today 50')); }
    me.coins += sum; save(); return { sum, text: parts.join(say('，', ', ')) };
  }
  return {
    me, save, owned: (k, id) => (skinOf(k, id).div ? me.div >= skinOf(k, id).div : free.includes(k + ':' + id) || me.own.includes(k + ':' + id)),
    title: () => me.name || say('我的球', 'My ball'),
    // 我的球頂替顏色最接近的那顆，賽道上才不會撞色
    seat(roster) { const a = hexRGB(skinOf('color', me.look.color).v), far = b => hexRGB(b.color).reduce((s, v, i) => s + (v - a[i]) ** 2, 0); return roster.map((_, i) => i).sort((x, y) => far(roster[x]) - far(roster[y]))[0]; },
    buy(k, id) { const x = skinOf(k, id); if (this.owned(k, id) || x.div || me.coins < x.price) return false; me.coins -= x.price; me.own.push(k + ':' + id); save(); return true; },
    // 名次、比賽長度、連續猜中、每天第一場；太短的自製賽道按比例給
    earn(place, sec) {
      const full = Math.min(1, sec / 45), parts = []; let sum = Math.max(1, Math.round(PAY[place - 1] * full)); parts.push(say(`第 ${place} 名 ${sum}`, `${ordinal(place)} place ${sum}`));
      me.streak = place === 1 ? me.streak + 1 : 0;
      if (me.streak > 1) { const x = Math.round(Math.min(50, (me.streak - 1) * 10) * full); if (x) { sum += x; parts.push(say(`連勝 ${me.streak} 場 ${x}`, `${me.streak} in a row ${x}`)); } }
      return pay(sum, parts);
    },
    // 猜球：開跑時先扣押的金幣，猜中照賠率拿回來。金幣只能在遊戲裡賺，不能買也不能換錢
    stake(n) { if (n > me.coins) return false; me.coins -= n; save(); return true; },
    win(n) { me.coins += n; save(); },
    // 聯賽結束：給星星，集滿升段。回傳這次的變化
    league(at) { const got = Math.max(0, 3 - at), d = DIVS[me.div]; let up = false; if (d.need) { me.stars += got; if (me.stars >= d.need) { me.div++; me.stars = 0; up = true; } } save(); return { got, up }; },
  };
}

;
// lang.js
// 中英雙語。say(中文, 英文) 取目前語言；名稱類資料換語言時直接改寫 name
let LANG = 'en';
try { LANG = localStorage.getItem('marble-lang') || (/^zh/i.test(navigator.language) ? 'zh' : 'en'); } catch { LANG = /^zh/i.test(navigator.language) ? 'zh' : 'en'; }
if (LANG !== 'zh') LANG = 'en';
const say = (zh, en) => (LANG === 'zh' ? zh : en);
const PART = {}, applyLang = (() => {
  const parts = { start: ['起跑坡', 'Start ramp'], straight: ['直線', 'Straight'], pins: ['釘板區', 'Peg forest'], curve: ['彎道', 'Curve'], helix: ['大螺旋', 'Spiral'], boost: ['加速帶', 'Boost'], jump: ['跳台', 'Jump'], steep: ['陡坡', 'Steep drop'], funnel: ['窄道', 'Squeeze'], spinner: ['轉盤', 'Spinners'], gate: ['集合閘門', 'Gate'], fork: ['岔路', 'Split'], finish: ['最後衝刺', 'Final sprint'], runout: ['終點', 'Finish'], bowl: ['大漏斗', 'The Bowl'], tramp: ['彈跳床', 'Trampolines'], bumper: ['碰碰柱', 'Bumpers'], hammer: ['擺錘', 'Wrecking balls'], piston: ['活塞', 'Pistons'], flipper: ['撥片', 'Flippers'], wind: ['風洞', 'Wind tunnel'], portal: ['傳送門', 'Portals'], stairs: ['階梯', 'Stairs'], lift: ['升降帶', 'Conveyor'] };
  const kit = { s: 'Straight', d: 'Steep', l: 'Left', r: 'Right', L: 'U-turn L', R: 'U-turn R', q: 'Spiral L', e: 'Spiral R', j: 'Jump', b: 'Boost', p: 'Pegs', w: 'Spinner', o: 'Bowl', t: 'Tramp', u: 'Bumpers', h: 'Wrecker', a: 'Pistons', v: 'Flippers', n: 'Wind', m: 'Portal', z: 'Stairs', c: 'Conveyor', f: 'Squeeze', k: 'Split', g: 'Gate' };
  const roster = ['Blaze', 'Volt', 'Loco', 'Slime', 'Riptide', 'Nova', 'King', 'Bones'];
  const skins = { red: 'Red', orange: 'Orange', yellow: 'Yellow', green: 'Green', sky: 'Sky', blue: 'Blue', purple: 'Purple', white: 'White', black: 'Black', pink: 'Pink', mint: 'Mint', gold: 'Gold', wine: 'Wine', navy: 'Navy', lime: 'Lime', lilac: 'Lilac', silver: 'Silver', rose: 'Rose gold', ice: 'Ice', magenta: 'Hot pink', plain: 'Plain', stripe: 'Stripes', dot: 'Dots', half: 'Two-tone', check: 'Checks', swirl: 'Swirl', star: 'Stars', splash: 'Splash', glass: 'Glass', matte: '3D print', jelly: 'Jelly', metal: 'Metal', neon: 'Glow', none: 'None', flame: 'Flame', smile: 'Goofy', wave: 'Wave', bolt: 'Bolt', slime: 'Slime', skull: 'Skull', crown: 'Crown' };
  const all = [...Marble.KIT.map(k => [k, kit[k.id]]), ...ROSTER.map((b, i) => [b, roster[i]]), ...Object.entries(SKINS).flatMap(([k, l]) => l.map(x => [x, k === 'tag' && x.id === 'star' ? 'Cool star' : skins[x.id]]))].map(([o, en]) => [o, o.name, en]);
  return lang => {
    if (lang) { LANG = lang; try { localStorage.setItem('marble-lang', lang); } catch {} }
    document.documentElement.lang = say('zh-Hant', 'en'); document.title = say('彈珠賽跑', 'Marble Race');
    all.forEach(([o, zh, en]) => (o.name = say(zh, en))); for (const k in parts) PART[k] = say(...parts[k]);
    // 固定文字：第一次把中文存起來，之後兩邊切換
    document.querySelectorAll('[data-en]').forEach(e => { e.dataset.zh ??= e.textContent; e.textContent = say(e.dataset.zh, e.dataset.en); });
    document.querySelectorAll('[data-en-label]').forEach(e => { e.dataset.zhLabel ??= e.getAttribute('aria-label'); e.setAttribute('aria-label', say(e.dataset.zhLabel, e.dataset.enLabel)); });
  };
})();

;
// world.js
// 把 sim.js 的賽道資料變成 3D 場景
// buildWorld 建一次性的東西（光、天空、彈珠）；setTrack 換軌道時重建軌道、支柱和城市
function buildWorld(art, renderer, post) {
  const M = Marble, V = a => new THREE.Vector3(...a), SKY = 0x060a14;
  const scene = new THREE.Scene();
  let track, root, into = scene; // into：新物件要加進哪裡
  scene.background = new THREE.Color(SKY);
  scene.fog = new THREE.Fog(SKY, 90, 480);
  const rand = M.rng(11), mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.45, ...o });

  // 光：太陽、天光，加一個簡單的環境反射讓玻璃珠有亮點
  // 冷色月光打底，主角身上是暖燈，背後一盞冷色輪廓光（game.js 讓它永遠在鏡頭對面）
  scene.add(new THREE.HemisphereLight(0x5f8fd0, 0x0c1424, 0.35));
  const sun = new THREE.DirectionalLight(0x86b4ff, 0.75), rim = new THREE.DirectionalLight(0x3fb4ff, 0.8); scene.add(rim, rim.target);
  sun.castShadow = true; sun.shadow.mapSize.setScalar(innerWidth < 700 ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -38, right: 38, top: 38, bottom: -38, near: 1, far: 190 });
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.14;
  scene.add(sun, sun.target);
  // 跟著鏡頭焦點走的暖燈，讓夜裡的彈珠看得清楚
  const lamp = new THREE.PointLight(0xffb266, 95, 40, 1.6); scene.add(lamp);
  {
    const env = new THREE.Scene(), box = (c, x, y, z, w, h, d) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide })); m.position.set(x, y, z); env.add(m); };
    box(0x0d1626, 0, 0, 0, 40, 40, 40); box(0x10141c, 0, -12, 0, 38, 1, 38);
    box(new THREE.Color(16, 11, 6), 6, 14, 6, 8, 1, 8); box(new THREE.Color(1.2, 4, 6), -16, 5, 0, 1, 5, 22); box(new THREE.Color(1, 2.6, 4.4), 0, 3, -17, 26, 2, 1); box(new THREE.Color(5, 2.6, 0.9), 17, 1, 4, 1, 1.2, 14);
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(env, 0.03).texture; pm.dispose();
  }

  const canvas = (w, h, draw) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
  };
  // 3D 列印紋：每條擠出的線料中間亮、接縫暗，亮度略有差異。diagonal 用在地板的斜向填充
  const printed = diagonal => canvas(512, 512, (g, w) => {
    const N = 16, tone = Array.from({ length: N }, () => rand()), im = g.createImageData(w, w);
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
      const q = ((diagonal ? x + y : x) / w * N) % N, u = q % 1, v = 255 * (0.62 + 0.3 * Math.sqrt(Math.max(0, 1 - (2 * u - 1) ** 2)) + 0.08 * tone[Math.floor(q)]), i = (y * w + x) * 4;
      im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255;
    }
    g.putImageData(im, 0, 0);
  });
  const layers = printed(false), infill = printed(true);

  // 沿賽道拉出一條帶狀面；line(f) 回傳該處斷面折線 [[x, y], …]
  function ribbon(line, s0, s1, material, color, step = 0.5) {
    const pos = [], uv = [], col = [], idx = [], f = {}, n = Math.max(1, Math.ceil((s1 - s0) / step));
    let m = 0;
    for (let i = 0; i <= n; i++) {
      const s = s0 + (s1 - s0) * i / n; M.frameAt(track, s, f);
      const pts = line(f, s), cs = color && color(s); m = pts.length;
      let run = 0;
      pts.forEach(([x, y], j) => {
        if (j) run += Math.hypot(x - pts[j - 1][0], y - pts[j - 1][1]);
        for (let k = 0; k < 3; k++) pos.push(f.P[k] + f.R[k] * x + f.U[k] * y);
        uv.push(material.userData.fit ? j / (m - 1) : run / 2, material.userData.fit ? (s - s0) / material.userData.fit : s / 2);
        const c = Array.isArray(cs) ? cs[j] : cs;
        if (c) col.push(c.r, c.g, c.b);
        if (i < n && j < m - 1) { const a = i * m + j; idx.push(a, a + 1, a + m, a + 1, a + m + 1, a + m); }
      });
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    if (color) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
    // 把原點移到自己的中心，算繪時才能由近到遠排序，被擋住的像素就不用算
    const mid = g.boundingSphere.center.clone(), o = new THREE.Mesh(g, material); g.translate(-mid.x, -mid.y, -mid.z); o.position.copy(mid); o.castShadow = o.receiveShadow = true; into.add(o); return o;
  }

  const paints = { start: '#152130', straight: '#152130', curve: '#132432', helix: '#132432', steep: '#112638', boost: '#112638', finish: '#33230f', runout: '#152130' }, WARM = '#2e2114';
  // 冷青是路，暖金是機關和終點
  const lights = { start: '#19e6ff', straight: '#19e6ff', curve: '#19e6ff', helix: '#2b9dff', steep: '#2b9dff', boost: '#2b9dff', runout: '#19e6ff' }, GOLD = '#ffae4a';
  const wallH = 1.05, th = 0.28, fy = M.floorY;
  const floorPts = (f, lift = 0, a = -f.w, b = f.w) => Array.from({ length: 11 }, (_, i) => { const x = a + (b - a) * i / 10; return [x, fy(x) + lift]; });
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x1d2532, map: infill, bumpMap: infill, bumpScale: 1.6, roughness: 0.5, envMapIntensity: 0.45, side: THREE.DoubleSide });
  const underMat = mat(0x0f131c, { side: THREE.DoubleSide, roughness: 0.9 });
  const wallMat = new THREE.MeshStandardMaterial({ vertexColors: true, map: layers, bumpMap: layers, bumpScale: 3, roughness: 0.45, envMapIntensity: 0.6, side: THREE.DoubleSide });
  const glowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.35, 1.35, 1.35), vertexColors: true, side: THREE.DoubleSide, toneMapped: false });
  const spillMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  // 放在賽道上的物件：X 向右、Y 朝上、Z 朝後
  const mount = (s, x = 0) => {
    const g = new THREE.Group(), f = M.frameAt(track, s);
    g.matrixAutoUpdate = false;
    g.matrix.makeBasis(V(f.R), V(f.U), V(f.T).negate()).setPosition(V(M.place(track, s, x))); g.matrixWorldNeedsUpdate = true;
    into.add(g); return g;
  };
  const mesh = (geo, m, parent, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent.add(o); return o; };

  const rings = layers.clone(); rings.rotation = Math.PI / 2; rings.repeat.set(1, 1); rings.needsUpdate = true;
  const pinMat = mat(0xff9a3a, { map: rings, bumpMap: rings, bumpScale: 3, roughness: 0.35, emissive: 0xff6a10, emissiveIntensity: 0.4 }), pinGeo = new THREE.CapsuleGeometry(0.24, 1.1, 6, 16);
  const arrows = canvas(128, 128, (g, w, h) => {
    g.fillStyle = '#061a2c'; g.fillRect(0, 0, w, h); g.fillStyle = '#19e6ff';
    g.beginPath(); [[0, 60], [64, 116], [128, 60], [128, 20], [64, 76], [0, 20]].forEach(p => g.lineTo(...p)); g.fill();
  });
  arrows.flipY = false;
  const boostMat = new THREE.MeshStandardMaterial({ map: arrows, emissive: 0xffffff, emissiveMap: arrows, emissiveIntensity: 2, side: THREE.DoubleSide }); boostMat.userData.fit = 1.6;

  const checks = canvas(256, 64, (g, w, h) => { for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) { g.fillStyle = (i + j) % 2 ? '#05080f' : '#e8fbff'; g.fillRect(i * 16, j * 16, 16, 16); } });
  const checkMat = new THREE.MeshStandardMaterial({ map: checks, emissive: 0xffffff, emissiveMap: checks, emissiveIntensity: 0.25, side: THREE.DoubleSide }); checkMat.userData.fit = 1.6;

  const signFace = (text, color) => {
    const sign = canvas(1024, 256, (c, W, H) => { c.fillStyle = '#080c16'; c.fillRect(0, 0, W, H); c.strokeStyle = color; c.lineWidth = 14; c.strokeRect(16, 16, W - 32, H - 32); c.shadowColor = color; c.shadowBlur = 34; c.fillStyle = '#fff'; c.font = '900 160px "Noto Sans TC","Microsoft JhengHei",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, W / 2, H / 2 + 8); });
    const face = new THREE.MeshStandardMaterial({ color: 0x333333, map: sign, roughness: 0.5, emissive: 0xffffff, emissiveMap: sign, emissiveIntensity: 1.1 }), side = mat(0x0a0e18);
    return [side, side, side, side, face, face];
  };
  let signStart, signEnd; const drawSigns = () => { signStart = signFace(say('起點', 'START'), '#19e6ff'); signEnd = signFace(say('終點', 'FINISH'), '#ffae4a'); }; drawSigns();
  function arch(s, faces) {
    const g = mount(s), w = Math.max(3, M.frameAt(track, s).w + 0.55);
    for (const k of [-w, w]) mesh(new THREE.CylinderGeometry(0.25, 0.25, 6.4, 20), postMat, g, k, 2.6);
    mesh(new THREE.BoxGeometry(w * 2 + 0.8, 1.7, 0.4), faces, g, 0, 5.2);
  }
  // 新機關的材質和圖案
  const bowlMat = new THREE.MeshStandardMaterial({ color: 0x2a4a66, map: layers, bumpMap: layers, bumpScale: 3, roughness: 0.36, envMapIntensity: 0.8, side: THREE.DoubleSide });
  const goldGlow = new THREE.MeshBasicMaterial({ color: new THREE.Color(GOLD).multiplyScalar(1.35), toneMapped: false }), cyanGlow = new THREE.MeshBasicMaterial({ color: new THREE.Color('#19e6ff').multiplyScalar(1.35), toneMapped: false });
  const steelMat = mat(0x8fa3bd, { metalness: 0.95, roughness: 0.24 }), caseMat = mat(0x111a28, { roughness: 0.6 });
  const weave = canvas(128, 128, (g, w) => { g.fillStyle = '#0c121d'; g.fillRect(0, 0, w, w); g.strokeStyle = '#ffae4a'; g.lineWidth = 5; for (let i = -128; i < 256; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 128, 128); g.moveTo(i + 128, 0); g.lineTo(i, 128); g.stroke(); } });
  const slats = canvas(128, 128, (g, w) => { g.fillStyle = '#10141c'; g.fillRect(0, 0, w, w); g.fillStyle = '#2b3547'; g.fillRect(0, 6, w, 34); g.fillRect(0, 70, w, 34); g.strokeStyle = '#ffae4a'; g.lineWidth = 12; g.beginPath(); g.moveTo(34, 44); g.lineTo(64, 72); g.lineTo(94, 44); g.stroke(); }); slats.flipY = false;
  const beltMat = new THREE.MeshStandardMaterial({ map: slats, emissive: 0xffffff, emissiveMap: slats, emissiveIntensity: 0.55, roughness: 0.6, side: THREE.DoubleSide }); beltMat.userData.fit = 2;
  const gateFace = (color, up) => {
    const t = canvas(256, 256, (g) => {
      g.translate(128, 128); const q = g.createRadialGradient(0, 0, 10, 0, 0, 126); q.addColorStop(0, color + '30'); q.addColorStop(0.75, color + '90'); q.addColorStop(1, color + '00'); g.fillStyle = q; g.beginPath(); g.arc(0, 0, 126, 0, 7); g.fill();
      g.strokeStyle = color; g.lineWidth = 5; for (let a = 0; a < 5; a++) { g.beginPath(); for (let k = 0; k <= 30; k++) { const r = 24 + k * 3.1, h = a * 1.2566 + k * 0.07; g.lineTo(Math.cos(h) * r, Math.sin(h) * r); } g.stroke(); }
      g.strokeStyle = '#fff'; g.lineWidth = 15; g.lineCap = g.lineJoin = 'round'; for (const y of [-20, 20]) { g.beginPath(); g.moveTo(-34, y + (up ? 17 : -17)); g.lineTo(0, y + (up ? -17 : 17)); g.lineTo(34, y + (up ? 17 : -17)); g.stroke(); }
    });
    return new THREE.MeshBasicMaterial({ map: t, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  };
  const RED = '#ff4b35', goodFace = gateFace('#19e6ff', true), badFace = gateFace(RED, false), redGlow = new THREE.MeshBasicMaterial({ color: new THREE.Color(RED).multiplyScalar(1.4), toneMapped: false });
  const gustMat = new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });

  // 擺上會動的機關；回傳的函式依比賽時間更新姿勢，kick 讓被撞到的那個亮一下
  function buildGears() {
    const moves = [], glow = {}, flash = (kind, i, on) => ((glow[kind] ||= [])[i] = { t: -9, on });
    const torus = (R, r, m, g, y) => { const o = mesh(new THREE.TorusGeometry(R, r, 10, 72), m, g, 0, y); o.rotation.x = Math.PI / 2; o.castShadow = false; return o; };

    for (const b of track.bowls) {
      const g = new THREE.Group(); g.position.set(...b.c); into.add(g);
      const pts = []; for (let i = 0; i <= 26; i++) { const r = M.HOLE + (M.RAD - M.HOLE) * i / 26; pts.push([r, M.bowlH(r)]); } pts.push([M.RAD + 0.02, 1.05], [M.RAD + 0.3, 1.05], [M.RAD + 0.3, -0.5]);
      const under = [[M.RAD + 0.3, -0.5]]; for (let i = 12; i >= 0; i--) { const r = M.HOLE + (M.RAD - M.HOLE) * i / 12; under.push([r + 0.12, M.bowlH(r) - 0.35]); }
      const all = pts.concat(under), run = [0]; for (let i = 1; i < all.length; i++) run.push(run[i - 1] + Math.hypot(all[i][0] - all[i - 1][0], all[i][1] - all[i - 1][1]));
      const geo = new THREE.LatheGeometry(all.map(p => new THREE.Vector2(...p)), 96), uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, run[i % all.length] / 2, uv.getX(i) * 22);
      mesh(geo, bowlMat, g);
      const tube = new THREE.CylinderGeometry(M.HOLE + 0.1, M.HOLE + 0.1, 1, 40, 1, true); mesh(tube, bowlMat, g, 0, M.bowlH(M.HOLE) - 0.5);
      torus(M.RAD + 0.16, 0.1, goldGlow, g, 1.07); torus(M.HOLE + 0.06, 0.09, goldGlow, g, M.bowlH(M.HOLE) + 0.04); torus(M.HOLE + 0.12, 0.05, goldGlow, g, M.bowlH(M.HOLE) - 1);
      for (const r of [2.6, 4.2, 5.6]) torus(r, 0.022, cyanGlow, g, M.bowlH(r) + 0.02);
      const end = M.frameAt(track, b.z1); mesh(new THREE.BoxGeometry(2 * end.w + 0.5, 1.6, 0.25), endMat, mount(b.z1), 0, 0.5);
    }
    track.tramps.forEach((q, i) => {
      const m = new THREE.MeshStandardMaterial({ map: weave, emissive: 0xffffff, emissiveMap: weave, emissiveIntensity: 0.5, roughness: 0.7, side: THREE.DoubleSide }); m.userData.fit = 1.4;
      const o = ribbon(f => floorPts(f, 0.05, -f.w + 0.3, f.w - 0.3), q.s0, q.s1, m, null, 0.25), at = o.position.clone(), up = V(M.frameAt(track, (q.s0 + q.s1) / 2).U); o.castShadow = false;
      for (const s of [q.s0, q.s1 - 0.16]) ribbon(f => floorPts(f, 0.07, -f.w + 0.2, f.w - 0.2), s, s + 0.16, glowMat, () => new THREE.Color(GOLD)).castShadow = false;
      flash('tramp', i, k => { o.position.copy(at).addScaledVector(up, -0.22 * k * Math.cos((1 - k) * 14)); m.emissiveIntensity = 0.5 + 2.2 * k; });
    });
    track.pins.forEach((p, i) => {
      if (!p.kick) return; const g = mount(p.s, p.x), body = new THREE.Group(); g.add(body);
      const cap = mat(0xffa040, { emissive: 0xff8a20, emissiveIntensity: 0.5, roughness: 0.25 });
      mesh(new THREE.CylinderGeometry(p.r * 0.86, p.r * 0.94, 0.95, 36), caseMat, body, 0, 0.42); mesh(new THREE.CylinderGeometry(p.r, p.r, 0.26, 36), steelMat, body, 0, 0.5);
      const top = mesh(new THREE.SphereGeometry(p.r * 0.98, 32, 12, 0, 6.3, 0, 1.25), cap, body, 0, 0.62); top.scale.y = 0.62; torus(p.r * 0.97, 0.055, goldGlow, body, 0.86);
      flash('bumper', i, k => { body.scale.set(1 + 0.16 * k, 1 + 0.05 * k, 1 + 0.16 * k); cap.emissiveIntensity = 0.5 + 4 * k; });
    });
    track.hammers.forEach((q, i) => {
      const g = mount(q.s), w = M.frameAt(track, q.s).w + 0.6, arm = new THREE.Group(); arm.position.y = 5.55; g.add(arm);
      for (const k of [-w, w]) mesh(new THREE.CylinderGeometry(0.2, 0.26, 6.2, 18), postMat, g, k, 2.7);
      const beam = mesh(new THREE.CylinderGeometry(0.2, 0.2, w * 2 + 0.5, 18), postMat, g, 0, 5.55); beam.rotation.z = Math.PI / 2;
      mesh(new THREE.CylinderGeometry(0.09, 0.09, q.L - 0.5, 14), steelMat, arm, 0, -(q.L - 0.5) / 2); const hub = mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.5, 24), yellowMat, arm); hub.rotation.x = Math.PI / 2;
      const m = mat(0xffa040, { metalness: 0.4, roughness: 0.25, emissive: 0xff8a20, emissiveIntensity: 0.45 }); mesh(new THREE.SphereGeometry(q.r, 36, 24), m, arm, 0, -q.L); const belt = mesh(new THREE.TorusGeometry(q.r + 0.01, 0.07, 10, 48), steelMat, arm, 0, -q.L); belt.rotation.x = Math.PI / 2;
      moves.push(t => (arm.rotation.z = q.A * Math.sin(q.om * t + q.ph))); flash('hammer', i, k => (m.emissiveIntensity = 0.45 + 2.5 * k));
    });
    track.pistons.forEach((q, i) => {
      const g = mount(q.s), len = q.reach + 0.2, out = q.w + 0.3, y = 0.95; mesh(new THREE.BoxGeometry(len + 0.3, 1.7, q.half * 2 + 0.5), caseMat, g, q.side * (out + len / 2 + 0.15), y);
      for (const z of [-1, 1]) mesh(new THREE.BoxGeometry(len + 0.3, 0.07, 0.07), goldGlow, g, q.side * (out + len / 2 + 0.15), y + 0.87, z * (q.half + 0.22)).castShadow = false;
      const ram = new THREE.Group(); g.add(ram); const m = mat(0xffa040, { map: rings, bumpMap: rings, bumpScale: 2, emissive: 0xff7a18, emissiveIntensity: 0.35, roughness: 0.35 });
      mesh(new THREE.BoxGeometry(0.4, 1.15, q.half * 2), m, ram, q.side * 0.2, y - 0.1); for (const z of [-0.6, 0.6]) { const rod = mesh(new THREE.CylinderGeometry(0.16, 0.16, len, 16), steelMat, ram, q.side * (len / 2 + 0.3), y - 0.1, z); rod.rotation.z = Math.PI / 2; }
      moves.push(t => (ram.position.x = q.side * (q.w - M.pushOf(q, t)))); flash('piston', i, k => (m.emissiveIntensity = 0.35 + 2.5 * k));
    });
    track.flippers.forEach((q, i) => {
      const g = mount(q.s, q.x), arm = new THREE.Group(); g.add(arm); const m = mat(0xffa040, { metalness: 0.3, roughness: 0.25, emissive: 0xff8a20, emissiveIntensity: 0.7 });
      const blade = mesh(new THREE.CylinderGeometry(q.r * 0.8, q.r * 1.7, q.L, 20), m, arm, q.L / 2, 0.5); blade.rotation.z = -Math.PI / 2; mesh(new THREE.SphereGeometry(q.r * 0.8, 16, 12), m, arm, q.L, 0.5); mesh(new THREE.CylinderGeometry(0.36, 0.4, 1, 24), steelMat, arm, 0, 0.45);
      moves.push(t => { const a = M.flipOf(q, t); arm.rotation.y = q.side < 0 ? a : Math.PI - a; }); flash('flipper', i, k => (m.emissiveIntensity = 0.7 + 3 * k));
    });
    for (const q of track.winds) {
      const side = -q.dir, fans = [];
      for (const s of [q.s0 + 2.4, q.s0 + 6.6]) {
        const g = mount(s, 0), hub = new THREE.Group(); hub.position.set(side * (q.w + 0.35), 2.1, 0); hub.rotation.y = Math.PI / 2; g.add(hub);
        mesh(new THREE.TorusGeometry(1.35, 0.16, 12, 48), caseMat, hub); const rim = mesh(new THREE.TorusGeometry(1.35, 0.05, 8, 48), cyanGlow, hub, 0, 0, q.dir * 0.17); rim.castShadow = false;
        const spin = new THREE.Group(); hub.add(spin); for (let b = 0; b < 5; b++) { const h = new THREE.Group(); h.rotation.z = b * 1.2566; spin.add(h); mesh(new THREE.BoxGeometry(0.42, 1.08, 0.05), steelMat, h, 0, 0.66).rotation.y = 0.55; } const nose = mesh(new THREE.SphereGeometry(0.26, 18, 12), yellowMat, spin); nose.scale.z = 0.7; fans.push(spin);
      }
      const N = 26, m = gustMat.clone(), g = mount((q.s0 + q.s1) / 2), lines = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.025, 0.025), m, N), seeds = Array.from({ length: N }, () => [rand(), 0.35 + rand() * 1.9, (rand() - 0.5) * 8.6, 0.7 + rand() * 0.6]); lines.frustumCulled = false; g.add(lines);
      moves.push(t => {
        const k = Math.abs(M.windOf(q, t)) / 15; m.opacity = 0.55 * k; fans.forEach((f, i) => (f.rotation.z = q.dir * (t * 9 - 5 * Math.cos(1.5 * t + q.ph) + i)));
        seeds.forEach(([a, y, z, v], i) => { const u = (a + t * 1.7 * v) % 1; dummy.rotation.set(0, 0, 0); dummy.position.set(q.dir * (u * 2 - 1) * q.w, y, z); dummy.scale.set(1.6 * Math.sin(u * Math.PI) * v + 0.01, 1, 1); dummy.updateMatrix(); lines.setMatrixAt(i, dummy.matrix); }); lines.instanceMatrix.needsUpdate = true;
      });
    }
    track.portals.forEach((q, i) => {
      const face = q.good ? goodFace : badFace, line = q.good ? cyanGlow : redGlow, rims = [];
      for (const [s, x] of [[q.s, q.x], [q.to, 0]]) {
        const g = mount(s, x), ring = new THREE.Group(); ring.position.y = 1.1; g.add(ring); mesh(new THREE.TorusGeometry(1.15, 0.15, 14, 56), caseMat, ring); const l = mesh(new THREE.TorusGeometry(1.05, 0.06, 10, 56), line, ring); l.castShadow = false; rims.push(ring);
        const d = mesh(new THREE.CircleGeometry(1.04, 48), face, ring); d.castShadow = d.receiveShadow = false;
      }
      flash('portal', i, k => rims.forEach(o => o.scale.setScalar(1 + 0.2 * k)));
    });
    for (const q of track.stairs) for (let s = q.s0 + M.STEP; s < q.s1 + 0.01; s += M.STEP) ribbon(f => floorPts(f, M.TREAD * M.STEP + 0.02, -f.w + 0.05, f.w - 0.05), s - 0.2, s - 0.06, glowMat, () => new THREE.Color(GOLD)).castShadow = false;
    for (const q of track.belts) ribbon(f => floorPts(f, 0.03, -f.w + 0.25, f.w - 0.25), Math.max(0, q.s0), q.s1, beltMat).castShadow = false;
    moves.push(t => (slats.offset.y = -(t * 6.5 / 2) % 1));

    api.gears = t => { for (const f of moves) f(t); for (const k in glow) glow[k].forEach(g => { if (g.t < -5) return; const u = t - g.t; if (u < 0 || u > 0.5) { g.on(0); g.t = -9; } else g.on((1 - u / 0.5) ** 2); }); };
    api.kick = (kind, i, t) => { const g = glow[kind] && glow[kind][i]; if (g) g.t = t; };
  }
  // 大漏斗中間沒有路面，把它的範圍跳過
  const spans = p => { const b = track.bowls.find(b => b.z0 >= p.s0 && b.z1 <= p.s1); return b ? [[p.s0, b.z0 - M.DS], [b.z1, p.s1]] : [[p.s0, p.s1]]; };
  const rankFace = Array.from({ length: M.COUNT }, (_, k) => {
    const col = ['#ffd83a', '#dfe9f5', '#ff9a4a'][k] || '#19e6ff', t = canvas(128, 128, g => { g.fillStyle = '#080c16'; g.fillRect(0, 0, 128, 128); g.strokeStyle = col; g.lineWidth = 7; g.strokeRect(6, 6, 116, 116); g.fillStyle = col; g.font = '700 96px "Chakra Petch",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(k + 1, 64, 70); });
    return new THREE.MeshStandardMaterial({ color: 0x222222, map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: k ? 1 : 1.6 });
  });
  const bar = (s, m, h) => mesh(new THREE.BoxGeometry(2 * M.frameAt(track, s).w - 0.05, h, 0.25), m, mount(s), 0, 0.6, -0.13);
  const dummy = new THREE.Object3D();
  const many = (geo, m, items, put) => { const o = new THREE.InstancedMesh(geo, m, items.length); items.forEach((t, i) => { dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); put(dummy, t, i); dummy.updateMatrix(); o.setMatrixAt(i, dummy.matrix); }); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; into.add(o); return o; };

  // 地面
  const ground = new THREE.Mesh(new THREE.CircleGeometry(700, 64), mat(0x0a0f1a, { roughness: 1 })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  const grid = new THREE.GridHelper(1200, 80, 0x0e4f78, 0x0a3450); grid.position.y = 0.06; grid.material.transparent = true; grid.material.opacity = 0.55; scene.add(grid);
  // 霓虹城市：窗戶零星亮著
  const windows = canvas(256, 512, (g, w, h) => { g.fillStyle = '#04070d'; g.fillRect(0, 0, w, h); for (let i = 0; i < 7; i++) for (let j = 0; j < 20; j++) { g.fillStyle = rand() < 0.3 ? ['#ffb765', '#ffb765', '#ffd9a0', '#3f8fd0'][Math.floor(rand() * 4)] : '#0a101a'; g.fillRect(12 + i * 34, 10 + j * 25, 22, 12); } });

  // 夜空：漸層天幕、星星、月亮
  const dome = canvas(4, 512, (g, w, h) => { const q = g.createLinearGradient(0, 0, 0, h); [[0, '#010206'], [0.3, '#03060e'], [0.4, '#060d19'], [0.47, '#0a1b2a'], [0.5, '#10202f'], [0.56, '#060a14'], [1, '#060a14']].forEach(c => q.addColorStop(...c)); g.fillStyle = q; g.fillRect(0, 0, w, h); });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(800, 32, 32), new THREE.MeshBasicMaterial({ map: dome, side: THREE.BackSide, fog: false, toneMapped: false, depthWrite: false })); sky.renderOrder = -2; scene.add(sky);
  const dot = canvas(64, 64, (g) => { const q = g.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, '#fff'); q.addColorStop(0.25, '#ffffffaa'); q.addColorStop(1, '#ffffff00'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); });
  const cloudOf = (n, size, attenuate, put) => {
    const p = new Float32Array(n * 3), c = new Float32Array(n * 3), g = new THREE.BufferGeometry(); for (let i = 0; i < n; i++) put(i, p, c);
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    const o = new THREE.Points(g, new THREE.PointsMaterial({ size, map: dot, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, sizeAttenuation: attenuate, toneMapped: false })); o.frustumCulled = false; into.add(o); return o;
  };
  const stars = cloudOf(900, 3.2, false, (i, p, c) => { const a = rand() * 6.283, y = 0.06 + rand() * 0.94, r = Math.sqrt(1 - y * y), b = 0.25 + rand() ** 3 * 0.75; p.set([Math.cos(a) * r * 760, y * 760, Math.sin(a) * r * 760], i * 3); c.set([b, b, b * 1.05], i * 3); });
  const halo = (x, y, z, size, color, o = 1) => { const q = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color, opacity: o, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); q.position.set(x, y, z); q.scale.setScalar(size); scene.add(q); return q; };
  const moon = new THREE.Mesh(new THREE.SphereGeometry(30, 32, 24), new THREE.MeshBasicMaterial({ color: 0xdcecff, fog: false, toneMapped: false })); moon.position.set(120, 330, -620); scene.add(moon);
  halo(120, 330, -615, 240, 0x3f7fb0, 0.4);

  // 玻璃彈珠：塗鴉畫在裡面的小球上。視線先折進玻璃，打到小球就看到塗鴉，沒打到就穿出去看見背後
  function glass(tex, color) {
    const m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.06, envMapIntensity: 0.8 }), tint = new THREE.Color(color); m.userData = { tint, look: { value: new THREE.Vector2(0.7, 0) } };
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, { back: post.back, res: post.res, tint: { value: tint }, look: m.userData.look });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying mat3 vSpin;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpin = mat3(modelViewMatrix);');
      sh.fragmentShader = sh.fragmentShader.replace('#include <map_pars_fragment>', `#include <map_pars_fragment>
          varying mat3 vSpin; uniform sampler2D back; uniform vec2 res; uniform vec3 tint; uniform vec2 look;
          // 球面座標查圖；在接縫處換一組座標，避免出現一條線
          vec3 paintAt(vec3 h){ float u = atan(h.z, -h.x) / 6.28318, w = fract(u + .5) - .5; u = fwidth(u) < fwidth(w) ? u : w; return texture2D(map, vec2(u, 1. - acos(clamp(h.y, -1., 1.)) / 3.14159)).rgb; }`)
        .replace('#include <map_fragment>', `
          const float N = 1.2; float CORE = look.x;
          vec3 gP = normalize(vNormal), gI = normalize(-vViewPosition), gD = refract(gI, gP, 1. / N);
          float gb = dot(gP, gD), disc = gb * gb - 1. + CORE * CORE, core = smoothstep(0., .05, disc);
          vec3 hit = normalize(gP + gD * (-gb - sqrt(max(disc, 0.)))), h = hit * vSpin;
          vec3 paint = paintAt(h);
          vec3 far = gP - 2. * gb * gD, gE = refract(gD, -normalize(far), N); if (dot(gE, gE) < .5) gE = reflect(gD, -normalize(far));
          vec3 behind = clamp(texture2D(back, clamp(gl_FragCoord.xy / res + (gE - gI).xy * .16, .002, .998)).rgb, vec3(0.), vec3(4.));
          float edge = 1. - max(0., dot(gP, -gI));
          diffuseColor.rgb = pow(paint, vec3(1.25)) * core * (.75 + .25 * hit.z);
          vec3 glowing = mix(behind * mix(vec3(1.), tint, .55) * .95 + tint * (.1 + .3 * edge * edge), paint * paint * .3, core);
          if (look.y > 3.5) { // 夜光：中心最亮，往邊緣收成飽和的顏色
            float face = 1. - edge; diffuseColor.rgb = paint * .12; glowing = paint * paint * (.2 + 3. * face * face * face) + tint * .16 * edge;
          } else if (look.y > 2.5) { diffuseColor.rgb = pow(paint, vec3(1.7)); glowing = diffuseColor.rgb * .07; } // 金屬：全靠反射
          else if (look.y > 1.5) { // 果凍：前後兩面的圖案疊在透光的膠裡，裡面有小氣泡
            behind = min(behind, vec3(.8)); // 畫面會取到自己上一格的樣子，增益要小於 1 才不會越疊越亮
            vec3 backside = paintAt(normalize(far) * vSpin); diffuseColor.rgb = paint * .16;
            glowing = behind * mix(vec3(1.), paint, .8) * mix(vec3(1.), backside, .55) * .85 + paint * paint * (.1 + .3 * edge) + tint * .04;
            vec3 o = gP * vSpin, dir = gD * vSpin;
            for (int i = 0; i < 9; i++) { float k = float(i); vec3 c = .68 * vec3(sin(k * 2.4 + 1.), cos(k * 1.7), sin(k * 3.9)) * (.5 + .5 * fract(k * .618)); float q = .05 + .05 * fract(k * .37); vec3 e = o - c; float b = dot(e, dir), s = b * b - dot(e, e) + q * q;
              if (s > 0.) { float rimB = 1. - sqrt(s) / q; glowing += (vec3(.04) + rimB * rimB * .5) * mix(vec3(1.), paint, .4); } }
          } else if (look.y > .5) glowing *= .5;`)
        .replace('#include <normal_fragment_maps>', `
          // 3D 列印的層紋、金屬的髮絲紋：沿著球的緯度推法線，遠看時自動淡掉
          if (look.y > .5 && look.y < 1.5 || look.y > 2.5 && look.y < 3.5) { bool metal = look.y > 2.; float f = metal ? 260. : 95., fade = clamp(1.4 - fwidth(h.y) * f * .6, 0., 1.);
            normal = normalize(normal + vSpin * vec3(0., (metal ? sin(h.y * f) * .035 + sin(h.y * 91.) * .02 : cos(h.y * f) * .3) * fade, 0.)); }`)
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = glowing;');
    };
    return m;
  }
  const ballGeo = new THREE.SphereGeometry(M.R, 40, 28);
  const marbles = art.map((b, n) => {
    const tex = new THREE.CanvasTexture(b); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.wrapS = THREE.RepeatWrapping;
    const o = new THREE.Mesh(ballGeo, glass(tex, BALLS[n].color));
    o.castShadow = true; o.receiveShadow = true; scene.add(o); return o;
  });
  // 換一顆球的外觀：圖、顏色、材質（數值見 mine.js 的 finish）
  function skin(i, art, color, [core, kind, rough, metal, shine] = [0.7, 0, 0.06, 0, 0.8]) {
    const m = marbles[i].material; m.map.image = art; m.map.needsUpdate = true; m.userData.tint.set(color); m.userData.look.value.set(core, kind); m.roughness = rough; m.metalness = metal; m.envMapIntensity = shine;
    paintTrail(i, color); if (kind === 4) { aura.i = i; aura.color.set(color).multiplyScalar(0.7); } else if (aura.i === i) aura.i = -1;
  }
  // 哪一顆是夜光球；鏡頭跟著它時，game.js 會把主燈染成它的顏色
  const aura = { i: -1, color: new THREE.Color() };
  // 光尾：每顆球拖一條逐漸變細的光帶，頂點由 game.js 依紀錄更新
  const TAIL = 18, trails = BALLS.map(b => {
    const g = new THREE.BufferGeometry(), idx = [];
    for (let i = 0; i < TAIL; i++) { if (i < TAIL - 1) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TAIL * 6), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(TAIL * 6), 3)); g.setIndex(idx);
    const o = new THREE.Mesh(g, spillMat); o.frustumCulled = false; scene.add(o); return o;
  });
  function paintTrail(n, color) {
    const c = new THREE.Color(color), a = trails[n].geometry.attributes.color; for (let i = 0; i < TAIL; i++) { const k = 0.6 * (1 - i / (TAIL - 1)) ** 1.6; for (let j = 0; j < 2; j++) a.setXYZ(i * 2 + j, c.r * k, c.g * k, c.b * k); } a.needsUpdate = true;
  }
  BALLS.forEach((b, i) => paintTrail(i, b.color));

  // 冠軍衝線的煙火
  const BURST = 5, SPARK = 70, sparks = [];
  let fin, right;
  const fw = cloudOf(BURST * SPARK, 1.5, true, (i, p, c) => {
    const b = Math.floor(i / SPARK), a = rand() * 6.283, y = rand() * 2 - 1, r = Math.sqrt(1 - y * y), v = 11 + rand() * 4, h = new THREE.Color(['#ffc060', '#59dcff', '#fff0d0', '#ff8f3a', '#4fb4ff'][b]).multiplyScalar(2.2);
    sparks.push({ b, v: [Math.cos(a) * r * v, y * v, Math.sin(a) * r * v], h });
  });
  function fireworks(t) {
    fw.visible = t > 0 && t < 5; if (!fw.visible) return;
    const p = fw.geometry.attributes.position, c = fw.geometry.attributes.color;
    sparks.forEach((q, i) => {
      const u = t - q.b * 0.55, side = [-13, 12, -5, 17, 3][q.b], up = [17, 21, 25, 15, 20][q.b], e = u > 0 ? (1 - Math.exp(-u * 2)) / 2 * 1.6 : 0, k = u > 0 ? Math.max(0, 1 - u / 2.2) : 0;
      p.setXYZ(i, fin[0] + right[0] * side + q.v[0] * e, fin[1] + up + q.v[1] * e - (u > 0 ? 1.6 * u * u : 0), fin[2] + right[2] * side + q.v[2] * e); c.setXYZ(i, q.h.r * k, q.h.g * k, q.h.b * k);
    });
    p.needsUpdate = c.needsUpdate = true;
  }
  // 換軌道時重複使用的材質，只有幾何需要重建
  const endMat = mat(0x152130), postMat = mat(0x6f86a8, { metalness: 0.9, roughness: 0.32 }), baseMat = mat(0x0a2a33, { emissive: 0x19c8ff, emissiveIntensity: 0.45 });
  const yellowMat = mat(0xffb060, { metalness: 0.85, roughness: 0.25, emissive: 0xff8a20, emissiveIntensity: 0.25 }), armMat = mat(0xffa040, { metalness: 0.5, roughness: 0.25, emissive: 0xff8a20, emissiveIntensity: 1.1 });
  const startMat = mat(0x19c8ff, { emissive: 0x19c8ff, emissiveIntensity: 0.25 }), gateMat = mat(0xffa040, { emissive: 0xff8a20, emissiveIntensity: 0.7 });
  const hues = ['#1487b8', '#1a5fb0', '#1487b8', GOLD].map(c => new THREE.Color(c)), tall = r => 12 + r * r * 58;
  const lit = mat(0x0c111b, { emissive: 0xffffff, emissiveMap: windows, emissiveIntensity: 0.9 }), roof = mat(0x0c111b), neon = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const markMat = new THREE.MeshBasicMaterial({ color: 0x19e6ff, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false, toneMapped: false });
  const drop = g => g && (g.traverse(o => { if (o.geometry && o.geometry !== pinGeo) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); if (o.isPoints) o.material.dispose(); }), g.removeFromParent());

  const api = { scene, sun, rim, lamp, sky, stars, trails, TAIL, fireworks, marbles, arrows, floors: [], setTrack, mark, skin, aura, drawSigns };
  let marked;
  // 編輯時標出選到的那一段
  function mark(n) {
    drop(marked); marked = null; const p = track && track.parts[n]; if (!p) return;
    marked = into = new THREE.Group(); scene.add(marked);
    for (const [a, b] of spans(p)) ribbon((f, s) => floorPts(f, 0.06 + Math.max(0, M.stairAt(track, s))), a, b, markMat).castShadow = false;
    into = scene;
  }

  function setTrack(next) {
    mark(-1); drop(root); track = next; root = into = new THREE.Group(); scene.add(root);
    const floors = (api.floors = []);
  track.parts.forEach((p, n) => { for (const [s0, s1] of spans(p)) {
    const c = new THREE.Color(paints[p.kind] || WARM), paint = () => c;
    const top0 = p.kind === 'stairs' ? ribbon((f, s) => floorPts(f, Math.max(0, M.stairAt(track, s))), s0, s1, floorMat, null, 0.1) : ribbon(f => floorPts(f), s0, s1, floorMat), under = ribbon(f => [[-f.w - th, -0.35], [f.w + th, -0.35]], s0, s1, underMat); under.receiveShadow = false;
    for (const o of [top0, under]) { o.userData.part = n; floors.push(o); }
    for (const g of [-1, 1]) {
      const inn = f => [g * f.w, fy(f.w)], top = f => fy(f.w) + wallH;
      ribbon(f => [inn(f), [g * f.w, top(f)]], s0, s1, wallMat, paint);
      ribbon(f => [[g * f.w, top(f)], [g * (f.w + th), top(f)]], s0, s1, wallMat, paint);
      ribbon(f => [[g * (f.w + th), top(f)], [g * (f.w + th), -0.35]], s0, s1, wallMat, paint);
      // 牆頂燈條，加上灑在地板和牆面的光
      const L = new THREE.Color(lights[p.kind] || GOLD), spill = [0.04, 0.22, 0.09, 0].map(k => L.clone().multiplyScalar(k));
      ribbon(f => [[g * (f.w - 0.01), top(f) - 0.09], [g * (f.w + 0.02), top(f) + 0.04], [g * (f.w + th - 0.02), top(f) + 0.04], [g * (f.w + th + 0.01), top(f) - 0.09]], s0, s1, glowMat, () => L).castShadow = false;
      ribbon(f => [[g * (f.w + th + 0.02), -0.12], [g * (f.w + th + 0.02), -0.34]], s0, s1, glowMat, () => L).castShadow = false;
      ribbon(f => [[g * (f.w - 0.02), top(f)], [g * (f.w - 0.02), fy(f.w) + 0.02], [g * Math.max(0, f.w - 0.7), fy(Math.max(0, f.w - 0.7)) + 0.02], [g * Math.max(0, f.w - 1.8), fy(Math.max(0, f.w - 1.8)) + 0.02]], s0, s1, spillMat, () => spill).castShadow = false;
    }
  } });
  for (const s of [0, track.length]) mesh(new THREE.BoxGeometry(2 * M.frameAt(track, s).w + 0.5, 1.9, 0.3), endMat, mount(s), 0, 0.6);
  track.pins.filter(p => !p.hidden && !p.kick).forEach(p => mesh(pinGeo, pinMat, mount(p.s, p.x), 0, 0.6));

  for (const d of track.dividers) {
    const c = new THREE.Color(WARM), y = 1.05;
    for (const l of [[[-d.r, 0], [-d.r, y]], [[-d.r, y], [d.r, y]], [[d.r, y], [d.r, 0]]]) ribbon(() => l, d.s0, d.s1, wallMat, () => c);
    ribbon(() => [[-d.r, y + 0.02], [d.r, y + 0.02]], d.s0, d.s1, glowMat, () => new THREE.Color(GOLD)).castShadow = false;
    for (const s of [d.s0, d.s1]) mesh(new THREE.CylinderGeometry(d.r, d.r, y, 16), yellowMat, mount(s), 0, y / 2);
  }

  buildGears();
  api.spinners = track.spinners.map(q => {
    const g = mount(q.s), arm = new THREE.Group(); g.add(arm);
    const bar = mesh(new THREE.CapsuleGeometry(q.r, q.L * 2, 6, 14), armMat, arm, 0, 0.55); bar.rotation.z = Math.PI / 2;
    mesh(new THREE.CylinderGeometry(0.34, 0.34, 1, 24), yellowMat, arm, 0, 0.5);
    return { arm, om: q.om };
  });

  for (const b of track.boosts) ribbon(f => floorPts(f, 0.03, b.x0, b.x1), b.s0, b.s1, boostMat).castShadow = false;
  ribbon(f => floorPts(f, 0.03), track.finishS, track.finishS + 1.6, checkMat, null, 0.2).castShadow = false;
  // 名次牌和隔板：第 k 名停好後，隔板升起、牌子亮起
  const cells = [];
  for (let k = 0; k < M.COUNT; k++) {
    const g = mount(M.cellAt(track, k), 0), m = rankFace[k], p = mesh(new THREE.BoxGeometry(0.06, 0.78, 0.8), [m, m, caseMat, caseMat, caseMat, caseMat], g, -1.02, 1.62); p.castShadow = false;
    const h = mount(M.cellAt(track, k) - M.CELL / 2, 0), wall = new THREE.Group(); h.add(wall); mesh(new THREE.BoxGeometry(1.22, 0.95, 0.09), steelMat, wall, 0, 0.42); mesh(new THREE.BoxGeometry(1.22, 0.07, 0.11), k ? cyanGlow : goldGlow, wall, 0, 0.92).castShadow = false; cells.push({ wall, m, up: 0 });
  }
  api.park = (k, on, dt) => { const c = cells[k]; c.up += ((on ? 1 : 0) - c.up) * Math.min(1, dt * 9); c.wall.position.y = -1.25 * (1 - c.up); c.wall.visible = c.up > 0.02; c.m.emissiveIntensity = 0.16 + (k ? 0.95 : 1.6) * c.up; };
  arch(track.startS - 4.5, signStart); arch(track.finishS + 0.8, signEnd);
  api.startBar = bar(track.startS + 0.1, startMat, 0.3); api.gateBar = track.gateS ? bar(track.gateS, gateMat, 1.1) : null;

  // 支柱：底下有別段賽道就不立
  const F = track.F, clear = (x, z, y, pad) => { for (let i = 0; i < F.length; i += 3) { const f = F[i], dx = f.P[0] - x, dz = f.P[2] - z, r = f.w + pad; if (f.P[1] <= y && dx * dx + dz * dz <= r * r) return false; } return true; };
  const posts = [];
  for (let i = 12; i < F.length; i += 40) { const [x, y, z] = F[i].P; if (clear(x, z, y - 3, 1.2)) posts.push([x, y - 0.4, z]); }
  for (const b of track.bowls) for (let k = 0; k < 6; k++) { // 大漏斗的腳架
    const a = k * Math.PI / 3 + 0.4, x = b.c[0] + Math.cos(a) * (M.RAD + 0.3), z = b.c[2] + Math.sin(a) * (M.RAD + 0.3); let ok = true;
    F.forEach((f, i) => { if ((i < b.i0 || i >= b.i1) && f.P[1] < b.c[1] + 2 && Math.hypot(f.P[0] - x, f.P[2] - z) < f.w + 1) ok = false; }); if (ok) posts.push([x, b.c[1] + 0.3, z]);
  }
  many(new THREE.CylinderGeometry(0.32, 0.45, 1, 14), postMat, posts, (d, [x, y, z]) => { d.position.set(x, y / 2, z); d.scale.set(1, y, 1); });
  many(new THREE.CylinderGeometry(1.8, 2.2, 0.8, 24), baseMat, posts, (d, [x, , z]) => d.position.set(x, 0.4, z));
  cloudOf(posts.length, 9, true, (i, p, c) => { p.set([posts[i][0], 1.8, posts[i][2]], i * 3); c.set([0.03, 0.25, 0.42], i * 3); });

  // 賽道的中心和大小，給全景鏡頭用
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const f of F) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], f.P[k]); hi[k] = Math.max(hi[k], f.P[k]); }
  api.box = { c: lo.map((v, k) => (v + hi[k]) / 2), r: Math.hypot(hi[0] - lo[0], hi[2] - lo[2]) / 2, h: hi[1] };

  // 城市：每格固定一棟，軌道經過就讓開，所以編輯時其他大樓不會跳動
  into = api.city = new THREE.Group(); root.add(into);
  const CELL = 34, blocks = [], reach = Math.max(215, api.box.r + 110), [cx, , cz] = api.box.c;
  for (let a = Math.floor((cx - reach) / CELL); a <= (cx + reach) / CELL; a++) for (let b = Math.floor((cz - reach) / CELL); b <= (cz + reach) / CELL; b++) {
    const q = M.rng(a * 73856093 ^ b * 19349663), x = (a + 0.2 + q() * 0.6) * CELL, z = (b + 0.2 + q() * 0.6) * CELL, r = q();
    if (q() < 0.72 && clear(x, z, 999, 12)) blocks.push([x, z, r, Math.floor(q() * 4)]);
  }
  many(new THREE.BoxGeometry(10, 1, 10), [lit, lit, roof, roof, lit, lit], blocks, (d, [x, z, r]) => { const h = tall(r); d.position.set(x, h / 2, z); d.scale.y = h; });
  // 樓頂燈圈和側面霓虹招牌
  const ring = many(new THREE.BoxGeometry(10.4, 0.5, 10.4), neon, blocks, (d, [x, z, r]) => d.position.set(x, tall(r) + 0.1, z));
  many(new THREE.BoxGeometry(9.9, 0.7, 9.9), roof, blocks, (d, [x, z, r]) => d.position.set(x, tall(r) + 0.25, z));
  const signs = many(new THREE.BoxGeometry(0.5, 1, 2), neon, blocks, (d, [x, z, r]) => { d.position.set(x + 5.4, tall(r) * 0.62, z + 2.5); d.scale.y = tall(r) * 0.4; });
  blocks.forEach((_, i) => { ring.setColorAt(i, hues[_[3]]); signs.setColorAt(i, hues[(_[3] + 1) % 4]); }); ring.castShadow = signs.castShadow = false;

  fin = M.place(track, track.finishS - 16, 0); right = M.frameAt(track, track.finishS).R.slice();
  into = scene;
  }
  return api;
}

;
// post.js
// 後製：光暈、景深、調色。場景先畫到高亮度範圍的畫布，再一層層疊到螢幕
// api.back 是上一格的半解析度畫面，玻璃彈珠拿它來折射背後的景物
function makePost(renderer) {
  const gl = renderer.getContext(), ok = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
  const back = { value: null }, res = { value: new THREE.Vector2(1, 1) };
  if (!ok) { renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.1; return { back, res, resize() { renderer.getDrawingBufferSize(res.value); }, render: (s, c) => renderer.render(s, c) }; }
  renderer.toneMapping = THREE.NoToneMapping; renderer.info.autoReset = false;

  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), tri = new THREE.BufferGeometry(), quad = new THREE.Mesh(tri), stage = new THREE.Scene(); stage.add(quad); quad.frustumCulled = false;
  tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const pass = (uniforms, body, blend) => new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, blending: blend ? THREE.AdditiveBlending : THREE.NoBlending, transparent: !!blend,
    uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, v]) => [k, v && v.value !== undefined ? v : { value: v }])),
    vertexShader: 'in vec3 position; out vec2 uv; void main(){ uv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `precision highp float; in vec2 uv; out vec4 o;\n${body}`,
  });
  const px = () => new THREE.Vector2(1, 1), LENS = `uniform sampler2D depth; uniform vec3 lens; // 焦距、清楚範圍、強度
    float coc(vec2 p){ float z = .3 * 900. / (900. - texture(depth, p).r * 899.7), d = abs(z - lens.x) - lens.y; return clamp(d / max(z, lens.x * .5) * lens.z, 0., 1.); }`;
  const four = 'uniform sampler2D src; uniform vec2 px; vec3 four(){ return clamp((texture(src, uv + px * vec2(1,1)).rgb + texture(src, uv + px * vec2(-1,1)).rgb + texture(src, uv + px * vec2(1,-1)).rgb + texture(src, uv - px).rgb) * .25, vec3(0.), vec3(24.)); }';
  // 縮小一半，並把每個點的模糊程度存在 alpha，之後景深只要取一次樣
  const shrink = pass({ src: null, px: px(), depth: null, lens: new THREE.Vector3() }, `${four} ${LENS} void main(){ o = vec4(four(), coc(uv)); }`);
  const copy = pass({ src: null, px: px() }, `${four} void main(){ o = vec4(four(), texture(src, uv).a); }`);
  const bright = pass({ src: null, px: px() }, `${four} void main(){ vec3 c = four(); float l = max(c.r, max(c.g, c.b)), k = clamp(l - .85, 0., .7); o = vec4(c * max(k * k / 1.4, l - 1.2) / max(l, 1e-4), 1.); }`);
  const up = pass({ src: null, px: px(), gain: 1 }, `uniform sampler2D src; uniform vec2 px; uniform float gain; void main(){ vec3 c = texture(src, uv).rgb * 4.;
    for (int i = 0; i < 4; i++) { vec2 a = i < 2 ? vec2(i * 2 - 1, 0) : vec2(0, i * 2 - 5); vec2 b = vec2(i % 2 * 2 - 1, i / 2 * 2 - 1); c += texture(src, uv + a * px).rgb * 2. + texture(src, uv + b * px).rgb; } o = vec4(c / 16. * gain, 1.); }`, true);
  const blur = pass({ src: null, small: null, radius: px() }, `uniform sampler2D src, small; uniform vec2 radius;
    void main(){ vec4 c = texture(src, uv); float me = c.a, n = 1.; if (me < .03) { o = vec4(c.rgb, 0.); return; }
      float a = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584)))) * 6.283;
      for (int i = 1; i <= 14; i++) { a += 2.39996; vec4 s = texture(small, uv + vec2(cos(a), sin(a)) * sqrt(float(i) / 14.) * me * radius); float w = smoothstep(0., .25, s.a + .02 - me * .2); c.rgb += min(s.rgb, vec3(5.)) * w; n += w; }
      o = vec4(c.rgb / n, me); }`);
  // 邊緣平滑：沿著亮度變化的方向混色，比硬體多重取樣省很多
  const final = pass({ px: px(), src: null, soft: null, glow: null, grain: 0, power: 0.7 }, `uniform sampler2D src, soft, glow; uniform float grain, power; uniform vec2 px;
    float lum(vec3 c){ c = c / (1. + max(c.r, max(c.g, c.b))); return dot(c, vec3(.3, .59, .11)); }
    vec3 tame(vec2 p){ vec3 c = texture(src, p).rgb; return c / (1. + max(c.r, max(c.g, c.b))); }
    vec3 smoothed(){ vec3 m = texture(src, uv).rgb; float M = lum(m), a = lum(texture(src, uv - px * .5).rgb), b = lum(texture(src, uv + px * vec2(.5, -.5)).rgb), c = lum(texture(src, uv + px * vec2(-.5, .5)).rgb), d = lum(texture(src, uv + px * .5).rgb);
      float lo = min(M, min(min(a, b), min(c, d))), hi = max(M, max(max(a, b), max(c, d))); if (hi - lo < max(.03, hi * .12)) return m;
      vec2 g = vec2(c + d - a - b, a + c - b - d); g = clamp(g / (min(abs(g.x), abs(g.y)) + .01), -6., 6.) * px;
      vec3 n = (tame(uv - g / 6.) + tame(uv + g / 6.)) * .5, f = n * .5 + (tame(uv - g * .5) + tame(uv + g * .5)) * .25; float l = dot(f, vec3(.3, .59, .11)); n = l < lo || l > hi ? n : f;
      return n / max(.02, 1. - max(n.r, max(n.g, n.b))); }
    vec3 aces(vec3 c){ c = mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777) * (c * 1.75); c = (c * (c + .0245786) - .000090537) / (c * (.983729 * c + .432951) + .238081);
      return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602) * c, 0., 1.); }
    void main(){ vec2 t = .75 / vec2(textureSize(soft, 0)); vec4 s = (texture(soft, uv + t) + texture(soft, uv - t) + texture(soft, uv + vec2(t.x, -t.y)) + texture(soft, uv + vec2(-t.x, t.y))) * .25; vec3 c = mix(smoothed(), s.rgb, smoothstep(.04, .3, s.a)) + texture(glow, uv).rgb * power;
      vec2 q = uv - .5; c *= 1. - dot(q, q) * .75;                                   // 四角壓暗
      c = aces(c); float l = dot(c, vec3(.2126, .7152, .0722));
      c = mix(c * vec3(.90, .99, 1.12) + vec3(.0, .0015, .006), c * vec3(1.05, 1., .93), smoothstep(.05, .75, l)); // 暗部偏冷、亮部偏暖
      c = mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1. / 2.4)) - .055, step(.0031308, c));
      c += (fract(sin(dot(gl_FragCoord.xy + grain, vec2(12.9898, 78.233))) * 43758.5453) - .5) * .018; o = vec4(c, 1.); }`);

  const target = (w, h, o = {}) => new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), { type: THREE.HalfFloatType, depthBuffer: false, ...o });
  let main, half, quarter, soft, mips = [], quality = 2;
  const draw = (m, to) => { quad.material = m; renderer.setRenderTarget(to); renderer.render(stage, cam); };
  const api = {
    back, res, on: true, focus: 10, range: 4, blur: 1, glow: 0.7,
    resize(q) {
      quality = q; [main, half, quarter, soft, ...mips].forEach(t => t && (t.depthTexture && t.depthTexture.dispose(), t.dispose()));
      const { x: w, y: h } = renderer.getDrawingBufferSize(res.value), W = w >> 1, H = h >> 1;
      main = target(w, h, { depthBuffer: true, depthTexture: new THREE.DepthTexture(w, h), samples: 0 });
      half = target(W, H); soft = target(W, H); quarter = target(W >> 1, H >> 1); mips = [1, 2, 3, 4, 5, 6].map(k => target(W >> k, H >> k)); back.value = half.texture;
    },
    // 先把所有東西畫一遍（包括鏡頭還沒照到的），材質和模型在大廳就準備好，比賽中第一次出現才不會頓一下
    warm(scene, camera) {
      const seen = []; scene.traverse(o => { if ((o.isMesh || o.isPoints || o.isLine || o.isSprite) && o.frustumCulled) { o.frustumCulled = false; seen.push(o); } });
      const far = [];
      scene.traverse(o => { if (!o.visible) { far.push(o); o.visible = true; } });
      api.render(scene, camera); far.forEach(o => (o.visible = false)); seen.forEach(o => (o.frustumCulled = true));
    },
    render(scene, camera) {
      renderer.info.reset(); renderer.autoClear = true;
      if (!api.on) { renderer.setRenderTarget(null); renderer.render(scene, camera); return; }
      renderer.setRenderTarget(main); renderer.render(scene, camera); renderer.autoClear = false;
      const size = t => [1 / t.width, 1 / t.height];
      const k = shrink.uniforms; k.src.value = main.texture; k.px.value.set(...size(main)).multiplyScalar(0.5); k.depth.value = main.depthTexture; k.lens.value.set(api.focus, api.range, quality ? api.blur : 0); draw(shrink, half);
      copy.uniforms.src.value = half.texture; copy.uniforms.px.value.set(...size(half)); draw(copy, quarter);
      mips.forEach((t, i) => { const from = i ? mips[i - 1] : half, m = i ? copy : bright; m.uniforms.src.value = from.texture; m.uniforms.px.value.set(...size(from)); draw(m, t); });
      for (let i = mips.length - 1; i > 0; i--) { up.uniforms.src.value = mips[i].texture; up.uniforms.px.value.set(...size(mips[i])); up.uniforms.gain.value = 0.85; draw(up, mips[i - 1]); }
      const u = blur.uniforms; u.src.value = half.texture; u.small.value = quarter.texture; u.radius.value.set(half.height / half.width, 1).multiplyScalar(0.012); draw(blur, soft);
      final.uniforms.src.value = main.texture; final.uniforms.px.value.set(...size(main)); final.uniforms.soft.value = soft.texture; final.uniforms.glow.value = mips[0].texture; final.uniforms.power.value = api.glow; final.uniforms.grain.value = performance.now() % 97; draw(final, null);
    },
  };
  return api;
}

;
// editor.js
// 搭軌道：點零件拼賽道。畫面和比賽由 game.js 提供（host）
function makeEditor(host) {
  const M = Marble, $ = id => document.getElementById(id), KEY = 'marble-tracks';
  const HUE = { straight: '#19e6ff', curve: '#19e6ff', helix: '#19e6ff', steep: '#19e6ff' }, GOLD = '#ffae4a'; // 冷青是路，暖金是機關
  const flip = d => `<g transform="matrix(-1 0 0 1 28 0)">${d}</g>`, P = d => `<path d="${d}"/>`;
  const L90 = P('M20 25V15q0-8-8-8H4M8 3 4 7l4 4'), L180 = P('M21 25V11a6.5 6.5 0 0 0-13 0v12M4 19l4 4 4-4'), L360 = P('M23 25V14a9 9 0 1 0-9 9h2M12 19l4 4-4 3');
  const ART = {
    s: P('M14 25V4M10 8l4-4 4 4'), l: L90, r: flip(L90), L: L180, R: flip(L180), q: L360, e: flip(L360),
    d: P('M4 5h5l12 18h4M18 13l3 10'), j: P('M2 10h8M18 22h8M10 10q8-6 12 8M18 15l4 3 3-4'), b: P('M7 13l7-7 7 7M7 22l7-7 7 7'),
    p: [[7, 7], [14, 7], [21, 7], [10, 14], [18, 14], [7, 21], [14, 21], [21, 21]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.4"/>`).join(''),
    w: P('M5 20 23 8') + '<circle cx="14" cy="14" r="10" stroke-dasharray="5 4"/>', f: P('M4 4l7 10v11M24 4l-7 10v11'), k: P('M14 25v-4M14 21Q5 18 6 4M14 21q9-3 8-17M14 15V6'), g: P('M5 24V5M23 24V5M5 13h18M5 17h18'),
    o: '<ellipse cx="14" cy="8" rx="11" ry="4"/>' + P('M3 8q3 9 8 11v6M25 8q-3 9-8 11v6'), t: P('M3 22q4-3 8 0M17 22q4-3 8 0M7 18q7-20 14 0'), u: '<circle cx="9" cy="9" r="4"/><circle cx="19" cy="18" r="4"/>' + P('M21 5l3-2M23 9h3M4 21l3-2'),
    h: P('M4 4h20M14 4 7 17') + '<circle cx="6" cy="20" r="4"/>', a: P('M3 5v18M25 5v18M3 10h9M12 6v8M25 19h-9M16 15v8'), v: P('M4 9l8 6M24 9l-8 6') + '<circle cx="4" cy="9" r="1.6"/><circle cx="24" cy="9" r="1.6"/>', n: P('M3 9h13a3.5 3.5 0 1 0-3.5-3.5M3 14h19a3 3 0 1 1-3 3M3 19h9a3 3 0 1 1-3 3'),
    m: '<ellipse cx="7" cy="14" rx="3.5" ry="9"/><ellipse cx="21" cy="14" rx="3.5" ry="9"/>' + P('M11 14h6M15 11l3 3-3 3'), z: P('M3 6h6v6h6v6h6v6h4'), c: P('M4 23 24 9M4 17 20 6M20 3v4h-4'),
  };
  const svg = id => `<svg viewBox="0 0 28 28" style="color:${HUE[M.byId[id].kind] || GOLD}" aria-hidden="true">${ART[id]}</svg>`;

  let slots = ['', '', ''], slot = 0, code = '', sel = -1, past = [], future = [], run = 0, worker, all = false;
  try { const a = JSON.parse(localStorage.getItem(KEY)); if (Array.isArray(a)) slots = slots.map((_, i) => [...String(a[i] || '')].filter(c => M.byId[c]).slice(0, M.MAX).join('')); } catch {}
  try { worker = new Worker('worker.js'); worker.onmessage = e => { if (e.data.code === code) info(e.data); }; worker.onerror = () => (worker = null); } catch {}
  const save = () => { slots[slot] = code; try { localStorage.setItem(KEY, JSON.stringify(slots)); } catch {} };

  function info(r) {
    const t = M.buildTrack(M.expand(code)), sec = r ? r.sec : t.length / 10.6;
    $('facts').textContent = say(`${code.length}/${M.MAX} 段，冠軍約 ${Math.round(sec)} 秒`, `${code.length}/${M.MAX} pieces, about ${Math.round(sec)} s`) + (r && r.stuck > 1 ? say('，可能會卡球', ', marbles may get stuck') : '');
  }
  let noteT;
  function note(text) { $('note').textContent = text; $('note').hidden = false; clearTimeout(noteT); noteT = setTimeout(() => ($('note').hidden = true), 2600); }

  // 重畫零件列，並分批檢查哪些零件接得上
  function draw() {
    $('chain').innerHTML = `<button data-at="-1" aria-pressed="${sel < 0}">${say('起點', 'Start')}</button>` + [...code].map((c, i) => `<button data-at="${i}" aria-pressed="${i === sel}" aria-label="${i + 1} ${M.byId[c].name}">${svg(c)}</button>`).join('') + `<span>${say('終點', 'Finish')}</span>`;
    const on = $('chain').querySelector('[aria-pressed=true]'), box = $('chain'); box.scrollLeft = on.offsetLeft - box.clientWidth / 2 + on.offsetWidth / 2;
    $('undo').disabled = !past.length; $('redo').disabled = !future.length; $('del').disabled = sel < 0; $('clear').disabled = !code;
    host.mark(sel + 1);
    const me = ++run, kit = [...CATS[cat]].map(c => M.byId[c]);
    (function next() { if (me !== run) return; const t0 = performance.now(); while (kit.length && performance.now() - t0 < 8) { const k = kit.shift(), b = $('kit').querySelector(`[data-id="${k.id}"]`), ok = M.fits(code, sel + 1, k.id); b.setAttribute('aria-disabled', !ok); } if (kit.length) setTimeout(next, 0); })();
  }
  let askT;
  function apply() { save(); host.setTrack(M.buildTrack(M.expand(code))); draw(); info(); clearTimeout(askT); askT = setTimeout(() => worker && worker.postMessage(code), 300); }
  function change(next, at) { past.push([code, sel]); if (past.length > 100) past.shift(); future = []; code = next; sel = at; apply(); }
  function add(id) {
    const at = sel + 1;
    if (!M.fits(code, at, id)) return note(code.length >= M.MAX ? say(`最多 ${M.MAX} 段，先刪掉一段再加`, `Up to ${M.MAX} pieces. Remove one first`) : M.byId[id].max && [...code].filter(c => c === id).length >= M.byId[id].max ? say(`每條賽道最多放 ${M.byId[id].max} 個${M.byId[id].name}`, `Only ${M.byId[id].max} of ${M.byId[id].name} per track`) : say('這裡放不下，會撞到其他軌道', 'No room here. It would hit another part of the track'));
    change(code.slice(0, at) + id + code.slice(at), at);
  }
  function remove() {
    if (sel < 0) return;
    const next = code.slice(0, sel) + code.slice(sel + 1);
    if (M.clash(M.buildTrack(M.expand(next)))) return note(say('刪掉這段後，後面的軌道會撞在一起', 'Removing this would make the track cross itself'));
    change(next, sel ? sel - 1 : next ? 0 : -1);
  }
  const step = (from, to) => { if (!from.length) return; to.push([code, sel]); [code, sel] = from.pop(); apply(); };
  const select = n => { sel = Math.max(-1, Math.min(code.length - 1, n)); draw(); };

  // 零件分三類，一次只顯示一類
  const CATS = { road: 'sdlrLRqefk', bounce: 'jtbcz', trap: 'ohuawvpnmg' }; let cat = 'road';
  const relabel = () => { document.querySelectorAll('[data-cat]').forEach(b => b.setAttribute('aria-pressed', b.dataset.cat === cat)); $('kit').innerHTML = [...CATS[cat]].map(c => M.byId[c]).map(k => `<button data-id="${k.id}">${svg(k.id)}${k.name}</button>`).join(''); }; relabel();
  document.querySelectorAll('[data-cat]').forEach(b => (b.onclick = () => { cat = b.dataset.cat; relabel(); draw(); }));
  $('kit').onclick = e => { const b = e.target.closest('[data-id]'); if (b) add(b.dataset.id); };
  $('chain').onclick = e => { const b = e.target.closest('[data-at]'); if (b) select(+b.dataset.at); };
  $('undo').onclick = () => step(past, future); $('redo').onclick = () => step(future, past);
  $('del').onclick = remove; $('clear').onclick = () => code && change('', -1);
  $('whole').onclick = () => { all = !all; $('whole').setAttribute('aria-pressed', all); };
  addEventListener('keydown', e => {
    if (!host.editing()) return; const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'y')) { e.preventDefault(); k === 'y' || e.shiftKey ? step(future, past) : step(past, future); }
    else if (k === 'delete' || k === 'backspace') { e.preventDefault(); remove(); }
    else if (k === 'arrowleft') select(sel - 1); else if (k === 'arrowright') select(sel + 1);
  });

  return {
    relabel, slots: () => slots, get slot() { return slot; }, get all() { return all; }, part: () => sel + 1,
    pick: part => select(part - 1),
    // 打開第 n 格；空的先放幾段當起頭
    open(n) { const same = n === slot && code; slot = n; if (!same) { code = slots[n] || 'srj'; sel = code.length - 1; past = []; future = []; } $('mine').textContent = say(`我的賽道 ${n + 1}`, `My track ${n + 1}`); apply(); },
  };
}

;
// game.js
{
  const M = Marble, $ = id => document.getElementById(id);
  const art = [], badges = [];
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let track = M.buildTrack(), which = -1, test = false, editor, mine = makeMine(), seat = -1, trying = null, tab = 'color', live = null; // which：-1 官方賽道，0–2 我的賽道，-2 連結來的賽道，-3 每日同一場，-4 隨機賽道，-5 三場聯賽
  let shared = null; // 連結來的比賽 { code, seed, free, day }：day 只有每日同一場才有；大家看同一場，不能操控；free 是看完後留在同一條賽道自己玩
  const fixed = () => !!shared && !shared.free;
  // 兩種玩法：race 競技（只用自己的球，可以操控），guess 猜球（原本的八顆任選，只看不操控）
  let cup = null, cupWas = false; // 三場聯賽進行中的積分；cupWas：從聯賽切去猜球，回來時接回聯賽
  let mode = 'race'; try { if (localStorage.getItem('marble-mode') === 'guess') mode = 'guess'; } catch {}
  let daily = Daily.read((() => { try { return JSON.parse(localStorage.getItem('marble-daily')); } catch { return null; } })());
  const today = () => Daily.dayOf(Date.now()), isDaily = () => fixed() && shared.day !== undefined, guessed = () => isDaily() && daily.day === shared.day;
  // 隨機賽道：從試跑過的名單抽，最近跑過的先不出現
  let wild = '', recent = []; try { recent = JSON.parse(localStorage.getItem('marble-recent')) || []; } catch {} if (!Array.isArray(recent)) recent = [];
  function draw() { const left = TRACKS.filter(c => !recent.includes(c)); wild = left[Math.floor(Math.random() * left.length)]; recent = [...recent, wild].slice(-60); try { localStorage.setItem('marble-recent', JSON.stringify(recent)); } catch {} return wild; }
  const saveDaily = () => { try { localStorage.setItem('marble-daily', JSON.stringify(daily)); } catch {} };
  const log = (name, p) => window.lab && lab.track(name, p); // 流量統計，只有放在 lab 網站上才有

  const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: false, powerPreference: 'high-performance' }), post = makePost(renderer);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const camera = new THREE.PerspectiveCamera(52, 1, 0.3, 900);
  let world, race, state = 'lobby', pick = 0, cam = 'mine', T = 0, speed = 1, hitI = 0, fxI = 0, tour = false, sound = true;
  const WARM = new THREE.Color(0xffb266);
  // 押金幣：0 是免費猜。平台版不押，猜中直接照賠率給
  const STAKES = [0, 10, 50, 100, 200], FREE = 20, betting = () => mode === 'guess' && !fixed() && !window.PORTAL && !!Odds.table[codeNow()];
  let stake = 10; try { const n = +(localStorage.getItem('marble-stake') ?? 10); if (STAKES.includes(n)) stake = n; } catch {}
  const codeNow = () => shared ? shared.code || '' : which === -4 ? wild : which === -1 ? '' : 'mine'; // 自製賽道不開押，免得搭一條穩贏的來刷
  const oddsOf = i => { const o = mode === 'guess' && !fixed() && race?.slots && Odds.odds(codeNow()); return o ? o[race.slots[i]] : 0; };
  const put = () => betting() && stake <= mine.me.coins ? stake : 0, prizeOf = i => { const n = put(), o = oddsOf(i); return n ? Math.round(n * o) : window.PORTAL && o ? Math.round(10 * o) : FREE; };
  let tilt = 0.65, baseFov = 54, yaw = 0, snap = true;
  const SAVE = { race: 'marble-stats', guess: 'marble-calls', cup: 'marble-cups' }, stats = {}; // 兩種玩法的戰績分開記
  for (const k in SAVE) { stats[k] = { n: 0, win: 0 }; try { const s = JSON.parse(localStorage.getItem(SAVE[k])); if (s && s.n >= 0 && s.win >= 0) stats[k] = { n: +s.n, win: +s.win }; } catch {} }

  const V = a => new THREE.Vector3(...a), look = new THREE.Vector3(), eye = new THREE.Vector3(), tmp = new THREE.Vector3(), axis = new THREE.Vector3(), quat = new THREE.Quaternion();
  const dots = i => `<i style="--c:url(${badges[i]})"></i>`;

  /* 聲音：用碰撞紀錄觸發短促的木頭聲 */
  let ac;
  function wake() { if (!ac) { try { ac = new AudioContext(); } catch { return; } } ac.resume(); }
  for (const n of ['pointerup', 'touchend', 'keyup']) addEventListener(n, () => { if (ac && ac.state !== 'running') ac.resume(); }); // 手機切走再回來，要碰一下才能恢復聲音
  // 滾動聲：一段循環的木頭摩擦噪音，音量和音高跟著鏡頭那顆球的速度走
  let roll;
  function makeRoll() {
    const n = ac.sampleRate * 2, buf = ac.createBuffer(1, n, ac.sampleRate), d = buf.getChannelData(0);
    const w = Float32Array.from({ length: n }, () => Math.random() * 2 - 1); let lp = 0;
    for (let i = 0; i < 2 * n; i++) { lp += (w[i % n] - lp) * 0.09; d[i % n] = lp * 3.2 * (0.75 + 0.25 * Math.sin(i / n * Math.PI * 2 * 22)); } // 跑兩圈讓頭尾接得起來
    const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    src.buffer = buf; src.loop = true; f.type = 'lowpass'; f.frequency.value = 300; g.gain.value = 0;
    src.connect(f).connect(g).connect(ac.destination); src.start(); roll = { src, f, g };
  }
  function rolling() {
    if (!ac) return; if (!roll) makeRoll();
    const i = cam === 'mine' ? pick : lead, a = race.frames[Math.min(race.frames.length - 1, Math.floor(T * M.FPS))][i], f = M.frameAt(track, a[3]), d = [0, 1, 2].map(k => a[k] - f.P[k]);
    const x = d[0] * f.R[0] + d[1] * f.R[1] + d[2] * f.R[2], y = d[0] * f.U[0] + d[1] * f.U[1] + d[2] * f.U[2];
    const air = !M.bowlAt(track, a[3]) && y - M.floorY(x) - M.R > 0.12 + Math.max(0, M.stairAt(track, a[3])), v = speedOf(i), k = Math.min(1.3, v / 14), on = sound && state === 'race' && !air && v > 0.4;
    const t = ac.currentTime, vol = on ? 0.2 * k ** 1.2 * (cam === 'all' ? 0.4 : 1) : 0;
    roll.g.gain.setTargetAtTime(vol, t, air ? 0.025 : 0.06); roll.f.frequency.setTargetAtTime(220 + k * 1300, t, 0.08); roll.src.playbackRate.setTargetAtTime(0.6 + k * 0.75, t, 0.08);
    rolling.last = { vol, air, v };
  }
  function tick(v, kind) {
    if (!ac || !sound) return;
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
    // 木頭、金屬、球碰球、彈跳、傳送門
    const len = [0.09, 0.09, 0.09, 0.2, 0.45][kind]; o.type = kind === 1 ? 'triangle' : 'sine'; o.frequency.setValueAtTime([260, 620, 1500, 150, 300][kind] * (0.85 + Math.random() * 0.3), t); o.frequency.exponentialRampToValueAtTime([110, 300, 1100, 460, 1700][kind], t + len * 0.8);
    g.gain.setValueAtTime(v * 0.09, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(ac.destination); o.start(t); o.stop(t + len + 0.01);
  }
  // 衝刺的風聲
  function whoosh(loud = 0.7) {
    if (!ac || !sound || !roll) return; const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), t = ac.currentTime; s.buffer = roll.src.buffer; f.type = 'bandpass'; f.Q.value = 1.2;
    f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(3200, t + 0.35); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(loud, t + 0.08); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6); s.connect(f).connect(g).connect(ac.destination); s.start(t); s.stop(t + 0.62);
  }

  /* 比賽邊玩邊算：玩家可以輕推自己選的那顆。live.input 是方向和衝刺，物理每格讀一次 */
  function liveRace() {
    const input = { x: 0, dash: false }; live = { input, want: 0, run: M.play(track, (Math.random() * 2 ** 32) >>> 0, 150, { me: pick, input, ...(inCup() ? { level: DIVS[mine.me.div].level, push: DIVS[mine.me.div].push } : {}) }) };
    let r; for (let i = 0; i < 4; i++) r = live.run.next().value; // 先備好幾格，補間才有下一格可用
    race = { ...r, order: BALLS.map((_, i) => i), times: BALLS.map(() => Infinity), dnf: [], winT: Infinity, lastT: Infinity, duration: Infinity };
  }
  let padLeft = -1;
  function drive(dt) {
    const i = live.input, b = race.balls[pick]; i.x += (live.want - i.x) * (1 - Math.exp(-dt * 14));
    while (live && race.frames.length < (T + dt) * M.FPS + 3) { const r = live.run.next(); if (r.done) return settle(r.value); race.gateOpen = r.value.gateOpen; race.balls.forEach((q, k) => (race.times[k] = q.done || Infinity)); }
    race.winT = Math.min(...race.times); race.order.sort((p, q) => race.times[p] - race.times[q] || race.balls[q].s - race.balls[p].s); race.lastT = Math.max(race.winT, race.times[pick]) + 0.8;
    if (T >= race.lastT) { i.x = 0; const t0 = performance.now(); let r; do r = live.run.next(); while (!r.done && performance.now() - t0 < 4); if (r.done) settle(r.value); } // 你到了就把其他球的結果算完，分幾格算才不會頓
    if (padLeft !== b.dashes) $('dash').lastElementChild.textContent = padLeft = b.dashes;
    $('dash').classList.toggle('go-now', b.dashT > 0); $('dash').classList.toggle('out', !b.dashes && b.dashT <= 0);
  }
  function settle(r) { live = null; race = { ...r, said: race.said, counted: race.counted, live: true }; close(); }
  function close() {
    race.dnf = race.times.map(t => !t); race.times = race.times.map(t => t || race.duration);
    race.winT = race.times[race.order[0]]; race.lastT = race.live ? Math.max(race.winT, race.times[pick]) + 0.8 : Math.max(...race.times);
  }
  const buzz = ms => { try { navigator.userActivation?.hasBeenActive && navigator.vibrate?.(ms); } catch {} };
  const steerTo = x => { if (live) live.want = x; }, dash = () => { if (live && state === 'race' && T > 0.4) { const b = race.balls[pick]; if (b.dashes && b.dashT <= 0) { live.input.dash = true; whoosh(); buzz(25); } } };

  /* 新手引導：第一場競技邊玩邊教。先教左右、再教衝刺，等你動手時放慢；等太久就恢復速度，不會卡住 */
  const TAUGHT = 'marble-taught', fingers = matchMedia('(pointer: coarse)').matches; let lesson = null; // { step：0 左右、1 衝刺、2 收尾, t：這步過了幾秒, held：推了多久, rest：下一步前的空檔 }
  const newbie = () => { try { return !localStorage.getItem(TAUGHT) && !stats.race.n; } catch { return false; } };
  function teach(step) {
    lesson = step === null ? null : { step, t: 0, held: 0, rest: step === 1 ? 0.9 : 0 }; $('pad').classList.remove('t0', 't1'); $('coach').hidden = true;
  }
  function taught(how) { try { localStorage.setItem(TAUGHT, '1'); } catch {} log('tutorial', { how }); teach(null); }
  function coach(dt) { // 回傳這一格的播放速度
    if (!lesson) return 1; const l = lesson, b = race.balls?.[pick]; if (!live || !b || T >= race.times[pick]) { taught('finish'); return 1; }
    if (T < 0.9) return 1; if (l.rest > 0) { l.rest -= dt; return 1; }
    if ($('coach').hidden) {
      const left = b.dashes; $('pad').classList.toggle('t0', l.step === 0); $('pad').classList.toggle('t1', l.step === 1); $('coach').hidden = false; $('shout').textContent = ''; $('skip').hidden = l.step === 2;
      $('coach').firstElementChild.textContent = l.step === 0 ? (fingers ? say('按住左下角，左右滑', 'Hold bottom left, slide to steer') : say('按 ← → 或 A D 移動', 'Press ← → or A D to steer')) : l.step === 1 ? (fingers ? say('點右下角衝刺', 'Tap bottom right to dash') : say('按空白鍵衝刺', 'Press Space to dash')) : say('就是這樣，搶第一！', 'Nice. Now win it!');
      $('coach').children[1].textContent = l.step === 0 ? say('閃開障礙，球才不會慢下來', 'Dodge obstacles to keep your speed') : l.step === 1 ? say('一場只有三次，直線最好用', 'Only three per race. Best on straights') : left ? say(`還有 ${left} 次衝刺`, `${left} ${left > 1 ? 'dashes' : 'dash'} left`) : say('衝刺用完了，靠走位', 'No dashes left. Steer well');
    }
    l.t += dt; if (l.step === 0 && live.want) l.held += dt;
    if (l.step === 0 && (l.held > 0.45 || l.t > 11)) { log('tutorial_step', { step: 'steer', done: l.held > 0.45 }); teach(b.dashes < M.DASH ? 2 : 1); return 1; }
    if (l.step === 1 && (b.dashes < M.DASH || l.t > 11)) { const did = b.dashes < M.DASH; log('tutorial_step', { step: 'dash', done: did }); if (did) teach(2); else taught('timeout'); return 1; }
    if (l.step === 2) { if (l.t > 2.4) taught('done'); return 1; }
    return l.t < 7 ? 0.3 : 1;
  }

  /* 比賽：先算完整場，再播放紀錄 */
  function newRace() {
    live = null;
    race = M.race(track, fixed() ? shared.seed : (Math.random() * 2 ** 32) >>> 0);
    close();
  }
  let cold = true; // 換了賽道或畫質，下一格先把畫面暖好
  function useTrack(t) { track = t; world.setTrack(t); cold = true; }
  const setHash = h => { try { history.replaceState(null, '', location.pathname + location.search + h); } catch {} };
  function remember(n) { which = n; if (shared) { shared = null; setHash(''); dress(); } try { localStorage.setItem('marble-which', n); } catch {} }
  /* 分享：連結裡只有賽道代碼和場次，打開的人各自重算，結果一樣 */
  function join(link) {
    mode = 'guess'; shared = { ...link, free: false }; which = isDaily() ? -3 : -2; $('garage').hidden = true; recentre(); snap = true; setHash(isDaily() ? '#daily' : M.toLink(link.code, link.seed));
    dress(); if (guessed()) pick = daily.pick; useTrack(M.buildTrack(link.code ? M.expand(link.code) : undefined)); newRace(); toLobby();
  }
  const joinDaily = () => join(Daily.raceOf(today()));
  // 網址帶來的比賽：每日同一場，或朋友分享的那一場
  function follow(hash) { if (hash === '#daily') { joinDaily(); return true; } const link = M.fromLink(hash); if (link) join(link); return !!link; }
  function playFree() { mode = 'race'; shared = { code: shared.code, seed: shared.seed, free: true }; which = -2; setHash(''); dress(); newRace(); toLobby(); }
  const say3 = () => !guessed() || !daily.seen ? say('今天的彈珠賽跑，全世界看同一場。你猜哪顆會贏？', 'Today\'s marble race is the same for everyone. Which one wins?') : daily.hit ? say('今天的彈珠賽跑我猜中了！換你猜。', 'I called today\'s marble race! Can you?') : say('今天的彈珠賽跑我沒猜中，換你試試。', 'Today\'s marble race fooled me. Can you call it?'); // 不說是哪顆贏
  async function share(e) {
    const btn = e.currentTarget, at = state;
    const link = fixed() ? shared : { code: shared ? shared.code : which === -4 ? wild : which < 0 ? '' : editor.slots()[which], seed: (Math.random() * 2 ** 32) >>> 0 };
    const url = location.href.split('#')[0] + (isDaily() ? '#daily' : M.toLink(link.code, link.seed)), text = isDaily() ? say3() : say('猜猜哪顆彈珠會贏？我們看的是同一場。', 'Which marble wins? We both get the same race.');
    // 手機開系統的分享選單，電腦直接複製；要在點擊當下就做，晚了瀏覽器會擋
    log('share_race', { track: isDaily() ? 'daily' : link.code ? 'custom' : 'official' });
    let sent; try { sent = navigator.share && matchMedia('(pointer: coarse)').matches ? navigator.share({ text, url }).then(() => '') : navigator.clipboard.writeText(isDaily() ? text + ' ' + url : url).then(() => say('連結複製好了，傳給朋友吧', 'Link copied. Send it to a friend')); } catch (e) { sent = Promise.reject(e); }
    if (!fixed()) join(link);
    try { const done = await sent; if (done && (state === at || state === 'lobby')) btn.textContent = done; } catch (e) { if (e.name !== 'AbortError') prompt(say('複製這個連結傳給朋友', 'Copy this link and send it to a friend'), url); }
  }
  const usual = () => { let n = -5; try { n = +(localStorage.getItem('marble-which') ?? -5); } catch {} return n >= 0 || n === -5 ? n : -4; }; // 沒在用自製賽道的人，每次打開都抽一條新的
  // 換玩法：猜球先用目前的賽道；競技不跑別人固定好的場次
  function play(m) {
    mode = m; try { localStorage.setItem('marble-mode', m); } catch {} log('pick_mode', { mode });
    if (fixed()) return choose(usual());
    if (m === 'guess' && which === -5) { cupWas = true; return choose(-4); } if (m === 'race' && cupWas && which === -4) return choose(-5); cupWas = false;
    dress(); newRace(); toLobby();
  }
  function choose(n) {
    if (n === -3) return joinDaily();
    if (n === -5 && mode !== 'race') n = -4; if (n === -5) cupWas = false;
    remember(n === -4 || n === -5 || n >= 0 && editor.slots()[n] ? n : -1); cup = which === -5 ? { i: 0, codes: [draw(), draw(), draw()], pts: BALLS.map(() => 0), was: null, order: [], places: [] } : null;
    useTrack(M.buildTrack(cup ? M.expand(cup.codes[0]) : which === -4 ? M.expand(draw()) : which < 0 ? undefined : M.expand(editor.slots()[which]))); newRace(); toLobby();
  }
  function edit(n) {
    if (state !== 'race') log('build_track'); mode = 'race'; state = 'edit'; test = false; remember(n); recentre(); snap = true;
    $('lobby').hidden = $('hud').hidden = $('result').hidden = true; $('edit').hidden = false; $('shout').textContent = '';
    editor.open(n);
  }
  const freeSlot = () => editor.slots().findIndex(s => !s);
  function tryOut() { newRace(); test = true; start(true); setCam('lead'); }
  function drawTracks() {
    const free = freeSlot(), b = (n, name) => `<button data-track="${n}" aria-pressed="${n === which}">${name}</button>`;
    document.querySelectorAll('[data-mode]').forEach(q => q.setAttribute('aria-pressed', q.dataset.mode === mode));
    $('tracks').innerHTML = (shared && !isDaily() ? b(-2, fixed() ? say('同場競猜', 'Shared race') : say('分享的賽道', 'Shared track')) : '') + (mode === 'race' ? b(-5, say('三場聯賽', 'League')) : '') + b(-4, say('隨機賽道', 'Random') + ' ↻') + b(-1, say('霓虹夜城', 'Neon City')) + editor.slots().map((s, i) => (s ? b(i, say(`我的賽道 ${i + 1}`, `My track ${i + 1}`)) : '')).join('') + (mode === 'race' ? '' : b(-3, say('每日同一場', 'Daily race') + (daily.day === today() ? '' : '<u></u>'))) + (mode === 'race' && free >= 0 && which >= 0 ? `<button id="fresh">＋ ${say('新賽道', 'New track')}</button>` : '');
    $('build').textContent = which >= 0 ? say('修改賽道', 'Edit track') : say('搭軌道', 'Build');
    $('build').hidden = $('ride').hidden = mode !== 'race'; $('picks').hidden = mode === 'race'; $('share').hidden = !!window.PORTAL || mode === 'race'; $('share').textContent = isDaily() ? say('找朋友猜今天這場', 'Challenge a friend to today\'s race') : fixed() ? say('再傳一次連結', 'Send the link again') : say('找朋友猜同一場', 'Share a race with a friend');
  }
  function rewind() { T = 0; dashed.fill(-9); hitI = fxI = 0; $('pad').hidden = true; snap = true; race.said = 0; world.marbles.forEach((m, i) => m.position.set(...race.frames[0][i].slice(0, 3))); }
  const PLAIN = ['start', 'straight', 'curve', 'steep', 'finish', 'runout', 'gate', 'helix', 'boost', 'funnel'], traps = () => [...new Set(track.parts.map(p => p.kind))].filter(k => !PLAIN.includes(k)).slice(0, 3).map(k => LANG === 'en' ? PART[k].toLowerCase().replace(/^the /, 'a giant ') : PART[k]);
  /* 三場聯賽：三條不同的賽道，照名次給分，總分最高的拿冠軍。中途不回大廳，直接接下一場 */
  const POINTS = [10, 7, 5, 3, 2, 1, 0, 0], RACES = 3; let introT = 0, askT = 0;
  const inCup = () => !!cup && which === -5 && !test && mode === 'race';
  const table = p => BALLS.map((_, i) => i).sort((a, b) => p[b] - p[a] || cup.order.indexOf(a) - cup.order.indexOf(b)); // 同分看最近一場誰的名次好
  const divName = d => say(DIVS[d].name + '段位', DIVS[d].en), starRow = () => { const n = DIVS[mine.me.div].need; return n ? `<u class="stars">${'★'.repeat(mine.me.stars)}<s>${'★'.repeat(n - mine.me.stars)}</s></u>` : ''; };
  const badge = () => `<b class="div" style="--d:${DIVS[mine.me.div].color}">${divName(mine.me.div)}</b> ${starRow()}`;
  function starLine() { // 聯賽結束時的段位變化
    const { got, up } = cup.star, d = mine.me.div, left = DIVS[d].need - mine.me.stars, gift = SKINS.color.find(x => x.div === d);
    return badge() + ' ' + (up ? say(`升段了！解鎖球色「${gift.name}」`, `Promoted! New colour: ${gift.name}`) : !DIVS[d].need ? say('最高段位', 'Top division')
      : (got ? say(`+${got} 顆星，再 ${left} 顆升段`, `+${got} ${got > 1 ? 'stars' : 'star'}, ${left} to go up`) : say('前三名就有星星', 'Finish top three for stars')));
  }
  function cupNext() {
    if (cup.i >= RACES) return choose(-5);
    useTrack(M.buildTrack(M.expand(cup.codes[cup.i]))); newRace(); toLobby(); $('lobby').hidden = $('home').hidden = true;
    $('intro').innerHTML = `<small>${say('三場聯賽', 'League')}</small><b>${cup.i + 1 === RACES ? say('最後一場', 'Final race') : say(`第 ${cup.i + 1} 場`, `Race ${cup.i + 1} of ${RACES}`)}</b><span>${traps().join(say('、', ', '))}</span>`; $('intro').hidden = false;
    clearTimeout(introT); introT = setTimeout(cupGo, 1900);
  }
  function cupGo() { clearTimeout(introT); if ($('intro').hidden) return; $('intro').hidden = true; if (state === 'lobby' && inCup()) start(false); }
  function cupScore(place) { // 每場只算一次，重看不會重複加
    cup.was = cup.pts.slice(); race.order.forEach((b, i) => (cup.pts[b] += POINTS[i])); cup.order = race.order.slice(); cup.places.push(place); cup.i++;
    if (cup.i < RACES) return; const at = table(cup.pts).indexOf(pick), st = stats.cup; cup.pay = DIVS[mine.me.div].pay[at] || 0; if (cup.pay) mine.win(cup.pay); cup.star = mine.league(at); if (cup.star.up) log('division_up', { division: mine.me.div }); st.n++; st.win += at === 0; try { localStorage.setItem(SAVE.cup, JSON.stringify(st)); } catch {} log('cup_finish', { place: at + 1, division: mine.me.div });
  }
  function cupResult() {
    const end = cup.i >= RACES, rank = table(cup.pts), at = rank.indexOf(pick), place = cup.places.at(-1), top = cup.pts[rank[0]], me = cup.pts[pick], left = RACES - cup.i, lead = me - cup.pts[rank[1]];
    $('verdict').textContent = end ? (at === 0 ? say('聯賽冠軍！', 'League champion!') : say(`聯賽第 ${at + 1} 名，${BALLS[rank[0]].name}奪冠`, `${ordinal(at + 1)} in the league. ${BALLS[rank[0]].name} takes it`))
      : say(`這場第 ${place} 名，拿 ${POINTS[place - 1]} 分`, `${ordinal(place)} place, ${POINTS[place - 1]} ${POINTS[place - 1] === 1 ? 'point' : 'points'}`);
    const more = left === 1 ? say('只剩最後一場', 'one race left') : say(`還有 ${left} 場`, `${left} races left`);
    $('steps').hidden = false; $('steps').innerHTML = end ? `<b>${starLine()}</b>` : Array.from({ length: RACES }, (_, i) => `<i class="${i < cup.i ? 'done' : i === cup.i ? 'now' : ''}">${i < cup.i ? say(`第 ${cup.places[i]} 名`, ordinal(cup.places[i])) : i === RACES - 1 ? say('決賽', 'Final') : i + 1}</i>`).join('') + `<b>${at ? (top === me ? say(`跟第一名同分，${more}`, `Level on points, ${more}`) : say(`落後第一名 ${top - me} 分，${more}`, `${top - me} behind, ${more}`)) : lead ? say(`領先 ${lead} 分，${more}`, `${lead} ahead, ${more}`) : say(`暫時第一，${more}`, `Top for now, ${more}`)}</b>`;
    $('podium').hidden = !end; if (end) $('podium').innerHTML = [1, 0, 2].map(k => `<div class="p${k + 1}${rank[k] === pick ? ' me' : ''}">${dots(rank[k])}<span>${BALLS[rank[k]].name}</span><b>${k + 1}</b></div>`).join('');
    $('list').innerHTML = rank.map((b, i) => `<li class="${b === pick ? 'me' : ''}">${i + 1} ${dots(b)} <b>${BALLS[b].name}</b><span><em>+${cup.pts[b] - cup.was[b]}</em>${cup.pts[b]}</span></li>`).join('');
    if (end && cup.pay) $('prize').insertAdjacentHTML('afterbegin', `<b>+${cup.pay} ${say('聯賽獎金', 'league prize')}</b>`);
    $('again').textContent = end ? say('再打一次聯賽', 'New league') : left === 1 ? say('跑決賽', 'Run the final') : say('下一場', 'Next race');
    if (end && (at === 0 || cup.star.up)) party();
  }
  // 慶祝：彩帶加上一小段號角
  function party() {
    if (ac && sound) [523, 659, 784, 1047, 1319].forEach((f, i) => { const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + i * 0.11; o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.16, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + (i === 4 ? 1.1 : 0.4)); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 1.2); });
    buzz([30, 40, 30, 40, 80]); if (calm) return;
    $('confetti').innerHTML = Array.from({ length: 36 }, (_, i) => `<i style="left:${(i * 37) % 100}%;background:${['#19e6ff', '#ffae4a', '#fff', '#ff4fa0', '#7dffb0'][i % 5]};animation-delay:${(i % 9) * 0.12}s;animation-duration:${2.2 + (i % 5) * 0.35}s"></i>`).join(''); setTimeout(() => ($('confetti').innerHTML = ''), 5200);
  }
  // 下一個目標：最便宜的還沒買的造型
  function goal() {
    const next = Object.entries(SKINS).flatMap(([k, l]) => l.filter(x => x.price && !mine.owned(k, x.id))).sort((a, b) => a.price - b.price)[0], have = mine.me.coins; $('goal').hidden = !next || test || fixed(); if (!next) return;
    $('goal').innerHTML = `<span>${have >= next.price ? say(`可以換新造型了，去「改造我的球」看看`, 'You can afford a new look. Try Customise') : say(`再 ${next.price - have} 金幣換新造型「${next.name}」`, `${next.price - have} more coins for a new look: ${next.name}`)}</span><u><i style="width:${Math.min(100, have / next.price * 100)}%"></i></u>`;
  }
  function toLobby() {
    clearTimeout(introT); $('intro').hidden = true; $('confetti').innerHTML = '';
    state = 'lobby'; tour = test = false; teach(null); rewind(); drawTracks(); $('tour').textContent = say('看賽道', 'View track'); $('tour').setAttribute('aria-pressed', false);
    $('home').hidden = !window.lab; $('lobby').hidden = false; $('hud').hidden = $('result').hidden = $('edit').hidden = true; $('shout').textContent = '';
    const locked = guessed(), done = locked && daily.seen; $('start').textContent = done ? say('再看一次', 'Watch again') : locked ? say('看比賽', 'Watch the race') : isDaily() || fixed() ? say('就猜這顆', 'Lock it in') : inCup() ? say('開始聯賽', 'Start league') : say('開始比賽', 'Start race'); $('picks').classList.toggle('locked', locked);
    $('score').textContent = isDaily() ? dailyLine(locked, done) : fixed() ? say('拿到連結的人看的都是同一場。先選一顆猜它會贏，再跟朋友比誰猜對。這場不給金幣。', 'Everyone with this link sees the same race. Pick your winner, then compare with friends. No coins in this one.')
      : mode === 'guess' ? (betting() ? say('押金幣猜贏家，猜中照賠率拿。金幣去競技賺。', 'Stake coins on the winner. A right call pays the multiplier. Earn coins in Race.') : say('選一顆你覺得會贏的球，然後看比賽。猜中就有金幣。', 'Pick the marble you think will win, then watch. Call it right to earn coins.')) + (which === -4 && !betting() ? say(`這條有${traps().join('、')}，按 ↻ 可以重抽。`, ` This track has ${traps().join(', ')}. Tap ↻ to reroll.`) : '')
      : which === -5 ? say('連跑三條賽道，照名次拿積分。總分前三名有星星，集滿就升段，對手也會變強。', 'Three races, points for every place. Finish top three for stars, fill them to go up. Rivals get tougher too.')
      : which === -4 ? say(`左右操控你的球，搶第一。每顆球都有三次衝刺。這條有${traps().join('、')}，按 ↻ 可以重抽。`, `Steer left and right and get there first. Every marble has three dashes. This track has ${traps().join(', ')}. Tap ↻ to reroll.`) : say('左右操控你的球，搶第一。每顆球都有三次衝刺，對手也會用。', 'Steer left and right and get there first. Every marble has three dashes, and rivals use theirs.');
    if (isDaily()) { $('record').hidden = !daily.n; $('record').innerHTML = dailyRecord(); drawPicks(); return; }
    const st = stats[inCup() ? 'cup' : mode]; $('record').hidden = !st.n && !inCup(); $('record').innerHTML = inCup() ? badge() + (st.win ? say(` 冠軍 <b>${st.win}</b> 次`, ` Titles <b>${st.win}</b>`) : '') : mode === 'guess' ? say(`猜中 <b>${st.win}</b>／${st.n} 場`, `Called <b>${st.win}</b> of ${st.n}`) : say(`戰績 <b>${st.win}</b> 勝／${st.n} 場`, `Record <b>${st.win}</b> of ${st.n} won`);
    drawPicks();
  }
  const wait = () => { const m = Math.ceil(Daily.left(Date.now()) / 60000), h = Math.floor(m / 60); return h ? say(`${h} 小時後`, h > 1 ? `in ${h} hours` : 'in 1 hour') : say(`${m} 分鐘後`, m > 1 ? `in ${m} minutes` : 'in 1 minute'); };
  function dailyLine(locked, done) {
    const me = BALLS[daily.pick].name, w = BALLS[race.order[0]].name;
    if (done) return daily.hit ? say(`今天你猜中了${w}。下一場 ${wait()}開始。`, `You called ${w} today. Next race ${wait()}.`) : say(`今天${w}獲勝，你猜的是${me}。下一場 ${wait()}開始。`, `${w} won today. You picked ${me}. Next race ${wait()}.`);
    if (locked) return say(`今天你猜${me}，看完比賽就知道結果。`, `You picked ${me} today. Watch the race to find out.`);
    return say('全世界今天都看這一場，每天只能猜一次。這場不給金幣。', 'Everyone in the world gets this race today. One guess a day. No coins in this one.');
  }
  // 還沒看完就不能先透露有沒有猜中
  function dailyRecord() {
    const open = daily.day === shared.day && !daily.seen, n = daily.n - open, win = daily.win - (open && daily.hit), run = daily.day >= shared.day - 1 ? daily.run : 0;
    return [run && say(`連續 <b>${run}</b> 天`, `Day streak <b>${run}</b>`), n && say(`猜中 <b>${win}</b>／${n} 場`, `Called <b>${win}</b> of ${n}`), !open && daily.hot > 1 && say(`連中 <b>${daily.hot}</b> 場`, `<b>${daily.hot}</b> in a row`)].filter(Boolean).join(say('，', ' · '));
  }
  function drawPicks() {
    [...$('picks').children].forEach(b => { b.setAttribute('aria-pressed', +b.dataset.i === pick); const o = race && oddsOf(+b.dataset.i), e = b.querySelector('em'); e.hidden = !o; e.textContent = o ? '×' + o : ''; });
    const bet = !!race && betting(); $('stakes').hidden = !bet; $('lobby').classList.toggle('bet', bet);
    if (bet) $('stakes').innerHTML = STAKES.map(n => `<button data-stake="${n}" aria-pressed="${n === put()}" ${n > mine.me.coins ? 'disabled' : ''}>${n || say('免費', 'Free')}</button>`).join('');
    if (race && state === 'lobby' && mode === 'guess' && !fixed()) $('start').textContent = put() ? say(`押 ${put()}，猜中拿 ${prizeOf(pick)}`, `Stake ${put()} to win ${prizeOf(pick)}`) : say(`猜這顆，猜中拿 ${prizeOf(pick)}`, `Right call wins ${prizeOf(pick)}`);
     $('coins').textContent = mine.me.coins; if (seat >= 0) { $('ride').firstElementChild.style.setProperty('--c', `url(${badges[seat]})`); $('ride').children[1].textContent = BALLS[seat].name; } }

  /* 我的球：頂替一位顏色相近的選手上場 */
  function dress(look = mine.me.look) {
    const was = seat; seat = mode === 'guess' ? -1 : mine.seat(ROSTER); // 猜球一律用原本的八顆，大家看到的才一樣
    if (was >= 0 && was !== seat) { BALLS[was] = ROSTER[was]; world.skin(was, art[was], ROSTER[was].color); badges[was] = ballBadge(art[was]); }
    if (seat < 0) { fillLists(); drawPicks(); return; }
    const color = skinOf('color', look.color).v, c = paintMine(look);
    BALLS[seat] = { name: mine.title(), color }; world.skin(seat, c, color, skinOf('finish', look.finish).v); badges[seat] = ballBadge(c);
    pick = seat; fillLists(); drawPicks();
  }
  function garage() {
    state = 'garage'; trying = { ...mine.me.look }; snap = true; recentre(); $('lobby').hidden = true; $('garage').hidden = false; $('called').value = mine.me.name; drawShop();
  }
  function drawShop() {
    $('purse').textContent = mine.me.coins; document.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-pressed', b.dataset.tab === tab));
    $('shelf').className = tab;
    $('shelf').innerHTML = SKINS[tab].map(x => {
      const face = tab === 'color' ? `<i style="--c:${x.v}"></i>` : tab === 'style' || tab === 'tag' ? `<i style="--c:url(${ballBadge(paintMine({ ...trying, [tab]: x.id, ...(tab === 'style' && { tag: 'none' }) }))})"></i>` : `<i class="${x.id}" style="--c:${skinOf('color', trying.color).v}"></i>`;
      return `<button data-skin="${x.id}" aria-pressed="${trying[tab] === x.id}">${face}${x.name}${mine.owned(tab, x.id) ? '' : x.div ? `<small class="lock">${say(DIVS[x.div].name, DIVS[x.div].en)}</small>` : `<small>${x.price}</small>`}</button>`;
    }).join('');
    // 試穿中還沒擁有的東西，一次一樣解鎖
    const k = ['color', 'style', 'tag', 'finish'].find(k => !mine.owned(k, trying[k])), x = k && skinOf(k, trying[k]), short = x && x.price - mine.me.coins;
    $('wear').textContent = !k ? say('就用這顆', 'Use this marble') : short > 0 ? say(`${x.name}還差 ${short} 金幣`, `${short} more coins for ${x.name}`) : say(`用 ${x.price} 金幣解鎖${x.name}`, `Unlock ${x.name} for ${x.price}`); $('wear').disabled = short > 0; $('wear').dataset.buy = k || ''; if (x && x.div) { $('wear').textContent = say(`聯賽升到${divName(x.div)}就解鎖`, `Reach ${divName(x.div)} to unlock`); $('wear').disabled = true; }
  }
  function preview() { const c = skinOf('color', trying.color).v; world.skin(seat, paintMine(trying), c, skinOf('finish', trying.finish).v); drawShop(); }
  function leaveGarage(use) {
    mine.me.name = cleanName($('called').value); if (use) mine.me.look = { ...trying }; mine.save(); pick = seat; $('garage').hidden = true; dress(); toLobby();
  }
  function start(isReplay) {
    if (isDaily() && !isReplay && !guessed()) {
      if (shared.day !== today()) return joinDaily(); // 大廳開著放到換日，先換成今天的
      daily = Daily.guess(daily, shared.day, pick, race.order[0] === pick); saveDaily();
    }
    if (!isReplay && mode === 'guess' && !fixed()) { const n = put(); race.bet = { stake: n, prize: prizeOf(pick), odds: oddsOf(pick) }; mine.stake(n); log('guess', { stake: n, odds: race.bet.odds }); }
    wake(); const driving = !isReplay && !test && mode === 'race'; if (driving) liveRace(); rewind(); teach(driving && newbie() ? 0 : null); world.mark(-1); state = 'race'; race.counted = isReplay || fixed(); recentre();
    $('lobby').hidden = $('result').hidden = $('edit').hidden = true; $('hud').hidden = false; $('leave').textContent = test ? say('回去改', 'Back to edit') : say('離開', 'Leave'); setCam(calm && !driving ? 'all' : 'mine'); document.querySelector('[data-cam=mine]').textContent = mode === 'guess' ? say('我猜的', 'My pick') : say('我的球', 'My ball'); $('pad').hidden = !driving; $('board').classList.toggle('pure', !driving);
    log(isReplay ? 'replay' : 'race_start', { track: which === -1 ? 'official' : which === -3 ? 'daily' : which === -2 ? 'shared' : which === -4 ? 'random' : which === -5 ? 'league' : 'custom', test, mode }); shout(say('出發！', 'GO!'), 1200); board(true);
  }
  let shoutTimer;
  function shout(text, ms) { $('shout').textContent = text; clearTimeout(shoutTimer); shoutTimer = setTimeout(() => ($('shout').textContent = ''), ms); }
  function setCam(c) { cam = c; snap = true; document.querySelectorAll('[data-cam]').forEach(b => b.setAttribute('aria-pressed', b.dataset.cam === c)); }

  function finish() {
    state = 'result'; snap = true; recentre(); T = race.duration - 0.05; const replayed = race.counted;
    const place = race.order.indexOf(pick) + 1, won = place === 1; $('prize').hidden = true; if (!test) log('race_finish', { mode, place, first_time: !race.counted });
    if (inCup() && !race.counted) cupScore(place);
    if (!race.counted) { const st = stats[mode], q = race.bet; let got; if (q) { if (won) mine.win(q.prize); } else got = mine.earn(place, race.winT); $('prize').hidden = false; $('prize').innerHTML = got ? `<b>+${got.sum} ${say('金幣', 'coins')}</b>${got.text}` : (won ? `<b>+${q.prize} ${say('金幣', 'coins')}</b>` + (q.odds && q.stake ? say(`押 ${q.stake}，賠率 ×${q.odds}`, `${q.stake} at ×${q.odds}`) : '') : q.stake ? `<b>-${q.stake} ${say('金幣', 'coins')}</b>` : '') + `<span>${say(`現在有 ${mine.me.coins} 金幣`, `You have ${mine.me.coins} coins`)}</span>`; st.n++; st.win += won; race.counted = true; try { localStorage.setItem(SAVE[mode], JSON.stringify(st)); } catch {} }
    if (guessed()) { daily.seen = true; saveDaily(); $('prize').hidden = false; $('prize').innerHTML = `<span>${dailyRecord()}</span><span>${say(`下一場 ${wait()}開始`, `Next race ${wait()}`)}</span>`; }
    $('prize').classList.toggle('plain', isDaily()); $('tell').hidden = !isDaily() || !!window.PORTAL; $('tell').textContent = say('找朋友猜今天這場', 'Challenge a friend to today\'s race');
    $('verdict').textContent = ((w, me) => test ? say(`試跑完成，${w}跑了 ${race.winT.toFixed(1)} 秒`, `Test done. ${w} took ${race.winT.toFixed(1)} s`)
      : mode === 'race' ? (won ? say('你贏了！', 'You win!') : say(`你跑第 ${place} 名，${w}獲勝`, `You came ${ordinal(place)}. ${w} wins`))
      : won ? say(`猜中了！${me}拿下冠軍`, `You called it! ${me} wins`) : say(`${w}獲勝，你猜的${me}第 ${place} 名`, `${w} wins. Your pick ${me} came ${ordinal(place)}`))(BALLS[race.order[0]].name, BALLS[pick].name);
    $('list').innerHTML = race.order.map((b, i) => `<li class="${b === pick && !test ? 'me' : ''}">${i + 1} ${dots(b)} <b>${BALLS[b].name}</b><span>${race.dnf[b] ? say('未完賽', 'DNF') : i ? '+' + (race.times[b] - race.winT).toFixed(2) : race.winT.toFixed(2)}</span></li>`).join('');
    letGo(); $('hud').hidden = $('pad').hidden = true; $('result').hidden = false; $('again').textContent = test ? say('繼續搭', 'Keep building') : fixed() ? say('換我來跑這條', 'Race this track') : mode === 'guess' ? say('再猜一場', 'Guess again') : say('再來一場', 'Race again'); $('replay').textContent = test ? say('再試一次', 'Test again') : say('重看', 'Replay'); $('shout').textContent = ''; $('steps').hidden = $('podium').hidden = true; goal();
    if (inCup()) cupResult(); else if (won && mode === 'race' && !test && !replayed) party();
  }

  /* 播放 */
  const sOf = i => { const q = Math.min(T * M.FPS, race.frames.length - 1.001), k = Math.floor(q); return race.frames[k][i][3] + (race.frames[k + 1][i][3] - race.frames[k][i][3]) * (q - k); };
  const speedOf = i => { const k = Math.min(race.frames.length - 1, Math.floor(T * M.FPS)), j = Math.max(0, k - 6), a = race.frames[k][i], b = race.frames[j][i]; return k > j ? Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * M.FPS / (k - j) : 0; };
  const ranking = () => {
    const done = i => race.times[i] <= T ? race.times[i] : Infinity, s = BALLS.map((_, i) => sOf(i));
    return s.map((_, i) => i).sort((a, b) => (done(a) === done(b) ? s[b] - s[a] : done(a) - done(b)));
  };
  const dashed = BALLS.map(() => -9); // 每顆球上次衝刺的時刻，光尾會跟著變寬
  function pose(dt) {
    for (let k = 0; k < BALLS.length; k++) { const b = race.order[k]; world.park(k, state !== 'lobby' && state !== 'garage' && race.times[b] <= T && sOf(b) > M.cellAt(track, k) - 0.3, dt); }
    const q = Math.min(T * M.FPS, race.frames.length - 1.001), k = Math.floor(q), a = race.frames[k], b = race.frames[k + 1];
    world.marbles.forEach((m, i) => {
      if (Math.abs(b[i][3] - a[i][3]) > 4) { m.position.set(...a[i].slice(0, 3)); return; } // 正在穿過傳送門，不補間
      tmp.set(a[i][0] + (b[i][0] - a[i][0]) * (q - k), a[i][1] + (b[i][1] - a[i][1]) * (q - k), a[i][2] + (b[i][2] - a[i][2]) * (q - k));
      const f = M.frameAt(track, a[i][3]), d = tmp.clone().sub(m.position), L = d.length();
      if (L > 1e-5 && L < 3) { axis.copy(V(f.U)).cross(d); if (axis.lengthSq() > 1e-12) m.quaternion.premultiply(quat.setFromAxisAngle(axis.normalize(), L / M.R)); }
      m.position.copy(tmp);
    });
    const drop = t => -1.6 * Math.max(0, Math.min(1, t * 5));
    world.gears(T); world.spinners.forEach(p => (p.arm.rotation.y = p.om * T));
    world.startBar.position.y = 0.3 + (state === 'lobby' ? 0 : drop(T + 0.1));
    if (world.gateBar) world.gateBar.position.y = 0.6 + (race.gateOpen && T > race.gateOpen ? drop(T - race.gateOpen) : 0);
    // 光尾沿著紀錄往回取樣
    world.trails.forEach((o, i) => {
      const p = o.geometry.attributes.position; o.visible = state !== 'lobby' && state !== 'garage';
      const g0 = race.frames[Math.max(0, k - 3)][i], vx = a[i][0] - g0[0], vz = a[i][2] - g0[2], vl = Math.hypot(vx, vz) || 1, side = [-vz / vl, 0, vx / vl]; // 繞圈時光尾的寬度要跟著行進方向
      let h0 = null; const lost = M.bowlAt(track, a[i][3]);
      for (let n = 0; n < world.TAIL; n++) {
        let h = race.frames[Math.max(0, Math.round(q - n * 1.6))][i]; if (h0 && Math.abs(h[3] - h0[3]) > 4) h = h0; h0 = h; const f = M.frameAt(track, h[3]), w = 0.34 * (1 - n / world.TAIL) * (1 + 1.9 * Math.max(0, 1 - Math.max(0, T - dashed[i]) / 1.1));
        for (const g of [0, 1]) p.setXYZ(n * 2 + g, ...[0, 1, 2].map(c => h[c] - f.U[c] * 0.38 + (lost ? side[c] : f.R[c]) * (g ? w : -w)));
      }
      p.needsUpdate = true;
    });
    world.fireworks(calm || state === 'lobby' || state === 'garage' ? 0 : T - race.winT);
    world.arrows.offset.y = -(performance.now() / 600) % 1;
  }

  // 縮放：全景和跟拍各記一個倍率，數字越小越近
  const zoom = { near: 1, far: 1, edit: 1 }, zoomKey = () => state === 'edit' ? 'edit' : (state === 'lobby' ? tour : cam === 'all') ? 'far' : 'near';
  const zoomBy = f => { const k = zoomKey(), [a, b] = k === 'far' ? [0.3, 1.7] : k === 'edit' ? [0.3, 5] : [0.5, 6]; zoom[k] = Math.max(a, Math.min(b, zoom[k] * f)); };
  // 自由視角：一指轉方向和高低，兩指（或滑鼠右鍵）平移；回正就清掉
  const pan = { x: 0, y: 0, pitch: 0 };
  function recentre() { yaw = pan.x = pan.y = pan.pitch = 0; }
  const moved = () => Math.abs(yaw) > 0.02 || Math.abs(pan.x) + Math.abs(pan.y) + Math.abs(pan.pitch) > 0.02 || Math.abs(zoom[zoomKey()] - 1) > 0.03;
  let lead = 0;
  function aim(dt, now) {
    const portrait = innerHeight > innerWidth, wantEye = new THREE.Vector3(), wantLook = new THREE.Vector3();
    let k = 5, focus;
    const orbit = (r, h, a) => { const { c, r: R0 } = world.box, q = Math.max(0.45, R0 / 105); focus = V([c[0], c[1] * 0.8, c[2]]); wantLook.copy(focus); wantEye.set(c[0] + Math.sin(a) * r * q, focus.y + h * q, c[2] + Math.cos(a) * r * q); };
    if (state === 'result') {
      // 終點格子的側面特寫；下半部有成績單，所以把格子往上推
      const mid = V(M.place(track, M.cellAt(track, 3.5), 0, 0.5)), f = M.frameAt(track, M.cellAt(track, 3.5)), d = portrait ? 14 : 7.5; focus = mid.clone();
      wantEye.copy(mid).addScaledVector(V(f.R), d * Math.cos(yaw)).addScaledVector(V(f.T), d * Math.sin(yaw) + 1); wantEye.y += portrait ? 16 : 11; wantLook.copy(mid); wantLook.addScaledVector(V(f.R), portrait ? 3.2 : 2); wantLook.y -= portrait ? 3 : innerHeight < 560 ? 3.9 : 1.6; k = 3;
    } else if (state === 'garage') {
      // 特寫自己的球
      const p = world.marbles[seat].position, f = M.frameAt(track, track.startS); focus = p.clone(); const d = portrait ? 3.9 : 3.4;
      wantEye.copy(p).addScaledVector(V(f.T), d * Math.cos(yaw)).addScaledVector(V(f.R), d * Math.sin(yaw)); wantEye.y += 0.9; wantLook.copy(p); wantLook.y -= portrait ? 1.35 : 0.95; k = 7;
    } else if (state === 'edit') {
      // 對準正在編輯的那一段；下半部被面板蓋住，所以把目標往上推
      const p = track.parts[editor.part()], B = world.box;
      focus = editor.all ? V(B.c) : V(M.place(track, p.s1 - 4, 0)); const d = editor.all ? Math.max(80, B.r * (portrait ? 3.2 : 2.7)) : portrait ? 52 : 44;
      wantEye.set(Math.sin(0.7 + yaw) * Math.cos(tilt), Math.sin(tilt), Math.cos(0.7 + yaw) * Math.cos(tilt)).multiplyScalar(d).add(focus);
      wantLook.copy(focus); wantLook.y -= d * zoom.edit * (editor.all ? 0.27 : portrait ? 0.3 : 0.26);
    } else if (state === 'lobby' && !tour) {
      const s = track.startS; wantEye.copy(V(M.place(track, s + (portrait ? 8.5 : 7), 1.6, 3.9))); wantLook.copy(V(M.place(track, s + 0.6, 0, portrait ? -1.7 : -1.1)));
      focus = V(M.place(track, s, 0));
    } else if (state === 'lobby' || cam === 'all') {
      orbit(portrait ? 270 : 190, 80, 0.7 + yaw + (calm ? 0 : now / 22000)); k = 3;
      if (state === 'lobby') wantLook.y -= 30;
    } else {
      const i = cam === 'mine' ? pick : lead, s = sOf(i), bowl = M.bowlAt(track, s), out = track.bowls.find(q => s >= q.z1 && s < q.z1 + 8);
      // 起跑先給一個貼地的正面鏡頭，再切到跟拍
      const open = T < 1.5; if (open !== aim.open) { snap = true; aim.open = open; }
      const line = live ? s > track.finishS - 1 : (T > race.winT - 1.3 && T < race.winT + 1.6) || s > track.finishS - 1;
      const shot = bowl ? 'bowl' : ''; if (shot !== aim.shot) { snap = true; aim.shot = shot; }
      if (line !== aim.line) { snap = true; aim.line = line; }
      if (line) { // 終點：在前面倒退著拍，跟著衝線的球滾進自己的格子，後面追上來的也看得到
        const w = s > track.finishS - 1 ? i : race.order[0], p = world.marbles[w].position, f = M.frameAt(track, sOf(w)), u = Math.max(0, Math.min(1, (sOf(w) - track.finishS - 6) / 11)); focus = p.clone();
        wantEye.copy(p).addScaledVector(V(f.T), (portrait ? 6 : 4.8) - u * 2.6).addScaledVector(V(f.R), 1.5 - u); wantEye.y += (portrait ? 3 : 2) + u * (portrait ? 5 : 3.6); wantLook.copy(p).addScaledVector(V(f.T), -1.5); wantLook.y += portrait ? 0.2 : 0.4; k = 10; }
      else if (bowl) { // 大漏斗：從入口上方俯視，球一路繞到洞口
        const c = V(bowl.c), f = M.frameAt(track, bowl.z0), p = world.marbles[i].position, d = portrait ? 19 : 10.5; focus = p.clone();
        wantEye.copy(c).addScaledVector(V(f.T), -d * Math.cos(yaw)).addScaledVector(V(f.R), d * Math.sin(yaw)); wantEye.y += portrait ? 15 : 8.5; wantLook.copy(c).lerp(p, 0.3); wantLook.y -= 1; k = 4;
      }
      else if (open) { const u = T / 1.5; wantEye.copy(V(M.place(track, track.startS + 6.2 - u * 0.8, 1.9 - u * 1.2, 1.25))); wantLook.copy(V(M.place(track, track.startS - 1, 0, 0.5))); focus = world.marbles[i].position.clone(); }
      else {
        const p = world.marbles[i].position, ahead = V(M.place(track, s + 7, 0, 0.6)); focus = p.clone();
        wantLook.copy(p).lerp(ahead, portrait ? 0.3 : 0.55);
        const back = V(M.place(track, Math.max(out ? out.z1 + 0.2 : 0, s - (portrait ? 8 : 6.6)), 0)).sub(p).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
        wantEye.copy(p).add(back); wantEye.y += out ? 1.9 : portrait ? 3.7 : 2.7; k = 8;
      }
    }
    const cut = snap, far = state === 'edit' || (state === 'lobby' ? tour : cam === 'all');
    const z = zoom[zoomKey()]; wantEye.sub(focus).multiplyScalar(z).add(focus);
    if (!(state === 'race' && cam !== 'all' && (aim.line || aim.open))) {
      const side = wantLook.clone().sub(wantEye).setY(0).normalize(), fore = side.clone(); side.cross(axis.set(0, 1, 0)); const far = wantEye.distanceTo(focus);
      if (pan.pitch && state !== 'edit') { const o = wantEye.clone().sub(focus), e0 = Math.asin(Math.max(-1, Math.min(1, o.y / o.length()))); wantEye.copy(focus).add(o.applyAxisAngle(side, -(Math.max(0.06, Math.min(1.35, e0 + pan.pitch)) - e0))); }
      tmp.copy(side).multiplyScalar(pan.x * far).addScaledVector(state === 'edit' ? fore : axis.set(0, 1, 0), pan.y * far); wantEye.add(tmp); wantLook.add(tmp); if (state === 'edit') focus.add(tmp);
      if (state !== 'edit') wantEye.y = Math.max(1.2, wantEye.y);
    }
    const e = snap ? 1 : 1 - Math.exp(-dt * k); snap = false;
    eye.lerp(wantEye, e); look.lerp(wantLook, Math.min(1, e * 1.5));
    camera.position.copy(eye); camera.lookAt(look);
    // 對焦在主角；全景把清楚範圍放寬，只讓很遠的地方柔掉
    const want = eye.distanceTo(focus), dof = 1 - Math.exp(-dt * 6);
    post.focus = cut ? want : post.focus + (want - post.focus) * dof; post.range = state === 'garage' ? 1.2 : far ? want * 0.45 : state === 'lobby' ? 1.6 : aim.line ? 6 : aim.open ? 3 : 5; post.blur = far ? 0.5 : 1; post.glow = far ? 1.2 : 0.7;
    tmp.copy(look).sub(eye).setY(0).normalize(); world.rim.target.position.copy(focus); world.rim.position.copy(focus).addScaledVector(tmp, 30); world.rim.position.y += 16;
    // 球越快視角越廣，速度感更明顯
    const chase = state === 'race' && cam !== 'all' && !aim.line && !calm, fov = baseFov + (chase ? Math.max(0, Math.min(16, (speedOf(cam === 'mine' ? pick : lead) - 7) * 1.7)) : 0);
    if (Math.abs(camera.fov - fov) > 0.02) { camera.fov += (fov - camera.fov) * (1 - Math.exp(-dt * 4)); camera.updateProjectionMatrix(); }
    world.sky.position.copy(eye); world.stars.position.copy(eye);
    world.lamp.position.copy(focus).y += 7;
    const ball = world.marbles[world.aura.i], near = ball && ball.visible && ball.position.distanceTo(focus) < 1.5;
    world.lamp.color.lerp(near ? world.aura.color : WARM, 1 - Math.exp(-dt * 5));
    const wide = state === 'lobby' && tour || state !== 'lobby' && state !== 'edit' && cam === 'all' || state === 'edit', span = wide ? 130 : 38, c = world.sun.shadow.camera;
    if (c.right !== span) { c.left = c.bottom = -span; c.right = c.top = span; c.far = wide ? 420 : 190; c.updateProjectionMatrix(); }
    world.sun.target.position.copy(focus); world.sun.position.copy(focus).add(wide ? tmp.set(110, 190, 75) : tmp.set(42, 76, 30));
  }

  function tag() {
    const el = $('tag'); el.hidden = state === 'result' || state === 'garage' || state === 'edit' || test || (state === 'lobby' && tour);
    if (el.hidden) return;
    tmp.copy(world.marbles[pick].position); tmp.y += 0.85; tmp.project(camera);
    if (tmp.z > 1 || state === 'lobby' && (1 - tmp.y) / 2 * innerHeight - 8 > $('lobby').getBoundingClientRect().top) { el.hidden = true; return; } // 被選單蓋住就不顯示
    el.textContent = BALLS[pick].name; el.style.transform = `translate(${(tmp.x + 1) / 2 * innerWidth}px,${(1 - tmp.y) / 2 * innerHeight - 8}px) translate(-50%,-100%)`;
  }

  let nextBoard = 0;
  function board(force) {
    if (!force && performance.now() < nextBoard) return;
    nextBoard = performance.now() + 180;
    const r = ranking(), rowH = innerWidth <= 620 ? 26 : 32; lead = r[0];
    r.forEach((b, i) => { const el = $('board').children[b]; el.style.transform = `translateY(${i * rowH}px)`; el.className = (b === pick ? 'me' : '') + (T - dashed[b] < 0.6 ? ' rush' : ''); if (live) [...el.children[3].children].forEach((u, k) => (u.className = k < race.balls[b].dashes ? 'on' : '')); el.firstChild.textContent = i + 1; el.lastChild.textContent = race.times[b] <= T ? race.times[b].toFixed(1) : ''; });
    const s = sOf(cam === 'mine' ? pick : lead), p = track.parts.find(q => s < q.s1) || track.parts.at(-1); $('where').textContent = PART[p.kind];
  }

  /* 順暢度：每 80 格看一次中位數。太慢就先降解析度和景深，再關陰影；
     降到底也沒變快，表示是系統鎖在 30 格（省電模式），就把畫質還原並不再嘗試 */
  // 比賽中不能開關影子（全部材質會重新準備，反而卡一下），所以只把影子清空、停止更新，回大廳才真的關掉
  const touchy = matchMedia('(pointer:coarse)').matches; let last = 0, quality = touchy ? 1 : 2, slow = [], full = 0, settled = false, beat = 0;
  try { const q = localStorage.getItem('marble-quality'); if (q !== null) quality = Math.max(0, Math.min(2, +q || 0)); } catch {}
  function level(q) {
    quality = q; resize(false); try { localStorage.setItem('marble-quality', q); } catch {}
    if (!q && world.sun.shadow.map) { renderer.setRenderTarget(world.sun.shadow.map); renderer.setClearColor(0xffffff, 1); renderer.clear(); renderer.setRenderTarget(null); }
  }
  function shade() { renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = quality === 2 || quality === 1 && beat++ % 2 === 0; }
  function watch(raw) {
    if (settled || state !== 'race' || raw > 0.15 || raw <= 0 || document.hidden) { if (raw > 0.15) slow = []; return; }
    if (slow.push(raw) < 45) return;
    const mid = slow.sort((a, b) => a - b)[22]; slow = [];
    if (!full) full = mid;
    if (mid < 0.0195) return;
    // 剛好 30 格而且怎麼降都不變，才是系統鎖住的；其他情況留在最省的設定
    if (quality) level(quality - 1); else { settled = true; if (Math.abs(mid - 1 / 30) < 0.001 && Math.abs(full - 1 / 30) < 0.001) level(1); }
  }
  function loop(now) { requestAnimationFrame(loop); if (!window.marbleDebug.manual) frame(now); }
  function frame(now) {
    const raw = (now - last) / 1000 || 0, dt = Math.max(0, Math.min(0.05, raw)); last = now;
    watch(raw);
    if (state === 'race') {
      // 冠軍和你的球都到了，剩下的快轉
      const tail = T > Math.max(race.winT, race.times[pick]) + 1.8;
      if (live) drive(dt); const pace = coach(dt);
      T = Math.min(race.duration, T + dt * (tail ? Math.max(3, speed) : pace < 1 ? pace : speed));
      let n = 0; while (hitI < race.hits.length && race.hits[hitI][0] <= T) { const h = race.hits[hitI++]; if (n++ < 3) tick(h[1], h[2]); }
      while (fxI < race.fx.length && race.fx[fxI][0] <= T) { const [at, kind, i] = race.fx[fxI++]; if (kind === 'dash') { dashed[i] = at; if (i !== pick && Math.abs(sOf(i) - sOf(pick)) < 14) whoosh(0.22); } else world.kick(kind, i, at); }
      const place = race.order.indexOf(pick);
      if (!(race.said & 1) && T >= race.winT) { race.said |= 1; shout(say(`${BALLS[race.order[0]].name}衝線！`, `${BALLS[race.order[0]].name} wins!`), 2200); }
      if (!(race.said & 2) && place && T >= race.times[pick]) { race.said |= 2; shout(say(`${BALLS[pick].name}第 ${place + 1} 名`, `${BALLS[pick].name} ${ordinal(place + 1)}`), 2000); }
      board();
      if (!live && T >= race.lastT + 1) finish();
    }
    const building = state === 'edit'; world.city.visible = !building; world.scene.fog.near = building ? 260 : 90; world.scene.fog.far = building ? 1100 : 480; // 編輯時收起大樓，免得擋住軌道
    world.marbles.forEach((m, i) => (m.visible = !building && (state !== 'garage' || i === seat)));
    if (building) { world.trails.forEach(o => (o.visible = false)); world.fireworks(0); world.gears(now / 1000); world.spinners.forEach(p => (p.arm.rotation.y = p.om * now / 1000)); world.arrows.offset.y = -(now / 600) % 1; } else pose(dt);
    if (state === 'garage') { world.startBar.position.y = -1.3; world.trails.forEach(o => (o.visible = false)); world.marbles[seat].quaternion.setFromEuler(new THREE.Euler(0.25 + Math.sin(now / 2600) * 0.3, calm ? 0.6 : now / 1500, 0)); }
    $('centre').hidden = state === 'result' || !moved(); rolling(); aim(dt, now);
    if (cold && state !== 'race') { cold = false; world.sun.castShadow = quality > 0; renderer.shadowMap.needsUpdate = true; post.warm(world.scene, camera); }
    shade(); post.render(world.scene, camera); tag();
  }

  function resize(cut) {
    // 大視窗也不超過固定的像素總量
    const most = [0.75e6, 1.05e6, 1.5e6][quality]; renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75, Math.sqrt(most / (innerWidth * innerHeight)))); renderer.setSize(innerWidth, innerHeight, false); post.resize(quality);
    camera.aspect = innerWidth / innerHeight; camera.fov = baseFov = innerWidth < innerHeight ? 66 : 54; camera.updateProjectionMatrix(); if (cut !== false) snap = true;
  }

  function fillLists() {
    const order = BALLS.map((_, i) => i).sort((a, b) => (b === seat) - (a === seat)); // 自己的球排第一
    $('picks').innerHTML = order.map(i => `<button data-i="${i}">${dots(i)}<span>${BALLS[i].name}</span><em hidden></em></button>`).join('');
    $('board').innerHTML = BALLS.map((b, i) => `<div><b></b>${dots(i)}<span>${b.name}</span><s><u></u><u></u><u></u></s><em></em></div>`).join('');
    [...$('picks').children].forEach(b => (b.onclick = () => { if (guessed()) return; pick = +b.dataset.i; drawPicks(); }));
  }
  $('start').onclick = () => start(false); $('skip').onclick = () => taught('skip');
  $('again').onclick = () => { if (test) edit(which); else if (inCup()) cupNext(); else if (fixed()) playFree(); else if (which === -4) choose(-4); else { newRace(); toLobby(); } };
  $('replay').onclick = () => (test ? tryOut() : start(true));
  $('intro').onclick = cupGo;
  $('leave').onclick = () => { if (test) return edit(which);
    if (inCup()) { if (race.counted) return finish(); if (cup.i || T > 3) { if (!askT) { $('leave').textContent = say('確定退出？', 'Quit league?'); askT = setTimeout(() => { askT = 0; $('leave').textContent = say('離開', 'Leave'); }, 2600); return; } clearTimeout(askT); askT = 0; } return choose(-5); } /* 聯賽要按兩次才退出，免得誤觸 */ if (mode === 'guess' && !fixed() && !race.counted) newRace(); toLobby(); }; // 猜球看到一半離開就換一場，不能看完再改猜
  $('tracks').onclick = e => { if (e.target.id === 'fresh') return edit(freeSlot()); const b = e.target.closest('[data-track]'); if (b && (+b.dataset.track !== which || which === -4 || isDaily() && shared.day !== today())) choose(+b.dataset.track); };
  $('stakes').onclick = e => { const b = e.target.closest('[data-stake]'); if (!b || b.disabled) return; stake = +b.dataset.stake; try { localStorage.setItem('marble-stake', stake); } catch {} drawPicks(); };
  document.querySelectorAll('[data-mode]').forEach(b => (b.onclick = () => b.dataset.mode !== mode && play(b.dataset.mode)));
  $('build').onclick = () => edit(which >= 0 ? which : Math.max(0, freeSlot()));
  $('share').onclick = $('tell').onclick = share;
  addEventListener('hashchange', () => follow(location.hash));
  $('dress').onclick = garage; $('back').onclick = () => leaveGarage(false);
  $('wear').onclick = () => { const k = $('wear').dataset.buy; if (!k) return leaveGarage(true); if (mine.buy(k, trying[k])) { mine.me.look[k] = trying[k]; mine.save(); wake(); tick(1, 2); drawShop(); } };
  document.querySelectorAll('[data-tab]').forEach(b => (b.onclick = () => { tab = b.dataset.tab; $('shelf').scrollLeft = 0; drawShop(); }));
  $('shelf').onclick = e => { const b = e.target.closest('[data-skin]'); if (b) { trying[tab] = b.dataset.skin; preview(); } };
  $('try').onclick = tryOut; $('done').onclick = () => choose(which);
  $('tour').onclick = () => { tour = !tour; snap = true; $('tour').textContent = tour ? say('看球', 'View marbles') : say('看賽道', 'View track'); $('tour').setAttribute('aria-pressed', tour); };
  $('fast').onclick = e => { speed = speed === 1 ? 2 : 1; e.target.setAttribute('aria-pressed', speed === 2); };
  $('mute').onclick = e => { sound = !sound; e.target.setAttribute('aria-pressed', sound); };
  document.querySelectorAll('[data-cam]').forEach(b => (b.onclick = () => setCam(b.dataset.cam)));
  $('lang').onclick = () => { applyLang(LANG === 'zh' ? 'en' : 'zh'); world.drawSigns(); editor.relabel(); dress(); useTrack(track); toLobby(); };
  // 操控：按住左右（鍵盤方向鍵或 A、D），空白鍵或按鈕衝刺
  const held = new Set(), turn = () => steerTo((held.has('R') ? 1 : 0) - (held.has('L') ? 1 : 0));
  for (const [id, k] of [['left', 'L'], ['right', 'R']]) { $(id).onpointerdown = e => { e.preventDefault(); try { $(id).setPointerCapture(e.pointerId); } catch {} held.add(k); turn(); }; for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) $(id).addEventListener(n, () => { held.delete(k); turn(); }); }
  document.addEventListener('contextmenu', e => { if (e.target.tagName !== 'INPUT') e.preventDefault(); });
  $('dash').onpointerdown = e => { e.preventDefault(); dash(); }; $('pad').oncontextmenu = e => e.preventDefault();
  const KEYS = { arrowleft: 'L', a: 'L', arrowright: 'R', d: 'R' };
  addEventListener('keydown', e => { if (!live || state !== 'race') return; const k = KEYS[e.key.toLowerCase()]; if (k) { e.preventDefault(); held.add(k); turn(); } else if (e.key === ' ' || e.key === 'ArrowUp') { e.preventDefault(); if (!e.repeat) dash(); } });
  addEventListener('keyup', e => { const k = KEYS[e.key.toLowerCase()]; if (k) { held.delete(k); turn(); } }); addEventListener('blur', () => { held.clear(); turn(); });
  // 一指（或滑鼠）拖曳轉角度，兩指開合或滾輪縮放
  const touch = new Map(), spread = () => { const [a, b] = [...touch.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  // 手遊式搖桿：左下半邊隨處按下就是中心，左右滑多少就推多少；手指滑超過，中心跟著走
  const stick = { id: null, x0: 0 }, REACH = 44, knob = x => $('stick').style.setProperty('--x', x.toFixed(3));
  $('stick').classList.add('hint');
  function letGo() { if (stick.id === null) return; stick.id = null; $('stick').className = ''; $('stick').style.left = $('stick').style.bottom = ''; knob(0); turn(); }
  function grab(e) {
    if (!live || state !== 'race' || stick.id !== null || e.pointerType === 'mouse' || e.clientX > innerWidth * 0.58 || e.clientY < innerHeight * 0.45) return false;
    stick.id = e.pointerId; stick.x0 = e.clientX; $('stick').className = 'held'; buzz(8);
    $('stick').style.left = Math.max(6, Math.min(innerWidth - 130, e.clientX - 62)) + 'px'; $('stick').style.bottom = Math.max(12, innerHeight - e.clientY - 26) + 'px'; return true;
  }
  addEventListener('pointermove', e => {
    if (e.pointerId !== stick.id) return; const d = e.clientX - stick.x0; if (Math.abs(d) > REACH) stick.x0 = e.clientX - Math.sign(d) * REACH;
    const x = Math.max(-1, Math.min(1, d / REACH)), dead = Math.abs(x) < 0.08 ? 0 : x; knob(x); steerTo(dead);
  });
  for (const n of ['pointerup', 'pointercancel']) addEventListener(n, e => e.pointerId === stick.id && letGo());
  addEventListener('blur', letGo);
  $('view').onpointerdown = e => grab(e) || touch.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, right: e.button === 2 || e.shiftKey }); $('view').oncontextmenu = e => e.preventDefault();
  $('centre').onclick = () => { recentre(); zoom[zoomKey()] = 1; };
  addEventListener('pointermove', e => {
    const p = touch.get(e.pointerId); if (!p) return;
    const was = touch.size === 2 ? spread() : 0, dx = (e.clientX - p.x) / innerHeight, dy = (e.clientY - p.y) / innerHeight;
    if (touch.size === 2 || p.right) { const w = p.right ? 1.15 : 0.58, cap = v => Math.max(-4, Math.min(4, v)); pan.x = cap(pan.x - dx * w); pan.y = cap(pan.y + dy * w); }
    else if (touch.size === 1) { yaw -= (e.clientX - p.x) * 0.006; if (state !== 'edit') pan.pitch = Math.max(-1.3, Math.min(1.3, pan.pitch + (e.clientY - p.y) * 0.004)); else tilt = Math.max(0.12, Math.min(1.45, tilt + (e.clientY - p.y) * 0.005)); }
    p.x = e.clientX; p.y = e.clientY;
    if (was) zoomBy(was / Math.max(1, spread()));
  });
  // 編輯時點一下軌道就選那一段
  const ray = new THREE.Raycaster();
  addEventListener('pointerup', e => {
    const p = touch.get(e.pointerId); if (!p || state !== 'edit' || p.right || touch.size > 1 || Math.hypot(e.clientX - p.x0, e.clientY - p.y0) > 6) return;
    ray.setFromCamera(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2), camera);
    const h = ray.intersectObjects(world.floors, false)[0]; if (h) editor.pick(h.object.userData.part);
  });
  for (const n of ['pointerup', 'pointercancel']) addEventListener(n, e => touch.delete(e.pointerId));
  $('view').addEventListener('wheel', e => { e.preventDefault(); zoomBy(Math.exp(Math.max(-120, Math.min(120, e.deltaY * (e.deltaMode ? 30 : 1))) * 0.0015)); }, { passive: false });
  addEventListener('resize', () => { resize(); if (race) frame(last); }); // 改尺寸會清空畫面，立刻補畫一格

  const font = document.fonts ? Promise.race([Promise.all([document.fonts.load('900 160px "Noto Sans TC"', '起點終'), document.fonts.load('200px Bangers', 'BOOMKING')]), new Promise(r => setTimeout(r, 2500))]) : Promise.resolve();
  font.catch(() => {}).then(() => {
    applyLang();
    BALLS.forEach((_, i) => { art.push(paintBall(i)); badges.push(ballBadge(art[i])); });
    world = buildWorld(art, renderer, post); resize(); dress();
    editor = makeEditor({ setTrack: useTrack, mark: n => world.mark(n), editing: () => state === 'edit' });
    const broken = /^#race=/.test(location.hash); if (!follow(location.hash)) { choose(usual()); if (broken) { setHash(''); $('score').textContent = say('這個連結壞了，請朋友再傳一次。你也可以先自己玩一場。', 'This link is broken. Ask your friend for a new one, or play a race yourself.'); } } $('load').remove(); requestAnimationFrame(loop);
  });
  // 測試用：跳到指定秒數
  window.marbleDebug = {
    // 錄短片用：八顆原本的選手跑指定的賽道和場次，畫面固定大小（studio/film.js 會呼叫）
    film(code, seed, w, h) {
      window.marbleDebug.manual = true; ROSTER.forEach((b, i) => { BALLS[i] = b; world.skin(i, art[i], b.color); badges[i] = ballBadge(art[i]); }); seat = -1; live = null; useTrack(M.buildTrack(M.expand(code))); race = M.race(track, seed); close(); toLobby();
      renderer.setPixelRatio(1); renderer.setSize(w, h, false); post.resize(2); camera.aspect = w / h; camera.fov = baseFov = 62; camera.updateProjectionMatrix(); snap = true; return { race, track, badges };
    },
    betting, oddsOf, roll() { start(true); setCam('lead'); $('hud').hidden = true; }, tick: dt => { frame(last + dt * 1000); return { T, state, order: ranking(), part: (track.parts.find(q => sOf(lead) < q.s1) || track.parts.at(-1)).kind }; }, look: (c, who) => { if (who !== undefined) pick = who; setCam(c); },
    // 不靠 requestAnimationFrame 推進 n 格，回傳每格平均毫秒（含 GPU）
    step: n => { const px = new Uint8Array(4), gl = renderer.getContext(), t = performance.now(); for (let i = 0; i < n; i++) { frame(last + 1000 / 60); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); } return (performance.now() - t) / n; },
    post, mine, level, watch, renderer, seek: t => { T = t; hitI = race.hits.filter(h => h[0] <= t).length; fxI = race.fx.filter(h => h[0] <= t).length; snap = true; }, steer: steerTo, dash, live: () => live && race, race: () => race, track: () => track, use: code => { useTrack(M.buildTrack(M.expand(code))); newRace(); toLobby(); }, info: () => ({ quality, roll: rolling.last, zoom: { ...zoom }, fov: camera.fov, T, state, winT: race.winT, lastT: race.lastT, gate: race.gateOpen, draws: renderer.info.render.calls, tris: renderer.info.render.triangles }) };
}
