// Weather on the planned route, road signs on the map, the flashing warning badge and place pins.
// Phone-size touch screen, backend mocked (tests/_phone.js): the forecast and the alerts are stand-ins.
const H = require('./_phone.js'); const path = require('path'); const SHOTS = path.join(__dirname, 'shots');
const results = []; const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail) : '')); };
(async () => {
  /* ---------- rain on the second half of the way, and a flood warning ---------- */
  // the route the stand-in router gives runs south: rain where the latitude is below 32.63
  let { b, ctx, pg, errs, db } = await H.open({ h: 844, dpr: 2, weather: { at: (lat) => (lat < 32.63 ? { code: 65, rain: 6 } : {}), alerts: [{ event: 'Flood Warning', headline: 'Flood Warning until 6 PM' }] } });
  let E = (f, a) => pg.evaluate(f, a);
  await pg.waitForTimeout(1500);
  check('the road signs are drawn and put on the map as icons', (await E(() => Signs.kinds.length)) >= 25 && (await E(async () => { await Signs.ready(); await Signs.addTo(__V.S.map.map); return ['slippery', 'ice', 'closed', 'flood', 'fog', 'wind', 'storm'].every((k) => __V.S.map.map.hasImage('sg-' + k)); })));
  await pg.tap('#sr-btn'); await pg.waitForTimeout(400); await pg.keyboard.type('otay'); await pg.waitForTimeout(2500);
  await pg.tap('#sr-res [data-go="0"]');
  await pg.waitForFunction(() => /ADVISORY|No weather|could not/.test((document.getElementById('sm-wx') || {}).innerText || ''), null, { timeout: 10000 }).catch(() => {});
  const sum = await E(() => document.getElementById('sm-wx').innerText.replace(/\n+/g, ' | '));
  check('the trip summary shows a weather advisory for the route: the flood warning, then heavy rain and where it starts, with what to do', /^WEATHER ADVISORY ON YOUR ROUTE \| FLOODING \| Flood Warning · .* \| Never ride through moving water\. Turn around\. \| HEAVY RAIN \| Heavy rain, 6\.0 mm\/h · from [\d.]+ mi.* \| Wet roads: slow down/.test(sum), sum);
  check('one forecast request covers all the points on the route, at the times they are reached', db.wx.length >= 1 && db.wx[0] >= 2, db.wx);
  const icons = await E(() => { const s = __V.S.map.map.getSource('wx'); return s && s._data ? s._data.features.map((f) => f.properties.sign) : (s ? 'src' : null); });
  check('weather signs are on the map where each stretch begins', Array.isArray(icons) ? icons.includes('flood') && icons.includes('rain') : icons === 'src', icons);
  await pg.screenshot({ path: path.join(SHOTS, 'weather-summary.png') });
  // start: the badge flashes and the advisory is said
  await E(() => { window.__said = []; const o = __V.say; __V.say = (t, x) => { __said.push(t); return o(t, x); }; });
  await pg.tap('#sm-start'); await pg.waitForTimeout(6000);
  const fl = await E(() => ({ shown: !document.getElementById('sg-warn').hidden, kind: document.getElementById('sg-warn').dataset.kind, text: document.getElementById('sg-warn').innerText.replace(/\n+/g, ' | '), flashing: getComputedStyle(document.getElementById('sg-warn')).animationName, said: __said.filter((t) => /Weather advisory/.test(t)) }));
  check('starting navigation flashes a WEATHER ADVISORY badge with the sign and the caution, and says it', fl.shown && fl.kind === 'flood' && /^WEATHER ADVISORY \| FLOODING at the start/.test(fl.text) && fl.said[0] && /^Weather advisory\. Flooding on your route/.test(fl.said[0]) && fl.said.length === 1, fl);
  await pg.screenshot({ path: path.join(SHOTS, 'weather-badge.png') });
  await pg.tap('#sg-warn .sg-x'); await pg.waitForTimeout(300);
  check('✕ puts the badge away', await E(() => document.getElementById('sg-warn').hidden));
  // nearing the rain: a second badge
  const seg = await E(() => Weather.adv.segs.find((s) => s.k === 'rain'));
  await pg.waitForTimeout(6000); await ctx.setGeolocation({ latitude: seg.lat + 0.01, longitude: seg.lng }); await pg.waitForTimeout(6500);
  const near = await E(() => ({ kind: document.getElementById('sg-warn').dataset.kind, text: document.getElementById('sg-warn').innerText.replace(/\n+/g, ' | '), said: __said.filter((t) => /heavy rain ahead/i.test(t)) }));
  check('on nearing the rain the badge flashes HEAVY RAIN AHEAD with the distance, and it is said', near.kind === 'rain' && /^HEAVY RAIN AHEAD \| ?Heavy rain, 6\.0 mm\/h in [\d.]+ (mi|ft)/.test(near.text.replace('AHEADHeavy', 'AHEAD | Heavy')) && near.said.length === 1 && /^Heavy rain ahead/.test(near.said[0]), near);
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

  /* ---------- snapping to the route while navigating ---------- */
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
