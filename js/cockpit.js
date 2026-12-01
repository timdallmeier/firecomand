// Lage-Cockpit: die Einsatzseite. Auf einen Blick die Kennzahlen, darunter Fahrzeuge und Abrollbehälter
// zum direkten Antippen (Status + Stärke), unten die Bereiche. Alles wird nur aus erfassten Werten berechnet.

import { api } from "./api.js";
import { STAERKE_FUNKTIONEN, STATUS_ERLAUBT, staerkeGesamt, staerkeText } from "./daten/struktur.js";
import { dialog, dialogSchliessen, esc, toast } from "./ui.js";

const LAGEMELDUNG_FAELLIG_MIN = 30;
const ZUKLAPPEN_AB = 12;           // ab so vielen Fahrzeugen werden die „ruhenden“ zusammengeklappt
const IM_EINSATZ = [3, 4];

// Farben der Status – auf einen Blick, ohne zu lesen
export const STATUSFARBE = { 1: "#5f9bd6", 2: "#3fae7a", 3: "#d5a03b", 4: "#e0553f", 5: "#9b86d6", 6: "#7a8391", 7: "#5f9bd6", 8: "#5f9bd6", 9: "#7a8391" };
const statusFeld = (s) => `<span class="st-ziffer" style="background:${s === null || s === undefined ? "#3a4350" : STATUSFARBE[s]}">${s ?? "–"}</span>`;

const minutenSeit = (iso) => Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 60000));
const gleich = (a, b) => a && b && a.b4 === b.b4 && a.b3 === b.b3 && a.b1 === b.b1;
const summe = (s) => staerkeGesamt(s);

let alleZeigen = false;
let takt = null;

export function zeigeCockpit(main, ctx) {
  const d = ctx.daten();
  const c = d.cockpit;
  const e = d.einsatz;
  const laufend = e.status === "laufend";
  const id = e.id;

  // Kennzahlen
  const reserve = summe(c.reserve);
  const unterwegs = summe(c.auf_anmarsch);
  const nachalarmiert = summe(c.nachalarmiert);
  const lmMin = c.letzte_lagemeldung ? minutenSeit(c.letzte_lagemeldung.zeit) : null;
  const lmFaellig = laufend && (lmMin === null ? minutenSeit(e.beginn) >= LAGEMELDUNG_FAELLIG_MIN : lmMin >= LAGEMELDUNG_FAELLIG_MIN);
  const kennzahlen = `
    <section class="kennzahlen">
      <div class="kz gross">
        <span class="kz-titel">Ist-Stärke im Einsatz</span>
        <b class="kz-wert zahl">${esc(staerkeText(c.ist))}</b>
        <span class="kz-text">B IV / B III / B I / Gesamt · Fahrzeuge Status 3 und 4${summe(c.einsatzzentrale) ? " + Einsatzzentrale" : ""}</span>
      </div>
      <a class="kz" href="#/einsatz/${id}/nachalarmierung">
        <span class="kz-titel">Reserve · unterwegs</span>
        <b class="kz-wert zahl">${reserve}</b>
        <span class="kz-text">${unterwegs} auf Anmarsch${nachalarmiert ? ` · ${nachalarmiert} nachalarmiert` : ""}</span>
      </a>
      <a class="kz" href="#/einsatz/${id}/fahrzeuge">
        <span class="kz-titel">Fahrzeuge Status 3 und 4</span>
        <b class="kz-wert zahl">${c.fahrzeuge_im_einsatz}</b>
        <span class="kz-text">von ${c.fahrzeuge.length}</span>
      </a>
      <a class="kz ${c.meldestellen_offen ? "warn" : ""}" href="#/einsatz/${id}/etb">
        <span class="kz-titel">Meldestellen offen</span>
        <b class="kz-wert zahl">${c.meldestellen_offen}</b>
        <span class="kz-text">${c.meldestellen_gesamt ? `von ${c.meldestellen_gesamt}` : "keine Liste"}</span>
      </a>
      <button class="kz ${lmFaellig ? "warn" : ""}" type="button" ${laufend ? 'data-aktion="lagemeldung"' : "disabled"}>
        <span class="kz-titel">Letzte Lagemeldung</span>
        <b class="kz-wert zahl">${lmMin === null ? "–" : lmMin}</b>
        <span class="kz-text">${lmMin === null ? "noch keine" : "min her"}${lmFaellig ? " – fällig" : ""}</span>
      </button>
    </section>`;

  // Fahrzeuge: Status 4, dann 3, dann der Rest
  const rang = (o) => (o.status === 4 ? 0 : o.status === 3 ? 1 : 2);
  const fz = [...c.fahrzeuge].sort((a, b) => rang(a) - rang(b) || a.bezeichnung.localeCompare(b.bezeichnung, "de", { numeric: true }));
  const aktiv = fz.filter((o) => IM_EINSATZ.includes(o.status));
  const ruhend = fz.filter((o) => !IM_EINSATZ.includes(o.status));
  const klappen = fz.length > ZUKLAPPEN_AB && ruhend.length > 0;
  const sichtbar = klappen && !alleZeigen ? aktiv : fz;
  const kachel = (o) => {
    // Soll-Hinweis nur, wenn das Fahrzeug im Einsatz ist (Status 3/4) – unbesetzt auf Wache wäre er nur Rauschen
    const abw = IM_EINSATZ.includes(o.status) && o.sollstaerke && !gleich(o.sollstaerke, o.staerke);
    return `
      <button class="fzk ${o.status === 4 ? "s4" : o.status === 3 ? "s3" : ""}" type="button" data-fz="${o.id}">
        ${statusFeld(o.status)}
        <span class="fzk-name">${esc(o.bezeichnung)}</span>
        <span class="fzk-stk zahl">${esc(staerkeText(o.staerke))}</span>
        ${abw ? `<span class="fzk-soll zahl">Soll ${esc(`${o.sollstaerke.b4}/${o.sollstaerke.b3}/${o.sollstaerke.b1}`)}</span>` : ""}
        ${o.abschnitt_name ? `<span class="fzk-ab">${esc(o.abschnitt_name)}</span>` : ""}
      </button>`;
  };
  const fahrzeuge = `
    <section class="cp-block">
      <div class="cp-kopf"><h2>Fahrzeuge</h2><span class="meta">${laufend ? "Antippen: Status und Stärke ändern" : ""}</span>
        <a class="cp-link" href="#/einsatz/${id}/fahrzeuge">Liste bearbeiten</a></div>
      ${fz.length ? `<div class="fz-raster">${sichtbar.map(kachel).join("")}</div>` : `<p class="text-2">Noch keine Fahrzeuge in der Liste.</p>`}
      ${klappen ? `<button class="mehr-zeigen" type="button" data-alle>${alleZeigen ? "Nur Status 3 und 4 zeigen"
        : `+ ${ruhend.length} weitere Fahrzeuge (${[...new Set(ruhend.map((o) => o.status ?? "–"))].sort().map((s) => `Status ${s}`).join(", ")}) anzeigen`}</button>` : ""}
    </section>`;

  const abr = `
    <section class="cp-block">
      <div class="cp-kopf"><h2>Abrollbehälter</h2><a class="cp-link" href="#/einsatz/${id}/abrollbehaelter">Liste bearbeiten</a></div>
      ${c.abrollbehaelter.length ? `<div class="ab-raster">${c.abrollbehaelter.map((o) => `
        <button class="fzk ab ${o.status === 4 ? "s4" : o.status === 3 ? "s3" : ""}" type="button" data-fz="${o.id}">
          ${statusFeld(o.status)}<span class="fzk-name">${esc(o.bezeichnung)}</span></button>`).join("")}</div>`
        : `<p class="text-2">Noch keine Abrollbehälter in der Liste.</p>`}
    </section>`;

  const bereiche = `
    <nav class="cp-bereiche">
      <a class="knopf" href="#/einsatz/${id}/abschnitte">Einsatzabschnitte <span>${d.abschnitte.anzahl || ""}</span></a>
      <a class="knopf" href="#/einsatz/${id}/etb">Einsatztagebuch <span>${d.etb.eintraege.length || ""}</span></a>
      <a class="knopf" href="#/einsatz/${id}/nachalarmierung">Nachalarmierung</a>
      <a class="knopf" href="#/einsatz/${id}/atemschutz">Atemschutz</a>
      <a class="knopf" href="#/einsatz/${id}/nachschub">Nachschub</a>
    </nav>`;

  main.innerHTML = ctx.einsatzLeiste() + `<div class="cockpit">${kennzahlen}${fahrzeuge}${abr}${bereiche}</div>`;

  main.querySelector("[data-alle]")?.addEventListener("click", () => { alleZeigen = !alleZeigen; zeigeCockpit(main, ctx); });
  main.querySelectorAll("[data-fz]").forEach((b) => b.addEventListener("click", () => {
    if (!laufend) return toast("Der Einsatz ist beendet – nur Ansicht.");
    const o = [...c.fahrzeuge, ...c.abrollbehaelter].find((x) => x.id === Number(b.dataset.fz));
    if (o) schnellDialog(ctx, o);
  }));

  // Minutenanzeige aktuell halten
  clearInterval(takt);
  takt = setInterval(() => {
    if (!document.body.contains(main.querySelector(".cockpit"))) { clearInterval(takt); return; }
    if (!document.querySelector("#sheet-huelle:not([hidden])")) zeigeCockpit(main, ctx);
  }, 60000);
}

// ---- Status und Stärke in einem Fenster ------------------------------------------
function schnellDialog(ctx, o) {
  const istFz = o.kategorie_key === "fahrzeuge";
  let akt = { ...o };
  const sheet = dialog({
    titel: o.bezeichnung,
    sub: [o.funkrufname, o.abschnitt_name ? `Abschnitt ${o.abschnitt_name}` : ""].filter(Boolean).join(" · ") || (istFz ? "Fahrzeug" : "Abrollbehälter"),
    koerper: `
      <div class="feldgruppe"><label>Status</label>
        <div class="st-wahl" style="grid-template-columns:repeat(${STATUS_ERLAUBT[o.kategorie_key].length},1fr)">${STATUS_ERLAUBT[o.kategorie_key].map((s) => `
          <button type="button" data-st="${s}" style="--st:${STATUSFARBE[s]}" aria-pressed="${s === o.status}">${s}</button>`).join("")}</div></div>
      ${istFz ? `<div class="feldgruppe"><label>Stärke (Ist) ${o.sollstaerke ? `<span class="text-2">· Soll ${o.sollstaerke.b4}/${o.sollstaerke.b3}/${o.sollstaerke.b1}</span>` : ""}</label>
        <div class="stk-wahl">${STAERKE_FUNKTIONEN.map((f) => `
          <div class="stk-zeile"><span>${f.name}</span>
            <button class="knopf" type="button" data-stk="${f.key}|-1" aria-label="${f.name} minus">−</button>
            <b class="zahl" data-wert="${f.key}">${o.staerke?.[f.key] ?? 0}</b>
            <button class="knopf" type="button" data-stk="${f.key}|1" aria-label="${f.name} plus">+</button></div>`).join("")}
          <div class="stk-summe">Gesamt <b class="zahl" data-gesamt>${summe(o.staerke || {})}</b></div>
        </div></div>` : ""}
      <div class="meldung fehler" data-meldung hidden></div>`,
    fuss: `<a class="knopf knopf-flach" href="#/einsatz/${ctx.daten().einsatz.id}/${o.kategorie_key}" data-details>Details</a>
      <span class="summe"></span><button class="knopf knopf-primaer knopf-gross" type="button" data-schliessen>Fertig</button>`,
  });
  const fehler = (m) => { const me = sheet.querySelector("[data-meldung]"); me.textContent = m; me.hidden = false; };
  let kette = Promise.resolve();
  const ausfuehren = (fn) => { kette = kette.then(fn).catch((err) => fehler(err.message)); return kette; };

  sheet.querySelectorAll("[data-st]").forEach((b) => b.addEventListener("click", () => ausfuehren(async () => {
    const st = Number(b.dataset.st);
    await api.objektStatus(o.id, st);
    akt.status = st;
    sheet.querySelectorAll("[data-st]").forEach((x) => x.setAttribute("aria-pressed", Number(x.dataset.st) === st));
  })));
  sheet.querySelectorAll("[data-stk]").forEach((b) => b.addEventListener("click", () => ausfuehren(async () => {
    const [funktion, delta] = b.dataset.stk.split("|");
    const r = await api.objektStaerke(o.id, { funktion, delta: Number(delta) });
    akt = r?.staerke ? r : { ...akt, staerke: { ...akt.staerke, [funktion]: (akt.staerke?.[funktion] || 0) + Number(delta) } };
    for (const f of STAERKE_FUNKTIONEN) sheet.querySelector(`[data-wert="${f.key}"]`).textContent = akt.staerke[f.key];
    sheet.querySelector("[data-gesamt]").textContent = summe(akt.staerke);
  })));
  sheet.querySelector("[data-details]").addEventListener("click", () => dialogSchliessen(true));
  // Nach dem Schließen frisch laden (Kennzahlen, Sortierung)
  document.addEventListener("dialog-geschlossen", () => { kette.then(() => ctx.neuLaden()); }, { once: true });
}
