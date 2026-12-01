// Fachlogik von FIRECOMMAND – iPad-Version mit Einsätzen.
//
// Datenmodell:
//   Stammdaten  – gelten für alle Einsätze: Fahrzeugliste (Fahrzeuge, Abrollbehälter),
//                 Zähler, vorbereitete Bereitstellungsräume und Standarddatensatz.
//   Einsatz     – eigener Stand: Bestände je Kategorie, Status/Besatzung der Fahrzeuge,
//                 Whiteboard der Einsatzabschnitte, eigenes Protokoll.
//                 Beendete Einsätze sind unveränderlich.
//
// Alle Funktionen sind rein: Sie verändern die übergebenen Objekte und liefern
// Protokolleinträge zurück. Bei einem Fehler wird geworfen, BEVOR etwas geändert ist.

import { FACT24_GRUPPEN,
  ABSCHNITTSARTEN, BEREICHE, BEREITSTELLUNGSRAUM_STATUS, EINSATZARTEN, FAHRZEUGSTATUS, GRUPPEN, KATEGORIEN,
  LINIENFARBEN, LINIENFORMEN, LINIENSTILE, STAERKE_FUNKTIONEN, START_STATUS, STATUS, STATUS_ERLAUBT, STATUS_WHITEBOARD, STATUS_IM_EINSATZ, ROLLEN, FUEHRUNGS_FUNKTIONEN, rolleName, ETB_ARTEN, ETB_WEGE, leeresEtb, felder,
  fahrzeugstatusText, leereStaerke, leeresBoard, staerkeGesamt,
  leererEinsatzstand,
} from "./struktur.js";

export const MAX_MENGE = 1000000;
const MAX_TEXT = { bearbeiter: 60, funkrufname: 40, bezeichnung: 60, standort: 120, bemerkungen: 1000, stichwort: 80, ort: 120, bemerkung: 500,
  name: 60, text: 300, label: 60, groesse: 60, fuehrungskraft: 60,
  etb_text: 4000, etb_partner: 80, meldestelle: 60, durch: 60, notiz: 300, offene_punkte: 1000 };

export class FachFehler extends Error { constructor(m) { super(m); this.status = 400; } }
export class NichtGefunden extends Error { constructor(m) { super(m); this.status = 404; } }
export class Konflikt extends Error { constructor(m, aktuell) { super(m); this.status = 409; this.aktuell = aktuell; } }

export const jetzt = () => new Date().toISOString().replace(/\.\d{3}Z$/, "+00:00");

// ---- Hilfen --------------------------------------------------------------
function ganzzahl(wert, feld = "Menge") {
  if (typeof wert === "string" && /^\s*\d+\s*$/.test(wert)) wert = Number(wert.trim());
  if (typeof wert !== "number" || !Number.isInteger(wert)) throw new FachFehler(`${feld}: Bitte eine ganze Zahl eingeben.`);
  if (wert < 0) throw new FachFehler(`${feld}: Negative Werte sind nicht zulässig.`);
  if (wert > MAX_MENGE) throw new FachFehler(`${feld}: Wert ist unplausibel hoch (max. 1.000.000).`);
  return wert;
}

const FELDNAME = { bearbeiter: "Name", funkrufname: "Funkrufname", bezeichnung: "Bezeichnung", standort: "Standort", bemerkungen: "Bemerkungen", stichwort: "Einsatzstichwort",
  ort: "Einsatzort / Objekt", bemerkung: "Bemerkung", name: "Bezeichnung", text: "Text", label: "Beschriftung", groesse: "Größe", fuehrungskraft: "Führungskraft",
  etb_text: "Text", etb_partner: "Von / An", meldestelle: "Stelle", durch: "Durch", notiz: "Notiz", offene_punkte: "Offene Punkte" };

function text(wert, feld, pflicht = false) {
  if (wert === null || wert === undefined) wert = "";
  if (typeof wert !== "string") throw new FachFehler(`${FELDNAME[feld]}: Ungültiger Text.`);
  wert = wert.trim();
  if (pflicht && !wert) throw new FachFehler(`${FELDNAME[feld]} ist ein Pflichtfeld.`);
  if (wert.length > MAX_TEXT[feld]) throw new FachFehler(`${FELDNAME[feld]}: maximal ${MAX_TEXT[feld]} Zeichen.`);
  return wert;
}

function koordinate(v) {
  if (typeof v !== "number" || !Number.isFinite(v)) throw new FachFehler("Ungültige Position.");
  return Math.round(Math.max(-100000, Math.min(100000, v)));
}

const benutzerName = (b) => (b ? String(b).trim().slice(0, 60) || null : null);

export function kategorie(key) {
  const k = KATEGORIEN.find((x) => x.key === key);
  if (!k) throw new NichtGefunden(`Unbekannte Kategorie: ${key}`);
  return k;
}
const feldKeys = (kat) => felder(kat).map((s) => s.key);

function offen(einsatz) {
  if (!einsatz) throw new NichtGefunden("Einsatz existiert nicht.");
  if (einsatz.status !== "laufend") throw new FachFehler("Dieser Einsatz ist beendet und kann nicht mehr geändert werden.");
}

function mengen(einsatz, katKey) {
  const m = {};
  // Nachalarmierung (Kräfte) zählt sofort ab 0 – kein „nicht erfasst“, kein Bestätigungsschritt
  if (katKey.startsWith("kraefte_")) for (const s of STATUS.kraefte) m[s.key] = 0;
  for (const [s, e] of Object.entries(einsatz.stand.bestand[katKey] || {})) m[s] = e.menge;
  return m;
}

function eintrag(einsatz, bereich, katKey, ziel, aktion, alt, neu, benutzer, quelle = "manuell") {
  const s = (v) => (v === null || v === undefined ? null : typeof v === "string" ? v : JSON.stringify(v));
  return {
    einsatz_id: einsatz ? einsatz.id : null,
    zeitpunkt: jetzt(), bereich, kategorie_key: katKey, ziel, aktion,
    alter_wert: s(alt), neuer_wert: s(neu), benutzer, quelle,
  };
}
const katEintrag = (einsatz, kat, ...rest) => eintrag(einsatz, kat.bereich, kat.key, ...rest);
const boardEintrag = (einsatz, ...rest) => eintrag(einsatz, "einsatzabschnitte", "einsatzabschnitte", ...rest);

function abschluss(einsatz, eintraege) {
  if (einsatz && eintraege.length) einsatz.letzte_aenderung = eintraege[eintraege.length - 1].zeitpunkt;
  return eintraege;
}

const board = (einsatz) => (einsatz.stand.board ||= leeresBoard());

// ---- Einsätze ------------------------------------------------------------
export function einsatzAnlegen(stamm, daten, benutzer, optionen = {}) {
  benutzer = benutzerName(benutzer);
  const art = EINSATZARTEN.find((a) => a.key === daten?.art);
  if (!art) throw new FachFehler("Bitte die Art des Einsatzes wählen.");
  if (!art.verfuegbar) throw new FachFehler(`${art.name} folgt in einer späteren Version.`);
  const stichwort = text(daten.stichwort, "stichwort", true);
  const ort = text(daten.ort, "ort", true);
  const bemerkung = text(daten.bemerkung, "bemerkung");
  if (optionen.standarddaten && !stamm.standarddatensatz) throw new FachFehler("Es ist noch kein Standarddatensatz hinterlegt.");

  const beginn = jetzt();
  const jahr = beginn.slice(0, 4);
  const lfd = (stamm.einsatz_zaehler[jahr] || 0) + 1;
  const einsatz = {
    id: stamm.naechste_einsatz_id,
    nummer: `${jahr}-${String(lfd).padStart(3, "0")}`,
    art: art.key, stichwort, ort, bemerkung,
    beginn, ende: null, status: "laufend",
    angelegt_von: benutzer,
    startbestand: optionen.standarddaten ? "standarddaten" : "leer",
    stand: leererEinsatzstand(),
    letzte_aenderung: beginn,
  };
  const eintraege = [eintrag(einsatz, "einsatz", "einsatz", "einsatz", "angelegt", null,
    { nummer: einsatz.nummer, art: art.name, stichwort, ort, bemerkung }, benutzer)];
  if (optionen.standarddaten) eintraege.push(...standarddatenAnwenden(stamm, einsatz, benutzer));
  etbAnhaengen(einsatz, { art: "information", text: `Einsatz eröffnet: ${einsatz.nummer} · ${art.name} · ${stichwort} · ${ort}.`, zeit: beginn }, benutzer, true);
  stamm.naechste_einsatz_id += 1;
  stamm.einsatz_zaehler[jahr] = lfd;
  return { einsatz, eintraege: abschluss(einsatz, eintraege) };
}

/**
 * VORBEREITET für den Standarddatensatz (Excel folgt).
 * Format: { mengen: { katKey: { feld: Zahl } }, objekte: { objektId: { status, staerke } } }
 */
export function standarddatenAnwenden(stamm, einsatz, benutzer) {
  const sd = stamm.standarddatensatz;
  if (!sd) throw new FachFehler("Es ist noch kein Standarddatensatz hinterlegt.");
  const paket = {};
  for (const [k, werte] of Object.entries(sd.mengen || {})) {
    paket[k] = Object.fromEntries(Object.entries(werte).map(([s, v]) => [s, { neu: v, erwartet: null }]));
  }
  const eintraege = Object.keys(paket).length ? bestaendeUebernehmen(einsatz, paket, benutzer, "standarddatensatz") : [];
  for (const [id, w] of Object.entries(sd.objekte || {})) {
    const o = stamm.objekte.find((x) => x.id === Number(id) && x.aktiv);
    if (!o) continue;
    const kat = kategorie(o.kategorie_key);
    const status = statusWert(kat, w.status ?? null);
    const staerke = staerkeWert(kat, w.staerke ?? null);
    einsatzwertSetzen(einsatz, o, { status, staerke });
    eintraege.push(katEintrag(einsatz, kat, `objekt:${o.bezeichnung}`, "erfasst", null, { status, staerke }, benutzer, "standarddatensatz"));
  }
  return eintraege;
}

/** Wer bearbeitet den Einsatz (Abfrage direkt nach dem Eröffnen, später änderbar). */
// ---- Führung: Bearbeiter mit Rolle und Funktion ---------------------------------
const personText = (name, rolle, funktion) => {
  const zusatz = [rolleName(rolle), STAERKE_FUNKTIONEN.find((f) => f.key === funktion)?.name].filter(Boolean).join(", ");
  return zusatz ? `${name} (${zusatz})` : name;
};
function rolleFunktionPruefen(rolle, funktion) {
  if (rolle !== null && rolle !== undefined && !ROLLEN.some((r) => r.key === rolle)) throw new FachFehler("Ungültige Rolle.");
  if (funktion !== null && funktion !== undefined && !FUEHRUNGS_FUNKTIONEN.includes(funktion)) throw new FachFehler("Funktion bitte als B III oder B IV angeben.");
  return { rolle: rolle ?? null, funktion: funktion ?? null };
}
// Bearbeiter zählt in der Zeile Einsatzzentrale (ohne Fahrzeug) – protokolliert
function ezZaehlen(einsatz, funktion, delta, grund, benutzer) {
  if (!funktion) return [];
  const ez = (einsatz.stand.einsatzzentrale ||= leereStaerke());
  const alt = { ...ez };
  if (ez[funktion] + delta < 0) return [];
  ez[funktion] += delta;
  return [eintrag(einsatz, "kraefte", "einsatzzentrale", "staerke:einsatzzentrale", "geaendert", { staerke: alt }, { staerke: { ...ez } }, benutzer, grund)];
}

/**
 * Erster Bearbeiter (beim Eröffnen) – oder nur Korrektur der Schreibweise des Namens.
 * Mit Funktion zählt die Person automatisch in der Einsatzzentrale.
 */
export function einsatzBearbeiterSetzen(einsatz, name, benutzer, daten = {}) {
  offen(einsatz);
  const neu = text(name, "bearbeiter", true);
  const alt = einsatz.bearbeiter || null;
  const fuehrung = (einsatz.fuehrung ||= []);
  if (alt) {                                   // nur Schreibweise korrigieren – Rolle/Funktion/Zählung bleiben
    if (alt === neu) return [];
    einsatz.bearbeiter = neu;
    const letzte = fuehrung[fuehrung.length - 1];
    if (letzte && letzte.name === alt) letzte.name = neu;
    etbAnhaengen(einsatz, { art: "information", text: `Schreibweise des Bearbeiters korrigiert: ${alt} → ${neu}.` }, neu, true);
    return abschluss(einsatz, [eintrag(einsatz, "einsatz", "einsatz", "bearbeiter", "geaendert", alt, neu, benutzerName(neu))]);
  }
  const { rolle, funktion } = rolleFunktionPruefen(daten.rolle, daten.funktion);
  einsatz.bearbeiter = neu;
  einsatz.bearbeiter_rolle = rolle;
  einsatz.bearbeiter_funktion = funktion;
  fuehrung.push({ name: neu, rolle, funktion, von: jetzt(), bis: null });
  etbAnhaengen(einsatz, { art: "information", text: `Einsatz wird bearbeitet von ${personText(neu, rolle, funktion)}.` }, neu, true);
  return abschluss(einsatz, [eintrag(einsatz, "einsatz", "einsatz", "bearbeiter", "erfasst", null, personText(neu, rolle, funktion), neu),
    ...ezZaehlen(einsatz, funktion, 1, "bearbeiter", neu)]);
}

/**
 * Übergabe / Übernahme. Schreibt ein Briefing ins ETB (Lage, letzte Lagemeldung, nicht informierte Stellen,
 * offene Punkte) und bucht die Zählung um:
 *  – Die übernehmende Person kommt aus der Reserve auf Wache (falls dort gezählt) in die Einsatzzentrale.
 *  – Übernimmt ein Lagedienstführer vom Supervisor, bleibt der Supervisor gezählt (er sitzt weiter in der EZ);
 *    sonst scheidet die bisherige Person aus der Zählung aus.
 */
export function einsatzUebergeben(einsatz, d, benutzer) {
  offen(einsatz);
  const neu = text(d?.name, "bearbeiter", true);
  const alt = einsatz.bearbeiter || benutzerName(benutzer);
  if (alt === neu) throw new FachFehler("Bitte den Namen der übernehmenden Person eintragen.");
  const { rolle, funktion } = rolleFunktionPruefen(d.rolle, d.funktion);
  const punkte = text(d.offene_punkte ?? "", "offene_punkte");
  const lage = text(d.lage ?? "", "etb_text");
  const t = etbVon(einsatz);
  const offenStellen = meldeVon(einsatz).liste.filter((m) => !m.kontakte.length).map((m) => m.name);
  const letzteLage = [...t.eintraege].reverse().find((x) => x.art === "lage" && !x.berichtigt_durch);
  const altRolle = einsatz.bearbeiter_rolle || null;
  const altFunktion = einsatz.bearbeiter_funktion || null;
  const zeit = jetzt();
  const p = [];

  // Zählung umbuchen
  let ausReserve = false;
  if (funktion) {
    const kat = kategorie(`kraefte_${funktion}`);
    const m = mengen(einsatz, kat.key);
    if (m.auf_wache > 0) {
      einsatz.stand.bestand[kat.key] ||= {};
      einsatz.stand.bestand[kat.key].auf_wache = { menge: m.auf_wache - 1, am: zeit, von: neu };
      p.push(katEintrag(einsatz, kat, "menge:auf_wache", "umgebucht", m.auf_wache, m.auf_wache - 1, neu, "uebernahme"));
      ausReserve = true;
    }
    p.push(...ezZaehlen(einsatz, funktion, 1, "uebernahme", neu));
  }
  const bleibt = altRolle === "supervisor" && rolle === "ldf";
  if (!bleibt) p.push(...ezZaehlen(einsatz, altFunktion, -1, "uebergabe", neu));

  // Verlauf der Führung
  const fuehrung = (einsatz.fuehrung ||= []);
  const letzte = fuehrung[fuehrung.length - 1];
  if (letzte && !letzte.bis) letzte.bis = zeit;
  fuehrung.push({ name: neu, rolle, funktion, von: zeit, bis: null });
  einsatz.bearbeiter = neu;
  einsatz.bearbeiter_rolle = rolle;
  einsatz.bearbeiter_funktion = funktion;

  const altText = personText(alt || "—", altRolle, altFunktion);
  const neuText = personText(neu, rolle, funktion);
  const kopf = rolle === "ldf" && altRolle !== "ldf" ? `Übernahme durch Lagedienstführer ${neuText} von ${altText}.` : `Übergabe von ${altText} an ${neuText}.`;
  const zaehlung = funktion ? `Zählung: ${neu} ${ausReserve ? "aus Reserve auf Wache " : ""}in die Einsatzzentrale${bleibt ? `, ${alt} bleibt in der Einsatzzentrale gezählt` : altFunktion ? `, ${alt} nicht mehr gezählt` : ""}.` : "";
  etbAnhaengen(einsatz, { art: "information", von: alt || "", an: neu, zeit, text: [
    kopf,
    `Noch nicht informiert: ${offenStellen.length ? offenStellen.join(", ") : "keine"}.`,
    `Letzte Lagemeldung: ${letzteLage ? `Nr. ${letzteLage.nr} um ${uhrzeit(letzteLage.zeit)} Uhr` : "keine"}.`,
    `Offene Punkte: ${punkte.replace(/[.\s]+$/, "") || "keine angegeben"}.`,
    zaehlung,
    lage ? `\nLage zum Zeitpunkt der Übernahme:\n${lage}` : "",
  ].filter(Boolean).join(" ").replace(/ \n/g, "\n") }, neu, true);
  return abschluss(einsatz, [eintrag(einsatz, "einsatz", "einsatz", "bearbeiter", "uebergeben", altText, neuText, neu), ...p]);
}

// ---- Einsatztagebuch (ETB) ----------------------------------------------------
const etbVon = (e) => (e.stand.etb ||= leeresEtb());
const meldeVon = (e) => (e.stand.meldestellen ||= { liste: [], naechste_id: 1 });
const uhrzeit = (iso) => new Date(iso).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" });

function zeitpunktPruefen(einsatz, wert) {
  if (wert === undefined || wert === null || wert === "") return null;
  const t = Date.parse(wert);
  if (Number.isNaN(t)) throw new FachFehler("Ungültige Uhrzeit.");
  if (t > Date.now() + 2 * 60000) throw new FachFehler("Die Uhrzeit liegt in der Zukunft.");
  if (t < Date.parse(einsatz.beginn) - 60 * 60000) throw new FachFehler("Die Uhrzeit liegt mehr als eine Stunde vor Beginn des Einsatzes.");
  return new Date(t).toISOString().replace(/\.\d{3}Z$/, "+00:00");
}

// Hängt einen Eintrag an. Einträge werden danach nie verändert (nur „berichtigt_durch“ wird gesetzt).
function etbAnhaengen(einsatz, f, benutzer, automatisch = false) {
  const t = etbVon(einsatz);
  if (t.abgeschlossen) throw new FachFehler("Das Einsatztagebuch ist abgeschlossen.");
  const erfasst = jetzt();
  const x = { nr: t.naechste_nr++, zeit: f.zeit || erfasst, erfasst_am: erfasst, art: f.art, von: f.von || "", an: f.an || "",
    weg: f.weg ?? null, text: f.text, benutzer: benutzerName(benutzer), automatisch: !!automatisch,
    berichtigt_nr: f.berichtigt_nr ?? null, berichtigt_durch: null };
  t.eintraege.push(x);
  return x;
}
const kurzText = (t) => (t.length > 140 ? `${t.slice(0, 139)}…` : t);

/** Neuer ETB-Eintrag (auch Berichtigung eines früheren Eintrags über berichtigt_nr). */
export function etbEintragen(einsatz, d, benutzer) {
  benutzer = benutzerName(benutzer);
  offen(einsatz);
  if (!d || typeof d !== "object") throw new FachFehler("Ungültiger Eintrag.");
  if (!ETB_ARTEN.some((a) => a.key === d.art)) throw new FachFehler("Bitte die Art des Eintrags wählen.");
  const weg = d.weg === undefined || d.weg === null || d.weg === "" ? null : d.weg;
  if (weg !== null && !ETB_WEGE.some((w) => w.key === weg)) throw new FachFehler("Ungültiger Übermittlungsweg.");
  const von = text(d.von ?? "", "etb_partner");
  const an = text(d.an ?? "", "etb_partner");
  const txt = text(d.text, "etb_text", true);
  const zeit = zeitpunktPruefen(einsatz, d.zeit);
  let alt = null;
  if (d.berichtigt_nr !== undefined && d.berichtigt_nr !== null) {
    alt = etbVon(einsatz).eintraege.find((x) => x.nr === d.berichtigt_nr);
    if (!alt) throw new NichtGefunden("Der zu berichtigende Eintrag existiert nicht.");
    if (alt.berichtigt_durch) throw new FachFehler(`Eintrag Nr. ${alt.nr} wurde bereits durch Nr. ${alt.berichtigt_durch} berichtigt.`);
  }
  const x = etbAnhaengen(einsatz, { art: d.art, von, an, weg, text: txt, zeit, berichtigt_nr: alt?.nr ?? null }, benutzer);
  if (alt) alt.berichtigt_durch = x.nr;
  return abschluss(einsatz, [eintrag(einsatz, "einsatz", "etb", `etb:Nr. ${x.nr}`, alt ? "etb_berichtigt" : "etb_eintrag",
    alt ? `Nr. ${alt.nr}` : null, kurzText(txt), benutzer)]);
}

// ---- Meldeliste („Wer wurde informiert?“) ------------------------------------
export function meldestelleAnlegen(einsatz, name, benutzer) {
  benutzer = benutzerName(benutzer);
  offen(einsatz);
  const n = text(name, "meldestelle", true);
  const m = meldeVon(einsatz);
  if (m.liste.some((x) => x.name.toLowerCase() === n.toLowerCase())) throw new FachFehler(`„${n}“ steht bereits auf der Liste.`);
  if (m.liste.length >= 40) throw new FachFehler("Höchstens 40 Stellen.");
  m.liste.push({ id: m.naechste_id++, name: n, kontakte: [] });
  return abschluss(einsatz, [eintrag(einsatz, "einsatz", "meldeliste", `meldestelle:${n}`, "angelegt", null, n, benutzer)]);
}

export function meldestelleInformiert(einsatz, id, d = {}, benutzer) {
  benutzer = benutzerName(benutzer);
  offen(einsatz);
  const m = meldeVon(einsatz).liste.find((x) => x.id === id);
  if (!m) throw new NichtGefunden("Diese Stelle steht nicht auf der Liste.");
  const durch = text(d.durch ?? "", "durch");
  const notiz = text(d.notiz ?? "", "notiz");
  const zeit = zeitpunktPruefen(einsatz, d.zeit);
  const erneut = m.kontakte.length > 0;
  const x = etbAnhaengen(einsatz, { art: "information", an: m.name, zeit,
    text: `${m.name} ${erneut ? "erneut " : ""}informiert${durch ? ` (durch ${durch})` : ""}${notiz ? `: ${notiz}` : "."}` }, benutzer, true);
  m.kontakte.push({ zeit: x.zeit, durch, notiz, etb_nr: x.nr });
  return abschluss(einsatz, [eintrag(einsatz, "einsatz", "meldeliste", `meldestelle:${m.name}`, "informiert", null, x.zeit, benutzer)]);
}

// ---- Einsatzzentrale (Kräfte ohne Fahrzeug) und FACT24 ---------------------------
export function einsatzzentraleSetzen(einsatz, funktion, delta, benutzer) {
  benutzer = benutzerName(benutzer);
  offen(einsatz);
  const f = STAERKE_FUNKTIONEN.find((x) => x.key === funktion);
  if (!f || (delta !== 1 && delta !== -1)) throw new FachFehler("Ungültige Änderung der Stärke.");
  const ez = (einsatz.stand.einsatzzentrale ||= leereStaerke());
  const alt = { ...ez };
  if (ez[f.key] + delta < 0) throw new FachFehler("Weniger als 0 ist nicht möglich.");
  if (ez[f.key] + delta > 999) throw new FachFehler("Wert ist unplausibel hoch.");
  ez[f.key] += delta;
  return abschluss(einsatz, [eintrag(einsatz, "kraefte", "einsatzzentrale", "staerke:einsatzzentrale", "geaendert", { staerke: alt }, { staerke: { ...ez } }, benutzer)]);
}

export function fact24Ausloesen(einsatz, gruppen, benutzer) {
  benutzer = benutzerName(benutzer);
  offen(einsatz);
  gruppen = FACT24_GRUPPEN.filter((g) => (gruppen || []).includes(g));
  if (!gruppen.length) throw new Error("Bitte mindestens eine Gruppe auswählen.");
  if (gruppen.includes("Gesamt")) gruppen = ["Gesamt"];
  const liste = (einsatz.stand.fact24 ||= []);
  const x = etbAnhaengen(einsatz, { art: "information", text: `FACT24 ausgelöst: ${gruppen.join(", ")}.` }, benutzer, true);
  liste.push({ zeit: x.zeit, von: benutzer, gruppen });
  return abschluss(einsatz, [eintrag(einsatz, "kraefte", "fact24", "fact24", "ausgeloest", null, `${gruppen.join(", ")} (${x.zeit})`, benutzer)]);
}

/** Kennzahlen für das Lage-Cockpit – ausschließlich aus erfassten Werten berechnet. */
function cockpitDaten(stamm, einsatz) {
  const fz = objekte(stamm, einsatz, "fahrzeuge");
  const ab = objekte(stamm, einsatz, "abrollbehaelter");
  const imEinsatz = fz.filter((o) => STATUS_IM_EINSATZ.includes(o.status));
  const ez = einsatz.stand.einsatzzentrale || leereStaerke();
  const ist = leereStaerke();
  for (const f of STAERKE_FUNKTIONEN) ist[f.key] = imEinsatz.reduce((n, o) => n + (o.staerke?.[f.key] || 0), 0) + (ez[f.key] || 0);
  const nach = (status) => {
    const st = leereStaerke();
    for (const f of STAERKE_FUNKTIONEN) st[f.key] = mengen(einsatz, `kraefte_${f.key}`)[status] || 0;
    return st;
  };
  const lage = [...etbVon(einsatz).eintraege].reverse().find((x) => x.art === "lage" && !x.berichtigt_durch);
  const stellen = meldeVon(einsatz).liste;
  return {
    fahrzeuge: fz, abrollbehaelter: ab, ist, einsatzzentrale: { ...ez },
    fahrzeuge_im_einsatz: imEinsatz.length,
    nachalarmiert: nach("nachalarmiert"), auf_anmarsch: nach("auf_anmarsch"), reserve: nach("auf_wache"), eingesetzt: nach("eingesetzt"),
    in_ruhe: nach("in_ruhe"), ruhe: structuredClone(ruheVon(einsatz)),
    fact24: structuredClone(einsatz.stand.fact24 || []),
    letzte_lagemeldung: lage ? { nr: lage.nr, zeit: lage.zeit } : null,
    meldestellen_offen: stellen.filter((m) => !m.kontakte.length).length, meldestellen_gesamt: stellen.length,
  };
}

/** Lagebericht erzeugt: im laufenden Einsatz auch im ETB vermerken. */
export function lageberichtVermerken(einsatz, benutzer) {
  benutzer = benutzerName(benutzer);
  if (einsatz.status === "laufend") etbAnhaengen(einsatz, { art: "information", text: "Lagebericht erzeugt." }, benutzer, true);
  return [eintrag(einsatz, "einsatz", "einsatz", "lagebericht", "lagebericht", null, null, benutzer)];
}

export function einsatzBeenden(stamm, einsatz, benutzer) {
  benutzer = benutzerName(benutzer);
  offen(einsatz);
  // Stand festschreiben: Grundwerte der Stammdaten werden in den Einsatz übernommen,
  // damit spätere Änderungen an den Stammdaten den beendeten Einsatz nicht verändern.
  for (const o of stamm.objekte) {
    if (o.aktiv && !einsatz.stand.objekt_status[o.id]) einsatzwertSetzen(einsatz, o, {});
  }
  const ende = jetzt();
  etbAnhaengen(einsatz, { art: "information", text: "Einsatz beendet. Einsatztagebuch abgeschlossen.", zeit: ende }, benutzer, true);
  etbVon(einsatz).abgeschlossen = { zeit: ende, von: benutzer || einsatz.bearbeiter || null };
  const fl = (einsatz.fuehrung ||= []);
  if (fl.length && !fl[fl.length - 1].bis) fl[fl.length - 1].bis = ende;
  einsatz.status = "beendet";
  einsatz.ende = ende;
  einsatz.beendet_von = benutzer;
  return abschluss(einsatz, [eintrag(einsatz, "einsatz", "einsatz", "einsatz", "beendet", "laufend", "beendet", benutzer)]);
}

export function einsatzKurz(e) {
  const { stand, ...rest } = e;
  return { ...rest, art_name: EINSATZARTEN.find((a) => a.key === e.art)?.name || e.art };
}

// ---- Lesen / Berechnen ---------------------------------------------------
// Laufender Einsatz: aktive Einträge der Stammdaten + ausgemusterte mit Angaben in diesem Einsatz.
// Beendeter Einsatz: nur Einträge, die beim Beenden festgeschrieben wurden.
const imEinsatz = (o, einsatz) => (einsatz.status === "beendet" ? !!einsatz.stand.objekt_status[o.id] : o.aktiv || !!einsatz.stand.objekt_status[o.id]);
function einzelobjekteImEinsatz(stamm, einsatz, katKey) {
  return stamm.objekte.filter((o) => o.kategorie_key === katKey && imEinsatz(o, einsatz));
}

function kategorieAuswerten(stamm, einsatz, kat) {
  const f = felder(kat);
  const keys = f.map((s) => s.key);
  const basis = { key: kat.key, name: kat.name, einheit: kat.einheit, gruppe_key: kat.gruppe, typ: kat.typ,
    erfassungsart: kat.typ === "einzeln" ? "einzeln" : "menge", untergruppe: kat.untergruppe || null };

  if (kat.typ === "einzeln") {
    const obj = einzelobjekteImEinsatz(stamm, einsatz, kat.key);
    const werte = obj.map((o) => wirksam(o, einsatz));
    const mitStatus = werte.filter((w) => w.status !== null);
    const leer = obj.length === 0 && einsatz.stand.leer_bestaetigt[kat.key];
    const erf = leer ? "vollstaendig" : !mitStatus.length ? "nicht_erfasst" : mitStatus.length === obj.length ? "vollstaendig" : "teilweise";
    const status = Object.fromEntries(FAHRZEUGSTATUS.map((s) => [s.wert, mitStatus.filter((w) => w.status === s.wert).length]));
    const staerkeSumme = leereStaerke();
    for (const w of werte) for (const f of STAERKE_FUNKTIONEN) staerkeSumme[f.key] += w.staerke?.[f.key] || 0;
    return { ...basis, anzahl_objekte: obj.length, ohne_status: obj.length - mitStatus.length,
      status_anzahl: status, staerke_summe: kat.staerke ? { ...staerkeSumme, gesamt: staerkeGesamt(staerkeSumme) } : null,
      mengen: {}, erfassungsstand: erf,
      gesamt: erf === "nicht_erfasst" ? null : obj.length, verfuegbar: null };
  }

  if (kat.typ === "positionen") {
    const liste = (einsatz.stand.positionen || {})[kat.key] || [];
    return { ...basis, positionen: structuredClone(liste), mengen: {}, erfassungsstand: liste.length ? "vollstaendig" : "nicht_erfasst",
      gesamt: liste.length ? liste.reduce((a, p) => a + p.stueck, 0) : null, verfuegbar: null, langname: kat.langname || kat.name, symbol: kat.symbol };
  }

  const vorhanden = mengen(einsatz, kat.key);
  const m = Object.fromEntries(keys.map((k) => [k, vorhanden[k] ?? null]));

  if (kat.typ === "vorrat") {
    const gesamt = m.gesamt;
    // Abkommandiert ist 0, solange nichts abkommandiert wurde – das ist ein Ergebnis, keine Annahme.
    const abk = gesamt === null ? null : (m.abkommandiert ?? 0);
    return { ...basis, mengen: { gesamt, abkommandiert: abk }, erfassungsstand: gesamt === null ? "nicht_erfasst" : "vollstaendig",
      gesamt, abkommandiert: abk, verfuegbar: gesamt === null ? null : gesamt - abk };
  }
  if (kat.typ === "anzahl") {
    const b = m.bestand;
    return { ...basis, mengen: m, erfassungsstand: b === null ? "nicht_erfasst" : "vollstaendig", gesamt: b, verfuegbar: b };
  }
  // status
  const verfKey = f.find((s) => s.verfuegbar)?.key;
  const n = Object.values(m).filter((v) => v !== null).length;
  const werte = Object.values(m).filter((v) => v !== null);
  return { ...basis, mengen: m,
    erfassungsstand: n === 0 ? "nicht_erfasst" : n === keys.length ? "vollstaendig" : "teilweise",
    gesamt: werte.length ? werte.reduce((a, b) => a + b, 0) : null,
    verfuegbar: verfKey ? m[verfKey] : null };
}

function gruppeAuswerten(g, kategorien, status) {
  const glieder = kategorien.filter((k) => k.gruppe_key === g.key);
  const staende = new Set(glieder.map((k) => k.erfassungsstand));
  const erf = !staende.size ? "nicht_erfasst"
    : staende.size === 1 && !staende.has("teilweise") ? [...staende][0] : "teilweise";
  const e = { key: g.key, name: g.name, unterteilung: g.unterteilung, summierbar: g.summierbar, symbol: g.symbol,
    typ: glieder[0]?.typ, kategorien: glieder.map((k) => k.key), erfassungsstand: erf };
  if (g.summierbar) {
    e.mengen = {};
    for (const s of status) {
      const w = glieder.map((k) => k.mengen[s.key]).filter((v) => v !== null);
      e.mengen[s.key] = w.length ? w.reduce((a, b) => a + b, 0) : null;
    }
    const ges = glieder.map((k) => k.gesamt).filter((v) => v !== null);
    e.gesamt = ges.length ? ges.reduce((a, b) => a + b, 0) : null;
  }
  return e;
}

export function uebersicht(stamm, einsatz) {
  const bereiche = BEREICHE.map((b) => {
    const status = STATUS[b.key];
    const kategorien = KATEGORIEN.filter((k) => k.bereich === b.key).map((k) => kategorieAuswerten(stamm, einsatz, k));
    const gruppen = GRUPPEN.filter((g) => g.bereich === b.key).map((g) => gruppeAuswerten(g, kategorien, status));
    return { key: b.key, name: b.name, status, kategorien, gruppen,
      erfasst: kategorien.some((k) => k.erfassungsstand !== "nicht_erfasst") };
  });
  const alle = bereiche.flatMap((b) => b.gruppen);
  const brd = board(einsatz);
  return {
    einsatz: einsatzKurz(einsatz),
    bereiche,
    letzte_aktualisierung: einsatz.letzte_aenderung,
    letzte_sicherung: stamm.letzte_sicherung,
    standarddatensatz_vorhanden: !!stamm.standarddatensatz,
    abschnitte: { anzahl: brd.abschnitte.length, zugeordnet: Object.keys(brd.zuordnung).length,
      liste: brd.abschnitte.map((a) => ({ name: a.name, art: a.art, fuehrungskraft: a.fuehrungskraft || "" })) },
    etb: structuredClone(etbVon(einsatz)),
    meldestellen: structuredClone(meldeVon(einsatz).liste),
    cockpit: cockpitDaten(stamm, einsatz),
    erfassung: {
      gruppen_gesamt: alle.length,
      gruppen_vollstaendig: alle.filter((g) => g.erfassungsstand === "vollstaendig").length,
      gruppen_teilweise: alle.filter((g) => g.erfassungsstand === "teilweise").length,
    },
  };
}

// ---- Ruhezeit: Gruppen mit Uhrzeit („seit 12:10 – 2 B I, 1 B III“) --------------
// Jede Gruppe = Kräfte, die zur selben Zeit (± 2 Minuten) in Ruhezeit gingen. „einsatzbereit“ nimmt aus der ältesten.
const ruheVon = (e) => (e.stand.ruhe ||= []);
function ruheAendern(einsatz, funktion, delta, benutzer) {
  const r = ruheVon(einsatz);
  const name = STAERKE_FUNKTIONEN.find((f) => f.key === funktion)?.name || funktion;
  if (delta > 0) {
    const letzte = r[r.length - 1];
    const jetztZ = jetzt();
    if (letzte && Date.now() - Date.parse(letzte.zeit) < 2 * 60000) letzte[funktion] = (letzte[funktion] || 0) + delta;
    else r.push({ zeit: jetztZ, b4: 0, b3: 0, b1: 0, [funktion]: delta });
    etbAnhaengen(einsatz, { art: "information", text: `${delta} ${name} abgelöst – in Ruhezeit.` }, benutzer, true);
  } else {
    let rest = -delta;
    for (const g of r) {
      while (rest > 0 && g[funktion] > 0) { g[funktion] -= 1; rest -= 1; }
      if (!rest) break;
    }
    for (let i = r.length - 1; i >= 0; i--) if (!(r[i].b4 + r[i].b3 + r[i].b1)) r.splice(i, 1);
    etbAnhaengen(einsatz, { art: "information", text: `${-delta} ${name} aus der Ruhezeit wieder einsatzbereit.` }, benutzer, true);
  }
}
// Kräfte-Bewegungen, die die Ruhezeit betreffen, laufen über diese Stelle
function kraefteRuhe(einsatz, katKey, status, delta, benutzer) {
  if (!katKey.startsWith("kraefte_") || status !== "in_ruhe" || !delta) return;
  ruheAendern(einsatz, katKey.slice(8), delta, benutzer);
}

// ---- Mengen --------------------------------------------------------------
function vorratPruefen(kat, m) {
  if (kat.typ !== "vorrat") return;
  if (m.abkommandiert !== undefined && m.abkommandiert !== null && (m.gesamt === undefined || m.gesamt === null)) {
    throw new FachFehler(`${kat.name}: Bitte zuerst den Gesamtbestand eintragen.`);
  }
  if ((m.abkommandiert ?? 0) > (m.gesamt ?? 0)) {
    throw new FachFehler(`${kat.name}: Abkommandiert (${m.abkommandiert} ${kat.einheit}) darf den Gesamtbestand (${m.gesamt} ${kat.einheit}) nicht übersteigen.`);
  }
}

export function bestandSetzen(einsatz, katKey, aenderungen, benutzer, quelle = "manuell") {
  benutzer = benutzerName(benutzer);
  offen(einsatz);
  const kat = kategorie(katKey);
  if (kat.typ === "einzeln") throw new FachFehler(`${kat.name} wird über die Fahrzeugliste erfasst.`);
  if (!aenderungen || typeof aenderungen !== "object" || !Object.keys(aenderungen).length) throw new FachFehler("Keine Änderungen übergeben.");
  const gueltig = feldKeys(kat);
  const aktuell = mengen(einsatz, katKey);
  const geprueft = {};
  for (const [s, a] of Object.entries(aenderungen)) {
    if (!gueltig.includes(s)) throw new FachFehler(`Unbekannter Wert: ${s}`);
    if (!a || typeof a !== "object" || !("neu" in a) || !("erwartet" in a)) throw new FachFehler("Jede Änderung braucht 'neu' und 'erwartet'.");
    if (a.neu === null) throw new FachFehler("Ein erfasster Wert kann nicht geleert werden. Bitte eine Zahl eintragen.");
    geprueft[s] = [a.erwartet === null ? null : ganzzahl(a.erwartet, "Erwarteter Wert"), ganzzahl(a.neu)];
  }
  if (Object.entries(geprueft).some(([s, [erw]]) => (aktuell[s] ?? null) !== erw)) {
    throw new Konflikt(`${kat.name}: Werte wurden zwischenzeitlich geändert. Bitte aktuelle Werte prüfen und erneut speichern.`,
      Object.fromEntries(gueltig.map((s) => [s, aktuell[s] ?? null])));
  }
  vorratPruefen(kat, { ...aktuell, ...Object.fromEntries(Object.entries(geprueft).map(([s, [, n]]) => [s, n])) });
  const eintraege = [];
  einsatz.stand.bestand[katKey] ||= {};
  for (const [s, [alt, neu]] of Object.entries(geprueft)) {
    if (alt === neu) continue;
    einsatz.stand.bestand[katKey][s] = { menge: neu, am: jetzt(), von: benutzer };
    eintraege.push(katEintrag(einsatz, kat, `menge:${s}`, alt === null ? "erfasst" : "geaendert", alt, neu, benutzer, quelle));
  }
  return abschluss(einsatz, eintraege);
}

/** Schnelländerung um +1 / −1 (Plus-/Minus-Knöpfe). Liest den aktuellen Wert selbst – kein Konflikt möglich. */
export function mengeAendern(einsatz, katKey, feldKey, delta, benutzer) {
  benutzer = benutzerName(benutzer);
  offen(einsatz);
  const kat = kategorie(katKey);
  if (kat.typ === "einzeln") throw new FachFehler(`${kat.name} wird über die Fahrzeugliste erfasst.`);
  if (!feldKeys(kat).includes(feldKey)) throw new FachFehler(`Unbekannter Wert: ${feldKey}`);
  if (delta !== 1 && delta !== -1) throw new FachFehler("Ungültige Änderung.");
  const m = mengen(einsatz, katKey);
  const alt = m[feldKey] ?? null;
  if (alt === null && delta < 0) throw new FachFehler("Noch nicht erfasst – zuerst + tippen oder einen Wert eintragen.");
  const neu = (alt ?? 0) + delta;
  if (neu < 0) throw new FachFehler("Weniger als 0 ist nicht möglich.");
  if (neu > MAX_MENGE) throw new FachFehler("Wert ist unplausibel hoch.");
  vorratPruefen(kat, { ...m, [feldKey]: neu });
  einsatz.stand.bestand[katKey] ||= {};
  einsatz.stand.bestand[katKey][feldKey] = { menge: neu, am: jetzt(), von: benutzer };
  kraefteRuhe(einsatz, katKey, feldKey, delta, benutzer);
  return abschluss(einsatz, [katEintrag(einsatz, kat, `menge:${feldKey}`, alt === null ? "erfasst" : "geaendert", alt, neu, benutzer)]);
}

/** Kraftstoff / Schaummittel: Menge abkommandieren (binden) oder wieder freigeben. */
export function abkommandieren(einsatz, katKey, menge, richtung, benutzer) {
  benutzer = benutzerName(benutzer);
  offen(einsatz);
  const kat = kategorie(katKey);
  if (kat.typ !== "vorrat") throw new FachFehler(`${kat.name} kann nicht abkommandiert werden.`);
  menge = ganzzahl(menge, "Menge");
  if (menge === 0) throw new FachFehler("Bitte eine Menge größer 0 eintragen.");
  const m = mengen(einsatz, katKey);
  if (m.gesamt === undefined) throw new FachFehler(`${kat.name}: Bitte zuerst den Gesamtbestand eintragen.`);
  const alt = m.abkommandiert ?? 0;
  let neu;
  if (richtung === "binden") {
    neu = alt + menge;
    if (neu > m.gesamt) throw new FachFehler(`${kat.name}: Es sind nur ${m.gesamt - alt} ${kat.einheit} verfügbar.`);
  } else if (richtung === "freigeben") {
    if (menge > alt) throw new FachFehler(`${kat.name}: Es sind nur ${alt} ${kat.einheit} abkommandiert.`);
    neu = alt - menge;
  } else {
    throw new FachFehler("Ungültige Aktion.");
  }
  einsatz.stand.bestand[katKey].abkommandiert = { menge: neu, am: jetzt(), von: benutzer };
  return abschluss(einsatz, [katEintrag(einsatz, kat, "menge:abkommandiert", richtung === "binden" ? "abkommandiert" : "freigegeben",
    alt, neu, benutzer)]);
}

/** Bestätigt bewusst 0 für alle noch nicht erfassten Kräfte-Status (Start mit 0 Kräften). */
export function kraefteNullBestaetigen(einsatz, benutzer) {
  benutzer = benutzerName(benutzer);
  offen(einsatz);
  const paket = {};
  for (const k of KATEGORIEN.filter((x) => x.bereich === "kraefte")) {
    const m = mengen(einsatz, k.key);
    const offenStatus = feldKeys(k).filter((s) => m[s] === undefined);
    if (offenStatus.length) paket[k.key] = Object.fromEntries(offenStatus.map((s) => [s, { neu: 0, erwartet: null }]));
  }
  if (!Object.keys(paket).length) throw new FachFehler("Alle Kräfte sind bereits erfasst.");
  return bestaendeUebernehmen(einsatz, paket, benutzer, "manuell");
}

/** Mehrere Kategorien in einem Schritt – Grundlage für Standarddatensatz und Sammel-Erfassung. */
export function bestaendeUebernehmen(einsatz, paket, benutzer, quelle = "manuell") {
  if (!paket || typeof paket !== "object" || !Object.keys(paket).length) throw new FachFehler("Keine Änderungen übergeben.");
  const kopie = structuredClone(einsatz);
  const eintraege = [];
  for (const [k, a] of Object.entries(paket)) eintraege.push(...bestandSetzen(kopie, k, a, benutzer, quelle));
  Object.assign(einsatz, kopie);
  return eintraege;
}

export function umbuchen(einsatz, katKey, von, nach, anzahl, benutzer) {
  benutzer = benutzerName(benutzer);
  offen(einsatz);
  anzahl = ganzzahl(anzahl, "Anzahl");
  if (anzahl === 0) throw new FachFehler("Anzahl muss größer als 0 sein.");
  if (von === nach) throw new FachFehler("Quell- und Zielstatus müssen sich unterscheiden.");
  const kat = kategorie(katKey);
  if (kat.typ !== "status") throw new FachFehler(`${kat.name} kann nicht umgebucht werden.`);
  const gueltig = feldKeys(kat);
  if (!gueltig.includes(von) || !gueltig.includes(nach)) throw new FachFehler("Unbekannter Status.");
  const m = mengen(einsatz, katKey);
  if (m[von] === undefined || m[nach] === undefined) throw new FachFehler("Umbuchen ist erst möglich, wenn beide Status erfasst sind.");
  if (m[von] < anzahl) throw new FachFehler(`Im Quellstatus sind nur ${m[von]} vorhanden.`);
  const eintraege = [];
  einsatz.stand.bestand[katKey] ||= {};
  for (const [s, neu] of [[von, m[von] - anzahl], [nach, m[nach] + anzahl]]) {
    einsatz.stand.bestand[katKey][s] = { menge: neu, am: jetzt(), von: benutzer };
    eintraege.push(katEintrag(einsatz, kat, `menge:${s}`, "umgebucht", m[s], neu, benutzer));
  }
  kraefteRuhe(einsatz, katKey, nach, anzahl, benutzer);
  kraefteRuhe(einsatz, katKey, von, -anzahl, benutzer);
  return abschluss(einsatz, eintraege);
}

export function leerBestaetigen(stamm, einsatz, katKey, benutzer) {
  benutzer = benutzerName(benutzer);
  offen(einsatz);
  const kat = kategorie(katKey);
  if (kat.typ !== "einzeln") throw new FachFehler("Bei Mengenerfassung bitte 0 direkt eintragen.");
  if (einzelobjekteImEinsatz(stamm, einsatz, katKey).length) throw new FachFehler("Es sind bereits Einträge in der Liste.");
  if (einsatz.stand.leer_bestaetigt[katKey]) return [];
  einsatz.stand.leer_bestaetigt[katKey] = true;
  return abschluss(einsatz, [katEintrag(einsatz, kat, "bestand", "bestaetigt", "nicht erfasst", 0, benutzer)]);
}

// ---- Fahrzeuge und Abrollbehälter ----------------------------------------
// Stammdaten (gelten für alle Einsätze): Bezeichnung und Funkrufname.
// Je Einsatz (einsatz.stand.objekt_status, getrennt von den Stammdaten): Status und
// Stärke (Anzahl B IV / B III / B I). Startwerte: Status 2, Stärke 0/0/0/0.

/** Wirksame Werte eines Eintrags im Einsatz (Einsatzwert, sonst Startwert). */
function wirksam(o, einsatz) {
  const kat = kategorie(o.kategorie_key);
  const st = einsatz.stand.objekt_status[o.id];
  const staerke = kat.staerke ? { ...leereStaerke(), ...(st?.staerke || {}) } : null;
  if (st) return { status: st.status ?? null, staerke, standort: st.standort ?? "", bemerkungen: st.bemerkungen ?? "", st };
  return { status: START_STATUS, staerke, standort: "", bemerkungen: "", st: null };
}
export const wirksamerStatus = (o, einsatz) => wirksam(o, einsatz).status;

// Version eines Eintrags im Einsatz = "Stammversion.Einsatzversion"
const versionVon = (o, st) => `${o.version}.${st ? st.version : 0}`;

function objektAnsicht(o, einsatz) {
  const w = wirksam(o, einsatz);
  const brd = board(einsatz);
  const abschnittId = brd.zuordnung[o.id] ?? null;
  return {
    id: o.id, kategorie_key: o.kategorie_key, bezeichnung: o.bezeichnung, funkrufname: o.funkrufname || "",
    aktiv: o.aktiv, herkunft: o.herkunft || null, sollstaerke: o.sollstaerke ?? null,
    status: w.status, staerke: w.staerke, standort: w.standort, bemerkungen: w.bemerkungen,
    abschnitt_id: abschnittId,
    abschnitt_name: abschnittId !== null ? brd.abschnitte.find((a) => a.id === abschnittId)?.name ?? null : null,
    version: versionVon(o, w.st),
  };
}

export function objekte(stamm, einsatz, katKey) {
  if (katKey) kategorie(katKey);
  return stamm.objekte
    .filter((o) => (!katKey || o.kategorie_key === katKey) && imEinsatz(o, einsatz))
    .map((o) => objektAnsicht(o, einsatz))
    .sort((a, b) => a.bezeichnung.localeCompare(b.bezeichnung, "de", { sensitivity: "base", numeric: true }));
}

function bezeichnungFrei(stamm, katKey, bez, ausserId = null) {
  const k = bez.toLocaleLowerCase("de");
  if (stamm.objekte.some((o) => o.id !== ausserId && o.aktiv && o.kategorie_key === katKey && o.bezeichnung.toLocaleLowerCase("de") === k)) {
    throw new FachFehler(`Die Bezeichnung „${bez}“ ist bereits vergeben.`);
  }
}

export function statusWert(kat, v) {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "string" ? Number(v) : v;
  const erlaubt = STATUS_ERLAUBT[kat.key] || FAHRZEUGSTATUS.map((s) => s.wert);
  if (!erlaubt.includes(n)) throw new FachFehler(`${kat.name}: Zulässig sind nur Status ${erlaubt.join(", ")}.`);
  return n;
}

function staerkeWert(kat, v) {
  if (!kat.staerke) return null;
  if (v === null || v === undefined) return leereStaerke();
  if (typeof v !== "object") throw new FachFehler("Stärke: Ungültige Angabe.");
  const s = leereStaerke();
  for (const f of STAERKE_FUNKTIONEN) s[f.key] = v[f.key] === undefined || v[f.key] === null ? 0 : ganzzahl(v[f.key], `Stärke ${f.name}`);
  return s;
}

// Sollstärke (Stammdaten, optional): null = keine Sollstärke; sonst { b4, b3, b1 }. Auch „1/1/7“ als Text.
function sollWert(kat, v) {
  if (!kat.staerke || v === null || v === undefined || v === "") return null;
  if (typeof v === "string") {
    const t = v.trim().split("/").map((x) => x.trim());
    if (t.length < 3 || t.slice(0, 3).some((x) => !/^\d{1,3}$/.test(x))) throw new FachFehler("Sollstärke bitte als B IV / B III / B I angeben, z. B. 1/1/7.");
    v = { b4: Number(t[0]), b3: Number(t[1]), b1: Number(t[2]) };
  }
  if (typeof v !== "object") throw new FachFehler("Sollstärke: Ungültige Angabe.");
  return staerkeWert(kat, v);
}

function objektFelder(daten, kat) {
  if (!daten || typeof daten !== "object") throw new FachFehler("Ungültige Daten.");
  return {
    bezeichnung: text(daten.bezeichnung, "bezeichnung", true),
    funkrufname: kat.funkrufname ? text(daten.funkrufname, "funkrufname") : "",
    sollstaerke: sollWert(kat, daten.sollstaerke),
    status: daten.status === undefined ? START_STATUS : statusWert(kat, daten.status),
    staerke: staerkeWert(kat, daten.staerke),
    standort: text(daten.standort, "standort"),
    bemerkungen: text(daten.bemerkungen, "bemerkungen"),
  };
}

function einsatzwertSetzen(einsatz, o, werte) {
  const w = wirksam(o, einsatz);
  einsatz.stand.objekt_status[o.id] = {
    status: werte.status !== undefined ? werte.status : w.status,
    staerke: werte.staerke !== undefined ? werte.staerke : w.staerke,
    standort: werte.standort !== undefined ? werte.standort : w.standort,
    bemerkungen: werte.bemerkungen !== undefined ? werte.bemerkungen : w.bemerkungen,
    besatzung: w.st?.besatzung ?? null,          // ältere Angabe (Version 2) bleibt erhalten
    version: (w.st?.version || 0) + 1, am: jetzt(),
  };
}

// Verlässt ein Fahrzeug den Whiteboard-Status, wird seine Zuordnung aufgehoben (konsistent, protokolliert).
function zuordnungPruefen(stamm, einsatz, o, benutzer) {
  const brd = board(einsatz);
  const abschnittId = brd.zuordnung[o.id];
  if (abschnittId === undefined) return [];
  if (wirksamerStatus(o, einsatz) === STATUS_WHITEBOARD && o.aktiv) return [];
  delete brd.zuordnung[o.id];
  const a = brd.abschnitte.find((x) => x.id === abschnittId);
  return [boardEintrag(einsatz, `fahrzeug:${o.bezeichnung}`, "zuordnung_aufgehoben", a?.name ?? null, null, benutzer)];
}

/** Neuer Stammdatensatz (Bezeichnung, Funkrufname – gilt für alle Einsätze). Status/Stärke gelten nur in diesem Einsatz. */
export function objektAnlegen(stamm, einsatz, daten, benutzer) {
  benutzer = benutzerName(benutzer);
  offen(einsatz);
  const kat = kategorie(daten?.kategorie_key);
  if (kat.typ !== "einzeln") throw new FachFehler(`${kat.name} wird als Menge erfasst.`);
  const f = objektFelder(daten, kat);
  bezeichnungFrei(stamm, kat.key, f.bezeichnung);
  const o = { id: stamm.naechste_objekt_id, kategorie_key: kat.key, bezeichnung: f.bezeichnung, funkrufname: f.funkrufname,
    sollstaerke: f.sollstaerke, aktiv: true, version: 1, herkunft: "manuell" };
  stamm.naechste_objekt_id += 1;
  stamm.objekte.push(o);
  einsatzwertSetzen(einsatz, o, { status: f.status, staerke: f.staerke, standort: f.standort, bemerkungen: f.bemerkungen });
  delete einsatz.stand.leer_bestaetigt[kat.key];
  return { objekt: objektAnsicht(o, einsatz),
    eintraege: abschluss(einsatz, [katEintrag(einsatz, kat, `objekt:${f.bezeichnung}`, "angelegt", null, f, benutzer)]) };
}

export function objektAendern(stamm, einsatz, id, daten, benutzer) {
  benutzer = benutzerName(benutzer);
  offen(einsatz);
  const o = stamm.objekte.find((x) => x.id === id);
  if (!o) throw new NichtGefunden("Eintrag existiert nicht (mehr).");
  const kat = kategorie(o.kategorie_key);
  const vorherSt = einsatz.stand.objekt_status[o.id];
  if (daten?.version !== versionVon(o, vorherSt)) {
    throw new Konflikt("Der Eintrag wurde zwischenzeitlich geändert. Bitte aktuelle Daten prüfen.", objektAnsicht(o, einsatz));
  }
  const f = objektFelder(daten, kat);
  if (daten.sollstaerke === undefined) f.sollstaerke = o.sollstaerke ?? null;   // nicht übergeben = unverändert
  bezeichnungFrei(stamm, kat.key, f.bezeichnung, id);
  const vorher = objektAnsicht(o, einsatz);
  const diffAlt = {};
  const diffNeu = {};
  const gleich = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  for (const k of Object.keys(f)) if (!gleich(vorher[k], f[k])) { diffAlt[k] = vorher[k]; diffNeu[k] = f[k]; }
  if (!Object.keys(diffAlt).length) return { objekt: vorher, eintraege: [] };
  // Stammdaten
  if (f.bezeichnung !== o.bezeichnung || f.funkrufname !== (o.funkrufname || "") || !gleich(f.sollstaerke, o.sollstaerke ?? null)) {
    o.bezeichnung = f.bezeichnung; o.funkrufname = f.funkrufname; o.sollstaerke = f.sollstaerke; o.version += 1;
  }
  // Einsatzwerte
  if (["status", "staerke", "standort", "bemerkungen"].some((k) => k in diffAlt)) {
    einsatzwertSetzen(einsatz, o, { status: f.status, staerke: f.staerke, standort: f.standort, bemerkungen: f.bemerkungen });
  }
  const aktion = Object.keys(diffAlt).length === 1 && "status" in diffAlt ? "status" : "geaendert";
  const eintraege = [katEintrag(einsatz, kat, `objekt:${vorher.bezeichnung}`, aktion, diffAlt, diffNeu, benutzer),
    ...zuordnungPruefen(stamm, einsatz, o, benutzer)];
  return { objekt: objektAnsicht(o, einsatz), eintraege: abschluss(einsatz, eintraege) };
}

/** Status per Auswahlleiste. Andere Angaben bleiben erhalten. */
export function objektStatusSetzen(stamm, einsatz, id, status, benutzer) {
  benutzer = benutzerName(benutzer);
  offen(einsatz);
  const o = stamm.objekte.find((x) => x.id === id);
  if (!o) throw new NichtGefunden("Eintrag existiert nicht (mehr).");
  const kat = kategorie(o.kategorie_key);
  status = statusWert(kat, status);
  const alt = wirksamerStatus(o, einsatz);
  if (alt === status) return [];
  einsatzwertSetzen(einsatz, o, { status });
  delete einsatz.stand.leer_bestaetigt[kat.key];
  return abschluss(einsatz, [katEintrag(einsatz, kat, `objekt:${o.bezeichnung}`, "status", { status: alt }, { status }, benutzer),
    ...zuordnungPruefen(stamm, einsatz, o, benutzer)]);
}

/** Stärke ändern: { funktion: "b4"|"b3"|"b1", delta: ±1 } oder { staerke: { b4, b3, b1 } }. */
export function objektStaerkeSetzen(stamm, einsatz, id, aenderung, benutzer) {
  benutzer = benutzerName(benutzer);
  offen(einsatz);
  const o = stamm.objekte.find((x) => x.id === id);
  if (!o) throw new NichtGefunden("Eintrag existiert nicht (mehr).");
  const kat = kategorie(o.kategorie_key);
  if (!kat.staerke) throw new FachFehler(`${kat.name} haben keine Stärke.`);
  const alt = wirksam(o, einsatz).staerke;
  let neu;
  if (aenderung?.staerke) neu = staerkeWert(kat, aenderung.staerke);
  else {
    const f = STAERKE_FUNKTIONEN.find((x) => x.key === aenderung?.funktion);
    if (!f || (aenderung.delta !== 1 && aenderung.delta !== -1)) throw new FachFehler("Ungültige Änderung der Stärke.");
    neu = { ...alt, [f.key]: alt[f.key] + aenderung.delta };
    if (neu[f.key] < 0) throw new FachFehler("Weniger als 0 ist nicht möglich.");
    if (neu[f.key] > 999) throw new FachFehler("Wert ist unplausibel hoch.");
  }
  if (JSON.stringify(alt) === JSON.stringify(neu)) return [];
  einsatzwertSetzen(einsatz, o, { staerke: neu });
  return abschluss(einsatz, [katEintrag(einsatz, kat, `objekt:${o.bezeichnung}`, "geaendert", { staerke: alt }, { staerke: neu }, benutzer)]);
}

/**
 * Entfernt einen Eintrag aus der Liste (künftige Einsätze) und aus diesem Einsatz.
 * Beendete Einsätze behalten ihre Angaben – der Eintrag wird nur ausgemustert, nie gelöscht.
 */
export function objektAusmustern(stamm, einsatz, id, version, benutzer) {
  benutzer = benutzerName(benutzer);
  offen(einsatz);
  const o = stamm.objekte.find((x) => x.id === id);
  if (!o) throw new NichtGefunden("Eintrag existiert nicht (mehr).");
  const st = einsatz.stand.objekt_status[o.id];
  if (version !== versionVon(o, st)) throw new Konflikt("Der Eintrag wurde zwischenzeitlich geändert. Bitte erneut prüfen.", objektAnsicht(o, einsatz));
  const vorher = objektAnsicht(o, einsatz);
  o.aktiv = false;
  o.version += 1;
  delete einsatz.stand.objekt_status[o.id];
  const { bezeichnung, funkrufname, status, staerke, standort, bemerkungen } = vorher;
  return abschluss(einsatz, [
    ...zuordnungPruefen(stamm, einsatz, o, benutzer),
    katEintrag(einsatz, kategorie(o.kategorie_key), `objekt:${bezeichnung}`, "geloescht",
      { bezeichnung, funkrufname, status, staerke, standort, bemerkungen }, null, benutzer),
  ]);
}

// ---- Atemschutz: Positionen mit Bezeichnung und Stückzahl -----------------
function positionsKat(katKey) {
  const kat = kategorie(katKey);
  if (kat.typ !== "positionen") throw new FachFehler(`${kat.name} hat keine Positionsliste.`);
  return kat;
}
const positionen = (einsatz, katKey) => ((einsatz.stand.positionen ||= {})[katKey] ||= []);

export function positionAnlegen(einsatz, katKey, daten, benutzer) {
  benutzer = benutzerName(benutzer);
  offen(einsatz);
  const kat = positionsKat(katKey);
  const bezeichnung = text(daten?.bezeichnung, "bezeichnung", true);
  const stueck = ganzzahl(daten?.stueck ?? 0, "Stückzahl");
  const liste = positionen(einsatz, katKey);
  if (liste.some((p) => p.bezeichnung.toLocaleLowerCase("de") === bezeichnung.toLocaleLowerCase("de"))) {
    throw new FachFehler(`„${bezeichnung}“ ist bereits vorhanden.`);
  }
  einsatz.stand.naechste_position_id ||= 1;
  liste.push({ id: einsatz.stand.naechste_position_id++, bezeichnung, stueck });
  return abschluss(einsatz, [katEintrag(einsatz, kat, `position:${bezeichnung}`, "angelegt", null, stueck, benutzer)]);
}

export function positionAendern(einsatz, katKey, id, daten, benutzer) {
  benutzer = benutzerName(benutzer);
  offen(einsatz);
  const kat = positionsKat(katKey);
  const liste = positionen(einsatz, katKey);
  const p = liste.find((x) => x.id === id);
  if (!p) throw new NichtGefunden("Position existiert nicht (mehr).");
  const eintraege = [];
  if (daten.bezeichnung !== undefined) {
    const b = text(daten.bezeichnung, "bezeichnung", true);
    if (liste.some((x) => x.id !== id && x.bezeichnung.toLocaleLowerCase("de") === b.toLocaleLowerCase("de"))) throw new FachFehler(`„${b}“ ist bereits vorhanden.`);
    if (b !== p.bezeichnung) { eintraege.push(katEintrag(einsatz, kat, `position:${p.bezeichnung}`, "geaendert", { bezeichnung: p.bezeichnung }, { bezeichnung: b }, benutzer)); p.bezeichnung = b; }
  }
  let neu = p.stueck;
  if (daten.delta === 1 || daten.delta === -1) neu = p.stueck + daten.delta;
  else if (daten.stueck !== undefined) neu = ganzzahl(daten.stueck, "Stückzahl");
  if (neu < 0) throw new FachFehler("Weniger als 0 ist nicht möglich.");
  if (neu > MAX_MENGE) throw new FachFehler("Wert ist unplausibel hoch.");
  if (neu !== p.stueck) { eintraege.push(katEintrag(einsatz, kat, `position:${p.bezeichnung}`, "geaendert", p.stueck, neu, benutzer)); p.stueck = neu; }
  return abschluss(einsatz, eintraege);
}

export function positionLoeschen(einsatz, katKey, id, benutzer) {
  benutzer = benutzerName(benutzer);
  offen(einsatz);
  const kat = positionsKat(katKey);
  const liste = positionen(einsatz, katKey);
  const p = liste.find((x) => x.id === id);
  if (!p) throw new NichtGefunden("Position existiert nicht (mehr).");
  einsatz.stand.positionen[katKey] = liste.filter((x) => x !== p);
  return abschluss(einsatz, [katEintrag(einsatz, kat, `position:${p.bezeichnung}`, "geloescht", p.stueck, null, benutzer)]);
}

export function positionenLesen(einsatz, katKey) {
  positionsKat(katKey);
  return structuredClone((einsatz.stand.positionen || {})[katKey] || []);
}

// ---- Einsatzabschnitte (Whiteboard) --------------------------------------
const ELEMENTARTEN = { abschnitt: "abschnitte", text: "texte", linie: "linien" };

function element(brd, art, id) {
  const liste = brd[ELEMENTARTEN[art]];
  if (!liste) throw new FachFehler("Unbekannte Elementart.");
  const e = liste.find((x) => x.id === id);
  if (!e) throw new NichtGefunden("Element existiert nicht (mehr).");
  return e;
}

function farbe(v) {
  if (v === undefined || v === null) return "weiss";
  if (!LINIENFARBEN.some((f) => f.key === v)) throw new FachFehler("Ungültige Farbe.");
  return v;
}

/** Daten für das Whiteboard: Elemente + Fahrzeuge mit Status 4 und ihre Zuordnung. */
export function boardDaten(stamm, einsatz) {
  const brd = board(einsatz);
  const fahrzeuge = objekte(stamm, einsatz, "fahrzeuge")
    .filter((o) => o.status === STATUS_WHITEBOARD && o.aktiv)
    .map((o) => ({ id: o.id, bezeichnung: o.bezeichnung, funkrufname: o.funkrufname, staerke: o.staerke, abschnitt_id: o.abschnitt_id }));
  return { board: structuredClone(brd), fahrzeuge, status_whiteboard: STATUS_WHITEBOARD };
}

/**
 * Alle Änderungen am Whiteboard. Verschieben und Ansicht werden nicht protokolliert
 * (reine Anordnung), alles Inhaltliche schon.
 */
export function boardAktion(stamm, einsatz, a, benutzer) {
  benutzer = benutzerName(benutzer);
  offen(einsatz);
  if (!a || typeof a !== "object") throw new FachFehler("Ungültige Aktion.");
  const brd = board(einsatz);
  const neueId = () => brd.naechste_id++;
  const log = (...r) => abschluss(einsatz, [boardEintrag(einsatz, ...r, benutzer)]);

  switch (a.typ) {
    case "abschnitt_neu": {
      const art = ABSCHNITTSARTEN.find((x) => x.key === a.art);
      if (!art) throw new FachFehler("Bitte eine Abschnittsart wählen.");
      const name = text(a.name, "name", true);
      const fuehrungskraft = text(a.fuehrungskraft ?? "", "fuehrungskraft");
      const e = { id: neueId(), art: art.key, name, fuehrungskraft, x: koordinate(a.x), y: koordinate(a.y) };
      brd.abschnitte.push(e);
      etbAnhaengen(einsatz, { art: "information", text: `${art.name} gebildet: ${name}${fuehrungskraft ? `, Führungskraft: ${fuehrungskraft}` : ""}.` }, benutzer, true);
      return log(`abschnitt:${name}`, "angelegt", null, { art: art.name, name, ...(fuehrungskraft ? { fuehrungskraft } : {}) });
    }
    case "abschnitt_aendern": {
      const e = element(brd, "abschnitt", a.id);
      const name = text(a.name, "name", true);
      const art = a.art !== undefined ? ABSCHNITTSARTEN.find((x) => x.key === a.art) : ABSCHNITTSARTEN.find((x) => x.key === e.art);
      if (!art) throw new FachFehler("Ungültige Abschnittsart.");
      const fk = a.fuehrungskraft !== undefined ? text(a.fuehrungskraft, "fuehrungskraft") : (e.fuehrungskraft || "");
      const fkAlt = e.fuehrungskraft || "";
      if (name === e.name && art.key === e.art && fk === fkAlt) return [];
      const alt = {}, neu = {};
      if (name !== e.name) { alt.name = e.name; neu.name = name; }
      if (art.key !== e.art) { alt.art = ABSCHNITTSARTEN.find((x) => x.key === e.art)?.name; neu.art = art.name; }
      if (fk !== fkAlt) { alt.fuehrungskraft = fkAlt || null; neu.fuehrungskraft = fk || null; }
      const ziel = `abschnitt:${e.name}`;
      if (fk !== fkAlt) etbAnhaengen(einsatz, { art: "information", text: `${name}: Führungskraft ${fk ? `jetzt ${fk}` : "ausgetragen"}${fkAlt ? ` (bisher ${fkAlt})` : ""}.` }, benutzer, true);
      e.name = name;
      e.art = art.key;
      e.fuehrungskraft = fk;
      return log(ziel, "geaendert", alt, neu);
    }
    case "verschieben": {
      const e = element(brd, a.art, a.id);
      if (a.art === "linie") throw new FachFehler("Linien werden über ihre Endpunkte verschoben.");
      e.x = koordinate(a.x);
      e.y = koordinate(a.y);
      return [];
    }
    case "loeschen": {
      const e = element(brd, a.art, a.id);
      brd[ELEMENTARTEN[a.art]] = brd[ELEMENTARTEN[a.art]].filter((x) => x !== e);
      // Verbindungen zu diesem Element entfernen
      if (a.art !== "linie") brd.linien = brd.linien.filter((l) => !(l.art === "verbindung" && [l.von, l.nach].some((p) => p.art === a.art && p.id === a.id)));
      const eintraege = [];
      if (a.art === "abschnitt") {
        for (const [oid, aid] of Object.entries(brd.zuordnung)) {
          if (aid === e.id) {
            delete brd.zuordnung[oid];
            const o = stamm.objekte.find((x) => x.id === Number(oid));
            eintraege.push(boardEintrag(einsatz, `fahrzeug:${o?.bezeichnung ?? oid}`, "zuordnung_aufgehoben", e.name, null, benutzer));
          }
        }
        eintraege.push(boardEintrag(einsatz, `abschnitt:${e.name}`, "geloescht", { name: e.name }, null, benutzer));
        etbAnhaengen(einsatz, { art: "information", text: `${ABSCHNITTSARTEN.find((x) => x.key === e.art)?.name || "Abschnitt"} aufgelöst: ${e.name}.` }, benutzer, true);
      } else if (a.art === "text") eintraege.push(boardEintrag(einsatz, "text", "geloescht", e.text, null, benutzer));
      else eintraege.push(boardEintrag(einsatz, "linie", "geloescht", null, null, benutzer));
      return abschluss(einsatz, eintraege);
    }
    case "zuordnen": {
      const o = stamm.objekte.find((x) => x.id === a.objekt_id && x.aktiv);
      if (!o || o.kategorie_key !== "fahrzeuge") throw new NichtGefunden("Fahrzeug existiert nicht.");
      if (wirksamerStatus(o, einsatz) !== STATUS_WHITEBOARD) {
        throw new FachFehler(`${o.bezeichnung} hat nicht ${fahrzeugstatusText(STATUS_WHITEBOARD, true)} und kann keinem Abschnitt zugeordnet werden.`);
      }
      const altId = brd.zuordnung[o.id] ?? null;
      const neuId = a.abschnitt_id ?? null;
      const altA = altId !== null ? brd.abschnitte.find((x) => x.id === altId) : null;
      const neuA = neuId !== null ? element(brd, "abschnitt", neuId) : null;
      if (altId === neuId) return [];
      // Ein Fahrzeug ist immer höchstens EINEM Abschnitt zugeordnet (eine Zuordnung je Fahrzeug).
      if (neuId === null) delete brd.zuordnung[o.id];
      else brd.zuordnung[o.id] = neuId;
      return log(`fahrzeug:${o.bezeichnung}`, neuId === null ? "zuordnung_aufgehoben" : "zugeordnet", altA?.name ?? null, neuA?.name ?? null);
    }
    case "text_neu": {
      const t = text(a.text, "text", true);
      brd.texte.push({ id: neueId(), text: t, x: koordinate(a.x), y: koordinate(a.y) });
      return log("text", "angelegt", null, t);
    }
    case "text_aendern": {
      const e = element(brd, "text", a.id);
      const t = text(a.text, "text", true);
      if (t === e.text) return [];
      const alt = e.text;
      e.text = t;
      return log("text", "geaendert", alt, t);
    }
    case "linie_neu": {
      const stil = a.stil ?? "fuehrung";
      if (!LINIENSTILE.some((s) => s.key === stil)) throw new FachFehler("Ungültige Linienart.");
      const f = farbe(a.farbe);
      if (a.art === "verbindung") {
        const pruefen = (p) => {
          if (!p || !["abschnitt", "text"].includes(p.art)) throw new FachFehler("Ungültiger Verbindungspunkt.");
          element(brd, p.art, p.id);
          return { art: p.art, id: p.id };
        };
        const von = pruefen(a.von);
        const nach = pruefen(a.nach);
        if (von.art === nach.art && von.id === nach.id) throw new FachFehler("Bitte zwei verschiedene Elemente verbinden.");
        const form = a.form ?? "gerade";
        if (!LINIENFORMEN.some((x) => x.key === form)) throw new FachFehler("Ungültiger Linienverlauf.");
        brd.linien.push({ id: neueId(), art: "verbindung", von, nach, stil, farbe: f, form });
        return log("verbindung", "angelegt", null, null);
      }
      if (a.art === "frei") {
        if (!Array.isArray(a.punkte) || a.punkte.length < 2 || a.punkte.length > 2000) throw new FachFehler("Ungültige Linie.");
        const punkte = a.punkte.map((p) => [koordinate(p?.[0]), koordinate(p?.[1])]);
        brd.linien.push({ id: neueId(), art: "frei", punkte, stil, farbe: f });
        return log("linie", "angelegt", null, null);
      }
      throw new FachFehler("Ungültige Linienart.");
    }
    case "linie_aendern": {
      const e = element(brd, "linie", a.id);
      if (a.stil !== undefined) {
        if (!LINIENSTILE.some((s) => s.key === a.stil)) throw new FachFehler("Ungültige Linienart.");
        e.stil = a.stil;
      }
      if (a.farbe !== undefined) e.farbe = farbe(a.farbe);
      if (a.form !== undefined) {
        if (e.art !== "verbindung" || !LINIENFORMEN.some((x) => x.key === a.form)) throw new FachFehler("Ungültiger Linienverlauf.");
        e.form = a.form;
      }
      return [];
    }
    case "anordnen": {
      // Mehrere Abschnitte auf einmal neu ausrichten (reine Anordnung, wie Verschieben nicht protokolliert)
      if (!Array.isArray(a.positionen) || a.positionen.length > 500) throw new FachFehler("Ungültige Anordnung.");
      const neu = a.positionen.map((p) => ({ e: element(brd, "abschnitt", p?.id), x: koordinate(p?.x), y: koordinate(p?.y) }));
      for (const p of neu) { p.e.x = p.x; p.e.y = p.y; }
      return [];
    }
    case "ansicht": {
      const z = Number(a.zoom);
      if (!Number.isFinite(z) || z < 0.1 || z > 5) throw new FachFehler("Ungültige Ansicht.");
      brd.ansicht = { x: koordinate(a.x), y: koordinate(a.y), zoom: Math.round(z * 1000) / 1000 };
      return [];
    }
    default:
      throw new FachFehler("Unbekannte Aktion.");
  }
}

// ---- VORBEREITET: Bereitstellungsräume (Liste folgt) ----------------------
/** Prüft einen Bereitstellungsraum. Wird genutzt, sobald die Liste ergänzt wird. */
export function bereitstellungsraumPruefen(d) {
  if (!d || typeof d !== "object") throw new FachFehler("Ungültige Daten.");
  const status = d.status ?? "verfuegbar";
  if (!BEREITSTELLUNGSRAUM_STATUS.some((s) => s.key === status)) throw new FachFehler("Ungültiger Status.");
  return {
    bezeichnung: text(d.bezeichnung, "bezeichnung", true),
    standort: text(d.standort, "standort"),
    groesse: text(d.groesse, "groesse"),
    kapazitaet_loeschzuege: d.kapazitaet_loeschzuege === null || d.kapazitaet_loeschzuege === undefined || d.kapazitaet_loeschzuege === ""
      ? null : ganzzahl(d.kapazitaet_loeschzuege, "Kapazität (Löschzüge)"),
    status,
  };
}
