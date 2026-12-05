// Umstellung gespeicherter Daten auf das aktuelle Schema.
// Werte, die sich nicht eindeutig übertragen lassen, werden NICHT still gelöscht,
// sondern mit ihrem alten Wert im Protokoll dokumentiert (Aktion "verworfen").

import { leeresEtb, standardMeldestellen, START_STATUS, STATUS_ERLAUBT, initialeObjekte, leereStaerke, leeresBoard } from "./struktur.js";

const jetzt = () => new Date().toISOString().replace(/\.\d{3}Z$/, "+00:00");

// Schema 2 → 3: neue Einsatzmittel-Struktur, Fahrzeugstatus 1–9, Whiteboard
const ALT_STATUSNAME = { einsatzbereit: "Einsatzbereit", im_einsatz: "Im Einsatz", in_aufbereitung: "In Aufbereitung",
  defekt: "Defekt / gesperrt", auf_wache: "Auf Wache", alarmierbar: "Alarmierbar", angefordert: "Bereits angefordert" };
const ENTFAELLT = { kraftstoff_diesel: "Kraftstoff Diesel", kraftstoff_super: "Kraftstoff Super", kraftstoff_motomix: "Kraftstoff MotoMix",
  schlaeuche: "Schläuche und Armaturen", verpflegung: "Verpflegung" };
const BEREICH = { verpflegung: "versorgung" };

export function migriereV2zuV3(stamm, einsaetze) {
  const eintraege = [];
  const zeit = jetzt();
  const verworfen = (einsatz, bereich, katKey, ziel, alt) => eintraege.push({
    einsatz_id: einsatz ? einsatz.id : null, zeitpunkt: zeit, bereich, kategorie_key: katKey, ziel, aktion: "verworfen",
    alter_wert: alt === null || alt === undefined ? null : typeof alt === "string" ? alt : JSON.stringify(alt),
    neuer_wert: null, benutzer: null, quelle: "migration 3" });

  // Fahrzeugliste: Kennung und Bezeichnung zu einer Bezeichnung zusammenführen
  const vergeben = new Set();
  for (const o of stamm.objekte || []) {
    let bez = String(o.kennung || "").trim();
    const zusatz = String(o.bezeichnung || "").trim();
    if (zusatz && zusatz !== bez) bez = bez ? `${bez} (${zusatz})` : zusatz;
    bez = (bez || `Eintrag ${o.id}`).slice(0, 60);
    if (o.aktiv) {
      let kandidat = bez;
      for (let n = 2; vergeben.has(kandidat.toLocaleLowerCase("de")); n++) kandidat = `${bez.slice(0, 55)} ${n}`;
      bez = kandidat;
      vergeben.add(bez.toLocaleLowerCase("de"));
    }
    o.bezeichnung = bez;
    delete o.kennung;
  }
  stamm.bereitstellungsraeume ||= [];
  stamm.schema = 3;

  for (const e of einsaetze) {
    const st = e.stand;
    // Alter Fahrzeugstatus (Einsatzbereit …) lässt sich nicht auf 1–9 abbilden
    for (const [id, alt] of Object.entries(st.objekt_status || {})) {
      const o = stamm.objekte.find((x) => x.id === Number(id));
      if (alt.status_key) verworfen(e, "einsatzmittel", o?.kategorie_key || "fahrzeuge", `objekt:${o?.bezeichnung ?? id}`,
        { status: ALT_STATUSNAME[alt.status_key] || alt.status_key });
      st.objekt_status[id] = { status: null, besatzung: null, standort: alt.standort || "", bemerkungen: alt.bemerkungen || "",
        version: (alt.version || 0) + 1, am: zeit };
    }
    for (const [katKey, name] of Object.entries(ENTFAELLT)) {
      for (const [feld, w] of Object.entries(st.bestand?.[katKey] || {})) {
        verworfen(e, BEREICH[katKey] || "einsatzmittel", katKey, `menge:${feld}`, `${name} · ${ALT_STATUSNAME[feld] || feld}: ${w.menge}`);
      }
      if (st.bestand) delete st.bestand[katKey];
      if (st.leer_bestaetigt) delete st.leer_bestaetigt[katKey];
    }
    st.board ||= leeresBoard();
  }
  return eintraege;
}

// Schema 3 → 4: Funkrufname, Stärke und Grundwerte in den Stammdaten, initiale Stammdatensätze,
// Abrollbehälter nur Status 1–4 und 6, Atemschutz als Positionsliste.
export function migriereV3zuV4(stamm, einsaetze) {
  const eintraege = [];
  const zeit = jetzt();
  const verworfen = (einsatz, katKey, ziel, alt) => eintraege.push({
    einsatz_id: einsatz.id, zeitpunkt: zeit, bereich: "einsatzmittel", kategorie_key: katKey, ziel, aktion: "verworfen",
    alter_wert: typeof alt === "string" ? alt : JSON.stringify(alt), neuer_wert: null, benutzer: null, quelle: "migration 4" });

  for (const o of stamm.objekte || []) {
    o.funkrufname ??= "";
    o.herkunft ??= "manuell";
  }
  // Initiale Stammdatensätze ergänzen, sofern noch nicht vorhanden
  for (const neu of initialeObjekte(stamm.naechste_objekt_id)) {
    const da = stamm.objekte.some((o) => o.aktiv && o.kategorie_key === neu.kategorie_key
      && o.bezeichnung.toLocaleLowerCase("de") === neu.bezeichnung.toLocaleLowerCase("de"));
    if (da) continue;
    neu.id = stamm.naechste_objekt_id++;
    stamm.objekte.push(neu);
  }
  stamm.schema = 4;

  const STATUSNAME = { einsatzbereit: "Einsatzbereit", im_einsatz: "Im Einsatz", in_aufbereitung: "In Aufbereitung", defekt: "Defekt / gesperrt" };
  for (const e of einsaetze) {
    const st = e.stand;
    for (const [id, w] of Object.entries(st.objekt_status || {})) {
      w.staerke ??= null;
      const o = stamm.objekte.find((x) => x.id === Number(id));
      if (o?.kategorie_key === "abrollbehaelter" && w.status !== null && !STATUS_ERLAUBT.abrollbehaelter.includes(w.status)) {
        verworfen(e, "abrollbehaelter", `objekt:${o.bezeichnung}`, { status: w.status });
        w.status = null;
      }
    }
    // Beendete Einsätze: Einträge ohne Angaben bleiben unsichtbar (wie bisher)
    st.positionen ||= {};
    st.naechste_position_id ||= 1;
    for (const [katKey, name] of [["pressluftatmer", "Pressluftatmer"], ["masken", "Masken"]]) {
      const b = st.bestand?.[katKey];
      if (!b) continue;
      const werte = Object.entries(b);
      if (werte.length) {
        const summe = werte.reduce((a, [, v]) => a + (v.menge || 0), 0);
        st.positionen[katKey] = [{ id: st.naechste_position_id++, bezeichnung: name, stueck: summe }];
        verworfen(e, katKey, "aufteilung", `${name} nach Status: ${werte.map(([k, v]) => `${STATUSNAME[k] || k} ${v.menge}`).join(", ")} → übernommen als Gesamtstückzahl ${summe}`);
      }
      delete st.bestand[katKey];
    }
  }
  return eintraege;
}

// Schema 4 → 5: Stärke je Fahrzeug als Anzahl B IV / B III / B I (statt Auswahl B4/B3/B1).
// Stammdaten enthalten nur noch Bezeichnung und Funkrufname; Status und Stärke stehen je Einsatz.
export function migriereV4zuV5(stamm, einsaetze) {
  const eintraege = [];
  const zeit = jetzt();
  const verworfen = (einsatz, o, alt) => eintraege.push({
    einsatz_id: einsatz.id, zeitpunkt: zeit, bereich: "einsatzmittel", kategorie_key: o.kategorie_key, ziel: `objekt:${o.bezeichnung}`,
    aktion: "verworfen", alter_wert: JSON.stringify(alt), neuer_wert: null, benutzer: null, quelle: "migration 5" });
  const aktiv = (stamm.objekte || []).filter((o) => o.aktiv);
  for (const e of einsaetze) {
    const st = e.stand;
    st.objekt_status ||= {};
    // Laufende Einsätze: bisherige Grundwerte aus den Stammdaten als Einsatzwerte festhalten
    if (e.status === "laufend") {
      for (const o of aktiv) {
        if (st.objekt_status[o.id] || (o.status == null && o.staerke == null)) continue;
        st.objekt_status[o.id] = { status: o.status ?? START_STATUS, staerke: null, standort: "", bemerkungen: "", version: 1, am: zeit };
        if (o.staerke) verworfen(e, o, { staerke: o.staerke });
      }
    }
    for (const [id, w] of Object.entries(st.objekt_status)) {
      const o = stamm.objekte.find((x) => x.id === Number(id));
      if (typeof w.staerke === "string") { if (o) verworfen(e, o, { staerke: w.staerke }); w.staerke = null; }
      if (o?.kategorie_key === "fahrzeuge" && !w.staerke) w.staerke = leereStaerke();
    }
  }
  for (const o of stamm.objekte || []) { delete o.status; delete o.staerke; }
  stamm.schema = 5;
  return eintraege;
}

/**
 * Schema 5 → 6: Taktische Zeichen auf dem Whiteboard entfallen. Jedes Zeichen (und jede Verbindungslinie daran)
 * wird als „verworfen“ protokolliert. Abschnitte erhalten das Feld „Führungskraft“ (leer).
 */
const ZEICHEN_NAMEN = { fahrzeug: "Fahrzeug", loeschfahrzeug: "Löschfahrzeug", hubrettung: "Hubrettungsfahrzeug", wechsellader: "Wechsellader / AB",
  einsatzleitung: "Einsatzleitung", einsatzzentrale: "Einsatzzentrale", stab: "Stab", abschnittsleitung: "Abschnittsleitung",
  trupp: "Trupp", staffel: "Staffel", gruppe: "Gruppe", zug: "Zug", verband: "Verband", gefahr: "Gefahrenstelle",
  sammelplatz: "Sammelplatz", wasser: "Wasserentnahme" };

export function migriereV5zuV6(stamm, einsaetze) {
  const eintraege = [];
  const zeit = jetzt();
  for (const e of einsaetze) {
    const b = e.stand?.board;
    if (!b) continue;
    for (const sy of b.symbole || []) {
      eintraege.push({ einsatz_id: e.id, zeitpunkt: zeit, bereich: "einsatzabschnitte", kategorie_key: "einsatzabschnitte",
        ziel: "taktisches_zeichen", aktion: "verworfen", alter_wert: JSON.stringify({ zeichen: ZEICHEN_NAMEN[sy.symbol] || sy.symbol, ...(sy.label ? { beschriftung: sy.label } : {}) }),
        neuer_wert: null, benutzer: null, quelle: "migration 6" });
    }
    const vorher = (b.linien || []).length;
    b.linien = (b.linien || []).filter((l) => !(l.art === "verbindung" && [l.von, l.nach].some((x) => x?.art === "symbol")));
    if (b.linien.length < vorher) {
      eintraege.push({ einsatz_id: e.id, zeitpunkt: zeit, bereich: "einsatzabschnitte", kategorie_key: "einsatzabschnitte",
        ziel: "linie", aktion: "verworfen", alter_wert: JSON.stringify({ verbindungen: `${vorher - b.linien.length} zu taktischen Zeichen` }),
        neuer_wert: null, benutzer: null, quelle: "migration 6" });
    }
    delete b.symbole;
    for (const a of b.abschnitte || []) if (typeof a.fuehrungskraft !== "string") a.fuehrungskraft = "";
  }
  stamm.schema = 6;
  return eintraege;
}

/**
 * Schema 6 → 7: Einsatztagebuch und Meldeliste. Laufende Einsätze erhalten ein leeres ETB und die
 * Standard-Meldeliste; beendete ein leeres ETB ohne Meldeliste (dort wurde nichts dokumentiert –
 * eine leere Liste „nicht informiert“ würde Falsches suggerieren).
 */
export function migriereV6zuV7(stamm, einsaetze) {
  for (const e of einsaetze) {
    e.stand.etb ||= leeresEtb();
    e.stand.meldestellen ||= e.status === "laufend" ? standardMeldestellen() : { liste: [], naechste_id: 1 };
  }
  stamm.schema = 7;
  return [];
}

/**
 * Schema 7 → 8: Der Kräfte-Block bildet nur noch die Nachalarmierung ab (nachalarmiert, auf Anmarsch,
 * Reserve auf Wache). Werte der entfallenen Spalte „Im Einsatz“ werden als „verworfen“ protokolliert –
 * Kräfte im Einsatz zählen künftig über die Stärke ihrer Fahrzeuge. Neu: Einsatzzentrale, FACT24, Sollstärke.
 */
export function migriereV7zuV8(stamm, einsaetze) {
  const eintraege = [];
  const zeit = jetzt();
  for (const e of einsaetze) {
    for (const k of ["kraefte_b4", "kraefte_b3", "kraefte_b1"]) {
      const b = e.stand?.bestand?.[k];
      if (!b || !b.im_einsatz) continue;
      eintraege.push({ einsatz_id: e.id, zeitpunkt: zeit, bereich: "kraefte", kategorie_key: k, ziel: "menge:im_einsatz",
        aktion: "verworfen", alter_wert: JSON.stringify(b.im_einsatz.menge ?? null), neuer_wert: null, benutzer: null, quelle: "migration 8" });
      delete b.im_einsatz;
    }
    e.stand.einsatzzentrale ||= { b4: 0, b3: 0, b1: 0 };
    e.stand.fact24 ||= [];
  }
  for (const o of stamm.objekte || []) if (o.sollstaerke === undefined) o.sollstaerke = null;
  stamm.schema = 8;
  return eintraege;
}

/**
 * Schema 8 → 9: Rolle (Supervisor EZ / Lagedienstführer), Funktion und Verlauf der Führung.
 * Bisherige Bearbeiter erhalten KEINE erfundene Rolle oder Funktion (Rolle nicht angegeben).
 */
export function migriereV8zuV9(stamm, einsaetze) {
  for (const e of einsaetze) {
    if (e.bearbeiter_rolle === undefined) e.bearbeiter_rolle = null;
    if (e.bearbeiter_funktion === undefined) e.bearbeiter_funktion = null;
    if (!Array.isArray(e.fuehrung)) {
      e.fuehrung = e.bearbeiter ? [{ name: e.bearbeiter, rolle: null, funktion: null, von: e.beginn, bis: e.status === "beendet" ? e.ende : null }] : [];
    }
  }
  stamm.schema = 9;
  return [];
}

/**
 * Schema 9 → 10: Kräfte ab „Reserve auf Wache“ werden namentlich geführt (Abrechnung), NotSan getrennt.
 * Vorhandene Zahlen in Reserve / Eingesetzt / Ruhezeit werden zu Einträgen „ohne Namen“ mit unbekannter
 * Ankunftszeit – nichts geht verloren, nichts wird erfunden. Jede Umwandlung steht im Protokoll.
 */
export function migriereV9zuV10(stamm, einsaetze) {
  const eintraege = [];
  const zeit = jetzt();
  const ORT = { auf_wache: "reserve", eingesetzt: "ohne", in_ruhe: "ruhe" };
  for (const e of einsaetze) {
    e.stand ||= {};
    const pl = (e.stand.personal ||= { liste: [], naechste_id: 1 });
    const ruhe = Array.isArray(e.stand.ruhe) ? structuredClone(e.stand.ruhe) : [];
    for (const f of ["b4", "b3", "b1"]) {
      const b = e.stand.bestand?.[`kraefte_${f}`];
      if (!b) continue;
      for (const [status, art] of Object.entries(ORT)) {
        const n = b[status]?.menge || 0;
        if (b[status]) delete b[status];
        if (!n) continue;
        for (let i = 0; i < n; i++) {
          let seit = zeit;
          if (art === "ruhe") { const g = ruhe.find((x) => (x[f] || 0) > 0); if (g) { g[f] -= 1; seit = g.zeit; } }
          const beendet = e.status === "beendet";
          pl.liste.push({ id: pl.naechste_id++, name: "ohne Namen", pnr: "", funktion: f, an: null,
            ab: beendet ? (e.ende || zeit) : null, ort: beendet ? { art: "weg", objekt_id: null, seit: e.ende || zeit } : { art, objekt_id: null, seit },
            zeit_unbekannt: true });
        }
        eintraege.push({ einsatz_id: e.id, zeitpunkt: zeit, bereich: "kraefte", kategorie_key: `kraefte_${f}`, ziel: `menge:${status}`,
          aktion: "umgewandelt", alter_wert: JSON.stringify(n), neuer_wert: `${n} × „ohne Namen“ (Ankunft unbekannt)`, benutzer: null, quelle: "migration 10" });
      }
    }
    delete e.stand.ruhe;
    e.stand.einsatzzentrale = { b4: 0, b3: 0, b1: 0, ns: 0, ...(e.stand.einsatzzentrale || {}) };
    if (e.els_nummer === undefined) e.els_nummer = null;
  }
  stamm.schema = 10;
  return eintraege;
}

/**
 * Schema 10 → 11: „Nachalarmiert“ und „Auf Anmarsch“ werden eine Zeile „Zugesagt / auf Anmarsch“.
 * Vorhandene Zahlen „Nachalarmiert“ sind keine Zusagen – sie werden nicht übertragen, sondern
 * als „verworfen“ protokolliert.
 */
export function migriereV10zuV11(stamm, einsaetze) {
  const eintraege = [];
  const zeit = jetzt();
  for (const e of einsaetze) {
    for (const f of ["b4", "b3", "b1", "ns"]) {
      const b = e.stand?.bestand?.[`kraefte_${f}`];
      if (!b?.nachalarmiert) continue;
      const n = b.nachalarmiert.menge || 0;
      delete b.nachalarmiert;
      if (n) eintraege.push({ einsatz_id: e.id, zeitpunkt: zeit, bereich: "kraefte", kategorie_key: `kraefte_${f}`, ziel: "menge:nachalarmiert",
        aktion: "verworfen", alter_wert: JSON.stringify(n), neuer_wert: null, benutzer: null, quelle: "migration 11" });
    }
  }
  stamm.schema = 11;
  return eintraege;
}

/** Schema 11 → 12: Ortsteil für gebundene Einsätze. Bestehende Einsätze: Ortsteil leer (nachtragbar). */
export function migriereV11zuV12(stamm, einsaetze) {
  for (const e of einsaetze) if (e.ortsteil === undefined) e.ortsteil = null;
  stamm.schema = 12;
  return [];
}
