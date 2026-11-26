// Error management (js/errors.js) and the "dropped off the map" investigation of 2026-11-26: a refused position is not
// retried, problems are reported once with a count, a phone going to the background says so, the others see "app closed",
// and the screen stays on in the lobby. Phone-size touch screen, backend mocked (tests/_phone.js).
const H = require('./_phone.js');
const results = []; const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail) : '')); };
const RIDE = () => { const S = __V.S, me = S.user.id; S.demo = false; S.solo = false; S.sim = null;
  S.ride = { id: 'r9', name: 'Lobby Test', code: 'LOBBY9', host_id: 'lead', status: 'scheduled', radius_ft: 300, checkin_radius_ft: 300, meeting_lat: 32.64, meeting_lng: -116.97, checkin_at: new Date(Date.now() - 600000).toISOString(), scheduled_at: new Date(Date.now() + 900000).toISOString() };
  S.members.clear(); S.members.set(me, { user_id: me, role: 'rider', status: 'synced', rsvp: 'checked_in', profile: { display_name: 'Tess' } }); S.members.set('lead', { user_id: 'lead', role: 'host', status: 'synced', rsvp: 'checked_in', profile: { display_name: 'Tris' } });
  S.me = { lat: 32.64, lng: -116.97, speed: 0, acc: 5, t: Date.now() }; S.gpsT = Date.now(); };
(async () => {
  const { b, pg, errs } = await H.open({ h: 844, wake: true, before: (c) => c.addInitScript(() => { const W = window.__wl = { live: [] }; Object.defineProperty(Navigator.prototype, 'wakeLock', { configurable: true, get: () => ({ request: () => { const s = new EventTarget(); s.release = () => { W.live = W.live.filter((x) => x !== s); return Promise.resolve(); }; W.live.push(s); return Promise.resolve(s); } }) }); }) });
  const E = (f, a) => pg.evaluate(f, a);
  const net = { pos: [], errs: [], refuse: false, fail500: false };
  await pg.route('**/rest/v1/positions**', (r) => { const q = r.request(); if (q.method() === 'GET') return r.fallback(); let body = null; try { body = JSON.parse(q.postData() || 'null'); } catch (_) {} net.pos.push({ body, keepalive: /on_conflict/.test(q.url()), at: Date.now() });
    if (net.refuse) return r.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ code: '42501', message: 'new row violates row-level security policy for table "positions"' }) }); r.fulfill({ status: 201, contentType: 'application/json', body: '[]' }); });
  await pg.route('**/rest/v1/app_errors**', (r) => { net.errs.push(...JSON.parse(r.request().postData() || '[]')); r.fulfill({ status: 201, body: '' }); });
  await pg.route('**/rest/v1/rides_teaser**', (r) => r.fallback());
  await pg.waitForTimeout(1500); await E(RIDE); await pg.waitForTimeout(500);

  /* 1. a refused position */
  net.refuse = true; const n0 = net.pos.length;
  await E(() => __V.S.lastUpsert = 0); await E(() => Overwatch.sendPosition({ ride_id: 'r9', user_id: __V.S.user.id, lat: 32.64, lng: -116.97, accuracy_m: 5, recorded_at: new Date().toISOString() })); await pg.waitForTimeout(2500);
  for (let i = 0; i < 3; i++) { await E((i) => Overwatch.sendPosition({ ride_id: 'r9', user_id: __V.S.user.id, lat: 32.64 + i * 1e-4, lng: -116.97, accuracy_m: 5, recorded_at: new Date().toISOString() }), i); await pg.waitForTimeout(800); }
  await pg.waitForTimeout(2500);
  const r1 = await E(() => ({ refused: Overwatch.sync.refused, fails: Overwatch.sync.fails, pending: !!Overwatch.sync.pending, recent: AppErrors.recent.map((x) => x.kind + ':' + x.handled) }));
  check('a position the server refuses (the rider may not write to that ride) is dropped, not retried, and later ones for that ride are not sent', net.pos.length - n0 === 1 && r1.refused === 1 && r1.fails === 0 && !r1.pending, { sent: net.pos.length - n0, r1 });
  check('…and it is caught: "request refused · position dropped"', r1.recent.includes('request_refused:position dropped'), r1.recent);
  net.refuse = false; await E(() => { Overwatch.sync.refusedAt = Date.now() - 121000; });   // two minutes later

  /* 2. a server error, a script error, and the report */
  await pg.route('**/rest/v1/rpc/my_invites**', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{"message":"upstream unavailable"}' }));
  for (let i = 0; i < 3; i++) await E(() => __V.sb.rpc('my_invites').then(() => {}, () => {}));
  await E(() => { setTimeout(() => { throw new Error('test boom'); }, 0); }); await pg.waitForTimeout(400);
  await E(() => AppErrors.flush()); await pg.waitForTimeout(800);
  const rows = net.errs, srv = rows.find((x) => x.kind === 'server_error'), js = rows.find((x) => x.kind === 'js_error');
check('a server error is reported once (not three times), with what, where (the API path) and the phone type', srv && rows.filter((x) => x.kind === 'server_error').length === 1 && /^503 upstream unavailable/.test(srv.message) && srv.detail === 'POST /rest/v1/rpc/my_invites' && /^Desktop|iPhone|Android/.test(srv.device) && /^v\d+$/.test(srv.app) && srv.app === require('fs').readFileSync(__dirname + '/../index.html', 'utf8').match(/name="app-version" content="(v\d+)"/)[1], srv);
  check('a script error is reported with its message and file', js && /test boom/.test(js.message), js);
  check('reports hold no position and no user text: only kind, message, where, what was done, counts, version, phone, screen', rows.every((x) => Object.keys(x).sort().join() === 'app,detail,device,handled,kind,message,n,screen' && !/32\.6|-116\.9/.test(JSON.stringify(x))), Object.keys(rows[0] || {}));
  await E(() => { for (let i = 0; i < 3; i++) __V.sb.rpc('my_invites').then(() => {}, () => {}); }); await pg.waitForTimeout(600);
  check('the same problem again within 10 minutes is only counted (sent with the next new report)', await E(() => [...AppErrors.seen.values()].some((s) => s.n >= 3)));
  await E(() => __V.go('settings')); await pg.waitForFunction(() => /PROBLEMS CAUGHT/.test((document.getElementById('ow-panel') || {}).innerText || ''), null, { timeout: 6000 }).catch(() => {});
  const pan = await E(() => (document.getElementById('ow-panel').innerText.match(/PROBLEMS CAUGHT[\s\S]*/) || [''])[0].replace(/\s+/g, ' ').slice(0, 900));
  check('Settings › OVERWATCH lists the problems caught (the same one once, with a count), what was done, and how many were reported', /PROBLEMS CAUGHT/.test(pan) && /SERVER ERROR 503 upstream unavailable ×\d/.test(pan) && /reported to the app’s error log/.test(pan), pan);
  await E(() => __V.go('lobby'));

  /* 3. going to the background says so */
  const n3 = net.pos.length;
  await E(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }); await pg.waitForTimeout(1200);
  const away = net.pos.slice(n3).find((p) => p.keepalive && p.body && p.body.app_state === 'background');
  check('when the app goes to the background (screen locked, another app) it tells the ride on the way out: app_state background, in a request allowed to finish after the page stops', away && away.body.ride_id === 'r9' && Math.abs(away.body.lat - 32.64) < 1e-3, away && away.body);
  const n4 = net.pos.length; await E(() => { Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }); await pg.waitForTimeout(2500);
  const back = net.pos.slice(n4).find((p) => p.body && p.body.app_state);
  check('back on screen it says so at once: active', back && back.body.app_state === 'active', back && back.body);

  /* 4. what the group sees */
  await E(() => { const S = __V.S; S.positions.set('lead', { ride_id: 'r9', user_id: 'lead', lat: 32.641, lng: -116.971, recorded_at: new Date(Date.now() - 300000).toISOString(), _rx: Date.now() - 300000, app_state: 'background' }); __V.renderLobby && __V.renderLobby(); });
  await pg.waitForTimeout(800);
  const seen = await E(() => document.querySelector('[data-screen=lobby]').innerText);
  check('the others see why a rider went grey: "APP CLOSED OR PHONE LOCKED · 5 MIN AGO" instead of only "last seen"', /APP CLOSED OR PHONE LOCKED · 5 MIN AGO/.test(seen), (seen.match(/Tris[\s\S]{0,120}/) || [''])[0]);

  /* 5. the screen stays on in the lobby */
  check('checked in and waiting in the lobby, the screen is held on (a locked phone stops sharing)', await E(() => Awake.wanted() && __wl.live.length >= 1), await E(() => ({ wanted: Awake.wanted(), held: __wl.live.length })));
  check('no page errors (apart from the test’s own)', errs.filter((e) => !/test boom/.test(e)).length === 0, errs);
  await b.close();
  const ok = results.filter(Boolean).length; console.log(ok + '/' + results.length + ' passed'); process.exit(ok === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
