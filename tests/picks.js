// RIDERS PICK (js/picks.js), the search in SIMPLE VIEW and location accuracy (js/accuracy.js).
// Phone-size touch screen, backend mocked (tests/_phone.js plus the picks and ratings here). Pass a file path for screenshots.
const H = require('./_phone.js');
const results = []; const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail).slice(0, 520) : '')); };
const seg = (lat0, lng0, n, dlat, dlng) => { const s = []; for (let i = 0; i <= n; i++) s.push([+(lng0 + i * dlng + Math.sin(i / 2) * 0.002).toFixed(6), +(lat0 + i * dlat).toFixed(6)]); return s; };
const PICKS = [
  { id: 'p1', name: 'Palomar Mountain South Grade (S6)', region: 'San Diego County', kinds: ['twisty', 'scenic'], about: 'Hairpins up to Palomar Mountain.', segs: [seg(32.64, -116.97, 30, 0.001, 0.001)], length_m: 10600, m: 1200, n: 2, stars: 4.5, scenery: 4.0, twisties: 5.0, notes: [{ stars: 5, note: 'Watch for gravel on the top hairpins.' }], rode: false, mine: null },
  { id: 'p2', name: 'Honey Springs Road', region: 'San Diego County', kinds: ['twisty'], segs: [seg(32.66, -116.95, 20, -0.001, 0.0015)], length_m: 6400, m: 2600, n: 0, stars: null, rode: true, mine: null }];
(async () => {
  const { b, ctx, pg, errs } = await H.open({ h: 844 });
  const acc = async (m) => { await ctx.setGeolocation({ latitude: 32.64, longitude: -116.97, accuracy: m }); await pg.evaluate((m) => { window.__me.acc = m; }, m); };   // the phone's own fixes and the faked ones agree
  const E = (f, a) => pg.evaluate(f, a);
  const got = { near: 0, rated: [], ridden: [] };
  await pg.route('**/rest/v1/rpc/picks_near**', (r) => { got.near++; r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(PICKS) }); });
  await pg.route('**/rest/v1/rpc/check_ridden**', (r) => { got.ridden.push(JSON.parse(r.request().postData() || '{}')); r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ id: 'p1', name: 'Palomar Mountain South Grade (S6)', coverage: 0.86, new: true }]) }); });
  await pg.route('**/rest/v1/pick_ratings**', (r) => { got.rated.push(JSON.parse(r.request().postData() || '{}')); r.fulfill({ status: 201, body: '' }); });
  await pg.waitForTimeout(1500);
  await E(() => { localStorage.removeItem('picksNear'); __V.S.me = { lat: 32.64, lng: -116.97, speed: 0, heading: 0, acc: 5, t: Date.now() }; }); await E(() => Picks.load(true)); await pg.waitForTimeout(3500);
  check('the picked roads around you are loaded and drawn in lime on the map', got.near >= 1 && (await E(() => { const m = __V.S.map && __V.S.map.map; return !!(m && m.getLayer('picks-line') && m.getPaintProperty('picks-line', 'line-color') === '#b8ff2e' && m.getSource('picks')._data.features.length === 2); })));

  // the map search: a RIDERS PICK chip
  await E(() => Search.show(true)); await pg.waitForTimeout(400);
  check('the map search has a PICKS chip (Riders Pick) next to GAS, POI, CUSTOM and LAYERS', await E(() => [...document.querySelectorAll('#sr-pan .sr-chips button span')].map((s) => s.textContent).join() === 'GAS,POI,CUSTOM,LAYERS,PICKS'));
  await E(() => document.getElementById('sr-picks-chip').click()); await pg.waitForTimeout(800);
  const list = await E(() => [...document.querySelectorAll('#sr-picks .pk-row')].map((r) => r.innerText.replace(/\s+/g, ' ').trim()));
  check('it lists the picks with kind, length, rating and distance; one you have ridden says so', list.length === 2 && /Palomar Mountain South Grade \(S6\) TWISTY · SCENIC · 6\.6 mi LONG ★★★★★ 4\.5 \(2\)/.test(list[0]) && /NO RATINGS YET · YOU'VE RIDDEN IT/.test(list[1]), list);
  if (process.argv[2]) await pg.screenshot({ path: process.argv[2].replace(/(\.png)?$/, '-list.png') });
  await E(() => document.querySelector('#sr-picks [data-pk="p1"]').click()); await pg.waitForTimeout(400);
  const one = await E(() => ({ text: document.querySelector('#sr-picks .pk-one').innerText.replace(/\s+/g, ' '), rate: !!document.querySelector('#sr-picks [data-rate]'), locked: (document.querySelector('#sr-picks .pk-locked') || {}).textContent || '' }));
  check('a road you have not ridden: its scores and a rider’s note, but no RATE (ride it with R1 to rate it)', /4\.5 OVERALL 4 SCENERY 5 TWISTIES 2 RATINGS/.test(one.text) && /gravel on the top hairpins/.test(one.text) && !one.rate && /^Ride it with R1 to rate it/.test(one.locked), one);
  await E(() => document.querySelector('#sr-picks [data-back]').click()); await E(() => document.querySelector('#sr-picks [data-pk="p2"]').click()); await pg.waitForTimeout(300);
  await E(() => document.querySelector('#sr-picks [data-rate]').click()); await pg.waitForTimeout(300);
  await E(() => { document.querySelector('[data-star="stars:4"]').click(); document.querySelector('[data-star="twisties:5"]').click(); document.getElementById('pk-note').value = 'Tight and fun.'; document.querySelector('[data-save]').click(); }); await pg.waitForTimeout(1500);
  check('a road you have ridden: RATE opens stars and a note, and SAVE sends your rating', got.rated.length === 1 && got.rated[0].pick_id === 'p2' && got.rated[0].stars === 4 && got.rated[0].twisties === 5 && got.rated[0].scenery === null && got.rated[0].note === 'Tight and fun.', got.rated);
  await E(() => { document.querySelector('#sr-picks [data-pk="p1"]') || document.querySelector('#sr-picks [data-back]').click(); }); await pg.waitForTimeout(200);
  await E(() => { const b = document.querySelector('#sr-picks [data-back]'); if (b) b.click(); document.querySelector('#sr-picks [data-pk="p1"]').click(); }); await pg.waitForTimeout(200);
  await E(() => document.querySelector('#sr-picks [data-go]').click()); await pg.waitForTimeout(1500);
  check('GO opens the trip to the nearer end of the road', await E(() => document.body.classList.contains('sr-sumon') && /Palomar Mountain South Grade/.test(document.getElementById('sm-name').textContent)), await E(() => document.getElementById('sm-name').textContent));
  await E(() => { const c = document.getElementById('sm-cancel'); if (c) c.click(); }); await pg.waitForTimeout(500);

  // ridden: checked against the picks at the end of a ride
  const track = await E(() => { const t = []; for (let i = 0; i < 40; i++) t.push([-116.97 + i * 0.001, 32.64 + i * 0.001, Date.now() + i * 5000]); return t; });
  await E((t) => Picks.rode(t), track); await pg.waitForTimeout(800);
  check('a ride’s track is sent to be checked against the picks, and a newly ridden road is announced', got.ridden.length === 1 && got.ridden[0].p_track.length === 40 && /^You rode Palomar Mountain South Grade \(S6\)\. Rate it in RIDERS PICK/.test(await E(() => document.getElementById('toast').textContent)), { sent: got.ridden.length });

  // SIMPLE VIEW: search at top left, the warning bar low, GPS accuracy
  await E(() => document.getElementById('btn-just-ride').click()); await pg.waitForFunction(() => __V.S.solo && __V.S.startedAt && __V.S.map, null, { timeout: 20000 }).catch(() => {});
  await E(() => { const S = __V.S, me = S.user.id; window.__me = { lat: 32.64, lng: -116.97, speed: 15, heading: 0, acc: 5 }; clearInterval(window.__hold); window.__hold = setInterval(() => { S.me = Object.assign({}, window.__me, { t: Date.now() }); if (window.Overwatch && !window.__gpsLost) { Overwatch.gps.state = 'ok'; Overwatch.gps.fixT = Date.now(); }   /* (fixes are faked here: the GPS is not lost) */ for (const id of ['nora', 'cam']) { const p = S.positions.get(id); if (p) p.recorded_at = new Date().toISOString(); } }, 200);
    S.solo = false; document.body.classList.remove('solo'); S.startedAt = Date.now() - 600000; S.ride = { id: 'r-pk', name: 'Canyon Run', status: 'live', host_id: 'nora', radius_ft: 300, started_at: new Date().toISOString(), acting_lead: null };
    const mem = (id, n, role) => S.members.set(id, { user_id: id, role, status: 'synced', rsvp: 'going', profile: { display_name: n } }); S.members.clear(); mem('nora', 'Nora', 'host'); mem(me, 'Tess', 'rider'); mem('cam', 'Cam', 'rider');
    S.positions.clear(); S.positions.set('nora', { user_id: 'nora', lat: 32.64036, lng: -116.97, recorded_at: new Date().toISOString() }); S.positions.set('cam', { user_id: 'cam', lat: 32.63973, lng: -116.97, recorded_at: new Date().toISOString() });
    SimpleView.set(true, true); }); await pg.waitForTimeout(3000);
  const lay = await E(() => { const r = (id) => { const e = document.getElementById(id); if (!e) return null; const b = e.getBoundingClientRect(); return { t: Math.round(b.top), b: Math.round(b.bottom), l: Math.round(b.left), r: Math.round(b.right) }; };
    return { search: r('sv-search'), dist: r('sv-dist'), spd: r('sv-spd'), me: r('sv-me'), pace: r('sv-pace'), gap: r('sv-gap'), vh: innerHeight, paceT: document.getElementById('sv-pace-t').textContent, lime: !!(SimpleView.map && SimpleView.map.getLayer('picks-line')) }; });
  const ov = (a, c) => a && c && a.l < c.r && c.l < a.r && a.t < c.b && c.t < a.b;
  check('SIMPLE VIEW: a search button at top left, and the directions across the header under it, clear of the speed', lay.search && lay.search.l <= 14 && lay.search.t < 70 && lay.dist.t > lay.search.b && !ov(lay.search, lay.dist) && !ov(lay.dist, lay.spd), lay);
  check('…the warning bar is low: under your arrow and just above the spacing bar', lay.pace.t > lay.me.b && lay.pace.b < lay.gap.t && lay.gap.b < lay.vh * 0.92 && lay.paceT === 'GOOD PACE', lay);
  check('…and the picked roads are drawn in lime here too', lay.lime);
  if (process.argv[2]) await pg.screenshot({ path: process.argv[2].replace(/(\.png)?$/, '-simple.png') });
  await E(() => document.getElementById('sv-search').click()); await pg.waitForTimeout(800);
  const sr = await E(() => ({ open: !!(window.Search && Search.open), sv: document.getElementById('sv').hidden }));
  check('the search button opens the app’s own map search (every feature in it), and this view steps aside meanwhile', sr.open && sr.sv, sr);
  await E(() => Search.show(false)); await pg.waitForTimeout(800);
  check('…closed, the view comes back', await E(() => !document.getElementById('sv').hidden));

  // location accuracy
  await acc(60); await pg.waitForTimeout(1500);
  const w = await E(() => ({ t: document.getElementById('sv-pace-t').textContent, s: document.getElementById('sv-pace-s').textContent, st: Accuracy.state().level }));
  check('weak GPS (±60 m): CAUTION, GPS WEAK with how far out', w.t === 'CAUTION' && w.s === 'GPS WEAK · ±197 FT', w);
  await acc(3000); await pg.waitForTimeout(400); await E(() => { Accuracy.since = Date.now() - 30000; Accuracy.told = false; Accuracy.tick(); }); await pg.waitForTimeout(1200);
  const a = await E(() => ({ s: document.getElementById('sv-pace-s').textContent, toast: document.getElementById('toast').textContent, st: Accuracy.state().level }));
  check('an approximate location (Precise Location off): said once, with where to switch it on, and shown in the bar', a.st === 'approx' && a.s === 'APPROXIMATE LOCATION · TURN ON PRECISE LOCATION' && /Precise Location/.test(a.toast), a);
  await acc(5); await E(() => { Accuracy.since = 0; }); await pg.waitForTimeout(1500);
  check('good GPS again: GOOD PACE', (await E(() => document.getElementById('sv-pace-t').textContent)) === 'GOOD PACE');
  const bad = errs.filter((x) => !/maplibre|Failed to fetch|^CE Error$/.test(x));
  check('no page errors (map tiles aside)', bad.length === 0, bad); await b.close();
  const ok = results.filter(Boolean).length; console.log(ok + '/' + results.length + ' passed'); process.exit(ok === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
