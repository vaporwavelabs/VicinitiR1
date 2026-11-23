/* ===== RIDANZA tracking through gaps (no signal, no GPS) =====
   NO SIGNAL  A rider's phone keeps its positions while it cannot send them (js/overwatch.js) and sends that path with
              the first position that gets through. Here it is drawn for the rest of the group: a dashed line, where
              that rider went while nobody could see them. It stays for 30 minutes.
   SILENT     A rider nobody has heard from (the pin already says "3m ago"): when they were riding along the ride's
              route (or along the path the riders ahead rode), a faint second pin shows where they would be by now at the speed they had: LIKELY HERE. A guess,
              drawn as one; it is never used for falling behind, roll call or alerts. Up to 10 minutes.
   Nothing here runs in the demo or a solo ride. */
(function () {
  'use strict';
  const V = window.__V; if (!V || !V.S || window.Track) return;
  const S = V.S, D2R = Math.PI / 180;
  const toast = (t, ms) => { try { V.toast(t, ms); } catch (_) {} };
  const K = window.Track = { trails: 0, ghosts: 0, said: new Set() };
  const SRC = 'tk-trails', TRAIL_MS = 30 * 60000, GHOST_MIN = 45000, GHOST_MAX = 600000;
  const map = () => (S.map && S.map.map && S.map.map.getSource ? S.map.map : null);
  const first = (id) => { const m = S.members && S.members.get(id); return String((m && m.profile && m.profile.display_name) || 'Rider').trim().split(/\s+/)[0]; };
  const seenAt = (p) => p._rx || Date.parse(p.recorded_at || '') || 0;
  const inRide = () => !!(S.ride && !S.demo && !S.solo && !S.sim && S.user);

  /* ---------- the path ridden with no signal ---------- */
  function trailsOf() {
    const out = [], now = Date.now();
    if (!inRide()) return out;
    for (const [id, p] of S.positions) {
      const t = p && p.trail; if (id === S.user.id || !Array.isArray(t) || t.length < 2) continue;
      const lastT = +t[t.length - 1][2] * 1000; if (!lastT || now - lastT > TRAIL_MS) continue;
      const cs = t.filter((q) => Array.isArray(q) && isFinite(q[0]) && isFinite(q[1]) && Math.abs(q[0]) <= 90 && Math.abs(q[1]) <= 180).map((q) => [+q[1], +q[0]]);
      if (cs.length < 2) continue;
      if (p.lat != null && now - seenAt(p) < 120000) cs.push([p.lng, p.lat]);   // joined to where they are now
      out.push({ id, cs, lastT, n: t.length, mins: Math.max(1, Math.round((t[t.length - 1][2] - t[0][2]) / 60)) });
    }
    return out;
  }
  function drawTrails() {
    const m = map(); if (!m) return;
    const ts = trailsOf(); K.trails = ts.length; K.list = ts;
    try {
      if (!m.getSource(SRC)) {
        if (!ts.length || !(m.isStyleLoaded && m.isStyleLoaded())) return;
        m.addSource(SRC, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
        m.addLayer({ id: 'tk-trail-case', type: 'line', source: SRC, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#0b0b0b', 'line-width': 6, 'line-opacity': 0.55 } });
        m.addLayer({ id: 'tk-trail', type: 'line', source: SRC, layout: { 'line-cap': 'butt', 'line-join': 'round' }, paint: { 'line-color': '#ffb000', 'line-width': 3, 'line-dasharray': [2, 1.5] } });
      }
      const sig = ts.map((t) => t.id + ':' + t.lastT + ':' + t.cs.length + ':' + t.cs[t.cs.length - 1].join(',')).join('|');
      if (sig !== K.sig) { K.sig = sig; m.getSource(SRC).setData({ type: 'FeatureCollection', features: ts.map((t) => ({ type: 'Feature', properties: { id: t.id }, geometry: { type: 'LineString', coordinates: t.cs } })) }); }
    } catch (_) {}
    // say it once, when the path has just come in (not for an old one found on joining)
    for (const t of ts) { const k = t.id + ':' + t.lastT; if (K.said.has(k)) continue; K.said.add(k); if (Date.now() - t.lastT < 180000) toast('📶 ' + first(t.id) + ' is back in signal. The dashed line is where they rode with no signal (' + t.mins + ' min).', 6000); }
  }

  /* ---------- a silent rider: where they would be by now ---------- */
  function routeLine() {
    const g = S.ride && S.ride.route_geojson, c = g && ((g.geometry && g.geometry.coordinates) || g.coordinates);
    return c && c.length > 1 && Array.isArray(c[0]) ? c : null;
  }
  const marks = new Map();
  function ghostsOf() {
    const out = [], now = Date.now(), O = window.Overwatch, route = routeLine();
    if (!inRide() || S.ride.status !== 'live' || !O || !O.onLine) return out;
    for (const [id, p] of S.positions) {
      if (id === S.user.id || !p || p.lat == null) continue;
      const m = S.members.get(id); if (!m || m.status === 'left' || m.role === 'spectator') continue;
      const age = now - seenAt(p), mps = (+p.speed_mph || 0) * 0.44704;
      if (age < GHOST_MIN || age > GHOST_MAX || mps < 3.5 || p.heading == null || isNaN(p.heading)) continue;
      // the line to carry them along: the ride's route, else the path the riders ahead of them rode (js/locate.js)
      let cs = route, at = cs && O.onLine(cs, p.lat, p.lng);
      if (!at || at.d > 80) { let g = null; try { g = window.Locate && Locate.crowd.lineNear(p.lat, p.lng, p.heading); } catch (_) {} cs = g && g.cs; at = cs && O.onLine(cs, p.lat, p.lng); }
      if (!at || at.d > 80) continue;
      const off = Math.abs(((p.heading - at.brg + 540) % 360) - 180), dir = off < 60 ? 1 : off > 120 ? -1 : 0; if (!dir) continue;
      const q = O.along(cs, at, mps * (age / 1000), dir);
      out.push({ id, lat: q.lat, lng: q.lng, from: [p.lng, p.lat], mins: Math.max(1, Math.round(age / 60000)), end: q.end });
    }
    return out;
  }
  function drawGhosts() {
    const m = map(), gs = m && window.maplibregl ? ghostsOf() : []; K.ghosts = gs.length; K.glist = gs;
    const keep = new Set(gs.map((g) => g.id));
    for (const [id, mk] of marks) if (!keep.has(id) || mk._map !== m) { try { mk.remove(); } catch (_) {} marks.delete(id); }
    for (const g of gs) {
      let mk = marks.get(g.id);
      if (!mk) {
        const el = document.createElement('div'); el.className = 'tk-ghost'; el.setAttribute('role', 'img');
        el.innerHTML = '<i aria-hidden="true">?</i><b></b><small>LIKELY HERE</small>';
        mk = new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat([g.lng, g.lat]).addTo(m); mk._map = m; marks.set(g.id, mk);
      }
      mk.setLngLat([g.lng, g.lat]);
      const el = mk.getElement(), nm = first(g.id).toUpperCase().slice(0, 12);
      el.querySelector('b').textContent = nm;
      el.setAttribute('aria-label', first(g.id) + ' was last heard from ' + g.mins + ' min ago. At the speed they had, they would be about here on the route. This is a guess.');
    }
  }

  /* ---------- your own path got through ---------- */
  let sentSeen = 0;
  function mine() {
    const q = window.Overwatch && Overwatch.sync; if (!q) return;
    const n = q.trailsSent || 0; if (n > sentSeen) { sentSeen = n; if (inRide()) toast('📶 Signal is back. The path you rode with no signal was sent to your group.', 4500); }
  }

  K.tick = () => { if (document.visibilityState !== 'visible') return; if (!S.ride && !K.trails && !marks.size) return; drawTrails(); drawGhosts(); mine(); };
  setInterval(K.tick, 3000);
})();
