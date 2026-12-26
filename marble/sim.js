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
