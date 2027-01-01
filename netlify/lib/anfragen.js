// netlify/lib/anfragen.js
// Anfragen aus configurator.html (Netlify Forms „konfigurator“ und „schnellanfrage“) für die
// Bestellübersicht (bestellungen.html → „Anfragen“). Nur lesend, gespeichert bleibt alles bei Netlify.
// Netlify-Variablen:
//   FORMULARE_TOKEN  persönlicher Zugriffsschlüssel (User settings → Applications → Personal access tokens), als Secret
//   SITE_ID          setzt Netlify selbst

const API = "https://api.netlify.com/api/v1";
export const FORMS = ["konfigurator", "schnellanfrage"];
// Netlify liefert höchstens 100 Einträge je Seite, neueste zuerst; ältere stehen weiter in Netlify
const MAX_PER_FORM = 100;

async function get(path) {
  const res = await fetch(API + path, {
    headers: { Authorization: `Bearer ${process.env.FORMULARE_TOKEN}` },
    signal: AbortSignal.timeout(8000),
  });
  if (res.status === 401 || res.status === 403) {
    throw new Error("Netlify lehnt den FORMULARE_TOKEN ab. Bitte einen neuen Token anlegen und eintragen.");
  }
  if (!res.ok) throw new Error(`Netlify antwortet nicht wie erwartet (Fehler ${res.status}).`);
  return res.json();
}

const text = (value) => (typeof value === "string" ? value.replace(/\r\n?/g, "\n").trim() : "");

// Zusammenfassung aus src/js/configurator.js („Produkt: T-Shirt“ je Zeile) in Paare zerlegen
function parseConfig(value) {
  return text(value).split("\n").filter(Boolean).map((line) => {
    const at = line.indexOf(": ");
    return at > 0 ? { name: line.slice(0, at), wert: line.slice(at + 2) } : { name: "", wert: line };
  });
}

// Nur die Angaben aus dem Formular weitergeben (Netlify speichert z. B. auch IP-Adresse und Browser)
export function toInquiry(form, submission) {
  const d = submission.data || {};
  const config = parseConfig(d.konfiguration);
  return {
    id: submission.id,
    art: form,
    datum: Math.floor(Date.parse(submission.created_at) / 1000),
    name: text(d.name),
    email: text(d.email),
    telefon: text(d.telefon),
    nachricht: text(d.nachricht) || text(d.beschreibung),
    wunschtermin: text(d.wunschtermin),
    dateien: d["dateien-hochgeladen"] === "ja",
    preis: text(d.preisschaetzung),
    // Preis und Dateien stehen schon in eigenen Feldern
    angaben: form === "konfigurator"
      ? config.filter((c) => c.name !== "Preisschätzung" && c.name !== "Dateien")
      : text(d.menge) ? [{ name: "Menge", wert: text(d.menge) }] : [],
  };
}

export async function loadInquiries() {
  if (!process.env.FORMULARE_TOKEN) {
    throw new Error("In Netlify ist noch kein FORMULARE_TOKEN eingetragen (siehe SHOP-ANLEITUNG.md, „Anfragen“).");
  }
  const forms = (await get(`/sites/${process.env.SITE_ID}/forms`)).filter((form) => FORMS.includes(form.name));
  const lists = await Promise.all(forms.map(async (form) =>
    (await get(`/forms/${form.id}/submissions?per_page=${MAX_PER_FORM}`)).map((s) => toInquiry(form.name, s))));
  return { anfragen: lists.flat().sort((a, b) => b.datum - a.datum), gekuerzt: lists.some((l) => l.length >= MAX_PER_FORM) };
}
