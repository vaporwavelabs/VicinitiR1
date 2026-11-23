/* ===== RIDANZA map detail: land and roads =====
   More of what is on the ground, drawn in every theme's own colours (each is a tint of the theme, so nothing clashes):
     LAND    woods, sand, rock, farmland, wetland and ice each get their own tint; so do neighbourhoods, shops and
             industry, schools and hospitals, sports grounds and cemeteries; runways are drawn
     ROADS   an edge on the bigger roads so they stand off the ground; bridges get rails; roads in tunnels are faded
             and dashed; one-way arrows close in; railways and piers are drawn
     NAMES   lakes, rivers and parks are named
   All of it comes from the map tiles the app already loads: no extra data. Settings › EXTRA MAP DETAIL turns it off.
   The map's style is rebuilt on a theme change, so the layers are put back, and re-tinted, whenever they are missing. */
(function () {
  'use strict';
  const V = window.__V; if (!V || !V.S || window.Detail) return;
  const S = V.S, D = window.Detail = { on: false, key: '' };
  const enabled = () => { const el = document.getElementById('st-detail'); let v = null; try { v = localStorage.getItem('st-detail'); } catch (_) {} if (window.Saver && (Saver.lite || Saver.save)) return false; return el ? el.checked : v !== '0'; };
  const rgb = (c) => { c = String(c || '').trim(); let m = c.match(/^#([0-9a-f]{6})$/i); if (m) { const n = parseInt(m[1], 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; } m = c.match(/^#([0-9a-f]{3})$/i); if (m) return m[1].split('').map((x) => parseInt(x + x, 16)); m = c.match(/rgba?\(([^)]+)\)/); if (m) return m[1].split(',').slice(0, 3).map(Number); return [200, 200, 200]; };
  const hex = (a) => '#' + a.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const lum = (a) => (0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]) / 255;
  const IDS = ['dt-landuse', 'dt-land', 'dt-runway', 'dt-casing', 'dt-rail', 'dt-rail-tie', 'dt-pier', 'dt-tunnel', 'dt-bridge', 'dt-oneway', 'dt-water-name', 'dt-park-name'];
  D.ids = IDS;
  // a road's width, as the app's own road layers draw it (so edges and rails fit them)
  const W18 = ['match', ['get', 'class'], 'motorway', 18, 'trunk', 14, 'primary', 14, 'secondary', 10, 'tertiary', 10, 8];
  const width = (k, add) => ['interpolate', ['exponential', 1.5], ['zoom'], 6, 0.5 * k + (add || 0) * 0.2, 18, ['+', ['*', W18, k], add || 0]];
  const BIG = ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary']]], ROAD = ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service']]];
  const LINE = ['==', ['geometry-type'], 'LineString'];

  function arrow(m) {
    if (m.hasImage('dt-arrow')) return;
    const n = 32, c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d');
    x.fillStyle = '#000'; x.beginPath(); x.moveTo(4, 13); x.lineTo(18, 13); x.lineTo(18, 7); x.lineTo(29, 16); x.lineTo(18, 25); x.lineTo(18, 19); x.lineTo(4, 19); x.closePath(); x.fill();
    m.addImage('dt-arrow', x.getImageData(0, 0, n, n), { sdf: true, pixelRatio: 2 });
  }
  function remove(m) { for (const id of IDS) try { if (m.getLayer(id)) m.removeLayer(id); } catch (_) {} D.on = false; D.key = ''; }

  function apply() {
    const m = S.map && S.map.map; if (!m || !m.getStyle || !m.getLayer || !m.getLayer('bg') || !m.getSource('pm')) return;
    try {
      if (!enabled()) { if (D.on || m.getLayer('dt-land')) remove(m); return; }
      const P = (id, p, d) => { try { const v = m.getLayer(id) ? m.getPaintProperty(id, p) : null; return typeof v === 'string' ? v : d; } catch (_) { return d; } };
      const bgc = P('bg', 'background-color', '#c8c8c6'), bg = rgb(bgc), light = lum(bg) > 0.45, k = [0, 0, 0], w = [255, 255, 255];
      const road = rgb(P('road-major', 'line-color', '#888888')), label = P('road-labels', 'text-color', light ? '#333333' : '#dddddd'), halo = P('road-labels', 'text-halo-color', bgc), water = rgb(P('water', 'fill-color', '#88aacc'));
      const key = [bgc, hex(road), label, hex(water)].join('|');
      const has = IDS.every((id) => m.getLayer(id));
      const order = () => {
        // kept in place whatever order the map's own layers arrived in: land on the ground, road edges under the roads
        { const ids = () => m.getStyle().layers.map((l) => l.id), below = (id, anchors) => { const L = ids(), a = anchors.find((x) => L.includes(x)); if (a && L.indexOf(id) > L.indexOf(a)) m.moveLayer(id, a); };
        for (const id of ['dt-landuse', 'dt-land', 'dt-runway']) below(id, ['tr-hill', 'circles-fill', 'buildings', 'buildings-3d', 'road-path', 'road-minor']);
        below('dt-casing', ['road-path', 'road-minor', 'road-medium']); }
      };
      if (has && key === D.key) { order(); return; }
      if (!has) {
        for (const id of IDS) try { if (m.getLayer(id)) m.removeLayer(id); } catch (_) {}
        arrow(m);
        const ground = ['tr-hill', 'circles-fill', 'buildings', 'buildings-3d', 'road-path'].find((id) => m.getLayer(id));   // land goes on the ground, under shading, buildings and roads
        const under = ['road-path', 'road-minor', 'road-medium'].find((id) => m.getLayer(id)), over = ['boundaries', 'road-labels', 'place-labels'].find((id) => m.getLayer(id));
        let font = ['Noto Sans Regular']; try { const f = m.getLayoutProperty('place-labels', 'text-font') || m.getLayoutProperty('road-labels', 'text-font'); if (f) font = f; } catch (_) {}
        const add = (l, before) => m.addLayer(Object.assign({ source: 'pm' }, l), before);
        add({ id: 'dt-landuse', type: 'fill', 'source-layer': 'landuse', paint: { 'fill-color': '#000', 'fill-opacity': 0.5 } }, ground);
        add({ id: 'dt-land', type: 'fill', 'source-layer': 'landcover', filter: ['in', ['get', 'class'], ['literal', ['wood', 'forest', 'sand', 'rock', 'farmland', 'wetland', 'ice']]], paint: { 'fill-color': '#000', 'fill-opacity': 0.6 } }, ground);
        add({ id: 'dt-runway', type: 'line', 'source-layer': 'aeroway', minzoom: 10, filter: LINE, layout: { 'line-cap': 'square' }, paint: { 'line-color': '#000', 'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 10, ['match', ['get', 'class'], 'runway', 2, 0.6], 16, ['match', ['get', 'class'], 'runway', 40, 10]] } }, ground);
        add({ id: 'dt-casing', type: 'line', 'source-layer': 'transportation', minzoom: 12, filter: ['all', LINE, BIG, ['!=', ['get', 'brunnel'], 'tunnel']], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#000', 'line-width': width(1, 2.5) } }, under);
        add({ id: 'dt-rail', type: 'line', 'source-layer': 'transportation', minzoom: 11, filter: ['all', LINE, ['==', ['get', 'class'], 'rail']], paint: { 'line-color': '#000', 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 0.8, 18, 3.5] } }, over);
        add({ id: 'dt-rail-tie', type: 'line', 'source-layer': 'transportation', minzoom: 14, filter: ['all', LINE, ['==', ['get', 'class'], 'rail']], paint: { 'line-color': '#000', 'line-width': ['interpolate', ['linear'], ['zoom'], 14, 3, 18, 9], 'line-dasharray': [0.15, 1.2] } }, over);
        add({ id: 'dt-pier', type: 'line', 'source-layer': 'transportation', minzoom: 13, filter: ['all', LINE, ['==', ['get', 'class'], 'pier']], paint: { 'line-color': '#000', 'line-width': ['interpolate', ['exponential', 1.5], ['zoom'], 13, 1, 18, 7] } }, over);
        add({ id: 'dt-tunnel', type: 'line', 'source-layer': 'transportation', minzoom: 12, filter: ['all', LINE, ROAD, ['==', ['get', 'brunnel'], 'tunnel']], paint: { 'line-color': '#000', 'line-opacity': 0.62, 'line-width': width(1.05, 0), 'line-dasharray': [1.2, 0.5] } }, over);
        add({ id: 'dt-bridge', type: 'line', 'source-layer': 'transportation', minzoom: 13, filter: ['all', LINE, ROAD, ['==', ['get', 'brunnel'], 'bridge']], paint: { 'line-color': '#000', 'line-width': ['interpolate', ['linear'], ['zoom'], 13, 0.8, 18, 2.2], 'line-gap-width': width(1, 1) } }, over);
        add({ id: 'dt-oneway', type: 'symbol', 'source-layer': 'transportation', minzoom: 15.5, filter: ['all', LINE, ROAD, ['in', ['get', 'oneway'], ['literal', [1, -1]]]], layout: { 'symbol-placement': 'line', 'symbol-spacing': 110, 'icon-image': 'dt-arrow', 'icon-size': ['interpolate', ['linear'], ['zoom'], 15.5, 0.55, 18, 0.9], 'icon-rotate': ['case', ['==', ['get', 'oneway'], -1], 180, 0], 'icon-rotation-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true }, paint: { 'icon-color': '#000', 'icon-opacity': 0.55 } }, over);
        const name = ['coalesce', ['get', 'name:en'], ['get', 'name_en'], ['get', 'name']];
        add({ id: 'dt-water-name', type: 'symbol', 'source-layer': 'water_name', minzoom: 9, layout: { 'text-field': name, 'text-font': font, 'text-size': 12.5, 'text-letter-spacing': 0.12, 'text-max-width': 7 }, paint: { 'text-color': '#000', 'text-halo-color': '#fff', 'text-halo-width': 1.2 } });
        add({ id: 'dt-park-name', type: 'symbol', 'source-layer': 'poi', minzoom: 13, filter: ['in', ['get', 'class'], ['literal', ['park', 'golf', 'stadium', 'cemetery']]], layout: { 'text-field': name, 'text-font': font, 'text-size': 11.5, 'text-max-width': 7, 'text-padding': 12 }, paint: { 'text-color': '#000', 'text-halo-color': '#fff', 'text-halo-width': 1.2 } });
      }
      order();
      // the tints: each a mix of the theme's ground with the thing's own colour (stronger on light themes)
      const t = (c, a, b) => hex(mix(bg, rgb(c), light ? a : b == null ? a * 0.6 : b)), set = (id, p, v) => { try { m.setPaintProperty(id, p, v); } catch (_) {} };
      set('dt-land', 'fill-color', ['match', ['get', 'class'], 'wood', t('#3f8a3c', 0.34), 'forest', t('#3f8a3c', 0.34), 'sand', t('#ead58a', 0.5), 'rock', t('#8d8779', 0.4), 'farmland', t('#cfc97a', 0.3), 'wetland', t('#4fa79a', 0.34), 'ice', t('#ffffff', 0.7, 0.3), bgc]);
      set('dt-landuse', 'fill-color', ['match', ['get', 'class'], 'residential', t(light ? '#8a8272' : '#ffffff', 0.07, 0.035), 'commercial', t('#d98a3a', 0.13), 'retail', t('#d98a3a', 0.15), 'industrial', t('#7a6f9a', 0.14), 'railway', t('#7a6f9a', 0.14), 'school', t('#d6b84a', 0.16), 'education', t('#d6b84a', 0.16), 'university', t('#d6b84a', 0.16), 'college', t('#d6b84a', 0.16), 'hospital', t('#e06a6a', 0.16), 'cemetery', t('#5f8f6a', 0.22), 'pitch', t('#3f9a4a', 0.3), 'playground', t('#3f9a4a', 0.24), 'stadium', t('#3f9a4a', 0.2), 'track', t('#3f9a4a', 0.2), 'military', t('#9a5a5a', 0.12), bgc]);
      set('dt-landuse', 'fill-opacity', 1); set('dt-land', 'fill-opacity', 1);
      const edge = hex(mix(road, light ? k : bg, light ? 0.38 : 0.55));
      set('dt-runway', 'line-color', hex(mix(bg, road, 0.55)));
      set('dt-casing', 'line-color', edge);
      set('dt-rail', 'line-color', hex(mix(bg, light ? k : w, 0.5))); set('dt-rail-tie', 'line-color', hex(mix(bg, light ? k : w, 0.5)));
      set('dt-pier', 'line-color', hex(mix(bg, road, 0.6)));
      set('dt-tunnel', 'line-color', bgc);
      set('dt-bridge', 'line-color', hex(mix(road, light ? k : bg, light ? 0.45 : 0.5)));
      set('dt-oneway', 'icon-color', label);
      set('dt-water-name', 'text-color', hex(mix(water, light ? k : w, 0.55))); set('dt-water-name', 'text-halo-color', hex(water));
      set('dt-park-name', 'text-color', hex(mix(rgb('#3f8a3c'), light ? k : w, light ? 0.35 : 0.45))); set('dt-park-name', 'text-halo-color', halo);
      D.on = true; D.key = key; D.err = null;
    } catch (e) { D.err = String(e && e.message || e); }
  }
  D.apply = apply;
  document.addEventListener('change', (e) => { if (e.target && e.target.id === 'st-detail') setTimeout(apply, 50); });
  let hooked = null;
  setInterval(() => { const m = S.map && S.map.map; if (m && m !== hooked && m.on) { hooked = m; D.on = false; D.key = ''; let t = 0; m.on('styledata', () => { clearTimeout(t); t = setTimeout(apply, 350); }); } apply(); }, 1500);
})();
