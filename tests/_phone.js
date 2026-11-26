// Shared test harness: a signed-in rider with the backend mocked, on a phone-in-browser screen (390 x 664, touch).
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webp: 'image/webp', jpg: 'image/jpeg', json: 'application/json', mp3: 'audio/mpeg', webmanifest: 'application/manifest+json', bin: 'application/octet-stream' };
// the speech service stand-in's answer: a quarter second of quiet tone, as a WAV
exports.tone = () => { const sr = 22050, n = Math.round(sr * 0.25), b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(600 * Math.sin(i / 8)), 44 + i * 2); return b; };
// a 256 x 256 Terrarium elevation tile: flat at sea level, or a 300 m cone in the middle
exports.demTile = (hill) => { const zlib = require('zlib'), N = 256, raw = Buffer.alloc(N * (N * 3 + 1));
  for (let y = 0; y < N; y++) { raw[y * (N * 3 + 1)] = 0; for (let x = 0; x < N; x++) { const d = Math.hypot(x - 128, y - 128), h = hill ? Math.max(0, 300 * (1 - d / 110)) : 0, v = h + 32768, i = y * (N * 3 + 1) + 1 + x * 3; raw[i] = Math.floor(v / 256); raw[i + 1] = Math.floor(v % 256); raw[i + 2] = Math.floor((v % 1) * 256); } }
  const crcT = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcT[n] = c >>> 0; }
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]), c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(N, 0); ih.writeUInt32BE(N, 4); ih[8] = 8; ih[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]); };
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
    // ---- the profile card (js/profile.js). o.card = { riders: { id: { display_name, avatar, handle, … , stranger } }, follows: [[follower, followee]] }
    const CARD = o.card || null, FIELDS = ['handle', 'bio', 'links', 'cover'], no = (code, message, status) => r.fulfill({ status: status || 404, contentType: 'application/json', body: JSON.stringify({ code, message, details: null, hint: null }) });
    if (CARD && !db.cards) { db.cards = Object.assign({}, CARD.riders); db.cards[UID] = Object.assign({ display_name: 'Tess', avatar: 3 }, CARD.me); db.follows = (CARD.follows || []).map((x) => x.slice()); }
    const count = (k, id) => db.follows.filter((f) => f[k] === id).length, has = (a, b2) => db.follows.some((f) => f[0] === a && f[1] === b2);
    if (/\/rpc\//.test(u.pathname)) { db.writes.push({ m, t, body });
      // ---- ride invites (js/invites.js). o.invites = [{ ride_id, name, host_name, … }]; db.invites holds them with the answers
      if (o.invites && /^(my_invites|answer_invite)$/.test(t)) { if (!db.invites) db.invites = o.invites.map((x) => Object.assign({ status: 'scheduled', going: 1, maybe: 0, answer: null, created_at: new Date().toISOString() }, x));
        if (o.invitesDown) return no('PGRST202', 'Could not find the function public.' + t + ' in the schema cache');
        if (t === 'my_invites') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(db.invites) });
        const iv = db.invites.find((x) => x.ride_id === (body && body.p_ride)); if (!iv) return no('P0001', 'You were not invited to this ride', 400);
        if (!/^(going|maybe|no)$/.test(body.p_answer)) return no('P0001', 'Answer going, maybe or no', 400);
        if (iv.answer === 'going') iv.going--; if (iv.answer === 'maybe') iv.maybe--; iv.answer = body.p_answer; if (iv.answer === 'going') iv.going++; if (iv.answer === 'maybe') iv.maybe++;
        return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body.p_answer) }); }
      if (!CARD || !/^rider_(card|follows)$/.test(t)) return no('PGRST202', 'Could not find the function public.' + t + ' in the schema cache');
      if (t === 'rider_card') { const id = body && body.p_id, c = db.cards[id]; if (!c || (id !== UID && c.stranger && !has(UID, id) && !has(id, UID))) return r.fulfill({ status: 200, contentType: 'application/json', body: 'null' });
        return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id, display_name: c.display_name, avatar: c.avatar ?? null, vehicle_class: c.vehicle_class || null, handle: c.handle || null, bio: c.bio || null, links: c.links || {}, cover: c.cover || null, verified: !!c.verified,
          followers: count(1, id), following: count(0, id), i_follow: has(UID, id), follows_me: has(id, UID), can_follow: id !== UID && !c.stranger }) }); }
      const fl = body && body.p_kind === 'followers', ids = db.follows.filter((f) => f[fl ? 1 : 0] === UID).map((f) => f[fl ? 0 : 1]).reverse();
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(ids.map((id) => { const c = db.cards[id] || {}; return { id, display_name: c.display_name || 'Rider', avatar: c.avatar ?? null, handle: c.handle || null, verified: !!c.verified, i_follow: has(UID, id), can_follow: !c.stranger }; })) }); }
    if (t === 'follows') { db.writes.push({ m, t, body, q: u.search });
      if (!CARD) return no('PGRST205', "Could not find the table 'public.follows' in the schema cache");
      if (m === 'POST') { const row = Array.isArray(body) ? body[0] : body, c = db.cards[row.followee]; if (row.follower !== UID || !c || c.stranger) return no('42501', 'new row violates row-level security policy for table "follows"', 403);
        if (has(row.follower, row.followee)) return no('23505', 'duplicate key value violates unique constraint "follows_pkey"', 409); db.follows.push([row.follower, row.followee]); return r.fulfill({ status: 201, contentType: 'application/json', body: '[]' }); }
      if (m === 'DELETE') { const a = (u.searchParams.get('follower') || '').replace(/^eq\./, ''), b2 = (u.searchParams.get('followee') || '').replace(/^eq\./, ''); if (a === UID) db.follows = db.follows.filter((f) => !(f[0] === a && f[1] === b2)); return r.fulfill({ status: 204, body: '' }); }
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(db.follows.filter((f) => f[0] === UID || f[1] === UID).map((f) => ({ follower: f[0], followee: f[1] }))) }); }
    if (t === 'profiles' && m !== 'GET') { const row = Array.isArray(body) ? body[0] : body || {}, extra = FIELDS.filter((k) => k in row);
      if (extra.length && !CARD) { db.writes.push({ m, t, body, refused: true }); return no('PGRST204', "Could not find the '" + extra[0] + "' column of 'profiles' in the schema cache", 400); }
      if (CARD) { if (row.handle && Object.keys(db.cards).some((id) => id !== UID && db.cards[id].handle === row.handle)) { db.writes.push({ m, t, body, refused: true }); return no('23505', 'duplicate key value violates unique constraint "profiles_handle_key"', 409); }
        const mine = db.cards[UID]; for (const k of FIELDS.concat(['display_name', 'avatar'])) if (k in row) mine[k] = row[k]; } }
    if (m !== 'GET') { db.writes.push({ m, t, body });
      if (t === 'rides' && m === 'POST') { const row = Object.assign({ id: '22222222-2222-4222-8222-222222222222', created_at: new Date().toISOString() }, Array.isArray(body) ? body[0] : body); db.rides.push(row); return r.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify(one ? row : [row]) }); }
      return r.fulfill({ status: 201, contentType: 'application/json', body: one ? '{}' : '[]' }); }
    let out = [];
    if (t === 'profiles') out = [Object.assign({ id: UID, display_name: 'Tess', onboarded: true, avatar: 3 }, CARD ? (({ handle = null, bio = null, links = {}, cover = null, verified = false, display_name = 'Tess', avatar = 3 }) => ({ handle, bio, links, cover, verified, display_name, avatar }))(db.cards[UID]) : null)];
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
  // weather stand-ins (js/weather.js): clear skies and no alerts unless o.weather says otherwise
  // o.weather = { at: (lat, lng) => ({ code, rain, temp, gust, vis }) , alerts: [{ event, headline }] }; db.wx lists what was asked
  db.wx = [];
  await ctx.route('https://api.open-meteo.com/**', (r) => { const u = new URL(r.request().url()), la = u.searchParams.get('latitude').split(',').map(Number), ln = u.searchParams.get('longitude').split(',').map(Number); db.wx.push(la.length);
    const now = Math.floor(Date.now() / 3600e3) * 3600, time = Array.from({ length: 48 }, (_, i) => now + i * 3600);
    // with models=best_match,gfs_hrrr each variable comes twice, suffixed; o.weather.hrrr gives HRRR's own values (null: none there)
    const models = u.searchParams.get('models'); db.wxModels = (db.wxModels || []).concat([models || '']);
    if (models && o.weather && o.weather.hrrrDown) return r.fulfill({ status: 400, contentType: 'application/json', body: '{"error":true,"reason":"Cannot initialize"}' });
    const series = (v) => ({ weather_code: time.map(() => v.code), precipitation: time.map(() => v.rain), temperature_2m: time.map(() => v.temp), wind_gusts_10m: time.map(() => v.gust), visibility: time.map(() => v.vis) });
    const one = (i) => { const v = Object.assign({ code: 1, rain: 0, temp: 18, gust: 15, vis: 24000 }, o.weather && o.weather.at ? o.weather.at(la[i], ln[i]) || {} : {}), hourly = { time };
      if (!models) Object.assign(hourly, series(v));
      else { const hv = o.weather && o.weather.hrrr ? o.weather.hrrr(la[i], ln[i]) : null, hs = hv ? series(Object.assign({}, v, hv)) : null;
        for (const [k, arr] of Object.entries(series(v))) { hourly[k + '_best_match'] = arr; hourly[k + '_gfs_hrrr'] = hs ? hs[k] : arr.map(() => null); } }
      return { latitude: la[i], longitude: ln[i], hourly, current: { temperature_2m: v.temp } }; };
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(la.length === 1 ? one(0) : la.map((_, i) => one(i))) }); });
  // air quality (Open-Meteo): o.weather.aqi(lat, lng) -> US AQI (default 30, good air)
  await ctx.route('https://air-quality-api.open-meteo.com/**', (r) => { const u = new URL(r.request().url()), la = u.searchParams.get('latitude').split(',').map(Number), ln = u.searchParams.get('longitude').split(',').map(Number);
    const now = Math.floor(Date.now() / 3600e3) * 3600, time = Array.from({ length: 48 }, (_, i) => now + i * 3600);
    const one = (i) => { const a = o.weather && o.weather.aqi ? o.weather.aqi(la[i], ln[i]) : 30; return { latitude: la[i], longitude: ln[i], hourly: { time, us_aqi: time.map(() => a) } }; };
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(la.length === 1 ? one(0) : la.map((_, i) => one(i))) }); });
  // road hazards (/api/hazards): o.hazards = [features]; db.haz lists the boxes asked for
  db.haz = [];
  await ctx.route('**/api/hazards**', (r) => { const u = new URL(r.request().url()); db.haz.push(u.searchParams.get('bbox') + '|' + u.searchParams.get('only'));
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ type: 'FeatureCollection', sources: {}, features: o.hazards || [] }) }); });
  await ctx.route('https://api.weather.gov/**', (r) => r.fulfill({ status: 200, contentType: 'application/geo+json', body: JSON.stringify({ features: ((o.weather && o.weather.alerts) || []).map((a, i) => ({ geometry: a.geometry || null, properties: Object.assign({ id: 'a' + i + ':' + Math.random().toString(36).slice(2, 6), status: 'Actual', severity: 'Severe' }, a, { geometry: undefined }) })) }) }));
  // auto full screen (js/fullscreen.js) is off unless a test asks for it: the test browser cannot turn (resize) a full-screen window
  if (!o.fullscreen) await ctx.addInitScript(() => { try { if (localStorage.getItem('st-fullscreen') == null) localStorage.setItem('st-fullscreen', '0'); } catch (_) {} });
  // 3D terrain (js/terrain.js) is off unless a test asks for it; its elevation tiles are a stand-in: a hill (o.terrain = 'hill') or flat ground
  // keeping the screen on (js/awake.js) is off unless a test asks for it: the test browser refuses the request, and the app says so in a pop-up
  if (!o.wake) await ctx.addInitScript(() => { try { if (localStorage.getItem('st-wake') == null) localStorage.setItem('st-wake', '0'); } catch (_) {} });
  if (!o.terrain) await ctx.addInitScript(() => { try { if (localStorage.getItem('st-terrain') == null) localStorage.setItem('st-terrain', '0'); } catch (_) {} });
  db.dem = 0; await ctx.route('https://s3.amazonaws.com/elevation-tiles-prod/**', (r) => { db.dem++; r.fulfill({ status: 200, contentType: 'image/png', body: exports.demTile(o.terrain === 'hill') }); });
  if (o.before) await o.before(ctx);   // extra routes or init scripts for one test, before the page loads
  const pg = await ctx.newPage(); const errs = []; const dlg = { accept: true, seen: [] }; pg.on('dialog', (d) => { dlg.seen.push(d.message()); return dlg.accept ? d.accept() : d.dismiss(); });
  pg.on('pageerror', (e) => errs.push('PE ' + (e.stack || e.message).slice(0, 400)));
  pg.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|WebSocket|net::/.test(m.text())) errs.push('CE ' + m.text().slice(0, 200)); });
  await pg.goto('http://localhost:8080' + (o.path || '/')); await pg.waitForFunction(() => window.__V, null, { timeout: 20000 }); await pg.waitForTimeout(2500);
  if (!o.signedOut) { await pg.fill('#li-email', 't@example.com'); await pg.fill('#li-pass', 'pw123456'); await pg.tap('#btn-login'); await pg.waitForTimeout(4500); }
  return { b, ctx, pg, errs, db, dlg };
};
// is this element really tappable: visible, and the topmost thing at its centre?
exports.tappable = (pg, sel) => pg.evaluate((sel) => { const e = typeof sel === 'string' ? document.querySelector(sel) : null; if (!e) return { ok: false, why: 'missing' }; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); if (r.width < 4 || r.height < 4 || getComputedStyle(e).visibility === 'hidden') return { ok: false, why: 'not visible', r: [r.x | 0, r.y | 0, r.width | 0, r.height | 0] }; const x = r.left + r.width / 2, y = r.top + r.height / 2; if (y < 0 || y > innerHeight || x < 0 || x > innerWidth) return { ok: false, why: 'off screen', r: [r.x | 0, r.y | 0, r.width | 0, r.height | 0] }; const top = document.elementFromPoint(x, y); const ok = !!top && (top === e || e.contains(top) || top.contains(e) && top.closest('label') === e.closest('label')); return { ok, why: ok ? '' : 'covered by ' + (top ? (top.id ? '#' + top.id : top.className ? '.' + String(top.className).split(' ')[0] : top.tagName) + ' in ' + ((top.closest('[id]') || {}).id || '?') : 'nothing'), r: [r.x | 0, r.y | 0, r.width | 0, r.height | 0] }; }, sel);
