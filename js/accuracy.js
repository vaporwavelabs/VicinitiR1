/* LOCATION ACCURACY: one answer, for every screen, to "how sure is the app of where you are", and the two things a rider
   can do about it. The estimating itself (filtering, the road, the group's path, confirm, calibration) is js/overwatch.js
   and js/locate.js; this reads it.
     Accuracy.state()  { level, acc, text }:
       good    GPS within 15 m          fair  within 30 m          weak  worse than 30 m
       lost    no GPS: the position is an estimate (along the route, the group's path or the road)
       approx  worse than 800 m for 20 s: the phone is giving an approximate location (Precise Location off)
   - Approximate location is said once, with where to switch Precise Location on (it cannot be switched on from a web app).
   - Weak GPS at roll-out (a ride starting with the rider's fix worse than 30 m) is said once: the group will see this
     rider less exactly until it settles. SIMPLE VIEW shows weak, lost and approximate in its warning bar. */
(function (w) {
  'use strict';
  const d = w.document, V = () => w.__V || {}, S = () => V().S || {};
  const A = { since: 0, told: false, toldStart: null };
  const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const say = (t, ms) => { try { V().toast(t, ms || 8000); } catch (_) {} try { V().say(t); } catch (_) {} };
  const ft = (m) => (S().units === 'kmh' ? Math.round(m) + ' M' : Math.round(m * 3.28084) + ' FT');
  A.state = () => {
    const O = w.Overwatch, g = O && O.gps, s = S(), acc = s.me && s.me.acc != null ? +s.me.acc : g && g.acc != null ? +g.acc : null;
    if (g && g.state === 'lost') return { level: 'lost', acc, text: 'GPS LOST · POSITION ESTIMATED' };
    if (A.since && Date.now() - A.since > 20000) return { level: 'approx', acc, text: 'APPROXIMATE LOCATION · TURN ON PRECISE LOCATION' };
    if (acc == null) return { level: 'none', acc, text: '' };
    if (acc <= 15) return { level: 'good', acc, text: '' };
    if (acc <= 30) return { level: 'fair', acc, text: '' };
    return { level: 'weak', acc, text: 'GPS WEAK · ±' + ft(acc) };
  };
  function tick() {
    const s = S(), acc = s.me && s.me.acc != null ? +s.me.acc : null;
    if (acc != null && acc > 800) A.since = A.since || Date.now(); else if (acc != null) A.since = 0;
    if (!A.told && A.since && Date.now() - A.since > 20000) { A.told = true;
      say(IOS ? 'Your phone is giving only an approximate location. Turn on Precise Location: Settings, Privacy and Security, Location Services, then Safari Websites (or Ridanza), Precise Location.'
              : 'Your phone is giving only an approximate location. Turn on Use precise location: Settings, Location, App permissions, your browser (or Ridanza).', 12000); }
    // a group ride just started with a weak fix: said once per ride
    const live = s.ride && !s.solo && !s.demo && !s.sim && s.ride.status === 'live' && s.startedAt;
    if (live && A.toldStart !== s.ride.id && Date.now() - s.startedAt < 60000 && acc != null && acc > 30) { A.toldStart = s.ride.id; say('Your GPS is weak right now, plus or minus ' + Math.round(s.units === 'kmh' ? acc : acc * 3.28084) + (s.units === 'kmh' ? ' metres' : ' feet') + '. The group will see you less exactly until it settles. Open sky helps.', 7000); }
  }
  setInterval(() => { try { tick(); } catch (_) {} }, 5000);
  A.tick = tick;
  w.Accuracy = A;
})(window);
