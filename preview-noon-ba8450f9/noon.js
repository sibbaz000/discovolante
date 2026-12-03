/* Noon report. Reads noon/noon.json and renders into #noon-report.
 * Newest first, no "newest first" label. Top speed is the lead figure;
 * position and footnotes are omitted. The navy box shows two cards, then
 * scroll-drags like the crew notes. Refreshes every 15 min. */
(function () {
  "use strict";
  var root = document.getElementById("noon-report");
  if (!root) return;
  var REFRESH_MS = 15 * 60 * 1000;
  var last = 0;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function fact(label, value) {
    var d = el("div");
    d.appendChild(el("dt", "", label));
    d.appendChild(el("dd", "", value));
    return d;
  }
  function nm(v) { return Number(v).toLocaleString("en-GB", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " nm"; }
  function nm0(v) { return Number(v).toLocaleString("en-GB", { maximumFractionDigits: 0 }) + " nm"; }
  function kn(v) { return Number(v).toLocaleString("en-GB", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " kn"; }
  function kn0(v) { return String(Math.round(Number(v))) + " kn"; }
  function hrs(h) { return (Math.abs(h - Math.round(h)) < 0.05 ? String(Math.round(h)) : Number(h).toFixed(1)) + " h"; }
  function rose(deg) {
    var pts = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
    return pts[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];
  }
  function windText(w) {
    if (!w) return null;
    if (w.twsKn != null && w.twdDeg != null) return kn0(w.twsKn) + " " + rose(w.twdDeg);
    return w.text || null;
  }

  function card(r) {
    var li = el("li", "noon-card");
    var when = "Day " + r.day + " · " + r.dateLabel;
    if (r.partial) when += " · Partial";
    li.appendChild(el("p", "noon-when", when));
    if (r.bestKn != null) {
      var top = el("p", "noon-top");
      top.appendChild(el("span", "lab", "Top Speed"));
      top.appendChild(document.createTextNode(kn(r.bestKn)));
      li.appendChild(top);
    }
    var dl = el("dl", "noon-facts");
    var runLabel = r.partial ? "Run" : "Run, " + hrs(r.periodHours);
    var runVal = r.partial ? nm(r.runNm) + " · " + hrs(r.periodHours) : nm(r.runNm);
    dl.appendChild(fact(runLabel, runVal));
    if (r.avgKn != null) dl.appendChild(fact("AVG Speed", kn(r.avgKn)));
    var w = windText(r.wind);
    if (w) dl.appendChild(fact("Wind", w));
    if (r.dtgNm != null) dl.appendChild(fact("To go", nm0(r.dtgNm)));
    li.appendChild(dl);
    return li;
  }

  function fitTwo(box) {
    var cards = box.querySelectorAll(".noon-card");
    if (cards.length <= 2) {
      box.style.maxHeight = "";
      box.classList.add("is-short");
      return;
    }
    box.classList.remove("is-short");
    box.style.maxHeight = "none";
    var a = cards[0], b = cards[1];
    box.style.maxHeight = ((b.offsetTop + b.offsetHeight) - a.offsetTop) + "px";
  }

  function setupDrag(box) {
    if (!box || box.dataset.dragReady) return;
    box.dataset.dragReady = "1";
    var dragging = false, startY = 0, startScroll = 0, moved = false;
    var THRESH = 6;
    box.addEventListener("pointerdown", function (ev) {
      if (ev.pointerType !== "mouse" || ev.button !== 0) return;
      if (box.classList.contains("is-short")) return;
      dragging = true; moved = false;
      startY = ev.clientY; startScroll = box.scrollTop;
      box.classList.add("is-grabbing");
    });
    window.addEventListener("pointermove", function (ev) {
      if (!dragging) return;
      var dy = ev.clientY - startY;
      if (!moved && Math.abs(dy) < THRESH) return;
      if (!moved) {
        moved = true;
        try { box.setPointerCapture(ev.pointerId); } catch (err) {}
      }
      ev.preventDefault();
      box.scrollTop = startScroll - dy;
    }, { passive: false });
    function stop(ev) {
      if (!dragging) return;
      dragging = false;
      box.classList.remove("is-grabbing");
      try { if (ev && ev.pointerId != null) box.releasePointerCapture(ev.pointerId); } catch (err) {}
    }
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  }

  function render(data) {
    var reports = (data && data.reports) || [];
    if (!reports.length) { root.hidden = true; return; }
    root.hidden = false;
    root.textContent = "";
    var head = el("div", "noon-head-row");
    head.appendChild(el("p", "label", "Noon report"));
    var zone = data.shipZoneLabel || (reports[0] && reports[0].shipZoneLabel) || "";
    head.appendChild(el("p", "label", "Ship's noon · 12:00" + (zone ? " " + zone : "")));
    root.appendChild(head);
    var box = el("div", "noon-box");
    box.id = "noon-box";
    var list = el("ol", "noon-list");
    reports.forEach(function (r) { list.appendChild(card(r)); });
    box.appendChild(list);
    root.appendChild(box);
    fitTwo(box);
    setupDrag(box);
    if (root._fit) window.removeEventListener("resize", root._fit);
    root._fit = function () { fitTwo(box); };
    window.addEventListener("resize", root._fit);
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
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden && Date.now() - last >= REFRESH_MS) load();
  });
})();
