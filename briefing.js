/* Current weather briefing. Reads briefing/briefing.json into #briefing.
 * Wind and wave figures are coloured in the renderer. Near-limit values
 * go orange (no box); over-limit values also get a background box.
 * Limits: sustained 25 kn, gusts 33 kn, seas 3 m (over when the upper end
 * is strictly above the limit). Near: sustained 22–25 kn, gusts 29–33 kn,
 * seas 2.5–3.0 m. Beaufort has no orange tier (force 5 stays plain; force 6+ boxed).
 * Citations of the comfort limits themselves (the 25 kn / 33 kn / 3 m triple,
 * or "your … limits") use the same over-limit box, as a legend.
 */
(function (root) {
  "use strict";

  var SUSTAINED_LIMIT = 25;
  var GUST_LIMIT = 33;
  var WAVE_LIMIT = 3;
  var SUSTAINED_NEAR = 22;
  var GUST_NEAR = 29;
  var WAVE_NEAR = 2.5;

  /* Beaufort upper ends in kn (international scale). F6 tops out at 27, so
     force 6 and above are over the 25 kn sustained limit. */
  var BEAUFORT_UPPER = [0.9, 3, 6, 10, 16, 21, 27, 33, 40, 47, 55, 63, 80];

  var RANGE_SRC = "\\d+(?:\\.\\d+)?(?:\\s*[–—−\\-]\\s*\\d+(?:\\.\\d+)?)?";
  var RANGE_RE = new RegExp("^" + RANGE_SRC + "$");
  var MODEL_SRC = "(?:GFS|IFS|ARPEGE|GEFS|ECMWF|ENS|UKMO|ICON)(?:\\s*/\\s*(?:GFS|IFS|ARPEGE|GEFS|ECMWF|ENS|UKMO|ICON))*";
  var COMPASS_SRC = "(?:NNE|ENE|ESE|SSE|SSW|WSW|WNW|NNW|NE|SE|SW|NW|N|E|S|W)";
  var MONTH_SRC = "(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)";
  var DIFF_RIGHT = /^\s*(higher|lower|less|more|lighter|stronger|faster|slower)\b/i;
  var BOAT_PREFIX = /\b(SOG|STW|BSP|SMG|SPD)\s*$/i;
  var SPEED_WORDS = /\b(speed\s+over\s+ground|speed\s+through\s+water)\s*$/i;
  var WIND_BEFORE_AT = /\b(winds?|gusts?|breeze|trades?|TWS|AWS|sustained)\b/i;
  var COORD_THEN_COMMA = /[°º].{0,24}[NS]\s+\d+[°º].{0,28}[EW]\s*,\s*$/i;
  var FIX_OPEN = /\bfix\s*[\(]\s*$/i;
  var WAVE_LEFT = /\b(seas?|swells?|waves?|wind-sea|wind sea|\bHs\b|WAM|GFS\s+Wave|significant\s+wave)\b/i;
  var DEPTH_LEFT = /\b(depth|sounding|keel|draught|draft)\b/i;

  function parseRange(s) {
    var parts = String(s).split(/\s*[–—−\-]\s*/);
    var a = parseFloat(parts[0]);
    var b = parts.length > 1 ? parseFloat(parts[1]) : a;
    if (!isFinite(a) || !isFinite(b)) return null;
    return { lo: Math.min(a, b), hi: Math.max(a, b) };
  }

  function sliceLeft(text, start, n) {
    return text.slice(Math.max(0, start - n), start);
  }
  function sliceRight(text, end, n) {
    return text.slice(end, end + n);
  }

  function overlaps(a, b) {
    return !(a.end <= b.start || a.start >= b.end);
  }

  function flagsFor(kind, role, value) {
    var over = false;
    var near = false;
    if (kind === "wave") {
      over = value > WAVE_LIMIT;
      near = !over && value >= WAVE_NEAR && value <= WAVE_LIMIT;
    } else if (role === "gust") {
      over = value > GUST_LIMIT;
      near = !over && value >= GUST_NEAR && value <= GUST_LIMIT;
    } else if (role === "beaufort") {
      /* Force 6+ is already over (upper 27). Force 5 upper is 21 kn, left plain. */
      over = value > SUSTAINED_LIMIT;
    } else {
      over = value > SUSTAINED_LIMIT;
      near = !over && value >= SUSTAINED_NEAR && value <= SUSTAINED_LIMIT;
    }
    return { over: over, near: near };
  }

  function pushSpan(spans, start, end, kind, role, text) {
    if (start < 0 || end <= start) return;
    var raw = text.slice(start, end);
    if (!raw) return;
    var rngSrc = raw;
    if (kind === "wind" && /^[gG]\d/.test(raw)) rngSrc = raw.slice(1);
    else if (/^force\s+/i.test(raw) || /^F\s*\d/i.test(raw)) rngSrc = raw.replace(/^force\s+/i, "").replace(/^F\s*/i, "");
    else rngSrc = raw.replace(/\s*(?:kn|kts|kt|knots|m)\s*$/i, "");
    var rng = parseRange(rngSrc);
    var value = rng ? rng.hi : NaN;
    if (role === "beaufort") {
      var f = parseInt(rngSrc, 10);
      var upper = (f >= 0 && f < BEAUFORT_UPPER.length) ? BEAUFORT_UPPER[f] : NaN;
      value = upper;
    }
    var fl = flagsFor(kind, role, value);
    spans.push({ start: start, end: end, kind: kind, role: role, over: fl.over, near: fl.near, value: value, text: raw });
  }

  function resolveOverlaps(spans) {
    spans.sort(function (a, b) {
      var d = (b.end - b.start) - (a.end - a.start);
      if (d) return d;
      return a.start - b.start;
    });
    var kept = [];
    for (var i = 0; i < spans.length; i++) {
      var ok = true;
      for (var j = 0; j < kept.length; j++) {
        if (overlaps(spans[i], kept[j])) { ok = false; break; }
      }
      if (ok) kept.push(spans[i]);
    }
    kept.sort(function (a, b) { return a.start - b.start; });
    return kept;
  }

  function isAlreadyCovered(spans, start, end) {
    for (var i = 0; i < spans.length; i++) {
      if (start >= spans[i].start && end <= spans[i].end) return true;
    }
    return false;
  }

  function eachRe(re, text, fn) {
    var m;
    re.lastIndex = 0;
    while ((m = re.exec(text))) {
      fn(m);
      if (re.lastIndex === m.index) re.lastIndex++;
    }
  }

  function followsRunTime(right) {
    return /^\s*UTC\b/i.test(right);
  }
  function followsMonth(right) {
    return new RegExp("^\\s*" + MONTH_SRC + "\\b", "i").test(right);
  }
  function followsCoordUnit(right) {
    return /^\s*[°º]/.test(right) || /^\s*[NS]\b/.test(right) || /^\s*[EW]\b/.test(right);
  }
  function followsWeatherOther(right) {
    return /^\s*hPa\b/i.test(right) || /^\s*UTC\b/i.test(right) || /^\s*h\b/i.test(right);
  }

  function classifyKn(text, start, end) {
    var left = sliceLeft(text, start, 100);
    var leftImm = sliceLeft(text, start, 24);
    var right = sliceRight(text, end, 40);

    if (DIFF_RIGHT.test(right)) return null;
    if (BOAT_PREFIX.test(leftImm.replace(/[:\s]+$/, ""))) return null;
    if (SPEED_WORDS.test(left)) return null;
    if (/^\s*(avg|average)\b/i.test(right)) return null;
    if (COORD_THEN_COMMA.test(left)) return null;
    if (FIX_OPEN.test(left)) return null;
    if (/\bat\s*$/i.test(leftImm) && !WIND_BEFORE_AT.test(sliceLeft(text, start, 50))) return null;

    var role = "sustained";
    /* Only the current phrase: "gust 24 kn", "gusts to 25 kn", "33 kn gusts".
       A previous clause ("gusts 22–24. Tue … 14–17 kn") or a following
       ", gusts 30–32" must not retag a sustained figure. */
    if (/\bgusts?\b\s+(?:to\s+)?(?:(?:GFS|IFS|ARPEGE|GEFS|ECMWF|ENS|UKMO|ICON)(?:\s*\/\s*(?:GFS|IFS|ARPEGE|GEFS|ECMWF|ENS|UKMO|ICON))*\s+)?$/i.test(left) ||
        /^\s*gusts?\b/i.test(right) && !/^\s*,/.test(right)) {
      role = "gust";
    }
    return role;
  }

  function classifyM(text, start, end) {
    var left = sliceLeft(text, start, 80);
    var right = sliceRight(text, end, 24);
    if (DEPTH_LEFT.test(left)) return null;
    if (/^\s*(wind|winds|gust|gusts|breeze|trades?)\b/i.test(right)) return null;
    if (WAVE_LEFT.test(left)) return "wave";
    if (/\bHs\s*$/i.test(left)) return "wave";
    if (/\/\s*$/.test(left) && /\bkn\b/i.test(left)) return "wave";
    if (/\bkn\b[^.!]{0,40},\s*$/i.test(left)) return "wave";
    if (/\bbuilding\s+to\s*$/i.test(left)) return "wave";
    if (/^\s*locally\b/i.test(right)) return "wave";
    return null;
  }

  /* In "25 kn / 33 kn / 3 m", the middle figure is the gust limit. */
  function applyLimitTriadRoles(text, spans) {
    var re = new RegExp(
      "(" + RANGE_SRC + ")\\s*(?:kn|kts|kt|knots)\\s*\\/\\s*(" + RANGE_SRC + ")\\s*(?:kn|kts|kt|knots)\\s*\\/\\s*(" + RANGE_SRC + ")\\s*m\\b",
      "gi"
    );
    eachRe(re, text, function (m) {
      var midVal = m[2];
      for (var i = 0; i < spans.length; i++) {
        var s = spans[i];
        if (s.kind !== "wind") continue;
        var body = s.text.replace(/\s*(?:kn|kts|kt|knots)\s*$/i, "");
        if (body === midVal && s.start >= m.index && s.end <= m.index + m[0].length) {
          s.role = "gust";
          var fl = flagsFor(s.kind, s.role, s.value);
          s.over = fl.over;
          s.near = fl.near;
        }
      }
    });
  }


  /* Mark quoted comfort-limit citations with the over-limit box, so the
     advisory (and the same wording in the body) can serve as a legend.
     Only the distinctive 25 kn / 33 kn / 3 m triple, or "your 25 kn / 3 m
     limits" (and a standalone 33 kn in that sentence). Forecast figures
     that happen to be 25 kn (e.g. "19–25 kn", "gusts to 25") stay near/plain. */
  function isRangeSpan(s) {
    var body = s.text.replace(/^[gG]/, "").replace(/\s*(?:kn|kts|kt|knots|m)\s*$/i, "");
    return /[–—−\-]/.test(body);
  }
  function isExactLimitSpan(s) {
    if (isRangeSpan(s) || s.role === "beaufort") return false;
    if (s.kind === "wave") return s.value === WAVE_LIMIT;
    if (s.role === "gust") return s.value === GUST_LIMIT;
    return s.value === SUSTAINED_LIMIT;
  }
  function markLegend(s) {
    s.over = true;
    s.near = false;
    s.legend = true;
  }
  function sentenceBounds(text, index) {
    var start = 0, end = text.length, i;
    for (i = index; i >= 0; i--) {
      if (/[.!?;]/.test(text.charAt(i))) { start = i + 1; break; }
    }
    for (i = index; i < text.length; i++) {
      if (/[.!?;]/.test(text.charAt(i))) { end = i; break; }
    }
    return { start: start, end: end };
  }
  function applyLimitLegend(text, spans) {
    var kn = "(?:kn|kts|kt|knots)";
    var sN = String(SUSTAINED_LIMIT);
    var gN = String(GUST_LIMIT);
    var wN = String(WAVE_LIMIT) + "(?:\\.0)?";
    function markInside(from, to) {
      for (var i = 0; i < spans.length; i++) {
        var s = spans[i];
        if (s.start >= from && s.end <= to && isExactLimitSpan(s)) markLegend(s);
      }
    }
    eachRe(new RegExp("(?:your\\s+)?" + sN + "\\s*" + kn + "\\s*\\/\\s*" + gN + "\\s*" + kn + "\\s*\\/\\s*" + wN + "\\s*m\\b", "gi"), text, function (m) {
      markInside(m.index, m.index + m[0].length);
    });
    eachRe(new RegExp("(?:your\\s+)?" + sN + "\\s*" + kn + "\\s*\\/\\s*" + wN + "\\s*m\\s+limits?\\b", "gi"), text, function (m) {
      markInside(m.index, m.index + m[0].length);
      var sen = sentenceBounds(text, m.index);
      for (var i = 0; i < spans.length; i++) {
        var s = spans[i];
        if (s.start >= sen.start && s.end <= sen.end && !isRangeSpan(s) &&
            s.kind === "wind" && s.value === GUST_LIMIT) {
          s.role = "gust";
          markLegend(s);
        }
      }
    });
  }

  function addBareWind(text, spans, start, end, role) {
    if (start < 0 || end <= start) return;
    if (isAlreadyCovered(spans, start, end)) return;
    var right = sliceRight(text, end, 24);
    if (followsRunTime(right) || followsMonth(right) || followsCoordUnit(right) || followsWeatherOther(right)) return;
    if (DIFF_RIGHT.test(right)) return;
    if (/^\s*(?:kn|kts|kt|knots)\s+(higher|lower|less|more)\b/i.test(right)) return;
    pushSpan(spans, start, end, "wind", role || "sustained", text);
  }

  function findWxSpans(text) {
    var spans = [];
    if (!text) return spans;

    /* Beaufort: "force 8", "F8". */
    eachRe(/\bforce\s*([0-9]|1[0-2])\b/gi, text, function (m) {
      pushSpan(spans, m.index, m.index + m[0].length, "wind", "beaufort", text);
    });
    eachRe(/\bF\s*([1-9]|1[0-2])\b/g, text, function (m) {
      if (isAlreadyCovered(spans, m.index, m.index + m[0].length)) return;
      /* Avoid random F+digit like flight numbers; only if wind words sit nearby. */
      var around = text.slice(Math.max(0, m.index - 40), m.index + m[0].length + 16);
      if (!/\b(force|wind|winds|gusts?|gale|warning|Beaufort)\b/i.test(around) &&
          !new RegExp("\\b" + COMPASS_SRC + "\\s+$", "i").test(text.slice(Math.max(0, m.index - 8), m.index))) {
        return;
      }
      pushSpan(spans, m.index, m.index + m[0].length, "wind", "beaufort", text);
    });

    /* Gust shorthand: "g23". */
    eachRe(/\bg(\d+(?:\.\d+)?)\b/g, text, function (m) {
      pushSpan(spans, m.index, m.index + m[0].length, "wind", "gust", text);
    });

    /* Number or range + kn / knots. */
    eachRe(new RegExp(RANGE_SRC + "\\s*(?:kn|kts|kt|knots)\\b", "gi"), text, function (m) {
      var role = classifyKn(text, m.index, m.index + m[0].length);
      if (!role) return;
      pushSpan(spans, m.index, m.index + m[0].length, "wind", role, text);
    });

    /* Number or range + m (metres of sea, not nm / mm). */
    eachRe(new RegExp(RANGE_SRC + "\\s*m\\b", "gi"), text, function (m) {
      if (classifyM(text, m.index, m.index + m[0].length) !== "wave") return;
      pushSpan(spans, m.index, m.index + m[0].length, "wave", "wave", text);
    });

    applyLimitTriadRoles(text, spans);

    /* Gust lists without units: "gusts GFS 13, IFS 17–19, ARPEGE 19". */
    var gustList = new RegExp(
      "\\bgusts?\\s+(?!run\\b)(?:to\\s+)?(?:(?:" + MODEL_SRC + "\\s+)?)(" + RANGE_SRC + ")((?:\\s*,\\s*(?:" + MODEL_SRC + "\\s+)?(?:" + RANGE_SRC + "))*)",
      "gi"
    );
    eachRe(gustList, text, function (m) {
      var chunk = m[0];
      var base = m.index;
      var piece = new RegExp("(?:\\b(?:to\\s+)?(?:(?:" + MODEL_SRC + "\\s+)?))(" + RANGE_SRC + ")", "gi");
      var p;
      while ((p = piece.exec(chunk))) {
        var a = base + p.index + (p[0].length - p[1].length);
        var b = a + p[1].length;
        if (!RANGE_RE.test(p[1])) continue;
        addBareWind(text, spans, a, b, "gust");
      }
    });

    /* p10 / p90 / median (ensemble wind). Skip if followed by a month (dates). */
    eachRe(new RegExp("\\b(?:p10|p90|median)\\s+(" + RANGE_SRC + ")", "gi"), text, function (m) {
      var a = m.index + m[0].length - m[1].length;
      var b = a + m[1].length;
      addBareWind(text, spans, a, b, "sustained");
    });

    /* Model + bare range in a wind continuation: "GFS 15–20", "ENS 15–19".
       Single numbers only when followed by (p10|p90). */
    var modelFig = new RegExp("\\b(?:" + MODEL_SRC + ")\\s+(" + RANGE_SRC + ")", "g");
    eachRe(modelFig, text, function (m) {
      var a = m.index + m[0].length - m[1].length;
      var b = a + m[1].length;
      var right = sliceRight(text, b, 16);
      var isRange = /[–—−\-]/.test(m[1]);
      if (!isRange && !/^\s*[\(]\s*p(?:10|90)\b/i.test(right)) return;
      /* Don't treat run times or dates as wind. */
      addBareWind(text, spans, a, b, "sustained");
    });

    applyLimitLegend(text, spans);
    return resolveOverlaps(spans);
  }

  function appendHighlighted(el, text) {
    var spans = findWxSpans(text);
    if (!spans.length) {
      el.textContent = text;
      return;
    }
    var pos = 0;
    for (var i = 0; i < spans.length; i++) {
      var s = spans[i];
      if (s.start > pos) el.appendChild(document.createTextNode(text.slice(pos, s.start)));
      var mark = document.createElement("span");
      mark.className = "wx " + (s.kind === "wave" ? "wx-wave" : "wx-wind") + (s.over ? " wx-over" : (s.near ? " wx-near" : ""));
      if (s.role) mark.setAttribute("data-wx", s.role);
      mark.textContent = s.text;
      el.appendChild(mark);
      pos = s.end;
    }
    if (pos < text.length) el.appendChild(document.createTextNode(text.slice(pos)));
  }

  function el(tag, cls, text, highlight) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) {
      if (highlight) appendHighlighted(n, text);
      else n.textContent = text;
    }
    return n;
  }

  var REFRESH_MS = 15 * 60 * 1000;

  function render(doc) {
    var node = document.getElementById("briefing");
    if (!node) return;
    node.textContent = "";
    if (!doc || !doc.title || !Array.isArray(doc.sections) || !doc.sections.length) {
      node.hidden = true;
      return;
    }
    node.appendChild(el("p", "label", "Briefing"));
    node.appendChild(el("h2", "display", doc.title));
    if (doc.updatedText) node.appendChild(el("p", "briefing-updated", doc.updatedText));
    if (doc.header) node.appendChild(el("p", "briefing-header", doc.header, true));
    if (doc.timeLine) node.appendChild(el("p", "briefing-timeline", doc.timeLine, true));
    doc.sections.forEach(function (s) {
      var sec = el("div", "briefing-sec");
      var h = el("div", "briefing-sec-h");
      if (s.emoji) h.appendChild(el("span", "briefing-ico", s.emoji));
      h.appendChild(el("span", "briefing-sec-title", s.title || ""));
      sec.appendChild(h);
      var ul = document.createElement("ul");
      (s.bullets || []).forEach(function (b) {
        ul.appendChild(el("li", "", b, true));
      });
      if (ul.childNodes.length) sec.appendChild(ul);
      node.appendChild(sec);
    });
    if (doc.advisory) {
      var adv = el("div", "briefing-advisory");
      var ah = el("div", "briefing-sec-h");
      ah.appendChild(el("span", "briefing-sec-title", "Advisory"));
      adv.appendChild(ah);
      adv.appendChild(el("p", "", doc.advisory, true));
      node.appendChild(adv);
    }
    node.hidden = false;
  }

  function load() {
    var node = document.getElementById("briefing");
    if (!node) return Promise.resolve();
    return fetch("briefing/briefing.json?t=" + Date.now(), { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { render(d); })
      .catch(function () { /* leave hidden if it never loaded */ });
  }

  if (typeof document !== "undefined") {
    var rootNode = document.getElementById("briefing");
    if (rootNode) {
      load();
      setInterval(load, REFRESH_MS);
    }
  }

  var api = { findWxSpans: findWxSpans, appendHighlighted: appendHighlighted, render: render, limits: {
    sustained: SUSTAINED_LIMIT, gust: GUST_LIMIT, wave: WAVE_LIMIT,
    sustainedNear: SUSTAINED_NEAR, gustNear: GUST_NEAR, waveNear: WAVE_NEAR
  } };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.DiscovolanteBriefing = api;
})(typeof window !== "undefined" ? window : (typeof global !== "undefined" ? global : this));
