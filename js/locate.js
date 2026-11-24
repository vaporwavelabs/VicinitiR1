/* ===== RIDANZA positioning help: the group's path, the road from the map, confirm where you are, diagnostics =====
   When the GPS is lost the rider's marker is estimated (js/overwatch.js). This module gives that estimate more to go on.

   THE GROUP'S PATH (Locate.crowd)  Every position every rider on the ride reports is pooled on this phone into the
       path each of them actually rode (their live positions, and the paths they send after a gap in signal), with
       the rider's own track. A rider who loses GPS further back is then moved along the path the riders ahead really
       took, bends, pace and all, even where no route was planned. How many riders passed that way is counted: more
       riders, more trust. It lasts for the ride, stays on the phones of that ride, and is never stored on a server.
   THE ROAD FROM THE MAP           With no route and nobody ahead, the road the rider was on is read from the map's
       own road lines and followed, straight on through junctions.
   CONFIRM WHERE YOU ARE           When the app is not sure (nothing to follow, or it has guessed for too long) it
       asks. One tap opens the map with a crosshair: move the map under it, I'M HERE. The spot is pulled onto the
       nearest road or the group's path (within 80 m), and the estimate starts again from there.
   DIAGNOSTICS                     Settings › RECORD POSITION DIAGNOSTICS keeps the raw GPS fixes, estimates and
       confirmations of this phone (the last 20,000 entries, kept through a reload) so they can be saved as a file and replayed to tune the
       estimate (tests/replay.js). The log is never sent; the rider saves and shares the file. (The panel's DATABASE
       line does save the rider's own latest position to their account while navigating: see PN.push.) */
(function () {
  'use strict';
  const V = window.__V, O = window.Overwatch; if (!V || !V.S || !O || window.Locate) return;
  const S = V.S, d = document, D2R = Math.PI / 180;
  const toast = (t, ms) => { try { V.toast(t, ms); } catch (_) {} };
  const ls = (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } };
  const dist = (a, b) => Math.hypot((a[1] - b[1]) * 110540, (a[0] - b[0]) * 111320 * Math.cos(a[1] * D2R));
  const brg = (a, b) => (Math.atan2((b[0] - a[0]) * Math.cos(a[1] * D2R) * 111320, (b[1] - a[1]) * 110540) / D2R + 360) % 360;
  const turn = (x, y) => Math.abs(((x - y + 540) % 360) - 180);
  const L = window.Locate = {};

  /* ---------------- the group's path ---------------- */
  const C = L.crowd = { ride: null, paths: new Map(), MAX: 500 };
  const seenAt = (p) => p._rx || Date.parse(p.recorded_at || '') || 0;
  function add(id, lng, lat, t) {
    if (!isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) return;
    let p = C.paths.get(id); if (!p) C.paths.set(id, p = []);
    const last = p[p.length - 1];
    if (last) { if (t <= last[2]) return; const m = dist(last, [lng, lat]); if (m < 20) return; if (m > 3000) p.length = 0; }   // a jump of miles is a new stretch, not a line across the map
    p.push([lng, lat, t]); if (p.length > C.MAX) p.splice(0, p.length - C.MAX);
  }
  C.collect = () => {
    const r = S.ride; if (!r || S.demo || S.sim || !S.user) { if (C.ride) { C.ride = null; C.paths.clear(); } return; }
    if (C.ride !== r.id) { C.ride = r.id; C.paths.clear(); C.trails = new Set(); }
    const now = Date.now();
    for (const [id, p] of S.positions) {
      if (!p || p.lat == null || id === S.user.id) continue;
      // a path sent after a gap in signal: its points first, in their own time
      if (Array.isArray(p.trail) && p.trail.length > 1) { const k = id + ':' + p.trail[p.trail.length - 1][2]; if (!C.trails.has(k)) { C.trails.add(k); const old = C.paths.get(id) || [], pts = old.concat(p.trail.filter((q) => Array.isArray(q)).map((q) => [+q[1], +q[0], +q[2] * 1000])).sort((a, b) => a[2] - b[2]); C.paths.set(id, []); for (const q of pts) add(id, q[0], q[1], q[2]); } }
      const t = seenAt(p); if (t && now - t < 900000) add(id, +p.lng, +p.lat, t);
    }
    if (S.me && S.me.lat != null && O.gps.state !== 'lost') add(S.user.id, S.me.lng, S.me.lat, S.me.t || now);
  };
  // the group's path through a place, in the direction of travel: the longest one going that way, and how many riders rode it
  C.lineNear = (lat, lng, hd) => {
    let best = null, n = 0;
    for (const [id, p] of C.paths) {
      if (p.length < 3) continue;
      const at = O.onLine(p, lat, lng); if (!at || at.d > 45 || turn(hd, at.brg) > 60) continue;   // paths are in riding order: only ones going the rider's way
      n++;
      let ahead = (1 - at.t) * dist(p[at.i], p[at.i + 1]); for (let i = at.i + 1; i < p.length - 1; i++) ahead += dist(p[i], p[i + 1]);
      if (id === (S.user && S.user.id)) continue;   // your own track ends where you are: it counts as a rider, but is not a way forward
      if (ahead > 80 && (!best || ahead > best.ahead)) best = { cs: p.map((q) => [q[0], q[1]]), ahead, id };
    }
    return best ? { cs: best.cs, kind: 'group', n, ahead: Math.round(best.ahead) } : null;
  };

  /* ---------------- the road, read from the map ---------------- */
  // every road line the map has loaded near a place, as [lng, lat] lists (a test can put its own in Locate.roads)
  /* Reading the map's roads is the heavy part (thousands of lines in a city), so it is done seldom: the whole set is
     read once and kept for 30 s or until the rider has moved 400 m, with each line's bounding box, and every question
     after that ("which roads are within 300 m?") is answered from that copy. */
  const BB = new WeakMap();
  const boxOf = (cs) => { let b = BB.get(cs); if (!b) { let x0 = 180, y0 = 90, x1 = -180, y1 = -90; for (const q of cs) { if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0]; if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1]; } b = [x0, y0, x1, y1]; BB.set(cs, b); } return b; };
  const nearBox = (cs, lat, lng, dLat, dLng) => { const b = boxOf(cs); return lng >= b[0] - dLng && lng <= b[2] + dLng && lat >= b[1] - dLat && lat <= b[3] + dLat; };
  const RC = { t: 0, lat: 0, lng: 0, lines: [], reads: 0 };
  function allRoads(lat, lng) {
    const map = S.map && S.map.map; if (!map || !map.querySourceFeatures) return [];
    if (RC.lines.length && Date.now() - RC.t < 30000 && Math.abs(lat - RC.lat) < 0.0036 && Math.abs(lng - RC.lng) < 0.0043 && RC.map === map) return RC.lines;
    let fs = []; try { fs = map.querySourceFeatures('pm', { sourceLayer: 'transportation' }); } catch (_) { return RC.lines; }
    const out = [];
    for (const f of fs) {
      const pr = f.properties || {}; if (/^(path|track|rail|transit|ferry|pier|aerialway)$/.test(pr.class || '')) continue;
      const g = f.geometry; if (!g) continue;
      for (const line of g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : []) if (line.length > 1) out.push(line);
    }
    RC.t = Date.now(); RC.lat = lat; RC.lng = lng; RC.lines = out; RC.map = map; RC.reads++;
    return out;
  }
  L.roadReads = () => RC.reads;
  L.roads = (lat, lng, m) => {
    const dLat = m / 110540, dLng = m / (111320 * Math.cos(lat * D2R)), out = [];
    for (const line of allRoads(lat, lng)) if (nearBox(line, lat, lng, dLat, dLng)) out.push(line);
    return out;
  };
  // the road through a place in a direction, followed onward: at the end of each piece, the piece that carries on straightest
  L.roadLine = (lat, lng, hd, lines) => {
    lines = lines || L.roads(lat, lng, 2500); if (!lines.length) return null;
    let cur = null;
    const pLat = 50 / 110540, pLng = 50 / (111320 * Math.cos(lat * D2R));
    for (const cs of lines) { if (!nearBox(cs, lat, lng, pLat, pLng)) continue; const at = O.onLine(cs, lat, lng); if (!at || at.d > 35) continue; const off = turn(hd, at.brg), dir = off < 40 ? 1 : off > 140 ? -1 : 0; if (!dir) continue; if (!cur || at.d < cur.at.d) cur = { cs, at, dir }; }
    if (!cur) return null;
    const out = [O.along(cur.cs, cur.at, 0, 1)].map((p) => [p.lng, p.lat]); let total = 0;
    const used = new Set();
    for (let hop = 0; hop < 60 && total < 4000; hop++) {
      // to the end of this piece, the way we are going
      const { cs, at, dir } = cur; used.add(cs);
      if (dir > 0) for (let i = at.i + 1; i < cs.length; i++) { total += dist(out[out.length - 1], cs[i]); out.push(cs[i]); }
      else for (let i = at.i; i >= 0; i--) { total += dist(out[out.length - 1], cs[i]); out.push(cs[i]); }
      const end = out[out.length - 1], heading = out.length > 1 ? brg(out[out.length - 2], end) : hd;
      // the piece that carries on from here: within 12 m of the end, and the smallest change of direction (60 degrees at most)
      let nx = null;
      for (const c2 of lines) { if (used.has(c2) || !nearBox(c2, end[1], end[0], pLat, pLng)) continue; const a2 = O.onLine(c2, end[1], end[0]); if (!a2 || a2.d > 12) continue;
        for (const dr of [1, -1]) { const room = dr > 0 ? a2.i < c2.length - 1 && !(a2.i === c2.length - 2 && a2.t > 0.98) : a2.i > 0 || a2.t > 0.02; if (!room) continue;
          const b2 = (a2.brg + (dr < 0 ? 180 : 0)) % 360, tn = turn(heading, b2); if (tn <= 60 && (!nx || tn < nx.tn)) nx = { cs: c2, at: a2, dir: dr, tn }; } }
      if (!nx) break; cur = nx;
    }
    return out.length > 1 && total > 60 ? { cs: out, kind: 'road', len: Math.round(total) } : null;
  };
  // what the estimate should follow from a place (js/overwatch.js asks once per GPS loss): the group's path, else the road
  L.lineFor = (lat, lng, hd) => { try { C.collect(); } catch (_) {} return C.lineNear(lat, lng, hd) || L.roadLine(lat, lng, hd); };
  // pull a point the rider chose onto the nearest road or group path within 80 m
  L.snap = (lat, lng) => {
    let best = null;
    const tryLine = (cs, kind) => { const at = O.onLine(cs, lat, lng); if (at && at.d <= 80 && (!best || at.d < best.d)) { const p = O.along(cs, at, 0, 1); best = { lat: p.lat, lng: p.lng, d: at.d, kind, brg: at.brg }; } };
    for (const p of C.paths.values()) if (p.length > 1) tryLine(p, 'group');
    const rt = S.nav && S.nav.rt && S.nav.rt.geometry && S.nav.rt.geometry.coordinates; if (rt && rt.length > 1) tryLine(rt, 'route');
    for (const cs of L.roads(lat, lng, 120)) tryLine(cs, 'road');
    return best;
  };

  /* ---------------- confirm where you are ---------------- */
  let pill = null, bar = null, cross = null, mode = false;
  function ui() {
    if (pill) return;
    pill = d.createElement('button'); pill.type = 'button'; pill.id = 'lc-ask'; pill.hidden = true;
    pill.innerHTML = '<span aria-hidden="true">📍</span><b>NOT SURE WHERE YOU ARE</b><small>TAP TO CONFIRM</small>';
    pill.setAttribute('aria-label', 'The app is not sure where you are. Tap to confirm your position on the map');
    pill.onclick = () => L.ask(true);
    cross = d.createElement('div'); cross.id = 'lc-cross'; cross.hidden = true; cross.setAttribute('aria-hidden', 'true');
    bar = d.createElement('div'); bar.id = 'lc-bar'; bar.hidden = true; bar.setAttribute('role', 'dialog'); bar.setAttribute('aria-label', 'Confirm where you are');
    bar.innerHTML = '<p>Move the map so the cross is where you are.</p><div><button type="button" id="lc-no">CANCEL</button><button type="button" id="lc-yes">I’M HERE</button></div>';
    (d.getElementById('device') || d.body).append(pill, cross, bar);
    bar.querySelector('#lc-no').onclick = () => L.ask(false);
    bar.querySelector('#lc-yes').onclick = () => { const m = S.map && S.map.map; if (!m) return L.ask(false); const c = m.getCenter(); L.here(c.lat, c.lng); };
  }
  L.ask = (on) => {
    ui(); const m = S.map && S.map.map; mode = !!on && !!m && O.gps.state === 'lost';
    bar.hidden = cross.hidden = !mode; d.body.classList.toggle('lc-on', mode);
    if (mode) { pill.hidden = true; try { S.camFree = true; V.setFollowUI && V.setFollowUI(false); const e = O.gps.est, f = O.lastFix && O.lastFix(), at = e ? [e.lng, e.lat] : f ? [f.coords.longitude, f.coords.latitude] : null; if (at) m.easeTo({ center: at, zoom: Math.max(m.getZoom(), 16), pitch: 0, bearing: 0, duration: 400 }); } catch (_) {} }
    else { try { S.camFree = false; V.setFollowUI && V.setFollowUI(true); V.applyCam && V.applyCam(true); } catch (_) {} }
  };
  L.here = (lat, lng) => {
    const sn = L.snap(lat, lng), p = sn || { lat, lng };
    const ok = O.confirm(p.lat, p.lng, { by: sn ? sn.kind : 'map' });
    L.ask(false);
    if (ok) toast(sn ? '📍 Got it. Placed on the ' + (sn.kind === 'group' ? 'group’s path' : sn.kind) + ', ' + Math.round(sn.d) + ' m from where you pointed.' : '📍 Got it. Estimating from there.', 3500);
    else toast('GPS is back: no need to confirm.', 2500);
    return ok;
  };
  // ask when the app is not sure: nothing to follow, or it has stopped guessing. Not while confirming, and at most once a minute.
  let askedAt = 0, lostSince = 0;
  function watch() {
    ui();
    const g = O.gps, e = g.est, lost = g.state === 'lost', inUse = !!(S.ride || S.solo || S.nav) && !S.demo && !S.sim;
    if (!lost && mode) L.ask(false);
    if (!lost) lostSince = 0; else if (!lostSince) lostSince = Date.now();
    const want = lost && Date.now() - lostSince >= 4000 && inUse && !mode && (!e || e.conf === 'low' || e.hold);   // not in the first seconds: a phone that has just woken up answers within a moment
    if (want && pill.hidden && Date.now() - askedAt > 60000) { askedAt = Date.now(); pill.hidden = false; note('ask', { conf: e ? e.conf : 'none' }); }
    if (!want && !pill.hidden) pill.hidden = true;
  }

  /* ---------------- diagnostics ---------------- */
  const DG = L.diag = { on: false, log: [], MAX: 20000 };
  // kept through a reload or the app being closed (about 1 MB at most), so a recording runs on across the whole day
  try { const k = JSON.parse(ls('dgLog') || 'null'); if (Array.isArray(k)) DG.log = k; } catch (_) {}
  let savedN = -1;
  DG.keep = () => { if (DG.log.length === savedN) return; try { localStorage.setItem('dgLog', JSON.stringify(DG.log)); savedN = DG.log.length; } catch (_) { DG.log.splice(0, Math.ceil(DG.log.length / 2)); try { localStorage.setItem('dgLog', JSON.stringify(DG.log)); } catch (__) {} } };
  addEventListener('pagehide', () => { if (DG.on || savedN !== DG.log.length) DG.keep(); });
  const diagOn = () => { const el = d.getElementById('st-diag'); return el ? el.checked : ls('st-diag') === '1'; };
  const r5 = (x) => (x == null || isNaN(x) ? null : +(+x).toFixed(5)), r1 = (x) => (x == null || isNaN(x) ? null : +(+x).toFixed(1));
  function note(kind, o) {
    if (!DG.on) return; const t = Date.now(); let e = null;
    if (kind === 'fix') e = ['f', t, r5(o.lat), r5(o.lng), r1(o.acc), r1(o.speed), r1(o.heading), o.src || ''];
    else if (kind === 'est') { const last = DG.log[DG.log.length - 1]; if (last && last[0] === 'e' && t - last[1] < 900) return; e = ['e', t, r5(o.lat), r5(o.lng), r1(o.acc), o.mode, o.conf, o.hold ? 1 : 0]; }
    else if (kind === 'confirm') e = ['c', t, r5(o.lat), r5(o.lng), o.by || ''];
    else e = [kind[0] === 'a' ? 'a' : 'x', t, JSON.stringify(o || {}).slice(0, 80)];
    DG.log.push(e); if (DG.log.length > DG.MAX) DG.log.splice(0, DG.log.length - DG.MAX);
  }
  L.note = note;
  let lastTrace = 0;
  function pullFixes() {   // the raw fixes, as the phone gave them (js/overwatch.js keeps the latest 30)
    if (!DG.on) return; const tr = O.trace || [], f = O.lastFix && O.lastFix();
    for (const x of tr) if (x.t > lastTrace) { lastTrace = x.t; const cur = f && Math.abs(f.coords.latitude - x.lat) < 1e-4 ? f.coords : null; DG.log.push(['f', x.t, x.lat, x.lng, x.acc, x.speed !== undefined ? x.speed : cur ? r1(cur.speed) : null, x.heading !== undefined ? x.heading : cur ? r1(cur.heading) : null, x.src + (x.used ? '' : ':dropped')]); }
    if (DG.log.length > DG.MAX) DG.log.splice(0, DG.log.length - DG.MAX);
  }
  DG.file = () => ({ app: 'ridanza', kind: 'position-diagnostics', v: 1, made: new Date().toISOString(), ua: navigator.userAgent, note: 'f = GPS fix [t, lat, lng, accuracy m, speed m/s, heading, source]; e = estimate [t, lat, lng, accuracy, mode, confidence, held]; c = position given by the rider while GPS was lost; a = asked; m = comparison every 5 s [t, gps lat, gps lng, map lat, map lng, map-gps m, database-gps m, database age s, confirmed 0/1]; d = database read [t, gps lat, gps lng, db lat, db lng, m apart, age s, ride|nav]; k = rider pressed CONFIRM [t, gps lat, gps lng, map lat, map lng, map-gps m, db lat, db lng, db-gps m, db age s]; s = self-test of the estimate [t, mode, speed changing 0/1, seconds pretended lost, metres out, circle m, speed m/s]', log: DG.log.slice() });
  DG.save = async () => {
    if (!DG.log.length) return toast('Nothing recorded yet. Turn it on, then ride.', 3000);
    const name = 'ridanza-position-' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-') + '.json', blob = new Blob([JSON.stringify(DG.file())], { type: 'application/json' });
    try { const file = new File([blob], name, { type: 'application/json' }); if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'Ridanza position diagnostics' }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
    const a = d.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; d.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
    toast('Saved ' + name, 3000);
  };
  function paintDiag() { const el = d.getElementById('st-diag-n'); if (el) { const t = DG.on || DG.log.length ? DG.log.length + ' ENTRIES' : ''; if (el.textContent !== t) el.textContent = t; } }
  d.addEventListener('change', (e) => { if (e.target && e.target.id === 'st-diag') { DG.on = diagOn(); if (DG.on) { lastTrace = Date.now(); toast('Diagnostics on. Anonymous notes on GPS quality by area go to the shared positioning database (no name, no exact position). While navigating, your latest position is saved to your account for the comparison and deleted when you switch this off.', 8000); } else PN.forget(); paintDiag(); } });
  d.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('#st-forget')) PN.forget(); });
  d.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('#st-diag-save, #st-diag-clear'); if (!b) return; if (b.id === 'st-diag-save') DG.save(); else { DG.log.length = 0; DG.keep(); paintDiag(); toast('Diagnostics cleared.', 2000); } });

  /* Replay (tests/replay.js, or the console): run the estimator over a recorded file with a stretch of its GPS fixes
     withheld, and say how far the estimate was from the fixes it did not see. */
  L.replay = (file, fromS, toS, opt) => {
    const fx = (file.log || file).filter((e) => e[0] === 'f' && !/dropped/.test(e[7] || '') && e[2] != null).map((e) => ({ t: e[1], lat: e[2], lng: e[3], acc: e[4], speed: e[5], heading: e[6] }));
    if (fx.length < 3) return null;
    const t0 = fx[0].t + fromS * 1000, t1 = fx[0].t + toS * 1000, before = fx.filter((f) => f.t <= t0), held = fx.filter((f) => f.t > t0 && f.t <= t1); if (!before.length || !held.length) return null;
    const a = before[before.length - 1], prev = before[before.length - 2];
    const speed = a.speed != null ? a.speed : prev ? dist([prev.lng, prev.lat], [a.lng, a.lat]) / Math.max(0.5, (a.t - prev.t) / 1000) : 0;
    const heading = a.heading != null ? a.heading : prev ? brg([prev.lng, prev.lat], [a.lng, a.lat]) : null;
    const vh = before.filter((f) => f.speed != null && a.t - f.t <= 6000).map((f) => [f.t, f.speed]), accel = opt && opt.steady ? 0 : O.accelOf(vh);
    const line = opt && opt.line ? { cs: opt.line, kind: opt.kind || 'route' } : opt && opt.lines ? L.roadLine(a.lat, a.lng, heading, opt.lines) : null;
    const errs = []; let dr = null;
    for (const f of held) { const r = O.reckon({ lat: a.lat, lng: a.lng, speed, heading, acc: a.acc, age: (f.t - a.t) / 1000, line: line && line.cs, kind: line && line.kind, accel, dr }); if (!r) break; if (r.dr) dr = r.dr; errs.push({ age: Math.round((f.t - a.t) / 1000), err: Math.round(dist([r.lng, r.lat], [f.lng, f.lat])), acc: Math.round(r.acc), conf: r.conf, hold: !!r.hold }); }
    const es = errs.map((e) => e.err).sort((x, y) => x - y);
    return { mode: line ? line.kind : 'line', speed: +speed.toFixed(1), accel: +accel.toFixed(2), n: errs.length, median: es[Math.floor(es.length / 2)], worst: es[es.length - 1], inside: errs.filter((e) => e.err <= e.acc).length, errs };
  };

  /* ---------------- the diagnostics panel (menu › DIAGNOSTICS) ----------------
     With diagnostics on, a small panel on the map compares three answers to "where is this rider" as they change:
       GPS        what the phone says (latitude, longitude, accuracy)
       MAP        where the app draws the rider: on the route or road it has matched, or the estimate when GPS is lost
       DATABASE   the position stored for this rider on the server, how far it is from the GPS position and how old it
                  is: in a group ride the copy the group sees; when navigating or riding solo, a private copy kept
                  only while diagnostics is on (see PN.push).
     CONFIRM marks the moment as checked by the rider ("the map has me in the right place"): the panel shows CONFIRMED
     or NOT CONFIRMED, and the three positions and their differences are written to the diagnostics log either way,
     so the file shows which readings a person vouched for. With GPS lost, CONFIRM opens the "where are you" screen. */
  const fmt = (x) => (x == null || isNaN(x) ? '—' : (+x).toFixed(5)), mOf = (a, b) => (a && b && a.lat != null && b.lat != null ? Math.round(dist([a.lng, a.lat], [b.lng, b.lat])) : null);
  const PN = L.panel = { db: null, dbAt: 0, ok: null, busy: false };
  let pn = null;
  PN.read = () => {   // the three positions, now
    const g = O.gps, f = O.lastFix && O.lastFix(), lost = g.state === 'lost';
    const gps = f && !lost ? { lat: f.coords.latitude, lng: f.coords.longitude, acc: Math.round(f.coords.accuracy || 0) } : null;
    let map = null;
    if (lost && g.est) map = { lat: g.est.lat, lng: g.est.lng, how: 'ESTIMATE · ' + String(g.est.mode).toUpperCase() };
    else if (S.me && S.me.lat != null) map = { lat: S.me.lat, lng: S.me.lng, how: S.me.snapped != null ? 'ON ROUTE' : 'AS GPS' };
    if (map && gps && map.how === 'AS GPS') { let sn = null; const c = PN.sn; if (c && Date.now() - c.t < 3000 && Math.abs(c.lat - gps.lat) < 0.00014 && Math.abs(c.lng - gps.lng) < 0.00016) sn = c.sn; else { try { sn = L.snap(gps.lat, gps.lng); } catch (_) {} PN.sn = { t: Date.now(), lat: gps.lat, lng: gps.lng, sn }; } if (sn && sn.d <= 30) map = { lat: sn.lat, lng: sn.lng, how: 'ON ' + (sn.kind === 'group' ? 'GROUP PATH' : sn.kind.toUpperCase()) }; }
    const db = PN.db && PN.db.lat != null ? PN.db : null;
    return { gps, map, db, mapOff: mOf(gps, map), dbOff: mOf(gps || map, db), dbAge: db ? Math.max(0, Math.round((Date.now() - db.t) / 1000)) : null, lost };
  };
  /* the position the server holds for this rider.
     GROUP RIDE   the row the group sees (positions), read back.
     NAVIGATION / SOLO RIDE   nothing is stored for the group there, so while diagnostics is on the phone saves its own
                  latest GPS position to the rider's account (diag_positions: one row, readable by that rider alone)
                  every 5 s and reads it back. The row is deleted when diagnostics is switched off or the rider
                  deletes their location history. Estimates are never saved, only real GPS fixes. */
  const group = () => !!(S.ride && !S.solo), navMode = () => !group() && !!(S.nav || S.solo || S.target);
  let ownAt = 0, ownRow = false;
  PN.push = async () => {
    const sb = V.sb, f = O.lastFix && O.lastFix(); if (!sb || !S.user || S.demo || S.sim || !navMode() || O.gps.state === 'lost' || !f || Date.now() - ownAt < 5000) return;
    ownAt = Date.now();
    try { const { error } = await sb.from('diag_positions').upsert({ user_id: S.user.id, lat: +f.coords.latitude.toFixed(6), lng: +f.coords.longitude.toFixed(6), accuracy_m: Math.round(f.coords.accuracy || 0), recorded_at: new Date().toISOString() }); if (!error) ownRow = true; } catch (_) {}
  };
  PN.forget = async () => { const sb = V.sb; ownRow = false; PN.db = null; if (!sb || !S.user || S.demo) return; try { await sb.from('diag_positions').delete().eq('user_id', S.user.id); } catch (_) {} };
  PN.fetch = async () => {
    const sb = V.sb, r = S.ride; if (PN.busy) return;
    if (!sb || S.demo || S.sim || !S.user) { PN.db = null; PN.why = S.user ? 'DEMO' : 'SIGN IN TO COMPARE'; return; }
    const g = group(); if (!g && !navMode()) { PN.db = null; PN.why = 'NOT RIDING OR NAVIGATING'; return; }
    PN.busy = true; PN.dbAt = Date.now(); PN.src = g ? 'ride' : 'nav';
    try {
      const q = g ? sb.from('positions').select('lat,lng,accuracy_m,recorded_at').eq('ride_id', r.id).eq('user_id', S.user.id) : sb.from('diag_positions').select('lat,lng,accuracy_m,recorded_at').eq('user_id', S.user.id);
      const { data, error } = await q.maybeSingle();
      if (error) { PN.db = null; PN.why = 'COULD NOT READ'; } else if (!data || data.lat == null || data.accuracy_m === -1) { PN.db = null; PN.why = data ? 'HIDDEN (SHARING OFF)' : 'NOTHING STORED YET'; } else { PN.db = { lat: +data.lat, lng: +data.lng, t: Date.parse(data.recorded_at) || Date.now() }; PN.why = ''; const x = PN.read(); DG.log.push(['d', Date.now(), r5(x.gps ? x.gps.lat : null), r5(x.gps ? x.gps.lng : null), r5(PN.db.lat), r5(PN.db.lng), x.dbOff, x.dbAge, PN.src]); }
    } catch (_) { PN.db = null; PN.why = 'NO SIGNAL'; } finally { PN.busy = false; }
  };
  PN.confirm = () => {
    if (O.gps.state === 'lost') return L.ask(true);
    const x = PN.read(); if (!x.gps && !x.map) return toast('No position yet.', 2000);
    PN.ok = { t: Date.now(), at: x.gps || x.map };
    DG.log.push(['k', Date.now(), r5(x.gps ? x.gps.lat : null), r5(x.gps ? x.gps.lng : null), r5(x.map ? x.map.lat : null), r5(x.map ? x.map.lng : null), x.mapOff, r5(x.db ? x.db.lat : null), r5(x.db ? x.db.lng : null), x.dbOff, x.dbAge]);
    { const at = x.gps || x.map; KB.report('confirm', at.lat, at.lng, x.gps ? x.gps.acc : null, x.mapOff); }
    toast('✔ Confirmed: the map has you in the right place. Added to the positioning database.', 2800); paintPanel();
  };
  // confirmed holds until the rider has moved 50 m on, or 60 s
  const confirmed = (x) => { const k = PN.ok; if (!k) return false; const cur = x.gps || x.map; if (Date.now() - k.t > 60000 || (cur && mOf(cur, k.at) > 50)) { PN.ok = null; return false; } return true; };
  let lastCmp = 0;
  function paintPanel() {
    const mb = d.getElementById('mn-diag'); if (mb) { mb.classList.toggle('on', DG.on); mb.setAttribute('aria-pressed', String(DG.on)); mb.textContent = DG.on ? 'DIAGNOSTICS ON' : 'DIAGNOSTICS'; }
    const show = DG.on && !d.body.classList.contains('ui2-auth') && !!(window.UI2 && (UI2.screen === 'home' || UI2.screen === 'ride'));
    if (!pn) { if (!show) return; pn = d.createElement('div'); pn.id = 'dg-panel'; pn.setAttribute('role', 'region'); pn.setAttribute('aria-label', 'Position diagnostics');
      pn.innerHTML = '<div class="dg-h"><b>DIAGNOSTICS</b><small id="dg-n"></small></div><dl><dt>GPS</dt><dd id="dg-gps"></dd><dt>MAP</dt><dd id="dg-map"></dd><dt>DATABASE</dt><dd id="dg-db"></dd><dt>AREA</dt><dd id="dg-area"></dd><dt>CALIBRATION</dt><dd id="dg-cal"></dd></dl><div class="dg-f"><span id="dg-st"></span><button type="button" id="dg-ok">CONFIRM</button></div>';
      (d.getElementById('device') || d.body).appendChild(pn); pn.querySelector('#dg-ok').onclick = PN.confirm; }
    pn.hidden = !show; if (!show) return;
    const x = PN.read(), ok = confirmed(x), set = (id, t) => { const el = pn.querySelector(id); if (el.textContent !== t) el.textContent = t; };
    set('#dg-n', DG.log.length + ' ENTRIES');
    set('#dg-gps', x.gps ? fmt(x.gps.lat) + ', ' + fmt(x.gps.lng) + ' ±' + x.gps.acc + ' m' : x.lost ? 'LOST' : 'WAITING');
    set('#dg-map', x.map ? fmt(x.map.lat) + ', ' + fmt(x.map.lng) + ' · ' + x.map.how + (x.mapOff != null ? ' · ' + x.mapOff + ' m from GPS' : '') : '—');
    set('#dg-db', x.db ? fmt(x.db.lat) + ', ' + fmt(x.db.lng) + ' · ' + (x.dbOff != null ? x.dbOff + ' m off · ' : '') + x.dbAge + ' s old' : PN.why || 'READING…');
    { const at = x.gps || x.map, t = at && KB.cells.size ? KB.around(at.lat, at.lng) : null; set('#dg-area', !at ? '—' : !KB.t ? 'READING…' : !t || !t.n ? 'NO REPORTS HERE YET' : t.n + ' REPORTS · GPS LOST ' + t.lost + ' · POOR ' + t.weak + ' · CONFIRMED ' + t.confirmed + (KB.weak(at.lat, at.lng) ? ' · WEAK GPS AREA' : '')); }
    { const C2 = L.cal, bits = []; for (const m of ['route', 'group', 'road', 'line']) for (const u of [false, true]) { const o = C2.own[m + (u ? ':u' : ':s')]; if (o && o.length) bits.push(m.toUpperCase() + (u ? ' (SPEED CHANGING)' : '') + ' ×' + C2.k(m, u).toFixed(1) + ' · ' + o.length + (o.length < 20 ? '/20' : '')); }
      set('#dg-cal', bits.length ? bits.join(' | ') : C2.hist.length ? 'TESTING… (NEEDS 15 S OF GOOD GPS WHILE MOVING)' : 'WAITING FOR GOOD GPS'); }
    const st = pn.querySelector('#dg-st'); st.textContent = ok ? '✔ CONFIRMED' : 'NOT CONFIRMED'; st.className = ok ? 'ok' : 'no';
    pn.querySelector('#dg-ok').textContent = x.lost ? 'CONFIRM WHERE' : ok ? 'CONFIRMED' : 'CONFIRM'; pn.querySelector('#dg-ok').disabled = ok && !x.lost;
    // the comparison itself is data: one line every 5 s (GPS, map, database, the differences, confirmed or not)
    if (Date.now() - lastCmp >= 5000 && (x.gps || x.map)) { lastCmp = Date.now(); DG.log.push(['m', lastCmp, r5(x.gps ? x.gps.lat : null), r5(x.gps ? x.gps.lng : null), r5(x.map ? x.map.lat : null), r5(x.map ? x.map.lng : null), x.mapOff, x.dbOff, x.dbAge, ok ? 1 : 0]); if (DG.log.length > DG.MAX) DG.log.splice(0, DG.log.length - DG.MAX); }
    PN.push();
    if (PN.db && PN.src && PN.src !== (group() ? 'ride' : 'nav')) { PN.db = null; PN.dbAt = 0; }   // a ride began or ended: the other copy
    if (Date.now() - PN.dbAt > (group() ? 10000 : 6000)) PN.fetch();
  }
  /* DATA COLLECTED: a small note at the bottom right of the map while diagnostics is on. It says how much has been
     collected (entries on this phone, reports sent to the positioning database, any still waiting for a signal) and
     what the latest item was, and it updates by itself: a brief glow each time something is added. */
  const KIND = { s: 'SELF-TEST OF THE ESTIMATE', f: 'GPS FIX', e: 'ESTIMATE', c: 'POSITION GIVEN', a: 'ASKED TO CONFIRM', m: 'GPS · MAP · DATABASE COMPARED', d: 'DATABASE READ', k: 'CONFIRMED BY YOU', x: 'NOTE' };
  let nt = null, ntSig = '', glowT = 0;
  function paintNote() {
    const show = DG.on && !d.body.classList.contains('ui2-auth') && !!(window.UI2 && (UI2.screen === 'home' || UI2.screen === 'ride'));
    if (!nt) { if (!show) return; nt = d.createElement('div'); nt.id = 'dg-note'; nt.setAttribute('role', 'status'); nt.setAttribute('aria-live', 'off');
      nt.innerHTML = '<b><i aria-hidden="true"></i>DATA COLLECTED</b><span id="dg-note-n"></span><small id="dg-note-l"></small>'; (d.getElementById('device') || d.body).appendChild(nt); }
    nt.hidden = !show; if (!show) return;
    const kb = L.kb || {}, n = DG.log.length, sent = kb.sent || 0, wait = (kb.pend || []).length, last = DG.log[n - 1];
    const cal = L.cal || {}, sentAll = sent + (cal.sent || 0), waitAll = wait + ((cal.pend || []).length > 100 ? cal.pend.length : 0);
    const line = n + (n === 1 ? ' ENTRY' : ' ENTRIES') + ' · ' + sentAll + ' SENT TO DATABASE' + (waitAll ? ' · ' + waitAll + ' WAITING' : '') + (cal.n ? ' · ' + cal.n + ' SELF-TESTS' : '');
    const what = last ? 'LATEST: ' + (KIND[last[0]] || 'NOTE') : 'NOTHING YET';
    const sig = n + '|' + sentAll + '|' + waitAll + '|' + (cal.n || 0);
    const a = nt.querySelector('#dg-note-n'), b = nt.querySelector('#dg-note-l'); if (a.textContent !== line) a.textContent = line; if (b.textContent !== what) b.textContent = what;
    if (sig !== ntSig) { const first = !ntSig; ntSig = sig; PN.noteAt = Date.now(); if (!first) { nt.classList.add('new'); clearTimeout(glowT); glowT = setTimeout(() => nt && nt.classList.remove('new'), 900); } }
    nt.setAttribute('aria-label', 'Diagnostics: ' + line.toLowerCase() + '. ' + what.toLowerCase());
  }
  PN.note = paintNote;
  PN.paint = paintPanel;
  d.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('#mn-diag'); if (!b) return; const c = d.getElementById('st-diag'); if (c) c.click(); else { try { localStorage.setItem('st-diag', DG.on ? '0' : '1'); } catch (_) {} DG.on = !DG.on; } setTimeout(paintPanel, 80); });
  setInterval(() => { if (d.visibilityState === 'visible') { try { paintPanel(); } catch (_) {} try { paintNote(); } catch (_) {} } }, 1000);

  /* ---------------- the positioning database (Locate.kb) ----------------
     What phones observe about GPS, by place, pooled on the server for every rider (db/2026-11-23-loc-reports.sql).
     IN   While DIAGNOSTICS is on, the phone adds short anonymous reports: a map square about 110 m across, and what
          happened there: a good fix (ok), a poor one (weak, worse than 40 m), GPS lost (lost), or the rider pressed
          CONFIRM (confirm, with how far the map was from GPS). No rider, no ride, no exact position. At most one of a
          kind per square every 10 minutes; kept on the phone with no signal and sent later.
     OUT  Every signed-in rider's phone reads the totals for the squares around it (kept for use offline) and uses
          them: where riders keep losing GPS (3 or more poor or lost reports, a third or more of all reports there,
          counting the neighbouring squares), the app
            - checks for a stalled GPS sooner, so the estimate starts sooner;
            - trusts an estimate along a road or route half as long again before it stops and asks (a tunnel is
              expected there);
            - says so once on the way in.
          The diagnostics panel shows the square's totals (AREA). */
  const KB = L.kb = { cells: new Map(), at: null, t: 0, pend: [], last: {}, busy: false };
  const ck = (lat, lng) => (+lat).toFixed(3) + ',' + (+lng).toFixed(3);
  try { const c = JSON.parse(ls('locCells') || 'null'); if (c && c.rows) { KB.at = c.at; KB.t = c.t; for (const r of c.rows) KB.cells.set(ck(r.lat, r.lng), r); } KB.pend = JSON.parse(ls('locPend') || '[]') || []; } catch (_) {}
  const keepPend = () => { try { localStorage.setItem('locPend', JSON.stringify(KB.pend.slice(-200))); } catch (_) {} };
  KB.report = (kind, lat, lng, acc, off) => {
    if (!DG.on || !S.user || S.demo || S.sim || lat == null || lng == null) return false;
    const k = kind + '|' + ck(lat, lng), now = Date.now(); if (now - (KB.last[k] || 0) < (kind === 'confirm' ? 60000 : 600000)) return false;
    KB.last[k] = now;
    KB.pend.push({ cell_lat: +(+lat).toFixed(3), cell_lng: +(+lng).toFixed(3), kind, acc_m: acc == null || isNaN(acc) ? null : Math.round(acc), off_m: off == null || isNaN(off) ? null : Math.round(off) });
    if (KB.pend.length > 200) KB.pend.splice(0, KB.pend.length - 200);
    keepPend(); KB.flush(); return true;
  };
  KB.flush = async () => {
    const sb = V.sb; if (KB.busy || !KB.pend.length || !sb || !S.user || S.demo || navigator.onLine === false) return;
    KB.busy = true; const batch = KB.pend.slice(0, 50);
    try { const { error } = await sb.from('loc_reports').insert(batch); if (!error) { KB.pend.splice(0, batch.length); KB.sent = (KB.sent || 0) + batch.length; keepPend(); } } catch (_) {} finally { KB.busy = false; }
  };
  // the totals around a place: fetched again after 3 km or 30 minutes
  KB.load = async (lat, lng) => {
    const sb = V.sb; if (KB.loading || !sb || !sb.rpc || !S.user || S.demo || navigator.onLine === false) return;
    if (KB.at && dist([KB.at[1], KB.at[0]], [lng, lat]) < 3000 && Date.now() - KB.t < 1800000) return;
    KB.loading = true;
    try { const { data, error } = await sb.rpc('loc_cells', { p_min_lat: lat - 0.06, p_min_lng: lng - 0.07, p_max_lat: lat + 0.06, p_max_lng: lng + 0.07 });
      if (!error && Array.isArray(data)) { KB.cells.clear(); for (const r of data) KB.cells.set(ck(r.lat, r.lng), r); KB.at = [lat, lng]; KB.t = Date.now(); try { localStorage.setItem('locCells', JSON.stringify({ at: KB.at, t: KB.t, rows: data.slice(0, 1500) })); } catch (_) {} }
      else KB.t = Date.now() - 1500000;   // could not read: try again in 5 minutes
    } catch (_) {} finally { KB.loading = false; }
  };
  KB.cell = (lat, lng) => KB.cells.get(ck(lat, lng)) || null;
  // the square and its 8 neighbours together
  KB.around = (lat, lng) => { const t = { n: 0, ok: 0, weak: 0, lost: 0, confirmed: 0 }; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const c = KB.cell(lat + i * 0.001, lng + j * 0.001); if (c) { t.n += c.n; t.ok += c.ok; t.weak += c.weak; t.lost += c.lost; t.confirmed += c.confirmed; } } return t; };
  KB.weak = (lat, lng) => { if (lat == null || !KB.cells.size) return false; const t = KB.around(lat, lng), bad = t.weak + t.lost; return bad >= 3 && bad / Math.max(1, t.n) >= 1 / 3; };
  let lostFor = 0, zoneSaid = 0, inZone = false;
  function kbTick() {
    const g = O.gps, f = O.lastFix && O.lastFix(); if (!f) return;
    const lat = f.coords.latitude, lng = f.coords.longitude, lost = g.state === 'lost';
    KB.load(lat, lng);
    // what this phone sees here, for the database
    if (lost) { if (lostFor !== g.fixT) { lostFor = g.fixT; KB.report('lost', lat, lng, f.coords.accuracy); } }
    else if (Date.now() - g.fixT < 4000 && g.state !== 'denied') { const a = f.coords.accuracy, k = a > 40 ? 'weak' : a <= 15 ? 'ok' : null;
      if (k && DG.on && Date.now() - (KB.last[k + '|' + ck(lat, lng)] || 0) >= 600000) { let off = null; try { const sn = (f.coords.speed || 0) >= 3 ? L.snap(lat, lng) : null; off = sn ? sn.d : null; } catch (_) {} KB.report(k, lat, lng, a, off); } }   // with how far the GPS was from the nearest road (while riding)
    if (KB.pend.length) KB.flush();
    // what the database says about here, for this phone
    const e = g.est, here = lost && e ? [e.lat, e.lng] : [lat, lng], weak = KB.weak(here[0], here[1]);
    O.zoneWeak = weak;
    if (weak && !inZone && !lost && (S.ride || S.solo || S.nav) && !S.demo && !S.sim && Date.now() - zoneSaid > 600000) { zoneSaid = Date.now(); toast('📡 Riders often lose GPS around here. If yours drops, the app keeps you on the road and tells you it is estimating.', 6000); }
    inZone = weak;
  }
  KB.tick = kbTick;
  addEventListener('online', () => KB.flush());
  setInterval(() => { if (d.visibilityState === 'visible') try { kbTick(); } catch (_) {} }, 2000);

  /* ---------------- continuous calibration (Locate.cal) ----------------
     A real loss of GPS is rare, so waiting for one teaches the app little. Instead, while DIAGNOSTICS is on and the GPS
     is good, the app keeps testing itself: every 10 seconds it takes where the rider was 15, 30 and 60 seconds ago,
     works out where it WOULD have put them by now had the GPS gone at that moment (the same estimator, the same road
     or route), and measures how far that is from where the GPS says they really are. Each test is a sample: how the
     estimate was made (route, group path, road, straight on), steady or changing speed, how old, how many metres
     out, and how big the circle would have been.
     ON THIS PHONE  the samples set how fast the uncertainty circle grows: for each way of estimating, the circle is
                    scaled so that the truth would have been inside it 9 times in 10 (never less than half or more
                    than 3 times the built-in size). 20 samples of a kind are needed before it changes anything.
     FOR EVERYONE   the samples (no place, no rider, no ride) go to the positioning database; every phone reads the
                    pooled result and uses it until it has enough samples of its own. */
  const CAL = L.cal = { hist: [], own: {}, all: {}, pend: [], n: 0, sent: 0, HZ: [15, 30, 60] };
  try { CAL.own = JSON.parse(ls('locCal') || '{}') || {}; CAL.all = JSON.parse(ls('locCalAll') || '{}') || {}; CAL.pend = JSON.parse(ls('locCalPend') || '[]') || []; } catch (_) {}
  const ckey = (mode, uns) => mode + (uns ? ':u' : ':s');
  const p90 = (a) => { const b = a.slice().sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(b.length * 0.9))]; };
  // how much to scale the circle for this way of estimating (1 = as built)
  CAL.k = (mode, uns) => { const o = CAL.own[ckey(mode, uns)], g = CAL.all[ckey(mode, uns)]; const v = o && o.length >= 20 ? p90(o) : g && g.n >= 200 ? g.p90 : 1; return Math.max(0.5, Math.min(3, v || 1)); };
  CAL.sample = (x) => {
    CAL.n++; const k = ckey(x.mode, x.unsteady), a = CAL.own[k] || (CAL.own[k] = []); a.push(+(x.err / Math.max(1, x.acc)).toFixed(2)); if (a.length > 200) a.shift();
    DG.log.push(['s', Date.now(), x.mode, x.unsteady ? 1 : 0, x.age, Math.round(x.err), Math.round(x.acc), r1(x.speed)]);
    CAL.pend.push({ mode: x.mode, unsteady: !!x.unsteady, age_s: x.age, err_m: Math.round(x.err), acc_m: Math.max(1, Math.round(x.acc)), speed: r1(x.speed) }); if (CAL.pend.length > 300) CAL.pend.splice(0, CAL.pend.length - 300);
  };
  let calAt = 0, calSave = 0, calSend = 0;
  CAL.tick = () => {
    const g = O.gps, f = O.lastFix && O.lastFix(), now = Date.now(); if (!f) return;
    const good = g.state === 'ok' && now - g.fixT < 3000 && (f.coords.accuracy || 99) <= 20;
    if (!good) { CAL.hist.length = 0; return; }   // only an unbroken run of good fixes is a fair test
    const c = f.coords, sp = c.speed != null && !isNaN(c.speed) ? c.speed : S.me && S.me.speed, hd = c.heading != null && !isNaN(c.heading) ? c.heading : S.me && S.me.heading;
    CAL.hist.push({ t: now, lat: c.latitude, lng: c.longitude, acc: c.accuracy || 10, speed: sp || 0, heading: hd, accel: O.accelOf(g.vh) }); while (CAL.hist.length && now - CAL.hist[0].t > 70000) CAL.hist.shift();
    if (!DG.on || S.demo || S.sim || now - calAt < 10000) return; calAt = now;
    CAL.turn = ((CAL.turn || 0) + 1) % CAL.HZ.length;
    for (const h of [CAL.HZ[CAL.turn]]) {   // one length a round, in turn: the work is spread out
      const past = CAL.hist.find((q) => Math.abs(now - q.t - h * 1000) <= 1500); if (!past || past.speed < 2 || past.heading == null) continue;
      let line = null; try { const rt = O.routeLine && O.routeLine(); const at = rt && O.onLine(rt, past.lat, past.lng); line = at && at.d < 60 ? { cs: rt, kind: 'route' } : L.lineFor(past.lat, past.lng, past.heading); } catch (_) {}
      const r = O.reckon({ lat: past.lat, lng: past.lng, speed: past.speed, heading: past.heading, acc: past.acc, age: h, line: line && line.cs, kind: line && line.kind, accel: past.accel });
      if (!r || r.hold) continue;
      CAL.sample({ mode: r.mode, unsteady: !!r.unsteady, age: h, err: dist([r.lng, r.lat], [c.longitude, c.latitude]), acc: r.acc, speed: past.speed });
    }
    if (now - calSave > 60000) { calSave = now; try { localStorage.setItem('locCal', JSON.stringify(CAL.own)); localStorage.setItem('locCalPend', JSON.stringify(CAL.pend)); } catch (_) {} DG.keep(); }
  };
  CAL.flush = async () => {
    const sb = V.sb; if (CAL.busy || !CAL.pend.length || !DG.on || !sb || !S.user || S.demo || navigator.onLine === false) return;
    CAL.busy = true; const batch = CAL.pend.slice(0, 100);
    try { const { error } = await sb.from('loc_calib').insert(batch); if (!error) { CAL.pend.splice(0, batch.length); CAL.sent += batch.length; try { localStorage.setItem('locCalPend', JSON.stringify(CAL.pend)); } catch (_) {} } } catch (_) {} finally { CAL.busy = false; }
  };
  CAL.load = async () => {
    const sb = V.sb; if (CAL.loading || !sb || !sb.rpc || !S.user || S.demo || navigator.onLine === false || Date.now() - (CAL.allAt || 0) < 3600000) return;
    CAL.loading = true; CAL.allAt = Date.now();
    try { const { data, error } = await sb.rpc('loc_calib_stats'); if (!error && Array.isArray(data)) { CAL.all = {}; for (const r of data) CAL.all[ckey(r.mode, r.unsteady)] = { n: r.n, p90: r.p90, median: r.median_err }; try { localStorage.setItem('locCalAll', JSON.stringify(CAL.all)); } catch (_) {} } } catch (_) {} finally { CAL.loading = false; }
  };
  setInterval(() => { if (d.visibilityState !== 'visible') return; try { CAL.tick(); } catch (_) {} if (Date.now() - calSend > 60000) { calSend = Date.now(); CAL.flush(); CAL.load(); } }, 2000);
  addEventListener('online', () => CAL.flush());

  DG.on = diagOn();
  setInterval(() => { if (d.visibilityState !== 'visible') return; try { C.collect(); } catch (_) {} try { watch(); } catch (_) {} try { pullFixes(); paintDiag(); } catch (_) {} }, 2000);
})();
