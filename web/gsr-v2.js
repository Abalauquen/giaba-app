/* GIABA v2 · el «cable» de las pantallas: google.script.run → la base (función giaba-v2). Sin Google en ningún paso.
   Las pantallas son las mismas de siempre (Index*.html): llaman google.script.run.withSuccessHandler(…).fn(args) y esto lo manda a la base.
   · entrar (lista de nombres, validar el PIN, pase): { entrar } · páginas públicas: { publica }
   · lecturas (get…): { token, fn, args } · todo lo demás es un guardado: { token, fn, args, guardar, uid }
   · sin señal: el guardado queda en la cola del celu y sale solo cuando vuelve (la base lo hace una sola vez por uid)
   Necesita self.GIABA_SUPA = { url, key } (la URL y la clave pública de la base). */
(function () {
  var SUPA = self.GIABA_SUPA || {}, URL_FN = SUPA.url + "/functions/v1/giaba-v2";
  var LEE = /^(get|ver|buscar|listar|borradoresListar$|reclamosDeVenta$|feriaIniciada$|validarAcceso$|getNombresConAcceso$)/;
  var PUBLICAS = { getChacraPublico: 1, getReservaChacra: 1, getRetiroPublico: 1, reservarChacra: 1, interesadoNuevo: 1, visitasPaso: 1, cancelarReservaChacra: 1, retNuevoPublico: 1, reservarRetiro: 1, cancelarRetiro: 1 };
  var NO_COLA = /^(factur|anular|emitir|personas|borrar|eliminar|publicar|guardarPrecios|enviar|mandar|entrar|refacturar|notaCredito|marcarPagadoTN|cajaInicial)/i;
  var NADA = { registrarTiemposApp: 1, biSubirAhora: 1 };   // de Google: en la v2 no hace falta (los tiempos los anota la base)
  function lsG(k, f) { try { var v = localStorage.getItem(k); return v === null ? f : JSON.parse(v); } catch (e) { return f; } }
  function lsS(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function quien() { var a = lsG("giaba_auth", null); return a && a.nombre ? a : null; }
  function post(body, ms, cb) {
    var listo = false, ctl = typeof AbortController === "function" ? new AbortController() : null;
    var h = { apikey: SUPA.key, "Content-Type": "application/json" }; if (!/^sb_/.test(String(SUPA.key))) h.Authorization = "Bearer " + SUPA.key;
    var tmo = setTimeout(function () { if (listo) return; listo = true; try { ctl && ctl.abort(); } catch (e) {} cb(null, true); }, ms);
    fetch(URL_FN, { method: "POST", headers: h, body: JSON.stringify(body), signal: ctl ? ctl.signal : undefined })
      .then(function (r) { return r.json(); })
      .then(function (j) { if (listo) return; listo = true; clearTimeout(tmo); cb(j, false); }, function () { if (listo) return; listo = true; clearTimeout(tmo); cb(null, true); });
  }
  // ---- el pase (token de 45 días) ----
  var esperan = [], pidiendo = false;
  function paseOk(p, a) { return p && p.token && a && p.nombre && String(p.nombre).toLowerCase() === String(a.nombre).toLowerCase() && p.vence * 1000 > Date.now() + 86400000; }
  function entrar(nombre, pin, cb) {
    post({ entrar: { nombre: String(nombre || ""), pin: String(pin || "") } }, 20000, function (j) {
      if (j && j.status === "ok" && j.token) lsS("ap_pase", { status: "ok", nombre: j.nombre, token: j.token, vence: j.vence, url: j.url, key: j.key, acc: j.acc });
      cb(j);
    });
  }
  function conPase(cb) {
    var a = quien(), p = lsG("ap_pase", null);
    if (paseOk(p, a)) return cb(p);
    if (!a || !a.pin) return cb(null);
    esperan.push(cb); if (pidiendo) return; pidiendo = true;
    entrar(a.nombre, a.pin, function (j) { pidiendo = false; var p2 = j && j.status === "ok" ? lsG("ap_pase", null) : null; esperan.splice(0).forEach(function (f) { try { f(p2); } catch (e) {} }); });
  }
  // las funciones que empiezan con (nombre, PIN) de quien está: esos dos no viajan (la base pone quién es y su pase)
  function sinQ(n, a) { if ((self.GIABA_SINQ || {})[n]) return true; var q = quien(); return !(q && a.length >= 2 && String(a[0]) === String(q.nombre) && String(a[1]) === String(q.pin)); }
  // ---- cola sin señal ----
  var COLA_K = "ap_cola", MANDANDO = false, TM = null;
  function nuevoUid() { return "ap-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10); }
  function colaLeer() { var c = lsG(COLA_K, []); return Array.isArray(c) ? c : []; }
  function colaAviso() {
    try {
      var n = colaLeer().length, el = document.getElementById("apColaAviso");
      if (!n) { if (el) el.remove(); return; }
      if (!el) {
        el = document.createElement("div"); el.id = "apColaAviso";
        el.style.cssText = "position:fixed;left:50%;transform:translateX(-50%);bottom:calc(14px + env(safe-area-inset-bottom,0px));z-index:99999;background:#3a3214;color:#FFD100;border:1px solid #6b5a14;border-radius:999px;padding:8px 14px;font:600 13px system-ui;box-shadow:0 4px 14px rgba(0,0,0,.4);cursor:pointer";
        el.addEventListener("click", colaMandar); (document.body || document.documentElement).appendChild(el);
      }
      el.textContent = "📶 " + n + (n === 1 ? " guardado espera" : " guardados esperan") + " señal · se mandan solos";
    } catch (e) {}
    if (!TM && colaLeer().length) TM = setTimeout(function () { TM = null; colaMandar(); }, 20000);
  }
  function colaMandar() {
    if (MANDANDO) return; var c = colaLeer(), q = quien(); if (!c.length || !q) return colaAviso();
    var it = null; for (var i = 0; i < c.length; i++) if (String(c[i].quien || "").toLowerCase() === String(q.nombre).toLowerCase()) { it = c[i]; break; }
    if (!it) return;   // lo guardó otra persona en este celu: sale cuando esa persona entre
    MANDANDO = true;
    guardar(it.n, it.a, it.uid, function (j, red) {
      MANDANDO = false;
      if (red || !j || j.status === "token") return colaAviso();
      lsS(COLA_K, colaLeer().filter(function (x) { return x.uid !== it.uid; }));
      colaAviso(); setTimeout(colaMandar, 300);
    });
  }
  try { window.addEventListener("online", function () { setTimeout(colaMandar, 800); });
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { colaAviso(); setTimeout(colaMandar, 1500); }); else setTimeout(function () { colaAviso(); colaMandar(); }, 1500); } catch (e) {}
  // ---- llamar ----
  function guardar(n, a, uid, cb) {
    conPase(function (p) {
      if (!p) return cb({ status: "token" }, false);
      var sq = sinQ(n, a), args = sq ? a : a.slice(2);
      post({ token: p.token, fn: n, args: args, sinQuien: sq, guardar: true, uid: uid }, 90000, function (j, red) { if (j && j.status === "token") lsS("ap_pase", null); cb(j, red); });
    });
  }
  function leer(n, a, cb, intento) {
    conPase(function (p) {
      if (!p) return cb({ status: "token" }, false);
      var sq = sinQ(n, a), args = sq ? a : a.slice(2);
      post({ token: p.token, fn: n, args: args, sinQuien: sq }, 45000, function (j, red) {
        if (j && j.status === "token") { lsS("ap_pase", null); if (!intento) return leer(n, a, cb, 1); }
        if (red && !intento) return leer(n, a, cb, 1);   // se cortó: una vez más
        cb(j, red);
      });
    });
  }
  // ---- lecturas sin señal (16/12, Lucas: «todo lo que se pueda hacer para que la app no necesite internet, sobre todo Ferias») ----
  // Cada lectura que sale bien queda guardada en el celu (la última de cada pantalla). Si después no hay señal, se muestra esa copia
  // con un cartelito que dice de qué hora es, en vez de «no se pudo leer». Lo grande (más de 150 KB) no se guarda; quedan las 80 más nuevas.
  var RC = "ap_rc:", RC_IX = "ap_rc_ix", RC_MAX = 80, RC_KB = 150;
  function rcClave(n, a) { var q = quien(); return RC + (q ? String(q.nombre).toLowerCase() : "") + ":" + n + ":" + JSON.stringify(a).slice(0, 400); }
  function rcGuardar(n, a, r) {
    try {
      var txt = JSON.stringify({ t: Date.now(), r: r }); if (txt.length > RC_KB * 1024) return;
      var k = rcClave(n, a), ix = lsG(RC_IX, []); if (!Array.isArray(ix)) ix = [];
      ix = ix.filter(function (x) { return x !== k; }); ix.push(k);
      while (ix.length > RC_MAX) { try { localStorage.removeItem(ix.shift()); } catch (e) {} }
      try { localStorage.setItem(k, txt); }
      catch (e) { while (ix.length > 1) { try { localStorage.removeItem(ix.shift()); } catch (e2) {} try { localStorage.setItem(k, txt); break; } catch (e3) {} } }
      lsS(RC_IX, ix);
    } catch (e) {}
  }
  // solo copias de HOY (lo de ayer puede engañar: el stock llevado, la caja, los pedidos del día); salvo lo que casi no cambia
  var RC_DIAS = { getProductosLocal: 1, getConfig: 1, getMisFerias: 1, getNotasFerias: 1 };
  function rcLeer(n, a) { var c = lsG(rcClave(n, a), null); if (!c || !c.t) return null;
    if (!RC_DIAS[n] && new Date(c.t).toDateString() !== new Date().toDateString()) return null; return c; }
  function rcAviso(t) {
    try {
      var el = document.getElementById("apCopiaAviso");
      if (!t) { if (el) el.remove(); return; }
      if (!el) {
        el = document.createElement("div"); el.id = "apCopiaAviso";
        el.style.cssText = "position:fixed;left:50%;transform:translateX(-50%);top:calc(8px + env(safe-area-inset-top,0px));z-index:99999;background:#3a3214;color:#FFD100;border:1px solid #6b5a14;border-radius:999px;padding:8px 16px;font:700 14px Manrope,system-ui,sans-serif;box-shadow:0 6px 18px rgba(0,0,0,.4);max-width:92vw;text-align:center";
        (document.body || document.documentElement).appendChild(el);
      }
      var d = new Date(t), hoy = new Date(), hh = ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2);
      el.textContent = "📵 Sin señal · mostrando lo guardado " + (d.toDateString() === hoy.toDateString() ? "a las " + hh : "el " + d.getDate() + "/" + (d.getMonth() + 1) + " " + hh);
    } catch (e) {}
  }
  function llamar(n, a, ok, fail) {
    var mal = function (msg) { var e = new Error(msg); if (fail) fail(e); else if (window.console) console.error(e); };
    if (NADA[n]) return setTimeout(function () { if (ok) ok({ status: "ok" }); }, 0);
    if (n === "getNombresConAcceso") return post({ entrar: { nombres: true } }, 20000, function (j) { if (j && j.status === "ok") ok(j.nombres.map(function (x) { return x.n; })); else mal("No se pudo leer la lista de nombres. Probá de nuevo."); });
    if (n === "validarAcceso" || n === "apToken" || n === "vfToken") return entrar(a[0], a[1], function (j) {
      if (!j) return mal("Sin conexión. Probá de nuevo.");
      if (j.status !== "ok") return ok({ status: j.status === "bloqueado" ? "denegado" : j.status, msg: j.msg });
      ok(n === "validarAcceso" ? j.acc : { status: "ok", nombre: j.nombre, token: j.token, vence: j.vence, url: j.url, key: j.key });
    });
    if (PUBLICAS[n]) return post({ publica: true, fn: n, args: a }, 45000, function (j) { if (j && j.status === "ok") ok(j.r); else mal((j && j.msg) || "No se pudo. Probá de nuevo."); });
    if (LEE.test(n) && navigator.onLine === false && n !== "validarAcceso") { var c0 = rcLeer(n, a); if (c0) { rcAviso(c0.t); return setTimeout(function () { ok(c0.r); }, 0); } }   // el celu ya sabe que no hay señal: no espera
    if (LEE.test(n)) return leer(n, a, function (j, red) {
      if (j && j.status === "ok") { rcGuardar(n, a, j.r); rcAviso(null); return ok(j.r); }
      if (red || (j && j.status === "token" && !navigator.onLine)) { var c = rcLeer(n, a); if (c) { rcAviso(c.t); return ok(c.r); } }
      if (j && j.status === "token") return ok({ status: "denegado", msg: "Entrá de nuevo con tu PIN" });
      mal((j && j.msg) || "No se pudo leer de la base. Probá de nuevo en un ratito.");
    });
    var uid = nuevoUid();
    guardar(n, a, uid, function (j, red) {
      if (j && j.status === "ok") { lsS("ap_sucio", Date.now()); return ok(j.r); }
      if (red && !NO_COLA.test(n) && quien()) {   // sin señal: a la cola del celu; la pantalla sigue como si hubiera guardado
        var c = colaLeer(); c.push({ uid: uid, n: n, a: a, quien: quien().nombre, t: Date.now() }); lsS(COLA_K, c); colaAviso();
        return ok({ status: "ok", enCola: true, msg: "📶 Sin señal: quedó guardado en el celu. Se manda solo cuando vuelva la señal." });
      }
      if (j && j.status === "token") return ok({ status: "denegado", msg: "Entrá de nuevo con tu PIN" });
      mal((j && j.msg) || "No se pudo guardar: sin conexión con la base. Probá de nuevo.");
    });
  }
  function cadena(ok, fail, uo) {
    return new Proxy({}, { get: function (_, k) {
      if (k === "withSuccessHandler") return function (f) { return cadena(f, fail, uo); };
      if (k === "withFailureHandler") return function (f) { return cadena(ok, f, uo); };
      if (k === "withUserObject") return function (o) { return cadena(ok, fail, o); };
      if (typeof k !== "string") return undefined;
      return function () {
        var a = Array.prototype.slice.call(arguments);
        llamar(k, JSON.parse(JSON.stringify(a)), function (v) { if (ok) ok(v, uo); }, function (e) { if (fail) fail(e, uo); else if (window.console) console.error(e); });
      };
    } });
  }
  window.google = window.google || {}; google.script = google.script || {};
  google.script.run = cadena(null, null, undefined);
  google.script.url = { getLocation: function (cb) { try { var q = {}; new URLSearchParams(location.search).forEach(function (v, k) { q[k] = v; }); cb({ parameter: q, hash: location.hash.slice(1) }); } catch (e) { cb({ parameter: {}, hash: "" }); } } };
  google.script.host = google.script.host || { close: function () {}, setHeight: function () {}, setWidth: function () {} };
  try { window.giabaPase = function (cb) { conPase(cb); }; } catch (e) {}   // los avisos al celu usan el mismo pase
  // los errores de pantalla de los celulares quedan anotados solos en la base (rt_fallas «pantalla:…»): máximo 5 por vez, sin repetir
  var ERR_N = 0, ERR_V = {}, TOQUE = "";
  function errAnotar(msg, donde) {
    msg = String(msg || "").slice(0, 200); if (!msg || /ResizeObserver|^Script error\.?$/.test(msg)) return;
    var k = msg + "|" + donde; if (ERR_V[k] || ERR_N >= 5) return; ERR_V[k] = 1; ERR_N++;
    conPase(function (p) { if (p) post({ token: p.token, error: { app: self.GIABA_APP_TAG || "", msg: msg, donde: donde, toque: TOQUE } }, 10000, function () {}); });
  }
  try {
    document.addEventListener("click", function (e) { try { var b = e.target && e.target.closest ? e.target.closest("button,a,[onclick],[data-sku],.chip,.btn") : null; if (b) TOQUE = (b.id ? "#" + b.id + " " : "") + String(b.textContent || "").replace(/\s+/g, " ").trim().slice(0, 50); } catch (_) {} }, true);
    window.addEventListener("error", function (e) { if (e && (e.message || e.error)) errAnotar(e.message || (e.error && e.error.message), String(e.filename || "").split("/").pop().split("?")[0] + ":" + (e.lineno || 0)); });
    window.addEventListener("unhandledrejection", function (e) { var r = e && e.reason; errAnotar("promesa: " + ((r && r.message) || r), ""); });
    window.__apError = function (e, donde) { errAnotar((e && e.message) || String(e), "atrapado:" + (donde || "")); };
  } catch (e) {}
})();
