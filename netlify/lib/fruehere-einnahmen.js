// netlify/lib/fruehere-einnahmen.js
// Einnahmen aus selbst geschriebenen Rechnungen vor der Umstellung auf Stripe (2026). Sie zählen in der
// Bestellübersicht nur im Umsatz (Kacheln und Diagramm), nicht in der Bestellliste und nicht im EÜR-Export.
// Die Beträge stehen nicht im Code (öffentliches Repository), sondern in Stripe am ausgeblendeten
// Produkt "handheldt_einstellungen" (siehe netlify/lib/urlaub.js) als Metadaten "fruehere_einnahmen_0", _1, …
// Jeder Wert ist ein eigenes JSON (höchstens 500 Zeichen): [["2026-01-31", 12345, "Rechnungsnummer"], …], Betrag in Cent.
import { SETTINGS_ID } from "./urlaub.js";

const PREFIX = "fruehere_einnahmen_";

export function parseEarlier(metadata) {
  return Object.entries(metadata || {})
    .filter(([key]) => key.startsWith(PREFIX))
    .flatMap(([, value]) => JSON.parse(value))
    .map(([tag, summe, nummer]) => {
      // Mittags, damit der Tag in jeder Zeitzone stimmt
      const datum = Date.parse(`${tag}T12:00:00Z`) / 1000;
      if (!Number.isFinite(datum) || !Number.isInteger(summe)) throw new Error(`Ungültiger Eintrag ${nummer || tag}`);
      return { datum, summe, nummer: nummer || "", spende: 0, erstattet: 0 };
    });
}

export async function loadEarlier(stripe) {
  try {
    return parseEarlier((await stripe.products.retrieve(SETTINGS_ID)).metadata);
  } catch (error) {
    // Die Bestellübersicht soll deswegen nie ausfallen
    if (error?.code !== "resource_missing") console.error("Frühere Einnahmen konnten nicht geladen werden:", error.message);
    return [];
  }
}
