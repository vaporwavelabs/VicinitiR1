/* REGROUP: what a phone does by itself when it loses the group. No server is needed for any of it.
   Regroup points are the ride's own planned stops and its end, in order (ride setup: STOPS and END). The plan is on the
   phone from the moment the ride is opened (and is kept for reopening with no signal: rideSnap in js/app.js).
   In a group ride under way, when this phone has had NO CONTACT for three minutes (nothing heard from any other rider, or
   the phone itself offline for a minute), it says so once, shows a bar across the top with the next regroup point ahead
   of you and how far, and GO starts directions to it. Every rider's phone applies the same rule to the same plan, so a
   split group ends up waiting at the same place. The bar goes when the group is heard from again.
   The leaders' side is the ride manager's report ('rider_silent', js/app.js onEvent), which names the same point. */
(function (w) {
  'use strict';
  const d = w.document, V = () => w.__V || {}, S = () => V().S || {};
  const LOST_MS = 180e3, OFFLINE_MS = 60e3, NEAR = 150;
  const G = { lost: false, point: null, offAt: navigator.onLine === false ? Date.now() : 0 };
  const R = Math.PI / 180;
  const dist = (a, b) => { const x = (b.lng - a.lng) * R * Math.cos((a.lat + b.lat) / 2 * R), y = (b.lat - a.lat) * R; return Math.hypot(x, y) * 6371000; };
  w.addEventListener('offline', () => { G.offAt = G.offAt || Date.now(); }); w.addEventListener('online', () => { G.offAt = 0; });

  // the ride's regroup points, in riding order
  G.points = () => { const r = S().ride, out = []; if (!r) return out;
    (Array.isArray(r.route_stops) ? r.route_stops : []).forEach((s) => { if (s && s.lat != null && s.lng != null) out.push({ lat: +s.lat, lng: +s.lng, label: String(s.label || s.name || 'Stop').trim() }); });
    if (r.end_lat != null && r.end_lng != null) out.push({ lat: +r.end_lat, lng: +r.end_lng, label: String(r.end_label || 'the end of the ride').trim(), end: true });
    return out; };
  const line = () => { const g = S().ride && S().ride.route_geojson && S().ride.route_geojson.geometry; return g && g.type === 'LineString' && g.coordinates && g.coordinates.length > 1 ? g.coordinates : null; };
  // how far along the planned line a place is (metres), or null with no line
  function along(co, cum, p) { let b = 1e12, at = 0; for (let i = 0; i < co.length; i++) { const x = dist(p, { lat: co[i][1], lng: co[i][0] }); if (x < b) { b = x; at = i; } } return cum[at]; }
  // the next regroup point ahead of a position: by the planned line when the ride has one, else by the order of the stops
  G.nextFor = (lat, lng) => {
    const pts = G.points(); if (!pts.length || lat == null || lng == null) return null; const me = { lat: +lat, lng: +lng }, co = line();
    if (co) { const cum = [0]; for (let i = 1; i < co.length; i++) cum.push(cum[i - 1] + dist({ lat: co[i - 1][1], lng: co[i - 1][0] }, { lat: co[i][1], lng: co[i][0] }));
      const mine = along(co, cum, me), ahead = pts.map((p) => ({ p, a: p.end ? Math.max(cum[cum.length - 1], along(co, cum, p)) : along(co, cum, p) })).filter((x) => x.a > mine + NEAR).sort((a, b) => a.a - b.a);
      const hit = ahead.length ? ahead[0].p : pts[pts.length - 1]; return Object.assign({ meters: dist(me, hit) }, hit); }
    let ni = 0, nb = 1e12; pts.forEach((p, i) => { const x = dist(me, p); if (x < nb) { nb = x; ni = i; } });
    const hit = pts[nb <= NEAR && ni < pts.length - 1 ? ni + 1 : ni]; return Object.assign({ meters: dist(me, hit) }, hit);
  };

  const seen = (p) => (p ? p._rx || (p.recorded_at ? Date.parse(p.recorded_at) || 0 : 0) : 0);
  G.contact = () => {   // { others, heard }: is there a group to lose, and is anyone in it being heard from
    const s = S(), me = s.user && s.user.id; let others = 0, heard = false;
    if (s.members) s.members.forEach((m, id) => { if (id === me || m.status === 'left' || m.role === 'spectator') return; others++; const p = s.positions && s.positions.get(id), t = seen(p); if (p && (!t || Date.now() - t < LOST_MS)) heard = true; });
    return { others, heard };
  };
  const fmt = (m) => { try { return V().fmtDist ? V().fmtDist(m) : Math.round(m) + ' m'; } catch (_) { return Math.round(m) + ' m'; } };

  let bar = null;
  function build() {
    if (bar) return; bar = d.createElement('div'); bar.id = 'rg-bar'; bar.hidden = true; bar.setAttribute('role', 'alert');
    bar.innerHTML = '<span><b>NO CONTACT WITH THE GROUP</b><i id="rg-text"></i></span><button type="button" id="rg-go">GO</button>';
    d.body.appendChild(bar);
    d.getElementById('rg-go').onclick = () => G.go();
  }
  G.go = async () => { { const p = G.point, v = V(); if (!p || !v.setTarget) return; try { await v.setTarget({ lat: p.lat, lng: p.lng, label: p.label.toUpperCase(), sub: 'REGROUP POINT', kind: 'route' }, {}); } catch (e) { console.warn('regroup', e); } };
  }
  function tick() {
    const s = S(), live = !!(s.ride && !s.solo && !s.demo && !s.sim && s.ride.status === 'live' && s.startedAt);
    let lost = false;
    // the link counts as down when the phone says so, or when position uploads are failing (a phone with no signal often still says it is online)
    const ow = w.Overwatch && w.Overwatch.linkDown ? w.Overwatch.linkDown() : false; if (ow) G.downAt = G.downAt || Date.now(); else G.downAt = 0;
    if (live) { const c = G.contact(), off = (G.offAt && Date.now() - G.offAt > OFFLINE_MS) || (G.downAt && Date.now() - G.downAt > OFFLINE_MS), settled = Date.now() - s.startedAt > LOST_MS; lost = c.others > 0 && settled && (off || !c.heard); }
    if (!live && !G.lost) return;
    build();
    if (lost) {
      const p = s.me && s.me.lat != null ? G.nextFor(s.me.lat, s.me.lng) : null; G.point = p;
      d.getElementById('rg-text').textContent = p ? 'REGROUP AT ' + p.label.toUpperCase() + ' · ' + fmt(p.meters) : 'KEEP TO THE PLAN · YOUR POSITION IS SENT WHEN SIGNAL RETURNS';
      d.getElementById('rg-go').hidden = !p || !!(s.target && Math.abs(s.target.lat - p.lat) < 1e-6 && Math.abs(s.target.lng - p.lng) < 1e-6);
      if (!G.lost) { G.lost = true; bar.hidden = false; const t = 'No contact with the group for three minutes. ' + (p ? 'Carry on to the regroup point, ' + p.label + ', ' + fmt(p.meters) + ' away, and wait there.' : 'Keep to the plan. Your position is sent when the signal returns.');
        G.said = t; try { V().say && V().say(t); } catch (_) {} try { V().toast && V().toast(t, 8000); } catch (_) {} }
    } else if (G.lost) {
      G.lost = false; G.point = null; bar.hidden = true;
      if (live) { const t = 'Back in contact with the group.'; G.said = t; try { V().say && V().say(t); } catch (_) {} try { V().toast && V().toast(t, 4000); } catch (_) {} }
    }
  }
  setInterval(() => { try { tick(); } catch (e) { console.warn('regroup', e); } }, 3000);
  G.tick = tick;
  w.Regroup = G;
})(window);
