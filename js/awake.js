/* ===== RIDANZA keeps the screen on =====
   The phone must not dim or lock while the rider is using the map on the move. The screen is kept on while any of
   these is true (Settings › KEEP SCREEN ON, on by default):
     - navigating to somewhere
     - a ride is under way (group or solo)
     - the phone is moving (5 mph or more), until it has been still for 2 minutes
     - waiting in a ride's lobby around its time (checked in, or from an hour before check-in)
   Browsers drop the hold whenever the app leaves the screen, so it is taken again each time the app comes back, and
   again if the phone lets go of it. Needs the Screen Wake Lock feature (Android Chrome; iPhone from iOS 16.4). A phone
   in Low Power Mode may refuse: the app says so once. */
(function () {
  'use strict';
  const V = window.__V; if (!V || !V.S || window.Awake) return;
  const S = V.S, d = document;
  const A = window.Awake = { lock: null, held: false, asked: 0, refused: 0, can: 'wakeLock' in navigator };
  const on = () => { const el = d.getElementById('st-wake'); let v = null; try { v = localStorage.getItem('st-wake'); } catch (_) {} return el ? el.checked : v !== '0'; };
  let movedAt = 0;
  A.wanted = () => {
    if (!on()) return false;
    const now = Date.now(), me = S.me;
    if (me && now - (me.t || 0) < 6000 && (me.speed || 0) >= 2.2) movedAt = now;
    const nav = !!(S.nav || S.target || d.body.classList.contains('sr-navon'));
    const riding = !!((S.ride && S.ride.status === 'live' && S.startedAt) || (S.solo && S.startedAt) || d.body.classList.contains('riding'));
    // waiting in a ride's lobby around its time (checked in, or from an hour before check-in): a phone that locks itself
    // stops sharing, and the group sees the rider drop off the map
    const r = S.ride, mem = r && S.user && S.members ? S.members.get(S.user.id) : null, t0 = 0;
    // IN A RIDE SESSION (2026-11-26): while the app is open in a ride (its lobby, or under way) and the rider has not
    // left it, the screen stays on, whatever the time. An ended or cancelled ride lets it go.
    const lobby = !!(r && !S.demo && (r.status === 'scheduled' || r.status === 'live') && mem && mem.status !== 'left' && S.leftRideId !== r.id && mem.rsvp !== 'cancelled');
    A.lobbyOnly = lobby && !(nav || riding || now - movedAt < 120000);   // only waiting: if the phone says no, nothing is said (it would cover the lobby's own messages)
    return nav || riding || lobby || now - movedAt < 120000;
  };
  async function take() {
    if (!A.can || A.lock || A.busy || d.visibilityState !== 'visible') return;
    A.busy = true; A.asked++;
    try {
      const w = await navigator.wakeLock.request('screen');
      A.lock = w; A.held = true;
      w.addEventListener('release', () => { if (A.lock === w) { A.lock = null; A.held = false; } });   // the phone let go (app hidden, battery saver): taken again on the next check
    } catch (e) {
      A.refused++; A.err = String((e && e.name) || e);
      if (!A.told && !A.lobbyOnly && d.visibilityState === 'visible') { A.told = true; try { V.toast('Your phone would not keep the screen on (Low Power Mode or battery saver can block it).', 5000); } catch (_) {} }
    } finally { A.busy = false; }
  }
  function drop() { const w = A.lock; if (!w) return; A.lock = null; A.held = false; try { w.release(); } catch (_) {} }
  A.check = () => { if (A.wanted()) take(); else drop(); };
  setInterval(A.check, 2000);
  d.addEventListener('visibilitychange', () => { if (d.visibilityState === 'visible') setTimeout(A.check, 150); });
  d.addEventListener('change', (e) => { if (e.target && e.target.id === 'st-wake') setTimeout(A.check, 60); });
  d.addEventListener('pointerdown', () => { if (!A.lock && A.wanted()) take(); }, true);   // some phones only allow it straight after a touch
})();
