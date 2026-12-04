/* Current weather briefing. Reads briefing/briefing.json into #briefing. */
(function () {
  "use strict";
  var root = document.getElementById("briefing");
  if (!root) return;
  var REFRESH_MS = 15 * 60 * 1000;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function render(doc) {
    root.textContent = "";
    if (!doc || !doc.title || !Array.isArray(doc.sections) || !doc.sections.length) {
      root.hidden = true;
      return;
    }
    root.appendChild(el("p", "label", "Briefing"));
    root.appendChild(el("h2", "display", doc.title));
    if (doc.updatedText) root.appendChild(el("p", "briefing-updated", doc.updatedText));
    if (doc.header) root.appendChild(el("p", "briefing-header", doc.header));
    if (doc.timeLine) root.appendChild(el("p", "briefing-timeline", doc.timeLine));
    doc.sections.forEach(function (s) {
      var sec = el("div", "briefing-sec");
      var h = el("div", "briefing-sec-h");
      if (s.emoji) h.appendChild(el("span", "briefing-ico", s.emoji));
      h.appendChild(el("span", "briefing-sec-title", s.title || ""));
      sec.appendChild(h);
      var ul = document.createElement("ul");
      (s.bullets || []).forEach(function (b) {
        ul.appendChild(el("li", "", b));
      });
      if (ul.childNodes.length) sec.appendChild(ul);
      root.appendChild(sec);
    });
    if (doc.advisory) {
      var adv = el("div", "briefing-advisory");
      var h = el("div", "briefing-sec-h");
      h.appendChild(el("span", "briefing-sec-title", "Advisory"));
      adv.appendChild(h);
      adv.appendChild(el("p", "", doc.advisory));
      root.appendChild(adv);
    }
    root.hidden = false;
  }

  function load() {
    return fetch("../briefing/briefing.json?t=" + Date.now(), { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { render(d); })
      .catch(function () { /* leave hidden if it never loaded */ });
  }

  load();
  setInterval(load, REFRESH_MS);
})();
