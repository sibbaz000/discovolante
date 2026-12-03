/* Noon report cards. Reads noon/noon.json (written by noon/noon_report.py) and renders into #noon-report.
 * Newest first; the latest 3 are shown, the rest sit behind "Show all". Refreshes with the page every 15 min
 * and keeps the "show all" choice. If the file is missing or empty the section stays hidden. */
(function () {
  "use strict";
  var root = document.getElementById("noon-report");
  if (!root) return;
  var SHOW = 3, REFRESH_MS = 15 * 60 * 1000;
  var showAll = false, last = 0;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function fact(label, value, small, wide) {
    var d = el("div", wide ? "wide" : "");
    d.appendChild(el("dt", "", label));
    var dd = el("dd", "", value);
    if (small) dd.appendChild(el("small", "", small));
    d.appendChild(dd);
    return d;
  }
  function nm(v) { return Number(v).toLocaleString("en-GB", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " nm"; }
  function nm0(v) { return Number(v).toLocaleString("en-GB", { maximumFractionDigits: 0 }) + " nm"; }
  function kn(v) { return Number(v).toLocaleString("en-GB", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " kn"; }
  function hrs(h) { return (Math.abs(h - Math.round(h)) < 0.05 ? String(Math.round(h)) : Number(h).toFixed(1)) + " h"; }

  function card(r) {
    var li = el("li", "noon-card");
    var top = el("div", "noon-card-top");
    top.appendChild(el("h3", "noon-day", "Day " + r.day));
    top.appendChild(el("p", "noon-when", r.dateLabel + " · noon, " + (r.noonShipLabel.match(/\d{2}:\d{2} ship's time \([^)]*\)/) || [r.noonShipLabel])[0] + " · " + r.noonUtcLabel.replace(/^\d+ \w+ \d+ /, "")));
    li.appendChild(top);
    if (r.partial) li.appendChild(el("p", "noon-tag", "Partial · departure to noon, " + hrs(r.periodHours)));
    var dl = el("dl", "noon-facts");
    dl.appendChild(fact("Position", r.positionText));
    dl.appendChild(fact(r.partial ? "Run" : "Run, " + hrs(r.periodHours), nm(r.runNm), r.partial ? "since departure" : "noon to noon"));
    if (r.avgKn != null) dl.appendChild(fact("Average speed", kn(r.avgKn)));
    if (r.bestKn != null) dl.appendChild(fact("Best speed", kn(r.bestKn), "recorded"));
    if (r.wind) dl.appendChild(fact("True wind", r.wind.text, r.wind.basis, true));
    dl.appendChild(fact("Sailed in total", nm0(r.sailedNm)));
    if (r.dtgNm != null) dl.appendChild(fact("To go", nm0(r.dtgNm), "to George Town"));
    li.appendChild(dl);
    return li;
  }

  function render(data) {
    var reports = (data && data.reports) || [];
    if (!reports.length) { root.hidden = true; return; }
    root.hidden = false;
    root.textContent = "";
    var head = el("div", "noon-head-row");
    head.appendChild(el("p", "label", "Noon report"));
    head.appendChild(el("p", "label", "Ship's noon · newest first"));
    root.appendChild(head);
    var list = el("ol", "noon-list");
    list.id = "noon-list";
    reports.forEach(function (r, i) {
      var c = card(r);
      if (i >= SHOW && !showAll) c.hidden = true;
      list.appendChild(c);
    });
    root.appendChild(list);
    if (reports.length > SHOW) {
      var b = el("button", "noon-more");
      b.type = "button";
      b.setAttribute("aria-controls", "noon-list");
      b.setAttribute("aria-expanded", showAll ? "true" : "false");
      var s = el("span", "", showAll ? "Show latest " + SHOW : "Show all " + reports.length);
      b.appendChild(s);
      b.appendChild(el("i"));
      b.addEventListener("click", function () { showAll = !showAll; render(data); b = root.querySelector(".noon-more"); if (b) b.focus(); });
      root.appendChild(b);
    }
    root.appendChild(el("p", "noon-note", "Noon is 12:00 ship's time. Wind is the mean of recorded readings within an hour of noon; sea state is not recorded."));
  }

  function load() {
    last = Date.now();
    fetch("noon/noon.json?t=" + Date.now(), { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { if (d) render(d); else root.hidden = true; })
      .catch(function () { /* keep what is shown */ });
  }
  load();
  setInterval(function () { if (!document.hidden) load(); }, REFRESH_MS);
  document.addEventListener("visibilitychange", function () { if (!document.hidden && Date.now() - last >= REFRESH_MS) load(); });
})();
