// Lighter map at speed, and battery saver (js/saver.js). Phone-size touch screen, backend mocked (tests/_phone.js).
const H = require('./_phone.js');
const results = []; const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail) : '')); };
(async () => {
  const { b, pg, errs } = await H.open({ h: 844, dpr: 3, terrain: 'flat' }); const E = (f, a) => pg.evaluate(f, a);
  await pg.waitForTimeout(3500);
  const st = () => E(() => { const m = __V.S.map.map, ids = m.getStyle().layers.map((l) => l.id); return { lite: Saver.lite, save: Saver.save, dt: ids.filter((i) => i.startsWith('dt-')).length, hill: ids.includes('tr-hill'), b3: m.getLayer('buildings-3d') ? m.getLayoutProperty('buildings-3d', 'visibility') || 'visible' : null, ratio: m.getPixelRatio(), roads: ids.filter((i) => /^road/.test(i)).length, cls: document.body.className.match(/sv-\w+/g) || [] }; });
  const speed = (mps) => E((v) => { clearInterval(window.__sp); const f = () => { const S = __V.S; S.me = Object.assign({ lat: 32.7157, lng: -117.1611, heading: 90 }, S.me, { speed: v, t: Date.now() }); }; f(); window.__sp = setInterval(f, 200); }, mps);
  await E(() => { Saver.ON_MS = 1200; Saver.OFF_MS = 1200; });
  const s0 = await st();
  check('to begin with the map is drawn in full: extra detail, hill shading, 3D buildings, the screen’s own sharpness', !s0.lite && !s0.save && s0.dt >= 8 && s0.hill && s0.ratio === 3 && s0.roads > 3, s0);
  check('Settings has BATTERY SAVER (off) and LIGHTER MAP AT SPEED (on), each with a line saying what it does', await E(() => { const a = document.getElementById('st-saver'), c = document.getElementById('st-lite'); return a && !a.checked && c && c.checked && /plain map/.test(a.closest('label').nextElementSibling.textContent) && /Above 40 mph/.test(c.closest('label').nextElementSibling.textContent); }));
  // 35 mph: not yet
  await speed(15.6); await pg.waitForTimeout(4500);
  check('at 35 mph nothing changes', !(await st()).lite);
  // 45 mph for a few seconds
  await speed(20.1); await pg.waitForFunction(() => Saver.lite, null, { timeout: 9000 }).catch(() => {}); await pg.waitForTimeout(1200);
  const s1 = await st();
  check('at 45 mph for a few seconds the extra detail is dropped and the map is drawn less finely', s1.lite && s1.dt === 0 && s1.ratio === 2 && s1.cls.includes('sv-lite'), s1);
  check('…roads, hill shading and buildings stay (only what cannot be read at speed goes)', s1.roads === s0.roads && s1.hill && s1.b3 === s0.b3, s1);
  // 30 mph: between the two thresholds it stays as it is (no flicker in traffic)
  await speed(13.4); await pg.waitForTimeout(4500);
  check('slowing to 30 mph keeps it light (no flicker between the two)', (await st()).lite);
  await speed(4); await pg.waitForFunction(() => !Saver.lite, null, { timeout: 9000 }).catch(() => {}); await pg.waitForTimeout(2500);
  const s2 = await st();
  check('under 25 mph for a few seconds everything is back', !s2.lite && s2.dt === s0.dt && s2.ratio === 3 && !s2.cls.includes('sv-lite'), s2);
  // switched off in Settings
  await E(() => { __V.go('settings'); document.getElementById('st-lite').click(); }); await speed(22); await pg.waitForTimeout(5000);
  check('LIGHTER MAP AT SPEED switched off: the full map at any speed (and the choice is kept)', !(await st()).lite && (await E(() => localStorage.getItem('st-lite'))) === '0');
  await speed(0); await E(() => clearInterval(window.__sp));
  // battery saver, by the switch
  await E(() => document.getElementById('st-saver').click()); await pg.waitForTimeout(2500);
  const s3 = await st();
  check('BATTERY SAVER on: a plain map (no 3D buildings, no hill shading, no extra detail), drawn at half the sharpness', s3.save && s3.dt === 0 && !s3.hill && s3.b3 === 'none' && s3.ratio === 1.5 && s3.roads === s0.roads, s3);
  check('…Settings says ON NOW, and the choice is kept', (await E(() => document.getElementById('st-saver-note').textContent)) === 'ON NOW' && (await E(() => localStorage.getItem('st-saver'))) === '1');
  await E(() => __V.go('home')); await pg.waitForTimeout(600); await pg.screenshot({ path: require('path').join(__dirname, 'shots', 'saver-on.png') });
  await E(() => { __V.go('settings'); document.getElementById('st-saver').click(); }); await pg.waitForTimeout(3500);
  const s4 = await st();
  check('BATTERY SAVER off: the full map is back', !s4.save && s4.dt === s0.dt && s4.hill && s4.ratio === 3 && s4.b3 === s0.b3, s4);
  // by itself on a low battery
  const seen = []; await pg.exposeFunction('__ts', (t) => seen.push(t)); await E(() => { const t = document.getElementById('toast'); new MutationObserver(() => { if (!t.hidden) __ts(t.textContent); }).observe(t, { childList: true, attributes: true, subtree: true }); });
  await E(() => { Saver.charging = false; __V.S.battery = 0.18; }); await pg.waitForTimeout(2600);
  const s5 = await st();
  check('battery at 18% and not charging: battery saver comes on by itself, and says so once', s5.save && s5.dt === 0 && seen.filter((t) => /Battery at 18%\. Battery saver is on/.test(t)).length === 1 && (await E(() => document.getElementById('st-saver-note').textContent)) === 'ON NOW: BATTERY LOW' && !(await E(() => document.getElementById('st-saver').checked)), { s5, seen });
  await E(() => { __V.S.battery = 0.22; }); await pg.waitForTimeout(2200);
  check('…22% is not enough to switch back (no flicker around 20%)', (await st()).save);
  await E(() => { Saver.charging = true; }); await pg.waitForTimeout(3500);
  const s6 = await st();
  check('…plugged in: the full map is back', !s6.save && s6.dt === s0.dt && s6.hill, s6);
  // the flashing seen on a phone: SIMPLE view with the tilted camera chosen. Every GPS fix put the 3D buildings back for a moment.
  await E(() => { __V.go('ride'); MapView.apply('simple'); __V.S.cam = 'chase'; window.__vis = []; window.__sd = 0; const m = __V.S.map.map; m.on('styledata', () => { __sd++; }); });
  await pg.waitForTimeout(800); await E(() => { window.__sd = 0; });
  for (let i = 0; i < 6; i++) { await E(() => { __V.applyCam(true); const m = __V.S.map.map; __vis.push(m.getLayoutProperty('buildings-3d', 'visibility')); }); await pg.waitForTimeout(120); await E(() => { __vis.push(__V.S.map.map.getLayoutProperty('buildings-3d', 'visibility')); }); await pg.waitForTimeout(500); }
  const fl = await E(() => ({ vis: __vis, sd: __sd, view: MapView.view, cam: __V.S.cam }));
  check('SIMPLE view with the tilted camera: the 3D buildings stay away on every GPS fix (they used to flash once a second), and the map is not restyled each time', fl.vis.every((v) => v === 'none') && fl.sd <= 1 && fl.view === 'simple', fl);
  await E(() => MapView.apply('3d')); await pg.waitForTimeout(900);
  check('back in the 3D view they return', (await E(() => __V.S.map.map.getLayoutProperty('buildings-3d', 'visibility') || 'visible')) === 'visible');
  check('no page errors', errs.length === 0, errs); await b.close();
  const ok = results.filter(Boolean).length; console.log(ok + '/' + results.length + ' passed'); process.exit(ok === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
