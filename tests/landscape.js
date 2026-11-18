// Phone held sideways (landscape): directions top centre, search top left, the menu a tab on the right edge that opens
// into a side panel and closes again. 956 x 370 is the owner's phone on its side with the browser bar showing.
const H = require('./_phone.js'); const path = require('path'); const SHOTS = path.join(__dirname, 'shots');
const results = []; const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail) : '')); };
const PARTS = [['sheet', '#sheet'], ['search', '#sr-btn'], ['prof', '.u2-prof'], ['chat', '#gc-btn'], ['rail', '#rail'], ['locate', '#gc-me'], ['nav', '#sr-nav'], ['stop', '#sr-stop'], ['sosw', '#u2-sosw'], ['grip', '#sh-grip'], ['orb', '#orb svg'], ['eta', '#ls-eta']];
(async () => {
  const { b, ctx, pg, errs } = await H.open({ before: async (c) => { await c.addInitScript(() => { try { localStorage.setItem('crashDetect', '0'); } catch (_) {} }); } });
  const E = (f, a) => pg.evaluate(f, a);
  const geo = (list) => E((ls) => { const o = { side: document.body.classList.contains('u2-side'), tall: document.body.classList.contains('u2-tall'), state: UI2.state, vw: innerWidth, vh: innerHeight, sideW: getComputedStyle(document.documentElement).getPropertyValue('--side-w').trim() }; for (const [k, s] of ls) { const e = document.querySelector(s); if (!e || e.hidden || getComputedStyle(e).display === 'none') { o[k] = null; continue; } const r = e.getBoundingClientRect(); o[k] = [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; } return o; }, list || PARTS);
  const hit = (a, c) => a && c && a[0] < c[0] + c[2] && c[0] < a[0] + a[2] && a[1] < c[1] + c[3] && c[1] < a[1] + a[3];
  const clashes = (g, keys) => { const out = []; for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) if (hit(g[keys[i]], g[keys[j]])) out.push(keys[i] + '×' + keys[j]); return out; };
  const inside = (g, keys) => keys.filter((k) => g[k] && (g[k][0] < 0 || g[k][1] < 0 || g[k][0] + g[k][2] > g.vw + 1 || g[k][1] + g[k][3] > g.vh + 1));
  const taps = async (sels) => { const bad = []; for (const s of sels) { const t = await H.tappable(pg, s); if (!t.ok) bad.push(s + ': ' + t.why); } return bad; };

  const p0 = await geo();
  check('held upright nothing changes: no sideways layout, the bar across the bottom', !p0.side && p0.sheet[0] === 0 && p0.sheet[2] === p0.vw && p0.sheet[1] + p0.sheet[3] === p0.vh, { side: p0.side, sheet: p0.sheet });

  await E(() => { const S = __V.S, me = S.user.id; S.demo = false; S.sim = null; S.solo = false;
    S.ride = { id: '22222222-2222-4222-8222-222222222222', name: 'Kanto Boys Run', code: 'KNT1', host_id: me, status: 'live', radius_ft: 300, meeting_lat: 32.6401, meeting_lng: -116.9716, meeting_label: 'South Bay Expressway' };
    S.members.clear(); S.members.set(me, { user_id: me, role: 'host', status: 'synced', profile: { display_name: 'Tess' } }); S.members.set('r2', { user_id: 'r2', role: 'rider', status: 'synced', profile: { display_name: 'Rico' } }); __V.startRideUI(); });
  await pg.waitForTimeout(2500);
  await E(() => __V.setTarget({ lat: 32.6235, lng: -116.9665, label: 'Otay Ranch Town Center', kind: 'search' })); await pg.waitForFunction(() => __V.S.navInfo && !document.getElementById('sr-nav').hidden, null, { timeout: 12000 });
  await E(() => { const S = __V.S, st = { type: 'fork', mod: 'slight left', name: 'Caminito de la Cruz' }, nx = { type: 'turn', mod: 'right', name: 'Caminito Trinidad' }; S.nav = { rt: { direct: false, steps: [st, nx] }, i: 0, update: () => ({ step: st, toNext: 18, remaining: 3700, eta: 360, off: false, prompt: null, phase: null, arrived: false, street: '' }) }; });
  await ctx.setGeolocation({ latitude: 32.64014, longitude: -116.9716 }); await pg.waitForTimeout(1500);

  /* ---------- turn the phone ---------- */
  await pg.setViewportSize({ width: 956, height: 370 }); await pg.waitForTimeout(1200);
  const c = await geo(), ALL = ['sheet', 'search', 'prof', 'chat', 'rail', 'locate', 'nav'];
  check('turned sideways, the layout switches', c.side && !c.tall && c.state === 'peek', { side: c.side, state: c.state });
  check('the directions take the top middle, compact: one row for the arrow, distance and street, the next turn under it', c.nav && c.nav[1] <= 10 && c.nav[3] <= 100 && Math.abs(c.nav[0] + c.nav[2] / 2 - c.vw / 2) <= 4 && c.nav[2] >= 380, c.nav);
  const row = await E(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(); const d = r('#sr-dist'), n = r('#sr-name'), a = r('#sr-act'); return { sameRow: Math.abs((d.top + d.height / 2) - (a.top + (n.bottom - a.top) / 2)) < 12, dist: document.getElementById('sr-dist').textContent, act: document.getElementById('sr-act').textContent, name: document.getElementById('sr-name').textContent, then: document.getElementById('sr-then').innerText.replace(/\s+/g, ' ').trim(), cut: document.getElementById('sr-name').scrollWidth > document.getElementById('sr-name').clientWidth + 1 }; });
  check('it still reads distance, KEEP LEFT ON, the street name, then the next turn', row.sameRow && /FT|MI/.test(row.dist) && row.act === 'KEEP LEFT ON' && row.name === 'CAMINITO DE LA CRUZ' && !row.cut && row.then === 'THEN RIGHT TURN ON CAMINITO TRINIDAD', row);
  check('search is at the upper left', c.search[0] <= 14 && c.search[1] <= 12, c.search);
  check('no bar and no picture button: the map buttons sit in a row at the top right (layers, 3D, orientation), chat under them', !c.prof && c.rail[2] > c.rail[3] * 2.5 && c.rail[1] <= 14 && c.rail[0] + c.rail[2] >= c.vw - 20 && (await E(() => getComputedStyle(document.getElementById('sheet')).visibility)) === 'hidden' && (await E(() => getComputedStyle(document.getElementById('rl-rc')).display)) === 'none' && c.chat[1] > c.rail[1] + c.rail[3] && !c.locate, { rail: c.rail, chat: c.chat });
  check('the ride circle is in the bottom right corner; time and distance left are on one line at the bottom centre', c.orb && c.orb[0] + c.orb[2] >= c.vw - 24 && c.orb[1] + c.orb[3] >= c.vh - 70 && c.orb[2] >= 140 && c.eta && Math.abs(c.eta[0] + c.eta[2] / 2 - c.vw / 2) <= 4 && c.eta[1] + c.eta[3] >= c.vh - 14 && c.eta[3] <= 30 && /^\d+ MIN · [\d.]+ (MI|FT) · \d{1,2}:\d\d (AM|PM)$/.test(await E(() => document.getElementById('ls-eta').textContent)), { orb: c.orb, eta: c.eta });
  const ALL2 = ['search', 'chat', 'rail', 'nav', 'orb', 'eta'];
  check('nothing overlaps and nothing hangs off the screen', clashes(c, ALL2).length === 0 && inside(c, ALL2).length === 0, { clashes: clashes(c, ALL2), off: inside(c, ALL2) });
  { const n = await E(() => { const r = (e) => { if (!e || e.hidden || getComputedStyle(e).display === 'none') return null; const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; };
      const ch = document.getElementById('ow-chip'); ch.hidden = false; if (!ch.textContent.trim()) ch.textContent = 'LIVE LINK DOWN · UPDATING EVERY 6 s'; ch.classList.add('ow-warn');
      return { chip: r(ch), me: r(document.querySelector('#map .me-mark')), nav: r(document.getElementById('sr-nav')), rail: r(document.getElementById('rail')), orb: r(document.querySelector('#orb svg')) }; });
    check('a "live link down" notice sits just under the directions, clear of the rider\'s arrow, the map buttons and the circle', n.chip && n.me && n.chip[1] >= n.nav[1] + n.nav[3] && n.chip[1] <= n.nav[1] + n.nav[3] + 24 && !hit(n.chip, n.me) && !hit(n.chip, n.rail) && !hit(n.chip, n.orb), n); }
  let bad = await taps(['#sr-btn', '#sr-stop', '#gc-btn', '#rl-ov', '#rl-pov', '#rl-ori', '#orb']);
  check('every button can be tapped', bad.length === 0, bad);
  await pg.screenshot({ path: path.join(SHOTS, 'landscape-closed.png') });

  /* ---------- the circle: tap for the next view ---------- */
  const views = []; for (let k = 0; k < 4; k++) { views.push(await E(() => Orb.mode + ':' + document.getElementById('orb-cap').innerText.replace(/\n+/g, ' '))); await pg.tap('#orb'); await pg.waitForTimeout(250); }
  check('tapping the circle steps through speed, compass, leader (with the distance to the leader) and the group radius (riders in it)', views.length === 4 && /^speed:$/.test(views[0]) && /^compass:(N|NE|E|SE|S|SW|W|NW) \d+° \d+ MPH$/.test(views[1]) && /^leader:(\d+ FT TO \w+|YOU ARE LEADING)$/.test(views[2]) && /^radius:\d IN RADIUS/.test(views[3]) && (await E(() => Orb.mode)) === 'speed', views);
  check('the view chosen is kept on the phone', (await E(() => { Orb.next(); return localStorage.getItem('orbMode'); })) === 'compass');
  await E(() => { Orb.mode = 'speed'; Orb.draw(); });

  /* ---------- swipe the circle: the menu ---------- */
  { const ob = await E(() => { const r = document.getElementById('orb').getBoundingClientRect(); return [r.left + r.width / 2, r.top + 60]; });
    await E(([x, y]) => { const o = document.getElementById('orb'), ev = (t, X) => o.dispatchEvent(new PointerEvent(t, { bubbles: true, clientX: X, clientY: y, pointerId: 7, pointerType: 'touch', isPrimary: true })); ev('pointerdown', x); ev('pointermove', x - 15); ev('pointermove', x - 60); ev('pointerup', x - 60); }, ob); }
  await pg.waitForTimeout(900);
  const o = await geo();
    check('swiping the circle opens the menu as a side panel down the right edge, the height of the screen (SOS inside, the profile picture in its top right corner)', o.state === 'open' && o.sheet[0] + o.sheet[2] === o.vw && o.sheet[2] >= 360 && o.sheet[1] <= 10 && o.sheet[3] >= o.vh - 20 && (!o.orb || o.orb[2] === 0) && o.sosw && (await E(() => { const e = document.querySelector('#btn-riders'), r = e && e.getBoundingClientRect(), pf = (() => { const p = document.querySelector('#sheet .u2-prof'), q = p && p.getBoundingClientRect(), s = document.getElementById('sheet').getBoundingClientRect(); return !!p && getComputedStyle(p).display !== 'none' && q.right <= s.right && q.left > s.left && q.top >= s.top && q.top < s.top + 80; })(); return document.getElementById('sh-body').offsetHeight > 150 && !!r && r.width > 0 && pf && /HIDE/.test(getComputedStyle(document.getElementById('sh-grip'), '::after').content); })), o.sheet);
  check('the directions move over to the middle of the map that is still showing; the map buttons step left of the panel', o.nav[0] + o.nav[2] <= o.sheet[0] - 50 && Math.abs(o.nav[0] + o.nav[2] / 2 - o.sheet[0] / 2) <= 4 && o.rail[0] + o.rail[2] <= o.sheet[0], { nav: o.nav, rail: o.rail, sheet: o.sheet });
  bad = await taps(['#sr-btn', '#sr-stop', '#gc-btn', '#rl-ov', '#u2-sosw', '#sh-grip', '#btn-riders']);
  check('every button can still be tapped, and the menu scrolls', bad.length === 0 && (await E(() => { const B = document.getElementById('sh-body'); return B.scrollHeight > B.clientHeight; })), bad);
  // a camera move asked for with no room on the right gets the panel's width added (read back from the map itself)
  const pad = await E(() => { const m = __V.S.map.map; __V.S.camFree = true; m.easeTo({ center: [-116.9716, 32.6401], padding: { top: 0, bottom: 0, left: 0, right: 0 }, duration: 0 }); return { right: Math.round(m.getPadding().right), w: UI2.sideW() }; });
  await pg.screenshot({ path: path.join(SHOTS, 'landscape-open.png') });
  await pg.tap('#sh-grip'); await pg.waitForTimeout(800);
  const c2 = await geo();
  check('HIDE closes it: the circle is back', c2.state === 'peek' && c2.orb && c2.orb[2] >= 140 && Math.abs(c2.nav[0] + c2.nav[2] / 2 - c2.vw / 2) <= 4, { sheet: c2.sheet, orb: c2.orb });

  /* ---------- the other things that open ---------- */
  await E(() => UI2.setState('open')); await pg.waitForTimeout(700); await pg.tap('#u2-sosw'); await pg.waitForTimeout(700);
  const s = await geo([['c1', '#sos-menu .so-911'], ['c2', '#sos-menu .so-less'], ['sheet', '#sheet'], ['sosw', '#u2-sosw'], ['knob', '#so-knob']]);
  bad = await taps(['#so-knob', '[data-so=lost]', '[data-so=wait]', '[data-so=mech]', '[data-so=contact]', '#u2-sosw']);
  check('the SOS menu fits sideways: the 911 slide and the four options side by side, all on screen, the switch still in reach', s.c1 && s.c2 && s.c1[1] >= 0 && s.c2[1] >= 0 && s.c1[1] + s.c1[3] <= s.vh && s.c2[1] + s.c2[3] <= s.vh && s.c2[0] >= s.c1[0] + s.c1[2] && s.c2[0] + s.c2[2] <= s.sheet[0] && bad.length === 0, { c1: s.c1, c2: s.c2, bad });
  await pg.screenshot({ path: path.join(SHOTS, 'landscape-sos.png') });
  await pg.tap('#u2-sosw'); await pg.waitForTimeout(500); await E(() => UI2.setState('peek')); await pg.waitForTimeout(600);
  await pg.tap('#sr-btn'); await pg.waitForTimeout(700);
  const sp = await geo([['pan', '#sr-pan'], ['sheet', '#sheet'], ['q', '#sr-q']]);
  check('search opens as a column on the left, on screen, with your places (home, work) listed', sp.pan && sp.pan[0] <= 12 && sp.pan[1] + sp.pan[3] <= sp.vh && sp.pan[0] + sp.pan[2] < sp.vw - 160 && sp.q && /YOUR PLACES/.test(await E(() => document.getElementById('sr-res').innerText)), sp.pan);
  await E(() => { document.activeElement && document.activeElement.blur(); Search.pick && 0; document.getElementById('sr-x').click(); }); await pg.waitForTimeout(600);
  await E(() => { if (window.Search && document.body.classList.contains('sr-open')) document.getElementById('sr-x').click(); __V.go('settings'); }); await pg.waitForTimeout(900);
  const st = await geo([['sheet', '#sheet'], ['x', '#u2-x'], ['body', '#sh-body']]);
  check('SETTINGS opens in the same side panel (a little wider), full height, with its ✕', st.state === 'open' && st.sheet[2] >= 400 && st.sheet[0] + st.sheet[2] === st.vw && st.sheet[3] >= st.vh - 20 && st.x && st.body[3] > 200 && (await H.tappable(pg, '#u2-x')).ok, st.sheet);
  await pg.tap('#u2-x'); await pg.waitForTimeout(700);

  /* ---------- and back upright ---------- */
  await pg.setViewportSize({ width: 390, height: 664 }); await pg.waitForTimeout(1200);
  const p1 = await geo();
  check('turned upright again everything goes back: the bar across the bottom, the directions across the top', !p1.side && p1.sheet[0] === 0 && p1.sheet[2] === p1.vw && p1.sheet[1] + p1.sheet[3] === p1.vh && p1.nav[2] > 360 && p1.rail[3] > p1.rail[2] * 3 && p1.sideW === '0px', { side: p1.side, sheet: p1.sheet, nav: p1.nav, rail: p1.rail });
  check('the camera keeps the rider in the part of the map that shows when the panel is open', pad.right === pad.w && pad.w >= 360, pad);
  check('no page errors', errs.length === 0, errs); await b.close();
  if (results.includes(false)) process.exit(1);
})().catch((e) => { console.log('FATAL', e.message.slice(0, 900)); process.exit(1); });
