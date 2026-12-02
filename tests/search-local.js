// Local-first search (js/search.js address, ranked, placeNamed, roadRef): a search that names no place gives the first
// 15 results within 100 miles, nearest first among equally good matches, with national forests, parks and recreation
// areas, and roads by their number; one that names a ZIP, state, county or city searches there.
// Phone-size touch screen, backend mocked (tests/_phone.js); the place search servers are mocked here.
const H = require('./_phone.js');
const results = []; const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail).slice(0, 600) : '')); };
const ME = { lat: 32.88, lng: -117.23 };   // you, in San Diego
const MI = 1609.344, off = (mi, brg) => { const r = mi * MI / 6371000, b = brg * Math.PI / 180, la = ME.lat * Math.PI / 180, lo = ME.lng * Math.PI / 180, la2 = Math.asin(Math.sin(la) * Math.cos(r) + Math.cos(la) * Math.sin(r) * Math.cos(b)), lo2 = lo + Math.atan2(Math.sin(b) * Math.sin(r) * Math.cos(la), Math.cos(r) - Math.sin(la) * Math.sin(la2)); return [lo2 * 180 / Math.PI, la2 * 180 / Math.PI]; };
const feat = (name, mi, tags, extra) => { const c = off(mi, 70); return { type: 'Feature', geometry: { type: 'Point', coordinates: c }, properties: Object.assign({ name, osm_type: 'N', osm_id: Math.round(mi * 1000) + name.length, osm_key: tags[0], osm_value: tags[1], city: extra && extra.city, state: 'California' }, extra || {}) }; };
(async () => {
  const { b, pg, errs } = await H.open({ h: 844 }); const E = (f, a) => pg.evaluate(f, a);
  const asked = { photon: [], overpass: [] };
  // Photon: "pizza" everywhere, near and far; the area filter (osm_tag) gets the forest and a park
  await pg.route('https://photon.komoot.io/**', (r) => { const u = new URL(r.request().url()), q = u.searchParams.get('q') || '', tags = u.searchParams.getAll('osm_tag'); asked.photon.push({ q, tags, bbox: u.searchParams.get('bbox') });
    let f = [];
    if (/pizza/i.test(q) && !tags.length) for (let i = 0; i < 25; i++) f.push(feat('Pizza Place ' + (i + 1), [1, 3, 5, 8, 12, 20, 30, 45, 60, 75, 90, 95, 99, 110, 140, 200, 300, 2, 4, 6, 7, 9, 11, 13, 15][i], ['amenity', 'restaurant']));
    if (/ramona/i.test(q)) f.push(feat('Ramona', 25, ['place', 'town']), feat('Ramona Pizza', 26, ['amenity', 'restaurant']), feat('Ramona Pizza Far', 130, ['amenity', 'restaurant']));
    if (/forest/i.test(q) && tags.length) f.push(feat('Cleveland National Forest', 35, ['boundary', 'protected_area'], { protect_title: 'National Forest' }), feat('Far National Forest', 400, ['boundary', 'protected_area']));
    if (/lake/i.test(q) && tags.length) f.push(feat('Lake Morena County Park', 55, ['leisure', 'park']));
    r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ type: 'FeatureCollection', features: f }) }); });
  await pg.route('https://nominatim.openstreetmap.org/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '[]' }));
  await pg.route(/overpass/, (r) => { const body = decodeURIComponent((r.request().postData() || '').replace(/^data=/, '')); asked.overpass.push(body);
    let els = [];
    if (/ref/.test(body)) { const w = (mi, ref, name) => { const c = off(mi, 40); return { type: 'way', id: Math.round(mi * 100), center: { lat: c[1], lon: c[0] }, tags: { highway: 'secondary', ref, name } }; }; els = [w(48, 'S 6', 'South Grade Road'), w(50, 'S 6', 'South Grade Road'), w(52, 'S 6', 'South Grade Road')]; }
    r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ elements: els }) }); });
  await pg.waitForTimeout(1500);
  await E((me) => { __V.S.me = { lat: me.lat, lng: me.lng, speed: 0, heading: 0, acc: 5, t: Date.now() }; }, ME);
  const search = async (q) => { await E((q) => { Search.show(true); const i = document.getElementById('sr-q'); i.value = q; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); }, q);
    await pg.waitForFunction(() => !/Searching/.test(document.getElementById('sr-res').textContent) && document.querySelectorAll('#sr-res .sr-row').length > 0, null, { timeout: 20000 }).catch(() => {}); await pg.waitForTimeout(2500);
    return E(() => ({ rows: [...document.querySelectorAll('#sr-res .sr-row')].map((r) => ({ name: r.querySelector('b').textContent, sub: (r.querySelector('small') || {}).textContent || '', mi: parseFloat((r.querySelector('em') || {}).textContent) || 0 })), msg: (document.querySelector('#sr-res .sr-near') || {}).textContent || '' })); };

  const p = await search('pizza');
  check('a search naming no place: at most 15 results, none further than 100 miles', p.rows.length === 15 && p.rows.every((r) => r.mi <= 100), p.rows.map((r) => r.mi));
  check('…the nearest first among equally good matches', p.rows.slice(0, 8).every((r, i, a) => i === 0 || r.mi >= a[i - 1].mi) && p.rows[0].mi <= 1.2, p.rows.map((r) => r.mi));
  const t = await search('pizza, ramona');
  check('naming a place (after a comma) searches there, beyond 100 miles too', t.rows.some((r) => r.name === 'Ramona Pizza Far'), t.rows.map((r) => r.name + ' ' + r.mi));
  const z = await search('pizza 92065');
  check('a ZIP code does the same', z.rows.some((r) => r.mi > 100), z.rows.map((r) => r.mi));
  const f = await search('national forest');
  check('national forests are found, within 100 miles, marked as one', f.rows.some((r) => r.name === 'Cleveland National Forest' && /NATIONAL FOREST/i.test(r.sub)) && !f.rows.some((r) => r.name === 'Far National Forest'), f.rows);
  check('…asked for as areas (protected land, national parks, parks, nature reserves, forests) across 100 miles', asked.photon.some((x) => x.tags.includes('boundary:protected_area') && x.tags.includes('leisure:park') && x.tags.includes('landuse:forest')));
  const l = await search('lake morena');
  check('a county park or recreation area is found by name', l.rows.some((r) => r.name === 'Lake Morena County Park'), l.rows.map((r) => r.name));
  const s6 = await search('S6');
  check('a county road by its number (S6): asked for by its ref, the nearest piece of it listed once', asked.overpass.some((x) => /"ref"~"\^\(CR \|County Road \|County Route \)\?S\[ -\]\?6\$",i/.test(x)) && s6.rows.filter((r) => /South Grade Road \(S 6\)/.test(r.name)).length === 1, s6.rows.map((r) => r.name + ' ' + r.mi));
  const far = await search('Far National Forest');
  check('nothing like it within 100 miles: the closest matches farther away, and it says so', far.rows.some((r) => r.name === 'Far National Forest') && /Nothing like that within 100 miles/.test(far.msg), far);
  const bad = errs.filter((x) => !/maplibre|Failed to fetch|^CE Error$/.test(x));
  check('no page errors (map tiles aside)', bad.length === 0, bad); await b.close();
  const ok = results.filter(Boolean).length; console.log(ok + '/' + results.length + ' passed'); process.exit(ok === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
