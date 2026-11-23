// Tracking through gaps (js/track.js, js/overwatch.js): the path ridden with no signal is kept and sent when the signal
// is back, and drawn for the group; a silent rider gets a LIKELY HERE pin on the route; with no GPS the rider's own marker
// follows the route (or the compass). GPS is a controllable fake; the network is mocked; nothing real is written.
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

  /* ===== 1. no signal in a ride: the path is kept, and sent when the signal is back ===== */
  let { ctx, pg, errs, net } = await open();
  await home(pg); await ride(pg); await pg.waitForTimeout(2500);
  await E(pg, () => { window.__toasts = []; const t = document.getElementById('toast'); new MutationObserver(() => { if (!t.hidden && t.textContent && __toasts[__toasts.length - 1] !== t.textContent) __toasts.push(t.textContent); }).observe(t, { childList: true, attributes: true, subtree: true, characterData: true }); });
  await ctx.setOffline(true); await pg.waitForTimeout(300); const before = net.posts.length;
  for (let i = 1; i <= 9; i++) { await E(pg, (i) => __geo.push(32.7157 + i * 0.0005, -117.1611, { speed: 25, heading: 0 }), i); await pg.waitForTimeout(2200); }   // ~55 m every 2.2 s, north
  const gap = await E(pg, () => ({ n: Overwatch.trail.pts.length, ride: Overwatch.trail.ride, kept: (JSON.parse(localStorage.getItem('owTrail') || 'null') || {}).pts, pend: !!Overwatch.sync.pending }));
  check('no signal: nothing is sent, and the positions that could not go are kept on the phone (also through a reload)', net.posts.length === before && gap.n >= 5 && gap.ride === 'r1' && gap.kept && gap.kept.length >= 4 && gap.pend, { n: gap.n, kept: gap.kept && gap.kept.length });
  await E(pg, () => __V.go('settings')); await pg.waitForFunction(() => { const p = document.getElementById('ow-panel'); return p && /points of your path/.test(p.innerText); }, null, { timeout: 6000 }).catch(() => {});
  const pan = await E(pg, () => { const p = document.getElementById('ow-panel'); return p ? p.innerText : ''; });
  check('Settings → OVERWATCH says how many points of the path are waiting', /\d+ points of your path kept to send/.test(pan), pan.slice(0, 400).replace(/\n/g, ' | '));
  await E(pg, () => __V.go('ride'));
  await ctx.setOffline(false); await pg.waitForFunction(() => Overwatch.sync.trailsSent >= 1, null, { timeout: 15000 }).catch(() => {}); await pg.waitForTimeout(600);
  const firstUp = net.posts.slice(before).find((p) => p.body && p.body.trail), tr = (firstUp && firstUp.body.trail) || [];
  const rising = tr.every((q, i) => i === 0 || (q[2] > tr[i - 1][2] && q[0] > tr[i - 1][0]));
  check('signal back: the first position that gets through carries the path (points in order, each with its time)', tr.length >= 5 && rising && Math.abs(tr[0][1] + 117.1611) < 1e-4 && tr[0][2] > 1.7e9 && firstUp.body.lat > tr[tr.length - 1][0] - 1e-6, { n: tr.length, first: tr[0], last: tr[tr.length - 1] });
  await E(pg, () => __geo.push(32.7210, -117.1611, { speed: 25, heading: 0 })); await pg.waitForTimeout(2600);
  await E(pg, () => __geo.push(32.7216, -117.1611, { speed: 25, heading: 0 })); await pg.waitForTimeout(1500);
  const after = net.posts.slice(before).filter((p) => p.ok), withT = after.filter((p) => p.body && p.body.trail).length;
  const st = await E(pg, () => ({ n: Overwatch.trail.pts.length, ls: localStorage.getItem('owTrail'), toasts: __toasts }));
  check('…it is sent once: later positions go without it, and the phone’s copy is cleared', withT === 1 && after.length >= 2 && st.n === 0 && (st.ls === 'null' || st.ls == null), { withT, sent: after.length, n: st.n });
  check('…and the rider is told the path was sent', st.toasts.some((t) => /Signal is back\. The path you rode with no signal was sent to your group/.test(t)), st.toasts);
  // sharing switched off (a hidden position) drops a kept path, and clears the one on the server
  await ctx.setOffline(true); await pg.waitForTimeout(300);
  for (let i = 1; i <= 4; i++) { await E(pg, (i) => __geo.push(32.7216 + i * 0.0005, -117.1611, { speed: 25, heading: 0 }), i); await pg.waitForTimeout(2200); }
  const kept2 = await E(pg, () => Overwatch.trail.pts.length);
  const n0 = net.posts.length;
  await E(pg, () => { Overwatch.sendPosition({ ride_id: 'r1', user_id: 'me', lat: 0, lng: 0, accuracy_m: -1, recorded_at: new Date().toISOString() }); });
  await ctx.setOffline(false); await pg.waitForTimeout(2500);
  const hid = net.posts.slice(n0).find((p) => p.body && p.body.accuracy_m === -1);
  check('hiding your position drops the kept path: it is never sent, and the one on the server is cleared', kept2 >= 2 && (await E(pg, () => Overwatch.trail.pts.length)) === 0 && hid && hid.body.trail === null && !net.posts.slice(n0).some((p) => p.body && Array.isArray(p.body.trail)), { kept2, hid: hid && hid.body });
  check('no page errors (signal)', errs.length === 0, errs); await ctx.close();

  /* ===== 2. server errors (signal there, uploads failing): the same ===== */
  ({ ctx, pg, errs, net } = await open());
  await home(pg); await ride(pg); await pg.waitForTimeout(2500);
  net.fail = true; const b2 = net.posts.length;
  for (let i = 1; i <= 7; i++) { await E(pg, (i) => __geo.push(32.7157, -117.1611 + i * 0.0006, { speed: 25, heading: 90 }), i); await pg.waitForTimeout(2200); }
  net.fail = false; await pg.waitForFunction(() => Overwatch.sync.trailsSent >= 1, null, { timeout: 40000 }).catch(() => {});
  const up2 = net.posts.slice(b2).find((p) => p.ok && p.body && p.body.trail);
  check('uploads failing (server trouble): the positions that failed are kept too, and go with the first one that works', up2 && up2.body.trail.length >= 3, up2 && up2.body.trail.length);
  check('no page errors (failing)', errs.length === 0, errs); await ctx.close();

  /* ===== 3. the group sees it: another rider’s path drawn as a dashed line ===== */
  ({ ctx, pg, errs, net } = await open());
  await home(pg); await ride(pg); await pg.waitForTimeout(2500);
  await E(pg, () => { window.__toasts = []; const t = document.getElementById('toast'); new MutationObserver(() => { if (!t.hidden && t.textContent && __toasts[__toasts.length - 1] !== t.textContent) __toasts.push(t.textContent); }).observe(t, { childList: true, attributes: true, subtree: true, characterData: true }); });
  await E(pg, () => { const n = Math.round(Date.now() / 1000), tr = []; for (let i = 0; i < 8; i++) tr.push([32.7157 + i * 0.001, -117.16, n - 400 + i * 50]);
    __V.S.positions.set('lead', { ride_id: 'r1', user_id: 'lead', lat: 32.7232, lng: -117.16, speed_mph: 40, heading: 0, accuracy_m: 6, recorded_at: new Date().toISOString(), _rx: Date.now(), trail: tr }); Track.tick(); });
  await pg.waitForTimeout(800); await E(pg, () => Track.tick());
  const seen = await E(pg, () => { const m = __V.S.map.map, src = m.getSource('tk-trails'), d = src && (src._data || src.serialize().data); return { trails: Track.trails, layer: !!m.getLayer('tk-trail'), dash: m.getLayer('tk-trail') && m.getPaintProperty('tk-trail', 'line-dasharray'), n: d && d.features && d.features.length, pts: d && d.features && d.features[0] && d.features[0].geometry.coordinates.length, toasts: __toasts }; });
  check('another rider’s path with no signal is drawn on the map as a dashed line, joined to where they are now', seen.trails === 1 && seen.layer && Array.isArray(seen.dash) && seen.n === 1 && seen.pts === 9, seen);
  check('…and the group is told once: MARCUS is back in signal', seen.toasts.filter((t) => /Marcus is back in signal\. The dashed line is where they rode with no signal \(6 min\)/.test(t)).length === 1, seen.toasts);
  await pg.screenshot({ path: path.join(__dirname, 'shots', 'track-trail.png') });
  await E(pg, () => { const p = __V.S.positions.get('lead'); p.trail = p.trail.map((q) => [q[0], q[1], q[2] - 3600]); Track.tick(); }); await pg.waitForTimeout(300);
  check('after 30 minutes the line is taken away', (await E(pg, () => { const s = __V.S.map.map.getSource('tk-trails'), d = s._data || s.serialize().data; return Track.trails + ':' + d.features.length; })) === '0:0');
  await E(pg, () => { const p = __V.S.positions.get('lead'); p.trail = [[999, 5, 1], 'x', [32.7, -117.16, Math.round(Date.now() / 1000)]]; Track.tick(); });
  check('a broken path from another phone is ignored, not drawn', (await E(pg, () => Track.trails)) === 0);

  /* ===== 4. a silent rider: LIKELY HERE on the route ===== */
  await E(pg, () => { const S = __V.S; S.ride.route_geojson = { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[-117.17, 32.7157], [-117.15, 32.7157], [-117.15, 32.74]] } };
    S.positions.set('lead', { ride_id: 'r1', user_id: 'lead', lat: 32.7157, lng: -117.165, speed_mph: 40, heading: 90, accuracy_m: 6, recorded_at: new Date(Date.now() - 60000).toISOString(), _rx: Date.now() - 60000 }); Track.tick(); });
  await pg.waitForTimeout(400);
  const gh = await E(pg, () => { const g = (Track.glist || [])[0], el = document.querySelector('.tk-ghost'); return { n: Track.ghosts, g, txt: el && el.textContent, aria: el && el.getAttribute('aria-label') }; });
  // 40 mph for 60 s = 1,073 m east of -117.165 at this latitude: about -117.1535
  check('a rider not heard from for a minute, who was riding the route at 40 mph: a faint pin about 1 km further along it', gh.n === 1 && gh.g && Math.abs(gh.g.lng + 117.1535) < 0.0012 && Math.abs(gh.g.lat - 32.7157) < 1e-4, gh.g);
  check('…marked as a guess: “?”, the name, LIKELY HERE, and it says so to a screen reader', /\?MARCUSLIKELY HERE/.test(gh.txt || '') && /This is a guess/.test(gh.aria || ''), gh);
  await pg.screenshot({ path: path.join(__dirname, 'shots', 'track-ghost.png') });
  await E(pg, () => { const p = __V.S.positions.get('lead'); p._rx = Date.now() - 200000; Track.tick(); }); await pg.waitForTimeout(200);
  const gh2 = await E(pg, () => (Track.glist || [])[0]);
  // 200 s at 17.9 m/s = 3,576 m: 1,405 m to the corner, the rest north
  check('…it follows the route round the bend (not straight on)', gh2 && Math.abs(gh2.lng + 117.15) < 1e-4 && gh2.lat > 32.73 && gh2.lat < 32.74, gh2);
  await E(pg, () => { const p = __V.S.positions.get('lead'); p._rx = Date.now() - 5000; Track.tick(); });
  check('heard from again: the guess goes away', (await E(pg, () => Track.ghosts + ':' + document.querySelectorAll('.tk-ghost').length)) === '0:0');
  await E(pg, () => { const p = __V.S.positions.get('lead'); p._rx = Date.now() - 90000; p.speed_mph = 0; Track.tick(); });
  check('a rider who was stopped gets no guess (they are where they were last seen)', (await E(pg, () => Track.ghosts)) === 0);
  await E(pg, () => { const p = __V.S.positions.get('lead'); p.speed_mph = 40; p.lat = 32.73; p.lng = -117.20; Track.tick(); });
  check('…nor one who was off the route', (await E(pg, () => Track.ghosts)) === 0);
  await E(pg, () => { const p = __V.S.positions.get('lead'); p.lat = 32.7157; p.lng = -117.165; p._rx = Date.now() - 15 * 60000; Track.tick(); });
  check('…and after 10 minutes it stops guessing', (await E(pg, () => Track.ghosts)) === 0);
  check('no page errors (group)', errs.length === 0, errs); await ctx.close();

  /* ===== 5. no GPS: the rider’s own marker follows the route ===== */
  ({ ctx, pg, errs, net } = await open());
  await home(pg); await ride(pg); await pg.waitForTimeout(2000);
  // the route: east along 32.7157 to -117.1590, then north
  await E(pg, () => { __V.S.ride.route_geojson = { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[-117.1640, 32.7157], [-117.1590, 32.7157], [-117.1590, 32.7300]] } }; __geo.mode = 'ok'; Overwatch.tune.probeMs = 6000; });
  for (let i = 0; i < 4; i++) { await E(pg, (i) => __geo.push(32.7157, -117.1611 + i * 0.0002, { speed: 20, heading: 90 }), i); await pg.waitForTimeout(1000); }
  const p0 = net.posts.length;
  await E(pg, () => { __geo.mode = 'silent'; });
  await pg.waitForFunction(() => Overwatch.gps.state === 'lost' && Overwatch.gps.est && Overwatch.gps.est.age >= 12, null, { timeout: 30000 }).catch(() => {});
  const e1 = await E(pg, () => ({ est: Overwatch.gps.est, cls: document.body.classList.contains('ow-est'), chip: (document.getElementById('ow-chip') || {}).textContent, me: __V.S.me && { lat: __V.S.me.lat, lng: __V.S.me.lng } }));
  // 20 m/s for 12 s+ = 240 m+: about 140 m to the corner, the rest north
  check('GPS lost on a route: the marker carries on along the road and round the bend (north after the corner, not straight on east)', e1.est && e1.est.mode === 'route' && Math.abs(e1.est.lng + 117.1590) < 1e-4 && e1.est.lat > 32.7163 && Math.abs(e1.est.heading) < 2, e1.est);
  check('…dimmed, with a circle that grows with the distance guessed, and the chip says ESTIMATING ALONG ROUTE', e1.cls && e1.est.acc >= 60 && /^GPS LOST · ESTIMATING ALONG ROUTE \(\d+ s\)$/.test(e1.chip), { acc: e1.est.acc, chip: e1.chip });
  const sentEst = net.posts.slice(p0).filter((p) => p.body && p.body.lat > 32.7160).length;
  check('…an estimate is only drawn: the rider’s real position is unchanged and nothing guessed is sent to the group', e1.me && Math.abs(e1.me.lat - 32.7157) < 1e-4 && sentEst === 0, { me: e1.me, sentEst });
  await pg.screenshot({ path: path.join(__dirname, 'shots', 'track-est-route.png') });
  await E(pg, () => { Overwatch.est.routeMax = 14; }); await pg.waitForTimeout(3500);
  const e2 = await E(pg, () => ({ est: Overwatch.gps.est, chip: (document.getElementById('ow-chip') || {}).textContent }));
  check('past what can honestly be guessed it stops moving the marker and says LAST ESTIMATE … AGO', e2.est && e2.est.hold && /^GPS LOST · LAST ESTIMATE \d+ S AGO$/.test(e2.chip), { chip: e2.chip, est: e2.est });
  const heldAt = e2.est && e2.est.lat; await pg.waitForTimeout(2200);
  check('…the marker stays put while the circle keeps growing', (await E(pg, (h) => Overwatch.gps.est && Overwatch.gps.est.lat === h && Overwatch.gps.est.acc, heldAt)) > e2.est.acc);
  await E(pg, () => { __geo.mode = 'ok'; __geo.push(32.7200, -117.1590, { speed: 20, heading: 0 }); }); await pg.waitForTimeout(900);
  check('the first real fix ends the estimate', await E(pg, () => !Overwatch.gps.est && Overwatch.gps.state === 'ok' && !document.body.classList.contains('ow-est')));
  check('no page errors (route)', errs.length === 0, errs); await ctx.close();

  /* ===== 6. no GPS and no route: straight on, and the compass bends it ===== */
  ({ ctx, pg, errs, net } = await open());
  await home(pg); await ride(pg); await pg.waitForTimeout(2000);
  await E(pg, () => { Locate.roads = () => []; });   // and no road found on the map (that case is in tests/locate.js)
  await E(pg, () => { __geo.mode = 'ok'; Overwatch.tune.probeMs = 6000; });
  for (let i = 0; i < 4; i++) { await E(pg, (i) => __geo.push(32.7157, -117.1611 + i * 0.0002, { speed: 20, heading: 90 }), i); await pg.waitForTimeout(1000); }
  await E(pg, () => { __geo.mode = 'silent'; });
  await pg.waitForFunction(() => Overwatch.gps.state === 'lost' && Overwatch.gps.est, null, { timeout: 30000 }).catch(() => {});
  const c0 = await E(pg, () => Overwatch.gps.est);
  check('no route: straight on along the last heading (east)', c0 && c0.mode === 'line' && c0.lng > -117.1605 && Math.abs(c0.lat - 32.7157) < 1e-5, c0);
  // the phone's compass: first reading, then a quarter turn to the right (east → south)
  const ev = (a) => E(pg, (a) => { const e = new Event('ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation'); e.absolute = true; e.alpha = a; window.dispatchEvent(e); }, a);
  await ev(270); await pg.waitForTimeout(1200); await ev(180); await pg.waitForTimeout(3300);
  const c1 = await E(pg, () => Overwatch.gps.est);
  check('…where the phone has a compass, a turn it feels bends the path from there (a right turn: now heading south)', c1 && c1.mode === 'compass' && Math.abs(c1.heading - 180) < 2 && c1.lat < c0.lat - 0.0003 && c1.lng >= c0.lng, { c0, c1 });
  check('no page errors (compass)', errs.length === 0, errs); await ctx.close();

  await b.close();
  const ok = results.filter(Boolean).length; console.log(ok + '/' + results.length + ' passed'); process.exit(ok === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
