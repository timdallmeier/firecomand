// Nachalarmierung (FACT24): „Zugesagt / auf Anmarsch“ wird gezählt (+ / −).
// Ab „Reserve auf Wache“ werden Kräfte namentlich erfasst (Name, Funktion, Uhrzeit) – für Überblick und Abrechnung.
// Spalten B IV / B III / B I / Gesamt (Feuerwehr) und getrennt NotSan (Rettungsdienst).

import { api } from "./api.js";
import { FACT24_GRUPPEN, FW_FUNKTIONEN, fwText as fwT, STAERKE_FUNKTIONEN, funktionName, staerkeGesamt, staerkeText, sollText } from "./daten/struktur.js";
import { icon } from "./symbole.js";
import { dialog, dialogSchliessen, esc, toast } from "./ui.js";
import { STATUSFARBE } from "./cockpit.js";
import { uebergabeDialog } from "./etb.js";

const uhr = (iso) => new Date(iso).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
const NS = STAERKE_FUNKTIONEN.find((f) => f.rd);
const ZEILEN = [
  { key: "auf_anmarsch", name: "Zugesagt / auf Anmarsch", cockpit: "auf_anmarsch", zaehlen: true },
  { key: "auf_wache", name: "Reserve auf Wache", cockpit: "reserve", wichtig: true },
];
let sprungZiel = null;   // Abschnitt der Namensliste, zu dem nach dem Öffnen gescrollt wird
export const dauerText = (min) => (min === null || min === undefined ? "–" : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")} min`);

let kette = Promise.resolve();

export function zeigeNachalarmierung(main, ctx) {
  const d = ctx.daten();
  const c = d.cockpit;
  const laufend = d.einsatz.status === "laufend";
  const fz = c.fahrzeuge;
  const ortName = (p) => p.ort.art === "fahrzeug" ? (fz.find((o) => o.id === p.ort.objekt_id)?.bezeichnung || "Fahrzeug")
    : { reserve: "Reserve", ez: "Einsatzzentrale", ohne: "ohne Fahrzeug", ruhe: `Ruhe seit ${uhr(p.ort.seit)}`, weg: "gegangen" }[p.ort.art];

  const zelle = (z, f) => {
    const w = c[z.cockpit][f.key];
    // Reserve auf Wache: „+“ = Kraft eingetroffen (Name, Funktion vorgewählt). Weggehen läuft über „Geht“ in der Namensliste.
    if (z.key === "auf_wache" && laufend) return `<div class="na-zelle na-plus-zelle">
      <span class="na-platz" aria-hidden="true"></span>
      <b class="zahl">${w}</b>
      <button class="knopf na-plus" type="button" data-ankunft="${f.key}" aria-label="${f.name} eingetroffen – Name erfassen">+</button>
    </div>`;
    if (!z.zaehlen || !laufend) return `<div class="na-zelle"><b class="zahl">${w}</b></div>`;
    return `<div class="na-zelle">
      <button class="knopf" type="button" data-schnell="kraefte_${f.key}|${z.key}|-1" aria-label="${esc(z.name)} ${f.name} minus" ${w ? "" : "disabled"}>−</button>
      <b class="zahl">${w}</b>
      <button class="knopf" type="button" data-schnell="kraefte_${f.key}|${z.key}|1" aria-label="${esc(z.name)} ${f.name} plus">+</button>
    </div>`;
  };
  const da = c.personal.filter((p) => !p.ab);

  main.innerHTML = `
    ${ctx.einsatzLeiste()}
    <div class="seitenkopf">
      <span class="kachel-icon gross">${icon("kraefte", 26)}</span>
      <div><h1 class="seitentitel">Nachalarmierung</h1>
        <div class="text-2">Rückmeldungen über FACT24</div></div>
    </div>
    <div class="f24-zeile">
      <span class="text-2">${c.fact24.length ? `Ausgelöst: ${c.fact24.map((x) => `<b>${esc(uhr(x.zeit))} Uhr</b>${x.gruppen?.length ? ` ${esc(x.gruppen.join(", "))}` : ""}`).join(" · ")}`
        : "FACT24 wurde in diesem Einsatz noch nicht ausgelöst."}</span>
      ${laufend ? `<button class="knopf knopf-primaer knopf-gross" type="button" data-fact24>FACT24 ausgelöst</button>` : ""}
    </div>

    <section class="na-tabelle">
      <div class="na-zeile na-kopfzeile"><span></span>${FW_FUNKTIONEN.map((f) => `<span>${f.name}</span>`).join("")}<span>Gesamt</span><span class="na-ns">NotSan</span></div>
      ${ZEILEN.map((z) => `
        <div class="na-zeile ${z.zaehlen ? "" : "personen"} ${z.wichtig ? "wichtig" : ""} ${z.gedaempft ? "gedaempft" : ""}">
          <span class="na-name">${esc(z.name)}</span>
          ${FW_FUNKTIONEN.map((f) => zelle(z, f)).join("")}
          <b class="na-gesamt zahl">${staerkeGesamt(c[z.cockpit])}</b>
          <div class="na-ns">${zelle(z, NS)}</div>
        </div>
`).join("")}
    </section>
    <section class="na-kacheln">
      <a class="kz na-kz" href="#/einsatz/${d.einsatz.id}/anwesend" data-sprung="eingesetzt">
        <span class="kz-titel">Eingesetzt</span>
        <b class="kz-wert zahl">${esc(fwT(c.eingesetzt))}</b>
        <span class="kz-text">${c.eingesetzt.ns ? `NotSan ${c.eingesetzt.ns}` : (staerkeGesamt(c.eingesetzt) ? "Fahrzeug · EZ" : "niemand")}</span>
      </a>
      <a class="kz na-kz" href="#/einsatz/${d.einsatz.id}/anwesend" data-sprung="ruhe">
        <span class="kz-titel">In Ruhezeit</span>
        <b class="kz-wert zahl">${esc(fwT(c.in_ruhe))}</b>
        <span class="kz-text">${c.ruhe.length ? `seit ${esc(uhr(c.ruhe[0].zeit))}${c.in_ruhe.ns ? ` · NotSan ${c.in_ruhe.ns}` : ""}` : "niemand"}</span>
      </a>
      <a class="kz na-kz" href="#/einsatz/${d.einsatz.id}/anwesend" data-sprung="oben">
        <span class="kz-titel">Anwesend mit Namen</span>
        <b class="kz-wert zahl">${da.length}</b>
        <span class="kz-text">Liste · Einsetzen · Geht</span>
      </a>
    </section>`;

  const lauf = (fn) => { kette = kette.then(fn).then((neu) => neu && ctx.aktualisiert(neu)).catch((err) => toast(err.message, "fehler")); };
  main.querySelector("[data-fact24]")?.addEventListener("click", () => fact24Dialog((gruppen) => lauf(async () => {
    const neu = await api.fact24Ausloesen(gruppen);
    toast("FACT24-Auslösung im ETB vermerkt.");
    return neu;
  })));
  main.querySelectorAll("[data-sprung]").forEach((a) => a.addEventListener("click", () => { sprungZiel = a.dataset.sprung; }));
  main.querySelectorAll("[data-ankunft]").forEach((b) => b.addEventListener("click", () => personDialog(ctx, { funktion: b.dataset.ankunft })));
}

/** Eigene Seite: anwesende Kräfte mit Namen – Einsetzen, Ablösen, Einsatzbereit, Geht, Zeiten korrigieren. */
export function zeigeAnwesende(main, ctx) {
  const d = ctx.daten();
  const c = d.cockpit;
  const laufend = d.einsatz.status === "laufend";
  const fz = c.fahrzeuge;
  const ortName = (p) => p.ort.art === "fahrzeug" ? (fz.find((o) => o.id === p.ort.objekt_id)?.bezeichnung || "Fahrzeug")
    : { reserve: "Reserve", ez: "Einsatzzentrale", ohne: "ohne Fahrzeug", ruhe: `Ruhe seit ${uhr(p.ort.seit)}`, weg: "gegangen" }[p.ort.art];
  const pers = c.personal;
  const da = pers.filter((p) => !p.ab);
  const gruppen = [
    { titel: "Reserve auf Wache", anker: "reserve", liste: da.filter((p) => p.ort.art === "reserve"), knoepfe: ["einsetzen", "geht"] },
    { titel: "Eingesetzt", anker: "eingesetzt", liste: da.filter((p) => ["fahrzeug", "ez", "ohne"].includes(p.ort.art)), knoepfe: ["abloesen", "reserve", "geht"] },
    { titel: "In Ruhezeit", anker: "ruhe", liste: da.filter((p) => p.ort.art === "ruhe"), knoepfe: ["bereit", "geht"] },
  ];
  const KNOPF = { einsetzen: "Einsetzen", geht: "Geht", abloesen: "Ablösen", reserve: "Zur Reserve", bereit: "Einsatzbereit" };
  const zeile = (p, knoepfe) => `
    <div class="pers ${p.funktion === "ns" ? "ns" : ""}">
      <button class="pers-name" type="button" data-person="${p.id}">
        <span class="pers-fkt">${esc(funktionName(p.funktion))}</span>
        <span><b>${esc(p.name)}</b>${p.pnr ? ` <span class="text-2">· ${esc(p.pnr)}</span>` : ""}<br>
          <span class="text-2">${p.an ? `da seit ${esc(uhr(p.an))}` : "Ankunft unbekannt"} · <span class="pers-ort">${esc(ortName(p))}</span></span></span>
      </button>
      ${laufend ? `<div class="pers-knoepfe">${knoepfe.map((k) => `<button class="knopf ${k === "geht" ? "knopf-flach" : ""}" type="button" data-p="${k}|${p.id}">${KNOPF[k]}</button>`).join("")}</div>` : ""}
    </div>`;
  const weg = pers.filter((p) => p.ab);
  main.innerHTML = `
    ${ctx.einsatzLeiste()}
    <div class="seitenkopf">
      <span class="kachel-icon gross">${icon("kraefte", 26)}</span>
      <div><h1 class="seitentitel">Anwesende Kräfte</h1>
        <div class="text-2">Nachalarmierte Kräfte mit Namen · ${da.length} anwesend${weg.length ? ` · ${weg.length} gegangen` : ""} · Name antippen zum Korrigieren</div></div>
    </div>
    ${laufend ? `<button class="knopf knopf-primaer knopf-gross pers-neu" type="button" data-neu>+ Kraft eingetroffen</button>` : ""}
    ${gruppen.map((g) => g.liste.length ? `<h3 class="pers-titel" data-anker="${g.anker}">${g.titel} <span>${g.liste.length}</span></h3>${g.liste.map((p) => zeile(p, g.knoepfe)).join("")}` : "").join("")}
    ${!da.length ? `<p class="text-2">Niemand anwesend. Jede eintreffende Kraft mit „+ Kraft eingetroffen“ anlegen – die Uhrzeit setzt die App.</p>` : ""}
    ${weg.length ? `<details class="pers-weg"><summary>Gegangen (${weg.length})</summary>${weg.map((p) => `
      <div class="pers gegangen"><button class="pers-name" type="button" data-person="${p.id}">
        <span class="pers-fkt">${esc(funktionName(p.funktion))}</span>
        <span><b>${esc(p.name)}</b><br><span class="text-2">${p.an ? esc(uhr(p.an)) : "?"}–${esc(uhr(p.ab))} · ${esc(dauerText(p.dauer?.minuten))}</span></span></button></div>`).join("")}</details>` : ""}`;

  const lauf = (fn) => { kette = kette.then(fn).then((neu) => neu && ctx.aktualisiert(neu)).catch((err) => toast(err.message, "fehler")); };
  main.querySelector("[data-neu]")?.addEventListener("click", () => personDialog(ctx, {}));
  if (sprungZiel) {
    const ziel = main.querySelector(`[data-anker="${sprungZiel}"]`);
    sprungZiel = null;
    if (ziel) requestAnimationFrame(() => ziel.scrollIntoView({ block: "start", behavior: "smooth" }));
  }
  main.querySelectorAll("[data-person]").forEach((b) => b.addEventListener("click", () => {
    const p = pers.find((x) => x.id === Number(b.dataset.person));
    if (p) korrekturDialog(ctx, p);
  }));
  main.querySelectorAll("[data-p]").forEach((b) => b.addEventListener("click", () => {
    const [k, idText] = b.dataset.p.split("|");
    const p = pers.find((x) => x.id === Number(idText));
    if (!p) return;
    if (k === "einsetzen") return einsetzenDialog(ctx, [p]);
    // Führt diese Person den Einsatz (Lagedienstführer)? Dann zuerst Übergabe, danach die gewählte Aktion.
    const e = d.einsatz;
    if (["abloesen", "reserve", "geht"].includes(k) && e.bearbeiter_rolle === "ldf" && p.ort.art === "ez"
        && p.name.trim().toLowerCase() === String(e.bearbeiter || "").trim().toLowerCase()) {
      return uebergabeDialog(ctx, {
        hinweis: `${p.name} führt den Einsatz als Lagedienstführer – bitte zuerst übergeben. Danach wird ${k === "geht" ? "er/sie ausgetragen" : k === "abloesen" ? "er/sie in die Ruhezeit gebucht" : "er/sie in die Reserve gebucht"}.`,
        danach: async () => {
          if (k === "geht") return ctx.aktualisiert(await api.personGeht(p.id));
          if (k === "abloesen") return ctx.aktualisiert(await api.personVerlegen(p.id, { art: "ruhe" }));
        },
      });
    }
    if (k === "geht") return gehtDialog(ctx, p);
    const ziel = { abloesen: { art: "ruhe" }, reserve: { art: "reserve" }, bereit: { art: "reserve" } }[k];
    lauf(async () => {
      const neu = await api.personVerlegen(p.id, ziel);
      toast(k === "abloesen" ? `${p.name} abgelöst – in Ruhezeit.` : `${p.name} in der Reserve auf Wache.`);
      return neu;
    });
  }));
}

// ---- Dialoge: Personen ---------------------------------------------------------------
const funktionSeg = (wahl) => `<div class="seg pers-seg">${STAERKE_FUNKTIONEN.map((f) =>
  `<button type="button" data-fkt="${f.key}" aria-pressed="${f.key === wahl}" class="${f.rd ? "rd" : ""}">${f.name}</button>`).join("")}</div>`;
function segBinden(sheet, beiWahl) {
  sheet.querySelectorAll("[data-fkt]").forEach((b) => b.addEventListener("click", () => {
    sheet.querySelectorAll("[data-fkt]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    beiWahl?.(b.dataset.fkt);
  }));
}
const gewaehlteFunktion = (sheet) => sheet.querySelector("[data-fkt][aria-pressed=true]")?.dataset.fkt || null;

/** „+ Kraft eingetroffen“: Name, Funktion, Personalnummer (freiwillig). Uhrzeit setzt die App. */
export function personDialog(ctx, vorgabe = {}) {
  const sheet = dialog({
    titel: "Kraft eingetroffen",
    sub: "Ankunftszeit wird beim Anlegen automatisch gesetzt.",
    koerper: `
      <div class="feldgruppe"><label for="p-name">Name</label>
        <input id="p-name" type="text" maxlength="60" autocomplete="off" autocapitalize="words" placeholder="z. B. Max Mustermann"></div>
      <div class="feldgruppe"><label>Funktion</label>${funktionSeg(vorgabe.funktion || null)}</div>
      <div class="feldgruppe"><label for="p-pnr">Personalnummer <span class="text-2">(freiwillig)</span></label>
        <input id="p-pnr" type="text" maxlength="20" autocomplete="off" inputmode="text"></div>
      <div class="meldung fehler" data-meldung hidden></div>`,
    fuss: `<button class="knopf" type="button" data-schliessen>Abbrechen</button>
      <button class="knopf" type="button" data-anlegen="weiter">Anlegen + nächste</button>
      <button class="knopf knopf-primaer knopf-gross" type="button" data-anlegen="fertig">Anlegen</button>`,
  });
  segBinden(sheet);
  const name = sheet.querySelector("#p-name");
  setTimeout(() => name.focus(), 50);
  const fehler = (m) => { const me = sheet.querySelector("[data-meldung]"); me.textContent = m; me.hidden = !m; };
  let neu = null;
  sheet.querySelectorAll("[data-anlegen]").forEach((b) => b.addEventListener("click", async () => {
    const daten = { name: name.value, funktion: gewaehlteFunktion(sheet), pnr: sheet.querySelector("#p-pnr").value };
    if (!daten.name.trim()) return fehler("Bitte den Namen eintragen.");
    if (!daten.funktion) return fehler("Bitte die Funktion wählen.");
    try {
      neu = await api.personAnlegen(daten);
      toast(`${daten.name.trim()} eingetroffen (${funktionName(daten.funktion)}).`);
      if (b.dataset.anlegen === "fertig") { dialogSchliessen(true); ctx.aktualisiert(neu); return; }
      name.value = ""; sheet.querySelector("#p-pnr").value = ""; fehler(""); name.focus();
    } catch (err) { fehler(err.message); }
  }));
  document.addEventListener("dialog-geschlossen", () => { if (neu) ctx.aktualisiert(neu); }, { once: true });
}

/** Einsetzen: Fahrzeug, Einsatzzentrale oder ohne Fahrzeug. */
export function einsetzenDialog(ctx, personen) {
  const c = ctx.daten().cockpit;
  const rang = (o) => (o.status === 4 ? 0 : o.status === 3 ? 1 : 2);
  const fz = [...c.fahrzeuge].sort((a, b) => rang(a) - rang(b) || a.bezeichnung.localeCompare(b.bezeichnung, "de", { numeric: true }));
  const sheet = dialog({
    titel: personen.length === 1 ? `${personen[0].name} einsetzen` : `${personen.length} Kräfte einsetzen`,
    sub: "Wohin? Die Stärke des Fahrzeugs wird mitgezählt.",
    klasse: "sheet-gross",
    koerper: `<div class="ziel-raster">
      <button class="fzk ez" type="button" data-ziel="ez"><span class="st-ziffer ez-symbol" aria-hidden="true">${icon("kraefte", 26)}</span>
        <span class="fzk-name">Einsatzzentrale</span><span class="fzk-stk zahl">${esc(staerkeText(c.einsatzzentrale))}</span></button>
      ${fz.map((o) => `<button class="fzk ${o.status === 4 ? "s4" : o.status === 3 ? "s3" : ""}" type="button" data-ziel="fahrzeug|${o.id}">
        <span class="st-ziffer" style="background:${STATUSFARBE[o.status] || "#3a4350"}">${o.status ?? "–"}</span>
        <span class="fzk-name">${esc(o.bezeichnung)}</span>
        <span class="fzk-stk zahl">${esc(staerkeText(o.staerke))}${o.sollstaerke ? ` <span class="text-2">· Soll ${esc(sollText(o.sollstaerke))}</span>` : ""}</span></button>`).join("")}
      <button class="fzk ohne" type="button" data-ziel="ohne"><span class="st-ziffer ez-symbol" aria-hidden="true">–</span>
        <span class="fzk-name">Ohne Fahrzeug</span><span class="fzk-stk">zählt nicht in die Ist-Stärke</span></button>
    </div><div class="meldung fehler" data-meldung hidden></div>`,
    fuss: `<span class="summe"></span><button class="knopf" type="button" data-schliessen>Abbrechen</button>`,
  });
  sheet.querySelectorAll("[data-ziel]").forEach((b) => b.addEventListener("click", async () => {
    const [art, id] = b.dataset.ziel.split("|");
    try {
      const neu = await api.personenEinsetzen(personen.map((p) => p.id), art === "fahrzeug" ? { art, objekt_id: Number(id) } : { art });
      dialogSchliessen(true);
      toast(`${personen.map((p) => p.name).join(", ")} eingesetzt: ${b.querySelector(".fzk-name").textContent}.`);
      ctx.aktualisiert(neu);
    } catch (err) { const me = sheet.querySelector("[data-meldung]"); me.textContent = err.message; me.hidden = false; }
  }));
}

function gehtDialog(ctx, p) {
  const jetztZ = new Date().toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  const sheet = dialog({
    titel: `${p.name} geht`,
    sub: `Austragen um ${jetztZ} Uhr. ${["fahrzeug", "ez"].includes(p.ort.art) ? "Die Stärke des Fahrzeugs bzw. der Einsatzzentrale wird angepasst." : ""}`,
    koerper: `<p>${p.an ? `Da seit ${esc(uhr(p.an))} Uhr.` : "Ankunftszeit unbekannt – bitte über den Namen nachtragen."} Die Zeiten lassen sich später noch korrigieren.</p>
      <div class="meldung fehler" data-meldung hidden></div>`,
    fuss: `<button class="knopf" type="button" data-schliessen>Abbrechen</button>
      <button class="knopf knopf-primaer knopf-gross" type="button" data-ja>Austragen</button>`,
  });
  sheet.querySelector("[data-ja]").addEventListener("click", async () => {
    try {
      const neu = await api.personGeht(p.id);
      dialogSchliessen(true);
      toast(`${p.name} ausgetragen.`);
      ctx.aktualisiert(neu);
    } catch (err) { const me = sheet.querySelector("[data-meldung]"); me.textContent = err.message; me.hidden = false; }
  });
}

// Uhrzeit-Feld ↔ ISO (Datum vom bisherigen Wert bzw. vom Einsatzbeginn; liegt die Zeit in der Zukunft → Vortag)
const zeitFeld = (iso) => (iso ? new Date(iso).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) : "");
function zeitAusFeld(wert, basisIso) {
  if (!wert) return null;
  const [h, m] = wert.split(":").map(Number);
  const t = new Date(basisIso || Date.now());
  t.setHours(h, m, 0, 0);
  if (t.getTime() > Date.now() + 2 * 60000) t.setDate(t.getDate() - 1);
  return t.toISOString();
}

/** Name antippen: Name, Personalnummer, Funktion und Zeiten korrigieren (steht im Änderungsprotokoll). */
function korrekturDialog(ctx, p) {
  const d = ctx.daten();
  const eingesetzt = ["fahrzeug", "ez"].includes(p.ort.art);
  const sheet = dialog({
    titel: p.name,
    sub: "Angaben korrigieren – jede Änderung steht im Änderungsprotokoll.",
    koerper: `
      <div class="feldgruppe"><label for="k-name">Name</label><input id="k-name" type="text" maxlength="60" value="${esc(p.name)}"></div>
      <div class="feldgruppe"><label>Funktion ${eingesetzt ? `<span class="text-2">· erst in der Reserve änderbar</span>` : ""}</label>${funktionSeg(p.funktion)}</div>
      <div class="feldgruppe"><label for="k-pnr">Personalnummer <span class="text-2">(freiwillig)</span></label><input id="k-pnr" type="text" maxlength="20" value="${esc(p.pnr || "")}"></div>
      <div class="zeit-paar">
        <div class="feldgruppe"><label for="k-an">Ankunft</label><input id="k-an" type="time" value="${zeitFeld(p.an)}"></div>
        ${p.ab ? `<div class="feldgruppe"><label for="k-ab">Ende</label><input id="k-ab" type="time" value="${zeitFeld(p.ab)}"></div>` : ""}
      </div>
      <div class="meldung fehler" data-meldung hidden></div>`,
    fuss: `<button class="knopf" type="button" data-schliessen>Abbrechen</button>
      <button class="knopf knopf-primaer knopf-gross" type="button" data-speichern>Speichern</button>`,
  });
  segBinden(sheet);
  if (eingesetzt) sheet.querySelectorAll("[data-fkt]").forEach((b) => { b.disabled = true; });
  sheet.querySelector("[data-speichern]").addEventListener("click", async () => {
    const daten = { name: sheet.querySelector("#k-name").value, pnr: sheet.querySelector("#k-pnr").value, funktion: gewaehlteFunktion(sheet) || p.funktion };
    const an = sheet.querySelector("#k-an").value;
    if (an !== zeitFeld(p.an)) daten.an = zeitAusFeld(an, p.an || d.einsatz.beginn);
    const abFeld = sheet.querySelector("#k-ab");
    if (abFeld && abFeld.value !== zeitFeld(p.ab)) daten.ab = zeitAusFeld(abFeld.value, p.ab);
    try {
      const neu = await api.personAendern(p.id, daten);
      dialogSchliessen(true);
      ctx.aktualisiert(neu);
    } catch (err) { const me = sheet.querySelector("[data-meldung]"); me.textContent = err.message; me.hidden = false; }
  });
}

/** Auswahl der FACT24-Gruppen (Mehrfachauswahl; „Gesamt“ schließt die übrigen aus). */
function fact24Dialog(ausloesen) {
  const sheet = dialog({
    titel: "FACT24 ausgelöst",
    sub: "Welche Gruppen wurden alarmiert? Mehrfachauswahl möglich.",
    koerper: `<div class="f24-wahl">${FACT24_GRUPPEN.map((g) =>
      `<button class="f24-knopf${g === "Gesamt" ? " gesamt" : ""}" type="button" aria-pressed="false" data-gruppe="${esc(g)}">${esc(g)}</button>`).join("")}</div>`,
    fuss: `<button class="knopf" type="button" data-schliessen>Abbrechen</button>
      <button class="knopf knopf-primaer knopf-gross" type="button" data-senden disabled>Auslösen</button>`,
  });
  const wurzel = document.getElementById("sheet");
  const knoepfe = [...wurzel.querySelectorAll("[data-gruppe]")];
  const senden = wurzel.querySelector("[data-senden]");
  const gewaehlt = () => knoepfe.filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.dataset.gruppe);
  const pruefen = () => {
    const g = gewaehlt();
    senden.disabled = !g.length;
    senden.textContent = g.length ? `Auslösen (${g.length === 1 ? g[0] : `${g.length} Gruppen`})` : "Auslösen";
  };
  knoepfe.forEach((b) => b.addEventListener("click", () => {
    const an = b.getAttribute("aria-pressed") !== "true";
    if (an) knoepfe.forEach((x) => { if ((b.dataset.gruppe === "Gesamt") !== (x.dataset.gruppe === "Gesamt")) x.setAttribute("aria-pressed", "false"); });
    b.setAttribute("aria-pressed", String(an));
    pruefen();
  }));
  senden.addEventListener("click", () => {
    const g = gewaehlt();
    if (!g.length) return;
    dialogSchliessen(true);
    ausloesen(g);
  });
  return sheet;
}
