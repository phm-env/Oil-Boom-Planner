/* Oil Boom Planner – aplikasi utama */
(function () {
  'use strict';
  const G = window.OBGeo;
  const OPT = window.OBOpt;
  const REP = window.OBReport;
  const TAU = G.TAU;
  const RAD = Math.PI / 180;
  const STORE_KEY = 'oil-boom-planner:v1';
  const AUTHOR = 'Muhammad Afifani Romadhan';
  const ORG = 'PT Pertamina Hulu Mahakam';
  const CONTACT_EMAIL = 'mk.muhammad.romadhan@pertamina.com';

  /* ================= utilitas ================= */
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const uid = () => Math.random().toString(36).slice(2, 9);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const num = (v, def) => { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : def; };
  const r3 = v => Math.round(v * 1000) / 1000;
  const NF = [0, 1, 2].map(d => new Intl.NumberFormat('id-ID', { maximumFractionDigits: d }));
  const fmt = (v, d = 1) => (Number.isFinite(v) ? NF[d].format(Math.abs(v) < 1e-9 ? 0 : v) : '–');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const COLORS = ['#f59e0b', '#ef4444', '#22c55e', '#3b82f6', '#a855f7', '#ec4899', '#14b8a6', '#f97316'];
  const SEG_COLORS = ['#f59e0b', '#3b82f6', '#22c55e', '#ef4444', '#a855f7', '#14b8a6', '#ec4899', '#eab308', '#f97316', '#06b6d4'];
  const DIRS = ['Utara', 'Timur Laut', 'Timur', 'Tenggara', 'Selatan', 'Barat Daya', 'Barat', 'Barat Laut'];
  const dirName = deg => DIRS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
  const isMobile = () => window.matchMedia('(max-width: 900px)').matches;

  function shade(hex, amt) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return hex;
    const n = parseInt(m[1], 16);
    const f = c => clamp(Math.round(amt < 0 ? c * (1 + amt) : c + (255 - c) * amt), 0, 255);
    const r = f(n >> 16), g = f((n >> 8) & 255), b = f(n & 255);
    return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
  }

  let toastTimer;
  function toast(msg, ms = 2600) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), ms);
  }

  /* ================= bentuk ================= */
  function isoDims(p) {
    let b, h, s;
    if (p.mode === 'bh') { b = p.b; h = p.h; s = Math.sqrt(h * h + b * b / 4); }
    else if (p.mode === 'sa') { s = p.s; const a = p.a * RAD; b = 2 * s * Math.sin(a / 2); h = s * Math.cos(a / 2); }
    else { b = p.b; s = p.s; h = s > b / 2 ? Math.sqrt(s * s - b * b / 4) : NaN; }
    const valid = b > 0 && h > 0 && Number.isFinite(h) && Number.isFinite(b) && (p.mode !== 'sa' || (p.a > 0 && p.a < 180));
    const apex = valid ? 2 * Math.atan((b / 2) / h) / RAD : NaN;
    return { b, h, s, apex, base: (180 - apex) / 2, valid };
  }

  function triLocal(p) {
    const { a, b, c } = p;
    if (!(a > 0 && b > 0 && c > 0) || a + b <= c || a + c <= b || b + c <= a) return null;
    const x = (b * b + c * c - a * a) / (2 * c);
    const y = -Math.sqrt(Math.max(0, b * b - x * x));
    const cx = (c + x) / 3, cy = y / 3;
    return [{ x: -cx, y: -cy }, { x: c - cx, y: -cy }, { x: x - cx, y: y - cy }];
  }

  function circleLocal(r, n = 96) {
    const out = [];
    for (let i = 0; i < n; i++) { const a = i / n * TAU; out.push({ x: r * Math.cos(a), y: r * Math.sin(a) }); }
    return out;
  }

  const F = (k, label, unit = 'm', extra = {}) => Object.assign({ k, label, unit, step: 0.5, min: 0 }, extra);

  const SHAPES = {
    rect: {
      name: 'Persegi Panjang', desc: 'Platform / deck / GTS', defName: 'Platform', defOpen: true,
      defaults: { w: 20, h: 12 },
      fields: () => [F('w', 'Panjang'), F('h', 'Lebar')],
      local: p => (p.w > 0 && p.h > 0 ? [{ x: -p.w / 2, y: -p.h / 2 }, { x: p.w / 2, y: -p.h / 2 }, { x: p.w / 2, y: p.h / 2 }, { x: -p.w / 2, y: p.h / 2 }] : null),
      summary: p => `${fmt(p.w)} × ${fmt(p.h)} m`,
      info: p => [['Keliling', 2 * (p.w + p.h), 'm'], ['Luas', p.w * p.h, 'm²'], ['Diagonal', Math.hypot(p.w, p.h), 'm']],
      invalid: 'Panjang dan lebar harus lebih dari 0.'
    },
    isosceles: {
      name: 'Segitiga Sama Kaki', desc: 'Flare / tripod', defName: 'Flare', defOpen: true,
      defaults: { mode: 'bs', b: 6, s: 8, h: 7.42, a: 44 },
      fields: p => (p.mode === 'bh' ? [F('b', 'Alas'), F('h', 'Tinggi')]
        : p.mode === 'sa' ? [F('s', 'Kaki (sisi miring)'), F('a', 'Sudut puncak', '°', { step: 1, min: 1, max: 179 })]
          : [F('b', 'Alas'), F('s', 'Kaki (sisi miring)')]),
      local: p => { const d = isoDims(p); return d.valid ? [{ x: 0, y: -2 * d.h / 3 }, { x: d.b / 2, y: d.h / 3 }, { x: -d.b / 2, y: d.h / 3 }] : null; },
      summary: p => { const d = isoDims(p); return d.valid ? `alas ${fmt(d.b)} m, kaki ${fmt(d.s)} m` : 'ukuran tidak valid'; },
      info: p => { const d = isoDims(p); return [['Alas', d.b, 'm'], ['Kaki', d.s, 'm'], ['Tinggi', d.h, 'm'], ['Sudut puncak', d.apex, '°'], ['Sudut alas', d.base, '°'], ['Keliling', d.b + 2 * d.s, 'm'], ['Luas', d.b * d.h / 2, 'm²']]; },
      invalid: 'Kaki harus lebih panjang dari setengah alas (dan sudut 1–179°).'
    },
    triangle: {
      name: 'Segitiga (3 Sisi)', desc: 'Segitiga bebas', defName: 'Area Segitiga', defOpen: true,
      defaults: { a: 10, b: 12, c: 14 },
      fields: () => [F('c', 'Sisi 1 (alas)'), F('a', 'Sisi 2 (kanan)'), F('b', 'Sisi 3 (kiri)')],
      local: triLocal,
      summary: p => `${fmt(p.c)} / ${fmt(p.a)} / ${fmt(p.b)} m`,
      info: p => {
        const { a, b, c } = p;
        const A = Math.acos(clamp((b * b + c * c - a * a) / (2 * b * c), -1, 1)) / RAD;
        const B = Math.acos(clamp((a * a + c * c - b * b) / (2 * a * c), -1, 1)) / RAD;
        const s = (a + b + c) / 2;
        return [['Sudut kiri bawah', A, '°'], ['Sudut kanan bawah', B, '°'], ['Sudut puncak', 180 - A - B, '°'], ['Keliling', a + b + c, 'm'], ['Luas', Math.sqrt(Math.max(0, s * (s - a) * (s - b) * (s - c))), 'm²']];
      },
      invalid: 'Tiga sisi tidak membentuk segitiga (jumlah 2 sisi harus > sisi lainnya).'
    },
    circle: {
      name: 'Lingkaran', desc: 'Sumur / caisson / tangki', defName: 'Sumur', defOpen: false,
      defaults: { d: 4 },
      fields: () => [F('d', 'Diameter')],
      local: p => (p.d > 0 ? circleLocal(p.d / 2) : null),
      summary: p => `Ø ${fmt(p.d)} m`,
      info: p => [['Keliling', Math.PI * p.d, 'm'], ['Luas', Math.PI * p.d * p.d / 4, 'm²']],
      invalid: 'Diameter harus lebih dari 0.'
    },
    regular: {
      name: 'Poligon Beraturan', desc: 'Jacket segi-n', defName: 'Jacket', defOpen: true,
      defaults: { n: 6, s: 8 },
      fields: () => [F('n', 'Jumlah sisi', 'sisi', { step: 1, min: 3, max: 24 }), F('s', 'Panjang sisi')],
      local: p => {
        const n = Math.round(p.n);
        if (!(n >= 3 && n <= 64 && p.s > 0)) return null;
        const R = p.s / (2 * Math.sin(Math.PI / n));
        const off = -Math.PI / 2 + (n % 2 === 0 ? Math.PI / n : 0);
        return Array.from({ length: n }, (_, i) => ({ x: R * Math.cos(off + i * TAU / n), y: R * Math.sin(off + i * TAU / n) }));
      },
      summary: p => `${Math.round(p.n)} sisi × ${fmt(p.s)} m`,
      info: p => { const n = Math.round(p.n); const R = p.s / (2 * Math.sin(Math.PI / n)); return [['Keliling', n * p.s, 'm'], ['Luas', n * p.s * p.s / (4 * Math.tan(Math.PI / n)), 'm²'], ['Jari-jari luar', R, 'm'], ['Sudut dalam', (n - 2) * 180 / n, '°']]; },
      invalid: 'Jumlah sisi 3–24 dan panjang sisi > 0.'
    },
    pile: {
      name: 'Tiang / Penghalang', desc: 'Tiang pancang, dolphin, pelampung', defName: 'Tiang', defOpen: false, defRole: 'obstacle',
      defaults: { d: 0.8 },
      fields: () => [F('d', 'Diameter', 'm', { step: 0.1, min: 0.1 })],
      local: p => (p.d > 0 ? circleLocal(p.d / 2, 32) : null),
      summary: p => `Ø ${fmt(p.d, 2)} m`,
      info: p => [['Diameter', p.d, 'm'], ['Keliling', Math.PI * p.d, 'm']],
      invalid: 'Diameter harus lebih dari 0.'
    },
    pileRow: {
      name: 'Deret Tiang', desc: 'Barisan pancang / dolphin', defName: 'Deret Tiang', defOpen: false, defRole: 'obstacle',
      defaults: { n: 5, s: 4, d: 0.8 },
      fields: () => [F('n', 'Jumlah tiang', 'buah', { step: 1, min: 2, max: 50 }), F('s', 'Jarak antar tiang'), F('d', 'Diameter tiang', 'm', { step: 0.1, min: 0.1 })],
      centers: p => { const n = Math.round(p.n); const L = (n - 1) * p.s; return Array.from({ length: n }, (_, i) => ({ x: -L / 2 + i * p.s, y: 0 })); },
      multi: p => {
        const n = Math.round(p.n);
        if (!(n >= 2 && n <= 50 && p.s > 0 && p.d > 0)) return null;
        const L = (n - 1) * p.s, r = p.d / 2;
        return Array.from({ length: n }, (_, i) => circleLocal(r, 24).map(q => ({ x: q.x - L / 2 + i * p.s, y: q.y })));
      },
      local: p => { const m = SHAPES.pileRow.multi(p); return m ? m.flat() : null; },
      summary: p => `${Math.round(p.n)} tiang @ ${fmt(p.s)} m`,
      info: p => [['Jumlah tiang', Math.round(p.n), ''], ['Jarak antar tiang', p.s, 'm'], ['Panjang deret', (Math.round(p.n) - 1) * p.s + p.d, 'm']],
      invalid: 'Jumlah tiang 2–50, jarak dan diameter > 0.'
    },
    polygon: {
      name: 'Bentuk Bebas', desc: 'Gambar titik demi titik', defName: 'Area', defOpen: true,
      defaults: { pts: [] },
      fields: () => [],
      local: p => (Array.isArray(p.pts) && p.pts.length >= 3 ? p.pts.map(q => ({ x: q.x, y: q.y })) : null),
      summary: p => `${(p.pts || []).length} titik`,
      info: p => { const pts = p.pts || []; return [['Jumlah titik', pts.length, ''], ['Keliling', G.perimeter(pts), 'm'], ['Luas', G.area(pts), 'm²']]; },
      invalid: 'Bentuk bebas minimal 3 titik.'
    }
  };

  function shapeIcon(type) {
    const st = 'fill="#cbd5e1" stroke="#334155" stroke-width="2" stroke-linejoin="round"';
    const body = {
      rect: `<rect x="5" y="10" width="30" height="20" rx="1.5" ${st}/>`,
      isosceles: `<path d="M20 5 L31 34 L9 34 Z" ${st}/>`,
      triangle: `<path d="M6 33 L34 33 L24 8 Z" ${st}/>`,
      circle: `<circle cx="20" cy="20" r="13" ${st}/>`,
      pile: `<path d="M4 30c5-3 9-3 14 0s9 3 14 0 4-2 4-2" fill="none" stroke="#38bdf8" stroke-width="2"/><circle cx="20" cy="17" r="8" fill="#334155" stroke="#0f172a" stroke-width="2"/><circle cx="20" cy="17" r="3.5" fill="#94a3b8"/>`,
      pileRow: `<path d="M2 31c5-3 9-3 14 0s9 3 14 0 6-2 8-2" fill="none" stroke="#38bdf8" stroke-width="2"/>${[7, 20, 33].map(x => `<circle cx="${x}" cy="18" r="5" fill="#334155" stroke="#0f172a" stroke-width="2"/>`).join('')}`,
      regular: `<path d="M13 8 L27 8 L34 20 L27 32 L13 32 L6 20 Z" ${st}/>`,
      polygon: `<path d="M7 12 L19 6 L33 13 L29 27 L18 23 L11 33 Z" ${st}/><circle cx="7" cy="12" r="2.4" fill="#087e8b"/><circle cx="19" cy="6" r="2.4" fill="#087e8b"/><circle cx="33" cy="13" r="2.4" fill="#087e8b"/><circle cx="29" cy="27" r="2.4" fill="#087e8b"/><circle cx="18" cy="23" r="2.4" fill="#087e8b"/><circle cx="11" cy="33" r="2.4" fill="#087e8b"/>`
    }[type];
    return `<svg viewBox="0 0 40 40" aria-hidden="true">${body}</svg>`;
  }

  const ICON = {
    trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13M9 7V4h6v3"/></svg>',
    copy: '<svg viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a1 1 0 0 1 1-1h10"/></svg>',
    play: '<svg viewBox="0 0 24 24"><path d="M7 4l13 8-13 8z"/></svg>',
    pause: '<svg viewBox="0 0 24 24"><path d="M7 4h4v16H7zM14 4h4v16h-4z"/></svg>'
  };

  function localPts(o) { const S = SHAPES[o.type]; return S ? S.local(o.p) : null; }
  const isObstacle = o => o.role === 'obstacle';
  function xform(o, L) {
    const c = Math.cos(o.rot * RAD), s = Math.sin(o.rot * RAD);
    return L.map(q => ({ x: o.x + q.x * c - q.y * s, y: o.y + q.x * s + q.y * c }));
  }
  /** Daftar poligon dunia untuk objek (deret tiang = banyak lingkaran). */
  function worldPolys(o) {
    const S = SHAPES[o.type];
    if (S && S.multi) { const m = S.multi(o.p); return m ? m.map(L => xform(o, L)) : null; }
    const w = worldPts(o);
    return w ? [w] : null;
  }
  function worldPts(o) {
    const L = localPts(o);
    if (!L) return null;
    const c = Math.cos(o.rot * RAD), s = Math.sin(o.rot * RAD);
    return L.map(q => ({ x: o.x + q.x * c - q.y * s, y: o.y + q.x * s + q.y * c }));
  }
  function toLocal(o, w) {
    const c = Math.cos(-o.rot * RAD), s = Math.sin(-o.rot * RAD);
    const dx = w.x - o.x, dy = w.y - o.y;
    return { x: r3(dx * c - dy * s), y: r3(dx * s + dy * c) };
  }

  /* ================= state ================= */
  function makeObj(type, over = {}) {
    const S = SHAPES[type];
    return Object.assign({ id: uid(), type, name: S.defName, x: 0, y: 0, rot: 0, open: S.defOpen, role: S.defRole || 'area' }, over, { p: Object.assign(JSON.parse(JSON.stringify(S.defaults)), over.p || {}) });
  }
  function defaultStock() {
    return [
      { id: uid(), name: 'Oil Boom 15 m', len: 15, qty: 2, use: 2, color: COLORS[0] },
      { id: uid(), name: 'Oil Boom 25 m', len: 25, qty: 3, use: 0, color: COLORS[1] }
    ];
  }
  function defaultState() {
    return {
      v: 2, title: 'Rencana Oil Boom – Flare', author: '', notes: '',
      clearance: 2, slack: 10, joinLoss: 0, layers: 1, layerGap: 3,
      mode: 'auto', objective: 'excess',
      ends: 'closed', startPos: 0, endPos: 50, startTie: 'anchor', endTie: 'structure',
      anchors: [33.3, 66.7], anchorSpacing: 10,
      waveH: 0.8, current: 30, waveDir: 45,
      excessView: 'slack', colorMode: 'segment', boomStretch: false,
      objects: [makeObj('isosceles', { name: 'Flare', p: { mode: 'bs', b: 6, s: 8 } })],
      stock: defaultStock()
    };
  }

  const EXAMPLES = {
    flare: {
      label: 'Flare (segitiga sama kaki)',
      title: 'Contoh – Flare segitiga sama kaki', clearance: 2, slack: 10, anchors: [33.3, 66.7],
      objects: [{ type: 'isosceles', name: 'Flare', p: { mode: 'bs', b: 6, s: 8 } }]
    },
    wellhead: {
      label: 'Wellhead platform + jembatan + flare',
      title: 'Contoh – Wellhead Platform + Flare', clearance: 3, slack: 10, anchors: [12.5, 25, 37.5, 50, 62.5, 75, 87.5],
      objects: [
        { type: 'rect', name: 'Wellhead Platform', x: 0, y: 0, p: { w: 24, h: 16 } },
        { type: 'rect', name: 'Jembatan', x: 0, y: -15, p: { w: 2.5, h: 14 } },
        { type: 'isosceles', name: 'Flare', x: 0, y: -24.8, p: { mode: 'bs', b: 7, s: 9 } }
      ]
    },
    swamp: {
      label: 'Wellhead swamp + deret tiang pancang',
      title: 'Contoh – Wellhead swamp dengan tiang pancang', clearance: 3, slack: 10, anchors: [25, 50, 75],
      objects: [
        { type: 'rect', name: 'Wellhead (rangka)', x: 0, y: 0, p: { w: 14, h: 10 }, open: true },
        { type: 'pileRow', name: 'Deret tiang pancang', x: 10, y: 0, rot: 90, p: { n: 4, s: 4, d: 0.8 }, role: 'obstacle' },
        { type: 'pile', name: 'Dolphin', x: -4, y: -8, p: { d: 1.2 }, role: 'obstacle' }
      ]
    },
    well: {
      label: 'Sumur / well tunggal (lingkaran)',
      title: 'Contoh – Sumur tunggal', clearance: 3, slack: 10, anchors: [25, 50, 75],
      objects: [{ type: 'circle', name: 'Well', p: { d: 3 } }]
    },
    gts: {
      label: 'GTS + tangki',
      title: 'Contoh – GTS dengan tangki', clearance: 3, slack: 15, anchors: [20, 40, 60, 80],
      objects: [
        { type: 'rect', name: 'GTS', x: 0, y: 0, p: { w: 18, h: 10 } },
        { type: 'circle', name: 'Tangki', x: 14, y: 0, p: { d: 6 } }
      ]
    },
    jacket: {
      label: 'Jacket segi enam',
      title: 'Contoh – Jacket segi enam', clearance: 3, slack: 10, anchors: [25, 50, 75],
      objects: [{ type: 'regular', name: 'Jacket', p: { n: 6, s: 8 } }]
    }
  };

  function sanitizeParams(type, p) {
    const S = SHAPES[type];
    const out = JSON.parse(JSON.stringify(S.defaults));
    if (!p || typeof p !== 'object') return out;
    for (const k of Object.keys(out)) {
      if (k === 'pts') {
        out.pts = Array.isArray(p.pts) ? p.pts.filter(q => q && Number.isFinite(+q.x) && Number.isFinite(+q.y)).slice(0, 200).map(q => ({ x: +q.x, y: +q.y })) : [];
      } else if (k === 'mode') {
        out.mode = ['bs', 'bh', 'sa'].includes(p.mode) ? p.mode : 'bs';
      } else {
        out[k] = num(p[k], out[k]);
      }
    }
    if (type === 'isosceles') { const d = isoDims(out); if (d.valid) Object.assign(out, { b: r3(d.b), s: r3(d.s), h: r3(d.h), a: r3(d.apex) }); }
    return out;
  }

  function sanitize(s) {
    const d = defaultState();
    if (!s || typeof s !== 'object') return d;
    const str = (v, def, n) => (typeof v === 'string' ? v.slice(0, n) : def);
    const out = {
      v: 2,
      title: str(s.title, d.title, 120), author: str(s.author, '', 80), notes: str(s.notes, '', 600),
      clearance: clamp(num(s.clearance, d.clearance), 0, 500),
      slack: clamp(num(s.slack, d.slack), 0, 300),
      joinLoss: clamp(num(s.joinLoss, 0), 0, 20),
      layers: Math.round(clamp(num(s.layers, 1), 1, 3)),
      layerGap: clamp(num(s.layerGap, 3), 0.5, 50),
      mode: s.mode === 'manual' ? 'manual' : 'auto',
      objective: s.objective === 'pieces' ? 'pieces' : 'excess',
      ends: s.ends === 'open' ? 'open' : 'closed',
      startPos: clamp(num(s.startPos, 0), 0, 100),
      endPos: clamp(num(s.endPos, 50), 0, 100),
      startTie: s.startTie === 'structure' ? 'structure' : 'anchor',
      endTie: s.endTie === 'anchor' ? 'anchor' : 'structure',
      anchors: Array.isArray(s.anchors) ? s.anchors.map(a => num(a, NaN)).filter(Number.isFinite).map(a => clamp(a, 0, 100)).slice(0, 200) : (s.v === 2 ? [] : d.anchors),
      anchorSpacing: clamp(num(s.anchorSpacing, 10), 1, 500),
      waveH: clamp(num(s.waveH, 0.8), 0, 5),
      current: clamp(num(s.current, 30), 0, 100),
      waveDir: clamp(num(s.waveDir, 45), 0, 360),
      excessView: ['slack', 'expand', 'overlap'].includes(s.excessView) ? s.excessView : 'slack',
      colorMode: s.colorMode === 'type' ? 'type' : 'segment',
      boomStretch: s.boomStretch === true,
      objects: [], stock: []
    };
    if (Array.isArray(s.objects)) {
      out.objects = s.objects.filter(o => o && SHAPES[o.type]).slice(0, 100).map(o => ({
        id: String(o.id || uid()).slice(0, 20), type: o.type,
        name: String(o.name ?? SHAPES[o.type].defName).slice(0, 60),
        x: num(o.x, 0), y: num(o.y, 0), rot: num(o.rot, 0),
        open: typeof o.open === 'boolean' ? o.open : SHAPES[o.type].defOpen,
        role: o.role === 'obstacle' || o.role === 'area' ? o.role : (SHAPES[o.type].defRole || 'area'),
        p: sanitizeParams(o.type, o.p)
      }));
    } else out.objects = d.objects;
    if (Array.isArray(s.stock)) {
      out.stock = s.stock.filter(t => t && typeof t === 'object').slice(0, 30).map((t, i) => ({
        id: String(t.id || uid()).slice(0, 20),
        name: String(t.name ?? `Oil Boom ${t.len} m`).slice(0, 60),
        len: clamp(num(t.len, 15), 0.1, 1000),
        qty: Math.round(clamp(num(t.qty, 0), 0, 10000)),
        use: Math.round(clamp(num(t.use, 0), 0, 10000)),
        color: /^#[0-9a-f]{6}$/i.test(t.color) ? t.color : COLORS[i % COLORS.length]
      }));
    } else out.stock = d.stock;
    return out;
  }

  function loadInitial() {
    const m = /[#&]p=([^&]+)/.exec(location.hash);
    if (m) {
      try {
        const s = sanitize(decodeShare(m[1]));
        history.replaceState(null, '', location.pathname + location.search);
        setTimeout(() => toast('Rencana dari link berhasil dibuka'), 400);
        return s;
      } catch (e) { setTimeout(() => toast('Link rencana tidak valid'), 400); }
    }
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) return sanitize(JSON.parse(raw));
    } catch (e) { /* abaikan */ }
    return defaultState();
  }

  let state = loadInitial();
  const ui = {
    sel: state.objects[0] ? state.objects[0].id : null,
    tab: 'area',
    view: { cx: 0, cy: 0, scale: 8 },
    W: 800, H: 600,
    drawing: null, hover: null,
    anim: null, waveOn: false, snap: true,
    R: null, lastAutoCounts: null
  };

  /* ================= riwayat & simpan ================= */
  const hist = { stack: [], idx: -1 };
  let commitTimer = null;
  function commit() {
    clearTimeout(commitTimer); commitTimer = null;
    const snap = JSON.stringify(state);
    if (hist.stack[hist.idx] !== snap) {
      hist.stack = hist.stack.slice(0, hist.idx + 1);
      hist.stack.push(snap);
      if (hist.stack.length > 80) hist.stack.shift();
      hist.idx = hist.stack.length - 1;
    }
    try { localStorage.setItem(STORE_KEY, snap); } catch (e) { /* penuh / privat */ }
    updateUndoButtons();
  }
  function changed() {
    invalidate();
    clearTimeout(commitTimer);
    commitTimer = setTimeout(commit, 450);
  }
  function restore(snap) {
    state = sanitize(JSON.parse(snap));
    ui.anim = null;
    if (!state.objects.find(o => o.id === ui.sel)) ui.sel = null;
    try { localStorage.setItem(STORE_KEY, snap); } catch (e) { /* */ }
    renderPanels();
    updateUndoButtons();
  }
  function undo() {
    if (commitTimer) commit();
    if (hist.idx > 0) { hist.idx--; restore(hist.stack[hist.idx]); toast('Diurungkan'); }
  }
  function redo() {
    if (commitTimer) commit();
    if (hist.idx < hist.stack.length - 1) { hist.idx++; restore(hist.stack[hist.idx]); toast('Diulangi'); }
  }
  function updateUndoButtons() {
    const u = $('[data-tool=undo]'), r = $('[data-tool=redo]');
    if (u) u.disabled = hist.idx <= 0;
    if (r) r.disabled = hist.idx >= hist.stack.length - 1;
  }

  /* ================= perhitungan ================= */
  const relOf = (pct, T) => { let r = ((pct - state.startPos) / 100) % 1; if (r < 0) r += 1; return r * T; };

  function compute() {
    const items = state.objects.map(o => ({ o, polys: worldPolys(o) }));
    const valid = items.filter(x => x.polys);
    const invalid = items.filter(x => !x.polys).map(x => x.o);
    const areas = valid.filter(x => !isObstacle(x.o));
    const obstacles = valid.filter(x => isObstacle(x.o));
    if (!areas.length) return { empty: true, invalid, onlyObstacles: obstacles.length > 0 };

    const areaPolys = areas.flatMap(x => x.polys);
    const obstaclePolys = obstacles.flatMap(x => x.polys);
    const polys = areaPolys.concat(obstaclePolys); // titik ikat tali ke struktur / tiang
    const solidPolys = areas.filter(x => !x.o.open).flatMap(x => x.polys).concat(obstaclePolys);
    const obstCircles = [];
    obstacles.forEach(({ o }) => {
      const r = o.p.d / 2 + OBST_MARGIN;
      if (o.type === 'pile') obstCircles.push({ x: o.x, y: o.y, r });
      else if (o.type === 'pileRow') xform(o, SHAPES.pileRow.centers(o.p)).forEach(c => obstCircles.push({ x: c.x, y: c.y, r }));
    });
    const hull = G.convexHull(areaPolys.flat());
    const hullP = G.perimeter(hull);
    const sl = state.slack / 100;
    const loss = state.joinLoss;
    const types = state.stock.map(t => ({ eff: Math.max(0, t.len - loss), qty: t.qty }));
    const shared = { invalid, polys, solidPolys, obstCircles, hullC: G.centroid(hull), hull, hullP };

    // lintasan & kebutuhan tiap lapis (lapis 1 paling dalam)
    const nL = clamp(Math.round(state.layers || 1), 1, 3);
    const defs = [];
    for (let li = 0; li < nL; li++) {
      const d = state.clearance + li * state.layerGap;
      const ringD = G.densify(G.buildRing(hull, d));
      const T = ringD.total;
      let covLen = T;
      if (state.ends === 'open') {
        let e = ((state.endPos - state.startPos) / 100) % 1;
        if (e < 0) e += 1;
        if (e > 0.005) covLen = e * T;
      }
      const open = state.ends === 'open' && covLen < T - 1e-9;
      const P = open ? covLen : hullP + TAU * d;
      defs.push({ li, d, ringD, T, covLen, open, P, req: P * (1 + sl) });
    }

    // bagi stok ke tiap lapis (satu segmen tidak bisa dipakai di dua lapis)
    const K = state.stock.length;
    const countsL = defs.map(() => new Array(K).fill(0));
    let feasible = true;
    if (state.mode === 'auto') {
      const remain = state.stock.map(t => t.qty);
      defs.forEach((D, li) => {
        const r = OPT.optimize(types.map((t, i) => ({ eff: t.eff, qty: remain[i] })), D.req, state.objective);
        if (!r.feasible) feasible = false;
        r.counts.forEach((c, i) => { countsL[li][i] = c; remain[i] -= c; });
      });
      ui.lastAutoCounts = state.stock.map((_, i) => countsL.reduce((a, c) => a + c[i], 0));
    } else {
      const pool = state.stock.map(t => clamp(Math.round(t.use), 0, t.qty));
      defs.forEach((D, li) => {
        if (li === nL - 1) { pool.forEach((c, i) => { countsL[li][i] = c; pool[i] = 0; }); return; }
        // ambil kombinasi paling pas dari segmen yang dipilih user, sisanya untuk lapis berikutnya
        const r = OPT.optimize(types.map((t, i) => ({ eff: t.eff, qty: pool[i] })), D.req, 'excess');
        r.counts.forEach((c, i) => { countsL[li][i] = c; pool[i] -= c; });
      });
    }

    let segOffset = 0;
    const layers = defs.map((D, li) => { const L = buildLayer(shared, D, countsL[li], sl, loss, segOffset); segOffset += L.nSeg; return L; });
    // lanjutkan simulasi yang sedang berjalan (mis. saat slider ombak digeser) agar boom tidak melompat ke posisi diam
    const prevLayers = ui.R && !ui.R.empty && ui.R.layers ? ui.R.layers : null;
    if (prevLayers) layers.forEach((L, li) => {
      const o = prevLayers[li];
      if (o && o._sim && o.boom.samples.length === L.boom.samples.length) L._sim = Object.assign({}, o._sim, { chains: ropeChains(L), buf: null });
    });
    const sum = f => layers.reduce((a, L) => a + f(L), 0);
    const reqTot = sum(L => L.req), effTot = sum(L => L.effTotal);
    const counts = state.stock.map((_, i) => countsL.reduce((a, c) => a + c[i], 0));
    const perType = state.stock.map((t, i) => {
      const eff = types[i].eff;
      const need = eff > 0 ? defs.reduce((a, D) => a + Math.ceil(D.req / eff - 1e-9), 0) : Infinity;
      return { t, eff, need, ok: need <= t.qty };
    });
    // objek ringkasan: field lapis 1 + total semua lapis
    return Object.assign({}, layers[0], {
      layers, nLayers: nL, req: reqTot, effTotal: effTot, total: sum(L => L.total), nSeg: sum(L => L.nSeg),
      joints: sum(L => L.joints), ok: layers.every(L => L.ok), surplus: effTot - reqTot, counts, perType, feasible,
      slackLen: sum(L => L.req - L.P), roundLen: sum(L => Math.max(0, L.effTotal - L.req))
    });
  }

  function buildLayer(shared, D, counts, sl, loss, segOffset) {
    const { li, d, ringD, T, covLen, open, P, req } = D;
    const hullP = shared.hullP;
    const segs = [];
    state.stock.forEach((t, i) => {
      for (let k = 0; k < counts[i]; k++) segs.push({ t, idx: i, len: t.len, eff: Math.max(0, t.len - loss) });
    });
    let acc = 0;
    segs.forEach(sg => { sg.m0 = acc; acc += sg.eff; sg.m1 = acc; });
    const total = segs.reduce((a, s) => a + s.len, 0);
    const effTotal = acc;
    const nSeg = segs.length;
    const ok = nSeg > 0 && effTotal >= req - 1e-6;
    const surplus = effTotal - req;

    // tata letak boom di atas lintasan
    let mode, Lr, Mmain = effTotal, w0 = 0, tailLen = 0, dRing = d;
    if (!ok) { mode = 'short'; Lr = Math.min(covLen, effTotal / (1 + sl)); }
    else if (!open && state.excessView === 'expand') { mode = 'expand'; dRing = Math.max(d, (effTotal / (1 + sl) - hullP) / TAU); w0 = dRing - d; Lr = covLen; }
    else if (!open && state.excessView === 'overlap') { mode = 'overlap'; Lr = covLen; Mmain = Math.min(effTotal, req); tailLen = effTotal - Mmain; }
    else { mode = 'slack'; Lr = covLen; }

    const v0 = (state.startPos / 100) * T;
    const mids = state.anchors.map((a, idx) => ({ idx, rel: relOf(a, T) })).sort((a, b) => a.rel - b.rel);
    mids.forEach((m, k) => { m.num = k + 1; m.inCov = m.rel > 0.05 && m.rel < covLen - 0.05; });
    const pinMids = mids.filter(m => m.inCov && m.rel < Lr - 0.05);
    const pinsRel = [0, ...pinMids.map(m => m.rel), Lr];
    const pinNames = ['A – Ujung awal', ...pinMids.map(m => `P${m.num} – Pasak ${m.num}`), !ok ? 'Ujung boom (kurang)' : open ? 'B – Ujung akhir' : 'A – Ujung awal'];
    const lay = { v0, covLen, Lr, Mmain, w0, tailLen, pinsRel, freeEnd: !ok };

    const R = Object.assign({}, shared, {
      empty: false, li, segOffset, d, P, req, counts, open, T,
      segs, total, effTotal, nSeg, ok, surplus, mode, dRing, ringD, lay, mids,
      joints: ok && !open ? nSeg : Math.max(0, nSeg - 1),
      longest: longestEdge(shared.hull), tailGap: Math.max(0.8, Math.min(2, P * 0.015))
    });
    R.boom = Lr > 0.01 && effTotal > 0 && T > 0 ? buildBoom(R, pinNames) : { spans: [], samples: [] };
    R.staticPos = boomPositions(R, null);
    R.pins = [{ kind: 'start', rel: 0, tie: state.startTie, label: 'A' }]
      .concat(mids.map(m => ({ kind: 'mid', idx: m.idx, rel: m.rel, num: m.num, inCov: m.inCov, tie: 'anchor', label: String(m.num) })));
    if (open) R.pins.push({ kind: 'end', rel: covLen, tie: state.endTie, label: 'B' });
    return R;
  }

  function longestEdge(h) {
    if (h.length < 2) return null;
    let best = null, bl = -1;
    const n = h.length === 2 ? 1 : h.length;
    for (let i = 0; i < n; i++) {
      const a = h[i], b = h[(i + 1) % h.length];
      const L = G.dist(a, b);
      if (L > bl) { bl = L; best = { a, b, L }; }
    }
    return best;
  }

  /* ---------- model boom: lengkung kendur antar titik tambat ---------- */
  function envF(u, free) {
    const x = free ? Math.sin(Math.PI * u / 2) : Math.sin(Math.PI * u);
    return x <= 0 ? 0 : Math.pow(x, 0.8);
  }

  /** Titik di lintasan + normal keluar yang dihaluskan (agar boom tidak patah di sudut tajam). */
  function ringSample(D, v, win) {
    const q = G.pointAt(D, v);
    let nx = 0, ny = 0;
    for (let k = -4; k <= 4; k++) {
      const a = k === 0 ? q.ang : G.pointAt(D, v + k * win / 4).ang;
      const wgt = 5 - Math.abs(k);
      nx += Math.sin(a) * wgt; ny += -Math.cos(a) * wgt;
    }
    const l = Math.hypot(nx, ny) || 1;
    return { p: { x: q.x, y: q.y }, n: { x: nx / l, y: ny / l } };
  }

  /**
   * Rentang gerak boom [lo, hi] (m, searah normal keluar) di titik p.
   * Struktur padat & tiang/penghalang tidak bisa ditembus. Sisi boom terhadap tiap
   * penghalang dikunci dari posisi diamnya (ref), sehingga ombak/arus sebesar apa pun
   * hanya bisa menekan boom ke permukaan penghalang, tidak bisa menembus ke sisi lain.
   */
  const OBST_MARGIN = 0.35; // jarak bebas boom dari permukaan penghalang (≈ setengah lebar boom)
  function sampleLimits(R, p, n, ref = 0) {
    let lo = -(0.6 * G.dist(p, R.hullC) + 0.5 * R.d), hi = Infinity;
    const margin = OBST_MARGIN;
    for (const poly of R.solidPolys) {
      const ts = [];
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length];
        const ex = b.x - a.x, ey = b.y - a.y;
        const den = n.x * ey - n.y * ex;
        if (Math.abs(den) < 1e-12) continue;
        const qx = a.x - p.x, qy = a.y - p.y;
        const t = (qx * ey - qy * ex) / den;
        const u = (qx * n.y - qy * n.x) / den;
        if (u >= 0 && u < 1) ts.push(t);
      }
      if (ts.length < 2) continue;
      ts.sort((x, y) => x - y);
      for (let k = 0; k + 1 < ts.length; k += 2) {
        const t1 = ts[k] - margin, t2 = ts[k + 1] + margin;
        if (t1 > ref) hi = Math.min(hi, t1);        // penghalang di sisi luar boom
        else if (t2 < ref) lo = Math.max(lo, t2);   // penghalang di sisi dalam boom
        else if (ref - t1 < t2 - ref) hi = Math.min(hi, t1); // tepat di jalur: boom menempel sisi terdekat
        else lo = Math.max(lo, t2);
      }
    }
    if (lo > hi) hi = lo;
    return { lo, hi };
  }

  function buildBoom(R, pinNames) {
    const D = R.ringD;
    const { v0, covLen, Lr, Mmain, w0, tailLen, pinsRel, freeEnd } = R.lay;
    const spans = [], samples = [];
    const step = Math.max(0.35, (Lr + tailLen) / 700);
    for (let i = 0; i < pinsRel.length - 1; i++) {
      const a = pinsRel[i], b = pinsRel[i + 1], L = b - a;
      if (L <= 1e-6) continue;
      const isFree = freeEnd && i === pinsRel.length - 2;
      const N = clamp(Math.ceil(L / step), 12, 600);
      const base = [];
      const win = clamp(L * 0.18, 0.6, 5);
      for (let j = 0; j <= N; j++) {
        const u = j / N;
        const rs = ringSample(D, v0 + a + u * L, win);
        base.push({ u, p: rs.p, n: rs.n, f: envF(u, isFree) });
      }
      const boomLen = Mmain * L / Lr;
      const lenAt = h => {
        let s = 0, px = 0, py = 0;
        for (let j = 0; j <= N; j++) {
          const bs = base[j], w = w0 + h * bs.f;
          const x = bs.p.x + bs.n.x * w, y = bs.p.y + bs.n.y * w;
          if (j) s += Math.hypot(x - px, y - py);
          px = x; py = y;
        }
        return s;
      };
      let h = 0;
      if (lenAt(0) < boomLen - 1e-6) {
        let lo = 0, hi = Math.max(0.5, L * 0.5), g = 0;
        while (lenAt(hi) < boomLen && g++ < 30) hi *= 2;
        for (let it = 0; it < 40; it++) { const mid = (lo + hi) / 2; if (lenAt(mid) < boomLen) lo = mid; else hi = mid; }
        h = (lo + hi) / 2;
      }
      const span = { i: spans.length, a, b, L, boomLen, mStart: Mmain * a / Lr, h, nMid: base[Math.floor(N / 2)].n, free: isFree, from: pinNames[i], to: pinNames[i + 1] };
      spans.push(span);
      base.forEach((bs, j) => {
        if (j === 0 && samples.length) return;
        samples.push(Object.assign({ m: span.mStart + bs.u * boomLen, p: bs.p, n: bs.n, f: bs.f, span: span.i, extra: 0 }, sampleLimits(R, bs.p, bs.n, w0 + h * bs.f)));
      });
    }
    // ekor "ujung ditumpuk": tetap menyambung, bergeser keluar secara halus
    if (tailLen > 1e-6 && spans.length) {
      const gap = R.tailGap, ramp = Math.min(4, tailLen * 0.6);
      const N = clamp(Math.ceil(tailLen / step), 8, 1500);
      for (let j = 1; j <= N; j++) {
        const t = j / N * tailLen;
        const v = t % covLen;
        const sp = spans.find(s => v >= s.a && v <= s.b) || spans[0];
        const rs = ringSample(D, v0 + v, clamp(sp.L * 0.18, 0.6, 5));
        const u = clamp((v - sp.a) / sp.L, 0, 1);
        const sm = clamp(t / ramp, 0, 1), e = sm * sm * (3 - 2 * sm);
        samples.push(Object.assign({ m: Mmain + t, p: rs.p, n: rs.n, f: envF(u, sp.free), span: sp.i, extra: gap * e, tail: true }, sampleLimits(R, rs.p, rs.n, w0 + gap * e + envF(u, sp.free) * sp.h)));
      }
    }
    return { spans, samples };
  }

  function waveParams() {
    const th = state.waveDir * RAD;
    return {
      tr: { x: -Math.sin(th), y: Math.cos(th) }, // arah rambat (dari arah datang)
      c: state.current / 100, H: state.waveH,
      k: TAU / 18, om: TAU / 5
    };
  }
  const swayAmp = (sp, H) => H * 0.8 * clamp(sp.L / 10, 0.2, 3);
  /** Dorongan arus maksimum pada bentang (m): makin panjang bentang & kuat arus, makin jauh boom terdorong. */
  const curPush = (sp, c) => c * clamp(sp.L * 0.3, 0.5, 14);

  /** Posisi titik-titik boom; t = detik (simulasi ombak) atau null (diam). */
  /** Posisi boom. Default: panjang boom tetap (tidak elastis). Opsi lama: boleh molor. */
  function boomPositions(R, t) {
    if (t == null) return boomPositionsFixed(R, null);
    if (state.boomStretch) return boomPositionsElastic(R, t);
    return boomPositionsRope(R, t);
  }

  /* ---------- simulasi tali: inersia + panjang ruas tetap ---------- */
  const SIM_TAU = 0.45; // detik: seberapa cepat boom mengejar dorongan ombak/arus (makin besar makin "berat")
  const SIM_VMAX = 3;    // m/detik: batas kecepatan gerak boom (mencegah lompatan antar frame)
  const SIM_BEND = 0.8;  // kekakuan lentur boom (0 = lemas seperti tali, 1 = sangat kaku)

  /** Rantai yang dijaga panjangnya: tiap bentang (ujung tertambat) dan ujung bebas / ekor tumpukan. */
  function ropeChains(R) {
    const B = R.boom, S = B.samples, chains = [];
    let i = 0;
    while (i < S.length) {
      const tail = !!S[i].tail, span = S[i].span;
      let j = i;
      while (j + 1 < S.length && !!S[j + 1].tail === tail && S[j + 1].span === span) j++;
      const a = i > 0 ? i - 1 : i;
      const sp = B.spans[span];
      chains.push({ a, b: j, fixedEnd: !tail && sp && !sp.free });
      i = j + 1;
    }
    return chains;
  }

  function pushOutSolids(R, X, Y, N) {
    const polys = R.solidPolys;
    if (!polys || !polys.length) return;
    const margin = OBST_MARGIN;
    for (const poly of polys) {
      let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
      for (const q of poly) { if (q.x < minx) minx = q.x; if (q.x > maxx) maxx = q.x; if (q.y < miny) miny = q.y; if (q.y > maxy) maxy = q.y; }
      for (let i = 0; i < N; i++) {
        const x = X[i], y = Y[i];
        if (x < minx - margin || x > maxx + margin || y < miny - margin || y > maxy + margin) continue;
        let inside = false, best = Infinity, bx = 0, by = 0;
        for (let k = 0, m = poly.length - 1; k < poly.length; m = k++) {
          const a = poly[m], b = poly[k];
          if ((b.y > y) !== (a.y > y) && x < (a.x - b.x) * (y - b.y) / (a.y - b.y) + b.x) inside = !inside;
          const dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy;
          const u = L2 ? clamp(((x - a.x) * dx + (y - a.y) * dy) / L2, 0, 1) : 0;
          const qx = a.x + dx * u, qy = a.y + dy * u, d = Math.hypot(x - qx, y - qy);
          if (d < best) { best = d; bx = qx; by = qy; }
        }
        if (!inside && best >= margin) continue;
        let nx = x - bx, ny = y - by, nl = Math.hypot(nx, ny);
        if (nl < 1e-9) continue;
        nx /= nl; ny /= nl;
        if (inside) { nx = -nx; ny = -ny; }
        X[i] = bx + nx * margin; Y[i] = by + ny * margin;
      }
    }
  }

  /** Proyeksikan rantai a..b agar setiap ruas kembali ke panjang aslinya dengan perubahan posisi sekecil mungkin. */
  function projectChain(S, X, Y, a, b, rest, fixedEnd, sim) {
    X[a] = rest[a].x; Y[a] = rest[a].y;
    if (fixedEnd) { X[b] = rest[b].x; Y[b] = rest[b].y; }
    const M = b - a; // jumlah ruas
    if (M < 1) return;
    const buf = sim.buf && sim.buf.n >= M + 2 ? sim.buf : (sim.buf = {
      n: M + 2, nx: new Float64Array(M + 2), ny: new Float64Array(M + 2), C: new Float64Array(M + 2),
      dg: new Float64Array(M + 2), lo: new Float64Array(M + 2), up: new Float64Array(M + 2), lam: new Float64Array(M + 2), cp: new Float64Array(M + 2)
    });
    const { nx, ny, C, dg, lo, up, lam, cp } = buf;
    const wInv = j => (j === a || (fixedEnd && j === b) ? 0 : 1);
    for (let it = 0; it < 10; it++) {
      let maxErr = 0;
      for (let k = 1; k <= M; k++) {
        const i = a + k;
        const dx = X[i] - X[i - 1], dy = Y[i] - Y[i - 1];
        let d = Math.hypot(dx, dy);
        if (d < 1e-9) { nx[k] = S[i].n.y; ny[k] = -S[i].n.x; d = 0; }
        else { nx[k] = dx / d; ny[k] = dy / d; }
        C[k] = d - (S[i].m - S[i - 1].m);
        maxErr = Math.max(maxErr, Math.abs(C[k]));
      }
      if (maxErr < 1e-5) break;
      // (J W Jᵀ) λ = -C  → tridiagonal
      for (let k = 1; k <= M; k++) {
        const i = a + k;
        dg[k] = wInv(i) + wInv(i - 1) + 1e-9;
        lo[k] = k > 1 ? -wInv(i - 1) * (nx[k - 1] * nx[k] + ny[k - 1] * ny[k]) : 0;
        up[k] = k < M ? -wInv(i) * (nx[k] * nx[k + 1] + ny[k] * ny[k + 1]) : 0;
      }
      // algoritma Thomas
      cp[1] = up[1] / dg[1]; lam[1] = -C[1] / dg[1];
      for (let k = 2; k <= M; k++) {
        const den = dg[k] - lo[k] * cp[k - 1];
        cp[k] = up[k] / den;
        lam[k] = (-C[k] - lo[k] * lam[k - 1]) / den;
      }
      for (let k = M - 1; k >= 1; k--) lam[k] -= cp[k] * lam[k + 1];
      // Δp_j = w_j (λ_j n_j − λ_{j+1} n_{j+1})
      for (let k = 0; k <= M; k++) {
        const j = a + k, w = wInv(j);
        if (!w) continue;
        let gx = 0, gy = 0;
        if (k >= 1) { gx += lam[k] * nx[k]; gy += lam[k] * ny[k]; }
        if (k + 1 <= M) { gx -= lam[k + 1] * nx[k + 1]; gy -= lam[k + 1] * ny[k + 1]; }
        X[j] += w * gx; Y[j] += w * gy;
      }
    }
  }

  function boomPositionsRope(R, t) {
    const B = R.boom, S = B.samples, N = S.length;
    if (!N) return [];
    let sim = R._sim;
    if (!sim || t < sim.t - 1e-9 || t - sim.t > 3) {
      const st = R.staticPos;
      sim = R._sim = { t, X: Float64Array.from(st, p => p.x), Y: Float64Array.from(st, p => p.y), chains: ropeChains(R) };
    }
    const dt = Math.min(0.1, Math.max(0, t - sim.t));
    sim.t = t;
    const X = sim.X, Y = sim.Y, rest = R.staticPos;
    const PX = Float64Array.from(X), PY = Float64Array.from(Y); // posisi frame sebelumnya
    // bentuk yang "diinginkan" ombak & arus saat ini: seluruh boom terdorong SEARAH arus/ombak
    // (bukan tegak lurus lintasan, yang membuat garis terlipat di sudut). Makin jauh dari titik tambat makin besar.
    // Karena panjang boom tetap, boom hanya bisa bergerak sejauh kelonggaran yang ada.
    const wp = waveParams();
    const B2 = R.boom;
    const push = B2.spans.map(sp => curPush(sp, wp.c) * (1 + 0.15 * Math.sin(0.6 * t + sp.i * 1.7)));
    const amp = B2.spans.map(sp => swayAmp(sp, wp.H));
    const target = new Array(N);
    for (let i = 0; i < N; i++) {
      const s0 = S[i], r0 = rest[i];
      const ph = wp.k * (s0.p.x * wp.tr.x + s0.p.y * wp.tr.y) - wp.om * t;
      const mag = s0.f * (push[s0.span] + amp[s0.span] * (Math.sin(ph) + 0.3 * Math.sin(2.3 * ph + 1.3)));
      target[i] = { x: r0.x + wp.tr.x * mag, y: r0.y + wp.tr.y * mag };
    }
    // bila bentuk target lebih pendek dari boom, kelebihan boom terbawa ke hilir sampai tegang (bukan menggumpal/terlipat)
    for (const c of sim.chains) {
      if (!c.fixedEnd || c.b - c.a < 2) continue;
      const Lc = S[c.b].m - S[c.a].m;
      const lenE = e => {
        let L = 0, px = target[c.a].x, py = target[c.a].y;
        for (let i = c.a + 1; i <= c.b; i++) {
          const x = target[i].x + wp.tr.x * S[i].f * e, y = target[i].y + wp.tr.y * S[i].f * e;
          L += Math.hypot(x - px, y - py); px = x; py = y;
        }
        return L;
      };
      if (lenE(0) >= Lc) continue;
      let lo = 0, hi = Math.max(0.5, Lc * 0.1), guard = 0;
      while (lenE(hi) < Lc && guard++ < 20) { lo = hi; hi *= 2; }
      for (let it = 0; it < 24; it++) { const mid = (lo + hi) / 2; if (lenE(mid) < Lc) lo = mid; else hi = mid; }
      const e = (lo + hi) / 2;
      for (let i = c.a + 1; i < c.b; i++) { target[i].x += wp.tr.x * S[i].f * e; target[i].y += wp.tr.y * S[i].f * e; }
    }
    const k = 1 - Math.exp(-dt / SIM_TAU);
    for (let i = 0; i < N; i++) { X[i] += (target[i].x - X[i]) * k; Y[i] += (target[i].y - Y[i]) * k; }
    const step = SIM_VMAX * dt;
    const capSpeed = () => {
      for (let i = 0; i < N; i++) {
        const dx = X[i] - PX[i], dy = Y[i] - PY[i], d = Math.hypot(dx, dy);
        if (d > step && d > 1e-12) { X[i] = PX[i] + dx * step / d; Y[i] = PY[i] + dy * step / d; }
      }
    };
    // tabrakan, panjang ruas tetap, dan batas kecepatan dipenuhi bersama (diulang beberapa kali)
    // kekakuan lentur: boom tidak bisa terlipat tajam, tekukan dihaluskan sebelum panjang dikoreksi
    const bend = () => {
      for (const c of sim.chains) {
        const last = c.fixedEnd ? c.b - 1 : c.b - 1;
        for (let rep = 0; rep < 4; rep++) {
          for (let i = c.a + 1; i <= last; i++) {
            const mx = (X[i - 1] + X[i + 1]) / 2, my = (Y[i - 1] + Y[i + 1]) / 2;
            X[i] += (mx - X[i]) * SIM_BEND; Y[i] += (my - Y[i]) * SIM_BEND;
          }
        }
      }
    };
    for (let pass = 0; pass < 4; pass++) {
      bend();
      pushOutSolids(R, X, Y, N);
      resolveObstaclesXY(R, X, Y, N);
      for (const c of sim.chains) projectChain(S, X, Y, c.a, c.b, rest, c.fixedEnd, sim);
      capSpeed();
    }
    // penutup: panjang dan tabrakan bergantian, diakhiri tabrakan (boom tidak boleh menembus struktur padat / tiang)
    for (let rep = 0; rep < 3; rep++) {
      for (const c of sim.chains) projectChain(S, X, Y, c.a, c.b, rest, c.fixedEnd, sim);
      pushOutSolids(R, X, Y, N);
      resolveObstaclesXY(R, X, Y, N);
    }
    const pts = new Array(N);
    for (let i = 0; i < N; i++) pts[i] = { x: X[i], y: Y[i] };
    return pts;
  }

  function golden(f, a, b, iters) {
    const r = 0.6180339887;
    let c = b - r * (b - a), d = a + r * (b - a), fc = f(c), fd = f(d);
    for (let i = 0; i < iters; i++) {
      if (fc < fd) { b = d; d = c; fd = fc; c = b - r * (b - a); fc = f(c); }
      else { a = c; c = d; fc = fd; d = a + r * (b - a); fd = f(d); }
    }
    const g = (a + b) / 2;
    return { g, L: f(g) };
  }

  /**
   * Boom tidak elastis: panjang tiap bentang selalu sama dengan panjang boom sebenarnya.
   * - Bentang yang kedua ujungnya tertambat: bentuk dicari dengan mengatur "gembung" (g) agar panjang pas;
   *   bila ombak/arus terlalu kuat untuk kelonggaran yang ada, gerakannya diredam (β < 1).
   * - Ujung bebas / ekor tumpukan: bergerak seperti rantai dengan panjang segmen tetap.
   */
  function boomPositionsFixed(R, t) {
    const B = R.boom;
    if (!B.samples.length) return [];
    const on = t != null;
    const wp = waveParams();
    const S = B.samples, N = S.length;
    const w0 = R.lay.w0;
    const push = B.spans.map(sp => (on ? curPush(sp, wp.c) * (1 + 0.15 * Math.sin(0.6 * t + sp.i * 1.7)) : 0));
    const amp = B.spans.map(sp => (on ? swayAmp(sp, wp.H) : 0));
    const base = new Float64Array(N), dyn = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      const s = S[i];
      base[i] = w0 + s.extra;
      if (on) {
        let d = s.f * push[s.span] * (s.n.x * wp.tr.x + s.n.y * wp.tr.y);
        const ph = wp.k * (s.p.x * wp.tr.x + s.p.y * wp.tr.y) - wp.om * t;
        d += s.f * amp[s.span] * (Math.sin(ph) + 0.3 * Math.sin(2.3 * ph + 1.3));
        dyn[i] = d;
      }
    }
    const pts = new Array(N);
    const px = (i, w) => ({ x: S[i].p.x + S[i].n.x * w, y: S[i].p.y + S[i].n.y * w });
    const clampW = (i, w) => (w < S[i].lo ? S[i].lo : w > S[i].hi ? S[i].hi : w);

    // kelompokkan sampel menjadi "run" (satu bentang / satu ekor)
    const runs = [];
    for (let i = 0; i < N; i++) {
      const key = (S[i].tail ? 't' : 's') + S[i].span;
      const cur = runs[runs.length - 1];
      if (cur && cur.key === key) cur.i1 = i; else runs.push({ key, i0: i, i1: i, tail: !!S[i].tail, span: S[i].span });
    }

    const SLOPE = 0.6;
    for (const run of runs) {
      const { i0, i1, span } = run;
      const sp = B.spans[span];
      const n = i1 - i0 + 1;
      const free = run.tail || sp.free;

      if (free) {
        // rantai dengan panjang segmen tetap (follow-the-leader)
        let prev, dirx = 1, diry = 0;
        let start = i0;
        if (run.tail && i0 > 0 && pts[i0 - 1]) prev = pts[i0 - 1];
        else { pts[i0] = px(i0, clampW(i0, base[i0] + dyn[i0] + S[i0].f * sp.h)); prev = pts[i0]; start = i0 + 1; }
        for (let i = start; i <= i1; i++) {
          const des = px(i, clampW(i, base[i] + dyn[i] + S[i].f * sp.h));
          let dx = des.x - prev.x, dy = des.y - prev.y;
          const dl = Math.hypot(dx, dy);
          if (dl > 1e-9) { dirx = dx / dl; diry = dy / dl; }
          const ds = S[i].m - S[i - 1].m;
          pts[i] = { x: prev.x + dirx * ds, y: prev.y + diry * ds };
          prev = pts[i];
        }
        continue;
      }

      // bentang tertambat di kedua ujung
      const boomLen = S[i1].m - S[i0].m;
      const wArr = new Float64Array(n), dP = new Float64Array(n), dN = new Float64Array(n);
      const X = new Float64Array(n), Y = new Float64Array(n);
      const fill = (g, beta) => {
        for (let k = 0; k < n; k++) {
          const i = i0 + k, wf = base[i] + beta * dyn[i] + g * S[i].f;
          const c = wf < S[i].lo ? S[i].lo : wf > S[i].hi ? S[i].hi : wf;
          wArr[k] = wf;
          dP[k] = c > wf ? c - wf : 0;
          dN[k] = c < wf ? c - wf : 0;
        }
        // tahan di sekitar penghalang secara landai (bentuk V), bukan tusukan
        let any = false;
        for (let k = 0; k < n; k++) if (dP[k] !== 0 || dN[k] !== 0) { any = true; break; }
        if (any) {
          let runv = 0;
          for (let k = 0; k < n; k++) { const ds = k ? S[i0 + k].m - S[i0 + k - 1].m : 0; runv = Math.max(dP[k], runv - SLOPE * ds); dP[k] = runv; }
          runv = 0;
          for (let k = n - 1; k >= 0; k--) { const ds = k < n - 1 ? S[i0 + k + 1].m - S[i0 + k].m : 0; runv = Math.max(dP[k], runv - SLOPE * ds); dP[k] = runv; }
          runv = 0;
          for (let k = 0; k < n; k++) { const ds = k ? S[i0 + k].m - S[i0 + k - 1].m : 0; runv = Math.min(dN[k], runv + SLOPE * ds); dN[k] = runv; }
          runv = 0;
          for (let k = n - 1; k >= 0; k--) { const ds = k < n - 1 ? S[i0 + k + 1].m - S[i0 + k].m : 0; runv = Math.min(dN[k], runv + SLOPE * ds); dN[k] = runv; }
        }
        let L = 0;
        for (let k = 0; k < n; k++) {
          const i = i0 + k;
          const gate = Math.min(1, S[i].f / 0.2); // titik tambat tetap diam
          let w = wArr[k] + (dP[k] + dN[k]) * gate;
          w = w < S[i].lo ? S[i].lo : w > S[i].hi ? S[i].hi : w;
          X[k] = S[i].p.x + S[i].n.x * w; Y[k] = S[i].p.y + S[i].n.y * w;
          if (k) L += Math.hypot(X[k] - X[k - 1], Y[k] - Y[k - 1]);
        }
        return L;
      };
      const lenAt = (g, beta) => fill(g, beta);
      const gLo = -boomLen, gHi = boomLen;
      // cari bentuk dengan panjang busur = T, lalu sebar titik merata sepanjang busur
      const solveFor = T => {
        let beta = 1;
        let m = golden(g => lenAt(g, 1), gLo, gHi, 22);
        if (m.L > T) {
          // kelonggaran tidak cukup untuk gerakan sebesar ini, jadi gerakan diredam
          let lo = 0, hi = 1;
          for (let it = 0; it < 12; it++) {
            const mid = (lo + hi) / 2;
            const mm = golden(g => lenAt(g, mid), gLo, gHi, 16);
            if (mm.L > T) hi = mid; else lo = mid;
          }
          beta = lo;
          m = golden(g => lenAt(g, beta), gLo, gHi, 22);
        }
        let g = m.g;
        if (m.L < T) {
          let a = m.g, b = m.g + Math.max(0.5, T * 0.1), guard = 0;
          while (lenAt(b, beta) < T && guard++ < 24) b = m.g + (b - m.g) * 2;
          for (let it = 0; it < 32; it++) { const mid = (a + b) / 2; if (lenAt(mid, beta) < T) a = mid; else b = mid; }
          g = (a + b) / 2;
        }
        return finish(g, beta);
      };
      const finish = (g, beta) => {
        lenAt(g, beta);
        const cum = new Float64Array(n);
        for (let k = 1; k < n; k++) cum[k] = cum[k - 1] + Math.hypot(X[k] - X[k - 1], Y[k] - Y[k - 1]);
        const tot = cum[n - 1] || 1;
        const out = new Array(n);
        let j = 0;
        for (let k = 0; k < n; k++) {
          const target = k === n - 1 ? tot : (k / (n - 1)) * tot;
          while (j < n - 2 && cum[j + 1] < target) j++;
          const seg = cum[j + 1] - cum[j];
          const u = seg > 1e-12 ? (target - cum[j]) / seg : 0;
          out[k] = { x: X[j] + (X[j + 1] - X[j]) * u, y: Y[j] + (Y[j + 1] - Y[j]) * u };
        }
        let Lr = 0;
        for (let k = 1; k < n; k++) Lr += Math.hypot(out[k].x - out[k - 1].x, out[k].y - out[k - 1].y);
        return { out, Lr };
      };
      let r = solveFor(boomLen);
      // titik yang disebar merata memotong tikungan tajam sehingga sedikit lebih pendek; koreksi sekali lagi
      if (r.Lr < boomLen * 0.9985) {
        const r2 = solveFor(Math.min(boomLen * 1.06, boomLen * (boomLen / r.Lr)));
        if (Math.abs(r2.Lr - boomLen) < Math.abs(r.Lr - boomLen)) r = r2;
      }
      for (let k = 0; k < n; k++) pts[i0 + k] = r.out[k];
    }
    resolveObstacles(R, pts);
    return pts;
  }

  function boomPositionsElastic(R, t) {
    const B = R.boom;
    if (!B.samples.length) return [];
    const on = t != null;
    const wp = waveParams();
    // arus mendorong boom searah rambatnya: sisi hulu masuk ke dalam, sisi hilir menggembung keluar
    const bowK = on ? 1 - 0.5 * wp.c : 1;
    const push = B.spans.map(sp => (on ? curPush(sp, wp.c) * (1 + 0.15 * Math.sin(0.6 * t + sp.i * 1.7)) : 0));
    const amp = B.spans.map(sp => (on ? swayAmp(sp, wp.H) : 0));
    const w0 = R.lay.w0;
    const S = B.samples, N = S.length;
    const wDes = new Float64Array(N), dPos = new Float64Array(N), dNeg = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      const s = S[i];
      let w = w0 + s.extra + s.f * B.spans[s.span].h * bowK;
      if (on) {
        w += s.f * push[s.span] * (s.n.x * wp.tr.x + s.n.y * wp.tr.y);
        const ph = wp.k * (s.p.x * wp.tr.x + s.p.y * wp.tr.y) - wp.om * t;
        w += s.f * amp[s.span] * (Math.sin(ph) + 0.3 * Math.sin(2.3 * ph + 1.3));
      }
      wDes[i] = w;
      const c = Math.min(s.hi, Math.max(s.lo, w));
      if (c > w) dPos[i] = c - w; else if (c < w) dNeg[i] = c - w;
    }
    // kelenturan: boom yang tertahan penghalang ikut menahan bagian di sekitarnya (bentuk V landai, bukan tusukan)
    const SLOPE = 0.6;
    const spread = (d, sign) => {
      let run = 0;
      for (let i = 0; i < N; i++) { const ds = i ? S[i].m - S[i - 1].m : 0; run = sign > 0 ? Math.max(d[i], run - SLOPE * ds) : Math.min(d[i], run + SLOPE * ds); d[i] = run; }
      run = 0;
      for (let i = N - 1; i >= 0; i--) { const ds = i < N - 1 ? S[i + 1].m - S[i].m : 0; run = sign > 0 ? Math.max(d[i], run - SLOPE * ds) : Math.min(d[i], run + SLOPE * ds); d[i] = run; }
    };
    spread(dPos, 1); spread(dNeg, -1);
    const pts = new Array(N);
    for (let i = 0; i < N; i++) {
      const s = S[i];
      const g = Math.min(1, s.f / 0.2); // titik tambat tetap diam
      let w = wDes[i] + (dPos[i] + dNeg[i]) * g;
      if (w < s.lo) w = s.lo;
      if (w > s.hi) w = s.hi;
      pts[i] = { x: s.p.x + s.n.x * w, y: s.p.y + s.n.y * w };
    }
    resolveObstacles(R, pts);
    return pts;
  }

  /**
   * Cegah ruas boom (di antara dua titik) melintasi tiang: ruas yang mengenai
   * lingkaran tiang didorong keluar ke sisi tempat ruas itu berada.
   */
  function resolveObstacles(R, pts) {
    const C = R.obstCircles;
    if (!C || !C.length || pts.length < 2) return;
    for (let it = 0; it < 4; it++) {
      let moved = false;
      for (const c of C) {
        const rr = c.r;
        for (let i = 0; i < pts.length - 1; i++) {
          const a = pts[i], b = pts[i + 1];
          if (Math.min(a.x, b.x) > c.x + rr || Math.max(a.x, b.x) < c.x - rr || Math.min(a.y, b.y) > c.y + rr || Math.max(a.y, b.y) < c.y - rr) continue;
          const dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy;
          const u = L2 ? clamp(((c.x - a.x) * dx + (c.y - a.y) * dy) / L2, 0, 1) : 0;
          let ex = a.x + dx * u - c.x, ey = a.y + dy * u - c.y;
          const dist = Math.hypot(ex, ey);
          if (dist >= rr - 1e-6) continue;
          if (dist < 1e-6) {
            const n = R.boom.samples[i].n; ex = n.x; ey = n.y;
          } else { ex /= dist; ey /= dist; }
          const k = rr - dist + 1e-3;
          // dorong kedua ujung ruas sebanding dengan kedekatannya ke titik tabrak
          const wa = 1 - u, wb = u, norm = 1 / Math.max(0.5, wa * wa + wb * wb);
          a.x += ex * k * wa * norm; a.y += ey * k * wa * norm;
          b.x += ex * k * wb * norm; b.y += ey * k * wb * norm;
          moved = true;
        }
      }
      if (!moved) break;
    }
  }

  function resolveObstaclesXY(R, X, Y, N) {
    const C = R.obstCircles;
    if (!C || !C.length || N < 2) return;
    for (let it = 0; it < 4; it++) {
      let moved = false;
      for (const c of C) {
        const rr = c.r;
        for (let i = 0; i < N - 1; i++) {
          const ax = X[i], ay = Y[i], bx = X[i + 1], by = Y[i + 1];
          if (Math.min(ax, bx) > c.x + rr || Math.max(ax, bx) < c.x - rr || Math.min(ay, by) > c.y + rr || Math.max(ay, by) < c.y - rr) continue;
          const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
          const u = L2 ? clamp(((c.x - ax) * dx + (c.y - ay) * dy) / L2, 0, 1) : 0;
          let ex = ax + dx * u - c.x, ey = ay + dy * u - c.y;
          const dist = Math.hypot(ex, ey);
          if (dist >= rr - 1e-6) continue;
          if (dist < 1e-6) { const n = R.boom.samples[i].n; ex = n.x; ey = n.y; } else { ex /= dist; ey /= dist; }
          const kk = rr - dist + 1e-3;
          const wa = 1 - u, wb = u, norm = 1 / Math.max(0.5, wa * wa + wb * wb);
          X[i] += ex * kk * wa * norm; Y[i] += ey * kk * wa * norm;
          X[i + 1] += ex * kk * wb * norm; Y[i + 1] += ey * kk * wb * norm;
          moved = true;
        }
      }
      if (!moved) break;
    }
  }

  function idxAtM(S, m) {
    let lo = 0, hi = S.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (S[mid].m <= m) lo = mid; else hi = mid - 1; }
    return lo;
  }
  function interpM(R, pos, m) {
    const S = R.boom.samples;
    if (!S.length) return { x: 0, y: 0, ang: 0 };
    const i = Math.min(idxAtM(S, m), S.length - 2);
    if (i < 0) return { x: pos[0].x, y: pos[0].y, ang: 0 };
    const a = S[i], b = S[i + 1];
    const t = b.m > a.m ? clamp((m - a.m) / (b.m - a.m), 0, 1) : 0;
    const p = pos[i], q = pos[i + 1];
    return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, ang: Math.atan2(q.y - p.y, q.x - p.x) };
  }
  function polyM(R, pos, a, b) {
    const S = R.boom.samples;
    if (!S.length || b <= a) return [];
    const out = [interpM(R, pos, a)];
    for (let i = idxAtM(S, a) + 1; i < S.length && S[i].m < b; i++) out.push(pos[i]);
    out.push(interpM(R, pos, b));
    return out;
  }
  function pinPos(R, pos, pin) {
    const L = R.lay;
    const q = G.pointAt(R.ringD, L.v0 + pin.rel);
    const n = { x: Math.sin(q.ang), y: -Math.cos(q.ang) };
    if (R.boom.samples.length && pin.rel <= L.Lr + 1e-6 && (pin.kind !== 'mid' || pin.inCov)) {
      const p = interpM(R, pos, L.Mmain * pin.rel / L.Lr);
      return { x: p.x, y: p.y, n };
    }
    return { x: q.x + n.x * L.w0, y: q.y + n.y * L.w0, n };
  }
  function nearestOnStructures(R, p) {
    let best = null, bd = Infinity;
    for (const poly of R.polys) {
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length];
        const dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy;
        const t = L2 ? clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / L2, 0, 1) : 0;
        const q = { x: a.x + dx * t, y: a.y + dy * t };
        const dd = (q.x - p.x) ** 2 + (q.y - p.y) ** 2;
        if (dd < bd) { bd = dd; best = q; }
      }
    }
    return best;
  }
  function segColor(R, i) {
    const sg = R.segs[i];
    if (state.colorMode === 'type') return i % 2 ? shade(sg.t.color, -0.18) : sg.t.color;
    const off = R.segOffset || 0;
    let c = SEG_COLORS[(off + i) % SEG_COLORS.length];
    if (R.ok && !R.open && i === R.nSeg - 1 && i > 0 && c === SEG_COLORS[off % SEG_COLORS.length]) c = SEG_COLORS[(off + i + 1) % SEG_COLORS.length];
    return c;
  }

  /* ================= penjadwalan render ================= */
  let rafPending = false, dirty = true;
  function invalidate() { dirty = true; schedule(); }
  function schedule() { if (!rafPending) { rafPending = true; requestAnimationFrame(frame); } }
  function frame() {
    rafPending = false;
    if (dirty) {
      dirty = false;
      ui.R = compute();
      renderResults(); renderStatus(); renderUseCounts(); renderDerived(); renderMoorDynamic();
    }
    renderCanvas();
  }

  /* ================= kanvas SVG ================= */
  const SVG_STYLE = `
    .grid-mi{stroke:#ffffff;stroke-opacity:.07;stroke-width:1}
    .grid-ma{stroke:#ffffff;stroke-opacity:.16;stroke-width:1}
    .plan{fill:none;stroke:#e0f2fe;stroke-width:1.3;stroke-dasharray:6 5;stroke-opacity:.6}
    .uncov{fill:none;stroke:#cbd5e1;stroke-width:1.5;stroke-dasharray:2 5;stroke-opacity:.8}
    .boom-o{fill:none;stroke:#1e293b;stroke-linecap:round;stroke-linejoin:round}
    .boom-c{fill:none;stroke-linecap:butt;stroke-linejoin:round}
    .boom-f{fill:none;stroke:#000;stroke-opacity:.22;stroke-linecap:butt;stroke-linejoin:round}
    .boom-h{fill:none;stroke:#fff;stroke-opacity:.35;stroke-linecap:butt;stroke-linejoin:round}
    .conn{fill:#0f172a;stroke:#fff;stroke-width:2}
    .gap{fill:none;stroke:#f87171;stroke-width:3;stroke-dasharray:4 6;stroke-linecap:round}
    .rope{fill:none;stroke:#fef3c7;stroke-width:1.6;stroke-dasharray:4 3}
    .obj{fill:url(#steel);stroke:#1e293b;stroke-width:2;stroke-linejoin:round}
    .obj.open{fill:url(#frame);stroke-dasharray:7 4}
    .obj.sel{stroke:#fde047;stroke-width:3}
    .leg{fill:#334155;stroke:#cbd5e1;stroke-width:1.2;pointer-events:none}
    .obj.obst{fill:#1e293b;stroke:#f8fafc;stroke-width:2}
    .obj.obst.sel{stroke:#fde047;stroke-width:3}
    .pile-top{fill:#94a3b8;stroke:#0f172a;stroke-width:1;pointer-events:none}
    .obj-label.sm{font-size:10.5px}
    .layer-t{font:800 10.5px system-ui,-apple-system,Segoe UI,Roboto,sans-serif;fill:#e0f2fe;letter-spacing:1px;text-anchor:middle;paint-order:stroke;stroke:#0b2a3c;stroke-width:3px;pointer-events:none}
    .obj-label{font:600 12px system-ui,-apple-system,Segoe UI,Roboto,sans-serif;fill:#fff;text-anchor:middle;dominant-baseline:central;paint-order:stroke;stroke:#0f172a;stroke-width:3px;stroke-linejoin:round;pointer-events:none}
    .dim{font:600 11px system-ui,-apple-system,Segoe UI,Roboto,sans-serif;fill:#fde047;text-anchor:middle;dominant-baseline:central;paint-order:stroke;stroke:#0f172a;stroke-width:3px;stroke-linejoin:round;pointer-events:none}
    .dim-w{fill:#fff}
    .dim-r{fill:#fecaca}
    .dim-g{fill:#cbd5e1;font-weight:500}
    .dline{stroke:#fde047;stroke-width:1.5;fill:none}
    .badge-c{stroke:#0f172a;stroke-width:1.5}
    .badge-t{font:700 10.5px system-ui,-apple-system,Segoe UI,Roboto,sans-serif;fill:#0f172a;text-anchor:middle;dominant-baseline:central;pointer-events:none}
    .pin{stroke:#0f172a;stroke-width:2}
    .pin-t{font:800 10px system-ui,-apple-system,Segoe UI,Roboto,sans-serif;fill:#0f172a;text-anchor:middle;dominant-baseline:central;pointer-events:none}
    .h-vtx{fill:#fff;stroke:#087e8b;stroke-width:2.5;cursor:move}
    .h-rot{fill:#fde047;stroke:#0f172a;stroke-width:2;cursor:grab}
    .h-line{stroke:#fde047;stroke-width:1.5;stroke-dasharray:3 3}
    .draw-l{fill:none;stroke:#fde047;stroke-width:2.5;stroke-linejoin:round}
    .draw-c{fill:none;stroke:#fde047;stroke-width:1.5;stroke-dasharray:5 5}
    .draw-p{fill:#fde047;stroke:#0f172a;stroke-width:2}
    .ov-t{font:600 11px system-ui,-apple-system,Segoe UI,Roboto,sans-serif;fill:#fff;paint-order:stroke;stroke:#0b2a3c;stroke-width:3px}
  `;

  function niceStep(minWorld) {
    const steps = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000];
    return steps.find(s => s >= minWorld) || 5000;
  }

  function anchorIcon(x, y) {
    return `<g transform="translate(${x.toFixed(1)},${y.toFixed(1)})" pointer-events="none"><circle r="9" fill="#0f172a" stroke="#fef3c7" stroke-width="1.2"/><path d="M0,-4.6 v9.4 M-4.6,1.6 q0,3.6 4.6,3.6 q4.6,0 4.6,-3.6 M-2.6,-2.4 h5.2" fill="none" stroke="#fef3c7" stroke-width="1.5" stroke-linecap="round"/><circle cy="-5.6" r="1.4" fill="none" stroke="#fef3c7" stroke-width="1.2"/></g>`;
  }

  function buildSvg(opt) {
    const { W, H, view, interactive } = opt;
    const sc = view.scale;
    const X = x => (x - view.cx) * sc + W / 2;
    const Y = y => (y - view.cy) * sc + H / 2;
    const P = p => `${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`;
    const PL = pts => pts.map(P).join(' ');
    const now = performance.now() / 1000;
    const waving = ui.waveOn && !opt.static;
    const wp = waveParams();

    // defs (+ pola gelombang air yang bergerak)
    const lp = clamp(18 * sc, 46, 240);
    const trDeg = Math.atan2(wp.tr.y, wp.tr.x) / RAD;
    const off = waving ? ((now * 3.6 * sc) % lp) : 0;
    const out = [`<defs><style>${SVG_STYLE}</style>
      <linearGradient id="water" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0e5a80"/><stop offset="1" stop-color="#0a3d5c"/></linearGradient>
      <pattern id="steel" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="8" height="8" fill="#64748b"/><line x1="0" y1="0" x2="0" y2="8" stroke="#475569" stroke-width="3"/></pattern>
      <pattern id="frame" width="14" height="14" patternUnits="userSpaceOnUse"><rect width="14" height="14" fill="#94a3b8" fill-opacity=".16"/><path d="M0,0 L14,14 M14,0 L0,14" stroke="#cbd5e1" stroke-opacity=".35" stroke-width="1"/></pattern>
      <pattern id="wv" width="${lp.toFixed(1)}" height="${(lp * 0.6).toFixed(1)}" patternUnits="userSpaceOnUse" patternTransform="rotate(${trDeg.toFixed(1)}) translate(${off.toFixed(1)},0)"><path d="M0,0 Q${(lp * 0.14).toFixed(1)},${(lp * 0.15).toFixed(1)} 0,${(lp * 0.3).toFixed(1)} T0,${(lp * 0.6).toFixed(1)}" fill="none" stroke="#fff" stroke-opacity="${waving ? 0.13 : 0}" stroke-width="2"/></pattern>
    </defs>`, `<rect width="${W}" height="${H}" fill="url(#water)"/>`];
    if (waving) out.push(`<rect width="${W}" height="${H}" fill="url(#wv)"/>`);

    // grid
    const step = niceStep(22 / sc);
    const major = step * 5;
    const x0 = view.cx - W / 2 / sc, x1 = view.cx + W / 2 / sc;
    const y0 = view.cy - H / 2 / sc, y1 = view.cy + H / 2 / sc;
    const gl = [];
    for (let x = Math.floor(x0 / step) * step; x <= x1; x += step) {
      const isMa = Math.abs(Math.round(x / major) * major - x) < step / 10;
      gl.push(`<line class="${isMa ? 'grid-ma' : 'grid-mi'}" x1="${X(x).toFixed(1)}" y1="0" x2="${X(x).toFixed(1)}" y2="${H}"/>`);
    }
    for (let y = Math.floor(y0 / step) * step; y <= y1; y += step) {
      const isMa = Math.abs(Math.round(y / major) * major - y) < step / 10;
      gl.push(`<line class="${isMa ? 'grid-ma' : 'grid-mi'}" x1="0" y1="${Y(y).toFixed(1)}" x2="${W}" y2="${Y(y).toFixed(1)}"/>`);
    }
    out.push(`<g>${gl.join('')}</g>`);

    const RA = ui.R;
    const boats = [], layerLabels = [];
    if (RA && !RA.empty) for (const R of RA.layers) {
      const L = R.lay;
      const pos = waving ? boomPositions(R, now) : R.staticPos;
      out.push(`<polyline class="plan" points="${PL(R.ringD.pts)}"/>`);
      if (RA.nLayers > 1 && pos.length) {
        const top = pos.reduce((a, b) => (b.y < a.y ? b : a));
        layerLabels.push(`<text class="layer-t" x="${X(top.x).toFixed(1)}" y="${(Y(top.y) - 14).toFixed(1)}">LAPIS ${R.li + 1}</text>`);
      }

      // sisi tanpa boom (mode terbuka)
      if (R.open) {
        const pts = G.subPath(R.ringD, L.v0 + L.covLen, L.v0 + R.T);
        out.push(`<polyline class="uncov" points="${PL(pts)}"/>`);
        const mp = G.pointAt(R.ringD, L.v0 + (L.covLen + R.T) / 2);
        out.push(`<text class="dim dim-g" x="${(X(mp.x) + Math.sin(mp.ang) * 14).toFixed(1)}" y="${(Y(mp.y) - Math.cos(mp.ang) * 14).toFixed(1)}">sisi tanpa boom</text>`);
      }

      // dimensi jarak aman
      if (R.li === 0 && R.d > 0 && R.longest && R.d * sc > 14) {
        const { a, b, L: el } = R.longest;
        const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const n = { x: (b.y - a.y) / el, y: -(b.x - a.x) / el };
        const e = { x: m.x + n.x * R.d, y: m.y + n.y * R.d };
        out.push(`<line class="dline" x1="${X(m.x)}" y1="${Y(m.y)}" x2="${X(e.x)}" y2="${Y(e.y)}"/>`);
        out.push(`<circle cx="${X(m.x)}" cy="${Y(m.y)}" r="2.5" fill="#fde047"/><circle cx="${X(e.x)}" cy="${Y(e.y)}" r="2.5" fill="#fde047"/>`);
        const lx = X((m.x + e.x) / 2) + (b.x - a.x) / el * 16, ly = Y((m.y + e.y) / 2) + (b.y - a.y) / el * 16;
        out.push(`<text class="dim" x="${lx.toFixed(1)}" y="${ly.toFixed(1)}">${fmt(R.d)} m</text>`);
      }

      // tali tambat (di bawah boom)
      const pinsXY = R.pins.map(pin => ({ pin, q: pinPos(R, pos, pin) }));
      const ropeLen = Math.max(2.5, 26 / sc);
      const anchorsDraw = [];
      pinsXY.forEach(({ pin, q }) => {
        if (pin.kind === 'mid' && !pin.inCov) return;
        let tgt;
        if (pin.tie === 'structure') tgt = nearestOnStructures(R, q);
        else tgt = { x: q.x + q.n.x * ropeLen, y: q.y + q.n.y * ropeLen };
        if (!tgt) return;
        out.push(`<line class="rope" x1="${X(q.x).toFixed(1)}" y1="${Y(q.y).toFixed(1)}" x2="${X(tgt.x).toFixed(1)}" y2="${Y(tgt.y).toFixed(1)}"/>`);
        if (pin.tie === 'structure') out.push(`<circle cx="${X(tgt.x).toFixed(1)}" cy="${Y(tgt.y).toFixed(1)}" r="3.5" fill="#fef3c7" stroke="#0f172a" stroke-width="1.2"/>`);
        else anchorsDraw.push(tgt);
      });
      anchorsDraw.forEach(a => out.push(anchorIcon(X(a.x), Y(a.y))));

      // boom
      const prog = ui.anim ? clamp((performance.now() - ui.anim.t0) / ui.anim.dur, 0, 1) : 1;
      const visEnd = prog * R.effTotal;
      const bw = clamp(0.8 * sc, 5, 13);
      const labels = [];
      R.segs.forEach((sg, i) => {
        if (sg.m0 >= visEnd) return;
        const m1 = Math.min(sg.m1, visEnd);
        const pts = polyM(R, pos, sg.m0, m1);
        if (pts.length < 2) return;
        const col = segColor(R, i);
        const s = PL(pts);
        out.push(`<polyline class="boom-o" stroke-width="${(bw + 4).toFixed(1)}" points="${s}"/>`);
        out.push(`<polyline class="boom-c" stroke="${col}" stroke-width="${bw.toFixed(1)}" points="${s}"/>`);
        out.push(`<polyline class="boom-f" stroke-width="${(bw * 0.5).toFixed(1)}" stroke-dasharray="${(bw * 0.3).toFixed(1)} ${(bw * 0.8).toFixed(1)}" points="${s}"/>`);
        out.push(`<polyline class="boom-h" stroke-width="${Math.max(1, bw * 0.16).toFixed(1)}" points="${s}" transform="translate(${(-bw * 0.18).toFixed(1)},${(-bw * 0.18).toFixed(1)})"/>`);
        if (m1 >= sg.m1 - 1e-9 && sg.eff * sc > 30) {
          const mp = interpM(R, pos, (sg.m0 + sg.m1) / 2);
          const nx = Math.sin(mp.ang), ny = -Math.cos(mp.ang);
          labels.push({ x: X(mp.x) + nx * (bw / 2 + 13), y: Y(mp.y) + ny * (bw / 2 + 13), n: R.segOffset + i + 1, col });
        }
      });
      // sambungan antar segmen
      const cr = (bw * 0.42 + 2).toFixed(1);
      R.segs.forEach((sg, i) => {
        if (sg.m0 > visEnd) return;
        if (i === 0 && R.ok && !R.open && prog >= 1 && R.mode !== 'overlap') return; // menyatu dengan ujung terakhir
        const p = interpM(R, pos, sg.m0);
        out.push(`<circle class="conn" cx="${X(p.x).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="${cr}"/>`);
      });
      if (R.nSeg && prog >= 1) {
        const p = interpM(R, pos, R.effTotal);
        out.push(`<circle class="conn" cx="${X(p.x).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="${cr}" ${R.ok ? '' : 'style="fill:#ef4444"'}/>`);
      }
      // kekurangan
      if (!R.ok && prog >= 1 && L.covLen > L.Lr) {
        out.push(`<polyline class="gap" points="${PL(G.subPath(R.ringD, L.v0 + L.Lr, L.v0 + L.covLen))}"/>`);
        const mp = G.pointAt(R.ringD, L.v0 + (L.Lr + L.covLen) / 2);
        const nx = Math.sin(mp.ang), ny = -Math.cos(mp.ang);
        out.push(`<text class="dim dim-r" style="font-size:12.5px" x="${(X(mp.x) + nx * 18).toFixed(1)}" y="${(Y(mp.y) + ny * 18).toFixed(1)}">Kurang ${fmt(-R.surplus)} m</text>`);
      }
      labels.forEach(l => {
        out.push(`<circle class="badge-c" cx="${l.x.toFixed(1)}" cy="${l.y.toFixed(1)}" r="9" fill="${l.col}"/><text class="badge-t" x="${l.x.toFixed(1)}" y="${l.y.toFixed(1)}">${l.n}</text>`);
      });

      // titik tambat (bisa digeser)
      pinsXY.forEach(({ pin, q }) => {
        const fill = pin.kind === 'start' ? '#22c55e' : pin.kind === 'end' ? '#ef4444' : '#fde047';
        const op = pin.kind === 'mid' && !pin.inCov ? ' opacity="0.45"' : '';
        const attrs = interactive ? ` data-role="pin" data-kind="${pin.kind}" data-idx="${pin.idx ?? ''}" data-layer="${R.li}" style="cursor:grab"` : '';
        out.push(`<g${attrs}${op}><circle cx="${X(q.x).toFixed(1)}" cy="${Y(q.y).toFixed(1)}" r="17" fill="transparent"/><circle class="pin" cx="${X(q.x).toFixed(1)}" cy="${Y(q.y).toFixed(1)}" r="${pin.kind === 'mid' ? 7.5 : 9}" fill="${fill}"/><text class="pin-t" x="${X(q.x).toFixed(1)}" y="${(Y(q.y) + 0.5).toFixed(1)}">${pin.label}</text></g>`);
      });

      if (ui.anim && prog < 1 && R.nSeg && !opt.static) boats.push(interpM(R, pos, visEnd));
    }

    // objek
    const selObj = interactive ? state.objects.find(o => o.id === ui.sel) : null;
    for (const o of state.objects) {
      const pts = worldPts(o);
      if (!pts) continue;
      const obst = isObstacle(o);
      const cls = 'obj' + (obst ? ' obst' : o.open ? ' open' : '') + (selObj === o ? ' sel' : '');
      const role = interactive ? `data-role="obj" data-id="${o.id}" ` : '';
      if (o.type === 'pile' || o.type === 'pileRow') {
        const cs = o.type === 'pile' ? [{ x: o.x, y: o.y }] : xform(o, SHAPES.pileRow.centers(o.p));
        const r = Math.max(o.p.d / 2 * sc, 4);
        cs.forEach(c => out.push(`<g ${role}><circle cx="${X(c.x).toFixed(1)}" cy="${Y(c.y).toFixed(1)}" r="${(r + 6).toFixed(1)}" fill="transparent"/><circle class="${cls}" cx="${X(c.x).toFixed(1)}" cy="${Y(c.y).toFixed(1)}" r="${r.toFixed(1)}"/><circle class="pile-top" cx="${X(c.x).toFixed(1)}" cy="${Y(c.y).toFixed(1)}" r="${(r * 0.42).toFixed(1)}"/></g>`));
        continue;
      }
      if (o.type === 'circle') out.push(`<circle ${role}class="${cls}" cx="${X(o.x).toFixed(1)}" cy="${Y(o.y).toFixed(1)}" r="${(o.p.d / 2 * sc).toFixed(1)}"/>`);
      else out.push(`<polygon ${role}class="${cls}" points="${PL(pts)}"/>`);
      if (o.open && !obst) {
        const lr = clamp(0.35 * sc, 2.5, 6).toFixed(1);
        const legs = o.type === 'circle' ? pts.filter((_, i) => i % 24 === 0) : pts;
        legs.forEach(q => out.push(`<circle class="leg" cx="${X(q.x).toFixed(1)}" cy="${Y(q.y).toFixed(1)}" r="${lr}"/>`));
      }
    }
    for (const o of state.objects) {
      const pts = worldPts(o);
      if (!pts) continue;
      let minx = Infinity, maxx = -Infinity;
      pts.forEach(p => { minx = Math.min(minx, p.x); maxx = Math.max(maxx, p.x); });
      if (o.type === 'pile' || o.type === 'pileRow') {
        if (sc > 14 || selObj === o) out.push(`<text class="obj-label sm" x="${X(o.x).toFixed(1)}" y="${(Y(o.y) - Math.max(o.p.d / 2 * sc, 4) - 9).toFixed(1)}">${esc(o.name)}</text>`);
        continue;
      }
      if ((maxx - minx) * sc > 34) {
        const c = o.type === 'circle' || o.type === 'regular' || o.type === 'rect' ? { x: o.x, y: o.y } : G.centroid(pts);
        out.push(`<text class="obj-label" x="${X(c.x).toFixed(1)}" y="${Y(c.y).toFixed(1)}">${esc(o.name)}</text>`);
      }
    }

    // dekorasi objek terpilih
    if (selObj && !ui.anim) {
      const pts = worldPts(selObj);
      if (pts) {
        const c = { x: selObj.x, y: selObj.y };
        if (selObj.type === 'pileRow') {
          out.push(`<text class="dim" x="${X(c.x)}" y="${Y(c.y) + Math.max(selObj.p.d / 2 * sc, 4) + 14}">${Math.round(selObj.p.n)} tiang @ ${fmt(selObj.p.s, 2)} m · Ø ${fmt(selObj.p.d, 2)} m</text>`);
        } else if (selObj.type === 'circle' || selObj.type === 'pile') {
          const r = selObj.p.d / 2;
          out.push(`<line class="dline" x1="${X(c.x - r)}" y1="${Y(c.y)}" x2="${X(c.x + r)}" y2="${Y(c.y)}"/>`);
          out.push(`<text class="dim" x="${X(c.x)}" y="${Y(c.y) - 12}">Ø ${fmt(selObj.p.d, 2)} m</text>`);
        } else {
          const cc = G.centroid(pts);
          for (let i = 0; i < pts.length; i++) {
            const a = pts[i], b = pts[(i + 1) % pts.length];
            const L = G.dist(a, b);
            if (L * sc < 34) continue;
            const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
            let nx = (b.y - a.y) / L, ny = -(b.x - a.x) / L;
            if ((m.x - cc.x) * nx + (m.y - cc.y) * ny < 0) { nx = -nx; ny = -ny; }
            out.push(`<text class="dim" x="${(X(m.x) + nx * 13).toFixed(1)}" y="${(Y(m.y) + ny * 13).toFixed(1)}">${fmt(L, 2)} m</text>`);
          }
          if ((selObj.type === 'isosceles' || selObj.type === 'triangle') && pts.length === 3) {
            for (let i = 0; i < 3; i++) {
              const p = pts[i], a = pts[(i + 1) % 3], b = pts[(i + 2) % 3];
              const v1 = { x: a.x - p.x, y: a.y - p.y }, v2 = { x: b.x - p.x, y: b.y - p.y };
              const ang = Math.acos(clamp((v1.x * v2.x + v1.y * v2.y) / (Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y)), -1, 1)) / RAD;
              const dx = cc.x - p.x, dy = cc.y - p.y, dl = Math.hypot(dx, dy) || 1;
              const o2 = Math.min(26, dl * sc * 0.55);
              out.push(`<text class="dim dim-w" x="${(X(p.x) + dx / dl * o2).toFixed(1)}" y="${(Y(p.y) + dy / dl * o2).toFixed(1)}">${fmt(ang, 1)}°</text>`);
            }
          }
        }
        let rmax = 0;
        pts.forEach(p => { rmax = Math.max(rmax, G.dist(p, c)); });
        const hr = rmax * sc + 26;
        const hx = X(c.x) + Math.sin(selObj.rot * RAD) * hr, hy = Y(c.y) - Math.cos(selObj.rot * RAD) * hr;
        out.push(`<line class="h-line" x1="${X(c.x).toFixed(1)}" y1="${Y(c.y).toFixed(1)}" x2="${hx.toFixed(1)}" y2="${hy.toFixed(1)}"/>`);
        out.push(`<g data-role="rotate" data-id="${selObj.id}"><circle cx="${hx.toFixed(1)}" cy="${hy.toFixed(1)}" r="16" fill="transparent"/><circle class="h-rot" cx="${hx.toFixed(1)}" cy="${hy.toFixed(1)}" r="8"/><path d="M${(hx - 4).toFixed(1)},${(hy - 1).toFixed(1)} a4,4 0 1,1 1.5,3.4" fill="none" stroke="#0f172a" stroke-width="1.6" pointer-events="none"/></g>`);
        if (selObj.type === 'polygon') {
          pts.forEach((p, i) => {
            out.push(`<g data-role="vertex" data-id="${selObj.id}" data-idx="${i}"><circle cx="${X(p.x).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="15" fill="transparent"/><circle class="h-vtx" cx="${X(p.x).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="6.5"/></g>`);
          });
        }
      }
    }

    // pratinjau menggambar
    if (interactive && ui.drawing) {
      const dp = ui.drawing.pts.slice();
      const all = ui.hover ? dp.concat([ui.hover]) : dp;
      if (all.length >= 2) out.push(`<polyline class="draw-l" points="${PL(all)}"/>`);
      if (all.length >= 3) out.push(`<line class="draw-c" x1="${X(all[all.length - 1].x)}" y1="${Y(all[all.length - 1].y)}" x2="${X(all[0].x)}" y2="${Y(all[0].y)}"/>`);
      for (let i = 0; i < all.length - 1; i++) {
        const a = all[i], b = all[i + 1], L = G.dist(a, b);
        if (L * sc > 36) out.push(`<text class="dim" x="${X((a.x + b.x) / 2)}" y="${Y((a.y + b.y) / 2) - 11}">${fmt(L, 2)} m</text>`);
      }
      dp.forEach((p, i) => out.push(`<circle class="draw-p" cx="${X(p.x)}" cy="${Y(p.y)}" r="${i === 0 && dp.length >= 3 ? 9 : 5.5}"/>`));
    }

    // kapal penarik (simulasi pemasangan)
    out.push(...layerLabels);
    for (const boat of boats) {
      out.push(`<g transform="translate(${X(boat.x).toFixed(1)},${Y(boat.y).toFixed(1)}) rotate(${(boat.ang / RAD).toFixed(1)})"><path d="M18,0 L8,-8 L-12,-8 L-12,8 L8,8 Z" fill="#fff" stroke="#0f172a" stroke-width="2"/><rect x="-7" y="-4.5" width="9" height="9" rx="1.5" fill="#f97316" stroke="#0f172a" stroke-width="1.2"/><path d="M-14,0 h-10" stroke="#e0f2fe" stroke-width="2" stroke-dasharray="2 3"/></g>`);
    }

    // skala, kompas, indikator ombak
    const target = 110 / sc;
    const sbSteps = [0.5, 1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000];
    let sb = sbSteps[0];
    for (const s of sbSteps) if (s <= target) sb = s;
    const sbPx = sb * sc;
    const bx = 16, by = H - 22;
    out.push(`<g pointer-events="none"><rect x="${bx - 6}" y="${by - 22}" width="${sbPx + 12 + 40}" height="34" rx="8" fill="#0b2a3c" fill-opacity=".55"/>
      <rect x="${bx}" y="${by}" width="${sbPx / 2}" height="5" fill="#fff"/><rect x="${bx + sbPx / 2}" y="${by}" width="${sbPx / 2}" height="5" fill="#0b2a3c" stroke="#fff" stroke-width="1"/>
      <text class="ov-t" x="${bx}" y="${by - 6}">0</text><text class="ov-t" x="${bx + sbPx}" y="${by - 6}" text-anchor="middle">${fmt(sb)} m</text></g>`);
    const kx = 34, ky = H - 78;
    out.push(`<g transform="translate(${kx},${ky})" pointer-events="none"><circle r="17" fill="#0b2a3c" fill-opacity=".55" stroke="#fff" stroke-opacity=".5"/><path d="M0,-13 L5,2 L0,-1 L-5,2 Z" fill="#ef4444"/><path d="M0,13 L5,-2 L0,1 L-5,-2 Z" fill="#fff"/><text class="ov-t" y="-21" text-anchor="middle" style="font-weight:800">U</text></g>`);
    if (waving) {
      const wx = 80, wy = H - 78;
      out.push(`<g transform="translate(${wx},${wy})" pointer-events="none"><circle r="17" fill="#0b2a3c" fill-opacity=".55" stroke="#7dd3fc" stroke-opacity=".8"/><g transform="rotate(${trDeg.toFixed(1)})"><path d="M-11,0 H8 M3,-5 L9,0 L3,5" fill="none" stroke="#7dd3fc" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></g><text class="ov-t" y="-21" text-anchor="middle">Ombak</text></g>`);
    }

    return out.join('');
  }

  function renderCanvas() {
    const svg = $('#canvas');
    svg.setAttribute('viewBox', `0 0 ${ui.W} ${ui.H}`);
    svg.innerHTML = buildSvg({ W: ui.W, H: ui.H, view: ui.view, interactive: true });
    if (ui.anim && performance.now() - ui.anim.t0 >= ui.anim.dur) ui.anim = null;
    if (ui.anim || ui.waveOn) schedule();
  }

  /* ================= tampilan (view) ================= */
  const s2w = (x, y) => ({ x: (x - ui.W / 2) / ui.view.scale + ui.view.cx, y: (y - ui.H / 2) / ui.view.scale + ui.view.cy });
  const clampScale = s => clamp(s, 0.05, 400);
  function zoomAt(p, f) {
    const w = s2w(p.x, p.y);
    const sc = clampScale(ui.view.scale * f);
    ui.view.scale = sc;
    ui.view.cx = w.x - (p.x - ui.W / 2) / sc;
    ui.view.cy = w.y - (p.y - ui.H / 2) / sc;
    schedule();
  }

  function contentPoints() {
    const pts = [];
    state.objects.forEach(o => { const w = worldPts(o); if (w) pts.push(...w); });
    const RA = ui.R && !ui.R.empty ? ui.R : null;
    if (RA) for (const R of RA.layers) {
      pts.push(...R.ringD.pts, ...R.staticPos);
      const ext = 3;
      R.ringD.pts.forEach((p, i) => { if (i % 8 === 0) { const q = G.pointAt(R.ringD, R.ringD.cum[i]); pts.push({ x: p.x + Math.sin(q.ang) * ext, y: p.y - Math.cos(q.ang) * ext }); } });
    }
    return pts;
  }
  function fitFor(W, H, pad) {
    const pts = contentPoints();
    if (!pts.length) return { cx: 0, cy: 0, scale: 8 };
    let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
    pts.forEach(p => { minx = Math.min(minx, p.x); maxx = Math.max(maxx, p.x); miny = Math.min(miny, p.y); maxy = Math.max(maxy, p.y); });
    const aw = Math.max(40, W - pad.l - pad.r), ah = Math.max(40, H - pad.t - pad.b);
    const sc = clampScale(Math.min(aw / Math.max(maxx - minx, 1), ah / Math.max(maxy - miny, 1)));
    const wx = (minx + maxx) / 2, wy = (miny + maxy) / 2;
    return { scale: sc, cx: wx - (pad.l + aw / 2 - W / 2) / sc, cy: wy - (pad.t + ah / 2 - H / 2) / sc };
  }
  function fitView() {
    if (dirty) { ui.R = compute(); }
    const small = ui.W < 520;
    ui.view = fitFor(ui.W, ui.H, { l: small ? 24 : 40, r: small ? 64 : 80, t: small ? 74 : 80, b: small ? 40 : 56 });
    schedule();
  }

  /* ================= interaksi kanvas ================= */
  function snapV(v) { return ui.snap ? Math.round(v * 2) / 2 : r3(v); }
  function snapW(w) { return { x: snapV(w.x), y: snapV(w.y) }; }
  const getObj = id => state.objects.find(o => o.id === id);

  function setupCanvas() {
    const svg = $('#canvas');
    const ptrs = new Map();
    let g = null;
    const loc = e => { const r = svg.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };

    svg.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1) return;
      const p = loc(e);
      ptrs.set(e.pointerId, p);
      try { svg.setPointerCapture(e.pointerId); } catch (_) { /* */ }
      if (ptrs.size === 2) {
        const [a, b] = [...ptrs.values()];
        g = { type: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, s0: ui.view.scale, mid: s2w((a.x + b.x) / 2, (a.y + b.y) / 2) };
        return;
      }
      if (ptrs.size > 2) return;
      const t = e.target && e.target.closest ? e.target.closest('[data-role]') : null;
      const role = t ? t.dataset.role : null;
      const base = { start: p, moved: false, cx0: ui.view.cx, cy0: ui.view.cy };
      if (ui.drawing) { g = Object.assign({ type: 'draw' }, base); return; }
      if (e.button === 1) { g = Object.assign({ type: 'pan' }, base); return; }
      if (role === 'pin') { g = Object.assign({ type: 'pin', kind: t.dataset.kind, idx: t.dataset.idx === '' ? -1 : +t.dataset.idx, layer: +t.dataset.layer || 0 }, base); return; }
      if (role === 'vertex') { g = Object.assign({ type: 'vertex', id: t.dataset.id, idx: +t.dataset.idx }, base); return; }
      if (role === 'rotate') { g = Object.assign({ type: 'rotate', id: t.dataset.id }, base); return; }
      if (role === 'obj') {
        const o = getObj(t.dataset.id);
        if (o) {
          if (ui.sel !== o.id) select(o.id, true);
          g = Object.assign({ type: 'move', id: o.id, w0: s2w(p.x, p.y), x0: o.x, y0: o.y }, base);
          return;
        }
      }
      g = Object.assign({ type: 'pan' }, base);
    });

    svg.addEventListener('pointermove', e => {
      const p = loc(e);
      if (ui.drawing && e.pointerType === 'mouse' && !ptrs.size) { ui.hover = snapW(s2w(p.x, p.y)); schedule(); }
      if (!ptrs.has(e.pointerId)) return;
      ptrs.set(e.pointerId, p);
      if (!g) return;
      if (g.type === 'pinch') {
        if (ptrs.size < 2) return;
        const [a, b] = [...ptrs.values()];
        const sc = clampScale(g.s0 * Math.hypot(a.x - b.x, a.y - b.y) / g.d0);
        const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        ui.view.scale = sc;
        ui.view.cx = g.mid.x - (m.x - ui.W / 2) / sc;
        ui.view.cy = g.mid.y - (m.y - ui.H / 2) / sc;
        schedule();
        return;
      }
      if (!g.moved && Math.hypot(p.x - g.start.x, p.y - g.start.y) > 4) g.moved = true;
      if (!g.moved) return;
      const o = g.id ? getObj(g.id) : null;
      switch (g.type) {
        case 'pan':
        case 'draw':
          ui.view.cx = g.cx0 - (p.x - g.start.x) / ui.view.scale;
          ui.view.cy = g.cy0 - (p.y - g.start.y) / ui.view.scale;
          if (g.type === 'draw' && e.pointerType === 'mouse') ui.hover = snapW(s2w(p.x, p.y));
          schedule();
          break;
        case 'pin': {
          if (!ui.R || ui.R.empty) break;
          const R = ui.R.layers[g.layer] || ui.R;
          if (!R.T) break;
          const pct = Math.round(G.nearestS(R.ringD, s2w(p.x, p.y)) / R.T * 1000) / 10 % 100;
          if (g.kind === 'start') state.startPos = pct;
          else if (g.kind === 'end') state.endPos = pct;
          else if (g.idx >= 0 && g.idx < state.anchors.length) state.anchors[g.idx] = pct;
          syncInput('[data-scope=g][data-key=startPos]', state.startPos);
          syncInput('[data-scope=g][data-key=endPos]', state.endPos);
          changed();
          break;
        }
        case 'move': {
          if (!o) break;
          const w = s2w(p.x, p.y);
          o.x = snapV(g.x0 + w.x - g.w0.x);
          o.y = snapV(g.y0 + w.y - g.w0.y);
          syncObjInputs(o); changed();
          break;
        }
        case 'vertex': {
          if (!o) break;
          o.p.pts[g.idx] = toLocal(o, snapW(s2w(p.x, p.y)));
          syncVtxInputs(o, g.idx); changed();
          break;
        }
        case 'rotate': {
          if (!o) break;
          const cx = (o.x - ui.view.cx) * ui.view.scale + ui.W / 2, cy = (o.y - ui.view.cy) * ui.view.scale + ui.H / 2;
          let a = Math.atan2(p.x - cx, -(p.y - cy)) / RAD;
          a = ui.snap ? Math.round(a / 5) * 5 : Math.round(a * 10) / 10;
          if (a > 180) a -= 360;
          o.rot = a;
          syncObjInputs(o); changed();
          break;
        }
      }
    });

    const end = e => {
      if (!ptrs.has(e.pointerId)) return;
      ptrs.delete(e.pointerId);
      if (!g) return;
      if (g.type === 'pinch') { g = null; return; }
      if (e.type === 'pointerup' && !g.moved) {
        if (g.type === 'pan' && ui.sel) select(null, true);
        if (g.type === 'draw') { const p = loc(e); addDrawPoint(s2w(p.x, p.y)); }
        if (g.type === 'pin') { switchTab('moor'); toast('Geser titik tambat di sepanjang lintasan boom'); }
      }
      if (g.type === 'pin' && g.moved) renderMoorTab();
      g = null;
    };
    svg.addEventListener('pointerup', end);
    svg.addEventListener('pointercancel', end);
    svg.addEventListener('pointerleave', () => { if (ui.drawing && !ptrs.size) { ui.hover = null; schedule(); } });
    svg.addEventListener('wheel', e => { e.preventDefault(); const p = loc(e); zoomAt(p, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015))); }, { passive: false });

    const ro = new ResizeObserver(() => {
      const r = $('#stage').getBoundingClientRect();
      const first = !ui.sized;
      ui.W = Math.max(50, Math.round(r.width)); ui.H = Math.max(50, Math.round(r.height));
      if (first) { ui.sized = true; fitView(); }
      schedule();
    });
    ro.observe($('#stage'));
  }

  /* ---- mode menggambar bebas ---- */
  function startDrawing() {
    ui.drawing = { pts: [] };
    ui.hover = null;
    $('#stage').classList.add('drawing');
    $('#drawBar').hidden = false;
    updateDrawInfo();
    select(null, true);
    if (isMobile()) $('#stage').scrollIntoView({ behavior: 'smooth' });
    schedule();
  }
  function updateDrawInfo() {
    const n = ui.drawing ? ui.drawing.pts.length : 0;
    let len = 0;
    for (let i = 1; i < n; i++) len += G.dist(ui.drawing.pts[i - 1], ui.drawing.pts[i]);
    const per = n >= 2 ? ` · ${fmt(len, 1)} m` : '';
    $('#drawInfo').textContent = n === 0 ? 'Ketuk kanvas untuk menambah titik (grid 0,5 m)' : `${n} titik${per}${n >= 3 ? ' · ketuk titik pertama / Selesai' : ''}`;
  }
  function addDrawPoint(w) {
    const d = ui.drawing;
    if (!d) return;
    const p = snapW(w);
    if (d.pts.length >= 3) {
      const f = d.pts[0];
      if (Math.hypot(f.x - p.x, f.y - p.y) * ui.view.scale < 16) { finishDrawing(); return; }
    }
    const l = d.pts[d.pts.length - 1];
    if (l && Math.abs(l.x - p.x) < 1e-9 && Math.abs(l.y - p.y) < 1e-9) return;
    d.pts.push(p);
    updateDrawInfo();
    schedule();
  }
  function stopDrawing() {
    ui.drawing = null; ui.hover = null;
    $('#stage').classList.remove('drawing');
    $('#drawBar').hidden = true;
    schedule();
  }
  function finishDrawing() {
    const d = ui.drawing;
    if (!d) return;
    if (d.pts.length < 3) { toast('Minimal 3 titik untuk membuat bentuk'); return; }
    const c = G.centroid(d.pts);
    const o = makeObj('polygon', { name: uniqueName('Area'), x: r3(c.x), y: r3(c.y), p: { pts: d.pts.map(q => ({ x: r3(q.x - c.x), y: r3(q.y - c.y) })) } });
    state.objects.push(o);
    stopDrawing();
    ui.sel = o.id;
    switchTab('area');
    renderAreaTab();
    changed();
    toast('Bentuk bebas ditambahkan – titik bisa digeser');
  }

  /* ================= panel: Area ================= */
  function uniqueName(base) {
    const names = new Set(state.objects.map(o => o.name));
    if (!names.has(base)) return base;
    let i = 2;
    while (names.has(`${base} ${i}`)) i++;
    return `${base} ${i}`;
  }

  function numField(f, scope, id, key, value, extra = '') {
    const v = Number.isFinite(value) ? r3(value) : '';
    return `<label class="field"><span>${f.label}</span><div class="input-unit"><input type="number" inputmode="decimal" step="${f.step}" ${f.min != null ? `min="${f.min}"` : ''} ${f.max != null ? `max="${f.max}"` : ''} data-scope="${scope}" ${id ? `data-id="${id}"` : ''} data-key="${key}" value="${v}" ${extra}><em>${f.unit}</em></div></label>`;
  }

  function renderAreaTab() {
    const el = $('#tab-area');
    const scrollTop = el.scrollTop;
    el.innerHTML = `
      <section class="card">
        <h3>Info Rencana</h3>
        <label class="field"><span>Nama rencana / lokasi</span><input type="text" data-scope="g" data-key="title" value="${esc(state.title)}" placeholder="mis. Flare WPS-1, Lapangan …"></label>
        <label class="field"><span>Disusun oleh</span><input type="text" data-scope="g" data-key="author" value="${esc(state.author)}" placeholder="Nama / fungsi (untuk laporan)"></label>
        <label class="field" style="margin-bottom:0"><span>Keterangan pekerjaan</span><textarea rows="2" data-scope="g" data-key="notes" placeholder="mis. Pekerjaan workover sumur X, durasi 3 hari">${esc(state.notes)}</textarea></label>
      </section>
      <section class="card" id="cardParams">
        <h3>Parameter Lintasan Boom</h3>
        <div class="field-row">
          ${numField(F('clearance', 'Jarak aman dari struktur', 'm', { step: 0.5, min: 0, max: 500 }), 'g', null, 'clearance', state.clearance)}
          ${numField(F('slack', 'Kelonggaran (slack)', '%', { step: 1, min: 0, max: 300 }), 'g', null, 'slack', state.slack)}
        </div>
        <input type="range" min="0" max="30" step="0.5" data-scope="g" data-key="clearance" value="${state.clearance}" aria-label="Jarak aman">
        <div class="field-row">
          <label class="field"><span>Jumlah lapis boom</span><select data-scope="g" data-key="layers">
            <option value="1" ${state.layers === 1 ? 'selected' : ''}>1 lapis</option>
            <option value="2" ${state.layers === 2 ? 'selected' : ''}>2 lapis (cadangan bila lapis 1 bocor)</option>
            <option value="3" ${state.layers === 3 ? 'selected' : ''}>3 lapis</option></select></label>
          ${state.layers > 1 ? numField(F('layerGap', 'Jarak antar lapis', 'm', { step: 0.5, min: 0.5, max: 50 }), 'g', null, 'layerGap', state.layerGap) : '<div></div>'}
        </div>
        <p class="hint">Jarak aman = jarak boom dari tepi struktur. Slack = cadangan panjang karena boom melengkung kena arus/angin &amp; tidak bisa ditarik lurus.</p>
      </section>
      <section class="card" id="cardShapes">
        <h3>Tambah Struktur / Area</h3>
        <div class="shape-grid">${Object.entries(SHAPES).map(([k, s]) => `<button class="shape-btn" data-act="add" data-type="${k}">${shapeIcon(k)}<b>${s.name}</b><small>${s.desc}</small></button>`).join('')}</div>
      </section>
      <section class="card">
        <h3>Daftar Objek <span class="count">${state.objects.length}</span></h3>
        ${state.objects.length ? state.objects.map(objCard).join('') : '<p class="empty">Belum ada objek. Tambahkan bentuk di atas.</p>'}
        ${state.objects.length > 1 ? '<p class="hint">Jika ada beberapa objek, boom melingkari semuanya sekaligus (satu lingkaran).</p>' : ''}
      </section>
      <p class="credit">Dibuat oleh ${esc(AUTHOR)} · <button type="button" data-act="about">Tentang, kontak &amp; donasi</button></p>`;
    el.scrollTop = scrollTop;
  }

  function objCard(o) {
    const S = SHAPES[o.type];
    const sel = o.id === ui.sel;
    const valid = !!localPts(o);
    return `<div class="obj ${sel ? 'sel' : ''} ${valid ? '' : 'invalid'}" data-obj="${o.id}">
      <button class="obj-head" data-act="select" data-id="${o.id}">${shapeIcon(o.type)}
        <span class="obj-title"><b data-name="${o.id}">${esc(o.name)}</b><small data-summary="${o.id}">${S.name} · ${valid ? S.summary(o.p) : 'ukuran tidak valid'}</small></span>
        <span class="chev">›</span></button>
      ${sel ? objEditor(o) : ''}
    </div>`;
  }

  function objEditor(o) {
    const S = SHAPES[o.type];
    let h = `<div class="obj-body">
      <label class="field" style="margin-top:10px"><span>Nama</span><input type="text" data-scope="obj" data-id="${o.id}" data-key="name" value="${esc(o.name)}"></label>
      <label class="field"><span>Peran objek</span><select data-scope="obj" data-id="${o.id}" data-key="role">
        <option value="area" ${isObstacle(o) ? '' : 'selected'}>Area yang dilingkari boom</option>
        <option value="obstacle" ${isObstacle(o) ? 'selected' : ''}>Penghalang padat (tidak dilingkari, tidak bisa ditembus)</option></select></label>
      ${isObstacle(o) ? '<p class="hint" style="margin-top:-4px">Boom akan menabrak / membelok di sekitar objek ini. Bisa juga dipakai sebagai titik ikat tali "ke struktur".</p>' : `<label class="field"><span>Jenis struktur</span><select data-scope="obj" data-id="${o.id}" data-key="open">
        <option value="1" ${o.open ? 'selected' : ''}>Rangka terbuka / kaki-kaki (boom bisa masuk ke bawah)</option>
        <option value="0" ${o.open ? '' : 'selected'}>Padat (boom tidak bisa masuk)</option></select></label>`}`;
    if (o.type === 'isosceles') {
      h += `<label class="field"><span>Cara input ukuran</span><select data-scope="obj" data-id="${o.id}" data-key="p.mode">
        <option value="bs" ${o.p.mode === 'bs' ? 'selected' : ''}>Alas + Kaki</option>
        <option value="bh" ${o.p.mode === 'bh' ? 'selected' : ''}>Alas + Tinggi</option>
        <option value="sa" ${o.p.mode === 'sa' ? 'selected' : ''}>Kaki + Sudut puncak</option></select></label>`;
    }
    const fields = S.fields(o.p);
    if (fields.length) h += `<div class="field-row">${fields.map(f => numField(f, 'obj', o.id, 'p.' + f.k, o.p[f.k])).join('')}</div>`;
    if (o.type === 'polygon') {
      h += `<div class="sub">Titik sudut (relatif ke pusat, m)</div>
        <div class="vtx vtx-head"><b>#</b><span>X</span><span>Y</span><span></span></div>
        ${o.p.pts.map((q, i) => `<div class="vtx"><b>${i + 1}</b>
          <input type="number" inputmode="decimal" step="0.5" data-scope="vtx" data-id="${o.id}" data-idx="${i}" data-key="x" value="${r3(q.x)}" aria-label="X titik ${i + 1}">
          <input type="number" inputmode="decimal" step="0.5" data-scope="vtx" data-id="${o.id}" data-idx="${i}" data-key="y" value="${r3(q.y)}" aria-label="Y titik ${i + 1}">
          <button class="icon-btn danger" data-act="vdel" data-id="${o.id}" data-idx="${i}" title="Hapus titik">${ICON.trash}</button></div>`).join('')}
        <button class="btn sm dashed" data-act="vadd" data-id="${o.id}">+ Tambah titik</button>
        <p class="hint">Tip: geser titik putih langsung di kanvas.</p>`;
    }
    h += `<div class="sub">Posisi &amp; arah</div>
      <div class="field-row three">
        ${numField(F('x', 'X (timur)', 'm', { min: null }), 'obj', o.id, 'x', o.x)}
        ${numField(F('y', 'Y (selatan)', 'm', { min: null }), 'obj', o.id, 'y', o.y)}
        ${numField(F('rot', 'Rotasi', '°', { step: 1, min: null }), 'obj', o.id, 'rot', o.rot)}
      </div>
      <input type="range" min="-180" max="180" step="1" data-scope="obj" data-id="${o.id}" data-key="rot" value="${o.rot}" aria-label="Rotasi">
      <div class="sub">Ukuran turunan</div>
      <div class="derived" data-derived="${o.id}">${derivedHTML(o)}</div>
      <div class="row-actions">
        <button class="btn sm" data-act="dup" data-id="${o.id}">${ICON.copy} Duplikat</button>
        <button class="btn sm danger" data-act="del" data-id="${o.id}">${ICON.trash} Hapus</button>
      </div>
    </div>`;
    return h;
  }

  function derivedHTML(o) {
    const S = SHAPES[o.type];
    const L = localPts(o);
    if (!L) return `<div class="warn">⚠ ${S.invalid}</div>`;
    const cells = S.info(o.p).map(([k, v, u]) => `<div><span>${k}</span><b>${fmt(v, u === '°' ? 1 : 2)}${u ? ' ' + u : ''}</b></div>`);
    if (isObstacle(o)) { cells.push('<div class="wide"><span>Penghalang padat</span><b>Tidak dilingkari boom</b></div>'); return cells.join(''); }
    const hp = G.perimeter(G.convexHull(L));
    const need = (hp + TAU * state.clearance) * (1 + state.slack / 100);
    cells.push(`<div class="wide"><span>Kebutuhan boom jika hanya objek ini (lingkaran penuh)</span><b>${fmt(need, 1)} m</b></div>`);
    return cells.join('');
  }

  function renderDerived() {
    $$('[data-derived]').forEach(el => { const o = getObj(el.dataset.derived); if (o) el.innerHTML = derivedHTML(o); });
    $$('[data-summary]').forEach(el => {
      const o = getObj(el.dataset.summary);
      if (!o) return;
      const S = SHAPES[o.type];
      const valid = !!localPts(o);
      el.textContent = `${S.name} · ${valid ? S.summary(o.p) : 'ukuran tidak valid'}`;
      el.closest('.obj').classList.toggle('invalid', !valid);
    });
  }

  function select(id, fromCanvas) {
    ui.sel = id;
    renderAreaTab();
    schedule();
    if (fromCanvas && id && ui.tab === 'area') {
      const card = $(`[data-obj="${id}"]`);
      if (card) card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }

  function syncInput(selector, value) {
    $$(selector).forEach(el => { if (el !== document.activeElement) el.value = value; });
  }
  function syncObjInputs(o) {
    syncInput(`[data-scope=obj][data-id="${o.id}"][data-key=x]`, r3(o.x));
    syncInput(`[data-scope=obj][data-id="${o.id}"][data-key=y]`, r3(o.y));
    syncInput(`[data-scope=obj][data-id="${o.id}"][data-key=rot]`, r3(o.rot));
  }
  function syncVtxInputs(o, i) {
    syncInput(`[data-scope=vtx][data-id="${o.id}"][data-idx="${i}"][data-key=x]`, r3(o.p.pts[i].x));
    syncInput(`[data-scope=vtx][data-id="${o.id}"][data-idx="${i}"][data-key=y]`, r3(o.p.pts[i].y));
  }

  function addObject(type) {
    if (type === 'polygon') { startDrawing(); return; }
    const S = SHAPES[type];
    let c = ui.R && !ui.R.empty && state.objects.length ? freeSpot() : { x: snapV(ui.view.cx), y: snapV(ui.view.cy) };
    const extra = {};
    if ((type === 'pile' || type === 'pileRow') && ui.R && !ui.R.empty) {
      const east = ui.R.ringD.pts.reduce((a, b) => (b.x > a.x ? b : a));
      c = { x: snapV(east.x), y: snapV(east.y) };
      if (type === 'pileRow') extra.rot = 90;
    }
    const o = makeObj(type, Object.assign({ name: uniqueName(S.defName), x: c.x, y: c.y }, extra));
    state.objects.push(o);
    ui.sel = o.id;
    renderAreaTab();
    changed();
    requestAnimationFrame(() => { if (!objVisible(o)) fitView(); });
    toast(S.defRole === 'obstacle' ? `${S.name} ditambahkan di jalur boom – geser untuk lihat boom menabrak / membelok` : `${S.name} ditambahkan`);
  }
  function freeSpot() {
    let maxx = -Infinity, cy = 0, n = 0;
    state.objects.forEach(o => { const w = worldPts(o); if (w) { w.forEach(p => { maxx = Math.max(maxx, p.x); }); cy += o.y; n++; } });
    return n ? { x: snapV(maxx + 12), y: snapV(cy / n) } : { x: 0, y: 0 };
  }
  function inView(p) {
    const x = (p.x - ui.view.cx) * ui.view.scale + ui.W / 2, y = (p.y - ui.view.cy) * ui.view.scale + ui.H / 2;
    return x > 0 && x < ui.W && y > 0 && y < ui.H;
  }
  function objVisible(o) { const w = worldPts(o); return !w || w.every(inView); }

  /* ================= panel: Stok ================= */
  function renderStockTab() {
    const el = $('#tab-stock');
    const auto = state.mode === 'auto';
    el.innerHTML = `
      <section class="card" id="cardStock">
        <h3>Stok Oil Boom Tersedia</h3>
        <div class="stock-list">${state.stock.map(stockRow).join('') || '<p class="empty">Belum ada stok boom.</p>'}</div>
        <button class="btn sm dashed" data-act="stock-add">+ Tambah jenis boom</button>
        <p class="hint">Isi panjang per segmen (section) dan jumlah unit yang ada di gudang / kapal. Contoh: 2 unit × 15 m.</p>
      </section>
      <section class="card" id="cardMode">
        <h3>Cara Pemilihan</h3>
        <div class="seg">
          <button data-act="mode" data-v="auto" class="${auto ? 'on' : ''}">Otomatis (optimal)</button>
          <button data-act="mode" data-v="manual" class="${auto ? '' : 'on'}">Manual (coba sendiri)</button>
        </div>
        ${auto ? `<label class="field"><span>Prioritas kombinasi</span><select data-scope="g" data-key="objective">
            <option value="excess" ${state.objective === 'excess' ? 'selected' : ''}>Sisa panjang paling sedikit</option>
            <option value="pieces" ${state.objective === 'pieces' ? 'selected' : ''}>Jumlah segmen paling sedikit</option></select></label>
            <p class="hint">Aplikasi mencari kombinasi stok yang cukup untuk melingkari area.</p>`
        : '<p class="hint">Atur jumlah yang dipakai dengan tombol − / + di setiap jenis boom. Kanvas langsung menampilkan hasilnya (misal: cukup 1 atau perlu 2?).</p>'}
      </section>
      <section class="card">
        <h3>Pengaturan Lanjutan</h3>
        ${numField(F('joinLoss', 'Panjang hilang per sambungan (overlap konektor)', 'm', { step: 0.1, min: 0, max: 20 }), 'g', null, 'joinLoss', state.joinLoss)}
        <p class="hint">Isi 0 bila konektor disambung ujung-ke-ujung tanpa overlap.</p>
      </section>`;
    renderUseCounts();
  }

  function stockRow(t) {
    const manual = state.mode === 'manual';
    return `<div class="stock-row" data-stock="${t.id}" style="--c:${t.color}">
      <div class="stock-top">
        <input type="color" value="${t.color}" data-scope="stock" data-id="${t.id}" data-key="color" aria-label="Warna">
        <input type="text" class="stock-name" value="${esc(t.name)}" data-scope="stock" data-id="${t.id}" data-key="name" aria-label="Nama jenis boom">
        <button class="icon-btn danger" data-act="stock-del" data-id="${t.id}" title="Hapus jenis">${ICON.trash}</button>
      </div>
      <div class="stock-fields">
        ${numField(F('len', 'Panjang / segmen', 'm', { step: 0.5, min: 0.5 }), 'stock', t.id, 'len', t.len)}
        ${numField(F('qty', 'Stok tersedia', 'unit', { step: 1, min: 0 }), 'stock', t.id, 'qty', t.qty)}
        <div class="field use-field"><span>Dipakai</span>
          ${manual ? `<div class="stepper"><button data-act="use-dec" data-id="${t.id}" aria-label="Kurangi">−</button><input type="number" inputmode="numeric" min="0" step="1" data-scope="stock" data-id="${t.id}" data-key="use" value="${t.use}" aria-label="Jumlah dipakai"><button data-act="use-inc" data-id="${t.id}" aria-label="Tambah">+</button></div>`
        : `<div class="use-auto" data-use="${t.id}">–</div>`}
        </div>
      </div>
    </div>`;
  }

  function renderUseCounts() {
    const R = ui.R;
    state.stock.forEach((t, i) => {
      const el = $(`[data-use="${t.id}"]`);
      if (el) {
        const c = R && !R.empty ? R.counts[i] : 0;
        el.textContent = `${c} unit`;
        el.classList.toggle('on', c > 0);
      }
      const inp = $(`[data-scope=stock][data-id="${t.id}"][data-key=use]`);
      if (inp) inp.classList.toggle('over', t.use > t.qty);
    });
  }

  /* ================= panel: Tambat & Ombak ================= */
  function sortAnchors() {
    const T = ui.R && !ui.R.empty ? ui.R.T : 1;
    state.anchors.sort((a, b) => relOf(a, T) - relOf(b, T));
  }

  function renderMoorTab() {
    const el = $('#tab-moor');
    const scrollTop = el.scrollTop;
    sortAnchors();
    const open = state.ends === 'open';
    const R = ui.R && !ui.R.empty ? ui.R : null;
    const T = R ? R.T : 0;
    const tieSel = (key, val) => `<select data-scope="g" data-key="${key}">
        <option value="anchor" ${val === 'anchor' ? 'selected' : ''}>Jangkar / pelampung di laut</option>
        <option value="structure" ${val === 'structure' ? 'selected' : ''}>Diikat ke struktur (kaki / railing)</option></select>`;
    el.innerHTML = `
      <section class="card" id="cardEnds">
        <h3>Ujung Boom</h3>
        <div class="seg">
          <button data-act="ends" data-v="closed" class="${open ? '' : 'on'}">Tertutup (ujung disambung)</button>
          <button data-act="ends" data-v="open" class="${open ? 'on' : ''}">Terbuka (2 titik ikat)</button>
        </div>
        <p class="hint">${open ? 'Boom dipasang dari titik <b>A</b> ke titik <b>B</b> searah jarum jam. Sisi di antara B → A dianggap tertutup struktur (tidak dipasang boom).' : 'Kedua ujung boom disambung di titik <b>A</b>, membentuk lingkaran penuh.'}</p>
        <div class="pin-row"><i class="pin-dot" style="background:#22c55e">A</i><b>Ujung awal</b></div>
        <label class="field"><span>Posisi di lintasan <output data-out="startPos">${fmt(state.startPos, 1)}%</output></span><input type="range" min="0" max="100" step="0.5" data-scope="g" data-key="startPos" value="${state.startPos}"></label>
        <label class="field"><span>Diikat ke</span>${tieSel('startTie', state.startTie)}</label>
        ${open ? `<div class="pin-row"><i class="pin-dot" style="background:#ef4444">B</i><b>Ujung akhir</b></div>
        <label class="field"><span>Posisi di lintasan <output data-out="endPos">${fmt(state.endPos, 1)}%</output></span><input type="range" min="0" max="100" step="0.5" data-scope="g" data-key="endPos" value="${state.endPos}"></label>
        <label class="field"><span>Diikat ke</span>${tieSel('endTie', state.endTie)}</label>` : ''}
        <p class="hint">Tip: titik tambat (bulatan A${open ? ', B' : ''} &amp; nomor pasak) bisa langsung <b>digeser di kanvas</b>.</p>
      </section>
      <section class="card" id="cardAnchors">
        <h3>Pasak / Jangkar Tengah <span class="count">${state.anchors.length}</span></h3>
        ${state.anchors.length ? `<div class="anchor-list">${state.anchors.map((a, i) => `
          <div class="anchor-row"><i class="pin-dot" style="background:#fde047">${i + 1}</i>
            <div class="input-unit"><input type="number" inputmode="decimal" step="0.5" min="0" data-scope="anchor" data-idx="${i}" value="${T ? Math.round(relOf(a, T) * 10) / 10 : 0}" aria-label="Jarak pasak ${i + 1}"><em>m dari A</em></div>
            <button class="icon-btn danger" data-act="anchor-del" data-idx="${i}" title="Hapus pasak">${ICON.trash}</button></div>`).join('')}</div>`
        : '<p class="empty" style="padding:8px">Belum ada pasak. Boom hanya tertahan di ujungnya, jadi mudah terbawa ombak.</p>'}
        <div class="btn-row"><button class="btn sm" data-act="anchor-add">+ Tambah pasak</button><button class="btn sm danger" data-act="anchor-clear" ${state.anchors.length ? '' : 'disabled'}>Hapus semua</button></div>
        <div class="auto-row">
          ${numField(F('anchorSpacing', 'Pasang otomatis tiap', 'm', { step: 1, min: 1 }), 'g', null, 'anchorSpacing', state.anchorSpacing)}
          <button class="btn sm primary" data-act="anchor-auto">Atur otomatis</button>
        </div>
      </section>
      <section class="card">
        <h3>Bentang Antar Titik Tambat</h3>
        <div id="spanDynamic"></div>
      </section>
      <section class="card" id="cardWave">
        <h3>Simulasi Ombak &amp; Arus</h3>
        <button class="btn block ${ui.waveOn ? 'wave-on' : 'primary'}" data-act="wave">${ui.waveOn ? ICON.pause + ' Hentikan simulasi ombak' : ICON.play + ' Mulai simulasi ombak'}</button>
        <label class="field"><span>Tinggi ombak <output data-out="waveH">${fmt(state.waveH, 1)} m</output></span><input type="range" min="0" max="3" step="0.1" data-scope="g" data-key="waveH" value="${state.waveH}"></label>
        <label class="field"><span>Kekuatan arus / angin <output data-out="current">${fmt(state.current, 0)}%</output></span><input type="range" min="0" max="100" step="5" data-scope="g" data-key="current" value="${state.current}"></label>
        <label class="field"><span>Ombak datang dari <output data-out="waveDir">${dirName(state.waveDir)} (${fmt(state.waveDir, 0)}°)</output></span><input type="range" min="0" max="355" step="5" data-scope="g" data-key="waveDir" value="${state.waveDir}"></label>
        <label class="field"><span>Panjang boom saat bergerak</span><select data-scope="g" data-key="boomStretch">
          <option value="0" ${state.boomStretch ? '' : 'selected'}>Tetap (boom tidak elastis, realistis)</option>
          <option value="1" ${state.boomStretch ? 'selected' : ''}>Boleh memanjang-memendek (visual lama)</option></select></label>
        <p class="hint">Mode tetap: panjang boom tidak berubah, jadi gerakan di antara dua titik tambat dibatasi oleh kelonggaran (slack) yang ada. Bentang yang tegang nyaris tidak bergeser. Ini visualisasi sederhana, bukan perhitungan hidrodinamika.</p>
      </section>
      <section class="card">
        <h3>Tampilan Boom</h3>
        <label class="field"><span>Jika panjang boom berlebih</span>
          <select data-scope="g" data-key="excessView">
            <option value="slack" ${state.excessView === 'slack' ? 'selected' : ''}>Kendur alami (melengkung antar titik tambat)</option>
            <option value="expand" ${state.excessView === 'expand' ? 'selected' : ''}>Lingkaran melebar (boom mengambang lebih jauh)</option>
            <option value="overlap" ${state.excessView === 'overlap' ? 'selected' : ''}>Ujung ditumpuk / overlap (menyambung)</option>
          </select></label>
        <label class="field" style="margin-bottom:0"><span>Warna boom</span>
          <select data-scope="g" data-key="colorMode">
            <option value="segment" ${state.colorMode === 'segment' ? 'selected' : ''}>Beda warna tiap segmen (1, 2, 3 …)</option>
            <option value="type" ${state.colorMode === 'type' ? 'selected' : ''}>Sesuai warna jenis stok</option>
          </select></label>
      </section>`;
    el.scrollTop = scrollTop;
    renderMoorDynamic();
  }

  function renderMoorDynamic() {
    const box = $('#spanDynamic');
    const R = ui.R;
    if (R && !R.empty) {
      state.anchors.forEach((a, i) => syncInput(`[data-scope=anchor][data-idx="${i}"]`, Math.round(relOf(a, R.T) * 10) / 10));
    }
    $$('[data-out]').forEach(o => {
      const k = o.dataset.out;
      o.textContent = k === 'waveH' ? `${fmt(state.waveH, 1)} m` : k === 'current' ? `${fmt(state.current, 0)}%` : k === 'waveDir' ? `${dirName(state.waveDir)} (${fmt(state.waveDir, 0)}°)` : `${fmt(state[k], 1)}%`;
    });
    if (!box) return;
    if (!R || R.empty || !R.layers.some(L => L.boom.spans.length)) { box.innerHTML = '<p class="empty" style="padding:8px">Belum ada boom terpasang.</p>'; return; }
    const H = state.waveH;
    let warn = false;
    const rows = R.layers.map(L => (R.nLayers > 1 ? `<tr class="layer-h"><td colspan="4">Lapis ${L.li + 1}</td></tr>` : '') + L.boom.spans.map((sp, i) => {
      const A = swayAmp(sp, H);
      const c = state.current / 100;
      const inward = A + Math.max(0, curPush(sp, c) - sp.h * (1 - 0.5 * c));
      const risk = inward > L.d;
      if (risk) warn = true;
      return `<tr${risk ? ' class="risk"' : ''}><td><b>${i + 1}</b><small>${esc(sp.from.split(' – ')[0])} → ${esc(sp.to.split(' – ')[0])}</small></td><td>${fmt(sp.boomLen)} m</td><td>${fmt(sp.h)} m</td><td>± ${fmt(A)} m${risk ? ' ⚠' : ''}</td></tr>`;
    }).join('')).join('');
    box.innerHTML = `<table class="tbl"><thead><tr><th>Bentang</th><th>Panjang boom</th><th>Lengkung kendur</th><th>Ayunan ombak</th></tr></thead><tbody>${rows}</tbody></table>
      <p class="hint">${warn ? '⚠ Ada bentang yang bisa terdorong masuk melewati jarak aman (masuk ke bawah struktur rangka / menyentuh struktur padat). Tambah pasak, perpendek bentang, atau perbesar jarak aman.' : 'Bentang makin panjang = boom makin mudah bergeser. Tambah pasak untuk memperpendek bentang.'}</p>`;
  }

  function addAnchor() {
    const R = ui.R;
    if (!R || R.empty || !R.boom.spans.length) { state.anchors.push(50); renderMoorTab(); changed(); return; }
    // taruh di tengah bentang terpanjang
    const sp = R.boom.spans.reduce((a, b) => (b.L > a.L ? b : a));
    const rel = (sp.a + sp.b) / 2;
    const pct = ((state.startPos / 100 + rel / R.T) % 1) * 100;
    state.anchors.push(Math.round(pct * 10) / 10);
    renderMoorTab(); changed();
    toast(`Pasak ditambahkan di tengah bentang ${sp.i + 1}`);
  }
  function autoAnchors() {
    const R = ui.R;
    if (!R || R.empty) return;
    const sp = state.anchorSpacing;
    const cov = R.lay.covLen;
    const list = [];
    for (let s = sp; s < cov - sp * 0.5 && list.length < 200; s += sp) list.push(Math.round(((state.startPos / 100 + s / R.T) % 1) * 1000) / 10);
    state.anchors = list;
    renderMoorTab(); changed();
    toast(list.length ? `${list.length} pasak dipasang tiap ${fmt(sp)} m` : 'Lintasan terlalu pendek untuk jarak pasak ini');
  }

  /* ================= panel: Hasil ================= */
  function renderResults() {
    const el = $('#resultDynamic');
    const R = ui.R;
    const dot = $('#resultDot');
    dot.className = 'tab-dot' + (!R || R.empty ? '' : R.ok ? ' ok' : ' bad');
    if (!R || R.empty) {
      el.innerHTML = `<section class="card empty-state"><svg viewBox="0 0 24 24"><path d="M3 12c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/><path d="M3 17c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/><rect x="8" y="3" width="8" height="5" rx="1"/></svg>
        <p>${R && R.onlyObstacles ? 'Baru ada penghalang/tiang.<br>Tambahkan <b>area yang dilingkari boom</b> di tab Area.' : 'Belum ada struktur yang valid.<br>Tambahkan objek di tab <b>Area</b>.'}</p></section>`;
      return;
    }
    const sl = state.slack;
    const comp = R.counts.map((c, i) => (c > 0 ? `<span class="chip" style="--c:${state.stock[i].color}"><i></i>${c} × ${esc(state.stock[i].name)}</span>` : '')).join('')
      || '<span class="muted">Belum ada boom yang dipilih</span>';
    const warnInvalid = R.invalid.length ? `<section class="card" style="background:var(--bad-bg);color:var(--bad)">⚠ Objek dengan ukuran tidak valid diabaikan: <b>${R.invalid.map(o => esc(o.name)).join(', ')}</b></section>` : '';
    let verdictText;
    if (R.ok) verdictText = `Butuh <b>${fmt(R.req)} m</b>, dipasang <b>${fmt(R.effTotal)} m</b> &nbsp;(lebih ${fmt(R.surplus)} m)`;
    else verdictText = `Butuh <b>${fmt(R.req)} m</b>, ${R.nSeg ? `terpasang ${fmt(R.effTotal)} m` : 'belum ada boom'} — kurang <b>${fmt(-R.surplus)} m</b>`;
    let extra = '';
    if (!R.ok && state.mode === 'auto') extra = '<p class="small">Seluruh stok sudah dipakai tetapi masih kurang. Tambah stok boom atau kurangi jarak aman.</p>';
    if (!R.ok && state.mode === 'manual') { const tip = bestManualTip(R); if (tip) extra = `<p class="small">${tip}</p>`; }
    const segList = R.layers.map(L => {
      let cum = 0;
      const head = R.nLayers > 1 ? `<li class="layer-h">Lapis ${L.li + 1} · jarak ${fmt(L.d)} m · ${L.nSeg} segmen</li>` : '';
      return head + L.segs.map((sg, i) => {
        const a = cum; cum += sg.len;
        return `<li><i style="--c:${segColor(L, i)}"></i><b>#${L.segOffset + i + 1}</b><span class="nm">${esc(sg.t.name)}</span><small>${fmt(a)}–${fmt(cum)} m</small></li>`;
      }).join('');
    }).join('');
    const layerTable = R.nLayers > 1 ? `<table class="tbl" style="margin-top:10px"><thead><tr><th>Lapis</th><th>Lintasan</th><th>Butuh</th><th>Dipakai</th><th></th></tr></thead><tbody>
      ${R.layers.map(L => `<tr><td><b>${L.li + 1}</b><small>jarak ${fmt(L.d)} m</small></td><td>${fmt(L.P)} m</td><td>${fmt(L.req)} m</td><td>${fmt(L.effTotal)} m<small>${L.counts.map((c, i) => (c ? `${c}×${fmt(state.stock[i].len)}` : '')).filter(Boolean).join(' + ') || '–'}</small></td><td><span class="pill ${L.ok ? 'ok' : 'bad'}">${L.ok ? 'Cukup' : 'Kurang ' + fmt(-L.surplus) + ' m'}</span></td></tr>`).join('')}
      </tbody></table>` : '';
    const bulge = R.ok && R.effTotal > 0 ? `<section class="card">
        <h3>Kenapa boom terlihat melengkung?</h3>
        <p class="hint" style="margin-top:0">Kebutuhan dihitung dari <b>garis putus-putus</b> (lintasan paling rapat sejauh jarak aman), jadi menekan boom lebih rapat tidak mengurangi kebutuhan. Lengkungan di gambar adalah panjang boom yang <b>lebih</b> dari garis itu:</p>
        <div class="calc">
          <div class="calc-row"><span>Kelonggaran (slack ${fmt(sl)}%) – sengaja ditambahkan</span><b>${fmt(R.slackLen)} m</b></div>
          <div class="calc-row"><span>Kelebihan karena pembulatan segmen utuh</span><b>${fmt(R.roundLen)} m</b></div>
          <div class="calc-row total"><span>Total panjang lebih yang membuat lengkung</span><b>${fmt(R.slackLen + R.roundLen)} m</b></div>
        </div>
        <p class="hint">Agar lebih rapat: turunkan slack, pilih tampilan <b>“Ujung ditumpuk”</b> di tab Tambat (kelebihan pembulatan ditumpuk di ujung), tambah pasak, atau gunakan kombinasi panjang segmen yang lebih pas.</p>
      </section>` : '';
    const nMid = R.mids.filter(m => m.inCov).length;
    const calcRows = R.open
      ? `<div class="calc-row total"><span>Panjang lintasan dari A ke B</span><b>${fmt(R.P, 2)} m</b></div>`
      : `<div class="calc-row"><span>Keliling garis luar struktur (K)</span><b>${fmt(R.hullP, 2)} m</b></div>
         <div class="calc-row"><span>+ Busur jarak aman 2π × ${fmt(R.d, 2)} m</span><b>${fmt(TAU * R.d, 2)} m</b></div>
         <div class="calc-row total"><span>= Keliling lintasan boom</span><b>${fmt(R.P, 2)} m</b></div>`;

    el.innerHTML = `${warnInvalid}
      <section class="card verdict ${R.ok ? 'ok' : 'bad'}">
        <div class="verdict-icon">${R.ok ? '✓' : '!'}</div>
        <div><h2>${R.ok ? 'Stok CUKUP' : 'Stok KURANG'}</h2><p>${verdictText}</p>${extra}</div>
      </section>
      <section class="card">
        <h3>Komposisi Boom <span class="tag">${state.mode === 'auto' ? 'Otomatis' : 'Manual'}</span></h3>
        <div class="chips">${comp}</div>
        <div class="metrics">
          <div class="metric"><span>Jumlah segmen</span><b>${R.nSeg} <small>unit</small></b></div>
          <div class="metric"><span>Sambungan</span><b>${R.joints} <small>titik</small></b></div>
          <div class="metric"><span>Total panjang boom</span><b>${fmt(R.total)} <small>m</small></b></div>
          <div class="metric"><span>Titik tambat${R.nLayers > 1 ? ' / lapis' : ''}</span><b>${R.open ? 2 : 1} <small>ujung</small> + ${nMid} <small>pasak</small></b></div>
        </div>
      </section>
      <section class="card">
        <h3>Perhitungan Kebutuhan</h3>
        <div class="calc">
          ${calcRows}
          <div class="calc-row"><span>+ Kelonggaran ${fmt(sl)}%</span><b>${fmt(R.layers[0].req - R.P, 2)} m</b></div>
          <div class="calc-row total grand"><span>= ${R.nLayers > 1 ? 'Kebutuhan lapis 1' : 'Total kebutuhan boom (L)'}</span><b>${fmt(R.layers[0].req, 2)} m</b></div>
          ${R.nLayers > 1 ? `<div class="calc-row total grand"><span>= Total ${R.nLayers} lapis</span><b>${fmt(R.req, 2)} m</b></div>` : ''}
        </div>
        ${layerTable}
        <p class="hint">${R.open ? 'L = panjang lintasan A→B × (1 + slack)' : 'L = (K + 2π·d) × (1 + slack)'}${state.joinLoss > 0 ? ` · panjang efektif tiap segmen dikurangi ${fmt(state.joinLoss, 2)} m untuk sambungan` : ''}</p>
      </section>
      <section class="card">
        <h3>Jika Pakai Satu Jenis Saja</h3>
        ${R.perType.length ? `<table class="tbl"><thead><tr><th>Jenis boom</th><th>Butuh</th><th>Stok</th><th></th></tr></thead><tbody>
          ${R.perType.map(x => `<tr><td><b>${esc(x.t.name)}</b><small>${fmt(x.t.len)} m / segmen</small></td>
            <td>${Number.isFinite(x.need) ? `<b>${x.need}</b> unit<small>= ${fmt(x.need * x.t.len)} m</small>` : '–'}</td>
            <td>${x.t.qty} unit</td>
            <td>${Number.isFinite(x.need) ? `<span class="pill ${x.ok ? 'ok' : 'bad'}">${x.ok ? 'Cukup' : `Kurang ${x.need - x.t.qty}`}</span>` : ''}</td></tr>`).join('')}
        </tbody></table>` : '<p class="empty">Tambahkan stok boom di tab Stok Boom.</p>'}
      </section>
      ${bulge}
      ${R.nSeg ? `<section class="card"><h3>Urutan Pemasangan</h3><ol class="seg-list">${segList}</ol>
        <p class="hint">Warna &amp; nomor sama dengan di kanvas, dimulai dari titik A searah jarum jam.</p></section>` : ''}`;
  }

  function bestManualTip(R) {
    const need = -R.surplus;
    for (let i = 0; i < state.stock.length; i++) {
      const t = state.stock[i];
      const eff = t.len - state.joinLoss;
      if (eff <= 0) continue;
      const add = Math.ceil(need / eff - 1e-9);
      if (R.counts[i] + add <= t.qty) return `Saran: tambah <b>${add} × ${esc(t.name)}</b> supaya cukup.`;
    }
    return 'Stok yang ada belum cukup walau dipakai semua – coba mode Otomatis atau tambah stok.';
  }

  function renderStatus() {
    const chip = $('#statusChip');
    const R = ui.R;
    if (!R || R.empty) {
      chip.className = 'status-chip';
      chip.innerHTML = '<span class="st-text">Tambahkan struktur di tab <b>Area</b> untuk mulai</span>';
      return;
    }
    chip.className = 'status-chip ' + (R.ok ? 'ok' : 'bad');
    const comp = R.counts.map((c, i) => (c > 0 ? `${c}×${fmt(state.stock[i].len)} m` : '')).filter(Boolean).join(' + ') || 'tidak ada boom';
    chip.innerHTML = `<span class="st-badge">${R.ok ? '✓ CUKUP' : '✗ KURANG'}</span>
      <span class="st-text">Butuh <b>${fmt(R.req)} m</b> · pakai <b>${fmt(R.effTotal)} m</b><span class="st-sub">${comp}${R.ok ? ` · lebih ${fmt(R.surplus)} m` : ` · kurang ${fmt(-R.surplus)} m`}</span></span>`;
  }

  /* ================= tab ================= */
  const TABS = ['area', 'stock', 'moor', 'result'];
  function switchTab(tab) {
    ui.tab = tab;
    $$('.tabs [data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
    TABS.forEach(t => { $('#tab-' + t).hidden = t !== tab; });
  }

  function renderPanels() {
    renderAreaTab();
    renderStockTab();
    renderMoorTab();
    invalidate();
  }

  /* ================= event panel ================= */
  function setPath(obj, path, val) {
    const ks = path.split('.');
    let o = obj;
    for (let i = 0; i < ks.length - 1; i++) o = o[ks[i]];
    o[ks[ks.length - 1]] = val;
  }

  const G_LIMITS = { layerGap: [0.5, 50], clearance: [0, 500], slack: [0, 300], joinLoss: [0, 20], startPos: [0, 100], endPos: [0, 100], waveH: [0, 5], current: [0, 100], waveDir: [0, 360], anchorSpacing: [1, 500] };
  const G_TEXT = { title: 120, author: 80, notes: 600 };

  function handleBind(el) {
    const { scope, key, id } = el.dataset;
    const isNum = el.type === 'number' || el.type === 'range';
    let val = isNum ? num(el.value, NaN) : el.value;
    if (isNum && !Number.isFinite(val)) return;
    let rebuild = null;

    if (scope === 'g') {
      const lim = G_LIMITS[key];
      if (lim) val = clamp(val, lim[0], lim[1]);
      if (G_TEXT[key]) val = String(val).slice(0, G_TEXT[key]);
      if (key === 'layers') { val = Math.round(clamp(num(val, 1), 1, 3)); rebuild = 'area'; }
      if (key === 'boomStretch') val = val === '1';
      state[key] = val;
      if (key === 'startPos' || key === 'endPos') rebuild = null;
    } else if (scope === 'obj') {
      const o = getObj(id);
      if (!o) return;
      if (key === 'p.mode') {
        const d = isoDims(o.p);
        if (d.valid) Object.assign(o.p, { b: r3(d.b), s: r3(d.s), h: r3(d.h), a: r3(d.apex) });
        o.p.mode = val;
        rebuild = 'area';
      } else if (key === 'open') {
        o.open = val === '1';
      } else if (key === 'role') {
        o.role = val === 'obstacle' ? 'obstacle' : 'area';
        rebuild = 'area';
      } else if (key === 'name') {
        o.name = String(val).slice(0, 60);
        const n = $(`[data-name="${o.id}"]`);
        if (n) n.textContent = o.name;
      } else if (key.startsWith('p.')) {
        const k = key.slice(2);
        if (k === 'n') val = o.type === 'pileRow' ? Math.round(clamp(val, 2, 50)) : Math.round(clamp(val, 3, 24));
        else if (k === 'a') val = clamp(val, 0.1, 179.9);
        else val = Math.max(0, val);
        o.p[k] = val;
      } else {
        setPath(o, key, val);
      }
    } else if (scope === 'stock') {
      const t = state.stock.find(s => s.id === id);
      if (!t) return;
      if (key === 'len') val = clamp(val, 0.1, 1000);
      if (key === 'qty' || key === 'use') val = Math.round(clamp(val, 0, 10000));
      if (key === 'name') val = String(val).slice(0, 60);
      t[key] = val;
      if (key === 'color') { const row = $(`[data-stock="${t.id}"]`); if (row) row.style.setProperty('--c', val); }
    } else if (scope === 'vtx') {
      const o = getObj(id);
      if (!o || !o.p.pts[+el.dataset.idx]) return;
      o.p.pts[+el.dataset.idx][key] = val;
    } else if (scope === 'anchor') {
      const R = ui.R;
      const i = +el.dataset.idx;
      if (!R || R.empty || !R.T || i >= state.anchors.length) return;
      const m = clamp(val, 0, R.T);
      state.anchors[i] = Math.round(((state.startPos / 100 + m / R.T) % 1) * 10000) / 100;
      changed();
      return;
    }
    const sel = `[data-scope="${scope}"][data-key="${key}"]` + (id ? `[data-id="${id}"]` : '') + (el.dataset.idx ? `[data-idx="${el.dataset.idx}"]` : '');
    $$(sel).forEach(x => { if (x !== el && x.type !== 'select-one') x.value = isNum ? r3(val) : val; });
    if (rebuild === 'area') renderAreaTab();
    changed();
  }

  function setupPanel() {
    const panel = $('#panel');
    panel.addEventListener('input', e => {
      const el = e.target;
      if (!el.dataset || !el.dataset.scope || el.tagName === 'SELECT') return;
      handleBind(el);
    });
    panel.addEventListener('change', e => {
      const el = e.target;
      if (!el.dataset || !el.dataset.scope) return;
      if (el.tagName === 'SELECT') handleBind(el);
      else if (el.type === 'number') {
        const { scope, key, id } = el.dataset;
        if (scope === 'stock') { const t = state.stock.find(s => s.id === id); if (t) el.value = t[key]; }
        if (scope === 'g' && key in state) el.value = r3(state[key]);
        if (scope === 'anchor') { sortAnchors(); renderMoorTab(); }
      }
    });
    panel.addEventListener('click', e => {
      const b = e.target.closest('[data-act], [data-tab]');
      if (!b || b.disabled) return;
      if (b.dataset.tab) { switchTab(b.dataset.tab); return; }
      const id = b.dataset.id;
      switch (b.dataset.act) {
        case 'add': addObject(b.dataset.type); break;
        case 'select': select(ui.sel === id ? null : id); break;
        case 'dup': {
          const o = getObj(id); if (!o) break;
          const c = JSON.parse(JSON.stringify(o));
          c.id = uid(); c.name = uniqueName(o.name.replace(/ \d+$/, '')); c.x = snapV(o.x + 5); c.y = snapV(o.y + 5);
          state.objects.push(c); ui.sel = c.id; renderAreaTab(); changed(); toast('Objek diduplikat');
          break;
        }
        case 'del': {
          const o = getObj(id); if (!o) break;
          state.objects = state.objects.filter(x => x.id !== id);
          if (ui.sel === id) ui.sel = null;
          renderAreaTab(); changed(); toast(`“${o.name}” dihapus – Urungkan untuk batal`);
          break;
        }
        case 'vadd': {
          const o = getObj(id); if (!o) break;
          const pts = o.p.pts; const a = pts[pts.length - 1], z = pts[0];
          pts.push({ x: r3((a.x + z.x) / 2), y: r3((a.y + z.y) / 2) });
          renderAreaTab(); changed();
          break;
        }
        case 'vdel': {
          const o = getObj(id); if (!o) break;
          if (o.p.pts.length <= 3) { toast('Bentuk minimal 3 titik'); break; }
          o.p.pts.splice(+b.dataset.idx, 1);
          renderAreaTab(); changed();
          break;
        }
        case 'stock-add': {
          const lastLen = state.stock.length ? state.stock[state.stock.length - 1].len : 15;
          const len = lastLen + 5;
          state.stock.push({ id: uid(), name: `Oil Boom ${fmt(len)} m`, len, qty: 2, use: 0, color: COLORS[state.stock.length % COLORS.length] });
          renderStockTab(); changed();
          break;
        }
        case 'stock-del': {
          const t = state.stock.find(s => s.id === id);
          state.stock = state.stock.filter(s => s.id !== id);
          renderStockTab(); changed();
          if (t) toast(`“${t.name}” dihapus`);
          break;
        }
        case 'use-inc':
        case 'use-dec': {
          const t = state.stock.find(s => s.id === id); if (!t) break;
          const nv = clamp(t.use + (b.dataset.act === 'use-inc' ? 1 : -1), 0, 10000);
          if (b.dataset.act === 'use-inc' && nv > t.qty) { toast(`Stok ${t.name} hanya ${t.qty} unit`); break; }
          t.use = nv;
          syncInput(`[data-scope=stock][data-id="${id}"][data-key=use]`, nv);
          changed();
          break;
        }
        case 'mode': {
          const v = b.dataset.v;
          if (v === state.mode) break;
          if (v === 'manual' && ui.lastAutoCounts) state.stock.forEach((t, i) => { t.use = ui.lastAutoCounts[i] || 0; });
          state.mode = v;
          renderStockTab(); changed();
          toast(v === 'manual' ? 'Mode manual: atur jumlah dengan − / +' : 'Mode otomatis: kombinasi terbaik dipilih');
          break;
        }
        case 'ends': {
          const v = b.dataset.v;
          if (v === state.ends) break;
          state.ends = v;
          if (v === 'open' && Math.abs(state.endPos - state.startPos) < 1) state.endPos = (state.startPos + 50) % 100;
          renderMoorTab(); changed();
          toast(v === 'open' ? 'Mode terbuka: geser titik A dan B di kanvas' : 'Mode tertutup: ujung boom disambung di titik A');
          break;
        }
        case 'anchor-add': addAnchor(); break;
        case 'anchor-del': state.anchors.splice(+b.dataset.idx, 1); renderMoorTab(); changed(); break;
        case 'anchor-clear': state.anchors = []; renderMoorTab(); changed(); toast('Semua pasak dihapus'); break;
        case 'anchor-auto': autoAnchors(); break;
        case 'wave': toggleWave(); break;
        case 'play': playSim(); break;
        case 'pdf': exportPDF(); break;
        case 'docx': exportDOCX(); break;
        case 'png': exportPNG(); break;
        case 'print': printReport(); break;
        case 'about': openAbout(); break;
      }
    });
  }

  /* ---- install aplikasi (PWA) ---- */
  let installEvt = null;
  const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  function updateInstallUI() {
    const inst = isStandalone();
    $('#btnInstall').hidden = inst || !(installEvt || isIOS());
    document.querySelectorAll('.menu-install, [data-install]').forEach(el => { el.hidden = inst; });
  }
  async function installApp() {
    if (installEvt) {
      installEvt.prompt();
      const r = await installEvt.userChoice.catch(() => null);
      installEvt = null;
      updateInstallUI();
      if (r && r.outcome === 'accepted') toast('Oil Boom Planner sedang di-install…');
      return;
    }
    showInstallHelp();
  }
  function showInstallHelp() {
    const ua = navigator.userAgent;
    let html;
    if (isStandalone()) html = '<p>✓ Aplikasi sudah ter-install dan sedang berjalan sebagai aplikasi.</p>';
    else if (location.protocol !== 'https:' && location.hostname !== 'localhost') html = '<p>Install hanya bisa dilakukan saat aplikasi dibuka dari link resmi <b>https://</b> (GitHub Pages).</p>';
    else if (isIOS()) html = `<ol class="steps"><li>Buka halaman ini di <b>Safari</b>.</li><li>Ketuk tombol <span class="kbd">Bagikan ⬆︎</span> di bawah / atas layar.</li><li>Pilih <span class="kbd">Tambah ke Layar Utama</span>.</li><li>Ketuk <span class="kbd">Tambah</span>. Ikon Oil Boom Planner muncul di layar utama.</li></ol>`;
    else if (/android/i.test(ua)) html = `<ol class="steps"><li>Buka di <b>Chrome</b>.</li><li>Ketuk menu <span class="kbd">⋮</span> di kanan atas.</li><li>Pilih <span class="kbd">Install aplikasi</span> atau <span class="kbd">Tambahkan ke layar utama</span>.</li></ol>`;
    else if (/firefox/i.test(ua)) html = '<p>Firefox desktop belum mendukung install aplikasi web. Buka link ini di <b>Chrome</b> atau <b>Microsoft Edge</b>, lalu klik ikon install di address bar.</p>';
    else html = `<ol class="steps"><li>Di <b>Chrome / Edge</b>, klik ikon <span class="kbd">⊕ Install</span> di ujung kanan address bar.</li><li>Atau buka menu <span class="kbd">⋮</span> → <span class="kbd">Install Oil Boom Planner</span> (Edge: <i>Aplikasi → Install situs ini sebagai aplikasi</i>).</li></ol>`;
    $('#installSteps').innerHTML = html + '<p class="hint">Setelah di-install, aplikasi bisa dibuka dari layar utama / start menu dan tetap jalan tanpa internet.</p>';
    $('#installDialog').showModal();
  }
  function setupInstall() {
    window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; updateInstallUI(); });
    window.addEventListener('appinstalled', () => { installEvt = null; updateInstallUI(); toast('Oil Boom Planner berhasil di-install'); });
    $('#btnInstall').addEventListener('click', installApp);
    document.addEventListener('click', e => { if (e.target.closest('[data-install]')) installApp(); });
    updateInstallUI();
  }

  function openAbout() {
    const em = $('#aboutEmail');
    if (CONTACT_EMAIL) { em.href = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent('Oil Boom Planner – pertanyaan / saran')}`; em.hidden = false; }
    $('#aboutDialog').showModal();
  }

  /* ================= simulasi ================= */
  function playSim() {
    const R = ui.R;
    if (!R || R.empty || !R.nSeg) { toast('Belum ada boom untuk disimulasikan'); return; }
    if (!contentPoints().every(inView)) fitView();
    ui.anim = { t0: performance.now(), dur: clamp(R.nSeg * 900, 2500, 9000) };
    if (isMobile()) $('#stage').scrollIntoView({ behavior: 'smooth' });
    schedule();
  }
  function toggleWave() {
    ui.waveOn = !ui.waveOn;
    const tb = $('[data-tool=wave]');
    if (tb) tb.classList.toggle('on', ui.waveOn);
    $$('[data-act=wave]').forEach(pb => {
      pb.classList.toggle('wave-on', ui.waveOn);
      pb.innerHTML = ui.waveOn ? ICON.pause + ' Hentikan simulasi ombak' : ICON.play + ' Mulai simulasi ombak';
    });
    if (ui.waveOn) {
      toast(`Simulasi ombak ${fmt(state.waveH, 1)} m dari ${dirName(state.waveDir)} – atur di tab Tambat`);
      if (isMobile()) $('#stage').scrollIntoView({ behavior: 'smooth' });
    }
    schedule();
  }

  /* ================= berbagi, simpan, ekspor ================= */
  function compactJSON(obj) { return JSON.stringify(obj, (k, v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v)); }
  function encodeShare(obj) {
    const bytes = new TextEncoder().encode(compactJSON(obj));
    let bin = '';
    bytes.forEach(b => { bin += String.fromCharCode(b); });
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function decodeShare(str) {
    let s = decodeURIComponent(str).replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    const bin = atob(s);
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0))));
  }
  async function share() {
    const url = `${location.origin}${location.pathname}#p=${encodeShare(state)}`;
    if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
      try { await navigator.share({ title: state.title || 'Rencana Oil Boom', text: summaryText(), url }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(url); toast('Link rencana disalin – tempel di WhatsApp / email'); }
    catch (e) { prompt('Salin link rencana ini:', url); }
  }

  function summaryText() {
    const R = ui.R;
    if (!R || R.empty) return state.title || 'Rencana Oil Boom';
    const comp = R.counts.map((c, i) => (c > 0 ? `${c} × ${state.stock[i].name}` : '')).filter(Boolean).join(' + ') || '-';
    return `${state.title}\nKebutuhan: ${fmt(R.req)} m (jarak aman ${fmt(state.clearance)} m, slack ${fmt(state.slack)}%)\nDipakai: ${comp} = ${fmt(R.total)} m → ${R.ok ? `CUKUP (lebih ${fmt(R.surplus)} m)` : `KURANG ${fmt(-R.surplus)} m`}`;
  }

  function download(name, blob) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }
  const fileBase = () => (state.title || 'rencana-oil-boom').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'rencana-oil-boom';

  function saveFile() {
    download(`${fileBase()}.json`, new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' }));
    toast('File rencana disimpan');
  }
  function openFile(file) {
    const rd = new FileReader();
    rd.onload = () => {
      try {
        state = sanitize(JSON.parse(rd.result));
        ui.sel = null; ui.anim = null;
        renderPanels(); commit();
        requestAnimationFrame(fitView);
        toast('Rencana dibuka');
      } catch (e) { toast('File tidak valid'); }
    };
    rd.readAsText(file);
  }

  function exportMarkup(W, H) {
    const keep = ui.anim; ui.anim = null;
    const view = fitFor(W, H, { l: 40, r: 40, t: 40, b: 70 });
    const inner = buildSvg({ W, H, view, interactive: false, static: true });
    ui.anim = keep;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${inner}</svg>`;
  }

  function planImage(W = 1100, H = 720, scale = 2) {
    if (dirty) ui.R = compute();
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const cv = document.createElement('canvas');
        cv.width = Math.round(W * scale); cv.height = Math.round(H * scale);
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        resolve({ canvas: cv, w: W, h: H, pw: cv.width, ph: cv.height });
      };
      img.onerror = () => reject(new Error('gagal render gambar'));
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(exportMarkup(W, H));
    });
  }

  function reportDoc(image, logos = []) {
    const R = ui.R;
    const date = new Date().toLocaleString('id-ID', { dateStyle: 'long', timeStyle: 'short' });
    const blocks = [
      { t: 'brand', org: ORG, app: 'Oil Boom Planner · Perencanaan & simulasi pemasangan oil boom' },
      { t: 'h1', text: state.title || 'Rencana Oil Boom' },
      { t: 'meta', text: `Tanggal: ${date}   ·   Disusun oleh: ${state.author || '-'}` }
    ];
    if (state.notes) blocks.push({ t: 'p', text: `Keterangan: ${state.notes}` });
    if (!R || R.empty) {
      blocks.push({ t: 'p', text: 'Belum ada struktur yang valid.' });
      return { title: state.title, blocks, image, logos, footer: `Oil Boom Planner · dibuat oleh ${AUTHOR}` };
    }
    const comp = R.counts.map((c, i) => (c > 0 ? `${c} × ${state.stock[i].name}` : '')).filter(Boolean).join(' + ') || 'tidak ada';
    blocks.push({ t: 'status', ok: R.ok, text: R.ok ? `STOK CUKUP – kebutuhan ${fmt(R.req, 2)} m, dipasang ${fmt(R.effTotal, 2)} m (lebih ${fmt(R.surplus, 2)} m). Komposisi: ${comp}.` : `STOK KURANG – kebutuhan ${fmt(R.req, 2)} m, tersedia ${fmt(R.effTotal, 2)} m (kurang ${fmt(-R.surplus, 2)} m). Komposisi: ${comp}.` });
    blocks.push({ t: 'img' });

    const calc = [['Mode ujung boom', R.open ? 'Terbuka – diikat di titik A dan B' : 'Tertutup – kedua ujung disambung di titik A']];
    if (R.open) calc.push(['Panjang lintasan A → B', `${fmt(R.P, 2)} m`]);
    else calc.push(['Keliling garis luar struktur (K)', `${fmt(R.hullP, 2)} m`], ['Jarak aman (d)', `${fmt(R.d, 2)} m`], ['Keliling lintasan = K + 2π·d', `${fmt(R.P, 2)} m`]);
    calc.push(['Kelonggaran (slack)', `${fmt(state.slack)} %  (+${fmt(R.layers[0].req - R.P, 2)} m)`]);
    if (R.nLayers > 1) R.layers.forEach(L => calc.push([`Lapis ${L.li + 1} (jarak ${fmt(L.d)} m)`, `lintasan ${fmt(L.P, 2)} m → butuh ${fmt(L.req, 2)} m, dipakai ${fmt(L.effTotal, 2)} m (${L.ok ? 'cukup' : 'kurang ' + fmt(-L.surplus, 2) + ' m'})`]));
    calc.push([R.nLayers > 1 ? `Total kebutuhan ${R.nLayers} lapis (L)` : 'Total kebutuhan boom (L)', `${fmt(R.req, 2)} m`],
      ['Total panjang boom dipakai', `${fmt(R.total, 2)} m (${R.nSeg} segmen, ${R.joints} sambungan)`],
      ['Titik tambat', `${R.open ? 2 : 1} ujung + ${R.mids.filter(m => m.inCov).length} pasak`],
      ['Mode pemilihan stok', state.mode === 'auto' ? 'Otomatis (optimal)' : 'Manual']);
    if (state.joinLoss > 0) calc.push(['Overlap per sambungan', `${fmt(state.joinLoss, 2)} m`]);
    blocks.push({ t: 'h2', text: '1. Ringkasan Perhitungan' }, { t: 'table', head: ['Uraian', 'Nilai'], widths: [0.5, 0.5], rows: calc });

    blocks.push({ t: 'h2', text: '2. Stok & Pemakaian Oil Boom' }, {
      t: 'table', head: ['Jenis boom', 'Panjang / segmen', 'Stok', 'Dipakai', 'Total dipakai', 'Butuh bila 1 jenis'], widths: [0.26, 0.15, 0.1, 0.12, 0.16, 0.21],
      rows: state.stock.map((t, i) => [{ text: t.name, swatch: t.color }, `${fmt(t.len)} m`, `${t.qty}`, `${R.counts[i]}`, `${fmt(R.counts[i] * t.len)} m`, Number.isFinite(R.perType[i].need) ? `${R.perType[i].need} unit (${R.perType[i].ok ? 'cukup' : 'kurang ' + (R.perType[i].need - t.qty)})` : '–'])
    });

    if (R.nSeg) {
      blocks.push({ t: 'h2', text: '3. Urutan Pemasangan Segmen' }, {
        t: 'table', head: ['No', 'Lapis', 'Warna', 'Jenis boom', 'Panjang', 'Posisi dari titik A'], widths: [0.07, 0.09, 0.09, 0.37, 0.14, 0.24],
        rows: R.layers.flatMap(L => { let cum = 0; return L.segs.map((sg, i) => { const a = cum; cum += sg.len; return [`${L.segOffset + i + 1}`, `${L.li + 1}`, { text: '', swatch: segColor(L, i) }, sg.t.name, `${fmt(sg.len)} m`, `${fmt(a)} – ${fmt(cum)} m`]; }); })
      });
    }

    const pos = R.staticPos;
    const tieTxt = t => (t === 'structure' ? 'Struktur (kaki / railing)' : 'Jangkar / pelampung');
    const pinRows = R.pins.filter(p => p.kind !== 'mid' || p.inCov).map(p => {
      const q = pinPos(R, pos, p);
      const name = p.kind === 'start' ? (R.open ? 'A – Ujung awal' : 'A – Kedua ujung (disambung)') : p.kind === 'end' ? 'B – Ujung akhir' : `P${p.num} – Pasak ${p.num}`;
      return [name, tieTxt(p.tie), `${fmt(p.rel, 1)} m`, `${fmt(q.x, 1)} ; ${fmt(q.y, 1)}`];
    });
    blocks.push({ t: 'h2', text: '4. Titik Tambat' }, { t: 'table', head: ['Titik', 'Diikat ke', 'Jarak dari A (lintasan)', 'Koordinat X ; Y (m)'], widths: [0.32, 0.28, 0.2, 0.2], rows: pinRows });

    if (R.layers.some(L => L.boom.spans.length)) {
      blocks.push({ t: 'h2', text: '5. Bentang Antar Titik Tambat' }, {
        t: 'table', head: ['Bentang', 'Panjang boom', 'Lengkung kendur', `Ayunan ombak ${fmt(state.waveH, 1)} m`], widths: [0.34, 0.22, 0.22, 0.22],
        rows: R.layers.flatMap(L => L.boom.spans.map((sp, i) => [`${R.nLayers > 1 ? `L${L.li + 1} · ` : ''}${i + 1}. ${sp.from.split(' – ')[0]} → ${sp.to.split(' – ')[0]}`, `${fmt(sp.boomLen)} m`, `${fmt(sp.h)} m`, `± ${fmt(swayAmp(sp, state.waveH))} m`]))
      });
    }

    blocks.push({ t: 'h2', text: '6. Struktur / Area' }, {
      t: 'table', head: ['Nama', 'Bentuk', 'Jenis', 'Ukuran', 'Posisi X ; Y · rotasi'], widths: [0.2, 0.2, 0.16, 0.24, 0.2],
      rows: state.objects.map(o => { const S = SHAPES[o.type]; const ok = !!localPts(o); return [o.name, S.name, isObstacle(o) ? 'Penghalang padat' : o.open ? 'Rangka terbuka' : 'Padat', ok ? S.summary(o.p) : 'tidak valid', `${fmt(o.x)} ; ${fmt(o.y)} · ${fmt(o.rot)}°`]; })
    });

    blocks.push({ t: 'h2', text: '7. Asumsi & Catatan' }, {
      t: 'bullets', items: [
        `Jarak aman boom dari struktur ${fmt(state.clearance, 2)} m; kelonggaran (slack) ${fmt(state.slack)} %${R.nLayers > 1 ? `; ${R.nLayers} lapis boom dengan jarak antar lapis ${fmt(state.layerGap, 2)} m (lapis luar sebagai cadangan bila lapis dalam bocor)` : ''}.`,
        'Titik tambat (ujung & pasak) berlaku sama untuk setiap lapis.',
        `Kondisi simulasi: ombak ${fmt(state.waveH, 1)} m dari arah ${dirName(state.waveDir)}, arus/angin ${fmt(state.current, 0)} %.`,
        `Gambar menunjukkan bentuk boom kendur di antara titik tambat; simulasi ombak bersifat visual, bukan perhitungan hidrodinamika. ${state.boomStretch ? 'Pada simulasi, panjang boom boleh berubah.' : 'Pada simulasi, panjang boom dianggap tetap (tidak elastis).'}`,
        'Pada struktur rangka terbuka (kaki-kaki), boom yang kurang tambatan dapat terdorong masuk ke bawah struktur oleh ombak/arus.',
        'Tiang / penghalang padat tidak ikut dilingkari; boom digambar menabrak atau membelok di sekitarnya.',
        'Angka bersifat perencanaan; sesuaikan dengan SOP oil spill response dan kondisi aktual di lapangan.'
      ]
    });
    blocks.push({ t: 'sign', cols: ['Dibuat oleh', 'Diperiksa oleh', 'Disetujui oleh'], names: [state.author, '', ''] });
    return { title: state.title || 'Rencana Oil Boom', blocks, image, logos, footer: `Oil Boom Planner (dibuat oleh ${AUTHOR}) · ${date}` };
  }

  function loadLogo(src, H = 160) {
    return new Promise(resolve => {
      const img = new Image();
      img.onload = () => {
        const w = Math.round(H * img.naturalWidth / img.naturalHeight);
        const cv = document.createElement('canvas');
        cv.width = w; cv.height = H;
        const ctx = cv.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, H);
        ctx.drawImage(img, 0, 0, w, H);
        resolve({ src, img, w, h: H, pw: w, ph: H, jpeg: REP.dataUrlBytes(cv.toDataURL('image/jpeg', 0.92)), png: REP.dataUrlBytes(cv.toDataURL('image/png')) });
      };
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }
  async function reportLogos() {
    const l = await Promise.all([loadLogo('assets/pertamina-logo.png'), loadLogo('icons/icon-192.png')]);
    return l.filter(Boolean);
  }

  async function exportPDF() {
    try {
      toast('Membuat PDF…');
      const [im, logos] = await Promise.all([planImage(), reportLogos()]);
      const image = { jpeg: REP.dataUrlBytes(im.canvas.toDataURL('image/jpeg', 0.9)), w: im.w, h: im.h, pw: im.pw, ph: im.ph };
      download(`${fileBase()}.pdf`, REP.makePdf(reportDoc(image, logos)));
      toast('Laporan PDF disimpan');
    } catch (e) { console.error(e); toast('Gagal membuat PDF'); }
  }
  async function exportDOCX() {
    try {
      toast('Membuat dokumen Word…');
      const [im, logos] = await Promise.all([planImage(), reportLogos()]);
      const image = { png: REP.dataUrlBytes(im.canvas.toDataURL('image/png')), w: im.w, h: im.h };
      download(`${fileBase()}.docx`, REP.makeDocx(reportDoc(image, logos)));
      toast('Dokumen Word (.docx) disimpan');
    } catch (e) { console.error(e); toast('Gagal membuat dokumen Word'); }
  }

  async function exportPNG() {
    try {
      const W = 1200, H = 860, scale = 2, footer = 150;
      const [im, logos] = await Promise.all([planImage(W, H, scale), reportLogos()]);
      const cv = document.createElement('canvas');
      cv.width = W * scale; cv.height = (H + footer) * scale;
      const ctx = cv.getContext('2d');
      ctx.drawImage(im.canvas, 0, 0);
      ctx.scale(scale, scale);
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, H, W, footer);
      const R = ui.R;
      const FONT = 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
      ctx.fillStyle = '#0f172a'; ctx.font = `700 24px ${FONT}`;
      ctx.fillText(state.title || 'Rencana Oil Boom', 24, H + 38);
      ctx.font = `16px ${FONT}`; ctx.fillStyle = '#334155';
      if (R && !R.empty) {
        const comp = R.counts.map((c, i) => (c > 0 ? `${c} × ${state.stock[i].name}` : '')).filter(Boolean).join(' + ') || 'tidak ada';
        ctx.fillText(R.open ? `Kebutuhan: ${fmt(R.req, 2)} m  =  lintasan A→B ${fmt(R.P, 2)} m × (1 + ${fmt(state.slack)}%)` : `Kebutuhan: ${fmt(R.req, 2)} m  =  (keliling struktur ${fmt(R.hullP, 2)} m + 2π × jarak aman ${fmt(R.d, 2)} m) × (1 + ${fmt(state.slack)}%)`, 24, H + 68);
        ctx.fillText(`Dipakai: ${comp}  =  ${fmt(R.total, 1)} m  ·  ${R.nSeg} segmen, ${R.joints} sambungan, ${R.mids.filter(m => m.inCov).length} pasak`, 24, H + 94);
        ctx.font = `800 18px ${FONT}`; ctx.fillStyle = R.ok ? '#15803d' : '#b91c1c';
        ctx.fillText(R.ok ? `✓ STOK CUKUP  (lebih ${fmt(R.surplus)} m)` : `✗ STOK KURANG ${fmt(-R.surplus)} m`, 24, H + 126);
      }
      ctx.font = `13px ${FONT}`; ctx.fillStyle = '#94a3b8'; ctx.textAlign = 'right';
      ctx.fillText(`Oil Boom Planner · ${AUTHOR} · ${new Date().toLocaleString('id-ID')}`, W - 24, H + 126);
      let lx = W - 24;
      logos.slice().reverse().forEach(l => { const lw = 46 * l.w / l.h; lx -= lw; ctx.drawImage(l.img, lx, H + 20, lw, 46); lx -= 12; });
      cv.toBlob(b => { if (b) { download(`${fileBase()}.png`, b); toast('Gambar PNG disimpan'); } }, 'image/png');
    } catch (e) { toast('Gagal membuat gambar'); }
  }

  function printReport() {
    if (dirty) ui.R = compute();
    $('#printArea').innerHTML = REP.makeHtml(reportDoc(null, [{ src: 'assets/pertamina-logo.png' }, { src: 'icons/icon.svg' }]), exportMarkup(1000, 640));
    setTimeout(() => window.print(), 60);
  }

  function loadExample(key) {
    const ex = EXAMPLES[key];
    if (!ex) return;
    state.title = ex.title;
    state.clearance = ex.clearance;
    state.slack = ex.slack;
    state.anchors = ex.anchors.slice();
    state.ends = 'closed'; state.startPos = 0;
    state.objects = ex.objects.map(o => makeObj(o.type, o));
    ui.sel = null; ui.anim = null;
    stopDrawing();
    renderPanels(); commit();
    requestAnimationFrame(() => { fitView(); });
    toast('Contoh dimuat (stok boom Anda tetap)');
  }

  function newPlan() {
    if (state.objects.length && !confirm('Mulai rencana baru? Objek di kanvas akan dihapus (stok boom tetap).')) return;
    state.title = 'Rencana Oil Boom';
    state.notes = '';
    state.objects = [];
    state.anchors = [];
    ui.sel = null; ui.anim = null;
    stopDrawing();
    renderPanels(); commit();
    ui.view = { cx: 0, cy: 0, scale: 8 };
    switchTab('area');
    toast('Rencana baru – tambahkan struktur');
  }

  /* ================= header & toolbar ================= */
  function setupChrome() {
    const exSel = $('#exampleSelect');
    Object.entries(EXAMPLES).forEach(([k, ex]) => { const o = document.createElement('option'); o.value = k; o.textContent = ex.label; exSel.appendChild(o); });
    exSel.addEventListener('change', () => { if (exSel.value) loadExample(exSel.value); exSel.value = ''; });

    $('#btnShare').addEventListener('click', share);
    $('#btnAbout').addEventListener('click', openAbout);
    document.querySelectorAll('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d) d.close(); }));
    const menu = $('#menu'), btnMenu = $('#btnMenu');
    const closeMenu = () => { menu.hidden = true; btnMenu.setAttribute('aria-expanded', 'false'); };
    btnMenu.addEventListener('click', e => { e.stopPropagation(); menu.hidden = !menu.hidden; btnMenu.setAttribute('aria-expanded', String(!menu.hidden)); });
    document.addEventListener('click', e => { if (!menu.hidden && !menu.contains(e.target)) closeMenu(); });
    menu.addEventListener('click', e => {
      const b = e.target.closest('[data-menu]');
      if (!b || b.dataset.menu === 'tour' || b.dataset.menu === 'landing') return;
      closeMenu();
      ({
        new: newPlan, save: saveFile, open: () => $('#fileInput').click(),
        pdf: exportPDF, docx: exportDOCX, png: exportPNG, print: printReport,
        help: () => $('#helpDialog').showModal(),
        about: openAbout,
        install: installApp
      })[b.dataset.menu]();
    });
    $('#fileInput').addEventListener('change', e => { const f = e.target.files[0]; if (f) openFile(f); e.target.value = ''; });

    $('.stage-tools').addEventListener('click', e => {
      const b = e.target.closest('[data-tool]');
      if (!b) return;
      const c = { x: ui.W / 2, y: ui.H / 2 };
      switch (b.dataset.tool) {
        case 'zoomin': zoomAt(c, 1.3); break;
        case 'zoomout': zoomAt(c, 1 / 1.3); break;
        case 'fit': fitView(); break;
        case 'snap': ui.snap = !ui.snap; b.classList.toggle('on', ui.snap); toast(ui.snap ? 'Snap grid 0,5 m aktif' : 'Snap grid nonaktif'); break;
        case 'undo': undo(); break;
        case 'redo': redo(); break;
        case 'wave': toggleWave(); break;
        case 'play': playSim(); break;
      }
    });
    $('#statusChip').addEventListener('click', () => {
      switchTab('result');
      if (isMobile()) $('#panel').scrollIntoView({ behavior: 'smooth' });
    });
    $('#drawBar').addEventListener('click', e => {
      const b = e.target.closest('[data-draw]');
      if (!b) return;
      if (b.dataset.draw === 'undo') { if (ui.drawing) { ui.drawing.pts.pop(); updateDrawInfo(); schedule(); } }
      else if (b.dataset.draw === 'cancel') stopDrawing();
      else finishDrawing();
    });

    document.addEventListener('keydown', e => {
      const typing = /INPUT|SELECT|TEXTAREA/.test(document.activeElement && document.activeElement.tagName);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y' && !typing) { e.preventDefault(); redo(); return; }
      if (typing) return;
      if (ui.drawing) {
        if (e.key === 'Escape') stopDrawing();
        else if (e.key === 'Enter') finishDrawing();
        else if (e.key === 'Backspace') { ui.drawing.pts.pop(); updateDrawInfo(); schedule(); }
        return;
      }
      const o = getObj(ui.sel);
      if (!o) return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        state.objects = state.objects.filter(x => x !== o); ui.sel = null; renderAreaTab(); changed(); toast(`“${o.name}” dihapus`);
      } else if (e.key === 'Escape') select(null);
      else if (e.key.startsWith('Arrow')) {
        const st = e.shiftKey ? 5 : ui.snap ? 0.5 : 0.1;
        if (e.key === 'ArrowLeft') o.x = r3(o.x - st);
        if (e.key === 'ArrowRight') o.x = r3(o.x + st);
        if (e.key === 'ArrowUp') o.y = r3(o.y - st);
        if (e.key === 'ArrowDown') o.y = r3(o.y + st);
        e.preventDefault(); syncObjInputs(o); changed();
      }
    });
  }

  /* ================= start ================= */
  function init() {
    setupChrome();
    setupPanel();
    setupCanvas();
    setupInstall();
    ui.R = compute(); dirty = true;
    renderPanels();
    commit();
    if ('serviceWorker' in navigator && location.protocol === 'https:') {
      navigator.serviceWorker.register('sw.js').catch(() => { /* offline opsional */ });
    }
  }

  // ekspos untuk pengujian
  window.OBApp = { get state() { return state; }, get result() { return ui.R; }, compute, SHAPES, reportDoc, toggleWave, boomPositions, switchTab, playSim, fitView,
    get waveOn() { return ui.waveOn; } };
  init();
})();
