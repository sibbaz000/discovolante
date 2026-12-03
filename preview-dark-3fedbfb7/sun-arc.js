/* Sun path along the top edge of the map. Horizon = map's top edge.
 * Eleven-station trail from the sketch, with the live sun highlighted
 * and placed from sunrise / solar noon / sunset at the boat.
 * Night: horizon line only. Test with the same ?t= override as theme.js.
 */
(function () {
  "use strict";
  var VB_H = 140;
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

  // Day progress: 0 sunrise, 0.5 solar noon, 1 sunset. Null at night.
  function dayProgress(now, rise, noon, set) {
    if (!now || !rise || !noon || !set) return null;
    var t = now.getTime(), a = rise.getTime(), n = noon.getTime(), b = set.getTime();
    if (t < a || t >= b || b <= a) return null;
    if (t <= n) return (n > a) ? 0.5 * (t - a) / (n - a) : 0.5;
    return (b > n) ? 0.5 + 0.5 * (t - n) / (b - n) : 1;
  }

  // Altitude-like 0 at the horizon, 1 at noon.
  function alt(p) { return 1 - Math.abs(2 * p - 1); }

  function stationStyle(i) {
    // 0 and 10: half-circle on the horizon, no rays, smallest
    // 1, 9: small plain circle, no rays
    // 2, 8: small, 3 short rays on the upper side only
    // 3, 7: medium, 8 rays
    // 4, 6: larger, 8 rays
    // 5: noon, ~1.3× neighbours, 10 rays
    var d = Math.abs(i - 5);
    if (d === 5) return { r: 5.0, rays: 0, upper: false, half: true };
    if (d === 4) return { r: 5.2, rays: 0, upper: false, half: false };
    if (d === 3) return { r: 5.6, rays: 3, upper: true, half: false };
    if (d === 2) return { r: 7.2, rays: 8, upper: false, half: false };
    if (d === 1) return { r: 8.6, rays: 8, upper: false, half: false };
    return { r: 11.2, rays: 10, upper: false, half: false }; // 8.6 * 1.3
  }

  function liveStyle(p) {
    var a = alt(p);
    var r = 5.0 + (11.2 - 5.0) * Math.pow(a, 0.7);
    if (a < 0.06) return { r: r, rays: 0, upper: false, half: true };
    if (a < 0.22) return { r: r, rays: 0, upper: false, half: false };
    if (a < 0.4) return { r: r, rays: 3, upper: true, half: false };
    if (a < 0.78) return { r: r, rays: 8, upper: false, half: false };
    return { r: r, rays: 10, upper: false, half: false };
  }

  function horizonY(x, W, yBase, bulge) {
    var t = x / W;
    return yBase - bulge * 4 * t * (1 - t);
  }
  function sunXY(p, W, padX, yBase, bulge, amp) {
    var span = W - 2 * padX;
    var x = padX + span * p;
    var y = horizonY(x, W, yBase, bulge) - amp * Math.sin(Math.PI * p);
    return { x: x, y: y };
  }

  function drawSun(parent, cx, cy, style, cls) {
    var g = svgEl("g", { "class": cls });
    var r = style.r;
    if (style.half) {
      g.appendChild(svgEl("path", {
        d: "M " + (cx - r) + " " + cy + " A " + r + " " + r + " 0 0 1 " + (cx + r) + " " + cy,
        fill: "none"
      }));
    } else {
      g.appendChild(svgEl("circle", { cx: cx, cy: cy, r: r, fill: "none" }));
    }
    if (style.rays > 0) {
      var gap = 2.1, len = Math.max(2.8, r * 0.42);
      var n = style.rays;
      for (var i = 0; i < n; i++) {
        var ang;
        if (style.upper) ang = -Math.PI / 2 + ((i - (n - 1) / 2) * (Math.PI / 3) / Math.max(1, n - 1) * (n === 3 ? 2 : 1));
        // 3 upper rays at -60°, 0°, +60° from vertical
        if (style.upper && n === 3) ang = -Math.PI / 2 + (i - 1) * (Math.PI / 3);
        else if (style.upper) ang = -Math.PI + Math.PI * (i + 0.5) / n; // shouldn't happen
        else ang = -Math.PI / 2 + (i * 2 * Math.PI) / n;
        var c = Math.cos(ang), s = Math.sin(ang);
        var x1 = cx + c * (r + gap), y1 = cy + s * (r + gap);
        var x2 = cx + c * (r + gap + len), y2 = cy + s * (r + gap + len);
        g.appendChild(svgEl("line", { x1: x1, y1: y1, x2: x2, y2: y2 }));
      }
    }
    parent.appendChild(g);
    return g;
  }

  function render() {
    if (!ensure()) return;
    var s = window.__dvTheme || {};
    var rise = s.sunrise, noon = s.solarNoon, set = s.sunset, now = s.now;
    if (rise && !(rise instanceof Date)) rise = new Date(rise);
    if (noon && !(noon instanceof Date)) noon = new Date(noon);
    if (set && !(set instanceof Date)) set = new Date(set);
    if (now && !(now instanceof Date)) now = new Date(now);

    var wPx = root.clientWidth || root.getBoundingClientRect().width || 800;
    var hPx = root.clientHeight || 88;
    if (wPx < 10) return;
    var W = wPx * (VB_H / hPx);
    svg.setAttribute("viewBox", "0 0 " + W + " " + VB_H);
    svg.setAttribute("preserveAspectRatio", "xMidYMax meet");
    while (svg.firstChild) svg.removeChild(svg.firstChild);

    var yBase = 138;
    var bulge = 6;
    var amp = 0.75 * VB_H; // noon is ~3/4 of the drawing height above the horizon
    var padX = Math.max(36, W * 0.04);

    var horizon = svgEl("path", {
      "class": "sun-horizon",
      fill: "none",
      d: (function () {
        var parts = [];
        var steps = 32;
        for (var i = 0; i <= steps; i++) {
          var x = (W * i) / steps;
          var y = horizonY(x, W, yBase, bulge);
          parts.push((i === 0 ? "M" : "L") + " " + x + " " + y);
        }
        return parts.join(" ");
      })()
    });
    svg.appendChild(horizon);

    var day = !!(rise && noon && set && now);
    var p = day ? dayProgress(now, rise, noon, set) : null;
    var night = (p == null);

    svg.setAttribute("role", "img");
    if (day) {
      var label = night
        ? ("Night at the boat. Sunrise " + hmUtc(rise) + " UTC, sunset " + hmUtc(set) + " UTC.")
        : ("Sun at the boat. Sunrise " + hmUtc(rise) + " UTC, solar noon " + hmUtc(noon) + " UTC, sunset " + hmUtc(set) + " UTC.");
      svg.setAttribute("aria-label", label);
    }

    if (!night && day) {
      var trail = svgEl("g", { "class": "sun-trail" });
      for (var i = 0; i <= 10; i++) {
        var st = stationStyle(i);
        var pt = sunXY(i / 10, W, padX, yBase, bulge, amp);
        var cy = st.half ? horizonY(pt.x, W, yBase, bulge) : pt.y;
        drawSun(trail, pt.x, cy, st, "sun-station");
      }
      svg.appendChild(trail);

      var live = liveStyle(p);
      var lp = sunXY(p, W, padX, yBase, bulge, amp);
      var lcy = live.half ? horizonY(lp.x, W, yBase, bulge) : lp.y;
      drawSun(svg, lp.x, lcy, live, "sun-now");
    }

    var lr = root.querySelector(".sun-label-rise");
    var ls = root.querySelector(".sun-label-set");
    if (lr && ls) {
      if (day && rise && set) {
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

  window.__dvSunArc = { render: render, dayProgress: dayProgress };
})();
