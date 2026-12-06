/* Logbook hang-loose counts + anonymous replies. Preview only. */
(function (w) {
  "use strict";
  var LIKES_NS = "dv-shaka-preview-ec4ed5b7";
  var REPLIES_URL = "https://jsonstorage.com/nU8GKKg0bTVa2A";
  var REPLIES_KEY = "s6sd6ZBJiPC7Me8zJvGQO5YL0esa6Hwa";
  var STORE = "dv-logbook-shaka-preview-1";
  var ABACUS = "https://abacus.jasoncameron.dev";
  var TIMEOUT = 6000;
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
  function getOne(id, down) {
    return timeoutFetch(abacusUrl("get", id, down)).then(function (r) {
      if (r.status === 404) return 0;
      if (!r.ok) throw new Error("get");
      return r.json().then(function (j) {
        if (j && j.error) return 0;
        return readCount(j);
      });
    });
  }
  function hitOne(id, down) {
    return timeoutFetch(abacusUrl("hit", id, down)).then(function (r) {
      if (!r.ok) throw new Error("hit");
      return r.json().then(readCount);
    });
  }
  function shownCount(rec) {
    if (!rec || !rec.ok) return null;
    return Math.max(0, (rec.up || 0) - (rec.dn || 0));
  }
  function loadLikes(id) {
    if (likeCache[id] && likeCache[id].ok) return Promise.resolve(likeCache[id]);
    return Promise.all([getOne(id, false), getOne(id, true)]).then(function (p) {
      likeCache[id] = { up: p[0], dn: p[1], ok: true };
      return likeCache[id];
    }).catch(function () {
      likeCache[id] = { up: 0, dn: 0, ok: false };
      return likeCache[id];
    });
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

  function shakaSvg() {
    var ns = "http://www.w3.org/2000/svg";
    var svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("class", "cl-shaka-icon");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
    var bg = document.createElementNS(ns, "rect");
    bg.setAttribute("class", "cl-shaka-bg");
    bg.setAttribute("x", "1");
    bg.setAttribute("y", "1");
    bg.setAttribute("width", "22");
    bg.setAttribute("height", "22");
    bg.setAttribute("rx", "5");
    var g = document.createElementNS(ns, "g");
    g.setAttribute("transform", "translate(1.1 0.6) scale(0.9)");
    var p = document.createElementNS(ns, "path");
    p.setAttribute("class", "cl-shaka-hand");
    /* Thumb and pinky extended, three fingers folded — a small hang-loose / shaka. */
    p.setAttribute("d",
      "M8.2 13.05c-1.9.1-3.45-1.45-3.35-3.35.12-2.15 1.95-3.4 3.4-2.15.4.35.7 1.05.85 1.95l.3 2.35" +
      "c.05-1.8.75-3.2 1.95-3.1.95.08 1.3 1.1 1.2 2.4l-.12 1.15" +
      "c.28-1.3.95-2.3 2.05-2.12.9.16 1.15 1.12.98 2.3l-.3 1.15" +
      "c1-2.2 2.85-3.4 4.25-2.5 1.4.85 1.15 2.85-.5 5.05-1.8 2.4-3.2 4.75-4.55 5.7-1.35.95-3.15.5-4.3-.7-1.35-1.4-1.95-4.2-1.95-6.28z");
    g.appendChild(p);
    svg.appendChild(bg);
    svg.appendChild(g);
    return svg;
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
      var rec = likeCache[id] && likeCache[id].ok ? likeCache[id] : { up: 0, dn: 0, ok: true };
      if (down) rec.dn = val;
      else rec.up = val;
      rec.ok = true;
      likeCache[id] = rec;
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
    btn.appendChild(shakaSvg());
    var count = document.createElement("span");
    count.className = "cl-shaka-count";
    btn.appendChild(count);
    setShakaUi(btn, id, likeCache[id]);
    btn.addEventListener("click", function (ev) { ev.preventDefault(); ev.stopPropagation(); toggleLike(id, btn); });
    var actions = document.createElement("div");
    actions.className = "cl-actions";
    actions.appendChild(btn);
    if (foot) foot.appendChild(actions);
    loadLikes(id).then(function (rec) { setShakaUi(btn, id, rec); });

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
