// Create a ride on a phone-size screen (390 x 664, touch), tile by tile, then the navigation layout the owner asked for.
// The backend is mocked (tests/_phone.js): the ride "saved" here is only recorded by the test.
const H = require('./_phone.js'); const path = require('path'); const SHOTS = path.join(__dirname, 'shots');
const results = []; const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail) : '')); };
// every visible control on the active tile (and the wizard's own buttons) must be the top thing at its centre
const TILE_AUDIT = () => { const bad = []; const els = Array.from(document.querySelectorAll('[data-screen=create] .crw-step:not([hidden]) :is(button,input,select,textarea), .cw-top button, #cw-foot button')).filter((e) => { if (e.type === 'hidden' || e.hidden || e.disabled) return false; for (let p = e; p && p !== document.body; p = p.parentElement) if (p.hidden || getComputedStyle(p).display === 'none') return false; return true; });
  for (const e of els) { if (e.closest('#sh-body')) e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, top = document.elementFromPoint(x, y); const ok = top && (top === e || e.contains(top) || (top.closest('label') && top.closest('label').contains(e))) && y > 0 && y < innerHeight; if (!ok) bad.push((e.id || e.className || e.tagName) + ' @' + Math.round(x) + ',' + Math.round(y) + ' under ' + (top ? top.id || top.className || top.tagName : 'nothing')); else if (r.height < 38 && !/checkbox|range/.test(e.type || '') && e.tagName !== 'SELECT') bad.push((e.id || e.className) + ' only ' + Math.round(r.height) + 'px tall'); }
  return { n: els.length, bad }; };
(async () => {
  let { b, pg, errs, db, dlg } = await H.open();
  const E = (f, a) => pg.evaluate(f, a);
  const st = () => E(() => { const n = document.getElementById('crw-next'), sh = document.getElementById('sheet').getBoundingClientRect(); return { scr: document.querySelector('.screen.active').dataset.screen, step: +(document.querySelector('.crw-step:not([hidden])') || { dataset: {} }).dataset.step, name: document.getElementById('crw-stepname').textContent, tiles: document.querySelectorAll('.crw-step:not([hidden])').length, next: n.hidden ? null : n.textContent, ready: n.classList.contains('ready'), nextBg: getComputedStyle(n).backgroundColor, sheetTop: Math.round(sh.top), sheetH: Math.round(sh.height), vh: innerHeight }; });
  const next = async () => { await E(() => document.getElementById('crw-next').click()); await pg.waitForTimeout(650); };
  const audit = async (label) => { const a = await E(TILE_AUDIT); check('every control on the ' + label + ' tile can be tapped', a.bad.length === 0 && a.n >= 3, a);
    const sc = await E(() => { const bd = document.getElementById('sh-body'); return { over: bd.scrollHeight - bd.clientHeight, step: (document.querySelector('.crw-step:not([hidden])') || { dataset: {} }).dataset.step }; }); check('the ' + label + ' tile fits the screen: nothing to scroll', sc.over <= 1, sc); };
  const pick = async (btn, q) => { await pg.tap(btn); await pg.waitForTimeout(500); await pg.keyboard.type(q); await pg.waitForFunction(() => document.querySelectorAll('#sr-res .sr-row').length > 0, null, { timeout: 6000 }).catch(() => {}); };
  const shot = (n) => pg.screenshot({ path: path.join(SHOTS, n + '.png') });

  /* ---------- opening ---------- */
  await pg.evaluate(() => UI2.setState('open')); await pg.waitForTimeout(500); await pg.tap('[data-screen=home] [data-go=create]'); await pg.waitForTimeout(900);
  const s1 = await st();
  check('CREATE RIDE takes the whole screen', s1.scr === 'create' && s1.sheetTop === 0 && s1.sheetH === s1.vh, s1);
  check('one tile at a time, 1 of 7, and the Next button is there but dim (not green) while the tile is empty', s1.tiles === 1 && s1.step === 1 && s1.name === '1 OF 7 · NAME' && s1.next === 'Next' && !s1.ready && s1.nextBg !== 'rgb(182, 214, 74)', s1);
  const foot = await E(() => { const f = document.getElementById('cw-foot').getBoundingClientRect(), n = document.getElementById('crw-next').getBoundingClientRect(); return { inSheet: document.getElementById('cw-foot').parentElement.id, bottom: Math.round(n.bottom), vh: innerHeight, h: Math.round(n.height) }; });
  check('the button is fixed at the bottom of the sheet (no scrolling to reach it) and thumb-sized', foot.inSheet === 'sheet' && foot.bottom <= foot.vh && foot.bottom > foot.vh - 40 && foot.h >= 52, foot);
  await audit('name');
  await next(); await pg.waitForTimeout(200);
  check('tapping the dim button does not move on; it says what is missing', (await st()).step === 1 && /name/i.test(await E(() => document.getElementById('toast').textContent)), await E(() => document.getElementById('toast').textContent));
  await shot('create-1-name');

  /* ---------- 1 name: typing happens at the top of the screen, clear of the keyboard ---------- */
  await pg.tap('#cr-name'); await pg.waitForTimeout(400);
  const ty = await E(() => { const r = document.getElementById('sheet').getBoundingClientRect(), n = document.getElementById('crw-next').getBoundingClientRect(); return { typing: document.body.classList.contains('u2-typing'), top: Math.round(r.top), bottom: Math.round(r.bottom), nextBottom: Math.round(n.bottom), vh: innerHeight, focus: document.activeElement.id }; });
  check('while typing, the sheet moves to the top (a phone keyboard covers the bottom ~45%) with the field and the button in view', ty.typing && ty.focus === 'cr-name' && ty.top < 80 && ty.nextBottom <= ty.vh * 0.6, ty);
  await pg.keyboard.type('Kanto Boys Run'); await pg.waitForTimeout(250);
  const s1b = await st(); check('with a name typed the button turns the signature green', s1b.ready && s1b.nextBg === 'rgb(182, 214, 74)', s1b.nextBg);
  await shot('create-1-typing');
  await pg.keyboard.press('Enter'); await pg.waitForTimeout(700);
  const s2 = await st(), back = await E(() => ({ typing: document.body.classList.contains('u2-typing'), top: Math.round(document.getElementById('sheet').getBoundingClientRect().top), vh: innerHeight }));
  check('Enter (or the button) moves to tile 2 · START, and the setup is full screen again', s2.step === 2 && s2.name === '2 OF 7 · START' && !s2.ready && !back.typing && back.top === 0, { s2, back });
  await audit('start');

  /* ---------- 2 start: the same search panel as the magnifier ---------- */
  await pick('#cr-meet-pick', 'Otay Ranch');
  const pk = await E(() => { const p = document.getElementById('sr-pan').getBoundingClientRect(); return { open: !document.getElementById('sr-pan').hidden, top: Math.round(p.top), title: document.getElementById('sr-pickh').textContent, focus: document.activeElement.id, rows: Array.from(document.querySelectorAll('#sr-res .sr-row')).map((r) => r.querySelector('b').textContent + '|' + r.querySelector('button').textContent + '|' + (r.querySelector('em') || {}).textContent), layers: !!Array.from(document.querySelectorAll('#sr-pan .sr-chips button')).find((x) => x.dataset.k === 'layers' && x.offsetParent) }; });
  check('the meeting spot is picked in the map-search panel at the top of the screen: results as you type, nearest first, with distance', pk.open && pk.top < 20 && pk.title === 'MEETING SPOT' && pk.focus === 'sr-q' && pk.rows.length === 2 && /^Otay Ranch Town Center\|USE\|.*MI/.test(pk.rows[0]) && !pk.layers, pk);
  await shot('create-2-search');
  await pg.tap('#sr-res .sr-row'); await pg.waitForTimeout(1300);
  const s2b = await st(), m2 = await E(() => ({ panel: !document.getElementById('sr-pan').hidden, txt: document.getElementById('cr-meet-txt').textContent, pins: Array.from(document.querySelectorAll('#map .cw-mk')).map((e) => e.className.replace('cw-mk ', '') + ':' + e.textContent), pinY: (() => { const e = document.querySelector('#map .cw-mk'); return e ? Math.round(e.getBoundingClientRect().bottom) : null; })(), sheetTop: Math.round(document.getElementById('sheet').getBoundingClientRect().top), target: !!__V.S.target }));
  check('tapping a result sets the meeting spot (no directions started), closes the panel, and the button turns green', !m2.panel && /^Otay Ranch Town Center/.test(m2.txt) && s2b.ready && !m2.target, { m2, ready: s2b.ready });
  check('the place is pinned on the map (seen with the summary’s route)', m2.pins.length === 1 && /^cw-mk-s/.test(m2.pins[0]), m2);
  await shot('create-2-picked');

  /* ---------- 3 pit stops (optional) ---------- */
  await next(); const s3 = await st();
  check('tile 3 · PIT STOPS is optional: the button is green and says Skip', s3.step === 3 && s3.next === 'Skip' && s3.ready, s3);
  await audit('pit stops');
  await pg.tap('#cr-add-stop'); await pg.waitForTimeout(500);
  check('adding a stop opens the same panel, with GAS and POI for places nearby', await E(() => document.getElementById('sr-pickh').textContent === 'ADD A STOP' && ['gas', 'poi', 'custom'].every((k) => { const x = document.querySelector('#sr-pan .sr-chips [data-k=' + k + ']'); return x && x.offsetParent; })));
  await pg.keyboard.type('Balboa'); await pg.waitForFunction(() => document.querySelectorAll('#sr-res .sr-row').length > 0, null, { timeout: 6000 }).catch(() => {}); await pg.tap('#sr-res .sr-row'); await pg.waitForTimeout(1500);
  const s3b = await st(), stops = await E(() => Array.from(document.querySelectorAll('#cr-stops .cw-stop b')).map((x) => x.textContent));
  check('the stop is listed, and the button now says Next', stops.join() === 'Balboa Park' && s3b.next === 'Next' && s3b.ready, { stops, s3b });

  /* ---------- 4 end ---------- */
  await next(); const s4 = await st(); check('tile 4 · END starts dim', s4.step === 4 && !s4.ready, s4); await audit('end');
  await pg.tap('#cr-end-open'); await pg.waitForTimeout(300); const later = await st();
  await pg.tap('#cr-end-open'); await pg.waitForTimeout(300);
  await pg.tap('#cr-end-same'); await pg.waitForTimeout(600); const same = await E(() => document.getElementById('cr-end-txt').textContent);
  check('DECIDE LATER or BACK AT THE START each complete the tile', later.ready && /^Otay Ranch Town Center/.test(same) && (await st()).ready, { later: later.ready, same });
  await pick('#cr-end-pick', 'Coronado'); await pg.tap('#sr-res .sr-row'); await pg.waitForTimeout(2500);
  const m4 = await E(() => { const m = __V.S.map.map, s = m.getSource('cw-route'), sh = document.getElementById('sheet').getBoundingClientRect().top; const pins = Array.from(document.querySelectorAll('#map .cw-mk')).map((e) => { const r = e.getBoundingClientRect(); return { k: (e.className.match(/cw-mk-(\w)/) || [])[1], x: Math.round(r.left + r.width / 2), y: Math.round(r.bottom) }; }); return { pins, sheetTop: Math.round(sh), line: s && s._data && s._data.geometry ? s._data.geometry.coordinates.length : 0, lineW: m.getPaintProperty('cw-route', 'line-width'), pad: m.getPadding() }; });
  check('with start, stop and end picked the map has all three pins and the road route between them', m4.pins.length === 3 && m4.pins.map((p) => p.k).join() === 's,p,e' && m4.line > 10, m4);
  await shot('create-4-route');

  /* ---------- 5 when ---------- */
  await next(); const s5 = await st(); check('tile 5 · WHEN: RIDE NOW is filled in, so the button is green', s5.step === 5 && s5.ready, s5); await audit('when');
  await pg.tap('[data-when=later]'); await pg.waitForTimeout(300);
  await E(() => { const d = new Date(Date.now() - 86400e3), p = (n) => String(n).padStart(2, '0'); const el = document.getElementById('cr-date'); el.value = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); el.dispatchEvent(new Event('input', { bubbles: true })); }); await pg.waitForTimeout(200);
  const past = await st(), pastMsg = await E(() => document.getElementById('crw-when-msg').textContent);
  check('a scheduled time in the past dims the button and says why', !past.ready && /future/.test(pastMsg), pastMsg);
  await E(() => { const d = new Date(Date.now() + 2 * 86400e3), p = (n) => String(n).padStart(2, '0'); const set = (id, v) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); }; set('cr-date', d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate())); set('cr-checkin', '10:00'); set('cr-time', '09:00'); }); await pg.waitForTimeout(200);
  const order = await st(), orderMsg = await E(() => document.getElementById('crw-when-msg').textContent);
  await E(() => { const el = document.getElementById('cr-checkin'); el.value = '08:30'; el.dispatchEvent(new Event('input', { bubbles: true })); }); await pg.waitForTimeout(200);
  check('meet-up after roll-out is caught too; a valid schedule turns it green again', !order.ready && /before roll out/.test(orderMsg) && (await st()).ready, orderMsg);

  /* ---------- 6 teams & details (optional) ---------- */
  await next(); const s6 = await st(); check('tile 6 · TEAMS & DETAILS is optional: green, says Review ride', s6.step === 6 && s6.ready && s6.next === 'Review ride', s6);
  const t6 = await E(() => { const t = document.querySelector('.crw-step[data-step="6"]'); return { sim: !!t.querySelector('#cr-sim, .crw-simrow, .crw-sim, #cr-sim-go'), anySim: !!document.getElementById('cr-sim'), bare: Array.from(t.querySelectorAll('label')).filter((l) => !l.closest('#crw-more')).length }; });
  check('nothing about simulation is on the details tile, and no simulation switch exists (a stray touch there turned the ride into a simulation that never saved)', !t6.sim && !t6.anySim && t6.bare === 0, t6);
  await pg.tap('#crw-more-open'); await pg.waitForTimeout(800);
  const d6 = await E(() => { const b = document.getElementById('sh-body').getBoundingClientRect(), f = document.getElementById('cw-foot').getBoundingClientRect(), r = document.getElementById('cr-radius').getBoundingClientRect(), o = document.getElementById('crw-more-open').getBoundingClientRect(), bar = document.querySelector('.cw-top').getBoundingClientRect(); return { open: !document.getElementById('crw-more').hidden, btn: Math.round(o.top - bar.bottom), radius: [Math.round(r.top), Math.round(r.bottom)], body: Math.round(b.top), foot: Math.round(f.top), step: +document.querySelector('.crw-step:not([hidden])').dataset.step }; });
  check('a real tap on "Radius, notes, public ride" opens the options in view, right under the button (they used to open out of sight below Next)', d6.open && d6.step === 6 && d6.btn >= 0 && d6.btn <= 16 && d6.radius[0] > d6.body && d6.radius[1] < d6.foot, d6);
  await shot('create-6-details');
  await E(() => document.getElementById('crw-team-open').click()); await pg.waitForTimeout(300); await audit('teams and details (opened)');

  /* ---------- 7 summary: the route on the real map; save ---------- */
  await next(); await pg.waitForTimeout(1800);
  const sum = await E(() => { const m = __V.S.map.map, s = m.getSource('cw-route'), sv = document.getElementById('btn-create'), q = (i) => document.getElementById(i); return { title: q('crw-sum-title').textContent, dist: q('crw-sum-dist').textContent, when: q('crw-sum-when').textContent, route: Array.from(document.querySelectorAll('#crw-sum-route button span')).map((x) => x.textContent.trim()), line: s && s._data && s._data.geometry ? s._data.geometry.coordinates.length : 0, pins: document.querySelectorAll('#map .cw-mk').length, canvas: !!document.querySelector('#map canvas'), fake: !!document.getElementById('crw-map'), save: sv.hidden ? null : sv.textContent, saveBg: getComputedStyle(sv).backgroundColor, next: q('crw-next').hidden }; });
  check('tile 7 · SUMMARY lists name, distance and time, schedule, start, stop and end', sum.title === 'Kanto Boys Run' && /^10\.4 MI · 16 MIN$/.test(sum.dist) && /Meet 8:30 AM · Roll 9:00 AM/.test(sum.when) && sum.route.length === 3 && /^Otay Ranch Town Center/.test(sum.route[0]) && /Balboa Park/.test(sum.route[1]) && /^Coronado Beach/.test(sum.route[2]), sum);
  check('the route is worked out on the real map (pins and road line), for the distance and time', sum.line > 10 && sum.pins === 3 && sum.canvas && !sum.fake, { line: sum.line, pins: sum.pins });
  check('the button is now a green Save ride', sum.save === 'Save ride' && sum.saveBg === 'rgb(182, 214, 74)' && sum.next, sum.save);
  const pr = await E(() => { const p = document.getElementById('crw-practice'), g = document.getElementById('cr-sim-go'); return { shown: !!p && !p.hidden, tag: g && g.tagName, inLabel: !!(g && g.closest('label')), txt: g && g.textContent, onTile: +p.closest('.crw-step').dataset.step }; });
  check('a practice run is its own outlined button at the end of the summary, not a switch', pr.shown && pr.tag === 'BUTTON' && !pr.inLabel && /PRACTICE RUN/.test(pr.txt) && pr.onTile === 7, pr);
  dlg.accept = false; dlg.seen.length = 0; await pg.tap('#cr-sim-go'); await pg.waitForTimeout(600);
  const pr2 = await E(() => ({ sim: !!__V.S.sim, scr: document.querySelector('.screen.active').dataset.screen, save: document.getElementById('btn-create').textContent }));
  check('START PRACTICE RUN asks first and says the ride will not be saved; saying no changes nothing', dlg.seen.length === 1 && /NOT be saved/.test(dlg.seen[0]) && !pr2.sim && pr2.scr === 'create' && pr2.save === 'Save ride' && db.rides.length === 0, { asked: dlg.seen, pr2 });
  dlg.accept = true;
  await audit('summary'); await shot('create-7-summary');
  await E(() => document.querySelector('#crw-sum-route [data-to="4"]').click()); await pg.waitForTimeout(400); const jump = (await st()).step;
  for (let i = 0; i < 3; i++) await next(); await pg.waitForTimeout(1200);
  check('tapping a line of the summary opens that tile to change it', jump === 4 && (await st()).step === 7);
  // followers are told about a new ride unless the host switches it off (here: off, so the ride says so)
  const tell = await E(() => { const t = document.getElementById('cr-tell'); const was = t.checked; t.checked = false; return was; });
  await pg.tap('#btn-create'); await pg.waitForFunction(() => !document.getElementById('crw-lobby').hidden, null, { timeout: 8000 }).catch(() => {}); await pg.waitForTimeout(800);
  check('TELL RIDERS WHO FOLLOW ME is on by default, and switching it off is saved with the ride', tell === true && db.rides[0] && db.rides[0].tell_followers === false, { tell, sent: db.rides[0] && db.rides[0].tell_followers });
  const r = db.rides[0] || {}, after = await E(() => ({ practice: !document.getElementById('crw-practice').hidden, sim: !!__V.S.sim, err: document.getElementById('cr-err').textContent, title: document.getElementById('crw-sum-title').textContent, share: !document.getElementById('crw-share').hidden, lobby: !document.getElementById('crw-lobby').hidden, save: !document.getElementById('btn-create').hidden, ride: __V.S.ride && __V.S.ride.name }));
  check('Save ride sends the ride to the backend with everything entered', db.rides.length === 1 && r.name === 'Kanto Boys Run' && /^Otay Ranch Town Center/.test(r.meeting_label) && Math.abs(r.meeting_lat - 32.6235) < 1e-4 && r.route_stops.length === 1 && r.route_stops[0].label === 'Balboa Park' && r.route_stops[0].lat != null && /^Coronado Beach/.test(r.end_label) && r.end_lat != null && !!r.scheduled_at && !!r.checkin_at && r.reminder_min === 60 && r.status === 'scheduled' && r.code.length === 6, { name: r.name, meet: r.meeting_label, stops: r.route_stops, end: r.end_label, when: r.scheduled_at });
  check('after saving, the summary keeps the ride’s details, offers sharing, and the button opens the lobby', !after.err && after.title === 'Kanto Boys Run' && after.share && after.lobby && !after.save && after.ride === 'Kanto Boys Run' && !after.practice && !after.sim, after);
  await shot('create-7-saved');
  await pg.tap('#crw-lobby'); await pg.waitForTimeout(1500);
  check('Open ride lobby goes to the lobby and the wizard’s pins and line leave the map', await E(() => document.querySelector('.screen.active').dataset.screen === 'lobby' && document.querySelectorAll('#map .cw-mk').length === 0 && !(__V.S.map.map.getSource('cw-route')._data.geometry)));

  /* ---------- a save that fails says so and can be retried ---------- */
  await E(() => { __V.S.ride = null; __V.S.members.clear(); __V.go('create'); }); await pg.waitForTimeout(700);
  await pg.tap('#cr-name'); await pg.keyboard.type('Second'); await next(); await pg.tap('#cr-usegps'); await pg.waitForTimeout(1500);
  const gps = await E(() => document.getElementById('cr-meet-txt').textContent); await next(); await next(); await pg.tap('#cr-end-open'); await next(); await next(); await next(); await pg.waitForTimeout(600);
  check('USE MY LOCATION sets the meeting spot from the phone’s position, named by its street', /Birch Road|My location/.test(gps), gps);
  await pg.context().route('**/rest/v1/rides**', (rt) => (rt.request().method() === 'POST' ? rt.abort() : rt.fallback()));
  await pg.tap('#btn-create'); await pg.waitForTimeout(2500);
  const fail = await E(() => ({ err: document.getElementById('cr-err').textContent, btn: document.getElementById('btn-create').textContent, disabled: document.getElementById('btn-create').disabled, step: +document.querySelector('.crw-step:not([hidden])').dataset.step }));
  check('if the save cannot reach the server the rider is told the ride is NOT saved, and the button is ready to try again', /not saved|Couldn’t save/i.test(fail.err) && fail.btn === 'Save ride' && !fail.disabled && fail.step === 7, fail);

  /* ---------- auto-save: a setup not saved is kept, and waits in MY RIDES as CONTINUE RIDE SETUP ---------- */
  const keptOne = await E(() => JSON.parse(localStorage.getItem('rideDrafts') || '[]'));
  check('the ride saved for real is not kept as a setup; the one that could not be saved is (auto-save as it was filled in)', keptOne.length === 1 && keptOne[0].name === 'Second' && keptOne[0].meet && keptOne[0].endOpen === true, keptOne.map((d) => d.name));
  await pg.tap('#crw-close'); await pg.waitForTimeout(500);
  const cl = await E(() => ({ scr: document.querySelector('.screen.active').dataset.screen, toast: document.getElementById('toast').textContent }));
  check('closing the setup without saving keeps it and says where it is', cl.scr === 'home' && /saved\. Continue it from MY RIDES/.test(cl.toast), cl);
  await E(() => __V.go('rides')); await pg.waitForTimeout(900);
  const mr = await E(() => { const d = document.querySelector('#rides-list .ride-draft'), t = d && d.querySelector('.ride-tag'); return d && { tag: t.textContent, color: getComputedStyle(t).color, name: d.querySelector('b').textContent, first: document.querySelector('#rides-list > *') === d, del: !!d.querySelector('.ride-del') }; });
  check('MY RIDES lists it first, labelled CONTINUE RIDE SETUP in red, with a delete button', mr && mr.tag === 'CONTINUE RIDE SETUP' && mr.color === 'rgb(255, 59, 48)' && mr.name === 'Second' && mr.first && mr.del, mr);
  await pg.tap('#rides-list .ride-draft .ride-item'); await pg.waitForTimeout(900);
  const rs = await E(() => ({ scr: document.querySelector('.screen.active').dataset.screen, name: document.getElementById('cr-name').value, meet: document.getElementById('cr-meet-txt').textContent, step: +document.querySelector('.crw-step:not([hidden])').dataset.step }));
  check('tapping it opens the setup where it was left, with everything filled in', rs.scr === 'create' && rs.name === 'Second' && /Birch Road|My location/.test(rs.meet) && rs.step === 7, rs);
  await pg.tap('#crw-close'); await pg.waitForTimeout(500);
  check('…and it is still one setup, not a copy', (await E(() => JSON.parse(localStorage.getItem('rideDrafts') || '[]').length)) === 1);
  await E(() => __V.go('rides')); await pg.waitForTimeout(900);
  dlg.accept = true; dlg.seen.length = 0; await pg.tap('#rides-list .ride-draft .ride-del'); await pg.waitForTimeout(500);
  check('delete asks first, then removes it', dlg.seen.length === 1 && /Delete this ride setup/.test(dlg.seen[0]) && !(await E(() => !!document.querySelector('#rides-list .ride-draft'))) && (await E(() => JSON.parse(localStorage.getItem('rideDrafts') || '[]').length)) === 0, dlg.seen);
  // a setup is kept when the app goes to the background, too
  await E(() => __V.go('create')); await pg.waitForTimeout(600); await pg.tap('#cr-name'); await pg.keyboard.type('Locked'); await pg.waitForTimeout(100);
  await E(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true }); });
  check('a setup is kept at once when the phone locks or the app is closed', (await E(() => JSON.parse(localStorage.getItem('rideDrafts') || '[]').map((d) => d.name))).includes('Locked'));

  /* ---------- MY RIDES: past rides can be deleted (from this rider's list only) ---------- */
  const hid = [];
  await pg.context().route('**/rest/v1/ride_members**', (rt) => { const q = rt.request();
    if (q.method() === 'GET' && /rides%28|rides\(/.test(q.url())) return rt.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ role: 'host', hidden_at: null, rides: { id: 'r-past', name: 'Old Run', status: 'ended', code: 'OLD111', created_at: '2026-11-01' } }, { role: 'rider', hidden_at: null, rides: { id: 'r-next', name: 'Next Run', status: 'scheduled', code: 'NXT111', created_at: '2026-11-20' } }]) });
    if (q.method() === 'PATCH') { hid.push({ url: q.url(), body: q.postData() }); return rt.fulfill({ status: 204, body: '' }); }
    return rt.fallback(); });
  await E(() => { localStorage.setItem('soloRides', JSON.stringify([{ id: 5, at: new Date().toISOString(), meters: 8000, secs: 900, topMps: 20, avgMps: 9, track: [] }])); __V.go('rides'); }); await pg.waitForTimeout(1200);
  const rows = await E(() => [...document.querySelectorAll('#rides-list .ride-row')].map((r) => (r.querySelector('b') || {}).textContent + ':' + !!r.querySelector('.ride-del')));
  check('past (ended) rides and solo rides have a delete button; upcoming rides do not', rows.includes('Old Run:true') && rows.includes('Next Run:false') && rows.some((r) => /:true$/.test(r) && !/Old Run|Locked/.test(r)), rows);
  dlg.seen.length = 0; await E(() => [...document.querySelectorAll('#rides-list .ride-row')].find((r) => /Old Run/.test(r.textContent)).querySelector('.ride-del').click()); await pg.waitForTimeout(800);
  check('deleting a past ride asks, says the other riders keep it, and hides it only from this rider (their own membership row)', dlg.seen.length === 1 && /Other riders keep it/.test(dlg.seen[0]) && hid.length === 1 && /ride_id=eq\.r-past/.test(hid[0].url) && /user_id=eq\./.test(hid[0].url) && /hidden_at/.test(hid[0].body) && !(await E(() => /Old Run/.test(document.getElementById('rides-list').textContent))), { asked: dlg.seen, hid });
  dlg.seen.length = 0; await E(() => [...document.querySelectorAll('#rides-list .ride-row')].find((r) => /SOLO/.test(r.textContent)).querySelector('.ride-del').click()); await pg.waitForTimeout(500);
  check('deleting a solo ride removes it from the phone', dlg.seen.length === 1 && (await E(() => JSON.parse(localStorage.getItem('soloRides') || '[]').length)) === 0);
  check('no page errors (create)', errs.length === 0, errs); await b.close();

  /* ================= navigation layout (simulated ride, amber look, as in the owner's screenshots) ================= */
  ({ b, pg, errs, db, dlg } = await H.open());
  await pg.evaluate(() => { __V.setHudTheme('amber', true); __V.simStart({ name: 'Kanto Boys Run', meet: [32.6401, -116.9716], meetLabel: 'South Bay Expressway', stops: [], end: [32.6235, -116.9665], endLabel: 'Otay Ranch Town Center', role: 'leader', radius_ft: 300, checkin_radius_ft: 300 }); });
  await pg.waitForSelector('#ln-force, #ln-ready', { timeout: 30000, state: 'attached' }); await pg.evaluate(() => (document.querySelector('#ln-force') || document.querySelector('#ln-ready')).click());
  await pg.waitForSelector('#ln-knob', { timeout: 10000, state: 'attached' });
  await pg.evaluate(() => { const k = document.querySelector('#ln-knob'), w = document.querySelector('#ln-slide').clientWidth, o = { bubbles: true, pointerId: 1, isPrimary: true }; k.dispatchEvent(new PointerEvent('pointerdown', Object.assign({ clientX: 10 }, o))); k.dispatchEvent(new PointerEvent('pointermove', Object.assign({ clientX: 10 + w }, o))); k.dispatchEvent(new PointerEvent('pointerup', Object.assign({ clientX: 10 + w }, o))); });
  await pg.waitForFunction(() => __V.S.ride && __V.S.ride.status === 'live' && !document.getElementById('sr-nav').hidden && window.Search.eta, null, { timeout: 40000 });
  await pg.waitForFunction(() => !document.getElementById('sr-sum').hidden, null, { timeout: 9000 }).catch(() => {}); await pg.waitForTimeout(300);
  const tc = await pg.evaluate(() => { const q = (i) => document.getElementById(i); return { shown: !q('sr-sum').hidden, kick: q('sm-kick').textContent, name: q('sm-name').textContent, time: q('sm-time').textContent, dist: q('sm-dist').textContent, ride: q('sm-ride').innerText.replace(/\s+/g, ' '), go: q('sm-start').textContent, cancel: !q('sm-cancel').hidden, target: !!__V.S.target }; });
  check('at roll-out the RIDE TRIP summary comes up (ride name, distance, time, start and finish); in a practice run the directions are already running, so it has one GO button', tc.shown && tc.kick === 'RIDE TRIP' && tc.name === 'Kanto Boys Run' && /MIN/.test(tc.time) && /MI/.test(tc.dist) && /South Bay Expressway/.test(tc.ride) && /Otay Ranch Town Center/.test(tc.ride) && tc.go === 'GO' && !tc.cancel && tc.target, tc);
  await pg.tap('#sm-start'); await pg.waitForTimeout(1500);
  const nv = await pg.evaluate(() => { const q = (s) => document.querySelector(s), r = (s) => { const e = q(s); if (!e || e.hidden) return null; const x = e.getBoundingClientRect(); return [Math.round(x.left), Math.round(x.top), Math.round(x.width), Math.round(x.height)]; }, m = __V.S.map.map;
    const ev = (ex, z) => { if (typeof ex === 'number') return ex; const base = ex[1][1] || 1, st = ex.slice(3); for (let i = 0; i < st.length - 2; i += 2) { if (z <= st[i]) return st[i + 1]; if (z < st[i + 2]) { const t = base === 1 ? (z - st[i]) / (st[i + 2] - st[i]) : (Math.pow(base, z - st[i]) - 1) / (Math.pow(base, st[i + 2] - st[i]) - 1); return st[i + 1] + t * (st[i + 3] - st[i + 1]); } } return st[st.length - 1]; };
    const W = (id) => [12, 14, 16, 18].map((z) => +ev(m.getPaintProperty(id, 'line-width'), z).toFixed(1));
    return { nav: r('#sr-nav'), stop: r('#sr-stop'), stopR: getComputedStyle(q('#sr-stop')).borderRadius, stopTxt: q('#sr-stop').textContent, sos: r('#u2-sosw'), sim: r('#sim-bar'), prof: r('.u2-prof'), search: r('#sr-btn'), trip: !!q('#sr-trip'), oldEta: !!q('#sr-eta'), title: q('#u2-t').textContent, sub: q('#u2-s').textContent, tFont: getComputedStyle(q('#u2-t')).fontFamily, fits: q('#u2-t').scrollWidth <= q('#u2-t').clientWidth + 1 && q('#u2-s').scrollWidth <= q('#u2-s').clientWidth + 1,
      route: W('route-line'), casing: W('route-casing'), hwy: W('road-highway'), major: W('road-major'), rc: m.getPaintProperty('route-line', 'line-color'), hc: m.getPaintProperty('road-highway', 'line-color'), gps: Overwatch.gps.state, chip: (q('#ow-chip') || {}).hidden }; });
  check('STOP is a round ✕ in the top right corner inside the green banner (the red STOP NAVIGATING bar is gone)', nv.stop && nv.stop[2] === nv.stop[3] && nv.stopR === '50%' && nv.stopTxt === '✕' && nv.stop[0] + nv.stop[2] <= nv.nav[0] + nv.nav[2] && nv.stop[0] > nv.nav[0] + nv.nav[2] - 70 && nv.stop[1] >= nv.nav[1] && nv.stop[1] < nv.nav[1] + 24 && !nv.trip, { nav: nv.nav, stop: nv.stop });
  check('time left shows where the ride name was, in the same lettering, with distance and arrival time under it; the old pill is gone', /^\d+ MIN$/.test(nv.title) && /Doto/.test(nv.tFont) && /^[\d.]+ (MI|FT) · \d+:\d\d (AM|PM)$/.test(nv.sub) && nv.fits && !nv.oldEta, { title: nv.title, sub: nv.sub });
  check('the route is the widest line on the map at every zoom (wider than the highway), with a casing, in a colour unlike the roads', nv.route.every((w, i) => w >= nv.hwy[i] + 3 && w > nv.major[i]) && nv.casing.every((w, i) => w > nv.route[i]) && nv.rc === '#ffffff' && nv.rc !== nv.hc, { route: nv.route, highway: nv.hwy, colour: nv.rc });
  const gr = await pg.evaluate(() => { const m = __V.S.map.map, ids = m.getStyle().layers.map((l) => l.id), i = (x) => ids.indexOf(x), mid = (f) => { const c = f.geometry.type === 'Polygon' ? f.geometry.coordinates[0] : f.geometry.coordinates; return [c.reduce((a, p) => a + p[0], 0) / c.length, c.reduce((a, p) => a + p[1], 0) / c.length]; };
    const ring = m.getSource('circles')._data.features[0], disc = m.getSource('u2-rose')._data.features.find((f) => f.properties.k === 'disc'), a = ring && mid(ring), d = disc && mid(disc);
    return { disc: i('u2-rose-disc'), edge: i('u2-rose-edge'), ring: i('circles-line'), lab: i('u2-rose-lab'), b3: i('buildings-3d'), road: ids.findIndex((x) => /^road-/.test(x)), route: i('route-line'), apart: a && d ? Math.round(Math.hypot((a[0] - d[0]) * 93000, (a[1] - d[1]) * 111000)) : null, line: getComputedStyle(document.querySelector('#map .rider-mark:not(.meet-mark)'), '::after').content }; });
  check('the radius is painted on the ground: under the 3D buildings and under the roads (drawn over them, it looked like a disc hovering above the map)', [gr.disc, gr.edge, gr.ring, gr.lab].every((x) => x >= 0 && x < gr.b3 && x < gr.road) && gr.route > gr.road, gr);
  check('the compass dial and the radius ring share one centre while riding (the dial used to trail behind like a second disc)', gr.apart !== null && gr.apart <= 1, gr.apart);
  check('riders have no line attached to them', gr.line === 'none', gr.line);
  const ov = (a, c) => a && c && a[0] < c[0] + c[2] && c[0] < a[0] + a[2] && a[1] < c[1] + c[3] && c[1] < a[1] + a[3];
  check('the simulation controls sit below the banner between the search and profile buttons, covering neither', nv.sim && nv.search && nv.sim[1] >= nv.nav[1] + nv.nav[3] && !ov(nv.sim, nv.prof) && !ov(nv.sim, nv.search), { sim: nv.sim, search: nv.search, prof: nv.prof });
  await pg.waitForTimeout(16000);
  check('a simulation never raises a GPS LOST alarm (the phone is not really moving)', await pg.evaluate(() => Overwatch.gps.state !== 'lost' && !document.body.classList.contains('ow-est')));
  await pg.screenshot({ path: path.join(SHOTS, 'nav-banner.png') });
  for (const s of ['#sr-stop', '#u2-sosw', '#sr-btn', '#gc-btn', '#sim-bar [data-sim=rollcall]', '#rl-ov', '#rl-rc']) { const t = await H.tappable(pg, s); if (!t.ok) check(s + ' can be tapped while navigating', false, t); }
  await pg.tap('#sr-stop'); await pg.waitForTimeout(1200);
  const stopd = await pg.evaluate(() => ({ nav: !document.getElementById('sr-nav').hidden, target: !!__V.S.target, title: document.getElementById('u2-t').textContent, eta: document.getElementById('u2-t').classList.contains('eta'), simTop: Math.round(document.getElementById('sim-bar').getBoundingClientRect().top), srTop: Math.round(document.getElementById('sr-btn').getBoundingClientRect().top) }));
  check('tapping ✕ stops navigating: banner gone, and the ride name is back in the header', !stopd.nav && !stopd.target && stopd.title === 'KANTO BOYS RUN' && !stopd.eta, stopd);
  check('no page errors (navigation)', errs.length === 0, errs); await b.close();

  /* ================= the app fits the screen you can see ================= */
  ({ b, pg, errs, db, dlg } = await H.open());
  const fitInfo = () => pg.evaluate(() => { const r = (s) => { const e = document.querySelector(s); if (!e || e.hidden) return null; const x = e.getBoundingClientRect(); return [Math.round(x.top), Math.round(x.bottom)]; }, bd = document.body.getBoundingClientRect(), de = document.documentElement; return { fit: de.classList.contains('u2-fit'), appH: getComputedStyle(de).getPropertyValue('--app-h').trim(), body: [Math.round(bd.top), Math.round(bd.height)], pos: getComputedStyle(document.body).position, holds: getComputedStyle(document.body).transform !== 'none', scrolls: de.scrollHeight > de.clientHeight + 1, sheet: r('#sheet'), map: r('#mapwrap'), next: r('#crw-next'), uvh: UI2.vh(), win: innerHeight }; });
  const f0 = await fitInfo();
  check('the app is one box exactly as tall as the visible screen, anchored at the top; the page itself cannot scroll', f0.fit && f0.appH === '664px' && f0.body[0] === 0 && f0.body[1] === 664 && f0.pos === 'absolute' && !f0.scrolls && f0.sheet[1] === 664 && f0.map[0] === 0 && f0.map[1] === 664, f0);
  check('every "fixed" piece is placed inside that box, not against the browser window (so a browser that mis-places fixed layers after the keyboard cannot move them)', f0.holds, f0.pos);
  await pg.evaluate(() => UI2.setState('open')); await pg.waitForTimeout(500); await pg.tap('[data-screen=home] [data-go=create]'); await pg.waitForTimeout(900);
  await pg.tap('#cr-name'); await pg.waitForTimeout(400); await pg.keyboard.type('Fit');
  // what an iPhone browser does after the keyboard: it claims the tall screen (toolbars tucked away) while its toolbars are showing
  await pg.setViewportSize({ width: 390, height: 778 }); await pg.waitForTimeout(500);
  const f1 = await fitInfo();
  await pg.keyboard.press('Enter'); await pg.waitForTimeout(2200);
  const f2 = await fitInfo(), nextOk = await H.tappable(pg, '#crw-next');
  check('while typing, and after the keyboard closes, a browser that suddenly claims a taller screen is not believed: the sheet and the Next button stay where they were', f1.appH === '664px' && f2.win === 778 && f2.appH === '664px' && f2.body[1] === 664 && f2.sheet[1] === 664 && f2.sheet[0] === 0 && f2.next[1] <= 664 && nextOk.ok && f2.uvh === 664, { typing: f1.appH, after: f2, nextOk });
  await pg.setViewportSize({ width: 390, height: 620 }); await pg.waitForTimeout(700);
  const f3 = await fitInfo();
  check('a shorter screen is always believed (the app shrinks so nothing is cut off)', f3.appH === '620px' && f3.sheet[1] === 620 && f3.next[1] <= 620, f3);
  await pg.setViewportSize({ width: 664, height: 390 }); await pg.waitForTimeout(700); const f4 = await fitInfo();
  await pg.setViewportSize({ width: 390, height: 664 }); await pg.waitForTimeout(700); const f5 = await fitInfo();
  check('turning the phone measures afresh', f4.appH === '390px' && f5.appH === '664px' && f5.sheet[1] === 664, { turned: f4.appH, back: f5.appH });
  check('no page errors (fit)', errs.length === 0, errs); await b.close();

  /* ================= the crash-detection offer no longer covers the buttons ================= */
  ({ b, pg, errs, db } = await H.open());
  await pg.evaluate(() => { const S = __V.S, me = S.user.id; S.demo = false; S.solo = false; S.ride = { id: '22222222-2222-4222-8222-222222222222', name: 'Kanto Boys Run', code: 'KNT1', host_id: me, status: 'live', radius_ft: 300, meeting_lat: 32.6401, meeting_lng: -116.9716 }; S.members.clear(); S.members.set(me, { user_id: me, role: 'host', status: 'synced', profile: { display_name: 'Tess' } }); localStorage.removeItem('crashDetect'); __V.startRideUI(); });
  await pg.waitForTimeout(2500); await pg.evaluate(() => Safety.offer(false)); await pg.waitForTimeout(400);
  const cd = await pg.evaluate(() => { const r = (s) => { const e = document.querySelector(s); const x = e.getBoundingClientRect(); return [Math.round(x.left), Math.round(x.top), Math.round(x.width), Math.round(x.height)]; }; return { ask: r('#cd-ask'), shown: !document.getElementById('cd-ask').hidden, sos: r('#sr-btn'), search: r('#sr-btn'), prof: r('.u2-prof'), chat: r('#gc-btn'), rail: r('#rail') }; });
  const blocked = []; for (const s of ['#u2-sosw', '#sr-btn', '#gc-btn', '#rl-ov', '#rl-pov', '#rl-ori', '#rl-rc', '#cd-yes', '#cd-no']) { const t = await H.tappable(pg, s); if (!t.ok) blocked.push(s + ': ' + t.why); }
  check('the "Turn on crash detection?" card sits between the top buttons: search, chat, the side buttons and the SOS switch all stay tappable', cd.shown && blocked.length === 0 && cd.ask[0] >= cd.sos[0] + cd.sos[2] && cd.ask[0] + cd.ask[2] <= cd.chat[0], { ask: cd.ask, blocked });
  await pg.screenshot({ path: path.join(SHOTS, 'crash-offer.png') });
  check('no page errors (ride)', errs.length === 0, errs); await b.close();

  if (results.includes(false)) process.exit(1);
})().catch((e) => { console.log('FATAL', e.message.slice(0, 900)); process.exit(1); });
