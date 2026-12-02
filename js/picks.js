/* RIDERS PICK: known motorcycle roads, rated by riders who have ridden them.
   - In the map search: a RIDERS PICK chip lists the picked roads around you (twisty, scenic), with their ratings, length
     and how far. A road opens to its ratings and notes, SHOW ON MAP, GO (directions to the nearer end) and RATE.
   - On every map (home, ride, SIMPLE VIEW) the picked roads around you are drawn in lime. Tapping one opens it.
   - RATE is only open on a road you have ridden: at the end of every ride (and every 10 minutes during one) the phone
     sends its own track to the server (check_ridden), which records each picked road the ride covered for 70% of its
     length or more. The track itself is not kept. A road you have not ridden says "Ride it with R1 to rate it".
   The roads come from OpenStreetMap (© OpenStreetMap contributors); ratings are R1 riders'.
   (db/r1/r1_07_riders_pick.sql) */
(function (w) {
  'use strict';
  const d = w.document, V = () => w.__V || {}, S = () => V().S || {};
  const LIME = '#b8ff2e', INK = '#24400a', R = Math.PI / 180;
  const P = { list: [], at: null, open: false, sel: null };
  const toast = (t, ms) => { try { V().toast(t, ms || 3500); } catch (_) {} };
  const tap = () => { try { V().fx('tap'); } catch (_) {} };
  const sb = () => V().sb;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (m) => { try { return V().fmtDist(m); } catch (_) { return Math.round(m) + ' m'; } };
  const m2 = (a, b) => Math.hypot((b[0] - a[0]) * Math.cos(a[1] * R), b[1] - a[1]) * 111195;

  /* ---------- the picks around you (kept on the phone for no signal) ---------- */
  try { const c = JSON.parse(localStorage.getItem('picksNear') || 'null'); if (c && Array.isArray(c.list)) { P.list = c.list; P.at = c.at; } } catch (_) {}
  P.load = async (force) => {
    const s = S(), c = sb(); if (!c || !s.user || s.demo) return P.list;
    const me = s.me && s.me.lat != null ? s.me : (() => { try { const x = s.map.map.getCenter(); return { lat: x.lat, lng: x.lng }; } catch (_) { return null; } })(); if (!me) return P.list;
    if (!force && P.at && P.at.t > Date.now() - 1800e3 && m2([P.at.lng, P.at.lat], [me.lng, me.lat]) < 20000) return P.list;
    try { const { data, error } = await c.rpc('picks_near', { p_lat: me.lat, p_lng: me.lng, p_km: 160 }); if (error) throw error;
      P.list = Array.isArray(data) ? data : []; P.at = { lat: me.lat, lng: me.lng, t: Date.now() };
      try { localStorage.setItem('picksNear', JSON.stringify({ at: P.at, list: P.list })); } catch (_) {} draw(true); } catch (e) { console.warn('picks', e && e.message); }
    return P.list;
  };
  const geo = () => ({ type: 'FeatureCollection', features: P.list.map((p) => ({ type: 'Feature', properties: { id: p.id, name: p.name }, geometry: { type: 'MultiLineString', coordinates: p.segs } })) });

  /* ---------- lime on the maps ---------- */
  function onMap(m, before) {
    if (!m || !m.getStyle || !m.style || !m.style._loaded) return;   // (the style itself, not every tile: a map with no signal still gets its lime roads)
    try {
      if (!m.getSource('picks')) {
        m.addSource('picks', { type: 'geojson', data: geo() });
        const b = before && m.getLayer(before) ? before : undefined;
        m.addLayer({ id: 'picks-case', type: 'line', source: 'picks', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': INK, 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 3.5, 14, 9, 18, 16], 'line-opacity': 0.7 } }, b);
        m.addLayer({ id: 'picks-line', type: 'line', source: 'picks', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': LIME, 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 2, 14, 5, 18, 10], 'line-opacity': 0.95 } }, b);
        m.on('click', 'picks-line', (e) => { const f = e.features && e.features[0]; if (f) { tap(); P.show(f.properties.id); } });
        m.__picksN = -1;
      }
      if (m.__picksN !== P.list.length || m.__picksV !== P.v) { m.__picksN = P.list.length; m.__picksV = P.v; m.getSource('picks').setData(geo()); }
    } catch (e) { /* a style being swapped: tried again shortly */ }
  }
  function draw(changed) {
    if (changed) P.v = (P.v || 0) + 1;
    const s = S(); onMap(s.map && s.map.map);
    if (w.SimpleView && SimpleView.map) onMap(SimpleView.map, 'glow');   // under the blue line
  }
  setInterval(() => { try { draw(false); if (S().user && !S().demo) P.load(false); } catch (_) {} }, 3000);

  /* ---------- the panel in the map search ---------- */
  let pane = null;
  function build() {
    const chips = d.querySelector('#sr-pan .sr-chips'); if (!chips || d.getElementById('sr-picks-chip')) return !!pane;
    const b = d.createElement('button'); b.type = 'button'; b.id = 'sr-picks-chip'; b.dataset.k = 'picks';
    b.innerHTML = "<svg viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M4 19c3-7 6 2 9-5s5-7 7-9'/><circle cx='4' cy='19' r='1.5'/><circle cx='20' cy='5' r='1.5'/></svg><span>PICKS</span>";
    chips.appendChild(b);
    pane = d.createElement('div'); pane.id = 'sr-picks'; pane.hidden = true; chips.parentNode.appendChild(pane);
    b.onclick = () => { tap(); P.open ? close() : open(); };
    // another chip, or typing: the picks step aside
    chips.addEventListener('click', (e) => { const c = e.target.closest('button'); if (c && c !== b && P.open) close(); }, true);
    const q = d.getElementById('sr-q'); if (q) q.addEventListener('input', () => { if (P.open) close(); });
    pane.addEventListener('click', onClick);
    return true;
  }
  function close() { P.open = false; P.sel = null; const b = d.getElementById('sr-picks-chip'); if (b) b.classList.remove('on'); if (pane) pane.hidden = true; const r = d.getElementById('sr-res'); if (r) r.hidden = false; }
  async function open() {
    if (!build()) return; P.open = true; P.sel = null;
    d.querySelectorAll('#sr-pan .sr-chips button').forEach((x) => x.classList.toggle('on', x.id === 'sr-picks-chip'));
    ['sr-res', 'sr-kinds', 'sr-layers'].forEach((id) => { const e = d.getElementById(id); if (e) e.hidden = true; });
    pane.hidden = false; pane.innerHTML = "<div class='pk-msg'>Finding picked roads near you…</div>"; await P.load(false); paint();
  }
  const stars = (n) => (n == null ? '' : '★'.repeat(Math.round(n)) + '☆'.repeat(5 - Math.round(n)));
  const kinds = (p) => (p.kinds || []).map((k) => (k === 'twisty' ? 'TWISTY' : k === 'scenic' ? 'SCENIC' : String(k).toUpperCase())).join(' · ');
  function paint() {
    if (!pane || !P.open) return;
    if (!P.list.length) { pane.innerHTML = "<div class='pk-msg'>No picked roads within 100 miles yet.</div>"; return; }
    if (P.sel) return paintOne(P.list.find((p) => p.id === P.sel));
    pane.innerHTML = "<div class='pk-head'><b>RIDERS PICK</b><small>Roads riders love, rated only by riders who have ridden them</small></div>" +
      P.list.map((p) => `<div class='pk-row' data-pk='${esc(p.id)}'><i></i><span><b>${esc(p.name)}</b><small>${esc(kinds(p))} · ${esc(fmt(p.length_m || 0))} LONG</small><small class='pk-rate'>${p.n ? `<em>${stars(p.stars)}</em> ${p.stars} (${p.n})` : 'NO RATINGS YET'}${p.rode ? " · <u>YOU'VE RIDDEN IT</u>" : ''}</small></span><em>${esc(fmt(p.m || 0))}</em></div>`).join('') +
      "<div class='sr-src'>Roads © OpenStreetMap contributors · ratings by R1 riders</div>";
  }
  function paintOne(p) {
    if (!p) { P.sel = null; return paint(); }
    const notes = (p.notes || []).map((x) => `<li><em>${stars(x.stars)}</em> ${esc(x.note)}</li>`).join('');
    pane.innerHTML = `<div class='pk-one'><button type='button' class='pk-back' data-back>‹ ALL PICKS</button><b class='pk-name'>${esc(p.name)}</b><small>${esc(p.region || '')} · ${esc(kinds(p))} · ${esc(fmt(p.length_m || 0))} long · ${esc(fmt(p.m || 0))} away</small>
      ${p.about ? `<p>${esc(p.about)}</p>` : ''}
      <div class='pk-scores'>${p.n ? `<span><b>${p.stars}</b><small>OVERALL</small></span><span><b>${p.scenery ?? '–'}</b><small>SCENERY</small></span><span><b>${p.twisties ?? '–'}</b><small>TWISTIES</small></span><span><b>${p.n}</b><small>${p.n === 1 ? 'RATING' : 'RATINGS'}</small></span>` : "<span class='pk-none'>No ratings yet. Ride it and be the first.</span>"}</div>
      ${notes ? `<ul class='pk-notes'>${notes}</ul>` : ''}
      <div class='pk-keys'><button type='button' data-map>SHOW ON MAP</button><button type='button' data-go class='pk-go'>GO</button></div>
      ${p.rode ? `<button type='button' class='pk-rate-btn' data-rate>${p.mine ? 'CHANGE YOUR RATING' : 'RATE THIS ROAD'}</button>` : "<div class='pk-locked'>Ride it with R1 to rate it: rating opens once your ride has covered most of the road.</div>"}
      <div id='pk-form' hidden></div></div>`;
  }
  function form(p) {
    const f = d.getElementById('pk-form'); if (!f) return; const m = p.mine || {};
    const row = (k, label, v) => `<div class='pk-stars' data-row='${k}'><small>${label}</small>${[1, 2, 3, 4, 5].map((i) => `<button type='button' data-star='${k}:${i}' class='${v >= i ? 'on' : ''}'>★</button>`).join('')}</div>`;
    f.innerHTML = row('stars', 'OVERALL', m.stars || 0) + row('scenery', 'SCENERY', m.scenery || 0) + row('twisties', 'TWISTIES', m.twisties || 0) +
      `<textarea id='pk-note' maxlength='280' placeholder='A tip for other riders (optional)'>${esc(m.note || '')}</textarea><button type='button' class='pk-save' data-save>SAVE RATING</button>`;
    f.hidden = false; f.dataset.v = JSON.stringify({ stars: m.stars || 0, scenery: m.scenery || 0, twisties: m.twisties || 0 });
  }
  async function save(p) {
    const f = d.getElementById('pk-form'), v = JSON.parse(f.dataset.v || '{}'), c = sb(), s = S(); if (!v.stars) return toast('Give it an overall rating first (1 to 5 stars).');
    const row = { pick_id: p.id, user_id: s.user.id, stars: v.stars, scenery: v.scenery || null, twisties: v.twisties || null, note: (d.getElementById('pk-note').value || '').trim().slice(0, 280) || null, updated_at: new Date().toISOString() };
    const { error } = await c.from('pick_ratings').upsert(row);
    if (error) return toast(/row-level|policy/i.test(error.message || '') ? 'Rating is only open once you have ridden this road with R1.' : 'Could not save your rating. Try again.', 4500);
    toast('Thanks. Your rating is in.', 2500); await P.load(true); P.sel = p.id; paint();
  }
  function ends(p) {   // the two ends of the road: the segment ends farthest apart
    const pts = []; (p.segs || []).forEach((s) => { if (s.length) { pts.push(s[0], s[s.length - 1]); } }); let best = [pts[0], pts[pts.length - 1]], bd = -1;
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) { const x = m2(pts[i], pts[j]); if (x > bd) { bd = x; best = [pts[i], pts[j]]; } }
    return best;
  }
  function fit(p) { const m = S().map && S().map.map; if (!m || !w.maplibregl) return; const b = new maplibregl.LngLatBounds(); (p.segs || []).forEach((s) => s.forEach((c) => b.extend(c))); try { S().camFree = true; m.fitBounds(b, { padding: { top: 120, bottom: 200, left: 50, right: 70 }, duration: 800, pitch: 0, bearing: 0 }); } catch (_) {} }
  async function go(p) {
    const s = S(), me = s.me && s.me.lat != null ? [s.me.lng, s.me.lat] : null, e = ends(p), to = me && e[1] && m2(me, e[1]) < m2(me, e[0]) ? e[1] : e[0];
    const t = { lat: to[1], lng: to[0], label: p.name.toUpperCase(), sub: 'RIDERS PICK · START OF THE ROAD', kind: 'search' };
    try { if (w.Search && Search.preview) Search.preview({ lat: t.lat, lng: t.lng, name: p.name, sub: 'Riders Pick · start of the road', t, o: {}, kicker: 'DIRECTIONS TO' }); else await V().setTarget(t, {}); } catch (err) { console.warn('pick go', err); }
  }
  function onClick(e) {
    const row = e.target.closest('[data-pk]'); if (row) { tap(); P.sel = row.dataset.pk; return paint(); }
    const p = P.list.find((x) => x.id === P.sel); if (!p) return;
    if (e.target.closest('[data-back]')) { tap(); P.sel = null; return paint(); }
    if (e.target.closest('[data-map]')) { tap(); try { if (w.Search && Search.show) Search.show(false, true); } catch (_) {} fit(p); return; }
    if (e.target.closest('[data-go]')) { tap(); return go(p); }
    if (e.target.closest('[data-rate]')) { tap(); return form(p); }
    const st = e.target.closest('[data-star]'); if (st) { tap(); const [k, i] = st.dataset.star.split(':'), f = d.getElementById('pk-form'), v = JSON.parse(f.dataset.v || '{}'); v[k] = +i; f.dataset.v = JSON.stringify(v); f.querySelectorAll(`[data-row='${k}'] button`).forEach((b, j) => b.classList.toggle('on', j < +i)); return; }
    if (e.target.closest('[data-save]')) { tap(); return save(p); }
  }
  // tapping a lime road on a map opens it in the search panel
  P.show = async (id) => { if (!(w.Search && Search.open)) { if (w.Search && Search.show) Search.show(true, true); else { const sr = d.getElementById('sr-btn'); if (sr) sr.click(); } } await new Promise((r) => setTimeout(r, 80)); if (!build()) return; if (!P.open) await open(); P.sel = id; paint(); };

  /* ---------- has this rider ridden a pick? ---------- */
  P.rode = async (track) => {
    const s = S(), c = sb(); if (!c || !s.user || s.demo || s.sim || !Array.isArray(track) || track.length < 20) return [];
    const k = Math.ceil(track.length / 5000), pts = []; for (let i = 0; i < track.length; i += k) { const p = track[i]; if (p && isFinite(p[0]) && isFinite(p[1])) pts.push([+(+p[0]).toFixed(6), +(+p[1]).toFixed(6), Math.round(p[2] || 0)]); }
    try { const { data, error } = await c.rpc('check_ridden', { p_track: pts }); if (error) throw error;
      const fresh = (data || []).filter((x) => x.new); if (fresh.length) { toast('You rode ' + fresh.map((x) => x.name).join(', ') + '. Rate it in RIDERS PICK (search).', 6000); P.load(true); }
      return data || []; } catch (e) { console.warn('check ridden', e && e.message); return []; }
  };
  setInterval(() => { const s = S(); if ((s.ride || s.solo) && s.startedAt && !s.demo && !s.sim && s.track && s.track.length >= 20) P.rode(s.track); }, 600e3);

  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', build); else setTimeout(build, 0);
  w.Picks = P;
})(window);
