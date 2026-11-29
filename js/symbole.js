// Grafiken: Kachelsymbole (Linienicons) und taktische Zeichen für das Whiteboard.
// Alle Grafiken sind eigene, einfache SVG-Zeichnungen und beliebig skalierbar.

// ---- Kachelsymbole (24 × 24, Linienstil, Farbe über currentColor) ----------
const P = (d) => `<path d="${d}"/>`;
const ICONS = {
  kraefte: P("M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z") + P("M2.5 20c.6-3.6 3.2-6 6.5-6s5.9 2.4 6.5 6") + P("M16 4.3a3.3 3.3 0 0 1 0 6.4") + P("M18 14.3c2 .8 3.2 2.9 3.5 5.7"),
  fahrzeug: P("M2 16.5V9.5a1 1 0 0 1 1-1h9.5v8") + P("M12.5 8.5h4.2l3.3 3.6v4.4") + P("M2 16.5h20") + P("M3 6.5l9-2.5") + P("M4 6l1.5 2.5M7 5.2l1.5 3.3M10 4.4l1.5 4.1") + `<circle cx="6" cy="18" r="1.9"/><circle cx="17.5" cy="18" r="1.9"/>`,
  abrollbehaelter: `<rect x="3" y="8" width="15" height="8.5" rx=".6"/>` + P("M7 8v8.5M11 8v8.5M14.5 8v8.5") + P("M18 16.5h3V6.5h-2.5") + P("M2 19.5h20"),
  kraftstoff: P("M6 3.5h7l4 4v12.5a.8.8 0 0 1-.8.8H6.8a.8.8 0 0 1-.8-.8V4.3a.8.8 0 0 1 .8-.8Z") + P("M8.5 11.5l5 5M13.5 11.5l-5 5") + P("M17 7.5l2.5-2.5 1.5 1.5"),
  schlauch: `<circle cx="11" cy="12" r="8"/><circle cx="11" cy="12" r="5"/><circle cx="11" cy="12" r="2"/>` + P("M19 12h3.5"),
  schaum: `<circle cx="8" cy="15" r="4.5"/><circle cx="16" cy="9" r="3.5"/><circle cx="16.5" cy="17" r="2.5"/><circle cx="7.5" cy="6.5" r="2"/>`,
  atemschutz: `<rect x="7.5" y="7" width="9" height="14" rx="4.5"/>` + P("M10 7V4.5h4V7M12 4.5V2.5M10.5 2.5h3"),
  maske: P("M12 3.5c4.5 0 7.5 3 7.5 7.5 0 5-3.4 9.5-7.5 9.5S4.5 16 4.5 11c0-4.5 3-7.5 7.5-7.5Z") + P("M7.5 9.5c1.4-1 3-1.5 4.5-1.5s3.1.5 4.5 1.5") + `<circle cx="12" cy="16" r="2.2"/>` + P("M4.5 11H2.5M19.5 11h2"),
  csa: P("M9 3.5h6l1 2.5h2.5l2 6-2.5 1-1.5-3V21H7.5V10l-1.5 3-2.5-1 2-6H8Z") + `<circle cx="12" cy="7" r="1.6"/>` + P("M10 14h4"),
  psa: P("M3 16.5h18") + P("M4.5 16.5c0-5 3.3-9 7.5-9s7.5 4 7.5 9") + P("M12 7.5v4M9 8.5l1 3.5M15 8.5l-1 3.5") + P("M2.5 19h19"),
  verpflegung: P("M4 7h11v6.5A4.5 4.5 0 0 1 10.5 18h-2A4.5 4.5 0 0 1 4 13.5V7Z") + P("M15 9h1.5a2.5 2.5 0 0 1 0 5H15") + P("M3 21h14") + P("M7.5 2.5c-.8 1 .8 2 0 3M11.5 2.5c-.8 1 .8 2 0 3"),
  abschnitte: `<rect x="2.5" y="3" width="7" height="5" rx=".8"/><rect x="14.5" y="3" width="7" height="5" rx=".8"/><rect x="8.5" y="16" width="7" height="5" rx=".8"/>` + P("M6 8v3.5h12V8M12 11.5V16"),
  lagebild: P("M3 6.5l6-3 6 3 6-3v14l-6 3-6-3-6 3v-14Z") + P("M9 3.5v14M15 6.5v14"),
  bereitstellung: `<rect x="3" y="3" width="18" height="18" rx="2"/>` + P("M9 17V7h4a3 3 0 0 1 0 6H9"),
  einsatz: P("M12 3v4M12 17v4M3 12h4M17 12h4") + `<circle cx="12" cy="12" r="5"/>`,
  liste: P("M8 6h13M8 12h13M8 18h13") + `<circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>`,
  plus: P("M12 5v14M5 12h14"),
  etb: P("M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5v-15Z") + P("M5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3") + P("M9 7.5h6M9 11h6M9 14.5h3"),
  funkspruch: P("M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4"),
  nachschub: `<rect x="3" y="12" width="8" height="8" rx="1"/><rect x="13" y="12" width="8" height="8" rx="1"/><rect x="8" y="4" width="8" height="8" rx="1"/>` + P("M7 16h0M17 16h0M12 8h0"),
  oel: P("M8 3.5c0 0-4 5-4 8a4 4 0 0 0 8 0c0-3-4-8-4-8Z") + `<rect x="13" y="9" width="8" height="11" rx="2"/>` + P("M15 12.5h4M15 15.5h4"),
  muell: P("M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10 11v6M14 11v6"),
};

export function icon(name, groesse = 24) {
  return `<svg class="icon" viewBox="0 0 24 24" width="${groesse}" height="${groesse}" fill="none" stroke="currentColor"
    stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ""}</svg>`;
}
