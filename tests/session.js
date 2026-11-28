// One ride session at a time (js/app.js endSessionFor): a solo ride is ended (and saved) before joining a group ride, a
// rider in a group ride under way is asked and leaves it, a leader is told to end theirs first, and JUST RIDE asks to
// leave a group ride. Phone-size touch screen, backend mocked (tests/_phone.js plus the join and the ride here).
const H = require('./_phone.js');
const results = []; const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail) : '')); };
const RIDE2 = { id: '33333333-3333-4333-8333-333333333333', code: 'JOIN22', name: 'Canyon Run', host_id: 'lead', status: 'scheduled', radius_ft: 300, checkin_radius_ft: 300, meeting_lat: 32.64, meeting_lng: -116.97, meeting_label: 'Meet' };
(async () => {
  const { b, pg, errs, db, dlg } = await H.open({ h: 844 }); const E = (f, a) => pg.evaluate(f, a);
  const calls = { join: 0, leftWrites: [] };
  await pg.route('**/rest/v1/rpc/join_ride**', (r) => { calls.join++; r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(RIDE2.id) }); });
  await pg.route('**/rest/v1/rides?**', (r) => { if (r.request().method() !== 'GET' || !/33333333/.test(r.request().url())) return r.fallback(); r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(RIDE2) }); });
  await pg.route('**/rest/v1/ride_members?**', (r) => { if (r.request().method() === 'PATCH') { calls.leftWrites.push(r.request().url()); return r.fulfill({ status: 204, body: '' }); } r.fallback(); });
  const dialogs = dlg.seen; const ans = (v) => { dlg.accept = v; };
  const state = () => E(() => ({ solo: !!__V.S.solo, started: !!__V.S.startedAt, ride: __V.S.ride && __V.S.ride.id, scr: document.querySelector('.screen.active').dataset.screen, rides: JSON.parse(localStorage.getItem('soloRides') || localStorage.getItem('rides') || '[]').length, toast: document.getElementById('toast').textContent }));
  await pg.waitForTimeout(1500);

  // 1. on a solo ride, join a group ride by code
  await E(() => document.getElementById('btn-just-ride').click()); await pg.waitForTimeout(1500);
  const s0 = await state(); check('JUST RIDE starts a solo ride', s0.solo && s0.started && !s0.ride, s0);
  ans(false); await E(() => __V.joinCode('JOIN22')); await pg.waitForTimeout(1200);
  const s1 = await state();
  check('joining a group ride while on a solo ride asks first: "You are on a solo ride. End it … and join this ride?"', dialogs.length === 1 && /You are on a solo ride/.test(dialogs[0]) && /End it \(it is saved to your rides\) and join this ride\?/.test(dialogs[0]), dialogs);
  check('…saying no changes nothing: still on the solo ride, and the server was not asked to join', s1.solo && s1.started && !s1.ride && calls.join === 0, { s1, join: calls.join });
  ans(true); await E(() => __V.joinCode('JOIN22')); await pg.waitForTimeout(2500);
  const s2 = await state();
  check('saying yes ends the solo ride (saved, with a note), then joins: the rider is in the group ride’s lobby, in one session only', !s2.solo && s2.ride === RIDE2.id && s2.scr === 'lobby' && calls.join === 1 && dialogs.length === 2, s2);
  const saved = await E(() => ({ log: (window.ProfileCard && ProfileCard.rides ? ProfileCard.rides().length : null), solo: Object.keys(localStorage).filter((k) => /solo|rides/i.test(k)).map((k) => k + ':' + (localStorage.getItem(k) || '').length) }));
  check('…the solo ride was saved to the rider’s rides', saved.solo.some((x) => !/:2$|:0$/.test(x)), saved);

  // 1b. the JOIN WITH CODE button asks first too (it used to ask the server to join before asking the rider)
  await E(() => document.getElementById('btn-just-ride').click()); await pg.waitForFunction(() => __V.S.solo && __V.S.startedAt, null, { timeout: 15000 }).catch(() => {});
  dialogs.length = 0; ans(false); const jb = calls.join; await E(() => { document.getElementById('jn-code').value = 'join22'; document.getElementById('btn-join').click(); }); await pg.waitForTimeout(1200);
  const sb1 = await state();
  check('JOIN WITH CODE on a solo ride asks first; no keeps the solo ride and the server is not asked to join', dialogs.length === 1 && /You are on a solo ride/.test(dialogs[0]) && sb1.solo && sb1.started && calls.join === jb, { sb1, dialogs, join: calls.join - jb });
  ans(true); await E(() => document.getElementById('btn-join').click()); await pg.waitForTimeout(2500);
  const sb2 = await state();
  check('…yes ends the solo ride, then joins', !sb2.solo && sb2.ride === RIDE2.id && calls.join === jb + 1, sb2);

  // 2. in a group ride under way (as a rider), start JUST RIDE
  await E((id) => { const S = __V.S; S.ride.status = 'live'; S.startedAt = Date.now(); S.members.set(S.user.id, { user_id: S.user.id, role: 'rider', status: 'synced', profile: { display_name: 'Tess' } }); }, RIDE2.id);
  dialogs.length = 0; ans(false); await E(() => document.getElementById('btn-just-ride').click()); await pg.waitForTimeout(900);
  const s3 = await state();
  check('JUST RIDE while riding with a group asks: "You are riding with “Canyon Run”. Leave it and start a solo ride?"; no keeps the group ride', dialogs.length === 1 && /You are riding with “Canyon Run”/.test(dialogs[0]) && /Leave it and start a solo ride\?/.test(dialogs[0]) && s3.ride === RIDE2.id && !s3.solo, { dialogs, s3 });
  ans(true); dialogs.length = 0; await E(() => document.getElementById('btn-just-ride').click()); await pg.waitForFunction(() => __V.S.solo, null, { timeout: 15000 }).catch(() => {}); await pg.waitForTimeout(500);
  const s4 = await state();
  check('yes: the rider is marked as having left the group ride on the server, and the solo ride starts', s4.solo && s4.started && !s4.ride && calls.leftWrites.length >= 1 && /33333333/.test(calls.leftWrites[calls.leftWrites.length - 1]), { s4, left: calls.leftWrites.length });

  // 3. the leader of a ride under way cannot slip into another
  await E(() => { const S = __V.S; S.solo = false; S.startedAt = Date.now(); S.ride = { id: '44444444-4444-4444-8444-444444444444', name: 'My Run', host_id: S.user.id, status: 'live' }; });
  dialogs.length = 0; const j0 = calls.join; await E(() => __V.joinCode('JOIN22')); await pg.waitForTimeout(1200);
  const s5 = await state();
  check('the leader of a ride under way is told to end it first (STOP); nothing is joined', dialogs.length === 0 && calls.join === j0 && s5.ride === '44444444-4444-4444-8444-444444444444' && /You are leading “My Run”\. End it first \(STOP\), then join this ride\./.test(s5.toast), s5);

  // 4. a lobby (ride not started) is simply closed: the rider stays signed up
  await E(() => { const S = __V.S; S.startedAt = null; S.ride = { id: '55555555-5555-4555-8555-555555555555', name: 'Later Ride', host_id: 'x', status: 'scheduled' }; });
  dialogs.length = 0; const w0 = calls.leftWrites.length; await E(() => __V.joinCode('JOIN22')); await pg.waitForTimeout(2500);
  const s6 = await state();
  check('from the lobby of a ride that has not started: no question, the other ride opens, and the rider is NOT taken off the first one', dialogs.length === 0 && s6.ride === RIDE2.id && calls.leftWrites.length === w0, { s6, dialogs });
  // 5. an invite link opened by a signed-in rider asks before joining
  await E(() => { const S = __V.S; S.ride = null; S.startedAt = null; S.solo = false; });
  await pg.route('**/rest/v1/rpc/ride_preview**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ name: 'Canyon Run', status: 'scheduled', host_name: 'Lee', riders: 3 }]) }));
  dialogs.length = 0; ans(false); const jl = calls.join; await E(() => __V.askJoin('JOIN22')); await pg.waitForTimeout(1200);
  const s7 = await state();
  check('an invite link asks "Join “Canyon Run” with Lee?"; no joins nothing', dialogs.length === 1 && /^Join “Canyon Run” with Lee\?$/.test(dialogs[0]) && calls.join === jl && !s7.ride, { s7, dialogs });
  ans(true); await E(() => __V.askJoin('JOIN22')); await pg.waitForTimeout(2500);
  const s8 = await state();
  check('…yes joins it', calls.join === jl + 1 && s8.ride === RIDE2.id, s8);
  check('no page errors', errs.length === 0, errs); await b.close();
  const ok = results.filter(Boolean).length; console.log(ok + '/' + results.length + ' passed'); process.exit(ok === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
