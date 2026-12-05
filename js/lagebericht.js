// Lagebericht: Zusammenfassung aller Daten eines Einsatzes als PDF (A4).
// Enthält nur erfasste Werte – nichts wird ergänzt oder geschätzt.

import { api } from "./api.js";
import { lagebildAlsJpeg } from "./lagedarstellung.js";
import { KARTEN_QUELLE, einsatzOrt, ABSCHNITTSARTEN, ETB_ARTEN, ETB_WEGE, LINIENFARBEN, rdText, sollText, staerkeText } from "./daten/struktur.js";
import { personText } from "./fuehrung.js";
import { AB_BREITE, AB_KOPF, FZ_HOEHE, TEXT_GROESSE, geometrie, verbindungsWege } from "./organigramm.js";
import { PdfDokument } from "./pdf.js";
import { datumZeit, dauer, dialog, esc, toast } from "./ui.js";

const RAND = 40;
const FARBE = { text: "#111111", grau: "#5f6773", hell: "#8a919c", linie: "#c9ced6", band: "#f1f3f6", kopf: "#e4e8ee", rot: "#c0392b", akzent: "#e0553f" };
const fwText = (s) => `${s.b4 || 0}/${s.b3 || 0}/${s.b1 || 0}/${(s.b4 || 0) + (s.b3 || 0) + (s.b1 || 0)}`;
const nz = (v) => (v === null || v === undefined ? "—" : new Intl.NumberFormat("de-DE").format(v));

// ---- Layout-Hilfen --------------------------------------------------------
class Bericht {
  constructor(fussText) {
    this.pdf = new PdfDokument();
    this.y = RAND;
    this.fussText = fussText;
    this.teile = 0;
  }
  get innen() { return this.pdf.b - 2 * RAND; }
  get unten() { return this.pdf.h - RAND - 24; }

  platz(hoehe) {
    if (this.y + hoehe > this.unten) { this.pdf.neueSeite(); this.y = RAND; return true; }
    return false;
  }

  abschnitt(titel) {
    this.platz(60);
    this.y += 10;
    this.pdf.text(RAND, this.y, titel, { groesse: 12.5, fett: true });
    this.y += 18;
    this.pdf.linie(RAND, this.y, RAND + this.innen, this.y, { staerke: 0.8, farbe: FARBE.text });
    this.y += 8;
  }

  /** Neuer Teil des Berichts – beginnt immer auf einer eigenen DIN-A4-Seite. */
  teil(nr, titel, kopfzeile, { quer = false } = {}) {
    if (this.teile++) { this.pdf.neueSeite({ quer }); this.y = RAND; }
    if (kopfzeile) {
      this.pdf.rechteck(RAND, this.y, 6, 6, { fuellung: FARBE.akzent });
      this.pdf.text(RAND + 12, this.y - 1, kopfzeile, { groesse: 8.5, fett: true, farbe: FARBE.grau });
      this.y += 18;
    }
    this.pdf.text(RAND, this.y, `${nr}  ${titel}`, { groesse: 16, fett: true });
    this.y += 22;
    this.pdf.rechteck(RAND, this.y, this.innen, 2.2, { fuellung: FARBE.akzent });
    this.y += 10;
  }

  unterabschnitt(titel) {
    this.platz(60);
    this.y += 8;
    this.pdf.text(RAND, this.y, titel, { groesse: 11.5, fett: true });
    this.y += 16;
    this.pdf.linie(RAND, this.y, RAND + this.innen, this.y, { staerke: 0.6, farbe: FARBE.text });
    this.y += 7;
  }

  absatz(text, { groesse = 9.5, farbe = FARBE.text, fett = false } = {}) {
    for (const z of this.pdf.umbrechen(text, this.innen, groesse, fett)) {
      this.platz(groesse + 4);
      this.pdf.text(RAND, this.y, z, { groesse, farbe, fett });
      this.y += groesse + 4;
    }
  }

  /**
   * Tabelle mit automatischem Zeilenumbruch und Seitenwechsel (Kopfzeile wird wiederholt).
   * spalten: [{ titel, anteil, rechts }], zeilen: [{ zellen: [...], fett, farben: [...] }]
   */
  tabelle(spalten, zeilen, { groesse = 9 } = {}) {
    const summe = spalten.reduce((s, c) => s + c.anteil, 0);
    const breiten = spalten.map((c) => (c.anteil / summe) * this.innen);
    const pad = 5;
    const zh = groesse + 3;

    // Kopfzeile darf umbrechen (z. B. "Defekt / gesperrt")
    const kopfZeilen = spalten.map((c, i) => this.pdf.umbrechen(c.titel, breiten[i] - 2 * pad, groesse - 0.5, true));
    const kopfH = Math.max(...kopfZeilen.map((z) => z.length)) * zh + 2 * pad - 2;
    const kopf = () => {
      this.pdf.rechteck(RAND, this.y, this.innen, kopfH, { fuellung: FARBE.kopf });
      let x = RAND;
      spalten.forEach((c, i) => {
        kopfZeilen[i].forEach((t, j) => this.pdf.text(c.rechts ? x + breiten[i] - pad : x + pad, this.y + pad - 1 + j * zh, t,
          { groesse: groesse - 0.5, fett: true, farbe: FARBE.grau, ausrichtung: c.rechts ? "rechts" : "links" }));
        x += breiten[i];
      });
      this.y += kopfH;
    };

    this.platz(zh * 3 + 20);
    kopf();
    zeilen.forEach((z, zi) => {
      const umbr = z.zellen.map((t, i) => this.pdf.umbrechen(String(t ?? ""), breiten[i] - 2 * pad, groesse, z.fett));
      const h = Math.max(...umbr.map((u) => u.length)) * zh + 2 * pad - 2;
      if (this.platz(h)) kopf();
      if (zi % 2 === 1) this.pdf.rechteck(RAND, this.y, this.innen, h, { fuellung: FARBE.band });
      let x = RAND;
      umbr.forEach((u, i) => {
        u.forEach((zeile, j) => {
          this.pdf.text(spalten[i].rechts ? x + breiten[i] - pad : x + pad, this.y + pad - 1 + j * zh, zeile, {
            groesse, fett: z.fett, farbe: z.farben?.[i] || FARBE.text, ausrichtung: spalten[i].rechts ? "rechts" : "links",
          });
        });
        x += breiten[i];
      });
      this.y += h;
      this.pdf.linie(RAND, this.y, RAND + this.innen, this.y, { staerke: 0.3, farbe: FARBE.linie });
    });
    this.y += 6;
  }

  fusszeilen() {
    const n = this.pdf.seitenzahl;
    for (let i = 1; i <= n; i++) {
      this.pdf.aufSeite(i);
      const y = this.pdf.h - RAND + 4;
      this.pdf.linie(RAND, y - 6, RAND + this.innen, y - 6, { staerke: 0.4, farbe: FARBE.linie });
      this.pdf.text(RAND, y, this.fussText, { groesse: 7.5, farbe: FARBE.hell });
      this.pdf.text(RAND + this.innen, y, `Seite ${i} von ${n}`, { groesse: 7.5, farbe: FARBE.hell, ausrichtung: "rechts" });
    }
  }
}

const uhrzeitKurz = (iso) => new Date(iso).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });

// ---- Abbild der Einsatzabschnitte (wie auf dem Whiteboard, für den Druck hell) ---------
const kurz = (t, n) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);
const druckFarbe = (k) => (k === "weiss" || !k ? "#1f2933" : LINIENFARBEN.find((f) => f.key === k)?.wert || "#1f2933");

function organigrammZeichnen(r, bd) {
  const pdf = r.pdf;
  const brd = bd.board;
  if (!brd.abschnitte.length && !brd.texte.length) return;
  const { box } = geometrie(brd, bd.fahrzeuge);
  const { wege, knoten } = verbindungsWege(brd, bd.fahrzeuge);
  const pkt = [];
  for (const a of brd.abschnitte) { const b = box("abschnitt", a); pkt.push([b.x, b.y], [b.x + b.w, b.y + b.h]); }
  for (const t of brd.texte) { const b = box("text", t); pkt.push([b.x, b.y], [b.x + b.w, b.y + b.h]); }
  for (const l of brd.linien) for (const p of (l.art === "frei" ? l.punkte : wege.get(l.id) || [])) pkt.push(p);
  const minX = Math.min(...pkt.map((p) => p[0])) - 16;
  const minY = Math.min(...pkt.map((p) => p[1])) - 16;
  const bw = Math.max(...pkt.map((p) => p[0])) + 16 - minX;
  const bh = Math.max(...pkt.map((p) => p[1])) + 16 - minY;
  const verfuegbar = Math.max(200, r.unten - r.y - 40);
  const s = Math.min(r.innen / bw, verfuegbar / bh, 0.75);
  const ox = RAND + (r.innen - bw * s) / 2;
  const oy = r.y;
  const X = (x) => ox + (x - minX) * s;
  const Y = (y) => oy + (y - minY) * s;

  pdf.rahmen(RAND, oy, r.innen, bh * s, { fuellung: "#f7f8fa", rand: FARBE.linie, staerke: 0.5, radius: 4 });
  // Linien
  for (const l of brd.linien) {
    const p = l.art === "frei" ? l.punkte : wege.get(l.id);
    if (!p) continue;
    pdf.pfad(p.map(([x, y]) => [X(x), Y(y)]), { staerke: Math.max(0.8, 3 * s), farbe: druckFarbe(l.farbe), strich: l.stil === "kommunikation" ? [9 * s, 7 * s] : null });
  }
  for (const [x, y] of knoten) pdf.kreis(X(x), Y(y), Math.max(1.6, 5.5 * s), { fuellung: "#1f2933" });
  // Abschnitte
  for (const a of brd.abschnitte) {
    const b = box("abschnitt", a);
    const x = X(b.x), y = Y(b.y), w = b.w * s, h = b.h * s;
    const art = ABSCHNITTSARTEN.find((k) => k.key === a.art);
    const fz = bd.fahrzeuge.filter((f) => f.abschnitt_id === a.id);
    pdf.rahmen(x, y, w, h, { fuellung: "#ffffff", rand: "#8a939f", staerke: 0.8, radius: 10 * s });
    pdf.rahmen(x + 0.6, y + 0.6, w - 1.2, (AB_KOPF - 8) * s, { fuellung: "#eef1f5", radius: 9 * s });
    pdf.rechteck(x + 0.6, y + (AB_KOPF - 20) * s, w - 1.2, 12 * s, { fuellung: "#eef1f5" });
    let nx = x + 14 * s;
    if (art?.kuerzel) {
      const kw = (art.kuerzel.length * 9 + 14) * s;
      pdf.rahmen(x + 12 * s, y + 13 * s, kw, 22 * s, { rand: FARBE.akzent, staerke: Math.max(0.5, 1.6 * s), radius: 5 * s });
      pdf.text(x + 12 * s + kw / 2, y + 24 * s - 6 * s, art.kuerzel, { groesse: 12 * s, fett: true, farbe: FARBE.akzent, ausrichtung: "mitte" });
      nx = x + (32 + art.kuerzel.length * 9) * s;
    }
    pdf.text(nx, y + 24 * s - 8.5 * s, kurz(a.name, art?.kuerzel ? 20 : 24), { groesse: 17 * s, fett: true });
    pdf.text(x + 14 * s, y + 47 * s - 6.5 * s, a.fuehrungskraft ? `Führungskraft: ${kurz(a.fuehrungskraft, 24)}` : "Führungskraft nicht eingetragen",
      { groesse: 13 * s, farbe: a.fuehrungskraft ? FARBE.text : FARBE.hell });
    const sm = { b4: 0, b3: 0, b1: 0 };
    for (const f of fz) for (const k of ["b4", "b3", "b1"]) sm[k] += f.staerke?.[k] || 0;
    pdf.text(x + w - 12 * s, y + (AB_KOPF - 18) * s - 5.75 * s, `${fz.length} Fzg · Stärke ${staerkeText(sm)}`, { groesse: 11.5 * s, farbe: FARBE.grau, ausrichtung: "rechts" });
    if (!fz.length) pdf.text(x + w / 2, y + (AB_KOPF + 16) * s - 6.5 * s, "keine Fahrzeuge", { groesse: 13 * s, farbe: FARBE.hell, ausrichtung: "mitte" });
    fz.forEach((f, i) => {
      const cy = y + (AB_KOPF + i * FZ_HOEHE) * s;
      const ch = (FZ_HOEHE - 6) * s;
      pdf.rahmen(x + 12 * s, cy, (AB_BREITE - 24) * s, ch, { fuellung: "#f1f3f6", rand: FARBE.linie, staerke: 0.5, radius: 7 * s });
      pdf.text(x + 22 * s, cy + ch / 2 - 7.5 * s, kurz(f.bezeichnung, 22), { groesse: 15 * s, fett: true });
      pdf.text(x + (AB_BREITE - 24) * s, cy + ch / 2 - 6.5 * s, staerkeText(f.staerke), { groesse: 13 * s, farbe: FARBE.grau, ausrichtung: "rechts" });
    });
  }
  // Textfelder
  for (const t of brd.texte) {
    t.text.split("\n").forEach((z, i) => pdf.text(X(t.x + 10), Y(t.y + 7 + i * TEXT_GROESSE * 1.3), z, { groesse: TEXT_GROESSE * s }));
  }
  r.y = oy + bh * s + 12;
}

// ---- Inhalt ----------------------------------------------------------------
export function lageberichtErstellen({ uebersicht: d, objekte, protokoll, bearbeiter, board, lagebild = null }) {
  const e = d.einsatz;
  const jetzt = new Date().toISOString();
  const [kr, em, vs] = d.bereiche;
  const r = new Bericht(`FIRECOMMAND · Lagebericht Einsatz ${e.nummer} · erstellt ${datumZeit(jetzt)}`);
  const pdf = r.pdf;

  // Kopf
  pdf.rechteck(RAND, r.y, 6, 6, { fuellung: FARBE.akzent });
  pdf.text(RAND + 12, r.y - 1, "FIRECOMMAND", { groesse: 8.5, fett: true, farbe: FARBE.grau });
  pdf.text(RAND + r.innen, r.y - 1, `Stand: ${datumZeit(jetzt)} Uhr`, { groesse: 8.5, farbe: FARBE.grau, ausrichtung: "rechts" });
  r.y += 16;
  pdf.text(RAND, r.y, "Lagebericht", { groesse: 22, fett: true });
  r.y += 30;

  // Einsatzdaten
  const felder = [
    ["Einsatz-Nr.", e.nummer],
    ["Art", e.art_name],
    ["Einsatzstichwort", e.stichwort],
    ["Einsatzort", einsatzOrt(e)],
    ["Beginn", `${datumZeit(e.beginn)} Uhr`],
    ["Status", e.status === "laufend" ? `laufend seit ${dauer(e.beginn)}` : `beendet ${datumZeit(e.ende)} Uhr (Dauer ${dauer(e.beginn, e.ende)})`],
    ["Startbestand", e.startbestand === "standarddaten" ? "Standarddaten übernommen" : "leer, manuell erfasst"],
    ...(e.bemerkung ? [["Bemerkung", e.bemerkung]] : []),
    ...(e.fuehrung?.length ? e.fuehrung.map((f, i) => [i === 0 ? "Führung" : "", `${personText(f)}: ${uhrzeitKurz(f.von)}–${f.bis ? uhrzeitKurz(f.bis) : "laufend"}`])
      : [["Einsatz bearbeitet von", e.bearbeiter || "nicht angegeben"]]),
    ["Bericht erstellt von", bearbeiter || e.bearbeiter || "nicht angegeben"],
  ];
  for (const [l, v] of felder) {
    const zeilen = pdf.umbrechen(v, r.innen - 130, 10);
    r.platz(zeilen.length * 14);
    pdf.text(RAND, r.y, l, { groesse: 9, farbe: FARBE.grau });
    zeilen.forEach((z, i) => pdf.text(RAND + 130, r.y + i * 14 - 1, z, { groesse: 10, fett: i === 0 && l === "Einsatzstichwort" }));
    r.y += zeilen.length * 14 + 2;
  }

  const kopfzeile = `FIRECOMMAND · Lagebericht Einsatz ${e.nummer} · ${e.stichwort}`;
  const abschnittName = (id) => board.board.abschnitte.find((a) => a.id === id)?.name || "";
  const summeStaerke = (liste) => {
    const sm = { b4: 0, b3: 0, b1: 0, ns: 0 };
    for (const o of liste) for (const k of ["b4", "b3", "b1", "ns"]) sm[k] += o.staerke?.[k] || 0;
    return sm;
  };

  // ===== Teil 1: Kräfte und Einsatzmittel =====================================
  r.teil(1, "Kräfte und Einsatzmittel");

  const c = d.cockpit;
  r.unterabschnitt("Kräfte");
  r.absatz(`Ist-Stärke im Einsatz – Feuerwehr (B IV / B III / B I / Gesamt):  ${fwText(c.ist)}`, { groesse: 11, fett: true });
  r.absatz(`Ist-Stärke im Einsatz – Rettungsdienst (NotSan / RettSan / Gesamt):  ${rdText(c.ist)}   (jede B-I-Kraft zählt zugleich als RettSan)`, { groesse: 11, fett: true });
  r.absatz(`Summe der Fahrzeuge mit Status 3 und 4 sowie der Einsatzzentrale (${staerkeText(c.einsatzzentrale)}, ohne Fahrzeug).`, { groesse: 8.5, farbe: FARBE.grau });
  r.y += 4;
  r.tabelle(
    [{ titel: "Nachalarmierung (FACT24)", anteil: 1.6 }, ...kr.status.map((s) => ({ titel: s.name, anteil: 1.2, rechts: true }))],
    [
      ...kr.kategorien.map((k) => ({ zellen: [k.name, ...kr.status.map((s) => nz(k.mengen[s.key]))] })),
      { zellen: ["Gesamt Feuerwehr (B IV / B III / B I / Ges.)", ...kr.status.map((s) => fwText(c[{ auf_anmarsch: "auf_anmarsch", auf_wache: "reserve", eingesetzt: "eingesetzt", in_ruhe: "in_ruhe" }[s.key]]))], fett: true },
    ],
  );
  r.absatz(c.fact24.length ? `FACT24 ausgelöst: ${c.fact24.map((x) => `${new Date(x.zeit).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })} Uhr${x.gruppen?.length ? ` (${x.gruppen.join(", ")})` : ""}`).join(", ")}.`
    : "FACT24 wurde nicht ausgelöst.", { groesse: 9, farbe: FARBE.grau });

  // Fahrzeuge
  const fahrzeuge = objekte.filter((o) => o.kategorie_key === "fahrzeuge");
  r.unterabschnitt("Fahrzeuge");
  if (!fahrzeuge.length) r.absatz("Keine Fahrzeuge in der Liste.", { farbe: FARBE.grau });
  else {
    r.tabelle(
      [{ titel: "Bezeichnung", anteil: 1.4 }, { titel: "Funkrufname", anteil: 1.2 }, { titel: "Stärke", anteil: 0.85 }, { titel: "Soll", anteil: 0.65 },
        { titel: "Status", anteil: 0.55, rechts: true }, { titel: "Einsatzabschnitt", anteil: 1.2 }, { titel: "Standort / Bemerkungen", anteil: 1.6 }],
      fahrzeuge.map((o) => {
        const soll = sollText(o.sollstaerke);
        const abw = [3, 4].includes(o.status) && o.sollstaerke && ["b4", "b3", "b1", "ns"].some((k) => (o.staerke?.[k] || 0) !== (o.sollstaerke[k] || 0));
        return {
          zellen: [o.bezeichnung, o.funkrufname || "", staerkeText(o.staerke), soll, o.status === null ? "—" : String(o.status),
            o.abschnitt_id ? abschnittName(o.abschnitt_id) : "", [o.standort, o.bemerkungen].filter(Boolean).join(" · ")],
          farben: [, , abw ? FARBE.rot : null, , o.status === null ? FARBE.hell : FARBE.text],
        };
      }).concat([{ zellen: ["Summe Fahrzeuge", "", staerkeText(summeStaerke(fahrzeuge)), "", "", "", ""], fett: true }]),
    );
    r.absatz("Stärke (Ist): B IV / B III / B I / Gesamt, NotSan getrennt; rot = Fahrzeug im Einsatz weicht von der Sollstärke ab. Status 1–9 als Ziffer.", { groesse: 8.5, farbe: FARBE.grau });
  }

  // Abrollbehälter
  const abs = objekte.filter((o) => o.kategorie_key === "abrollbehaelter");
  r.unterabschnitt("Abrollbehälter");
  if (!abs.length) r.absatz("Keine Abrollbehälter in der Liste.", { farbe: FARBE.grau });
  else {
    r.tabelle(
      [{ titel: "Bezeichnung", anteil: 1.6 }, { titel: "Funkrufname", anteil: 1.3 }, { titel: "Status", anteil: 0.6, rechts: true },
        { titel: "Standort / Bemerkungen", anteil: 2.6 }],
      abs.map((o) => ({
        zellen: [o.bezeichnung, o.funkrufname || "", o.status === null ? "—" : String(o.status), [o.standort, o.bemerkungen].filter(Boolean).join(" · ")],
        farben: [, , o.status === null ? FARBE.hell : FARBE.text],
      })),
    );
  }

  // Atemschutz: Positionen mit Stückzahl
  r.unterabschnitt("Atemschutz");
  const atem = em.kategorien.filter((k) => k.typ === "positionen");
  const atemZeilen = atem.flatMap((k) => (k.positionen.length
    ? k.positionen.map((p, i) => ({ zellen: [i === 0 ? k.name : "", p.bezeichnung, nz(p.stueck)] }))
    : [{ zellen: [k.name, "nicht erfasst", "—"], farben: [, FARBE.hell] }]));
  r.tabelle([{ titel: "Atemschutz", anteil: 1.4 }, { titel: "Bezeichnung", anteil: 2.6 }, { titel: "Stück", anteil: 1, rechts: true }], atemZeilen);

  // Nachschub
  r.unterabschnitt("Nachschub");
  const vorrat = em.kategorien.filter((k) => k.typ === "vorrat");
  r.tabelle(
    [{ titel: "Vorräte", anteil: 2.2 }, { titel: "Einheit", anteil: 0.8 }, { titel: "Gesamtbestand", anteil: 1.2, rechts: true },
      { titel: "Abkommandiert", anteil: 1.2, rechts: true }, { titel: "Verfügbar", anteil: 1.1, rechts: true }],
    vorrat.map((k) => ({ zellen: [k.gruppe_key === "kraftstoff" ? `Kraftstoff ${k.name}` : k.name, k.einheit, nz(k.gesamt), nz(k.abkommandiert), nz(k.verfuegbar)],
      farben: [, , , , k.verfuegbar === 0 ? FARBE.rot : null] })),
  );
  const statusKat = em.kategorien.filter((k) => k.typ === "status");
  r.tabelle(
    [{ titel: "PSA", anteil: 2 }, { titel: "Einheit", anteil: 0.8 },
      ...em.status.map((s2) => ({ titel: s2.name, anteil: 1.15, rechts: true })), { titel: "Gesamt", anteil: 0.9, rechts: true }],
    statusKat.map((k) => ({ zellen: [k.name, k.einheit, ...em.status.map((s2) => nz(k.mengen[s2.key])), nz(k.gesamt)],
      farben: [, , k.verfuegbar === 0 ? FARBE.rot : null] })),
  );
  const anzahl = em.kategorien.filter((k) => k.typ === "anzahl");
  r.tabelle(
    [{ titel: "Schläuche und Armaturen", anteil: 2 }, { titel: "Art", anteil: 2 }, { titel: "Bestand (Stück)", anteil: 1.2, rechts: true }],
    anzahl.map((k) => ({ zellen: [k.untergruppe, k.name, nz(k.gesamt)] })),
  );
  r.tabelle(
    [{ titel: "Verpflegung", anteil: 2 }, { titel: "Einheit", anteil: 0.8 }, ...vs.status.map((s2) => ({ titel: s2.name, anteil: 1.3, rechts: true })),
      { titel: "Gesamt", anteil: 0.9, rechts: true }],
    vs.kategorien.map((k) => ({ zellen: [k.name, k.einheit, ...vs.status.map((s2) => nz(k.mengen[s2.key])), nz(k.gesamt)] })),
  );

  // Hinweise (nur aus erfassten Daten abgeleitet)
  const alle = d.bereiche.flatMap((b) => b.kategorien.map((k) => {
    const grp = b.gruppen.find((x) => x.key === k.gruppe_key);
    return { ...k, anzeige: grp?.key === "kraftstoff" ? `${grp.name} ${k.name}` : b.key === "kraefte" ? `Kräfte ${k.name}` : k.name, bereich: b.key };
  }));
  const hinweise = [];
  const nichtErfasst = alle.filter((k) => k.erfassungsstand === "nicht_erfasst");
  const teilweise = alle.filter((k) => k.erfassungsstand === "teilweise");
  const keineBereit = alle.filter((k) => k.bereich === "einsatzmittel" && k.verfuegbar === 0);
  if (keineBereit.length) hinweise.push(`Nichts verfügbar bzw. einsatzbereit: ${keineBereit.map((k) => k.anzeige).join(", ")}.`);
  if (teilweise.length) hinweise.push(`Nur teilweise erfasst: ${teilweise.map((k) => k.anzeige).join(", ")}.`);
  if (nichtErfasst.length) hinweise.push(`Nicht erfasst: ${nichtErfasst.map((k) => k.anzeige).join(", ")}.`);
  r.unterabschnitt("Hinweise");
  if (!hinweise.length) r.absatz("Alle Bereiche sind vollständig erfasst.");
  for (const h of hinweise) { r.absatz(`•  ${h}`); r.y += 2; }
  r.y += 2;
  r.absatz("„—“ bedeutet: nicht erfasst. Eine 0 wurde ausdrücklich eingetragen oder bestätigt.", { groesse: 8.5, farbe: FARBE.grau });

  // ===== Teil 2: Einsatzabschnitte ===========================================
  r.teil(2, "Einsatzabschnitte", kopfzeile);
  organigrammZeichnen(r, board);
  const abschnitte = board.board.abschnitte;
  const freieStatus4 = board.fahrzeuge.filter((f) => f.abschnitt_id === null);
  if (!abschnitte.length) r.absatz("Keine Einsatzabschnitte angelegt.", { farbe: FARBE.grau });
  else {
    r.tabelle(
      [{ titel: "Abschnitt", anteil: 1.5 }, { titel: "Art", anteil: 1.75 }, { titel: "Führungskraft", anteil: 1.4 },
        { titel: "Zugeordnete Fahrzeuge", anteil: 2.5 }, { titel: "Stärke", anteil: 0.85 }],
      abschnitte.map((a) => {
        const fz = board.fahrzeuge.filter((f) => f.abschnitt_id === a.id);
        return { zellen: [a.name, ABSCHNITTSARTEN.find((x) => x.key === a.art)?.name || "", a.fuehrungskraft || "—",
          fz.map((f) => `${f.bezeichnung} (${staerkeText(f.staerke)})`).join(", ") || "—", staerkeText(summeStaerke(fz))],
          farben: [, , a.fuehrungskraft ? null : FARBE.hell] };
      }),
    );
    r.absatz("Zugeordnet werden Fahrzeuge mit Status 4. Stärke: B IV / B III / B I / Gesamt.", { groesse: 8.5, farbe: FARBE.grau });
  }
  if (freieStatus4.length) { r.y += 4; r.absatz(`Status 4, keinem Abschnitt zugeordnet: ${freieStatus4.map((f) => f.bezeichnung).join(", ")}.`); }
  const texte = board.board.texte.map((t) => t.text.replace(/\n/g, " · "));
  if (texte.length) { r.unterabschnitt("Notizen"); for (const t of texte) { r.absatz(`•  ${t}`); r.y += 2; } }

  // ===== Teil 3: Lagedarstellung (Abbild des Arbeitsblatts) ==================
  let teilEtb = 3;
  if (lagebild) {
    r.teil(3, "Lagedarstellung", kopfzeile, { quer: true });   // Querformat: Blatt so groß wie möglich
    teilEtb = 4;
    const maxH = r.unten - r.y - 4 - 22;
    let w = r.innen;
    let h = w * lagebild.hoehe / lagebild.breite;
    if (h > maxH) { h = maxH; w = h * lagebild.breite / lagebild.hoehe; }
    const x = RAND + (r.innen - w) / 2;
    r.pdf.bild(x, r.y + 4, w, h, lagebild);
    r.pdf.rahmen(x, r.y + 4, w, h, { rand: "#9aa3ad", staerke: 0.6 });
    r.y += h + 14;
    r.absatz(`Stand: ${lagebild.zeit ? `${datumZeit(lagebild.zeit)} Uhr` : "—"} · Abbild des taktischen Arbeitsblatts${lagebild.karte ? ` · Kartengrundlage ${KARTEN_QUELLE}` : ""}.`, { groesse: 8.5, farbe: FARBE.grau });
  }

  // ===== Teil 3/4: Einsatztagebuch ===========================================
  r.teil(teilEtb, "Einsatztagebuch", kopfzeile);
  const uhrz = (iso) => new Date(iso).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  const etb = d.etb;
  r.unterabschnitt("Wer wurde informiert?");
  if (!d.meldestellen.length) r.absatz("Für diesen Einsatz ist keine Meldeliste hinterlegt.", { farbe: FARBE.grau });
  else {
    r.tabelle(
      [{ titel: "Stelle", anteil: 1.6 }, { titel: "Informiert um", anteil: 1.3 }, { titel: "Durch", anteil: 1.2 }, { titel: "Notiz", anteil: 2.4 }],
      d.meldestellen.map((m) => (m.kontakte.length
        ? { zellen: [m.name, m.kontakte.map((k) => `${uhrz(k.zeit)} Uhr`).join(", "), [...new Set(m.kontakte.map((k) => k.durch).filter(Boolean))].join(", "),
          m.kontakte.map((k) => k.notiz).filter(Boolean).join(" · ")] }
        : { zellen: [m.name, "nicht informiert", "", ""], farben: [, FARBE.rot] })),
    );
  }
  r.unterabschnitt(`Einträge (${etb.eintraege.length})`);
  if (!etb.eintraege.length) r.absatz("Keine Einträge.", { farbe: FARBE.grau });
  else {
    const art = (k) => ETB_ARTEN.find((a) => a.key === k)?.name || k;
    const weg = (k) => ETB_WEGE.find((w) => w.key === k)?.name || "";
    r.tabelle(
      [{ titel: "Nr.", anteil: 0.45 }, { titel: "Zeit", anteil: 0.6 }, { titel: "Art", anteil: 1.05 }, { titel: "Von → An", anteil: 1.4 },
        { titel: "Text", anteil: 4.2 }, { titel: "Erfasst von", anteil: 1.1 }],
      etb.eintraege.map((x) => {
        const nach = Math.abs(Date.parse(x.erfasst_am) - Date.parse(x.zeit)) > 90000;
        const vorsatz = [x.berichtigt_nr ? `[Berichtigung zu Nr. ${x.berichtigt_nr}]` : "", x.berichtigt_durch ? `[berichtigt durch Nr. ${x.berichtigt_durch}]` : ""].filter(Boolean).join(" ");
        return {
          zellen: [String(x.nr), uhrz(x.zeit), `${art(x.art)}${x.weg ? ` · ${weg(x.weg)}` : ""}`, (x.von || x.an) ? `${x.von || "—"} → ${x.an || "—"}` : "",
            `${vorsatz ? `${vorsatz} ` : ""}${x.text}`, `${x.automatisch ? "automatisch" : x.benutzer || ""}${nach ? ` · nachgetragen ${uhrz(x.erfasst_am)}` : ""}`],
          farben: x.berichtigt_durch ? [FARBE.hell, FARBE.hell, FARBE.hell, FARBE.hell, FARBE.hell, FARBE.hell] : null,
        };
      }),
      { groesse: 8.5 },
    );
    r.absatz("Einträge sind nach dem Speichern unveränderlich. Korrekturen erfolgen ausschließlich als neuer Eintrag („Berichtigung“).", { groesse: 8.5, farbe: FARBE.grau });
  }
  if (etb.abgeschlossen) { r.y += 4; r.absatz(`Einsatztagebuch abgeschlossen am ${datumZeit(etb.abgeschlossen.zeit)} Uhr${etb.abgeschlossen.von ? ` von ${etb.abgeschlossen.von}` : ""}.`, { fett: true }); }

  // Teil 4 „Lagebild“ folgt, sobald das Lagebild in der App umgesetzt ist.

  r.fusszeilen();
  return pdf.erzeugen({ titel: `Lagebericht Einsatz ${e.nummer} – ${e.stichwort}`, autor: bearbeiter || "FIRECOMMAND" });
}

export { Bericht, FARBE, RAND };

// ---- Bedienung --------------------------------------------------------------
function dateiname(e) {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `Lagebericht_${e.nummer}_${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.pdf`;
}

export async function oeffneLagebericht(ctx) {
  const sheet = dialog({
    titel: "Lagebericht",
    sub: "PDF mit allen Daten dieses Einsatzes",
    koerper: `<div class="meldung fehler" data-meldung hidden></div><p class="meldung info" style="margin:0" data-stand>Lagebericht wird erstellt …</p>
      <div class="knopfreihe" data-aktionen hidden>
        <button class="knopf knopf-primaer knopf-gross" type="button" data-teilen hidden>Teilen / Sichern</button>
        <a class="knopf knopf-gross" data-oeffnen target="_blank" rel="noopener">Öffnen</a>
        <a class="knopf knopf-gross" data-laden>Herunterladen</a>
      </div>`,
  });
  const meldung = sheet.querySelector("[data-meldung]");
  try {
    const daten = await api.lageberichtDaten();
    const lb = await api.lagebildLesen();
    daten.lagebild = lb ? { ...(await lagebildAlsJpeg(lb)), karte: lb.karte } : null;
    const bytes = lageberichtErstellen(daten);
    const name = dateiname(daten.uebersicht.einsatz);
    const blob = new Blob([bytes], { type: "application/pdf" });
    const datei = new File([blob], name, { type: "application/pdf" });
    const url = URL.createObjectURL(blob);
    await api.lageberichtProtokollieren();
    ctx.neuLaden();

    sheet.querySelector("[data-stand]").innerHTML = `<b>${esc(name)}</b><br>${new Intl.NumberFormat("de-DE").format(Math.ceil(bytes.length / 1024))} KB · erstellt ${esc(datumZeit(new Date().toISOString()))} Uhr`;
    sheet.querySelector("[data-aktionen]").hidden = false;
    const oeffnen = sheet.querySelector("[data-oeffnen]");
    oeffnen.href = url;
    const laden = sheet.querySelector("[data-laden]");
    laden.href = url;
    laden.download = name;
    const teilen = sheet.querySelector("[data-teilen]");
    if (navigator.canShare && navigator.canShare({ files: [datei] })) {
      teilen.hidden = false;
      teilen.addEventListener("click", async () => {
        try { await navigator.share({ files: [datei], title: name }); } catch (e) {
          if (e?.name !== "AbortError") { meldung.textContent = "Teilen nicht möglich. Bitte „Öffnen“ oder „Herunterladen“ verwenden."; meldung.hidden = false; }
        }
      });
    }
    document.addEventListener("dialog-geschlossen", () => setTimeout(() => URL.revokeObjectURL(url), 60000), { once: true });
  } catch (e) {
    console.error(e);
    sheet.querySelector("[data-stand]").hidden = true;
    meldung.textContent = `Lagebericht konnte nicht erstellt werden: ${e.message}`;
    meldung.hidden = false;
    toast("Lagebericht fehlgeschlagen.", "fehler");
  }
}
