/* ===== RIDANZA search: magnifying glass (top-left) → address directions, plus Gas / POI / Custom nearby =====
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
  /* Data sources, all open:
     - Places near you: OpenStreetMap through the Overpass API. The main server applies map edits within minutes; the
       others are public mirrors tried in turn if it is busy or down. Every result carries the date it was last edited.
     - Typed search: Photon (komoot's open-source OpenStreetMap geocoder), biased to your GPS position; if it fails the
       app falls back to the Nominatim search it already used. */
  const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
  const PHOTON = 'https://photon.komoot.io/api/';
  const KINDS = {
    fuel: { icon: '⛽', label: 'Gas', q: 'nwr[amenity=fuel]' },
    food: { icon: '🍔', label: 'Food', q: 'nwr[amenity~"^(restaurant|fast_food)$"]' },
    coffee: { icon: '☕', label: 'Coffee', q: 'nwr[amenity=cafe]' },
    market: { icon: '🛒', label: 'Markets', q: 'nwr[shop~"^(supermarket|convenience)$"]' },
    moto: { icon: '🏍️', label: 'Moto shops', q: 'nwr[shop~"^(motorcycle|motorcycle_repair)$"]' },
    rest: { icon: '🚻', label: 'Restrooms', q: 'nwr[amenity=toilets]' },
    view: { icon: '🏞️', label: 'Viewpoints', q: 'nwr[tourism=viewpoint]' },
    lodge: { icon: '🛏️', label: 'Lodging', q: 'nwr[tourism~"^(hotel|motel|guest_house|hostel)$"]' },
    park: { icon: '🅿️', label: 'Parking', q: 'nwr[amenity~"^(parking|motorcycle_parking)$"][access!~"^(private|no)$"]' },
    charge: { icon: '🔌', label: 'Charging', q: 'nwr[amenity=charging_station]' },
    med: { icon: '🏥', label: 'Hospital', q: 'nwr[amenity~"^(hospital|clinic)$"][emergency!=no]' },
    atm: { icon: '🏧', label: 'ATM', q: 'nwr[amenity~"^(atm|bank)$"]' }
  };
  const X = window.Search = { open: false, mode: 'addr', items: [], marks: [], sel: -1, busy: 0, poi: (() => { try { const v = JSON.parse(localStorage.getItem('srPoi') || 'null'); if (Array.isArray(v)) return v.filter((k) => typeof k === 'string'); } catch (_) {} return ['food', 'coffee', 'market', 'moto']; })() };

  /* ---------- DOM ---------- */
  const SV = `viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'`;
  const I = {
    mag: `<svg ${SV}><circle cx='10.500' cy='10.500' r='6.500'/><path d='m20 20-4.800-4.800'/></svg>`,
    gas: `<svg ${SV}><path d='M4 20V6a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v14'/><path d='M3 20h12'/><path d='M6.500 8h5v3.500h-5z'/><path d='M14 10h1.500a1.500 1.500 0 0 1 1.500 1.500V16a1.500 1.500 0 0 0 3 0V8.500L17.500 6'/></svg>`,
    poi: `<svg ${SV}><path d='M12 21s-6.500-5.600-6.500-10.500a6.500 6.500 0 0 1 13 0C18.500 15.400 12 21 12 21z'/><circle cx='12' cy='10.500' r='2.300'/></svg>`,
    pen: `<svg ${SV}><path d='M4 20h4L19 9l-4-4L4 16z'/><path d='m13.500 6.500 4 4'/></svg>`,
    lay: `<svg ${SV}><path d='m12 3 9 5-9 5-9-5z'/><path d='m3 13 9 5 9-5'/></svg>`
  };
  const btn = document.createElement('button'); btn.type = 'button'; btn.id = 'sr-btn'; btn.setAttribute('aria-label', 'Search'); btn.innerHTML = I.mag;
  const pan = document.createElement('div'); pan.id = 'sr-pan'; pan.hidden = true;
  pan.innerHTML = `<div class='sr-pickh' id='sr-pickh' hidden></div><div class='sr-bar'>${I.mag}<input id='sr-q' type='search' enterkeyhint='search' autocomplete='off' autocorrect='off' spellcheck='false' aria-label='Search'><button type='button' id='sr-x' aria-label='Close search'>✕</button></div>
<div class='sr-chips'><button type='button' data-k='gas'>${I.gas}<span>GAS</span></button><button type='button' data-k='poi'>${I.poi}<span>POI</span></button><button type='button' data-k='custom'>${I.pen}<span>CUSTOM</span></button><button type='button' data-k='layers'>${I.lay}<span>LAYERS</span></button></div>
<div class='sr-kinds' id='sr-kinds' hidden>${Object.entries(KINDS).filter(([k]) => k !== 'fuel').map(([k, v]) => `<button type='button' data-kind='${k}'>${v.icon} ${v.label.toUpperCase()}</button>`).join('')}</div>
<div id='sr-layers' hidden></div>
<div id='sr-res' role='list'></div>`;
  const nav = document.createElement('div'); nav.id = 'sr-nav'; nav.hidden = true;
  // turn banner: big and green, next turn on top, the turn after that underneath
  nav.innerHTML = `<button type='button' id='sr-stop' aria-label='Stop navigating'>✕</button><div class='sr-now'><span class='sr-arrow' id='sr-arrow'></span><div class='sr-nt'><b id='sr-dist'></b><strong id='sr-ins'><small id='sr-act'></small><span id='sr-name'></span></strong></div><div class='sr-sign' id='sr-sign' hidden></div></div><div class='sr-then' id='sr-then'></div>`;
  // (stop is the round ✕ in the banner's corner; time and distance left show in the sheet header: X.eta, read by js/ui2.js)
  // route summary shown before anything starts
  const sum = document.createElement('div'); sum.id = 'sr-sum'; sum.hidden = true;
  sum.innerHTML = `<small id='sm-kick'>DIRECTIONS TO</small><b id='sm-name'></b><span id='sm-addr'></span><div class='sm-stats'><strong id='sm-time'>--</strong><em id='sm-dist'></em></div><span id='sm-via'></span><div id='sm-ride' hidden></div><div id='sm-wx' hidden></div><div class='sm-keys'><button type='button' id='sm-cancel'>CANCEL</button><button type='button' id='sm-start'>START</button></div>`;
  // arrival: checkered flags over a finish line, for a few seconds (it never takes a tap away from the map or the buttons)
  const arr = document.createElement('div'); arr.id = 'arr-fx'; arr.hidden = true; arr.setAttribute('role', 'status');
  arr.innerHTML = `<div class='af-line'></div><div class='af-flags'><span class='af-flag l'><i></i></span><span class='af-flag r'><i></i></span></div><b>YOU HAVE ARRIVED<em>AT YOUR DESTINATION</em></b><small id='af-where'></small>`;
  dev.appendChild(arr);
  const credit = document.createElement('div'); credit.id = 'u2-credit'; credit.textContent = '© OpenStreetMap · OpenFreeMap';
  dev.append(btn, pan, nav, sum, credit);
  const Q = $('#sr-q'), RES = $('#sr-res');
  const HINT = { addr: 'Search an address or place', gas: 'Gas stations near you', poi: 'Places near you', custom: 'What do you need nearby? (tacos, tire shop…)', layers: 'Search an address or place' };

  /* ---------- nearby places ---------- */
  const origin = () => (S.me && S.me.lat != null ? S.me : (() => { try { const c = S.map.map.getCenter(); return { lat: c.lat, lng: c.lng }; } catch (_) { return null; } })());
  const tfetch = (url, opts, ms) => { const c = new AbortController(), t = setTimeout(() => c.abort(), ms); return fetch(url, Object.assign({}, opts, { signal: c.signal })).finally(() => clearTimeout(t)); };
  async function overpass(body, o, r, ms = 14000) {
    // "out meta" adds each place's last-edit date, which is shown so riders can judge how current it is
    const q = `[out:json][timeout:20];(${body.map((b) => `${b}(around:${Math.round(r)},${o.lat.toFixed(5)},${o.lng.toFixed(5)});`).join('')});out meta center 80;`;
    let err = null;
    for (const url of OVERPASS) {
      try {
        const res = await tfetch(url, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }, ms);
        if (!res.ok) throw new Error('places ' + res.status);      // busy (429/504) or down: try the next server rather than hammering this one
        const j = await res.json(); X.source = X.opHost = new URL(url).hostname; return j.elements || [];
      } catch (e) { err = e; }
    }
    throw err || new Error('places');
  }
  function kindOf(t) {
    if (t.amenity === 'fuel') return 'fuel'; if (/^(restaurant|fast_food)$/.test(t.amenity || '')) return 'food'; if (t.amenity === 'cafe') return 'coffee';
    if (/^motorcycle/.test(t.shop || '')) return 'moto'; if (t.amenity === 'toilets') return 'rest'; if (t.tourism === 'viewpoint') return 'view';
    if (/^(hotel|motel|guest_house|hostel)$/.test(t.tourism || '')) return 'lodge'; if (/parking$/.test(t.amenity || '')) return 'park'; if (t.amenity === 'charging_station') return 'charge';
    if (/^(hospital|clinic)$/.test(t.amenity || '')) return 'med'; if (/^(atm|bank)$/.test(t.amenity || '')) return 'atm'; if (t.shop) return 'market'; return null;
  }
  /* Open now? Reads the common forms of OpenStreetMap's opening_hours ("24/7", "Mo-Fr 06:00-22:00; Sa,Su 07:00-21:00",
     "Mo-Su 05:00-02:00", "Su off"). Anything fancier (seasons, sunrise, week numbers) returns null = unknown, never a guess. */
  const DAY = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
  function openNow(oh, now) {
    if (!oh) return null; const str = String(oh).trim(); if (/^24\/7$/.test(str)) return true;
    now = now || new Date(); const byDay = {};
    for (const rule of str.split(';').map((x) => x.trim()).filter(Boolean)) {
      const m = rule.match(/^((?:Mo|Tu|We|Th|Fr|Sa|Su|PH)(?:\s*[-,]\s*(?:Mo|Tu|We|Th|Fr|Sa|Su|PH))*)?\s*(.*)$/); if (!m || !m[2]) return null;
      let days = [];
      if (m[1]) { for (const part of m[1].split(',').map((x) => x.trim())) { const r = part.split('-').map((x) => x.trim()); if (r.includes('PH')) continue; const a = DAY.indexOf(r[0]), b = DAY.indexOf(r[r.length - 1]); if (a < 0 || b < 0) return null; for (let d = a; ; d = (d + 1) % 7) { days.push(d); if (d === b) break; } } }
      else days = [0, 1, 2, 3, 4, 5, 6];
      let ranges = [];
      if (!/^(off|closed)$/i.test(m[2])) { for (const tr of m[2].split(',').map((x) => x.trim())) { const t = tr.match(/^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})\+?$/); if (!t) return null; let a = +t[1] * 60 + +t[2], b = +t[3] * 60 + +t[4]; if (b <= a) b += 1440; ranges.push([a, b]); } }
      days.forEach((d) => (byDay[d] = ranges));              // a later rule replaces an earlier one for the same day
    }
    const d = now.getDay(), t = now.getHours() * 60 + now.getMinutes(), today = byDay[d], yest = byDay[(d + 6) % 7];
    return (today || []).some(([a, b]) => t >= a && t < b) || (yest || []).some(([a, b]) => t + 1440 >= a && t + 1440 < b);
  }
  X.openNow = openNow;
  const ago = (iso) => { const d = (Date.now() - new Date(iso).getTime()) / 86400000; if (!(d >= 0)) return ''; return d < 1 ? 'TODAY' : d < 45 ? Math.round(d) + ' D AGO' : d < 700 ? Math.round(d / 30.4) + ' MO AGO' : Math.round(d / 365) + ' YR AGO'; };
  const DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const dirTo = (a, b) => { const l1 = a.lat * D2R, l2 = b.lat * D2R, dn = (b.lng - a.lng) * D2R; return DIRS[Math.round(((Math.atan2(Math.sin(dn) * Math.cos(l2), Math.cos(l1) * Math.sin(l2) - Math.sin(l1) * Math.cos(l2) * Math.cos(dn)) / D2R + 360) % 360) / 45) % 8]; };
  // the same place mapped twice (its grounds and its building) or found by two sources: same name within 200 m is kept once
  const dupOf = (list, name, p) => { const n = name.toLowerCase(); return list.some((x) => x.name.toLowerCase() === n && dist(x, p) < 200); };
  function toItems(els, o, fallbackIcon) {
    const seen = new Set(), out = [];
    for (const e of els) {
      const lat = e.lat ?? e.center?.lat, lng = e.lon ?? e.center?.lon; if (lat == null) continue;
      const t = e.tags || {}; if (t.disused === 'yes' || t.abandoned === 'yes' || t['disused:amenity'] || t['abandoned:amenity']) continue;   // closed for good
      const k = kindOf(t), what = (t.cuisine || t.amenity || t.shop || t.tourism || t.leisure || '').replace(/[_;]/g, ' ');
      const name = t.name || t.brand || t.operator || (k ? KINDS[k].label : what) || 'Place', key = name + '|' + lat.toFixed(3) + '|' + lng.toFixed(3); if (seen.has(key) || (t.name && dupOf(out, name, { lat, lng }))) continue; seen.add(key);
      const street = [t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' ');
      const fuels = k === 'fuel' ? [Object.keys(t).some((x) => /^fuel:octane_(8|9[01])/.test(x) && t[x] === 'yes') && 'REGULAR', Object.keys(t).some((x) => /^fuel:octane_(9[1-9]|100)/.test(x) && t[x] === 'yes') && 'PREMIUM', t['fuel:diesel'] === 'yes' && 'DIESEL', t['fuel:e85'] === 'yes' && 'E85'].filter(Boolean).join(' · ') : '';
      const p = { lat, lng };
      out.push({ lat, lng, name, cat: k || null, icon: k ? KINDS[k].icon : fallbackIcon, sub: [what && what !== name.toLowerCase() ? what.toUpperCase() : '', street].filter(Boolean).join(' · '), d: dist(o, p), dir: dirTo(o, p), open: openNow(t.opening_hours), hours: t.opening_hours || '', fuels, updated: e.timestamp ? ago(e.timestamp) : '', kind: 'poi' });
    }
    return out.sort((a, b) => a.d - b.d).slice(0, 40);
  }
  /* Nearby places ask several open sources at once and list whatever answers first, merging as more arrives (the same
     way GAS does): Overpass (richest, but often busy or down), Nominatim (by kind of place, in a box around you) and Photon
     (by name). Before, the kinds other than gas waited on Overpass alone and riders often saw nothing. */
  async function nearby(body, emptyMsg, icon, extra) {
    const o = origin(); if (!o) return msg('Waiting for GPS. Try again in a moment.');
    const run = ++X.busy, live = () => run === X.busy, all = new Map(), srcs = new Set(), mode = X.mode; let shown = 0, errs = 0, far = false;
    msg('Searching nearby…');
    const show = (final) => {
      if (!live() || X.mode !== mode) return;
      let els = [...all.values()]; const near = els.filter((e) => dist(o, { lat: e.lat, lng: e.lon }) <= 25000); if (near.length) els = near;
      X.source = [...srcs].join(', ');
      const items = toItems(els, o, icon);
      if (items.length) { if (items.length !== shown || final) { setItems(items); if (!shown || final) fitAll(); shown = items.length; } }
      else if (final) { setItems([]); msg(errs && errs >= jobs.length ? (navigator.onLine === false ? 'You’re offline. Nearby search needs a connection.' : 'Couldn’t load nearby places. Check your signal and try again.') : emptyMsg + ' within ' + fmt(far ? 40000 : 25000).toLowerCase() + '.'); }
    };
    const add = (src) => (els) => { if (!live()) return; mergeAny(all, els || [], src); if (els && els.length) srcs.add(src === 'overpass' ? X.opHost || 'overpass' : SRCN[src] || src); show(false); };
    const miss = () => { errs++; };
    const jobs = [(async () => {
      let els = await overpass(body, o, 8000, 9000);
      if (!els.length && !all.size && live()) { far = true; msg('Nothing close. Looking farther out…'); els = await overpass(body, o, 40000, 12000); }
      return els;
    })().then(add('overpass'), miss)].concat((extra || []).map((f) => f(o, (src, els) => add(src)(els)).catch(miss)));
    await Promise.allSettled(jobs);
    show(true);
  }
  /* ---------- the other sources, as Overpass-shaped places so one list and one set of pins serves them all ---------- */
  const SRCN = { nominatim: 'nominatim.openstreetmap.org', photon: 'photon.komoot.io' };
  const anyEl = (type, id, lat, lon, tags, src) => ({ type: OSMT[type] || 'node', id: id || 0, lat: +lat, lon: +lon, tags, _src: src });
  const clean = (t) => { Object.keys(t).forEach((k) => (t[k] == null || t[k] === '') && delete t[k]); return t; };
  const nomEl = (r) => { const a = r.address || {}; return anyEl(r.osm_type, r.osm_id, r.lat, r.lon, clean(Object.assign({ [r.category || 'place']: r.type || 'yes', name: r.name || '', 'addr:street': a.road, 'addr:housenumber': a.house_number, 'addr:city': a.city || a.town || a.village || a.suburb || a.county, 'addr:state': a.state }, r.extratags || {})), 'nominatim'); };
  const phoEl = (f) => { const p = f.properties || {}, c = f.geometry.coordinates; return anyEl(p.osm_type, p.osm_id, c[1], c[0], clean({ [p.osm_key || 'place']: p.osm_value || 'yes', name: p.name || '', 'addr:street': p.street, 'addr:housenumber': p.housenumber, 'addr:city': p.city || p.town || p.village || p.district || p.county, 'addr:state': p.state }), 'photon'); };
  const box = (o, d) => [o.lng - d / Math.cos(o.lat * D2R), o.lat + d, o.lng + d / Math.cos(o.lat * D2R), o.lat - d].map((v) => v.toFixed(4)).join(',');
  // Nominatim in a box around you (about 11 km, then about 40 km when that finds few): p = { amenity: 'cafe' } or { q: 'tacos' }
  async function nomNear(p, o, d) {
    const res = await tfetch(NOMINATIM + 'search?' + new URLSearchParams(Object.assign({ format: 'jsonv2', limit: '40', extratags: '1', addressdetails: '1', viewbox: box(o, d), bounded: '1' }, p)), {}, 9000);
    if (!res.ok) throw new Error('nominatim ' + res.status);
    return (await res.json()).map(nomEl);
  }
  const nomWide = async (p, o) => { const a = await nomNear(p, o, 0.1); return a.length >= 5 ? a : a.concat(await nomNear(p, o, 0.35)); };
  // Photon by name, only inside a box around you (about 33 km); tags = ['shop:motorcycle', …] limits it to those kinds
  async function phoNear(q, o, tags, limit, deg) {
    const u = new URLSearchParams({ q, lat: o.lat.toFixed(5), lon: o.lng.toFixed(5), limit: String(limit || 15), lang: 'en', bbox: box(o, deg || 0.3) });
    (tags || []).forEach((t) => u.append('osm_tag', t));
    const res = await tfetch(PHOTON + '?' + u, {}, 8000);
    if (!res.ok) throw new Error('photon ' + res.status);
    return ((await res.json()).features || []).filter((f) => f.geometry && f.geometry.coordinates).map(phoEl);
  }
  // what each kind of place is called on Nominatim; kinds it does not know are looked up on Photon by common names
  const NOMK = { fuel: ['fuel'], food: ['restaurant', 'fast food'], coffee: ['cafe'], market: ['supermarket', 'convenience store'], rest: ['toilets'], lodge: ['hotel', 'motel'], park: ['parking', 'motorcycle parking'], charge: ['charging station'], med: ['hospital', 'clinic'], atm: ['atm', 'bank'] };
  const PHOK = { moto: [['motorcycle', 'moto', 'cycle', 'harley', 'honda', 'yamaha', 'kawasaki', 'suzuki', 'ducati', 'triumph', 'ktm', 'bmw', 'powersports'], ['shop:motorcycle', 'shop:motorcycle_repair']],
    view: [['vista', 'viewpoint', 'overlook', 'lookout', 'scenic', 'view', 'point'], ['tourism:viewpoint']] };
  // one job per kind; each hands over what it finds as it comes in (put), three Photon names at a time (it drops bursts)
  const only = (k, els) => els.filter((e) => kindOf(e.tags || {}) === k);
  const kindJobs = (kinds) => kinds.map((k) => (NOMK[k] ? async (o, put) => { let n = 0, bad = 0; for (const a of NOMK[k]) { try { const els = only(k, await nomWide({ amenity: a }, o)); n += els.length; put('nominatim', els); } catch (e) { bad++; } } if (bad === NOMK[k].length) throw new Error('nominatim'); return n; }
    : PHOK[k] ? async (o, put) => { const w = PHOK[k][0]; let bad = 0; for (let i = 0; i < w.length; i += 3) await Promise.all(w.slice(i, i + 3).map((x) => phoNear(x, o, PHOK[k][1]).then((els) => put('photon', only(k, els)), () => { bad++; }))); if (bad === w.length) throw new Error('photon'); } : null)).filter(Boolean);
  X.kindJobs = kindJobs;
  /* the map overlay NEARBY PLACES (js/app.js) asks here too: every source at once, the places within R metres of o,
     nearest first. It fails only when every source failed (then the overlay keeps what it had and tries again later). */
  X.near = async (kinds, o, R, part) => {
    const all = new Map(), body = kinds.filter((k) => KINDS[k]).map((k) => KINDS[k].q);
    const list = () => toItems([...all.values()], o, '📍').filter((it) => it.d <= R * 1.15);
    // part(items): what has come in so far, as each source answers (so the first places show in a second or two)
    const put = (src, els) => { mergeAny(all, els || [], src); if (part && els && els.length) try { part(list()); } catch (_) {} };
    const jobs = [overpass(body, o, Math.min(R, 40000), 9000).then((els) => put('overpass', els))].concat(kindJobs(kinds).map((f) => f(o, put)));
    const res = await Promise.allSettled(jobs);
    if (!all.size && !res.some((r) => r.status === 'fulfilled')) throw new Error('places: no source answered');
    return list();
  };

  /* ---------- GAS: search by station brand ----------
     The "every fuel station" query to Overpass is often slow or down for minutes at a time, and riders saw no gas at all.
     GAS now asks three sources at once and lists whatever comes back first, merging as more arrives:
       1. Photon, once for each of the country's common station brands (Shell, Chevron, Petron, Seaoil…), ~0.5 s each
       2. Nominatim, every fuel station in a box around the rider (with opening hours and fuel types when mapped)
       3. Overpass as before, when it answers (fuel grades, when the map entry was last checked)
     In a group ride the stations along the ride's route are found ahead of time (see "route prescan") and show at once. */
  const NOMINATIM = 'https://nominatim.openstreetmap.org/';
  const BRANDS = {
    PH: ['Petron', 'Shell', 'Caltex', 'Seaoil', 'Phoenix', 'Cleanfuel', 'Unioil', 'Jetti', 'Flying V', 'Total', 'PTT'],
    US: ['Shell', 'Chevron', 'Mobil', 'Exxon', 'Arco', '76', 'Valero', 'BP', 'Marathon', 'Speedway', 'Circle K', 'Costco', 'Sunoco', 'Citgo', 'Phillips 66', "Casey's"],
    MX: ['Pemex', 'Oxxo Gas', 'G500', 'Gulf', 'Hidrosina', 'BP', 'Shell', 'Mobil', 'TotalEnergies', 'Arco', 'Chevron', 'Repsol'],
    CA: ['Petro-Canada', 'Esso', 'Shell', 'Husky', 'Ultramar', 'Irving', 'Canadian Tire', 'Chevron', 'Pioneer', 'Co-op'],
    GB: ['Shell', 'BP', 'Esso', 'Texaco', 'Jet', 'Tesco', "Sainsbury's", 'Asda', 'Morrisons', 'Gulf'],
    AU: ['Ampol', 'BP', 'Shell', '7-Eleven', 'Caltex', 'United', 'Puma', 'Liberty', 'Metro', 'Coles Express'],
    DE: ['Aral', 'Shell', 'Esso', 'TotalEnergies', 'Jet', 'Avia', 'Star', 'Agip', 'HEM', 'Westfalen'],
    ES: ['Repsol', 'Cepsa', 'BP', 'Galp', 'Shell', 'Petronor', 'Ballenoil', 'Plenoil'],
    IN: ['Indian Oil', 'Bharat Petroleum', 'HP', 'Shell', 'Nayara', 'Jio-bp'],
    ID: ['Pertamina', 'Shell', 'BP', 'Vivo'],
    MY: ['Petronas', 'Shell', 'Petron', 'Caltex', 'BHPetrol'],
    TH: ['PTT', 'Bangchak', 'Shell', 'Esso', 'Caltex', 'PT'],
    JP: ['ENEOS', 'Idemitsu', 'Cosmo', 'Shell', 'Apollostation'],
    VN: ['Petrolimex', 'PV Oil', 'Mipec'],
    _: ['Shell', 'BP', 'TotalEnergies', 'Esso', 'Mobil', 'Chevron', 'Caltex', 'Texaco', 'Q8', 'Repsol', 'Eni', 'OMV', 'Lukoil', 'Petronas', 'Aral', 'Jet']
  };
  // the country a rider is in, from one reverse lookup per area (kept on the phone, so it is asked once)
  async function country(o) {
    const cell = Math.round(o.lat * 2) / 2 + ',' + Math.round(o.lng * 2) / 2, memo = (() => { try { return JSON.parse(localStorage.getItem('ccCell') || '{}'); } catch (_) { return {}; } })();
    if (memo[cell]) return memo[cell];
    try {
      const j = await (await tfetch('https://photon.komoot.io/reverse?lat=' + o.lat.toFixed(4) + '&lon=' + o.lng.toFixed(4) + '&limit=1', {}, 6000)).json();
      const cc = String((j.features && j.features[0] && j.features[0].properties.countrycode) || '').toUpperCase();
      if (cc) { memo[cell] = cc; try { localStorage.setItem('ccCell', JSON.stringify(memo)); } catch (_) {} }
      return cc;
    } catch (_) { return ''; }
  }
  // pin-point results look like Overpass elements, so one list builder (toItems) handles every source
  const OSMT = { N: 'node', W: 'way', R: 'relation', node: 'node', way: 'way', relation: 'relation' };
  const fuelEl = (type, id, lat, lon, tags, src) => ({ type: OSMT[type] || 'node', id: id || 0, lat: +lat, lon: +lon, tags: Object.assign({ amenity: 'fuel' }, tags), _src: src });
  async function photonBrand(b, o) {
    const res = await tfetch(PHOTON + '?' + new URLSearchParams({ q: b, lat: o.lat.toFixed(5), lon: o.lng.toFixed(5), limit: '15', osm_tag: 'amenity:fuel', location_bias_scale: '0.2', zoom: '14' }), {}, 8000);
    if (!res.ok) throw new Error('photon ' + res.status);
    return ((await res.json()).features || []).map((f) => { const p = f.properties || {}, c = f.geometry.coordinates;
      return fuelEl(p.osm_type, p.osm_id, c[1], c[0], { name: p.name || b, brand: b, 'addr:street': p.street, 'addr:housenumber': p.housenumber }, 'photon'); });
  }
  async function nominatimFuel(o, d) {
    const vb = [o.lng - d, o.lat + d, o.lng + d, o.lat - d].map((v) => v.toFixed(4)).join(',');
    const res = await tfetch(NOMINATIM + 'search?' + new URLSearchParams({ amenity: 'fuel', format: 'jsonv2', limit: '40', extratags: '1', addressdetails: '1', viewbox: vb, bounded: '1' }), {}, 9000);
    if (!res.ok) throw new Error('nominatim ' + res.status);
    return (await res.json()).map((r) => { const a = r.address || {}, x = r.extratags || {};
      return fuelEl(r.osm_type, r.osm_id, r.lat, r.lon, Object.assign({ name: r.name || x.brand || '', 'addr:street': a.road, 'addr:housenumber': a.house_number }, x), 'nominatim'); });
  }
  // one map of stations: the same station from two sources is kept once, with the richer details on top
  const RANK = { overpass: 3, nominatim: 2, route: 2, photon: 1 };
  function mergeAny(into, els, src, keep) {
    for (const e of els) {
      const lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon; if (lat == null || isNaN(lat)) continue;
      const t = e.tags || {}; if (keep && !keep(t)) continue;
      const k = e.type && e.id ? e.type[0] + e.id : 'p' + (+lat).toFixed(4) + ',' + (+lon).toFixed(4), s = e._src || src;
      const was = into.get(k);
      if (!was) into.set(k, Object.assign({}, e, { lat, lon, _src: s, tags: Object.assign({}, t) }));
      else { const hi = (RANK[s] || 0) >= (RANK[was._src] || 0); Object.assign(was, hi ? { lat, lon, _src: s, timestamp: e.timestamp || was.timestamp } : {}); was.tags = hi ? Object.assign({}, was.tags, t) : Object.assign({}, t, was.tags); }
    }
  }
  const mergeFuel = (into, els, src) => mergeAny(into, els, src, (t) => !t.amenity || t.amenity === 'fuel');
  // results kept for 5 minutes per area (~1 km), so tapping GAS again does not ask the free services all over again
  const GC = new Map(); X.gasCache = GC;
  async function gas() {
    const o = origin(); if (!o) return msg('Waiting for GPS. Try again in a moment.');
    const run = ++X.busy, all = new Map(); let shown = 0, fitted = false, done = 0, srcs = new Set(), errs = 0;
    const cell = o.lat.toFixed(2) + ',' + o.lng.toFixed(2), hit = GC.get(cell);
    const R = 25000;   // listed when within 25 km; past that only if nothing closer turns up
    const live = () => run === X.busy && X.mode === 'gas';
    const show = (final) => {
      if (!live()) return;
      let els = [...all.values()]; const near = els.filter((e) => dist(o, { lat: e.lat, lng: e.lon }) <= R); if (near.length || !final) els = near;
      X.source = [...srcs].join(', ');
      const items = toItems(els, o, '⛽');
      if (items.length) { if (items.length !== shown || final) { setItems(items); shown = items.length; if (!fitted || final) { fitAll(); fitted = true; } } }
      else if (final) { setItems([]); msg(errs >= 3 && !navigator.onLine ? 'You’re offline. Gas search needs a connection.' : errs >= 3 ? 'Couldn’t reach the map services. Check your signal and try again.' : 'No gas stations found nearby.'); }
    };
    // stations already found along today's ride route: listed straight away, with or without signal
    const pre = routeGas(); if (pre.length) { mergeFuel(all, pre, 'route'); srcs.add('ride route'); show(false); }
    if (hit && Date.now() - hit.at < 300000) { mergeFuel(all, hit.els, 'cache'); hit.src.forEach((x) => srcs.add(x)); return show(true); }
    if (!all.size) msg('Finding gas stations…');
    if (navigator.onLine === false) return show(true);
    const add = (src) => (els) => { if (!live()) return; mergeFuel(all, els, src); if (els.length) srcs.add(src === 'overpass' ? X.source || 'overpass' : src === 'photon' ? 'photon.komoot.io' : 'nominatim.openstreetmap.org'); show(false); };
    const miss = () => { errs++; };
    const jobs = [
      nominatimFuel(o, 0.1).then((els) => (els.length >= 5 ? els : nominatimFuel(o, 0.35))).then(add('nominatim'), miss),
      overpass([KINDS.fuel.q], o, 8000, 9000).then(add('overpass'), miss),
      (async () => {
        const cc = await country(o), list = (BRANDS[cc] || BRANDS._).slice(0, 10);
        // the 10 most common brands, three at a time (the service drops bursts), a dropped one retried once
        const one = (b) => photonBrand(b, o).catch(() => new Promise((ok) => setTimeout(ok, 700)).then(() => photonBrand(b, o)));
        for (let i = 0; i < list.length && live(); i += 3) await Promise.all(list.slice(i, i + 3).map((b) => one(b).then(add('photon'), () => {})));
      })().catch(miss)
    ];
    for (const j of jobs) j.finally(() => { done++; });
    await Promise.allSettled(jobs);
    if (all.size && errs < 2) GC.set(cell, { at: Date.now(), els: [...all.values()], src: [...srcs] });
    show(true);
  }
  X.gas = gas; X.brands = BRANDS;

  /* ---------- route prescan: gas along the group ride's route, found before anyone needs it ----------
     When a group ride has a route (meet spot, stops, end), the stations along it are looked up once in the background
     (Nominatim, one request a second as its rules ask) and kept on the phone for 12 hours, so GAS lists them at once,
     even with no signal on the road. The road shape comes from the router when it answers, else straight lines. */
  const RG = { key: null, busy: false, els: [], at: 0 };
  const routePts = (r) => {
    const pts = []; const p = (lat, lng) => { if (lat != null && lng != null && !isNaN(lat) && !isNaN(lng)) pts.push({ lat: +lat, lng: +lng }); };
    p(r.meeting_lat, r.meeting_lng); (r.route_stops || []).forEach((s) => p(s.lat, s.lng)); p(r.end_lat, r.end_lng);
    const d = r.route_geojson && r.route_geojson.properties && r.route_geojson.properties.dest; if (d) p(d.lat, d.lng);
    return pts;
  };
  const routeKey = (r) => r.id + ':' + routePts(r).map((q) => q.lat.toFixed(3) + ',' + q.lng.toFixed(3)).join(';');
  function routeGas() {
    const r = S.ride; if (!r || S.solo) return [];
    if (RG.key !== routeKey(r)) { try { const c = JSON.parse(localStorage.getItem('gasRoute:' + r.id) || 'null'); if (c && c.key === routeKey(r) && Date.now() - c.at < 12 * 3600e3) Object.assign(RG, { key: c.key, els: c.els, at: c.at }); } catch (_) {} }
    return RG.key === routeKey(r) ? RG.els : [];
  }
  // points every ~8 km along a line (at most 14, spread evenly over long routes)
  function samples(line) {
    let total = 0; const seg = []; for (let i = 1; i < line.length; i++) { const d = dist(line[i - 1], line[i]); seg.push(d); total += d; }
    if (!seg.length) return line.slice(0, 1);
    const n = Math.min(14, Math.max(2, Math.ceil(total / 8000) + 1)), step = total / (n - 1), out = [];
    for (let k = 0, i = 0, run = 0; k < n; k++) {
      const want = k * step; while (i < seg.length - 1 && run + seg[i] < want) { run += seg[i]; i++; }
      const f = seg[i] ? Math.min(1, (want - run) / seg[i]) : 0, a = line[i], b = line[i + 1] || a;
      out.push({ lat: a.lat + (b.lat - a.lat) * f, lng: a.lng + (b.lng - a.lng) * f });
    }
    return out;
  }
  async function roadLine(pts) {
    if (pts.length < 2) return pts;
    try {
      const u = 'https://router.project-osrm.org/route/v1/driving/' + pts.slice(0, 20).map((q) => q.lng.toFixed(5) + ',' + q.lat.toFixed(5)).join(';') + '?overview=simplified&geometries=geojson';
      const j = await (await tfetch(u, {}, 8000)).json(); const c = j.routes && j.routes[0] && j.routes[0].geometry.coordinates;
      if (c && c.length > 1) return c.map(([lng, lat]) => ({ lat, lng }));
    } catch (_) {}
    return pts;
  }
  async function prescan() {
    const r = S.ride; if (!r || S.solo || RG.busy || !navigator.onLine) return;
    const key = routeKey(r); if (RG.key === key || routeGas().length) return;
    const pts = routePts(r); if (!pts.length) return;
    RG.busy = true;
    try {
      const line = await roadLine(pts), at = samples(line), got = new Map();
      for (let i = 0; i < at.length; i++) {
        if (!S.ride || S.ride.id !== r.id) return;
        try { mergeFuel(got, await nominatimFuel(at[i], 0.06), 'route'); } catch (_) {}
        await new Promise((ok) => setTimeout(ok, 1100));   // Nominatim asks for at most one request a second
      }
      const els = [...got.values()].map((e) => ({ type: e.type, id: e.id, lat: e.lat, lon: e.lon, tags: e.tags, _src: 'route' }));
      Object.assign(RG, { key, els, at: Date.now() });
      try { localStorage.setItem('gasRoute:' + r.id, JSON.stringify({ key, at: RG.at, els })); } catch (_) {}
      X.routeGas = els.length;
    } finally { RG.busy = false; }
  }
  X.prescan = prescan; X.routeGas = 0; X._rg = RG;
  setInterval(() => { try { if (S.ride && !S.solo && !S.demo) prescan(); } catch (_) {} }, 15000);

  /* ---------- typed search: by name, or by any word in it ----------
     "elementary" or "school" lists Veterans Elementary School: a word counts wherever it is in the name, and part of a
     word works too ("elem"). Asked at once, and listed as they answer:
       - Photon near you (only inside a box around you, so a local school is not crowded out by famous places far away)
       - Photon everywhere, biased to you (cities, far addresses)
       - on SEARCH (not while typing): Nominatim near you, which also understands kinds ("school", "pharmacy"), and
         Overpass, every place nearby whose name contains all the words, even mid-word.
     Places with every word in their name come first, then ones whose kind or street has them; nearest first in each. */
  async function photonAll(q, o) {
    const res = await tfetch(PHOTON + '?limit=8&lang=en&q=' + encodeURIComponent(q) + (o ? `&lat=${o.lat.toFixed(5)}&lon=${o.lng.toFixed(5)}&zoom=12&location_bias_scale=0.5` : ''), {}, 8000);
    if (!res.ok) throw new Error('search ' + res.status);
    return ((await res.json()).features || []).filter((f) => f.geometry && f.geometry.coordinates).map(phoEl);
  }
  const ROADS = /^(motorway|trunk|primary|secondary|tertiary|residential|service|unclassified|living_street|track|path|footway|cycleway|pedestrian|steps|road)(_link)?$/;
  const KEYS = /^(amenity|shop|tourism|leisure|highway|place|office|craft|historic|natural|railway|aeroway|healthcare|sport|club|boundary|landuse|building)$/;
  function ranked(els, o, w, local) {
    const out = [], seen = new Set();
    for (const e of els) {
      const t = e.tags || {}, street = [t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' ');
      const name = t.name || street || t['addr:city'] || 'Place', key = name.toLowerCase() + '|' + (+e.lat).toFixed(3) + '|' + (+e.lon).toFixed(3);
      if (seen.has(key) || dupOf(out, name, { lat: +e.lat, lng: +e.lon })) continue; seen.add(key);
      const [tk, tv] = Object.entries(t).find(([a]) => KEYS.test(a)) || [], k = kindOf(t), p = { lat: +e.lat, lng: +e.lon }, nm = name.toLowerCase();
      const what = t.protect_title || (tk === 'boundary' && t.protection_title) || (tv && tk !== 'place' && tk !== 'building' && !/^(yes|house|unclassified)$/.test(tv) ? (tk === 'boundary' && tv === 'protected_area' ? (/forest/i.test(name) ? 'national forest' : 'protected area') : tv).replace(/_/g, ' ') : '');
      const area = tk === 'boundary' || (tk === 'leisure' && /^(park|nature_reserve|recreation_ground)$/.test(tv || '')) || (tk === 'landuse' && tv === 'forest');
      const road = tk === 'highway' && ROADS.test(tv || ''), d = o ? dist(o, p) : null, hay = nm + ' ' + what + ' ' + street.toLowerCase();
      // near you first: in a search not tied to a place, how far away weighs in all the way out to 100 miles
      const tier = (e._exact ? -1 : 0) + (w.length && w.every((x) => nm.includes(x)) ? 0 : w.length && w.every((x) => hay.includes(x)) ? 1 : 2);
      const score = tier + (road && !e._ref ? 0.5 : 0) + (e._ref ? -0.5 : 0)
        + (local ? (d != null ? Math.min(2.5, d / 64000) : 1) : (d != null && d > 80000 ? 1.5 : 0));
      out.push({ exact: !!e._exact, lat: p.lat, lng: p.lng, name, cat: k || (area || tv === 'park' || tv === 'nature_reserve' ? 'greenpark' : tv === 'viewpoint' ? 'view' : tv) || null, icon: k ? KINDS[k].icon : tv === 'fuel' ? '⛽' : area ? '🌲' : e._ref ? '🛣️' : '📍', d, dir: o ? dirTo(o, p) : '', score, tier, kind: 'search',
        sub: [what && !road && what !== nm ? what.toUpperCase() : '', [t.name ? street : '', t['addr:city'], t['addr:state']].filter(Boolean).join(', ')].filter(Boolean).join(' · '), open: openNow(t.opening_hours), hours: t.opening_hours || '' });
    }
    // with places near you in the list, same-named ones on the far side of the world only get in the way
    // not tied to a place: the first 15 within 100 miles of you. Tied to one (a ZIP, a state, a county, a city): wherever it is.
    if (local && o) { const near15 = out.filter((x) => x.d == null || x.d <= LOCAL_M).sort((a, b) => a.score - b.score || (a.d ?? 0) - (b.d ?? 0)).slice(0, 15);
      const best = (l) => Math.min(...l.map((x) => x.tier), 9);
      if ((near15.length && best(near15) <= best(out)) || !out.length) return near15;   // (a far place that matches every word beats a near one that matches some: it is what was asked for)
      const far = out.sort((a, b) => a.score - b.score || (a.d ?? 0) - (b.d ?? 0)).slice(0, 15); far.far = true; return far; }   // nothing within 100 miles: the best matches farther away, said so
    const near = out.filter((x) => x.d != null && x.d < 80000).length >= 3;
    return out.filter((x) => !near || x.d == null || x.d < 500000).sort((a, b) => a.score - b.score || (a.d ?? 0) - (b.d ?? 0)).slice(0, 30);
  }
  /* COORDINATES typed or pasted into search go straight to that point:
       32.6401, -116.9716     32.6401 -116.9716     -116.9716, 32.6401 (longitude first, when the first number cannot be a latitude)
       32.6401 N 116.9716 W   32°38'24.4"N 116°58'17.8"W   geo:32.6401,-116.9716   a Google or Apple Maps link with the point in it */
  function parseCoords(q) {
    let t = String(q || '').trim(); if (!t) return null;
    const url = /[@=](-?\d{1,2}\.\d{3,}),\s*(-?\d{1,3}\.\d{3,})/.exec(t) || /^geo:(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)/i.exec(t);
    const ok = (la, ln) => (Number.isFinite(la) && Number.isFinite(ln) && Math.abs(la) <= 90 && Math.abs(ln) <= 180 ? { lat: +la.toFixed(6), lng: +ln.toFixed(6) } : null);
    if (url) return ok(+url[1], +url[2]);
    if (/[a-z]{3,}/i.test(t.replace(/\b(north|south|east|west|lat|lon|lng|long|latitude|longitude)\b/gi, ''))) return null;   // words: an address, not a point
    // degrees, minutes, seconds (or degrees and decimal minutes), each with its N/S/E/W
    const dms = [...t.matchAll(/(-?\d{1,3}(?:\.\d+)?)\s*[°d:\s]\s*(\d{1,2}(?:\.\d+)?)?\s*['′m:\s]?\s*(\d{1,2}(?:\.\d+)?)?\s*["″s]?\s*([NSEW])/gi)];
    if (dms.length === 2) {
      const v = dms.map((m) => { const d = Math.abs(+m[1]) + (+m[2] || 0) / 60 + (+m[3] || 0) / 3600, h = m[4].toUpperCase(); return { v: /[SW]/.test(h) || +m[1] < 0 ? -d : d, lat: /[NS]/.test(h) }; });
      const la = v.find((x) => x.lat), ln = v.find((x) => !x.lat); return la && ln ? ok(la.v, ln.v) : null;
    }
    const n = t.match(/-?\d{1,3}(?:\.\d+)?/g); if (!n || n.length !== 2 || !/\./.test(t)) return null;
    let a = +n[0], b = +n[1]; const h = t.toUpperCase().match(/[NSEW]/g) || [];
    if (h.length === 2) { if (/[SW]/.test(h[0])) a = -Math.abs(a); if (/[SW]/.test(h[1])) b = -Math.abs(b); if (/[EW]/.test(h[0])) [a, b] = [b, a]; }
    else if (Math.abs(a) > 90 && Math.abs(b) <= 90) [a, b] = [b, a];   // longitude first
    return ok(a, b);
  }
  X.parseCoords = parseCoords;
  async function pointResult(c, run) {
    const o = origin(), it = { lat: c.lat, lng: c.lng, name: 'Dropped pin', sub: c.lat.toFixed(5) + ', ' + c.lng.toFixed(5), icon: '📍', cat: 'place', kind: 'search', d: o ? dist(o, c) : null, dir: o ? dirTo(o, c) : '' };
    setItems([it]); fitAll();
    // what is there: the nearest road and town, when the reverse lookup answers
    try { const r = await tfetch('https://photon.komoot.io/reverse?lat=' + c.lat + '&lon=' + c.lng + '&limit=1&lang=en', {}, 6000), f = r.ok ? ((await r.json()).features || [])[0] : null, p = (f && f.properties) || null;
      if (p && run === X.busy) { const road = [p.housenumber, p.street || (p.osm_key === 'highway' ? p.name : '')].filter(Boolean).join(' '), town = p.city || p.town || p.village || p.county || '';
        it.name = road ? 'Near ' + road : p.name || it.name; it.sub = [it.sub, [town, p.state].filter(Boolean).join(', ')].filter(Boolean).join(' · '); setItems([it]); } } catch (_) {}
  }
  // a street address (starts with a house number): also asked of the US address service (api/geocode.js)
  const isStreetAddr = (q) => /^\s*\d{1,6}[a-z]?\s+\S+/i.test(q) && /[a-z]{3,}/i.test(q);
  async function usAddress(q) {
    const r = await tfetch('api/geocode?q=' + encodeURIComponent(q), {}, 9000); if (!r.ok) return [];
    return (await r.json()).map((a, i) => Object.assign(anyEl('node', 0, a.lat, a.lng, { name: a.name, 'addr:city': a.sub, place: 'house' }, 'census'), { _exact: true, _k: 'us' + i }));
  }
  async function address(q, quiet, typing) {
    const run = ++X.busy, live = () => run === X.busy && X.mode === 'addr'; if (!quiet) msg('Searching…');
    { const c = parseCoords(q); if (c) return pointResult(c, run); }
    const o = origin(), w = words(q), all = new Map(); let shown = '', errs = 0, fitted = false;
    // LOCAL FIRST. A search that names no place (no ZIP, state, county or city) is about where you are: the first 15
    // results within 100 miles, nearest first among equally good matches. One that names a place searches there.
    const tied = () => placeNamed(q, all);
    const show = (final) => {
      if (!live()) return;
      const items = ranked([...all.values()], o, w, !tied()), sig = items.map((x) => x.name + x.lat).join('|');
      if (items.length) { if (sig !== shown || final) { shown = sig; setItems(items); if (!fitted || final) { fitAll(); fitted = true; }
          // a street address nobody has exactly: say so, above the nearest things found
          if (final && items.far) RES.insertAdjacentHTML('afterbegin', `<div class='sr-msg sr-near'>Nothing like that within 100 miles of you. These are the closest matches farther away. Add a city, county, state or ZIP to search somewhere else.</div>`);
          if (final && street && !items.some((x) => x.exact)) RES.insertAdjacentHTML('afterbegin', `<div class='sr-msg sr-near'>That exact address isn’t on the map. These are the closest matches. You can also paste coordinates, like 32.6401, -116.9716.</div>`); } }
      else if (final) { setItems([]); msg(errs >= jobs.length ? 'Search needs a connection. Check your signal and try again.' : 'No places found. Try a street address, a city, a business name or any word in its name.'); }
    };
    const add = (src) => (els) => { if (!live()) return; mergeAny(all, els || [], src); show(false); };
    const miss = () => { errs++; };
    const jobs = [photonAll(q, o).then(add('photon'), miss)];
    if (o) jobs.push(phoNear(q, o, null, 20).then(add('photon'), miss));
    // areas within 100 miles: national forests and other protected land, parks and recreation areas (by name), and
    // roads by their number: county routes (S6, CR 12), state and US routes (Hwy 79, SR 74, US 395)
    if (o) jobs.push(phoNear(q, o, ['boundary:protected_area', 'boundary:national_park', 'leisure:park', 'leisure:nature_reserve', 'landuse:forest'], 15, 1.45).then(add('photon'), miss));
    { const ref = roadRef(q); if (o && ref) jobs.push(overpass([`way["highway"]["ref"~"${ref}",i]`], o, LOCAL_M, 15000).then((els) => add('overpass')(nearestPerRef(els, o)), miss)); }
    if (o && !typing) { const ws = w.filter((x) => x.length >= 3 && !AREA_WORDS.test(x)); const nameRx = ws.map((x) => `["name"~"${x}",i]`).join('');
      if (ws.length && !roadRef(q)) jobs.push(overpass([`nwr["boundary"~"^(protected_area|national_park)$"]${nameRx}`, `nwr["leisure"~"^(park|nature_reserve|recreation_ground)$"]${nameRx}`], o, LOCAL_M, 15000).then(add('overpass'), miss)); }
    const street = isStreetAddr(q), zip = (/\b(\d{5})(?:-\d{4})?\b(?!\s+[a-z]{4,}\s+(st|ave|rd|dr|blvd))/i.exec(q.replace(/^\s*\d+\s/, '')) || [])[1];
    if (street && !typing) jobs.push(usAddress(q).then(add('census'), () => {}));
    if (o && !typing) {
      jobs.push(nomNear({ q }, o, 0.08).then(add('nominatim'), miss), nomNear({ q }, o, 0.3).then(add('nominatim'), miss));   // close by, and the wider area
      const ws = w.filter((x) => x.length >= 3);
      if (ws.length && !w.some((x) => /^\d+$/.test(x)))   // a street address ("1549 El Prado") is not a name to look inside
        jobs.push(overpass(['nwr' + ws.map((x) => `["name"~"${x}",i]`).join('')], o, 25000, 10000).then(add('overpass'), miss));
    }
    await Promise.allSettled(jobs);
    if (!live()) return;
    // nothing from any of them: the address search the app used before
    // the address was not found exactly: its ZIP code area is offered too
    if (street && zip && ![...all.values()].some((e) => e._exact)) { try { mergeAny(all, (await photonAll(zip + ' USA', o)).filter((e) => (e.tags || {}).place === 'postcode' || /postcode|postal/.test(JSON.stringify(e.tags || {}))).slice(0, 1), 'photon'); } catch (_) {} if (!live()) return; }
    if (!all.size) { try { const res = await window.Nav.search(q, o); if (!live()) return; res.forEach((r, i) => all.set('n' + i, anyEl('node', 0, r.lat, r.lng, { name: r.short, 'addr:city': r.name }, 'nominatim'))); } catch (_) {} }
    show(true);
  }
  const words = (q) => q.toLowerCase().replace(/[^a-z0-9À-ɏ ]+/g, ' ').trim().split(/\s+/).filter(Boolean).slice(0, 4);
  const LOCAL_M = 160934;   // 100 miles
  const AREA_WORDS = /^(national|forest|park|recreation|recreational|area|state|county|regional|reserve|preserve)$/;
  const STATES = 'alabama|alaska|arizona|arkansas|california|colorado|connecticut|delaware|florida|georgia|hawaii|idaho|illinois|indiana|iowa|kansas|kentucky|louisiana|maine|maryland|massachusetts|michigan|minnesota|mississippi|missouri|montana|nebraska|nevada|new hampshire|new jersey|new mexico|new york|north carolina|north dakota|ohio|oklahoma|oregon|pennsylvania|rhode island|south carolina|south dakota|tennessee|texas|utah|vermont|virginia|washington|west virginia|wisconsin|wyoming|baja california';
  const ABBR = 'AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC';
  /* Does the search name a place (then it is searched wherever that is)? A ZIP code, a state (by name, or its two
     capitals after a comma or at the end), a county, "city of", anything after a comma, or the name of a city, town or
     village that the results themselves found. */
  function placeNamed(q, all) {
    const s = String(q || '');
    if (/\b\d{5}(-\d{4})?\b/.test(s.replace(/^\s*\d+\s/, '')) || /,\s*\S/.test(s) || /\bcounty\b(?!\s+(park|parks|road|rd|route|highway|hwy|line))|\bcity of\b/i.test(s) || new RegExp('\\b(' + STATES + ')\\b', 'i').test(s) || new RegExp('(^|[\\s,])(' + ABBR + ')\\s*$').test(s.trim())
      || (/\S\s+\S/.test(s.trim()) && new RegExp('\\s(' + ABBR + ')\\s*$', 'i').test(s.trim()) && !/\s(in|or|me|oh|hi|ok|de|ma|al|co|id|pa|la)\s*$/i.test(s.trim()))) return true;   // ("julian ca": a lower-case state at the end, unless it is also a word)
    const lw = s.toLowerCase();
    const said = (n) => !!n && n.length >= 4 && new RegExp('\\b' + String(n).toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b').test(lw);
    for (const e of (all ? all.values() : [])) { const t = e.tags || {}; if ((/^(city|town|village|hamlet|county|state)$/.test(t.place || '') && said(t.name)) || said(t['addr:city']) || said(t['addr:county'])) return true; }   // a city the results are in, named in the search
    return false;
  }
  /* A road by its number: "S6", "S 6", "county road S6", "CR 12", "county route 17", "hwy 79", "route 74", "SR 74", "CA 74",
     "US 395", "I 8". Returns the pattern its ref tag is matched with, or null. */
  function roadRef(q) {
    const s = String(q || '').trim().toLowerCase().replace(/\s+/g, ' '); let m;
    if ((m = /^(?:county (?:road|route|highway|hwy) |cr ?|co\.? ?(?:rd|road)\.? ?)?([a-z])[ -]?(\d{1,3})$/.exec(s)) && /^(?:county|cr|co)/.test(s) === false && m[1] !== 'i') return '^(CR |County Road |County Route )?' + m[1].toUpperCase() + '[ -]?' + m[2] + '$';
    if ((m = /^(?:county (?:road|route|highway|hwy)|cr|co\.? ?(?:rd|road)\.?) ?([a-z]?)[ -]?(\d{1,3})$/.exec(s))) return '^(CR |County Road |County Route )?' + (m[1] ? m[1].toUpperCase() + '[ -]?' : '') + m[2] + '$';
    if ((m = /^(?:hwy|highway|route|rte|rt|sr|state route|ca|us|i|interstate)[ -]?(\d{1,3})$/.exec(s))) return '^(CA|SR|US|I|State Route|Highway)[ -]?' + m[1] + '$';
    return null;
  }
  // a road is many short ways: keep the nearest piece of each road number
  function nearestPerRef(els, o) {
    const best = new Map();
    for (const e of els) { const c = e.center || e, t = e.tags || {}; if (c.lat == null) continue; const k = (t.ref || '') + '|' + (t.name || ''), d = dist(o, { lat: +c.lat, lng: +c.lon });
      if (!best.has(k) || best.get(k).d > d) best.set(k, { d, e: Object.assign({}, e, { _ref: true, tags: Object.assign({}, t, { name: t.name ? t.name + (t.ref ? ' (' + t.ref + ')' : '') : t.ref }) }) }); }
    return [...best.values()].sort((a, b) => a.d - b.d).slice(0, 5).map((x) => x.e);
  }
  // CUSTOM: things to find nearby by what they are or what they are called (tacos, tire shop…)
  const poiOnly = (els) => els.filter((e) => { const t = e.tags || {}; return !t.highway && !t.place && !t.boundary && !(t.building && Object.keys(t).length < 3); });
  function custom(q) {
    const w = words(q); if (!w.length) return msg('Type what you’re looking for, then press search.');
    const rx = w.join('[ _]'), stem = w.map((x) => (x.length > 4 ? x.replace(/s$/, '') : x)).join('[ _]');
    return nearby([`nwr[name~"${stem}",i]`, `nwr[~"^(amenity|shop|tourism|leisure|craft|cuisine|brand)$"~"${stem}",i]`], `No “${rx.replace(/\[ _\]/g, ' ')}” found`, '📍',
      [async (o, put) => put('nominatim', poiOnly(await nomWide({ q }, o))), async (o, put) => put('photon', poiOnly(await phoNear(q, o, null, 20)))]);
  }

  /* ---------- results + markers ---------- */
  const msg = (t) => { RES.innerHTML = `<div class='sr-msg'>${esc(t)}</div>`; };
  function clearMarks() { X.marks.splice(0).forEach((m) => { try { m.remove(); } catch (_) {} }); }
  /* MAP VIEW: every result is a pin on the map, and the map moves to show them. The list keeps to the top part of the
     screen so the pins show below it; MAP folds the list away (only the place you tap stays, with GO), LIST brings it back. */
  function viewBar(n) { return `<div class='sr-vbar'><span>${n} PLACE${n === 1 ? '' : 'S'}${X.mapView ? ' · TAP A PIN' : ''}</span><button type='button' id='sr-view' aria-pressed='${X.mapView ? 'true' : 'false'}' aria-label='${X.mapView ? 'Show the list' : 'Show them on the map'}'>${X.mapView ? '☰ LIST' : '🗺 MAP'}</button></div>`; }
  function setView(on) {
    X.mapView = !!on; pan.classList.toggle('sr-map', X.mapView && X.items.length > 0);
    const b = $('.sr-vbar', RES); if (b) b.outerHTML = viewBar(X.items.length);
    setTimeout(fitAll, 30);
  }
  X.setView = setView;
  function setItems(items) {
    X.items = items; X.sel = -1; clearMarks();
    pan.classList.toggle('sr-has', items.length > 0); pan.classList.toggle('sr-map', !!X.mapView && items.length > 0);
    RES.innerHTML = (items.length ? viewBar(items.length) : '') + items.map((it, i) => {
      const tags = [it.open === true ? `<u class='ok'>OPEN NOW</u>` : it.open === false ? `<u class='no'>CLOSED NOW</u>` : '', it.fuels ? `<u>${esc(it.fuels)}</u>` : '', it.updated ? `<u class='dim'>UPDATED ${it.updated}</u>` : ''].join('');
      return `<div class='sr-row' role='listitem' data-i='${i}'><i>${it.icon}</i><span><b>${esc(it.name)}</b><small>${esc(it.sub || '')}</small>${tags ? `<small class='sr-tags'>${tags}</small>` : ''}</span><em>${it.d != null ? fmt(it.d) + (it.dir ? `<br><s>${it.dir}</s>` : '') : ''}</em>${X.picking ? '' : `<button type='button' class='sr-star${saved(it) ? ' on' : ''}' data-sv='${i}' aria-label='Save ${esc(it.name)} to your places' aria-pressed='${saved(it) ? 'true' : 'false'}'>${saved(it) ? '★' : '☆'}</button>`}<button type='button' data-go='${i}' aria-label='${X.picking ? 'Use' : 'Directions to'} ${esc(it.name)}'>${X.picking ? 'USE' : 'GO'}</button></div>`;
    }).join('') + (items.some((it) => it.kind === 'poi') ? `<div class='sr-src'>Place data © OpenStreetMap contributors${X.source ? ' · via ' + esc(X.source) : ''}</div>` : '');
    const m = S.map && S.map.map; if (!m || typeof maplibregl === 'undefined') return;
    items.forEach((it, i) => {
      // a pin with the place's symbol (js/signs.js); the emoji dot where that file is missing
      const el = document.createElement('div'); el.title = it.name;
      if (window.Signs && Signs.pin) { el.className = 'sg-mk sr-mk'; el.innerHTML = Signs.pin(it.cat || 'place'); } else { el.className = 'poi sr-mk'; el.textContent = it.icon; }
      el.onclick = (e) => { e.stopPropagation(); if (X.picking) return donePick(X.items[i]); if (!X.open) show(true, true); select(i, true); };
      X.marks[i] = new maplibregl.Marker({ element: el, anchor: el.classList.contains('sg-mk') ? 'bottom' : 'center' }).setLngLat([it.lng, it.lat]).addTo(m);
    });
  }
  function fitAll() {
    const m = S.map && S.map.map, o = origin(); if (!m || !X.items.length || typeof maplibregl === 'undefined') return;
    // the places near you (a famous one far away would zoom the map out to the whole country)
    let pts = X.items.filter((it) => it.d == null || it.d < 80000).slice(0, 12); const near = pts.length > 0; if (!near) pts = X.items.slice(0, 1);
    try { const b = new maplibregl.LngLatBounds(); if (o && near) b.extend([o.lng, o.lat]); pts.forEach((it) => b.extend([it.lng, it.lat])); S.camFree = true; m.fitBounds(b, { padding: { top: pan.offsetHeight + 40, bottom: 140, left: 50, right: 70 }, duration: 700, maxZoom: 15, pitch: 0, bearing: 0 }); } catch (_) {}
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
  // room round the route so the summary card does not cover it: under the card upright, beside it when the phone is sideways
  const fitPad = () => (window.UI2 && UI2.isSide && UI2.isSide() ? { top: 40, bottom: 60, left: sum.offsetWidth + 50, right: (UI2.sideW ? UI2.sideW() : 176) + 40 } : { top: sum.offsetHeight + 60, bottom: 150, left: 50, right: 70 });
  /* the ride's own plan under the leg: start, stops and finish, with the whole trip's distance and time */
  const DOT = { s: 'S', e: 'E' };
  function rideBlock(t, cur) {
    const box = $('#sm-ride'); if (!t) { box.hidden = true; box.innerHTML = ''; return; }
    const stops = t.pts.filter((p) => p.k === 'p').length; let n = 0;
    box.innerHTML = `<small>THE RIDE · ${esc(String(t.name).toUpperCase())}</small><em>${fmt(t.distance)} · ${mins(t.duration)}${stops ? ' · ' + stops + (stops === 1 ? ' STOP' : ' STOPS') : ''}</em><ol>` +
      t.pts.map((p) => `<li class='k-${p.k}${cur && Math.abs(cur.lat - p.lat) < 1e-5 && Math.abs(cur.lng - p.lng) < 1e-5 ? ' on' : ''}'><i>${DOT[p.k] || ++n}</i><span>${esc(p.label)}</span></li>`).join('') + '</ol>';
    box.hidden = false;
  }
  const sumMode = (o) => { sum.classList.toggle('sm-info', !!(o && o.info)); $('#sm-start').textContent = o && o.info ? 'GO' : 'START'; $('#sm-cancel').textContent = o && o.trip ? 'NOT NOW' : 'CANCEL'; $('#sm-cancel').hidden = !!(o && o.info); clearTimeout(X.sumT); };
  async function go(it) {
    recent(it); tap(); show(false); clearMarks(); X.items = []; RES.innerHTML = ''; setMode('addr'); Q.value = '';
    X.pending = it; sum.hidden = false; document.body.classList.add('sr-sumon'); sumMode(null);
    $('#sm-kick').textContent = it.kicker || 'DIRECTIONS TO'; rideBlock(null);
    if (V.rideTrip) V.rideTrip().then((t) => { if (X.pending === it) rideBlock(t, it); }).catch(() => {});
    $('#sm-name').textContent = it.name; $('#sm-addr').textContent = it.sub || ''; $('#sm-time').textContent = '…'; $('#sm-dist').textContent = 'FINDING THE ROUTE'; $('#sm-via').textContent = '';
    const o = origin(); if (!o) { $('#sm-time').textContent = '--'; $('#sm-dist').textContent = 'WAITING FOR GPS'; return; }
    let rt = null; try { rt = await window.Nav.route({ lat: o.lat, lng: o.lng }, it); } catch (_) {}
    if (!rt) { try { rt = window.Nav.direct(o, it); } catch (_) {} }
    if (X.pending !== it || !rt) return;
    $('#sm-time').textContent = mins(rt.duration); $('#sm-dist').textContent = fmt(rt.distance) + ' · ARRIVE ' + clock(rt.duration).toUpperCase();
    const main = (rt.steps || []).filter((x) => x.name).sort((a, b) => (b.dist || 0) - (a.dist || 0))[0];
    $('#sm-via').textContent = rt.direct ? 'No road route available. Showing a straight line.' : main ? 'Via ' + main.name : '';
    // the weather on the way, for when it will be ridden (js/weather.js)
    const wx = $('#sm-wx'); if (wx && window.Weather && !rt.direct) { wx.hidden = false; wx.innerHTML = "<div class='wx-h'>WEATHER ON YOUR ROUTE</div><div class='wx-none'>Checking…</div>";
      Weather.check(rt).then((a) => { if (X.pending === it) { wx.innerHTML = Weather.html(a); Weather.draw(); } }); } else if (wx) wx.hidden = true;
    try {
      S.map.setRoute(rt.geometry); S.map.setTarget(it.lat, it.lng, String(it.name).toUpperCase().slice(0, 24));
      const b = new maplibregl.LngLatBounds(); rt.geometry.coordinates.forEach((c) => b.extend(c)); S.camFree = true;
      S.map.map.fitBounds(b, { padding: fitPad(), duration: 800, maxZoom: 16, pitch: 0, bearing: 0 });
    } catch (_) {}
  }
  function closeSum(restore) { clearTimeout(X.sumT); X.pending = null; sum.hidden = true; document.body.classList.remove('sr-sumon'); if (restore) { restoreMapRoute(); S.camFree = false; try { V.applyCam(true); } catch (_) {} } }
  $('#sm-cancel').onclick = () => { tap(); closeSum(true); };
  /* The whole ride at roll-out: name, distance, time, stops. START begins turn-by-turn to the first stop. When directions
     are already running (a practice run drives itself) it is for reading only and goes away by itself. */
  X.trip = (t, o) => {
    o = o || {}; if (!t || !t.pts || t.pts.length < 2) return false;
    if (X.open) show(false);
    const it = { trip: t, o }, nx = o.next || t.pts[1], stops = t.pts.filter((p) => p.k === 'p').length;
    X.pending = it; sum.hidden = false; document.body.classList.add('sr-sumon'); sumMode({ trip: true, info: o.info });
    $('#sm-kick').textContent = 'RIDE TRIP'; $('#sm-name').textContent = t.name; $('#sm-addr').textContent = t.pts[0].label + ' → ' + t.pts[t.pts.length - 1].label;
    $('#sm-time').textContent = mins(t.duration); $('#sm-dist').textContent = fmt(t.distance) + ' · ' + (stops ? stops + (stops === 1 ? ' STOP' : ' STOPS') : 'NO STOPS');
    $('#sm-via').textContent = o.info ? 'Directions are running.' : 'First leg: ' + nx.label; rideBlock(t, o.info ? null : nx);
    if (o.info) X.sumT = setTimeout(() => { if (X.pending === it) closeSum(false); }, 9000);
    else { try { S.map.setRoute({ type: 'LineString', coordinates: t.coords }); const b = new maplibregl.LngLatBounds(); t.coords.forEach((c) => b.extend(c)); S.camFree = true; S.map.map.fitBounds(b, { padding: fitPad(), duration: 800, maxZoom: 16, pitch: 0, bearing: 0 }); } catch (_) {} }
    return true;
  };
  X.preview = (it) => go(it);
  // arrival flags
  let arrT = 0;
  X.arrived = (label) => { clearTimeout(arrT); $('#af-where').textContent = String(label || '').toUpperCase(); arr.hidden = false; arr.classList.remove('go'); void arr.offsetWidth; arr.classList.add('go'); arrT = setTimeout(() => { arr.hidden = true; arr.classList.remove('go'); }, 5200); };
  window.addEventListener('viciniti:arrived', (e) => X.arrived(e.detail && e.detail.label));
  $('#sm-start').onclick = async () => {
    const it = X.pending; if (!it) return; tap(); closeSum(false);
    if (it.trip) {   // the ride's first leg
      if (it.o.info) return;
      const nx = it.o.next || it.trip.pts[1];
      try { await V.setTarget({ lat: nx.lat, lng: nx.lng, label: String(nx.label).toUpperCase(), kind: 'route' }); } catch (e) { console.warn('trip', e); return toast('Couldn’t start directions. Try again.'); }
      S.camFree = false; try { V.applyCam(true); } catch (_) {} tick(); return;
    }
    const t = it.t || { lat: it.lat, lng: it.lng, label: it.name, kind: it.kind === 'poi' ? 'poi' : 'search' };
    if (!inRide()) {
      // directions run inside a ride session, so start a solo one
      const jr = document.getElementById('btn-just-ride'); if (!jr) return toast('Start a ride to get directions');
      // Just Ride clears the position and waits for a fresh fix; keep the one the home map already had so the route starts at once
      const last = S.me && S.me.lat != null ? Object.assign({}, S.me, { speed: 0, t: Date.now() }) : null;
      jr.click();
      if (last && !(S.me && S.me.lat != null)) S.me = last; else toast('GETTING YOUR POSITION…', 2500);
      if (!(await until(() => S.me && S.me.lat != null && S.map, 20000))) return toast('No GPS fix yet. Open search and try again once you’re located.', 4000);
    }
    try { await V.setTarget(t, it.t ? (it.o || {}) : { share: true }); } catch (e) { console.warn('directions', e); return toast('Couldn’t start directions. Try again.'); }
    S.camFree = false; try { V.applyCam(true); } catch (_) {}
    tick();
  };
  function tick() {
    // the roll-out trip card closes by itself once the rider is clearly moving (it must never sit over the map on the road)
    if (X.pending && X.pending.trip && !X.pending.o.info) { X.mv = S.me && S.me.speed > 4 ? (X.mv || 0) + 1 : 0; if (X.mv >= 6) { X.mv = 0; closeSum(true); toast('TRIP SUMMARY CLOSED', 2000); } } else X.mv = 0;
    const T = S.target, on = !!T && inRide() && !document.body.classList.contains('rd-rc');
    nav.hidden = !on; document.body.classList.toggle('sr-navon', on);
    if (!on) { X.eta = null; document.documentElement.style.removeProperty('--nav-h'); return; }
    const N = S.navInfo, name = String(T.kind === 'leader' ? 'LEADER' : T.label || T.addr || 'DESTINATION').toUpperCase();
    /* What is shown (js/navicon.js): a block arrow for the maneuver, then the action in small type over the street name in
       large type: "LEFT TURN ON" / "OLYMPIC PARKWAY". The line under it shows the maneuver after this one the same way. */
    const NU = window.NavUI, ico = (k) => (NU ? NU.svg(k) : ''), lead = T.kind === 'leader';
    const thenRow = (st) => { const p = st.type === 'arrive' || !NU ? { act: 'ARRIVE AT', name } : NU.parts(st, name); return `<span class='st-k'>THEN</span> ${st.type === 'arrive' ? ico('arrive') : NU ? NU.icon(st) : ''} ${p.act ? `<span class='st-a'>${esc(p.act)}</span> ` : ''}<b>${esc(p.name)}</b>`; };
    let icon = ico('straight'), dist = '', act = lead ? 'FOLLOW THE' : 'TO', nm = name, then = lead ? '' : `<span class='st-a'>Finding the route…</span>`;
    let sign = '';   // the highway's sign and an exit's number (js/hwy.js)
    X.eta = null;
    if (N) {
      if (!N.arrived && N.remaining != null) X.eta = N.eta != null ? { t: mins(N.eta), s: fmt(N.remaining) + ' · ' + clock(N.eta).toUpperCase() } : { t: fmt(N.remaining), s: 'TO ' + name };
      then = '';
      if (N.arrived) { icon = ico('arrive'); act = 'ARRIVED AT'; nm = name; }
      else if (lead) { dist = N.toNext != null ? fmt(N.toNext) : N.remaining != null ? fmt(N.remaining) : ''; }
      else if (N.step) {
        const p = N.step.type === 'arrive' || !NU ? { act: 'ARRIVE AT', name } : NU.parts(N.step, name);
        icon = N.step.type === 'arrive' ? ico('arrive') : NU ? NU.icon(N.step) : ''; act = p.act; nm = p.name;
        try { sign = N.step.type !== 'arrive' && window.Hwy ? Hwy.sign(N.step) : ''; } catch (_) {}
        dist = N.toNext != null ? fmt(N.toNext) : '';
        // the maneuver after this one
        const steps = (S.nav && S.nav.rt && S.nav.rt.steps) || [], nx = steps[(S.nav ? S.nav.i : 0) + 1];
        then = N.step.type === 'arrive' ? '' : thenRow(nx && nx !== N.step ? nx : { type: 'arrive' });
      }
    }
    // only touch the page when something changed (this runs every second)
    const sig = [icon, dist, act, nm, then, sign].join('|');
    if (sig !== X.navSig) { X.navSig = sig;
      $('#sr-arrow').innerHTML = icon; $('#sr-dist').textContent = dist; $('#sr-dist').hidden = !dist;
      $('#sr-act').textContent = act; $('#sr-act').hidden = !act; $('#sr-name').textContent = nm; $('#sr-then').innerHTML = then; const sg = $('#sr-sign'); sg.innerHTML = sign; sg.hidden = !sign; nav.classList.toggle('sr-hw', !!sign); }
    document.documentElement.style.setProperty('--nav-h', nav.offsetHeight + 'px');
  }
  $('#sr-stop').onclick = () => { tap(); const c = document.getElementById('nav-clear'); if (c && !c.disabled) c.click(); else { try { V.setTarget(null); } catch (_) {} } tick(); toast('NAVIGATION STOPPED', 1500); };

  /* ---------- panel ---------- */
  function setMode(m) {
    X.mode = m; $$('.sr-chips button', pan).forEach((b) => b.classList.toggle('on', b.dataset.k === m));
    $('#sr-kinds').hidden = m !== 'poi'; Q.placeholder = HINT[m];
    // map layers (js/layers.js draws into #sr-layers): toggles, hazard pins and fuel replace the result list while open
    $('#sr-layers').hidden = m !== 'layers'; RES.hidden = m === 'layers'; pan.classList.toggle('sr-lay', m === 'layers');
    try { window.dispatchEvent(new CustomEvent('viciniti:layers', { detail: m === 'layers' && X.open })); } catch (_) {}
    $$('#sr-kinds button', pan).forEach((b) => b.classList.toggle('on', X.poi.includes(b.dataset.kind)));
  }
  function show(v, keep) {
    X.open = v; pan.hidden = !v; document.body.classList.toggle('sr-open', v);
    if (!v && X.picking) endPick();
    if (!v && X.mode === 'layers') { try { window.dispatchEvent(new CustomEvent('viciniti:layers', { detail: false })); } catch (_) {} }
    if (v) { setMode(X.mode); if (!Q.value.trim() && !X.items.length && X.mode === 'addr') mine(); if (!keep && X.mode !== 'gas' && X.mode !== 'poi') setTimeout(() => Q.focus(), 60); } else Q.blur();
  }
  const runPoi = () => (X.poi.length ? nearby(X.poi.map((k) => KINDS[k].q), 'No places of those kinds', '📍', kindJobs(X.poi)) : (setItems([]), msg('Pick at least one kind of place above.')));
  btn.onclick = () => { tap(); show(true); };
  X.show = (v, keep) => show(!!v, keep);   // (js/picks.js, js/simple-view.js)
  $('#sr-x').onclick = () => { tap(); if (X.picking && !Q.value && !X.items.length) return show(false); if (Q.value || X.items.length || X.mode !== 'addr') { X.busy++; Q.value = ''; setItems([]); setMode('addr'); RES.innerHTML = ''; mine(); Q.focus(); } else show(false); };
  $$('.sr-chips button', pan).forEach((b) => (b.onclick = () => {
    tap(); const k = b.dataset.k;
    if (X.mode === k) { X.busy++; setMode('addr'); setItems([]); RES.innerHTML = ''; return; }
    setMode(k); setItems([]); RES.innerHTML = '';
    if (k === 'layers') { Q.blur(); return; }
    if (k === 'gas') { Q.blur(); gas(); }
    else if (k === 'poi') { Q.blur(); runPoi(); }
    else { Q.value = ''; msg('Type what you’re looking for, then press search.'); Q.focus(); }
  }));
  $$('#sr-kinds button', pan).forEach((b) => (b.onclick = () => { tap(); const k = b.dataset.kind, i = X.poi.indexOf(k); if (i < 0) X.poi.push(k); else X.poi.splice(i, 1); localStorage.setItem('srPoi', JSON.stringify(X.poi)); setMode('poi'); runPoi(); }));
  Q.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') return show(false);
    if (e.key !== 'Enter') return; e.preventDefault(); clearTimeout(typeT); const q = Q.value.trim(); if (!q) return; Q.blur();
    if (X.mode === 'layers') setMode('addr');
    if (X.mode === 'custom') custom(q); else { if (X.mode !== 'addr') setMode('addr'); address(q); }
  });
  // address mode searches as you type, once you pause
  let typeT = 0;
  Q.addEventListener('input', () => { clearTimeout(typeT); if (!Q.value.trim() && X.mode === 'addr') { X.busy++; X.items = []; clearMarks(); return mine(); } if (X.mode === 'layers' && Q.value.trim()) setMode('addr'); if (X.mode !== 'addr') return; const q = Q.value.trim(); if (q.length < 3) return; typeT = setTimeout(() => { if (X.open && X.mode === 'addr' && Q.value.trim() === q) address(q, X.items.length > 0, true); }, 550); });
  RES.addEventListener('click', (e) => {
    if (e.target.closest('#sr-view')) { e.stopPropagation(); tap(); return setView(!X.mapView); }
    // your places: set / change HOME or WORK, save a recent one, remove one
    const ms = e.target.closest('[data-mset]'); if (ms) { e.stopPropagation(); return setSlot(ms.dataset.mset); }
    const mv = e.target.closest('[data-msave]'); if (mv) { e.stopPropagation(); tap(); const it = X.mineList[+mv.dataset.msave]; if (it) { addSaved(it); mine(); } return; }
    const md = e.target.closest('[data-mdel]'); if (md) { e.stopPropagation(); tap(); const [k, i] = md.dataset.mdel.split(':'); if (k === 'home' || k === 'work') PL[k] = null; else PL[k].splice(+i, 1); storePlaces(); mine(); return; }
    const mr = e.target.closest('[data-mi]'); if (mr) { const it = X.mineList[+mr.dataset.mi]; if (!it) return; if (it.empty) return X.picking ? null : setSlot(it.slot); if (X.picking) return donePick(it); return go(it); }
    const sv = e.target.closest('[data-sv]'); if (sv) { e.stopPropagation(); tap(); const it = X.items[+sv.dataset.sv]; if (it) { if (saved(it)) removeSaved(it); else addSaved(it); const on = saved(it); sv.classList.toggle('on', on); sv.textContent = on ? '★' : '☆'; sv.setAttribute('aria-pressed', on ? 'true' : 'false'); } return; }
    if (X.picking) { const row = e.target.closest('.sr-row'); if (row) donePick(X.items[+row.dataset.i]); return; }
    const g = e.target.closest('[data-go]'); if (g) return go(X.items[+g.dataset.go]);
    const r = e.target.closest('.sr-row'); if (!r) return; tap(); const i = +r.dataset.i, it = X.items[i];
    select(i);   // shown on the map; GO starts directions
  });
  // tapping the map behind the panel closes it but leaves the markers up
  document.addEventListener('pointerdown', (e) => { if (X.open && !pan.contains(e.target) && !e.target.closest('.sr-mk') && e.target !== btn) show(false, true); }, true);
  /* ---------- your places: HOME, WORK, saved places, recent destinations ----------
     Shown when the search panel opens with nothing typed. HOME and WORK are set with SET (it searches an address);
     the star on any result saves it; the last 8 places you headed for are listed under RECENT (a star saves one, ✕
     forgets a saved one). Kept on this phone (srPlaces) and with the rider's account (user_metadata.places), so they
     are there after a restart, an update, signing out and in, and on a new phone. */
  const PL = (() => { let p = null; try { p = JSON.parse(localStorage.getItem('srPlaces') || 'null'); } catch (_) {} return Object.assign({ home: null, work: null, saved: [], recent: [], at: 0 }, p || {}); })();
  const slim = (it) => ({ name: String(it.name || it.label || 'Place').slice(0, 80), sub: String(it.sub || it.addr || '').slice(0, 120), lat: +(+it.lat).toFixed(6), lng: +(+it.lng).toFixed(6) });
  const okPlace = (it) => it && isFinite(+it.lat) && isFinite(+it.lng);
  const same = (a, b) => a && b && Math.abs(a.lat - b.lat) < 0.0002 && Math.abs(a.lng - b.lng) < 0.0002;
  const saved = (it) => okPlace(it) && PL.saved.some((p) => same(p, it));
  function storePlaces() {
    PL.at = Date.now(); try { localStorage.setItem('srPlaces', JSON.stringify(PL)); } catch (_) {}
    try { if (S.user && !S.demo && V.sb && V.sb.auth) { S.user.user_metadata = Object.assign({}, S.user.user_metadata, { places: PL }); const c = V.sb; setTimeout(() => { try { c.auth.updateUser({ data: { places: PL } }).then(() => {}, () => {}); } catch (_) {} }, 0); } } catch (_) {}
  }
  // the account's copy, when it is newer than this phone's (a new phone, a cleared browser)
  X.adoptPlaces = (p) => { if (!p || typeof p !== 'object' || !(+p.at > (+PL.at || 0))) return; for (const k of ['home', 'work']) PL[k] = okPlace(p[k]) ? slim(p[k]) : null; for (const k of ['saved', 'recent']) PL[k] = Array.isArray(p[k]) ? p[k].filter(okPlace).map(slim).slice(0, k === 'saved' ? 30 : 8) : []; PL.at = +p.at; try { localStorage.setItem('srPlaces', JSON.stringify(PL)); } catch (_) {} };
  try { X.adoptPlaces(S.user && S.user.user_metadata && S.user.user_metadata.places); } catch (_) {}
  function recent(it) { if (!okPlace(it) || it.kind === 'mine-empty') return; const p = slim(it); PL.recent = [p].concat(PL.recent.filter((x) => !same(x, p))).slice(0, 8); storePlaces(); }
  function addSaved(it) { if (!okPlace(it) || saved(it)) return; PL.saved = [slim(it)].concat(PL.saved).slice(0, 30); storePlaces(); try { V.toast('Saved to your places', 1600); } catch (_) {} }
  function removeSaved(it) { PL.saved = PL.saved.filter((p) => !same(p, it)); storePlaces(); }
  X.places = () => JSON.parse(JSON.stringify(PL));
  // set HOME or WORK: the same panel, searching an address, and the place tapped is kept
  function setSlot(k) {
    tap(); const nm = k === 'home' ? 'HOME' : 'WORK';
    X.pick({ title: 'SET ' + nm + ': SEARCH AN ADDRESS', onPick: (p) => { if (!okPlace(p)) return; PL[k] = slim(p); storePlaces(); try { V.toast(nm + ' saved', 1600); } catch (_) {} setTimeout(() => show(true), 50); } });
  }
  function mine() {
    const L = X.mineList = [], row = (it, icon, extra) => { const i = L.push(it) - 1; return `<div class='sr-mine${it.empty ? ' sr-unset' : ''}' role='listitem' data-mi='${i}'><i>${icon}</i><span><b>${esc(it.label || it.name)}</b><small>${esc(it.empty ? 'Tap to set' : it.sub || it.name)}</small></span>${extra || ''}</div>`; };
    const slot = (k, icon, label) => { const p = PL[k]; return p ? row(Object.assign({ label, slot: k }, p), icon, `<button type='button' class='sr-mb' data-mset='${k}' aria-label='Change ${label}'>EDIT</button>`) : row({ label: 'Set ' + label.toLowerCase(), slot: k, empty: true, kind: 'mine-empty' }, icon); };
    let h = `<div class='sr-h'>YOUR PLACES</div>` + slot('home', '🏠', 'Home') + slot('work', '💼', 'Work');
    h += PL.saved.map((p, i) => row(p, '⭐', `<button type='button' class='sr-mb x' data-mdel='saved:${i}' aria-label='Remove ${esc(p.name)} from your places'>✕</button>`)).join('');
    if (PL.recent.length) h += `<div class='sr-h'>RECENT</div>` + PL.recent.map((p) => { const i = L.length; return row(p, '🕘', saved(p) ? '' : `<button type='button' class='sr-mb star' data-msave='${i}' aria-label='Save ${esc(p.name)} to your places'>☆</button>`); }).join('');
    RES.innerHTML = h;
  }
  X.mine = mine;
  // HOME, WORK and saved places stay on the map as pins; tapping one gives directions there
  let pmSig = '', pmarks = [];
  function placeMarks() {
    const m = S.map && S.map.map; if (!m || typeof maplibregl === 'undefined' || !window.Signs || document.body.classList.contains('ui2-auth')) return;
    const list = [PL.home && Object.assign({ cat: 'home', label: 'Home' }, PL.home), PL.work && Object.assign({ cat: 'work', label: 'Work' }, PL.work)].filter(Boolean).concat(PL.saved.map((p) => Object.assign({ cat: 'saved' }, p)));
    const sig = list.map((p) => p.cat + p.lat + ',' + p.lng).join('|'); if (sig === pmSig && pmarks.every((x) => x._map === m)) return; pmSig = sig;
    pmarks.splice(0).forEach((x) => { try { x.remove(); } catch (_) {} });
    for (const p of list) {
      const el = document.createElement('div'); el.className = 'sg-mk sg-place'; el.title = (p.label ? p.label + ': ' : '') + p.name; el.innerHTML = Signs.pin(p.cat);
      el.setAttribute('role', 'button'); el.setAttribute('aria-label', 'Directions to ' + (p.label || p.name));
      el.onclick = (e) => { e.stopPropagation(); go(Object.assign({}, p, p.label ? { kicker: 'DIRECTIONS TO ' + p.label.toUpperCase() } : {})); };
      const mk = new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat([p.lng, p.lat]).addTo(m); mk._map = m; pmarks.push(mk);
      el.setAttribute('aria-label', 'Directions to ' + (p.label || p.name));   // (the map library puts its own label on markers)
    }
  }
  X.placeMarks = placeMarks;

  /* ---------- picking a place for something else (the create-ride tiles): the same panel, the same search ----------
     Search.pick({ title, kinds, onPick }) opens the panel with the keyboard up. Typing searches addresses and places as
     usual; with `kinds`, GAS and POI list what is nearby. Tapping a result (or its marker) calls onPick(place) and closes. */
  function endPick() { X.picking = null; pan.classList.remove('sr-picking'); $('#sr-pickh').hidden = true; X.busy++; Q.value = ''; clearMarks(); X.items = []; RES.innerHTML = ''; setMode('addr'); }
  function donePick(it) { const P = X.picking; if (!P || !it) return; tap(); X.picking = null; show(false); endPick(); try { P.onPick(it); } catch (e) { console.warn('pick', e); } }
  X.pick = (o) => {
    if (X.open) show(false);
    X.picking = o; pan.classList.add('sr-picking'); pan.classList.toggle('sr-nokinds', !o.kinds);
    $('#sr-pickh').textContent = o.title || 'PICK A PLACE'; $('#sr-pickh').hidden = false;
    X.busy++; Q.value = ''; clearMarks(); X.items = []; RES.innerHTML = ''; setMode('addr'); Q.placeholder = 'Search an address or place';
    show(true); Q.focus();   // called from a tap, so the keyboard opens with it
  };
  setInterval(tick, 1000); setInterval(() => { try { placeMarks(); } catch (_) {} }, 1500);
  setMode('addr');
})();
