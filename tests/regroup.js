// The fallback on the phone and the ride manager's side of the app:
//   js/regroup.js   no contact with the group for three minutes: the next regroup point (the ride's planned stops and
//                   its end), a bar across the top, GO; gone when the group is heard from again
//   js/app.js       the server's stand-in leader is followed while online; with no signal the phone works it out itself;
//                   the manager's report of a silent rider reaches the leaders; a ride reopens from the phone with no signal
// Phone-size touch screen, backend mocked (tests/_phone.js). The server's own job is tested in SQL.
const H = require('./_phone.js');
const results = []; const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail).slice(0, 520) : '')); };
(async () => {
  const { b, ctx, pg, errs } = await H.open({ h: 844 }); const E = (f, a) => pg.evaluate(f, a);
  await pg.waitForTimeout(1500);
  await E(() => document.getElementById('btn-just-ride').click()); await pg.waitForFunction(() => __V.S.solo && __V.S.startedAt && __V.S.map, null, { timeout: 20000 }).catch(() => {});
  // a ride under way going north: stops at 3 km (Gas & Snacks) and 7 km (Vista Point), the end at 10 km (Harbor Cafe); you are 1 km in
  const M = 1 / 110540, LAT = 32.64, LNG = -116.97;
  await E(([M, LAT, LNG]) => { const S = __V.S, me = S.user.id;
    window.__me = { lat: LAT + 1000 * M, lng: LNG, speed: 15, heading: 0 }; clearInterval(window.__hold); window.__hold = setInterval(() => { S.me = Object.assign({}, window.__me, { t: Date.now() }); }, 60); S.me = Object.assign({}, window.__me, { t: Date.now() });
    const co = []; for (let i = 0; i <= 100; i++) co.push([LNG, LAT + i * 100 * M]);
    S.solo = false; document.body.classList.remove('solo'); S.startedAt = Date.now() - 600000; S.actLead = undefined;
    S.ride = { id: 'r-rg', name: 'Canyon Run', status: 'live', host_id: 'nora', radius_ft: 300, started_at: new Date(Date.now() - 600000).toISOString(), acting_lead: null,
      route_geojson: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: co } },
      route_stops: [{ label: 'Gas & Snacks', lat: LAT + 3000 * M, lng: LNG }, { label: 'Vista Point', lat: LAT + 7000 * M, lng: LNG }], end_label: 'Harbor Cafe', end_lat: LAT + 10000 * M, end_lng: LNG };
    const mem = (id, name, role) => S.members.set(id, { user_id: id, role, status: 'synced', rsvp: 'going', joined_at: '2026-11-29T10:0' + S.members.size + ':00Z', profile: { display_name: name } });
    S.members.clear(); mem('nora', 'Nora', 'host'); mem(me, 'Tess', 'sweep'); mem('cam', 'Cam', 'subhost'); mem('ivo', 'Ivo', 'rider');
    window.__pos = (id, m, agoS) => S.positions.set(id, { user_id: id, lat: LAT + m * M, lng: LNG, speed_mph: 33.5, heading: 0, recorded_at: new Date(Date.now() - (agoS || 0) * 1000).toISOString() });
    S.positions.clear(); __pos('nora', 1100); __pos('cam', 1050); __pos('ivo', 900); }, [M, LAT, LNG]);
  const look = () => E(() => { const q = (s) => document.querySelector(s), bar = q('#rg-bar'); Regroup.tick(); return { bar: !!bar && !bar.hidden, text: bar ? q('#rg-text').textContent : '', go: bar ? !q('#rg-go').hidden : false, toast: Regroup.said || '', lead_said: __V.S.leadSaid || '', target: __V.S.target && __V.S.target.label, lead: __V.leaderId() }; });

  // ---- regroup points ----
  const pts = await E(([M, LAT, LNG]) => ({ all: Regroup.points().map((p) => p.label), at1: Regroup.nextFor(LAT + 1000 * M, LNG), at3: Regroup.nextFor(LAT + 3050 * M, LNG), at8: Regroup.nextFor(LAT + 8000 * M, LNG), at10: Regroup.nextFor(LAT + 9990 * M, LNG) }), [M, LAT, LNG]);
  check('the ride’s planned stops and its end are the regroup points, in order', pts.all.join() === 'Gas & Snacks,Vista Point,Harbor Cafe', pts.all);
  check('the next one is the first still ahead on the route: 1 km in, Gas & Snacks 2 km on; standing at it, Vista Point; past both, the end', pts.at1.label === 'Gas & Snacks' && Math.abs(pts.at1.meters - 2000) < 20 && pts.at3.label === 'Vista Point' && pts.at8.label === 'Harbor Cafe' && pts.at10.label === 'Harbor Cafe', { at1: pts.at1, at3: pts.at3.label, at8: pts.at8.label });

  // ---- no contact ----
  const a = await look();
  check('with the group being heard from there is no bar', !a.bar, a);
  await E(() => { __pos('nora', 1100, 100); __pos('cam', 1050, 100); __pos('ivo', 900, 100); });
  check('quiet for 100 seconds is not yet "no contact"', !(await look()).bar);
  await E(() => { __pos('nora', 1100, 200); __pos('cam', 1050, 200); __pos('ivo', 900, 200); });
  const l = await look();
  check('nobody heard from for over three minutes: a bar across the top names the next regroup point and how far, with GO, and it is said once', l.bar && /^REGROUP AT GAS & SNACKS · 1\.[23] mi$/.test(l.text) && l.go && /^No contact with the group for three minutes\. Carry on to the regroup point, Gas & Snacks, 1\.[23] mi away, and wait there\.$/.test(l.toast), l);
  await E(() => document.getElementById('rg-go').click()); await pg.waitForTimeout(1500);
  const g = await look();
  check('GO starts directions to the regroup point (and the button goes)', g.target === 'GAS & SNACKS' && g.bar && !g.go, g);
  await E(([M, LAT]) => { window.__me.lat = LAT + 3020 * M; }, [M, LAT]); await pg.waitForTimeout(400);
  const n = await look();
  check('reaching it with still no contact, the bar moves on to the next one', /^REGROUP AT VISTA POINT · /.test(n.text) && n.go, n);
  await E(() => { __pos('cam', 3000, 0); }); await pg.waitForTimeout(300);
  const k = await look();
  check('one rider heard from again: the bar goes and "Back in contact with the group." is said', !k.bar && k.toast === 'Back in contact with the group.', k);

  // ---- the phone's own signal ----
  await E(() => { __pos('nora', 3000, 0); __pos('ivo', 2900, 0); window.dispatchEvent(new Event('offline')); Regroup.offAt = Date.now() - 30000; });
  check('this phone offline for 30 seconds: not yet', !(await look()).bar);
  await E(() => { Regroup.offAt = Date.now() - 70000; });
  const o = await look();
  check('offline for over a minute: no contact, even though the last positions it has are recent', o.bar && /^REGROUP AT VISTA POINT/.test(o.text), o);
  await ctx.setOffline(true); await pg.waitForTimeout(300);
  await E(() => { __pos('nora', 3000, 200); __pos('cam', 2950, 200); __pos('ivo', 2900, 200); });
  const of = await look();
  check('with no signal the phone works out the stand-in itself by the same rule: nobody else is heard from, so you (the sweep) stand in', of.lead === (await E(() => __V.S.user.id)) && (await E(() => navigator.onLine)) === false, of.lead);
  await ctx.setOffline(false); await pg.waitForTimeout(300);
  await E(() => { __pos('nora', 3000, 0); __pos('cam', 2950, 0); __pos('ivo', 2900, 0); window.dispatchEvent(new Event('online')); }); check('back online and heard from: the bar goes', !(await look()).bar);

  // ---- the server's stand-in ----
  await E(() => { __pos('nora', 3000, 300); __V.S.ride.acting_lead = null; });
  check('online, the server’s answer is followed: it says the creator still leads, so she does (even if this phone has not heard her)', (await look()).lead === 'nora');
  await E(() => { __V.S.ride.acting_lead = 'cam'; }); await pg.waitForTimeout(2500);
  const sv = await look();
  check('the server names Cam: Cam leads on this phone, and it is said', sv.lead === 'cam' && sv.lead_said === 'Cam is leading for now. Nora’s phone is quiet.', sv);
  await E(() => { __V.S.ride.acting_lead = 'gone'; }); check('a stand-in who is not in the ride is ignored', (await look()).lead === 'nora');

  // ---- the manager's report of a silent rider ----
  await E(() => { __V.S.ride.acting_lead = null; __pos('nora', 3000, 0); }); await pg.waitForTimeout(2500);
  await E(([M, LAT, LNG]) => { __V.onEvent({ id: 9001, ride_id: 'r-rg', user_id: 'ivo', type: 'rider_silent', payload: { minutes: 5 }, lat: LAT + 2000 * M, lng: LNG, created_at: new Date().toISOString() }); }, [M, LAT, LNG]); await pg.waitForTimeout(600);
  const rs = await E(() => (document.getElementById('toast') || {}).textContent || '');
  check('a leader, co-leader or the sweep is told when the manager reports a rider, with the regroup point that rider’s phone is sending them to', rs === 'No word from Ivo for 5 minutes. Their phone sends them to Gas & Snacks.', rs);
  await E(([M, LAT, LNG]) => { const S = __V.S; S.members.get(S.user.id).role = 'rider'; document.getElementById('toast').textContent = ''; __V.onEvent({ id: 9002, ride_id: 'r-rg', user_id: 'cam', type: 'rider_silent', payload: { minutes: 5 }, lat: LAT, lng: LNG, created_at: new Date().toISOString() }); }, [M, LAT, LNG]); await pg.waitForTimeout(500);
  check('an ordinary rider is not', !/No word from Cam/.test(await E(() => (document.getElementById('toast') || {}).textContent || '')));

  // ---- no signal while the phone still says it is online (iPhones above all) ----
  await E(() => { __V.S.ride.acting_lead = null; __V.S.members.get(__V.S.user.id).role = 'sweep'; __pos('nora', 3000, 300); __pos('cam', 2950, 300); __pos('ivo', 2900, 300);
    window.__ld = Overwatch.linkDown; Overwatch.linkDown = () => true; });   // uploads failing
  const n1 = await look();
  check('uploads failing but the phone says it is online: at first the server’s last answer still stands (no flapping on one failed upload)', n1.lead === 'nora' && (await E(() => navigator.onLine)), n1.lead);
  await E(() => { window.__realNow = Date.now; const t0 = Date.now(); Date.now = () => window.__realNow() + 70000; Regroup.tick(); });
  const n2 = await look();
  check('…after 30 seconds of it, the phone works out the stand-in itself (nobody else heard from: you, the sweep)', n2.lead === (await E(() => __V.S.user.id)), n2.lead);
  check('…and after a minute it counts as no contact: the regroup bar shows', n2.bar && /^REGROUP AT /.test(n2.text), n2);
  await E(() => { Date.now = window.__realNow; Overwatch.linkDown = window.__ld; __pos('nora', 3000, 0); __pos('cam', 2950, 0); __pos('ivo', 2900, 0); }); await pg.waitForTimeout(300);
  const n3 = await look();
  check('uploads go through again: the bar goes and the server’s answer is followed again', !n3.bar && n3.lead === 'nora', n3);

  // reopening while the phone says online but the server cannot be reached
  await E(() => { const S = __V.S; localStorage.setItem('rideSnap', JSON.stringify({ at: Date.now(), ride: S.ride, members: [...S.members.values()] })); S.ride = null; S.members.clear(); S.startedAt = null; });
  await pg.route('**/rest/v1/**', (r) => r.abort('internetdisconnected'));
  await E(() => __V.enterRide('r-rg')); await pg.waitForTimeout(3500);
  const o2 = await E(() => { const S = __V.S; return { ride: S.ride && S.ride.id, members: S.members.size, online: navigator.onLine }; });
  check('the server cannot be reached though the phone says it is online: the ride opens from what the phone kept', o2.online && o2.ride === 'r-rg' && o2.members === 4, o2);
  await pg.unroute('**/rest/v1/**');

  // ---- a ride kept on the phone opens with no signal ----
  await E(() => { const S = __V.S; localStorage.setItem('rideSnap', JSON.stringify({ at: Date.now(), ride: S.ride, members: [...S.members.values()] })); S.ride = null; S.members.clear(); S.startedAt = null; });
  await ctx.setOffline(true); await pg.waitForTimeout(300);
  await E(() => __V.enterRide('some-other-ride')).catch(() => {}); await pg.waitForTimeout(1500);
  check('with no signal, a ride this phone did not keep does not open', (await E(() => __V.S.ride)) === null);
  await E(() => __V.enterRide('r-rg')); await pg.waitForTimeout(3500);
  const sn = await E(() => { const S = __V.S; return { ride: S.ride && S.ride.id, members: S.members.size, pts: Regroup.points().length, scr: document.querySelector('.screen.active').dataset.screen, online: navigator.onLine }; });
  check('…but the ride it was in opens from what the phone kept: the roster and the regroup points are there', !sn.online && sn.ride === 'r-rg' && sn.members === 4 && sn.pts === 3 && sn.scr === 'ride', sn);
  await ctx.setOffline(false);
  const bad = errs.filter((x) => !/maplibre|Failed to fetch|^CE Error$|ERR_INTERNET_DISCONNECTED/.test(x));
  check('no page errors (map tiles and the deliberate offline aside)', bad.length === 0, bad); await b.close();
  const ok = results.filter(Boolean).length; console.log(ok + '/' + results.length + ' passed'); process.exit(ok === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
