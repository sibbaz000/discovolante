/* Live base map: Mapbox Navigation Night recoloured to site colours, lighter land,
   fading to Mapbox Satellite Streets when zoomed in (Sebi approved 16 Dec 2026). */
(function () {
  "use strict";
  var DEMO = 4;
  var TOKEN = "pk.eyJ1Ijoic2ViaXNwYW5rcyIsImEiOiJjbXhxN2k1a2kwMXphMzBzNTlhcmM2MWN1In0.mAq_XZPE-dNVeGgtolJWag";
  var ATTR = '&copy; <a href="https://www.mapbox.com/about/maps/">Mapbox</a> &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> <a href="https://www.mapbox.com/map-feedback/" target="_blank">Improve this map</a>';
  var SWITCH_FROM = 8.5, SWITCH_TO = 9.5; // crossfade centred on zoom 9
  var NAMES = { 1: "1 - Navigation Night", 2: "2 - Navigation Night, Satellite Streets when zoomed in", 3: "3 - Navigation Night in site colours", 4: "4 - Site colours, Satellite Streets when zoomed in" };
  function dropEsri(map) {
    var esri = window.__dvOceanLayer;
    if (esri && map.hasLayer(esri)) map.removeLayer(esri);
  }
  function raster(style, opacity) {
    return L.tileLayer("https://api.mapbox.com/styles/v1/mapbox/" + style + "/tiles/256/{z}/{x}/{y}{r}?access_token=" + encodeURIComponent(TOKEN),
      { maxZoom: 19, tileSize: 256, opacity: opacity == null ? 1 : opacity, attribution: ATTR, crossOrigin: false });
  }
  function crossfade(map, underEl, sat) {
    function upd() {
      var z = map.getZoom();
      var t = Math.max(0, Math.min(1, (z - SWITCH_FROM) / (SWITCH_TO - SWITCH_FROM)));
      sat.setOpacity(t);
      if (underEl) underEl.style.opacity = String(1 - t);
    }
    map.on("zoom zoomend moveend", upd); upd();
    window.__dvDemoSwitch = { from: SWITCH_FROM, to: SWITCH_TO };
  }
  function start(map) {
    if (!map || map.__dvDemo) return;
    map.__dvDemo = true;
    dropEsri(map); setTimeout(function () { dropEsri(map); }, 0); setTimeout(function () { dropEsri(map); }, 1500);
    document.addEventListener("discovolante-theme", function () { setTimeout(function () { dropEsri(map); }, 50); });
    if (DEMO === 1) {
      raster("navigation-night-v1").addTo(map);
    } else if (DEMO === 2) {
      var night = raster("navigation-night-v1").addTo(map);
      var sat2 = raster("satellite-streets-v12", 0).addTo(map);
      crossfade(map, night.getContainer(), sat2);
    } else if (DEMO === 3) {
      window.__dvDemoGL = L.maplibreGL({ style: "navnight-site-style-lighter.json", attribution: ATTR }).addTo(map);
    } else if (DEMO === 4) {
      var gl4 = L.maplibreGL({ style: "navnight-site-style-lighter.json", attribution: ATTR }).addTo(map);
      window.__dvDemoGL = gl4;
      var sat4 = raster("satellite-streets-v12", 0).addTo(map);
      crossfade(map, gl4.getContainer(), sat4);
    }
  }
  document.addEventListener("dv-map-ready", function (ev) { start(ev.detail && ev.detail.map); });
  if (window.__dvLeaflet) start(window.__dvLeaflet);
})();
