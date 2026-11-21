// Auto full screen: after 10 seconds on screen the app takes the whole screen on the next touch; navigation and a group
// ride under way take it straight away; a tap on the map shows EXIT FULL SCREEN; Settings turns it off; iPhone (where no
// browser can) gets a tip. Phone-size touch screen, backend mocked (tests/_phone.js).
const H = require('./_phone.js');
const results = []; const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail) : '')); };
(async () => {
  let { b, pg, errs } = await H.open({ h: 844, fullscreen: true, before: (c) => c.addInitScript(() => { const t = setInterval(() => { if (window.UI2 && UI2.screen === 'home' && !document.body.classList.contains('ui2-auth')) { window.__homeAt = performance.now(); clearInterval(t); } }, 50); }) }); let E = (f, a) => pg.evaluate(f, a);
  const fs = () => E(() => !!document.fullscreenElement && document.body.classList.contains('fs-on'));
  const navTo = async () => { await pg.tap('#sr-btn'); await pg.waitForTimeout(400); await pg.keyboard.type('otay'); await pg.waitForTimeout(2500); await pg.tap('#sr-res [data-go="0"]'); await pg.waitForTimeout(2500); };
  const t0 = Date.now();
  await pg.waitForTimeout(1500);
  await pg.mouse.click(120, 420); await pg.waitForTimeout(800);
  check('a tap in the first seconds does not take the whole screen yet', !(await fs()) && !(await E(() => AutoFS.armed)));
  // the 10 seconds count from when the map is on screen after signing in (the page's own clock)
  const homeAt = await E(() => window.__homeAt || 0);
  await pg.waitForFunction(() => AutoFS.armed, null, { timeout: 16000 }).catch(() => {});
  const armedAfter = Math.round((await E(() => performance.now())) - homeAt);
  check('after about 10 seconds on screen it is ready to take the whole screen…', (await E(() => AutoFS.armed)) && armedAfter >= 9500 && armedAfter < 13000, { armedAfter });
  check('…but browsers need a touch, so nothing changes until then', !(await fs()));
  await pg.mouse.click(120, 420); await pg.waitForTimeout(800);
  check('the next touch takes the whole screen (the browser bar is covered)', await fs());
  check('the app’s screen box follows the full height, and behind the map it is black (no light bars at the sides)', await E(() => Math.abs(document.documentElement.getBoundingClientRect().height - innerHeight) < 2 && getComputedStyle(document.body).backgroundColor === 'rgb(11, 11, 11)'));
  await pg.mouse.click(120, 420); await pg.waitForTimeout(300);
  const pill = await E(() => { const p = document.getElementById('fs-x'); return p && !p.hidden ? p.textContent : null; });
  check('a tap on the map shows EXIT FULL SCREEN', pill === '⤡ EXIT FULL SCREEN', pill);
  check('…a real button, 44 pt tall', (await H.tappable(pg, '#fs-x')).ok && (await E(() => document.getElementById('fs-x').getBoundingClientRect().height)) >= 44);
  await pg.waitForTimeout(4300);
  check('…and it goes away by itself after a few seconds', await E(() => document.getElementById('fs-x').hidden));
  await pg.mouse.click(120, 420); await pg.waitForTimeout(300); await pg.tap('#fs-x'); await pg.waitForTimeout(800);
  check('EXIT FULL SCREEN gives the browser its bar back', !(await fs()));
  await pg.waitForTimeout(11000); await pg.mouse.click(120, 420); await pg.waitForTimeout(1500);
  check('…and it is not taken again by itself after that (not after another 10 seconds either)', !(await fs()) && !(await E(() => AutoFS.armed)));
  await navTo(); await pg.tap('#sm-start'); await pg.waitForTimeout(2500);
  check('starting navigation takes the whole screen again', await fs());
  await pg.tap('#sr-stop'); await pg.waitForTimeout(2500);
  check('ending that navigation gives the screen back (the rider had asked for the bar)', !(await fs()));
  // a group ride the leader started: the rider's next touch takes the screen
  await E(() => { const S = __V.S; S.ride = { id: 'r1', name: 'Group', status: 'live', host_id: 'x', radius_ft: 300 }; S.solo = false; S.startedAt = Date.now(); });
  await pg.waitForTimeout(1200); await pg.mouse.click(120, 420); await pg.waitForTimeout(1200);
  check('a group ride under way takes the whole screen on the next touch', await fs());
  await E(() => { __V.S.ride = null; __V.S.startedAt = 0; });
  check('no page errors', errs.length === 0, errs); await b.close();

  // typing: the 10 seconds do not run while the keyboard is up
  ({ b, pg, errs } = await H.open({ h: 844, fullscreen: true })); E = (f, a) => pg.evaluate(f, a);
  await pg.waitForTimeout(1000); await pg.tap('#sr-btn'); await pg.waitForTimeout(400); await E(() => document.getElementById('sr-q').focus());
  await pg.waitForTimeout(12000);
  check('while typing it does not get ready to take the screen', !(await E(() => AutoFS.armed)));
  await E(() => { document.getElementById('sr-q').blur(); Search && Search.open && document.getElementById('sr-x').click(); });
  await b.close();

  // Settings: off
  ({ b, pg, errs } = await H.open({ h: 844, fullscreen: true })); E = (f, a) => pg.evaluate(f, a);
  await pg.waitForTimeout(1000); await E(() => __V.go('settings')); await pg.waitForTimeout(800);
  check('Settings has AUTO FULL SCREEN, on by default, and says when', await E(() => { const c = document.getElementById('st-fullscreen'); return !!c && c.checked && /AUTO FULL SCREEN AFTER 10 SECONDS, AND WHEN NAVIGATING OR IN A GROUP RIDE/.test(c.closest('label').textContent); }));
  await E(() => document.getElementById('st-fullscreen').click()); await E(() => __V.go('home')); await pg.waitForTimeout(11500);
  await pg.mouse.click(120, 420); await pg.waitForTimeout(800);
  check('switched off: not after 10 seconds…', !(await fs()) && !(await E(() => AutoFS.armed)));
  await navTo(); await pg.tap('#sm-start'); await pg.waitForTimeout(2500);
  check('…nor when navigating (and the choice is kept)', !(await fs()) && (await E(() => localStorage.getItem('st-fullscreen'))) === '0');
  await pg.tap('#sr-stop').catch(() => {});
  check('no page errors (switched off)', errs.length === 0, errs); await b.close();

  // iPhone: no browser there can do it; after 10 seconds a tip, once
  ({ b, pg, errs } = await H.open({ h: 844, fullscreen: true, before: (c) => c.addInitScript(() => { Object.defineProperty(Element.prototype, 'requestFullscreen', { value: undefined, configurable: true }); Object.defineProperty(Element.prototype, 'webkitRequestFullscreen', { value: undefined, configurable: true }); }) })); E = (f, a) => pg.evaluate(f, a);
  const seen = []; await pg.exposeFunction('__ts', (t) => seen.push(t)); await E(() => { const t = document.getElementById('toast'); new MutationObserver(() => { if (!t.hidden) __ts(t.textContent); }).observe(t, { childList: true, attributes: true, subtree: true }); });
  await pg.waitForTimeout(12500);
  const tip = seen.filter((t) => /Full screen on iPhone/.test(t));
  check('on iPhone, after 10 seconds it says once how: Share, Add to Home Screen, open from the home screen', tip.length === 1 && /tap Share ⬆, then “Add to Home Screen”/.test(tip[0]) && (await E(() => localStorage.getItem('fsTipSeen'))) === '1', seen);
  await navTo(); await pg.tap('#sm-start'); await pg.waitForTimeout(1500);
  check('…only once (not again when navigating)', seen.filter((t) => /Full screen on iPhone/.test(t)).length === 1);
  check('no page errors (iPhone)', errs.length === 0, errs); await b.close();
  const ok = results.filter(Boolean).length; console.log(ok + '/' + results.length + ' passed'); process.exit(ok === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
