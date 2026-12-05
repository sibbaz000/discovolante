/* Games: points totals (Caught / Seen) + Sea Watch sightings grid.
 * Reads fish.json (Noble Protein Counter) and sightings.json (games/sightings.py).
 * Caught points = fish points_scored (sum of count x per-species points).
 * Seen points = sum of seen x per-species points (TILT flying fish use tilt_equivalent).
 * Clicking a points box toggles a per-species points table. */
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

  function fishPoints(s) {
    if (s && s.fight != null && s.smarts != null && s.flavour != null && s.rarity != null) {
      return (Number(s.fight) + Number(s.smarts) + Number(s.flavour)) * Number(s.rarity);
    }
    return Number(s && s.points) || 0;
  }

  var openPanels = {};
  var escBound = false;

  function closePanel(btn, panel) {
    if (!btn || !panel) return;
    btn.setAttribute("aria-expanded", "false");
    btn.classList.remove("is-open");
    panel.hidden = true;
    openPanels[panel.id] = false;
    var lab = btn.getAttribute("data-label") || "";
    var n = btn.getAttribute("data-n") || "";
    btn.setAttribute("aria-label", T("{label}: {n} points. Show points by species.", { label: lab, n: n }));
    var hint = btn.querySelector(".gp-hint");
    if (hint) hint.textContent = T("Show points by species");
    document.body.classList.remove("pts-open");
    try { btn.focus(); } catch (e) {}
  }
  function openPanel(btn, panel) {
    if (!btn || !panel) return;
    /* one table open at a time */
    Object.keys(openPanels).forEach(function (id) {
      if (id !== panel.id && openPanels[id]) {
        var other = document.getElementById(id);
        var ob = document.querySelector("[aria-controls=\"" + id + "\"]");
        closePanel(ob, other);
      }
    });
    btn.setAttribute("aria-expanded", "true");
    btn.classList.add("is-open");
    panel.hidden = false;
    openPanels[panel.id] = true;
    var lab = btn.getAttribute("data-label") || "";
    var n = btn.getAttribute("data-n") || "";
    btn.setAttribute("aria-label", T("{label}: {n} points. Hide points by species.", { label: lab, n: n }));
    var hint = btn.querySelector(".gp-hint");
    if (hint) hint.textContent = T("Hide points by species");
    document.body.classList.add("pts-open");
    var card = panel.querySelector(".pts-card");
    if (card) try { card.focus(); } catch (e) {}
  }
  function togglePanel(btn, panel) {
    if (btn.getAttribute("aria-expanded") === "true") closePanel(btn, panel);
    else openPanel(btn, panel);
  }
  function bindEsc() {
    if (escBound) return;
    escBound = true;
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape") return;
      var any = false;
      Object.keys(openPanels).forEach(function (id) {
        if (!openPanels[id]) return;
        closePanel(document.querySelector("[aria-controls=\"" + id + "\"]"), document.getElementById(id));
        any = true;
      });
      if (any) e.preventDefault();
    });
  }

  function renderBox(slot, label, val, panelId) {
    if (!slot) return;
    var wasOpen = !!(openPanels[panelId]);
    slot.textContent = "";
    if (val == null) { slot.hidden = true; return; }
    var box = el("button", "gp-box");
    box.type = "button";
    box.setAttribute("aria-expanded", "false");
    box.setAttribute("aria-controls", panelId);
    box.setAttribute("data-label", label);
    box.setAttribute("data-n", fmt(val));
    box.appendChild(el("p", "gp-k", label));
    box.appendChild(el("p", "gp-n", fmt(val)));
    box.appendChild(el("p", "gp-sub", T("points")));
    box.appendChild(el("p", "gp-hint", T("Show points by species")));
    box.setAttribute("aria-label", T("{label}: {n} points. Show points by species.", { label: label, n: fmt(val) }));
    slot.appendChild(box);
    slot.hidden = false;
    return { btn: box, wasOpen: wasOpen, panelId: panelId };
  }

  function speciesName(s) { return IT_MODE ? DV.sp(s) : s.name; }

  function ico(s) {
    var img = el("img", "pts-ico");
    img.src = "games/art/" + s.id + ".webp";
    img.alt = "";
    img.width = 48; img.height = 24;
    img.loading = "lazy";
    return img;
  }

  function buildTable(kind, species, panelId) {
    var overlay = el("div", "pts-overlay");
    overlay.id = panelId;
    overlay.hidden = true;
    var backdrop = el("div", "pts-backdrop");
    backdrop.addEventListener("click", function () {
      closePanel(document.querySelector("[aria-controls=\"" + panelId + "\"]"), overlay);
    });
    var card = el("div", "pts-card");
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-modal", "true");
    card.setAttribute("tabindex", "-1");
    var titleId = panelId + "-title";
    card.setAttribute("aria-labelledby", titleId);

    var bar = el("div", "pts-bar");
    var title = el("h3", "pts-title", T("Points by species"));
    title.id = titleId;
    bar.appendChild(title);
    var closer = el("button", "pts-close", T("Close"));
    closer.type = "button";
    closer.addEventListener("click", function () {
      closePanel(document.querySelector("[aria-controls=\"" + panelId + "\"]"), overlay);
    });
    bar.appendChild(closer);
    card.appendChild(bar);

    var intro = el("div", "pts-intro");
    if (kind === "fish") {
      intro.appendChild(el("p", "pts-formula", T("Points = (fight + smarts + flavour) × rarity")));
    } else {
      var tiltS = (species || []).filter(always)[0];
      var k = tiltS ? seenCount(tiltS) : 10;
      intro.appendChild(el("p", "pts-formula", T("TILT equals {k} flying-fish sightings.", { k: k })));
      intro.appendChild(el("p", "pts-formula", T("Sightings logged from {t} onward count ×{f} ({tilt}).", {
        t: DV.label("5 Dec 10:22 UTC"), f: DV.num(1.5, 1), tilt: "TILT" })));
    }
    card.appendChild(intro);
    var panel = card; /* formulas and table are built onto the card; overlay wraps it at the end */

    var table = el("table", "pts-table");
    var thead = el("thead");
    var hr = el("tr");
    var heads = kind === "fish"
      ? ["", "Species", "Fight", "Smarts", "Flavour", "Rarity", "Points", "Caught"]
      : ["", "Species", "Rarity", "Points", "Seen"];
    heads.forEach(function (h, i) {
      var th = el("th", i === 0 ? "pts-th-art" : (i === 1 ? "pts-th-name" : "pts-th-num"));
      if (i === 0) { th.innerHTML = "<span class=\"visually-hidden\">" + T("Illustration") + "</span>"; }
      else th.textContent = T(h);
      if (i >= 2) th.setAttribute("scope", "col");
      hr.appendChild(th);
    });
    thead.appendChild(hr);
    table.appendChild(thead);

    var rows = (species || []).slice().sort(function (a, b) {
      var pa = kind === "fish" ? fishPoints(a) : (Number(a.points) || 0);
      var pb = kind === "fish" ? fishPoints(b) : (Number(b.points) || 0);
      if (pb !== pa) return pb - pa;
      return speciesName(a).localeCompare(speciesName(b));
    });
    var body = el("tbody");
    rows.forEach(function (s) {
      var tr = el("tr", always(s) ? "is-tilt" : "");
      var tdI = el("td", "pts-td-art");
      tdI.appendChild(ico(s));
      tr.appendChild(tdI);
      var tdN = el("td", "pts-td-name");
      tdN.appendChild(el("span", "pts-name", speciesName(s)));
      if (s.latin) tdN.appendChild(el("span", "pts-latin", s.latin));
      tr.appendChild(tdN);
      if (kind === "fish") {
        ["fight", "smarts", "flavour", "rarity"].forEach(function (k) {
          var td = el("td", "pts-td-num");
          var lab = { fight: "Fight", smarts: "Smarts", flavour: "Flavour", rarity: "Rarity" }[k];
          td.setAttribute("data-lab", T(lab));
          td.textContent = s[k] != null ? String(s[k]) : "—";
          tr.appendChild(td);
        });
        var tdP = el("td", "pts-td-pts");
        tdP.setAttribute("data-lab", T("Points"));
        tdP.textContent = fmt(fishPoints(s));
        tr.appendChild(tdP);
        var tdC = el("td", "pts-td-count");
        tdC.setAttribute("data-lab", T("Caught"));
        tdC.textContent = String(Number(s.count) || 0);
        tr.appendChild(tdC);
        var metaBits = ["fight", "smarts", "flavour", "rarity"].map(function (k) {
          var lab = { fight: "Fight", smarts: "Smarts", flavour: "Flavour", rarity: "Rarity" }[k];
          var v = s[k] != null ? String(s[k]) : "—";
          return T(lab) + " " + v;
        });
        metaBits.push(T("Caught") + " " + (Number(s.count) || 0));
        tr.appendChild(el("td", "pts-td-meta", metaBits.join(" · ")));
      } else {
        var tdR = el("td", "pts-td-num");
        tdR.setAttribute("data-lab", T("Rarity"));
        tdR.textContent = s.rarity != null ? String(s.rarity) : "—";
        tr.appendChild(tdR);
        var tdP = el("td", "pts-td-pts");
        tdP.setAttribute("data-lab", T("Points"));
        tdP.textContent = fmt(Number(s.points) || 0);
        tr.appendChild(tdP);
        var tdS = el("td", "pts-td-count");
        tdS.setAttribute("data-lab", T("Seen"));
        if (always(s)) {
          tdS.appendChild(el("span", "pts-tilt", "TILT")); /* not translated */
          var eq = el("span", "pts-tilt-eq", T("= {k} sightings", { k: seenCount(s) }));
          tdS.appendChild(eq);
        } else {
          tdS.textContent = String(Number(s.seen) || 0);
        }
        tr.appendChild(tdS);
        var meta = el("td", "pts-td-meta");
        meta.appendChild(document.createTextNode(T("Rarity") + " " + (s.rarity != null ? s.rarity : "—") + " · "));
        if (always(s)) {
          meta.appendChild(el("span", "pts-tilt", "TILT"));
          meta.appendChild(document.createTextNode(" " + T("= {k} sightings", { k: seenCount(s) })));
        } else {
          meta.appendChild(document.createTextNode(T("Seen") + " " + (Number(s.seen) || 0)));
        }
        tr.appendChild(meta);
      }
      body.appendChild(tr);
    });
    table.appendChild(body);
    var scroller = el("div", "pts-scroll");
    scroller.appendChild(table);
    card.appendChild(scroller);
    overlay.appendChild(backdrop);
    overlay.appendChild(card);
    return overlay;
  }

  function placePanel(slot, panel) {
    var old = document.getElementById(panel.id);
    if (old && old.parentNode) old.parentNode.removeChild(old);
    document.body.appendChild(panel);
  }

  function renderPoints(f, d) {
    var caught = renderBox(document.getElementById("caught-points"), T("Caught"), caughtPoints(f), "caught-points-table");
    var seen = renderBox(document.getElementById("seen-points"), T("Seen"), seenPoints(d), "seen-points-table");
    if (f && f.species && caught) {
      var fp = buildTable("fish", f.species, caught.panelId);
      placePanel(document.getElementById("caught-points"), fp);
      caught.btn.addEventListener("click", function () { togglePanel(caught.btn, fp); });
      if (caught.wasOpen) openPanel(caught.btn, fp);
    }
    if (d && d.species && seen) {
      var sp = buildTable("sight", d.species, seen.panelId);
      placePanel(document.getElementById("seen-points"), sp);
      seen.btn.addEventListener("click", function () { togglePanel(seen.btn, sp); });
      if (seen.wasOpen) openPanel(seen.btn, sp);
    }
    bindEsc();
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
