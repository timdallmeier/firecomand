// Nachalarmierung (FACT24): Rückmeldungen dienstfreier Kräfte – nachalarmiert → auf Anmarsch → Reserve auf Wache.
// Kräfte im Einsatz zählen über ihr Fahrzeug; ohne Fahrzeug nur die Einsatzzentrale (eigene Zeile).

import { api } from "./api.js";
import { STAERKE_FUNKTIONEN, staerkeGesamt, staerkeText } from "./daten/struktur.js";
import { icon } from "./symbole.js";
import { esc, toast } from "./ui.js";

const uhr = (iso) => new Date(iso).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
const SPALTEN = [
  { key: "nachalarmiert", name: "Nachalarmiert" },
  { key: "auf_anmarsch", name: "Auf Anmarsch" },
  { key: "auf_wache", name: "Reserve auf Wache" },
];
const COCKPIT = { nachalarmiert: "nachalarmiert", auf_anmarsch: "auf_anmarsch", auf_wache: "reserve" };

let kette = Promise.resolve();

export function zeigeNachalarmierung(main, ctx) {
  const d = ctx.daten();
  const c = d.cockpit;
  const laufend = d.einsatz.status === "laufend";
  const zaehler = (wert, attr) => `
    <div class="zaehler">
      ${laufend ? `<button class="knopf" type="button" ${attr}|-1" aria-label="minus">−</button>` : ""}
      <b class="zahl">${wert}</b>
      ${laufend ? `<button class="knopf" type="button" ${attr}|1" aria-label="plus">+</button>` : ""}
    </div>`;

  main.innerHTML = `
    ${ctx.einsatzLeiste()}
    <div class="seitenkopf">
      <span class="kachel-icon gross">${icon("kraefte", 26)}</span>
      <div><h1 class="seitentitel">Nachalarmierung</h1>
        <div class="text-2">Rückmeldungen über FACT24 · Kräfte im Einsatz zählen über ihr Fahrzeug</div></div>
      ${laufend ? `<button class="knopf knopf-primaer knopf-gross" type="button" data-fact24 style="margin-left:auto">FACT24 ausgelöst</button>` : ""}
    </div>
    ${c.fact24.length ? `<p class="text-2 f24-liste">Ausgelöst: ${c.fact24.map((x) => `<b>${esc(uhr(x.zeit))} Uhr</b>${x.von ? ` (${esc(x.von)})` : ""}`).join(" · ")}</p>`
      : `<p class="text-2 f24-liste">FACT24 wurde in diesem Einsatz noch nicht ausgelöst.</p>`}

    <section class="na-raster">
      <div class="na-kopf"><span></span>${SPALTEN.map((s, i) => `<span>${esc(s.name)}</span>${i < 2 ? "<span></span>" : ""}`).join("")}</div>
      ${STAERKE_FUNKTIONEN.map((f) => {
        const kat = `kraefte_${f.key}`;
        const w = (s) => c[COCKPIT[s]][f.key];
        return `<div class="na-zeile">
          <span class="na-fkt">${f.name}</span>
          ${zaehler(w("nachalarmiert"), `data-schnell="${kat}|nachalarmiert`)}
          ${laufend ? `<button class="knopf na-pfeil" type="button" data-weiter="${kat}|nachalarmiert|auf_anmarsch" ${w("nachalarmiert") ? "" : "disabled"}>zugesagt →</button>` : "<span></span>"}
          ${zaehler(w("auf_anmarsch"), `data-schnell="${kat}|auf_anmarsch`)}
          ${laufend ? `<button class="knopf na-pfeil" type="button" data-weiter="${kat}|auf_anmarsch|auf_wache" ${w("auf_anmarsch") ? "" : "disabled"}>eingetroffen →</button>` : "<span></span>"}
          <div class="na-reserve">
            ${zaehler(w("auf_wache"), `data-schnell="${kat}|auf_wache`)}
            ${laufend ? `<button class="knopf knopf-flach" type="button" data-eingesetzt="${kat}" ${w("auf_wache") ? "" : "disabled"}>eingesetzt</button>` : ""}
          </div>
        </div>`;
      }).join("")}
      <div class="na-zeile summe">
        <span class="na-fkt">Gesamt</span>
        ${SPALTEN.map((s, i) => `<b class="zahl na-summe">${esc(staerkeText(c[COCKPIT[s.key]]))}</b>${i < 2 ? "<span></span>" : ""}`).join("")}
      </div>
    </section>
    <p class="text-2">„eingesetzt“ nimmt eine Kraft aus der Reserve – danach bitte beim Fahrzeug in der Stärke eintragen.</p>

    <section class="etb-block">
      <div class="bereich-kopf"><h2>Einsatzzentrale</h2><span class="meta">ohne Fahrzeug · zählt in die Ist-Stärke</span></div>
      <div class="ez-raster">
        ${STAERKE_FUNKTIONEN.map((f) => `<div class="ez-feld"><span>${f.name}</span>${zaehler(c.einsatzzentrale[f.key], `data-ez="${f.key}`)}</div>`).join("")}
        <div class="ez-feld"><span>Gesamt</span><b class="zahl gross-zahl">${staerkeGesamt(c.einsatzzentrale)}</b></div>
      </div>
    </section>`;

  const lauf = (fn) => { kette = kette.then(fn).then((neu) => neu && ctx.aktualisiert(neu)).catch((err) => toast(err.message, "fehler")); };
  main.querySelector("[data-fact24]")?.addEventListener("click", () => lauf(async () => {
    const neu = await api.fact24Ausloesen();
    toast("FACT24-Auslösung im ETB vermerkt.");
    return neu;
  }));
  main.querySelectorAll("[data-weiter]").forEach((b) => b.addEventListener("click", () => {
    const [kat, von, nach] = b.dataset.weiter.split("|");
    lauf(() => api.umbuchen(kat, von, nach, 1));
  }));
  main.querySelectorAll("[data-eingesetzt]").forEach((b) => b.addEventListener("click", () => lauf(() => api.mengeAendern(b.dataset.eingesetzt, "auf_wache", -1))));
  main.querySelectorAll("[data-ez]").forEach((b) => b.addEventListener("click", () => {
    const [f, delta] = b.dataset.ez.split("|");
    lauf(() => api.einsatzzentrale(f, Number(delta)));
  }));
}
