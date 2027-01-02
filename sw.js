/* GIABA instalable · service worker: guarda la app en el celu (abre al instante, y sin señal abre la guardada). */
var VERSION = "giaba-50f0698e";   // 18/12: + lector del carnet del Club (ferias/jsqr.js) · 03/12: menú y Ferias guardados + «Sin señal · reintentar»
var ARCHIVOS = ["./", "./index.html", "./ferias/index.html", "./ferias/gsr.js", "./ferias/jsqr.js", "./manifest.webmanifest", "./icono.svg", "./icono-192.png", "./icono-512.png", "./web/menu.html", "./web/local.html", "./web/gsr.js", "./web/gsr-v2.js"];
self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(ARCHIVOS); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== VERSION && k !== "giaba-ir"; }).map(function (k) { return caches.delete(k); })); })
    .then(function () { return self.clients.claim(); }));
});
// con señal: siempre la versión nueva (si tarda más de 3 s o no hay señal, la guardada en el celu)
self.addEventListener("fetch", function (e) {
  var u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== self.location.origin) return;   // la base y Google nunca pasan por acá
  e.respondWith(caches.open(VERSION).then(function (c) {
    return c.match(e.request, { ignoreSearch: true }).then(function (hit) {
      var red = fetch(e.request, { cache: "no-store" }).then(function (r) { if (r && r.ok) c.put(e.request, r.clone()); return r; });
      // 03/12 (Sofía en la feria: «Safari no puede abrir la página · Load failed»): sin señal y sin copia guardada, en vez del error de Safari
      // una pantalla «Sin señal» que vuelve a probar sola
      if (!hit) return red.catch(function (er) { if (e.request.mode === "navigate") return sinSenal(); throw er; });
      return Promise.race([red.catch(function () { return hit; }), new Promise(function (ok) { setTimeout(function () { ok(hit); }, 3000); })]);
    });
  }));
});
function sinSenal() {
  var h = '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>GIABA · sin señal</title>'
    + '<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#1b1b1a;color:#f2efe6;font:600 17px system-ui,-apple-system,sans-serif;text-align:center;padding:24px}'
    + 'b{display:block;font-size:24px;margin:10px 0}p{color:#a9a497;line-height:1.45;margin:0 0 18px}button{font:inherit;font-weight:800;font-size:18px;border:0;border-radius:14px;padding:15px 26px;background:#f5cd3d;color:#1b1b1a}</style></head>'
    + '<body><div><div style="font-size:44px">📶</div><b>Sin señal con la app</b><p>El celu no pudo conectarse. Probá con datos o wifi, o moverte un poco.<br>Vuelve a probar solo cada 5 segundos.</p>'
    + '<button onclick="location.reload()">Reintentar</button></div><script>setInterval(function(){fetch(location.href,{cache:"no-store"}).then(function(r){if(r.ok)location.reload();}).catch(function(){});},5000);</script></body></html>';
  return new Response(h, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } });
}
// 24/11 · Avisos al celu (mockup aprobado 23/11): el lugar arriba, el título y el texto; al tocar abre la pantalla que corresponde.
self.addEventListener("push", function (e) {
  var d = {}; try { d = e.data ? e.data.json() : {}; } catch (x) { d = { t: "GIABA", b: e.data ? e.data.text() : "" }; }
  // 25/11 (Lucas: «los textos quedaban medio cortados»): el título va corto; si con el lugar no entra en una línea, el lugar pasa al texto
  var t = d.t || "GIABA", l = d.l || "", junto = l && (l.length + t.length) <= 34;
  var titulo = junto ? l + " · " + t : t;
  var op = { body: d.b || "", icon: "icono-aviso.png", badge: "badge-aviso.png", tag: d.g || undefined, renotify: !!d.g, data: { u: d.u || "./web/menu.html" }, lang: "es-AR" };
  if (d.ac && d.ac.length) op.actions = d.ac.slice(0, 2).map(function (a, i) { return { action: "a" + i, title: String(a.t || a) }; });
  if (d.ac && d.ac.length) op.data.acc = d.ac.map(function (a) { return a.u || ""; });
  e.waitUntil(self.registration.showNotification(titulo, op));
});
self.addEventListener("notificationclick", function (e) {
  e.notification.close();
  var dd = e.notification.data || {}, u = dd.u || "./web/menu.html";
  if (e.action && dd.acc) { var i = +String(e.action).slice(1); if (dd.acc[i]) u = dd.acc[i]; }
  var url = new URL(u, self.registration.scope).href;
  // 29/12: la dirección queda anotada en el buzón «giaba-ir»: si el celu abre la app en el inicio o la trae sin moverla, la pantalla la lee y va
  var anotar = caches.open("giaba-ir").then(function (c) { return c.put("/__ir", new Response(JSON.stringify({ u: url, t: Date.now() }), { headers: { "Content-Type": "application/json" } })); }).catch(function () {});
  e.waitUntil(anotar.then(function () { return self.clients.matchAll({ type: "window", includeUncontrolled: true }); }).then(function (cs) {
    for (var k = 0; k < cs.length; k++) { if (cs[k].url === url && "focus" in cs[k]) return cs[k].focus(); }
    // 26/12 (Lucas: el aviso abría el inicio en vez de la venta): si la app ya está abierta en otra pantalla, se la trae y se la manda a la
    // dirección del aviso (navigate; si el celu no lo deja, la página se mueve sola con el mensaje «ir»)
    if (cs.length && "focus" in cs[0]) {
      var c0 = cs[0];
      return c0.focus().then(function (c) {
        c = c || c0;
        if (c.navigate) return c.navigate(url).catch(function () { try { c0.postMessage({ ir: url }); } catch (x) {} });
        try { c0.postMessage({ ir: url }); } catch (x) {}
      }).catch(function () { return self.clients.openWindow ? self.clients.openWindow(url) : null; });
    }
    return self.clients.openWindow ? self.clients.openWindow(url) : null;
  }));
});
