// js/label-pdf.js – Versand-Labels als PDF für die Bestellübersicht (bestellungen.html)
// Ein Label = halbe A4-Seite (quer geteilt). Mehrere Labels: zwei pro Seite, mit Schnittlinie.
// Das PDF wird hier ohne Bibliothek gebaut: Standardschrift Helvetica (in jedem PDF-Viewer vorhanden),
// Text in WinAnsi-Kodierung, damit Umlaute und ß stimmen.
//
// Verwendung: handheldtLabels.pdf([{ empfaenger: ["Name", "Straße 1", "12345 Ort"], versandart, inland, nummer, inhalt }])
// versandart z. B. "Großbrief" (ohne Preis)
// -> Blob (application/pdf)

(function () {
  // Absender (wie im Impressum)
  const ABSENDER = ["handheldt", "Elisa Heldt", "Bismarckstraße 18", "79331 Teningen"];

  const A4_W = 595.28;
  const A4_H = 841.89;
  const HALF = A4_H / 2;

  // WinAnsi: Latin-1 direkt, dazu typografische Zeichen aus dem Bereich 0x80–0x9F
  const WIN = { "€": 0x80, "‚": 0x82, "„": 0x84, "…": 0x85, "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "•": 0x95, "–": 0x96, "—": 0x97, "™": 0x99 };
  function hex(text) {
    let out = "";
    for (const ch of String(text).normalize("NFC")) {
      const code = ch.codePointAt(0);
      let byte = WIN[ch] ?? (code >= 0x20 && code <= 0x7e ? code : code >= 0xa0 && code <= 0xff ? code : 0x3f);
      out += byte.toString(16).padStart(2, "0");
    }
    return `<${out}>`;
  }

  // Ungefähre Textbreite in Helvetica (Mittelwert je Zeichen), reicht zum Kürzen langer Zeilen
  const approxWidth = (text, size, bold) => String(text).length * size * (bold ? 0.58 : 0.53);
  function fit(text, size, maxWidth, bold) {
    let t = String(text);
    if (approxWidth(t, size, bold) <= maxWidth) return t;
    while (t.length > 1 && approxWidth(t + "…", size, bold) > maxWidth) t = t.slice(0, -1);
    return t.trimEnd() + "…";
  }

  const n = (v) => (Math.round(v * 100) / 100).toString();

  // Zeichenbefehle für ein Label; top = obere Kante der Labelhälfte (PDF-Koordinaten von unten)
  function labelOps(label, top) {
    const ops = [];
    const left = 48;
    const right = A4_W - 48;
    const text = (x, y, size, str, bold) =>
      ops.push(`BT /${bold ? "F2" : "F1"} ${n(size)} Tf ${n(x)} ${n(y)} Td ${hex(str)} Tj ET`);

    // Absender oben links
    let y = top - 56;
    text(left, y, 9, "Absender", false);
    y -= 15;
    text(left, y, 11, ABSENDER[0], true);
    for (const line of ABSENDER.slice(1)) {
      y -= 13.5;
      text(left, y, 10, line, false);
    }

    // Oben rechts das Feld fürs Porto, darin klein und grau, welches Porto drauf muss
    //  Standard-, Kompakt- und Großbrief im Inland: Linien für den Porto-Code aus der Post-App
    //  (Mobile Briefmarke gibt es laut Post nicht für den Maxibrief und nur innerhalb Deutschlands)
    //  sonst (Maxibrief, Ausland, Päckchen, Paket, unbekannt): freies Feld zum Aufkleben der Marke
    const brief = /^(standard|kompakt|groß)brief$/i.test(label.versandart || "") && label.inland !== false;
    // Feldgröße = Frankierzone der Deutschen Post (Merkblatt Frankiervermerk 2026): 74 × 40 mm.
    // Da passt die ausgedruckte Internetmarke bzw. der Porto-Code hinein.
    const MM = 72 / 25.4;
    const boxW = 74 * MM;
    const boxH = 40 * MM;
    const boxX = right - boxW;
    const boxTop = top - 40;
    const boxY = boxTop - boxH;
    const porto = label.versandart || "Briefmarke / Paketmarke";
    const hint = brief ? "Porto-Code aus der Post-App" : "Marke hier aufkleben";
    ops.push(`q 0.6 G 0.8 w [4 3] 0 d ${n(boxX)} ${n(boxY)} ${n(boxW)} ${n(boxH)} re S Q`);
    ops.push("q 0.45 g");
    text(boxX + 10, boxTop - 14, 8.5, fit(porto, 8.5, boxW - 20), false);
    ops.push("Q", "q 0.6 g");
    text(boxX + 10, boxTop - 25, 7.5, hint, false);
    ops.push("Q");
    // Briefe: zwei Schreiblinien für den Code
    if (brief) ops.push(`q 0.7 G 0.6 w ${[boxTop - 58, boxTop - 88].map((ly) => `${n(boxX + 10)} ${n(ly)} m ${n(boxX + boxW - 10)} ${n(ly)} l`).join(" ")} S Q`);

    // Empfänger: groß, etwas rechts von der Mitte, wie auf einem Umschlag
    const rx = 250;
    const maxW = right - rx;
    let ry = top - 205;
    text(rx, ry, 9, "Empfänger", false);
    ry -= 26;
    const lines = (label.empfaenger || []).filter(Boolean);
    lines.forEach((line, i) => {
      text(rx, ry, i === 0 ? 17 : 15, fit(line, i === 0 ? 17 : 15, maxW, i === 0), i === 0);
      ry -= i === 0 ? 23 : 21;
    });

    // Unten klein: Bestellnummer und Inhalt (nur für uns beim Packen)
    const info = [label.nummer && `Bestellung ${label.nummer}`, label.inhalt].filter(Boolean).join("  ·  ");
    if (info) {
      ops.push("q 0.45 g");
      text(left, top - HALF + 34, 8.5, fit(info, 8.5, right - left), false);
      ops.push("Q");
    }
    return ops;
  }

  function pdf(labels) {
    const list = labels.length ? labels : [];
    // Seiten: je zwei Labels (oben, unten)
    const pages = [];
    for (let i = 0; i < list.length; i += 2) pages.push(list.slice(i, i + 2));

    const objects = []; // Index 0 = Objekt 1
    const add = (body) => objects.push(body) && objects.length;
    const catalog = add(null);
    const pagesObj = add(null);
    const font1 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
    const font2 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
    const kids = [];
    for (const page of pages) {
      const ops = [...labelOps(page[0], A4_H)];
      // Schnittlinie in der Mitte (auch bei nur einem Label, als Hilfe beim Zuschneiden)
      ops.push(`q 0.75 G 0.5 w [3 4] 0 d 24 ${n(HALF)} m ${n(A4_W - 24)} ${n(HALF)} l S Q`);
      if (page[1]) ops.push(...labelOps(page[1], HALF));
      const stream = ops.join("\n");
      const content = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
      kids.push(add(`<< /Type /Page /Parent ${pagesObj} 0 R /MediaBox [0 0 ${n(A4_W)} ${n(A4_H)}] /Resources << /Font << /F1 ${font1} 0 R /F2 ${font2} 0 R >> >> /Contents ${content} 0 R >>`));
    }
    objects[catalog - 1] = `<< /Type /Catalog /Pages ${pagesObj} 0 R >>`;
    objects[pagesObj - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`;

    // Alles ist ASCII (Text als Hex), Zeichenzahl = Bytezahl
    let out = "%PDF-1.4\n";
    const offsets = [];
    objects.forEach((body, i) => {
      offsets.push(out.length);
      out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    });
    const xref = out.length;
    out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    out += offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
    out += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    return new Blob([out], { type: "application/pdf" });
  }

  window.handheldtLabels = { pdf };
})();
