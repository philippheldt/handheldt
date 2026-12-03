// js/urlaub.js – Urlaubsmodus im Browser: Banner, Produktseite, Warenkorb
// Die Urlaube werden in der Bestellübersicht geplant (bestellungen.html → „Urlaub“), die Regeln
// stehen in netlify/lib/urlaub.js. Wird im <head> ohne defer geladen, damit shop.js und cart.js
// window.handheldtUrlaub schon vorfinden.

(function () {
  const API = "/.netlify/functions/urlaub";
  const CACHE_KEY = "handheldt_urlaub";
  const CACHE_MS = 2 * 60 * 1000;

  // Antwort kurz in der Sitzung merken, damit das Banner beim Seitenwechsel nicht flackert
  function cached() {
    try {
      const entry = JSON.parse(sessionStorage.getItem(CACHE_KEY));
      if (entry && Date.now() - entry.zeit < CACHE_MS) return entry.daten;
    } catch (e) {}
    return null;
  }

  const ready = (async () => {
    const hit = cached();
    if (hit) return hit;
    try {
      const res = await fetch(API);
      if (!res.ok) throw new Error(res.status);
      const daten = await res.json();
      try { sessionStorage.setItem(CACHE_KEY, JSON.stringify({ zeit: Date.now(), daten })); } catch (e) {}
      return daten;
    } catch (e) {
      // Ohne Antwort einfach kein Urlaubshinweis
      return { urlaub: null, zeiten: [] };
    }
  })();

  function addDays(iso, days) {
    const date = new Date(`${iso}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  }

  // Erster Versandtag ab iso (einschließlich): kein Urlaub, kein Sonntag
  function nextShipDay(iso, zeiten) {
    let day = iso;
    const blocked = (d) => new Date(`${d}T12:00:00Z`).getUTCDay() === 0 || zeiten.some((z) => d >= z.von && d <= z.bis);
    for (let i = 0; i < 400 && blocked(day); i++) day = addDays(day, 1);
    return day;
  }

  // "2027-01-07" -> "07.01.2027"
  const formatDate = (iso) => iso.split("-").reverse().join(".");
  const short = (iso) => formatDate(iso).slice(0, 6);

  function showBanner(urlaub) {
    if (!urlaub || !urlaub.banner) return;
    const banner = document.querySelector(".sticky-banner .content-wrapper");
    if (!banner) return;
    banner.textContent = urlaub.banner;
    // Zwischengespeicherte Antwort von vor 16 Uhr: Hinweis „gehen noch vorher raus“ nach dem Bestellschluss weglassen
    if (!urlaub.aktiv && Date.now() >= urlaub.bestellschluss && /gehen noch vorher raus/.test(urlaub.banner)) {
      banner.textContent = `Ab ${short(urlaub.von)} sind wir im Urlaub – Versand wieder ab ${short(urlaub.versandAb)}`;
    }
    banner.parentElement.classList.add("sticky-banner--urlaub");
  }

  ready.then((daten) => {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", () => showBanner(daten.urlaub));
    } else {
      showBanner(daten.urlaub);
    }
  });

  window.handheldtUrlaub = { ready, nextShipDay, formatDate };
})();
