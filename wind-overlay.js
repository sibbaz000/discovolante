/* Discovolante tracker: two optional map layers, both OFF by default.
 *
 *  1. Wind forecast overlay: thin arrows on the map, a 3-hourly timeline for the next
 *     72 h, a legend with the model and its run time. The forecast file
 *     (wind-forecast.json, about 36 KB, built by family/wind_overlay.py) is fetched only
 *     when the visitor switches Wind on.
 *     Arrow convention: each arrow points the way the wind is BLOWING TO (downwind), the
 *     way most wind maps draw it. Speeds are 10 m wind in knots, GFS.
 *     Colours are the briefing scale (briefing.css / briefing.js): in-limit green
 *     #20CC00 (site yellow #E8FF00 in the dark theme), near the limit 22-25 kn orange,
 *     over 25 kn red #FF2226; plus a turquoise tier (#40E0D0) for winds under 15 kn (Sebi,
 *     8 Dec, not in the briefings). The map sea is navy in both themes, so the near-limit tier
 *     uses the briefing's dark-theme orange #FF8A1A (the light one, #B34700, is unreadable on navy).
 *  2. Latitude / longitude grid: drawn client-side only (no download). Spacing follows the
 *     zoom (10 deg, 5, 2, 1, 30', 10'), labels in nautical style (22°N, 34°W, 22°30′N).
 *
 * Needs: Leaflet map announced with the "dv-map-ready" event (detail.map, detail.boat),
 * i18n.js (DV), and wind-overlay.css. Text on the yellow "on" buttons is navy (CSS).
 */
(function () {
  "use strict";

  var DATA_URL = "wind-forecast.json";
  var LIGHT = 15, NEAR = 22, OVER = 25;           /* kn; 22/25 are the briefing limits; under 15 is the turquoise tier (Sebi, 8 Dec) */                       /* kn, same limits as the briefing */
  var COL = {
    light: { light: "#40E0D0", ok: "#20CC00", near: "#FF8A1A", over: "#FF2226" },
    dark:  { light: "#40E0D0", ok: "#20CC00", near: "#FF8A1A", over: "#FF2226" }
  };
  var GRID_STEPS = [10, 5, 2, 1, 0.5, 1 / 6];    /* degrees, coarse to fine */

  /* ---------- i18n: English is the source text; it / es dictionaries ride along ---------- */
  var IT = {
    "Wind forecast timeline": "Cronologia previsioni vento",
    "Wind": "Vento",
    "Grid": "Griglia",
    "Wind forecast": "Previsione del vento",
    "Latitude and longitude grid": "Griglia di latitudine e longitudine",
    "Wind forecast, next 72 hours": "Previsione del vento, prossime 72 ore",
        "Forecast time": "Ora della previsione",
    "Loading the wind forecast…": "Caricamento della previsione del vento…",
    "The wind forecast is not available right now.": "La previsione del vento non è disponibile in questo momento.",
    "{model} · run {run}": "{model} · emissione {run}",
    "GFS (NOAA), calibrated to on-board wind": "GFS (NOAA), calibrato sul vento di bordo",
    "under {n} kn": "sotto {n} nodi",
    "{a}–{b} kn": "{a}–{b} nodi",
    "over {n} kn": "oltre {n} nodi",
    "Wind at 10 m. Arrows point where the wind blows to.": "Vento a 10 m. Le frecce indicano dove soffia il vento.",
    "now": "adesso",
    "{when} ({rel})": "{when} ({rel})",
    "{where}: {kn} kn from {dir} ({deg}°)": "{where}: {kn} nodi da {dir} ({deg}°)",
    "Discovolante, current position": "Discovolante, posizione attuale",
    "Tap the map to read the wind at any point.": "Tocca la mappa per leggere il vento in un punto.",
    "Forecast model data, not for navigation.": "Dati del modello di previsione, non per la navigazione."
  };
  var ES = {
    "Wind forecast timeline": "Cronología de previsión de viento",
    "Wind": "Viento",
    "Grid": "Cuadrícula",
    "Wind forecast": "Pronóstico de viento",
    "Latitude and longitude grid": "Cuadrícula de latitud y longitud",
    "Wind forecast, next 72 hours": "Pronóstico de viento, próximas 72 horas",
        "Forecast time": "Hora del pronóstico",
    "Loading the wind forecast…": "Cargando el pronóstico de viento…",
    "The wind forecast is not available right now.": "El pronóstico de viento no está disponible en este momento.",
    "{model} · run {run}": "{model} · pasada {run}",
    "GFS (NOAA), calibrated to on-board wind": "GFS (NOAA), calibrado con el viento de a bordo",
    "under {n} kn": "menos de {n} nudos",
    "{a}–{b} kn": "{a}–{b} nudos",
    "over {n} kn": "más de {n} nudos",
    "Wind at 10 m. Arrows point where the wind blows to.": "Viento a 10 m. Las flechas indican hacia dónde sopla el viento.",
    "now": "ahora",
    "{when} ({rel})": "{when} ({rel})",
    "{where}: {kn} kn from {dir} ({deg}°)": "{where}: {kn} nudos del {dir} ({deg}°)",
    "Discovolante, current position": "Discovolante, posición actual",
    "Tap the map to read the wind at any point.": "Toca el mapa para leer el viento en cualquier punto.",
    "Forecast model data, not for navigation.": "Datos de modelo de pronóstico, no para navegar."
  };
  if (window.DV && DV.register) { DV.register("it", IT); DV.register("es", ES); }
  function T(k, v) {
    if (window.DV && DV.t) return DV.t(k, v);
    return String(k).replace(/\{(\w+)\}/g, function (m, n) { return v && v[n] != null ? v[n] : m; });
  }
  function num(n, d) { return window.DV && DV.num ? DV.num(n, d) : Number(n).toFixed(d || 0); }
  function when(d, style) { return window.DV && DV.when ? DV.when(d, style) : d.toUTCString(); }

  /* ---------- helpers ---------- */
  function isoDate(s) { return new Date(s); }
  function pad2(n) { return (n < 10 ? "0" : "") + n; }
  function dark() { return document.documentElement.classList.contains("theme-dark"); }
  function palette() { return dark() ? COL.dark : COL.light; }
  function tier(kn) { return kn > OVER ? "over" : (kn >= NEAR ? "near" : (kn >= LIGHT ? "ok" : "light")); }
  /* 21.67 -> 21°40′N ; 34 -> 34°W */
  function fmtDM(val, isLat, maxMin) {
    var h = isLat ? (val >= 0 ? "N" : "S") : (val >= 0 ? "E" : "W");
    var a = Math.abs(val), d = Math.floor(a + 1e-9), m = Math.round((a - d) * 60);
    if (m === 60) { d += 1; m = 0; }
    return d + "°" + (m ? pad2(m) + "′" : "") + h;
  }

  function init(map, opts) {
    opts = opts || {};
    var boat = opts.boat || null;                       /* [lat, lon] or null */
    var tools = document.querySelector(".map-tools");
    var frame = document.querySelector(".map-frame");
    if (!map || !tools || !frame || document.getElementById("btn-wind")) return;

    var S = { wind: true, grid: true, step: 0,   /* both layers ON by default (Sebi, 8 Dec 2026) */
              data: null, loading: false, probe: null, cache: {} };

    /* ----- DOM: buttons, legend (on the map), timeline panel (under the map) ----- */
    function mkBtn(id, label, aria) {
      var b = document.createElement("button");
      b.type = "button"; b.id = id; b.className = "dv-toggle";
      b.setAttribute("aria-pressed", "false");
      b.setAttribute("aria-label", T(aria));
      b.textContent = T(label);
      return b;
    }
    var bWind = mkBtn("btn-wind", "Wind", "Wind forecast");
    var bGrid = mkBtn("btn-grid", "Grid", "Latitude and longitude grid");
    tools.appendChild(bWind); tools.appendChild(bGrid);

    var legend = document.createElement("div");
    legend.className = "dv-wind-legend"; legend.hidden = true;
    legend.innerHTML =
      '<div class="dv-lg-row">' +
      '<span class="dv-lg-i"><i class="dv-dot dv-dot-light"></i><span data-k="light"></span></span>' +
      '<span class="dv-lg-i"><i class="dv-dot dv-dot-ok"></i><span data-k="ok"></span></span>' +
      '<span class="dv-lg-i"><i class="dv-dot dv-dot-near"></i><span data-k="near"></span></span>' +
      '<span class="dv-lg-i"><i class="dv-dot dv-dot-over"></i><span data-k="over"></span></span></div>' +
      '<div class="dv-lg-model" data-k="model"></div>';
    frame.appendChild(legend);

    var panel = document.createElement("div");
    panel.className = "dv-wind-panel"; panel.hidden = true;
    panel.setAttribute("role", "group");
    panel.setAttribute("aria-label", T("Wind forecast, next 72 hours"));
    panel.innerHTML =
      '<div class="dv-wp-heading"></div>' +
      '<div class="dv-wp-time"><span class="dv-wp-when" aria-live="polite"></span></div>' +
      '<div class="dv-wp-ctl">' +
      '<input class="dv-wp-range" type="range" min="0" max="0" step="1" value="0" aria-label="' + T("Forecast time") + '">' +
      '</div>' +
      '<div class="dv-wp-ticks" aria-hidden="true"></div>' +
      '<div class="dv-wp-read"></div>' +
      '<div class="dv-wp-note"></div>';
    frame.parentNode.insertBefore(panel, frame.nextSibling);
    var elWhen = panel.querySelector(".dv-wp-when"), elRead = panel.querySelector(".dv-wp-read"),
        elNote = panel.querySelector(".dv-wp-note"), rng = panel.querySelector(".dv-wp-range"),
        elTicks = panel.querySelector(".dv-wp-ticks");
    elNote.textContent = T("Forecast model data, not for navigation.");
    panel.querySelector(".dv-wp-heading").textContent = T("Wind forecast timeline");

    /* ----- canvas layers in their own Leaflet panes (grid under the route, wind above it) ----- */
    function mkLayer(name, z) {
      var pane = map.createPane(name);
      pane.style.zIndex = z; pane.style.pointerEvents = "none";
      var c = L.DomUtil.create("canvas", "dv-canvas", pane);
      return { c: c, ctx: c.getContext("2d") };
    }
    var gridL = mkLayer("dvGridPane", 350), windL = mkLayer("dvWindPane", 450);

    function fit(layer) {
      var sz = map.getSize(), dpr = Math.min(window.devicePixelRatio || 1, 2);
      var c = layer.c;
      if (c._w !== sz.x || c._h !== sz.y || c._d !== dpr) {
        c.width = Math.round(sz.x * dpr); c.height = Math.round(sz.y * dpr);
        c.style.width = sz.x + "px"; c.style.height = sz.y + "px";
        c._w = sz.x; c._h = sz.y; c._d = dpr;
      }
      layer.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      layer.ctx.clearRect(0, 0, sz.x, sz.y);
      L.DomUtil.setPosition(c, map.containerPointToLayerPoint([0, 0]));
      return sz;
    }

    /* ----- latitude / longitude grid ----- */
    function drawGrid() {
      var sz = fit(gridL), ctx = gridL.ctx;
      if (!S.grid) return;
      var w = sz.x, h = sz.y, z = map.getZoom();
      var pxDeg = 256 * Math.pow(2, z) / 360;
      var step = GRID_STEPS[0], i;
      for (i = GRID_STEPS.length - 1; i >= 0; i--) {
        if (GRID_STEPS[i] * pxDeg >= 62) { step = GRID_STEPS[i]; break; }
      }
      var b = map.getBounds();
      var south = Math.max(b.getSouth(), -80), north = Math.min(b.getNorth(), 80);
      var west = b.getWest(), east = b.getEast();
      var ink = "rgba(176,190,214,";
      ctx.lineCap = "butt";
      var font = (w < 640 ? 10 : 11) + "px " + (getComputedStyle(map.getContainer()).fontFamily || "monospace");
      var labels = [];
      var k0 = Math.ceil(south / step - 1e-9), k1 = Math.floor(north / step + 1e-9), k;
      for (k = k0; k <= k1; k++) {
        var lat = k * step;
        var y = Math.round(map.latLngToContainerPoint([lat, (west + east) / 2]).y) + 0.5;
        var major = Math.abs(lat / 10 - Math.round(lat / 10)) < 1e-6;
        ctx.strokeStyle = ink + (major ? "0.55)" : "0.34)"); ctx.lineWidth = major ? 0.9 : 0.6;
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
        labels.push({ t: fmtDM(lat, true), x: 6, y: y - 3, a: "left" });
      }
      var j0 = Math.ceil(west / step - 1e-9), j1 = Math.floor(east / step + 1e-9);
      if (j1 - j0 > 400) return;
      for (k = j0; k <= j1; k++) {
        var lon = k * step;
        var x = Math.round(map.latLngToContainerPoint([(south + north) / 2, lon]).x) + 0.5;
        var majorL = Math.abs(lon / 10 - Math.round(lon / 10)) < 1e-6;
        ctx.strokeStyle = ink + (majorL ? "0.55)" : "0.34)"); ctx.lineWidth = majorL ? 0.9 : 0.6;
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
        labels.push({ t: fmtDM(((lon + 540) % 360) - 180, false), x: x + 4, y: 13, a: "left", lon: true });
      }
      ctx.font = font; ctx.textBaseline = "alphabetic"; ctx.lineJoin = "round";
      /* Latitude labels sit at the left edge and longitude labels along the top edge, where the zoom
         control (+/-) and the map buttons (Whole route, Zoom to the boat, Wind, Grid) can cover them,
         above all on phones (Sebi, 10 Dec 2026). Measure those controls; a latitude label that would
         run under the zoom control is drawn just right of it, and a longitude label that would run
         under any of them drops to just below that control. */
      var cr = map.getContainer().getBoundingClientRect(), obs = [], zr = null;
      var obsEls = map.getContainer().querySelectorAll(".leaflet-control-zoom");
      var tools = map.getContainer().parentNode && map.getContainer().parentNode.querySelectorAll(".map-tools button");
      [].slice.call(obsEls).concat(tools ? [].slice.call(tools) : []).forEach(function (el) {
        var zb = el.getBoundingClientRect();
        if (!zb.width || !zb.height) return;
        var o = { l: zb.left - cr.left, r: zb.right - cr.left, t: zb.top - cr.top, b: zb.bottom - cr.top };
        if (o.b <= 0 || o.t >= h / 2) return;
        /* The +/- zoom control only matters for the longitude row on narrow (phone) maps; on desktop the
           top row stays where it was, and a label at the far left under it is handled as before. */
        if (el.classList.contains("leaflet-control-zoom")) zr = o;
        if (el.classList.contains("leaflet-control-zoom") && w >= 640) return;
        obs.push(o);
      });
      /* Longitude labels share one row along the top. If any would sit under a control, the whole
         row drops to just below the lowest control it meets, so the numbers stay in a tidy line.
         Desktop keeps the top row unless the labels really run under a control. */
      var rowY = 13, lonL = labels.filter(function (l) { return l.lon && l.x >= 4 && l.x <= w - 20; });
      function hits(l, y) {
        var tw = ctx.measureText(l.t).width, hit = null;
        obs.forEach(function (o) {
          if (l.x < o.r + 3 && l.x + tw > o.l - 3 && y > o.t - 3 && y - 10 < o.b + 3) {
            if (!hit || o.b > hit.b) hit = o;
          }
        });
        return hit;
      }
      for (var pass = 0; pass < 5; pass++) {
        var lowest = null;
        lonL.forEach(function (l) { var o = hits(l, rowY); if (o && (!lowest || o.b > lowest.b)) lowest = o; });
        if (!lowest) break;
        rowY = Math.round(lowest.b + 14);
      }
      labels.forEach(function (l) {
        if (!l.lon && rowY > 13 && Math.abs(l.y - (rowY - 4)) < 12) return;   /* latitude label level with the dropped longitude row */
        if (!l.lon && l.y < 26) return;            /* keep clear of the top row of longitude labels */
        if (l.y > h - 4 || l.x > w - 20) return;
        var align = l.a, lx = l.x, ly = l.lon ? rowY : l.y;
        var tw = ctx.measureText(l.t).width;
        if (l.lon) {
          if (l.x < 4 || hits(l, ly) || ly > h / 2) return;
        if (l.x < 48 && rowY === 13) return;       /* as before: top-row label under the +/- zoom control */
        } else if (zr) {
          var overlaps = lx < zr.r + 4 && lx + tw > zr.l - 4 && (ly + 3) > zr.t - 4 && (ly - 9) < zr.b + 4;
          if (overlaps) lx = zr.r + 6;
        }
        ctx.textAlign = align;
        ctx.strokeStyle = "rgba(26,36,63,0.9)"; ctx.lineWidth = 3; ctx.strokeText(l.t, lx, ly);
        ctx.fillStyle = "#E4EAF6"; ctx.fillText(l.t, lx, ly);
      });
    }

    /* ----- wind field ----- */
    function stepUV(si) {
      if (S.cache[si]) return S.cache[si];
      var D = S.data, n = D.s[si].length, U = new Float32Array(n), V = new Float32Array(n);
      for (var i = 0; i < n; i++) {
        var sp = D.s[si][i] / 10, a = D.d[si][i] * 5 * Math.PI / 180;   /* direction wind comes FROM */
        U[i] = -sp * Math.sin(a); V[i] = -sp * Math.cos(a);              /* east / north components of the flow */
      }
      return (S.cache[si] = { U: U, V: V });
    }
    function sample(si, lat, lon) {
      var D = S.data, la0 = D.lat[0], la1 = D.lat[1], ds = D.lat[2], lo0 = D.lon[0], lo1 = D.lon[1];
      if (lat < la0 || lat > la1 || lon < lo0 || lon > lo1) return null;
      var nLon = Math.round((lo1 - lo0) / D.lon[2]) + 1, nLat = Math.round((la1 - la0) / ds) + 1;
      var fy = (lat - la0) / ds, fx = (lon - lo0) / D.lon[2];
      var iy = Math.min(Math.floor(fy), nLat - 2), ix = Math.min(Math.floor(fx), nLon - 2);
      var ty = fy - iy, tx = fx - ix, f = stepUV(si);
      function g(A, y, x) { return A[y * nLon + x]; }
      function bil(A) {
        return (g(A, iy, ix) * (1 - tx) + g(A, iy, ix + 1) * tx) * (1 - ty) +
               (g(A, iy + 1, ix) * (1 - tx) + g(A, iy + 1, ix + 1) * tx) * ty;
      }
      var u = bil(f.U), v = bil(f.V), sp = Math.sqrt(u * u + v * v);
      var to = (Math.atan2(u, v) * 180 / Math.PI + 360) % 360;
      return { kn: sp, to: to, from: (to + 180) % 360 };
    }
    function arrow(ctx, x, y, kn, to, col, maxLen) {
      if (kn < 1) { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, 1.6, 0, 6.2832); ctx.fill(); return; }
      var len = Math.min(10 + Math.min(kn, 35) * 0.4, maxLen || 24);
      var r = to * Math.PI / 180, dx = Math.sin(r), dy = -Math.cos(r);
      var x0 = x - dx * len / 2, y0 = y - dy * len / 2, x1 = x + dx * len / 2, y1 = y + dy * len / 2;
      var hl = Math.max(4.5, len * 0.36), ang = 0.46, c = Math.cos(ang), sn = Math.sin(ang);
      var bx = -dx, by = -dy;
      ctx.beginPath();
      ctx.moveTo(x0, y0); ctx.lineTo(x1, y1);
      ctx.moveTo(x1 + hl * (bx * c - by * sn), y1 + hl * (bx * sn + by * c));
      ctx.lineTo(x1, y1);
      ctx.lineTo(x1 + hl * (bx * c + by * sn), y1 + hl * (-bx * sn + by * c));
      ctx.stroke();
    }
    function drawWind() {
      var sz = fit(windL), ctx = windL.ctx;
      if (!S.wind || !S.data) return;
      var D = S.data, pal = palette();
      var pxDeg = 256 * Math.pow(2, map.getZoom()) / 360;
      var minPx = sz.x < 640 ? 40 : 32, spacing = 4, cands = [0.25, 0.5, 1, 2, 4], i;
      for (i = 0; i < cands.length; i++) { spacing = cands[i]; if (cands[i] * pxDeg >= minPx) break; }
      var b = map.getBounds().pad(0.04);
      var la0 = Math.max(D.lat[0], b.getSouth()), la1 = Math.min(D.lat[1], b.getNorth());
      var lo0 = Math.max(D.lon[0], b.getWest()), lo1 = Math.min(D.lon[1], b.getEast());
      var maxLen = Math.max(9, spacing * pxDeg - 9);
      ctx.lineCap = "round"; ctx.lineJoin = "round";
      for (var la = Math.ceil(la0 / spacing - 1e-9) * spacing; la <= la1 + 1e-9; la += spacing) {
        for (var lo = Math.ceil(lo0 / spacing - 1e-9) * spacing; lo <= lo1 + 1e-9; lo += spacing) {
          var w = sample(S.step, la, lo);
          if (!w) continue;
          var p = map.latLngToContainerPoint([la, lo]), t = tier(w.kn);
          ctx.strokeStyle = ctx.fillStyle = pal[t];
          ctx.lineWidth = t === "over" ? 2 : 1.4;
          arrow(ctx, p.x, p.y, w.kn, w.to, pal[t], maxLen);
        }
      }
      if (S.probe) {                                  /* ring where the readout is taken */
        var q = map.latLngToContainerPoint([S.probe.lat, S.probe.lon]);
        ctx.strokeStyle = "#F3F1EC"; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(q.x, q.y, 9, 0, 6.2832); ctx.stroke();
      }
    }

    var queued = false;
    function redraw() {
      if (queued) return;
      queued = true;
      requestAnimationFrame(function () { queued = false; drawGrid(); drawWind(); });
    }
    map.on("move viewreset resize moveend", redraw);
    map.on("zoomstart", function () { gridL.c.style.opacity = 0; windL.c.style.opacity = 0; });
    map.on("zoomend", function () { redraw(); gridL.c.style.opacity = 1; windL.c.style.opacity = 1; });
    document.addEventListener("discovolante-theme", redraw);

    /* ----- timeline panel ----- */
    function stepDate(i) { return new Date(isoDate(S.data.t0).getTime() + i * S.data.dt * 3600e3); }
    function relLabel(d) {
      var h = Math.round((d.getTime() - Date.now()) / 3600e3);
      if (Math.abs(h) < 2) return T("now");
      return (h > 0 ? "+" : "−") + Math.abs(h) + " h";
    }
    function legendText() {
      var k = function (n) { return legend.querySelector('[data-k="' + n + '"]'); };
      k("light").textContent = T("under {n} kn", { n: LIGHT });
      k("ok").textContent = T("{a}–{b} kn", { a: LIGHT, b: NEAR });
      k("near").textContent = T("{a}–{b} kn", { a: NEAR, b: OVER });
      k("over").textContent = T("over {n} kn", { n: OVER });
      var run = S.data && S.data.run ? when(isoDate(S.data.run), "full") : "";
      k("model").textContent = S.data ? T("{model} · run {run}", { model: T(S.data.model), run: run }) : "";
      legend.title = T("Wind at 10 m. Arrows point where the wind blows to.");
    }
    function readout() {
      if (!S.data) { elRead.textContent = ""; return; }
      var p = S.probe;
      if (!p) { elRead.textContent = T("Tap the map to read the wind at any point."); return; }
      var w = sample(S.step, p.lat, p.lon);
      if (!w) { elRead.textContent = T("Tap the map to read the wind at any point."); return; }
      var where = p.boat ? T("Discovolante, current position") : fmtDM(p.lat, true) + " " + fmtDM(p.lon, false);
      elRead.textContent = T("{where}: {kn} kn from {dir} ({deg}°)", {
        where: where, kn: num(w.kn, 0), dir: window.DV && DV.compass ? DV.compass(w.from) : Math.round(w.from) + "°",
        deg: String(Math.round(w.from) % 360).padStart(3, "0")
      });
    }
    function setStep(i, fromSlider) {
      if (!S.data) return;
      S.step = Math.max(0, Math.min(S.data.n - 1, i));
      if (!fromSlider) rng.value = S.step;
      var d = stepDate(S.step);
      elWhen.textContent = T("{when} ({rel})", { when: when(d, "full"), rel: relLabel(d) });
      rng.setAttribute("aria-valuetext", elWhen.textContent);
      readout(); redraw();
    }
    /* Tick labels under the slider: every 6 h (UTC hour 00, 06, 12, 18); the slider itself keeps 3-hourly steps.
       00 UTC carries the weekday ("Tue 00"); the others are the hour only ("06", "12", "18").
       Labels are thinned only if they would overlap (day markers kept first). Tick marks stay on every 6 h label. */
    var DOW = { en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
                it: ["dom", "lun", "mar", "mer", "gio", "ven", "sab"],
                es: ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"] };
    var dowOf = function (d) { return (DOW[(window.DV && DV.lang) || "en"] || DOW.en)[d.getUTCDay()]; };
    function buildTicks() {
      elTicks.textContent = "";
      if (!S.data) return;
      var D = S.data, list = [], i;
      for (i = 0; i < D.n; i++) {
        var d = stepDate(i);
        if (d.getUTCHours() % 6 !== 0) continue;
        var day = d.getUTCHours() === 0;
        var el = document.createElement("span");
        el.className = "dv-tick" + (day ? " dv-tick-day" : "");
        el.innerHTML = '<i></i><b></b>';
        el.querySelector("b").textContent = (day ? dowOf(d) + " " : "") + pad2(d.getUTCHours());
        elTicks.appendChild(el);
        list.push({ i: i, el: el, day: day });
      }
      S.ticks = list;
      layoutTicks(list);
    }
    function layoutTicks(list) {
      if (!list || !list.length || !S.data) return;
      var w = rng.offsetWidth, thumb = parseFloat(getComputedStyle(elTicks).getPropertyValue("--thumb")) || 18;
      if (!w) return;
      var n1 = Math.max(1, S.data.n - 1), track = w - thumb;
      var items = list.map(function (t) { t.x = thumb / 2 + (t.i / n1) * track; return t; });
      var kept = [];
      function fits(t) {
        var tw = t.el.offsetWidth, half = tw / 2;
        var l = t.x - half, r = t.x + half;
        if (l < -2) t.x += -2 - l;
        if (r > w + 2) t.x -= r - (w + 2);
        for (var k = 0; k < kept.length; k++) {
          var o = kept[k];
          if (Math.abs(o.x - t.x) < (o.el.offsetWidth + tw) / 2 + 6) return false;
        }
        return true;
      }
      items.forEach(function (t) { t.el.classList.remove("dv-nolabel"); });
      items.filter(function (t) { return t.day; }).forEach(function (t) { if (fits(t)) kept.push(t); else t.el.classList.add("dv-nolabel"); });
      items.filter(function (t) { return !t.day; }).forEach(function (t) { if (fits(t)) kept.push(t); else t.el.classList.add("dv-nolabel"); });
      items.forEach(function (t) { t.el.style.left = t.x + "px"; });
    }
    if (window.ResizeObserver) new ResizeObserver(function () { layoutTicks(S.ticks); }).observe(elTicks);
    rng.addEventListener("input", function () { setStep(+rng.value, true); });
    map.on("click", function (e) {
      if (!S.wind || !S.data) return;
      var D = S.data;
      if (e.latlng.lat < D.lat[0] || e.latlng.lat > D.lat[1] || e.latlng.lng < D.lon[0] || e.latlng.lng > D.lon[1]) return;
      S.probe = { lat: e.latlng.lat, lon: e.latlng.lng, boat: false };
      readout(); redraw();
    });

    /* ----- toggles ----- */
    function load() {
      if (S.data || S.loading) return;
      S.loading = true;
      elWhen.textContent = T("Loading the wind forecast…");
      fetch(DATA_URL + "?h=" + Math.floor(Date.now() / 3600e3))
        .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
        .then(function (d) {
          S.data = d; S.loading = false;
          rng.max = d.n - 1;
          var now = Math.round((Date.now() - isoDate(d.t0).getTime()) / (d.dt * 3600e3));
          if (boat) S.probe = { lat: boat[0], lon: boat[1], boat: true };
          legendText();
          buildTicks();
          vis();
          setStep(Math.max(0, Math.min(d.n - 1, now)));
        })
        .catch(function () {
          S.loading = false;
          elWhen.textContent = T("The wind forecast is not available right now.");
        });
    }
    function vis() { legend.hidden = !(S.wind && S.data); panel.hidden = !S.wind; layoutTicks(S.ticks); }
    function setWind(on) {
      S.wind = on;
      bWind.setAttribute("aria-pressed", on ? "true" : "false");
      if (on) load();
      vis(); redraw();
    }
    /* Default ON: reflect it on the buttons and fetch the forecast now. */
    bWind.setAttribute("aria-pressed", S.wind ? "true" : "false");
    bGrid.setAttribute("aria-pressed", S.grid ? "true" : "false");
    if (S.wind) setWind(true);
    if (S.grid) redraw();

    bWind.addEventListener("click", function () { setWind(!S.wind); });
    bGrid.addEventListener("click", function () {
      S.grid = !S.grid;
      bGrid.setAttribute("aria-pressed", S.grid ? "true" : "false");
      redraw();
    });
    window.__dvWind = { state: S, setStep: setStep, setWind: setWind, redraw: redraw };
  }

  function boot(ev) {
    var d = (ev && ev.detail) || {};
    init(d.map || window.__dvLeaflet, { boat: d.boat });
  }
  document.addEventListener("dv-map-ready", boot);
  if (window.__dvLeaflet) boot();
  window.DVWindOverlay = { init: init };
})();
