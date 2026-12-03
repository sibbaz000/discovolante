/* Sun and moon path along the top edge of the map. Horizon = map's top edge.
 * Day: one identical solid sun icon at every station, current sun highlighted.
 * Night: the same idea with the current moon phase (lit part only).
 * Times under the horizon are sunrise/sunset by day, moonrise/moonset by night.
 * Test with the same ?t= override as theme.js.
 */
(function () {
  "use strict";
  var VB_H = 140;
  var SUN_R = 7.6;
  var SUN_RAYS = 12;
  var SUN_GAP = 2.15;
  var SUN_RAY_LEN = 5.4;
  var SUN_RAY_HALF = 1.05;
  var MOON_R = 11;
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
    if (!root.querySelector(".sun-label-rise")) {
      var a = document.createElement("span");
      a.className = "sun-label sun-label-rise";
      var b = document.createElement("span");
      b.className = "sun-label sun-label-set";
      root.appendChild(a);
      root.appendChild(b);
    }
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
    var span = W - 2 * padX;
    var x = padX + span * p;
    var y = horizonY(x, W, yBase, bulge) - amp * Math.sin(Math.PI * p);
    return { x: x, y: y };
  }

  // One identical solid sun: filled disc + 12 tapered triangular rays.
  function drawSun(parent, cx, cy, cls) {
    var g = svgEl("g", { "class": cls });
    var rays = [];
    var i, a, c, s, px, py, x0, y0, tipX, tipY;
    for (i = 0; i < SUN_RAYS; i++) {
      a = -Math.PI / 2 + (i * 2 * Math.PI) / SUN_RAYS;
      c = Math.cos(a);
      s = Math.sin(a);
      px = -s;
      py = c;
      x0 = cx + c * (SUN_R + SUN_GAP);
      y0 = cy + s * (SUN_R + SUN_GAP);
      tipX = cx + c * (SUN_R + SUN_GAP + SUN_RAY_LEN);
      tipY = cy + s * (SUN_R + SUN_GAP + SUN_RAY_LEN);
      rays.push(
        "M " + (x0 + px * SUN_RAY_HALF) + " " + (y0 + py * SUN_RAY_HALF) +
        " L " + tipX + " " + tipY +
        " L " + (x0 - px * SUN_RAY_HALF) + " " + (y0 - py * SUN_RAY_HALF) + " Z"
      );
    }
    g.appendChild(svgEl("path", { d: rays.join(" "), "class": "sun-rays" }));
    g.appendChild(svgEl("circle", { cx: cx, cy: cy, r: SUN_R, "class": "sun-disc" }));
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

  function drawMoon(parent, cx, cy, fraction, waxing, cls) {
    var g = svgEl("g", { "class": cls });
    var d = moonLitPath(cx, cy, MOON_R, fraction, waxing);
    if (d) g.appendChild(svgEl("path", { d: d, "class": "moon-lit" }));
    parent.appendChild(g);
    return g;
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
    var W = wPx * (VB_H / hPx);
    svg.setAttribute("viewBox", "0 0 " + W + " " + VB_H);
    svg.setAttribute("preserveAspectRatio", "xMidYMax meet");
    while (svg.firstChild) svg.removeChild(svg.firstChild);

    var yBase = 138;
    var bulge = 6;
    var amp = 0.75 * VB_H;
    var sunExtent = SUN_R + SUN_GAP + SUN_RAY_LEN;
    var labelReserve = 76 * (VB_H / hPx);
    var padX = Math.max(40, W * 0.05, labelReserve + sunExtent + 10);

    svg.appendChild(svgEl("path", {
      "class": "sun-horizon",
      fill: "none",
      d: (function () {
        var parts = [], steps = 32, i, x, y;
        for (i = 0; i <= steps; i++) {
          x = (W * i) / steps;
          y = horizonY(x, W, yBase, bulge);
          parts.push((i === 0 ? "M" : "L") + " " + x + " " + y);
        }
        return parts.join(" ");
      })()
    }));

    var sunP = (rise && noon && set && now) ? dayProgress(now, rise, noon, set) : null;

    svg.setAttribute("role", "img");
    if (dark) {
      svg.setAttribute("aria-label",
        "Moon at the boat" +
        (moonRise ? (". Moonrise " + hmUtc(moonRise) + " UTC") : "") +
        (moonSet ? (", moonset " + hmUtc(moonSet) + " UTC") : "") +
        ".");
    } else if (rise && set) {
      svg.setAttribute("aria-label",
        "Sun at the boat. Sunrise " + hmUtc(rise) + " UTC, solar noon " +
        (noon ? hmUtc(noon) + " UTC, " : "") + "sunset " + hmUtc(set) + " UTC.");
    }

    var trail, i, pt, liveP, lp;
    if (!dark && sunP != null) {
      trail = svgEl("g", { "class": "sun-trail" });
      for (i = 0; i <= 10; i++) {
        pt = arcXY(i / 10, W, padX, yBase, bulge, amp);
        drawSun(trail, pt.x, pt.y, "sun-station");
      }
      svg.appendChild(trail);
      lp = arcXY(sunP, W, padX, yBase, bulge, amp);
      drawSun(svg, lp.x, lp.y, "sun-now");
    } else if (dark) {
      trail = svgEl("g", { "class": "sun-trail moon-trail" });
      for (i = 0; i <= 10; i++) {
        pt = arcXY(i / 10, W, padX, yBase, bulge, amp);
        drawMoon(trail, pt.x, pt.y, fraction, waxing, "moon-station");
      }
      svg.appendChild(trail);
      if (moonUp && moonRise && moonTransit && moonSet && now) {
        liveP = dayProgress(now, moonRise, moonTransit, moonSet);
      } else {
        liveP = null;
      }
      // Below the horizon: rest the current-phase moon on the horizon
      // at the moonrise end (next event is a rise) or the moonset end.
      if (liveP == null) {
        liveP = (moonRise && now && now < moonRise) ? 0 : 1;
      }
      lp = arcXY(liveP, W, padX, yBase, bulge, amp);
      if (liveP === 0 || liveP === 1) lp.y = horizonY(lp.x, W, yBase, bulge);
      drawMoon(svg, lp.x, lp.y, fraction, waxing, "sun-now moon-now");
    }

    var lr = root.querySelector(".sun-label-rise");
    var ls = root.querySelector(".sun-label-set");
    if (lr && ls) {
      if (dark && moonRise && moonSet) {
        lr.textContent = hmUtc(moonRise) + " UTC";
        ls.textContent = hmUtc(moonSet) + " UTC";
        lr.hidden = false;
        ls.hidden = false;
      } else if (!dark && rise && set) {
        lr.textContent = hmUtc(rise) + " UTC";
        ls.textContent = hmUtc(set) + " UTC";
        lr.hidden = false;
        ls.hidden = false;
      } else {
        lr.textContent = "";
        ls.textContent = "";
        lr.hidden = true;
        ls.hidden = true;
      }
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
    SUN_R: SUN_R,
    MOON_R: MOON_R
  };
})();
