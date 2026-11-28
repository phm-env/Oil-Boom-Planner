/* Oil Boom Planner – geometri (convex hull, lintasan offset, sampling path) */
(function (global) {
  'use strict';
  const TAU = Math.PI * 2;
  const EPS = 1e-9;

  function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }

  /** Keliling poligon tertutup. 2 titik = bolak-balik. */
  function perimeter(pts) {
    const n = pts.length;
    if (n < 2) return 0;
    if (n === 2) return 2 * dist(pts[0], pts[1]);
    let s = 0;
    for (let i = 0; i < n; i++) s += dist(pts[i], pts[(i + 1) % n]);
    return s;
  }

  function signedArea(pts) {
    let a = 0;
    for (let i = 0, n = pts.length; i < n; i++) {
      const p = pts[i], q = pts[(i + 1) % n];
      a += p.x * q.y - q.x * p.y;
    }
    return a / 2;
  }

  function area(pts) { return Math.abs(signedArea(pts)); }

  function centroid(pts) {
    const n = pts.length;
    if (!n) return { x: 0, y: 0 };
    const A = signedArea(pts);
    if (Math.abs(A) < EPS) {
      let x = 0, y = 0;
      pts.forEach(p => { x += p.x; y += p.y; });
      return { x: x / n, y: y / n };
    }
    let cx = 0, cy = 0;
    for (let i = 0; i < n; i++) {
      const p = pts[i], q = pts[(i + 1) % n];
      const f = p.x * q.y - q.x * p.y;
      cx += (p.x + q.x) * f;
      cy += (p.y + q.y) * f;
    }
    return { x: cx / (6 * A), y: cy / (6 * A) };
  }

  /** Convex hull (Andrew monotone chain). Hasil: urutan dengan signed area positif. */
  function convexHull(points) {
    const pts = points
      .filter(p => p && Number.isFinite(p.x) && Number.isFinite(p.y))
      .map(p => ({ x: p.x, y: p.y }))
      .sort((a, b) => a.x - b.x || a.y - b.y);
    const uniq = [];
    for (const p of pts) {
      const l = uniq[uniq.length - 1];
      if (!l || Math.abs(l.x - p.x) > EPS || Math.abs(l.y - p.y) > EPS) uniq.push(p);
    }
    if (uniq.length <= 2) return uniq;
    const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
    const lower = [];
    for (const p of uniq) {
      while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= EPS) lower.pop();
      lower.push(p);
    }
    const upper = [];
    for (let i = uniq.length - 1; i >= 0; i--) {
      const p = uniq[i];
      while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= EPS) upper.pop();
      upper.push(p);
    }
    const hull = lower.slice(0, -1).concat(upper.slice(0, -1));
    return hull;
  }

  /**
   * Lintasan tertutup di sekeliling hull dengan jarak d (offset + busur di sudut).
   * Panjang analitik = keliling hull + 2πd.
   */
  function buildRing(hull, d) {
    const pieces = [];
    const n = hull.length;
    if (n === 0) return { pieces, length: 0 };
    if (n === 1) {
      if (d > 0) pieces.push({ t: 'arc', c: hull[0], r: d, a0: -Math.PI / 2, da: TAU, len: TAU * d });
      return { pieces, length: TAU * d };
    }
    const normals = [];
    for (let i = 0; i < n; i++) {
      const a = hull[i], b = hull[(i + 1) % n];
      const dx = b.x - a.x, dy = b.y - a.y;
      const L = Math.hypot(dx, dy) || 1;
      normals.push({ x: dy / L, y: -dx / L });
    }
    let total = 0;
    for (let i = 0; i < n; i++) {
      const a = hull[i], b = hull[(i + 1) % n];
      const ni = normals[i], nj = normals[(i + 1) % n];
      const p0 = { x: a.x + ni.x * d, y: a.y + ni.y * d };
      const p1 = { x: b.x + ni.x * d, y: b.y + ni.y * d };
      const L = dist(p0, p1);
      if (L > EPS) { pieces.push({ t: 'line', p0, p1, len: L }); total += L; }
      if (d > 0) {
        const a0 = Math.atan2(ni.y, ni.x);
        const a1 = Math.atan2(nj.y, nj.x);
        let da = a1 - a0;
        while (da < 0) da += TAU;
        while (da >= TAU) da -= TAU;
        if (da > 1e-7) { pieces.push({ t: 'arc', c: b, r: d, a0, da, len: da * d }); total += da * d; }
      }
    }
    return { pieces, length: total };
  }

  /** Ubah ring menjadi polyline rapat + jarak kumulatif. */
  function densify(ring, stepRad) {
    const step = stepRad || (Math.PI / 180);
    const pts = [];
    const push = (p) => {
      const l = pts[pts.length - 1];
      if (!l || Math.abs(l.x - p.x) > 1e-7 || Math.abs(l.y - p.y) > 1e-7) pts.push({ x: p.x, y: p.y });
    };
    for (const pc of ring.pieces) {
      if (pc.t === 'line') { push(pc.p0); push(pc.p1); }
      else {
        const k = Math.max(2, Math.ceil(pc.da / step));
        for (let j = 0; j <= k; j++) {
          const a = pc.a0 + pc.da * j / k;
          push({ x: pc.c.x + pc.r * Math.cos(a), y: pc.c.y + pc.r * Math.sin(a) });
        }
      }
    }
    if (pts.length > 1) {
      const f = pts[0], l = pts[pts.length - 1];
      if (Math.abs(l.x - f.x) > 1e-7 || Math.abs(l.y - f.y) > 1e-7) pts.push({ x: f.x, y: f.y });
    }
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i - 1], pts[i]));
    return { pts, cum, total: cum[cum.length - 1] || 0 };
  }

  function findIdx(D, s) {
    let lo = 0, hi = D.pts.length - 2;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (D.cum[mid] <= s) lo = mid; else hi = mid - 1;
    }
    return Math.max(0, lo);
  }

  /** Titik + arah (radian) pada jarak s sepanjang path (dibungkus/wrap). */
  function pointAt(D, s) {
    const T = D.total;
    if (!T || D.pts.length < 2) {
      const p = D.pts[0] || { x: 0, y: 0 };
      return { x: p.x, y: p.y, ang: 0 };
    }
    let a = s % T; if (a < 0) a += T;
    const i = findIdx(D, a);
    const p = D.pts[i], q = D.pts[i + 1];
    const L = D.cum[i + 1] - D.cum[i];
    const t = L > 0 ? (a - D.cum[i]) / L : 0;
    return { x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, ang: Math.atan2(q.y - p.y, q.x - p.x) };
  }

  /** Potongan polyline dari s0 sampai s1 (s1 >= s0, boleh melewati titik awal). */
  function subPath(D, s0, s1) {
    const T = D.total;
    if (!T || s1 <= s0) return [];
    const out = [pointAt(D, s0)];
    const base = Math.floor(s0 / T) * T;
    const a = s0 - base, end = s1 - base;
    const m = D.pts.length;
    let k = findIdx(D, a) + 1;
    let lap = 0, guard = 0;
    while (guard++ < m * 3) {
      if (k >= m) { k = 1; lap += T; }
      const c = D.cum[k] + lap;
      if (c >= end - 1e-9) break;
      out.push(D.pts[k]);
      k++;
    }
    out.push(pointAt(D, s1));
    return out;
  }

  /** Jarak sepanjang path dari titik terdekat ke p. */
  function nearestS(D, p) {
    let best = Infinity, bs = 0;
    for (let i = 0; i < D.pts.length - 1; i++) {
      const a = D.pts[i], b = D.pts[i + 1];
      const dx = b.x - a.x, dy = b.y - a.y;
      const L2 = dx * dx + dy * dy;
      let t = L2 ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2 : 0;
      t = Math.max(0, Math.min(1, t));
      const qx = a.x + dx * t, qy = a.y + dy * t;
      const dd = (p.x - qx) ** 2 + (p.y - qy) ** 2;
      if (dd < best) { best = dd; bs = D.cum[i] + t * Math.sqrt(L2); }
    }
    return bs;
  }

  global.OBGeo = { TAU, dist, perimeter, signedArea, area, centroid, convexHull, buildRing, densify, pointAt, subPath, nearestS };
})(window);
