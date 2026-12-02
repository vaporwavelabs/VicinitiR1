/* SIMPLE VIEW (beta): one view of the ride, from behind and above, following close. An option in the ride MENU (group ride,
   solo ride, navigating) and in Settings (start every ride in it). It lies over the ride screen and shows what that screen
   knows, with nothing changed underneath: your position, heading and speed, the next turn and the blue line of your
   directions, the speed limit, and every rider (name, gap in seconds to the rider in front, orange when the app has them
   falling behind). A tap brings up FULL VIEW and SOS. It steps aside by itself for anything that needs an answer: an
   SOS, a roll call, the trip card with START.
   The map is the app's own tiles (saved areas and strips work), drawn dark with nothing but roads, buildings and the line.
   The look was worked out in proto/group-ride.html. */
(function (w) {
  'use strict';
  const d = w.document, V = () => w.__V || {}, S = () => V().S || {};
  const X = { on: false, map: null, mk: new Map(), disp: null, bearing: 0, raf: 0, navRt: null, tapT: 0 };
  const KEY = 'simpleView', ZKEY = 'simpleViewZoom', ZMIN = -4, ZMAX = 0.5, ZSTEP = 0.5, R = Math.PI / 180;   // zoom: steps out from (or half a step in past) the close view
  const pref = () => localStorage.getItem(KEY) === '1';
  // your arrow comes in four sizes (Settings); XL is the size it always was
  const AKEY = 'simpleViewArrow', ASIZE = { s: 0.55, m: 0.7, l: 0.85, xl: 1 };
  const arrow = () => { const v = localStorage.getItem(AKEY); return ASIZE[v] ? v : 'xl'; };
  let root = null, el = {};

  function build() {
    if (root) return; root = d.createElement('div'); root.id = 'sv'; root.hidden = true;
    root.innerHTML = '<div id="sv-map"></div><div id="sv-fade"></div><div id="sv-pace" hidden><b id="sv-pace-t"></b><span id="sv-pace-s"></span></div>'
      + '<div id="sv-hud"><button type="button" id="sv-search" aria-label="Search"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m20 20-4.8-4.8"/></svg></button><svg id="sv-turn" viewBox="0 0 120 150" aria-hidden="true"><defs><linearGradient id="sv-tg" x1="0" y1="0" x2="0" y2="1"><stop offset=".45" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>'
      + '<g><path class="tn" d="M20 146V78c0-22 16-38 38-38h20V14l40 39-40 39V66H58c-8 0-12 5-12 12v68z" fill="url(#sv-tg)"/><path class="st" d="M47 146V52H22L60 8l38 44H73v94z" fill="url(#sv-tg)"/></g></svg>'
      + '<div id="sv-next"><b id="sv-dist"></b><span id="sv-street"></span></div><div id="sv-spd"><b id="sv-speed">0</b><i id="sv-limit" hidden></i></div></div>'
      + '<svg id="sv-me" viewBox="0 0 120 112" preserveAspectRatio="none" aria-label="You"><g></g></svg>'
      + '<div id="sv-zoom"><button id="sv-zin" type="button" aria-label="Zoom in"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v16M4 12h16"/></svg></button><button id="sv-zout" type="button" aria-label="Zoom out"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16"/></svg></button></div>'
      + '<div id="sv-rc" hidden><div id="sv-rc-head"><span>ROLL CALL</span><b id="sv-rc-count">0/0</b><em id="sv-rc-sub"></em></div><div id="sv-rc-list"></div>'
      + '<div id="sv-rc-keys"><button type="button" id="sv-rc-here">I’M HERE</button><button type="button" id="sv-rc-call">CALL ROLL</button><button type="button" id="sv-rc-ride">START RIDE</button><button type="button" id="sv-rc-back">BACK</button></div></div>'
      + '<div id="sv-sim" hidden><b>SIM</b><button type="button" data-k="rc">ROLL CALL</button><button type="button" data-k="ride">RIDE</button><button type="button" data-k="pit">PIT STOP</button><button type="button" data-k="end">FINISH</button><button type="button" data-k="speed">×1</button><button type="button" data-k="exit" aria-label="Exit simulation">✕</button></div>'
      + '<div id="sv-bar"><button id="sv-full" type="button">FULL VIEW</button><button id="sv-sos" type="button">SOS</button></div>'
      + '<div id="sv-dock"><div id="sv-form"><u></u><span id="sv-form-t"></span><em id="sv-count"></em></div><div id="sv-gap"><span id="sv-gap-b"></span><div id="sv-gap-bar"><i></i><b id="sv-gap-dot"></b></div><span id="sv-gap-a"></span></div></div>';
    d.body.appendChild(root);
    ['map', 'turn', 'dist', 'street', 'spd', 'speed', 'limit', 'me', 'form', 'form-t', 'count', 'gap', 'gap-a', 'gap-b', 'gap-dot', 'full', 'sos', 'zin', 'zout', 'sim', 'rc', 'rc-count', 'rc-sub', 'rc-list', 'rc-here', 'rc-call', 'rc-ride', 'rc-back', 'pace', 'pace-t', 'pace-s', 'search'].forEach((k) => (el[k] = d.getElementById('sv-' + k)));
    { const g = el.me.querySelector('g'), p0 = 'M60 14 L104 92 L60 74 L16 92 Z', NS = 'http://www.w3.org/2000/svg';   // the arrow, stacked so it has an edge
      for (let i = 9; i >= 0; i--) { const p = d.createElementNS(NS, 'path'), v = Math.round(246 - i * 4.5), c = i === 0 ? '#ffffff' : 'rgb(' + v + ',' + v + ',' + v + ')'; p.setAttribute('d', p0); p.setAttribute('transform', 'translate(0,' + i * 1.5 + ')'); p.setAttribute('fill', c); p.setAttribute('stroke', c); p.setAttribute('stroke-width', 13); p.setAttribute('stroke-linejoin', 'round'); g.appendChild(p); } }
    root.addEventListener('click', (e) => { if (e.target.closest('#sv-bar, #sv-zoom, #sv-sim, #sv-rc')) return;
      if (e.target.closest('#sv-pace')) { if (X.paceGo) X.paceGo(); return; }
      if (e.target.closest('#sv-search')) { try { V().fx('tap'); } catch (_) {} if (w.Search && Search.show) Search.show(true); else { const b = d.getElementById('sr-btn'); if (b) b.click(); } return; } root.classList.add('tapped'); clearTimeout(X.tapT); X.tapT = setTimeout(() => root.classList.remove('tapped'), 4500); });
    // + and −: a wider or closer look. Only the height of the camera changes: you stay where you are on the screen, followed.
    X.adj = Math.max(ZMIN, Math.min(ZMAX, parseFloat(localStorage.getItem(ZKEY)) || 0));
    X.zoomBy = (n) => { X.adj = Math.max(ZMIN, Math.min(ZMAX, Math.round((X.adj + n * ZSTEP) * 2) / 2)); try { localStorage.setItem(ZKEY, String(X.adj)); } catch (_) {} zoomPaint(); };
    el.zin.onclick = () => X.zoomBy(1); el.zout.onclick = () => X.zoomBy(-1); zoomPaint();
    // a practice run's own controls (ROLL CALL lives on the full screen), passed on to the app's SIM bar under this view
    // ROLL CALL in this view: who is here, on a sheet over the map. It is the app's own roll call (same count, same
    // buttons underneath), opened from the menu, by a leader's call, or from a practice run's SIM bar.
    const tap = (id) => { const t = d.getElementById(id); if (t) t.click(); };
    el['rc-here'].onclick = () => tap('btn-here'); el['rc-call'].onclick = () => tap('btn-rc-call');
    el['rc-ride'].onclick = () => { X.rc = false; const t = d.querySelector('#sim-bar [data-sim="ride"]'); if (t) t.click(); };
    el['rc-back'].onclick = () => { X.rc = false; if (screen() === 'rollcall') tap('btn-rc-back'); };
    el.sim.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.k === 'rc') { X.rc = true; return; } const t = d.querySelector('#sim-bar [data-sim="' + b.dataset.k + '"]'); if (t) t.click(); });
    el.full.onclick = () => X.set(false);
    el.sos.onclick = () => { X.set(false); const b = d.getElementById('btn-sos'); if (b) b.click(); };
  }

  function zoomPaint() { if (el.zin) { el.zin.disabled = X.adj >= ZMAX; el.zout.disabled = X.adj <= ZMIN; } }

  /* ---- the map: dark, roads, buildings, the line ---- */
  const PXM = (lat) => 1 / (78271.517 * Math.cos(lat * R) / Math.pow(2, 22));
  function style(lat) {
    const pm = !!(localStorage.getItem('pmtiles') || '').trim(), k = PXM(lat), W = (m) => ['interpolate', ['exponential', 2], ['zoom'], 10, m * k / 4096, 22, m * k];
    const roads = pm ? 'roads' : 'transportation', cls = pm ? 'kind' : 'class';
    const BIG = pm ? ['highway', 'major_road'] : ['motorway', 'trunk', 'primary'], MID = pm ? ['medium_road'] : ['secondary', 'tertiary'], SMALL = pm ? ['minor_road'] : ['minor', 'service', 'residential', 'unclassified', 'living_street', 'road'];
    const rd = (id, set, color, m) => ({ id, type: 'line', source: 't', 'source-layer': roads, filter: ['in', ['get', cls], ['literal', set]], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': color, 'line-width': W(m) } });
    const ln = (id, color, m, extra) => ({ id, type: 'line', source: 'r', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: Object.assign({ 'line-color': color, 'line-width': W(m) }, extra) });
    return { version: 8, glyphs: undefined,
      sources: { t: { type: 'vector', tiles: ['vici://{z}/{x}/{y}'], minzoom: 0, maxzoom: 14 }, r: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } } },
      light: { anchor: 'viewport', position: [1.5, 200, 84], color: '#e6ebff', intensity: 0.62 },
      layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#111318' } },
        rd('k-s', SMALL, '#343843', 10.4), rd('k-m', MID, '#3e424f', 14.4), rd('k-b', BIG, '#454a58', 19.4),
        rd('t-s', SMALL, '#0e0f13', 9), rd('t-m', MID, '#0c0d10', 13), rd('t-b', BIG, '#0c0d10', 18),
        ln('glow', '#1e90ff', 9, { 'line-blur': W(5), 'line-opacity': 0.55 }), ln('route', '#2b9bff', 3.9), ln('core', '#62b8ff', 1.6, { 'line-blur': W(1.2), 'line-opacity': 0.7 }),
        { id: 'bld', type: 'fill-extrusion', source: 't', 'source-layer': pm ? 'buildings' : 'building', minzoom: 13, paint: { 'fill-extrusion-color': '#4a5064', 'fill-extrusion-height': ['coalesce', ['get', pm ? 'height' : 'render_height'], 6], 'fill-extrusion-vertical-gradient': true } }] };
  }
  function mapUp(me) {
    if (X.map || !w.maplibregl) return;
    const s = style(me.lat); delete s.glyphs;
    X.map = new w.maplibregl.Map({ container: el.map, interactive: false, attributionControl: false, fadeDuration: 0, maxPitch: 78, pitch: 66, zoom: 18.95, center: [me.lng, me.lat], bearing: X.bearing, style: s });
    X.navRt = null;
  }
  function mapDown() { X.mk.forEach((m) => m.mk.remove()); X.mk.clear(); if (X.map) { try { X.map.remove(); } catch (_) {} X.map = null; } X.disp = null; X.z = null; }

  /* ---- what to show ---- */
  const FAR = { at_risk: 1, lost: 1, missing: 1, distress: 1, critical: 1 };
  const set = (n, v) => { if (n.textContent !== v) n.textContent = v; };
  const imp = () => S().units !== 'kmh';
  function fmt(m) {
    if (!imp()) return m >= 1000 ? (m / 1000).toFixed(m < 10000 ? 1 : 0) + ' km' : (m >= 100 ? Math.round(m / 10) * 10 : Math.max(10, Math.round(m / 5) * 5)) + ' m';
    const ft = m * 3.28084; return ft < 1000 ? Math.max(50, Math.round(ft / 50) * 50) + ' ft' : (m / 1609.344).toFixed(m < 16093 ? 1 : 0) + ' mi';
  }
  const screen = () => { const a = d.querySelector('.screen.active'); return a ? a.dataset.screen : ''; };
  // on the ride screen while riding, and on the app's roll call screen (before or during a ride)
  const wants = () => { const s = S(), scr = screen(); return X.on && !!s.me && s.me.lat != null && ((scr === 'ride' && !!(s.ride || s.solo) && !!s.startedAt) || (scr === 'rollcall' && !!s.ride && !s.solo)) && !s.sos && !(s.launch && s.launch.cdAt) && !d.body.classList.contains('sr-sumon') && !d.body.classList.contains('sr-open'); };   // (the map search is the app's own: this view steps aside while it is open)   // (the 3-2-1 at roll-out is the full screen's)
  function riders(s, me, h) {   // everyone else, ordered front to back along the way you are heading, with the gap to the rider in front
    const out = [], lead = (() => { try { return V().leaderId && V().leaderId(); } catch (_) { return null; } })(), sin = Math.sin(h * R), cos = Math.cos(h * R), mx = 111320 * Math.cos(me.lat * R);
    const add = (id, p, m) => { const dx = (p.lng - me.lng) * mx, dy = (p.lat - me.lat) * 110540; out.push({ id, p, m, along: dx * sin + dy * cos, me: id === (s.user && s.user.id) }); };
    add(s.user && s.user.id, me, s.members && s.user ? s.members.get(s.user.id) : null);
    if (s.members && !s.solo) s.members.forEach((m, id) => { if (id === (s.user && s.user.id) || m.status === 'left' || m.role === 'spectator') return; const p = s.positions && s.positions.get(id); if (p && p.lat != null) add(id, p, m); });
    out.sort((a, b) => b.along - a.along);
    out.forEach((r, i) => { r.lead = r.id === lead; const f = out[i - 1]; if (!f) { r.gap = null; return; } const v = r.me ? (me.speed || 0) : (r.p.speed_mph != null ? r.p.speed_mph * 0.44704 : (r.p.speed || 0)); r.dist = f.along - r.along; r.gap = r.dist / Math.max(4, v || me.speed || 0); });
    return out;
  }
  const gapText = (r) => (r.gap == null ? '' : r.gap < 9.95 ? r.gap.toFixed(1) + 's' : fmt(r.dist));
  const name = (id) => { try { return V().nameOf(id); } catch (_) { return 'Rider'; } };

  let last = 0, hudT = 0;
  function frame(now) {
    X.raf = 0; const show = wants();
    if (show === root.hidden) { root.hidden = !show; d.body.classList.toggle('sv-on', show); if (!show) mapDown(); }
    if (!X.on) return; X.raf = requestAnimationFrame(frame); if (!show) return;
    const s = S(), me = s.me, dt = Math.min(0.1, (now - last) / 1000) || 0.016; last = now;
    if (!X.disp) { X.disp = { lat: me.lat, lng: me.lng }; if (me.heading != null && isFinite(me.heading)) X.bearing = me.heading; }
    mapUp(me); if (!X.map) return;
    const k = Math.min(1, dt * 2.6); X.disp.lat += (me.lat - X.disp.lat) * k; X.disp.lng += (me.lng - X.disp.lng) * k;
    const h = me.heading != null && isFinite(me.heading) && (me.speed || 0) > 1.2 ? me.heading : (X.head == null ? X.bearing : X.head); X.head = h;
    X.bearing += ((((h - X.bearing) % 360) + 540) % 360 - 180) * Math.min(1, dt * 3);
    const H = root.clientHeight || w.innerHeight, Wd = root.clientWidth || w.innerWidth;
    const zt = (H > Wd ? 18.95 : 18.7) + (X.adj || 0); X.z = X.z == null ? zt : X.z + (zt - X.z) * Math.min(1, dt * 6);   // eased, so a tap glides
    X.map.jumpTo({ center: [X.disp.lng, X.disp.lat], bearing: X.bearing, pitch: 66, zoom: X.z, padding: { top: H * 0.23, bottom: 0, left: 0, right: 0 } });
    el.me.style.transform = 'translate(-50%,-50%) rotate(' + ((((h - X.bearing) % 360) + 540) % 360 - 180).toFixed(1) + 'deg) scale(' + ASIZE[arrow()] + ')';
    // the blue line: the directions being followed
    // (following the leader is a straight line to them, not a road: then the ride's planned route is the line, when it has one)
    const nv = s.nav && s.nav.rt && s.nav.rt.geometry ? s.nav.rt : null, plan = s.ride && s.ride.route_geojson && s.ride.route_geojson.geometry && s.ride.route_geojson.geometry.type === 'LineString' ? s.ride.route_geojson : null;
    const rt = nv && !nv.direct ? nv : plan || nv;
    // only the part still ahead of you: the line behind you goes as you ride (searched near where you were, so a route that
    // passes the same place twice is not cut at the wrong pass)
    if (rt !== X.navRt) { X.navRt = rt; X.lineAt = 0; X.lineT = 0; }
    if (X.map.getSource('r') && now - (X.lineT || 0) > 900) { X.lineT = now; const co = rt && rt.geometry && rt.geometry.coordinates;
      let f = [];
      if (co && co.length > 1) { const i0 = Math.max(0, (X.lineAt || 0) - 5), i1 = Math.min(co.length - 1, (X.lineAt || 0) + 600), mx = Math.cos(me.lat * R); let bi = i0, bd = Infinity;
        for (let i = i0; i <= i1; i++) { const dx = (co[i][0] - me.lng) * mx, dy = co[i][1] - me.lat, dd = dx * dx + dy * dy; if (dd < bd) { bd = dd; bi = i; } }
        X.lineAt = bi; const rest = co.slice(bi + 1); if (rest.length) f = [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[me.lng, me.lat]].concat(rest) } }]; }
      X.map.getSource('r').setData({ type: 'FeatureCollection', features: f }); }
    // riders
    const list = riders(s, me, h), seen = new Set();
    list.forEach((r) => { if (r.me) return; seen.add(r.id); let m = X.mk.get(r.id);
      if (!m) { const e = d.createElement('div'); e.className = 'sv-rd'; e.innerHTML = '<u></u><span><b></b><i></i></span>'; m = { e, nm: e.querySelector('b'), gp: e.querySelector('i'), lat: r.p.lat, lng: r.p.lng, mk: new w.maplibregl.Marker({ element: e }).setLngLat([r.p.lng, r.p.lat]).addTo(X.map) }; X.mk.set(r.id, m); }
      m.lat += (r.p.lat - m.lat) * k; m.lng += (r.p.lng - m.lng) * k; m.mk.setLngLat([m.lng, m.lat]);
      const far = !!(r.m && FAR[r.m.status]), old = r.p.recorded_at ? Date.now() - new Date(r.p.recorded_at).getTime() > 60000 : false;
      m.e.className = 'sv-rd' + (r.lead ? ' lead' : '') + (far ? ' far' : '') + (old ? ' old' : '');
      set(m.nm, name(r.id)); set(m.gp, r.lead && r.gap == null ? 'lead' : gapText(r)); });
    X.mk.forEach((m, id) => { if (!seen.has(id)) { m.mk.remove(); X.mk.delete(id); } });
    if (now - hudT > 250) { hudT = now; hud(s, me, list); rollcall(s); }
  }
  function hud(s, me, list) {
    const I = s.navInfo, st = I && I.step, T = s.target;
    if (T && I && st) {
      const mod = st.mod || '', arrive = st.type === 'arrive';
      el.turn.hidden = false; el.turn.classList.toggle('left', /left/.test(mod) || (mod === 'uturn')); el.turn.classList.toggle('straight', arrive || !/left|right|uturn/.test(mod));
      set(el.dist, fmt(arrive ? I.remaining : I.toNext)); set(el.street, arrive ? (T.label || 'Destination') : (st.name || (T.label || '')));
    } else { el.turn.hidden = true; set(el.dist, fmt(s.trip || 0)); set(el.street, s.solo ? 'Just Ride' : (s.ride && s.ride.name) || ''); }
    el.street.classList.toggle('long', el.street.textContent.length > 11);   // a long street name gets smaller type instead of being cut
    const Z = s.sim; el.sim.hidden = !Z;
    if (Z) { const q = (k) => el.sim.querySelector('[data-k="' + k + '"]'), roll = Z.phase === 'rollcall'; q('ride').hidden = q('rc').hidden = !roll; q('pit').hidden = q('end').hidden = roll; set(q('speed'), '×' + (Z.mult || 1)); }
    const sp = Math.round((me.speed || 0) * (imp() ? 2.23694 : 3.6)), L = w.Limit && w.Limit.now, lim = L ? (imp() ? L.m : L.k) : null;
    set(el.speed, String(sp)); el.limit.hidden = !lim; if (lim) set(el.limit, String(Math.round(lim))); el.spd.classList.toggle('over', !!lim && sp > Math.round(lim));
    const others = list.filter((r) => !r.me), i = list.findIndex((r) => r.me), ahead = list[i - 1], behind = list[i + 1], mine = list[i];
    set(el.count, others.length ? (others.length + 1) + ' RIDERS' : '');
    pace(s, me, list, others, mine, Z);
    const myM = mine && mine.m, out = others.find((r) => r.m && FAR[r.m.status]), meOut = !!(myM && FAR[myM.status]);
    el.form.classList.toggle('warn', meOut || !!out);
    set(el['form-t'], Z && Z.phase === 'rollcall' ? 'RIDERS ARE ARRIVING · TAP RIDE' : s.solo ? 'SOLO RIDE' : !others.length ? 'WAITING FOR RIDERS’ POSITIONS' : meOut ? 'CLOSE THE GAP' : out ? name(out.id).toUpperCase() + ' IS FALLING BACK' : 'IN FORMATION');
    el.gap.hidden = !(ahead || behind);
    if (ahead || behind) {
      set(el['gap-a'], ahead ? name(ahead.id) + ' ' + gapText(mine) : 'FRONT'); set(el['gap-b'], behind ? name(behind.id) + ' ' + gapText(behind) : 'LAST');
      const ga = ahead ? mine.gap : null, gb = behind ? behind.gap : null;
      el['gap-dot'].style.left = (100 * (ga == null ? 0.94 : gb == null ? 0.06 : Math.max(0.06, Math.min(0.94, gb / (ga + gb || 1))))).toFixed(1) + '%';
    }
  }

  // the roll call sheet: filled from the app's own list, so the count and who is IN can never disagree with it
  let rcT = 0;
  function rollcall(s) {
    if (X.rc && (!s.ride || s.solo || (s.sim && s.sim.phase !== 'rollcall' && screen() !== 'rollcall'))) X.rc = false;   // a practice run that has rolled out closes it
    const on = !s.solo && !!s.ride && (screen() === 'rollcall' || !!X.rc);
    if (on === el.rc.hidden) { el.rc.hidden = !on; root.classList.toggle('rc', on); }
    if (!on || Date.now() - rcT < 700) return; rcT = Date.now();
    try { V().renderRollcall && V().renderRollcall(); } catch (_) {}
    const rows = [...d.querySelectorAll('#rc-list .member')].map((r) => { const n = r.querySelector('.name'), b = r.querySelector('.badge'), sm = r.querySelector('.st small'); return { name: n && n.childNodes[0] ? n.childNodes[0].textContent.trim() : 'Rider', in: !!(b && b.classList.contains('in')), where: sm ? sm.textContent.trim() : '' }; });
    const key = rows.map((r) => r.name + (r.in ? '+' : '-') + r.where).join('|');
    if (key !== X.rcKey) { X.rcKey = key; el['rc-list'].innerHTML = ''; rows.sort((a, b) => a.in - b.in).forEach((r) => { const e = d.createElement('div'); e.className = 'sv-rc-row' + (r.in ? ' in' : ''); const u = d.createElement('u'), b = d.createElement('b'), i = d.createElement('i'); b.textContent = r.name; i.textContent = r.in ? 'HERE' : (r.where || 'not here'); e.append(u, b, i); el['rc-list'].appendChild(e); }); }
    const cnt = d.getElementById('rc-count'), sub = d.getElementById('rc-sub'), inN = rows.filter((r) => r.in).length;
    set(el['rc-count'], cnt && cnt.textContent ? cnt.textContent : inN + '/' + rows.length); set(el['rc-sub'], sub ? sub.textContent : '');
    el.rc.classList.toggle('all', rows.length > 0 && inN === rows.length);
    const me = s.user && s.user.id, mine = s.members && s.members.get(me), here = !!(s.responses && s.responses.has(me)) || !!(mine && mine.rsvp === 'checked_in') || rows.some((r) => r.in && r.name === name(me)),   // answered, checked in, or counted because you are at the meet spot
       call = d.getElementById('btn-rc-call');
    el['rc-here'].hidden = here; el['rc-call'].hidden = !!s.demo || !call || call.hidden; el['rc-ride'].hidden = !(s.sim && s.sim.phase === 'rollcall');
  }

  /* THE PACE BAR, across the top: how you are doing with the group, in one word and one colour.
       GOOD PACE (green)   in formation
       SLOW PACE (orange)  you have fallen behind: directions to the leader take over until you are back (js/app.js catchUp)
       CAUTION (yellow)    someone else is falling back, the leader's phone is quiet, or this phone has lost the group
                           (no contact: tap the bar for directions to the regroup point)
     Grey while riders are gathering or no one else is on the map yet; none on a solo ride. */
  function pace(s, me, list, others, mine, Z) {
    const lid = (() => { try { return V().leaderId(); } catch (_) { return null; } })(), base = (() => { try { return V().baseLeaderId(); } catch (_) { return lid; } })();
    const myM = mine && mine.m, meOut = !!(s.left || (myM && FAR[myM.status])), out = others.find((r) => r.m && FAR[r.m.status]), rg = w.Regroup && w.Regroup.lost ? w.Regroup : null;
    const lp = list.find((r) => r.id === lid), dl = lp && !lp.me ? Math.hypot((lp.p.lng - me.lng) * 111320 * Math.cos(me.lat * R), (lp.p.lat - me.lat) * 110540) : null;
    let k = null, t = '', sub = ''; X.paceGo = null; const gps = w.Accuracy && w.Accuracy.state ? w.Accuracy.state() : null;
    if (s.solo) { if (gps && /lost|approx|weak/.test(gps.level)) { k = 'caution'; t = 'CAUTION'; sub = gps.text; } }
    else if (Z && Z.phase === 'rollcall') { k = 'wait'; t = 'RIDERS ARRIVING'; sub = 'TAP RIDE TO ROLL OUT'; }
    else if (rg) { k = 'caution'; t = 'CAUTION'; sub = rg.point ? 'NO CONTACT · REGROUP AT ' + rg.point.label.toUpperCase() + ' · ' + fmt(rg.point.meters) : 'NO CONTACT WITH THE GROUP'; if (rg.point) X.paceGo = () => rg.go(); }
    else if (others.length && meOut && lid && lid !== (s.user && s.user.id)) { k = 'slow'; t = 'SLOW PACE'; sub = (s.target && s.target.kind === 'catchup' ? 'FOLLOW DIRECTIONS TO ' : 'CLOSE THE GAP TO ') + name(lid).toUpperCase() + (dl != null ? ' · ' + fmt(dl) : ''); }
    else if (gps && (gps.level === 'lost' || gps.level === 'approx')) { k = 'caution'; t = 'CAUTION'; sub = gps.text; }
    else if (!others.length) { k = 'wait'; t = 'WAITING FOR RIDERS'; }
    else if (out) { k = 'caution'; t = 'CAUTION'; sub = name(out.id).toUpperCase() + ' IS FALLING BACK'; }
    else if (lid && base && lid !== base) { k = 'caution'; t = 'CAUTION'; sub = name(base).toUpperCase() + '’S PHONE IS QUIET · ' + name(lid).toUpperCase() + ' LEADS'; }
    else if (gps && gps.level === 'weak') { k = 'caution'; t = 'CAUTION'; sub = gps.text; }
    else { k = 'good'; t = 'GOOD PACE'; sub = 'IN FORMATION · ' + (others.length + 1) + ' RIDERS'; }
    el.pace.hidden = !k; root.classList.toggle('paced', !!k); if (!k) return;
    el.pace.className = 'p-' + k; el.pace.classList.toggle('tap', !!X.paceGo); set(el['pace-t'], t); set(el['pace-s'], sub);
  }

  /* ---- on and off ---- */
  X.set = (on, quiet) => {
    build(); X.on = !!on; paint();
    if (X.on) { if (!X.raf) X.raf = requestAnimationFrame(frame); if (!quiet && !wants()) { try { V().toast && V().toast('SIMPLE VIEW is on. It shows while you ride.', 3000); } catch (_) {} } }
    else { root.hidden = true; d.body.classList.remove('sv-on'); root.classList.remove('tapped'); X.rc = false; mapDown(); }
  };
  function paint() { const b = d.getElementById('mn-simple'); if (b) { b.classList.toggle('on', X.on); b.setAttribute('aria-pressed', X.on ? 'true' : 'false'); } const c = d.getElementById('st-simple'); if (c) c.checked = pref();
    d.querySelectorAll('#st-sv-arrow button').forEach((x) => x.classList.toggle('on', x.dataset.a === arrow())); }
  function wire() {
    const b = d.getElementById('mn-simple'); if (b) b.onclick = () => { try { V().menu && V().menu(false); } catch (_) {} X.set(!X.on); };
    const c = d.getElementById('st-simple'); if (c) c.onchange = () => { localStorage.setItem(KEY, c.checked ? '1' : '0'); X.set(c.checked, true); };
    // PRACTICE IN SIMPLE VIEW (ride setup): the app's own practice run of the ride being set up (its meet spot, stops, end,
    // radius, and leader or follower), shown in this view. The view goes away again with the run unless the setting is on.
    const ps = d.getElementById('cr-sim-simple'); if (ps) ps.onclick = () => { const go = d.getElementById('cr-sim-go'); if (!go) return; X.simRun = true; X.set(true, true); go.click(); };
    d.querySelectorAll('#st-sv-arrow button').forEach((x) => (x.onclick = () => { try { localStorage.setItem(AKEY, x.dataset.a); } catch (_) {} paint(); }));
    paint(); if (pref()) X.set(true, true);
    // a new ride starts in it when the setting is on (FULL VIEW only lasts for the ride it was tapped in)
    let was = false; setInterval(() => { const s = S(), riding = !!((s.ride || s.solo) && s.startedAt); if (riding && !was && pref() && !X.on) X.set(true, true); was = riding;
      if (X.simRun && !s.sim && !riding) { X.simRun = false; if (!pref() && X.on) X.set(false); } }, 1500);
  }
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', wire); else wire();
  X.arrow = arrow; X.ASIZE = ASIZE;
  w.SimpleView = X;
})(window);
