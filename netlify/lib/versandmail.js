// netlify/lib/versandmail.js
// Versandbestätigung per E-Mail über Brevo (https://www.brevo.com), ausgelöst in der Bestellübersicht.
// Netlify-Variablen:
//   BREVO_API_KEY      API-Schlüssel aus Brevo (SMTP & API → API-Schlüssel), als Secret
//   MAIL_ABSENDER      Absenderadresse auf der in Brevo bestätigten Domain, z. B. bestellung@handheldt.de
//   MAIL_ABSENDER_NAME Anzeigename, Standard "handheldt"
//   MAIL_ANTWORT_AN    Adresse für Antworten (z. B. eure Weiterleitung), optional

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export const mailAktiv = () => Boolean(process.env.BREVO_API_KEY);

// Sendungsverfolgung bei DHL (gilt auch für Warenpost und Einschreiben der Deutschen Post)
export const trackingUrl = (nummer) =>
  `https://www.dhl.de/de/privatkunden/pakete-empfangen/verfolgen.html?piececode=${encodeURIComponent(nummer)}`;

const firstName = (name) => String(name || "").trim().split(/\s+/)[0] || "";

// positionen: [{ name, optionen: ["Größe M", "Latte"], menge }]
export function buildMail({ kunde, abholung, positionen, sendungsnummer, nummer }) {
  const hallo = firstName(kunde) ? `Hallo ${firstName(kunde)},` : "Hallo,";
  const subject = abholung ? "Deine handheldt-Bestellung liegt zur Abholung bereit" : "Deine handheldt-Bestellung ist unterwegs";
  const intro = abholung
    ? "deine Bestellung ist fertig und liegt bei uns in Teningen zur Abholung bereit. Antworte einfach auf diese Mail, um einen Termin auszumachen."
    : "deine Bestellung ist eben bei uns rausgegangen und auf dem Weg zu dir.";
  const lines = positionen.map((p) => `${p.menge}× ${p.name}${p.optionen.length ? ` (${p.optionen.join(", ")})` : ""}`);

  const text = [
    hallo,
    "",
    intro,
    "",
    ...lines,
    ...(sendungsnummer && !abholung ? ["", `Sendungsnummer: ${sendungsnummer}`, `Sendungsverfolgung: ${trackingUrl(sendungsnummer)}`] : []),
    "",
    "Danke, dass du bei uns bestellt hast!",
    "Viele Grüße",
    "Elisa & Philipp",
    "",
    "handheldt.de",
    nummer ? `Bestellnummer ${nummer}` : "",
  ].join("\n");

  const rows = positionen.map((p) => `
    <tr>
      <td style="width:44px;padding:8px 12px 8px 0;font-weight:700;vertical-align:top;white-space:nowrap">${p.menge}×</td>
      <td style="padding:8px 0;vertical-align:top">${esc(p.name)}${p.optionen.length ? `<br><span style="color:#6b6b6b;font-size:14px">${esc(p.optionen.join(" · "))}</span>` : ""}</td>
    </tr>`).join("");
  const tracking = sendungsnummer && !abholung
    ? `<p style="margin:24px 0 0"><a href="${trackingUrl(sendungsnummer)}" style="display:inline-block;background:#0c0b21;color:#f8f7f4;text-decoration:none;padding:12px 20px;border-radius:5px;font-weight:600">Sendung verfolgen</a></p>
       <p style="margin:8px 0 0;color:#6b6b6b;font-size:14px">Sendungsnummer ${esc(sendungsnummer)}</p>`
    : "";

  const html = `<!doctype html><html lang="de"><body style="margin:0;background:#f8f7f4">
  <div style="max-width:560px;margin:0 auto;padding:32px 20px;font-family:Helvetica,Arial,sans-serif;font-size:16px;line-height:1.5;color:#0c0b21">
    <p style="margin:0 0 24px;text-align:center"><a href="https://handheldt.de"><img src="https://handheldt.de/img/logo.png" width="48" height="59" alt="handheldt" style="display:inline-block;width:48px;height:59px;border:0"></a></p>
    <div style="background:#ffffff;border-radius:5px;padding:24px">
      <p style="margin:0 0 12px">${esc(hallo)}</p>
      <p style="margin:0 0 20px">${esc(intro)}</p>
      <table role="presentation" style="border-collapse:collapse;width:100%;border-top:1px solid #e6e4df">${rows}</table>
      ${tracking}
      <p style="margin:24px 0 0">Danke, dass du bei uns bestellt hast!</p>
      <p style="margin:12px 0 0">Viele Grüße<br>Elisa &amp; Philipp</p>
    </div>
    <p style="margin:16px 0 0;color:#6b6b6b;font-size:13px"><a href="https://handheldt.de" style="color:#6b6b6b">handheldt.de</a>${nummer ? ` · Bestellnummer ${esc(nummer)}` : ""}</p>
  </div></body></html>`;

  return { subject, text, html };
}

export async function sendMail({ to, name, subject, text, html }) {
  const absender = process.env.MAIL_ABSENDER || "bestellung@handheldt.de";
  const body = {
    sender: { email: absender, name: process.env.MAIL_ABSENDER_NAME || "handheldt" },
    to: [{ email: to, ...(name && { name }) }],
    subject,
    textContent: text,
    htmlContent: html,
    ...(process.env.MAIL_ANTWORT_AN && { replyTo: { email: process.env.MAIL_ANTWORT_AN } }),
  };
  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": process.env.BREVO_API_KEY, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const detail = await res.json().catch(() => ({}));
    throw new Error(`Brevo: ${detail.message || res.status}`);
  }
}
