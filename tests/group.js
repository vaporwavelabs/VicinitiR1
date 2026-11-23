const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, geolocation: { latitude: 32.7157, longitude: -117.1611 }, permissions: ['geolocation'], serviceWorkers: 'block' });
  // Serve the repo straight from disk so the test needs no web server.
  const fs = require('fs'), ROOT = path.join(__dirname, '..');
  const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webp: 'image/webp', jpg: 'image/jpeg', webmanifest: 'application/manifest+json', bin: 'application/octet-stream' };
  await ctx.route('http://localhost:8080/**', (r) => {
    const p = new URL(r.request().url()).pathname, f = path.join(ROOT, p === '/' ? 'index.html' : p);
    if (!f.startsWith(ROOT) || !fs.existsSync(f)) return r.fulfill({ status: 404, body: 'not found' });
    r.fulfill({ status: 200, contentType: MIME[f.split('.').pop()] || 'application/octet-stream', body: fs.readFileSync(f) });
  });
  const pg = await ctx.newPage(); const errs = [];
  pg.on('pageerror', (e) => errs.push('PE ' + (e.stack || e.message).slice(0, 700)));
  const box = (s) => pg.evaluate((q) => { const e = document.querySelector(q); if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height), getComputedStyle(e).display === 'none' ? 'NONE' : 'ok']; }, s);
  const log = (k, o) => console.log(k, JSON.stringify(o));
  const results = []; const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail) : '')); };
  const shot = (n) => pg.screenshot({ path: path.join(__dirname, 'shots') + '/' + n + '.png' });
  // what the app does when another rider's message arrives over the live connection
  const incoming = (uid, payload) => pg.evaluate(([u, p]) => { __V.S.feed.unshift({ id: 'r' + Math.random(), type: 'message', user_id: u, payload: p, created_at: new Date().toISOString() }); }, [uid, payload]);
  // position uploads are captured instead of being sent to the real backend
  const ups = [];
  // uploads only (Overwatch also reads the table when the live link is down, which these tests block)
  await ctx.route('**/rest/v1/positions**', (r) => { if (r.request().method() === 'GET') return r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }); try { ups.push(JSON.parse(r.request().postData() || '{}')); } catch (_) {} r.fulfill({ status: 201, contentType: 'application/json', body: '[]' }); });
  const writes = [];
  await ctx.route(/\/rest\/v1\/(ride_members|ride_events)/, (r) => { writes.push(r.request().method() + ' ' + new URL(r.request().url()).pathname.split('/').pop() + ' ' + (r.request().postData() || '')); r.fulfill({ status: 201, contentType: 'application/json', body: '[]' }); });
  await ctx.route('https://router.project-osrm.org/**', (r) => r.fulfill({ status: 503, body: '' }));
  await pg.goto('http://localhost:8080/'); await pg.waitForTimeout(3500);

  // ---- before the ride rolls: a rider who joined shows on the host's map ----
  await pg.evaluate(() => __V.go('home')); await pg.waitForTimeout(6000);
  check('no chat button outside a ride', (await box('#gc-btn'))[4] === 'NONE');
  await pg.evaluate(() => { const S = __V.S; S.user = { id: 'me' }; S.feed = []; S.ride = { id: 'pre1', name: 'Canyon Run', code: 'ABC123', host_id: 'me', status: 'scheduled', meeting_lat: 32.7200, meeting_lng: -117.1600, meeting_label: 'Coffee stop' };
    S.members.clear(); S.members.set('me', { user_id: 'me', role: 'host', status: 'synced', profile: { display_name: 'You' } }); S.positions.clear(); });
  await pg.waitForTimeout(2500);
  const pre0 = await pg.evaluate(() => ({ btn: !document.getElementById('gc-btn').hidden, meet: document.querySelectorAll('#map .meet-mark').length, riders: document.querySelectorAll('#map .rider-mark:not(.meet-mark)').length }));
  check('host in a scheduled ride: chat button and meet spot are on the map', pre0.btn && pre0.meet === 1 && pre0.riders === 0, pre0);
  await pg.evaluate(() => { const S = __V.S; S.members.set('dee', { user_id: 'dee', role: 'rider', status: 'synced', rsvp: 'on_way', profile: { display_name: 'Dee Rivera' } }); S.positions.set('dee', { user_id: 'dee', lat: 32.7180, lng: -117.1620 }); });
  await pg.waitForTimeout(2200);
  const pre1 = await pg.evaluate(() => ({ riders: document.querySelectorAll('#map .rider-mark:not(.meet-mark)').length, label: (document.querySelector('#map .rider-mark:not(.meet-mark)') || {}).innerText, banner: !document.getElementById('gc-ban').hidden, who: document.getElementById('gc-bw').textContent, sub: document.getElementById('gc-bs').textContent, bg: getComputedStyle(document.getElementById('gc-ban')).backgroundColor, ink: getComputedStyle(document.getElementById('gc-ban')).color }));
  check('the ride creator gets a banner when a rider joins, and the rider appears on the map straight away', pre1.riders === 1 && /Dee/.test(pre1.label) && pre1.banner && pre1.who === 'DEE JOINED THE RIDE' && pre1.sub === '2 RIDERS NOW' && pre1.bg === 'rgb(182, 214, 74)' && pre1.ink === 'rgb(15, 26, 0)', pre1);   // signature lime with dark type
  const far = await pg.evaluate(() => { const S = __V.S; S.members.set('kai', { user_id: 'kai', role: 'rider', status: 'synced', profile: { display_name: 'Kai' } }); S.positions.set('kai', { user_id: 'kai', lat: 33.1200, lng: -117.3100 }); return true; });
  await pg.waitForTimeout(2200);
  check('a rider is shown wherever they are, not only near the meet spot (here about 30 miles away)', (await pg.evaluate(() => document.querySelectorAll('#map .rider-mark:not(.meet-mark)').length)) === 2);
  await pg.evaluate(() => document.getElementById('gc-bx').click());
  await shot('group-lobby-map');
  await pg.evaluate(() => { const S = __V.S; S.ride = null; S.members.clear(); S.positions.clear(); }); await pg.waitForTimeout(2200);
  // ---- my own visibility, as a rider in someone else's ride with check-in two hours away ----
  await pg.evaluate(() => { const S = __V.S; S.ride = { id: 'vis1', name: 'Vis Test', code: 'VIS111', host_id: 'lead', status: 'scheduled', meeting_lat: 32.72, meeting_lng: -117.16, checkin_at: new Date(Date.now() + 7200e3).toISOString(), scheduled_at: new Date(Date.now() + 9000e3).toISOString() };
    S.members.clear(); S.members.set('me', { user_id: 'me', role: 'rider', status: 'synced', profile: { display_name: 'You' } }); S.members.set('lead', { user_id: 'lead', role: 'host', status: 'synced', profile: { display_name: 'Marcus' } }); S.positions.clear(); localStorage.removeItem('hideLoc:vis1'); });
  ups.length = 0; await ctx.setGeolocation({ latitude: 32.7160, longitude: -117.1612 }); await pg.waitForTimeout(3500);
  await pg.click('#gc-btn'); await pg.waitForTimeout(500);
  const v0 = await pg.evaluate(() => ({ on: document.getElementById('gc-vis-b').getAttribute('aria-checked'), lock: document.getElementById('gc-vis-b').disabled, text: document.getElementById('gc-vis-t').textContent, must: __V.mustShare() }));
  const shared = ups.filter((u) => u.user_id === 'me' && u.ride_id === 'vis1' && Math.abs(u.lat - 32.716) < 0.01);
  check('after joining, a rider is visible by default and their real position is being shared', v0.on === 'true' && !v0.lock && !v0.must && /can see where you are/.test(v0.text) && shared.length >= 1, { v0, uploads: ups.length, ups: ups.slice(-3) });
  // ---- check-in only inside the roll call radius (meet spot is ~450 m away, radius 300 ft) ----
  await pg.click('#gc-x'); await pg.waitForTimeout(400);
  const far0 = await pg.evaluate(() => { const g = __V.checkInGate(); return { ok: g.ok, far: g.far, d: Math.round(g.d), R: Math.round(g.R), here: document.getElementById('btn-here').textContent, nav: !document.getElementById('gc-nav').hidden, navText: document.getElementById('gc-nav').textContent, navBg: getComputedStyle(document.getElementById('gc-nav')).backgroundColor }; });
  writes.length = 0; await pg.evaluate(() => document.getElementById('btn-here').click()); await pg.waitForTimeout(800);
  const far1 = await pg.evaluate(() => ({ rsvp: __V.S.members.get('me').rsvp || null, responded: __V.S.responses.has('me'), toast: document.getElementById('toast').innerText }));
  check('outside the radius a rider cannot check in, and is told how far they are', !far0.ok && far0.far && far0.d > 300 && far0.R === 91 && /TOO FAR TO CHECK IN/.test(far0.here) && far1.rsvp !== 'checked_in' && !far1.responded && /Get within 300 ft to check in/.test(far1.toast) && writes.length === 0, { far0, far1, writes });
  const nb = { nav: await box('#gc-nav'), me: await box('#gc-me'), rail: await box('#rail'), sheet: await box('#sheet') };
  check('a signature-lime NAVIGATE TO RIDANZA button appears while outside the radius', far0.nav && far0.navText === 'NAVIGATE TO RIDANZA' && far0.navBg === 'rgb(182, 214, 74)' && nb.nav[0] >= nb.me[0] + nb.me[2] && nb.nav[0] + nb.nav[2] <= nb.rail[0] && nb.nav[1] + nb.nav[3] <= nb.sheet[1], nb);
  await pg.screenshot({ path: path.join(__dirname, 'shots') + '/group-navigate.png' });
  await ctx.setGeolocation({ latitude: 32.7200, longitude: -117.1601 }); await pg.waitForTimeout(3000);
  const near0 = await pg.evaluate(() => ({ ok: __V.checkInGate().ok, here: document.getElementById('btn-here').textContent, nav: !document.getElementById('gc-nav').hidden }));
  check('inside the radius the button goes away and check-in is allowed', near0.ok && near0.here === 'I’M HERE' && !near0.nav, near0);
  await pg.evaluate(() => document.getElementById('btn-here').click()); await pg.waitForTimeout(1200);
  check('checking in inside the radius goes through', await pg.evaluate(() => __V.S.responses.has('me') && __V.S.members.get('me').rsvp === 'checked_in'), writes.map((w) => w.slice(0, 60)));
  await pg.evaluate(() => { __V.S.members.get('me').rsvp = null; __V.S.responses.clear(); }); await ctx.setGeolocation({ latitude: 32.7160, longitude: -117.1612 }); await pg.waitForTimeout(3000);
  await pg.click('#gc-btn'); await pg.waitForTimeout(500);
  ups.length = 0; await pg.click('#gc-vis-b'); await pg.waitForTimeout(2500);
  const v1 = await pg.evaluate(() => ({ on: document.getElementById('gc-vis-b').getAttribute('aria-checked'), text: document.getElementById('gc-vis-t').textContent, hidden: __V.hiddenByMe(), watch: __V.S.lobbyWatch, struck: document.getElementById('gc-me').classList.contains('hid') }));
  check('the rider can switch visibility off: sharing stops and the stored position is wiped', v1.on === 'false' && v1.hidden && v1.watch == null && /Hidden from the ride until check-in/.test(v1.text) && v1.struck && ups.length >= 1 && ups.every((u) => u.accuracy_m === -1 && u.lat === 0 && u.lng === 0), { v1, ups: ups.slice(0, 2) });
  await pg.screenshot({ path: path.join(__dirname, 'shots') + '/group-visibility.png' });
  ups.length = 0; await pg.evaluate(() => { __V.S.ride.checkin_at = new Date(Date.now() - 60e3).toISOString(); }); await ctx.setGeolocation({ latitude: 32.7161, longitude: -117.1613 }); await pg.waitForTimeout(3500);
  const v2 = await pg.evaluate(() => ({ on: document.getElementById('gc-vis-b').getAttribute('aria-checked'), lock: document.getElementById('gc-vis-b').disabled, text: document.getElementById('gc-vis-t').textContent, must: __V.mustShare(), hidden: __V.hiddenByMe(), toast: document.getElementById('toast').innerText }));
  check('at check-in time visibility becomes mandatory: switch locks on, the rider is told, real position is shared again', v2.on === 'true' && v2.lock && v2.must && !v2.hidden && /Required since check-in/.test(v2.text) && /CHECK-IN TIME/.test(v2.toast) && ups.some((u) => Math.abs(u.lat - 32.716) < 0.01), { v2, ups: ups.length });
  ups.length = 0; await pg.evaluate(() => { __V.S.members.get('me').rsvp = 'cancelled'; }); await pg.waitForTimeout(2500);
  const v3 = await pg.evaluate(() => ({ on: document.getElementById('gc-vis-b').getAttribute('aria-checked'), lock: document.getElementById('gc-vis-b').disabled, text: document.getElementById('gc-vis-t').textContent, must: __V.mustShare(), watch: __V.S.lobbyWatch }));
  check('unless they cancel: a cancelled rider is not shared and their position is wiped', v3.on === 'false' && v3.lock && !v3.must && v3.watch == null && /cancelled/.test(v3.text) && ups.length >= 1 && ups.every((u) => u.accuracy_m === -1), { v3, ups: ups.length });
  await pg.click('#gc-x'); await pg.waitForTimeout(300);

  // ---- back to my location ----
  await pg.mouse.move(150, 300); await pg.mouse.down(); await pg.mouse.move(260, 420, { steps: 8 }); await pg.mouse.up(); await pg.waitForTimeout(900);
  const off = await pg.evaluate(() => { const m = __V.S.map.map, c = m.getCenter(), me = __V.S.me; return Math.hypot((c.lat - me.lat) * 111000, (c.lng - me.lng) * 93000); });
  await pg.click('#gc-me'); await pg.waitForTimeout(1500);
  const back = await pg.evaluate(() => { const m = __V.S.map.map, c = m.getCenter(), me = __V.S.me; return { d: Math.round(Math.hypot((c.lat - me.lat) * 111000, (c.lng - me.lng) * 93000)), box: (() => { const r = document.getElementById('gc-me').getBoundingClientRect(); return [Math.round(r.left), Math.round(r.bottom)]; })(), sheetTop: Math.round(document.getElementById('sheet').getBoundingClientRect().top), pill: getComputedStyle(document.getElementById('recenter')).display }; });
  check('the locate button (bottom left) brings the map back to my location after it was dragged away', off > 150 && back.d < 40 && back.box[0] === 12 && back.box[1] <= back.sheetTop && back.pill === 'none', { off: Math.round(off), back });
  // ---- the green button routes to the group ----
  await pg.evaluate(() => { __V.S.members.get('me').rsvp = null; __V.S.ride.checkin_at = new Date(Date.now() + 7200e3).toISOString(); }); await pg.waitForTimeout(2200);
  await pg.evaluate(() => document.getElementById('gc-nav').click()); await pg.waitForTimeout(7000);
  const nv = await pg.evaluate(() => ({ target: __V.S.target && [__V.S.target.kind, __V.S.target.label], scr: UI2.screen, banner: !document.getElementById('sr-nav').hidden, ins: document.getElementById('sr-ins').textContent, btn: !document.getElementById('gc-nav').hidden, stop: (() => { const e = document.getElementById('sr-stop'); return !!e && e.offsetParent !== null && e.closest('#sr-nav') !== null; })() }));
  check('tapping it opens the ride view and starts a route to the meet spot; the button steps aside', nv.target && nv.target[0] === 'meet' && nv.scr === 'ride' && nv.banner && !nv.btn && nv.stop, nv);
  await pg.screenshot({ path: path.join(__dirname, 'shots') + '/group-navigating.png' });
  await pg.evaluate(() => { const S = __V.S; clearInterval(S.tick); S.tick = null; S.target = null; S.ride = null; S.members.clear(); S.positions.clear(); document.body.classList.remove('riding'); __V.go('home'); }); await pg.waitForTimeout(2500);
  check('leaving the ride clears riders, meet spot and the chat button', await pg.evaluate(() => document.querySelectorAll('#map .rider-mark').length === 0 && document.getElementById('gc-btn').hidden));

  // ---- in a ride, as a rider who is NOT the host ----
  await pg.goto('http://localhost:8080/'); await pg.waitForTimeout(3000);
  await pg.evaluate(() => document.getElementById('btn-demo').click()); await pg.waitForTimeout(6000);
  const b0 = { gc: await box('#gc-btn'), prof: await box('.u2-prof'), old: await box('#chat-btn'), host: await pg.evaluate(() => __V.S.ride.host_id === __V.S.user.id) };
  check('a non-host rider gets the chat button, in the top right corner (the profile picture is in the menu)', !b0.host && b0.gc[4] === 'ok' && b0.gc[0] === 390 - 12 - 48 && b0.gc[1] === 12 && b0.prof[4] === 'NONE' && (!b0.old || b0.old[4] === 'NONE' || b0.old[2] === 0), b0);
  await pg.click('#gc-btn'); await pg.waitForTimeout(500);
  const p0 = await pg.evaluate(() => ({ shown: !document.getElementById('gc-pan').hidden, title: document.getElementById('gc-title').textContent, alerts: Array.from(document.querySelectorAll('#gc-pan [data-al]')).map((b) => b.dataset.al) }));
  check('chat panel opens with the rider count and six quick alerts', p0.shown && /5 RIDERS/.test(p0.title) && p0.alerts.join() === 'gas,stop,hazard,slow,wait,ok', p0);
  await pg.fill('#gc-text', 'Anyone need a stop?'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(1300);
  await incoming('dee', { text: 'Yes, 10 more miles' }); await pg.waitForTimeout(1500);
  const msgs = await pg.evaluate(() => Array.from(document.querySelectorAll('#gc-list .gc-m')).map((m) => [m.classList.contains('me'), m.querySelector('small').textContent.split(' · ')[0], m.querySelector('p').textContent]));
  check('messages go both ways: mine on the right, another rider\'s with their name', JSON.stringify(msgs.slice(-2)) === JSON.stringify([[true, 'You', 'Anyone need a stop?'], [false, 'Dee', 'Yes, 10 more miles']]) && (await pg.inputValue('#gc-text')) === '', msgs.slice(-2));
  await pg.click('#gc-pan [data-al=gas]'); await pg.waitForTimeout(1300);
  const mine = await pg.evaluate(() => ({ last: (() => { const m = Array.from(document.querySelectorAll('#gc-list .gc-m')).pop(); return [m.classList.contains('al'), m.classList.contains('me'), m.querySelector('p').textContent]; })(), payload: __V.S.feed[0].payload, banner: !document.getElementById('gc-ban').hidden, locked: document.querySelector('#gc-pan [data-al=gas]').disabled }));
  check('tapping an alert sends it once to the group (no banner for the sender)', mine.last[0] && mine.last[1] && /NEED GAS/.test(mine.last[2]) && mine.payload.alert === 'gas' && !mine.banner && mine.locked, mine);
  await shot('group-chat');
  await pg.click('#gc-x'); await pg.waitForTimeout(300);
  await incoming('tony', { text: 'Loving this road' }); await pg.waitForTimeout(1400);
  const bd = await pg.evaluate(() => ({ n: document.getElementById('gc-n').textContent, hidden: document.getElementById('gc-n').hidden, banner: !document.getElementById('gc-ban').hidden }));
  check('with the panel closed, a new message shows an unread count but no alert banner', !bd.hidden && bd.n === '1' && !bd.banner, bd);
  await incoming('tony', { text: '⚠️ HAZARD AHEAD', alert: 'hazard' }); await pg.waitForTimeout(1500);
  const bn = await pg.evaluate(() => { const b = document.getElementById('gc-ban'); return { shown: !b.hidden, who: document.getElementById('gc-bw').textContent, sub: document.getElementById('gc-bs').textContent, bg: getComputedStyle(b).backgroundColor, show: !document.getElementById('gc-bshow').hidden, size: parseFloat(getComputedStyle(document.getElementById('gc-bw')).fontSize) }; });
  check('an alert from another rider raises a banner with who, what and how far', bn.shown && bn.who === 'TONY: HAZARD AHEAD' && /(FT|MI) FROM YOU/.test(bn.sub) && bn.bg === 'rgb(239, 68, 68)' && bn.show && bn.size >= 19, bn);
  await shot('group-alert');
  await pg.click('#gc-bshow'); await pg.waitForTimeout(1200);
  check('SHOW moves the map to that rider and clears the banner', await pg.evaluate(() => document.getElementById('gc-ban').hidden && __V.S.camFree === true));
  await pg.click('#gc-btn'); await pg.waitForTimeout(500);
  check('opening the chat clears the unread count', await pg.evaluate(() => document.getElementById('gc-n').hidden));
  check('no page errors', errs.length === 0, errs);
  await b.close();
  if (results.includes(false)) process.exit(1);
})().catch((e) => { console.log('FATAL', e.message.slice(0, 700)); process.exit(1); });
