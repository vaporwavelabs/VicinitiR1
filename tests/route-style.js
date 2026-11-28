// ROUTE STYLE (js/route-style.js, Settings → ROUTE STYLE): FASTEST leaves the usual router alone; another style asks the
// motorcycle router and hands back a route in Nav.route's shape; if that router is down the usual one answers.
// Phone-size touch screen, backend mocked (tests/_phone.js); both routers are mocked here.
const H = require('./_phone.js'); const C = require('../js/route-core.js');
const results = []; const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail).slice(0, 600) : '')); };
// polyline6 encoder for the mocked answer
const enc = (pts) => { let out = '', pl = 0, pg = 0; const e = (v) => { v = v < 0 ? ~(v << 1) : v << 1; let s = ''; while (v >= 0x20) { s += String.fromCharCode((0x20 | (v & 0x1f)) + 63); v >>= 5; } return s + String.fromCharCode(v + 63); }; for (const [lng, lat] of pts) { const a = Math.round(lat * 1e6), b = Math.round(lng * 1e6); out += e(a - pl) + e(b - pg); pl = a; pg = b; } return out; };
const A = { lat: 32.64, lng: -116.97 }, B = { lat: 32.70, lng: -116.80 };
const line = (wig) => { const p = []; for (let i = 0; i <= 200; i++) { const f = i / 200; p.push([A.lng + (B.lng - A.lng) * f, A.lat + (B.lat - A.lat) * f + (wig ? Math.sin(i / 2) * 0.0012 * wig : 0)]); } return p; };
const trip = (wig, km) => ({ trip: { summary: { length: km, time: km * 70, has_toll: false, has_ferry: false, has_highway: false }, legs: [{ shape: enc(line(wig)), maneuvers: [
  { type: 1, street_names: ['Birch Road'], begin_shape_index: 0, length: km * 0.4, time: 300 },
  { type: 15, street_names: ['Otay Lakes Road'], begin_shape_index: 80, length: km * 0.5, time: 400 },
  { type: 26, roundabout_exit_count: 2, street_names: ['Honey Springs Road'], begin_shape_index: 150, length: km * 0.1, time: 60 },
  { type: 27, begin_shape_index: 152, length: 0.02, time: 4 },
  { type: 4, begin_shape_index: 200, length: 0, time: 0 }] }] } });
(async () => {
  const { b, pg, errs } = await H.open({ h: 844 }); const E = (f, a) => pg.evaluate(f, a);
  const seen = { val: [], osrm: 0, down: false };
  await pg.route('https://valhalla1.openstreetmap.de/**', (r) => { const q = JSON.parse(new URL(r.request().url()).searchParams.get('json')); seen.val.push(q); if (seen.down) return r.fulfill({ status: 503, body: 'busy' }); const via = q.locations.length > 2; r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(trip(via ? seen.val.length : 0, via ? 24 : 18)) }); });
  await pg.route('https://router.project-osrm.org/**', (r) => { seen.osrm++; r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ code: 'Ok', routes: [{ geometry: { type: 'LineString', coordinates: line(0) }, distance: 17000, duration: 900, legs: [{ steps: [{ maneuver: { type: 'depart', location: [A.lng, A.lat] }, name: 'Birch Road', distance: 17000, duration: 900 }, { maneuver: { type: 'arrive', location: [B.lng, B.lat] }, name: '', distance: 0, duration: 0 }] }] }] }) }); });
  await pg.waitForTimeout(1500);
  const route = () => E(async ([a, b]) => { const rt = await Nav.route(a, b); return { n: rt.steps.length, steps: rt.steps.map((s) => [s.type, s.mod, s.name, s.exit || 0]), dist: rt.distance, style: rt.style || null, twist: rt.twist || null, pts: rt.geometry.coordinates.length, said: rt.steps.map((s) => Nav.instruction(s)) }; }, [A, B]);

  check('Settings has ROUTE STYLE with FASTEST on by default, and the core loaded', await E(() => !!window.R1Core && !!window.RouteStyle && document.querySelector('#st-rstyle button.on').dataset.r === 'fastest' && document.querySelector('#st-rsurf button.on').dataset.s === 'paved' && !document.getElementById('st-rtolls').checked));
  const r0 = await route();
  check('FASTEST: the usual router answers and the motorcycle router is not asked', seen.osrm === 1 && seen.val.length === 0 && r0.n === 2 && !r0.style, { r0, seen: seen.osrm });

  await E(() => document.querySelector('#st-rstyle button[data-r="twisty"]').click()); await E(() => { document.getElementById('st-rtolls').click(); });
  const st = await E(() => ({ on: document.querySelector('#st-rstyle button.on').dataset.r, saved: JSON.parse(localStorage.getItem('routeStyle')) }));
  check('picking TWISTY and AVOID TOLL ROADS in Settings is remembered', st.on === 'twisty' && st.saved.style === 'twisty' && st.saved.tolls === true, st);
  const o1 = seen.osrm; const r1 = await route();
  const q0 = seen.val[0], mc = q0 && q0.costing_options.motorcycle;
  check('TWISTY: the motorcycle router is asked (no highways, no tolls, pavement only), not the usual one', seen.osrm === o1 && q0 && q0.costing === 'motorcycle' && mc.use_highways === 0 && mc.use_tolls === 0 && mc.use_trails === 0 && mc.use_ferry === 0.5, { mc, osrm: seen.osrm - o1 });
  check('…it tries detours as well as the straight answer (' + seen.val.length + ' questions), each detour with shaping points', seen.val.length === 1 + C.candidateVias([A.lng, A.lat], [B.lng, B.lat], 'twisty').length && seen.val.slice(1).every((q) => q.locations.length > 2 && q.locations[1].type === 'through'), seen.val.map((q) => q.locations.length));
  check('…and keeps a curvier one: twist score above 0, marked TWISTY', r1.style === 'twisty' && r1.twist && r1.twist.score > 0 && r1.dist === 24000, { twist: r1.twist, dist: r1.dist });
  check('the answer is in the usual shape: depart, turn left, roundabout exit 2, arrive (leaving the roundabout is not a step)', JSON.stringify(r1.steps) === JSON.stringify([['depart', '', 'Birch Road', 0], ['turn', 'left', 'Otay Lakes Road', 0], ['roundabout', '', 'Honey Springs Road', 2], ['arrive', '', '', 0]]) && r1.pts === 201, r1.steps);
  check('…and reads as the app’s own directions', r1.said[1] === 'TURN LEFT ONTO OTAY LAKES ROAD' && r1.said[2] === 'AT THE ROUNDABOUT TAKE EXIT 2 ONTO HONEY SPRINGS ROAD' && r1.said[3] === 'ARRIVE AT TARGET', r1.said);
  const ses = await E(async ([a, b]) => { const rt = await Nav.route(a, b), s = Nav.Session(rt, 'mph'), i = s.update(a.lat, a.lng, 10); return { next: i.step.type, toNext: Math.round(i.toNext), rem: Math.round(i.remaining), off: i.off }; }, [A, B]);
  check('turn-by-turn runs on it (next step, distance to it, distance left)', ses.next === 'turn' && ses.toNext > 1000 && ses.rem > 10000 && !ses.off, ses);
  const n1 = seen.val.length; await route();
  check('the same trip again is answered from memory (no new questions)', seen.val.length === n1, seen.val.length - n1);
  const last = await E(() => ({ note: document.getElementById('st-rlast').textContent, toast: (document.getElementById('toast') || {}).textContent || '' }));
  check('Settings shows the last route: style, twist score, distance', /^Last route: TWISTY ROUTE · TWIST \d+\/200 · [\d.]+ mi/.test(last.note), last);
  const n2 = seen.val.length; await E(async ([a, b]) => { await Nav.route({ lat: a.lat + 0.02, lng: a.lng + 0.02 }, b); }, [A, B]);
  check('a reroute to the same place from somewhere else asks once (no detour hunt)', seen.val.length === n2 + 1, seen.val.length - n2);

  seen.down = true; const o2 = seen.osrm; await E(() => document.querySelector('#st-rstyle button[data-r="winding"]').click());
  const r2 = await route(); const t2 = await E(() => (document.getElementById('toast') || {}).textContent || '');
  check('motorcycle router down: the usual router answers and the rider is told', seen.osrm === o2 + 1 && r2.n === 2 && !r2.style && /not available right now/.test(t2), { osrm: seen.osrm - o2, t2 });
  await E(() => { document.querySelector('#st-rstyle button[data-r="fastest"]').click(); document.getElementById('st-rtolls').click(); });
  const n3 = seen.val.length; await route();
  check('back to FASTEST with nothing avoided: the motorcycle router is left alone again', seen.val.length === n3);
  const bad = errs.filter((e) => !/maplibre|Failed to fetch/.test(e));
  check('no page errors (map tiles aside)', bad.length === 0, bad); await b.close();
  const ok = results.filter(Boolean).length; console.log(ok + '/' + results.length + ' passed'); process.exit(ok === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
