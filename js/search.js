/* ===== VICINITI search: magnifying glass (top-left) → address directions, plus Gas / POI / Custom nearby =====
   Addresses come from the app's existing geocoder (Nav.search). Nearby places come from OpenStreetMap (Overpass).
   Picking a result starts directions: inside a ride it sets the ride's target; from the home map it starts Just Ride first,
   because turn-by-turn, voice prompts and rerouting only run during a ride. */
(function () {
  'use strict';
  const V = window.__V, U = window.UI2; if (!V || !U || window.Search) return;
  const S = V.S, dev = document.getElementById('device'); if (!dev) return;
  const $ = (q, r) => (r || document).querySelector(q), $$ = (q, r) => Array.from((r || document).querySelectorAll(q));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const tap = () => { try { V.fx('tap'); } catch (_) {} };
  const toast = (t, ms) => { try { V.toast(t, ms); } catch (_) {} };
  const fmt = (m) => { try { return V.fmtDist(m).toUpperCase(); } catch (_) { return Math.round(m) + ' M'; } };
  const D2R = Math.PI / 180;
  const dist = (a, b) => { const x = Math.sin((b.lat - a.lat) * D2R / 2) ** 2 + Math.cos(a.lat * D2R) * Math.cos(b.lat * D2R) * Math.sin((b.lng - a.lng) * D2R / 2) ** 2; return 12742000 * Math.asin(Math.min(1, Math.sqrt(x))); };
  const OVERPASS = 'https://overpass-api.de/api/interpreter';
  const KINDS = {
    fuel: { icon: '⛽', label: 'Gas', q: 'nwr[amenity=fuel]' },
    food: { icon: '🍔', label: 'Food', q: 'nwr[amenity~"^(restaurant|fast_food)$"]' },
    coffee: { icon: '☕', label: 'Coffee', q: 'nwr[amenity=cafe]' },
    market: { icon: '🛒', label: 'Markets', q: 'nwr[shop~"^(supermarket|convenience)$"]' },
    moto: { icon: '🏍️', label: 'Moto shops', q: 'nwr[shop~"^(motorcycle|motorcycle_repair)$"]' },
    rest: { icon: '🚻', label: 'Restrooms', q: 'nwr[amenity=toilets]' },
    view: { icon: '🏞️', label: 'Viewpoints', q: 'nwr[tourism=viewpoint]' }
  };
  const X = window.Search = { open: false, mode: 'addr', items: [], marks: [], sel: -1, busy: 0, poi: JSON.parse(localStorage.getItem('srPoi') || '["food","coffee","market","moto"]') };

  /* ---------- DOM ---------- */
  const SV = `viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'`;
  const I = {
    mag: `<svg ${SV}><circle cx='10.500' cy='10.500' r='6.500'/><path d='m20 20-4.800-4.800'/></svg>`,
    gas: `<svg ${SV}><path d='M4 20V6a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v14'/><path d='M3 20h12'/><path d='M6.500 8h5v3.500h-5z'/><path d='M14 10h1.500a1.500 1.500 0 0 1 1.500 1.500V16a1.500 1.500 0 0 0 3 0V8.500L17.500 6'/></svg>`,
    poi: `<svg ${SV}><path d='M12 21s-6.500-5.600-6.500-10.500a6.500 6.500 0 0 1 13 0C18.500 15.400 12 21 12 21z'/><circle cx='12' cy='10.500' r='2.300'/></svg>`,
    pen: `<svg ${SV}><path d='M4 20h4L19 9l-4-4L4 16z'/><path d='m13.500 6.500 4 4'/></svg>`
  };
  const btn = document.createElement('button'); btn.type = 'button'; btn.id = 'sr-btn'; btn.setAttribute('aria-label', 'Search'); btn.innerHTML = I.mag;
  const pan = document.createElement('div'); pan.id = 'sr-pan'; pan.hidden = true;
  pan.innerHTML = `<div class='sr-bar'>${I.mag}<input id='sr-q' type='search' enterkeyhint='search' autocomplete='off' autocorrect='off' spellcheck='false' aria-label='Search'><button type='button' id='sr-x' aria-label='Close search'>✕</button></div>
<div class='sr-chips'><button type='button' data-k='gas'>${I.gas}<span>GAS</span></button><button type='button' data-k='poi'>${I.poi}<span>POI</span></button><button type='button' data-k='custom'>${I.pen}<span>CUSTOM</span></button></div>
<div class='sr-kinds' id='sr-kinds' hidden>${Object.entries(KINDS).filter(([k]) => k !== 'fuel').map(([k, v]) => `<button type='button' data-kind='${k}'>${v.icon} ${v.label.toUpperCase()}</button>`).join('')}</div>
<div id='sr-res' role='list'></div>`;
  const nav = document.createElement('div'); nav.id = 'sr-nav'; nav.hidden = true;
  // turn banner: big and green, next turn on top, the turn after that underneath
  nav.innerHTML = `<div class='sr-now'><span class='sr-arrow' id='sr-arrow'>↑</span><div class='sr-nt'><b id='sr-dist'></b><strong id='sr-ins'></strong></div></div><div class='sr-then' id='sr-then'></div>`;
  // trip line above the sheet: time and distance left, and the way out
  const trip = document.createElement('div'); trip.id = 'sr-trip'; trip.hidden = true;
  trip.innerHTML = `<button type='button' id='sr-stop'><i>✕</i>STOP NAVIGATING</button><span id='sr-eta'></span>`;
  // route summary shown before anything starts
  const sum = document.createElement('div'); sum.id = 'sr-sum'; sum.hidden = true;
  sum.innerHTML = `<small>DIRECTIONS TO</small><b id='sm-name'></b><span id='sm-addr'></span><div class='sm-stats'><strong id='sm-time'>--</strong><em id='sm-dist'></em></div><span id='sm-via'></span><div class='sm-keys'><button type='button' id='sm-cancel'>CANCEL</button><button type='button' id='sm-start'>START</button></div>`;
  const credit = document.createElement('div'); credit.id = 'u2-credit'; credit.textContent = '© OpenStreetMap · OpenFreeMap';
  dev.append(btn, pan, nav, trip, sum, credit);
  const Q = $('#sr-q'), RES = $('#sr-res');
  const HINT = { addr: 'Search an address or place', gas: 'Gas stations near you', poi: 'Places near you', custom: 'What do you need nearby? (tacos, tire shop…)' };

  /* ---------- nearby places ---------- */
  const origin = () => (S.me && S.me.lat != null ? S.me : (() => { try { const c = S.map.map.getCenter(); return { lat: c.lat, lng: c.lng }; } catch (_) { return null; } })());
  async function overpass(body, o, r) {
    const q = `[out:json][timeout:20];(${body.map((b) => `${b}(around:${Math.round(r)},${o.lat.toFixed(5)},${o.lng.toFixed(5)});`).join('')});out center 80;`;
    const res = await fetch(OVERPASS, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
    if (!res.ok) throw new Error('places ' + res.status);
    return (await res.json()).elements || [];
  }
  function kindOf(t) {
    if (t.amenity === 'fuel') return 'fuel'; if (/^(restaurant|fast_food)$/.test(t.amenity || '')) return 'food'; if (t.amenity === 'cafe') return 'coffee';
    if (/^motorcycle/.test(t.shop || '')) return 'moto'; if (t.amenity === 'toilets') return 'rest'; if (t.tourism === 'viewpoint') return 'view'; if (t.shop) return 'market'; return null;
  }
  function toItems(els, o, fallbackIcon) {
    const seen = new Set(), out = [];
    for (const e of els) {
      const lat = e.lat ?? e.center?.lat, lng = e.lon ?? e.center?.lon; if (lat == null) continue;
      const t = e.tags || {}, k = kindOf(t), what = (t.cuisine || t.amenity || t.shop || t.tourism || t.leisure || '').replace(/[_;]/g, ' ');
      const name = t.name || t.brand || (k ? KINDS[k].label : what) || 'Place', key = name + '|' + lat.toFixed(3) + '|' + lng.toFixed(3); if (seen.has(key)) continue; seen.add(key);
      const street = [t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' ');
      out.push({ lat, lng, name, icon: k ? KINDS[k].icon : fallbackIcon, sub: [what && what !== name.toLowerCase() ? what.toUpperCase() : '', street].filter(Boolean).join(' · '), d: dist(o, { lat, lng }), kind: 'poi' });
    }
    return out.sort((a, b) => a.d - b.d).slice(0, 40);
  }
  async function nearby(body, emptyMsg, icon) {
    const o = origin(); if (!o) return msg('Waiting for GPS. Try again in a moment.');
    const run = ++X.busy; msg('Searching nearby…');
    try {
      let r = 8000, els = await overpass(body, o, r);
      if (!els.length) { r = 40000; if (run === X.busy) msg('Nothing close. Looking farther out…'); els = await overpass(body, o, r); }
      if (run !== X.busy) return;
      const items = toItems(els, o, icon);
      if (!items.length) { setItems([]); return msg(emptyMsg + ' within ' + fmt(r).toLowerCase() + '.'); }
      setItems(items); fitAll();
    } catch (e) { if (run === X.busy) msg(navigator.onLine === false ? 'You’re offline. Nearby search needs a connection.' : 'Couldn’t load nearby places. Check your signal and try again.'); }
  }
  async function address(q) {
    const run = ++X.busy; msg('Searching…');
    try {
      const res = await window.Nav.search(q, origin()); if (run !== X.busy) return;
      const o = origin();
      if (!res.length) { setItems([]); return msg('No places found. Try a street address, a city or a business name.'); }
      setItems(res.map((r) => ({ lat: r.lat, lng: r.lng, name: r.short, sub: r.name, icon: '📍', d: o ? dist(o, r) : null, kind: 'search' })));
    } catch (e) { if (run === X.busy) msg('Search needs a connection. Check your signal and try again.'); }
  }
  const words = (q) => q.toLowerCase().replace(/[^a-z0-9À-ɏ ]+/g, ' ').trim().split(/\s+/).filter(Boolean).slice(0, 4);
  function custom(q) {
    const w = words(q); if (!w.length) return msg('Type what you’re looking for, then press search.');
    const rx = w.join('[ _]'), stem = w.map((x) => (x.length > 4 ? x.replace(/s$/, '') : x)).join('[ _]');
    return nearby([`nwr[name~"${stem}",i]`, `nwr[~"^(amenity|shop|tourism|leisure|craft|cuisine|brand)$"~"${stem}",i]`], `No “${rx.replace(/\[ _\]/g, ' ')}” found`, '📍');
  }

  /* ---------- results + markers ---------- */
  const msg = (t) => { RES.innerHTML = `<div class='sr-msg'>${esc(t)}</div>`; };
  function clearMarks() { X.marks.splice(0).forEach((m) => { try { m.remove(); } catch (_) {} }); }
  function setItems(items) {
    X.items = items; X.sel = -1; clearMarks();
    RES.innerHTML = items.map((it, i) => `<div class='sr-row' role='listitem' data-i='${i}'><i>${it.icon}</i><span><b>${esc(it.name)}</b><small>${esc(it.sub || '')}</small></span><em>${it.d != null ? fmt(it.d) : ''}</em><button type='button' data-go='${i}' aria-label='Directions to ${esc(it.name)}'>GO</button></div>`).join('');
    const m = S.map && S.map.map; if (!m || typeof maplibregl === 'undefined') return;
    items.forEach((it, i) => {
      if (it.kind !== 'poi') return;
      const el = document.createElement('div'); el.className = 'poi sr-mk'; el.textContent = it.icon; el.title = it.name;
      el.onclick = (e) => { e.stopPropagation(); if (!X.open) show(true, true); select(i, true); };
      X.marks[i] = new maplibregl.Marker({ element: el }).setLngLat([it.lng, it.lat]).addTo(m);
    });
  }
  function fitAll() {
    const m = S.map && S.map.map, o = origin(); if (!m || !X.items.length || typeof maplibregl === 'undefined') return;
    try { const b = new maplibregl.LngLatBounds(); if (o) b.extend([o.lng, o.lat]); X.items.slice(0, 12).forEach((it) => b.extend([it.lng, it.lat])); S.camFree = true; m.fitBounds(b, { padding: { top: pan.offsetHeight + 40, bottom: 140, left: 50, right: 70 }, duration: 700, maxZoom: 15, pitch: 0, bearing: 0 }); } catch (_) {}
  }
  function select(i, scroll) {
    X.sel = i; $$('.sr-row', RES).forEach((r) => r.classList.toggle('on', +r.dataset.i === i));
    X.marks.forEach((m, k) => m && m.getElement().classList.toggle('on', k === i));
    const it = X.items[i]; if (!it) return;
    if (scroll) { const r = $(`.sr-row[data-i='${i}']`, RES); if (r) r.scrollIntoView({ block: 'nearest' }); }
    try { S.camFree = true; if (S.map.showBoth && S.me) S.map.showBoth(it.lat, it.lng, 90); else S.map.map.easeTo({ center: [it.lng, it.lat], zoom: 15, duration: 600 }); } catch (_) {}
  }

  /* ---------- directions ---------- */
  const inRide = () => !!(S.ride || S.solo);
  const until = (f, ms) => new Promise((res) => { const t0 = Date.now(), id = setInterval(() => { if (f() || Date.now() - t0 > ms) { clearInterval(id); res(!!f()); } }, 200); });
  /* Picking a place shows a summary first (time, distance, main road, route on the map). Nothing starts until START. */
  const clock = (sec) => new Date(Date.now() + sec * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const mins = (sec) => { const m = Math.max(1, Math.round(sec / 60)); return m < 60 ? m + ' MIN' : Math.floor(m / 60) + ' HR ' + (m % 60) + ' MIN'; };
  function restoreMapRoute() {
    try { const T = S.target; if (T && S.nav) { S.map.setRoute(S.nav.rt.geometry); S.map.setTarget(T.lat, T.lng, String(T.label || 'TARGET').toUpperCase().slice(0, 24)); } else { S.map.setTarget(null); S.map.setRoute((S.ride && S.ride.route_geojson && S.ride.route_geojson.geometry) || null); } } catch (_) {}
  }
  async function go(it) {
    tap(); show(false); clearMarks(); X.items = []; RES.innerHTML = ''; setMode('addr'); Q.value = '';
    X.pending = it; sum.hidden = false; document.body.classList.add('sr-sumon');
    $('#sm-name').textContent = it.name; $('#sm-addr').textContent = it.sub || ''; $('#sm-time').textContent = '…'; $('#sm-dist').textContent = 'FINDING THE ROUTE'; $('#sm-via').textContent = '';
    const o = origin(); if (!o) { $('#sm-time').textContent = '--'; $('#sm-dist').textContent = 'WAITING FOR GPS'; return; }
    let rt = null; try { rt = await window.Nav.route({ lat: o.lat, lng: o.lng }, it); } catch (_) {}
    if (!rt) { try { rt = window.Nav.direct(o, it); } catch (_) {} }
    if (X.pending !== it || !rt) return;
    $('#sm-time').textContent = mins(rt.duration); $('#sm-dist').textContent = fmt(rt.distance) + ' · ARRIVE ' + clock(rt.duration).toUpperCase();
    const main = (rt.steps || []).filter((x) => x.name).sort((a, b) => (b.dist || 0) - (a.dist || 0))[0];
    $('#sm-via').textContent = rt.direct ? 'No road route available. Showing a straight line.' : main ? 'Via ' + main.name : '';
    try {
      S.map.setRoute(rt.geometry); S.map.setTarget(it.lat, it.lng, String(it.name).toUpperCase().slice(0, 24));
      const b = new maplibregl.LngLatBounds(); rt.geometry.coordinates.forEach((c) => b.extend(c)); S.camFree = true;
      S.map.map.fitBounds(b, { padding: { top: sum.offsetHeight + 60, bottom: 150, left: 50, right: 70 }, duration: 800, maxZoom: 16, pitch: 0, bearing: 0 });
    } catch (_) {}
  }
  function closeSum(restore) { X.pending = null; sum.hidden = true; document.body.classList.remove('sr-sumon'); if (restore) { restoreMapRoute(); S.camFree = false; try { V.applyCam(true); } catch (_) {} } }
  $('#sm-cancel').onclick = () => { tap(); closeSum(true); };
  $('#sm-start').onclick = async () => {
    const it = X.pending; if (!it) return; tap(); closeSum(false);
    const t = { lat: it.lat, lng: it.lng, label: it.name, kind: it.kind === 'poi' ? 'poi' : 'search' };
    if (!inRide()) {
      // directions run inside a ride session, so start a solo one
      const jr = document.getElementById('btn-just-ride'); if (!jr) return toast('Start a ride to get directions');
      // Just Ride clears the position and waits for a fresh fix; keep the one the home map already had so the route starts at once
      const last = S.me && S.me.lat != null ? Object.assign({}, S.me, { speed: 0, t: Date.now() }) : null;
      jr.click();
      if (last && !(S.me && S.me.lat != null)) S.me = last; else toast('GETTING YOUR POSITION…', 2500);
      if (!(await until(() => S.me && S.me.lat != null && S.map, 20000))) return toast('No GPS fix yet. Open search and try again once you’re located.', 4000);
    }
    try { await V.setTarget(t, { share: true }); } catch (e) { console.warn('directions', e); return toast('Couldn’t start directions. Try again.'); }
    S.camFree = false; try { V.applyCam(true); } catch (_) {}
    tick();
  };
  function tick() {
    const T = S.target, on = !!T && inRide() && !document.body.classList.contains('rd-rc');
    nav.hidden = trip.hidden = !on; document.body.classList.toggle('sr-navon', on);
    if (!on) { document.documentElement.style.removeProperty('--nav-h'); return; }
    const N = S.navInfo, name = String(T.kind === 'leader' ? 'LEADER' : T.label || T.addr || 'DESTINATION').toUpperCase();
    let arrow = '↑', dist = '', ins = 'TO ' + name, then = 'Finding the route…', eta = '';
    if (N) {
      eta = (N.eta != null ? mins(N.eta) + ' · ' : '') + fmt(N.remaining) + (N.eta != null ? ' · ' + clock(N.eta).toUpperCase() : '');
      if (N.arrived) { arrow = '◎'; ins = 'ARRIVED'; then = name; }
      else if (N.step) {
        try { arrow = window.Nav.arrow(N.step); ins = String(window.Nav.instruction(N.step)); } catch (_) {}
        dist = N.toNext != null ? fmt(N.toNext) : '';
        // the turn after this one
        const steps = (S.nav && S.nav.rt && S.nav.rt.steps) || [], nx = steps[(S.nav ? S.nav.i : 0) + 1];
        if (nx && nx !== N.step) { let a2 = '', i2 = ''; try { a2 = window.Nav.arrow(nx); i2 = nx.type === 'arrive' ? 'ARRIVE AT ' + name : String(window.Nav.instruction(nx)); } catch (_) {} then = 'THEN ' + a2 + ' ' + i2; }
        else then = 'THEN ARRIVE AT ' + name;
      } else then = name;
    }
    $('#sr-arrow').textContent = arrow; $('#sr-dist').textContent = dist; $('#sr-dist').hidden = !dist; $('#sr-ins').textContent = ins; $('#sr-then').textContent = then; $('#sr-eta').textContent = eta; $('#sr-eta').hidden = !eta;
    document.documentElement.style.setProperty('--nav-h', nav.offsetHeight + 'px');
  }
  $('#sr-stop').onclick = () => { tap(); const c = document.getElementById('nav-clear'); if (c && !c.disabled) c.click(); else { try { V.setTarget(null); } catch (_) {} } tick(); toast('NAVIGATION STOPPED', 1500); };

  /* ---------- panel ---------- */
  function setMode(m) {
    X.mode = m; $$('.sr-chips button', pan).forEach((b) => b.classList.toggle('on', b.dataset.k === m));
    $('#sr-kinds').hidden = m !== 'poi'; Q.placeholder = HINT[m];
    $$('#sr-kinds button', pan).forEach((b) => b.classList.toggle('on', X.poi.includes(b.dataset.kind)));
  }
  function show(v, keep) {
    X.open = v; pan.hidden = !v; document.body.classList.toggle('sr-open', v);
    if (v) { setMode(X.mode); if (!keep && X.mode !== 'gas' && X.mode !== 'poi') setTimeout(() => Q.focus(), 60); } else Q.blur();
  }
  const runPoi = () => (X.poi.length ? nearby(X.poi.map((k) => KINDS[k].q), 'No places of those kinds', '📍') : (setItems([]), msg('Pick at least one kind of place above.')));
  btn.onclick = () => { tap(); show(true); };
  $('#sr-x').onclick = () => { tap(); if (Q.value || X.items.length || X.mode !== 'addr') { X.busy++; Q.value = ''; setItems([]); setMode('addr'); RES.innerHTML = ''; Q.focus(); } else show(false); };
  $$('.sr-chips button', pan).forEach((b) => (b.onclick = () => {
    tap(); const k = b.dataset.k;
    if (X.mode === k) { X.busy++; setMode('addr'); setItems([]); RES.innerHTML = ''; return; }
    setMode(k); setItems([]); RES.innerHTML = '';
    if (k === 'gas') { Q.blur(); nearby([KINDS.fuel.q], 'No gas stations', '⛽'); }
    else if (k === 'poi') { Q.blur(); runPoi(); }
    else { Q.value = ''; msg('Type what you’re looking for, then press search.'); Q.focus(); }
  }));
  $$('#sr-kinds button', pan).forEach((b) => (b.onclick = () => { tap(); const k = b.dataset.kind, i = X.poi.indexOf(k); if (i < 0) X.poi.push(k); else X.poi.splice(i, 1); localStorage.setItem('srPoi', JSON.stringify(X.poi)); setMode('poi'); runPoi(); }));
  Q.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') return show(false);
    if (e.key !== 'Enter') return; e.preventDefault(); const q = Q.value.trim(); if (!q) return; Q.blur();
    if (X.mode === 'custom') custom(q); else { if (X.mode !== 'addr') setMode('addr'); address(q); }
  });
  RES.addEventListener('click', (e) => {
    const g = e.target.closest('[data-go]'); if (g) return go(X.items[+g.dataset.go]);
    const r = e.target.closest('.sr-row'); if (!r) return; tap(); const i = +r.dataset.i, it = X.items[i];
    if (it.kind === 'poi') select(i); else go(it);   // an address has nothing to preview, so tapping it starts directions
  });
  // tapping the map behind the panel closes it but leaves the markers up
  document.addEventListener('pointerdown', (e) => { if (X.open && !pan.contains(e.target) && !e.target.closest('.sr-mk') && e.target !== btn) show(false, true); }, true);
  setInterval(tick, 1000);
  setMode('addr');
})();
