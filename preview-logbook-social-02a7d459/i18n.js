/* Discovolante i18n core. Loaded synchronously in <head> of every page, before any
 * other script. English is the source language: the HTML and the JS carry the
 * English text, and every other language is a dictionary keyed by that English text
 * (gettext style), loaded from i18n/<lang>.js, which calls DV.register("<lang>", {...}).
 *
 * Languages now: English (source), Italian, Spanish. To add another one:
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
 *   DV.label(str), DV.fp(strings), DV.langSwitch(), DV.apply(root), DV.missing, DV.ready(fn)
 */
(function (w) {
  "use strict";
  var LANGS = {
    en: { endonym: "English", locale: "en-GB", numLocale: "en-GB", flag: "gb", label: "Language" },
    it: { endonym: "Italiano", locale: "it-IT", numLocale: "de-DE", flag: "it", label: "Lingua" },
    es: { endonym: "Español", locale: "es-ES", numLocale: "de-DE", flag: "es", label: "Idioma" }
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
      '<rect width="60" height="40" fill="#AA151B"/><rect y="10" width="60" height="20" fill="#F1BF00"/></svg>'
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
    missing: {},
    debug: /[?&]i18ndebug\b/.test(location.search),
    register: function (code, d) { if (code === lang) for (var k in d) if (Object.prototype.hasOwnProperty.call(d, k)) dict[k] = d[k]; }
  };
  document.documentElement.setAttribute("lang", lang);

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
  DV.dec = function (s) { return lang === "en" ? String(s) : String(s).replace(/(\d)\.(\d)/g, "$1,$2"); };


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
    if (lang === DEFAULT || s == null) return s;
    return String(s).replace(/(\d),(\d{3})(?!\d)/g, "$1\u0001$2").replace(/(\d)\.(\d)/g, "$1,$2")
      .replace(/\u0001/g, ".").replace(/(\d) kn\b/g, "$1 " + DV.t("kn")).replace(/(\d) nm\b/g, "$1 " + DV.t("nm"));
  };
  /* Position text "23°22.33'N 24°12.59'W": decimal comma, and West is O (Ovest / Oeste). */
  DV.coords = function (s) {
    if (lang === DEFAULT || s == null) return s;
    return String(s).replace(/(\d)\.(\d)/g, "$1,$2").replace(/([\u00b0'\u2032])W\b/g, "$1" + DV.t("W"));
  };

  var MON_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var MON = {
    en: MON_EN,
    it: ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"],
    es: ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]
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
    es: ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSO", "SO", "OSO", "O", "ONO", "NO", "NNO"]
  };
  DV.compass = function (deg) {
    var pts = COMPASS[lang] || COMPASS.en;
    return pts[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];
  };

  /* Re-localise a label the pipeline wrote in English: "5 Dec 2026 06:35 UTC",
     "... ship's time (UTC+0)", "... CET (Europe/Madrid)". Numbers are untouched. */
  DV.label = function (s) {
    if (lang === DEFAULT || s == null) return s;
    var out = String(s).replace(/(\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)(?= \d{4}|\b)/g,
      function (m, d, mo) { return d + " " + DV.monEn(mo); });
    out = out.replace(/ship['\u2019]s time/g, DV.t("ship\u2019s time"));
    out = out.replace(/CET \(Europe\/Madrid\)/g, DV.t("CET (Europe/Madrid)"));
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
        '" lang="' + code + '" aria-pressed="' + (on ? "true" : "false") + '" aria-label="' + L.endonym +
        '" title="' + L.endonym + '">' + FLAGS[L.flag] + "</button>";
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
    document.write('<script src="' + base + "i18n/" + lang + '.js?v=20261206-i18n2"><\/script>');
  }
})(window);
