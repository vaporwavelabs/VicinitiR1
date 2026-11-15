// SOS: the switch in the black bar (where MENU was), the SOS menu, the 911 slide and what it sends, the not-an-emergency
// options, and the dispatcher card. Phone-size touch screen, backend mocked. NOTHING here can place a call: the one function
// that leaves the app for the dialler or the messages app (Sos.out) is replaced by a recorder before anything is tapped.
const H = require('./_phone.js'); const path = require('path'); const SHOTS = path.join(__dirname, 'shots');
const results = []; const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail) : '')); };
const HOOK = () => { window.__out = []; Sos.out = (h) => window.__out.push(h); window.__said = []; const vs = Voice.speak.bind(Voice); Voice.speak = (t, o) => { window.__said.push(String(t)); return vs(t, o); }; if (window.Piper) { const pc = Piper.cue.bind(Piper); Piper.cue = (k, m, o) => { window.__said.push(String(m)); return pc(k, m, o); }; } };
const GROUP = () => { const S = __V.S, me = S.user.id; S.demo = false; S.sim = null; S.solo = false; localStorage.setItem('myPhone', '619-555-0142'); localStorage.setItem('crashDetect', '0');
  S.profile = Object.assign({}, S.profile, { display_name: 'Tess Rider', emergency_contact_name: 'Sam', emergency_contact_phone: '(619) 555-0199', vehicle_class: 'motorbike' });
  S.ride = { id: '22222222-2222-4222-8222-222222222222', name: 'Kanto Boys Run', code: 'KNT1', host_id: me, status: 'live', radius_ft: 300, meeting_lat: 32.6401, meeting_lng: -116.9716, meeting_label: 'South Bay Expressway' };
  S.members.clear(); S.members.set(me, { user_id: me, role: 'host', status: 'synced', profile: S.profile }); S.members.set('r2', { user_id: 'r2', role: 'rider', status: 'synced', profile: { display_name: 'Rico Vega' } });
  S.positions.set('r2', { user_id: 'r2', lat: 32.6450, lng: -116.9716, speed: 0, heading: 0 }); __V.startRideUI(); };
(async () => {
  let { b, pg, errs, db } = await H.open();
  const E = (f, a) => pg.evaluate(f, a);
  const rect = (s) => E((q) => { const e = document.querySelector(q); if (!e || e.hidden) return null; const x = e.getBoundingClientRect(); return [Math.round(x.left), Math.round(x.top), Math.round(x.width), Math.round(x.height)]; }, s);
  const slide = async (frac) => { const k = await E(() => { const r = document.getElementById('so-knob').getBoundingClientRect(), t = document.getElementById('so-track').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, t.width - r.width]; });
    await pg.mouse.move(k[0], k[1]); await pg.mouse.down(); await pg.mouse.move(k[0] + k[2] * frac * 0.5, k[1], { steps: 4 }); await pg.mouse.move(k[0] + k[2] * frac + (frac >= 1 ? 30 : 0), k[1], { steps: 6 }); return k; };
  const events = () => db.writes.filter((w) => w.t === 'ride_events').map((w) => (Array.isArray(w.body) ? w.body[0] : w.body));
  await E(HOOK); await E(GROUP); await pg.waitForTimeout(3000);

  /* ---------- the switch ---------- */
  const bar = await E(() => { const q = (s) => document.querySelector(s), r = (s) => { const e = q(s); if (!e) return null; const x = e.getBoundingClientRect(); return [Math.round(x.left), Math.round(x.top), Math.round(x.width), Math.round(x.height)]; }, sw = q('#u2-sosw');
    return { head: q('#sh-head').innerText.replace(/\s+/g, ' '), sw: r('#u2-sosw'), role: sw && sw.getAttribute('role'), on: sw && sw.getAttribute('aria-checked'), menuBtn: !!q('#u2-go'), round: (() => { const o = q('#u2-sos'); return !!o && getComputedStyle(o).display !== 'none'; })(), search: r('#sr-btn'), grip: getComputedStyle(q('#sh-grip'), '::after').content, sheet: r('#sheet'), vw: innerWidth }; });
  check('during a ride the black bar has an SOS switch where MENU was (off), and no MENU button', bar.sw && bar.role === 'switch' && bar.on === 'false' && /SOS/.test(bar.head) && !/MENU/.test(bar.head) && !bar.menuBtn && bar.sw[0] > bar.vw / 2 && bar.sw[1] >= bar.sheet[1] && bar.sw[3] >= 44, bar);
  check('the round SOS button at the top left is gone; the search button has the corner', !bar.round && bar.search[0] === 12 && bar.search[1] === 12, { round: bar.round, search: bar.search });
  check('the bar says how to open the menu now (MENU with an arrow on the grip)', /MENU/.test(bar.grip), bar.grip);
  await pg.tap('#sh-grip'); await pg.waitForTimeout(900);
  const menuOpen = await E(() => ({ st: UI2.state, items: ['#btn-riders', '#btn-rollcall', '#btn-stop'].map((s) => { const e = document.querySelector(s), r = e && e.getBoundingClientRect(); return !!r && r.width > 0; }) }));
  check('tapping the bar still opens the ride menu (riders, roll call, stop)', menuOpen.st === 'open' && menuOpen.items.every(Boolean), menuOpen);

  /* ---------- the menu ---------- */
  await pg.tap('#u2-sosw'); await pg.waitForTimeout(700);
  const m = await E(() => { const q = (s) => document.querySelector(s), r = (s) => { const e = q(s); if (!e) return null; const x = e.getBoundingClientRect(); return [Math.round(x.left), Math.round(x.top), Math.round(x.width), Math.round(x.height)]; };
    return { open: !q('#sos-menu').hidden, on: q('#u2-sosw').getAttribute('aria-checked'), st: UI2.state, menu: r('#sos-menu'), sheet: r('#sheet'), track: r('#so-track'), knob: r('#so-knob'), slideTxt: q('#so-track span').textContent, title: q('.so-911 b').textContent, note: q('#so-note').textContent, lbl: q('#so-lbl').textContent,
      opts: Array.from(document.querySelectorAll('#sos-menu [data-so]')).map((x) => { const c = x.getBoundingClientRect(); return { k: x.dataset.so, t: x.innerText.replace(/\s+/g, ' ').trim(), top: Math.round(c.top), h: Math.round(c.height) }; }), vh: innerHeight }; });
  check('switching SOS on opens the SOS menu over the map, above the bar (the menu underneath closes), and the switch shows on', m.open && m.on === 'true' && m.st === 'peek' && m.menu[1] === 0 && m.menu[1] + m.menu[3] <= m.sheet[1] + 1, { menu: m.menu, sheet: m.sheet, st: m.st });
  check('first comes the slide to call 911', m.title === 'EMERGENCY' && m.slideTxt === 'SLIDE TO CALL 911' && /911/.test(m.note) && /riders/.test(m.note) && m.track[3] >= 60 && m.knob[0] >= m.track[0] && m.knob[0] < m.track[0] + 12, { track: m.track, knob: m.knob, note: m.note });
  check('below it, the things that are not an emergency: I’M LOST, WAIT FOR ME, MECHANICAL ISSUE, CALL (emergency contact)', m.opts.map((o) => o.k).join() === 'lost,wait,mech,contact' && /I’M LOST/.test(m.opts[0].t) && /WAIT FOR ME/.test(m.opts[1].t) && /MECHANICAL ISSUE/.test(m.opts[2].t) && /CALL SAM/.test(m.opts[3].t) && m.opts.every((o) => o.top > m.track[1] + m.track[3] && o.h >= 56) && /NOT AN EMERGENCY/.test(m.lbl), { opts: m.opts, lbl: m.lbl });
  const taps = []; for (const s of ['#so-knob', '[data-so=lost]', '[data-so=wait]', '[data-so=mech]', '[data-so=contact]', '#u2-sosw']) { const t = await H.tappable(pg, s); if (!t.ok) taps.push(s + ': ' + t.why); }
  check('the slider, all four options and the switch itself can be tapped while the menu is up', taps.length === 0, taps);
  await pg.screenshot({ path: path.join(SHOTS, 'sos-menu.png') });
  await pg.tap('#u2-sosw'); await pg.waitForTimeout(400);
  const off = await E(() => ({ open: !document.getElementById('sos-menu').hidden, on: document.getElementById('u2-sosw').getAttribute('aria-checked'), sos: !!__V.S.sos, out: window.__out.length }));
  check('switching it off closes the menu; nothing was sent or called', !off.open && off.on === 'false' && !off.sos && off.out === 0 && !events().some((e) => e.type === 'sos' || (e.payload && e.payload.alert)), off);
  await pg.tap('#u2-sosw'); await pg.waitForTimeout(400); await pg.touchscreen.tap(195, 60); await pg.waitForTimeout(400);
  check('tapping the dimmed map above the menu closes it too', await E(() => document.getElementById('sos-menu').hidden && !__V.S.sos && window.__out.length === 0));

  /* ---------- slide to call 911 ---------- */
  await pg.tap('#u2-sosw'); await pg.waitForTimeout(400);
  await slide(0.45); await pg.waitForTimeout(200);
  const half = await E(() => ({ out: window.__out.length, sos: !!__V.S.sos, x: Math.round(document.getElementById('so-knob').getBoundingClientRect().left) }));
  await pg.mouse.up(); await pg.waitForTimeout(500);
  const back = await E(() => ({ out: window.__out.length, sos: !!__V.S.sos, x: Math.round(document.getElementById('so-knob').getBoundingClientRect().left), open: !document.getElementById('sos-menu').hidden }));
  check('a short slide calls nobody and the knob springs back', half.out === 0 && !half.sos && half.x > m.knob[0] + 60 && back.out === 0 && !back.sos && back.x === m.knob[0] && back.open, { start: m.knob[0], half, back });
  await slide(1); await pg.mouse.up(); await pg.waitForTimeout(1500);
  const c = await E(() => { const q = (s) => document.querySelector(s); return { out: window.__out.slice(), menu: !q('#sos-menu').hidden, card: !q('#sos-card').hidden, title: q('#sc-title').textContent, sub: q('#sc-sub').textContent, name: q('#sc-name').textContent, phone: q('#sc-phone').textContent, loc: q('#sc-loc').textContent, addr: q('#sc-addr').textContent, what: q('#sc-what').textContent, sos: __V.S.sos && { uid: __V.S.sos.user_id === __V.S.user.id, payload: __V.S.sos.payload, lat: __V.S.sos.lat }, scr: UI2.screen, me: __V.S.members.get(__V.S.user.id).status, said: window.__said.slice() }; });
  check('sliding all the way places the call: the phone is asked to dial 911, exactly once', c.out.length === 1 && c.out[0] === 'tel:911' && !c.menu, c.out);
  check('a card comes up with what to tell the dispatcher: the caller’s name, phone number and GPS position (with the nearest address), and what the emergency is', c.card && c.title === 'CALLING 911' && c.name === 'Tess Rider' && c.phone === '619-555-0142' && /^32\.64010, -116\.97160/.test(c.loc) && /Birch Road/.test(c.addr) && /Motorcycle rider needs help/.test(c.what) && /riders have been alerted/.test(c.sub), { name: c.name, phone: c.phone, loc: c.loc, addr: c.addr, what: c.what });
  const ev = events(), sosEv = ev.find((e) => e.type === 'sos');
  check('every rider is notified of the emergency with the caller’s location (an SOS marked as a 911 call), and the caller shows as in distress', !!sosEv && sosEv.payload.call911 === true && Math.abs(sosEv.lat - 32.6401) < 1e-4 && Math.abs(sosEv.lng + 116.9716) < 1e-4 && c.sos && c.sos.uid && c.sos.payload.call911 && c.me === 'distress' && db.writes.some((w) => w.t === 'ride_members' && w.body && w.body.status === 'distress'), { event: sosEv, me: c.me });
  check('the caller’s own phone stays on the card: no alarm voice, no jump to another screen', c.scr === 'ride' && !c.said.some((x) => /S O S|calling 9/i.test(x)), { scr: c.scr, said: c.said });
  await pg.screenshot({ path: path.join(SHOTS, 'sos-911-card.png') });
  await pg.tap('#sc-text'); await pg.waitForTimeout(200);
  const txt = decodeURIComponent((await E(() => window.__out[1])) || '');
  check('TEXT THESE DETAILS TO 911 opens a text to 911 already written: name, callback number, GPS position, nearest address and a map link', /^sms:911[?&]body=/.test(txt) && /Motorcycle rider needs help/.test(txt) && /Name: Tess Rider/.test(txt) && /Callback: 619-555-0142/.test(txt) && /GPS: 32\.64010, -116\.97160/.test(txt) && /Near: Birch Road/.test(txt) && /maps\.google\.com\/\?q=32\.64010,-116\.97160/.test(txt), txt);
  await pg.tap('#sc-ec'); await pg.waitForTimeout(200);
  const ect = decodeURIComponent((await E(() => window.__out[2])) || '');
  check('TEXT MY EMERGENCY CONTACT writes to the contact’s number with the location', /^sms:6195550199[?&]body=/.test(ect) && /Tess Rider/.test(ect) && /calling 911/.test(ect) && /maps\.google\.com/.test(ect), ect);
  await pg.tap('#sc-call'); await pg.waitForTimeout(200);
  check('the red CALL 911 button on the card dials again', (await E(() => window.__out[3])) === 'tel:911');
  await pg.tap('#sc-back'); await pg.waitForTimeout(400);
  const live = await E(() => { const sw = document.getElementById('u2-sosw'); return { card: !document.getElementById('sos-card').hidden, sos: !!__V.S.sos, on: sw.getAttribute('aria-checked'), pulsing: sw.classList.contains('live') }; });
  await pg.tap('#u2-sosw'); await pg.waitForTimeout(400);
  check('BACK TO THE RIDE keeps the SOS active (the switch stays on, pulsing); tapping the switch brings the card back', !live.card && live.sos && live.on === 'true' && live.pulsing && (await E(() => !document.getElementById('sos-card').hidden && document.getElementById('sos-menu').hidden)), live);
  await pg.tap('#sc-clear'); await pg.waitForTimeout(900);
  const clr = await E(() => ({ card: !document.getElementById('sos-card').hidden, sos: !!__V.S.sos, on: document.getElementById('u2-sosw').getAttribute('aria-checked'), me: __V.S.members.get(__V.S.user.id).status }));
  check('I’M OK · CLEAR SOS ends it for everyone', !clr.card && !clr.sos && clr.on === 'false' && clr.me === 'synced' && events().some((e) => e.type === 'sos_cleared'), clr);

  /* ---------- not an emergency ---------- */
  const alerts = () => events().filter((e) => e.payload && e.payload.alert), n0 = alerts().length;
  for (const [k, label] of [['lost', 'I’M LOST'], ['wait', 'WAIT FOR ME'], ['mech', 'MECHANICAL ISSUE']]) {
    await pg.tap('#u2-sosw'); await pg.waitForTimeout(400); await pg.tap('[data-so=' + k + ']'); await pg.waitForTimeout(700);
    const last = alerts().slice(-1)[0] || {}, ui = await E(() => ({ menu: !document.getElementById('sos-menu').hidden, toast: document.getElementById('toast').textContent, sos: !!__V.S.sos, out: window.__out.length }));
    check(label + ' tells every rider (a group alert with the sender’s location); it is not an SOS and calls nobody', last.type === 'message' && last.payload.alert === k && last.payload.text.includes(label) && last.lat != null && !ui.menu && /SENT TO YOUR RIDERS/.test(ui.toast) && !ui.sos && ui.out === 4, { last: { type: last.type, payload: last.payload }, toast: ui.toast });
  }
  check('three alerts were sent, one each', alerts().length === n0 + 3);
  // what the other riders get
  await E(() => { window.__said.length = 0; __V.onEvent({ id: 'ev-lost', ride_id: __V.S.ride.id, type: 'message', user_id: 'r2', payload: { text: '🧭 I’M LOST', alert: 'lost' }, lat: 32.645, lng: -116.9716, created_at: new Date().toISOString() }); });
  await pg.waitForFunction(() => !document.getElementById('gc-ban').hidden, null, { timeout: 6000 }).catch(() => {});
  const ban = await E(() => ({ shown: !document.getElementById('gc-ban').hidden, title: document.getElementById('gc-bw').textContent, sub: document.getElementById('gc-bs').textContent, said: window.__said.slice() }));
  check('a rider who gets I’M LOST sees a banner with who and how far, and hears it', ban.shown && ban.title === 'RICO: I’M LOST' && /FROM YOU/.test(ban.sub) && ban.said.some((x) => /Rico is lost/.test(x)), ban);
  await E(() => { window.__said.length = 0; document.getElementById('gc-ban').hidden = true; __V.onEvent({ id: 'ev-mech', ride_id: __V.S.ride.id, type: 'message', user_id: 'r2', payload: { text: '🔧 MECHANICAL ISSUE', alert: 'mech' }, lat: 32.645, lng: -116.9716, created_at: new Date(Date.now() + 1000).toISOString() }); });
  await pg.waitForFunction(() => !document.getElementById('gc-ban').hidden, null, { timeout: 6000 }).catch(() => {});
  check('MECHANICAL ISSUE arrives the same way', await E(() => document.getElementById('gc-bw').textContent === 'RICO: MECHANICAL ISSUE' && window.__said.some((x) => /Rico has a mechanical issue/.test(x))));
  const row = await E(() => Array.from(document.querySelectorAll('#gc-pan .gc-alerts button')).map((x) => x.dataset.al));
  check('the chat’s own row of alerts is unchanged in size (the two new ones live in the SOS menu); WAIT UP now reads WAIT FOR ME', row.length === 6 && !row.includes('lost') && !row.includes('mech') && (await E(() => document.querySelector('#gc-pan [data-al=wait]').textContent.includes('WAIT FOR ME'))), row);
  // a rider calling 911, seen from here
  await E(() => { window.__said.length = 0; document.getElementById('gc-ban').hidden = true; __V.onEvent({ id: 'ev-911', ride_id: __V.S.ride.id, type: 'sos', user_id: 'r2', payload: { call911: true }, lat: 32.645, lng: -116.9716, created_at: new Date().toISOString() }); });
  await pg.waitForTimeout(900);
  const rx = await E(() => ({ scr: UI2.screen, title: document.querySelector('[data-screen=emergency] .lcd-title').textContent, who: document.getElementById('em-who').textContent, dist: document.getElementById('em-dist').textContent, said: window.__said.slice() }));
  check('when another rider calls 911 everyone gets the emergency screen (who, how far, navigate to them) marked 911 CALLED, and hears it', rx.scr === 'emergency' && rx.title === 'SOS · 911 CALLED' && /RICO/.test(rx.who) && /mi|ft/i.test(rx.dist) && rx.said.some((x) => /Rico/.test(x) && /9 1 1|S O S/i.test(x)), rx);
  await E(() => { __V.S.sos = null; __V.go('ride'); }); await pg.waitForTimeout(600);

  /* ---------- emergency contact ---------- */
  await pg.tap('#u2-sosw'); await pg.waitForTimeout(400); await pg.tap('[data-so=contact]'); await pg.waitForTimeout(400);
  check('CALL (emergency contact) dials the contact’s number from the profile', (await E(() => window.__out.slice(-1)[0])) === 'tel:6195550199' && (await E(() => document.getElementById('sos-menu').hidden)));
  await E(() => { __V.S.profile.emergency_contact_phone = null; __V.S.profile.emergency_contact_name = null; window.__out.length = 0; });
  await pg.tap('#u2-sosw'); await pg.waitForTimeout(400);
  const noec = await E(() => document.querySelector('[data-so=contact]').innerText.replace(/\s+/g, ' ').trim());
  await pg.tap('[data-so=contact]'); await pg.waitForTimeout(700);
  check('with no emergency contact saved it says so and opens the profile to add one (and dials nothing)', noec === '📞 CALL EMERGENCY CONTACT' && (await E(() => window.__out.length === 0 && UI2.screen === 'profile' && /emergency contact/i.test(document.getElementById('toast').textContent))), noec);

  /* ---------- profile: own phone number ---------- */
  const pf = await E(() => { const el = document.getElementById('pf-phone'); return { has: !!el, type: el && el.type, val: el && el.value, label: el && el.closest('label').textContent }; });
  await E(() => { const el = document.getElementById('pf-phone'); el.value = '619-555-0177'; }); const w0 = db.writes.length;
  await E(() => document.getElementById('btn-save-profile').click()); await pg.waitForTimeout(900);
  const up = db.writes.slice(w0).find((w) => w.t === 'profiles'), body = up && (Array.isArray(up.body) ? up.body[0] : up.body);
  check('the profile has YOUR PHONE NUMBER; it is kept on this phone only (not sent to the server with the rest of the profile)', pf.has && pf.type === 'tel' && pf.val === '619-555-0142' && /911/.test(pf.label) && (await E(() => localStorage.getItem('myPhone'))) === '619-555-0177' && !!body && !JSON.stringify(body).includes('0177'), { pf, sent: body && Object.keys(body) });
  await E(() => { localStorage.removeItem('myPhone'); }); await pg.waitForTimeout(300);
  check('no page errors (group ride)', errs.length === 0, errs); await b.close();

  /* ================= riding alone ================= */
  ({ b, pg, errs, db } = await H.open());
  await pg.evaluate(HOOK); await pg.evaluate(() => { localStorage.setItem('crashDetect', '0'); __V.S.profile = Object.assign({}, __V.S.profile, { display_name: 'Tess Rider', emergency_contact_name: 'Sam', emergency_contact_phone: '619 555 0199' }); document.getElementById('btn-just-ride').click(); });
  await pg.waitForFunction(() => document.getElementById('u2-sosw') && __V.S.solo && __V.S.me && __V.S.me.lat != null, null, { timeout: 20000 }); await pg.waitForTimeout(1200);
  await pg.tap('#u2-sosw'); await pg.waitForTimeout(500);
  const solo = await pg.evaluate(() => ({ open: !document.getElementById('sos-menu').hidden, note: document.getElementById('so-note').textContent, lbl: document.getElementById('so-lbl').textContent }));
  check('riding alone the SOS switch and menu are the same; the not-an-emergency options go to the emergency contact', solo.open && /Calls 911/.test(solo.note) && !/riders/.test(solo.note) && /TEXT YOUR EMERGENCY CONTACT/.test(solo.lbl), solo);
  await pg.tap('[data-so=lost]'); await pg.waitForTimeout(500);
  const sl = decodeURIComponent((await pg.evaluate(() => window.__out[0])) || '');
  check('I’M LOST (solo) writes a text to the contact with a map link to where the rider is', /^sms:6195550199[?&]body=/.test(sl) && /Tess Rider/.test(sl) && /lost/.test(sl) && /maps\.google\.com\/\?q=32\.6/.test(sl), sl);
  await pg.tap('#u2-sosw'); await pg.waitForTimeout(400);
  { const k = await pg.evaluate(() => { const r = document.getElementById('so-knob').getBoundingClientRect(), t = document.getElementById('so-track').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, t.width]; }); await pg.mouse.move(k[0], k[1]); await pg.mouse.down(); await pg.mouse.move(k[0] + 100, k[1], { steps: 4 }); await pg.mouse.move(k[0] + k[2], k[1], { steps: 6 }); await pg.mouse.up(); }
  await pg.waitForTimeout(1200);
  const s9 = await pg.evaluate(() => ({ out: window.__out.slice(1), card: !document.getElementById('sos-card').hidden, phone: document.getElementById('sc-phone').innerText, sub: document.getElementById('sc-sub').textContent, clear: !document.getElementById('sc-clear').hidden }));
  check('the 911 slide (solo) dials 911 and shows the card; with no phone number saved the card offers to add it', s9.out.length === 1 && s9.out[0] === 'tel:911' && s9.card && /ADD YOUR NUMBER/.test(s9.phone) && !/riders/.test(s9.sub) && s9.clear && db.writes.filter((w) => w.t === 'ride_events').length === 0, s9);
  await pg.tap('#sc-clear'); await pg.waitForTimeout(700);
  check('clearing it (solo) closes the card and switches SOS off', await pg.evaluate(() => document.getElementById('sos-card').hidden && !__V.S.sos && document.getElementById('u2-sosw').getAttribute('aria-checked') === 'false' && UI2.screen === 'ride'));
  check('no page errors (solo)', errs.length === 0, errs); await b.close();

  /* ================= practice run / demo: 911 is never dialled ================= */
  ({ b, pg, errs, db } = await H.open({ signedOut: true }));
  await pg.evaluate(HOOK); await pg.evaluate(() => { localStorage.setItem('crashDetect', '0'); document.getElementById('btn-demo').click(); });
  await pg.waitForFunction(() => document.getElementById('u2-sosw') && __V.S.demo && __V.S.me, null, { timeout: 20000 }); await pg.waitForTimeout(1500);
  await pg.tap('#u2-sosw'); await pg.waitForTimeout(500);
  const pnote = await pg.evaluate(() => document.getElementById('so-note').textContent);
  { const k = await pg.evaluate(() => { const r = document.getElementById('so-knob').getBoundingClientRect(), t = document.getElementById('so-track').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, t.width]; }); await pg.mouse.move(k[0], k[1]); await pg.mouse.down(); await pg.mouse.move(k[0] + 100, k[1], { steps: 4 }); await pg.mouse.move(k[0] + k[2], k[1], { steps: 6 }); await pg.mouse.up(); }
  await pg.waitForTimeout(1200);
  const pr = await pg.evaluate(() => ({ out: window.__out.slice(), card: !document.getElementById('sos-card').hidden, title: document.getElementById('sc-title').textContent, sub: document.getElementById('sc-sub').textContent }));
  check('in a practice run or the demo the slide does NOT dial 911: the menu says so beforehand and the card says so after', /NOT be called/.test(pnote) && pr.out.length === 0 && pr.card && /PRACTICE RUN · 911 NOT CALLED/.test(pr.title), { pnote, pr });
  await pg.tap('#sc-call'); await pg.waitForTimeout(200);
  check('the red button on that card is still there for a real emergency, and it does dial', (await pg.evaluate(() => window.__out.join())) === 'tel:911');
  await pg.screenshot({ path: path.join(SHOTS, 'sos-practice.png') });
  check('no page errors (practice)', errs.length === 0, errs); await b.close();

  if (results.includes(false)) process.exit(1);
})().catch((e) => { console.log('FATAL', e.message.slice(0, 900)); process.exit(1); });
