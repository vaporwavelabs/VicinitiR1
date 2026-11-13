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
  const shot = (n) => pg.screenshot({ path: path.join(__dirname, 'shots') + '/' + n + '.png' });
  // Outside services are mocked so the test doesn't depend on them (or hammer them).
  const el = (id, lat, lng, tags) => ({ type: 'node', id, lat, lon: lng, tags });
  const asked = [];
  await ctx.route('https://overpass-api.de/**', (r) => {
    const q = decodeURIComponent(r.request().postData() || ''); asked.push(q);
    let els = [];
    if (/amenity=fuel/.test(q)) els = [el(1, 32.7180, -117.1600, { amenity: 'fuel', name: 'Shell', 'addr:street': 'Broadway', 'addr:housenumber': '100' }), el(2, 32.7250, -117.1500, { amenity: 'fuel', brand: 'Chevron' }), el(3, 32.7100, -117.1700, { amenity: 'fuel', name: 'Arco' })];
    else if (/taco/.test(q)) els = [el(7, 32.7170, -117.1620, { amenity: 'fast_food', cuisine: 'mexican', name: 'Tacos El Gordo' })];
    else els = [el(4, 32.7165, -117.1605, { amenity: 'cafe', name: 'Bean Bar' }), el(5, 32.7200, -117.1650, { amenity: 'restaurant', name: 'The Diner', cuisine: 'american' }), el(6, 32.7140, -117.1580, { shop: 'motorcycle', name: 'Moto Works' })].filter((e) => (/cafe/.test(q) || e.tags.amenity !== 'cafe'));
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ elements: els }) });
  });
  await ctx.route('https://nominatim.openstreetmap.org/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(/search/.test(r.request().url()) ? [{ lat: '32.7353', lon: '-117.1490', display_name: '1549 El Prado, Balboa Park, San Diego, California, 92101, United States', name: 'Balboa Park', address: { house_number: '1549', road: 'El Prado', city: 'San Diego', state: 'California' } }] : { display_name: 'El Prado, San Diego', address: { road: 'El Prado', city: 'San Diego' } }) }));
  await ctx.route('https://router.project-osrm.org/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ code: 'Ok', routes: [{ distance: 2600, duration: 420, geometry: { type: 'LineString', coordinates: [[-117.1611, 32.7157], [-117.1611, 32.7300], [-117.1490, 32.7353]] }, legs: [{ steps: [{ distance: 1590, duration: 200, name: '6th Avenue', maneuver: { type: 'depart', modifier: '', location: [-117.1611, 32.7157] }, geometry: { type: 'LineString', coordinates: [[-117.1611, 32.7157], [-117.1611, 32.7300]] } }, { distance: 1010, duration: 220, name: 'El Prado', maneuver: { type: 'turn', modifier: 'right', location: [-117.1611, 32.7300] }, geometry: { type: 'LineString', coordinates: [[-117.1611, 32.7300], [-117.1490, 32.7353]] } }, { distance: 0, duration: 0, name: 'El Prado', maneuver: { type: 'arrive', modifier: '', location: [-117.1490, 32.7353] }, geometry: { type: 'LineString', coordinates: [[-117.1490, 32.7353]] } }] }] }] }) }));
  await pg.goto('http://localhost:8080/'); await pg.waitForTimeout(3500);
  check('search button hidden on the welcome screen', (await box('#sr-btn'))[4] === 'NONE');
  await pg.evaluate(() => __V.go('home')); await pg.waitForTimeout(6500);
  const top = { sr: await box('#sr-btn'), prof: await box('.u2-prof'), info: await pg.evaluate(() => { const e = document.querySelector('.maplibregl-ctrl-attrib'); return !!e && getComputedStyle(e).display !== 'none'; }), credit: await pg.evaluate(() => document.getElementById('u2-credit').textContent) };
  check('magnifying glass top-left, profile top-right, info icon gone, map credit kept as small text', top.sr[0] === 12 && top.sr[1] === 12 && top.prof[0] === 390 - 12 - 48 && top.prof[1] === 12 && !top.info && /OpenStreetMap/.test(top.credit), top);
  check('app starts on the COLOR-SAFE map look', (await pg.evaluate(() => __V.S.hudTheme)) === 'cb');
  await shot('search-home');
  const seq = [];
  for (let i = 0; i < 9; i++) { await pg.click('#rl-ov'); await pg.waitForTimeout(350); seq.push(await pg.evaluate(() => __V.S.hudTheme)); }
  const menuOpen = await pg.evaluate(() => { const o = document.getElementById('ovsheet'); return !!o && !o.hidden && o.getBoundingClientRect().height > 0; });
  check('map colors button steps through every look and comes back round, without opening the menu', new Set(seq).size === 9 && seq[8] === 'cb' && seq[0] === 'mono' && !menuOpen, { seq, menuOpen });
  await pg.waitForTimeout(800);
  check('the map itself changed back to color-safe', (await pg.evaluate(() => __V.S.map.hud())) === 'cb');

  await pg.click('#sr-btn'); await pg.waitForTimeout(500);
  const pan = { box: await box('#sr-pan'), focus: await pg.evaluate(() => document.activeElement && document.activeElement.id), chips: await pg.evaluate(() => Array.from(document.querySelectorAll('#sr-pan .sr-chips button')).map((b) => b.textContent.trim())) };
  check('magnifying glass opens a search box at the top with GAS / POI / CUSTOM', pan.box[4] === 'ok' && pan.box[1] <= 12 && pan.focus === 'sr-q' && pan.chips.join() === 'GAS,POI,CUSTOM', pan);
  await shot('search-open');
  await pg.click('#sr-pan [data-k=gas]'); await pg.waitForTimeout(1800);
  const gas = await pg.evaluate(() => ({ rows: Array.from(document.querySelectorAll('#sr-res .sr-row b')).map((b) => b.textContent), dist: Array.from(document.querySelectorAll('#sr-res .sr-row em')).map((b) => b.textContent), marks: document.querySelectorAll('#map .sr-mk').length }));
  check('GAS lists stations nearest first and drops markers on the map', gas.rows.join() === 'Shell,Arco,Chevron' && gas.marks === 3 && gas.dist.every((d) => /FT|MI/.test(d)), gas);
  await shot('search-gas');
  await pg.click('#sr-res .sr-row:nth-child(2)'); await pg.waitForTimeout(900);
  check('tapping a place highlights it on the map', (await pg.evaluate(() => [document.querySelectorAll('#sr-res .sr-row.on').length, document.querySelectorAll('#map .sr-mk.on').length])).join() === '1,1');
  await pg.click('#sr-pan [data-k=poi]'); await pg.waitForTimeout(1800);
  const poi = await pg.evaluate(() => ({ rows: Array.from(document.querySelectorAll('#sr-res .sr-row b')).map((b) => b.textContent), kinds: Array.from(document.querySelectorAll('#sr-kinds button.on')).map((b) => b.dataset.kind), marks: document.querySelectorAll('#map .sr-mk').length }));
  check('POI shows nearby places with kind filters', poi.rows.length === 3 && poi.marks === 3 && poi.kinds.includes('coffee'), poi);
  await pg.click('#sr-kinds [data-kind=coffee]'); await pg.waitForTimeout(1800);
  check('turning a kind off refreshes the list', (await pg.evaluate(() => document.querySelectorAll('#sr-res .sr-row').length)) === 2);
  await pg.click('#sr-kinds [data-kind=coffee]'); await pg.waitForTimeout(800);
  await shot('search-poi');
  await pg.click('#sr-pan [data-k=custom]'); await pg.waitForTimeout(400);
  await pg.fill('#sr-q', 'tacos'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(1800);
  const cus = await pg.evaluate(() => Array.from(document.querySelectorAll('#sr-res .sr-row b')).map((b) => b.textContent));
  check('CUSTOM finds whatever is typed, nearby', cus.join() === 'Tacos El Gordo' && /name~"taco"/.test(asked[asked.length - 1]), { cus, q: asked[asked.length - 1].slice(0, 90) });
  await shot('search-custom');
  await pg.mouse.click(195, 600); await pg.waitForTimeout(400);
  check('tapping the map closes the panel but keeps the markers', (await box('#sr-pan'))[4] === 'NONE' && (await pg.evaluate(() => document.querySelectorAll('#map .sr-mk').length)) === 1);

  await pg.click('#sr-btn'); await pg.waitForTimeout(300); await pg.click('#sr-pan [data-k=custom]'); await pg.waitForTimeout(300);
  await pg.fill('#sr-q', '1549 El Prado San Diego'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(1800);
  const addr = await pg.evaluate(() => Array.from(document.querySelectorAll('#sr-res .sr-row')).map((r) => r.innerText.replace(/\s+/g, ' ')));
  check('typing an address lists matches', addr.length === 1 && /El Prado/.test(addr[0]), addr);
  await shot('search-address');
  await pg.click('#sr-res .sr-row [data-go]'); await pg.waitForTimeout(9000);
  const dir = await pg.evaluate(() => ({ scr: UI2.screen, solo: __V.S.solo, target: __V.S.target && __V.S.target.label, nav: !!__V.S.navInfo, banner: !document.getElementById('sr-nav').hidden, ins: document.getElementById('sr-ins').textContent, sub: document.getElementById('sr-sub').textContent, pan: !document.getElementById('sr-pan').hidden, marks: document.querySelectorAll('#map .sr-mk').length }));
  check('GO starts directions mode: ride view, route, and a turn banner', dir.scr === 'ride' && dir.target && dir.nav && dir.banner && !dir.pan && dir.marks === 0 && /MI|FT/.test(dir.sub), dir);
  const lay = { nav: await box('#sr-nav'), sr: await box('#sr-btn'), prof: await box('.u2-prof') };
  check('banner fits between the search and profile buttons', lay.nav[0] >= lay.sr[0] + lay.sr[2] && lay.nav[0] + lay.nav[2] <= lay.prof[0], lay);
  await shot('search-directions');
  await pg.click('#sr-end'); await pg.waitForTimeout(1200);
  check('END stops directions', (await pg.evaluate(() => !__V.S.target && document.getElementById('sr-nav').hidden)));
  check('no page errors', errs.length === 0, errs);
  await b.close();
  if (results.includes(false)) process.exit(1);
})().catch((e) => { console.log('FATAL', e.message.slice(0, 700)); process.exit(1); });
