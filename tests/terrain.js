// Detailed 3D: hill shading, sky and sunlit buildings (on by default), the rising 3D ground (opt-in, with a safety net),
// and the Settings switches. Elevation tiles are a stand-in (tests/_phone.js, o.terrain).
const H = require('./_phone.js');
const results = []; const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail) : '')); };
(async () => {
  const { b, pg, errs, db } = await H.open({ h: 844, terrain: 'hill' }); const E = (f, a) => pg.evaluate(f, a);
  await pg.waitForTimeout(4500);
  const st = () => E(() => { const m = __V.S.map.map, ls = m.getStyle().layers.map((l) => l.id); return { on: Terrain.on, hill: ls.indexOf('tr-hill'), bld: ls.indexOf('buildings'), road: ls.indexOf('road-minor'), vis: m.getLayer('tr-hill') ? m.getLayoutProperty('tr-hill', 'visibility') : null, shadow: m.getLayer('tr-hill') ? m.getPaintProperty('tr-hill', 'hillshade-shadow-color') : null, sky: m.getSky && m.getSky(), light: m.getLight && m.getLight(), terr: !!m.getTerrain(), err: Terrain.err || null, credit: document.getElementById('u2-credit').textContent }; });
  let s = await st();
  check('hill shading is on the map, on the ground under the buildings and roads', s.on && s.hill > 0 && s.hill < s.bld && s.hill < s.road && s.vis === 'visible' && !s.err, s);
  check('the elevation tiles were asked for, and their source is credited on the map', db.dem > 0 && /Elevation: Mapzen, AWS Open Data/.test(s.credit), { dem: db.dem, credit: s.credit });
  check('there is a sky with haze at the horizon, and one sun on the buildings', s.sky && /^#/.test(s.sky['sky-color']) && s.sky['fog-ground-blend'] > 0 && s.light && s.light.anchor === 'map', { sky: s.sky, light: s.light });
  check('the ground does not rise unless the rider turns that on', !s.terr);
  const light = s.shadow; await E(() => __V.setHudTheme('nvg')); await pg.waitForTimeout(4000); s = await st();
  check('a theme change keeps it all and re-tints it (darker shadows, dark sky on a dark theme)', s.on && s.hill > 0 && s.shadow !== light && s.sky && s.sky['sky-color'] !== '#000000' && parseInt(s.sky['sky-color'].slice(1, 3), 16) < 60, { was: light, now: s.shadow, sky: s.sky && s.sky['sky-color'] });
  await E(() => MapView.apply('sat')); await pg.waitForTimeout(2500);
  check('over the satellite photo the hill shading is hidden (the photo has its own light)', (await st()).vis === 'none');
  await E(() => MapView.apply('3d')); await pg.waitForTimeout(2000);
  // the rising ground: opt-in
  await E(() => __V.go('settings')); await pg.waitForTimeout(700);
  check('Settings has both switches: shading on, 3D GROUND (BETA) off', await E(() => { const a = document.getElementById('st-terrain'), g = document.getElementById('st-ground'); return a.checked && !g.checked && /HILL SHADING, SKY AND SUNLIT BUILDINGS/.test(a.closest('label').textContent) && /3D GROUND IN THE 3D VIEW \(BETA\)/.test(g.closest('label').textContent); }));
  await E(() => document.getElementById('st-ground').click()); await pg.waitForTimeout(1200);
  check('3D GROUND on: the ground rises in the 3D view', (await st()).terr);
  await E(() => MapView.apply('simple')); await pg.waitForFunction(() => !__V.S.map.map.getTerrain(), null, { timeout: 8000 }).catch(() => {});
  check('…and only there: SIMPLE stays flat', !(await st()).terr);
  await E(() => MapView.apply('3d')); await pg.waitForTimeout(2500);
  check('markers never dim behind a hill', await E(() => { const mk = document.querySelector('#map .maplibregl-marker'); if (!mk) return true; mk.style.opacity = '0.2'; return getComputedStyle(mk).opacity === '1'; }));
  // the safety net: a map that cannot keep up drops the rising ground by itself and says so
  await E(() => { window.__spin = setInterval(() => { const m = __V.S.map.map; m.setBearing(m.getBearing() + 3); const t = performance.now(); while (performance.now() - t < 220) { /* a slow phone */ } }, 260); });
  await pg.waitForFunction(() => Terrain.slow, null, { timeout: 25000 }).catch(() => {}); await E(() => clearInterval(window.__spin)); await pg.waitForTimeout(800);
  s = await st();
  check('if the map cannot keep up, the 3D ground switches itself off (shading stays) and says so', (await E(() => Terrain.slow)) && !s.terr && s.hill > 0 && /3D ground switched off to keep the map smooth/.test(await E(() => document.getElementById('toast').textContent)), { slow: await E(() => Terrain.slow), terr: s.terr });
  // everything off
  await E(() => document.getElementById('st-terrain').click()); await pg.waitForTimeout(1200); s = await st();
  check('switched off, the map is as before: no shading layer, no rising ground, no elevation credit', !s.on && s.hill === -1 && !s.terr && !/Mapzen/.test(s.credit) && (await E(() => localStorage.getItem('st-terrain'))) === '0', s);
  check('no page errors', errs.length === 0, errs); await b.close();
  const ok = results.filter(Boolean).length; console.log(ok + '/' + results.length + ' passed'); process.exit(ok === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
