const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, geolocation: { latitude: 32.7157, longitude: -117.1611 }, permissions: ['geolocation'], serviceWorkers: 'block' });
  // Serve the repo straight from disk so the test needs no web server.
  const fs = require('fs'), ROOT = path.join(__dirname, '..');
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
  // the app's own simulator: a scheduled ride with riders heading for the meet spot
  await pg.evaluate(() => { __V.S.user = { id: 'me' }; __V.S.profile = { display_name: 'You' }; __V.simStart({ name: 'Radial Test', meet: [32.7300, -117.1500], meetLabel: 'Coffee stop', stops: [], end: null, role: 'rider', radius_ft: 200, checkin_radius_ft: 300 }); });
  await pg.waitForTimeout(6000);
  log('SIM', await pg.evaluate(() => ({ scr: UI2.screen, status: __V.S.ride && __V.S.ride.status, members: __V.S.members.size, pos: __V.S.positions.size, me: !!__V.S.me })));
  await pg.click('#rl-rc'); await pg.waitForTimeout(4000);
  const snap = () => pg.evaluate(() => ({ scr: UI2.screen, st: UI2.state, on: Radial.on, max: Radial.max, pins: document.querySelectorAll('#rd-pins .rd-pin').length, dots: document.querySelectorAll('#rd-pins .rd-pin.dot').length, cap: document.getElementById('rd-cap1').textContent + ' | ' + document.getElementById('rd-cap2').textContent, big: document.getElementById('rd-big').textContent, pill: document.getElementById('rd-pill').textContent, nav: !document.getElementById('rd-nav').hidden }));
  log('RADIAL', { ...(await snap()), radial: await box('#radial'), plane: await box('#rd-plane'), toggle: await box('#rd-toggle'), rail: await pg.evaluate(() => Array.from(document.querySelectorAll('#rail button')).filter((b) => getComputedStyle(b).display !== 'none').map((b) => b.id)) });
  log('SPREAD', await pg.evaluate(() => { const o = document.getElementById('radial').getBoundingClientRect(); return Array.from(document.querySelectorAll('#rd-pins .rd-pin')).map((p) => { const r = p.getBoundingClientRect(); return [p.dataset.id, Math.round(r.left + r.width / 2), Math.round(r.bottom), r.right <= o.right + 20 && r.left >= -20 && r.top >= 0]; }); }));
  await pg.screenshot({ path: path.join(__dirname, 'shots') + '/radial.png' });
  await pg.click('#rd-pins .rd-pin.come:not(.me)'); await pg.waitForTimeout(1200);
  log('SELECT', await snap()); await pg.screenshot({ path: path.join(__dirname, 'shots') + '/radial-select.png' });
  await pg.click('#rd-ori'); await pg.waitForTimeout(1500); log('HEADUP', await pg.evaluate(() => [Radial.headUp, Math.round(Radial.rot)])); await pg.screenshot({ path: path.join(__dirname, 'shots') + '/radial-headup.png' });
  await pg.click('#rd-ori'); await pg.click('#rd-toggle'); await pg.waitForTimeout(1500);
  log('MAPMODE', { ...(await snap()), radial: await box('#radial'), prof: await box('.u2-prof') }); await pg.screenshot({ path: path.join(__dirname, 'shots') + '/radial-map.png' });
  await pg.click('#rd-toggle'); await pg.waitForTimeout(25000);
  log('LATER', await snap()); await pg.screenshot({ path: path.join(__dirname, 'shots') + '/radial-later.png' });
  await pg.click('#rl-rc'); await pg.waitForTimeout(1500);
  log('EXIT', { ...(await snap()), radial: await box('#radial'), prof: await box('.u2-prof') });
  log('ERRS', errs.slice(0, 10));
  await b.close();
})().catch((e) => { console.log('FATAL', e.message.slice(0, 600)); process.exit(1); });
