/* HYBRID LABELLED MAP (prepared for review, not published).
   Up to zoom 10: today's Esri World Ocean Base, recoloured navy sea / cream land (unchanged).
   The Esri base has no real tiles past zoom 10 here, so it is capped at z10 and enlarged beyond.
   From zoom 11 up: OpenStreetMap tiles recoloured to the same navy/cream palette, which carry
   island, cay, town and bay names and stay sharp to zoom 19.
   Credit: "(c) OpenStreetMap contributors" is always shown in the attribution line. */
(function () {
  "use strict";
  var OSM_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
  var SHOW_FROM = 11;          // OSM shown at this zoom and above
  var ESRI_NATIVE_MAX = 10;    // last zoom with real Esri ocean tiles over the Caribbean
  var OSM_CREDIT = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors';

  function seaLand() {
    var el = document.getElementById("map") || document.documentElement;
    var cs = getComputedStyle(el);
    var parse = function (prop, fb) { return (cs.getPropertyValue(prop) || fb).split(",").map(function (s) { return parseInt(s.trim(), 10); }); };
    return { SEA: parse("--map-sea", "26, 36, 63"), LAND: parse("--map-land", "243, 241, 236") };
  }

  function start(map) {
    if (!map || map.__dvHybrid) return;
    map.__dvHybrid = true;

    var fixEsri = function () {
      var esri = window.__dvOceanLayer;
      if (esri && esri.options.maxNativeZoom !== ESRI_NATIVE_MAX) { esri.options.maxNativeZoom = ESRI_NATIVE_MAX; esri.redraw(); }
    };

    var pane = map.getPane("dvOsmPane");
    if (!pane) { pane = map.createPane("dvOsmPane"); pane.style.zIndex = 250; pane.style.pointerEvents = "none"; }

    var Layer = L.GridLayer.extend({
      createTile: function (coords, done) {
        var tile = document.createElement("canvas");
        tile.width = tile.height = 256;
        var ctx = tile.getContext("2d", { willReadFrequently: true });
        var img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = function () {
          try {
            ctx.drawImage(img, 0, 0, 256, 256);
            var d = ctx.getImageData(0, 0, 256, 256), px = d.data;
            var pal = seaLand(), SEA = pal.SEA, LAND = pal.LAND;
            // Dark theme: land is dim slate (46,52,74), so label ink goes to off-white instead.
            var darkPal = (LAND[0] + LAND[1] + LAND[2]) < 384;
            var INK_LAND = darkPal ? [243, 241, 236] : SEA;   // labels on land
            var INK_SEA = darkPal ? [214, 212, 206] : LAND;    // labels on water
            var N = 256, water = new Uint8Array(N * N), lum = new Float32Array(N * N);
            for (var p = 0, i = 0; p < N * N; p++, i += 4) {
              var R = px[i], G = px[i + 1], B = px[i + 2];
              water[p] = (B > R + 12 && B >= G - 4) ? 1 : 0;
              lum[p] = 0.299 * R + 0.587 * G + 0.114 * B;
            }
            var IW = N + 1, I = new Int32Array((N + 1) * IW);
            for (var y = 0; y < N; y++) {
              var row = 0;
              for (var x = 0; x < N; x++) { row += water[y * N + x]; I[(y + 1) * IW + (x + 1)] = I[y * IW + (x + 1)] + row; }
            }
            var K = 5;
            var out = ctx.createImageData(N, N), o = out.data;
            for (y = 0; y < N; y++) for (x = 0; x < N; x++) {
              var x0 = Math.max(0, x - K), x1 = Math.min(N - 1, x + K), y0 = Math.max(0, y - K), y1 = Math.min(N - 1, y + K);
              var sum = I[(y1 + 1) * IW + (x1 + 1)] - I[y0 * IW + (x1 + 1)] - I[(y1 + 1) * IW + x0] + I[y0 * IW + x0];
              var cnt = (x1 - x0 + 1) * (y1 - y0 + 1);
              var wf = sum * 2 > cnt;
              p = y * N + x; i = p * 4;
              var ink = Math.max(0, Math.min(1, (185 - lum[p]) / 95));
              // OSM draws names on water (bays, cays, marine parks) in blue/violet, which the
              // plain darkness test leaves faint; lift those by how far blue sits above green.
              if (wf) {
                var bg = px[i + 2] - px[i + 1];
                if (bg > 25) ink = Math.max(ink, Math.min(1, (bg - 25) / 45));
              }
              var base = wf ? SEA : LAND, tgt = wf ? INK_SEA : INK_LAND;
              for (var c = 0; c < 3; c++) o[i + c] = base[c] * (1 - ink) + tgt[c] * ink;
              o[i + 3] = 255;
            }
            ctx.putImageData(out, 0, 0);
          } catch (e) { /* leave tile as drawn */ }
          done(null, tile);
        };
        img.onerror = function () { done(null, tile); };   // transparent: enlarged Esri shows through
        img.src = L.Util.template(OSM_URL, coords);
        return tile;
      }
    });

    var osm = new Layer({ pane: "dvOsmPane", minZoom: SHOW_FROM, maxZoom: 19, maxNativeZoom: 19 });
    if (map.attributionControl) map.attributionControl.addAttribution(OSM_CREDIT);

    var sync = function () {
      fixEsri();
      var z = map.getZoom();
      if (z >= SHOW_FROM) { if (!map.hasLayer(osm)) osm.addTo(map); }
      else if (map.hasLayer(osm)) map.removeLayer(osm);
      var el = document.getElementById("map");
      if (el) el.setAttribute("data-dv-basemap", z >= SHOW_FROM ? "osm" : "esri");
    };
    map.on("zoomend", sync);
    sync();
    setTimeout(sync, 1500);

    var lastEff = (window.__dvTheme && window.__dvTheme.effective) || null;
    document.addEventListener("discovolante-theme", function (ev) {
      var eff = (ev && ev.detail && ev.detail.effective) || (window.__dvTheme && window.__dvTheme.effective) || null;
      if (eff === lastEff) return;
      lastEff = eff;
      setTimeout(fixEsri, 50);
      try { osm.redraw(); } catch (e) {}
    });
    window.__dvHybridOsm = osm;
  }

  document.addEventListener("dv-map-ready", function (ev) { start(ev.detail && ev.detail.map); });
  if (window.__dvLeaflet) start(window.__dvLeaflet);
})();
