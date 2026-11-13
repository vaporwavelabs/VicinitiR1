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
  const pre1 = await pg.evaluate(() => ({ riders: document.querySelectorAll('#map .rider-mark:not(.meet-mark)').length, label: (document.querySelector('#map .rider-mark:not(.meet-mark)') || {}).innerText, toast: document.getElementById('toast').innerText }));
  check('a rider who joins is announced and appears on the map straight away', pre1.riders === 1 && /Dee/.test(pre1.label) && /DEE JOINED THE RIDE/.test(pre1.toast), pre1);
  await shot('group-lobby-map');
  await pg.evaluate(() => { const S = __V.S; S.ride = null; S.members.clear(); S.positions.clear(); }); await pg.waitForTimeout(2200);
  check('leaving the ride clears riders, meet spot and the chat button', await pg.evaluate(() => document.querySelectorAll('#map .rider-mark').length === 0 && document.getElementById('gc-btn').hidden));

  // ---- in a ride, as a rider who is NOT the host ----
  await pg.goto('http://localhost:8080/'); await pg.waitForTimeout(3000);
  await pg.evaluate(() => document.getElementById('btn-demo').click()); await pg.waitForTimeout(6000);
  const b0 = { gc: await box('#gc-btn'), prof: await box('.u2-prof'), old: await box('#chat-btn'), host: await pg.evaluate(() => __V.S.ride.host_id === __V.S.user.id) };
  check('a non-host rider gets the chat button, under the profile button', !b0.host && b0.gc[4] === 'ok' && b0.gc[0] === b0.prof[0] && b0.gc[1] > b0.prof[1] + b0.prof[3] && (!b0.old || b0.old[4] === 'NONE' || b0.old[2] === 0), b0);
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
