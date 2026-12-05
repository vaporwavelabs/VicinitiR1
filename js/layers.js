/* ===== RIDANZA map layers =====
   One LAYERS button on the right rail opens a panel of switches for:
   - RIDER TRAILS: a fading line behind every OTHER rider for the last 15 minutes (leader green, others orange).
     The rider's own position has no line behind it: one GPS jump drew a long straight streak across the map.
   - GROUP SPREAD: a ring around the whole group, green / amber / red by how far the last rider is behind the leader,
     with a spoken warning when it turns red
   - ROAD CLOSURES & CHP: Caltrans lane/road closures and live CHP incidents (via /api/hazards). A closure is drawn
     only while it is in effect, checked against the clock on every redraw (js/closure-time.js): a ROAD CLOSED sign
     once crews report it in place, a faded sign while it is only scheduled, nothing before it starts or after it ends.
     Closure data more than 30 minutes old is not shown at all.
   - FIRES: active wildfire perimeters (NIFC, via /api/hazards)
   - HAZARD PINS: gravel, oil, pothole, animal, debris, water dropped by any rider at their spot, shared with the ride
   - FUEL RANGE: every rider's range left, and a ring showing how far the lowest-range bike can still go
   - NO-SIGNAL ZONES: spots where this phone (or anyone in the ride) lost data, remembered for next time
   Riders get a spoken heads-up when they come near a closure, incident, fire, hazard pin or known dead zone.
   Shared data (pins, fuel, dead spots) travels as the app's existing 'message' ride event; fuel and dead spots carry no
   text, so they never show in the chat. */
(function () {
  'use strict';
  const V = window.__V, U = window.UI2; if (!V || !U || window.Layers) return;
  const S = V.S, dev = document.getElementById('device'), rail = document.getElementById('rail'); if (!dev || !rail) return;
  const $ = (q, r) => (r || document).querySelector(q), $$ = (q, r) => Array.from((r || document).querySelectorAll(q));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const tap = () => { try { V.fx('tap'); } catch (_) {} };
  const toast = (t, ms) => { try { V.toast(t, ms); } catch (_) {} };
  const say = (t) => { try { V.say(t); } catch (_) {} };
  const cue = (k, t) => { try { if (V.cue) V.cue(k, t); else V.say(t); } catch (_) {} };   // voice-pack clip, the line when there is none
  const D2R = Math.PI / 180, MI = 1609.344;
  const dist = (a, b) => { const x = Math.sin((b.lat - a.lat) * D2R / 2) ** 2 + Math.cos(a.lat * D2R) * Math.cos(b.lat * D2R) * Math.sin((b.lng - a.lng) * D2R / 2) ** 2; return 12742000 * Math.asin(Math.min(1, Math.sqrt(x))); };
  const fmt = (m) => (S.units === 'kmh' ? (m / 1000).toFixed(m < 10000 ? 1 : 0) + ' KM' : (m / MI).toFixed(m < 16000 ? 1 : 0) + ' MI');
  const spoken = (m) => (S.units === 'kmh' ? Math.max(1, Math.round(m / 1000)) + ' kilometers' : (m < 800 ? 'half a mile' : Math.max(1, Math.round(m / MI)) + (Math.round(m / MI) === 1 ? ' mile' : ' miles')));
  const lsGet = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null || typeof v !== typeof d ? d : v; } catch (_) { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} };

  const DEF = { sat: false, trails: true, spread: true, roads: true, fire: true, pins: true, fuel: true, signal: true };
  const L = window.Layers = { on: Object.assign({}, DEF, lsGet('lyOn', {})), trails: new Map(), haz: null, hazAt: 0, hazBox: null, warned: new Map(), open: false };
  const saveOn = () => lsSet('lyOn', L.on);
  const inGroup = () => !!S.ride && !S.solo;
  const meId = () => (S.user && S.user.id) || 'me';
  const riding = () => document.body.classList.contains('riding') || !!S.tick;
  const feed = () => (Array.isArray(S.feed) ? S.feed : []);
  const tOf = (e) => new Date(e.created_at || Date.now()).getTime();
  const first = (id) => { try { return String(V.nameOf(id) || 'Rider').split(' ')[0]; } catch (_) { return 'Rider'; } };
  const leader = () => { try { return V.leaderId(); } catch (_) { return S.ride && S.ride.host_id; } };
  const posOf = (id) => (id === meId() ? S.me : S.positions.get(id));
  function riders() {
    const out = [];
    if (S.me && S.me.lat != null) out.push({ id: meId(), lat: S.me.lat, lng: S.me.lng });
    if (inGroup()) for (const m of S.members.values()) {
      if (m.status === 'left' || m.role === 'spectator' || m.user_id === meId()) continue;
      const p = S.positions.get(m.user_id); if (p && p.lat != null && !(p.lat === 0 && p.lng === 0)) out.push({ id: m.user_id, lat: p.lat, lng: p.lng });
    }
    return out;
  }
  // speak each warning once per key (again only after `again` ms)
  function warnOnce(key, again, fn) { const t = L.warned.get(key); if (t && (again == null || Date.now() - t < again)) return; L.warned.set(key, Date.now()); fn(); }

  /* ---------- send shared layer data to the ride ---------- */
  async function send(payload) {
    if (!inGroup()) return false;
    if (S.demo || !V.event) { feed().unshift({ id: 'l' + Date.now() + Math.random(), type: 'message', user_id: meId(), payload, created_at: new Date().toISOString() }); if (!Array.isArray(S.feed)) S.feed = feed(); return true; }
    try { const { error } = await V.event('message', payload); if (error) throw error; return true; } catch (e) { console.warn('layers send', e); return false; }
  }

  /* ================= RIDER TRAILS ================= */
  const TRAIL_MS = 15 * 60e3;
  function trailTick() {
    const now = Date.now(), seen = new Set();
    for (const r of riders()) {
      seen.add(r.id); let t = L.trails.get(r.id); if (!t) L.trails.set(r.id, (t = []));
      const last = t[t.length - 1];
      if (!last || dist(last, r) > 8) { if (last && dist(last, r) > 3000) t.length = 0; t.push({ lat: r.lat, lng: r.lng, t: now }); }
      while (t.length && now - t[0].t > TRAIL_MS) t.shift(); if (t.length > 450) t.splice(0, t.length - 450);
    }
    for (const id of L.trails.keys()) if (!seen.has(id)) L.trails.delete(id);
  }
  function trailData() {
    const F = [], lead = leader(), now = Date.now();
    for (const [id, t] of L.trails) {
      if (t.length < 2 || id === meId()) continue;   // never a line on the rider themself
      const color = id === lead ? '#b6d64a' : '#f08a24';
      // three pieces so older track fades out
      const cuts = [now - TRAIL_MS, now - 10 * 60e3, now - 5 * 60e3, now + 1];
      for (let k = 0; k < 3; k++) {
        const seg = t.filter((p, i) => p.t >= cuts[k] && (p.t < cuts[k + 1] || i === t.length - 1)); const nx = t.find((p) => p.t >= cuts[k + 1]); if (nx) seg.push(nx);
        if (seg.length > 1) F.push({ type: 'Feature', properties: { color, op: [0.25, 0.5, 0.9][k] }, geometry: { type: 'LineString', coordinates: seg.map((p) => [p.lng, p.lat]) } });
      }
    }
    return F;
  }

  /* ================= GROUP SPREAD ================= */
  const circle = (c, r, n = 64) => { const o = []; for (let i = 0; i <= n; i++) { const b = (i / n) * 2 * Math.PI; o.push([c.lng + (r * Math.sin(b)) / (111320 * Math.cos(c.lat * D2R)), c.lat + (r * Math.cos(b)) / 110540]); } return o; };
  const SPREAD_OK = 0.5 * MI, SPREAD_BAD = 1 * MI;
  function spreadData() {
    if (!inGroup()) { L.spread = null; return []; }
    const rs = riders(); if (rs.length < 2) { L.spread = null; return []; }
    const lead = leader(), lp = rs.find((r) => r.id === lead) || rs[0];
    let far = null, fd = -1; for (const r of rs) { if (r.id === lp.id) continue; const d = dist(lp, r); if (d > fd) { fd = d; far = r; } }
    const c = { lat: rs.reduce((a, r) => a + r.lat, 0) / rs.length, lng: rs.reduce((a, r) => a + r.lng, 0) / rs.length };
    const R = Math.max(60, ...rs.map((r) => dist(c, r))) + 40;
    const lvl = fd > SPREAD_BAD ? 2 : fd > SPREAD_OK ? 1 : 0, color = ['#b6d64a', '#f5a524', '#ef4444'][lvl];
    L.spread = { d: fd, far: far && far.id, lvl };
    if (lvl === 2 && riding() && far) warnOnce('spread', 180e3, () => { say('Group is spread out. ' + (far.id === meId() ? 'You are ' : first(far.id) + ' is ') + spoken(fd) + ' behind the leader.'); toast('GROUP SPREAD ' + fmt(fd) + ' · ' + (far.id === meId() ? 'YOU ARE' : first(far.id).toUpperCase() + ' IS') + ' LAST', 4000); });
    if (lvl < 2) L.warned.delete('spread');
    return [
      { type: 'Feature', properties: { k: 'fill', color }, geometry: { type: 'Polygon', coordinates: [circle(c, R)] } },
      { type: 'Feature', properties: { k: 'edge', color }, geometry: { type: 'LineString', coordinates: circle(c, R) } },
      { type: 'Feature', properties: { k: 'lab', color, t: 'SPREAD ' + fmt(fd) }, geometry: { type: 'Point', coordinates: circle(c, R, 4)[0] } }
    ];
  }

  /* ================= ROAD CLOSURES, CHP, FIRES ================= */
  L.haz = lsGet('lyHaz', null); if (L.haz && Date.now() - (L.haz.at || 0) > 6 * 3600e3) L.haz = null;   // a stale cache older than 6 h is worse than nothing
  async function hazFetch(force) {
    const want = [L.on.roads && 'closure', L.on.roads && 'incident', L.on.roads && 'chain', L.on.fire && 'fire'].filter(Boolean);
    if (!want.length || navigator.onLine === false) return;
    const m = S.map && S.map.map, c = S.me && S.me.lat != null ? S.me : m ? (() => { const x = m.getCenter(); return { lat: x.lat, lng: x.lng }; })() : null; if (!c) return;
    const moved = !L.hazBox || dist(L.hazBox, c) > 15000;
    if (!force && !moved && Date.now() - L.hazAt < 180e3) return;
    if (L.hazBusy) return; L.hazBusy = true; L.hazAt = Date.now(); L.hazBox = c;
    try {
      const bb = [c.lng - 0.7, c.lat - 0.55, c.lng + 0.7, c.lat + 0.55].map((v) => v.toFixed(3)).join(',');
      const sent = Date.now(), r = await fetch('/api/hazards?v=2&bbox=' + bb + '&only=' + want.join(','));
      if (!r.ok) throw new Error('hazards ' + r.status);
      // the server's clock, to catch a phone whose clock is wrong (closures are judged by the time of day)
      try { if (window.ClosureTime) ClosureTime.sync(Date.parse(r.headers.get('date')), sent, Date.now()); } catch (_) {}
      const g = await r.json(); if (!g || !Array.isArray(g.features)) throw new Error('bad hazards');
      L.haz = { at: Date.now(), features: g.features, sources: g.sources || {} }; lsSet('lyHaz', L.haz); L.dirty = true; panelInfo();
    } catch (e) { console.warn('hazards', e); L.hazAt = Date.now() - 120e3; }   // try again in a minute
    finally { L.hazBusy = false; }
  }
  const hazOn = (f) => (f.properties.kind === 'fire' ? L.on.fire : L.on.roads);
  // the road sign for a closure, an incident or a fire (js/signs.js draws them; the map shows them as icons)
  const signOf = (p) => (p.kind === 'fire' ? 'fire' : p.kind === 'chain' ? 'chains' : p.kind === 'closure' ? (p.full ? 'closed' : 'roadwork') : /collision|crash/i.test(p.title || '') ? 'crash' : /fire/i.test(p.title || '') ? 'fire' : /animal/i.test(p.title || '') ? 'animal'
    : /debris|object/i.test(p.title || '') ? 'debris' : /disabled|stall|1125|1126/i.test(p.title || '') ? 'disabled' : /closure|sigalert/i.test(p.title || '') ? 'closed' : /flood|water/i.test(p.title || '') ? 'flood' : /rock|slide/i.test(p.title || '') ? 'rocks' : 'hazard');
  L.signOf = signOf;
  // closures as they stand at this minute (js/closure-time.js); everything else as sent
  const CT = () => window.ClosureTime;
  const hazOld = () => !L.haz || Date.now() - (L.haz.at || 0) > (CT() ? CT().MAX_AGE : 30 * 60e3);
  function closureNow(f) {
    const C = CT(), p0 = f.properties;
    if (!C || hazOld() || !('started' in p0)) return null;   // too old to trust, or saved by an older version without times
    const t = C.now(), st = C.state(p0, t);
    if (st !== 'closed' && st !== 'overrun' && st !== 'scheduled') return null;   // not started yet, or over
    const g = f.geometry && f.geometry.type === 'LineString' ? { type: 'Point', coordinates: f.geometry.coordinates[0] } : f.geometry;
    return { type: 'Feature', geometry: g, properties: Object.assign({}, p0, { state: st, active: st !== 'scheduled', op: st === 'scheduled' ? 0.45 : 1, detail: [p0.where, C.label(p0, t)].filter(Boolean).join(' · ') }) };
  }
  function hazData() {
    if (!L.haz) return [];
    const out = [];
    for (const f0 of L.haz.features) {
      if (!hazOn(f0)) continue;
      const f = f0.properties.kind === 'closure' ? closureNow(f0) : f0; if (!f) continue;
      out.push(Object.assign({}, f, { properties: Object.assign({}, f.properties, { sign: signOf(f.properties) }) }));
    }
    return out;
  }
  const flash = (k, t, sub) => { try { window.Signs && Signs.flash(k, t, sub); } catch (_) {} };
  // nearest point of a feature to me, roughly (vertices only; good enough at road scale)
  function nearest(f, me) {
    const g = f.geometry; let best = Infinity; const pts = g.type === 'Point' ? [g.coordinates] : g.type === 'LineString' ? g.coordinates : g.type === 'Polygon' ? g.coordinates.flat() : g.type === 'MultiPolygon' ? g.coordinates.flat(2) : [];
    for (let i = 0; i < pts.length; i += pts.length > 400 ? 4 : 1) { const d = dist(me, { lng: pts[i][0], lat: pts[i][1] }); if (d < best) best = d; }
    return best;
  }
  // CHP log types are dispatch shorthand ("1183-Trfc Collision-Unkn Inj"); say them in plain words
  const chpSay = (t) => (/collision|crash/i.test(t) ? 'Crash reported' : /fire/i.test(t) ? 'Vehicle fire reported' : /animal/i.test(t) ? 'Animal on the road reported' : /debris|hazard/i.test(t) ? 'Road hazard reported' : /disabled|stall|1125|1126/i.test(t) ? 'Stalled vehicle reported' : /closure|sigalert/i.test(t) ? 'Road closure reported' : 'C H P incident');
  function hazWarn() {
    if (!riding() || !S.me || S.me.lat == null) return;
    for (const f of hazData()) {
      const p = f.properties; if (p.sev < 2 || (p.kind === 'closure' && p.state !== 'closed' && p.state !== 'overrun')) continue;   // only what crews report in place is spoken
      const lim = p.kind === 'fire' ? 8000 : p.kind === 'chain' ? 15000 : 3000, d = nearest(f, S.me); if (d > lim) continue;
      warnOnce(p.id, null, () => {
        const what = p.kind === 'chain' ? 'Chain controls ' + spoken(d) + ' ahead' + (p.title.split(' · ').pop() ? ' on ' + p.title.split(' · ').pop() : '') + '. Snow or ice: not safe on a motorcycle.' : p.kind === 'fire' ? 'Wildfire ' + spoken(d) + ' away. ' + p.title.replace(/^FIRE · /, '').toLowerCase() + '.' : p.kind === 'closure' ? (p.full ? 'Road closed ' : 'Lane closure ') + spoken(d) + ' away' + (p.state === 'closed' && p.end != null && CT() ? ', until ' + CT().clock(p.end) : '') + '.' : chpSay(p.title) + ' ' + spoken(d) + ' away.';
        // crashes, stalls and closures are traffic; fires, debris and animals are hazards (the toast keeps the detail)
        cue(p.kind === 'fire' ? 'hazard' : p.kind === 'closure' || /collision|crash|disabled|stall|1125|1126|closure|sigalert/i.test(p.title) ? 'traffic' : 'hazard', what); flash(signOf(p), Signs && Signs.name ? Signs.name(signOf(p)) : p.title, p.title + ' · ' + fmt(d));
      });
    }
  }

  /* ================= HAZARD PINS ================= */
  const PINS = {
    gravel: { label: 'GRAVEL', color: '#b08d57', say: 'Gravel', sign: 'gravel' }, oil: { label: 'OIL / SLICK', color: '#7c3aed', say: 'Oil on the road', sign: 'oil' },
    pothole: { label: 'POTHOLE', color: '#f97316', say: 'Pothole', sign: 'pothole' }, animal: { label: 'ANIMAL', color: '#b6d64a', say: 'Animal on the road', sign: 'animal' },
    debris: { label: 'DEBRIS', color: '#ef4444', say: 'Debris', sign: 'debris' }, water: { label: 'WATER', color: '#0ea5e9', say: 'Water on the road', sign: 'flood' }
  };
  const PIN_MS = 3 * 3600e3;
  const localPins = () => lsGet('lyPins', []).filter((p) => p && Date.now() - p.t < PIN_MS && PINS[p.k]);
  function pins() {
    const out = localPins();
    for (const e of feed()) { const h = e.payload && e.payload.hazard; if (h && PINS[h.k] && Number.isFinite(h.lat) && Number.isFinite(h.lng) && Date.now() - tOf(e) < PIN_MS) out.push({ id: e.id, k: h.k, lat: h.lat, lng: h.lng, t: tOf(e), by: e.user_id }); }
    return out;
  }
  async function dropPin(k) {
    if (!S.me || S.me.lat == null) return toast('WAITING FOR GPS', 1500);
    const a = PINS[k], h = { k, lat: +S.me.lat.toFixed(6), lng: +S.me.lng.toFixed(6) };
    if (inGroup()) {
      const ok = await send({ text: '⚠️ HAZARD: ' + a.label, alert: 'hazard', hazard: h });
      toast(ok ? 'PINNED FOR THE GROUP: ' + a.label : 'NO SIGNAL · PIN SAVED ON THIS PHONE', 2200);
      if (ok) { L.dirty = true; return; }
    } else toast('PINNED: ' + a.label, 1800);
    const all = localPins(); all.push(Object.assign({ id: 'p' + Date.now(), t: Date.now(), by: meId() }, h)); lsSet('lyPins', all.slice(-200)); L.dirty = true;
  }
  function pinData() {
    return pins().map((p) => ({ type: 'Feature', properties: { kind: 'pin', sign: PINS[p.k].sign, id: String(p.id), color: PINS[p.k].color, t: PINS[p.k].label, title: '⚠️ ' + PINS[p.k].label, detail: (p.by === meId() ? 'You' : first(p.by)) + ' · ' + new Date(p.t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) }, geometry: { type: 'Point', coordinates: [p.lng, p.lat] } }));
  }
  function pinWarn() {
    if (!riding() || !S.me || S.me.lat == null) return;
    for (const p of pins()) { if (p.by === meId()) continue; const d = dist(S.me, p); if (d < 700) warnOnce('pin' + p.id, null, () => { cue('hazard', PINS[p.k].say + ' reported ahead.'); flash(PINS[p.k].sign, PINS[p.k].label + ' AHEAD', fmt(d) + ' · reported by ' + (p.by ? first(p.by) : 'your group')); }); }
  }

  /* ================= FUEL RANGE ================= */
  const F = Object.assign({ tank: 140 * MI, left: 140 * MI, sent: 0, sentAt: 0 }, lsGet('lyFuel', {}));
  const saveFuel = () => lsSet('lyFuel', F);
  F.left = Math.min(F.left, F.tank);
  function fuelTick() {
    const me = S.me; if (!me || me.lat == null) return;
    // only count real riding: GPS jumps and walking-pace jitter are ignored
    if (F.last && (me.speed || 0) > 2) { const d = dist(F.last, me); if (d > 3 && d < 2000) { F.left = Math.max(0, F.left - d); saveFuel(); } }
    F.last = { lat: me.lat, lng: me.lng };
    if (inGroup() && L.on.fuel && (Math.abs(F.sent - F.left) > 1.5 * MI || Date.now() - F.sentAt > 10 * 60e3)) { F.sent = F.left; F.sentAt = Date.now(); saveFuel(); send({ fuel: { left: Math.round(F.left), tank: Math.round(F.tank) } }); }
  }
  // everyone's latest fuel report; demo riders get made-up tanks so the ring can be seen
  function fuelOf(id) {
    if (id === meId()) return F.left;
    for (const e of feed()) if (e.user_id === id && e.payload && e.payload.fuel && Number.isFinite(e.payload.fuel.left)) return e.payload.fuel.left;
    if (S.demo) { let h = 0; for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) % 997; return (35 + (h % 90)) * MI; }
    return null;
  }
  function fuelData() {
    const rs = riders(); let low = null;
    for (const r of rs) { const f = fuelOf(r.id); if (f != null && (!low || f < low.f)) low = { r, f }; }
    L.fuelLow = low; if (!low) return [];
    const who = low.r.id === meId() ? 'YOU' : first(low.r.id).toUpperCase();
    if (low.f < 25 * MI && riding()) warnOnce('fuel' + low.r.id, 15 * 60e3, () => { say((low.r.id === meId() ? 'You have' : first(low.r.id) + ' has') + ' about ' + spoken(low.f) + ' of fuel left. Find gas soon.'); toast('⛽ ' + who + ': ' + fmt(low.f) + ' OF FUEL LEFT', 5000); });
    const R = Math.max(200, low.f), ring = circle(low.r, R, 96);
    return [
      { type: 'Feature', properties: { k: 'edge' }, geometry: { type: 'LineString', coordinates: ring } },
      { type: 'Feature', properties: { k: 'lab', t: 'GAS RANGE · ' + who + ' ' + fmt(low.f) }, geometry: { type: 'Point', coordinates: ring[0] } }
    ];
  }

  /* ================= NO-SIGNAL ZONES ================= */
  const CELL = 0.004;   // about 400 m
  const cellOf = (p) => [Math.round(p.lat / CELL) * CELL, Math.round(p.lng / CELL) * CELL].map((v) => +v.toFixed(4));
  const SIG = lsGet('lySig', {}), pend = new Set(lsGet('lySigPend', []));
  const saveSig = () => { const ks = Object.keys(SIG); if (ks.length > 3000) ks.sort((a, b) => SIG[a][1] - SIG[b][1]).slice(0, ks.length - 3000).forEach((k) => delete SIG[k]); lsSet('lySig', SIG); lsSet('lySigPend', [...pend]); };
  const sync = () => { const l = document.getElementById('led-sync'); return !l || l.classList.contains('blue'); };
  const offline = () => navigator.onLine === false || (inGroup() && !S.demo && !sync()) || (navigator.connection && navigator.connection.effectiveType === 'slow-2g');
  function sigTick() {
    if (!riding() || !S.me || S.me.lat == null) return;
    // only a drop that lasts (three checks in a row, about 6 s) counts, so a single slow request does not mark a dead spot
    L.offN = offline() ? (L.offN || 0) + 1 : 0;
    if (L.offN >= 3) { const c = cellOf(S.me), k = c.join(','); SIG[k] = [(SIG[k] ? SIG[k][0] : 0) + 1, Date.now()]; if (!S.demo) pend.add(k); saveSig(); L.dirty = true; }
    else if (!L.offN && pend.size && inGroup() && !S.demo) { const list = [...pend].slice(0, 80); send({ nosig: list.map((k) => k.split(',').map(Number)) }).then((ok) => { if (ok) { list.forEach((k) => pend.delete(k)); saveSig(); } }); }
    // spots other riders reported
    for (const e of feed()) { const n = e.payload && e.payload.nosig; if (!Array.isArray(n) || e.__sig) continue; e.__sig = 1; for (const c of n.slice(0, 200)) if (Array.isArray(c) && c.length === 2 && c.every(Number.isFinite)) { const k = c.map((v) => +(+v).toFixed(4)).join(','); if (!SIG[k]) SIG[k] = [1, tOf(e)]; } saveSig(); L.dirty = true; }
    // a known dead spot ahead: one warning, then quiet for ten minutes
    for (const k of Object.keys(SIG)) { const [la, ln] = k.split(',').map(Number), d = dist(S.me, { lat: la, lng: ln }); if (d > 300 && d < 1200 && !L.offN) { warnOnce('sig', 10 * 60e3, () => { say('Weak signal ahead. Live tracking may drop.'); toast('📵 NO-SIGNAL ZONE AHEAD · ' + fmt(d), 4000); }); break; } }
  }
  function sigData() {
    return Object.keys(SIG).map((k) => { const [la, ln] = k.split(',').map(Number), h = CELL / 2; return { type: 'Feature', properties: { kind: 'sig', title: '📵 NO SIGNAL HERE', detail: 'Data dropped here ' + SIG[k][0] + ' time' + (SIG[k][0] === 1 ? '' : 's') + ' · last ' + new Date(SIG[k][1]).toLocaleDateString() }, geometry: { type: 'Polygon', coordinates: [[[ln - h, la - h], [ln + h, la - h], [ln + h, la + h], [ln - h, la + h], [ln - h, la - h]]] } }; });
  }

  /* ================= drawing on the map ================= */
  const EMPTY = { type: 'FeatureCollection', features: [] };
  const SRC = ['ly-sig', 'ly-fuel', 'ly-spread', 'ly-haz', 'ly-trail', 'ly-pin'];
  const FONT = ['Noto Sans Bold'];
  function ensure(m) {
    if (m.getSource('ly-pin')) return true;
    try {
      for (const s of SRC) if (!m.getSource(s)) m.addSource(s, { type: 'geojson', data: EMPTY });
      const before = m.getLayer('route-line') ? 'route-line' : undefined, add = (l, b) => { if (!m.getLayer(l.id)) m.addLayer(l, b); };
      add({ id: 'ly-sig-fill', type: 'fill', source: 'ly-sig', paint: { 'fill-color': '#6b7280', 'fill-opacity': 0.28 } }, before);
      add({ id: 'ly-sig-line', type: 'line', source: 'ly-sig', paint: { 'line-color': '#4b5563', 'line-width': 1, 'line-dasharray': [2, 2] } }, before);
      add({ id: 'ly-fire-fill', type: 'fill', source: 'ly-haz', filter: ['==', ['get', 'kind'], 'fire'], paint: { 'fill-color': '#ef4444', 'fill-opacity': 0.3 } }, before);
      add({ id: 'ly-fire-line', type: 'line', source: 'ly-haz', filter: ['==', ['get', 'kind'], 'fire'], paint: { 'line-color': '#dc2626', 'line-width': 2 } }, before);
      add({ id: 'ly-spread-fill', type: 'fill', source: 'ly-spread', filter: ['==', ['get', 'k'], 'fill'], paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.07 } }, before);
      add({ id: 'ly-spread-line', type: 'line', source: 'ly-spread', filter: ['==', ['get', 'k'], 'edge'], paint: { 'line-color': ['get', 'color'], 'line-width': 2.5, 'line-dasharray': [3, 2] } }, before);
      add({ id: 'ly-fuel-line', type: 'line', source: 'ly-fuel', filter: ['==', ['get', 'k'], 'edge'], paint: { 'line-color': '#f08a24', 'line-width': 2, 'line-dasharray': [1, 2.5], 'line-opacity': 0.85 } }, before);
      add({ id: 'ly-trail-line', type: 'line', source: 'ly-trail', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 4, 'line-opacity': ['get', 'op'] } }, before);
      add({ id: 'ly-close-line', type: 'line', source: 'ly-haz', filter: ['all', ['==', ['get', 'kind'], 'closure'], ['==', ['geometry-type'], 'LineString']], layout: { 'line-cap': 'round' }, paint: { 'line-color': ['case', ['get', 'full'], '#dc2626', '#f97316'], 'line-width': 6, 'line-opacity': ['case', ['get', 'active'], 0.95, 0.5] } });
      // closures, incidents and the group's hazard pins are road signs on the map (js/signs.js)
      try { window.Signs && Signs.addTo(m); } catch (_) {}
      const signLayer = (id, src, filter) => add({ id, type: 'symbol', source: src, filter, paint: { 'icon-opacity': ['coalesce', ['get', 'op'], 1] }, layout: { 'icon-image': ['concat', 'sg-', ['get', 'sign']], 'icon-size': ['interpolate', ['linear'], ['zoom'], 8, 0.62, 14, 1, 17, 1.15], 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-anchor': 'bottom' } });
      signLayer('ly-haz-pt', 'ly-haz', ['==', ['geometry-type'], 'Point']);   // closures, CHP, chain controls and new fires (a point until a perimeter is mapped)
      signLayer('ly-pin-pt', 'ly-pin', ['has', 'sign']);
      const lab = (id, src, filter, color, size, minzoom, off = -1.3) => add({ id, type: 'symbol', source: src, filter, minzoom, layout: { 'text-field': ['get', 't'], 'text-font': FONT, 'text-size': size, 'text-offset': [0, off], 'text-allow-overlap': false }, paint: { 'text-color': color, 'text-halo-color': '#ffffff', 'text-halo-width': 1.6 } });
      lab('ly-pin-lab', 'ly-pin', ['has', 't'], '#111111', 12, 12, -3.6);   // above the sign
      lab('ly-spread-lab', 'ly-spread', ['==', ['get', 'k'], 'lab'], ['get', 'color'], 13, 9);
      lab('ly-fuel-lab', 'ly-fuel', ['==', ['get', 'k'], 'lab'], '#c2410c', 12, 6);
      if (!m.__lyClick) {
        m.__lyClick = 1;
        const show = (e) => { const f = e.features && e.features[0]; if (!f) return; const p = f.properties || {}; toast((p.title || '') + (p.detail ? ' · ' + p.detail : ''), 6000); };
        ['ly-haz-pt', 'ly-close-line', 'ly-fire-fill', 'ly-pin-pt', 'ly-sig-fill'].forEach((id) => { try { m.on('click', id, show); } catch (_) {} });
      }
      return true;
    } catch (e) { console.warn('layers', e); return false; }
  }
  const fc = (features) => ({ type: 'FeatureCollection', features });
  /* ================= SATELLITE =================
     Photo map (Esri World Imagery) under the roads, labels and the app's own layers: a hybrid view. Flat building
     shapes and 3D blocks are hidden while it is on, so the photo shows the ground as it is. Tiles are only viewed,
     never saved for offline use (Esri's terms), and the source is credited on the map. */
  const SAT = { url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', credit: 'Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community' };
  L.SAT = SAT;
  const BLD = ['buildings', 'buildings-3d', 'buildings-edge'];
  function satellite(m) {
    try {
      const on = !!L.on.sat, has = !!m.getLayer('ly-sat');
      if (on && !has) {
        if (!m.getSource('ly-sat')) m.addSource('ly-sat', { type: 'raster', tiles: [SAT.url], tileSize: 256, maxzoom: 19, attribution: SAT.credit });
        const ls = m.getStyle().layers, i = ls.findIndex((l) => /^(road-|boundaries)/.test(l.id) || l.type === 'symbol');
        m.addLayer({ id: 'ly-sat', type: 'raster', source: 'ly-sat', paint: { 'raster-opacity': 1, 'raster-fade-duration': 150 } }, i >= 0 ? ls[i].id : undefined);
      }
      if (!on && has) m.removeLayer('ly-sat');
      // buildings: hidden while the photo is on (their visibility before is remembered and put back after)
      for (const id of BLD) if (m.getLayer(id)) {
        if (on) { L.bld = L.bld || {}; if (!(id in L.bld)) L.bld[id] = m.getLayoutProperty(id, 'visibility') || 'visible'; if (m.getLayoutProperty(id, 'visibility') !== 'none') m.setLayoutProperty(id, 'visibility', 'none'); }
        else if (L.bld && id in L.bld) { m.setLayoutProperty(id, 'visibility', L.bld[id]); delete L.bld[id]; }
      }
      document.body.classList.toggle('ly-sat', on);
      if (window.Overwatch && Overwatch.credit) Overwatch.credit();
    } catch (_) {}
  }
  function draw() {
    const m = S.map && S.map.map; if (!m) return;
    if (m.isStyleLoaded && !m.isStyleLoaded() && !m.getSource('ly-pin')) return;
    satellite(m);
    if (!ensure(m)) return;
    const set = (s, f) => { try { m.getSource(s).setData(fc(f)); } catch (_) {} };
    set('ly-trail', L.on.trails ? trailData() : []);
    set('ly-spread', L.on.spread ? spreadData() : []);
    set('ly-haz', hazData());
    set('ly-pin', L.on.pins ? pinData() : []);
    set('ly-fuel', L.on.fuel && inGroup() ? fuelData() : []);
    set('ly-sig', L.on.signal ? sigData() : []);
    L.dirty = false;
  }

  /* ================= panel ================= */
  const SV = `viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'`;
  // the layer options live under the magnifier (a LAYERS tab in js/search.js); only if that panel is missing do they get a button of their own
  const host = document.getElementById('sr-layers');
  const btn = document.createElement('button'); btn.type = 'button'; btn.id = 'rl-ly'; btn.setAttribute('aria-label', 'Map layers');
  btn.innerHTML = `<svg ${SV}><rect x='3' y='3' width='7' height='7' rx='1.5'/><rect x='14' y='3' width='7' height='7' rx='1.5'/><rect x='3' y='14' width='7' height='7' rx='1.5'/><path d='M17.5 14.5v6M14.5 17.5h6'/></svg>`;
  if (!host) rail.prepend(btn);
  const ROWS = [
    ['sat', 'SATELLITE', 'Photo map under the roads · Esri World Imagery'],
    ['trails', 'RIDER TRAILS', 'The last 15 minutes behind the other riders'],
    ['spread', 'GROUP SPREAD', 'Ring round the group · red past 1 mile'],
    ['fuel', 'FUEL RANGE', 'How far the lowest tank can still go'],
    ['pins', 'HAZARD PINS', 'Gravel, oil, animals… from your group'],
    ['roads', 'CLOSURES & CHP', 'Caltrans closures and live CHP incidents'],
    ['fire', 'FIRES', 'Active wildfire perimeters'],
    ['signal', 'NO-SIGNAL ZONES', 'Where data dropped out before']
  ];
  const pan = document.createElement('div'); pan.id = 'ly-pan'; pan.hidden = !!host ? false : true; if (host) pan.className = 'ly-in';
  pan.innerHTML = (host ? '' : `<div class='ly-h'><b>MAP LAYERS</b><button type='button' id='ly-x' aria-label='Close layers'>✕</button></div>`) + `
<div class='ly-scroll'>
<div class='ly-rows'>${ROWS.map(([k, t, s]) => `<label class='ly-row'><span><b>${t}</b><small>${s}</small></span><button type='button' role='switch' data-ly='${k}' aria-label='${t}'><i></i></button></label>`).join('')}</div>
<div class='ly-sec'><b>DROP A HAZARD PIN AT MY SPOT</b><div class='ly-pins'>${Object.entries(PINS).map(([k, a]) => `<button type='button' data-pin='${k}' style='--pc:${a.color}'>${a.label}</button>`).join('')}</div></div>
<div class='ly-sec'><b>MY FUEL</b><div class='ly-fuel'><span>TANK RANGE</span><button type='button' id='ly-tkm' aria-label='Less range'>−</button><em id='ly-tank'></em><button type='button' id='ly-tkp' aria-label='More range'>+</button></div>
<div class='ly-fuel'><span>RANGE LEFT</span><em id='ly-left'></em><button type='button' id='ly-fill' class='ly-fill'>FILLED UP</button></div></div>
<div class='ly-sec ly-info' id='ly-info'></div>
<button type='button' id='ly-clr' class='ly-clr'>CLEAR MY PINS &amp; NO-SIGNAL SPOTS</button>
</div>`;
  (host || dev).appendChild(pan);
  function panelUI() {
    $$('[data-ly]', pan).forEach((b) => { const on = !!L.on[b.dataset.ly]; b.setAttribute('aria-checked', String(on)); b.classList.toggle('on', on); });
    const u = S.units === 'kmh' ? 1000 : MI, un = S.units === 'kmh' ? ' KM' : ' MI';
    $('#ly-tank').textContent = Math.round(F.tank / u) + un; $('#ly-left').textContent = Math.round(F.left / u) + un;
    $('#ly-left').classList.toggle('low', F.left < 25 * MI);
    btn.classList.toggle('on', L.open); panelInfo();
  }
  function panelInfo() {
    const el = $('#ly-info'); if (!el) return;
    const h = L.haz, n = (k) => (h ? h.features.filter((f) => f.properties.kind === k).length : 0), src = (h && h.sources) || {};
    const bits = [];
    if (L.on.roads) {
      // closures counted as they stand now: in place (reported by crews) and scheduled but not reported yet
      const cl = h ? h.features.filter((f) => f.properties.kind === 'closure').map(closureNow).filter(Boolean) : [], inPlace = cl.filter((f) => f.properties.active).length, sched = cl.length - inPlace;
      bits.push(src.caltrans === false ? 'Caltrans: unavailable' : h && hazOld() ? 'Closures hidden: road data is ' + Math.round((Date.now() - h.at) / 60e3) + ' min old'
        : inPlace + ' closure' + (inPlace === 1 ? '' : 's') + ' in place' + (sched ? ' · ' + sched + ' scheduled, not yet reported in place' : '') + (src.caltransAt ? ' (Caltrans ' + new Date(src.caltransAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + ')' : ''));
      bits.push(src.chp === false ? 'CHP: unavailable' : n('incident') + ' CHP incident' + (n('incident') === 1 ? '' : 's'));
      const off = CT() ? CT().offset() : 0; if (off) bits.push('Phone clock is off by ' + CT().span(Math.abs(off)) + ': using the server time');
    }
    if (L.on.fire) bits.push(src.fires === false ? 'Fires: unavailable' : n('fire') + ' fire' + (n('fire') === 1 ? '' : 's'));
    el.innerHTML = `<small>${h ? esc(bits.join(' · ')) + ' nearby · updated ' + new Date(h.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : 'Road and fire data load when you have signal.'}</small><small>Road data: Caltrans, CHP · Fires: NIFC. Always ride to the conditions you see.</small>`;
  }
  function openPan(v) { L.open = v; if (!host) { pan.hidden = !v; document.body.classList.toggle('ly-open', v); } panelUI(); }
  btn.onclick = () => { tap(); openPan(!L.open); };
  if (host) window.addEventListener('viciniti:layers', (e) => openPan(!!e.detail));
  else $('#ly-x').onclick = () => { tap(); openPan(false); };
  $$('[data-ly]', pan).forEach((b) => (b.onclick = (e) => { e.preventDefault(); tap(); const k = b.dataset.ly; L.on[k] = !L.on[k]; saveOn(); panelUI(); if (k === 'roads' || k === 'fire') hazFetch(true); draw(); }));
  $$('[data-pin]', pan).forEach((b) => (b.onclick = () => { if (b.disabled) return; tap(); b.disabled = true; setTimeout(() => (b.disabled = false), 3000); if (!L.on.pins) { L.on.pins = true; saveOn(); panelUI(); } dropPin(b.dataset.pin).then(draw); }));
  const step = S.units === 'kmh' ? 10000 : 10 * MI;
  $('#ly-tkm').onclick = () => { tap(); const was = F.tank; F.tank = Math.max(step * 3, F.tank - step); F.left = Math.max(0, F.left - (was - F.tank)); saveFuel(); panelUI(); };
  $('#ly-tkp').onclick = () => { tap(); F.tank = Math.min(step * 60, F.tank + step); saveFuel(); panelUI(); };
  $('#ly-fill').onclick = () => { tap(); F.left = F.tank; F.sentAt = 0; saveFuel(); panelUI(); toast('⛽ TANK FULL · ' + fmt(F.left) + ' OF RANGE', 2000); L.warned.delete('fuel' + meId()); };
  $('#ly-clr').onclick = () => { tap(); if (!confirm('Clear the hazard pins and no-signal spots saved on this phone?')) return; lsSet('lyPins', []); for (const k of Object.keys(SIG)) delete SIG[k]; pend.clear(); saveSig(); draw(); toast('CLEARED', 1500); };

  /* ================= heartbeat ================= */
  let n = 0;
  function tick() {
    n++;
    try { trailTick(); fuelTick(); sigTick(); } catch (e) { console.warn('layers tick', e); }
    try { if (L.on.roads || L.on.fire) { hazFetch(false); hazWarn(); } if (L.on.pins) pinWarn(); } catch (e) { console.warn('layers warn', e); }
    try { draw(); } catch (e) { console.warn('layers draw', e); }
    if (L.open && n % 2 === 0) panelUI();
  }
  setInterval(tick, 2000);
  setTimeout(tick, 1500);
  L.set = (k, v) => { L.on[k] = !!v; saveOn(); try { panelUI(); } catch (_) {} draw(); };   // js/mapview.js: SATELLITE view
  L.draw = draw; L.fetch = () => hazFetch(true); L.fuel = F; L.sig = SIG; L.pins = pins; L.drop = dropPin;
})();
