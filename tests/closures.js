// Closures on the map, judged by their own times against the clock (js/closure-time.js + js/layers.js), and on the
// trip summary against when the rider reaches them (js/weather.js). Stand-in map; /api/hazards is faked.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs'), ROOT = path.join(__dirname, '..');
const bad = [];
const want = (ok, what, got) => { if (!ok) bad.push(what); console.log((ok ? 'PASS ' : 'FAIL ') + what + (ok || got === undefined ? '' : '  :: ' + JSON.stringify(got))); };
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, geolocation: { latitude: 32.64, longitude: -117.05 }, permissions: ['geolocation'], serviceWorkers: 'block' });
  const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webp: 'image/webp', jpg: 'image/jpeg', webmanifest: 'application/manifest+json', bin: 'application/octet-stream' };
  const H = 3600e3, MIN = 60e3, asked = [];
  let skew = 0;   // how far the server's clock is from this phone's (to fake a phone with a wrong clock)
  const close = (id, lng, lat, p) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [lng, lat] }, properties: Object.assign({ kind: 'closure', id, sev: p.full ? 3 : 2, title: (p.full ? 'FULL CLOSURE' : 'LANE CLOSURE') + ' · ' + id, where: id + ' place', startedAt: null }, p) });
  const body = () => { const now = Date.now(); return JSON.stringify({ type: 'FeatureCollection', at: now, sources: { caltrans: true, chp: true, fires: true, caltransAt: now - 3 * MIN }, features: [
    // the screenshot's closure: I-805 tonight, not started
    close('I805', -117.05, 32.641, { full: true, start: now + 9.5 * H, end: now + 11.5 * H, started: false, state: 'upcoming', active: false }),
    // reported in place, reopens in 2 hours
    close('LIVE', -117.052, 32.642, { full: true, start: now - H, end: now + 2 * H, started: true, startedAt: now - 50 * MIN, state: 'closed', active: true }),
    // inside its window but never reported in place
    close('SCHED', -117.06, 32.65, { full: false, start: now - 20 * MIN, end: now + 10 * MIN, started: false, state: 'scheduled', active: false }),
    // reported in place but reopens 10 minutes from now
    close('SOONOPEN', -117.07, 32.66, { full: true, start: now - 3 * H, end: now + 10 * MIN, started: true, state: 'closed', active: true }),
    // what an older version saved: no times at all
    { type: 'Feature', geometry: { type: 'LineString', coordinates: [[-117.05, 32.64], [-117.1, 32.7]] }, properties: { kind: 'closure', id: 'OLD', sev: 3, full: true, active: true, title: 'FULL CLOSURE · OLD', detail: 'Active now' } }
  ] }); };
  await ctx.route('**/*', (r) => {
    const u = new URL(r.request().url());
    if (u.hostname === 'localhost') {
      if (u.pathname.startsWith('/api/hazards')) { asked.push(u.search); return r.fulfill({ status: 200, contentType: 'application/json', headers: { date: new Date(Date.now() + skew).toUTCString() }, body: body() }); }
      const f = path.join(ROOT, u.pathname === '/' ? 'index.html' : u.pathname);
      if (!fs.existsSync(f)) return r.fulfill({ status: 404, body: '' });
      return r.fulfill({ status: 200, contentType: MIME[f.split('.').pop()] || 'application/octet-stream', body: fs.readFileSync(f) });
    }
    return r.fulfill({ status: 404, body: '' });
  });
  const pg = await ctx.newPage(); const errs = [];
  pg.on('pageerror', (e) => errs.push('PE ' + e.message));
  await pg.goto('http://localhost/'); await pg.waitForTimeout(2500); await pg.evaluate(() => { document.body.classList.remove('ui2-auth'); });
  want(await pg.evaluate(() => !!window.ClosureTime && !!window.Layers), 'closure-time and the map layers load');
  await pg.evaluate(() => {
    const src = {}, lay = {}; const m = { getSource: (i) => src[i], addSource: (i) => (src[i] = { data: null, setData(d) { this.data = d; } }), getLayer: (i) => lay[i], addLayer: (l) => (lay[l.id] = l), on() {}, isStyleLoaded: () => true, getCenter: () => ({ lat: 32.64, lng: -117.05 }) };
    window.__fake = { src, lay }; const S = __V.S;
    S.map = { map: m }; S.demo = true; S.user = { id: 'me' }; S.feed = []; S.solo = true;
    S.me = { lat: 32.6405, lng: -117.0505, speed: 20, t: Date.now() };
    document.body.classList.add('riding');
    window.__said = []; __V.say = (t) => window.__said.push(t); __V.cue = (k, t) => window.__said.push(t);
    Layers.fetch();
  });
  await pg.waitForTimeout(4500);
  const r1 = await pg.evaluate(() => { const f = __fake.src['ly-haz'] ? __fake.src['ly-haz'].data.features : [];
    return { ids: f.map((x) => x.properties.id), ops: Object.fromEntries(f.map((x) => [x.properties.id, x.properties.op])), detail: Object.fromEntries(f.map((x) => [x.properties.id, x.properties.detail])), geo: f.map((x) => x.geometry.type), said: window.__said.slice(), signOp: __fake.lay['ly-haz-pt'] && __fake.lay['ly-haz-pt'].paint };
  });
  want(asked.length && asked.every((q) => /[?&]v=2\b/.test(q)), 'the app asks the server for closures with their times (v=2)', asked);
  want(!r1.ids.includes('I805'), 'tonight\'s I-805 closure (starts in 9.5 h) is NOT on the map', r1.ids);
  want(r1.ids.includes('LIVE') && r1.ops.LIVE === 1, 'a closure reported in place is on the map, full strength', r1.ops);
  want(r1.ids.includes('SCHED') && r1.ops.SCHED < 1, 'a scheduled closure nobody has reported in place is shown faded', r1.ops);
  want(!r1.ids.includes('OLD'), 'an old saved closure with no times is not shown', r1.ids);
  want(r1.geo.every((g) => g === 'Point'), 'closures are signs, not straight lines across the map', r1.geo);
  want(/In place now since .* · reopens .* \(in (1 h 59 min|2 h)\)/.test(r1.detail.LIVE || ''), 'tapping it says since when and when it reopens', r1.detail.LIVE);
  want(/not yet reported in place/.test(r1.detail.SCHED || ''), 'the scheduled one says it is not confirmed', r1.detail.SCHED);
  want(JSON.stringify(r1.signOp || {}).includes('icon-opacity'), 'the sign layer fades by closure state');
  want(r1.said.some((t) => /^Road closed .* away, until /.test(t)), 'nearing a closure in place: "Road closed … away, until <time>"', r1.said);
  want(!r1.said.some((t) => /Lane closure/.test(t)), 'the unconfirmed scheduled closure is never spoken', r1.said);

  // ten minutes later SOONOPEN has reopened, and the map drops it without new data
  skew = 11 * MIN;   // real time passing: the server's clock moves on as well, so this is not a wrong phone clock
  await pg.evaluate(() => { const real = Date.now.bind(Date); window.__realNow = real; Date.now = () => real() + 11 * 60e3; });
  await pg.waitForTimeout(2500);
  const r2 = await pg.evaluate(() => { const f = __fake.src['ly-haz'].data.features; return { ids: f.map((x) => x.properties.id), soon: (f.find((x) => x.properties.id === 'SOONOPEN') || {}).properties }; });
  want(!r2.ids.includes('SCHED') && r2.ids.includes('LIVE'), 'a scheduled closure drops off the map when its window ends', r2.ids);
  want(r2.soon && r2.soon.state === 'overrun' && /Still reported in place · was due to reopen .* \(1 min ago\)/.test(r2.soon.detail), 'one crews reported in place, past its reopening time with no "ended" report, says exactly that', r2.soon && r2.soon.detail);
  // 35 minutes without new data (no signal): closures are hidden rather than shown out of date
  await pg.evaluate(() => { Object.defineProperty(navigator, 'onLine', { get: () => false, configurable: true }); Date.now = () => __realNow() + 47 * 60e3; });
  await pg.waitForTimeout(2500);
  const r3 = await pg.evaluate(() => { document.getElementById('sr-btn').click(); document.querySelector('#sr-pan [data-k=layers]').click(); return { ids: __fake.src['ly-haz'].data.features.filter((x) => x.properties.kind === 'closure').map((x) => x.properties.id) }; });
  await pg.waitForTimeout(2500);
  const info3 = await pg.evaluate(() => document.getElementById('ly-info').innerText);
  want(r3.ids.length === 0, 'closure data 36 min old: no closures shown', r3.ids);
  want(/Closures hidden: road data is 3\d min old/.test(info3), 'the layers panel says why: road data is too old', info3);
  await pg.evaluate(() => { Date.now = __realNow; Object.defineProperty(navigator, 'onLine', { get: () => true, configurable: true }); });
  skew = 0; await pg.evaluate(() => Layers.fetch()); await pg.waitForTimeout(1500);

  // a phone whose clock is 12 minutes slow: corrected from the server's time
  skew = 12 * MIN; await pg.evaluate(() => Layers.fetch()); await pg.waitForTimeout(2500);
  const r4 = await pg.evaluate(() => ({ off: ClosureTime.offset(), info: document.getElementById('ly-info').innerText }));
  want(Math.abs(r4.off - 12 * 60e3) < 3000, 'a phone clock 12 minutes slow is noticed and corrected', r4.off);
  want(/Phone clock is off by 12 min/.test(r4.info), 'the panel says the phone clock is off', r4.info);
  skew = 0; await pg.evaluate(() => Layers.fetch()); await pg.waitForTimeout(1500);

  // trip summary: closures judged by when the rider reaches them
  const trip = await pg.evaluate(async () => {
    // 40 km route heading north through the closures; 40 minutes
    const coords = []; for (let i = 0; i <= 80; i++) coords.push([-117.05 - i * 0.0005, 32.64 + i * 0.0045]);
    const r = await Weather.road({ geometry: { type: 'LineString', coordinates: coords }, duration: 2400, distance: 40000 });
    return (r || []).map((x) => x.title + ' | ' + x.detail);
  });
  want(!trip.some((t) => /I805/.test(t)), 'trip summary: the I-805 closure tonight is not listed for a ride now', trip);
  want(trip.some((t) => /LIVE .*In place now.*you reach it about/.test(t)), 'trip summary: the closure in place is listed with when you reach it', trip);
  want(!trip.some((t) => /SOONOPEN/.test(t)), 'trip summary: a closure that reopens before you get there is left out', trip);

  console.log('errors', errs.slice(0, 5));
  await b.close();
  if (bad.length) { console.log(bad.length + ' FAILED'); process.exitCode = 1; } else console.log('all closure checks passed');
})();
