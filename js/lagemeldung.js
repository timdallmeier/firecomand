// Lagemeldung auf Knopfdruck: fertiger Text aus den erfassten Daten + drei kurzen eigenen Feldern.
// Es wird nichts ergänzt oder geschätzt – fehlende Angaben stehen als „nicht erfasst“ im Text.

import { api } from "./api.js";
import { staerkeText } from "./daten/struktur.js";
import { dialog, dialogSchliessen, esc, toast } from "./ui.js";

const uhr = (iso) => new Date(iso).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });

/** Baut den Text der Lagemeldung. eigene = { lage, massnahmen, nachforderungen } */
export function lagemeldungText(d, board, eigene, zeit = new Date().toISOString()) {
  const e = d.einsatz;
  const kr = d.bereiche.find((b) => b.key === "kraefte");
  const g = kr?.gruppen[0];
  const zeilen = [`Lagemeldung ${uhr(zeit)} Uhr – Einsatz ${e.nummer} · ${e.stichwort} · ${e.ort}`];
  if (eigene.lage?.trim()) zeilen.push(`Lage: ${eigene.lage.trim()}`);
  if (eigene.massnahmen?.trim()) zeilen.push(`Maßnahmen: ${eigene.massnahmen.trim()}`);

  // Kräfte je Status als Stärke B IV / B III / B I / Gesamt
  if (!g || g.gesamt === null) zeilen.push("Kräfte: nicht erfasst");
  else {
    const teile = kr.status.map((s) => {
      const st = Object.fromEntries(kr.kategorien.map((k) => [k.key, k.mengen[s.key] || 0]));
      const sum = Object.values(st).reduce((a, b) => a + b, 0);
      return sum ? `${s.name} ${staerkeText(st)}` : null;
    }).filter(Boolean);
    zeilen.push(`Kräfte (B IV/B III/B I/Gesamt): ${teile.join(" · ") || "0"}`);
  }

  // Fahrzeuge im Einsatz (Status 4) mit Abschnitt
  const abName = (id) => board.board.abschnitte.find((a) => a.id === id)?.name;
  const fz = board.fahrzeuge;
  zeilen.push(`Fahrzeuge im Einsatz (Status 4): ${fz.length ? fz.map((f) => `${f.bezeichnung}${abName(f.abschnitt_id) ? ` (${abName(f.abschnitt_id)})` : ""}`).join(", ") : "keine"}`);

  // Abschnitte mit Führungskraft
  if (d.abschnitte.liste.length) {
    zeilen.push(`Abschnitte: ${d.abschnitte.liste.map((a) => `${a.name}${a.fuehrungskraft ? ` (${a.fuehrungskraft})` : ""}`).join(", ")}`);
  }

  // Engpässe: nichts verfügbar bzw. einsatzbereit
  const em = d.bereiche.filter((b) => b.key !== "kraefte").flatMap((b) => b.kategorien);
  const null0 = em.filter((k) => k.verfuegbar === 0).map((k) => (k.gruppe_key === "kraftstoff" ? `Kraftstoff ${k.name}` : k.name));
  if (null0.length) zeilen.push(`Engpässe (nichts verfügbar): ${null0.join(", ")}`);

  // Meldeliste
  const inf = d.meldestellen.filter((m) => m.kontakte.length);
  const off = d.meldestellen.filter((m) => !m.kontakte.length);
  if (d.meldestellen.length) {
    zeilen.push(`Informiert: ${inf.length ? inf.map((m) => `${m.name} (${uhr(m.kontakte.at(-1).zeit)})`).join(", ") : "noch niemand"}`);
    if (off.length) zeilen.push(`Noch nicht informiert: ${off.map((m) => m.name).join(", ")}`);
  }
  if (eigene.nachforderungen?.trim()) zeilen.push(`Nachforderungen: ${eigene.nachforderungen.trim()}`);
  zeilen.push(`Bearbeiter: ${e.bearbeiter || "nicht angegeben"}`);
  return zeilen.join("\n");
}

export async function oeffneLagemeldung(ctx) {
  const d = ctx.daten();
  let board;
  try { board = await api.boardDaten(); } catch (err) { toast(err.message, "fehler"); return; }
  const laufend = d.einsatz.status === "laufend";
  const sheet = dialog({
    titel: "Lagemeldung",
    sub: "Aus den erfassten Daten – Lage, Maßnahmen und Nachforderungen trägst du selbst ein.",
    koerper: `
      <div class="meldung fehler" data-meldung hidden></div>
      <div class="feldgruppe"><label for="lm-lage">Lage</label>
        <textarea id="lm-lage" rows="2" maxlength="600" placeholder="z. B. Brand in Halle 5 unter Kontrolle, keine Personen vermisst"></textarea></div>
      <div class="feldgruppe"><label for="lm-mass">Maßnahmen</label>
        <textarea id="lm-mass" rows="2" maxlength="600" placeholder="z. B. Riegelstellung zu Halle 6, Nachlöscharbeiten"></textarea></div>
      <div class="feldgruppe"><label for="lm-nach">Nachforderungen</label>
        <input id="lm-nach" maxlength="300" autocomplete="off" placeholder="z. B. 2 AB-Schaum, keine"></div>
      <div class="feldgruppe"><label>Text der Lagemeldung</label><pre class="lm-vorschau" data-vorschau></pre></div>`,
    fuss: `<button class="knopf" type="button" data-kopieren>Kopieren</button>
      ${navigator.share ? '<button class="knopf" type="button" data-teilen>Teilen</button>' : ""}
      <span class="summe"></span>
      <button class="knopf" type="button" data-schliessen>Schließen</button>
      ${laufend ? '<button class="knopf knopf-primaer knopf-gross" type="button" data-etb>Ins ETB übernehmen</button>' : ""}`,
  });
  const felder = () => ({ lage: sheet.querySelector("#lm-lage").value, massnahmen: sheet.querySelector("#lm-mass").value,
    nachforderungen: sheet.querySelector("#lm-nach").value });
  const vorschau = sheet.querySelector("[data-vorschau]");
  const text = () => lagemeldungText(d, board, felder());
  const zeigen = () => { vorschau.textContent = text(); };
  zeigen();
  sheet.querySelectorAll("textarea, input").forEach((x) => x.addEventListener("input", zeigen));

  sheet.querySelector("[data-kopieren]").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(text()); toast("Lagemeldung kopiert."); } catch {
      const r = document.createRange(); r.selectNodeContents(vorschau);
      const s = getSelection(); s.removeAllRanges(); s.addRange(r);
      toast("Text markiert – bitte über „Kopieren“ im Menü übernehmen.");
    }
  });
  sheet.querySelector("[data-teilen]")?.addEventListener("click", async () => {
    try { await navigator.share({ title: `Lagemeldung ${d.einsatz.nummer}`, text: text() }); } catch { /* abgebrochen */ }
  });
  sheet.querySelector("[data-etb]")?.addEventListener("click", async () => {
    try {
      const neu = await api.etbEintragen({ art: "lage", von: "Lagedienst", an: "", text: text() });
      dialogSchliessen(true);
      ctx.aktualisiert(neu);
      toast(`Lagemeldung als ETB-Eintrag Nr. ${neu.etb.eintraege.at(-1).nr} gespeichert.`);
    } catch (err) { const me = sheet.querySelector("[data-meldung]"); me.textContent = err.message; me.hidden = false; }
  });
}
