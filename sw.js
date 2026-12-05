// Service Worker: hält alle Programmdateien auf dem Gerät vor, damit
// FIRECOMMAND nach dem ersten Laden ohne Netz startet.
// Bei einer neuen Version VERSION erhöhen.

const VERSION = "firecommand-ipad-40";
const DATEIEN = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./css/app.css",
  "./js/app.js",
  "./js/api.js",
  "./js/ui.js",
  "./js/dashboard.js",
  "./js/mengen.js",
  "./js/objekte.js",
  "./js/protokoll.js",
  "./js/sicherung-ui.js",
  "./js/start.js",
  "./js/lagebericht.js",
  "./js/pdf.js",
  "./js/pdf-metrik.js",
  "./js/protokoll-format.js",
  "./js/flaechenlage.js",
  "./js/bestaende.js",
  "./js/board.js",
  "./js/organigramm.js",
  "./js/symbole.js",
  "./js/atemschutz.js",
  "./js/nachschub.js",
  "./js/etb.js",
  "./js/cockpit.js",
  "./js/fuehrung.js",
  "./js/nachalarmierung.js",
  "./js/kraefteliste.js",
  "./js/lagedarstellung.js",
  "./js/formen.js",
  "./assets/karten/beeckerwerth.jpg",
  "./assets/karten/bruckhausen-hamborn.jpg",
  "./assets/karten/schwelgern.jpg",
  "./assets/karten/walsum.jpg",
  "./js/lagemeldung.js",
  "./js/daten/migration.js",
  "./js/daten/struktur.js",
  "./js/daten/service.js",
  "./js/daten/speicher.js",
  "./js/daten/sicherung.js",
  "./icons/apple-touch-icon.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
];

self.addEventListener("install", (e) => {
  // Jede Datei wird mit der Versionskennung abgerufen (?v=…) und am Browser-Zwischenspeicher vorbei.
  // So kann der Zwischenspeicher von GitHub Pages (bis zu 10 Minuten) keine alten Dateien mehr
  // unterschieben – vorher konnte ein Update „halb“ ankommen (neue und alte Dateien gemischt).
  e.waitUntil(caches.open(VERSION)
    .then((c) => Promise.all(DATEIEN.map(async (u) => {
      const antwort = await fetch(new Request(`${u}${u.includes("?") ? "&" : "?"}v=${VERSION}`, { cache: "reload" }));
      if (!antwort.ok) throw new Error(`${u}: ${antwort.status}`);
      await c.put(u, antwort);
    })))
    .then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Zuerst aus dem Gerätespeicher, sonst aus dem Netz
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then((treffer) => treffer || fetch(e.request).catch(
      () => (e.request.mode === "navigate" ? caches.match("./index.html") : Response.error()),
    )),
  );
});
