// netlify/functions/submission-created.js
// Netlify startet diese Funktion wegen ihres Namens automatisch bei jeder neuen Formular-Einsendung, die nicht als
// Spam erkannt wurde. Anfragen aus configurator.html werden als Push-Benachrichtigung gemeldet (netlify/lib/push.js).
import Stripe from "stripe";
import { FORMS, toInquiry } from "../lib/anfragen.js";
import { notifyInquiry } from "../lib/push.js";

// Die angemeldeten Geräte stehen in Stripe
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

export const handler = async (event) => {
  const { payload } = JSON.parse(event.body || "{}");
  if (payload && FORMS.includes(payload.form_name)) await notifyInquiry(stripe, toInquiry(payload.form_name, payload));
  return { statusCode: 200, body: "" };
};
