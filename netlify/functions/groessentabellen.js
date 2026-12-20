// netlify/functions/groessentabellen.js
// Öffentlich: Größentabellen für die Produktseite (src/js/size_chart.js).
// { tabellen: null } heißt: nichts in Stripe gespeichert, es gilt src/groessentabellen.json.
import Stripe from "stripe";
import { loadCharts } from "../lib/groessentabellen.js";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

export const handler = async () => ({
  statusCode: 200,
  headers: {
    "Content-Type": "application/json",
    // Wie beim Urlaub: Änderungen sind nach spätestens ca. 3 Minuten sichtbar
    "Cache-Control": "public, max-age=60",
    "Netlify-CDN-Cache-Control": "public, s-maxage=120, stale-while-revalidate=600",
  },
  body: JSON.stringify({ tabellen: await loadCharts(stripe) }),
});
