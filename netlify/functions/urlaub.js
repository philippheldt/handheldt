// netlify/functions/urlaub.js
// Öffentlich: Urlaubshinweis für Banner, Produktseite und Warenkorb (src/js/urlaub.js).
// Geplant wird der Urlaub in der Bestellübersicht, siehe netlify/lib/urlaub.js.
import Stripe from "stripe";
import { loadUrlaub, vacationInfo } from "../lib/urlaub.js";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

export const handler = async () => {
  const periods = await loadUrlaub(stripe);
  return {
    statusCode: 200,
    headers: {
      "Content-Type": "application/json",
      // Browser: 1 Minute, Netlify-CDN: 2 Minuten – Änderungen sind also nach spätestens ca. 3 Minuten sichtbar
      "Cache-Control": "public, max-age=60",
      "Netlify-CDN-Cache-Control": "public, s-maxage=120, stale-while-revalidate=600",
    },
    body: JSON.stringify({
      urlaub: vacationInfo(periods),
      // Alle geplanten Urlaube, damit der Browser Vorbestell-Daten verschieben kann
      zeiten: periods.map(({ von, bis }) => ({ von, bis })),
    }),
  };
};
