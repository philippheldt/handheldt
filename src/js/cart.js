// js/cart.js
// Warenkorb: Seitenleiste (auf allen Seiten) und Warenkorb-Seite (cart.html).
// Beide Ansichten werden aus derselben Vorlage gerendert, siehe renderCart().

(function () {
  const CART_KEY = "handheldt_cart";
  // Freiwillig auf den nächsten vollen 5-€-Betrag aufrunden (Spende, muss zu create-checkout.js passen)
  const ROUNDUP_KEY = "handheldt_aufrunden";
  const ROUNDUP_STEP = 5;
  const DONATION_URL = "https://www.ec-sma.de/";
  // Versandkosten laut AGB § 3 (müssen zu netlify/functions/create-checkout.js passen)
  const FREE_SHIPPING_FROM = 50;
  const SHIPPING_COST = 4.9;
  // Mindestbestellwert laut AGB § 3 (Warenwert ohne Versand)
  const MIN_ORDER = 2.5;
  // Vorschlag „Passt noch dazu“, wenn bis zum kostenlosen Versand höchstens so viel fehlt
  const UPSELL_MAX_GAP = 20;

  let catalogSynced = false;
  // Stripe-Katalog nach dem ersten Abgleich (für Vorschläge)
  let catalog = [];
  let lastFocused = null;
  // „Abholen und bar bezahlen“: Formular aufgeklappt? Eingaben bleiben beim Neuzeichnen erhalten
  let cashOpen = false;
  const cashDraft = { name: "", email: "", telefon: "" };

  // ---------- Hilfsfunktionen ----------

  function formatPrice(value) {
    return value.toLocaleString("de-DE", { style: "currency", currency: "EUR" });
  }

  // Produktdaten kommen aus Stripe, daher vor dem Einfügen ins HTML maskieren
  function escapeHtml(text) {
    return String(text ?? "").replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
  }

  // "2026-12-15" -> "15.12.2026"
  function formatDate(isoDate) {
    const [year, month, day] = isoDate.split("-");
    return `${day}.${month}.${year}`;
  }

  // Bestand für die gewählte Größe/Farbe/Variante bzw. Kombination (null = unbegrenzt), Regeln in js/stock.js
  function stockFor(product, item) {
    const available = window.handheldtStock.available(product, item);
    return Number.isFinite(available) ? available : null;
  }

  // Gibt es die gewählte Ausführung noch? (Optionen können in Stripe geändert werden)
  function optionsStillValid(product, item) {
    if (product.sizes.length > 0 && !product.sizes.includes(item.size)) return false;
    if (product.colors.length > 0 && !product.colors.some((color) => color.name === item.color)) return false;
    if (product.variants.length > 0 && !product.variants.includes(item.variant)) return false;
    return true;
  }

  function readCart() {
    try {
      return JSON.parse(localStorage.getItem(CART_KEY)) || [];
    } catch (e) {
      return [];
    }
  }

  function writeCart(cart) {
    try {
      localStorage.setItem(CART_KEY, JSON.stringify(cart));
    } catch (e) {}
    if (window.updateCartCount) window.updateCartCount();
    renderAll();
  }

  // Warenkorb mit dem Stripe-Katalog abgleichen: nicht mehr angebotene Produkte entfernen,
  // Preise, Namen und Bilder aktualisieren (einmal pro Seitenaufruf)
  async function syncCartWithCatalog() {
    if (catalogSynced || readCart().length === 0) return;
    try {
      const response = await fetch("/.netlify/functions/products");
      if (!response.ok) throw new Error(`Status ${response.status}`);
      const products = await response.json();
      catalog = products;

      const synced = readCart()
        .filter((item) => products.some((p) => p.id === item.productId))
        .map((item) => {
          const product = products.find((p) => p.id === item.productId);
          // Ausführung gibt es nicht mehr -> wie ausverkauft behandeln, damit klar ist, was zu tun ist
          const available = optionsStillValid(product, item) ? stockFor(product, item) : 0;
          return {
            ...item,
            title: product.title,
            // Grundpreis + Aufpreise der gewählten Optionen (wie im Checkout)
            price:
              product.price +
              ((product.surcharges?.size?.[item.size] || 0) +
                (product.surcharges?.color?.[item.color] || 0) +
                (product.surcharges?.variant?.[item.variant] || 0)) /
                100,
            // Bild der gewählten Farbe/Variante behalten, sonst Titelbild aus Stripe
            image: item.image || product.images[0] || "",
            freeShipping: product.freeShipping,
            inStock: product.inStock,
            preorderDate: product.preorderDate,
            preorderExact: product.preorderExact,
            // Bestand der gewählten Ausführung (null = unbegrenzt); Menge höchstens so groß wie verfügbar
            available,
            quantity: Math.min(item.quantity, Math.max(1, available ?? 99)),
          };
        });

      catalogSynced = true;
      writeCart(synced);
    } catch (error) {
      console.error("Produkte konnten nicht geprüft werden:", error);
    }
  }

  // ---------- Darstellung ----------

  function renderItems(cart) {
    return cart
      .map((item, index) => {
        const options = [item.size && `Größe ${item.size}`, item.color, item.variant].filter(Boolean).join(" · ");
        return `
          <li class="cart-item" data-item-index="${index}">
            ${item.image ? `<img class="cart-item-image" src="${escapeHtml(item.image)}" alt="">` : '<div class="cart-item-image"></div>'}
            <div class="cart-item-body">
              <div class="cart-item-top">
                <h3 class="cart-item-title">${escapeHtml(item.title)}</h3>
                <span class="cart-item-total">${formatPrice(item.price * item.quantity)}</span>
              </div>
              ${options ? `<p class="cart-item-options">${escapeHtml(options)}</p>` : ""}
              ${item.available === 0 ? '<p class="cart-item-soldout">Nicht mehr verfügbar – bitte entfernen</p>' : ""}
              ${item.preorderDate ? `<p class="cart-item-preorder">Vorbestellung · Versand ${item.preorderExact ? "am" : "ab"} ${formatDate(item.preorderDate)}</p>` : ""}
              <div class="cart-item-bottom">
                <div class="quantity-control quantity-control--small" role="group" aria-label="Anzahl ${escapeHtml(item.title)}">
                  <button type="button" data-action="decrease" data-index="${index}" aria-label="Anzahl verringern">−</button>
                  <span aria-live="polite">${item.quantity}</span>
                  <button type="button" data-action="increase" data-index="${index}" aria-label="Anzahl erhöhen"
                    ${item.quantity >= Math.min(99, item.available ?? 99) ? "disabled" : ""}>+</button>
                </div>
                <button type="button" class="link-button" data-action="remove" data-index="${index}"
                  aria-label="${escapeHtml(item.title)} entfernen">Entfernen</button>
              </div>
            </div>
          </li>`;
      })
      .join("");
  }

  function renderShippingProgress(subtotal, onlyFreeShipping) {
    if (onlyFreeShipping) {
      return `
        <div class="shipping-progress shipping-progress--done">
          <p>Diese Produkte verschicken wir <b>kostenlos</b>.</p>
        </div>`;
    }
    if (subtotal >= FREE_SHIPPING_FROM) {
      return `
        <div class="shipping-progress shipping-progress--done">
          <p>Dein Versand ist <b>kostenlos</b>.</p>
          <div class="shipping-progress-bar"><span style="width: 100%"></span></div>
        </div>`;
    }
    const percent = Math.round((subtotal / FREE_SHIPPING_FROM) * 100);
    return `
      <div class="shipping-progress">
        <p>Noch <b>${formatPrice(FREE_SHIPPING_FROM - subtotal)}</b> bis zum kostenlosen Versand</p>
        <div class="shipping-progress-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${FREE_SHIPPING_FROM}"
          aria-valuenow="${subtotal.toFixed(2)}" aria-label="Fortschritt bis zum kostenlosen Versand">
          <span style="width: ${percent}%"></span>
        </div>
      </div>`;
  }

  // ---------- Vorschlag kurz vor dem kostenlosen Versand ----------

  // Passendes Produkt, mit dem die Bestellung knapp über die Grenze für kostenlosen Versand kommt:
  // das günstigste, das die Lücke schließt (also immer etwas mehr als 50 €, nie darunter).
  // Nur Produkte ohne Größenwahl (ein Klick genügt), keine Vorbestellungen (würden alles verzögern).
  function findUpsell(cart, gap) {
    const candidates = catalog
      .filter((product) => !product.soldOut && !product.preorderDate && product.sizes.length === 0)
      .map((product) => {
        // Erste lieferbare Farbe/Variante vorauswählen
        const first = window.handheldtStock.firstAvailable(product);
        if (!first) return null;
        const { color, variant } = first;

        const item = { productId: product.id, size: null, color, variant };
        const inCart = cart
          .filter((entry) => entry.productId === product.id && entry.color === color && entry.variant === variant)
          .reduce((sum, entry) => sum + entry.quantity, 0);
        const available = stockFor(product, item);
        if (available !== null && available - inCart <= 0) return null;

        const price =
          product.price +
          ((product.surcharges?.color?.[color] || 0) + (product.surcharges?.variant?.[variant] || 0)) / 100;
        return { product, item, price, available, inCart: cart.some((entry) => entry.productId === product.id) };
      })
      .filter((candidate) => candidate && candidate.price >= gap - 0.001);

    // Günstigstes zuerst; bei gleichem Preis lieber etwas, das noch nicht im Warenkorb liegt
    candidates.sort((a, b) => a.price - b.price || Number(a.inCart) - Number(b.inCart));
    return candidates[0] || null;
  }

  function renderUpsell(upsell) {
    if (!upsell) return "";
    const { product, item, price } = upsell;
    const options = [item.color, item.variant].filter(Boolean).join(" · ");
    return `
      <div class="cart-upsell">
        <p class="cart-upsell-title">Damit ist dein Versand kostenlos:</p>
        <div class="cart-upsell-item">
          ${product.images[0] ? `<img class="cart-upsell-image" src="${escapeHtml(product.images[0])}" alt="">` : '<div class="cart-upsell-image"></div>'}
          <div class="cart-upsell-body">
            <a href="shop_item.html?id=${encodeURIComponent(product.id)}">${escapeHtml(product.title)}</a>
            <span>${formatPrice(price)}${options ? ` · ${escapeHtml(options)}` : ""}</span>
          </div>
          <button type="button" class="cart-upsell-add" data-action="upsell"
            aria-label="${escapeHtml(product.title)} hinzufügen">+ Hinzufügen</button>
        </div>
      </div>`;
  }

  function addUpsell() {
    const cart = readCart();
    const subtotal = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
    const upsell = findUpsell(cart, FREE_SHIPPING_FROM - subtotal);
    if (!upsell) return;
    const { product, item, price, available } = upsell;
    addItem({
      ...item,
      title: product.title,
      price,
      quantity: 1,
      image: product.images[0] || "",
      freeShipping: product.freeShipping,
      inStock: product.inStock,
      preorderDate: product.preorderDate,
      available,
    });
  }

  // ---------- Aufrunden für Nepal ----------

  function roundUpChosen() {
    try {
      return localStorage.getItem(ROUNDUP_KEY) === "ja";
    } catch (e) {
      return false;
    }
  }

  function setRoundUp(chosen) {
    try {
      chosen ? localStorage.setItem(ROUNDUP_KEY, "ja") : localStorage.removeItem(ROUNDUP_KEY);
    } catch (e) {}
    renderAll();
  }

  // Differenz zum nächsten vollen 5-€-Betrag in Euro (0 = schon glatt); in Cent gerechnet, wie an der Kasse
  function roundUpAmount(total) {
    const cents = Math.round(total * 100);
    return (Math.ceil(cents / (ROUNDUP_STEP * 100)) * ROUNDUP_STEP * 100 - cents) / 100;
  }

  function renderRoundUp(total, donation, chosen) {
    if (donation <= 0) return "";
    return `
      <label class="cart-roundup">
        <input type="checkbox" data-action="roundup" ${chosen ? "checked" : ""}>
        <span>
          <b>Auf ${formatPrice(total + donation)} aufrunden</b> – ${formatPrice(donation)} für Kinder in Nepal
          <a href="${DONATION_URL}" target="_blank" rel="noopener"
            aria-label="Mehr über die Sozial-Missionarische Arbeit des EC in Nepal">Mehr</a>
        </span>
      </label>`;
  }

  function renderCart(root) {
    const isDrawer = root.dataset.cart === "drawer";
    const cart = readCart();
    const count = cart.reduce((sum, item) => sum + item.quantity, 0);
    const subtotal = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
    // Nur versandfreie Produkte (z. B. Postkarten): immer kostenlos, sonst 4,90 € bis 50 €
    const onlyFreeShipping = cart.length > 0 && cart.every((item) => item.freeShipping);
    // Mit Vorbestellungen geht die ganze Bestellung ab dem spätesten Datum raus (AGB § 5)
    const preorderDate = cart
      .map((item) => item.preorderDate)
      .filter(Boolean)
      .sort()
      .pop();
    const shipping = onlyFreeShipping || subtotal >= FREE_SHIPPING_FROM ? 0 : SHIPPING_COST;
    const donation = roundUpAmount(subtotal + shipping);
    const roundUp = roundUpChosen() && donation > 0;
    const gap = FREE_SHIPPING_FROM - subtotal;
    const upsell = shipping > 0 && gap <= UPSELL_MAX_GAP ? findUpsell(cart, gap) : null;

    const header = isDrawer
      ? `
        <div class="cart-header">
          <h2 id="cart-drawer-title">Warenkorb${count > 0 ? ` <span class="cart-header-count">(${count})</span>` : ""}</h2>
          <button type="button" class="icon-button" data-action="close" aria-label="Warenkorb schließen">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
          </button>
        </div>`
      : "";

    if (cart.length === 0) {
      root.innerHTML = `
        ${header}
        <div class="cart-empty">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 7h12l1 14H5L6 7z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M9 7a3 3 0 0 1 6 0" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>
          <p>Dein Warenkorb ist noch leer.</p>
          <a href="shop.html" class="black-button">Zum Shop</a>
        </div>`;
      return;
    }

    root.innerHTML = `
      ${header}
      ${renderShippingProgress(subtotal, onlyFreeShipping)}
      <div class="cart-scroll">
        <ul class="cart-items">${renderItems(cart)}</ul>
        ${renderUpsell(upsell)}
      </div>
      <div class="cart-footer">
        <dl class="cart-summary-rows">
          <div class="cart-summary-sub"><dt>Zwischensumme</dt><dd>${formatPrice(subtotal)}</dd></div>
          <div><dt>Versand ${onlyFreeShipping ? "(Post)" : "(DHL)"}</dt><dd>${shipping === 0 ? "kostenlos" : formatPrice(shipping)}</dd></div>
          ${donation > 0 && roundUp ? `<div class="cart-summary-donation"><dt>Spende für Nepal</dt><dd>${formatPrice(donation)}</dd></div>` : ""}
          <div class="cart-summary-total"><dt>Gesamt</dt><dd>${formatPrice(subtotal + shipping + (roundUp ? donation : 0))}</dd></div>
        </dl>
        ${subtotal >= MIN_ORDER ? renderRoundUp(subtotal + shipping, donation, roundUp) : ""}
        ${preorderDate ? `<p class="cart-preorder-note">Deine Bestellung enthält Vorbestellungen und wird gesammelt ab dem <b>${formatDate(shiftForVacation(preorderDate))}</b> verschickt.</p>` : ""}
        ${renderVacationNote(cart, preorderDate)}
        ${
          isDrawer
            ? ""
            : `<p class="cart-note">Gemäß § 19 UStG wird keine Umsatzsteuer berechnet. Es gelten unsere
          <a href="agb.html">AGB</a> und die <a href="widerruf.html">Widerrufsbelehrung</a>.</p>`
        }
        ${
          subtotal < MIN_ORDER
            ? `<p class="cart-min-order">Mindestbestellwert ${formatPrice(MIN_ORDER)} – es fehlen noch <b>${formatPrice(MIN_ORDER - subtotal)}</b>.</p>`
            : ""
        }
        <p class="cart-error" role="alert" hidden></p>
        <button type="button" class="black checkout-button" data-action="checkout"
          ${subtotal < MIN_ORDER ? "disabled" : ""}>Weiter zur Kasse</button>
        ${subtotal >= MIN_ORDER ? renderCash(subtotal) : ""}
        ${isDrawer ? `<button type="button" class="link-button cart-continue" data-action="close">Weiter einkaufen</button>` : ""}
      </div>`;
  }

  // Kleiner Link unter „Weiter zur Kasse“; aufgeklappt ein kurzes Formular (netlify/functions/cash-order.js)
  function renderCash(subtotal) {
    if (!cashOpen) {
      return `<button type="button" class="link-button cart-cash-link" data-action="cash-toggle"
        aria-expanded="false">oder abholen und bar bezahlen</button>`;
    }
    return `
      <button type="button" class="link-button cart-cash-link" data-action="cash-toggle"
        aria-expanded="true">Abholen und bar bezahlen ausblenden</button>
      <form class="cart-cash" data-cash-form novalidate>
        <p class="cart-cash-intro">Wir legen deine Bestellung zurück und melden uns per E-Mail wegen eines
          Abholtermins in Teningen. Du zahlst <b>${formatPrice(subtotal)}</b> bar bei Abholung.</p>
        <label>Name<input name="name" autocomplete="name" required value="${escapeHtml(cashDraft.name)}"></label>
        <label>E-Mail<input name="email" type="email" autocomplete="email" required value="${escapeHtml(cashDraft.email)}"></label>
        <label><span>Telefon <small>(optional)</small></span><input name="telefon" type="tel" autocomplete="tel" value="${escapeHtml(cashDraft.telefon)}"></label>
        <input name="website" class="visually-hidden" tabindex="-1" autocomplete="off" aria-hidden="true">
        <p class="cart-cash-legal">Es gelten unsere <a href="agb.html">AGB</a> und die
          <a href="widerruf.html">Widerrufsbelehrung</a>. Die Aufrundung ist bei Barzahlung nicht möglich.</p>
        <button type="submit" class="black cart-cash-submit">Zahlungspflichtig bestellen</button>
      </form>`;
  }

  async function submitCash(form) {
    const root = form.closest("[data-cart]");
    const errorBox = root.querySelector(".cart-error");
    const button = form.querySelector(".cart-cash-submit");
    const data = Object.fromEntries(new FormData(form));
    errorBox.hidden = true;

    if (!form.reportValidity()) return;
    button.disabled = true;
    button.textContent = "Wird gesendet …";
    try {
      const response = await fetch("/.netlify/functions/cash-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...data, items: readCart() }),
      });
      const result = await response.json();
      if (!response.ok) {
        if (Number.isInteger(result.index)) {
          root.querySelector(`[data-item-index="${result.index}"]`)?.classList.add("cart-item--error");
        }
        throw new Error(result.error || "Bestellung fehlgeschlagen.");
      }
      const params = new URLSearchParams({ nr: result.nummer || "", summe: String(result.summe || "") });
      writeCart([]);
      window.location.href = `/abholung-danke.html?${params}`;
    } catch (error) {
      errorBox.textContent =
        error instanceof TypeError ? "Verbindung zum Server fehlgeschlagen. Bitte versuche es erneut." : error.message;
      errorBox.hidden = false;
      errorBox.scrollIntoView({ block: "nearest", behavior: "smooth" });
      button.disabled = false;
      button.textContent = "Zahlungspflichtig bestellen";
    }
  }

  // ---------- Urlaubsmodus (js/urlaub.js) ----------

  let vacation = null;
  function shiftForVacation(isoDate) {
    return vacation && window.handheldtUrlaub ? window.handheldtUrlaub.nextShipDay(isoDate, vacation.zeiten || []) : isoDate;
  }

  // Hinweis im Warenkorb, wenn der Urlaub die Lieferzeit dieser Bestellung verschiebt
  function renderVacationNote(cart, preorderDate) {
    const info = vacation?.urlaub;
    if (!info || preorderDate) return "";
    const allInStock = cart.every((item) => item.inStock !== false);
    // Vor dem Bestellschluss (16 Uhr am letzten Werktag Mo–Fr davor) geht die Bestellung noch vor dem Urlaub raus
    const beforeCutoff = !info.aktiv && Date.now() < info.bestellschluss;
    const latest = beforeCutoff ? null : allInStock ? info.versandBis?.lager : info.versandBis?.gefertigt;
    if (!info.aktiv && !latest) return "";
    const range = `${formatDate(info.von)} bis ${formatDate(info.bis)}`;
    const text = info.aktiv
      ? `Wir sind bis zum <b>${formatDate(info.bis)}</b> im Urlaub und verschicken deine Bestellung ab dem <b>${formatDate(info.versandAb)}</b>.`
      : `Vom ${range} sind wir im Urlaub. Deine Bestellung verschicken wir spätestens am <b>${formatDate(latest)}</b>.`;
    return `<p class="cart-preorder-note">${text}</p>`;
  }

  if (window.handheldtUrlaub) {
    window.handheldtUrlaub.ready.then((data) => {
      vacation = data;
      if (data.urlaub) renderAll();
    });
  }

  function renderAll() {
    document.querySelectorAll("[data-cart]").forEach(renderCart);
  }

  // ---------- Aktionen ----------

  function changeQuantity(index, change) {
    const cart = readCart();
    if (!cart[index]) return;
    cart[index].quantity = Math.min(cart[index].quantity + change, 99, cart[index].available ?? 99);
    if (cart[index].quantity <= 0) cart.splice(index, 1);
    writeCart(cart);
  }

  function removeItem(index) {
    const cart = readCart();
    cart.splice(index, 1);
    writeCart(cart);
  }

  async function checkout(root, button) {
    const errorBox = root.querySelector(".cart-error");
    errorBox.hidden = true;
    button.disabled = true;
    button.textContent = "Wird zur Kasse weitergeleitet …";

    try {
      const response = await fetch("/.netlify/functions/create-checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: readCart(), aufrunden: roundUpChosen() }),
      });
      const data = await response.json();

      if (data.url) {
        // Warenkorb wird erst auf success.html geleert, damit er bei Abbruch erhalten bleibt
        window.location.href = data.url;
        return;
      }
      // Betroffene Position markieren, damit klar ist, was angepasst werden muss
      if (Number.isInteger(data.index)) {
        const row = root.querySelector(`[data-item-index="${data.index}"]`);
        if (row) {
          row.classList.add("cart-item--error");
          row.scrollIntoView({ block: "nearest", behavior: "smooth" });
        }
      }
      throw new Error(data.error || "Checkout fehlgeschlagen.");
    } catch (error) {
      console.error("Fehler beim Checkout:", error);
      errorBox.textContent =
        error instanceof TypeError ? "Verbindung zum Server fehlgeschlagen. Bitte versuche es erneut." : error.message;
      errorBox.hidden = false;
      button.disabled = false;
      button.textContent = "Weiter zur Kasse";
    }
  }

  function handleClick(event) {
    const target = event.target.closest("[data-action]");
    if (!target) return;
    const root = target.closest("[data-cart], .cart-drawer");
    const index = Number(target.dataset.index);

    switch (target.dataset.action) {
      case "increase":
        return changeQuantity(index, 1);
      case "decrease":
        return changeQuantity(index, -1);
      case "remove":
        return removeItem(index);
      case "upsell":
        return addUpsell();
      case "roundup":
        return setRoundUp(target.checked);
      case "checkout":
        return checkout(root, target);
      case "cash-toggle":
        cashOpen = !cashOpen;
        renderAll();
        if (cashOpen) {
          const form = (root || document).querySelector("[data-cash-form]");
          form?.scrollIntoView({ block: "nearest", behavior: "smooth" });
          form?.querySelector("input[name=name]")?.focus({ preventScroll: true });
        }
        return;
      case "close":
        return closeDrawer();
    }
  }

  // ---------- Seitenleiste ----------

  const drawer = document.getElementById("cart-drawer");
  const panel = drawer && drawer.querySelector("[data-cart]");

  function openDrawer() {
    // Auf der Warenkorb-Seite selbst braucht es keine Seitenleiste
    if (!drawer || document.querySelector('[data-cart="page"]')) return;
    lastFocused = document.activeElement;
    renderCart(panel);
    drawer.hidden = false;
    document.body.classList.add("cart-open");
    requestAnimationFrame(() => drawer.classList.add("is-open"));
    panel.focus();
    syncCartWithCatalog();
  }

  function closeDrawer() {
    if (!drawer || drawer.hidden) return;
    drawer.classList.remove("is-open");
    document.body.classList.remove("cart-open");
    setTimeout(() => (drawer.hidden = true), 300);
    if (lastFocused) lastFocused.focus();
  }

  // Tastatur: Esc schließt, Tab bleibt innerhalb der Seitenleiste
  function handleKeydown(event) {
    if (!drawer || drawer.hidden) return;
    if (event.key === "Escape") return closeDrawer();
    if (event.key !== "Tab") return;

    const focusable = panel.querySelectorAll("a[href], button:not([disabled])");
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && (document.activeElement === first || document.activeElement === panel)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  // ---------- Öffentliche Schnittstelle (für shop.js) ----------

  // Artikel hinzufügen; gleiche Ausführung wird zusammengefasst, höchstens so viele wie verfügbar
  function addItem(item) {
    const cart = readCart();
    const existing = cart.find(
      (entry) =>
        entry.productId === item.productId &&
        entry.size === item.size &&
        entry.color === item.color &&
        entry.variant === item.variant,
    );
    const max = Math.min(99, item.available ?? 99);
    if (existing) {
      existing.quantity = Math.min(existing.quantity + item.quantity, max);
      existing.available = item.available;
    } else {
      cart.push({ ...item, quantity: Math.min(item.quantity, max) });
    }
    writeCart(cart);
  }

  window.handheldtCart = {
    add(item) {
      addItem(item);
      openDrawer();
    },
    open: openDrawer,
    close: closeDrawer,
  };

  // ---------- Start ----------

  document.addEventListener("click", (event) => {
    const opener = event.target.closest("[data-cart-open]");
    if (opener && drawer && !document.querySelector('[data-cart="page"]')) {
      event.preventDefault();
      openDrawer();
      return;
    }
    if (event.target.closest("[data-cart], .cart-drawer")) handleClick(event);
  });
  document.addEventListener("keydown", handleKeydown);
  document.addEventListener("submit", (event) => {
    const form = event.target.closest("[data-cash-form]");
    if (!form) return;
    event.preventDefault();
    submitCash(form);
  });
  document.addEventListener("input", (event) => {
    if (event.target.closest("[data-cash-form]") && event.target.name in cashDraft) {
      cashDraft[event.target.name] = event.target.value;
    }
  });

  renderAll();
  if (document.querySelector('[data-cart="page"]')) syncCartWithCatalog();
})();
