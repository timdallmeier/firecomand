// Kräfteliste für die Abrechnung: wer war von den nachalarmierten Kräften wann da und wie lange.
// Eigenes PDF – bewusst NICHT Teil des Lageberichts. Dauer je Person aufgerundet auf volle 15 Minuten.

import { api } from "./api.js";
import { einsatzOrt, ABRECHNUNG_TAKT_MIN, funktionName } from "./daten/struktur.js";
import { Bericht, FARBE, RAND } from "./lagebericht.js";
import { datumZeit, dialog, esc, toast } from "./ui.js";

const p2 = (n) => String(n).padStart(2, "0");
const kurzZeit = (iso) => { const d = new Date(iso); return `${p2(d.getDate())}.${p2(d.getMonth() + 1)}. ${p2(d.getHours())}:${p2(d.getMinutes())}`; };
const std = (min) => `${Math.floor(min / 60)}:${p2(min % 60)} h`;
const dezimal = (min) => new Intl.NumberFormat("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(min / 60);

export function kraeftelisteErstellen(d, elsNummer, ersteller) {
  const e = d.einsatz;
  const jetzt = new Date().toISOString();
  const r = new Bericht(`FIRECOMMAND · Kräfteliste Einsatz ${elsNummer} · erstellt ${datumZeit(jetzt)}`);
  const pdf = r.pdf;
  pdf.rechteck(RAND, r.y, 6, 6, { fuellung: FARBE.akzent });
  pdf.text(RAND + 12, r.y - 1, "FIRECOMMAND", { groesse: 8.5, fett: true, farbe: FARBE.grau });
  pdf.text(RAND + r.innen, r.y - 1, `Stand: ${datumZeit(jetzt)} Uhr`, { groesse: 8.5, farbe: FARBE.grau, ausrichtung: "rechts" });
  r.y += 16;
  pdf.text(RAND, r.y, "Kräfteliste – Abrechnung", { groesse: 22, fett: true });
  r.y += 30;
  const felder = [
    ["Einsatznummer (ELS)", elsNummer],
    ["Einsatzstichwort", e.stichwort],
    ["Einsatzort", einsatzOrt(e)],
    ["Datum", new Date(e.beginn).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" })],
    ["Einsatzbeginn", `${datumZeit(e.beginn)} Uhr`],
    ["Einsatzende", e.ende ? `${datumZeit(e.ende)} Uhr` : "Einsatz läuft noch"],
  ];
  for (const [l, v] of felder) {
    pdf.text(RAND, r.y, l, { groesse: 9, farbe: FARBE.grau });
    pdf.text(RAND + 130, r.y - 1, String(v || "—"), { groesse: 10, fett: l === "Einsatznummer (ELS)" });
    r.y += 16;
  }
  r.y += 6;

  const liste = [...d.cockpit.personal].sort((a, b) => (a.an ? Date.parse(a.an) : Infinity) - (b.an ? Date.parse(b.an) : Infinity) || a.name.localeCompare(b.name, "de"));
  if (!liste.length) {
    r.absatz("Es wurden keine nachalarmierten Kräfte namentlich erfasst.", { fett: true });
  } else {
    r.tabelle(
      [{ titel: "Nr.", anteil: 0.4 }, { titel: "Name", anteil: 2.4 }, { titel: "Personal-Nr.", anteil: 1.1 }, { titel: "Funktion", anteil: 0.9 },
        { titel: "Ankunft", anteil: 1.05 }, { titel: "Ende", anteil: 1.05 }, { titel: "Dauer (gerundet)", anteil: 1.15, rechts: true }],
      liste.map((p, i) => ({
        zellen: [String(i + 1), p.name, p.pnr || "", funktionName(p.funktion), p.an ? kurzZeit(p.an) : "unbekannt", p.ab ? kurzZeit(p.ab) : "anwesend",
          p.dauer ? std(p.dauer.abgerechnet) : "—"],
        farben: [null, null, null, null, p.an ? null : FARBE.rot, p.ab ? null : FARBE.rot, p.dauer ? null : FARBE.rot],
      })),
      { groesse: 9 },
    );
    const gruppe = (fn) => {
      const l = liste.filter(fn);
      const min = l.reduce((s, p) => s + (p.dauer?.abgerechnet || 0), 0);
      return { n: l.length, min, offen: l.filter((p) => !p.dauer).length };
    };
    const fw = gruppe((p) => p.funktion !== "ns");
    const ns = gruppe((p) => p.funktion === "ns");
    r.y += 4;
    r.tabelle(
      [{ titel: "Summe", anteil: 2 }, { titel: "Personen", anteil: 1, rechts: true }, { titel: "Stunden (gerundet)", anteil: 1.3, rechts: true }, { titel: "Stunden dezimal", anteil: 1.3, rechts: true }],
      [
        { zellen: ["Feuerwehr (B IV / B III / B I)", String(fw.n), std(fw.min), dezimal(fw.min)] },
        { zellen: ["Rettungsdienst (NotSan)", String(ns.n), std(ns.min), dezimal(ns.min)] },
        { zellen: ["Gesamt", String(fw.n + ns.n), std(fw.min + ns.min), dezimal(fw.min + ns.min)], fett: true },
      ],
    );
    const offen = fw.offen + ns.offen;
    r.absatz(`Ankunft und Ende sind die erfassten Uhrzeiten. Die Dauer je Person ist auf volle ${ABRECHNUNG_TAKT_MIN} Minuten aufgerundet; die Summen addieren die aufgerundeten Werte.`, { groesse: 8.5, farbe: FARBE.grau });
    if (offen) r.absatz(`${offen} ${offen === 1 ? "Person ist" : "Personen sind"} ohne vollständige Zeiten (noch anwesend oder Ankunft unbekannt) und nicht in den Summen enthalten.`, { groesse: 9, farbe: FARBE.rot, fett: true });
  }
  r.y += 10;
  r.absatz(`Erstellt von ${ersteller || e.bearbeiter || "—"} am ${datumZeit(jetzt)} Uhr.`, { groesse: 9.5 });
  r.fusszeilen();
  return pdf.erzeugen({ titel: `Kräfteliste Einsatz ${elsNummer} – ${e.stichwort}`, autor: ersteller || "FIRECOMMAND" });
}

function dateiname(nr) {
  const d = new Date();
  return `Kraefteliste_${String(nr).replace(/[^\w.-]+/g, "-")}_${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}.pdf`;
}

/** Unter „Mehr“: fragt die Einsatznummer aus dem Einsatzleitsystem ab und erstellt das PDF. */
export function oeffneKraefteliste(ctx) {
  const d0 = ctx.daten();
  const n = d0.cockpit.personal.length;
  const sheet = dialog({
    titel: "Kräfteliste (Abrechnung)",
    sub: `${n} ${n === 1 ? "Person" : "Personen"} erfasst · eigenes PDF, nicht Teil des Lageberichts`,
    koerper: `
      <div class="feldgruppe"><label for="els-nr">Einsatznummer aus dem Einsatzleitsystem</label>
        <input id="els-nr" type="text" maxlength="40" autocomplete="off" value="${esc(d0.einsatz.els_nummer || "")}" placeholder="z. B. 2026-123456"></div>
      <div class="meldung fehler" data-meldung hidden></div>
      <p class="meldung info" style="margin:0" data-stand hidden></p>
      <div class="knopfreihe" data-aktionen hidden>
        <button class="knopf knopf-primaer knopf-gross" type="button" data-teilen hidden>Teilen / Sichern</button>
        <a class="knopf knopf-gross" data-oeffnen target="_blank" rel="noopener">Öffnen</a>
        <a class="knopf knopf-gross" data-laden>Herunterladen</a>
      </div>`,
    fuss: `<button class="knopf" type="button" data-schliessen>Schließen</button>
      <button class="knopf knopf-primaer knopf-gross" type="button" data-erstellen>PDF erstellen</button>`,
  });
  const meldung = sheet.querySelector("[data-meldung]");
  const feld = sheet.querySelector("#els-nr");
  if (!feld.value) setTimeout(() => feld.focus(), 50);
  sheet.querySelector("[data-erstellen]").addEventListener("click", async () => {
    meldung.hidden = true;
    const nr = feld.value.trim();
    if (!nr) { meldung.textContent = "Bitte die Einsatznummer aus dem Einsatzleitsystem eintragen."; meldung.hidden = false; return; }
    try {
      const d = await api.elsNummer(nr);
      const bytes = kraeftelisteErstellen(d, nr, d.einsatz.bearbeiter);
      const name = dateiname(nr);
      const blob = new Blob([bytes], { type: "application/pdf" });
      const datei = new File([blob], name, { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const stand = sheet.querySelector("[data-stand]");
      stand.innerHTML = `<b>${esc(name)}</b><br>erstellt ${esc(datumZeit(new Date().toISOString()))} Uhr`;
      stand.hidden = false;
      sheet.querySelector("[data-aktionen]").hidden = false;
      sheet.querySelector("[data-oeffnen]").href = url;
      const laden = sheet.querySelector("[data-laden]");
      laden.href = url; laden.download = name;
      const teilen = sheet.querySelector("[data-teilen]");
      if (navigator.canShare && navigator.canShare({ files: [datei] })) {
        teilen.hidden = false;
        teilen.onclick = async () => { try { await navigator.share({ files: [datei], title: name }); } catch { /* abgebrochen */ } };
      }
      document.addEventListener("dialog-geschlossen", () => { setTimeout(() => URL.revokeObjectURL(url), 60000); ctx.neuLaden(); }, { once: true });
    } catch (err) {
      console.error(err);
      meldung.textContent = `Kräfteliste konnte nicht erstellt werden: ${err.message}`;
      meldung.hidden = false;
      toast("Kräfteliste fehlgeschlagen.", "fehler");
    }
  });
}
