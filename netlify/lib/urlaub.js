// netlify/lib/urlaub.js
// Urlaubsmodus: im Voraus geplante Urlaube, in denen nichts verschickt wird.
// Gepflegt in der Bestellübersicht (bestellungen.html → „Urlaub“), gespeichert in Stripe an einem
// ausgeblendeten Produkt "handheldt_einstellungen" (Metadatum "urlaub", JSON). Das Produkt ist
// inaktiv und taucht deshalb weder im Shop noch in der Bestellübersicht auf.
//
// Ein Urlaub: { von: "2026-12-20", bis: "2027-01-06", text: "", vorlauf: 14 }
//   von/bis  erster und letzter Urlaubstag (einschließlich), an diesen Tagen wird nicht verschickt
//   text     eigener Text für das Banner (leer = Standardtext)
//   vorlauf  so viele Tage vor dem Urlaub erscheint das Banner auf der Website (Standard 14)
//
// Gleiche Regeln wie src/js/urlaub.js (Browser) – Änderungen bitte in beiden Dateien.

export const SETTINGS_ID = "handheldt_einstellungen";
const MAX_PERIODS = 5;
// Banner soll am Desktop einzeilig bleiben
const MAX_TEXT = 90;
const DEFAULT_LEAD = 14;

// Heutiges Datum in Deutschland als "2026-12-15" (der Server läuft in UTC)
export function todayInGermany() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(new Date());
}

// "2026-12-15" + n Tage (mittags rechnen, damit keine Zeitumstellung stört)
export function addDays(iso, days) {
  const date = new Date(`${iso}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

const isSunday = (iso) => new Date(`${iso}T12:00:00Z`).getUTCDay() === 0;
const isIso = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));

// "2027-01-07" -> "07.01.2027"
export function formatDate(iso) {
  const [year, month, day] = iso.split("-");
  return `${day}.${month}.${year}`;
}

// "2027-01-07" -> "07.01." (für das kurze Banner)
const formatShort = (iso) => formatDate(iso).slice(0, 6);

export function inVacation(iso, periods) {
  return periods.some((p) => iso >= p.von && iso <= p.bis);
}

// Nächster Tag ab iso (einschließlich), an dem verschickt wird: kein Urlaub, kein Sonntag
export function nextShipDay(iso, periods) {
  let day = iso;
  for (let i = 0; i < 400 && (inVacation(day, periods) || isSunday(day)); i++) day = addDays(day, 1);
  return day;
}

// Spätester Versandtag für eine Bestellung von heute, Urlaubstage werden übersprungen.
// unit "business_day": Werktage wie in den AGB (§ 5), Montag bis Samstag, ab dem Tag nach der Bestellung.
// sonst Kalendertage (z. B. 14 Tage für Ware, die gefertigt wird).
export function latestShipDay(today, { unit, value }, periods) {
  let day = today;
  let left = value;
  while (left > 0) {
    day = addDays(day, 1);
    if (inVacation(day, periods)) continue;
    if (unit === "business_day" && isSunday(day)) continue;
    left -= 1;
  }
  // Fällt das Ende auf einen Sonntag (bei Kalendertagen möglich), gilt der nächste Versandtag
  return unit === "business_day" ? day : nextShipDay(day, periods);
}

// Urlaube aufräumen: gültige Daten, sortiert, vergangene weg
export function cleanPeriods(list, today = todayInGermany()) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((p) => p && isIso(p.von) && isIso(p.bis) && p.von <= p.bis && p.bis >= today)
    .map((p) => {
      const lead = Number(p.vorlauf);
      return {
        von: p.von,
        bis: p.bis,
        text: String(p.text || "").replace(/\s+/g, " ").trim().slice(0, MAX_TEXT),
        vorlauf: Number.isInteger(lead) && lead >= 0 && lead <= 90 ? lead : DEFAULT_LEAD,
      };
    })
    .sort((a, b) => a.von.localeCompare(b.von))
    .slice(0, MAX_PERIODS);
}

export async function loadUrlaub(stripe) {
  try {
    const product = await stripe.products.retrieve(SETTINGS_ID);
    return cleanPeriods(JSON.parse(product.metadata?.urlaub || "[]"));
  } catch (error) {
    // Noch nie gespeichert oder kaputtes JSON: kein Urlaub (Shop soll deswegen nie ausfallen)
    if (error?.code !== "resource_missing") console.error("Urlaub konnte nicht geladen werden:", error.message);
    return [];
  }
}

export async function saveUrlaub(stripe, list) {
  const periods = cleanPeriods(list);
  const value = JSON.stringify(periods);
  // Stripe erlaubt höchstens 500 Zeichen je Metadatum
  if (value.length > 500) throw new Error("Zu viele oder zu lange Einträge – bitte Texte kürzen.");
  try {
    await stripe.products.update(SETTINGS_ID, { metadata: { urlaub: value } });
  } catch (error) {
    if (error?.code !== "resource_missing") throw error;
    await stripe.products.create({
      id: SETTINGS_ID,
      name: "handheldt Einstellungen (nicht löschen)",
      description: "Wird von der Website verwendet (Urlaubsmodus). Bitte nicht aktivieren oder löschen.",
      active: false,
      metadata: { urlaub: value },
    });
  }
  return periods;
}

// Urlaub, der gerade läuft oder als nächstes kommt (oder null)
export function currentPeriod(periods, today = todayInGermany()) {
  return periods.find((p) => p.bis >= today) || null;
}

// Was der Shop gerade anzeigen soll. null = kein Urlaub in Sicht.
export function vacationInfo(periods, today = todayInGermany()) {
  const period = currentPeriod(periods, today);
  if (!period) return null;
  const active = today >= period.von;
  const showBanner = active || today >= addDays(period.von, -period.vorlauf);
  const resume = nextShipDay(addDays(period.bis, 1), periods);
  const standardText = active
    ? `Wir sind im Urlaub – Versand wieder ab ${formatShort(resume)}`
    : `Urlaub vom ${formatShort(period.von)} bis ${formatShort(period.bis)} – in dieser Zeit kein Versand`;

  // Spätester Versand mit und ohne Urlaub: nur angeben, wenn der Urlaub die Lieferzeit verschiebt
  const normal = { lager: latestShipDay(today, { unit: "business_day", value: 5 }, []), gefertigt: latestShipDay(today, { unit: "day", value: 14 }, []) };
  const shifted = { lager: latestShipDay(today, { unit: "business_day", value: 5 }, periods), gefertigt: latestShipDay(today, { unit: "day", value: 14 }, periods) };

  return {
    von: period.von,
    bis: period.bis,
    aktiv: active,
    versandAb: resume,
    banner: showBanner ? period.text || standardText : null,
    versandBis: {
      lager: shifted.lager !== normal.lager ? shifted.lager : null,
      gefertigt: shifted.gefertigt !== normal.gefertigt ? shifted.gefertigt : null,
    },
  };
}

// Lieferzusage für die Kasse (Stripe delivery_estimate). Ohne Auswirkung des Urlaubs bleibt alles
// wie bisher (Werktage); sonst in Kalendertagen bis zum verschobenen Versandtag.
export function deliveryEstimate({ allInStock, preorderDate }, periods, today = todayInGermany()) {
  const daysBetween = (iso) => Math.max(1, Math.round((Date.parse(iso) - Date.parse(today)) / 86400000));
  if (preorderDate) {
    const ship = nextShipDay(preorderDate, periods);
    const days = daysBetween(ship);
    return { minimum: { unit: "day", value: days }, maximum: { unit: "day", value: days + 5 } };
  }
  const normal = allInStock
    ? { minimum: { unit: "business_day", value: 1 }, maximum: { unit: "business_day", value: 5 } }
    : { minimum: { unit: "day", value: 1 }, maximum: { unit: "day", value: 14 } };
  const latest = latestShipDay(today, normal.maximum, periods);
  if (latest === latestShipDay(today, normal.maximum, [])) return normal;
  const earliest = nextShipDay(addDays(today, 1), periods);
  return { minimum: { unit: "day", value: daysBetween(earliest) }, maximum: { unit: "day", value: daysBetween(latest) } };
}
