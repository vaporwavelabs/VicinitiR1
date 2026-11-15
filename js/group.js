/* ===== VICINITI group: everyone who joined a ride can see, message and alert each other =====
   - Chat for every rider (it used to open for the host only), from a button under the profile button.
   - Quick alerts (need gas, pulling over, hazard, slow down, wait up, all good): one tap, and every other rider gets a
     banner with the sender's name and distance, a spoken call-out and a buzz.
   - Riders and the meet spot are drawn on the map as soon as someone is in the ride, not only once it is rolling.
   - A note when someone joins.
   Messages and alerts travel as the app's existing 'message' ride event; an alert just carries an extra `alert` key. */
(function () {
  'use strict';
  const V = window.__V, U = window.UI2; if (!V || !U || window.Group) return;
  const S = V.S, dev = document.getElementById('device'); if (!dev) return;
  const $ = (q, r) => (r || document).querySelector(q), $$ = (q, r) => Array.from((r || document).querySelectorAll(q));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const tap = () => { try { V.fx('tap'); } catch (_) {} };
  const toast = (t, ms) => { try { V.toast(t, ms); } catch (_) {} };
  const fmt = (m) => { try { return V.fmtDist(m).toUpperCase(); } catch (_) { return Math.round(m) + ' M'; } };
  const D2R = Math.PI / 180;
  const dist = (a, b) => { const x = Math.sin((b.lat - a.lat) * D2R / 2) ** 2 + Math.cos(a.lat * D2R) * Math.cos(b.lat * D2R) * Math.sin((b.lng - a.lng) * D2R / 2) ** 2; return 12742000 * Math.asin(Math.min(1, Math.sqrt(x))); };
  const ALERTS = {
    gas: { icon: '⛽', label: 'NEED GAS', say: 'needs gas', color: '#f08a24' },
    stop: { icon: '🅿️', label: 'PULLING OVER', say: 'is pulling over', color: '#f08a24' },
    hazard: { icon: '⚠️', label: 'HAZARD AHEAD', say: 'reports a hazard ahead', color: '#ef4444' },
    slow: { icon: '🐢', label: 'SLOW DOWN', say: 'says slow down', color: '#f08a24' },
    wait: { icon: '✋', label: 'WAIT FOR ME', say: 'says wait for me', color: '#f08a24' },
    // sent from the SOS menu (not listed in the chat's own row of alerts)
    lost: { icon: '🧭', label: 'I’M LOST', say: 'is lost', color: '#ef4444', sos: true },
    mech: { icon: '🔧', label: 'MECHANICAL ISSUE', say: 'has a mechanical issue', color: '#f08a24', sos: true },
    ok: { icon: '👍', label: 'ALL GOOD', say: 'is all good', color: '#b6d64a' }
  };
  const G = window.Group = { open: false, seen: new Set(), rideId: null, members: null, lastRead: 0, drawn: false };

  /* ---------- DOM ---------- */
  const SV = `viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'`;
  const btn = document.createElement('button'); btn.type = 'button'; btn.id = 'gc-btn'; btn.hidden = true; btn.setAttribute('aria-label', 'Ride chat and alerts');
  btn.innerHTML = `<svg ${SV}><path d='M4 5.500h16v10.500H10l-5 4v-4H4z'/></svg><i id='gc-n' hidden>0</i>`;
  const pan = document.createElement('div'); pan.id = 'gc-pan'; pan.hidden = true;
  pan.innerHTML = `<div class='gc-h'><b id='gc-title'>RIDE CHAT</b><button type='button' id='gc-x' aria-label='Close chat'>✕</button></div>
<div class='gc-vis'><div><b>MY LOCATION</b><small id='gc-vis-t'></small></div><button type='button' id='gc-vis-b' role='switch' aria-checked='true' aria-label='Share my location with this ride'><i></i></button></div>
<div class='gc-alerts' role='group' aria-label='Send an alert to the group'>${Object.entries(ALERTS).filter(([, a]) => !a.sos).map(([k, a]) => `<button type='button' data-al='${k}'><span>${a.icon}</span>${a.label}</button>`).join('')}</div>
<div class='gc-list' id='gc-list' role='log' aria-live='polite'></div>
<div class='gc-in'><input id='gc-text' maxlength='240' autocomplete='off' enterkeyhint='send' placeholder='Message the group' aria-label='Message the group'><button type='button' id='gc-send'>SEND</button></div>`;
  const ban = document.createElement('div'); ban.id = 'gc-ban'; ban.hidden = true; ban.setAttribute('role', 'alert');
  ban.innerHTML = `<span class='gc-bi' id='gc-bi'></span><div class='gc-bt'><b id='gc-bw'></b><small id='gc-bs'></small></div><button type='button' id='gc-bshow'>SHOW</button><button type='button' id='gc-bx' aria-label='Dismiss'>✕</button>`;
  const loc = document.createElement('button'); loc.type = 'button'; loc.id = 'gc-me'; loc.setAttribute('aria-label', 'Back to my location');
  loc.innerHTML = `<svg ${SV}><circle cx='12' cy='12' r='3.200' fill='currentColor' stroke='none'/><circle cx='12' cy='12' r='7.500'/><path d='M12 2v3M12 19v3M2 12h3M19 12h3'/></svg>`;
  // shown in a group ride while you are outside the radius: one tap routes you to the group
  const navb = document.createElement('button'); navb.type = 'button'; navb.id = 'gc-nav'; navb.hidden = true; navb.textContent = 'NAVIGATE TO VICINITI';
  dev.append(btn, pan, ban, loc, navb);
  const LIST = $('#gc-list'), TXT = $('#gc-text');

  /* ---------- who and what ---------- */
  const inGroup = () => !!S.ride && !S.solo;
  const meId = () => S.user && S.user.id;
  const first = (id) => { const m = S.members.get(id), n = (m && m.profile && m.profile.display_name) || (id === meId() ? 'You' : 'Rider'); return n.split(' ')[0]; };
  const riders = () => [...S.members.values()].filter((m) => m.status !== 'left' && m.role !== 'spectator');
  const feed = () => (Array.isArray(S.feed) ? S.feed : []);
  const tOf = (e) => new Date(e.created_at || Date.now()).getTime();
  const line = (e) => {
    const p = e.payload || {};
    return { message: p.text || '', on_way: 'is on the way', late: 'is running late' + (p.minutes ? ' (' + p.minutes + ' min)' : ''), cancel: 'can’t make it', check_in: 'checked in at the meet spot', reminder: p.text || 'Roll out soon', ride_updated: p.text || 'Ride updated' }[e.type] || '';
  };

  /* ---------- sending ---------- */
  async function send(payload) {
    if (!inGroup() || !meId()) return toast('Join a ride to message the group');
    if (S.demo) { feed().unshift({ id: 'l' + Date.now(), type: 'message', user_id: meId(), payload, created_at: new Date().toISOString() }); if (!Array.isArray(S.feed)) S.feed = feed(); render(true); return; }
    try { const { error } = await V.event('message', payload); if (error) throw error; }
    catch (e) { console.warn('send', e); toast(navigator.onLine === false ? 'No signal. Message not sent.' : 'Couldn’t send. Try again.', 3000); }
  }
  G.alert = (k) => { const a = ALERTS[k]; if (!a || !inGroup() || !meId()) return false; send({ text: a.icon + ' ' + a.label, alert: k }); return true; };
  const sendText = () => { const t = TXT.value.trim().slice(0, 240); if (!t) return; TXT.value = ''; tap(); send({ text: t }); };
  $('#gc-send').onclick = sendText;
  TXT.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); sendText(); } });
  $$('.gc-alerts button', pan).forEach((b) => (b.onclick = () => {
    const k = b.dataset.al, a = ALERTS[k]; if (b.disabled) return; tap();
    // a short lock stops a gloved double tap sending the alert twice
    b.disabled = true; setTimeout(() => (b.disabled = false), 4000);
    send({ text: a.icon + ' ' + a.label, alert: k }); toast('ALERT SENT: ' + a.label, 1800);
  }));

  /* ---------- chat panel ---------- */
  function render(force) {
    if (!G.open) return;
    const items = feed().filter((e) => line(e)).slice(0, 80).reverse(), sig = items.length + ':' + (items.length ? items[items.length - 1].id : '');
    $('#gc-title').textContent = 'RIDE CHAT · ' + riders().length + ' RIDER' + (riders().length === 1 ? '' : 'S');
    if (!force && sig === G.sig) return; G.sig = sig;
    LIST.innerHTML = items.length ? items.map((e) => {
      const mine = e.user_id === meId(), al = e.payload && ALERTS[e.payload.alert], sys = e.type !== 'message' || !!(e.payload && e.payload.joined), time = new Date(tOf(e)).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      if (sys) return `<div class='gc-sys'>${esc(e.type === 'reminder' || e.type === 'ride_updated' ? line(e) : (mine ? 'You' : first(e.user_id)) + ' ' + (e.payload && e.payload.joined ? 'joined the ride' : line(e)))} · ${time}</div>`;
      return `<div class='gc-m${mine ? ' me' : ''}${al ? ' al' : ''}'${al ? ` style='--ac:${al.color}'` : ''}><small>${mine ? 'You' : esc(first(e.user_id))} · ${time}</small><p>${esc(line(e))}</p></div>`;
    }).join('') : `<div class='gc-empty'>No messages yet. Say hello, or tap an alert above to flag the whole group.</div>`;
    LIST.scrollTop = LIST.scrollHeight;
    G.lastRead = Date.now(); try { localStorage.setItem('gcRead:' + S.ride.id, String(G.lastRead)); } catch (_) {}
  }
  function show(v) {
    G.open = v; pan.hidden = !v; document.body.classList.toggle('gc-open', v);
    if (v) { G.sig = null; render(true); badge(); } else TXT.blur();
  }
  btn.onclick = () => { tap(); show(!G.open); };
  $('#gc-x').onclick = () => { tap(); show(false); };
  function badge() {
    const n = G.open ? 0 : feed().filter((e) => line(e) && e.user_id !== meId() && tOf(e) > G.lastRead).length, b = $('#gc-n');
    b.hidden = !n; b.textContent = n > 9 ? '9+' : String(n); btn.classList.toggle('new', n > 0);
  }

  /* ---------- incoming alerts ---------- */
  let banT = 0;
  // relative luminance of a #rrggbb colour, to pick dark or white type for the banner
  const lum = (c) => { const m = /^#([0-9a-f]{6})$/i.exec(String(c || '')); if (!m) return 0; const n = parseInt(m[1], 16), f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(n >> 16) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255); };
  function raise(o) {
    $('#gc-bi').textContent = o.icon; $('#gc-bw').textContent = o.title; $('#gc-bs').textContent = o.sub || '';
    ban.style.setProperty('--ac', o.color); ban.classList.toggle('lite', lum(o.color) > 0.45); ban.hidden = false; ban.dataset.uid = o.uid || ''; ban.dataset.kind = o.kind || ''; $('#gc-bshow').hidden = !(o.uid && V.posOf && V.posOf(o.uid));
    clearTimeout(banT); banT = setTimeout(() => (ban.hidden = true), 14000);
    if (o.say) { try { if (o.cue && V.cue) V.cue(o.cue, o.say); else V.say(o.say); } catch (_) {} }   // o.cue: voice-pack clip played instead of the line (js/piper.js)
    try { navigator.vibrate && navigator.vibrate(o.color === '#ef4444' ? [300, 100, 300, 100, 300] : [160, 80, 160]); } catch (_) {}
  }
  function banner(e, a) {
    const p = V.posOf && V.posOf(e.user_id), d = p && S.me && p.lat != null ? dist(S.me, p) : null;
    raise({ icon: a.icon, title: first(e.user_id).toUpperCase() + ': ' + a.label, sub: d != null ? fmt(d) + ' FROM YOU' : 'LOCATION NOT SHARED YET', color: a.color, uid: e.user_id, say: first(e.user_id) + ' ' + a.say, cue: e.payload.alert === 'hazard' ? 'hazard' : null });
  }
  $('#gc-bx').onclick = () => { ban.hidden = true; };
  // alerts raised by the app itself: a rider fell behind, or a rider's phone went quiet
  window.addEventListener('viciniti:alert', (ev) => { const o = ev.detail || {}; if (o.clear) { if (ban.dataset.uid === o.clear && ban.dataset.kind === 'behind') ban.hidden = true; return; } if (o.title) raise(o); });
  $('#gc-bshow').onclick = () => {
    tap(); ban.hidden = true; const p = V.posOf && V.posOf(ban.dataset.uid), m = S.map && S.map.map; if (!p || !m) return;
    try { S.camFree = true; if (S.map.showBoth && S.me) S.map.showBoth(p.lat, p.lng, 90); else m.easeTo({ center: [p.lng, p.lat], zoom: 15.5, duration: 700 }); } catch (_) {}
  };

  /* ---------- riders on the map before the ride is rolling ---------- */
  const riding = () => document.body.classList.contains('riding');
  function mapRiders() {
    const M = S.map; if (!M || !M.setMarkers) return;
    if (!inGroup()) { if (G.drawn || G.hadRide) { try { M.setMarkers([]); M.setMeetingSpot(null); } catch (_) {} G.drawn = false; G.hadRide = false; } return; }   // out of the ride: nothing of it stays on the map
    G.hadRide = true;
    // once the ride session is running (ride view, roll call, lobby of a live ride) the app draws its own markers and owns the camera
    if (S.tick || riding() || (window.Radial && window.Radial.on)) { G.drawn = false; return; }
    const lead = S.ride.host_id, marks = [];
    for (const m of riders()) {
      const p = S.positions.get(m.user_id); if (!p || p.lat == null || m.user_id === meId()) continue;
      const quiet = !!(V.seen && V.seen.isStale(m.user_id));
      marks.push({ id: m.user_id, lat: p.lat, lng: p.lng, label: first(m.user_id) + (m.user_id === lead ? ' ★' : '') + (V.seen ? V.seen.pinTag(m.user_id) : ''), color: quiet ? '#8a8f9c' : m.user_id === lead ? '#b6d64a' : m.rsvp === 'checked_in' ? '#b6d64a' : '#f08a24', av: (m.profile && m.profile.avatar) ?? null, stale: quiet });
    }
    try {
      M.setMarkers(marks); const r = S.ride;
      if (r.meeting_lat != null) M.setMeetingSpot(r.meeting_lat, r.meeting_lng, r.meeting_label || 'MEET');
      // first look at a ride: bring the meet spot into view once
      if (G.fitFor !== r.id && M.map && typeof maplibregl !== 'undefined' && (r.meeting_lat != null || marks.length)) {
        G.fitFor = r.id; const b = new maplibregl.LngLatBounds(); let n = 0; const add = (lng, lat) => { b.extend([lng, lat]); n++; };
        if (r.meeting_lat != null) add(r.meeting_lng, r.meeting_lat); marks.forEach((k) => add(k.lng, k.lat)); if (S.me && S.me.lat != null) add(S.me.lng, S.me.lat);
        S.camFree = true;
        if (n > 1) M.map.fitBounds(b, { padding: { top: 110, bottom: 190, left: 60, right: 80 }, maxZoom: 15, pitch: 0, bearing: 0, duration: 800 });
        else M.map.easeTo({ center: b.getCenter(), zoom: 14.5, pitch: 0, bearing: 0, duration: 800, u2raw: true });
      }
    } catch (_) {}
    G.drawn = true;
  }

  /* ---------- my visibility ---------- */
  const hideKey = () => 'hideLoc:' + S.ride.id;
  const tm = (ms) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  function visState() {
    const me = S.members.get(meId()), from = V.visFrom ? V.visFrom(S.ride) : 0;
    if (me && me.rsvp === 'cancelled') return { on: false, lock: true, text: 'Off. You cancelled, so your location isn’t shared.' };
    if (V.mustShare && V.mustShare()) return { on: true, lock: true, text: S.ride.status === 'live' ? 'Required while the ride is rolling.' : from ? 'Required since check-in (' + tm(from) + ').' : 'Required for this ride.' };
    const hidden = localStorage.getItem(hideKey()) === '1';
    return { on: !hidden, lock: false, text: hidden ? 'Hidden from the ride' + (from ? ' until check-in at ' + tm(from) + '.' : '.') : 'Riders in this ride can see where you are' + (from ? '. Required from ' + tm(from) + '.' : '.') };
  }
  function visUI() {
    const v = visState(), b = $('#gc-vis-b'); $('#gc-vis-t').textContent = v.text; b.setAttribute('aria-checked', String(v.on)); b.classList.toggle('on', v.on); b.disabled = v.lock; b.classList.toggle('lock', v.lock);
    loc.classList.toggle('hid', !v.on);
    // the moment sharing becomes required for someone who had it off, tell them once
    if (G.wasHidden && v.on && v.lock) toast('CHECK-IN TIME: YOUR LOCATION IS NOW SHARED WITH THE RIDE', 4500);
    G.wasHidden = !v.on && !v.lock;
  }
  $('#gc-vis-b').onclick = async () => {
    const v = visState(); if (v.lock) return; tap();
    const on = !v.on;
    if (S.demo || !V.setVisible) { try { localStorage.setItem(hideKey(), on ? '0' : '1'); } catch (_) {} } else if (!(await V.setVisible(on))) return visUI();
    toast(on ? 'YOUR LOCATION IS VISIBLE TO THE RIDE' : 'YOUR LOCATION IS HIDDEN FROM THE RIDE', 2200); visUI();
  };

  /* ---------- back to my location ---------- */
  loc.onclick = () => {
    tap(); if (!S.me || S.me.lat == null) return toast('WAITING FOR GPS', 1500);
    if (window.Radial && window.Radial.on && window.Radial.showMap) window.Radial.showMap();   // leave the roll call disc for the plain map
    S.camFocus = null; S.ovFocus = null; S.camFree = false;
    const m = S.map && S.map.map; if (!m) return;
    try { if (S.tick && V.applyCam) V.applyCam(true); else m.easeTo({ center: [S.me.lng, S.me.lat], zoom: Math.max(m.getZoom(), 15.5), duration: 700 }); } catch (_) {}
  };

  /* ---------- outside the radius: check-in is blocked and a way back is offered ---------- */
  const until = (f, ms) => new Promise((res) => { const t0 = Date.now(), id = setInterval(() => { if (f() || Date.now() - t0 > ms) { clearInterval(id); res(!!f()); } }, 200); });
  function gateUI() {
    let gate = null; try { gate = V.checkInGate && V.checkInGate(); } catch (_) {}
    const here = document.getElementById('btn-here'), me = S.members.get(meId()), cancelled = !!me && me.rsvp === 'cancelled';
    if (here) { const far = !!gate && !gate.ok; here.classList.toggle('far', far); const t = far ? (gate.far ? 'TOO FAR TO CHECK IN · ' + fmt(gate.d) : 'WAITING FOR GPS') : 'I’M HERE'; if (here.textContent !== t) here.textContent = t; }
    const T = S.target, toGroup = !!T && (T.kind === 'meet' || T.kind === 'leader');
    const show = !!gate && !!gate.far && !cancelled && !toGroup && !document.body.classList.contains('sr-navon') && !document.body.classList.contains('sr-sumon');
    navb.hidden = !show; G.gate = gate;
  }
  navb.onclick = async () => {
    const gate = G.gate; if (!gate || !gate.ref || navb.disabled) return; tap(); navb.disabled = true;
    try {
      const r = S.ride, atMeet = gate.what === 'meet spot';
      const t = atMeet ? { lat: r.meeting_lat, lng: r.meeting_lng, label: r.meeting_label || 'MEET SPOT', kind: 'meet' } : { lat: gate.ref.lat, lng: gate.ref.lng, label: 'LEADER', kind: 'leader' };
      if (window.Radial && window.Radial.on && window.Radial.showMap) window.Radial.showMap();
      // turn-by-turn runs in the ride view, so open it first if the rider is still in the lobby
      if (!S.tick && V.startRideUI) { const last = S.me && S.me.lat != null ? Object.assign({}, S.me) : null; await V.startRideUI(); if (last && !(S.me && S.me.lat != null)) S.me = last; }
      if (!(await until(() => S.me && S.me.lat != null && S.map, 15000))) return toast('No GPS fix yet. Try again in a moment.', 3000);
      if (V.navTo && t.kind !== 'leader') { V.navTo(t); return; } await V.setTarget(t); S.camFree = false; try { V.applyCam(true); } catch (_) {}
      toast(atMeet ? 'ROUTE TO THE MEET SPOT' : 'ROUTE TO THE LEADER', 2200);
    } catch (e) { console.warn('navigate to group', e); toast('Couldn’t start the route. Try again.', 3000); }
    finally { navb.disabled = false; gateUI(); }
  };

  /* ---------- heartbeat ---------- */
  function tick() {
    const on = inGroup(); btn.hidden = !on; document.body.classList.toggle('gc-on', on);
    if (!on) { if (G.open) show(false); ban.hidden = true; navb.hidden = true; G.rideId = null; G.members = null; mapRiders(); return; }
    const first_ = G.rideId !== S.ride.id;
    if (first_) { G.rideId = S.ride.id; G.seen = new Set(); G.members = null; G.t0 = Date.now(); G.lastRead = +(localStorage.getItem('gcRead:' + S.ride.id) || 0) || Date.now(); }
    // new feed entries: alerts from other riders raise the banner (old ones, loaded with the ride, do not replay)
    for (const e of feed()) {
      if (G.seen.has(e.id)) continue; G.seen.add(e.id);
      const a = e.payload && ALERTS[e.payload.alert];
      if (a && e.user_id !== meId() && tOf(e) > G.t0 - 5000 && Date.now() - tOf(e) < 120000) banner(e, a);
    }
    // someone new in the ride
    const ids = new Set(riders().map((m) => m.user_id));
    if (G.members) {
      for (const id of ids) {
        if (G.members.has(id) || id === meId()) continue;
        if (S.ride.host_id === meId()) raise({ icon: '👋', title: first(id).toUpperCase() + ' JOINED THE RIDE', sub: ids.size + ' RIDER' + (ids.size === 1 ? '' : 'S') + ' NOW', color: '#b6d64a', uid: id, say: feed().some((e) => e.user_id === id && e.payload && e.payload.joined && Date.now() - tOf(e) < 8000) ? '' : first(id) + ' joined the ride', cue: 'new_rider' });   // the app already reads the join note aloud when it arrives
        else toast(first(id).toUpperCase() + ' JOINED THE RIDE', 3000);
      }
    }
    G.members = ids;
    try { V.syncShare && V.syncShare(); } catch (_) {}
    visUI(); gateUI(); render(); badge(); mapRiders();
  }
  setInterval(tick, 1000);
  tick();
})();
