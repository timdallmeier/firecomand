// Rolle (Supervisor EZ / Lagedienstführer) und Funktion (B III / B IV) der bearbeitenden Person.
// Gemeinsame Auswahlfelder für „Neuer Einsatz“, „Wer bearbeitet den Einsatz?“ und die Übergabe.

import { ROLLEN, STAERKE_FUNKTIONEN, rolleName } from "./daten/struktur.js";
import { esc } from "./ui.js";

const KEY = "firecommand.rolle";
const FUNKTIONEN = STAERKE_FUNKTIONEN.filter((f) => f.key === "b3" || f.key === "b4").reverse();   // B III, B IV

/** Die Funktion ergibt sich fest aus der Rolle: Supervisor EZ = B III, Lagedienstführer = B IV. */
export const FUNKTION_DER_ROLLE = { supervisor: "b3", ldf: "b4" };
const mitFunktion = (rolle) => ({ rolle, funktion: FUNKTION_DER_ROLLE[rolle] });

/** Zuletzt gewählte Rolle dieses Geräts – Vorgabe: Supervisor EZ (B III) */
export function letzteRolle() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "null");
    if (v && ROLLEN.some((r) => r.key === v.rolle)) return mitFunktion(v.rolle);
  } catch { /* egal */ }
  return mitFunktion("supervisor");
}
export function merkeRolle(rolle, funktion) {
  try { localStorage.setItem(KEY, JSON.stringify({ rolle, funktion })); } catch { /* egal */ }
}

export function rolleFelder(vorgabe, praefix = "rf") {
  const fn = (k) => FUNKTIONEN.find((f) => f.key === FUNKTION_DER_ROLLE[k])?.name || "";
  return `
    <div class="feldgruppe"><label>Rolle</label><div class="seg rolle-seg" data-${praefix}-rolle>
      ${ROLLEN.map((r) => `<button type="button" data-k="${r.key}" aria-pressed="${r.key === vorgabe.rolle}">${esc(r.name)} <span class="seg-zusatz">${esc(fn(r.key))}</span></button>`).join("")}</div></div>`;
}

/** Bindet die Auswahl; liefert eine Funktion, die { rolle, funktion } zurückgibt (Funktion fest aus der Rolle). */
export function rolleBinden(wurzel, vorgabe, praefix = "rf", beiAenderung = () => {}) {
  let wert = mitFunktion(vorgabe.rolle);
  wurzel.querySelectorAll(`[data-${praefix}-rolle] [data-k]`).forEach((b) => b.addEventListener("click", () => {
    wert = mitFunktion(b.dataset.k);
    wurzel.querySelectorAll(`[data-${praefix}-rolle] [data-k]`).forEach((x) => x.setAttribute("aria-pressed", x === b));
    beiAenderung({ ...wert });
  }));
  return () => ({ ...wert });
}

/** „Name · Rolle, Funktion“ für Anzeige */
export function personKurz(e) {
  const zusatz = [rolleName(e.bearbeiter_rolle), STAERKE_FUNKTIONEN.find((f) => f.key === e.bearbeiter_funktion)?.name].filter(Boolean).join(", ");
  return e.bearbeiter ? `${e.bearbeiter}${zusatz ? ` · ${zusatz}` : ""}` : "kein Bearbeiter";
}
export function personText(p) {
  const zusatz = [rolleName(p.rolle), STAERKE_FUNKTIONEN.find((f) => f.key === p.funktion)?.name].filter(Boolean).join(", ");
  return `${p.name}${zusatz ? ` (${zusatz})` : " (Rolle nicht angegeben)"}`;
}
