/* Fuel gauges. Reads fuel/fuel.json (written by fuel/fuel_gauge.py) into #fuel. */
(function () {
  "use strict";
  var root = document.getElementById("fuel");
  if (!root) return;
  var NS = "http://www.w3.org/2000/svg";

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function svg(tag, attrs) {
    var n = document.createElementNS(NS, tag);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    return n;
  }
  function fmt(n) { return Math.round(n).toLocaleString("en-GB"); }

  function card(name, t, th) {
    var pct = Math.max(0, Math.min(100, Number(t.pct)));
    var lvl = pct <= th.red_pct ? "red" : pct <= th.amber_pct ? "amber" : "ok";
    var c = el("div", "fuel-card" + (lvl === "ok" ? "" : " is-" + lvl));
    c.setAttribute("role", "img");
    c.setAttribute("aria-label", name + ": " + fmt(t.remaining_l) + " litres, " + Math.round(pct) +
      " percent of " + fmt(t.capacity_l) + " litres");
    var h = el("p", "fuel-name", name);
    if (lvl !== "ok") h.appendChild(el("span", "fuel-chip", lvl === "red" ? "Very low" : "Low"));
    c.appendChild(h);

    var g = el("div", "fuel-gauge");
    var s = svg("svg", { viewBox: "0 0 120 66", "aria-hidden": "true", focusable: "false" });
    var d = "M10 60 A50 50 0 0 1 110 60";
    s.appendChild(svg("path", { "class": "trk", d: d, pathLength: "100" }));
    s.appendChild(svg("path", { "class": "val", d: d, pathLength: "100",
      "stroke-dasharray": pct.toFixed(2) + " 100" }));
    g.appendChild(s);
    var r = el("div", "fuel-read");
    var l = el("div", "fuel-l", String(Math.round(pct)));
    l.appendChild(el("small", "", "%"));
    r.appendChild(l);
    g.appendChild(r);
    c.appendChild(g);

    var f = el("div", "fuel-foot");
    var pl = el("p", "fuel-litres");
    pl.appendChild(el("span", "fuel-hi", fmt(t.remaining_l) + " L"));
    pl.appendChild(document.createTextNode(" of " + fmt(t.capacity_l) + " L"));
    f.appendChild(pl);
    if (t.range_nm != null && isFinite(Number(t.range_nm))) {
      var pr = el("p", "fuel-range", "Range ≈ ");
      pr.appendChild(el("span", "fuel-hi", fmt(t.range_nm) + " nm"));
      f.appendChild(pr);
    }
    c.appendChild(f);
    return c;
  }

  function render(d) {
    root.textContent = "";
    if (!d || !d.main || !d.reserve || !d.basis) { root.hidden = true; return; }
    var th = d.thresholds || { amber_pct: 35, red_pct: 15 };
    var head = el("div", "fuel-head");
    head.appendChild(el("p", "label", "Fuel"));
    head.appendChild(el("p", "fuel-asof", "As of " + d.basis.report_label +
      " · captain's report, " + Number(d.basis.engine_hours).toLocaleString("en-GB") + " h"));
    root.appendChild(head);
    var row = el("div", "fuel-row");
    row.appendChild(card("Main fuel", d.main, th));
    row.appendChild(card("Reserve fuel", d.reserve, th));
    root.appendChild(row);
    var a = d.assumptions || {};
    var note = "Estimate: engine hours reported by the captain × " +
      a.burn_rate_lph + " L/h. Main tank first, then reserve.";
    if (a.motoring_speed_kn) {
      note += " Range at " + a.motoring_speed_kn + " kn motoring, calm conditions.";
    }
    root.appendChild(el("p", "fuel-note", note));
    root.hidden = false;
  }

  function load() {
    return fetch("../fuel/fuel.json?t=" + Date.now(), { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(render)
      .catch(function () { /* stay hidden */ });
  }
  load();
  setInterval(load, 15 * 60 * 1000);
})();
