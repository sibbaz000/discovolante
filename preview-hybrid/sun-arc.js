/* Current sun or moon along an invisible arc above the map.
 * Day: one minimal line-art sun, colour fading from fluo orange at
 * sunrise/sunset to fluo yellow at solar noon.
 * Night: the current moon phase (lit part only). No horizon, no trail.
 * Test with the same ?t= override as theme.js.
 */
(function () {
  "use strict";
  var VB_H = 140;
  // Desktop screenshots (sun-arc-desktop-*.png) were captured at 1280px
  // wide with a 34px icon. Size scales as 34 * (viewport / 1280).
  var REF_WIDTH = 1280;
  var REF_ICON = 34;
  var ICON_MIN = 16;
  var ICON_MAX = 34;
  var SUN_RAYS = 8;
  var YELLOW = "#E8FF00";
  var ORANGE = "#FFBD00";
  var NAVY = "#1A243F";
  var root, svg;

  function $(sel, el) { return (el || document).querySelector(sel); }
  function svgEl(name, attrs) {
    var n = document.createElementNS("http://www.w3.org/2000/svg", name);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (attrs[k] != null) n.setAttribute(k, attrs[k]);
    });
    return n;
  }
  function pad(n) { return String(n).padStart(2, "0"); }
  function hmUtc(d) {
    if (!d) return "";
    var x = (d instanceof Date) ? d : new Date(d);
    return pad(x.getUTCHours()) + ":" + pad(x.getUTCMinutes());
  }
  function asDate(d) {
    if (!d) return null;
    return (d instanceof Date) ? d : new Date(d);
  }
  // Icon size = 34px * (viewport width / 1280), clamped to 16–34px.
  function iconSizePx() {
    var w = window.innerWidth || document.documentElement.clientWidth || REF_WIDTH;
    return Math.max(ICON_MIN, Math.min(ICON_MAX, REF_ICON * (w / REF_WIDTH)));
  }
  // Stroke stays at least 2px (IBM Plex Mono stem); 2px on phone, 2.5px on desktop.
  function strokeSizePx(iconPx) {
    var t = (iconPx - ICON_MIN) / (ICON_MAX - ICON_MIN);
    if (t < 0) t = 0;
    if (t > 1) t = 1;
    return 2 + 0.5 * t;
  }

  function ensure() {
    var frame = $(".map-frame");
    if (!frame) return null;
    root = $("sun-arc", frame) || $("#sun-arc");
    if (!root) {
      root = document.createElement("div");
      root.className = "sun-arc";
      root.id = "sun-arc";
      frame.insertBefore(root, frame.firstChild);
    }
    svg = root.querySelector("svg");
    if (!svg) {
      svg = svgEl("svg", { xmlns: "http://www.w3.org/2000/svg" });
      root.appendChild(svg);
    }
    function ensureLabel(side) {
      var el = root.querySelector(".sun-label-" + side);
      if (!el) {
        el = document.createElement("span");
        el.className = "sun-label sun-label-" + side;
        root.appendChild(el);
      }
      if (!el.querySelector(".lab-sun")) {
        var su = document.createElement("span");
        su.className = "lab-sun";
        el.appendChild(su);
      }
      if (!el.querySelector(".lab-moon")) {
        var mo = document.createElement("span");
        mo.className = "lab-moon";
        el.appendChild(mo);
      }
      return el;
    }
    ensureLabel("rise");
    ensureLabel("set");
    return root;
  }

  // Progress 0 at rise, 0.5 at transit, 1 at set. Null when below the horizon.
  function dayProgress(now, rise, noon, set) {
    if (!now || !rise || !noon || !set) return null;
    var t = now.getTime(), a = rise.getTime(), n = noon.getTime(), b = set.getTime();
    if (t < a || t >= b || b <= a) return null;
    if (t <= n) return (n > a) ? 0.5 * (t - a) / (n - a) : 0.5;
    return (b > n) ? 0.5 + 0.5 * (t - n) / (b - n) : 1;
  }

  function horizonY(x, W, yBase, bulge) {
    var t = x / W;
    return yBase - bulge * 4 * t * (1 - t);
  }
  function arcXY(p, W, padX, yBase, bulge, amp) {
    // Right is east, left is west: p=0 (rise) on the right, p=1 (set) on the left.
    var span = W - 2 * padX;
    var x = padX + span * (1 - p);
    var y = horizonY(x, W, yBase, bulge) - amp * Math.sin(Math.PI * p);
    return { x: x, y: y };
  }

  /* OKLCH helpers (Ottosson). Mix orange (t=0) → yellow (t=1). */
  function hexToRgb(hex) {
    var n = parseInt(hex.slice(1), 16);
    return { r: (n >> 16) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255 };
  }
  function lin(c) { return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  function delin(c) { return c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055; }
  function rgbToOklch(r, g, b) {
    r = lin(r); g = lin(g); b = lin(b);
    var l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    var m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    var s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    var L = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
    var a = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
    var b2 = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
    var C = Math.sqrt(a * a + b2 * b2);
    var h = Math.atan2(b2, a) * 180 / Math.PI;
    if (h < 0) h += 360;
    return { L: L, C: C, h: h };
  }
  function oklchToHex(L, C, h) {
    var hr = h * Math.PI / 180;
    var a = C * Math.cos(hr), b = C * Math.sin(hr);
    var l_ = L + 0.3963377774 * a + 0.2158037573 * b;
    var m_ = L - 0.1055613458 * a - 0.0638541728 * b;
    var s_ = L - 0.0894841775 * a - 1.2914855480 * b;
    var l = l_ * l_ * l_, m = m_ * m_ * m_, s = s_ * s_ * s_;
    var r = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
    var g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
    var b2 = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;
    function u(x) {
      x = Math.max(0, Math.min(1, delin(x)));
      return Math.round(x * 255).toString(16).padStart(2, "0");
    }
    return "#" + u(r) + u(g) + u(b2);
  }
  var _orange = (function () { var c = hexToRgb(ORANGE); return rgbToOklch(c.r, c.g, c.b); })();
  var _yellow = (function () { var c = hexToRgb(YELLOW); return rgbToOklch(c.r, c.g, c.b); })();
  function lerp(a, b, t) { return a + (b - a) * t; }
  function lerpHue(a, b, t) {
    var d = b - a;
    if (d > 180) d -= 360;
    if (d < -180) d += 360;
    var h = a + d * t;
    if (h < 0) h += 360;
    if (h >= 360) h -= 360;
    return h;
  }
  // p: 0 sunrise, 0.5 noon, 1 sunset. Fluo orange at the ends, fluo yellow at noon.
  function sunColor(p) {
    var t = 1 - Math.abs(2 * (Number(p) || 0) - 1);
    return oklchToHex(
      lerp(_orange.L, _yellow.L, t),
      lerp(_orange.C, _yellow.C, t),
      lerpHue(_orange.h, _yellow.h, t)
    );
  }

  function drawSun(parent, cx, cy, color, unit, iconPx) {
    // Geometry in CSS pixels, converted to viewBox units. Rays and gaps
    // scale with the icon. Stroke is CSS px with non-scaling-stroke.
    var half = iconPx / 2;
    var rPx = half * 0.52;
    var gapPx = half * 0.16;
    var lenPx = half * 0.32;
    var r = rPx * unit, gap = gapPx * unit, len = lenPx * unit;
    var g = svgEl("g", { "class": "sun-now" });
    g.appendChild(svgEl("circle", {
      cx: cx, cy: cy, r: r,
      "class": "sun-disc",
      fill: color
    }));
    var i, a, c, s, x1, y1, x2, y2;
    for (i = 0; i < SUN_RAYS; i++) {
      a = -Math.PI / 2 + (i * 2 * Math.PI) / SUN_RAYS;
      c = Math.cos(a);
      s = Math.sin(a);
      x1 = cx + c * (r + gap);
      y1 = cy + s * (r + gap);
      x2 = cx + c * (r + gap + len);
      y2 = cy + s * (r + gap + len);
      g.appendChild(svgEl("line", {
        x1: x1, y1: y1, x2: x2, y2: y2,
        "class": "sun-ray"
      }));
    }
    parent.appendChild(g);
    return g;
  }

  // Classic calendar moon: lit part only, outer semicircle + elliptical terminator.
  // fraction 0..1, waxing = lit on the right (Northern Hemisphere).
  function moonLitPath(cx, cy, r, fraction, waxing) {
    var f = Math.max(0, Math.min(1, Number(fraction) || 0));
    if (f <= 0.02) return "";
    if (f >= 0.98) {
      return "M " + (cx - r) + " " + cy +
        " a " + r + " " + r + " 0 1 1 " + (2 * r) + " 0" +
        " a " + r + " " + r + " 0 1 1 " + (-2 * r) + " 0";
    }
    var limb = 2 * f - 1;
    var rx = Math.max(0.0008, Math.abs(limb) * r);
    var ny = cy - r, sy = cy + r;
    if (waxing) {
      return "M " + cx + " " + ny +
        " A " + r + " " + r + " 0 0 1 " + cx + " " + sy +
        " A " + rx + " " + r + " 0 0 " + (limb > 0 ? 1 : 0) + " " + cx + " " + ny + " Z";
    }
    return "M " + cx + " " + ny +
      " A " + r + " " + r + " 0 0 0 " + cx + " " + sy +
      " A " + rx + " " + r + " 0 0 " + (limb > 0 ? 0 : 1) + " " + cx + " " + ny + " Z";
  }

  function drawMoon(parent, cx, cy, r, fraction, waxing, cls) {
    var g = svgEl("g", { "class": cls });
    var d = moonLitPath(cx, cy, r, fraction, waxing);
    if (d) g.appendChild(svgEl("path", { d: d, "class": "moon-lit" }));
    parent.appendChild(g);
    return g;
  }

  // Next occurrence of a sun/moon event at or after `now`. Today's event
  // is used until it has passed, then tomorrow's (or the next day that
  // actually has one — some days have no moonrise or moonset).
  function validDate(d) {
    return d && isFinite(+d) ? d : null;
  }
  function nextSunEvent(kind, now, lat, lon) {
    var api = window.__dvThemeSun;
    if (!api || !api.eventsForDate || now == null || lat == null || lon == null) return null;
    var off, day, ev, t;
    for (off = -1; off <= 3; off++) {
      day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + off));
      ev = api.eventsForDate(lat, lon, day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate());
      t = validDate(ev && ev[kind]);
      if (t && t >= now) return t;
    }
    return null;
  }
  function nextMoonEvent(kind, now, lat, lon) {
    var api = window.__dvThemeMoon;
    if (!api || !api.getMoonTimes || now == null || lat == null || lon == null) return null;
    var off, day, t, ev;
    for (off = -1; off <= 3; off++) {
      day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + off));
      t = api.getMoonTimes(day, lat, lon);
      ev = validDate(t && t[kind]);
      if (ev && ev >= now) return ev;
    }
    return null;
  }
  function eventLabel(name, d) {
    return d ? ((window.DV ? DV.t(name) : name) + " " + (window.DV && DV.when ? DV.when(d, "clock") : (hmUtc(d) + " UTC"))) : "";
  }

  function render() {
    if (!ensure()) return;
    var s = window.__dvTheme || {};
    var rise = asDate(s.sunrise), noon = asDate(s.solarNoon), set = asDate(s.sunset), now = asDate(s.now);
    var moonRise = asDate(s.moonrise), moonSet = asDate(s.moonset), moonTransit = asDate(s.moonTransit);
    var moonUp = !!s.moonUp;
    var fraction = (s.moonFraction != null) ? s.moonFraction : 0;
    var waxing = !!s.moonWaxing;
    var dark = !!(s.effective === "dark" || document.documentElement.classList.contains("theme-dark"));

    var wPx = root.clientWidth || root.getBoundingClientRect().width || 800;
    var hPx = root.clientHeight || 88;
    if (wPx < 10) return;
    var iconPx = iconSizePx();
    var strokePx = strokeSizePx(iconPx);
    root.style.setProperty("--sun-stroke", strokePx + "px");
    var W = wPx * (VB_H / hPx);
    var unit = VB_H / hPx; // viewBox units per CSS pixel
    svg.setAttribute("viewBox", "0 0 " + W + " " + VB_H);
    svg.setAttribute("preserveAspectRatio", "xMidYMax meet");
    while (svg.firstChild) svg.removeChild(svg.firstChild);

    var iconR = (iconPx / 2) * unit;
    var yBase = VB_H - iconR - 2;
    var bulge = 6;
    var amp = Math.min(0.75 * VB_H, yBase - iconR - 4);
    var padX = Math.max(iconR + 12 * unit, W * 0.06);

    var sunP = (rise && noon && set && now) ? dayProgress(now, rise, noon, set) : null;
    var moonP = (moonUp && moonRise && moonTransit && moonSet && now)
      ? dayProgress(now, moonRise, moonTransit, moonSet) : null;
    var sunUp = sunP != null;
    var showMoon = moonP != null;

    var labRise = nextSunEvent("sunrise", now, s.lat, s.lon);
    var labSet = nextSunEvent("sunset", now, s.lat, s.lon);
    var labMoonRise = nextMoonEvent("rise", now, s.lat, s.lon);
    var labMoonSet = nextMoonEvent("set", now, s.lat, s.lon);
    var bits = [];
    if (sunUp) bits.push(window.DV ? DV.t("Sun at the boat") : "Sun at the boat");
    if (showMoon) bits.push(window.DV ? DV.t("Moon up") : "Moon up");
    if (labRise) bits.push(eventLabel("Sunrise", labRise));
    if (labSet) bits.push(eventLabel("Sunset", labSet));
    if (labMoonRise) bits.push(eventLabel("Moonrise", labMoonRise));
    if (labMoonSet) bits.push(eventLabel("Moonset", labMoonSet));
    svg.setAttribute("role", "img");
    if (bits.length) svg.setAttribute("aria-label", bits.join(". ") + ".");

    var lp;
    if (sunUp) {
      lp = arcXY(sunP, W, padX, yBase, bulge, amp);
      drawSun(svg, lp.x, lp.y, sunColor(sunP), unit, iconPx);
    }
    if (showMoon) {
      lp = arcXY(moonP, W, padX, yBase, bulge, amp);
      drawMoon(svg, lp.x, lp.y, (iconPx / 2) * unit, fraction, waxing, "moon-now");
    }

    // Labels always show all four times (when known). Icon positions
    // still use the current passage (icons only while the body is up).
    function setLab(el, text) {
      if (!el) return;
      el.textContent = text || "";
      el.hidden = !text;
    }
    var lr = root.querySelector(".sun-label-rise");
    var ls = root.querySelector(".sun-label-set");
    if (lr && ls) {
      var lrS = lr.querySelector(".lab-sun"), lrM = lr.querySelector(".lab-moon");
      var lsS = ls.querySelector(".lab-sun"), lsM = ls.querySelector(".lab-moon");
      setLab(lrS, eventLabel("Sunrise", labRise));
      setLab(lsS, eventLabel("Sunset", labSet));
      setLab(lrM, eventLabel("Moonrise", labMoonRise));
      setLab(lsM, eventLabel("Moonset", labMoonSet));
      lr.hidden = !(lrS && !lrS.hidden) && !(lrM && !lrM.hidden);
      ls.hidden = !(lsS && !lsS.hidden) && !(lsM && !lsM.hidden);
      root.classList.toggle("has-two-labs", !!(labRise || labMoonRise) && !!(labSet || labMoonSet));
    }
  }

  function boot() {
    if (!ensure()) return;
    render();
    if (window.ResizeObserver) {
      new ResizeObserver(function () { render(); }).observe(root);
    }
    window.addEventListener("resize", render);
    document.addEventListener("discovolante-theme", render);
    setInterval(render, 30 * 1000);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();

  window.__dvSunArc = {
    render: render,
    dayProgress: dayProgress,
    moonLitPath: moonLitPath,
    nextSunEvent: nextSunEvent,
    nextMoonEvent: nextMoonEvent,
    sunColor: sunColor,
    iconSizePx: iconSizePx,
    strokeSizePx: strokeSizePx,
    sizes: function () {
      var i = iconSizePx();
      return { icon: i, stroke: strokeSizePx(i) };
    }
  };
})();
