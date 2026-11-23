const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const fs = require('fs'), ROOT = process.env.VICINITI_ROOT || path.join(__dirname, '..');
  const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webp: 'image/webp', jpg: 'image/jpeg', webmanifest: 'application/manifest+json', bin: 'application/octet-stream' };
  const results = []; const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail) : '')); };
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const open = async (opts) => {
    const ctx = await b.newContext(Object.assign({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' }, opts));
    await ctx.route('http://localhost:8080/**', (r) => { const p = new URL(r.request().url()).pathname, f = path.join(ROOT, p === '/' ? 'index.html' : p); if (!f.startsWith(ROOT) || !fs.existsSync(f)) return r.fulfill({ status: 404, body: 'not found' }); r.fulfill({ status: 200, contentType: MIME[f.split('.').pop()] || 'application/octet-stream', body: fs.readFileSync(f) }); });
    const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(e.message.slice(0, 200))); return { ctx, pg, errs };
  };
  const centre = (pg) => pg.evaluate(() => { const c = __V.S.map.map.getCenter(); return [+c.lat.toFixed(3), +c.lng.toFixed(3), +__V.S.map.map.getZoom().toFixed(1)]; });

  // ---- 1. no GPS answer yet: the map opens where this phone last was, not on the built-in fallback city ----
  let { ctx, pg, errs } = await open({});   // geolocation permission not granted
  await pg.addInitScript(() => { localStorage.setItem('lastPos', JSON.stringify([14.5995, 120.9842, Date.now() - 3600e3])); });
  await pg.goto('http://localhost:8080/'); await pg.waitForTimeout(3000);
  await pg.evaluate(() => __V.go('home')); await pg.waitForTimeout(7000);
  const c1 = await centre(pg);
  check('with no GPS answer the map opens at the last known position (Manila here), zoomed in', Math.abs(c1[0] - 14.6) < 0.02 && Math.abs(c1[1] - 120.984) < 0.02 && c1[2] >= 14, c1);
  check('the app starts on the WHITE 3D map look and the lemon look is gone', (await pg.evaluate(() => [__V.S.hudTheme, __V.S.map.map.getPaintProperty('bg', 'background-color'), __V.HUD_T.includes('lemon'), !!document.querySelector('[data-hudt=lemon]')])).join() === 'clay,#c8c8c6,false,false');
  check('no page errors (no GPS)', errs.length === 0, errs); await ctx.close();

  // ---- 2. GPS available: the map starts on the rider even if the remembered place is elsewhere ----
  ({ ctx, pg, errs } = await open({ geolocation: { latitude: 14.4791, longitude: 120.8970, accuracy: 12 }, permissions: ['geolocation'] }));
  await pg.addInitScript(() => { localStorage.setItem('lastPos', JSON.stringify([40.7128, -74.006, Date.now() - 86400e3])); });
  await pg.goto('http://localhost:8080/'); await pg.waitForTimeout(3000);
  await pg.evaluate(() => __V.go('home')); await pg.waitForTimeout(7000);
  const me = await pg.evaluate(() => { const m = __V.S.map.map, p = m.project([__V.S.me.lng, __V.S.me.lat]); return { me: [+__V.S.me.lat.toFixed(4), +__V.S.me.lng.toFixed(4)], onScreen: p.x > 0 && p.x < 390 && p.y > 0 && p.y < 760, zoom: +m.getZoom().toFixed(1), saved: JSON.parse(localStorage.getItem('lastPos')).slice(0, 2), marker: document.querySelectorAll('#map .me-mark').length }; });
  check('with GPS the map starts on the rider (Cavite here), with their marker on screen', me.me.join() === '14.4791,120.897' && me.onScreen && me.zoom >= 15 && me.marker === 1, me);
  check('the position is remembered on the phone for next time', Math.abs(me.saved[0] - 14.4791) < 0.001 && Math.abs(me.saved[1] - 120.897) < 0.001, me.saved);

  // ---- 3. steadier GPS ----
  await ctx.setGeolocation({ latitude: 14.47911, longitude: 120.89701, accuracy: 15 }); await pg.waitForTimeout(1800);   // ~1.5 m of wander while parked
  const still = await pg.evaluate(() => [+__V.S.me.lat.toFixed(5), +__V.S.me.lng.toFixed(5), __V.S.me.speed]);
  check('standing still, small GPS wander does not move the marker', still.join() === '14.4791,120.897,0', still);
  await ctx.setGeolocation({ latitude: 14.4850, longitude: 120.9040, accuracy: 600 }); await pg.waitForTimeout(1800);        // a wild low-accuracy fix ~1 km away
  const noise = await pg.evaluate(() => [+__V.S.me.lat.toFixed(4), +__V.S.me.lng.toFixed(4)]);
  check('a much less accurate fix right after a good one is ignored', noise.join() === '14.4791,120.897', noise);
  await ctx.setGeolocation({ latitude: 14.4794, longitude: 120.8973, accuracy: 8 }); await pg.waitForTimeout(1800);          // a real ~45 m move, accurate
  const moved = await pg.evaluate(() => [+__V.S.me.lat.toFixed(4), +__V.S.me.lng.toFixed(4)]);
  check('a real, accurate move is followed', moved.join() === '14.4794,120.8973', moved);

  // ---- 4. SOS is a switch in the black bar during a ride ----
  const before = await pg.evaluate(() => ({ sw: !!document.getElementById('u2-sosw'), go: (document.getElementById('u2-go') || {}).textContent, srTop: Math.round(document.getElementById('sr-btn').getBoundingClientRect().top) }));
  await pg.evaluate(() => document.getElementById('btn-just-ride').click()); await pg.waitForTimeout(5000);
  const r = (q) => pg.evaluate((s) => { const e = document.querySelector(s), b = e.getBoundingClientRect(); return { l: Math.round(b.left), t: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height), shown: getComputedStyle(e).display !== 'none' }; }, q);
  const pos = { sw: await r('#u2-sosw'), sr: await r('#sr-btn'), head: await pg.evaluate(() => document.querySelector('#sh-head').innerText.replace(/\s+/g, ' ')), inBar: await pg.evaluate(() => !!document.querySelector('#sh-head #u2-sosw')), round: await pg.evaluate(() => !!document.getElementById('u2-sos')), meKept: await pg.evaluate(() => !!(__V.S.me && __V.S.me.lat)) };
  check('outside a ride there is no SOS switch and no RIDE button (tapping the bar opens the menu), and search is at the top', !before.sw && before.go === undefined && before.srTop === 12, before);
  check('in a ride the black bar has the SOS switch where MENU was; the round SOS button is gone and search keeps the top left corner', pos.sw.shown && pos.inBar && pos.sw.l > 250 && pos.sw.h >= 44 && !pos.round && pos.sr.l === 12 && pos.sr.t === 12 && /SOS/.test(pos.head) && !/MENU/.test(pos.head), pos);
  check('the rider\'s position carries over when the ride starts (no blank marker)', pos.meKept);
  await pg.screenshot({ path: path.join(__dirname, 'shots', 'sos-top.png') });
  await pg.evaluate(() => { window.__out = []; Sos.out = (h) => window.__out.push(h); }); await pg.click('#u2-sosw'); await pg.waitForTimeout(700);
  check('switching it on opens the SOS menu with the slide to call 911 (nothing is called by opening it)', await pg.evaluate(() => !document.getElementById('sos-menu').hidden && document.querySelector('#so-track span').textContent === 'SLIDE TO CALL 911' && window.__out.length === 0 && UI2.screen === 'ride'));
  check('no page errors (with GPS)', errs.length === 0, errs); await ctx.close();

  await b.close();
  if (results.includes(false)) process.exit(1);
})().catch((e) => { console.log('FATAL', e.message.slice(0, 700)); process.exit(1); });
