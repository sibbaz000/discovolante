/* Crew leaderboard (Games page). Reads crew/leaderboard.json (written by crew/leaderboard.py) into #crew-board.
 * Total points = miles on watch + fish points + sighting points. Per-species points are never shown:
 * the JSON carries only per-person totals plus the ids of what each person caught / saw (small icons).
 * Names and art of the fish come from fish.json / sightings.json (the same files the two games use). */
(function () {
  "use strict";
  var root = document.getElementById("crew-board");
  if (!root) return;
  var T = function (k, v) { return DV.t(k, v); };

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function pts(n) { n = Number(n) || 0; return DV.num(n, n % 1 ? 1 : 0); }
  function dec1(n) { return DV.num(n, 1); }
  function getJSON(u) {
    return fetch(u + "?t=" + Date.now(), { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
  }
  function roleLabel(d, role) {
    var labels = d.role_labels || { captain: "Watch captain", watchman: "Watchman" };
    return T(labels[role] || role || "");
  }

  /* id -> {name} for fish and sea creatures */
  function lookup(fish, sights) {
    var m = {};
    [fish, sights].forEach(function (src) {
      ((src && src.species) || []).forEach(function (s) { m[s.id] = s; });
    });
    return m;
  }
  function iconRow(list, m, cls) {
    var row = el("span", "crew-icons" + (cls ? " " + cls : ""));
    var shown = 0, total = 0, MAX = 10;
    (list || []).forEach(function (it) { total += it.n; });
    (list || []).forEach(function (it) {
      var s = m[it.id] || { id: it.id, name: it.id };
      var nm = DV.sp(s);
      for (var i = 0; i < it.n; i++) {
        if (shown >= MAX) return;
        var img = el("img", "crew-ico");
        img.src = "games/art/" + it.id + ".webp";
        img.alt = nm;
        img.title = nm;
        img.width = 36; img.height = 18;
        img.loading = "lazy";
        row.appendChild(img);
        shown++;
      }
    });
    if (total > shown) row.appendChild(el("span", "crew-more", "+" + (total - shown)));
    return row;
  }

  function render(d, fish, sights) {
    root.textContent = "";
    if (!d || !d.ranking || !d.ranking.length) { root.hidden = true; return; }
    var m = lookup(fish, sights);

    if (d.departure_label && d.data_through_label) {
      root.appendChild(el("p", "crew-asof", T("Miles since {a} · to {b}", {
        a: DV.label(d.departure_label), b: DV.label(d.data_through_label) })));
    }
    var card = el("div", "crew-card");

    /* --- on watch now --- */
    var on = d.on_watch_now;
    var names = ((on && on.crew) || []).map(function (p) { return p.name; });
    if (names.length) {
      var now = el("div", "crew-now");
      var k = el("p", "crew-now-k");
      k.appendChild(el("span", "crew-dot"));
      k.appendChild(document.createTextNode(T("On watch now")));
      now.appendChild(k);
      var title = el("p", "crew-now-names");
      names.forEach(function (n, i) {
        if (i) title.appendChild(el("span", "amp", "&"));
        title.appendChild(document.createTextNode(n));
      });
      now.appendChild(title);
      var people = el("ul", "crew-now-people");
      on.crew.forEach(function (p) {
        var li = el("li", "crew-now-p");
        var who = el("div", "crew-now-who");
        who.appendChild(el("span", "crew-now-pn", p.name));
        who.appendChild(el("span", "crew-role", roleLabel(d, p.role)));
        li.appendChild(who);
        li.appendChild(el("p", "crew-now-when", DV.label(p.label || "")));
        var so = el("p", "crew-now-nm");
        so.appendChild(el("span", "hi", DV.units(Number(p.nm_so_far).toFixed(1) + " nm")));
        so.appendChild(document.createTextNode(" " + T("so far")));
        li.appendChild(so);
        people.appendChild(li);
      });
      now.appendChild(people);
      if (on.next && on.next.name) {
        now.appendChild(el("p", "crew-now-next", T("Next: {name} relieves {from} at {t}", {
          name: on.next.name, from: on.next.relieves || "", t: DV.label(on.next.label || "") })));
      }
      card.appendChild(now);
    }

    /* --- ranking table --- */
    var head = el("div", "crew-hd");
    head.setAttribute("aria-hidden", "true");
    var sc = d.scoring || {};
    var tilt = Number(sc.tilt_multiplier) > 1 ? "TILT \u00d7" + DV.num(Number(sc.tilt_multiplier), 1) : "";   /* TILT is not translated */
    ["#", "Crew", "Miles", "Fish pts", "Seen pts", "Total"].forEach(function (h, i) {
      var c = el("span", "crew-hd-" + i, h === "#" ? "#" : T(h));
      if (i === 4 && tilt) c.appendChild(el("small", "crew-tilt", tilt));
      head.appendChild(c);
    });
    card.appendChild(head);

    var onSet = {};
    names.forEach(function (n) { onSet[n] = 1; });
    var list = el("ol", "crew-list");
    d.ranking.forEach(function (r) {
      var li = el("li", "crew-row" + (r.rank === 1 ? " is-lead" : ""));
      li.appendChild(el("span", "crew-rk", String(r.rank)));

      var who = el("div", "crew-who");
      var nm = el("span", "crew-name", r.name);
      if (onSet[r.name]) nm.appendChild(el("span", "crew-chip", T("On watch")));
      who.appendChild(nm);
      var sub = roleLabel(d, r.role) + " · " +
        T("{n} watch|{n} watches", { n: r.watches }) + " · " + DV.num(r.hours, 1) + " h";
      who.appendChild(el("span", "crew-sub", sub));
      li.appendChild(who);

      var ic = el("div", "crew-ic");
      var hasFish = r.fish && r.fish.length, hasSight = r.sightings && r.sightings.length;
      if (hasFish) ic.appendChild(iconRow(r.fish, m, "is-fish"));
      if (hasSight) ic.appendChild(iconRow(r.sightings, m, "is-sight"));
      if (r.tilt_points) {   /* TILT award: flying fish, always in view, for everyone */
        var tc = el("span", "crew-tiltchip");
        var ti = el("img", "crew-ico"); ti.src = "games/art/flying-fish.webp"; ti.alt = ""; ti.width = 40; ti.height = 20; ti.loading = "lazy";
        tc.appendChild(ti);
        tc.appendChild(el("b", "", "TILT +" + pts(r.tilt_points)));
        ic.appendChild(tc);
      }
      if (!hasFish && !hasSight && !r.tilt_points) ic.classList.add("is-empty");
      li.appendChild(ic);

      function stat(cls, label, val, zero) {
        var s = el("span", "crew-stat " + cls + (zero ? " is-zero" : ""));
        s.appendChild(el("b", "", val));
        s.appendChild(el("i", "", label));
        return s;
      }
      var stats = el("div", "crew-stats");
      stats.appendChild(stat("crew-s-miles", T("Miles"), dec1(r.nm), false));
      stats.appendChild(stat("crew-s-fish", T("Fish pts"), pts(r.fish_points), !r.fish_points));
      var seenStat = stat("crew-s-seen", T("Seen pts"), pts(r.sight_points), !r.sight_points);
      if (tilt) seenStat.appendChild(el("em", "crew-tilt", tilt));
      stats.appendChild(seenStat);
      li.appendChild(stats);
      var tot = el("span", "crew-total");
      tot.appendChild(el("b", "", dec1(r.total)));
      tot.appendChild(el("small", "", T("pts")));
      li.appendChild(tot);

      li.setAttribute("aria-label", T("{name}: rank {rank}, {total} points ({miles} miles, {fish} fish, {seen} seen)", {
        name: r.name, rank: r.rank, total: dec1(r.total), miles: dec1(r.nm), fish: pts(r.fish_points), seen: pts(r.sight_points) }));
      list.appendChild(li);
    });
    card.appendChild(list);

    /* --- not yet assigned (discreet) --- */
    var u = d.unassigned;
    if (u && (u.fish_n || u.sightings_n)) {
      var box = el("div", "crew-un");
      box.appendChild(el("span", "crew-un-k", T("Not yet assigned")));
      var ico = el("span", "crew-un-ic");
      if (u.fish_n) ico.appendChild(iconRow(u.fish, m, "is-fish"));
      if (u.sightings_n) ico.appendChild(iconRow(u.sightings, m, "is-sight"));
      box.appendChild(ico);
      var bits = [];
      if (u.fish_n) bits.push(T("{n} fish|{n} fish", { n: u.fish_n }));
      if (u.sightings_n) bits.push(T("{n} sighting|{n} sightings", { n: u.sightings_n }));
      box.appendChild(el("span", "crew-un-n", bits.join(" · ")));
      card.appendChild(box);
    }
    root.appendChild(card);

    root.appendChild(el("p", "crew-note", T("Points = miles on watch + fish caught + creatures seen. One mile is one point; rarer fish and sightings are worth more. Both people on a watch get its miles.")));
    if (sc.tilt_sightings_equivalent) {
      var tn = T("{tilt}: flying fish are always in view, so everyone gets the points of {k} flying-fish sightings.", { tilt: "TILT", k: sc.tilt_sightings_equivalent });
      if (tilt && sc.tilt_multiplier_from_label) {
        tn += " " + T("Sightings logged from {t} onward count ×{f}.", { t: DV.label(sc.tilt_multiplier_from_label), f: DV.num(Number(sc.tilt_multiplier), 1) });
      }
      root.appendChild(el("p", "crew-note", tn));
    }
    root.hidden = false;
  }

  function load() {
    return Promise.all([getJSON("crew/leaderboard.json"), getJSON("fish.json"), getJSON("sightings.json")])
      .then(function (r) { render(r[0], r[1], r[2]); });
  }
  DV.ready(function () { load(); setInterval(load, 15 * 60 * 1000); });
})();
