// SIMPLE VIEW's pace bar and catching up (js/simple-view.js pace, js/app.js catchUp):
//   GOOD PACE (green) in formation · SLOW PACE (orange) you fell behind · CAUTION (yellow) someone else fell back, the
//   leader is quiet, or no contact (tap: directions to the regroup point) · grey while waiting · none riding solo.
//   Falling behind tells the leaders ('left_behind') and switches directions to the leader until you are back.
//   The blue line shows only what is still ahead of you.
// Phone-size touch screen, backend mocked (tests/_phone.js). Pass a file path to also save screenshots.
const H = require('./_phone.js');
const results = []; const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail).slice(0, 520) : '')); };
(async () => {
  const { b, ctx, pg, errs } = await H.open({ h: 844 }); const E = (f, a) => pg.evaluate(f, a);
  const sent = [];
  await pg.route('**/rest/v1/ride_events**', (r) => { const q = r.request(); if (q.method() !== 'POST') return r.fallback(); sent.push(JSON.parse(q.postData() || '{}')); r.fulfill({ status: 201, body: '' }); });
  await pg.route('https://router.project-osrm.org/**', (r) => { const u = new URL(r.request().url()), pts = u.pathname.split('/').pop().split(';').map((x) => x.split(',').map(Number));
    r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ code: 'Ok', routes: [{ geometry: { type: 'LineString', coordinates: pts }, distance: 600, duration: 60, legs: [{ steps: [{ maneuver: { type: 'depart', location: pts[0] }, name: 'Birch Road', distance: 600, duration: 60 }, { maneuver: { type: 'arrive', location: pts[pts.length - 1] }, name: '', distance: 0, duration: 0 }] }] }] }) }); });
  await pg.waitForTimeout(1500);
  await E(() => document.getElementById('btn-just-ride').click()); await pg.waitForFunction(() => __V.S.solo && __V.S.startedAt && __V.S.map, null, { timeout: 20000 }).catch(() => {});
  const M = 1 / 110540, LAT = 32.64, LNG = -116.97;
  await E(() => SimpleView.set(true, true)); await pg.waitForTimeout(800);
  const look = () => E(() => { const p = document.getElementById('sv-pace'); return { shown: !document.getElementById('sv').hidden, pace: p && !p.hidden ? p.className.replace(' tap', '') : null, t: p ? document.getElementById('sv-pace-t').textContent : '', s: p ? document.getElementById('sv-pace-s').textContent : '', bg: p && !p.hidden ? getComputedStyle(p).backgroundColor : null, target: __V.S.target ? __V.S.target.kind + ':' + __V.S.target.label : null }; });
  check('riding solo there is no pace bar (no group to keep pace with)', (await look()).pace === null);

  // a group ride under way going north; you are the rider in the middle
  await E(([M, LAT, LNG]) => { const S = __V.S, me = S.user.id;
    window.__me = { lat: LAT, lng: LNG, speed: 15, heading: 0, acc: 5 }; clearInterval(window.__hold); window.__hold = setInterval(() => { S.me = Object.assign({}, window.__me, { t: Date.now() }); if (window.Overwatch) { Overwatch.gps.state = 'ok'; Overwatch.gps.fixT = Date.now(); } if (window.Accuracy) Accuracy.since = 0; for (const id of ['nora', 'cam', 'ivo']) { const p = S.positions.get(id); if (p && !p.frozen) p.recorded_at = new Date().toISOString(); } }, 200);
    S.solo = false; document.body.classList.remove('solo'); S.startedAt = Date.now() - 600000; S.actLead = undefined; S.left = false; S.farT = 0;
    S.ride = { id: 'r-pace', name: 'Canyon Run', status: 'live', host_id: 'nora', radius_ft: 300, started_at: new Date(Date.now() - 600000).toISOString(), acting_lead: null };
    const mem = (id, name, role) => S.members.set(id, { user_id: id, role, status: 'synced', rsvp: 'going', joined_at: '2026-11-30T10:0' + S.members.size + ':00Z', profile: { display_name: name } });
    S.members.clear(); mem('nora', 'Nora', 'host'); mem(me, 'Tess', 'rider'); mem('cam', 'Cam', 'subhost'); mem('ivo', 'Ivo', 'rider');
    window.__pos = (id, m) => S.positions.set(id, { user_id: id, lat: LAT + m * M, lng: LNG, speed_mph: 33.5, heading: 0, recorded_at: new Date().toISOString() });
    S.positions.clear(); __pos('nora', 40); __pos('cam', 20); __pos('ivo', -30); }, [M, LAT, LNG]);
  await pg.waitForTimeout(2500);
  const g = await look();
  check('in formation: GOOD PACE across the top, in green', g.shown && g.pace === 'p-good' && g.t === 'GOOD PACE' && g.s === 'IN FORMATION · 4 RIDERS' && g.bg === 'rgb(57, 231, 95)', g);
  if (process.argv[2]) await pg.screenshot({ path: process.argv[2].replace(/(\.png)?$/, '-good.png') });
  const lay = await E(() => { const p = document.getElementById('sv-pace').getBoundingClientRect(), me = document.getElementById('sv-me').getBoundingClientRect(), gap = document.getElementById('sv-gap').getBoundingClientRect(); return { paceTop: Math.round(p.top), paceBottom: Math.round(p.bottom), meBottom: Math.round(me.bottom), gapTop: Math.round(gap.top), gapBottom: Math.round(gap.bottom), vh: innerHeight }; });
  check('the bar sits low, under your arrow and just above the spacing bar, which is raised clear of the bottom of the screen', lay.paceTop > lay.meBottom && lay.paceBottom < lay.gapTop && lay.gapBottom < lay.vh * 0.92, lay);

  // someone else falls back
  await E(() => { __V.S.members.get('ivo').status = 'at_risk'; }); await pg.waitForTimeout(800);
  const c = await look();
  check('another rider falling back: CAUTION in yellow, with who', c.pace === 'p-caution' && c.t === 'CAUTION' && c.s === 'IVO IS FALLING BACK' && c.bg === 'rgb(255, 210, 60)', c);
  await E(() => { __V.S.members.get('ivo').status = 'synced'; });

  // the leader's phone is quiet and the server names Cam
  await E(() => { __V.S.ride.acting_lead = 'cam'; }); await pg.waitForTimeout(800);
  const q = await look();
  check('the leader’s phone quiet: CAUTION, saying who leads now', q.pace === 'p-caution' && q.s === 'NORA’S PHONE IS QUIET · CAM LEADS', q);
  await E(() => { __V.S.ride.acting_lead = null; }); await pg.waitForTimeout(2500);

  // you fall behind: 600 m back from Nora
  await E(() => { __V.setTarget({ lat: 32.70, lng: -116.97, label: 'CANYON CAFE', kind: 'search' }, { quiet: true }); }); await pg.waitForTimeout(800);
  sent.length = 0; await E(([M, LAT]) => { window.__me.lat = LAT - 560 * M; }, [M, LAT]);
  await pg.waitForFunction(() => __V.S.left && __V.S.target && __V.S.target.kind === 'catchup', null, { timeout: 20000 }).catch(() => {}); await pg.waitForTimeout(1200);
  const s1 = await look();
  check('falling behind (8 s outside the leader’s radius): the leaders are told at once (left_behind)', sent.some((e) => e.type === 'left_behind' && e.payload.meters > 500), sent.map((e) => e.type));
  check('…directions switch to the leader by road, to catch up', s1.target === 'catchup:NORA' && (await E(() => !!(__V.S.nav && __V.S.nav.rt && !__V.S.nav.rt.direct))), s1.target);
  check('…and the bar turns orange: SLOW PACE, follow directions to Nora, how far', s1.pace === 'p-slow' && s1.t === 'SLOW PACE' && /^FOLLOW DIRECTIONS TO NORA · 0\.[34] mi$/.test(s1.s) && s1.bg === 'rgb(255, 138, 31)', s1);
  if (process.argv[2]) await pg.screenshot({ path: process.argv[2].replace(/(\.png)?$/, '-slow.png') });
  // the leader rides on: the target follows them
  await E(([M]) => { __V.S.navLast = Date.now() - 30000; __pos('nora', 400); }, [M]);
  for (const k of [0, 1, 2]) { await ctx.setGeolocation({ latitude: LAT - 560 * M + k * 1e-6, longitude: LNG, accuracy: 5 }); await pg.waitForTimeout(700); }   // GPS fixes arrive (directions are updated on each)
  check('the leader rides on 360 m: the directions follow them', (await E(([M, LAT]) => Math.round((__V.S.target.lat - LAT) / M), [M, LAT])) === 400);
  // back with the group
  await E(([M, LAT]) => { window.__me.lat = LAT + 380 * M; }, [M, LAT]); await pg.waitForFunction(() => !__V.S.left, null, { timeout: 15000 }).catch(() => {}); await pg.waitForTimeout(1500);
  const r = await look(), rt = await E(() => (document.getElementById('toast') || {}).textContent || '');
  check('back inside the radius: the directions you had before come back, and you are told', r.target === 'search:CANYON CAFE' && rt === 'Back with the group. Directions to Canyon cafe again.' && sent.some((e) => e.type === 'rejoined'), { target: r.target, toast: rt });
  check('…and the bar is green again', r.pace === 'p-good', r);

  // the line: only what is ahead of you
  await E(([M, LAT, LNG]) => { const S = __V.S, co = []; for (let i = -10; i <= 20; i++) co.push([LNG, LAT + 380 * M + i * 100 * M]); S.nav = Object.assign({}, S.nav, { rt: { geometry: { type: 'LineString', coordinates: co }, steps: [] } }); }, [M, LAT, LNG]); await pg.waitForTimeout(1600);
  const ln = await E(([M, LAT]) => { const f = SimpleView.map.getSource('r')._data.features; if (!f.length) return null; const co = f[0].geometry.coordinates; return { n: co.length, firstAt: Math.round((co[0][1] - LAT) / M), southmost: Math.round((Math.min(...co.map((c) => c[1])) - LAT) / M) }; }, [M, LAT]);
  check('the blue line starts under your arrow: nothing of it is left behind you', ln && ln.firstAt === 380 && ln.southmost >= 380 && ln.n <= 21, ln);

  // no contact with the group
  await E(() => { for (const id of ['nora', 'cam', 'ivo']) { const p = __V.S.positions.get(id); p.frozen = true; p.recorded_at = new Date(Date.now() - 300000).toISOString(); }
    __V.S.ride.route_stops = [{ label: 'Vista Point', lat: 32.66, lng: -116.97 }]; Regroup.tick(); }); await pg.waitForTimeout(800);
  const n = await look();
  check('no contact for three minutes: CAUTION with the regroup point, and the separate regroup bar is not shown on top', n.pace === 'p-caution tap' || (n.pace === 'p-caution' && /NO CONTACT · REGROUP AT VISTA POINT/.test(n.s)), n);
  check('…the regroup bar is hidden while this view shows', await E(() => { const x = document.getElementById('rg-bar'); return !x || getComputedStyle(x).display === 'none'; }));
  await E(() => document.getElementById('sv-pace').click()); await pg.waitForTimeout(1200);
  check('tapping the bar starts directions to the regroup point', (await look()).target === 'route:VISTA POINT');
  const bad = errs.filter((x) => !/maplibre|Failed to fetch|^CE Error$/.test(x));
  check('no page errors (map tiles aside)', bad.length === 0, bad); await b.close();
  const ok = results.filter(Boolean).length; console.log(ok + '/' + results.length + ' passed'); process.exit(ok === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
