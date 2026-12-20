// SPDX-License-Identifier: GPL-3.0-or-later
// Swiss Clean – Bewegung & Interaktion (Agent B).

const root = document.documentElement;
root.classList.remove('no-js');
root.classList.add('js');

const $ = (s, c = document) => c.querySelector(s);
const $$ = (s, c = document) => Array.from(c.querySelectorAll(s));
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = matchMedia('(pointer: fine)').matches;
const mobile = matchMedia('(max-width: 760px), (pointer: coarse)').matches;
const safe = (name, fn) => { try { fn(); } catch (e) { console.warn('[fx] ' + name, e); } };

/* ---------- ein gemeinsamer rAF-Loop ---------- */
const tasks = new Set();
let lastT = performance.now();
let scrollDirty = true;
const scrollTasks = new Set();
function frame(now) {
  const dt = Math.min(0.1, (now - lastT) / 1000);
  lastT = now;
  if (scrollDirty) { scrollDirty = false; for (const fn of scrollTasks) fn(); }
  for (const fn of tasks) fn(now, dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.addEventListener('scroll', () => { scrollDirty = true; }, { passive: true });
window.addEventListener('resize', () => { scrollDirty = true; }, { passive: true });

// Fortschritt eines Elements durch den Viewport: 0 = Oberkante erreicht unten, 1 = Unterkante oben
function progressOf(el, start = 1, end = 0) {
  const r = el.getBoundingClientRect();
  const vh = window.innerHeight;
  const a = vh * start, b = vh * end - r.height;
  return clamp((a - r.top) / (a - b));
}

/* ---------- Preloader ---------- */
const MARK_SVG = '<svg class="preloader__draw" viewBox="0 0 100 100" aria-hidden="true"><g transform="translate(10 8) scale(.8)" fill="none" stroke-linecap="round" stroke-linejoin="round">'
  + '<path class="pd-ridge" d="M6 60 L31 33 L41 43 L57 20 L94 60" stroke="#F3EEE7" stroke-width="2.6"/>'
  + '<path class="pd-accent" d="M57 20 L71 35.1" stroke="#FF5A1F" stroke-width="2.6"/>'
  + '<path class="pd-water" d="M2 64.5 H98" stroke="#F3EEE7" stroke-width="1.1" opacity=".9"/>'
  + '<path class="pd-mirror" d="M6 69 L31 81 L41 76.5 L57 86.5 L94 69" stroke="#F3EEE7" stroke-width="1.4" opacity=".28"/>'
  + '</g></svg>';

let heroReady = () => {};
const loaded = new Promise((res) => { heroReady = res; });

function runPreloader() {
  const pre = $('#preloader');
  const done = () => {
    document.body.classList.add('is-loaded');
    if (pre) pre.remove();
    const bl = document.querySelector('.preloader__blade'); if (bl) bl.remove();
    heroReady();
  };
  if (!pre || reduced) {
    if (pre) { pre.style.transition = 'opacity .3s'; pre.style.opacity = '0'; setTimeout(done, 300); } else done();
    return;
  }
  pre.classList.add('is-fx');
  const mark = $('.preloader__mark', pre);
  if (mark) mark.insertAdjacentHTML('afterend', MARK_SVG);
  const bar = $('.preloader__bar', pre);
  const blade = document.createElement('div');
  blade.className = 'preloader__blade';
  document.body.appendChild(blade);

  const t0 = performance.now();
  let pageLoaded = document.readyState === 'complete';
  window.addEventListener('load', () => { pageLoaded = true; }, { once: true });
  requestAnimationFrame(() => pre.classList.add('is-drawing'));

  // Balken: läuft bis 85 %, bei load bzw. spätestens 950 ms auf 100 %
  let p = 0, wiping = false, wipeStart = 0;
  const loop = (now) => {
    const el = now - t0;
    const goal = (pageLoaded && el > 650) || el > 950 ? 1 : 0.85 * (1 - Math.exp(-el / 380));
    p += (goal - p) * 0.16;
    if (bar) bar.style.setProperty('--p', p.toFixed(4));
    if (!wiping && p > 0.985) { wiping = true; wipeStart = now; pre.classList.add('is-wiping'); blade.classList.add('is-on'); }
    if (wiping) {
      const W = window.innerWidth, H = window.innerHeight;
      const t = clamp((now - wipeStart) / 620);
      const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      const s = e * (W + H + 80) - 40;
      const big = W + H + 200;
      pre.style.clipPath = `polygon(${s}px 0, ${big}px 0, ${big}px ${big}px, 0 ${big}px, 0 ${s}px)`;
      blade.style.transform = `translate(${s / 2}px, ${s / 2}px) rotate(-45deg)`;
      if (t >= 1) { done(); return; }
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  // Notbremse
  setTimeout(() => { if (document.body.contains(pre)) done(); }, 2600);
}

/* ---------- Hero ---------- */
function initHeroLines() {
  $$('.hero__title .line > span').forEach((s, i) => s.style.setProperty('--i', i));
}

async function initHero() {
  const canvas = $('#hero-canvas');
  const hero = $('#hero');
  if (!canvas || !hero) return;
  let api = null;
  try {
    const mod = await import('./hero.js');
    api = mod.createHero(canvas, { reduced, mobile });
  } catch (e) {
    console.warn('[fx] hero', e);
  }
  if (!api) { canvas.style.display = 'none'; hero.classList.add('hero--static'); return; }
  hero.classList.add('has-webgl');

  let rt;
  window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => api.resize(), 120); }, { passive: true });

  if (reduced) { api.renderStatic(); return; }

  let visible = true;
  if ('IntersectionObserver' in window) {
    new IntersectionObserver((en) => { visible = en[0].isIntersecting; if (!visible) api.pointerOut(); }).observe(hero);
  }
  let pageVisible = !document.hidden;
  document.addEventListener('visibilitychange', () => { pageVisible = !document.hidden; });
  api.update(0.016);
  tasks.add((now, dt) => { if (visible && pageVisible) api.update(dt); });
}

/* ---------- Nav ---------- */
function initNav() {
  const nav = $('header.nav');
  const toggle = $('.nav__toggle');
  const menu = $('.nav__menu');
  if (nav) scrollTasks.add(() => nav.classList.toggle('is-scrolled', window.scrollY > 40));

  const setMenu = (open) => {
    document.body.classList.toggle('menu-open', open);
    if (toggle) toggle.setAttribute('aria-expanded', String(open));
  };
  if (toggle) toggle.addEventListener('click', () => setMenu(!document.body.classList.contains('menu-open')));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setMenu(false); });

  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href^="#"]');
    if (!a) return;
    if (menu && menu.contains(a)) setMenu(false);
    const id = a.getAttribute('href');
    if (id.length < 2) return;
    let target;
    try { target = document.querySelector(id); } catch (_) { return; }
    if (!target) return;
    e.preventDefault();
    const off = nav ? nav.getBoundingClientRect().height * 0.6 : 0;
    const y = target.getBoundingClientRect().top + window.scrollY - (id === '#hero' ? 0 : off);
    window.scrollTo({ top: Math.max(0, y), behavior: reduced ? 'auto' : 'smooth' });
    history.pushState(null, '', id);
  });
}

/* ---------- Reveal & Zähler ---------- */
function fmtNum(n, dec) {
  const s = n.toFixed(dec);
  const [i, f] = s.split('.');
  return i.replace(/\B(?=(\d{3})+(?!\d))/g, "'") + (f ? '.' + f : '');
}

function countUp(el) {
  const raw = el.getAttribute('data-count') || '0';
  const target = parseFloat(raw.replace(/[^\d.-]/g, '')) || 0;
  const dec = (raw.split('.')[1] || '').length;
  const tpl = el.textContent;
  const hasNum = /[\d][\d'.,]*/.test(tpl);
  const render = (v) => { el.textContent = hasNum ? tpl.replace(/[\d][\d'.,]*/, fmtNum(v, dec)) : fmtNum(v, dec); };
  if (reduced) { render(target); return; }
  const t0 = performance.now(), dur = 1400;
  const step = (now) => {
    const t = clamp((now - t0) / dur);
    render(target * (1 - Math.pow(1 - t, 4)));
    if (t >= 1) { tasks.delete(step); render(target); }
  };
  render(0);
  tasks.add(step);
}

function initReveal() {
  const els = $$('[data-reveal]');
  const counts = $$('[data-count]');
  if (!('IntersectionObserver' in window) || reduced) {
    els.forEach((e) => e.classList.add('is-in'));
    counts.forEach(countUp);
    return;
  }
  // Geschwister leicht gestaffelt
  els.forEach((el) => {
    const sib = el.parentElement ? Array.from(el.parentElement.children).filter((c) => c.hasAttribute('data-reveal')) : [];
    const i = sib.indexOf(el);
    if (i > 0) el.style.setProperty('--reveal-delay', Math.min(i, 6) * 80 + 'ms');
  });
  const io = new IntersectionObserver((en) => {
    en.forEach((x) => { if (x.isIntersecting) { x.target.classList.add('is-in'); io.unobserve(x.target); } });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });
  els.forEach((e) => io.observe(e));
  const ioc = new IntersectionObserver((en) => {
    en.forEach((x) => { if (x.isIntersecting) { countUp(x.target); ioc.unobserve(x.target); } });
  }, { threshold: 0.5 });
  counts.forEach((e) => ioc.observe(e));
}

/* ---------- Manifest: Wörter freiputzen ---------- */
function initManifest() {
  const p = $('#manifest .manifest__text');
  if (!p) return;
  const words = [];
  const walk = (node) => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === 3) {
        const parts = child.textContent.split(/(\s+)/);
        const frag = document.createDocumentFragment();
        for (const part of parts) {
          if (!part) continue;
          if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(part)); continue; }
          const s = document.createElement('span');
          s.className = 'mw';
          s.textContent = part;
          frag.appendChild(s);
          words.push(s);
        }
        child.replaceWith(frag);
      } else if (child.nodeType === 1) walk(child);
    }
  };
  walk(p);
  p.classList.add('is-split');
  if (reduced) { words.forEach((w) => w.style.setProperty('--w', 1)); return; }
  const N = words.length;
  const last = new Float32Array(N).fill(-1);
  scrollTasks.add(() => {
    const prog = progressOf(p, 0.85, 0.35);
    const head = prog * (N + 6) - 3;
    for (let i = 0; i < N; i++) {
      const v = clamp((head - i) / 4);
      const q = Math.round(v * 50) / 50;
      if (q !== last[i]) { last[i] = q; words[i].style.setProperty('--w', q); }
    }
  });
}

/* ---------- Marquee an Scroll-Tempo koppeln ---------- */
function initMarquee() {
  const track = $('.marquee__track');
  if (!track || reduced || !track.getAnimations) return;
  let lastY = window.scrollY, rate = 1;
  tasks.add((now, dt) => {
    const y = window.scrollY;
    const v = Math.abs(y - lastY) / Math.max(dt, 0.001);
    lastY = y;
    const target = 1 + Math.min(4, v / 600);
    rate = lerp(rate, target, target > rate ? 0.2 : 0.05);
    const anims = track.getAnimations();
    for (const a of anims) a.playbackRate = rate;
  });
}

/* ---------- Leistungskarten: Tilt + Licht ---------- */
function initTilt() {
  if (!finePointer || reduced) return;
  $$('.service').forEach((card) => {
    let raf = 0;
    card.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      const r = card.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        card.style.setProperty('--mx', (x * 100).toFixed(1) + '%');
        card.style.setProperty('--my', (y * 100).toFixed(1) + '%');
        card.style.transition = 'transform .12s ease-out';
        card.style.transform = `perspective(900px) rotateX(${((0.5 - y) * 12).toFixed(2)}deg) rotateY(${((x - 0.5) * 12).toFixed(2)}deg) translateZ(0)`;
        card.classList.add('is-tilt');
      });
    }, { passive: true });
    card.addEventListener('pointerleave', () => {
      cancelAnimationFrame(raf);
      card.style.transition = 'transform .6s cubic-bezier(.2,.7,.2,1)';
      card.style.transform = '';
      card.classList.remove('is-tilt');
    });
  });
}

/* ---------- Vorher / Nachher ---------- */
function initBA() {
  const ba = $('#vorher-nachher .ba') || $('.ba');
  if (!ba) return;
  const range = $('input.ba__range', ba);
  const handle = $('.ba__handle', ba);
  const set = (v) => {
    v = clamp(v, 0, 100);
    ba.style.setProperty('--pos', v.toFixed(2) + '%');
    if (range && +range.value !== Math.round(v)) range.value = String(Math.round(v));
  };
  if (range) {
    range.addEventListener('input', () => set(+range.value), { passive: true });
    set(+range.value || 50);
  }
  let drag = false;
  const fromEvent = (e) => { const r = ba.getBoundingClientRect(); set(((e.clientX - r.left) / r.width) * 100); };
  const start = (e) => {
    if (!handle || (e.target !== handle && !handle.contains(e.target))) return;
    drag = true; ba.classList.add('is-dragging');
    try { ba.setPointerCapture(e.pointerId); } catch (_) { /* egal */ }
    fromEvent(e);
  };
  ba.addEventListener('pointerdown', start);
  ba.addEventListener('pointermove', (e) => { if (drag) fromEvent(e); }, { passive: true });
  const stop = () => { drag = false; ba.classList.remove('is-dragging'); };
  ba.addEventListener('pointerup', stop);
  ba.addEventListener('pointercancel', stop);

  // kleiner Hinweis-Schwenk beim ersten Sichtbarwerden
  if (!reduced && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver((en) => {
      if (!en[0].isIntersecting) return;
      io.disconnect();
      const t0 = performance.now();
      const step = (now) => {
        if (drag) { tasks.delete(step); return; }
        const t = clamp((now - t0) / 1600);
        set(50 + Math.sin(t * Math.PI * 2) * 14 * (1 - t));
        if (t >= 1) tasks.delete(step);
      };
      tasks.add(step);
    }, { threshold: 0.6 });
    io.observe(ba);
  }
}

/* ---------- Ablauf ---------- */
function initSteps() {
  const steps = $('#ablauf .steps') || $('.steps');
  if (!steps) return;
  const items = $$('.step', steps);
  scrollTasks.add(() => {
    const p = reduced ? 1 : progressOf(steps, 0.8, 0.45);
    steps.style.setProperty('--p', p.toFixed(4));
    items.forEach((s, i) => s.classList.toggle('is-active', p >= (i + 0.15) / items.length || p >= 0.999));
  });
}

/* ---------- Preisrechner ---------- */
// Unverbindliche Richtwerte (CHF, exkl. MWST), angelehnt an übliche Ansätze in der Ostschweiz.
const CALC = {
  unterhalt: { label: 'Unterhaltsreinigung', kind: 'hourly', m2PerHour: [45, 35], rate: [45, 55], minHours: 2, recurring: true },
  buero:     { label: 'Büro- & Praxisreinigung', kind: 'hourly', m2PerHour: [75, 60], rate: [48, 58], minHours: 2, recurring: true },
  umzug:     { label: 'Umzugsreinigung mit Abnahmegarantie', kind: 'm2', perM2: [6.5, 9.5], min: [490, 590] },
  fenster:   { label: 'Fenster- & Rahmenreinigung', kind: 'm2', perM2: [2.4, 3.4], min: [180, 230] },
  grund:     { label: 'Grundreinigung', kind: 'm2', perM2: [6.0, 8.5], min: [390, 480] },
  bau:       { label: 'Baureinigung', kind: 'm2', perM2: [4.5, 7.0], min: [450, 560] },
};
const FREQ = {
  once: { label: 'einmalig', f: 1 },
  weekly: { label: 'wöchentlich', f: 0.88 },
  biweekly: { label: 'alle 2 Wochen', f: 0.93 },
  monthly: { label: 'monatlich', f: 1 },
};
const EXTRAS = {
  fenster: { label: 'Fenster', perM2: [1.7, 2.5], min: [120, 160] },
  balkon: { label: 'Balkon / Sitzplatz', fix: [60, 90] },
  backofen: { label: 'Backofen', fix: [60, 85] },
  kuehlschrank: { label: 'Kühlschrank', fix: [35, 50] },
  teppich: { label: 'Teppich', fix: [90, 140] },
};
const round10 = (v) => Math.round(v / 10) * 10;
const chf = (v) => "CHF " + fmtNum(round10(v), 0);

export function estimate({ type, area, freq, extras }) {
  const t = CALC[type] || CALC.unterhalt;
  let lo, hi;
  if (t.kind === 'hourly') {
    const hLo = Math.max(t.minHours, area / t.m2PerHour[0]);
    const hHi = Math.max(t.minHours, area / t.m2PerHour[1]);
    lo = hLo * t.rate[0]; hi = hHi * t.rate[1];
    const f = (FREQ[freq] || FREQ.once).f;
    lo *= f; hi *= f;
  } else {
    lo = Math.max(t.min[0], area * t.perM2[0]);
    hi = Math.max(t.min[1], area * t.perM2[1]);
  }
  for (const x of extras) {
    if (x === 'fenster' && type === 'fenster') continue;
    const e = EXTRAS[x];
    if (!e) continue;
    if (e.perM2) { lo += Math.max(e.min[0], area * e.perM2[0]); hi += Math.max(e.min[1], area * e.perM2[1]); }
    else { lo += e.fix[0]; hi += e.fix[1]; }
  }
  lo = round10(lo); hi = Math.max(lo + 30, round10(hi));
  return { lo, hi, recurring: !!t.recurring, label: t.label };
}

function initCalc() {
  const form = $('form.calc');
  if (!form) return;
  const out = $('.calc__result', form);
  const note = $('.calc__note', form);
  const areaOut = $('.calc__area-out', form);
  const cta = $('a.calc__cta', form);
  const typeSel = form.elements.type;
  const areaIn = form.elements.area;
  let shown = null, anim = null;

  const read = () => ({
    type: typeSel ? typeSel.value : 'unterhalt',
    area: areaIn ? +areaIn.value : 100,
    freq: (form.querySelector('input[name=freq]:checked') || {}).value || 'once',
    extras: $$('input[name=extra]:checked', form).map((c) => c.value),
  });

  const paint = (lo, hi) => { if (out) out.textContent = `${chf(lo)} – ${fmtNum(round10(hi), 0)}`; };

  function update() {
    const v = read();
    const r = estimate(v);
    if (areaOut) areaOut.textContent = v.area + ' m²';
    if (areaIn) areaIn.style.setProperty('--fill', ((v.area - (+areaIn.min || 20)) / ((+areaIn.max || 400) - (+areaIn.min || 20)) * 100).toFixed(1) + '%');
    // Häufigkeit nur bei wiederkehrenden Leistungen relevant
    $$('input[name=freq]', form).forEach((i) => { const l = i.closest('label'); if (l) l.classList.toggle('is-muted', !r.recurring && i.value !== 'once'); });

    const per = r.recurring && v.freq !== 'once' ? ' pro Einsatz' : '';
    if (note) {
      let txt = 'Unverbindlicher Richtwert' + per + ', inkl. Material, exkl. MWST. ';
      if (v.type === 'umzug') txt += 'Pauschal nach Fläche, inkl. Abnahmegarantie. ';
      else if (r.recurring) txt += 'Basis ca. CHF 45–55 pro Stunde' + (v.freq === 'weekly' || v.freq === 'biweekly' ? ', mit Rabatt für regelmässige Einsätze' : '') + '. ';
      else txt += 'Pauschal nach Fläche. ';
      if (!r.recurring && v.freq !== 'once') txt += 'Diese Leistung rechnen wir pro Einsatz. ';
      txt += 'Exakte Fixpreis-Offerte nach Besichtigung.';
      note.textContent = txt;
    }
    if (cta) {
      const fl = FREQ[v.freq] ? FREQ[v.freq].label : '';
      const ex = v.extras.map((x) => (EXTRAS[x] || {}).label).filter(Boolean);
      const subject = `Offertanfrage ${r.label}, ${v.area} m²`;
      const body = [
        'Guten Tag',
        '',
        'Ich interessiere mich für folgende Reinigung:',
        '',
        `Leistung: ${r.label}`,
        `Fläche: ca. ${v.area} m²`,
        r.recurring ? `Häufigkeit: ${fl}` : null,
        `Zusätze: ${ex.length ? ex.join(', ') : 'keine'}`,
        `Richtwert laut Website: ${chf(r.lo)} – ${fmtNum(r.hi, 0)}${per}`,
        '',
        'Ort / Adresse:',
        'Wunschtermin:',
        'Telefon:',
        '',
        'Freundliche Grüsse',
      ].filter((x) => x !== null).join('\n');
      cta.href = `mailto:info@swissclean-rheintal.ch?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    }

    if (!shown || reduced) { shown = { lo: r.lo, hi: r.hi }; paint(r.lo, r.hi); return; }
    const from = { ...shown }, t0 = performance.now();
    if (anim) tasks.delete(anim);
    anim = (now) => {
      const t = clamp((now - t0) / 480);
      const e = 1 - Math.pow(1 - t, 3);
      shown = { lo: lerp(from.lo, r.lo, e), hi: lerp(from.hi, r.hi, e) };
      paint(shown.lo, shown.hi);
      if (t >= 1) { tasks.delete(anim); anim = null; shown = { lo: r.lo, hi: r.hi }; paint(r.lo, r.hi); }
    };
    tasks.add(anim);
    if (out) { out.classList.remove('is-bump'); void out.offsetWidth; out.classList.add('is-bump'); }
  }
  form.addEventListener('input', update);
  form.addEventListener('change', update);
  form.addEventListener('submit', (e) => e.preventDefault());
  update();
}

/* ---------- Region ---------- */
function initRegion() {
  const svg = $('#region .region__map') || $('.region__map');
  if (!svg) return;
  const river = $('.region__river', svg);
  const towns = $$('g.town', svg);
  let len = 0;
  if (river && river.getTotalLength) {
    try { len = river.getTotalLength(); } catch (_) { len = 0; }
  }
  if (river && len) {
    river.style.strokeDasharray = `${len} ${len}`;
    river.style.strokeDashoffset = String(len);
  }
  // Orte in Flussrichtung (Süd → Nord) aufleuchten lassen
  const ys = towns.map((g) => {
    const m = /translate\(\s*[-\d.]+[\s,]+([-\d.]+)/.exec(g.getAttribute('transform') || '');
    return m ? +m[1] : 0;
  });
  const maxY = Math.max(1, ...ys);
  svg.classList.add('is-fx');
  scrollTasks.add(() => {
    const p = reduced ? 1 : progressOf(svg, 0.9, 0.35);
    if (river && len) river.style.strokeDashoffset = String(len * (1 - p));
    towns.forEach((g, i) => { const on = p >= 1 - ys[i] / maxY - 0.02 || p >= 0.995; g.classList.toggle('is-lit', on); g.classList.toggle('is-on', on); });
  });
}

/* ---------- FAQ ---------- */
function initFaq() {
  $$('#faq details, .faq details').forEach((d) => {
    const sum = $('summary', d);
    if (!sum) return;
    sum.addEventListener('click', (e) => {
      if (reduced || !d.animate) return;
      e.preventDefault();
      if (d.dataset.anim) return;
      const startH = d.offsetHeight;
      const opening = !d.open;
      d.dataset.anim = '1';
      if (opening) d.open = true;
      const endH = opening ? d.scrollHeight : sum.offsetHeight + (parseFloat(getComputedStyle(d).paddingTop) + parseFloat(getComputedStyle(d).paddingBottom) || 0);
      d.style.overflow = 'hidden';
      d.classList.toggle('is-opening', opening);
      const a = d.animate({ height: [startH + 'px', (opening ? d.offsetHeight : endH) + 'px'] }, { duration: 420, easing: 'cubic-bezier(.2,.7,.2,1)' });
      a.onfinish = () => {
        if (!opening) d.open = false;
        d.style.overflow = '';
        d.classList.remove('is-opening');
        delete d.dataset.anim;
      };
    });
  });
}

/* ---------- Kontakt ---------- */
function initContact() {
  const form = $('#kontakt form.contact') || $('form.contact');
  if (!form) return;
  const ok = $('.contact__ok', form) || $('.contact__ok');
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = form.elements;
    const val = (n) => (f[n] && f[n].value ? f[n].value.trim() : '');
    let bad = null;
    ['name', 'email'].forEach((n) => {
      const el = f[n];
      if (!el) return;
      const invalid = !val(n) || (n === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val(n)));
      el.toggleAttribute('aria-invalid', invalid);
      const wrap = el.closest('.input'); if (wrap) wrap.classList.toggle('is-invalid', invalid);
      if (invalid && !bad) bad = el;
    });
    if (bad) { bad.focus(); return; }
    const subject = `Anfrage ${val('service') || 'Reinigung'} – ${val('name')}`;
    const body = [
      `Name: ${val('name')}`,
      `E-Mail: ${val('email')}`,
      val('phone') ? `Telefon: ${val('phone')}` : null,
      `Leistung: ${val('service')}`,
      '',
      val('message'),
    ].filter((x) => x !== null).join('\n');
    if (ok) { ok.hidden = false; ok.classList.add('is-visible'); }
    form.classList.add('is-sent');
    window.location.href = `mailto:info@swissclean-rheintal.ch?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  });
}

/* ---------- Cursor ---------- */
function initCursor() {
  if (!finePointer || !matchMedia('(hover: hover)').matches) return;
  const cur = document.createElement('div');
  cur.className = 'cursor';
  cur.setAttribute('aria-hidden', 'true');
  cur.innerHTML = '<span class="cursor__ring"></span><span class="cursor__dot"></span>';
  document.body.appendChild(cur);
  const ring = cur.firstChild, dot = cur.lastChild;
  root.classList.add('has-cursor');

  const pool = [];
  if (!reduced) {
    for (let i = 0; i < 14; i++) {
      const b = document.createElement('span');
      b.className = 'cursor__bubble';
      cur.appendChild(b);
      pool.push({ el: b, life: 0, x: 0, y: 0, vx: 0, vy: 0, s: 1 });
    }
  }
  let x = -100, y = -100, rx = -100, ry = -100, shown = false, lastSpawn = 0, px = 0, py = 0, poolHead = 0;
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || (e.clientX === 0 && e.clientY === 0)) return;
    x = e.clientX; y = e.clientY;
    if (!shown) { shown = true; rx = x; ry = y; cur.classList.add('is-on'); }
  }, { passive: true });
  document.addEventListener('pointerleave', () => { shown = false; cur.classList.remove('is-on'); });
  document.documentElement.addEventListener('mouseleave', () => { shown = false; cur.classList.remove('is-on'); });
  window.addEventListener('pointerdown', () => cur.classList.add('is-down'), { passive: true });
  window.addEventListener('pointerup', () => cur.classList.remove('is-down'), { passive: true });

  const HOT = 'a, button, summary, label, select, input[type=range], input[type=checkbox], input[type=radio], .ba__handle, [role=button]';
  document.addEventListener('pointerover', (e) => {
    const t = e.target;
    if (!t.closest) return;
    cur.classList.toggle('is-hot', !!t.closest(HOT));
    cur.classList.toggle('is-text', !!t.closest('input[type=text], input[type=email], input[type=tel], textarea'));
    cur.classList.toggle('is-wipe', !!t.closest('.wipe__canvas'));
    cur.classList.toggle('is-hero', !!t.closest('#hero') && !t.closest(HOT));
  }, { passive: true });

  tasks.add((now, dt) => {
    const k = 1 - Math.pow(0.0005, dt);
    rx = lerp(rx, x, k); ry = lerp(ry, y, k);
    dot.style.transform = `translate(${x}px, ${y}px)`;
    ring.style.transform = `translate(${rx}px, ${ry}px)`;
    if (!pool.length) return;
    const moved = Math.hypot(x - px, y - py);
    if (shown && moved > 14 && now - lastSpawn > 55) {
      const b = pool[poolHead]; poolHead = (poolHead + 1) % pool.length;
      b.life = 1; b.x = x + (Math.random() - 0.5) * 10; b.y = y + 8; b.vx = (Math.random() - 0.5) * 16; b.vy = -18 - Math.random() * 22;
      b.s = 0.4 + Math.random() * 0.8;
      lastSpawn = now; px = x; py = y;
    }
    for (const b of pool) {
      if (b.life <= 0) { if (b.el.style.opacity !== '0') b.el.style.opacity = '0'; continue; }
      b.life -= dt / 1.1;
      b.x += b.vx * dt; b.y += b.vy * dt;
      b.el.style.opacity = String(Math.max(0, b.life) * 0.8);
      b.el.style.transform = `translate(${b.x}px, ${b.y}px) scale(${b.s * (1.2 - b.life * 0.4)})`;
    }
  });
}

/* ---------- Wisch-Test ---------- */
async function initWipe() {
  const sec = $('#wipe');
  if (!sec) return;
  try {
    const mod = await import('./wipe.js');
    const api = mod.createWipe(sec, { reduced });
    if (api) tasks.add((now) => api.update(now));
  } catch (e) { console.warn('[fx] wipe', e); }
}

/* ---------- Start ---------- */
safe('preloader', runPreloader);
safe('heroLines', initHeroLines);
safe('nav', initNav);
safe('reveal', initReveal);
safe('manifest', initManifest);
safe('marquee', initMarquee);
safe('tilt', initTilt);
safe('ba', initBA);
safe('steps', initSteps);
safe('calc', initCalc);
safe('region', initRegion);
safe('faq', initFaq);
safe('contact', initContact);
safe('cursor', initCursor);
initHero();
initWipe();
loaded.then(() => document.body.classList.add('hero-in'));
