// netlify/lib/versand.js
// Schlägt pro Bestellung die günstigste passende Versandart vor (Deutsche Post / DHL, Inland).
// Grundlage: geschätztes Gewicht und Dicke der Sendung aus den Produkten.
//
// Werte pro Produkt kommen aus den Stripe-Metadaten des Shop-Produkts:
//   gewicht  Gewicht eines Stücks in Gramm, versandfertig gefaltet (z. B. "210")
//   dicke    Dicke eines Stücks in Millimetern, versandfertig gefaltet (z. B. "12")
// Fehlen sie, gelten die Schätzwerte unten (nach Produktname bzw. Kategorie).
//
// Preise: Privatkunden, online frankiert, Stand 2026 (vor jeder Preisänderung hier anpassen).

export const TARIFE = [
  { name: "Standardbrief", preis: 95, maxGramm: 20, maxMm: 5 },
  { name: "Kompaktbrief", preis: 110, maxGramm: 50, maxMm: 10 },
  { name: "Großbrief", preis: 180, maxGramm: 500, maxMm: 20 },
  { name: "Maxibrief", preis: 290, maxGramm: 1000, maxMm: 50 },
  { name: "DHL Päckchen S", preis: 419, maxGramm: 2000, maxMm: 100 },
  { name: "DHL Päckchen M", preis: 519, maxGramm: 2000, maxMm: 150 },
  { name: "DHL Paket 2 kg", preis: 619, maxGramm: 2000, maxMm: 600 },
];

// Verpackung: Umschlag für Briefe, Versandtasche/Karton für Päckchen und Pakete
const UMSCHLAG = { gramm: 10, mm: 1 };
const KARTON = { gramm: 150, mm: 0 };

// Schätzwerte pro Stück, wenn am Produkt nichts hinterlegt ist (erster Treffer gilt)
const SCHAETZUNG = [
  { muster: /kalender/i, gramm: 90, mm: 8 },
  { muster: /postkarte|karte|immanuel|stille nacht|siehe dein könig|papeterie/i, gramm: 5, mm: 0.4 },
  { muster: /hoodie/i, gramm: 650, mm: 40 },
  { muster: /freundlichkeit|little life|baby/i, gramm: 180, mm: 15 },
  { muster: /sweater|pullover/i, gramm: 600, mm: 40 },
  { muster: /t-shirt|shirt/i, gramm: 220, mm: 12 },
  { muster: /tote ?bag|tasche|beutel/i, gramm: 130, mm: 6 },
  { muster: /kissen/i, gramm: 220, mm: 10 },
  { muster: /wallet|portemonnaie/i, gramm: 40, mm: 9 },
];
// Varianten, die Gewicht und Dicke verändern (z. B. Kalender mit Holzblock)
const ZUSATZ = [
  // Kalender mit Holzblock gesamt 122 g / 35 mm (Kalender selbst 90 g / 8 mm).
  // nebeneinander: mehrere Holzblöcke liegen nebeneinander, die Dicke zählt nur einmal
  { muster: /holzblock/i, gramm: 32, mm: 27, nebeneinander: true },
  { muster: /klammer/i, gramm: 10, mm: 2 },
  { muster: /geldfach/i, gramm: 10, mm: 3 },
];

const num = (value) => {
  const n = parseFloat(String(value ?? "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : null;
};

// Gewicht und Dicke eines Stücks: Metadaten des Produkts, sonst Schätzung
function stueck(position, product) {
  const meta = product?.metadata || {};
  const text = `${position.name} ${meta.kategorie || ""}`;
  const guess = SCHAETZUNG.find((s) => s.muster.test(text));
  let gramm = num(meta.gewicht) ?? guess?.gramm ?? null;
  let mm = num(meta.dicke) ?? guess?.mm ?? null;
  const geschaetzt = num(meta.gewicht) === null || num(meta.dicke) === null;
  const extra = ZUSATZ.find((z) => z.muster.test(position.variante || ""));
  let mmNebeneinander = 0;
  if (extra && gramm !== null) {
    gramm += extra.gramm;
    if (extra.nebeneinander) mmNebeneinander = extra.mm;
    else mm += extra.mm;
  }
  return { gramm, mm, mmNebeneinander, geschaetzt };
}

// order: { abholung, positionen: [{ produktId, name, variante, menge }] }
// products: Map produktId -> Stripe-Produkt
export function versandVorschlag(order, products) {
  if (order.abholung || !order.positionen?.length) return null;
  let gramm = 0;
  let mm = 0;
  let mmNebeneinander = 0; // dickstes Teil, das neben den anderen liegt (z. B. Holzblöcke)
  let geschaetzt = false;
  const unbekannt = [];
  for (const p of order.positionen) {
    const s = stueck(p, products.get(p.produktId));
    if (s.gramm === null) { unbekannt.push(p.name); continue; }
    gramm += s.gramm * p.menge;
    mm += s.mm * p.menge;
    mmNebeneinander = Math.max(mmNebeneinander, s.mmNebeneinander);
    geschaetzt ||= s.geschaetzt;
  }
  if (unbekannt.length) return { unbekannt };
  mm += mmNebeneinander;

  // Erst als Brief probieren (mit Umschlag), sonst als Päckchen/Paket (mit Karton)
  const brief = { gramm: gramm + UMSCHLAG.gramm, mm: mm + UMSCHLAG.mm };
  const paket = { gramm: gramm + KARTON.gramm, mm };
  const tarif = TARIFE.find((t) => {
    const s = /brief/i.test(t.name) ? brief : paket;
    return s.gramm <= t.maxGramm && s.mm <= t.maxMm;
  });
  const sendung = tarif && /brief/i.test(tarif.name) ? brief : paket;
  return {
    art: tarif?.name || "Paket über 2 kg",
    preis: tarif?.preis ?? null,
    gramm: Math.round(sendung.gramm),
    mm: Math.round(sendung.mm * 10) / 10,
    geschaetzt,
  };
}
