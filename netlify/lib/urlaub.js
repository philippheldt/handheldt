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
  await saveSettings(stripe, { urlaub: value });
  return periods;
}

// Metadaten am Einstellungs-Produkt speichern (legt es beim ersten Mal an). Auch für Größentabellen und Push-Geräte.
export async function saveSettings(stripe, metadata) {
  try {
    await stripe.products.update(SETTINGS_ID, { metadata });
  } catch (error) {
    if (error?.code !== "resource_missing") throw error;
    await stripe.products.create({
      id: SETTINGS_ID,
      name: "handheldt Einstellungen (nicht löschen)",
      description: "Wird von der Website verwendet (Urlaubsmodus, Größentabellen, Benachrichtigungen). Bitte nicht aktivieren oder löschen.",
      active: false,
      metadata: Object.fromEntries(Object.entries(metadata).filter(([, v]) => v !== "")),
    });
  }
}

// Urlaub, der gerade läuft oder als nächstes kommt (oder null)
export function currentPeriod(periods, today = todayInGermany()) {
  return periods.find((p) => p.bis >= today) || null;
}

// Bestellschluss vor dem Urlaub: 16 Uhr am letzten Werktag (Mo–Fr, samstags wird nicht verschickt)
// vor dem ersten Urlaubstag. Was bis dahin bestellt wird, geht noch vor dem Urlaub raus.
export const CUTOFF_HOUR = 16;
export function cutoffDay(period) {
  let day = addDays(period.von, -1);
  while ([0, 6].includes(new Date(`${day}T12:00:00Z`).getUTCDay())) day = addDays(day, -1);
  return day;
}

// 16 Uhr deutscher Zeit an einem Tag als Zeitpunkt (Millisekunden), Sommer-/Winterzeit beachten
function berlinTime(iso, hour) {
  const guess = Date.parse(`${iso}T${String(hour).padStart(2, "0")}:00:00Z`);
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Berlin", hour: "2-digit", hourCycle: "h23" }).formatToParts(new Date(guess));
  const berlinHour = Number(parts.find((x) => x.type === "hour").value);
  return guess - (berlinHour - hour) * 3600000;
}
export const cutoffTime = (period) => berlinTime(cutoffDay(period), CUTOFF_HOUR);

const isoOf = (now) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(now);
const dayBefore = (a, b) => (a < b ? a : b);

// Spätester Versandtag für eine Bestellung zum Zeitpunkt now (vorrätig: 5 Werktage, gefertigt: 14 Tage).
// Vor dem Bestellschluss geht die Bestellung noch vor dem Urlaub raus (spätestens am Bestellschluss-Tag),
// danach werden die Urlaubstage übersprungen.
export function latestShipFor(now, { inStock }, periods) {
  const today = isoOf(now);
  const estimate = inStock ? { unit: "business_day", value: 5 } : { unit: "day", value: 14 };
  const normal = latestShipDay(today, estimate, []);
  const period = currentPeriod(periods, today);
  if (period && today < period.von && now.getTime() < cutoffTime(period)) {
    return dayBefore(normal, cutoffDay(period));
  }
  return latestShipDay(today, estimate, periods);
}

// Was der Shop gerade anzeigen soll. null = kein Urlaub in Sicht.
export function vacationInfo(periods, now = new Date()) {
  const today = isoOf(now);
  const period = currentPeriod(periods, today);
  if (!period) return null;
  const active = today >= period.von;
  const showBanner = active || today >= addDays(period.von, -period.vorlauf);
  const resume = nextShipDay(addDays(period.bis, 1), periods);
  const schluss = cutoffTime(period);
  const beforeCutoff = !active && now.getTime() < schluss;
  const standardText = active
    ? `Wir sind im Urlaub – Versand wieder ab ${formatShort(resume)}`
    : beforeCutoff
      ? `Urlaub vom ${formatShort(period.von)} bis ${formatShort(period.bis)} – Bestellungen bis ${formatShort(cutoffDay(period))}, ${CUTOFF_HOUR} Uhr gehen noch vorher raus`
      : `Ab ${formatShort(period.von)} sind wir im Urlaub – Versand wieder ab ${formatShort(resume)}`;

  // Spätester Versand, nur wenn der Urlaub ihn nach hinten schiebt (null = kein Hinweis nötig).
  // Werte für Bestellungen NACH dem Bestellschluss: vorher geht alles noch vor dem Urlaub raus, das
  // prüfen Kasse und Browser selbst mit "bestellschluss" (so stimmt es auch mit zwischengespeicherter
  // Antwort um 16 Uhr).
  const delayed = (estimate) => {
    const latest = latestShipDay(today, estimate, periods);
    return latest > latestShipDay(today, estimate, []) ? latest : null;
  };

  return {
    von: period.von,
    bis: period.bis,
    aktiv: active,
    versandAb: resume,
    // Zeitpunkt des Bestellschlusses (ms), damit der Browser auch mit zwischengespeicherter Antwort richtig umschaltet
    bestellschluss: schluss,
    bestellschlussTag: cutoffDay(period),
    banner: showBanner ? period.text || standardText : null,
    versandBis: {
      lager: delayed({ unit: "business_day", value: 5 }),
      gefertigt: delayed({ unit: "day", value: 14 }),
    },
  };
}

// Lieferzusage für die Kasse (Stripe delivery_estimate). Ohne Auswirkung des Urlaubs bleibt alles
// wie bisher (Werktage); sonst in Kalendertagen bis zum spätesten Versandtag.
export function deliveryEstimate({ allInStock, preorderDate }, periods, now = new Date()) {
  const today = isoOf(now);
  const daysBetween = (iso) => Math.max(1, Math.round((Date.parse(iso) - Date.parse(today)) / 86400000));
  if (preorderDate) {
    const ship = nextShipDay(preorderDate, periods);
    const days = daysBetween(ship);
    return { minimum: { unit: "day", value: days }, maximum: { unit: "day", value: days + 5 } };
  }
  const normal = allInStock
    ? { minimum: { unit: "business_day", value: 1 }, maximum: { unit: "business_day", value: 5 } }
    : { minimum: { unit: "day", value: 1 }, maximum: { unit: "day", value: 14 } };
  const latest = latestShipFor(now, { inStock: allInStock }, periods);
  if (latest === latestShipFor(now, { inStock: allInStock }, [])) return normal;
  // Vor dem Bestellschluss: frühestens morgen; danach (und im Urlaub) erst nach dem Urlaub
  const period = currentPeriod(periods, today);
  const afterCutoff = period && (today >= period.von || now.getTime() >= cutoffTime(period));
  const earliest = afterCutoff ? nextShipDay(addDays(period.bis, 1), periods) : addDays(today, 1);
  return {
    minimum: { unit: "day", value: Math.min(daysBetween(earliest), daysBetween(latest)) },
    maximum: { unit: "day", value: daysBetween(latest) },
  };
}
