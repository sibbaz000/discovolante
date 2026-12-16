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
 * The plane position is interpolated in the browser between publishes while it is an estimate,
 * so it keeps moving between site updates. Times in the popup: UTC plus the visitor's local time.
 * Hidden when plane-track.json says show=false.
 */
(function () {
  "use strict";

  var URL_ = "plane-track.json";
  var COLOR = "#FFB547";
  var IT = {
    "Position": "Posizione", "Live position": "Posizione in tempo reale",
    "Estimated position (schedule and filed route), not a live fix.": "Posizione stimata (orario e rotta pianificata), non un dato in tempo reale.",
    "On the ground at Heathrow, not yet departed.": "A terra a Heathrow, non ancora partito.",
    "Landed in Nassau": "Atterrato a Nassau", "Last live fix": "Ultimo dato reale"
  };
  var ES = {
    "Position": "Posición", "Live position": "Posición en tiempo real",
    "Estimated position (schedule and filed route), not a live fix.": "Posición estimada (horario y ruta prevista), no un dato en tiempo real.",
    "On the ground at Heathrow, not yet departed.": "En tierra en Heathrow, aún no ha salido.",
    "Landed in Nassau": "Aterrizó en Nassau", "Last live fix": "Último dato real"
  };
  if (window.DV && DV.register) { DV.register("it", IT); DV.register("es", ES); }
  function T(k) { return window.DV && DV.t ? DV.t(k) : k; }
  function when(iso) {
    if (window.DV && DV.when) { try { return DV.when(iso, "full"); } catch (e) { /* fall through */ } }
    return iso;
  }

  var CSS = "" +
    ".plane-dot{width:26px;height:26px;position:relative;}" +
    ".plane-dot svg{position:absolute;left:1px;top:1px;width:24px;height:24px;overflow:visible;filter:drop-shadow(0 0 1.5px rgba(11,15,24,.9));}" +
    ".plane-dot .rival-tag{border-color:" + COLOR + ";color:#1A243F;}" +
    /* No CSS transform-origin here: the SVG rotate(h 12 12) already turns about the centre; a CSS origin of 12px 12px was applied on top and shifted the icon off the track end (16 Dec 2026). */
    /* Sebi asked for the tag; keep it readable when zoomed out to see the Atlantic (boat tags hide below zoom 6). */
    ".rival-tags-off .plane-dot .rival-tag{display:block;}";

  function injectCss() {
    if (document.getElementById("plane-track-css")) return;
    var s = document.createElement("style");
    s.id = "plane-track-css"; s.textContent = CSS;
    document.head.appendChild(s);
  }

  function planeSvg(hdg) {
    var r = (hdg == null || !isFinite(hdg)) ? 0 : hdg;
    return '<svg viewBox="0 0 24 24" aria-hidden="true"><g class="plane-rot" transform="rotate(' + r.toFixed(0) + ' 12 12)">' +
      '<path d="M12 1.6c.9 0 1.5 1.1 1.6 2.6l.2 4.6 8.1 4.6v1.9l-8-2.4-.2 4.6 2.6 1.9v1.5l-4.3-1-4.3 1v-1.5l2.6-1.9-.2-4.6-8 2.4v-1.9l8.1-4.6.2-4.6c.1-1.5.7-2.6 1.6-2.6z"' +
      ' fill="' + COLOR + '" stroke="#1A243F" stroke-width="1" stroke-linejoin="round"/></g></svg>';
  }

  function icon(doc, tag) {
    return L.divIcon({ className: "", iconSize: [26, 26], iconAnchor: [13, 13],
      html: '<div class="rival-dot plane-dot">' + planeSvg(doc.hdgDeg) + '<span class="rival-tag">' + tag + '</span></div>' });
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

    function draw() {
      if (!doc || doc.v !== 1 || doc.show === false || !doc.position) {
        if (line) { map.removeLayer(line); line = null; }
        if (marker) { map.removeLayer(marker); marker = null; }
        return;
      }
      var pts = (doc.track || []).map(function (p) { return [p[0], p[1]]; });
      var here = [doc.position.lat, doc.position.lon];
      if (pts.length && (pts[pts.length - 1][0] !== here[0] || pts[pts.length - 1][1] !== here[1])) pts.push(here);
      if (pts.length >= 2) {
        var style = { pane: "dvPlanePane", renderer: renderer, color: COLOR, weight: 1.5, opacity: 0.95,
          dashArray: "1 4", lineCap: "round", lineJoin: "round", interactive: false };
        if (line) line.setLatLngs(pts); else line = L.polyline(pts, style).addTo(map);
      } else if (line) { map.removeLayer(line); line = null; }
      var tag = String(doc.tag || "SEBI (Shore Router) - Boeing 777").replace(/[<>&]/g, "");
      if (marker) { marker.setLatLng(here); marker.setIcon(icon(doc, tag)); marker.setPopupContent(popup(doc)); }
      else marker = L.marker(here, { zIndexOffset: 490, icon: icon(doc, tag) }).addTo(map)
        .bindPopup(popup(doc), { maxWidth: 240, autoPanPadding: [16, 16] });
      map.fire("moveend");   /* let the map's tag placement run with the plane tag in place */
    }

    function load() {
      fetch(URL_ + "?t=" + Date.now()).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
        if (d) { doc = d; draw(); }
      }).catch(function () { /* keep last */ });
    }
    load();
    setInterval(load, 5 * 60 * 1000);
  }

  document.addEventListener("dv-map-ready", boot);
  if (window.__dvLeaflet) boot({ detail: { map: window.__dvLeaflet } });
})();
