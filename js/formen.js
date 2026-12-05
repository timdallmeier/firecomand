// FIRECOMMAND – Formerkennung für die Lagedarstellung.
// Ein freihand gezeichneter Strich wird zu Linie, Rechteck, Kreis/Ellipse oder Dreieck,
// wenn er eindeutig genug ist. Sonst bleibt er, wie er ist (Rückgabe null).
// Eingabe: Punkte [[x, y, ...], ...] in Leinwand-Pixeln. Ausgabe: { art, punkte: [[x, y], ...] } oder null.

const abstand = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function laenge(p) {
  let l = 0;
  for (let i = 1; i < p.length; i++) l += abstand(p[i - 1], p[i]);
  return l;
}

// Abstand Punkt–Strecke
function streckenAbstand(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  if (!l2) return abstand(p, a);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

// Ramer–Douglas–Peucker: Eckpunkte eines Linienzugs
function vereinfachen(p, eps) {
  if (p.length < 3) return p.slice();
  let max = 0, idx = 0;
  for (let i = 1; i < p.length - 1; i++) {
    const d = streckenAbstand(p[i], p[0], p[p.length - 1]);
    if (d > max) { max = d; idx = i; }
  }
  if (max <= eps) return [p[0], p[p.length - 1]];
  const links = vereinfachen(p.slice(0, idx + 1), eps);
  return links.slice(0, -1).concat(vereinfachen(p.slice(idx), eps));
}

// Eckpunkte eines geschlossenen Zugs; Start kann mitten auf einer Seite liegen
function ecken(p, eps) {
  // am weitesten vom Start entfernten Punkt als zweiten Anker nehmen, beide Hälften getrennt vereinfachen
  let fern = 0, idx = 0;
  for (let i = 1; i < p.length; i++) { const d = abstand(p[i], p[0]); if (d > fern) { fern = d; idx = i; } }
  const zug = vereinfachen(p.slice(0, idx + 1), eps).slice(0, -1).concat(vereinfachen(p.slice(idx), eps));
  let e = zug.slice(0, -1);   // Endpunkt ≈ Startpunkt
  // Ecken entfernen, die praktisch auf einer Geraden zwischen Nachbarn liegen (z. B. der Startpunkt)
  let geaendert = true;
  while (geaendert && e.length > 3) {
    geaendert = false;
    for (let i = 0; i < e.length; i++) {
      const a = e[(i - 1 + e.length) % e.length], b = e[(i + 1) % e.length];
      if (streckenAbstand(e[i], a, b) < eps) { e.splice(i, 1); geaendert = true; break; }
    }
  }
  return e;
}

export function formErkennen(eingabe) {
  const p = eingabe.map((q) => [q[0], q[1]]);
  if (p.length < 4) return null;
  const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const w = x1 - x0, h = y1 - y0, diag = Math.hypot(w, h);
  const L = laenge(p);
  if (diag < 10 || L < 15) return null;
  const a = p[0], z = p[p.length - 1];

  // Gerade Linie: Weg kaum länger als die Luftlinie
  const sehne = abstand(a, z);
  if (sehne / L > 0.9) {
    const abw = Math.max(...p.map((q) => streckenAbstand(q, a, z)));
    if (abw < Math.max(4, sehne * 0.07)) return { art: "linie", punkte: [a, z] };
    return null;
  }

  // Ab hier nur geschlossene Formen
  if (sehne > Math.max(w, h) * 0.3) return null;

  const eps = diag * 0.07;
  const e = ecken(p, eps);

  // Rechteck: Abstand zum Rahmen des Strichs
  const randFehler = p.reduce((s, q) => s + Math.min(q[0] - x0, x1 - q[0], q[1] - y0, y1 - q[1]), 0) / p.length / diag;
  // Ellipse: normierter Radius ≈ 1
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = w / 2 || 1, ry = h / 2 || 1;
  const ellFehler = p.reduce((s, q) => s + Math.abs(Math.hypot((q[0] - cx) / rx, (q[1] - cy) / ry) - 1), 0) / p.length;

  if (e.length === 3) {
    // Dreieck: Fläche muss nennenswert sein
    const fl = Math.abs((e[1][0] - e[0][0]) * (e[2][1] - e[0][1]) - (e[2][0] - e[0][0]) * (e[1][1] - e[0][1])) / 2;
    if (fl > w * h * 0.25) return { art: "dreieck", punkte: [...e, e[0]] };
  }
  if (e.length === 4 && randFehler < 0.05) return rechteck(x0, y0, w, h);
  if (ellFehler < 0.11) return ellipse(cx, cy, rx, ry);
  if (randFehler < 0.035) return rechteck(x0, y0, w, h);
  return null;
}

function rechteck(x, y, w, h) {
  if (Math.abs(w - h) / Math.max(w, h) < 0.1) { const s = (w + h) / 2; w = s; h = s; }
  return { art: "rechteck", punkte: [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]] };
}

function ellipse(cx, cy, rx, ry) {
  if (Math.abs(rx - ry) / Math.max(rx, ry) < 0.15) { const r = (rx + ry) / 2; rx = r; ry = r; }
  const n = 64, punkte = [];
  for (let i = 0; i <= n; i++) { const t = (i / n) * 2 * Math.PI; punkte.push([cx + rx * Math.cos(t), cy + ry * Math.sin(t)]); }
  return { art: rx === ry ? "kreis" : "ellipse", punkte };
}
