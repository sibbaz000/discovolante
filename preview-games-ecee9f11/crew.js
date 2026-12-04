/* Crew watch leaderboard. Reads crew/leaderboard.json (written by crew/leaderboard.py) into #crew-board. */
(function () {
  "use strict";
  var root = document.getElementById("crew-board");
  if (!root) return;

  var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function p2(n) { return (n < 10 ? "0" : "") + n; }
  function when(iso) { var d = new Date(iso); return d.getUTCDate() + " " + MON[d.getUTCMonth()] + " " + p2(d.getUTCHours()) + ":" + p2(d.getUTCMinutes()) + " UTC"; }
  function hm(iso) { var d = new Date(iso); return p2(d.getUTCHours()) + ":" + p2(d.getUTCMinutes()); }
  function nm1(n) { return Number(n).toLocaleString("en-GB", { minimumFractionDigits: 1, maximumFractionDigits: 1 }); }

  function render(d) {
    root.textContent = "";
    if (!d || !d.ranking || !d.ranking.length) { root.hidden = true; return; }

    var head = el("div", "crew-head");
    var lab = el("p", "label", "Crew watch board");
    if (d.placeholder_names) lab.appendChild(el("span", "crew-chip", "Placeholder names"));
    head.appendChild(lab);
    head.appendChild(el("p", "crew-asof", "Miles sailed while on watch · since " + when(d.departure_utc) +
      " · to " + when(d.data_through_utc)));
    root.appendChild(head);

    var card = el("div", "crew-card");

    var on = d.on_watch_now;
    if (on && on.crew && on.crew.length) {
      var now = el("div", "crew-now");
      var left = el("div", "crew-now-l");
      var k = el("p", "crew-now-k");
      k.appendChild(el("span", "crew-dot"));
      k.appendChild(document.createTextNode("On watch now"));
      left.appendChild(k);
      var names = el("p", "crew-now-names");
      on.crew.forEach(function (n, i) {
        if (i) names.appendChild(el("span", "amp", "&"));
        names.appendChild(document.createTextNode(n));
      });
      left.appendChild(names);
      now.appendChild(left);
      var side = el("div", "crew-now-side");
      side.appendChild(el("span", "crew-time", hm(on.start) + "–" + hm(on.end) + " UTC"));
      var so = el("p", "", "");
      var hi = el("span", "hi", nm1(on.nm_so_far) + " nm");
      so.appendChild(hi);
      so.appendChild(document.createTextNode(" so far"));
      side.appendChild(so);
      if (on.next_crew && on.next_crew.length) side.appendChild(el("p", "crew-now-next", "Next: " + on.next_crew.join(" & ")));
      now.appendChild(side);
      card.appendChild(now);
    }

    var max = Math.max.apply(null, d.ranking.map(function (r) { return r.nm; })) || 1;
    var list = el("ol", "crew-list");
    var onSet = {};
    ((on && on.crew) || []).forEach(function (n) { onSet[n] = 1; });
    d.ranking.forEach(function (r) {
      var li = el("li", "crew-row" + (r.rank === 1 ? " is-lead" : ""));
      li.appendChild(el("span", "crew-rk", String(r.rank)));
      var nm = el("span", "crew-name", r.name);
      if (onSet[r.name]) nm.appendChild(el("span", "crew-chip", "On watch"));
      li.appendChild(nm);
      var v = el("span", "crew-nm", nm1(r.nm));
      v.appendChild(el("small", "", "nm"));
      li.appendChild(v);
      var bar = el("span", "crew-bar");
      var fill = el("i");
      fill.style.width = Math.max(1, r.nm / max * 100).toFixed(1) + "%";
      bar.appendChild(fill);
      li.appendChild(bar);
      var sub = r.watches + (r.watches === 1 ? " watch" : " watches") + " · " + nm1(r.hours) + " h";
      if (r.best_watch_nm != null) sub += " · best " + nm1(r.best_watch_nm) + " nm";
      li.appendChild(el("p", "crew-sub", sub));
      li.setAttribute("aria-label", "Rank " + r.rank + ", " + r.name + ", " + nm1(r.nm) + " nautical miles");
      list.appendChild(li);
    });
    card.appendChild(list);
    root.appendChild(card);

    var note = "Watches are " + d.watch_hours + " h, two people each, changing at 00/06/12/18 UTC. " +
      "Both people on a watch get all the miles the boat sailed during it.";
    if (d.placeholder_names) note = "Placeholder names and a made-up rota until the real crew and watch schedule arrive. " + note;
    root.appendChild(el("p", "crew-note", note));
    root.hidden = false;
  }

  function load() {
    return fetch("crew/leaderboard.json?t=" + Date.now(), { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(render)
      .catch(function () { /* stay hidden */ });
  }
  load();
  setInterval(load, 15 * 60 * 1000);
})();
