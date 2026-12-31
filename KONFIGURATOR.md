# Textil-Konfigurator pflegen

Die Seite `configurator.html` hat zwei Wege:

- **Selbst zusammenstellen:** Produkt, Farbe, Druck, Menge, Termin, Motiv und Kontakt, mit Preisschätzung.
- **Noch keine Ahnung? Kurz beschreiben:** nur Beschreibung, ungefähre Menge, Termin, Datei und Kontakt.
  Direktlink: `configurator.html#schnellanfrage`.

Beide Anfragen landen in Netlify unter **Forms** (`konfigurator` bzw. `schnellanfrage`) und
in der Bestellübersicht im Tab **Anfragen** (siehe `SHOP-ANLEITUNG.md`; der Tab liest die Zeilen „Name: Wert“ aus dem
Feld `konfiguration`). Dateien laden Kunden
über den pCloud-Upload-Link hoch (Anfragelink, Limit 100 MB, in `src/configurator.html`); im Formular kreuzen sie
„Ich habe Dateien hochgeladen“ an und sollen ihren Namen in den Dateinamen schreiben. Beim Konfigurator steht im Feld `konfiguration` eine lesbare Zusammenfassung, z. B.:

```
Produkt: T-Shirt
Farbe: Burgundy
Vorne: Mittel, Mitte, 2 Farben
Hinten: Groß, Mitte, 1 Farbe
Menge: 20 Stück (M: 12, L: 8)
Preisschätzung: ca. 344 € – 488 € (17 € – 24 €/Stück, zzgl. Versand)
Dateien: bei pCloud hochgeladen
```

## Preise und Produkte ändern

Alles steht in `src/druckoptionen.json`:

| Eintrag | Bedeutung |
| --- | --- |
| `druck.sieb` | Preis pro Sieb (einmalig). Pro Druckseite und Farbe ein Sieb. |
| `druck.proStueck` | Druckpreis pro Stück und Druckseite nach Motivgröße (Klein/Mittel/Groß) |
| `druck.proZusatzfarbe` | Aufschlag pro Stück für jede weitere Farbe einer Druckseite |
| `druck.farben` | Wie viele Siebe eine Auswahl bedeutet (`"4 oder mehr": [4, 6]` = 4 bis 6) |
| `produkte[].textil` | Textilpreis pro Stück `[min, max]`; `null` = auf Anfrage („Etwas anderes“) |
| `produkte[].farben` | Farbname → Stanley/Stella-Farbcode (Farbwert dazu unter `farbwerte`) |
| `farbwerte` | Stanley/Stella-Farbcode → Hex-Wert für Vorschau und Tab „Anfragen“ |
| `produkte[].groessen` | `erwachsene`, `baby` oder `null` (keine Größen, z. B. Tote Bag) |
| `produkte[].bereiche` | Druckseiten und Positionen |

Formel: **Siebe (einmalig) + Menge × (Textil + Druck pro Stück)**, alles zzgl. Versand.

### Textilpreise (Stand 11/2026)

Einkaufspreise inkl. MwSt. bei [Shirtschleuder](https://katalog.shirtschleuder.de/), Stanley/Stella. Von-Preis =
günstigste reguläre Farbe, Bis-Preis = teuerste Farbe bzw. 4XL–5XL. Abverkaufsfarben (z. B. 3,40 €) sind nicht
berücksichtigt.

| Produkt | Artikel | Preis |
| --- | --- | --- |
| T-Shirt | Creator 2.0 (STTU169) bis Sparker 2.0 (STTU171, schwer) | 8,20 – 15,40 € |
| Hoodie | Cruiser 2.0 (STSU177) | 35,88 – 44,32 € |
| Sweater | Changer 2.0 (STSU178) | 27,55 – 34,30 € |
| Babybody | Baby Body (STUB103) | 7,31 – 8,54 € |
| Tote Bag | Light Tote Bag (STAU773) bis Tote Bag (STAU760) | 3,47 – 6,30 € |

Der Textilpreis geht ohne Aufschlag in die Schätzung ein – euer Anteil steckt im Druckpreis pro Stück
(`druck.proStueck`). Wer auf das Textil etwas aufschlagen will, erhöht hier die Werte.

## Vorschau

Die Bilder zeichnet `src/js/textilbild.js` als SVG, für den Konfigurator und den Tab „Anfragen“ gemeinsam: Vorder- und
Rückseite je Produkt in der gewählten Farbe, mit dem Hand-Logo als Beispielmotiv in Größe, Position und Farbanzahl.
Bei „Sonderwunsch“ steht stattdessen ein Stern daneben. T-Shirt, Tote Bag und Logo sind aus den Originalbildern in
`src/img/configurator/config/` nachgezeichnet; die Bilder selbst werden auf der Website nicht mehr verwendet.

Ein neues Produkt braucht unter `TEXTILES` eine eigene Form (Schlüssel = `code` aus `druckoptionen.json`), sonst
erscheint ein neutrales Stück Stoff.
