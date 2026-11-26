// The screen stays on while navigating, riding or moving (js/awake.js). The phone's wake lock is a stand-in the test
// can watch and take away. Phone-size touch screen, backend mocked (tests/_phone.js).
const H = require('./_phone.js');
const results = []; const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail) : '')); };
const FAKE = () => { const W = window.__wl = { asks: 0, live: [], refuse: false };
  Object.defineProperty(Navigator.prototype, 'wakeLock', { configurable: true, get: () => ({ request: (kind) => { W.asks++; W.kind = kind; if (W.refuse) return Promise.reject(Object.assign(new Error('no'), { name: 'NotAllowedError' })); const s = new EventTarget(); s.released = false; s.release = () => { s.released = true; W.live = W.live.filter((x) => x !== s); s.dispatchEvent(new Event('release')); return Promise.resolve(); }; W.live.push(s); return Promise.resolve(s); } }) }); };
(async () => {
  let { b, pg, errs } = await H.open({ h: 844, wake: true, before: (c) => c.addInitScript(FAKE) }); let E = (f, a) => pg.evaluate(f, a);
  const still = () => E(() => { clearInterval(window.__sp); const S = __V.S; S.me = Object.assign({ lat: 32.7157, lng: -117.1611 }, S.me, { speed: 0, t: Date.now() }); window.__sp = setInterval(() => { S.me = Object.assign({}, S.me, { speed: 0, t: Date.now() }); }, 300); });
  const st = () => E(() => ({ live: __wl.live.length, asks: __wl.asks, held: Awake.held, kind: __wl.kind }));
  await still(); await pg.waitForTimeout(3000);
  check('standing still on the home map, not navigating: the screen is left to the phone', (await st()).live === 0, await st());
  // IN A RIDE SESSION: held on while the app is open in a ride, whatever the time; given back when the rider leaves or the ride ends
  await E(() => { const S = __V.S, me = S.user.id; S.ride = { id: 'rz', name: 'Far Off', status: 'scheduled', host_id: 'x', scheduled_at: new Date(Date.now() + 3 * 86400e3).toISOString() }; S.members.set(me, { user_id: me, status: 'synced', rsvp: 'going' }); }); await pg.waitForTimeout(2600);
  check('in a ride session (its lobby, even days before it): the screen is held on', (await st()).live === 1, await st());
  await E(() => { __V.S.ride = Object.assign({}, __V.S.ride, { status: 'live' }); }); await pg.waitForTimeout(2200);
  check('…and while it is under way', (await st()).live === 1);
  await E(() => { __V.S.members.get(__V.S.user.id).status = 'left'; }); await pg.waitForTimeout(2600);
  check('left the ride: given back', (await st()).live === 0);
  await E(() => { __V.S.members.get(__V.S.user.id).status = 'synced'; __V.S.ride = Object.assign({}, __V.S.ride, { status: 'ended' }); }); await pg.waitForTimeout(2600);
  check('the ride ended: given back', (await st()).live === 0);
  await E(() => { __V.S.ride = null; });
  check('Settings says what it does: KEEP SCREEN ON WHILE RIDING, MOVING OR NAVIGATING (on)', await E(() => { const c = document.getElementById('st-wake'); return c && c.checked && /KEEP SCREEN ON WHILE RIDING, MOVING OR NAVIGATING/.test(c.closest('label').textContent) && /does not dim or lock while you navigate/.test(c.closest('label').nextElementSibling.textContent); }));
  // navigating to somewhere
  await E(() => { __V.S.target = { lat: 32.73, lng: -117.15, label: 'Otay', kind: 'place' }; }); await pg.waitForTimeout(2600);
  const n1 = await st();
  check('navigating to somewhere: the screen is held on (even standing at a light)', n1.live === 1 && n1.held && n1.kind === 'screen', n1);
  // the phone takes it away (the app was in the background for a moment): taken again
  await E(() => __wl.live[0].release()); await pg.waitForTimeout(2600);
  const n2 = await st();
  check('when the phone lets go of it (the app left the screen and came back) it is taken again by itself', n2.live === 1 && n2.held && n2.asks >= 2, n2);
  await E(() => { __wl.live[0].release(); document.dispatchEvent(new Event('visibilitychange')); }); await pg.waitForTimeout(500);
  check('…at once when the app comes back to the screen', (await st()).live === 1);
  await E(() => { __V.S.target = null; __V.S.nav = null; }); await pg.waitForTimeout(2600);
  check('navigation over and standing still: the hold is given back', (await st()).live === 0 && !(await st()).held);
  // moving, with no ride and no navigation
  await E(() => { clearInterval(window.__sp); const S = __V.S; window.__sp = setInterval(() => { S.me = Object.assign({}, S.me, { speed: 9, t: Date.now() }); }, 300); }); await pg.waitForTimeout(2800);
  check('moving at 20 mph with no ride and no navigation: held on', (await st()).live === 1);
  await still(); await pg.waitForTimeout(4500);
  check('stopped at a light: still held (it lets go two minutes after stopping, not at once)', (await st()).live === 1);
  // a ride under way
  await E(() => { clearInterval(window.__sp); document.getElementById('st-wake').click(); }); await pg.waitForTimeout(600);
  check('switched off in Settings: given back at once, and the choice is kept', (await st()).live === 0 && (await E(() => localStorage.getItem('st-wake'))) === '0');
  await E(() => { __V.S.target = { lat: 32.73, lng: -117.15, label: 'Otay', kind: 'place' }; }); const a0 = (await st()).asks; await pg.waitForTimeout(2600);
  check('…and not taken while it is off, navigating or not', (await st()).live === 0 && (await st()).asks === a0);
  check('no page errors', errs.length === 0, errs); await b.close();

  // a phone that refuses (Low Power Mode)
  ({ b, pg, errs } = await H.open({ h: 844, wake: true, before: (c) => c.addInitScript(FAKE) })); E = (f, a) => pg.evaluate(f, a);
  const seen = []; await pg.exposeFunction('__ts', (t) => seen.push(t)); await E(() => { const t = document.getElementById('toast'); new MutationObserver(() => { if (!t.hidden) __ts(t.textContent); }).observe(t, { childList: true, attributes: true, subtree: true }); });
  await E(() => { __wl.refuse = true; __V.S.target = { lat: 32.73, lng: -117.15, label: 'Otay', kind: 'place' }; }); await pg.waitForTimeout(7000);
  const said = seen.filter((t) => /would not keep the screen on/.test(t));
  check('a phone that refuses (Low Power Mode): the rider is told once, and the app keeps trying quietly', said.length >= 1 && new Set(said).size === 1 && (await E(() => Awake.refused)) >= 2 && (await E(() => __wl.asks)) >= 2, { said: said.length, refused: await E(() => Awake.refused) });
  check('no page errors (refused)', errs.length === 0, errs); await b.close();
  const ok = results.filter(Boolean).length; console.log(ok + '/' + results.length + ' passed'); process.exit(ok === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
