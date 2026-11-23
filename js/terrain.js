/* ===== RIDANZA detailed 3D: terrain, sky and building shading =====
   On top of the map (MapLibre), in every theme:
     SHADED RELIEF   hills and canyons are shaded on the ground in all views (not over the satellite photo, which has
                     its own light), in the theme's own colours
     3D TERRAIN      in the 3D view the ground itself rises: climbs, ridges and switchbacks ahead are visible
     SKY             a sky and horizon haze in the tilted views, tinted to the theme, so the map has depth
     SHADING         one sun for the 3D buildings (lit from the south-west, darker on the far sides)
   Elevation: Mapzen Terrarium tiles on AWS Open Data (free, no key; credited on the map). They are only fetched while
   this is on (Settings › 3D TERRAIN, SKY AND SHADING), so it costs some data; off, the map is exactly as before.
   The map's style is rebuilt on a theme change, so everything here is put back whenever it is missing. */
(function () {
  'use strict';
  const V = window.__V; if (!V || !V.S || window.Terrain) return;
  const S = V.S, DEM = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
  const T = window.Terrain = { on: false, terrain: false, credit: 'Elevation: Mapzen, AWS Open Data' };
  const enabled = () => { const el = document.getElementById('st-terrain'); let v = null; try { v = localStorage.getItem('st-terrain'); } catch (_) {} if (window.Saver && Saver.save) return false; return el ? el.checked : v !== '0'; };
  // the rising ground is its own switch, off unless the rider turns it on (it is the heavy part; see the safety net)
  const ground = () => { const el = document.getElementById('st-ground'); let v = null; try { v = localStorage.getItem('st-ground'); } catch (_) {} return el ? el.checked : v === '1'; };
  const rgb = (c) => { c = String(c || '').trim(); let m = c.match(/^#([0-9a-f]{6})$/i); if (m) { const n = parseInt(m[1], 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; } m = c.match(/rgba?\(([^)]+)\)/); if (m) return m[1].split(',').slice(0, 3).map(Number); return [200, 200, 200]; };
  const hex = (a) => '#' + a.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const lum = (a) => (0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]) / 255;

  function apply() {
    const m = S.map && S.map.map; if (!m || !m.getStyle || !m.isStyleLoaded || (!m.isStyleLoaded() && !m.getLayer('bg'))) return;
    const want = enabled(), sat = !!(window.Layers && Layers.on && Layers.on.sat), view = window.MapView ? MapView.view : '3d';
    try {
      if (!want) {
        if (T.on) { try { m.setTerrain(null); } catch (_) {} try { if (m.getLayer('tr-hill')) m.removeLayer('tr-hill'); } catch (_) {} try { m.setSky(undefined); } catch (_) {} T.on = T.terrain = false; T.key = ''; document.body.classList.remove('tr-on'); credit(); }
        return;
      }
      const bg = rgb(m.getLayer('bg') ? m.getPaintProperty('bg', 'background-color') : '#c8c8c6'), light = lum(bg) > 0.45;
      const key = hex(bg) + '|' + sat + '|' + view;
      if (!m.getSource('tr-dem')) m.addSource('tr-dem', { type: 'raster-dem', tiles: [DEM], tileSize: 256, encoding: 'terrarium', maxzoom: 13, attribution: T.credit });
      if (!m.getSource('tr-dem3')) m.addSource('tr-dem3', { type: 'raster-dem', tiles: [DEM], tileSize: 256, encoding: 'terrarium', maxzoom: 13 });
      // shaded relief, on the ground under the buildings and roads
      if (!m.getLayer('tr-hill')) { const before = ['circles-fill', 'buildings', 'road-path'].find((id) => m.getLayer(id));
        m.addLayer({ id: 'tr-hill', type: 'hillshade', source: 'tr-dem', paint: {} }, before); T.key = ''; }
      // kept on the ground: under the buildings and roads, whatever order the layers arrived in
      { const ids = m.getStyle().layers.map((l) => l.id), under = ['circles-fill', 'buildings', 'buildings-3d', 'road-path', 'road-minor'].find((id) => ids.includes(id)); if (under && ids.indexOf('tr-hill') > ids.indexOf(under)) m.moveLayer('tr-hill', under); }
      const wantTerr = view === '3d' && !T.slow && ground() && !(window.Saver && Saver.lite);
      if (T.key !== key || T.terrain !== wantTerr || !T.on) {
        const k = [0, 0, 0], w = [255, 255, 255];
        m.setPaintProperty('tr-hill', 'hillshade-shadow-color', hex(mix(bg, k, light ? 0.55 : 0.8)));
        m.setPaintProperty('tr-hill', 'hillshade-highlight-color', hex(mix(bg, w, light ? 0.7 : 0.28)));
        m.setPaintProperty('tr-hill', 'hillshade-accent-color', hex(mix(bg, k, light ? 0.3 : 0.6)));
        m.setPaintProperty('tr-hill', 'hillshade-exaggeration', light ? 0.38 : 0.5);
        m.setPaintProperty('tr-hill', 'hillshade-illumination-direction', 315);
        m.setLayoutProperty('tr-hill', 'visibility', sat ? 'none' : 'visible');
        // the sky: a tint of the theme by day, near black with a glow at the horizon on the dark themes
        const skyTop = light ? mix([120, 178, 235], bg, 0.25) : mix(bg, [0, 0, 0], 0.55), hor = light ? mix(bg, w, 0.55) : mix(bg, w, 0.16);
        m.setSky({ 'sky-color': hex(skyTop), 'horizon-color': hex(hor), 'fog-color': hex(light ? mix(bg, w, 0.35) : mix(bg, k, 0.25)), 'sky-horizon-blend': 0.6, 'horizon-fog-blend': 0.55, 'fog-ground-blend': 0.55, 'atmosphere-blend': 0.6 });
        // one sun for the buildings
        m.setLight({ anchor: 'map', position: [1.4, 225, 42], color: '#ffffff', intensity: light ? 0.42 : 0.5 });
        try { if (m.getLayer('buildings-3d')) m.setPaintProperty('buildings-3d', 'fill-extrusion-vertical-gradient', true); } catch (_) {}
        // the ground rises in the 3D view only (flat views stay flat and light on the phone)
        if (wantTerr) m.setTerrain({ source: 'tr-dem3', exaggeration: 1.3 }); else m.setTerrain(null);
        T.terrain = wantTerr; T.key = key; T.on = true; document.body.classList.add('tr-on'); credit();
      }
    } catch (e) { T.err = String(e && e.message || e); }
  }
  T.apply = apply;
  /* SAFETY NET: the rising ground is the heavy part. If the map cannot keep up with it (frames more than 1/6 s apart
     for several seconds: an older phone, or one running hot), it is switched off by itself for this session and the
     shaded relief, sky and building light stay. A map that stutters while navigating is worse than a flat one. */
  const gaps = []; let last = 0, slowRuns = 0;
  function onRender() {
    const now = performance.now(); if (last && T.terrain) { gaps.push(now - last); if (gaps.length > 40) gaps.shift(); } last = now;
  }
  setInterval(() => {
    if (!T.terrain || gaps.length < 3) { gaps.length = 0; return; }
    const g = gaps.slice().sort((a, b) => a - b), med = g[Math.floor(g.length / 2)]; gaps.length = 0;
    slowRuns = med > 160 ? slowRuns + 1 : 0;
    if (slowRuns >= 2) { T.slow = true; T.key = ''; apply(); try { V.toast('3D ground switched off to keep the map smooth. Hill shading stays on.', 3500); } catch (_) {} }
  }, 3000);
  function credit() { try { if (window.Overwatch && Overwatch.credit) Overwatch.credit(); const el = document.getElementById('u2-credit'); if (el && T.on && !/Mapzen/.test(el.textContent)) el.textContent += ' · ' + T.credit; } catch (_) {} }
  document.addEventListener('change', (e) => { if (e.target && (e.target.id === 'st-terrain' || e.target.id === 'st-ground')) { if (e.target.id === 'st-ground') T.slow = false; setTimeout(apply, 50); } });
  let hooked = null;
  setInterval(() => { const m = S.map && S.map.map; if (m && m !== hooked && m.on) { hooked = m; T.on = false; T.key = ''; let t = 0; m.on('styledata', () => { clearTimeout(t); t = setTimeout(apply, 300); }); m.on('render', onRender); } apply(); if (T.on) credit(); }, 1500);
})();
