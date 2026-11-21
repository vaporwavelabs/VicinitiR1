// Map views (SATELLITE / 3D / SIMPLE on the map button), the ring of 4 themes on press-and-hold, choosing the 4 in
// Settings, and the zoom guard (the app never stays zoomed in). Phone-size touch screen, backend mocked (tests/_phone.js).
const H = require('./_phone.js'); const path = require('path'); const SHOTS = path.join(__dirname, 'shots');
const results = []; const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail) : '')); };
(async () => {
  let { b, ctx, pg, errs } = await H.open({ h: 844 }); let E = (f, a) => pg.evaluate(f, a);
  await pg.waitForTimeout(2500);
  const st = () => E(() => ({ view: MapView.view, tag: document.querySelector('#rl-ov .mv-tag').textContent, cam: __V.S.cam, sat: !!Layers.on.sat, photo: !!__V.S.map.map.getLayer('ly-sat'), bld: (() => { try { return __V.S.map.map.getLayoutProperty('buildings', 'visibility') || 'visible'; } catch (e) { return 'x'; } })(), toast: document.getElementById('toast').textContent }));
  const seen = [];
  for (let i = 0; i < 3; i++) { await pg.tap('#rl-ov'); await pg.waitForTimeout(1200); seen.push(await st()); }
  const by = Object.fromEntries(seen.map((x) => [x.view, x]));
  check('a tap on the map button steps SATELLITE → 3D → SIMPLE and round again', seen.map((x) => x.view).join() === 'simple,sat,3d' && seen.every((x) => x.toast === { sat: 'SATELLITE VIEW', '3d': '3D VIEW', simple: 'SIMPLE VIEW' }[x.view]), seen.map((x) => x.view));
  check('SATELLITE puts the photo on', by.sat.sat && by.sat.photo && by.sat.tag === 'SAT', by.sat);
  check('3D: no photo, buildings up, tilted follow camera', !by['3d'].sat && !by['3d'].photo && by['3d'].bld === 'visible' && by['3d'].cam === 'chase' && by['3d'].tag === '3D', by['3d']);
  check('SIMPLE: a flat plain map (no photo, no buildings, looking straight down)', !by.simple.sat && by.simple.bld === 'none' && by.simple.cam === 'bird' && by.simple.tag === '2D', by.simple);
  check('the button says which view is on, to a screen reader too', /Map view: 3D\. Tap for the next view; press and hold for your map themes/.test(await E(() => document.getElementById('rl-ov').getAttribute('aria-label'))));
  check('holding the map button (or the map) cannot select text or open the copy menu; text boxes still can', await E(() => ['#rl-ov', '#map', '#sheet', '#sr-btn'].every((q) => { const c = getComputedStyle(document.querySelector(q)); return c.webkitUserSelect === 'none' || c.userSelect === 'none'; }) && getComputedStyle(document.getElementById('sr-q')).webkitUserSelect !== 'none'));
  check('PASTEL COAST is one of the themes (cyan water, cream land, pale blue see-through 3D buildings, yellow roads)', await E(() => __V.HUD_T.includes('coast') && __V.HUD_N.coast === 'PASTEL COAST'));
  // the camera button: bird's-eye, follow, AERIAL (high, looking far down the road), orbit
  { const cams = []; for (let i = 0; i < 4; i++) { await pg.tap('#rl-pov'); await pg.waitForTimeout(1300); cams.push(await E(() => (UI2.orbit ? 'orbit' : __V.S.cam) + ':' + Math.round(__V.S.map.map.getPitch()))); }
    const ae = cams.find((c) => /^aerial/.test(c));
    check('the camera button has an AERIAL view: tilted 74°, looking far ahead, 3D buildings up', !!ae && +ae.split(':')[1] >= 72 && cams.some((c) => /^bird/.test(c)) && cams.some((c) => /^chase/.test(c)), cams);
    await E(() => { UI2.setOrbit(false); MapView.apply('3d'); }); await pg.waitForTimeout(1200); }
  check('PINK ROUTE is one of the themes (sand, sea, slate buildings, a wide pink route)', await E(() => __V.HUD_T.includes('marina') && __V.HUD_N.marina === 'PINK ROUTE'));
  // press and hold: the ring
  const c = await E(() => { const x = document.getElementById('rl-ov').getBoundingClientRect(); return [x.left + x.width / 2, x.top + x.height / 2]; });
  await pg.mouse.move(c[0], c[1]); await pg.mouse.down(); await pg.waitForTimeout(900); await pg.mouse.up(); await pg.waitForTimeout(600);
  const ring = await E(() => { const g = document.getElementById('mv-ring'); if (!g) return null; const it = Array.from(g.querySelectorAll('.mv-it')), r = it.map((x) => x.getBoundingClientRect());
    const apart = r.every((a, i) => r.every((q, j) => i === j || Math.hypot(a.left - q.left, a.top - q.top) >= 66)), on = r.every((a) => a.left >= 0 && a.right <= innerWidth && a.top >= 0 && a.bottom <= innerHeight);
    return { items: it.map((x) => x.innerText.replace(/\n/g, ' ')), apart, on, view: getComputedStyle(document.getElementById('rl-ov')).display }; });
  check('press and hold opens a ring of your 4 themes (and MORE) around the button, all on screen, none touching', ring && ring.items.join() === 'WHITE 3D,DAYLIGHT HI-VIS,HOLO,NIGHT VISION,⚙ MORE' && ring.apart && ring.on, ring);
  check('…and the finger lifting off does not close it straight away; the view did not change', (await E(() => !!document.getElementById('mv-ring'))) && (await E(() => MapView.view)) === '3d');
  await pg.screenshot({ path: path.join(SHOTS, 'mapview-ring.png') });
  await pg.tap('#mv-ring [data-th=nvg]'); await pg.waitForTimeout(700);
  check('tapping a theme puts it on and closes the ring', (await E(() => __V.S.hudTheme)) === 'nvg' && !(await E(() => !!document.getElementById('mv-ring'))));
  await pg.mouse.move(c[0], c[1]); await pg.mouse.down(); await pg.waitForTimeout(900); await pg.mouse.up(); await pg.waitForTimeout(700);
  await pg.mouse.click(60, 300); await pg.waitForTimeout(300);
  check('a tap anywhere else puts the ring away', !(await E(() => !!document.getElementById('mv-ring'))));
  await pg.mouse.move(c[0], c[1]); await pg.mouse.down(); await pg.waitForTimeout(900); await pg.mouse.up(); await pg.waitForTimeout(700);
  await pg.tap('#mv-ring [data-more]'); await pg.waitForTimeout(800);
  check('MORE opens the full overlay options', await E(() => { const o = document.getElementById('ovsheet'); return !!o && !o.hidden && o.getBoundingClientRect().height > 0; }));
  await E(() => { const o = document.getElementById('ovsheet'); const x = o && o.querySelector('[data-close], .ovs-x, #ovs-x'); if (x) x.click(); else if (o) o.hidden = true; }); await pg.waitForTimeout(300);
  // the theme keeps the view: a theme change on SIMPLE stays simple
  await pg.tap('#rl-ov'); await pg.waitForTimeout(900);
  await E(() => __V.setHudTheme('holo', true)); await pg.waitForTimeout(1800);
  check('changing theme keeps the view (SIMPLE stays flat)', (await st()).view === 'simple' && (await st()).bld === 'none', await st());
  // Settings: choose the 4
  await E(() => __V.go('settings')); await pg.waitForTimeout(900);
  const picks = () => E(() => Array.from(document.querySelectorAll('#st-themes .mv-pick.on')).sort((a, b) => +a.querySelector('em').textContent - +b.querySelector('em').textContent).map((x) => x.querySelector('span').textContent));   // in ring order (the numbers)
  check('Settings lists every theme with the 4 in the ring marked 1–4', (await picks()).join() === 'WHITE 3D,DAYLIGHT HI-VIS,HOLO,NIGHT VISION' && (await E(() => document.querySelectorAll('#st-themes .mv-pick').length)) === 12 && /THERMAL/.test(await E(() => document.getElementById('st-themes').innerText)));
  await pg.tap('#st-themes [data-pick=infra]'); await pg.waitForTimeout(300);
  check('a 5th is not added while 4 are chosen (it says to take one away first)', (await picks()).length === 4 && /Tap one to take it away first/.test(await E(() => document.getElementById('toast').textContent)));
  await pg.tap('#st-themes [data-pick=day]'); await pg.waitForTimeout(200); await pg.tap('#st-themes [data-pick=infra]'); await pg.waitForTimeout(300);
  check('taking one away and adding THERMAL swaps it in', (await picks()).join() === 'WHITE 3D,HOLO,NIGHT VISION,THERMAL' && JSON.parse(await E(() => localStorage.getItem('hudPick'))).join() === 'clay,holo,nvg,infra');
  await E(() => __V.go('home')); await pg.waitForTimeout(900);
  await pg.mouse.move(c[0], c[1]); await pg.mouse.down(); await pg.waitForTimeout(900); await pg.mouse.up(); await pg.waitForTimeout(600);
  check('the ring shows the new 4', (await E(() => Array.from(document.querySelectorAll('#mv-ring [data-th]')).map((x) => x.dataset.th).join())) === 'clay,holo,nvg,infra');
  await E(() => MapView.close());
  // after a restart the view and the 4 are kept
  await pg.reload(); await pg.waitForFunction(() => window.MapView, null, { timeout: 20000 }); await pg.waitForTimeout(3000);
  check('after a restart the view and your 4 are kept', (await E(() => [MapView.view, document.querySelector('#rl-ov .mv-tag').textContent, MapView.picks().join()])).join('|') === 'simple|2D|clay,holo,nvg,infra');
  check('no page errors', errs.length === 0, errs); await b.close();

  /* ---------- the zoom guard ---------- */
  ({ b, ctx, pg, errs } = await H.open({ h: 844 })); E = (f, a) => pg.evaluate(f, a);
  await pg.waitForTimeout(1500);
  check('the page is set not to zoom (and iPhone’s typing zoom is off: every text box 16 px or more)', /maximum-scale=1/.test(await E(() => document.querySelector('meta[name=viewport]').content)) && (await E(() => Array.from(document.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=hidden]):not([type=file]),textarea,select')).every((e) => parseFloat(getComputedStyle(e).fontSize) >= 16))));
  check('double-tap zoom is off on the page and its buttons', (await E(() => [document.body, document.getElementById('rl-ov'), document.getElementById('sr-btn')].every((e) => getComputedStyle(e).touchAction === 'manipulation'))));
  await b.close();
  // a pinch: two fingers moving (and Safari's gesture events). Stopped on the buttons, never on the map, and let through
  // while the page is already zoomed so it can always be pinched back out. (Headless Chromium cannot pinch-zoom a page
  // with touch, so what the guard does with each one is checked directly.)
  ({ b, ctx, pg, errs } = await H.open({ h: 844, before: (c2) => c2.addInitScript(() => { Object.defineProperty(window.visualViewport, 'scale', { configurable: true, get: () => window.__fs || 1 }); }) })); E = (f, a) => pg.evaluate(f, a);
  await pg.waitForTimeout(1500); await E(() => { if (UI2.state === 'peek') UI2.toggle(); }); await pg.waitForTimeout(600);
  const stopped = (sel, kind) => E(([sel, kind]) => { const el = document.querySelector(sel); let ev;
    if (kind === 'gesture') { ev = new Event('gesturestart', { bubbles: true, cancelable: true }); }
    else { const t = (id) => new Touch({ identifier: id, target: el, clientX: 100 + id * 40, clientY: 300 }); ev = new TouchEvent('touchmove', { bubbles: true, cancelable: true, touches: [t(1), t(2)], targetTouches: [t(1), t(2)], changedTouches: [t(1)] }); }
    el.dispatchEvent(ev); return ev.defaultPrevented; }, [sel, kind]);
  const pz = { btn: await stopped('#btn-just-ride', 'touch'), btnG: await stopped('#rl-ov', 'gesture'), map: await stopped('#map canvas', 'touch'), mapG: await stopped('#map canvas', 'gesture') };
  await E(() => { window.__fs = 2; }); pz.zoomedBtn = await stopped('#btn-just-ride', 'touch'); await E(() => { window.__fs = 1; });
  check('a pinch on the buttons does not zoom the page; on the map it is the map’s; once zoomed it is let through to pinch back out', pz.btn && pz.btnG && !pz.map && !pz.mapG && !pz.zoomedBtn, pz);
  await b.close();
  // the safety net: a page that is zoomed anyway is put back, and RESET VIEW shows if that does not take
  ({ b, ctx, pg, errs } = await H.open({ h: 844, before: (c2) => c2.addInitScript(() => { Object.defineProperty(window.visualViewport, 'scale', { configurable: true, get: () => window.__fs || 1 }); }) })); E = (f, a) => pg.evaluate(f, a);
  await pg.waitForTimeout(1500);
  await E(() => { window.__fs = 2.4; window.visualViewport.dispatchEvent(new Event('resize')); });
  await pg.waitForTimeout(2600);
  const net = await E(() => ({ resets: ZoomGuard.resets, btn: !!document.getElementById('zg-reset') && !document.getElementById('zg-reset').hidden, txt: (document.getElementById('zg-reset') || {}).textContent }));
  check('zoomed in (not typing): the page is put back to normal by itself, and RESET VIEW shows in case that does not take', net.resets >= 1 && net.btn && net.txt === '⤢ RESET VIEW', net);
  const r0 = net.resets; await E(() => document.getElementById('zg-reset').click()); await pg.waitForTimeout(200);
  check('RESET VIEW puts it back on a tap', (await E(() => ZoomGuard.resets)) > r0);
  await E(() => { window.__fs = 1; window.visualViewport.dispatchEvent(new Event('resize')); }); await pg.waitForTimeout(400);
  check('back at normal size the button goes away', await E(() => document.getElementById('zg-reset').hidden && !ZoomGuard.zoomed));
  // while typing it waits (iPhone may zoom to the box): nothing is reset until the keyboard is put away
  await pg.tap('#sr-btn'); await pg.waitForTimeout(500); await E(() => document.getElementById('sr-q').focus());
  const r1 = await E(() => ZoomGuard.resets); await E(() => { window.__fs = 1.8; window.visualViewport.dispatchEvent(new Event('resize')); }); await pg.waitForTimeout(2200);
  const typingResets = (await E(() => ZoomGuard.resets)) - r1;
  await E(() => document.getElementById('sr-q').blur()); await pg.waitForTimeout(2200);
  check('while typing it waits; once the keyboard is put away the zoom is put back', typingResets === 0 && (await E(() => ZoomGuard.resets)) > r1, { typingResets });
  await E(() => { window.__fs = 1; window.visualViewport.dispatchEvent(new Event('resize')); });
  check('no page errors (zoom guard)', errs.length === 0, errs); await b.close();
  const ok = results.filter(Boolean).length; console.log(ok + '/' + results.length + ' passed'); process.exit(ok === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
