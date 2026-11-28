// Full walk-through against a deployed site. Usage: node tests/full.js [baseUrl]
const { chromium } = require('playwright');
const path = require('path');
const BASE = process.argv[2] || 'https://viciniti.vercel.app/';   // (the same app as ridanza-r1.vercel.app; the test environment can only reach this address)
const SHOTS = path.join(__dirname, 'shots');
const results = [];
const H2tap = (pg, sel) => pg.evaluate((sel) => { const e = document.querySelector(sel); if (!e) return false; const r = e.getBoundingClientRect(); if (r.width < 4) return false; const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!t && (t === e || e.contains(t)); }, sel);   // visible and on top at its centre
const check = (name, ok, detail) => { results.push({ name, ok: !!ok, detail }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail) : '')); };

async function open(browser, vp, opts = {}) {
  const ctx = await browser.newContext({ viewport: vp, hasTouch: true, geolocation: { latitude: 32.7157, longitude: -117.1611 }, permissions: ['geolocation'], serviceWorkers: opts.sw ? 'allow' : 'block' });
  const pg = await ctx.newPage(); const errs = [], bad = [];
  pg.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
  pg.on('response', (r) => { const u = r.url(); if (r.status() >= 400 && u.startsWith(BASE)) bad.push(r.status() + ' ' + u.replace(BASE, '/')); });
  pg.on('dialog', (d) => d.accept());
  await pg.goto(BASE); await pg.waitForTimeout(4500);
  return { ctx, pg, errs, bad };
}
const box = (pg, s) => pg.evaluate((q) => { const e = document.querySelector(q); if (!e) return null; const r = e.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), shown: getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden' && r.width > 0 && r.height > 0 }; }, s);
const st = (pg) => pg.evaluate(() => ({ scr: UI2.screen, state: UI2.state, auth: document.body.classList.contains('ui2-auth'), sheetH: document.getElementById('sheet').offsetHeight }));

(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const VP = { width: 390, height: 844 };

  // ---------- A. start-up and sign-in screens ----------
  let { ctx, pg, errs, bad } = await open(browser, VP);
  const boot = await pg.evaluate(() => ({ ui2: !!window.UI2, supabase: !!window.supabase, map: typeof window.OfflineMap, scr: window.UI2 && UI2.screen, auth: document.body.classList.contains('ui2-auth'), doto: document.fonts.check('700 20px Doto') }));
  check('app boots with redesign and Supabase loaded', boot.ui2 && boot.supabase && boot.map === 'object', boot);
  check('signed-out start shows the full-screen log-in, sheet hidden', boot.scr === 'login' && boot.auth && !(await box(pg, '#sheet')).shown && !(await box(pg, '#rail')).shown);
  const welcome = await box(pg, '[data-screen=login]');
  check('log-in fills the screen', welcome.shown && welcome.h >= VP.height - 4, welcome);
  await pg.screenshot({ path: SHOTS + '/full-welcome.png' });
  for (const s of ['forgot', 'signup']) {
    await pg.evaluate((n) => __V.go(n), s); await pg.waitForTimeout(500);
    const b = await box(pg, `[data-screen=${s}]`);
    check(`${s} screen is full-screen`, b.shown && b.h >= VP.height - 4 && (await st(pg)).auth, b);
  }
  await pg.screenshot({ path: SHOTS + '/full-signup.png' });

  // ---------- B. home: map + sheet screens ----------
  await pg.evaluate(() => __V.go('home')); await pg.waitForTimeout(6500);
  const home = { map: await box(pg, '#map canvas'), sheet: await box(pg, '#sheet'), rail: await box(pg, '#rail'), prof: await box(pg, '.u2-prof'), top: await box(pg, '#topbar'), s: await st(pg) };
  check('home: map canvas fills the screen', home.map && home.map.w === VP.width && home.map.h === VP.height, home.map);
  check('home: sheet collapsed at the bottom', home.s.state === 'peek' && home.sheet.y + home.sheet.h === VP.height && home.sheet.h < 140, home.sheet);
  check('home: top bar removed, rail shown, profile picture in the menu (not on the map)', (!home.top || !home.top.shown) && home.rail.shown && !home.prof.shown);
  check('home: rail has 4 buttons (layers live under the magnifier)', (await pg.evaluate(() => document.querySelectorAll('#rail button').length)) === 4);
  const headTxt = await pg.evaluate(() => document.querySelector('#sh-head').innerText.replace(/\s+/g, ' '));
  check('home: collapsed sheet shows speed, RIDANZA and GPS status (no RIDE button: tapping the bar opens the menu)', /MPH|KM\/H/.test(headTxt) && /RIDANZA/.test(headTxt) && /GPS|LOCATING/.test(headTxt) && !/RIDE/.test(headTxt), headTxt);
  check('home: speed uses the dot-matrix font', (await pg.evaluate(() => getComputedStyle(document.getElementById('u2-spd')).fontFamily)).includes('Doto') && boot.doto !== undefined);
  check('map look defaults to WHITE 3D', (await pg.evaluate(() => [__V.S.hudTheme, __V.S.map.hud(), __V.S.map.map.getPaintProperty('bg', 'background-color')])).join() === 'clay,clay,#c8c8c6');

  await pg.click('#sh-head'); await pg.waitForTimeout(700);
  const opened = await st(pg);
  const tiles = await pg.evaluate(() => ['[data-go=create]', '[data-go=join]', '#btn-just-ride', '[data-go=rides]', '[data-go=maps]', '[data-go=settings]'].map((q) => { const e = document.querySelector('#sh-body [data-screen=home] ' + q); if (!e) return q + ':missing'; const r = e.getBoundingClientRect(); return r.width > 0 && r.bottom <= innerHeight + 1 ? 'ok' : q + ':offscreen'; }));
  check('RIDE button expands the sheet with Create / Join / Just Ride / My Rides / Maps / Settings', opened.state === 'open' && tiles.every((t) => t === 'ok'), tiles);
  await pg.screenshot({ path: SHOTS + '/full-home-open.png' });

  for (const s of ['create', 'join', 'rides', 'maps', 'settings']) {
    await pg.click(`#sh-body [data-screen=home] [data-go=${s}]`); await pg.waitForTimeout(800);
    const xs = s === 'create' ? '#crw-close' : '#u2-x'; const a = await st(pg), sec = await box(pg, `#sh-body [data-screen=${s}]`), x = await box(pg, xs), sh = await box(pg, '#sheet');
    check(s === 'create' ? 'create opens with an X on the lower half of the screen (the map shows above it)' : `${s} pops out over most of the screen with an X`, a.scr === s && sec && sec.shown && x && x.shown && sh.h > 200 && (s === 'create' ? Math.abs(sh.h - VP.height / 2) <= 2 : Math.abs(sh.h - VP.height * 0.9) <= 3 && sh.y >= VP.height * 0.08), { sheet: sh });
    if (s === 'create') {
      const steps = await pg.evaluate(() => { const n = document.getElementById('crw-next'); return { tiles: document.querySelectorAll('[data-screen=create] .crw-step').length, showing: document.querySelectorAll('[data-screen=create] .crw-step:not([hidden])').length, next: n && !n.hidden && n.textContent, dim: n && !n.classList.contains('ready') }; });
      check('create is seven tiles shown one at a time, with a dim Next button until the tile is filled in', steps.tiles === 7 && steps.showing === 1 && steps.next === 'Next' && steps.dim, steps);
      await pg.screenshot({ path: SHOTS + '/full-create.png' });
    }
    await pg.click(xs); await pg.waitForTimeout(500);
    check(`X on ${s} returns to home`, (await st(pg)).scr === 'home');
    await pg.evaluate(() => { if (UI2.state === 'peek') UI2.toggle(); }); await pg.waitForTimeout(500);
  }
  await pg.evaluate(() => { if (UI2.state !== 'peek') UI2.toggle(); }); await pg.waitForTimeout(500);
  check('the profile picture is not on the map while the menu is down', !(await box(pg, '.u2-prof')).shown);
  await pg.evaluate(() => { if (UI2.state === 'peek') UI2.toggle(); }); await pg.waitForTimeout(600);
  const pm = await box(pg, '.u2-prof'), shb = await box(pg, '#sheet');
  check('with the menu up it sits in the menu’s top right corner', pm.shown && pm.x > VP.width - 80 && pm.y >= shb.y && pm.y < shb.y + 80, { pm, shb });
  await pg.click('.u2-prof'); await pg.waitForTimeout(700);
  // Signed out, the app sends the profile button to the welcome screen; the signed-in case is checked in the demo ride.
  check('profile button, signed out, goes to sign-in', (await st(pg)).scr === 'login' && (await st(pg)).auth);
  await pg.evaluate(() => __V.go('home')); await pg.waitForTimeout(1500);

  // ---------- C. sheet drag ----------
  const g = await box(pg, '#sh-grip'); const gx = g.x + g.w / 2, gy = g.y + g.h / 2;
  await pg.mouse.move(gx, gy); await pg.mouse.down(); await pg.mouse.move(gx, gy - 150, { steps: 6 }); await pg.mouse.move(gx, gy - 320, { steps: 6 }); await pg.mouse.up(); await pg.waitForTimeout(700);
  check('dragging the grip up opens the sheet', (await st(pg)).state === 'open', await st(pg));
  const g2 = await box(pg, '#sh-grip'); const hy = g2.y + g2.h / 2;
  await pg.mouse.move(gx, hy); await pg.mouse.down(); await pg.mouse.move(gx, hy + 150, { steps: 6 }); await pg.mouse.move(gx, hy + 330, { steps: 6 }); await pg.mouse.up(); await pg.waitForTimeout(700);
  check('dragging the grip down collapses it', (await st(pg)).state === 'peek', await st(pg));

  // ---------- D. right rail ----------
  // view button: bird's-eye → 3D follow → orbit → …
  const views = [];
  for (let k = 0; k < 4; k++) { await pg.click('#rl-pov'); await pg.waitForTimeout(1900); views.push(await pg.evaluate(() => (UI2.orbit ? 'orbit' : __V.S.cam) + ':' + Math.round(__V.S.map.map.getPitch()))); }
  check('view button steps bird\'s-eye, 3D follow, aerial and orbit', views.slice().sort().join() === 'aerial:74,bird:0,chase:60,orbit:55', views);
  await pg.evaluate(() => { while (!UI2.orbit) document.getElementById('rl-pov').click(); }); await pg.waitForTimeout(1500);
  const o1 = await pg.evaluate(() => __V.S.map.map.getBearing()); await pg.waitForTimeout(2000);
  const o2 = await pg.evaluate(() => { const m = __V.S.map.map, p = m.project([__V.S.me.lng, __V.S.me.lat]); return { b: m.getBearing(), x: Math.round(p.x), y: Math.round(p.y) }; });
  const turned = ((o2.b - o1 + 540) % 360) - 180;
  check('orbit view turns slowly round the rider, who stays in the middle of the visible map', turned > 4 && turned < 16 && Math.abs(o2.x - 195) < 12 && o2.y > 250 && o2.y < 450, { turned: +turned.toFixed(1), o2 });
  await pg.click('#gc-me'); await pg.waitForTimeout(1200);
  check('the locate button ends the orbit', await pg.evaluate(() => !UI2.orbit && !__V.S.camFree));
  const h0 = await pg.evaluate(() => UI2.headUp);
  await pg.click('#rl-ori'); await pg.waitForTimeout(700); const h1 = await pg.evaluate(() => UI2.headUp);
  await pg.click('#rl-ori'); await pg.waitForTimeout(700); const h2 = await pg.evaluate(() => UI2.headUp);
  check('orientation button toggles heading-up / north-up', h1 === !h0 && h2 === h0, { h0, h1, h2 });
  const lk = [];
  for (let k = 0; k < 3; k++) { await pg.click('#rl-ov'); await pg.waitForTimeout(500); lk.push(await pg.evaluate(() => window.MapView ? MapView.view : '?')); }
  const ovOpen = await pg.evaluate(() => { const o = document.getElementById('ovsheet'); return !!o && !o.hidden && o.getBoundingClientRect().height > 0; });
  check('the map button steps SIMPLE, SATELLITE, 3D without opening a menu', lk.join() === 'simple,sat,3d' && !ovOpen, lk);
  const tp = { sr: await box(pg, '#sr-btn'), prof: await box(pg, '.u2-prof'), info: await pg.evaluate(() => { const e = document.querySelector('.maplibregl-ctrl-attrib'); return !!e && getComputedStyle(e).display !== 'none'; }) };
  check('magnifying glass top-left, no profile picture on the map (it is in the menu), no info icon', tp.sr.shown && tp.sr.x < 40 && !tp.prof.shown && !tp.info, tp);
  await pg.click('#sr-btn'); await pg.waitForTimeout(500);
  check('search panel opens with GAS / POI / CUSTOM / LAYERS', (await box(pg, '#sr-pan')).shown && (await pg.evaluate(() => Array.from(document.querySelectorAll('#sr-pan .sr-chips button')).map((b) => b.textContent.trim()).join())) === 'GAS,POI,CUSTOM,LAYERS');
  await pg.screenshot({ path: SHOTS + '/full-search.png' });
  await pg.click('#sr-x'); await pg.waitForTimeout(400);
  check('search panel closes', !(await box(pg, '#sr-pan')).shown);
  await pg.click('#rl-rc'); await pg.waitForTimeout(500);
  check('roll call outside a group ride only shows a notice', (await st(pg)).scr === 'home' && /ROLL CALL/i.test(await pg.evaluate(() => document.getElementById('toast').innerText)));

  // ---------- E. back to my location ----------
  await pg.mouse.move(150, 300); await pg.mouse.down(); await pg.mouse.move(220, 380, { steps: 8 }); await pg.mouse.up(); await pg.waitForTimeout(1200);
  const away = await pg.evaluate(() => { const c = __V.S.map.map.getCenter(), me = __V.S.me; return Math.hypot((c.lat - me.lat) * 111000, (c.lng - me.lng) * 93000); });
  const lb = await box(pg, '#gc-me'); await pg.click('#gc-me'); await pg.waitForTimeout(1500);
  const home2 = await pg.evaluate(() => { const c = __V.S.map.map.getCenter(), me = __V.S.me; return Math.hypot((c.lat - me.lat) * 111000, (c.lng - me.lng) * 93000); });
  check('locate button returns the map to my location after dragging it away', lb.shown && lb.x < 40 && away > 80 && home2 < 40, { away: Math.round(away), back: Math.round(home2) });

  // ---------- F. Just Ride ----------
  await pg.evaluate(() => document.getElementById('btn-just-ride').click()); await pg.waitForTimeout(5000);
  const jr = { s: await st(pg), head: await pg.evaluate(() => document.querySelector('#sh-head').innerText.replace(/\s+/g, ' ')), cluster: await box(pg, '#cluster-wrap'), canv: await pg.evaluate(() => document.querySelectorAll('#map canvas').length) };
  check('Just Ride starts on the same map with the ride header', jr.s.scr === 'ride' && jr.s.state === 'peek' && /JUST RIDE/.test(jr.head) && /TRIP/.test(jr.head) && /SOS/.test(jr.head) && !/MENU/.test(jr.head) && jr.canv === 1, jr.head);
  const sosPos = { sw: await box(pg, '#u2-sosw'), sr: await box(pg, '#sr-btn') };
  check('the SOS switch is in the black bar on the right; search has the top left corner', sosPos.sw.shown && sosPos.sr.shown && sosPos.sw.x > VP.width / 2 && sosPos.sw.h >= 44 && sosPos.sr.y < 30, sosPos);
  check('old gauge cluster is gone', !jr.cluster || !jr.cluster.shown);
  await pg.click('#sh-grip'); await pg.waitForTimeout(900);
  const menu = { nav: await pg.evaluate(() => !document.getElementById('nav-q') && !!document.getElementById('vpanel') && getComputedStyle(document.getElementById('vpanel')).display === 'none'), sheet: await box(pg, '#sheet') };
  await pg.evaluate(() => document.getElementById('btn-stop').scrollIntoView({ block: 'nearest' })); await pg.waitForTimeout(300); menu.stop = await box(pg, '#btn-stop');
  check('expanded ride sheet stays under half the screen; no address search in it and no empty panel; Stop reachable by scrolling', menu.sheet.h < VP.height * 0.5 && menu.sheet.y > VP.height * 0.5 && menu.nav === true && menu.stop.shown && menu.stop.y + menu.stop.h <= VP.height, menu);
  await pg.click('#btn-stop'); await pg.waitForTimeout(2000);
  check('Stop shows the ride summary in the sheet', (await st(pg)).scr === 'end' && (await box(pg, '#sh-body [data-screen=end]')).shown, await st(pg));
  await pg.screenshot({ path: SHOTS + '/full-summary.png' });
  check('no page errors or missing files (signed-out walk-through)', errs.length === 0 && bad.length === 0, { errs, bad });
  await ctx.close();

  // ---------- G. demo group ride ----------
  ({ ctx, pg, errs, bad } = await open(browser, VP));
  await pg.click('#btn-demo'); await pg.waitForTimeout(8000);
  const demo = { s: await st(pg), riders: await pg.evaluate(() => __V.S.members.size), head: await pg.evaluate(() => document.querySelector('#sh-head').innerText.replace(/\s+/g, ' ')), markers: await pg.evaluate(() => document.querySelectorAll('#map .maplibregl-marker').length) };
  check('demo ride: header shows speed, ride name, riders, trip; SOS button is up', demo.s.scr === 'ride' && /\d+ (MPH|KM\/H)/.test(demo.head) && /5 RIDERS/.test(demo.head) && /TRIP/.test(demo.head) && (await box(pg, '#u2-sosw')).shown, demo.head);
  check('demo ride: rider markers on the map', demo.markers >= 5, { markers: demo.markers });
  const sp1 = await pg.evaluate(() => [document.getElementById('u2-spd').textContent, __V.S.trip]); await pg.waitForTimeout(4000);
  const sp2 = await pg.evaluate(() => [document.getElementById('u2-spd').textContent, __V.S.trip]);
  check('demo ride: speed and trip update live', sp2[1] > sp1[1], { sp1, sp2 });
  await pg.click('#rl-rc'); await pg.waitForTimeout(2500);
  const rc = { s: await st(pg), on: await pg.evaluate(() => Radial.on), head: await pg.evaluate(() => document.querySelector('#sh-head').innerText.replace(/\s+/g, ' ')), chips: await pg.evaluate(() => [+document.querySelector('#rd-in b').textContent, +document.querySelector('#rd-out b').textContent]), cap: (await box(pg, '#rd-cap')).shown, pitch: await pg.evaluate(() => Math.round(__V.S.map.map.getPitch())) };
  check('roll call button: roll call mode with the 3D disc over the tilted map, pill and present/absent chips', rc.s.scr === 'rollcall' && rc.s.state === 'peek' && rc.on && /ROLL CALL/.test(rc.head) && rc.chips[0] + rc.chips[1] === 5 && rc.cap && rc.pitch === 60, rc);
  await pg.screenshot({ path: SHOTS + '/full-rollcall.png' });
  await pg.evaluate(() => document.getElementById('rd-in').click()); await pg.waitForTimeout(900);
  check('chips open the roll call menu', (await st(pg)).state === 'open' && (await box(pg, '#btn-here')).shown);
  await pg.click('#sh-grip'); await pg.waitForTimeout(800);
  check('3D radius layers exist on the map', (await pg.evaluate(() => ['disc', 'ring', 'edge', 'tick', 'north', 'lab'].filter((k) => __V.S.map.map.getLayer('u2-rose-' + k)).length)) === 6);
  await pg.click('#rl-rc'); await pg.waitForTimeout(1800);
  const rc2 = { s: await st(pg), on: await pg.evaluate(() => Radial.on), free: await pg.evaluate(() => __V.S.camFree) };
  check('roll call button again returns to the ride', rc2.s.scr === 'ride' && !rc2.on && !rc2.free && rc2.s.state === 'peek', rc2);
  await pg.evaluate(() => { window.__out = []; Sos.out = (h) => window.__out.push(h); });   // nothing in this walk-through can dial
  await pg.click('#u2-sosw'); await pg.waitForTimeout(700);
  const sm = await pg.evaluate(() => ({ menu: !document.getElementById('sos-menu').hidden, slide: document.querySelector('#so-track span').textContent, opts: Array.from(document.querySelectorAll('#sos-menu [data-so]')).map((x) => x.dataset.so).join(), on: document.getElementById('u2-sosw').getAttribute('aria-checked') }));
  check('the SOS switch opens the SOS menu: slide to call 911, then I’M LOST, WAIT FOR ME, MECHANICAL ISSUE, CALL EMERGENCY CONTACT', sm.menu && sm.slide === 'SLIDE TO CALL 911' && sm.opts === 'lost,wait,mech,contact' && sm.on === 'true', sm);
  await pg.screenshot({ path: SHOTS + '/full-sos.png' });
  await pg.click('#u2-sosw'); await pg.waitForTimeout(500);
  check('switching it off closes the menu and nothing was called', await pg.evaluate(() => document.getElementById('sos-menu').hidden && window.__out.length === 0 && !__V.S.sos));
  await pg.click('#sh-grip'); await pg.waitForTimeout(900);
  const dm = await pg.evaluate(() => ['#btn-stop', '#btn-riders', '#btn-rollcall'].map((q) => { const e = document.querySelector(q); const r = e && e.getBoundingClientRect(); return !!r && r.width > 0 && !e.disabled; }));
  check('demo ride: expanded sheet has riders, roll call, Stop/Leave', dm.every(Boolean), dm);
  await pg.screenshot({ path: SHOTS + '/full-demo-open.png' });
  await pg.click('#btn-riders'); await pg.waitForTimeout(800);
  check('riders list opens in the sheet', (await st(pg)).scr === 'riders' && (await pg.evaluate(() => document.querySelector('#sh-body [data-screen=riders]').innerText.length)) > 20);
  await pg.click('#u2-x'); await pg.waitForTimeout(600);
  check('X returns to the ride, not home', (await st(pg)).scr === 'ride');
  await pg.evaluate(() => { if (UI2.state === 'peek') UI2.toggle(); }); await pg.waitForTimeout(600);
  check('in a ride the picture sits above the SOS slider, both tappable', (await H2tap(pg, '.u2-prof')) && (await H2tap(pg, '#u2-sosw')));
  await pg.click('.u2-prof'); await pg.waitForTimeout(800);
  check('profile button opens profile in the sheet with an X', (await st(pg)).scr === 'profile' && (await box(pg, '#u2-x')).shown && (await box(pg, '#sh-body [data-screen=profile]')).shown);
  const pcard = await pg.evaluate(() => { const c = document.querySelector('#pc-me'), q = (s) => c && c.querySelector(s), r = (e) => (e ? e.getBoundingClientRect() : null), cv = r(q('.pc-cover')), av = r(q('.pc-av')), act = q('.pc-act');
    return { card: !!c && c.getBoundingClientRect().height > 250, bg: c ? getComputedStyle(c).backgroundColor : '', cover: cv ? Math.round(cv.height) : 0, over: !!(cv && av && av.top < cv.bottom && av.bottom > cv.bottom), act: act ? act.textContent : '', cam: !!q('.pc-cam'), form: !!document.getElementById('pf-handle') && !!document.getElementById('pf-bio'), miles: !!q('.pc-miles'), hidden: getComputedStyle(document.querySelector('.pf-form')).display === 'none' }; });
  check('the profile is the card: a light card with a colour cover and the distance logged, the picture over its lower edge, EDIT; the form hidden until EDIT', pcard.card && pcard.bg === 'rgb(255, 255, 255)' && pcard.cover > 100 && pcard.over && pcard.act === 'Edit' && pcard.cam && pcard.form && pcard.miles && pcard.hidden, pcard);
  await pg.screenshot({ path: SHOTS + '/full-profile.png' });
  await pg.click('#u2-x'); await pg.waitForTimeout(600);
  check('closing profile returns to the ride', (await st(pg)).scr === 'ride');
  check('no page errors or missing files (demo ride)', errs.length === 0 && bad.length === 0, { errs, bad });
  await ctx.close();

  // ---------- H. other phone sizes ----------
  for (const vp of [{ width: 360, height: 640 }, { width: 430, height: 932 }]) {
    ({ ctx, pg, errs, bad } = await open(browser, vp));
    await pg.evaluate(() => __V.go('home')); await pg.waitForTimeout(5000);
    const railPeek = await pg.evaluate(() => { const rl = document.getElementById('rail').getBoundingClientRect(), pf = document.getElementById('sr-btn').getBoundingClientRect(); return rl.top > pf.bottom && rl.right <= innerWidth; });
    check(`${vp.width}x${vp.height}: rail fully visible above the collapsed sheet`, railPeek);
    await pg.click('#sh-head'); await pg.waitForTimeout(800);
    const r = await pg.evaluate(() => { const sh = document.getElementById('sheet').getBoundingClientRect(), rl = document.getElementById('rail').getBoundingClientRect(); const cut = Array.from(document.querySelectorAll('#sh-body [data-screen=home] button')).filter((b) => { const q = b.getBoundingClientRect(); return q.width > 0 && (q.right > innerWidth + 1 || q.left < -1); }).length; return { overflowX: document.documentElement.scrollWidth > innerWidth, sheetTop: Math.round(sh.top), sheetBottom: Math.round(sh.bottom), railInView: (rl.top >= 0 && rl.right <= innerWidth) || getComputedStyle(document.getElementById('rail')).opacity === '0' /* hidden by design under a tall sheet */, cut }; });
    check(`${vp.width}x${vp.height}: layout fits, nothing cut off`, !r.overflowX && r.sheetTop >= 0 && r.sheetBottom === vp.height && r.railInView && r.cut === 0 && errs.length === 0, r);
    await pg.screenshot({ path: `${SHOTS}/full-${vp.width}.png` });
    await ctx.close();
  }

  // ---------- I. service worker and offline ----------
  ({ ctx, pg, errs, bad } = await open(browser, VP, { sw: true }));
  await pg.waitForTimeout(3000);
  const sw = await pg.evaluate(async () => { const reg = await navigator.serviceWorker.getRegistration(); const keys = await caches.keys(); const shell = keys.find((k) => k.startsWith('viciniti-shell')); const cached = shell ? (await (await caches.open(shell)).keys()).map((r) => new URL(r.url).pathname) : []; return { active: !!(reg && reg.active), keys, cached }; });
  const need = ['/index.html', '/css/app.css', '/css/ui2.css', '/js/app.js', '/js/ui2.js', '/js/offline-map.js'];
  check('service worker active with the shell cache and the new files', sw.active && sw.keys.some((k) => /^viciniti-shell-v\d+$/.test(k)) && need.every((f) => sw.cached.includes(f)), { keys: sw.keys, cached: sw.cached.length });
  await ctx.setOffline(true);
  let offline = null;
  try { await pg.reload({ waitUntil: 'domcontentloaded' }); await pg.waitForTimeout(3500); offline = await pg.evaluate(() => ({ ui2: !!window.UI2, scr: window.UI2 && UI2.screen, styled: getComputedStyle(document.body).backgroundColor })); } catch (e) { offline = { error: e.message.slice(0, 120) }; }
  check('app shell loads with no network', offline && offline.ui2 && !!offline.scr, offline);
  await ctx.close();

  // the speech service that lets one voice say everything (api/tts.py): a real line in each voice, asked for from the app's own page
  { const c2 = await browser.newContext({ viewport: VP }), p2 = await c2.newPage(); await p2.goto(BASE, { waitUntil: 'domcontentloaded' });
    const say = (v, t, at) => p2.evaluate(async ([v, t, at]) => { try { const r = await fetch((at || 'api/tts') + '?v=' + v + '&r=1&t=' + encodeURIComponent(t)), b = new Uint8Array(await r.arrayBuffer()), dv = new DataView(b.buffer), tag = (i) => String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3]); return { status: r.status, type: r.headers.get('content-type'), cache: r.headers.get('cache-control'), riff: b.length > 44 && tag(0) === 'RIFF' && tag(8) === 'WAVE', secs: b.length > 44 ? +((b.length - 44) / 2 / dv.getUint32(24, true)).toFixed(2) : 0 }; } catch (e) { return { status: 0, err: String(e).slice(0, 80) }; } }, [v, t, at]);
    const a1 = await say('norman', 'Prepare for a left turn on Olympic Parkway.'), k1 = await say('kusal', 'On East Palomar Street.'), bad1 = await say('nobody', 'hello'), bad2 = await say('norman', '');
    check('speech service: G-Thang’s voice says a whole sentence with a street name (a real WAV, a couple of seconds long, cacheable for good)', a1.status === 200 && /audio\/wav/.test(a1.type) && a1.riff && a1.secs > 1.5 && a1.secs < 6 && /immutable/.test(a1.cache || ''), a1);
    check('speech service: Gen Z’s voice says a street name', k1.status === 200 && k1.riff && k1.secs > 0.7 && k1.secs < 5, k1);
    check('speech service: an unknown voice or empty text is refused', bad1.status === 400 && bad2.status === 400, [bad1.status, bad2.status]);
    // the three Standard voices (the voices the recordings were made with), each from the function that carries its model
    const e1 = await say('lessac', 'In 500 feet, left turn on Olympic Parkway.', 'api/tts2'), f1 = await say('newstts', 'Nakarating ka na sa iyong destinasyon.', 'api/tts2'), s1 = await say('sharvard', 'Has llegado a tu destino.', 'api/tts3');
    check('speech service: the Standard English voice says a turn with its street', e1.status === 200 && e1.riff && e1.secs > 1.5 && e1.secs < 7 && /immutable/.test(e1.cache || ''), e1);
    check('speech service: the Standard Filipino voice says a Filipino sentence', f1.status === 200 && f1.riff && f1.secs > 1.2 && f1.secs < 7, f1);
    check('speech service: the Standard Español voice says a Spanish sentence', s1.status === 200 && s1.riff && s1.secs > 0.8 && s1.secs < 6, s1);
    const w1 = await say('sharvard', 'Hola', 'api/tts'), w2 = await say('norman', 'Hello', 'api/tts3');
    check('speech service: each function only carries its own voices (so none is over the size limit)', w1.status === 400 && w2.status === 400, [w1.status, w2.status]);
    // nothing left that could speak with the phone's own voice
    const gone = await p2.evaluate(async () => { const out = {}; for (const f of ['js/voice-tts.js', 'js/westcoast.js']) { try { const r = await fetch(f, { cache: 'no-store' }); out[f] = r.status; } catch (e) { out[f] = 0; } } const v = await (await fetch('js/voice.js', { cache: 'no-store' })).text(), pj = await (await fetch('js/piper.js', { cache: 'no-store' })).text(); out.voice = /speechSynthesis\s*\.|SpeechSynthesisUtterance\(/.test(v); out.piper = /speechSynthesis\s*\.|SpeechSynthesisUtterance\(/.test(pj); return out; });
    check('no phone voice on the live site: the old voice-style files are gone and the voice code never calls the phone’s speech engine', gone['js/voice-tts.js'] === 404 && gone['js/westcoast.js'] === 404 && !gone.voice && !gone.piper, gone);
    await c2.close(); }
  await browser.close();
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  if (failed.length) { console.log('FAILED: ' + failed.map((f) => f.name).join(' | ')); process.exit(1); }
})().catch((e) => { console.log('FATAL', e.message.slice(0, 600)); process.exit(1); });
