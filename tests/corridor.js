// MAP ALONG MY ROUTE (js/corridor.js, Settings): saves the strip of map along a route into the same store the area
// download uses, so SAVED AREAS lists and deletes it. Phone-size touch screen, backend and the map server mocked.
const H = require('./_phone.js'); const C = require('../js/route-core.js');
const results = []; const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail).slice(0, 500) : '')); };
const A = [-116.97, 32.64]; const ROUTE = []; for (let i = 0; i <= 200; i++) { const p = C.destination(A, 60, 48280 * i / 200); ROUTE.push([+p[0].toFixed(5), +p[1].toFixed(5)]); }   // 30 miles
const GPX = C.toGPX('Canyon Run', ROUTE), WANT = C.tilesForCorridor(ROUTE, { maxZoom: 14, buffer: 1 });
(async () => {
  const { b, pg, errs } = await H.open({ h: 844 }); const E = (f, a) => pg.evaluate(f, a);
  const seen = { tiles: 0, planet: 0, fail: 0 };
  await pg.route('https://tiles.openfreemap.org/**', (r) => { const u = r.request().url(), h = { 'access-control-allow-origin': '*' };
    if (/\/planet$/.test(u)) { seen.planet++; return r.fulfill({ status: 200, contentType: 'application/json', headers: h, body: JSON.stringify({ tiles: ['https://tiles.openfreemap.org/planet/20261118_001001_pt/{z}/{x}/{y}.pbf'] }) }); }
    if (/\/\d+\/\d+\/\d+\.pbf$/.test(u)) { seen.tiles++; if (seen.fail > 0) { seen.fail--; return r.fulfill({ status: 503, headers: h, body: '' }); } return r.fulfill({ status: 200, contentType: 'application/x-protobuf', headers: h, body: Buffer.alloc(1000, 7) }); }
    r.fulfill({ status: 200, headers: h, body: '' }); });
  await pg.waitForTimeout(1500);
  const toastNow = () => E(() => (document.getElementById('toast') || {}).textContent || '');
  const store = () => E(async () => { const db = await new Promise((res) => { const r = indexedDB.open('vici-tiles', 1); r.onupgradeneeded = () => { r.result.createObjectStore('tiles'); r.result.createObjectStore('areas', { keyPath: 'id' }); }; r.onsuccess = () => res(r.result); }); const q = (r) => new Promise((res) => { r.onsuccess = () => res(r.result); }); const keys = await q(db.transaction('tiles').objectStore('tiles').getAllKeys()); return { n: keys.length, keys, areas: await OfflineMap.Areas.list() }; });

  check('Settings has MAP ALONG MY ROUTE', await E(() => !!window.Corridor && !!document.getElementById('st-corr-go')));
  await E(() => { localStorage.removeItem('ofm'); document.getElementById('st-corr-go').click(); }); await pg.waitForTimeout(300);
  check('with no route and no imported track it says so', /No route yet/.test(await toastNow()), await toastNow());

  await E((g) => window.Gpx.importText(g, 'canyon.gpx'), GPX);
  const plan = await E(() => { const r = Corridor.route(), p = Corridor.plan(r.coords); return { name: r.name, tiles: p.tiles, mb: p.mb, mi: p.meters / 1609.344 }; });
  const square = await E(() => OfflineMap.Areas.estimate(32.7, -116.7, 25));
  check('the strip for a 30 mile route is a fraction of the 25 mile square that would cover it (' + plan.tiles + ' tiles, about ' + plan.mb + ' MB, against ' + square.tiles + ' tiles, about ' + square.mb + ' MB)', plan.name === 'Canyon Run' && plan.tiles === WANT.length && plan.tiles * 5 < square.tiles && Math.abs(plan.mi - 30) < 0.5, { plan, square });

  let asked = ''; pg.removeAllListeners('dialog'); pg.on('dialog', (d) => { asked = d.message(); d.accept(); });
  seen.fail = 2;   // two tiles fail once: they are tried again
  await E(() => document.getElementById('st-corr-go').click());
  await pg.waitForFunction(() => window.Corridor && !Corridor.busy && /Saved:/.test((document.getElementById('toast') || {}).textContent || ''), null, { timeout: 60000 }).catch(() => {});
  const s1 = await store(), t1 = await toastNow();
  check('it asks first, with the size: "Save the map along “Canyon Run” (30 mi)? About N MB. Use Wi-Fi."', /^Save the map along “Canyon Run” \(30(\.0)? mi\)\?\n\nAbout \d+ MB\. Use Wi-Fi\.$/.test(asked), asked);
  check('every tile of the strip is saved in the map’s own store, under the keys the map reads (a failed tile is tried again)', s1.n === WANT.length && WANT.every((k) => s1.keys.includes('o/' + k)) && seen.tiles === WANT.length + 2 && seen.planet === 1, { saved: s1.n, want: WANT.length, fetched: seen.tiles });
  const ar = s1.areas[0];
  check('it is listed with the saved areas (name, size, date) and the rider is told', s1.areas.length === 1 && ar.kind === 'corridor' && /^Canyon Run · 30(\.0)? mi route$/.test(ar.name) && ar.tiles === WANT.length && ar.bytes === WANT.length * 1000 && ar.maxz === 14 && /^Saved: Canyon Run/.test(t1), { ar, t1 });
  const prog = await E(() => ({ text: document.getElementById('st-corr-prog').textContent, bar: document.getElementById('st-corr-bar').style.width, stop: document.getElementById('st-corr-stop').hidden, dis: document.getElementById('st-corr-go').disabled }));
  check('progress ends full, STOP is put away and the button works again', prog.bar === '100%' && prog.stop && !prog.dis && new RegExp('^' + WANT.length.toLocaleString() + ' / ').test(prog.text), prog);

  const read = await E(async (k) => { const db = await new Promise((res) => { const r = indexedDB.open('vici-tiles', 1); r.onsuccess = () => res(r.result); }); return new Promise((res) => { const r = db.transaction('tiles').objectStore('tiles').get('o/' + k); r.onsuccess = () => res(r.result ? r.result.byteLength : -1); }); }, WANT[WANT.length - 1]);
  check('a deepest-zoom tile on the route reads back from the store (what the map draws from with no signal)', read === 1000 && /^14\//.test(WANT[WANT.length - 1]), { key: WANT[WANT.length - 1], read });

  const f0 = seen.tiles; await E(() => document.getElementById('st-corr-go').click());
  await pg.waitForFunction(() => window.Corridor && !Corridor.busy, null, { timeout: 30000 }).catch(() => {}); await pg.waitForTimeout(800);
  check('saving the same route again downloads nothing new', seen.tiles === f0, seen.tiles - f0);

  await E(() => __V.go('maps')); await pg.waitForTimeout(1200);
  const listed = await E(() => document.getElementById('mp-areas').innerText);
  check('MAPS → SAVED AREAS shows both, each with DELETE', (listed.match(/Canyon Run · 30(\.0)? mi route/gi) || []).length === 2 && (listed.match(/DELETE/g) || []).length === 2, listed);
  await E(async () => { for (const a of await OfflineMap.Areas.list()) await OfflineMap.Areas.remove(a.id); });
  const s2 = await store();
  check('deleting them there takes every tile of the strip off the phone', s2.n === 0 && s2.areas.length === 0, { left: s2.n, areas: s2.areas.length });
  const bad = errs.filter((e) => !/maplibre|Failed to fetch/.test(e));
  check('no page errors (map tiles aside)', bad.length === 0, bad); await b.close();
  const ok = results.filter(Boolean).length; console.log(ok + '/' + results.length + ' passed'); process.exit(ok === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
