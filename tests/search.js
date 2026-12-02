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
  const hosts = [];
  let opDown = false;
  await ctx.route(/https:\/\/overpass(-api\.de|\.private\.coffee|\.kumi\.systems)\//, (r) => {
    const q = decodeURIComponent(r.request().postData() || ''), host = new URL(r.request().url()).hostname; asked.push(q); hosts.push(host);
    if (opDown) return r.fulfill({ status: 504, body: 'gateway timeout' });
    if (/taco/.test(q) && host === 'overpass-api.de') return r.fulfill({ status: 429, body: 'rate_limited' });   // main server busy: the app must move on to a mirror
    let els = [];
    if (/amenity=fuel/.test(q)) els = [Object.assign(el(1, 32.7180, -117.1600, { amenity: 'fuel', name: 'Shell', 'addr:street': 'Broadway', 'addr:housenumber': '100', opening_hours: '24/7', 'fuel:octane_87': 'yes', 'fuel:octane_91': 'yes', 'fuel:diesel': 'yes' }), { timestamp: new Date(Date.now() - 20 * 864e5).toISOString() }), el(2, 32.7250, -117.1500, { amenity: 'fuel', brand: 'Chevron' }), Object.assign(el(3, 32.7100, -117.1700, { amenity: 'fuel', name: 'Arco', opening_hours: 'Mo-Su 00:00-00:01' }), { timestamp: '2024-01-15T00:00:00Z' }), el(9, 32.7170, -117.1610, { amenity: 'fuel', name: 'Old Pump', disused: 'yes' })];
    else if (/taco/.test(q)) els = [el(7, 32.7170, -117.1620, { amenity: 'fast_food', cuisine: 'mexican', name: 'Tacos El Gordo' })];
    else if (/\["name"~/.test(q)) els = /"(elem|elementary|veter)"/.test(q) ? [el(9, 32.7230, -117.1500, { amenity: 'school', name: 'Veterans Elementary School' })] : [];   // typed search: names containing every word
    else els = [el(4, 32.7165, -117.1605, { amenity: 'cafe', name: 'Bean Bar' }), el(5, 32.7200, -117.1650, { amenity: 'restaurant', name: 'The Diner', cuisine: 'american' }), el(6, 32.7140, -117.1580, { shop: 'motorcycle', name: 'Moto Works' })].filter((e) => (/cafe/.test(q) || e.tags.amenity !== 'cafe'));
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ elements: els }) });
  });
  await ctx.route('https://photon.komoot.io/**', (r) => { const u = new URL(r.request().url()), q = u.searchParams.get('q') || ''; photonQ.push(u.search);
    if (/\/reverse/.test(u.pathname)) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ features: [{ properties: { countrycode: 'US' } }] }) });
    if (u.searchParams.get('osm_tag') === 'amenity:fuel') { brandQ.push(q); const F = { Chevron: [{ t: 'N', id: 2, lat: 32.7250, lng: -117.1500 }], Mobil: [{ t: 'N', id: 30, lat: 32.7400, lng: -117.1300, street: 'University Avenue' }] }[q] || [];
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ features: F.map((s) => ({ geometry: { coordinates: [s.lng, s.lat] }, properties: { name: q, osm_type: s.t, osm_id: s.id, street: s.street } })) }) }); }
    if (/fallback/i.test(q)) return r.fulfill({ status: 500, body: 'down' });
    // a school named just "Elementary" on the other side of the country: the one near you must still come first
    if (/^elementary(, ?nc)?$/i.test(q)) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ features: [{ geometry: { coordinates: [-81.87, 36.16] }, properties: { name: 'Elementary', city: 'Banner Elk', state: 'North Carolina', osm_key: 'amenity', osm_value: 'school', osm_type: 'N', osm_id: 77 } }] }) });
    if (/taco|elem|school|veteran/i.test(q)) return r.fulfill({ status: 200, contentType: 'application/json', body: '{"features":[]}' });
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ features: [{ geometry: { coordinates: [-117.1490, 32.7353] }, properties: { name: 'Balboa Park', street: 'El Prado', housenumber: '1549', city: 'San Diego', state: 'California', osm_key: 'leisure', osm_value: 'park' } }, { geometry: { coordinates: [-118.25, 34.05] }, properties: { name: 'Balboa Boulevard', city: 'Los Angeles', state: 'California' } }] }) }); });
  const photonQ = [], brandQ = [], nomQ = [];
  await ctx.route('https://nominatim.openstreetmap.org/**', (r) => (nomQ.push(r.request().url()), /amenity=fuel/.test(r.request().url())) ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([
    { osm_type: 'node', osm_id: 1, lat: '32.7180', lon: '-117.1600', name: 'Shell', category: 'amenity', type: 'fuel', address: { road: 'Broadway', house_number: '100' }, extratags: { brand: 'Shell' } },
    { osm_type: 'way', osm_id: 20, lat: '32.7300', lon: '-117.1400', name: 'Valero', category: 'amenity', type: 'fuel', address: { road: 'Market Street' }, extratags: { opening_hours: '24/7', 'fuel:diesel': 'yes' } }]) }) : r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(/search/.test(r.request().url()) ? /amenity=cafe/.test(r.request().url()) ? [{ osm_type: 'node', osm_id: 41, lat: '32.7166', lon: '-117.1630', name: 'Nom Cafe', category: 'amenity', type: 'cafe', address: { road: 'C Street' } }] : /amenity=/.test(r.request().url()) ? [] : /[?&]q=(school|elementary)/i.test(r.request().url()) ? [{ osm_type: 'node', osm_id: 9, lat: '32.7230', lon: '-117.1500', name: 'Veterans Elementary School', category: 'amenity', type: 'school', address: { road: 'Veterans Way', city: 'San Diego', state: 'California' } }] : !/prado|balboa|fallback/i.test(decodeURIComponent(r.request().url())) ? [] : [{ lat: '32.7353', lon: '-117.1490', display_name: '1549 El Prado, Balboa Park, San Diego, California, 92101, United States', name: 'Balboa Park', address: { house_number: '1549', road: 'El Prado', city: 'San Diego', state: 'California' } }] : { display_name: 'El Prado, San Diego', address: { road: 'El Prado', city: 'San Diego' } }) }));
  await ctx.route('https://router.project-osrm.org/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ code: 'Ok', routes: [{ distance: 2600, duration: 420, geometry: { type: 'LineString', coordinates: [[-117.1611, 32.7157], [-117.1611, 32.7300], [-117.1490, 32.7353]] }, legs: [{ steps: [{ distance: 1590, duration: 200, name: '6th Avenue', maneuver: { type: 'depart', modifier: '', location: [-117.1611, 32.7157] }, geometry: { type: 'LineString', coordinates: [[-117.1611, 32.7157], [-117.1611, 32.7300]] } }, { distance: 1010, duration: 220, name: 'El Prado', maneuver: { type: 'turn', modifier: 'right', location: [-117.1611, 32.7300] }, geometry: { type: 'LineString', coordinates: [[-117.1611, 32.7300], [-117.1490, 32.7353]] } }, { distance: 0, duration: 0, name: 'El Prado', maneuver: { type: 'arrive', modifier: '', location: [-117.1490, 32.7353] }, geometry: { type: 'LineString', coordinates: [[-117.1490, 32.7353]] } }] }] }] }) }));
  await pg.goto('http://localhost:8080/'); await pg.waitForTimeout(3500);
  check('search button hidden on the log-in screen', (await box('#sr-btn'))[4] === 'NONE');
  await pg.evaluate(() => __V.go('home')); await pg.waitForTimeout(6500);
  const top = { sr: await box('#sr-btn'), prof: await box('.u2-prof'), info: await pg.evaluate(() => { const e = document.querySelector('.maplibregl-ctrl-attrib'); return !!e && getComputedStyle(e).display !== 'none'; }), credit: await pg.evaluate(() => document.getElementById('u2-credit').textContent) };
  check('magnifying glass top-left, profile picture not on the map (it is in the menu), info icon gone, map credit kept as small text', top.sr[0] === 12 && top.sr[1] === 12 && top.prof[4] === 'NONE' && !top.info && /OpenStreetMap/.test(top.credit), top);
  check('app starts on the WHITE 3D map look', (await pg.evaluate(() => __V.S.hudTheme)) === 'clay');
  await shot('search-home');
  const seq = [];
  for (let i = 0; i < 3; i++) { await pg.click('#rl-ov'); await pg.waitForTimeout(500); seq.push(await pg.evaluate(() => MapView.view + ':' + __V.S.hudTheme)); }
  const menuOpen = await pg.evaluate(() => { const o = document.getElementById('ovsheet'); return !!o && !o.hidden && o.getBoundingClientRect().height > 0; });
  check('the map button steps SATELLITE / 3D / SIMPLE and back, keeping the white look, without opening a menu (tests/mapview.js has the rest)', seq.join() === 'simple:clay,sat:clay,3d:clay' && !menuOpen, { seq, menuOpen });
  await pg.waitForTimeout(800);
  check('the map itself still has the white look', (await pg.evaluate(() => __V.S.map.hud())) === 'clay');

  await pg.click('#sr-btn'); await pg.waitForTimeout(500);
  const pan = { box: await box('#sr-pan'), focus: await pg.evaluate(() => document.activeElement && document.activeElement.id), chips: await pg.evaluate(() => Array.from(document.querySelectorAll('#sr-pan .sr-chips button')).map((b) => b.textContent.trim())) };
  check('magnifying glass opens a search box at the top with GAS / POI / CUSTOM', pan.box[4] === 'ok' && pan.box[1] <= 12 && pan.focus === 'sr-q' && pan.chips.join() === 'GAS,POI,CUSTOM,LAYERS,PICKS', pan);   // (PICKS: Riders Pick, js/picks.js)
  await shot('search-open');
  await pg.click('#sr-pan [data-k=gas]'); await pg.waitForTimeout(1800);
  const gas = await pg.evaluate(() => ({ rows: Array.from(document.querySelectorAll('#sr-res .sr-row b')).map((b) => b.textContent), dist: Array.from(document.querySelectorAll('#sr-res .sr-row em')).map((b) => b.textContent), marks: document.querySelectorAll('#map .sr-mk').length }));
  check('GAS lists stations nearest first from all three sources, each station once, and drops markers on the map (a disused station is left out)', gas.rows.join() === 'Shell,Arco,Chevron,Valero,Mobil' && gas.marks === 5 && gas.dist.every((d) => /FT|MI/.test(d)), gas);
  check('GAS searches the 10 most common station brands of the country (US here: Shell, Chevron, Arco, 76…) and every fuel station near me', ['Shell', 'Chevron', 'Arco', '76', 'Mobil', 'Valero'].every((b) => brandQ.includes(b)) && new Set(brandQ).size === 10 && nomQ.some((u) => /amenity=fuel/.test(u) && /bounded=1/.test(u)), { brandQ, nom: nomQ.length });
  const rich = await pg.evaluate(() => ({ tags: Array.from(document.querySelectorAll('#sr-res .sr-row')).map((r) => Array.from(r.querySelectorAll('.sr-tags u')).map((u) => u.textContent)), dir: document.querySelector('#sr-res .sr-row em s').textContent, src: document.querySelector('#sr-res .sr-src').textContent, q: Search.source }));
  check('each station shows open or closed, fuel grades, how recently the data was updated, and the direction', JSON.stringify(rich.tags[0]) === JSON.stringify(['OPEN NOW', 'REGULAR · PREMIUM · DIESEL', 'UPDATED 20 D AGO']) && rich.tags[1].includes('CLOSED NOW') && /UPDATED \d+ YR AGO/.test(rich.tags[1].join()) && rich.tags[2].length === 0 && /^(N|NE|E|SE|S|SW|W|NW)$/.test(rich.dir) && /OpenStreetMap contributors · via .*overpass-api\.de/.test(rich.src) && /photon/.test(rich.src) && /nominatim/.test(rich.src), rich);
  // the all-stations query to Overpass is down (as it often is): GAS still answers, from the brand search and Nominatim
  opDown = true; await pg.evaluate(() => Search.gasCache.clear()); await pg.click('#sr-pan [data-k=gas]'); await pg.waitForTimeout(150); const g0 = Date.now(); await pg.click('#sr-pan [data-k=gas]');
  await pg.waitForFunction(() => document.querySelectorAll('#sr-res .sr-row').length >= 4, null, { timeout: 8000 }).catch(() => {}); const gms = Date.now() - g0;
  const down = await pg.evaluate(() => Array.from(document.querySelectorAll('#sr-res .sr-row b')).map((b) => b.textContent));
  check('with the Overpass servers down, GAS still lists stations within a few seconds (Shell, Chevron, Valero, Mobil)', down.join() === 'Shell,Chevron,Valero,Mobil' && gms < 4000, { down, gms });
  opDown = false; await pg.evaluate(() => Search.gasCache.clear()); await pg.click('#sr-pan [data-k=gas]'); await pg.waitForTimeout(150); await pg.click('#sr-pan [data-k=gas]'); await pg.waitForTimeout(1800);
  check('the place lookup asks for last-edit dates and searches around the GPS position', /out meta center/.test(asked[asked.length - 1]) && /around:8000,32\.71570,-117\.16110/.test(asked[asked.length - 1]));
  await shot('search-gas');
  await pg.click('#sr-res .sr-row:nth-child(2)'); await pg.waitForTimeout(900);
  check('tapping a place highlights it on the map', (await pg.evaluate(() => [document.querySelectorAll('#sr-res .sr-row.on').length, document.querySelectorAll('#map .sr-mk.on').length])).join() === '1,1');
  await pg.click('#sr-pan [data-k=poi]'); await pg.waitForTimeout(1800);
  const poi = await pg.evaluate(() => ({ rows: Array.from(document.querySelectorAll('#sr-res .sr-row b')).map((b) => b.textContent), kinds: Array.from(document.querySelectorAll('#sr-kinds button.on')).map((b) => b.dataset.kind), marks: document.querySelectorAll('#map .sr-mk').length }));
  check('POI shows nearby places with kind filters, from Overpass and Nominatim together', poi.rows.join() === 'Bean Bar,Nom Cafe,Moto Works,The Diner' && poi.marks === 4 && poi.kinds.includes('coffee'), poi);
  await pg.click('#sr-kinds [data-kind=coffee]'); await pg.waitForTimeout(1800);
  check('turning a kind off refreshes the list', (await pg.evaluate(() => document.querySelectorAll('#sr-res .sr-row').length)) === 2);
  await pg.click('#sr-kinds [data-kind=coffee]'); await pg.waitForTimeout(800);
  await shot('search-poi');
  await pg.click('#sr-pan [data-k=custom]'); await pg.waitForTimeout(400);
  await pg.fill('#sr-q', 'tacos'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(1800);
  const cus = await pg.evaluate(() => Array.from(document.querySelectorAll('#sr-res .sr-row b')).map((b) => b.textContent));
  check('CUSTOM finds whatever is typed, nearby', cus.join() === 'Tacos El Gordo' && /name~"taco"/.test(asked[asked.length - 1]), { cus, q: asked[asked.length - 1].slice(0, 90) });
  check('when the main place server is busy the search moves on to a mirror', hosts.slice(-2).join() === 'overpass-api.de,overpass.private.coffee' && (await pg.evaluate(() => Search.source)) === 'overpass.private.coffee', hosts.slice(-2));
  await shot('search-custom');
  { // a bit of map with no pin on it (the pin can land anywhere on the shorter map, js/ui2.js)
    const pt = await pg.evaluate(() => { const pins = [...document.querySelectorAll('#map .sr-mk')].map((e) => e.getBoundingClientRect()), m = document.getElementById('map').getBoundingClientRect();
      for (const y of [m.bottom - 80, m.bottom - 140, 420, 360]) for (const x of [60, 195, 120]) if (!pins.some((r) => x > r.left - 20 && x < r.right + 20 && y > r.top - 20 && y < r.bottom + 20)) return [x, y]; return [60, m.bottom - 80]; });
    await pg.mouse.click(pt[0], pt[1]); await pg.waitForTimeout(400); }
  check('tapping the map closes the panel but keeps the markers', (await box('#sr-pan'))[4] === 'NONE' && (await pg.evaluate(() => document.querySelectorAll('#map .sr-mk').length)) === 1);

  await pg.click('#sr-btn'); await pg.waitForTimeout(300); await pg.click('#sr-pan [data-k=custom]'); await pg.waitForTimeout(300);
  await pg.fill('#sr-q', '1549 El Prado San Diego'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(1800);
  const addr = await pg.evaluate(() => Array.from(document.querySelectorAll('#sr-res .sr-row')).map((r) => r.innerText.replace(/\s+/g, ' ')));
  check('typed search uses the open geocoder biased to my GPS position, nearest result first', addr.length === 2 && /Balboa Park PARK · 1549 El Prado, San Diego/.test(addr[0]) && /lat=32\.71570&lon=-117\.16110/.test(photonQ[photonQ.length - 1]), { addr, q: photonQ[photonQ.length - 1] });
  await pg.fill('#sr-q', 'fallback el prado'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(1800);
  check('if that geocoder is down the search falls back to the old one', (await pg.evaluate(() => Array.from(document.querySelectorAll('#sr-res .sr-row b')).map((b) => b.textContent))).length === 1);
  // ---- coordinates typed into search ----
  await pg.fill('#sr-q', '32.7353, -117.1490'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(1500);
  const co = await pg.evaluate(() => ({ rows: Array.from(document.querySelectorAll('#sr-res .sr-row')).map((r) => r.querySelector('b').textContent + ' | ' + r.querySelector('small').textContent), it: Search.items[0] && [Search.items[0].lat, Search.items[0].lng], pins: document.querySelectorAll('#map .sr-mk').length }));
  check('typing coordinates gives that exact point, with GO', co.rows.length === 1 && /32\.73530, -117\.14900/.test(co.rows[0]) && co.it.join() === '32.7353,-117.149' && co.pins === 1, co);
  check('other ways of writing a point are read too (longitude first, N/W letters, degrees-minutes-seconds, a maps link); an address is not mistaken for one', await pg.evaluate(() => ['-117.1490, 32.7353', '32.7353 N 117.1490 W', `32°44'07.1"N 117°08'56.4"W`, 'https://www.google.com/maps/@32.7353,-117.1490,15z'].every((t) => { const c = Search.parseCoords(t); return c && Math.abs(c.lat - 32.7353) < 1e-3 && Math.abs(c.lng + 117.149) < 1e-3; }) && !Search.parseCoords('2231 Ironwood Circle 92154, San Diego, Ca') && !Search.parseCoords('92154')));
  // ---- a street address the map does not have: the US address service finds it ----
  await pg.route('**/api/geocode**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(/ironwood/i.test(r.request().url()) ? [{ name: '2231 Ironwood Cir', sub: 'San Diego, CA, 92154', lat: 32.5712, lng: -117.0401 }] : []) }));
  await pg.fill('#sr-q', '2231 Ironwood Circle 92154, San Diego, Ca'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(2500);
  const ad = await pg.evaluate(() => ({ first: Search.items[0] && [Search.items[0].name, Search.items[0].sub, Search.items[0].exact], note: !!document.querySelector('#sr-res .sr-near') }));
  check('a street address is also asked of the US address service, and its exact match comes first', ad.first && ad.first[0] === '2231 Ironwood Cir' && /San Diego, CA, 92154/.test(ad.first[1]) && ad.first[2] === true && !ad.note, ad);
  await pg.fill('#sr-q', '99 Nowhere Lane 92154'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(2500);
  check('an address nobody has exactly says so above the closest matches', await pg.evaluate(() => { const n = document.querySelector('#sr-res .sr-near'); return !!n && /exact address isn’t on the map/.test(n.textContent); }) || (await pg.evaluate(() => /No places found/.test(document.getElementById('sr-res').textContent))));
  // ---- keywords: a word anywhere in the name, part of a word, or the kind of place ----
  const rows = () => pg.evaluate(() => Array.from(document.querySelectorAll('#sr-res .sr-row')).map((r) => r.querySelector('b').textContent + ' | ' + r.querySelector('small').textContent));
  await pg.fill('#sr-q', 'elementary'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(2500);
  let kw = await rows();
  check('ELEMENTARY lists Veterans Elementary School (the word is not at the start); a school named “Elementary” 2,000 miles away is left out (no place named: within 100 miles only, v154)', /^Veterans Elementary School \| SCHOOL/.test(kw[0]) && kw.length === 1, kw);
  await pg.fill('#sr-q', 'school'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(2500); kw = await rows();
  check('SCHOOL lists it too (the kind of place)', kw.length === 1 && /^Veterans Elementary School/.test(kw[0]) && nomQ.some((u) => /[?&]q=school/.test(u) && /bounded=1/.test(u)), kw);
  await pg.fill('#sr-q', 'elem'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(2500); kw = await rows();
  check('part of a word works: ELEM finds it (every nearby place whose name contains it)', kw.length === 1 && /^Veterans Elementary School/.test(kw[0]) && /\["name"~"elem",i\]\(around:25000/.test(asked[asked.length - 1]), { kw, q: asked[asked.length - 1].slice(0, 120) });
  // ---- map view ----
  await pg.fill('#sr-q', 'elementary'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(2500);
  const mv = await pg.evaluate(() => ({ bar: document.querySelector('#sr-res .sr-vbar').innerText.replace(/\s+/g, ' '), pins: document.querySelectorAll('#map .sr-mk').length, rows: document.querySelectorAll('#sr-res .sr-row').length,
    clear: document.getElementById('sr-pan').getBoundingClientRect().bottom < innerHeight * 0.62, pinBelow: Array.from(document.querySelectorAll('#map .sr-mk')).some((m) => m.getBoundingClientRect().top > document.getElementById('sr-pan').getBoundingClientRect().bottom) }));
  check('a list of results puts every one on the map as a pin, and the map shows them below the list', mv.pins === mv.rows && mv.rows === 1 && /^1 PLACE 🗺 MAP$/.test(mv.bar) && mv.clear && mv.pinBelow, mv);
  await pg.click('#sr-view'); await pg.waitForTimeout(500);
  const fold = await pg.evaluate(() => ({ bar: document.querySelector('#sr-res .sr-vbar').innerText.replace(/\s+/g, ' '), shown: Array.from(document.querySelectorAll('#sr-res .sr-row')).filter((r) => r.offsetHeight).length, h: Math.round(document.getElementById('sr-pan').getBoundingClientRect().height) }));
  check('MAP folds the list away so the whole map shows', fold.shown === 0 && /1 PLACE · TAP A PIN ☰ LIST/.test(fold.bar) && fold.h < 220, fold);
  await pg.evaluate(() => document.querySelectorAll('#map .sr-mk')[0].click()); await pg.waitForTimeout(600);
  const one = await pg.evaluate(() => Array.from(document.querySelectorAll('#sr-res .sr-row')).filter((r) => r.offsetHeight).map((r) => r.querySelector('b').textContent + (r.querySelector('[data-go]') ? ' +GO' : '')));
  check('tapping a pin shows just that place, with GO', one.join() === 'Veterans Elementary School +GO', one);
  await pg.click('#sr-view'); await pg.waitForTimeout(400);
  check('LIST brings the list back', (await pg.evaluate(() => Array.from(document.querySelectorAll('#sr-res .sr-row')).filter((r) => r.offsetHeight).length)) === 1);
  // naming the state searches there: the school called "Elementary" in North Carolina is found
  await pg.fill('#sr-q', 'elementary, NC'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(2500); kw = await rows();
  check('naming a state (", NC") searches there, past 100 miles', kw.some((x) => /^Elementary \| SCHOOL · Banner Elk/.test(x)), kw);
  await pg.evaluate(() => { const r = [...document.querySelectorAll('#sr-res .sr-row')].find((x) => x.querySelector('b').textContent === 'Elementary'); if (r) r.click(); }); await pg.waitForTimeout(700);
  check('tapping a typed-search result shows it on the map (GO starts directions)', await pg.evaluate(() => document.querySelector('#sr-res .sr-row.on b').textContent === 'Elementary' && document.querySelector('#map .sr-mk.on') && document.getElementById('sr-sum').hidden && !__V.S.target));
  // ---- places near you with the main place server down: the other sources answer ----
  opDown = true; await pg.click('#sr-x'); await pg.waitForTimeout(300); await pg.click('#sr-pan [data-k=poi]'); await pg.waitForTimeout(2500);
  const kinds = await pg.evaluate(() => Array.from(document.querySelectorAll('#sr-kinds button.on')).map((b) => b.dataset.kind));
  const cafes = await rows(); opDown = false;
  check('with Overpass down, POI still lists places from the other sources', cafes.some((r) => /^Nom Cafe \| CAFE/.test(r)) && nomQ.some((u) => /amenity=cafe/.test(u)), { kinds, cafes });
  await pg.click('#sr-pan [data-k=poi]'); await pg.waitForTimeout(300);
  await pg.fill('#sr-q', ''); await pg.type('#sr-q', 'balboa', { delay: 40 }); await pg.waitForTimeout(1800);
  check('results appear as you type, without pressing search (Balboa Park; Balboa Boulevard in Los Angeles, 112 miles off, is left out: v154)', (await pg.evaluate(() => [...document.querySelectorAll('#sr-res .sr-row b')].map((b) => b.textContent).join())) === 'Balboa Park');
  await shot('search-address');
  await pg.click('#sr-res .sr-row [data-go]'); await pg.waitForTimeout(2500);
  const sm = await pg.evaluate(() => ({ shown: !document.getElementById('sr-sum').hidden, name: document.getElementById('sm-name').textContent, time: document.getElementById('sm-time').textContent, dist: document.getElementById('sm-dist').textContent, via: document.getElementById('sm-via').textContent, startBg: getComputedStyle(document.getElementById('sm-start')).backgroundColor, started: !!__V.S.target, scr: UI2.screen, route: __V.S.map.map.getSource('route')._data && JSON.stringify(__V.S.map.map.getSource('route')._data).length > 80 }));
  check('GO shows a summary first: time, distance, arrival, main road, route on the map; nothing has started', sm.shown && sm.name === 'Balboa Park' && sm.time === '7 MIN' && /1\.6 MI · ARRIVE \d+:\d\d/.test(sm.dist) && /Via/.test(sm.via) && !sm.started && sm.scr === 'home' && sm.route, sm);
  check('START button is the signature lime green', sm.startBg === 'rgb(182, 214, 74)', sm.startBg);
  await shot('search-summary');
  await pg.click('#sm-cancel'); await pg.waitForTimeout(700);
  check('CANCEL closes the summary and starts nothing', await pg.evaluate(() => document.getElementById('sr-sum').hidden && !__V.S.target && UI2.screen === 'home'));
  await pg.click('#sr-btn'); await pg.waitForTimeout(300); await pg.fill('#sr-q', '1549 El Prado San Diego'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(1500);
  await pg.click('#sr-res .sr-row [data-go]'); await pg.waitForTimeout(2000);
  await pg.click('#sm-start'); await pg.waitForTimeout(8000);
  const dir = await pg.evaluate(() => { const cs = (q) => getComputedStyle(document.querySelector(q)); return { scr: UI2.screen, solo: __V.S.solo, target: __V.S.target && __V.S.target.label, nav: !!__V.S.navInfo, banner: !document.getElementById('sr-nav').hidden, dist: document.getElementById('sr-dist').textContent, ins: document.getElementById('sr-ins').textContent, then: document.getElementById('sr-then').textContent, head: [document.getElementById('u2-t').textContent, document.getElementById('u2-s').textContent], oldEta: !!document.getElementById('sr-eta'), bg: cs('#sr-nav').backgroundColor, insSize: parseFloat(cs('#sr-ins').fontSize), distSize: parseFloat(cs('#sr-dist').fontSize), sum: !document.getElementById('sr-sum').hidden }; });
  check('START begins directions: ride view with the route and turn banner', dir.scr === 'ride' && dir.target === 'Balboa Park' && dir.nav && dir.banner && !dir.sum, dir);
  check('turn banner is the signature lime with dark large text and the follow-up instruction below', dir.bg === 'rgb(182, 214, 74)' && dir.insSize >= 22 && dir.distSize >= 33 && /MI|FT/.test(dir.dist) && /EL PRADO/.test(dir.ins) && /^THEN .*ARRIVE/.test(dir.then), [dir.dist, dir.ins, dir.then, dir.insSize, dir.distSize]);
  const lay = { nav: await box('#sr-nav'), sr: await box('#sr-btn'), prof: await box('.u2-prof'), stop: await box('#sr-stop'), rail: await box('#rail'), sheet: await box('#sheet') };
  check('layout: banner across the top, round buttons below it, and the stop button is a round ✕ inside the banner at its top right', lay.nav[2] > 360 && lay.sr[1] >= lay.nav[1] + lay.nav[3] && lay.prof[4] === 'NONE' && lay.stop[4] === 'ok' && lay.stop[2] === lay.stop[3] && lay.stop[0] + lay.stop[2] <= lay.nav[0] + lay.nav[2] && lay.stop[0] > lay.nav[0] + lay.nav[2] - 70 && lay.stop[1] >= lay.nav[1] && lay.stop[1] + lay.stop[3] <= lay.nav[1] + lay.nav[3] && !(await pg.evaluate(() => !!document.getElementById('sr-trip'))), lay);
  check('time left shows in the header where the ride name was, with distance and arrival time under it', /^\d+ MIN$/.test(dir.head[0]) && /(MI|FT) · \d+:\d\d/.test(dir.head[1]) && !dir.oldEta, dir.head);
  await shot('search-directions');
  await pg.evaluate(() => { __V.setHudTheme('clay'); __V.S.cam = 'chase'; __V.S.camFree = false; __V.applyCam(true); }); await pg.waitForTimeout(3500);
  const clay = await pg.evaluate(() => { const m = __V.S.map.map; return [m.getPaintProperty('bg', 'background-color'), m.getPaintProperty('route-line', 'line-color'), [].concat(m.getPaintProperty('route-line', 'line-width')).pop(), m.getPaintProperty('route-line', 'line-dasharray') || null, m.getPaintProperty('buildings-3d', 'fill-extrusion-color')]; });
  check('WHITE 3D look: gray ground, white 3D buildings, solid thick lime route', clay.join() === '#c8c8c6,#b6d64a,24,,#fbfbfa', clay);
  await shot('look-clay');
  await pg.click('#sr-stop'); await pg.waitForTimeout(1500);
  check('the ✕ ends directions and the banner and buttons go back', await pg.evaluate(() => !__V.S.target && document.getElementById('sr-nav').hidden && !window.Search.eta && !document.querySelector('#u2-sos') && Math.round(document.querySelector('#sr-btn').getBoundingClientRect().top) === 12));
  // ---- the map overlay NEARBY PLACES: with the main place server down, the other sources fill it; with every source
  // down it says so once (not on every redraw) and keeps trying ----
  const toasts = []; await pg.exposeFunction('__toastSeen', (t) => toasts.push(t)).catch(() => {});
  await pg.evaluate(() => { const t = document.getElementById('toast'); new MutationObserver(() => { if (!t.hidden) window.__toastSeen(t.textContent); }).observe(t, { childList: true, attributes: true, characterData: true, subtree: true }); });
  opDown = true; await pg.evaluate(() => { const O = __V.OV; O.poi = true; O.types = { fuel: true, food: false, market: false, coffee: true, moto: false }; __V.saveOV(); }); await pg.waitForTimeout(4000);
  const ovp = await pg.evaluate(() => Array.from(document.querySelectorAll('#map .poi')).map((d) => d.textContent + ' ' + d.title));
  check('NEARBY PLACES on the map: with Overpass down the places still show (from Nominatim), and no “could not load”', ovp.includes('⛽ Shell') && ovp.includes('☕ Nom Cafe') && !toasts.some((t) => /could not load|slow to load/i.test(t)) && toasts.some((t) => /places within \d+ mi/.test(t)), { ovp, toasts });
  await pg.route('https://nominatim.openstreetmap.org/**', (r) => r.fulfill({ status: 503, body: 'busy' })); await pg.route('https://photon.komoot.io/**', (r) => r.fulfill({ status: 503, body: 'busy' }));
  toasts.length = 0;
  for (let i = 0; i < 4; i++) { await pg.evaluate((i) => { __V.S.poiKey = null; __V.S.poiBusy = false; __V.OV.types.food = i % 2 === 0; __V.saveOV(); }, i); await pg.waitForTimeout(1500); }
  const said = toasts.filter((t) => /nearby places|could not load/i.test(t));
  check('…with every source down it says once that they are slow (kept trying, never repeated), and keeps what was shown', said.length === 1 && /Nearby places are slow to load\. Trying again in a minute\./.test(said[0]) && (await pg.evaluate(() => document.querySelectorAll('#map .poi').length)) >= 2, { said });
  opDown = false; await pg.evaluate(() => { __V.OV.poi = false; __V.saveOV(); });
  check('no page errors', errs.length === 0, errs);
  await b.close();
  if (results.includes(false)) process.exit(1);
})().catch((e) => { console.log('FATAL', e.message.slice(0, 700)); process.exit(1); });
