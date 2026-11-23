const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, geolocation: { latitude: 32.7157, longitude: -117.1611 }, permissions: ['geolocation'], serviceWorkers: 'block' });
  // Serve the repo straight from disk so the test needs no web server.
  const fs = require('fs'), ROOT = process.env.VICINITI_ROOT || path.join(__dirname, '..');
  const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webp: 'image/webp', jpg: 'image/jpeg', webmanifest: 'application/manifest+json', bin: 'application/octet-stream' };
  await ctx.route('http://localhost:8080/**', (r) => {
    const p = new URL(r.request().url()).pathname, f = path.join(ROOT, p === '/' ? 'index.html' : p);
    if (!f.startsWith(ROOT) || !fs.existsSync(f)) return r.fulfill({ status: 404, body: 'not found' });
    r.fulfill({ status: 200, contentType: MIME[f.split('.').pop()] || 'application/octet-stream', body: fs.readFileSync(f) });
  });
  const pg = await ctx.newPage(); const errs = [];
  pg.on('pageerror', (e) => errs.push('PE ' + (e.stack || e.message).slice(0, 700)));
  const box = (s) => pg.evaluate((q) => { const e = document.querySelector(q); if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height), getComputedStyle(e).display === 'none' ? 'NONE' : 'ok']; }, s);
  const log = (k, o) => console.log(k, JSON.stringify(o));
  await pg.goto('http://localhost:8080/'); await pg.waitForTimeout(3500);
  await pg.evaluate(() => document.getElementById('btn-demo').click()); await pg.waitForTimeout(7000);
  log('DEMO', { scr: await pg.evaluate(() => UI2.screen), ride: await pg.evaluate(() => !!__V.S.ride), riders: await pg.evaluate(() => __V.S.members && __V.S.members.size), sheet: await box('#sheet'), head: await pg.evaluate(() => document.querySelector('#sh-head').innerText.replace(/\s+/g, ' ')), simbar: await box('#sim-bar'), tbt: await box('#tbt'), alert: await box('#alert'), chatbtn: await box('#chat-btn'), mapov: await box('#map-ov') });
  await pg.screenshot({ path: path.join(__dirname, 'shots') + '/demo.png' });
  await pg.click('#rl-rc'); await pg.waitForTimeout(2500);
  log('RC', { scr: await pg.evaluate(() => UI2.screen), st: await pg.evaluate(() => UI2.state), cam: await pg.evaluate(() => __V.S.cam), sheet: await box('#sheet'), rail: await box('#rail') });
  await pg.screenshot({ path: path.join(__dirname, 'shots') + '/rc.png' });
  await pg.click('#rl-rc'); await pg.waitForTimeout(1200);
  log('RC2', { scr: await pg.evaluate(() => UI2.screen), cam: await pg.evaluate(() => __V.S.cam), st: await pg.evaluate(() => UI2.state) });
  log('HUDB', await pg.evaluate(() => { const r = [__V.S.map.hud && __V.S.map.hud()]; __V.S.map.setHud('mono'); r.push(__V.S.map.map.getPaintProperty('bg','background-color'), __V.S.map.mode, __V.S.map.map.getStyle().layers.slice(0,4).map((l) => l.id).join(',')); return r; }));
  log('THEME', await pg.evaluate(() => { const m = __V.S.map.map; return [__V.S.hudTheme, m.getPaintProperty('bg', 'background-color'), m.getLayer('buildings-3d') ? m.getLayoutProperty('buildings-3d', 'visibility') : 'nolayer', document.body.className]; }));
  log('ERRS', errs.slice(0, 10));
  await b.close();
})().catch((e) => { console.log('FATAL', e.message.slice(0, 400)); process.exit(1); });
