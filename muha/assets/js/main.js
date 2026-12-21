// SPDX-License-Identifier: GPL-3.0-or-later
// Rheinigung – Bewegung und Interaktion der Startseite.
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const num = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '\u2019');
const MAIL = ($('meta[name="kontakt-email"]') || {}).content || '';
const mailto = (subject, body) => `mailto:${MAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

/* ---------- Scroll: ein gemeinsamer Takt ---------- */
const onScroll = new Set();
let ticking = false;
const tick = () => { ticking = false; onScroll.forEach((f) => f()); };
const ask = () => { if (!ticking) { ticking = true; requestAnimationFrame(tick); } };
addEventListener('scroll', ask, { passive: true });
addEventListener('resize', ask);

/* ---------- Kopfzeile ---------- */
function initNav() {
  const b = $('.nav__toggle'), m = $('#menu');
  const set = (o) => { m.classList.toggle('is-open', o); b.setAttribute('aria-expanded', o); b.textContent = o ? 'Schliessen' : 'Menü'; document.body.style.overflow = o ? 'hidden' : ''; };
  b.addEventListener('click', () => set(!m.classList.contains('is-open')));
  m.addEventListener('click', (e) => { if (e.target.closest('a')) set(false); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && m.classList.contains('is-open')) { set(false); b.focus(); } });
  matchMedia('(min-width: 900px)').addEventListener('change', () => set(false));
}

/* ---------- Fensterscheibe ---------- */
async function initHero() {
  const hero = $('.hero'), box = $('.hero__tool'), btn = $('#soap'), hint = $('#soap-hint');
  const fallback = () => { if (!hero.classList.contains('is-live')) hero.classList.add('is-static'); };
  if (still) return fallback();
  const guard = setTimeout(fallback, 6000);
  try {
    const { start } = await import('./hero.js');
    await document.fonts.ready;
    let auto = 0;
    const api = await start(hero, { onReady: () => { clearTimeout(guard); hero.classList.remove('is-static'); }, onDone: () => { box.hidden = false; hint.textContent = ''; } });
    btn.addEventListener('click', () => {
      if (!api.soap()) return;
      hint.textContent = 'Jetzt Sie: über die Scheibe wischen';
      clearTimeout(auto);
      const t0 = performance.now();
      const check = () => {
        const c = api.clean();
        if (c > 0.9) { hint.textContent = 'Blank. So macht man das.'; return; }
        if (c > 0.05) hint.textContent = '';
        else if (performance.now() - t0 > 8000) { hint.textContent = ''; api.auto(); return; }
        auto = setTimeout(check, 700);
      };
      auto = setTimeout(check, 2500);
    });
  } catch (e) { clearTimeout(guard); hero.classList.remove('is-live'); fallback(); }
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
const chf = (v) => "CHF " + num(round10(v));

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
  const form = $('#calc'), sum = $('#sum'), note = $('#calc-note'), cta = $('#calc-cta');
  const { type, area, slide, freq } = form.elements;
  const MIN = 20, MAX = 400;
  let shown = null, raf = 0;
  const paint = (r) => { sum.textContent = `${chf(r.lo)} – ${num(round10(r.hi))}`; };

  function update() {
    const m2 = clamp(Math.round(+area.value) || MIN, MIN, MAX);
    const v = { type: type.value, area: m2, freq: freq.value, extras: $$('input[name=extra]:checked', form).map((c) => c.value) };
    const once = !CALC[v.type].recurring;
    $('.calc__freq', form).classList.toggle('is-off', once);
    if (once) v.freq = 'once';
    const r = estimate(v), per = r.recurring && v.freq !== 'once' ? ' pro Einsatz' : '';
    form.style.setProperty('--fill', ((m2 - MIN) / (MAX - MIN) * 100).toFixed(1) + '%');
    note.textContent = `Unverbindlicher Richtwert${per} inkl. Material, exkl. MWST` + (v.type === 'umzug' ? ', mit Abnahmegarantie' : '') + '. Den festen Preis erhalten Sie nach der kostenlosen Besichtigung.';

    const ex = v.extras.map((x) => EXTRAS[x].label);
    cta.dataset.text = [`Leistung: ${r.label}`, `Fläche: ca. ${m2} m²`, r.recurring ? `Häufigkeit: ${FREQ[v.freq].label}` : null, `Zusätze: ${ex.length ? ex.join(', ') : 'keine'}`, `Richtwert laut Website: ${chf(r.lo)} – ${num(r.hi)}${per}`, '', 'Ort:', 'Wunschtermin:'].filter((x) => x !== null).join('\n');
    cta.dataset.service = r.label;

    cancelAnimationFrame(raf);
    if (!shown || still) { shown = r; paint(r); return; }
    const from = { ...shown }, t0 = performance.now();
    (function go(now) {
      const t = clamp((now - t0) / 420), e = 1 - Math.pow(1 - t, 3);
      shown = { lo: from.lo + (r.lo - from.lo) * e, hi: from.hi + (r.hi - from.hi) * e }; paint(t < 1 ? shown : r);
      if (t < 1) raf = requestAnimationFrame(go);
    })(t0);
  }
  slide.addEventListener('input', () => { area.value = slide.value; });
  area.addEventListener('input', () => { if (+area.value >= MIN) slide.value = area.value; });
  area.addEventListener('change', () => { area.value = clamp(Math.round(+area.value) || MIN, MIN, MAX); slide.value = area.value; });
  form.addEventListener('input', update);
  form.addEventListener('change', update);
  form.addEventListener('submit', (e) => e.preventDefault());
  update();

  // «Preis berechnen» bei einer Leistung stellt den Rechner ein
  $$('[data-calc]').forEach((a) => a.addEventListener('click', () => { type.value = a.dataset.calc; update(); }));
  // Angaben ins Kontaktformular übernehmen
  const f = $('#form').elements;
  const pick = (label) => { const o = [...f.service.options].find((x) => label.startsWith(x.text) || x.text.startsWith(label)); if (o) f.service.value = o.value; };
  cta.addEventListener('click', () => { pick(cta.dataset.service); f.message.value = cta.dataset.text; });
  $$('[data-service]:not(#calc-cta)').forEach((a) => a.addEventListener('click', () => pick(a.dataset.service)));
}

/* ---------- Leistungen: das Bild wird mit der Klinge gewechselt ---------- */
function initServices() {
  const rows = $$('.svc'), pics = $$('#pic img'), blade = $('.pic__blade'), pic = $('#pic');
  let cur = 0, anims = [];
  pics.forEach((p) => { p.loading = 'lazy'; });
  function show(i) {
    if (i === cur) return;
    const down = i > cur;
    rows[cur].classList.remove('is-on'); rows[i].classList.add('is-on');
    anims.forEach((a) => a.cancel());
    pics.forEach((p) => p.classList.remove('is-prev', 'is-on'));
    pics[cur].classList.add('is-prev'); pics[i].classList.add('is-on');
    cur = i;
    if (still || !pics[i].animate) return;
    const opt = { duration: 620, easing: 'cubic-bezier(.45,.05,.2,1)' };
    anims = [
      pics[i].animate({ clipPath: down ? ['inset(0 0 100% 0)', 'inset(0)'] : ['inset(100% 0 0 0)', 'inset(0)'] }, opt),
      blade.animate({ transform: down ? ['translateY(0)', `translateY(${pic.clientHeight}px)`] : [`translateY(${pic.clientHeight}px)`, 'translateY(0)'], opacity: [1, 1] }, opt),
    ];
  }
  onScroll.add(() => {
    const line = innerWidth < 900 ? pic.getBoundingClientRect().bottom + 90 : innerHeight * 0.5;
    let best = 0;
    rows.forEach((r, i) => { if (r.getBoundingClientRect().top <= line) best = i; });
    show(best);
  });
}

/* ---------- Vorher / Nachher ---------- */
function initBA() {
  const box = $('#ba'), r = $('input', box);
  const set = (v) => { box.style.setProperty('--pos', v + '%'); };
  let touched = false;
  r.addEventListener('input', () => { touched = true; set(r.value); });
  r.addEventListener('pointerdown', () => { touched = true; });
  if (still) { r.value = 50; return set(50); }
  new IntersectionObserver(([e], o) => {
    if (!e.isIntersecting) return;
    o.disconnect();
    const t0 = performance.now(), from = 100, to = 42;
    (function go(now) {
      if (touched) return;
      const t = clamp((now - t0) / 1500), k = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      const v = from + (to - from) * k; set(v); r.value = v;
      if (t < 1) requestAnimationFrame(go);
    })(t0);
  }, { threshold: 0.45 }).observe(box);
}

/* ---------- Versprechen: Farbe wird aufgezogen ---------- */
function initVow() {
  const v = $('.vow');
  if (still) return;
  v.classList.add('is-fx');
  onScroll.add(() => {
    const top = v.getBoundingClientRect().top, p = clamp((innerHeight * 0.98 - top) / (innerHeight * 0.62));
    v.style.setProperty('--w', (p * 108 - 4).toFixed(2) + '%');
  });
}

/* ---------- Ablauf: eine Bahn über vier Schritte ---------- */
function initLanes() {
  const pane = $('#lanes'), svg = $('svg', pane), band = $('.lanes__band', pane), blade = $('.lanes__blade', pane), lis = $$('li', pane);
  let len = 0, s = 0;
  function build() {
    const W = pane.clientWidth, H = pane.clientHeight; s = H / lis.length;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const r = s / 2, inset = innerWidth < 900 ? 14 : 40, xr = W - s - inset, xl = s + inset;
    let d = `M${-s} ${r}`;
    lis.forEach((_, i) => {
      const y = r + i * s, right = i % 2 === 0, end = i === lis.length - 1;
      d += `H${end ? (right ? W + s : -s) : right ? xr : xl}`;
      if (!end) d += `A${r} ${r} 0 0 ${right ? 1 : 0} ${right ? xr : xl} ${y + s}`;
    });
    [band, blade].forEach((p) => { p.setAttribute('d', d); p.setAttribute('stroke-width', s + 1); });
    len = band.getTotalLength();
    band.style.strokeDasharray = `${len} ${len}`; blade.style.strokeDasharray = `12 ${len * 2}`;
    paint();
  }
  function paint() {
    const r = pane.getBoundingClientRect(), p = still ? 1 : clamp((innerHeight * 0.86 - r.top) / (r.height + innerHeight * 0.22));
    band.style.strokeDashoffset = len * (1 - p); blade.style.strokeDashoffset = -(len * p - 12);
    blade.style.opacity = p > 0.002 && p < 0.999 ? 1 : 0;
  }
  new ResizeObserver(build).observe(pane);
  onScroll.add(paint);
}

/* ---------- Region: der Rhein fliesst durchs Tal ---------- */
function initMap() {
  const map = $('#map'), towns = $$('.town', map), river = $('.map__river', map);
  if (still) return;
  const flow = river.cloneNode(); flow.style.stroke = 'var(--aqua)'; river.after(flow);
  const len = river.getTotalLength(); flow.style.strokeDasharray = `${len} ${len}`;
  const ys = towns.map((g) => +/translate\(\s*[-\d.]+[\s,]+([-\d.]+)/.exec(g.getAttribute('transform'))[1]);
  map.classList.add('is-fx');
  onScroll.add(() => {
    const r = map.getBoundingClientRect(), p = clamp((innerHeight * 0.9 - r.top) / (r.height * 0.95));
    flow.style.strokeDashoffset = len * (1 - p);
    const y = river.getPointAtLength(len * p).y;
    towns.forEach((g, i) => g.classList.toggle('is-lit', ys[i] >= y - 14 || p > 0.985));
  });
}

/* ---------- Kontakt ---------- */
function initForm() {
  const form = $('#form'), f = form.elements, ok = $('.form__ok');
  const bad = (el) => { const v = el.value.trim(); return !v || (el.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)); };
  const mark = (el, on) => { if (on) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid'); $('#e-' + el.name).hidden = !on; };
  [f.name, f.email].forEach((el) => el.addEventListener('input', () => { if (el.hasAttribute('aria-invalid')) mark(el, bad(el)); }));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const wrong = [f.name, f.email].filter((el) => { const b = bad(el); mark(el, b); return b; });
    if (wrong.length) return wrong[0].focus();
    ok.hidden = false;
    location.href = mailto(`Anfrage ${f.service.value} – ${f.name.value.trim()}`, [`Name: ${f.name.value.trim()}`, `E-Mail: ${f.email.value.trim()}`, f.phone.value.trim() ? `Telefon: ${f.phone.value.trim()}` : null, `Leistung: ${f.service.value}`, '', f.message.value.trim()].filter((x) => x !== null).join('\n'));
  });
}

for (const f of [initNav, initCalc, initServices, initBA, initVow, initLanes, initMap, initForm, initHero]) {
  try { Promise.resolve(f()).catch(console.error); } catch (e) { console.error(f.name, e); }
}
tick();
