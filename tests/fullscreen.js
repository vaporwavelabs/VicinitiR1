// Auto full screen: navigation and a group ride under way take the whole screen (the browser bar is covered); a tap on the
// map shows EXIT FULL SCREEN; it goes back by itself when navigation ends; Settings turns it off; iPhone gets a tip.
// Phone-size touch screen, backend mocked (tests/_phone.js).
const H = require('./_phone.js');
const results = []; const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail) : '')); };
(async () => {
  let { b, pg, errs } = await H.open({ h: 844, fullscreen: true }); let E = (f, a) => pg.evaluate(f, a);
  const fs = () => E(() => !!document.fullscreenElement && document.body.classList.contains('fs-on'));
  const navTo = async () => { await pg.tap('#sr-btn'); await pg.waitForTimeout(400); await pg.keyboard.type('otay'); await pg.waitForTimeout(2500); await pg.tap('#sr-res [data-go="0"]'); await pg.waitForTimeout(2500); };
  await pg.waitForTimeout(1500);
  check('not full screen at home', !(await fs()));
  await navTo();
  check('…nor on the trip summary (nothing has started)', !(await fs()));
  await pg.tap('#sm-start'); await pg.waitForTimeout(2500);
  check('START navigation takes the whole screen (the browser bar is covered)', await fs(), await E(() => ({ fsEl: !!document.fullscreenElement, asked: AutoFS.asked })));
  check('the app’s screen box follows the full height', await E(() => Math.abs(document.documentElement.getBoundingClientRect().height - innerHeight) < 2));
  await pg.mouse.click(120, 420); await pg.waitForTimeout(300);
  const pill = await E(() => { const p = document.getElementById('fs-x'); return p && !p.hidden ? p.textContent : null; });
  check('a tap on the map shows EXIT FULL SCREEN', pill === '⤡ EXIT FULL SCREEN', pill);
  check('…a real button, 44 pt tall', (await H.tappable(pg, '#fs-x')).ok && (await E(() => document.getElementById('fs-x').getBoundingClientRect().height)) >= 44);
  await pg.waitForTimeout(4300);
  check('…and it goes away by itself after a few seconds', await E(() => document.getElementById('fs-x').hidden));
  await pg.mouse.click(120, 420); await pg.waitForTimeout(300); await pg.tap('#fs-x'); await pg.waitForTimeout(800);
  check('EXIT FULL SCREEN gives the browser its bar back', !(await fs()));
  await pg.mouse.click(120, 420); await pg.waitForTimeout(2200);
  check('…and the next taps do not take it again during this navigation', !(await fs()));
  await pg.tap('#sr-stop'); await pg.waitForTimeout(2000);
  await navTo(); await pg.tap('#sm-start'); await pg.waitForTimeout(2500);
  check('the next navigation takes the whole screen again', await fs());
  await pg.tap('#sr-stop'); await pg.waitForTimeout(2500);
  check('ending the navigation gives the screen back by itself', !(await fs()));
  // a group ride the leader started: the rider's next tap takes the screen
  await E(() => { const S = __V.S; S.ride = { id: 'r1', name: 'Group', status: 'live', host_id: 'x', radius_ft: 300 }; S.solo = false; S.startedAt = Date.now(); });
  await pg.mouse.click(120, 420); await pg.waitForTimeout(1200);
  check('a group ride under way takes the whole screen on the next tap', await fs());
  await E(() => { __V.S.ride = null; __V.S.startedAt = 0; }); await pg.waitForTimeout(2200);
  check('…and gives it back when the ride is over', !(await fs()));
  // Settings: off
  await E(() => __V.go('settings')); await pg.waitForTimeout(800);
  check('Settings has AUTO FULL SCREEN, on by default', await E(() => { const c = document.getElementById('st-fullscreen'); return !!c && c.checked && /AUTO FULL SCREEN WHEN NAVIGATING OR IN A GROUP RIDE/.test(c.closest('label').textContent); }));
  await E(() => { const c = document.getElementById('st-fullscreen'); c.click(); }); await E(() => __V.go('home')); await pg.waitForTimeout(800);
  await navTo(); await pg.tap('#sm-start'); await pg.waitForTimeout(2500);
  check('switched off, navigation stays in the browser as before (and the choice is kept)', !(await fs()) && (await E(() => localStorage.getItem('st-fullscreen'))) === '0');
  await pg.tap('#sr-stop').catch(() => {});
  check('no page errors', errs.length === 0, errs); await b.close();

  // iPhone: no browser there can do it; a tip, once
  ({ b, pg, errs } = await H.open({ h: 844, fullscreen: true, before: (c) => c.addInitScript(() => { delete Element.prototype.requestFullscreen; delete Element.prototype.webkitRequestFullscreen; Object.defineProperty(Element.prototype, 'requestFullscreen', { value: undefined, configurable: true }); }) })); E = (f, a) => pg.evaluate(f, a);
  await pg.waitForTimeout(1500); await navTo(); await pg.tap('#sm-start'); await pg.waitForTimeout(1500);
  const tip = await E(() => document.getElementById('toast').textContent);
  check('on iPhone it says once how: Share, Add to Home Screen, open from the home screen', /Full screen on iPhone: tap Share ⬆, then “Add to Home Screen”/.test(tip) && (await E(() => localStorage.getItem('fsTipSeen'))) === '1', tip);
  await E(() => { document.getElementById('toast').textContent = ''; }); await pg.mouse.click(120, 420); await pg.waitForTimeout(1500);
  check('…only once', !/Full screen on iPhone/.test(await E(() => document.getElementById('toast').textContent)));
  check('no page errors (iPhone)', errs.length === 0, errs); await b.close();
  const ok = results.filter(Boolean).length; console.log(ok + '/' + results.length + ' passed'); process.exit(ok === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
