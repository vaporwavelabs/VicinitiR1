// A practice run in SIMPLE VIEW (js/simple-view.js): the app's own simulation of the ride being set up, shown in the one
// close view, with the simulation's controls. Phone-size touch screen, backend mocked (tests/_phone.js).
// Pass a file path to also save a screenshot.
const H = require('./_phone.js');
const results = []; const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail).slice(0, 520) : '')); };
(async () => {
  const { b, pg, errs, dlg } = await H.open({ h: 844 }); const E = (f, a) => pg.evaluate(f, a);
  await pg.waitForTimeout(1500);
  // the button in ride setup hands over to the app's own START PRACTICE RUN, with the view switched on for the run
  const btn = await E(() => { const go = document.getElementById('cr-sim-go'), mine = document.getElementById('cr-sim-simple'); if (!go || !mine) return null; const real = go.onclick; let n = 0; go.onclick = () => { n++; }; mine.click(); go.onclick = real; return { text: mine.textContent, passed: n, on: SimpleView.on, run: SimpleView.simRun }; });
  check('ride setup has PRACTICE IN SIMPLE VIEW under START PRACTICE RUN; it starts the same practice run with the view on', btn && btn.text === 'PRACTICE IN SIMPLE VIEW' && btn.passed === 1 && btn.on && btn.run, btn);
  // the run itself: the same call the setup makes, for a ride with a meet spot, as a follower
  await E(() => __V.simStart({ name: 'Canyon Run', meet: [32.64, -116.97], meetLabel: 'Birch Lot', stops: [], end: null, endLabel: '', role: 'follower', radius_ft: 200, checkin_radius_ft: 300 }));
  await pg.waitForFunction(() => document.querySelectorAll('#sv .sv-rd').length >= 8, null, { timeout: 20000 }).catch(() => {}); await pg.waitForTimeout(1200);
  const look = () => E(() => { const q = (s) => document.querySelector(s), S = __V.S, vis = (e) => !!e && !e.hidden; return { shown: vis(q('#sv')), sim: !!S.sim, phase: S.sim && S.sim.phase, riders: document.querySelectorAll('#sv .sv-rd').length, lead: document.querySelectorAll('#sv .sv-rd.lead').length, form: q('#sv-form-t').textContent, count: q('#sv-count').textContent,
    bar: vis(q('#sv-sim')), btns: [...document.querySelectorAll('#sv-sim button')].filter((x) => !x.hidden).map((x) => x.textContent), route: SimpleView.map && SimpleView.map.getSource('r') ? (SimpleView.map.getSource('r')._data.features || []).length : null, speed: q('#sv-speed').textContent, gaps: [...document.querySelectorAll('#sv .sv-rd i')].map((x) => x.textContent), ahead: q('#sv-gap-a').textContent, behind: q('#sv-gap-b').textContent, scr: q('.screen.active').dataset.screen }; });
  const a = await look();
  check('the practice run opens in SIMPLE VIEW with its simulated riders on the map and the leader marked', a.shown && a.sim && a.phase === 'rollcall' && a.riders >= 8 && a.lead === 1 && a.count === '12 RIDERS', { riders: a.riders, lead: a.lead, count: a.count });
  check('while they gather it says so, and the SIM controls offer ROLL CALL, RIDE, the speed and the way out', a.form === 'RIDERS ARE ARRIVING · TAP RIDE' && a.bar && a.btns.join() === 'ROLL CALL,RIDE,×1,✕', { form: a.form, btns: a.btns });
  check('the ride’s planned route is the blue line', a.route === 1, a.route);
  // roll call in the practice run
  await E(() => document.querySelector('#sv-sim [data-k="rc"]').click()); await pg.waitForTimeout(1800);
  const rcl = () => E(() => { const q = (s) => document.querySelector(s), rows = [...document.querySelectorAll('#sv-rc-list .sv-rc-row')]; return { sheet: !q('#sv-rc').hidden, shown: !q('#sv').hidden, count: q('#sv-rc-count').textContent, rows: rows.length, here: rows.filter((r) => r.classList.contains('in')).length, away: rows.filter((r) => !r.classList.contains('in')).map((r) => r.querySelector('i').textContent), keys: [...document.querySelectorAll('#sv-rc-keys button')].filter((x) => !x.hidden).map((x) => x.textContent), simbar: getComputedStyle(q('#sv-sim')).display, scr: q('.screen.active').dataset.screen }; });
  const c1 = await rcl();
  check('ROLL CALL opens the roll call sheet in this view: all 12 riders, a count, and the map still behind it', c1.sheet && c1.shown && c1.rows === 12 && /^\d+\/12$/.test(c1.count) && +c1.count.split('/')[0] === c1.here && c1.simbar === 'none', c1);
  check('…with START RIDE and BACK on it (and I’M HERE until you are counted)', /START RIDE,BACK$/.test(c1.keys.join()), c1.keys);
  await E(() => { const x = document.querySelector('#sim-bar [data-sim="speed"]'); x.click(); }); await pg.waitForFunction(() => /^12\/12$/.test(document.getElementById('sv-rc-count').textContent), null, { timeout: 30000 }).catch(() => {});
  const c2 = await rcl(); await E(() => { const x = document.querySelector('#sim-bar [data-sim="speed"]'); x.click(); x.click(); });   // back to ×1
  check('the count climbs as the simulated riders roll in, to 12/12 in green', c2.count === '12/12' && c2.here === 12 && (await E(() => document.getElementById('sv-rc').classList.contains('all'))), { from: c1.count, to: c2.count });
  if (process.argv[3]) await pg.screenshot({ path: process.argv[3] });
  await E(() => document.getElementById('sv-rc-ride').click()); await pg.waitForTimeout(600);

  const cd = await look();
  check('START RIDE on the sheet starts the roll-out; the 3-2-1 is shown on the full screen, so the view steps aside for it', !cd.shown && (await E(() => !!__V.S.launch.cdAt || __V.S.ride.status === 'live')), { shown: cd.shown });
  await pg.waitForFunction(() => __V.S.sim && __V.S.sim.phase === 'ride' && !__V.S.launch.cdAt, null, { timeout: 30000 }).catch(() => {});
  await pg.waitForTimeout(1500); await E(() => { const x = document.querySelector('#sv-sim [data-k="speed"]'); x.click(); }); await pg.waitForTimeout(6000);
  const r = await look();
  check('then it comes back for the ride: you are moving, riders ahead and behind with gaps in seconds, and your spacing at the bottom', r.shown && r.phase === 'ride' && +r.speed > 5 && r.gaps.filter((g) => /^\d+\.\ds$/.test(g)).length >= 4 && /\d\.\ds$/.test(r.ahead) && /\d\.\ds$/.test(r.behind), { speed: r.speed, gaps: r.gaps, ahead: r.ahead, behind: r.behind, form: r.form });
  check('…and the controls change to PIT STOP, FINISH, the speed (now ×5) and the way out', r.bar && r.btns.join() === 'PIT STOP,FINISH,×5,✕', r.btns);
  if (process.argv[2]) await pg.screenshot({ path: process.argv[2] });
  dlg.accept = true; dlg.seen.length = 0; await E(() => document.querySelector('#sv-sim [data-k="exit"]').click()); await pg.waitForTimeout(3500);
  const x = await look();
  check('✕ asks, ends the practice run, and the view goes away with it (the setting was off)', /Exit the simulation/.test(dlg.seen[0] || '') && !x.sim && !x.shown && (await E(() => !SimpleView.on && localStorage.getItem('simpleView') !== '1')) && x.scr === 'home', { seen: dlg.seen, scr: x.scr });
  const bad = errs.filter((e) => !/maplibre|Failed to fetch|^CE Error$/.test(e));
  check('no page errors (map tiles aside)', bad.length === 0, bad); await b.close();
  const ok = results.filter(Boolean).length; console.log(ok + '/' + results.length + ' passed'); process.exit(ok === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
