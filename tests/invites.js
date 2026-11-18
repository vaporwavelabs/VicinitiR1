// Ride invites: a rider you follow sets up a ride; it is announced (a note, a count on MY RIDES) and waits at the top
// of MY RIDES until you answer GOING, MAYBE or CAN'T MAKE IT. Backend mocked (tests/_phone.js, o.invites).
const H = require('./_phone.js');
const results = []; const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail) : '')); };
const RICO = 'aaaaaaaa-0000-4000-8000-000000000001', ANA = 'aaaaaaaa-0000-4000-8000-000000000002';
const soon = new Date(Date.now() + 2 * 864e5); soon.setHours(9, 30, 0, 0);
const INV = [
  { ride_id: 'bbbbbbbb-0000-4000-8000-000000000001', name: 'Sunrise Canyon Run', host_id: RICO, host_name: 'Rico', host_avatar: 2, scheduled_at: soon.toISOString(), meeting_label: 'Otay Ranch Town Center', notes: 'Full tank, twisties.', going: 3, maybe: 0 },
  { ride_id: 'bbbbbbbb-0000-4000-8000-000000000002', name: 'Taco Tuesday', host_id: ANA, host_name: 'Ana', host_avatar: 5, scheduled_at: soon.toISOString(), going: 2, maybe: 1, answer: 'maybe' }];
(async () => {
  let { b, pg, errs, db } = await H.open({ h: 844, invites: INV }); const E = (f, a) => pg.evaluate(f, a);
  await pg.waitForTimeout(2500);
  const home = await E(() => ({ scr: document.querySelector('.screen.active').dataset.screen, n: document.getElementById('h-rides-n').hidden ? null : document.getElementById('h-rides-n').textContent, aria: document.getElementById('h-rides').getAttribute('aria-label'), toast: document.getElementById('toast').hidden ? '' : document.getElementById('toast').textContent }));
  check('after sign-in the invites are fetched', db.writes.some((w) => w.t === 'my_invites'));
  check('the MY RIDES button (bar pulled up) shows how many rides wait for an answer (1)', home.scr === 'home' && home.n === '1' && /1 new ride invite/.test(home.aria), home);
  check('a note says who set up which ride', /Rico set up a ride: Sunrise Canyon Run\. Open MY RIDES/.test(home.toast), home.toast);
  const pill = await E(() => { const p = document.getElementById('inv-pill'); if (!p || p.hidden) return null; const q = p.getBoundingClientRect(), s = document.getElementById('sr-btn').getBoundingClientRect(), rl = document.getElementById('rail').getBoundingClientRect(); return { t: p.innerText.replace(/\n+/g, ' '), clear: q.left >= s.right && q.right <= innerWidth - 12 && (q.bottom <= rl.top || q.right <= rl.left), h: q.height }; });
  check('on the map at home a pill says a new ride waits, clear of search and the map buttons', pill && /NEW RIDE · RICO ANSWER ›/.test(pill.t) && pill.clear && pill.h >= 44 && (await H.tappable(pg, '#inv-pill')).ok, pill);
  await pg.tap('#inv-pill'); await pg.waitForTimeout(900);
  check('tapping the pill opens MY RIDES (and the pill goes away)', (await E(() => document.querySelector('.screen.active').dataset.screen)) === 'rides' && (await E(() => document.getElementById('inv-pill').hidden)));
  const list = await E(() => ({ shown: !document.getElementById('rides-invites').hidden, h: document.querySelector('.inv-h').textContent, cards: Array.from(document.querySelectorAll('.inv-card')).map((c) => c.innerText.replace(/\n+/g, ' | ')), above: document.getElementById('rides-invites').compareDocumentPosition(document.getElementById('rides-list')) & 4 }));
  check('MY RIDES lists them first under RIDES FROM RIDERS YOU FOLLOW, 1 NEW', list.shown && list.h === 'RIDES FROM RIDERS YOU FOLLOW 1 NEW' && list.cards.length === 2 && !!list.above, list.h);
  check('a card shows host, ride, when, meeting spot, notes and who is going', /^NEW RIDE FROM \| Rico \| NEW \| Sunrise Canyon Run \| 📅 .+9:30.+ \| 📍 Otay Ranch Town Center \| Full tank, twisties\. \| 3 GOING \| GOING \| MAYBE \| CAN’T MAKE IT$/i.test(list.cards[0]), list.cards[0]);
  check('an answered one shows the answer picked and OPEN RIDE', /^RIDE FROM \| Ana \| Taco Tuesday/.test(list.cards[1]) && (await E(() => { const c = document.querySelectorAll('.inv-card')[1]; return c.querySelector('.inv-maybe').classList.contains('on') && c.querySelector('.inv-maybe').getAttribute('aria-pressed') === 'true' && !!c.querySelector('.inv-open'); })), list.cards[1]);
  const tap = [];
  for (const a of ['going', 'maybe', 'no']) { const t = await H.tappable(pg, '.inv-card .inv-' + a); const h = await E((a) => document.querySelector('.inv-card .inv-' + a).getBoundingClientRect().height, a); tap.push(t.ok && h >= 44); }
  check('the three answers are real buttons, 44 pt tall or more', tap.every(Boolean), tap);
  const ev = () => db.writes.filter((w) => w.t === 'ride_events').map((w) => ({ type: w.body.type, text: w.body.payload && w.body.payload.text, joined: w.body.payload && w.body.payload.joined, ride: w.body.ride_id }));
  const card0 = () => E(() => { const c = document.querySelector('.inv-card'); return { on: Array.from(c.querySelectorAll('.inv-a.on')).map((x) => x.dataset.a), count: c.querySelector('.inv-count').textContent, open: !!c.querySelector('.inv-open'), who: c.querySelector('.inv-who small').textContent, badge: document.getElementById('h-rides-n').hidden, h: document.querySelector('.inv-h').textContent }; });
  await pg.tap('.inv-card .inv-going'); await pg.waitForTimeout(900);
  let c = await card0(), ans = db.writes.filter((w) => w.t === 'answer_invite').map((w) => w.body);
  check('GOING sends the answer', ans.length === 1 && ans[0].p_ride === INV[0].ride_id && ans[0].p_answer === 'going', ans);
  check('…lights GOING, counts you in, offers OPEN RIDE and clears the NEW count', c.on.join() === 'going' && c.count === '4 going' && c.open && c.who === 'RIDE FROM' && c.badge && c.h === 'RIDES FROM RIDERS YOU FOLLOW', c);
  check('…and tells the ride you joined (the host hears it)', JSON.stringify(ev()) === JSON.stringify([{ type: 'message', text: 'I’m in 👍', joined: true, ride: INV[0].ride_id }]) && (await E((id) => localStorage.getItem('joined:' + id), INV[0].ride_id)) === '1', ev());
  check('…with a note to you', /You’re going/.test(await E(() => document.getElementById('toast').textContent)));
  await pg.tap('.inv-card .inv-maybe'); await pg.waitForTimeout(900); c = await card0();
  check('changing to MAYBE moves you from going to maybe', c.on.join() === 'maybe' && c.count === '3 going · 1 maybe' && ev().length === 2 && ev()[1].text === 'Maybe. I’ll try to make it 🤔' && !ev()[1].joined, { c, ev: ev() });
  await pg.tap('.inv-card .inv-no'); await pg.waitForTimeout(900); c = await card0();
  check('CAN’T MAKE IT takes you off it: no OPEN RIDE, and the ride hears you can’t make it', c.on.join() === 'no' && c.count === '3 going' && !c.open && ev().length === 3 && ev()[2].type === 'cancel', { c, ev: ev() });
  const n0 = db.writes.filter((w) => w.t === 'answer_invite').length; await pg.tap('.inv-card .inv-no'); await pg.waitForTimeout(500);
  check('tapping the answer already picked sends nothing again', db.writes.filter((w) => w.t === 'answer_invite').length === n0);
  check('no page errors', errs.length === 0, errs); await b.close();

  // a tapped new-ride notification opens the app at MY RIDES (?invites=1)
  ({ b, pg, errs, db } = await H.open({ h: 844, invites: INV, path: '/?invites=1' }));
  await pg.waitForTimeout(2500);
  const fromPush = await pg.evaluate(() => ({ scr: document.querySelector('.screen.active').dataset.screen, url: location.search, cards: document.querySelectorAll('.inv-card').length, toast: document.getElementById('toast').hidden ? '' : document.getElementById('toast').textContent }));
  check('the notification link opens MY RIDES with the invites (and no extra note)', fromPush.scr === 'rides' && fromPush.url === '' && fromPush.cards === 2 && !/set up a ride/.test(fromPush.toast), fromPush);
  check('no page errors (notification link)', errs.length === 0, errs); await b.close();

  // before the database update: no invites function yet, so MY RIDES is as before, with no errors
  ({ b, pg, errs, db } = await H.open({ h: 844, invites: INV, invitesDown: true }));
  await pg.waitForTimeout(2500); await pg.evaluate(() => __V.go('rides')); await pg.waitForTimeout(900);
  const down = await pg.evaluate(() => ({ inv: document.getElementById('rides-invites').hidden, badge: document.getElementById('h-rides-n').hidden, list: document.getElementById('rides-list').innerText.trim() }));
  check('without the invites function nothing breaks: no section, no count', down.inv && down.badge && !!down.list, down);
  check('no page errors (without the function)', errs.length === 0, errs); await b.close();

  // signed out / practice: no invites asked for
  ({ b, pg, errs, db } = await H.open({ h: 844, invites: INV, signedOut: true }));
  await pg.waitForTimeout(1500);
  check('signed out, no invites are asked for', !db.writes.some((w) => w.t === 'my_invites'));
  await b.close();
  const ok = results.filter(Boolean).length; console.log(ok + '/' + results.length + ' passed'); process.exit(ok === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
