/* Discovolante tracker: "projected track" layer (Sebi, 14 Dec 2026).
 *
 * A thin dotted line from the boat's latest position to George Town along the current
 * briefing route (Storm Gate, then WP8-WP13), with the expected gybes. Built ashore by
 * family/projected_track.py (GFS + ECMWF wind, the boat's own last 12 h of sailing) and
 * published as projected-track.json. The page fetches that small file once per load.
 *
 * Style: pale off-white fine dots, thinner and fainter than the rivals' dotted estimates
 * (FREYA pink, TOP SECRET purple, LOVE THE SEA blue, all weight 2.4), in its own pane under
 * the tracks, markers and tags. Each gybe gets a small hollow dot; its ETA and position show
 * only on click or tap (no permanent tags). Toggle button in .map-tools, ON by default,
 * choice kept in localStorage "dv-projected". Times: UTC plus the visitor's local time.
 */
(function () {
  "use strict";

  var KEY = "dv-projected";
  var URL_ = "projected-track.json";
  var IT = {
    "Projected": "Proiezione",
    "Projected track": "Rotta prevista",
    "Projected track (thin dotted line): an estimate of the rest of the voyage, with the expected gybes, from the forecast and the boat's sailing over the last 12 hours. Tap a gybe dot for its ETA. Not for navigation.":
      "Rotta prevista (linea sottile punteggiata): una stima del resto della traversata, con le strambate previste, basata sulle previsioni e su come ha navigato la barca nelle ultime 12 ore. Tocca un punto di strambata per l'ETA. Non usare per la navigazione.",
    "Gybe onto starboard": "Strambata a dritta",
    "Gybe onto port": "Strambata a sinistra",
    "ETA": "ETA",
    "Position": "Posizione"
  };
  var ES = {
    "Projected": "Proyección",
    "Projected track": "Derrota prevista",
    "Projected track (thin dotted line): an estimate of the rest of the voyage, with the expected gybes, from the forecast and the boat's sailing over the last 12 hours. Tap a gybe dot for its ETA. Not for navigation.":
      "Derrota prevista (línea fina de puntos): una estimación del resto de la travesía, con las trasluchadas previstas, según la previsión y cómo ha navegado el barco en las últimas 12 horas. Toca un punto de trasluchada para ver la ETA. No sirve para navegar.",
    "Gybe onto starboard": "Trasluchada a estribor",
    "Gybe onto port": "Trasluchada a babor",
    "ETA": "ETA",
    "Position": "Posición"
  };
  if (window.DV && DV.register) { DV.register("it", IT); DV.register("es", ES); }
  function T(k) { return window.DV && DV.t ? DV.t(k) : k; }

  function dm(lat, lon) {
    function f(v, pos, neg) {
      var h = v >= 0 ? pos : neg, a = Math.abs(v), d = Math.floor(a), m = (a - d) * 60;
      var ms = m.toFixed(1);
      if (parseFloat(ms) >= 60) { d += 1; ms = "0.0"; }
      return d + "\u00b0" + (parseFloat(ms) < 10 ? "0" : "") + ms + "'" + h;
    }
    return f(lat, "N", "S") + " " + f(lon, "E", "W");
  }
  function whenLong(iso) {
    if (window.DV && DV.when) { try { return DV.when(iso); } catch (e) { /* fall through */ } }
    return iso;
  }

  function readPref() {
    try { var v = localStorage.getItem(KEY); return v === null ? true : v === "1"; } catch (e) { return true; }
  }
  function savePref(on) { try { localStorage.setItem(KEY, on ? "1" : "0"); } catch (e) { /* private mode */ } }

  function boot(ev) {
    var map = ev.detail && ev.detail.map;
    var tools = document.querySelector(".map-tools");
    if (!map || !tools || !window.L || document.getElementById("btn-projected")) return;

    var btn = document.createElement("button");
    btn.type = "button"; btn.id = "btn-projected"; btn.className = "dv-toggle";
    btn.textContent = T("Projected");
    btn.setAttribute("aria-label", T("Projected track"));
    tools.appendChild(btn);

    var note = document.createElement("p");
    note.className = "map-caption dv-projected-note";
    note.id = "projected-note";
    var cap = document.getElementById("map-caption");
    if (cap && cap.parentNode) cap.parentNode.insertBefore(note, cap.nextSibling);

    var pane = map.getPane("dvProjectedPane");
    if (!pane) {
      pane = map.createPane("dvProjectedPane");
      pane.style.zIndex = 380;          /* overlay pane (tracks) is 400, markers 600 */
    }
    var renderer = L.svg({ pane: "dvProjectedPane", padding: 0.5 });
    /* Gybe dots sit just above the waypoint circles (overlay pane, 400) so a tap on a dot
       opens its popup even next to WP8/WP10, but still below the boat and rival markers
       and their tags (marker pane, 600). */
    if (!map.getPane("dvGybePane")) {
      var gp = map.createPane("dvGybePane");
      gp.style.zIndex = 420;
    }
    var gybeRenderer = L.svg({ pane: "dvGybePane", padding: 0.5 });
    var group = L.layerGroup();
    var on = readPref();
    var doc = null;

    function gybePopup(g) {
      var title = g.to === "S" ? T("Gybe onto starboard") : T("Gybe onto port");
      return "<b>" + title + "</b><br>" + T("ETA") + " " + whenLong(g.t) + "<br>" +
        T("Position") + " " + dm(g.lat, g.lon);
    }

    function draw() {
      group.clearLayers();
      if (!doc || !doc.points || doc.points.length < 2) return;
      var boat = ev.detail.boat;
      var ll = doc.points.map(function (p) { return [p.lat, p.lon]; });
      if (boat && boat.length === 2) ll[0] = [boat[0], boat[1]];
      L.polyline(ll, { pane: "dvProjectedPane", renderer: renderer, color: "#F3F1EC", weight: 1.4,
        opacity: 0.7, dashArray: "1 5", lineCap: "round", lineJoin: "round", interactive: false }).addTo(group);
      (doc.gybes || []).forEach(function (g) {
        if (boat && Math.abs(g.lat - boat[0]) < 0.05 && Math.abs(g.lon - boat[1]) < 0.05) return;
        var m = L.circleMarker([g.lat, g.lon], { pane: "dvGybePane", renderer: gybeRenderer, radius: 3.6,
          color: "#F3F1EC", weight: 1.1, opacity: 0.9, fillColor: "#1A243F", fillOpacity: 0.85,
          className: "dv-gybe-dot", interactive: true });
        m.bindPopup(gybePopup(g), { maxWidth: 240, className: "dv-gybe-popup" });
        m.addTo(group);
      });
    }

    function apply() {
      btn.setAttribute("aria-pressed", on ? "true" : "false");
      note.textContent = T("Projected track (thin dotted line): an estimate of the rest of the voyage, with the expected gybes, from the forecast and the boat's sailing over the last 12 hours. Tap a gybe dot for its ETA. Not for navigation.");
      note.hidden = !on || !doc;
      if (on && doc) { if (!map.hasLayer(group)) group.addTo(map); }
      else if (map.hasLayer(group)) map.removeLayer(group);
    }

    btn.addEventListener("click", function () { on = !on; savePref(on); apply(); });

    fetch(URL_ + "?t=" + Date.now()).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
      if (d && d.v === 1 && d.points && d.points.length >= 2) { doc = d; draw(); }
      // Route hidden on the map (15 Dec 2026): no track, so hide the toggle too.
      btn.hidden = !doc;
      apply();
    }).catch(function () { apply(); });
    apply();
  }

  document.addEventListener("dv-map-ready", boot);
})();
