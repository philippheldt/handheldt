// netlify/functions/orders.js
// Interne Bestellübersicht (handheldt.de/bestellungen.html).
// GET  -> alle bezahlten Shop-Bestellungen und separat abgerechneten Rechnungen aus Stripe
// POST -> Bestellung als verschickt / nicht verschickt markieren, interne Notiz speichern,
//         Abholung: erst { abholbereit: true, mail } (Mail „liegt zur Abholung bereit“), dann { versendet: true } = abgeholt,
//         mit { aktion: "urlaub", urlaub: [...] } geplante Urlaube speichern (Urlaubsmodus, netlify/lib/urlaub.js)
// POST { aktion: "push_an", endpoint, p256dh, auth, test } / { aktion: "push_aus", endpoint } -> Push-Benachrichtigungen
//         für dieses Gerät ein- oder ausschalten (netlify/lib/push.js)
// GET ?groessentabellen=1 -> gespeicherte Größentabellen (null = Standard aus src/groessentabellen.json),
// POST { aktion: "groessentabellen", tabellen: {...} } -> alle Größentabellen speichern (netlify/lib/groessentabellen.js)
// GET ?anfragen=1 -> Anfragen aus dem Textil-Konfigurator (netlify/lib/anfragen.js)
// GET ?bestand=1 -> Bestandsliste aller Shop-Produkte; POST { aktion: "bestand", produktId, bestand, vorher }
//         speichert das Metadatum "bestand" (Schreibweise wie in SHOP-ANLEITUNG.md, leer = unbegrenzt)
// POST { aktion: "produkt", produktId?, produkt, bestand?, vorher? } -> Produkt anlegen/bearbeiten (Tab „Produkte“),
//      { aktion: "archivieren", produktId, aktiv }, { aktion: "bild", name, typ, daten } -> Hauptbild hochladen
// POST { aktion: "rechnung", ... } -> Rechnung von Hand anlegen (Tab „Rechnung“): Shop-Produkte (Bestand wird
//         abgezogen, Preis darf abweichen) und freie Positionen; erscheint danach als Bestellung in der Übersicht
// Zugriff nur mit dem Passwort aus der Netlify-Variable BESTELLUNGEN_PASSWORT (Header x-passwort).
// Der Versandstatus steht in Stripe: bei Shop-Bestellungen am Zahlungsvorgang (PaymentIntent),
// bei Rechnungen an der Rechnung, jeweils in den Metadaten "versendet" und "notiz".
import { createHash, timingSafeEqual } from "node:crypto";
import Stripe from "stripe";
import { changeStock, formatStock, parseStock, toShopProduct } from "../lib/catalog.js";
import { loadEur } from "../lib/eur.js";
import { buildEurWorkbook } from "../lib/eur-xlsx.js";
import { pushKey, subscribe, unsubscribe } from "../lib/push.js";
import { buildMail, mailAktiv, sendMail } from "../lib/versandmail.js";
import { versandVorschlag } from "../lib/versand.js";
import { loadUrlaub, saveUrlaub } from "../lib/urlaub.js";
import { loadInquiries } from "../lib/anfragen.js";
import { loadEarlier } from "../lib/fruehere-einnahmen.js";
import { loadCharts, saveCharts } from "../lib/groessentabellen.js";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

const MAX_ORDERS = 500;
const json = (statusCode, body) => ({
  statusCode,
  headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  body: JSON.stringify(body),
});

function authorized(event) {
  const expected = process.env.BESTELLUNGEN_PASSWORT;
  if (!expected) return null;
  const given = event.headers["x-passwort"] || "";
  // Hash vergleichen, damit unterschiedliche Längen nichts verraten
  const hash = (value) => createHash("sha256").update(value).digest();
  return timingSafeEqual(hash(given), hash(expected));
}

function addressOf(details) {
  if (!details?.address) return null;
  const a = details.address;
  return {
    name: details.name || "",
    zeile1: a.line1 || "",
    zeile2: a.line2 || "",
    plz: a.postal_code || "",
    ort: a.city || "",
    land: a.country || "",
  };
}

// Datum als "2026-11-25" in deutscher Zeit
const isoDay = (date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(date);

// Zusage aus der Kasse (z. B. 1–5 Werktage, 1–14 Tage) ab Bestelldatum weiterzählen.
// Werktage wie in den AGB (§ 5) im üblichen Sinn: Montag bis Samstag, gezählt ab dem Tag nach der
// Bestellung. Bestellung am Montag + 5 Werktage = Samstag. Feiertage werden nicht berücksichtigt.
function addEstimate(createdSec, { unit, value }) {
  // Mit dem Kalendertag in deutscher Zeit rechnen (Mittag, damit Zeitzonen nichts verschieben)
  const date = new Date(`${isoDay(new Date(createdSec * 1000))}T12:00:00Z`);
  if (unit === "business_day") {
    let left = value;
    while (left > 0) {
      date.setUTCDate(date.getUTCDate() + 1);
      if (date.getUTCDay() !== 0) left -= 1;
    }
  } else if (unit === "week") date.setUTCDate(date.getUTCDate() + 7 * value);
  else if (unit === "month") date.setUTCMonth(date.getUTCMonth() + value);
  else if (unit === "hour") date.setUTCHours(date.getUTCHours() + value);
  else date.setUTCDate(date.getUTCDate() + value);
  return isoDay(date);
}

// Bis wann die Bestellung raus sein muss:
// Vorbestellung -> Versanddatum der Vorbestellung, sonst -> späteste Lieferzusage an der Kasse.
// Abholung hat keine Frist.
function deadlineFor(session, rate, abholung) {
  if (abholung) return "";
  if (session.metadata?.vorbestellung) return session.metadata.vorbestellung;
  const max = rate?.delivery_estimate?.maximum;
  return addEstimate(session.created, max || { unit: "business_day", value: 5 });
}

async function loadSessionOrders() {
  const sessions = await stripe.checkout.sessions
    .list({ status: "complete", limit: 100, expand: ["data.payment_intent.latest_charge", "data.shipping_cost.shipping_rate"] })
    .autoPagingToArray({ limit: MAX_ORDERS });

  // Nur Bestellungen, die bezahlt sind oder deren Zahlung noch läuft (z. B. Lastschrift).
  // Storniert, fehlgeschlagen oder komplett erstattet: nicht anzeigen.
  const relevant = sessions
    .map((session) => {
      const pi = typeof session.payment_intent === "object" ? session.payment_intent : null;
      const charge = pi && typeof pi.latest_charge === "object" ? pi.latest_charge : null;
      const paid = ["paid", "no_payment_required"].includes(session.payment_status);
      const pending = pi?.status === "processing";
      if (pi && ["canceled", "requires_payment_method"].includes(pi.status)) return null;
      if (!paid && !pending) return null;
      if (charge?.refunded) return null;
      return { session, pi, paid, erstattet: charge?.amount_refunded || 0 };
    })
    .filter(Boolean);

  const orders = [];
  // Positionen in kleinen Gruppen laden, damit Stripe nicht drosselt
  for (let i = 0; i < relevant.length; i += 8) {
    const batch = relevant.slice(i, i + 8);
    const results = await Promise.all(
      batch.map(async ({ session, pi, paid, erstattet }) => {
        const lineItems = await stripe.checkout.sessions
          .listLineItems(session.id, { limit: 100, expand: ["data.price.product"] })
          .autoPagingToArray({ limit: 100 });

        const positionen = [];
        let spende = 0;
        for (const item of lineItems) {
          const product = item.price?.product || {};
          const meta = product.metadata || {};
          if (meta.spende === "ja") {
            spende += item.amount_total;
            continue;
          }
          positionen.push({
            produktId: meta.product_id || null,
            name: product.name || item.description,
            groesse: meta.groesse || "",
            farbe: meta.farbe || "",
            variante: meta.variante || "",
            menge: item.quantity,
            betrag: item.amount_total,
          });
        }

        const shipping = session.collected_information?.shipping_details || session.shipping_details;
        const rate = typeof session.shipping_cost?.shipping_rate === "object" ? session.shipping_cost.shipping_rate : null;
        const abholung = /abholung/i.test(rate?.display_name || "");
        return {
          art: "shop",
          id: session.id,
          nummer: pi ? pi.id.slice(-8).toUpperCase() : session.id.slice(-8).toUpperCase(),
          datum: session.created,
          bezahlt: paid,
          kunde: session.customer_details?.name || shipping?.name || "",
          email: session.customer_details?.email || "",
          telefon: session.customer_details?.phone || "",
          adresse: addressOf(shipping) || addressOf(session.customer_details),
          vorbestellung: session.metadata?.vorbestellung || "",
          versandkosten: session.shipping_cost?.amount_total ?? session.total_details?.amount_shipping ?? 0,
          // Rabatt durch Gutscheincode (steckt schon in den Positionsbeträgen und der Summe)
          rabatt: session.total_details?.amount_discount || 0,
          // Gewählte Versandart an der Kasse, z. B. "DHL Versand" oder "Abholung in Teningen (nach Absprache)"
          versandart: rate?.display_name || "",
          abholung,
          frist: deadlineFor(session, rate, abholung),
          spende,
          summe: session.amount_total,
          erstattet,
          positionen,
          // Versandstatus am Zahlungsvorgang; kostenlose Bestellungen (z. B. 100-%-Gutschein) haben
          // keinen, dort steht er an der Checkout-Session selbst
          versendet: (pi || session).metadata?.versendet || "",
          abholbereit: (pi || session).metadata?.abholbereit || "",
          notiz: (pi || session).metadata?.notiz || "",
          sendungsnummer: (pi || session).metadata?.sendungsnummer || "",
          versandmail: (pi || session).metadata?.versandmail || "",
          stripeUrl: pi
            ? `https://dashboard.stripe.com/payments/${pi.id}`
            : `https://dashboard.stripe.com/checkout/sessions/${session.id}`,
        };
      }),
    );
    orders.push(...results.filter(Boolean));
  }
  return orders;
}

async function loadInvoiceOrders() {
  // Separat abgerechnete Bestellungen (z. B. Büchertisch), nicht Abos
  const invoices = await stripe.invoices
    .list({ limit: 100, expand: ["data.customer"] })
    .autoPagingToArray({ limit: MAX_ORDERS });

  const relevant = invoices
    // Offen oder bezahlt; per Gutschrift komplett zurückgenommene Rechnungen ausblenden
    .filter((inv) => ["open", "paid"].includes(inv.status) && inv.billing_reason === "manual")
    .filter((inv) => (inv.post_payment_credit_notes_amount || 0) + (inv.pre_payment_credit_notes_amount || 0) < inv.total);

  // Rechnungspositionen dem Shop-Produkt zuordnen, damit sie in der Produktübersicht mit den
  // Shop-Bestellungen zusammengezählt werden (z. B. "Siehe dein König | Gold – Postkarte (Großbestellung)"
  // gehört zu "Siehe dein König | Gold"). Verknüpft über das Produkt am Rechnungspreis bzw. dessen
  // Metadatum product_id; ohne Verknüpfung bleibt der Text der Position.
  const lineProduct = (line) => line.pricing?.price_details?.product || line.price?.product || null;
  const ids = [...new Set(relevant.flatMap((inv) => inv.lines.data.map(lineProduct)).filter((id) => typeof id === "string"))];
  const products = new Map();
  for (let i = 0; i < ids.length; i += 100) {
    const page = await stripe.products.list({ ids: ids.slice(i, i + 100), limit: 100 });
    for (const product of page.data) products.set(product.id, product);
  }
  const shopProductFor = (line) => {
    const product = products.get(lineProduct(line));
    if (!product) return null;
    if (product.active) return product;
    return products.get(product.metadata?.product_id) || (product.metadata?.product_id ? { id: product.metadata.product_id, name: product.name } : null);
  };

  return relevant
    .map((inv) => {
      const customer = typeof inv.customer === "object" ? inv.customer : null;
      const shipping = inv.customer_shipping || customer?.shipping;
      return {
        art: "rechnung",
        id: inv.id,
        nummer: inv.number || inv.id.slice(-8).toUpperCase(),
        datum: inv.status_transitions?.finalized_at || inv.created,
        bezahlt: inv.status === "paid",
        kunde: inv.customer_name || customer?.name || "",
        email: inv.customer_email || "",
        telefon: inv.customer_phone || "",
        ansprechpartner: shipping?.name && shipping.name !== inv.customer_name ? shipping.name : "",
        adresse: addressOf(shipping) || addressOf({ name: inv.customer_name, address: inv.customer_address }),
        vorbestellung: inv.metadata?.vorbestellung || "",
        versandkosten: 0,
        // Aus dem Shop mit „Abholen und bar bezahlen“ bestellt (netlify/functions/cash-order.js)
        barzahlung: inv.metadata?.barzahlung === "ja",
        versandart: inv.metadata?.barzahlung === "ja" ? "Abholung in Teningen – Barzahlung" : "",
        rabatt: inv.total_discount_amounts?.reduce((sum, d) => sum + d.amount, 0) || 0,
        abholung: inv.metadata?.abholung === "ja",
        // In der Bestellübersicht von Hand angelegt (Tab „Rechnung“)
        manuell: inv.metadata?.manuell === "ja",
        pdf: inv.invoice_pdf || "",
        frist: "",
        spende: 0,
        summe: inv.total,
        erstattet: inv.post_payment_credit_notes_amount || 0,
        positionen: inv.lines.data.map((line) => {
          const shop = shopProductFor(line);
          const text = line.description || "Position";
          return {
          produktId: shop?.id || null,
          name: shop?.name || text,
          // Eigener Text der Rechnungsposition, falls er vom Produktnamen abweicht
          hinweis: shop && shop.name !== text && !line.metadata?.product_id ? text : "",
          groesse: line.metadata?.groesse || "",
          farbe: line.metadata?.farbe || "",
          variante: line.metadata?.variante || "",
          menge: line.quantity || 1,
          betrag: line.amount,
          };
        }),
        versendet: inv.metadata?.versendet || "",
        abholbereit: inv.metadata?.abholbereit || "",
        sendungsnummer: inv.metadata?.sendungsnummer || "",
        versandmail: inv.metadata?.versandmail || "",
        notiz: inv.metadata?.notiz || "",
        stripeUrl: `https://dashboard.stripe.com/invoices/${inv.id}`,
      };
    });
}

// Barzahlung bei Abholung: als bar bezahlt markieren oder stornieren (Bestand wird zurückgebucht).
// Von Hand angelegte Rechnungen: als bezahlt markieren (Überweisung, bar) oder stornieren.
async function cashAction(id, aktion) {
  if (!/^in_[A-Za-z0-9]+$/.test(id)) throw new Error("Ungültige Rechnung.");
  const inv = await stripe.invoices.retrieve(id);
  const cash = inv.metadata?.barzahlung === "ja";
  const manual = inv.metadata?.manuell === "ja";
  if (!cash && !manual) throw new Error("Diese Rechnung kann hier nicht geändert werden.");
  if (aktion === "bar_bezahlt" && !cash) throw new Error("Das ist keine Barzahlungs-Bestellung.");
  if (aktion === "bezahlt" && !manual) throw new Error("Diese Rechnung wurde nicht hier angelegt.");
  if (inv.status !== "open") throw new Error("Die Rechnung ist nicht mehr offen.");

  if (aktion === "bezahlt") {
    const paid = await stripe.invoices.pay(id, { paid_out_of_band: true });
    return { bezahlt: paid.status === "paid" };
  }

  if (aktion === "bar_bezahlt") {
    // Bar bezahlt heißt hier: bei der Abholung bezahlt, also auch gleich als abgeholt markieren
    const paid = await stripe.invoices.pay(id, { paid_out_of_band: true });
    const versendet = new Date().toISOString().slice(0, 10);
    await stripe.invoices.update(id, { metadata: { versendet } });
    return { bezahlt: paid.status === "paid", versendet };
  }

  // Stornieren: Rechnung ungültig machen, reservierten Bestand zurückbuchen
  await stripe.invoices.voidInvoice(id);
  if (inv.metadata?.bestand_abgezogen === "ja") {
    const lines = await stripe.invoices.listLineItems(id, { limit: 100 }).autoPagingToArray({ limit: 100 });
    await changeStock(
      stripe,
      lines.map((line) => ({
        productId: line.metadata?.product_id,
        choice: { size: line.metadata?.groesse, color: line.metadata?.farbe, variant: line.metadata?.variante },
        quantity: line.quantity || 1,
      })),
      1,
    );
    await stripe.invoices.update(id, { metadata: { bestand_abgezogen: "zurueckgebucht" } });
  }
  return { storniert: true };
}

// ---------- Rechnung von Hand anlegen (Tab „Rechnung“) ----------
const text = (value, max) => (typeof value === "string" ? value.trim().slice(0, max) : "");
const LAENDER = ["DE", "AT", "CH", "LU", "NL", "BE", "FR", "IT", "DK", "PL", "CZ"];

// Positionen prüfen. Shop-Produkt: { art: "shop", produktId, groesse, farbe, variante, menge, preis }
// Freie Position: { art: "frei", name, menge, preis }. Preise in Cent je Stück.
async function checkInvoiceLines(list) {
  if (!Array.isArray(list) || list.length === 0) throw new Error("Bitte mindestens eine Position eintragen.");
  if (list.length > 50) throw new Error("Höchstens 50 Positionen.");
  const lines = [];
  for (const [index, raw] of list.entries()) {
    const nr = `Position ${index + 1}`;
    const menge = Number(raw?.menge);
    const preis = Number(raw?.preis);
    if (!Number.isInteger(menge) || menge < 1 || menge > 9999) throw new Error(`${nr}: Anzahl fehlt oder ist ungültig.`);
    if (!Number.isInteger(preis) || preis < 0 || preis > 10000000) throw new Error(`${nr}: Preis fehlt oder ist ungültig.`);

    if (raw.art === "frei") {
      const name = text(raw.name, 200);
      if (!name) throw new Error(`${nr}: Bitte eine Bezeichnung eintragen.`);
      lines.push({ art: "frei", name, menge, preis });
      continue;
    }

    if (!/^prod_[A-Za-z0-9]+$/.test(String(raw.produktId))) throw new Error(`${nr}: Bitte ein Produkt auswählen.`);
    const product = await stripe.products.retrieve(raw.produktId, { expand: ["default_price"] });
    if (!product.default_price || typeof product.default_price !== "object") throw new Error(`${nr}: Produkt hat keinen Preis.`);
    const shop = toShopProduct(product);
    const choice = { size: text(raw.groesse, 60), color: text(raw.farbe, 60), variant: text(raw.variante, 60) };
    if (shop.sizes.length && !shop.sizes.includes(choice.size)) throw new Error(`${nr}: Bitte eine Größe wählen.`);
    if (shop.colors.length && !shop.colors.some((c) => c.name === choice.color)) throw new Error(`${nr}: Bitte eine Farbe wählen.`);
    if (shop.variants.length && !shop.variants.includes(choice.variant)) throw new Error(`${nr}: Bitte eine Variante wählen.`);
    if (!shop.sizes.length) choice.size = "";
    if (!shop.colors.length) choice.color = "";
    if (!shop.variants.length) choice.variant = "";
    const listenpreis =
      shop.unitAmount +
      (shop.surcharges.size[choice.size] || 0) +
      (shop.surcharges.color[choice.color] || 0) +
      (shop.surcharges.variant[choice.variant] || 0);
    const options = [choice.size && `Größe ${choice.size}`, choice.color, choice.variant].filter(Boolean);
    lines.push({ art: "shop", product, choice, menge, preis, listenpreis, name: [product.name, ...options].join(" · ") });
  }
  return lines;
}

async function createInvoice(body) {
  const kunde = body.kunde || {};
  const name = text(kunde.name, 80);
  const email = text(kunde.email, 120);
  if (name.length < 2) throw new Error("Bitte einen Namen oder eine Firma eintragen.");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Die E-Mail-Adresse ist ungültig.");
  const address = {
    line1: text(kunde.strasse, 120),
    line2: text(kunde.zusatz, 120),
    postal_code: text(kunde.plz, 12),
    city: text(kunde.ort, 80),
    country: LAENDER.includes(kunde.land) ? kunde.land : "DE",
  };
  const hasAddress = Boolean(address.line1 || address.city);
  const paid = body.zahlung === "bezahlt";
  const days = Math.min(90, Math.max(1, Math.floor(Number(body.tage)) || 14));
  const delivery = ["versand", "abholung", "uebergeben"].includes(body.lieferung) ? body.lieferung : "versand";
  const memo = text(body.text, 500);
  const wantsMail = Boolean(body.mail) && !paid;
  if (wantsMail && !email) throw new Error("Für den Versand per E-Mail fehlt die E-Mail-Adresse.");

  const lines = await checkInvoiceLines(body.positionen);

  const customer = await stripe.customers.create({
    name,
    ...(email && { email }),
    ...(hasAddress && { address }),
    ...(hasAddress && delivery === "versand" && { shipping: { name, address } }),
    preferred_locales: ["de"],
    metadata: { quelle: "Bestellübersicht – Rechnung von Hand" },
  });

  // Stripe verlangt für „send_invoice“ eine E-Mail-Adresse am Kunden. Ohne E-Mail: „charge_automatically“
  // ohne Zahlungsmittel und mit auto_advance: false – Stripe zieht dann nichts ein, die Rechnung bleibt offen,
  // bis sie in der Übersicht als bezahlt markiert wird. Das Zahlungsziel steht dann im Rechnungstext.
  const byMail = Boolean(email);
  const description = [memo, !byMail && !paid && `Zahlbar innerhalb von ${days} Tagen.`].filter(Boolean).join("\n\n");
  let invoice = await stripe.invoices.create({
    customer: customer.id,
    collection_method: byMail ? "send_invoice" : "charge_automatically",
    ...(byMail && { days_until_due: days }),
    auto_advance: false,
    pending_invoice_items_behavior: "exclude",
    ...(description && { description }),
    footer: "Gemäß § 19 UStG wird keine Umsatzsteuer berechnet. Es gelten die AGB von handheldt (handheldt.de/agb.html).",
    metadata: {
      manuell: "ja",
      ...(delivery !== "versand" && { abholung: "ja" }),
    },
  });

  try {
    for (const line of lines) {
      if (line.art === "frei") {
        await stripe.invoiceItems.create({
          customer: customer.id,
          invoice: invoice.id,
          currency: "eur",
          quantity: line.menge,
          unit_amount_decimal: String(line.preis),
          description: line.name,
          metadata: { frei: "ja" },
        });
        continue;
      }
      await stripe.invoiceItems.create({
        customer: customer.id,
        invoice: invoice.id,
        quantity: line.menge,
        price_data: { currency: "eur", product: line.product.id, unit_amount: line.preis },
        description: line.name,
        metadata: {
          product_id: line.product.id,
          groesse: line.choice.size,
          farbe: line.choice.color,
          variante: line.choice.variant,
          ...(line.preis !== line.listenpreis && { listenpreis: String(line.listenpreis) }),
        },
      });
    }
    invoice = await stripe.invoices.finalizeInvoice(invoice.id, { auto_advance: false });
  } catch (error) {
    // Halb angelegte Rechnung wieder entfernen, damit nichts Falsches in Stripe stehen bleibt
    await stripe.invoices.del(invoice.id).catch(() => {});
    throw error;
  }

  // Ab hier steht die Rechnung. Fehler danach nur melden, damit sie nicht doppelt angelegt wird.
  const hinweise = [];
  const shopLines = lines.filter((line) => line.art === "shop");
  if (shopLines.length) {
    try {
      await changeStock(
        stripe,
        shopLines.map((line) => ({ productId: line.product.id, choice: line.choice, quantity: line.menge })),
        -1,
      );
      await stripe.invoices.update(invoice.id, { metadata: { bestand_abgezogen: "ja" } });
    } catch (error) {
      console.error("Bestand konnte nicht abgezogen werden:", error);
      hinweise.push("Bestand konnte nicht abgezogen werden, bitte im Tab „Bestand“ prüfen.");
    }
  }
  if (delivery === "uebergeben") {
    await stripe.invoices.update(invoice.id, { metadata: { versendet: today() } }).catch(() => hinweise.push("Konnte nicht als übergeben markiert werden."));
  }
  if (wantsMail) {
    try {
      await stripe.invoices.sendInvoice(invoice.id);
    } catch (error) {
      console.error("Rechnung konnte nicht verschickt werden:", error);
      hinweise.push("Rechnung konnte nicht per E-Mail verschickt werden.");
    }
  }
  if (paid) {
    try {
      invoice = await stripe.invoices.pay(invoice.id, { paid_out_of_band: true });
    } catch (error) {
      console.error("Rechnung konnte nicht als bezahlt markiert werden:", error);
      hinweise.push("Konnte nicht als bezahlt markiert werden, bitte in der Bestellung nachholen.");
    }
  }
  // PDF-Link ist erst nach dem Abschließen sicher da
  if (!invoice.invoice_pdf) invoice = await stripe.invoices.retrieve(invoice.id).catch(() => invoice);

  return {
    id: invoice.id,
    nummer: invoice.number || "",
    summe: invoice.total,
    bezahlt: invoice.status === "paid",
    pdf: invoice.invoice_pdf || "",
    link: invoice.hosted_invoice_url || "",
    stripeUrl: `https://dashboard.stripe.com/invoices/${invoice.id}`,
    mail: wantsMail && !hinweise.some((h) => h.includes("E-Mail")),
    hinweise,
  };
}

// Bestandsliste: alle Shop-Produkte mit Optionen und Bestand, dazu alles fürs Bearbeiten (Tab „Produkte“).
// Aktive Produkte für Bestand, Rechnungsformular und Bearbeiten; archivierte separat zum Wiederherstellen.
const isShopPrice = (p) =>
  p.default_price && typeof p.default_price === "object" && p.default_price.type === "one_time" && p.default_price.currency === "eur";

function stockEntry(product) {
  const shop = toShopProduct(product);
  return {
    id: product.id,
    name: product.name,
    beschreibung: product.description || "",
    bild: product.images?.[0] || "",
    groessen: shop.sizes,
    farben: shop.colors.map((c) => c.name),
    varianten: shop.variants,
    bestand: product.metadata?.bestand || "",
    stock: shop.stock,
    // Für das Rechnungsformular: Preis je Stück in Cent und Aufpreise je Option
    preis: shop.unitAmount,
    aufpreise: shop.surcharges,
    vorbestellung: Boolean(shop.preorderDate),
    // Metadaten unverändert, damit das Bearbeiten-Formular alle Felder füllen kann
    meta: product.metadata || {},
    sort: shop.sort,
  };
}

async function loadStockList() {
  const [active, archived] = await Promise.all(
    [true, false].map((flag) =>
      stripe.products.list({ active: flag, limit: 100, expand: ["data.default_price"] }).autoPagingToArray({ limit: 500 }),
    ),
  );
  const sorted = (list) => list.sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name, "de"));
  return {
    produkte: sorted(active.filter(isShopPrice).map(stockEntry)),
    // Archivierte Shop-Produkte (ohne Spenden-Positionen und interne Einstellungen)
    archiviert: sorted(archived.filter((p) => isShopPrice(p) && p.metadata?.spende !== "ja").map(stockEntry)),
  };
}

// ---------- Produkte anlegen, bearbeiten, archivieren (Tab „Produkte“) ----------
// Felder wie in SHOP-ANLEITUNG.md. Das Formular baut die Schreibweise (z. B. "S, M, XXL:+2") selbst zusammen.
const PRODUCT_META = [
  "groessen", "farben", "varianten", "kategorie", "lager", "versandfrei", "vorbestellung", "herstellung",
  "groessentabelle", "bildordner", "sortierung", "neu_seit", "gewicht", "dicke", "streichpreis",
];

function cleanProduct(raw) {
  const name = text(raw?.name, 250);
  if (name.length < 2) throw new Error("Bitte einen Produktnamen eintragen.");
  const preis = Number(raw?.preis);
  if (!Number.isInteger(preis) || preis < 50 || preis > 1000000) throw new Error("Bitte einen Preis ab 0,50 € eintragen.");
  const bild = text(raw?.bild, 2000);
  if (bild && !/^https:\/\/\S+$/.test(bild)) throw new Error("Das Bild muss eine https-Adresse sein.");
  const metadata = {};
  for (const key of PRODUCT_META) {
    const value = text(raw?.meta?.[key], 500).replace(/\s+/g, " ");
    metadata[key] = value;
  }
  return { name, beschreibung: text(raw?.beschreibung, 5000), preis, bild, metadata };
}

// Bestand aus dem Editor (undefined = nicht ändern, "" = unbegrenzt)
function cleanStock(bestand) {
  if (bestand === undefined || bestand === null) return undefined;
  const value = String(bestand).trim();
  const parsed = parseStock(value);
  if (value && !parsed) throw new Error("Bestand nicht lesbar. Beispiele: „20“ oder „S:5, M:3“.");
  return parsed ? formatStock(parsed) : "";
}

async function saveProduct({ produktId, produkt, bestand, vorher }) {
  const data = cleanProduct(produkt);
  const stock = cleanStock(bestand);
  if (stock !== undefined) data.metadata.bestand = stock;

  if (!produktId) {
    // Neu: leere Metadaten gar nicht erst anlegen
    const metadata = Object.fromEntries(Object.entries(data.metadata).filter(([, v]) => v));
    const created = await stripe.products.create({
      name: data.name,
      ...(data.beschreibung && { description: data.beschreibung }),
      ...(data.bild && { images: [data.bild] }),
      metadata,
      default_price_data: { currency: "eur", unit_amount: data.preis },
      expand: ["default_price"],
    });
    return { produkt: stockEntry(created) };
  }

  if (!/^prod_[A-Za-z0-9]+$/.test(String(produktId))) throw new Error("Ungültiges Produkt.");
  const product = await stripe.products.retrieve(produktId, { expand: ["default_price"] });
  if (!isShopPrice(product)) throw new Error("Dieses Produkt ist kein Shop-Produkt.");
  // Bestand nur überschreiben, wenn er sich seit dem Öffnen nicht geändert hat (z. B. durch eine Bestellung)
  if (stock !== undefined && vorher !== undefined && (product.metadata?.bestand || "") !== String(vorher)) {
    const error = new Conflict("Der Bestand wurde inzwischen geändert (z. B. durch eine Bestellung). Bitte den Bestand prüfen und nochmal speichern.");
    error.bestand = product.metadata?.bestand || "";
    throw error;
  }

  // Preise lassen sich in Stripe nicht ändern: neuen Preis anlegen, als Standard setzen, alten deaktivieren
  const oldPrice = product.default_price;
  let defaultPrice = null;
  if (oldPrice.unit_amount !== data.preis) {
    defaultPrice = await stripe.prices.create({ product: product.id, currency: "eur", unit_amount: data.preis });
  }
  // Hauptbild ersetzen, weitere Bilder in Stripe behalten
  const images = data.bild ? [data.bild, ...(product.images || []).slice(1)] : (product.images || []).slice(1);
  // Leere Werte löschen das Metadatum (nur bei Feldern, die es gerade gibt)
  const metadata = Object.fromEntries(
    Object.entries(data.metadata).filter(([key, value]) => value || product.metadata?.[key] !== undefined),
  );
  const updated = await stripe.products.update(product.id, {
    name: data.name,
    description: data.beschreibung || "",
    // Leere Liste über "" löschen (ein leeres Array würde Stripe gar nicht übermitteln)
    images: images.length ? images : "",
    metadata,
    ...(defaultPrice && { default_price: defaultPrice.id }),
    expand: ["default_price"],
  });
  if (defaultPrice) await stripe.prices.update(oldPrice.id, { active: false }).catch(() => {});
  return { produkt: stockEntry(updated) };
}

async function archiveProduct({ produktId, aktiv }) {
  if (!/^prod_[A-Za-z0-9]+$/.test(String(produktId))) throw new Error("Ungültiges Produkt.");
  const product = await stripe.products.retrieve(produktId, { expand: ["default_price"] });
  if (!isShopPrice(product)) throw new Error("Dieses Produkt ist kein Shop-Produkt.");
  const updated = await stripe.products.update(produktId, { active: Boolean(aktiv), expand: ["default_price"] });
  return { produkt: stockEntry(updated), aktiv: updated.active };
}

// Hauptbild hochladen: als Stripe-Datei mit öffentlichem Link (Stripe kennt keinen eigenen Zweck für
// Produktbilder; "business_logo" erlaubt einen öffentlichen Link). Das Bild wird im Browser vorher verkleinert.
async function uploadImage({ name, typ, daten }) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(typ)) throw new Error("Bitte ein JPG-, PNG- oder WebP-Bild wählen.");
  const buffer = Buffer.from(String(daten || ""), "base64");
  if (buffer.length < 100) throw new Error("Das Bild ist leer.");
  if (buffer.length > 4 * 1024 * 1024) throw new Error("Das Bild ist zu groß.");
  const file = await stripe.files.create({
    purpose: "business_logo",
    file: { data: buffer, name: text(name, 100) || "produktbild.jpg", type: typ },
    file_link_data: { create: true },
  });
  const url = file.links?.data?.[0]?.url;
  if (!url) throw new Error("Stripe hat keinen Link zum Bild geliefert.");
  return { url };
}

class Conflict extends Error {}

// Bestand eines Produkts setzen. "vorher" ist der Wert, den die Übersicht kannte: hat sich der Bestand
// inzwischen geändert (z. B. durch eine Bestellung), wird nichts überschrieben.
async function saveStock({ produktId, bestand, vorher }) {
  if (!/^prod_[A-Za-z0-9]+$/.test(String(produktId))) throw new Error("Ungültiges Produkt.");
  const text = String(bestand ?? "").trim();
  const parsed = parseStock(text);
  if (text && !parsed) throw new Error("Bestand nicht lesbar. Beispiele: „20“ oder „S:5, M:3“.");
  const product = await stripe.products.retrieve(produktId);
  const current = product.metadata?.bestand || "";
  if (vorher !== undefined && current !== String(vorher)) {
    const error = new Conflict("Der Bestand wurde inzwischen geändert (z. B. durch eine Bestellung). Bitte neu laden und nochmal anpassen.");
    error.bestand = current;
    throw error;
  }
  // Leerer Wert löscht das Metadatum (= unbegrenzt)
  const value = parsed ? formatStock(parsed) : "";
  const updated = await stripe.products.update(produktId, { metadata: { bestand: value } });
  return { bestand: updated.metadata?.bestand || "", stock: parseStock(updated.metadata?.bestand) };
}

// Positionen für die Versandmail: Produktname plus gewählte Größe/Farbe/Variante, ohne Spenden
function mailPositions(items) {
  return items
    .filter((i) => i.meta.spende !== "ja" && !/spende/i.test(i.name))
    .map((i) => ({
      name: i.name,
      menge: i.menge,
      optionen: [i.meta.groesse && `Größe ${i.meta.groesse}`, i.meta.farbe, i.meta.variante].filter(Boolean),
    }));
}

const today = () => new Date().toISOString().slice(0, 10);
const result = (meta) => ({
  versendet: meta.versendet || "",
  abholbereit: meta.abholbereit || "",
  notiz: meta.notiz || "",
  sendungsnummer: meta.sendungsnummer || "",
  versandmail: meta.versandmail || "",
});

async function updateOrder({ art, id, versendet, abholbereit, notiz, sendungsnummer, mail, aktion }) {
  if (["bar_bezahlt", "bezahlt", "stornieren"].includes(aktion)) return cashAction(id, aktion);

  const metadata = {};
  if (versendet !== undefined) metadata.versendet = versendet ? today() : "";
  if (abholbereit !== undefined) metadata.abholbereit = abholbereit ? today() : "";
  if (notiz !== undefined) metadata.notiz = String(notiz).slice(0, 480);
  if (sendungsnummer !== undefined) metadata.sendungsnummer = String(sendungsnummer).replace(/\s+/g, "").slice(0, 60);
  // Mail nur beim passenden Schritt: Versand -> „ist unterwegs“, Abholung -> „liegt zur Abholung bereit“
  // (beim Abholen selbst geht keine Mail mehr raus)
  const wantsMailFor = (pickup) => Boolean(mail && (pickup ? abholbereit : versendet));

  if (art === "rechnung") {
    if (!/^in_[A-Za-z0-9]+$/.test(id)) throw new Error("Ungültige Rechnung.");
    let inv = await stripe.invoices.update(id, { metadata });
    let mailFehler = "";
    if (wantsMailFor(inv.metadata?.abholung === "ja")) {
      try {
        if (!mailAktiv()) throw new Error("In Netlify ist noch kein BREVO_API_KEY eingetragen.");
        if (!inv.customer_email) throw new Error("Zu dieser Rechnung ist keine E-Mail-Adresse hinterlegt.");
        const mailContent = buildMail({
          kunde: inv.customer_name,
          abholung: inv.metadata?.abholung === "ja",
          sendungsnummer: inv.metadata.sendungsnummer,
          nummer: inv.number,
          positionen: mailPositions(inv.lines.data.map((l) => ({ name: l.description || "Position", menge: l.quantity || 1, meta: l.metadata || {} }))),
        });
        await sendMail({ to: inv.customer_email, name: inv.customer_name, ...mailContent });
        inv = await stripe.invoices.update(id, { metadata: { versandmail: today() } });
      } catch (error) {
        mailFehler = error.message;
      }
    }
    return { ...result(inv.metadata), ...(mailFehler && { mailFehler }) };
  }

  if (!/^cs_[A-Za-z0-9_]+$/.test(id)) throw new Error("Ungültige Bestellung.");
  const session = await stripe.checkout.sessions.retrieve(id, { expand: ["shipping_cost.shipping_rate"] });
  // Ohne Zahlungsvorgang (kostenlose Bestellung, z. B. 100-%-Gutschein): Metadaten an der Session speichern
  const piId = typeof session.payment_intent === "object" ? session.payment_intent?.id : session.payment_intent;
  const store = (data) =>
    piId ? stripe.paymentIntents.update(piId, { metadata: data }) : stripe.checkout.sessions.update(id, { metadata: data });
  let pi = await store(metadata);
  let mailFehler = "";
  const rateName = typeof session.shipping_cost?.shipping_rate === "object" ? session.shipping_cost.shipping_rate.display_name : "";
  if (wantsMailFor(/abholung/i.test(rateName || ""))) {
    try {
      if (!mailAktiv()) throw new Error("In Netlify ist noch kein BREVO_API_KEY eingetragen.");
      const email = session.customer_details?.email;
      if (!email) throw new Error("Zu dieser Bestellung ist keine E-Mail-Adresse hinterlegt.");
      const lineItems = await stripe.checkout.sessions
        .listLineItems(id, { limit: 100, expand: ["data.price.product"] })
        .autoPagingToArray({ limit: 100 });
      const rate = typeof session.shipping_cost?.shipping_rate === "object" ? session.shipping_cost.shipping_rate : null;
      const kunde = session.customer_details?.name || "";
      const mailContent = buildMail({
        kunde,
        abholung: /abholung/i.test(rate?.display_name || ""),
        sendungsnummer: pi.metadata.sendungsnummer,
        nummer: (piId || id).slice(-8).toUpperCase(),
        positionen: mailPositions(lineItems.map((i) => ({ name: i.price?.product?.name || i.description, menge: i.quantity, meta: i.price?.product?.metadata || {} }))),
      });
      await sendMail({ to: email, name: kunde, ...mailContent });
      pi = await store({ versandmail: today() });
    } catch (error) {
      mailFehler = error.message;
    }
  }
  return { ...result(pi.metadata), ...(mailFehler && { mailFehler }) };
}

export const handler = async (event) => {
  const ok = authorized(event);
  if (ok === null) return json(503, { error: "In Netlify ist noch kein BESTELLUNGEN_PASSWORT eingetragen." });
  if (!ok) return json(401, { error: "Falsches Passwort." });

  try {
    if (event.httpMethod === "GET" && event.queryStringParameters?.export === "eur") {
      const year = Number(event.queryStringParameters.jahr);
      if (!Number.isInteger(year) || year < 2020 || year > 2100) return json(400, { error: "Ungültiges Jahr." });
      const buffer = await buildEurWorkbook(await loadEur(stripe, year));
      return {
        statusCode: 200,
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="handheldt-EUER-${year}.xlsx"`,
          "Cache-Control": "no-store",
        },
        body: Buffer.from(buffer).toString("base64"),
        isBase64Encoded: true,
      };
    }
    if (event.httpMethod === "GET" && event.queryStringParameters?.groessentabellen) {
      return json(200, { tabellen: await loadCharts(stripe) });
    }
    if (event.httpMethod === "GET" && event.queryStringParameters?.anfragen) {
      return json(200, await loadInquiries());
    }
    if (event.httpMethod === "GET" && event.queryStringParameters?.bestand) {
      return json(200, await loadStockList());
    }
    if (event.httpMethod === "GET") {
      const [shop, rechnungen, produkte, urlaub, fruehereEinnahmen] = await Promise.all([
        loadSessionOrders(),
        loadInvoiceOrders(),
        // Shop-Produkte für Gewicht/Dicke (Metadaten gewicht, dicke) beim Versandvorschlag
        stripe.products.list({ active: true, limit: 100 }).autoPagingToArray({ limit: 1000 }),
        loadUrlaub(stripe),
        // Rechnungen aus der Zeit vor Stripe, nur für Umsatz-Kacheln und Diagramm
        loadEarlier(stripe),
      ]);
      const products = new Map(produkte.map((p) => [p.id, p]));
      const bestellungen = [...shop, ...rechnungen]
        .map((o) => ({ ...o, versandvorschlag: o.versendet ? null : versandVorschlag(o, products) }))
        .sort((a, b) => b.datum - a.datum);
      return json(200, { bestellungen, fruehereEinnahmen, urlaub, stand: Math.floor(Date.now() / 1000), mailAktiv: mailAktiv(), pushKey: pushKey() });
    }
    if (event.httpMethod === "POST") {
      const body = JSON.parse(event.body || "{}");
      if (body.aktion === "urlaub") return json(200, { urlaub: await saveUrlaub(stripe, body.urlaub) });
      if (body.aktion === "push_an") {
        await subscribe(stripe, body);
        return json(200, { ok: true });
      }
      if (body.aktion === "push_aus") {
        await unsubscribe(stripe, body.endpoint);
        return json(200, { ok: true });
      }
      if (body.aktion === "groessentabellen") return json(200, { tabellen: await saveCharts(stripe, body.tabellen) });
      if (body.aktion === "bestand") return json(200, await saveStock(body));
      if (body.aktion === "rechnung") return json(200, await createInvoice(body));
      if (body.aktion === "produkt") return json(200, await saveProduct(body));
      if (body.aktion === "archivieren") return json(200, await archiveProduct(body));
      if (body.aktion === "bild") return json(200, await uploadImage(body));
      return json(200, await updateOrder(body));
    }
    return json(405, { error: "Methode nicht erlaubt." });
  } catch (error) {
    if (error instanceof Conflict) return json(409, { error: error.message, bestand: error.bestand });
    console.error("Bestellungen:", error);
    return json(500, { error: error.message || "Bestellungen konnten nicht geladen werden." });
  }
};
