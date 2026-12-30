/* PDF-Editor – Kern: Seiteninhalt lesen, Text wirklich aus dem PDF entfernen, neue Inhalte schreiben.
   Läuft komplett im Browser, nichts wird hochgeladen. Braucht PDFLib (pdf-lib). */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(require('pdf-lib'));
  else root.PDFCore = make(root.PDFLib);
})(typeof self !== 'undefined' ? self : this, function (L) {
  'use strict';
  const { PDFName, PDFDict, PDFArray, PDFNumber, PDFRef, PDFRawStream, PDFStream, PDFHexString, PDFString, PDFBool } = L;
  const N = s => PDFName.of(s);
  const num = v => { const s = (Math.round(v * 1e4) / 1e4).toString(); return s.includes('e') ? '0' : s; };

  /* ---------- Matrizen [a b c d e f] ---------- */
  const mul = (m, n) => [ // erst m, dann n
    m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3],
    m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3],
    m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5]];
  const ap = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const inv = m => {
    const d = m[0] * m[3] - m[1] * m[2] || 1e-9;
    return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d,
      (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d];
  };
  const rotM = (deg, x, y) => { const r = deg * Math.PI / 180, c = Math.cos(r), s = Math.sin(r); return [c, s, -s, c, x, y]; };

  /* PDF-Koordinaten -> Anzeige (Ursprung oben links, y nach unten), wie pdf.js bei Maßstab 1 */
  function viewT(v, rot) {
    switch (((rot % 360) + 360) % 360) {
      case 90: return [0, 1, 1, 0, -v[1], -v[0]];
      case 180: return [-1, 0, 0, 1, v[2], -v[1]];
      case 270: return [0, -1, -1, 0, v[3], v[2]];
      default: return [1, 0, 0, -1, -v[0], v[3]];
    }
  }

  /* ---------- Zerlegen des Seiteninhalts ---------- */
  const WS = new Uint8Array(256), DL = new Uint8Array(256);
  [0, 9, 10, 12, 13, 32].forEach(c => WS[c] = 1);
  [...'()<>[]{}/%'].forEach(c => DL[c.charCodeAt(0)] = 1);
  const HEX = c => c >= 48 && c <= 57 ? c - 48 : c >= 65 && c <= 70 ? c - 55 : c >= 97 && c <= 102 ? c - 87 : -1;

  function parse(b, onOp) {
    let p = 0; const n = b.length;
    let args = [], start = -1;
    const skip = () => {
      for (;;) {
        while (p < n && WS[b[p]]) p++;
        if (b[p] === 37) { while (p < n && b[p] !== 10 && b[p] !== 13) p++; } else return;
      }
    };
    const str = () => {
      const o = []; let d = 1; p++;
      while (p < n) {
        let c = b[p++];
        if (c === 92) {
          c = b[p++];
          if (c === 110) o.push(10); else if (c === 114) o.push(13); else if (c === 116) o.push(9);
          else if (c === 98) o.push(8); else if (c === 102) o.push(12);
          else if (c === 13) { if (b[p] === 10) p++; } else if (c === 10) { /* Zeile geht weiter */ }
          else if (c >= 48 && c <= 55) {
            let v = c - 48;
            for (let i = 0; i < 2 && b[p] >= 48 && b[p] <= 55; i++) v = v * 8 + b[p++] - 48;
            o.push(v & 255);
          } else o.push(c);
        } else if (c === 40) { d++; o.push(c); } else if (c === 41) { if (!--d) break; o.push(c); } else o.push(c);
      }
      return { s: Uint8Array.from(o) };
    };
    const hex = () => {
      const o = []; let h = -1; p++;
      while (p < n && b[p] !== 62) { const v = HEX(b[p++]); if (v < 0) continue; if (h < 0) h = v; else { o.push(h * 16 + v); h = -1; } }
      if (h >= 0) o.push(h * 16);
      p++; return { s: Uint8Array.from(o) };
    };
    const word = () => { const s = p; while (p < n && !WS[b[p]] && !DL[b[p]]) p++; let r = ''; for (let i = s; i < p; i++) r += String.fromCharCode(b[i]); return r; };
    const END = {};
    const value = () => { // liefert Wert, {op} oder END
      skip(); if (p >= n) return END;
      const c = b[p];
      if (c === 40) return str();
      if (c === 60) {
        if (b[p + 1] !== 60) return hex();
        p += 2; const d = {}; let key = null;
        for (;;) {
          skip(); if (p >= n) break;
          if (b[p] === 62) { p += 2; break; }
          const v = value(); if (v === END) break;
          if (key === null) key = v && v.n || '?'; else { d[key] = v; key = null; }
        }
        return { d };
      }
      if (c === 91) { p++; const a = []; for (;;) { skip(); if (p >= n) break; if (b[p] === 93) { p++; break; } const v = value(); if (v === END) break; a.push(v); } return a; }
      if (c === 47) { p++; return { n: word() }; }
      if (DL[c]) { p++; return { op: '' }; }
      const w = word(), f = w.charCodeAt(0);
      if ((f >= 48 && f <= 57) || f === 45 || f === 43 || f === 46) { const v = parseFloat(w.replace(/^([+-])[+-]+/, '$1')); return isNaN(v) ? 0 : v; }
      return { op: w };
    };
    for (;;) {
      skip(); if (p >= n) break;
      const s = p, v = value();
      if (v === END) break;
      if (start < 0) start = s;
      if (v && v.op !== undefined) {
        if (v.op === 'true' || v.op === 'false' || v.op === 'null') { args.push(v.op === 'true'); continue; }
        if (v.op === 'BI') { // Bild direkt im Inhalt: bis EI überspringen
          for (;;) { skip(); if (p >= n) break; const k = value(); if (k === END || (k && k.op === 'ID')) break; }
          p++;
          while (p < n) {
            if (b[p] === 69 && b[p + 1] === 73 && WS[b[p - 1]] && (p + 2 >= n || WS[b[p + 2]])) {
              let ok = true;
              for (let i = p + 2; i < Math.min(n, p + 12); i++) if (b[i] > 126 || (b[i] < 32 && !WS[b[i]])) { ok = false; break; }
              if (ok) { p += 2; break; }
            }
            p++;
          }
        }
        onOp(v.op, args, start, p); args = []; start = -1;
      } else args.push(v);
    }
  }

  /* ---------- Schriften im PDF ---------- */
  const lk = (d, k) => { try { return d && d.lookup ? d.lookup(N(k)) : undefined; } catch (e) { return undefined; } };
  const nv = o => o instanceof PDFNumber ? o.asNumber() : undefined;
  const nm = o => o instanceof PDFName ? o.decodeText() : undefined;

  function fontInfo(dict, stdWidth) {
    const sub = nm(lk(dict, 'Subtype')), base = nm(lk(dict, 'BaseFont')) || '';
    const f = { base, composite: sub === 'Type0', nbytes: 1, fm: 0.001, unsup: false, width: () => 500 };
    if (f.composite) {
      const enc = nm(lk(dict, 'Encoding'));
      f.nbytes = 2; f.unsup = enc !== 'Identity-H';
      const df = lk(dict, 'DescendantFonts'), d = df instanceof PDFArray ? df.lookup(0) : null;
      const dw = nv(lk(d, 'DW')); const W = new Map(), w = lk(d, 'W');
      if (w instanceof PDFArray) for (let i = 0; i < w.size();) {
        const c = nv(w.lookup(i)), x = w.lookup(i + 1);
        if (x instanceof PDFArray) { for (let k = 0; k < x.size(); k++) W.set(c + k, nv(x.lookup(k)) || 0); i += 2; }
        else { const e = nv(x), v = nv(w.lookup(i + 2)) || 0; for (let k = c; k <= e && k - c < 70000; k++) W.set(k, v); i += 3; }
      }
      f.width = c => W.has(c) ? W.get(c) : dw === undefined ? 1000 : dw;
    } else {
      const w = lk(dict, 'Widths'), fc = nv(lk(dict, 'FirstChar')) || 0;
      const mw = nv(lk(lk(dict, 'FontDescriptor'), 'MissingWidth')) || 0;
      if (sub === 'Type3') { const m = lk(dict, 'FontMatrix'); f.type3 = true; if (m instanceof PDFArray) f.fm = nv(m.lookup(0)) || 0.001; }
      if (w instanceof PDFArray) { const a = []; for (let i = 0; i < w.size(); i++) a.push(nv(w.lookup(i)) || 0); f.width = c => a[c - fc] === undefined ? mw : a[c - fc]; }
      else if (stdWidth) f.width = c => stdWidth(base, c);
    }
    return f;
  }

  /* Breiten der 14 Standardschriften, falls das PDF keine nennt */
  let stdCache = {};
  async function loadStd() {
    if (stdCache.ok) return;
    const d = await L.PDFDocument.create(), F = L.StandardFonts;
    for (const k of Object.keys(F)) if (!/Symbol|Zapf/.test(k)) stdCache[F[k]] = await d.embedFont(F[k]);
    stdCache.ok = true;
  }
  const W1252 = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ';
  function stdWidth(base, c) {
    const b = /bold/i.test(base), i = /ital|obli/i.test(base);
    const fam = /cour/i.test(base) ? ['Courier', 'Courier-Bold', 'Courier-Oblique', 'Courier-BoldOblique']
      : /times/i.test(base) ? ['Times-Roman', 'Times-Bold', 'Times-Italic', 'Times-BoldItalic']
        : ['Helvetica', 'Helvetica-Bold', 'Helvetica-Oblique', 'Helvetica-BoldOblique'];
    const f = stdCache[fam[(b ? 1 : 0) + (i ? 2 : 0)]];
    const ch = c >= 128 && c < 160 ? W1252[c - 128] : String.fromCharCode(c);
    try { return f.widthOfTextAtSize(ch, 1000); } catch (e) { return 500; }
  }

  /* ---------- Farben ---------- */
  const h2 = v => Math.max(0, Math.min(255, Math.round(v * 255))).toString(16).padStart(2, '0');
  const rgb = (r, g, b) => '#' + h2(r) + h2(g) + h2(b);
  const cmyk = (c, m, y, k) => rgb((1 - c) * (1 - k), (1 - m) * (1 - k), (1 - y) * (1 - k));

  /* ---------- Seiteninhalt durchgehen ----------
     hit(g) wird für jedes Zeichen gefragt; true = Zeichen aus dem Inhalt entfernen. */
  function walk(ctx, bytes, res, ctm, inherit, hit, env, depth) {
    const pieces = []; let last = 0, changed = false, newRes = null, removed = 0;
    let q = 0, minQ = 0;
    const fonts = lk(res, 'Font'), xobj = lk(res, 'XObject'), cspace = lk(res, 'ColorSpace');
    let gs = Object.assign({ ctm, f: null, fr: null, fs: 0, tc: 0, tw: 0, tz: 1, tl: 0, ts: 0, tr: 0, col: '#000000', cs: 1 }, inherit || {});
    gs.ctm = ctm;
    const st = [], mc = [];
    let tm = [1, 0, 0, 1, 0, 0], tlm = tm;
    const cut = (s, e, txt) => { pieces.push(bytes.subarray(last, s)); pieces.push(txt); last = e; changed = true; return pieces.length - 1; };
    const nl = (x, y) => { tlm = mul([1, 0, 0, 1, x, y], tlm); tm = tlm; };

    function show(arr, s, e, pre) {
      const f = gs.f; if (!f || !gs.fs) return;
      const out = []; let run = [], any = false, adj = 0;
      const flush = () => { if (run.length) { out.push('<' + run.map(x => x.toString(16).padStart(2, '0')).join('') + '>'); run = []; } };
      const flushAdj = () => { if (adj) { out.push(num(adj)); adj = 0; } };
      for (const it of arr) {
        if (typeof it === 'number') { tm = mul([1, 0, 0, 1, -it / 1000 * gs.fs * gs.tz, 0], tm); flush(); adj += it; continue; }
        if (!it || !it.s) continue;
        const b = it.s, k = f.nbytes;
        for (let i = 0; i + k <= b.length; i += k) {
          const code = k === 2 ? b[i] * 256 + b[i + 1] : b[i];
          const w0 = f.width(code) * f.fm;
          const sp = gs.tc + (k === 1 && code === 32 ? gs.tw : 0);
          const adv = (w0 * gs.fs + sp) * gs.tz;
          const m = mul([1, 0, 0, 1, 0, gs.ts], mul(tm, gs.ctm));
          const o = ap(m, 0, 0), mid = ap(m, w0 * gs.fs * gs.tz / 2, 0), up = ap(m, w0 * gs.fs * gs.tz / 2, gs.fs * 0.3);
          const kill = hit({ o, mid, up, code, ref: gs.fr, info: f, col: gs.col, tr: gs.tr, unsup: f.unsup });
          tm = mul([1, 0, 0, 1, adv, 0], tm);
          if (kill && !f.unsup) { any = true; removed++; flush(); adj -= (w0 * gs.fs + sp) / gs.fs * 1000; }
          else { flushAdj(); for (let j = 0; j < k; j++) run.push(b[i + j]); }
        }
      }
      flush(); flushAdj();
      if (any) { cut(s, e, '\n' + (pre || '') + '[' + out.join(' ') + '] TJ\n'); mc.forEach(x => x.hit = true); }
    }

    parse(bytes, (op, a, s, e) => {
      switch (op) {
        case 'q': st.push(Object.assign({}, gs)); q++; break;
        case 'Q': if (st.length) gs = st.pop(); q--; if (q < minQ) minQ = q; break;
        case 'cm': if (a.length >= 6) gs.ctm = mul(a.slice(-6), gs.ctm); break;
        case 'BT': tm = tlm = [1, 0, 0, 1, 0, 0]; break;
        case 'Tc': gs.tc = +a[0] || 0; break;
        case 'Tw': gs.tw = +a[0] || 0; break;
        case 'Tz': gs.tz = (+a[0] || 100) / 100; break;
        case 'TL': gs.tl = +a[0] || 0; break;
        case 'Ts': gs.ts = +a[0] || 0; break;
        case 'Tr': gs.tr = +a[0] || 0; break;
        case 'Tf': {
          const name = a[0] && a[0].n; gs.fs = +a[1] || 0; gs.f = null; gs.fr = null;
          if (fonts && name) {
            const r = fonts.get(N(name)), d = fonts.lookup(N(name));
            if (d instanceof PDFDict) { gs.f = env.fonts.get(d); if (!gs.f) env.fonts.set(d, gs.f = fontInfo(d, stdWidth)); gs.fr = r instanceof PDFRef ? r : null; }
          }
          break;
        }
        case 'Td': nl(+a[0] || 0, +a[1] || 0); break;
        case 'TD': gs.tl = -(+a[1] || 0); nl(+a[0] || 0, +a[1] || 0); break;
        case 'Tm': if (a.length >= 6) tm = tlm = a.slice(-6); break;
        case 'T*': nl(0, -gs.tl); break;
        case 'Tj': show([a[0]], s, e); break;
        case 'TJ': show(Array.isArray(a[0]) ? a[0] : [], s, e); break;
        case "'": nl(0, -gs.tl); show([a[0]], s, e, 'T* '); break;
        case '"': gs.tw = +a[0] || 0; gs.tc = +a[1] || 0; nl(0, -gs.tl); show([a[2]], s, e, num(gs.tw) + ' Tw ' + num(gs.tc) + ' Tc T* '); break;
        case 'g': gs.col = rgb(a[0], a[0], a[0]); gs.cs = 1; break;
        case 'rg': gs.col = rgb(a[0], a[1], a[2]); gs.cs = 1; break;
        case 'k': gs.col = cmyk(a[0], a[1], a[2], a[3]); gs.cs = 1; break;
        case 'cs': {
          const n = a[0] && a[0].n; gs.cs = 1; gs.col = '#000000';
          if (!/^(Device(Gray|RGB|CMYK)|G|RGB|CMYK)$/.test(n)) {
            const c = lk(cspace, n), t = c instanceof PDFArray ? nm(c.lookup(0)) : nm(c);
            if (!/^(ICCBased|CalRGB|CalGray|Device)/.test(t || '')) gs.cs = 0;
          }
          break;
        }
        case 'sc': case 'scn': {
          const v = a.filter(x => typeof x === 'number');
          gs.col = !gs.cs ? null : v.length === 1 ? rgb(v[0], v[0], v[0]) : v.length === 3 ? rgb(...v) : v.length === 4 ? cmyk(...v) : null;
          break;
        }
        case 'BMC': mc.push({}); break;
        case 'BDC': {
          const x = { }; mc.push(x);
          if (a[1] && a[1].d && a[1].d.ActualText) { x.s = s; x.e = e; x.i = pieces.length; x.last = last; x.tag = a[0] && a[0].n || 'Span'; }
          break;
        }
        case 'EMC': { const x = mc.pop(); if (x && x.hit && x.tag) env.blank.push([bytes, x.s, x.e, x.tag]); break; }
        case 'Do': {
          const name = a[0] && a[0].n, r = xobj && name ? xobj.lookup(N(name)) : null;
          if (!(r instanceof PDFStream) || nm(lk(r.dict, 'Subtype')) !== 'Form' || depth > 6) break;
          const m = lk(r.dict, 'Matrix'); let fm = [1, 0, 0, 1, 0, 0];
          if (m instanceof PDFArray && m.size() === 6) fm = [0, 1, 2, 3, 4, 5].map(i => nv(m.lookup(i)) || 0);
          const fres = lk(r.dict, 'Resources') || res;
          const sub = walk(ctx, streamBytes(r), fres, mul(fm, gs.ctm), gs, hit, env, depth + 1);
          removed += sub.removed;
          if (sub.changed) {
            const d = r.dict.clone(ctx); d.delete(N('Filter')); d.delete(N('DecodeParms')); d.delete(N('Length'));
            d.set(N('Resources'), sub.res || fres);
            const ref = ctx.register(mkStream(ctx, sub.bytes, d));
            if (!newRes) { newRes = res.clone(ctx); newRes.set(N('XObject'), xobj.clone(ctx)); }
            const nn = 'Ed' + (++env.id); lk(newRes, 'XObject').set(N(nn), ref);
            cut(s, e, '\n/' + nn + ' Do\n');
          }
          break;
        }
      }
    });
    pieces.push(bytes.subarray(last));
    return { bytes: changed ? join(pieces) : bytes, changed, res: newRes, removed, open: Math.max(0, q - minQ), deficit: -minQ };
  }

  const enc = s => { const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i) & 255; return u; };
  function join(ps) {
    const a = ps.map(p => typeof p === 'string' ? enc(p) : p); let n = 0; a.forEach(x => n += x.length);
    const o = new Uint8Array(n); n = 0; a.forEach(x => { o.set(x, n); n += x.length; }); return o;
  }
  function streamBytes(s) {
    if (s instanceof PDFRawStream) return L.decodePDFRawStream(s).decode();
    return s.getUnencodedContents ? s.getUnencodedContents() : s.getContents();
  }
  function mkStream(ctx, bytes, dict) {
    const s = ctx.flateStream(bytes);
    if (dict) for (const [k, v] of dict.entries()) if (!['/Length', '/Filter', '/DecodeParms'].includes(k.toString())) s.dict.set(k, v);
    return s;
  }
  function pageBytes(ctx, leaf) {
    const c = leaf.lookup(N('Contents')); const out = [];
    if (c instanceof PDFArray) { for (let i = 0; i < c.size(); i++) { const s = c.lookup(i); if (s instanceof PDFStream) out.push(streamBytes(s), '\n'); } }
    else if (c instanceof PDFStream) out.push(streamBytes(c));
    return join(out);
  }
  const inh = (leaf, k) => { let d = leaf, i = 0; while (d && i++ < 40) { const v = d.lookup(N(k)); if (v) return v; d = d.lookup(N('Parent')); } };
  const newEnv = () => ({ fonts: new Map(), id: Date.now() % 1e6, blank: [] });

  /* Alle Zeichen einer Seite mit Lage, Schrift und Farbe */
  async function scan(doc, leaf) {
    await loadStd();
    const gl = [];
    walk(doc.context, pageBytes(doc.context, leaf), inh(leaf, 'Resources') || doc.context.obj({}), [1, 0, 0, 1, 0, 0], null, g => { gl.push(g); return false; }, newEnv(), 0);
    return gl;
  }

  /* Liegt ein Zeichen in einem der Bereiche?
     {o,u,len,size} Textzeile · {q:[[x,y]×4]} Feld · {pts,r} Pinselspur (alles PDF-Koordinaten) */
  function inRegion(g, r) {
    if (r.len !== undefined) {
      const dx = g.mid[0] - r.o[0], dy = g.mid[1] - r.o[1];
      const t = dx * r.u[0] + dy * r.u[1], s = r.u[0] * dy - r.u[1] * dx;
      return t > -0.02 * r.size && t < r.len + 0.02 * r.size && Math.abs(s) < 0.28 * r.size;
    }
    const [x, y] = g.up;
    if (r.q) {
      let sg = 0;
      for (let i = 0; i < 4; i++) {
        const a = r.q[i], b = r.q[(i + 1) % 4], c = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
        if (Math.abs(c) < 1e-9) continue; if (sg && Math.sign(c) !== sg) return false; sg = Math.sign(c);
      }
      return true;
    }
    if (r.pts) {
      for (let i = 0; i < r.pts.length; i++) {
        const a = r.pts[Math.max(0, i - 1)], b = r.pts[i], vx = b[0] - a[0], vy = b[1] - a[1], l = vx * vx + vy * vy;
        const t = l ? Math.max(0, Math.min(1, ((x - a[0]) * vx + (y - a[1]) * vy) / l)) : 0;
        if (Math.hypot(a[0] + t * vx - x, a[1] + t * vy - y) <= r.r) return true;
      }
    }
    return false;
  }

  /* Seite in doc umschreiben: Zeichen in regions entfernen, Inhalt sauber einklammern, extra (eigener Inhalt) anhängen */
  async function rewrite(doc, leaf, regions, extra) {
    await loadStd();
    const ctx = doc.context; let removed = 0;
    let bytes = pageBytes(ctx, leaf), res = inh(leaf, 'Resources');
    if (!(res instanceof PDFDict)) res = ctx.obj({});
    let pre = 'q\n', post = '\nQ\n';
    try {
      const env = newEnv();
      const w = walk(ctx, bytes, res, [1, 0, 0, 1, 0, 0], null, regions && regions.length ? g => regions.some(r => inRegion(g, r)) : () => false, env, 0);
      pre = 'q '.repeat(1 + w.deficit) + '\n'; post = '\n' + 'Q '.repeat(1 + w.open) + '\n';
      if (w.changed) {
        // verstecktes „ActualText“ zu entferntem Text ebenfalls überschreiben (gleiche Länge, nur im Hauptinhalt nötig)
        let out = w.bytes;
        for (const [src, s, e, tag] of env.blank) if (src === bytes) out = replaceOnce(out, bytes.subarray(s, e), '/' + tag + ' BMC');
        bytes = out; if (w.res) res = w.res; removed = w.removed;
      }
    } catch (e) { if (regions && regions.length) console.warn('Inhalt nicht lesbar', e); removed = -1; }
    leaf.set(N('Resources'), res);
    leaf.set(N('Contents'), ctx.register(mkStream(ctx, join([pre, bytes, post, extra || '']))));
    return removed;
  }
  function replaceOnce(hay, needle, txt) {
    outer: for (let i = 0; i + needle.length <= hay.length; i++) {
      for (let j = 0; j < needle.length; j++) if (hay[i + j] !== needle[j]) continue outer;
      return join([hay.subarray(0, i), txt, hay.subarray(i + needle.length)]);
    }
    return hay;
  }

  /* ---------- Gemeinsame Formen (Anzeige und Export gleich) ---------- */
  function inkPath(pts) {
    if (!pts.length) return [];
    if (pts.length === 1) return [['M', ...pts[0]], ['L', pts[0][0] + 0.01, pts[0][1]]];
    const o = [['M', ...pts[0]]];
    for (let i = 1; i < pts.length - 1; i++) o.push(['Q', pts[i][0], pts[i][1], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2]);
    o.push(['L', ...pts[pts.length - 1]]); return o;
  }
  const svgPath = segs => segs.map(s => s[0] + s.slice(1).map(v => +v.toFixed(2)).join(' ')).join('');
  function pdfPath(segs) {
    let cx = 0, cy = 0; const o = [];
    for (const s of segs) {
      if (s[0] === 'M') o.push(num(s[1]), num(s[2]), 'm');
      else if (s[0] === 'L') o.push(num(s[1]), num(s[2]), 'l');
      else { const [, x, y, X, Y] = s; o.push(num(cx + 2 / 3 * (x - cx)), num(cy + 2 / 3 * (y - cy)), num(X + 2 / 3 * (x - X)), num(Y + 2 / 3 * (y - Y)), num(X), num(Y), 'c'); }
      cx = s[s.length - 2]; cy = s[s.length - 1];
    }
    return o.join(' ');
  }
  function arrowHead(x2, y2, sw) { // Linie von (0,0) nach (x2,y2)
    const l = Math.hypot(x2, y2) || 1, u = [x2 / l, y2 / l], h = Math.min(l, 6 + sw * 3), k = h * 0.42;
    const bx = x2 - u[0] * h, by = y2 - u[1] * h;
    return { tri: [[x2, y2], [bx - u[1] * k, by + u[0] * k], [bx + u[1] * k, by - u[0] * k]], end: [bx, by] };
  }
  const MARK = { check: [[[0.08, 0.55], [0.38, 0.86], [0.92, 0.14]]], cross: [[[0.12, 0.12], [0.88, 0.88]], [[0.88, 0.12], [0.12, 0.88]]] };
  const ellipse = (w, h) => {
    const rx = w / 2, ry = h / 2, k = 0.5523, c = (...v) => v.map(num).join(' ');
    return `${c(0, ry)} m ${c(0, ry - k * ry, rx - k * rx, 0, rx, 0)} c ${c(rx + k * rx, 0, w, ry - k * ry, w, ry)} c ${c(w, ry + k * ry, rx + k * rx, h, rx, h)} c ${c(rx - k * rx, h, 0, ry + k * ry, 0, ry)} c h`;
  };

  /* ---------- Export ---------- */
  const col = (hex, op) => [1, 3, 5].map(i => num(parseInt(hex.slice(i, i + 2), 16) / 255)).join(' ') + ' ' + op;
  const mstr = m => m.map(v => { const s = (Math.round(v * 1e6) / 1e6).toString(); return s.includes('e') ? '0' : s; }).join(' ');

  /* env: layout(a) -> {lines:[{x,y,gl:[{f,ch,code,x,w}]}]}, face(f) -> Uint8Array der mitgelieferten Schrift,
          docFont(f) -> {src, ref, nbytes}, asset(id) -> {bytes, mime}, fontkit */
  async function exportPdf(state, env, opt) {
    opt = opt || {}; await loadStd();
    const pages = opt.pages || state.pages;
    const load = async id => { const d = await L.PDFDocument.load(state.srcs.get(id).bytes, { ignoreEncryption: true, updateMetadata: false }); fillForm(d, state.form[id] || {}, env); await d.__fill; return d; };
    const mainId = (pages.find(p => p.src) || {}).src;
    const doc = mainId ? await load(mainId) : await L.PDFDocument.create();
    const ctx = doc.context; doc.registerFontkit(env.fontkit);
    const oldRefs = mainId ? doc.getPages().map(p => p.ref) : [];
    const oldLeaves = oldRefs.map(r => ctx.lookup(r));
    const KEYS = ['Resources', 'MediaBox', 'CropBox', 'Rotate'];
    oldLeaves.forEach(l => KEYS.forEach(k => { if (!l.get(N(k))) { const v = inh(l, k); if (v) l.set(N(k), v); } }));
    const root = doc.catalog.lookup(N('Pages')), rootRef = doc.catalog.get(N('Pages'));
    const others = new Map(), used = new Set(), kids = [], faces = new Map(), imgs = new Map();
    const other = async id => { if (!others.has(id)) { const d = await load(id); others.set(id, { d, leaves: d.getPages().map(p => p.node), cp: L.PDFObjectCopier.for(d.context, ctx) }); } return others.get(id); };
    let gsN = 0; const info = { uncovered: 0 };

    for (const pg of pages) {
      let ref, leaf, fromOther = null;
      if (pg.src === mainId && pg.src) {
        ref = oldRefs[pg.idx]; leaf = oldLeaves[pg.idx];
        if (used.has(pg.idx)) { leaf = leaf.clone(ctx); leaf.delete(N('Annots')); ref = null; } // doppelte Seite
        used.add(pg.idx);
      } else if (pg.src) {
        const o = await other(pg.src); const src = o.leaves[pg.idx]; src.normalize && 0;
        leaf = o.cp.copy(src); fromOther = o;
        KEYS.forEach(k => { if (!leaf.get(N(k))) { const v = inh(src, k); if (v) leaf.set(N(k), o.cp.copy(v)); } });
      } else {
        leaf = L.PDFPageLeaf.withContextAndParent(ctx, rootRef);
        leaf.set(N('MediaBox'), ctx.obj(pg.view));
      }
      if (!ref) ref = ctx.register(leaf);
      if (pg.src === mainId && !leaf.__own) leaf.__own = true;
      leaf.set(N('Parent'), rootRef); leaf.set(N('Rotate'), PDFNumber.of(((pg.rot % 360) + 360) % 360));
      kids.push(ref);
      await drawPage(leaf, ref, pg, fromOther);
    }
    // nicht mehr verwendete Seiten leeren, damit ihr Inhalt nicht in der Datei bleibt
    oldLeaves.forEach((l, i) => { if (!used.has(i)) for (const [k] of [...l.entries()]) if (!['/Type', '/Parent'].includes(k.toString())) l.delete(k); });
    oldLeaves.forEach((l, i) => { if (!used.has(i)) l.set(N('MediaBox'), ctx.obj([0, 0, 1, 1])); });
    KEYS.forEach(k => root.delete(N(k)));
    root.set(N('Kids'), ctx.obj(kids)); root.set(N('Count'), PDFNumber.of(kids.length));
    doc.catalog.set(N('Pages'), rootRef);
    doc.pageCache && doc.pageCache.invalidate && doc.pageCache.invalidate(); doc.pageCount = undefined;
    others.forEach(o => adoptFields(doc, kids));

    await newFields(doc, pages, kids);
    if (opt.flatten) { try { const f = doc.getForm(); f.updateFieldAppearances = () => {}; f.flatten({ updateFieldAppearances: false }); } catch (e) { info.flattenFailed = true; console.warn(e); } }
    if (opt.title) doc.setTitle(opt.title);
    doc.setModificationDate(new Date());
    await doc.flush(); sweep(doc);
    const bytes = await doc.save({ updateFieldAppearances: false });
    return { bytes, info };

    /* --- eine Seite --- */
    async function drawPage(leaf, ref, pg, fromOther) {
      const V = viewT(pg.view, pg.rot), I = inv(V), out = [], regions = [], rf = {}, rx = {}, rg = {};
      const gsFor = async (op, blend) => {
        const k = op + (blend || ''); if (!rg[k]) { rg[k] = ['GE' + (++gsN), ctx.obj(Object.assign({ Type: 'ExtGState', ca: op, CA: op }, blend ? { BM: blend } : {}))]; } return rg[k][0];
      };
      const fontRes = async f => {
        const k = f.key; if (rf[k]) return rf[k];
        if (f.doc) {
          const d = env.docFont(f); let r = PDFRef.of(d.ref[0], d.ref[1]);
          if (d.src !== mainId) r = (await other(d.src)).cp.copy(r);
          return rf[k] = { name: 'FE' + Object.keys(rf).length, ref: r, enc: g => g.code.toString(16).padStart(d.nbytes * 2, '0') };
        }
        if (!faces.has(k)) faces.set(k, await doc.embedFont(await env.face(f), { subset: true, features: { liga: false, clig: false, kern: false } }));
        const pf = faces.get(k);
        return rf[k] = { name: 'FE' + Object.keys(rf).length, ref: pf.ref, enc: g => pf.encodeText(g.ch).asString() };
      };
      const covers = [];
      for (const a of pg.anns) {
        const T = mul(rotM(a.rot || 0, a.x, a.y), I); // lokale Koordinaten -> PDF
        const quad = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(p => ap(T, ...p));
        if (a.t === 'text' && a.edit) regions.push(...a.edit.regions);
        if (a.t === 'rect' && a.cover) { const q = { q: quad(0, 0, a.w, a.h) }; regions.push(q); covers.push(q); }
        if (a.t === 'ink' && a.cover) a.strokes.forEach(s => regions.push({ pts: s.map(p => ap(T, ...p)), r: a.sw / 2 }));
        if (a.t === 'field') continue;
        if (a.t === 'note') { addNote(leaf, a, ap(T, 0, 0)); continue; }
        out.push('q', mstr(T), 'cm');
        const op = a.op === undefined ? 1 : a.op;
        if (a.t === 'hl' && a.mode === 'hl') out.push('/' + await gsFor(op, 'Multiply'), 'gs');
        else if (op < 1) out.push('/' + await gsFor(op), 'gs');
        if (a.t === 'text') {
          if (a.cov) out.push(col(a.cov.c, 'rg'), [a.cov.x, a.cov.y, a.cov.w, a.cov.h].map(num).join(' '), 're f');
          const lay = env.layout(a); out.push(col(a.color, 'rg'), 'BT');
          if (lay.hs !== 1) out.push(num(lay.hs * 100), 'Tz');
          for (const ln of lay.lines) {
            let i = 0; const G = ln.gl;
            while (i < G.length) {
              const g = G[i]; if (!g.f) { i++; continue; }
              let j = i; while (j < G.length && G[j].f === g.f) j++;
              const fr = await fontRes(g.f);
              out.push('/' + fr.name, num(a.size), 'Tf', '1 0 0 -1', num(ln.x + g.x * lay.hs), num(ln.y), 'Tm', '<' + G.slice(i, j).map(fr.enc).join('') + '>', 'Tj');
              i = j;
            }
          }
          out.push('ET');
        } else if (a.t === 'rect' || a.t === 'ell') {
          const p = a.t === 'ell' ? ellipse(a.w, a.h) : `0 0 ${num(a.w)} ${num(a.h)} re`;
          if (a.fill) out.push(col(a.fill, 'rg'));
          if (a.stroke) out.push(col(a.stroke, 'RG'), num(a.sw), 'w');
          out.push(p, a.fill && a.stroke ? 'B' : a.fill ? 'f' : a.stroke ? 'S' : 'n');
        } else if (a.t === 'line') {
          let e = [a.x2, a.y2];
          if (a.arrow) { const h = arrowHead(a.x2, a.y2, a.sw); e = h.end; out.push(col(a.stroke, 'rg'), h.tri.map((p, i) => num(p[0]) + ' ' + num(p[1]) + (i ? ' l' : ' m')).join(' '), 'h f'); }
          out.push(col(a.stroke, 'RG'), num(a.sw), 'w 1 J 0 0 m', num(e[0]), num(e[1]), 'l S');
        } else if (a.t === 'ink' || a.t === 'sign') {
          if (a.t === 'sign') out.push(num(a.w / a.vw), '0 0', num(a.h / a.vh), '0 0 cm');
          out.push(col(a.stroke, 'RG'), num(a.sw), 'w 1 J 1 j'); a.strokes.forEach(s => out.push(pdfPath(inkPath(s)), 'S'));
        } else if (a.t === 'mark') {
          if (a.kind === 'dot') out.push(col(a.stroke, 'rg'), ellipse(a.w, a.h), 'f');
          else { out.push(col(a.stroke, 'RG'), num(Math.min(a.w, a.h) * 0.14), 'w 1 J 1 j'); MARK[a.kind].forEach(s => out.push(s.map((p, i) => num(p[0] * a.w) + ' ' + num(p[1] * a.h) + (i ? ' l' : ' m')).join(' '), 'S')); }
        } else if (a.t === 'hl') {
          out.push(col(a.color, a.mode === 'hl' ? 'rg' : 'RG'));
          a.rects.forEach(r => {
            if (a.mode === 'hl') out.push([r.x, r.y, r.w, r.h].map(num).join(' '), 're f');
            else { const y = r.y + r.h * (a.mode === 'ul' ? 0.93 : 0.56); out.push(num(Math.max(0.7, r.h * 0.07)), 'w', num(r.x), num(y), 'm', num(r.x + r.w), num(y), 'l S'); }
          });
        } else if (a.t === 'img') {
          if (!imgs.has(a.asset)) { const s = env.asset(a.asset); imgs.set(a.asset, s.mime === 'image/png' ? await doc.embedPng(s.bytes) : await doc.embedJpg(s.bytes)); }
          const im = imgs.get(a.asset), k = 'IE' + a.asset.replace(/\W/g, ''); rx[k] = im.ref;
          out.push(num(a.w), '0 0', num(-a.h), '0', num(a.h), 'cm /' + k, 'Do');
        }
        out.push('Q');
      }
      const rm = await rewrite(doc, leaf, regions, out.length ? out.join(' ') + '\n' : '');
      if (rm < 0 && regions.length) info.uncovered++;
      // Ressourcen ergänzen, ohne geteilte Einträge anderer Seiten zu verändern
      const res = leaf.lookup(N('Resources')).clone(ctx); leaf.set(N('Resources'), res);
      const add = (key, list) => { if (!list.length) return; const o = lk(res, key), d = o instanceof PDFDict ? o.clone(ctx) : ctx.obj({}); list.forEach(([n, r]) => d.set(N(n), r)); res.set(N(key), d); };
      add('Font', Object.values(rf).map(f => [f.name, f.ref])); add('XObject', Object.entries(rx)); add('ExtGState', Object.values(rg));
      // abgedeckte Formularfelder verschwinden mit
      const an = lk(leaf, 'Annots');
      if (covers.length && an instanceof PDFArray) {
        const keep = []; for (let i = 0; i < an.size(); i++) {
          const d = an.lookup(i), r = lk(d, 'Rect'); let hid = false;
          if (r instanceof PDFArray && r.size() === 4) { const v = [0, 1, 2, 3].map(k => nv(r.lookup(k)) || 0), c = [(v[0] + v[2]) / 2, (v[1] + v[3]) / 2]; hid = covers.some(q => inRegion({ up: c }, q)); }
          if (!hid) keep.push(an.get(i));
          else if (d instanceof PDFDict) { d.delete(N('AP')); d.delete(N('V')); d.set(N('F'), PDFNumber.of(2)); }
        }
        leaf.set(N('Annots'), ctx.obj(keep));
      }
    }
    function addNote(leaf, a, p) {
      const d = ctx.obj({ Type: 'Annot', Subtype: 'Text', Rect: [p[0], p[1] - 20, p[0] + 20, p[1]], Name: 'Comment', C: [0.95, 0.76, 0.19], F: 28 });
      d.set(N('Contents'), PDFHexString.fromText(a.text || '')); d.set(N('T'), PDFHexString.fromText(a.author || 'Notiz'));
      const an = lk(leaf, 'Annots'), list = an instanceof PDFArray ? an.asArray().slice() : []; list.push(ctx.register(d)); leaf.set(N('Annots'), ctx.obj(list));
    }
    async function newFields(doc, pages, kids) {
      if (!pages.some(p => p.anns.some(a => a.t === 'field'))) return;
      const form = doc.getForm(), helv = await doc.embedFont(L.StandardFonts.Helvetica);
      const names = new Set(form.getFields().map(f => f.getName()));
      pages.forEach((pg, i) => {
        const node = ctx.lookup(kids[i]), page = L.PDFPage.of(node, kids[i], doc), I = inv(viewT(pg.view, pg.rot));
        for (const a of pg.anns) if (a.t === 'field') {
          const T = mul(rotM(a.rot || 0, a.x, a.y), I), P = [[0, 0], [a.w, a.h]].map(p => ap(T, ...p));
          const x = Math.min(P[0][0], P[1][0]), y = Math.min(P[0][1], P[1][1]), w = Math.abs(P[0][0] - P[1][0]), h = Math.abs(P[0][1] - P[1][1]);
          let nm = (a.name || 'Feld').replace(/\./g, '_'), k = 2; while (names.has(nm)) nm = (a.name || 'Feld').replace(/\./g, '_') + ' ' + k++; names.add(nm);
          const look = { x, y, width: w, height: h, borderWidth: 0.8, borderColor: L.rgb(0.45, 0.5, 0.5), backgroundColor: L.rgb(1, 1, 1) };
          if (a.kind === 'check') form.createCheckBox(nm).addToPage(page, look);
          else { const f = form.createTextField(nm); if (a.h > 40) f.enableMultiline(); f.addToPage(page, Object.assign({ font: helv, textColor: L.rgb(0, 0, 0) }, look)); if (a.h > 40) f.setFontSize(11); }
        }
      });
      form.updateFieldAppearances(helv);
    }
  }

  /* Eingetippte Formularwerte in das PDF schreiben */
  function fillForm(doc, vals, env) {
    doc.__fill = (async () => {
      const keys = Object.keys(vals); if (!keys.length) return;
      doc.registerFontkit(env.fontkit); const form = doc.getForm(); let helv, uni;
      for (const f of form.getFields()) {
        const name = f.getName(); if (!(name in vals)) continue; const v = vals[name];
        try {
          if (f instanceof L.PDFTextField || f instanceof L.PDFDropdown || f instanceof L.PDFOptionList) {
            if (f instanceof L.PDFTextField) f.setText(v ? String(v) : undefined);
            else if (v === '' || v == null) f.clear(); else f.select(v);
            try { helv = helv || await doc.embedFont(L.StandardFonts.Helvetica); f.updateAppearances(helv); }
            catch (e) { uni = uni || await doc.embedFont(await env.face({ key: 'arimo-r', face: 'arimo-r' }), { subset: false }); f.updateAppearances(uni); }
          } else {
            const on = v ? String(v) : 'Off'; let hit = false;
            f.acroField.getWidgets().forEach(w => { const o = w.getOnValue(), is = o && o.decodeText() === on; w.dict.set(N('AS'), is ? o : N('Off')); if (is) { hit = true; f.acroField.dict.set(N('V'), o); } });
            if (!hit) f.acroField.dict.set(N('V'), N('Off'));
          }
        } catch (e) { console.warn('Feld', name, e); }
      }
    })();
  }

  /* Formularfelder angehängter PDFs im Hauptdokument anmelden */
  function adoptFields(doc, kids) {
    const ctx = doc.context; let af = doc.catalog.lookup(N('AcroForm'));
    if (!(af instanceof PDFDict)) { af = ctx.obj({ Fields: [] }); }
    let fields = af.lookup(N('Fields')); if (!(fields instanceof PDFArray)) { fields = ctx.obj([]); af.set(N('Fields'), fields); }
    const have = new Set(fields.asArray().map(String)), names = new Set();
    const nameOf = d => { const t = d.lookup(N('T')); return t && t.decodeText ? t.decodeText() : ''; };
    fields.asArray().forEach(r => { const d = ctx.lookup(r); if (d instanceof PDFDict) names.add(nameOf(d)); });
    let n = 0;
    kids.forEach(k => {
      const an = lk(ctx.lookup(k), 'Annots'); if (!(an instanceof PDFArray)) return;
      an.asArray().forEach(r => {
        let d = ctx.lookup(r), ref = r; if (!(d instanceof PDFDict) || nm(lk(d, 'Subtype')) !== 'Widget') return;
        let i = 0; while (d.get(N('Parent')) instanceof PDFRef && i++ < 20) { ref = d.get(N('Parent')); d = ctx.lookup(ref); }
        if (!(ref instanceof PDFRef) || have.has(String(ref)) || !(d instanceof PDFDict) || !d.get(N('T'))) return;
        let t = nameOf(d); if (names.has(t)) { let z = 2; while (names.has(t + ' ' + z)) z++; t += ' ' + z; d.set(N('T'), PDFHexString.fromText(t)); }
        names.add(t); have.add(String(ref)); fields.push(ref); n++;
      });
    });
    if (n && !doc.catalog.get(N('AcroForm'))) doc.catalog.set(N('AcroForm'), ctx.register(af));
  }

  /* Alles löschen, was vom Dokument aus nicht mehr erreichbar ist */
  function sweep(doc) {
    const ctx = doc.context, seen = new Set(), t = ctx.trailerInfo, stack = [t.Root, t.Info, t.Encrypt];
    while (stack.length) {
      const o = stack.pop(); if (!o) continue;
      if (o instanceof PDFRef) { const k = o.toString(); if (seen.has(k)) continue; seen.add(k); stack.push(ctx.lookup(o)); }
      else if (o instanceof PDFDict) { for (const [, v] of o.entries()) stack.push(v); }
      else if (o instanceof PDFArray) { for (const v of o.asArray()) stack.push(v); }
      else if (o instanceof PDFStream) stack.push(o.dict);
    }
    for (const [r] of ctx.enumerateIndirectObjects()) if (!seen.has(r.toString())) ctx.delete(r);
  }

  /* Eine einzelne Seite ohne die bearbeiteten Textstellen (für die Anzeige) */
  async function previewPage(srcDoc, idx, regions) {
    const d = await L.PDFDocument.create(), src = srcDoc.getPages()[idx].node;
    const cp = L.PDFObjectCopier.for(srcDoc.context, d.context), leaf = cp.copy(src), root = d.catalog.lookup(N('Pages')), rr = d.catalog.get(N('Pages'));
    ['Resources', 'MediaBox', 'CropBox', 'Rotate'].forEach(k => { if (!leaf.get(N(k))) { const v = inh(src, k); if (v) leaf.set(N(k), cp.copy(v)); } });
    leaf.set(N('Parent'), rr); const ref = d.context.register(leaf);
    root.set(N('Kids'), d.context.obj([ref])); root.set(N('Count'), PDFNumber.of(1)); d.pageCount = 1;
    const removed = await rewrite(d, leaf, regions, '');
    return { bytes: await d.save({ updateFieldAppearances: false, addDefaultPage: false }), removed };
  }

  return { mul, ap, inv, rotM, viewT, parse, scan, rewrite, inRegion, inkPath, svgPath, arrowHead, MARK, exportPdf, previewPage, fontInfo, num };
});
