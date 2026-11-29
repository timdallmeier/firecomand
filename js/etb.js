// Einsatztagebuch (ETB), Meldeliste („Wer wurde informiert?“) und Übergabe.
// Einträge sind nach dem Speichern unveränderlich – Korrekturen nur als neuer Eintrag („Berichtigen“).

import { api } from "./api.js";
import { ETB_ARTEN, ETB_WEGE } from "./daten/struktur.js";
import { icon } from "./symbole.js";
import { datumZeit, dialog, dialogSchliessen, esc, toast } from "./ui.js";

const uhr = (iso) => new Date(iso).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
const artName = (k) => ETB_ARTEN.find((a) => a.key === k)?.name || k;
const wegName = (k) => ETB_WEGE.find((w) => w.key === k)?.name || "";
const zeilen = (t) => esc(t).replace(/\n/g, "<br>");

let filter = "alle";
let suche = "";

// ---- Seite --------------------------------------------------------------------
export function zeigeEtb(main, ctx) {
  const d = ctx.daten();
  const t = d.etb;
  const laufend = d.einsatz.status === "laufend";
  const stellen = d.meldestellen;
  const offen = stellen.filter((m) => !m.kontakte.length).length;

  const eintraege = [...t.eintraege].reverse()
    .filter((x) => filter === "alle" || x.art === filter)
    .filter((x) => !suche || `${x.text} ${x.von} ${x.an} ${x.nr}`.toLowerCase().includes(suche.toLowerCase()));

  main.innerHTML = `
    ${ctx.einsatzLeiste()}
    <div class="seitenkopf">
      <span class="kachel-icon gross">${icon("etb", 26)}</span>
      <div><h1 class="seitentitel">Einsatztagebuch</h1>
        <div class="text-2">${t.eintraege.length} ${t.eintraege.length === 1 ? "Eintrag" : "Einträge"} · Einträge sind nach dem Speichern nicht mehr änderbar</div></div>
      ${laufend ? `<button class="knopf knopf-primaer knopf-gross" type="button" data-etb-neu style="margin-left:auto">${icon("plus", 18)} Neuer Eintrag</button>` : ""}
    </div>
    ${t.abgeschlossen ? `<p class="meldung info">Abgeschlossen am ${esc(datumZeit(t.abgeschlossen.zeit))} Uhr${t.abgeschlossen.von ? ` von ${esc(t.abgeschlossen.von)}` : ""}.</p>` : ""}

    <section class="etb-block">
      <div class="bereich-kopf"><h2>Wer wurde informiert?</h2>
        <span class="meta">${stellen.length ? (offen ? `${offen} von ${stellen.length} noch offen` : "alle informiert") : "keine Stellen"}</span></div>
      <div class="meldeliste">
        ${stellen.map((m) => {
          const letzter = m.kontakte[m.kontakte.length - 1];
          return `
          <div class="melde-zeile ${letzter ? "erledigt" : "offen"}">
            <span class="melde-punkt" aria-hidden="true"></span>
            <div class="melde-name"><b>${esc(m.name)}</b>
              <span>${letzter ? `informiert ${esc(uhr(letzter.zeit))} Uhr${letzter.durch ? ` · ${esc(letzter.durch)}` : ""}${m.kontakte.length > 1 ? ` · ${m.kontakte.length}×` : ""}` : "noch nicht informiert"}</span></div>
            ${laufend ? `<button class="knopf ${letzter ? "" : "knopf-primaer"}" type="button" data-informiert="${m.id}">${letzter ? "Erneut informiert" : "Informiert"}</button>` : ""}
          </div>`;
        }).join("") || `<p class="text-2" style="margin:0">Für diesen Einsatz ist keine Meldeliste hinterlegt.</p>`}
      </div>
      ${laufend ? `<button class="knopf knopf-flach" type="button" data-stelle-neu>${icon("plus", 16)} Stelle hinzufügen</button>` : ""}
    </section>

    <section class="etb-block">
      <div class="bereich-kopf"><h2>Einträge</h2><span class="meta">neueste oben</span></div>
      <div class="etb-filter">
        <div class="seg" data-filter>
          <button type="button" data-f="alle" aria-pressed="${filter === "alle"}">Alle</button>
          ${ETB_ARTEN.map((a) => `<button type="button" data-f="${a.key}" aria-pressed="${filter === a.key}">${esc(a.name)}</button>`).join("")}
        </div>
        <input type="search" data-suche placeholder="Suchen …" value="${esc(suche)}" autocomplete="off">
      </div>
      <div class="etb-liste">
        ${eintraege.map((x) => eintragHtml(x, laufend)).join("") || `<p class="text-2">Keine Einträge${filter !== "alle" || suche ? " für diese Auswahl" : ""}.</p>`}
      </div>
    </section>`;

  main.querySelector("[data-etb-neu]")?.addEventListener("click", () => etbDialog(ctx));
  main.querySelector("[data-stelle-neu]")?.addEventListener("click", () => stelleDialog(ctx));
  main.querySelectorAll("[data-informiert]").forEach((b) => b.addEventListener("click", () =>
    informiertDialog(ctx, stellen.find((m) => m.id === Number(b.dataset.informiert)))));
  main.querySelectorAll("[data-berichtigen]").forEach((b) => b.addEventListener("click", () =>
    etbDialog(ctx, { berichtigt: t.eintraege.find((x) => x.nr === Number(b.dataset.berichtigen)) })));
  main.querySelectorAll("[data-filter] [data-f]").forEach((b) => b.addEventListener("click", () => { filter = b.dataset.f; zeigeEtb(main, ctx); }));
  const s = main.querySelector("[data-suche]");
  s.addEventListener("input", () => {
    suche = s.value;
    const pos = s.selectionStart;
    zeigeEtb(main, ctx);
    const neu = main.querySelector("[data-suche]");
    neu.focus();
    neu.setSelectionRange(pos, pos);
  });
}

function eintragHtml(x, laufend) {
  const nachgetragen = Math.abs(Date.parse(x.erfasst_am) - Date.parse(x.zeit)) > 90000;
  return `
    <article class="etb-eintrag art-${x.art} ${x.berichtigt_durch ? "berichtigt" : ""} ${x.automatisch ? "auto" : ""}">
      <div class="etb-kopf">
        <span class="etb-nr zahl">Nr. ${x.nr}</span>
        <span class="etb-zeit zahl">${esc(uhr(x.zeit))}</span>
        <span class="etb-art">${esc(artName(x.art))}</span>
        ${x.weg ? `<span class="badge">${esc(wegName(x.weg))}</span>` : ""}
        ${x.automatisch ? `<span class="badge">automatisch</span>` : ""}
        ${(x.von || x.an) ? `<span class="etb-vonan">${esc(x.von || "—")} → ${esc(x.an || "—")}</span>` : ""}
      </div>
      ${x.berichtigt_nr ? `<div class="etb-hinweis">Berichtigung zu Nr. ${x.berichtigt_nr}</div>` : ""}
      <div class="etb-text">${zeilen(x.text)}</div>
      <div class="etb-fuss">
        <span>${x.benutzer ? `erfasst von ${esc(x.benutzer)}` : ""}${nachgetragen ? ` · nachgetragen um ${esc(uhr(x.erfasst_am))} Uhr` : ""}</span>
        ${x.berichtigt_durch ? `<span class="etb-hinweis">berichtigt durch Nr. ${x.berichtigt_durch}</span>`
          : laufend ? `<button class="knopf knopf-flach" type="button" data-berichtigen="${x.nr}">Berichtigen</button>` : ""}
      </div>
    </article>`;
}

// ---- Uhrzeit: „jetzt“ oder angepasst (HH:MM; liegt sie in der Zukunft, gilt der Vortag) -------
function zeitFeld(id) {
  return `
    <div class="feldgruppe"><label>Uhrzeit</label>
      <div class="zeit-wahl">
        <div class="seg" data-zeitmodus="${id}">
          <button type="button" data-z="jetzt" aria-pressed="true">Jetzt</button>
          <button type="button" data-z="anpassen" aria-pressed="false">Anpassen</button>
        </div>
        <input type="time" id="${id}" hidden>
      </div></div>`;
}
function zeitBinden(sheet, id) {
  const input = sheet.querySelector(`#${id}`);
  sheet.querySelectorAll(`[data-zeitmodus="${id}"] [data-z]`).forEach((b) => b.addEventListener("click", () => {
    sheet.querySelectorAll(`[data-zeitmodus="${id}"] [data-z]`).forEach((x) => x.setAttribute("aria-pressed", x === b));
    input.hidden = b.dataset.z === "jetzt";
    if (!input.hidden && !input.value) input.value = new Date().toTimeString().slice(0, 5);
  }));
  return () => {
    if (input.hidden || !input.value) return null;
    const [h, m] = input.value.split(":").map(Number);
    const z = new Date();
    z.setHours(h, m, 0, 0);
    if (z.getTime() > Date.now() + 60000) z.setDate(z.getDate() - 1);
    return z.toISOString();
  };
}

// Schnellauswahl für Von / An: Abschnitte, Führungskräfte, Meldestellen
function vorschlaege(ctx) {
  const d = ctx.daten();
  const liste = ["Lagedienst", ...d.abschnitte.liste.flatMap((a) => [a.name, a.fuehrungskraft].filter(Boolean)), ...d.meldestellen.map((m) => m.name)];
  return [...new Set(liste)];
}

// ---- Neuer Eintrag / Berichtigung ----------------------------------------------------
export function etbDialog(ctx, { berichtigt = null, vorlage = null } = {}) {
  const v = berichtigt || vorlage || {};
  let art = v.art || "meldung";
  let weg = v.weg || null;
  const chips = (ziel) => `<div class="chips" data-chips="${ziel}">${vorschlaege(ctx).map((n) => `<button type="button" class="chip">${esc(n)}</button>`).join("")}</div>`;
  const sheet = dialog({
    titel: berichtigt ? `Berichtigung zu Nr. ${berichtigt.nr}` : "Neuer ETB-Eintrag",
    sub: berichtigt ? "Der ursprüngliche Eintrag bleibt unverändert lesbar und wird als „berichtigt“ markiert." : `${ctx.daten().einsatz.nummer} · ${ctx.daten().einsatz.stichwort}`,
    koerper: `
      <div class="meldung fehler" data-meldung hidden></div>
      ${berichtigt ? `<blockquote class="etb-zitat"><b>Nr. ${berichtigt.nr} · ${esc(uhr(berichtigt.zeit))} · ${esc(artName(berichtigt.art))}</b><br>${zeilen(berichtigt.text)}</blockquote>` : ""}
      <div class="feldgruppe"><label>Art</label><div class="seg umbruch" data-art>
        ${ETB_ARTEN.map((a) => `<button type="button" data-k="${a.key}" aria-pressed="${a.key === art}">${esc(a.name)}</button>`).join("")}</div></div>
      <div class="zwei-spalten">
        <div class="feldgruppe"><label for="etb-von">Von</label><input id="etb-von" maxlength="80" autocomplete="off" value="${esc(v.von || "")}">${chips("etb-von")}</div>
        <div class="feldgruppe"><label for="etb-an">An</label><input id="etb-an" maxlength="80" autocomplete="off" value="${esc(v.an || "")}">${chips("etb-an")}</div>
      </div>
      <div class="feldgruppe"><label>Weg (optional)</label><div class="seg" data-weg>
        ${ETB_WEGE.map((w) => `<button type="button" data-k="${w.key}" aria-pressed="${w.key === weg}">${esc(w.name)}</button>`).join("")}</div></div>
      ${zeitFeld("etb-zeit")}
      <div class="feldgruppe"><label for="etb-text">Text *</label>
        <textarea id="etb-text" maxlength="2000" rows="5" placeholder="Was wurde gemeldet, befohlen, entschieden?">${esc(berichtigt ? berichtigt.text : v.text || "")}</textarea></div>`,
    fuss: `<span class="summe"></span><button class="knopf" type="button" data-schliessen>Abbrechen</button>
      <button class="knopf knopf-primaer knopf-gross" type="button" data-ok>${berichtigt ? "Berichtigung speichern" : "Eintragen"}</button>`,
  });
  const meldung = sheet.querySelector("[data-meldung]");
  sheet.querySelectorAll("[data-art] [data-k]").forEach((b) => b.addEventListener("click", () => {
    art = b.dataset.k;
    sheet.querySelectorAll("[data-art] [data-k]").forEach((x) => x.setAttribute("aria-pressed", x === b));
  }));
  sheet.querySelectorAll("[data-weg] [data-k]").forEach((b) => b.addEventListener("click", () => {
    weg = weg === b.dataset.k ? null : b.dataset.k;
    sheet.querySelectorAll("[data-weg] [data-k]").forEach((x) => x.setAttribute("aria-pressed", x.dataset.k === weg));
  }));
  sheet.querySelectorAll("[data-chips]").forEach((c) => c.addEventListener("click", (e) => {
    const b = e.target.closest(".chip");
    if (b) sheet.querySelector(`#${c.dataset.chips}`).value = b.textContent;
  }));
  const zeit = zeitBinden(sheet, "etb-zeit");
  const text = sheet.querySelector("#etb-text");
  setTimeout(() => text.focus(), 60);
  sheet.querySelector("[data-ok]").addEventListener("click", async () => {
    if (!text.value.trim()) { meldung.textContent = "Bitte einen Text eintragen."; meldung.hidden = false; return; }
    try {
      const d = await api.etbEintragen({ art, weg, von: sheet.querySelector("#etb-von").value, an: sheet.querySelector("#etb-an").value,
        text: text.value, zeit: zeit(), berichtigt_nr: berichtigt?.nr ?? null });
      dialogSchliessen(true);
      ctx.aktualisiert(d);
      toast(berichtigt ? `Berichtigung zu Nr. ${berichtigt.nr} gespeichert.` : `ETB-Eintrag Nr. ${d.etb.eintraege.at(-1).nr} gespeichert.`);
    } catch (err) { meldung.textContent = err.message; meldung.hidden = false; }
  });
}

// ---- Meldeliste ----------------------------------------------------------------
function informiertDialog(ctx, m) {
  const sheet = dialog({
    titel: `${m.name} informiert`,
    sub: m.kontakte.length ? `Bereits ${m.kontakte.length}× informiert, zuletzt ${uhr(m.kontakte.at(-1).zeit)} Uhr` : "Wird mit Uhrzeit ins Einsatztagebuch übernommen.",
    koerper: `
      <div class="meldung fehler" data-meldung hidden></div>
      <div class="feldgruppe"><label for="mi-durch">Durch</label>
        <input id="mi-durch" maxlength="60" autocomplete="off" value="${esc(ctx.daten().einsatz.bearbeiter || "")}"></div>
      ${zeitFeld("mi-zeit")}
      <div class="feldgruppe"><label for="mi-notiz">Notiz (optional)</label>
        <input id="mi-notiz" maxlength="300" autocomplete="off" placeholder="z. B. kommt zur Einsatzstelle, Rückruf erbeten"></div>`,
    fuss: `<span class="summe"></span><button class="knopf" type="button" data-schliessen>Abbrechen</button>
      <button class="knopf knopf-primaer knopf-gross" type="button" data-ok>Als informiert eintragen</button>`,
  });
  const zeit = zeitBinden(sheet, "mi-zeit");
  sheet.querySelector("[data-ok]").addEventListener("click", async () => {
    try {
      const d = await api.meldestelleInformiert(m.id, { durch: sheet.querySelector("#mi-durch").value, notiz: sheet.querySelector("#mi-notiz").value, zeit: zeit() });
      dialogSchliessen(true);
      ctx.aktualisiert(d);
      toast(`${m.name}: informiert.`);
    } catch (err) { const me = sheet.querySelector("[data-meldung]"); me.textContent = err.message; me.hidden = false; }
  });
}

function stelleDialog(ctx) {
  const sheet = dialog({
    titel: "Stelle hinzufügen",
    sub: "Gilt nur für diesen Einsatz.",
    koerper: `<div class="meldung fehler" data-meldung hidden></div>
      <div class="feldgruppe"><label for="ms-name">Bezeichnung *</label><input id="ms-name" maxlength="60" autocomplete="off"></div>`,
    fuss: `<span class="summe"></span><button class="knopf" type="button" data-schliessen>Abbrechen</button>
      <button class="knopf knopf-primaer" type="button" data-ok>Hinzufügen</button>`,
  });
  const input = sheet.querySelector("#ms-name");
  setTimeout(() => input.focus(), 50);
  const ok = async () => {
    try {
      const d = await api.meldestelleAnlegen(input.value);
      dialogSchliessen(true);
      ctx.aktualisiert(d);
    } catch (err) { const me = sheet.querySelector("[data-meldung]"); me.textContent = err.message; me.hidden = false; }
  };
  sheet.querySelector("[data-ok]").addEventListener("click", ok);
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") ok(); });
}

// ---- Übergabe an einen neuen Bearbeiter --------------------------------------------
export function uebergabeDialog(ctx, { nurName }) {
  const d = ctx.daten();
  const offen = d.meldestellen.filter((m) => !m.kontakte.length).map((m) => m.name);
  const lage = [...d.etb.eintraege].reverse().find((x) => x.art === "lage" && !x.berichtigt_durch);
  const sheet = dialog({
    titel: "Einsatz übergeben",
    sub: `Bisher: ${d.einsatz.bearbeiter || "—"}`,
    koerper: `
      <div class="meldung fehler" data-meldung hidden></div>
      <div class="feldgruppe"><label for="ue-name">Übernehmende Person *</label>
        <input id="ue-name" maxlength="60" autocomplete="name" placeholder="Vor- und Nachname"></div>
      <div class="block"><h4>Übergabe-Checkliste</h4>
        <div class="ue-punkt ${offen.length ? "warn" : "ok"}"><b>Noch nicht informiert:</b> ${offen.length ? esc(offen.join(", ")) : "keine – alle Stellen informiert"}</div>
        <div class="ue-punkt ${lage ? "ok" : "warn"}"><b>Letzte Lagemeldung:</b> ${lage ? `Nr. ${lage.nr} um ${esc(uhr(lage.zeit))} Uhr` : "noch keine"}</div>
        <div class="ue-punkt"><b>ETB:</b> ${d.etb.eintraege.length} Einträge</div>
      </div>
      <div class="feldgruppe"><label for="ue-punkte">Offene Punkte</label>
        <textarea id="ue-punkte" maxlength="1000" rows="3" placeholder="Was muss die übernehmende Person wissen oder erledigen?"></textarea></div>
      <p class="text-3" style="margin:0">Die Übergabe wird mit dieser Checkliste ins Einsatztagebuch geschrieben.</p>`,
    fuss: `<button class="knopf knopf-flach" type="button" data-nurname>Nur Schreibweise des Namens korrigieren</button><span class="summe"></span>
      <button class="knopf" type="button" data-schliessen>Abbrechen</button>
      <button class="knopf knopf-primaer knopf-gross" type="button" data-ok>Übergeben</button>`,
  });
  const input = sheet.querySelector("#ue-name");
  setTimeout(() => input.focus(), 60);
  sheet.querySelector("[data-nurname]").addEventListener("click", () => { dialogSchliessen(true); nurName(); });
  sheet.querySelector("[data-ok]").addEventListener("click", async () => {
    const me = sheet.querySelector("[data-meldung]");
    if (!input.value.trim()) { me.textContent = "Bitte den Namen der übernehmenden Person eintragen."; me.hidden = false; return; }
    try {
      const neu = await api.einsatzUebergeben({ name: input.value, offene_punkte: sheet.querySelector("#ue-punkte").value });
      dialogSchliessen(true);
      ctx.nachUebergabe(input.value.trim(), neu);
      toast(`Einsatz übergeben an ${input.value.trim()}.`);
    } catch (err) { me.textContent = err.message; me.hidden = false; }
  });
}
