/* ===== RIDANZA weather on the planned route =====
   When a route is planned (the trip summary) and while it is being ridden, the weather is checked along it: points
   every few miles, each at the hour the rider will pass it (from the route's own timing).
     forecast   Open-Meteo (free, no key): weather code, rain, temperature, gusts, visibility
     alerts     US National Weather Service alerts for the start, middle and end (flood, wind, winter storm, fog…);
                outside the US there are none and only the forecast is used
   What is found becomes an ADVISORY: stretches of the route with the road condition to expect and a caution for a
   rider (wet, icy, snow, fog, wind, storm, flood, heat). It is shown
     - on the trip summary before starting (WEATHER ON YOUR ROUTE),
     - as road-sign icons on the map where each stretch begins (js/signs.js),
     - as a warning badge and a spoken line when navigation starts, and on nearing each other stretch. Each one names the
       area ("near Alpine", "between Alpine and Pine Valley", or the alert's own area), is given ONCE (not again after
       a reroute or the half-hourly re-check, nor after a restart, for 12 hours) and stays on screen until GOT IT.
   Checked again every 30 minutes while riding. Nothing is sent but the route's points. */
(function () {
  'use strict';
  const V = window.__V; if (!V || !V.S || window.Weather) return;
  const S = V.S, D2R = Math.PI / 180, MI = 1609.344;
  const dist = (a, b) => { const x = Math.sin((b[1] - a[1]) * D2R / 2) ** 2 + Math.cos(a[1] * D2R) * Math.cos(b[1] * D2R) * Math.sin((b[0] - a[0]) * D2R / 2) ** 2; return 12742000 * Math.asin(Math.min(1, Math.sqrt(x))); };
  const km = () => S.units === 'kmh';
  const fmt = (m) => (km() ? (m < 1000 ? Math.round(m) + ' m' : (m / 1000).toFixed(m < 10000 ? 1 : 0) + ' km') : (m < 320 ? Math.round(m * 3.28084) + ' ft' : (m / MI).toFixed(m < 16000 ? 1 : 0) + ' mi'));
  const say = (t) => { try { V.say(t, { prio: 2 }); } catch (_) {} };
  const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  const flash = (k, t, sub, ms, o) => { try { window.Signs && Signs.flash(k, t, sub, ms, o); } catch (_) {} };
  const W = window.Weather = { adv: null, busy: null, warned: new Set() };

  // the advice that goes with each road condition (for someone on two wheels)
  const RULE = {
    storm: { sign: 'storm', name: 'THUNDERSTORMS', caution: 'Lightning and sudden downpours. Find shelter and wait it out if you can.', rank: 6 },
    ice: { sign: 'ice', name: 'POSSIBLE ICE', caution: 'Slow right down. No hard braking or leaning; watch bridges and shade.', rank: 6 },
    snow: { sign: 'snow', name: 'SNOW', caution: 'Not safe on two wheels. Wait, or take another way.', rank: 6 },
    flood: { sign: 'flood', name: 'FLOODING', caution: 'Never ride through moving water. Turn around.', rank: 6 },
    rain: { sign: 'rain', name: 'HEAVY RAIN', caution: 'Wet roads: slow down, double the gap, and keep off paint, metal plates and tar lines.', rank: 4 },
    wet: { sign: 'slippery', name: 'WET ROADS', caution: 'Roads will be slick: smooth inputs, more following distance.', rank: 3 },
    fog: { sign: 'fog', name: 'FOG', caution: 'Low visibility: lights on, slow down, keep well back.', rank: 4 },
    wind: { sign: 'wind', name: 'HIGH WIND', caution: 'Strong gusts: grip firmly, slow down, give trucks room.', rank: 4 },
    heat: { sign: 'heat', name: 'EXTREME HEAT', caution: 'Drink water at every stop and watch for tiredness.', rank: 2 },
    fire: { sign: 'fire', name: 'FIRE WEATHER', caution: 'Fire danger: watch for smoke and closures.', rank: 3 },
    smoke: { sign: 'smoke', name: 'SMOKE · BAD AIR', caution: 'Close the vents, wear a buff or mask, and keep the time in it short.', rank: 4 },
    cold: { sign: 'cold', name: 'COLD AIR', caution: 'Layer up and close the vents. Watch for ice in the shade and on bridges.', rank: 3 },
    alert: { sign: 'info', name: 'WEATHER ALERT', caution: 'Check conditions before you ride.', rank: 3 }
  };
  W.RULE = RULE;
  /* COLD AIR (2026-11-26). On a bike the wind is the riding speed: 45 °F at 65 mph feels like about 33 °F. NWS wind
     chill (metric form), only below 10 °C. W.chill(°C, km/h) -> °C. */
  W.chill = (t, v) => (t == null || t > 10 || v < 5 ? t : 13.12 + 0.6215 * t - 11.37 * Math.pow(v, 0.16) + 0.3965 * t * Math.pow(v, 0.16));
  const degs = (c) => (km() ? Math.round(c) + '°C' : Math.round(c * 9 / 5 + 32) + '°F');
  W.degs = degs;
  // Open-Meteo weather codes and numbers -> a road condition (or none)
  function classify(h) {
    const c = h.code, g = h.gust, p = h.rain, t = h.temp, v = h.vis;
    if (c >= 95) return { k: 'storm', d: 'Thunderstorms' };
    if ([56, 57, 66, 67].includes(c) || (t != null && t <= 1 && p > 0)) return { k: 'ice', d: 'Freezing rain or ice, ' + Math.round(t) + '°C' };
    if ((c >= 71 && c <= 77) || c === 85 || c === 86) return { k: 'snow', d: 'Snow' };
    if (c === 65 || c === 82 || p >= 4) return { k: 'rain', d: 'Heavy rain' + (p ? ', ' + p.toFixed(1) + ' mm/h' : '') };
    if (g != null && g >= 55) return { k: 'wind', d: 'Gusts to ' + (km() ? Math.round(g) + ' km/h' : Math.round(g / 1.609) + ' mph') };
    if (c === 45 || c === 48 || (v != null && v < 1000)) return { k: 'fog', d: 'Fog' + (v != null && v < 1000 ? ', visibility ' + fmt(v) : '') };
    if ((c >= 51 && c <= 63) || c === 80 || c === 81 || p >= 0.5) return { k: 'wet', d: 'Rain' };
    // smoke and bad air (US AQI from Open-Meteo's air quality forecast): 151 and up is unhealthy for everyone
    if (h.aqi != null && h.aqi >= 151) return { k: 'smoke', d: (h.aqi >= 201 ? 'Very unhealthy air' : 'Unhealthy air') + ', AQI ' + Math.round(h.aqi) };
    if (t != null && t >= 38) return { k: 'heat', d: Math.round(km() ? t : t * 9 / 5 + 32) + (km() ? '°C' : '°F') };
    // cold at the speed the route is ridden: feels like 2 °C (36 °F) or colder
    if (t != null && h.v) { const f = W.chill(t, h.v); if (f <= 2) return { k: 'cold', d: 'Feels like ' + degs(f) + ' at ' + (km() ? Math.round(h.v) + ' km/h' : Math.round(h.v / 1.609) + ' mph') + ' (' + degs(t) + ' air)' }; }
    return null;
  }
  // NWS alert event names -> a road condition
  const alertKind = (e) => (/flood/i.test(e) ? 'flood' : /tornado|thunder/i.test(e) ? 'storm' : /ice|freez/i.test(e) ? 'ice' : /winter|snow|blizzard/i.test(e) ? 'snow' : /fog|smoke/i.test(e) ? 'fog' : /wind|dust/i.test(e) ? 'wind' : /heat/i.test(e) ? 'heat' : /fire|red flag/i.test(e) ? 'fire' : 'alert');

  // points along the route: start, every few miles, end; each with the distance from the start and the time it is reached
  function samples(rt) {
    const c = rt.geometry && rt.geometry.coordinates; if (!c || c.length < 2) return [];
    const cum = [0]; for (let i = 1; i < c.length; i++) cum.push(cum[i - 1] + dist(c[i - 1], c[i]));
    const total = cum[cum.length - 1] || 1, step = Math.max(6000, total / 11), now = Date.now() / 1000, dur = rt.duration || total / 13;
    const out = []; let next = 0;
    for (let i = 0; i < c.length; i++) if (cum[i] >= next || i === c.length - 1) { out.push({ lng: +c[i][0].toFixed(4), lat: +c[i][1].toFixed(4), m: cum[i], t: now + dur * cum[i] / total }); next = cum[i] + step; }
    return out.slice(0, 13);
  }
  /* In the lower 48 the forecast also asks for NOAA's HRRR (about 3 km, updated every hour): sharper about when and
     where showers and storms come, for rides in the next 18 hours or so. Each value is taken from HRRR where it has one,
     from Open-Meteo's own best model everywhere else (later hours, other countries). If HRRR cannot be had, the plain
     forecast is used. */
  const CONUS = (p) => p.lat > 24 && p.lat < 50 && p.lng > -125 && p.lng < -66;
  const VARS = ['weather_code', 'precipitation', 'temperature_2m', 'wind_gusts_10m', 'visibility'];
  async function forecast(pts) {
    const base = 'https://api.open-meteo.com/v1/forecast?latitude=' + pts.map((p) => p.lat).join(',') + '&longitude=' + pts.map((p) => p.lng).join(',') +
      '&hourly=' + VARS.join(',') + '&forecast_days=2&timeformat=unixtime&wind_speed_unit=kmh';
    const hrrr = pts.some(CONUS);
    let r = await fetch(base + (hrrr ? '&models=best_match,gfs_hrrr' : ''));
    let both = hrrr && r.ok; if (hrrr && !r.ok) r = await fetch(base);
    if (!r.ok) throw new Error('forecast ' + r.status);
    let j = await r.json(); if (!Array.isArray(j)) j = [j];
    // a value at hour n: HRRR's when it has one, otherwise the best-match model's (or the only one asked for)
    const val = (h, v, n) => { if (!both) return h[v] ? h[v][n] : null; const a = h[v + '_gfs_hrrr'], b = h[v + '_best_match'] || h[v]; return a && a[n] != null ? a[n] : b ? b[n] : null; };
    W.models = both ? 'hrrr+best' : 'best';
    return pts.map((p, i) => { const h = j[i] && j[i].hourly; if (!h || !h.time) return null; let k = 0, best = Infinity; h.time.forEach((t, n) => { const d = Math.abs(t - p.t); if (d < best) { best = d; k = n; } });
      return { code: val(h, 'weather_code', k), rain: +val(h, 'precipitation', k) || 0, temp: val(h, 'temperature_2m', k), gust: val(h, 'wind_gusts_10m', k), vis: val(h, 'visibility', k) }; });
  }
  /* Only alerts that are about the ROAD. NWS alerts are by forecast zone, and a coastal zone's alerts (high surf, rip
     currents, beach hazards, coastal flooding, small craft…) also cover the land along the shore, so a rider on the
     freeway near the coast was warned about the sea (2026-11-26). Those, and alerts that are not about riding (fire
     danger for land managers, air quality), are left out. An alert drawn as an area must have the route inside it. */
  const OFFROAD = /surf|rip current|beach|coastal|marine|small craft|gale|hazardous seas|storm surge|lakeshore|seiche|low water|brisk wind|special marine|hurricane force wind|tsunami (watch|advisory)|red flag|fire weather|air quality|air stagnation|rip|frost advisory|hydrologic outlook|special weather statement/i;
  W.offRoad = (event) => OFFROAD.test(event || '');
  const inRing = (pt, ring) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, yi] = ring[i], [xj, yj] = ring[j]; if ((yi > pt.lat) !== (yj > pt.lat) && pt.lng < ((xj - xi) * (pt.lat - yi)) / (yj - yi) + xi) c = !c; } return c; };
  const onRoute = (geom, pts) => { if (!geom || !geom.coordinates) return true;   // a zone alert (no shape): the zone holds the point it was asked for
    const polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.type === 'MultiPolygon' ? geom.coordinates : []; if (!polys.length) return true;
    return pts.some((p) => polys.some((poly) => poly[0] && inRing(p, poly[0]))); };
  W.onRoute = onRoute;
  /* Air quality along the route (Open-Meteo, from the CAMS forecast; free, no key): US AQI at each point at the hour it
     is reached. Optional: if it cannot be had the forecast goes on without it. */
  async function airq(pts) {
    try {
      const r = await fetch('https://air-quality-api.open-meteo.com/v1/air-quality?latitude=' + pts.map((p) => p.lat).join(',') + '&longitude=' + pts.map((p) => p.lng).join(',') + '&hourly=us_aqi&forecast_days=2&timeformat=unixtime');
      if (!r.ok) return pts.map(() => null);
      let j = await r.json(); if (!Array.isArray(j)) j = [j];
      return pts.map((p, i) => { const h = j[i] && j[i].hourly; if (!h || !h.time || !h.us_aqi) return null; let k = 0, best = Infinity; h.time.forEach((t, n) => { const d = Math.abs(t - p.t); if (d < best) { best = d; k = n; } }); return h.us_aqi[k]; });
    } catch (_) { return pts.map(() => null); }
  }
  /* ROAD ON YOUR ROUTE: closures, chain controls and fires within about a mile of the planned route (the same feed as
     the map's road layers, /api/hazards). Shown in the trip summary before the ride; while riding the map's layers warn.
     A closure is listed only if it is expected in place WHEN THE RIDER GETS THERE (js/closure-time.js): one that
     reopens before then is left out, one that starts before then is included and says so. */
  async function road(rt) {
    try {
      const c = rt.geometry.coordinates; let w = 180, so = 90, e = -180, n = -90; for (const [x, y] of c) { if (x < w) w = x; if (x > e) e = x; if (y < so) so = y; if (y > n) n = y; }
      const sent = Date.now(), r = await fetch('/api/hazards?v=2&bbox=' + [w - 0.02, so - 0.02, e + 0.02, n + 0.02].map((v) => v.toFixed(3)).join(',') + '&only=closure,chain,fire'); if (!r.ok) return null;
      const CT = window.ClosureTime; try { if (CT) CT.sync(Date.parse(r.headers.get('date')), sent, Date.now()); } catch (_) {}
      const g = await r.json(), step = Math.max(1, Math.floor(c.length / 400)), out = [];
      // distance along the route to each point, so each closure gets the time the rider reaches it
      const cum = [0]; for (let i = 1; i < c.length; i++) cum.push(cum[i - 1] + dist(c[i - 1], c[i]));
      const total = cum[cum.length - 1] || 1, dur = (rt.duration || total / 13) * 1000;
      const near = (f) => { const gm = f.geometry, P = gm.type === 'Point' ? [gm.coordinates] : gm.type === 'LineString' ? gm.coordinates : gm.type === 'Polygon' ? gm.coordinates.flat() : gm.type === 'MultiPolygon' ? gm.coordinates.flat(2) : [];
        let best = Infinity, at = 0; for (let i = 0; i < c.length; i += step) for (let j = 0; j < P.length; j += P.length > 200 ? 5 : 1) { const d = dist(c[i], P[j]); if (d < best) { best = d; at = i; } } return { d: best, m: cum[at] }; };
      for (const f of (g.features || [])) { const p = f.properties || {}, nr = near(f), d = nr.d; if (d > (p.kind === 'fire' ? 3000 : 1600)) continue;
        let detail = p.detail || '';
        if (p.kind === 'closure') {
          if (!CT || !('started' in p)) continue;                  // no times to check it against: not listed
          const eta = CT.now() + dur * nr.m / total;
          if (!CT.expectedAt(p, eta)) continue;                     // not in place when the rider gets there
          detail = [p.where, CT.label(p), 'you reach it about ' + CT.clock(eta)].filter(Boolean).join(' · ');
        }
        out.push({ kind: p.kind, sign: p.kind === 'fire' ? 'fire' : p.kind === 'chain' ? 'chains' : p.full ? 'closed' : 'roadwork', title: p.title, detail, d }); }
      const rank = { chain: 0, fire: 1, closure: 2 }; out.sort((a, b) => rank[a.kind] - rank[b.kind] || a.d - b.d);
      return out.slice(0, 4);
    } catch (_) { return null; }
  }
  W.road = road;
  async function alerts(pts) {
    const us = (p) => p.lat > 17 && p.lat < 72 && p.lng < -60 && p.lng > -180; const pick = [pts[0], pts[Math.floor(pts.length / 2)], pts[pts.length - 1]].filter((p, i, a) => p && us(p) && a.indexOf(p) === i);
    const seen = new Map();
    await Promise.all(pick.map(async (p) => { try { const r = await fetch('https://api.weather.gov/alerts/active?point=' + p.lat + ',' + p.lng, { headers: { Accept: 'application/geo+json' } }); if (!r.ok) return; const j = await r.json();
      for (const f of (j.features || []).slice(0, 20)) { const a = f.properties || {}; if (!a.event || /test/i.test(a.status || '') || OFFROAD.test(a.event) || !onRoute(f.geometry, pts)) continue;
        const key = a.event.toLowerCase();   // the same alert from the zones at the start, middle and end (and its updates, which get new ids) is ONE alert
        if (!seen.has(key)) seen.set(key, { id: key, k: alertKind(a.event), event: a.event, head: a.headline || a.event, sev: a.severity, area: a.areaDesc || '', at: p }); } } catch (_) {} }));
    return [...seen.values()];
  }
  // build the advisory: stretches of the same condition run together; alerts are added where they apply
  function build(pts, wx, al) {
    const segs = [];
    pts.forEach((p, i) => { const h = wx[i], c = h && classify(h); if (!c) return; const last = segs[segs.length - 1];
      if (last && last.k === c.k && last.to >= (pts[i - 1] ? pts[i - 1].m : 0) - 1) { last.to = p.m; last.tlat = p.lat; last.tlng = p.lng; } else segs.push({ k: c.k, d: c.d, from: p.m, to: p.m, lat: p.lat, lng: p.lng, src: 'forecast' }); });
    for (const a of al) segs.push({ k: a.k, d: a.event, head: a.head, id: a.id, area: a.area, from: a.at.m, to: a.at.m, lat: a.at.lat, lng: a.at.lng, src: 'alert' });
    segs.sort((a, b) => (RULE[b.k].rank - RULE[a.k].rank) || a.from - b.from);
    return segs;
  }
  // the route's identity (and the half hour), so the same route is not checked twice
  const keyOf = (rt) => { const c = rt.geometry && rt.geometry.coordinates; return c ? c.length + ':' + c[0].join(',') + ':' + c[c.length - 1].join(',') + ':' + Math.floor(Date.now() / 1800e3) : ''; };
  W.check = async (rt) => {
    if (!rt || rt.direct || !rt.geometry) return null;
    const key = keyOf(rt); if (W.adv && W.adv.key === key) return W.adv; if (W.busy && W.busy.key === key) return W.busy.p;
    if (navigator.onLine === false) return null;
    const pts = samples(rt); if (pts.length < 2) return null;
    const v = Math.min(110, Math.max(40, ((rt.distance || pts[pts.length - 1].m) / Math.max(60, rt.duration || 1)) * 3.6 * 1.15));   // riding speed (km/h): the route's average, a little over for the open road
    const p = (async () => { try { const [wx, al, aq, rd] = await Promise.all([forecast(pts), alerts(pts), airq(pts), road(rt)]); wx.forEach((h, i) => { if (h) { h.aqi = aq[i]; h.v = v; } });
      const adv = { key, at: Date.now(), segs: build(pts, wx, al), total: pts[pts.length - 1].m, road: rd || [] }; await named(adv.segs); W.adv = adv; draw(); return adv; } catch (e) { console.warn('weather', e); return null; } finally { W.busy = null; } })();
    W.busy = { key, p }; return p;
  };
  /* ---------- where it is: the town (and road) nearest each stretch, from Photon's reverse lookup; an alert's own area ---------- */
  const NM = new Map();
  async function placeAt(lat, lng) {
    const k = lat.toFixed(2) + ',' + lng.toFixed(2); if (NM.has(k)) return NM.get(k);
    const p = (async () => { try {
      const c = new AbortController(), t = setTimeout(() => c.abort(), 4000);
      const r = await fetch('https://photon.komoot.io/reverse?lat=' + lat.toFixed(4) + '&lon=' + lng.toFixed(4) + '&limit=1&lang=en', { signal: c.signal }).finally(() => clearTimeout(t));
      const f = r.ok ? ((await r.json()).features || [])[0] : null, q = (f && f.properties) || {};
      return { town: q.city || q.town || q.village || q.locality || q.district || q.county || '', road: q.osm_key === 'highway' ? q.name || '' : q.street || '' };
    } catch (_) { return null; } })();
    NM.set(k, p); return p;
  }
  const short = (a) => String(a || '').split(/;\s*/).filter(Boolean).slice(0, 2).join(', ').slice(0, 80);
  async function named(segs) {
    await Promise.all(segs.slice(0, 6).map(async (s) => {
      if (s.src === 'alert' && s.area) { s.near = short(s.area); s.isArea = true; return; }
      const [a, b] = await Promise.all([placeAt(s.lat, s.lng), s.tlat != null ? placeAt(s.tlat, s.tlng) : null]);
      if (a && a.town) s.near = a.town; if (b && b.town && b.town !== s.near) s.nearTo = b.town; if (a && a.road) s.road = a.road;
    }));
  }
  // the vicinity in words: "near Alpine (Interstate 8)", "between Alpine and Pine Valley", or the alert's area
  W.place = (s) => !s || !s.near ? '' : s.isArea ? 'in ' + s.near : (s.nearTo ? 'between ' + s.near + ' and ' + s.nearTo : 'near ' + s.near) + (s.road && !s.nearTo ? ' (' + s.road + ')' : '');
  // one line for a stretch: "HEAVY RAIN · from 12 mi" (where it starts, from the start of the route)
  W.where = (s) => (s.from < 800 ? 'at the start' : 'from ' + fmt(s.from)) + (s.to > s.from + 800 ? ' for ' + fmt(s.to - s.from) : '');
  // the trip summary's block
  W.html = (adv) => {
    const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const rd = adv && adv.road && adv.road.length ? `<div class='wx-h wx-road'>ROAD ON YOUR ROUTE</div>` + adv.road.map((r) => `<div class='wx-row'><span class='wx-ic'>${window.Signs ? Signs.svg(r.sign) : ''}</span><span><b>${esc(r.title)}</b><small>${esc(r.detail)}</small>${r.kind === 'chain' ? '<em>Chain controls mean snow or ice: not safe on a motorcycle. Take another way or wait.</em>' : r.kind === 'fire' ? '<em>Expect smoke, closures and fire traffic. Check before you go.</em>' : ''}</span></div>`).join('') : '';
    return wxHtml(adv, esc) + rd;
  };
  const wxHtml = (adv, esc) => {
    if (!adv) return `<div class='wx-h'>WEATHER ON YOUR ROUTE</div><div class='wx-none'>Weather could not be checked.</div>`;
    if (!adv.segs.length) return `<div class='wx-h'>WEATHER ON YOUR ROUTE</div><div class='wx-ok'>✓ No weather warnings for when you ride it.</div>`;
    return `<div class='wx-h'>WEATHER ADVISORY ON YOUR ROUTE</div>` + adv.segs.slice(0, 3).map((s) => { const R = RULE[s.k]; return `<div class='wx-row'><span class='wx-ic'>${window.Signs ? Signs.svg(R.sign) : ''}</span><span><b>${esc(R.name)}</b><small>${esc([s.d, W.place(s), W.where(s)].filter(Boolean).join(' · '))}</small><em>${esc(R.caution)}</em></span></div>`; }).join('');
  };

  /* ---------- on the map: a sign where each stretch begins ---------- */
  function draw() {
    const m = S.map && S.map.map; if (!m || !m.getSource) return;
    try {
      if (window.Signs) Signs.addTo(m);
      if (!m.getSource('wx')) { m.addSource('wx', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
        m.addLayer({ id: 'wx-pt', type: 'symbol', source: 'wx', layout: { 'icon-image': ['concat', 'sg-', ['get', 'sign']], 'icon-size': ['interpolate', ['linear'], ['zoom'], 7, 0.7, 13, 1.05], 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-anchor': 'bottom' } });
        m.on('click', 'wx-pt', (e) => { const f = e.features && e.features[0]; if (f) flash(f.properties.sign, f.properties.name, f.properties.d + ' · ' + f.properties.caution, 8000); }); }
      const on = !!(W.adv && (S.nav || document.body.classList.contains('sr-sumon')));
      m.getSource('wx').setData({ type: 'FeatureCollection', features: on ? W.adv.segs.map((s) => ({ type: 'Feature', properties: { sign: RULE[s.k].sign, name: RULE[s.k].name, d: [s.d, W.place(s)].filter(Boolean).join(' '), caution: RULE[s.k].caution }, geometry: { type: 'Point', coordinates: [s.lng, s.lat] } })) : [] });
    } catch (_) {}
  }
  W.draw = draw;

  /* ---------- while riding: each weather alert pops up ONCE, one at a time ----------
     - known by its CONDITION (wind, rain, fog…), not by where or which NWS id: the same wind advisory from three zones,
       an update of it, or the same rain further on is not a new alert. Remembered for the session (and on the phone
       for 12 hours, so a restart does not repeat it).
     - only one weather alert is out at a time: the next waits until this one is closed (X).
     - the first is the worst on the route when navigation starts; later ones when nearing that stretch (2 mi). */
  const SEEN = 'viciniti-wx-seen', DAY = 12 * 3600e3;
  const seen = () => { try { const o = JSON.parse(localStorage.getItem(SEEN) || '{}'), now = Date.now(); for (const k in o) if (now - o[k] > DAY) delete o[k]; return o; } catch (_) { return {}; } };
  const idOf = (s) => 'k:' + s.k;
  W.seen = (s) => W.warned.has(idOf(s)) || !!seen()[idOf(s)];
  W.open = false;
  function warn(s, title, line, spoken) {
    W.warned.add(idOf(s)); const o = seen(); o[idOf(s)] = Date.now(); try { localStorage.setItem(SEEN, JSON.stringify(o)); } catch (_) {}
    const R = RULE[s.k]; W.open = true; W.count = (W.count || 0) + 1;
    flash(R.sign, title, line + ' ' + R.caution, 0, { stay: true, wx: true, done: () => { W.open = false; } }); say(spoken + ' ' + R.caution);
  }
  W.forget = () => { W.warned.clear(); W.open = false; try { localStorage.removeItem(SEEN); } catch (_) {} };
  async function tick() {
    const rt = S.nav && S.nav.rt; draw();
    if (!rt || rt.direct || !rt.geometry) return;
    if (W.open) return;   // one weather alert at a time
    const adv = await W.check(rt); if (!adv || !S.nav || S.nav.rt !== rt || W.open) return;
    const me = S.me, here = me && me.lat != null ? [me.lng, me.lat] : null;
    // the worst stretch, when navigation starts (or the first time it is known)
    const top = adv.segs[0];
    if (top && !W.seen(top)) { const pl = W.place(top), wh = W.where(top);
      return warn(top, 'WEATHER ADVISORY', RULE[top.k].name + ' ' + [pl, wh].filter(Boolean).join(', ') + '.', 'Weather advisory. ' + cap(RULE[top.k].name.toLowerCase()) + ' on your route' + (pl ? ', ' + pl : '') + ', ' + wh + '.'); }
    if (!here) return;
    for (const s of adv.segs) { if (W.seen(s)) continue; const d = dist(here, [s.lng, s.lat]);
      if (d < 3200) { const pl = W.place(s), R = RULE[s.k], far = fmt(d);
        return warn(s, R.name + ' AHEAD', s.d + (pl ? ' ' + pl : '') + ' in ' + far + '.', cap(R.name.toLowerCase()) + ' ahead' + (pl ? ', ' + pl : '') + ', in ' + far.replace(' mi', ' miles').replace(' km', ' kilometres').replace(' ft', ' feet') + '.'); } }
  }
  setInterval(() => { tick().catch(() => {}); }, 5000);
})();
