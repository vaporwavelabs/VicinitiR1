/* Group ride prototype. One view only: from behind and above, following close. A made-up town and a simulated ride
   (you and six riders) so it runs anywhere with no signal and no account; nothing here talks to the app or the server.
   The map engine is the app's own (vendor/maplibre-gl.js), drawing shapes made here instead of map tiles, so putting the
   real map and real riders behind this view later changes the data, not the look. */
(function () {
  'use strict';
  const LAT0 = 32.7, LNG0 = -117.0, MX = 111320 * Math.cos(LAT0 * Math.PI / 180), MY = 110540;
  const ll = (p) => [LNG0 + p[0] / MX, LAT0 + p[1] / MY];
  let seed = 7; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };

  /* ---- the road: one winding loop, so the ride never ends ---- */
  const N = 1800, P = [];
  for (let i = 0; i < N; i++) { const t = (i / N) * Math.PI * 2, r = 760 + 150 * Math.sin(3 * t) + 70 * Math.sin(7 * t + 1); P.push([r * Math.sin(t), r * Math.cos(t)]); }   // clockwise
  const CUM = [0]; for (let i = 1; i <= N; i++) { const a = P[i - 1], b = P[i % N]; CUM.push(CUM[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const LEN = CUM[N], wrap = (s) => ((s % LEN) + LEN) % LEN;
  function at(s) {   // position, heading (degrees from north) and the left-hand normal, at s metres round the loop
    s = wrap(s); let lo = 0, hi = N; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (CUM[m] <= s) lo = m; else hi = m; }
    const a = P[lo], b = P[(lo + 1) % N], f = (s - CUM[lo]) / (CUM[lo + 1] - CUM[lo] || 1), dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
    return { x: a[0] + dx * f, y: a[1] + dy * f, h: Math.atan2(dx, dy) * 180 / Math.PI, nx: -dy / L, ny: dx / L, tx: dx / L, ty: dy / L };
  }
  const off = (s, d) => { const p = at(s); return [p.x + p.nx * d, p.y + p.ny * d]; };

  /* ---- the town: side streets and low flat buildings either side ---- */
  const STREETS = ['Sesame St', 'Maple Ave', 'Harbor Rd', 'Canyon Dr', 'Juniper Way', 'Mill Lane', 'Orchard St'];
  const CROSS = STREETS.map((name, i) => ({ name, s: LEN * (i + 0.62) / STREETS.length, right: i % 2 === 0 }));
  const feats = [], line = (kind, pts) => feats.push({ type: 'Feature', properties: { kind }, geometry: { type: 'LineString', coordinates: pts.map(ll) } });
  line('main', P.concat([P[0], P[1]]));
  CROSS.forEach((c) => line('side', [off(c.s, -320), off(c.s, 320)]));
  const nearCross = (s) => CROSS.some((c) => Math.abs(wrap(s - c.s + LEN / 2) - LEN / 2) < 26);
  for (let s = 0; s < LEN - 20; s += 37) for (const side of [-1, 1]) for (let row = 0; row < 3; row++) {
    if (nearCross(s) || rnd() < (row ? 0.18 : 0.05)) { rnd(); rnd(); rnd(); continue; }
    const p = at(s + rnd() * 6), w = 22 + rnd() * 12, dp = 16 + rnd() * 16, d = side * (17.5 + row * 34 + dp / 2 + rnd() * 4), cx = p.x + p.nx * d, cy = p.y + p.ny * d;
    const c = (a, b) => [cx + p.tx * a + p.nx * b, cy + p.ty * a + p.ny * b], ring = [c(-w / 2, -dp / 2), c(w / 2, -dp / 2), c(w / 2, dp / 2), c(-w / 2, dp / 2), c(-w / 2, -dp / 2)];
    feats.push({ type: 'Feature', properties: { kind: 'bld', h: 3.5 + rnd() * 6.5 + (row ? 2 : 0) }, geometry: { type: 'Polygon', coordinates: [ring.map(ll)] } });
  }

  /* ---- the map: dark, nothing but road, blocks and the blue line ---- */
  const PXM = 1 / (78271.517 * Math.cos(LAT0 * Math.PI / 180) / Math.pow(2, 22));   // screen pixels per metre at zoom 22
  const W = (m) => ['interpolate', ['exponential', 2], ['zoom'], 12, m * PXM / 1024, 22, m * PXM];
  const road = (id, color, m, extra) => ({ id, type: 'line', source: 'w', filter: ['in', ['get', 'kind'], ['literal', ['main', 'side']]], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: Object.assign({ 'line-color': color, 'line-width': W(m) }, extra) });
  const map = new maplibregl.Map({
    container: 'map', interactive: false, attributionControl: false, fadeDuration: 0, maxPitch: 78, pitch: 66, zoom: 19.4, center: ll(P[0]),
    style: { version: 8, sources: { w: { type: 'geojson', data: { type: 'FeatureCollection', features: feats }, tolerance: 0.05 } },
      light: { anchor: 'viewport', position: [1.5, 200, 84], color: '#e6ebff', intensity: 0.62 },   // low and from behind the camera: the faces towards you catch it, the roofs stay dark
      layers: [
        { id: 'bg', type: 'background', paint: { 'background-color': '#111318' } },
        road('walk', '#1b1d24', 30), road('kerb2', '#2c303b', 23.4), road('verge', '#1d1f26', 22.2), road('kerb', '#454a58', 17.4), road('tar', '#0c0d10', 16),
        { id: 'glow', type: 'line', source: 'w', filter: ['==', ['get', 'kind'], 'main'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#1e90ff', 'line-width': W(9), 'line-blur': W(5), 'line-opacity': 0.55 } },
        { id: 'route', type: 'line', source: 'w', filter: ['==', ['get', 'kind'], 'main'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#2b9bff', 'line-width': W(3.9) } },
        { id: 'core', type: 'line', source: 'w', filter: ['==', ['get', 'kind'], 'main'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#62b8ff', 'line-width': W(1.6), 'line-blur': W(1.2), 'line-opacity': 0.7 } },
        { id: 'bld', type: 'fill-extrusion', source: 'w', filter: ['==', ['get', 'kind'], 'bld'], paint: { 'fill-extrusion-color': '#4a5064', 'fill-extrusion-height': ['get', 'h'], 'fill-extrusion-vertical-gradient': true, 'fill-extrusion-opacity': 1 } },
      ] },
  });

  /* ---- you: the white arrow, built as a short stack so it has an edge ---- */
  { const g = document.getElementById('me-body'), d = 'M60 14 L104 92 L60 74 L16 92 Z', NS = 'http://www.w3.org/2000/svg';
    for (let i = 9; i >= 0; i--) { const p = document.createElementNS(NS, 'path'), c = i === 0 ? '#ffffff' : 'rgb(' + [0, 0, 0].map(() => Math.round(246 - i * 4.5)).join(',') + ')';
      p.setAttribute('d', d); p.setAttribute('transform', 'translate(0,' + i * 1.5 + ')'); p.setAttribute('fill', c); p.setAttribute('stroke', c); p.setAttribute('stroke-width', 13); p.setAttribute('stroke-linejoin', 'round'); g.appendChild(p); } }

  /* ---- the group ---- */
  // gap: seconds behind the rider in front (who is the next one up this list); wob: how much it breathes; lane: metres left (+) or right (−) of the line
  const RIDERS = [
    { name: 'Nora', lead: true, lane: 1.3 },
    { name: 'Ellis', gap: 1.9, wob: 0.28, lane: -1.3 },
    { me: true, gap: 1.9, wob: 0.22, lane: 0 },
    { name: 'Cam', gap: 1.9, wob: 0.2, lane: 1.3 },
    { name: 'Jules', gap: 1.7, wob: 0.12, lane: -1.3 },
    { name: 'Ren', gap: 1.5, wob: 0.1, lane: 1.3 },
    { name: 'Ivo', gap: 3.0, wob: 0.55, lane: -1.3 },
  ];
  const ME = RIDERS.findIndex((r) => r.me), FAR = 3.0, LIMIT = 55;
  RIDERS.forEach((r, i) => { if (r.me) return; const el = document.createElement('div'); el.className = 'rd' + (r.lead ? ' lead' : ''); el.innerHTML = '<u></u><span>' + r.name + '<i></i></span>'; r.el = el; r.gapEl = el.querySelector('i'); r.mk = new maplibregl.Marker({ element: el }).setLngLat(ll(P[0])).addTo(map); r.ph = i * 1.7; });
  RIDERS[ME].ph = 0.4;

  const $ = (id) => document.getElementById(id), el = { dist: $('dist'), street: $('street'), turn: $('turn'), spd: $('spd'), speed: $('speed'), limit: $('limit'), form: $('form'), formT: $('form-t'), count: $('count'), gapA: $('gap-a'), gapB: $('gap-b'), dot: $('gap-dot'), me: $('me') };
  el.limit.textContent = LIMIT; el.count.textContent = RIDERS.length + ' RIDERS';
  const set = (n, v) => { if (n.textContent !== v) n.textContent = v; };
  const fmtM = (m) => (m >= 1000 ? (m / 1000).toFixed(1) + ' km' : (m >= 100 ? Math.round(m / 10) * 10 : Math.max(10, Math.round(m / 5) * 5)) + ' m');

  let s = CROSS[0].s - 640, bearing = at(s).h, last = performance.now(), t = 0, hudT = 0;
  const q = new URLSearchParams(location.search), still = q.has('still');   // ?still: one frozen frame (for screenshots)
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now; if (!still) t += dt;
    const kmh = 61 + 4.5 * Math.sin(t * 0.21) + 1.5 * Math.sin(t * 0.9), v = kmh / 3.6; if (!still) s = wrap(s + v * dt);
    // the camera sits behind you, turned the way the road goes a little ahead, so bends swing in smoothly
    const me = at(s), look = at(s + 14).h, dh = ((look - bearing + 540) % 360) - 180; bearing += dh * Math.min(1, dt * 3.2 + (still ? 1 : 0));
    const H = window.innerHeight, pos = [me.x + me.nx * RIDERS[ME].lane, me.y + me.ny * RIDERS[ME].lane];
    map.jumpTo({ center: ll(pos), bearing, pitch: 66, zoom: H > window.innerWidth ? 18.95 : 18.7, padding: { top: H * 0.23, bottom: 0, left: 0, right: 0 } });
    el.me.style.transform = 'translate(-50%,-50%) rotate(' + (((me.h - bearing + 540) % 360) - 180).toFixed(1) + 'deg)';
    // everyone else, placed by their gaps in seconds at the group's speed
    let d = 0; const gaps = RIDERS.map((r) => (r.lead ? 0 : Math.max(0.8, r.gap + r.wob * Math.sin(t * 0.35 + r.ph))));
    for (let i = ME - 1; i >= 0; i--) { d += gaps[i + 1] * v; place(RIDERS[i], s + d, gaps[i]); }
    d = 0; for (let i = ME + 1; i < RIDERS.length; i++) { d += gaps[i] * v; place(RIDERS[i], s - d, gaps[i]); }
    if (now - hudT > 200) { hudT = now; hud(kmh, gaps); }
    requestAnimationFrame(frame);
  }
  function place(r, sr, gap) {
    r.mk.setLngLat(ll(off(sr, r.lane)));
    const far = !r.lead && gap >= FAR; if (r.far !== far) { r.far = far; r.el.classList.toggle('far', far); }
    set(r.gapEl, r.lead ? 'lead' : gap.toFixed(1) + 's');
  }
  function hud(kmh, gaps) {
    let nx = null, dn = 1e9; CROSS.forEach((c) => { const dd = wrap(c.s - s); if (dd < dn) { dn = dd; nx = c; } });
    set(el.dist, fmtM(dn)); set(el.street, nx.name); el.turn.classList.toggle('left', !nx.right);
    set(el.speed, String(Math.round(kmh))); el.spd.classList.toggle('over', Math.round(kmh) > LIMIT);
    const ahead = RIDERS[ME - 1], behind = RIDERS[ME + 1], ga = gaps[ME], gb = gaps[ME + 1];
    set(el.gapA, ahead.name + ' ' + ga.toFixed(1) + 's'); set(el.gapB, behind.name + ' ' + gb.toFixed(1) + 's');
    el.dot.style.left = (100 * Math.max(0.06, Math.min(0.94, gb / (ga + gb)))).toFixed(1) + '%';
    const out = RIDERS.find((r, i) => !r.lead && !r.me && gaps[i] >= FAR), mine = ga >= FAR;
    el.form.classList.toggle('warn', !!out || mine);
    set(el.formT, mine ? 'CLOSE THE GAP TO ' + ahead.name.toUpperCase() : out ? out.name.toUpperCase() + ' IS FALLING BACK' : 'IN FORMATION');
  }
  map.on('load', () => requestAnimationFrame(frame));
  window.__proto = { map, RIDERS, at, get s() { return s; } };
})();
