// Map detail: land tints, road edges, bridges, tunnels, one-way arrows, railways and names, in every theme's colours.
const H = require('./_phone.js');
const results = []; const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail) : '')); };
(async () => {
  const { b, pg, errs } = await H.open({ h: 844 }); const E = (f, a) => pg.evaluate(f, a);
  await pg.waitForTimeout(4500);
  const st = () => E(() => { const m = __V.S.map.map, ids = m.getStyle().layers.map((l) => l.id), i = (x) => ids.indexOf(x); return { on: Detail.on, err: Detail.err, have: Detail.ids.filter((x) => i(x) >= 0).length, land: i('dt-land'), use: i('dt-landuse'), bld: i('buildings'), casing: i('dt-casing'), road: i('road-minor'), hwy: i('road-highway'), bridge: i('dt-bridge'), labels: i('road-labels'), arrow: m.hasImage('dt-arrow'), edge: m.getLayer('dt-casing') ? m.getPaintProperty('dt-casing', 'line-color') : null, src: Object.keys(m.getStyle().sources).join() }; });
  let s = await st();
  check('all 12 detail layers are on the map, with no errors', s.on && s.have === 12 && !s.err && s.arrow, s);
  check('land tints lie on the ground: under the buildings and every road', s.land > 0 && s.use > 0 && s.land < s.bld && s.use < s.bld && s.land < s.road);
  check('road edges are under the roads; bridge rails, tunnels and arrows over them, under the street names', s.casing < s.road && s.bridge > s.hwy && s.bridge < s.labels, { casing: s.casing, road: s.road, bridge: s.bridge, labels: s.labels });
  check('it uses the map tiles already loaded (no new map source)', !/dt|detail/.test(s.src), s.src);
  const light = s.edge; await E(() => __V.setHudTheme('nvg')); await pg.waitForTimeout(4000); s = await st();
  check('a theme change keeps the layers and re-tints them to the theme', s.on && s.have === 12 && s.edge !== light && s.land < s.bld, { was: light, now: s.edge });
  await E(() => MapView.apply('sat')); await pg.waitForTimeout(2500);
  check('under the satellite photo the land tints are covered (the photo is above them)', await E(() => { const ids = __V.S.map.map.getStyle().layers.map((l) => l.id); return ids.indexOf('ly-sat') > ids.indexOf('dt-land') && ids.indexOf('ly-sat') > ids.indexOf('dt-landuse'); }));
  await E(() => MapView.apply('3d')); await E(() => __V.go('settings')); await pg.waitForTimeout(700);
  check('Settings has EXTRA MAP DETAIL, on by default', await E(() => { const c = document.getElementById('st-detail'); return !!c && c.checked && /EXTRA MAP DETAIL/.test(c.closest('label').textContent); }));
  await E(() => document.getElementById('st-detail').click()); await pg.waitForTimeout(800); s = await st();
  check('switched off, every detail layer is gone and the choice is kept', s.have === 0 && !s.on && (await E(() => localStorage.getItem('st-detail'))) === '0');
  await E(() => document.getElementById('st-detail').click()); await pg.waitForTimeout(800);
  check('switched back on, they return', (await st()).have === 12);
  check('no page errors', errs.length === 0, errs); await b.close();
  const ok = results.filter(Boolean).length; console.log(ok + '/' + results.length + ' passed'); process.exit(ok === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
