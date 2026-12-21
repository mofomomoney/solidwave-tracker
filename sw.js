/* SolidWave Tracker's offline helper (made by web.js; version 1.90.0, code 120b563e28) */
"use strict";
const KEEP = "solidwave-120b563e28";
const SHELL = ["./","index.html","vendor/firebase.js?v=0aa7a04974","manifest.webmanifest","icons/icon-192.png","icons/icon-512.png","icons/apple-touch-icon.png","brand/logo-dark.png","brand/logo-light.png"];
self.addEventListener("install", ev => { ev.waitUntil(caches.open(KEEP).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", ev => { ev.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== KEEP).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", ev => {
  const req = ev.request, url = new URL(req.url);
  /* (1.51) the online form, and (1.53) the drivers' check-in, are the server's only, never kept here (and never kept as the app);
     (1.86) so is SolidWave Dispatch under dispatch/, its own app (kept as the tracker's page, it would open in its place with no signal) */
  if (req.method !== "GET" || url.origin !== location.origin || url.pathname.indexOf("/preview/") >= 0 || url.pathname.indexOf("/dispatch/") >= 0 || /\/(form|checkin)\.html$/.test(url.pathname)) return;
  if (req.mode === "navigate") {
    /* (1.49.1) always asked of the server (it answers "same as before" when nothing changed), never the phone's own 10-minute copy:
       a release showed up only some opens later (the owner, 2026-12-06: "I don't see it in the phone app I've closed it like 6 times") */
    ev.respondWith(fetch(req.url, { cache: "no-cache", credentials: "same-origin" }).then(r => { const keep = r.clone(); caches.open(KEEP).then(c => c.put("./", keep)); return r; }).catch(() => caches.match("./")));
    return;
  }
  ev.respondWith(caches.match(req).then(r => r || fetch(req)));
});
/* a reminder tapped: the app comes forward */
self.addEventListener("notificationclick", ev => {
  ev.notification.close();
  ev.waitUntil(self.clients.matchAll({ type: "window" }).then(ws => ws.length ? ws[0].focus() : self.clients.openWindow("./")));
});
