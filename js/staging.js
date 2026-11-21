/* ===== VICINITI staging areas =====
   The host outlines where riders park and gather: one area for everyone, or one per team, shaded in the team's colour
   with its name on it. Riders see the areas on the map and get a line in the lobby: YOUR STAGING AREA, with GO.
     drawing   MARK STAGING AREAS (Create ride, and the lobby for the host) opens the map with a bar on top:
               pick who parks there (ALL RIDERS or a team), then draw round the area with a finger, or tap its corners
               and CLOSE SHAPE. MOVE MAP lets the map be dragged and pinched; UNDO takes the last one away.
     kept in   rides.staging (db/2026-11-21-staging.sql): [{ id, name, color, team, ring: [[lng, lat], …] }]
   Nothing here needs GPS; it works on the map wherever it is looking. */
(function () {
  'use strict';
  const V = window.__V; if (!V || !V.S || window.Staging) return;
  const S = V.S, $ = (q, r) => (r || document).querySelector(q), $$ = (q, r) => Array.from((r || document).querySelectorAll(q));
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toast = (t, ms) => { try { V.toast(t, ms); } catch (_) {} };
  const tap = () => { try { V.fx('tap'); } catch (_) {} };
  const ALL = '#b6d64a';
  const G = window.Staging = { draft: [], open: false, who: null, corners: [], taps: [], mode: 'draw', target: 'wizard' };
  const map = () => S.map && S.map.map;
  const clean = (a) => (Array.isArray(a) ? a : []).filter((x) => x && Array.isArray(x.ring) && x.ring.length >= 3).slice(0, 12).map((x) => ({ id: String(x.id || Math.random().toString(36).slice(2, 8)), name: String(x.name || 'Staging').slice(0, 40), color: /^#[0-9a-f]{6}$/i.test(x.color) ? x.color : ALL, team: x.team ? String(x.team).slice(0, 40) : null, ring: x.ring.slice(0, 80).map((p) => [+(+p[0]).toFixed(6), +(+p[1]).toFixed(6)]) }));
  const centre = (ring) => { const n = ring.length; return [ring.reduce((s, p) => s + p[0], 0) / n, ring.reduce((s, p) => s + p[1], 0) / n]; };
  G.centre = centre;

  /* ---------- who can park where: ALL RIDERS, or a team (the wizard's teams before the ride is saved, the ride's after) ---------- */
  function teams() {
    if (G.target === 'ride' && S.groups && S.groups.size) return [...S.groups.values()].map((g) => ({ name: g.name, color: g.color }));
    try { const t = V.crTeams ? V.crTeams() : []; return t.map((x, i) => ({ name: V.teamName ? V.teamName(x, i) : x.name || 'Team ' + (i + 1), color: x.color })); } catch (_) { return []; }
  }
  // what the map shows: the draft while drawing or in the wizard, else the ride's own
  const current = () => (G.open || (window.UI2 && UI2.screen === 'create') ? G.draft : clean(S.ride && S.ride.staging));
  G.current = current;

  /* ---------- on the map ---------- */
  let sig = '';
  function draw(force) {
    const m = map(); if (!m || !m.getStyle || !m.getLayer || !m.getLayer('bg')) return;
    const list = current(), s = JSON.stringify(list) + '|' + JSON.stringify(G.corners) + '|' + (m.getSource('stg') ? 1 : 0);
    if (s === sig && !force) return;
    try {
      if (!m.getSource('stg')) { m.addSource('stg', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
        const before = ['road-labels', 'place-labels', 'route-casing'].find((id) => m.getLayer(id));
        m.addLayer({ id: 'stg-fill', type: 'fill', source: 'stg', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.3 } }, before);
        m.addLayer({ id: 'stg-line', type: 'line', source: 'stg', filter: ['!=', ['get', 'open'], 1], paint: { 'line-color': ['get', 'color'], 'line-width': 3.5 } }, before);
        m.addLayer({ id: 'stg-open', type: 'line', source: 'stg', filter: ['==', ['get', 'open'], 1], paint: { 'line-color': ['get', 'color'], 'line-width': 3.5, 'line-dasharray': [1, 1.5] } }, before);   /* the shape being drawn */
        m.addLayer({ id: 'stg-dot', type: 'circle', source: 'stg', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 6, 'circle-color': '#ffffff', 'circle-stroke-color': ['get', 'color'], 'circle-stroke-width': 3 } });
        let font = ['Noto Sans Regular']; try { const f = m.getLayoutProperty('place-labels', 'text-font') || m.getLayoutProperty('road-labels', 'text-font'); if (f) font = f; } catch (_) {}
        m.addLayer({ id: 'stg-label', type: 'symbol', source: 'stg', filter: ['==', ['get', 'label'], 1], layout: { 'text-field': ['get', 'name'], 'text-font': font, 'text-size': 14, 'text-transform': 'uppercase', 'text-letter-spacing': 0.08, 'text-allow-overlap': true }, paint: { 'text-color': '#111111', 'text-halo-color': '#ffffff', 'text-halo-width': 2 } });
      }
      const f = [];
      for (const a of list) { f.push({ type: 'Feature', properties: { color: a.color, name: a.name }, geometry: { type: 'Polygon', coordinates: [a.ring.concat([a.ring[0]])] } }); f.push({ type: 'Feature', properties: { label: 1, name: a.name, color: a.color }, geometry: { type: 'Point', coordinates: centre(a.ring) } }); }
      if (G.corners.length) { const c = whoColor(); if (G.corners.length > 1) f.push({ type: 'Feature', properties: { color: c, open: 1 }, geometry: { type: 'LineString', coordinates: G.corners } }); G.corners.forEach((p) => f.push({ type: 'Feature', properties: { color: c }, geometry: { type: 'Point', coordinates: p } })); }
      m.getSource('stg').setData({ type: 'FeatureCollection', features: f }); sig = JSON.stringify(list) + '|' + JSON.stringify(G.corners) + '|1';
    } catch (e) { G.err = String(e && e.message || e); }
  }
  G.draw = draw;

  /* ---------- the drawing tool ---------- */
  const bar = document.createElement('div'); bar.id = 'stg-bar'; bar.hidden = true; bar.setAttribute('role', 'dialog'); bar.setAttribute('aria-label', 'Mark staging areas');
  const pad = document.createElement('div'); pad.id = 'stg-pad'; pad.hidden = true;
  document.body.append(pad, bar);
  const whoColor = () => { const t = teams().find((x) => x.name === G.who); return t ? t.color : ALL; };
  function paint() {
    const T = teams(), n = G.draft.length;
    bar.innerHTML = `<div class='stg-top'><b>STAGING AREAS</b><button type='button' id='stg-done'>DONE</button></div>
      <div class='stg-who' role='group' aria-label='Who parks here'><button type='button' data-who='' class='${!G.who ? 'on' : ''}' style='--tc:${ALL}'><i></i>ALL RIDERS</button>${T.map((t) => `<button type='button' data-who='${esc(t.name)}' class='${G.who === t.name ? 'on' : ''}' style='--tc:${esc(t.color)}'><i></i>${esc(t.name)}</button>`).join('')}</div>
      <div class='stg-tools'><button type='button' id='stg-mode' aria-pressed='${G.mode === 'move'}'>${G.mode === 'move' ? '✎ DRAW' : '✥ MOVE MAP'}</button><button type='button' id='stg-close' ${G.corners.length >= 3 ? '' : 'hidden'}>CLOSE SHAPE</button><button type='button' id='stg-undo' ${n || G.corners.length ? '' : 'disabled'}>UNDO</button></div>
      <small class='stg-hint'>${G.mode === 'move' ? 'Drag and pinch the map, then tap DRAW.' : G.corners.length ? G.corners.length + ' corner' + (G.corners.length > 1 ? 's' : '') + '. Tap more, then CLOSE SHAPE.' : 'Draw round the area with your finger, or tap its corners.'}</small>
      ${n ? `<div class='stg-list'>${G.draft.map((a, i) => `<span style='--tc:${esc(a.color)}'><i></i>${esc(a.name)}<button type='button' data-del='${i}' aria-label='Remove ${esc(a.name)}'>✕</button></span>`).join('')}</div>` : ''}`;
    pad.style.pointerEvents = G.mode === 'move' ? 'none' : 'auto';
  }
  function add(ring) {
    if (ring.length < 3) return;
    if (G.draft.length >= 12) return toast('12 areas at most', 1800);
    const base = G.who || 'Staging', same = G.draft.filter((a) => a.name.replace(/ \d+$/, '') === base).length;
    G.draft.push({ id: Math.random().toString(36).slice(2, 8), name: same ? base + ' ' + (same + 1) : base, color: whoColor(), team: G.who || null, ring: ring.map((p) => [+p[0].toFixed(6), +p[1].toFixed(6)]) });
    G.corners = []; tap(); paint(); draw(true);
  }
  // finger on the pad: a stroke is an outline, a tap is a corner
  let st = null;
  const ll = (e) => { const m = map(), r = m.getContainer().getBoundingClientRect(), p = m.unproject([e.clientX - r.left, e.clientY - r.top]); return [p.lng, p.lat]; };
  pad.addEventListener('pointerdown', (e) => { if (!map()) return; e.preventDefault(); try { pad.setPointerCapture(e.pointerId); } catch (_) {} st = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, len: 0, pts: [ll(e)] }; });
  pad.addEventListener('pointermove', (e) => { if (!st) return; const d = Math.hypot(e.clientX - st.lx, e.clientY - st.ly); if (d < 7) return; st.len += d; st.lx = e.clientX; st.ly = e.clientY; st.pts.push(ll(e)); if (st.pts.length > 2) { G.corners = st.pts.slice(-80); draw(true); } });   /* the stroke shows as it is drawn */
  const end = (e) => { if (!st) return; const s = st; st = null;
    if (s.len > 40 && s.pts.length >= 6) { let pts = s.pts; if (pts.length > 60) { const k = Math.ceil(pts.length / 60); pts = pts.filter((_, i) => i % k === 0); } G.taps = []; return add(pts); }
    if (s.len <= 40) { G.taps.push(s.pts[0]); tap(); }   // a tap: one more corner (a short scribble is ignored)
    G.corners = G.taps.slice(); paint(); draw(true); };
  pad.addEventListener('pointerup', end); pad.addEventListener('pointercancel', () => { st = null; });
  bar.addEventListener('click', (e) => {
    const w = e.target.closest('[data-who]'), d = e.target.closest('[data-del]');
    if (w) { tap(); G.who = w.dataset.who || null; paint(); draw(true); return; }
    if (d) { tap(); G.draft.splice(+d.dataset.del, 1); paint(); draw(true); return; }
    if (e.target.closest('#stg-mode')) { tap(); G.mode = G.mode === 'move' ? 'draw' : 'move'; paint(); return; }
    if (e.target.closest('#stg-close')) { const c = G.taps.slice(); G.taps = []; add(c); return; }
    if (e.target.closest('#stg-undo')) { tap(); if (G.taps.length) { G.taps.pop(); G.corners = G.taps.slice(); } else G.draft.pop(); paint(); draw(true); return; }
    if (e.target.closest('#stg-done')) { tap(); G.close(true); }
  });
  G.edit = (target) => {
    const m = map(); if (!m) return toast('The map is still loading', 1800);
    G.target = target || 'wizard'; if (G.target === 'ride') G.draft = clean(S.ride && S.ride.staging);
    G.open = true; G.corners = []; G.taps = []; G.mode = 'draw'; G.who = null; S.camFree = true;
    document.body.classList.add('stg-on'); bar.hidden = pad.hidden = false; paint(); draw(true);
    // look straight down at the meeting spot (or where the map is), close enough to see parking rows
    try { const c = G.target === 'ride' && S.ride && S.ride.meeting_lat != null ? [S.ride.meeting_lng, S.ride.meeting_lat] : G.meet || null; m.easeTo(Object.assign({ pitch: 0, bearing: 0, zoom: Math.max(m.getZoom(), 17), duration: 500 }, c ? { center: c } : {})); } catch (_) {}
  };
  G.close = async (save) => {
    G.open = false; G.corners = []; G.taps = []; bar.hidden = pad.hidden = true; document.body.classList.remove('stg-on'); S.camFree = false;
    summary(); draw(true);
    if (save && G.target === 'ride' && S.ride && V.sb && !S.demo) {
      const staging = clean(G.draft);
      try { const { error } = await V.sb.from('rides').update({ staging }).eq('id', S.ride.id); if (error) throw error; S.ride.staging = staging; toast('Staging areas saved', 1800); try { V.event && V.event('ride_updated', { text: 'Staging areas updated' }); } catch (_) {} }
      catch (e) { toast('Couldn’t save the staging areas. Try again.', 3000); }
      lobby(true);
    }
  };
  // Create ride: the areas go in with the ride (only when there are any, so a ride without them saves as before)
  G.fields = () => (G.draft.length ? { staging: clean(G.draft) } : {});
  G.reset = () => { G.draft = []; summary(); draw(true); };
  G.load = (a) => { G.draft = clean(a); summary(); draw(true); };
  function summary() { const b = $('#cr-staging span'); if (b) b.textContent = G.draft.length ? 'Staging areas: ' + G.draft.length + ' marked (tap to change)' : 'Mark staging areas (where to park)'; }

  /* ---------- the lobby: YOUR STAGING AREA (your team's, else the one for everyone), and the host's button ---------- */
  G.mine = () => { const list = clean(S.ride && S.ride.staging); if (!list.length) return null; const me = S.members && S.members.get(S.user && S.user.id), g = me && S.groups && S.groups.get(me.subgroup_id); return (g && list.find((a) => a.team === g.name)) || list.find((a) => !a.team) || null; };
  let lobSig = '';
  function lobby(force) {
    const my = $('#lb-mystage'), host = $('#lb-staging'); if (!my || !host || !S.ride) return;
    const a = G.mine(), isHost = S.ride.host_id === (S.user && S.user.id), s = JSON.stringify(a) + isHost + (S.ride.staging || []).length; if (s === lobSig && !force) return; lobSig = s;
    my.hidden = !a; if (a) { my.style.setProperty('--tc', a.color); my.innerHTML = `<i></i><span><small>YOUR STAGING AREA</small><b>${esc(a.name)}</b></span><em>GO ›</em>`; }
    host.hidden = !isHost || !!S.demo; host.textContent = (S.ride.staging || []).length ? 'STAGING AREAS (' + S.ride.staging.length + ')' : 'MARK STAGING AREAS';
  }
  document.addEventListener('click', (e) => {
    if (!e.target.closest) return;
    if (e.target.closest('#cr-staging')) { tap(); return G.edit('wizard'); }
    if (e.target.closest('#lb-staging')) { tap(); return G.edit('ride'); }
    if (e.target.closest('#lb-mystage')) { const a = G.mine(); if (!a) return; tap(); const c = centre(a.ring); try { V.navTo({ kind: 'poi', lat: c[1], lng: c[0], label: a.name + ' staging' }); } catch (_) {} }
  });
  let hooked = null;
  setInterval(() => { const m = map(); if (m && m !== hooked && m.on) { hooked = m; sig = ''; let t = 0; m.on('styledata', () => { clearTimeout(t); t = setTimeout(() => draw(true), 300); }); } draw(); lobby(); }, 1500);
  summary();
})();
