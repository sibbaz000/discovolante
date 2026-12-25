/* Distance milestones: renders milestones.json (computed by milestones.py from the
 * recorded track). The client never detects anything: it shows the banner for 24 h,
 * the timeline, rings on the map and ticks on the progress bar.
 * Test overrides (preview):
 *   ?milestone=zone-2|run1000|sail24|sail72|halfway|zone-3|dtg1000|sail7d|sail14d|speed10|speed11|speed11_5 ...
 *     one id, several comma-separated ids at once (?milestone=halfway,sail72 stacks two
 *     banners, one confetti), all (the whole list reached, spread over the passage) or none
 *   &ago=HOURS (default 2; try 30 to see it after the banner has expired)
 *   &engine=running  show the unreached "pure sailing" rows as "clock not started"
 *   &engine=off&offh=19  ...or as an engine-off streak of 19 h
 *   &open=1 opens the Milestones list on load
 *   &confetti=0 to silence the confetti, &t=ISO for the page clock (shared with theme.js)
 */
(function () {
  "use strict";
  var params = new URLSearchParams(location.search);
  var DEMO = params.get("milestone");
  var DEMO_IDS = (DEMO || "").split(",").map(function (x) { return x.trim(); }).filter(Boolean);
  var DEMO_ALL = DEMO_IDS.indexOf("all") >= 0;
  var DEMO_NONE = DEMO_IDS.length === 1 && DEMO_IDS[0] === "none";
  var ENGINE_OVR = params.get("engine");
  var OFFH = parseFloat(params.get("offh"));
  var AGO = parseFloat(params.get("ago"));
  if (!isFinite(AGO)) AGO = 2;
  var NO_CONFETTI = params.get("confetti") === "0";
  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var doc = null, ringLayer = null, lastBannerKey = "";

  var T = function (k, v) { return DV.t(k, v); };
  function $(id) { return document.getElementById(id); }
  function pad(n) { return String(n).padStart(2, "0"); }
  function nowDate() {
    try {
      var t = window.__dvThemeSun && window.__dvThemeSun.parseOverrideTime && window.__dvThemeSun.parseOverrideTime();
      if (t) return t;
    } catch (e) {}
    return new Date();
  }
  function fmtDate(d) { return d.getUTCDate() + " " + DV.mon(d.getUTCMonth()) + " " + d.getUTCFullYear(); }
  function fmtHM(d) { return pad(d.getUTCHours()) + ":" + pad(d.getUTCMinutes()); }
  function fmtUtc(d) { return fmtDate(d) + " " + fmtHM(d) + " UTC"; }
  function zoneLabel(off) { return off === 0 ? "UTC+0" : "UTC" + (off > 0 ? "+" : "") + off; }
  function shipHM(d, off) { return fmtHM(new Date(d.getTime() + (off || 0) * 3600000)); }
  function nm(n) { return DV.num(n); }
  // Milestone title in the page language (titles come from milestones.py in English).
  function title(it) {
    var s = it.title || "";
    if (DV.lang === "en") return s;
    var m = /^Entered nautical zone (UTC[+-]?\d+) \(([\d.]+)°W, ship stays on UTC\)$/.exec(s);
    if (m) return T("Entered nautical zone {z} ({w}°W, ship stays on UTC)", { z: m[1], w: DV.dec(m[2]) });
    m = /^New time zone · (UTC[+-]?\d+) \(([\d.]+)°W\)$/.exec(s);
    if (m) return T("Entered nautical zone {z} ({w}°W, ship stays on UTC)", { z: m[1], w: DV.dec(m[2]) });
    m = /^Top speed ([\d.]+) kn$/.exec(s);
    if (m) return T("Top speed {v} kn", { v: DV.dec(m[1]) });
    return T(s);
  }
  function iconEl(it, cls) {
    var set = window.__dvMsIcons || {};
    var key = it.kind === "speed" ? "speed10" : it.id;
    var e = document.createElement("span");
    e.className = "ms-ico " + (cls || "");
    e.setAttribute("aria-hidden", "true");
    if (key && set[key]) e.innerHTML = set[key];
    return e;
  }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function loadDoc() {
    var urls = ["milestones.json?t=" + Date.now()];
    function next(i) {
      if (i >= urls.length) return Promise.resolve(null);
      return fetch(urls[i], { cache: "no-store" }).then(function (r) {
        return r.ok ? r.json() : next(i + 1);
      }).catch(function () { return next(i + 1); });
    }
    return next(0).then(function (d) {
      if (d) return d;
      // later, once the live data.json carries it
      return fetch("data.json?t=" + Date.now(), { cache: "no-store" }).then(function (r) {
        return r.ok ? r.json() : null;
      }).then(function (j) { return j && j.milestones || null; }).catch(function () { return null; });
    });
  }

  // Apply the preview test override on a copy of the items.
  function resolveItems() {
    var now = nowDate();
    var items = (doc.items || []).map(function (i) { return Object.assign({}, i); });
    if (DEMO_IDS.length && !DEMO_NONE) {
      var demo = doc.demo || {};
      var dep = doc.departureUtc ? new Date(doc.departureUtc) : new Date(now.getTime() - 3 * 86400000);
      var picked = items.filter(function (it) { return (DEMO_ALL || DEMO_IDS.indexOf(it.id) >= 0) && demo[it.id]; })
        .sort(function (a, b) { return (demo[a.id].progressPct || 0) - (demo[b.id].progressPct || 0); });
      var newest = now.getTime() - AGO * 3600000;
      picked.forEach(function (it, idx) {
        var d = demo[it.id];
        it.reached = true;
        it.demo = true;
        var t;
        if (DEMO_ALL) {
          // spread over the passage, in route order; the newest one is AGO hours old
          var f = picked.length === 1 ? 1 : (idx + 1) / picked.length;
          t = dep.getTime() + (newest - dep.getTime()) * f;
        } else {
          // an explicit list is awarded at (almost) the same moment, the last one first
          t = newest - (picked.length - 1 - idx) * 25 * 60000;
        }
        it.utc = new Date(t).toISOString();
        it.lat = d.lat; it.lon = d.lon; it.positionText = d.positionText;
        it.runNm = d.runNm; it.dtgNm = d.dtgNm; it.shipOffsetHours = d.shipOffsetHours;
        it.progressPct = d.progressPct;
        if (d.sogKn != null) { it.sogKn = d.sogKn; it.peak = d.peak; }
        if (it.kind === "streak") it.streakStartUtc = new Date(t - it.thresholdHours * 3600000).toISOString();
      });
    } else if (DEMO_NONE) {
      items.forEach(function (it) { if (it.demo) it.reached = false; });
    }
    items.forEach(function (it) {
      if (it.kind === "streak" && !it.reached && ENGINE_OVR) {
        if (ENGINE_OVR === "running") {
          it.engineState = "running"; it.etaUtc = null; it.hoursLeft = null; it.offHours = null; it.offSinceUtc = null;
        } else if (ENGINE_OVR === "off") {
          var h = isFinite(OFFH) ? OFFH : 19;
          it.engineState = "off"; it.offHours = h;
          it.offSinceUtc = new Date(now.getTime() - h * 3600000).toISOString();
          it.etaUtc = new Date(now.getTime() + Math.max(0, it.thresholdHours - h) * 3600000).toISOString();
        }
      }
      it.when = it.utc ? new Date(it.utc) : (it.etaUtc ? new Date(it.etaUtc) : null);
    });
    return { items: items, now: now };
  }

  function dayNumber(d) {
    var dep = doc.departureUtc ? new Date(doc.departureUtc) : null;
    if (!dep || !d || d < dep) return null;
    return Math.max(1, Math.floor((d - dep) / 86400000) + 1);
  }
  // Banner / ring freshness: use detectedUtc when present so a retroactive
  // award announced today gets the normal 24 h window, rather than one that
  // already expired with the original crossing time.
  function awardedAt(it) {
    if (it.detectedUtc) {
      var d = new Date(it.detectedUtc);
      if (!isNaN(d.getTime())) return d;
    }
    return it.when || null;
  }

  function fmtHours(h) {
    var m = Math.round(h * 60), hh = Math.floor(m / 60), mm = m % 60;
    return hh + " h" + (hh < 24 && mm ? " " + pad(mm) + " min" : "");
  }
  function fmtKn(k) { return String(Number(k)); }
  function sinceText(it) {
    if (it.demo) return "";
    var st = it.streakStartUtc ? new Date(it.streakStartUtc) : (it.when ? new Date(it.when.getTime() - it.thresholdHours * 3600000) : null);
    return st ? T("Engine off since {t}.", { t: DV.when(st, "full") }) : "";
  }

  // Banner descriptions are shown in CAPS on ONE line (white-space: nowrap), so keep them short.
  function copy(it) {
    if (it.kind === "run") return [T("1,000 nm sailed."), T("1,000 nm since La Palma")];
    if (it.kind === "halfway") return [T("Halfway."), T("About {n} nm to go", { n: nm(it.dtgNm) })];
    if (it.kind === "dtg") return [T("1,000 nm to go."), T("1,000 nm to George Town")];
    if (it.id === "sail24") return [T("24 hours under sail."), T("One full day, no engine")];
    if (it.id === "sail72") return [T("72 hours under sail."), T("Three days, no engine")];
    if (it.id === "sail7d") return [T("A week under sail."), T("Seven days, no engine")];
    if (it.id === "sail14d") return [T("Two weeks under sail."), T("Fourteen days, no engine")];
    if (it.kind === "tropic") return [T("Tropic of Cancer."), T("Now in the tropics")];
    if (it.kind === "speed") return [T("{n} knots.", { n: DV.dec(fmtKn(it.thresholdKn)) }), T("Top speed so far: {v} kn", { v: DV.dec(Number(it.sogKn || it.thresholdKn).toFixed(1)) })];
    if (it.id === "zero-kills") return [T("Zero Kills — final destination reached."), T("Marina at Emerald Bay, Great Exuma")];
    if (it.kind === "manual" || it.id === "orcas-dodged") return [T("Orcas dodged in the Strait."), T("Westbound, no encounter")];
    if (it.kind === "furthest-land") return [T("Furthest point from land."), T("{n} nm to the nearest coast", { n: nm(Math.round(it.landDistNm || it.plannedLandDistNm || 0)) })];
    return [T("Nautical time zone {z}.", { z: it.zoneLabel || zoneLabel(it.zoneOffset) }), T("Ship\u2019s clock stays on UTC")];
  }

  function renderBanner(state) {
    var wrap = $("ms-banner");
    if (!wrap) return;
    var hours = doc.bannerHours || 24;
    var active = state.items.filter(function (it) {
      var start = awardedAt(it);
      return it.reached && start && (state.now - start) >= 0 && (state.now - start) < hours * 3600000;
    }).sort(function (a, b) { return awardedAt(b) - awardedAt(a); });      // all of them, newest first
    var key = active.map(function (i) { return i.id + (i.demo ? ":d" : ""); }).join("|");
    if (key === lastBannerKey) return;
    lastBannerKey = key;
    wrap.textContent = "";
    if (!active.length) { wrap.hidden = true; return; }
    active.forEach(function (it) {
      var c = copy(it);
      var b = el("button", "ms-banner");
      b.type = "button";
      b.setAttribute("data-id", it.id);
      b.setAttribute("aria-label", T("Open the milestones list at {x}", { x: String(c[0] || title(it) || T("this milestone")).replace(/\.$/, "") }));
      b.appendChild(iconEl(it, "ms-ico-banner"));
      b.appendChild(el("span", "ms-title", c[0]));
      b.appendChild(el("span", "ms-sub", c[1]));
      wrap.appendChild(b);
    });
    wrap.hidden = false;
    bindBannerClicks();
    celebrate(active, wrap);
  }

  function prefersReduce() {
    return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function openListAndScroll(id) {
    var sec = $("milestones");
    if (!sec) return;
    sec.hidden = false;
    setOpen(true);
    // Scroll so the "Milestones" title sits just below the sticky header,
    // not as far as the clicked row (that was a little too much).
    var heading = sec.querySelector(".ms-h") || $("ms-toggle") || sec;
    var row = id ? $("ms-item-" + id) : null;
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        try {
          heading.scrollIntoView({ behavior: prefersReduce() ? "auto" : "smooth", block: "start" });
        } catch (e) {
          heading.scrollIntoView(true);
        }
        if (!row) return;
        Array.prototype.forEach.call(document.querySelectorAll(".ms-row.is-target"), function (r) {
          r.classList.remove("is-target");
        });
        row.classList.add("is-target");
        window.setTimeout(function () { row.classList.remove("is-target"); }, 2200);
      });
    });
  }

  var bannerClicksBound = false;
  function bindBannerClicks() {
    var wrap = $("ms-banner");
    if (!wrap || bannerClicksBound) return;
    bannerClicksBound = true;
    // Delegation: banners are rebuilt when the set changes, and render()
    // runs every 15 minutes. The wrap itself stays.
    wrap.addEventListener("click", function (ev) {
      var b = ev.target.closest ? ev.target.closest(".ms-banner") : null;
      if (!b || !wrap.contains(b)) return;
      openListAndScroll(b.getAttribute("data-id"));
    });
  }

  var listOpen = params.get("open") === "1";
  var toggleBound = false;

  function buildRow(it) {
    var li = el("li", "ms-row" + (it.reached ? " is-reached" : ""));
    if (it.id) li.id = "ms-item-" + it.id;
    var icoCell = el("div", "ms-ico-cell");
    icoCell.appendChild(iconEl(it, "ms-ico-row"));
    var breakCount = it.reached && it.breakCount > 1 ? it.breakCount : 0;
    if (breakCount) {
      var dots = el("span", "ms-breaks");
      var label = T("Reached {n} times", { n: breakCount });
      dots.setAttribute("aria-label", label);
      dots.title = label;
      // one dot per extra break; the badge itself is the first time
      // one dot per extra break; the badge itself is the first time.
      // Each dot carries its own time (UTC plus the visitor's local time) as a tooltip (14 Dec 2026).
      var extraBreaks = (it.breaks || []).slice(1);
      for (var d = 0; d < breakCount - 1; d++) {
        var dot = el("span", "ms-break-dot");
        var br = extraBreaks[d];
        if (br && br.utc) {
          var tip = (it.kind === "run" && br.runNm != null ? nm(Math.round(br.runNm)) + " nm · " : "") + DV.when(br.utc, "full");
          dot.title = tip;
          dot.setAttribute("aria-label", tip);
        }
        dots.appendChild(dot);
      }
      icoCell.appendChild(dots);
    }
    li.appendChild(icoCell);
    var main = el("div", "ms-main");
    var nameText = title(it);
    // 1,000 nm sailed repeats every further 1,000 nm (14 Dec 2026): "1,000 nm sailed · 2,000 nm on 13 Dec"
    if (it.reached && it.kind === "run" && it.breaks && it.breaks.length > 1) {
      it.breaks.slice(1).forEach(function (br) {
        if (!br || !br.utc || br.runNm == null) return;
        var bd = new Date(br.utc);
        if (isNaN(bd.getTime())) return;
        nameText += " · " + T("{n} nm on {d}", { n: nm(Math.round(br.runNm)), d: bd.getUTCDate() + " " + DV.mon(bd.getUTCMonth()) });
      });
    }
    main.appendChild(el("p", "ms-name", nameText));
    var meta = [];
    var when = el("div", "ms-when");
    var bar = null;
    if (it.reached) {
      var day = dayNumber(it.when);
      meta = [it.kind === "speed" && it.sogKn != null ? T("{v} kn over ground", { v: DV.dec(Number(it.sogKn).toFixed(1)) }) : null,
        it.kind === "furthest-land" && it.landDistNm != null ? T("{n} nm to the nearest land", { n: nm(Math.round(it.landDistNm)) }) : null,
        day ? T("Day {n}", { n: day }) : null, it.dtgNm != null ? T("{n} nm to go", { n: nm(it.dtgNm) }) : null];
      when.appendChild(el("span", "ms-chip", T("Reached")));
      when.appendChild(el("span", "", DV.when(it.when, "full")));
      if (it.retroactive) when.appendChild(el("span", "ms-when-sub", T("Awarded retroactively")));
    } else if (it.kind === "streak") {
      var running = it.engineState === "running", unknown = it.engineState === "unknown";
      var thr = it.thresholdHours, off = it.offHours;
      if (running) {
        meta = [T("Engine running") + " \u00b7 " + T("clock not started")];
        when.appendChild(el("span", "", T("Clock not started")));
        when.appendChild(el("span", "ms-when-sub", T("needs {h} with the engine off", { h: fmtHours(thr) })));
      } else if (unknown || off == null) {
        meta = [T("Engine data unavailable") + " \u00b7 " + T("clock not started")];
        when.appendChild(el("span", "ms-when-sub", T("no engine signal right now")));
      } else {
        meta = [T("Engine off for {a} of {b}", { a: fmtHours(off), b: fmtHours(thr) }) + (it.offSinceUtc ? " \u00b7 " + T("since {t}", { t: DV.when(it.offSinceUtc, "full") }) : "")];
        when.appendChild(el("span", "", T("Projected {d}", { d: fmtDate(it.when) })));
        when.appendChild(el("span", "ms-when-sub", T("about {t}, if the engine stays off", { t: DV.when(it.when, "clock") })));
        bar = el("span", "ms-streak");
        var fill = el("i"); fill.style.width = Math.max(1, Math.min(100, off / thr * 100)) + "%";
        bar.appendChild(fill);
        bar.setAttribute("role", "img");
        bar.setAttribute("aria-label", T("Engine off for {a} of {b}", { a: fmtHours(off), b: fmtHours(thr) }));
      }
    } else if (it.kind === "speed") {
      meta = [T("Next top-speed target") + (it.bestKn ? " \u00b7 " + T("best fix so far {v} kn", { v: DV.dec(Number(it.bestKn).toFixed(1)) }) : "")];
      when.appendChild(el("span", "", T("No ETA")));
      when.appendChild(el("span", "ms-when-sub", T("first recorded {n} kn fix counts", { n: DV.dec(fmtKn(it.thresholdKn)) })));
    } else {
      meta = [it.toGoNm != null ? T("{n} nm to go", { n: nm(it.toGoNm) }) : null,
        it.kind === "furthest-land" && it.plannedPositionText ? T("planned route: about {p}", { p: it.plannedPositionText }) : null];
      if (it.when) {
        var r = new Date(Math.round(it.when.getTime() / 3600000) * 3600000);
        when.appendChild(el("span", "", T("ETA about {d}", { d: fmtDate(r) })));
        when.appendChild(el("span", "ms-when-sub", T("around {t}", { t: DV.when(r, "clock") })));
      } else {
        when.appendChild(el("span", "ms-when-sub", T("ETA not available yet")));
      }
    }
    main.appendChild(el("p", "ms-meta", meta.filter(Boolean).join(" \u00b7 ")));
    if (bar) main.appendChild(bar);
    li.appendChild(main);
    li.appendChild(when);
    return li;
  }

  function setOpen(open) {
    listOpen = open;
    var btn = $("ms-toggle"), panel = $("ms-panel");
    if (!btn || !panel) return;
    btn.setAttribute("aria-expanded", open ? "true" : "false");
    panel.hidden = !open;
  }

  function renderList(state) {
    var sec = $("milestones"), ol = $("ms-list");
    if (!sec || !ol) return;
    var items = state.items.slice();
    var reached = items.filter(function (i) { return i.reached; }).sort(function (a, b) { return a.when - b.when; });
    var upcoming = items.filter(function (i) { return !i.reached; }).sort(function (a, b) {
      return (a.when ? a.when.getTime() : 9e15) - (b.when ? b.when.getTime() : 9e15);
    });
    ol.textContent = "";
    reached.concat(upcoming).forEach(function (it) { ol.appendChild(buildRow(it)); });
    if (!toggleBound) {
      toggleBound = true;
      $("ms-toggle").addEventListener("click", function () { setOpen(!listOpen); });
    }
    setOpen(listOpen);
    // the speed ladder is open-ended: count the fixed milestones plus the speed awards reached (not the next target)
    var total = items.filter(function (i) { return !(i.kind === "speed" && !i.reached); }).length;
    var btn = $("ms-toggle");
    if (btn) btn.setAttribute("aria-label", T("Milestones, {a} of {b} reached", { a: reached.length, b: total }));
    var note = $("ms-note");
    if (note) {
      note.textContent = (state.items.some(function (i) { return i.demo; }) ? T("Preview: milestones marked reached are a test override, positions are on the planned route. ") : "") +
        T("ETAs use her recent average speed and will move. The ship\u2019s clock stays on UTC for the crossing. Nautical time-zone meridians (standard zones, every 15\u00b0 from Greenwich: UTC-2 from 22.5\u00b0W, UTC-3 from 37.5\u00b0W, UTC-4 from 52.5\u00b0W, UTC-5 from 67.5\u00b0W) are marked, but the clocks on board do not change. ") +
        T("Pure-sailing streaks need a continuous engine-off period from the engine logger (Signal K and Victron), cross-checked against the captain\u2019s engine-hour reports. After a full charge, alternator float can look like the engine is off, so a streak is only awarded when both the logger and the hour counter agree. The clock starts again whenever the engine runs. ") +
        T("Top speed is the first recorded fix at each target, then the target rises (10, 11, 11.5, 12 kn ...).");
    }
    sec.hidden = false;
  }

  function renderTicks(state) {
    var track = document.querySelector("#progress .track");
    if (!track) return;
    Array.prototype.forEach.call(track.querySelectorAll(".ms-tick"), function (t) { t.remove(); });
    var TICK_IDS = { "tropic-cancer": 1, "run1000": 1, halfway: 1, dtg1000: 1 };
    state.items.forEach(function (it) {
      // every listed nautical zone (zone-1, zone-2, ... as the rolling list adds them) gets a tick
      if (!(TICK_IDS[it.id] || it.kind === "zone") || it.progressPct == null) return;
      var t = el("span", "ms-tick" + (it.reached ? " is-reached" : ""));
      t.style.left = it.progressPct + "%";
      t.title = title(it) + (it.reached ? " \u00b7 " + T("reached {t}", { t: DV.when(it.when, "full") }) : "");
      track.appendChild(t);
    });
  }

  function renderRings(state, tries) {
    var m = (typeof map !== "undefined") ? map : null;
    if (!m || !window.L || !m.addLayer) {
      if ((tries || 0) < 40) setTimeout(function () { renderRings(state, (tries || 0) + 1); }, 400);
      return;
    }
    if (ringLayer) { try { m.removeLayer(ringLayer); } catch (e) {} }
    ringLayer = L.layerGroup().addTo(m);
    var hours = doc.bannerHours || 24;
    state.items.forEach(function (it) {
      if (!it.reached || it.lat == null) return;
      var fresh = awardedAt(it) && (state.now - awardedAt(it)) < hours * 3600000;
      var icon = L.divIcon({ className: "", iconSize: [18, 18], iconAnchor: [9, 9],
        html: '<div class="ms-ring' + (fresh ? " is-new" : "") + '"><b></b><i></i></div>' });
      L.marker([it.lat, it.lon], { icon: icon, zIndexOffset: 300, keyboard: false })
        .bindPopup(title(it) + " \u00b7 " + DV.when(it.when, "full")).addTo(ringLayer);
      // 25 Dec 2026 (Sebi asked): each further 1,000 nm sailed (2,000, 3,000, 4,000 nm ...)
      // gets its own dot on the map, like the tally dots in the Milestones list.
      if (it.kind === "run" && Array.isArray(it.breaks)) {
        it.breaks.slice(1).forEach(function (br) {
          if (!br || br.lat == null || br.lon == null) return;
          var bFresh = br.detectedUtc && (state.now - new Date(br.detectedUtc)) < hours * 3600000;
          var bIcon = L.divIcon({ className: "", iconSize: [18, 18], iconAnchor: [9, 9],
            html: '<div class="ms-ring' + (bFresh ? " is-new" : "") + '"><b></b><i></i></div>' });
          var bTitle = (br.runNm != null ? nm(Math.round(br.runNm)) + " nm" : title(it)) + (br.utc ? " \u00b7 " + DV.when(br.utc, "full") : "");
          L.marker([br.lat, br.lon], { icon: bIcon, zIndexOffset: 300, keyboard: false })
            .bindPopup(bTitle).addTo(ringLayer);
        });
      }
    });
  }

  // ---- celebration: small confetti, once per milestone per visitor ----
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function seenSet() {
    try { return JSON.parse(localStorage.getItem("dv-ms-seen") || "[]"); } catch (e) { return []; }
  }
  function celebrate(active, wrap) {
    if (reduce || NO_CONFETTI) return;
    var seen = seenSet();
    var fresh = active.filter(function (i) { return i.demo || seen.indexOf(i.id) < 0; });
    if (!fresh.length) return;        // one confetti for the whole set of banners
    if (!active.some(function (i) { return i.demo; })) {
      try { localStorage.setItem("dv-ms-seen", JSON.stringify(seen.concat(fresh.map(function (i) { return i.id; })))); } catch (e) {}
    }
    var r = wrap.getBoundingClientRect();
    confetti(r.left + r.width / 2, Math.max(70, r.top + 24), Math.min(r.width, 720));
  }
  function confetti(cx, cy, spread) {
    var old = $("ms-confetti"); if (old) old.remove();
    var cv = document.createElement("canvas");
    cv.id = "ms-confetti"; cv.setAttribute("aria-hidden", "true");
    var dpr = window.devicePixelRatio || 1;
    cv.width = window.innerWidth * dpr; cv.height = window.innerHeight * dpr;
    document.body.appendChild(cv);
    var ctx = cv.getContext("2d"); ctx.scale(dpr, dpr);
    // turquoise, fluo lime, white, navy, plus a brighter blue so the blue never vanishes on the dark theme
    var dark = document.documentElement.classList.contains("theme-dark");
    var cols = [["#2EC4B6", "#1A243F"], ["#E8FF00", "#1A243F"], ["#F3F1EC", "#1A243F"], ["#FFFFFF", "#1A243F"],
      [dark ? "#4C8DFF" : "#1A243F", dark ? "#F3F1EC" : "#1A243F"], ["#2EC4B6", "#2EC4B6"], ["#E8FF00", "#E8FF00"],
      ["#2F6BFF", "#1A243F"]];
    var parts = [];
    for (var i = 0; i < 90; i++) {
      var c = cols[i % cols.length];
      parts.push({
        x: cx + (Math.random() - 0.5) * spread * 0.6, y: cy,
        vx: (Math.random() - 0.5) * 8, vy: -3 - Math.random() * 6.5,
        w: 5 + Math.random() * 6, h: 3 + Math.random() * 4, rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 0.3,
        fill: c[0], stroke: c[1]
      });
    }
    var t0 = performance.now(), DUR = 10000;
    (function frame(t) {
      var k = (t - t0) / DUR;
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      if (k >= 1) { cv.remove(); return; }
      var alpha = k < 0.75 ? 1 : 1 - (k - 0.75) / 0.25;
      parts.forEach(function (p) {
        p.vy += 0.1; p.vx *= 0.993; p.x += p.vx; p.y += p.vy; p.rot += p.vr;
        ctx.save(); ctx.globalAlpha = alpha; ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.fillStyle = p.fill; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.lineWidth = 1; ctx.strokeStyle = p.stroke; ctx.strokeRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      });
      requestAnimationFrame(frame);
    })(t0);
  }

  function render() {
    if (!doc) return;
    var state = resolveItems();
    renderBanner(state);
    renderList(state);
    renderTicks(state);
    renderRings(state, 0);
  }

  function boot() {
    loadDoc().then(function (d) { doc = d; render(); });
    setInterval(function () {
      if (document.hidden) return;
      loadDoc().then(function (d) { if (d) { doc = d; lastBannerKey = lastBannerKey; render(); } });
    }, 15 * 60 * 1000);
    document.addEventListener("visibilitychange", function () { if (!document.hidden && doc) render(); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
  window.__dvMilestones = { render: render, state: function () { return resolveItems(); } };
})();
