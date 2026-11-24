// Positioning help (js/locate.js, js/overwatch.js): the group's pooled path, the road read from the map, confirm where you
// are, how sure the estimate is, the shape-keeping trail, and diagnostics with replay. GPS is a controllable fake.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs'), ROOT = path.join(__dirname, '..');
const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webp: 'image/webp', jpg: 'image/jpeg', json: 'application/json', mp3: 'audio/mpeg', webmanifest: 'application/manifest+json', bin: 'application/octet-stream' };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const results = []; const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail) : '')); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// a phone GPS the test can steer: normal, silent (nothing comes), or permission refused
const FAKE_GEO = () => {
  const C = window.__geo = { mode: window.__geoMode || 'ok', pos: { lat: 32.7157, lng: -117.1611, acc: 8, speed: null, heading: null }, watches: new Map(), id: 0, gets: 0, watchCalls: 0, clears: 0 };
  const mk = () => ({ coords: { latitude: C.pos.lat, longitude: C.pos.lng, accuracy: C.pos.acc, speed: C.pos.speed, heading: C.pos.heading, altitude: null, altitudeAccuracy: null }, timestamp: Date.now() });
  C.push = (lat, lng, o) => { Object.assign(C.pos, { lat, lng }, o || {}); if (C.mode !== 'ok') return; for (const w of C.watches.values()) setTimeout(() => w.ok(mk()), 0); };
  const geo = {
    getCurrentPosition(ok, err, opt) { C.gets++; if (C.mode === 'denied') return setTimeout(() => err && err({ code: 1, message: 'denied' }), 5); if (C.mode === 'silent') return setTimeout(() => err && err({ code: 3, message: 'timeout' }), Math.min((opt && opt.timeout) || 1000, 300)); setTimeout(() => ok(mk()), 5); },
    watchPosition(ok, err) { C.watchCalls++; const id = ++C.id; C.watches.set(id, { ok, err }); if (C.mode === 'ok') setTimeout(() => ok(mk()), 5); if (C.mode === 'denied') setTimeout(() => err && err({ code: 1, message: 'denied' }), 5); return id; },
    clearWatch(id) { C.clears++; C.watches.delete(id); }
  };
  Object.defineProperty(Navigator.prototype, 'geolocation', { get: () => geo, configurable: true });
};

(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const open = async (o = {}) => {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    await ctx.addInitScript(`window.__geoMode = ${JSON.stringify(o.geo || 'ok')}; localStorage.removeItem('owTune'); localStorage.removeItem('owLog');`);
    await ctx.addInitScript(FAKE_GEO);
    await ctx.route('http://localhost:8080/**', (r) => { const p = new URL(r.request().url()).pathname, f = path.join(ROOT, p === '/' ? 'index.html' : p);
      if (!f.startsWith(ROOT) || !fs.existsSync(f)) return r.fulfill({ status: 404, body: 'not found' }); r.fulfill({ status: 200, contentType: MIME[f.split('.').pop()] || 'application/octet-stream', body: fs.readFileSync(f) }); });
    await ctx.route(/https:\/\/(photon\.komoot\.io|overpass[^/]*|nominatim\.openstreetmap\.org|router\.project-osrm\.org)\//, (r) => r.fulfill({ status: 503, body: '' }));
    const esri = []; await ctx.route('https://server.arcgisonline.com/**', (r) => { esri.push(r.request().url()); r.fulfill({ status: 200, contentType: 'image/png', body: PNG }); });
    await ctx.route('**/realtime/**', (r) => r.abort());
    const net = { posts: [], active: 0, maxActive: 0, delay: 0, fail: false, gets: [], events: [], peer: null, ride: null };
    await ctx.route('**/rest/v1/**', (r) => {
      const q = r.request(), u = new URL(q.url()), t = u.pathname.split('/').pop(), m = q.method(), one = /vnd\.pgrst\.object/.test(q.headers()['accept'] || '');
      if (m === 'GET') {
        net.gets.push(t + u.search);
        let body = [];
        if (t === 'positions') body = net.peer ? [Object.assign({ ride_id: 'r1', user_id: 'lead', accuracy_m: 6, recorded_at: new Date().toISOString() }, net.peer)] : [];
        if (t === 'ride_events') { const gt = /id=gt\.(\d+)/.exec(decodeURIComponent(u.search)); body = /order=id\.desc/.test(u.search) ? [{ id: 100 }] : net.events.filter((e) => !gt || e.id > +gt[1]); }
        if (t === 'rides') body = net.ride || [];
        return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(one ? (Array.isArray(body) ? body[0] || null : body) : body) });
      }
      if (t !== 'positions') return r.fulfill({ status: 201, contentType: 'application/json', body: one ? '{}' : '[]' });
      let body = null; try { body = JSON.parse(q.postData() || 'null'); } catch (_) {}
      net.active++; net.maxActive = Math.max(net.maxActive, net.active); const at = Date.now();
      setTimeout(() => { net.active--; net.posts.push({ at, body, ok: !net.fail }); r.fulfill(net.fail ? { status: 503, contentType: 'application/json', body: '{"message":"Service unavailable"}' } : { status: 201, contentType: 'application/json', body: '[]' }); }, net.delay);
    });
    const pg = await ctx.newPage(); const errs = [];
    pg.on('pageerror', (e) => errs.push((e.stack || e.message).slice(0, 300)));
    await pg.goto('http://localhost:8080/'); await pg.waitForFunction(() => window.Overwatch && window.__V, null, { timeout: 20000 });
    return { ctx, pg, errs, net, esri };
  };
  const E = (pg, f, a) => pg.evaluate(f, a);
  const chip = (pg) => E(pg, () => { const c = document.getElementById('ow-chip'); return c && !c.hidden ? c.textContent : ''; });
  const home = async (pg) => { await E(pg, () => { document.body.classList.remove('ui2-auth'); __V.go('home'); }); await pg.waitForTimeout(5000); };
  const ride = (pg) => E(pg, () => { const S = __V.S; S.demo = false; S.solo = false; S.user = { id: 'me' }; S.feed = [];
    S.ride = { id: 'r1', name: 'Canyon Run', code: 'ABC123', host_id: 'lead', status: 'live', radius_ft: 300, meeting_lat: 32.7157, meeting_lng: -117.1611 };
    S.members.clear(); S.members.set('me', { user_id: 'me', role: 'rider', status: 'synced', profile: { display_name: 'You' } }); S.members.set('lead', { user_id: 'lead', role: 'host', status: 'synced', profile: { display_name: 'Marcus' } });
    S.positions.clear(); __V.startRideUI(); });

  let { ctx, pg, errs, net } = await open();
  await home(pg); await ride(pg); await pg.waitForTimeout(2000);
  const lose = async (pushes) => { await E(pg, () => { __geo.mode = 'ok'; Overwatch.tune.probeMs = 6000; }); for (const q of pushes) { await E(pg, (q) => __geo.push(q[0], q[1], { speed: q[2], heading: q[3] }), q); await pg.waitForTimeout(1000); } await E(pg, () => { __geo.mode = 'silent'; }); };
  const east = [0, 1, 2, 3].map((i) => [32.7157, -117.1611 + i * 0.0002, 20, 90]);

  /* ===== 1. the group's path ===== */
  // Marcus (ahead) rode east, then turned north at -117.1590; his positions arrive one by one
  await E(pg, () => { const S = __V.S, t0 = Date.now() - 200000; let k = 0;
    const put = (lat, lng) => { S.positions.set('lead', { ride_id: 'r1', user_id: 'lead', lat, lng, speed_mph: 40, heading: 0, accuracy_m: 6, recorded_at: new Date(t0 + k * 4000).toISOString(), _rx: t0 + k * 4000 }); k++; Locate.crowd.collect(); };
    for (let x = -117.1640; x <= -117.1590 + 1e-9; x += 0.0005) put(32.7157, +x.toFixed(5));
    for (let y = 32.7162; y <= 32.7300; y += 0.0006) put(+y.toFixed(5), -117.1590);
    S.positions.get('lead')._rx = Date.now(); });
  const cr = await E(pg, () => ({ n: Locate.crowd.paths.get('lead').length, near: Locate.crowd.lineNear(32.7157, -117.1611, 90), back: Locate.crowd.lineNear(32.7157, -117.1611, 270) }));
  check('every position a rider reports is pooled into the path they rode (this ride only, on this phone)', cr.n > 25 && cr.near && cr.near.kind === 'group' && cr.near.n === 1 && cr.near.ahead > 1500, { n: cr.n, ahead: cr.near && cr.near.ahead });
  check('…and it only counts for a rider going the same way', cr.back === null);
  check('nothing about it is sent to a server', !net.posts.some((p) => p.body && (p.body.path || p.body.crowd)) && !net.gets.some((g) => /crowd|corridor/.test(g)));
  await lose(east);
  await pg.waitForFunction(() => Overwatch.gps.state === 'lost' && Overwatch.gps.est && Overwatch.gps.est.age >= 12, null, { timeout: 30000 }).catch(() => {});
  const e1 = await E(pg, () => ({ est: Overwatch.gps.est, chip: (document.getElementById('ow-chip') || {}).textContent, conf: document.body.dataset.owConf }));
  check('GPS lost with no planned route: the marker follows the path the rider ahead took, round the bend he took', e1.est && e1.est.mode === 'group' && Math.abs(e1.est.lng + 117.1590) < 1.5e-4 && e1.est.lat > 32.7162, e1.est);
  check('…the chip says ALONG THE GROUP’S PATH, and the app is confident (no need to ask)', /^GPS LOST · ESTIMATING ALONG THE GROUP’S PATH \(\d+ s\)$/.test(e1.chip) && e1.est.conf === 'high' && e1.conf === 'high' && (await E(pg, () => document.getElementById('lc-ask').hidden)), { chip: e1.chip, conf: e1.conf });
  await pg.screenshot({ path: path.join(__dirname, 'shots', 'locate-group.png') });
  // a silent rider with no route: the LIKELY HERE pin uses the group's path too
  await E(pg, () => { const S = __V.S; S.members.set('kai', { user_id: 'kai', role: 'rider', status: 'synced', profile: { display_name: 'Kai' } }); S.positions.set('kai', { ride_id: 'r1', user_id: 'kai', lat: 32.7157, lng: -117.1630, speed_mph: 40, heading: 90, accuracy_m: 6, recorded_at: new Date(Date.now() - 60000).toISOString(), _rx: Date.now() - 60000 }); Track.tick(); });
  const gk = await E(pg, () => (Track.glist || []).find((g) => g.id === 'kai'));
  check('a silent rider on a ride with no route gets the LIKELY HERE pin along the group’s path (round the bend)', gk && Math.abs(gk.lng + 117.1590) < 1.5e-4 && gk.lat > 32.7180, gk);
  await E(pg, () => { __geo.mode = 'ok'; __geo.push(32.7200, -117.1590, { speed: 20, heading: 0 }); }); await pg.waitForTimeout(900);
  check('no page errors (group)', errs.length === 0, errs); await ctx.close();

  /* ===== 2. the road from the map, how sure, and confirming ===== */
  ({ ctx, pg, errs, net } = await open());
  await home(pg); await ride(pg); await pg.waitForTimeout(2000);
  // the map's road lines here (stand-ins for what the map has loaded): a road east that bends north-east, in three pieces, with a side street
  const ROADS = [[[-117.1640, 32.7157], [-117.1600, 32.7157]], [[-117.1600, 32.7157], [-117.1590, 32.7157], [-117.1580, 32.7163]], [[-117.1580, 32.7163], [-117.1540, 32.7190]], [[-117.1590, 32.7157], [-117.1590, 32.7100]]];
  const rl = await E(pg, (R) => { Locate.roads = () => R; return Locate.roadLine(32.7157, -117.1611, 90); }, ROADS);
  check('the road is read from the map and followed on: piece to piece, straight on at the side street', rl && rl.kind === 'road' && rl.len > 700 && rl.cs[rl.cs.length - 1][1] > 32.7185 && !rl.cs.some((q) => q[1] < 32.7150), rl && { len: rl.len, end: rl.cs[rl.cs.length - 1] });
  check('…none when the rider was not on a road, or going across it', await E(pg, () => Locate.roadLine(32.7200, -117.1700, 90) === null && Locate.roadLine(32.7157, -117.1611, 0) === null));
  await lose(east);
  await pg.waitForFunction(() => Overwatch.gps.state === 'lost' && Overwatch.gps.est && Overwatch.gps.est.age >= 14, null, { timeout: 30000 }).catch(() => {});
  const r1 = await E(pg, () => ({ est: Overwatch.gps.est, chip: (document.getElementById('ow-chip') || {}).textContent }));
  check('GPS lost with no route and nobody ahead: the marker follows the road, round its bend', r1.est && r1.est.mode === 'road' && r1.est.lat > 32.7158 && r1.est.lng > -117.1592 && r1.est.conf === 'med' && /ALONG THE ROAD/.test(r1.chip), r1);
  check('…fairly sure: it does not ask yet', await E(pg, () => document.getElementById('lc-ask').hidden));
  // past the time limit: not sure any more, and it asks
  await E(pg, () => { Overwatch.est.roadMax = 10; }); await pg.waitForFunction(() => !document.getElementById('lc-ask').hidden, null, { timeout: 8000 }).catch(() => {});
  const ask = await E(pg, () => { const p = document.getElementById('lc-ask'); return { shown: !p.hidden, txt: p.textContent, h: p.getBoundingClientRect().height, conf: Overwatch.gps.est.conf, hold: Overwatch.gps.est.hold }; });
  check('when it has guessed for too long it says so and asks: NOT SURE WHERE YOU ARE · TAP TO CONFIRM (a thumb-sized button)', ask.shown && /NOT SURE WHERE YOU ARE/.test(ask.txt) && /TAP TO CONFIRM/.test(ask.txt) && ask.h >= 44 && ask.conf === 'low' && ask.hold, ask);
  await pg.screenshot({ path: path.join(__dirname, 'shots', 'locate-ask.png') });
  await pg.click('#lc-ask'); await pg.waitForTimeout(900);
  const cm = await E(pg, () => ({ bar: !document.getElementById('lc-bar').hidden, cross: !document.getElementById('lc-cross').hidden, txt: document.getElementById('lc-bar').innerText, pitch: __V.S.map.map.getPitch(), yes: document.getElementById('lc-yes').getBoundingClientRect().height }));
  check('tapping it opens the map flat with a cross in the middle, and two big buttons: CANCEL and I’M HERE', cm.bar && cm.cross && /Move the map so the cross is where you are/.test(cm.txt) && /CANCEL/.test(cm.txt) && /I’M HERE/.test(cm.txt) && cm.pitch < 1 && cm.yes >= 48, cm);
  await pg.screenshot({ path: path.join(__dirname, 'shots', 'locate-confirm.png') });
  // the rider puts the cross 30 m off the road, near -117.1560 on the third piece, and confirms
  const posts0 = net.posts.length;
  await E(pg, () => { window.__toasts = []; const t = document.getElementById('toast'); new MutationObserver(() => { if (!t.hidden && t.textContent && __toasts[__toasts.length - 1] !== t.textContent) __toasts.push(t.textContent); }).observe(t, { childList: true, attributes: true, subtree: true, characterData: true }); __V.S.map.map.jumpTo({ center: [-117.1560, 32.71735] }); Overwatch.est.roadMax = 90; });
  await pg.waitForTimeout(300); const tTap = Date.now(); await pg.click('#lc-yes'); await pg.waitForTimeout(700);
  const c1 = await E(pg, () => ({ est: Overwatch.gps.est, an: Overwatch.gps.anchor, bar: document.getElementById('lc-bar').hidden, toasts: __toasts, n: Overwatch.gps.confirms }));
  // the road at lng -117.1560 is at lat 32.71765: the point is pulled onto it
  check('I’M HERE: the spot is pulled onto the nearest road, and the rider is told how far', c1.an && c1.an.by === 'road' && Math.abs(c1.an.lat - 32.71765) < 3e-4 && c1.bar && c1.toasts.some((t) => /Got it\. Placed on the road, \d+ m from where you pointed/.test(t)), { an: c1.an, toasts: c1.toasts });
  check('…a tap comes a moment after passing the spot: the point counts as where the rider was one second earlier (at 20 m/s the marker is already 20 m on)', c1.an && c1.est && c1.est.confirmed && c1.est.lng > c1.an.lng && c1.est.lat > c1.an.lat && Math.hypot((c1.est.lat - c1.an.lat) * 110540, (c1.est.lng - c1.an.lng) * 93600) >= 18 && (await E(pg, () => Overwatch.REACT_MS)) === 1000, { ahead: c1.an && Math.round(Math.hypot((c1.est.lat - c1.an.lat) * 110540, (c1.est.lng - c1.an.lng) * 93600)) });
  await pg.waitForTimeout(3200);
  const c2 = await E(pg, () => ({ est: Overwatch.gps.est, ask: document.getElementById('lc-ask').hidden }));
  check('the estimate carries on from the confirmed spot along the road, sure again (no more asking)', c2.est && c2.est.mode === 'road' && c2.est.confirmed && c2.est.lng > c1.est.lng && c2.est.conf === 'med' && !c2.est.hold && c2.ask, c2.est);
  check('a confirmed spot is still only drawn: it is not sent to the group as a position', !net.posts.slice(posts0).some((p) => p.body && Math.abs(p.body.lng + 117.156) < 0.002));
  await E(pg, () => { __geo.mode = 'ok'; __geo.push(32.7185, -117.1548, { speed: 20, heading: 55 }); }); await pg.waitForTimeout(900);
  check('the first real fix ends it all: no estimate, no confirmed spot, nothing asked', await E(pg, () => !Overwatch.gps.est && !Overwatch.gps.anchor && document.getElementById('lc-ask').hidden && document.getElementById('lc-bar').hidden && !document.body.dataset.owConf));
  check('with the GPS working there is nothing to confirm', (await E(pg, () => Overwatch.confirm(32.7, -117.1))) === false);
  check('no page errors (road, confirm)', errs.length === 0, errs); await ctx.close();

  /* ===== 3. nothing to follow: it asks early; a stopped rider can confirm too ===== */
  ({ ctx, pg, errs, net } = await open());
  await home(pg); await ride(pg); await pg.waitForTimeout(2000);
  await E(pg, () => { Locate.roads = () => []; });
  await lose(east);
  await pg.waitForFunction(() => Overwatch.gps.est && Overwatch.gps.est.conf === 'low', null, { timeout: 40000 }).catch(() => {});
  await pg.waitForFunction(() => !document.getElementById('lc-ask').hidden, null, { timeout: 5000 }).catch(() => {});
  const n1 = await E(pg, () => ({ est: Overwatch.gps.est, ask: !document.getElementById('lc-ask').hidden }));
  check('no route, nobody ahead, no road found: straight on, and after 15 s the app is not sure and asks', n1.est && n1.est.mode === 'line' && n1.est.conf === 'low' && n1.est.age >= 15 && n1.ask, n1);
  check('no page errors (asking)', errs.length === 0, errs); await ctx.close();

  /* ===== 4. the trail keeps its shape ===== */
  ({ ctx, pg, errs, net } = await open());
  await home(pg); await ride(pg); await pg.waitForTimeout(1500);
  const tr = await E(pg, () => { const T = Overwatch.trail, pts = []; let t = 1795000000;
    // 12 km: a long straight, a hairpin (5 points), another straight, an S-bend, a straight. One point every 12 m.
    const go = (lat0, lng0, lat1, lng1, n) => { for (let i = 1; i <= n; i++) pts.push([lat0 + (lat1 - lat0) * i / n, lng0 + (lng1 - lng0) * i / n, t += 1]); };
    go(32.70, -117.20, 32.70, -117.16, 310); go(32.70, -117.16, 32.7006, -117.1596, 6); go(32.7006, -117.1596, 32.7012, -117.16, 6); go(32.7012, -117.16, 32.7012, -117.19, 235); go(32.7012, -117.19, 32.7020, -117.1905, 8); go(32.7020, -117.1905, 32.7028, -117.19, 8); go(32.7028, -117.19, 32.7028, -117.16, 235);
    T.ride = null; for (const p of pts) Overwatch.keep({ ride_id: 'r1', lat: p[0], lng: p[1], recorded_at: new Date(p[2] * 1000).toISOString() });
    const K = T.pts, near = (lat, lng) => K.some((q) => Math.hypot((q[0] - lat) * 110540, (q[1] - lng) * 93600) < 25);
    // how far the kept path strays from the real one
    const dSeg = (p, a, b) => { const ax = (a[1] - p[1]) * 93600, ay = (a[0] - p[0]) * 110540, dx = (b[1] - a[1]) * 93600, dy = (b[0] - a[0]) * 110540, L = dx * dx + dy * dy, u = L ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L)) : 0; return Math.hypot(ax + u * dx, ay + u * dy); };
    let worst = 0; for (const p of pts) { let m = 1e9; for (let i = 0; i < K.length - 1; i++) m = Math.min(m, dSeg(p, K[i], K[i + 1])); worst = Math.max(worst, m); }
    const straight = K.filter((q) => Math.abs(q[0] - 32.70) < 1e-5 && q[1] < -117.165).length;
    return { fed: pts.length, kept: K.length, hairpin: near(32.7006, -117.1596), sbend: near(32.7020, -117.1905), worst: Math.round(worst), straight, sorted: K.every((q, i) => !i || q[2] > K[i - 1][2]) }; });
  check('a long path with no signal is cut to 200 points by dropping what matters least: the hairpin and the S-bend keep their points', tr.fed > 780 && tr.kept === 200 && tr.hairpin && tr.sbend && tr.sorted, tr);
  check('…the kept path is never more than a few metres from the one ridden (the old every-other-point thinning cut corners)', tr.worst <= 8, tr.worst);
  check('…the points saved come off the straights', tr.straight < 80, tr.straight);
  check('no page errors (trail)', errs.length === 0, errs); await ctx.close();

  /* ===== 5. diagnostics and replay ===== */
  ({ ctx, pg, errs, net } = await open());
  await home(pg); await ride(pg); await pg.waitForTimeout(1500);
  const d0 = await E(pg, () => { const c = document.getElementById('st-diag'); return { there: !!c, off: c && !c.checked, txt: c && c.closest('label').nextElementSibling.textContent, n: Locate.diag.log.length }; });
  check('Settings has RECORD POSITION DIAGNOSTICS, off, and says the file stays on the phone unless the rider shares it, and what is saved to the account while navigating', d0.there && d0.off && /stays on this phone unless you save the file and share it yourself/.test(d0.txt) && /navigating or riding solo, your latest position is also saved to your account \(only you can read it\)/.test(d0.txt) && /deleted when you switch this off/.test(d0.txt) && d0.n === 0, d0);
  for (let i = 0; i < 3; i++) { await E(pg, (i) => __geo.push(32.7157, -117.1611 + i * 0.0002, { speed: 20, heading: 90 }), i); await pg.waitForTimeout(900); }
  await pg.waitForTimeout(2200);
  check('switched off, nothing is recorded', (await E(pg, () => Locate.diag.log.length)) === 0);
  await E(pg, () => { __V.go('settings'); document.getElementById('st-diag').click(); __V.go('ride'); });
  for (let i = 3; i < 9; i++) { await E(pg, (i) => __geo.push(32.7157, -117.1611 + i * 0.0002, { speed: 20, heading: 90 }), i); await pg.waitForTimeout(900); }
  await pg.waitForTimeout(2500);
  const d1 = await E(pg, () => { const f = Locate.diag.file(), fx = f.log.filter((e) => e[0] === 'f'); return { n: f.log.length, fixes: fx.length, sample: fx[fx.length - 1], kind: f.kind, keys: Object.keys(f).join(), note: document.getElementById('st-diag-n').textContent, who: /user|email|name|ride/i.test(JSON.stringify(f.log)) || Object.keys(f).join() !== 'app,kind,v,made,ua,note,log' }; });
  check('switched on, the raw GPS fixes are recorded (time, place, accuracy, speed, heading, source), with a count in Settings', d1.fixes >= 5 && d1.sample.length === 8 && Math.abs(d1.sample[2] - 32.7157) < 1e-4 && /^\d+ ENTRIES$/.test(d1.note) && d1.kind === 'position-diagnostics', d1);
  check('…the file holds positions and nothing saying who: no name, account or ride', !d1.who, d1.keys);
  check('nothing is uploaded by recording', !net.posts.some((p) => p.body && (p.body.log || p.body.diagnostics)));
  // replay: a recorded ride along a road with a bend; 40 s of its fixes are withheld and the estimate is compared with them
  const rp = await E(pg, () => { const log = []; let t = 1795000000000;
    for (let i = 0; i < 30; i++) log.push(['f', t += 1000, 32.7157, +(-117.1700 + i * 0.000214).toFixed(6), 6, 20, 90, 'gps']);          // east at 20 m/s
    for (let i = 1; i <= 40; i++) log.push(['f', t += 1000, +(32.7157 + i * 0.000181).toFixed(6), -117.16358, 6, 20, 0, 'gps']);           // then north
    const line = [[-117.1700, 32.7157], [-117.16358, 32.7157], [-117.16358, 32.7240]];
    return { straight: Locate.replay({ log }, 25, 60), road: Locate.replay({ log }, 25, 60, { line, kind: 'road' }), route: Locate.replay({ log }, 25, 60, { line }) }; });
  check('replay: with the fixes of a 35 s gap withheld, following the road stays within 25 m of the truth; straight on is hundreds of metres out after the bend', rp.road && rp.road.worst <= 25 && rp.road.n >= 30 && rp.straight.worst > 300 && rp.route.worst <= 25, { road: rp.road && [rp.road.median, rp.road.worst], straight: [rp.straight.median, rp.straight.worst] });
  check('…and the circle drawn was honest: on the road, the truth was inside it every time', rp.road.inside === rp.road.n, rp.road.inside + '/' + rp.road.n);
  check('no page errors (diagnostics)', errs.length === 0, errs); await ctx.close();

  /* ===== 6. the diagnostics panel: GPS vs map vs database, confirmed or not ===== */
  ({ ctx, pg, errs, net } = await open());
  await home(pg); await ride(pg); await pg.waitForTimeout(1500);
  const mb = await E(pg, () => { const b = document.getElementById('mn-diag'); return { there: !!b, inMenu: !!(b && b.closest('#sheet')), txt: b && b.textContent, pressed: b && b.getAttribute('aria-pressed'), panel: !!document.getElementById('dg-panel') }; });
  check('the menu has a DIAGNOSTICS switch, off; no panel on the map while it is off', mb.there && mb.inMenu && mb.txt === 'DIAGNOSTICS' && mb.pressed === 'false' && !mb.panel, mb);
  // the server holds a position for this rider about 20 m west of where the phone now is, 8 s old
  net.peer = { user_id: 'me', lat: 32.7157, lng: -117.16131, recorded_at: new Date(Date.now() - 8000).toISOString() };
  await E(pg, () => { __geo.push(32.7157, -117.1611, { speed: 0, heading: 90 }); document.getElementById('mn-diag').click(); });
  await pg.waitForFunction(() => { const p = document.getElementById('dg-panel'); return p && !p.hidden && /m off/.test(p.innerText); }, null, { timeout: 15000 }).catch(() => {});
  const p1 = await E(pg, () => { const p = document.getElementById('dg-panel'), q = (i) => p.querySelector(i).textContent, b = document.getElementById('mn-diag'), ok = document.getElementById('dg-ok').getBoundingClientRect(); return { gps: q('#dg-gps'), map: q('#dg-map'), db: q('#dg-db'), st: q('#dg-st'), btn: q('#dg-ok'), n: q('#dg-n'), menu: b.textContent + '/' + b.getAttribute('aria-pressed'), set: document.getElementById('st-diag').checked, h: ok.height, read: Locate.panel.read() }; });
  check('switched on in the menu (the Settings switch follows): a panel on the map shows the GPS latitude and longitude with its accuracy', p1.menu === 'DIAGNOSTICS ON/true' && p1.set && /^32\.71570, -117\.16110 ±\d+ m$/.test(p1.gps), p1);
  check('…where the app draws the rider on the map, and how far that is from the GPS position', /^32\.7157\d, -117\.1611\d · (AS GPS|ON [A-Z ]+) · \d+ m from GPS$/.test(p1.map) && p1.read.mapOff <= 30, p1.map);
  check('…and the position stored in the database for this rider, compared: how many metres off and how old', /^32\.71570, -117\.16131 · (1[89]|2[0-2]) m off · \d+ s old$/.test(p1.db) && p1.read.dbAge >= 8 && p1.read.dbAge < 40, p1.db);
  check('…NOT CONFIRMED, with a thumb-sized CONFIRM button', p1.st === 'NOT CONFIRMED' && p1.btn === 'CONFIRM' && p1.h >= 44, [p1.st, p1.btn, p1.h]);
  const nt = await E(pg, () => { const n = document.getElementById('dg-note'), r = n.getBoundingClientRect(); return { shown: !n.hidden, txt: n.innerText.replace(/\n+/g, ' | '), right: r.right, left: r.left, bottom: r.bottom, w: innerWidth, h: innerHeight, n: Locate.diag.log.length }; });
  check('a small DATA COLLECTED note sits at the bottom right of the map: how many entries, how many sent to the database, and the latest item', nt.shown && new RegExp('^DATA COLLECTED \\| ' + '\\d+ ENTR(Y|IES) · \\d+ SENT TO DATABASE( · \\d+ WAITING)? \\| LATEST: [A-Z ·]+$').test(nt.txt) && nt.left > nt.w * 0.25 && nt.bottom > nt.h * 0.75 && nt.bottom < nt.h - 90, nt);
  const nn0 = nt.n; await pg.waitForFunction((n) => Locate.diag.log.length > n, nn0, { timeout: 9000 }).catch(() => {}); await pg.waitForFunction((n) => { const m = /^(\d+) ENTR/.exec(document.getElementById('dg-note-n').textContent); return m && +m[1] > n; }, nn0, { timeout: 4000 }).catch(() => {});
  const nt2 = await E(pg, () => ({ txt: document.getElementById('dg-note-n').textContent, n: Locate.diag.log.length, glow: document.getElementById('dg-note').classList.contains('new') || Date.now() - Locate.panel.noteAt < 1500 }));
  check('…it updates by itself as data is added, with a brief glow', parseInt(nt2.txt, 10) > nn0 && parseInt(nt2.txt, 10) <= nt2.n && nt2.glow, nt2);
  await pg.screenshot({ path: path.join(__dirname, 'shots', 'diag-panel.png') });
  await pg.click('#dg-ok'); await pg.waitForTimeout(500);
  const p2 = await E(pg, () => { const p = document.getElementById('dg-panel'), k = Locate.diag.log.filter((e) => e[0] === 'k'); return { st: p.querySelector('#dg-st').textContent, cls: p.querySelector('#dg-st').className, btn: p.querySelector('#dg-ok').textContent, dis: p.querySelector('#dg-ok').disabled, k: k[k.length - 1], nk: k.length }; });
  check('CONFIRM: the panel says ✔ CONFIRMED, and the three positions with their differences are written to the log', p2.st === '✔ CONFIRMED' && p2.cls === 'ok' && p2.dis && p2.nk === 1 && p2.k.length === 11 && Math.abs(p2.k[2] - 32.7157) < 1e-5 && Math.abs(p2.k[8] + 117.16131) < 1e-5 && p2.k[9] >= 18 && p2.k[9] <= 22, p2);
  await pg.waitForTimeout(6000);
  const lg = await E(pg, () => { const L = Locate.diag.log, m = L.filter((e) => e[0] === 'm'), dd = L.filter((e) => e[0] === 'd'); return { m: m.length, last: m[m.length - 1], d: dd.length, dlast: dd[dd.length - 1], note: Locate.diag.file().note }; });
  check('as it runs, the comparison is collected: GPS, map, the distance between them, the distance to the database copy, its age, confirmed or not', lg.m >= 1 && lg.last.length === 10 && lg.last[9] === 1 && lg.last[7] >= 18 && lg.d >= 1 && lg.dlast[6] >= 18 && /m = comparison every 5 s/.test(lg.note) && /k = rider pressed CONFIRM/.test(lg.note), lg);
  check('the map’s roads are read seldom, not every second (reading them all is heavy on a phone): 3 times at most in this whole scenario', (await E(pg, () => Locate.roadReads())) <= 3, await E(pg, () => Locate.roadReads()));
  // riding on: 60 m further, the confirmation no longer stands
  for (const x of [-117.1604, -117.1600, -117.1598]) { await E(pg, (x) => __geo.push(32.7157, x, { speed: 10, heading: 90 }), x); await pg.waitForTimeout(1000); } await pg.waitForTimeout(1500);
  const p3 = await E(pg, () => ({ st: document.querySelector('#dg-st').textContent, btn: document.querySelector('#dg-ok').textContent, m: Locate.diag.log.filter((e) => e[0] === 'm').slice(-1)[0] }));
  check('after moving on it is NOT CONFIRMED again (a confirmation is for that place), and new lines are marked so', p3.st === 'NOT CONFIRMED' && p3.btn === 'CONFIRM', p3);
  check('only this rider’s own row is read back from the database, nothing is written by the panel', net.gets.filter((g) => /^positions/.test(g) && /user_id=eq\.me/.test(g)).length >= 1 && !net.posts.some((p) => p.body && (p.body.log || p.body.confirmed)), net.gets.filter((g) => /user_id=eq\.me/.test(g)).length);
  // not in a group ride: nothing is stored, and the panel says so
  await E(pg, () => { __V.S.solo = true; Locate.panel.dbAt = 0; }); await pg.waitForTimeout(2500);
  // NAVIGATION (no group ride): the phone saves its own latest position to the rider's account and reads it back
  const own = { rows: [], writes: [], dels: 0 };
  await ctx.route('**/rest/v1/diag_positions**', (r) => { const q = r.request(), m = q.method();
    if (m === 'GET') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(own.rows[0] || null) });
    if (m === 'DELETE') { own.dels++; own.rows = []; return r.fulfill({ status: 204, body: '' }); }
    const b = JSON.parse(q.postData() || '{}'); own.writes.push(b); own.rows = [Object.assign({}, b, { lng: b.lng - 0.00011 })];   // the server's copy, as if 10 m west (a stand-in for lag)
    r.fulfill({ status: 201, contentType: 'application/json', body: '[]' }); });
  await E(pg, () => { const S = __V.S; S.ride = null; S.solo = false; S.target = { lat: 32.73, lng: -117.15, label: 'Otay', kind: 'place' }; Locate.panel.dbAt = 0; Locate.panel.db = null; __geo.push(32.7157, -117.1604, { speed: 10, heading: 90 }); });
  await pg.waitForFunction(() => /m off/.test(document.querySelector('#dg-db').textContent), null, { timeout: 20000 }).catch(() => {});
  const nv = await E(pg, () => ({ db: document.querySelector('#dg-db').textContent, d: Locate.diag.log.filter((e) => e[0] === 'd').slice(-1)[0] }));
  check('navigating (no group ride): the DATABASE line works too. The phone saves its own latest GPS position to the rider’s account and reads it back', own.writes.length >= 1 && own.writes[0].user_id === 'me' && Math.abs(own.writes[0].lat - 32.7157) < 1e-4 && /^32\.71570, -117\.1(59|60)\d\d · (9|1[0-2]) m off · \d+ s old$/.test(nv.db) && nv.d[8] === 'nav', { writes: own.writes.length, db: nv.db });
  check('…one row for the rider, written about every 5 s, and only real GPS fixes (never an estimate)', own.writes.every((w) => Object.keys(w).sort().join() === 'accuracy_m,lat,lng,recorded_at,user_id'), own.writes[0]);
  const w0 = own.writes.length; await E(pg, () => { __geo.mode = 'silent'; Overwatch.gps.state = 'lost'; }); await pg.waitForTimeout(6500);
  check('…with the GPS lost nothing is saved', own.writes.length === w0, [w0, own.writes.length]);
  await E(pg, () => { __geo.mode = 'ok'; __geo.push(32.7157, -117.1603, { speed: 10, heading: 90 }); }); await pg.waitForTimeout(800);
  await E(pg, () => { __V.S.target = null; __V.S.nav = null; Locate.panel.dbAt = 0; }); await pg.waitForTimeout(2500);
  check('not riding and not navigating: nothing is saved, and the panel says so', (await E(pg, () => document.querySelector('#dg-db').textContent)) === 'NOT RIDING OR NAVIGATING');
  await E(pg, () => document.getElementById('mn-diag').click()); await pg.waitForTimeout(1500);
  check('switched off in the menu: the panel goes, recording stops, and the copy saved to the account is deleted', own.dels >= 1 && own.rows.length === 0 && await E(pg, () => document.getElementById('dg-panel').hidden && document.getElementById('dg-note').hidden && !Locate.diag.on && !document.getElementById('st-diag').checked && document.getElementById('mn-diag').textContent === 'DIAGNOSTICS'), own.dels);
  check('no page errors (panel)', errs.length === 0, errs); await ctx.close();

  /* ===== 7. the positioning database: reports in, area knowledge out ===== */
  ({ ctx, pg, errs, net } = await open());
  const kb = { rows: [], cells: [], rpc: [] };
  await ctx.route('**/rest/v1/loc_reports**', (r) => { const b = JSON.parse(r.request().postData() || '[]'); kb.rows.push(...(Array.isArray(b) ? b : [b])); r.fulfill({ status: 201, contentType: 'application/json', body: '[]' }); });
  await ctx.route('**/rest/v1/rpc/loc_cells**', (r) => { kb.rpc.push(JSON.parse(r.request().postData() || '{}')); r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(kb.cells) }); });
  await home(pg); await ride(pg); await pg.waitForTimeout(1500);
  await E(pg, () => { window.__toasts = []; const t = document.getElementById('toast'); new MutationObserver(() => { if (!t.hidden && t.textContent && __toasts[__toasts.length - 1] !== t.textContent) __toasts.push(t.textContent); }).observe(t, { childList: true, attributes: true, subtree: true, characterData: true }); });
  await E(pg, () => __geo.push(32.71574, -117.16108, { acc: 6, speed: 0, heading: 90 })); await pg.waitForTimeout(4500);
  check('with DIAGNOSTICS off this phone adds nothing to the database', kb.rows.length === 0, kb.rows.length);
  check('…but it reads the totals for the area around it (every signed-in rider benefits)', kb.rpc.length >= 1 && Math.abs(kb.rpc[0].p_min_lat - (32.7157 - 0.06)) < 0.01 && kb.rpc[0].p_max_lng > kb.rpc[0].p_min_lng, kb.rpc[0]);
  await E(pg, () => document.getElementById('mn-diag').click()); await pg.waitForTimeout(600);
  check('switching it on says what is shared: anonymous notes on GPS quality by area, no name, no exact position', (await E(pg, () => __toasts.join(' | '))).includes('Anonymous notes on GPS quality by area go to the shared positioning database (no name, no exact position)'));
  await E(pg, () => __geo.push(32.71574, -117.16108, { acc: 6, speed: 0, heading: 90 })); await pg.waitForFunction(() => Locate.kb.sent >= 1, null, { timeout: 9000 }).catch(() => {});
  const r0 = kb.rows[0] || {};
  check('a good fix is reported as "ok" for its map square (3 decimals, about 110 m): no rider, no ride, no exact position', kb.rows.length === 1 && r0.kind === 'ok' && r0.cell_lat === 32.716 && r0.cell_lng === -117.161 && Object.keys(r0).sort().join() === 'acc_m,cell_lat,cell_lng,kind,off_m', r0);
  await E(pg, () => __geo.push(32.71576, -117.16106, { acc: 6, speed: 0, heading: 90 })); await pg.waitForTimeout(4500);
  check('…once per square: the same square is not reported again for 10 minutes', kb.rows.length === 1, kb.rows.length);
  await pg.waitForTimeout(1200); check('the DATA COLLECTED note counts what went to the database', /· 1 SENT TO DATABASE/.test(await E(pg, () => document.getElementById('dg-note-n').textContent)), await E(pg, () => document.getElementById('dg-note-n').textContent));
  await pg.click('#dg-ok'); await pg.waitForFunction(() => Locate.kb.sent >= 2, null, { timeout: 9000 }).catch(() => {});
  const rc = kb.rows.find((r) => r.kind === 'confirm');
  check('CONFIRM adds a "confirm" report with how far the map was from GPS', rc && rc.cell_lat === 32.716 && rc.off_m != null && rc.off_m <= 30, rc);
  // GPS lost while moving
  await E(pg, () => { Overwatch.tune.probeMs = 6000; }); for (let i = 0; i < 4; i++) { await E(pg, (i) => __geo.push(32.7157, -117.1611 + i * 0.0002, { acc: 6, speed: 20, heading: 90 }), i); await pg.waitForTimeout(1000); }
  await E(pg, () => { __geo.mode = 'silent'; }); await pg.waitForFunction(() => Overwatch.gps.state === 'lost', null, { timeout: 20000 }).catch(() => {}); await pg.waitForTimeout(4500);
  const rl2 = kb.rows.filter((r) => r.kind === 'lost');
  check('losing GPS adds one "lost" report for the square where it went', rl2.length === 1 && Math.abs(rl2[0].cell_lat - 32.716) < 1e-9, rl2);
  await E(pg, () => { __geo.mode = 'ok'; __geo.push(32.7157, -117.1590, { acc: 6, speed: 0, heading: 90 }); }); await pg.waitForTimeout(900);
  // no signal: kept on the phone, sent later
  await ctx.setOffline(true); const n0 = kb.rows.length;
  await E(pg, () => { __geo.push(32.7300, -117.1500, { acc: 6, speed: 0, heading: 90 }); }); await pg.waitForTimeout(4500);
  const pend = await E(pg, () => ({ n: Locate.kb.pend.length, ls: JSON.parse(localStorage.getItem('locPend') || '[]').length }));
  await ctx.setOffline(false); await pg.waitForFunction(() => Locate.kb.pend.length === 0, null, { timeout: 12000 }).catch(() => {});
  check('with no signal a report waits on the phone and goes when the signal is back', kb.rows.length >= n0 + pend.n && pend.n >= 1 && pend.ls >= 1 && (await E(pg, () => Locate.kb.pend.length)) === 0, { pend, sent: kb.rows.length - n0 });
  check('no page errors (reports)', errs.length === 0, errs); await ctx.close();

  // OUT: an area where riders keep losing GPS
  ({ ctx, pg, errs, net } = await open());
  kb.rows = []; kb.rpc = [];
  kb.cells = [{ lat: 32.716, lng: -117.161, n: 4, ok: 1, weak: 0, lost: 3, confirmed: 0, acc: 9, off_m: null }, { lat: 32.716, lng: -117.160, n: 2, ok: 0, weak: 1, lost: 0, confirmed: 1, acc: 30, off_m: 4 }, { lat: 32.740, lng: -117.150, n: 20, ok: 19, weak: 1, lost: 0, confirmed: 0, acc: 7, off_m: null }];
  await ctx.route('**/rest/v1/loc_reports**', (r) => { const b = JSON.parse(r.request().postData() || '[]'); kb.rows.push(...(Array.isArray(b) ? b : [b])); r.fulfill({ status: 201, contentType: 'application/json', body: '[]' }); });
  await ctx.route('**/rest/v1/rpc/loc_cells**', (r) => { kb.rpc.push(1); r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(kb.cells) }); });
  await E(pg, () => { window.__toasts = []; const t = document.getElementById('toast'); new MutationObserver(() => { if (!t.hidden && t.textContent && __toasts[__toasts.length - 1] !== t.textContent) __toasts.push(t.textContent); }).observe(t, { childList: true, attributes: true, subtree: true, characterData: true }); __geo.pos.lat = 32.7400; __geo.pos.lng = -117.1500; });
  await home(pg); await ride(pg); await pg.waitForTimeout(1500);
  await E(pg, () => __geo.push(32.7400, -117.1500, { acc: 6, speed: 10, heading: 180 })); await pg.waitForFunction(() => Locate.kb.cells.size === 3, null, { timeout: 9000 }).catch(() => {}); await pg.waitForTimeout(2500);
  const z0 = await E(pg, () => ({ weak: Locate.kb.weak(32.7400, -117.1500), flag: Overwatch.zoneWeak, toasts: __toasts.filter((t) => /lose GPS/.test(t)).length, cached: !!localStorage.getItem('locCells') }));
  check('an area with good reports is not a weak-GPS area (and the totals are kept on the phone for use offline)', z0.weak === false && !z0.flag && z0.toasts === 0 && z0.cached, z0);
  await E(pg, () => __geo.push(32.71574, -117.16108, { acc: 6, speed: 10, heading: 90 })); await pg.waitForFunction(() => Overwatch.zoneWeak === true, null, { timeout: 9000 }).catch(() => {}); await pg.waitForFunction(() => __toasts.some((t) => /Riders often lose GPS/.test(t)), null, { timeout: 9000 }).catch(() => {});
  const z1 = await E(pg, () => ({ around: Locate.kb.around(32.71574, -117.16108), flag: Overwatch.zoneWeak, toasts: __toasts.filter((t) => /Riders often lose GPS around here/.test(t)) }));
  check('where riders keep losing GPS (4 poor or lost of 6 reports, neighbouring squares counted) the app knows, with DIAGNOSTICS off too', z1.flag === true && z1.around.n === 6 && z1.around.lost === 3 && z1.around.weak === 1, z1.around);
  check('…and says so once on the way in', z1.toasts.length === 1, z1.toasts);
  const rk = await E(pg, () => { const c = { lat: 32.7157, lng: -117.1611, speed: 20, heading: 90, acc: 6, age: 110, line: [[-117.17, 32.7157], [-117.10, 32.7157]], kind: 'road' }; return { plain: Overwatch.reckon(c), zone: Overwatch.reckon(Object.assign({ zone: true }, c)) }; });
  check('…there an estimate along the road is trusted half as long again before it stops and asks (110 s: stopped elsewhere, still going here)', rk.plain.hold === true && rk.zone.hold === false && rk.zone.lng > rk.plain.lng, { plain: rk.plain.hold, zone: rk.zone.hold });
  await E(pg, () => document.getElementById('mn-diag').click()); await pg.waitForFunction(() => { const a = document.getElementById('dg-area'); return a && /REPORTS/.test(a.textContent); }, null, { timeout: 8000 }).catch(() => {});
  check('the diagnostics panel shows the area’s totals', (await E(pg, () => document.getElementById('dg-area').textContent)) === '6 REPORTS · GPS LOST 3 · POOR 1 · CONFIRMED 1 · WEAK GPS AREA', await E(pg, () => document.getElementById('dg-area').textContent));
  await pg.screenshot({ path: path.join(__dirname, 'shots', 'diag-area.png') });
  check('no page errors (area)', errs.length === 0, errs); await ctx.close();

  /* ===== 8. continuous calibration: the estimate tests itself against good GPS ===== */
  {
  ({ ctx, pg, errs, net } = await open());
  const cal = { rows: [] };
  await ctx.route('**/rest/v1/loc_calib**', (r) => { const b = JSON.parse(r.request().postData() || '[]'); cal.rows.push(...(Array.isArray(b) ? b : [b])); r.fulfill({ status: 201, contentType: 'application/json', body: '[]' }); });
  await ctx.route('**/rest/v1/rpc/loc_calib_stats**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ mode: 'line', unsteady: false, n: 500, p90: 1.5, median_err: 40 }, { mode: 'route', unsteady: false, n: 50, p90: 2.5, median_err: 30 }]) }));
  await home(pg); await ride(pg); await pg.waitForTimeout(1500);
  // a straight road east; the rider goes along it at a steady 20 m/s with good GPS
  await E(pg, () => { Locate.roads = () => [[[-117.20, 32.7157], [-117.10, 32.7157]]]; Locate.cal.HZ = [6, 12]; localStorage.removeItem('locCal'); Locate.cal.own = {}; });
  const drive = async (n, from) => { for (let i = 0; i < n; i++) { await E(pg, (x) => __geo.push(32.7157, x, { acc: 5, speed: 20, heading: 90 }), -117.1700 + (from + i) * 0.000214); await pg.waitForTimeout(1000); } };
  await drive(16, 0);
  check('with DIAGNOSTICS off the app does not test itself or collect anything', (await E(pg, () => Locate.cal.n)) === 0 && cal.rows.length === 0);
  await E(pg, () => document.getElementById('mn-diag').click());
  await drive(26, 16);
  const c1 = await E(pg, () => { const L = Locate.diag.log.filter((e) => e[0] === 's'); return { n: Locate.cal.n, own: Locate.cal.own, s: L[L.length - 1], ages: [...new Set(L.map((e) => e[4]))].sort((a, b) => a - b), worst: Math.max(...L.map((e) => e[5])), modes: [...new Set(L.map((e) => e[2]))], cal: document.getElementById('dg-cal').textContent, note: document.getElementById('dg-note-n').textContent }; });
  check('switched on, with good GPS it tests itself continuously: "had the GPS gone 6 or 12 s ago, where would I have put the rider?" against where they really are', c1.n >= 3 && c1.ages.join() === '6,12' && c1.modes.join() === 'road' && c1.s.length === 8, { n: c1.n, s: c1.s });
  check('…riding steadily along a road the estimate is within a few metres of the truth', c1.worst <= 25, c1.worst);
  check('the panel shows the calibration it is building, and the DATA COLLECTED note counts the self-tests', /^ROAD ×\d\.\d · \d+\/20$/.test(c1.cal) && /· \d+ SELF-TESTS$/.test(c1.note), [c1.cal, c1.note]);
  await E(pg, () => Locate.cal.flush()); await pg.waitForFunction(() => Locate.cal.sent >= 1, null, { timeout: 8000 }).catch(() => {});
  const cr0 = cal.rows[0] || {};
  check('the samples go to the positioning database as figures only: how it estimated, how old, how far out, how big the circle. No place, no rider, no ride', cal.rows.length >= 3 && Object.keys(cr0).sort().join() === 'acc_m,age_s,err_m,mode,speed,unsteady' && cr0.mode === 'road' && cr0.unsteady === false && [6, 12].includes(cr0.age_s), cr0);
  // what the samples do
  const k = await E(pg, async () => { const C = Locate.cal, out = {}; out.few = C.k('road', false);
    C.own['road:s'] = Array.from({ length: 30 }, (_, i) => (i < 28 ? 0.6 : 2)); out.tight = C.k('road', false);       // 9 in 10 well inside: a smaller circle would do
    C.own['road:s'] = Array.from({ length: 30 }, (_, i) => (i < 20 ? 0.8 : 1.8)); out.wide = C.k('road', false);       // 1 in 3 outside: it must be bigger
    C.own['road:s'] = Array(30).fill(9); out.cap = C.k('road', false); C.own['road:s'] = Array(30).fill(0.1); out.floor = C.k('road', false);
    C.allAt = 0; await C.load(); out.pooled = C.k('line', false); out.pooledFew = C.k('route', false); out.none = C.k('group', true); return out; });
  check('under 20 samples of a kind nothing changes; after that the circle is scaled so the truth is inside 9 times in 10', k.few === 1 && Math.abs(k.tight - 0.6) < 1e-9 && Math.abs(k.wide - 1.8) < 1e-9, k);
  check('…never less than half or more than 3 times the built-in size', k.cap === 3 && k.floor === 0.5, [k.cap, k.floor]);
  check('a phone with no samples of its own uses everyone’s pooled result (when there are 200 or more), else the built-in size', k.pooled === 1.5 && k.pooledFew === 1 && k.none === 1, k);
  // and it reaches the circle that is drawn
  await E(pg, () => { Locate.cal.own['road:s'] = Array(30).fill(2); Overwatch.tune.probeMs = 6000; __geo.mode = 'silent'; });
  await pg.waitForFunction(() => Overwatch.gps.state === 'lost' && Overwatch.gps.est && Overwatch.gps.est.age >= 10, null, { timeout: 30000 }).catch(() => {});
  const e8 = await E(pg, () => { const g = Overwatch.gps, f = Overwatch.lastFix().coords, age = (Date.now() - g.fixT) / 1000; return { acc: g.est.acc, mode: g.est.mode, built: Math.round(f.accuracy + 0.35 * f.speed * age), base: f.accuracy }; });
  check('when the GPS really goes, the circle drawn is the calibrated one (here twice the built-in growth)', e8.mode === 'road' && Math.abs(e8.acc - (e8.base + (e8.built - e8.base) * 2)) <= 25 && e8.acc > e8.built * 1.5, e8);
  // the recording survives the app being closed
  const keep = await E(pg, () => { Locate.diag.keep(); const k = JSON.parse(localStorage.getItem('dgLog') || '[]'); return { n: Locate.diag.log.length, kept: k.length, max: Locate.diag.MAX }; });
  await pg.reload(); await pg.waitForFunction(() => window.Locate && window.__V, null, { timeout: 20000 }); await pg.waitForTimeout(1500);
  const back = await E(pg, () => ({ n: Locate.diag.log.length, on: Locate.diag.on, own: Object.keys(Locate.cal.own).length }));
  check('the recording is kept on the phone through a reload (20,000 entries at most) and carries on', keep.kept === keep.n && keep.n > 20 && keep.max === 20000 && back.n >= keep.n && back.on, { keep, back });
  check('no page errors (calibration)', errs.length === 0, errs); await ctx.close();

  }
  await b.close();
  const ok = results.filter(Boolean).length; console.log(ok + '/' + results.length + ' passed'); process.exit(ok === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
