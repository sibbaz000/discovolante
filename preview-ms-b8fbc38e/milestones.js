/* Distance milestones: renders milestones.json (computed by milestones.py from the
 * recorded track). The client never detects anything: it shows the banner for 24 h,
 * the timeline, rings on the map and ticks on the progress bar.
 * Test overrides (preview):
 *   ?milestone=zone-1|run1000|sail72|halfway|zone-3|dtg1000|sail7d|sail14d|speed10|speed11|speed11_5 ...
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

  function $(id) { return document.getElementById(id); }
  function pad(n) { return String(n).padStart(2, "0"); }
  function nowDate() {
    try {
      var t = window.__dvThemeSun && window.__dvThemeSun.parseOverrideTime && window.__dvThemeSun.parseOverrideTime();
      if (t) return t;
    } catch (e) {}
    return new Date();
  }
  function fmtDate(d) { return d.getUTCDate() + " " + MONTHS[d.getUTCMonth()] + " " + d.getUTCFullYear(); }
  function fmtHM(d) { return pad(d.getUTCHours()) + ":" + pad(d.getUTCMinutes()); }
  function fmtUtc(d) { return fmtDate(d) + " " + fmtHM(d) + " UTC"; }
  function zoneLabel(off) { return off === 0 ? "UTC+0" : "UTC" + (off > 0 ? "+" : "") + off; }
  function shipHM(d, off) { return fmtHM(new Date(d.getTime() + (off || 0) * 3600000)); }
  function nm(n) { return Number(n).toLocaleString("en-GB"); }
  var ICON_KEY = { zone: "zone", run: "run", halfway: "halfway", dtg: "dtg", speed: "speed" };
  function iconEl(it, cls) {
    var set = window.__dvMsIcons || {};
    var key = it.kind === "streak" ? it.id : ICON_KEY[it.kind];
    var e = document.createElement("span");
    e.className = "ms-ico " + (cls || "");
    e.setAttribute("aria-hidden", "true");
    if (key && set[key]) e.innerHTML = set[key];     // static, generated SVG (make_icons.py)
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
    return dep ? Math.max(1, Math.floor((d - dep) / 86400000) + 1) : null;
  }

  function fmtHours(h) {
    var m = Math.round(h * 60), hh = Math.floor(m / 60), mm = m % 60;
    return hh + " h" + (hh < 24 && mm ? " " + pad(mm) + " min" : "");
  }
  function fmtKn(k) { return String(Number(k)); }
  function sinceText(it) {
    if (it.demo) return "";
    var st = it.streakStartUtc ? new Date(it.streakStartUtc) : (it.when ? new Date(it.when.getTime() - it.thresholdHours * 3600000) : null);
    return st ? "Engine off since " + fmtUtc(st) + "." : "";
  }

  function copy(it) {
    if (it.kind === "run") return ["1,000 nm sailed.", "A thousand nautical miles since leaving Santa Cruz de La Palma."];
    if (it.kind === "halfway") return ["Halfway.", "About " + nm(it.dtgNm) + " nm still to go to George Town."];
    if (it.kind === "dtg") return ["1,000 nm to go.", "The last thousand miles to George Town."];
    if (it.id === "sail72") return ["72 hours under sail.", "Three days of pure sailing, no engine. " + sinceText(it)];
    if (it.id === "sail7d") return ["A week under sail.", "Seven days of pure sailing, no engine. " + sinceText(it)];
    if (it.id === "sail14d") return ["Two weeks under sail.", "Fourteen days of pure sailing, no engine. " + sinceText(it)];
    if (it.kind === "speed") return [fmtKn(it.thresholdKn) + " knots.", "Top speed so far: " + Number(it.sogKn || it.thresholdKn).toFixed(1) + " kn over the ground" +
      (it.peak === "single-fix" ? ", at the peak of a surge." : ".")];
    var n = Math.abs(it.zoneOffset || 0);
    return ["New time zone.", "Ship\u2019s time is now " + (it.zoneLabel || zoneLabel(it.zoneOffset)) + ", " +
      (n === 1 ? "one hour" : n + " hours") + " behind UTC."];
  }

  function renderBanner(state) {
    var wrap = $("ms-banner");
    if (!wrap) return;
    var hours = doc.bannerHours || 24;
    var active = state.items.filter(function (it) {
      return it.reached && it.when && (state.now - it.when) >= 0 && (state.now - it.when) < hours * 3600000;
    }).sort(function (a, b) { return b.when - a.when; });      // all of them, newest first
    var key = active.map(function (i) { return i.id + (i.demo ? ":d" : ""); }).join("|");
    if (key === lastBannerKey) return;
    lastBannerKey = key;
    wrap.textContent = "";
    if (!active.length) { wrap.hidden = true; return; }
    active.forEach(function (it) {
      var c = copy(it);
      var b = el("div", "ms-banner");
      b.appendChild(iconEl(it, "ms-ico-banner"));
      var head = el("div", "ms-b-head");
      head.appendChild(el("p", "label", it.demo ? "Preview" : "Milestone"));
      head.appendChild(el("p", "label", "Reached " + fmtUtc(it.when)));
      b.appendChild(head);
      b.appendChild(el("h2", "ms-title", c[0]));
      b.appendChild(el("p", "ms-sub", c[1]));
      var day = dayNumber(it.when);
      b.appendChild(el("p", "ms-pos", [it.positionText, day ? "Day " + day : null,
        "ship\u2019s time " + shipHM(it.when, it.shipOffsetHours) + " (" + zoneLabel(it.shipOffsetHours || 0) + ")"]
        .filter(Boolean).join(" \u00b7 ")));
      wrap.appendChild(b);
    });
    wrap.hidden = false;
    celebrate(active, wrap);
  }

  var listOpen = params.get("open") === "1";
  var toggleBound = false;

  function buildRow(it) {
    var li = el("li", "ms-row" + (it.reached ? " is-reached" : ""));
    li.appendChild(iconEl(it, "ms-ico-row"));
    var main = el("div", "ms-main");
    main.appendChild(el("p", "ms-name", it.title));
    var meta = [];
    var when = el("div", "ms-when");
    var bar = null;
    if (it.reached) {
      var day = dayNumber(it.when);
      meta = [it.kind === "speed" && it.sogKn != null ? Number(it.sogKn).toFixed(1) + " kn over ground" : null,
        it.positionText, day ? "Day " + day : null, it.dtgNm != null ? nm(it.dtgNm) + " nm to go" : null];
      when.appendChild(el("span", "ms-chip", "Reached"));
      when.appendChild(el("span", "", fmtUtc(it.when)));
      when.appendChild(el("span", "ms-when-sub", shipHM(it.when, it.shipOffsetHours) + " ship\u2019s time (" + zoneLabel(it.shipOffsetHours || 0) + ")"));
    } else if (it.kind === "streak") {
      var running = it.engineState === "running", unknown = it.engineState === "unknown";
      var thr = it.thresholdHours, off = it.offHours;
      if (running) {
        meta = ["Engine running \u00b7 clock not started"];
        when.appendChild(el("span", "", "Clock not started"));
        when.appendChild(el("span", "ms-when-sub", "needs " + fmtHours(thr) + " with the engine off"));
      } else if (unknown || off == null) {
        meta = ["Engine data unavailable \u00b7 clock not started"];
        when.appendChild(el("span", "ms-when-sub", "no engine signal right now"));
      } else {
        meta = ["Engine off for " + fmtHours(off) + " of " + fmtHours(thr) + (it.offSinceUtc ? " \u00b7 since " + fmtUtc(new Date(it.offSinceUtc)) : "")];
        when.appendChild(el("span", "", "Projected " + fmtDate(it.when)));
        when.appendChild(el("span", "ms-when-sub", "about " + fmtHM(it.when) + " UTC, if the engine stays off"));
        bar = el("span", "ms-streak");
        var fill = el("i"); fill.style.width = Math.max(1, Math.min(100, off / thr * 100)) + "%";
        bar.appendChild(fill);
        bar.setAttribute("role", "img");
        bar.setAttribute("aria-label", "Engine off for " + fmtHours(off) + " of " + fmtHours(thr));
      }
    } else if (it.kind === "speed") {
      meta = ["Next top-speed target" + (it.bestKn ? " \u00b7 best fix so far " + Number(it.bestKn).toFixed(1) + " kn" : "")];
      when.appendChild(el("span", "", "No ETA"));
      when.appendChild(el("span", "ms-when-sub", "first recorded " + fmtKn(it.thresholdKn) + " kn fix counts"));
    } else {
      meta = [it.plannedPositionText ? "Planned near " + it.plannedPositionText : null,
        it.toGoNm != null ? nm(it.toGoNm) + " nm to go" : null];
      if (it.when) {
        var r = new Date(Math.round(it.when.getTime() / 3600000) * 3600000);
        when.appendChild(el("span", "", "ETA about " + fmtDate(r)));
        when.appendChild(el("span", "ms-when-sub", "around " + fmtHM(r) + " UTC"));
      } else {
        when.appendChild(el("span", "ms-when-sub", "ETA not available yet"));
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
    $("ms-count").textContent = reached.length + " of " + total;
    var note = $("ms-note");
    if (note) {
      note.textContent = (state.items.some(function (i) { return i.demo; }) ? "Preview: milestones marked reached are a test override, positions are on the planned route. " : "") +
        "ETAs use her recent average speed and will move. Time zones follow ship\u2019s time, one hour per 15\u00b0 of longitude west. " +
        "Pure-sailing streaks count from the last time the engine was seen running (read from the house battery voltage: the alternator shows up as a charge above 27 V) and start again whenever it runs. " +
        "Top speed is the first recorded fix at each target, then the target rises (10, 11, 11.5, 12 kn ...).";
    }
    sec.hidden = false;
  }

  function renderTicks(state) {
    var track = document.querySelector("#progress .track");
    if (!track) return;
    Array.prototype.forEach.call(track.querySelectorAll(".ms-tick"), function (t) { t.remove(); });
    state.items.forEach(function (it) {
      if (it.progressPct == null) return;
      var t = el("span", "ms-tick" + (it.reached ? " is-reached" : ""));
      t.style.left = it.progressPct + "%";
      t.title = it.title + (it.reached ? " \u00b7 reached " + fmtUtc(it.when) : "");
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
      var fresh = it.when && (state.now - it.when) < hours * 3600000;
      var icon = L.divIcon({ className: "", iconSize: [18, 18], iconAnchor: [9, 9],
        html: '<div class="ms-ring' + (fresh ? " is-new" : "") + '"><b></b><i></i></div>' });
      L.marker([it.lat, it.lon], { icon: icon, zIndexOffset: 300, keyboard: false })
        .bindPopup(it.title + " \u00b7 " + fmtUtc(it.when)).addTo(ringLayer);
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
    var t0 = performance.now(), DUR = 5000;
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
