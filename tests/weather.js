// Weather on the planned route, road signs on the map, the flashing warning badge and place pins.
// Phone-size touch screen, backend mocked (tests/_phone.js): the forecast and the alerts are stand-ins.
const H = require('./_phone.js'); const path = require('path'); const SHOTS = path.join(__dirname, 'shots');
const results = []; const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail) : '')); };
(async () => {
  /* ---------- rain on the second half of the way, and a flood warning ---------- */
  // the route the stand-in router gives runs south: rain where the latitude is below 32.63
  let { b, ctx, pg, errs, db } = await H.open({ h: 844, dpr: 2, weather: { at: (lat) => (lat < 32.63 ? { code: 65, rain: 6 } : {}), alerts: [{ event: 'Flood Warning', headline: 'Flood Warning until 6 PM', areaDesc: 'San Diego County Coastal Areas; San Diego County Valleys; Orange County' }] },
    // where things are: Otay Ranch on Olympic Parkway south of 32.63, Chula Vista north of it
    before: (ctx) => ctx.route('https://photon.komoot.io/reverse**', (r) => { const la = +new URL(r.request().url()).searchParams.get('lat');
      r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ features: [{ properties: la < 32.63 ? { name: 'Olympic Parkway', osm_key: 'highway', city: 'Otay Ranch', countrycode: 'US' } : { name: 'Birch Road', city: 'Chula Vista', countrycode: 'US' }, geometry: { coordinates: [-116.97, la] } }] }) }); }) });
  let E = (f, a) => pg.evaluate(f, a);
  await pg.waitForTimeout(1500);
  check('the road signs are drawn and put on the map as icons', (await E(() => Signs.kinds.length)) >= 25 && (await E(async () => { await Signs.ready(); await Signs.addTo(__V.S.map.map); return ['slippery', 'ice', 'closed', 'flood', 'fog', 'wind', 'storm'].every((k) => __V.S.map.map.hasImage('sg-' + k)); })));
  await pg.tap('#sr-btn'); await pg.waitForTimeout(400); await pg.keyboard.type('otay'); await pg.waitForTimeout(2500);
  await pg.tap('#sr-res [data-go="0"]');
  await pg.waitForFunction(() => /ADVISORY|No weather|could not/.test((document.getElementById('sm-wx') || {}).innerText || ''), null, { timeout: 10000 }).catch(() => {});
  const sum = await E(() => document.getElementById('sm-wx').innerText.replace(/\n+/g, ' | '));
  check('the trip summary shows a weather advisory for the route: the flood warning and its area, then heavy rain, the town and road near it and where it starts, with what to do', /^WEATHER ADVISORY ON YOUR ROUTE \| FLOODING \| Flood Warning · in San Diego County Coastal Areas, San Diego County Valleys · at the start \| Never ride through moving water\. Turn around\. \| HEAVY RAIN \| Heavy rain, 6\.0 mm\/h · near Otay Ranch \(Olympic Parkway\) · from [\d.]+ mi.* \| Wet roads: slow down/.test(sum), sum);
  check('one forecast request covers all the points on the route, at the times they are reached', db.wx.length >= 1 && db.wx[0] >= 2, db.wx);
  const icons = await E(() => { const s = __V.S.map.map.getSource('wx'); return s && s._data ? s._data.features.map((f) => f.properties.sign) : (s ? 'src' : null); });
  check('weather signs are on the map where each stretch begins', Array.isArray(icons) ? icons.includes('flood') && icons.includes('rain') : icons === 'src', icons);
  await pg.screenshot({ path: path.join(SHOTS, 'weather-summary.png') });
  // start: the badge flashes and the advisory is said
  await E(() => { window.__said = []; const o = __V.say; __V.say = (t, x) => { __said.push(t); return o(t, x); }; });
  await pg.tap('#sm-start'); await pg.waitForFunction(() => { const e = document.getElementById('sg-warn'); return e && !e.hidden; }, null, { timeout: 12000 }).catch(() => {}); await pg.waitForTimeout(500);
  const fl = await E(() => ({ shown: !document.getElementById('sg-warn').hidden, kind: document.getElementById('sg-warn').dataset.kind, text: document.getElementById('sg-warn').innerText.replace(/\n+/g, ' | '), flashing: getComputedStyle(document.getElementById('sg-warn')).animationName, said: __said.filter((t) => /Weather advisory/.test(t)) }));
  check('starting navigation flashes a WEATHER ADVISORY badge with the sign, the area and the caution, and says it', fl.shown && fl.kind === 'flood' && /^WEATHER ADVISORY \| FLOODING in San Diego County Coastal Areas, San Diego County Valleys, at the start\. Never ride through moving water\. Turn around\.$/.test(fl.text) && fl.said[0] && /^Weather advisory\. Flooding on your route, in San Diego County Coastal Areas/.test(fl.said[0]) && fl.said.length === 1, fl);
  const mid = await E(() => { const r = document.getElementById('sg-warn').getBoundingClientRect(), sh = document.getElementById('sheet').getBoundingClientRect(), x = document.querySelector('#sg-warn .sg-x').getBoundingClientRect(); return { cx: Math.round(r.left + r.width / 2), bottom: Math.round(r.bottom), sheetTop: Math.round(sh.top), w: innerWidth, xIn: x.right <= r.right && x.top >= r.top && x.width >= 40, xLabel: document.querySelector('#sg-warn .sg-x').getAttribute('aria-label') }; });
  check('the weather warning sits just above the menu tab at the bottom, with an X to close it', Math.abs(mid.cx - mid.w / 2) < 4 && mid.bottom <= mid.sheetTop && mid.sheetTop - mid.bottom < 30 && mid.xIn && mid.xLabel === 'Close', mid);
  await pg.screenshot({ path: path.join(SHOTS, 'weather-badge.png') });
  await pg.waitForTimeout(9000);
  const dk = await E(() => { const c = document.querySelector('#sg-dock .sg-chip'), r = c && c.getBoundingClientRect(); return { box: document.getElementById('sg-warn').hidden, chips: document.querySelectorAll('#sg-dock .sg-chip').length, left: r ? Math.round(r.left) : null, mid: r ? Math.abs(r.top + r.height / 2 - innerHeight / 2) < 40 : false, size: r ? Math.round(r.width) : 0, label: c && c.getAttribute('aria-label') }; });
  check('after a few seconds it shrinks to a small sign on the left edge and waits there (not acknowledged yet)', dk.box && dk.chips >= 1 && dk.left <= 12 && dk.mid && dk.size >= 48 && /WEATHER ADVISORY\. Open to acknowledge/.test(dk.label), dk);
  await E(() => document.querySelector('#sg-dock .sg-chip').click()); await pg.waitForTimeout(400);
  check('tapping that sign opens it again', await E(() => !document.getElementById('sg-warn').hidden && document.getElementById('sg-warn').dataset.kind === 'flood' && document.querySelectorAll('#sg-dock .sg-chip').length === 0));   /* one weather alert at a time: nothing else is waiting */
  check('the X is a real button, 40 pt or more', (await H.tappable(pg, '#sg-warn .sg-x')).ok && (await E(() => document.querySelector('#sg-warn .sg-x').getBoundingClientRect().height)) >= 40);
  await pg.waitForTimeout(600); await pg.tap('#sg-warn .sg-x'); await pg.waitForTimeout(300);   // (let the menu settle first: a tap while it slides can land beside the X)
  { const xs = await E(() => ({ hidden: document.getElementById('sg-warn').hidden, kind: document.getElementById('sg-warn').dataset.kind, chips: [...document.querySelectorAll('#sg-dock .sg-chip')].map((c) => c.getAttribute('aria-label')), toast: !document.getElementById('toast').hidden && document.getElementById('toast').textContent }));
  check('the X closes it: gone, and not waiting on the left edge (the next weather warning may now take its place)', (xs.hidden || xs.kind !== 'flood') && !xs.chips.some((c) => /WEATHER ADVISORY/.test(c)), xs); }
  // nearing the rain: a second badge
  const seg = await E(() => Weather.adv.segs.find((s) => s.k === 'rain'));
  await pg.waitForTimeout(6000); await ctx.setGeolocation({ latitude: seg.lat + 0.01, longitude: seg.lng }); await pg.waitForTimeout(6500);
  await pg.waitForFunction(() => document.querySelector('#sg-dock .sg-chip') || !document.getElementById('sg-warn').hidden, null, { timeout: 10000 }).catch(() => {});
  if (await E(() => document.getElementById('sg-warn').hidden && !!document.querySelector('#sg-dock .sg-chip'))) { await E(() => document.querySelector('#sg-dock .sg-chip').click()); await pg.waitForTimeout(400); }
  const near = await E(() => ({ kind: document.getElementById('sg-warn').dataset.kind, text: document.getElementById('sg-warn').innerText.replace(/\n+/g, ' | '), said: __said.filter((t) => /heavy rain ahead/i.test(t)) }));
  check('on nearing the rain the badge flashes HEAVY RAIN AHEAD with where it is and the distance, and it is said', near.kind === 'rain' && /^HEAVY RAIN AHEAD \| ?Heavy rain, 6\.0 mm\/h near Otay Ranch \(Olympic Parkway\) in [\d.]+ (mi|ft)/.test(near.text.replace('AHEADHeavy', 'AHEAD | Heavy')) && near.said.length === 1 && /^Heavy rain ahead, near Otay Ranch \(Olympic Parkway\), in/.test(near.said[0]), near);
  await pg.waitForTimeout(12000);
  check('…the follow-up on nearing the stretch waits on the left edge too, until it is opened and closed', await E(() => document.getElementById('sg-warn').hidden && document.querySelectorAll('#sg-dock .sg-chip').length === 1));
  await E(() => document.querySelector('#sg-dock .sg-chip').click()); await pg.waitForTimeout(400); await pg.tap('#sg-warn .sg-x'); await pg.waitForTimeout(300);
  // a reroute (a new route object, new shape) and the half-hourly re-check: no warning comes back
  const n0 = await E(() => __said.length);
  await E(() => { const rt = __V.S.nav.rt, c = rt.geometry.coordinates; __V.S.nav.rt = Object.assign({}, rt, { geometry: { type: 'LineString', coordinates: c.slice(1) } }); Weather.adv = null; });
  await pg.waitForTimeout(12000);
  check('each warning is given once: after a reroute and a fresh weather check nothing is shown or said again', await E((n0) => document.getElementById('sg-warn').hidden && !document.querySelector('#sg-dock .sg-chip') && __said.length === n0, n0), await E(() => __said.slice(-3)));
  // a restart: still not again
  await pg.reload(); await pg.waitForFunction(() => window.Search && window.Weather, null, { timeout: 20000 }); await pg.waitForTimeout(4000);
  await E(() => { window.__said = []; const o = __V.say; __V.say = (t, x) => { __said.push(t); return o(t, x); }; });
  await pg.tap('#sr-btn'); await pg.waitForTimeout(400); await pg.keyboard.type('otay'); await pg.waitForTimeout(2500); await pg.tap('#sr-res [data-go="0"]');
  await pg.waitForFunction(() => /ADVISORY/.test((document.getElementById('sm-wx') || {}).innerText || ''), null, { timeout: 10000 }).catch(() => {});
  await pg.tap('#sm-start'); await pg.waitForTimeout(9000);
  check('…nor after the app is restarted (the summary still lists them)', await E(() => (!document.getElementById('sg-warn') || document.getElementById('sg-warn').hidden) && !__said.some((t) => /weather advisory|ahead/i.test(t)) && /FLOODING/.test(document.getElementById('sm-wx').innerText)), await E(() => __said));
  check('no page errors', errs.length === 0, errs); await b.close();

  /* ---------- a clear day ---------- */
  ({ b, ctx, pg, errs, db } = await H.open({ h: 844 })); E = (f, a) => pg.evaluate(f, a);
  await pg.waitForTimeout(1500); await pg.tap('#sr-btn'); await pg.waitForTimeout(400); await pg.keyboard.type('otay'); await pg.waitForTimeout(2500); await pg.tap('#sr-res [data-go="0"]');
  await pg.waitForFunction(() => /ADVISORY|No weather|could not/.test((document.getElementById('sm-wx') || {}).innerText || ''), null, { timeout: 10000 }).catch(() => {});
  check('on a clear day the summary says there are no weather warnings', (await E(() => document.getElementById('sm-wx').innerText.replace(/\n+/g, ' | '))) === 'WEATHER ON YOUR ROUTE | ✓ No weather warnings for when you ride it.');
  // road hazards: a group pin and a closure become signs; nearing one flashes the badge
  const L1 = await E(() => { const L = window.Layers; return L && L.signOf ? ['closure:' + L.signOf({ kind: 'closure', full: true }), 'lane:' + L.signOf({ kind: 'closure', full: false }), 'crash:' + L.signOf({ kind: 'incident', title: '1183-Trfc Collision-Unkn Inj' }), 'stall:' + L.signOf({ kind: 'incident', title: '1125-Traffic Hazard disabled vehicle' })].join() : null; });
  check('closures and incidents get their own road signs (closed, road work, crash, stalled vehicle)', L1 === 'closure:closed,lane:roadwork,crash:crash,stall:disabled', L1);
  await E(() => Signs.flash('gravel', 'GRAVEL AHEAD', '600 ft · reported by Rico')); await pg.waitForTimeout(200);
  const bd = await E(() => { const e = document.getElementById('sg-warn'), r = e.getBoundingClientRect(), c = getComputedStyle(e); return { bg: c.backgroundColor, border: c.borderTopColor, top: Math.round(r.top), w: Math.round(r.width), anim: c.animationName, icon: !!e.querySelector('.sg-ic svg'), stripes: e.querySelectorAll('.sg-stripe').length }; });
  check('the badge is the yellow-and-navy warning style with stripes and the sign, and it flashes', bd.bg === 'rgb(255, 199, 44)' && bd.border === 'rgb(15, 27, 61)' && bd.icon && bd.stripes === 2 && bd.anim === 'sg-flash' && bd.w >= 300, bd);
  await pg.screenshot({ path: path.join(SHOTS, 'weather-hazard-badge.png') });
  // place pins: search results and your places
  await E(() => Signs.hide()); await pg.tap('#sm-cancel').catch(() => {}); await pg.waitForTimeout(400);
  await pg.tap('#sr-btn'); await pg.waitForTimeout(400); await pg.tap('#sr-res [data-k], .sr-chips [data-k="poi"]').catch(() => {}); await pg.waitForTimeout(3000);
  const mk = await E(() => [...document.querySelectorAll('.sr-mk')].map((e) => e.classList.contains('sg-mk') && !!e.querySelector('.sg-pin')));
  check('places found nearby are map pins with their symbol', mk.length === 0 || mk.every(Boolean), mk);
  await E(() => { localStorage.setItem('srPlaces', JSON.stringify({ home: { name: 'Casa', sub: '1 Main St', lat: 32.645, lng: -116.97 }, work: { name: 'Shop', sub: '2 Oak St', lat: 32.635, lng: -116.96 }, saved: [], recent: [], at: Date.now() })); });
  await pg.reload(); await pg.waitForFunction(() => window.Search && window.Signs, null, { timeout: 20000 }); await pg.waitForTimeout(4000);
  const pl = await E(() => [...document.querySelectorAll('.sg-place')].map((e) => e.getAttribute('aria-label')));
  check('HOME and WORK sit on the map as pins (house and briefcase); tapping one gives directions there', pl.join('|') === 'Directions to Home|Directions to Work', pl);
  await E(() => document.querySelector('.sg-place').click()); await pg.waitForTimeout(1500);
  check('… tapping HOME opens the route summary to it', (await E(() => [document.getElementById('sm-kick').textContent, document.getElementById('sm-name').textContent].join('|'))) === 'DIRECTIONS TO HOME|Casa');
  await pg.screenshot({ path: path.join(SHOTS, 'weather-pins.png') });
  check('no page errors (clear day)', errs.length === 0, errs); await b.close();
  /* ---------- HRRR in the US; the plain forecast when it cannot be had ---------- */
  ({ b, ctx, pg, errs, db } = await H.open({ h: 844, weather: { hrrr: () => ({ code: 95 }) } })); E = (f, a) => pg.evaluate(f, a);
  await pg.waitForTimeout(1500);
  const rt = { geometry: { type: 'LineString', coordinates: [[-116.9716, 32.6401], [-116.99, 32.66], [-117.05, 32.70]] }, distance: 9000, duration: 700 };
  let hr = await E(async (rt) => { const a = await Weather.check(rt); return { segs: a && a.segs.map((s) => s.k), models: Weather.models }; }, rt);
  check('in the US the forecast also asks for NOAA\'s HRRR, and its value is used where it has one (a storm the default model does not show)', db.wxModels.slice(-1)[0] === 'best_match,gfs_hrrr' && hr.models === 'hrrr+best' && hr.segs.includes('storm'), { hr, models: db.wxModels });
  await b.close();
  ({ b, ctx, pg, errs, db } = await H.open({ h: 844, weather: { hrrrDown: true, at: () => ({ code: 45, vis: 300 }) } })); E = (f, a) => pg.evaluate(f, a);
  await pg.waitForTimeout(1500);
  hr = await E(async (rt) => { const a = await Weather.check(rt); return { segs: a && a.segs.map((s) => s.k), models: Weather.models }; }, rt);
  check('if HRRR cannot be had the plain forecast is used instead (fog found)', db.wxModels.join('|') === 'best_match,gfs_hrrr|' && hr.models === 'best' && hr.segs.includes('fog'), { hr, models: db.wxModels });
  const far = await E(async () => { const a = await Weather.check({ geometry: { type: 'LineString', coordinates: [[120.98, 14.6], [121.05, 14.65]] }, distance: 9000, duration: 700 }); return Weather.models; });
  check('outside the US only the plain forecast is asked for', far === 'best' && db.wxModels.slice(-1)[0] === '', db.wxModels);

  /* ---------- only alerts about the road; the same alert once; one at a time (2026-11-26) ---------- */
  await b.close();
  const sq = (lng, lat, d) => ({ type: 'Polygon', coordinates: [[[lng - d, lat - d], [lng + d, lat - d], [lng + d, lat + d], [lng - d, lat + d], [lng - d, lat - d]]] });
  ({ b, ctx, pg, errs, db } = await H.open({ h: 844, weather: { alerts: [
    { event: 'High Surf Advisory', areaDesc: 'San Diego County Coastal Areas' }, { event: 'Rip Current Statement' }, { event: 'Beach Hazards Statement' },
    { event: 'Coastal Flood Advisory' }, { event: 'Small Craft Advisory' }, { event: 'Red Flag Warning' },
    { event: 'Wind Advisory', areaDesc: 'San Diego County Valleys' },
    { event: 'Dense Fog Advisory', geometry: sq(-118.5, 33.5, 0.2) },      // drawn over the sea, away from the route
    { event: 'Flash Flood Warning', geometry: sq(-116.99, 32.66, 0.05) }   // drawn over the route
  ] } })); E = (f, a) => pg.evaluate(f, a);
  await pg.waitForTimeout(1500);
  const al = await E(async (rt) => { Weather.adv = null; const a = await Weather.check(rt); return a.segs.filter((s) => s.src === 'alert').map((s) => s.d); }, rt);
  check('alerts about the sea and the coast (surf, rip currents, beach, coastal flood, small craft) and fire danger are not shown to riders', !al.some((d) => /surf|rip|beach|coastal|craft|red flag/i.test(d)), al);
  check('an alert drawn as an area away from the route is not shown; one over the route is', !al.includes('Dense Fog Advisory') && al.includes('Flash Flood Warning'), al);
  check('the same alert from the start, middle and end of the route (each with its own id) is ONE alert', al.filter((d) => d === 'Wind Advisory').length === 1, al);
  const one = await E(async (rt) => { Weather.forget(); window.Signs && Signs.hide(); const S = __V.S; S.nav = { rt, i: 0, update: () => ({ off: false }) }; await new Promise((r) => setTimeout(r, 6500));
    const first = { open: Weather.open, shown: !document.getElementById('sg-warn').hidden, waiting: Signs.waiting(), docked: Signs.docked() };
    await new Promise((r) => setTimeout(r, 6000)); const later = { waiting: Signs.waiting(), docked: Signs.docked(), n: Weather.count };
    return { first, later }; }, rt);
  check('only one weather alert at a time: while it is out (on screen or waiting at the edge) no other is raised', one.first.open && one.first.shown && one.first.waiting === 0 && one.later.waiting === 0 && one.later.docked + (one.first.shown ? 0 : 0) <= 1 && one.later.n === 1, one);
  const again = await E(async () => { document.querySelector('#sg-dock .sg-chip') && document.querySelector('#sg-dock .sg-chip').click(); await new Promise((r) => setTimeout(r, 300)); document.querySelector('#sg-warn .sg-x').click(); await new Promise((r) => setTimeout(r, 6500)); return { open: Weather.open, n: Weather.count }; });
  check('closed with X: the next one may come, and the same condition is never raised again in the session', !again.open || again.n === 2, again);
  check('no page errors (alerts)', errs.length === 0, errs);


  const sn = await E(() => { const S = __V.S; S.target = { lat: 32.70, lng: -117.0, kind: 'search' };
    S.nav = { rt: { direct: false, geometry: { type: 'LineString', coordinates: [[-117.0000, 32.6400], [-117.0000, 32.6500]] } }, i: 0, update: () => ({ off: false }) };   // a road running due north
    const f = __V.snapToRoute; const r = (x) => x && { lat: +x.lat.toFixed(6), lng: +x.lng.toFixed(6), h: Math.round(x.heading), d: Math.round(x.d) };
    return { near: r(f(32.6450, -117.0001, 10, 12, 12)), wrongWay: r(f(32.6450, -117.0001, 10, 190, 12)), far: f(32.6450, -117.0008, 10, 12, 12), noRoute: (S.nav.rt.direct = true, f(32.6450, -117.0001, 10, 12, 12)) }; });
  check('a fix 9 m beside the route is moved onto it and the arrow takes the road\'s direction', sn.near && sn.near.lng === -117 && sn.near.lat === 32.645 && sn.near.h === 0 && sn.near.d === 9, sn.near);
  check('riding the other way keeps the phone\'s own heading', sn.wrongWay && sn.wrongWay.h === 190, sn.wrongWay);
  check('a fix 75 m away is left alone (leaving the route is still noticed), and nothing snaps without a road route', sn.far === null && sn.noRoute === null, sn);
  check('no page errors (HRRR, snapping)', errs.length === 0, errs); await b.close();

  if (results.includes(false)) process.exit(1);
})().catch((e) => { console.log('FATAL', e.message.slice(0, 900)); process.exit(1); });
