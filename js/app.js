/* Oil Boom Planner – aplikasi utama */
(function () {
  'use strict';
  const G = window.OBGeo;
  const OPT = window.OBOpt;
  const TAU = G.TAU;
  const RAD = Math.PI / 180;
  const STORE_KEY = 'oil-boom-planner:v1';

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
      name: 'Persegi Panjang', desc: 'Platform / deck / GTS', defName: 'Platform',
      defaults: { w: 20, h: 12 },
      fields: () => [F('w', 'Panjang'), F('h', 'Lebar')],
      local: p => (p.w > 0 && p.h > 0 ? [{ x: -p.w / 2, y: -p.h / 2 }, { x: p.w / 2, y: -p.h / 2 }, { x: p.w / 2, y: p.h / 2 }, { x: -p.w / 2, y: p.h / 2 }] : null),
      summary: p => `${fmt(p.w)} × ${fmt(p.h)} m`,
      info: p => [['Keliling', 2 * (p.w + p.h), 'm'], ['Luas', p.w * p.h, 'm²'], ['Diagonal', Math.hypot(p.w, p.h), 'm']],
      invalid: 'Panjang dan lebar harus lebih dari 0.'
    },
    isosceles: {
      name: 'Segitiga Sama Kaki', desc: 'Flare / tripod', defName: 'Flare',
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
      name: 'Segitiga (3 Sisi)', desc: 'Segitiga bebas', defName: 'Area Segitiga',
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
      name: 'Lingkaran', desc: 'Sumur / caisson / tangki', defName: 'Sumur',
      defaults: { d: 4 },
      fields: () => [F('d', 'Diameter')],
      local: p => (p.d > 0 ? circleLocal(p.d / 2) : null),
      summary: p => `Ø ${fmt(p.d)} m`,
      info: p => [['Keliling', Math.PI * p.d, 'm'], ['Luas', Math.PI * p.d * p.d / 4, 'm²']],
      invalid: 'Diameter harus lebih dari 0.'
    },
    regular: {
      name: 'Poligon Beraturan', desc: 'Jacket segi-n', defName: 'Jacket',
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
    polygon: {
      name: 'Bentuk Bebas', desc: 'Gambar titik demi titik', defName: 'Area',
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
      regular: `<path d="M13 8 L27 8 L34 20 L27 32 L13 32 L6 20 Z" ${st}/>`,
      polygon: `<path d="M7 12 L19 6 L33 13 L29 27 L18 23 L11 33 Z" ${st} stroke-dasharray="0"/><circle cx="7" cy="12" r="2.4" fill="#087e8b"/><circle cx="19" cy="6" r="2.4" fill="#087e8b"/><circle cx="33" cy="13" r="2.4" fill="#087e8b"/><circle cx="29" cy="27" r="2.4" fill="#087e8b"/><circle cx="18" cy="23" r="2.4" fill="#087e8b"/><circle cx="11" cy="33" r="2.4" fill="#087e8b"/>`
    }[type];
    return `<svg viewBox="0 0 40 40" aria-hidden="true">${body}</svg>`;
  }

  const ICON = {
    trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13M9 7V4h6v3"/></svg>',
    copy: '<svg viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a1 1 0 0 1 1-1h10"/></svg>'
  };

  function localPts(o) { const S = SHAPES[o.type]; return S ? S.local(o.p) : null; }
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
    return Object.assign({ id: uid(), type, name: S.defName, x: 0, y: 0, rot: 0, p: JSON.parse(JSON.stringify(S.defaults)) }, over, { p: Object.assign(JSON.parse(JSON.stringify(S.defaults)), over.p || {}) });
  }
  function defaultStock() {
    return [
      { id: uid(), name: 'Oil Boom 15 m', len: 15, qty: 2, use: 2, color: COLORS[0] },
      { id: uid(), name: 'Oil Boom 25 m', len: 25, qty: 3, use: 0, color: COLORS[1] }
    ];
  }
  function defaultState() {
    return {
      v: 1, title: 'Rencana Oil Boom – Flare',
      clearance: 2, slack: 10, joinLoss: 0,
      mode: 'auto', objective: 'excess', startPos: 0, excessView: 'expand',
      objects: [makeObj('isosceles', { name: 'Flare', p: { mode: 'bs', b: 6, s: 8 } })],
      stock: defaultStock()
    };
  }

  const EXAMPLES = {
    flare: {
      label: 'Flare (segitiga sama kaki)',
      title: 'Contoh – Flare segitiga sama kaki', clearance: 2, slack: 10,
      objects: [{ type: 'isosceles', name: 'Flare', p: { mode: 'bs', b: 6, s: 8 } }]
    },
    wellhead: {
      label: 'Wellhead platform + jembatan + flare',
      title: 'Contoh – Wellhead Platform + Flare', clearance: 3, slack: 10,
      objects: [
        { type: 'rect', name: 'Wellhead Platform', x: 0, y: 0, p: { w: 24, h: 16 } },
        { type: 'rect', name: 'Jembatan', x: 0, y: -15, p: { w: 2.5, h: 14 } },
        { type: 'isosceles', name: 'Flare', x: 0, y: -24.8, p: { mode: 'bs', b: 7, s: 9 } }
      ]
    },
    well: {
      label: 'Sumur / well tunggal (lingkaran)',
      title: 'Contoh – Sumur tunggal', clearance: 3, slack: 10,
      objects: [{ type: 'circle', name: 'Well', p: { d: 3 } }]
    },
    gts: {
      label: 'GTS + tangki',
      title: 'Contoh – GTS dengan tangki', clearance: 3, slack: 15,
      objects: [
        { type: 'rect', name: 'GTS', x: 0, y: 0, p: { w: 18, h: 10 } },
        { type: 'circle', name: 'Tangki', x: 14, y: 0, p: { d: 6 } }
      ]
    },
    jacket: {
      label: 'Jacket segi enam',
      title: 'Contoh – Jacket segi enam', clearance: 3, slack: 10,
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
    const out = {
      v: 1,
      title: typeof s.title === 'string' ? s.title.slice(0, 120) : d.title,
      clearance: clamp(num(s.clearance, d.clearance), 0, 500),
      slack: clamp(num(s.slack, d.slack), 0, 300),
      joinLoss: clamp(num(s.joinLoss, 0), 0, 20),
      mode: s.mode === 'manual' ? 'manual' : 'auto',
      objective: s.objective === 'pieces' ? 'pieces' : 'excess',
      startPos: clamp(num(s.startPos, 0), 0, 100),
      excessView: s.excessView === 'overlap' ? 'overlap' : 'expand',
      objects: [], stock: []
    };
    if (Array.isArray(s.objects)) {
      out.objects = s.objects.filter(o => o && SHAPES[o.type]).slice(0, 100).map(o => ({
        id: String(o.id || uid()).slice(0, 20), type: o.type,
        name: String(o.name ?? SHAPES[o.type].defName).slice(0, 60),
        x: num(o.x, 0), y: num(o.y, 0), rot: num(o.rot, 0),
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
    anim: null, snap: true,
    R: null, lastAutoCounts: null
  };

  /* ================= riwayat & simpan ================= */
  const hist = { stack: [], idx: -1 };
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
  let commitTimer = null;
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
  function compute() {
    const items = state.objects.map(o => ({ o, pts: worldPts(o) }));
    const valid = items.filter(x => x.pts);
    const invalid = items.filter(x => !x.pts).map(x => x.o);
    if (!valid.length) return { empty: true, invalid };

    const hull = G.convexHull(valid.flatMap(x => x.pts));
    const hullP = G.perimeter(hull);
    const d = state.clearance;
    const sl = state.slack / 100;
    const P = hullP + TAU * d;
    const req = P * (1 + sl);
    const loss = state.joinLoss;

    const types = state.stock.map(t => ({ eff: Math.max(0, t.len - loss), qty: t.qty }));
    let counts, feasible = true;
    if (state.mode === 'auto') {
      const r = OPT.optimize(types, req, state.objective);
      counts = r.counts; feasible = r.feasible;
      ui.lastAutoCounts = counts.slice();
    } else {
      counts = state.stock.map(t => clamp(Math.round(t.use), 0, t.qty));
    }

    const segs = [];
    state.stock.forEach((t, i) => {
      for (let k = 0; k < counts[i]; k++) segs.push({ t, idx: i, len: t.len, eff: Math.max(0, t.len - loss) });
    });
    const total = segs.reduce((a, s) => a + s.len, 0);
    const effTotal = segs.reduce((a, s) => a + s.eff, 0);
    const nSeg = segs.length;
    const ok = nSeg > 0 && effTotal >= req - 1e-6;
    const surplus = effTotal - req;

    const perType = state.stock.map((t, i) => {
      const eff = types[i].eff;
      const need = eff > 0 ? Math.ceil(req / eff - 1e-9) : Infinity;
      return { t, eff, need, ok: need <= t.qty };
    });

    // tata letak visual
    let mode, dRing = d;
    if (ok && state.excessView === 'expand') { mode = 'expand'; dRing = Math.max(d, (effTotal / (1 + sl) - hullP) / TAU); }
    else mode = ok ? 'overlap' : 'short';
    const ringD = G.densify(G.buildRing(hull, d));
    const D1 = Math.abs(dRing - d) < 1e-9 ? ringD : G.densify(G.buildRing(hull, dRing));
    const P1 = hullP + TAU * dRing;
    const k = P1 > 0 ? D1.total / P1 : 1;
    const scale = k / (1 + sl);
    let acc = 0;
    segs.forEach(sg => { sg.v0 = acc; acc += sg.eff * scale; sg.v1 = acc; sg.m0 = sg.v0 / scale; sg.m1 = sg.v1 / scale; });
    const totalVis = acc;
    const off1 = (state.startPos / 100) * D1.total;
    let D2 = null, off2 = 0;
    if (mode === 'overlap' && totalVis > D1.total + 1e-6) {
      const gap = Math.max(0.8, P * 0.012);
      D2 = G.densify(G.buildRing(hull, d + gap));
      off2 = G.nearestS(D2, G.pointAt(D1, off1));
    }
    const longest = longestEdge(hull);
    return {
      empty: false, invalid, hull, hullP, d, P, req, counts, feasible,
      segs, total, effTotal, nSeg, ok, surplus, perType,
      mode, dRing, ringD, D1, D2, off1, off2, T1: D1.total, totalVis,
      joints: ok ? nSeg : Math.max(0, nSeg - 1), longest
    };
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

  function rangePolylines(R, a, b) {
    if (b <= a) return [];
    if (!R.D2 || b <= R.T1) return [G.subPath(R.D1, a + R.off1, b + R.off1)];
    if (a >= R.T1) return [G.subPath(R.D2, a - R.T1 + R.off2, b - R.T1 + R.off2)];
    return [G.subPath(R.D1, a + R.off1, R.T1 + R.off1), G.subPath(R.D2, R.off2, b - R.T1 + R.off2)];
  }
  function visPoint(R, v) {
    if (R.D2 && v > R.T1) return G.pointAt(R.D2, v - R.T1 + R.off2);
    return G.pointAt(R.D1, v + R.off1);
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
      renderResults(); renderStatus(); renderUseCounts(); renderDerived();
    }
    renderCanvas();
  }

  /* ================= kanvas SVG ================= */
  const SVG_STYLE = `
    .grid-mi{stroke:#ffffff;stroke-opacity:.07;stroke-width:1}
    .grid-ma{stroke:#ffffff;stroke-opacity:.16;stroke-width:1}
    .plan{fill:none;stroke:#e0f2fe;stroke-width:1.5;stroke-dasharray:6 5;stroke-opacity:.85}
    .boom-o{fill:none;stroke:#1e293b;stroke-linecap:round;stroke-linejoin:round}
    .boom-c{fill:none;stroke-linecap:butt;stroke-linejoin:round}
    .boom-f{fill:none;stroke:#000;stroke-opacity:.22;stroke-linecap:butt;stroke-linejoin:round}
    .conn{fill:#0f172a;stroke:#fff;stroke-width:2}
    .gap{fill:none;stroke:#f87171;stroke-width:3;stroke-dasharray:4 6;stroke-linecap:round}
    .obj{fill:url(#steel);stroke:#1e293b;stroke-width:2;stroke-linejoin:round}
    .obj.sel{stroke:#fde047;stroke-width:3}
    .obj-label{font:600 12px system-ui,-apple-system,Segoe UI,Roboto,sans-serif;fill:#fff;text-anchor:middle;dominant-baseline:central;paint-order:stroke;stroke:#0f172a;stroke-width:3px;stroke-linejoin:round;pointer-events:none}
    .dim{font:600 11px system-ui,-apple-system,Segoe UI,Roboto,sans-serif;fill:#fde047;text-anchor:middle;dominant-baseline:central;paint-order:stroke;stroke:#0f172a;stroke-width:3px;stroke-linejoin:round;pointer-events:none}
    .dim-w{fill:#fff}
    .dim-r{fill:#fecaca}
    .dline{stroke:#fde047;stroke-width:1.5;fill:none}
    .badge-c{stroke:#0f172a;stroke-width:1.5}
    .badge-t{font:700 10.5px system-ui,-apple-system,Segoe UI,Roboto,sans-serif;fill:#0f172a;text-anchor:middle;dominant-baseline:central;pointer-events:none}
    .h-vtx{fill:#fff;stroke:#087e8b;stroke-width:2.5;cursor:move}
    .h-rot{fill:#fde047;stroke:#0f172a;stroke-width:2;cursor:grab}
    .h-line{stroke:#fde047;stroke-width:1.5;stroke-dasharray:3 3}
    .draw-l{fill:none;stroke:#fde047;stroke-width:2.5;stroke-linejoin:round}
    .draw-c{fill:none;stroke:#fde047;stroke-width:1.5;stroke-dasharray:5 5}
    .draw-p{fill:#fde047;stroke:#0f172a;stroke-width:2}
    .ov-t{font:600 11px system-ui,-apple-system,Segoe UI,Roboto,sans-serif;fill:#fff;paint-order:stroke;stroke:#0b2a3c;stroke-width:3px}
  `;
  const SVG_DEFS = `<defs><style>${SVG_STYLE}</style>
    <linearGradient id="water" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0e5a80"/><stop offset="1" stop-color="#0a3d5c"/></linearGradient>
    <pattern id="steel" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="8" height="8" fill="#64748b"/><line x1="0" y1="0" x2="0" y2="8" stroke="#475569" stroke-width="3"/></pattern>
  </defs>`;

  function niceStep(minWorld) {
    const steps = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000];
    return steps.find(s => s >= minWorld) || 5000;
  }

  function buildSvg(opt) {
    const { W, H, view, interactive } = opt;
    const sc = view.scale;
    const X = x => (x - view.cx) * sc + W / 2;
    const Y = y => (y - view.cy) * sc + H / 2;
    const P = p => `${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`;
    const PL = pts => pts.map(P).join(' ');
    const out = [SVG_DEFS, `<rect width="${W}" height="${H}" fill="url(#water)"/>`];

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

    const R = ui.R;
    let boat = null;
    if (R && !R.empty) {
      // garis rencana (jarak aman)
      out.push(`<polyline class="plan" points="${PL(R.ringD.pts)}"/>`);

      // dimensi jarak aman
      if (R.d > 0 && R.longest && R.d * sc > 14) {
        const { a, b, L } = R.longest;
        const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const n = { x: (b.y - a.y) / L, y: -(b.x - a.x) / L };
        const e = { x: m.x + n.x * R.d, y: m.y + n.y * R.d };
        out.push(`<line class="dline" x1="${X(m.x)}" y1="${Y(m.y)}" x2="${X(e.x)}" y2="${Y(e.y)}"/>`);
        out.push(`<circle cx="${X(m.x)}" cy="${Y(m.y)}" r="2.5" fill="#fde047"/><circle cx="${X(e.x)}" cy="${Y(e.y)}" r="2.5" fill="#fde047"/>`);
        const lx = X((m.x + e.x) / 2) + (b.x - a.x) / L * 16, ly = Y((m.y + e.y) / 2) + (b.y - a.y) / L * 16;
        out.push(`<text class="dim" x="${lx.toFixed(1)}" y="${ly.toFixed(1)}">${fmt(R.d)} m</text>`);
      }

      // boom
      const prog = ui.anim ? clamp((performance.now() - ui.anim.t0) / ui.anim.dur, 0, 1) : 1;
      const visEnd = prog * R.totalVis;
      const bw = clamp(0.8 * sc, 5, 13);
      const labels = [];
      R.segs.forEach((sg, i) => {
        if (sg.v0 >= visEnd) return;
        const v1 = Math.min(sg.v1, visEnd);
        const col = i % 2 ? shade(sg.t.color, -0.18) : sg.t.color;
        for (const pts of rangePolylines(R, sg.v0, v1)) {
          if (pts.length < 2) continue;
          const s = PL(pts);
          out.push(`<polyline class="boom-o" stroke-width="${(bw + 4).toFixed(1)}" points="${s}"/>`);
          out.push(`<polyline class="boom-c" stroke="${col}" stroke-width="${bw.toFixed(1)}" points="${s}"/>`);
          out.push(`<polyline class="boom-f" stroke-width="${(bw * 0.5).toFixed(1)}" stroke-dasharray="${(bw * 0.3).toFixed(1)} ${(bw * 0.8).toFixed(1)}" points="${s}"/>`);
        }
        const segPx = (sg.v1 - sg.v0) * sc;
        if (v1 >= sg.v1 - 1e-9 && segPx > 30) {
          const mp = visPoint(R, (sg.v0 + sg.v1) / 2);
          const nx = Math.sin(mp.ang), ny = -Math.cos(mp.ang);
          labels.push({ x: X(mp.x) + nx * (bw / 2 + 13), y: Y(mp.y) + ny * (bw / 2 + 13), n: i + 1, col: sg.t.color });
        }
      });
      // sambungan
      R.segs.forEach((sg, i) => {
        if (sg.v0 > visEnd) return;
        if (i === 0 && R.ok && prog >= 1 && R.mode === 'expand') return; // ditutup oleh sambungan terakhir
        const p = visPoint(R, sg.v0);
        out.push(`<circle class="conn" cx="${X(p.x).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="${(bw * 0.42 + 2).toFixed(1)}"/>`);
      });
      if (R.nSeg && prog >= 1) {
        const p = visPoint(R, R.totalVis);
        out.push(`<circle class="conn" cx="${X(p.x).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="${(bw * 0.42 + 2).toFixed(1)}" ${R.ok ? '' : 'style="fill:#ef4444"'}/>`);
      }
      // kekurangan
      if (!R.ok && prog >= 1 && R.T1 > 0) {
        const a = R.totalVis, b = R.T1;
        if (b > a) {
          out.push(`<polyline class="gap" points="${PL(G.subPath(R.D1, a + R.off1, b + R.off1))}"/>`);
          const mp = G.pointAt(R.D1, (a + b) / 2 + R.off1);
          const nx = Math.sin(mp.ang), ny = -Math.cos(mp.ang);
          out.push(`<text class="dim dim-r" style="font-size:12.5px" x="${(X(mp.x) + nx * 18).toFixed(1)}" y="${(Y(mp.y) + ny * 18).toFixed(1)}">Kurang ${fmt(-R.surplus)} m</text>`);
        }
      }
      labels.forEach(l => {
        out.push(`<circle class="badge-c" cx="${l.x.toFixed(1)}" cy="${l.y.toFixed(1)}" r="9" fill="${l.col}"/><text class="badge-t" x="${l.x.toFixed(1)}" y="${l.y.toFixed(1)}">${l.n}</text>`);
      });
      if (ui.anim && prog < 1 && R.nSeg) boat = visPoint(R, visEnd);
    }

    // objek
    const selObj = interactive ? state.objects.find(o => o.id === ui.sel) : null;
    for (const o of state.objects) {
      const pts = worldPts(o);
      if (!pts) continue;
      const cls = 'obj' + (selObj === o ? ' sel' : '');
      if (o.type === 'circle') out.push(`<circle data-role="obj" data-id="${o.id}" class="${cls}" cx="${X(o.x).toFixed(1)}" cy="${Y(o.y).toFixed(1)}" r="${(o.p.d / 2 * sc).toFixed(1)}"/>`);
      else out.push(`<polygon data-role="obj" data-id="${o.id}" class="${cls}" points="${PL(pts)}"/>`);
    }
    for (const o of state.objects) {
      const pts = worldPts(o);
      if (!pts) continue;
      let minx = Infinity, maxx = -Infinity;
      pts.forEach(p => { minx = Math.min(minx, p.x); maxx = Math.max(maxx, p.x); });
      if ((maxx - minx) * sc > 34) {
        const c = o.type === 'circle' || o.type === 'regular' || o.type === 'rect' ? { x: o.x, y: o.y } : G.centroid(pts);
        out.push(`<text class="obj-label" x="${X(c.x).toFixed(1)}" y="${Y(c.y).toFixed(1)}">${esc(o.name)}</text>`);
      }
    }

    // dekorasi objek terpilih
    if (selObj) {
      const pts = worldPts(selObj);
      if (pts) {
        const c = { x: selObj.x, y: selObj.y };
        if (selObj.type === 'circle') {
          const r = selObj.p.d / 2;
          const a = { x: c.x - r, y: c.y }, b = { x: c.x + r, y: c.y };
          out.push(`<line class="dline" x1="${X(a.x)}" y1="${Y(a.y)}" x2="${X(b.x)}" y2="${Y(b.y)}"/>`);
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
              const off = Math.min(26, dl * sc * 0.55);
              out.push(`<text class="dim dim-w" x="${(X(p.x) + dx / dl * off).toFixed(1)}" y="${(Y(p.y) + dy / dl * off).toFixed(1)}">${fmt(ang, 1)}°</text>`);
            }
          }
        }
        // handle putar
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

    // perahu simulasi
    if (boat) {
      const deg = boat.ang / RAD;
      out.push(`<g transform="translate(${X(boat.x).toFixed(1)},${Y(boat.y).toFixed(1)}) rotate(${deg.toFixed(1)})"><path d="M18,0 L8,-8 L-12,-8 L-12,8 L8,8 Z" fill="#fff" stroke="#0f172a" stroke-width="2"/><rect x="-7" y="-4.5" width="9" height="9" rx="1.5" fill="#f97316" stroke="#0f172a" stroke-width="1.2"/><path d="M-14,0 h-10" stroke="#e0f2fe" stroke-width="2" stroke-dasharray="2 3"/></g>`);
    }

    // skala & kompas
    const target = 110 / sc;
    const sbSteps = [0.5, 1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000];
    let sb = sbSteps[0];
    for (const s of sbSteps) if (s <= target) sb = s;
    const sbPx = sb * sc;
    const bx = 16, by = H - 22;
    out.push(`<g><rect x="${bx - 6}" y="${by - 22}" width="${sbPx + 12 + 40}" height="34" rx="8" fill="#0b2a3c" fill-opacity=".55"/>
      <rect x="${bx}" y="${by}" width="${sbPx / 2}" height="5" fill="#fff"/><rect x="${bx + sbPx / 2}" y="${by}" width="${sbPx / 2}" height="5" fill="#0b2a3c" stroke="#fff" stroke-width="1"/>
      <text class="ov-t" x="${bx}" y="${by - 6}">0</text><text class="ov-t" x="${bx + sbPx}" y="${by - 6}" text-anchor="middle">${fmt(sb)} m</text></g>`);
    const kx = 34, ky = H - 78;
    out.push(`<g transform="translate(${kx},${ky})"><circle r="17" fill="#0b2a3c" fill-opacity=".55" stroke="#fff" stroke-opacity=".5"/><path d="M0,-13 L5,2 L0,-1 L-5,2 Z" fill="#ef4444"/><path d="M0,13 L5,-2 L0,1 L-5,-2 Z" fill="#fff"/><text class="ov-t" y="-21" text-anchor="middle" style="font-weight:800">U</text></g>`);

    return out.join('');
  }

  function renderCanvas() {
    const svg = $('#canvas');
    svg.setAttribute('viewBox', `0 0 ${ui.W} ${ui.H}`);
    svg.innerHTML = buildSvg({ W: ui.W, H: ui.H, view: ui.view, interactive: true });
    if (ui.anim) {
      if (performance.now() - ui.anim.t0 >= ui.anim.dur) { ui.anim = null; schedule(); }
      else schedule();
    }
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
    const R = ui.R && !ui.R.empty ? ui.R : null;
    if (R) { pts.push(...R.D1.pts, ...R.ringD.pts); if (R.D2) pts.push(...R.D2.pts); }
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
      if (role === 'vertex') { g = Object.assign({ type: 'vertex', id: t.dataset.id, idx: +t.dataset.idx }, base); return; }
      if (role === 'rotate') { g = Object.assign({ type: 'rotate', id: t.dataset.id }, base); return; }
      if (role === 'obj') {
        const o = getObj(t.dataset.id);
        if (o) {
          if (ui.sel !== o.id) select(o.id, true);
          const w = s2w(p.x, p.y);
          g = Object.assign({ type: 'move', id: o.id, w0: w, x0: o.x, y0: o.y }, base);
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
      if (!g.moved && Math.hypot(p.x - g.start.x, p.y - g.start.y) > 5) g.moved = true;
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
      }
      g = null;
    };
    svg.addEventListener('pointerup', end);
    svg.addEventListener('pointercancel', end);
    svg.addEventListener('pointerleave', () => { if (ui.drawing && !ptrs.size) { ui.hover = null; schedule(); } });
    svg.addEventListener('wheel', e => { e.preventDefault(); const p = loc(e); zoomAt(p, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015))); }, { passive: false });

    const ro = new ResizeObserver(() => {
      const r = $('#stage').getBoundingClientRect();
      const first = ui.W === 800 && ui.H === 600 && !ui.sized;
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
    if (window.matchMedia('(max-width: 900px)').matches) $('#stage').scrollIntoView({ behavior: 'smooth' });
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
        <label class="field" style="margin-bottom:0"><span>Nama rencana / lokasi</span><input type="text" data-scope="g" data-key="title" value="${esc(state.title)}" placeholder="mis. Flare WPS-1, Lapangan …"></label>
      </section>
      <section class="card">
        <h3>Parameter Lintasan Boom</h3>
        <div class="field-row">
          ${numField(F('clearance', 'Jarak aman dari struktur', 'm', { step: 0.5, min: 0, max: 500 }), 'g', null, 'clearance', state.clearance)}
          ${numField(F('slack', 'Kelonggaran (slack)', '%', { step: 1, min: 0, max: 300 }), 'g', null, 'slack', state.slack)}
        </div>
        <input type="range" min="0" max="30" step="0.5" data-scope="g" data-key="clearance" value="${state.clearance}" aria-label="Jarak aman">
        <p class="hint">Jarak aman = jarak boom dari tepi struktur. Slack = cadangan panjang karena boom melengkung kena arus/angin &amp; tidak bisa ditarik lurus.</p>
      </section>
      <section class="card">
        <h3>Tambah Struktur / Area</h3>
        <div class="shape-grid">${Object.entries(SHAPES).map(([k, s]) => `<button class="shape-btn" data-act="add" data-type="${k}">${shapeIcon(k)}<b>${s.name}</b><small>${s.desc}</small></button>`).join('')}</div>
      </section>
      <section class="card">
        <h3>Daftar Objek <span class="count">${state.objects.length}</span></h3>
        ${state.objects.length ? state.objects.map(objCard).join('') : '<p class="empty">Belum ada objek. Tambahkan bentuk di atas.</p>'}
        ${state.objects.length > 1 ? '<p class="hint">Jika ada beberapa objek, boom melingkari semuanya sekaligus (satu lingkaran).</p>' : ''}
      </section>`;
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
      <label class="field" style="margin-top:10px"><span>Nama</span><input type="text" data-scope="obj" data-id="${o.id}" data-key="name" value="${esc(o.name)}"></label>`;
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
    const hp = G.perimeter(G.convexHull(L));
    const need = (hp + TAU * state.clearance) * (1 + state.slack / 100);
    cells.push(`<div class="wide"><span>Kebutuhan boom jika hanya objek ini</span><b>${fmt(need, 1)} m</b></div>`);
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
    const c = ui.R && !ui.R.empty && state.objects.length ? freeSpot() : { x: snapV(ui.view.cx), y: snapV(ui.view.cy) };
    const o = makeObj(type, { name: uniqueName(S.defName), x: c.x, y: c.y });
    state.objects.push(o);
    ui.sel = o.id;
    renderAreaTab();
    changed();
    requestAnimationFrame(() => { if (!objVisible(o)) fitView(); });
    toast(`${S.name} ditambahkan`);
  }
  function freeSpot() {
    // taruh di sebelah kanan objek yang sudah ada
    let maxx = -Infinity, cy = 0, n = 0;
    state.objects.forEach(o => { const w = worldPts(o); if (w) { w.forEach(p => { maxx = Math.max(maxx, p.x); }); cy += o.y; n++; } });
    return n ? { x: snapV(maxx + 12), y: snapV(cy / n) } : { x: 0, y: 0 };
  }
  function objVisible(o) {
    const w = worldPts(o);
    if (!w) return true;
    return w.every(p => {
      const x = (p.x - ui.view.cx) * ui.view.scale + ui.W / 2, y = (p.y - ui.view.cy) * ui.view.scale + ui.H / 2;
      return x > 0 && x < ui.W && y > 0 && y < ui.H;
    });
  }

  /* ================= panel: Stok ================= */
  function renderStockTab() {
    const el = $('#tab-stock');
    const auto = state.mode === 'auto';
    el.innerHTML = `
      <section class="card">
        <h3>Stok Oil Boom Tersedia</h3>
        <div class="stock-list">${state.stock.map(stockRow).join('') || '<p class="empty">Belum ada stok boom.</p>'}</div>
        <button class="btn sm dashed" data-act="stock-add">+ Tambah jenis boom</button>
        <p class="hint">Isi panjang per segmen (section) dan jumlah unit yang ada di gudang / kapal. Contoh: 2 unit × 15 m.</p>
      </section>
      <section class="card">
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

  /* ================= panel: Hasil ================= */
  function renderResults() {
    const el = $('#resultDynamic');
    const R = ui.R;
    $('#startPosOut').textContent = `${Math.round(state.startPos)}%`;
    const dot = $('#resultDot');
    dot.className = 'tab-dot' + (!R || R.empty ? '' : R.ok ? ' ok' : ' bad');
    if (!R || R.empty) {
      el.innerHTML = `<section class="card empty-state"><svg viewBox="0 0 24 24"><path d="M3 12c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/><path d="M3 17c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/><rect x="8" y="3" width="8" height="5" rx="1"/></svg>
        <p>Belum ada struktur yang valid.<br>Tambahkan objek di tab <b>Area</b>.</p></section>`;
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
    if (!R.ok && state.mode === 'manual') {
      const tip = bestManualTip(R);
      if (tip) extra = `<p class="small">${tip}</p>`;
    }
    let cum = 0;
    const segList = R.segs.map((sg, i) => {
      const a = cum; cum += sg.len;
      return `<li><i style="--c:${sg.t.color}"></i><b>#${i + 1}</b><span class="nm">${esc(sg.t.name)}</span><small>${fmt(a)}–${fmt(cum)} m</small></li>`;
    }).join('');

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
          <div class="metric"><span>${R.mode === 'expand' ? 'Jarak boom aktual' : 'Jarak boom'} dari struktur</span><b>${fmt(R.dRing)} <small>m</small></b></div>
        </div>
        ${state.mode === 'auto' ? '' : '<p class="hint">Ubah jumlah di tab Stok Boom → Dipakai.</p>'}
      </section>
      <section class="card">
        <h3>Perhitungan Kebutuhan</h3>
        <div class="calc">
          <div class="calc-row"><span>Keliling garis luar struktur (K)</span><b>${fmt(R.hullP, 2)} m</b></div>
          <div class="calc-row"><span>+ Busur jarak aman 2π × ${fmt(R.d, 2)} m</span><b>${fmt(TAU * R.d, 2)} m</b></div>
          <div class="calc-row total"><span>= Keliling lintasan boom</span><b>${fmt(R.P, 2)} m</b></div>
          <div class="calc-row"><span>+ Kelonggaran ${fmt(sl)}%</span><b>${fmt(R.req - R.P, 2)} m</b></div>
          <div class="calc-row total grand"><span>= Total kebutuhan boom (L)</span><b>${fmt(R.req, 2)} m</b></div>
        </div>
        <p class="hint">L = (K + 2π·d) × (1 + slack)${state.joinLoss > 0 ? ` · panjang efektif tiap segmen dikurangi ${fmt(state.joinLoss, 2)} m untuk sambungan` : ''}</p>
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
      ${R.nSeg ? `<section class="card"><h3>Urutan Pemasangan</h3><ol class="seg-list">${segList}</ol>
        <p class="hint">Nomor segmen sama dengan label bulat di kanvas, dimulai dari titik awal searah jarum jam.</p></section>` : ''}`;
  }

  function bestManualTip(R) {
    const need = -R.surplus;
    // cari satu jenis yang bila ditambah secukupnya bisa menutup kekurangan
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
  function switchTab(tab) {
    ui.tab = tab;
    $$('.tabs [data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
    ['area', 'stock', 'result'].forEach(t => { $('#tab-' + t).hidden = t !== tab; });
  }

  function renderResultStatic() {
    syncInput('[data-scope=g][data-key=startPos]', state.startPos);
    syncInput('[data-scope=g][data-key=excessView]', state.excessView);
  }

  function renderPanels() {
    renderAreaTab();
    renderStockTab();
    renderResultStatic();
    invalidate();
  }

  /* ================= event panel ================= */
  function setPath(obj, path, val) {
    const ks = path.split('.');
    let o = obj;
    for (let i = 0; i < ks.length - 1; i++) o = o[ks[i]];
    o[ks[ks.length - 1]] = val;
  }

  function handleBind(el) {
    const { scope, key, id } = el.dataset;
    const isNum = el.type === 'number' || el.type === 'range';
    let val = isNum ? num(el.value, NaN) : el.value;
    if (isNum && !Number.isFinite(val)) return;
    let rebuild = null;

    if (scope === 'g') {
      const lim = { clearance: [0, 500], slack: [0, 300], joinLoss: [0, 20], startPos: [0, 100] }[key];
      if (lim) val = clamp(val, lim[0], lim[1]);
      if (key === 'title') val = String(val).slice(0, 120);
      state[key] = val;
      if (key === 'objective') { /* */ }
      if (key === 'startPos') $('#startPosOut').textContent = `${Math.round(val)}%`;
    } else if (scope === 'obj') {
      const o = getObj(id);
      if (!o) return;
      if (key === 'p.mode') {
        const d = isoDims(o.p);
        if (d.valid) Object.assign(o.p, { b: r3(d.b), s: r3(d.s), h: r3(d.h), a: r3(d.apex) });
        o.p.mode = val;
        rebuild = 'area';
      } else if (key === 'name') {
        o.name = String(val).slice(0, 60);
        const n = $(`[data-name="${o.id}"]`);
        if (n) n.textContent = o.name;
      } else if (key.startsWith('p.')) {
        const k = key.slice(2);
        if (k === 'n') val = Math.round(clamp(val, 3, 24));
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
    }
    // sinkronkan input lain dengan kunci sama (number <-> range)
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
        // rapikan nilai setelah selesai mengetik
        const { scope, key, id } = el.dataset;
        if (scope === 'stock') { const t = state.stock.find(s => s.id === id); if (t) el.value = t[key]; }
        if (scope === 'g' && key in state) el.value = r3(state[key]);
      }
    });
    panel.addEventListener('click', e => {
      const b = e.target.closest('[data-act], [data-tab]');
      if (!b) return;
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
          renderAreaTab(); changed(); toast(`“${o.name}” dihapus – Ctrl+Z / Urungkan untuk batal`);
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
        case 'play': playSim(); break;
      }
    });
  }

  /* ================= simulasi ================= */
  function playSim() {
    const R = ui.R;
    if (!R || R.empty || !R.nSeg) { toast('Belum ada boom untuk disimulasikan'); return; }
    if (!objVisibleAll()) fitView();
    ui.anim = { t0: performance.now(), dur: clamp(R.nSeg * 900, 2500, 9000) };
    if (window.matchMedia('(max-width: 900px)').matches) $('#stage').scrollIntoView({ behavior: 'smooth' });
    schedule();
  }
  function objVisibleAll() {
    const pts = contentPoints();
    return pts.every(p => {
      const x = (p.x - ui.view.cx) * ui.view.scale + ui.W / 2, y = (p.y - ui.view.cy) * ui.view.scale + ui.H / 2;
      return x > 0 && x < ui.W && y > 0 && y < ui.H;
    });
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
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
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
        ui.sel = null;
        renderPanels(); commit();
        requestAnimationFrame(fitView);
        toast('Rencana dibuka');
      } catch (e) { toast('File tidak valid'); }
    };
    rd.readAsText(file);
  }

  function exportMarkup(W, H) {
    const keepAnim = ui.anim; ui.anim = null;
    const view = fitFor(W, H, { l: 40, r: 40, t: 40, b: 70 });
    const inner = buildSvg({ W, H, view, interactive: false });
    ui.anim = keepAnim;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${inner}</svg>`;
  }

  function exportPNG() {
    if (dirty) ui.R = compute();
    const W = 1200, H = 860, scale = 2, footer = 150;
    const svg = exportMarkup(W, H);
    const img = new Image();
    img.onload = () => {
      const cv = document.createElement('canvas');
      cv.width = W * scale; cv.height = (H + footer) * scale;
      const ctx = cv.getContext('2d');
      ctx.scale(scale, scale);
      ctx.drawImage(img, 0, 0, W, H);
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, H, W, footer);
      const R = ui.R;
      ctx.fillStyle = '#0f172a';
      ctx.font = '700 24px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
      ctx.fillText(state.title || 'Rencana Oil Boom', 24, H + 38);
      ctx.font = '16px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
      ctx.fillStyle = '#334155';
      if (R && !R.empty) {
        const comp = R.counts.map((c, i) => (c > 0 ? `${c} × ${state.stock[i].name}` : '')).filter(Boolean).join(' + ') || 'tidak ada';
        ctx.fillText(`Kebutuhan: ${fmt(R.req, 2)} m  =  (keliling struktur ${fmt(R.hullP, 2)} m + 2π × jarak aman ${fmt(R.d, 2)} m) × (1 + ${fmt(state.slack)}%)`, 24, H + 68);
        ctx.fillText(`Dipakai: ${comp}  =  ${fmt(R.total, 1)} m  ·  ${R.nSeg} segmen, ${R.joints} sambungan`, 24, H + 94);
        ctx.font = '800 18px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
        ctx.fillStyle = R.ok ? '#15803d' : '#b91c1c';
        ctx.fillText(R.ok ? `✓ STOK CUKUP  (lebih ${fmt(R.surplus)} m)` : `✗ STOK KURANG ${fmt(-R.surplus)} m`, 24, H + 126);
      }
      ctx.font = '13px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
      ctx.fillStyle = '#94a3b8';
      ctx.textAlign = 'right';
      ctx.fillText(`Oil Boom Planner · ${new Date().toLocaleString('id-ID')}`, W - 24, H + 126);
      cv.toBlob(b => { if (b) { download(`${fileBase()}.png`, b); toast('Gambar PNG disimpan'); } }, 'image/png');
    };
    img.onerror = () => toast('Gagal membuat gambar');
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  function printReport() {
    if (dirty) ui.R = compute();
    const R = ui.R;
    const rows = state.objects.map(o => { const S = SHAPES[o.type]; const ok = !!localPts(o); return `<tr><td>${esc(o.name)}</td><td>${S.name}</td><td>${ok ? S.summary(o.p) : 'tidak valid'}</td><td>${fmt(o.x)}, ${fmt(o.y)} · ${fmt(o.rot)}°</td></tr>`; }).join('');
    const stockRows = state.stock.map((t, i) => `<tr><td>${esc(t.name)}</td><td>${fmt(t.len)} m</td><td>${t.qty}</td><td>${R && !R.empty ? R.counts[i] : 0}</td><td>${R && !R.empty && Number.isFinite(R.perType[i].need) ? R.perType[i].need : '–'}</td></tr>`).join('');
    $('#printArea').innerHTML = `
      <h1>${esc(state.title || 'Rencana Oil Boom')}</h1>
      <div class="meta">Dibuat: ${new Date().toLocaleString('id-ID')} · Oil Boom Planner</div>
      ${R && !R.empty ? `<div class="verdict-p ${R.ok ? 'ok' : 'bad'}">${R.ok ? `✓ STOK CUKUP – butuh ${fmt(R.req, 2)} m, dipasang ${fmt(R.effTotal, 2)} m (lebih ${fmt(R.surplus, 2)} m)` : `✗ STOK KURANG – butuh ${fmt(R.req, 2)} m, tersedia ${fmt(R.effTotal, 2)} m (kurang ${fmt(-R.surplus, 2)} m)`}</div>` : ''}
      ${exportMarkup(1000, 640)}
      <div class="cols">
        <div>
          <h2>Perhitungan</h2>
          ${R && !R.empty ? `<table>
            <tr><td>Keliling garis luar struktur (K)</td><td>${fmt(R.hullP, 2)} m</td></tr>
            <tr><td>Jarak aman (d)</td><td>${fmt(R.d, 2)} m</td></tr>
            <tr><td>Keliling lintasan = K + 2πd</td><td>${fmt(R.P, 2)} m</td></tr>
            <tr><td>Kelonggaran (slack)</td><td>${fmt(state.slack)} %</td></tr>
            <tr><th>Total kebutuhan (L)</th><th>${fmt(R.req, 2)} m</th></tr>
            <tr><td>Jumlah segmen / sambungan</td><td>${R.nSeg} / ${R.joints}</td></tr>
            <tr><td>Overlap per sambungan</td><td>${fmt(state.joinLoss, 2)} m</td></tr>
          </table>` : '<p>-</p>'}
        </div>
        <div>
          <h2>Stok &amp; Pemakaian (${state.mode === 'auto' ? 'otomatis' : 'manual'})</h2>
          <table><tr><th>Jenis</th><th>Panjang</th><th>Stok</th><th>Dipakai</th><th>Butuh jika 1 jenis</th></tr>${stockRows}</table>
        </div>
      </div>
      <h2>Struktur / Area</h2>
      <table><tr><th>Nama</th><th>Bentuk</th><th>Ukuran</th><th>Posisi (x, y) · rotasi</th></tr>${rows}</table>`;
    setTimeout(() => window.print(), 50);
  }

  function loadExample(key) {
    const ex = EXAMPLES[key];
    if (!ex) return;
    state.title = ex.title;
    state.clearance = ex.clearance;
    state.slack = ex.slack;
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
    state.objects = [];
    ui.sel = null;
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
    const menu = $('#menu'), btnMenu = $('#btnMenu');
    const closeMenu = () => { menu.hidden = true; btnMenu.setAttribute('aria-expanded', 'false'); };
    btnMenu.addEventListener('click', e => { e.stopPropagation(); menu.hidden = !menu.hidden; btnMenu.setAttribute('aria-expanded', String(!menu.hidden)); });
    document.addEventListener('click', e => { if (!menu.hidden && !menu.contains(e.target)) closeMenu(); });
    menu.addEventListener('click', e => {
      const b = e.target.closest('[data-menu]');
      if (!b) return;
      closeMenu();
      ({
        new: newPlan,
        save: saveFile,
        open: () => $('#fileInput').click(),
        png: exportPNG,
        print: printReport,
        help: () => $('#helpDialog').showModal()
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
        case 'play': playSim(); break;
      }
    });
    $('#statusChip').addEventListener('click', () => {
      switchTab('result');
      if (window.matchMedia('(max-width: 900px)').matches) $('#panel').scrollIntoView({ behavior: 'smooth' });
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
    renderPanels();
    commit();
    if ('serviceWorker' in navigator && location.protocol === 'https:') {
      navigator.serviceWorker.register('sw.js').catch(() => { /* offline opsional */ });
    }
  }

  // ekspos untuk pengujian
  window.OBApp = { get state() { return state; }, get result() { return ui.R; }, compute, SHAPES };
  init();
})();
