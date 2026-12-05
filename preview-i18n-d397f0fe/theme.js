/* Theme controller for the dark-mode preview.
 * Follows sunrise/sunset at the boat (data.json lat/lon), NOAA solar
 * algorithm, computed in the browser. Dark from sunset to the next sunrise.
 * No manual switch. Clears any leftover dv-theme localStorage keys.
 * Re-checks every 2 minutes.
 * Test: append ?t=2026-12-03T22:00:00Z (or a unix timestamp) to force "now".
 */
(function () {
  "use strict";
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
    solarNoon: null,
    sunset: null,
    now: null,
    moonrise: null,
    moonset: null,
    moonTransit: null,
    moonUp: false,
    moonFraction: null,
    moonPhase: null,
    moonWaxing: false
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
    return { rise: noon - 4 * ha, noon: noon, set: noon + 4 * ha };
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
    return { sunrise: minutesToDate(y, m, d, ev.rise), solarNoon: minutesToDate(y, m, d, ev.noon), sunset: minutesToDate(y, m, d, ev.set) };
  }
  function isDarkAt(lat, lon, date, offsetHours) {
    var p = shipDateParts(date, offsetHours);
    var ev = eventsForDate(lat, lon, p.y, p.m, p.d);
    return { dark: date < ev.sunrise || date >= ev.sunset, sunrise: ev.sunrise, solarNoon: ev.solarNoon, sunset: ev.sunset };
  }


  /* Moon position, illumination, rise and set.
   * Algorithms from SunCalc (c) 2011-2015 Vladimir Agafonkin, BSD-2-Clause
   * https://github.com/mourner/suncalc — vendored and trimmed, no network calls.
   */
  var _PI = Math.PI, _rad = _PI / 180;
  var _dayMs = 86400000, _J1970 = 2440588, _J2000 = 2451545;
  var _obl = _rad * 23.4397;
  function _toJulian(date) { return date.valueOf() / _dayMs - 0.5 + _J1970; }
  function _toDays(date) { return _toJulian(date) - _J2000; }
  function _ra(l, b) { return Math.atan2(Math.sin(l) * Math.cos(_obl) - Math.tan(b) * Math.sin(_obl), Math.cos(l)); }
  function _dec(l, b) { return Math.asin(Math.sin(b) * Math.cos(_obl) + Math.cos(b) * Math.sin(_obl) * Math.sin(l)); }
  function _az(H, phi, dec) { return Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi)); }
  function _alt(H, phi, dec) { return Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H)); }
  function _sidereal(d, lw) { return _rad * (280.16 + 360.9856235 * d) - lw; }
  function _refract(h) {
    if (h < 0) h = 0;
    return 0.0002967 / Math.tan(h + 0.00312536 / (h + 0.08901179));
  }
  function _solarMeanAnomaly(d) { return _rad * (357.5291 + 0.98560028 * d); }
  function _sunEcliptic(M) {
    var C = _rad * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
    return M + C + _rad * 102.9372 + _PI;
  }
  function _sunCoords(d) {
    var L = _sunEcliptic(_solarMeanAnomaly(d));
    return { dec: _dec(L, 0), ra: _ra(L, 0) };
  }
  function _moonCoords(d) {
    var L = _rad * (218.316 + 13.176396 * d);
    var M = _rad * (134.963 + 13.064993 * d);
    var F = _rad * (93.272 + 13.229350 * d);
    var l = L + _rad * 6.289 * Math.sin(M);
    var b = _rad * 5.128 * Math.sin(F);
    var dist = 385001 - 20905 * Math.cos(M);
    return { ra: _ra(l, b), dec: _dec(l, b), dist: dist };
  }
  function getMoonPosition(date, lat, lon) {
    var lw = _rad * -lon, phi = _rad * lat, d = _toDays(date);
    var c = _moonCoords(d);
    var H = _sidereal(d, lw) - c.ra;
    var h = _alt(H, phi, c.dec);
    var pa = Math.atan2(Math.sin(H), Math.tan(phi) * Math.cos(c.dec) - Math.sin(c.dec) * Math.cos(H));
    h = h + _refract(h);
    return { azimuth: _az(H, phi, c.dec), altitude: h, distance: c.dist, parallacticAngle: pa };
  }
  function getMoonIllumination(date) {
    var d = _toDays(date || new Date());
    var s = _sunCoords(d), m = _moonCoords(d);
    var sdist = 149598000;
    var phi = Math.acos(Math.sin(s.dec) * Math.sin(m.dec) + Math.cos(s.dec) * Math.cos(m.dec) * Math.cos(s.ra - m.ra));
    var inc = Math.atan2(sdist * Math.sin(phi), m.dist - sdist * Math.cos(phi));
    var angle = Math.atan2(
      Math.cos(s.dec) * Math.sin(s.ra - m.ra),
      Math.sin(s.dec) * Math.cos(m.dec) - Math.cos(s.dec) * Math.sin(m.dec) * Math.cos(s.ra - m.ra)
    );
    var phase = 0.5 + 0.5 * inc * (angle < 0 ? -1 : 1) / Math.PI;
    return {
      fraction: (1 + Math.cos(inc)) / 2,
      phase: phase,
      angle: angle,
      waxing: phase < 0.5
    };
  }
  function _hoursLater(date, h) { return new Date(date.valueOf() + h * _dayMs / 24); }
  function getMoonTimes(date, lat, lon) {
    var t = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
    var hc = 0.133 * _rad;
    var h0 = getMoonPosition(t, lat, lon).altitude - hc;
    var rise, set, h1, h2, a, b, xe, ye, d, roots, x1, x2, dx, i, yeLast = 0;
    for (i = 1; i <= 24; i += 2) {
      h1 = getMoonPosition(_hoursLater(t, i), lat, lon).altitude - hc;
      h2 = getMoonPosition(_hoursLater(t, i + 1), lat, lon).altitude - hc;
      a = (h0 + h2) / 2 - h1;
      b = (h2 - h0) / 2;
      xe = -b / (2 * a);
      ye = (a * xe + b) * xe + h1;
      yeLast = ye;
      d = b * b - 4 * a * h1;
      roots = 0;
      if (d >= 0) {
        dx = Math.sqrt(d) / (Math.abs(a) * 2);
        x1 = xe - dx;
        x2 = xe + dx;
        if (Math.abs(x1) <= 1) roots++;
        if (Math.abs(x2) <= 1) roots++;
        if (x1 < -1) x1 = x2;
      }
      if (roots === 1) {
        if (h0 < 0) rise = i + x1;
        else set = i + x1;
      } else if (roots === 2) {
        rise = i + (ye < 0 ? x2 : x1);
        set = i + (ye < 0 ? x1 : x2);
      }
      if (rise != null && set != null) break;
      h0 = h2;
    }
    var result = {};
    if (rise != null) result.rise = _hoursLater(t, rise);
    if (set != null) result.set = _hoursLater(t, set);
    if (rise == null && set == null) result[yeLast > 0 ? "alwaysUp" : "alwaysDown"] = true;
    return result;
  }
  function moonTransit(lat, lon, rise, set) {
    if (!rise || !set || set <= rise) return null;
    var lo = rise.getTime(), hi = set.getTime();
    var i, t1, t2, a1, a2;
    for (i = 0; i < 22; i++) {
      t1 = lo + (hi - lo) / 3;
      t2 = lo + 2 * (hi - lo) / 3;
      a1 = getMoonPosition(new Date(t1), lat, lon).altitude;
      a2 = getMoonPosition(new Date(t2), lat, lon).altitude;
      if (a1 < a2) lo = t1;
      else hi = t2;
    }
    return new Date((lo + hi) / 2);
  }
  // Rise/set pair that is current (moon up) or next (moon down).
  function moonPassage(lat, lon, now) {
    var events = [], day, t, off;
    for (off = -2; off <= 2; off++) {
      day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + off));
      t = getMoonTimes(day, lat, lon);
      if (t.rise) events.push({ kind: "rise", date: t.rise });
      if (t.set) events.push({ kind: "set", date: t.set });
    }
    events.sort(function (a, b) { return a.date - b.date; });
    var lastRise = null, lastSet = null, nextRise = null, nextSet = null, i, ev;
    for (i = 0; i < events.length; i++) {
      ev = events[i];
      if (ev.date <= now) {
        if (ev.kind === "rise") lastRise = ev.date;
        else lastSet = ev.date;
      } else {
        if (ev.kind === "rise" && !nextRise) nextRise = ev.date;
        if (ev.kind === "set" && !nextSet) nextSet = ev.date;
      }
    }
    var up = !!(lastRise && nextSet && (!lastSet || lastRise > lastSet));
    var rise, set;
    if (up) {
      rise = lastRise;
      set = nextSet;
    } else {
      rise = nextRise;
      set = null;
      if (rise) {
        for (i = 0; i < events.length; i++) {
          if (events[i].kind === "set" && events[i].date > rise) { set = events[i].date; break; }
        }
      }
    }
    var transit = (rise && set) ? moonTransit(lat, lon, rise, set) : null;
    return { rise: rise || null, set: set || null, transit: transit, up: up };
  }

  function clearStoredOverride() {
    try {
      localStorage.removeItem("dv-theme");
      localStorage.removeItem("dv-theme-effective");
    } catch (e) {}
  }

  function applyEffective(eff) {
    state.mode = "auto";
    state.effective = eff;
    document.documentElement.classList.toggle("theme-dark", eff === "dark");
    if (document.body) document.body.classList.toggle("theme-dark", eff === "dark");
    document.dispatchEvent(new CustomEvent("discovolante-theme", { detail: { mode: "auto", effective: eff, state: state } }));
  }

  function dataUrls() {
    var q = "data.json?t=" + Date.now();
    var up = "../" + q;
    // Unlisted preview folders read the live JSON from the parent path.
    if (/\/preview-/.test(location.pathname)) return [up, q];
    return [q, up];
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
    if (state.lat == null || state.lon == null) {
      applyEffective("light");
      return;
    }
    var ev = isDarkAt(state.lat, state.lon, state.now, state.shipOffsetHours);
    state.sunrise = ev.sunrise;
    state.solarNoon = ev.solarNoon;
    state.sunset = ev.sunset;
    var moon = moonPassage(state.lat, state.lon, state.now);
    state.moonrise = moon.rise;
    state.moonset = moon.set;
    state.moonTransit = moon.transit;
    state.moonUp = moon.up;
    var ill = getMoonIllumination(state.now);
    state.moonFraction = ill.fraction;
    state.moonPhase = ill.phase;
    state.moonWaxing = ill.waxing;
    applyEffective(ev.dark ? "dark" : "light");
  }

  function boot() {
    clearStoredOverride();
    state.mode = "auto";
    loadBoat().then(function () { refresh(); }).catch(function () { refresh(); });
    setInterval(function () {
      if (document.hidden) return;
      loadBoat().then(function () { refresh(); }).catch(function () { refresh(); });
    }, CHECK_MS);
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden) {
        loadBoat().then(function () { refresh(); }).catch(function () { refresh(); });
      }
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();

  window.__dvTheme = state;
  window.__dvThemeRefresh = refresh;
  window.__dvThemeSun = { eventsForDate: eventsForDate, isDarkAt: isDarkAt, parseOverrideTime: parseOverrideTime };
  window.__dvThemeMoon = { getMoonIllumination: getMoonIllumination, getMoonPosition: getMoonPosition, getMoonTimes: getMoonTimes, moonPassage: moonPassage, moonTransit: moonTransit };
})();
