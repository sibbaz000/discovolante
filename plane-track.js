/* Discovolante tracker: Sebi on BA253 (Sebi, 16 Dec 2026 09:38 UTC).
 *
 * "Can you put me on the map as a little plane icon with a dotted thin line tracking me.
 *  Tag= Sebi BA253"
 *
 * Reads plane-track.json (written ashore by family/plane_track.py on every publish):
 * live ADS-B / FlightAware fixes when available, otherwise an estimate along the filed route.
 * Draws a small plane at his position, the tag exactly "SEBI (Shore Router) - Boeing 777" (placed by the map's own
 * tag placement, like the boat tags), and a thin dotted track in amber, thinner and with a
 * different dash from the boats' dotted estimates (weight 2.4, dash "1 6").
 * Times in the popup: UTC plus the visitor's local time.
 * Hidden when plane-track.json says show=false.
 *
 * Second leg, UP374 Nassau -> George Town (Sebi, 16 Dec 2026 21:14 UTC: "We landed in Nassau. And are flying to
 * GGT on UP374 at 17:30 local time. Track us with a different colour. And add us to the toggle-able list with the
 * other vessels."): reads plane-up374.json (family/plane_up374.py). Before departure the UP374 plane is parked at
 * Nassau with its planned route dashed and no flown track (the 777 marker parked at Nassau is hidden meanwhile,
 * its track stays). After departure: live fixes when available, otherwise an estimate along the planned route
 * from departure to the estimated arrival, moved in the browser between publishes. After landing it stops at
 * George Town. UP374 is drawn in green #3DFF8F.
 * UP374 track dotted like LHR-NAS (Sebi, 17 Dec 2026: "make the second flight track dotted like the lhr-nas"):
 * weight 1.5, opacity 0.95, dashArray "1 4", still green #3DFF8F.
 *
 * One flight pill (in the map strip, built by index.html) hides or shows all of Sebi's flight layers.
 */
(function () {
  "use strict";

  var URL_ = "plane-track.json";
  var COLOR = "#FFB547";
  var URL2 = "plane-up374.json";
  var COLOR2 = "#3DFF8F";
  var TOGGLE_KEY = "dv-rival-tracks";
  var IT = {
    "Position": "Posizione", "Live position": "Posizione in tempo reale",
    "Estimated position (schedule and filed route), not a live fix.": "Posizione stimata (orario e rotta pianificata), non un dato in tempo reale.",
    "On the ground at Heathrow, not yet departed.": "A terra a Heathrow, non ancora partito.",
    "Landed in Nassau": "Atterrato a Nassau", "Last live fix": "Ultimo dato reale",
    "Parked at Nassau, not yet departed.": "In sosta a Nassau, non ancora partito.",
    "Scheduled departure": "Partenza prevista", "Scheduled arrival": "Arrivo previsto",
    "Estimated arrival": "Arrivo stimato",
    "Estimated position (schedule and planned route), not a live fix.": "Posizione stimata (orario e rotta prevista), non un dato in tempo reale.",
    "Landed at George Town": "Atterrato a George Town"
  };
  var ES = {
    "Position": "Posición", "Live position": "Posición en tiempo real",
    "Estimated position (schedule and filed route), not a live fix.": "Posición estimada (horario y ruta prevista), no un dato en tiempo real.",
    "On the ground at Heathrow, not yet departed.": "En tierra en Heathrow, aún no ha salido.",
    "Landed in Nassau": "Aterrizó en Nassau", "Last live fix": "Último dato real",
    "Parked at Nassau, not yet departed.": "Estacionado en Nassau, aún no ha salido.",
    "Scheduled departure": "Salida prevista", "Scheduled arrival": "Llegada prevista",
    "Estimated arrival": "Llegada estimada",
    "Estimated position (schedule and planned route), not a live fix.": "Posición estimada (horario y ruta prevista), no un dato en tiempo real.",
    "Landed at George Town": "Aterrizó en George Town"
  };
  if (window.DV && DV.register) { DV.register("it", IT); DV.register("es", ES); }
  function T(k) { return window.DV && DV.t ? DV.t(k) : k; }
  function when(iso) {
    if (window.DV && DV.when) { try { return DV.when(iso, "full"); } catch (e) { /* fall through */ } }
    return iso;
  }
  function P(iso) { var t = iso ? Date.parse(iso) : NaN; return isFinite(t) ? t : null; }

  var CSS = "" +
    ".plane-dot{width:26px;height:26px;position:relative;}" +
    ".plane-dot svg{position:absolute;left:1px;top:1px;width:24px;height:24px;overflow:visible;filter:drop-shadow(0 0 1.5px rgba(11,15,24,.9));}" +
    ".plane-dot .rival-tag{border-color:" + COLOR + ";color:#1A243F;}" +
    ".plane-dot.up374-dot .rival-tag{border-color:" + COLOR2 + ";color:#1A243F;}" +
    /* No CSS transform-origin here: the SVG rotate(h 12 12) already turns about the centre; a CSS origin of 12px 12px was applied on top and shifted the icon off the track end (16 Dec 2026). */
    /* Sebi asked for the tag; keep it readable when zoomed out to see the Atlantic (boat tags hide below zoom 6). */
    ".rival-tags-off .plane-dot .rival-tag{display:block;}";

  function injectCss() {
    if (document.getElementById("plane-track-css")) return;
    var s = document.createElement("style");
    s.id = "plane-track-css"; s.textContent = CSS;
    document.head.appendChild(s);
  }

  function planeSvg(hdg, color) {
    var r = (hdg == null || !isFinite(hdg)) ? 0 : hdg;
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><g class="plane-rot" transform="rotate(' + r.toFixed(0) + ' 12 12)">' +
      '<path d="M12 1.6c.9 0 1.5 1.1 1.6 2.6l.2 4.6 8.1 4.6v1.9l-8-2.4-.2 4.6 2.6 1.9v1.5l-4.3-1-4.3 1v-1.5l2.6-1.9-.2-4.6-8 2.4v-1.9l8.1-4.6.2-4.6c.1-1.5.7-2.6 1.6-2.6z"' +
      ' fill="' + (color || COLOR) + '" stroke="#1A243F" stroke-width="1" stroke-linejoin="round"/></g></svg>';
  }

  function icon(doc, tag) {
    return L.divIcon({ className: "", iconSize: [26, 26], iconAnchor: [13, 13],
      html: '<div class="rival-dot plane-dot">' + planeSvg(doc.hdgDeg) + '<span class="rival-tag">' + tag + '</span></div>' });
  }
  function icon2(hdg, tag) {
    return L.divIcon({ className: "", iconSize: [26, 26], iconAnchor: [13, 13],
      html: '<div class="rival-dot plane-dot up374-dot">' + planeSvg(hdg, COLOR2) + '<span class="rival-tag">' + tag + '</span></div>' });
  }

  function popup(doc) {
    var lines = ["<b>" + doc.tag + "</b>"];
    if (doc.phase === "ground") lines.push(T("On the ground at Heathrow, not yet departed."));
    else if (doc.phase === "landed") lines.push(T("Landed in Nassau") + " " + when(doc.landedUtc));
    else if (doc.estimated) {
      lines.push(T("Estimated position (schedule and filed route), not a live fix."));
      if (doc.lastLiveUtc) lines.push(T("Last live fix") + " " + when(doc.lastLiveUtc));
    } else lines.push(T("Live position") + " " + when(doc.position && doc.position.utc));
    if (doc.position) lines.push(T("Position") + " " + dm(doc.position.lat, doc.position.lon));
    return lines.join("<br>");
  }

  function dm(lat, lon) {
    function f(v, pos, neg) {
      var h = v >= 0 ? pos : neg, a = Math.abs(v), d = Math.floor(a), m = (a - d) * 60;
      var ms = m.toFixed(1);
      if (parseFloat(ms) >= 60) { d += 1; ms = "0.0"; }
      return d + "\u00b0" + (parseFloat(ms) < 10 ? "0" : "") + ms + "'" + h;
    }
    return f(lat, "N", "S") + " " + f(lon, "E", "W");
  }

  /* geometry helpers for the UP374 estimate */
  var R_NM = 3440.065;
  function hav(a, b) {
    var p1 = a[0] * Math.PI / 180, p2 = b[0] * Math.PI / 180, dl = (b[1] - a[1]) * Math.PI / 180;
    var h = Math.pow(Math.sin((p2 - p1) / 2), 2) + Math.cos(p1) * Math.cos(p2) * Math.pow(Math.sin(dl / 2), 2);
    return 2 * R_NM * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  function brg(a, b) {
    var p1 = a[0] * Math.PI / 180, p2 = b[0] * Math.PI / 180, dl = (b[1] - a[1]) * Math.PI / 180;
    var y = Math.sin(dl) * Math.cos(p2), x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
    return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
  }
  function routeLen(pts) { var d = 0; for (var i = 1; i < pts.length; i++) d += hav(pts[i - 1], pts[i]); return d; }
  function along(pts, frac) {
    var total = routeLen(pts), want = Math.max(0, Math.min(1, frac)) * total, done = 0;
    for (var i = 1; i < pts.length; i++) {
      var seg = hav(pts[i - 1], pts[i]);
      if (done + seg >= want || i === pts.length - 1) {
        var f = seg > 0 ? Math.max(0, Math.min(1, (want - done) / seg)) : 0;
        return { pos: [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f],
                 hdg: brg(pts[i - 1], pts[i]), idx: i, passed: pts.slice(0, i) };
      }
      done += seg;
    }
    return { pos: pts[0], hdg: 0, idx: 0, passed: [pts[0]] };
  }
  function nearestFrac(pts, p) {
    var total = routeLen(pts), best = 1e9, bestD = 0, done = 0;
    for (var i = 1; i < pts.length; i++) {
      var seg = hav(pts[i - 1], pts[i]);
      for (var k = 0; k <= 10; k++) {
        var f = k / 10, q = [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f];
        var d = hav(p, q);
        if (d < best) { best = d; bestD = done + seg * f; }
      }
      done += seg;
    }
    return total > 0 ? bestD / total : 0;
  }

  function flightsHidden() {
    try { var s = JSON.parse(localStorage.getItem(TOGGLE_KEY) || "{}"); return !!(s && s.plane === false); } catch (e) { return false; }
  }

  function boot(ev) {
    var map = ev.detail && ev.detail.map;
    if (!map || !window.L || map.__dvPlane) return;
    map.__dvPlane = true;
    injectCss();

    if (!map.getPane("dvPlanePane")) {
      var pane = map.createPane("dvPlanePane");
      pane.style.zIndex = 390;
    }
    var renderer = L.svg({ pane: "dvPlanePane", padding: 0.5 });
    var line = null, marker = null, doc = null;
    var doc2 = null, planned2 = null, flown2 = null, rest2 = null, marker2 = null, marker2Key = "";

    function on(layer) { return layer && !flightsHidden(); }
    function put(layer) {
      if (!layer) return;
      if (flightsHidden()) { if (map.hasLayer(layer)) map.removeLayer(layer); }
      else if (!map.hasLayer(layer)) map.addLayer(layer);
    }

    /* UP374 active = its data is present; then the UP374 plane is the plane shown at Nassau before departure. */
    function up374Active() { return !!(doc2 && doc2.v === 1 && doc2.show !== false && doc2.planned && doc2.planned.length >= 2); }

    function draw() {
      var show777Marker = true;
      if (!doc || doc.v !== 1 || doc.show === false || !doc.position) {
        if (line) { map.removeLayer(line); line = null; }
        if (marker) { map.removeLayer(marker); marker = null; }
      } else {
        var pts = (doc.track || []).map(function (p) { return [p[0], p[1]]; });
        var here = [doc.position.lat, doc.position.lon];
        if (pts.length && (pts[pts.length - 1][0] !== here[0] || pts[pts.length - 1][1] !== here[1])) pts.push(here);
        if (pts.length >= 2) {
          var style = { pane: "dvPlanePane", renderer: renderer, color: COLOR, weight: 1.5, opacity: 0.95,
            dashArray: "1 4", lineCap: "round", lineJoin: "round", interactive: false };
          if (line) line.setLatLngs(pts); else line = L.polyline(pts, style);
        } else if (line) { map.removeLayer(line); line = null; }
        var tag = String(doc.tag || "SEBI (Shore Router) - Boeing 777").replace(/[<>&]/g, "");
        if (marker) { marker.setLatLng(here); marker.setIcon(icon(doc, tag)); marker.setPopupContent(popup(doc)); }
        else marker = L.marker(here, { zIndexOffset: 490, icon: icon(doc, tag) })
          .bindPopup(popup(doc), { maxWidth: 240, autoPanPadding: [16, 16] });
        if (up374Active() && doc.phase === "landed") show777Marker = false;
      }
      put(line);
      if (show777Marker) put(marker); else if (marker && map.hasLayer(marker)) map.removeLayer(marker);
      draw2();
      map.fire("moveend");   /* let the map's tag placement run with the plane tag in place */
    }

    function popup2(st) {
      var d = doc2, lines = ["<b>" + String(d.tag || "SEBI (Shore Router) - ATR 72").replace(/[<>&]/g, "") + "</b>", "UP374 Nassau \u2192 George Town"];
      if (st.phase === "parked") {
        lines.push(T("Parked at Nassau, not yet departed."));
        lines.push(T("Scheduled departure") + " " + when(d.schedGateDepUtc));
        lines.push(T("Scheduled arrival") + " " + when(d.schedGateArrUtc));
      } else if (st.phase === "landed") {
        lines.push(T("Landed at George Town") + " " + when(d.landedUtc || d.estGateArrUtc));
      } else {
        if (st.live) lines.push(T("Live position") + " " + when(d.lastLiveUtc));
        else {
          lines.push(T("Estimated position (schedule and planned route), not a live fix."));
          if (d.lastLiveUtc) lines.push(T("Last live fix") + " " + when(d.lastLiveUtc));
        }
        lines.push(T("Estimated arrival") + " " + when(d.estGateArrUtc || d.schedGateArrUtc));
      }
      lines.push(T("Position") + " " + dm(st.pos[0], st.pos[1]));
      return lines.join("<br>");
    }

    /* Where UP374 is now, from the published data and the browser clock. */
    function state2() {
      var d = doc2, now = Date.now(), route = d.planned;
      var dep = P(d.departedUtc);
      if (d.phase === "parked" || !dep) {
        var est = P(d.estGateDepUtc) || P(d.schedGateDepUtc);
        var sched = P(d.schedGateDepUtc);
        var start = est && sched && est > sched + 5 * 60000 ? est : sched;
        /* Between publishes: once the planned departure passes and the shore has not reported a delay, start on schedule. */
        var delayed = est && sched && est > sched + 5 * 60000;
        if (!(start && now >= start && !delayed && d.phase === "parked" && (now - start) < 60 * 60000)) {
          return { phase: "parked", pos: d.origin, hdg: d.hdgDeg, flown: [], rest: route };
        }
        dep = start;
      }
      var arr = P(d.estGateArrUtc) || P(d.schedGateArrUtc);
      if (d.phase === "landed" || (arr && now >= arr + 10 * 60000 && !(d.lastLiveUtc && now - P(d.lastLiveUtc) < 15 * 60000 && d.phase !== "landed"))) {
        return { phase: "landed", pos: d.dest, hdg: d.hdgDeg, flown: (d.track && d.track.length >= 2) ? d.track.concat([d.dest]) : route, rest: [] };
      }
      var liveT = d.position && d.position.utc ? P(d.position.utc) : null;
      var live = !!(d.position && liveT && now - liveT < 20 * 60000 && d.liveFixes > 0);
      var f0 = 0, t0 = dep;
      if (live) { f0 = nearestFrac(route, [d.position.lat, d.position.lon]); t0 = liveT; }
      var f = f0;
      if (arr && arr > t0) f = f0 + (1 - f0) * Math.max(0, Math.min(1, (now - t0) / (arr - t0)));
      f = Math.min(f, 0.995);
      var a = along(route, f);
      var flown;
      if (live && d.track && d.track.length) flown = d.track.map(function (p) { return [p[0], p[1]]; }).concat([a.pos]);
      else flown = a.passed.concat([a.pos]);
      var rest = [a.pos].concat(route.slice(a.idx));
      return { phase: "airborne", pos: a.pos, hdg: a.hdg, flown: flown, rest: rest, live: live };
    }

    function draw2() {
      if (!up374Active()) {
        [planned2, flown2, rest2, marker2].forEach(function (l) { if (l && map.hasLayer(l)) map.removeLayer(l); });
        return;
      }
      var st = state2();
      var base = { pane: "dvPlanePane", renderer: renderer, color: COLOR2, lineCap: "round", lineJoin: "round", interactive: false };
      function setLine(cur, pts, extra) {
        if (!pts || pts.length < 2) { if (cur && map.hasLayer(cur)) map.removeLayer(cur); return cur && pts && pts.length < 2 ? cur : cur; }
        var style = {}; for (var k in base) style[k] = base[k]; for (var j in extra) style[j] = extra[j];
        if (cur) { cur.setLatLngs(pts); cur.setStyle(style); return cur; }
        return L.polyline(pts, style);
      }
      if (st.phase === "parked") {
        planned2 = setLine(planned2, doc2.planned, { weight: 1.5, opacity: 0.95, dashArray: "1 4" });
        if (flown2 && map.hasLayer(flown2)) map.removeLayer(flown2);
        if (rest2 && map.hasLayer(rest2)) map.removeLayer(rest2);
      } else {
        if (planned2 && map.hasLayer(planned2)) map.removeLayer(planned2);
        flown2 = setLine(flown2, st.flown, { weight: 1.5, opacity: 0.95, dashArray: "1 4" });
        rest2 = setLine(rest2, st.rest, { weight: 1.5, opacity: 0.95, dashArray: "1 4" });
      }
      if (st.phase === "parked") put(planned2);
      else { if (st.flown && st.flown.length >= 2) put(flown2); if (st.rest && st.rest.length >= 2) put(rest2); }
      var tag = String(doc2.tag || "SEBI (Shore Router) - ATR 72").replace(/[<>&]/g, "");
      var key = Math.round(st.hdg || 0) + "|" + tag;
      if (!marker2) {
        marker2 = L.marker(st.pos, { zIndexOffset: 495, icon: icon2(st.hdg, tag) }).bindPopup(popup2(st), { maxWidth: 250, autoPanPadding: [16, 16] });
        marker2Key = key;
      } else {
        marker2.setLatLng(st.pos);
        if (key !== marker2Key) { marker2.setIcon(icon2(st.hdg, tag)); marker2Key = key; }
        marker2.setPopupContent(popup2(st));
      }
      put(marker2);
    }

    function load() {
      fetch(URL_ + "?t=" + Date.now()).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
        if (d) { doc = d; draw(); }
      }).catch(function () { /* keep last */ });
      fetch(URL2 + "?t=" + Date.now()).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
        if (d) { doc2 = d; draw(); }
      }).catch(function () { /* keep last */ });
    }
    load();
    setInterval(load, 5 * 60 * 1000);
    setInterval(function () { if (doc2) draw(); }, 20 * 1000);

    window.__dvPlaneApplyToggle = function () { draw(); };
    window.addEventListener("storage", function (e) { if (e.key === TOGGLE_KEY || e.key === null) draw(); });
    document.addEventListener("dv-plane-toggle", function () { draw(); });
  }

  document.addEventListener("dv-map-ready", boot);
  if (window.__dvLeaflet) boot({ detail: { map: window.__dvLeaflet } });
})();
