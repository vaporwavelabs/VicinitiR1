// Highways by number ("I-805 North"), their signs and exit numbers in the turn bar (js/hwy.js), and the speed limit
// sign (js/limit.js). Phone-size touch screen, backend mocked (tests/_phone.js); the road data is a stand-in.
const H = require('./_phone.js'), path = require('path');
const results = []; const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail) : '')); };
const RIDE = () => { const S = __V.S, me = S.user.id; S.demo = false; S.sim = null; S.solo = false;
  S.ride = { id: '22222222-2222-4222-8222-222222222222', name: 'Run', code: 'KNT111', host_id: me, status: 'live', radius_ft: 300, meeting_lat: 32.6401, meeting_lng: -116.9716, meeting_label: 'Meet' };
  S.members.clear(); S.members.set(me, { user_id: me, role: 'host', status: 'synced', profile: { display_name: 'Tess' } }); __V.startRideUI(); };
const DRIVE = ([st, nx, toNext]) => { const S = __V.S; S.target = { lat: 32.70, lng: -116.97, label: 'TEST', kind: 'search' }; S.navLast = Date.now(); S.navPreK = null;
  S.nav = { rt: { direct: false, steps: [st, nx || { type: 'arrive', mod: '', name: '' }] }, i: 0, update: () => ({ step: st, remaining: 5000, eta: 300, off: false, arrived: false, street: '', prompt: null, phase: null, toNext: toNext || 600 }) }; S.navInfo = S.nav.update(); };
(async () => {
  const { b, pg, errs } = await H.open({ h: 844 }); const E = (f, a) => pg.evaluate(f, a);
  /* ---------- names ---------- */
  const nm = await E(() => { const P = (r) => Hwy.label(Hwy.parse(r)); const d = (r, brg) => { const h = Hwy.parse(r); h.dir = Hwy.dirFromBearing(h, brg); return Hwy.label(h); };
    return { parse: [P('I 805'), P('I-5'), P('US 101'), P('CA 94'), P('SR 125'), P('I 805 South'), P('CA 163 N')], not: [Hwy.parse('Olympic Parkway'), Hwy.parse('Main St'), Hwy.parse('XX 12'), Hwy.parse('')],
      dir: [d('I 805', 350), d('I 805', 170), d('I 5', 10), d('I 8', 80), d('I 8', 265), d('I 15', 200), d('I 210', 100), d('US 101', 330), d('CA 94', 95), d('CA 125', 185)],
      signs: Hwy.dirFromSigns('I 805 South: Chula Vista, National City', Hwy.parse('I 805')), other: Hwy.dirFromSigns('I 5 North', Hwy.parse('I 805')),
      said: [Hwy.spoken({ sys: 'I', code: 'I', num: '805', dir: 'North' }), Hwy.spoken({ sys: 'I', code: 'I', num: '5', dir: 'South' }), Hwy.spoken({ sys: 'US', code: 'US', num: '101', dir: 'South' }), Hwy.spoken({ sys: 'ST', code: 'CA', num: '94', dir: 'East' })] }; });
  check('highway numbers are read from the road data: I-805, I-5, US-101, CA-94, SR-125, with a direction when it is given', nm.parse.join() === 'I-805,I-5,US-101,CA-94,SR-125,I-805 South,CA-163 North' && nm.not.every((x) => x === null), nm);
  check('with no direction on the signs it comes from which way the road runs and the numbering rule (odd north-south, even east-west; I-805 follows "05", I-210 follows "10")', nm.dir.join() === 'I-805 North,I-805 South,I-5 North,I-8 East,I-8 West,I-15 South,I-210 East,US-101 North,CA-94 East,CA-125 South', nm.dir);
  check('…and from the signs when they say it ("I 805 South: Chula Vista"), for that road only', nm.signs === 'South' && nm.other === null);
  check('said as riders say them: "I 8 oh 5 North", "I 5 South", "U S 1 oh 1 South", "Highway 94 East"', nm.said.join('|') === 'I 8 oh 5 North|I 5 South|U S 1 oh 1 South|Highway 94 East', nm.said);
  /* ---------- a route ---------- */
  const rt = await E(() => { const cs = []; for (let i = 0; i <= 40; i++) cs.push([-117.05, 32.70 - i * 0.002]);   // due south
    const r = Hwy.enrich({ geometry: { type: 'LineString', coordinates: cs }, steps: [
      { type: 'depart', mod: '', name: 'Olympic Pkwy', ref: '', dest: '', exits: '', loc: cs[0] },
      { type: 'on ramp', mod: 'slight right', name: '', ref: '', dest: 'I 805 South: Chula Vista', exits: '', loc: cs[2] },
      { type: 'merge', mod: 'slight left', name: 'Jacob Dekema Freeway', ref: 'I 805', dest: '', exits: '', loc: cs[4] },
      { type: 'off ramp', mod: 'slight right', name: '', ref: '', dest: 'Telegraph Canyon Road', exits: '7B', loc: cs[30] },
      { type: 'off ramp', mod: 'slight right', name: '', ref: '', dest: 'CA 94 East: Spring Valley', exits: '13A;13B', loc: cs[34] },
      { type: 'turn', mod: 'left', name: 'Main St', ref: '', dest: '', exits: '', loc: cs[38] }] });
    return r.steps.map((s) => ({ name: s.name, road: s.road, exit: s.exitNo, hw: s.hw && Hwy.label(s.hw), act: NavUI.parts(s).act, big: NavUI.parts(s).name, far: NavUI.say(s, 'far', 'half a mile'), now: NavUI.say(s, 'now'), tail: NavUI.tail(s) })); });
  check('a freeway is called by its number and direction, not its name: "Jacob Dekema Freeway" becomes I-805 SOUTH (the name is kept aside)', rt[2].name === 'I-805 South' && rt[2].road === 'Jacob Dekema Freeway' && rt[2].big === 'I-805 SOUTH' && rt[2].act === 'MERGE LEFT TO', rt[2]);
  check('the ramp onto it reads what its sign says: RAMP RIGHT TO · I-805 SOUTH', rt[1].name === 'I-805 South' && rt[1].act === 'RAMP RIGHT TO' && rt[1].far === 'In half a mile, take the right ramp to I 8 oh 5 South.', rt[1]);
  check('an exit has its number: EXIT 7B RIGHT ON · TELEGRAPH CANYON ROAD, said "take exit 7B on the right"', rt[3].exit === '7B' && rt[3].act === 'EXIT 7B RIGHT ON' && rt[3].big === 'TELEGRAPH CANYON ROAD' && rt[3].far === 'In half a mile, take exit 7B on the right on Telegraph Canyon Road.' && rt[3].now === 'Take exit 7B now.', rt[3]);
  check('an exit to another highway: its first exit number, and that highway by number (EXIT 13A RIGHT TO · CA-94 EAST)', rt[4].exit === '13A' && rt[4].act === 'EXIT 13A RIGHT TO' && rt[4].big === 'CA-94 EAST' && rt[4].tail === 'To Highway 94 East.', rt[4]);
  check('ordinary streets are untouched', rt[0].name === 'Olympic Pkwy' && !rt[0].hw && rt[5].name === 'Main St' && rt[5].act === 'LEFT TURN ON' && rt[5].far === 'In half a mile, left turn on Main Street.', [rt[0], rt[5]]);
  /* ---------- the green bar ---------- */
  await E(RIDE); await pg.waitForTimeout(2500);
  const bar = async () => { await pg.waitForTimeout(1600); return E(() => { const g = document.getElementById('sr-sign'), n = document.getElementById('sr-nav'); const r = g.getBoundingClientRect(), nr = n.getBoundingClientRect(), nt = document.querySelector('#sr-nav .sr-nt').getBoundingClientRect(), x = document.getElementById('sr-stop').getBoundingClientRect();
    return { shown: !g.hidden, act: document.getElementById('sr-act').textContent, name: document.getElementById('sr-name').textContent, svg: g.querySelectorAll('svg.hw-sh').length, cls: (g.querySelector('svg.hw-sh') || { className: { baseVal: '' } }).className.baseVal, num: (g.querySelector('svg.hw-sh text:last-of-type') || {}).textContent, dir: (g.querySelector('.hw-dir') || {}).textContent, exit: (g.querySelector('.hw-exit') || {}).textContent, aria: (g.querySelector('.hw-sign') || { getAttribute: () => null }).getAttribute('aria-label'), inBar: r.left >= nr.left && r.right <= nr.right && r.top >= nr.top && r.bottom <= nr.bottom, clear: !g.hidden ? r.left >= nt.right - 1 && r.right <= x.left + 2 : true, w: r.width }; }); };
  await E(DRIVE, [{ type: 'merge', mod: 'slight left', name: 'I-805 South', road: 'Jacob Dekema Freeway', hw: { sys: 'I', code: 'I', num: '805', dir: 'South' } }]);
  const b1 = await bar();
  check('the green bar shows the Interstate shield with its number, under a SOUTH banner, beside MERGE LEFT TO · I-805 SOUTH', b1.shown && b1.svg === 1 && /hw-i/.test(b1.cls) && b1.num === '805' && b1.dir === 'SOUTH' && b1.act === 'MERGE LEFT TO' && b1.name === 'I-805 SOUTH' && b1.aria === 'Interstate 805 South', b1);
  check('…inside the bar, clear of the words and of the ✕', b1.inBar && b1.clear && b1.w >= 44, b1);
  await pg.screenshot({ path: path.join(__dirname, 'shots', 'hwy-i805.png') });
  await E(DRIVE, [{ type: 'merge', mod: 'slight right', name: 'I-805 North', hw: { sys: 'I', code: 'I', num: '805', dir: 'North' } }]);
  check('northbound: a NORTH banner', (await bar()).dir === 'NORTH');
  await E(DRIVE, [{ type: 'off ramp', mod: 'slight right', name: 'Telegraph Canyon Road', exitNo: '7B' }]);
  const b2 = await bar();
  check('an exit shows its number on a green tab: EXIT 7B (no shield for a street)', b2.shown && b2.exit === 'EXIT7B' && b2.svg === 0 && b2.act === 'EXIT 7B RIGHT ON' && b2.inBar && b2.clear, b2);
  await pg.screenshot({ path: path.join(__dirname, 'shots', 'hwy-exit.png') });
  await E(DRIVE, [{ type: 'off ramp', mod: 'slight right', name: 'CA-94 East', exitNo: '13A', hw: { sys: 'ST', code: 'CA', num: '94', dir: 'East' } }]);
  const b3 = await bar();
  check('an exit to a state route: the state route marker with EAST (the exit number is in the words: EXIT 13A RIGHT TO)', b3.exit === undefined && b3.act === 'EXIT 13A RIGHT TO' && b3.name === 'CA-94 EAST' && b3.svg === 1 && /hw-st/.test(b3.cls) && b3.num === '94' && b3.dir === 'EAST' && b3.inBar && b3.clear, b3);
  await pg.screenshot({ path: path.join(__dirname, 'shots', 'hwy-exit-ca94.png') });
  await E(DRIVE, [{ type: 'fork', mod: 'slight left', name: 'US-101 South', hw: { sys: 'US', code: 'US', num: '101', dir: 'South' } }]);
  const b4 = await bar(); check('a US route gets the white US shield', /hw-us/.test(b4.cls) && b4.num === '101' && b4.dir === 'SOUTH', b4);
  await E(DRIVE, [{ type: 'turn', mod: 'left', name: 'Main St' }]);
  const b5 = await bar(); check('an ordinary turn has no sign: the bar is as before', !b5.shown && b5.name === 'MAIN ST' && b5.act === 'LEFT TURN ON', b5);
  await E(() => __V.setTarget(null)); await pg.waitForTimeout(600);

  /* ---------- the speed limit ---------- */
  const asked = [];
  await pg.context().route(/https:\/\/overpass[^/]*\//, (r) => { const q = decodeURIComponent(r.request().postData() || ''); if (!/maxspeed/.test(q)) return r.fulfill({ status: 200, contentType: 'application/json', body: '{"elements":[]}' }); asked.push(q);
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ elements: [
      { type: 'way', id: 1, tags: { highway: 'motorway', maxspeed: '65 mph', ref: 'I 805', name: 'Jacob Dekema Freeway' }, geometry: [{ lat: 32.7300, lon: -117.0500 }, { lat: 32.6900, lon: -117.0500 }] },
      { type: 'way', id: 2, tags: { highway: 'residential', maxspeed: '25 mph', name: 'Side St' }, geometry: [{ lat: 32.7100, lon: -117.0600 }, { lat: 32.7100, lon: -117.0400 }] },
      { type: 'way', id: 3, tags: { highway: 'primary', maxspeed: '50', name: 'Metric Rd' }, geometry: [{ lat: 32.7200, lon: -117.0600 }, { lat: 32.7200, lon: -117.0560 }] },
      { type: 'way', id: 4, tags: { highway: 'primary', maxspeed: 'signals' }, geometry: [{ lat: 32.7000, lon: -117.0600 }, { lat: 32.7000, lon: -117.0560 }] }] }) }); });
  const at = (lat, lng, mps, hd) => E(([lat, lng, mps, hd]) => { clearInterval(window.__sp); const S = __V.S; const f = () => { S.me = Object.assign({}, S.me, { lat, lng, speed: mps, heading: hd, t: Date.now() }); }; f(); window.__sp = setInterval(f, 200); }, [lat, lng, mps, hd]);
  const sign = () => E(() => { const e = document.getElementById('sl-sign'); if (!e || e.hidden) return null; const r = e.getBoundingClientRect(); return { txt: e.innerText.replace(/\s+/g, ' ').trim(), n: e.querySelector('b').textContent, over: e.classList.contains('over'), kmh: e.classList.contains('kmh'), left: r.left, right: r.right, w: r.width, h: r.height, bottom: r.bottom, vh: innerHeight, aria: e.getAttribute('aria-label') }; });
  check('Settings has SHOW SPEED LIMIT, on, and says where the limits come from', await E(() => { const c = document.getElementById('st-limit'); return c && c.checked && /From OpenStreetMap: where a road’s limit is not recorded, no sign is shown/.test(c.closest('label').nextElementSibling.textContent); }));
  await at(32.7150, -117.05005, 27, 180); await pg.waitForFunction(() => { const e = document.getElementById('sl-sign'); return e && !e.hidden; }, null, { timeout: 12000 }).catch(() => {});
  const s1 = await sign();
  check('riding south on I-805 at 60 mph: a SPEED LIMIT 65 sign, as on the road', s1 && s1.txt === 'SPEED LIMIT 65' && !s1.over && s1.aria === 'Speed limit 65 miles per hour', s1);
  check('…a medium-size sign on the left of the screen, above the speed readout and clear of the buttons', s1 && s1.left < 20 && s1.right < 80 && s1.w >= 56 && s1.w <= 72 && s1.h >= 56 && s1.bottom < s1.vh - 150 && s1.bottom > s1.vh * 0.5 && (await E(() => { const r = document.getElementById('sl-sign').getBoundingClientRect(); return !['#u2-loc', '.u2-rail', '#rl-ov', '#sheet'].some((q) => { const o = document.querySelector(q); if (!o) return false; const x = o.getBoundingClientRect(); return x.width && !(x.right <= r.left || x.left >= r.right || x.bottom <= r.top || x.top >= r.bottom); }); })), s1);
  await pg.screenshot({ path: path.join(__dirname, 'shots', 'speed-limit.png') });
  check('the roads within a mile were asked for once (their signed limits), and are kept on the phone for no-signal use', asked.length === 1 && /way\(around:1600,32\.715/.test(asked[0]) && (await E(() => JSON.parse(localStorage.getItem('slAreas')).some((a) => a.ways.length === 3))), [asked.length, (asked[0] || '').slice(0, 90), await E(() => (localStorage.getItem('slAreas') || '').length)]);
  check('with no navigation running the heading line names the freeway by number: ON I-805 SOUTH', (await E(() => __V.S.street)) === 'I-805 South', await E(() => __V.S.street));
  await at(32.7150, -117.05005, 32.5, 180); await pg.waitForTimeout(3400);
  const s2 = await sign(); check('at 73 mph (more than 5 over) the sign turns red', s2 && s2.over && /You are over it/.test(s2.aria), s2);
  await at(32.7100, -117.0520, 9, 90); await pg.waitForFunction(() => { const e = document.getElementById('sl-sign'); return e && e.querySelector('b').textContent === '25'; }, null, { timeout: 9000 }).catch(() => {});
  const s3 = await sign(); check('turning onto a side street heading east: SPEED LIMIT 25 (the road that runs the rider’s way, not the freeway crossing it)', s3 && s3.n === '25' && !s3.over, s3);
  await at(32.7200, -117.0580, 9, 90); await pg.waitForFunction(() => document.getElementById('sl-sign').querySelector('b').textContent === '31', null, { timeout: 9000 }).catch(() => {});
  check('a limit recorded in km/h (50) is shown in mph (31)', ((await sign()) || {}).n === '31', await sign());
  await E(() => { __V.S.units = 'kmh'; }); await pg.waitForTimeout(3300);
  const s4 = await sign(); check('with the app in km/h: the number in km/h on a red-ring sign', s4 && s4.n === '50' && s4.kmh && s4.aria === 'Speed limit 50 kilometres per hour', s4);
  await E(() => { __V.S.units = 'mph'; });
  await at(32.7000, -117.0580, 9, 90); await pg.waitForTimeout(14500);
  check('a road with no limit recorded (or "signals"): the sign goes away rather than show the last road’s limit', (await sign()) === null, await sign());
  await at(32.7150, -117.05005, 27, 180); await pg.waitForTimeout(3400); await E(() => { __V.go('settings'); document.getElementById('st-limit').click(); __V.go('ride'); }); await pg.waitForTimeout(600);
  check('switched off in Settings: no sign (and the choice is kept)', (await sign()) === null && (await E(() => localStorage.getItem('st-limit'))) === '0');
  check('no page errors', errs.length === 0, errs); await b.close();
  const ok = results.filter(Boolean).length; console.log(ok + '/' + results.length + ' passed'); process.exit(ok === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
