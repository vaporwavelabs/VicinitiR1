/* ===== RIDANZA map views and themes =====
   The map button (the top of the round buttons on the map):
     TAP          steps through the three main views: SATELLITE (the photo) → 3D (buildings, tilted follow) → SIMPLE
                  (a flat, plain map: no photo, no buildings)
     PRESS & HOLD opens a ring of buttons around it: the rider's 4 map themes (holo, night vision, white, daylight,
                  thermal…) and a gear for the full overlay options. The themes colour the roads and labels in every
                  view, the satellite photo included.
   Which 4 themes are in the ring is chosen in Settings (MAP THEMES · YOUR 4). Kept on the phone. */
(function () {
  'use strict';
  const V = window.__V, U = window.UI2; if (!V || !V.S || !U || window.MapView) return;
  const S = V.S, $ = (q, r) => (r || document).querySelector(q), $$ = (q, r) => Array.from((r || document).querySelectorAll(q));
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toast = (t, ms) => { try { V.toast(t, ms); } catch (_) {} };
  const tap = () => { try { V.fx('tap'); } catch (_) {} };
  const ls = { get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (_) { return d; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} } };

  const VIEWS = ['sat', '3d', 'simple'], VN = { sat: 'SATELLITE', '3d': '3D', simple: 'SIMPLE' }, VT = { sat: 'SAT', '3d': '3D', simple: '2D' };
  const DEF = ['clay', 'day', 'holo', 'nvg'];
  // a swatch for each theme (the ring and Settings), roughly the colours it paints the map
  const SW = { marina: ['#3f4048', '#ff4fc8', '#fff'], coast: ['#5fd4e8', '#f3dc6e', '#123'], clay: ['#ececec', '#9aa0a8', '#111'], day: ['#ffffff', '#ffb000', '#111'], holo: ['#2a0608', '#ff3b3b', '#fff'], nvg: ['#031a08', '#3bff6a', '#eafff0'],
    infra: ['#1a0600', '#ff7a1a', '#fff'], night: ['#1b120c', '#c98a4a', '#fff'], amber: ['#140c00', '#ffb000', '#ffe2a0'], std: ['#0d1f3d', '#4d8dff', '#fff'], cb: ['#0b1a33', '#ffb23c', '#fff'], mono: ['#d6d6d6', '#ffffff', '#111'] };
  const M = window.MapView = { view: VIEWS.includes(ls.get('mapView', '')) ? ls.get('mapView', '') : '3d' };
  if (!ls.get('mapView', '') && window.Layers && Layers.on && Layers.on.sat) M.view = 'sat';   // satellite already on from before: start there
  const all = () => (V.HUD_T || []).slice();
  const nm = (t) => (V.HUD_N && V.HUD_N[t]) || String(t).toUpperCase();

  /* ---------- your 4 themes ---------- */
  M.picks = () => {
    let p = null; try { p = JSON.parse(ls.get('hudPick', 'null')); } catch (_) {}
    const have = all(); p = Array.isArray(p) ? p.filter((t, i) => have.includes(t) && p.indexOf(t) === i).slice(0, 4) : [];
    return p.length ? p : DEF.filter((t) => have.includes(t));
  };
  M.setPicks = (p) => { ls.set('hudPick', JSON.stringify(p.slice(0, 4))); paintSettings(); };
  M.toggle = (t) => {
    const p = M.picks(), i = p.indexOf(t);
    if (i >= 0) { if (p.length <= 1) return toast('Keep at least one theme', 1600); p.splice(i, 1); }
    else { if (p.length >= 4) return toast('4 chosen. Tap one to take it away first.', 2200); p.push(t); }
    M.setPicks(p);
  };

  /* ---------- the three views ---------- */
  const BLD = ['buildings', 'buildings-edge'];
  function buildings() {
    const m = S.map && S.map.map; if (!m || !m.getLayer) return;
    if (M.view === 'sat' || (window.Layers && Layers.on && Layers.on.sat)) return;   // js/layers.js hides them under the photo and puts them back after
    const vis = M.view === 'simple' ? 'none' : 'visible';
    for (const id of BLD) try { if (m.getLayer(id) && m.getLayoutProperty(id, 'visibility') !== vis) m.setLayoutProperty(id, 'visibility', vis); } catch (_) {}
    if (M.view === 'simple') try { if (m.getLayer('buildings-3d') && m.getLayoutProperty('buildings-3d', 'visibility') !== 'none') m.setLayoutProperty('buildings-3d', 'visibility', 'none'); } catch (_) {}
  }
  M.apply = (v, announce, init) => {
    if (!VIEWS.includes(v)) v = '3d';
    M.view = v; ls.set('mapView', v);
    const L = window.Layers;
    try { if (L && L.on && !!L.on.sat !== (v === 'sat')) { if (L.set) L.set('sat', v === 'sat'); else { L.on.sat = v === 'sat'; L.draw && L.draw(); } } } catch (_) {}
    // the camera: 3D tilts and follows with the buildings up; SIMPLE looks straight down. Roll call and orbit keep theirs.
    if (!init && !U.rcOn && !U.orbit && (v === '3d' || v === 'simple')) {   // (not when the app starts: the camera is as the rider left it)
      S.cam = v === '3d' ? 'chase' : 'bird'; ls.set('cam', S.cam);
      S.camFree = false; S.camFocus = null;
      try { V.setFollowUI && V.setFollowUI(true); } catch (_) {}
      try { V.applyCam && V.applyCam(true); } catch (_) {}
    }
    buildings(); setTimeout(buildings, 400);
    paintBtn(); try { U.syncRail && U.syncRail(); } catch (_) {}
    document.body.dataset.mapview = v;
    if (announce) toast(VN[v] + ' VIEW' + (S.me ? '' : ' · WAITING FOR GPS'), 1300);
  };
  M.next = () => M.apply(VIEWS[(VIEWS.indexOf(M.view) + 1) % VIEWS.length], true);

  // the map button shows which view is on
  function paintBtn() {
    const b = $('#rl-ov'); if (!b) return;
    let tg = $('.mv-tag', b); if (!tg) { tg = document.createElement('small'); tg.className = 'mv-tag'; b.appendChild(tg); }
    tg.textContent = VT[M.view];
    b.setAttribute('aria-label', 'Map view: ' + VN[M.view] + '. Tap for the next view; press and hold for your map themes');
  }

  /* ---------- the ring around the map button ---------- */
  let ring = null;
  M.close = () => { if (!ring) return; ring.remove(); ring = null; document.removeEventListener('keydown', onKey, true); };
  const onKey = (e) => { if (e.key === 'Escape') M.close(); };
  M.ring = () => {
    M.close();
    const b = $('#rl-ov'); if (!b) return;
    const r = b.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, W = window.innerWidth, H = window.innerHeight;
    const items = M.picks().map((t) => ({ t, label: nm(t) })).concat([{ gear: true, label: 'MORE' }]);
    // spread on an arc facing the middle of the screen, so every button is on screen whichever corner the map button is in
    // a button on the right edge opens to the left, one on the top edge opens downward, one in a corner opens diagonally
    const hx = cx > W * 0.65 ? -1 : cx < W * 0.35 ? 1 : 0, hy = cy > H * 0.65 ? -1 : cy < H * 0.35 ? 1 : 0;
    const n = items.length, dir = hx || hy ? Math.atan2(hy, hx) : Math.atan2(H / 2 - cy, W / 2 - cx), span = hx && hy ? Math.PI * 0.55 : Math.PI * 0.72;
    const R = Math.max(104, ((n - 1) * 78) / span);   // far enough out that the buttons do not touch
    ring = document.createElement('div'); ring.id = 'mv-ring'; ring.setAttribute('role', 'menu'); ring.setAttribute('aria-label', 'Map themes');
    ring.innerHTML = `<div class='mv-bg'></div>` + items.map((it, i) => {
      const a = dir - span / 2 + (n > 1 ? (span * i) / (n - 1) : 0);
      let x = cx + R * Math.cos(a), y = cy + R * Math.sin(a); x = Math.max(40, Math.min(W - 40, x)); y = Math.max(40, Math.min(H - 40, y));
      if (it.gear) return `<button type='button' role='menuitem' class='mv-it mv-gear' data-more style='left:${x}px;top:${y}px;transition-delay:${i * 25}ms' aria-label='More map options'><b>⚙</b><small>MORE</small></button>`;
      const c = SW[it.t] || ['#333', '#999', '#fff'], on = S.hudTheme === it.t;
      return `<button type='button' role='menuitemradio' aria-checked='${on}' class='mv-it${on ? ' on' : ''}' data-th='${esc(it.t)}' style='left:${x}px;top:${y}px;--a:${c[0]};--b:${c[1]};--c:${c[2]};transition-delay:${i * 25}ms' aria-label='${esc(it.label)} theme'><b>${esc(it.label)}</b></button>`;
    }).join('') + `<div class='mv-hub' style='left:${cx}px;top:${cy}px'>${VN[M.view]}</div>`;
    const opened = Date.now(); document.body.appendChild(ring);
    requestAnimationFrame(() => ring && ring.classList.add('in'));
    ring.addEventListener('click', (e) => {
      const th = e.target.closest('[data-th]'), more = e.target.closest('[data-more]');
      if (th) { tap(); try { V.setHudTheme(th.dataset.th, true); } catch (_) {} M.close(); setTimeout(buildings, 400); return; }
      if (more) { tap(); M.close(); try { if (V.openOV) V.openOV(); } catch (_) {} try { U.look && U.look(); } catch (_) {} return; }
      if (Date.now() - opened > 450) M.close();   // a tap anywhere else puts it away (not the finger lifting off the hold)
    });
    document.addEventListener('keydown', onKey, true);
    const first = $('.mv-it', ring); if (first) try { first.focus({ preventScroll: true }); } catch (_) {}
  };

  /* ---------- Settings: MAP THEMES · YOUR 4 ---------- */
  function paintSettings() {
    const el = $('#st-themes'); if (!el) return;
    const p = M.picks();
    el.innerHTML = all().map((t) => { const c = SW[t] || ['#333', '#999', '#fff'], i = p.indexOf(t);
      return `<button type='button' class='mv-pick${i >= 0 ? ' on' : ''}' data-pick='${esc(t)}' aria-pressed='${i >= 0}' style='--a:${c[0]};--b:${c[1]};--c:${c[2]}'><i aria-hidden='true'></i><span>${esc(nm(t))}</span>${i >= 0 ? `<em>${i + 1}</em>` : ''}</button>`; }).join('');
  }
  document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('#st-themes [data-pick]'); if (!b) return; tap(); M.toggle(b.dataset.pick); });
  M.paintSettings = paintSettings;

  // the photo can also be switched in the overlay options (MORE): the button follows it
  function follow() {
    const sat = !!(window.Layers && Layers.on && Layers.on.sat);
    if (sat && M.view !== 'sat') { M.view = 'sat'; ls.set('mapView', 'sat'); paintBtn(); }
    else if (!sat && M.view === 'sat') { M.view = '3d'; ls.set('mapView', '3d'); paintBtn(); buildings(); }
  }
  M.follow = follow;
  // keep the view through map style changes (a theme change redraws the map)
  let hooked = null;
  setInterval(() => { const m = S.map && S.map.map; if (m && m !== hooked && m.on) { hooked = m; let t = 0; m.on('styledata', () => { clearTimeout(t); t = setTimeout(buildings, 250); }); M.apply(M.view, false, true); } follow(); paintBtn(); if ($('.screen.active[data-screen=settings]')) { const el = $('#st-themes'); if (el && !el.children.length) paintSettings(); } }, 1500);
  window.addEventListener('resize', () => M.close());
  paintBtn(); paintSettings(); setTimeout(paintSettings, 0);
})();
