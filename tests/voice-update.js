// A re-recorded voice must replace the old one on the phone.
// The bug this guards against: on the first load after an update the page is new but the PREVIOUS offline worker still
// answers its requests from its own cache of the old recordings; the background save then stored those old recordings
// under the new cache name, and the rider kept hearing the previous voice. Here a stand-in worker plays both roles.
const H = require('./_phone.js'); const fs = require('fs'), path = require('path');
const results = []; const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail) : '')); };
(async () => {
  // the names must agree, or the worker would never be believed
  const pj = fs.readFileSync(path.join(__dirname, '..', 'js', 'piper.js'), 'utf8'), sw = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  const cName = (/const CACHE = '([^']+)'/.exec(pj) || [])[1], aName = (/AUDIO='([^']+)'/.exec(sw) || [])[1];
  check('the page and the offline worker name the same set of recordings, and the worker answers when asked which it serves', !!cName && cName === aName && /addEventListener\('message'/.test(sw) && /postMessage\(AUDIO\)/.test(sw), { page: cName, worker: aName });

  let served = 'OLD';   // what "the site" hands out for a G-Thang clip: first the previous recording, then the new one
  const { b, pg, errs } = await H.open({ before: async (ctx) => {
    await ctx.route('**/audio/gthang/*.mp3', (r) => r.fulfill({ status: 200, contentType: 'audio/mpeg', body: Buffer.from(served + ' recording of ' + path.basename(new URL(r.request().url()).pathname)) }));
    await ctx.addInitScript(() => {
      // a stand-in for the browser's service worker link: first "the previous version's worker" (it does not answer)
      const L = []; window.__sw = { ctl: { postMessage() {} }, change(next) { this.ctl = next; L.forEach((f) => f()); } };
      Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { get controller() { return window.__sw.ctl; }, addEventListener: (n, f) => { if (n === 'controllerchange') L.push(f); }, register: () => Promise.reject(new Error('blocked in tests')), ready: new Promise(() => {}), getRegistration: () => Promise.resolve(null) } });
      try { localStorage.setItem('voicePack', 'gthang'); localStorage.setItem('voiceLang', 'english'); } catch (_) {}
    });
  } });
  const E = (f, a) => pg.evaluate(f, a);
  const cached = () => E(async () => { const c = await caches.open(Piper.CACHE), ks = await c.keys(), out = []; for (const k of ks) { if (!/\/audio\/gthang\//.test(k.url)) continue; out.push((await (await c.match(k)).text()).slice(0, 3)); } return { n: out.length, old: out.filter((x) => x === 'OLD').length, fresh: out.filter((x) => x === 'NEW').length, name: Piper.CACHE }; });
  // by now the background save has run (4 s after start) with the previous worker still in charge
  await pg.waitForTimeout(3500);
  const c1 = await cached(), f1 = await E(() => Piper.fresh());
  check('while the previous version’s worker is still answering, nothing it hands back is kept (the old recordings used to be saved again here)', f1 === false && c1.n === 0 && c1.name === cName, { workerCurrent: f1, kept: c1 });
  // a line is needed right now: it may play from memory, but it is still not kept
  await E(async () => { await Piper.packLoad(); await Piper.has('start_trip_01', 'gthang'); });
  const m1 = await E(() => [...Piper.clips.keys()].filter((k) => /^gthang\//.test(k)).length), c2 = await cached();
  check('a clip needed in that moment is used but not stored', m1 >= 1 && c2.n === 0, { inMemory: m1, kept: c2 });
  // the new worker takes over (it answers with the same name), and the site now has the new recording
  served = 'NEW';
  await E(() => { window.__sw.change({ postMessage(msg, ports) { if (msg && msg.viciniti === 'audio?') ports[0].postMessage(Piper.CACHE); } }); });
  const m2 = await E(() => [...Piper.clips.keys()].filter((k) => /^gthang\//.test(k)).length);
  for (let i = 0; i < 80 && (await cached()).n < 50; i++) await pg.waitForTimeout(500);   // the background save starts when the phone is idle
  const c3 = await cached(), f3 = await E(() => Piper.fresh());
  check('when the new worker takes over, what was held in memory is let go', m2 === 0, m2);
  check('and the rider’s voice is saved again through it: every stored clip is the NEW recording, none is the old one', f3 === true && c3.n >= 20 && c3.old === 0 && c3.fresh === c3.n, { workerCurrent: f3, kept: c3 });
  const again = await E(async () => { const u = await Piper.has('start_trip_01', 'gthang'); const c = await caches.open(Piper.CACHE), k = (await c.keys()).find((x) => /gthang\/start_trip_01\.mp3/.test(x.url)); return { ok: u, text: k ? (await (await c.match(k)).text()).slice(0, 3) : null }; });
  check('the clip that was first heard in the old voice now comes from the new recording', again.ok && again.text === 'NEW', again);
  check('no page errors', errs.length === 0, errs); await b.close();

  /* ================= menus pop out; the voice choices are a readable list ================= */
  const o = await H.open({ h: 753 }); const pg2 = o.pg, E2 = (f, x) => pg2.evaluate(f, x);
  const geo = () => E2(() => { const r = (q) => { const e = document.querySelector(q); if (!e) return null; const x = e.getBoundingClientRect(); return [Math.round(x.left), Math.round(x.top), Math.round(x.width), Math.round(x.height)]; }; return { scr: UI2.screen, st: UI2.state, sheet: r('#sheet'), body: r('#sh-body'), vh: UI2.vh(), pop: document.body.classList.contains('u2-pop'), dim: getComputedStyle(document.getElementById('mapwrap'), '::after').backgroundColor, x: r('#u2-x') }; });
  await pg2.evaluate(() => UI2.setState('open')); await pg2.waitForTimeout(500); await pg2.tap('[data-screen=home] [data-go=settings]'); await pg2.waitForTimeout(900);
  const g1 = await geo(), xTap = await H.tappable(pg2, '#u2-x');
  check('SETTINGS pops out over most of the screen (nine tenths), with the map dimmed in a strip above and the ✕ in reach', g1.scr === 'settings' && g1.pop && Math.abs(g1.sheet[3] - Math.round(g1.vh * 0.9)) <= 2 && g1.sheet[1] + g1.sheet[3] === g1.vh && g1.body[3] > g1.vh * 0.7 && /rgba\(0, 0, 0, 0\.4/.test(g1.dim) && xTap.ok, g1);
  await pg2.evaluate(() => __V.go('home')); await pg2.waitForTimeout(500); await pg2.evaluate(() => UI2.setState('open')); await pg2.waitForTimeout(400); await pg2.tap('#h-voice'); await pg2.waitForTimeout(900);
  const document_has_setvoice = await E2(() => !!document.getElementById('set-voice'));
  const v1 = await E2(() => { const b = document.getElementById('sh-body').getBoundingClientRect(), h = document.getElementById('st-voice-h').getBoundingClientRect(), rows = Array.from(document.querySelectorAll('#st-vpack button')).map((x) => { const r = x.getBoundingClientRect(); return { t: x.textContent.trim(), w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top), on: x.classList.contains('on'), pressed: x.getAttribute('aria-pressed') }; }); return { head: Math.round(h.top - b.top), rows, bodyW: Math.round(b.width), lang: document.querySelectorAll('#st-vlang button').length }; });
  check('VOICE on the home screen opens Settings at the voice section (the VOICE & LANGUAGE button in Settings is gone)', v1.head >= 0 && v1.head <= 40 && !document_has_setvoice, v1.head);
  check('the voices are a list: one full-width row each (STANDARD, GEN Z, G-THANG: Piper voices only), thumb-sized, stacked, the chosen one marked, each saying what kind of voice it is', v1.rows.length === 8 && /^G-THANG · HER/.test(v1.rows[3].t) && /^CARRIE/.test(v1.rows[4].t) && /^LUANNE/.test(v1.rows[5].t) && /^PATHFINDER/.test(v1.rows[6].t) && /^YELENA/.test(v1.rows[7].t) && /Female/.test(v1.rows[4].t) && /^STANDARD/.test(v1.rows[0].t) && /^GEN Z/.test(v1.rows[1].t) && /^G-THANG/.test(v1.rows[2].t) && /same voice/.test(v1.rows[0].t) && /One voice for everything, street names included/.test(v1.rows[2].t) && v1.rows.every((r) => r.w >= v1.bodyW - 80 && r.h >= 56) && [1, 2].every((i) => v1.rows[i].top > v1.rows[i - 1].top + 50) && v1.rows.filter((r) => r.on && r.pressed === 'true').length === 1 && v1.rows[0].on, v1.rows);
  await E2(() => document.querySelector('#st-vpack [data-p=genz]').scrollIntoView({ block: 'center' })); await pg2.tap('#st-vpack [data-p=genz]'); await pg2.waitForTimeout(700);
  const v2 = await E2(() => ({ pack: Piper.pack, on: document.querySelector('#st-vpack [data-p=genz]').classList.contains('on'), level: !document.getElementById('st-vlevel-row').hidden, prev: !document.getElementById('st-vprev-row').hidden }));
  check('tapping a row chooses that voice and shows its own options (intensity, preview) right under the list', v2.pack === 'genz' && v2.on && v2.level && v2.prev, v2);
  await pg2.screenshot({ path: path.join(__dirname, 'shots', 'voice-menu.png') });
  await E2(() => Piper.setPack('standard'));
  await pg2.tap('#u2-x'); await pg2.waitForTimeout(700);
  const g2 = await geo();
  check('✕ closes it: back to the map with the bar at the bottom', g2.scr === 'home' && g2.st === 'peek' && !g2.pop && g2.sheet[3] < 140, g2);
  const sizes = {}; for (const n of ['profile', 'rides', 'maps', 'join', 'lobby', 'create']) { await E2((k) => __V.go(k), n); await pg2.waitForTimeout(700); const g = await geo(); sizes[n] = [Math.round(100 * g.sheet[3] / g.vh), g.pop]; }
  check('profile, my rides, offline maps and join pop out the same way; the lobby and create-ride keep the map in view', ['profile', 'rides', 'maps', 'join'].every((n) => sizes[n][0] >= 89 && sizes[n][0] <= 91 && sizes[n][1]) && sizes.lobby[0] <= 50 && !sizes.lobby[1] && sizes.create[0] === 50 && !sizes.create[1], sizes);
  check('no page errors (menus)', o.errs.length === 0, o.errs); await o.b.close();
  if (results.includes(false)) process.exit(1);
})().catch((e) => { console.log('FATAL', e.message.slice(0, 900)); process.exit(1); });
