/* The photo heatmap on /sliceoflife (issue #281). MapLibre GL with OpenFreeMap tiles, recoloured in
   media/sliceoflife/map-style.json. The heat comes from media/sliceoflife/heat.json: photo counts per 0.1-degree
   grid cell (about 10 km), built on Pavel's Mac by tools/sliceoflife_heat.py; no exact positions, dates or file
   names. Zoom stops at 7, so a city shows as a few blobs at most. A click near an album's place opens the
   newest album there (places come from the album list, #album-points). */
(function () {
  var el = document.getElementById("map"), data = document.getElementById("album-points");
  if (!el || !data || !window.maplibregl) return;
  var albums = JSON.parse(data.textContent), map;
  function hide() { el.parentNode.parentNode.hidden = true; }
  try {
    map = new maplibregl.Map({
      container: el, style: "/media/sliceoflife/map-style.json?v=1",
      bounds: [[-168, 14], [-62, 66]], fitBoundsOptions: { padding: 12 },
      minZoom: 0.6, maxZoom: 7, dragRotate: false, pitchWithRotate: false, touchPitch: false,
      cooperativeGestures: true, attributionControl: { compact: true }
    });
  } catch (err) { hide(); return; }
  map.touchZoomRotate.disableRotation();
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
  map.on("error", function (ev) { if (ev && ev.error && /webgl/i.test(String(ev.error.message))) hide(); });

  map.on("load", function () {
    var at = el.querySelector(".maplibregl-ctrl-attrib"); if (at) at.classList.remove("maplibregl-compact-show");
    fetch("/media/sliceoflife/heat.json?v=1").then(function (r) { return r.json(); }).then(function (h) {
      var fc = { type: "FeatureCollection", features: h.cells.map(function (c) {
        return { type: "Feature", properties: { n: c[2] }, geometry: { type: "Point", coordinates: [c[0], c[1]] } };
      }) };
      map.addSource("heat", { type: "geojson", data: fc });
      var firstLabel = (map.getStyle().layers.filter(function (l) { return l.type === "symbol"; })[0] || {}).id;
      map.addLayer({
        id: "heat", type: "heatmap", source: "heat",
        paint: {
          "heatmap-weight": ["interpolate", ["linear"], ["ln", ["+", 1, ["get", "n"]]], 0, 0, 1, 0.25, 7, 1],
          "heatmap-intensity": ["interpolate", ["linear"], ["zoom"], 0, 0.9, 7, 1.6],
          "heatmap-radius": ["interpolate", ["linear"], ["zoom"], 0, 11, 2, 17, 4, 26, 7, 40],
          "heatmap-opacity": 0.88,
          /* The reference: a purple halo, then blue, green, yellow and a pink core */
          "heatmap-color": ["interpolate", ["linear"], ["heatmap-density"],
            0, "rgba(150, 110, 240, 0)", 0.06, "rgba(160, 120, 245, 0.35)", 0.2, "rgba(135, 110, 245, 0.8)",
            0.38, "#5d8bff", 0.55, "#4cd38b", 0.72, "#f4e04d", 0.88, "#ffa6c1", 1, "#ff79a8"]
        }
      }, firstLabel);
    }).catch(function () {});
  });

  /* Hover and click: the album places nearest the pointer (within 28 px); the newest album wins. */
  var tip = document.createElement("div"); tip.className = "map-tip"; tip.hidden = true; el.appendChild(tip);
  function near(pt) {
    var best = null;
    albums.forEach(function (a) {
      a.p.forEach(function (xy) {
        var q = map.project(xy), d = Math.hypot(q.x - pt.x, q.y - pt.y);
        if (d > 28) return;
        if (!best || a.d > best.a.d || (a.d === best.a.d && d < best.dist)) best = { a: a, dist: d, at: q };
      });
    });
    return best;
  }
  map.on("mousemove", function (ev) {
    var b = near(ev.point);
    map.getCanvas().style.cursor = b ? "pointer" : "";
    if (!b) { tip.hidden = true; return; }
    tip.innerHTML = ""; tip.appendChild(document.createTextNode(b.a.t));
    var s = document.createElement("span"); s.textContent = b.a.l; tip.appendChild(s);
    tip.style.left = b.at.x + "px"; tip.style.top = b.at.y + "px"; tip.hidden = false;
  });
  map.on("mouseout", function () { tip.hidden = true; });
  map.on("click", function (ev) {
    var b = near(ev.point);
    if (b) location.href = "/sliceoflife/" + b.a.s;
  });
})();
