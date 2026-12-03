// Einsatztagebuch (ETB), Meldeliste („Wer wurde informiert?“) und Übergabe.
// Einträge sind nach dem Speichern unveränderlich – Korrekturen nur als neuer Eintrag („Berichtigen“).

import { api } from "./api.js";
import { ETB_ARTEN, ETB_WEGE, fwText, rdText, staerkeText } from "./daten/struktur.js";
import { icon } from "./symbole.js";
import { merkeRolle, personKurz, rolleBinden, rolleFelder } from "./fuehrung.js";
import { lagemeldungText } from "./lagemeldung.js";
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
// Schnellauswahl „Von“ / „An“: bewusst nur die zwei häufigsten Partner – alles andere wird eingetippt.
function vorschlaege() {
  return ["Einsatzleiter", "Rufbereitschaft AB"];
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
      <div class="zwei-spalten etb-vonan">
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
    titel: `${m.name} alarmiert`,
    sub: m.kontakte.length ? `Bereits ${m.kontakte.length}× alarmiert, zuletzt ${uhr(m.kontakte.at(-1).zeit)} Uhr` : "Wird mit Uhrzeit ins Einsatztagebuch übernommen.",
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

// ---- Übergabe / Übernahme mit Briefing -------------------------------------------------
// Wer übernimmt, sieht in einer Minute, was bisher passiert ist: aktuelle Lage (aus den Daten), letzte ETB-Einträge,
// nicht informierte Stellen und die offenen Punkte der übergebenden Person.
export async function uebergabeDialog(ctx, { nurName, hinweis = null, danach = null }) {
  const d = ctx.daten();
  const e = d.einsatz;
  let board;
  try { board = await api.boardDaten(); } catch (err) { toast(err.message, "fehler"); return; }
  const lageText = lagemeldungText(d, board, {});
  const offen = d.meldestellen.filter((m) => !m.kontakte.length).map((m) => m.name);
  const lage = [...d.etb.eintraege].reverse().find((x) => x.art === "lage" && !x.berichtigt_durch);
  const letzte = [...d.etb.eintraege].reverse().slice(0, 5);
  // Vorgabe: Supervisor übergibt → Lagedienstführer (B IV); sonst gleiche Rolle wie bisher
  const vorgabe = { rolle: "ldf", funktion: "b4" };   // übernommen wird praktisch immer durch einen Lagedienstführer (B IV)
  const fname = (k) => ({ b3: "B III", b4: "B IV" }[k] || "");
  const c = d.cockpit;
  const minSeit = (iso) => Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 60000));
  const sheet = dialog({
    klasse: "sheet-gross",
    titel: e.bearbeiter_rolle === "supervisor" ? "Übernahme durch Lagedienstführer" : "Übergabe / Übernahme",
    sub: `Bisher: ${personKurz(e)}`,
    koerper: `
      ${hinweis ? `<p class="meldung warn" style="margin:0">${esc(hinweis)}</p>` : ""}
      <div class="meldung fehler" data-meldung hidden></div>
      <div class="ue-wer">
        <div class="feldgruppe"><label for="ue-name">Wer übernimmt? *</label>
          <input id="ue-name" maxlength="60" autocomplete="name" placeholder="Vor- und Nachname"></div>
        ${rolleFelder(vorgabe, "ue")}
        <p class="ue-zaehlung" data-zaehlung></p>
      </div>

      <h4 class="ue-ueberschrift">Briefing</h4>
      <div class="ue-kz ue-kz4">
        <div class="kz"><span class="kz-titel">Feuerwehr</span><b class="kz-wert zahl">${esc(fwText(c.ist))}</b><span class="kz-text">B IV/B III/B I/Ges.</span></div>
        <div class="kz"><span class="kz-titel">Rettungsdienst</span><b class="kz-wert zahl">${esc(rdText(c.ist))}</b><span class="kz-text">NotSan/RettSan/Ges.</span></div>
        <div class="kz"><span class="kz-titel">Einsatzzentrale</span><b class="kz-wert zahl">${esc(fwText(c.einsatzzentrale))}</b><span class="kz-text">${c.einsatzzentrale.ns ? `NotSan ${c.einsatzzentrale.ns}` : "ohne Fahrzeug"}</span></div>
        <div class="kz ${lage && minSeit(lage.zeit) >= 30 ? "warn" : ""}"><span class="kz-titel">Letzte Lagemeldung</span>
          <b class="kz-wert zahl">${lage ? `${esc(uhr(lage.zeit))}` : "–"}</b><span class="kz-text">${lage ? `vor ${minSeit(lage.zeit)} min` : "noch keine"}</span></div>
      </div>
      <div class="ue-stellen">
        <b>${offen.length ? `Noch nicht alarmiert (${offen.length})` : "Alle Meldestellen alarmiert"}</b>
        ${offen.length ? `<div class="ue-chips">${offen.map((n) => `<span>${esc(n)}</span>`).join("")}</div>` : ""}
      </div>
      <div class="ue-letzte"><b>Zuletzt im ETB</b>
        ${letzte.slice(0, 3).map((x) => `<div><span class="zahl">${esc(uhr(x.zeit))}</span> ${esc(x.text.length > 110 ? `${x.text.slice(0, 109)}…` : x.text)}</div>`).join("") || "<div>keine Einträge</div>"}</div>

      <div class="feldgruppe"><label for="ue-punkte">Offene Punkte für die Übernahme</label>
        <textarea id="ue-punkte" maxlength="1000" rows="2" placeholder="z. B. Rückruf Rufbereitschaft AS abwarten"></textarea></div>`,
    fuss: `<button class="knopf knopf-flach" type="button" data-nurname>Nur Name korrigieren</button><span class="summe"></span>
      <button class="knopf knopf-gross" type="button" data-schliessen>Abbrechen</button>
      <button class="knopf knopf-primaer knopf-gross" type="button" data-ok>Übernehmen</button>`,
  });
  const zaehlung = sheet.querySelector("[data-zaehlung]");
  const zeigeZaehlung = (w) => {
    zaehlung.textContent = w.rolle === "ldf"
      ? `Wird als ${fname(w.funktion)} mit Uhrzeit erfasst und in der Einsatzzentrale eingesetzt${e.bearbeiter_rolle === "ldf" ? ` · ${e.bearbeiter} zurück in die Reserve` : ` · ${e.bearbeiter} bleibt in der Einsatzzentrale`}`
      : "Supervisor gehört zur Dienst-Besatzung der Einsatzzentrale – keine zusätzliche Zählung";
  };
  const rolle = rolleBinden(sheet, vorgabe, "ue", zeigeZaehlung);
  zeigeZaehlung(vorgabe);
  const input = sheet.querySelector("#ue-name");
  setTimeout(() => input.focus(), 80);
  sheet.querySelector("[data-nurname]").addEventListener("click", () => { dialogSchliessen(true); nurName(); });
  sheet.querySelector("[data-ok]").addEventListener("click", async () => {
    const me = sheet.querySelector("[data-meldung]");
    if (!input.value.trim()) { me.textContent = "Bitte den Namen der übernehmenden Person eintragen."; me.hidden = false; input.focus(); return; }
    try {
      const w = rolle();
      const neu = await api.einsatzUebergeben({ name: input.value, ...w, offene_punkte: sheet.querySelector("#ue-punkte").value, lage: lageText });
      merkeRolle(w.rolle, w.funktion);
      dialogSchliessen(true);
      ctx.nachUebergabe(input.value.trim(), neu);
      if (danach) await danach();
      toast(w.rolle === "ldf" ? `${input.value.trim()} hat als Lagedienstführer übernommen.` : `Einsatz übergeben an ${input.value.trim()}.`);
    } catch (err) { me.textContent = err.message; me.hidden = false; }
  });
}

// ---- Meldestellen: eigenes Fenster zum Abhaken (Uhrzeit automatisch, ETB-Eintrag automatisch) ----
export function meldestellenDialog(ctx) {
  const d = ctx.daten();
  const laufend = d.einsatz.status === "laufend";
  const stellen = d.meldestellen;
  const alarmiert = stellen.filter((m) => m.kontakte.length).length;
  const sheet = dialog({
    titel: "Meldestellen",
    sub: `${alarmiert}/${stellen.length} alarmiert · Uhrzeit und ETB-Eintrag automatisch`,
    klasse: "sheet-gross ms-sheet",
    koerper: `<div class="ms-liste">${stellen.map((m) => {
      const k = m.kontakte[m.kontakte.length - 1];
      return `<div class="ms-zeile ${k ? "erledigt" : ""}">
        <div class="ms-name"><b>${esc(m.name)}</b>
          <span>${k ? `✓ alarmiert ${esc(uhr(k.zeit))} Uhr${m.kontakte.length > 1 ? ` · ${m.kontakte.length}×` : ""}${k.notiz ? ` · ${esc(k.notiz)}` : ""}` : "noch nicht alarmiert"}</span></div>
        ${laufend ? (k ? `<button class="knopf knopf-flach" type="button" data-ms-vermerk="${m.id}">Vermerk / erneut</button>`
          : `<button class="knopf knopf-primaer ms-knopf" type="button" data-ms="${m.id}">alarmiert</button>`) : ""}
      </div>`;
    }).join("") || `<p class="text-2">Keine Meldestellen hinterlegt.</p>`}</div>
    <div class="meldung fehler" data-meldung hidden></div>`,
    fuss: `<div class="ms-fuss">${laufend ? `<button class="knopf knopf-gross" type="button" data-ms-neu>+ Stelle hinzufügen</button>` : "<span></span>"}
      <button class="knopf knopf-gross ms-fertig" type="button" data-schliessen>Fertig</button></div>`,
  });
  sheet.querySelectorAll("[data-ms]").forEach((b) => b.addEventListener("click", async () => {
    b.disabled = true;
    try {
      const neu = await api.meldestelleInformiert(Number(b.dataset.ms), {});
      ctx.datenSetzen?.(neu);
      meldestellenDialog(ctx);
    } catch (err) { b.disabled = false; const me = sheet.querySelector("[data-meldung]"); me.textContent = err.message; me.hidden = false; }
  }));
  sheet.querySelectorAll("[data-ms-vermerk]").forEach((b) => b.addEventListener("click", () =>
    informiertDialog(ctx, stellen.find((m) => m.id === Number(b.dataset.msVermerk)))));
  sheet.querySelector("[data-ms-neu]")?.addEventListener("click", () => stelleDialog(ctx));
  document.addEventListener("dialog-geschlossen", () => ctx.neuLaden(), { once: true });
}
