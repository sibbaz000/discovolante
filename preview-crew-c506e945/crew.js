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
  function whenUtc(iso) {
    var d = new Date(iso);
    return d.getUTCDate() + " " + MON[d.getUTCMonth()] + " " + p2(d.getUTCHours()) + ":" + p2(d.getUTCMinutes()) + " UTC";
  }
  function nm1(n) { return Number(n).toLocaleString("en-GB", { minimumFractionDigits: 1, maximumFractionDigits: 1 }); }
  function roleLabel(d, role) {
    var labels = d.role_labels || { captain: "Watch captain", watchman: "Watchman" };
    return labels[role] || role || "";
  }
  function crewNames(on) {
    if (!on || !on.crew) return [];
    return on.crew.map(function (p) { return typeof p === "string" ? p : p.name; });
  }

  function render(d) {
    root.textContent = "";
    if (!d || !d.ranking || !d.ranking.length) { root.hidden = true; return; }

    var head = el("div", "crew-head");
    var lab = el("p", "label", "Crew watch board");
    if (d.placeholder_names) lab.appendChild(el("span", "crew-chip", "Placeholder names"));
    head.appendChild(lab);
    var asof = d.departure_label && d.data_through_label
      ? "Miles sailed while on watch · since " + d.departure_label + " · to " + d.data_through_label
      : "Miles sailed while on watch · since " + whenUtc(d.departure_utc) + " · to " + whenUtc(d.data_through_utc);
    head.appendChild(el("p", "crew-asof", asof));
    root.appendChild(head);

    var card = el("div", "crew-card");

    var on = d.on_watch_now;
    var names = crewNames(on);
    if (on && names.length) {
      var now = el("div", "crew-now");
      var left = el("div", "crew-now-l");
      var k = el("p", "crew-now-k");
      k.appendChild(el("span", "crew-dot"));
      k.appendChild(document.createTextNode("On watch now"));
      left.appendChild(k);
      var title = el("p", "crew-now-names");
      names.forEach(function (n, i) {
        if (i) title.appendChild(el("span", "amp", "&"));
        title.appendChild(document.createTextNode(n));
      });
      left.appendChild(title);
      now.appendChild(left);
      card.appendChild(now);

      if (on.crew[0] && typeof on.crew[0] === "object") {
        var people = el("ul", "crew-now-people");
        on.crew.forEach(function (p) {
          var li = el("li", "crew-now-p");
          var who = el("div", "crew-now-who");
          who.appendChild(el("span", "crew-now-pn", p.name));
          var rl = roleLabel(d, p.role);
          if (rl) who.appendChild(el("span", "crew-role", rl));
          li.appendChild(who);
          li.appendChild(el("p", "crew-now-when", p.label || ""));
          var so = el("p", "crew-now-nm");
          so.appendChild(el("span", "hi", nm1(p.nm_so_far) + " nm"));
          so.appendChild(document.createTextNode(" so far"));
          li.appendChild(so);
          people.appendChild(li);
        });
        card.appendChild(people);
      }

      var nextLine = el("p", "crew-now-next");
      if (on.next && on.next.name) {
        nextLine.textContent = "Next: " + on.next.name + " relieves " + (on.next.relieves || "the watch") +
          " at " + (on.next.label || on.next.at_ship || "");
      } else if (on.next_crew && on.next_crew.length) {
        nextLine.textContent = "Next: " + on.next_crew.join(" & ");
      }
      if (nextLine.textContent) card.appendChild(nextLine);
    }

    var max = Math.max.apply(null, d.ranking.map(function (r) { return r.nm; })) || 1;
    var list = el("ol", "crew-list");
    var onSet = {};
    names.forEach(function (n) { onSet[n] = 1; });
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
      var bits = [];
      var rl = roleLabel(d, r.role);
      if (rl) bits.push(rl);
      bits.push(r.watches + (r.watches === 1 ? " watch" : " watches"));
      bits.push(nm1(r.hours) + " h");
      if (r.best_watch_nm != null) bits.push("best " + nm1(r.best_watch_nm) + " nm");
      li.appendChild(el("p", "crew-sub", bits.join(" · ")));
      li.setAttribute("aria-label", "Rank " + r.rank + ", " + r.name + ", " + nm1(r.nm) + " nautical miles");
      list.appendChild(li);
    });
    card.appendChild(list);
    root.appendChild(card);

    var note = d.note || ("Watches are " + d.watch_hours + " h, two people on watch at a time. " +
      "Each person gets the miles the boat sailed while they were on.");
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
