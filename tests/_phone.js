// Shared test harness: a signed-in rider with the backend mocked, on a phone-in-browser screen (390 x 664, touch).
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webp: 'image/webp', jpg: 'image/jpeg', json: 'application/json', mp3: 'audio/mpeg', webmanifest: 'application/manifest+json', bin: 'application/octet-stream' };
// the speech service stand-in's answer: a quarter second of quiet tone, as a WAV
exports.tone = () => { const sr = 22050, n = Math.round(sr * 0.25), b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(600 * Math.sin(i / 8)), 44 + i * 2); return b; };
exports.open = async (o = {}) => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: o.h || 664 }, deviceScaleFactor: o.dpr || 1, hasTouch: true, isMobile: true, geolocation: { latitude: 32.6401, longitude: -116.9716 }, permissions: ['geolocation'], serviceWorkers: 'block',
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0 Mobile/15E148 Safari/604.1' });
  await ctx.route('http://localhost:8080/**', (r) => { const p = new URL(r.request().url()).pathname, f = path.join(ROOT, p === '/' ? 'index.html' : p); if (!fs.existsSync(f)) return r.fulfill({ status: 404, body: '' }); r.fulfill({ status: 200, contentType: MIME[f.split('.').pop()] || 'application/octet-stream', body: fs.readFileSync(f) }); });
  const jwt = (x) => 'e30.' + Buffer.from(JSON.stringify(x)).toString('base64url') + '.sig', now = Math.floor(Date.now() / 1000), UID = '11111111-1111-4111-8111-111111111111';
  const session = { access_token: jwt({ sub: UID, exp: now + 3600, role: 'authenticated', email: 't@example.com' }), token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: 'r1', user: { id: UID, aud: 'authenticated', role: 'authenticated', email: 't@example.com', app_metadata: {}, user_metadata: o.meta || {}, created_at: new Date().toISOString() } };
  await ctx.route('**/auth/v1/token**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(session) }));
  // db.auth: what the app saved to the rider's own sign-in record (the chosen voice, js/piper.js)
  const db = { writes: [], rides: [], auth: [] };
  await ctx.route('**/auth/v1/user**', (r) => { const q = r.request(); if (q.method() !== 'GET') { try { const d = JSON.parse(q.postData() || 'null'); db.auth.push(d); if (d && d.data) Object.assign(session.user.user_metadata, d.data); } catch (_) {} }
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(session.user) }); });
  await ctx.route('**/rest/v1/**', (r) => { const q = r.request(), u = new URL(q.url()), t = u.pathname.split('/').pop(), m = q.method(), one = /vnd\.pgrst\.object/.test(q.headers()['accept'] || ''); let body = null; try { body = JSON.parse(q.postData() || 'null'); } catch (_) {}
    if (m !== 'GET') { db.writes.push({ m, t, body });
      if (t === 'rides' && m === 'POST') { const row = Object.assign({ id: '22222222-2222-4222-8222-222222222222', created_at: new Date().toISOString() }, Array.isArray(body) ? body[0] : body); db.rides.push(row); return r.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify(one ? row : [row]) }); }
      return r.fulfill({ status: 201, contentType: 'application/json', body: one ? '{}' : '[]' }); }
    let out = [];
    if (t === 'profiles') out = [{ id: UID, display_name: 'Tess', onboarded: true, avatar: 3 }];
    if (t === 'rides') out = db.rides;
    if (t === 'ride_members') out = db.rides.length ? [{ ride_id: db.rides[0].id, user_id: UID, role: 'host', status: 'synced', rsvp: 'going', profile: { id: UID, display_name: 'Tess', avatar: 3 } }] : [];
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(one ? out[0] || null : out) }); });
  await ctx.route('**/realtime/**', (r) => r.abort());
  // api/tts.py stand-in: any line "in the chosen voice" is a quarter second of quiet tone; db.tts lists what was asked for
  db.tts = []; const tone = (() => { const sr = 22050, n = Math.round(sr * 0.25), b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(600 * Math.sin(i / 8)), 44 + i * 2); return b; })();
  await ctx.route('**/api/tts**', (r) => { const u = new URL(r.request().url()); db.tts.push({ v: u.searchParams.get('v'), t: u.searchParams.get('t'), at: u.pathname }); if (o.ttsDown) return r.abort(); r.fulfill({ status: 200, contentType: 'audio/wav', body: tone }); });
  if (!o.realGeo) {
    await ctx.route('https://photon.komoot.io/**', (r) => { const u = new URL(r.request().url()), q = u.searchParams.get('q') || '';
      if (/reverse/.test(u.pathname)) return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ features: [{ properties: { countrycode: 'US', name: 'Birch Road', city: 'Chula Vista' }, geometry: { coordinates: [-116.9716, 32.6401] } }] }) });
      const F = /otay|mall/i.test(q) ? [{ n: 'Otay Ranch Town Center', s: 'Eastlake Parkway', lat: 32.6235, lng: -116.9665 }, { n: 'Otay Lakes County Park', s: 'Wueste Road', lat: 32.6090, lng: -116.9300 }] : /balboa/i.test(q) ? [{ n: 'Balboa Park', s: 'El Prado', lat: 32.7341, lng: -117.1446 }] : /coron|beach/i.test(q) ? [{ n: 'Coronado Beach', s: 'Ocean Boulevard', lat: 32.6859, lng: -117.1831 }] : [];
      r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ features: F.map((f) => ({ geometry: { coordinates: [f.lng, f.lat] }, properties: { name: f.n, street: f.s, city: 'San Diego', state: 'California', osm_key: 'place' } })) }) }); });
    await ctx.route('https://nominatim.openstreetmap.org/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: /reverse/.test(r.request().url()) ? JSON.stringify({ display_name: 'Birch Road, Chula Vista', address: { road: 'Birch Road', city: 'Chula Vista' } }) : '[]' }));
    await ctx.route('https://router.project-osrm.org/**', (r) => { const m = /driving\/([^?]+)/.exec(r.request().url()), pts = m ? m[1].split(';').map((x) => x.split(',').map(Number)) : []; const line = []; for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k <= 8; k++) line.push([pts[i][0] + (pts[i + 1][0] - pts[i][0]) * k / 8 + (k % 2 ? 0.002 : 0), pts[i][1] + (pts[i + 1][1] - pts[i][1]) * k / 8]);
      r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ code: 'Ok', routes: [{ distance: 16700, duration: 960, geometry: { type: 'LineString', coordinates: line }, legs: [{ steps: [{ distance: 1100, duration: 60, name: 'South Bay Expressway', maneuver: { type: 'depart', modifier: 'straight', location: pts[0] } }, { distance: 900, duration: 50, name: '', maneuver: { type: 'off ramp', modifier: 'slight right', location: line[4] } }, { distance: 14700, duration: 850, name: 'Olympic Parkway', maneuver: { type: 'turn', modifier: 'left', location: line[8] } }, { distance: 0, duration: 0, name: '', maneuver: { type: 'arrive', location: pts[pts.length - 1] } }] }] }] }) }); });
    await ctx.route(/https:\/\/overpass[^/]*\//, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"elements":[]}' }));
  }
  if (o.before) await o.before(ctx);   // extra routes or init scripts for one test, before the page loads
  const pg = await ctx.newPage(); const errs = []; const dlg = { accept: true, seen: [] }; pg.on('dialog', (d) => { dlg.seen.push(d.message()); return dlg.accept ? d.accept() : d.dismiss(); });
  pg.on('pageerror', (e) => errs.push('PE ' + (e.stack || e.message).slice(0, 400)));
  pg.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|WebSocket|net::/.test(m.text())) errs.push('CE ' + m.text().slice(0, 200)); });
  await pg.goto('http://localhost:8080/'); await pg.waitForFunction(() => window.__V, null, { timeout: 20000 }); await pg.waitForTimeout(2500);
  if (!o.signedOut) { await pg.fill('#li-email', 't@example.com'); await pg.fill('#li-pass', 'pw123456'); await pg.tap('#btn-login'); await pg.waitForTimeout(4500); }
  return { b, ctx, pg, errs, db, dlg };
};
// is this element really tappable: visible, and the topmost thing at its centre?
exports.tappable = (pg, sel) => pg.evaluate((sel) => { const e = typeof sel === 'string' ? document.querySelector(sel) : null; if (!e) return { ok: false, why: 'missing' }; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); if (r.width < 4 || r.height < 4 || getComputedStyle(e).visibility === 'hidden') return { ok: false, why: 'not visible', r: [r.x | 0, r.y | 0, r.width | 0, r.height | 0] }; const x = r.left + r.width / 2, y = r.top + r.height / 2; if (y < 0 || y > innerHeight || x < 0 || x > innerWidth) return { ok: false, why: 'off screen', r: [r.x | 0, r.y | 0, r.width | 0, r.height | 0] }; const top = document.elementFromPoint(x, y); const ok = !!top && (top === e || e.contains(top) || top.contains(e) && top.closest('label') === e.closest('label')); return { ok, why: ok ? '' : 'covered by ' + (top ? (top.id ? '#' + top.id : top.className ? '.' + String(top.className).split(' ')[0] : top.tagName) + ' in ' + ((top.closest('[id]') || {}).id || '?') : 'nothing'), r: [r.x | 0, r.y | 0, r.width | 0, r.height | 0] }; }, sel);
