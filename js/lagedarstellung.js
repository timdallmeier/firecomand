// Lagedarstellung (gebundene Einsätze): taktisches Arbeitsblatt zum Zeichnen mit dem Apple Pencil.
// Aufbau wie die Papiervorlage: je 8 Kästchen oben und unten (Fahrzeug / taktisches Zeichen / Besatzung),
// in der Mitte das karierte Feld – wahlweise ersetzt durch die Karte des Ortsteils.
// Pencil (und Maus) zeichnet, Finger verschieben und zoomen – gezoomt wird nur das Feld.
// Gespeichert wird nur der aktuelle Stand; „Rückgängig“ (10 Schritte) lebt nur im Arbeitsspeicher.

import { api } from "./api.js";
import { KARTEN, KARTEN_QUELLE, ORTSTEILE, einsatzOrt } from "./daten/struktur.js";
import { formErkennen } from "./formen.js";
import { icon } from "./symbole.js";
import { dialog, dialogSchliessen, esc, toast } from "./ui.js";

// ---- Geometrie des Blatts (logische Einheiten wie die Vorlage 1308 × 1088) ----------------------
export const BLATT = { w: 1308, h: 1088 };
const KASTEN = { anzahl: 8, x0: 33, schritt: 159, b: 127, h: 128, kopf: 31, fuss: 97 };
const OBEN_Y = 12, UNTEN_Y = 945;
export const FELD = { x: 33, y: 155, w: 1239, h: 774 };
const STREIFEN = { oben: { y: 0, h: 150 }, unten: { y: 938, h: 150 } };
const RASTER = 38.7;                 // Kästchengröße im Feld (32 × 20 Kästchen)
const AUFL = { streifen: 2, feld: 2.5 };   // Pixel je logischer Einheit
const MAX_ZOOM = 5;
const SCHRITTE = 10;

const FARBEN = [
  { key: "rot", wert: "#d0302a", name: "Rot" },
  { key: "blau", wert: "#1f5fbf", name: "Blau" },
  { key: "schwarz", wert: "#111111", name: "Schwarz" },
  { key: "gruen", wert: "#1e8a46", name: "Grün" },
];
const STAERKEN = { duenn: 2.6, dick: 6 };  // Bildschirm-Pixel (bleiben beim Zoomen gleich dick)
const RADIERER = 28;

// ---- Vorlage zeichnen (auch für den Lagebericht) -----------------------------------------------
function kaestenZeichnen(ctx, y) {
  for (let i = 0; i < KASTEN.anzahl; i++) {
    const x = KASTEN.x0 + i * KASTEN.schritt;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(x, y, KASTEN.b, KASTEN.h);
    ctx.strokeStyle = "#3a3a3a";
    ctx.lineWidth = 1.2;
    ctx.strokeRect(x, y, KASTEN.b, KASTEN.h);
    ctx.beginPath();
    ctx.moveTo(x, y + KASTEN.kopf); ctx.lineTo(x + KASTEN.b, y + KASTEN.kopf);
    ctx.moveTo(x, y + KASTEN.fuss); ctx.lineTo(x + KASTEN.b, y + KASTEN.fuss);
    ctx.stroke();
  }
}
function rasterZeichnen(ctx, w, h) {
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = "#a9a9a9";
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  for (let x = RASTER; x < w - 1; x += RASTER) { ctx.moveTo(x, 0); ctx.lineTo(x, h); }
  for (let y = RASTER; y < h - 1; y += RASTER) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
  ctx.stroke();
  ctx.strokeStyle = "#3a3a3a";
  ctx.lineWidth = 1.2;
  ctx.strokeRect(0, 0, w, h);
}
/** Karte „contain“ in das Feld einpassen: liefert x, y, w, h im Feld. */
function karteEinpassen(bw, bh, w, h) {
  const s = Math.min(w / bw, h / bh);
  return { x: (w - bw * s) / 2, y: (h - bh * s) / 2, w: bw * s, h: bh * s };
}
const bildLaden = (src) => new Promise((ok, fehler) => {
  const i = new Image();
  i.onload = () => ok(i);
  i.onerror = () => fehler(new Error(`Bild konnte nicht geladen werden: ${src}`));
  i.src = src;
});

/**
 * Lagebericht: Abbild des Blatts als JPEG (ohne Zoom, ganzes Blatt).
 * Liefert { bytes, breite, hoehe, zeit } oder null.
 */
export async function lagebildAlsJpeg(lb, faktor = 1.5) {
  if (!lb) return null;
  const c = document.createElement("canvas");
  c.width = Math.round(BLATT.w * faktor);
  c.height = Math.round(BLATT.h * faktor);
  const ctx = c.getContext("2d");
  ctx.scale(faktor, faktor);
  ctx.fillStyle = "#d9d9d9";
  ctx.fillRect(0, 0, BLATT.w, BLATT.h);
  kaestenZeichnen(ctx, OBEN_Y);
  kaestenZeichnen(ctx, UNTEN_Y);
  ctx.save();
  ctx.translate(FELD.x, FELD.y);
  if (lb.karte && KARTEN[lb.karte]) {
    ctx.fillStyle = "#eef0f2";
    ctx.fillRect(0, 0, FELD.w, FELD.h);
    const k = await bildLaden(KARTEN[lb.karte].datei);
    const r = karteEinpassen(k.naturalWidth, k.naturalHeight, FELD.w, FELD.h);
    ctx.drawImage(k, r.x, r.y, r.w, r.h);
    ctx.font = "11px Helvetica, Arial, sans-serif";
    ctx.fillStyle = "rgba(255,255,255,.85)";
    const t = KARTEN_QUELLE;
    const tw = ctx.measureText(t).width;
    ctx.fillRect(FELD.w - tw - 12, FELD.h - 18, tw + 10, 16);
    ctx.fillStyle = "#333";
    ctx.fillText(t, FELD.w - tw - 7, FELD.h - 6);
    ctx.strokeStyle = "#3a3a3a"; ctx.lineWidth = 1.2; ctx.strokeRect(0, 0, FELD.w, FELD.h);
  } else rasterZeichnen(ctx, FELD.w, FELD.h);
  if (lb.feld) ctx.drawImage(await bildLaden(lb.feld), 0, 0, FELD.w, FELD.h);
  ctx.restore();
  if (lb.oben) ctx.drawImage(await bildLaden(lb.oben), 0, STREIFEN.oben.y, BLATT.w, STREIFEN.oben.h);
  if (lb.unten) ctx.drawImage(await bildLaden(lb.unten), 0, STREIFEN.unten.y, BLATT.w, STREIFEN.unten.h);
  const blob = await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.86));
  return { bytes: new Uint8Array(await blob.arrayBuffer()), breite: c.width, hoehe: c.height, zeit: lb.zeit || null };
}

// ---- Zeichenfläche: sichtbare Leinwand + Basis (alles älter als 10 Schritte) -------------------
class Flaeche {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.basis = document.createElement("canvas");
    this.basis.width = canvas.width;
    this.basis.height = canvas.height;
    this.bctx = this.basis.getContext("2d");
  }
  leeren() {
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.bctx.clearRect(0, 0, this.basis.width, this.basis.height);
  }
  async laden(dataUrl) {
    if (!dataUrl) return;
    const i = await bildLaden(dataUrl);
    this.bctx.drawImage(i, 0, 0, this.basis.width, this.basis.height);
    this.ctx.drawImage(i, 0, 0, this.canvas.width, this.canvas.height);
  }
  /** Sichtbare Leinwand neu aufbauen: Basis + übrige Striche dieser Fläche. */
  neuZeichnen(striche) {
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.ctx.drawImage(this.basis, 0, 0);
    for (const s of striche) strichZeichnen(this.ctx, s);
  }
  einbrennen(s) { strichZeichnen(this.bctx, s); }
  async alsDataUrl() {
    const blob = await new Promise((ok) => this.canvas.toBlob(ok, "image/png"));
    return new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(blob); });
  }
}

function segment(ctx, s, a, b) {
  ctx.globalCompositeOperation = s.radierer ? "destination-out" : "source-over";
  ctx.strokeStyle = s.farbe;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.lineWidth = b[2];
  ctx.beginPath();
  ctx.moveTo(a[0], a[1]);
  ctx.lineTo(b[0], b[1]);
  ctx.stroke();
  ctx.globalCompositeOperation = "source-over";
}
function strichZeichnen(ctx, s) {
  const p = s.punkte;
  if (p.length === 1) { segment(ctx, s, p[0], [p[0][0] + 0.01, p[0][1], p[0][2]]); return; }
  for (let i = 1; i < p.length; i++) segment(ctx, s, p[i - 1], p[i]);
}

// ---- Seite -----------------------------------------------------------------------------------
let aufraeumen = null;     // vorherige Seite: Speichern + Listener lösen

export async function zeigeLagedarstellung(main, ctx) {
  aufraeumen?.();
  const d = ctx.daten();
  const e = d.einsatz;
  const laufend = e.status === "laufend";
  const lb = (await api.lagebildLesen()) || { karte: null, feld: null, oben: null, unten: null };
  let karte = lb.karte && KARTEN[lb.karte] ? lb.karte : null;

  const kaestenSvg = (y) => Array.from({ length: KASTEN.anzahl }, (_, i) => {
    const x = KASTEN.x0 + i * KASTEN.schritt;
    return `<rect x="${x}" y="${y}" width="${KASTEN.b}" height="${KASTEN.h}" fill="#fff" stroke="#3a3a3a" stroke-width="1.2"/>
      <line x1="${x}" y1="${y + KASTEN.kopf}" x2="${x + KASTEN.b}" y2="${y + KASTEN.kopf}" stroke="#3a3a3a" stroke-width="1.2"/>
      <line x1="${x}" y1="${y + KASTEN.fuss}" x2="${x + KASTEN.b}" y2="${y + KASTEN.fuss}" stroke="#3a3a3a" stroke-width="1.2"/>`;
  }).join("");
  const pct = (v, g) => `${(v / g) * 100}%`;
  const werkzeug = { farbe: FARBEN[0].wert, staerke: "duenn", radierer: false, finger: false };

  const ICON = {
    zurueck: `<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>`,
    stift: `<svg viewBox="0 0 24 24"><path d="M4 20l1.2-4.6L15.8 4.8a2 2 0 0 1 2.8 0l.6.6a2 2 0 0 1 0 2.8L8.6 18.8z"/><path d="M13.8 6.8l3.4 3.4"/></svg>`,
    radierer: `<svg viewBox="0 0 24 24"><path d="M8.5 19.5h11"/><path d="M4.6 15.1l9.5-9.5a2 2 0 0 1 2.8 0l2.5 2.5a2 2 0 0 1 0 2.8l-8.3 8.3a1 1 0 0 1-.7.3H8a1 1 0 0 1-.7-.3l-2.7-2.7a1 1 0 0 1 0-1.4z"/><path d="M9.3 10.4l5.3 5.3"/></svg>`,
    zurueckNehmen: `<svg viewBox="0 0 24 24"><path d="M9 7L4.5 11.5 9 16"/><path d="M5 11.5h9.5a5 5 0 0 1 0 10H11"/></svg>`,
    menue: `<svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16"/></svg>`,
  };

  document.body.classList.add("lb-modus");
  main.innerHTML = `
    <div class="lb-seite">
      <nav class="lb-schiene" aria-label="Lagedarstellung">
        <a class="lb-ikon" href="#/einsatz/${e.id}" aria-label="Zurück zum Einsatz">${ICON.zurueck}</a>
        ${laufend ? `<button class="lb-ikon lb-werkzeug" type="button" data-werkzeug aria-label="Stift, Farbe und Radierer" aria-expanded="false">
            <span data-werkzeug-ikon>${ICON.stift}</span><i class="lb-punkt" data-werkzeug-punkt></i></button>
          <button class="lb-ikon" type="button" data-zurueck disabled aria-label="Rückgängig">${ICON.zurueckNehmen}</button>` : ""}
        <button class="lb-ikon lb-zoom" type="button" data-zoom-reset aria-label="Zoom zurücksetzen">100 %</button>
        <span class="lb-abstand"></span>
        <button class="lb-ikon" type="button" data-menue aria-label="Menü" aria-expanded="false">${ICON.menue}</button>
      </nav>
      ${laufend ? `<div class="lb-pop lb-palette" data-palette hidden>
        <div class="lb-gruppe">${FARBEN.map((f, i) => `<button class="lb-farbe" type="button" data-farbe="${f.wert}" style="--f:${f.wert}" aria-label="${f.name}" aria-pressed="${i === 0}"></button>`).join("")}</div>
        <div class="lb-gruppe seg">
          <button type="button" data-staerke="duenn" aria-pressed="true" aria-label="Dünn"><span class="lb-strich duenn"></span></button>
          <button type="button" data-staerke="dick" aria-pressed="false" aria-label="Dick"><span class="lb-strich dick"></span></button>
        </div>
        <button class="lb-ikon lb-radierer" type="button" data-radierer aria-pressed="false" aria-label="Radierer">${ICON.radierer}</button>
      </div>` : ""}
      <div class="lb-pop lb-menue" data-menue-liste hidden>
        <div class="lb-menue-kopf"><b>${esc(e.nummer)} · ${esc(e.stichwort)}</b><span>${esc(einsatzOrt(e))}${laufend ? "" : " · beendet, nur Ansicht"}</span></div>
        ${laufend ? `<button type="button" data-karte>Bilddatei hinzufügen</button>
        <button type="button" data-finger aria-pressed="false">Mit Finger zeichnen<span class="lb-schalter"></span></button>
        <button type="button" class="gefahr" data-loeschen>Alles löschen</button>
        <hr>
        <button type="button" data-aktion="etb-neu">+ ETB</button>
        <button type="button" data-aktion="lagemeldung">Lagemeldung</button>` : ""}
        <button type="button" data-aktion="mehr">Weitere Aktionen</button>
        <p>Pencil zeichnet · Finger verschieben und zoomen · Stift am Strichende kurz halten → Form · gespeichert wird automatisch</p>
      </div>
      <div class="lb-buehne" data-buehne>
      <div class="lb-blatt" data-blatt>
        <svg class="lb-vorlage" viewBox="0 0 ${BLATT.w} ${BLATT.h}" preserveAspectRatio="none" aria-hidden="true">
          <rect width="${BLATT.w}" height="${BLATT.h}" fill="#d9d9d9"/>${kaestenSvg(OBEN_Y)}${kaestenSvg(UNTEN_Y)}
        </svg>
        <canvas class="lb-streifen" data-flaeche="oben" width="${BLATT.w * AUFL.streifen}" height="${STREIFEN.oben.h * AUFL.streifen}"
          style="top:${pct(STREIFEN.oben.y, BLATT.h)};height:${pct(STREIFEN.oben.h, BLATT.h)}"></canvas>
        <canvas class="lb-streifen" data-flaeche="unten" width="${BLATT.w * AUFL.streifen}" height="${STREIFEN.unten.h * AUFL.streifen}"
          style="top:${pct(STREIFEN.unten.y, BLATT.h)};height:${pct(STREIFEN.unten.h, BLATT.h)}"></canvas>
        <div class="lb-feld" data-feld style="left:${pct(FELD.x, BLATT.w)};top:${pct(FELD.y, BLATT.h)};width:${pct(FELD.w, BLATT.w)};height:${pct(FELD.h, BLATT.h)}">
          <div class="lb-inhalt" data-inhalt>
            <svg class="lb-raster" data-raster viewBox="0 0 ${FELD.w} ${FELD.h}" preserveAspectRatio="none" aria-hidden="true">
              <defs><pattern id="lb-kaestchen" width="${RASTER}" height="${RASTER}" patternUnits="userSpaceOnUse">
                <path d="M ${RASTER} 0 L 0 0 0 ${RASTER}" fill="none" stroke="#a9a9a9" stroke-width="0.8"/></pattern></defs>
              <rect width="${FELD.w}" height="${FELD.h}" fill="#fff"/><rect width="${FELD.w}" height="${FELD.h}" fill="url(#lb-kaestchen)"/>
            </svg>
            <img class="lb-karte" data-kartenbild alt="" hidden draggable="false">
            <canvas class="lb-zeichnung" data-flaeche="feld" width="${Math.round(FELD.w * AUFL.feld)}" height="${Math.round(FELD.h * AUFL.feld)}"></canvas>
          </div>
          <span class="lb-quelle" data-quelle hidden>${esc(KARTEN_QUELLE)}</span>
        </div>
      </div>
      </div>
    </div>`;

  // ---- Elemente --------------------------------------------------------------------------
  const blatt = main.querySelector("[data-blatt]");
  const feldEl = main.querySelector("[data-feld]");
  const inhalt = main.querySelector("[data-inhalt]");
  const kartenbild = main.querySelector("[data-kartenbild]");
  const raster = main.querySelector("[data-raster]");
  const quelle = main.querySelector("[data-quelle]");
  const zurueckKnopf = main.querySelector("[data-zurueck]");
  const flaechen = {};
  for (const c of main.querySelectorAll("[data-flaeche]")) flaechen[c.dataset.flaeche] = new Flaeche(c);
  await Promise.all([flaechen.feld.laden(lb.feld), flaechen.oben.laden(lb.oben), flaechen.unten.laden(lb.unten)]);

  const karteAnzeigen = () => {
    if (karte) {
      kartenbild.src = KARTEN[karte].datei;
      kartenbild.onload = () => {
        const r = karteEinpassen(kartenbild.naturalWidth, kartenbild.naturalHeight, FELD.w, FELD.h);
        Object.assign(kartenbild.style, { left: pct(r.x, FELD.w), top: pct(r.y, FELD.h), width: pct(r.w, FELD.w), height: pct(r.h, FELD.h) });
      };
    }
    kartenbild.hidden = !karte;
    raster.style.display = karte ? "none" : "";
    feldEl.classList.toggle("mit-karte", !!karte);
    quelle.hidden = !karte;
  };
  karteAnzeigen();

  // Blattgröße: so groß wie möglich, ohne dass die Seite scrollen muss
  // Blatt so groß wie möglich in die freie Fläche (Bühne) einpassen
  const buehne = main.querySelector("[data-buehne]");
  const groesse = () => {
    const breite = Math.min(buehne.clientWidth, buehne.clientHeight * BLATT.w / BLATT.h);
    blatt.style.width = `${Math.floor(breite)}px`;
  };
  groesse();

  // ---- Zoom (nur Feld) ------------------------------------------------------------------
  const zoom = { s: 1, x: 0, y: 0 };
  const zoomKnopf = main.querySelector("[data-zoom-reset]");
  const zoomSetzen = () => {
    const w = feldEl.clientWidth, h = feldEl.clientHeight;
    zoom.s = Math.min(MAX_ZOOM, Math.max(1, zoom.s));
    zoom.x = Math.min(0, Math.max(w * (1 - zoom.s), zoom.x));
    zoom.y = Math.min(0, Math.max(h * (1 - zoom.s), zoom.y));
    inhalt.style.transform = `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.s})`;
    if (zoomKnopf) zoomKnopf.textContent = `${Math.round(zoom.s * 100)} %`;
  };
  const zoomUm = (faktor, px, py) => {
    const s0 = zoom.s;
    const s1 = Math.min(MAX_ZOOM, Math.max(1, s0 * faktor));
    zoom.x = px - (px - zoom.x) * (s1 / s0);
    zoom.y = py - (py - zoom.y) * (s1 / s0);
    zoom.s = s1;
    zoomSetzen();
  };
  zoomKnopf?.addEventListener("click", () => { zoom.s = 1; zoom.x = 0; zoom.y = 0; zoomSetzen(); });
  const beobachter = new ResizeObserver(() => { groesse(); zoomSetzen(); });
  beobachter.observe(buehne);
  feldEl.addEventListener("wheel", (ev) => {
    ev.preventDefault();
    const r = feldEl.getBoundingClientRect();
    zoomUm(Math.exp(-ev.deltaY * 0.0015), ev.clientX - r.left, ev.clientY - r.top);
  }, { passive: false });

  // ---- Zeichnen, Rückgängig, Speichern ---------------------------------------------------
  const schritte = [];    // [{ teile: [{ name, strich }] }] – höchstens 10, nur im Arbeitsspeicher
  // Ein Strich darf über Kästchen und Feld laufen: je Fläche ein Teilstück, Rückgängig nimmt alle zusammen zurück.
  const striche = (name) => schritte.flatMap((x) => x.teile).filter((t) => t.name === name).map((t) => t.strich);
  const neuAufbauen = (namen) => { for (const n of new Set(namen)) flaechen[n].neuZeichnen(striche(n)); };
  const knoepfeAktualisieren = () => { if (zurueckKnopf) zurueckKnopf.disabled = !schritte.length; };
  let speicherTimer = null;
  let geaendert = false;
  const speichern = async () => {
    clearTimeout(speicherTimer);
    speicherTimer = null;
    if (!geaendert) return;
    geaendert = false;
    try {
      const [feld, oben, unten] = await Promise.all([flaechen.feld.alsDataUrl(), flaechen.oben.alsDataUrl(), flaechen.unten.alsDataUrl()]);
      await api.lagebildSpeichern({ karte, feld, oben, unten });
    } catch (err) { geaendert = true; toast(`Lagedarstellung nicht gespeichert: ${err.message}`, "fehler"); }
  };
  const spaeterSpeichern = () => { geaendert = true; clearTimeout(speicherTimer); speicherTimer = setTimeout(speichern, 1200); };
  const strichFertig = (teile, vorher = null) => {
    schritte.push(vorher ? { teile, vorher } : { teile });
    if (schritte.length > SCHRITTE) {
      const alt = schritte.shift();
      for (const t of alt.teile) flaechen[t.name].einbrennen(t.strich);
    }
    knoepfeAktualisieren();
    spaeterSpeichern();
  };
  zurueckKnopf?.addEventListener("click", () => {
    const s = schritte[schritte.length - 1];
    if (!s) return;
    const namen = s.teile.map((t) => t.name);
    if (s.vorher) { s.teile = s.vorher; delete s.vorher; }   // erkannte Form → zurück zum Freihandstrich
    else schritte.pop();
    neuAufbauen(namen);
    knoepfeAktualisieren();
    spaeterSpeichern();
  });

  // Zeiger auf Leinwand-Pixel umrechnen (berücksichtigt den Zoom)
  const punkt = (canvas, ev, breiteBildschirm) => {
    const r = canvas.getBoundingClientRect();
    const k = canvas.width / r.width;
    const druck = ev.pointerType === "pen" ? 0.55 + (ev.pressure || 0.5) * 0.9 : 1;
    return [(ev.clientX - r.left) * k, (ev.clientY - r.top) * k, breiteBildschirm * k * druck];
  };
  const strichBreite = () => (werkzeug.radierer ? RADIERER : STAERKEN[werkzeug.staerke]);
  const darfZeichnen = (ev) => laufend && (ev.pointerType === "pen" || ev.pointerType === "mouse" || (ev.pointerType === "touch" && werkzeug.finger));

  // Bildschirmbereich je Fläche (Feld: sichtbarer Ausschnitt, nicht die gezoomte Leinwand)
  const bereich = (name) => (name === "feld" ? feldEl : flaechen[name].canvas).getBoundingClientRect();
  const beruehrt = (r, a, b) => Math.max(a.clientX, b.clientX) >= r.left && Math.min(a.clientX, b.clientX) <= r.right
    && Math.max(a.clientY, b.clientY) >= r.top && Math.min(a.clientY, b.clientY) <= r.bottom;

  let aktiv = null;   // { id, teile: [{ name, strich }], offen: { name: strich }, letzter: {clientX, clientY, pressure, pointerType} }
  const zeichnenStart = (name, ev) => {
    const f = flaechen[name];
    const strich = { farbe: werkzeug.farbe, radierer: werkzeug.radierer, punkte: [punkt(f.canvas, ev, strichBreite())] };
    aktiv = { id: ev.pointerId, teile: [{ name, strich }], offen: { [name]: strich }, letzter: ev, halt: null, uhr: 0 };
    strichZeichnen(f.ctx, strich);
    haltenBeobachten(ev);
  };
  // Stift am Strichende kurz still halten → Form erkennen (Linie, Rechteck, Kreis/Ellipse, Dreieck)
  const HALTEN_MS = 500, HALTEN_PX = 5;
  const haltenBeobachten = (ev) => {
    const a = aktiv;
    if (!a || a.eingerastet) return;
    if (a.halt && Math.hypot(ev.clientX - a.halt.x, ev.clientY - a.halt.y) < HALTEN_PX) return;
    a.halt = { x: ev.clientX, y: ev.clientY };
    clearTimeout(a.uhr);
    a.uhr = setTimeout(() => { if (aktiv === a) einrasten(a); }, HALTEN_MS);
  };
  const einrasten = (a) => {
    if (a.teile.length !== 1 || a.teile[0].strich.radierer) return;   // nur innerhalb einer Fläche, nicht beim Radieren
    const { name, strich } = a.teile[0];
    const erg = formErkennen(strich.punkte);
    if (!erg) return;
    const breiten = strich.punkte.map((q) => q[2]).sort((x, y) => x - y);
    const b = breiten[Math.floor(breiten.length / 2)];
    const neu = { farbe: strich.farbe, radierer: false, form: erg.art, punkte: erg.punkte.map((q) => [q[0], q[1], b]) };
    a.vorher = a.teile;
    a.teile = [{ name, strich: neu }];
    a.eingerastet = true;
    flaechen[name].neuZeichnen(striche(name));
    strichZeichnen(flaechen[name].ctx, neu);
  };
  const zeichnenWeiter = (ev) => {
    if (aktiv.eingerastet) return;   // Form steht – Stift kann abgehoben werden
    haltenBeobachten(ev);
    const liste = ev.getCoalescedEvents?.().length ? ev.getCoalescedEvents() : [ev];
    for (const x of liste) {
      const q = aktiv.letzter;
      if (Math.hypot(x.clientX - q.clientX, x.clientY - q.clientY) < 0.5) continue;
      const offen = {};
      for (const name of Object.keys(flaechen)) {
        if (!beruehrt(bereich(name), q, x)) continue;
        const f = flaechen[name];
        let strich = aktiv.offen[name];
        if (!strich) {   // Fläche neu betreten: Teilstück ab dem letzten Punkt beginnen (Leinwand schneidet selbst ab)
          strich = { farbe: werkzeug.farbe, radierer: werkzeug.radierer, punkte: [punkt(f.canvas, q, strichBreite())] };
          aktiv.teile.push({ name, strich });
        }
        const vorher = strich.punkte[strich.punkte.length - 1];
        const p = punkt(f.canvas, x, strichBreite());
        strich.punkte.push(p);
        segment(f.ctx, strich, vorher, p);
        offen[name] = strich;
      }
      aktiv.offen = offen;
      aktiv.letzter = { clientX: x.clientX, clientY: x.clientY, pressure: x.pressure, pointerType: x.pointerType };
    }
  };
  const zeichnenEnde = () => { if (!aktiv) return; const a = aktiv; aktiv = null; clearTimeout(a.uhr); strichFertig(a.teile, a.vorher); };
  const zeichnenAbbrechen = () => {
    if (!aktiv) return;
    clearTimeout(aktiv.uhr);
    const namen = [...aktiv.teile, ...(aktiv.vorher || [])].map((t) => t.name);
    aktiv = null;
    neuAufbauen(namen);
  };

  // Streifen (Kästchen oben/unten): nur zeichnen, kein Zoom
  for (const name of ["oben", "unten"]) {
    const c = flaechen[name].canvas;
    c.addEventListener("pointerdown", (ev) => {
      if (!darfZeichnen(ev) || aktiv) return;
      c.setPointerCapture(ev.pointerId);
      zeichnenStart(name, ev);
    });
    c.addEventListener("pointermove", (ev) => { if (aktiv?.id === ev.pointerId) zeichnenWeiter(ev); });
    c.addEventListener("pointerup", (ev) => { if (aktiv?.id === ev.pointerId) zeichnenEnde(); });
    c.addEventListener("pointercancel", (ev) => { if (aktiv?.id === ev.pointerId) zeichnenAbbrechen(); });
  }

  // Feld: zeichnen (Pencil/Maus, optional Finger) sowie Verschieben/Zoomen mit Fingern
  const finger = new Map();
  let geste = null;
  const lokal = (ev) => { const r = feldEl.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; };
  const gesteStart = () => {
    const p = [...finger.values()];
    if (p.length >= 2) {
      const m = { x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 };
      geste = { art: "pinch", d0: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) || 1, m0: m, s0: zoom.s, x0: zoom.x, y0: zoom.y };
    } else if (p.length === 1) geste = { art: "pan", p0: p[0], x0: zoom.x, y0: zoom.y };
    else geste = null;
  };
  feldEl.addEventListener("pointerdown", (ev) => {
    feldEl.setPointerCapture(ev.pointerId);
    if (ev.pointerType === "touch") {
      finger.set(ev.pointerId, lokal(ev));
      if (finger.size === 1 && darfZeichnen(ev) && !aktiv) { zeichnenStart("feld", ev); return; }
      if (finger.size >= 2 && aktiv && aktiv.id !== undefined && finger.has(aktiv.id)) zeichnenAbbrechen();
      if (!werkzeug.finger || finger.size >= 2) gesteStart();
      return;
    }
    if (darfZeichnen(ev) && !aktiv && ev.button === 0) zeichnenStart("feld", ev);
  });
  feldEl.addEventListener("pointermove", (ev) => {
    if (aktiv?.id === ev.pointerId) { zeichnenWeiter(ev); return; }
    if (ev.pointerType !== "touch" || !finger.has(ev.pointerId)) return;
    finger.set(ev.pointerId, lokal(ev));
    if (!geste) return;
    const p = [...finger.values()];
    if (geste.art === "pinch" && p.length >= 2) {
      const d = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
      const m = { x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2 };
      const s1 = Math.min(MAX_ZOOM, Math.max(1, geste.s0 * d / geste.d0));
      zoom.x = m.x - (geste.m0.x - geste.x0) * (s1 / geste.s0);
      zoom.y = m.y - (geste.m0.y - geste.y0) * (s1 / geste.s0);
      zoom.s = s1;
      zoomSetzen();
    } else if (geste.art === "pan" && p.length === 1) {
      zoom.x = geste.x0 + (p[0].x - geste.p0.x);
      zoom.y = geste.y0 + (p[0].y - geste.p0.y);
      zoomSetzen();
    }
  });
  const loslassen = (ev, abbruch) => {
    if (aktiv?.id === ev.pointerId) { abbruch ? zeichnenAbbrechen() : zeichnenEnde(); }
    if (finger.delete(ev.pointerId)) (finger.size && !werkzeug.finger) || finger.size >= 2 ? gesteStart() : (geste = null);
  };
  feldEl.addEventListener("pointerup", (ev) => loslassen(ev, false));
  feldEl.addEventListener("pointercancel", (ev) => loslassen(ev, true));

  // ---- Werkzeugleiste --------------------------------------------------------------------
  const druecken = (sel, aktivEl) => main.querySelectorAll(sel).forEach((b) => b.setAttribute("aria-pressed", String(b === aktivEl)));
  main.querySelectorAll("[data-farbe]").forEach((b) => b.addEventListener("click", () => {
    werkzeug.farbe = b.dataset.farbe;
    werkzeug.radierer = false;
    main.querySelector("[data-radierer]").setAttribute("aria-pressed", "false");
    druecken("[data-farbe]", b);
  }));
  main.querySelectorAll("[data-staerke]").forEach((b) => b.addEventListener("click", () => { werkzeug.staerke = b.dataset.staerke; druecken("[data-staerke]", b); }));
  main.querySelector("[data-radierer]")?.addEventListener("click", (ev) => {
    werkzeug.radierer = !werkzeug.radierer;
    ev.currentTarget.setAttribute("aria-pressed", String(werkzeug.radierer));
  });
  main.querySelector("[data-finger]")?.addEventListener("click", (ev) => {
    werkzeug.finger = !werkzeug.finger;
    ev.currentTarget.setAttribute("aria-pressed", String(werkzeug.finger));
    toast(werkzeug.finger ? "Ein Finger zeichnet – zwei Finger verschieben und zoomen." : "Finger verschieben und zoomen, der Pencil zeichnet.");
  });
  main.querySelector("[data-loeschen]")?.addEventListener("click", () => {
    const sheet = dialog({
      titel: "Alles löschen?",
      sub: "Zeichnungen in den Kästchen und im Feld werden entfernt. Das lässt sich nicht rückgängig machen.",
      koerper: `<p style="margin:0">Die gewählte Karte bleibt erhalten.</p>`,
      fuss: `<button class="knopf" type="button" data-schliessen>Abbrechen</button>
        <button class="knopf knopf-gefahr knopf-gross" type="button" data-ja>Alles löschen</button>`,
    });
    sheet.querySelector("[data-ja]").addEventListener("click", async () => {
      for (const f of Object.values(flaechen)) f.leeren();
      schritte.length = 0;
      knoepfeAktualisieren();
      geaendert = true;
      await speichern();
      ctx.datenSetzen?.(await api.lagedarstellungVermerken("loeschen", null));
      dialogSchliessen(true);
      toast("Lagedarstellung gelöscht.");
    });
  });
  main.querySelector("[data-karte]")?.addEventListener("click", () => {
    const ortsteil = ORTSTEILE.find((o) => o.key === ctx.daten().einsatz.ortsteil);
    const vorwahl = karte || ortsteil?.karte || null;   // rot umrandet: aktuelle Karte, sonst die des Einsatzorts
    const sheet = dialog({
      titel: "Bilddatei hinzufügen",
      sub: "Karte des Ortsteils statt des karierten Felds. Die Zeichnung bleibt erhalten.",
      koerper: `<div class="lb-wahl">${Object.entries(KARTEN).map(([key, k]) => `<button type="button" class="${key === vorwahl ? "vorgewaehlt" : ""}" data-kw="${key}">
          <b>${esc(k.titel)}</b><span>Karte ${esc(k.titel)}</span></button>`).join("")}
        <button type="button" class="ohne${!vorwahl ? " vorgewaehlt" : ""}" data-kw=""><b>Kariertes Feld</b><span>ohne Karte</span></button></div>`,
      fuss: `<button class="knopf" type="button" data-schliessen>Abbrechen</button>`,
    });
    sheet.querySelectorAll("[data-kw]").forEach((b) => b.addEventListener("click", async () => {
      karte = KARTEN[b.dataset.kw] ? b.dataset.kw : null;
      // Ortsteil nur nachtragen, wenn die Karte eindeutig einem Ortsteil gehört (Altfälle ohne Ortsteil)
      const passend = ORTSTEILE.filter((o) => o.karte === karte);
      const ot = passend.length === 1 ? passend[0] : null;
      karteAnzeigen();
      zoom.s = 1; zoom.x = 0; zoom.y = 0; zoomSetzen();
      geaendert = true;
      dialogSchliessen(true);
      await speichern();
      try {
        if (ot && !ctx.daten().einsatz.ortsteil) ctx.datenSetzen?.(await api.ortsteilSetzen(ot.key));
        ctx.datenSetzen?.(await api.lagedarstellungVermerken("karte", karte));
      } catch (err) { toast(err.message, "fehler"); }
    }));
  });

  // ---- Palette und Menü (aufklappbar) ---------------------------------------------------------
  const palette = main.querySelector("[data-palette]");
  const menue = main.querySelector("[data-menue-liste]");
  const werkzeugKnopf = main.querySelector("[data-werkzeug]");
  const menueKnopf = main.querySelector("[data-menue]");
  const popZu = () => {
    for (const [pop, knopf] of [[palette, werkzeugKnopf], [menue, menueKnopf]]) {
      if (pop) pop.hidden = true;
      knopf?.setAttribute("aria-expanded", "false");
    }
  };
  const popAuf = (pop, knopf) => {
    const offen = pop.hidden;
    popZu();
    if (!offen) return;
    pop.hidden = false;
    knopf.setAttribute("aria-expanded", "true");
    // neben (Querformat) bzw. unter (Hochformat) den Knopf legen
    const r = knopf.getBoundingClientRect(), seite = main.querySelector(".lb-seite").getBoundingClientRect();
    const quer = getComputedStyle(main.querySelector(".lb-seite")).gridTemplateColumns.split(" ").length > 1;
    pop.style.left = `${Math.max(8, Math.min((quer ? r.right + 10 : r.left) - seite.left, seite.width - pop.offsetWidth - 8))}px`;
    pop.style.top = `${Math.max(8, Math.min((quer ? r.top : r.bottom + 10) - seite.top, seite.height - pop.offsetHeight - 8))}px`;
  };
  const werkzeugAnzeigen = () => {
    if (!werkzeugKnopf) return;
    werkzeugKnopf.querySelector("[data-werkzeug-ikon]").innerHTML = werkzeug.radierer ? ICON.radierer : ICON.stift;
    const punktEl = werkzeugKnopf.querySelector("[data-werkzeug-punkt]");
    punktEl.hidden = werkzeug.radierer;
    punktEl.style.background = werkzeug.farbe;
    punktEl.classList.toggle("dick", werkzeug.staerke === "dick");
  };
  werkzeugAnzeigen();
  werkzeugKnopf?.addEventListener("click", () => popAuf(palette, werkzeugKnopf));
  menueKnopf?.addEventListener("click", () => popAuf(menue, menueKnopf));
  palette?.addEventListener("click", (ev) => {
    werkzeugAnzeigen();
    if (ev.target.closest("[data-farbe], [data-radierer]")) setTimeout(popZu, 120);   // Farbe gewählt → Palette zu
  });
  menue.addEventListener("click", (ev) => { if (ev.target.closest("button:not([data-finger])")) popZu(); });
  function aussenTippen(ev) {
    if (ev.target.closest("[data-palette], [data-menue-liste], [data-werkzeug], [data-menue]")) return;
    popZu();
  }
  document.addEventListener("pointerdown", aussenTippen, true);

  // ---- Verlassen: sofort speichern -----------------------------------------------------------
  const beiVerlassen = () => { if (!location.hash.endsWith("/lage")) aufraeumen?.(); };
  const sichtbar = () => { if (document.visibilityState === "hidden") speichern(); };
  window.addEventListener("hashchange", beiVerlassen);
  window.addEventListener("resize", groesse);
  document.addEventListener("visibilitychange", sichtbar);
  aufraeumen = () => {
    speichern();
    document.body.classList.remove("lb-modus");
    beobachter.disconnect();
    document.removeEventListener("pointerdown", aussenTippen, true);
    window.removeEventListener("hashchange", beiVerlassen);
    window.removeEventListener("resize", groesse);
    document.removeEventListener("visibilitychange", sichtbar);
    aufraeumen = null;
  };
  zoomSetzen();
}
