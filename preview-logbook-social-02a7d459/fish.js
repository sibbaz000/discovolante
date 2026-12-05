/* Noble Protein Counter. Reads fish.json (edited with games/fish.py) into #fish-counter. */
(function () {
  "use strict";
  var root = document.getElementById("fish-counter");
  if (!root) return;

  var T = function (k, v) { return DV.t(k, v); };
  var IT_MODE = DV.lang !== "en"; /* any language other than English: local species names (DV.sp), "." thousands */
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function day(iso) { var d = new Date(iso); return d.getUTCDate() + " " + DV.mon(d.getUTCMonth()); }

  function render(d) {
    root.textContent = "";
    if (!d || !d.species || !d.species.length) { root.hidden = true; return; }
    var total = d.species.reduce(function (a, s) { return a + (Number(s.count) || 0); }, 0);

    var card = el("div", "fish-card");
    var tot = el("div", "fish-total");
    tot.appendChild(el("p", "fish-total-n", String(total)));
    var k = el("p", "fish-total-k", T("fish caught"));
    k.appendChild(el("small", "", total === 0 ? T("Lines are out. First one is on the way.") : T("Since La Palma")));
    tot.appendChild(k);
    var eatenT = d.eaten_total != null ? Number(d.eaten_total) : d.species.reduce(function (a, x) { return a + (Number(x.eaten) || 0); }, 0);
    var relT = d.released_total != null ? Number(d.released_total) : d.species.reduce(function (a, x) { return a + (Number(x.released) || 0); }, 0);
    tot.appendChild(el("p", "fish-totals-line", T("Eaten {e}/{n} · Released {r}/{n}", { e: eatenT, r: relT, n: total })));
    card.appendChild(tot);

    var grid = el("ul", "fish-grid");
    var anyProv = false;
    var order = d.display_order || [];
    var species = d.species.slice();
    if (order.length) {
      var idx = {};
      order.forEach(function (id, i) { idx[id] = i; });
      species.sort(function (a, b) {
        var ia = Object.prototype.hasOwnProperty.call(idx, a.id) ? idx[a.id] : 1000;
        var ib = Object.prototype.hasOwnProperty.call(idx, b.id) ? idx[b.id] : 1000;
        return ia - ib;
      });
    }
    species.forEach(function (s) {
      var n = Number(s.count) || 0;
      var li = el("li", "fish-tile" + (n > 0 ? " has-catch" : ""));
      var tip = IT_MODE ? DV.sp(s) + " · " + s.latin : s.name + (s.also ? " (" + s.also + ")" : "") + " · " + s.latin;
      if (s.note && !IT_MODE) tip += " · " + s.note;
      if (s.last_catch) tip += " · " + T("last catch {d}", { d: day(s.last_catch) });
      li.title = tip;
      var traitOrder = (d.trait_order && d.trait_order.length) ? d.trait_order : ["rarity", "fight", "smarts", "flavour"];
      var labels = d.trait_labels || {};
      var isReleaseOnly = !!s.release_only;
      var relN = Number(s.released) || 0;
      var eatenN = isReleaseOnly ? 0 : (Number(s.eaten) || 0);
      var traitBits = [];
      traitOrder.forEach(function (k) {
        var lab = T(labels[k] || k);
        if (k === "flavour" && (s[k] == null || isReleaseOnly)) {
          traitBits.push(T("{lab} not applicable", { lab: lab }));
        } else if (s[k] != null) {
          traitBits.push(T("{lab} {v} of 10", { lab: lab, v: s[k] }));
        }
      });
      li.setAttribute("aria-label", (IT_MODE ? DV.sp(s) : s.name) + (s.latin ? ", " + s.latin : "") + ", " + (IT_MODE ? s.name : s.it) + ": " + n +
        (s.provisional ? " (" + T("species to be confirmed") + ")" : "") +
        (isReleaseOnly ? ", " + T("release only") : "") +
        (traitBits.length ? ". " + traitBits.join(", ") : "") +
        ". " + T("Eaten {e}/{n}, released {r}/{n}", { e: eatenN, r: relN, n: n }));
      var img = el("img", "fish-art");
      img.src = "games/art/" + s.id + ".webp";
      img.alt = "";
      img.width = 160; img.height = 80;
      var info = String(s.info_url || "");
      if (/^https:\/\/(www\.)?fishbase\.(se|org)\//i.test(info)) {
        var link = document.createElement("a");
        link.className = "fish-art-link";
        link.href = info;
        link.target = "_blank";
        link.rel = "noopener";
        link.setAttribute("aria-label", T("About the {name} on FishBase", { name: IT_MODE ? DV.sp(s) : s.name }));
        link.appendChild(img);
        li.appendChild(link);
      } else {
        li.appendChild(img);
      }
      var row = el("div", "fish-row");
      var names = el("div", "fish-names");
      names.appendChild(el("p", "fish-name", IT_MODE ? DV.sp(s) : s.name));
      if (s.latin) names.appendChild(el("p", "fish-latin", s.latin));
      names.appendChild(el("p", "fish-it", IT_MODE ? s.name : s.it));
      row.appendChild(names);
      row.appendChild(el("span", "fish-count", String(n)));
      li.appendChild(row);
      if (s.provisional && n > 0) { li.appendChild(el("span", "fish-chip", T("ID?"))); anyProv = true; }
      if (isReleaseOnly) li.appendChild(el("span", "fish-chip fish-chip-release", T("Release only")));
      if (traitBits.length) {
        var traits = el("dl", "fish-traits");
        traitOrder.forEach(function (k) {
          var lab = T(labels[k] || k);
          var na = (k === "flavour" && (s[k] == null || isReleaseOnly));
          traits.appendChild(el("dt", "fish-trait-k", lab));
          if (na) {
            var bar = el("dd", "fish-trait-bar is-na");
            bar.setAttribute("aria-hidden", "true");
            for (var i = 1; i <= 10; i++) bar.appendChild(el("i", ""));
            traits.appendChild(bar);
            traits.appendChild(el("dd", "fish-trait-n is-na", T("n/a")));
            return;
          }
          if (s[k] == null) return;
          var v = Math.max(0, Math.min(10, Math.round(Number(s[k]))));
          var bar = el("dd", "fish-trait-bar");
          bar.setAttribute("aria-hidden", "true");
          for (var i = 1; i <= 10; i++) {
            bar.appendChild(el("i", i <= v ? "is-on" : ""));
          }
          traits.appendChild(bar);
          traits.appendChild(el("dd", "fish-trait-n", String(v)));
        });
        li.appendChild(traits);
      }
      var fate = el("p", "fish-fate");
      fate.appendChild(el("span", "", T("Eaten {e}/{n}", { e: eatenN, n: n })));
      fate.appendChild(el("span", "", T("Released {r}/{n}", { r: relN, n: n })));
      li.appendChild(fate);
      grid.appendChild(li);
    });
    card.appendChild(grid);
    root.appendChild(card);
    if (anyProv) root.appendChild(el("p", "fish-note", T("ID? = species still to be confirmed. Counted under the most likely kind for now.")));
    root.appendChild(el("p", "fish-credit", T("Illustrations: public domain, USFWS/Duane Raver; blue shark: Gervais & Boulart, Les poissons; Atlantic bonito: S.F. Denton, 1901; opah: Couch & Lydon, 1877")));
    root.hidden = false;
  }

  function load() {
    return fetch("fish.json?t=" + Date.now(), { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(render)
      .catch(function () { /* stay hidden */ });
  }
  load();
  setInterval(load, 15 * 60 * 1000);
})();
