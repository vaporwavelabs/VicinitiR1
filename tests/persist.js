// A ride session persists (js/app.js enterRide, refreshHome, leaveRide): a rider who left can rejoin from the app (asked
// first), and the app goes straight back into a group ride under way when it is opened again after being closed or
// dropped. The ride itself lives on the server: nothing here ends it when the leader's phone goes quiet.
// Phone-size touch screen, backend mocked (tests/_phone.js plus the ride and its members here).
const H = require('./_phone.js');
const results = []; const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail).slice(0, 500) : '')); };
const RID = '66666666-6666-4666-8666-666666666666';
(async () => {
  const { b, pg, errs, dlg } = await H.open({ h: 844 }); const E = (f, a) => pg.evaluate(f, a);
  const st = { ride: 'live', mine: 'left', patches: [], rideWrites: [], memberGets: 0 };
  const uid = await E(() => __V.S.user.id);
  const RIDE = () => ({ id: RID, code: 'KEEP22', name: 'Canyon Run', host_id: 'lead', status: st.ride, radius_ft: 300, checkin_radius_ft: 300, meeting_lat: 32.64, meeting_lng: -116.97, meeting_label: 'Meet' });
  const json = (r, body) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  await pg.route('**/rest/v1/rides?**', (r) => { const q = r.request(); if (!/66666666/.test(q.url())) return r.fallback(); if (q.method() !== 'GET') { st.rideWrites.push(q.postData()); return r.fulfill({ status: 204, body: '' }); } json(r, /vnd\.pgrst\.object/.test(q.headers()['accept'] || '') ? RIDE() : [RIDE()]); });
  await pg.route('**/rest/v1/ride_members?**', (r) => { const q = r.request(), u = q.url(); if (!/66666666/.test(u)) return r.fallback();
    if (q.method() === 'PATCH') { const d = JSON.parse(q.postData() || '{}'); st.patches.push(d); if (d.status) st.mine = d.status; return r.fulfill({ status: 204, body: '' }); }
    if (/select=status/.test(u)) { st.memberGets++; return json(r, st.mine === 'none' ? [] : [{ status: st.mine, rides: { id: RID, name: 'Canyon Run', status: st.ride } }]); }
    json(r, [{ ride_id: RID, user_id: 'lead', role: 'host', status: 'synced', rsvp: 'going', profile: { id: 'lead', display_name: 'Lee' } }, { ride_id: RID, user_id: uid, role: 'rider', status: st.mine, rsvp: 'going', profile: { id: uid, display_name: 'Tess' } }]); });
  await pg.waitForTimeout(1500);
  const state = () => E(() => { const S = __V.S, me = S.members && S.user ? S.members.get(S.user.id) : null; return { ride: S.ride && S.ride.id, scr: document.querySelector('.screen.active').dataset.screen, mine: me && me.status, mark: JSON.parse(localStorage.getItem('liveRide') || 'null'), toast: (document.getElementById('toast') || {}).textContent || '' }; });

  // 1. a rider who left opens the ride again
  dlg.seen.length = 0; dlg.accept = false; await E((id) => __V.enterRide(id), RID); await pg.waitForTimeout(1200);
  const s1 = await state();
  check('opening a ride you left asks: "You left “Canyon Run”. Rejoin it?"; no opens nothing and changes nothing', dlg.seen.length === 1 && /^You left “Canyon Run”\.\n\nRejoin it\?$/.test(dlg.seen[0]) && !s1.ride && st.patches.length === 0 && s1.scr === 'home', { s1, seen: dlg.seen });
  dlg.accept = true; await E((id) => __V.enterRide(id), RID); await pg.waitForTimeout(2500);
  const s2 = await state();
  check('yes: the rider is put back in on the server (no longer "left") and is in the ride', st.patches.length === 1 && st.patches[0].status === 'synced' && st.patches[0].left_at === null && s2.ride === RID && s2.mine === 'synced' && s2.scr === 'ride', { s2, patches: st.patches });
  check('…and the ride under way is remembered on the phone', s2.mark && s2.mark.id === RID, s2.mark);

  // 2. the app is closed or dropped mid-ride, then opened again
  dlg.seen.length = 0; await pg.reload(); await pg.waitForFunction(() => window.__V && __V.S.ride, null, { timeout: 25000 }).catch(() => {}); await pg.waitForTimeout(1500);
  const s3 = await state();
  check('opened again, it goes straight back into the ride with no tap and no question', s3.ride === RID && s3.scr === 'ride' && dlg.seen.length === 0, { s3, seen: dlg.seen });
  check('…nothing was written to the ride itself along the way (it never stopped for the others)', st.rideWrites.length === 0, st.rideWrites);

  // 3. the leader's phone is silent: the ride stays as it is for this rider
  await E(() => { const S = __V.S; S.positions.set('lead', { user_id: 'lead', lat: 32.64, lng: -116.97, recorded_at: new Date(Date.now() - 15 * 60000).toISOString() }); }); await pg.waitForTimeout(4000);
  const s4 = await state();
  check('with the leader silent for 15 minutes the rider is still in the same ride, still under way', s4.ride === RID && s4.scr === 'ride' && (await E(() => __V.S.ride.status)) === 'live' && st.rideWrites.length === 0, s4);

  // 4. leaving on purpose forgets it: no going back in by itself
  dlg.accept = true; await E(() => document.getElementById('btn-stop').click()); await pg.waitForTimeout(1500);
  const s5 = await state();
  check('LEAVE marks the rider as left and forgets the ride on the phone', st.mine === 'left' && !s5.ride && !s5.mark, { s5, mine: st.mine });
  dlg.seen.length = 0; await pg.reload(); await pg.waitForTimeout(4000);
  const s6 = await state();
  check('…so opening the app again stays on the home screen', !s6.ride && s6.scr === 'home' && dlg.seen.length === 0, s6);

  // 5. remembered, but the ride ended while the phone was off, or the rider was marked left elsewhere
  st.mine = 'synced'; st.ride = 'ended'; await E((id) => localStorage.setItem('liveRide', JSON.stringify({ id, at: Date.now() })), RID);
  await pg.reload(); await pg.waitForTimeout(4000); const s7 = await state();
  check('the ride ended meanwhile: the app stays home and forgets it', !s7.ride && s7.scr === 'home' && !s7.mark, s7);
  st.ride = 'live'; st.mine = 'left'; await E((id) => localStorage.setItem('liveRide', JSON.stringify({ id, at: Date.now() })), RID);
  await pg.reload(); await pg.waitForTimeout(4000); const s8 = await state();
  check('marked as left meanwhile: no going back in by itself (the rider rejoins by opening the ride)', !s8.ride && s8.scr === 'home' && !s8.mark && dlg.seen.length === 0, s8);
  const bad = errs.filter((e) => !/maplibre|Failed to fetch|^CE Error$/.test(e));   // (the map's own tile errors: its server is not reachable from the test machine)
  check('no page errors (map tiles aside)', bad.length === 0, bad); await b.close();
  const ok = results.filter(Boolean).length; console.log(ok + '/' + results.length + ' passed'); process.exit(ok === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
