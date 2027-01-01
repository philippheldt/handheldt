// netlify/lib/push.js
// Push-Benachrichtigungen aufs Handy bei neuen Bestellungen und Anfragen (Web Push, ohne Zusatzdienst).
// Eingeschaltet wird je Gerät in der Bestellübersicht (bestellungen.html → „Mitteilungen“),
// verschickt aus stripe-webhook.js, cash-order.js und submission-created.js. Anzeige auf dem Gerät: src/push-sw.js.
// Die Geräte stehen am ausgeblendeten Produkt "handheldt_einstellungen" (siehe netlify/lib/urlaub.js),
// je Gerät ein Metadatum push_<kennung> = "<p256dh> <auth> <endpoint>".
import { createECDH, createHash, createHmac } from "node:crypto";
import webpush from "web-push";
import { SETTINGS_ID, saveSettings } from "./urlaub.js";

const PREFIX = "push_";
// Stripe: höchstens 50 Metadaten je Produkt, bis zu 40 davon belegen die Größentabellen
const MAX_DEVICES = 8;
const PAGE = "/bestellungen.html";
// Nur die Push-Dienste der Browser, damit der Server nichts an fremde Adressen schickt
const PUSH_HOSTS = [".push.apple.com", "fcm.googleapis.com", ".push.services.mozilla.com", ".notify.windows.com"];

// Schlüsselpaar für Web Push (VAPID), fest aus dem Stripe-Schlüssel abgeleitet: so ist keine weitere
// Netlify-Variable nötig. Wird der Stripe-Schlüssel getauscht, melden sich die Geräte beim nächsten
// Öffnen der Bestellübersicht automatisch neu an.
let keys = null;
function vapidKeys() {
  if (keys) return keys;
  const secret = process.env.STRIPE_SECRET_KEY;
  if (!secret) throw new Error("STRIPE_SECRET_KEY fehlt.");
  const privateKey = createHmac("sha256", secret).update("handheldt web push vapid v1").digest();
  const ecdh = createECDH("prime256v1");
  ecdh.setPrivateKey(privateKey);
  keys = { publicKey: ecdh.getPublicKey().toString("base64url"), privateKey: privateKey.toString("base64url") };
  return keys;
}

export const pushKey = () => vapidKeys().publicKey;

const keyFor = (endpoint) => PREFIX + createHash("sha256").update(endpoint).digest("hex").slice(0, 16);

function checkEndpoint(endpoint) {
  let url = null;
  try { url = new URL(endpoint); } catch {}
  const known = url?.protocol === "https:" && !url.port &&
    PUSH_HOSTS.some((host) => (host.startsWith(".") ? url.hostname.endsWith(host) : url.hostname === host));
  if (!known) throw new Error("Dieser Browser wird für Benachrichtigungen nicht unterstützt.");
}

async function loadDevices(stripe) {
  let metadata = {};
  try {
    metadata = (await stripe.products.retrieve(SETTINGS_ID)).metadata || {};
  } catch (error) {
    if (error?.code !== "resource_missing") throw error;
  }
  return Object.entries(metadata)
    .filter(([key]) => key.startsWith(PREFIX))
    .map(([key, value]) => {
      const [p256dh, auth, endpoint] = value.split(" ");
      return { key, value, subscription: { endpoint, keys: { p256dh, auth } } };
    });
}

// An ein Gerät schicken. true = angenommen, sonst Fehler; abgemeldete Geräte werden ausgetragen.
async function sendTo(stripe, device, message) {
  const { publicKey, privateKey } = vapidKeys();
  try {
    await webpush.sendNotification(device.subscription, JSON.stringify({ url: PAGE, ...message }), {
      vapidDetails: { subject: "https://handheldt.de", publicKey, privateKey },
      TTL: 24 * 60 * 60,
      urgency: "high",
      timeout: 4000,
    });
  } catch (error) {
    if ([404, 410].includes(error.statusCode)) await saveSettings(stripe, { [device.key]: "" });
    throw error;
  }
}

// Gerät anmelden. test: gleich eine Probe-Benachrichtigung schicken.
export async function subscribe(stripe, { endpoint, p256dh, auth, test } = {}) {
  checkEndpoint(endpoint);
  if (!/^[\w-]{80,100}$/.test(p256dh || "") || !/^[\w-]{20,30}$/.test(auth || "")) throw new Error("Ungültige Anmeldung.");
  const value = `${p256dh} ${auth} ${endpoint}`;
  if (value.length > 500) throw new Error("Dieser Browser wird für Benachrichtigungen nicht unterstützt.");

  const key = keyFor(endpoint);
  const devices = await loadDevices(stripe);
  if (!devices.some((d) => d.key === key && d.value === value)) {
    if (devices.filter((d) => d.key !== key).length >= MAX_DEVICES) {
      throw new Error(`Höchstens ${MAX_DEVICES} Geräte. Bitte erst auf einem anderen Gerät ausschalten.`);
    }
    await saveSettings(stripe, { [key]: value });
  }
  if (test) {
    await sendTo(stripe, { key, subscription: { endpoint, keys: { p256dh, auth } } }, {
      title: "Mitteilungen sind an",
      body: "So melden sich ab jetzt neue Bestellungen und Anfragen.",
      tag: "test",
    });
  }
}

export async function unsubscribe(stripe, endpoint) {
  const key = keyFor(String(endpoint || ""));
  if ((await loadDevices(stripe)).some((d) => d.key === key)) await saveSettings(stripe, { [key]: "" });
}

// An alle Geräte melden. Wirft nie: eine Bestellung oder Anfrage darf daran nicht scheitern.
async function notifyAll(stripe, message) {
  try {
    const devices = await loadDevices(stripe);
    const results = await Promise.allSettled(devices.map((device) => sendTo(stripe, device, message)));
    for (const { reason } of results.filter((r) => r.status === "rejected")) {
      console.error("Push fehlgeschlagen:", reason.statusCode || "", reason.body || reason.message);
    }
  } catch (error) {
    console.error("Push fehlgeschlagen:", error);
  }
}

// positionen: ["2× Der Fels · Größe M", …], summe in Cent
export async function notifyOrder(stripe, { id, name, summe, positionen, bar = false }) {
  const betrag = `${(summe / 100).toFixed(2).replace(".", ",")} €`;
  await notifyAll(stripe, {
    title: `Neue Bestellung: ${betrag}${bar ? " (bar bei Abholung)" : ""}`,
    body: [name, positionen.join(", ")].filter(Boolean).join("\n").slice(0, 400),
    tag: id,
  });
}

// anfrage: siehe toInquiry() in anfragen.js
export async function notifyInquiry(stripe, anfrage) {
  const value = (name) => anfrage.angaben.find((x) => x.name === name)?.wert || "";
  const text = anfrage.art === "konfigurator"
    // „20 Stück (M: 12, L: 8)“: Größen weglassen
    ? [value("Produkt"), value("Farbe"), value("Menge").replace(/ \(.*\)$/, "")].filter(Boolean).join(", ")
    : anfrage.nachricht.replace(/\s+/g, " ");
  await notifyAll(stripe, {
    title: `Neue Anfrage: ${anfrage.name.slice(0, 80) || "ohne Namen"}`,
    body: Array.from(text).slice(0, 160).join(""),
    tag: `anfrage-${anfrage.id}`,
    url: `${PAGE}#anfragen`,
  });
}
