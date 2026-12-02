/* Shared site navigation. Reads window.DISCOVOLANTE_HISTORY (articles.js). */
(function () {
  "use strict";

  function fileName() {
    var parts = (window.location.pathname || "").split("/");
    var name = parts[parts.length - 1] || "";
    return name === "" ? "index.html" : name;
  }

  function esc(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function isCurrent(href, page) {
    if (href === page) return true;
    if (href === "index.html" && (page === "" || page === "index.html")) return true;
    return false;
  }

  function attrCurrent(href, page) {
    return isCurrent(href, page) ? ' aria-current="page"' : "";
  }

  function renderNav(page, articles) {
    var onHistory = page === "history.html" || /^history-/.test(page);
    var items = articles.map(function (a) {
      return "<li><a href=\"" + esc(a.href) + "\"" + attrCurrent(a.href, page) + ">" + esc(a.title) + "</a></li>";
    }).join("");
    return (
      '<nav class="site-nav" aria-label="Site">' +
        '<a href="index.html"' + attrCurrent("index.html", page) + ">Tracker</a>" +
        '<details class="nav-drop' + (onHistory ? " is-active" : "") + '">' +
          "<summary" + (onHistory ? ' aria-current="page"' : "") + ">History</summary>" +
          "<ul>" +
            '<li><a href="history.html"' + attrCurrent("history.html", page) + ">All articles</a></li>" +
            items +
          "</ul>" +
        "</details>" +
      "</nav>"
    );
  }

  function renderIndex(articles) {
    return articles.map(function (a) {
      var meta = [a.year, a.source].filter(Boolean).join(" · ");
      return (
        '<article class="article-card">' +
          "<h2><a href=\"" + esc(a.href) + "\">" + esc(a.title) + "</a></h2>" +
          (meta ? '<p class="card-meta">' + esc(meta) + "</p>" : "") +
          (a.summary ? "<p>" + esc(a.summary) + "</p>" : "") +
        "</article>"
      );
    }).join("");
  }

  function closeDrops(except) {
    var nodes = document.querySelectorAll("details.nav-drop[open]");
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i] !== except) nodes[i].removeAttribute("open");
    }
  }

  function bindDrop(root) {
    document.addEventListener("click", function (e) {
      var open = document.querySelector("details.nav-drop[open]");
      if (open && !open.contains(e.target)) closeDrops();
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") closeDrops();
    });
  }

  function init() {
    var articles = window.DISCOVOLANTE_HISTORY || [];
    var page = fileName();
    var mount = document.getElementById("site-nav");
    if (mount) mount.innerHTML = renderNav(page, articles);
    var index = document.getElementById("article-index");
    if (index) index.innerHTML = renderIndex(articles) || "<p>No articles yet.</p>";
    bindDrop();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
