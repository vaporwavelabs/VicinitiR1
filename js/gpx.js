/* GPX (Settings → GPX, beta). No screen changed.
   EXPORT MY ROUTE      the directions line: the one being followed, else the last one worked out
   EXPORT MY RIDE TRACK where the rider actually went: the ride that is on, else the last solo ride
   IMPORT GPX           one track kept on this phone. FOLLOW IT starts directions to its end, and the line on the map is the
                        track exactly as recorded: it is never re-routed. Off the line, the rest of it is shown from the
                        nearest point. A recorded track has no turns in it, so there are no spoken turns: the line, the
                        distance left and the arrival.
   Reading and writing the file is js/route-core.js (parseGPX, toGPX). Loads after js/route-style.js: both wrap Nav.route. */
(function (w) {
  'use strict';
  const C = w.R1Core, Nav = w.Nav, d = w.document; if (!C || !Nav || !Nav.route) return;
  const KEY = 'gpxRoute', MAX = 4000, G = { lastRoute: null };
  const V = () => w.__V || {}, S = () => V().S || {};
  const toast = (m, ms) => { try { V().toast && V().toast(m, ms || 3500); } catch (_) {} };
  const units = () => (S().units === 'kmh' ? 'km' : 'mi');
  const len = (co) => { const c = C.cumulative(co); return c[c.length - 1] || 0; };
  G.get = () => { try { const g = JSON.parse(localStorage.getItem(KEY) || 'null'); return g && Array.isArray(g.coords) && g.coords.length > 1 ? g : null; } catch (_) { return null; } };

  /* ---- export ---- */
  async function save(name, coords, title) {
    const file = 'ridanza-' + name + '-' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-') + '.gpx';
    const text = C.toGPX(title, coords).replace('creator="R1 Project"', 'creator="Ridanza"'), blob = new Blob([text], { type: 'application/gpx+xml' });
    try { const f = new File([blob], file, { type: 'application/gpx+xml' }); if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
    const a = d.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file; d.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
    toast('Saved ' + file + ' · ' + C.fmtDist(len(coords), units()), 4000);
  }
  G.exportRoute = () => {
    const s = S(), nav = s.nav && s.nav.rt && !s.nav.rt.direct ? s.nav.rt.geometry.coordinates : null, co = nav || G.lastRoute;
    if (!co || co.length < 2) return toast('No route yet. Start directions to a place, then export it.', 4500);
    return save('route', co, 'Ridanza route' + (s.target && s.target.label ? ' to ' + s.target.label : ''));
  };
  G.exportTrack = () => {
    const s = S(); let co = s.track && s.track.length > 1 ? s.track.map((p) => [p[0], p[1]]) : null, title = 'Ridanza ride' + (s.ride && s.ride.name ? ': ' + s.ride.name : '');
    if (!co) { try { const r = (JSON.parse(localStorage.getItem('soloRides') || '[]') || [])[0]; if (r && r.track && r.track.length > 1) { co = r.track; title = 'Ridanza solo ride ' + String(r.at || '').slice(0, 10); } } catch (_) {} }
    if (!co) return toast('No ride recorded yet. JUST RIDE or a group ride records one.', 4500);
    return save('ride', co, title);
  };

  /* ---- import ---- */
  G.importText = (text, fileName) => {
    let g = null; try { g = C.parseGPX(String(text || '')); } catch (_) {}
    if (!g || g.coords.length < 2) { toast('That file has no track in it. Pick a .gpx file with a track or a route.', 5000); return null; }
    let co = g.coords; if (co.length > MAX) { const k = Math.ceil(co.length / MAX), out = []; for (let i = 0; i < co.length; i += k) out.push(co[i]); out.push(co[co.length - 1]); co = out; }   // thinned to fit the phone; the shape stays
    const o = { name: (g.name || String(fileName || 'GPX track').replace(/\.gpx$/i, '')).slice(0, 60), coords: co.map((c) => [+c[0].toFixed(5), +c[1].toFixed(5)]), meters: Math.round(len(co)), at: Date.now() };
    try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (_) { toast('That track is too big to keep on this phone.', 5000); return null; }
    paint(); toast('Imported “' + o.name + '” · ' + C.fmtDist(o.meters, units()) + '. FOLLOW IT to ride it.', 5000); return o;
  };
  G.remove = () => { localStorage.removeItem(KEY); paint(); toast('Imported track removed.', 2500); };
  const until = (f, ms) => new Promise((res) => { const t0 = Date.now(), iv = setInterval(() => { let ok = false; try { ok = !!f(); } catch (_) {} if (ok || Date.now() - t0 > ms) { clearInterval(iv); res(ok); } }, 250); });
  G.follow = async () => {
    const g = G.get(), v = V(), s = S(); if (!g) return toast('Import a GPX file first.');
    if (s.demo && !s.sim) return toast('Not in the demo. Sign in to follow a track.');
    const end = g.coords[g.coords.length - 1], t = { lat: end[1], lng: end[0], label: g.name.toUpperCase(), sub: 'GPX TRACK · FOLLOWED AS RECORDED', kind: 'search' };
    if (!(s.ride || s.solo)) {   // directions run inside a ride session, so start a solo one (as search does)
      const jr = d.getElementById('btn-just-ride'); if (!jr) return toast('Start a ride to follow the track.');
      const last = s.me && s.me.lat != null ? Object.assign({}, s.me, { speed: 0, t: Date.now() }) : null;
      jr.click(); await until(() => S().solo, 6000); if (!S().solo) return;   // the rider kept the session they were in
      if (last && !(S().me && S().me.lat != null)) S().me = last; else toast('GETTING YOUR POSITION…', 2500);
      if (!(await until(() => S().me && S().me.lat != null && S().map, 20000))) return toast('No GPS fix yet. Try FOLLOW IT again once you’re located.', 4000);
    } else if (v.go) v.go('ride');
    try { await (v.navTo || v.setTarget)(t, {}); } catch (e) { console.warn('gpx follow', e); toast('Couldn’t start the track. Try again.'); }
  };

  /* ---- the track as the route (never re-routed) ---- */
  function trackRoute(a, g) {
    const co = g.coords, cum = C.cumulative(co), me = [a.lng, a.lat]; let at = 0, best = 1e12;
    for (let i = 0; i < co.length; i++) { const x = C.haversine(me, co[i]); if (x < best) { best = x; at = i; } }
    let rest = co.slice(at); if (best > 30) rest = [me].concat(rest); if (rest.length < 2) rest = [me, co[co.length - 1]];
    const dist = len(rest), end = rest[rest.length - 1];
    return { gpx: true, geometry: { type: 'LineString', coordinates: rest }, distance: dist, duration: dist / 15,
      steps: [{ type: 'depart', mod: '', loc: rest[0], name: '', ref: '', dest: '', exits: '', dist, dur: dist / 15 }, { type: 'arrive', mod: '', loc: end, name: '', ref: '', dest: '', exits: '', dist: 0, dur: 0 }] };
  }
  const inner = Nav.route;
  Nav.route = async function (a, b, signal) {
    const g = G.get();
    if (g && a && b) { const e = g.coords[g.coords.length - 1]; if (C.haversine([b.lng, b.lat], e) < 40) return trackRoute(a, g); }
    const rt = await inner(a, b, signal);
    try { if (rt && rt.geometry && !rt.direct) G.lastRoute = rt.geometry.coordinates; } catch (_) {}
    return rt;
  };

  /* ---- Settings ---- */
  function paint() {
    const box = d.getElementById('st-gpx-have'); if (!box) return; const g = G.get();
    box.hidden = !g; d.getElementById('st-gpx-none').hidden = !!g;
    if (g) d.getElementById('st-gpx-name').textContent = g.name + ' · ' + C.fmtDist(g.meters || len(g.coords), units());
  }
  function wire() {
    if (!d.getElementById('st-gpx')) return;
    d.getElementById('st-gpx-route').onclick = () => G.exportRoute();
    d.getElementById('st-gpx-track').onclick = () => G.exportTrack();
    d.getElementById('st-gpx-follow').onclick = () => G.follow();
    d.getElementById('st-gpx-remove').onclick = () => { if (confirm('Remove the imported track from this phone?')) G.remove(); };
    d.getElementById('st-gpx-in').onchange = (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return; if (f.size > 25e6) return toast('That file is too big (25 MB at most).', 4500); const r = new FileReader(); r.onload = () => G.importText(r.result, f.name); r.onerror = () => toast('Could not read that file.'); r.readAsText(f); };
    paint();
  }
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', wire); else wire();
  w.Gpx = G;
})(window);
