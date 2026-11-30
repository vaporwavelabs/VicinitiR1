// The menu up, the map shorter (css/ui2.css, js/ui2.js applyH): the map ends just under the menu's top, so the whole map
// and you on it stay in view above the menu, at every menu height; sideways nothing changes.
// Phone-size touch screen, backend mocked (tests/_phone.js). Pass a file path to also save screenshots (…-peek / …-open).
const H = require('./_phone.js');
const results = []; const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail).slice(0, 520) : '')); };
(async () => {
  const { b, pg, errs } = await H.open({ h: 844 }); const E = (f, a) => pg.evaluate(f, a);
  await pg.waitForFunction(() => window.UI2 && __V.S.map && __V.S.map.map, null, { timeout: 25000 }).catch(() => {});
  await E(() => { __V.S.me = { lat: 32.7157, lng: -117.1611, speed: 0, heading: 0, t: Date.now() }; __V.S.camFree = false; });
  const look = () => E(() => { const m = document.getElementById('map').getBoundingClientRect(), s = document.getElementById('sheet').getBoundingClientRect(), mm = __V.S.map.map, me = __V.S.me, p = mm.project([me.lng, me.lat]), c = mm.getCanvas().getBoundingClientRect();
    return { mapTop: Math.round(m.top), mapBottom: Math.round(m.bottom), sheetTop: Math.round(s.top), vh: innerHeight, canvasH: Math.round(c.height), youY: Math.round(m.top + p.y), cover: UI2.cover, state: UI2.state }; });
  const settle = () => pg.waitForTimeout(1600);

  await E(() => UI2.setState('peek')); await settle(); await E(() => __V.applyCam(true)); await pg.waitForTimeout(900);
  const a = await look();
  check('menu down: the map runs to 28 px under the menu’s top, and its picture is that size too', Math.abs(a.mapBottom - (a.sheetTop + 28)) <= 2 && Math.abs(a.canvasH - a.mapBottom) <= 2, a);
  check('…and you are on the map, above the menu', a.youY > 60 && a.youY < a.sheetTop - 10, a);
  if (process.argv[2]) await pg.screenshot({ path: process.argv[2].replace(/(\.png)?$/, '-peek.png') });

  await E(() => UI2.setState('open')); await settle(); await E(() => __V.applyCam(true)); await pg.waitForTimeout(900);
  const o = await look();
  check('menu up: the map gets shorter with it, ending just under the menu’s top, and its picture follows', o.sheetTop < a.sheetTop - 100 && Math.abs(o.mapBottom - (o.sheetTop + 28)) <= 2 && Math.abs(o.canvasH - o.mapBottom) <= 2, o);
  check('…and you are still in view, above the menu (not hidden under it)', o.youY > 40 && o.youY < o.sheetTop - 10, o);
  if (process.argv[2]) await pg.screenshot({ path: process.argv[2].replace(/(\.png)?$/, '-open.png') });

  // a screen that pops up tall over the map (profile, settings): the map never gets shorter than 38% of the screen
  await E(() => { const sh = document.getElementById('sheet'); UI2.__h = sh.style.height; }); await E(() => __V.go('settings')); await settle();
  const t = await look();
  check('a tall screen over the map: the map stays at least 38% of the screen high (the screen covers the rest)', t.mapBottom >= Math.round(t.vh * 0.38) && t.cover >= 0, t);
  await E(() => __V.go('home')); await settle();

  const bad = errs.filter((x) => !/maplibre|Failed to fetch|^CE Error$/.test(x));
  check('no page errors (map tiles aside)', bad.length === 0, bad); await b.close();
  const ok = results.filter(Boolean).length; console.log(ok + '/' + results.length + ' passed'); process.exit(ok === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
