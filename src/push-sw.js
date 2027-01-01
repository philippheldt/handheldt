// Service Worker nur für die interne Bestellübersicht (bestellungen.html):
// zeigt Push-Benachrichtigungen bei neuen Bestellungen und Anfragen an (verschickt von netlify/lib/push.js).
// Speichert nichts zwischen und greift nicht in den Shop ein.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

const isInquiry = (url) => String(url || "").endsWith("#anfragen");

self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data.json(); } catch (e) {}
  // iOS verlangt, dass jede Push-Nachricht auch angezeigt wird
  event.waitUntil(Promise.all([
    self.registration.showNotification(data.title || "Neue Bestellung", {
      body: data.body || "",
      tag: data.tag,
      icon: "/img/icons/icon-bestellungen-512.png",
      data: { url: data.url || "/bestellungen.html" },
    }),
    // Offene Übersicht gleich aktualisieren
    self.clients.matchAll({ type: "window" }).then((list) => list.forEach((c) => c.postMessage(isInquiry(data.url) ? "neue-anfrage" : "neue-bestellung"))),
  ]));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window" }).then((list) => {
      const { url } = event.notification.data;
      if (!list.length) return self.clients.openWindow(url);
      // Übersicht ist schon offen: nach vorn holen und den passenden Tab zeigen
      list[0].postMessage(isInquiry(url) ? "zeige-anfragen" : "zeige-bestellungen");
      return list[0].focus();
    }),
  );
});
