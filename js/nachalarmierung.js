// Nachalarmierung (FACT24): Rückmeldungen dienstfreier Kräfte im Ablauf
// nachalarmiert → auf Anmarsch → Reserve auf Wache → eingesetzt.
// Spalten B IV / B III / B I / Gesamt. Eingesetzte Kräfte werden nur gezählt, keinem Fahrzeug zugeordnet.

import { api } from "./api.js";
import { STAERKE_FUNKTIONEN, staerkeGesamt, staerkeText } from "./daten/struktur.js";
import { icon } from "./symbole.js";
import { esc, toast } from "./ui.js";

const uhr = (iso) => new Date(iso).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
const ZEILEN = [
  { key: "nachalarmiert", name: "Nachalarmiert", cockpit: "nachalarmiert", weiter: { nach: "auf_anmarsch", text: "zugesagt" } },
  { key: "auf_anmarsch", name: "Auf Anmarsch", cockpit: "auf_anmarsch", weiter: { nach: "auf_wache", text: "eingetroffen" } },
  { key: "auf_wache", name: "Reserve auf Wache", cockpit: "reserve", weiter: { nach: "eingesetzt", text: "eingesetzt" }, wichtig: true },
  { key: "eingesetzt", name: "Eingesetzt", cockpit: "eingesetzt", weiter: { nach: "in_ruhe", text: "abgelöst" } },
  { key: "in_ruhe", name: "In Ruhezeit", cockpit: "in_ruhe", zurueck: { nach: "auf_wache", text: "einsatzbereit" }, gedaempft: true },
];

let kette = Promise.resolve();

export function zeigeNachalarmierung(main, ctx) {
  const d = ctx.daten();
  const c = d.cockpit;
  const laufend = d.einsatz.status === "laufend";

  const zelle = (z, f) => {
    const w = c[z.cockpit][f.key];
    return `<div class="na-zelle">
      ${laufend ? `<button class="knopf" type="button" data-schnell="kraefte_${f.key}|${z.key}|-1" aria-label="${esc(z.name)} ${f.name} minus" ${w ? "" : "disabled"}>−</button>` : ""}
      <b class="zahl">${w}</b>
      ${laufend ? `<button class="knopf" type="button" data-schnell="kraefte_${f.key}|${z.key}|1" aria-label="${esc(z.name)} ${f.name} plus">+</button>` : ""}
    </div>`;
  };
  const uebergang = (z, ziel, pfeil) => `
    <div class="na-uebergang">
      <span></span>
      ${STAERKE_FUNKTIONEN.map((f) => {
        const w = c[z.cockpit][f.key];
        return laufend ? `<button class="na-pfeil" type="button" data-weiter="kraefte_${f.key}|${z.key}|${ziel.nach}" ${w ? "" : "disabled"}
          aria-label="1 ${f.name} ${esc(ziel.text)}">${pfeil} ${esc(ziel.text)}</button>` : `<span class="na-pfeil-text">${pfeil}</span>`;
      }).join("")}
      <span></span>
    </div>`;
  const ruheGruppen = c.ruhe.length ? `<div class="na-ruhe">${c.ruhe.map((g) => `<span><b>seit ${esc(uhr(g.zeit))}</b> – ${
    STAERKE_FUNKTIONEN.filter((f) => g[f.key]).map((f) => `${g[f.key]} ${f.name}`).join(", ")}</span>`).join("")}</div>` : "";

  main.innerHTML = `
    ${ctx.einsatzLeiste()}
    <div class="seitenkopf">
      <span class="kachel-icon gross">${icon("kraefte", 26)}</span>
      <div><h1 class="seitentitel">Nachalarmierung</h1>
        <div class="text-2">Rückmeldungen über FACT24 · eingesetzte Kräfte werden nur gezählt</div></div>
    </div>
    <div class="f24-zeile">
      <span class="text-2">${c.fact24.length ? `Ausgelöst: ${c.fact24.map((x) => `<b>${esc(uhr(x.zeit))} Uhr</b>${x.von ? ` (${esc(x.von)})` : ""}`).join(" · ")}`
        : "FACT24 wurde in diesem Einsatz noch nicht ausgelöst."}</span>
      ${laufend ? `<button class="knopf knopf-primaer knopf-gross" type="button" data-fact24>FACT24 ausgelöst</button>` : ""}
    </div>

    <section class="na-tabelle">
      <div class="na-zeile na-kopfzeile"><span></span>${STAERKE_FUNKTIONEN.map((f) => `<span>${f.name}</span>`).join("")}<span>Gesamt</span></div>
      ${ZEILEN.map((z) => `
        <div class="na-zeile ${z.wichtig ? "wichtig" : ""} ${z.gedaempft ? "gedaempft" : ""}">
          <span class="na-name">${esc(z.name)}</span>
          ${STAERKE_FUNKTIONEN.map((f) => zelle(z, f)).join("")}
          <b class="na-gesamt zahl">${staerkeGesamt(c[z.cockpit])}</b>
        </div>
        ${z.key === "in_ruhe" ? ruheGruppen : ""}
        ${z.weiter ? uebergang(z, z.weiter, "↓") : ""}
        ${z.zurueck ? uebergang(z, z.zurueck, "↑") : ""}`).join("")}
    </section>
    <p class="text-2">Die Pfeile verschieben jeweils eine Kraft weiter. Mit − und + lässt sich jede Zahl direkt korrigieren.
      Abgelöste Kräfte von Fahrzeugen direkt bei „In Ruhezeit“ mit + eintragen. Eingesetzte Kräfte und Ruhezeit zählen nicht in die Ist-Stärke.</p>`;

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
}
