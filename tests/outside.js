// Outside data, 2026-11-26: the ACKNOWLEDGEMENTS page, smoke/bad air and cold air on the route forecast, closures,
// chain controls and fires on the planned route, and the live COLD AIR warning while riding. Feeds are stand-ins.
const H = require('./_phone.js');
const results = []; const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail) : '')); };
const rt = { geometry: { type: 'LineString', coordinates: [[-116.9716, 32.6401], [-116.90, 32.70], [-116.80, 32.80]] }, distance: 30000, duration: 1200 };
(async () => {
  /* ---------- 1. acknowledgements ---------- */
  let { b, pg, errs } = await H.open({ h: 844, weather: { at: () => ({ temp: 18 }) } }); let E = (f, a) => pg.evaluate(f, a);
  await E(() => __V.go('settings')); await pg.waitForTimeout(500);
  await E(() => document.getElementById('st-ack').scrollIntoView({ block: 'center' })); await pg.waitForTimeout(200);
  const btn = await H.tappable(pg, '#st-ack'); await pg.tap('#st-ack'); await pg.waitForTimeout(400);
  const ack = await E(() => { const a = document.getElementById('ack'), t = a.innerText; return { shown: a && !a.hidden, full: a.getBoundingClientRect().height === innerHeight, heads: [...a.querySelectorAll('h3')].map((h) => h.textContent),
    osm: /© OpenStreetMap contributors.*Open Database License/.test(t), meteo: /Open-Meteo[\s\S]*CC BY 4\.0/.test(t), nws: /National Weather Service/.test(t), caltrans: /Caltrans[\s\S]*chain controls/.test(t), esri: /Esri, Maxar/.test(t), links: [...a.querySelectorAll('.ack-row a')].every((x) => /^https:\/\//.test(x.href) && x.target === '_blank') }; });
  check('Settings has ACKNOWLEDGEMENTS (a real button) that opens a full-screen page of every source, by group', btn.ok && ack.shown && ack.full && ack.heads.join('|') === 'Maps & roads|Search & directions|Weather & air|Roads, traffic & fire|Voices & sound|Software & services', { btn, heads: ack.heads });
  check('…with the credits the licences require (OpenStreetMap ODbL, Open-Meteo CC BY 4.0, Esri imagery), the NWS and Caltrans, each linked', ack.osm && ack.meteo && ack.nws && ack.caltrans && ack.esri && ack.links, ack);
  await pg.tap('#ack .ack-x'); await pg.waitForTimeout(200);
  check('the X closes it', await E(() => document.getElementById('ack').hidden));
  check('no page errors (acknowledgements)', errs.length === 0, errs); await b.close();

  /* ---------- 2. smoke, cold air and the road on the route forecast ---------- */
  const chain = { type: 'Feature', geometry: { type: 'Point', coordinates: [-116.9005, 32.7003] }, properties: { kind: 'chain', id: 'cc1', sev: 3, active: true, title: 'CHAINS · R-2 · I-8', detail: 'I-8 East Laguna Summit · Chains required' } };
  const fire = { type: 'Feature', geometry: { type: 'Point', coordinates: [-116.81, 32.79] }, properties: { kind: 'fire', point: true, id: 'fp1', sev: 3, title: 'FIRE · RATTLE', detail: '40 acres · 0% contained' } };
  const far = { type: 'Feature', geometry: { type: 'Point', coordinates: [-116.5, 32.6] }, properties: { kind: 'closure', id: 'c9', sev: 3, active: true, full: true, title: 'CLOSED · SR-94', detail: 'far off the route' } };
  const later = { type: 'Feature', geometry: { type: 'Point', coordinates: [-116.95, 32.66] }, properties: { kind: 'closure', id: 'c8', sev: 2, active: false, title: 'LANE CLOSURE · SR-125', detail: 'starts tonight' } };
  ({ b, pg, errs } = await H.open({ h: 844, hazards: [chain, fire, far, later], weather: { at: (lat) => ({ temp: lat > 32.75 ? 6 : 16 }), aqi: (lat) => (lat > 32.68 && lat < 32.75 ? 185 : 25) } })); E = (f, a) => pg.evaluate(f, a);
  await pg.waitForTimeout(1500);
  const adv = await E(async (rt) => { Weather.adv = null; const a = await Weather.check(rt); return { segs: a.segs.map((s) => s.k + ':' + s.d), road: a.road.map((r) => r.kind + ':' + r.title), html: Weather.html(a) }; }, rt);
  check('bad air on the route (US AQI 151+, from the air-quality forecast) is a SMOKE · BAD AIR stretch with the AQI', adv.segs.some((s) => /^smoke:Unhealthy air, AQI 185$/.test(s)), adv.segs);
  check('cold air at the route\'s riding speed is a COLD AIR stretch: "feels like" below freezing from 43°F air at about 64 mph', adv.segs.some((s) => /^cold:Feels like (2[0-9]|3[0-6])°F at 6\d mph \(43°F air\)$/.test(s)), adv.segs);
  check('ROAD ON YOUR ROUTE lists the chain controls and the fire near the route, not a closure far off it nor one that has not started', adv.road.join('|') === 'chain:CHAINS · R-2 · I-8|fire:FIRE · RATTLE', adv.road);
  check('…in the trip summary, with what chain controls mean on a motorcycle', /ROAD ON YOUR ROUTE/.test(adv.html) && /not safe on a motorcycle/.test(adv.html) && /SMOKE · BAD AIR/.test(adv.html) && /COLD AIR/.test(adv.html), adv.html.slice(0, 200));
  const lay = await E(() => ({ sign: Layers.signOf({ kind: 'chain', title: 'CHAINS · R-2 · I-8' }), svg: !!(Signs.svg('chains') && Signs.svg('smoke') && Signs.svg('cold')), names: [Signs.name('chains'), Signs.name('smoke'), Signs.name('cold')] }));
  check('chain controls, smoke and cold air have their own road signs', lay.sign === 'chains' && lay.svg && lay.names.join('|') === 'CHAIN CONTROLS|SMOKE · BAD AIR|COLD AIR', lay);
  check('no page errors (route)', errs.length === 0, errs); await b.close();

  /* ---------- 3. COLD AIR while riding ---------- */
  ({ b, pg, errs } = await H.open({ h: 844, weather: { at: () => ({ temp: 8 }) } })); E = (f, a) => pg.evaluate(f, a);
  await pg.waitForTimeout(1200);
  await E(() => { window.__said = []; const o = __V.say; __V.say = (t, x) => { __said.push(t); return o(t, x); }; });
  // standing still: nothing
  await E(async () => { const S = __V.S; S.startedAt = Date.now(); S.me = Object.assign({}, S.me, { lat: 32.64, lng: -116.97, speed: 0, t: Date.now() }); Chill.tick(); await new Promise((r) => setTimeout(r, 800)); Chill.tick(); });
  check('standing still at 46°F: nothing is said', (await E(() => __said.filter((t) => /Cold air/.test(t)).length)) === 0 && (await E(() => Chill.air)) === 8);
  const c1 = await E(async () => { const S = __V.S; S.me = Object.assign({}, S.me, { speed: 29, t: Date.now() }); Chill.reset(); Chill.tick(); await new Promise((r) => setTimeout(r, 300)); return { said: __said.filter((t) => /Cold air/.test(t)), last: Signs.last, feels: Chill.feels }; });
  check('riding at 65 mph in 46°F air: COLD AIR, feels like about 33°F, said and shown once', c1.said.length === 1 && /feels like 3[0-6] degrees/.test(c1.said[0]) && c1.last && c1.last.title === 'COLD AIR' && /^At 65 mph it feels like 3[0-6]°F \(46°F air\)/.test(c1.last.sub), c1);
  await E(async () => { Chill.tick(); Chill.tick(); });
  check('…not again in the same session', (await E(() => __said.filter((t) => /Cold air/.test(t)).length)) === 1);
  check('no page errors (riding)', errs.length === 0, errs); await b.close();

  const ok = results.filter(Boolean).length; console.log(ok + '/' + results.length + ' passed'); process.exit(ok === results.length ? 0 : 1);
})().catch((e) => { console.log('FATAL', e.message.slice(0, 800)); process.exit(1); });
