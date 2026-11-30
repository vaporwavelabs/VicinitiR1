// Shared leading (js/app.js isMainLead, leaderId, leadWatch; db/r1/r1_04_co_leaders_abandoned_rides.sql):
// a CO-LEADER can start and end the ride like its creator, and when the leader's phone is quiet for two minutes the next
// rider being heard from stands in as the group's reference point, and hands back when the leader returns.
// Phone-size touch screen, backend mocked (tests/_phone.js plus the ride here). The server's own rules are tested in SQL.
const H = require('./_phone.js');
const results = []; const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail).slice(0, 520) : '')); };
(async () => {
  const { b, pg, errs, dlg } = await H.open({ h: 844 }); const E = (f, a) => pg.evaluate(f, a);
  const writes = { rides: [], members: [] };
  await pg.route('**/rest/v1/rides?**', (r) => { const q = r.request(); if (q.method() === 'PATCH' && /r-lead/.test(q.url())) { writes.rides.push(JSON.parse(q.postData() || '{}')); return r.fulfill({ status: 204, body: '' }); } r.fallback(); });
  await pg.route('**/rest/v1/ride_members?**', (r) => { const q = r.request(); if (q.method() === 'PATCH' && /r-lead/.test(q.url())) { writes.members.push(JSON.parse(q.postData() || '{}')); return r.fulfill({ status: 204, body: '' }); } r.fallback(); });
  await pg.waitForTimeout(1500);
  await E(() => document.getElementById('btn-just-ride').click()); await pg.waitForFunction(() => __V.S.solo && __V.S.startedAt && __V.S.map, null, { timeout: 20000 }).catch(() => {});
  // a group ride under way: Nora created it and leads; Cam is a co-leader; Ivo is the sweep; Dee leads a team; you (Tess) are a rider
  const setup = (myRole) => E((myRole) => { const S = __V.S, me = S.user.id, LAT = 32.64, LNG = -116.97, m = 1 / 110540;
    clearInterval(window.__hold); window.__me = { lat: LAT, lng: LNG, speed: 15, heading: 0 }; window.__hold = setInterval(() => { S.me = Object.assign({}, window.__me, { t: Date.now() }); }, 60); S.me = Object.assign({}, window.__me, { t: Date.now() });
    S.solo = false; document.body.classList.remove('solo'); S.ride = { id: 'r-lead', name: 'Canyon Run', status: 'live', host_id: 'nora', radius_ft: 300, started_at: new Date(Date.now() - 600000).toISOString() }; S.startedAt = Date.now() - 600000; S.actLead = undefined;
    S.groups.clear(); S.groups.set('g1', { id: 'g1', name: 'Team 1', color: '#f00', leader_id: 'dee' });
    const mem = (id, name, role, extra) => S.members.set(id, Object.assign({ user_id: id, role, status: 'synced', rsvp: 'going', joined_at: '2026-11-29T10:0' + S.members.size + ':00Z', profile: { display_name: name } }, extra || {}));
    S.members.clear(); mem('nora', 'Nora', 'host'); mem(me, 'Tess', myRole); mem('ivo', 'Ivo', 'sweep'); mem('cam', 'Cam', 'subhost'); mem('dee', 'Dee', 'subhost', { subgroup_id: 'g1' }); mem('zed', 'Zed', 'rider');
    window.__pos = (id, dy, agoS) => S.positions.set(id, { user_id: id, lat: LAT + dy * m, lng: LNG, speed_mph: 33.5, heading: 0, recorded_at: new Date(Date.now() - (agoS || 0) * 1000).toISOString() });
    S.positions.clear(); __pos('nora', 40); __pos('cam', 20); __pos('ivo', -80); __pos('dee', -30); __pos('zed', -50); }, myRole);
  const who = () => E(() => ({ lead: __V.leaderId(), base: __V.baseLeaderId(), toast: __V.S.leadSaid || '' }));   // what the lead watch last said (another toast may have followed it)

  // ---- co-leaders ----
  await setup('rider');
  const r0 = await E(() => ({ rider: __V.isMainLead(__V.S.user.id), creator: __V.isMainLead('nora'), co: __V.isMainLead('cam'), team: __V.isMainLead('dee'), sweep: __V.isMainLead('ivo') }));
  check('who can run the ride: its creator and a co-leader; not a team leader, the sweep or a rider', r0.creator && r0.co && !r0.team && !r0.sweep && !r0.rider, r0);
  dlg.seen.length = 0; dlg.accept = false; await E(() => document.getElementById('btn-stop').click()); await pg.waitForTimeout(600);
  check('a rider’s STOP only offers to leave', dlg.seen.length === 1 && dlg.seen[0] === 'Leave this ride?' && writes.rides.length === 0, dlg.seen);
  await setup('subhost');
  dlg.seen.length = 0; dlg.accept = false; await E(() => document.getElementById('btn-stop').click()); await pg.waitForTimeout(600);
  check('a co-leader’s STOP asks which: end it or call a stop, or just leave (saying no to both changes nothing)', dlg.seen.length === 2 && /^You are a co-leader of this ride\./.test(dlg.seen[0]) && dlg.seen[1] === 'Leave this ride?' && writes.rides.length === 0 && writes.members.length === 0, dlg.seen);
  dlg.seen.length = 0; dlg.accept = true; await E(() => document.getElementById('btn-stop').click()); await pg.waitForTimeout(1500);
  check('…and can end the ride for everyone', dlg.seen.length === 2 && /^End the ride for everyone\?/.test(dlg.seen[1]) && writes.rides.length === 1 && writes.rides[0].status === 'ended', { seen: dlg.seen, writes: writes.rides });
  // the lobby of a ride not yet started
  await E(() => document.getElementById('btn-just-ride').click()); await pg.waitForFunction(() => __V.S.solo && __V.S.startedAt, null, { timeout: 20000 }).catch(() => {});
  const lobby = async (role) => { await setup(role); return E(() => { const S = __V.S; S.ride.status = 'scheduled'; S.startedAt = null; S.ride.meeting_lat = 32.64; S.ride.meeting_lng = -116.97; S.ride.code = 'LEAD22'; try { __V.renderLobby(); } catch (e) { return { err: String(e) }; } const vis = (s) => { const e = document.querySelector(s); return !!e && !e.hidden; }; return { start: vis('#btn-start'), edit: vis('#btn-edit-ride'), groups: vis('#btn-groups') }; }); };
  const lr = await lobby('rider'), lc = await lobby('subhost');
  check('before the ride: a co-leader gets START, EDIT RIDE and GROUPS like the creator; a rider does not', lc.start && lc.edit && lc.groups && !lr.start && !lr.edit && !lr.groups, { rider: lr, coLeader: lc });

  // ---- teams: a team leader who loses their team is a rider, not a co-leader ----
  await E(() => document.getElementById('btn-just-ride').click()); await pg.waitForFunction(() => __V.S.solo && __V.S.startedAt, null, { timeout: 20000 }).catch(() => {});
  await setup('rider'); writes.members.length = 0;
  await E(() => { const S = __V.S; S.ride.host_id = S.user.id; S.members.get(S.user.id).role = 'host'; S.members.get('nora').role = 'rider'; S.ride.status = 'scheduled'; S.startedAt = null; document.getElementById('btn-groups').click(); });
  await pg.waitForTimeout(800);
  const g0 = await E(() => { const sel = document.querySelector('[data-grp="dee"]'); if (!sel) return null; sel.value = ''; sel.dispatchEvent(new Event('change')); return true; }); await pg.waitForTimeout(1200);
  check('moving a team leader to No group sends them back to rider (the creator names co-leaders separately)', g0 && writes.members.length === 1 && writes.members[0].subgroup_id === null && writes.members[0].role === 'rider' && (await E(() => __V.S.members.get('dee').role)) === 'rider', writes.members);
  writes.members.length = 0; await E(() => { const S = __V.S, m = S.members.get('dee'); m.role = 'subhost'; m.subgroup_id = 'g1'; document.getElementById('btn-groups').click(); }); await pg.waitForTimeout(600);
  await E(() => { window.confirm = () => true; const b = document.querySelector('[data-delg="g1"]'); if (b) b.click(); }); await pg.waitForTimeout(1500);
  check('deleting a team sends its leader back to rider first, then empties the team', writes.members.length >= 2 && writes.members[0].role === 'rider' && writes.members[0].subgroup_id === null && writes.members[1].subgroup_id === null && !('role' in writes.members[1]), writes.members);
  await E(() => document.getElementById('btn-just-ride').click()); await pg.waitForFunction(() => __V.S.solo && __V.S.startedAt, null, { timeout: 20000 }).catch(() => {});

  // ---- the stand-in leader ----
  await E(() => document.getElementById('btn-just-ride').click()); await pg.waitForFunction(() => __V.S.solo && __V.S.startedAt, null, { timeout: 20000 }).catch(() => {});
  await setup('rider'); await pg.waitForTimeout(2500);
  const a = await who();
  check('everyone being heard from: Nora, who created the ride, leads', a.lead === 'nora' && a.base === 'nora' && !a.toast, a);
  await E(() => __pos('nora', 40, 90)); await pg.waitForTimeout(1500);
  check('quiet for 90 seconds is not long enough to hand over', (await who()).lead === 'nora');
  await E(() => __pos('nora', 40, 200)); await pg.waitForTimeout(2500);
  const c = await who();
  check('quiet for over two minutes: the co-leader stands in, and every rider is told', c.lead === 'cam' && c.base === 'nora' && c.toast === 'Cam is leading for now. Nora’s phone is quiet.', c);
  await E(() => __pos('cam', 20, 300)); await pg.waitForTimeout(2500);
  const d = await who();
  check('the co-leader goes quiet too: the sweep is next', d.lead === 'ivo' && /^Ivo is leading for now/.test(d.toast), d);
  await E(() => { __pos('ivo', -80, 300); __pos('dee', -30, 300); __pos('zed', -50, 300); }); await pg.waitForTimeout(2500);
  const e = await who();
  check('nobody else is being heard from: you stand in, and are told so', e.lead === (await E(() => __V.S.user.id)) && e.toast === 'You are leading for now. Nora’s phone is quiet.', e);
  await E(() => __pos('nora', 60, 0)); await pg.waitForTimeout(2500);
  const f = await who();
  check('the leader is heard from again: they have the lead back at once', f.lead === 'nora' && f.toast === 'Nora is back in the lead.', f);
  await E(() => { __V.S.members.get('nora').status = 'left'; __pos('cam', 20, 0); }); await pg.waitForTimeout(2500);
  check('a leader who leaves the ride is stood in for straight away', (await who()).lead === 'cam');
  await E(() => { __V.S.members.get('nora').status = 'synced'; __pos('nora', 60, 400); __V.S.ride.status = 'scheduled'; });
  check('before the ride is under way nobody stands in (the lobby waits for its leader)', (await who()).lead === 'nora');
  const bad = errs.filter((x) => !/maplibre|Failed to fetch|^CE Error$/.test(x));
  check('no page errors (map tiles aside)', bad.length === 0, bad); await b.close();
  const ok = results.filter(Boolean).length; console.log(ok + '/' + results.length + ' passed'); process.exit(ok === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
