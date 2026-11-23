const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const fs = require('fs'), ROOT = process.env.VICINITI_ROOT || path.join(__dirname, '..');
  const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webp: 'image/webp', jpg: 'image/jpeg', webmanifest: 'application/manifest+json', bin: 'application/octet-stream' };
  const results = []; const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail) : '')); };
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const open = async (motion = true) => {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, geolocation: { latitude: 32.7157, longitude: -117.1611 }, permissions: motion ? ['geolocation', 'accelerometer', 'gyroscope'] : ['geolocation'], serviceWorkers: 'block' });
    await ctx.route('http://localhost:8080/**', (r) => { const p = new URL(r.request().url()).pathname, f = path.join(ROOT, p === '/' ? 'index.html' : p); if (!f.startsWith(ROOT) || !fs.existsSync(f)) return r.fulfill({ status: 404, body: 'not found' }); r.fulfill({ status: 200, contentType: MIME[f.split('.').pop()] || 'application/octet-stream', body: fs.readFileSync(f) }); });
    await ctx.route('https://router.project-osrm.org/**', (r) => r.fulfill({ status: 503, body: '' }));
    const pg = await ctx.newPage(); const errs = [];
    pg.on('pageerror', (e) => errs.push((e.stack || e.message).slice(0, 400)));
    return { ctx, pg, errs };
  };
  const shot = (pg, n) => pg.screenshot({ path: path.join(__dirname, 'shots', n + '.png') });
  const hit = (pg, g) => pg.evaluate((g) => { const a = g * 9.80665; window.dispatchEvent(new DeviceMotionEvent('devicemotion', { acceleration: { x: a, y: 0, z: 0 }, accelerationIncludingGravity: { x: a, y: 0, z: 9.8 }, interval: 16 })); }, g);

  /* ================= 1. demo ride: stale riders, battery, fall-behind banner, crash countdown ================= */
  let { ctx, pg, errs } = await open();
  await pg.goto('http://localhost:8080/'); await pg.waitForTimeout(3500);
  await pg.evaluate(() => document.getElementById('btn-demo').click()); await pg.waitForTimeout(6500);
  await pg.evaluate(() => { const S = __V.S, me = S.me, at = (dy, dx) => ({ lat: me.lat + dy, lng: me.lng + dx });
    const add = (id, name, pos) => { S.members.set(id, { user_id: id, role: 'rider', status: 'synced', profile: { display_name: name } }); S.positions.set(id, Object.assign({ user_id: id }, pos)); };
    add('zed', 'Zed Quiet', Object.assign(at(0.004, 0.003), { recorded_at: new Date(Date.now() - 5 * 60e3).toISOString(), battery: 0.64 }));
    add('bat', 'Bat Low', Object.assign(at(-0.003, 0.004), { recorded_at: new Date().toISOString(), _rx: Date.now() + 3600e3, battery: 0.15 }));
    add('oki', 'Oki Fine', Object.assign(at(0.003, -0.004), { recorded_at: new Date().toISOString(), _rx: Date.now() + 3600e3, battery: 0.8 })); });
  await pg.waitForTimeout(2200);
  const mk = await pg.evaluate(() => { const g = (id) => { const e = document.querySelector('#map .rider-mark[data-id="' + id + '"]'); return e ? { text: e.innerText.trim(), stale: e.classList.contains('stale'), filter: getComputedStyle(e).filter } : null; }; return { zed: g('zed'), bat: g('bat'), oki: g('oki'), dee: g('dee'), status: __V.S.ride.status }; });
  check('a rider whose phone went quiet 5 minutes ago is greyed on the map and tagged "5m ago"', mk.zed && mk.zed.stale && /^Zed · 5m ago$/.test(mk.zed.text) && /grayscale/.test(mk.zed.filter), mk.zed);
  check('a rider with a low battery shows it on their pin; healthy riders stay uncluttered', mk.bat && !mk.bat.stale && /^Bat · 🔋15%$/.test(mk.bat.text) && mk.oki && mk.oki.text === 'Oki' && !mk.oki.stale && mk.dee && !mk.dee.stale, mk);
  await shot(pg, 'safety-map-stale');
  await pg.evaluate(() => __V.go('riders')); await pg.waitForTimeout(900);
  const rows = await pg.evaluate(() => { const o = {}; document.querySelectorAll('#rd-list .member').forEach((r) => { const n = r.querySelector('.name').innerText.split('\n')[0]; o[n] = { seen: (r.querySelector('.seen') || {}).innerText || '', low: !!r.querySelector('.sn-low'), warn: !!r.querySelector('.sn-warn') }; }); return o; });
  check('the rider list says "LAST SEEN 5 MIN AGO" and shows each battery, low ones in red', rows['Zed Quiet'] && /LAST SEEN 5 MIN AGO · 🔋64%/.test(rows['Zed Quiet'].seen) && rows['Zed Quiet'].warn && rows['Bat Low'].seen === '🔋15%' && rows['Bat Low'].low && rows['Oki Fine'].seen === '🔋80%' && !rows['Oki Fine'].low, rows);
  await shot(pg, 'safety-riders');
  await pg.evaluate(() => __V.go('rollcall')); await pg.waitForTimeout(3200);
  const pins = await pg.evaluate(() => { const g = (id) => { const p = document.querySelector('#radial .rd-pin[data-id="' + id + '"]'); return p ? { cls: p.className, name: p.querySelector('.rd-name').textContent, shown: getComputedStyle(p.querySelector('.rd-name')).display !== 'none' } : null; }; return { zed: g('zed'), bat: g('bat'), oki: g('oki') }; });
  check('roll call: the quiet rider is greyed with "5M AGO", the low battery is tagged, others unchanged', pins.zed && /stale/.test(pins.zed.cls) && /ZED QUIET · 5M AGO/.test(pins.zed.name) && pins.zed.shown && pins.bat && /lowb/.test(pins.bat.cls) && /🔋15%/.test(pins.bat.name) && pins.oki && !/stale|lowb/.test(pins.oki.cls), pins);
  await shot(pg, 'safety-rollcall');
  await pg.evaluate(() => __V.go('ride')); await pg.waitForTimeout(1500);

  // fall-behind
  const step = await pg.evaluate(() => { const f = __V.behindStep, st = { left: false, farT: 0 }, out = []; out.push(f(st, 150, 100, 1000)); out.push(f(st, 150, 100, 5000)); out.push(f(st, 90, 100, 6000)); out.push(f(st, 150, 100, 7000)); out.push(f(st, 160, 100, 14000)); out.push(f(st, 170, 100, 15500)); out.push(f(st, 95, 100, 16000)); out.push(f(st, 80, 100, 17000)); return out; });
  check('falling behind needs 8 seconds past the radius (a brief gap is ignored) and clears only once well back inside', JSON.stringify(step) === JSON.stringify([null, null, null, null, null, 'left', null, 'rejoined']), step);
  await pg.evaluate(() => __V.onEvent({ type: 'left_behind', user_id: 'kai', payload: { meters: 640 } })); await pg.waitForTimeout(700);
  const fb = await pg.evaluate(() => ({ shown: !document.getElementById('gc-ban').hidden, title: document.getElementById('gc-bw').textContent, sub: document.getElementById('gc-bs').textContent, show: !document.getElementById('gc-bshow').hidden, stuck: !document.getElementById('alert').hidden && /LEFT BEHIND/.test(document.getElementById('alert').textContent), behind: __V.S.behind.has('kai') }));
  check('when a rider falls behind, everyone gets a banner with the distance and a show-on-map button', fb.shown && / FELL BEHIND$/.test(fb.title) && /BEHIND THE LEADER$/.test(fb.sub) && /\d/.test(fb.sub) && fb.show && !fb.stuck && fb.behind, fb);
  await shot(pg, 'safety-fell-behind');
  await pg.evaluate(() => __V.go('riders')); await pg.waitForTimeout(500);
  const fbRow = await pg.evaluate(() => Array.from(document.querySelectorAll('#rd-list .member')).filter((r) => /FELL BEHIND/.test(r.innerText)).length);
  await pg.evaluate(() => { __V.go('ride'); __V.onEvent({ type: 'rejoined', user_id: 'kai', payload: {} }); }); await pg.waitForTimeout(600);
  const fb2 = await pg.evaluate(() => ({ hidden: document.getElementById('gc-ban').hidden, behind: __V.S.behind.size }));
  check('the rider list marks them FELL BEHIND, and it all clears when they are back', fbRow === 1 && fb2.hidden && fb2.behind === 0, { fbRow, fb2 });

  // lost contact (the host's view)
  await pg.evaluate(() => { const S = __V.S; S.ride.host_id = S.user.id; }); await pg.waitForTimeout(2500);
  const noOld = await pg.evaluate(() => ({ ban: !document.getElementById('gc-ban').hidden, lost: [...__V.S.lost] }));
  check('a rider who was never online in this ride does not trigger a lost-contact alarm', !noOld.ban && noOld.lost.length === 0, noOld);
  await pg.evaluate(() => { const p = __V.S.positions.get('oki'); p._rx = Date.now() - 3 * 60e3; }); await pg.waitForTimeout(2500);
  const lost = await pg.evaluate(() => ({ shown: !document.getElementById('gc-ban').hidden, title: document.getElementById('gc-bw').textContent, sub: document.getElementById('gc-bs').textContent, lost: [...__V.S.lost] }));
  check('the host is told when a rider who was reporting goes quiet for 2 minutes', lost.shown && lost.title === 'LOST CONTACT: OKI' && /^LAST SEEN 3 MIN AGO · .+ FROM YOU$/.test(lost.sub) && lost.lost.join() === 'oki', lost);
  await shot(pg, 'safety-lost-contact');
  await pg.evaluate(() => { document.getElementById('gc-bx').click(); __V.S.positions.get('oki')._rx = Date.now() + 3600e3; }); await pg.waitForTimeout(2200);
  check('and again when that rider is back online', (await pg.evaluate(() => __V.S.lost.size)) === 0);

  // crash detection
  await pg.evaluate(() => __V.go('profile')); await pg.waitForTimeout(700);
  const sw0 = await pg.evaluate(() => { const s = document.getElementById('cd-sw'), r = s.getBoundingClientRect(); return { on: s.getAttribute('aria-checked'), note: document.getElementById('cd-note').textContent, w: Math.round(r.width), h: Math.round(r.height), vis: r.width > 0 }; });
  check('the profile has a crash detection switch, off until you turn it on', sw0.vis && sw0.on === 'false' && /cancel within 30 seconds/.test(sw0.note), sw0);
  await pg.evaluate(() => document.getElementById('cd-sw').scrollIntoView({ block: 'center' })); await pg.click('#cd-sw'); await pg.waitForTimeout(4600);
  const sw1 = await pg.evaluate(() => ({ state: Safety.state.state, note: document.getElementById('cd-note').textContent, warn: document.getElementById('cd-sw').classList.contains('warn') }));
  check('on a device with no motion sensor it says so instead of pretending to be armed', sw1.state === 'nosensor' && /no motion data/.test(sw1.note) && sw1.warn, sw1);
  await hit(pg, 0.2); await pg.waitForTimeout(300);
  const sw2 = await pg.evaluate(() => ({ state: Safety.state.state, on: document.getElementById('cd-sw').getAttribute('aria-checked'), note: document.getElementById('cd-note').textContent, pref: localStorage.getItem('crashDetect') }));
  check('with motion data arriving the switch shows ON and the choice is remembered', sw2.state === 'on' && sw2.on === 'true' && /^ON\./.test(sw2.note) && sw2.pref === '1', sw2);
  await shot(pg, 'safety-profile-switch');
  await pg.evaluate(() => { __V.go('ride'); Object.assign(Safety.cfg, { stillFor: 1200, settle: 2500, countdown: 4, lookback: 4000 }); window.__sp = 0; Safety._speed = () => window.__sp; Safety.state.hist.length = 0; });
  await pg.waitForTimeout(1500); await hit(pg, 8); await pg.waitForTimeout(2600);
  check('a phone dropped while standing still does not raise the alarm', await pg.evaluate(() => document.getElementById('cd-ov').hidden && !Safety.state.impact));
  await pg.evaluate(() => (window.__sp = 20)); await pg.waitForTimeout(1300); await hit(pg, 3); await pg.evaluate(() => (window.__sp = 0)); await pg.waitForTimeout(2200);
  check('an ordinary bump followed by a stop does not raise the alarm', await pg.evaluate(() => document.getElementById('cd-ov').hidden));
  await pg.evaluate(() => (window.__sp = 20)); await pg.waitForTimeout(1300); await hit(pg, 6); await pg.waitForTimeout(3600);
  check('a hard jolt while you keep riding (pothole) does not raise the alarm', await pg.evaluate(() => document.getElementById('cd-ov').hidden && !Safety.state.impact));
  await hit(pg, 6); await pg.evaluate(() => (window.__sp = 0)); await pg.waitForTimeout(2300);
  const al = await pg.evaluate(() => { const o = document.getElementById('cd-ov'), ok = document.getElementById('cd-ok').getBoundingClientRect(); return { shown: !o.hidden, n: +document.getElementById('cd-n').textContent, msg: document.getElementById('cd-msg').textContent, okH: Math.round(ok.height), okW: Math.round(ok.width), covers: (() => { const r = o.getBoundingClientRect(); return r.width >= innerWidth && r.height >= innerHeight; })(), top: document.elementFromPoint(195, 60).closest('#cd-ov') !== null }; });
  check('a hard impact while riding followed by a stop starts a full-screen countdown with a big I’M OK button', al.shown && al.n >= 1 && al.n <= 4 && al.msg === 'Sending SOS to your group' && al.okH >= 90 && al.okW >= 300 && al.covers && al.top, al);
  await shot(pg, 'safety-crash-countdown');
  await pg.click('#cd-ok'); await pg.waitForTimeout(600);
  const ok1 = await pg.evaluate(() => ({ hidden: document.getElementById('cd-ov').hidden, sos: !!__V.S.sos, scr: document.querySelector('.screen.active').dataset.screen, muted: Safety.state.muteUntil > Date.now() }));
  check('tapping I’M OK cancels it: no SOS is sent, and it stays quiet for a minute', ok1.hidden && !ok1.sos && ok1.scr !== 'emergency' && ok1.muted, ok1);
  await pg.evaluate(() => { Safety.state.muteUntil = 0; window.__sp = 20; }); await pg.waitForTimeout(1300); await hit(pg, 7); await pg.evaluate(() => (window.__sp = 0)); await pg.waitForTimeout(2300);
  const al2 = await pg.evaluate(() => !document.getElementById('cd-ov').hidden); await pg.waitForTimeout(5500);
  const sos = await pg.evaluate(() => ({ hidden: document.getElementById('cd-ov').hidden, scr: document.querySelector('.screen.active').dataset.screen, title: document.querySelector('[data-screen=emergency] .lcd-title').textContent, crash: !!(__V.S.sos && __V.S.sos.payload && __V.S.sos.payload.crash), g: __V.S.sos && __V.S.sos.payload.g }));
  check('with no answer the countdown runs out and an SOS marked as a crash goes out with your location', al2 && sos.hidden && sos.scr === 'emergency' && sos.title === 'CRASH ALERT' && sos.crash && sos.g === 7, sos);
  await shot(pg, 'safety-crash-sos');
  await pg.evaluate(() => { localStorage.removeItem('crashDetect'); Safety.offer(false); }); await pg.waitForTimeout(400);
  const off = await pg.evaluate(() => { const a = document.getElementById('cd-ask'); return { shown: !a.hidden, q: document.getElementById('cd-aq').textContent }; });
  await shot(pg, 'safety-offer'); await pg.click('#cd-no'); await pg.waitForTimeout(300);
  check('first real ride: a one-time card offers crash detection, and NOT NOW is remembered', off.shown && off.q === 'Turn on crash detection?' && (await pg.evaluate(() => document.getElementById('cd-ask').hidden && localStorage.getItem('crashDetect') === '0')), off);
  check('no page errors (demo ride)', errs.length === 0, errs); await ctx.close();

  /* ================= 2. a real ride (backend mocked): uploads, heartbeat, falling behind, crash SOS ================= */
  ({ ctx, pg, errs } = await open());
  const ups = [], events = [], members = [];
  await ctx.route('**/rest/v1/**', (r) => { const u = new URL(r.request().url()), t = u.pathname.split('/').pop(), m = r.request().method(); let body = null; try { body = JSON.parse(r.request().postData() || 'null'); } catch (_) {}
    if (m !== 'GET') { if (t === 'positions') ups.push(body); if (t === 'ride_events') events.push(body); if (t === 'ride_members') members.push(body); return r.fulfill({ status: 201, contentType: 'application/json', body: '[]' }); }
    r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }); });
  await ctx.route('**/realtime/**', (r) => r.abort());
  await pg.goto('http://localhost:8080/'); await pg.waitForTimeout(3500);
  await ctx.setGeolocation({ latitude: 32.7200, longitude: -117.1600 }); await pg.waitForTimeout(600);   // the rider is at the meet spot when the ride starts
  await pg.evaluate(() => { const S = __V.S; S.demo = false; S.solo = false; S.user = { id: 'me' }; S.feed = []; S.battery = 0.42;
    S.ride = { id: 'live1', name: 'Canyon Run', code: 'ABC123', host_id: 'lead', status: 'live', radius_ft: 300, meeting_lat: 32.72, meeting_lng: -117.16, meeting_label: 'Coffee stop' };
    S.members.clear(); S.members.set('me', { user_id: 'me', role: 'rider', status: 'synced', profile: { display_name: 'You' } }); S.members.set('lead', { user_id: 'lead', role: 'host', status: 'synced', profile: { display_name: 'Marcus Lee' } });
    S.positions.clear(); S.positions.set('lead', { user_id: 'lead', lat: 32.7203, lng: -117.1600, _rx: Date.now() + 3600e3 }); __V.startRideUI(); });
  await pg.waitForTimeout(6000);
  const up0 = ups.filter(Boolean).slice(-1)[0] || {};
  check('position uploads now carry the phone battery level', ups.length >= 1 && Math.abs(up0.lat - 32.72) < 0.001 && (up0.battery === 0.42 || typeof up0.battery === 'number'), { n: ups.length, up0 });
  const n0 = ups.length; await pg.waitForTimeout(19000);
  const hb = ups.slice(n0).filter(Boolean);
  check('standing still, the phone still reports in about every 15 seconds, so "last seen" only means the phone went quiet', hb.length >= 1 && Math.abs(hb[0].lat - 32.72) < 0.001 && Date.now() - Date.parse(hb[0].recorded_at) < 20000, { extra: hb.length });
  check('next to the leader: no fall-behind event', !events.some((e) => e && e.type === 'left_behind'), events.map((e) => e && e.type));
  // drop 600 m back
  await ctx.setGeolocation({ latitude: 32.7149, longitude: -117.1600 }); await pg.waitForTimeout(4500);
  const early = events.some((e) => e && e.type === 'left_behind'); await pg.waitForTimeout(7500);
  const lb = events.find((e) => e && e.type === 'left_behind'), al0 = await pg.evaluate(() => ({ shown: !document.getElementById('alert').hidden, text: document.getElementById('alert').textContent }));
  check('600 m behind the leader: after about 8 seconds the group is told, with the distance, and I see FALLING BEHIND', !early && lb && lb.payload.meters > 500 && lb.payload.meters < 700 && lb.user_id === 'me' && al0.shown && /^FALLING BEHIND · LEAD /.test(al0.text) && members.some((m) => m && /at_risk|lost/.test(m.status)), { early, lb, al0 });
  await pg.screenshot({ path: path.join(__dirname, 'shots', 'safety-falling-behind.png') });
  // the leader's phone goes quiet: that must not be read as me catching up or dropping further
  await ctx.setGeolocation({ latitude: 32.7202, longitude: -117.1600 }); await pg.waitForTimeout(4500);
  const rj = events.find((e) => e && e.type === 'rejoined'), al1 = await pg.evaluate(() => document.getElementById('alert').hidden);
  check('back with the leader: the group is told and my warning clears', !!rj && al1 && members.some((m) => m && m.status === 'synced'), { rj: !!rj, al1 });
  // crash while on a real ride
  await pg.evaluate(() => { localStorage.setItem('crashDetect', '1'); Object.assign(Safety.cfg, { stillFor: 1200, settle: 2500, countdown: 3, lookback: 4000 }); window.__sp = 20; Safety._speed = () => window.__sp; return Safety.enable(true); });
  await hit(pg, 0.1); await pg.waitForTimeout(1400); await hit(pg, 6.5); await pg.evaluate(() => (window.__sp = 0)); await pg.waitForTimeout(2300);
  const cs = await pg.evaluate(() => !document.getElementById('cd-ov').hidden); await pg.waitForTimeout(4500);
  const se = events.find((e) => e && e.type === 'sos');
  check('crash on a real ride: the SOS written for the group carries the crash flag and my position', cs && se && se.payload && se.payload.crash === true && se.payload.g === 6.5 && Math.abs(se.lat - 32.7202) < 0.001 && members.some((m) => m && m.status === 'distress'), { cs, se });
  check('no page errors (real ride)', errs.length === 0, errs); await ctx.close();

  /* ================= 3. motion access refused by the browser ================= */
  ({ ctx, pg, errs } = await open(false));
  await pg.goto('http://localhost:8080/'); await pg.waitForTimeout(3500);
  await pg.evaluate(() => __V.go('profile')); await pg.waitForTimeout(500); await pg.evaluate(() => document.getElementById('cd-sw').scrollIntoView({ block: 'center' })); await pg.click('#cd-sw'); await pg.waitForTimeout(800);
  const dn = await pg.evaluate(() => ({ state: Safety.state.state, on: document.getElementById('cd-sw').getAttribute('aria-checked'), note: document.getElementById('cd-note').textContent, armed: document.body.classList.contains('cd-armed') }));
  check('if the browser refuses motion access, the switch does not claim to be on and says how to allow it', dn.state === 'denied' && dn.on === 'false' && /Motion access was refused/.test(dn.note) && !dn.armed, dn);
  check('no page errors (refused)', errs.length === 0, errs); await ctx.close();

  await b.close();
  if (results.includes(false)) process.exit(1);
})().catch((e) => { console.log('FATAL', e.message.slice(0, 700)); process.exit(1); });
