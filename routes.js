/* Discovolante tracker: "Routes" drop-down (Sebi, 15 Dec 2026 09:07 UTC).
 *
 * Replaces the old "Projected" toggle. A "Routes" button in .map-tools opens a drop-down
 * listing the briefing's route options (routes.json, built by publish_github.py from
 * family/routes_options.json). Each route has its own on/off checkbox; choices are kept in
 * localStorage "dv-routes". All routes start OFF. Each route is drawn as a thin solid line
 * in its own colour with ONE tag showing just its route code. No gybe dots, no waypoint
 * rings or per-waypoint tags. Not for navigation.
 *
 * From 18 Dec 2026 (Sebi, ~19:35 EST): E-B is the only real route. When routes.json carries
 * "onlyActive": "E-B" (written by publish_github.py from family/routes_options.json), every
 * other route is listed greyed out and disabled (checkbox disabled, aria-disabled, no pointer
 * events, clicks ignored) and is never drawn, whatever an older localStorage "dv-routes"
 * holds. E-B is on by default and always the active route; only the visitor's own E-B choice
 * made after the lock (stored under "dv-routes-lock") is remembered.
 *
 * From 20 Dec 2026 (Sebi): Martino's Chicane ("MC") is the priority route and E-B the comparison
 * route; all greyed-out routes are removed. When routes.json carries "priority": "MC" (and no
 * onlyActive lock), that route is listed first and is on by default; the other listed routes
 * (E-B, "secondary": true, drawn dashed and thinner) are off by default and freely selectable.
 * Visitor choices are kept under "dv-routes-priority". Routes flagged disabled are not listed.
 */
(function () {
  "use strict";

  var KEY = "dv-routes";
  var URL_ = "routes.json";
  var IT = { "Routes": "Rotte", "Route options": "Opzioni di rotta", "Routes on the map": "Rotte sulla mappa",
    "Martino's Chicane (priority)": "Chicane di Martino (prioritaria)", "E-B comparison: N of Anegada": "E-B confronto: N di Anegada" };
  var ES = { "Routes": "Rutas", "Route options": "Opciones de ruta", "Routes on the map": "Rutas en el mapa",
    "Martino's Chicane (priority)": "Chicane de Martino (prioritaria)", "E-B comparison: N of Anegada": "E-B comparación: N de Anegada" };
  if (window.DV && DV.register) { DV.register("it", IT); DV.register("es", ES); }
  function T(k) { return window.DV && DV.t ? DV.t(k) : k; }

  function readPref() {
    try { var v = JSON.parse(localStorage.getItem(KEY) || "{}"); return v && typeof v === "object" ? v : {}; } catch (e) { return {}; }
  }
  function savePref(p) { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch (e) { /* private mode */ } }
  var PRIO_KEY = "dv-routes-priority";
  function readPrio() {
    try { var v = JSON.parse(localStorage.getItem(PRIO_KEY) || "null"); return v && typeof v === "object" ? v : {}; } catch (e) { return {}; }
  }
  function savePrio(code, on) {
    try { var v = readPrio(); v[code] = on; localStorage.setItem(PRIO_KEY, JSON.stringify(v)); } catch (e) { /* private mode */ }
  }
  var LOCK_KEY = "dv-routes-lock";
  function readLock(code) {
    /* E-B choice made after the lock: true/false, or null when the visitor has not chosen yet */
    try {
      var v = JSON.parse(localStorage.getItem(LOCK_KEY) || "null");
      return v && typeof v === "object" && v.code === code && typeof v.on === "boolean" ? v.on : null;
    } catch (e) { return null; }
  }
  function saveLock(code, on) {
    try { localStorage.setItem(LOCK_KEY, JSON.stringify({ code: code, on: on })); } catch (e) { /* private mode */ }
  }

  function boot(ev) {
    var map = ev.detail && ev.detail.map;
    var tools = document.querySelector(".map-tools");
    var frame = document.querySelector(".map-frame");
    if (!map || !tools || !frame || !window.L || document.getElementById("btn-routes")) return;

    var btn = document.createElement("button");
    btn.type = "button"; btn.id = "btn-routes"; btn.className = "dv-toggle dv-routes-btn";
    btn.innerHTML = '<span class="dv-routes-lbl"></span><span class="dv-routes-caret" aria-hidden="true">\u25be</span>';
    btn.querySelector(".dv-routes-lbl").textContent = T("Routes");
    btn.setAttribute("aria-haspopup", "true");
    btn.setAttribute("aria-expanded", "false");
    btn.setAttribute("aria-controls", "routes-menu");
    btn.setAttribute("aria-pressed", "false");
    tools.appendChild(btn);

    var menu = document.createElement("div");
    menu.id = "routes-menu"; menu.className = "dv-routes-menu";
    menu.setAttribute("role", "group");
    menu.setAttribute("aria-label", T("Route options"));
    menu.hidden = true;
    frame.appendChild(menu);

    if (!map.getPane("dvRoutesPane")) {
      var pane = map.createPane("dvRoutesPane");
      pane.style.zIndex = 385;           /* under the tracks (400), above tiles */
    }
    if (!map.getPane("dvRouteTagPane")) {
      var tp = map.createPane("dvRouteTagPane");
      tp.style.zIndex = 640;             /* above markers so code tags stay readable */
      tp.style.pointerEvents = "none";
    }
    var renderer = L.svg({ pane: "dvRoutesPane", padding: 0.5 });

    var routes = [];
    var pref = readPref();
    var layers = {};   /* code -> {line, halo, tag} */
    var boat = ev.detail.boat;

    var only = null;   /* route code that is the only active route, or null (no lock) */
    var priority = null;   /* 20 Dec 2026: priority route code (Martino's Chicane), or null */
    function flagged(code) {
      return routes.some(function (r) { return r.code === code && r.disabled === true; });
    }
    function locked(code) { return (only !== null && code !== only) || flagged(code); }
    function isOn(code) {
      if (only !== null) {
        if (code !== only || flagged(code)) return false;   /* locked routes are never drawn */
        var c = readLock(only);
        return c === null ? true : c;            /* E-B on by default */
      }
      if (priority !== null) {
        if (flagged(code)) return false;
        var pc = readPrio()[code];
        if (typeof pc === "boolean") return pc;
        return code === priority;              /* priority route on by default, others off */
      }
      return pref[code] === true && !flagged(code);
    }

    function build(doc) {
      only = (doc && typeof doc.onlyActive === "string" && doc.onlyActive) ? doc.onlyActive : null;
      priority = (doc && typeof doc.priority === "string" && doc.priority) ? doc.priority : null;
      routes = (doc && Array.isArray(doc.routes) ? doc.routes : []).filter(function (r) {
        return r && r.code && Array.isArray(r.points) && r.points.length >= 2;
      });
      if (priority !== null) {
        /* 20 Dec 2026 (Sebi): greyed-out / retired routes are removed from the list entirely */
        routes = routes.filter(function (r) { return r.disabled !== true; });
        routes.sort(function (a, b) { return (b.code === priority) - (a.code === priority); });
      }
      menu.innerHTML = "";
      routes.forEach(function (r) {
        var lab = document.createElement("label");
        lab.className = "dv-routes-item";
        var cb = document.createElement("input");
        cb.type = "checkbox"; cb.checked = isOn(r.code); cb.dataset.code = r.code;
        var off = locked(r.code) || r.disabled === true;
        if (off) {
          lab.className += " dv-routes-off";
          lab.setAttribute("aria-disabled", "true");
          cb.disabled = true; cb.checked = false;
          cb.setAttribute("aria-disabled", "true");
          cb.tabIndex = -1;
          lab.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); });
        }
        var sw = document.createElement("span");
        sw.className = "dv-routes-swatch"; sw.style.background = r.color || "#F3F1EC";
        var code = document.createElement("span");
        code.className = "dv-routes-code"; code.textContent = r.code;
        var txt = document.createElement("span");
        txt.className = "dv-routes-text"; txt.textContent = r.label ? T(r.label) : "";
        lab.appendChild(cb); lab.appendChild(sw); lab.appendChild(code); lab.appendChild(txt);
        menu.appendChild(lab);
        cb.addEventListener("change", function () {
          if (off || locked(r.code)) { cb.checked = false; apply(); return; }
          if (only !== null) { saveLock(only, cb.checked); }
          else if (priority !== null) { savePrio(r.code, cb.checked); }
          else { pref[r.code] = cb.checked; savePref(pref); }
          apply();
        });
        var ll = r.points.map(function (p) { return [Number(p.lat), Number(p.lon)]; });
        if (boat && boat.length === 2 && Math.abs(ll[0][0] - boat[0]) < 0.5 && Math.abs(ll[0][1] - boat[1]) < 0.5) ll[0] = [boat[0], boat[1]];
        var halo = L.polyline(ll, { pane: "dvRoutesPane", renderer: renderer, color: "#0B0F18", weight: 3.4,
          opacity: 0.45, lineJoin: "round", lineCap: "round", interactive: false });
        var lineOpts = { pane: "dvRoutesPane", renderer: renderer, color: r.color || "#F3F1EC", weight: 1.7,
          opacity: 0.95, lineJoin: "round", lineCap: "round", interactive: false };
        if (r.priority === true) lineOpts.weight = 2.6;
        if (r.secondary === true) { lineOpts.weight = 1.6; lineOpts.dashArray = "7 6"; lineOpts.opacity = 0.9; }
        var line = L.polyline(ll, lineOpts);
        var tag = L.marker(ll[Math.floor(ll.length / 2)], { pane: "dvRouteTagPane", interactive: false, keyboard: false,
          icon: L.divIcon({ className: "dv-route-tag-wrap", html: "", iconSize: [0, 0] }) });
        layers[r.code] = { line: line, halo: halo, tag: tag, ll: ll, color: r.color || "#F3F1EC", code: r.code };
      });
      btn.hidden = routes.length === 0;
      apply();
    }

    /* ---- one code tag per route, placed along its line away from other tags ---- */
    function visibleTagRects(skip) {
      var out = [];
      var mr = map.getContainer().getBoundingClientRect();
      var sel = ".leaflet-tooltip, .leaflet-marker-icon, .dv-route-tag";
      Array.prototype.forEach.call(map.getContainer().querySelectorAll(sel), function (el) {
        if (skip.indexOf(el) !== -1 || el.closest(".dv-route-tag-wrap") && skip.indexOf(el.closest(".dv-route-tag-wrap")) !== -1) return;
        var b = el.getBoundingClientRect();
        if (b.width < 1 || b.height < 1) return;
        out.push({ x: b.left - mr.left, y: b.top - mr.top, w: b.width, h: b.height });
      });
      return out;
    }
    function overlap(a, b) {
      var ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      var oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      return ox > 0 && oy > 0 ? ox * oy : 0;
    }
    function placeTags() {
      var on = routes.filter(function (r) { return isOn(r.code) && layers[r.code]; }).map(function (r) { return layers[r.code]; });
      if (!on.length) return;
      var size = map.getSize();
      var own = on.map(function (L_) { return L_.tagEl; }).filter(Boolean);
      var obstacles = visibleTagRects(own);
      /* route lines themselves are obstacles for tags (light penalty) */
      on.forEach(function (L_) {
        var el = L_.tag.getElement && L_.tag.getElement();
        if (!el) return;
        var span = document.createElement("span");
        span.className = "dv-route-tag";
        span.textContent = L_.code;
        span.style.borderColor = L_.color;
        el.innerHTML = ""; el.appendChild(span);
        L_.tagEl = span;
        var tw = span.offsetWidth || 24, th = span.offsetHeight || 14;
        var pts = L_.ll.map(function (p) { return map.latLngToContainerPoint(p); });
        /* cumulative length */
        var cum = [0];
        for (var i = 1; i < pts.length; i++) cum.push(cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
        var total = cum[cum.length - 1] || 1;
        var best = null;
        var fracs = [0.5, 0.42, 0.58, 0.34, 0.66, 0.27, 0.73, 0.2, 0.8, 0.14, 0.86, 0.08, 0.92];
        var offs = [[0, -12], [0, 12], [16, 0], [-16, 0], [14, -12], [-14, -12], [14, 12], [-14, 12], [0, -24], [0, 24]];
        fracs.forEach(function (f, fi) {
          var d = f * total, j = 1;
          while (j < cum.length - 1 && cum[j] < d) j++;
          var seg = cum[j] - cum[j - 1] || 1, t = (d - cum[j - 1]) / seg;
          var px = pts[j - 1].x + (pts[j].x - pts[j - 1].x) * t;
          var py = pts[j - 1].y + (pts[j].y - pts[j - 1].y) * t;
          offs.forEach(function (o, oi) {
            var cx = px + o[0] * (o[0] ? (tw / 2 + 6) / 16 + 0.6 : 1) * (o[0] ? 1 : 1);
            var cy = py + o[1];
            if (o[0]) cx = px + Math.sign(o[0]) * (tw / 2 + Math.abs(o[1] ? 8 : 8));
            var rect = { x: cx - tw / 2, y: cy - th / 2, w: tw, h: th };
            var score = fi * 3 + oi;
            if (rect.x < 2 || rect.y < 2 || rect.x + rect.w > size.x - 2 || rect.y + rect.h > size.y - 2) score += 5000;
            obstacles.forEach(function (ob) { score += overlap(rect, ob) * 4; });
            /* keep clear of the other route lines a little */
            on.forEach(function (other) {
              var op = other.ptsPx;
              for (var k = 1; k < op.length; k++) {
                if (segHitsRect(op[k - 1], op[k], rect)) { score += other === L_ ? 6 : 10; break; }
              }
            });
            if (!best || score < best.score) best = { score: score, ll: map.containerPointToLatLng([cx, cy]), rect: rect };
          });
        });
        if (best) {
          L_.tag.setLatLng(best.ll);
          obstacles.push(best.rect);
        }
      });
    }
    function segHitsRect(a, b, r) {
      /* coarse sampling */
      var n = Math.max(2, Math.ceil(a.distanceTo(b) / 4));
      for (var i = 0; i <= n; i++) {
        var x = a.x + (b.x - a.x) * i / n, y = a.y + (b.y - a.y) * i / n;
        if (x >= r.x - 2 && x <= r.x + r.w + 2 && y >= r.y - 2 && y <= r.y + r.h + 2) return true;
      }
      return false;
    }
    function cachePts() {
      Object.keys(layers).forEach(function (c) {
        layers[c].ptsPx = layers[c].ll.map(function (p) { return map.latLngToContainerPoint(p); });
      });
    }
    var placeTimer = null;
    function schedulePlace() {
      if (placeTimer) clearTimeout(placeTimer);
      placeTimer = setTimeout(function () { placeTimer = null; cachePts(); placeTags(); }, 60);
      setTimeout(function () { cachePts(); placeTags(); }, 700);  /* after the page's own tag placement */
    }

    function apply() {
      var any = false;
      routes.forEach(function (r) {
        var L_ = layers[r.code]; if (!L_) return;
        var on = isOn(r.code) && !locked(r.code) && r.disabled !== true;
        [L_.halo, L_.line, L_.tag].forEach(function (ly) {
          if (on) { if (!map.hasLayer(ly)) ly.addTo(map); }
          else if (map.hasLayer(ly)) map.removeLayer(ly);
        });
        if (on) any = true;
      });
      btn.setAttribute("aria-pressed", any ? "true" : "false");
      schedulePlace();
    }

    /* ---- drop-down open / close, kept inside the map ---- */
    function positionMenu() {
      var fr = frame.getBoundingClientRect();
      var br = btn.getBoundingClientRect();
      var mr = map.getContainer().getBoundingClientRect();
      menu.style.top = (br.bottom - fr.top + 6) + "px";
      menu.style.right = Math.max(6, fr.right - br.right) + "px";
      var maxW = Math.max(160, mr.width - 12);
      menu.style.maxWidth = maxW + "px";
      var maxH = (mr.bottom - br.bottom) - 12;
      menu.style.maxHeight = Math.max(120, maxH) + "px";
    }
    function openMenu() { positionMenu(); menu.hidden = false; btn.setAttribute("aria-expanded", "true"); }
    function closeMenu() { menu.hidden = true; btn.setAttribute("aria-expanded", "false"); }
    btn.addEventListener("click", function (e) {
      e.stopPropagation();
      if (menu.hidden) openMenu(); else closeMenu();
    });
    menu.addEventListener("click", function (e) { e.stopPropagation(); });
    document.addEventListener("click", function (e) {
      if (!menu.hidden && !menu.contains(e.target) && e.target !== btn && !btn.contains(e.target)) closeMenu();
    });
    document.addEventListener("touchstart", function (e) {
      if (!menu.hidden && !menu.contains(e.target) && !btn.contains(e.target)) closeMenu();
    }, { passive: true });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !menu.hidden) { closeMenu(); btn.focus(); } });
    map.on("movestart zoomstart", function () { /* keep open while panning is fine */ });
    map.on("resize", function () { if (!menu.hidden) positionMenu(); schedulePlace(); });
    map.on("zoomend moveend", schedulePlace);
    window.addEventListener("resize", function () { if (!menu.hidden) positionMenu(); schedulePlace(); });

    btn.hidden = true;
    fetch(URL_ + "?t=" + Date.now()).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
      if (d && d.v === 1) build(d);
    }).catch(function () { /* no routes */ });
  }

  document.addEventListener("dv-map-ready", boot);
})();
