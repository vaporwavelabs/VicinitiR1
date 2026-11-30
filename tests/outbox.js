// No signal during a group ride (js/app.js event / flushOutbox, js/sos.js): alerts wait in an outbox and go, in order,
// when the signal is back; leaders hear when a rider's battery is low; signing out mid-ride says what it means.
// Phone-size touch screen, backend mocked (tests/_phone.js plus the ride events here).
const H = require('./_phone.js');
const results = []; const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail).slice(0, 520) : '')); };
(async () => {
  const { b, pg, errs, dlg } = await H.open({ h: 844 }); const E = (f, a) => pg.evaluate(f, a);
  const net = { mode: 'down', got: [] };   // down: no answer at all; up: accepted; refuse: the server says no
  await pg.route('**/rest/v1/ride_events**', (r) => { const q = r.request(); if (q.method() !== 'POST') return r.fallback();
    if (net.mode === 'down') return r.abort('internetdisconnected');
    if (net.mode === 'refuse') return r.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ code: '42501', message: 'new row violates row-level security policy' }) });
    net.got.push(JSON.parse(q.postData() || '{}')); r.fulfill({ status: 201, body: '' }); });
  await pg.waitForTimeout(1500);
  await E(() => document.getElementById('btn-just-ride').click()); await pg.waitForFunction(() => __V.S.solo && __V.S.startedAt && __V.S.map, null, { timeout: 20000 }).catch(() => {});
  await E(() => { const S = __V.S, me = S.user.id; S.solo = false; document.body.classList.remove('solo'); localStorage.removeItem('rideOutbox');
    S.ride = { id: 'r-ob', name: 'Canyon Run', status: 'live', host_id: 'nora', radius_ft: 300, started_at: new Date().toISOString() }; S.startedAt = Date.now();
    const mem = (id, name, role) => S.members.set(id, { user_id: id, role, status: 'synced', rsvp: 'going', profile: { display_name: name } });
    S.members.clear(); mem('nora', 'Nora', 'host'); mem(me, 'Tess', 'rider'); mem('zed', 'Zed', 'rider');
    S.positions.clear(); S.positions.set('nora', { user_id: 'nora', lat: 32.64, lng: -116.97, battery: 0.9, recorded_at: new Date().toISOString() }); S.positions.set('zed', { user_id: 'zed', lat: 32.64, lng: -116.97, battery: 0.12, recorded_at: new Date().toISOString() }); });
  const toastNow = () => E(() => (document.getElementById('toast') || {}).textContent || '');
  const box = () => E(() => JSON.parse(localStorage.getItem('rideOutbox') || '[]').map((r) => r.type + (r.payload && r.payload.alert ? ':' + r.payload.alert : '')));

  // ---- the outbox ----
  const r1 = await E(() => __V.event('message', { text: 'on my way' }));
  check('with no signal, a message is kept on the phone (not lost) and the rider is told it goes when the signal is back', r1 && r1.queued && !r1.error && (await box()).join() === 'message' && /^No signal\. Sent to your riders when the signal is back\.$/.test(await toastNow()), { r1, box: await box(), toast: await toastNow() });
  await E(() => { Sos.show(); document.querySelector('[data-so="wait"]').click(); }); await pg.waitForTimeout(1500);
  check('WAIT FOR ME in the SOS menu is kept too, behind it', (await box()).join() === 'message,message:wait', await box());
  check('an automatic status (the fuel report) is not kept: the next one replaces it', !(await E(() => JSON.parse(localStorage.getItem('rideOutbox') || '[]').some((r) => r.payload && r.payload.fuel))));
  await E(() => __V.sendSOS({})); await pg.waitForTimeout(1500);
  check('an SOS is kept too, and the rider is told a call to 911 can still get through', (await box()).join() === 'message,message:wait,sos' && /Your SOS goes to your riders the moment the signal is back\. A call to 911 can still get through\./.test(await toastNow()), { box: await box(), toast: await toastNow() });
  const r2 = await E(() => __V.event('countdown', { at: Date.now() }));
  check('a countdown is not kept (late it would be wrong): it fails as before', r2 && r2.error && !r2.queued && (await box()).length === 3, r2);
  const f0 = await E(async () => { await __V.flushOutbox(); return JSON.parse(localStorage.getItem('rideOutbox') || '[]').length; });
  check('still no signal: nothing is lost trying', f0 === 3 && net.got.length === 0, { left: f0 });
  net.mode = 'up'; await E(() => __V.flushOutbox()); await pg.waitForTimeout(500);
  const sent = net.got.map((r) => r.type + (r.payload.alert ? ':' + r.payload.alert : ''));
  check('signal back: all three go, in the order they happened, each marked with when it really happened, and the outbox is empty', sent.join() === 'message,message:wait,sos' && net.got.every((r) => r.payload.queued_at && r.ride_id === 'r-ob') && (await box()).length === 0, { sent, at: net.got.map((r) => r.payload.queued_at) });
  check('…and the rider is told', /^Signal back: 3 alerts sent to your riders\.$/.test(await toastNow()), await toastNow());
  net.mode = 'down'; await E(() => __V.event('late', {})); net.mode = 'refuse'; await E(() => __V.flushOutbox());
  check('one the server turns down (the ride is over, say) is dropped, not tried for ever', (await box()).length === 0);
  net.mode = 'up';

  // ---- the SOS screens with no data signal ----
  await E(() => { window.__ld = Overwatch.linkDown; Overwatch.linkDown = () => true; Sos.hide(); Sos.show(); });
  const note = await E(() => document.getElementById('so-note').textContent);
  check('the SOS menu with no data signal says 911 can still be called and the riders are told when it is back', /^No data signal: 911 can still be called\./.test(note), note);
  await E(() => { Overwatch.linkDown = window.__ld; Sos.hide(); });

  // ---- low battery ----
  await E(() => { __V.S.members.get(__V.S.user.id).role = 'sweep'; }); await pg.waitForTimeout(2500);
  const bt = await toastNow();
  check('the sweep (or a leader) is told when a rider’s battery drops to 15%: "Zed’s phone battery is at 12%."', bt === 'Zed’s phone battery is at 12%.', bt);
  await E(() => { document.getElementById('toast').textContent = ''; }); await pg.waitForTimeout(2500);
  check('…once, not every second', !/battery/.test(await toastNow()));
  await E(() => { __V.S.members.get(__V.S.user.id).role = 'rider'; __V.S.lowBatt = null; __V.S.positions.get('nora').battery = 0.1; document.getElementById('toast').textContent = ''; }); await pg.waitForTimeout(2500);
  check('an ordinary rider is not told', !/battery/.test(await toastNow()));

  // ---- signing out mid-ride ----
  dlg.seen.length = 0; dlg.accept = false; await E(() => document.getElementById('btn-signout').click()); await pg.waitForTimeout(600);
  check('signing out in a ride under way asks first, saying the group will see you as quiet (no means no)', dlg.seen.length === 1 && /^You are riding with “Canyon Run”\.\n\nSign out\? Your position stops, so the group sees you as quiet\./.test(dlg.seen[0]) && (await E(() => !!__V.S.user && document.querySelector('.screen.active').dataset.screen !== 'welcome')), dlg.seen);
  await E(() => { __V.S.ride.host_id = __V.S.user.id; }); dlg.seen.length = 0; await E(() => document.getElementById('btn-signout').click()); await pg.waitForTimeout(600);
  check('as its leader it says the ride carries on and another rider stands in', /^You are leading “Canyon Run”\.\n\nSign out\? The ride carries on: your position stops, and after two minutes another rider stands in as leader\.$/.test(dlg.seen[0] || ''), dlg.seen);
  const bad = errs.filter((x) => !/maplibre|Failed to fetch|^CE Error$|ERR_INTERNET_DISCONNECTED/.test(x));
  check('no page errors (map tiles and the deliberate no-signal aside)', bad.length === 0, bad); await b.close();
  const ok = results.filter(Boolean).length; console.log(ok + '/' + results.length + ' passed'); process.exit(ok === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
