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
  var T = function (k, v) { return DV.t(k, v); };
  function fmt(n) { return DV.num(Math.round(n), 0); }

  function card(name, t, th) {
    var pct = Math.max(0, Math.min(100, (Number(t.capacity_l) > 0 ? 100 * Number(t.remaining_l) / Number(t.capacity_l) : Number(t.pct))));
    var lvl = pct <= th.red_pct ? "red" : pct <= th.amber_pct ? "amber" : "ok";
    var c = el("div", "fuel-card" + (lvl === "ok" ? "" : " is-" + lvl));
    c.setAttribute("role", "img");
    c.setAttribute("aria-label", T("{name}: {l} litres, {p} percent of {c} litres", {
      name: name, l: fmt(t.remaining_l), p: Math.round(pct), c: fmt(t.capacity_l) }));
    var h = el("p", "fuel-name", name);
    if (lvl !== "ok") h.appendChild(el("span", "fuel-chip", lvl === "red" ? T("Very low") : T("Low")));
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
    pl.appendChild(document.createTextNode(" " + T("of") + " " + fmt(t.capacity_l) + " L"));
    f.appendChild(pl);
    if (t.range_nm != null && isFinite(Number(t.range_nm))) {
      var pr = el("p", "fuel-range", T("Range") + " ≈ ");
      pr.appendChild(el("span", "fuel-hi", fmt(t.range_nm) + " " + T("nm")));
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
    head.appendChild(el("p", "label", T("Fuel")));
    var b = d.basis;
    if (b.as_of_utc && b.estimated) {
      var asof = DV.when ? DV.when(b.as_of_utc, "full") : DV.label(b.as_of_label);
      var txt;
      if (b.engine_state === "on" && b.engine_on_since_utc) {
        txt = T("Estimate as of {when} · engine on since {since} · est. {h} h", {
          when: asof, since: DV.when ? DV.when(b.engine_on_since_utc, "clock") : "",
          h: DV.num(Number(b.estimated_engine_hours)) });
      } else {
        txt = T("Estimate as of {when} · engine off · est. {h} h", {
          when: asof, h: DV.num(Number(b.estimated_engine_hours)) });
      }
      head.appendChild(el("p", "fuel-asof", txt));
    } else {
      head.appendChild(el("p", "fuel-asof", T("As of {when} · captain's report, {h} h", {
        when: DV.label(b.report_label), h: DV.num(Number(b.engine_hours)) })));
    }
    root.appendChild(head);
    var row = el("div", "fuel-row");
    row.appendChild(card(T("Main fuel"), d.main, th));
    row.appendChild(card(T("Reserve fuel"), d.reserve, th));
    root.appendChild(row);
    var a = d.assumptions || {};
    var note = (d.basis.as_of_utc && d.basis.estimated)
      ? T("Estimate: last reported engine hours plus reported engine running time × {r} L/h, updated hourly. A new engine-hour report resets it. Main tank first, then reserve.", { r: DV.dec(a.burn_rate_lph) })
      : T("Estimate: engine hours reported by the captain × {r} L/h. Main tank first, then reserve.", { r: DV.dec(a.burn_rate_lph) });
    if (a.motoring_speed_kn) {
      note += " " + T("Range at {v} kn motoring, calm conditions.", { v: DV.dec(a.motoring_speed_kn) });
    }
    root.appendChild(el("p", "fuel-note", note));
    root.hidden = false;
  }

  function load() {
    return fetch("fuel/fuel.json?t=" + Date.now(), { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(render)
      .catch(function () { /* stay hidden */ });
  }
  load();
  setInterval(load, 15 * 60 * 1000);
})();
