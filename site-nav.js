/* Shared site navigation for the redesigned site.
 * Reads window.DISCOVOLANTE_HISTORY (articles.js) to build:
 *  - the top bar (wordmark, Tracker / History submenu, hamburger panel)
 *  - the archive index on history.html (#article-index)
 *  - chapter numbers: any element with data-chapter-of="<article id>" gets "Chapter 0N"
 */
(function () {
  "use strict";

  var T = function (k, v) { return window.DV ? DV.t(k, v) : k; };
  function fileName() {
    var parts = (window.location.pathname || "").split("/");
    var name = parts[parts.length - 1] || "";
    return name === "" ? "index.html" : name;
  }
  function esc(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function cur(href, page) {
    return href === page || (href === "index.html" && (page === "" || page === "index.html")) ? ' aria-current="page"' : "";
  }
  function shortTitle(a) { return String(a.title || "").replace(/\s*\([^)]*\)\s*$/, ""); }

  function renderNav(page, articles) {
    var onHistory = page === "history.html" || /^history-/.test(page);
    var items = articles.map(function (a, i) {
      return '<li><a href="' + esc(a.href) + '"' + cur(a.href, page) + '><span class="n">' + pad(i + 1) + "</span><span>" + esc(a.title) + "</span></a></li>";
    }).join("");
    var panelItems = articles.map(function (a, i) {
      return '<a href="' + esc(a.href) + '"' + cur(a.href, page) + '><span class="n">' + pad(i + 1) + "</span>" + esc(a.title) + "</a>";
    }).join("");
    return (
      '<div class="topbar">' +
        '<div class="container topbar-inner">' +
          '<a class="wordmark" href="index.html">Discovolante</a>' +
          (window.DV ? DV.langSwitch() : "") +
          '<nav class="navlinks" aria-label="' + T("Site") + '">' +
            '<a href="index.html"' + cur("index.html", page) + ">" + T("Tracker") + "</a>" +
            '<details class="nav-drop' + (onHistory ? " is-active" : "") + '">' +
              "<summary" + (onHistory ? ' aria-current="page"' : "") + ">" + T("History") + "</summary>" +
              "<ul>" +
                '<li><a href="history.html"' + cur("history.html", page) + '><span class="n">—</span><span>' + T("All articles") + '</span></a></li>' +
                items +
              "</ul>" +
            "</details>" +
            '<a href="games.html"' + cur("games.html", page) + ">" + T("Games") + "</a>" +
          "</nav>" +
          '<button class="burger" type="button" aria-label="' + T("Menu") + '" aria-expanded="false" aria-controls="menu-panel"><span></span><span></span></button>' +
        "</div>" +
        '<div class="menu-panel" id="menu-panel" hidden>' +
          '<div class="container">' +
            '<a href="index.html"' + cur("index.html", page) + '><span class="n">001</span>' + T("Tracker") + '</a>' +
            '<a href="history.html"' + cur("history.html", page) + '><span class="n">—</span>' + T("History · all articles") + '</a>' +
            panelItems +
            '<a href="games.html"' + cur("games.html", page) + '><span class="n">—</span>' + T("Games") + '</a>' +
          "</div>" +
        "</div>" +
      "</div>"
    );
  }

  function renderIndex(articles) {
    return articles.map(function (a, i) {
      return (
        '<a class="idx-item" href="' + esc(a.href) + '">' +
          '<h2 class="display">' + esc(shortTitle(a)) + ".</h2>" +
          '<div class="yr">' + esc(a.year || "") + "</div>" +
          '<div class="desc">' +
            (a.summary ? "<p>" + esc(a.summary) + "</p>" : "") +
            (a.source ? '<p class="src">' + esc(a.source) + "</p>" : "") +
            '<p class="go">' + T("Read →") + '</p>' +
          "</div>" +
        "</a>"
      );
    }).join("");
  }

  function fillChapters(articles) {
    var nodes = document.querySelectorAll("[data-chapter-of]");
    for (var i = 0; i < nodes.length; i++) {
      var id = nodes[i].getAttribute("data-chapter-of");
      for (var j = 0; j < articles.length; j++) {
        if (articles[j].id === id) { nodes[i].textContent = T("Chapter") + " " + pad(j + 1); break; }
      }
    }
  }

  function bind(root) {
    var burger = root.querySelector(".burger");
    var panel = root.querySelector("#menu-panel");
    if (burger && panel) {
      burger.addEventListener("click", function () {
        var open = burger.getAttribute("aria-expanded") === "true";
        burger.setAttribute("aria-expanded", open ? "false" : "true");
        panel.hidden = open;
      });
    }
    document.addEventListener("click", function (e) {
      var d = document.querySelector("details.nav-drop[open]");
      if (d && !d.contains(e.target)) d.removeAttribute("open");
    });
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape") return;
      var d = document.querySelector("details.nav-drop[open]");
      if (d) d.removeAttribute("open");
      if (burger && panel && !panel.hidden) { panel.hidden = true; burger.setAttribute("aria-expanded", "false"); }
    });
  }

  function init() {
    var articles = window.DISCOVOLANTE_HISTORY || [];
    var page = fileName();
    var mount = document.getElementById("site-nav");
    if (mount) { mount.innerHTML = renderNav(page, articles); bind(mount); }
    var index = document.getElementById("article-index");
    if (index) index.innerHTML = renderIndex(articles) || "<p>" + T("No articles yet.") + "</p>";
    fillChapters(articles);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
