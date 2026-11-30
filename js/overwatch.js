/* ===== OVERWATCH: keeps position, sharing, live sync and the map working when the phone, the signal or a server lets go =====
   One supervisor per system, each with a health check, a fallback and a way back, and an incident log that feeds the tuning.

   GPS          one shared GPS stream for the whole app (fewer watches, less battery). A watchdog asks for a fresh fix when the
                stream goes quiet, so a phone standing still is not mistaken for a lost signal. No answer: a rough network fix,
                then the stream is restarted. Meanwhile (tunnels) the rider's marker carries on along the last heading for
                up to 30 s, marked as an estimate. Fixes are smoothed with a Kalman filter that weighs each by its accuracy.
   SHARING      every position upload goes through one queue: one request at a time, only the newest position waits (no
                pile-up of stale ones), a 10 s time limit, back-off after failures (1, 2, 4 … 30 s), sent the moment the signal
                returns. The gap between uploads follows the measured round-trip time, so a slow link is not flooded.
   LIVE SYNC    the live connection (websocket) is watched. When it is down the ride is fetched every few seconds instead:
                other riders' positions, ride events (SOS, roll call, start, chat) and ride status. Events are de-duplicated,
                so nothing fires twice. After the phone wakes up or the link comes back, missed events are caught up.
   MAP          map tiles already seen are kept on the phone (about 1,200 tiles), so places you have been still draw with no
                signal. When the tile server fails, a backup street map is shown under the app's own layers until it recovers.
   FEEDBACK     incidents (what failed, for how long, what fixed it) are kept on the phone. Repeated GPS stalls make the
                watchdog check sooner; a clean run lets it relax again. A status chip says what is degraded, and
                Settings → OVERWATCH shows every system. */
(function () {
  'use strict';
  if (window.Overwatch) return;
  const now = () => Date.now();
  const ls = { get(k, d) { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? d : v; } catch (_) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} } };
  const V = () => window.__V || null, S = () => (window.__V && window.__V.S) || null;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const D2R = Math.PI / 180;
  const O = window.Overwatch = { v: 1, trace: [] };
  O.tune = Object.assign({ probeMs: 12000, pollMs: 6000, smooth: true }, ls.get('owTune', {}));
  const saveTune = () => ls.set('owTune', O.tune);

  /* ---------------- incident log ---------------- */
  const LOG = O.log = ls.get('owLog', []).slice(-60);
  const openInc = {};
  function incident(sys, what, detail) {
    if (openInc[sys] && openInc[sys].what === what) return openInc[sys];
    if (openInc[sys]) resolve(sys, 'changed to ' + what);
    const it = { sys, what, detail: detail || '', start: now(), end: null, fix: '' }; openInc[sys] = it; LOG.push(it); if (LOG.length > 60) LOG.splice(0, LOG.length - 60); ls.set('owLog', LOG); paint(); return it;
  }
  function resolve(sys, fix) { const it = openInc[sys]; if (!it) return; it.end = now(); it.fix = fix || ''; delete openInc[sys]; ls.set('owLog', LOG); paint(); }
  O.open = openInc;

  /* ---------------- GPS supervisor ---------------- */
  const geo = navigator.geolocation;
  const G = O.gps = { state: geo ? 'idle' : 'unsupported', fixT: 0, acc: null, src: '', probes: 0, restarts: 0, est: null, watches: 0 };
  const remember = (lat, lng) => { try { localStorage.setItem('lastPos', JSON.stringify([+lat.toFixed(5), +lng.toFixed(5), now()])); } catch (_) {} };
  function setGps(st) { if (G.state === st) return; G.state = st; if (st === 'ok' || st === 'coarse') { if (openInc.gps) { const it = openInc.gps; resolve('gps', st === 'coarse' ? 'rough network fix' : G.lastAction || 'fix received'); feedback('gps', it); } } paint(); }

  /* Kalman filter, one per axis (position and speed along east and north), in metres around the first fix.
     Process noise: a rider can change speed by about 2.5 m/s each second. Measurement noise: the fix's own accuracy. */
  const KF = { on: false };
  const Q2 = 2.5 * 2.5;
  function axis(a, z, R, dt, vz, Rv) {
    const p = a.p + a.v * dt, dt2 = dt * dt;
    let pp = a.P[0] + 2 * dt * a.P[1] + dt2 * a.P[2] + Q2 * dt2 * dt2 / 4, pv = a.P[1] + dt * a.P[2] + Q2 * dt2 * dt / 2, vv = a.P[2] + Q2 * dt2;
    const Sx = pp + R, kp = pp / Sx, kv = pv / Sx, y = z - p;
    let np = p + kp * y, nv = a.v + kv * y; const pp1 = (1 - kp) * pp, pv1 = (1 - kp) * pv, vv1 = vv - kv * pv;
    let P = [pp1, pv1, vv1];
    if (vz != null) { const Sv = P[2] + Rv, k1 = P[1] / Sv, k2 = P[2] / Sv, yv = vz - nv; np += k1 * yv; nv += k2 * yv; P = [P[0] - k1 * P[1], P[1] - k1 * P[2], P[2] - k2 * P[2]]; }
    return { p: np, v: nv, P, nis: (y * y) / Sx };
  }
  function smooth(p) {
    const c = p.coords; if (!O.tune.smooth || !c || c.latitude == null) return p;
    const t = p.timestamp || now();
    if (!(c.accuracy > 0)) { KF.on = false; return p; }        // no stated accuracy: nothing to weigh it by, so it is used as it is
    const acc = Math.max(3, c.accuracy);
    const reset = () => { Object.assign(KF, { on: true, lat0: c.latitude, lng0: c.longitude, t, e: { p: 0, v: 0, P: [acc * acc, 0, 25] }, n: { p: 0, v: 0, P: [acc * acc, 0, 25] }, rej: 0 }); return p; };
    if (!KF.on || t - KF.t > 15000) return reset();
    const dt = (t - KF.t) / 1000; if (dt <= 0) return p;
    const kx = 111320 * Math.cos(KF.lat0 * D2R), ze = (c.longitude - KF.lng0) * kx, zn = (c.latitude - KF.lat0) * 110540;
    const pe = KF.e.p + KF.e.v * dt, pn = KF.n.p + KF.n.v * dt, jump = Math.hypot(ze - pe, zn - pn);
    if (jump > 250 && acc < 40) return reset();                 // relocated (signal back after a tunnel, or a test): start again here
    const sp = c.speed, hd = c.heading, hasV = sp != null && !isNaN(sp) && hd != null && !isNaN(hd) && sp >= 0;
    const e = axis(KF.e, ze, acc * acc, dt, hasV ? sp * Math.sin(hd * D2R) : null, 1), n = axis(KF.n, zn, acc * acc, dt, hasV ? sp * Math.cos(hd * D2R) : null, 1);
    if (e.nis + n.nis > 30 && acc > 20 && KF.rej < 3) { KF.rej++; return null; }   // a wild, poor fix: dropped (three in a row and the filter gives way)
    if (Math.hypot(e.v, n.v) > 75) return reset();             // faster than any rider: the filter has lost track
    Object.assign(KF, { e, n, t, rej: 0 });
    const lat = KF.lat0 + n.p / 110540, lng = KF.lng0 + e.p / kx, sAcc = Math.sqrt((e.P[0] + n.P[0]) / 2);
    const coords = { latitude: lat, longitude: lng, accuracy: Math.min(acc, sAcc), altitude: c.altitude, altitudeAccuracy: c.altitudeAccuracy, heading: c.heading, speed: c.speed, rawAccuracy: c.accuracy };
    return { coords, timestamp: t, smoothed: true };
  }
  O.smooth = smooth; O._kf = KF;

  if (geo) {
    const real = { watch: geo.watchPosition.bind(geo), clear: geo.clearWatch.bind(geo), get: geo.getCurrentPosition.bind(geo) };
    O._real = real;
    const subs = new Map(); let sid = 0, realId = null, last = null, lastSrc = '', probing = false;
    function deliver(p, src) {
      const f = smooth(p);
      { const sp = p.coords.speed, hd = p.coords.heading; O.trace.push({ t: now(), src, lat: +p.coords.latitude.toFixed(5), lng: +p.coords.longitude.toFixed(5), acc: Math.round(p.coords.accuracy || 0), speed: sp == null || isNaN(sp) ? null : +sp.toFixed(1), heading: hd == null || isNaN(hd) ? null : +hd.toFixed(1), used: !!f }); if (O.trace.length > 30) O.trace.shift();
        // how the speed has been changing (for the estimate, should the GPS go): the last 6 s of speeds
        if (f && sp != null && !isNaN(sp)) { const vh = G.vh || (G.vh = []); vh.push([now(), sp]); while (vh.length && now() - vh[0][0] > 6000) vh.shift(); } }
      if (!f) return;
      last = f; lastSrc = src; G.fixT = now(); G.acc = Math.round(f.coords.accuracy); G.src = src; G.est = null; G.dr = null; G.anchor = null; G.lineFor = null; G.misses = 0; compass(false); try { delete document.body.dataset.owConf; } catch (_) {}
      document.body && document.body.classList.remove('ow-est');
      G.quiet = false; setGps(src === 'coarse' && f.coords.accuracy > 50 ? 'coarse' : 'ok'); remember(f.coords.latitude, f.coords.longitude);
      for (const s of [...subs.values()]) { try { s.ok(f); } catch (e) { console.warn('[overwatch] gps subscriber', e); } }
      accHalo();
    }
    function onErr(e) {
      if (e && e.code === 1) { setGps('denied'); incident('gps', 'denied', 'Location permission is off'); for (const s of [...subs.values()]) { try { s.err && s.err(e); } catch (_) {} } }
    }
    function startReal() { if (realId != null || !subs.size) return; G.watches++; realId = real.watch((p) => deliver(p, 'gps'), onErr, { enableHighAccuracy: true, maximumAge: 1000, timeout: 30000 }); }
    function stopReal() { if (realId != null) { try { real.clear(realId); } catch (_) {} realId = null; } }
    O.restartGps = () => { stopReal(); startReal(); G.restarts++; };
    // a screen that starts listening gets a position at once, as a new watch would: the latest fix if it is young enough
    // for that screen (its own maximumAge), else a fresh one; if none comes, the best one known rather than nothing
    geo.watchPosition = function (ok, err, opt) {
      const id = ++sid; subs.set(id, { ok, err }); startReal();
      const give = (p) => { if (subs.has(id) && p) { try { ok(p); } catch (_) {} } }, maxAge = Math.max(5000, (opt && opt.maximumAge) || 0);
      if (last && now() - G.fixT <= maxAge) setTimeout(() => give(last), 0);
      else real.get((p) => { if (!last || (p.timestamp || 0) > (last.timestamp || 0)) deliver(p, 'gps'); else give(last); }, (e) => { if (e && e.code === 1) onErr(e); else give(last); }, { enableHighAccuracy: true, maximumAge: maxAge, timeout: 6000 });
      return id;
    };
    geo.clearWatch = function (id) { subs.delete(id); if (!subs.size) stopReal(); };
    geo.getCurrentPosition = function (ok, err, opt) {
      return real.get((p) => { G.fixT = Math.max(G.fixT, now()); if (G.state !== 'denied') setGps(G.state === 'lost' ? 'ok' : G.state === 'idle' ? 'ok' : G.state); remember(p.coords.latitude, p.coords.longitude); ok(p); },
        (e) => { if (e && e.code === 1) onErr(e); if (err) err(e); }, opt);
    };
    // the watchdog: quiet stream → ask for a fix → ask for a rough one → restart the stream and estimate meanwhile
    function probe() {
      if (probing) return; probing = true; G.probes++;
      real.get((p) => { probing = false; G.lastAction = 'fresh fix on request'; deliver(p, 'probe'); },
        (e) => {
          if (e && e.code === 1) { probing = false; return onErr(e); }
          real.get((p) => {
            probing = false;
            // only a position newer than the last one is news; an old cached one is never passed on as current
            if (!last || (p.timestamp || 0) > (last.timestamp || 0) + 1000) { G.lastAction = 'rough network fix'; deliver(p, 'coarse'); } else quiet();
          },
            (e2) => { probing = false; if (e2 && e2.code === 1) return onErr(e2); quiet(); },
            { enableHighAccuracy: false, maximumAge: 60000, timeout: 8000 });
        }, { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 });
    }
    // nothing new from the phone: a rider standing still (at the meet spot, at a light) is fine; one who was moving is in trouble (tunnel)
    function quiet() {
      const s = S(), fake = !!(s && (s.demo || s.sim)), sp = last && last.coords && last.coords.speed, moving = (sp != null && sp > 2) || (!fake && !!(s && s.me && s.me.speed > 2 && now() - (s.me.t || 0) < 60000));   // a simulation's speed says nothing about the real GPS
      G.checkT = now();
      // the app has only just come back to the screen (it was asleep, not the GPS): give the phone a few seconds to answer before calling it lost
      if (now() - (G.resumeAt || 0) < 8000) return;
      if (moving) lost(); else { G.quiet = true; if (G.state === 'idle') setGps('ok'); paint(); }
    }
    function lost() {
      G.misses = (G.misses || 0) + 1;
      if (G.state !== 'lost') { G.lostAccel = O.accelOf(G.vh); setGps('lost'); incident('gps', 'lost', 'No position from the phone'); }
      O.restartGps(); G.lastAction = 'GPS stream restarted';
    }
    let tickT = now();
    setInterval(() => {
      if (now() - tickT > 5000) { G.resumeAt = now(); G.sleeps = (G.sleeps || 0) + 1; }   // the app itself was stopped for a while (screen locked, another app): not a GPS fault
      tickT = now();
      if (!subs.size || G.state === 'denied') return;
      const age = now() - Math.max(G.fixT, G.checkT || 0);
      if (age > (O.zoneWeak ? Math.min(O.tune.probeMs, 6000) : O.tune.probeMs)) probe();   // sooner where riders are known to lose GPS
      if (G.state === 'lost') estimate();
    }, 1000);
    // the phone was asleep or in another app: browsers often stop the GPS stream; start it again and ask for a fix
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') G.resumeAt = now(); if (document.visibilityState === 'visible' && subs.size) { stopReal(); startReal(); setTimeout(probe, 400); } });
    /* LOCATION WAS REFUSED. The phone says no once, and nothing changes until it is asked again, so the app asks again:
       when it comes back to the screen (the rider has usually just been to Settings), every 20 s while it is in view,
       and when the rider taps TRY AGAIN. The moment the phone answers, everything carries on by itself. */
    O.retryGps = (byRider) => new Promise((done) => {
      if (G.retrying) return done(false); G.retrying = true; G.retries = (G.retries || 0) + 1;
      real.get((p) => { G.retrying = false; G.lastAction = 'location allowed again'; if (G.state === 'denied') G.state = 'idle'; deliver(p, 'gps'); stopReal(); startReal(); paint(); done(true); },
        (e) => { G.retrying = false; if (e && e.code !== 1 && G.state === 'denied') { G.state = 'idle'; if (openInc.gps) resolve('gps', 'location allowed again'); stopReal(); startReal(); setTimeout(probe, 300); } paint(); done(false); },
        { enableHighAccuracy: true, maximumAge: 0, timeout: byRider ? 12000 : 8000 });
    });
    setInterval(() => { if (G.state === 'denied' && document.visibilityState === 'visible') O.retryGps(); }, 20000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && G.state === 'denied') setTimeout(() => O.retryGps(), 500); });
    O.subs = () => subs.size;
    O.lastFix = () => last;

    /* on app start: ask where the rider is straight away (a quick rough answer, then a precise one), so the map,
       the meet distance and check-in have a position from the first second */
    O.ping = () => {
      G.pingT = now();
      real.get((p) => { if (!last) { last = p; G.fixT = now(); G.acc = Math.round(p.coords.accuracy); G.src = 'start (rough)'; remember(p.coords.latitude, p.coords.longitude); setGps('ok'); } },
        (e) => { if (e && e.code === 1) onErr(e); }, { enableHighAccuracy: false, maximumAge: 300000, timeout: 8000 });
      real.get((p) => { const f = smooth(p) || p; last = f; G.fixT = now(); G.acc = Math.round(f.coords.accuracy); G.src = 'start'; remember(f.coords.latitude, f.coords.longitude); setGps('ok'); },
        (e) => { if (e && e.code === 1) onErr(e); }, { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 });
    };
    O.ping();
  }

  /* dead reckoning while GPS is lost (a tunnel, a parking structure, a phone deep in a bag).
     ON A ROUTE (navigating, or the ride's shared route): the marker carries on ALONG THE ROAD at the last speed, round
     the bends, for up to 2 minutes.
     NO ROUTE: straight on along the last heading for up to 30 s; where the phone has a compass, the turns it feels are
     followed (up to 60 s).
     The marker is dimmed, a circle shows how unsure the position is (it grows with the distance guessed), and the chip
     says ESTIMATING. An estimate is only drawn: it is never sent to the group and never counts for check-in, falling
     behind or crash detection. */
  const EST = O.est = { routeMax: 120, lineMax: 30, compassMax: 60 };
  // where the route is, as [lng, lat] points: the navigation in progress, else the route the leader shared
  function routeLine(s) {
    const n = s.nav && s.nav.rt; if (n && !n.direct && n.geometry && n.geometry.coordinates && n.geometry.coordinates.length > 1) return n.geometry.coordinates;
    const g = s.ride && s.ride.route_geojson, c = g && ((g.geometry && g.geometry.coordinates) || g.coordinates);
    return c && c.length > 1 && Array.isArray(c[0]) ? c : null;
  }
  // the point of a line nearest to a position: which stretch, how far along it, how far off, and the road's direction there
  O.onLine = (cs, lat, lng) => {
    const k = Math.cos(lat * D2R) || 1, MX = 111320 * k, MY = 110540; let best = null;
    for (let i = 0; i < cs.length - 1; i++) {
      const ax = (cs[i][0] - lng) * MX, ay = (cs[i][1] - lat) * MY, dx = (cs[i + 1][0] - cs[i][0]) * MX, dy = (cs[i + 1][1] - cs[i][1]) * MY, L = dx * dx + dy * dy;
      const t = L ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L)) : 0, d = Math.hypot(ax + t * dx, ay + t * dy);
      if (!best || d < best.d) best = { i, t, d, brg: (Math.atan2(dx, dy) / D2R + 360) % 360 };
    }
    return best;
  };
  // from that point, a distance further along the line (dir 1: the way it was drawn, -1: against it)
  O.along = (cs, at, dist, dir) => {
    let i = at.i, t = at.t, left = dist, lat = 0, lng = 0, brg = at.brg, end = false;
    for (;;) {
      const a = cs[i], b = cs[i + 1], k = Math.cos(a[1] * D2R) || 1, L = Math.hypot((b[0] - a[0]) * 111320 * k, (b[1] - a[1]) * 110540);
      brg = (Math.atan2((b[0] - a[0]) * k * 111320, (b[1] - a[1]) * 110540) / D2R + (dir < 0 ? 180 : 0) + 360) % 360;
      const room = L * (dir > 0 ? 1 - t : t);
      if (left <= room || !L) { if (L) t += (dir * left) / L; lng = a[0] + (b[0] - a[0]) * t; lat = a[1] + (b[1] - a[1]) * t; if (left <= room) break; }
      left -= room;
      if (dir > 0) { if (i >= cs.length - 2) { lng = b[0]; lat = b[1]; end = true; break; } i++; t = 0; }
      else { if (i <= 0) { lng = a[0]; lat = a[1]; end = true; break; } i--; t = 1; }
    }
    return { lat, lng, brg, end };
  };
  // the compass, only while estimating without a route: how far the phone has turned since the GPS went
  const CMP = { on: false, h: null, h0: null };
  const onCompass = (e) => { const h = e.webkitCompassHeading != null ? e.webkitCompassHeading : e.absolute && e.alpha != null ? 360 - e.alpha : null; if (h == null || isNaN(h)) return; CMP.h = h; if (CMP.h0 == null) CMP.h0 = h; };
  function compass(on) {
    if (on === CMP.on) return; CMP.on = on; CMP.h = CMP.h0 = null;
    const ev = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
    try { if (on) window.addEventListener(ev, onCompass); else window.removeEventListener(ev, onCompass); } catch (_) {}
  }
  /* WHERE THE LINE COMES FROM, best first (js/locate.js adds the last two):
       route    the navigation in progress, or the route the leader shared
       group    the path the riders ahead of you actually rode on this ride (every rider's points, pooled)
       road     the road you were on, read from the map itself, followed through junctions straight on
     HOW SURE (G.est.conf): high = on a route or the group's path, early on; med = along a road from the map, by compass,
     or a route estimate getting old; low = straight on with nothing to follow, or past the time limit. Low asks the
     rider to confirm (js/locate.js).
     A CONFIRMED POSITION (the rider said "I am here", O.confirm) replaces the last GPS fix as the starting point. */
  /* SPEED IS THE WEAK POINT (learned from the first real ride recording, 2026-11-23): the road can be followed, but the
     estimate assumes the rider keeps the speed they had. Riding steadily that held to about 60 m after a minute; lost
     while pulling away from a stop or braking, it was 300 m out in 30 s, with a circle far too small. So:
       steady    as before
       unsteady  (speed changing by 0.7 m/s² or more over the last seconds, or under 18 mph): the circle grows by
                 10 m for every second, and the app is one step less sure
       braking hard (1.2 m/s² or more): the rider is taken to be stopping; the estimate slows to a stop at that rate */
  O.accelOf = (vh) => { if (!vh || vh.length < 2) return 0; const a = vh[0], b = vh[vh.length - 1], dt = (b[0] - a[0]) / 1000; return dt >= 1.5 ? (b[1] - a[1]) / dt : 0; };
  O.routeLine = () => { const s = S(); return s ? routeLine(s) : null; };
  O.reckon = (c) => {   // pure: the same inputs always give the same answer (used live, and by the replay tool)
    const sp = c.speed || 0, hd0 = c.heading, base = c.acc || 10, ac = c.accel || 0;
    if (sp < 2 || hd0 == null || isNaN(hd0)) return null;
    const unsteady = Math.abs(ac) >= 0.7 || sp < 8, braking = ac <= -1.2, tStop = braking ? sp / -ac : Infinity;
    // the distance covered after `t` seconds: at the last speed, or slowing to a stop
    const gone = (t) => (braking ? (t >= tStop ? (sp * tStop) / 2 : sp * t + (ac * t * t) / 2) : sp * t);
    const wide = (t, k) => base + (unsteady ? Math.max(10, k * sp) : k * sp) * t, less = (cf) => (unsteady ? (cf === 'high' ? 'med' : cf === 'med' && c.age > 20 ? 'low' : cf) : cf);
    const age = c.age;
    const cs = c.line, at = cs && O.onLine(cs, c.lat, c.lng);
    const off = at ? Math.abs(((hd0 - at.brg + 540) % 360) - 180) : 999, dir = off < 60 ? 1 : off > 120 ? -1 : 0;
    if (at && at.d < 60 && dir) {
      const kind = c.kind || 'route', max = (kind === 'road' ? EST.roadMax : EST.routeMax) * (c.zone ? 1.5 : 1);   // where riders are known to lose GPS (js/locate.js), a loss is expected: trusted half as long again
      const p = O.along(cs, at, gone(Math.min(age, max)), dir);
      const acc = wide(Math.min(age, max), kind === 'road' ? 0.35 : 0.25) + (p.end ? 40 : 0);
      const conf = less(kind === 'road' ? 'med' : age <= 60 ? 'high' : 'med');
      return { lat: p.lat, lng: p.lng, heading: p.brg, acc, mode: kind, conf: age > max || p.end ? 'low' : conf, hold: age > max || p.end, unsteady, braking };
    }
    const turning = c.turn != null, max = turning ? EST.compassMax : EST.lineMax, hd = turning ? (hd0 + c.turn + 720) % 360 : hd0;
    // step by step from the last estimate (c.dr), so a turn the compass feels bends the path from there on
    const d = c.dr || { lat: c.lat, lng: c.lng, age: 0 }, step = Math.max(0, gone(Math.min(age, max)) - gone(d.age));
    const lat = d.lat + (step * Math.cos(hd * D2R)) / 110540, lng = d.lng + (step * Math.sin(hd * D2R)) / (111320 * Math.cos(d.lat * D2R));
    return { lat, lng, heading: hd, acc: base + Math.max(turning ? 4 : 6, unsteady ? 10 : 0) * Math.min(age, max), mode: turning ? 'compass' : 'line', conf: age > max || age > 15 ? 'low' : less('med'), hold: age > max, unsteady, braking, dr: { lat, lng, age: Math.min(age, max) } };
  };
  EST.roadMax = 90;
  function estimate() {
    const s = S(), f = O.lastFix && O.lastFix(); if (!s || !f || s.demo || s.sim) return;
    const c = f.coords, an = G.anchor && G.anchor.t > G.fixT ? G.anchor : null;
    const sp = c.speed || (s.me && s.me.speed) || 0, hd0 = an && an.heading != null ? an.heading : c.heading != null && !isNaN(c.heading) ? c.heading : s.me && s.me.heading;
    if (sp < 2 || hd0 == null) { if (an && G.est && G.est.confirmed) return; G.est = null; G.dr = null; compass(false); document.body.classList.remove('ow-est'); return; }
    const t0 = an ? an.t : G.fixT, age = (now() - t0) / 1000, lat0 = an ? an.lat : c.latitude, lng0 = an ? an.lng : c.longitude;
    // the line to follow: found once for this starting point
    if (!G.lineFor || G.lineFor.t0 !== t0) {
      let cs = routeLine(s), kind = 'route';
      if (!(cs && (() => { const at = O.onLine(cs, lat0, lng0); return at && at.d < 60; })())) { cs = null; try { const L = window.Locate && Locate.lineFor && Locate.lineFor(lat0, lng0, hd0); if (L) { cs = L.cs; kind = L.kind; G.lineN = L.n || 0; } } catch (_) {} }
      G.lineFor = { t0, cs, kind };
    }
    const L = G.lineFor;
    if (!L.cs) compass(true);
    const dr = G.dr && G.dr.t0 === t0 ? G.dr : null;
    const r = O.reckon({ lat: lat0, lng: lng0, speed: sp, heading: hd0, acc: an ? 20 : c.accuracy || 10, age, line: L.cs, kind: L.kind, zone: !!O.zoneWeak, accel: G.lostAccel || 0, turn: !L.cs && CMP.h != null && CMP.h0 != null ? CMP.h - CMP.h0 : null, dr });
    if (!r) return;
    if (r.dr) G.dr = Object.assign(r.dr, { t0 });
    // the circle, scaled by what this phone (and all phones) have measured of this kind of estimate (js/locate.js, Locate.cal)
    try { const k = window.Locate && Locate.cal ? Locate.cal.k(r.mode, r.unsteady) : 1; if (k !== 1) r.acc = (c.accuracy || 10) + (r.acc - (c.accuracy || 10)) * k; } catch (_) {}
    const was = G.est;
    G.est = { lat: r.lat, lng: r.lng, acc: Math.round(r.hold && was && was.hold ? Math.min(2500, was.acc + 15) : r.acc), age: Math.round((now() - G.fixT) / 1000), mode: r.mode, heading: r.heading, conf: r.conf, hold: !!r.hold, confirmed: !!an, riders: L.kind === 'group' ? G.lineN || 0 : 0 };
    if (r.hold) compass(false);
    document.body.classList.add('ow-est'); document.body.dataset.owConf = r.conf;
    try { s.map && s.map.setPosition(r.lat, r.lng, r.heading, { trail: false }); } catch (_) {}
    accHalo();
    try { window.Locate && Locate.note && Locate.note('est', G.est); } catch (_) {}
  }
  /* "I AM HERE": the rider points at where they are. The estimate starts again from there. People tap a moment after
     they pass the spot, so while moving the point is taken as where they were REACT_MS ago and the estimate has
     already carried on from it by the time it is drawn. */
  O.REACT_MS = 1000;
  O.confirm = (lat, lng, o) => {
    if (G.state !== 'lost' || lat == null || lng == null) return false;
    const s = S(), f = O.lastFix && O.lastFix(), sp = (f && f.coords.speed) || (s && s.me && s.me.speed) || 0;
    G.anchor = { lat, lng, t: now() - (sp >= 2 ? O.REACT_MS : 0), heading: o && o.heading != null ? o.heading : G.est ? G.est.heading : null, by: (o && o.by) || 'rider' };
    G.dr = null; G.lineFor = null; G.confirms = (G.confirms || 0) + 1;
    if (sp < 2) { G.est = { lat, lng, acc: 20, age: Math.round((now() - G.fixT) / 1000), mode: 'confirmed', heading: G.anchor.heading, conf: 'high', hold: false, confirmed: true }; document.body.classList.add('ow-est'); document.body.dataset.owConf = 'high'; try { s.map && s.map.setPosition(lat, lng, G.anchor.heading || 0, { trail: false }); } catch (_) {} accHalo(); }
    else estimate();
    try { window.Locate && Locate.note && Locate.note('confirm', G.anchor); } catch (_) {}
    paint(); return true;
  };

  /* feedback: GPS stalls make the watchdog check sooner on this phone; a long clean run lets it relax */
  function feedback(sys, it) {
    if (sys !== 'gps' || !it || it.what !== 'lost') return;
    O.tune.probeMs = Math.max(6000, O.tune.probeMs - 2000); saveTune();
  }
  setInterval(() => { if (G.state === 'ok' && !openInc.gps && now() - G.fixT < 5000 && O.tune.probeMs < 12000 && now() - (O.tune.relaxT || 0) > 30 * 60000) { O.tune.probeMs += 1000; O.tune.relaxT = now(); saveTune(); } }, 60000);

  /* ---------------- position sharing: one queue ---------------- */
  const Q = O.sync = { pending: null, inflight: false, rtt: null, fails: 0, nextAt: 0, sent: 0, lastOk: 0, gap: 0, timer: 0, maxInflight: 0, inflightN: 0 };
  /* the path ridden with no signal: positions that could not be sent are kept on the phone (200 at most, the last 2 hours; see SQUISH below), and go up with the first position that gets through, so the group sees
     where the rider went and not only where they came back. A hidden position (sharing off) clears it. */
  const T = O.trail = Object.assign({ ride: null, pts: [] }, ls.get('owTrail', {}));
  const hiddenRow = (r) => !r || r.accuracy_m === -1 || r.lat == null || (r.lat === 0 && r.lng === 0);
  const linkDown = () => navigator.onLine === false || Q.fails >= 1;
  O.linkDown = linkDown;   // read by js/app.js and js/regroup.js: a phone with no signal often still says it is online
  let trailSaveT = 0;
  const saveTrail = (force) => { if (force || now() - trailSaveT > 5000) { trailSaveT = now(); ls.set('owTrail', T.pts.length ? { ride: T.ride, pts: T.pts } : null); } };
  /* Which points to keep: SQUISH (Muckell et al.). The buffer holds 200 points; when it is full the point that matters
     least to the SHAPE AND TIMING of the path is dropped: the one closest to where a rider going steadily between its
     two neighbours would have been at that moment (synchronised distance). What a dropped point was worth is carried
     to its neighbours, so a bend is not eaten away a little at a time. Straights thin out; corners stay. */
  const TRAIL_MAX = 200; T.pi = [];
  const sed = (a, b, c) => { const f = c[2] > a[2] ? (b[2] - a[2]) / (c[2] - a[2]) : 0, la = a[0] + (c[0] - a[0]) * f, ln = a[1] + (c[1] - a[1]) * f; return Math.hypot((b[0] - la) * 110540, (b[1] - ln) * 111320 * Math.cos(b[0] * D2R)); };
  function squish() {
    const P = T.pts, pi = T.pi; while (pi.length < P.length) pi.push(0);
    while (P.length > TRAIL_MAX) {
      let k = -1, best = Infinity;
      for (let i = 1; i < P.length - 1; i++) { const v = pi[i] + sed(P[i - 1], P[i], P[i + 1]); if (v < best) { best = v; k = i; } }
      if (k < 0) break;
      pi[k - 1] += best; pi[k + 1] += best; P.splice(k, 1); pi.splice(k, 1);
    }
  }
  function keepPoint(row) {
    if (!row || hiddenRow(row) || !row.ride_id) return;
    if (T.ride !== row.ride_id) { T.ride = row.ride_id; T.pts = []; T.pi = []; }
    const t = Math.round((Date.parse(row.recorded_at || '') || now()) / 1000), last = T.pts[T.pts.length - 1];
    if (last) { const dy = (row.lat - last[0]) * 110540, dx = (row.lng - last[1]) * 111320 * Math.cos(row.lat * D2R); if (t <= last[2] || (Math.hypot(dx, dy) < 10 && t - last[2] < 20)) return; }
    T.pts.push([+(+row.lat).toFixed(5), +(+row.lng).toFixed(5), t]); T.pi.push(0);
    while (T.pts.length && t - T.pts[0][2] > 7200) { T.pts.shift(); T.pi.shift(); }
    squish();
    saveTrail();
  }
  O.keep = keepPoint;
  const dropTrail = () => { T.pts = []; T.pi = []; saveTrail(true); };
  O.sendPosition = (row) => new Promise((res) => {
    if (Q.refusedRide && row && row.ride_id !== Q.refusedRide) Q.refusedRide = null;
    const hide = hiddenRow(row);
    if (Q.pending) { if (!hide && linkDown()) keepPoint(Q.pending.row); Q.pending.res({ error: null, superseded: true }); }   // only the newest position is sent; the ones it replaces while the link is down are kept for the trail
    if (hide) dropTrail();
    Q.pending = { row, res, at: now() }; pump();
  });
  O.wake = () => { Q.nextAt = 0; Q.fails = 0; pump(); };   // back on screen: the phone's network is fresh, so a back-off left from before it slept is dropped
  const refused = (e) => { const m = String((e && (e.code + ' ' + e.message)) || ''); return /42501|row-level security|permission denied|PGRST301|403/.test(m); };
  async function pump() {
    if (Q.inflight || !Q.pending) return;
    if (navigator.onLine === false) { netState(); return; }
    const wait = Q.nextAt - now(); if (wait > 0) { clearTimeout(Q.timer); Q.timer = setTimeout(pump, wait); return; }
    const v = V(), db = v && v.sb; if (!db) { clearTimeout(Q.timer); Q.timer = setTimeout(pump, 1000); return; }
    { const cur = S() && S().ride && S().ride.id, rid = Q.pending.row && Q.pending.row.ride_id;
      if (rid && ((Q.refusedRide && rid === Q.refusedRide && now() - Q.refusedAt < 120000) || (cur && rid !== cur && !(Q.pending.row.accuracy_m === -1)))) { const j = Q.pending; Q.pending = null; j.res({ error: null, dropped: true }); return; } }   // a position for another ride (the rider has moved on) or one already refused is not sent
    const job = Q.pending; Q.pending = null; Q.inflight = true; Q.inflightN++; Q.maxInflight = Math.max(Q.maxInflight, Q.inflightN);
    const t0 = now(), ctrl = new AbortController(), to = setTimeout(() => ctrl.abort(), 10000);
    let error = null;
    const withTrail = !hiddenRow(job.row) && T.pts.length >= 2 && T.ride === job.row.ride_id, sentN = withTrail ? T.pts.length : 0;
    const row = withTrail ? Object.assign({}, job.row, { trail: T.pts.slice() }) : hiddenRow(job.row) ? Object.assign({}, job.row, { trail: null }) : job.row;
    try { const qb = db.from('positions').upsert(row); const r = await (qb.abortSignal ? qb.abortSignal(ctrl.signal) : qb); error = (r && r.error) || null; }
    catch (e) { error = e; }
    clearTimeout(to); Q.inflight = false; Q.inflightN--;
    const rtt = now() - t0;
    if (!error) {
      Q.rtt = Q.rtt == null ? rtt : Math.round(Q.rtt * 0.7 + rtt * 0.3); Q.fails = 0; Q.lastOk = now(); Q.sent++;
      Q.gap = Q.rtt > 1200 ? Math.min(10000, Math.round(Q.rtt * 2)) : 0;   // a slow link gets fewer, not more, requests
      Q.nextAt = now() + Q.gap; job.res({ error: null });
      if (sentN) { Q.trailsSent = (Q.trailsSent || 0) + 1; Q.lastTrail = sentN; T.pts = T.pts.slice(sentN); T.pi = T.pi.slice(sentN); saveTrail(true); }
      if (openInc.sync) resolve('sync', 'sent after ' + Math.round((now() - openInc.sync.start) / 1000) + ' s');
      if (Q.gap && !openInc.slow) incident('slow', 'slow', 'Uploads take ' + (Q.rtt / 1000).toFixed(1) + ' s');
      if (!Q.gap && openInc.slow) resolve('slow', 'link fast again');
    } else if (refused(error)) {
      /* REFUSED, not failed: the server says this rider may not write to this ride (they left it, or the ride is not
         theirs any more). Trying again cannot help and only slows the uploads that can go through, so the position is
         dropped, nothing more is sent to that ride, and it is reported (js/errors.js). Seen in the logs 2026-11-26: a
         phone retried a refused position for its old ride once a minute, and its real uploads waited behind it. */
      Q.refusedRide = job.row && job.row.ride_id; Q.refusedAt = now(); Q.refused = (Q.refused || 0) + 1; job.res({ error, refused: true });
      // (reported by js/errors.js, which sees the server's answer)
    } else {
      Q.fails++; const back = Math.min(30000, 1000 * 2 ** Math.min(5, Q.fails - 1)); Q.nextAt = now() + back;
      if (withTrail && /trail/i.test(String((error && error.message) || ''))) dropTrail();   // the server would not take the trail: the position itself must still get through
      if (!Q.pending) Q.pending = job; else { keepPoint(job.row); job.res({ error }); }      // a newer position replaces the one that failed
      if (Q.fails >= 2) incident('sync', 'failing', String((error && (error.message || error.name)) || 'upload failed').slice(0, 80));
    }
    paint();
    if (Q.pending) pump();
  }
  function netState() { if (navigator.onLine === false) incident('net', 'offline', 'No signal'); else if (openInc.net) resolve('net', 'signal back'); paint(); }
  addEventListener('offline', netState);
  addEventListener('online', () => { netState(); Q.nextAt = 0; Q.fails = 0; pump(); if (L.poll || S()?.ride) catchUp('signal back'); });

  /* ---------------- live sync: websocket watch, polling fallback, catch-up ---------------- */
  const L = O.live = { st: 'idle', stAt: now(), lastRx: 0, poll: false, lastPoll: 0, polls: 0, seen: new Set(), lastId: 0, base: null, rideSig: null, busy: false };
  const others = (s) => { try { let n = 0; for (const m of s.members.values()) if (m.status !== 'left' && m.user_id !== (s.user && s.user.id)) n++; return n > 0; } catch (_) { return true; } };
  O.channel = (st, err) => { L.st = st; L.stAt = now(); if (st === 'SUBSCRIBED') { L.err = ''; L.resubN = 0; } else if (err || st === 'CHANNEL_ERROR' || st === 'TIMED_OUT') L.err = String((err && (err.message || err)) || st).slice(0, 120); if (st === 'SUBSCRIBED' && L.poll) { L.poll = false; catchUp('live link back'); resolve('live', 'live link back'); } paint(); };
  O.rx = () => { L.lastRx = now(); };
  // every ride event passes here once: from the live link or from a fetch, never both
  O.seenEvent = (e) => { if (!e || e.id == null) return true; const k = String(e.id); if (L.seen.has(k)) return false; L.seen.add(k); if (L.seen.size > 600) L.seen.delete(L.seen.values().next().value); if (+e.id > L.lastId) L.lastId = +e.id; return true; };
  async function baseline(s) {
    // where this ride's event list stands now: only what happens after this is replayed by a catch-up
    const db = V().sb; L.base = s.ride.id; L.lastId = 0; L.rideSig = s.ride.status;
    try { const { data } = await db.from('ride_events').select('id').eq('ride_id', s.ride.id).order('id', { ascending: false }).limit(1); if (data && data[0] && +data[0].id > L.lastId) L.lastId = +data[0].id; } catch (_) {}
  }
  async function fetchRide(why) {
    const s = S(), v = V(); if (!s || !v || !v.sb || !s.ride || s.demo || s.solo || L.busy) return;
    if (L.base !== s.ride.id) await baseline(s);
    L.busy = true; L.lastPoll = now(); L.polls++;
    const db = v.sb, rid = s.ride.id;
    try {
      const [pos, ev, ride] = await Promise.all([
        db.from('positions').select('*').eq('ride_id', rid),
        db.from('ride_events').select('*').eq('ride_id', rid).gt('id', L.lastId).order('id', { ascending: true }).limit(50),
        db.from('rides').select('*').eq('id', rid).maybeSingle()
      ]);
      if (!S() || !S().ride || S().ride.id !== rid) return;
      for (const p of (pos && pos.data) || []) {
        if (!p || p.user_id === (s.user && s.user.id)) continue;
        if (p.accuracy_m === -1 || p.lat == null) { s.positions.delete(p.user_id); continue; }
        const had = s.positions.get(p.user_id), t = Date.parse(p.recorded_at || '') || 0, t0 = had ? Date.parse(had.recorded_at || '') || 0 : -1;
        if (!had || t > t0) s.positions.set(p.user_id, Object.assign(p, { _rx: now() }));
      }
      for (const e of (ev && ev.data) || []) { if (O.seenEvent(e)) { try { v.onEvent(e); } catch (err) { console.warn('[overwatch] event', err); } } }
      const r = ride && ride.data;
      if (r && r.status !== L.rideSig) { L.rideSig = r.status; try { v.rideRow && v.rideRow(r); } catch (_) {} }
      L.lastFetch = { at: now(), why, events: ((ev && ev.data) || []).length };
    } catch (e) { console.warn('[overwatch] fetch', e); }
    finally { L.busy = false; paint(); }
  }
  const catchUp = (why) => fetchRide(why);
  O.catchUp = catchUp;
  setInterval(() => {
    const s = S(); if (!s || !s.ride || s.demo || s.solo || !V() || !V().sb) { L.poll = false; if (openInc.live) resolve('live', 'left the ride'); return; }
    if (L.base !== s.ride.id && !L.busy) { L.busy = true; baseline(s).finally(() => { L.busy = false; }); return; }
    const ch = s.channel, joined = !!ch && ch.state === 'joined';
    if (!joined && navigator.onLine !== false && now() - L.stAt > 8000 && !L.poll) { L.poll = true; incident('live', 'down', 'Live link down: checking every ' + Math.round(O.tune.pollMs / 1000) + ' s'); }
    if (joined && L.poll) { L.poll = false; catchUp('live link back'); resolve('live', 'live link back'); }
    /* DOWN AND STAYING DOWN: the link's own retries can get stuck (the join keeps being refused, or it never tries
       again after the phone slept). After 20 s down, and then every 30 s, the subscription is built again from
       scratch with the rider's current sign-in. The ride carries on by fetching meanwhile. */
    if (!joined && L.poll && navigator.onLine !== false && document.visibilityState === 'visible' && now() - L.stAt > 12000 && now() - (L.resubAt || 0) > (L.resubN ? 30000 : 20000) && V().resubscribe) { L.resubAt = now(); L.resubN = (L.resubN || 0) + 1; L.resubs = (L.resubs || 0) + 1; try { V().resubscribe(); } catch (_) {} }
    // (not while the app is hidden: it catches up the moment it comes back, and fetching in the background only drains the battery)
    if (L.poll && navigator.onLine !== false && document.visibilityState === 'visible' && now() - L.lastPoll >= O.tune.pollMs) fetchRide('polling');
  }, 1000);
  // back from the lock screen or another app: the live link may have dropped events while the phone slept
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S()?.ride) setTimeout(() => catchUp('woke up'), 300); });

  /* ---------------- map: recent tiles kept on the phone, backup street map when the tile server fails ---------------- */
  const M = O.map = { ok: 0, fail: 0, hits: 0, misses: 0, backup: false, win: [], tiles: 0, probeT: 0 };
  const TILE_CACHE = 'viciniti-tiles-v1', TILE_MAX = 1200;
  let tileIdx = ls.get('owTiles', []), idxT = 0;
  M.tiles = tileIdx.length;
  const tkey = (k) => 'https://tiles.viciniti.local/' + k;
  const saveIdx = () => { clearTimeout(idxT); idxT = setTimeout(() => ls.set('owTiles', tileIdx), 3000); };
  window.__tileHook = {
    async get(k) {
      if (!window.caches) return null;
      try { const r = await (await caches.open(TILE_CACHE)).match(tkey(k)); if (r) { M.hits++; return await r.arrayBuffer(); } } catch (_) {}
      M.misses++; return null;
    },
    async put(k, buf) {
      if (!window.caches || !buf || !buf.byteLength) return;
      try {
        const c = await caches.open(TILE_CACHE); await c.put(tkey(k), new Response(buf));
        const i = tileIdx.indexOf(k); if (i >= 0) tileIdx.splice(i, 1); tileIdx.push(k);
        while (tileIdx.length > TILE_MAX) { const old = tileIdx.shift(); c.delete(tkey(old)).catch(() => {}); }
        M.tiles = tileIdx.length; saveIdx();
      } catch (_) {}
    },
    ok() { M.ok++; M.win.push([now(), 1]); trimWin(); M.streak = (M.streak || 0) + 1; M.failRun = 0; if (M.backup && M.streak >= 3) backupOff('tile server back'); },
    fail() { M.fail++; M.win.push([now(), 0]); trimWin(); M.streak = 0; M.failRun = (M.failRun || 0) + 1; judgeTiles(); }
  };
  function trimWin() { while (M.win.length > 10) M.win.shift(); }   // the last 10 tile requests
  function judgeTiles() {
    if (M.backup || navigator.onLine === false) return;
    const bad = M.win.filter((x) => !x[1]).length;
    if (bad >= 8 || M.failRun >= 4) backupOn();   // 8 of the last 10 tiles failed, or 4 in a row with no success, while online
  }
  // backup basemap (raster, Esri World Street Map), drawn above the plain background and below every app layer
  const BACKUP = { url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', credit: 'Backup map: Esri, HERE, Garmin, © OpenStreetMap contributors' };
  O.BACKUP = BACKUP;
  function mapRef() { const s = S(); return s && s.map && s.map.map; }
  function ensureBackup(m) {
    try {
      if (!m.getSource('ow-backup')) m.addSource('ow-backup', { type: 'raster', tiles: [BACKUP.url], tileSize: 256, maxzoom: 19, attribution: BACKUP.credit });
      if (!m.getLayer('ow-backup')) { const ls2 = m.getStyle().layers, i = ls2.findIndex((l) => l.type === 'background'); m.addLayer({ id: 'ow-backup', type: 'raster', source: 'ow-backup', paint: { 'raster-opacity': 1 } }, ls2[i + 1] ? ls2[i + 1].id : undefined); }
      return true;
    } catch (_) { return false; }
  }
  function backupOn() {
    M.backup = true; M.backupT = now(); incident('map', 'tiles down', 'Map server not answering: backup map shown');
    const m = mapRef(); if (m) ensureBackup(m); credit(); paint();
  }
  function backupOff(why) {
    M.backup = false; const m = mapRef();
    try { if (m && m.getLayer('ow-backup')) m.removeLayer('ow-backup'); } catch (_) {}
    resolve('map', why); M.win = []; credit(); paint();
  }
  O.backupOn = backupOn; O.backupOff = backupOff;
  // while on the backup: keep the backup drawn (a map-look change rebuilds the style) and probe the tile server every 30 s
  setInterval(() => {
    const m = mapRef(); if (!M.backup || !m) return;
    if (m.isStyleLoaded && m.isStyleLoaded()) ensureBackup(m);
    if (now() - M.probeT > 30000 && navigator.onLine !== false) {
      M.probeT = now();
      fetch('https://tiles.openfreemap.org/planet', { cache: 'no-store' }).then((r) => { if (r.ok) { try { const src = m.getSource('pm'); src && src.setTiles && src.setTiles(src.tiles); } catch (_) {} } }).catch(() => {});
    }
  }, 2000);

  /* accuracy halo: how sure the phone is of the rider's position (shown when it is worse than 12 m, or estimated) */
  function circle(lat, lng, r) { const pts = []; for (let i = 0; i <= 48; i++) { const a = (i / 48) * 2 * Math.PI; pts.push([lng + (r * Math.sin(a)) / (111320 * Math.cos(lat * D2R)), lat + (r * Math.cos(a)) / 110540]); } return { type: 'Feature', geometry: { type: 'Polygon', coordinates: [pts] }, properties: {} }; }
  function accHalo() {
    const m = mapRef(); if (!m) return;
    try {
      const s = S(), est = G.est, f = O.lastFix && O.lastFix(), me = est || (s && s.me && s.me.lat != null ? { lat: s.me.lat, lng: s.me.lng, acc: s.me.acc } : f && { lat: f.coords.latitude, lng: f.coords.longitude, acc: f.coords.accuracy });
      const show = me && me.acc > 12 && me.acc < 3000;
      if (!m.getSource('ow-acc')) { if (!show || !(m.isStyleLoaded && m.isStyleLoaded())) return; m.addSource('ow-acc', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } }); m.addLayer({ id: 'ow-acc-fill', type: 'fill', source: 'ow-acc', paint: { 'fill-color': '#b6d64a', 'fill-opacity': 0.13 } }); m.addLayer({ id: 'ow-acc-line', type: 'line', source: 'ow-acc', paint: { 'line-color': '#8fae2a', 'line-width': 1.4, 'line-opacity': 0.7, 'line-dasharray': est ? [2, 2] : [1, 0] } }); }
      m.getSource('ow-acc').setData({ type: 'FeatureCollection', features: show ? [circle(me.lat, me.lng, me.acc)] : [] });
    } catch (_) {}
  }
  setInterval(accHalo, 2000);

  /* credit line on the map: the backup map and the satellite photo both need their source named */
  function credit() { const el = document.getElementById('u2-credit'); if (!el) return; const sat = window.Layers && window.Layers.on && window.Layers.on.sat; el.textContent = '© OpenStreetMap · OpenFreeMap' + (M.backup ? ' · ' + BACKUP.credit.replace('Backup map: ', '') : '') + (sat ? ' · Imagery: Esri, Maxar, Earthstar Geographics, GIS User Community' : ''); }
  O.credit = credit;

  /* ---------------- status chip and the Settings panel ---------------- */
  let chip = null, panel = null;
  function ui() {
    if (chip || !document.body) return;
    chip = document.createElement('button'); chip.type = 'button'; chip.id = 'ow-chip'; chip.hidden = true;
    const toPanel = () => { try { V() && V().go('settings'); setTimeout(() => panel && panel.scrollIntoView({ block: 'start', behavior: 'smooth' }), 200); } catch (_) {} };
    // LOCATION OFF · TAP TO FIX: the tap asks the phone for location again there and then (that is what brings up the
    // phone's own Allow question when it can be asked). Only if the phone still says no does it open the steps.
    chip.onclick = () => {
      if (G.state !== 'denied' || !O.retryGps) return toPanel();
      chip.textContent = 'ASKING THE PHONE…';
      O.retryGps(true).then((ok) => { if (ok || G.state !== 'denied') { try { V() && V().toast('📍 Location is back on.', 3000); } catch (_) {} paint(); } else O.locationHelp(); });
    };
    (document.getElementById('device') || document.body).appendChild(chip);
    const st = document.querySelector('[data-screen=settings]');
    if (st) { panel = document.createElement('div'); panel.className = 'panel'; panel.id = 'ow-panel'; const first = st.querySelector('.panel'); st.insertBefore(panel, first || st.firstChild); }
  }
  const ago = (t) => { if (!t) return '—'; const s = Math.round((now() - t) / 1000); return s < 60 ? s + ' s ago' : s < 3600 ? Math.round(s / 60) + ' min ago' : Math.round(s / 3600) + ' h ago'; };
  // what the rider most needs to know, one line: a safety problem first, then sharing, then the map
  O.statuses = () => {
    const s = S(), inRide = !!(s && s.ride && !s.demo && !s.solo), off = navigator.onLine === false, out = [];
    if (G.state === 'denied') out.push({ lvl: 'bad', t: 'LOCATION OFF · TAP TO FIX' });
    if (G.state === 'lost') { const how = { route: ' ALONG ROUTE', group: ' ALONG THE GROUP’S PATH', road: ' ALONG THE ROAD', confirmed: ' FROM YOUR CONFIRMED SPOT' };
      out.push({ lvl: 'bad', t: G.est && !G.est.hold ? 'GPS LOST · ESTIMATING' + (how[G.est.mode] || '') + ' (' + G.est.age + ' s)' : G.est ? 'GPS LOST · LAST ESTIMATE ' + G.est.age + ' S AGO' : 'GPS LOST · SEARCHING' }); }
    if (off) out.push({ lvl: 'warn', t: inRide ? 'NO SIGNAL · POSITION SENDS WHEN BACK' : 'NO SIGNAL · SAVED MAP AREAS ONLY' });
    if (!off && inRide && openInc.sync) out.push({ lvl: 'warn', t: 'CAN’T SHARE POSITION · RETRYING' });
    // (riding with nobody else in the ride there is nobody to be out of step with: no warning)
    if (!off && inRide && L.poll && others(s)) out.push({ lvl: 'warn', t: 'LIVE LINK DOWN · UPDATING EVERY ' + Math.round(O.tune.pollMs / 1000) + ' s' });
    if (!off && inRide && Q.gap) out.push({ lvl: 'warn', t: 'WEAK SIGNAL · SHARING EVERY ' + Math.max(2, Math.round(Q.gap / 1000)) + ' s' });
    if (M.backup) out.push({ lvl: 'warn', t: 'MAP SERVER DOWN · BACKUP MAP' });
    if (G.state === 'coarse') out.push({ lvl: 'warn', t: 'ROUGH LOCATION ONLY (±' + (G.acc || '?') + ' m)' });
    return out;
  };
  O.status = () => O.statuses()[0] || null;
  function paint() {
    ui(); if (!chip) return;
    const st = O.status(), auth = document.body.classList.contains('ui2-auth');
    const onSettings = !!document.querySelector('.screen.active[data-screen=settings]');   // the panel says it there; the chip would sit on the title
    chip.hidden = !st || auth || onSettings; if (st) { chip.textContent = st.t; chip.className = 'ow-' + st.lvl; }
    if (panel && panel.offsetParent !== null) renderPanel();
  }
  O.paint = paint;
  function row(name, ok, val, sub) { return `<div class='ow-row'><i class='${ok}'></i><b>${esc(name)}</b><span>${esc(val)}</span>${sub ? `<small>${esc(sub)}</small>` : ''}</div>`; }
  // where to switch location back on, for the browser this is
  /* TURN LOCATION ON. Where the switch is depends on the phone and how Ridanza was opened. No phone lets a website open
     its Settings app (only installed store apps can), so the sheet gives the exact steps for this phone, a button that
     asks the phone again (on a phone that can still ask, that brings up its own Allow question), and it closes by itself
     the moment location comes back. */
  function allowSteps() {
    const ua = navigator.userAgent, ios = /iP(hone|ad|od)/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1), home = navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
    if (ios && home) return { where: 'iPhone · Ridanza on your home screen', steps: ['Open the iPhone <b>Settings</b> app.', 'Tap <b>Privacy &amp; Security</b> → <b>Location Services</b> and make sure it is <b>on</b>.', 'In the same list tap <b>Safari Websites</b> → <b>While Using the App</b>, and turn <b>Precise Location</b> on. (The home-screen app uses this setting.)', 'Then <b>Settings</b> → <b>Apps</b> → <b>Safari</b> → <b>Location</b> → <b>Ask</b> or <b>Allow</b>.', 'Come back here and tap <b>TRY AGAIN</b>. If it still says no, swipe Ridanza closed, open it again and tap <b>Allow</b>.'] };
    if (ios && /CriOS/.test(ua)) return { where: 'iPhone · Chrome', steps: ['Open the iPhone <b>Settings</b> app.', 'Tap <b>Apps</b> → <b>Chrome</b> → <b>Location</b> → <b>While Using the App</b>, and turn <b>Precise Location</b> on.', 'Check <b>Privacy &amp; Security</b> → <b>Location Services</b> is <b>on</b>.', 'Come back here and tap <b>TRY AGAIN</b>, then <b>Allow</b> if Chrome asks.'] };
    if (ios && /FxiOS|EdgiOS/.test(ua)) return { where: 'iPhone · this browser', steps: ['Open the iPhone <b>Settings</b> app.', 'Tap <b>Apps</b> → this browser → <b>Location</b> → <b>While Using the App</b>.', 'Come back here and tap <b>TRY AGAIN</b>.'] };
    if (ios) return { where: 'iPhone · Safari', steps: ['In Safari, tap the <b>aA</b> (or page) button by the address → <b>Website Settings</b> → <b>Location</b> → <b>Allow</b>.', 'If that is already on: iPhone <b>Settings</b> → <b>Privacy &amp; Security</b> → <b>Location Services</b> (on) → <b>Safari Websites</b> → <b>While Using the App</b>, Precise Location on.', 'Come back here and tap <b>TRY AGAIN</b>.'] };
    if (/Android/.test(ua)) return { where: 'Android', steps: ['Tap the <b>lock</b> or <b>tune</b> icon at the left of the address bar → <b>Permissions</b> → <b>Location</b> → <b>Allow</b>. (Home-screen app: hold the Ridanza icon → <b>App info</b> → <b>Permissions</b> → <b>Location</b> → <b>Allow</b>.)', 'Swipe down from the top of the screen and make sure <b>Location</b> is <b>on</b>.', 'Come back here and tap <b>TRY AGAIN</b>.'] };
    return { where: 'This browser', steps: ['Click the lock icon by the address → <b>Location</b> → <b>Allow</b>.', 'Make sure the computer’s location services are on.', 'Tap <b>TRY AGAIN</b>.'] };
  }
  let locSheet = null, locShown = false;
  O.locationHelp = (auto) => {
    if (!locSheet) {
      locSheet = document.createElement('div'); locSheet.id = 'ow-loc'; locSheet.setAttribute('role', 'dialog'); locSheet.setAttribute('aria-modal', 'true'); locSheet.setAttribute('aria-labelledby', 'ow-loc-h');
      (document.getElementById('device') || document.body).appendChild(locSheet);
      locSheet.addEventListener('click', (e) => {
        if (e.target.closest('#ow-loc-no')) { locSheet.hidden = true; return; }
        if (!e.target.closest('#ow-loc-try')) return;
        const b = e.target.closest('#ow-loc-try'); b.textContent = 'ASKING THE PHONE…'; b.disabled = true;
        O.retryGps(true).then((ok) => { b.disabled = false; b.textContent = 'TRY AGAIN'; if (ok || G.state !== 'denied') { locSheet.hidden = true; try { V() && V().toast('📍 Location is back on.', 3000); } catch (_) {} paint(); } else { const n = locSheet.querySelector('#ow-loc-st'); if (n) n.textContent = 'Still off. Follow the steps above, then tap TRY AGAIN.'; } });
      });
    }
    const a = allowSteps();
    locSheet.innerHTML = `<div class='owl-card'><div class='owl-ico' aria-hidden='true'>📍</div><h2 id='ow-loc-h'>Turn on location</h2><p class='owl-why'>Ridanza can’t see where you are, so your group can’t see you on the map and navigation can’t follow you.</p><small class='owl-where'>${esc(a.where)}</small><ol>${a.steps.map((t) => '<li>' + t + '</li>').join('')}</ol><p class='owl-st' id='ow-loc-st' role='status'></p><button type='button' id='ow-loc-try' class='owl-go'>TRY AGAIN</button><button type='button' id='ow-loc-no' class='owl-later'>NOT NOW</button></div>`;
    locSheet.hidden = false; locShown = true;
  };
  // shown by itself the first time location is refused while the app is open (not on the sign-in screen); the red chip brings it back
  setInterval(() => { if (G.state === 'denied' && !locShown && !document.body.classList.contains('ui2-auth') && document.visibilityState === 'visible') O.locationHelp(true); if (G.state !== 'denied' && locSheet && !locSheet.hidden) locSheet.hidden = true; }, 1500);
  function howToAllow() {
    const ua = navigator.userAgent, ios = /iP(hone|ad|od)/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1), home = navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
    if (ios && home) return 'Location is off for this home-screen app. It uses Safari’s website setting: 1) iPhone Settings → Privacy & Security → Location Services (on) → Safari Websites → While Using the App, Precise Location on. 2) iPhone Settings → Apps → Safari → Location → Ask or Allow. 3) Close Ridanza completely (swipe it away), open it again and tap Allow when asked. Or tap TRY AGAIN here.';
    if (ios && /CriOS/.test(ua)) return 'Location is off for Chrome or for this site. 1) iPhone Settings → Apps → Chrome → Location → While Using the App (and Precise Location on). 2) Also check Settings → Privacy & Security → Location Services is on. 3) Come back here and tap TRY AGAIN; if Chrome asks, choose Allow.';
    if (ios && /FxiOS|EdgiOS/.test(ua)) return 'Location is off for this browser. iPhone Settings → Apps → this browser → Location → While Using the App. Then come back and tap TRY AGAIN.';
    if (ios) return 'Location is off for ' + (home ? 'Ridanza' : 'Safari') + '. iPhone Settings → Privacy & Security → Location Services (on) → Safari Websites → While Using the App. In Safari you can also tap the “aA” or page icon by the address → Website Settings → Location → Allow. Then come back and tap TRY AGAIN.';
    return 'Location is off for this site. Tap the lock or tune icon by the address → Permissions → Location → Allow. Also check that the phone’s Location is on. Then tap TRY AGAIN.';
  }
  function renderPanel() {
    const s = S(), inRide = !!(s && s.ride && !s.demo && !s.solo), lv = (b, w) => (b ? 'bad' : w ? 'warn' : 'ok');
    const gpsTxt = { ok: 'OK', coarse: 'ROUGH', lost: 'LOST', denied: 'OFF', idle: 'WAITING', unsupported: 'NONE' }[G.state] || G.state;
    const conn = navigator.connection ? (navigator.connection.effectiveType || '').toUpperCase() : '';
    const inc = LOG.slice(-6).reverse().map((it) => `<li><b>${esc(it.sys.toUpperCase())}</b> ${esc(it.what)} · ${new Date(it.start).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}${it.end ? ' · fixed in ' + Math.max(1, Math.round((it.end - it.start) / 1000)) + ' s' + (it.fix ? ' (' + esc(it.fix) + ')' : '') : ' · <u>ongoing</u>'}</li>`).join('');
    panel.innerHTML = `<div class='ow-h'><b>OVERWATCH · SYSTEM HEALTH</b><small>Checks GPS, position sharing, the live link and the map every second, and switches to a backup when one fails.</small></div>`
      + row('GPS', lv(G.state === 'denied' || G.state === 'lost', G.state === 'coarse' || G.state === 'idle'), gpsTxt + (G.acc ? ' · ±' + G.acc + ' m' : ''), (G.state === 'denied' ? howToAllow() : 'Last fix ' + ago(G.fixT) + (G.quiet ? ' · standing still' : '') + (G.est ? ' · estimating' : '') + ' · checks after ' + Math.round(O.tune.probeMs / 1000) + ' s quiet · ' + G.restarts + ' restarts'))
      + (G.state === 'denied' ? `<button type='button' class='key wide' id='ow-gps-retry'>${G.retrying ? 'ASKING THE PHONE…' : 'TRY AGAIN'}</button>` : '')
      + row('SIGNAL', lv(navigator.onLine === false, false), navigator.onLine === false ? 'OFFLINE' : 'ONLINE' + (conn ? ' · ' + conn : ''), '')
      + row('SHARING', lv(!!openInc.sync, !!Q.gap || !!Q.pending), inRide ? (Q.lastOk ? 'SENT ' + ago(Q.lastOk).toUpperCase() : 'WAITING') : 'NOT IN A RIDE', inRide ? 'Round trip ' + (Q.rtt != null ? Q.rtt + ' ms' : '—') + ' · ' + (Q.pending ? '1 waiting' : 'nothing waiting') + (Q.fails ? ' · ' + Q.fails + ' failed' : '') + (T.pts.length ? ' · ' + T.pts.length + ' points of your path kept to send' : '') : '')
      + row('LIVE LINK', lv(false, inRide && L.poll), inRide ? (L.poll ? 'DOWN · FETCHING EVERY ' + Math.round(O.tune.pollMs / 1000) + ' S' : String(L.st || 'idle').toUpperCase()) : 'NOT IN A RIDE', inRide ? [L.poll ? 'Status ' + String(L.st || 'none') + (L.err ? ' · ' + L.err : '') + (L.resubs ? ' · rebuilt ' + L.resubs + ' time' + (L.resubs > 1 ? 's' : '') : '') + '. The ride still updates by fetching.' : '', L.lastFetch ? 'Last catch-up ' + ago(L.lastFetch.at) + ' (' + L.lastFetch.why + ')' : ''].filter(Boolean).join(' ') : '')
      + row('MAP', lv(false, M.backup), M.backup ? 'BACKUP MAP' : 'OPENFREEMAP', M.tiles + ' tiles kept on this phone · ' + M.hits + ' served from it')
      + (inc ? `<div class='ow-inc'><b>RECENT INCIDENTS</b><ul>${inc}</ul></div>` : `<div class='ow-inc'><small>No incidents recorded on this phone.</small></div>`)
      + (window.AppErrors && AppErrors.recent.length ? `<div class='ow-inc'><b>PROBLEMS CAUGHT</b><ul>${AppErrors.recent.slice(0, 5).map((x) => `<li><b>${esc(x.kind.replace(/_/g, ' ').toUpperCase())}</b> ${esc(x.message)}${x.n > 1 ? ' ×' + x.n : ''} · ${new Date(x.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}${x.handled ? ' · <u>' + esc(x.handled) + '</u>' : ''}</li>`).join('')}</ul><small>${AppErrors.sent} reported to the app’s error log${AppErrors.queue.length ? ' · ' + AppErrors.queue.length + ' waiting' : ''}.</small></div>` : '');
  }
  document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('#ow-gps-retry'); if (!b || !O.retryGps) return; b.textContent = 'ASKING THE PHONE…';
    O.retryGps(true).then((ok) => { try { V() && V().toast(ok ? '📍 Location is back on.' : G.state === 'denied' ? 'Still off. Follow the steps above, then tap TRY AGAIN.' : 'Location is allowed. Waiting for the first position…', 4000); } catch (_) {} paint(); }); });
  setInterval(paint, 2000);
  document.addEventListener('DOMContentLoaded', paint);
})();
