// Staging areas (drawn by the host, shaded by team) and roll call by team (a lead checks in their own team; the main
// leaders see every team and its numbers). Phone-size touch screen, backend mocked (tests/_phone.js).
const H = require('./_phone.js');
const results = []; const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail) : '')); };
(async () => {
  const { b, pg, errs, db } = await H.open({ h: 844 }); const E = (f, a) => pg.evaluate(f, a);
  await pg.waitForTimeout(2000);
  /* ---------- drawing, in Create ride ---------- */
  await E(() => __V.go('create')); await pg.waitForTimeout(900);
  await E(() => { const t = __V.crTeams(); t.length = 0; t.push({ name: 'Alpha', color: '#e5322d', lead: '', gate: '', leadMe: true }, { name: 'Bravo', color: '#2f8cff', lead: '', gate: '', leadMe: false }); });
  check('Create ride has MARK STAGING AREAS', await E(() => { const x = document.getElementById('cr-staging'); return !!x && /Mark staging areas \(where to park\)/.test(x.textContent); }));
  await E(() => document.getElementById('cr-staging').click()); await pg.waitForTimeout(900);
  const bar = () => E(() => document.getElementById('stg-bar').innerText.replace(/\s+/g, ' '));
  check('it opens the map with a bar: who parks here (ALL RIDERS and each team), DRAW / MOVE MAP, UNDO, DONE; the menu steps aside', /STAGING AREAS DONE ALL RIDERS Alpha Bravo ✥ MOVE MAP UNDO Draw round the area with your finger, or tap its corners\./.test(await bar()) && (await E(() => getComputedStyle(document.getElementById('sheet')).display === 'none')), await bar());
  const loop = async (cx, cy, r) => { await pg.mouse.move(cx + r, cy); await pg.mouse.down(); for (let a = 0; a <= 340; a += 20) await pg.mouse.move(cx + r * Math.cos(a * Math.PI / 180), cy + r * Math.sin(a * Math.PI / 180)); await pg.mouse.up(); await pg.waitForTimeout(300); };
  await loop(140, 520, 60);
  let d = await E(() => Staging.draft.map((a) => [a.name, a.color, a.team, a.ring.length]));
  check('drawing round an area with a finger makes it: “Staging”, for everyone, in the app’s green', d.length === 1 && d[0][0] === 'Staging' && d[0][1] === '#b6d64a' && d[0][2] === null && d[0][3] >= 6, d);
  await E(() => document.querySelector('#stg-bar [data-who="Alpha"]').click()); await pg.waitForTimeout(200);
  for (const [x, y] of [[230, 600], [330, 600], [330, 690], [230, 690]]) { await pg.mouse.click(x, y); await pg.waitForTimeout(150); }
  check('tapping corners counts them and offers CLOSE SHAPE', /4 corners\. Tap more, then CLOSE SHAPE\./.test(await bar()) && (await E(() => !document.getElementById('stg-close').hidden)));
  await E(() => document.getElementById('stg-close').click()); await pg.waitForTimeout(300);
  d = await E(() => Staging.draft.map((a) => [a.name, a.color, a.team, a.ring.length]));
  check('CLOSE SHAPE makes the team’s area, in the team’s colour, with its name', d.length === 2 && d[1].join() === 'Alpha,#e5322d,Alpha,4', d);
  const feats = await E(() => { const s = __V.S.map.map.getSource('stg'); return s && s._data ? s._data.features.map((f) => f.geometry.type + ':' + (f.properties.name || '') + ':' + f.properties.color).join(' ') : null; });
  check('both are shaded on the map with their names', feats === 'Polygon:Staging:#b6d64a Point:Staging:#b6d64a Polygon:Alpha:#e5322d Point:Alpha:#e5322d' && (await E(() => ['stg-fill', 'stg-line', 'stg-label'].every((id) => !!__V.S.map.map.getLayer(id)))), feats);
  await E(() => document.querySelector('#stg-bar [data-who="Bravo"]').click()); await loop(120, 700, 40);
  await E(() => document.getElementById('stg-undo').click()); await pg.waitForTimeout(200);
  check('UNDO takes the last one away', (await E(() => Staging.draft.length)) === 2);
  await E(() => document.getElementById('stg-mode').click()); await pg.waitForTimeout(200);
  check('MOVE MAP lets the map be dragged (the drawing pad lets touches through), DRAW comes back', (await E(() => getComputedStyle(document.getElementById('stg-pad')).pointerEvents)) === 'none' && /✎ DRAW/.test(await bar()));
  await E(() => document.getElementById('stg-done').click()); await pg.waitForTimeout(500);
  check('DONE closes it; Create ride says how many are marked, and they go in with the ride', (await E(() => document.getElementById('stg-bar').hidden && /Staging areas: 2 marked/.test(document.getElementById('cr-staging').textContent))) && (await E(() => Staging.fields().staging.length)) === 2);
  check('a ride without staging areas is saved exactly as before', await E(() => { const k = Staging.draft; Staging.draft = []; const r = JSON.stringify(Staging.fields()); Staging.draft = k; return r === '{}'; }));

  /* ---------- the lobby, as a rider on team Bravo ---------- */
  const ring = (x, y) => [[x, y], [x + 0.001, y], [x + 0.001, y + 0.001], [x, y + 0.001]];
  await E(([rA, rB, rAll]) => { const S = __V.S, me = S.user.id; S.demo = false; S.solo = false;
    S.ride = { id: 'r1', name: 'Big Run', code: 'BIG1', spectator_code: 'SPEC12', host_id: 'boss', status: 'scheduled', radius_ft: 300, checkin_radius_ft: 300, meeting_lat: 32.6401, meeting_lng: -116.9716,
      staging: [{ id: 'a', name: 'Staging', color: '#b6d64a', team: null, ring: rAll }, { id: 'b', name: 'Alpha', color: '#e5322d', team: 'Alpha', ring: rA }, { id: 'c', name: 'Bravo', color: '#2f8cff', team: 'Bravo', ring: rB }] };
    S.groups.clear(); S.groups.set('gA', { id: 'gA', name: 'Alpha', color: '#e5322d', leader_id: 'al' }); S.groups.set('gB', { id: 'gB', name: 'Bravo', color: '#2f8cff', leader_id: me });
    const mk = (id, name, role, g) => S.members.set(id, { user_id: id, role, status: 'synced', rsvp: 'going', subgroup_id: g, profile: { display_name: name } });
    S.members.clear(); mk('boss', 'Boss', 'host', null); mk('al', 'Al', 'subhost', 'gA'); mk('a2', 'Ann', 'rider', 'gA'); mk('a3', 'Abe', 'rider', 'gA'); mk(me, 'Tess', 'subhost', 'gB'); mk('b2', 'Bo', 'rider', 'gB'); mk('b3', 'Bea', 'rider', 'gB'); mk('x1', 'Solo Sam', 'rider', null);
    S.positions.clear(); S.responses.clear(); window.__nav = []; __V.navTo = (t) => __nav.push(t); __V.go('lobby'); }, [ring(-116.972, 32.641), ring(-116.975, 32.642), ring(-116.97, 32.64)]);
  await pg.waitForTimeout(2200);
  const lob = await E(() => ({ mine: document.getElementById('lb-mystage').hidden ? null : document.getElementById('lb-mystage').innerText.replace(/\s+/g, ' '), host: !document.getElementById('lb-staging').hidden, map: (() => { const s = __V.S.map.map.getSource('stg'); return s && s._data ? s._data.features.filter((f) => f.geometry.type === 'Polygon').length : 0; })() }));
  check('a rider sees every area on the map, and YOUR STAGING AREA is their own team’s', /^YOUR STAGING AREA BRAVO GO ›$/i.test(lob.mine) && lob.map === 3 && !lob.host, lob);
  await E(() => document.getElementById('lb-mystage').click()); await pg.waitForTimeout(300);
  const nav = await E(() => __nav[0]);
  check('GO gives directions to the middle of that area', nav && nav.label === 'Bravo staging' && Math.abs(nav.lng - -116.9745) < 1e-4 && Math.abs(nav.lat - 32.6425) < 1e-4, nav);
  await E(() => { const S = __V.S; S.members.get(S.user.id).subgroup_id = null; S.groups.get('gB').leader_id = null; S.members.get(S.user.id).role = 'rider'; }); await pg.waitForTimeout(1800);
  check('a rider in no team gets the area for everyone', /^YOUR STAGING AREA STAGING GO ›$/i.test(await E(() => document.getElementById('lb-mystage').innerText.replace(/\s+/g, ' '))));
  await E(() => { __V.S.ride.host_id = __V.S.user.id; }); await pg.waitForTimeout(1800);
  check('the host has STAGING AREAS (3) to change them', await E(() => !document.getElementById('lb-staging').hidden && document.getElementById('lb-staging').textContent === 'STAGING AREAS (3)'));
  await E(() => document.getElementById('lb-staging').click()); await pg.waitForTimeout(700); await E(() => document.querySelector('#stg-bar [data-del="0"]').click()); await E(() => document.getElementById('stg-done').click()); await pg.waitForTimeout(900);
  const saved = db.writes.filter((w) => w.t === 'rides' && w.m === 'PATCH').pop();
  check('…and DONE saves them to the ride (one removed: 2 left) and tells the riders', saved && saved.body.staging.length === 2 && saved.body.staging[0].name === 'Alpha' && db.writes.some((w) => w.t === 'ride_events' && w.body.type === 'ride_updated' && /Staging areas updated/.test(w.body.payload.text)), saved && saved.body.staging.map((a) => a.name));

  /* ---------- roll call by team ---------- */
  await E(() => { const S = __V.S, me = S.user.id; S.ride.host_id = 'boss'; S.ride.meeting_lat = 33.2; /* the meeting spot is far off, so nobody counts as there by GPS */ S.members.get(me).subgroup_id = 'gB'; S.members.get(me).role = 'subhost'; S.groups.get('gB').leader_id = me; S.members.get(me).rsvp = 'going'; /* (the lobby had checked this rider in by GPS) */ S.responses.clear(); __V.go('rollcall'); __V.renderRollcall(); });
  await pg.waitForTimeout(600); db.writes.length = 0;
  const rc = () => E(() => ({ heads: Array.from(document.querySelectorAll('#rc-list .rc-th')).map((h) => h.innerText.replace(/\s+/g, ' ')), btns: Array.from(document.querySelectorAll('#rc-list [data-rcin]')).map((x) => x.dataset.rcin), chips: Array.from(document.querySelectorAll('#rc-teams .rc-chip')).map((c) => c.innerText.replace(/\s+/g, ' ')), count: document.getElementById('rc-count').textContent, sub: document.getElementById('rc-sub').textContent }));
  let r = await rc();
  check('a team lead sees the riders under their teams, their own team first with its count and ALL HERE', r.heads.join(' | ') === 'BRAVO 0/3 ALL HERE | ALPHA 0/3 | NO TEAM 0/2' && r.count === '0/8', r.heads);
  check('…with CHECK IN on their own team’s riders only, and no all-teams overview', r.btns.join() === 'b2,b3' && r.chips.length === 0 && /Bravo: 0\/3 here · you check in your team/.test(r.sub), r);
  await E(() => document.querySelector('#rc-list [data-rcin="b2"]').click()); await pg.waitForTimeout(500); r = await rc();
  const sent = db.writes.filter((w) => w.t === 'ride_events' && w.body.type === 'roll_call_response').map((w) => w.body.payload);
  check('CHECK IN marks that rider in and tells the ride who it was for', r.heads[0] === 'BRAVO 1/3 ALL HERE' && r.btns.join() === 'b3' && sent.length === 1 && sent[0].for === 'b2', { heads: r.heads, sent });
  await E(() => document.querySelector('#rc-list [data-rcall]').click()); await pg.waitForTimeout(700); r = await rc();
  check('ALL HERE checks in the rest of the team (the lead too)', r.heads[0] === 'BRAVO 3/3' && r.count === '3/8' && db.writes.filter((w) => w.t === 'ride_events' && w.body.type === 'roll_call_response').length === 3, r.heads);
  // what arrives from other leads
  await E(() => { const ev = (by, f) => __V.onEvent({ type: 'roll_call_response', user_id: by, payload: f ? { for: f } : {} }); ev('al', 'a2'); ev('al', 'x1'); ev('a3', 'boss'); });
  await pg.waitForTimeout(300); r = await rc();
  const who = await E(() => [...__V.S.responses].sort().join());
  check('another lead’s check-in counts for their own team only; a rider cannot check in someone else (it counts as themself)', r.heads[1] === 'ALPHA 3/3' && !/x1|boss/.test(who) && /a2/.test(who) && /al/.test(who) && /a3/.test(who), { who, heads: r.heads });
  // the main leader: every team and its numbers
  await E(() => { const S = __V.S; S.ride.host_id = S.user.id; S.members.get(S.user.id).role = 'host'; S.members.get(S.user.id).subgroup_id = null; S.groups.get('gB').leader_id = null; S.members.get('boss').role = 'rider'; __V.renderRollcall(); });
  await pg.waitForTimeout(300); r = await rc();
  check('the main leader sees every team and its numbers at the top, and can check in anyone', r.chips.join(' | ') === 'Alpha 3/3 | Bravo 2/2 | No team 1/3' && r.btns.sort().join() === 'boss,x1' && r.count === '6/8', r);
  check('the buttons are real buttons, 44 pt tall', (await H.tappable(pg, '#rc-list [data-rcin]')).ok && (await E(() => document.querySelector('#rc-list [data-rcin]').getBoundingClientRect().height)) >= 44);
  check('no page errors', errs.length === 0, errs); await b.close();
  const ok = results.filter(Boolean).length; console.log(ok + '/' + results.length + ' passed'); process.exit(ok === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
