# SchnittWundeR – Plattenzuschnitt Optimierer

Kostenloser Zuschnitt-Optimierer für Plattenwerkstoffe (Spanplatte, MDF, Multiplex …) im Browser – ohne Limit. Mit Konto werden Projekte in der Cloud gespeichert, ohne Konto lässt sich das Tool im Demo-Modus ausprobieren (`app.html?demo=1`, Speichern nur im Browser).

## Seiten
- `index.html` – Startseite (Landing Page)
- `login.html` – Anmelden, Registrieren, Passwort vergessen (Supabase Auth)
- `app.html` – das Zuschnitt-Tool; angemeldet werden Projekte in Supabase gespeichert, mit `?demo=1` geht es auch ohne Konto
- `admin.html` – Admin-Bereich (nur für Konten in `public.admins`): Übersicht über Konten/Projekte, Zahlungsanbieter (Stripe, SumUp, 2Checkout, PayPal) mit Schlüsseln, Preise & Gratiszeit
- `theme.js` – Hell/Dunkel-Modus (Automatisch/Hell/Dunkel, wird im Browser gemerkt)
- `supabase/admin.sql` – Tabellen und Funktionen für den Admin-Bereich; `supabase/functions/checkout` und `stripe-webhook` – Bezahlung mit Stripe
- `bauplaene.html` – Bauplan-Shop (Werkbank, Regal, Hochbeet, Schuhschrank, je 5 € über SumUp) mit 3D-Ansicht zum Drehen und Zerlegen (Three.js). Die PDFs liegen nur verschlüsselt unter `bauplaene/*.bin`; die Edge Function `supabase/functions/bauplan` entschlüsselt sie nach dem Kauf (Schlüssel in `schluessel.ts`, nicht im Repo). Käufe stehen in `public.zahlungen`. Verkauf für alle erst mit `app_config.shop_offen = true`.
- `impressum.html`, `datenschutz.html` – Pflichtseiten (gelb markierte Platzhalter vor dem Veröffentlichen ausfüllen)
- `fonts.css`, `fonts/` – Schriften Inter und Barlow lokal (kein Google Fonts, wegen DSGVO)
- `favicon.svg` – Symbol im Browser-Tab
- `sw.js`, `manifest.webmanifest`, `icon-*.png` – Offline-App (installierbar)
- `supa.js` – Supabase-Adresse und öffentlicher Schlüssel (Daten sind per Row Level Security geschützt)
- `supabase/konto.sql`, `supabase/sicherheit.sql` – Datenbank-Setup und Sicherheits-Härtung (Größenlimits, Profilbild-Prüfung, minimale Rechte)

## Sicherheit
- Alles, was von außen geladen wird (Teilen-Link, Projektdatei, Cloud), wird beim Laden auf erlaubte Felder und Typen bereinigt; Ausgaben werden HTML-escaped.
- G-Code-Kommentare werden von Zeilenumbrüchen/Steuerzeichen befreit, damit Teilenamen keine Maschinenbefehle einschleusen können. CSV-Exporte entschärfen Excel-Formeln.
- CDN-Bibliotheken sind auf feste Versionen gepinnt und per Subresource Integrity geprüft; jede Seite hat eine Content-Security-Policy.
- Bei einem Bibliotheks-Update: Version **und** `integrity`-Hash in den HTML-Dateien und in `sw.js` anpassen, `VER` in `sw.js` hochzählen.

## Funktionen
- **Offline-App (PWA)**: lässt sich auf Handy/PC installieren („Installieren“ oben oder im Browser-Menü „Zum Startbildschirm“) und läuft auch ohne Internet in der Werkstatt (`sw.js`, `manifest.webmanifest`). Offline wird lokal gespeichert, wieder online geht es in die Cloud.
- **Etiketten scannen & abhaken**: unter „Fortschritt“ (oder oben „Scannen“) den QR-Code auf dem Etikett mit der Handykamera scannen – das Teil wird abgehakt und im Schnittplan grün markiert. Ohne Kamera: Nr. eintippen oder in der Liste abhaken. Bei gespeicherten Projekten wird der Stand automatisch in die Cloud übernommen, so sieht man ihn auf jedem Gerät.
- **Korpus-Generator** (oben „Korpus“ oder „+ Korpus“ bei den Teilen): Breite, Höhe, Tiefe eingeben – Seiten, Boden, Deckel/Traversen, Fachböden, Rückwand (eingenutet/aufgesetzt), Türen oder Schubkastenfronten und Sockelblende werden mit Kanten automatisch als Teile angelegt.
- **Assistent** (öffnet sich nach dem Anmelden, oder oben über „Assistent“): fragt Schritt für Schritt Auftrag, Platten, Bekantung, Teile und Optimierung ab und erzeugt am Ende Schnittplan und Schnittliste (PDF/CSV); mit Auftragsnamen wird das Projekt automatisch gespeichert
- **▶ Play-Button**: berechnet den Schnittplan; nach Änderungen erscheint „Schnittplan veraltet“
- **Optionen** wie bei Cut List Optimizer: Schnittfuge, Alles auf eine Platte, Etiketten, Materialien, Kantenanleimung, Maserungsrichtung
- **Plan bearbeiten** (Schloss): Teile ziehen (mit Einrasten), drehen, entfernen, wieder einsetzen
- Werkzeugleiste: Zoom, Schrift größer/kleiner, Farben, Maße, Nummern, Ansicht drehen
- **Übersicht** (Gesamt / Einstellungen) und **Schnittfolge** mit geführtem Zuschnitt Schritt für Schritt
- **Teileliste** und **Zuschnittliste**, alles auch als PDF („Listen als PDF“)
- Etiketten mit Kanten-Skizze (farbige Kanten, Maserungspfeil)
- Teile an/aus, Länge ⇄ Breite tauschen, „Für alle Teile“: Kanten, Bezeichnung, Material
- Einstellungen-Fenster: Sprache (Deutsch/English/Bosanski), Einheiten (mm/cm/Zoll), Reihenfolge der Maße, Nachkommastellen, gleiche Platten stapeln, Optimierungspriorität, Schnittrichtung, minimales Besäummaß, Randbeschnitt pro Seite
- Projekte speichern/laden, als Datei sichern und öffnen (.json)
- Teile aus Excel einfügen oder als .csv öffnen, Schnittliste als CSV exportieren
- **CNC-Export** (`cnc-export.js`, `cnc-export-ui.js`): Schnittplan als G-Code (GRBL, Mach3/4, LinuxCNC, UCCNC, Fanuc/ISO, Haas – mit Fräserkorrektur, Zustellung, Haltestegen, Rampe), DXF R12 (Homag/Weeke woodWOP, Biesse, SCM, Felder, Holz-Her, VCarve/Aspire, Fusion 360, Alphacam, EstlCAM), SVG (Carbide Create, Easel, Laser) und CSV-Teileliste mit Koordinaten (Cut Rite, Ardis, OptiCut). Plattenstärke wird aus dem Materialnamen gelesen. G-Code vor dem ersten Lauf immer im Simulator prüfen.
- Mehrere Materialien (Teil → Material), unbegrenztes Lager (Stk leer)
- Kanten pro Teil (L1/L2/B1/B2) als gestrichelte Linie, Kantendicke abziehen, lfm-Summe
- Erster Schnitt längs/quer/automatisch, Ziel wenig Verschnitt oder wenig Schnitte
- Kosten (€/Platte, €/lfm Kante), Anzahl Schnitte und Schnittlänge
- Reststücke anzeigen und ins Lager übernehmen
- Maßketten rundum an jeder Platte, Schnittplan als PDF (A4 quer) und Drucken
- Teileliste mit Bezeichnung, Länge, Breite, Stückzahl und „drehen erlaubt“ (Maserung)
- Mehrere Plattenformate auf Lager mit Stückzahl
- Sägeblattstärke und Besäumen je Kante einstellbar
- Guillotine-Optimierung (nur durchgehende Schnitte, wie an der Formatkreissäge)
- Maßstäblicher Schnittplan pro Platte mit Teilenummern, Verschnitt in %
- Schnittliste zum Kopieren
- **Etiketten als PDF mit QR-Code** und allen Infos im Klartext (Teil, Maß, Material, Nr., Platte, Maserung, Auftrag, Datum)
  - A4: 70 × 37 mm (24/Blatt), 105 × 48 mm (12/Blatt), 70 × 42,3 mm (21/Blatt)
  - Etikettendrucker: 100 × 50 mm, 62 × 29 mm

Eingaben werden lokal im Browser gespeichert (localStorage).

## Öffnen
Über GitHub Pages (wenn für dieses Repo aktiv):
`https://nediaw14-oss.github.io/Zeit/plattenzuschnitt/` (Tool: `…/plattenzuschnitt/app.html`)

Oder `index.html` herunterladen und im Browser öffnen (Internet nötig für die PDF-/QR-Bibliotheken).
