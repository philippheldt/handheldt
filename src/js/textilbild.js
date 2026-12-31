// js/textilbild.js – gezeichnete Textilien mit Druckposition als SVG.
// Genutzt im Konfigurator (js/configurator.js) und in der Bestellübersicht (bestellungen.html → „Anfragen“),
// damit Kunden und Team dasselbe Bild sehen. T-Shirt, Tote Bag und Hand-Logo sind aus den Originalbildern in
// img/configurator/config/ nachgezeichnet, die übrigen Formen im selben Stil ergänzt (Zeichenfläche 524 × 524).
//
// textilbild(code, hex, seite, druck) -> SVG als Text
//   code:  Produktcode aus druckoptionen.json, hex: Textilfarbe "#rrggbb", seite: "Vorne" | "Hinten"
//   druck: { size: "Klein"|"Mittel"|"Groß", position, colors: "1"|"2"|"3"|"4 oder mehr" } oder null (kein Druck)
//   Links/Rechts sind vom Betrachter aus gemeint.

(function () {
  const TEE = (neck) =>
    `M260 457C282 457 300 457 300 456C302 455 361 456 376 457C398 459 396 463 392 412C390 379 389 370 385 334C383 313 382 310 381 288C380 278 379 264 379 257C377 242 377 243 387 249C394 253 395 254 397 253C401 251 410 244 421 235C432 226 447 214 458 207C474 197 474 199 460 184C448 172 438 159 426 142C396 98 396 98 339 80C326 75 317 71 312 67${neck}C198 76 171 89 154 94C129 102 126 104 108 128C90 152 76 170 67 179C49 199 49 198 63 208C95 230 105 237 115 245C133 259 130 258 140 252C144 249 148 246 149 246C150 246 150 246 149 261C149 267 148 283 148 296C147 334 146 343 143 362C142 371 140 388 139 398C139 409 138 419 138 421C136 429 135 453 135 455C136 457 137 458 161 458C175 458 187 458 187 458C187 459 203 458 260 457Z`;
  const LONG_SLEEVES = (neck) =>
    `M216 64${neck}C312 62 326 75 339 80C370 90 392 96 404 112C424 140 438 200 448 262C456 312 465 360 468 402C469 411 466 413 458 415C448 417 437 419 428 420C421 421 419 418 418 411C411 362 397 300 380 242C381 270 382 310 386 346C390 385 393 420 393 448C393 457 390 458 376 457C330 455 230 459 160 458C139 458 135 458 135 449C136 420 139 385 143 352C147 310 148 270 148 242C131 300 117 362 110 411C109 419 106 421 99 420C90 419 79 417 70 415C62 413 59 411 60 402C64 358 72 310 80 262C89 200 103 138 124 112C136 96 160 92 180 84C196 78 204 69 216 64Z`;
  const CUFFS = "M63 390C80 393 96 396 112 398M465 390C449 393 432 396 416 398M137 436C220 439 310 434 392 437";
  const BODY = (neck) =>
    `M196 72${neck}C336 66 345 74 356 80C376 88 392 94 402 108C418 130 430 156 441 180C446 190 444 194 436 199C422 207 408 214 394 220C385 224 381 221 379 212C377 203 371 203 370 214C371 260 374 300 376 338C377 352 372 360 360 366C330 380 312 405 308 440C307 454 304 458 294 458C272 456 250 457 230 458C219 458 216 455 215 444C211 406 192 380 162 367C150 361 146 353 147 340C150 300 153 255 152 214C151 203 145 203 143 212C141 221 137 224 128 220C114 214 100 207 86 199C78 194 77 190 82 180C92 156 104 130 120 108C131 93 150 88 168 80C178 75 187 66 196 72Z`;
  const HOOD = "M196 86C188 50 205 22 236 17C255 14 275 15 290 19C316 27 330 52 324 86C305 110 218 112 196 86Z";
  const TOTE =
    "M214 458C223 457 268 456 322 455C365 454 367 452 366 432C365 425 364 398 363 336C361 291 359 231 358 222L358 215L352 215C348 215 340 216 334 217C313 221 308 221 308 217C307 213 305 195 304 174C303 165 302 153 302 148C301 144 300 131 300 120C298 63 274 34 237 42C202 49 196 71 200 195C200 220 200 225 199 225C198 225 188 225 176 225C151 225 154 222 156 250C157 272 159 330 160 384C160 433 163 456 168 458C170 459 203 459 214 458ZM218 222C210 169 212 84 221 67C229 51 244 45 258 53C280 65 286 83 286 143C287 174 287 180 288 188C293 220 292 223 268 223C258 223 245 224 240 224C216 227 218 227 218 222Z";
  const CLOTH =
    "M120 96C200 90 330 94 402 92C412 93 413 98 412 110C409 200 414 320 411 420C411 431 407 434 396 433C310 430 210 436 126 432C115 432 112 428 113 418C117 310 110 210 112 108C112 99 113 96 120 96Z";

  // form: Flächen, linien: feine Linien (Bündchen, Kapuze …), mitte: fester Mittelpunkt des Drucks,
  // oben/unten: Grenzen für „Oben“ und „Unten“ auf der Rückseite
  const TEXTILES = {
    TSHI: {
      Vorne: { form: [TEE("C308 64 308 64 305 65C274 77 228 78 218 66C216 63 216 64 209 68")] },
      Hinten: { form: [TEE("C308 63 306 62 303 62C280 66 243 66 221 62C216 62 214 64 209 68")] },
      oben: 92, unten: 432,
    },
    SWEA: {
      Vorne: { form: [LONG_SLEEVES("C228 78 274 77 305 65")], linien: CUFFS + "M206 70C224 95 298 95 315 70" },
      Hinten: { form: [LONG_SLEEVES("C240 68 280 68 305 64")], linien: CUFFS + "M206 70C235 82 288 82 315 70" },
      oben: 98, unten: 422,
    },
    HOOD: {
      Vorne: {
        form: [LONG_SLEEVES("C228 78 274 77 305 65"), HOOD],
        linien: CUFFS + "M225 92C204 62 222 37 260 36C298 37 316 62 297 92M196 86C218 112 305 110 324 86M194 435C195 402 206 374 216 358C245 355 280 356 305 358C316 376 326 402 327 435M241 106C240 120 243 132 241 146M279 106C281 120 278 130 280 142",
      },
      Hinten: { form: [LONG_SLEEVES("C228 78 274 77 305 65"), HOOD], linien: CUFFS + "M196 86C218 112 305 110 324 86" },
      oben: 120, unten: 422,
    },
    BABY: {
      Vorne: { form: [BODY("C214 98 306 98 326 71")], linien: "M182 75C205 113 315 113 340 75", knoepfe: true },
      Hinten: { form: [BODY("C225 82 296 82 326 71")], linien: "M182 75C220 96 302 96 340 75" },
      mitte: [261, 232],
    },
    TOTE: { Vorne: { form: [TOTE] }, Hinten: { form: [TOTE] }, mitte: [260, 338] },
    SONS: { Vorne: { form: [CLOTH] }, Hinten: { form: [CLOTH] }, mitte: [262, 262] },
  };

  // Hand-Logo als Beispielmotiv in vier Teilen (Größe „Groß“, Mittelpunkt 255.5 / 229, 132 hoch)
  const HAND = [
    "M227.2 173.4L242.5 177.5V223.5C258 225 268.3 237 268.3 252C268.3 259 267 264 264.5 269.2L251.4 262.3C253.5 258 253.4 253 252 249C249 241 242 238.5 234 238.5H227.2Z",
    "M249.2 163L264.8 167V224.3C260 221.4 255 219.4 249.2 217.4Z",
    "M271.8 168.4L287 172.4V224.4H271.8Z",
    "M293.5 190.4L309 194.5V252C309 276 291 294.6 267 294.6C258 294.6 250 291.8 243 287.3L202 258.2L213 247.6L250 273.5C255 277 260 279 267 279C282 279 293.5 267 293.5 252Z",
  ];
  const HEIGHT = 132;
  // Größe und Lage auf der Vorderseite, wie in den Originalbildern
  const SIZES = {
    Klein: { scale: 0.29, y: 202, Links: 199, Mitte: 260, Rechts: 322 },
    Mittel: { scale: 0.59, y: 220, Links: 207, Mitte: 258, Rechts: 310 },
    Groß: { scale: 1, y: 229, Links: 214, Mitte: 256, Rechts: 298 },
  };

  const WHITE = "#ffffff";
  const DARK = "#0c0b21";
  const YELLOW = "#f5c380";
  const TEAL = "#6bafaa";
  const CORAL = "#e07a5f";

  function brightness(hex) {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    return r * 0.299 + g * 0.587 + b * 0.114;
  }

  // Farben der vier Teile. Auf sehr hellen bzw. dunklen Textilien wird Weiß bzw. Dunkelblau ersetzt.
  function inks(count, light) {
    const white = light > 170 ? CORAL : WHITE;
    const dark = light < 75 ? CORAL : DARK;
    if (count === "1") return Array(4).fill(light > 170 ? DARK : WHITE);
    if (count === "2") return [white, white, dark, dark];
    if (count === "3") return [YELLOW, white, white, dark];
    return [YELLOW, white, TEAL, dark];
  }

  function motif(textile, side, print, light) {
    const size = SIZES[print.size] || SIZES.Mittel;
    let [x, y] = textile.mitte || [size[print.position] || size.Mitte, size.y];
    if (side === "Hinten" && !textile.mitte) {
      const half = (HEIGHT * size.scale) / 2;
      x = size.Mitte;
      y = print.position === "Oben" ? textile.oben + half : print.position === "Unten" ? textile.unten - half : 262;
    }
    const colors = inks(print.colors, light);
    return `<g transform="translate(${x} ${y}) scale(${size.scale}) translate(-255.5 -229)">${HAND.map((d, i) => `<path d="${d}" fill="${colors[i]}"/>`).join("")}</g>`;
  }

  // Sonderwunsch: Stern neben dem Textil statt eines Motivs an einer bestimmten Stelle
  function star(hex, light) {
    const points = Array.from({ length: 10 }, (_, i) => {
      const r = i % 2 ? 7 : 17;
      const a = (Math.PI / 5) * i - Math.PI / 2;
      return `${(458 + r * Math.cos(a)).toFixed(1)},${(73 + r * Math.sin(a)).toFixed(1)}`;
    });
    return `<circle cx="458" cy="73" r="24" fill="${light > 170 ? DARK : hex}"/><polygon points="${points.join(" ")}" fill="#fff"/>`;
  }

  window.textilbild = function (code, hex, side, print) {
    const textile = TEXTILES[code] || TEXTILES.SONS;
    const view = textile[side] || textile.Vorne;
    const color = /^#[0-9a-f]{6}$/i.test(hex || "") ? hex : "#e2e0da";
    const light = brightness(color);
    // Fast weiße Textilien bekommen einen zarten Rand, damit sie sich vom Hintergrund abheben
    const edge = light > 215 ? ` stroke="${DARK}" stroke-opacity="0.22" stroke-width="3"` : "";
    const line = light > 110 ? DARK : WHITE;
    return `<svg viewBox="30 0 464 480" aria-hidden="true" focusable="false">
      <g fill="${color}" fill-rule="evenodd"${edge}>${view.form.map((d) => `<path d="${d}"/>`).join("")}</g>
      ${view.linien ? `<path d="${view.linien}" fill="none" stroke="${line}" stroke-opacity="0.4" stroke-width="3" stroke-linecap="round"/>` : ""}
      ${view.knoepfe ? `<g fill="${line}" fill-opacity="0.4"><circle cx="238" cy="441" r="4.5"/><circle cx="262" cy="440" r="4.5"/><circle cx="286" cy="441" r="4.5"/></g>` : ""}
      ${!print ? "" : print.position === "Sonderwunsch" ? star(color, light) : motif(textile, side, print, light)}
    </svg>`;
  };
})();
