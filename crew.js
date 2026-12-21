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
    /* Each mini badge is a button: click/tap opens the matching full card in a floating
       popover (20 Dec 2026, Sebi: "When clicking the badges in the leaderboard, hover the
       corresponding card"). */
    var cell = el("button", "crew-badge");
    cell.type = "button";
    cell.setAttribute("data-card-id", id);
    cell.setAttribute("aria-haspopup", "dialog");
    cell.setAttribute("aria-expanded", "false");
    var img = el("img", "crew-ico");
    img.src = "games/art/" + id + ".webp";
    var nm = DV.sp(s);
    img.alt = ""; img.title = nm;
    cell.setAttribute("aria-label", nm + (caption ? " \u00b7 " + caption : ""));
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
  /* Add one badge per species to an existing icon container. Every badge is shown: the
     10-badge limit and the "+N" overflow pill were removed on 20 Dec 2026 at Sebi's request
     ("Please show all mini badges in the leaderboard"). Badges wrap onto as many lines as needed.
     Each badge is tagged with its kind (is-fish / is-sight) so the fish and sighting icon
     sizes survive when fish, sightings and the flying-fish badge share one container. */
  function appendIcons(row, list, m, cls) {
    (list || []).forEach(function (it) {
      var s = m[it.id] || { id: it.id, name: it.id };
      var cell = iconCell(it.id, s, String(it.n));
      if (cls) cell.classList.add(cls);
      row.appendChild(cell);
    });
  }

  /* --- Gryffindor Seamanship badge + in-page enlarge overlay --- */
  var gbPop = null, gbBtn = null, gbPinned = false, gbHideTimer = null;
  var GB_AWARD_UTC = "2026-12-09T14:20:00Z";
  function gryffindorCell() {
    var cell = el("span", "crew-badge is-gryffindor");
    var btn = el("button", "crew-gb-btn");
    btn.type = "button";
    btn.setAttribute("aria-label", T("Gryffindor Seamanship Award") + " \u00b7 " + T("Enlarge"));
    btn.setAttribute("aria-expanded", "false");
    var img = el("img", "crew-gb-ico");
    img.src = "games/art/gryffindor-seamanship.png";
    img.alt = T("Gryffindor Seamanship Award");
    img.width = 54; img.height = 54; img.decoding = "async";
    btn.appendChild(img);
    btn.addEventListener("pointerenter", function (e) {
      if (e.pointerType === "mouse") { clearTimeout(gbHideTimer); showGb(btn, false); }
    });
    btn.addEventListener("pointerleave", function (e) {
      if (e.pointerType === "mouse" && !gbPinned) gbHideTimer = setTimeout(hideGb, 120);
    });
    btn.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      clearTimeout(gbHideTimer);
      if (gbPop && !gbPop.hidden && gbPinned) { hideGb(); return; }
      showGb(btn, true);
    });
    cell.appendChild(btn);
    return cell;
  }
  function buildGb() {
    if (gbPop) return gbPop;
    var o = el("div", "crew-gbpop");
    o.hidden = true;
    o.setAttribute("role", "tooltip");
    var panel = el("div", "crew-gbpop-panel");
    var img = el("img", "crew-gbpop-img");
    img.src = "games/art/gryffindor-seamanship.png";
    img.alt = "";
    /* Text below the badge (17 Dec 2026, Sebi: "write Gryffindor Seamanship award. Date and why it was granted").
       Date and reason come from the award record: logbook post seed-gryffindor, 9 Dec 2026 14:20 UTC, and
       crew/awards.json reason "Successfully patched the mainsail". */
    var txt = el("div", "crew-gbpop-text");
    var title = el("p", "crew-gbpop-title", T("Gryffindor Seamanship Award"));
    var when = el("p", "crew-gbpop-date", DV.when(GB_AWARD_UTC, "full"));
    var why = el("p", "crew-gbpop-why", T("Successfully patched the mainsail"));
    txt.appendChild(title);
    txt.appendChild(when);
    txt.appendChild(why);
    panel.appendChild(img);
    panel.appendChild(txt);
    o.appendChild(panel);
    document.body.appendChild(o);
    gbPop = o;
    o.addEventListener("pointerenter", function (e) { if (e.pointerType === "mouse") clearTimeout(gbHideTimer); });
    o.addEventListener("pointerleave", function (e) { if (e.pointerType === "mouse" && !gbPinned) gbHideTimer = setTimeout(hideGb, 120); });
    o.addEventListener("click", function (e) { e.stopPropagation(); hideGb(); });
    document.addEventListener("click", function () { if (gbPop && !gbPop.hidden) hideGb(); });
    document.addEventListener("keydown", function (e) {
      if (gbPop && !gbPop.hidden && (e.key === "Escape" || e.key === "Esc")) { e.preventDefault(); hideGb(); }
    });
    window.addEventListener("resize", function () { if (gbPop && !gbPop.hidden && gbBtn) placeGb(gbBtn); });
    window.addEventListener("scroll", function () { if (gbPop && !gbPop.hidden && gbBtn) placeGb(gbBtn); }, { passive: true });
    return o;
  }
  /* Centred on the page, horizontally and vertically (17 Dec 2026, Sebi: "Make sure it open aligned
     centrally on the page"). Centring is done in CSS (fixed, left/top 50%, translate -50%/-50%). */
  function placeGb(btn) {
    gbPop.style.left = "";
    gbPop.style.top = "";
  }
  function showGb(btn, pin) {
    var o = buildGb();
    gbBtn = btn;
    gbPinned = !!pin;
    o.hidden = false;
    placeGb(btn);
    requestAnimationFrame(function () { o.classList.add("is-open"); });
    btn.setAttribute("aria-expanded", "true");
  }
  function hideGb() {
    if (!gbPop || gbPop.hidden) return;
    gbPop.hidden = true;
    gbPop.classList.remove("is-open");
    gbPinned = false;
    if (gbBtn) gbBtn.setAttribute("aria-expanded", "false");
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
    closeCp(false);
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
    var wr = d.wrath || null;
    var wrOn = !!(wr && wr.active && wr.current_target);
    var wrEsc = !!(wr && wr.escrow);
    var wrId = function (n) { return String(n || "").trim().toLowerCase().replace(/\s+/g, "-"); };

    /* --- Nettuno's Wrath status (21 Dec 2026). Public text never shows the rotation
       interval or the deduction formula (Sebi's instruction). --- */
    if (wrOn) {
      var wb = el("div", "crew-wrath");
      wb.setAttribute("role", "status");
      var wk = el("p", "crew-wrath-k");
      wk.appendChild(el("span", "crew-wrath-dot"));
      wk.appendChild(document.createTextNode(T(wrEsc ? "Nettuno's Wrath · Conditional truce" : "Nettuno's Wrath · Penalisation mode active")));
      wb.appendChild(wk);
      if (wrEsc) {
        wb.classList.add("is-escrow");
        wb.appendChild(el("p", "crew-wrath-t", T("Further penalties are paused until the Bahamas are sighted, so the crew can impress with their upcoming meals.")));
        var held = Number((wr.cumulative_penalties || {})[wr.current_target]) || Number(wr.credited_to_nettuno_pts) || 0;
        if (wr.current_target_name && held) {
          wb.appendChild(el("p", "crew-wrath-t", T("{name}'s {n} pts remain held in escrow by Nettuno Shoreside until all 6 votes are cast.", {
            name: wr.current_target_name, n: dec1(held) })));
        }
      } else {
        wb.appendChild(el("p", "crew-wrath-t", T("Penalised crew members are randomly selected until all 6 votes are cast for the Gualtiero Marchesi Galleycraft Award.")));
        if (wr.current_target_name) {
          var wc = el("p", "crew-wrath-c");
          wc.appendChild(document.createTextNode(T("Currently under penalisation:") + " "));
          wc.appendChild(el("b", "", wr.current_target_name));
          wb.appendChild(wc);
        }
      }
      card.appendChild(wb);
    }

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
      var isWrath = wrOn && !r.shore && wrId(r.name) === wr.current_target;
      var li = el("li", "crew-row" + (r.rank === 1 ? " is-lead" : "") + (isWrath ? " is-wrath" : ""));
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
      /* The lime award pill (e.g. Gryffindor Seamanship Award) was removed on 17 Dec 2026 at Sebi's request
         ("remove the yellow explanatory box from the leaderboard"). Award points still count in the totals. */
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
      /* Gryffindor Seamanship badge: first (leftmost) item in Andrea's loot row, 54 px. Hover (desktop) or tap
         (touch) shows it enlarged in an in-page floating overlay, never a separate page
         (added 17 Dec 2026, Sebi approved v3: "Put it as the first badge in her list", "Make sure the enlarge is a hover not a separate page"). */
      if (!r.shore && r.name === "Andrea" && (r.awards || []).some(function (a) { return a && a.id === "gryffindor-2026-12-09"; })) {
        loot.insertBefore(gryffindorCell(), loot.firstChild);
      }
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
      var wpen = Number(r.wrath_penalty) || 0;
      var wcred = r.shore ? (Number(r.wrath_credit) || 0) : 0;
      /* Nettuno's Wrath lines sit on their own full-width row under the name/total row,
         so on a 390 px phone the badge never runs over the total and the role line
         is never squeezed (Sebi, 21 Dec 2026). */
      if (isWrath || wpen || wcred) {
        li.classList.add("has-wrathline");
        var wl = el("div", "crew-wrath-line");
        if (isWrath) {
          var wchip = el("span", "crew-wrath-badge");
          wchip.appendChild(el("span", "crew-wrath-dot"));
          wchip.appendChild(document.createTextNode(T(wrEsc ? "Nettuno's Wrath · Points in escrow" : "Nettuno's Wrath · Penalisation mode")));
          wl.appendChild(wchip);
        }
        if (wpen) {
          var wp = el("span", "crew-wrath-pen");
          wp.appendChild(el("b", "", "\u2212" + dec1(Math.abs(wpen))));
          wp.appendChild(document.createTextNode(" " + T("pts") + " \u00b7 " + T(wrEsc ? "Held in escrow by Nettuno Shoreside" : "Nettuno's Wrath")));
          wl.appendChild(wp);
        }
        if (wcred) {
          li.classList.add("is-wrath-credit");
          var wcp = el("span", "crew-wrath-pen is-credit");
          wcp.appendChild(el("b", "", "+" + dec1(wcred)));
          wcp.appendChild(document.createTextNode(" " + T("pts") + " \u00b7 " + T(wrEsc ? "Held in escrow (Nettuno's Wrath)" : "Nettuno's Wrath")));
          wl.appendChild(wcp);
        }
        li.appendChild(wl);
      }

      li.setAttribute("aria-label", T("{name}: rank {rank}, {total} points ({miles} miles, {fish} fish, {seen} seen)", {
        name: r.name, rank: rk, total: dec1(r.total), miles: dec1(r.nm), fish: pts(r.fish_points), seen: pts(r.sight_points) })
        + (r.tilt_points ? ", " + T("{tilt} award +{n}", { tilt: "TILT", n: pts(r.tilt_points) }) : "")
        + (wpen ? ", " + "\u2212" + dec1(Math.abs(wpen)) + " " + T("pts") + " " + T("Nettuno's Wrath") : "")
        + (wcred ? ", +" + dec1(wcred) + " " + T("pts") + " " + T("Nettuno's Wrath") : "")
        + (isWrath ? ", " + T(wrEsc ? "Nettuno's Wrath · Points in escrow" : "Nettuno's Wrath · Penalisation mode") : "")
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

  /* --- Mini-badge card popover (20 Dec 2026, Sebi: "When clicking the badges in the
     leaderboard, hover the corresponding card"). Clicking a fish / Sea Watch / flying-fish
     (TILT) mini badge shows that species' full card from the Fishing or Sea Watch deck,
     cloned from the live DOM so art, names, counts, traits and the current language match.
     Desktop/tablet: anchored beside the badge, clamped inside the viewport, follows
     scroll/resize. Phone (<= 700 px): centred over a soft dim backdrop. Same badge again,
     outside tap, the x button or Escape closes it; another badge switches straight over. --- */
  var cpPop = null, cpPanel = null, cpBody = null, cpBack = null, cpBtn = null, cpBound = false;
  var CP_PHONE = "(max-width: 700px)";
  function isPhone() { return window.matchMedia && window.matchMedia(CP_PHONE).matches; }
  function srcOf(img) {
    var u = (img && img.getAttribute("src")) || "";
    return u.split("?")[0].split("/").pop().replace(/\.(webp|png|jpe?g|gif)$/i, "");
  }
  function findTile(id) {
    var grids = id === "flying-fish" ? ["#sea-watch-grid", "#fish-counter"] : ["#fish-counter", "#sea-watch-grid"];
    for (var g = 0; g < grids.length; g++) {
      var tiles = document.querySelectorAll(grids[g] + " .fish-tile");
      for (var i = 0; i < tiles.length; i++) {
        if (srcOf(tiles[i].querySelector("img.fish-art")) === id) return tiles[i];
      }
    }
    return null;
  }
  function buildCp() {
    if (cpPop) return cpPop;
    cpBack = el("div", "crew-cardpop-back");
    cpBack.hidden = true;
    cpPop = el("div", "crew-cardpop");
    cpPop.hidden = true;
    cpPop.setAttribute("role", "dialog");
    cpPop.setAttribute("aria-modal", "false");
    cpPanel = el("div", "crew-cardpop-panel");
    var x = el("button", "crew-cardpop-x", "\u00d7");
    x.type = "button";
    x.setAttribute("aria-label", T("Close"));
    x.addEventListener("click", function (e) { e.stopPropagation(); closeCp(true); });
    cpBody = el("div", "crew-cardpop-body");
    cpPanel.appendChild(x);
    cpPanel.appendChild(cpBody);
    cpPop.appendChild(cpPanel);
    document.body.appendChild(cpBack);
    document.body.appendChild(cpPop);
    /* Backdrop taps are handled by the document click listener below (outside tap closes,
       tap over another mini badge switches). */
    bindCp();
    return cpPop;
  }
  function bindCp() {
    if (!cpBound) {
      cpBound = true;
      document.addEventListener("click", function (e) {
        var b = e.target && e.target.closest ? e.target.closest("button.crew-badge[data-card-id]") : null;
        if (b && root.contains(b)) { onBadge(e, b); return; }
        if (!cpPop || cpPop.hidden) return;
        var onBack = cpBack && (e.target === cpBack || cpBack.contains(e.target));
        if (cpPop.contains(e.target) && !onBack) return;
        /* Phone backdrop (or the card itself covering a badge): a tap that lands on another
           mini badge switches straight to that badge's card. */
        if (cpBack && !cpBack.hidden && (onBack || cpPop.contains(e.target)) &&
            typeof e.clientX === "number" && (e.clientX || e.clientY)) {
          var pe1 = cpBack.style.pointerEvents, pe2 = cpPop.style.pointerEvents;
          cpBack.style.pointerEvents = "none"; cpPop.style.pointerEvents = "none";
          var under = document.elementFromPoint(e.clientX, e.clientY);
          cpBack.style.pointerEvents = pe1; cpPop.style.pointerEvents = pe2;
          var ub = under && under.closest ? under.closest("button.crew-badge[data-card-id]") : null;
          if (ub && root.contains(ub)) { onBadge(e, ub); return; }
        }
        closeCp(false);
      });
      document.addEventListener("keydown", function (e) {
        if (cpPop && !cpPop.hidden && (e.key === "Escape" || e.key === "Esc")) { e.preventDefault(); closeCp(true); }
      });
      window.addEventListener("resize", function () { if (cpPop && !cpPop.hidden) placeCp(); });
      window.addEventListener("scroll", function () { if (cpPop && !cpPop.hidden) placeCp(); }, { passive: true });
    }
  }
  function onBadge(e, b) {
    e.preventDefault();
    e.stopPropagation();
    buildCp();
    if (!cpPop.hidden && cpBtn === b) { closeCp(true); return; }
    if (typeof hideGb === "function") hideGb();
    openCp(b);
  }
  function openCp(b) {
    var id = b.getAttribute("data-card-id");
    var tile = findTile(id);
    cpBody.textContent = "";
    var node;
    if (tile) {
      node = tile.cloneNode(true);
      node.removeAttribute("id");
    } else {
      /* Deck card not on the page (data still loading): fall back to the badge art and name. */
      node = el("div", "fish-tile has-catch crew-cardpop-fallback");
      var im = el("img", "fish-art");
      im.src = "games/art/" + id + ".webp"; im.alt = "";
      node.appendChild(im);
      var row = el("div", "fish-row");
      var names = el("div", "fish-names");
      names.appendChild(el("p", "fish-name", (b.getAttribute("aria-label") || id).split(" \u00b7 ")[0]));
      row.appendChild(names);
      var cap = b.querySelector(".crew-badge-n");
      if (cap) row.appendChild(el("span", "fish-count", cap.textContent));
      node.appendChild(row);
    }
    Array.prototype.forEach.call(node.querySelectorAll("[id]"), function (n) { n.removeAttribute("id"); });
    Array.prototype.forEach.call(node.querySelectorAll("img"), function (n) { n.loading = "eager"; });
    var wrap = el("div", "fish crew-cardpop-card");
    var ul = el("div", "crew-cardpop-tile");
    ul.appendChild(node);
    wrap.appendChild(ul);
    cpBody.appendChild(wrap);
    cpPop.setAttribute("aria-label", (b.getAttribute("aria-label") || "").split(" \u00b7 ")[0]);
    if (cpBtn && cpBtn !== b) cpBtn.setAttribute("aria-expanded", "false");
    cpBtn = b;
    b.setAttribute("aria-expanded", "true");
    cpPop.hidden = false;
    cpPop.classList.toggle("is-phone", isPhone());
    cpBack.hidden = !isPhone();
    placeCp();
    cpPop.classList.remove("is-open");
    void cpPop.offsetWidth;
    cpPop.classList.add("is-open");
    requestAnimationFrame(function () { cpBack.classList.add("is-open"); });
  }
  function placeCp() {
    if (!cpPop || cpPop.hidden || !cpBtn) return;
    if (!document.contains(cpBtn)) { closeCp(false); return; }
    var phone = isPhone();
    cpPop.classList.toggle("is-phone", phone);
    cpBack.hidden = !phone;
    var m = 10;
    var vw = document.documentElement.clientWidth, vh = window.innerHeight;
    if (phone) {
      cpPop.style.left = ""; cpPop.style.top = "";
      return;
    }
    var r = cpBtn.getBoundingClientRect();
    /* Badge scrolled out of view: close rather than float over unrelated content. */
    if (r.bottom < 0 || r.top > vh) { closeCp(false); return; }
    var pw = cpPop.offsetWidth, ph = cpPop.offsetHeight;
    var left, top;
    var gap = 10;
    var below = r.bottom + gap, above = r.top - gap - ph;
    if (below + ph <= vh - m) { top = below; left = r.left + r.width / 2 - pw / 2; }
    else if (above >= m) { top = above; left = r.left + r.width / 2 - pw / 2; }
    else if (r.right + gap + pw <= vw - m) { left = r.right + gap; top = r.top + r.height / 2 - ph / 2; }
    else if (r.left - gap - pw >= m) { left = r.left - gap - pw; top = r.top + r.height / 2 - ph / 2; }
    else { top = Math.max(m, Math.min(below, vh - ph - m)); left = r.left + r.width / 2 - pw / 2; }
    left = Math.max(m, Math.min(left, vw - pw - m));
    top = Math.max(m, Math.min(top, vh - ph - m));
    cpPop.style.left = Math.round(left) + "px";
    cpPop.style.top = Math.round(top) + "px";
  }
  function closeCp(refocus) {
    if (!cpPop || cpPop.hidden) return;
    cpPop.hidden = true;
    cpPop.classList.remove("is-open");
    cpBack.hidden = true;
    cpBack.classList.remove("is-open");
    if (cpBtn) {
      cpBtn.setAttribute("aria-expanded", "false");
      if (refocus && document.contains(cpBtn)) { try { cpBtn.focus({ preventScroll: true }); } catch (err) { cpBtn.focus(); } }
    }
    cpBtn = null;
  }

  function load() {
    return Promise.all([getJSON("crew/leaderboard.json"), getJSON("fish.json"), getJSON("sightings.json")])
      .then(function (r) { render(r[0], r[1], r[2]); });
  }
  bindCp();
  DV.ready(function () { load(); setInterval(load, 15 * 60 * 1000); });
})();
