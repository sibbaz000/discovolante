/* Theme controller for the dark-mode preview.
 * Default: follow sunrise/sunset at the boat (data.json lat/lon), NOAA solar
 * algorithm, computed in the browser. Dark from sunset to the next sunrise.
 * Manual Light / Dark overrides this and is stored in localStorage; Auto
 * (boat sun) clears the override. Re-checks every 2 minutes.
 * Test: append ?t=2026-12-03T22:00:00Z (or a unix timestamp) to force "now".
 */
(function () {
  "use strict";
  var STORAGE = "dv-theme";
  var STORAGE_EFF = "dv-theme-effective";
  var CHECK_MS = 2 * 60 * 1000;
  var ZENITH = 90.8333; // official sunrise, with refraction
  var state = {
    mode: "auto",
    effective: "light",
    lat: null,
    lon: null,
    shipOffsetHours: 0,
    shipZoneLabel: "UTC",
    sunrise: null,
    sunset: null,
    now: null
  };

  function $(sel, root) { return (root || document).querySelector(sel); }
  function rad(d) { return d * Math.PI / 180; }
  function deg(r) { return r * 180 / Math.PI; }

  function parseOverrideTime() {
    try {
      var raw = new URLSearchParams(location.search).get("t");
      if (!raw) return null;
      if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
        var d = new Date(raw);
        return isNaN(d.getTime()) ? null : d;
      }
      if (/^\d{13,}$/.test(raw)) return new Date(Number(raw));
      if (/^\d{10}$/.test(raw)) return new Date(Number(raw) * 1000);
    } catch (e) {}
    return null;
  }
  function now() { return parseOverrideTime() || new Date(); }

  // NOAA solar calculator (https://gml.noaa.gov/grad/solcalc/) — longitude east-positive.
  function julianCentury(jd) { return (jd - 2451545) / 36525; }
  function geomMeanLongSun(t) {
    var L = (280.46646 + t * (36000.76983 + t * 0.0003032)) % 360;
    return L < 0 ? L + 360 : L;
  }
  function geomMeanAnomalySun(t) { return 357.52911 + t * (35999.05029 - 0.0001537 * t); }
  function eccentEarthOrbit(t) { return 0.016708634 - t * (0.000042037 + 0.0000001267 * t); }
  function sunEqOfCenter(t) {
    var m = rad(geomMeanAnomalySun(t));
    return Math.sin(m) * (1.914602 - t * (0.004817 + 0.000014 * t))
      + Math.sin(2 * m) * (0.019993 - 0.000101 * t)
      + Math.sin(3 * m) * 0.000289;
  }
  function sunApparentLong(t) {
    var o = geomMeanLongSun(t) + sunEqOfCenter(t);
    return o - 0.00569 - 0.00478 * Math.sin(rad(125.04 - 1934.136 * t));
  }
  function obliquityCorrection(t) {
    var e0 = 23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813)))) / 60 / 60;
    return e0 + 0.00256 * Math.cos(rad(125.04 - 1934.136 * t));
  }
  function sunDeclination(t) {
    return deg(Math.asin(Math.sin(rad(obliquityCorrection(t))) * Math.sin(rad(sunApparentLong(t)))));
  }
  function eqTime(t) {
    var eps = rad(obliquityCorrection(t));
    var l0 = rad(geomMeanLongSun(t));
    var e = eccentEarthOrbit(t);
    var m = rad(geomMeanAnomalySun(t));
    var y = Math.tan(eps / 2); y *= y;
    var E = y * Math.sin(2 * l0) - 2 * e * Math.sin(m) + 4 * e * y * Math.sin(m) * Math.cos(2 * l0)
      - 0.5 * y * y * Math.sin(4 * l0) - 1.25 * e * e * Math.sin(2 * m);
    return 4 * deg(E);
  }
  function hourAngleSunrise(lat, dec) {
    var latr = rad(lat), decr = rad(dec), z = rad(ZENITH);
    var c = (Math.cos(z) / (Math.cos(latr) * Math.cos(decr))) - Math.tan(latr) * Math.tan(decr);
    if (c <= -1) return 180;
    if (c >= 1) return 0;
    return deg(Math.acos(c));
  }
  // Minutes from 00:00 UTC on utcY-M-D. lon is east-positive.
  function sunriseSunsetMinutes(lat, lon, y, m, d) {
    var jd = Date.UTC(y, m - 1, d, 12, 0, 0) / 86400000 + 2440587.5;
    var t = julianCentury(jd);
    var noon = 720 - 4 * lon - eqTime(t);
    var ha = hourAngleSunrise(lat, sunDeclination(t));
    return { rise: noon - 4 * ha, set: noon + 4 * ha };
  }
  function minutesToDate(y, m, d, minutes) {
    return new Date(Date.UTC(y, m - 1, d, 0, 0, 0) + minutes * 60000);
  }
  function shipDateParts(date, offsetHours) {
    var local = new Date(date.getTime() + offsetHours * 3600000);
    return { y: local.getUTCFullYear(), m: local.getUTCMonth() + 1, d: local.getUTCDate() };
  }
  function eventsForDate(lat, lon, y, m, d) {
    var ev = sunriseSunsetMinutes(lat, lon, y, m, d);
    return { sunrise: minutesToDate(y, m, d, ev.rise), sunset: minutesToDate(y, m, d, ev.set) };
  }
  function isDarkAt(lat, lon, date, offsetHours) {
    var p = shipDateParts(date, offsetHours);
    var ev = eventsForDate(lat, lon, p.y, p.m, p.d);
    return { dark: date < ev.sunrise || date >= ev.sunset, sunrise: ev.sunrise, sunset: ev.sunset };
  }

  function storedMode() {
    try { return localStorage.getItem(STORAGE) || "auto"; } catch (e) { return "auto"; }
  }
  function storeMode(mode) {
    try { localStorage.setItem(STORAGE, mode); } catch (e) {}
  }
  function storeEffective(eff) {
    try { localStorage.setItem(STORAGE_EFF, eff); } catch (e) {}
  }

  function applyEffective(eff) {
    state.effective = eff;
    storeEffective(eff);
    document.documentElement.classList.toggle("theme-dark", eff === "dark");
    if (document.body) document.body.classList.toggle("theme-dark", eff === "dark");
    document.dispatchEvent(new CustomEvent("discovolante-theme", { detail: { mode: state.mode, effective: eff, state: state } }));
    syncSwitch();
  }

  function formatHM(date, offsetHours) {
    if (!date) return "—";
    var x = new Date(date.getTime() + offsetHours * 3600000);
    var hh = String(x.getUTCHours()).padStart(2, "0");
    var mm = String(x.getUTCMinutes()).padStart(2, "0");
    return hh + ":" + mm;
  }

  function syncSwitch() {
    var root = $(".theme-switch");
    if (!root) return;
    root.querySelectorAll("button[data-theme]").forEach(function (b) {
      b.setAttribute("aria-pressed", b.getAttribute("data-theme") === state.mode ? "true" : "false");
    });
    var st = $(".theme-state", root);
    if (st) {
      if (state.mode === "auto" && state.sunrise && state.sunset) {
        st.textContent = state.effective === "dark"
          ? "night · until " + formatHM(state.sunrise, 0) + " UTC"
          : "day · until " + formatHM(state.sunset, 0) + " UTC";
      } else if (state.mode === "auto") {
        st.textContent = "boat sun";
      } else {
        st.textContent = "";
      }
    }
    var autoBtn = root.querySelector('button[data-theme="auto"]');
    if (autoBtn) autoBtn.title = "Auto (boat sun)";
  }

  function ensureSwitch() {
    if ($(".theme-switch")) return;
    var bar = $(".topbar-inner");
    if (!bar) return;
    var el = document.createElement("div");
    el.className = "theme-switch";
    el.setAttribute("role", "group");
    el.setAttribute("aria-label", "Colour theme");
    el.innerHTML = '<span class="theme-lab">Theme</span>'
      + '<button type="button" data-theme="auto" title="Auto (boat sun)"><span class="full">Auto (boat sun)</span><span class="short">Auto</span></button>'
      + '<button type="button" data-theme="light">Light</button>'
      + '<button type="button" data-theme="dark">Dark</button>'
      + '<span class="theme-state" aria-live="polite"></span>';
    el.addEventListener("click", function (ev) {
      var btn = ev.target.closest("button[data-theme]");
      if (!btn) return;
      setMode(btn.getAttribute("data-theme"));
    });
    bar.appendChild(el);
    syncSwitch();
  }

  function setMode(mode) {
    state.mode = mode === "light" || mode === "dark" ? mode : "auto";
    storeMode(state.mode);
    refresh();
  }

  function dataUrls() {
    return ["../data.json?t=" + Date.now(), "data.json?t=" + Date.now()];
  }
  function loadBoat() {
    var urls = dataUrls(), i = 0;
    function next() {
      if (i >= urls.length) return Promise.resolve(null);
      return fetch(urls[i++], { cache: "no-store" }).then(function (r) {
        if (!r.ok) return next();
        return r.json();
      }).catch(next);
    }
    return next().then(function (d) {
      var live = (d && d.live) || d || {};
      var lat = Number(live.lat), lon = Number(live.lon);
      if (isFinite(lat) && isFinite(lon)) {
        state.lat = lat;
        state.lon = lon;
      }
      if (live.shipOffsetHours != null && isFinite(Number(live.shipOffsetHours))) {
        state.shipOffsetHours = Number(live.shipOffsetHours);
      } else if (isFinite(state.lon)) {
        // Same rule as refresh_family.ship_offset_hours: UTC+0 at ~17.8°W, −1 h per 15° further west.
        var west = -state.lon;
        state.shipOffsetHours = Math.max(-5, Math.min(0, -Math.floor((west - 17.76 + 7.5) / 15)));
      }
      if (live.shipZoneLabel) state.shipZoneLabel = live.shipZoneLabel;
      else if (state.shipOffsetHours === 0) state.shipZoneLabel = "UTC+0";
      else state.shipZoneLabel = "UTC" + (state.shipOffsetHours > 0 ? "+" : "") + state.shipOffsetHours;
      return state;
    });
  }

  function refresh() {
    state.now = now();
    if (state.mode === "light" || state.mode === "dark") {
      applyEffective(state.mode);
      return;
    }
    if (state.lat == null || state.lon == null) {
      applyEffective("light");
      return;
    }
    var ev = isDarkAt(state.lat, state.lon, state.now, state.shipOffsetHours);
    state.sunrise = ev.sunrise;
    state.sunset = ev.sunset;
    applyEffective(ev.dark ? "dark" : "light");
  }

  function boot() {
    state.mode = storedMode();
    // site-nav.js also waits for DOMContentLoaded; if this deferred script
    // runs first, .topbar-inner is not there yet — keep trying briefly.
    function placeSwitch() { ensureSwitch(); }
    placeSwitch();
    document.addEventListener("DOMContentLoaded", placeSwitch);
    var tries = 0, id = setInterval(function () {
      placeSwitch();
      if ($(".theme-switch") || ++tries > 40) clearInterval(id);
    }, 25);
    loadBoat().then(function () { refresh(); }).catch(function () { refresh(); });
    setInterval(function () {
      if (document.hidden) return;
      if (state.mode === "auto") {
        loadBoat().then(function () { refresh(); }).catch(function () { refresh(); });
      }
    }, CHECK_MS);
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden && state.mode === "auto") {
        loadBoat().then(function () { refresh(); }).catch(function () { refresh(); });
      }
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();

  window.__dvTheme = state;
  window.__dvThemeRefresh = refresh;
  window.__dvThemeSetMode = setMode;
  window.__dvThemeSun = { eventsForDate: eventsForDate, isDarkAt: isDarkAt, parseOverrideTime: parseOverrideTime };
})();
