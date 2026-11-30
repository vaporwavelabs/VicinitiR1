/* ===== RIDANZA UI2: map-first shell ===== */
(function () {
  'use strict';
  const V = window.__V; if (!V || !V.S || window.UI2) return;
  const S = V.S;
  const $ = (q, r) => (r || document).querySelector(q), $$ = (q, r) => Array.from((r || document).querySelectorAll(q));
  const AUTH = ['welcome', 'login', 'forgot', 'signup', 'newpass', 'onboard'];
  const TTL = { create: 'CREATE RIDE', join: 'JOIN RIDE', lobby: 'LOBBY', groups: 'SUB-GROUPS', maps: 'OFFLINE MAPS', rides: 'MY RIDES', riders: 'RIDERS', rollcall: 'ROLL CALL', emergency: 'EMERGENCY', end: 'RIDE SUMMARY', profile: 'PROFILE', settings: 'SETTINGS' };
  const U = window.UI2 = { state: 'peek', screen: null, ownMap: false, headUp: localStorage.getItem('headUp') === '1', rcOn: false, prevCam: null, watch: null };
  const dev = $('#device'); if (!dev) return;
  document.body.classList.add('ui2');
  const toast = (t, ms) => { try { V.toast(t, ms); } catch (_) {} };
  const tap = () => { try { V.fx('tap'); } catch (_) {} };
  const riding = () => document.body.classList.contains('riding');

  /* MONO map look */
  try {
    if (V.HUD_T && !V.HUD_T.includes('mono')) { V.HUD_T.unshift('mono'); V.HUD_N.mono = 'MONO'; if (V.HUD_HELP) V.HUD_HELP.mono = 'Light gray map, white roads, 3D buildings.'; }
    const ht = $('#hud-themes'); if (ht && !ht.querySelector('[data-hudt=mono]')) { const b = document.createElement('button'); b.dataset.hudt = 'mono'; b.textContent = 'MONO'; b.onclick = () => V.setHudTheme('mono', true); ht.prepend(b); }
    // first run of this version starts on the WHITE 3D look
    if (!localStorage.getItem('ui5look')) { localStorage.setItem('ui5look', '1'); V.setHudTheme('clay'); } else V.setHudTheme(S.hudTheme);
  } catch (_) {}

  /* layout: map layer, right rail, bottom sheet */
  const mw = $('#mapwrap'); if (mw) dev.prepend(mw);
  const SV = `viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'`;
  const ICON = {
    ov: `<svg ${SV}><path d='M12 3 2 8l10 5 10-5z'/><path d='m2 13 10 5 10-5'/></svg>`,
    pov: `<svg ${SV}><path d='M3 7.5 12 3l9 4.5-9 4.5z'/><path d='M3 7.5v9L12 21l9-4.5v-9'/><path d='M12 12v9'/></svg>`,
    ori: `<svg ${SV}><circle cx='12' cy='12' r='9.5'/><path d='M12 4.8l2.7 7.2H9.3z' fill='currentColor' stroke='none'/><path d='M12 19.2 9.3 12h5.4z'/></svg>`,
    rc: `<svg ${SV}><circle cx='12' cy='12' r='2.4' fill='currentColor'/><circle cx='12' cy='12' r='6.3'/><circle cx='12' cy='12' r='10' stroke-dasharray='2 3'/></svg>`
  };
  const rail = document.createElement('div'); rail.id = 'rail';
  rail.innerHTML = `<button type='button' id='rl-ov' aria-label='Change map colors'>${ICON.ov}</button><button type='button' id='rl-pov' aria-label='Map view'>${ICON.pov}</button><button type='button' id='rl-ori' aria-label='Orientation'>${ICON.ori}</button><button type='button' id='rl-rc' aria-label='Roll call'>${ICON.rc}</button>`;
  const rec = document.createElement('button'); rec.type = 'button'; rec.id = 'recenter'; rec.textContent = 'RECENTER'; rec.hidden = true;
  const sh = document.createElement('div'); sh.id = 'sheet';
  sh.innerHTML = `<div id='sh-grip'><i></i></div><div id='sh-head'></div><div id='sh-body'></div>`;
  dev.append(rail, rec, sh);
  const G = $('#sh-grip'), H = $('#sh-head'), B = $('#sh-body');
  $$('section.screen', dev).forEach((s) => { if (!AUTH.includes(s.dataset.screen)) B.appendChild(s); });
  // the profile picture sits in the menu's top right corner, and shows only while the menu is pulled up (home and ride)
  const pb = $('#btn-profile'); if (pb) { sh.appendChild(pb); pb.classList.add('u2-prof'); }
  const cf = $('#cw-foot'); if (cf) sh.appendChild(cf);   // create-ride: the Next / Save button stays put under the tiles

  /* SOS confirm: lifted out of the sheet so it is a dialog over the whole screen, not a strip drawn across the open menu */
  (function () {
    const sl = $('#sos-slider'); if (!sl) return;
    dev.appendChild(sl);
    const hd = document.createElement('div'); hd.className = 'sos-hd'; hd.innerHTML = `<b>SEND SOS?</b><small>Every rider in this ride is alerted with your location.</small>`; sl.prepend(hd);
    const lab = $('.slider-track span', sl); if (lab) lab.textContent = 'SLIDE TO SEND';
    // tapping the dimmed area outside the card cancels
    sl.addEventListener('click', (e) => { if (e.target === sl) { const c = $('#sos-cancel'); if (c) c.click(); } });
  })();


  /* units + header */
  const unit = () => (S.units === 'kmh' ? 'KM/H' : 'MPH');
  const spd = () => { const v = (S.me && S.me.speed) || 0; return Math.round(S.units === 'kmh' ? v * 3.6 : v * 2.23694); };
  const dist = (m) => (S.units === 'kmh' ? (m / 1000).toFixed(1) + ' KM' : (m / 1609.344).toFixed(1) + ' MI');
  // roll call during a group ride is a map mode (collapsed sheet, disc on the map), not a full-height panel
  const rcMode = (n) => n === 'rollcall' && !!S.ride && !S.solo;
  function head(n) {
    if (n === 'home' || n === 'ride' || rcMode(n)) {
      H.innerHTML = `<div class='u2h'><b class='u2spd' id='u2-spd'>--</b><span class='u2u' id='u2-u'>${unit()}</span><div class='u2meta'><b id='u2-t'></b><small id='u2-s'></small></div>` + (n === 'home' ? '' : `<button type='button' class='u2sos' id='u2-sosw' role='switch' aria-checked='false' aria-label='SOS menu'><span>SOS</span><i></i></button>`) + `</div>`;
      // the menu opens by tapping the bar or pulling it up (the RIDE button that did the same is gone). In a ride the button is the SOS switch.
      const sw = $('#u2-sosw'); if (sw) { sw.onclick = () => { tap(); if (window.Sos) window.Sos.toggle(); else { const b = $('#btn-sos'); if (b) b.click(); } }; if (window.Sos) window.Sos.paint(); }
    } else {
      H.innerHTML = `<div class='u2h u2g'><b class='u2ttl'>${TTL[n] || String(n).toUpperCase()}</b><button type='button' class='u2x' id='u2-x' aria-label='Close'>✕</button></div>`;
      $('#u2-x').onclick = () => { tap(); V.go(S.startedAt && (S.ride || S.solo) ? 'ride' : 'home'); };
    }
    live();
  }
  function live() {
    const s = $('#u2-spd'); if (!s) return;
    s.textContent = S.me ? spd() : '--'; $('#u2-u').textContent = unit();
    const t = $('#u2-t'), sub = $('#u2-s');
    if (U.screen === 'ride') {
      const nm = S.ride && (S.ride.name || S.ride.title), eta = window.Search && window.Search.eta;
      // navigating: time left where the ride name is, distance and arrival time under it
      if (eta) { t.textContent = eta.t; sub.textContent = eta.s; }
      else { t.textContent = S.solo ? 'JUST RIDE' : String(nm || 'GROUP RIDE').toUpperCase();
        const n = S.members ? S.members.size : 0; sub.textContent = (S.solo ? '' : (n + (n === 1 ? ' RIDER · ' : ' RIDERS · '))) + 'TRIP ' + dist(S.trip || 0); }
      t.classList.toggle('eta', !!eta);
    } else {
      t.textContent = rcMode(U.screen) ? 'ROLL CALL' : 'RIDANZA';
      sub.textContent = !S.me ? 'LOCATING…' : (S.me.acc ? 'GPS ±' + Math.round(S.units === 'kmh' ? S.me.acc : S.me.acc * 3.281) + (S.units === 'kmh' ? ' M' : ' FT') : 'GPS LOCKED');
    }
  }

  /* sheet height */
  const padB = () => parseFloat(getComputedStyle(sh).paddingBottom) || 0;
  const peekH = () => G.offsetHeight + H.offsetHeight + padB();
  // pulled up, the sheet stops short of half the screen so the map stays in view; longer screens scroll inside it
  /* THE APP FITS THE VISIBLE SCREEN.
     Phone browsers have two screen heights: a tall one (toolbars tucked away) and the one you can actually see. After the
     keyboard closes, iPhone browsers can leave anything "fixed to the window" laid out for the tall one while the toolbars
     are back: the bottom of the app (sheet, Next button, MENU) slides under the browser's bar, and taps land on whatever is
     drawn lower down. So nothing here hangs off the browser window: the whole app is one box, anchored at the top, exactly
     as tall as the visible screen (html.u2-fit in ui2.css makes <body> that box and the parent of every "fixed" piece).
     Its height is measured here; while the keyboard is up it holds still, and after the keyboard a browser that suddenly
     claims more room than it had before is not believed. */
  const root = document.documentElement, TOUCH = ('ontouchstart' in window) || (window.matchMedia && window.matchMedia('(pointer:coarse)').matches);
  const KEYS = /^(text|search|email|tel|url|number|password|date|time|datetime-local|)$/i;
  const keysUp = () => { const a = document.activeElement; return !!a && a !== document.body && ((a.tagName === 'INPUT' && KEYS.test(a.getAttribute('type') || '')) || a.tagName === 'TEXTAREA' || a.isContentEditable); };
  let appH = 0, appW = 0, kbRest = 0;
  const VH = U.vh = () => appH || window.innerHeight;
  function fit() {
    const w = Math.round(window.innerWidth), raw = Math.round(window.innerHeight); if (!raw) return false;
    if (w !== appW) { appW = w; appH = 0; kbRest = 0; }          // phone turned or window resized sideways: measure afresh
    if (TOUCH && appH && keysUp()) return false;                  // keyboard up: hold still
    let h = raw; if (TOUCH && kbRest && h > kbRest + 24) h = kbRest;
    if (h === appH) return false;
    appH = h; root.style.setProperty('--app-h', h + 'px'); return true;
  }
  U.fit = fit; fit();
  const fullH = () => Math.max(peekH() + 120, Math.round(VH() * 0.48));
  const halfH = () => Math.round(VH() * 0.5);
  /* Menus pop out. Settings (with the voice choices), profile, my rides, offline maps, join, riders, sub-groups and the ride
     summary are things to read and choose from, not things to watch the map with, so they open over most of the screen
     (the map shows in a dimmed strip above). Everything else keeps the map in view as before. */
  const POP = ['settings', 'profile', 'rides', 'maps', 'join', 'riders', 'groups', 'end'];
  const isPop = U.isPop = () => POP.includes(U.screen), popH = () => Math.round(VH() * 0.9);
  // Settings: VOICE & LANGUAGE at the top jumps straight to the voice choices further down
  document.addEventListener('click', (e) => { if (!e.target.closest || !e.target.closest('#h-voice')) return; try { V.go('settings'); } catch (_) { return; } tap(); setTimeout(() => { const h = $('#st-voice-h'); if (!h) return; const top = h.getBoundingClientRect().top - B.getBoundingClientRect().top + B.scrollTop - 8; B.scrollTop = top; }, 450);
    // the page above the voice section can still grow (the theme picker fills in): land on it again once it has settled
    setTimeout(() => { const h = $('#st-voice-h'); if (!h || U.screen !== 'settings') return; const off = h.getBoundingClientRect().top - B.getBoundingClientRect().top; if (Math.abs(off - 8) > 12) B.scrollTop += off - 8; }, 1500); });
  const fitH = () => { if (U.screen === 'create') return window.innerWidth >= 720 ? VH() - 32 : VH();   // setting up a ride takes the whole screen (2026-11-26)
   if (isPop()) return popH(); const a = $('.screen.active', B); const ch = a ? a.scrollHeight + 24 : 0; return Math.min(fullH(), peekH() + Math.max(120, ch)); };
  /* PHONE HELD SIDEWAYS (wider than tall, under 560px high): the directions sit top centre, search top left, and this bar
     becomes a tab on the right edge that opens into a side panel and closes again. css/landscape.css draws it
     (body.u2-side); here is only the state: whether we are sideways, and how wide the tab or panel is right now. */
  const sideMQ = window.matchMedia ? window.matchMedia('(orientation: landscape) and (max-height: 560px) and (min-width: 560px)') : null;
  const isSide = U.isSide = () => !!(sideMQ && sideMQ.matches) && !document.body.classList.contains('ui2-auth');
  const SIDE_TAB = 176;
  const sideW = U.sideW = () => (U.state === 'peek' ? SIDE_TAB : Math.min(isPop() ? 430 : 380, Math.round(window.innerWidth * 0.5)));
  function applySide() {
    const on = isSide(); document.body.classList.toggle('u2-side', on);
    root.style.setProperty('--side-w', (on ? sideW() : 0) + 'px'); root.style.setProperty('--side-full', (on && U.state !== 'peek' ? sideW() : 0) + 'px');
    return on;
  }
  if (sideMQ) { const ch = () => setTimeout(() => { fit(); typeH(); setState(U.state, false); try { S.map && S.map.resize && S.map.resize(); } catch (_) {} }, 60); if (sideMQ.addEventListener) sideMQ.addEventListener('change', ch); else if (sideMQ.addListener) sideMQ.addListener(ch); }
  function applyH(h, anim) {
    h = Math.round(h); const side = applySide();
    sh.style.transition = anim ? 'height .34s cubic-bezier(.2,.8,.2,1)' : 'none';
    sh.style.height = h + 'px';
    document.documentElement.style.setProperty('--sh-h', h + 'px');
    // the map ends just under the menu's top (28 px under its rounded corners), and never gets shorter than 38% of the
    // screen: a menu taller than that (a screen popped up over the map) covers the rest. U.cover: how much of the map is under the menu.
    const cut = side ? 0 : Math.round(Math.max(0, Math.min(h, VH() * 0.62) - 28));
    if (cut !== U.cut) { U.cut = cut; document.documentElement.style.setProperty('--map-cut', cut + 'px'); }
    U.cover = side ? 0 : Math.max(0, h - cut);
    // sideways the menu is beside the map, not over it: nothing is "tall", and nothing has to step aside
    document.body.classList.toggle('u2-tall', !side && h > VH() * 0.62); document.body.classList.toggle('u2-pop', !side && isPop() && h > VH() * 0.62);
    tight(h);
  }
  // short screen with the sheet up: the side buttons would run into the top ones (profile, chat), so they step aside
  function tight(h) {
    h = h == null ? sh.offsetHeight : h;
    const navOn = document.body.classList.contains('sr-navon'), top = (navOn ? (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--nav-h')) || 120) + 8 : 0) + 126;
    document.body.classList.toggle('u2-tight', !isSide() && VH() - h - 14 - (rail.offsetHeight || 240) < top);
  }
  function setState(st, anim) {
    if (U.screen === 'create') st = 'open';   // the wizard does not collapse: its tiles and button stay on screen
    U.state = st; sh.classList.toggle('open', st !== 'peek');
    if (st !== 'peek' && U.screen === 'ride') refreshMenu();
    const h = st === 'peek' ? peekH() : st === 'half' ? Math.max(peekH() + 120, Math.round(VH() * 0.46)) : fitH();
    applyH(h, anim !== false);
    clearTimeout(U.camT); U.camT = setTimeout(() => cam(true), 140);   // once the map has its new size, put you back in its middle
  }
  function toggle() { tap(); setState(U.state === 'peek' ? 'open' : 'peek'); }
  U.toggle = toggle; U.setState = (st, anim) => setState(st, anim);
  function refreshMenu() { try { const b = $('#btn-menu'); if (b) b.click(); } catch (_) {} }
  let drag = null;
  const down = (e) => { if (e.target.closest('button,input,a,select,textarea,label')) return; drag = { y: e.clientY, h: sh.offsetHeight, t: Date.now(), moved: false }; try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) {} };
  // (sideways the tab opens and closes with a tap, so a drag does nothing)
  /* PULL TO RELOAD: pulling the menu up past its top stretches it a little, and the space that opens under the buttons
     says PULL TO RELOAD, filling as it is pulled; past the mark it says RELEASE TO RELOAD, and letting go reloads the
     app (a home-screen app has no reload button). Only from the menu's bar and grip, so scrolling a list never does it. */
  const PULL_AT = 110, PULL_MAX = 170;
  const pull = document.createElement('div'); pull.id = 'u2-pull'; pull.setAttribute('aria-hidden', 'true'); pull.innerHTML = '<i><svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5"/></svg></i><b>PULL TO RELOAD</b><s><u></u></s>'; sh.appendChild(pull);
  let pullN = 0;
  function pullShow(n) { pullN = n; const k = Math.min(1, n / PULL_AT); pull.classList.toggle('on', n > 6); pull.classList.toggle('armed', k >= 1); pull.style.height = Math.round(n) + 'px';
    pull.querySelector('b').textContent = k >= 1 ? 'RELEASE TO RELOAD' : 'PULL TO RELOAD'; pull.querySelector('u').style.transform = 'scaleX(' + k.toFixed(3) + ')'; pull.querySelector('i').style.transform = 'rotate(' + Math.round(k * 300) + 'deg)';
    if (k >= 1 && !pull._buzz) { pull._buzz = true; try { navigator.vibrate && navigator.vibrate(15); } catch (_) {} } else if (k < 1) pull._buzz = false; }
  U.reload = () => { if (V.beforeReload && V.beforeReload() === false) return false; pull.classList.add('on', 'armed', 'going'); pull.querySelector('b').textContent = 'RELOADING…'; setTimeout(() => { try { location.reload(); } catch (_) {} }, 250); return true; };
  const move = (e) => { if (!drag || U.screen === 'create' || isSide()) return; const dy = drag.y - e.clientY; if (Math.abs(dy) > 6) drag.moved = true; if (!drag.moved) return;
    const cap = isPop() ? popH() : Math.min(fullH(), fitH()), want = drag.h + dy;   // the top of the menu as it opens: the content's height
    if (want > cap) { const n = Math.min(PULL_MAX, (want - cap) * 0.6); applyH(cap + n, false); pullShow(n); }   // rubber band, with the reload hint in the space it opens
    else { if (pullN) pullShow(0); applyH(Math.max(peekH(), want), false); } };
  const up = (e) => { if (!drag) return; const d = drag; drag = null; if (!d.moved) return toggle();
    if (pullN) { const go = pullN >= PULL_AT; pullShow(0); if (go && U.reload()) return; setState('open'); return; } const v = (d.y - e.clientY) / Math.max(1, Date.now() - d.t), h = sh.offsetHeight; let st; if (v > 0.45) st = 'open'; else if (v < -0.45) st = 'peek'; else st = h > (peekH() + fitH()) / 2 ? 'open' : 'peek'; setState(st); };
  [G, H].forEach((el) => { el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', () => { if (drag) { drag = null; if (pullN) pullShow(0); setState(U.state); } }); });
  const refit = () => { fit(); typeH(); setState(U.state, false); };
  window.addEventListener('resize', refit); window.addEventListener('orientationchange', () => setTimeout(refit, 250)); window.addEventListener('pageshow', refit);
  // after the keyboard: put the page back at the top, measure again, and again once the browser's bars have settled
  function settle() { try { window.scrollTo(0, 0); root.scrollTop = 0; document.body.scrollTop = 0; } catch (_) {} refit(); }
  let setT = [];
  document.addEventListener('focusin', () => { setT.forEach(clearTimeout); setT = []; if (TOUCH && keysUp() && appH && !kbRest) kbRest = appH; }, true);
  document.addEventListener('focusout', () => { setT.forEach(clearTimeout); setT = [200, 600, 1500].map((ms) => setTimeout(() => { if (!keysUp()) settle(); }, ms)); }, true);
  setInterval(() => { if (!keysUp() && fit()) { typeH(); setState(U.state, false); } }, 2000);

  /* typing in the sheet: on a phone the keyboard covers the bottom half of the screen, which is where the sheet is, and
     the browser then shoves the whole page about (after which taps can land in the wrong place). So while a text field in
     the sheet has focus, the sheet sits at the top of the screen, like the map search panel, clear of the keyboard. */
  const TYPES = /^(text|search|email|tel|url|number|password|)$/i, vv = window.visualViewport;
  const typing = (e) => !!e && sh.contains(e) && ((e.tagName === 'INPUT' && TYPES.test(e.getAttribute('type') || '')) || e.tagName === 'TEXTAREA');
  function typeH() { const vis = vv ? vv.height : VH(); document.documentElement.style.setProperty('--type-h', Math.max(220, Math.min(330, Math.round(VH() * 0.5), Math.round(vis - 76))) + 'px'); }
  let typeT = 0;
  sh.addEventListener('focusin', (e) => { if (!typing(e.target)) return; clearTimeout(typeT); typeH(); document.body.classList.add('u2-typing'); setTimeout(() => { try { e.target.scrollIntoView({ block: 'nearest' }); } catch (_) {} }, 60); });
  sh.addEventListener('focusout', () => { clearTimeout(typeT); typeT = setTimeout(() => { if (typing(document.activeElement)) return; document.body.classList.remove('u2-typing'); try { window.scrollTo(0, 0); } catch (_) {} setState(U.state, false); }, 160); });
  if (vv) vv.addEventListener('resize', () => { if (document.body.classList.contains('u2-typing')) typeH(); else if (window.scrollY) { try { window.scrollTo(0, 0); } catch (_) {} } });
  U.typing = () => document.body.classList.contains('u2-typing');
  /* SIGN-IN, SIGN-UP AND SETUP SCREENS WITH THE KEYBOARD UP (iPhone).
     These screens are fixed to the whole window. When the keyboard opens, iOS slides the visible part of the page
     instead of shrinking it, and taps can then land lower than the button the rider sees: the form looks fine but
     buttons and fields do not respond. So while the keyboard is up the screen is made exactly the visible area above
     the keyboard (it scrolls inside that), and the focused field is brought into view; when it closes, back to normal. */
  function authFit() {
    const v = window.visualViewport, sc = document.querySelector('#device>section.screen.active');
    if (!sc) return; const auth = document.body.classList.contains('ui2-auth');
    const up = auth && v && v.height < window.innerHeight - 80;   // the keyboard (or a large toolbar change) is taking room
    if (up) { sc.style.top = Math.round(v.offsetTop) + 'px'; sc.style.height = Math.round(v.height) + 'px'; sc.style.bottom = 'auto'; sc.classList.add('u2-kb'); }
    else if (sc.classList.contains('u2-kb')) { sc.style.top = sc.style.height = sc.style.bottom = ''; sc.classList.remove('u2-kb'); try { window.scrollTo(0, 0); } catch (_) {} }
    if (up) { const f = document.activeElement; if (f && sc.contains(f) && /INPUT|TEXTAREA|SELECT/.test(f.tagName)) { try { f.scrollIntoView({ block: 'nearest' }); } catch (_) {} } }
  }
  U.authFit = authFit;
  if (window.visualViewport) { window.visualViewport.addEventListener('resize', authFit); window.visualViewport.addEventListener('scroll', authFit); }
  document.addEventListener('focusin', () => setTimeout(authFit, 350), true);
  document.addEventListener('focusout', () => setTimeout(authFit, 400), true);

  /* map: always on screen */
  const R = Math.PI / 180;
  const hav = (a, c) => { const x = Math.sin((c.latitude - a.lat) * R / 2) ** 2 + Math.cos(a.lat * R) * Math.cos(c.latitude * R) * Math.sin((c.longitude - a.lng) * R / 2) ** 2; return 12742000 * Math.asin(Math.sqrt(x)); };
  const brg = (a, c) => { const l1 = a.lat * R, l2 = c.latitude * R, dn = (c.longitude - a.lng) * R; return (Math.atan2(Math.sin(dn) * Math.cos(l2), Math.cos(l1) * Math.sin(l2) - Math.sin(l1) * Math.cos(l2) * Math.cos(dn)) / R + 360) % 360; };
  const cam = (force) => { try { if (S.me && S.map) V.applyCam(!!force); } catch (_) {} };
  function comp() { const m = S.map && S.map.map, i = $('#rl-ori svg'); if (m && i) i.style.transform = 'rotate(' + (-m.getBearing()) + 'deg)'; }
  function wrap() {
    const m = S.map && S.map.map; if (!m || m.__u2) return; m.__u2 = 1;
    const ease = m.easeTo.bind(m);
    m.easeTo = function (o, ...r) { if (o && o.bearing !== undefined && !o.u2raw) o = Object.assign({}, o, { bearing: U.headUp ? ((S.me && S.me.heading) || 0) : 0 });
      // sideways with the panel open: the rider stays in the middle of the map that is still showing
      if (o && o.padding && isSide() && U.state !== 'peek') o = Object.assign({}, o, { padding: Object.assign({}, o.padding, { right: (o.padding.right || 0) + sideW() }) });
      return ease(o, ...r); };
    m.on('rotate', comp); comp();
    m.on('dragstart', (e) => { if (U.orbit && e && e.originalEvent) { U.orbit = false; syncRail(); } });
    const hud = () => { try { S.map.setHud(S.hudTheme); } catch (_) {} };
    hud(); m.once('load', hud); m.once('idle', hud);
  }
  async function ensureMap() {
    if (S.map || U.mapBusy || riding() || !window.OfflineMap) return;
    // nothing to centre on yet: give the first GPS answer a moment rather than opening on the wrong city
    if (!S.me && !recalled() && U.gpsT && Date.now() - U.gpsT < 3000) return;
    U.mapBusy = true;
    try {
      // open on the rider: the live fix if there is one, else where this phone last was; the fixed fallback is only for a first run with no GPS yet
      const rc = recalled(), c = S.me ? [S.me.lng, S.me.lat] : rc ? [rc.lng, rc.lat] : [-117.16, 32.72];
      const m = await window.OfflineMap.create('map', { center: c, zoom: S.me ? 15.5 : rc ? 14.5 : 11, onlineFallbackUrl: localStorage.getItem('pmtiles') || null });
      if (S.map || riding()) { try { m.remove(); } catch (_) {} }
      else {
        S.map = m; U.ownMap = true;
        try { V.camInit(); } catch (_) {} try { V.setHudTheme(S.hudTheme); } catch (_) {}
        wrap();
        if (S.me) { try { m.setPosition(S.me.lat, S.me.lng, S.me.heading, { trail: false }); } catch (_) {} cam(true); }
      }
    } catch (e) { console.warn('ui2 map', e); }
    U.mapBusy = false;
  }
  function adoptMap() {
    U.ownMap = false;
    try { const r = S.ride; if (r && r.meeting_lat != null) S.map.setMeetingSpot(r.meeting_lat, r.meeting_lng, r.meeting_label || 'MEET'); if (r && r.route_geojson) S.map.setRoute(r.route_geojson); } catch (_) {}
    try { V.camInit(); V.setHudTheme(S.hudTheme); } catch (_) {}
  }
  /* last known position, kept on this phone only, so the map can open where the rider is before GPS answers */
  const recalled = () => { try { const a = JSON.parse(localStorage.getItem('lastPos') || 'null'); if (a && isFinite(a[0]) && isFinite(a[1])) return { lat: a[0], lng: a[1], t: a[2] || 0 }; } catch (_) {} return null; };
  const remember = (lat, lng) => { const now = Date.now(); if (now - (U.remT || 0) < 5000) return; U.remT = now; try { localStorage.setItem('lastPos', JSON.stringify([+lat.toFixed(5), +lng.toFixed(5), now])); } catch (_) {} };
  function startGps() {
    if (U.watch != null || !navigator.geolocation) return; U.gpsT = Date.now();
    // a quick rough answer first (cell / Wi-Fi, or a recent cached fix) so the map can jump to the rider at once, then the precise stream
    try { navigator.geolocation.getCurrentPosition((p) => { if (!U.last) fix(p); }, () => {}, { enableHighAccuracy: false, maximumAge: 120000, timeout: 6000 }); } catch (_) {}
    U.watch = navigator.geolocation.watchPosition(fix, () => {}, { enableHighAccuracy: true, maximumAge: 1000, timeout: 30000 });
  }
  function stopGps() { if (U.watch != null) { navigator.geolocation.clearWatch(U.watch); U.watch = null; } }
  function fix(p) {
    if (riding() || S.watch || S.demo) return;   // in a lobby the app's own watcher only uploads; this one keeps the map marker moving
    const c = p.coords, L = U.last, now = Date.now(), acc = c.accuracy > 0 ? c.accuracy : 9999; let lat = c.latitude, lng = c.longitude, hd = c.heading, v = c.speed;
    if (L) {
      const dt = (now - L.t) / 1000, d = hav(L, c);
      if (acc > 80 && L.acc && acc > L.acc * 2 && dt < 12) return;          // a much worse fix right after a good one is noise (buildings, tunnels)
      if (dt > 0 && dt < 20 && Math.max(0, d - (L.acc < 9999 ? L.acc : 0) - (acc < 9999 ? acc : 0)) / dt > 95) return;   // a move within the two fixes' own error is not a jump                         // a jump no vehicle could make
      if ((v == null || isNaN(v))) v = dt > 0 ? d / dt : 0;
      // standing still, the reading wanders inside its own error: hold the marker steady instead of jittering
      if ((v || 0) < 0.8 && d < Math.max(3, Math.min(acc, 30) * 0.5)) { lat = L.lat; lng = L.lng; v = 0; }
    }
    v = Math.max(0, v || 0);
    if ((hd == null || isNaN(hd)) && L && v > 1) hd = brg(L, c);
    if (hd == null || isNaN(hd)) hd = (S.me && S.me.heading) || 0;
    S.me = { lat, lng, speed: v, heading: hd, acc: c.accuracy, t: now };
    U.last = { lat, lng, t: now, acc, heading: hd }; remember(lat, lng);
    try { if (S.map) S.map.setPosition(lat, lng, hd, { trail: false }); } catch (_) {}
    cam(!U.fixed); if (S.map) U.fixed = true; live();
  }

  /* right rail */
  const OVS = $('#ovsheet');
  function look() {
    const card = OVS && $('.ovs-card', OVS); if (!card || $('.u2-look', card)) return;
    const d = document.createElement('div'); d.className = 'u2-look';
    d.innerHTML = `<div class='ovs-sub'>MAP LOOK</div><div class='ovs-chips'>` + V.HUD_T.map((t) => `<button type='button' data-look='${t}' class='${S.hudTheme === t ? 'on' : ''}'>${V.HUD_N[t] || t}</button>`).join('') + `</div>`;
    const h = $('.ovs-h', card); if (h) h.after(d); else card.prepend(d);
    d.addEventListener('click', (e) => { const b = e.target.closest('[data-look]'); if (!b) return; e.stopPropagation(); V.setHudTheme(b.dataset.look, true); $$('[data-look]', d).forEach((x) => x.classList.toggle('on', x === b)); });
  }
  if (OVS) new MutationObserver(look).observe(OVS, { childList: true });
  function free() { S.camFree = false; S.camFocus = null; try { V.setFollowUI && V.setFollowUI(true); } catch (_) {} cam(true); }
  function endRc() { U.rcOn = false; if (U.prevCam) { S.cam = U.prevCam; U.prevCam = null; } free(); }
  function syncRail() { $('#rl-pov').classList.toggle('on', S.cam === 'chase' || S.cam === 'aerial' || U.orbit); $('#rl-ori').classList.toggle('on', U.headUp); $('#rl-rc').classList.toggle('on', U.rcOn); }
  /* map colors button: each tap steps to the next map look, starting from COLOR-SAFE. Press and hold opens the overlay options. */
  const LOOKS = ['clay', 'coast', 'marina', 'cb', 'mono', 'std', 'day', 'night', 'amber', 'nvg', 'holo', 'infra'];
  const looks = () => { const have = V.HUD_T || []; return LOOKS.filter((t) => have.includes(t)).concat(have.filter((t) => !LOOKS.includes(t))); };
  function nextLook() { const L = looks(); if (!L.length) return; const t = L[(L.indexOf(S.hudTheme) + 1) % L.length]; V.setHudTheme(t); try { S.map && S.map.setHud(t); } catch (_) {} toast((V.HUD_N[t] || t) + ' · ' + (L.indexOf(t) + 1) + '/' + L.length, 1300); }
  (function () {
    const b = $('#rl-ov'); let hold = null, held = false;
    // js/mapview.js: hold = the ring of your 4 themes around this button; tap = SATELLITE / 3D / SIMPLE
    const openMenu = () => { held = true; tap(); if (window.MapView) return MapView.ring(); try { if (V.openOV) V.openOV(); else $('#btn-overlay').click(); } catch (_) {} look(); };
    b.addEventListener('pointerdown', () => { held = false; clearTimeout(hold); hold = setTimeout(openMenu, 650); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach((e) => b.addEventListener(e, () => clearTimeout(hold)));
    b.addEventListener('contextmenu', (e) => e.preventDefault());
    b.onclick = () => { if (held) { held = false; return; } tap(); if (window.MapView) MapView.next(); else nextLook(); };
  })();
  /* Orbit view: the camera circles the rider slowly, tilted, one turn in about 80 seconds. It holds the camera through
     S.camFree, so anything that takes the camera back (locate button, compass, a view change, roll call) ends it. */
  const REDUCED = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches), ORBIT_DPS = 4.5;
  function orbitLoop() {
    if (!U.orbit) return;
    const m = S.map && S.map.map;
    if (!S.camFree || (window.Radial && window.Radial.on)) { U.orbit = false; syncRail(); return; }
    if (m && S.me && S.me.lat != null && performance.now() > (U.orbitAt || 0)) {
      const now = performance.now(), dt = Math.min(0.1, (now - (U.ot || now)) / 1000); U.ot = now;
      U.ob = ((U.ob == null ? m.getBearing() : U.ob) + ORBIT_DPS * dt + 360) % 360;
      // glide the centre toward the rider so it stays smooth while they move
      const k = 1 - Math.exp(-dt * 3), c = U.oc || [S.me.lng, S.me.lat]; U.oc = [c[0] + (S.me.lng - c[0]) * k, c[1] + (S.me.lat - c[1]) * k];
      try { m.jumpTo({ center: U.oc, bearing: U.ob, pitch: 55, zoom: 16.6, padding: { top: 0, bottom: Math.round((U.cover || 0) * 0.9), left: 0, right: 0 } }); } catch (_) {}
    }
    requestAnimationFrame(orbitLoop);
  }
  function setOrbit(on) {
    if (U.orbit === on) return; U.orbit = on; if (!on) return;
    const m = S.map && S.map.map; S.camFocus = null; S.camFree = true; U.ob = null; U.ot = 0; U.oc = S.me ? [S.me.lng, S.me.lat] : null; U.orbitAt = performance.now() + 750;
    try { const flat = (window.MapView && MapView.view !== '3d') || (window.Saver && Saver.save) || (window.Layers && Layers.on && Layers.on.sat); if (m && m.getLayer('buildings-3d') && !flat) m.setLayoutProperty('buildings-3d', 'visibility', 'visible'); } catch (_) {}
    try { if (m && S.me) m.easeTo({ center: [S.me.lng, S.me.lat], pitch: 55, zoom: 16.6, bearing: m.getBearing(), padding: { top: 0, bottom: Math.round((U.cover || 0) * 0.9), left: 0, right: 0 }, duration: 700, u2raw: true }); } catch (_) {}
    requestAnimationFrame(orbitLoop);
  }
  U.setOrbit = setOrbit; U.syncRail = () => syncRail(); U.look = look;
  // view button: bird's-eye → 3D follow → orbit. In roll call it steps the roll call views instead.
  $('#rl-pov').onclick = () => {
    tap(); if (window.Radial && document.body.classList.contains('rd-rc')) { window.Radial.toggle(); syncRail(); return; }
    if (U.rcOn) endRc();
    const order = REDUCED ? ['bird', 'chase', 'aerial'] : ['bird', 'chase', 'aerial', 'orbit'], next = order[(order.indexOf(U.orbit ? 'orbit' : S.cam) + 1) % order.length];
    if (next === 'orbit') { setOrbit(true); toast(S.me ? 'ORBIT VIEW' : 'WAITING FOR GPS', 1100); }
    else { setOrbit(false); S.cam = next; localStorage.setItem('cam', S.cam); free(); toast(S.me ? (S.cam === 'bird' ? 'BIRD’S-EYE VIEW' : S.cam === 'aerial' ? 'AERIAL VIEW' : 'FOLLOW VIEW') : 'WAITING FOR GPS', 1100); }
    syncRail();
  };
  $('#rl-ori').onclick = () => { tap(); U.headUp = !U.headUp; localStorage.setItem('headUp', U.headUp ? '1' : '0'); free(); if (!S.me) { try { S.map.map.easeTo({ bearing: 0, duration: 400 }); } catch (_) {} } toast(U.headUp ? 'HEADING UP' : 'NORTH UP', 1000); syncRail(); if (window.Radial && window.Radial.refresh) window.Radial.refresh(); };
  $('#rl-rc').onclick = () => {
    tap();
    if (!S.ride || S.solo) return toast('ROLL CALL WORKS IN A GROUP RIDE', 1600);
    if (U.rcOn || U.screen === 'rollcall') { endRc(); V.go(S.startedAt ? 'ride' : 'lobby'); }
    else {
      U.rcOn = true; U.prevCam = S.cam; S.cam = 'radius';
      try { if (V.OV && !V.OV.ring) { V.OV.ring = true; if (V.saveOV) V.saveOV(); if (V.applyOV) V.applyOV(); } } catch (_) {}
      free(); V.go('rollcall');
    }
    syncRail();
  };
  rec.onclick = () => { tap(); free(); };

  /* follow the app's screen changes */
  function onScreen(n) {
    const prev = U.screen; U.screen = n;
    const auth = !n || AUTH.includes(n);
    document.body.classList.toggle('ui2-auth', auth); document.documentElement.classList.toggle('u2-fit', !auth); if (!auth) fit();
    document.querySelectorAll('#device>section.screen.u2-kb').forEach((x) => { x.style.top = x.style.height = x.style.bottom = ''; x.classList.remove('u2-kb'); }); setTimeout(() => { try { U.authFit && U.authFit(); } catch (_) {} }, 0);
    liveCls(); document.body.dataset.scr = n || ''; sh.classList.toggle('u2-menu', n === 'home' || n === 'ride');
    if (auth) { stopGps(); return; }
    startGps(); ensureMap();
    if (U.rcOn && n !== 'rollcall' && n !== 'riders') endRc();
    head(n);
    if (n === 'ride' && U.ownMap && S.map) adoptMap();
    B.scrollTop = 0;
    const st = n === 'home' || n === 'ride' || rcMode(n) ? 'peek' : 'open';
    requestAnimationFrame(() => setState(st, !!prev && !AUTH.includes(prev)));
    syncRail();
  }
  const cur = () => { const a = $('.screen.active'); return a ? a.dataset.screen : null; };
  const mo = new MutationObserver(() => { const n = cur(); if (n !== U.screen) onScreen(n); });
  $$('.screen').forEach((s) => mo.observe(s, { attributes: true, attributeFilter: ['class'] }));
  const liveCls = () => document.body.classList.toggle('u2-live', riding() || !!(S.startedAt && (S.ride || S.solo)));
  setInterval(() => {
    liveCls();
    if (!U.screen || AUTH.includes(U.screen)) return;
    wrap(); live();
    if (riding() && !S.me && U.last && Date.now() - U.last.t < 90000) S.me = { lat: U.last.lat, lng: U.last.lng, speed: 0, heading: U.last.heading || 0, acc: U.last.acc, t: U.last.t };
    try { if (S.map && S.map.hud && S.map.hud() !== S.hudTheme && S.map.map.getLayer('bg')) S.map.setHud(S.hudTheme); } catch (_) {}
    rec.hidden = !(S.map && S.camFree);
    tight();
    if (!S.map && !U.mapBusy && !riding()) ensureMap();
    if (!drag) { const h = U.state === 'open' ? fitH() : U.state === 'peek' ? peekH() : null; if (h != null && Math.abs(h - sh.offsetHeight) > 6) applyH(h, true); }
  }, 1000);
  onScreen(cur()); syncRail();
})();
