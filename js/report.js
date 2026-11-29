/* Oil Boom Planner – pembuat laporan PDF & Word (.docx) tanpa library eksternal */
(function (global) {
  'use strict';

  /* ---------------- util ---------------- */
  const enc = new TextEncoder();
  function b64ToBytes(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function dataUrlBytes(url) { return b64ToBytes(url.slice(url.indexOf(',') + 1)); }
  function hexRGB(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    const n = m ? parseInt(m[1], 16) : 0;
    return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }
  const cellText = c => (c && typeof c === 'object' ? (c.text || '') : String(c ?? ''));

  /* ---------------- ZIP (store, tanpa kompresi) ---------------- */
  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(bytes) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  function zip(files) {
    const now = new Date();
    const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
    const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
    const chunks = [], central = [];
    let offset = 0;
    for (const f of files) {
      const name = enc.encode(f.name);
      const data = typeof f.data === 'string' ? enc.encode(f.data) : f.data;
      const crc = crc32(data);
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true);
      lh.setUint16(8, 0, true); lh.setUint16(10, dosTime, true); lh.setUint16(12, dosDate, true);
      lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true);
      lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
      chunks.push(new Uint8Array(lh.buffer), name, data);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true);
      ch.setUint16(10, 0, true); ch.setUint16(12, dosTime, true); ch.setUint16(14, dosDate, true);
      ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true);
      ch.setUint16(28, name.length, true); ch.setUint16(30, 0, true); ch.setUint16(32, 0, true);
      ch.setUint16(34, 0, true); ch.setUint16(36, 0, true); ch.setUint32(38, 0, true); ch.setUint32(42, offset, true);
      central.push(new Uint8Array(ch.buffer), name);
      offset += 30 + name.length + data.length;
    }
    const cdSize = central.reduce((a, c) => a + c.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
    return new Blob([...chunks, ...central, new Uint8Array(end.buffer)], { type: 'application/zip' });
  }

  /* ---------------- DOCX ---------------- */
  const xesc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function run(text, o = {}) {
    return `<w:r><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/>${o.b ? '<w:b/>' : ''}${o.color ? `<w:color w:val="${o.color}"/>` : ''}<w:sz w:val="${o.sz || 20}"/></w:rPr><w:t xml:space="preserve">${xesc(text)}</w:t></w:r>`;
  }
  function para(runs, o = {}) {
    return `<w:p><w:pPr>${o.keep ? '<w:keepNext/>' : ''}${o.shd ? `<w:shd w:val="clear" w:color="auto" w:fill="${o.shd}"/>` : ''}<w:spacing w:before="${o.before || 0}" w:after="${o.after ?? 100}"/>${o.align ? `<w:jc w:val="${o.align}"/>` : ''}</w:pPr>${runs}</w:p>`;
  }
  const TW = 9638; // lebar isi A4 (twip) dengan margin 2 cm
  function docxTable(t) {
    const widths = (t.widths || t.head.map(() => 1 / t.head.length)).map(w => Math.round(w * TW));
    const border = '<w:top w:val="single" w:sz="4" w:color="BFC7D1"/><w:left w:val="single" w:sz="4" w:color="BFC7D1"/><w:bottom w:val="single" w:sz="4" w:color="BFC7D1"/><w:right w:val="single" w:sz="4" w:color="BFC7D1"/><w:insideH w:val="single" w:sz="4" w:color="BFC7D1"/><w:insideV w:val="single" w:sz="4" w:color="BFC7D1"/>';
    const cell = (c, i, head, bold) => {
      const sw = c && typeof c === 'object' && c.swatch ? c.swatch.replace('#', '').toUpperCase() : null;
      const txt = cellText(c);
      const fill = head ? 'E2E8F0' : sw && !txt ? sw : (c && c.fill) || null;
      const runs = (sw && txt ? run('■ ', { sz: 22, color: sw }) : '') + run(txt, { b: head || bold, sz: 18 });
      return `<w:tc><w:tcPr><w:tcW w:w="${widths[i]}" w:type="dxa"/>${fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>` : ''}<w:vAlign w:val="center"/></w:tcPr>${para(runs, { after: 0 })}</w:tc>`;
    };
    const row = (cells, head, bold) => `<w:tr>${head ? '<w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>' : '<w:trPr><w:cantSplit/></w:trPr>'}${cells.map((c, i) => cell(c, i, head, bold)).join('')}</w:tr>`;
    return `<w:tbl><w:tblPr><w:tblW w:w="${TW}" w:type="dxa"/><w:tblBorders>${border}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="40" w:type="dxa"/><w:left w:w="80" w:type="dxa"/><w:bottom w:w="40" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr>
      <w:tblGrid>${widths.map(w => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>
      ${row(t.head, true)}${t.rows.map((r, i) => row(r, false, t.boldLast && i === t.rows.length - 1)).join('')}</w:tbl>${para('', { after: 60 })}`;
  }
  function drawing(rid, id, cx, cy) {
    return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="Gambar ${id}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${id}" name="gambar${id}.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  }
  function docxImage(img) {
    const cx = Math.round(TW / 1440 * 914400);
    const cy = Math.round(cx * img.h / img.w);
    return `<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:after="120"/></w:pPr>${drawing('rIdImg1', 1, cx, cy)}</w:p>`;
  }
  function docxBrand(b, logos) {
    const H = 457200; // 0,5 inci
    let logoW = 0;
    const runs = logos.map((l, i) => {
      const cx = Math.round(H * l.w / l.h);
      logoW += cx + 91440;
      return (i ? '<w:r><w:t xml:space="preserve">  </w:t></w:r>' : '') + drawing(`rIdLogo${i + 1}`, 10 + i, cx, H);
    }).join('');
    const c1 = Math.max(1200, Math.round(logoW / 914400 * 1440) + 300);
    const c2 = TW - c1;
    return `<w:tbl><w:tblPr><w:tblW w:w="${TW}" w:type="dxa"/><w:tblBorders><w:bottom w:val="single" w:sz="8" w:color="CBD5E1"/></w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid><w:gridCol w:w="${c1}"/><w:gridCol w:w="${c2}"/></w:tblGrid><w:tr>
      <w:tc><w:tcPr><w:tcW w:w="${c1}" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>${para(runs, { after: 80 })}</w:tc>
      <w:tc><w:tcPr><w:tcW w:w="${c2}" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>${para(run(b.org, { b: true, sz: 22 }), { after: 0 })}${para(run(b.app, { sz: 17, color: '64748B' }), { after: 80 })}</w:tc>
    </w:tr></w:tbl>${para('', { after: 120 })}`;
  }
  function docxSign(b) {
    const w = Math.round(TW / b.cols.length);
    const cells = b.cols.map((c, i) => `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/></w:tcPr>${para(run(c, { b: true, sz: 18 }), { align: 'center', after: 900 })}${para(run(b.names[i] ? b.names[i] : '(.............................)', { sz: 18 }), { align: 'center', after: 0 })}</w:tc>`).join('');
    return `<w:tbl><w:tblPr><w:tblW w:w="${TW}" w:type="dxa"/><w:tblBorders><w:top w:val="single" w:sz="4" w:color="BFC7D1"/><w:left w:val="single" w:sz="4" w:color="BFC7D1"/><w:bottom w:val="single" w:sz="4" w:color="BFC7D1"/><w:right w:val="single" w:sz="4" w:color="BFC7D1"/><w:insideV w:val="single" w:sz="4" w:color="BFC7D1"/></w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${b.cols.map(() => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid><w:tr><w:trPr><w:cantSplit/></w:trPr>${cells}</w:tr></w:tbl>`;
  }

  function makeDocx(doc) {
    let body = '';
    for (const b of doc.blocks) {
      if (b.t === 'brand') body += docxBrand(b, doc.logos || []);
      else if (b.t === 'h1') body += para(run(b.text, { b: true, sz: 34, color: '0B3954' }), { after: 40 });
      else if (b.t === 'meta') body += para(run(b.text, { sz: 18, color: '64748B' }), { after: 160 });
      else if (b.t === 'h2') body += para(run(b.text, { b: true, sz: 24, color: '087E8B' }), { before: 200, after: 80, keep: true });
      else if (b.t === 'p') body += para(run(b.text, { sz: 20 }));
      else if (b.t === 'bullets') body += b.items.map(it => para(run('•  ' + it, { sz: 19 }), { after: 40 })).join('');
      else if (b.t === 'status') body += para(run(b.text, { b: true, sz: 24, color: b.ok ? '166534' : '991B1B' }), { shd: b.ok ? 'DCFCE7' : 'FEE2E2', after: 160 });
      else if (b.t === 'img' && doc.image) body += docxImage(doc.image);
      else if (b.t === 'table') body += docxTable(b);
      else if (b.t === 'sign') body += docxSign(b);
    }
    const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><w:body>${body}${para(run(doc.footer || '', { sz: 16, color: '94A3B8' }), { before: 200, align: 'right' })}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`;
    const files = [
      { name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>' },
      { name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>' },
      { name: 'docProps/core.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xesc(doc.title)}</dc:title><dc:creator>Oil Boom Planner</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString().slice(0, 19)}Z</dcterms:created></cp:coreProperties>` },
      { name: 'word/document.xml', data: document },
      { name: 'word/_rels/document.xml.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${doc.image ? '<Relationship Id="rIdImg1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image1.png"/>' : ''}${(doc.logos || []).map((l, i) => `<Relationship Id="rIdLogo${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/logo${i + 1}.png"/>`).join('')}</Relationships>` }
    ];
    if (doc.image) files.push({ name: 'word/media/image1.png', data: doc.image.png });
    (doc.logos || []).forEach((l, i) => files.push({ name: `word/media/logo${i + 1}.png`, data: l.png }));
    const blob = zip(files);
    return new Blob([blob], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  }

  /* ---------------- PDF ---------------- */
  const WIN = { '€': 0x80, '‚': 0x82, '„': 0x84, '…': 0x85, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '™': 0x99 };
  const REPL = { 'π': 'pi', '✓': '', '✗': '', '≈': '~', '→': '->', '⌈': '', '⌉': '', '−': '-', '≥': '>=', '≤': '<=', '⚠': '!', '±': '±' };
  function norm(s) { let o = ''; for (const ch of String(s ?? '')) o += REPL[ch] !== undefined ? REPL[ch] : ch; return o.replace(/\s+/g, ' '); }
  function pdfStr(s) {
    let o = '';
    for (const ch of s) {
      let c = WIN[ch] || ch.codePointAt(0);
      if (c > 255) c = 63;
      if (c === 40 || c === 41 || c === 92) o += '\\' + String.fromCharCode(c);
      else o += String.fromCharCode(c);
    }
    return o;
  }
  const mctx = document.createElement('canvas').getContext('2d');
  function textW(s, size, bold) {
    mctx.font = `${bold ? 'bold ' : ''}${size}px Helvetica, Arial, "Liberation Sans", sans-serif`;
    return mctx.measureText(s).width;
  }
  function wrap(s, size, bold, maxW) {
    s = norm(s);
    if (!s) return [''];
    const words = s.split(' ');
    const lines = [];
    let cur = '';
    for (const w of words) {
      const t = cur ? cur + ' ' + w : w;
      if (textW(t, size, bold) <= maxW || !cur) cur = t;
      else { lines.push(cur); cur = w; }
    }
    if (cur) lines.push(cur);
    // potong kata yang terlalu panjang
    return lines.flatMap(l => {
      if (textW(l, size, bold) <= maxW) return [l];
      const out = []; let c = '';
      for (const ch of l) { if (textW(c + ch, size, bold) > maxW && c) { out.push(c); c = ch; } else c += ch; }
      if (c) out.push(c);
      return out;
    });
  }

  function makePdf(doc) {
    const PW = 595.28, PH = 841.89, M = 42, CW = PW - 2 * M;
    const pages = [];
    let ops = [];
    let y = M;
    const f = n => n.toFixed(2);
    const color = (hex, stroke) => { const [r, g, b] = hexRGB(hex); return `${f(r)} ${f(g)} ${f(b)} ${stroke ? 'RG' : 'rg'}`; };
    const newPage = () => { pages.push(ops); ops = []; y = M; };
    const ensure = h => { if (y + h > PH - M - 14) newPage(); };
    const text = (x, yTop, s, size, bold, hex = '#0f172a') => {
      ops.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${color(hex)} ${f(x)} ${f(PH - yTop - size * 0.82)} Td (${pdfStr(norm(s))}) Tj ET`);
    };
    const rect = (x, yTop, w, h, fill, stroke) => {
      const r = `${f(x)} ${f(PH - yTop - h)} ${f(w)} ${f(h)} re`;
      if (fill) ops.push(`${color(fill)} ${r} f`);
      if (stroke) ops.push(`0.6 w ${color(stroke, true)} ${r} S`);
    };
    const para = (s, size, bold, hex, gap = 4) => {
      const lines = wrap(s, size, bold, CW);
      const lh = size * 1.3;
      for (const l of lines) { ensure(lh); text(M, y, l, size, bold, hex); y += lh; }
      y += gap;
    };

    function table(t) {
      const widths = (t.widths || t.head.map(() => 1 / t.head.length)).map(w => w * CW);
      const size = 8.6, lh = size * 1.28, pad = 4;
      const layout = (cells, bold) => cells.map((c, i) => {
        const sw = c && typeof c === 'object' && c.swatch;
        return { lines: wrap(cellText(c), size, bold, widths[i] - 2 * pad - (sw ? 12 : 0)), sw, fill: c && c.fill ? '#' + c.fill : null };
      });
      const drawRow = (cells, head, bold) => {
        const L = layout(cells, head || bold);
        const h = Math.max(...L.map(c => c.lines.length)) * lh + 2 * pad;
        return { h, draw: () => {
          let x = M;
          L.forEach((c, i) => {
            rect(x, y, widths[i], h, head ? '#e2e8f0' : c.fill, '#bfc7d1');
            let tx = x + pad;
            if (c.sw) { rect(x + pad, y + h / 2 - 4.5, 9, 9, c.sw, '#334155'); tx += 12; }
            c.lines.forEach((l, k) => text(tx, y + pad + k * lh + 0.5, l, size, head || bold, head ? '#334155' : '#0f172a'));
            x += widths[i];
          });
          y += h;
        } };
      };
      const head = drawRow(t.head, true);
      ensure(head.h + 20); head.draw();
      t.rows.forEach((r, i) => {
        const row = drawRow(r, false, t.boldLast && i === t.rows.length - 1);
        if (y + row.h > PH - M - 14) { newPage(); drawRow(t.head, true).draw(); }
        row.draw();
      });
      y += 8;
    }

    const logos = doc.logos || [];
    for (const b of doc.blocks) {
      if (b.t === 'brand') {
        const LH = 30;
        let x = M;
        logos.forEach((l, i) => { const w = LH * l.w / l.h; ops.push(`q ${f(w)} 0 0 ${f(LH)} ${f(x)} ${f(PH - y - LH)} cm /Im${i + 2} Do Q`); x += w + 8; });
        x += logos.length ? 4 : 0;
        text(x, y + 3, b.org, 11, true, '#0f172a');
        text(x, y + 17, b.app, 8.5, false, '#64748b');
        y += LH + 6;
        ops.push(`0.8 w ${color('#cbd5e1', true)} ${f(M)} ${f(PH - y)} m ${f(PW - M)} ${f(PH - y)} l S`);
        y += 12;
      } else if (b.t === 'h1') para(b.text, 18, true, '#0b3954', 2);
      else if (b.t === 'meta') para(b.text, 9, false, '#64748b', 8);
      else if (b.t === 'h2') { ensure(60); y += 6; para(b.text, 11.5, true, '#087e8b', 2); }
      else if (b.t === 'p') para(b.text, 9.5, false, '#1e293b', 4);
      else if (b.t === 'bullets') b.items.forEach(it => para('•  ' + it, 9.2, false, '#1e293b', 1));
      else if (b.t === 'status') {
        const lines = wrap(b.text, 11, true, CW - 16);
        const h = lines.length * 14 + 12;
        ensure(h);
        rect(M, y, CW, h, b.ok ? '#dcfce7' : '#fee2e2');
        lines.forEach((l, i) => text(M + 8, y + 6 + i * 14, l, 11, true, b.ok ? '#166534' : '#991b1b'));
        y += h + 8;
      } else if (b.t === 'img' && doc.image) {
        const h = CW * doc.image.h / doc.image.w;
        ensure(h);
        ops.push(`q ${f(CW)} 0 0 ${f(h)} ${f(M)} ${f(PH - y - h)} cm /Im1 Do Q`);
        rect(M, y, CW, h, null, '#94a3b8');
        y += h + 10;
      } else if (b.t === 'table') table(b);
      else if (b.t === 'sign') {
        const h = 86, w = CW / b.cols.length;
        ensure(h + 10); y += 6;
        b.cols.forEach((c, i) => {
          const x = M + i * w;
          rect(x, y, w, h, null, '#bfc7d1');
          const tw = textW(norm(c), 9, true);
          text(x + (w - tw) / 2, y + 7, c, 9, true, '#334155');
          const nm = b.names[i] || '(.............................)';
          const nw = textW(norm(nm), 9, false);
          text(x + (w - nw) / 2, y + h - 18, nm, 9, false, '#0f172a');
        });
        y += h + 8;
      }
    }
    pages.push(ops);

    // footer nomor halaman
    pages.forEach((p, i) => {
      const s = `${doc.footer || ''}   ·   Halaman ${i + 1} / ${pages.length}`;
      const w = textW(norm(s), 7.5, false);
      p.push(`BT /F1 7.5 Tf ${color('#94a3b8')} ${f(PW - M - w)} ${f(M - 20)} Td (${pdfStr(norm(s))}) Tj ET`);
    });

    // susun objek PDF
    const objs = [];
    const add = o => { objs.push(o); return objs.length; };
    const catalogId = add(null), pagesId = add(null);
    const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    const xo = [];
    const imgObj = im => add({ head: `<< /Type /XObject /Subtype /Image /Width ${im.pw} /Height ${im.ph} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.jpeg.length} >>\nstream\n`, bin: im.jpeg, tail: '\nendstream' });
    if (doc.image) xo.push(`/Im1 ${imgObj(doc.image)} 0 R`);
    logos.forEach((l, i) => xo.push(`/Im${i + 2} ${imgObj(l)} 0 R`));
    const kids = [];
    for (const p of pages) {
      const content = p.join('\n');
      const cid = add({ head: `<< /Length ${content.length} >>\nstream\n`, bin: null, str: content, tail: '\nendstream' });
      const pid = add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >>${xo.length ? ` /XObject << ${xo.join(' ')} >>` : ''} >> /Contents ${cid} 0 R >>`);
      kids.push(pid);
    }
    objs[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
    objs[pagesId - 1] = `<< /Type /Pages /Kids [${kids.map(k => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;

    const parts = [];
    let len = 0;
    const pushStr = s => { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255; parts.push(b); len += b.length; };
    const pushBin = b => { parts.push(b); len += b.length; };
    pushStr('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    const offsets = [];
    objs.forEach((o, i) => {
      offsets.push(len);
      pushStr(`${i + 1} 0 obj\n`);
      if (typeof o === 'string') pushStr(o);
      else { pushStr(o.head); if (o.bin) pushBin(o.bin); else pushStr(o.str); pushStr(o.tail); }
      pushStr('\nendobj\n');
    });
    const xref = len;
    let x = `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
    offsets.forEach(o => { x += String(o).padStart(10, '0') + ' 00000 n \n'; });
    x += `trailer\n<< /Size ${objs.length + 1} /Root ${catalogId} 0 R /Info << /Title (${pdfStr(norm(doc.title).replace(/[–—]/g, '-').replace(/[^\x20-\x7e]/g, ''))}) /Producer (Oil Boom Planner) >> >>\nstartxref\n${xref}\n%%EOF`;
    pushStr(x);
    return new Blob(parts, { type: 'application/pdf' });
  }

  /* ---------------- HTML (cetak) ---------------- */
  function makeHtml(doc, svgMarkup) {
    const e = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    return doc.blocks.map(b => {
      if (b.t === 'brand') return `<div class="brand-p">${(doc.logos || []).map(l => `<img src="${e(l.src)}" alt="">`).join('')}<div><b>${e(b.org)}</b><span>${e(b.app)}</span></div></div>`;
      if (b.t === 'h1') return `<h1>${e(b.text)}</h1>`;
      if (b.t === 'meta') return `<div class="meta">${e(b.text)}</div>`;
      if (b.t === 'h2') return `<h2>${e(b.text)}</h2>`;
      if (b.t === 'p') return `<p>${e(b.text)}</p>`;
      if (b.t === 'bullets') return `<ul>${b.items.map(i => `<li>${e(i)}</li>`).join('')}</ul>`;
      if (b.t === 'status') return `<div class="verdict-p ${b.ok ? 'ok' : 'bad'}">${e(b.text)}</div>`;
      if (b.t === 'img') return svgMarkup || '';
      if (b.t === 'table') {
        const td = (c, tag) => { const sw = c && typeof c === 'object' && c.swatch; return `<${tag}>${sw ? `<span class="sw" style="background:${sw}"></span>` : ''}${e(cellText(c))}</${tag}>`; };
        return `<table><thead><tr>${b.head.map(h => td(h, 'th')).join('')}</tr></thead><tbody>${b.rows.map((r, i) => `<tr${b.boldLast && i === b.rows.length - 1 ? ' class="bold"' : ''}>${r.map(c => td(c, 'td')).join('')}</tr>`).join('')}</tbody></table>`;
      }
      if (b.t === 'sign') return `<table class="sign"><tr>${b.cols.map((c, i) => `<td><b>${e(c)}</b><div class="sp"></div>${e(b.names[i] || '(.............................)')}</td>`).join('')}</tr></table>`;
      return '';
    }).join('') + `<div class="foot">${e(doc.footer || '')}</div>`;
  }

  global.OBReport = { makePdf, makeDocx, makeHtml, dataUrlBytes };
})(window);
