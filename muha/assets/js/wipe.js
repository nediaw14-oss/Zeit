// SPDX-License-Identifier: GPL-3.0-or-later
// Swiss Clean – Wisch-Test: prozedurale Schmutzschicht, mit Rakel wegwischen.

const rand = (a, b) => a + Math.random() * (b - a);

function mk(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

// Wolkiger Belag: Wertrauschen in grober Auflösung, weich hochskaliert
function cloud(ctx, w, h, cell, rgb, aMax) {
  const cw = Math.ceil(w / cell) + 2, ch = Math.ceil(h / cell) + 2;
  const n = mk(cw, ch), nx = n.getContext('2d');
  const img = nx.createImageData(cw, ch);
  for (let i = 0; i < cw * ch; i++) {
    const v = Math.pow(Math.random(), 1.6);
    img.data[i * 4] = rgb[0]; img.data[i * 4 + 1] = rgb[1]; img.data[i * 4 + 2] = rgb[2];
    img.data[i * 4 + 3] = v * aMax * 255;
  }
  nx.putImageData(img, 0, 0);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(n, -cell, -cell, cw * cell, ch * cell);
  ctx.restore();
}

function fingerprint(ctx, x, y, s, rot) {
  const size = Math.ceil(s * 2.6);
  const c = mk(size, size), g = c.getContext('2d');
  g.translate(size / 2, size / 2);
  g.rotate(rot);
  g.strokeStyle = 'rgba(232,224,210,0.55)';
  g.lineWidth = 1.05;
  const seed = Math.random() * 10;
  for (let r = 2; r < s; r += 2.4) {
    g.beginPath();
    for (let a = 0; a <= Math.PI * 2 + 0.01; a += 0.08) {
      const wob = Math.sin(a * 3 + seed + r * 0.15) * 0.9 + Math.sin(a * 7 - r * 0.3) * 0.35;
      const rr = r + wob;
      const px = Math.cos(a) * rr * 0.78, py = Math.sin(a) * rr + (r / s) * 3;
      if (Math.random() < 0.035) { g.moveTo(px, py); continue; } // Unterbrüche in den Rillen
      a === 0 ? g.moveTo(px, py) : g.lineTo(px, py);
    }
    g.stroke();
  }
  // weiche Maske: Abdruck läuft zum Rand aus
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = 'destination-in';
  const m = g.createRadialGradient(size / 2, size / 2, s * 0.2, size / 2, size / 2, s * 1.05);
  m.addColorStop(0, 'rgba(0,0,0,1)'); m.addColorStop(0.7, 'rgba(0,0,0,0.6)'); m.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = m; g.fillRect(0, 0, size, size);
  ctx.save();
  ctx.globalAlpha = rand(0.35, 0.6);
  ctx.drawImage(c, x - size / 2, y - size / 2);
  ctx.restore();
}

function limeSpot(ctx, x, y, r) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.random() * Math.PI);
  ctx.scale(1, rand(0.75, 1));
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
  const a = rand(0.12, 0.3);
  g.addColorStop(0, `rgba(226,222,212,${a * 0.35})`);
  g.addColorStop(0.7, `rgba(230,226,216,${a * 0.42})`);
  g.addColorStop(0.9, `rgba(240,236,228,${a * 0.6})`);
  g.addColorStop(1, 'rgba(244,240,232,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function streak(ctx, w, h) {
  // halbherziger Wischer von früher: Bogen aus vielen feinen Fasern
  const x0 = rand(-0.1, 0.8) * w, y0 = rand(0.05, 0.95) * h;
  const len = rand(0.25, 0.6) * w;
  const ang = rand(-0.5, 0.5);
  const bend = rand(-0.25, 0.25) * len;
  const width = rand(30, 90);
  const fibers = Math.round(width / 2.2);
  ctx.save();
  ctx.translate(x0, y0); ctx.rotate(ang);
  for (let i = 0; i < fibers; i++) {
    const off = (i / fibers - 0.5) * width;
    const a = rand(0.015, 0.075) * (1 - Math.abs(off) / width);
    ctx.strokeStyle = `rgba(226,218,204,${a})`;
    ctx.lineWidth = rand(0.6, 2.2);
    ctx.beginPath();
    const s = rand(0, 0.15) * len, e = len * rand(0.8, 1);
    ctx.moveTo(s, off);
    ctx.quadraticCurveTo(len / 2, off + bend, e, off + bend * 0.3);
    ctx.stroke();
  }
  ctx.restore();
}

function drip(ctx, w, h) {
  const x = rand(0.05, 0.95) * w;
  const y0 = rand(-0.05, 0.3) * h;
  const L = rand(0.15, 0.45) * h;
  ctx.save();
  ctx.strokeStyle = 'rgba(232,226,214,0.16)';
  ctx.lineWidth = rand(1.2, 2.4);
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x, y0);
  let cx = x;
  for (let y = y0; y < y0 + L; y += 6) { cx += rand(-0.7, 0.7); ctx.lineTo(cx, y); }
  ctx.stroke();
  limeSpot(ctx, cx, y0 + L, rand(3, 5));
  ctx.restore();
}

function paintDirt(ctx, w, h) {
  ctx.clearRect(0, 0, w, h);
  // Grundfilm: grau-brauner Schleier
  ctx.fillStyle = 'rgba(78,72,64,0.52)';
  ctx.fillRect(0, 0, w, h);
  cloud(ctx, w, h, Math.max(40, w / 14), [58, 50, 42], 0.42);
  cloud(ctx, w, h, Math.max(14, w / 50), [92, 84, 72], 0.25);
  // milchiger Kalkschleier, ungleichmässig
  cloud(ctx, w, h, Math.max(60, w / 9), [205, 198, 186], 0.16);
  // Schlieren
  const ns = Math.round(rand(6, 10));
  for (let i = 0; i < ns; i++) streak(ctx, w, h);
  // Kalkflecken in Spritzergruppen
  const clusters = Math.round(w * h / 90000) + 4;
  for (let c = 0; c < clusters; c++) {
    const cx = rand(0, w), cy = rand(0, h), spread = rand(25, 110);
    const k = Math.round(rand(4, 14));
    for (let i = 0; i < k; i++) {
      const a = rand(0, Math.PI * 2), d = Math.pow(Math.random(), 1.5) * spread;
      limeSpot(ctx, cx + Math.cos(a) * d, cy + Math.sin(a) * d, rand(2, 11) * (Math.random() < 0.1 ? 2 : 1));
    }
  }
  for (let i = 0; i < 4; i++) drip(ctx, w, h);
  // Fingerabdrücke
  const nf = Math.round(rand(3, 6));
  for (let i = 0; i < nf; i++) fingerprint(ctx, rand(0.1, 0.9) * w, rand(0.15, 0.85) * h, rand(13, 19), rand(-0.8, 0.8));
  // Staubkörnung
  const grains = Math.round(w * h / 70);
  for (let i = 0; i < grains; i++) {
    const light = Math.random() < 0.55;
    const a = rand(0.08, light ? 0.45 : 0.35);
    ctx.fillStyle = light ? `rgba(240,234,222,${a})` : `rgba(28,24,20,${a})`;
    const s = Math.random() < 0.96 ? rand(0.4, 1.2) : rand(1.4, 2.4);
    ctx.fillRect(rand(0, w), rand(0, h), s, s);
  }
  // ein paar Fusseln
  ctx.strokeStyle = 'rgba(235,228,216,0.3)';
  ctx.lineWidth = 0.6;
  for (let i = 0; i < 10; i++) {
    const x = rand(0, w), y = rand(0, h);
    ctx.beginPath(); ctx.moveTo(x, y);
    ctx.bezierCurveTo(x + rand(-8, 8), y + rand(-8, 8), x + rand(-10, 10), y + rand(-10, 10), x + rand(-12, 12), y + rand(-12, 12));
    ctx.stroke();
  }
}

export function createWipe(section, { reduced = false } = {}) {
  const stage = section.querySelector('.wipe__stage');
  const canvas = section.querySelector('.wipe__canvas');
  if (!stage || !canvas || !canvas.getContext) return null;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const progressEl = section.querySelector('.wipe__progress');

  canvas.style.touchAction = 'none';
  const mobile = matchMedia('(pointer: coarse)').matches;
  const dpr = Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2);

  // Rakel-Werkzeug, das dem Zeiger folgt
  const tool = document.createElement('div');
  tool.className = 'wipe__squeegee';
  tool.setAttribute('aria-hidden', 'true');
  tool.innerHTML = '<i></i>';
  stage.appendChild(tool);

  let W = 0, H = 0, brushW = 100, cleaned = false, started = false;
  let base = 1;
  const sample = mk(80, 50), sx = sample.getContext('2d', { willReadFrequently: true });

  function measure(initialMeasure) {
    let n = 0;
    sx.clearRect(0, 0, 80, 50);
    sx.drawImage(canvas, 0, 0, 80, 50);
    const d = sx.getImageData(0, 0, 80, 50).data;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 60) n++;
    if (initialMeasure) { base = Math.max(1, n); return 0; }
    return Math.max(0, Math.min(1, 1 - n / base));
  }

  function size() {
    const r = stage.getBoundingClientRect();
    const nw = Math.round(r.width), nh = Math.round(r.height);
    if (!nw || !nh || (nw === W && nh === H)) return;
    let old = null;
    if (W && H && started) { old = mk(canvas.width, canvas.height); old.getContext('2d').drawImage(canvas, 0, 0); }
    W = nw; H = nh;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    brushW = Math.max(70, Math.min(150, W * 0.14));
    tool.style.setProperty('--bw', brushW + 'px');
    if (old) {
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(old, 0, 0, canvas.width, canvas.height); ctx.restore();
    } else {
      paintDirt(ctx, W, H);
      measure(true);
    }
  }

  // weicher Rakel-Abdruck (breit, quer zur Bewegung)
  const brush = mk(256, 64);
  {
    const b = brush.getContext('2d');
    const g = b.createLinearGradient(0, 0, 0, 64);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.3, 'rgba(0,0,0,0.9)');
    g.addColorStop(0.7, 'rgba(0,0,0,0.9)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    b.fillStyle = g; b.fillRect(0, 0, 256, 64);
    b.globalCompositeOperation = 'destination-in';
    const h = b.createLinearGradient(0, 0, 256, 0);
    h.addColorStop(0, 'rgba(0,0,0,0)'); h.addColorStop(0.12, 'rgba(0,0,0,1)');
    h.addColorStop(0.88, 'rgba(0,0,0,1)'); h.addColorStop(1, 'rgba(0,0,0,0)');
    b.fillStyle = h; b.fillRect(0, 0, 256, 64);
  }

  let last = null, angle = 0, dirty = false, lastMeasure = 0, down = false;

  function stamp(x, y, a) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    ctx.drawImage(brush, -brushW / 2, -brushW * 0.11, brushW, brushW * 0.22);
    ctx.restore();
  }

  function strokeTo(x, y) {
    if (!last) { last = { x, y }; return; }
    const dx = x - last.x, dy = y - last.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.5) return;
    const target = Math.atan2(dy, dx) + Math.PI / 2;
    // Winkel weich nachführen (Rakel dreht nicht abrupt)
    let da = target - angle;
    while (da > Math.PI / 2) da -= Math.PI;
    while (da < -Math.PI / 2) da += Math.PI;
    angle += da * Math.min(1, dist / 30);
    ctx.globalCompositeOperation = 'destination-out';
    const steps = Math.ceil(dist / 3);
    for (let i = 1; i <= steps; i++) stamp(last.x + (dx * i) / steps, last.y + (dy * i) / steps, angle);
    ctx.globalCompositeOperation = 'source-over';
    last = { x, y };
    dirty = true;
    started = true;
  }

  function local(e) {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function moveTool(p) {
    tool.style.transform = `translate(${p.x}px, ${p.y}px) rotate(${angle}rad)`;
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (cleaned) return;
    down = true; last = null;
    try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* egal */ }
    const p = local(e); strokeTo(p.x, p.y); moveTool(p);
    stage.classList.add('is-wiping');
  });
  canvas.addEventListener('pointermove', (e) => {
    if (cleaned) return;
    const p = local(e);
    // Maus wischt auch ohne Klick (fühlt sich direkter an); Touch/Stift nur mit Kontakt
    if (down || e.pointerType === 'mouse') {
      const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
      for (const ce of evs) { const q = local(ce); strokeTo(q.x, q.y); }
    }
    moveTool(p);
    stage.classList.add('is-hover');
  }, { passive: true });
  const end = () => { down = false; if (!matchMedia('(pointer:fine)').matches) last = null; stage.classList.remove('is-wiping'); };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('pointerleave', () => { end(); last = null; stage.classList.remove('is-hover'); });

  function setProgress(p) {
    const pct = Math.round(p * 100);
    if (progressEl) progressEl.textContent = pct + ' %';
    stage.style.setProperty('--wipe-p', p.toFixed(3));
  }

  function finish() {
    cleaned = true;
    setProgress(1);
    stage.classList.add('is-clean');
    stage.classList.remove('is-hover', 'is-wiping');
    const shine = document.createElement('span');
    shine.className = 'wipe__shine';
    shine.setAttribute('aria-hidden', 'true');
    stage.appendChild(shine);
    if (!reduced) {
      for (let i = 0; i < 9; i++) {
        const s = document.createElement('span');
        s.className = 'wipe__spark';
        s.setAttribute('aria-hidden', 'true');
        s.style.left = rand(8, 92) + '%';
        s.style.top = rand(10, 88) + '%';
        s.style.setProperty('--d', (0.25 + i * 0.13 + Math.random() * 0.2).toFixed(2) + 's');
        s.style.setProperty('--s', rand(0.6, 1.3).toFixed(2));
        stage.appendChild(s);
      }
    }
  }

  function update(now) {
    if (!dirty || cleaned) return;
    if (now - lastMeasure < 180) return;
    lastMeasure = now; dirty = false;
    const p = measure(false);
    setProgress(p);
    if (p >= 0.7) finish();
  }

  size();
  let rt;
  window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(size, 150); }, { passive: true });
  if ('ResizeObserver' in window) new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(size, 150); }).observe(stage);

  return { update };
}
