// SPDX-License-Identifier: GPL-3.0-or-later
/* Swiss Clean – Quadratur-Rechner (Preise pro m²)
 * Eigenständig, keine Abhängigkeiten. */
(function () {
  'use strict';

  /* =====================================================================
   * PREISE – hier anpassen
   * ---------------------------------------------------------------------
   * Alle Beträge in CHF, exkl. MWST, inkl. Material.
   * rates[objekt][reinigung] = [von, bis] CHF pro m² und Einsatz.
   * Fehlt ein Eintrag, ist die Kombination im Rechner nicht wählbar.
   * Baureinigung hat drei Stufen (grob / fein / end) mit eigenen Tarifen.
   * speed = Leistung in m² pro Person und Stunde (für die Einsatzdauer).
   * staffel = Mengenrabatt: Fläche ab "ab" m² wird mit Faktor "f" berechnet
   *           (stufenweise, d. h. nur der Anteil über der Grenze).
   * ===================================================================== */
  var PRICES = {
    minOrder: 150,            // Mindestauftrag einmalige Einsätze
    minOrderMove: 450,        // Mindestauftrag Umzugs-/Endreinigung
    minVisitRecurring: 60,    // Minimum pro Einsatz bei regelmässiger Unterhaltsreinigung
    minSpread: 0.15,          // Spanne, wenn ein Minimum greift (+15 %)

    rates: {
      wohnung:   { unterhalt: [2.40, 3.20], grund: [5.50, 8.00], umzug: [7.00, 9.50],  fenster: [3.00, 5.00] },
      haus:      { unterhalt: [2.60, 3.40], grund: [6.00, 8.50], umzug: [7.50, 10.00], fenster: [3.50, 5.00] },
      buero:     { unterhalt: [2.20, 3.00], grund: [5.00, 7.50],                       fenster: [3.00, 4.50] },
      gewerbe:   { unterhalt: [2.40, 3.20], grund: [5.50, 8.00],                       fenster: [3.00, 4.50] },
      industrie: { unterhalt: [0.60, 1.40], grund: [2.20, 4.00],                       fenster: [1.20, 2.20] },
      neubau:    { bau: { grob: [4.00, 5.00], fein: [6.00, 7.50], end: [7.50, 9.00] }, fenster: [3.50, 5.50] }
    },

    speed: {                  // m² pro Person und Stunde
      unterhalt: 110, grund: 13, umzug: 10, fenster: 20,
      bau: { grob: 40, fein: 18, end: 14 },
      industrie: { unterhalt: 450, grund: 90, fenster: 110 }
    },

    staffel: {
      // Unterhalts- und Fensterreinigung: grosse Flächen werden deutlich günstiger pro m²
      standard:  [{ ab: 0, f: 1 }, { ab: 200, f: 0.85 }, { ab: 1000, f: 0.65 }, { ab: 3000, f: 0.45 }],
      // Grund-, Umzugs- und Baureinigung: personalintensiv, daher nur milder Rabatt
      intensiv:  [{ ab: 0, f: 1 }, { ab: 500, f: 0.92 }, { ab: 2000, f: 0.85 }],
      // Industriehallen und Lager (Maschinenreinigung)
      industrie: [{ ab: 0, f: 1 }, { ab: 1000, f: 0.85 }, { ab: 5000, f: 0.70 }]
    },

    // Häufigkeit (nur Unterhaltsreinigung): Rabatt und Einsätze pro Monat
    freq: {
      once:     { label: 'Einmalig',    short: 'einmalig',    disc: 0,    perMonth: 0 },
      monthly:  { label: 'Monatlich',   short: 'monatlich',   disc: 0.05, perMonth: 1 },
      biweekly: { label: '14-täglich',  short: '14-täglich',  disc: 0.10, perMonth: 2.17 },
      weekly:   { label: 'Wöchentlich', short: 'wöchentlich', disc: 0.15, perMonth: 4.33 }
    },

    // Zuschläge (werden multipliziert)
    extras: {
      dirty:   { label: 'Starke Verschmutzung', note: 'z. B. nach längerer Pause', pct: 0.20 },
      offhour: { label: 'Wochenende / Abend',   note: 'ausserhalb 7–18 Uhr',        pct: 0.25 },
      express: { label: 'Express innert 48 h',  note: 'Termin garantiert',          pct: 0.15 }
    }
  };
  /* ======================= Ende Preise ================================= */

  var OBJECTS = [
    { id: 'wohnung', img: 's-stairs',   name: 'Wohnung',        sub: 'Mietobjekt',    max: 5000,  icon: 'M4 20V9l8-5 8 5v11M9 20v-6h6v6' },
    { id: 'haus', img: 's-home',      name: 'Einfamilienhaus', sub: 'Eigentum',     max: 5000,  icon: 'M3 11l9-7 9 7M5 9.5V20h14V9.5M10 20v-5h4v5M16 6V3h2v4.5' },
    { id: 'buero', img: 's-office',     name: 'Büro',           sub: 'Praxis',        max: 5000,  icon: 'M5 20V4h14v16M9 8h2M13 8h2M9 12h2M13 12h2M10 20v-4h4v4' },
    { id: 'gewerbe', img: 's-deep',   name: 'Gewerbe',        sub: 'Laden',         max: 5000,  icon: 'M3 9l2-5h14l2 5M4 9v11h16V9M3 9h18M8 20v-6h4v6M14 13h4' },
    { id: 'industrie', img: 's-special', name: 'Industriehalle', sub: 'Lager',         max: 20000, icon: 'M3 20V10l5 3V10l5 3V10l5 3V5h3v15zM7 17h2M12 17h2M17 17h2' },
    { id: 'neubau', img: 's-build',    name: 'Neubau',         sub: 'Baureinigung',  max: 5000,  icon: 'M4 20h16M6 20V8h8v12M14 11h4v9M6 8l4-4 4 4M9 12h2M9 15h2' }
  ];

  var SERVICES = {
    unterhalt: { name: 'Unterhaltsreinigung', hint: 'Regelmässige Reinigung von Böden, Oberflächen, Küche und Sanitär.' },
    grund:     { name: 'Grundreinigung',      hint: 'Intensive Tiefenreinigung inkl. Schränke aussen, Leisten, Türen und Heizkörper.' },
    umzug:     { name: 'Umzugsreinigung',     hint: 'End- und Übergabereinigung mit Abnahmegarantie: Wir sind bei der Wohnungsabgabe dabei und reinigen bei Bedarf kostenlos nach.' },
    fenster:   { name: 'Fensterreinigung',    hint: 'Glas innen und aussen, Rahmen und Fensterbänke. Berechnet auf die Wohn- bzw. Nutzfläche.' },
    bau:       { name: 'Baureinigung',        hint: 'Vom groben Bauschmutz bis zur bezugsbereiten Endreinigung.' }
  };
  var STAGES = { grob: 'Grobreinigung', fein: 'Feinreinigung', end: 'Endreinigung' };
  var CHIPS = [20, 50, 80, 120, 200, 500, 1000];
  var MAIL = 'info@swissclean-rheintal.ch';

  var state = { obj: 'buero', svc: 'unterhalt', stage: 'fein', area: 120, freq: 'weekly', extras: {} };

  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var $ = function (id) { return document.getElementById(id); };

  /* ---------- Format ---------- */
  function thousands(n) {
    return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, "'");
  }
  function chf(n) { return thousands(n); }
  function dec(n) { return n.toFixed(2); }
  function roundChf(n) { return n >= 1000 ? Math.round(n / 10) * 10 : Math.round(n / 5) * 5; }
  function halfHours(h) { return Math.max(0.5, Math.round(h * 2) / 2); }
  function hoursText(h) {
    var s = (h % 1 === 0) ? String(h) : String(h).replace('.', ',');
    return s + (h === 1 ? ' Std.' : ' Std.');
  }

  /* ---------- Rechenlogik ---------- */
  function rateFor(obj, svc, stage) {
    var r = PRICES.rates[obj] && PRICES.rates[obj][svc];
    if (!r) return null;
    return svc === 'bau' ? r[stage] : r;
  }

  // effektive Fläche nach Staffel (stufenweise)
  function staffelFor(obj, svc) {
    if (obj === 'industrie') return PRICES.staffel.industrie;
    return (svc === 'unterhalt' || svc === 'fenster') ? PRICES.staffel.standard : PRICES.staffel.intensiv;
  }
  function weightedArea(obj, svc, area) {
    var st = staffelFor(obj, svc);
    var sum = 0;
    for (var i = 0; i < st.length; i++) {
      var from = st[i].ab, to = i + 1 < st.length ? st[i + 1].ab : Infinity;
      if (area > from) sum += (Math.min(area, to) - from) * st[i].f;
    }
    return sum;
  }

  function speedFor(obj, svc, stage) {
    if (obj === 'industrie' && PRICES.speed.industrie[svc]) return PRICES.speed.industrie[svc];
    return svc === 'bau' ? PRICES.speed.bau[stage] : PRICES.speed[svc];
  }

  function calc(s) {
    var rate = rateFor(s.obj, s.svc, s.stage);
    if (!rate) return null;
    var area = s.area;
    var wa = weightedArea(s.obj, s.svc, area);
    var recurring = s.svc === 'unterhalt' && s.freq !== 'once';
    var f = s.svc === 'unterhalt' ? PRICES.freq[s.freq] : PRICES.freq.once;

    var mult = 1 - f.disc;
    var applied = [];
    Object.keys(PRICES.extras).forEach(function (k) {
      if (s.extras[k]) { mult *= 1 + PRICES.extras[k].pct; applied.push(k); }
    });

    var low = wa * rate[0] * mult;
    var high = wa * rate[1] * mult;

    var min = recurring ? PRICES.minVisitRecurring : (s.svc === 'umzug' ? PRICES.minOrderMove : PRICES.minOrder);
    var minHit = false;
    if (low < min) {
      minHit = true;
      low = min;
      high = Math.max(high, min * (1 + PRICES.minSpread));
    }
    low = roundChf(low);
    high = roundChf(high);

    // Aufwand
    var manHours = area / speedFor(s.obj, s.svc, s.stage);
    if (s.extras.dirty) manHours *= 1.2;
    var people;
    if (manHours <= 3) people = 1;
    else if (manHours <= 9) people = 2;
    else people = Math.min(12, Math.ceil(manHours / 8.5));
    if ((s.svc === 'umzug' || s.svc === 'bau') && manHours > 3) people = Math.max(people, 2);
    var hours = halfHours(Math.max(manHours / people, 0.75));
    var days = hours > 9 ? Math.ceil(hours / 8.5) : 0;

    return {
      low: low, high: high,
      sqmLow: low / area, sqmHigh: high / area,
      hours: hours, days: days, people: people,
      recurring: recurring,
      perMonth: recurring ? f.perMonth : 0,
      monthLow: recurring ? roundChf(low * f.perMonth) : 0,
      monthHigh: recurring ? roundChf(high * f.perMonth) : 0,
      disc: f.disc, minHit: minHit, min: min, extras: applied, staffel: wa < area - 0.5
    };
  }

  /* ---------- Aufbau UI ---------- */
  function svgIcon(d) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + d + '"/></svg>';
  }

  function buildObjects() {
    var html = OBJECTS.map(function (o, i) {
      return '<label class="tile">' +
        '<input type="radio" name="obj" value="' + o.id + '"' + (o.id === state.obj ? ' checked' : '') + '>' +
        '<span class="tile__box">' +
          '<span class="tile__media"><img src="assets/img/' + o.img + '.jpg" srcset="assets/img/' + o.img + '.jpg 1920w, assets/img/' + o.img + '-4k.jpg 3840w" sizes="(min-width: 1040px) 280px, (min-width: 680px) 30vw, 46vw" alt="" loading="lazy" decoding="async" width="1920" height="1280" onerror="this.remove()"></span>' +
          '<span class="tile__no">0' + (i + 1) + '</span>' +
          '<span class="tile__icon">' + svgIcon(o.icon) + '</span>' +
          '<span class="tile__name">' + o.name + '</span>' +
          '<span class="tile__sub">' + o.sub + '</span>' +
        '</span></label>';
    }).join('');
    $('objects').innerHTML = html;
  }

  function buildServices() {
    var avail = Object.keys(PRICES.rates[state.obj]);
    var order = state.obj === 'neubau' ? ['bau', 'fenster'] : ['unterhalt', 'grund', 'umzug', 'fenster', 'bau'];
    if (avail.indexOf(state.svc) < 0) state.svc = avail.indexOf('bau') >= 0 ? 'bau' : order.filter(function (k) { return avail.indexOf(k) >= 0; })[0];
    $('services').innerHTML = order.filter(function (k) { return avail.indexOf(k) >= 0; }).map(function (k) {
      return '<label class="opt"><input type="radio" name="svc" value="' + k + '"' + (k === state.svc ? ' checked' : '') + '>' +
        '<span>' + SERVICES[k].name + (k === 'umzug' ? ' <i>mit Abnahmegarantie</i>' : '') + '</span></label>';
    }).join('');
    $('stage-row').innerHTML = Object.keys(STAGES).map(function (k) {
      return '<label class="opt opt--sm"><input type="radio" name="stage" value="' + k + '"' + (k === state.stage ? ' checked' : '') + '><span>' + STAGES[k] + '</span></label>';
    }).join('');
  }

  function buildChips() {
    $('chips').innerHTML = CHIPS.map(function (c) {
      return '<button type="button" class="chip" data-area="' + c + '">' + thousands(c) + ' m²</button>';
    }).join('');
  }

  function buildFreq() {
    $('freqs').innerHTML = Object.keys(PRICES.freq).map(function (k) {
      var f = PRICES.freq[k];
      return '<label class="opt opt--freq"><input type="radio" name="freq" value="' + k + '"' + (k === state.freq ? ' checked' : '') + '>' +
        '<span><b>' + f.label + '</b><small>' + (f.disc ? '– ' + Math.round(f.disc * 100) + ' %' : 'ohne Rabatt') + '</small></span></label>';
    }).join('');
  }

  function buildExtras() {
    $('extras').innerHTML = Object.keys(PRICES.extras).map(function (k) {
      var e = PRICES.extras[k];
      return '<label class="extra"><input type="checkbox" name="extra" value="' + k + '">' +
        '<span class="extra__box" aria-hidden="true"></span>' +
        '<span class="extra__txt"><b>' + e.label + '</b><small>' + e.note + '</small></span>' +
        '<span class="extra__pct">+' + Math.round(e.pct * 100) + ' %</span></label>';
    }).join('');
  }

  /* ---------- Schieberegler (logarithmisch, damit kleine Flächen fein wählbar sind) ---------- */
  var MIN_AREA = 10;
  function maxArea() { return OBJECTS.filter(function (o) { return o.id === state.obj; })[0].max; }
  function areaToSlider(a) {
    return Math.round(1000 * Math.log(a / MIN_AREA) / Math.log(maxArea() / MIN_AREA));
  }
  function sliderToArea(v) {
    var a = MIN_AREA * Math.pow(maxArea() / MIN_AREA, v / 1000);
    if (a < 100) return Math.round(a);
    if (a < 1000) return Math.round(a / 5) * 5;
    if (a < 5000) return Math.round(a / 10) * 10;
    return Math.round(a / 50) * 50;
  }
  function clampArea(a) {
    a = Math.round(Number(a) || 0);
    return Math.min(maxArea(), Math.max(MIN_AREA, a));
  }
  function syncArea(fromSlider) {
    var r = $('area-range');
    if (!fromSlider) r.value = areaToSlider(state.area);
    r.style.setProperty('--fill', (r.value / 10) + '%');
    if (document.activeElement !== $('area-num')) $('area-num').value = state.area;
    $('area-num').style.width = (Math.max(2, String($('area-num').value).length) + 0.35) + 'ch';
    $('area-num').max = maxArea();
    $('range-max').textContent = thousands(maxArea()) + ' m²';
    Array.prototype.forEach.call($('chips').children, function (c) {
      c.classList.toggle('is-on', Number(c.dataset.area) === state.area);
    });
  }

  /* ---------- Zahlen weich zählen ---------- */
  var anims = {};
  function tween(el, to, fmt) {
    var id = el.id;
    var from = Number(el.dataset.v || 0);
    el.dataset.v = to;
    if (anims[id]) cancelAnimationFrame(anims[id]);
    if (reduce || from === to) { el.textContent = fmt(to); return; }
    var t0 = performance.now(), dur = 650;
    (function step(t) {
      var p = Math.min(1, (t - t0) / dur);
      var e = 1 - Math.pow(1 - p, 4);
      el.textContent = fmt(from + (to - from) * e);
      if (p < 1) anims[id] = requestAnimationFrame(step);
    })(t0);
  }

  /* ---------- Darstellung ---------- */
  function objName(id) { var o = OBJECTS.filter(function (x) { return x.id === id; })[0]; return o.name + ' / ' + o.sub; }
  function svcName(s) { return SERVICES[s.svc].name + (s.svc === 'bau' ? ' (' + STAGES[s.stage] + ')' : ''); }

  function render() {
    var s = state;
    var r = calc(s);
    if (!r) return;

    $('stages').hidden = s.svc !== 'bau';
    $('service-hint').textContent = SERVICES[s.svc].hint;
    var showFreq = s.svc === 'unterhalt';
    $('step-freq').hidden = !showFreq;
    $('extras-no').textContent = showFreq ? '05' : '04';
    $('area-desc').textContent = s.obj === 'industrie' ? 'Hallen- bzw. Lagerfläche (bis 20\'000 m²)' :
      s.svc === 'fenster' ? 'Wohn- bzw. Nutzfläche – wir rechnen die Glasfläche daraus ab' :
      s.obj === 'neubau' ? 'Bruttogeschossfläche des Neubaus' : 'Wohnfläche bzw. zu reinigende Bodenfläche';

    $('res-label').textContent = r.recurring ? 'Richtpreis pro Einsatz' : 'Richtpreis Gesamtauftrag';
    var same = r.low === r.high;
    $('res-dash').hidden = same; $('res-high').hidden = same;
    tween($('res-low'), r.low, chf);
    tween($('res-high'), r.high, chf);
    var result = $('result');
    result.classList.remove('is-pulse'); void result.offsetWidth; if (!reduce) result.classList.add('is-pulse');

    $('res-summary').textContent = objName(s.obj) + ' · ' + svcName(s) + ' · ' + thousands(s.area) + ' m²' +
      (r.recurring ? ' · ' + PRICES.freq[s.freq].short : '');
    $('res-sqm').textContent = 'CHF ' + dec(r.sqmLow) + ' – ' + dec(r.sqmHigh);
    $('res-hours').textContent = r.days ? 'ca. ' + r.days + ' Arbeitstage' : 'ca. ' + hoursText(r.hours);
    $('res-people').textContent = r.people + (r.people === 1 ? ' Person' : ' Personen');
    $('res-month-wrap').hidden = !r.recurring;
    if (r.recurring) $('res-month').textContent = 'CHF ' + chf(r.monthLow) + ' – ' + chf(r.monthHigh);

    var notes = [];
    if (r.disc) notes.push(Math.round(r.disc * 100) + ' % Rabatt für ' + PRICES.freq[s.freq].short + 'e Reinigung eingerechnet');
    if (r.staffel) notes.push('Mengenrabatt für grosse Flächen eingerechnet');
    r.extras.forEach(function (k) { notes.push(PRICES.extras[k].label + ' +' + Math.round(PRICES.extras[k].pct * 100) + ' %'); });
    if (r.minHit) notes.push(r.recurring ? 'Minimum CHF ' + r.min + ' pro Einsatz' : 'Mindestauftrag CHF ' + r.min);
    if (s.svc === 'umzug') notes.push('Abnahmegarantie bei der Wohnungsübergabe');
    $('res-notes').innerHTML = notes.map(function (n) { return '<li>' + n + '</li>'; }).join('');

    var priceTxt = 'CHF ' + chf(r.low) + (same ? '' : ' – ' + chf(r.high));
    $('dock-price').textContent = priceTxt;

    // mailto
    var lines = [
      'Guten Tag',
      '',
      'Ich bitte um eine Fixpreis-Offerte für folgende Reinigung:',
      '',
      'Objektart: ' + objName(s.obj),
      'Reinigungsart: ' + svcName(s),
      'Fläche: ' + thousands(s.area) + ' m²'
    ];
    if (r.recurring || s.svc === 'unterhalt') lines.push('Häufigkeit: ' + PRICES.freq[s.freq].label);
    lines.push('Zuschläge: ' + (r.extras.length ? r.extras.map(function (k) { return PRICES.extras[k].label; }).join(', ') : 'keine'));
    lines.push('Richtpreis laut Rechner: ' + priceTxt + (r.recurring ? ' pro Einsatz (ca. CHF ' + chf(r.monthLow) + ' – ' + chf(r.monthHigh) + ' pro Monat)' : ''));
    lines.push('Geschätzter Aufwand: ' + $('res-hours').textContent + ', ' + $('res-people').textContent);
    lines.push('', 'Adresse des Objekts:', 'Gewünschter Termin:', 'Telefon:', '', 'Freundliche Grüsse');
    var subject = 'Offerte-Anfrage: ' + svcName(s) + ', ' + OBJECTS.filter(function (o) { return o.id === s.obj; })[0].name + ', ' + thousands(s.area) + ' m²';
    var href = 'mailto:' + MAIL + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(lines.join('\n'));
    $('cta').href = href;
    $('cta2').href = href;
  }

  /* ---------- Beispiel (aus derselben Logik) ---------- */
  function buildExample() {
    var ex = { obj: 'buero', svc: 'unterhalt', stage: 'fein', area: 20, freq: 'weekly', extras: {} };
    var r = calc(ex);
    var ex2 = { obj: 'wohnung', svc: 'umzug', stage: 'fein', area: 80, freq: 'once', extras: {} };
    var r2 = calc(ex2);
    function row(title, s, r, extra) {
      return '<div class="ex">' +
        '<p class="ex__q">Beispiel: ' + title + '</p>' +
        '<p class="ex__a"><span class="ex__arrow" aria-hidden="true">&rarr;</span> CHF ' + chf(r.low) + (r.low === r.high ? '' : ' – ' + chf(r.high)) +
        (r.recurring ? ' <small>pro Einsatz</small>' : '') + '</p>' +
        '<p class="ex__d">' + extra + '</p>' +
        '<button type="button" class="ex__load" data-ex=\'' + JSON.stringify(s) + '\'>In den Rechner übernehmen</button>' +
        '</div>';
    }
    $('example').innerHTML =
      row('20 m² Büro, Unterhaltsreinigung wöchentlich', ex, r,
        'Rund CHF ' + chf(r.monthLow) + ' – ' + chf(r.monthHigh) + ' pro Monat bei ' + String(PRICES.freq.weekly.perMonth).replace('.', ',') +
        ' Einsätzen. Bei so kleinen Flächen greift das Minimum von CHF ' + PRICES.minVisitRecurring + ' pro Einsatz; Dauer ca. ' + hoursText(r.hours) + ', ' + r.people + ' Person.') +
      row('80 m² Wohnung, Umzugsreinigung', ex2, r2,
        'Inklusive Abnahmegarantie bei der Wohnungsübergabe. Aufwand ca. ' + (r2.days ? r2.days + ' Arbeitstage' : hoursText(r2.hours)) + ' mit ' + r2.people + ' Personen.');
  }

  /* ---------- Tabelle ---------- */
  function buildTable() {
    var cols = ['unterhalt', 'grund', 'umzug', 'fenster', 'bau'];
    var head = '<thead><tr><th scope="col">Objekt</th>' + cols.map(function (c) {
      return '<th scope="col">' + SERVICES[c].name.replace('reinigung', '&shy;reinigung') + '</th>';
    }).join('') + '</tr></thead>';
    var body = '<tbody>' + OBJECTS.map(function (o) {
      return '<tr><th scope="row">' + o.name + '<small>' + o.sub + '</small></th>' + cols.map(function (c) {
        var r = PRICES.rates[o.id][c];
        if (!r) return '<td class="na" aria-label="nicht angeboten">—</td>';
        if (c === 'bau') {
          return '<td>' + Object.keys(STAGES).map(function (k) {
            return '<span class="stg"><i>' + STAGES[k].replace('reinigung', '') + '</i> ' + dec(r[k][0]) + '–' + dec(r[k][1]) + '</span>';
          }).join('') + '</td>';
        }
        return '<td>' + dec(r[0]) + '–' + dec(r[1]) + '</td>';
      }).join('') + '</tr>';
    }).join('') + '</tbody>';
    $('ptable').innerHTML = '<caption class="sr">Richtpreise in CHF pro m² nach Objektart und Reinigungsart</caption>' + head + body;

    var sd = PRICES.staffel.standard, sv = PRICES.staffel.intensiv, si = PRICES.staffel.industrie;
    function tiers(st) { return st.slice(1).map(function (t) { return 'ab ' + thousands(t.ab) + ' m² – ' + pct(t.f); }).join(', '); }
    function pct(f) { return Math.round((1 - f) * 100) + ' %'; }
    var items = [
      ['Mindestauftrag', 'CHF ' + PRICES.minOrder + ' pro Einsatz, Umzugsreinigung CHF ' + PRICES.minOrderMove + '. Regelmässige Unterhaltsreinigung ab CHF ' + PRICES.minVisitRecurring + ' pro Einsatz.'],
      ['Häufigkeit', 'Monatlich – ' + pct(1 - PRICES.freq.monthly.disc) + ', 14-täglich – ' + pct(1 - PRICES.freq.biweekly.disc) + ', wöchentlich – ' + pct(1 - PRICES.freq.weekly.disc) + ' auf die Unterhaltsreinigung.'],
      ['Mengenrabatt', 'Stufenweise auf den Flächenanteil. Unterhalt und Fenster: ' + tiers(sd) + '. Grund-, Umzugs- und Baureinigung: ' + tiers(sv) + '. Industrie: ' + tiers(si) + '.'],
      ['Zuschläge', Object.keys(PRICES.extras).map(function (k) { return PRICES.extras[k].label + ' +' + Math.round(PRICES.extras[k].pct * 100) + ' %'; }).join(', ') + '.']
    ];
    $('rules').innerHTML = items.map(function (it, i) {
      return '<div class="rule"><span class="rule__no">0' + (i + 1) + '</span><h3>' + it[0] + '</h3><p>' + it[1] + '</p></div>';
    }).join('');
  }

  /* ---------- Events ---------- */
  function bind() {
    var form = $('calc');
    form.addEventListener('change', function (e) {
      var t = e.target;
      if (t.name === 'obj') {
        state.obj = t.value;
        buildServices();
        state.area = clampArea(state.area);
        syncArea(false);
      } else if (t.name === 'svc') state.svc = t.value;
      else if (t.name === 'stage') state.stage = t.value;
      else if (t.name === 'freq') state.freq = t.value;
      else if (t.name === 'extra') state.extras[t.value] = t.checked;
      else return;
      render();
    });
    form.addEventListener('submit', function (e) { e.preventDefault(); });

    var num = $('area-num');
    num.addEventListener('input', function () {
      var v = Number(num.value);
      num.style.width = (Math.max(2, num.value.length) + 0.35) + 'ch';
      if (!v || v < MIN_AREA) return;
      state.area = clampArea(v);
      syncArea(false); render();
    });
    num.addEventListener('blur', function () {
      state.area = clampArea(num.value || state.area);
      num.value = state.area; syncArea(false); render();
    });
    num.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); num.blur(); } });

    var range = $('area-range');
    range.addEventListener('input', function () {
      state.area = sliderToArea(Number(range.value));
      syncArea(true); render();
    });

    $('chips').addEventListener('click', function (e) {
      var b = e.target.closest('.chip');
      if (!b) return;
      state.area = clampArea(Number(b.dataset.area));
      syncArea(false); render();
    });

    $('example').addEventListener('click', function (e) {
      var b = e.target.closest('.ex__load');
      if (!b) return;
      var s = JSON.parse(b.dataset.ex);
      state.obj = s.obj; state.svc = s.svc; state.stage = s.stage; state.area = s.area; state.freq = s.freq; state.extras = {};
      applyStateToForm();
      $('rechner').scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    });

    // Mobiles Preis-Dock: sichtbar, solange das Ergebnis nicht im Bild ist
    if ('IntersectionObserver' in window) {
      var dock = $('dock'), inCalc = false, resVisible = false;
      var upd = function () { dock.classList.toggle('is-on', inCalc && !resVisible); };
      new IntersectionObserver(function (en) { resVisible = en[0].isIntersecting; upd(); }, { threshold: 0.15 }).observe($('result'));
      new IntersectionObserver(function (en) { inCalc = en[0].isIntersecting; upd(); }, { threshold: 0 }).observe($('calc'));
    }

    // feiner Lichtpunkt auf Kacheln (nur Feinzeiger)
    if (!reduce && window.matchMedia('(pointer: fine)').matches) {
      $('objects').addEventListener('pointermove', function (e) {
        var t = e.target.closest('.tile__box');
        if (!t) return;
        var b = t.getBoundingClientRect();
        t.style.setProperty('--mx', ((e.clientX - b.left) / b.width * 100) + '%');
        t.style.setProperty('--my', ((e.clientY - b.top) / b.height * 100) + '%');
      });
    }
  }

  function applyStateToForm() {
    buildObjects(); buildServices(); buildFreq(); buildExtras();
    syncArea(false); render();
  }

  function init() {
    buildObjects(); buildServices(); buildChips(); buildFreq(); buildExtras();
    buildExample(); buildTable();
    syncArea(false);
    bind();
    render();
    $('year').textContent = new Date().getFullYear();
  }

  // für Tests/Kunde: Rechenlogik von aussen prüfbar
  window.SwissCleanPreise = { PRICES: PRICES, calc: calc };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
