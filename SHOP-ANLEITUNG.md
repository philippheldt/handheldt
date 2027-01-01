# Shop-Produkte in Stripe pflegen

Der Shop auf handheldt.de liest seine Produkte direkt aus Stripe. Änderungen im
Stripe-Dashboard erscheinen nach spätestens etwa 5 Minuten auf der Website – am Code muss
dafür nichts geändert werden.

## Neues Produkt anlegen

Am einfachsten in der Bestellübersicht im Tab **Produkte** (siehe „Produkte anlegen, bearbeiten
und archivieren“) – dort gibt es für alle Felder unten eigene Eingaben. Alternativ direkt in Stripe:

Stripe-Dashboard → **Produktkatalog** → **Produkt hinzufügen**

| Feld in Stripe | Wird im Shop angezeigt als |
| --- | --- |
| Name | Produkttitel |
| Beschreibung | Produktbeschreibung |
| Bilder (bis zu 8) | Produktbilder, das erste ist das Titelbild |
| Preis | Verkaufspreis – **Einmalig**, in **EUR**, als Standardpreis |

Unter **Metadaten** (im Produkt ganz unten) kannst du zusätzlich eintragen:

| Schlüssel | Beispiel | Bedeutung |
| --- | --- | --- |
| `groessen` | `S, M, L, XL` | Größenauswahl (Komma-getrennt) |
| `farben` | `Schwarz:#000000, Weiß:#ffffff` | Farbauswahl mit Farbpunkt (Name:Farbcode) |
| `varianten` | `Slim Fit, Regular Fit` | Auswahlliste „Variante“ |
| `lager` | `nein` | `nein` = wird nach Bestellung gefertigt (Lieferzeit 14 Tage). Ohne Angabe oder `ja` = vorrätig (5 Werktage) |
| `kategorie` | `Postkarten` oder `Postkarten, Weihnachten` | Kategorie(n) für den Filter in der Shop-Übersicht und für „Das könnte dir gefallen“ (siehe unten) |
| `neu_seit` | `2026-11-01` oder `01.11.2026` | Für „Neu“ (Shop-Sortierung und „Neu im Shop“ auf der Startseite). Ohne Angabe zählt, wann das Produkt in Stripe angelegt wurde |
| `sortierung` | `1` | Reihenfolge im Shop bei „Empfohlen“ (kleinere Zahl = weiter vorne) |
| `vorbestellung` | `2026-12-15` oder `15.12.2026` | Vorbestellung: Versand erst ab diesem Datum statt in 5 bzw. 14 Tagen. Ist das Datum erreicht, gilt das Produkt automatisch wieder als normal lieferbar |
| `herstellung` | `Im Digitaldruck gedruckt` oder `nein` | Ersetzt auf der Produktseite den Hinweis „Von Hand im Siebdruck bedruckt“; `nein` blendet ihn aus. Leer lassen = Siebdruck-Text |
| `bestand` | `20`, `S:5, M:10, L:0` oder `Blau:3, Rot:0` | Lagerbestand insgesamt bzw. je Größe, Farbe oder Variante (siehe unten). Kein Eintrag = unbegrenzt |
| `groessentabelle` | `hoodie`, `sweater`, `tshirt` oder eine eigene Tabelle | Zeigt neben der Größenauswahl den Link „Größentabelle“ (siehe unten) |
| `bildordner` | `hoodie` | Weitere Produktbilder aus dem Ordner `src/img/produkte/hoodie/` (siehe unten) |
| `streichpreis` | `15,00` | Früherer Preis, durchgestrichen neben dem aktuellen (siehe „Produkt reduzieren“) |
| `versandfrei` | `ja` | z. B. Postkarten: Wird nur so etwas bestellt, ist der Versand kostenlos (per Post). Zusammen mit anderen Produkten gilt die normale Pauschale (4,90 € bis 50 €), der Preis zählt zum Warenwert |

**Zeilenumbrüche in der Beschreibung:** `/n` an die Stelle des Umbruchs schreiben, für einen Absatz
`/n/n`. Beispiel: `100 % Bio-Baumwolle/nVon Hand bedruckt/n/nPflege: 30 °C, links waschen`.
Steht direkt nach `/n` ein Kleinbuchstabe (z. B. „und/nicht“), bleibt es normaler Text – ein Umbruch
vor einem kleingeschriebenen Wort geht mit `/n ` und Leerzeichen danach. `\n` funktioniert auch.

Alle Felder sind optional. Ohne `groessen`, `farben` oder `varianten` wird die
jeweilige Auswahl auf der Produktseite ausgeblendet.

## Größentabelle

Mit dem Metadatum `groessentabelle` bekommt ein Produkt neben der Größenauswahl den Link
**„Größentabelle“**. Er öffnet ein Fenster (auf dem Handy von unten) mit einer Skizze, in der
Breite (A), Länge (B) und Ärmellänge (C) eingezeichnet sind, und einer Tabelle mit den Maßen.

- Die Tabellen werden in der Bestellübersicht gepflegt: Tab „Produkte“ → „Größentabellen bearbeiten“
  (auch im Produkt unter dem Feld „Größentabelle“). Dort lassen sich Tabellen anlegen, ändern und
  löschen: Name, Skizze, Hinweis, Größen und je Maß die Werte in cm. Gespeichert wird in Stripe am
  ausgeblendeten Produkt „handheldt Einstellungen“ (Metadaten `groessentabellen_0`, `_1`, …),
  im Shop sichtbar nach ca. 3 Minuten.
- Solange dort noch nie gespeichert wurde, gelten die Tabellen aus `src/groessentabellen.json`
  (`hoodie`, `sweater`, `tshirt`). Nach dem ersten Speichern ist diese Datei nur noch die Vorlage.
- Gezeigt werden nur die Größen, die das Produkt laut `groessen` hat. `XXXL` und `3XL`
  (bzw. `2XL` und `XXL`) gelten dabei als gleich. Ausverkaufte Größen sind durchgestrichen.
- Die aktuell gewählte Größe ist farbig markiert; tippt man in der Tabelle auf eine Größe,
  wird sie direkt ausgewählt.
- Die Skizze (`hoodie`, `sweater`, `tshirt` oder keine) zeigt die Messpunkte A, B und C. Unter
  „Hinweis“ kann ein Passform-Tipp stehen, z. B. „Fällt oversized aus – für einen normalen Look eine
  Nummer kleiner wählen“. Er erscheint oben in der Tabelle; leer lassen = kein Hinweis.
- Ohne `groessentabelle` (oder ohne `groessen`) bleibt der Link ausgeblendet.

## Optionen mit Aufpreis

Bei Größen, Farben und Varianten kann an jede Option ein Aufpreis gehängt werden:

| Schlüssel | Beispiel |
| --- | --- |
| `groessen` | `S, M, L, XL, XXL:+2, 3XL:+3` |
| `farben` | `Natur:#f3eee4, Schwarz:#111111:+1,50` |
| `varianten` | `Ohne Rückenprint, Mit Rückenprint:+5` |

- Optionen ohne `:+…` kosten nichts extra. Aufpreise mit Komma oder Punkt (`+2,50` oder `+2.50`).
- Nach dem Komma zwischen den Optionen bitte ein Leerzeichen lassen.
- Produktseite: Aufpreis steht an der Option, der Preis oben passt sich an.
- Shop-Übersicht: Produkte mit Aufpreisen zeigen „ab“ und den Grundpreis.
- Abgerechnet wird Grundpreis + Aufpreis; in Stripe steht an der Position z. B.
  „Größe XXL (+2,00 €) · Mit Rückenprint (+5,00 €)“.

## Bestand / Kontingente

Mit dem Metadatum `bestand` legt ihr fest, wie viele Stück verkauft werden können:

| Wert | Bedeutung |
| --- | --- |
| *(kein Eintrag)* | unbegrenzt |
| `20` | 20 Stück insgesamt (für Produkte ohne Größen) |
| `S:5, M:10, L:3, XL:0` | Bestand je Größe; Größen, die nicht genannt sind, bleiben unbegrenzt |
| `Blau:3, Grün:12, Rot:0` | Bestand je Farbe (oder je Variante) – genauso, nur mit den Namen aus `farben` bzw. `varianten` |
| `Gelb/M:2, Gelb/L:2, Blau/M:2, Blau/L:2` | Bestand je **Kombination** aus Farbe und Größe (oder Variante), getrennt mit `/` |

- Die Namen müssen genau so geschrieben sein wie in `groessen`, `farben` oder `varianten`.
  Bei Kombinationen ist die Reihenfolge egal (`Gelb/M` = `M/Gelb`), ebenso Groß-/Kleinschreibung
  und Leerzeichen um den `/`. Auch drei Teile gehen, z. B. `Gelb/M/Mit Rückenprint:1`.
- Am übersichtlichsten ist eine Art pro Produkt. Gemischt gilt: Eine passende Kombination geht
  vor einer einzelnen Option (`Gelb/M:2, L:5` → Gelb in M: 2, jede Farbe in L: 5).
- Auf der Produktseite sind Optionen, die zur übrigen Auswahl ausverkauft sind (z. B. L, wenn Gelb
  gewählt ist), gestrichelt und durchgestrichen. Sie bleiben anklickbar; dann springt die andere
  Auswahl auf eine lieferbare Kombination (z. B. auf Blau). Ganz gesperrt ist eine Option erst,
  wenn es sie in keiner Kombination mehr gibt.
- Ab 5 Stück oder weniger steht „Nur noch X Stück verfügbar“ auf der Produktseite.
- Optionen mit 0 sind durchgestrichen bzw. ausgegraut und nicht wählbar. Ist alles bei 0, ist
  das Produkt automatisch aus dem Shop raus (Übersicht, Startseite, Vorschläge, Kasse). In der
  Bestellübersicht unter **Produkte** steht es weiter; sobald es wieder Bestand hat, ist es zurück.
- In den Warenkorb passt höchstens der verfügbare Bestand; vor der Kasse wird noch einmal
  geprüft.
- Nach jeder bezahlten Bestellung zieht die Website die gekauften Stück automatisch vom
  Bestand in Stripe ab. Bei einer Erstattung den Bestand bitte von Hand wieder erhöhen.
- Die Kasse verfällt nach gut 30 Minuten. Bezahlen zwei Leute gleichzeitig das letzte Stück,
  kann es ausnahmsweise einmal zu viel verkauft werden – dann eine Bestellung erstatten.

### Was passiert bei Problemen an der Kasse?

Passt etwas im Warenkorb nicht mehr (zu wenig Bestand, Farbe/Größe gibt es nicht mehr,
Produkt wurde entfernt), nennt der Warenkorb das betroffene Produkt mit der Ausführung,
z. B. „Von „Der Fels | Postkarte“ (Blau) sind nur noch 2 Stück verfügbar“, und markiert die
Position.

### Einmalig einrichten: Webhook für das automatische Abziehen

1. Stripe → **Entwickler → Webhooks** → **Endpunkt hinzufügen**
2. Endpunkt-URL: `https://handheldt.de/.netlify/functions/stripe-webhook`
3. Ereignisse auswählen: `checkout.session.completed` und
   `checkout.session.async_payment_succeeded`
4. Speichern, dann beim Endpunkt das **Signing Secret** (`whsec_…`) einblenden und kopieren.
5. Netlify → **Project configuration → Environment variables** → neue Variable
   `STRIPE_WEBHOOK_SECRET` mit diesem Wert (Scope: Functions), danach neu deployen.

Für Test- und Live-Modus gibt es jeweils einen eigenen Webhook und ein eigenes Secret.

## Kategorien, Filter und „Das könnte dir gefallen“

- `kategorie` ist frei wählbar, z. B. `Postkarten`, `Shirts`, `Kissen`. Mehrere mit Komma.
  Auf die Schreibweise achten – `Postkarte` und `Postkarten` wären zwei Kategorien.
- Die Shop-Übersicht zeigt oben die Kategorien als Filter (erst ab zwei Kategorien; bis zu
  3 als Buttons, ab 4 als Auswahlliste „Alle Kategorien“, damit es übersichtlich bleibt) und
  eine Sortierung: Empfohlen (`sortierung`), Neu (`neu_seit`, sonst zuletzt in Stripe angelegt), Preis, A–Z.
  Ausverkauftes steht immer am Ende.
- Unter jedem Produkt stehen bis zu 4 Vorschläge, zuerst aus derselben Kategorie, danach
  aufgefüllt mit weiteren Produkten. Ausverkauftes wird nie vorgeschlagen.

## Vorschlag im Warenkorb (kurz vor 50 €)

Fehlen bis zum kostenlosen Versand höchstens 20 €, schlägt der Warenkorb ein Produkt vor,
das sich mit einem Klick hinzufügen lässt. Gewählt wird das **günstigste Produkt, mit dem
die Bestellung über 50 € kommt** – also immer knapp darüber, nie darunter. Vorgeschlagen
werden nur Produkte ohne Größenwahl, die lieferbar und keine Vorbestellung sind (Farbe bzw.
Variante: die erste verfügbare).

## Mehr als ein Bild pro Produkt

Im Stripe-Dashboard lässt sich nur ein Bild hochladen. Weitere Bilder (beliebig viele)
kommen in einen eigenen Ordner im Repository:

1. Auf dem Computer einen Ordner anlegen, z. B. `hoodie` (nur Kleinbuchstaben, Zahlen und
   Bindestriche), und die Bilder hineinlegen.
2. Auf GitHub im Repository zu `src/img/produkte/` gehen.
3. **Add file → Upload files** und den **ganzen Ordner** (nicht nur die Bilder) in das
   Upload-Feld ziehen. GitHub übernimmt den Ordner. Das geht im Browser am Computer.
4. Unten **Commit changes** klicken. Netlify baut die Seite automatisch neu (ca. 1–2 Minuten).
5. In Stripe beim Produkt das Metadatum `bildordner` = `hoodie` eintragen.

`bildordner` ist **nur der Ordnername**, kein Pfad: Für `src/img/produkte/hoodie/` steht in
Stripe einfach `hoodie` – ohne Schrägstriche, genau so geschrieben wie der Ordner.

Weitere Bilder später ergänzen: in den Ordner `src/img/produkte/hoodie/` wechseln und dort
**Add file → Upload files** nutzen.

Reihenfolge: zuerst das Bild aus Stripe, dann die Bilder aus dem Ordner sortiert nach
Dateiname. Am einfachsten nummerieren: `01.jpg`, `02.jpg`, … `14.jpg`. Das zweite Bild
erscheint in der Shop-Übersicht beim Drüberfahren.

Die Bilder werden beim Build automatisch verkleinert. Bitte trotzdem nicht größer als
etwa 2400 px Breite und als JPG hochladen.

### Bild zur Farbe oder Variante

Steht der Name einer Farbe oder Variante im Dateinamen, springt die Produktseite bei der
Auswahl automatisch zu diesem Bild – und genau dieses Bild erscheint auch im Warenkorb.

- Farbe „Rot“ → `fels-rot.jpg` oder `rot.jpg` oder `rot-2.jpg`
- Farbe „Dunkel Blau“ → `dunkel-blau.jpg`
- Variante „Mit Rückenprint“ → `mit-rueckenprint.jpg` (Umlaute als ae/oe/ue)

Groß-/Kleinschreibung ist egal, Wörter mit `-` oder `_` trennen. Gibt es mehrere passende
Bilder, wird das erste (nach Dateiname sortiert) gezeigt.

## Vorbestellungen

Das Metadatum `vorbestellung` macht ein Produkt zur Vorbestellung. Es gibt zwei Varianten:

| Wert | Bedeutung |
| --- | --- |
| `15.12.2026` | Versand **ab** diesem Datum. Danach wird das Produkt automatisch normal lieferbar. |
| `30.11.2026, 15.12.2026` | Vorbestellbar **bis** zum 1. Datum (einschließlich), Versand **am** 2. Datum. Ab dem Tag nach dem 1. Datum ist das Produkt **offline** (Shop, Warenkorb und Kasse). |

So erscheint es im Shop (Variante mit zwei Daten):

- Produktseite: „Noch 12 Tage vorbestellbar – wir versenden am 15. Dezember“. Kurz vor Schluss
  „Noch eine Woche vorbestellbar“, „Nur noch bis morgen vorbestellbar“, „Nur noch heute
  vorbestellbar“; mehr als zwei Wochen vorher „Vorbestellbar bis 30. November“. Button „Vorbestellen“.
- Shop-Übersicht: Kennzeichnung „Vorbestellung“ auf dem Produktbild.
- Warenkorb und Kasse: „Vorbestellung · Versand am 15.12.2026“; in Stripe steht es an der
  Bestellposition und als Metadatum `vorbestellung` an der Zahlung.

Mit nur einem Datum steht dort „Vorbestellung – Versand ab 15. Dezember“.

Bezahlt wird sofort. Enthält eine Bestellung Vorbestellungen, wird sie gesammelt ab dem
spätesten Versanddatum verschickt (so steht es auch in den AGB). Die Tage zählen nach deutscher Zeit.

## Produkt aus dem Shop nehmen

Produkt in Stripe oder in der Bestellübersicht (Tab **Produkte** → Stift → **Archivieren**)
**archivieren**. Es verschwindet aus dem Shop und wird auch aus
Warenkörben entfernt, in denen es noch liegt.

Sind keine aktiven Produkte vorhanden, zeigt der Shop automatisch den Hinweis
„Wartungsarbeiten“.

## Preis ändern

In der Bestellübersicht einfach den Preis im Produkt ändern – der neue Preis wird automatisch
angelegt und der alte deaktiviert. In Stripe: beim Produkt einen neuen Preis anlegen und als
**Standardpreis** festlegen. Abgerechnet
wird immer der aktuelle Standardpreis aus Stripe.

### Produkt reduzieren (Streichpreis)

In der Bestellübersicht beim Produkt den neuen, niedrigeren **Preis** eintragen und den bisherigen
Preis ins Feld **Streichpreis**. Er erscheint durchgestrichen in der Shop-Übersicht und auf der
Produktseite. Direkt in Stripe: Metadatum `streichpreis`, z. B. `15,00`, dazu den neuen Standardpreis.

- Zum Beenden den Preis wieder anheben und den Streichpreis leeren.
- Ist der Streichpreis nicht höher als der aktuelle Preis, wird er nicht angezeigt.
- Aufpreise (z. B. für Varianten) kommen auf beide Preise dazu.
- Der Streichpreis muss der niedrigste Preis der letzten 30 Tage vor der Reduzierung sein (§ 11 PAngV).

## Bestellungen

Jede Bestellung erscheint in Stripe unter **Zahlungen**. Größe, Farbe und Variante stehen
direkt am Artikel (z. B. „Adore Him Hoodie – Größe M · Farbe Schwarz“), die Lieferadresse
und die gewählte Versandart (DHL, Post bei reinen Postkarten-Bestellungen oder Abholung in
Teningen) in den Zahlungsdetails.

Hinweis: Stripe kann dabei für die bestellten Artikel interne Produkte ohne Standardpreis
anlegen. Diese tauchen nicht im Shop auf und können ignoriert werden.

## Einmalig einrichten

- **Netlify:** Umgebungsvariable `STRIPE_SECRET_KEY` mit dem geheimen Live-Schlüssel
  (`sk_live_…`) setzen.
- **Stripe-Webhook** für den Bestand einrichten (siehe „Bestand / Kontingente“).
- **Stripe → Einstellungen → E-Mails:** Belege für erfolgreiche Zahlungen aktivieren
  (die AGB versprechen eine Bestellbestätigung per E-Mail).

## Mindestbestellwert

Bestellungen sind erst ab **2,50 € Warenwert** (ohne Versand) möglich. Darunter zeigt der
Warenkorb, wie viel noch fehlt, und der Kasse-Button ist gesperrt; die Kasse prüft es
zusätzlich. Der Betrag steht in den AGB (§ 3 Abs. 5). Zum Ändern bitte Bescheid geben – er
steht in `netlify/functions/create-checkout.js`, `src/js/cart.js`, den AGB und der Produktseite.

## Startseite

- **Neu im Shop:** die 8 neuesten lieferbaren Produkte.
- „Neu“ richtet sich nach `neu_seit`, sonst danach, wann das Produkt in Stripe angelegt wurde.
  Wer die Reihenfolge festlegen will, trägt bei den Produkten einfach ein Datum in `neu_seit` ein.

## Aufrunden für Nepal

Im Warenkorb kann man freiwillig auf den nächsten vollen 5-€-Betrag aufrunden (Warenwert + Versand,
so wie im Warenkorb angezeigt). Die Option ist nie vorausgewählt. Die Differenz erscheint an der Kasse und
in Stripe als eigene Position „Aufrundung: Spende für Kinder in Nepal“, an der Zahlung steht zusätzlich
das Metadatum `spende_cent` (z. B. `260` = 2,60 €).

- Ist der Betrag schon glatt (z. B. 55,00 €), wird keine Aufrundung angeboten.
- Die Spende zählt nicht zum Warenwert (kein Einfluss auf kostenlosen Versand oder Mindestbestellwert).
- Wählt jemand an der Kasse „Abholung“, entfällt der Versand – die Summe ist dann nicht mehr ganz glatt,
  die Spende bleibt gleich.
- Die Spenden bitte gesammelt an die Sozial-Missionarische Arbeit des EC weiterleiten
  (Summe: in Stripe nach Positionen „Aufrundung“ filtern bzw. Metadatum `spende_cent`).

## Interne Bestellübersicht (handheldt.de/bestellungen.html)

Passwortgeschützte Seite fürs Team mit allen Bestellungen direkt aus Stripe:

- Unten vier Tabs: **Bestellungen**, **Anfragen**, **Produkte** und **Rechnung**, dazu oben rechts eine Suche
  (Name, Produkt, Größe, Farbe, Nummer).
- Unter **Bestellungen** schaltet ein Umschalter zwischen **Offen** und **Verschickt**. Bei „Offen“
  wechselt der runde Knopf neben der Tab-Leiste zwischen **Bald raus** (nach Versandfrist),
  **nach Datum** (neueste zuerst) und **nach Produkten** (was aus den offenen Bestellungen hergestellt
  werden muss).
- Jede Bestellung mit Lieferadresse (Kopier-Button), Positionen mit Größe/Farbe/Variante,
  Vorbestellungsdatum, Versandart (Abholungen sind markiert) und Spende.
  Abholungen laufen in zwei Schritten: **Abholbereit melden** (optional mit Mail „liegt zur Abholung
  bereit“, danach steht „Abholbereit seit …“ an der Bestellung) und, wenn die Ware abgeholt ist,
  **Als abgeholt markieren** (ohne Mail). Bei Barzahlung ersetzt „Abgeholt & bar bezahlt“ den zweiten Schritt.
- **Versand-Labels:** An jeder Bestellung mit Versand gibt es **Label als PDF**: halbe A4-Seite mit
  Absender, Empfänger und klein der Bestellnummer mit Inhalt. Oben rechts ein Feld fürs Porto, 74 × 40 mm groß (Frankierzone der Post), darin klein,
  welches Porto drauf muss (z. B. „Großbrief“, aus dem Versandvorschlag, ohne Preis). Bei Standard-, Kompakt- und
  Großbrief im Inland darunter Linien für den Porto-Code aus der Post-App (handschriftlich), sonst
  (Maxibrief, Ausland, Päckchen/Paket) ein freies Feld für die Marke. Über der Liste „Offen“ erzeugt **Alle Labels** ein PDF mit allen offenen
  Versand-Bestellungen außer DHL-Päckchen und -Paketen (deren Marke aus der DHL-App enthält die
  Adressen schon; einzeln gibt es das Label trotzdem) (zwei pro A4-Seite, mit Schnittlinie; eine aktive Suche gilt mit). Auf normalem
  A4 drucken, in der Mitte durchschneiden. Den Absender ändern: `src/js/label-pdf.js`, oben `ABSENDER`.
- **Als verschickt markieren** und die **interne Notiz** (z. B. Sendungsnummer) werden in Stripe
  gespeichert (Metadaten `versendet` und `notiz` am Zahlungsvorgang bzw. an der Rechnung) und sind
  damit für alle im Team gleich.
- Stornierte, fehlgeschlagene und komplett erstattete Zahlungen erscheinen nicht. Teilweise
  Erstattungen stehen als Hinweis an der Bestellung und werden vom Umsatz abgezogen.
- **Spenden** listet alle Spenden aus dem Warenkorb mit Summe und Monatsübersicht.
- Separat abgerechnete Bestellungen (in Stripe als Rechnung angelegt) erscheinen ebenfalls, ohne
  Aufschlüsselung nach Größe/Farbe.

### Anfragen aus dem Konfigurator (Tab „Anfragen“)

Zeigt die Anfragen aus `configurator.html` (Netlify-Formulare `konfigurator` und `schnellanfrage`), neueste zuerst,
je Formular die letzten 100. Bei
Konfigurator-Anfragen zeigt dieselbe Zeichnung wie im Konfigurator, wo vorne und hinten gedruckt wird („Links“/„Rechts“ vom
Betrachter aus, wie in der Vorschau für die Kunden). **Per E-Mail antworten** öffnet das E-Mail-Programm mit Empfänger, Betreff, Anrede, Gruß
und der Anfrage darunter (sehr lange Nachrichten werden dort gekürzt). Verschickt wird aus eurem eigenen Postfach.

Einmalig einrichten:

1. Netlify → Profilbild → **User settings → Applications → Personal access tokens → New access token**.
   Der Token hat Zugriff auf das ganze Netlify-Konto, also nirgends sonst ablegen. Beim Ablaufdatum daran denken,
   ihn rechtzeitig zu erneuern.
2. **Project configuration → Environment variables**: Variable `FORMULARE_TOKEN` mit dem Token anlegen
   (als Secret, Scope: Functions), danach neu deployen.

### Rechnung von Hand erstellen (Tab „Rechnung“)

Für Verkäufe außerhalb des Shops (Büchertisch, Großbestellung, Auftrag):

1. Kunde eintragen (Name oder Firma, optional E-Mail und Adresse – die Adresse steht auf der Rechnung).
2. Positionen hinzufügen:
   - **Shop-Produkt:** Produkt und Größe/Farbe/Variante wählen. Der Shoppreis wird vorgeschlagen und
     kann z. B. für einen Sonderpreis geändert werden. Der **Bestand wird abgezogen**.
   - **Freie Position:** beliebige Bezeichnung, Anzahl und Preis (z. B. Siebdruck-Auftrag, Versand).
3. Zahlung (noch offen mit Zahlungsziel oder schon bezahlt) und Übergabe (wird verschickt, wird
   abgeholt, schon übergeben) wählen, optional Text auf der Rechnung.
4. **Rechnung erstellen** → danach **PDF herunterladen**. Optional schickt Stripe die Rechnung per E-Mail
   mit Link zum Online-Bezahlen.

Die Rechnung steht danach als Bestellung unter „Bestellungen“ (mit Positionen und Anzahl), zählt im
Umsatz und in der Produktübersicht und hat einen Link **Rechnung als PDF**. Offene Rechnungen lassen
sich dort **als bezahlt markieren** (Überweisung/bar, zählt dann auch in der EÜR) oder **stornieren**
(Rechnung wird ungültig, Bestand zurückgebucht). Es gilt der Hinweis nach § 19 UStG wie im Shop.

Einmalig einrichten: Netlify → **Project configuration → Environment variables** → Variable
`BESTELLUNGEN_PASSWORT` mit dem Team-Passwort (Scope: Functions), danach neu deployen.
Das Passwort bleibt im Browser gespeichert, bis man auf „Abmelden“ klickt.

### Push-Benachrichtigung bei neuen Bestellungen und Anfragen

In der Bestellübersicht oben links das Menü öffnen, **Mitteilungen** einschalten und erlauben. Zur Kontrolle kommt
sofort eine Test-Mitteilung, danach bei jeder bezahlten Bestellung und bei „Abholen und bar bezahlen“ eine mit
Betrag, Name und Artikeln. Von Hand angelegte Rechnungen melden sich nicht.

Auch jede neue Anfrage aus dem Konfigurator meldet sich (Name, Produkt, Farbe, Menge bzw. Anfang der Beschreibung).
Antippen öffnet den Tab „Anfragen“. Das läuft über die Funktion `submission-created`, die Netlify bei jeder
Einsendung ohne Spam-Verdacht selbst startet; der `FORMULARE_TOKEN` ist dafür nicht nötig.

- **iPhone:** geht nur in der Homescreen-App (ab iOS 16.4), nicht im Safari-Tab. Wurde das Symbol vor dieser
  Funktion angelegt und klappt es nicht: Symbol löschen, `handheldt.de/bestellungen.html` in Safari öffnen,
  **Teilen → Zum Home-Bildschirm**, dort neu anmelden.
- Jedes Gerät schaltet sich selbst ein und aus (bis zu 8). **Abmelden** schaltet die Mitteilungen auf dem Gerät aus.
- Voraussetzung ist der Stripe-Webhook (siehe „Einmalig einrichten: Webhook für das automatische Abziehen“).
  Weitere Einstellungen in Netlify sind nicht nötig.
- Wird `STRIPE_SECRET_KEY` getauscht, danach auf jedem Gerät einmal die Bestellübersicht öffnen.

### EÜR-Export (Einnahmen eines Jahres als Excel)

In der Bestellübersicht oben links im Menü **EÜR-Export** → Jahr wählen → **Excel herunterladen**.
Die Datei `handheldt-EUER-<Jahr>.xlsx` hat drei Blätter:

- **Einnahmen:** jede Zahlung, Erstattung und Stripe-Gebühr des Jahres mit Datum, Beleg-Nr.,
  Kunde, Positionen, Warenwert, Versand, Spende, Brutto, Stripe-Gebühr und Netto (Auszahlung).
  Rechnungen, die außerhalb von Stripe bezahlt und als bezahlt markiert wurden, stehen ohne Gebühr dabei.
- **Übersicht:** dieselben Zahlen pro Monat und als Jahressumme, Spenden und Erstattungen getrennt.
- **Hinweise:** wie die Zahlen zustande kommen.

Grundlage sind die Buchungen im Stripe-Guthaben (Datum = Tag der Zahlung in Stripe, deutsche Zeit).
Auszahlungen aufs Bankkonto sind Umbuchungen und erscheinen nicht. Bar-Einnahmen ohne Stripe-Rechnung
fehlen. Falls `STRIPE_SECRET_KEY` ein eingeschränkter Schlüssel ist, braucht er Leserechte für
Balance transactions, Checkout Sessions und Invoices.

### Bestand ansehen und anpassen

Im Tab **Produkte** der Bestellübersicht stehen alle Shop-Produkte als Liste mit Preis und Bestand
(Metadatum `bestand`, siehe „Bestand / Kontingente“). Ausverkaufte und fast ausverkaufte (≤ 2 Stück)
stehen oben. Zum Ändern ein Produkt antippen, im Editor gibt es die Karte **Bestand**:

- Mit **− / +** oder direkt eintippen, dann **Speichern**. Leeres Feld = diese Option ist unbegrenzt.
- Über **Zählen** wählen, wie gezählt wird: unbegrenzt, insgesamt, je Größe, je Farbe, je Variante
  oder je Kombination (z. B. Farbe + Größe). Die passenden Zeilen werden automatisch angelegt.
- Hat sich der Bestand inzwischen geändert (z. B. weil gerade jemand bestellt hat), wird nichts
  überschrieben: der aktuelle Stand wird angezeigt, nochmal Speichern übernimmt deine Eingabe.

### Produkte anlegen, bearbeiten und archivieren

Ebenfalls im Tab **Produkte**:

- Das schwebende **+** unten rechts legt ein Produkt an, ein Produkt in der Liste antippen öffnet es zum Bearbeiten.
  Das Hauptbild ändert der Stift am Bild.
- Eingeben lassen sich Name, Beschreibung, Preis, Hauptbild, Größen, Farben (mit Farbwert) und
  Varianten jeweils mit optionalem Aufpreis, Kategorie, Lieferung, Vorbestellung, „Neu seit“,
  Größentabelle, Herstellungs-Hinweis, Bildordner, versandfrei, Gewicht und Dicke. Daraus werden die
  Metadaten von oben geschrieben; leere Felder werden in Stripe gelöscht.
- **Hauptbild**: Foto auswählen, es wird verkleinert und bei Stripe hochgeladen. Weitere Bilder
  kommen wie bisher über einen Bildordner auf GitHub (siehe „Mehr als ein Bild pro Produkt“) –
  im Editor nur den vorhandenen Ordner auswählen.
- **Archivieren** nimmt das Produkt aus dem Shop. Archivierte Produkte stehen ganz unten unter
  „Archiviert, nicht im Shop“ und lassen sich dort mit **Wiederherstellen** zurückholen.
- Änderungen sind wie bei Stripe nach etwa 5 Minuten im Shop sichtbar.

### Urlaub planen (Urlaubsmodus)

In der Bestellübersicht oben links im Menü auf **Urlaub** tippen, ersten und letzten Urlaubstag
wählen und speichern. Es lassen sich mehrere Urlaube im Voraus planen (bis zu 5); vergangene
verschwinden von selbst. Dann passiert automatisch:

- **Banner:** Ab dem gewählten Vorlauf (Standard: 2 Wochen vorher) ersetzt ein Urlaubshinweis das
  Versand-Banner oben auf der Website, z. B. „Urlaub vom 21.12. bis 06.01. – Bestellungen bis 18.12.,
  16 Uhr gehen noch vorher raus“, im Urlaub „Wir sind im Urlaub – Versand wieder ab 07.01.“.
  Optional mit eigenem Text.
- **Bestellschluss:** Alles, was bis 16 Uhr am letzten Werktag (Mo–Fr) vor dem Urlaub bestellt
  wird, geht noch vor dem Urlaub raus – auch Ware, die wir erst fertigen. Für diese Bestellungen erscheint kein Urlaubshinweis
  an Produktseite, Warenkorb und Kasse. Nach dem Bestellschluss heißt das Banner „Ab 21.12. sind wir im Urlaub – Versand wieder ab 07.01.“.
- **Produktseite und Warenkorb:** Verschiebt der Urlaub die Lieferzeit, steht dort das späteste
  Versanddatum („Auf Lager – wegen Urlaub Versand bis spätestens 09.01.2027“).
- **Kasse:** Die Lieferzusage bei Stripe überspringt die Urlaubstage, darüber steht ein Hinweis.
  Dadurch stimmt auch die Versandfrist in der Bestellübersicht.
- **Vorbestellungen**, deren Versanddatum in den Urlaub fällt, gehen ab dem ersten Tag danach raus.
- **Abholen und bar bezahlen:** Die Rechnung erwähnt den Urlaub.

Änderungen sind nach ca. 3 Minuten auf der Website sichtbar. Gespeichert wird in Stripe an dem
inaktiven Produkt „handheldt Einstellungen (nicht löschen)“ – bitte nicht löschen oder aktivieren.

## Gutscheincodes

An der Kasse gibt es das Feld **„Gutscheincode hinzufügen“**. Codes legt ihr in Stripe an:

1. Stripe → **Produktkatalog → Gutscheine** → **Gutschein erstellen**
2. Rabatt wählen: Prozent (z. B. 10 %) oder fester Betrag (z. B. 5 €), dazu die Laufzeit
   (einmalig ist für den Shop egal, es gibt keine Abos)
3. Im Gutschein unter **Promotion-Codes** einen Code anlegen, den die Kundschaft eintippt,
   z. B. `WEIHNACHTEN10`. Dort lässt sich auch einstellen: Ablaufdatum, maximale Anzahl
   Einlösungen, nur für Erstbestellungen, Mindestbestellwert

Gut zu wissen:

- Der Rabatt gilt auf die Artikel, nicht auf die Versandkosten.
- Ob der Versand kostenlos ist (ab 50 €), wird vor dem Gutschein berechnet. Wer für 52 € bestellt
  und 10 % Rabatt hat, zahlt also trotzdem keinen Versand.
- Ein Gutschein **verringert auch die Aufrundungsspende** anteilig, weil Stripe den Rabatt auf alle
  Positionen verteilt (bei Prozent- und bei festen Beträgen). In der Bestellübersicht und im EÜR-Export
  steht immer die tatsächlich gezahlte Spende.
- In der Bestellübersicht steht bei Bestellungen mit Gutschein „Gutschein −X €“.

## Abholen und bar bezahlen

Unter „Weiter zur Kasse“ steht im Warenkorb klein der Link **„oder abholen und bar bezahlen“**.
Er klappt ein kurzes Formular auf (Name, E-Mail, Telefon optional). Mit „Zahlungspflichtig bestellen“:

1. Der Warenkorb wird wie an der Kasse geprüft (Bestand, Preise, Mindestbestellwert).
2. In Stripe entsteht eine **offene Rechnung** (Rechnungen → Kunde mit dem Namen), Zahlungsziel 14 Tage.
3. Der **Bestand wird sofort abgezogen**, die Ware ist also für den Kunden reserviert.
4. Der Kunde bekommt die Rechnung von Stripe per E-Mail (Bestellbestätigung) und landet auf
   `abholung-danke.html`.
5. Ihr bekommt eine Benachrichtigung über das Netlify-Formular **„barzahlung“** (siehe unten).

In der **Bestellübersicht** steht die Bestellung mit „Abholung · Barzahlung“ und „Bar zu zahlen“:

- **Abgeholt & bar bezahlt**: markiert die Rechnung in Stripe als außerhalb von Stripe bezahlt und
  die Bestellung als abgeholt. Sie zählt dann im EÜR-Export als Einnahme (Tag der Abholung).
- **Stornieren**: Die Rechnung wird ungültig und der Bestand zurückgebucht, z. B. wenn niemand kommt.

Gutscheincodes und die Aufrundung gibt es bei Barzahlung nicht. Theoretisch könnte der Kunde die
Rechnung auch über den Link in der Stripe-E-Mail online bezahlen – dann steht sie einfach als bezahlt da.

### Einmalig einrichten: Benachrichtigung bei neuen Barzahlungs-Bestellungen

Netlify → **Forms** → Formular **„barzahlung“** → **Form notifications** → **Email notification**
mit eurer Adresse anlegen. (Das Formular erscheint dort nach dem ersten Deploy mit dieser Änderung.)
Ohne Benachrichtigung stehen neue Bestellungen trotzdem in der Bestellübersicht und in Stripe.

## Versandbestätigung per E-Mail (Brevo)

Beim Tippen auf **Als verschickt markieren** öffnet sich ein kleines Fenster:

- **Sendungsnummer** (optional): wird an der Bestellung gespeichert und als Link zur
  DHL-Sendungsverfolgung angezeigt
- **Versandbestätigung senden**: schickt der Kundschaft eine Mail „Deine handheldt-Bestellung ist
  unterwegs“ mit den bestellten Produkten und, falls eingetragen, dem Link zur Sendungsverfolgung.
  Bei Abholungen kommt die Mail „… liegt zur Abholung bereit“ schon beim Schritt **Abholbereit
  melden** und bittet, per Antwort einen Termin auszumachen

An der Bestellung steht danach „Mail gesendet“. Klappt der Versand nicht, wird die Bestellung trotzdem
als verschickt gespeichert und die Meldung nennt den Grund.

### Einmalig einrichten

Es braucht kein Postfach für handheldt.de. Brevo verschickt im Namen der Domain, Antworten gehen an
die Adresse aus `MAIL_ANTWORT_AN` (z. B. eure bestehende Weiterleitung).

1. Konto bei [brevo.com](https://www.brevo.com) anlegen (kostenlos bis 300 Mails am Tag)
2. Brevo → **Absender, Domains & dedizierte IPs → Domains** → `handheldt.de` hinzufügen. Brevo zeigt
   die DNS-Einträge (Brevo-Code als TXT, DKIM, ggf. DMARC). Diese dort eintragen, wo die DNS von
   handheldt.de verwaltet werden, und in Brevo bestätigen
3. Brevo → **Absender** → Absender `bestellung@handheldt.de` (oder eine andere Adresse auf der Domain)
   mit Namen „handheldt“ anlegen
4. Brevo → **SMTP & API → API-Schlüssel** → neuen Schlüssel erstellen
5. Netlify → **Project configuration → Environment variables**:
   - `BREVO_API_KEY` = der Schlüssel (als Secret, Scope: Functions)
   - `MAIL_ABSENDER` = `bestellung@handheldt.de` (muss zum Absender aus Schritt 3 passen)
   - `MAIL_ANTWORT_AN` = Adresse, an die Antworten gehen sollen
   - optional `MAIL_ABSENDER_NAME` (Standard „handheldt“)
6. Neu deployen. Solange `BREVO_API_KEY` fehlt, erscheint im Fenster nur der Hinweis, dass
   Versandmails noch nicht eingerichtet sind

Datenschutz: Brevo verarbeitet dabei Name und E-Mail-Adresse der Kundschaft. In Brevo den
Auftragsverarbeitungsvertrag (AVV/DPA) abschließen und Brevo in der Datenschutzerklärung nennen.

## Versandvorschlag

An jeder offenen Bestellung steht die günstigste passende Versandart, z. B. „Großbrief · 1,80 €,
ca. 230 g · 1,3 cm dick“. Berechnet wird sie aus Gewicht und Dicke der Produkte plus Verpackung
(Umschlag bei Briefen, Karton bei Päckchen) anhand der Grenzen von Deutscher Post und DHL:
Standardbrief, Kompaktbrief, Großbrief, Maxibrief, DHL Päckchen S/M, DHL Paket 2 kg.

Gewicht und Dicke pro Produkt in Stripe als Metadaten hinterlegen (sonst gelten Schätzwerte, dann
steht „geschätzt“ dabei):

| Schlüssel | Beispiel | Bedeutung |
| --- | --- | --- |
| `gewicht` | `210` | Gewicht eines Stücks in Gramm, versandfertig gefaltet |
| `dicke` | `12` | Dicke eines Stücks in Millimetern, versandfertig gefaltet |

Preise und Grenzen stehen in `netlify/lib/versand.js` (Stand 2026). Bei Portoänderungen dort anpassen –
für 2027 sind höhere Briefpreise und kleinere Päckchen S angekündigt.
