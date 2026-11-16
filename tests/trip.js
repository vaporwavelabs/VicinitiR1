// Trip summary before navigating, the arrival line with finish-line flags, and the spoken turn prompts
// ("Prepare to turn left…" at 500 feet, "Turn left now." at the turn). Phone-size touch screen, backend mocked.
const H = require('./_phone.js'); const path = require('path'), fs = require('fs'); const SHOTS = path.join(__dirname, 'shots');
const results = []; const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail) : '')); };

/* ---------- 1. what the voice says and when: timing from js/nav.js, words from js/navicon.js (the banner's wording) ---------- */
(() => {
  const w = {}; (new Function('window', 'globalThis', fs.readFileSync(path.join(__dirname, '..', 'js', 'nav.js'), 'utf8') + ';return window;'))(w, w); const Nav = w.Nav;
  const w2 = {}; (new Function('window', fs.readFileSync(path.join(__dirname, '..', 'js', 'navicon.js'), 'utf8') + ';return window;'))(w2); const U = w2.NavUI;
  const lat0 = 32.6, lng0 = -117.0, M = 1 / 110540, at = (d) => [lng0, lat0 + d * M];
  // exactly what js/app.js does with each prompt: NavUI.say(step, phase, the distance in words)
  const drive = (speed, turn) => { const coords = []; for (let d = 0; d <= 1400; d += 20) coords.push(at(d));
    const s = Nav.Session({ geometry: { type: 'LineString', coordinates: coords }, distance: 1400, duration: 100, steps: [{ type: 'depart', mod: '', loc: coords[0], name: 'Birch Road', dist: 1000 }, Object.assign({ loc: at(1000), dist: 400 }, turn), { type: 'arrive', mod: '', loc: coords[coords.length - 1], name: '', dist: 0 }] }, 'mph'), out = [];
    for (let d = 0; d <= 1000; d += speed / 2) { const I = s.update(lat0 + d * M, lng0, speed); if (I.prompt) out.push({ ft: Math.round((1000 - d) * 3.28084), phase: I.phase, say: U.say(I.step, I.phase, Nav.spoken(I.toNext, 'mph')), shown: U.text(I.step) }); } return out; };
  const L = drive(13, { type: 'turn', mod: 'left', name: 'Olympic Parkway' }), pr = L.find((x) => x.phase === 'prepare'), n = L.find((x) => x.phase === 'now'), far = L.find((x) => x.phase === 'far');
  check('the voice uses the banner’s words: early on "In half a mile, left turn on Olympic Parkway." while the banner reads LEFT TURN ON OLYMPIC PARKWAY', !!far && far.say === 'In half a mile, left turn on Olympic Parkway.' && far.shown === 'LEFT TURN ON OLYMPIC PARKWAY' && L.length === 3, L.map((x) => x.phase + '@' + x.ft + ' ' + x.say));
  check('at 500 feet it says "Prepare for a left turn on Olympic Parkway."', !!pr && pr.say === 'Prepare for a left turn on Olympic Parkway.' && pr.ft <= 500 && pr.ft >= 440, pr);
  check('at the turn it says "Left turn now."', !!n && n.say === 'Left turn now.' && n.ft <= 135 && n.ft > 40, n);
  const R = drive(30, { type: 'turn', mod: 'right', name: '' });
  check('at speed the order is the same and "Right turn now." comes a little earlier, so there is time to act', R.map((x) => x.say).join(' | ') === 'Prepare for a right turn. | Right turn now.' && R[1].ft > 150 && R[1].ft <= 300, R);
  const X = drive(13, { type: 'off ramp', mod: 'slight right', name: '' }), RB = drive(13, { type: 'roundabout', mod: 'right', exit: 2, name: 'Elm Ave' }), C = drive(13, { type: 'new name', mod: 'straight', name: 'Main Street' }), F = drive(13, { type: 'fork', mod: 'slight left', name: 'CA 125 South' });
  check('things you do rather than turn read "Prepare to exit right." / "Exit right now."; roundabouts name the exit; carrying on along a road has nothing to prepare for', X[1].say === 'Prepare to exit right.' && X[2].say === 'Exit right now.' && RB[1].say === 'Prepare for the roundabout, exit 2 on Elm Avenue.' && RB[2].say === 'Roundabout, exit 2 now.' && C[1].say === 'In 500 feet, continue on Main Street.' && C[2].say === 'Continue on Main Street.' && F[1].say === 'Prepare to keep left on Highway 125 South.' && F[2].say === 'Keep left now.', [X[1].say, X[2].say, RB[1].say, RB[2].say, C[1].say, C[2].say, F[1].say, F[2].say]);
  // every kind of maneuver: what is spoken starts from what is shown
  const kinds = [{ type: 'turn', mod: 'left', name: 'Olympic Parkway' }, { type: 'turn', mod: 'slight left', name: 'Birch Road' }, { type: 'turn', mod: 'sharp right', name: 'Main Street' }, { type: 'turn', mod: 'uturn', name: 'Main Street' }, { type: 'end of road', mod: 'right', name: 'Wueste Road' }, { type: 'fork', mod: 'slight left', name: 'CA 125 South' }, { type: 'off ramp', mod: 'slight right', name: 'Olympic Parkway' }, { type: 'merge', mod: 'slight left', name: 'I-5 South' }, { type: 'new name', mod: 'straight', name: 'Main Street' }, { type: 'continue', mod: 'left', name: 'Otay Lakes Road' }, { type: 'depart', mod: '', name: 'Birch Road' }];
  // the banner shows the name as the map writes it; the voice says it in full ("CA 125" is said "Highway 125")
  const shown = (st) => { const p = U.parts(Object.assign({}, st, { name: U.speakName(st.name) })); return (p.act ? p.act + ' ' : '') + p.name; };
  const off = kinds.filter((st) => U.say(st, 'far', 'half a mile').toUpperCase() !== 'IN HALF A MILE, ' + shown(st) + '.').map((st) => shown(st) + ' vs ' + U.say(st, 'far', 'half a mile'));
  check('for turns, forks, exits, merges and continuing, the early call-out is the banner text word for word (and the street name is not lower-cased)', off.length === 0 && U.say(kinds[5], 'first') === 'First, keep left on Highway 125 South.', off.length ? off : kinds.length + ' kinds');
  const names = [['Olympic Pkwy', 'Olympic Parkway'], ['E Palomar St', 'East Palomar Street'], ['CA 125', 'Highway 125'], ['I-805 N', 'I 805 North'], ['St John Rd', 'St John Road'], ['Main St; CA 94', 'Main Street'], ['N Harbor Dr', 'North Harbor Drive'], ['Camino del Rio S', 'Camino del Rio South'], ['El Prado', 'El Prado'], ['US-101', 'U S 101'], ['5th Ave', '5th Avenue']];
  const wrong = names.filter(([a, b]) => U.speakName(a) !== b).map(([a, b]) => a + ' -> ' + U.speakName(a) + ' (wanted ' + b + ')');
  check('street names are said in full: map shorthand is spelled out (Pkwy, St, Ave, a lone N/S/E/W, CA 125, I-805) and the street on its own reads "On Olympic Parkway."', wrong.length === 0 && U.tail({ type: 'turn', mod: 'left', name: 'Olympic Pkwy' }) === 'On Olympic Parkway.' && U.tail({ type: 'turn', mod: 'left', name: '' }) === '' && U.tail({ type: 'arrive', name: 'x' }) === '', wrong);
})();

/* ---------- 1b. how each maneuver reads and which arrow it gets (js/navicon.js) ---------- */
(() => {
  const w = {}; (new Function('window', fs.readFileSync(path.join(__dirname, '..', 'js', 'navicon.js'), 'utf8') + ';return window;'))(w); const U = w.NavUI;
  const row = (st) => { const p = U.parts(st, 'Balboa Park'); return (p.act ? p.act + ' / ' : '') + p.name + ' [' + U.key(st) + ']'; };
  const T = [
    [{ type: 'turn', mod: 'left', name: 'Olympic Parkway' }, 'LEFT TURN ON / OLYMPIC PARKWAY [turn-left]'],
    [{ type: 'turn', mod: 'right', name: 'El Prado' }, 'RIGHT TURN ON / EL PRADO [turn-right]'],
    [{ type: 'turn', mod: 'slight left', name: 'Birch Road' }, 'SLIGHT LEFT ON / BIRCH ROAD [slight-left]'],
    [{ type: 'turn', mod: 'sharp right', name: 'Main Street' }, 'SHARP RIGHT ON / MAIN STREET [sharp-right]'],
    [{ type: 'turn', mod: 'uturn', name: 'Main Street' }, 'U-TURN ON / MAIN STREET [uturn]'],
    [{ type: 'turn', mod: 'straight', name: 'Main Street' }, 'CONTINUE ON / MAIN STREET [straight]'],
    [{ type: 'turn', mod: 'left', name: '' }, 'LEFT TURN [turn-left]'],
    [{ type: 'end of road', mod: 'right', name: 'Wueste Road' }, 'RIGHT TURN ON / WUESTE ROAD [tee-right]'],
    [{ type: 'fork', mod: 'slight left', name: 'CA 125 South' }, 'KEEP LEFT ON / CA 125 SOUTH [fork-left]'],
    [{ type: 'off ramp', mod: 'slight right', name: '' }, 'EXIT RIGHT [ramp-right]'],
    [{ type: 'on ramp', mod: 'slight right', name: 'I-805 North' }, 'RAMP RIGHT ON / I-805 NORTH [ramp-right]'],
    [{ type: 'merge', mod: 'slight left', name: 'I-5 South' }, 'MERGE LEFT ON / I-5 SOUTH [merge-left]'],
    [{ type: 'roundabout', mod: 'right', exit: 2, name: 'Elm Ave' }, 'ROUNDABOUT EXIT 2 ON / ELM AVE [round-right]'],
    [{ type: 'new name', mod: 'straight', name: 'Telegraph Canyon Road' }, 'CONTINUE ON / TELEGRAPH CANYON ROAD [straight]'],
    [{ type: 'continue', mod: 'left', name: 'Otay Lakes Road' }, 'KEEP LEFT ON / OTAY LAKES ROAD [turn-left]'],
    [{ type: 'depart', mod: '', name: 'Birch Road' }, 'HEAD OUT ON / BIRCH ROAD [straight]'],
    [{ type: 'arrive', mod: '', name: '' }, 'ARRIVE AT / BALBOA PARK [arrive]'],
  ];
  const bad = T.filter(([st, want]) => row(st) !== want).map(([st, want]) => row(st) + '  (wanted ' + want + ')');
  check('every instruction reads as the action then the street name ("LEFT TURN ON" / "OLYMPIC PARKWAY"); with no street name the action stands alone', bad.length === 0, bad.length ? bad : T.length + ' maneuvers');
  const draws = U.KEYS.map((k) => { const v = U.svg(k); return [k, /^<svg class='nvi' data-k='/.test(v) && /<polygon|<path fill-rule/.test(v) && !/NaN|undefined/.test(v), /opacity='.3'/.test(v)]; });
  check('each maneuver has its own block arrow, drawn as you travel; forks, T-junctions, ramps and merges fade the road you do not take', draws.every((d) => d[1]) && U.KEYS.length === 21 && draws.filter((d) => /^(fork-|tee-|ramp-|merge-)/.test(d[0])).every((d) => d[2]) && !draws.find((d) => d[0] === 'turn-left')[2] && U.svg('turn-left').includes('matrix(-1 0 0 1 48 0)') && !U.svg('turn-right').includes('matrix('), draws.filter((d) => !d[1]).map((d) => d[0]));
})();

const HOOK = () => { window.__said = []; window.__cues = []; const vs = Voice.speak.bind(Voice); Voice.speak = (t, o) => { window.__said.push(String(t)); return vs(t, o); }; if (window.Piper) { const pc = Piper.cue.bind(Piper); Piper.cue = (k, m, o) => { window.__cues.push([k || null, String(m), o && o.cat ? (o.cat.cat || o.cat) : null]); window.__said.push(String(m)); return pc(k, m, o); }; } };
const RIDE = () => { const S = __V.S, me = S.user.id; S.demo = false; S.sim = null; S.solo = false; localStorage.setItem('crashDetect', '0');
  S.ride = { id: '22222222-2222-4222-8222-222222222222', name: 'Kanto Boys Run', code: 'KNT1', host_id: me, status: 'live', radius_ft: 300, meeting_lat: 32.6401, meeting_lng: -116.9716, meeting_label: 'South Bay Expressway',
    route_stops: [{ lat: 32.6341, lng: -116.9690, label: 'Chevron Olympic Pkwy', kind: 'gas' }], end_lat: 32.6235, end_lng: -116.9665, end_label: 'Otay Ranch Town Center' };
  S.members.clear(); S.members.set(me, { user_id: me, role: 'host', status: 'synced', profile: { display_name: 'Tess' } }); __V.startRideUI(); };
const CARD = () => { const q = (i) => document.getElementById(i), s = q('sr-sum'); return { shown: !s.hidden, kick: q('sm-kick').textContent, name: q('sm-name').textContent, addr: q('sm-addr').textContent, time: q('sm-time').textContent, dist: q('sm-dist').textContent, via: q('sm-via').textContent, ride: q('sm-ride').hidden ? null : q('sm-ride').innerText.replace(/\s+/g, ' ').trim(), on: (document.querySelector('#sm-ride li.on span') || {}).textContent || null, start: q('sm-start').textContent, cancel: q('sm-cancel').hidden ? null : q('sm-cancel').textContent, info: s.classList.contains('sm-info'), target: __V.S.target ? [__V.S.target.kind, __V.S.target.label] : null, banner: !q('sr-nav').hidden }; };

(async () => {
  const { b, ctx, pg, errs } = await H.open();
  const E = (f, a) => pg.evaluate(f, a);
  // the navigation updates on every GPS fix; a still phone in the test sends none, so nudge it a couple of feet
  let nud = 0; const fixes = async (n) => { for (let i = 0; i < n; i++) { nud++; await ctx.setGeolocation({ latitude: 32.6401 + nud * 0.000004, longitude: -116.9716 }); await pg.waitForTimeout(700); } };
  await E(HOOK); await E(RIDE); await pg.waitForTimeout(3000);

  /* ---------- 2. the ride's trip card at roll-out ---------- */
  await E(() => __V.tripCard()); await pg.waitForFunction(() => !document.getElementById('sr-sum').hidden, null, { timeout: 8000 }).catch(() => {}); await pg.waitForTimeout(1200);
  const t1 = await E(CARD);
  check('when the ride rolls out a RIDE TRIP summary comes up before any directions: ride name, total distance and time, start to finish', t1.shown && t1.kick === 'RIDE TRIP' && t1.name === 'Kanto Boys Run' && t1.time === '16 MIN' && /^10\.4 MI · 1 STOP$/.test(t1.dist) && /South Bay Expressway → Otay Ranch Town Center/.test(t1.addr) && !t1.target && !t1.banner, t1);
  check('it lists the plan (start, stop, finish), marks the first leg, and offers START or NOT NOW', /S South Bay Expressway 1 Chevron Olympic Pkwy E Otay Ranch Town Center/.test(t1.ride) && t1.on === 'Chevron Olympic Pkwy' && /First leg: Chevron Olympic Pkwy/.test(t1.via) && t1.start === 'START' && t1.cancel === 'NOT NOW' && !t1.info, { ride: t1.ride, on: t1.on });
  const line = await E(() => { const s = __V.S.map.map.getSource('route'); const d = s && s._data, g = d && (d.geometry || d); return g && g.coordinates ? g.coordinates.length : 0; });
  check('the whole route is drawn on the map behind it', line > 10, line);
  await pg.screenshot({ path: path.join(SHOTS, 'trip-ride.png') });
  await pg.tap('#sm-cancel'); await pg.waitForTimeout(500);
  check('NOT NOW closes it and starts nothing', await E(() => document.getElementById('sr-sum').hidden && !__V.S.target && document.getElementById('sr-nav').hidden));
  await E(() => __V.tripCard()); await pg.waitForFunction(() => !document.getElementById('sr-sum').hidden, null, { timeout: 8000 }).catch(() => {}); await pg.waitForTimeout(600);
  await pg.tap('#sm-start'); await pg.waitForFunction(() => __V.S.target && __V.S.navInfo && !document.getElementById('sr-nav').hidden, null, { timeout: 12000 }).catch(() => {}); await pg.waitForTimeout(600);
  const t2 = await E(CARD);
  check('START begins turn-by-turn to the first stop', !t2.shown && t2.target && t2.target[0] === 'route' && t2.target[1] === 'CHEVRON OLYMPIC PKWY' && t2.banner, t2);

  /* ---------- 2b. the turn banner: block arrow, small action, large street name ---------- */
  const ban = () => E(() => { const q = (s) => document.querySelector(s), cs = (s) => getComputedStyle(q(s)), r = (s) => { const x = q(s).getBoundingClientRect(); return [Math.round(x.left), Math.round(x.top), Math.round(x.width), Math.round(x.height)]; }; const sv = q('#sr-arrow svg'), tv = q('#sr-then svg');
    return { icon: sv && sv.dataset.k, iconBox: sv ? r('#sr-arrow svg') : null, ink: sv ? getComputedStyle(sv).color : null, dist: q('#sr-dist').textContent, act: q('#sr-act').hidden ? null : q('#sr-act').textContent, name: q('#sr-name').textContent, actPx: parseFloat(cs('#sr-act').fontSize), namePx: parseFloat(cs('#sr-name').fontSize), actTop: r('#sr-act')[1], nameTop: r('#sr-name')[1], then: q('#sr-then').innerText.replace(/\s+/g, ' ').trim(), thenIcon: tv && tv.dataset.k, thenPx: [parseFloat(cs('#sr-then .st-a') ? cs('#sr-then .st-a').fontSize : 0), parseFloat(cs('#sr-then b').fontSize)], old: /[↑↰↱↖↗↶◎]/.test(q('#sr-nav').textContent) }; });
  const b1 = await ban();
  check('the first maneuver of the route (an exit with no street name) shows the exit arrow and EXIT RIGHT in large type', b1.icon === 'ramp-right' && b1.act === null && b1.name === 'EXIT RIGHT' && b1.namePx >= 26 && /MI|FT/.test(b1.dist) && !b1.old, b1);
  check('the line under it shows the next maneuver the same way: THEN, its arrow, LEFT TURN ON and the street name in larger type', b1.then === 'THEN LEFT TURN ON OLYMPIC PARKWAY' && b1.thenIcon === 'turn-left' && b1.thenPx[1] > b1.thenPx[0] + 3, { then: b1.then, icon: b1.thenIcon, px: b1.thenPx });
  const real = await E(() => { const S = __V.S, keep = S.nav; const st = { type: 'turn', mod: 'left', name: 'Olympic Parkway' }, nx = { type: 'turn', mod: 'right', name: 'East Palomar Street' }; window.__keepNav = keep; S.nav = { rt: { direct: false, steps: [st, nx] }, i: 0, update: () => ({ step: st, toNext: 1126, remaining: 9000, eta: 700, off: false, prompt: null, phase: null, arrived: false, street: '' }) }; return true; });
  await fixes(2); await pg.waitForTimeout(600);
  const b2 = await ban();
  check('a left turn shows the elbow arrow pointing left, "LEFT TURN ON" in small type and the street name under it in large type', real && b2.icon === 'turn-left' && b2.act === 'LEFT TURN ON' && b2.name === 'OLYMPIC PARKWAY' && b2.namePx >= b2.actPx * 1.7 && b2.nameTop > b2.actTop && b2.iconBox[2] >= 56 && b2.ink === 'rgb(15, 26, 0)' && b2.then === 'THEN RIGHT TURN ON EAST PALOMAR STREET' && b2.thenIcon === 'turn-right', b2);
  await pg.screenshot({ path: path.join(SHOTS, 'nav-arrows.png') });
  await E(() => { __V.S.nav = window.__keepNav; }); await fixes(1);

  /* ---------- 3. with directions already running the card is for reading only ---------- */
  await E(() => __V.tripCard()); await pg.waitForFunction(() => !document.getElementById('sr-sum').hidden, null, { timeout: 8000 }).catch(() => {}); await pg.waitForTimeout(400);
  const t3 = await E(CARD);
  check('if directions are already running (a practice run drives itself) the same card shows with one GO button and changes nothing', t3.shown && t3.info && t3.start === 'GO' && t3.cancel === null && /Directions are running/.test(t3.via) && t3.target && t3.target[1] === 'CHEVRON OLYMPIC PKWY', t3);
  await pg.tap('#sm-start'); await pg.waitForTimeout(400);
  check('GO closes it; the directions carry on', await E(() => document.getElementById('sr-sum').hidden && __V.S.target && __V.S.target.label === 'CHEVRON OLYMPIC PKWY'));

  /* ---------- 4. arrival: the line, the flags, and the next leg ---------- */
  // the rider reaches the stop (the navigation session reports "arrived", as it does within 25 metres of the end of the route)
  await E(() => { window.__said.length = 0; const S = __V.S, st = { type: 'arrive', mod: '', name: '' }; S.nav.update = () => ({ step: st, toNext: 5, remaining: 5, eta: 2, off: false, prompt: null, phase: null, arrived: true, street: '' }); });
  await fixes(2);
  await pg.waitForFunction(() => !document.getElementById('arr-fx').hidden, null, { timeout: 8000 }).catch(() => {}); await pg.waitForTimeout(900);
  const a = await E(() => { const f = document.getElementById('arr-fx'), r = f.getBoundingClientRect(), q = (s) => f.querySelector(s), top = document.elementFromPoint(195, Math.round(r.top + 40)); return { shown: !f.hidden, text: q('b').innerText.replace(/\s+/g, ' '), where: q('#af-where').textContent, flags: f.querySelectorAll('.af-flag').length, checker: /conic-gradient/.test(getComputedStyle(q('.af-flag i')).backgroundImage) && /conic-gradient/.test(getComputedStyle(q('.af-line')).backgroundImage), waving: getComputedStyle(q('.af-flag.l')).animationName, pe: getComputedStyle(f).pointerEvents, under: top && (top.id || top.className || top.tagName), said: window.__said.slice(), banner: document.getElementById('sr-act').textContent + ' / ' + document.getElementById('sr-name').textContent, pin: (document.querySelector('#sr-arrow svg') || { dataset: {} }).dataset.k, reached: !!__V.S.target.reached }; });
  check('on arrival the voice says "You have arrived at your destination."', a.reached && a.said.includes('You have arrived at your destination.') && !a.said.some((x) => /Target reached/.test(x)), a.said);
  check('two checkered flags wave over a checkered finish line, with YOU HAVE ARRIVED AT YOUR DESTINATION and the place name', a.shown && a.text === 'YOU HAVE ARRIVED AT YOUR DESTINATION' && a.where === 'CHEVRON OLYMPIC PKWY' && a.flags === 2 && a.checker && /af-/.test(a.waving) && a.banner === 'ARRIVED AT / CHEVRON OLYMPIC PKWY' && a.pin === 'arrive', a);
  check('the flags never take a tap away from the map or the buttons', a.pe === 'none' && !/arr-fx|af-/.test(String(a.under)), a.under);
  await pg.screenshot({ path: path.join(SHOTS, 'trip-arrived.png') });
  await pg.waitForFunction(() => !document.getElementById('sr-sum').hidden, null, { timeout: 12000 }).catch(() => {}); await pg.waitForTimeout(1500);
  const t4 = await E(CARD), gone = await E(() => document.getElementById('arr-fx').hidden || getComputedStyle(document.getElementById('arr-fx')).display === 'none');
  check('a few seconds after reaching a stop of the plan, the summary for the next leg comes up (here: the finish)', t4.shown && t4.kick === 'RIDE TRIP · NEXT LEG TO' && t4.name === 'OTAY RANCH TOWN CENTER' && /MIN/.test(t4.time) && /ARRIVE \d+:\d\d/.test(t4.dist) && t4.on === 'Otay Ranch Town Center' && t4.start === 'START' && t4.cancel === 'CANCEL' && gone, t4);
  await pg.tap('#sm-cancel'); await pg.waitForTimeout(500);

  /* ---------- 5. every navigation the rider starts shows the summary first ---------- */
  await E(() => { __V.setTarget(null); }); await pg.waitForTimeout(400);
  await E(() => document.getElementById('nav-meet').click()); await pg.waitForFunction(() => !document.getElementById('sr-sum').hidden && /MIN/.test(document.getElementById('sm-time').textContent), null, { timeout: 8000 }).catch(() => {}); await pg.waitForTimeout(700);
  const t5 = await E(CARD);
  check('NAVIGATE TO THE MEET SPOT shows time, distance and arrival time first, with the ride’s plan under it; nothing starts until START', t5.shown && t5.kick === 'TRIP TO THE MEET SPOT' && t5.name === 'South Bay Expressway' && /MIN/.test(t5.time) && /MI · ARRIVE \d+:\d\d/.test(t5.dist) && /THE RIDE · KANTO BOYS RUN 10\.4 MI · 16 MIN · 1 STOP/.test(t5.ride) && !t5.target, t5);
  await pg.screenshot({ path: path.join(SHOTS, 'trip-leg.png') });
  await pg.tap('#sm-start'); await pg.waitForFunction(() => __V.S.target && __V.S.target.kind === 'meet', null, { timeout: 8000 }).catch(() => {});
  check('START then routes to the meet spot', await E(() => !!__V.S.target && __V.S.target.kind === 'meet' && document.getElementById('sr-sum').hidden));
  await E(() => { __V.setTarget(null); __V.navTo({ lat: 32.6451, lng: -116.9716, label: 'LEADER', kind: 'leader' }); }); await pg.waitForTimeout(700);
  check('following the leader is a live line, not a trip: it starts at once with no summary', await E(() => document.getElementById('sr-sum').hidden && __V.S.target && __V.S.target.kind === 'leader'));
  await E(() => __V.setTarget(null)); await pg.waitForTimeout(300);

  /* ---------- 6. which voice speaks the turn prompts ---------- */
  await E(() => { window.__cues.length = 0; const S = __V.S, step = { type: 'turn', mod: 'left', name: 'Olympic Parkway' }; let n = 0;
    const seq = [{ prompt: 'In 1000 feet, turn left onto olympic parkway.', phase: 'far', toNext: 300 }, { prompt: 'Prepare to turn left onto olympic parkway.', phase: 'prepare', toNext: 150 }, { prompt: 'Turn left now.', phase: 'now', toNext: 35 }];
    S.target = { lat: 32.70, lng: -116.97, label: 'TEST', kind: 'search' }; S.navLast = Date.now();
    S.nav = { rt: { direct: false, steps: [step] }, i: 0, update: () => Object.assign({ step, remaining: 5000, eta: 300, off: false, arrived: false, street: '' }, seq[n] ? seq[n++] : { prompt: null, phase: null, toNext: 20 }) }; });
  await fixes(5); await pg.waitForFunction(() => window.__cues.length >= 3, null, { timeout: 6000 }).catch(() => {});
  const cues = await E(() => window.__cues.slice(0, 3));
  check('in the app the lines spoken are the banner’s words; the early call-out still plays the recorded clip when there is one, and the 500-foot and at-the-turn lines are spoken (no recording of them yet)', cues.length === 3 && cues[0][0] === 'turn_left_1000ft' && cues[0][1] === 'In 1000 feet, left turn on Olympic Parkway.' && cues[1][0] === null && cues[1][1] === 'Prepare for a left turn on Olympic Parkway.' && cues[2][0] === null && cues[2][1] === 'Left turn now.', cues);
  // the extra English voice packs (Gen Z, G-Thang) get told which prompt it is
  const pk = await E(() => { const st = { type: 'turn', mod: 'left' }; return [Piper.packNav(st, 70, 'now').cat, Piper.packNav(st, 150, 'prepare').cat, Piper.packNav(st, 300, 'far').cat, Piper.packNav(st, 40).cat, Piper.packNav(st, 70).cat]; });
  check('with a voice pack on, "Turn now" uses the pack’s own turn line even when it comes early at speed; the earlier prompts use its countdown lines', pk.join() === 'turn_left,countdown_to_turn,countdown_to_turn,turn_left,countdown_to_turn' && cues[0][2] === 'countdown_to_turn' && cues[1][2] === 'countdown_to_turn' && cues[2][2] === 'turn_left', { pk, cats: cues.map((c) => c[2]) });
  await E(() => { window.__cues.length = 0; const S = __V.S; S.target = { lat: 32.70, lng: -116.97, label: 'TEST', kind: 'search' }; S.nav = { rt: { direct: false, steps: [] }, i: 0, update: () => ({ step: { type: 'arrive' }, toNext: 3, remaining: 3, eta: 1, off: false, prompt: null, phase: null, arrived: true, street: '' }) }; });
  await fixes(2);
  const arrCue = await E(() => window.__cues.find((c) => /arrived/.test(c[1])) || null);
  check('the arrival line is offered to the voice pack as its arrival line', !!arrCue && arrCue[1] === 'You have arrived at your destination.' && arrCue[2] === 'arrival', arrCue);
  /* ---------- 7. the rider on the map: an arrow pointing where they are heading, with no line behind it ---------- */
  await E(() => { __V.setTarget(null); const S = __V.S; S.members.set('r2', { user_id: 'r2', role: 'rider', status: 'synced', profile: { display_name: 'Rico' } }); });
  // a short ride with a GPS jump in the middle (the kind that drew a long straight streak), and another rider moving too
  const hop = [[32.6398, -116.9716], [32.6395, -116.9715], [32.6460, -116.9640], [32.6392, -116.9715], [32.6389, -116.9714]];
  for (let i = 0; i < hop.length; i++) { await ctx.setGeolocation({ latitude: hop[i][0], longitude: hop[i][1] }); await E((k) => __V.S.positions.set('r2', { user_id: 'r2', lat: 32.6420 + k * 0.0003, lng: -116.9716, speed: 8, heading: 0, updated_at: new Date().toISOString() }), i); await pg.waitForTimeout(1300); }
  await pg.waitForTimeout(3000);
  const mk = await E(() => { const m = __V.S.map.map, e = document.querySelector('#map .me-mark'), cs = getComputedStyle(e), bf = getComputedStyle(e, '::before'), af = getComputedStyle(e, '::after'), rot = /rotateZ\(([-\d.]+)deg\)/.exec(e.style.transform), tr = m.getSource('ly-trail')._data.features || [];
    return { w: parseFloat(cs.width), h: parseFloat(cs.height), radius: cs.borderRadius, body: cs.backgroundColor, shape: bf.clipPath, rim: bf.backgroundColor, fill: af.backgroundColor, turned: rot ? +rot[1] : null, heading: __V.S.me.heading, mine: tr.filter((f) => f.properties.color === '#2f8cff').length, others: tr.filter((f) => f.properties.color !== '#2f8cff').length, bread: m.getLayoutProperty('trail-line', 'visibility'), trailsOn: Layers.on.trails }; });
  check('the rider is an arrow, not a dot: a pointed shape, lime with a dark rim, large enough to read on the tilted map', /^polygon\(50% 0(px)?, 100% 100%, 50% 76%, 0(px)? 100%\)$/.test(mk.shape) && mk.radius === '0px' && mk.w >= 44 && mk.h >= 54 && mk.fill === 'rgb(182, 214, 74)' && mk.rim === 'rgb(15, 26, 0)' && mk.body === 'rgba(0, 0, 0, 0)', mk);
  check('it points the way the rider is heading (the map turns it to the GPS heading)', mk.turned != null && mk.heading != null && Math.abs((((mk.turned - mk.heading) % 360) + 540) % 360 - 180) < 3, { turned: mk.turned, heading: mk.heading });
  check('no line is drawn behind the rider, even across a GPS jump: none of their own in RIDER TRAILS, and the old breadcrumb line is off', mk.mine === 0 && mk.bread === 'none' && mk.trailsOn, { mine: mk.mine, breadcrumb: mk.bread });
  check('the other riders still leave their fading trail', mk.others >= 1, mk.others);
  await pg.screenshot({ path: path.join(SHOTS, 'rider-arrow.png') });
  check('no page errors', errs.length === 0, errs); await b.close();
  if (results.includes(false)) process.exit(1);
})().catch((e) => { console.log('FATAL', e.message.slice(0, 900)); process.exit(1); });
