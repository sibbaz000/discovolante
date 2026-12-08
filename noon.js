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
  var T = function (k, v) { return DV.t(k, v); };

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
  function nm(v) { return DV.num(v, 1) + " " + T("nm"); }
  function nm0(v) { return DV.num(Math.round(Number(v)), 0) + " " + T("nm"); }
  function kn(v) { return DV.num(v, 1) + " " + T("kn"); }
  function kn0(v) { return String(Math.round(Number(v))) + " " + T("kn"); }
  function hrs(h) { return (Math.abs(h - Math.round(h)) < 0.05 ? String(Math.round(h)) : Number(h).toFixed(1)) + " h"; }
  function rose(deg) {
    return DV.compass(deg);
  }
  function windText(w) {
    if (!w) return null;
    if (w.twsKn != null && w.twdDeg != null) return kn0(w.twsKn) + " " + rose(w.twdDeg);
    return w.text || null;
  }

  /* Where the top speed comes from: the tracker snapshots or a crew report.
   * When a crew report wins, the tracker figure is shown next to it. */
  function sourceText(r) {
    if (!r.bestSource) return "";
    if (r.bestSource === "crew") {
      var by = r.bestBy && r.bestBy !== "the crew" ? r.bestBy : "";
      var s = by ? T("(crew report, {name})", { name: by }) : T("(crew report)");
      if (r.trackerBestKn != null && Number(r.trackerBestKn) < Number(r.bestKn)) {
        s += " · " + T("Tracker {v} kn", { v: DV.num(r.trackerBestKn, 1) }).replace(/ (kn|nodi|nudos)$/, "\u00a0$1");
      }
      return s;
    }
    return T("(tracker)");
  }

  function card(r) {
    var li = el("li", "noon-card");
    var when = T("Day {n}", { n: r.day }) + " · " + DV.label(r.dateLabel);
    if (r.partial) when += " · " + T("Partial");
    li.appendChild(el("p", "noon-when", when));
    if (r.bestKn != null) {
      var top = el("p", "noon-top");
      top.appendChild(el("span", "lab", T("Top Speed")));
      top.appendChild(document.createTextNode(kn(r.bestKn)));
      li.appendChild(top);
      var src = sourceText(r);
      if (src) li.appendChild(el("p", "noon-src", src));
    }
    var dl = el("dl", "noon-facts");
    var runLabel = r.partial ? T("Run") : T("Run, {h}", { h: hrs(r.periodHours) });
    var runVal = r.partial ? nm(r.runNm) + " · " + hrs(r.periodHours) : nm(r.runNm);
    dl.appendChild(fact(runLabel, runVal));
    if (r.avgKn != null) dl.appendChild(fact(T("AVG Speed"), kn(r.avgKn)));
    var w = windText(r.wind);
    if (w) dl.appendChild(fact(T("Wind"), w));
    if (r.dtgNm != null) dl.appendChild(fact(T("To go"), nm0(r.dtgNm)));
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
    var noonSample = (reports[0] && reports[0].noonUtc) || (function () {
      var n = new Date();
      return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate(), 12, 0, 0));
    })();
    root.appendChild(el("p", "label", T("Noon") + " · " + (DV.when(noonSample, "clock") || "12:00 UTC")));
    var title = el("h2", "display", T("Noon report."));
    root.appendChild(title);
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
