// netlify/lib/groessentabellen.js
// Größentabellen für die Produktseite (Link „Größentabelle“ neben der Größenauswahl).
// Gepflegt in der Bestellübersicht (Tab „Produkte“ → „Größentabellen“), gespeichert in Stripe am
// ausgeblendeten Produkt "handheldt_einstellungen" (siehe netlify/lib/urlaub.js). Stripe erlaubt nur
// 500 Zeichen je Metadatum, deshalb steht das JSON in Stücken unter groessentabellen_0, _1, …
// Solange dort nichts gespeichert ist, gelten die Tabellen aus src/groessentabellen.json.
//
// Eine Tabelle: { name, form, hinweis, groessen: ["S", "M"], masse: [{ kuerzel, name, beschreibung, werte: [51, 53] }] }
//   form   Skizze mit den Messpunkten A, B, C: "hoodie", "sweater", "tshirt" oder "" (keine Skizze)
//   werte  in cm, in der Reihenfolge von groessen (null = kein Wert)
import { SETTINGS_ID, saveSettings } from "./urlaub.js";

const PREFIX = "groessentabellen_";
const CHUNK = 500;
// Stripe: höchstens 50 Metadaten je Produkt, ein paar bleiben für andere Einstellungen frei
const MAX_CHUNKS = 40;
export const FORMS = ["hoodie", "sweater", "tshirt"];

const str = (value, max) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const number = (value) => {
  const n = typeof value === "number" ? value : parseFloat(String(value ?? "").trim().replace(",", "."));
  return Number.isFinite(n) && n >= 0 && n < 1000 ? Math.round(n * 10) / 10 : null;
};

export function cleanCharts(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("Größentabellen fehlen.");
  const entries = Object.entries(raw);
  if (entries.length > 20) throw new Error("Höchstens 20 Größentabellen.");
  const charts = {};
  for (const [key, chart] of entries) {
    const id = str(key, 30).toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) throw new Error(`Ungültiges Kürzel „${key}“ (nur a–z, 0–9 und Bindestrich).`);
    const name = str(chart?.name, 40) || id;
    const groessen = (Array.isArray(chart?.groessen) ? chart.groessen : []).map((g) => str(g, 10).replace(/[,:/]/g, "")).filter(Boolean);
    if (!groessen.length) throw new Error(`${name}: Bitte mindestens eine Größe eintragen.`);
    if (groessen.length > 15) throw new Error(`${name}: Höchstens 15 Größen.`);
    if (new Set(groessen.map((g) => g.toUpperCase())).size !== groessen.length) throw new Error(`${name}: Jede Größe nur einmal.`);
    const masse = (Array.isArray(chart?.masse) ? chart.masse : [])
      .map((m) => ({
        kuerzel: str(m?.kuerzel, 3),
        name: str(m?.name, 30),
        beschreibung: str(m?.beschreibung, 160),
        werte: groessen.map((_, i) => number(m?.werte?.[i])),
      }))
      .filter((m) => m.name);
    if (!masse.length) throw new Error(`${name}: Bitte mindestens ein Maß eintragen.`);
    if (masse.length > 8) throw new Error(`${name}: Höchstens 8 Maße.`);
    charts[id] = { name, form: FORMS.includes(chart?.form) ? chart.form : "", hinweis: str(chart?.hinweis, 200), groessen, masse };
  }
  return charts;
}

// Gespeicherte Tabellen oder null (dann gilt src/groessentabellen.json)
export async function loadCharts(stripe) {
  try {
    const meta = (await stripe.products.retrieve(SETTINGS_ID)).metadata || {};
    if (!meta[`${PREFIX}0`]) return null;
    let text = "";
    for (let i = 0; meta[`${PREFIX}${i}`]; i++) text += meta[`${PREFIX}${i}`];
    return JSON.parse(text);
  } catch (error) {
    // Noch nie gespeichert oder kaputt: Standard-Tabellen (Shop soll deswegen nie ausfallen)
    if (error?.code !== "resource_missing") console.error("Größentabellen konnten nicht geladen werden:", error.message);
    return null;
  }
}

export async function saveCharts(stripe, raw) {
  const charts = cleanCharts(raw);
  const chars = Array.from(JSON.stringify(charts));
  const chunks = [];
  // Stücke nie an einem Leerzeichen trennen (falls Stripe Werte am Rand kürzt)
  for (let i = 0; i < chars.length; ) {
    let end = Math.min(i + CHUNK, chars.length);
    while (end < chars.length && end > i + 1 && (/\s/.test(chars[end - 1]) || /\s/.test(chars[end]))) end--;
    chunks.push(chars.slice(i, end).join(""));
    i = end;
  }
  if (chunks.length > MAX_CHUNKS) throw new Error("Zu viele oder zu lange Größentabellen – bitte Beschreibungen kürzen.");
  // Alte Stücke, die übrig bleiben, löschen ("" entfernt ein Metadatum)
  let old = [];
  try {
    old = Object.keys((await stripe.products.retrieve(SETTINGS_ID)).metadata || {}).filter((k) => k.startsWith(PREFIX));
  } catch (error) {
    if (error?.code !== "resource_missing") throw error;
  }
  const metadata = Object.fromEntries(old.map((k) => [k, ""]));
  chunks.forEach((chunk, i) => (metadata[`${PREFIX}${i}`] = chunk));
  await saveSettings(stripe, metadata);
  return charts;
}
