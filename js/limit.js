/* ===== RIDANZA speed limit =====
   The speed limit of the road the rider is on, as a road sign on the left of the map above the speed readout: the white
   SPEED LIMIT sign in mph, a red ring in km/h. It turns red when the rider is more than 5 mph (8 km/h) over.
   Where it comes from: OpenStreetMap's signed limits (maxspeed), asked from the Overpass service for the roads within
   about a mile (the last 12 areas in memory; the last 4 kept on the phone for use with no signal). The rider is matched to the road
   within 30 m that runs the way they are heading. Not every road has its limit recorded: with none, no sign is shown
   (never a guess). The same roads tell the app when the rider is on a numbered highway, so the heading line reads
   "ON I-805 NORTH" with no navigation running. Settings › SHOW SPEED LIMIT (on). */
(function () {
  'use strict';
  const V = window.__V; if (!V || !V.S || window.Limit) return;
  const S = V.S, d = document, D2R = Math.PI / 180;
  const EP = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
  const L = window.Limit = { areas: [], now: null, at: 0, busy: false, failAt: 0, R: 1600 };
  try { L.areas = JSON.parse(localStorage.getItem('slAreas') || '[]') || []; } catch (_) {}
  const on = () => { const el = d.getElementById('st-limit'); let v = null; try { v = localStorage.getItem('st-limit'); } catch (_) {} return el ? el.checked : v !== '0'; };
  const m2 = (aLat, aLng, bLat, bLng) => Math.hypot((aLat - bLat) * 110540, (aLng - bLng) * 111320 * Math.cos(aLat * D2R));
  // "65 mph" -> 65 mph · "50" -> 50 km/h · anything else (signals, none, walk) -> nothing
  L.parse = (v) => { const m = /^\s*(\d{1,3})\s*(mph|km\/h|kmh|kph)?\s*$/i.exec(String(v || '').split(';')[0]); if (!m) return null; const n = +m[1]; if (!n) return null; return /mph/i.test(m[2] || '') ? { mph: n, kmh: Math.round(n * 1.609344) } : { kmh: n, mph: Math.round(n / 1.609344) }; };
  const area = (lat, lng) => L.areas.find((a) => m2(a.lat, a.lng, lat, lng) < L.R - 500);
  L.fetch = async (lat, lng) => {
    if (L.busy || navigator.onLine === false || Date.now() - L.failAt < 60000) return; L.busy = true;
    const q = `[out:json][timeout:12];way(around:${L.R},${lat.toFixed(5)},${lng.toFixed(5)})[highway~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|motorway_link|trunk_link|primary_link)$"][maxspeed];out tags geom 400;`;
    let ok = false;
    for (const url of EP) {
      try {
        const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 12000);
        const res = await fetch(url, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: ctl.signal }); clearTimeout(to);
        if (!res.ok) throw new Error('limits ' + res.status);
        const j = await res.json(), ways = [];
        for (const e of j.elements || []) { const t = e.tags || {}, sp = L.parse(t.maxspeed); if (!sp || !e.geometry || e.geometry.length < 2) continue; ways.push({ k: sp.kmh, m: sp.mph, r: t.ref || '', h: t.highway, g: e.geometry.map((p) => [+p.lon.toFixed(5), +p.lat.toFixed(5)]) }); }
        L.areas.push({ lat, lng, t: Date.now(), ways }); if (L.areas.length > 12) L.areas.shift();
        // kept for no-signal use: the latest 4 areas only (writing more than that stalls the phone for a moment each mile)
        const save = () => { try { localStorage.setItem('slAreas', JSON.stringify(L.areas.slice(-4))); } catch (_) { try { localStorage.removeItem('slAreas'); } catch (__) {} } };
        if (window.requestIdleCallback) requestIdleCallback(save, { timeout: 4000 }); else setTimeout(save, 1500);
        ok = true; break;
      } catch (_) {}
    }
    if (!ok) L.failAt = Date.now();
    L.busy = false;
  };
  // the road the rider is on: within 30 m, running the way they are heading (either way along it)
  L.match = (lat, lng, hd) => {
    const a = area(lat, lng) || L.areas.find((x) => m2(x.lat, x.lng, lat, lng) < L.R); if (!a) return null;
    const MX = 111320 * Math.cos(lat * D2R), MY = 110540; let best = null;
    for (const w of a.ways) { const g = w.g;
      for (let i = 0; i < g.length - 1; i++) {
        const ax = (g[i][0] - lng) * MX, ay = (g[i][1] - lat) * MY, dx = (g[i + 1][0] - g[i][0]) * MX, dy = (g[i + 1][1] - g[i][1]) * MY, len = dx * dx + dy * dy;
        const t = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0, dist = Math.hypot(ax + t * dx, ay + t * dy); if (dist > 30) continue;
        const brg = (Math.atan2(dx, dy) / D2R + 360) % 360, off = hd == null || isNaN(hd) ? 0 : Math.abs(((hd - brg + 540) % 360) - 180), al = Math.min(off, 180 - off); if (al > 35) continue;
        const score = dist + al * 0.5 + (/_link$/.test(w.h) ? 6 : 0); if (!best || score < best.score) best = { score, w, brg: off <= 90 ? brg : (brg + 180) % 360 };
      } }
    return best;
  };
  let el = null, miss = 0;
  function paint(v, over) {
    if (!el) { if (!v) return; el = d.createElement('div'); el.id = 'sl-sign'; el.setAttribute('role', 'img'); el.innerHTML = '<small>SPEED<br>LIMIT</small><b></b>'; (d.getElementById('device') || d.body).appendChild(el); }
    const show = !!v && on() && !!(window.UI2 && (UI2.screen === 'home' || UI2.screen === 'ride'));
    el.hidden = !show; if (!show) return;
    const kmh = S.units === 'kmh', n = String(kmh ? v.k : v.m), b = el.querySelector('b'); if (b.textContent !== n) b.textContent = n;
    el.classList.toggle('kmh', kmh); el.classList.toggle('over', !!over);
    el.setAttribute('aria-label', 'Speed limit ' + n + (kmh ? ' kilometres per hour' : ' miles per hour') + (over ? '. You are over it' : ''));
  }
  L.tick = () => {
    if (d.visibilityState !== 'visible') return;
    const me = S.me; if (!on() || !me || me.lat == null || S.demo && !L.demoOk) { paint(null); return; }
    const moving = (me.speed || 0) >= 2 && Date.now() - (me.t || 0) < 8000, active = moving || !!(S.nav || S.target || S.solo || (S.ride && S.ride.status === 'live'));
    if (!active) { paint(L.now && Date.now() - L.at < 20000 ? L.now : null); return; }
    if (!area(me.lat, me.lng)) L.fetch(me.lat, me.lng);
    const hit = moving || !L.now ? L.match(me.lat, me.lng, moving ? me.heading : null) : null;
    if (hit) { L.now = { k: hit.w.k, m: hit.w.m, ref: hit.w.r, hwy: hit.w.h }; L.at = Date.now(); miss = 0;
      // on a numbered freeway: its number and direction for the heading line (no navigation needed)
      try { if (window.Hwy && hit.w.r && /^(motorway|trunk)$/.test(hit.w.h) && !(S.nav && !S.nav.rt.direct)) { const hw = Hwy.parse(hit.w.r); if (hw) { hw.dir = hw.dir || Hwy.dirFromBearing(hw, hit.brg); S.street = Hwy.label(hw); S.streetSeen = S.streetRev = Date.now(); L.hw = hw; } } } catch (_) {}
    } else if (moving && ++miss >= 4) { L.now = null; }   // off that road for a few checks (12 s): the sign goes rather than show the wrong limit
    const v = L.now, sp = me.speed || 0, over = !!v && moving && (S.units === 'kmh' ? sp * 3.6 > v.k + 8 : sp * 2.23694 > v.m + 5);
    paint(v, over);
  };
  setInterval(L.tick, 3000);
  d.addEventListener('change', (e) => { if (e.target && e.target.id === 'st-limit') setTimeout(L.tick, 60); });
})();
