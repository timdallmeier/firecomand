// Aufbereitung von Protokolleinträgen in lesbaren Text – genutzt von der
// Protokollansicht und vom PDF-Lagebericht.

import { datumZeit, zahl, zeitpunkt } from "./ui.js";

const AKTION = {
  erfasst: "erfasst", geaendert: "geändert", umgebucht: "umgebucht", angelegt: "angelegt",
  geloescht: "aus Fahrzeugliste entfernt", status: "Status geändert", bestaetigt: "Bestand 0 bestätigt",
  wiederhergestellt: "Sicherung wiederhergestellt", beendet: "beendet", lagebericht: "Lagebericht erzeugt",
  abkommandiert: "abkommandiert", freigegeben: "freigegeben", zugeordnet: "zugeordnet",
  zuordnung_aufgehoben: "Zuordnung aufgehoben", einsatz_geloescht: "Einsatz endgültig gelöscht", ausgeloest: "ausgelöst",
  etb_eintrag: "ETB-Eintrag", etb_berichtigt: "ETB-Berichtigung", informiert: "informiert", uebergeben: "übergeben", verworfen: "bei Umstellung entfernt (nicht übertragbar)",
  eingetroffen: "eingetroffen", verlegt: "eingesetzt / verlegt", abgeloest: "abgelöst – Ruhezeit", ausgetragen: "ausgetragen (geht)",
  umgewandelt: "bei Umstellung in Einträge „ohne Namen“ umgewandelt",
  "korrigiert:name": "Name korrigiert", "korrigiert:pnr": "Personalnummer korrigiert", "korrigiert:funktion": "Funktion korrigiert",
  "korrigiert:an": "Ankunft korrigiert", "korrigiert:ab": "Ende korrigiert",
};
const FELD = {
  status: "Status", besatzung: "Besatzung", staerke: "Stärke", funkrufname: "Funkrufname",
  kennung: "Kennung", bezeichnung: "Bezeichnung", status_key: "Status", standort: "Standort", bemerkungen: "Bemerkungen",
  nummer: "Nr.", art: "Art", stichwort: "Stichwort", ort: "Ort", bemerkung: "Bemerkung",
  name: "Bezeichnung", fuehrungskraft: "Führungskraft", sollstaerke: "Sollstärke", funktion: "Funktion", an: "Ankunft", pnr: "Personal-Nr.", zeichen: "Zeichen", beschriftung: "Beschriftung", verbindungen: "Verbindungen",
};
const SONDER = { system: "System", einsatz: "Einsatz", einsatzabschnitte: "Einsatzabschnitte",
  einsatzzentrale: "Einsatzzentrale", fact24: "FACT24", personal: "Anwesende Kräfte", etb: "Einsatztagebuch", meldeliste: "Meldeliste",
  kraefte: "Kräfte (alt)", kraftstoff: "Kraftstoff (alt)", schlaeuche: "Schläuche und Armaturen (alt)", verpflegung: "Verpflegung (alt)" };
const QUELLE = { bearbeiter: "automatisch (Bearbeiter gezählt)", uebernahme: "automatisch (Übernahme)", uebergabe: "automatisch (Übergabe)", personal: "automatisch (Personal)", korrektur: "Korrektur" };
const FELDWERT = { gesamt: "Gesamtbestand", abkommandiert: "Abkommandiert", bestand: "Bestand" };

/** Liefert eine Funktion, die einen Eintrag in { was, aktion, aenderungen[], wer, zeit } übersetzt. */
export function protokollFormatierer(daten, { absolut = false } = {}) {
  const zeitText = absolut ? datumZeit : zeitpunkt;
  const kat = {};
  const status = {};
  for (const b of daten.bereiche) {
    for (const k of b.kategorien) {
      const g = b.gruppen.find((x) => x.key === k.gruppe_key);
      const geteilt = b.kategorien.filter((x) => x.gruppe_key === k.gruppe_key).length > 1;
      kat[k.key] = geteilt && g && g.name !== k.name ? `${g.name} · ${k.name}` : k.name;
    }
    for (const s of b.status) status[`${b.key}:${s.key}`] = s.name;
  }
  status["kraefte:im_einsatz"] = "Im Einsatz (Spalte entfallen)";
  const sName = (bereich, key) => status[`${bereich}:${key}`] || key;
  const wert = (roh) => {
    if (roh === null || roh === undefined) return "nicht erfasst";
    if (/^-?\d+$/.test(roh)) return zahl(Number(roh));
    if (roh === "laufend") return "laufend";
    return roh;
  };
  const istJson = (s) => typeof s === "string" && s.startsWith("{");

  function ziel(e) {
    const [art, key] = (e.ziel || "").split(":");
    if (art === "menge") return FELDWERT[key] || sName(e.bereich, key);
    if (["objekt", "fahrzeug", "abschnitt", "symbol", "position", "einsatz", "person"].includes(art)) return key;
    if (art === "aufteilung") return "Aufteilung";
    if (art === "text") return "Textfeld";
    if (art === "linie") return "Linie";
    if (art === "taktisches_zeichen") return "Taktisches Zeichen";
    if (art === "verbindung") return "Verbindung";
    return "";
  }

  return (e) => {
    let aenderungen;
    if (e.aktion === "wiederhergestellt") {
      aenderungen = [{ text: `Stand der Sicherung vom ${zeitText(e.neuer_wert) || "unbekannt"}` }];
    } else if (e.aktion === "lagebericht") {
      aenderungen = [];
    } else if (istJson(e.alter_wert) || istJson(e.neuer_wert)) {
      const a = istJson(e.alter_wert) ? JSON.parse(e.alter_wert) : {};
      const n = istJson(e.neuer_wert) ? JSON.parse(e.neuer_wert) : {};
      aenderungen = [...new Set([...Object.keys(a), ...Object.keys(n)])].filter((f) => a[f] || n[f]).map((f) => {
        const t = (v) => {
          if (v === undefined) return undefined;
          if (v && typeof v === "object" && "b4" in v) return `${v.b4}/${v.b3}/${v.b1}/${(v.b4 || 0) + (v.b3 || 0) + (v.b1 || 0)}${v.ns ? ` · NotSan ${v.ns}` : ""}`;
          return (f === "status_key" ? sName(e.bereich, v) : v) ?? "–";
        };
        return { feld: FELD[f] || f, alt: t(a[f]), neu: t(n[f]) };
      });
    } else {
      aenderungen = [{ alt: wert(e.alter_wert), neu: wert(e.neuer_wert), zahl: true }];
    }
    const z = ziel(e);
    return {
      zeit: zeitText(e.zeitpunkt),
      was: `${kat[e.kategorie_key] || SONDER[e.kategorie_key] || e.kategorie_key}${z ? ` · ${z}` : ""}`,
      aktion: AKTION[e.aktion] || e.aktion,
      aenderungen,
      wer: `${e.benutzer || "Bearbeiter nicht angegeben"}${e.quelle && e.quelle !== "manuell" ? ` · ${QUELLE[e.quelle] || `Quelle: ${e.quelle}`}` : ""}`,
    };
  };
}

/** Einzeilige Textfassung der Änderungen (für PDF). */
export function aenderungenText(f) {
  return f.aenderungen.map((a) => a.text
    || `${a.feld ? `${a.feld}: ` : ""}${a.alt !== undefined ? `${a.alt} → ` : ""}${a.neu ?? ""}`).join("; ");
}
