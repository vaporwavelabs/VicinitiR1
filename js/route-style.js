/* ROUTE STYLE (Settings → ROUTE STYLE, beta). The screens stay as they are: this only changes which roads directions pick.
   FASTEST with nothing avoided is the app's usual router (OSRM), untouched. Any other choice asks a motorcycle router
   (Valhalla) instead: NO HIGHWAYS, WINDING and TWISTY (those two try several detours and keep the curviest one that is
   worth its extra distance: js/route-core.js), road surface, avoid tolls, avoid ferries. The answer is handed back in the
   shape Nav.route always gave, so the trip card, turn-by-turn and the voice work as before. If the motorcycle router is
   down the usual one answers, and the rider is told once. A reroute mid-trip asks once (no detour hunt). */
(function (w) {
  'use strict';
  const C = w.R1Core, Nav = w.Nav; if (!C || !Nav || !Nav.route) return;
  const VALHALLA = 'https://valhalla1.openstreetmap.de/route';
  const KEY = 'routeStyle', DEF = { style: 'fastest', surface: 'paved', tolls: false, ferries: false };
  const R = { last: null };
  const V = () => w.__V || {};
  const toast = (m, ms) => { try { V().toast && V().toast(m, ms || 4000); } catch (_) {} };
  R.get = () => { let p = {}; try { p = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (_) {} const o = Object.assign({}, DEF, p); if (!C.PROFILES[o.style]) o.style = DEF.style; if (!/^(paved|any|gravel)$/.test(o.surface)) o.surface = DEF.surface; o.tolls = !!o.tolls; o.ferries = !!o.ferries; return o; };
  R.set = (ch) => { const o = Object.assign(R.get(), ch); try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (_) {} cache.clear(); paint(); return o; };
  R.plain = (p) => { p = p || R.get(); return p.style === 'fastest' && p.surface === 'paved' && !p.tolls && !p.ferries; };

  /* ---- the motorcycle router's answer, in Nav.route's shape ---- */
  const T = {   // Valhalla maneuver type → [OSRM type, modifier]
    1: ['depart', ''], 2: ['depart', 'right'], 3: ['depart', 'left'], 4: ['arrive', ''], 5: ['arrive', 'right'], 6: ['arrive', 'left'],
    7: ['new name', 'straight'], 8: ['continue', 'straight'], 9: ['turn', 'slight right'], 10: ['turn', 'right'], 11: ['turn', 'sharp right'],
    12: ['turn', 'uturn'], 13: ['turn', 'uturn'], 14: ['turn', 'sharp left'], 15: ['turn', 'left'], 16: ['turn', 'slight left'],
    17: ['on ramp', 'straight'], 18: ['on ramp', 'slight right'], 19: ['on ramp', 'slight left'], 20: ['off ramp', 'slight right'], 21: ['off ramp', 'slight left'],
    22: ['fork', 'straight'], 23: ['fork', 'slight right'], 24: ['fork', 'slight left'], 25: ['merge', 'straight'], 26: ['roundabout', ''],
    28: ['continue', 'straight'], 29: ['continue', 'straight'], 37: ['merge', 'slight right'], 38: ['merge', 'slight left'],
  };
  const HWY = /^(I|US|SR|CA|[A-Z]{2})[ -]?\d+/;
  const els = (a) => (a || []).map((e) => e && e.text).filter(Boolean).join(', ');
  function toNav(trip) {
    const coords = [], steps = [], legs = trip.legs || [];
    legs.forEach((leg, li) => {
      const shape = C.decodePolyline(leg.shape, 6), off = coords.length ? coords.length - 1 : 0;
      for (let i = coords.length ? 1 : 0; i < shape.length; i++) coords.push(shape[i]);
      (leg.maneuvers || []).forEach((m) => {
        const t = T[m.type]; if (!t) return;                                   // 27 (leaving a roundabout) says nothing new
        if (t[0] === 'depart' && li > 0) return; if (t[0] === 'arrive' && li < legs.length - 1) return;   // one start, one arrival
        const names = (m.begin_street_names && m.begin_street_names.length ? m.begin_street_names : m.street_names) || [], sg = m.sign || {};
        steps.push({ type: t[0], mod: t[1], exit: m.roundabout_exit_count, loc: coords[Math.min(coords.length - 1, off + (m.begin_shape_index || 0))],
          name: names[0] || '', ref: names.find((n) => HWY.test(n)) || '', dest: els(sg.exit_toward_elements), exits: els(sg.exit_number_elements), dist: (m.length || 0) * 1000, dur: m.time || 0 });
      });
    });
    if (coords.length < 2 || steps.length < 2) throw new Error('No road route found');
    const s = trip.summary || {}, cum = C.cumulative(coords);
    return { geometry: { type: 'LineString', coordinates: coords }, distance: s.length != null ? s.length * 1000 : cum[cum.length - 1], duration: s.time || 0, steps,
      toll: !!s.has_toll, ferry: !!s.has_ferry, highway: !!s.has_highway, unpaved: legs.reduce((n, l) => n + (l.maneuvers || []).reduce((k, m) => k + (m.rough ? (m.length || 0) * 1000 : 0), 0), 0) };
  }
  const JUNCTION = /^(left|right|sharp left|sharp right|uturn)$/;
  function analyse(rt) {
    const co = rt.geometry.coordinates, cum = C.cumulative(co), mask = []; let j = 0;
    rt.steps.forEach((st) => { if (!(JUNCTION.test(st.mod) || st.type === 'roundabout')) return; let b = 1e12, at = j; for (let i = j; i < co.length; i++) { const d = C.haversine(co[i], st.loc); if (d < b) { b = d; at = i; } if (b < 3) break; } j = at; mask.push(cum[at]); });
    return C.twistAnalysis(co, { mask });
  }
  async function ask(points, costing, signal) {
    const req = C.buildValhallaRequest(points, costing, 0);
    let res = await fetch(VALHALLA + '?json=' + encodeURIComponent(JSON.stringify(req)), { signal });
    if (res.status === 429) { await new Promise((r) => setTimeout(r, 1600)); res = await fetch(VALHALLA + '?json=' + encodeURIComponent(JSON.stringify(req)), { signal }); }
    let j = null; try { j = await res.json(); } catch (_) {}
    if (!res.ok || !j || !j.trip) { const e = new Error((j && j.error) || 'Route service unavailable (' + res.status + ')'); e.noRoute = res.status === 400; throw e; }
    return toNav(j.trip);
  }

  /* ---- one trip ---- */
  const cache = new Map(), k4 = (p) => (+p.lat).toFixed(4) + ',' + (+p.lng).toFixed(4);
  let hunted = null;   // the destination a detour hunt was last done for: a reroute to it asks once
  async function styled(a, b, p, signal) {
    const key = k4(a) + '|' + k4(b) + '|' + JSON.stringify(p), hit = cache.get(key); if (hit && Date.now() - hit.at < 600000) return hit.rt;
    const A = [a.lng, a.lat], B = [b.lng, b.lat], costing = C.profileCosting(p.style, { avoidTolls: p.tolls, avoidFerries: p.ferries, surface: p.surface });
    const base = await ask([{ c: A }, { c: B }], costing, signal), cands = [{ nav: base, route: { distance: base.distance, coords: base.geometry.coordinates }, analysis: analyse(base) }];
    const dk = k4(b) + '|' + JSON.stringify(p), reroute = hunted && hunted.k === dk && Date.now() - hunted.at < 3 * 3600000 && hunted.from !== k4(a);
    const vias = reroute ? [] : C.candidateVias(A, B, p.style);
    for (let i = 0; i < vias.length; i++) {
      await new Promise((r) => setTimeout(r, 250));   // a shared public server: one question at a time, unhurried
      try { const n = await ask([{ c: A }].concat(vias[i].map((c) => ({ c, via: true })), [{ c: B }]), costing, signal); cands.push({ nav: n, route: { distance: n.distance, coords: n.geometry.coordinates }, analysis: analyse(n) }); }
      catch (e) { if (e && e.name === 'AbortError') throw e; if (!e.noRoute) break; }   // server trouble: keep what we have
    }
    const best = C.pickBest(cands, p.style), rt = best.nav;
    rt.style = p.style; rt.twist = { score: best.analysis.score, curvyPct: best.analysis.curvyPct, tight: best.analysis.tightCorners }; rt.extra = Math.max(0, rt.distance - base.distance);
    if (vias.length) hunted = { k: dk, at: Date.now(), from: k4(a) };
    cache.set(key, { at: Date.now(), rt }); if (cache.size > 12) cache.delete(cache.keys().next().value);
    if (!hit && !reroute) { R.last = { style: p.style, score: rt.twist.score, meters: rt.distance, extra: rt.extra, toll: rt.toll, ferry: rt.ferry, unpaved: rt.unpaved }; paint(); toast(summary(R.last), 5000); }
    return w.Hwy && w.Hwy.enrich ? (w.Hwy.enrich(rt) || rt) : rt;
  }
  const units = () => { try { return V().S && V().S.units === 'kmh' ? 'km' : 'mi'; } catch (_) { return 'mi'; } };
  const LABEL = { fastest: 'FASTEST', nohwy: 'NO HIGHWAYS', winding: 'WINDING', twisty: 'TWISTY' };
  function summary(l) {
    const u = units(), d = (m) => C.fmtDist(m, u);
    return LABEL[l.style] + ' ROUTE · TWIST ' + Math.round(l.score) + '/200 · ' + d(l.meters) + (l.extra > 800 ? ' (+' + d(l.extra) + ' for the curves)' : '')
      + (l.unpaved > 200 ? ' · ' + d(l.unpaved) + ' unpaved' : '') + (l.toll ? ' · has tolls' : '') + (l.ferry ? ' · has a ferry' : '');
  }
  const usual = Nav.route; let warned = 0;
  Nav.route = async function (a, b, signal) {
    const p = R.get(); if (R.plain(p)) return usual(a, b, signal);
    try { return await styled(a, b, p, signal); }
    catch (e) {
      if (e && e.name === 'AbortError') throw e;
      console.warn('route style', e && e.message);
      if (Date.now() - warned > 600000) { warned = Date.now(); toast('Your route style is not available right now. Showing the fastest route.', 5000); }
      return usual(a, b, signal);
    }
  };
  R.usual = usual;

  /* ---- Settings ---- */
  function paint() {
    const p = R.get(), d = w.document; if (!d.getElementById('st-rstyle')) return;
    d.querySelectorAll('#st-rstyle button').forEach((x) => x.classList.toggle('on', x.dataset.r === p.style));
    d.querySelectorAll('#st-rsurf button').forEach((x) => x.classList.toggle('on', x.dataset.s === p.surface));
    d.getElementById('st-rtolls').checked = p.tolls; d.getElementById('st-rferries').checked = p.ferries;
    const n = d.getElementById('st-rlast'); if (n) n.textContent = R.last ? 'Last route: ' + summary(R.last) + '.' : '';
  }
  function wire() {
    const d = w.document; if (!d.getElementById('st-rstyle')) return;
    d.querySelectorAll('#st-rstyle button').forEach((x) => (x.onclick = () => R.set({ style: x.dataset.r })));
    d.querySelectorAll('#st-rsurf button').forEach((x) => (x.onclick = () => R.set({ surface: x.dataset.s })));
    d.getElementById('st-rtolls').onchange = (e) => R.set({ tolls: e.target.checked });
    d.getElementById('st-rferries').onchange = (e) => R.set({ ferries: e.target.checked });
    paint();
  }
  if (w.document.readyState === 'loading') w.document.addEventListener('DOMContentLoaded', wire); else wire();
  w.RouteStyle = R;
})(window);
