// The ride roster at the top of ROLL CALL (js/roster.js): the roll-out clock, a helmet for every rider (present in
// colour, absent in grey), and a button per team with its numbers. Phone-size touch screen, backend mocked.
const H = require('./_phone.js'), path = require('path');
const results = []; const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail) : '')); };
const SETUP = ([teams, inMin]) => { const S = __V.S, me = S.user.id; S.demo = false; S.sim = null; S.solo = false;
  S.ride = { id: 'r1', name: 'Canyon Run', code: 'ABC123', host_id: me, status: 'scheduled', radius_ft: 300, checkin_radius_ft: 300, meeting_lat: 32.7157, meeting_lng: -117.1611, meeting_label: 'Meet', scheduled_at: new Date(Date.now() + inMin * 60000).toISOString() };
  S.groups.clear(); const T = [['t1', 'Red Team', '#d32f2f'], ['t2', 'Blue Team', '#1e63d6'], ['t3', 'Gold Team', '#e0a41a']]; if (teams) for (const [id, name, color] of T) S.groups.set(id, { id, name, color, ride_id: 'r1' });
  S.members.clear(); S.positions.clear(); S.responses.clear();
  S.members.set(me, { user_id: me, role: 'host', status: 'synced', rsvp: 'going', subgroup_id: null, profile: { display_name: 'Tess' } });
  const names = ['Ana', 'Ben', 'Cy', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ivy', 'Jr', 'Kai', 'Lou'];
  names.forEach((n, i) => { const id = 'u' + i, team = teams ? T[i % 3][0] : null; S.members.set(id, { user_id: id, role: 'rider', status: 'synced', rsvp: 'going', subgroup_id: team, profile: { display_name: n } });
    if (i < 6) S.positions.set(id, { user_id: id, lat: 32.7157 + i * 0.00005, lng: -117.1611, recorded_at: new Date().toISOString(), _rx: Date.now() });      // at the meet spot
    else if (i < 9) S.positions.set(id, { user_id: id, lat: 32.75, lng: -117.10, recorded_at: new Date().toISOString(), _rx: Date.now() }); });               // far away; the last three have no position
  S.me = { lat: 32.7157, lng: -117.1611, speed: 0, t: Date.now() }; S.responses.add(me); __V.go('rollcall'); __V.renderRollcall(); };
(async () => {
  const { b, pg, errs } = await H.open({ h: 844 }); const E = (f, a) => pg.evaluate(f, a);
  await E(SETUP, [true, 0.75]); await pg.waitForTimeout(900);
  const r = await E(() => { const el = document.getElementById('rc-roster'), list = document.getElementById('rc-list'); const q = (s) => Array.from(el.querySelectorAll(s));
    const fill = (b) => b.querySelector('svg path').getAttribute('fill');
    return { there: !!el, above: el.getBoundingClientRect().top < list.getBoundingClientRect().top, k: document.getElementById('ro-k').textContent, t: document.getElementById('ro-t').textContent, title: el.querySelector('.ro-title').textContent,
      labels: q('.ro-side small').map((x) => x.textContent), present: q('#ro-present .ro-b').map((b) => [b.getAttribute('aria-label'), fill(b)]), absent: q('#ro-absent .ro-b').map((b) => [b.getAttribute('aria-label'), fill(b)]),
      teams: q('.ro-team').map((b) => [b.querySelector('b').textContent, b.querySelector('em').textContent, getComputedStyle(b.querySelector('b')).backgroundColor, b.getBoundingClientRect().height >= 56]), tap: q('.ro-b').every((b) => b.getBoundingClientRect().width >= 44 && b.getBoundingClientRect().height >= 44),
      rows: Array.from(list.querySelectorAll('.member')).length, out: Array.from(list.querySelectorAll('.member')).filter((m) => /OUT/.test(m.textContent) && /no location/.test(m.textContent)).length, fits: el.scrollWidth <= el.clientWidth + 1 }; });
  check('ROLL CALL opens with the roster on top: ROLL OUT IN and a clock counting down (45 s to go)', r.there && r.above && (await E(() => getComputedStyle(document.querySelector('[data-screen=rollcall] .lcd.big')).display === 'none' && document.querySelector('[data-screen=rollcall]').firstElementChild.id === 'rc-roster')) && r.k === 'ROLL OUT IN' && /^00:4[0-5]$/.test(r.t), [r.k, r.t]);
  check('RIDE ROSTER: 7 of 13 here (the 6 at the meet spot and the leader)', /^RIDE ROSTER\s*7 OF 13 HERE/.test(r.title) && r.labels.join() === 'PRESENT,ABSENT', r.title);
  check('a helmet for every present rider, in their team’s colour', r.present.length === 7 && r.present.filter((p) => /, present$/.test(p[0])).length === 7 && r.present.filter((p) => p[1] === '#d32f2f').length === 2 && r.present.filter((p) => p[1] === '#1e63d6').length === 2 && r.present.filter((p) => p[1] === '#e0a41a').length === 2, r.present);
  check('…and a grey helmet for every absent rider', r.absent.length === 6 && r.absent.every((p) => /, absent$/.test(p[0]) && /^#[0-9a-f]{6}$/.test(p[1]) && !['#d32f2f', '#1e63d6', '#e0a41a'].includes(p[1])), r.absent);
  check('a button per team in its colour, with present / total under it', r.teams.length === 4 && r.teams[0][0] === 'Red Team' && r.teams[0][1] === '02/04' && r.teams[0][2] === 'rgb(211, 47, 47)' && r.teams[1].slice(0, 2).join() === 'Blue Team,02/04' && r.teams[2].slice(0, 2).join() === 'Gold Team,02/04' && r.teams[3].slice(0, 2).join() === 'No team,01/01' && r.teams.every((t) => t[3]), r.teams);
  check('helmets are thumb-sized, and it all fits the width of the phone', r.tap && r.fits);
  check('the rider list under it is the roll call as before: IN / OUT, and "no location" for riders who share none', r.rows === 13 && r.out === 3, [r.rows, r.out]);
  await pg.screenshot({ path: path.join(__dirname, 'shots', 'roster.png') });
  const t0 = r.t; await pg.waitForTimeout(2300);
  const t1 = await E(() => document.getElementById('ro-t').textContent);
  check('the clock counts down by itself', t1 !== t0 && /^00:\d\d$/.test(t1) && +t1.slice(3) < +t0.slice(3), [t0, t1]);
  // a rider arrives: their helmet moves across and their team's number goes up
  await E(() => { const S = __V.S; S.positions.set('u6', { user_id: 'u6', lat: 32.7157, lng: -117.1611, recorded_at: new Date().toISOString(), _rx: Date.now() }); __V.go('rollcall'); __V.renderRollcall(); }); await pg.waitForTimeout(500);
  const a = await E(() => ({ p: document.querySelectorAll('#ro-present .ro-b').length, ab: document.querySelectorAll('#ro-absent .ro-b').length, red: document.querySelector('.ro-team em').textContent, where: document.querySelector('#ro-present [data-card="u6"]') ? 'present' : 'absent' }));
  check('when a rider arrives their helmet moves to PRESENT in colour and the team’s number goes up', a.p === 8 && a.ab === 5 && a.red === '03/04' && a.where === 'present', a);
  await E(() => document.querySelectorAll('.ro-team')[2].click()); await pg.waitForTimeout(900);
  check('tapping a team jumps to that team in the list', await E(() => { const h = document.querySelectorAll('#rc-list .rc-th')[2]; const r = h.getBoundingClientRect(); return /Gold Team/.test(h.textContent) && r.top >= 0 && r.top < innerHeight; }));
  // a ride with no teams: every rider a colour of their own, and no team buttons
  await E(SETUP, [false, 90]); await pg.waitForTimeout(700);
  const n = await E(() => ({ teams: document.querySelectorAll('.ro-team').length, cols: new Set(Array.from(document.querySelectorAll('#ro-present .ro-b svg path:first-child')).map((p) => p.getAttribute('fill'))).size, t: document.getElementById('ro-t').textContent, k: document.getElementById('ro-k').textContent }));
  check('with no teams each present rider has a colour of their own, and there are no team buttons', n.teams === 0 && n.cols === 7, n);
  check('more than an hour out the clock shows hours too (1:29:5x)', /^1:(29|30):\d\d$/.test(n.t) && n.k === 'ROLL OUT IN', n.t);
  await E(() => { const S = __V.S; S.ride.status = 'live'; S.startedAt = Date.now() - 125000; __V.go('rollcall'); __V.renderRollcall(); }); await pg.waitForTimeout(500);
  const lv = await E(() => [document.getElementById('ro-k').textContent, document.getElementById('ro-t').textContent]);
  check('once the ride is under way it reads ROLLING and how long', lv[0] === 'ROLLING' && /^02:0[5-9]$/.test(lv[1]), lv);
  // a big ride: 12 helmets a side, then "+N"
  await E(() => { const S = __V.S; for (let i = 0; i < 20; i++) S.members.set('x' + i, { user_id: 'x' + i, role: 'rider', status: 'synced', rsvp: 'going', subgroup_id: null, profile: { display_name: 'X' + i } }); __V.go('rollcall'); __V.renderRollcall(); }); await pg.waitForTimeout(500);
  check('a big ride shows 12 helmets a side and "+N" for the rest', await E(() => document.querySelectorAll('#ro-absent .ro-b').length === 12 && /^\+\d+$/.test(document.querySelector('#ro-absent .ro-more').textContent)));
  check('no page errors', errs.length === 0, errs); await b.close();
  const ok = results.filter(Boolean).length; console.log(ok + '/' + results.length + ' passed'); process.exit(ok === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
