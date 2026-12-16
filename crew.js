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
  /* One icon per species, with the person's count (or "TILT") under it. */
  function iconCell(id, s, caption) {
    var cell = el("span", "crew-badge");
    var img = el("img", "crew-ico");
    img.src = "games/art/" + id + ".webp";
    var nm = DV.sp(s);
    img.alt = nm; img.title = nm;
    img.width = 36; img.height = 18; img.loading = "lazy";
    cell.appendChild(img);
    cell.appendChild(el("span", "crew-badge-n", caption));
    return cell;
  }
  function iconRow(list, m, cls) {
    var row = el("span", "crew-icons" + (cls ? " " + cls : ""));
    appendIcons(row, list, m, cls);
    return row;
  }
  /* Add one badge per species (max 10, then "+N") to an existing icon container.
     Each badge is tagged with its kind (is-fish / is-sight) so the fish and sighting icon
     sizes survive when fish, sightings and the flying-fish badge share one container. */
  function appendIcons(row, list, m, cls) {
    var shown = 0, MAX = 10;
    (list || []).forEach(function (it) {
      if (shown >= MAX) return;
      var s = m[it.id] || { id: it.id, name: it.id };
      var cell = iconCell(it.id, s, String(it.n));
      if (cls) cell.classList.add(cls);
      row.appendChild(cell);
      shown++;
    });
    if ((list || []).length > shown) row.appendChild(el("span", "crew-more", "+" + ((list || []).length - shown)));
  }

  /* Past-tense note once the ×2 watch bonus is over (bonusStatus "done"): e.g.
     "Andrea and Chris had their miles counted ×2 on their watch together, 03:30–05:00 UTC on 8 Dec (+10.8 each)."
     The window is UTC plus the visitor's local time (DV.whenRange). Returns null when the data is
     incomplete, so the existing "next watch together" wording is kept. Pending/active bonuses are unchanged. */
  function bonusDoneNote(nst, crew) {
    var x = nst.bonusExtraNm || {};
    var n = x[crew[0]];
    if (!nst.bonusStartUtc || !nst.bonusEndUtc || n == null) return null;
    var same = crew.every(function (c) { return x[c] != null && Math.abs(Number(x[c]) - Number(n)) < 0.05; });
    if (!same) return null;
    var s = DV.instant(nst.bonusStartUtc);
    if (!s) return null;
    /* DV.whenRange "clock" → "03:30–05:00 UTC · 04:30–06:00 CET"; the UTC day goes right after
       the UTC side, so: "03:30–05:00 UTC on 8 Dec · 04:30–06:00 CET". */
    var clock = String(DV.whenRange(nst.bonusStartUtc, nst.bonusEndUtc, "clock"));
    var day = s.getUTCDate() + " " + DV.mon(s.getUTCMonth());
    var parts = clock.split(" \u00b7 ");
    return T("{a} and {b} had their miles counted ×2 on their watch together, {utc} on {d}{loc} (+{n} each).", {
      a: crew[0], b: crew[1], utc: parts[0], d: day,
      loc: parts.length > 1 ? " \u00b7 " + parts.slice(1).join(" \u00b7 ") : "",
      n: DV.num(Number(n), 1) });
  }

  function render(d, fish, sights) {
    root.textContent = "";
    if (!d || !d.ranking || !d.ranking.length) { root.hidden = true; return; }
    var m = lookup(fish, sights);

    if (d.departure_utc && d.data_through_utc) {
      root.appendChild(el("p", "crew-asof", T("Miles since {a} · to {b}", {
        a: DV.when(d.departure_utc, "full"), b: DV.when(d.data_through_utc, "full") })));
    } else if (d.departure_label && d.data_through_label) {
      root.appendChild(el("p", "crew-asof", T("Miles since {a} · to {b}", {
        a: DV.rewriteTimes(d.departure_label, d.departure_utc), b: DV.rewriteTimes(d.data_through_label, d.data_through_utc) })));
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
        li.appendChild(el("p", "crew-now-when", (p.start && p.end) ? DV.whenRange(p.start, p.end, "clock") : DV.rewriteTimes(p.label || "")));
        var so = el("p", "crew-now-nm");
        so.appendChild(el("span", "hi", DV.units(Number(p.nm_so_far).toFixed(1) + " nm")));
        so.appendChild(document.createTextNode(" " + T("so far")));
        li.appendChild(so);
        people.appendChild(li);
      });
      now.appendChild(people);
      if (on.next && on.next.name) {
        now.appendChild(el("p", "crew-now-next", T("Next: {name} relieves {from} at {t}", {
          name: on.next.name, from: on.next.relieves || "", t: on.next.at ? DV.when(on.next.at, "clock") : DV.rewriteTimes(on.next.label || "") })));
      }
      card.appendChild(now);
    }

    /* --- ranking table --- */
    var head = el("div", "crew-hd");
    head.setAttribute("aria-hidden", "true");
    var sc = d.scoring || {};
    var tilt = Number(sc.tilt_multiplier) > 1
      ? "TILT \u00d7" + DV.num(Number(sc.tilt_multiplier), 1) : "";   /* TILT is not translated; number follows the page language */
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
      var rk = r.rank_label || String(r.rank);
      var li = el("li", "crew-row" + (r.rank === 1 ? " is-lead" : ""));
      li.appendChild(el("span", "crew-rk", rk));

      var who = el("div", "crew-who");
      var nm = el("span", "crew-name", r.name);
      if (onSet[r.name]) nm.appendChild(el("span", "crew-chip", T("On watch")));
      if (r.badge === "nostradamus") nm.appendChild(el("span", "crew-chip crew-nost", T("Nostradamus")));
      if (r.watch_bonus === "pending" || r.watch_bonus === "active") {
        nm.appendChild(el("span", "crew-chip crew-x2", T(r.watch_bonus === "active" ? "Nostradamus x2 now" : "Nostradamus x2 next round")));
      }
      who.appendChild(nm);
      var sub = r.shore
        ? roleLabel(d, r.role) + " · " + T("Nostradamus")
        : roleLabel(d, r.role) + " · " +
          T("{n} watch|{n} watches", { n: r.watches }) + " · " + DV.num(r.hours, 1) + " h";
      who.appendChild(el("span", "crew-sub", sub));
      /* Crew bonuses (crew/awards.json via leaderboard.json): e.g. Gryffindor Seamanship Award. */
      (r.awards || []).forEach(function (aw) {
        var bits = [];
        var hasFlat = aw.flat_points != null && Number(aw.flat_points) !== 0;
        if (hasFlat) {
          bits.push(aw.flat_revoked
            ? T("+{n} revoked (patch failed)", { n: pts(aw.flat_points) })
            : "+" + pts(aw.flat_points));
        }
        if (aw.miles_factor && Number(aw.miles_factor) !== 1 && aw.miles_end_utc) {
          bits.push(T("miles ×{f} until {t}", { f: DV.num(Number(aw.miles_factor), 1), t: DV.when(aw.miles_end_utc, "dayclock") }));
        }
        var line = el("span", "crew-award");
        line.appendChild(el("b", "crew-award-name", T(aw.name || "Award")));
        if (bits.length) line.appendChild(document.createTextNode(" " + bits.join(" · ")));
        who.appendChild(line);
      });
      li.appendChild(who);

      var ic = el("div", "crew-ic");
      var hasFish = r.fish && r.fish.length, hasSight = r.sightings && r.sightings.length;
      /* badge for everyone: flying fish are always in view. Caption is TILT only (not translated); no points. */
      /* One shared wrapping container for fish, sightings and the flying-fish badge, so the
         badges wrap one by one like a single row. Before (16 Dec 2026) each group was its own
         inline-flex box: once a person's sightings needed the full card width, that whole box
         dropped below the fish, leaving e.g. Ali's single mahi alone on the first line. */
      var loot = el("span", "crew-icons is-loot");
      var fly = m["flying-fish"] || { id: "flying-fish", name: "Flying fish", it: "Pesce volante" };
      var flyCell = iconCell("flying-fish", fly, "TILT");
      flyCell.classList.add("is-sight");
      if (hasFish) appendIcons(loot, r.fish, m, "is-fish");
      if (hasSight) appendIcons(loot, r.sightings, m, "is-sight");
      if (!r.shore) { loot.appendChild(flyCell); ic.appendChild(loot); }
      else ic.classList.add("is-empty");
      li.appendChild(ic);

      function stat(cls, label, val, zero) {
        var s = el("span", "crew-stat " + cls + (zero ? " is-zero" : ""));
        s.appendChild(el("b", "", val));
        s.appendChild(el("i", "", label));
        return s;
      }
      var stats = el("div", "crew-stats");
      var milesStat = stat("crew-s-miles", T("Miles"), dec1(r.nm), false);
      if (r.watch_bonus === "active") milesStat.appendChild(el("em", "crew-tilt", T("×2")));
      stats.appendChild(milesStat);
      stats.appendChild(stat("crew-s-fish", T("Fish pts"), pts(r.fish_points), !r.fish_points));
      var seenStat = stat("crew-s-seen", T("Seen pts"), pts(r.sight_points), !r.sight_points);
      if (tilt && !r.shore) seenStat.appendChild(el("em", "crew-tilt", tilt));
      stats.appendChild(seenStat);
      li.appendChild(stats);
      var tot = el("span", "crew-total");
      tot.appendChild(el("b", "", dec1(r.total)));
      tot.appendChild(el("small", "", T("pts")));
      li.appendChild(tot);

      li.setAttribute("aria-label", T("{name}: rank {rank}, {total} points ({miles} miles, {fish} fish, {seen} seen)", {
        name: r.name, rank: rk, total: dec1(r.total), miles: dec1(r.nm), fish: pts(r.fish_points), seen: pts(r.sight_points) })
        + (r.tilt_points ? ", " + T("{tilt} award +{n}", { tilt: "TILT", n: pts(r.tilt_points) }) : "")
        + (r.shore ? ", " + T("Nostradamus") : "")
        + (r.watch_bonus === "pending" ? ", " + T("Nostradamus x2 next round") : r.watch_bonus ? ", " + T("Nostradamus x2 now") : ""));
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
    if (d.nostradamus && d.nostradamus.active) {
      var nst = d.nostradamus;
      root.appendChild(el("p", "crew-note", T("{name} joined the board with the Nostradamus badge: its prediction of FREYA's position was close enough when she was found again. Its score is frozen, so the crew will overtake it as they keep watch.", {
        name: nst.name })));
      var crew = nst.bonusCrew || [];
      if (nst.bonusResolved && crew.length >= 2) {
        var doneNote = nst.bonusStatus === "done" ? bonusDoneNote(nst, crew) : null;
        root.appendChild(el("p", "crew-note", doneNote || T("{a} and {b} have their miles counted ×2 on their next watch together.", { a: crew[0], b: crew[1] })));
      }
    }
    if (tilt && sc.tilt_multiplier_from_label) {
      root.appendChild(el("p", "crew-note", T("Sightings logged from {t} onward count ×{f} ({tilt}).", {
        t: sc.tilt_multiplier_from ? DV.when(sc.tilt_multiplier_from, "full") : DV.rewriteTimes(sc.tilt_multiplier_from_label), f: DV.num(Number(sc.tilt_multiplier), 1), tilt: "TILT" })));
    }
    root.hidden = false;
  }

  function load() {
    return Promise.all([getJSON("crew/leaderboard.json"), getJSON("fish.json"), getJSON("sightings.json")])
      .then(function (r) { render(r[0], r[1], r[2]); });
  }
  DV.ready(function () { load(); setInterval(load, 15 * 60 * 1000); });
})();
