/* Logbook hang-loose counts + anonymous replies. */
(function (w) {
  "use strict";
  var LIKES_NS = "dv-shaka-live-ba2165d3b6882816";
  var REPLIES_URL = "https://jsonstorage.com/kuDzplKiOymEX9";
  var REPLIES_KEY = "joTsmvEwaOFS9opgbLPj7f5Q2nZtcGiN";
  var STORE = "dv-logbook-shaka-live-1";
  var ABACUS = "https://abacus.jasoncameron.dev";
  var TIMEOUT = 15000; /* Abacus can be slow; reads are queued anyway */
  var MAX_TEXT = 500;
  var MAX_NAME = 40;

  var likeCache = Object.create(null); /* id -> {up, dn, ok} */
  var repliesDoc = null; /* { replies: { id: [ ... ] } } */
  var repliesOk = null; /* true/false once loaded */
  var drafts = Object.create(null);
  var inflightLike = Object.create(null);

  function t(k, v) { return (w.DV && DV.t) ? DV.t(k, v) : k; }

  function likedSet() {
    try {
      var raw = w.localStorage.getItem(STORE);
      var arr = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(arr) ? arr.map(String) : []);
    } catch (e) { return new Set(); }
  }
  function saveLiked(set) {
    try { w.localStorage.setItem(STORE, JSON.stringify(Array.from(set))); } catch (e) {}
  }

  function timeoutFetch(url, opts) {
    var ctrl = new AbortController();
    var to = setTimeout(function () { ctrl.abort(); }, TIMEOUT);
    var o = Object.assign({ cache: "no-store", signal: ctrl.signal }, opts || {});
    return fetch(url, o).finally(function () { clearTimeout(to); });
  }

  function abacusKey(id, down) {
    var k = String(id).replace(/[^A-Za-z0-9._-]/g, "_");
    if (!k) k = "post";
    return down ? k + "_d" : k;
  }
  function abacusUrl(kind, id, down) {
    return ABACUS + "/" + kind + "/" + encodeURIComponent(LIKES_NS) + "/" + encodeURIComponent(abacusKey(id, down));
  }
  function readCount(j) {
    return (j && typeof j.value === "number" && isFinite(j.value)) ? j.value : 0;
  }
  /* Abacus allows 30 requests per IP per 10 s. Every post reads two counters
     (likes and un-likes), so with ~30 posts a page load fired ~60 requests at
     once and about half came back 429, hiding those counts. All Abacus traffic
     now goes through one queue: reads are spaced out, clicks (hits) jump to the
     front, and a 429 / network error is retried after a pause. */
  var AB_WINDOW = 10000;
  var AB_MAX_READS = 10;   /* reads per window; the rest is kept for clicks */
  var AB_MAX_TOTAL = 24;   /* all requests per window, under the 30 limit */
  var AB_READ_GAP = 800;   /* ms between read starts: no bursts inside a window */
  var abPauseUntil = 0;    /* set when Abacus answers 429: hold everything */
  var abLastRead = 0;
  var AB_TRIES = 6;
  var abSent = [];         /* [{t, hit}] requests sent in the last window */
  var abQueue = [];        /* {hit, run, resolve, reject} */
  var abTimer = null;

  function abPrune(now) {
    while (abSent.length && now - abSent[0].t >= AB_WINDOW) abSent.shift();
  }
  function abReads(now) {
    abPrune(now);
    var n = 0;
    for (var i = 0; i < abSent.length; i++) if (!abSent[i].hit) n++;
    return n;
  }
  function abPump() {
    abTimer = null;
    if (!abQueue.length) return;
    var now = Date.now();
    abPrune(now);
    var hi = -1, lo = -1;
    for (var i = 0; i < abQueue.length; i++) {
      if (abQueue[i].hit) { if (hi < 0) hi = i; } else if (lo < 0) lo = i;
    }
    var idx = -1;
    if (now >= abPauseUntil && abSent.length < AB_MAX_TOTAL) {
      if (hi >= 0) idx = hi;
      else if (lo >= 0 && abReads(now) < AB_MAX_READS && now - abLastRead >= AB_READ_GAP) idx = lo;
    }
    if (idx < 0) {
      var waits = [];
      if (now < abPauseUntil) waits.push(abPauseUntil - now + 100);
      if (abSent.length) waits.push(AB_WINDOW - (now - abSent[0].t) + 100);
      if (lo >= 0) waits.push(AB_READ_GAP - (now - abLastRead));
      var wait = waits.length ? Math.min.apply(null, waits.filter(function (x) { return x > 0; }).concat([500])) : 500;
      abTimer = setTimeout(abPump, Math.max(100, wait));
      return;
    }
    if (!abQueue[idx].hit) abLastRead = Date.now();
    var job = abQueue.splice(idx, 1)[0];
    abSent.push({ t: Date.now(), hit: job.hit });
    Promise.resolve().then(job.run).then(job.resolve, job.reject).then(function () {
      if (!abTimer) abTimer = setTimeout(abPump, 0);
    });
  }
  function abEnqueue(hit, run) {
    return new Promise(function (resolve, reject) {
      abQueue.push({ hit: hit, run: run, resolve: resolve, reject: reject });
      if (!abTimer) abTimer = setTimeout(abPump, 0);
    });
  }
  function abRequest(url, hit) {
    function attempt(n) {
      return abEnqueue(hit, function () { return timeoutFetch(url); }).then(function (r) {
        if (r.status === 429 && n < AB_TRIES) {
          /* The rate-limit headers are not exposed to scripts. Hold the whole
             queue for a window ("try again in 10s"), then retry this one. */
          abPauseUntil = Math.max(abPauseUntil, Date.now() + AB_WINDOW + 500);
          return new Promise(function (res) { setTimeout(res, AB_WINDOW + 600); }).then(function () { return attempt(n + 1); });
        }
        return r;
      }, function (err) {
        if (n < AB_TRIES) {
          return new Promise(function (res) { setTimeout(res, 3000); }).then(function () { return attempt(n + 1); });
        }
        throw err;
      });
    }
    return attempt(0);
  }

  function getOne(id, down) {
    return abRequest(abacusUrl("get", id, down), false).then(function (r) {
      if (r.status === 404) return 0;
      if (!r.ok) throw new Error("get");
      return r.json().then(function (j) {
        if (j && j.error) return 0;
        return readCount(j);
      });
    });
  }
  function hitOne(id, down) {
    return abRequest(abacusUrl("hit", id, down), true).then(function (r) {
      if (!r.ok) throw new Error("hit");
      return r.json().then(readCount);
    });
  }
  function shownCount(rec) {
    if (!rec || !rec.ok) return null;
    return Math.max(0, (rec.up || 0) - (rec.dn || 0));
  }
  /* Last good counts, kept in this browser so a reload shows numbers at once
     while fresh values are queued. */
  var COUNT_STORE = "dv-logbook-shaka-counts-1";
  var likePending = Object.create(null);
  function storedCounts() {
    try {
      var o = JSON.parse(w.localStorage.getItem(COUNT_STORE) || "{}");
      return (o && typeof o === "object") ? o : {};
    } catch (e) { return {}; }
  }
  function saveCount(id, rec) {
    if (!rec || !rec.ok) return;
    try {
      var o = storedCounts();
      o[id] = { up: rec.up || 0, dn: rec.dn || 0 };
      w.localStorage.setItem(COUNT_STORE, JSON.stringify(o));
    } catch (e) {}
  }
  function cachedCount(id) {
    if (likeCache[id] && likeCache[id].ok) return likeCache[id];
    var c = storedCounts()[id];
    if (c && typeof c.up === "number" && typeof c.dn === "number") return { up: c.up, dn: c.dn, ok: true, stale: true };
    return null;
  }
  function loadLikes(id) {
    if (likePending[id]) return likePending[id];
    function side(down) {
      return getOne(id, down).then(function (v) { return { ok: true, v: v }; }, function () { return { ok: false }; });
    }
    likePending[id] = Promise.all([side(false), side(true)]).then(function (p) {
      var prev = cachedCount(id);
      var rec = { up: 0, dn: 0, ok: true };
      if (p[0].ok) rec.up = p[0].v; else if (prev) { rec.up = prev.up || 0; rec.stale = true; } else rec.ok = false;
      /* Un-likes are rare: if only the down-key read failed, show the likes. */
      if (p[1].ok) rec.dn = p[1].v; else if (prev) { rec.dn = prev.dn || 0; rec.stale = true; } else if (!p[0].ok) rec.ok = false;
      likeCache[id] = rec;
      if (p[0].ok && p[1].ok) saveCount(id, rec);
      return rec;
    }).then(function (rec) {
      delete likePending[id];
      return rec;
    });
    return likePending[id];
  }

  function loadReplies() {
    if (repliesOk !== null) return Promise.resolve(repliesOk);
    return timeoutFetch(REPLIES_URL).then(function (r) {
      if (!r.ok) throw new Error("replies");
      return r.json();
    }).then(function (doc) {
      if (!doc || typeof doc !== "object") throw new Error("replies");
      if (!doc.replies || typeof doc.replies !== "object") doc.replies = {};
      repliesDoc = doc;
      repliesOk = true;
      return true;
    }).catch(function () {
      repliesDoc = null;
      repliesOk = false;
      return false;
    });
  }
  function repliesFor(id) {
    var list = (repliesDoc && repliesDoc.replies && repliesDoc.replies[id]) || [];
    return Array.isArray(list) ? list : [];
  }

  var LINK_RE = /https?:\/\/|\/\/\w|\bwww\.|mailto:|\b[a-z0-9-]+\.(com|org|net|io|dev|xyz|info|biz|co|uk|it|es|me|app|edu|gov)\b/i;
  function stripHtml(s) {
    return String(s).replace(/<\/?[^>]+>/g, "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
  }
  function hasLink(s) { return LINK_RE.test(s); }
  function newId() {
    var t = Date.now().toString(36);
    var r = Math.random().toString(36).slice(2, 10);
    return "r-" + t + r;
  }

  /* 🤙 + light skin tone (U+1F919 U+1F3FB). Rendered as text, not an image. */
  var SHAKA = "\uD83E\uDD19\uD83C\uDFFB";

  function shakaEmoji() {
    var span = document.createElement("span");
    span.className = "cl-shaka-icon";
    span.setAttribute("aria-hidden", "true");
    span.setAttribute("focusable", "false");
    span.textContent = SHAKA;
    return span;
  }

  function fmtWhen(utc) {
    var d = new Date(utc);
    if (isNaN(d.getTime())) return "";
    var mon = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
    var hh = String(d.getUTCHours()).padStart(2, "0");
    var mm = String(d.getUTCMinutes()).padStart(2, "0");
    return hh + ":" + mm + " UTC · " + d.getUTCDate() + " " + mon[d.getUTCMonth()];
  }

  function setShakaUi(btn, id, rec) {
    var on = likedSet().has(id);
    var n = shownCount(rec);
    btn.classList.toggle("is-on", on);
    btn.setAttribute("aria-pressed", on ? "true" : "false");
    btn.setAttribute("title", on ? t("Remove hang loose") : t("Hang loose"));
    var count = btn.querySelector(".cl-shaka-count");
    if (!rec || !rec.ok || n == null) {
      btn.classList.add("is-count-hidden");
      btn.setAttribute("aria-label", on ? t("Remove hang loose") : t("Hang loose"));
      if (count) count.textContent = "";
    } else {
      btn.classList.remove("is-count-hidden");
      count.textContent = String(n);
      btn.setAttribute("aria-label",
        (on ? t("Remove hang loose") : t("Hang loose")) + " · " + n);
    }
  }

  function toggleLike(id, btn) {
    if (inflightLike[id]) return;
    var set = likedSet();
    var on = set.has(id);
    inflightLike[id] = true;
    var down = on; /* currently liked → hit the down key */
    hitOne(id, down).then(function (val) {
      var base = cachedCount(id);
      var rec = base ? { up: base.up || 0, dn: base.dn || 0, ok: true } : { up: 0, dn: 0, ok: true };
      if (down) rec.dn = val;
      else rec.up = val;
      rec.ok = true;
      likeCache[id] = rec;
      saveCount(id, rec);
      if (on) set.delete(id); else set.add(id);
      saveLiked(set);
      setShakaUi(btn, id, rec);
    }).catch(function () {
      /* leave state as it was; hide the number if we have no good count */
      var rec = likeCache[id];
      if (!rec || !rec.ok) setShakaUi(btn, id, rec);
    }).finally(function () { inflightLike[id] = false; });
  }

  function renderReplies(ul, id) {
    ul.textContent = "";
    repliesFor(id).forEach(function (r) {
      if (!r || typeof r.text !== "string") return;
      var li = document.createElement("li");
      li.className = "cl-reply";
      if (r.id) li.dataset.id = r.id;
      var line = document.createElement("p");
      line.className = "cl-reply-line";
      var who = document.createElement("span");
      who.className = "cl-reply-who";
      var name = (r.name && String(r.name).trim()) ? String(r.name).trim() : "";
      who.textContent = name && name !== "Anonymous" ? name : t("Anonymous");
      var sep = document.createElement("span");
      sep.className = "cl-reply-sep";
      sep.textContent = " - ";
      var body = document.createElement("span");
      body.className = "cl-reply-body";
      body.textContent = r.text;
      line.appendChild(who);
      line.appendChild(sep);
      line.appendChild(body);
      li.appendChild(line);
      ul.appendChild(li);
    });
  }

  function showErr(el, msg) {
    if (!el) return;
    if (!msg) { el.hidden = true; el.textContent = ""; return; }
    el.hidden = false;
    el.textContent = msg;
  }

  function saveReplies(doc) {
    return timeoutFetch(REPLIES_URL, {
      method: "PUT",
      headers: { "Content-Type": "application/json", "X-Bin-Key": REPLIES_KEY },
      body: JSON.stringify(doc)
    }).then(function (r) {
      if (!r.ok) throw new Error("put");
      return r.json().catch(function () { return {}; });
    });
  }

  function submitReply(id, form, ul, err) {
    var hp = form.querySelector(".cl-hp");
    if (hp && hp.value) { form.querySelector(".cl-reply-text").value = ""; showErr(err, ""); return; }
    var nameIn = form.querySelector(".cl-reply-name");
    var textIn = form.querySelector(".cl-reply-text");
    var name = stripHtml(nameIn.value).trim().slice(0, MAX_NAME);
    var text = stripHtml(textIn.value).trim();
    if (text.length > MAX_TEXT) text = text.slice(0, MAX_TEXT);
    if (!text) return;
    if (hasLink(name) || hasLink(text)) {
      showErr(err, t("Links aren't allowed in replies."));
      return;
    }
    showErr(err, "");
    var send = form.querySelector(".cl-reply-send");
    send.disabled = true;
    var entry = {
      id: newId(),
      name: name,
      text: text,
      utc: new Date().toISOString()
    };
    timeoutFetch(REPLIES_URL).then(function (r) {
      if (!r.ok) throw new Error("get");
      return r.json();
    }).then(function (doc) {
      if (!doc || typeof doc !== "object") throw new Error("get");
      if (!doc.replies || typeof doc.replies !== "object") doc.replies = {};
      var list = Array.isArray(doc.replies[id]) ? doc.replies[id].slice() : [];
      list.push(entry);
      doc.replies[id] = list;
      return saveReplies(doc).then(function () {
        repliesDoc = doc;
        repliesOk = true;
        textIn.value = "";
        delete drafts[id];
        renderReplies(ul, id);
        closeComposer();
      });
    }).catch(function () {
      showErr(err, t("Couldn't send the reply. Try again."));
    }).finally(function () { send.disabled = false; });
  }

  var openFormId = null;
  function closeComposer() {
    openFormId = null;
    document.querySelectorAll(".cl-reply-form").forEach(function (f) { f.hidden = true; });
    document.querySelectorAll(".cl-reply-err").forEach(function (e) { e.hidden = true; e.textContent = ""; });
    document.querySelectorAll(".cl-reply-btn").forEach(function (b) { b.setAttribute("aria-expanded", "false"); });
  }
  function openComposer(id, form, textEl, replyBtn) {
    if (openFormId === id) { closeComposer(); return; }
    closeComposer();
    openFormId = id;
    form.hidden = false;
    if (replyBtn) replyBtn.setAttribute("aria-expanded", "true");
    setTimeout(function () { try { textEl.focus(); } catch (e) {} }, 0);
  }
  if (!w.__dvSocialEsc) {
    w.__dvSocialEsc = true;
    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape" && openFormId) {
        ev.preventDefault();
        closeComposer();
      }
    });
  }

  function mount(art, id, foot) {
    if (!id) return;
    var old = art.querySelector(".cl-social");
    var prevForm = old && old.querySelector(".cl-reply-form");
    if (prevForm) {
      drafts[id] = {
        name: (prevForm.querySelector(".cl-reply-name") || {}).value || "",
        text: (prevForm.querySelector(".cl-reply-text") || {}).value || ""
      };
    }
    if (old) old.remove();
    if (foot) {
      var stale = foot.querySelector(".cl-actions") || foot.querySelector(".cl-shaka");
      if (stale && stale.classList.contains("cl-actions")) stale.remove();
      else if (stale) stale.remove();
    }

    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "cl-shaka";
    btn.appendChild(shakaEmoji());
    var count = document.createElement("span");
    count.className = "cl-shaka-count";
    btn.appendChild(count);
    setShakaUi(btn, id, cachedCount(id));
    btn.addEventListener("click", function (ev) { ev.preventDefault(); ev.stopPropagation(); toggleLike(id, btn); });
    var actions = document.createElement("div");
    actions.className = "cl-actions";
    actions.appendChild(btn);
    if (foot) foot.appendChild(actions);
    loadLikes(id).then(function (rec) { if (btn.isConnected) setShakaUi(btn, id, rec); });

    var wrap = document.createElement("div");
    wrap.className = "cl-social";
    art.appendChild(wrap);

    loadReplies().then(function (ok) {
      if (!ok) return; /* hide the reply UI if the store is down */
      var ul = document.createElement("ul");
      ul.className = "cl-replies";
      renderReplies(ul, id);
      var form = document.createElement("form");
      form.className = "cl-reply-form";
      form.id = "cl-reply-form-" + id;
      form.hidden = true;
      form.setAttribute("autocomplete", "off");
      var hp = document.createElement("input");
      hp.type = "text";
      hp.className = "cl-hp";
      hp.name = "company_website";
      hp.tabIndex = -1;
      hp.setAttribute("aria-hidden", "true");
      hp.setAttribute("autocomplete", "off");
      var name = document.createElement("input");
      name.type = "text";
      name.className = "cl-reply-name";
      name.maxLength = MAX_NAME;
      name.placeholder = t("Name (optional)");
      name.setAttribute("aria-label", t("Name (optional)"));
      name.setAttribute("autocomplete", "nickname");
      var text = document.createElement("input");
      text.type = "text";
      text.className = "cl-reply-text";
      text.maxLength = MAX_TEXT;
      text.placeholder = t("Write a reply");
      text.setAttribute("aria-label", t("Write a reply"));
      var send = document.createElement("button");
      send.type = "submit";
      send.className = "cl-reply-send";
      send.textContent = t("Send");
      var err = document.createElement("p");
      err.className = "cl-reply-err";
      err.hidden = true;
      var d = drafts[id];
      if (d) { name.value = d.name || ""; text.value = d.text || ""; }
      name.addEventListener("input", function () { drafts[id] = { name: name.value, text: text.value }; });
      text.addEventListener("input", function () { drafts[id] = { name: name.value, text: text.value }; });
      form.appendChild(hp);
      form.appendChild(name);
      form.appendChild(text);
      form.appendChild(send);
      form.addEventListener("submit", function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        submitReply(id, form, ul, err);
      });
      var replyBtn = document.createElement("button");
      replyBtn.type = "button";
      replyBtn.className = "cl-reply-btn";
      replyBtn.textContent = t("Reply");
      replyBtn.setAttribute("aria-expanded", "false");
      replyBtn.setAttribute("aria-controls", form.id);
      replyBtn.addEventListener("click", function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        openComposer(id, form, text, replyBtn);
      });
      actions.appendChild(replyBtn);
      wrap.appendChild(ul);
      wrap.appendChild(form);
      wrap.appendChild(err);
      if (openFormId === id) openComposer(id, form, text, replyBtn);
    });
  }

  w.DVSocial = { mount: mount };
})(window);
