// Lage-Cockpit: die Einsatzseite. Auf einen Blick die Kennzahlen, darunter Fahrzeuge und Abrollbehälter
// zum direkten Antippen (Status + Stärke), unten die Bereiche. Alles wird nur aus erfassten Werten berechnet.

import { api } from "./api.js";
import { FW_FUNKTIONEN, STAERKE_FUNKTIONEN, STATUS_ERLAUBT, funktionName, fwText, rdText, staerkeGesamt, staerkeText, sollText } from "./daten/struktur.js";
import { dialog, dialogSchliessen, esc, toast } from "./ui.js";
import { icon } from "./symbole.js";

const LAGEMELDUNG_FAELLIG_MIN = 30;
const ZUKLAPPEN_AB = 12;           // ab so vielen Fahrzeugen werden die „ruhenden“ zusammengeklappt
const IM_EINSATZ = [3, 4];

// Farben der Status – auf einen Blick, ohne zu lesen
export const STATUSFARBE = { 1: "#5f9bd6", 2: "#3fae7a", 3: "#d5a03b", 4: "#e0553f", 5: "#9b86d6", 6: "#7a8391", 7: "#5f9bd6", 8: "#5f9bd6", 9: "#7a8391" };
const statusFeld = (s) => `<span class="st-ziffer" style="background:${s === null || s === undefined ? "#3a4350" : STATUSFARBE[s]}">${s ?? "–"}</span>`;

const minutenSeit = (iso) => Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 60000));
const gleich = (a, b) => a && b && STAERKE_FUNKTIONEN.every((f) => (a[f.key] || 0) === (b[f.key] || 0));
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
        <div class="ist-felder">
          <div class="ist-feld"><div class="ist-kopf"><b>Feuerwehr</b><span>B IV / B III / B I / Gesamt</span></div>
            <b class="ist-wert zahl">${esc(fwText(c.ist))}</b></div>
          <div class="ist-feld rd"><div class="ist-kopf"><b>Rettungsdienst</b><span>NotSan / RettSan / Gesamt</span></div>
            <b class="ist-wert zahl">${esc(rdText(c.ist))}</b></div>
        </div>
      </div>
      <a class="kz" href="#/einsatz/${id}/nachalarmierung">
        <span class="kz-titel">Reserve auf Wache</span>
        <b class="kz-wert zahl">${reserve}${c.reserve.ns ? `<small class="kz-neben">+ ${c.reserve.ns} NotSan</small>` : ""}</b>
        <span class="kz-text">${[`${unterwegs + (c.auf_anmarsch.ns || 0)} unterwegs`, summe(c.eingesetzt) ? `${summe(c.eingesetzt)} eingesetzt` : "",
          summe(c.in_ruhe) ? `${summe(c.in_ruhe)} in Ruhe seit ${new Date(c.ruhe[0]?.zeit || Date.now()).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}` : ""].filter(Boolean).join(" · ")}</span>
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
        <span class="fzk-name">${esc(o.bezeichnung).replace(/-/g, "\u2011")}</span>
        <span class="fzk-stk zahl">${esc(staerkeText(o.staerke))}</span>
        ${abw ? `<span class="fzk-soll zahl">Soll ${esc(sollText(o.sollstaerke))}</span>` : ""}
        ${o.abschnitt_name ? `<span class="fzk-ab">${esc(o.abschnitt_name)}</span>` : ""}
      </button>`;
  };
  // Einsatzzentrale: „wie ein Fahrzeug, nur ohne Fahrzeug“ – immer vorn, zählt in die Ist-Stärke
  const ezKachel = `
      <button class="fzk ez" type="button" data-ez>
        <span class="st-ziffer ez-symbol" aria-hidden="true">${icon("kraefte", 26)}</span>
        <span class="fzk-name">Einsatz&shy;zentrale</span>
        <span class="fzk-stk zahl">${esc(staerkeText(c.einsatzzentrale))}</span>
      </button>`;
  const fahrzeuge = `
    <section class="cp-block">
      <div class="cp-kopf"><h2>Fahrzeuge</h2><span class="meta">${laufend ? "Antippen: Status und Besatzung" : ""}</span>
        <a class="cp-link" href="#/einsatz/${id}/fahrzeuge">Liste bearbeiten</a></div>
      <div class="fz-raster">${ezKachel}${sichtbar.map(kachel).join("")}</div>
      ${fz.length ? "" : `<p class="text-2">Noch keine Fahrzeuge in der Liste.</p>`}
      ${klappen ? `<button class="mehr-zeigen" type="button" data-alle>${alleZeigen ? "Nur Status 3 und 4 zeigen"
        : `+ ${ruhend.length} weitere Fahrzeuge (${[...new Set(ruhend.map((o) => o.status ?? "–"))].sort().map((s) => `Status ${s}`).join(", ")}) anzeigen`}</button>` : ""}
    </section>`;

  const abr = `
    <section class="cp-block">
      <div class="cp-kopf"><h2>Abrollbehälter</h2><a class="cp-link" href="#/einsatz/${id}/abrollbehaelter">Liste bearbeiten</a></div>
      ${c.abrollbehaelter.length ? `<div class="ab-raster">${c.abrollbehaelter.map((o) => `
        <button class="fzk ab ${o.status === 4 ? "s4" : o.status === 3 ? "s3" : ""}" type="button" data-fz="${o.id}">
          ${statusFeld(o.status)}<span class="fzk-name">${esc(o.bezeichnung).replace(/-/g, "\u2011")}</span></button>`).join("")}</div>`
        : `<p class="text-2">Noch keine Abrollbehälter in der Liste.</p>`}
    </section>`;

  const bereiche = `
    <nav class="cp-bereiche">
      <a class="knopf" href="#/einsatz/${id}/abschnitte">Einsatzabschnitte <span>${d.abschnitte.anzahl || ""}</span></a>
      <a class="knopf" href="#/einsatz/${id}/etb">Einsatztagebuch</a>
      <a class="knopf" href="#/einsatz/${id}/nachalarmierung">Nachalarmierung</a>
      <a class="knopf" href="#/einsatz/${id}/atemschutz">Atemschutz</a>
      <a class="knopf" href="#/einsatz/${id}/nachschub">Nachschub</a>
    </nav>`;

  main.innerHTML = ctx.einsatzLeiste() + `<div class="cockpit">${kennzahlen}${fahrzeuge}${abr}${bereiche}</div>`;

  main.querySelector("[data-ez]")?.addEventListener("click", () => {
    if (!laufend) return toast("Der Einsatz ist beendet – nur Ansicht.");
    ezDialog(ctx);
  });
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

// ---- Fahrzeug: Status und Besatzung in einem Fenster ---------------------------------
// Besatzung = Dienst (Zahlen) + Nachalarmiert (Namen). Kein + / − im Fenster: nachalarmierte Kräfte nur über
// „Besetzen“ (Namen an-/abwählen), die Dienst-Besatzung bewusst über „Dienst-Besatzung anpassen“.
const nullStaerke = () => ({ b4: 0, b3: 0, b1: 0, ns: 0 });
function zahlenZeile(s) {
  return `<div class="bs-zahlen">${FW_FUNKTIONEN.map((f) => `<div><span>${f.name}</span><b class="zahl">${s?.[f.key] || 0}</b></div>`).join("")}
    <div class="ges"><span>Gesamt</span><b class="zahl">${summe(s || {})}</b></div>
    <div class="ns"><span>NotSan</span><b class="zahl">${s?.ns || 0}</b></div></div>`;
}
function sollHinweis(soll, ist) {
  if (!soll) return "";
  const fehlt = STAERKE_FUNKTIONEN.filter((f) => (ist?.[f.key] || 0) < (soll[f.key] || 0)).map((f) => `${(soll[f.key] || 0) - (ist?.[f.key] || 0)} ${f.name}`);
  const mehr = STAERKE_FUNKTIONEN.filter((f) => (ist?.[f.key] || 0) > (soll[f.key] || 0)).map((f) => `${(ist?.[f.key] || 0) - (soll[f.key] || 0)} ${f.name}`);
  return `<p class="bs-soll ${fehlt.length ? "warn-text" : ""}">Soll ${esc(sollText(soll))}${fehlt.length ? ` · fehlt: ${esc(fehlt.join(", "))}` : mehr.length ? ` · über Soll: ${esc(mehr.join(", "))}` : " · vollständig"}</p>`;
}
function besatzungTeil(ctx, ziel) {
  const c = ctx.daten().cockpit;
  const o = ziel ? c.fahrzeuge.find((x) => x.id === ziel.id) || ziel : null;
  const gesamt = o ? o.staerke : c.einsatzzentrale;
  const dienst = o ? o.dienst : c.ez_dienst;
  const namen = c.personal.filter((p) => !p.ab && (o ? p.ort.art === "fahrzeug" && p.ort.objekt_id === o.id : p.ort.art === "ez"));
  const reserve = c.personal.filter((p) => !p.ab && p.ort.art === "reserve").length;
  return `
    <div class="feldgruppe"><label>Besatzung</label>${zahlenZeile(gesamt)}${sollHinweis(o ? o.sollstaerke : null, gesamt)}</div>
    <div class="bs-teile">
      <div><span class="text-2">Dienst</span> <b class="zahl">${esc(staerkeText(dienst || nullStaerke()))}</b></div>
      <div><span class="text-2">Nachalarmiert</span> ${namen.length ? namen.map((p) => `<span class="bs-name ${p.funktion === "ns" ? "ns" : ""}"><span class="pers-fkt">${esc(funktionName(p.funktion))}</span>${esc(p.name)}</span>`).join("") : `<span class="text-2">niemand</span>`}</div>
    </div>
    <div class="bs-knoepfe">
      <button class="knopf knopf-primaer knopf-gross" type="button" data-besetzen>${o ? "Fahrzeug besetzen" : "Einsatzzentrale besetzen"} <span class="bs-zusatz">${namen.length} drauf · ${reserve} in Reserve</span></button>
      <button class="knopf" type="button" data-dienst>Dienst-Besatzung anpassen</button>
    </div>`;
}
function besatzungBinden(ctx, sheet, o) {
  const wieder = () => (o ? schnellDialog(ctx, ctx.daten().cockpit.fahrzeuge.find((x) => x.id === o.id) || o) : ezDialog(ctx));
  sheet.querySelector("[data-besetzen]")?.addEventListener("click", () => besetzenDialog(ctx, o, wieder));
  sheet.querySelector("[data-dienst]")?.addEventListener("click", () => dienstDialog(ctx, o, wieder));
}

export function schnellDialog(ctx, o) {
  const istFz = o.kategorie_key === "fahrzeuge";
  const sheet = dialog({
    titel: o.bezeichnung,
    sub: [o.funkrufname, o.erstausruecker ? "Erstausrücker" : "", o.abschnitt_name ? `Abschnitt ${o.abschnitt_name}` : ""].filter(Boolean).join(" · ") || (istFz ? "Fahrzeug" : "Abrollbehälter"),
    klasse: istFz ? "sheet-gross" : "",
    koerper: `
      <div class="feldgruppe"><label>Status</label>
        <div class="st-wahl" style="grid-template-columns:repeat(${STATUS_ERLAUBT[o.kategorie_key].length},1fr)">${STATUS_ERLAUBT[o.kategorie_key].map((s) => `
          <button type="button" data-st="${s}" style="--st:${STATUSFARBE[s]}" aria-pressed="${s === o.status}">${s}</button>`).join("")}</div></div>
      ${istFz ? besatzungTeil(ctx, o) : ""}
      <div class="meldung fehler" data-meldung hidden></div>`,
    fuss: `<a class="knopf knopf-flach" href="#/einsatz/${ctx.daten().einsatz.id}/${o.kategorie_key}" data-details>Details</a>
      <span class="summe"></span><button class="knopf knopf-primaer knopf-gross" type="button" data-schliessen>Fertig</button>`,
  });
  const fehler = (m) => { const me = sheet.querySelector("[data-meldung]"); me.textContent = m; me.hidden = false; };
  let kette = Promise.resolve();
  sheet.querySelectorAll("[data-st]").forEach((b) => b.addEventListener("click", () => {
    kette = kette.then(async () => {
      const st = Number(b.dataset.st);
      await api.objektStatus(o.id, st);
      sheet.querySelectorAll("[data-st]").forEach((x) => x.setAttribute("aria-pressed", Number(x.dataset.st) === st));
    }).catch((err) => fehler(err.message));
  }));
  sheet.querySelector("[data-details]").addEventListener("click", () => dialogSchliessen(true));
  if (istFz) besatzungBinden(ctx, sheet, o);
  document.addEventListener("dialog-geschlossen", () => { kette.then(() => ctx.neuLaden()); }, { once: true });
}

function ezDialog(ctx) {
  const sheet = dialog({
    titel: "Einsatzzentrale",
    sub: "Kräfte ohne Fahrzeug · zählen in die Ist-Stärke. Dienst startet mit 0/1/4 (Supervisor inklusive).",
    klasse: "sheet-gross",
    koerper: `${besatzungTeil(ctx, null)}<div class="meldung fehler" data-meldung hidden></div>`,
    fuss: `<span class="summe"></span><button class="knopf knopf-primaer knopf-gross" type="button" data-schliessen>Fertig</button>`,
  });
  besatzungBinden(ctx, sheet, null);
  document.addEventListener("dialog-geschlossen", () => ctx.neuLaden(), { once: true });
}

/** „Besetzen“: Namen an- und abwählen. Angehakt = drauf, abgewählt = zurück in die Reserve. */
function besetzenDialog(ctx, o, zurueck) {
  const c = ctx.daten().cockpit;
  const auf = (p) => !p.ab && (o ? p.ort.art === "fahrzeug" && p.ort.objekt_id === o.id : p.ort.art === "ez");
  const wahl = c.personal.filter((p) => auf(p) || (!p.ab && p.ort.art === "reserve"));
  const uhr = (iso) => (iso ? new Date(iso).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) : "?");
  const sheet = dialog({
    titel: o ? `${o.bezeichnung} besetzen` : "Einsatzzentrale besetzen",
    sub: "Nachalarmierte Kräfte antippen: angehakt = drauf, abwählen = zurück in die Reserve.",
    klasse: "sheet-gross",
    koerper: `${wahl.length ? STAERKE_FUNKTIONEN.map((f) => {
      const l = wahl.filter((p) => p.funktion === f.key);
      return l.length ? `<h3 class="pers-titel">${f.name} <span>${l.length}</span></h3><div class="wahl-raster">${l.map((p) => `
        <button class="wahl-knopf ${f.rd ? "rd" : ""}" type="button" aria-pressed="${auf(p)}" data-wahl="${p.id}"><b>${esc(p.name)}</b>
          <span class="text-2">${auf(p) ? "drauf" : `Reserve · da seit ${uhr(p.an)}`}</span></button>`).join("")}</div>` : "";
    }).join("") : `<p class="text-2">Niemand in der Reserve auf Wache. Kräfte zuerst in der Nachalarmierung mit „+ Kraft eingetroffen“ anlegen.</p>`}
      <div class="meldung fehler" data-meldung hidden></div>`,
    fuss: `<button class="knopf" type="button" data-zurueck>Zurück</button>
      <button class="knopf knopf-primaer knopf-gross" type="button" data-ok>Übernehmen</button>`,
  });
  const gewaehlt = () => [...sheet.querySelectorAll("[data-wahl][aria-pressed=true]")].map((b) => Number(b.dataset.wahl));
  sheet.querySelectorAll("[data-wahl]").forEach((b) => b.addEventListener("click", () => {
    b.setAttribute("aria-pressed", String(b.getAttribute("aria-pressed") !== "true"));
    sheet.querySelector("[data-ok]").textContent = `Übernehmen (${gewaehlt().length} drauf)`;
  }));
  sheet.querySelector("[data-zurueck]").addEventListener("click", zurueck);
  sheet.querySelector("[data-ok]").addEventListener("click", async () => {
    try {
      const r = await api.besatzungSetzen(o ? o.id : null, gewaehlt());
      ctx.datenSetzen?.(r);
      zurueck();
    } catch (err) { const me = sheet.querySelector("[data-meldung]"); me.textContent = err.message; me.hidden = false; }
  });
}

/** Dienst-Besatzung bewusst anpassen (Unter- oder Überdeckung) – nur hier gibt es + / −. */
function dienstDialog(ctx, o, zurueck) {
  const c = ctx.daten().cockpit;
  const akt = o ? c.fahrzeuge.find((x) => x.id === o.id) || o : null;
  let dienst = { ...nullStaerke(), ...(akt ? akt.dienst : c.ez_dienst) };
  const sheet = dialog({
    titel: `Dienst-Besatzung ${o ? o.bezeichnung : "Einsatzzentrale"}`,
    sub: "Nur Kräfte im Dienst (ohne Namen). Nachalarmierte Kräfte bitte über „Besetzen“.",
    koerper: `<div class="stk-wahl">${STAERKE_FUNKTIONEN.map((f) => `
      <div class="stk-zeile ${f.rd ? "rd" : ""}"><span>${f.name}</span>
        <button class="knopf" type="button" data-stk="${f.key}|-1" aria-label="${f.name} minus">−</button>
        <b class="zahl" data-wert="${f.key}">${dienst[f.key]}</b>
        <button class="knopf" type="button" data-stk="${f.key}|1" aria-label="${f.name} plus">+</button></div>`).join("")}
      </div>${akt?.sollstaerke ? `<p class="text-2">Soll ${esc(sollText(akt.sollstaerke))}</p>` : ""}
      <div class="meldung fehler" data-meldung hidden></div>`,
    fuss: `<span class="summe"></span><button class="knopf knopf-primaer knopf-gross" type="button" data-fertig>Fertig</button>`,
  });
  let kette = Promise.resolve();
  sheet.querySelectorAll("[data-stk]").forEach((b) => b.addEventListener("click", () => {
    kette = kette.then(async () => {
      const [f, delta] = b.dataset.stk.split("|");
      if (o) await api.objektStaerke(o.id, { funktion: f, delta: Number(delta) });
      else await api.einsatzzentrale(f, Number(delta));
      dienst[f] += Number(delta);
      sheet.querySelector(`[data-wert="${f}"]`).textContent = dienst[f];
      sheet.querySelector("[data-meldung]").hidden = true;
    }).catch((err) => { const me = sheet.querySelector("[data-meldung]"); me.textContent = err.message; me.hidden = false; });
  }));
  sheet.querySelector("[data-fertig]").addEventListener("click", () => kette.then(async () => { ctx.datenSetzen?.(await api.uebersicht()); zurueck(); }));
}
