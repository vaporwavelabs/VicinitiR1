// OVERWATCH scenarios (js/overwatch.js): what happens to position, sharing, live sync and the map when things fail, and
// that each one recovers. GPS is a controllable fake; the network is shaped with Playwright routes; nothing real is written.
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
    // the live link's websocket never opens here (routes do not catch websockets): the link is truly down unless a test says otherwise
    if (!o.ws) await ctx.addInitScript(() => { window.WebSocket = class { constructor() { this.readyState = 0; setTimeout(() => { this.readyState = 3; try { this.onerror && this.onerror(new Event('error')); this.onclose && this.onclose({ code: 1006, reason: '', wasClean: false }); } catch (_) {} }, 50); } send() {} close() { this.readyState = 3; } addEventListener() {} removeEventListener() {} }; window.WebSocket.CONNECTING = 0; window.WebSocket.OPEN = 1; window.WebSocket.CLOSING = 2; window.WebSocket.CLOSED = 3; });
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

  /* ===== 1. app start: position established before anything else ===== */
  let { ctx, pg, errs, net, esri } = await open();
  await pg.waitForTimeout(1500);
  const boot = await E(pg, () => ({ scr: document.querySelector('.screen.active').dataset.screen, gets: __geo.gets, last: JSON.parse(localStorage.getItem('lastPos') || 'null'), state: Overwatch.gps.state, fix: !!Overwatch.lastFix() }));
  check('on app start the phone is asked where it is straight away (still on the log-in screen) and the position is kept', boot.scr === 'login' && boot.gets >= 1 && boot.last && Math.abs(boot.last[0] - 32.7157) < 1e-4 && boot.state === 'ok' && boot.fix, boot);

  /* ===== 2. standing still: a quiet GPS is not a lost GPS ===== */
  await home(pg);
  await E(pg, () => { Overwatch.tune.probeMs = 2500; });
  await pg.waitForTimeout(4000);
  const still = await E(pg, () => ({ probes: Overwatch.gps.probes, state: Overwatch.gps.state, inc: Object.keys(Overwatch.open), subs: Overwatch.subs() }));
  check('standing still: when the GPS goes quiet the watchdog asks for a fix, gets one, and raises no alarm', still.probes >= 1 && still.state === 'ok' && !still.inc.includes('gps') && still.subs >= 1, still);
  await E(pg, () => { __geo.mode = 'silent'; }); await pg.waitForTimeout(4500);
  const still2 = await E(pg, () => ({ state: Overwatch.gps.state, quiet: Overwatch.gps.quiet, inc: Object.keys(Overwatch.open) }));
  check('…even when the phone has nothing new to say, a rider who was not moving is "standing still", not lost', still2.state === 'ok' && still2.quiet && !still2.inc.includes('gps') && (await chip(pg)) === '', still2);

  /* ===== 3. tunnel: GPS lost while moving ===== */
  await E(pg, () => { __geo.mode = 'ok'; Overwatch.tune.probeMs = 7000; });
  for (let i = 0; i < 4; i++) { await E(pg, (i) => __geo.push(32.7157, -117.1611 + i * 0.0002, { speed: 20, heading: 90 }), i); await pg.waitForTimeout(1000); }
  const w0 = await E(pg, () => ({ calls: __geo.watchCalls, lng: Overwatch.lastFix().coords.longitude }));
  await E(pg, () => { __geo.mode = 'silent'; });
  await pg.waitForFunction(() => Overwatch.gps.state === 'lost', null, { timeout: 15000 }).catch(() => {});
  await pg.waitForTimeout(2500);
  const lost = await E(pg, () => ({ state: Overwatch.gps.state, est: Overwatch.gps.est, cls: document.body.classList.contains('ow-est'), inc: Overwatch.open.gps && Overwatch.open.gps.what, calls: __geo.watchCalls, restarts: Overwatch.gps.restarts }));
  const lostChip = await chip(pg);
  check('tunnel: no fix while moving at 20 m/s → GPS LOST, the incident is logged and the GPS stream is restarted', lost.state === 'lost' && lost.inc === 'lost' && lost.calls > w0.calls && lost.restarts >= 1, lost);
  check('…meanwhile the rider’s marker carries on along the last heading (an estimate, dimmed) and the chip says so', lost.est && lost.est.lng > w0.lng && lost.est.acc > 8 && lost.cls && /^GPS LOST · ESTIMATING/.test(lostChip), { est: lost.est, lostChip });
  await pg.screenshot({ path: path.join(__dirname, 'shots', 'ow-gps-lost.png') });
  await E(pg, () => { __geo.mode = 'ok'; __geo.push(32.7157, -117.1590, { speed: 20, heading: 90 }); }); await pg.waitForTimeout(800);
  const back = await E(pg, () => ({ state: Overwatch.gps.state, open: !!Overwatch.open.gps, last: Overwatch.log.filter((x) => x.sys === 'gps').slice(-1)[0], probeMs: Overwatch.tune.probeMs, cls: document.body.classList.contains('ow-est') }));
  check('out of the tunnel: the first fix ends it, the incident is closed with how long it lasted', back.state === 'ok' && !back.open && back.last && back.last.end && back.last.fix && !back.cls, back.last);
  check('feedback: after a stall the watchdog checks sooner on this phone next time', back.probeMs === 6000, back.probeMs);
  check('no page errors (GPS)', errs.length === 0, errs); await ctx.close();

  /* ===== 4. location permission refused ===== */
  ({ ctx, pg, errs, net } = await open({ geo: 'denied' }));
  await pg.waitForTimeout(1500); await home(pg);
  const den = { state: await E(pg, () => Overwatch.gps.state), chip: await chip(pg) };
  check('location refused: the app knows, and says LOCATION OFF · TAP TO FIX', den.state === 'denied' && den.chip === 'LOCATION OFF · TAP TO FIX', den);
  await pg.waitForFunction(() => { const l = document.getElementById('ow-loc'); return l && !l.hidden; }, null, { timeout: 6000 }).catch(() => {});
  const sh = await E(pg, () => { const l = document.getElementById('ow-loc'); return l ? { shown: !l.hidden, h: l.querySelector('h2').textContent, why: l.querySelector('.owl-why').textContent, steps: l.querySelectorAll('li').length, try: l.querySelector('#ow-loc-try').getBoundingClientRect().height, later: !!l.querySelector('#ow-loc-no') } : null; });
  check('a TURN ON LOCATION sheet comes up by itself: why it matters, the steps for this phone, a big TRY AGAIN and NOT NOW', sh && sh.shown && sh.h === 'Turn on location' && /your group can’t see you/.test(sh.why) && sh.steps >= 2 && sh.try >= 48 && sh.later, sh);
  await pg.click('#ow-loc-try'); await pg.waitForTimeout(900);
  check('…TRY AGAIN while it is still refused says so and keeps the steps up', await E(pg, () => !document.getElementById('ow-loc').hidden && /Still off/.test(document.getElementById('ow-loc-st').textContent)));
  await pg.click('#ow-loc-no'); await pg.waitForTimeout(300);
  check('…NOT NOW puts it away, and it does not keep coming back by itself', await E(pg, () => document.getElementById('ow-loc').hidden)); await pg.waitForTimeout(2000);
  check('…(still away a moment later)', await E(pg, () => document.getElementById('ow-loc').hidden));
  // the steps are written for the phone in hand
  const per = await E(pg, () => { const ua = (u, home) => { Object.defineProperty(navigator, 'userAgent', { value: u, configurable: true }); Object.defineProperty(navigator, 'standalone', { value: !!home, configurable: true }); Overwatch.locationHelp(); const t = document.getElementById('ow-loc').innerText; document.getElementById('ow-loc').hidden = true; return t; };
    return { home: ua('Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.6 Mobile/15E148 Safari/604.1', true), chrome: ua('Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/143.0 Mobile/15E148 Safari/604.1', false), android: ua('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Mobile Safari/537.36', false) }; });
  check('iPhone home-screen app: the Safari Websites setting (the one it really uses)', /HOME SCREEN/i.test(per.home) && /Safari Websites/.test(per.home) && /While Using the App/.test(per.home), per.home.slice(0, 160));
  check('iPhone Chrome: Settings → Apps → Chrome → Location', /Apps → Chrome → Location → While Using the App/.test(per.chrome), per.chrome.slice(0, 160));
  check('Android: the lock icon by the address → Permissions → Location → Allow, and the quick-settings Location switch', /Permissions → Location → Allow/.test(per.android) && /Location is on/.test(per.android), per.android.slice(0, 160));
  // tapping the chip asks the phone again first; allowed now -> fixed on the spot, no Settings
  await E(pg, () => { __geo.mode = 'ok'; }); await pg.click('#ow-chip'); await pg.waitForFunction(() => Overwatch.gps.state === 'ok', null, { timeout: 8000 }).catch(() => {});
  check('tapping LOCATION OFF · TAP TO FIX asks the phone again: once it is allowed, that one tap fixes it (the app stays on the map)', await E(pg, () => Overwatch.gps.state === 'ok' && document.querySelector('.screen.active').dataset.screen !== 'settings' && document.getElementById('ow-chip').hidden));
  await E(pg, () => { __geo.mode = 'denied'; Overwatch.restartGps(); }); await pg.waitForFunction(() => Overwatch.gps.state === 'denied', null, { timeout: 8000 }).catch(() => {}); await pg.waitForTimeout(2200);
  await pg.click('#ow-chip'); await pg.waitForTimeout(900);
  check('tapping LOCATION OFF while it is still refused brings the steps back', await E(pg, () => !document.getElementById('ow-loc').hidden)); await pg.click('#ow-loc-no');
  await E(pg, () => __V.go('settings')); await pg.waitForFunction(() => { const p = document.getElementById('ow-panel'); return p && /Location is off/.test(p.innerText); }, null, { timeout: 8000 }).catch(() => {}); await pg.waitForTimeout(300);
  const pan = await E(pg, () => { const p = document.getElementById('ow-panel'); return { scr: document.querySelector('.screen.active').dataset.screen, txt: p ? p.innerText : '' }; });
  check('Settings → OVERWATCH also explains how to turn location back on', pan.scr === 'settings' && /OVERWATCH/.test(pan.txt) && /Location is off for this site/.test(pan.txt) && /Permissions → Location → Allow/.test(pan.txt) && /TRY AGAIN/.test(pan.txt), { scr: pan.scr, txt: pan.txt.slice(0, 200) });
  check('…with a TRY AGAIN button, and no chip sitting on the SETTINGS title', await E(pg, () => { const b = document.getElementById('ow-gps-retry'), c = document.getElementById('ow-chip'); return !!b && b.textContent === 'TRY AGAIN' && b.getBoundingClientRect().height >= 44 && c.hidden; }));
  await pg.click('#ow-gps-retry'); await pg.waitForTimeout(900);
  check('still refused: it stays OFF and says so', (await E(pg, () => Overwatch.gps.state)) === 'denied');
  // the rider allows location in the phone's settings and comes back: no reload needed
  await E(pg, () => { __geo.mode = 'ok'; }); await pg.click('#ow-gps-retry'); await pg.waitForFunction(() => Overwatch.gps.state === 'ok', null, { timeout: 8000 }).catch(() => {});
  const fixd = await E(pg, () => ({ state: Overwatch.gps.state, open: !!Overwatch.open.gps, fix: !!Overwatch.lastFix(), btn: !!document.getElementById('ow-gps-retry'), last: Overwatch.log.filter((x) => x.sys === 'gps').slice(-1)[0] }));
  check('once location is allowed, TRY AGAIN brings it straight back (no reload): GPS OK, the incident closed', fixd.state === 'ok' && !fixd.open && fixd.fix && fixd.last && fixd.last.end, fixd);
  await E(pg, () => { __geo.mode = 'denied'; Overwatch.restartGps(); }); await pg.waitForFunction(() => Overwatch.gps.state === 'denied', null, { timeout: 8000 }).catch(() => {});
  await E(pg, () => { __geo.mode = 'ok'; document.dispatchEvent(new Event('visibilitychange')); }); await pg.waitForFunction(() => Overwatch.gps.state === 'ok', null, { timeout: 8000 }).catch(() => {});
  check('…and by itself when the app comes back to the screen (the rider has just been to the phone’s Settings)', (await E(pg, () => Overwatch.gps.state)) === 'ok');
  await pg.screenshot({ path: path.join(__dirname, 'shots', 'ow-panel-denied.png') });
  await ctx.close();

  /* ===== 5. signal drop in a ride ===== */
  ({ ctx, pg, errs, net } = await open());
  await home(pg); await ride(pg); await pg.waitForTimeout(2500);
  await ctx.setOffline(true); await pg.waitForTimeout(300); const before = net.posts.length;
  for (let i = 1; i <= 6; i++) { await E(pg, (i) => __geo.push(32.7157 + i * 0.0001, -117.1611, { speed: 16, heading: 0 }), i); await pg.waitForTimeout(700); }   // ~11 m every 0.7 s
  const off = { sent: net.posts.length - before, pending: await E(pg, () => !!Overwatch.sync.pending), waiting: await E(pg, () => Overwatch.sync.pending && Overwatch.sync.pending.row.lat), chip: await chip(pg) };
  check('no signal: nothing is sent, only the newest position waits, and the rider is told it will send when back', off.sent === 0 && off.pending && off.chip === 'NO SIGNAL · POSITION SENDS WHEN BACK', off);
  await pg.screenshot({ path: path.join(__dirname, 'shots', 'ow-offline.png') });
  const t0 = Date.now(); await ctx.setOffline(false);
  await pg.waitForFunction((n) => true, before); for (let i = 0; i < 30 && net.posts.length - before < 1; i++) await sleep(100);
  const flush = { ms: Date.now() - t0, n: net.posts.length - before, lat: net.posts[before] && net.posts[before].body && net.posts[before].body.lat, waiting: off.waiting };
  check('signal back: the newest position goes out at once (one upload, not a backlog)', flush.n === 1 && flush.ms < 2500 && flush.lat === off.waiting && flush.lat > 32.7157 + 3 * 0.0001, flush);

  /* ===== 6. slow link: no pile-up, fewer uploads, back to normal after ===== */
  net.delay = 2600; net.maxActive = 0; const s0 = net.posts.length, st0 = Date.now();
  for (let i = 1; i <= 20; i++) { await E(pg, (i) => __geo.push(32.72 + i * 0.0002, -117.1611, { speed: 12, heading: 0 }), i); await pg.waitForTimeout(500); }
  await pg.waitForTimeout(3000);
  const slow = { sent: net.posts.length - s0, secs: Math.round((Date.now() - st0) / 1000), maxActive: net.maxActive, gap: await E(pg, () => Overwatch.sync.gap), rtt: await E(pg, () => Overwatch.sync.rtt), says: await E(pg, () => Overwatch.statuses().map((x) => x.t)) };
  check('2.6 s round trips: one upload at a time (never two in flight), and the app sends less often instead of queueing', slow.maxActive === 1 && slow.sent <= 5 && slow.gap >= 2400 && slow.says.some((x) => /^WEAK SIGNAL · SHARING EVERY \d+ s$/.test(x)), slow);
  net.delay = 0;
  for (let i = 1; i <= 24; i++) { await E(pg, (i) => __geo.push(32.725 + i * 0.0002, -117.1611, { speed: 12, heading: 0 }), i); await pg.waitForTimeout(500); }
  const fast = { gap: await E(pg, () => Overwatch.sync.gap), rtt: await E(pg, () => Overwatch.sync.rtt), says: await E(pg, () => Overwatch.statuses().map((x) => x.t)) };
  check('fast again: the spacing goes back to normal and the warning clears', fast.gap === 0 && !fast.says.some((x) => /WEAK SIGNAL/.test(x)), fast);

  /* ===== 7. server errors: back off, then recover ===== */
  net.fail = true; const f0 = net.posts.length;
  for (let i = 1; i <= 22; i++) { await E(pg, (i) => __geo.push(32.73 + i * 0.0002, -117.1611, { speed: 12, heading: 0 }), i); await pg.waitForTimeout(500); }
  const tries = net.posts.slice(f0).map((p) => p.at), gaps = tries.slice(1).map((t, i) => t - tries[i]);
  const errState = { tries: tries.length, gaps, chip: await chip(pg), inc: await E(pg, () => Overwatch.open.sync && Overwatch.open.sync.what) };
  check('server errors: retries back off (1 s, 2 s, 4 s …) instead of hammering, and the rider is told', tries.length >= 3 && tries.length <= 6 && gaps.every((g, i) => !i || g >= gaps[i - 1] - 400) && gaps[gaps.length - 1] >= 3500 && /CAN’T SHARE POSITION · RETRYING/.test(errState.chip) && errState.inc === 'failing', errState);
  net.fail = false; const r0 = net.posts.length;
  for (let i = 1; i <= 24 && !net.posts.slice(r0).some((p) => p.ok); i++) { await E(pg, (i) => __geo.push(32.735 + i * 0.0002, -117.1611, { speed: 12, heading: 0 }), i); await pg.waitForTimeout(500); }
  await pg.waitForTimeout(600);
  const rec = { ok: net.posts.slice(r0).some((p) => p.ok), open: await E(pg, () => !!Overwatch.open.sync), last: await E(pg, () => Overwatch.log.filter((x) => x.sys === 'sync').slice(-1)[0]) };
  check('server back: the next upload goes through and the incident closes', rec.ok && !rec.open && rec.last && /sent after/.test(rec.last.fix), rec.last);

  /* ===== 8. live link down: the ride is fetched instead ===== */
  net.peer = { lat: 32.7300, lng: -117.1500 };
  net.events = [{ id: 101, ride_id: 'r1', user_id: 'lead', type: 'sos', payload: {}, lat: 32.73, lng: -117.15, created_at: new Date().toISOString() }];
  net.ride = [{ id: 'r1', name: 'Canyon Run', code: 'ABC123', host_id: 'lead', status: 'live', radius_ft: 300, meeting_lat: 32.7157, meeting_lng: -117.1611 }];
  await E(pg, () => { window.__ev = 0; const o = __V.onEvent; __V.onEvent = (e) => { __ev++; return o(e); }; });
  await pg.waitForFunction(() => Overwatch.live.poll && __ev > 0, null, { timeout: 20000 }).catch(() => {});
  await pg.waitForTimeout(7000);   // at least one more fetch: the same SOS must not fire again
  const live = await E(pg, () => ({ poll: Overwatch.live.poll, polls: Overwatch.live.polls, lead: __V.S.positions.get('lead') && [__V.S.positions.get('lead').lat, __V.S.positions.get('lead').lng], ev: __ev, sos: !!__V.S.sos, scr: document.querySelector('.screen.active').dataset.screen }));
  const liveChip = await chip(pg);
  check('live link down (websocket blocked): the app notices and fetches the ride every few seconds instead', live.poll && live.polls >= 2 && /^LIVE LINK DOWN · UPDATING EVERY \d+ s$/.test(liveChip), { live, liveChip });
  check('…other riders keep moving on the map, and an SOS still gets through, exactly once', live.lead && live.lead[0] === 32.73 && live.ev === 1 && live.sos && live.scr === 'emergency', live);
  await E(pg, () => __V.go('ride'));
  await pg.waitForFunction(() => Overwatch.live.resubs >= 1, null, { timeout: 30000 }).catch(() => {});
  const rs = await E(pg, () => ({ resubs: Overwatch.live.resubs, ch: !!__V.S.channel, st: Overwatch.live.st }));
  check('a link that stays down is built again from scratch by itself (after 20 s, then every 30 s)', rs.resubs >= 1 && rs.ch, rs);
  await E(pg, () => __V.go('settings')); await pg.waitForFunction(() => /The ride still updates by fetching/.test((document.getElementById('ow-panel') || {}).innerText || ''), null, { timeout: 6000 }).catch(() => {});
  const lp = await E(pg, () => (document.getElementById('ow-panel').innerText.match(/LIVE LINK[\s\S]*?MAP/) || [''])[0].replace(/\s+/g, ' '));
  check('Settings → OVERWATCH says what state the link is in, how often it was rebuilt, and that the ride still updates', /Status \w+/.test(lp) && /rebuilt \d+ time/.test(lp) && /The ride still updates by fetching/.test(lp), lp);
  await E(pg, () => { __V.go('ride'); __V.S.members.delete('lead'); }); await pg.waitForTimeout(2300);
  check('riding with nobody else in the ride, there is no LIVE LINK DOWN warning (nobody to be out of step with)', !/LIVE LINK/.test(await chip(pg)), await chip(pg));
  await E(pg, () => { __V.S.members.set('lead', { user_id: 'lead', role: 'host', status: 'synced', profile: { display_name: 'Marcus' } }); }); await pg.waitForTimeout(2300);

  /* ===== 9. waking the phone: missed events are caught up at once ===== */
  net.events.push({ id: 102, ride_id: 'r1', user_id: 'lead', type: 'message', payload: { text: 'Gas stop at the next exit' }, created_at: new Date().toISOString() });
  await E(pg, () => { Overwatch.live.lastPoll = Date.now(); Overwatch.tune.pollMs = 60000; });   // no regular fetch for a minute
  const wk0 = Date.now();
  await E(pg, () => { Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  await pg.waitForFunction(() => __ev >= 2, null, { timeout: 5000 }).catch(() => {});
  const wake = { ms: Date.now() - wk0, ev: await E(pg, () => __ev), why: await E(pg, () => Overwatch.live.lastFetch && Overwatch.live.lastFetch.why), msg: await E(pg, () => __V.S.feed.some((e) => e.id === 102)) };
  check('phone woken from the lock screen: the ride is fetched straight away and the missed message arrives', wake.ev === 2 && wake.ms < 3000 && wake.why === 'woke up' && wake.msg, wake);
  check('no page errors (ride)', errs.length === 0, errs); await ctx.close();

  /* ===== 10. map: tiles kept on the phone, backup map when the tile server is down ===== */
  ({ ctx, pg, errs, net, esri } = await open());
  await home(pg); await pg.waitForTimeout(3000);
  const kept = await E(pg, () => Overwatch.map.tiles);
  check('map tiles already seen are kept on the phone', kept >= 4, kept);
  await ctx.route(/tiles\.openfreemap\.org\/planet\/.+/, (r) => r.fulfill({ status: 503, body: '' }));
  await E(pg, () => { __V.S.camFree = true; __V.S.map.map.jumpTo({ center: [-116.95, 32.95], zoom: 13 }); }); await pg.waitForTimeout(3500);   // the rider pans away (unfollowed), so the map stays there
  const down = await E(pg, () => { const m = __V.S.map.map, ls = m.getStyle().layers.map((l) => l.id); return { backup: Overwatch.map.backup, layer: ls.indexOf('ow-backup'), bg: ls.indexOf('bg'), inc: Overwatch.open.map && Overwatch.open.map.what, credit: document.getElementById('u2-credit').textContent }; });
  const downChip = await chip(pg);
  check('tile server down: after a few failed tiles a backup street map is shown under the app’s own layers', down.backup && down.layer === down.bg + 1 && down.inc === 'tiles down' && esri.some((u) => /World_Street_Map/.test(u)) && downChip === 'MAP SERVER DOWN · BACKUP MAP' && /Esri/.test(down.credit), { down, downChip, esri: esri.length });
  await pg.screenshot({ path: path.join(__dirname, 'shots', 'ow-backup-map.png') });
  await ctx.unroute(/tiles\.openfreemap\.org\/planet\/.+/);
  await E(pg, () => { Overwatch.map.probeT = 0; }); await pg.waitForFunction(() => !Overwatch.map.backup, null, { timeout: 15000 }).catch(() => {});
  const up = await E(pg, () => ({ backup: Overwatch.map.backup, layer: !!__V.S.map.map.getLayer('ow-backup'), last: Overwatch.log.filter((x) => x.sys === 'map').slice(-1)[0] }));
  check('tile server back: the probe sees it, the map reloads and the backup goes away', !up.backup && !up.layer && up.last && up.last.end, up);

  // (switching the browser offline is done after the server-down test: Playwright aborts routed requests after an offline spell)
  await ctx.setOffline(true);
  const h0 = await E(pg, () => Overwatch.map.hits);
  await E(pg, () => { const s = __V.S.map.map.getSource('pm'); s.setTiles(s.tiles); }); await pg.waitForTimeout(2500);
  const h1 = await E(pg, () => Overwatch.map.hits);
  check('no signal: the map redraws from the tiles kept on the phone', h1 - h0 >= 4, { hits: h1 - h0 });
  await ctx.setOffline(false);

  /* ===== 11. satellite photo ===== */
  await E(pg, () => { document.getElementById('sr-btn').click(); document.querySelector('#sr-pan [data-k=layers]').click(); }); await pg.waitForTimeout(400);
  const satRow = await E(pg, () => !!document.querySelector('#sr-layers [data-ly=sat]'));
  await E(pg, () => document.querySelector('#sr-layers [data-ly=sat]').click()); await pg.waitForTimeout(1500);
  const sat = await E(pg, () => { const m = __V.S.map.map, ls = m.getStyle().layers.map((l) => l.id), road = ls.findIndex((id) => /^(road-|boundaries)/.test(id)); const src = m.getSource('ly-sat');
    return { idx: ls.indexOf('ly-sat'), road, url: src && src.tiles && src.tiles[0], bld: ['buildings', 'buildings-3d'].map((id) => m.getLayer(id) ? m.getLayoutProperty(id, 'visibility') : 'n/a'), credit: document.getElementById('u2-credit').textContent }; });
  check('LAYERS → SATELLITE: Esri World Imagery under the roads and labels, buildings hidden, source credited', satRow && sat.idx >= 0 && sat.idx < sat.road && /World_Imagery/.test(sat.url) && sat.bld.every((v) => v === 'none' || v === 'n/a') && /Esri, Maxar, Earthstar Geographics/.test(sat.credit) && esri.some((u) => /World_Imagery/.test(u)), sat);
  await E(pg, () => { document.getElementById('sr-x').click(); document.getElementById('sr-x').click(); }); await pg.waitForTimeout(400);
  await pg.screenshot({ path: path.join(__dirname, 'shots', 'ow-satellite.png') });
  await E(pg, () => { document.getElementById('sr-btn').click(); document.querySelector('#sr-pan [data-k=layers]').click(); document.querySelector('#sr-layers [data-ly=sat]').click(); }); await pg.waitForTimeout(1200);
  const satOff = await E(pg, () => { const m = __V.S.map.map; return { layer: !!m.getLayer('ly-sat'), bld: m.getLayer('buildings') ? m.getLayoutProperty('buildings', 'visibility') : 'n/a', credit: document.getElementById('u2-credit').textContent }; });
  check('…and off again: photo gone, buildings back, credit back to normal', !satOff.layer && satOff.bld !== 'none' && !/Maxar/.test(satOff.credit), satOff);

  /* ===== 12. accuracy: smoothing, accuracy halo ===== */
  const kf = await E(pg, () => {
    // a rider east at 15 m/s; each fix wrong by about 10 m (seeded, so every run is the same)
    let s = 7; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }, gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
    Overwatch._kf.on = false; const lat0 = 32.7, lng0 = -117.2, kx = 111320 * Math.cos(lat0 * Math.PI / 180), t0 = Date.now(); let raw = 0, sm = 0, n = 0, rejected = 0;
    for (let i = 0; i < 120; i++) {
      const tx = 15 * i, ex = gauss() * 10, ey = gauss() * 10;
      const p = { coords: { latitude: lat0 + ey / 110540, longitude: lng0 + (tx + ex) / kx, accuracy: 10, speed: null, heading: null }, timestamp: t0 + i * 1000 };
      const f = Overwatch.smooth(p); if (!f) { rejected++; continue; }
      if (i >= 10) { const fx = (f.coords.longitude - lng0) * kx, fy = (f.coords.latitude - lat0) * 110540; raw += ex * ex + ey * ey; sm += (fx - tx) ** 2 + fy ** 2; n++; }
    }
    // one wild fix 400 m off with poor accuracy (a reflection off a building)
    const bad = Overwatch.smooth({ coords: { latitude: lat0 + 400 / 110540, longitude: lng0 + 1800 / kx, accuracy: 150, speed: null, heading: null }, timestamp: t0 + 120000 });
    const pulled = bad ? Math.round((bad.coords.latitude - lat0) * 110540) : 0;   // how far the wild fix dragged the track north
    return { rawRms: +Math.sqrt(raw / n).toFixed(1), smRms: +Math.sqrt(sm / n).toFixed(1), rejected, pulled };
  });
  check('smoothing: with fixes ~10 m off the filtered track is about a third closer to the truth, and a wild 400 m reflection (±150 m) barely moves it', kf.smRms <= kf.rawRms * 0.7 && kf.rejected === 0 && kf.pulled < 40, kf);
  await E(pg, () => { Overwatch._kf.on = false; __geo.push(32.7157, -117.1611, { acc: 45, speed: 0 }); }); await pg.waitForTimeout(2600);
  const halo = await E(pg, () => { const s = __V.S.map.map.getSource('ow-acc'); return s && s._data && s._data.features ? s._data.features.length : -1; });
  check('a poor fix (±45 m) is drawn with an accuracy halo, so the rider sees how sure the position is', halo === 1, halo);
  await E(pg, () => __V.go('settings')); await pg.waitForTimeout(2500);
  const panel = await E(pg, () => { const p = document.getElementById('ow-panel'); return { rows: Array.from(p.querySelectorAll('.ow-row b')).map((b) => b.textContent), inc: p.querySelectorAll('.ow-inc li').length }; });
  check('Settings → OVERWATCH lists GPS, signal, sharing, live link and map, with the recent incidents', panel.rows.join() === 'GPS,SIGNAL,SHARING,LIVE LINK,MAP' && panel.inc >= 1, panel);
  await pg.screenshot({ path: path.join(__dirname, 'shots', 'ow-panel.png') });
  check('no page errors (map)', errs.length === 0, errs); await ctx.close();

  await b.close();
  if (results.includes(false)) process.exit(1);
})().catch((e) => { console.log('FATAL', e.message.slice(0, 800)); process.exit(1); });
