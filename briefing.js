/* Current weather briefing. Reads briefing/briefing.json into #briefing.
 * Wind and wave figures are coloured in the renderer. Near-limit values
 * go orange (no box); over-limit values also get a background box.
 * Limits: sustained 25 kn, gusts 33 kn, seas 3 m (over when the upper end
 * is strictly above the limit). Near: sustained 22–25 kn, gusts 29–33 kn,
 * seas 2.5–3.0 m. Beaufort has no orange tier (force 5 stays plain; force 6+ boxed).
 * Citations of the comfort limits themselves (the 25 kn / 33 kn / 3 m triple,
 * or "your … limits") use the same over-limit box, as a legend.
 *
 * Italian: the matcher also reads Italian context words (vento, raffiche, nodi,
 * mare, onda, moto ondoso, Hs, forza N, ...) and decimal commas ("14,5 nodi").
 * Italian text is normalised to decimal points for matching only; spans keep the
 * original characters. English matching is unchanged.
 * Spanish: the same, with viento, rachas, nudos, mar / olas / oleaje / mar de fondo, altura
 * significativa, fuerza N (decimal commas too). Spanish "mar" is also Tuesday ("mar 8 dic");
 * the Spanish text writes "martes" in full so that it never reads as the sea.
 * The briefing text itself comes from briefing/briefing.json (English) and, for
 * other languages, from briefing/briefing.<lang>.json, which is used only while its
 * fingerprint equals that of the English briefing it translates.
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

  var KN = "(?:kn|kts|kt|knots|nodi|nodo|nudos|nudo)";
  var CUR_LANG = "en";
  var RANGE_SRC = "\\d+(?:\\.\\d+)?(?:\\s*[–—−\\-]\\s*\\d+(?:\\.\\d+)?)?";
  var RANGE_RE = new RegExp("^" + RANGE_SRC + "$");
  var MODEL_SRC = "(?:GFS|IFS|ARPEGE|GEFS|ECMWF|ENS|UKMO|ICON)(?:\\s*/\\s*(?:GFS|IFS|ARPEGE|GEFS|ECMWF|ENS|UKMO|ICON))*";
  var COMPASS_SRC = "(?:NNE|ENE|ESE|SSE|SSW|WSW|WNW|NNW|NNO|ONO|OSO|SSO|NE|SE|SW|NW|NO|SO|N|E|S|W|O)";
  var MONTH_SRC = "(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?|gen(?:naio)?|feb(?:braio)?|mar(?:zo)?|apr(?:ile)?|mag(?:gio)?|giu(?:gno)?|lug(?:lio)?|ago(?:sto)?|set(?:tembre)?|ott(?:obre)?|nov(?:embre)?|dic(?:embre)?|ene(?:ro)?|abr(?:il)?|may(?:o)?|ago(?:sto)?|sep(?:t(?:iembre)?)?|set(?:iembre)?|oct(?:ubre)?|nov(?:iembre)?|dic(?:iembre)?)";
  var DIFF_RIGHT = /^\s*(higher|lower|less|more|lighter|stronger|faster|slower|più|meno|superior[ei]|inferior[ei]|maggior[ei]|minor[ei]|más|menos|superior(?:es)?|inferior(?:es)?|mayor(?:es)?|menor(?:es)?)(?![a-zà-úñ])/i;
  var BOAT_PREFIX = /\b(SOG|STW|BSP|SMG|SPD|VSF|RSF|VP|VPR)\)?\s*$/i;
  var SPEED_WORDS = /\b(speed\s+over\s+ground|speed\s+through\s+water)\s*$/i;
  var SPEED_WORDS_IT = /velocit[àa]\s+(?:sul\s+fondo|al\s+fondo|propria|in\s+acqua|della\s+barca|barca|media|di\s+crociera|di\s+avanzamento|massima)(?:\s*\([^)]*\))?[:\s]*$/i;
  var SPEED_WORDS_ES = /velocidad\s+(?:sobre\s+el\s+fondo|al\s+fondo|propia|del\s+barco|a\s+través\s+del\s+agua|en\s+el\s+agua|media|de\s+crucero|de\s+avance|máxima)(?:\s*\([^)]*\))?[:\s]*$/i;
  var WIND_BEFORE_AT = /\b(winds?|gusts?|breeze|trades?|TWS|AWS|sustained|vento|venti|raffica|raffiche|brezza|alisei|sostenut[oi]|viento|vientos|racha|rachas|brisa|alisios|sostenid[oa]s?)\b/i;
  var COORD_THEN_COMMA = /[°º].{0,24}[NS]\s+\d+[°º].{0,28}[EWO]\s*,\s*$/i;
  var FIX_OPEN = /\bfix\s*[\(]\s*$/i;
  var FIX_OPEN_ES = /(?:posici[oó]n|situaci[oó]n|\bfix)\b[^.;()]{0,60}\(\s*$/i;
  var FIX_OPEN_IT = /(?:punto\s+nave|\bfix)\b[^.;()]{0,60}\(\s*$/i;
  var WAVE_LEFT = /\b(seas?|swells?|waves?|wind-sea|wind sea|\bHs\b|WAM|GFS\s+Wave|significant\s+wave|mare|mari|onda|onde|moto\s+ondoso|mare\s+vivo|mare\s+lungo|onda\s+lunga|ondulazione|stato\s+del\s+mare|altezza\s+(?:significativa\s+)?d['’]onda)\b/i;
  /* Spanish only ("mar" is also Tuesday in Italian and March in English) */
  var WAVE_LEFT_ES = /\b(?:mar|mares|marejada|ola|olas|oleaje|mar\s+de\s+(?:viento|fondo|leva)|estado\s+de\s+la\s+mar|altura\s+(?:significativa\s+)?de\s+(?:las?\s+)?olas?|altura\s+significativa)\b/i;
  var DEPTH_LEFT = /\b(depth|sounding|keel|draught|draft|fondale|scandaglio|chiglia|pescaggio|profondit|profundidad|sonda|quilla|calado)/i;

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
    else if (/^(?:force|forza|fuerza)\s*\d/i.test(raw) || /^F\s*\d/i.test(raw)) rngSrc = raw.replace(/^(?:force|forza|fuerza)\s*/i, "").replace(/^F\s*/i, "");
    else rngSrc = raw.replace(/\s*(?:kn|kts|kt|knots|nodi|nodo|nudos|nudo|m)\s*$/i, "");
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
    return /^\s*[°º]/.test(right) || /^\s*[NS]\b/.test(right) || /^\s*[EWO]\b/.test(right);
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
    if (SPEED_WORDS.test(left) || SPEED_WORDS_IT.test(left) || SPEED_WORDS_ES.test(left)) return null;
    if (/^\s*(avg|average|in\s+media|di\s+media|de\s+media|en\s+promedio|de\s+promedio)(?![a-zà-úñ])/i.test(right)) return null;
    if (COORD_THEN_COMMA.test(left)) return null;
    if (FIX_OPEN.test(left) || FIX_OPEN_IT.test(left) || FIX_OPEN_ES.test(left)) return null;
    if ((CUR_LANG !== "en" ? /\b(?:at|a)\s*$/i : /\bat\s*$/i).test(leftImm) && !WIND_BEFORE_AT.test(sliceLeft(text, start, 50))) return null;

    var role = "sustained";
    /* Only the current phrase: "gust 24 kn", "gusts to 25 kn", "33 kn gusts".
       A previous clause ("gusts 22–24. Tue … 14–17 kn") or a following
       ", gusts 30–32" must not retag a sustained figure. */
    if (/\b(?:gusts?|raffic(?:a|he)|rachas?)\b:?\s+(?:(?:GFS|IFS|ARPEGE|GEFS|ECMWF|ENS|UKMO|ICON)(?:\s*\/\s*(?:GFS|IFS|ARPEGE|GEFS|ECMWF|ENS|UKMO|ICON))*\s+)?(?:(?:to|fino\s+a|a|di|hasta|de)\s+)?(?:(?:GFS|IFS|ARPEGE|GEFS|ECMWF|ENS|UKMO|ICON)(?:\s*\/\s*(?:GFS|IFS|ARPEGE|GEFS|ECMWF|ENS|UKMO|ICON))*\s+)?$/i.test(left) ||
        /^\s*(?:di\s+|de\s+)?(?:gusts?|raffic(?:a|he)|rachas?)\b/i.test(right) && !/^\s*,/.test(right)) {
      role = "gust";
    }
    return role;
  }

  function classifyM(text, start, end) {
    var left = sliceLeft(text, start, 80);
    var right = sliceRight(text, end, 24);
    if (DEPTH_LEFT.test(left)) return null;
    if (/^\s*(wind|winds|gust|gusts|breeze|trades?|vento|venti|raffica|raffiche|brezza|alisei|viento|vientos|racha|rachas|brisa|alisios)\b/i.test(right)) return null;
    if (WAVE_LEFT.test(left) || (CUR_LANG === "es" && WAVE_LEFT_ES.test(left))) return "wave";
    if (/\bHs\s*$/i.test(left)) return "wave";
    if (/\/\s*$/.test(left) && /\b(?:kn|nodi|nudos)\b/i.test(left)) return "wave";
    if (/\b(?:kn|nodi|nudos)\b[^.!]{0,40},\s*$/i.test(left)) return "wave";
    if (/\bbuilding\s+to\s*$/i.test(left)) return "wave";
    if (/(?:in\s+(?:aumento|crescita)\s+(?:fino\s+)?a|(?:sale|salgono|cresce|crescono)\s+(?:fino\s+)?a|crescendo\s+fino\s+a|en\s+aumento\s+hasta|subiendo\s+hasta|creciendo\s+hasta|(?:sube|suben|crece|crecen|aumenta|aumentan)\s+(?:hasta|a))\s*$/i.test(left)) return "wave";
    if (/^\s*(?:locally|localmente|en\s+algunos\s+puntos)\b/i.test(right)) return "wave";
    return null;
  }

  /* In "25 kn / 33 kn / 3 m", the middle figure is the gust limit. */
  function applyLimitTriadRoles(text, spans) {
    var re = new RegExp(
      "(" + RANGE_SRC + ")\\s*" + KN + "\\s*\\/\\s*(" + RANGE_SRC + ")\\s*" + KN + "\\s*\\/\\s*(" + RANGE_SRC + ")\\s*m\\b",
      "gi"
    );
    eachRe(re, text, function (m) {
      var midVal = m[2];
      for (var i = 0; i < spans.length; i++) {
        var s = spans[i];
        if (s.kind !== "wind") continue;
        var body = s.text.replace(/\s*(?:kn|kts|kt|knots|nodi|nodo|nudos|nudo)\s*$/i, "");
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
    var body = s.text.replace(/^[gG]/, "").replace(/\s*(?:kn|kts|kt|knots|nodi|nodo|nudos|nudo|m)\s*$/i, "");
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
    var kn = KN;
    var YOUR = "(?:your\\s+|i\\s+(?:vostri|tuoi|nostri)\\s+|(?:vuestros|tus|nuestros|sus)\\s+)?";
    var sN = String(SUSTAINED_LIMIT);
    var gN = String(GUST_LIMIT);
    var wN = String(WAVE_LIMIT) + "(?:\\.0)?";
    function markInside(from, to) {
      for (var i = 0; i < spans.length; i++) {
        var s = spans[i];
        if (s.start >= from && s.end <= to && isExactLimitSpan(s)) markLegend(s);
      }
    }
    eachRe(new RegExp(YOUR + sN + "\\s*" + kn + "\\s*\\/\\s*" + gN + "\\s*" + kn + "\\s*\\/\\s*" + wN + "\\s*m\\b", "gi"), text, function (m) {
      markInside(m.index, m.index + m[0].length);
    });
    eachRe(new RegExp("(?:" + YOUR + sN + "\\s*" + kn + "\\s*\\/\\s*" + wN + "\\s*m\\s+limits?\\b)|(?:\\b(?:limit[ie]|l[ií]mites?)\\s*(?:di\\s+|de\\s+|\\(\\s*)?" + sN + "\\s*" + kn + "\\s*\\/\\s*" + wN + "\\s*m\\b)", "gi"), text, function (m) {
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
    if (/^\s*(?:kn|kts|kt|knots|nodi|nodo|nudos|nudo)\s+(higher|lower|less|more|più|meno)(?![a-zà-ù])/i.test(right)) return;
    pushSpan(spans, start, end, "wind", role || "sustained", text);
  }

  function findWxSpans(orig, lang) {
    var spans = [];
    if (!orig) return spans;
    CUR_LANG = lang || "en";
    /* Italian writes decimals with a comma: match on a same-length copy with points. */
    var text = CUR_LANG === "en" ? orig : orig.replace(/(\d),(\d)/g, "$1.$2");

    /* Beaufort: "force 8", "F8". */
    eachRe(/\b(?:force|forza|fuerza)\s*([0-9]|1[0-2])\b/gi, text, function (m) {
      pushSpan(spans, m.index, m.index + m[0].length, "wind", "beaufort", text);
    });
    eachRe(/\bF\s*([1-9]|1[0-2])\b/g, text, function (m) {
      if (isAlreadyCovered(spans, m.index, m.index + m[0].length)) return;
      /* Avoid random F+digit like flight numbers; only if wind words sit nearby. */
      var around = text.slice(Math.max(0, m.index - 40), m.index + m[0].length + 16);
      if (!/\b(force|forza|fuerza|wind|winds|vento|venti|viento|vientos|gusts?|raffica|raffiche|racha|rachas|gale|burrasca|temporal|warning|avviso|aviso|allerta|alerta|Beaufort)\b/i.test(around) &&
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
    eachRe(new RegExp(RANGE_SRC + "\\s*" + KN + "\\b", "gi"), text, function (m) {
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
      "\\b(?:gusts?|raffic(?:a|he)|rachas?)\\b:?\\s+(?!run\\b)(?:(?:to|fino\\s+a|hasta|de)\\s+)?(?:(?:" + MODEL_SRC + "\\s+)?)(" + RANGE_SRC + ")((?:\\s*,\\s*(?:" + MODEL_SRC + "\\s+)?(?:" + RANGE_SRC + "))*)",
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
    eachRe(new RegExp("\\b(?:p10|p90|median|mediana)\\s+(" + RANGE_SRC + ")", "gi"), text, function (m) {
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
    var out = resolveOverlaps(spans);
    for (var k = 0; k < out.length; k++) out[k].text = orig.slice(out[k].start, out[k].end);
    return out;
  }

  function appendHighlighted(el, text) {
    var spans = findWxSpans(text, window.DV && !DV.en ? DV.lang : "en");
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
  var BRIEFING_URL = "briefing/briefing.json";
  var T = function (k, v) { return window.DV ? DV.t(k, v) : k; };
  var LANG = function () { return window.DV ? DV.lang : "en"; };

  /* The English strings a translation depends on, in a fixed order (the same order
     i18n_tool.py fingerprints). */
  function sourceStrings(doc) {
    var a = [doc.title, doc.header, doc.timeLine, doc.updatedText, doc.advisory];
    (doc.sections || []).forEach(function (s) {
      a.push(s.id, s.title);
      (s.bullets || []).forEach(function (b) { a.push(b); });
      if (Array.isArray(s.blocks) && s.blocks.length) {
        a.push("blocks");
        blockStrings(s.blocks).forEach(function (x) { a.push(x); });
      }
    });
    return a;
  }
  /* Translatable strings of a section's blocks, fixed order (same as i18n_tool.block_strings). */
  function blockStrings(blocks) {
    var a = [];
    (blocks || []).forEach(function (b) {
      if (!b || typeof b !== "object") return;
      a.push(b.type || "");
      if (b.type === "table") {
        a.push(b.caption || "");
        (b.head || []).forEach(function (h) { a.push(h); });
        (b.rows || []).forEach(function (r) { (r.cells || []).forEach(function (c) { a.push(c && c.text || ""); }); });
      } else if (b.type === "callout") {
        a.push(b.lead || ""); a.push(b.text || "");
      } else if (b.type === "timeline") {
        a.push(b.caption || "");
        (b.steps || []).forEach(function (st) { a.push(st.when || ""); a.push(st.text || ""); });
      }
    });
    return a;
  }
  function str(x) { return typeof x === "string" ? x : null; }
  /* Merge one translated block onto the English block; null if it does not fit (English is kept). */
  function mergeBlock(en, tr) {
    if (!tr || typeof tr !== "object" || (tr.type && tr.type !== en.type)) return null;
    var out = JSON.parse(JSON.stringify(en));
    if (en.type === "table") {
      if (!Array.isArray(tr.rows) || tr.rows.length !== (en.rows || []).length) return null;
      if (tr.caption != null && str(tr.caption) == null) return null;
      if (en.caption && !tr.caption) return null;
      if (tr.caption != null) out.caption = tr.caption;
      if (tr.head != null) {
        if (!Array.isArray(tr.head) || tr.head.length !== (en.head || []).length) return null;
        out.head = tr.head.map(function (h) { return String(h); });
      }
      for (var i = 0; i < en.rows.length; i++) {
        var tr_r = tr.rows[i];
        var cells = tr_r && (Array.isArray(tr_r) ? tr_r : tr_r.cells);
        if (!Array.isArray(cells) || cells.length !== en.rows[i].cells.length) return null;
        for (var j = 0; j < cells.length; j++) {
          var t = cells[j] && typeof cells[j] === "object" ? cells[j].text : cells[j];
          if (typeof t !== "string" || (!t && en.rows[i].cells[j].text)) return null;
          out.rows[i].cells[j].text = t;
        }
      }
      return out;
    }
    if (en.type === "callout") {
      if (typeof tr.lead !== "string" || !tr.lead) return null;
      if (en.text && (typeof tr.text !== "string" || !tr.text)) return null;
      out.lead = tr.lead;
      if (typeof tr.text === "string") out.text = tr.text;
      return out;
    }
    if (en.type === "timeline") {
      if (!Array.isArray(tr.steps) || tr.steps.length !== (en.steps || []).length) return null;
      if (en.caption && !tr.caption) return null;
      if (typeof tr.caption === "string") out.caption = tr.caption;
      for (var k = 0; k < en.steps.length; k++) {
        var st = tr.steps[k];
        if (!st || typeof st.when !== "string" || typeof st.text !== "string") return null;
        out.steps[k].when = st.when;
        out.steps[k].text = st.text;
      }
      return out;
    }
    return null;
  }
  /* Overlay the sidecar translation on the English doc, only if it belongs to exactly
     this English briefing (fingerprint) and has the same shape. Otherwise keep the
     English text and flag it, so Italian figures can never sit next to newer English data. */
  function translateDoc(doc, side) {
    var out = Object.assign({}, doc);
    var d = side && side.doc;
    var ok = !!(d && side.fp === DV.fp(sourceStrings(doc)) && Array.isArray(d.sections) &&
      d.sections.length === doc.sections.length);
    if (ok) {
      doc.sections.forEach(function (s, i) {
        if (d.sections[i].id !== s.id || (d.sections[i].bullets || []).length !== (s.bullets || []).length) ok = false;
      });
    }
    if (!ok) {
      out._untranslated = true;
      return out;
    }
    ["title", "header", "advisory"].forEach(function (k) {
      if (d[k] != null) out[k] = d[k];
    });
    out.sections = doc.sections.map(function (s, i) {
      var o = Object.assign({}, s, { title: d.sections[i].title, bullets: d.sections[i].bullets });
      if (Array.isArray(s.blocks) && s.blocks.length) {
        var tb = d.sections[i].blocks;
        o.blocks = s.blocks.map(function (b, j) {
          var m = Array.isArray(tb) ? mergeBlock(b, tb[j]) : null;
          return m || b; /* missing or unfit translation: English for that block */
        });
      }
      return o;
    });
    return out;
  }


  function renderItems(sec, s, blocks, doc) {
    var bullets = s.bullets || [];
    var items = Array.isArray(s.items) && s.items.length ? s.items : null;
    if (!items) {
      items = bullets.map(function (_b, i) { return { t: "b", i: i }; })
        .concat(blocks.map(function (_b, i) { return { t: "k", i: i }; }));
    }
    var ul = null;
    var seenB = {}, seenK = {};
    function li(i) {
      if (seenB[i] || bullets[i] == null) return;
      seenB[i] = true;
      if (!ul) { ul = document.createElement("ul"); sec.appendChild(ul); }
      ul.appendChild(el("li", "", DV.rewriteTimes(bullets[i], doc.utc), true));
    }
    items.forEach(function (it) {
      if (!it) return;
      if (it.t === "b") { li(it.i); return; }
      var b = blocks[it.i];
      if (!b || seenK[it.i]) return;
      seenK[it.i] = true;
      ul = null;
      var n = renderBlock(b, doc);
      if (n) sec.appendChild(n);
    });
    bullets.forEach(function (_b, i) { li(i); });
  }

  function captionNode(text, doc) {
    if (!text) return null;
    return el("p", "bb-caption", DV.rewriteTimes(text, doc.utc));
  }

  function renderBlock(b, doc) {
    try {
      if (b.type === "table") return renderTable(b, doc);
      if (b.type === "callout") return renderCallout(b, doc);
      if (b.type === "timeline") return renderTimeline(b, doc);
    } catch (e) { /* a broken block is skipped, never the briefing */ }
    return null;
  }

  function renderTable(b, doc) {
    var wrap = el("div", "bb bb-table-wrap" + (b.style === "decision" ? " bb-decision" : ""));
    var cap = captionNode(b.caption, doc);
    if (cap) wrap.appendChild(cap);
    var scroll = el("div", "bb-scroll");
    var table = el("table", "bb-table");
    if (Array.isArray(b.head) && b.head.length) {
      var thead = document.createElement("thead");
      var hr = document.createElement("tr");
      b.head.forEach(function (h) {
        var th = el("th", "", DV.rewriteTimes(String(h), doc.utc));
        th.setAttribute("scope", "col");
        hr.appendChild(th);
      });
      thead.appendChild(hr);
      table.appendChild(thead);
    }
    var tb = document.createElement("tbody");
    (b.rows || []).forEach(function (r) {
      var tr = document.createElement("tr");
      if (r.hl) tr.className = "bb-hl";
      (r.cells || []).forEach(function (c) {
        var td = el("td", c && c.red ? "bb-red" : "", DV.rewriteTimes(String((c && c.text) || ""), doc.utc));
        tr.appendChild(td);
      });
      tb.appendChild(tr);
    });
    table.appendChild(tb);
    scroll.appendChild(table);
    wrap.appendChild(scroll);
    try { if (typeof document !== "undefined" && document.body) makeExpandable(wrap); } catch (e) {}
    return wrap;
  }

  /* Expandable tables (from 14 Dec 2026): every briefing table can be opened full-screen,
     so it can be read whole, e.g. on a phone turned sideways. Rendering only; the
     briefing JSON is unchanged. */
  var EXPAND_STR = {
    en: { tap: "Tap to expand", click: "Click to expand", rotate: "Turn your phone sideways to see it in full", close: "Close", title: "Table" },
    it: { tap: "Tocca per ingrandire", click: "Clicca per ingrandire", rotate: "Ruota il telefono in orizzontale per vederla tutta", close: "Chiudi", title: "Tabella" },
    es: { tap: "Toca para ampliar", click: "Haz clic para ampliar", rotate: "Gira el tel\u00e9fono en horizontal para verla completa", close: "Cerrar", title: "Tabla" }
  };
  function XS(k) {
    var d = EXPAND_STR[LANG()] || EXPAND_STR.en;
    return d[k] || EXPAND_STR.en[k];
  }
  var EXPAND_ICON = '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2H2v4M10 2h4v4M6 14H2v-4M10 14h4v-4"/></svg>';

  var lb = null;          /* overlay elements */
  var lbOpener = null;    /* the table wrapper that opened it */
  var lbPushed = false;   /* we added a history entry, so Back closes the overlay */
  var lbScrollY = 0;

  function buildLightbox() {
    if (lb) return lb;
    var o = el("div", "bb-lightbox briefing");
    o.hidden = true;
    o.setAttribute("role", "dialog");
    o.setAttribute("aria-modal", "true");
    var panel = el("div", "bb-lb-panel");
    var bar = el("div", "bb-lb-bar");
    var cap = el("p", "bb-lb-caption");
    cap.id = "bb-lb-title";
    o.setAttribute("aria-labelledby", cap.id);
    var close = document.createElement("button");
    close.type = "button";
    close.className = "bb-lb-close";
    close.innerHTML = '<svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 3l10 10M13 3L3 13"/></svg>';
    bar.appendChild(cap);
    bar.appendChild(close);
    var hint = el("p", "bb-lb-rotate");
    var body = el("div", "bb-lb-body");
    body.setAttribute("tabindex", "0");
    panel.appendChild(bar);
    panel.appendChild(hint);
    panel.appendChild(body);
    o.appendChild(panel);
    document.body.appendChild(o);
    lb = { o: o, panel: panel, cap: cap, close: close, hint: hint, body: body };
    close.addEventListener("click", function () { requestClose(); });
    o.addEventListener("click", function (e) { if (e.target === o) requestClose(); });
    document.addEventListener("keydown", function (e) {
      if (!lb || lb.o.hidden) return;
      if (e.key === "Escape" || e.key === "Esc") { e.preventDefault(); requestClose(); return; }
      if (e.key === "Tab") {
        var f = [lb.close, lb.body];
        var i = f.indexOf(document.activeElement);
        e.preventDefault();
        f[(i + (e.shiftKey ? f.length - 1 : 1) + f.length) % f.length].focus();
      }
    });
    window.addEventListener("popstate", function () {
      if (lb && !lb.o.hidden && lbPushed) { lbPushed = false; hideLightbox(); }
    });
    document.addEventListener("fullscreenchange", function () {
      if (!document.fullscreenElement) { try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (e) {} }
    });
    return lb;
  }

  function tryLandscape() {
    /* Best effort on touch screens: fullscreen, then lock landscape. Fails silently. */
    try {
      if (!window.matchMedia || !matchMedia("(pointer: coarse)").matches) return;
      var root = document.documentElement;
      var req = root.requestFullscreen || root.webkitRequestFullscreen;
      if (!req || !(document.fullscreenEnabled || document.webkitFullscreenEnabled)) return;
      var p = req.call(root, { navigationUI: "hide" });
      if (p && p.then) p.then(function () {
        try { if (screen.orientation && screen.orientation.lock) { var q = screen.orientation.lock("landscape"); if (q && q.catch) q.catch(function () {}); } } catch (e) {}
      }, function () {});
    } catch (e) {}
  }
  function exitFs() {
    try {
      if (document.fullscreenElement && document.exitFullscreen) { var p = document.exitFullscreen(); if (p && p.catch) p.catch(function () {}); }
      if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock();
    } catch (e) {}
  }

  function openLightbox(wrap) {
    var src = wrap.querySelector("table.bb-table");
    if (!src) return;
    var L = buildLightbox();
    var capEl = wrap.querySelector(".bb-caption");
    L.cap.textContent = capEl ? capEl.textContent : XS("title");
    L.close.setAttribute("aria-label", XS("close"));
    L.close.setAttribute("title", XS("close"));
    L.hint.textContent = XS("rotate");
    L.body.setAttribute("aria-label", L.cap.textContent);
    L.body.textContent = "";
    var clone = src.cloneNode(true);
    clone.classList.add("bb-table-full");
    clone.removeAttribute("id");
    if (wrap.classList.contains("bb-decision")) clone.classList.add("bb-decision-table");
    L.body.appendChild(clone);
    lbOpener = wrap;
    lbScrollY = window.pageYOffset || 0;
    L.o.hidden = false;
    document.documentElement.classList.add("bb-lb-open");
    document.body.classList.add("bb-lb-open");
    try { history.pushState({ bbLightbox: 1 }, ""); lbPushed = true; } catch (e) { lbPushed = false; }
    tryLandscape();
    setTimeout(function () { try { L.close.focus({ preventScroll: true }); } catch (e) { L.close.focus(); } }, 0);
  }

  function hideLightbox() {
    if (!lb || lb.o.hidden) return;
    lb.o.hidden = true;
    lb.body.textContent = "";
    document.documentElement.classList.remove("bb-lb-open");
    document.body.classList.remove("bb-lb-open");
    exitFs();
    var opener = lbOpener;
    lbOpener = null;
    if (opener && document.contains(opener)) {
      var btn = opener.querySelector(".bb-expand");
      try { (btn || opener).focus({ preventScroll: true }); } catch (e) {}
    }
  }
  function requestClose() {
    if (!lb || lb.o.hidden) return;
    if (lbPushed) { lbPushed = false; hideLightbox(); try { history.back(); } catch (e) {} }
    else hideLightbox();
  }

  function makeExpandable(wrap) {
    var fine = false;
    try { fine = !!(window.matchMedia && matchMedia("(hover: hover) and (pointer: fine)").matches); } catch (e) {}
    var label = XS(fine ? "click" : "tap");
    var hint = el("span", "bb-expand-hint");
    hint.setAttribute("aria-hidden", "true");
    hint.innerHTML = EXPAND_ICON;
    hint.appendChild(el("span", "bb-expand-text", label));
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "bb-expand";
    btn.setAttribute("aria-haspopup", "dialog");
    var capEl = wrap.querySelector(".bb-caption");
    btn.setAttribute("aria-label", label + (capEl ? ": " + capEl.textContent : ""));
    btn.appendChild(hint);
    if (capEl && capEl.nextSibling) wrap.insertBefore(btn, capEl.nextSibling);
    else if (capEl) wrap.appendChild(btn);
    else wrap.insertBefore(btn, wrap.firstChild);
    wrap.classList.add("bb-expandable");
    btn.addEventListener("click", function (e) { e.stopPropagation(); openLightbox(wrap); });
    var scroll = wrap.querySelector(".bb-scroll");
    var downX = 0, downY = 0, moved = false;
    if (scroll) {
      scroll.addEventListener("pointerdown", function (e) { downX = e.clientX; downY = e.clientY; moved = false; });
      scroll.addEventListener("pointermove", function (e) {
        if (Math.abs(e.clientX - downX) > 8 || Math.abs(e.clientY - downY) > 8) moved = true;
      });
      scroll.addEventListener("click", function () {
        if (moved) return; /* a sideways swipe to scroll is not a tap */
        var sel = window.getSelection && window.getSelection();
        if (sel && String(sel).length) return; /* selecting text is not a tap */
        openLightbox(wrap);
      });
    }
  }

  function renderCallout(b, doc) {
    var n = el("div", "bb bb-callout");
    var p = document.createElement("p");
    if (b.lead) p.appendChild(el("b", "bb-lead", DV.rewriteTimes(b.lead, doc.utc)));
    if (b.text) {
      if (b.lead) p.appendChild(document.createTextNode(" "));
      var span = document.createElement("span");
      appendHighlighted(span, DV.rewriteTimes(b.text, doc.utc));
      p.appendChild(span);
    }
    n.appendChild(p);
    return n;
  }

  function renderTimeline(b, doc) {
    var wrap = el("div", "bb bb-timeline-wrap");
    var cap = captionNode(b.caption, doc);
    if (cap) wrap.appendChild(cap);
    var strip = el("div", "bb-timeline");
    (b.steps || []).forEach(function (st) {
      var tone = st.tone === "lime" || st.tone === "red" ? st.tone : "neutral";
      var step = el("div", "bb-step bb-" + tone);
      step.appendChild(el("span", "bb-when", DV.rewriteTimes(String(st.when || ""), doc.utc)));
      step.appendChild(el("span", "bb-text", DV.rewriteTimes(String(st.text || ""), doc.utc)));
      strip.appendChild(step);
    });
    wrap.appendChild(strip);
    return wrap;
  }

  function render(doc) {
    var node = document.getElementById("briefing");
    if (!node) return;
    node.textContent = "";
    if (!doc || !doc.title || !Array.isArray(doc.sections) || !doc.sections.length) {
      node.hidden = true;
      return;
    }
    node.appendChild(el("p", "label", T("Briefing")));
    node.appendChild(el("h2", "display", doc.title));
    if (doc._untranslated) node.appendChild(el("p", "briefing-lang-note", T("This briefing is shown in English: its Italian translation is on its way.")));
    var when = DV.when(doc.utc, "full");
    var clock = DV.when(doc.utc, "clock");
    var updated = when ? T("Updated {when}", { when: when }) : (doc.updatedText ? DV.rewriteTimes(doc.updatedText, doc.utc) : "");
    var line = clock || (doc.timeLine ? DV.rewriteTimes(doc.timeLine, doc.utc) : "");
    if (updated) node.appendChild(el("p", "briefing-updated", updated));
    if (doc.header) node.appendChild(el("p", "briefing-header", doc.header, true));
    if (line) node.appendChild(el("p", "briefing-timeline", line, true));
    doc.sections.forEach(function (s) {
      var sec = el("div", "briefing-sec" + (/^addendum(-\d+)?$/.test(String(s.id || "")) ? " briefing-sec-addendum" : ""));
      if (/refuel guide/i.test(String(s.title || "")) && !document.getElementById("antigua-refuel")) sec.id = "antigua-refuel";
      var h = el("div", "briefing-sec-h");
      if (s.emoji) h.appendChild(el("span", "briefing-ico", s.emoji));
      h.appendChild(el("span", "briefing-sec-title", s.title || ""));
      sec.appendChild(h);
      var blocks = Array.isArray(s.blocks) ? s.blocks : [];
      if (!blocks.length) {
        var ul = document.createElement("ul");
        (s.bullets || []).forEach(function (b) {
          ul.appendChild(el("li", "", DV.rewriteTimes(b, doc.utc), true));
        });
        if (ul.childNodes.length) sec.appendChild(ul);
      } else {
        renderItems(sec, s, blocks, doc);
      }
      node.appendChild(sec);
    });
    if (doc.advisory) {
      var adv = el("div", "briefing-advisory");
      var ah = el("div", "briefing-sec-h");
      ah.appendChild(el("span", "briefing-sec-title", T("Advisory")));
      adv.appendChild(ah);
      adv.appendChild(el("p", "", doc.advisory, true));
      node.appendChild(adv);
    }
    node.hidden = false;
  }

  function load() {
    var node = document.getElementById("briefing");
    if (!node) return Promise.resolve();
    return fetch(BRIEFING_URL + "?t=" + Date.now(), { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!d || LANG() === "en" || !d.sections) return d;
        var url = BRIEFING_URL.replace(/\.json$/, "." + LANG() + ".json") + "?t=" + Date.now();
        return fetch(url, { cache: "no-store" })
          .then(function (r) { return r.ok ? r.json() : null; })
          .catch(function () { return null; })
          .then(function (side) { return translateDoc(d, side); });
      })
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
