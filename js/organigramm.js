// Geometrie der Einsatzabschnitte – gemeinsam genutzt vom Whiteboard (SVG) und vom Lagebericht (PDF),
// damit beide exakt gleich aussehen.
//  * Kachelgrößen
//  * Verlauf der Verbindungen: rechtwinklig (Organigramm) oder gerade
//  * Automatisches Anordnen als Organigramm

export const AB_BREITE = 250;
export const AB_KOPF = 84;
export const FZ_HOEHE = 38;
export const TEXT_GROESSE = 18;

const ABSTAND = 16;       // Mindestabstand, ab dem „darunter“ / „daneben“ gilt
const LUECKE_X = 60;      // Anordnen: waagerechter Abstand zwischen Kacheln
const LUECKE_Y = 90;      // Anordnen: senkrechter Abstand zwischen Ebenen
const RANG = { el: 0, ez: 1, ea: 2, uea: 3, brr: 4, sonst: 5 };

/** Liefert eine Funktion box(art, element) → { x, y, w, h }. */
export function geometrie(board, fahrzeuge) {
  const anzahl = new Map();
  for (const f of fahrzeuge) if (f.abschnitt_id !== null && f.abschnitt_id !== undefined) anzahl.set(f.abschnitt_id, (anzahl.get(f.abschnitt_id) || 0) + 1);
  const abHoehe = (a) => AB_KOPF + Math.max(1, anzahl.get(a.id) || 0) * FZ_HOEHE + 12;
  const textMasse = (t) => {
    const z = t.text.split("\n");
    return { w: Math.max(40, Math.max(...z.map((s) => s.length)) * TEXT_GROESSE * 0.56) + 20, h: z.length * TEXT_GROESSE * 1.3 + 14 };
  };
  const box = (art, e) => {
    if (!e) return null;
    if (art === "abschnitt") return { x: e.x, y: e.y, w: AB_BREITE, h: abHoehe(e) };
    if (art === "text") { const m = textMasse(e); return { x: e.x, y: e.y, w: m.w, h: m.h }; }
    return null;
  };
  const finde = (p) => (p.art === "abschnitt" ? board.abschnitte : board.texte).find((x) => x.id === p.id);
  return { box, boxVon: (p) => box(p.art, finde(p)), textMasse };
}

// Endpunkt am Rand des Rechtecks (für gerade Linien)
function randpunkt(b, ziel) {
  const m = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  const dx = ziel.x - m.x;
  const dy = ziel.y - m.y;
  if (!dx && !dy) return m;
  const s = Math.min((b.w / 2 + 4) / Math.abs(dx || 1e-9), (b.h / 2 + 4) / Math.abs(dy || 1e-9));
  return { x: m.x + dx * s, y: m.y + dy * s };
}

/**
 * Verläufe aller Verbindungslinien.
 * Rückgabe: { wege: Map(linienId → [[x,y], …]), knoten: [[x,y], …] (Verzweigungspunkte) }
 * Rechtwinklig: vom unteren Rand des übergeordneten Abschnitts (zuerst angetippt) senkrecht nach unten,
 * waagerecht hinüber, senkrecht in den untergeordneten. Alle Abschnitte unter demselben übergeordneten
 * teilen sich eine waagerechte Linie – so entstehen die Verzweigungen „Linie an Linie“.
 */
export function verbindungsWege(board, fahrzeuge) {
  const { boxVon } = geometrie(board, fahrzeuge);
  const wege = new Map();
  const knoten = [];
  const verb = board.linien.filter((l) => l.art === "verbindung");
  const schluessel = (p) => `${p.art}:${p.id}`;

  // Gemeinsame waagerechte Linie je übergeordnetem Element (nur rechtwinklige Linien nach unten)
  const gruppen = new Map();
  for (const l of verb) {
    if ((l.form || "gerade") !== "rechtwinklig") continue;
    const a = boxVon(l.von);
    const b = boxVon(l.nach);
    if (!a || !b || b.y < a.y + a.h + ABSTAND) continue;
    const k = `${schluessel(l.von)}|${l.stil}|${l.farbe}`;
    if (!gruppen.has(k)) gruppen.set(k, { a, kinder: [] });
    gruppen.get(k).kinder.push({ l, b });
  }
  const busY = new Map();
  for (const g of gruppen.values()) {
    const unten = g.a.y + g.a.h;
    const y = Math.round(unten + (Math.min(...g.kinder.map((k) => k.b.y)) - unten) / 2);
    for (const k of g.kinder) busY.set(k.l.id, y);
    if (g.kinder.length > 1) knoten.push([g.a.x + g.a.w / 2, y]);
  }

  for (const l of verb) {
    const a = boxVon(l.von);
    const b = boxVon(l.nach);
    if (!a || !b) continue;
    const am = { x: a.x + a.w / 2, y: a.y + a.h / 2 };
    const bm = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    if ((l.form || "gerade") !== "rechtwinklig") {
      const p1 = randpunkt(a, bm);
      const p2 = randpunkt(b, am);
      wege.set(l.id, [[p1.x, p1.y], [p2.x, p2.y]]);
      continue;
    }
    if (busY.has(l.id)) {                                   // untergeordnet liegt darunter
      const y = busY.get(l.id);
      wege.set(l.id, [[am.x, a.y + a.h], [am.x, y], [bm.x, y], [bm.x, b.y]]);
    } else if (b.y + b.h + ABSTAND <= a.y) {                // untergeordnet liegt darüber
      const y = Math.round((b.y + b.h + a.y) / 2);
      wege.set(l.id, [[am.x, a.y], [am.x, y], [bm.x, y], [bm.x, b.y + b.h]]);
    } else {                                                // nebeneinander: waagerecht mit Stufe
      const rechts = bm.x >= am.x;
      const x1 = rechts ? a.x + a.w : a.x;
      const x2 = rechts ? b.x : b.x + b.w;
      const ay = Math.max(a.y + 20, Math.min(a.y + a.h - 20, bm.y));
      const by = Math.max(b.y + 20, Math.min(b.y + b.h - 20, ay));
      const mx = Math.round((x1 + x2) / 2);
      wege.set(l.id, ay === by ? [[x1, ay], [x2, by]] : [[x1, ay], [mx, ay], [mx, by], [x2, by]]);
    }
  }
  return { wege, knoten };
}

/**
 * Ordnet alle Abschnitte als Organigramm an. Die Hierarchie ergibt sich aus den Verbindungen
 * mit Linienart „Führung“ (zuerst angetipptes Element = übergeordnet). Kommunikationslinien zählen nicht.
 * Rückgabe: [{ id, x, y }]
 */
export function anordnen(board, fahrzeuge) {
  const { box } = geometrie(board, fahrzeuge);
  const ab = board.abschnitte;
  if (!ab.length) return [];
  const nachId = new Map(ab.map((a) => [a.id, a]));
  const eltern = new Map();
  const kinder = new Map(ab.map((a) => [a.id, []]));
  const istVorfahr = (kandidat, id) => { for (let p = eltern.get(kandidat); p !== undefined; p = eltern.get(p)) if (p === id) return true; return kandidat === id; };
  for (const l of board.linien) {
    if (l.art !== "verbindung" || l.stil !== "fuehrung" || l.von.art !== "abschnitt" || l.nach.art !== "abschnitt") continue;
    const v = l.von.id;
    const n = l.nach.id;
    if (!nachId.has(v) || !nachId.has(n) || eltern.has(n) || istVorfahr(v, n)) continue;
    eltern.set(n, v);
    kinder.get(v).push(n);
  }
  const ordnung = (x, y) => (RANG[nachId.get(x).art] ?? 9) - (RANG[nachId.get(y).art] ?? 9) || nachId.get(x).x - nachId.get(y).x;
  for (const k of kinder.values()) k.sort((x, y) => nachId.get(x).x - nachId.get(y).x);
  const wurzeln = ab.map((a) => a.id).filter((id) => !eltern.has(id)).sort(ordnung);

  const breite = new Map();
  const messen = (id) => {
    const k = kinder.get(id);
    const w = k.length ? k.reduce((s, c) => s + messen(c), 0) + LUECKE_X * (k.length - 1) : 0;
    breite.set(id, Math.max(AB_BREITE, w));
    return breite.get(id);
  };
  wurzeln.forEach(messen);

  // Ebenen und Ebenenhöhe
  const ebene = new Map();
  const tiefe = (id, t) => { ebene.set(id, t); kinder.get(id).forEach((c) => tiefe(c, t + 1)); };
  wurzeln.forEach((id) => tiefe(id, 0));
  const hoehe = [];
  for (const a of ab) { const t = ebene.get(a.id); hoehe[t] = Math.max(hoehe[t] || 0, box("abschnitt", a).h); }
  const ebeneY = [];
  const startY = Math.min(...ab.map((a) => a.y));
  hoehe.forEach((h, i) => { ebeneY[i] = i ? ebeneY[i - 1] + hoehe[i - 1] + LUECKE_Y : startY; });

  const pos = [];
  const setzen = (id, links) => {
    const w = breite.get(id);
    pos.push({ id, x: Math.round(links + (w - AB_BREITE) / 2), y: Math.round(ebeneY[ebene.get(id)]) });
    const k = kinder.get(id);
    const summe = k.reduce((s, c) => s + breite.get(c), 0) + LUECKE_X * Math.max(0, k.length - 1);
    let x = links + (w - summe) / 2;
    for (const c of k) { setzen(c, x); x += breite.get(c) + LUECKE_X; }
  };
  let x = Math.min(...ab.map((a) => a.x));
  for (const id of wurzeln) { setzen(id, x); x += breite.get(id) + LUECKE_X * 2; }
  return pos;
}
