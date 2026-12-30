/* PDF-Editor – Bedienung. Alles läuft im Browser, keine Datei verlässt das Gerät. */
(() => {
'use strict';
const C = PDFCore, $ = s => document.querySelector(s), { ap, viewT } = C;
pdfjsLib.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.min.js';
const PJ = { cMapUrl: 'lib/cmaps/', cMapPacked: true, standardFontDataUrl: 'lib/standard_fonts/', isEvalSupported: false, fontExtraProperties: true };
const uid = () => Math.random().toString(36).slice(2, 9);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const rnd = v => Math.round(v * 100) / 100;

const IC = {
  close: '<path d="M4 20V5h6l2 3h8v12z"/>', undo: '<path d="M8 5 4 9l4 4M4 9h10a5 5 0 0 1 0 10h-3"/>', redo: '<path d="m16 5 4 4-4 4M20 9H10a5 5 0 0 0 0 10h3"/>',
  pages: '<path d="M8 3h9l3 3v11H8zM4 7v14h12"/>', edit: '<path d="M4 6V4h12v2M10 4v15M7 19h6M17 11l4 4M21 11l-4 4"/>', text: '<path d="M5 6V4h14v2M12 4v16M9 20h6"/>',
  white: '<path d="M3 7h18v10H3z" fill="#fff"/><path d="M7 12h10" stroke-dasharray="2 3"/>', shape: '<path d="M3 4h10v10H3z"/><circle cx="16" cy="15" r="5.5"/>',
  pen: '<path d="m4 20 1-5L16 4l4 4L9 19z"/>', img: '<path d="M3 5h18v14H3z"/><circle cx="8.5" cy="10" r="1.5"/><path d="m4 18 6-5 4 3 3-3 4 4"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>', del: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>', copy: '<path d="M8 8h12v12H8zM16 8V4H4v12h4"/>'
};
const ic = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${IC[n]}</svg>`;
const TOOLS = [['edit', 'Bearbeiten'], ['text', 'Text neu'], ['white', 'Weiß'], ['shape', 'Formen'], ['pen', 'Stift'], ['img', 'Bild']];
const COL = ['#000000', '#1d3f8f', '#c0271d', '#1b7a3d', '#f4c22b', '#ffffff'];
const D = { tool: 'edit', white: 'feld', whiteCol: '#ffffff', brush: 14, shape: 'rect', stroke: '#c0271d', fill: null, sw: 2, pen: '#1d3f8f', psw: 2, tcol: '#000000' };

let S = null, pjs = null, lib = null, A = {}, R = new Map(), hist = [], hi = -1, sel = null, z = 1, worker = null;
const assets = new Map();
const pageOf = id => S.pages.find(p => p.id === id);
const size = p => { const w = p.view[2] - p.view[0], h = p.view[3] - p.view[1]; return p.rot % 180 ? [h, w] : [w, h]; };

/* ---------- Meldungen ---------- */
let tT; const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tT); tT = setTimeout(() => t.classList.remove('on'), 3600); };
const busy = m => { $('#busy').hidden = !m; if (m) $('#busy span').textContent = m; };
function dialog(title, html) {
  const d = $('#dlg'); d.innerHTML = `<div class="dh"><h2>${esc(title)}</h2><button class="ib" data-x aria-label="Schließen">${ic('x')}</button></div><div class="db">${html}</div>`;
  if (!d.open) d.showModal(); d.querySelector('[data-x]').onclick = () => d.close(); d.onclick = e => { if (e.target === d) d.close(); }; return d;
}

/* ---------- Schriften ---------- */
const FACES = { arimo: 'Arimo (wie Arial)', tinos: 'Tinos (wie Times New Roman)', carlito: 'Carlito (wie Calibri)', caladea: 'Caladea (wie Cambria)', cousine: 'Cousine (wie Courier New)', opensans: 'Open Sans', roboto: 'Roboto', caveat: 'Caveat (Handschrift)' };
const faces = new Map(), fams = new Map(); // fams: Schriften aus dem Dokument
function faceObj(fam, b, i) {
  if (fam === 'caveat') i = false;
  const key = fam + '-' + ((b ? 'b' : '') + (i ? 'i' : '') || 'r');
  let f = faces.get(key);
  if (!f) {
    f = { key, css: 'E-' + key, cache: new Map() }; faces.set(key, f);
    f.ready = fetch('fonts/' + key + '.ttf').then(r => r.arrayBuffer()).then(async buf => {
      f.bytes = new Uint8Array(buf); f.fk = fontkit.create(f.bytes);
      const ff = new FontFace(f.css, buf.slice(0)); await ff.load(); document.fonts.add(ff);
      later();
    }).catch(() => { f.fail = true; });
  }
  return f;
}
let lT; const later = () => { clearTimeout(lT); lT = setTimeout(() => { if (S) { S.pages.forEach(draw); drawSel(); } }, 30); };
function faceGlyph(f, ch) {
  if (!f.fk) return { f, w: 500, d: ch };
  let g = f.cache.get(ch);
  if (g === undefined) { const cp = ch.codePointAt(0); g = f.fk.hasGlyphForCodePoint(cp) ? { f, w: f.fk.glyphForCodePoint(cp).advanceWidth / f.fk.unitsPerEm * 1000, d: ch } : null; f.cache.set(ch, g); }
  return g;
}
function similar(name, serif, mono) {
  const n = name.toLowerCase().replace(/[^a-z]/g, '');
  return /calibri|carlito/.test(n) ? 'carlito' : /cambria|caladea|georgia/.test(n) ? 'caladea' : /cour|cousine|mono|consol/.test(n) || mono ? 'cousine'
    : /times|tinos|garamond|serif(?!s)|roman/.test(n) && !/sans/.test(n) || serif ? 'tinos' : /opensans|segoe/.test(n) ? 'opensans' : /roboto/.test(n) ? 'roboto' : 'arimo';
}
function addDocFont(pj, g) {
  const key = 'd:' + pj.loadedName;
  for (const f of fams.values()) { const v = f.vars.find(v => v.key === key); if (v) return f; }
  const base = (pj.name || g.info.base || 'Schrift').replace(/^[A-Z]{6}\+/, ''), bold = /bold|black|heavy|demi/i.test(base) || !!pj.bold, ital = /ital|obli/i.test(base) || !!pj.italic;
  let fam = base.replace(/PSMT|PS(?=-|$)|MT$/g, '').replace(/[-,_ ]*(semi|extra|demi)?(bold|black|heavy|italic|oblique|regular|roman)/gi, '').replace(/[-,]+$/, '') || base;
  fam = fam.replace(/^CIDFont\+/, 'Schrift ').replace(/([a-z])([A-Z])/g, '$1 $2');
  const v = { key, doc: true, css: pj.loadedName, ref: [g.ref.objectNumber, g.ref.generationNumber], nbytes: g.info.nbytes, bold, ital, rev: new Map(), pj, cache: new Map() };
  const tu = pj.toUnicode, m = tu && (tu._map || tu); if (m && typeof m === 'object') for (const c in m) { const u = m[c]; if (typeof u === 'string' && [...u].length === 1) { if (!v.rev.has(u)) v.rev.set(u, []); v.rev.get(u).push(+c); } }
  try { if (pj.data) v.fk = fontkit.create(new Uint8Array(pj.data)); } catch (e) { /* ohne Prüfung weiter */ }
  if (!fams.has(fam)) fams.set(fam, { name: fam, sim: similar(base, pj.isSerifFont, pj.isMonospace), vars: [], n: 0 });
  const f = fams.get(fam); f.vars.push(v); cache.clear(); return f;
}
function docGlyph(v, ch) {
  let g = v.cache.get(ch); if (g !== undefined) return g; g = null;
  for (const code of v.rev.get(ch) || []) {
    const w = v.pj.widths && v.pj.widths[code] !== undefined ? v.pj.widths[code] : v.pj.defaultWidth;
    if (!(w > 0)) continue;
    const cp = v.pj.toFontChar && v.pj.toFontChar[code] || code;
    if (v.fk) { if (!v.fk.hasGlyphForCodePoint(cp)) continue; if (ch.trim()) { try { if (!v.fk.glyphForCodePoint(cp).path.commands.length) continue; } catch (e) { /* egal */ } } }
    g = { f: v, w, code, d: String.fromCodePoint(cp) }; break;
  }
  v.cache.set(ch, g); return g;
}
const cache = new Map();
function glyph(a, ch) {
  const k = a.font + (a.b ? 'b' : '') + (a.i ? 'i' : '') + ch; if (cache.has(k)) return cache.get(k);
  let g = null, fam = a.font, wait = false;
  if (fam.startsWith('doc:')) {
    const f = fams.get(fam.slice(4)); fam = f ? f.sim : 'arimo';
    if (f) for (const v of f.vars) if (v.bold === !!a.b && v.ital === !!a.i && (g = docGlyph(v, ch))) break;
  }
  for (const t of [fam, 'arimo', 'tinos', 'cousine']) { if (g) break; const f = faceObj(t, a.b, a.i); g = faceGlyph(f, ch); if (!f.fk) wait = true; }
  if (!g) g = { f: null, w: ch.trim() ? 0 : 260, d: '', bad: !!ch.trim() };
  if (!wait) cache.set(k, g); return g;
}
function layout(a) {
  const hs = a.hs || 1, lh = (a.lh || 1.2) * a.size, lines = [], max = a.w || a.maxw || 0; let W = 0;
  const push = chars => { let x = 0; const gl = chars.map(ch => { const g = glyph(a, ch), o = { f: g.f, ch, code: g.code, d: g.d, x, w: g.w / 1000 * a.size }; x += o.w; return o; }); lines.push({ gl, w: x * hs }); W = Math.max(W, x * hs); };
  for (const para of a.text.split('\n')) {
    if (!max) { push([...para]); continue; }
    let cur = [], w = 0;
    for (const word of para.match(/\S+\s*|\s+/g) || ['']) {
      const cs = [...word], ww = cs.reduce((s, c) => s + glyph(a, c).w / 1000 * a.size * hs, 0);
      if (cur.length && w + ww > max + 0.5 + glyph(a, ' ').w / 1000 * a.size) { push(cur); cur = []; w = 0; }
      cur.push(...cs); w += ww;
    }
    push(cur);
  }
  const bw = a.w || W;
  lines.forEach((l, i) => { l.y = 0.9 * a.size + i * lh; l.x = a.align === 'c' ? (bw - l.w) / 2 : a.align === 'r' ? bw - l.w : 0; });
  return { lines, hs, w: Math.max(bw, a.size * 0.4), h: lines.length * lh };
}
const missing = a => a.font.startsWith('doc:') ? [...new Set([...a.text].filter(c => c.trim() && !(glyph(a, c).f || {}).doc))] : [];
const fontName = id => id.startsWith('doc:') ? id.slice(4) : FACES[id].split(' (')[0];

/* ---------- Seite auswerten: Textstellen mit Schrift und Farbe ---------- */
function analyse(idx) {
  return A[idx] || (A[idx] = (async () => {
    const pg = await pjs.getPage(idx + 1), tc = await pg.getTextContent(); let gl = [];
    try { gl = await C.scan(lib, lib.getPages()[idx].node); } catch (e) { console.warn(e); }
    const names = [...new Set(tc.items.map(i => i.fontName).filter(Boolean))], pf = {}; let asked = false;
    for (const n of names) {
      try { pf[n] = pg.commonObjs.get(n); } catch (e) { if (!asked) { asked = true; await pg.getOperatorList(); } pf[n] = await Promise.race([new Promise(r => { try { pg.commonObjs.get(n, r); } catch (e) { r(null); } }), new Promise(r => setTimeout(r, 4000, null))]); }
    }
    const runs = []; let last = null;
    for (const it of tc.items) {
      if (!it.str || !it.str.trim() || !it.transform) continue;
      const t = it.transform, sz = Math.hypot(t[2], t[3]) || Math.hypot(t[0], t[1]), l = Math.hypot(t[0], t[1]) || 1, u = [t[0] / l, t[1] / l], o = [t[4], t[5]];
      if (last && last.fn === it.fontName && Math.abs(last.size - sz) < 0.2 && last.u[0] * u[0] + last.u[1] * u[1] > 0.999) {
        const dx = o[0] - last.o[0], dy = o[1] - last.o[1], gap = dx * u[0] + dy * u[1] - last.len;
        if (Math.abs(u[0] * dy - u[1] * dx) < 0.1 * sz && gap > -0.3 * sz && gap < 1.2 * sz) {
          if (gap > 0.15 * sz && !/\s$/.test(last.str) && !/^\s/.test(it.str)) last.str += ' ';
          last.str += it.str; last.len += gap + it.width; continue;
        }
      }
      runs.push(last = { str: it.str, o, u, size: sz, len: it.width, fn: it.fontName });
    }
    for (const r of runs) {
      let g = null, best = 0.5 * r.size; for (const c of gl) { const d = Math.hypot(c.o[0] - r.o[0], c.o[1] - r.o[1]); if (d < best) { best = d; g = c; } }
      r.str = r.str.replace(/\s+$/, ''); r.col = g && g.col; r.cover = !g || g.unsup || g.tr === 3;
      const pj = pf[r.fn], nm = pj && pj.name || g && g.info.base || '';
      if (pj && g && g.ref && !g.unsup && !g.info.type3) { const f = addDocFont(pj, g), v = f.vars.find(v => v.key === 'd:' + pj.loadedName); f.n += r.str.length; r.font = 'doc:' + f.name; r.b = v.bold; r.i = v.ital; }
      else { r.font = similar(nm, pj && pj.isSerifFont, pj && pj.isMonospace); r.b = /bold/i.test(nm); r.i = /ital|obli/i.test(nm); }
    }
    return runs;
  })().catch(e => { console.warn(e); return []; }));
}

/* ---------- Öffnen ---------- */
async function open(bytes, name) {
  busy('PDF wird geöffnet');
  try {
    let doc = await getDoc(bytes), d2 = null;
    try { d2 = await PDFLib.PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false }); if (d2.isEncrypted || d2.getPages().length !== doc.numPages) d2 = null; } catch (e) { d2 = null; }
    if (!d2) { bytes = await raster(doc); doc = await getDoc(bytes); d2 = await PDFLib.PDFDocument.load(bytes); setTimeout(toast, 500, 'Geschütztes PDF: Die Seiten sind als Bild geladen. Abdecken und neu schreiben geht.'); }
    reset(); pjs = doc; lib = d2; const pages = [];
    for (let i = 0; i < doc.numPages; i++) { const p = await doc.getPage(i + 1); pages.push({ id: uid(), src: 's', idx: i, view: p.view.slice(), rot: p.rotate, anns: [] }); }
    S = { name: name.replace(/\.pdf$/i, ''), srcs: new Map([['s', { bytes }]]), form: {}, pages }; start();
  } catch (e) { console.error(e); if (e.name !== 'Abbruch') toast('Diese Datei lässt sich nicht als PDF öffnen.'); }
  busy();
}
function getDoc(bytes) {
  worker = worker || new pdfjsLib.PDFWorker();
  const t = pdfjsLib.getDocument(Object.assign({ data: bytes.slice(), worker }, PJ));
  t.onPassword = (cb, why) => { const p = prompt(why === 2 ? 'Passwort falsch. Nochmal:' : 'Dieses PDF hat ein Passwort:'); if (p === null) { const e = new Error(); e.name = 'Abbruch'; cb(e); } else cb(p); };
  return t.promise;
}
async function raster(doc) {
  const out = await PDFLib.PDFDocument.create();
  for (let i = 1; i <= doc.numPages; i++) {
    const p = await doc.getPage(i), v = p.getViewport({ scale: 2 }), c = document.createElement('canvas'); c.width = v.width; c.height = v.height;
    await p.render({ canvasContext: c.getContext('2d'), viewport: v }).promise;
    const im = await out.embedJpg(await blobBytes(c, 'image/jpeg')); out.addPage([v.width / 2, v.height / 2]).drawImage(im, { x: 0, y: 0, width: v.width / 2, height: v.height / 2 }); c.width = 0;
  }
  return out.save();
}
const blobBytes = async (c, t) => new Uint8Array(await (await new Promise(r => c.toBlob(r, t, 0.9))).arrayBuffer());
function reset() { sel = null; A = {}; fams.clear(); cache.clear(); R.forEach(r => r.el.remove()); R.clear(); hist = []; hi = -1; if (pjs) pjs.destroy(); pjs = lib = null; }
function blank() { reset(); S = { name: 'Neues Dokument', srcs: new Map(), form: {}, pages: [{ id: uid(), src: null, idx: 0, view: [0, 0, 595.28, 841.89], rot: 0, anns: [] }] }; start(); }
function start() {
  document.body.classList.remove('start'); $('#docName').textContent = S.name; hist = [snap()]; hi = 0; dirty = false;
  const w = Math.max(...S.pages.map(p => size(p)[0])); setZ(Math.min(($('#desk').clientWidth - 20) / w, 1.5)); build(); setTool('edit'); buttons();
}

/* ---------- Verlauf ---------- */
let dirty = false; const snap = () => JSON.stringify(S.pages);
function commit() { const s = snap(); if (s === hist[hi]) return; hist = hist.slice(0, hi + 1); hist.push(s); if (hist.length > 80) hist.shift(); hi = hist.length - 1; dirty = true; buttons(); }
function step(d) { if (!hist[hi + d]) return; sel = null; hi += d; S.pages = JSON.parse(hist[hi]); build(); panel(); buttons(); }
function buttons() { $('#bUndo').disabled = hi <= 0; $('#bRedo').disabled = hi >= hist.length - 1; }

/* ---------- Anzeige ---------- */
const io = new IntersectionObserver(es => es.forEach(e => { const r = R.get(e.target.dataset.p); if (r) { r.vis = e.isIntersecting; if (r.vis) paint(r.id); else if (r.cv.width) { r.cv.width = r.cv.height = 0; r.key = ''; } } }), { root: $('#desk'), rootMargin: '900px 0px' });
function build() {
  const host = $('#pages'), keep = new Set(S.pages.map(p => p.id));
  R.forEach((r, id) => { if (!keep.has(id)) { io.unobserve(r.el); r.el.remove(); R.delete(id); } });
  S.pages.forEach((p, i) => {
    let r = R.get(p.id);
    if (!r) { const el = document.createElement('div'); el.className = 'pg'; el.dataset.p = p.id; el.innerHTML = '<canvas></canvas><svg></svg>'; r = { id: p.id, el, cv: el.firstChild, svg: el.lastChild, key: '' }; R.set(p.id, r); }
    const [w, h] = size(p); r.el.style.setProperty('--w', w); r.el.style.setProperty('--h', h); r.svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    if (host.children[i] !== r.el) host.insertBefore(r.el, host.children[i] || null); io.observe(r.el); draw(p); if (r.vis) paint(p.id);
  });
  drawSel();
}
const changed = a => a.edit && a.edit.o !== sig(a);
const sig = a => JSON.stringify([a.text, a.x, a.y, a.rot, a.font, a.b, a.i, a.size, a.color, a.align, a.w, a.lh]);
const regions = p => p.anns.filter(changed).flatMap(a => a.edit.regions);
async function paint(id) {
  const p = pageOf(id), r = R.get(id); if (!p || !r || !p.src) return;
  const [w, h] = size(p), sc = Math.min(z * Math.min(devicePixelRatio || 1, 3), Math.sqrt(9e6 / (w * h))), reg = regions(p), key = [p.rot, sc.toFixed(2), JSON.stringify(reg)].join('|');
  if (r.key === key) return; r.key = key; let tmp = null;
  try {
    let pg = await pjs.getPage(p.idx + 1);
    if (reg.length) { const c = await C.previewPage(lib, p.idx, reg); if (r.key !== key) return; tmp = await getDoc(c.bytes); pg = await tmp.getPage(1); }
    const v = pg.getViewport({ scale: sc, rotation: p.rot }), c = document.createElement('canvas'); c.width = Math.round(v.width); c.height = Math.round(v.height);
    await pg.render({ canvasContext: c.getContext('2d'), viewport: v }).promise;
    if (r.key === key && r.vis) { r.cv.width = c.width; r.cv.height = c.height; r.cv.getContext('2d').drawImage(c, 0, 0); } c.width = 0;
  } catch (e) { console.warn(e); if (r.key === key) r.key = ''; }
  if (tmp) tmp.destroy();
  if (!r.runs) { r.runs = await analyse(p.idx); draw(p); if (sel === null) panel(); }
}
function inner(a) {
  if (a.t === 'text') {
    const L = layout(a); let s = a.cov ? `<rect x="${a.cov.x}" y="${a.cov.y}" width="${a.cov.w}" height="${a.cov.h}" fill="${a.cov.c}"/>` : ''; s += `<rect width="${L.w}" height="${L.h}" fill="transparent"/>`;
    for (const l of L.lines) for (let i = 0; i < l.gl.length;) {
      const f = l.gl[i].f; let j = i; while (j < l.gl.length && l.gl[j].f === f) j++;
      if (f) { const g = l.gl.slice(i, j); s += `<text transform="translate(${rnd(l.x)} ${rnd(l.y)}) scale(${L.hs} 1)" x="${g.flatMap(q => q.d.length > 1 ? [rnd(q.x), rnd(q.x)] : [rnd(q.x)]).join(' ')}" y="0" font-family="'${f.css}'" font-size="${a.size}" fill="${a.color}" style="white-space:pre;font-kerning:none;font-variant-ligatures:none">${esc(g.map(q => q.d).join(''))}</text>`; } i = j;
    }
    return s;
  }
  const st = `fill="${a.fill || 'none'}" stroke="${a.stroke || 'none'}" stroke-width="${a.sw || 0}" pointer-events="all"`;
  if (a.t === 'rect') return `<rect width="${a.w}" height="${a.h}" ${st}/>`;
  if (a.t === 'ell') return `<ellipse cx="${a.w / 2}" cy="${a.h / 2}" rx="${a.w / 2}" ry="${a.h / 2}" ${st}/>`;
  if (a.t === 'line') {
    const h = a.arrow ? C.arrowHead(a.x2, a.y2, a.sw) : null, e = h ? h.end : [a.x2, a.y2];
    return `<path d="M0 0L${a.x2} ${a.y2}" stroke="transparent" stroke-width="${a.sw + 16}"/><path d="M0 0L${e.join(' ')}" stroke="${a.stroke}" stroke-width="${a.sw}" stroke-linecap="round"/>` + (h ? `<path d="M${h.tri.map(q => q.join(' ')).join('L')}Z" fill="${a.stroke}"/>` : '');
  }
  if (a.t === 'ink') return a.strokes.map(s => `<path d="${C.svgPath(C.inkPath(s))}" fill="none" stroke="${a.stroke}" stroke-width="${a.sw}" stroke-linecap="round" stroke-linejoin="round"/>`).join('');
  if (a.t === 'img') return `<image href="${(assets.get(a.asset) || {}).url || ''}" width="${a.w}" height="${a.h}" preserveAspectRatio="none"/>`;
  return '';
}
const node = a => `<g data-a="${a.id}" transform="translate(${rnd(a.x)} ${rnd(a.y)}) rotate(${a.rot || 0})">${inner(a)}</g>`;
function draw(p) {
  const r = R.get(p.id); if (!r) return; let s = '';
  if (D.tool === 'edit' && r.runs) {
    const V = viewT(p.view, p.rot), used = p.anns.filter(a => a.edit).flatMap(a => a.edit.regions.map(q => q.o.join()));
    r.runs.forEach((q, i) => { if (used.includes(q.o.join())) return; const [x, y] = ap(V, ...q.o), [x2, y2] = ap(V, q.o[0] + q.u[0], q.o[1] + q.u[1]); s += `<rect class="run" data-r="${i}" x="-1" y="${rnd(-0.88 * q.size)}" width="${rnd(q.len + 2)}" height="${rnd(1.15 * q.size)}" transform="translate(${rnd(x)} ${rnd(y)}) rotate(${rnd(Math.atan2(y2 - y, x2 - x) * 180 / Math.PI)})"/>`; });
  }
  r.svg.innerHTML = s + p.anns.map(node).join('');
}
function redraw(p, a) { const g = R.get(p.id).svg.querySelector(`[data-a="${a.id}"]`); if (g) g.outerHTML = node(a); else draw(p); drawSel(); }

/* ---------- Auswahl ---------- */
function box(a) {
  if (a.t === 'text') { const L = layout(a); return [0, 0, L.w, L.h]; }
  if (a.t === 'line') return [Math.min(0, a.x2), Math.min(0, a.y2), Math.max(0, a.x2), Math.max(0, a.y2)];
  if (a.t === 'ink') { const P = a.strokes.flat(), m = a.sw / 2; return [Math.min(...P.map(p => p[0])) - m, Math.min(...P.map(p => p[1])) - m, Math.max(...P.map(p => p[0])) + m, Math.max(...P.map(p => p[1])) + m]; }
  return [0, 0, a.w, a.h];
}
const cur = () => { if (!sel) return null; const p = pageOf(sel.p), a = p && p.anns.find(x => x.id === sel.a); return a ? { p, a } : null; };
function drawSel() {
  let d = $('#sel'); const c = cur(); if (!c) { if (d) d.remove(); return; }
  if (!d) { d = document.createElement('div'); d.id = 'sel'; d.addEventListener('pointerdown', selDown); }
  const { p, a } = c, r = R.get(p.id); if (d.parentNode !== r.el) r.el.appendChild(d);
  const b = box(a), px = v => `calc(var(--z)*${rnd(v)}px)`, M = C.rotM(a.rot || 0, a.x, a.y), o = ap(M, b[0], b[1]);
  d.style.cssText = `left:${px(o[0])};top:${px(o[1])};width:${px(b[2] - b[0])};height:${px(b[3] - b[1])};transform:rotate(${a.rot || 0}deg);outline-color:${a.t === 'line' ? 'transparent' : ''}`;
  const H = a.t === 'text' ? [['r', 1, .5], ['se', 1, 1]] : a.t === 'line' ? [['p0', -b[0] / (b[2] - b[0] || 1), -b[1] / (b[3] - b[1] || 1)], ['p1', (a.x2 - b[0]) / (b[2] - b[0] || 1), (a.y2 - b[1]) / (b[3] - b[1] || 1)]] : a.t === 'ink' ? [['se', 1, 1]] : [['nw', 0, 0], ['ne', 1, 0], ['sw', 0, 1], ['se', 1, 1]];
  if (d.childElementCount !== H.length || d.dataset.t !== a.t) { d.dataset.t = a.t; d.innerHTML = H.map(h => `<b data-h="${h[0]}" class="${h[0] === 'r' ? 'r' : ''}"></b>`).join(''); }
  H.forEach((h, i) => { d.children[i].style.left = h[1] * 100 + '%'; d.children[i].style.top = h[2] * 100 + '%'; });
}
function select(p, a) { if (sel && a && sel.a === a.id) return; unselect(); if (a) { sel = { p: p.id, a: a.id }; drawSel(); panel(); } }
function unselect() {
  const c = cur(); sel = null; if (c) { const { p, a } = c; if ((a.edit && !changed(a)) || (a.t === 'text' && !a.edit && !a.text.trim())) p.anns.splice(p.anns.indexOf(a), 1); draw(p); paint(p.id); commit(); }
  drawSel(); panel();
}
const pt = (e, p) => { const q = R.get(p.id).el.getBoundingClientRect(); return [(e.clientX - q.left) / z, (e.clientY - q.top) / z]; };
function drag(e, move, end) {
  const id = e.pointerId, mv = q => { if (q.pointerId === id) move(q); }, up = q => { if (q.pointerId !== id) return; removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); dragOff = null; end(q); };
  addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up); dragOff = () => up({ pointerId: id, type: 'pointercancel' });
}
let dragOff = null;
function selDown(e) {
  const c = cur(); if (!c || e.button) return; e.preventDefault(); e.stopPropagation();
  const { p, a } = c, h = e.target.dataset.h, s = pt(e, p), o = JSON.parse(JSON.stringify(a)), b = box(o), R0 = C.rotM(o.rot || 0, 0, 0), Ri = C.inv(R0);
  drag(e, q => {
    const n = pt(q, p), dx = n[0] - s[0], dy = n[1] - s[1], [lx, ly] = ap(Ri, dx, dy);
    if (!h) { a.x = o.x + dx; a.y = o.y + dy; }
    else if (h === 'r') { a.w = Math.max(a.size, b[2] + lx); }
    else if (a.t === 'text') { const k = Math.max(0.15, (b[2] + lx) / b[2]); a.size = Math.max(3, rnd(o.size * k)); if (o.w) a.w = o.w * k; }
    else if (h === 'p1') { a.x2 = o.x2 + lx; a.y2 = o.y2 + ly; }
    else if (h === 'p0') { a.x = o.x + dx; a.y = o.y + dy; a.x2 = o.x2 - lx; a.y2 = o.y2 - ly; }
    else if (a.t === 'ink') { const k = Math.max(0.05, (b[2] - b[0] + lx) / (b[2] - b[0])); a.strokes = o.strokes.map(t => t.map(v => [b[0] + (v[0] - b[0]) * k, b[1] + (v[1] - b[1]) * k])); }
    else {
      let x0 = 0, y0 = 0, x1 = o.w, y1 = o.h; if (h[1] === 'w') x0 += lx; else x1 += lx; if (h[0] === 'n') y0 += ly; else y1 += ly;
      if (a.t === 'img') { const w = Math.max(8, x1 - x0), hh = w * o.h / o.w; if (h[1] === 'w') x0 = x1 - w; else x1 = x0 + w; if (h[0] === 'n') y0 = y1 - hh; else y1 = y0 + hh; }
      const X = Math.min(x0, x1), Y = Math.min(y0, y1), q0 = ap(R0, X, Y); a.x = o.x + q0[0]; a.y = o.y + q0[1]; a.w = Math.max(2, Math.abs(x1 - x0)); a.h = Math.max(2, Math.abs(y1 - y0));
    }
    redraw(p, a);
  }, () => { paint(p.id); commit(); panel(); });
}

/* ---------- Auf der Seite ---------- */
$('#pages').addEventListener('pointerdown', e => {
  const el = e.target.closest('.pg'); if (!el || e.button || touches > 1) return; const p = pageOf(el.dataset.p), s = pt(e, p), T = D.tool;
  if (T === 'edit') {
    const sx = e.clientX, sy = e.clientY, g = e.target.closest('[data-a]'), run = e.target.closest('[data-r]');
    drag(e, () => {}, q => {
      if (q.type === 'pointercancel' || Math.hypot(q.clientX - sx, q.clientY - sy) > 8) return;
      if (g) select(p, p.anns.find(a => a.id === g.dataset.a)); else if (run) pick(p, R.get(p.id).runs[+run.dataset.r]); else unselect();
    }); return;
  }
  e.preventDefault(); unselect(); let a;
  if (T === 'text') { drag(e, () => {}, q => { if (q.type !== 'pointercancel') newText(p, s); }); return; }
  if (T === 'pen' || (T === 'white' && D.white === 'pinsel')) a = { t: 'ink', x: s[0], y: s[1], strokes: [[[0, 0]]], stroke: T === 'pen' ? D.pen : D.whiteCol, sw: T === 'pen' ? D.psw : D.brush, cover: T === 'white' };
  else if (T === 'white') a = { t: 'rect', cover: true, x: s[0], y: s[1], w: 0, h: 0, fill: D.whiteCol };
  else if (D.shape === 'line' || D.shape === 'arrow') a = { t: 'line', x: s[0], y: s[1], x2: 0, y2: 0, arrow: D.shape === 'arrow', stroke: D.stroke, sw: D.sw };
  else a = { t: D.shape, x: s[0], y: s[1], w: 0, h: 0, stroke: D.stroke, fill: D.fill, sw: D.sw };
  a.id = uid(); a.rot = 0; p.anns.push(a);
  drag(e, q => {
    const n = pt(q, p);
    if (a.t === 'ink') { const l = a.strokes[0], v = [rnd(n[0] - s[0]), rnd(n[1] - s[1])], w = l[l.length - 1]; if (Math.hypot(v[0] - w[0], v[1] - w[1]) * z > 2) l.push(v); }
    else if (a.t === 'line') { a.x2 = n[0] - s[0]; a.y2 = n[1] - s[1]; }
    else { a.x = Math.min(s[0], n[0]); a.y = Math.min(s[1], n[1]); a.w = Math.abs(n[0] - s[0]); a.h = Math.abs(n[1] - s[1]); }
    redraw(p, a);
  }, q => {
    const small = a.t === 'line' ? Math.hypot(a.x2, a.y2) < 4 : a.t !== 'ink' && (a.w < 3 || a.h < 3);
    if (q.type === 'pointercancel' || small) { p.anns.splice(p.anns.indexOf(a), 1); draw(p); if (small && q.type !== 'pointercancel') toast('Mit dem Finger aufziehen, dann entsteht die Fläche.'); return; }
    draw(p); if (a.t !== 'ink') { sel = { p: p.id, a: a.id }; drawSel(); panel(); } commit();
  });
});
function bgAt(p, x, y) { try { const c = R.get(p.id).cv, [w] = size(p), k = c.width / w, d = c.getContext('2d').getImageData(Math.max(0, x * k | 0), Math.max(0, y * k | 0), 1, 1).data; return '#' + [0, 1, 2].map(i => d[i].toString(16).padStart(2, '0')).join(''); } catch (e) { return '#ffffff'; } }
function pick(p, r, all) {
  unselect(); const rs = all || [r], V = viewT(p.view, p.rot), b = ap(V, ...r.o), c = ap(V, r.o[0] + r.u[0], r.o[1] + r.u[1]), rad = Math.atan2(c[1] - b[1], c[0] - b[0]), h = 0.9 * r.size;
  const a = { id: uid(), t: 'text', text: rs.map(q => q.str).join('\n'), x: b[0] + Math.sin(rad) * h, y: b[1] - Math.cos(rad) * h, rot: rnd(rad * 180 / Math.PI), font: r.font, b: r.b, i: r.i, size: rnd(r.size), color: r.col || '#000000', align: 'l', w: null };
  if (rs.length > 1) { const l = rs[rs.length - 1]; a.lh = Math.hypot(l.o[0] - r.o[0], l.o[1] - r.o[1]) / (rs.length - 1) / r.size; }
  const L = layout(a), ratio = rs[0].len / (L.lines[0].w || 1); if (Math.abs(ratio - 1) > 0.01 && ratio > 0.6 && ratio < 1.6) a.hs = +ratio.toFixed(4);
  if (r.cover) a.cov = { x: -1, y: 0, w: Math.max(...rs.map(q => q.len)) + 2, h: L.h, c: bgAt(p, b[0] - 3, b[1] - r.size * 0.3) };
  a.edit = { regions: rs.map(q => ({ o: q.o, u: q.u, len: q.len, size: q.size })) }; a.edit.o = sig(a);
  p.anns.push(a); sel = { p: p.id, a: a.id }; draw(p); drawSel(); panel();
}
function paragraph(p, a) {
  const runs = R.get(p.id).runs, k0 = a.edit.regions[0].o.join(), i0 = runs.findIndex(q => q.o.join() === k0), r = runs[i0]; if (!r) return;
  const near = (u, v) => { const dx = v.o[0] - u.o[0], dy = v.o[1] - u.o[1], al = dx * r.u[0] + dy * r.u[1], dn = r.u[1] * dx - r.u[0] * dy; return Math.abs(v.size - r.size) < 0.3 && v.font === r.font && Math.abs(al) < 2.5 * r.size && dn > 0.8 * r.size && dn < 2 * r.size; };
  const out = [r]; for (;;) { const n = runs.find(q => near(out[out.length - 1], q)); if (!n || out.includes(n)) break; out.push(n); } for (;;) { const n = runs.find(q => near(q, out[0])); if (!n || out.includes(n)) break; out.unshift(n); }
  if (out.length < 2) return toast('Hier gehört keine weitere Zeile dazu.'); pick(p, out[0], out);
}
function newText(p, s) {
  const docF = [...fams.values()].sort((a, b) => b.n - a.n)[0], [w] = size(p), r = (R.get(p.id).runs || [])[0];
  const a = { id: uid(), t: 'text', text: '', x: s[0], y: s[1] - 8, rot: 0, font: D.font || (docF ? 'doc:' + docF.name : 'arimo'), b: false, i: false, size: D.size || (r ? Math.max(8, Math.min(24, Math.round(r.size))) : 12), color: D.tcol, align: 'l', w: null, maxw: Math.max(60, w - s[0] - 14) };
  p.anns.push(a); sel = { p: p.id, a: a.id }; setTool('edit', true); draw(p); drawSel(); panel(); const t = $('#opts textarea'); if (t) t.focus();
}

/* ---------- Zoom ---------- */
let touches = 0, pin = null, zT; const desk = $('#desk');
function setZ(v) { z = Math.max(0.2, Math.min(6, v)); $('#pages').style.setProperty('--z', z); clearTimeout(zT); zT = setTimeout(() => R.forEach(r => r.vis && paint(r.id)), 220); }
function zoomAt(v, cx, cy) { const el = document.elementFromPoint(cx, cy), pg = el && el.closest('.pg') || $('.pg'), a = pg.getBoundingClientRect(), fx = (cx - a.left) / a.width, fy = (cy - a.top) / a.height; setZ(v); const b = pg.getBoundingClientRect(); desk.scrollLeft += b.left + fx * b.width - cx; desk.scrollTop += b.top + fy * b.height - cy; }
desk.addEventListener('touchstart', e => { touches = e.touches.length; if (touches === 2 && S) { if (dragOff) dragOff(); const [a, b] = e.touches; pin = { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), z, x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 }; } }, { passive: true });
desk.addEventListener('touchmove', e => { if (!pin || e.touches.length !== 2) return; if (e.cancelable) e.preventDefault(); const [a, b] = e.touches, x = (a.clientX + b.clientX) / 2, y = (a.clientY + b.clientY) / 2; desk.scrollLeft -= x - pin.x; desk.scrollTop -= y - pin.y; pin.x = x; pin.y = y; zoomAt(pin.z * Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) / pin.d, x, y); }, { passive: false });
['touchend', 'touchcancel'].forEach(t => desk.addEventListener(t, e => { touches = e.touches.length; if (touches < 2) pin = null; }));
desk.addEventListener('wheel', e => { if ((e.ctrlKey || e.metaKey) && S) { e.preventDefault(); zoomAt(z * Math.exp(-e.deltaY / 300), e.clientX, e.clientY); } }, { passive: false });

/* ---------- Werkzeuge und Einstellungen ---------- */
$('#tools').innerHTML = TOOLS.map(t => `<button class="tool" data-t="${t[0]}">${ic(t[0])}${t[1]}</button>`).join('');
$('#tools').onclick = e => { const b = e.target.closest('[data-t]'); if (!b) return; if (b.dataset.t === 'img') { $('#fImg').value = ''; $('#fImg').click(); } else setTool(b.dataset.t); };
function setTool(t, keep) {
  if (!keep) unselect(); D.tool = t; document.body.dataset.tool = t; document.body.classList.toggle('draw', t !== 'edit');
  document.querySelectorAll('.tool').forEach(b => b.setAttribute('aria-pressed', b.dataset.t === t)); S && S.pages.forEach(draw); if (!keep) panel();
}
const sw = (key, val, none) => (none ? `<button class="chip" data-c="${key}" data-v="" aria-pressed="${!val}">Ohne</button>` : '') + COL.map(c => `<button class="sw" style="--c:${c}" data-c="${key}" data-v="${c}" aria-pressed="${val === c}" aria-label="Farbe ${c}"></button>`).join('') + `<label class="sw any" aria-label="Eigene Farbe"><input type="color" data-ci="${key}" value="${val || '#000000'}"></label>`;
const chips = (key, val, list) => list.map(([v, l]) => `<button class="chip" data-c="${key}" data-v="${v}" aria-pressed="${String(val) === v}">${l}</button>`).join('');
const stepper = (key, v) => `<span class="step"><button data-st="${key}" data-d="-1" aria-label="kleiner">−</button><input inputmode="decimal" data-n="${key}" value="${v}" aria-label="Größe"><button data-st="${key}" data-d="1" aria-label="größer">+</button></span>`;
const TAIL = `<button class="chip" data-do="dup">${ic('copy')}Kopie</button><button class="chip del" data-do="del">${ic('del')}Löschen</button>`;
function panel() {
  const o = $('#opts'), c = cur(), T = D.tool; let h = '';
  if (c) {
    const a = c.a;
    if (a.t === 'text') {
      const m = missing(a);
      h = `<textarea class="tx" rows="${Math.min(4, a.text.split('\n').length)}" placeholder="Text eingeben" aria-label="Text">${esc(a.text)}</textarea><div class="row"><button class="chip fnt" data-do="font">${esc(fontName(a.font))}</button>${stepper('size', a.size)}<button class="chip" data-do="b" aria-pressed="${!!a.b}"><b>F</b></button><button class="chip" data-do="i" aria-pressed="${!!a.i}"><i>K</i></button>${a.edit && a.edit.regions.length === 1 ? '<button class="chip" data-do="para">Ganzer Absatz</button>' : ''}${TAIL}</div><div class="row">${sw('color', a.color)}${chips('align', a.align, [['l', 'Links'], ['c', 'Mitte'], ['r', 'Rechts']])}</div><p class="hint" id="miss">${missTxt(m)}</p>`;
    } else if (a.cover) h = `<div class="row">${sw('fill', a.fill)}${TAIL}</div>`;
    else if (a.t === 'img') h = `<div class="row">${TAIL}</div>`;
    else h = `<div class="row"><span class="hint">Linie</span>${sw('stroke', a.stroke)}${stepper('sw', a.sw)}</div>${a.t === 'rect' || a.t === 'ell' ? `<div class="row"><span class="hint">Füllung</span>${sw('fill', a.fill, true)}</div>` : ''}<div class="row">${TAIL}</div>`;
  } else if (T === 'white') h = `<div class="row">${chips('white', D.white, [['feld', 'Feld aufziehen'], ['pinsel', 'Pinsel']])}${D.white === 'pinsel' ? stepper('brush', D.brush) : ''}</div><div class="row">${sw('whiteCol', D.whiteCol)}</div>`;
  else if (T === 'shape') h = `<div class="row">${chips('shape', D.shape, [['rect', 'Rechteck'], ['ell', 'Kreis'], ['line', 'Linie'], ['arrow', 'Pfeil']])}</div><div class="row"><span class="hint">Linie</span>${sw('stroke', D.stroke)}${stepper('sw', D.sw)}</div>`;
  else if (T === 'pen') h = `<div class="row">${sw('pen', D.pen)}${stepper('psw', D.psw)}</div>`;
  else if (T === 'text') h = '<p class="hint">Tippe auf die Stelle, an der der Text stehen soll.</p>';
  else { const v = [...R.values()].filter(r => r.vis && r.runs); h = `<p class="hint">${v.length && v.every(r => !r.runs.length) ? 'Hier ist kein änderbarer Text, wohl ein Scan. Mit „Weiß“ abdecken und mit „Text neu“ darüberschreiben.' : 'Text antippen, dann ändern oder verschieben.'}</p>`; }
  o.innerHTML = h; o.hidden = false; const t = o.querySelector('textarea');
  if (t) { t.oninput = () => { const c = cur(); if (!c) return; c.a.text = t.value; redraw(c.p, c.a); $('#miss').textContent = missTxt(missing(c.a)); clearTimeout(typeT); typeT = setTimeout(() => { paint(c.p.id); commit(); }, 350); }; }
  document.documentElement.style.setProperty('--dockh', $('#dock').offsetHeight + 'px');
}
let typeT; const missTxt = m => m.length ? `Fehlt in der Dokument-Schrift: ${m.join(' ')} (dafür nehme ich eine ähnliche)` : '';
function apply(k, v) {
  const c = cur(); if (typeof v === 'number' && !(v > 0)) return;
  if (c) { c.a[k] = v; if (c.a.cover && c.a.t === 'rect') D.whiteCol = c.a.fill; else if (k === 'color') D.tcol = v; else if (k === 'size') D.size = v; else if (k in D) D[k] = v; redraw(c.p, c.a); paint(c.p.id); commit(); } else D[k] = v;
  panel();
}
$('#opts').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const c = cur();
  if (b.dataset.c) return apply(b.dataset.c, b.dataset.v || null);
  if (b.dataset.st) { const k = b.dataset.st, v = c ? c.a[k] : D[k]; return apply(k, rnd(Math.max(0.5, v + +b.dataset.d * (v < 3 && k !== 'size' ? 0.5 : 1)))); }
  const d = b.dataset.do; if (!d || !c) return; const { p, a } = c;
  if (d === 'b' || d === 'i') { a[d] = !a[d]; if (a.edit) a.hs = 1; apply(d, a[d]); }
  else if (d === 'del') { if (a.edit) { a.text = ''; sel = null; } else { sel = null; p.anns.splice(p.anns.indexOf(a), 1); } draw(p); drawSel(); paint(p.id); commit(); panel(); }
  else if (d === 'dup') { const n = JSON.parse(JSON.stringify(a)); n.id = uid(); n.x += 14; n.y += 14; delete n.edit; delete n.cov; p.anns.push(n); draw(p); select(p, n); commit(); }
  else if (d === 'para') paragraph(p, a);
  else if (d === 'font') fontList(a);
});
$('#opts').addEventListener('change', e => { const n = e.target.dataset; if (n.n) apply(n.n, parseFloat(e.target.value.replace(',', '.'))); if (n.ci) apply(n.ci, e.target.value); });
async function fontList(a) {
  if (pjs) { busy('Schriften werden gelesen'); for (let i = 0; i < Math.min(30, pjs.numPages); i++) await analyse(i); busy(); }
  const ids = [...fams.values()].sort((x, y) => y.n - x.n).map(f => 'doc:' + f.name); Object.keys(FACES).forEach(f => faceObj(f, false, false)); await Promise.all([...faces.values()].map(f => f.ready));
  const row = id => { const v = id.startsWith('doc:') ? fams.get(id.slice(4)).vars : null, s = { t: 'text', text: fontName(id), font: id, size: 20, color: 'currentColor', b: v ? !v.some(q => !q.bold) : false, i: v ? !v.some(q => !q.ital) : false }, L = layout(s); return `<button class="li" data-f="${esc(id)}" aria-pressed="${a.font === id}"><svg class="fs" viewBox="0 0 ${L.w + 2} 26" aria-label="${esc(fontName(id))}">${inner(s)}</svg><small>${id.startsWith('doc:') ? '' : (FACES[id].match(/\((.*)\)/) || [, ''])[1]}</small></button>`; };
  const d = dialog('Schrift', (ids.length ? `<h3>Aus diesem Dokument</h3><div>${ids.map(row).join('')}</div>` : '') + `<h3>Weitere Schriften</h3><div>${Object.keys(FACES).map(row).join('')}</div>`);
  d.querySelectorAll('[data-f]').forEach(b => b.onclick = () => {
    const id = b.dataset.f; d.close(); a.hs = 1; D.font = id;
    if (id.startsWith('doc:')) { const v = fams.get(id.slice(4)).vars; if (!v.some(q => q.bold === !!a.b && q.ital === !!a.i)) { a.b = v[0].bold; a.i = v[0].ital; } }
    apply('font', id);
  });
}

/* ---------- Bild ---------- */
$('#fImg').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  try {
    const bm = await createImageBitmap(f), k = Math.min(1, 2200 / Math.max(bm.width, bm.height)), c = document.createElement('canvas'); c.width = bm.width * k; c.height = bm.height * k; c.getContext('2d').drawImage(bm, 0, 0, c.width, c.height);
    const mime = /png|webp|gif|svg/.test(f.type) ? 'image/png' : 'image/jpeg', bytes = await blobBytes(c, mime), id = uid(); assets.set(id, { bytes, mime, url: URL.createObjectURL(new Blob([bytes], { type: mime })) });
    const m = desk.getBoundingClientRect(), mid = m.top + m.height / 2, p = S.pages.reduce((b, q) => { const r = R.get(q.id).el.getBoundingClientRect(), d = r.top <= mid && r.bottom >= mid ? 0 : Math.min(Math.abs(r.top - mid), Math.abs(r.bottom - mid)); return !b || d < b.d ? { d, q } : b; }, null).q;
    const [w, h] = size(p), s = Math.min(w * 0.5 / c.width, h * 0.5 / c.height), a = { id: uid(), t: 'img', asset: id, w: c.width * s, h: c.height * s, rot: 0 }, top = (mid - R.get(p.id).el.getBoundingClientRect().top) / z;
    a.x = (w - a.w) / 2; a.y = Math.max(0, Math.min(h - a.h, top - a.h / 2)); p.anns.push(a); setTool('edit'); draw(p); select(p, a); commit();
  } catch (err) { console.warn(err); toast('Dieses Bild lässt sich nicht laden. JPG oder PNG geht immer.'); }
};

/* ---------- Seiten ---------- */
function rotate(p) { const [, h] = size(p); p.anns.forEach(a => { const { x, y } = a; a.x = h - y; a.y = x; a.rot = ((a.rot || 0) + 90) % 360; }); p.rot = (p.rot + 90) % 360; }
let pSel = null;
$('#bPages').onclick = () => { unselect(); pSel = S.pages[0].id; pagesDlg(); };
async function pagesDlg() {
  const d = dialog('Seiten', `<div id="thumbs">${S.pages.map((p, i) => { const [w, h] = size(p); return `<button class="th" data-p="${p.id}" aria-pressed="${p.id === pSel}"><div style="aspect-ratio:${w}/${h}"><canvas></canvas><svg viewBox="0 0 ${w} ${h}">${p.anns.map(node).join('')}</svg></div>${i + 1}</button>`; }).join('')}</div><div class="acts"><div class="row"><button class="chip" data-k="up">Nach vorn</button><button class="chip" data-k="dn">Nach hinten</button><button class="chip" data-k="rot">Drehen</button><button class="chip" data-k="new">Leere Seite</button><button class="chip del" data-k="del">Löschen</button></div></div>`);
  d.querySelectorAll('.th').forEach(b => b.onclick = () => { pSel = b.dataset.p; d.querySelectorAll('.th').forEach(x => x.setAttribute('aria-pressed', x === b)); });
  d.querySelectorAll('[data-k]').forEach(b => b.onclick = () => {
    const P = S.pages, i = P.findIndex(p => p.id === pSel), k = b.dataset.k; if (i < 0) return;
    if (k === 'up' && i) P.splice(i - 1, 0, P.splice(i, 1)[0]); else if (k === 'dn') P.splice(i + 1, 0, P.splice(i, 1)[0]); else if (k === 'rot') rotate(P[i]);
    else if (k === 'new') { const [w, h] = size(P[i]), n = { id: uid(), src: null, idx: 0, view: [0, 0, w, h], rot: 0, anns: [] }; P.splice(i + 1, 0, n); pSel = n.id; }
    else if (k === 'del') { if (P.length < 2) return toast('Die letzte Seite muss bleiben.'); P.splice(i, 1); pSel = P[Math.min(i, P.length - 1)].id; }
    commit(); build(); pagesDlg();
  });
  for (const b of d.querySelectorAll('.th')) {
    const p = pageOf(b.dataset.p); if (!p || !p.src || !b.isConnected) continue;
    const pg = await pjs.getPage(p.idx + 1), v = pg.getViewport({ scale: 200 / size(p)[0], rotation: p.rot }), c = b.querySelector('canvas'); c.width = v.width; c.height = v.height; await pg.render({ canvasContext: c.getContext('2d'), viewport: v }).promise.catch(() => {});
  }
}

/* ---------- Speichern ---------- */
$('#bSave').onclick = async () => {
  unselect(); busy('PDF wird erstellt');
  try {
    await Promise.all([...faces.values()].map(f => f.ready));
    const { bytes, info } = await C.exportPdf(S, { layout, fontkit, face: async f => { const q = faces.get(f.key); await q.ready; return q.bytes; }, docFont: f => ({ src: 's', ref: f.ref, nbytes: f.nbytes }), asset: id => assets.get(id) });
    busy(); const mk = () => { const n = ($('#sName').value.trim() || 'Dokument').replace(/[\\/:*?"<>|]/g, '-'); return new File([bytes], n + '.pdf', { type: 'application/pdf' }); };
    const d = dialog('PDF speichern', `<label class="f">Dateiname<input type="text" id="sName" value="${esc(S.name + ' bearbeitet')}"></label><button class="pri big" id="sDl">Herunterladen</button><button class="sec big" id="sSh">Teilen</button>${info.uncovered ? '<p class="hint">Auf einer Seite ließ sich der alte Text nur überdecken, nicht entfernen.</p>' : ''}`);
    $('#sDl').onclick = () => { const f = mk(), u = URL.createObjectURL(f), a = document.createElement('a'); a.href = u; a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 6e4); dirty = false; d.close(); toast('PDF heruntergeladen'); };
    const t = mk(); if (!(navigator.canShare && navigator.canShare({ files: [t] }))) $('#sSh').hidden = true;
    $('#sSh').onclick = () => navigator.share({ files: [mk()] }).then(() => { dirty = false; d.close(); }).catch(() => {});
  } catch (e) { console.error(e); busy(); toast('Speichern hat nicht geklappt: ' + e.message); }
};

/* ---------- Start ---------- */
$('#bClose').innerHTML = ic('close'); $('#bUndo').innerHTML = ic('undo'); $('#bRedo').innerHTML = ic('redo'); $('#bPages').innerHTML = ic('pages');
$('#bUndo').onclick = () => { unselect(); step(-1); }; $('#bRedo').onclick = () => { unselect(); step(1); };
const choose = () => { if (dirty && !confirm('Änderungen sind noch nicht gespeichert. Trotzdem eine andere Datei öffnen?')) return; $('#fPdf').value = ''; $('#fPdf').click(); };
$('#hOpen').onclick = $('#bClose').onclick = choose; $('#hBlank').onclick = blank;
const take = async f => { if (f) open(new Uint8Array(await f.arrayBuffer()), f.name); };
$('#fPdf').onchange = e => take(e.target.files[0]);
addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('drop'); }); addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('drop'); });
addEventListener('drop', e => { e.preventDefault(); document.body.classList.remove('drop'); take(e.dataTransfer.files[0]); });
addEventListener('beforeunload', e => { if (dirty) e.preventDefault(); });
addEventListener('keydown', e => {
  if (!S || /INPUT|TEXTAREA/.test(e.target.tagName) || $('#dlg').open) return; const c = cur();
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); unselect(); step(e.shiftKey ? 1 : -1); }
  else if (c && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); $('[data-do=del]').click(); } else if (e.key === 'Escape') unselect();
  else if (c && e.key.startsWith('Arrow')) { e.preventDefault(); const k = e.shiftKey ? 10 : 1; c.a.x += e.key === 'ArrowLeft' ? -k : e.key === 'ArrowRight' ? k : 0; c.a.y += e.key === 'ArrowUp' ? -k : e.key === 'ArrowDown' ? k : 0; redraw(c.p, c.a); paint(c.p.id); commit(); }
});
faceObj('arimo', false, false);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
