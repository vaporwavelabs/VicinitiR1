// SIMPLE VIEW (js/simple-view.js): the one close follow view as an option in the ride MENU and Settings, fed by the ride
// that is on: riders with their gaps, the next turn, speed and limit; steps aside for a roll call and the trip card.
// Phone-size touch screen, backend mocked (tests/_phone.js). Pass a file path to also save a screenshot.
const H = require('./_phone.js');
const results = []; const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail).slice(0, 520) : '')); };
(async () => {
  const { b, pg, errs } = await H.open({ h: 844 }); const E = (f, a) => pg.evaluate(f, a);
  await pg.waitForTimeout(1500);
  check('the ride MENU has SIMPLE VIEW and Settings has START EVERY RIDE IN SIMPLE VIEW (off)', await E(() => !!window.SimpleView && !!document.getElementById('mn-simple') && document.getElementById('st-simple') && !document.getElementById('st-simple').checked && !SimpleView.on));
  await E(() => document.getElementById('btn-just-ride').click()); await pg.waitForFunction(() => __V.S.solo && __V.S.startedAt && __V.S.map, null, { timeout: 20000 }).catch(() => {});
  // a group ride under way: you heading north at 15 m/s; Nora (leader) 40 m ahead, Cam 30 m behind, Ivo 90 m behind and marked as falling behind
  await E(() => { const S = __V.S, me = S.user.id, LAT = 32.64, LNG = -116.97, m = 1 / 110540;
    window.__me = { lat: LAT, lng: LNG, speed: 15, heading: 0, t: Date.now() }; window.__hold = setInterval(() => { S.me = Object.assign({}, window.__me, { t: Date.now() }); }, 60); S.me = window.__me;
    S.solo = false; document.body.classList.remove('solo'); S.ride = { id: 'r-sv', name: 'Canyon Run', status: 'live', host_id: 'nora', radius_ft: 300 }; S.startedAt = Date.now();
    const mem = (id, name, role, status) => S.members.set(id, { user_id: id, role, status, rsvp: 'going', profile: { display_name: name } });
    S.members.clear(); mem(me, 'Tess', 'rider', 'synced'); mem('nora', 'Nora', 'host', 'synced'); mem('cam', 'Cam', 'rider', 'synced'); mem('ivo', 'Ivo', 'rider', 'at_risk'); mem('gone', 'Gone', 'rider', 'left');
    const pos = (id, dy) => S.positions.set(id, { user_id: id, lat: LAT + dy * m, lng: LNG, speed_mph: 33.554, heading: 0, recorded_at: new Date().toISOString() });
    S.positions.clear(); pos('nora', 40); pos('cam', -30); pos('ivo', -90); pos('gone', -10); });
  await E(() => { __V.menu(true); document.getElementById('mn-simple').click(); }); await pg.waitForFunction(() => document.querySelectorAll('#sv .sv-rd').length === 3, null, { timeout: 15000 }).catch(() => {}); await pg.waitForTimeout(1500);
  const look = () => E(() => { const q = (s) => document.querySelector(s), tx = (s) => (q(s) ? q(s).textContent : null);
    return { shown: !!q('#sv') && !q('#sv').hidden, map: !!SimpleView.map, riders: [...document.querySelectorAll('#sv .sv-rd')].map((e) => e.className.replace('sv-rd', '').trim() + '|' + e.querySelector('b').textContent + '|' + e.querySelector('i').textContent).sort(),
      dist: tx('#sv-dist'), street: tx('#sv-street'), turn: q('#sv-turn') ? (q('#sv-turn').hidden ? 'hidden' : q('#sv-turn').className.baseVal) : null, speed: tx('#sv-speed'), limit: q('#sv-limit').hidden ? null : tx('#sv-limit'), over: q('#sv-spd').classList.contains('over'),
      form: tx('#sv-form-t'), warn: q('#sv-form').classList.contains('warn'), count: tx('#sv-count'), ahead: tx('#sv-gap-a'), behind: tx('#sv-gap-b'), gap: !q('#sv-gap').hidden, dot: q('#sv-gap-dot').style.left, pressed: q('#mn-simple').getAttribute('aria-pressed'), route: SimpleView.map && SimpleView.map.getSource('r') ? (SimpleView.map.getSource('r')._data.features || []).length : null }; });
  const a = await look();
  check('SIMPLE VIEW in the MENU puts the one view over the ride screen, with its own map', a.shown && a.map && a.pressed === 'true', { shown: a.shown, map: a.map });
  check('every rider with a position is on it by name, with the gap in seconds to the rider in front; the leader is marked; a rider who left is not', JSON.stringify(a.riders) === JSON.stringify(['far|Ivo|4.0s', 'lead|Nora|lead', '|Cam|2.0s']), a.riders);
  check('a rider the app has falling behind is orange, and the line at the bottom says who', a.form === 'IVO IS FALLING BACK' && a.warn && a.count === '4 RIDERS', { form: a.form, count: a.count });
  check('your spacing: the rider ahead and your gap to them, the rider behind and theirs to you', a.gap && a.ahead === 'Nora 2.7s' && a.behind === 'Cam 2.0s' && parseFloat(a.dot) > 35 && parseFloat(a.dot) < 50, { ahead: a.ahead, behind: a.behind, dot: a.dot });
  check('speed in the rider’s units (34 mph), no limit sign when the road’s limit is not known, no turn when not navigating (trip distance and the ride’s name instead)', a.speed === '34' && a.limit === null && !a.over && a.turn === 'hidden' && a.street === 'Canyon Run' && / (ft|mi)$/.test(a.dist), { speed: a.speed, turn: a.turn, dist: a.dist, street: a.street });

  // navigating, with a known limit
  await E(() => { const S = __V.S, info = { step: { type: 'turn', mod: 'left', name: 'Otay Lakes Road' }, toNext: 182.88, remaining: 5000, eta: 300, off: false, arrived: false, street: 'Birch Road' };
    window.Limit = window.Limit || {}; window.Limit.now = { m: 25, k: 40 };
    S.target = { lat: 32.7, lng: -116.9, label: 'CANYON CAFE', kind: 'search' }; S.navInfo = info;
    S.nav = { rt: { geometry: { type: 'LineString', coordinates: [[-116.97, 32.64], [-116.97, 32.66], [-116.9, 32.7]] }, steps: [] }, update: () => info }; });
  await pg.waitForTimeout(1200); const n = await look();
  check('navigating: the next turn (left), how far in feet, the street, and the blue line of the directions', n.turn === 'left' && n.dist === '600 ft' && n.street === 'Otay Lakes Road' && n.route === 1, { turn: n.turn, dist: n.dist, street: n.street, route: n.route });
  check('the limit shows under your speed, and your speed turns red over it', n.limit === '25' && n.over && n.speed === '34', { speed: n.speed, limit: n.limit, over: n.over });
  if (process.argv[2]) await pg.screenshot({ path: process.argv[2] });
  await E(() => { __V.S.units = 'kmh'; }); await pg.waitForTimeout(700); const k = await look();
  check('in km/h units: 54, limit 40, the turn in metres', k.speed === '54' && k.limit === '40' && k.dist === '180 m', { speed: k.speed, limit: k.limit, dist: k.dist });
  await E(() => { __V.S.units = 'mph'; });

  // it steps aside for what needs an answer
  // roll call: the app's roll call screen, shown as a sheet in this view
  await E(() => { __V.S.ride.meeting_lat = 32.64 + 60 / 110540; __V.S.ride.meeting_lng = -116.97; __V.S.ride.checkin_radius_ft = 150;   /* the meet spot 60 m ahead: only Nora is inside 150 ft of it */ __V.S.rollcall = { user_id: 'nora' }; __V.go('rollcall'); __V.renderRollcall(); }); await pg.waitForTimeout(1600);
  const rc = await E(() => { const q = (s) => document.querySelector(s); return { shown: !q('#sv').hidden, sheet: !q('#sv-rc').hidden, count: q('#sv-rc-count').textContent, app: q('#rc-count').textContent, sub: q('#sv-rc-sub').textContent, rows: [...document.querySelectorAll('#sv-rc-list .sv-rc-row')].map((r) => (r.classList.contains('in') ? '+' : '-') + r.querySelector('b').textContent + ':' + r.querySelector('i').textContent), hud: getComputedStyle(q('#sv-hud')).display, keys: [...document.querySelectorAll('#sv-rc-keys button')].filter((x) => !x.hidden).map((x) => x.textContent) }; });
  check('a roll call shows in this view as a sheet over the map: the app’s own count, who is HERE and how far the others are', rc.shown && rc.sheet && rc.count === rc.app && rc.count === '1/4' && rc.rows.length === 4 && rc.rows.filter((r) => /^\+.*:HERE$/.test(r)).join() === '+Nora:HERE' && rc.rows.filter((r) => /^-\w+:\d+ ft$/.test(r)).length === 3 && rc.hud === 'none' && /Called by Nora/.test(rc.sub), rc);
  check('…with I’M HERE (you are not counted yet) and BACK (CALL ROLL only for the leader)', rc.keys.join() === 'I’M HERE,BACK', rc.keys);
  await E(() => document.getElementById('sv-rc-here').click()); await pg.waitForTimeout(1200);
  const rc2 = await E(() => ({ here: document.getElementById('sv-rc-here').hidden, mine: __V.S.responses.has(__V.S.user.id) }));
  check('I’M HERE answers the roll call (the app’s own answer) and the button goes', rc2.here && rc2.mine, rc2);
  await E(() => document.getElementById('sv-rc-back').click()); await pg.waitForTimeout(900); const y2 = await look();
  check('BACK returns to the ride in this view', y2.shown && y2.riders.length === 3 && (await E(() => document.getElementById('sv-rc').hidden && document.querySelector('.screen.active').dataset.screen === 'ride')), { shown: y2.shown });
  await E(() => document.body.classList.add('sr-sumon')); await pg.waitForTimeout(400); const y3 = await look(); await E(() => document.body.classList.remove('sr-sumon')); await pg.waitForTimeout(400);
  check('the trip card takes it off the screen and it comes back afterwards (START must be reachable)', !y3.shown && (await look()).shown);

  // + and −
  const cam = () => E(() => { const m = SimpleView.map, c = m.getCenter(), me = __V.S.me, r = document.getElementById('sv-me').getBoundingClientRect(), p = m.project([me.lng, me.lat]); return { z: +m.getZoom().toFixed(2), off: Math.round(Math.hypot((c.lng - me.lng) * 93000, (c.lat - me.lat) * 110540)), arrow: [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)], meAt: [Math.round(p.x), Math.round(p.y)], bar: document.getElementById('sv').classList.contains('tapped'), inOff: document.getElementById('sv-zin').disabled, outOff: document.getElementById('sv-zout').disabled, saved: localStorage.getItem('simpleViewZoom') }; });
  const z0 = await cam();
  await pg.tap('#sv-zout'); await pg.tap('#sv-zout'); await pg.waitForTimeout(1500); const z1 = await cam();
  check('− takes the camera up for a wider look (two taps: one whole zoom level) and does not bring up FULL VIEW', Math.abs(z0.z - z1.z - 1) < 0.03 && !z1.bar && z1.saved === '-1', { from: z0.z, to: z1.z });
  check('…and you are still followed in the same place on the screen', z1.off <= 2 && Math.abs(z1.meAt[0] - z1.arrow[0]) <= 3 && Math.abs(z1.meAt[1] - z1.arrow[1]) <= 3 && z1.arrow[0] === z0.arrow[0] && z1.arrow[1] === z0.arrow[1], { arrow: z1.arrow, youOnMap: z1.meAt });
  for (let i = 0; i < 8; i++) await pg.tap('#sv-zout').catch(() => {}); await pg.waitForTimeout(1500); const z2 = await cam();
  check('− stops at its widest (4 levels out) and greys out', Math.abs(z0.z - z2.z - 4) < 0.03 && z2.outOff && !z2.inOff, { z: z2.z });
  for (let i = 0; i < 12; i++) await E(() => document.getElementById('sv-zin').click()); await pg.waitForTimeout(1500); const z3 = await cam();
  check('+ comes back in, to half a level closer than the start at most, and that is remembered', Math.abs(z3.z - z0.z - 0.5) < 0.03 && z3.inOff && z3.saved === '0.5', { z: z3.z, saved: z3.saved });
  await E(() => { SimpleView.zoomBy(-1); }); await pg.waitForTimeout(900);

  // the arrow's size (Settings)
  const aw = () => E(() => Math.round(document.getElementById('sv-me').getBoundingClientRect().width));
  const w0 = await aw(), on0 = await E(() => document.querySelector('#st-sv-arrow button.on').dataset.a), sizes = {};
  for (const k of ['s', 'm', 'l', 'xl']) { await E((k) => document.querySelector('#st-sv-arrow button[data-a="' + k + '"]').click(), k); await pg.waitForTimeout(400); sizes[k] = await aw(); }
  check('your arrow has four sizes in Settings; XL is the one it always was and is the one that is on to begin with', on0 === 'xl' && sizes.xl === w0 && sizes.s < sizes.m && sizes.m < sizes.l && sizes.l < sizes.xl && Math.abs(sizes.s / sizes.xl - 0.55) < 0.04, { start: on0, sizes });
  await E(() => document.querySelector('#st-sv-arrow button[data-a="m"]').click()); await pg.waitForTimeout(400);
  const am = await E(() => { const r = document.getElementById('sv-me').getBoundingClientRect(), p = SimpleView.map.project([__V.S.me.lng, __V.S.me.lat]); return { saved: localStorage.getItem('simpleViewArrow'), dx: Math.round(r.left + r.width / 2 - p.x), dy: Math.round(r.top + r.height / 2 - p.y) }; });
  check('a smaller arrow stays centred on where you are, and the choice is remembered', am.saved === 'm' && Math.abs(am.dx) <= 3 && Math.abs(am.dy) <= 3, am);
  await E(() => document.querySelector('#st-sv-arrow button[data-a="xl"]').click());

  // the way out
  const bar0 = await E(() => getComputedStyle(document.getElementById('sv-bar')).pointerEvents);
  await pg.mouse.click(195, 500); await pg.waitForTimeout(500);
  const bar1 = await E(() => ({ pe: getComputedStyle(document.getElementById('sv-bar')).pointerEvents, btns: [...document.querySelectorAll('#sv-bar button')].map((x) => x.textContent) }));
  check('a tap brings up FULL VIEW and SOS', bar0 === 'none' && bar1.pe === 'auto' && bar1.btns.join() === 'FULL VIEW,SOS', bar1);
  await E(() => document.getElementById('sv-full').click()); await pg.waitForTimeout(500); const o = await look();
  check('FULL VIEW goes back to the ride screen as it was (the extra map is taken down)', !o.shown && !o.map && o.pressed === 'false' && (await E(() => document.querySelector('.screen.active').dataset.screen)) === 'ride', o.shown);

  // the setting; a solo ride
  await E(() => { document.getElementById('st-simple').click(); }); await pg.waitForTimeout(800); const s1 = await look();
  check('START EVERY RIDE IN SIMPLE VIEW is remembered and turns it on', s1.shown && (await E(() => localStorage.getItem('simpleView'))) === '1');
  await E(() => { const S = __V.S; S.solo = true; S.ride = null; S.members.clear(); S.positions.clear(); S.target = null; S.nav = null; S.navInfo = null; }); await pg.waitForTimeout(1200); const so = await look();
  check('a solo ride: SOLO RIDE, nobody else on it, no spacing bar', so.shown && so.form === 'SOLO RIDE' && so.riders.length === 0 && !so.gap && so.count === '' && so.street === 'Just Ride', { form: so.form, riders: so.riders, street: so.street });
  const bad = errs.filter((e) => !/maplibre|Failed to fetch|^CE Error$/.test(e));
  check('no page errors (map tiles aside)', bad.length === 0, bad); await b.close();
  const ok = results.filter(Boolean).length; console.log(ok + '/' + results.length + ' passed'); process.exit(ok === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
