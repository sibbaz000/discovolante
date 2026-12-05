/* Games: points totals (Caught / Seen) + Sea Watch sightings grid.
 * Reads fish.json (Noble Protein Counter) and sightings.json (games/sightings.py).
 * Caught points = fish points_scored (sum of count x hidden per-species points).
 * Seen points = sum of seen x hidden points per sighting (never shown per card). */
(function () {
  "use strict";
  var pointsRoot = document.getElementById("caught-points") || document.getElementById("seen-points");
  var root = document.getElementById("sea-watch-grid");
  if (!pointsRoot && !root) return;

  var T = function (k, v) { return DV.t(k, v); };
  var IT_MODE = DV.lang !== "en"; /* any language other than English: local species names (DV.sp), "." thousands */
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function getJSON(url) {
    return fetch(url + "?t=" + Date.now(), { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; });
  }
  function fmt(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, IT_MODE ? "." : ","); }

  function caughtPoints(f) {
    if (!f || !f.species) return null;
    if (f.points_scored != null) return Number(f.points_scored);
    return f.species.reduce(function (a, s) { return a + (Number(s.count) || 0) * (Number(s.points) || 0); }, 0);
  }
  /* Flying fish are always in view for everybody: the card is always lit and shows TILT instead of a
   * number. They are uncountable per person, but TILT adds tilt_equivalent sightings to the crew-wide total. */
  function always(s) { return !!(s && (s.always || s.id === "flying-fish")); }
  /* TILT counts as tilt_equivalent sightings (10) in the crew-wide Seen total and points; nobody is credited. */
  function seenCount(s) { return always(s) ? (Number(s.tilt_equivalent) || 0) : (Number(s.seen) || 0); }
  function seenPoints(d) {
    if (!d || !d.species) return null;
    return d.species.reduce(function (a, s) { return a + seenCount(s) * (Number(s.points) || 0); }, 0);
  }

  function renderBox(slot, label, val) {
    if (!slot) return;
    slot.textContent = "";
    if (val == null) { slot.hidden = true; return; }
    var box = el("div", "gp-box");
    box.appendChild(el("p", "gp-k", label));
    box.appendChild(el("p", "gp-n", fmt(val)));
    box.appendChild(el("p", "gp-sub", T("points")));
    box.setAttribute("aria-label", T("{label}: {n} points", { label: label, n: fmt(val) }));
    slot.appendChild(box);
    slot.hidden = false;
  }
  function renderPoints(f, d) {
    renderBox(document.getElementById("caught-points"), T("Caught"), caughtPoints(f));
    renderBox(document.getElementById("seen-points"), T("Seen"), seenPoints(d));
  }

  function renderGrid(d) {
    if (!root) return;
    root.textContent = "";
    if (!d || !d.species || !d.species.length) { root.hidden = true; return; }
    var total = d.species.reduce(function (a, s) { return a + seenCount(s); }, 0);
    var card = el("div", "fish-card sw-card");
    var tot = el("div", "fish-total");
    tot.appendChild(el("p", "fish-total-n", String(total)));
    var k = el("p", "fish-total-k", T("sighting|sightings", { n: total }));
    k.appendChild(el("small", "", total === 0 ? T("Eyes on the horizon.") : T("Since La Palma")));
    tot.appendChild(k);
    card.appendChild(tot);

    var order = d.display_order || [];
    var idx = {};
    order.forEach(function (id, i) { idx[id] = i; });
    var list = d.species.slice().sort(function (a, b) {
      var ia = idx.hasOwnProperty(a.id) ? idx[a.id] : 1000, ib = idx.hasOwnProperty(b.id) ? idx[b.id] : 1000;
      return ia - ib;
    });
    var traitOrder = (d.trait_order && d.trait_order.length) ? d.trait_order : ["rarity", "smarts", "strength"];
    var labels = d.trait_labels || {};
    var grid = el("ul", "fish-grid");
    list.forEach(function (s) {
      var n = Number(s.seen) || 0;
      var tilt = always(s);
      var shown = tilt ? "TILT" : String(n); /* TILT is not translated */
      var li = el("li", "fish-tile sw-tile" + (n > 0 || tilt ? " has-catch" : "") + (tilt ? " is-tilt" : ""));
      li.title = (IT_MODE ? DV.sp(s) : s.name) + " · " + s.latin;
      var bits = traitOrder.filter(function (t) { return s[t] != null; }).map(function (t) { return T("{lab} {v} of 10", { lab: T(labels[t] || t), v: s[t] }); });
      li.setAttribute("aria-label", (IT_MODE ? DV.sp(s) : s.name) + ", " + s.latin + ", " + (IT_MODE ? s.name : s.it) + ": " + T("seen {n}", { n: shown }) +
        (bits.length ? ". " + bits.join(", ") : ""));
      var img = el("img", "fish-art");
      img.src = "games/art/" + s.id + ".webp";
      img.alt = ""; img.width = 160; img.height = 80; img.loading = "lazy";
      var info = String(s.info_url || "");
      if (/^https:\/\/(www\.fishbase\.(se|org)|en\.wikipedia\.org)\//i.test(info)) {
        var a = document.createElement("a");
        a.className = "fish-art-link";
        a.href = info; a.target = "_blank"; a.rel = "noopener";
        a.setAttribute("aria-label", T(/fishbase/i.test(info) ? "About the {name} on FishBase" : "About the {name} on Wikipedia", { name: IT_MODE ? DV.sp(s) : s.name }));
        a.appendChild(img);
        li.appendChild(a);
      } else {
        li.appendChild(img);
      }
      var row = el("div", "fish-row");
      var names = el("div", "fish-names");
      names.appendChild(el("p", "fish-name", IT_MODE ? DV.sp(s) : s.name));
      if (s.latin) names.appendChild(el("p", "fish-latin", s.latin));
      if (s.it) names.appendChild(el("p", "fish-it", IT_MODE ? s.name : s.it));
      row.appendChild(names);
      row.appendChild(el("span", "fish-count", shown));
      li.appendChild(row);

      var traits = el("dl", "fish-traits");
      traitOrder.forEach(function (t) {
        if (s[t] == null) return;
        var v = Math.max(0, Math.min(10, Math.round(Number(s[t]))));
        traits.appendChild(el("dt", "fish-trait-k", T(labels[t] || t)));
        var bar = el("dd", "fish-trait-bar");
        bar.setAttribute("aria-hidden", "true");
        for (var i = 1; i <= 10; i++) bar.appendChild(el("i", i <= v ? "is-on" : ""));
        traits.appendChild(bar);
        traits.appendChild(el("dd", "fish-trait-n", String(v)));
      });
      li.appendChild(traits);

      var fate = el("p", "fish-fate sw-fate");
      fate.appendChild(el("span", "", T("Seen {n}", { n: shown })));
      li.appendChild(fate);
      grid.appendChild(li);
    });
    card.appendChild(grid);
    root.appendChild(card);
    root.appendChild(el("p", "fish-credit", T("Illustrations: public domain. Dolphins, whales and humpback: Schreber, Die Säugthiere (1774–1846); orca: R. Hamilton, 1843; loggerhead: J.E. Holbrook, 1842; spotted dolphin: NOAA Fisheries; flying fish: Gervais & Boulart, 1877; man o' war: J. Burkhardt, 1858; Cory's shearwater: L.A. Fuertes; tropicbird: J.J. Audubon")));
    root.hidden = false;
  }

  function load() {
    return Promise.all([getJSON("fish.json"), getJSON("sightings.json")]).then(function (r) {
      renderPoints(r[0], r[1]);
      renderGrid(r[1]);
    });
  }
  load();
  setInterval(load, 15 * 60 * 1000);
})();
