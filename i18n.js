/* Discovolante i18n core. Loaded synchronously in <head> of every page, before any
 * other script. English is the source language: the HTML and the JS carry the
 * English text, and every other language is a dictionary keyed by that English text
 * (gettext style), loaded from i18n/<lang>.js, which calls DV.register("<lang>", {...}).
 *
 * Languages now: English (source), Italian, Spanish, and "au" (Strayan, a one-off joke edition: formats like English). To add another one:
 *   1. add it to LANGS below (code, endonym, locale, number locale, flag key) and to MON / COMPASS;
 *   2. add a flag in FLAGS (inline SVG, 3:2);
 *   3. write i18n/<lang>.js and i18n/<lang>-history.js (see i18n-content/es_main.py, history_es.py;
 *      DV.species = {id: name} gives the local names of the fish and sea creatures) and, for
 *      dynamic content, the sidecars briefing/briefing.<lang>.json and logbook/logbook.<lang>.json
 *      (family/i18n_sync.py builds them from the translation memory in family/i18n-memory/);
 *   4. the briefing colouring in briefing.js needs the language's wind / sea / gust words.
 *
 * Language choice: ?lang=xx in the URL > localStorage "dv-lang" > browser language
 * (only if it is one of LANGS) > English.
 *
 * API (window.DV):
 *   DV.lang, DV.t(key, vars), DV.num(n, decimals), DV.compass(deg), DV.mon(i), DV.monEn(abbr),
 *   DV.label(str), DV.instant(v), DV.when(v, style), DV.whenRange(a, b, style),
 *   DV.rewriteTimes(str, isoHint), DV.fp(strings), DV.langSwitch(), DV.apply(root),
 *   DV.missing, DV.ready(fn)
 */
(function (w) {
  "use strict";
  var LANGS = {
    en: { endonym: "English", locale: "en-GB", numLocale: "en-GB", flag: "gb", label: "Language" },
    it: { endonym: "Italiano", locale: "it-IT", numLocale: "de-DE", flag: "it", label: "Lingua" },
    es: { endonym: "Español", locale: "es-ES", numLocale: "de-DE", flag: "es", label: "Idioma" },
    /* One-off joke edition: Australian slang. Formats like English (decimal point, "kn", "nm", W). */
    au: { endonym: "Strayan", title: "\uD83C\uDDE6\uD83C\uDDFA Strayan", locale: "en-AU", numLocale: "en-AU", flag: "au", label: "Language", english: true }
  };
  var DEFAULT = "en";
  var KEY = "dv-lang";

  var FLAGS = {
    gb: '<svg viewBox="0 0 60 40" width="30" height="20" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">' +
      '<clipPath id="dv-gb-c"><path d="M30,20h30v20zv20h-30zh-30v-20zv-20h30z"/></clipPath>' +
      '<rect width="60" height="40" fill="#012169"/>' +
      '<path d="M0,0L60,40M60,0L0,40" stroke="#fff" stroke-width="8"/>' +
      '<path d="M0,0L60,40M60,0L0,40" clip-path="url(#dv-gb-c)" stroke="#C8102E" stroke-width="5"/>' +
      '<path d="M30,0v40M0,20h60" stroke="#fff" stroke-width="13"/>' +
      '<path d="M30,0v40M0,20h60" stroke="#C8102E" stroke-width="8"/></svg>',
    it: '<svg viewBox="0 0 60 40" width="30" height="20" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">' +
      '<rect width="20" height="40" fill="#009246"/><rect x="20" width="20" height="40" fill="#FFFFFF"/>' +
      '<rect x="40" width="20" height="40" fill="#CE2B37"/></svg>',
    es: '<svg viewBox="0 0 60 40" width="30" height="20" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">' +
      '<rect width="60" height="40" fill="#AA151B"/><rect y="10" width="60" height="20" fill="#F1BF00"/></svg>',
    au: '<svg viewBox="0 0 60 40" width="30" height="20" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg"><rect width="60" height="40" fill="#012169"/><svg x="0" y="0" width="30" height="20" viewBox="0 0 60 40"><clipPath id="dv-au-c"><path d="M30,20h30v20zv20h-30zh-30v-20zv-20h30z"/></clipPath><rect width="60" height="40" fill="#012169"/><path d="M0,0L60,40M60,0L0,40" stroke="#fff" stroke-width="8"/><path d="M0,0L60,40M60,0L0,40" clip-path="url(#dv-au-c)" stroke="#C8102E" stroke-width="5"/><path d="M30,0v40M0,20h60" stroke="#fff" stroke-width="13"/><path d="M30,0v40M0,20h60" stroke="#C8102E" stroke-width="8"/></svg><polygon fill="#fff" points="15.0,23.5 16.4,27.1 20.1,25.9 18.1,29.3 21.3,31.4 17.5,32.0 17.8,35.9 15.0,33.2 12.2,35.9 12.5,32.0 8.7,31.4 11.9,29.3 9.9,25.9 13.6,27.1"/><polygon fill="#fff" points="45.0,3.4 45.6,5.2 47.5,5.2 45.9,6.3 46.5,8.1 45.0,7.0 43.5,8.1 44.1,6.3 42.5,5.2 44.4,5.2"/><polygon fill="#fff" points="37.0,14.4 37.6,16.2 39.5,16.2 37.9,17.3 38.5,19.1 37.0,18.0 35.5,19.1 36.1,17.3 34.5,16.2 36.4,16.2"/><polygon fill="#fff" points="53.0,12.4 53.6,14.2 55.5,14.2 53.9,15.3 54.5,17.1 53.0,16.0 51.5,17.1 52.1,15.3 50.5,14.2 52.4,14.2"/><polygon fill="#fff" points="45.0,30.4 45.6,32.2 47.5,32.2 45.9,33.3 46.5,35.1 45.0,34.0 43.5,35.1 44.1,33.3 42.5,32.2 44.4,32.2"/><polygon fill="#fff" points="49.5,19.9 49.9,21.0 51.0,21.0 50.1,21.7 50.4,22.8 49.5,22.1 48.6,22.8 48.9,21.7 48.0,21.0 49.1,21.0"/></svg>'
  };

  function readParam() {
    try { return new URLSearchParams(location.search).get("lang"); } catch (e) { return null; }
  }
  function readStore() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function writeStore(v) { try { localStorage.setItem(KEY, v); } catch (e) {} }
  function norm(v) {
    v = String(v || "").toLowerCase().slice(0, 2);
    return LANGS[v] ? v : null;
  }
  function pick() {
    var p = norm(readParam());
    if (p) { writeStore(p); return p; }
    var s = norm(readStore());
    if (s) return s;
    var nav = (navigator.languages && navigator.languages[0]) || navigator.language || "";
    return norm(nav) || DEFAULT;
  }

  var lang = pick();
  var dict = {};
  var DV = w.DV = {
    lang: lang,
    langs: LANGS,
    locale: LANGS[lang].locale,
    /* true when the page uses English number / unit conventions (English itself, and the Strayan edition) */
    en: !!(lang === DEFAULT || LANGS[lang].english),
    missing: {},
    debug: /[?&]i18ndebug\b/.test(location.search),
    register: function (code, d) { if (code === lang) for (var k in d) if (Object.prototype.hasOwnProperty.call(d, k)) dict[k] = d[k]; }
  };
  document.documentElement.setAttribute("lang", lang === "au" ? "en-AU" : lang);

  DV.t = function (key, vars) {
    var k = String(key);
    var v = Object.prototype.hasOwnProperty.call(dict, k) ? dict[k] : null;
    if (v == null) {
      if (lang !== DEFAULT && /[A-Za-z]{2}/.test(k)) {
        DV.missing[k] = 1;
        if (DV.debug && w.console) console.warn("[i18n] missing " + lang + ": " + k);
      }
      v = k;
    }
    if (k.indexOf("|") >= 0 && vars && vars.n != null) {
      var parts = v.split("|");
      v = parts[Number(vars.n) === 1 ? 0 : Math.min(1, parts.length - 1)];
    } else if (k.indexOf("|") >= 0) {
      v = v.split("|")[0];
    }
    if (vars) v = v.replace(/\{(\w+)\}/g, function (m, n) { return vars[n] != null ? vars[n] : m; });
    return v;
  };
  /* Does this language have a translation for the key? */
  DV.has = function (key) { return Object.prototype.hasOwnProperty.call(dict, String(key)); };

  /* Numbers: "." thousands and "," decimals in Italian (de-DE gives the same groups
     for 4-digit numbers, which it-IT does not). */
  DV.num = function (n, d) {
    var o = {};
    if (d != null) { o.minimumFractionDigits = d; o.maximumFractionDigits = d; }
    return Number(n).toLocaleString(LANGS[lang].numLocale, o);
  };
  /* Decimal separator for a figure already written with a point ("6.8" -> "6,8"). */
  DV.dec = function (s) { return DV.en ? String(s) : String(s).replace(/(\d)\.(\d)/g, "$1,$2"); };


  /* Local name of a fish / sea creature (items of fish.json and sightings.json carry the
     English name and the Italian one; other languages bring their own map in DV.species). */
  DV.sp = function (s) {
    if (lang === "it") return s.it || s.name;
    if (DV.species && DV.species[s.id]) return DV.species[s.id];
    return s.name;
  };

  /* Figures written the English way ("2,924 nm", "6.8 kn") in the page language:
     thousands "." and decimal "," and the unit words (nm -> miglia, kn -> nodi / nudos). */
  DV.units = function (s) {
    if (DV.en || s == null) return s;
    return String(s).replace(/(\d),(\d{3})(?!\d)/g, "$1\u0001$2").replace(/(\d)\.(\d)/g, "$1,$2")
      .replace(/\u0001/g, ".").replace(/(\d) kn\b/g, "$1 " + DV.t("kn")).replace(/(\d) nm\b/g, "$1 " + DV.t("nm"));
  };
  /* Position text "23°22.33'N 24°12.59'W": decimal comma, and West is O (Ovest / Oeste). */
  DV.coords = function (s) {
    if (DV.en || s == null) return s;
    return String(s).replace(/(\d)\.(\d)/g, "$1,$2").replace(/([\u00b0'\u2032])W\b/g, "$1" + DV.t("W"));
  };

  var MON_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var MON = {
    en: MON_EN,
    it: ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"],
    es: ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"],
    au: MON_EN
  };
  /* index 0-11 -> abbreviation in the page language */
  DV.mon = function (i) { return (MON[lang] || MON_EN)[i]; };
  /* English abbreviation ("Dec") -> abbreviation in the page language */
  DV.monEn = function (abbr) {
    var i = MON_EN.indexOf(String(abbr).slice(0, 3));
    return i < 0 ? abbr : DV.mon(i);
  };

  var COMPASS = {
    en: ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"],
    it: ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSO", "SO", "OSO", "O", "ONO", "NO", "NNO"],
    es: ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSO", "SO", "OSO", "O", "ONO", "NO", "NNO"],
    au: ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"]
  };
  DV.compass = function (deg) {
    var pts = COMPASS[lang] || COMPASS.en;
    return pts[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];
  };

  /* Re-localise a date label the pipeline wrote in English: "5 Dec 2026 06:35 UTC".
     Numbers are untouched. Times themselves are formatted by DV.when. */
  DV.label = function (s) {
    if (lang === DEFAULT || s == null) return s;
    return String(s).replace(/(\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)(?= \d{4}|\b)/g,
      function (m, d, mo) { return d + " " + DV.monEn(mo); });
  };

  /* Public times: UTC plus the visitor's own local zone, formatted with Intl.
     style: "clock" → "09:10 UTC · 10:10 CET"
            "full"  → "6 Dec 2026 09:10 UTC · 10:10 CET" (local date included when it differs)
     If the visitor is on UTC, only the UTC side is shown. */
  function pad2(n) { return String(n).padStart(2, "0"); }
  function hmOf(h, m) { return pad2(h) + ":" + pad2(m); }
  DV.instant = function (v) {
    if (v == null || v === "") return null;
    if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
    if (typeof v === "number" && isFinite(v)) {
      var d = new Date(v);
      return isNaN(d.getTime()) ? null : d;
    }
    var s = String(v).trim();
    if (!s) return null;
    var d = new Date(s);
    if (!isNaN(d.getTime())) return d;
    var m = /^(\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{4})(?:[ ,]+)(\d{1,2}:\d{2})(?:\s*UTC)?$/i.exec(s);
    if (m) {
      d = new Date(Date.UTC(+m[3], MON_EN.indexOf(m[2].slice(0, 3)), +m[1],
        +m[4].split(":")[0], +m[4].split(":")[1]));
      return isNaN(d.getTime()) ? null : d;
    }
    return null;
  };
  function tzName(date, kind, loc) {
    try {
      var parts = new Intl.DateTimeFormat(loc || DV.locale || "en-GB", {
        hour: "2-digit", minute: "2-digit", hour12: false, hourCycle: "h23",
        timeZoneName: kind
      }).formatToParts(date);
      for (var i = 0; i < parts.length; i++) if (parts[i].type === "timeZoneName") return parts[i].value;
    } catch (e) {}
    return "";
  }
  function isOffsetName(s) {
    return !s || /^(GMT|UTC|UT)$/i.test(s) || /^(GMT|UTC|UT)[+\-]/i.test(s);
  }
  function visitorZone(date) {
    /* en-GB often says GMT-5 where en-US says EST; en-US often says GMT+1 where en-GB says CET.
       Try a few locales and keep the first real abbreviation, then fall back to the offset. */
    var locs = [DV.locale || "en-GB", "en-GB", "en-US", "it-IT", "es-ES"];
    var seen = {}, short = "", i, loc, name;
    for (i = 0; i < locs.length; i++) {
      loc = locs[i];
      if (seen[loc]) continue;
      seen[loc] = 1;
      name = tzName(date, "short", loc);
      if (name && !short) short = name;
      if (name && !isOffsetName(name)) return name;
    }
    var off = tzName(date, "shortOffset") || tzName(date, "longOffset") || "";
    if (off) return off.replace(/^UTC/i, "GMT");
    if (short) return short;
    var min = -date.getTimezoneOffset();
    var sign = min >= 0 ? "+" : "-";
    var a = Math.abs(min);
    return "GMT" + sign + Math.floor(a / 60) + (a % 60 ? ":" + pad2(a % 60) : "");
  }
  function dateStr(y, mo, d) { return d + " " + DV.mon(mo) + " " + y; }
  function pair(date, style) {
    if (!date) return "";
    style = style || "full";
    var utcHm = hmOf(date.getUTCHours(), date.getUTCMinutes());
    var utcDate = dateStr(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
    var utcSide = (style === "clock") ? utcHm + " UTC" : utcDate + " " + utcHm + " UTC";
    if (date.getTimezoneOffset() === 0) return utcSide;
    var locHm = hmOf(date.getHours(), date.getMinutes());
    var locDate = dateStr(date.getFullYear(), date.getMonth(), date.getDate());
    var sameDate = date.getUTCFullYear() === date.getFullYear() &&
      date.getUTCMonth() === date.getMonth() && date.getUTCDate() === date.getDate();
    var zone = visitorZone(date);
    var locSide;
    if (style === "clock") locSide = locHm + " " + zone;
    else locSide = (sameDate ? locHm : (locDate + " " + locHm)) + " " + zone;
    return utcSide + " \u00b7 " + locSide;
  }
  /* style "dayclock" -> "16 Dec 14:20 UTC · 16 Dec 15:20 CET": day + short localised month
     (no year) and clock on both sides, the local date shown on the visitor's side too. */
  function dayClock(date) {
    function side(useUtc) {
      var d = useUtc ? date.getUTCDate() : date.getDate();
      var mo = useUtc ? date.getUTCMonth() : date.getMonth();
      var hm = useUtc ? hmOf(date.getUTCHours(), date.getUTCMinutes()) : hmOf(date.getHours(), date.getMinutes());
      return d + " " + DV.mon(mo) + " " + hm;
    }
    var utcSide = side(true) + " UTC";
    if (date.getTimezoneOffset() === 0) return utcSide;
    return utcSide + " \u00b7 " + side(false) + " " + visitorZone(date);
  }
  DV.when = function (v, style) {
    var d = DV.instant(v);
    if (!d) return "";
    if (style === "dayclock") return dayClock(d);
    return pair(d, style || "full");
  };
  DV.whenRange = function (a, b, style) {
    var s = DV.instant(a), e = DV.instant(b);
    if (!s || !e) return s ? DV.when(s, style) : "";
    style = style || "clock";
    function side(date, useUtc, withDate) {
      var y = useUtc ? date.getUTCFullYear() : date.getFullYear();
      var mo = useUtc ? date.getUTCMonth() : date.getMonth();
      var d = useUtc ? date.getUTCDate() : date.getDate();
      var hm = useUtc ? hmOf(date.getUTCHours(), date.getUTCMinutes()) : hmOf(date.getHours(), date.getMinutes());
      return (withDate ? dateStr(y, mo, d) + " " : "") + hm;
    }
    var utcSameDate = s.getUTCFullYear() === e.getUTCFullYear() && s.getUTCMonth() === e.getUTCMonth() && s.getUTCDate() === e.getUTCDate();
    var locSameDate = s.getFullYear() === e.getFullYear() && s.getMonth() === e.getMonth() && s.getDate() === e.getDate();
    var wantDates = style === "full" || !utcSameDate;
    var utc = side(s, true, wantDates) + "\u2013" + side(e, true, wantDates && !utcSameDate) + " UTC";
    if (s.getTimezoneOffset() === 0) return utc;
    var locWantDates = style === "full" || !locSameDate ||
      s.getUTCDate() !== s.getDate() || e.getUTCDate() !== e.getDate();
    var loc = side(s, false, locWantDates) + "\u2013" + side(e, false, locWantDates && !locSameDate) + " " + visitorZone(s);
    return utc + " \u00b7 " + loc;
  };
  /* Turn stored "06:45 UTC = 06:45 ship's time (UTC+0) = 07:45 CET (Europe/Madrid)"
     (and the Italian / Spanish wording, and the three-part updated/ETA lines)
     into UTC plus the visitor's local time. isoHint supplies the instant when
     the text has a clock but no date. */
  var SHIP_WORDS = "ship['\\u2019]s time|ora di bordo|hora de a bordo|hora del barco";
  var CET_TAIL = "CES?T(?:\\s*\\([^)]*\\))?";
  function rewriteOneClock(text, isoHint) {
    var re = new RegExp(
      "(\\d{1,2}:\\d{2})\\s*UTC\\s*=\\s*\\d{1,2}:\\d{2}\\s*(?:" + SHIP_WORDS + ")\\s*\\([^)]*\\)\\s*=\\s*\\d{1,2}:\\d{2}\\s*" + CET_TAIL,
      "gi"
    );
    return text.replace(re, function (m, hm) {
      var d = DV.instant(isoHint);
      if (!d) {
        var today = new Date();
        var p = hm.split(":");
        d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate(), +p[0], +p[1]));
      }
      return pair(d, "clock");
    });
  }
  function rewriteTripleLine(text, isoHint) {
    var re = new RegExp(
      "^((?:Updated |Aggiornato il |Actualizado el )?)(\\d{1,2} \\S+ \\d{4} \\d{1,2}:\\d{2} UTC)\\s*\\u00b7\\s*.+?(?:" + SHIP_WORDS + ").+$",
      "i"
    );
    var m = re.exec(text);
    if (!m) return text;
    var d = DV.instant(isoHint) || DV.instant(m[2]);
    if (!d) return text;
    var prefix = m[1] || "";
    return prefix + pair(d, "full");
  }
  function rewriteEta(text, isoHint) {
    var re = new RegExp(
      "^(ETA |Arrivo stimato \\(ETA\\): |Llegada estimada \\(ETA\\): )(\\d{1,2} \\S+ \\d{4} \\d{1,2}:\\d{2} UTC)\\s*\\u00b7\\s*.+?(?:" + SHIP_WORDS + ").+?(?=\\. )",
      "i"
    );
    var m = re.exec(text);
    if (!m) return text;
    var d = DV.instant(isoHint) || DV.instant(m[2]);
    if (!d) return text;
    return text.replace(re, m[1] + pair(d, "full"));
  }
  function stripShipAndCet(text) {
    var out = String(text);
    out = out.replace(new RegExp("\\s*\\u00b7\\s*\\d{1,2} \\S+ \\d{4} \\d{1,2}:\\d{2} (?:" + SHIP_WORDS + ")\\s*\\([^)]*\\)", "gi"), "");
    out = out.replace(new RegExp("\\s*\\u00b7\\s*\\d{1,2} \\S+ \\d{4} \\d{1,2}:\\d{2} " + CET_TAIL, "gi"), "");
    out = out.replace(new RegExp("\\s*=\\s*\\d{1,2}:\\d{2} (?:" + SHIP_WORDS + ")\\s*\\([^)]*\\)", "gi"), "");
    out = out.replace(new RegExp("\\s*=\\s*\\d{1,2}:\\d{2} " + CET_TAIL, "gi"), "");
    out = out.replace(new RegExp("\\s*\\((?:\\d{1,2}:\\d{2}) ship\\)", "gi"), "");
    return out;
  }
  DV.rewriteTimes = function (text, isoHint) {
    if (text == null || text === "") return text;
    var out = String(text);
    out = rewriteOneClock(out, isoHint);
    out = rewriteTripleLine(out, isoHint);
    out = rewriteEta(out, isoHint);
    out = stripShipAndCet(out);
    return out;
  };

  /* Fingerprint of an English source (FNV-1a 32 bit over UTF-16 units, strings joined
     with U+0001). i18n_tool.py computes the same value; a sidecar translation is only
     used while its fingerprint equals the one of the English text it belongs to. */
  DV.fp = function (strings) {
    var s = strings.map(function (x) { return x == null ? "" : String(x); }).join("\u0001");
    var h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
    }
    return ("00000000" + h.toString(16)).slice(-8);
  };

  DV.langSwitch = function () {
    var html = '<div class="lang-switch" role="group" aria-label="' + LANGS[lang].label + '">';
    Object.keys(LANGS).forEach(function (code) {
      var L = LANGS[code], on = code === lang;
      html += '<button type="button" class="lang-btn' + (on ? " is-active" : "") + '" data-lang="' + code +
        '" lang="' + (code === "au" ? "en-AU" : code) + '" aria-pressed="' + (on ? "true" : "false") + '" aria-label="' + L.endonym +
        '" title="' + (L.title || L.endonym) + '">' + FLAGS[L.flag] + "</button>";
    });
    return html + "</div>";
  };
  DV.setLang = function (code) {
    code = norm(code);
    if (!code || code === lang) return;
    writeStore(code);
    var u = new URL(location.href);
    u.searchParams.delete("lang");
    location.href = u.toString();
  };
  document.addEventListener("click", function (ev) {
    var b = ev.target && ev.target.closest ? ev.target.closest(".lang-btn") : null;
    if (b) { ev.preventDefault(); DV.setLang(b.getAttribute("data-lang")); }
  });

  /* Static DOM: data-i18n (text, key = English text), data-i18n-html (key = English
     innerHTML), data-i18n-attr="aria-label,title,content,alt" (key = attribute value). */
  function squash(s) { return String(s).replace(/\s+/g, " ").trim(); }
  DV.apply = function (root) {
    root = root || document;
    if (lang === DEFAULT) return;
    var q = function (sel) { return Array.prototype.slice.call(root.querySelectorAll(sel)); };
    q("[data-i18n]").forEach(function (n) {
      var key = n.getAttribute("data-i18n-key") || n.getAttribute("data-i18n") || squash(n.textContent);
      n.setAttribute("data-i18n-key", key);
      n.textContent = DV.t(key);
    });
    q("[data-i18n-html]").forEach(function (n) {
      var key = n.getAttribute("data-i18n-key") || n.getAttribute("data-i18n-html") || squash(n.innerHTML);
      n.setAttribute("data-i18n-key", key);
      n.innerHTML = DV.t(key);
    });
    q("[data-i18n-attr]").forEach(function (n) {
      n.getAttribute("data-i18n-attr").split(",").forEach(function (a) {
        a = a.trim();
        var ko = "data-i18n-key-" + a;
        var key = n.getAttribute(ko) || n.getAttribute(a);
        if (key == null) return;
        n.setAttribute(ko, key);
        n.setAttribute(a, DV.t(key));
      });
    });
    if (root === document) {
      var ti = document.querySelector("title[data-i18n]");
      if (ti) ti.textContent = DV.t(ti.getAttribute("data-i18n-key") || squash(ti.textContent));
    }
  };

  DV.ready = function (fn) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fn);
    else fn();
  };
  DV.ready(function () { DV.apply(document); });

  /* Load the dictionary before anything else runs (parser-blocking on purpose). */
  if (lang !== DEFAULT) {
    var base = (document.currentScript && document.currentScript.src) ? document.currentScript.src.replace(/[^\/]*$/, "") : "";
    document.write('<script src="' + base + "i18n/" + lang + '.js?v=20261209-strayan"><\/script>');
  }
})(window);
