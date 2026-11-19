/* ===== VICINITI auto full screen =====
   While navigating or in a group ride that is under way, the app takes the whole screen: the browser's address bar and
   buttons are covered. A tap on the map shows EXIT FULL SCREEN for a few seconds; tapping it gives the browser its bar
   back until the next ride or navigation. When the navigation ends (and no group ride is on) the screen goes back by
   itself. Settings › AUTO FULL SCREEN turns it off.
   Browsers only allow this straight after a tap, so it happens on the tap that starts things (START, READY, a ride
   started by the leader takes the rider's next tap).
   iPhone: no browser there lets a page go full screen (Safari and Chrome alike). The address bar goes away only when
   Viciniti is opened from the home screen (Share › Add to Home Screen); the first time it would have gone full screen,
   the app says so, once. */
(function () {
  'use strict';
  const V = window.__V; if (!V || !V.S || window.AutoFS) return;
  const S = V.S, d = document, root = d.documentElement;
  const ls = { get: (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} } };
  const toast = (t, ms) => { try { V.toast(t, ms); } catch (_) {} };
  const isIOS = /iP(hone|od)/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1 && !root.requestFullscreen);
  const standalone = () => (window.matchMedia && matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches) || navigator.standalone === true;
  const can = () => !!(root.requestFullscreen || root.webkitRequestFullscreen);
  const fsEl = () => d.fullscreenElement || d.webkitFullscreenElement || null;
  const F = window.AutoFS = { mine: false, optOut: false, asked: 0 };

  const on = () => { const el = d.getElementById('st-fullscreen'); return el ? el.checked : ls.get('st-fullscreen') !== '0'; };
  // navigating, or a group ride under way
  const wanted = () => !!(S.nav || d.body.classList.contains('sr-navon') || (S.ride && !S.solo && S.ride.status === 'live' && S.startedAt));
  F.wanted = wanted;

  function enter() {
    if (fsEl() || !can() || !on() || F.optOut) return;
    F.asked++;
    try { const p = (root.requestFullscreen || root.webkitRequestFullscreen).call(root, { navigationUI: 'hide' }); if (p && p.then) p.then(() => { F.mine = true; }, () => {}); else F.mine = true; } catch (_) {}
  }
  function leave() {
    if (!fsEl() || !F.mine) return;
    F.leaving = true;
    try { const p = (d.exitFullscreen || d.webkitExitFullscreen).call(d); if (p && p.catch) p.catch(() => {}); } catch (_) {}
  }
  F.enter = enter; F.leave = leave;

  // iPhone: say once how to get the whole screen there
  function iosTip() {
    if (!isIOS || standalone() || can() || !on() || ls.get('fsTipSeen')) return;
    ls.set('fsTipSeen', '1');
    toast('Full screen on iPhone: tap Share ⬆, then “Add to Home Screen”, and open Viciniti from your home screen. iPhone browsers can’t hide their address bar.', 9000);
  }

  // every tap: if it (or what it started) wants the whole screen, take it now while the tap still counts
  const check = () => { if (wanted()) { if (can()) enter(); else iosTip(); } };
  d.addEventListener('click', (e) => {
    if (e.target && e.target.closest && e.target.closest('#fs-x')) return;
    check(); setTimeout(check, 700); setTimeout(check, 1800);
  }, true);

  // when it is no longer wanted, give the screen back (only if the app took it)
  let was = false;
  setInterval(() => { const w = wanted(); if (was && !w) { leave(); F.optOut = false; } was = w; }, 1000);

  // EXIT FULL SCREEN: shown for a few seconds when the map is tapped in full screen
  let pill = null, hideT = 0;
  function showPill() {
    if (!fsEl()) return;
    if (!pill) { pill = d.createElement('button'); pill.type = 'button'; pill.id = 'fs-x'; pill.textContent = '⤡ EXIT FULL SCREEN'; pill.setAttribute('aria-label', 'Exit full screen and show the browser bar');
      pill.onclick = (e) => { e.stopPropagation(); F.optOut = true; leave(); pill.hidden = true; toast('Full screen is back next ride. Turn it off in Settings.', 2600); };
      d.body.appendChild(pill); }
    pill.hidden = false; clearTimeout(hideT); hideT = setTimeout(() => { if (pill) pill.hidden = true; }, 4000);
  }
  F.showPill = showPill;
  d.addEventListener('click', (e) => { if (fsEl() && e.target && e.target.closest && e.target.closest('#map, #mapwrap') && !e.target.closest('.maplibregl-marker, button')) showPill(); });
  const sync = () => { const f = !!fsEl(); d.body.classList.toggle('fs-on', f); if (!f) { if (F.mine && !F.leaving && wanted()) F.optOut = true; F.mine = false; F.leaving = false; if (pill) pill.hidden = true; }   /* left with the phone's back gesture: not again until the next ride */ try { window.UI2 && UI2.fit && UI2.fit(); } catch (_) {} };
  d.addEventListener('fullscreenchange', sync); d.addEventListener('webkitfullscreenchange', sync);
})();
