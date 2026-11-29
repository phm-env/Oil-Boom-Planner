/* Oil Boom Planner – halaman pembuka (landing) beranimasi & tutorial interaktif */
(function () {
  'use strict';
  const APP = window.OBApp;
  const $ = (s, r = document) => r.querySelector(s);
  const SKIP_KEY = 'oil-boom-planner:skip-landing';
  const store = {
    get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* */ } }
  };

  /* ======================= LANDING ======================= */
  function wavePath(y, amp, len, width) {
    let d = `M-700 ${y}`;
    for (let x = -700; x < width; x += len) d += ` q${len / 4} ${-amp} ${len / 2} 0 t${len / 2} 0`;
    return d + ` V900 H0 Z`;
  }
  // elips cincin boom (perspektif)
  const CX = 800, CY = 655, RX = 360, RY = 100;
  const ep = a => [CX + RX * Math.cos(a * Math.PI / 180), CY + RY * Math.sin(a * Math.PI / 180)].map(v => v.toFixed(1)).join(',');
  const arc = (a, b) => `M${ep(a)} A${RX} ${RY} 0 0 1 ${ep(b)}`;

  function sceneSVG() {
    const legs = [[716, 384, 694, 650], [764, 384, 752, 650], [836, 384, 848, 650], [884, 384, 906, 650]];
    const braces = [];
    for (let i = 0; i < 3; i++) {
      const [ax, ay, bx, by] = legs[i], [cx, cy, dx, dy] = legs[i + 1];
      for (let k = 0; k < 3; k++) {
        const t0 = k / 3, t1 = (k + 1) / 3;
        const p = (x1, y1, x2, y2, t) => [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t];
        const a0 = p(ax, ay, bx, by, t0), c1 = p(cx, cy, dx, dy, t1), c0 = p(cx, cy, dx, dy, t0), a1 = p(ax, ay, bx, by, t1);
        braces.push(`M${a0} L${c1} M${c0} L${a1}`);
      }
    }
    return `<svg class="ld-scene" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id="ldSky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#030d18"/><stop offset=".45" stop-color="#0b3954"/><stop offset=".78" stop-color="#1e6a7a"/><stop offset="1" stop-color="#f59e0b"/>
        </linearGradient>
        <linearGradient id="ldSea" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#145a70"/><stop offset=".35" stop-color="#0b3954"/><stop offset="1" stop-color="#020b14"/>
        </linearGradient>
        <radialGradient id="ldSun" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fde68a" stop-opacity=".9"/><stop offset=".25" stop-color="#f59e0b" stop-opacity=".45"/><stop offset="1" stop-color="#f59e0b" stop-opacity="0"/></radialGradient>
        <radialGradient id="ldOil" cx=".5" cy=".5" r=".5">
          <stop offset="0" stop-color="#020617" stop-opacity=".92"/><stop offset=".55" stop-color="#111827" stop-opacity=".8"/>
          <stop offset=".72" stop-color="#7c3aed" stop-opacity=".45"/><stop offset=".84" stop-color="#06b6d4" stop-opacity=".35"/><stop offset=".94" stop-color="#facc15" stop-opacity=".25"/><stop offset="1" stop-color="#facc15" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="ldFlame" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#f97316"/><stop offset=".6" stop-color="#fbbf24"/><stop offset="1" stop-color="#fef3c7"/></linearGradient>
        <filter id="ldBlur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="14"/></filter>
        <path id="ldRing" d="M${ep(0)} A${RX} ${RY} 0 0 1 ${ep(180)} A${RX} ${RY} 0 0 1 ${ep(360)}"/>
      </defs>
      <rect x="-700" width="3000" height="900" fill="url(#ldSky)"/>
      <circle cx="1180" cy="440" r="320" fill="url(#ldSun)"/>
      <g class="ld-stars">${Array.from({ length: 40 }, (_, i) => `<circle  cx="${(i * 397) % 2600 - 600}" cy="${(i * 131) % 300}" r="${(i % 3) * 0.5 + 0.7}" fill="#fff" style="animation-delay:${(i % 7) * 0.6}s"/>`).join('')}</g>
      <!-- platform jauh -->
      <g fill="#0a2333" opacity=".85">
        <path d="M210 440 h70 v-14 h-70z M222 440 v-34 h8 v34z M262 440 v-28 h8 v28z M240 406 l40 -40 l3 3 l-38 40z"/>
        <path d="M1360 440 h90 v-12 h-90z M1376 440 v-30 h8 v30z M1424 440 v-36 h8 v36z M1440 404 v-40 h4 v40z"/>
      </g>
      <rect x="-700" y="438" width="3000" height="462" fill="url(#ldSea)"/>
      <rect x="-700" y="436" width="3000" height="4" fill="#fbbf24" opacity=".35"/>
      <!-- pantulan matahari -->
      <g class="ld-glint" fill="#fde68a">${Array.from({ length: 9 }, (_, i) => `<rect x="${1120 + (i % 3) * 30 - i * 4}" y="${452 + i * 18}" width="${70 - i * 5}" height="2.5" rx="1.2" opacity="${0.5 - i * 0.04}" style="animation-delay:${i * 0.25}s"/>`).join('')}</g>
      <g class="ld-wave w1" fill="#0f4c63" opacity=".55"><path d="${wavePath(500, 6, 160, 2400)}"/></g>
      <!-- cincin boom bagian belakang -->
      <g class="ld-bob">
        <path class="ld-arc a3" d="${arc(180, 270)}" stroke="#22c55e"/>
        <path class="ld-arc a4" d="${arc(270, 360)}" stroke="#ef4444"/>
      </g>
      <!-- tumpahan minyak (tertahan) -->
      <ellipse class="ld-oil" cx="${CX}" cy="${CY}" rx="300" ry="78" fill="url(#ldOil)"/>
      <!-- platform utama -->
      <g class="ld-plat">
        <g stroke="#0b1d2a" stroke-width="9" stroke-linecap="round">${legs.map(([a, b, c, d]) => `<line x1="${a}" y1="${b}" x2="${c}" y2="${d}"/>`).join('')}</g>
        <path d="${braces.join(' ')}" stroke="#12293a" stroke-width="3.5" fill="none"/>
        <rect x="672" y="356" width="256" height="30" rx="3" fill="#0b1d2a"/>
        <rect x="690" y="318" width="80" height="40" fill="#10283a"/><rect x="778" y="304" width="66" height="54" fill="#0d2232"/><rect x="852" y="326" width="58" height="32" fill="#10283a"/>
        <path d="M700 318 l30 -60 l4 2 l-28 58z" fill="#0b1d2a"/><path d="M732 258 l60 22 l-2 4 l-60 -22z" fill="#0b1d2a"/>
        <ellipse cx="881" cy="324" rx="26" ry="5" fill="#16354a"/>
        <path d="M912 356 L1040 214 l6 5 L922 360z" fill="#0b1d2a"/>
        <g class="ld-lights" fill="#fde68a">${[[700, 372], [740, 372], [790, 372], [840, 372], [890, 372], [806, 318], [722, 336]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="2.6" style="animation-delay:${i * 0.3}s"/>`).join('')}</g>
        <circle cx="1043" cy="196" r="60" fill="#f97316" opacity=".35" filter="url(#ldBlur)" class="ld-glow"/>
        <path class="ld-flame" d="M1043 216 c-14 -16 -10 -34 0 -52 c4 14 16 20 10 36 c8 -6 8 -16 6 -22 c10 14 6 32 -16 38z" fill="url(#ldFlame)"/>
        <g opacity=".25" transform="translate(0 1300) scale(1 -1)"><g stroke="#0b1d2a" stroke-width="9">${legs.map(([a, , c]) => `<line x1="${c}" y1="650" x2="${(a + c) / 2}" y2="700"/>`).join('')}</g></g>
      </g>
      <!-- cincin boom bagian depan -->
      <g class="ld-bob">
        <path class="ld-arc a1" d="${arc(0, 90)}" stroke="#f59e0b"/>
        <path class="ld-arc a2" d="${arc(90, 180)}" stroke="#3b82f6"/>
        ${[0, 90, 180, 270].map((a, i) => `<circle class="ld-joint j${i}" cx="${ep(a).split(',')[0]}" cy="${ep(a).split(',')[1]}" r="7" fill="#0f172a" stroke="#fff" stroke-width="2.5"/>`).join('')}
      </g>
      <!-- jangkar / pelampung -->
      ${[45, 135, 225, 315].map((a, i) => { const [x, y] = ep(a).split(',').map(Number); const ox = x + Math.cos(a * Math.PI / 180) * 70, oy = y + Math.sin(a * Math.PI / 180) * 26; return `<g class="ld-buoy b${i}"><line x1="${x}" y1="${y}" x2="${ox}" y2="${oy}" stroke="#fef3c7" stroke-width="1.6" stroke-dasharray="4 3"/><circle cx="${ox}" cy="${oy}" r="8" fill="#f97316" stroke="#fff" stroke-width="2"/></g>`; }).join('')}
      <!-- kapal penarik -->
      <g class="ld-boat">
        <g><path d="M-26 0 L-18 -9 L20 -9 L28 0 L20 9 L-18 9 Z" fill="#f8fafc" stroke="#0f172a" stroke-width="2.5"/><rect x="-10" y="-6" width="16" height="12" rx="2" fill="#f97316" stroke="#0f172a" stroke-width="1.5"/><path d="M-26 0 h-18" stroke="#e0f2fe" stroke-width="2" stroke-dasharray="3 4"/></g>
        <animateMotion dur="5.2s" begin="indefinite" fill="freeze" rotate="auto" keyPoints="0;1" keyTimes="0;1" calcMode="linear"><mpath href="#ldRing"/></animateMotion>
      </g>
      <g class="ld-wave w2" fill="#0a3a50" opacity=".65"><path d="${wavePath(760, 9, 220, 2400)}"/></g>
      <g class="ld-wave w3" fill="#062636" opacity=".85"><path d="${wavePath(830, 12, 280, 2400)}"/></g>
    </svg>`;
  }

  function fitScene() {
    const svg = document.querySelector('#landing .ld-scene');
    if (!svg) return;
    // desktop: pemandangan digeser ke kanan (teks di kiri); HP: fokus platform & cincin di bagian atas
    svg.setAttribute('viewBox', window.innerWidth < 760 ? '380 150 840 720' : '-500 0 2100 900');
  }
  window.addEventListener('resize', fitScene);

  function buildLanding() {
    const el = $('#landing');
    if (!el) return null;
    el.innerHTML = `${sceneSVG()}
      <div class="ld-shade"></div>
      <div class="ld-content">
        <div class="ld-logos ld-in" style="--d:.1s">
          <span class="ld-org"><img src="assets/pertamina-logo.png" alt="Pertamina Hulu Mahakam"></span>
          <img class="ld-app" src="icons/icon.svg" alt="">
        </div>
        <p class="ld-eyebrow ld-in" style="--d:.25s">Swamp delta &amp; offshore oil spill preparedness</p>
        <h1 class="ld-title ld-in" style="--d:.4s">Oil Boom <span>Planner</span></h1>
        <p class="ld-sub ld-in" style="--d:.6s">Rencanakan jumlah oil boom, titik tambat, dan lihat simulasi pemasangannya sebelum turun ke lapangan, supaya kebutuhan &amp; penambatan lebih akurat dan pas.</p>
        <ul class="ld-feats ld-in" style="--d:.8s">
          <li><b>📐</b> Hitung kebutuhan</li><li><b>⚓</b> Atur tambatan</li><li><b>🌊</b> Simulasi ombak</li><li><b>📄</b> Laporan PDF/Word</li>
        </ul>
        <div class="ld-actions ld-in" style="--d:1s">
          <button class="ld-btn primary" data-ld="start">Mulai Merencanakan <span aria-hidden="true">→</span></button>
          <button class="ld-btn ghost" data-ld="tour"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M10 8.5l6 3.5-6 3.5z"/></svg> Lihat Tutorial</button>
        </div>
        <label class="ld-skip ld-in" style="--d:1.15s"><input type="checkbox" data-ld="skip"> Langsung buka aplikasi saat dibuka lagi</label>
      </div>
      <div class="ld-foot">PT Pertamina Hulu Mahakam · dibuat oleh Muhammad Afifani Romadhan</div>`;
    fitScene();
    const mo = el.querySelector('animateMotion');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (mo && mo.beginElementAt) setTimeout(() => { try { reduced ? mo.endElement() : mo.beginElementAt(1.4); } catch (e) { /* */ } }, 0);
    return el;
  }
  function setupLanding() {
    const el = $('#landing');
    if (!el) return;
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-ld]');
      if (!b) return;
      if (b.dataset.ld === 'start') closeLanding();
      if (b.dataset.ld === 'tour') closeLanding(() => startTour());
    });
    el.addEventListener('change', e => { if (e.target.dataset.ld === 'skip') store.set(SKIP_KEY, e.target.checked ? '1' : null); });
    el.addEventListener('keydown', e => { if (e.key === 'Escape') closeLanding(); });
  }

  function openLanding() {
    const el = $('#landing');
    if (!el) return;
    el.innerHTML = '';
    buildLanding();
    el.hidden = false;
    el.classList.remove('out');
    document.documentElement.classList.remove('skip-landing');
    const cb = el.querySelector('[data-ld=skip]');
    if (cb) cb.checked = store.get(SKIP_KEY) === '1';
    setTimeout(() => { const b = el.querySelector('[data-ld=start]'); if (b) b.focus({ preventScroll: true }); }, 50);
  }
  function closeLanding(after) {
    const el = $('#landing');
    if (!el || el.hidden) { if (after) after(); return; }
    el.classList.add('out');
    setTimeout(() => { el.hidden = true; el.innerHTML = ''; if (APP && APP.fitView) APP.fitView(); if (after) after(); }, 650);
  }

  /* ======================= TUTORIAL ======================= */
  const STEPS = [
    { title: 'Selamat datang 👋', text: 'Tutorial singkat ini menunjukkan alur kerja: <b>1 · Area</b> → <b>2 · Stok</b> → <b>3 · Tambat</b> → <b>4 · Hasil</b>. Kamu bisa lewati kapan saja dan membukanya lagi dari <b>Menu → Tutorial cara pakai</b>.' },
    { target: '#stage', title: 'Kanvas rencana', text: 'Di sini area, lintasan boom, dan simulasi ditampilkan. <b>Geser</b> objek untuk memindah, tombol bulat kuning untuk <b>memutar</b>, <b>scroll / cubit</b> untuk zoom. Garis putus-putus = lintasan paling rapat sejauh jarak aman.', place: 'left' },
    { tab: 'area', target: '#cardShapes', title: '1 · Gambar struktur / area', text: 'Pilih bentuk: platform (persegi), flare (segitiga sama kaki), sumur (lingkaran), jacket, atau <b>gambar bebas</b>. <b>Tiang / Deret Tiang</b> adalah penghalang padat yang tidak bisa ditembus boom.' },
    { tab: 'area', target: '#cardParams', title: 'Jarak aman, slack & lapis', text: '<b>Jarak aman</b> = jarak boom dari struktur. <b>Slack</b> = cadangan panjang karena boom tidak bisa ditarik lurus. Pilih <b>2–3 lapis</b> bila butuh boom cadangan jika lapis 1 bocor.' },
    { tab: 'stock', target: '#cardStock .stock-row', title: '2 · Stok oil boom', text: 'Masukkan jenis boom (panjang per segmen) dan jumlah unit yang ada, misalnya 2 × 15 m.' },
    { tab: 'stock', target: '#cardMode', title: 'Otomatis atau manual', text: '<b>Otomatis</b> mencarikan kombinasi segmen paling pas. <b>Manual</b> untuk mencoba sendiri: cukup 1, 2, atau 3 segmen? Kanvas langsung berubah.' },
    { tab: 'moor', target: '#cardEnds', title: '3 · Titik tambat ujung', text: '<b>Tertutup</b>: kedua ujung disambung di titik A. <b>Terbuka</b>: ujung A dan B diikat di dua titik. Pilih diikat ke jangkar/pelampung atau ke struktur. Bulatan A/B juga bisa <b>digeser di kanvas</b>.' },
    { tab: 'moor', target: '#cardAnchors', title: 'Pasak / jangkar tengah', text: 'Tambah pasak agar bentang boom pendek dan tidak mudah terbawa ombak. Gunakan <b>Atur otomatis</b> untuk memasang pasak tiap X meter.' },
    { tab: 'moor', target: '[data-tool=wave]', title: 'Simulasi ombak & arus', text: 'Tekan tombol ini untuk melihat boom bergerak kena ombak & arus. Atur tinggi ombak, kekuatan arus, dan arahnya di tab Tambat. Boom bisa masuk ke bawah struktur rangka, tetapi tertahan oleh struktur padat & tiang.', place: 'left' },
    { target: '#statusChip', title: 'Status kebutuhan', text: 'Ringkasan selalu terlihat: <b>CUKUP / KURANG</b>, kebutuhan, dan komposisi boom. Ketuk untuk membuka tab Hasil.', place: 'bottom' },
    { tab: 'result', target: '#cardExport', title: '4 · Hasil & laporan', text: 'Lihat rincian perhitungan, urutan pemasangan, lalu ekspor laporan <b>PDF / Word</b> siap cetak lengkap dengan kop logo dan kolom tanda tangan.' },
    { target: '#btnMenu', title: 'Menu', text: 'Simpan / buka file rencana, <b>install aplikasi</b>, buka tutorial ini lagi, atau lihat halaman pembuka. Selamat merencanakan! 🎉', place: 'bottom' }
  ];
  let tour = null;

  function startTour() {
    if (tour) endTour();
    const el = document.createElement('div');
    el.id = 'tour';
    el.innerHTML = `<div class="tour-hole"></div>
      <div class="tour-card" role="dialog" aria-live="polite">
        <div class="tour-top"><span class="tour-step"></span><button class="tour-x" data-t="end" aria-label="Tutup tutorial">✕</button></div>
        <h3 class="tour-title"></h3><p class="tour-text"></p>
        <div class="tour-dots"></div>
        <div class="tour-nav"><button class="btn sm" data-t="prev">Kembali</button><button class="btn sm primary" data-t="next">Lanjut</button></div>
      </div>`;
    document.body.appendChild(el);
    tour = { el, i: 0 };
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-t]');
      if (!b) return;
      if (b.dataset.t === 'end') endTour();
      if (b.dataset.t === 'next') { if (tour.i >= STEPS.length - 1) endTour(); else showStep(tour.i + 1); }
      if (b.dataset.t === 'prev') showStep(Math.max(0, tour.i - 1));
    });
    window.addEventListener('resize', place);
    document.addEventListener('keydown', onKey);
    showStep(0);
  }
  function onKey(e) {
    if (!tour) return;
    if (e.key === 'Escape') endTour();
    else if (e.key === 'ArrowRight') { if (tour.i < STEPS.length - 1) showStep(tour.i + 1); }
    else if (e.key === 'ArrowLeft') showStep(Math.max(0, tour.i - 1));
  }
  function endTour() {
    if (!tour) return;
    tour.el.remove();
    window.removeEventListener('resize', place);
    document.removeEventListener('keydown', onKey);
    tour = null;
  }
  function showStep(i) {
    tour.i = i;
    const st = STEPS[i];
    if (st.tab && APP && APP.switchTab) APP.switchTab(st.tab);
    const c = tour.el;
    c.querySelector('.tour-step').textContent = `Langkah ${i + 1} dari ${STEPS.length}`;
    c.querySelector('.tour-title').innerHTML = st.title;
    c.querySelector('.tour-text').innerHTML = st.text;
    c.querySelector('.tour-dots').innerHTML = STEPS.map((_, k) => `<i class="${k === i ? 'on' : k < i ? 'done' : ''}"></i>`).join('');
    c.querySelector('[data-t=prev]').disabled = i === 0;
    c.querySelector('[data-t=next]').textContent = i === STEPS.length - 1 ? 'Selesai' : 'Lanjut';
    const t = st.target ? $(st.target) : null;
    if (t) t.scrollIntoView({ block: 'center', behavior: 'smooth' });
    c.classList.add('moving');
    setTimeout(() => { place(); c.classList.remove('moving'); }, t ? 380 : 30);
  }
  function place() {
    if (!tour) return;
    const st = STEPS[tour.i];
    const hole = tour.el.querySelector('.tour-hole'), card = tour.el.querySelector('.tour-card');
    const t = st.target ? $(st.target) : null;
    const vw = window.innerWidth, vh = window.innerHeight, pad = 8, m = 14;
    const mobile = vw < 700;
    if (!t) {
      Object.assign(hole.style, { left: `${vw / 2}px`, top: `${vh / 2}px`, width: '0px', height: '0px' });
      card.className = 'tour-card center';
      card.style.left = ''; card.style.top = '';
      return;
    }
    const r = t.getBoundingClientRect();
    const x = Math.max(4, r.left - pad), y = Math.max(4, r.top - pad);
    const w = Math.min(vw - 8, r.right + pad) - x, h = Math.min(vh - 8, r.bottom + pad) - y;
    Object.assign(hole.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
    card.className = 'tour-card';
    if (mobile) { card.classList.add('sheet'); card.style.left = ''; card.style.top = ''; if (y + h > vh * 0.55) card.classList.add('top'); return; }
    const cw = card.offsetWidth, ch = card.offsetHeight;
    const pref = st.place || 'right';
    const opts = {
      right: [x + w + m, y], left: [x - cw - m, y], bottom: [x, y + h + m], top: [x, y - ch - m]
    };
    const fits = ([cx, cy]) => cx >= 8 && cy >= 8 && cx + cw <= vw - 8 && cy + ch <= vh - 8;
    let pos = opts[pref];
    if (!fits(pos)) pos = ['right', 'left', 'bottom', 'top'].map(k => opts[k]).find(fits) || [vw / 2 - cw / 2, vh - ch - 16];
    card.style.left = `${Math.min(vw - cw - 8, Math.max(8, pos[0]))}px`;
    card.style.top = `${Math.min(vh - ch - 8, Math.max(8, pos[1]))}px`;
  }

  /* ======================= init ======================= */
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-menu=tour], [data-menu=landing], [data-start-tour]');
    if (!b) return;
    const menu = $('#menu'); if (menu) menu.hidden = true;
    const dlg = b.closest('dialog'); if (dlg) dlg.close();
    if (b.dataset.menu === 'landing') openLanding();
    else startTour();
  });
  setupLanding();
  if (store.get(SKIP_KEY) === '1') { const el = $('#landing'); if (el) el.hidden = true; }
  else openLanding();
  window.OBOnboarding = { startTour, openLanding, closeLanding };
})();
