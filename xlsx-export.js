/* SchnittWundeR – kleiner XLSX-Schreiber ohne Abhängigkeiten.
 * Erzeugt eine formatierte Excel-Datei (Titel, farbiger Kopf, Rahmen,
 * Zebra-Zeilen, Zahlen als Zahlen, feste Kopfzeile, Druck quer auf 1 Seite Breite).
 *
 * XLSXW.build({
 *   sheet: 'Schnittliste', title: '…', subtitle: '…', dec: 0,
 *   cols: [{h:'Nr', w:8, t:'s'|'n'|'c'}, …],      // t: Text, Zahl, zentriert
 *   blocks: [{head:'Platte 1 – …', rows:[[…],[…]]}, …]
 * }) -> Blob
 */
(function (g) {
  'use strict';
  const X = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
  const col = i => { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = (i - m - 1) / 26; } return s; };

  // ---- ZIP (nur "stored", reicht für Excel) ----
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  function zip(files) {
    const enc = new TextEncoder(), parts = [], cen = []; let off = 0;
    for (const [name, text] of files) {
      const nb = enc.encode(name), db = enc.encode(text), c = crc32(db);
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true);
      h.setUint16(8, 0, true); h.setUint16(10, 0, true); h.setUint16(12, 0x21, true);
      h.setUint32(14, c, true); h.setUint32(18, db.length, true); h.setUint32(22, db.length, true);
      h.setUint16(26, nb.length, true); h.setUint16(28, 0, true);
      parts.push(new Uint8Array(h.buffer), nb, db);
      const e = new DataView(new ArrayBuffer(46));
      e.setUint32(0, 0x02014b50, true); e.setUint16(4, 20, true); e.setUint16(6, 20, true); e.setUint16(8, 0x0800, true);
      e.setUint16(10, 0, true); e.setUint16(12, 0, true); e.setUint16(14, 0x21, true);
      e.setUint32(16, c, true); e.setUint32(20, db.length, true); e.setUint32(24, db.length, true);
      e.setUint16(28, nb.length, true); e.setUint32(42, off, true);
      cen.push(new Uint8Array(e.buffer), nb);
      off += 30 + nb.length + db.length;
    }
    const cs = cen.reduce((s, a) => s + a.length, 0), end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, cs, true); end.setUint32(16, off, true);
    return [...parts, ...cen, new Uint8Array(end.buffer)];
  }

  // ---- Styles ----
  // xf: 0 normal, 1 Titel, 2 Untertitel, 3 Kopf, 4 Text, 5 Zahl, 6 zentriert, 7-9 = 4-6 Zebra, 10 Gruppenkopf
  function styles(dec) {
    const nf = dec > 0 ? '#,##0.' + '0'.repeat(Math.min(dec, 4)) : '#,##0';
    const xf = (f, fi, b, n, al) => `<xf numFmtId="${n}" fontId="${f}" fillId="${fi}" borderId="${b}" applyFont="1" applyFill="1" applyBorder="1"${n ? ' applyNumberFormat="1"' : ''}>${al ? '<alignment ' + al + '/>' : ''}</xf>`;
    const cells = [
      xf(0, 0, 0, 0), xf(1, 0, 0, 0, 'vertical="center"'), xf(2, 0, 0, 0),
      xf(3, 2, 1, 0, 'horizontal="center" vertical="center" wrapText="1"'),
      xf(0, 0, 1, 0, 'vertical="center" indent="1"'), xf(0, 0, 1, 164, 'horizontal="right" vertical="center" indent="1"'), xf(0, 0, 1, 0, 'horizontal="center" vertical="center"'),
      xf(0, 3, 1, 0, 'vertical="center" indent="1"'), xf(0, 3, 1, 164, 'horizontal="right" vertical="center" indent="1"'), xf(0, 3, 1, 0, 'horizontal="center" vertical="center"'),
      xf(4, 4, 1, 0, 'vertical="center" indent="1"')
    ];
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="1"><numFmt numFmtId="164" formatCode="${X(nf)}"/></numFmts>
<fonts count="5">
<font><sz val="11"/><color rgb="FF1F2328"/><name val="Calibri"/><family val="2"/></font>
<font><b/><sz val="16"/><color rgb="FF1F4E79"/><name val="Calibri"/><family val="2"/></font>
<font><i/><sz val="10"/><color rgb="FF6E7781"/><name val="Calibri"/><family val="2"/></font>
<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font>
<font><b/><sz val="11"/><color rgb="FF1F4E79"/><name val="Calibri"/><family val="2"/></font>
</fonts>
<fills count="5">
<fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF1F4E79"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFF3F7FB"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFDDEBF7"/><bgColor indexed="64"/></patternFill></fill>
</fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>
<border><left style="thin"><color rgb="FFC9D3DD"/></left><right style="thin"><color rgb="FFC9D3DD"/></right><top style="thin"><color rgb="FFC9D3DD"/></top><bottom style="thin"><color rgb="FFC9D3DD"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="${cells.length}">${cells.join('')}</cellXfs>
<cellStyles count="1"><cellStyle name="Standard" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;
  }

  function sheetXml(o) {
    const C = o.cols, n = C.length, last = col(n - 1), rows = [], merges = [];
    let r = 0;
    const cell = (c, v, s, kind) => {
      const ref = col(c) + r;
      if (v === '' || v == null) return `<c r="${ref}" s="${s}"/>`;
      if (kind === 'n' && typeof v === 'number' && isFinite(v)) return `<c r="${ref}" s="${s}"><v>${v}</v></c>`;
      return `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${X(v)}</t></is></c>`;
    };
    const row = (cells, ht) => rows.push(`<row r="${r}"${ht ? ` ht="${ht}" customHeight="1"` : ''}>${cells}</row>`);
    r++; row(cell(0, o.title, 1), 26); merges.push(`A${r}:${last}${r}`);
    if (o.subtitle) { r++; row(cell(0, o.subtitle, 2)); merges.push(`A${r}:${last}${r}`); }
    r++; row('', 8);
    r++; const hr = r; row(C.map((c, i) => cell(i, c.h, 3)).join(''), 32);
    for (const b of o.blocks) {
      if (b.head) { r++; row(C.map((c, i) => cell(i, i ? '' : b.head, 10)).join(''), 20); merges.push(`A${r}:${last}${r}`); }
      b.rows.forEach((v, k) => {
        r++; const z = k % 2 ? 3 : 0;
        row(C.map((c, i) => cell(i, v[i], (c.t === 'n' ? 5 : c.t === 'c' ? 6 : 4) + z, c.t)).join(''), 18);
      });
    }
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
<sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane ySplit="${hr}" topLeftCell="A${hr + 1}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A${hr + 1}" sqref="A${hr + 1}"/></sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="18"/>
<cols>${C.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.w || 12}" customWidth="1"/>`).join('')}</cols>
<sheetData>${rows.join('')}</sheetData>
<mergeCells count="${merges.length}">${merges.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>
<printOptions horizontalCentered="1"/>
<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>
<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>
<headerFooter><oddFooter>&amp;L${X(o.footer || '')}&amp;RSeite &amp;P / &amp;N</oddFooter></headerFooter>
</worksheet>`;
  }

  function build(o) {
    const name = X(String(o.sheet || 'Tabelle1').replace(/[\\/?*[\]:]/g, ' ').slice(0, 31));
    const files = [
      ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
      ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm.Print_Titles" localSheetId="0">'${name.replace(/'/g, "''")}'!$${o.subtitle ? 4 : 3}:$${o.subtitle ? 4 : 3}</definedName></definedNames></workbook>`],
      ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
      ['xl/styles.xml', styles(+o.dec || 0)],
      ['xl/worksheets/sheet1.xml', sheetXml(o)]
    ];
    return new Blob(zip(files), { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }

  g.XLSXW = { build };
})(typeof window !== 'undefined' ? window : globalThis);
