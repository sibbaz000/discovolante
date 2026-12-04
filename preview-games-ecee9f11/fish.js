/* Fish counter. Reads games/fish.json (edited with games/fish.py) into #fish-counter. */
(function () {
  "use strict";
  var root = document.getElementById("fish-counter");
  if (!root) return;

  var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function day(iso) { var d = new Date(iso); return d.getUTCDate() + " " + MON[d.getUTCMonth()]; }

  function render(d) {
    root.textContent = "";
    if (!d || !d.species || !d.species.length) { root.hidden = true; return; }
    var total = d.species.reduce(function (a, s) { return a + (Number(s.count) || 0); }, 0);

    var head = el("div", "fish-head");
    head.appendChild(el("p", "label", "Fish counter"));
    head.appendChild(el("p", "fish-asof", "Fish caught on this passage, by kind"));
    root.appendChild(head);

    var card = el("div", "fish-card");
    var tot = el("div", "fish-total");
    tot.appendChild(el("p", "fish-total-n", String(total)));
    var k = el("p", "fish-total-k", "fish caught");
    k.appendChild(el("small", "", total === 0 ? "Lines are out. First one is on the way." : "Since La Palma"));
    tot.appendChild(k);
    card.appendChild(tot);

    var grid = el("ul", "fish-grid");
    var anyProv = false;
    d.species.forEach(function (s) {
      var n = Number(s.count) || 0;
      var li = el("li", "fish-tile" + (n > 0 ? " has-catch" : ""));
      var tip = s.name + (s.also ? " (" + s.also + ")" : "") + " · " + s.latin;
      if (s.note) tip += " · " + s.note;
      if (s.last_catch) tip += " · last catch " + day(s.last_catch);
      li.title = tip;
      li.setAttribute("aria-label", s.name + ", " + s.it + ": " + n + (s.provisional ? " (species to be confirmed)" : ""));
      var img = el("img", "fish-art");
      img.src = "games/art/" + s.id + ".webp";
      img.alt = "";
      img.width = 160; img.height = 80;
      li.appendChild(img);
      var row = el("div", "fish-row");
      var names = el("div", "fish-names");
      names.appendChild(el("p", "fish-name", s.name));
      names.appendChild(el("p", "fish-it", s.it));
      row.appendChild(names);
      row.appendChild(el("span", "fish-count", String(n)));
      li.appendChild(row);
      if (s.provisional && n > 0) { li.appendChild(el("span", "fish-chip", "ID?")); anyProv = true; }
      grid.appendChild(li);
    });
    card.appendChild(grid);
    root.appendChild(card);
    if (anyProv) root.appendChild(el("p", "fish-note", "ID? = species still to be confirmed. Counted under the most likely kind for now."));
    root.appendChild(el("p", "fish-credit", "Illustrations: public domain, USFWS/Duane Raver"));
    root.hidden = false;
  }

  function load() {
    return fetch("games/fish.json?t=" + Date.now(), { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(render)
      .catch(function () { /* stay hidden */ });
  }
  load();
  setInterval(load, 15 * 60 * 1000);
})();
