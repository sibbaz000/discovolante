/* Live base map: Mapbox Navigation Night recoloured to site colours, lighter land,
   switching fully to Mapbox Satellite Streets from zoom 8 (no crossfade) (Sebi approved 16 Dec 2026). */
(function () {
  "use strict";
  var DEMO = 4;
  var TOKEN = "pk.eyJ1Ijoic2ViaXNwYW5rcyIsImEiOiJjbXhxN2k1a2kwMXphMzBzNTlhcmM2MWN1In0.mAq_XZPE-dNVeGgtolJWag";
  var ATTR = '&copy; <a href="https://www.mapbox.com/about/maps/">Mapbox</a> &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> <a href="https://www.mapbox.com/map-feedback/" target="_blank">Improve this map</a>';
  var SWITCH_AT = 8; // hard switch at zoom 8 (one zoom earlier than the old crossfade centre, zoom 9): full night below, full satellite from 8 up (Sebi, 17 Dec 2026:
                    // "transition fully from night to satellite. dont do the crossfade transition.")
  var NAMES = { 1: "1 - Navigation Night", 2: "2 - Navigation Night, Satellite Streets when zoomed in", 3: "3 - Navigation Night in site colours", 4: "4 - Site colours, Satellite Streets when zoomed in" };
  function dropEsri(map) {
    var esri = window.__dvOceanLayer;
    if (esri && map.hasLayer(esri)) map.removeLayer(esri);
  }
  function raster(style, opacity) {
    return L.tileLayer("https://api.mapbox.com/styles/v1/mapbox/" + style + "/tiles/256/{z}/{x}/{y}{r}?access_token=" + encodeURIComponent(TOKEN),
      { maxZoom: 19, tileSize: 256, opacity: opacity == null ? 1 : opacity, attribution: ATTR, crossOrigin: false });
  }
  function hardSwitch(map, underEl, sat) {
    function upd() {
      var on = map.getZoom() >= SWITCH_AT ? 1 : 0;   // no blend: 0 or 1 only
      sat.setOpacity(on);
      if (underEl) underEl.style.opacity = String(1 - on);
    }
    map.on("zoom zoomend moveend", upd); upd();
    window.__dvDemoSwitch = { at: SWITCH_AT, crossfade: false };
  }
  /* 21 Dec 2026: Mapbox began answering every style and tile request for this token with
     401 "Not Authorized - Invalid Token" (the token itself still checks as valid), so the
     Mapbox base drew only its flat background. Before switching, ask Mapbox for one small
     vector tile; if it is refused or unreachable, leave the Esri World Ocean Base (site
     colours) in place so the coastlines still show. Mapbox comes back by itself once the
     token works again. */
  function probeMapbox(cb) {
    var url = "https://api.mapbox.com/v4/mapbox.mapbox-streets-v8/3/2/3.vector.pbf?access_token=" + encodeURIComponent(TOKEN);
    var done = false;
    function fin(ok) { if (done) return; done = true; window.__dvMapboxOk = ok; cb(ok); }
    var timer = setTimeout(function () { fin(false); }, 8000);
    try {
      fetch(url, { cache: "no-store" }).then(function (r) { clearTimeout(timer); fin(r.ok); },
        function () { clearTimeout(timer); fin(false); });
    } catch (e) { clearTimeout(timer); fin(false); }
  }
  function start(map) {
    if (!map || map.__dvDemo) return;
    map.__dvDemo = true;
    probeMapbox(function (ok) {
      if (!ok) { map.__dvDemo = "esri-fallback"; return; }
      startMapbox(map);
    });
  }
  function startMapbox(map) {
    dropEsri(map); setTimeout(function () { dropEsri(map); }, 0); setTimeout(function () { dropEsri(map); }, 1500);
    document.addEventListener("discovolante-theme", function () { setTimeout(function () { dropEsri(map); }, 50); });
    if (DEMO === 1) {
      raster("navigation-night-v1").addTo(map);
    } else if (DEMO === 2) {
      var night = raster("navigation-night-v1").addTo(map);
      var sat2 = raster("satellite-streets-v12", 0).addTo(map);
      hardSwitch(map, night.getContainer(), sat2);
    } else if (DEMO === 3) {
      window.__dvDemoGL = L.maplibreGL({ style: "navnight-site-style-lighter.json", attribution: ATTR }).addTo(map);
    } else if (DEMO === 4) {
      var gl4 = L.maplibreGL({ style: "navnight-site-style-lighter.json", attribution: ATTR }).addTo(map);
      window.__dvDemoGL = gl4;
      var sat4 = raster("satellite-streets-v12", 0).addTo(map);
      hardSwitch(map, gl4.getContainer(), sat4);
    }
  }
  document.addEventListener("dv-map-ready", function (ev) { start(ev.detail && ev.detail.map); });
  if (window.__dvLeaflet) start(window.__dvLeaflet);
})();
