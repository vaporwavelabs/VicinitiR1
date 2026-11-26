// Pull to reload (js/ui2.js): pulling the menu up past its top shows PULL TO RELOAD in the space it opens, reacts to the
// pull, and reloads the app on release past the mark. A home-screen app has no reload button (2026-11-26).
const H = require('./_phone.js');
const results = []; const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail) : '')); };
(async () => {
  const { b, pg, errs, dlg } = await H.open({ h: 844 }); const E = (f, a) => pg.evaluate(f, a);
  await E(() => UI2.setState('open')); await pg.waitForTimeout(600);
  const head = await E(() => { const r = document.getElementById('sh-head').getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), top: Math.round(document.getElementById('sheet').getBoundingClientRect().top) }; });
  const pullTo = async (dy, steps = 12) => { await pg.mouse.move(head.x, head.y); await pg.mouse.down(); for (let i = 1; i <= steps; i++) { await pg.mouse.move(head.x, head.y - (dy * i) / steps); await pg.waitForTimeout(16); } };
  const look = () => E(() => { const p = document.getElementById('u2-pull'), r = p.getBoundingClientRect(), sh = document.getElementById('sheet').getBoundingClientRect(), btns = [...document.querySelectorAll('[data-screen=home] button')].filter((x) => x.offsetParent).map((x) => x.getBoundingClientRect().bottom);
    return { on: p.classList.contains('on'), armed: p.classList.contains('armed'), text: p.querySelector('b').textContent, h: Math.round(r.height), bar: +(p.querySelector('u').style.transform.match(/[\d.]+/) || [0])[0], sheetTop: Math.round(sh.top), below: Math.round(r.top) >= Math.round(Math.max(...btns)) - 1 }; });
  await E(() => { window.__mark = 1; });
  // a short pull: the hint shows, fills part way, nothing reloads
  await pullTo(150); const p1 = await look();
  check('pulling the menu up past its top stretches it, and the space that opens under the buttons says PULL TO RELOAD', p1.on && p1.text === 'PULL TO RELOAD' && p1.h > 20 && p1.below && p1.sheetTop < head.top, p1);
  check('…filling as it is pulled (not yet at the mark)', p1.bar > 0.1 && p1.bar < 1 && !p1.armed, p1.bar);
  await pg.mouse.up(); await pg.waitForTimeout(700);
  check('let go before the mark: the menu goes back and nothing reloads', (await E(() => window.__mark === 1 && !document.getElementById('u2-pull').classList.contains('on'))) && (await look()).sheetTop === head.top, await look());
  // far enough: RELEASE TO RELOAD, and letting go reloads
  await pullTo(420); const p2 = await look();
  check('pulled past the mark it says RELEASE TO RELOAD (bar full, in green)', p2.armed && p2.text === 'RELEASE TO RELOAD' && p2.bar === 1, p2);
  const nav = pg.waitForNavigation({ timeout: 8000 }).then(() => true, () => false);
  await pg.mouse.up(); const reloaded = await nav; await pg.waitForTimeout(1500);
  check('letting go reloads the app', reloaded && (await E(() => window.__mark === undefined)), reloaded);
  await pg.waitForFunction(() => window.UI2 && window.__V, null, { timeout: 20000 });
  // in a group ride under way: asked first; saying yes remembers the ride so it opens again by itself
  await E(() => { const S = __V.S, me = S.user.id; S.ride = { id: 'rid-live', name: 'Kanto', status: 'live', host_id: 'x' }; S.startedAt = Date.now(); S.members.set(me, { user_id: me, status: 'synced', rsvp: 'going' }); });
  dlg.accept = false; dlg.seen.length = 0;
  const r1 = await E(() => UI2.reload());
  check('in a ride under way it asks first; no means no reload', r1 === false && dlg.seen.length === 1 && /stay in the ride/.test(dlg.seen[0]), dlg.seen);
  dlg.accept = true; await E(() => { window.__mark = 2; });
  const nav2 = pg.waitForNavigation({ timeout: 8000 }).then(() => true, () => false);
  const kept = await E(() => { UI2.reload(); return JSON.parse(localStorage.getItem('reloadResume') || 'null'); }); const ok2 = await nav2;
  check('yes: it reloads, and the ride is remembered to open again by itself', ok2 && kept && kept.id === 'rid-live', kept);
  check('no page errors', errs.length === 0, errs);
  await b.close();
  const ok = results.filter(Boolean).length; console.log(ok + '/' + results.length + ' passed'); process.exit(ok === results.length ? 0 : 1);
})().catch((e) => { console.log('FATAL', e.message.slice(0, 800)); process.exit(1); });
