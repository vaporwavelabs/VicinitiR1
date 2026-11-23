// Staggered roll-out (js/waves.js), the "in formation" voice lines, and gas found along a group ride's route ahead of time.
// The backend is mocked: database writes are recorded, nothing is sent anywhere.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs'), ROOT = process.env.VICINITI_ROOT || path.join(__dirname, '..');
const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webp: 'image/webp', jpg: 'image/jpeg', json: 'application/json', mp3: 'audio/mpeg', webmanifest: 'application/manifest+json', bin: 'application/octet-stream' };
const results = []; const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail) : '')); };
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const open = async (o = {}) => {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, geolocation: { latitude: 32.7200, longitude: -117.1600 }, permissions: ['geolocation'], serviceWorkers: 'block' });
    await ctx.route('http://localhost:8080/**', (r) => { const p = new URL(r.request().url()).pathname, f = path.join(ROOT, p === '/' ? 'index.html' : p); if (/^\/api\/tts/.test(p)) return r.fulfill({ status: 200, contentType: 'audio/wav', body: require('./_phone.js').tone() });
      if (!f.startsWith(ROOT) || !fs.existsSync(f)) return r.fulfill({ status: 404, body: 'not found' }); r.fulfill({ status: 200, contentType: MIME[f.split('.').pop()] || 'application/octet-stream', body: fs.readFileSync(f) }); });
    const db = { subgroups: [], members: [], events: [] }; let gid = 0;
    await ctx.route('**/rest/v1/**', (r) => { const q = r.request(), u = new URL(q.url()), t = u.pathname.split('/').pop(), m = q.method(); let body = null; try { body = JSON.parse(q.postData() || 'null'); } catch (_) {}
      const one = /vnd\.pgrst\.object/.test(q.headers()['accept'] || '');
      if (m === 'POST' && t === 'subgroups') { const row = Object.assign({ id: 'g' + (++gid), created_at: new Date().toISOString() }, Array.isArray(body) ? body[0] : body); db.subgroups.push(row); return r.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify(one ? row : [row]) }); }
      if (m !== 'GET') { if (t === 'ride_members') db.members.push({ body, who: u.searchParams.get('user_id') }); if (t === 'ride_events') db.events.push(body); return r.fulfill({ status: 201, contentType: 'application/json', body: one ? '{}' : '[]' }); }
      r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }); });
    await ctx.route('**/realtime/**', (r) => r.abort());
    await ctx.route('https://router.project-osrm.org/**', (r) => r.fulfill({ status: 503, body: '' }));
    // no real map services from tests (the route prescan would otherwise reach Nominatim): only what a test mocks below
    await ctx.route(/https:\/\/(photon\.komoot\.io|overpass[^/]*|nominatim\.openstreetmap\.org)\//, (r) => r.fulfill({ status: 503, body: '' }));
    if (o.nominatim) await ctx.route('https://nominatim.openstreetmap.org/**', o.nominatim);
    const pg = await ctx.newPage(); const errs = [];
    pg.on('pageerror', (e) => errs.push((e.stack || e.message).slice(0, 300))); pg.on('dialog', (d) => d.accept());
    await pg.goto('http://localhost:8080/'); await pg.waitForFunction(() => window.__V && window.Waves && window.Piper, null, { timeout: 20000 });
    await pg.evaluate(() => { window.__said = []; const sp0 = Piper.said.push.bind(Piper.said); Piper.said.push = (k) => { __said.push(String(k).replace(/^[a-z]+: /, '')); return sp0(k); }; window.__cued = []; const c0 = Piper.cue; Piper.cue = (k, m, o) => { __cued.push({ k: k || m, t: Date.now() }); return c0(k, m, o); }; });
    return { ctx, pg, errs, db };
  };
  const NAMES = ['Host', 'Ana', 'Ben', 'Cruz', 'Dee', 'Eli', 'Fay', 'Gus', 'Hana', 'Ivo', 'Jo', 'Kai', 'Lu', 'Mo'];
  const T0 = Date.parse('2026-11-14T09:00:00Z');

  /* ================= 1. the host's phone puts riders in waves as they check in ================= */
  let { ctx, pg, errs, db } = await open();
  await pg.evaluate(([NAMES]) => { const S = __V.S; S.demo = false; S.solo = false; S.user = { id: 'u0' }; S.feed = [];
    S.ride = { id: 'big1', name: 'Sunday Run', code: 'BIG111', host_id: 'u0', status: 'scheduled', radius_ft: 300, checkin_radius_ft: 300, meeting_lat: 32.72, meeting_lng: -117.16, meeting_label: 'Coffee stop' };
    S.members.clear(); S.groups.clear(); NAMES.forEach((n, i) => S.members.set('u' + i, { user_id: 'u' + i, role: i ? 'rider' : 'host', status: 'synced', rsvp: 'going', profile: { display_name: n } }));
    localStorage.removeItem('waves:big1'); }, [NAMES]);
  check('a large ride (14 riders, groups of 6) uses staggered roll-out; a small one does not', await pg.evaluate(() => { const a = Waves.active(); const keep = new Map(__V.S.members); [...__V.S.members.keys()].slice(5).forEach((k) => __V.S.members.delete(k)); const small = Waves.active(); keep.forEach((v, k) => __V.S.members.set(k, v)); return a && !small; }));
  // riders check in out of list order: first come is first served
  const order = [3, 1, 9, 2, 7, 13, 4, 5, 11, 6, 8, 10, 12];
  for (let i = 0; i < order.length; i++) {
    await pg.evaluate(([id, at]) => { const m = __V.S.members.get(id); m.rsvp = 'checked_in'; m.checked_in_at = new Date(at).toISOString(); }, ['u' + order[i], T0 + i * 60e3]);
    if (i % 4 === 3 || i === order.length - 1) await pg.evaluate(() => Waves.assign());
  }
  const W = await pg.evaluate(() => { const S = __V.S, g = [...S.groups.values()].filter((x) => /^WAVE/.test(x.name)).sort((a, b) => a.name.localeCompare(b.name));
    return g.map((x) => ({ name: x.name, leader: x.leader_id, color: x.color, members: [...S.members.values()].filter((m) => m.subgroup_id === x.id).map((m) => m.user_id), subhosts: [...S.members.values()].filter((m) => m.subgroup_id === x.id && m.role === 'subhost').map((m) => m.user_id) })); });
  const ids = (a) => a.map((i) => 'u' + i).sort().join();
  check('first come, first served: the host leads wave 1 with the first 5 riders in', W[0] && W[0].name === 'WAVE 1' && W[0].leader === 'u0' && W[0].members.slice().sort().join() === ids([0, 3, 1, 9, 2, 7]), W[0]);
  check('the 6th rider in starts wave 2 and leads it (sub-leader), the next 5 fill it', W[1] && W[1].name === 'WAVE 2' && W[1].leader === 'u13' && W[1].subhosts.join() === 'u13' && W[1].members.slice().sort().join() === ids([13, 4, 5, 11, 6, 8]), W[1]);
  check('the last riders in make wave 3, led by the first of them', W[2] && W[2].name === 'WAVE 3' && W[2].leader === 'u10' && W[2].members.slice().sort().join() === ids([10, 12]) && W.length === 3, W[2]);
  check('the database got the waves and every assignment (sub-leaders promoted)', db.subgroups.map((g) => g.name + ':' + g.leader_id).join() === 'WAVE 1:u0,WAVE 2:u13,WAVE 3:u10' && db.members.filter((m) => m.body && m.body.subgroup_id).length === 14 && db.members.filter((m) => m.body && m.body.role === 'subhost').map((m) => m.who).join() === 'eq.u13,eq.u10', { sg: db.subgroups.map((g) => g.name), n: db.members.length });
  check('assigning again changes nothing (nobody is moved twice)', await pg.evaluate(async () => { const before = JSON.stringify([...__V.S.members.values()].map((m) => m.subgroup_id)); await Waves.assign(); return before === JSON.stringify([...__V.S.members.values()].map((m) => m.subgroup_id)); }) && db.subgroups.length === 3);
  // lobby: the host sees the waves filling up
  await pg.evaluate(() => __V.startRideUI()); await pg.waitForTimeout(2500);
  const lob = await pg.evaluate(() => { const l = document.querySelector('#launch .wv-line'); return l ? { head: l.querySelector('b').textContent, chips: Array.from(l.querySelectorAll('.wv-chips i')).map((i) => i.textContent + (i.classList.contains('me') ? '*' : '')) } : null; });
  check('the launch card shows the waves and how full each one is', lob && lob.head === 'YOUR GROUP · WAVE 1 OF 3 · ROLLS OUT FIRST' && lob.chips.join() === 'W1 · 6/6*,W2 · 6/6,W3 · 2/6', lob);
  await pg.screenshot({ path: path.join(__dirname, 'shots', 'waves-lobby.png') });
  // groups screen: riders per wave and minutes between waves
  await pg.evaluate(() => __V.go('groups')); await pg.waitForTimeout(1300);
  await pg.click('#wv-set [data-wv=gap][data-d="1"]'); await pg.waitForTimeout(200);
  const cfg = await pg.evaluate(() => ({ cfg: Waves.cfg(), shown: [document.getElementById('wv-size').textContent, document.getElementById('wv-gap').textContent], vis: !document.getElementById('wv-set').hidden }));
  check('the host can set riders per wave and minutes between waves (kept for this ride)', cfg.vis && cfg.cfg.gap === 3 && cfg.cfg.size === 6 && cfg.shown.join() === '6,3', cfg);
  await pg.screenshot({ path: path.join(__dirname, 'shots', 'waves-settings.png') });
  await pg.click('#wv-set [data-wv=gap][data-d="-1"]');
  // start: the countdown carries the plan, wave 1 counts down now
  await pg.evaluate(() => __V.go('ride')); await pg.waitForTimeout(1500);
  await pg.evaluate(() => { const f = document.getElementById('ln-force') || document.getElementById('ln-ready'); f.click(); }); await pg.waitForTimeout(800);
  await pg.evaluate(() => { const k = document.querySelector('#ln-knob'), w = document.querySelector('#ln-slide').clientWidth, o = { bubbles: true, pointerId: 1, isPrimary: true };
    k.dispatchEvent(new PointerEvent('pointerdown', Object.assign({ clientX: 10 }, o))); k.dispatchEvent(new PointerEvent('pointermove', Object.assign({ clientX: 10 + w }, o))); k.dispatchEvent(new PointerEvent('pointerup', Object.assign({ clientX: 10 + w }, o))); });
  await pg.waitForTimeout(700);
  const cd = db.events.find((e) => e && e.type === 'countdown'), sg = db.subgroups.map((g) => g.id);
  const hostCd = await pg.evaluate(() => ({ cd: !document.getElementById('cd').hidden, hold: !document.getElementById('wv-hold').hidden }));
  check('the start countdown sent to everyone carries the wave order and the gap; the host’s wave 1 counts down at once', cd && cd.payload.waves && cd.payload.waves.gap === 120000 && cd.payload.waves.order.join() === sg.join() && hostCd.cd && !hostCd.hold, { waves: cd && cd.payload.waves, hostCd });
  check('no page errors (host)', errs.length === 0, errs); await ctx.close();

  /* ================= 2. a rider in wave 2 holds, then gets their own countdown ================= */
  ({ ctx, pg, errs, db } = await open());
  await pg.evaluate(([NAMES]) => { const S = __V.S; S.demo = false; S.solo = false; S.user = { id: 'u5' }; S.feed = [];
    S.ride = { id: 'big1', name: 'Sunday Run', code: 'BIG111', host_id: 'u0', status: 'scheduled', radius_ft: 300, meeting_lat: 32.72, meeting_lng: -117.16 };
    S.members.clear(); S.groups.clear(); ['g1', 'g2', 'g3'].forEach((id, i) => S.groups.set(id, { id, name: 'WAVE ' + (i + 1), color: '#b6d64a', leader_id: ['u0', 'u13', 'u10'][i] }));
    NAMES.forEach((n, i) => S.members.set('u' + i, { user_id: 'u' + i, role: i === 0 ? 'host' : [13, 10].includes(i) ? 'subhost' : 'rider', status: 'synced', rsvp: 'checked_in', profile: { display_name: n }, subgroup_id: [0, 3, 1, 9, 2, 7].includes(i) ? 'g1' : [10, 12].includes(i) ? 'g3' : 'g2' }));
    __V.startRideUI(); }, [NAMES]);
  await pg.waitForTimeout(1500); await ctx.setGeolocation({ latitude: 32.7201, longitude: -117.1600 }); await pg.waitForTimeout(800);   // a fix for this phone (headless Chrome reports one when it changes)
  const start = Date.now(), at = start + 10400, plan = { gap: 15000, order: ['g1', 'g2', 'g3'] };
  await pg.evaluate(([at, plan]) => { __V.onEvent({ type: 'countdown', user_id: 'u0', payload: { at, waves: plan } }); }, [at, plan]);
  await pg.waitForTimeout(500);
  const h1 = await pg.evaluate(() => ({ hold: !document.getElementById('wv-hold').hidden, k: document.getElementById('wv-k').textContent, t: document.getElementById('wv-t').textContent, l: document.getElementById('wv-l').textContent, s: document.getElementById('wv-s').textContent, cd: !document.getElementById('cd').hidden, cued: __cued.map((c) => c.k) }));
  check('a wave-2 rider sees a hold card: WAVE 2 OF 3, time to roll out, their wave leader; no countdown yet', h1.hold && h1.k === 'WAVE 2 OF 3' && /^0:2\d$/.test(h1.t) && h1.l === 'LEADER · MO' && h1.s === 'GET READY' && !h1.cd, h1);   // under a minute to go (the test uses a 15 s gap)
  check('and hears that wave 1 is rolling and to wait for their turn, then "one minute to roll out"', h1.cued.filter((x) => !/arrived at your destination|Systems online/.test(x)).join() === 'wave_hold,One minute to roll out.', h1.cued);   // the start-up and arrival lines are not part of this
  await pg.screenshot({ path: path.join(__dirname, 'shots', 'waves-hold.png') });
  await pg.evaluate(([at, plan]) => { __V.onEvent({ type: 'countdown', user_id: 'u0', payload: { at, waves: plan } }); }, [at, plan]);   // the same start echoed back
  await pg.waitForTimeout(300);
  check('the same start heard twice does not restart the hold', await pg.evaluate(() => __cued.filter((c) => c.k === 'wave_hold').length) === 1);
  check('riders who never checked in roll with the last wave; the host rolls first', await pg.evaluate((plan) => { const S = __V.S, keep = S.user; const me = S.members.get('u5'); const g = me.subgroup_id; me.subgroup_id = null; const late = Waves.myIndex(plan); me.subgroup_id = g; S.user = { id: 'u0' }; const host = Waves.myIndex(plan); S.user = keep; return late === 2 && host === 0; }, plan));
  // my turn: wave 2 leaves 15 s after wave 1, its 10 s countdown starts ~10 s before that
  await pg.waitForFunction(() => !document.getElementById('cd').hidden, null, { timeout: 20000 });
  const cdAt = Date.now() - start;
  check('the wave-2 countdown starts about 10 s before its turn (wave 1 + 15 s), and the hold card goes away', cdAt > 13000 && cdAt < 16500 && await pg.evaluate(() => document.getElementById('wv-hold').hidden), { cdAt });
  await pg.waitForFunction(() => __V.S.ride.status === 'live' && __cued.some((c) => c.k === 'ride_started'), null, { timeout: 15000 });
  const rs = await pg.evaluate(() => __cued.find((c) => c.k === 'ride_started').t);
  check('"ride started" is said when my wave rolls out, not when wave 1 does', rs - start > 25000 && rs - start < 28500, { at: rs - start });

  /* ================= 3. voice: out of formation and back in formation (in the rider's language) ================= */
  await pg.evaluate(() => { Piper.setLang('spanish'); __said.length = 0; __cued.length = 0; });
  // my wave leader (Mo) is 600 m ahead: out of formation after ~8 s
  await pg.evaluate(() => { __V.S.positions.set('u13', { user_id: 'u13', lat: 32.7254, lng: -117.1600, _rx: Date.now() + 3600e3 }); });
  await pg.waitForFunction(() => __said.some((s) => /fuera de formación/.test(s)), null, { timeout: 20000 }).catch(() => {});
  const out = await pg.evaluate(() => ({ said: __said.slice(), cued: __cued.map((c) => c.k) }));
  check('falling out of formation: "Estás fuera de formación. Alcanza al grupo." (Spanish) then the distance warning', out.said.includes('Estás fuera de formación. Alcanza al grupo.') && out.cued.includes('out_of_formation') && out.cued.some((k) => /^drifting_/.test(k)), out);
  await pg.evaluate(() => { __said.length = 0; __V.S.positions.set('u13', { user_id: 'u13', lat: 32.7203, lng: -117.1600, _rx: Date.now() + 3600e3 }); });
  await pg.waitForFunction(() => __said.some((s) => /en formación/.test(s)), null, { timeout: 10000 }).catch(() => {});
  const back = await pg.evaluate(() => __said.slice());
  check('back inside the leader’s radius: "Estás en formación. Buen ritmo."', back.includes('Estás en formación. Buen ritmo.'), back);
  check('English and Filipino lines too', await pg.evaluate(() => { const out = []; for (const l of ['english', 'filipino']) { Piper.setLang(l); out.push(Piper.line('in_formation'), Piper.line('out_of_formation')); } Piper.setLang('spanish'); return out.join('|') === 'You’re in formation. Good pace.|You’re out of formation. Close the gap.|Nasa formation ka. Maganda ang takbo mo.|Wala ka sa formation. Habulin mo ang grupo.'; }));
  check('no page errors (rider)', errs.length === 0, errs); await ctx.close();

  /* ================= 4. a small ride rolls out together, as before ================= */
  ({ ctx, pg, errs, db } = await open());
  const small = await pg.evaluate(() => { const S = __V.S; S.demo = false; S.user = { id: 'a' }; S.ride = { id: 'small1', host_id: 'a', status: 'scheduled' }; S.members.clear(); S.groups.clear();
    ['a', 'b', 'c', 'd'].forEach((id) => S.members.set(id, { user_id: id, role: id === 'a' ? 'host' : 'rider', status: 'synced', rsvp: 'checked_in', profile: { display_name: id } }));
    return { active: Waves.active(), plan: Waves.plan() }; });
  await pg.evaluate(() => Waves.assign());
  check('a ride of 4: no waves, no groups created, one countdown for everyone', !small.active && small.plan === null && db.subgroups.length === 0, small);
  await ctx.close();

  /* ================= 5. gas along the route, found before the ride ================= */
  const nomCalls = [];
  ({ ctx, pg, errs, db } = await open({ nominatim: (r) => { const u = new URL(r.request().url()); nomCalls.push({ t: Date.now(), vb: u.searchParams.get('viewbox') });
    const [w, n, e, s] = u.searchParams.get('viewbox').split(',').map(Number), lat = (n + s) / 2, lng = (w + e) / 2;
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ osm_type: 'node', osm_id: Math.round(lat * 1e4), lat: String(lat + 0.001), lon: String(lng), name: 'Shell', address: { road: 'Route Road' }, extratags: { opening_hours: '24/7' } }]) }); } }));
  await pg.evaluate(() => { const S = __V.S; S.demo = false; S.solo = false; S.user = { id: 'me' }; S.ride = { id: 'route1', host_id: 'x', status: 'scheduled', meeting_lat: 32.7157, meeting_lng: -117.1611, route_stops: [{ lat: 32.95, lng: -117.10 }], end_lat: 33.1192, end_lng: -117.0864 }; localStorage.removeItem('gasRoute:route1'); });
  const t5 = Date.now(); await pg.evaluate(() => Search.prescan()); const took = Date.now() - t5;
  const gaps = nomCalls.slice(1).map((c, i) => c.t - nomCalls[i].t);
  const pre = await pg.evaluate(() => ({ n: Search.routeGas, saved: JSON.parse(localStorage.getItem('gasRoute:route1') || 'null') }));
  check('group ride: the route (meet → stop → end, ~50 km) is scanned for gas in the background, one request a second at most', nomCalls.length >= 6 && nomCalls.length <= 14 && gaps.every((g) => g >= 1000) && pre.n === nomCalls.length && pre.saved && pre.saved.els.length === pre.n, { calls: nomCalls.length, minGap: Math.min(...gaps), took, n: pre.n });
  check('scanning again is not repeated for the same route', await pg.evaluate(async () => { await Search.prescan(); return true; }) && nomCalls.length === pre.n);
  await ctx.setOffline(true);
  await pg.evaluate(() => __V.go('home')); await pg.waitForTimeout(600);
  await pg.click('#sr-btn'); await pg.waitForTimeout(250); const g0 = Date.now(); await pg.click('#sr-pan [data-k=gas]');
  const got = await pg.waitForFunction(() => document.querySelectorAll('#sr-res .sr-row').length > 0, null, { timeout: 4000, polling: 50 }).then(() => Date.now() - g0, () => null);
  const list = await pg.evaluate(() => ({ n: document.querySelectorAll('#sr-res .sr-row').length, src: (document.querySelector('#sr-res .sr-src') || {}).textContent }));
  check('searching GAS in the ride lists the route’s stations at once, even with no signal', got != null && got < 800 && list.n >= 1 && /ride route/.test(list.src), { got, list });
  check('no page errors (route gas)', errs.length === 0, errs); await ctx.close();

  await b.close();
  if (results.includes(false)) process.exit(1);
})().catch((e) => { console.log('FATAL', e.message.slice(0, 800)); process.exit(1); });
