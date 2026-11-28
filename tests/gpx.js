// GPX (js/gpx.js, Settings → GPX): export the directions line and the ride track as .gpx files, import a track, and
// follow it exactly as recorded (never re-routed). Phone-size touch screen, backend mocked (tests/_phone.js).
const H = require('./_phone.js'); const C = require('../js/route-core.js'); const fs = require('fs');
const results = []; const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail).slice(0, 500) : '')); };
const A = { lat: 32.64, lng: -116.97 }, B = { lat: 32.70, lng: -116.80 };
const line = (n) => { const p = []; for (let i = 0; i <= n; i++) { const f = i / n; p.push([+(A.lng + (B.lng - A.lng) * f).toFixed(5), +(A.lat + (B.lat - A.lat) * f + Math.sin(i / 3) * 0.002).toFixed(5)]); } return p; };
const TRACK = line(120), FILE = C.toGPX('Sunrise & Canyon <Loop>', TRACK);
(async () => {
  const { b, pg, errs } = await H.open({ h: 844 }); const E = (f, a) => pg.evaluate(f, a);
  let osrm = 0;
  await pg.route('https://router.project-osrm.org/**', (r) => { osrm++; r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ code: 'Ok', routes: [{ geometry: { type: 'LineString', coordinates: [[A.lng, A.lat], [-116.9, 32.66], [B.lng, B.lat]] }, distance: 17000, duration: 900, legs: [{ steps: [{ maneuver: { type: 'depart', location: [A.lng, A.lat] }, name: 'Birch Road', distance: 17000, duration: 900 }, { maneuver: { type: 'arrive', location: [B.lng, B.lat] }, name: '', distance: 0, duration: 0 }] }] }] }) }); });
  await pg.waitForTimeout(1500);
  await E(() => { navigator.canShare = undefined; });   // the phone's share sheet cannot be driven here: take the download path
  const toastNow = () => E(() => (document.getElementById('toast') || {}).textContent || '');
  const dl = async (id) => { const [d] = await Promise.all([pg.waitForEvent('download', { timeout: 8000 }), E((i) => document.getElementById(i).click(), id)]); return { name: d.suggestedFilename(), text: fs.readFileSync(await d.path(), 'utf8') }; };

  check('Settings has the GPX section: two exports, IMPORT GPX, and nothing imported yet', await E(() => !!window.Gpx && !!document.getElementById('st-gpx-route') && !!document.getElementById('st-gpx-track') && document.getElementById('st-gpx-have').hidden && !document.getElementById('st-gpx-none').hidden));
  await E(() => document.getElementById('st-gpx-route').click()); await pg.waitForTimeout(300);
  check('EXPORT MY ROUTE with no route yet says so', /No route yet/.test(await toastNow()), await toastNow());
  await E(() => { localStorage.removeItem('soloRides'); __V.S.track = []; document.getElementById('st-gpx-track').click(); }); await pg.waitForTimeout(300);
  check('EXPORT MY RIDE TRACK with no ride recorded says so', /No ride recorded yet/.test(await toastNow()), await toastNow());

  // export
  await E(async ([a, b]) => { await Nav.route(a, b); }, [A, B]);
  const f1 = await dl('st-gpx-route'), p1 = C.parseGPX(f1.text);
  check('EXPORT MY ROUTE saves the last directions line as a .gpx file', /^ridanza-route-\d{4}-\d\d-\d\d-\d\d-\d\d\.gpx$/.test(f1.name) && p1.coords.length === 3 && Math.abs(p1.coords[1][0] + 116.9) < 1e-6 && /creator="Ridanza"/.test(f1.text) && /<trkpt /.test(f1.text), { name: f1.name, n: p1.coords.length });
  await E((t) => { __V.S.track = t.map((c, i) => [c[0], c[1], 1000 + i]); }, TRACK.slice(0, 40));
  const f2 = await dl('st-gpx-track'), p2 = C.parseGPX(f2.text);
  check('EXPORT MY RIDE TRACK saves where the rider went (the ride that is on)', /^ridanza-ride-.*\.gpx$/.test(f2.name) && p2.coords.length === 40 && /Ridanza ride/.test(p2.name), { name: f2.name, n: p2.coords.length, title: p2.name });
  await E((t) => { __V.S.track = []; localStorage.setItem('soloRides', JSON.stringify([{ id: 1, at: '2026-11-20T10:00:00.000Z', meters: 900, track: t }])); }, TRACK.slice(0, 25));
  const f3 = await dl('st-gpx-track'), p3 = C.parseGPX(f3.text);
  check('…or the last solo ride when no ride is on', p3.coords.length === 25 && /solo ride 2026-11-20/.test(p3.name), { n: p3.coords.length, title: p3.name });

  // import
  await pg.setInputFiles('#st-gpx-in', { name: 'nothing.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from('<gpx><wpt lat="1" lon="2"/></gpx>') }); await pg.waitForTimeout(500);
  check('a file with no track in it is refused with a plain message', /no track in it/.test(await toastNow()) && await E(() => !window.Gpx.get()), await toastNow());
  await pg.setInputFiles('#st-gpx-in', { name: 'sunrise.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from(FILE) }); await pg.waitForTimeout(600);
  const im = await E(() => ({ g: window.Gpx.get(), have: !document.getElementById('st-gpx-have').hidden, label: document.getElementById('st-gpx-name').textContent }));
  check('IMPORT GPX keeps the track (name, every point) and shows it with FOLLOW IT and REMOVE', im.g && im.g.name === 'Sunrise & Canyon <Loop>' && im.g.coords.length === TRACK.length && im.have && /^Sunrise & Canyon <Loop> · [\d.]+ mi$/.test(im.label), { label: im.label, n: im.g && im.g.coords.length });
  await pg.reload(); await pg.waitForTimeout(2000);
  await pg.route('https://router.project-osrm.org/**', (r) => { osrm++; r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ code: 'NoRoute' }) }); });
  check('…and it is still there after the app is reopened', await E(() => !!window.Gpx.get() && !document.getElementById('st-gpx-have').hidden));

  // follow: the track is the route
  const o0 = osrm, end = TRACK[TRACK.length - 1];
  const r1 = await E(async ([a, e]) => { const rt = await Nav.route(a, { lat: e[1], lng: e[0] }); const s = Nav.Session(rt, 'mph'), i = s.update(a.lat, a.lng, 10); return { gpx: rt.gpx, n: rt.geometry.coordinates.length, first: rt.geometry.coordinates[0], last: rt.geometry.coordinates[rt.geometry.coordinates.length - 1], steps: rt.steps.map((x) => x.type), dist: Math.round(rt.distance), off: i.off, rem: Math.round(i.remaining) }; }, [{ lat: TRACK[0][1], lng: TRACK[0][0] }, end]);
  const total = Math.round(C.cumulative(TRACK).pop());
  check('directions to the end of the imported track ARE the track, point for point, and no router is asked', r1.gpx && r1.n === TRACK.length && Math.abs(r1.dist - total) < 5 && r1.last[0] === end[0] && osrm === o0 && r1.steps.join() === 'depart,arrive' && !r1.off, { r1, total });
  const mid = TRACK[60], r2 = await E(async ([a, e]) => { const rt = await Nav.route(a, { lat: e[1], lng: e[0] }); return { n: rt.geometry.coordinates.length, first: rt.geometry.coordinates[0], second: rt.geometry.coordinates[1] }; }, [{ lat: mid[1] + 0.004, lng: mid[0] }, end]);
  check('off the line part-way along: the rest of the track from the nearest point, joined from where the rider is (still not re-routed)', (() => { const k = TRACK.length - (r2.n - 1); return Math.abs(k - 60) <= 2 && Math.abs(r2.first[1] - (mid[1] + 0.004)) < 1e-9 && r2.second[0] === TRACK[k][0] && r2.second[1] === TRACK[k][1] && osrm === o0; })(), r2);
  const o1 = osrm; await E(async ([a, b]) => { try { await Nav.route(a, b); } catch (_) {} }, [A, { lat: 33.2, lng: -117.2 }]);
  check('directions to anywhere else still use the router', osrm === o1 + 1, osrm - o1);

  // FOLLOW IT from the home screen starts a solo ride and the trip to the end of the track
  await E(() => { const S = __V.S; S.me = { lat: 32.64, lng: -116.97, speed: 0, t: Date.now() }; document.getElementById('st-gpx-follow').click(); });
  await pg.waitForFunction(() => __V.S.solo && (__V.S.target || document.querySelector('.sr-sum, #sr-sum, [id*="sum"]:not([hidden])')), null, { timeout: 30000 }).catch(() => {});
  await pg.waitForTimeout(1500);
  const fl = await E(() => { const S = __V.S, p = window.Search && Search.pending; return { solo: !!S.solo, target: S.target && S.target.label, pend: p && p.name, text: document.body.innerText.includes('SUNRISE & CANYON <LOOP>') }; });
  check('FOLLOW IT starts a solo ride and opens the trip to the track’s end, named after the track', fl.solo && (fl.target === 'SUNRISE & CANYON <LOOP>' || fl.pend === 'SUNRISE & CANYON <LOOP>' || fl.text), fl);

  await E(() => { window.confirm = () => true; document.getElementById('st-gpx-remove').click(); }); await pg.waitForTimeout(300);
  check('REMOVE takes the track off the phone', await E(() => !window.Gpx.get() && document.getElementById('st-gpx-have').hidden && !localStorage.getItem('gpxRoute')));
  const bad = errs.filter((e) => !/maplibre|Failed to fetch/.test(e));
  check('no page errors (map tiles aside)', bad.length === 0, bad); await b.close();
  const ok = results.filter(Boolean).length; console.log(ok + '/' + results.length + ' passed'); process.exit(ok === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
