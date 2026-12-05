// FIRECOMMAND (iPad) – Einstieg, Navigation, Zustand und Verdrahtung
//
// Ansichten (über die Adresse nach #):
//   #/                 Startseite mit zwei Kacheln
//   #/neu              Neuer Einsatz: Art wählen
//   #/neu/gebunden     Neuer Einsatz: Angaben + Startbestand
//   #/einsaetze        Liste aller Einsätze
//   #/einsatz/<id>              Einsatz: Übersicht mit drei Kacheln
//   #/einsatz/<id>/ressourcen   Kräfte und Einsatzmittel (beendet = nur Ansicht)
//   #/einsatz/<id>/abschnitte   Einsatzabschnitte (Whiteboard)
//   #/einsatz/<id>/fahrzeuge    Fahrzeugübersicht
//   #/einsatz/<id>/abrollbehaelter  Abrollbehälterübersicht
//   #/einsatz/<id>/atemschutz   Atemschutz (Pressluftatmer, Masken, CSA)
//   #/einsatz/<id>/etb          Einsatztagebuch mit Meldeliste
//   #/einsatz/<id>/nachalarmierung  Nachalarmierung (FACT24) und Einsatzzentrale
//   #/einsatz/<id>/nachschub    Nachschub (Kraftstoff, PSA, Schaummittel, Schläuche, Verpflegung, Ölbindemittel)
//   #/bereitstellungsraeume     Bereitstellungsräume (vorbereitet, folgt)

import { api, setzeBearbeiter, setzeEinsatz } from "./api.js";
import { einsatzOrt } from "./daten/struktur.js";
import { zeigeLagedarstellung } from "./lagedarstellung.js";
import { oeffneBestand, zeigeAtemschutz } from "./atemschutz.js";
import { oeffneAnzahl, oeffneVorrat } from "./bestaende.js";
import { zeigeBoard } from "./board.js";
import { zeigeNachschub } from "./nachschub.js";
import { etbDialog, uebergabeDialog, zeigeEtb } from "./etb.js";
import { oeffneLagemeldung } from "./lagemeldung.js";
import { zeigeCockpit } from "./cockpit.js";
import { letzteRolle, merkeRolle, personKurz, rolleBinden, rolleFelder } from "./fuehrung.js";
import { zeigeAnwesende, zeigeNachalarmierung } from "./nachalarmierung.js";
import { icon } from "./symbole.js";
import { zeigeFlaechenlage } from "./flaechenlage.js";
import { oeffneLagebericht } from "./lagebericht.js";
import { oeffneKraefteliste } from "./kraefteliste.js";
import { oeffneMengen } from "./mengen.js";
import { zeigeObjektSeite } from "./objekte.js";
import { oeffneProtokoll } from "./protokoll.js";
import { oeffneSicherung } from "./sicherung-ui.js";
import { zeigeBereitstellungsraeume, zeigeListe, zeigeNeuArt, zeigeNeuFormular, zeigeStart } from "./start.js";
import { datumZeit, dauer, dialog, dialogOffen, dialogSchliessen, esc, toast, zeitpunkt } from "./ui.js";

const SICHERUNG_ERINNERN_TAGE = 7;
// Läuft FIRECOMMAND als App vom Home-Bildschirm, liegt die iPad-Statusleiste über der Seite → mehr Abstand oben
if (navigator.standalone === true || matchMedia("(display-mode: standalone)").matches || matchMedia("(display-mode: fullscreen)").matches) {
  document.documentElement.classList.add("app-modus");
}

const zustand = { daten: null, einsatzId: null, ansicht: null, board: null, bearbeiterFragen: null };
const main = () => document.getElementById("inhalt");

// ---- Bearbeiter (keine Anmeldung – nur Name/Kürzel fürs Protokoll) -------
const SPEICHER_KEY = "firecommand.bearbeiter";
function ladeBearbeiter() {
  try { return localStorage.getItem(SPEICHER_KEY) || ""; } catch { return ""; }
}
function speichereBearbeiter(name) {
  try { name ? localStorage.setItem(SPEICHER_KEY, name) : localStorage.removeItem(SPEICHER_KEY); } catch { /* egal */ }
}
let bearbeiter = ladeBearbeiter();
setzeBearbeiter(bearbeiter);

function zeigeBearbeiter() {
  const b = document.getElementById("btn-bearbeiter");
  if (b) b.textContent = bearbeiter ? `Bearbeiter: ${bearbeiter}` : "Bearbeiter festlegen";
}

function oeffneBearbeiter() {
  const sheet = dialog({
    titel: "Bearbeiter",
    sub: "Wird im Änderungsprotokoll und im Lagebericht vermerkt",
    koerper: `
      <div class="feldgruppe"><label for="b-name">Name oder Kürzel</label>
        <input id="b-name" maxlength="60" value="${esc(bearbeiter)}" autocomplete="off" placeholder="z. B. LdF Müller"></div>
      <p class="meldung info" style="margin:0">Dies ist keine Anmeldung. Der Eintrag gilt nur für dieses Gerät.</p>`,
    fuss: `<span class="summe"></span><button class="knopf" type="button" data-schliessen>Abbrechen</button>
           <button class="knopf knopf-primaer" type="button" data-ok>Übernehmen</button>`,
  });
  const input = sheet.querySelector("#b-name");
  input.focus();
  const ok = () => {
    bearbeiter = input.value.trim();
    speichereBearbeiter(bearbeiter);
    setzeBearbeiter(bearbeiter);
    zeigeBearbeiter();
    dialogSchliessen(true);
  };
  sheet.querySelector("[data-ok]").addEventListener("click", ok);
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") ok(); });
}

// Wer bearbeitet den Einsatz? – direkt nach dem Eröffnen (Pflicht), später über die Einsatzleiste änderbar
function einsatzBearbeiterDialog({ pflicht = false } = {}) {
  const e = zustand.daten.einsatz;
  let gespeichert = false;
  const sheet = dialog({
    titel: "Wer bearbeitet den Einsatz?",
    sub: `${e.nummer} · ${e.stichwort}`,
    koerper: `
      <div class="meldung fehler" data-meldung hidden></div>
      <div class="feldgruppe"><label for="eb-name">Name</label>
        <input id="eb-name" maxlength="60" value="${esc(e.bearbeiter || bearbeiter)}" autocomplete="name" placeholder="Vor- und Nachname"></div>
      ${e.bearbeiter ? "" : rolleFelder(letzteRolle(), "eb")}
      <p class="text-3" style="margin:0">${e.bearbeiter ? "Nur die Schreibweise wird korrigiert – Rolle, Funktion und Zählung bleiben." : "Der Name wird im Änderungsprotokoll und im Lagebericht vermerkt."}</p>`,
    fuss: `<span class="summe"></span>${pflicht ? "" : '<button class="knopf" type="button" data-schliessen>Abbrechen</button>'}
      <button class="knopf knopf-primaer knopf-gross" type="button" data-ok>Übernehmen</button>`,
    vorSchliessen: () => !pflicht || gespeichert,
  });
  if (pflicht) sheet.querySelector(".sheet-kopf [data-schliessen]")?.remove();
  const input = sheet.querySelector("#eb-name");
  const meldung = sheet.querySelector("[data-meldung]");
  const rolle = e.bearbeiter ? null : rolleBinden(sheet, letzteRolle(), "eb");
  setTimeout(() => { input.focus(); input.select(); }, 50);
  const ok = async () => {
    if (!input.value.trim()) { meldung.textContent = "Bitte einen Namen eintragen."; meldung.hidden = false; return; }
    bearbeiter = input.value.trim();
    speichereBearbeiter(bearbeiter);
    setzeBearbeiter(bearbeiter);
    try {
      if (rolle) merkeRolle(rolle().rolle, rolle().funktion);
      const d = await api.einsatzBearbeiter(bearbeiter, rolle ? rolle() : undefined);
      gespeichert = true;
      dialogSchliessen(true);
      aktualisiert(d);
      toast(`Einsatz wird bearbeitet von ${bearbeiter}.`);
    } catch (err) { meldung.textContent = err.message; meldung.hidden = false; }
  };
  sheet.querySelector("[data-ok]").addEventListener("click", ok);
  input.addEventListener("keydown", (ev) => { if (ev.key === "Enter") ok(); });
}

// ---- Kopfbereich: nur FIRECOMMAND und „Letzte Aktualisierung“ --------------
async function zeigeKopf() {
  const el = document.getElementById("aktualisiert");
  let zeit = null;
  if (zustand.daten && zustand.einsatzId !== null) zeit = zustand.daten.letzte_aktualisierung;
  else zeit = await api.letzteAenderung().catch(() => null);
  el.textContent = `Letzte Aktualisierung: ${zeit ? zeitpunkt(zeit) : "—"}`;
}

// Erinnerung an die Sicherung, sobald Daten vorhanden sind
async function zeigeSicherungsHinweis(hatDaten) {
  const band = document.getElementById("hinweisband");
  const info = await api.stammInfo().catch(() => null);
  const alter = info?.letzte_sicherung ? (Date.now() - new Date(info.letzte_sicherung)) / 864e5 : Infinity;
  zustand.sicherungFaellig = hatDaten && alter >= SICHERUNG_ERINNERN_TAGE
    ? (info?.letzte_sicherung ? `Letzte Sicherung vor ${Math.floor(alter)} Tagen` : "Noch keine Sicherung") : null;
  const punkt = document.querySelector("[data-aktion=sicherung]");
  if (punkt) punkt.hidden = !zustand.sicherungFaellig;
  if (!hatDaten || alter < SICHERUNG_ERINNERN_TAGE || zustand.einsatzId !== null) { band.hidden = true; return; }
  band.innerHTML = `<span>${info?.letzte_sicherung ? `Letzte Sicherung vor ${Math.floor(alter)} Tagen.` : "Es gibt noch keine Sicherung."}
    Die Daten liegen nur auf diesem Gerät.</span><button class="knopf" type="button" data-sichern>Jetzt sichern</button>`;
  band.hidden = false;
}

// ---- Einsatzansicht -----------------------------------------------------
function einsatzLeiste(d) {
  const e = d.einsatz;
  const laufend = e.status === "laufend";
  return `
    <div class="einsatzleiste schmal ${laufend ? "laufend" : "beendet"}">
      <a class="zurueck" href="${zurueckZiel(e)}" aria-label="Zurück">←</a>
      <div class="el-titel"><span class="zahl">${esc(e.nummer)}</span> · ${esc(e.stichwort)}</div>
      <div class="el-aktionen">
        <button class="sicherungs-punkt" type="button" data-aktion="sicherung" title="${esc(zustand.sicherungFaellig || "")} – jetzt sichern"
          aria-label="Sicherung fällig" ${zustand.sicherungFaellig ? "" : "hidden"}></button>
        ${laufend ? `<button class="knopf knopf-etb" type="button" data-aktion="etb-neu">+ ETB</button>
          <button class="knopf" type="button" data-aktion="lagemeldung">Lagemeldung</button>` : ""}
        <button class="knopf" type="button" data-aktion="mehr" aria-haspopup="dialog">Mehr ▾</button>
      </div>
      <div class="el-sub">
        <span class="el-ort">${esc(einsatzOrt(e))} · ${laufend ? `<b class="laufend-text">seit ${esc(dauer(e.beginn))}</b>` : `beendet ${esc(datumZeit(e.ende))}`}</span>
        ${laufend ? `<button class="el-person" type="button" data-aktion="bearbeiter" title="Übergabe / Übernahme">${esc(personKurz(e))} ›</button>`
          : `<span class="el-person-text">· ${esc(personKurz(e))}</span>`}
      </div>
    </div>
    ${laufend ? "" : `<p class="meldung info nurlesen">Dieser Einsatz ist beendet. Die Daten sind nur noch zur Ansicht – Lagebericht und Protokoll stehen weiter zur Verfügung.</p>`}`;
}

// „Mehr“: seltenere Aktionen, „Einsatz beenden“ abgesetzt ganz unten
function oeffneMehr() {
  const e = zustand.daten.einsatz;
  const laufend = e.status === "laufend";
  const sheet = dialog({
    titel: "Weitere Aktionen",
    sub: `${e.nummer} · ${e.stichwort}`,
    koerper: `<div class="mehr-liste">
      ${laufend ? `<button class="knopf knopf-gross" type="button" data-m="bearbeiter">Bearbeiter / Übergabe <span>${esc(e.bearbeiter || "–")}</span></button>` : ""}
      <button class="knopf knopf-gross" type="button" data-m="lagebericht">Lagebericht erzeugen</button>
      <button class="knopf knopf-gross" type="button" data-m="kraefteliste">Kräfteliste (Abrechnung) <span>${zustand.daten.cockpit.personal.length || ""}</span></button>
      <button class="knopf knopf-gross" type="button" data-m="protokoll">Änderungsprotokoll</button>
      <button class="knopf knopf-gross" type="button" data-m="sicherung">Sicherung ${zustand.sicherungFaellig ? `<span class="warn-text">${esc(zustand.sicherungFaellig)}</span>` : ""}</button>
      ${laufend ? `<hr><button class="knopf knopf-gross knopf-gefahr" type="button" data-m="beenden">Einsatz beenden</button>` : ""}
    </div>`,
    fuss: `<span class="summe"></span><button class="knopf" type="button" data-schliessen>Schließen</button>`,
  });
  sheet.querySelectorAll("[data-m]").forEach((b) => b.addEventListener("click", () => {
    dialogSchliessen(true);
    setTimeout(() => leistenAktion(b.dataset.m), 30);
  }));
}

function leistenAktion(a) {
  if (a === "mehr") return oeffneMehr();
  if (a === "protokoll") return oeffneProtokoll(zustand.daten);
  if (a === "bearbeiter") return zustand.daten.einsatz.bearbeiter ? uebergabeDialog(ctx, { nurName: () => einsatzBearbeiterDialog() }) : einsatzBearbeiterDialog();
  if (a === "etb-neu") return etbDialog(ctx);
  if (a === "lagemeldung") return oeffneLagemeldung(ctx);
  if (a === "lagebericht") return oeffneLagebericht(ctx);
  if (a === "kraefteliste") return oeffneKraefteliste(ctx);
  if (a === "beenden") return oeffneBeenden();
  if (a === "sicherung") return oeffneSicherung({ neuLaden: async () => { await neuLaden(); await zeigeSicherungsHinweis(true); darstellen(); }, nachImport: () => navigieren() });
}

// Zurück: Unterseiten der Ressourcen → Ressourcen → Einsatzübersicht → Start
function zurueckZiel(e) {
  if (zustand.ansicht === "hub") return "#/";
  if (zustand.ansicht === "anwesend") return `#/einsatz/${e.id}/nachalarmierung`;
  return `#/einsatz/${e.id}`;
}

function nurLesen() { return zustand.daten?.einsatz.status !== "laufend"; }

async function darstellen() {
  const d = zustand.daten;
  if (!d) return;
  const m = main();
  if (zustand.ansicht === "abschnitte") {
    if (zustand.board) zustand.board.aktualisieren();
    zeigeKopf();
    return;
  }
  const scroll = window.scrollY;
  if (zustand.ansicht === "fahrzeuge" || zustand.ansicht === "abrollbehaelter") {
    await zeigeObjektSeite(m, ctx, zustand.ansicht);
  } else if (zustand.ansicht === "atemschutz") {
    zeigeAtemschutz(m, ctx);
  } else if (zustand.ansicht === "nachschub") {
    zeigeNachschub(m, ctx);
  } else if (zustand.ansicht === "etb") {
    zeigeEtb(m, ctx);
  } else if (zustand.ansicht === "nachalarmierung") {
    zeigeNachalarmierung(m, ctx);
  } else if (zustand.ansicht === "anwesend") {
    zeigeAnwesende(m, ctx);
  } else if (zustand.ansicht === "lage") {
    zeigeLagedarstellung(m, ctx);
  } else if (d.einsatz.art === "flaeche") {
    m.innerHTML = einsatzLeiste(d);
    const platz = document.createElement("div");
    m.appendChild(platz);
    zeigeFlaechenlage(platz, d);
  } else {
    zeigeCockpit(m, ctx);
  }
  window.scrollTo(0, scroll);
  zeigeKopf();
}

async function neuLaden() {
  if (zustand.einsatzId === null) return;
  try {
    zustand.daten = await api.uebersicht();
    // Änderungen in diesem Einsatz werden dem Einsatz-Bearbeiter zugeordnet
    if (zustand.daten.einsatz.bearbeiter) setzeBearbeiter(zustand.daten.einsatz.bearbeiter);
    await darstellen();
    if (zustand.bearbeiterFragen === zustand.einsatzId && zustand.daten.einsatz.status === "laufend" && !dialogOffen()) {
      zustand.bearbeiterFragen = null;
      einsatzBearbeiterDialog({ pflicht: true });
    }
  } catch (e) {
    main().innerHTML = `<p class="meldung fehler">Der Einsatz konnte nicht geladen werden: ${esc(e.message)}</p>
      <p><a class="knopf" href="#/">Zur Startseite</a></p>`;
  }
}

function aktualisiert(daten) {
  zustand.daten = daten;
  darstellen();
}

function finde(katKey) {
  for (const b of zustand.daten.bereiche) {
    const k = b.kategorien.find((x) => x.key === katKey);
    if (k) return { bereich: b, kat: k };
  }
  return null;
}

function oeffneKategorie(katKey, optionen = {}) {
  if (nurLesen()) return toast("Der Einsatz ist beendet – nur Ansicht. Details stehen im Lagebericht.");
  const t = finde(katKey);
  if (!t) return;
  if (optionen.gefuehrt) {
    const i = t.bereich.kategorien.indexOf(t.kat);
    optionen = { ...optionen, gefuehrt: t.bereich.kategorien.slice(i + 1)
      .some((k) => k.erfassungsstand === "nicht_erfasst" && !(t.kat.typ === "anzahl" && k.gruppe_key === t.kat.gruppe_key)) };
  }
  if (t.kat.typ === "einzeln") location.hash = `#/einsatz/${zustand.einsatzId}/${t.kat.key}`;
  else if (t.kat.typ === "positionen") oeffneBestand(ctx, t.kat);
  else if (t.kat.typ === "vorrat") oeffneVorrat(ctx, t.bereich, t.kat, optionen);
  else if (t.kat.typ === "anzahl") oeffneAnzahl(ctx, t.bereich, t.bereich.gruppen.find((g) => g.key === t.kat.gruppe_key), optionen);
  else oeffneMengen(ctx, t.bereich, t.kat, optionen);
}

function weiterGefuehrt(bereichKey, nachKatKey) {
  const b = zustand.daten.bereiche.find((x) => x.key === bereichKey);
  const start = b.kategorien.findIndex((k) => k.key === nachKatKey);
  const aktuell = b.kategorien[start];
  const naechste = b.kategorien.slice(start + 1)
    .find((k) => k.erfassungsstand === "nicht_erfasst" && !(aktuell?.typ === "anzahl" && k.gruppe_key === aktuell.gruppe_key));
  if (naechste) oeffneKategorie(naechste.key, { gefuehrt: true });
  else toast(`${b.name}: Erfassung abgeschlossen.`);
}

function geschwister(kat) {
  const { bereich } = finde(kat.key);
  return {
    gruppe: bereich.gruppen.find((g) => g.key === kat.gruppe_key),
    glieder: bereich.kategorien.filter((k) => k.gruppe_key === kat.gruppe_key),
  };
}

function oeffneGruppe(gruppeKey) {
  for (const b of zustand.daten.bereiche) {
    const g = b.gruppen.find((x) => x.key === gruppeKey);
    if (!g) continue;
    const glieder = b.kategorien.filter((k) => k.gruppe_key === g.key);
    if (g.typ === "anzahl") return nurLesen() ? toast("Der Einsatz ist beendet – nur Ansicht.") : oeffneAnzahl(ctx, b, g);
    return oeffneKategorie((glieder.find((k) => k.erfassungsstand !== "vollstaendig") || glieder[0]).key);
  }
}

function oeffneBeenden() {
  const e = zustand.daten.einsatz;
  const sheet = dialog({
    titel: "Einsatz beenden",
    sub: `${e.nummer} · ${e.stichwort}`,
    koerper: `
      <p class="meldung info" style="margin:0">Nach dem Beenden können die Daten dieses Einsatzes nicht mehr geändert werden.
        Lagebericht und Protokoll bleiben abrufbar. Ein beendeter Einsatz lässt sich nicht wieder öffnen.</p>
      ${(() => { const da = zustand.daten.cockpit.personal.filter((p) => !p.ab).length;
        return da ? `<p class="meldung warn" style="margin:12px 0 0"><b>${da} ${da === 1 ? "Kraft ist" : "Kräfte sind"} noch als anwesend erfasst.</b>
          ${da === 1 ? "Sie wird" : "Sie werden"} mit dem Einsatzende (jetzt) ausgetragen. Wer früher gegangen ist, bitte vorher mit „Geht“ austragen – Zeiten lassen sich auch danach noch korrigieren.</p>` : ""; })()}
      <p class="text-2">Tipp: Erzeuge vorher einen letzten Lagebericht und die Kräfteliste.</p>`,
    fuss: `<span class="summe"></span><button class="knopf" type="button" data-schliessen>Abbrechen</button>
           <button class="knopf knopf-gefahr bestaetigen" type="button" data-ok>Einsatz beenden</button>`,
  });
  sheet.querySelector("[data-ok]").addEventListener("click", async () => {
    try {
      const d = await api.einsatzBeenden();
      dialogSchliessen(true);
      aktualisiert(d);
      toast(`Einsatz ${e.nummer} beendet.`);
    } catch (err) { toast(err.message, "fehler"); }
  });
}

// Plus/Minus: Klicks nacheinander abarbeiten, damit schnelles Tippen nichts verliert
let warteschlange = Promise.resolve();
function schnellAendern(kat, status, delta) {
  warteschlange = warteschlange.then(async () => {
    try { aktualisiert(await api.mengeAendern(kat, status, delta)); }
    catch (e) { toast(e.message, "fehler"); }
  });
}

const ctx = {
  daten: () => zustand.daten,
  oeffneGruppe: (key) => oeffneGruppe(key),
  nachUebergabe: (name, daten) => {
    bearbeiter = name;
    speichereBearbeiter(bearbeiter);
    setzeBearbeiter(bearbeiter);
    aktualisiert(daten);
  },
  einsatzLeiste: () => einsatzLeiste(zustand.daten),
  datenSetzen: (d) => { zustand.daten = d; },
  aktualisiert, neuLaden, weiterGefuehrt, geschwister, oeffneKategorie,
  bindeErfassungsart: () => {},
  kategorie: (key) => finde(key).kat,
};

// ---- Navigation ---------------------------------------------------------
// Bildschirm bleibt an, solange ein laufender Einsatz offen ist (iPad sperrt sonst nach kurzer Zeit)
let bildschirmSperre = null;
async function bildschirmAn(an) {
  try {
    if (an && !bildschirmSperre && "wakeLock" in navigator && document.visibilityState === "visible") {
      bildschirmSperre = await navigator.wakeLock.request("screen");
      bildschirmSperre.addEventListener("release", () => { bildschirmSperre = null; });
    } else if (!an && bildschirmSperre) {
      const s = bildschirmSperre;
      bildschirmSperre = null;
      await s.release();
    }
  } catch { bildschirmSperre = null; }
}
const einsatzLaeuft = () => zustand.einsatzId !== null && zustand.daten?.einsatz.status === "laufend";

// Neuer Einsatz: Bearbeiter gleich mit eintragen – keine zweite Abfrage
async function nachAnlegen(e, name, { rolle, funktion } = {}) {
  bearbeiter = name;
  speichereBearbeiter(bearbeiter);
  setzeBearbeiter(bearbeiter);
  merkeRolle(rolle, funktion);
  setzeEinsatz(e.id);
  await api.einsatzBearbeiter(name, { rolle, funktion });
  toast(`Einsatz ${e.nummer} eröffnet.`);
  location.hash = `#/einsatz/${e.id}`;
}
async function oeffneEinsatz(id) {
  zustand.bearbeiterFragen = id;      // neu eröffnet: gleich nach dem Bearbeiter fragen
  location.hash = `#/einsatz/${id}`;
}

async function navigieren() {
  if (dialogOffen()) dialogSchliessen(true);
  const teile = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  zustand.einsatzId = null;
  zustand.daten = null;
  zustand.ansicht = null;
  setzeBearbeiter(bearbeiter);
  if (zustand.board) { zustand.board.beenden(); zustand.board = null; }
  document.body.classList.remove("board-modus", "lb-modus");
  document.body.classList.toggle("im-einsatz", teile[0] === "einsatz");
  setzeEinsatz(null);
  window.scrollTo(0, 0);
  try {
    if (teile[0] === "einsatz" && /^\d+$/.test(teile[1] || "")) {
      zustand.einsatzId = Number(teile[1]);
      zustand.ansicht = { ressourcen: "ressourcen", abschnitte: "abschnitte", fahrzeuge: "fahrzeuge",
        abrollbehaelter: "abrollbehaelter", atemschutz: "atemschutz", nachschub: "nachschub", etb: "etb",
        nachalarmierung: "nachalarmierung", anwesend: "anwesend", lage: "lage" }[teile[2]] || "hub";
      if (zustand.ansicht === "ressourcen") { location.replace(`#/einsatz/${zustand.einsatzId}`); return; }
      setzeEinsatz(zustand.einsatzId);
      if (zustand.ansicht === "abschnitte") {
        zustand.daten = await api.uebersicht();
        document.body.classList.add("board-modus");
        zustand.board = await zeigeBoard(main(), { daten: zustand.daten, nurLesen: nurLesen(), neuLaden: async () => {
          zustand.daten = await api.uebersicht(); zeigeKopf();
        } });
        zeigeKopf();
        bildschirmAn(einsatzLaeuft());
        return;
      }
      await neuLaden();
      await zeigeSicherungsHinweis(true);
      bildschirmAn(einsatzLaeuft());
      return;
    }
    bildschirmAn(false);
    if (teile[0] === "bereitstellungsraeume") await zeigeBereitstellungsraeume(main());
    else if (teile[0] === "neu" && teile[1]) await zeigeNeuFormular(main(), teile[1], { nachAnlegen, bearbeiter });
    else if (teile[0] === "neu") zeigeNeuArt(main());
    else if (teile[0] === "einsaetze") await zeigeListe(main(), { neuZeigen: zeigeKopf });
    else {
      const einsaetze = await zeigeStart(main());
      zeigeSicherungsHinweis(einsaetze.length > 0);
    }
    zeigeKopf();
  } catch (e) {
    console.error(e);
    main().innerHTML = `<p class="meldung fehler">Die Daten auf diesem Gerät konnten nicht gelesen werden: ${esc(e.message)}</p>`;
  }
}

// ---- Ereignisse ----------------------------------------------------------
document.getElementById("inhalt").addEventListener("click", async (e) => {
  const aktion = e.target.closest("[data-aktion]");
  if (aktion) {
    return leistenAktion(aktion.dataset.aktion);
  }
  if (zustand.einsatzId === null) return;
  const schnell = e.target.closest("[data-schnell]");
  if (schnell) {
    const [kat, status, delta] = schnell.dataset.schnell.split("|");
    return schnellAendern(kat, status, Number(delta));
  }
  if (e.target.closest("[data-kraefte-null]")) {
    try { aktualisiert(await api.kraefteNull()); toast("Alle Kräfte mit 0 bestätigt."); } catch (err) { toast(err.message, "fehler"); }
    return;
  }
  const erfassen = e.target.closest("[data-erfassen-bereich]");
  if (erfassen) {
    const b = zustand.daten.bereiche.find((x) => x.key === erfassen.dataset.erfassenBereich);
    const erste = b.kategorien.find((k) => k.erfassungsstand === "nicht_erfasst") || b.kategorien[0];
    return oeffneKategorie(erste.key, { gefuehrt: true });
  }
  const gruppe = e.target.closest("[data-gruppe]");
  if (gruppe) return oeffneGruppe(gruppe.dataset.gruppe);
  const kachel = e.target.closest("[data-kategorie]");
  if (kachel) oeffneKategorie(kachel.dataset.kategorie);
});
// Bearbeiter und Sicherung (auf der Startseite)
document.getElementById("inhalt").addEventListener("click", (e) => {
  if (e.target.closest("#btn-bearbeiter")) oeffneBearbeiter();
  if (e.target.closest("#btn-sicherung")) oeffneSicherung({ neuLaden: async () => { await neuLaden(); }, nachImport: () => navigieren() });
});
// Fußzeile: rechtliche Hinweise (bewusst knapp, öffnen sich erst auf Antippen)
const APP_VERSION = "11";

// Kein Seiten-Zoom (Safari/iPad): Zwei-Finger-Zoom der Seite sperren. Die Einsatzabschnitte
// zoomen über eigene Zeigerereignisse und sind davon nicht betroffen.
for (const art of ["gesturestart", "gesturechange", "gestureend"]) {
  document.addEventListener(art, (ev) => ev.preventDefault(), { passive: false });
}
document.addEventListener("touchmove", (ev) => {
  if (ev.touches.length > 1 && !ev.target.closest?.(".board-svg")) ev.preventDefault();
}, { passive: false });
function oeffneRechtliches() {
  dialog({
    titel: "Rechtliches",
    sub: `FIRECOMMAND · Version ${APP_VERSION} · Prototyp`,
    koerper: `<div class="rechtliches">
      <h4>Urheberrecht</h4>
      <p>© 2026 Tim Dallmeier. FIRECOMMAND (Software, Gestaltung und Texte) ist urheberrechtlich geschützt. Alle Rechte vorbehalten.
        Vervielfältigung, Weitergabe, Veränderung oder Nutzung außerhalb der vom Rechteinhaber gestatteten Erprobung nur mit dessen vorheriger Zustimmung.</p>
      <h4>Datenschutz</h4>
      <p>Alle Einsatz- und Stammdaten werden ausschließlich lokal auf diesem Gerät gespeichert (Browser-Speicher).
        Die App überträgt keine Einsatzdaten an Server, nutzt keine Cookies zu Analysezwecken und kein Tracking.
        Beim Laden und Aktualisieren der App über GitHub Pages verarbeitet der Hosting-Anbieter GitHub technisch notwendige Verbindungsdaten
        (z. B. IP-Adresse) in eigener Verantwortung. Sicherungsdateien entstehen nur, wenn sie selbst erstellt werden.</p>
      <h4>Haftungshinweis</h4>
      <p>FIRECOMMAND ist ein Prototyp und ein Hilfsmittel zur Dokumentation. Er ersetzt weder die Einsatzführung noch vorgeschriebene
        Meldewege oder Dokumentationen. Maßgeblich sind stets die Entscheidungen der Einsatzleitung. Für Vollständigkeit, Richtigkeit
        und ständige Verfügbarkeit der angezeigten Daten wird keine Gewähr übernommen.</p>
    </div>`,
    fuss: `<span class="summe"></span><button class="knopf knopf-primaer" type="button" data-schliessen>Schließen</button>`,
  });
}
document.getElementById("btn-rechtliches").addEventListener("click", oeffneRechtliches);

document.getElementById("hinweisband").addEventListener("click", (e) => {
  if (e.target.closest("[data-sichern]")) oeffneSicherung({ neuLaden: async () => { await neuLaden(); }, nachImport: () => navigieren() });
});
window.addEventListener("hashchange", navigieren);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && !dialogOffen() && zustand.einsatzId !== null && !["abschnitte", "lage"].includes(zustand.ansicht)) neuLaden();
  if (!document.hidden) bildschirmAn(einsatzLaeuft());
});
document.addEventListener("dialog-geschlossen", () => {
  if (zustand.daten && !["abschnitte", "fahrzeuge", "abrollbehaelter", "atemschutz", "lage"].includes(zustand.ansicht)) darstellen();
  if (zustand.daten && !einsatzLaeuft()) bildschirmAn(false);
});

// Offline-Fähigkeit: Programmdateien auf dem Gerät vorhalten
if ("serviceWorker" in navigator) {
  // Neue Version: Sobald sie bereitsteht, wird sie geladen (nicht während eine Eingabe offen ist).
  let hatteVersion = !!navigator.serviceWorker.controller;
  const anmeldung = navigator.serviceWorker.register("sw.js", { updateViaCache: "none" });
  anmeldung.catch((e) => console.warn("Offline-Modus nicht verfügbar:", e));
  // Auch beim Zurückkehren aus dem Hintergrund nach einer neuen Version sehen (iPad-App wird oft nicht neu gestartet)
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") anmeldung.then((r) => r.update()).catch(() => {});
  });
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (hatteVersion) {
      if (!dialogOffen()) location.reload();
      else toast("Neue Version geladen – sie ist nach dem Schließen dieses Fensters aktiv.");
      document.addEventListener("dialog-geschlossen", () => location.reload(), { once: true });
    }
    hatteVersion = true;
    zeigeKopf();
  });
}
api.dauerhaftAnfordern();

zeigeBearbeiter();
navigieren();
