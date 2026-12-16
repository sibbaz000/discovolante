/* Battleship: Shore (Sebi + NETTUNO) against the Crew (on board). Families watch.
 * One small page, no libraries.
 *
 * Shared state is one JSON document in a jsonstorage bin (same mechanism as the logbook
 * replies: public GET, PUT with X-Bin-Key; that key is therefore a public write credential).
 * Each team's fleet sits in that document AES-GCM encrypted with a key derived (PBKDF2) from
 * the team code. A team's browser (or the Shore CLI) answers the other team's pending shot
 * (hit / miss / sunk) against its own decrypted fleet, so nobody outside a team sees where its
 * boats are until the game ends. The team code is the only "login": a gate for the interface,
 * not server security. See battleship/README.md.
 */
(function (w) {
  "use strict";
  var BIN_URL = "https://jsonstorage.com/HSTJe867xctpgi";
  var BIN_KEY = "ElOo_uOm7WFcOgHHGJc9SZUfM_I9Tpkl";
  var ADMIN_SALT = "practice-unused";
  var ADMIN_HASH = "practice-unused";
  var ITER = 150000;
  var N = 10;
  var COLS = "ABCDEFGHIJ";
  var TIMEOUT = 8000;
  var POLL_MS = 120000;
  var STORE = "dv-battleship-1";
  var ADMIN_STORE = "dv-battleship-admin-1";
  /* Practice page (battleship-practice.html sets window.BS_PRACTICE): no team codes, no Starlink
     check, fleets stored in plain form in its own bin. See README. */
  var PRACTICE = !!w.BS_PRACTICE;
  if (PRACTICE) { STORE += "-practice"; ADMIN_STORE += "-practice"; }

  /* Who may fire for each team (picker, no free text). */
  var ROSTER = PRACTICE ? {
    shore: ["NETTUNO"],
    crew: ["Sebi"]
  } : {
    shore: ["Sebi", "NETTUNO"],
    crew: ["Martino", "Andrea", "Olli", "Marcin", "Ali", "Chris"]
  };

  /* The fleet: 8 boats, 24 cells. Order = length overall, longest first = longest ship slot.
     loa: metres (see README for sources). tag: letter(s) drawn in the grid cells.
     rig/hull/mast: silhouette parameters. */
  var FLEET = [
    { id: "bayesian", name: "Bayesian", len: 6, loa: 56.0, tag: "B", rig: "sloop", mast: 24, hull: "#C9CDD6", deck: true },
    { id: "freya", name: "FREYA", len: 4, loa: 27.71, tag: "F", rig: "sloop", mast: 21, hull: "#2B3552" },
    { id: "mysong", name: "My Song", len: 4, loa: 24.7, tag: "M", rig: "sloop", mast: 20, hull: "#F3F1EC" },
    { id: "discovolante", name: "Discovolante", len: 3, loa: 21.8, tag: "D", rig: "sloop", mast: 18, hull: "#E8FF00" },
    { id: "tropic", name: "Tropic of Capricorn", len: 3, loa: 21.72, tag: "T", rig: "sloop", mast: 18, hull: "#27408B" },
    { id: "spray", name: "Spray", len: 2, loa: 11.2, tag: "Sp", rig: "gaff", mast: 15, hull: "#8A5A3C" },
    { id: "suhaili", name: "Suhaili", len: 1, loa: 9.8, tag: "Su", rig: "ketch", mast: 16, hull: "#A8744A" },
    { id: "jester", name: "Jester", len: 1, loa: 7.68, tag: "J", rig: "junk", mast: 15, hull: "#3F6B5A" }
  ];
  var BY_ID = {};
  FLEET.forEach(function (f) { BY_ID[f.id] = f; });
  var TEAMS = ["shore", "crew"];

  function t(k, v) {
    if (w.DV && DV.t) return DV.t(k, v);
    return String(k).replace(/\{(\w+)\}/g, function (m, n) { return v && v[n] != null ? v[n] : m; });
  }
  function teamName(x) { return t(x === "shore" ? "Shore" : "Crew"); }
  function other(x) { return x === "shore" ? "crew" : "shore"; }
  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function cellName(r, c) { return COLS.charAt(c) + (r + 1); }
  function when(iso) { return (w.DV && DV.when) ? DV.when(iso, "full") : iso; }
  function metres(m) {
    var dec = (String(m).split(".")[1] || "").length;
    return (w.DV && DV.num) ? DV.num(m, dec) : String(m);
  }

  /* ---------------- crypto ---------------- */
  var enc = new TextEncoder();
  function b64(buf) { var s = "", a = new Uint8Array(buf); for (var i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); return btoa(s); }
  function unb64(s) { var b = atob(s), a = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; }
  function hex(buf) { return Array.prototype.map.call(new Uint8Array(buf), function (x) { return ("0" + x.toString(16)).slice(-2); }).join(""); }
  function normCode(s) { return String(s || "").toLowerCase().replace(/[^a-z0-9]/g, ""); }
  function pbkdf2(code, salt) {
    return crypto.subtle.importKey("raw", enc.encode(code), "PBKDF2", false, ["deriveBits"]).then(function (k) {
      return crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode(salt), iterations: ITER }, k, 256);
    });
  }
  /* key bits for AES + a check value (sha256(bits || "chk")) to tell a wrong code from a right one */
  function teamKey(doc, team, code) {
    var tm = doc.teams[team];
    return pbkdf2(normCode(code), "bs1:" + doc.gid + ":" + team + ":" + tm.salt).then(function (bits) {
      var all = new Uint8Array(bits.byteLength + 3);
      all.set(new Uint8Array(bits), 0); all.set([99, 104, 107], bits.byteLength);
      return crypto.subtle.digest("SHA-256", all).then(function (h) { return { bits: bits, chk: hex(h) }; });
    });
  }
  function aesKey(bits, usage) { return crypto.subtle.importKey("raw", bits, "AES-GCM", false, [usage]); }
  function encryptFleet(bits, fleet) {
    var iv = crypto.getRandomValues(new Uint8Array(12));
    return aesKey(bits, "encrypt").then(function (k) {
      return crypto.subtle.encrypt({ name: "AES-GCM", iv: iv }, k, enc.encode(JSON.stringify(fleet)));
    }).then(function (ct) { return { iv: b64(iv), ct: b64(ct) }; });
  }
  function decryptFleet(bits, blob) {
    return aesKey(bits, "decrypt").then(function (k) {
      return crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(blob.iv) }, k, unb64(blob.ct));
    }).then(function (pt) { return JSON.parse(new TextDecoder().decode(pt)); });
  }
  function randomCode() {
    var al = "abcdefghjkmnpqrstuvwxyz23456789", a = crypto.getRandomValues(new Uint8Array(12)), s = "";
    for (var i = 0; i < 12; i++) { s += al.charAt(a[i] % al.length); if (i % 4 === 3 && i < 11) s += "-"; }
    return s;
  }
  function randomSalt() { return b64(crypto.getRandomValues(new Uint8Array(12))); }

  /* ---------------- storage ---------------- */
  function tfetch(url, opts) {
    var ctrl = new AbortController(), to = setTimeout(function () { ctrl.abort(); }, TIMEOUT);
    return fetch(url, Object.assign({ cache: "no-store", signal: ctrl.signal }, opts || {})).finally(function () { clearTimeout(to); });
  }
  function getDoc() {
    return tfetch(BIN_URL).then(function (r) { if (!r.ok) throw new Error("get"); return r.json(); }).then(function (d) {
      if (!d || typeof d !== "object") throw new Error("get");
      if (!d.moves) d.moves = [];
      if (!d.teams) d.teams = {};
      return d;
    });
  }
  function putDoc(doc) {
    return tfetch(BIN_URL, { method: "PUT", headers: { "Content-Type": "application/json", "X-Bin-Key": BIN_KEY }, body: JSON.stringify(doc) })
      .then(function (r) { if (!r.ok) throw new Error("put"); });
  }

  /* Fleet storage. Real game: AES-GCM blob {iv, ct} keyed by the team code. Practice: the plain
     array, flagged doc.practice (no codes). */
  function isPlain(doc) { return !!(PRACTICE || (doc && doc.practice)); }
  function storeFleet(doc, team, fleet) {
    if (isPlain(doc)) return Promise.resolve({ plain: fleet });
    return teamKey(doc, team, S.me.code).then(function (k) { return encryptFleet(k.bits, fleet); });
  }
  function readFleet(doc, team) {
    var blob = doc.teams[team] && doc.teams[team].fleet;
    if (!blob) return Promise.resolve(null);
    if (blob.plain) return Promise.resolve(blob.plain);
    return teamKey(doc, team, S.me.code).then(function (k) {
      if (k.chk !== doc.teams[team].chk) return null;
      return decryptFleet(k.bits, blob);
    }).catch(function () { return null; });
  }

  /* ---------------- game logic (the Shore CLI mirrors this) ---------------- */
  function shipCells(s) {
    var f = BY_ID[s.id], out = [];
    for (var i = 0; i < f.len; i++) out.push(s.h ? [s.r, s.c + i] : [s.r + i, s.c]);
    return out;
  }
  function fleetValid(fleet) {
    if (!Array.isArray(fleet) || fleet.length !== FLEET.length) return false;
    var seen = {}, ids = {};
    for (var i = 0; i < fleet.length; i++) {
      var s = fleet[i];
      if (!BY_ID[s.id] || ids[s.id]) return false;
      ids[s.id] = 1;
      var cs = shipCells(s);
      for (var j = 0; j < cs.length; j++) {
        var r = cs[j][0], c = cs[j][1];
        if (r < 0 || c < 0 || r >= N || c >= N || seen[r * N + c]) return false;
        seen[r * N + c] = 1;
      }
    }
    return true;
  }
  function fitsOn(fleet, s) {
    var occ = {};
    fleet.forEach(function (o) { if (o.id !== s.id) shipCells(o).forEach(function (p) { occ[p[0] * N + p[1]] = 1; }); });
    var cs = shipCells(s);
    for (var j = 0; j < cs.length; j++) {
      var r = cs[j][0], c = cs[j][1];
      if (r < 0 || c < 0 || r >= N || c >= N || occ[r * N + c]) return false;
    }
    return true;
  }
  function randomFleet() {
    for (var tries = 0; tries < 500; tries++) {
      var fl = [], ok = true;
      for (var i = 0; i < FLEET.length && ok; i++) {
        var placed = false;
        for (var k = 0; k < 200 && !placed; k++) {
          var s = { id: FLEET[i].id, h: Math.random() < 0.5, r: Math.floor(Math.random() * N), c: Math.floor(Math.random() * N) };
          if (fitsOn(fl, s)) { fl.push(s); placed = true; }
        }
        ok = placed;
      }
      if (ok) return fl;
    }
    return [];
  }
  function turnOf(doc) {
    if (!doc.moves.length) return doc.first || "shore";
    return other(doc.moves[doc.moves.length - 1].by);
  }
  function ready(doc) { return !!(doc.gid && doc.teams.shore && doc.teams.crew && doc.teams.shore.fleet && doc.teams.crew.fleet); }
  /* Answer move mv against `fleet` (the defender's own, decrypted), given its earlier answered shots. */
  function answer(doc, owner, fleet, mv) {
    var hit = {};
    doc.moves.forEach(function (m) { if (m.by !== owner && m.n !== mv.n && m.res) hit[m.r * N + m.c] = 1; });
    hit[mv.r * N + mv.c] = 1;
    var found = null;
    fleet.forEach(function (s) { shipCells(s).forEach(function (p) { if (p[0] === mv.r && p[1] === mv.c) found = s; }); });
    var res = "miss", ship, cells;
    if (found) {
      cells = shipCells(found);
      var all = cells.every(function (p) { return hit[p[0] * N + p[1]]; });
      res = all ? "sunk" : "hit";
      if (all) ship = found.id;
    }
    var gone = fleet.every(function (s) { return shipCells(s).every(function (p) { return hit[p[0] * N + p[1]]; }); });
    return { res: res, ship: ship, cells: res === "sunk" ? cells : undefined, allSunk: gone };
  }
  function applyAnswer(doc, mv, a) {
    mv.res = a.res; mv.rt = new Date().toISOString();
    if (a.ship) { mv.ship = a.ship; mv.cells = a.cells; }
    if (a.allSunk) doc.over = { winner: mv.by, t: mv.rt };
  }
  function marksAgainst(doc, owner) {
    var m = {};
    doc.moves.forEach(function (mv) {
      if (mv.by === owner) return;
      m[mv.r * N + mv.c] = mv.res || "pending";
    });
    doc.moves.forEach(function (mv) {
      if (mv.by !== owner && mv.res === "sunk" && mv.cells) mv.cells.forEach(function (p) { m[p[0] * N + p[1]] = "sunk"; });
    });
    return m;
  }
  function sunkIds(doc, owner) {
    var o = {};
    doc.moves.forEach(function (mv) { if (mv.by !== owner && mv.res === "sunk" && mv.ship) o[mv.ship] = mv; });
    return o;
  }

  /* ---------------- silhouettes ---------------- */
  function sil(f) {
    var base = 24, top = Math.max(1, base - f.mast), mid = 28, o = "";
    var hull = '<path d="M3 ' + base + ' L57 ' + base + ' L51 29 L9 29 Z" fill="' + f.hull + '" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/>';
    var sail = function (d) { return '<path d="' + d + '" fill="#F3F1EC" stroke="currentColor" stroke-width="1" stroke-linejoin="round"/>'; };
    if (f.rig === "gaff") {
      /* classic gaff sloop: gaff mainsail + jib, wooden hull with a bowsprit */
      o += '<line x1="3" y1="' + base + '" x2="-1" y2="' + (base - 2) + '" stroke="currentColor" stroke-width="1.2"/>';
      o += sail("M" + (mid + 1) + " " + (top + 5) + " L50 " + (top + 8) + " L50 " + (base - 1) + " L" + (mid + 1) + " " + (base - 1) + " Z");
      o += sail("M" + (mid - 1) + " " + (top + 5) + " L" + (mid - 1) + " " + (base - 1) + " L7 " + (base - 1) + " Z");
      o += '<line x1="' + mid + '" y1="' + (top + 3) + '" x2="' + mid + '" y2="' + base + '" stroke="currentColor" stroke-width="1.2"/>';
      o += '<line x1="' + mid + '" y1="' + (top + 5) + '" x2="51" y2="' + (top + 8) + '" stroke="currentColor" stroke-width="1.2"/>';
    } else if (f.rig === "ketch") {
      /* ketch: tall main mast, shorter mizzen aft */
      o += sail("M27 " + (top + 1) + " L27 " + (base - 1) + " L9 " + (base - 1) + " Z");
      o += sail("M29 " + (top + 3) + " L29 " + (base - 1) + " L42 " + (base - 1) + " Z");
      o += sail("M47 " + (top + 8) + " L47 " + (base - 1) + " L55 " + (base - 1) + " Z");
      o += '<line x1="28" y1="' + top + '" x2="28" y2="' + base + '" stroke="currentColor" stroke-width="1.2"/>';
      o += '<line x1="46" y1="' + (top + 7) + '" x2="46" y2="' + base + '" stroke="currentColor" stroke-width="1.2"/>';
    } else if (f.rig === "junk") {
      /* junk rig: battened fan sail on an unstayed mast, enclosed deck */
      o += sail("M28 " + (top + 2) + " L50 " + (top + 6) + " L52 " + (base - 5) + " L28 " + (base - 3) + " Z");
      o += '<path d="M28 ' + (top + 6) + ' L50.5 ' + (top + 9) + ' M28 ' + (top + 10) + ' L51 ' + (top + 12) + ' M28 ' + (top + 14) + ' L51.5 ' + (top + 15) + '" stroke="currentColor" stroke-width="0.8" fill="none"/>';
      o += '<line x1="28" y1="' + top + '" x2="28" y2="' + base + '" stroke="currentColor" stroke-width="1.4"/>';
      o += '<path d="M14 ' + base + ' Q15 ' + (base - 5) + ' 22 ' + (base - 5) + ' L34 ' + (base - 5) + ' Q40 ' + (base - 5) + ' 41 ' + base + ' Z" fill="#F3F1EC" stroke="currentColor" stroke-width="1"/>';
    } else {
      var deck = f.deck ? '<rect x="22" y="' + (base - 4) + '" width="16" height="4" rx="1" fill="#F3F1EC" stroke="currentColor" stroke-width="1"/>' : "";
      o += sail("M" + (mid - 1) + " " + (top + 1) + " L" + (mid - 1) + " " + (base - 1) + " L9 " + (base - 1) + " Z");
      o += sail("M" + (mid + 1) + " " + (top + 4) + " L" + (mid + 1) + " " + (base - 1) + " L52 " + (base - 1) + " Z");
      o += '<line x1="' + mid + '" y1="' + top + '" x2="' + mid + '" y2="' + base + '" stroke="currentColor" stroke-width="1.2"/>' + deck;
    }
    return '<svg class="bs-sil" viewBox="0 0 60 30" aria-hidden="true" focusable="false">' + o + hull + "</svg>";
  }

  /* ---------------- state ---------------- */
  var S = {
    doc: null, err: null, loading: true, busy: false,
    me: loadMe(), fleet: null,           /* my team's decrypted fleet */
    draft: [], pick: FLEET[0].id, horiz: true, sel: null,
    msg: null, last: 0, adminOpen: false, joinOpen: false
  };
  var root;

  function loadMe() {
    try { var r = JSON.parse(localStorage.getItem(STORE) || "{}"); return r && typeof r === "object" ? r : {}; } catch (e) { return {}; }
  }
  function saveMe() { try { localStorage.setItem(STORE, JSON.stringify(S.me)); } catch (e) {} }
  function validName(team, nm) { return ROSTER[team] && ROSTER[team].indexOf(nm) >= 0 ? nm : ""; }
  function myTeam() {
    if (PRACTICE) return S.me.team || null;
    return S.doc && S.me.team && S.me.gid === S.doc.gid ? S.me.team : null;
  }
  /* A new game (new gid, new codes) invalidates the stored code; the last-picked name is kept. */
  function pruneMe(d) {
    if (d && S.me.gid && S.me.gid !== d.gid) { S.me = { name: S.me.name }; saveMe(); S.fleet = null; S.draft = []; S.sel = null; }
  }
  function say(kind, text) { S.msg = { kind: kind, text: text }; }
  var CANT = function () { say("warn", t("Could not reach the game. Starlink may be busy; try again in a minute.")); };

  /* ---------------- flows ---------------- */
  /* Read fresh, let mutator change it (return false = nothing to write), write, read back to verify. */
  function commit(mutator) {
    S.busy = true; render();
    return getDoc().then(function (fresh) {
      if (S.doc && fresh.gid !== S.doc.gid) { S.doc = fresh; throw new Error("newgame"); }
      return Promise.resolve(mutator(fresh)).then(function (ok) {
        if (ok === false) { S.doc = fresh; return false; }
        fresh.rev = (fresh.rev || 0) + 1;
        return putDoc(fresh).then(function () { return getDoc(); }).then(function (back) {
          S.doc = back;
          if (back.rev !== fresh.rev) throw new Error("clash");
          return true;
        });
      });
    }).catch(function (e) {
      if (e && e.message === "newgame") say("warn", t("A new game has started. Enter your team code again."));
      else if (e && e.message === "clash") say("warn", t("Two people moved at once. Please check the board and try again."));
      else CANT();
      return false;
    }).then(function (r) { S.busy = false; render(); return r; });
  }

  function refresh(manual) {
    if (S.busy) return Promise.resolve();
    if (manual) { S.loading = true; render(); }
    return getDoc().then(function (d) {
      if (S.doc && S.doc.gid !== d.gid) { S.fleet = null; S.draft = []; S.sel = null; }
      S.doc = d; pruneMe(d); S.err = null; S.loading = false; S.last = Date.now();
    }).catch(function () { S.err = true; S.loading = false; }).then(afterLoad).then(render);
  }

  /* For a signed-in player: unlock the fleet, answer a pending shot, reveal after the game. */
  function afterLoad() {
    var d = S.doc, me = myTeam();
    if (!d || !d.gid || !me) return Promise.resolve();
    var tm = d.teams[me], p = Promise.resolve();
    if (!S.fleet && tm && tm.fleet) p = readFleet(d, me).then(function (f) { if (f) S.fleet = f; });
    return p.then(function () {
      var last = d.moves[d.moves.length - 1];
      if (S.fleet && last && !last.res && last.by !== me && !d.over) return answerPending();
      if (S.fleet && d.over && !(d.reveal && d.reveal[me])) {
        return commit(function (fresh) {
          if (!fresh.over || (fresh.reveal && fresh.reveal[me])) return false;
          fresh.reveal = fresh.reveal || {}; fresh.reveal[me] = S.fleet; return true;
        });
      }
    });
  }
  function answerPending() {
    var me = S.me.team;
    return commit(function (fresh) {
      var last = fresh.moves[fresh.moves.length - 1];
      if (!last || last.res || last.by === me || fresh.over) return false;
      var a = answer(fresh, me, S.fleet, last);
      applyAnswer(fresh, last, a);
      if (a.res === "sunk") say("good", t("{team} sank your {boat}!", { team: teamName(last.by), boat: BY_ID[a.ship].name }));
      else if (a.res === "hit") say("info", t("{team} hit your fleet at {cell}.", { team: teamName(last.by), cell: cellName(last.r, last.c) }));
      else say("info", t("{team} missed at {cell}.", { team: teamName(last.by), cell: cellName(last.r, last.c) }));
      return true;
    });
  }

  function join(team, code) {
    var d = S.doc, tm = d && d.teams[team];
    if (!tm) { say("warn", t("That team is not set up yet.")); return render(); }
    S.busy = true; render();
    return teamKey(d, team, code).then(function (k) {
      if (k.chk !== tm.chk) throw new Error("bad");
      S.me = { name: S.me.name, team: team, code: normCode(code), gid: d.gid };
      saveMe(); S.fleet = null;
      if (tm.fleet) return decryptFleet(k.bits, tm.fleet).then(function (f) { S.fleet = f; });
    }).then(function () { say("good", t("You are on team {team}.", { team: teamName(team) })); })
      .catch(function () { say("warn", t("Wrong code.")); })
      .then(function () { S.busy = false; return afterLoad(); }).then(render);
  }
  function leave() { S.me = {}; S.fleet = null; S.draft = []; saveMe(); S.msg = null; render(); }

  function lockFleet() {
    var me = S.me.team, fl = S.draft.map(function (s) { return { id: s.id, r: s.r, c: s.c, h: s.h }; });
    if (!fleetValid(fl)) { say("warn", t("Place all {n} boats first.", { n: FLEET.length })); return render(); }
    S.busy = true; render();
    storeFleet(S.doc, me, fl).then(function (blob) {
      S.busy = false;
      return commit(function (fresh) {
        if (fresh.moves.length) return false;
        fresh.teams[me].fleet = blob; fresh.teams[me].placedAt = new Date().toISOString(); return true;
      });
    }).then(function (ok) {
      if (ok) { S.fleet = fl; S.draft = []; say("good", t("Fleet locked in. You can still change it until the first shot.")); }
      render();
    }).catch(function () { S.busy = false; CANT(); render(); });
  }

  function newGame(adminCode, codeShore, codeCrew, first) {
    S.busy = true; render();
    return pbkdf2(normCode(adminCode), ADMIN_SALT).then(function (bits) {
      if (hex(bits) !== ADMIN_HASH) throw new Error("bad");
      var gid = "g" + Date.now().toString(36);
      var doc = { v: 1, gid: gid, rev: 1, created: new Date().toISOString(), first: first === "random" ? (Math.random() < 0.5 ? "shore" : "crew") : first, teams: {}, moves: [], over: null, reveal: {} };
      var codes = { shore: codeShore, crew: codeCrew };
      return Promise.all(TEAMS.map(function (tm) {
        doc.teams[tm] = { salt: randomSalt(), fleet: null };
        return teamKey(doc, tm, codes[tm]).then(function (k) { doc.teams[tm].chk = k.chk; });
      })).then(function () { return putDoc(doc); }).then(function () {
        S.doc = doc; S.fleet = null; S.draft = []; S.sel = null; S.me = { name: S.me.name };
        try { localStorage.setItem(ADMIN_STORE, JSON.stringify({ gid: gid, shore: codeShore, crew: codeCrew })); } catch (e) {}
        saveMe();
        say("good", t("New game started."));
      });
    }).catch(function (e) {
      if (e && e.message === "bad") say("warn", t("Wrong admin code.")); else CANT();
    }).then(function () { S.busy = false; render(); });
  }

  /* Crew shots only: confirm this connection belongs to SpaceX Starlink (AS14593).
     One tiny lookup at fire time, never on refresh. Client-side only (see README). */
  var STARLINK_ASN = 14593;
  var ASN_SERVICES = [
    { url: "https://ipwho.is/", asn: function (j) { return j && j.success !== false && j.connection ? Number(j.connection.asn) : NaN; } },
    { url: "https://ipapi.co/json/", asn: function (j) { return j && j.asn ? Number(String(j.asn).replace(/\D/g, "")) : NaN; } },
    { url: "https://ipinfo.io/json", asn: function (j) { var m = j && /^AS(\d+)/.exec(j.org || ""); return m ? Number(m[1]) : NaN; } }
  ];
  /* resolves true (Starlink) / false (some other network); rejects when no service answered */
  function onStarlink() {
    var i = 0;
    function next() {
      if (i >= ASN_SERVICES.length) return Promise.reject(new Error("asn"));
      var svc = ASN_SERVICES[i++];
      return tfetch(svc.url).then(function (r) { if (!r.ok) throw new Error("x"); return r.json(); }).then(function (j) {
        var n = svc.asn(j);
        if (!isFinite(n)) throw new Error("x");
        return n === STARLINK_ASN;
      }).catch(next);
    }
    return next();
  }

  function fire() {
    var me = S.me.team, sel = S.sel, nm = validName(me, S.me.name);
    if (!sel) return;
    if (!nm) { say("warn", t("Pick who is firing first.")); return render(); }
    var gate = me === "crew" && !PRACTICE ? (S.busy = true, say("info", t("Checking that you are on board…")), render(), onStarlink()) : Promise.resolve(true);
    gate.then(function (ok) {
      S.busy = false;
      if (!ok) { say("warn", t("This connection is not the boat’s Starlink, so the Crew cannot fire from here.")); render(); return null; }
      return doFire(me, sel, nm);
    }).catch(function () {
      S.busy = false; say("warn", t("Couldn’t confirm you’re on board.")); S.msg.retry = true; render();
    });
  }
  function doFire(me, sel, nm) {
    return commit(function (fresh) {
      if (!ready(fresh) || fresh.over || turnOf(fresh) !== me) { say("warn", t("It is not your turn.")); return false; }
      var last = fresh.moves[fresh.moves.length - 1];
      if (last && !last.res && last.by !== me) {
        if (!S.fleet) return false;
        applyAnswer(fresh, last, answer(fresh, me, S.fleet, last));
        if (fresh.over) { say("warn", t("The game is over.")); return true; }
      }
      var dup = fresh.moves.some(function (m) { return m.by === me && m.r === sel[0] && m.c === sel[1]; });
      if (dup) { say("warn", t("You already fired there.")); return false; }
      fresh.moves.push({ n: fresh.moves.length + 1, by: me, name: nm, t: new Date().toISOString(), r: sel[0], c: sel[1] });
      return true;
    }).then(function (ok) {
      if (ok) { S.sel = null; say("info", t("Shot fired at {cell}. The answer arrives when the other team opens the page.", { cell: cellName(sel[0], sel[1]) })); }
      render();
    });
  }

  /* ---------------- rendering ---------------- */
  function boardHtml(owner, o) {
    o = o || {};
    var d = S.doc, marks = marksAgainst(d, owner), ships = {};
    var showFleet = o.fleet || (d.reveal && d.reveal[owner]) || (myTeam() === owner && S.fleet);
    if (showFleet) showFleet.forEach(function (s) { shipCells(s).forEach(function (p) { ships[p[0] * N + p[1]] = s.id; }); });
    var h = '<div class="bs-board" role="grid" aria-label="' + esc(o.label) + '"><div class="bs-corner"></div>';
    for (var c = 0; c < N; c++) h += '<div class="bs-ax">' + COLS.charAt(c) + "</div>";
    for (var r = 0; r < N; r++) {
      h += '<div class="bs-ax">' + (r + 1) + "</div>";
      for (var cc = 0; cc < N; cc++) {
        var k = r * N + cc, m = marks[k], sid = ships[k], cls = "bs-c", txt = "", state = t("open water");
        if (sid) { cls += " is-ship"; txt = BY_ID[sid].tag; state = BY_ID[sid].name; }
        if (m === "miss") { cls += " is-miss"; txt = "·"; state = t("miss"); }
        else if (m === "hit") { cls += " is-hit"; txt = "✕"; state = t("hit"); }
        else if (m === "sunk") { cls += " is-sunk"; txt = "✕"; state = t("sunk"); }
        else if (m === "pending") { cls += " is-pending"; txt = "?"; state = t("waiting for the answer"); }
        if (o.sel && o.sel[0] === r && o.sel[1] === cc) cls += " is-sel";
        var clickable = o.click && !m, tag = clickable ? "button" : "div";
        h += "<" + tag + ' class="' + cls + '"' + (clickable ? ' type="button" data-r="' + r + '" data-c="' + cc + '"' : "") +
          ' role="gridcell" aria-label="' + esc(cellName(r, cc) + ", " + state) + '">' + txt + "</" + tag + ">";
      }
    }
    return h + "</div>";
  }

  function placementBoard() {
    var occ = {}, h = '<div class="bs-board bs-place" role="grid" aria-label="' + esc(t("Place your fleet")) + '"><div class="bs-corner"></div>';
    S.draft.forEach(function (s) { shipCells(s).forEach(function (p) { occ[p[0] * N + p[1]] = s.id; }); });
    for (var c = 0; c < N; c++) h += '<div class="bs-ax">' + COLS.charAt(c) + "</div>";
    for (var r = 0; r < N; r++) {
      h += '<div class="bs-ax">' + (r + 1) + "</div>";
      for (var cc = 0; cc < N; cc++) {
        var sid = occ[r * N + cc];
        h += '<button type="button" class="bs-c' + (sid ? " is-ship" : "") + '" data-pr="' + r + '" data-pc="' + cc + '" aria-label="' + esc(cellName(r, cc) + (sid ? ", " + BY_ID[sid].name : "")) + '">' + (sid ? BY_ID[sid].tag : "") + "</button>";
      }
    }
    return h + "</div>";
  }

  function boatLine(f, extra) {
    return sil(f) + '<span class="bs-fn"><strong>' + esc(f.name) + "</strong><small>" + t("{n} cells", { n: f.len }) + " · " + metres(f.loa) + " m</small></span>" + extra;
  }
  function fleetList(owner) {
    var sunk = sunkIds(S.doc, owner);
    return '<ul class="bs-fleet">' + FLEET.map(function (f) {
      var done = !!sunk[f.id];
      return '<li class="' + (done ? "is-sunk" : "") + '">' + boatLine(f, '<span class="bs-fs">' + (done ? t("sunk") : t("afloat")) + "</span>") + "</li>";
    }).join("") + "</ul>";
  }

  function resText(m) {
    if (!m.res) return t("waiting for the answer");
    if (m.res === "sunk") return t("Sunk: {boat}", { boat: BY_ID[m.ship] ? BY_ID[m.ship].name : "?" });
    return m.res === "hit" ? t("Hit") : t("Miss");
  }
  function historyHtml(d) {
    if (!d.moves.length) return '<p class="bs-muted">' + t("No shots yet.") + "</p>";
    return '<ol class="bs-hist" reversed>' + d.moves.slice().reverse().map(function (m) {
      return '<li class="is-' + (m.res || "pending") + '"><span class="bs-hn">' + m.n + '</span><span class="bs-ht"><b class="bs-team bs-' + m.by + '">' + teamName(m.by) + "</b> " + esc(m.name || "") +
        " · <b>" + cellName(m.r, m.c) + '</b></span><span class="bs-hr">' + esc(resText(m)) + '</span><span class="bs-hw">' + esc(when(m.t)) + "</span></li>";
    }).join("") + "</ol>";
  }
  function lastShot(d) {
    var m = d.moves[d.moves.length - 1];
    if (!m) return "";
    return '<p class="bs-last"><span class="bs-k">' + t("Last shot") + "</span> " + esc(t("{team} ({name}) fired at {cell}: {result}.", { team: teamName(m.by), name: m.name || "?", cell: cellName(m.r, m.c), result: resText(m) })) +
      ' <span class="bs-muted">' + esc(when(m.t)) + "</span></p>";
  }

  function banner(d) {
    var me = myTeam();
    if (!d.gid) return { cls: "", html: t("No game yet. Sebi will start one.") };
    if (d.over) {
      return { cls: "bs-win", html: "<strong>" + esc(t("{team} win!", { team: teamName(d.over.winner) })) + "</strong> " + (me ? esc(me === d.over.winner ? t("Well sailed.") : t("Fair winds. Ask Sebi for a rematch.")) : "") };
    }
    if (!ready(d)) {
      var miss = TEAMS.filter(function (x) { return !(d.teams[x] && d.teams[x].fleet); }).map(teamName).join(" + ");
      return { cls: "", html: esc(t("Waiting for fleets: {teams}.", { teams: miss })) };
    }
    var turn = turnOf(d), mine = me === turn;
    return { cls: mine ? "bs-turn" : "", html: mine ? "<strong>" + esc(t("Your turn: fire one shot.")) + "</strong>" : "<strong>" + esc(t("{team} to fire.", { team: teamName(turn) })) + "</strong>" + (me ? " " + esc(t("Waiting for them.")) : "") };
  }

  function rosterSelect(team, cur) {
    return '<select id="bs-name" class="bs-in" aria-label="' + esc(t("Who is firing")) + '"><option value="">' + esc(t("Who is firing?")) + "</option>" +
      ROSTER[team].map(function (n) { return '<option value="' + esc(n) + '"' + (n === cur ? " selected" : "") + ">" + esc(n) + "</option>"; }).join("") + "</select>";
  }
  function joinHtml(d) {
    if (!d.gid) return "";
    var me = myTeam();
    if (PRACTICE) {
      return '<div class="bs-card bs-who"><p>' + (me ? t("You are playing for {team}.", { team: "<strong>" + teamName(me) + "</strong>" }) + " " : t("Who are you playing for?") + " ") +
        TEAMS.map(function (x) { return '<button type="button" class="bs-btn' + (me === x ? "" : " bs-ghost") + '" data-side="' + x + '">' + teamName(x) + "</button> "; }).join("") +
        (me ? '<button type="button" class="bs-link" data-act="leave">' + t("Watch only") + "</button>" : "") + "</p></div>";
    }
    if (me) {
      return '<div class="bs-card bs-who"><p>' + t("You are on team {team}.", { team: "<strong>" + teamName(me) + "</strong>" }) +
        ' <button type="button" class="bs-link" data-act="leave">' + t("Forget this device") + "</button></p>" +
        "</div>";
    }
    return '<details class="bs-card bs-join"' + (S.joinOpen ? " open" : "") + "><summary>" + t("Players: enter your team code") + "</summary>" +
      '<p class="bs-muted">' + t("Everyone can watch. Only Sebi and NETTUNO (Shore) and the people on board (Crew) can play. Enter your team code once; this device remembers it.") + "</p>" +
      '<div class="bs-row"><label class="bs-lbl">' + t("Team") + ' <select id="bs-jteam" class="bs-in"><option value="shore">' + teamName("shore") + '</option><option value="crew">' + teamName("crew") + "</option></select></label>" +
      '<label class="bs-lbl">' + t("Team code") + ' <input id="bs-jcode" class="bs-in" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="xxxx-xxxx-xxxx"></label>' +
      '<button type="button" class="bs-btn" data-act="join">' + t("Join") + "</button></div></details>";
  }

  function placementHtml() {
    var me = S.me.team, placedIds = {};
    S.draft.forEach(function (s) { placedIds[s.id] = 1; });
    var h = '<div class="bs-card"><h2 class="bs-h">' + t("Your fleet") + "</h2>";
    if (S.fleet && !S.draft.length) {
      return h + "<p>" + t("Your fleet is locked in. You can change it until the first shot.") + "</p>" +
        '<div class="bs-grid1">' + boardHtml(me, { label: t("Your fleet"), fleet: S.fleet }) + "</div>" +
        '<div class="bs-row"><button type="button" class="bs-btn bs-ghost" data-act="replace">' + t("Change my fleet") + "</button></div></div>";
    }
    return h + '<p class="bs-muted">' + t("Pick a boat, then tap its first square. Tap a placed boat to pick it up again. Only your team can see this.") + "</p>" +
      '<div class="bs-place-wrap"><div class="bs-grid1">' + placementBoard() + "</div><div><ul class=\"bs-fleet bs-pick\">" +
      FLEET.map(function (f) {
        return '<li><button type="button" class="bs-pickbtn' + (S.pick === f.id ? " is-on" : "") + (placedIds[f.id] ? " is-done" : "") + '" data-pick="' + f.id + '">' +
          boatLine(f, '<span class="bs-fs">' + (placedIds[f.id] ? "✓" : "") + "</span>") + "</button></li>";
      }).join("") + '</ul><div class="bs-row">' +
      '<button type="button" class="bs-btn bs-ghost" data-act="rotate">' + (S.horiz ? t("Across ↔") : t("Down ↕")) + "</button>" +
      '<button type="button" class="bs-btn bs-ghost" data-act="random">' + t("Random") + "</button>" +
      '<button type="button" class="bs-btn bs-ghost" data-act="clear">' + t("Clear") + "</button></div>" +
      '<div class="bs-row"><button type="button" class="bs-btn" data-act="lock"' + (S.draft.length === FLEET.length ? "" : " disabled") + ">" + t("Lock in fleet") + "</button></div></div></div></div>";
  }

  function adminHtml() {
    var saved = {}; try { saved = JSON.parse(localStorage.getItem(ADMIN_STORE) || "{}"); } catch (e) {}
    var cur = S.doc && saved.gid === S.doc.gid ? saved : null;
    return '<details class="bs-card bs-admin"' + (S.adminOpen ? " open" : "") + "><summary>" + t("New game (Sebi)") + "</summary>" +
      (cur ? '<p class="bs-codes"><b>' + teamName("shore") + ":</b> <code>" + esc(cur.shore) + "</code> · <b>" + teamName("crew") + ":</b> <code>" + esc(cur.crew) + "</code></p>" +
        '<p class="bs-muted">' + t("Team codes for the current game (only shown on the browser that started it).") + "</p>" : "") +
      '<p class="bs-muted">' + t("Starting a new game wipes the current one. The Crew code goes to the boat only.") + "</p>" +
      '<div class="bs-row"><label class="bs-lbl">' + t("Admin code") + ' <input id="bs-acode" type="password" class="bs-in" autocomplete="off"></label>' +
      '<label class="bs-lbl">' + t("Shore code") + ' <input id="bs-cs" class="bs-in" value="' + randomCode() + '" autocapitalize="none" spellcheck="false"></label>' +
      '<label class="bs-lbl">' + t("Crew code") + ' <input id="bs-cc" class="bs-in" value="' + randomCode() + '" autocapitalize="none" spellcheck="false"></label>' +
      '<label class="bs-lbl">' + t("Who fires first") + ' <select id="bs-first" class="bs-in"><option value="shore">' + teamName("shore") + '</option><option value="crew">' + teamName("crew") + '</option><option value="random">' + t("Random") + "</option></select></label>" +
      '<button type="button" class="bs-btn" data-act="newgame">' + t("Start new game") + "</button></div></details>";
  }

  function render() {
    if (!root) return;
    var d = S.doc, h = "";
    if (S.loading && !d) { root.innerHTML = '<p class="bs-loading">' + t("Loading the game…") + "</p>"; return; }
    if (!d) {
      root.innerHTML = '<div class="bs-card"><p>' + t("Could not reach the game. Starlink may be busy; try again in a minute.") + '</p><button type="button" class="bs-btn" data-act="refresh">' + t("Refresh") + "</button></div>";
      return;
    }
    var b = banner(d), me = myTeam(), vals = {};
    var focus = document.activeElement && document.activeElement.id;
    ["bs-jcode", "bs-acode", "bs-cs", "bs-cc"].forEach(function (id) { var e = document.getElementById(id); if (e) vals[id] = e.value; });

    if (PRACTICE) h += '<div class="bs-practice">' + t("Practice game: Sebi (Crew) against NETTUNO (Shore). No codes, and positions are not hidden.") + "</div>";
    h += '<div class="bs-banner ' + b.cls + '">' + b.html + "</div>";
    if (S.msg) h += '<p class="bs-msg is-' + S.msg.kind + '" role="status">' + esc(S.msg.text) + (S.msg.retry ? ' <button type="button" class="bs-btn bs-ghost" data-act="fire">' + t("Retry") + "</button>" : "") + "</p>";
    h += '<div class="bs-bar"><button type="button" class="bs-btn bs-ghost" data-act="refresh"' + (S.busy ? " disabled" : "") + ">" + (S.busy ? t("Working…") : t("Refresh")) + "</button>" +
      '<span class="bs-muted">' + (S.err ? t("Offline: showing the last board.") + " " : "") + (S.last ? esc(t("Updated {when}", { when: when(new Date(S.last).toISOString()) })) : "") + "</span></div>";
    h += joinHtml(d);
    if (d.gid) {
      if (me && !d.moves.length && !d.over) h += placementHtml();
      h += lastShot(d);
      var myTurn = !!(me && ready(d) && !d.over && turnOf(d) === me), canFire = myTurn && !!S.fleet;
      if (myTurn && !S.fleet) h += '<p class="bs-msg is-warn">' + t("Your fleet could not be unlocked on this device. Re-enter the team code.") + "</p>";
      h += '<div class="bs-boards">';
      if (me) {
        h += '<section class="bs-card"><h2 class="bs-h">' + esc(t("Enemy waters: {team}", { team: teamName(other(me)) })) + "</h2>" +
          boardHtml(other(me), { label: t("Enemy waters"), click: canFire && !S.busy, sel: S.sel }) +
          (canFire ? '<div class="bs-row bs-fire"><span>' + (S.sel ? t("Target: {cell}", { cell: "<b>" + cellName(S.sel[0], S.sel[1]) + "</b>" }) : t("Tap a square to aim.")) + "</span>" +
            rosterSelect(me, validName(me, S.me.name)) +
            '<button type="button" class="bs-btn" data-act="fire"' + (S.sel && !S.busy ? "" : " disabled") + ">" + t("Fire!") + "</button></div>" : "") + "</section>" +
          '<section class="bs-card"><h2 class="bs-h">' + esc(t("Your waters: {team}", { team: teamName(me) })) + "</h2>" + boardHtml(me, { label: t("Your waters") }) + "</section>";
      } else {
        TEAMS.forEach(function (x) { h += '<section class="bs-card"><h2 class="bs-h">' + esc(t("Waters of {team}", { team: teamName(x) })) + "</h2>" + boardHtml(x, { label: t("Waters of {team}", { team: teamName(x) }) }) + "</section>"; });
      }
      h += "</div>";
      h += '<div class="bs-boards">' + TEAMS.map(function (x) {
        return '<section class="bs-card"><h2 class="bs-h">' + esc(t("Fleet of {team}", { team: teamName(x) })) + "</h2>" + fleetList(x) + "</section>";
      }).join("") + "</div>";
      h += '<section class="bs-card"><h2 class="bs-h">' + t("Shots") + "</h2>" + historyHtml(d) + "</section>";
      h += '<p class="bs-muted bs-fine">' + (PRACTICE ? t("Practice game: boat positions are not hidden. A shot shows as ? until the other team opens the page and answers it.") : t("Each team’s boats stay encrypted until the game ends. A shot shows as ? until the other team opens the page and answers it.")) + "</p>";
    }
    if (!PRACTICE) h += adminHtml();
    root.innerHTML = h;
    Object.keys(vals).forEach(function (id) { var e = document.getElementById(id); if (e && vals[id]) e.value = vals[id]; });
    if (focus && /^bs-(jcode|acode|cs|cc)$/.test(focus)) { var f = document.getElementById(focus); if (f) { f.focus(); try { var l = f.value.length; f.setSelectionRange(l, l); } catch (e) {} } }
  }

  /* ---------------- events ---------------- */
  function onClick(ev) {
    if (!PRACTICE && !myTeam() && S.doc && S.doc.gid && ev.target.closest && ev.target.closest(".bs-board")) {
      S.joinOpen = true; say("info", t("Enter your team code to play. You only need to do this once on this device.")); render();
      var jp = document.querySelector(".bs-join"); if (jp && jp.scrollIntoView) jp.scrollIntoView({ block: "center" });
      return;
    }
    var el = ev.target.closest ? ev.target.closest("[data-act],[data-r],[data-pr],[data-pick],[data-side]") : null;
    if (!el) return;
    var act = el.getAttribute("data-act");
    if (el.hasAttribute("data-pick")) { S.pick = el.getAttribute("data-pick"); return render(); }
    if (el.hasAttribute("data-pr")) return placeAt(+el.getAttribute("data-pr"), +el.getAttribute("data-pc"));
    if (el.hasAttribute("data-r")) { S.sel = [+el.getAttribute("data-r"), +el.getAttribute("data-c")]; return render(); }
    if (act === "refresh") { S.msg = null; return refresh(true); }
    if (act === "join") { S.joinOpen = true; return join(document.getElementById("bs-jteam").value, document.getElementById("bs-jcode").value); }
    if (act === "leave") return leave();
    if (el.hasAttribute("data-side")) {
      S.me = { name: validName(el.getAttribute("data-side"), S.me.name), team: el.getAttribute("data-side") };
      S.fleet = null; S.draft = []; S.sel = null; saveMe(); S.msg = null; render(); return afterLoad().then(render);
    }
    if (act === "rotate") { S.horiz = !S.horiz; return render(); }
    if (act === "random") { S.draft = randomFleet(); return render(); }
    if (act === "clear") { S.draft = []; S.pick = FLEET[0].id; return render(); }
    if (act === "replace") { S.draft = S.fleet.map(function (s) { return { id: s.id, r: s.r, c: s.c, h: s.h }; }); S.fleet = null; return render(); }
    if (act === "lock") return lockFleet();
    if (act === "fire") { S.msg = null; return fire(); }
    if (act === "newgame") {
      S.adminOpen = true;
      var f = document.getElementById("bs-first").value;
      var a = document.getElementById("bs-acode").value, cs = document.getElementById("bs-cs").value, cc = document.getElementById("bs-cc").value;
      if (normCode(cs).length < 8 || normCode(cc).length < 8) { say("warn", t("Team codes need at least 8 letters or digits.")); return render(); }
      if (normCode(cs) === normCode(cc)) { say("warn", t("The two team codes must differ.")); return render(); }
      return newGame(a, cs, cc, f);
    }
  }
  function onChange(ev) {
    if (ev.target && ev.target.id === "bs-name") { S.me.name = validName(S.me.team, ev.target.value); saveMe(); }
  }
  function placeAt(r, c) {
    var hit = null;
    S.draft.forEach(function (s) { shipCells(s).forEach(function (p) { if (p[0] === r && p[1] === c) hit = s; }); });
    if (hit) { S.draft = S.draft.filter(function (s) { return s !== hit; }); S.pick = hit.id; S.horiz = hit.h; return render(); }
    var s = { id: S.pick, r: r, c: c, h: S.horiz };
    if (!fitsOn(S.draft.filter(function (o) { return o.id !== s.id; }), s)) { say("warn", t("That does not fit there.")); return render(); }
    S.draft = S.draft.filter(function (o) { return o.id !== s.id; }).concat([s]);
    S.msg = null;
    var next = FLEET.filter(function (f) { return !S.draft.some(function (o) { return o.id === f.id; }); })[0];
    if (next) S.pick = next.id;
    render();
  }

  /* ---------------- boot ---------------- */
  function boot() {
    root = document.getElementById("bs-app");
    if (!root) return;
    if (!w.crypto || !w.crypto.subtle) { root.innerHTML = "<p>" + t("This browser cannot run the game (it needs a secure connection).") + "</p>"; return; }
    root.addEventListener("click", onClick);
    root.addEventListener("change", onChange);
    root.addEventListener("toggle", function (ev) {
      var el = ev.target;
      if (el && el.classList) { if (el.classList.contains("bs-join")) S.joinOpen = el.open; else if (el.classList.contains("bs-admin")) S.adminOpen = el.open; }
    }, true);
    document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible" && Date.now() - S.last > 60000) refresh(false); });
    setInterval(function () { if (document.visibilityState === "visible" && !S.busy) refresh(false); }, POLL_MS);
    render();
    refresh(false);
  }
  if (w.DV && DV.ready) DV.ready(boot);
  else if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})(window);
