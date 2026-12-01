// Rolle (Supervisor EZ / Lagedienstführer) und Funktion (B III / B IV) der bearbeitenden Person.
// Gemeinsame Auswahlfelder für „Neuer Einsatz“, „Wer bearbeitet den Einsatz?“ und die Übergabe.

import { ROLLEN, STAERKE_FUNKTIONEN, rolleName } from "./daten/struktur.js";
import { esc } from "./ui.js";

const KEY = "firecommand.rolle";
const FUNKTIONEN = STAERKE_FUNKTIONEN.filter((f) => f.key === "b3" || f.key === "b4").reverse();   // B III, B IV

/** Zuletzt gewählte Rolle/Funktion dieses Geräts – Vorgabe: Supervisor EZ, B III */
export function letzteRolle() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "null");
    if (v && ROLLEN.some((r) => r.key === v.rolle) && ["b3", "b4"].includes(v.funktion)) return v;
  } catch { /* egal */ }
  return { rolle: "supervisor", funktion: "b3" };
}
export function merkeRolle(rolle, funktion) {
  try { localStorage.setItem(KEY, JSON.stringify({ rolle, funktion })); } catch { /* egal */ }
}

export function rolleFelder(vorgabe, praefix = "rf") {
  return `
    <div class="zwei-spalten">
      <div class="feldgruppe"><label>Rolle</label><div class="seg" data-${praefix}-rolle>
        ${ROLLEN.map((r) => `<button type="button" data-k="${r.key}" aria-pressed="${r.key === vorgabe.rolle}">${esc(r.name)}</button>`).join("")}</div></div>
      <div class="feldgruppe"><label>Funktion</label><div class="seg" data-${praefix}-funktion>
        ${FUNKTIONEN.map((f) => `<button type="button" data-k="${f.key}" aria-pressed="${f.key === vorgabe.funktion}">${esc(f.name)}</button>`).join("")}</div></div>
    </div>`;
}

/** Bindet die Auswahl; liefert eine Funktion, die { rolle, funktion } zurückgibt. */
export function rolleBinden(wurzel, vorgabe, praefix = "rf", beiAenderung = () => {}) {
  const wert = { ...vorgabe };
  for (const feld of ["rolle", "funktion"]) {
    wurzel.querySelectorAll(`[data-${praefix}-${feld}] [data-k]`).forEach((b) => b.addEventListener("click", () => {
      wert[feld] = b.dataset.k;
      wurzel.querySelectorAll(`[data-${praefix}-${feld}] [data-k]`).forEach((x) => x.setAttribute("aria-pressed", x === b));
      beiAenderung({ ...wert });
    }));
  }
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
