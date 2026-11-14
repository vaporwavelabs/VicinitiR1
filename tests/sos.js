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
  const results = []; const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail) : '')); };
  await pg.goto('http://localhost:8080/'); await pg.waitForTimeout(3500);
  await pg.evaluate(() => document.getElementById('btn-demo').click()); await pg.waitForTimeout(6000);
  // the case from the phone screenshot: ride menu pulled up, then SOS
  await pg.click('#sh-grip'); await pg.waitForTimeout(900);
  await pg.click('#u2-sos'); await pg.waitForTimeout(600);
  const d = await pg.evaluate(() => { const r = (q) => { const e = document.querySelector(q), b = e.getBoundingClientRect(); return { l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom) }; };
    const sl = document.getElementById('sos-slider'), top = (x, y) => { const e = document.elementFromPoint(x, y); return e && (e.id || e.className); };
    return { parent: sl.parentElement.id, box: r('#sos-slider'), hd: r('#sos-slider .sos-hd'), track: r('#sos-slider .slider-track'), knob: r('#sos-knob'), label: r('#sos-slider .slider-track span'), cancel: r('#sos-cancel'), title: document.querySelector('.sos-hd b').textContent, labelText: document.querySelector('#sos-slider .slider-track span').textContent, overMenu: top(195, 300), z: getComputedStyle(sl).zIndex, vh: innerHeight }; });
  check('SOS confirm is a dialog over the whole screen, not a strip inside the open menu', d.parent === 'device' && d.box.t === 0 && d.box.b === d.vh && d.box.l === 0 && d.box.r === 390 && d.overMenu === 'sos-slider' && +d.z > 60, d);
  check('it says what will happen, and the slide label is not hidden behind the knob', d.title === 'SEND SOS?' && d.labelText === 'SLIDE TO SEND' && d.label.l >= d.knob.r + 6 && d.label.r <= d.track.r && d.knob.l >= d.track.l && d.knob.t >= d.track.t && d.knob.b <= d.track.b, { knob: d.knob, label: d.label, track: d.track });
  check('title, slider and CANCEL are stacked without overlapping and fit on screen', d.hd.b <= d.track.t && d.track.b <= d.cancel.t && d.cancel.b <= d.vh - 10 && d.hd.t > d.vh * 0.45, { hd: d.hd, track: d.track, cancel: d.cancel });
  await pg.screenshot({ path: path.join(__dirname, 'shots') + '/sos-dialog.png' });
  await pg.mouse.click(195, 200); await pg.waitForTimeout(400);
  check('tapping outside the card cancels', await pg.evaluate(() => document.getElementById('sos-slider').hidden && !__V.S.sos));
  await pg.click('#u2-sos'); await pg.waitForTimeout(400); await pg.click('#sos-cancel'); await pg.waitForTimeout(300);
  check('CANCEL closes it without sending', await pg.evaluate(() => document.getElementById('sos-slider').hidden && !__V.S.sos));
  await pg.click('#u2-sos'); await pg.waitForTimeout(400);
  const k = await pg.evaluate(() => { const b = document.getElementById('sos-knob').getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; });
  await pg.mouse.move(k[0], k[1]); await pg.mouse.down(); await pg.mouse.move(k[0] + 80, k[1], { steps: 5 }); await pg.waitForTimeout(200);
  const mid = await pg.evaluate(() => ({ sos: !!__V.S.sos, left: document.getElementById('sos-knob').getBoundingClientRect().left }));
  await pg.mouse.up(); await pg.waitForTimeout(300);
  check('a short slide does not send and the knob springs back', !mid.sos && mid.left > 60 && (await pg.evaluate(() => !__V.S.sos && document.getElementById('sos-knob').getBoundingClientRect().left < 30)), mid);
  await pg.mouse.move(k[0], k[1]); await pg.mouse.down(); await pg.mouse.move(k[0] + 320, k[1], { steps: 12 }); await pg.mouse.up(); await pg.waitForTimeout(1200);
  check('sliding all the way sends the SOS and closes the dialog', await pg.evaluate(() => !!__V.S.sos && document.getElementById('sos-slider').hidden), await pg.evaluate(() => UI2.screen));
  check('no page errors', errs.length === 0, errs);
  await b.close();
  if (results.includes(false)) process.exit(1);
})().catch((e) => { console.log('FATAL', e.message.slice(0, 700)); process.exit(1); });
