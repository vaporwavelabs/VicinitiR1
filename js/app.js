/* app.js — Ridanza: group ride app. Supabase backend + Protomaps offline map + cluster skins. */
(() => {
  'use strict';
  const SUPABASE_URL = 'https://ylcklrqefdgrvophdacx.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_ozxagwXFLK0sF90rfKX6wA_lKCFE-D5';
  /* "Remember me": with it on (the default) the sign-in is kept on this phone until the rider signs out; with it off it
     lives only for this browser session and is gone when the app or tab is closed. */
  const rememberOn = () => { try { return localStorage.getItem('rememberMe') !== '0'; } catch (_) { return true; } };
  const authStore = {
    getItem: (k) => { try { return sessionStorage.getItem(k) ?? localStorage.getItem(k); } catch (_) { return null; } },
    setItem: (k, v) => { try { if (rememberOn()) { localStorage.setItem(k, v); sessionStorage.removeItem(k); } else { sessionStorage.setItem(k, v); localStorage.removeItem(k); } } catch (_) {} },
    removeItem: (k) => { try { localStorage.removeItem(k); sessionStorage.removeItem(k); } catch (_) {} }
  };
  const sb = window.supabase ? supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { storage: authStore } }) : null;
  // stored settings can be damaged or hand-edited; never let a bad value stop the app from starting
  const lsJSON = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); if (v == null) return d; return Array.isArray(d) === Array.isArray(v) && typeof v === 'object' ? v : d; } catch (_) { return d; } };
  // colours come from the database and are written into style attributes: accept plain hex only
  const safeColor = (c) => (/^#[0-9a-f]{3,8}$/i.test(String(c || '')) ? c : '#8a8f9c');
  const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
  const Geo = OfflineMap.Geo;

  const GROUP_COLORS = ['#e5322d', '#f2a81d', '#b6d64a', '#2f8cff', '#9b59ff', '#ff4fd8', '#00c2c7', '#8a8f9c'];
  const RSVP_TXT = { going: 'GOING', on_way: 'ON THE WAY', late: 'RUNNING LATE', cancelled: 'CAN\'T MAKE IT', checked_in: 'CHECKED IN', maybe: 'MAYBE' };
  const RSVP_COL = { going: 'var(--dim)', on_way: 'var(--ok)', late: 'var(--warn)', cancelled: 'var(--bad)', checked_in: 'var(--blue)', maybe: 'var(--warn)' };
  const S = {
    user: null, profile: null, ride: null, members: new Map(), positions: new Map(), me: null,
    skin: localStorage.getItem('skin') || 'sport', units: localStorage.getItem('units') || 'mph',
    demo: false, watch: null, channel: null, map: null, skinEl: null, skinObj: null,
    trip: 0, top: 0, speedSum: 0, speedN: 0, startedAt: 0, lastPos: null, lastUpsert: 0,
    sos: null, left: false, rollcall: null, responses: new Set(), wake: null, prevScreen: 'home', solo: false, track: [], groups: new Map(), feed: [], remindedFor: null, lobbyWatch: null, lastLobbyUp: 0, battery: null,
  };
  const ROLE_COLORS = { host: '#b6d64a', subhost: '#9fff3c', medic: '#ff5a28', mechanic: '#ffd23c', sweep: '#b06cff', rider: '#2aa7ff', spectator: '#888' };
  const STATUS_COLORS = { synced: '#b6d64a', mild_warning: '#ffd23c', at_risk: '#ff9f1a', critical: '#ff4040', lost: '#ff4040', missing: '#ff4040', distress: '#ff0040', left: '#555' };

  /* ---------- utils ---------- */
  /* Pop-ups sit just ABOVE the menu tab at the bottom (not over the map's middle) and have an X to close them.
     --pop-b is how far up that is: the top of the menu sheet, measured, so it follows the sheet as it opens and closes. */
  const popBottom = () => { const sh = document.getElementById('sheet'), vh = window.innerHeight; let b = 16;
    if (sh && sh.offsetParent !== null) { const r = sh.getBoundingClientRect(); if (r.height && r.top < vh) b = vh - r.top + 12; }
    b = Math.max(16, Math.min(b, vh - 200)); document.documentElement.style.setProperty('--pop-b', Math.round(b) + 'px');
    // a warning sign showing there too: the message sits just above it, never on top of its X
    const w = document.getElementById('sg-warn'), wh = w && !w.hidden ? w.offsetHeight + 10 : 0;
    document.documentElement.style.setProperty('--toast-b', Math.round(Math.min(b + wh, vh - 120)) + 'px'); };
  window.addEventListener('resize', popBottom); setInterval(popBottom, 700); setTimeout(popBottom, 0);
  const toast = (m, ms = 2500) => { const t = $('#toast'); popBottom();
    if (!t._x) { t._x = true; t.addEventListener('click', (e) => { if (e.target.closest('.t-x')) { clearTimeout(t._t); t.hidden = true; } }); }
    t.textContent = m; const x = document.createElement('button'); x.type = 'button'; x.className = 't-x'; x.setAttribute('aria-label', 'Close'); t.append(x);
    t.hidden = false; clearTimeout(t._t); t._t = setTimeout(() => (t.hidden = true), ms); };
  /* SOS, medical and rider down are always heard: they skip the VOICE switch and MUTE (js/piper.js does the same for its queue) */
  const crit = (k, o) => (window.Piper ? Piper.critical(k, o) : (o && o.prio >= 3) || /^(sos|medical|rider_down)$/.test(k || ''));
  // Every spoken line is the ONE voice the rider chose (js/piper.js). The phone's own voice is never used: if that file
  // has not loaded there is only the chime.
  const chimeOnly = (o) => { try { if (o && o.pre) Voice.sfx(o.pre); } catch (_) {} };
  const say = (m, o) => { const c = crit(null, o); if (!c && !$('#st-voice').checked) return; if (window.Piper) Piper.say(m, o); else chimeOnly(o); };
  /* voice pack (js/piper.js): the recorded clip `k` in the rider's language when it is there, the spoken line `m` when it is not.
     Every line goes through one queue, so a turn prompt never talks over an SOS. */
  const cue = (k, m, o) => { const c = crit(k, o); if (!c && !$('#st-voice').checked) return; if (window.Piper) Piper.cue(k, m, o); else chimeOnly(o); };
  // position uploads: one queue (js/overwatch.js) with time limits, back-off and send-when-back; straight to the database without it
  // a rider who has left the ride is not sharing with it any more: the server refuses their positions (seen in the logs as
  // a stream of 403s from a phone still in the lobby of a ride it had left), so they are not sent at all
  const leftThis = () => { const me = S.members && S.user ? S.members.get(S.user.id) : null; return !!(me && me.status === 'left') || (!!S.ride && S.leftRideId === S.ride.id); };
  const withState = (row) => (row && row.accuracy_m !== -1 && !('app_state' in row) ? Object.assign({ app_state: document.visibilityState === 'visible' ? 'active' : 'background' }, row) : row);
  const posSend = (row0) => { const row = withState(row0); return leftThis() ? Promise.resolve({ error: null, skipped: 'left' }) : window.Overwatch && Overwatch.sendPosition ? Overwatch.sendPosition(row) : sb.from('positions').upsert(row); };
  const pk = (base, meters) => (window.Piper ? Piper.key(base, meters) : null);
  const vline = (k, en) => (window.Piper && Piper.line ? Piper.line(k) || en : en);   // a voice line in the rider's language
  const code = (n) => { const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let s = ''; for (let i = 0; i < n; i++) s += a[Math.floor(Math.random() * a.length)]; return s; };
  const fmtDist = (m) => { if (m == null || isNaN(m)) return '—'; if (S.units === 'kmh') return m < 1000 ? Math.round(m) + ' m' : (m / 1000).toFixed(1) + ' km'; const ft = Geo.metersToFeet(m); return ft < 1000 ? Math.round(ft) + ' ft' : Geo.metersToMiles(m).toFixed(1) + ' mi'; };
  const fmtSpeed = (mps) => Math.round(S.units === 'kmh' ? mps * 3.6 : Geo.mpsToMph(mps));
  const unit = () => (S.units === 'kmh' ? 'km/h' : 'mph');
  const clock = () => { const d = new Date(); let h = d.getHours() % 12; if (!h) h = 12; return String(h).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
  const ampm = () => (new Date().getHours() < 12 ? 'AM' : 'PM');
  const distParts = (m) => { if (m == null || isNaN(m)) return ['—', '']; if (S.units === 'kmh') return m < 1000 ? [Math.round(m), 'm'] : [(m / 1000).toFixed(1), 'km']; const ft = Geo.metersToFeet(m); return ft < 1000 ? [Math.round(ft), 'ft'] : [Geo.metersToMiles(m).toFixed(1), 'mi']; };
  const compass = (h) => { if (h == null || isNaN(h)) return '—'; const d = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(h / 45) % 8]; return d + ' ' + Math.round(h) + '°'; };
  /* haptic + sound cues (vibration where supported, short tones everywhere) */
  let actx = null;
  function fx(kind) {
    const P = { tap: [[880, .04]], done: [[660, .09], [880, .09], [1175, .16]], create: [[523, .1], [659, .1], [784, .1], [1047, .22]], join: [[784, .09], [1047, .18]],
      start: [[392, .12], [523, .12], [659, .12], [784, .3]], end: [[784, .14], [659, .14], [523, .14], [392, .3]], solo: [[587, .1], [880, .22]], alert: [[988, .12], [740, .12], [988, .12], [740, .2]] }[kind] || [[880, .05]];
    const V = { tap: 12, done: [30, 40, 60], create: [40, 40, 40, 40, 90], join: [40, 50, 90], start: [80, 60, 80, 60, 200], end: [200, 80, 80], solo: [40, 60, 120], alert: [300, 100, 300, 100, 300] }[kind];
    try { navigator.vibrate && navigator.vibrate(V || 20); } catch (_) {}
    if (!$('#st-sounds')?.checked) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume();
      let t = actx.currentTime + 0.01;
      for (const [f, d] of P) { const o = actx.createOscillator(), g = actx.createGain(); o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.18, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + d); o.connect(g).connect(actx.destination); o.start(t); o.stop(t + d + 0.02); t += d * 0.85; }
    } catch (_) {}
  }
  /* avatars: 24 characters in one sprite (avatars.webp, 6 x 4) */
  const AV_N = 24;
  const avStyle = (i) => (i == null || i < 0) ? 'background-image:none;background-color:var(--line)' : `background-position:${(i % 6) * 20}% ${Math.floor(i / 6) * 100 / 3}%`;
  const avOf = (m) => m?.profile?.avatar ?? (m?.user_id === S.user?.id ? S.profile?.avatar : null);
  function avatarGrid(el, sel, onPick) {
    el.innerHTML = Array.from({ length: AV_N }, (_, i) => `<button class="av-pick${i === sel ? ' on' : ''}" data-av="${i}" aria-label="avatar ${i + 1}"><span class="av" style="${avStyle(i)}"></span></button>`).join('');
    el.querySelectorAll('[data-av]').forEach((b) => (b.onclick = () => { el.querySelectorAll('.av-pick').forEach((x) => x.classList.toggle('on', x === b)); onPick(+b.dataset.av); }));
  }
  function setTopAvatar() { const i = S.profile?.avatar; $('#top-av').hidden = i == null; $('#top-p').hidden = i != null; if (i != null) $('#top-av').setAttribute('style', avStyle(i)); }
  const nameOf = (id) => (S.members.get(id)?.profile?.display_name) || (id === S.user?.id ? 'You' : 'Rider');
  /* ---------- how fresh each rider's position is, their phone battery, and who has dropped back ---------- */
  S.behind = new Map(); S.lost = new Set(); S.seenLive = new Set(); S.farT = 0; S.gpsT = 0; S.linkGrace = 0; S.tickT = 0;
  const STALE_LIVE = 45e3, STALE_PRE = 120e3, LOST_MS = 120e3;
  const seenAt = (p) => (p ? p._rx || (p.recorded_at ? Date.parse(p.recorded_at) || 0 : 0) : 0);
  // age of the last report from a rider's phone; riders without a timestamp (the demo) count as live
  const ageOf = (id) => { if (id === S.user?.id) return 0; const p = S.positions.get(id); if (!p) return null; const t = seenAt(p); return t ? Math.max(0, Date.now() - t) : 0; };
  const isStale = (id) => { const a = ageOf(id); return a != null && a > (S.ride?.status === 'live' ? STALE_LIVE : STALE_PRE); };
  const agoTxt = (ms) => (ms < 90e3 ? '1 min ago' : ms < 3600e3 ? Math.round(ms / 60e3) + ' min ago' : ms < 86400e3 ? Math.round(ms / 3600e3) + ' hr ago' : 'over a day ago');
  const battOf = (id) => { const b = id === S.user?.id ? S.battery : S.positions.get(id)?.battery; return b == null || isNaN(b) ? null : Math.max(0, Math.min(1, +b)); };
  const battTxt = (id) => { const b = battOf(id); return b == null ? '' : '🔋' + Math.round(b * 100) + '%'; };
  // short tag for a map pin: how long ago a silent rider was last seen, otherwise a low battery
  const asleep = (id) => { const p = id === S.user?.id ? null : S.positions.get(id); return !!(p && p.app_state === 'background'); };
  const pinTag = (id) => { if (asleep(id) && isStale(id)) { const a = ageOf(id); return ' · app closed ' + (a < 3600e3 ? Math.max(1, Math.round(a / 60e3)) + 'm' : Math.round(a / 3600e3) + 'h'); } if (isStale(id)) { const a = ageOf(id); return ' · ' + (a < 3600e3 ? Math.max(1, Math.round(a / 60e3)) + 'm' : a < 86400e3 ? Math.round(a / 3600e3) + 'h' : Math.round(a / 86400e3) + 'd') + ' ago'; } const b = battOf(id); return b != null && b <= 0.2 ? ' · ' + battTxt(id) : ''; };
  // one extra line for rider lists: fell behind, last seen, battery
  const seenLine = (id) => { const bits = []; if (S.behind.has(id)) bits.push('<b class="sn-warn">FELL BEHIND</b>'); if (id !== S.user?.id && isStale(id)) bits.push(asleep(id) ? '<b class="sn-warn">APP CLOSED OR PHONE LOCKED · ' + agoTxt(ageOf(id)).toUpperCase() + '</b>' : '<b class="sn-warn">LAST SEEN ' + agoTxt(ageOf(id)).toUpperCase() + '</b>'); const b = battOf(id); if (b != null) bits.push('<span' + (b <= 0.2 ? ' class="sn-low"' : '') + '>' + battTxt(id) + '</span>'); return bits.length ? '<br><small class="seen">' + bits.join(' · ') + '</small>' : ''; };
  const firstOf = (id) => String(nameOf(id)).trim().split(/\s+/)[0];
  // banner with a "show on map" button (drawn by the group module)
  const alertUI = (o) => { try { window.dispatchEvent(new CustomEvent('viciniti:alert', { detail: o })); } catch (_) {} };
  // falling behind: stay past the radius for 8 s to count, come back inside 85% of it to clear, so it doesn't flap at the edge
  function behindStep(st, leadM, R, now) {
    if (!st.left) { if (leadM > R) { st.farT = st.farT || now; if (now - st.farT >= 8000) { st.left = true; return 'left'; } } else st.farT = 0; return null; }
    if (leadM < R * 0.85) { st.left = false; st.farT = 0; return 'rejoined'; }
    return null;
  }
  // keep reporting while standing still, so "last seen" means the phone went quiet and not that the rider stopped
  setInterval(() => {
    try {
      if (!S.ride || S.demo || S.solo || !S.user || !S.me || S.me.lat == null || !sb || document.visibilityState !== 'visible' || !shouldShareLobby()) return;
      const now = Date.now(), last = Math.max(S.lastUpsert || 0, S.lastLobbyUp || 0);
      if (!last || now - last < (S.tick ? 15000 : 40000) || now - Math.max(S.gpsT || 0, S.me.t || 0) > 120000) return;   // follows a real upload, and only while the GPS itself is still answering
      S.lastUpsert = S.lastLobbyUp = now;
      posSend({ ride_id: S.ride.id, user_id: S.user.id, lat: S.me.lat, lng: S.me.lng, speed_mph: Geo.mpsToMph(S.me.speed || 0), heading: S.me.heading ?? null, accuracy_m: S.me.acc ?? null, battery: S.battery, recorded_at: new Date().toISOString() }).then(() => {}, () => {});
    } catch (err) { console.warn(err); }
  }, 5000);
  // battery is known from the start (not only once a ride is rolling), so riders waiting at the meet show theirs too
  try { if (navigator.getBattery) navigator.getBattery().then((b) => { S.battery = b.level; b.addEventListener('levelchange', () => (S.battery = b.level)); }).catch(() => {}); } catch (_) {}
  window.addEventListener('online', () => (S.linkGrace = Date.now() + 20000));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') S.linkGrace = Date.now() + 20000; });
  /* GOING TO THE BACKGROUND (screen locked, another app): a phone's web app is stopped there and cannot send its
     position, so on the way out it tells the ride, in one request that is allowed to finish after the page is gone. The
     others then see "app closed" instead of a pin that silently turns grey (investigated 2026-11-26: a leader's phone
     went quiet in the lobby at 12:03 AM and looked "dropped off the map"). Back on screen, the next upload says active. */
  async function awayBeacon() {
    try {
      if (!S.ride || S.demo || S.solo || S.sim || !S.user || !S.me || S.me.lat == null || !sb || leftThis() || !shouldShareLobby() || Date.now() - (S.awaySent || 0) < 5000) return;
      S.awaySent = Date.now();
      const { data } = await sb.auth.getSession(); const tok = data && data.session && data.session.access_token; if (!tok) return;
      const row = { ride_id: S.ride.id, user_id: S.user.id, lat: S.me.lat, lng: S.me.lng, accuracy_m: S.me.acc ?? null, battery: S.battery, recorded_at: new Date().toISOString(), app_state: 'background' };
      fetch(SUPABASE_URL + '/rest/v1/positions?on_conflict=ride_id,user_id', { method: 'POST', keepalive: true, headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(row) }).catch(() => {});
    } catch (_) {}
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') awayBeacon(); else if (S.ride && !S.demo && !S.solo && !S.sim && S.user && S.me && S.me.lat != null && sb && shouldShareLobby() && !leftThis()) { S.lastUpsert = S.lastLobbyUp = Date.now(); window.Overwatch && Overwatch.wake && Overwatch.wake();   // back on screen: say so at once (active), the GPS follows
    posSend({ ride_id: S.ride.id, user_id: S.user.id, lat: S.me.lat, lng: S.me.lng, speed_mph: Geo.mpsToMph(S.me.speed || 0), heading: S.me.heading ?? null, accuracy_m: S.me.acc ?? null, battery: S.battery, recorded_at: new Date().toISOString(), app_state: 'active' }).then(() => {}, () => {}); } });
  addEventListener('pagehide', awayBeacon);

  /* ---------- screens ---------- */
  function go(name) {
    if (name === 'welcome') name = 'login';   // the log-in screen is the landing screen now
    const cur = $('.screen.active'); if (cur) S.prevScreen = cur.dataset.screen;
    $$('.screen').forEach((s) => s.classList.toggle('active', s.dataset.screen === name));
    if (name === 'create' && !S.crwHold) { try { crwReset(); } catch (_) {} }
    if (name !== 'create') { try { pvHide(); } catch (_) {} }   // the wizard's pins and route leave the map with it
    window.scrollTo(0, 0);
    document.body.classList.toggle('riding', name === 'ride');
    if (name === 'ride') setTimeout(() => S.map && S.map.resize(), 50);
    if (name === 'home') { refreshHome(); stopLobbyGps(); }
    if (name === 'rides') loadRides();
    if (name === 'profile') fillProfile();
    if (name === 'settings') fillSettings();
    if (name === 'riders') renderRiders();
    if (name === 'maps') fillMaps();
    if (name === 'join') initNearby();
    if (name === 'create' && !S.editing && !S.crwHold) resetCreateForm();   // (not after a save: the summary keeps what was entered)
  }
  $$('[data-go]').forEach((b) => b.addEventListener('click', () => go(b.dataset.go)));
  // the picture in the menu's top right corner (js/ui2.js); from the ride menu, BACK on the profile returns to the ride
  $('#btn-profile').onclick = () => { if (S.user && $('.screen.active')?.dataset.screen === 'ride') { try { menu(false); } catch (_) {} S.backTo = 'ride'; } go(S.user ? 'profile' : 'welcome'); };
  /* theme */
  const applyTheme = (t) => { if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme; const dark = t === 'dark' || (!t && matchMedia('(prefers-color-scheme: dark)').matches); document.querySelector('meta[name=theme-color]').content = dark ? '#1c1d21' : '#e4e6ea'; };
  applyTheme(localStorage.getItem('theme') || '');
  $('#btn-theme').onclick = () => { const cur = document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'); const next = cur === 'dark' ? 'light' : 'dark'; localStorage.setItem('theme', next); applyTheme(next); };

  /* ---------- auth ---------- */
  async function boot() {
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
    buildSkinButtons();
    if (!sb) { $('#w-status').textContent = 'OFFLINE'; return go('welcome'); }
    go('welcome'); // always show something right away
    try {
      const q = new URLSearchParams((location.hash || '').replace(/^#/, '') + '&' + (location.search || '').replace(/^\?/, '')), ec = q.get('error_code') || q.get('error');
      if (ec) {
        const why = (q.get('error_description') || ec).replace(/\+/g, ' '), expired = /expired|otp|invalid/i.test(ec + ' ' + why);
        setTimeout(() => setMsg('#li-err', expired ? 'That email link has expired or was already used. Tap “Forgot password?” or “Email me a sign-in link” to get a new one.' : 'That email link didn’t work (' + why + '). Try again.'), 300);
        setTimeout(() => history.replaceState(null, '', location.pathname), 2000);   // after the sign-in library has read the address
      }
    } catch (_) {}
    // Supabase rule: never await Supabase calls inside onAuthStateChange (it deadlocks) — defer them.
    sb.auth.onAuthStateChange((evt, session) => {
      S.user = session?.user || null;
      // the voice the rider last chose is kept with their account (js/piper.js takes it when it is newer than this phone's)
      try { if (S.user && window.Piper && Piper.adopt) Piper.adopt(S.user.user_metadata && S.user.user_metadata.voice); } catch (_) {}
      try { if (S.user && window.Search && Search.adoptPlaces) Search.adoptPlaces(S.user.user_metadata && S.user.user_metadata.places); } catch (_) {}   // saved places follow the account
      if (evt === 'PASSWORD_RECOVERY') { S.recovering = true; setTimeout(() => go('newpass'), 0); return; }
      if (evt === 'SIGNED_OUT') S.didLogin = false;
      setTimeout(async () => {
        if (S.recovering) return;
        if (S.user) { if (!S.didLogin) { S.didLogin = true; afterLogin(); } }
        else if (!S.demo) { go('welcome'); showInvite(); }
      }, 0);
    });
    try { const { data } = await sb.auth.getSession(); if (!data.session && !S.demo) go('welcome'); } catch (err) { console.warn(err); }
    window.addEventListener('online', () => $('#online-led').classList.add('on')); window.addEventListener('offline', () => $('#online-led').classList.remove('on'));
    $('#online-led').classList.toggle('on', navigator.onLine);
  }
  async function afterLogin() {
    try { await loadProfile(); } catch (err) { console.warn(err); }
    setTopAvatar(); syncPush();
    if (S.openRide) { const id = S.openRide; S.openRide = null; return enterRide(id); }
    if (!S.profile?.onboarded) return startOnboarding();
    if (S.openInvites) { S.openInvites = false; return go('rides'); }   // a new-ride notification was tapped
    const c = localStorage.getItem('pendingJoin'); if (c) { localStorage.removeItem('pendingJoin'); return askJoin(c); }
    if ($('.screen.active')?.dataset.screen !== 'ride') go('home');
  }
  /* A rider is in a ride only because they said so. Opening an invite link while signed in (or logging in from one) shows
     the ride and asks; nothing is joined until the rider says yes. (Signing up from an invite goes through setup, whose
     buttons already say they join the ride.) */
  async function askJoin(c) {
    let r = null; try { const { data } = await sb.rpc('ride_preview', { p_code: c }); r = data?.[0] || null; } catch (_) {}
    const q = r ? 'Join “' + (r.name || 'this ride') + '”' + (r.host_name ? ' with ' + r.host_name : '') + '?' : 'Join the ride with code ' + c + '?';
    if (!confirm(q)) { go('home'); return toast('Not joined. JOIN RIDE with code ' + c + ' whenever you like.', 5000); }
    return joinCode(c);
  }
  /* invite link: ?join=CODE shows the ride on the welcome screen, survives sign-up / email confirm */
  async function showInvite() {
    const c = localStorage.getItem('pendingJoin'); if (!c || !sb) return;
    $('#jn-code').value = c;
    const { data } = await sb.rpc('ride_preview', { p_code: c }); const r = data?.[0];
    if (!r) { localStorage.removeItem('pendingJoin'); $('#w-invite').hidden = true; return; }
    S.invite = { ...r, code: c };
    $('#w-invite').hidden = false; $('#w-inv-name').textContent = r.name; $('#w-inv-code').textContent = c;
    const row = (k, v) => v ? `<div class="lcd-row"><span>${k}</span><span>${esc(v)}</span></div>` : '';
    $('#w-inv-meta').innerHTML = row('DATE', r.scheduled_at ? new Date(r.scheduled_at).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }) : (r.status === 'live' ? 'Riding now' : 'Today'))
      + row('CHECK-IN', r.checkin_at && fmtT(r.checkin_at)) + row('ROLL OUT', r.scheduled_at && fmtT(r.scheduled_at))
      + row('MEET', r.meeting_label) + row('HOST', r.host_name) + row('RIDERS', String(r.riders));
    $('#w-signup').textContent = 'Sign Up to join this ride';
  }
  const redirectUrl = () => location.origin + location.pathname + (localStorage.getItem('pendingJoin') ? '?join=' + localStorage.getItem('pendingJoin') : '');

  /* ---------- onboarding: profile + avatar → maps → alerts (or skip and ride) ---------- */
  const OB = { av: null, center: null, miles: 25, ctl: null };
  const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent), standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  function startOnboarding() {
    const p = S.profile || {}; go('onboard'); obStep(1);
    // the name typed when signing up (kept with the account) when the profile does not have one yet
    const metaName = String((S.user && S.user.user_metadata && S.user.user_metadata.display_name) || '').trim();
    $('#ob-name').value = p.display_name && p.display_name !== 'Rider' ? p.display_name : metaName && metaName !== 'Rider' ? metaName : '';
    OB.av = p.avatar ?? Math.floor(Math.random() * AV_N); $('#ob-av').setAttribute('style', avStyle(OB.av));
    avatarGrid($('#ob-avatars'), OB.av, (i) => { OB.av = i; $('#ob-av').setAttribute('style', avStyle(i)); });
    $$('#ob-vehicle button').forEach((b) => b.classList.toggle('on', b.dataset.v === (p.vehicle_class || 'motorbike')));
    $('#ob-ecn').value = p.emergency_contact_name || ''; $('#ob-ecp').value = p.emergency_contact_phone || '';
    $('#ob-ios').hidden = !(isIOS && !standalone);
    $('#ob-skip').textContent = localStorage.getItem('pendingJoin') ? 'SKIP SETUP — JOIN THE RIDE' : 'SKIP SETUP — JUST RIDE';
  }
  function obStep(n) {
    [1, 2, 3].forEach((i) => ($('#ob-' + i).hidden = i !== n)); $$('.ob-steps i').forEach((x) => x.classList.toggle('on', +x.dataset.ob <= n)); window.scrollTo(0, 0);
    if (n === 2) obMapInit(); if (n === 3) updatePushUI(S.pushOn);
  }
  $$('#ob-vehicle button').forEach((b) => (b.onclick = () => $$('#ob-vehicle button').forEach((x) => x.classList.toggle('on', x === b))));
  async function saveObProfile() {
    const row = { id: S.user.id, display_name: $('#ob-name').value.trim() || S.profile?.display_name || 'Rider', avatar: OB.av, vehicle_class: $('#ob-vehicle .on').dataset.v,
      emergency_contact_name: $('#ob-ecn').value.trim() || null, emergency_contact_phone: $('#ob-ecp').value.trim() || null, updated_at: new Date().toISOString() };
    const priv = await savePrivate(row);
    const { error } = await sb.from('profiles').upsert(row); if (error) { toast(error.message); return false; }
    S.profile = { ...S.profile, ...row, ...priv }; setTopAvatar(); return true;
  }
  $('#ob-next1').onclick = async () => { if (!$('#ob-name').value.trim()) return toast('Add your rider name'); if (await saveObProfile()) obStep(2); };
  function obEstimate() { if (!OB.center) return; const e = OfflineMap.Areas.estimate(OB.center.lat, OB.center.lng, OB.miles); $('#ob-map-est').textContent = `about ${e.mb} MB · use Wi-Fi`; }
  function obMapInit() {
    const inv = S.invite;
    if (inv?.meeting_lat != null) { OB.center = { lat: inv.meeting_lat, lng: inv.meeting_lng, name: inv.meeting_label || inv.name }; $('#ob-map-area').textContent = ('AROUND ' + (inv.meeting_label || 'THE MEETING SPOT')).toUpperCase(); obEstimate(); return; }
    $('#ob-map-area').textContent = 'LOCATING…';
    navigator.geolocation.getCurrentPosition((p) => { OB.center = { lat: p.coords.latitude, lng: p.coords.longitude, name: 'Home area' }; $('#ob-map-area').textContent = 'AROUND YOU'; obEstimate(); },
      () => { $('#ob-map-area').textContent = 'LOCATION OFF — USE OTHER AREA'; }, { timeout: 10000, maximumAge: 60000 });
  }
  $$('#ob-radius button').forEach((b) => (b.onclick = () => { $$('#ob-radius button').forEach((x) => x.classList.toggle('on', x === b)); OB.miles = +b.dataset.r; obEstimate(); }));
  $('#ob-dl').onclick = async () => {
    if (!OB.center) return toast('Pick an area with OTHER AREA'); if (!navigator.onLine) return toast('Connect to the internet to download');
    OB.ctl = new AbortController(); $('#ob-dl').disabled = true;
    try {
      await OfflineMap.Areas.download({ lat: OB.center.lat, lng: OB.center.lng, miles: OB.miles, name: OB.center.name + ' · ' + OB.miles + ' mi' },
        (d, t, bytes) => { $('#ob-bar').style.width = (100 * d / t) + '%'; $('#ob-prog').textContent = `${Math.round(100 * d / t)}% · ${(bytes / 1048576).toFixed(1)} MB`; }, OB.ctl.signal);
      toast('Map saved — works with no signal'); obStep(3);
    } catch (e) { if (e.name !== 'AbortError') toast('Download failed — you can try later in MAPS'); }
    $('#ob-dl').disabled = false; OB.ctl = null;
  };
  $('#ob-other').onclick = () => { S.obReturn = true; go('maps'); };
  $('#ob-next2').onclick = () => obStep(3);
  $('#ob-push').onclick = () => enablePush();
  $('#ob-finish').onclick = () => finishOnboarding(false);
  $('#ob-skip').onclick = () => finishOnboarding(true);
  async function finishOnboarding(skipped) {
    if (OB.ctl) { toast('Map keeps downloading in MAPS later'); OB.ctl.abort(); }
    if (skipped && !$('#ob-1').hidden && $('#ob-name').value.trim()) await saveObProfile();
    await sb.from('profiles').update({ onboarded: true }).eq('id', S.user.id); S.profile = { ...S.profile, onboarded: true };
    const c = localStorage.getItem('pendingJoin'); if (c) { localStorage.removeItem('pendingJoin'); return joinCode(c); }
    fx('done');
    if (skipped) return $('#btn-just-ride').click();
    fx('done'); toast('You\'re all set 🏍️'); go('home');
  }

  /* ---------- push notifications ---------- */
  const VAPID = 'BJzqVlOT5r-FIKHx7UY9p_k_VPxTqSAe63MPDWYWo2PVmfLTAL2Wxri145KiJh5rD_4x-iJ7U2C0065ZgVhO3yo';
  const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const b64u = (s) => { const b = atob((s + '='.repeat((4 - s.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(b, (c) => c.charCodeAt(0)); };
  async function saveSub(sub) { const j = sub.toJSON(); await sb.from('push_subs').upsert({ user_id: S.user.id, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth }, { onConflict: 'endpoint' }); }
  async function enablePush() {
    if (S.demo || !S.user) return toast('Sign in to turn on alerts');
    if (!pushSupported()) { toast(isIOS && !standalone ? 'On iPhone: Share → Add to Home Screen, open Ridanza from there, then turn on alerts' : 'This browser can\'t show ride alerts', 6000); return false; }
    try {
      const perm = await Notification.requestPermission(); if (perm !== 'granted') { toast('Alerts are blocked — allow notifications for this site in settings', 5000); return false; }
      const reg = await navigator.serviceWorker.ready; let sub = await reg.pushManager.getSubscription();
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(VAPID) });
      await saveSub(sub); updatePushUI(true);
      reg.showNotification('Ridanza', { body: 'Ride alerts are on ✔', icon: 'icon-192.png', badge: 'badge-96.png', tag: 'vici-on' });
      return true;
    } catch (e) { toast('Could not turn on alerts: ' + e.message, 5000); return false; }
  }
  async function syncPush() {
    if (!pushSupported() || Notification.permission !== 'granted') return updatePushUI(false);
    try { const reg = await navigator.serviceWorker.ready; const sub = await reg.pushManager.getSubscription(); if (sub) { await saveSub(sub); updatePushUI(true); } else updatePushUI(false); } catch (_) { updatePushUI(false); }
  }
  function updatePushUI(on) {
    S.pushOn = !!on; $('#lb-push').hidden = S.pushOn || S.demo;
    $('#btn-pf-push').textContent = S.pushOn ? 'RIDE ALERTS ON ✔' : 'TURN ON RIDE ALERTS'; $('#ob-push').textContent = S.pushOn ? 'ALERTS ON ✔' : 'TURN ON ALERTS';
  }
  $('#lb-push').onclick = () => enablePush(); $('#btn-pf-push').onclick = () => enablePush();

  // the bot check's one-time token for this attempt (js/captcha.js); nothing when the check is not set up
  const capToken = (where) => (window.Captcha && Captcha.on ? Captcha.get(where) : Promise.resolve(undefined));
  const PRIV = ['emergency_contact_name', 'emergency_contact_phone', 'medical_notes'];
  // takes the private fields out of a profile row and saves them in the rider's own private record; returns them
  async function savePrivate(row) {
    const p = {}; for (const k of PRIV) if (k in row) { p[k] = row[k]; delete row[k]; }
    if (!Object.keys(p).length || S.demo) return p;
    try { await sb.from('profile_private').upsert(Object.assign({ id: S.user.id, updated_at: new Date().toISOString() }, p)); } catch (_) {}
    return p;
  }
  async function loadProfile() {
    let data = null;
    try { ({ data } = await sb.from('profiles').select('*').eq('id', S.user.id).maybeSingle()); } catch (err) { console.warn(err); }
    S.profile = data || { id: S.user.id, display_name: 'Rider', vehicle_class: 'motorbike' };
    // emergency contact and medical notes are kept apart, where only this rider can read them (db/2026-11-21-security-phase1.sql)
    try { const { data: pv } = await sb.from('profile_private').select('emergency_contact_name,emergency_contact_phone,medical_notes').eq('id', S.user.id).maybeSingle(); if (pv) Object.assign(S.profile, pv); } catch (_) {}
  }
  /* ---------- sign in / sign up: plain-language errors, one request at a time ---------- */
  const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
  const authMsg = (error) => {
    { const cm = window.Captcha && Captcha.msg ? Captcha.msg(error) : null; if (cm) return cm; }
    const m = String(error?.message || error || ''), c = error?.code;
    if (c === 'invalid_credentials' || /invalid login/i.test(m)) return 'Wrong email or password. If you have not made an account yet, tap “New here? Create an account” below. Already have one? Tap “Forgot password?” to reset it.';
    if (c === 'email_not_confirmed' || /not confirmed/i.test(m)) return 'This email isn’t confirmed yet. Tap “Email me a sign-in link” and open the link we send you.';
    // two different limits: one rider asking twice within a minute, and the app's own email limit (shared by everyone,
    // a few emails an hour until the project has its own email sender), which is not the rider's doing
    { const w = /only request this after (\d+) second/i.exec(m); if (w) return 'Please wait ' + w[1] + ' seconds, then try again.'; }
    if (c === 'over_email_send_rate_limit' || /rate limit/i.test(m)) return 'Ridanza can’t send more sign-up emails right now (it can only send a few each hour). Nothing is wrong with your details: please try again in about an hour.';
    if (c === 'user_already_exists' || /already registered/i.test(m)) return 'You already have an account with this email. Go back and Log In. Forgot the password? Tap “Forgot password?” on the log-in screen.';
    if (c === 'weak_password' || /password should/i.test(m)) return 'Pick a longer password (at least 6 characters).';
    if (/failed to fetch|network|load failed/i.test(m)) return 'No connection. Check your signal and try again.';
    return m || 'Something went wrong. Try again.';
  };
  const setMsg = (sel, text, ok) => { const e = $(sel); e.textContent = text || ''; e.classList.toggle('ok', !!ok && !!text); };
  // runs one auth request per button: shows progress, blocks double taps, never leaves the button stuck
  const authBtn = (sel, errSel, fn) => { const b = $(sel); b.onclick = async () => {
    if (b.disabled) return; if (!sb) return setMsg(errSel, 'No connection. Check your signal and try again.');
    const label = b.textContent; b.disabled = true; b.textContent = 'ONE MOMENT…'; setMsg(errSel, '');
    // a phone on patchy signal often drops the first request; one quiet retry saves the rider a 'No connection' for a blip
    const netErr = (e) => /failed to fetch|network|load failed/i.test(String((e && e.message) || e || ''));
    try { try { await fn(); } catch (err) { if (!netErr(err)) throw err; await new Promise((r) => setTimeout(r, 1500)); await fn(); } } catch (err) { console.warn(err); setMsg(errSel, authMsg(err)); } finally { b.disabled = false; b.textContent = label; }
  }; };
  const remBox = $('#li-rem');
  if (remBox) { remBox.checked = rememberOn(); try { const le = localStorage.getItem('lastEmail'); if (le && remBox.checked) $('#li-email').value = le; } catch (_) {} }
  // applied just before any sign-in from this screen, so the session lands in the right kind of storage
  const applyRemember = (email) => { try { const on = !remBox || remBox.checked; localStorage.setItem('rememberMe', on ? '1' : '0'); if (on && email) localStorage.setItem('lastEmail', email); else localStorage.removeItem('lastEmail'); } catch (_) {} };
  authBtn('#btn-login', '#li-err', async () => {
    const email = $('#li-email').value.trim(), password = $('#li-pass').value; applyRemember(email);
    if (!isEmail(email)) return setMsg('#li-err', 'Enter the email for your account.');
    if (!password) return setMsg('#li-err', 'Enter your password, or tap “Email me a sign-in link” to sign in without one.');
    const cap = await capToken('li');
    const { error } = await sb.auth.signInWithPassword(cap ? { email, password, options: { captchaToken: cap } } : { email, password });
    // a dropped connection comes back as an error object, not a throw: throw it so the retry above gets its one try
    if (error && /failed to fetch|network|load failed/i.test(String(error.message || ''))) throw error;
    if (error) setMsg('#li-err', authMsg(error));
    // a login that failed is most often a first-timer with no account yet: offer sign-up right there, with the email carried over
    $('#li-new').hidden = !(error && (error.code === 'invalid_credentials' || /invalid login/i.test(String(error.message || ''))));
  });
  $('#li-new').onclick = () => { const e = $('#li-email').value.trim(); $('#li-new').hidden = true; setMsg('#li-err', ''); go('signup'); try { if (e && $('#su-email')) $('#su-email').value = e; setTimeout(() => { const f = $('#su-name'); if (f && !f.value) f.focus(); }, 120); } catch (_) {} };
  authBtn('#btn-magic', '#li-err', async () => {
    const email = $('#li-email').value.trim(); if (!isEmail(email)) return setMsg('#li-err', 'Enter your email first.'); applyRemember(email);
    const cap = await capToken('li');
    const { error } = await sb.auth.signInWithOtp({ email, options: Object.assign({ emailRedirectTo: redirectUrl() }, cap ? { captchaToken: cap } : null) });
    if (error) return setMsg('#li-err', authMsg(error));
    setMsg('#li-err', 'Sign-in link sent to ' + email + '. Open it on this phone. Check spam if it isn’t there in a minute.', true);
  });
  // forgot password: its own screen, with the email already typed on the log-in screen carried over
  $('#li-forgot').onclick = () => { $('#fp-email').value = $('#li-email').value.trim(); setMsg('#fp-err', ''); go('forgot'); if (!$('#fp-email').value) setTimeout(() => $('#fp-email').focus(), 80); };
  authBtn('#btn-forgot', '#fp-err', async () => {
    const email = $('#fp-email').value.trim(); if (!isEmail(email)) return setMsg('#fp-err', 'Enter the email for your account.');
    const cap = await capToken('li');
    const { error } = await sb.auth.resetPasswordForEmail(email, Object.assign({ redirectTo: location.origin + location.pathname }, cap ? { captchaToken: cap } : null));
    if (error && /failed to fetch|network|load failed/i.test(String(error.message || ''))) throw error;
    if (error) return setMsg('#fp-err', authMsg(error));
    $('#li-email').value = email;
    setMsg('#fp-err', 'If ' + email + ' has a Ridanza account, a reset link is on its way. Open it on this phone to set a new password, and check spam if it isn’t there in a minute. No email? Then there is no account for that address yet: go back and tap Sign Up.', true);
  });
  // Enter / Go on the keyboard submits the form
  [['#li-email', '#btn-login'], ['#li-pass', '#btn-login'], ['#su-pass', '#btn-signup'], ['#np-pass2', '#btn-newpass'], ['#fp-email', '#btn-forgot']].forEach(([i, b]) => $(i)?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); $(b).click(); } }));
  $('#btn-newpass').onclick = async () => {
    const p = $('#np-pass').value, p2 = $('#np-pass2').value;
    if (p.length < 6) return ($('#np-err').textContent = 'Use at least 6 characters');
    if (p !== p2) return ($('#np-err').textContent = 'Passwords do not match');
    const { error } = await sb.auth.updateUser({ password: p });
    if (error) return ($('#np-err').textContent = authMsg(error));
    S.recovering = false; history.replaceState(null, '', location.pathname); toast('Password updated'); await loadProfile(); go('home');
  };
  authBtn('#btn-signup', '#su-err', async () => {
    const name = $('#su-name').value.trim() || 'Rider', email = $('#su-email').value.trim(), password = $('#su-pass').value;
    if (!isEmail(email)) return setMsg('#su-err', 'Enter a valid email address.');
    if (password.length < 6) return setMsg('#su-err', 'Pick a password with at least 6 characters.');
    const cap = await capToken('su');
    const { data, error } = await sb.auth.signUp({ email, password, options: Object.assign({ data: { display_name: name }, emailRedirectTo: redirectUrl() }, cap ? { captchaToken: cap } : null) });
    if (error) return setMsg('#su-err', authMsg(error));
    // For an email that already has an account the server answers "ok" with an empty identity list and sends nothing.
    if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      go('login'); $('#li-email').value = email; $('#li-pass').value = '';
      return setMsg('#li-err', 'You already have an account with this email. Log in here. Forgot the password? Tap “Forgot password?”.');
    }
    if (!data?.session) setMsg('#su-err', 'Almost there. We sent a confirmation link to ' + email + '. Open it on this phone to finish. Check spam if it isn’t there in a minute.', true);
  });
  // Sign-in is email only for now (password, emailed link, or password reset). Google/Facebook were removed until
  // those providers are set up in Supabase; see git history for the oauth() helper.
  // signing out during a ride under way says what it means first (the ride carries on without you)
  $('#btn-signout').onclick = async () => {
    const k = sessionKind(), name = S.ride ? '“' + (S.ride.name || 'this ride') + '”' : '';
    if (k === 'solo' && !confirm('You are on a solo ride.\n\nSign out? It ends and is saved to your rides.')) return;
    if (k === 'live' && !confirm(isMainLead(S.user?.id) ? 'You are leading ' + name + '.\n\nSign out? The ride carries on: your position stops, and after two minutes another rider stands in as leader.' : 'You are riding with ' + name + '.\n\nSign out? Your position stops, so the group sees you as quiet. Signing back in takes you back to the ride.')) return;
    if (k === 'solo') endSoloQuiet();
    await sb.auth.signOut(); S.demo = false; go('welcome'); };

  /* ---------- home ---------- */
  async function refreshHome() {
    $('#h-name').textContent = (S.profile?.display_name || 'DEMO').toUpperCase();
    try { const areas = await OfflineMap.Areas.list(); $('#h-map').textContent = areas.length ? areas.length + (areas.length === 1 ? ' AREA' : ' AREAS') + ' SAVED' : 'NONE — TAP MAPS'; } catch (_) {}
    navigator.geolocation.getCurrentPosition(() => ($('#h-gps').textContent = 'LOCKED'), () => ($('#h-gps').textContent = 'NO FIX'), { timeout: 8000 });
    if (!sb || !S.user) return;
    const { data } = await sb.from('ride_members').select('ride_id, rides!inner(id,name,status,code)').eq('user_id', S.user.id).in('rides.status', ['scheduled', 'live']).limit(1);
    const r = data?.[0]?.rides; $('#h-ride').textContent = r ? r.name.toUpperCase() + ' · ' + r.status.toUpperCase() : 'NONE';
    $('#btn-resume').hidden = !r; if (r) $('#btn-resume').onclick = () => enterRide(r.id);
    { const p = lsJSON('reloadResume', {}); if (p.id) { localStorage.removeItem('reloadResume'); if (r && r.id === p.id && Date.now() - p.at < 120000) { S.autoBack = true; enterRide(r.id, r.status !== 'live'); } } }   // back into the ride after a pull-to-reload
    // The app was closed or dropped by the phone during a group ride under way (no signal, battery, a call): opened again,
    // it goes straight back into that ride, once, with no tap. Only while the ride is still under way and the rider has
    // not left it; a ride left on purpose forgets this (leaveRide).
    if (!S.autoBack && !S.ride && !S.solo && !S.demo) { S.autoBack = true; const m = lsJSON('liveRide', {});
      if (m.id && Date.now() - m.at < 12 * 3600000) { try {
        const { data: mine } = await sb.from('ride_members').select('status, rides!inner(id,name,status)').eq('user_id', S.user.id).eq('ride_id', m.id).limit(1); const x = mine?.[0];
        if (x && x.rides && x.rides.status === 'live' && x.status !== 'left') { if (!S.ride && !S.solo) { toast('Back in “' + (x.rides.name || 'your ride') + '”', 3000); enterRide(m.id); } }
        else if (x || mine) localStorage.removeItem('liveRide');   // over, or left: nothing to go back to (no answer at all: keep it for next time)
        else { const sn = lsJSON('rideSnap', {}); if (sn.ride && sn.ride.id === m.id && !S.ride && !S.solo) enterRide(m.id); }   // no answer at all (no signal): back in from what this phone kept
      } catch (_) {} } else if (m.id) localStorage.removeItem('liveRide'); }
  }

  /* ---------- create ride ----------
     Seven tiles, one at a time, in a sheet that covers the bottom half of the screen; the map above shows each place as
     it is picked and the whole route on the summary. One button at the bottom: dim until the tile is complete, then green.
       1 name · 2 start · 3 pit stops (optional) · 4 end · 5 when · 6 teams & details (optional) · 7 summary + save
     Places are picked in the same top search panel as the magnifier (Search.pick in js/search.js), so the keyboard never
     covers what the rider is typing. */
  let meetCoords = null, endCoords = null, endOpen = false, crStops = [];
  const pad2 = (n) => String(n).padStart(2, '0');
  const ymd = (d) => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  const hm = (d) => pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  const escH = (t) => String(t ?? '').replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
  const STOP_KINDS = [['gas', '⛽ Gas'], ['food', '🍔 Food'], ['scenic', '📸 Scenic'], ['rest', '☕ Rest'], ['regroup', '🔁 Regroup'], ['poi', '📍 Stop']];
  const kindIcon = (k) => ((STOP_KINDS.find((x) => x[0] === k) || STOP_KINDS[5])[1]).split(' ')[0];
  const routeText = (r) => (r.route_stops || []).map((s, i) => `${i + 1}. ${kindIcon(s.kind)} ${s.label || s.name || 'Stop'}`);
  const setWhen = (later) => { $$('[data-when]').forEach((x) => x.classList.toggle('on', (x.dataset.when === 'later') === later)); $('#cr-when-wrap').hidden = false; $('#cr-remind-row').hidden = !later; if (!later) $('#cr-remind-wrap').hidden = true; else $('#cr-remind-wrap').hidden = !($('#cr-remind .on') && $('#cr-remind .on').dataset.m === 'custom'); $('#cr-date').min = ymd(new Date()); };
  const fillNow = () => { const d = new Date(Math.ceil((Date.now() + 60e3) / 300e3) * 300e3); $('#cr-date').value = ymd(d); $('#cr-checkin').value = hm(d); $('#cr-time').value = hm(new Date(d.getTime() + 15 * 60e3)); };
  function remindMin() { const b = $('#cr-remind .on'); if (!b) return 60; return b.dataset.m === 'custom' ? Math.max(5, +$('#cr-remind-min').value || 45) : +b.dataset.m; }

  /* where the rider is, for sorting search results and for USE MY LOCATION */
  S.here = null;
  const whereAmI = () => new Promise((res) => {
    if (S.me && Date.now() - S.me.t < 120000) return res({ lat: S.me.lat, lng: S.me.lng });
    if (S.here && Date.now() - S.here.t < 300000) return res(S.here);
    if (!navigator.geolocation) return res(null);
    navigator.geolocation.getCurrentPosition((p) => { S.here = { lat: p.coords.latitude, lng: p.coords.longitude, t: Date.now() }; res(S.here); }, () => res(null), { enableHighAccuracy: false, timeout: 6000, maximumAge: 300000 });
  });
  // pick a place in the map-search panel; `kinds` also offers gas stations and other places nearby (for pit stops)
  function pickPlace(title, onPick, kinds) {
    if (window.Search && Search.pick) return Search.pick({ title, kinds: !!kinds, onPick: (it) => { fx('tap'); onPick({ lat: it.lat, lng: it.lng, label: it.name + (it.sub && it.kind !== 'poi' ? ', ' + String(it.sub).split(',')[0] : ''), short: it.name, icon: it.icon }); } });
    const q = prompt(title + ': address or place'); if (!q || !q.trim()) return;   // no search panel (should not happen): ask, take the closest match
    Nav.search(q.trim(), S.me || S.here || null, { limit: 5 }).then((l) => { if (!l || !l.length) return toast('Nothing found for “' + q + '”'); onPick({ lat: l[0].lat, lng: l[0].lng, label: l[0].short || l[0].name, short: l[0].short || l[0].name }); }, () => toast('Search needs a connection'));
  }

  /* ---- the tiles ---- */
  let crStep = 1, crTeams = [];
  const STEPS = 7, STEP_NAMES = { 1: 'NAME', 2: 'START', 3: 'PIT STOPS', 4: 'END', 5: 'WHEN', 6: 'TEAMS & DETAILS', 7: 'SUMMARY' };
  // roll-out and meet-up times as picked, and whether they make sense
  function whenState() {
    const later = $('[data-when=later]').classList.contains('on'), d = $('#cr-date').value, t = $('#cr-time').value, c = $('#cr-checkin').value;
    if (!d || !t) return { ok: false, msg: 'Pick a date and a roll-out time.', later };
    let when = new Date(d + 'T' + t), checkin = c ? new Date(d + 'T' + c) : null;
    if (isNaN(when)) return { ok: false, msg: 'Pick a date and a roll-out time.', later };
    if (checkin && isNaN(checkin)) checkin = null;
    if (!later && checkin && when < checkin) when = new Date(when.getTime() + 86400e3);   // riding now just before midnight: roll-out is tomorrow's clock time
    if (later && !S.editing && when < Date.now() - 60e3) return { ok: false, msg: 'Roll-out time must be in the future.', later };
    if (!later && when < Date.now() - 60e3) when = new Date();
    if (checkin && checkin > when) { if (later) return { ok: false, msg: 'Meet-up time must be before roll out.', later }; checkin = when; }
    return { ok: true, msg: '', later, when, checkin };
  }
  // is this tile complete? (what is missing, in the rider's words, when it is not)
  function cwReady(n) {
    if (n === 1) return $('#cr-name').value.trim().length >= 2 ? { ok: true } : { ok: false, why: 'Give the ride a name first.' };
    if (n === 2) return meetCoords ? { ok: true } : { ok: false, why: 'Pick where riders meet: search a place or use your location.' };
    if (n === 4) return endCoords || endOpen ? { ok: true } : { ok: false, why: 'Pick where the ride ends, or tap DECIDE LATER.' };
    if (n === 5) { const w = whenState(); return w.ok ? { ok: true } : { ok: false, why: w.msg }; }
    return { ok: true };
  }
  function cwPaint() {
    const nx = $('#crw-next'), r = cwReady(crStep), last = crStep === STEPS;
    nx.hidden = last; nx.classList.toggle('ready', r.ok); nx.setAttribute('aria-disabled', r.ok ? 'false' : 'true');
    nx.textContent = crStep === 3 && !crStops.length ? 'Skip' : crStep === 6 ? 'Review ride' : 'Next';
    $('#btn-create').hidden = !last || !!S.crSaved; $('#crw-lobby').hidden = !last || !S.crSaved;
    if (last && !S.crSaved) $('#btn-create').textContent = S.editing ? 'Save changes' : 'Save ride';
    const pr = $('#crw-practice'); if (pr) pr.hidden = !!S.crSaved || !!S.editing;
    const wm = $('#crw-when-msg'); if (wm) { const w = whenState(); wm.textContent = w.ok ? dtSummary().replace('\n', ' · ') : w.msg; wm.classList.toggle('warn', !w.ok); }
  }
  function setStep(n) {
    n = Math.max(1, Math.min(STEPS, n)); crStep = n;
    try { document.activeElement && document.activeElement.blur && document.activeElement.blur(); } catch (_) {}
    $$('.crw-step').forEach((s) => { const on = +s.dataset.step === n; s.hidden = !on; s.classList.toggle('in', on); });
    $$('.crw-dots i').forEach((d, i) => { d.classList.toggle('on', i < n); d.classList.toggle('cur', i === n - 1); });
    $('#crw-stepname').textContent = n + ' OF ' + STEPS + ' · ' + STEP_NAMES[n];
    if (n === 6) { teamOpen = -1; renderTeams(); }
    if (n === 7) renderSummary();
    cwPaint(); pvShow(n); if (S.crDraft || draftWorth()) draftSoon();
    const sc = $('#sh-body'); if (sc) sc.scrollTop = 0; window.scrollTo(0, 0);
  }
  function crwReset() { try { window.Staging && Staging.reset(); } catch (_) {} { const b = $('#cr-staging'); if (b) b.hidden = false; } { const t = $('#cr-tell'); if (t) { t.checked = true; t.closest('label').hidden = false; } } crTeams = []; renderTeams(); $('#crw-more').hidden = true; $('#crw-more-ic').textContent = '+'; crwSaved(false); setStep(1); }
  function crwSaved(on) { S.crSaved = on; $('#crw-share').hidden = !on; $('#crw-edit').hidden = on; cwPaint(); }
  function resetCreateForm() {
    S.editing = null; S.crDraft = null; meetCoords = null; endCoords = null; endOpen = false; crStops = [];
    ['#cr-name', '#cr-meet', '#cr-end', '#cr-notes', '#cr-date', '#cr-time', '#cr-checkin'].forEach((s) => ($(s).value = ''));
    $('#cr-err').textContent = ''; setWhen(false); fillNow(); renderStops(); placePaint();
    $('#btn-cancel-ride').hidden = true; cwPaint();
  }
  // the two place buttons show what was picked
  function placePaint() {
    const set = (btn, txt, val, sub, what) => { $(btn).classList.toggle('set', !!val); $(txt).textContent = val || 'Search an address or place'; $(sub).textContent = what || ''; };
    set('#cr-meet-pick', '#cr-meet-txt', $('#cr-meet').value, '#cr-meet-coords', meetCoords ? 'Tap to change' : '');
    set('#cr-end-pick', '#cr-end-txt', endOpen ? 'End decided later' : $('#cr-end').value, '#cr-end-coords', endCoords || endOpen ? 'Tap to change' : '');
    $('#cr-end-open').classList.toggle('on', endOpen);
  }
  function setMeet(p) { meetCoords = [p.lat, p.lng]; $('#cr-meet').value = p.label; placePaint(); cwPaint(); pvShow(crStep); }
  function setEnd(p) { endCoords = [p.lat, p.lng]; endOpen = false; $('#cr-end').value = p.label; placePaint(); cwPaint(); pvShow(crStep); }
  $('#cr-meet-pick').onclick = () => pickPlace('MEETING SPOT', setMeet);
  $('#cr-end-pick').onclick = () => pickPlace('RIDE END', setEnd);
  $('#cr-usegps').onclick = async () => {
    const b = $('#cr-usegps'); b.disabled = true; const h = await whereAmI(); b.disabled = false;
    if (!h) return toast('Can’t find your location yet. Search for the place instead.', 3500);
    let label = 'My location';
    try { const a = await Promise.race([Nav.reverse(h.lat, h.lng), new Promise((r) => setTimeout(() => r(null), 4000))]); if (a && a.label) label = a.label + (a.city ? ', ' + a.city : ''); } catch (_) {}
    setMeet({ lat: h.lat, lng: h.lng, label }); fx('tap');
  };
  $('#cr-end-same').onclick = () => { if (!meetCoords) return toast('Pick the meeting spot first'); fx('tap'); setEnd({ lat: meetCoords[0], lng: meetCoords[1], label: $('#cr-meet').value }); };
  $('#cr-end-open').onclick = () => { fx('tap'); endOpen = !endOpen; if (endOpen) { endCoords = null; $('#cr-end').value = ''; } placePaint(); cwPaint(); pvShow(crStep); };
  // pit stops: each one picked in the search panel (gas and other places nearby are offered there)
  const kindOf = (p) => (p.icon === '⛽' ? 'gas' : /🍔|🍴|🌮/.test(p.icon || '') ? 'food' : p.icon === '☕' ? 'rest' : /📸|🏞/.test(p.icon || '') ? 'scenic' : 'poi');
  function renderStops() {
    $('#cr-stops').innerHTML = crStops.map((s, i) => `<div class="cw-stop" data-i="${i}"><i>${i + 1}</i><span><b>${escH(s.label || s.name || 'Stop')}</b><select data-k aria-label="Stop ${i + 1} type">${STOP_KINDS.map(([k, l]) => `<option value="${k}"${s.kind === k ? ' selected' : ''}>${l}</option>`).join('')}</select></span><button type="button" data-x aria-label="Remove stop ${i + 1}">✕</button></div>`).join('');
  }
  $('#cr-add-stop').onclick = () => { if (crStops.length >= 12) return toast('12 stops max'); pickPlace('ADD A STOP', (p) => { crStops.push({ kind: kindOf(p), label: p.short || p.label, name: p.label, lat: p.lat, lng: p.lng }); renderStops(); cwPaint(); pvShow(crStep); }, true); };
  $('#cr-stops').addEventListener('change', (e) => { if (e.target.matches('[data-k]')) crStops[+e.target.closest('.cw-stop').dataset.i].kind = e.target.value; });
  $('#cr-stops').addEventListener('click', (e) => { const row = e.target.closest('.cw-stop'); if (row && e.target.closest('[data-x]')) { crStops.splice(+row.dataset.i, 1); renderStops(); cwPaint(); pvShow(crStep); } });
  // when
  $$('[data-when]').forEach((b) => (b.onclick = () => {
    const later = b.dataset.when === 'later'; setWhen(later); fx('tap');
    if (later) { const d = new Date(Date.now() + 86400e3); d.setHours(9, 0, 0, 0); $('#cr-date').value = ymd(d); $('#cr-time').value = '09:00'; $('#cr-checkin').value = '08:30'; } else fillNow();
    cwPaint();
  }));
  $$('#cr-remind button').forEach((b) => (b.onclick = () => { $$('#cr-remind button').forEach((x) => x.classList.toggle('on', x === b)); $('#cr-remind-wrap').hidden = b.dataset.m !== 'custom'; }));
  function dtSummary() {
    const w = whenState(); let txt = 'Ride now';
    if (w.ok) { const day = w.later ? w.when.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }) : 'Today'; txt = `${day}\n${w.checkin ? 'Meet ' + fmtT(w.checkin) + ' · ' : ''}Roll ${fmtT(w.when)}`; }
    $('#crw-dt-v').textContent = txt; return txt;
  }
  ['#cr-date', '#cr-time', '#cr-checkin', '#cr-name'].forEach((s) => ['input', 'change'].forEach((ev) => $(s).addEventListener(ev, cwPaint)));
  $('#cr-name').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('#crw-next').click(); } });
  $('#cr-radius').oninput = () => ($('#cr-radius-v').textContent = $('#cr-radius').value);
  $('#cr-cradius').oninput = () => ($('#cr-cradius-v').textContent = $('#cr-cradius').value);
  // a practice run never happens by accident: its own button, and it asks first. The green button always saves a real ride.
  $('#cr-sim-go').onclick = () => {
    if (S.editing || S.crSaved) return;
    for (let n = 1; n <= 6; n++) { const r = cwReady(n); if (!r.ok) { setStep(n); return toast(r.why, 3500); } }
    if (!confirm('Start a practice run?\n\nThis is a simulation with 10 pretend riders. Your ride will NOT be saved.')) return;
    simFromWizard();
  };
  $$('#cr-sim-role button').forEach((b) => (b.onclick = () => $$('#cr-sim-role button').forEach((x) => x.classList.toggle('on', x === b))));
  // the one button: says what is missing while the tile is incomplete, moves on when it is complete
  $('#crw-next').onclick = () => {
    const r = cwReady(crStep), nx = $('#crw-next');
    if (!r.ok) { fx('tap'); toast(r.why, 3000); nx.classList.remove('nope'); void nx.offsetWidth; nx.classList.add('nope'); return; }
    fx('tap'); setStep(crStep + 1);
  };
  $('#crw-edit').onclick = () => setStep(1);
  $('#crw-back').onclick = () => { if (crStep > 1 && !S.crSaved) return setStep(crStep - 1); $('#crw-close').click(); };
  $('#crw-close').onclick = () => { if (S.crSaved) { S.crSaved = false; return renderLobby(); } $('#btn-create-back').click(); };
  $('#crw-lobby').onclick = () => { crwSaved(false); renderLobby(); };
  // the options open right under the button, in view (they used to open out of sight below the Next button)
  $('#crw-more-open').onclick = () => { const m = $('#crw-more'); m.hidden = !m.hidden; $('#crw-more-ic').textContent = m.hidden ? '+' : '−'; if (!m.hidden) teamOpen = -1, renderTeams(); sixView(); };
  function showUnder(el) { const sc = $('#sh-body'); if (!sc || !el) return; requestAnimationFrame(() => { const bar = $('.cw-top'), ref = bar && bar.offsetParent ? bar.getBoundingClientRect().bottom : sc.getBoundingClientRect().top, top = el.getBoundingClientRect().top - ref + sc.scrollTop - 8; try { sc.scrollTo({ top: Math.max(0, top), behavior: 'smooth' }); } catch (_) { sc.scrollTop = Math.max(0, top); } }); }
  $('#btn-create-back').onclick = () => { if (S.editing) { S.editing = null; renderLobby(); } else { const kept = draftSave(); S.crDraft = null; go('home'); if (kept) toast('Ride setup saved. Continue it from MY RIDES.', 3500); } };
  // tapping a line of the summary opens its tile
  $('#crw-sum-route').addEventListener('click', (e) => { const r = e.target.closest('[data-to]'); if (r && !S.crSaved) setStep(+r.dataset.to); });
  $('#crw-sum-when').onclick = () => { if (!S.crSaved) setStep(5); };

  function openEdit() {
    const r = S.ride; S.editing = r.id; go('create');
    $('#cr-name').value = r.name || ''; $('#cr-meet').value = r.meeting_label || (r.meeting_lat != null ? 'Meeting spot' : ''); $('#cr-notes').value = r.notes || '';
    meetCoords = r.meeting_lat != null ? [r.meeting_lat, r.meeting_lng] : null;
    $('#cr-radius').value = r.radius_ft || 200; $('#cr-radius-v').textContent = $('#cr-radius').value;
    $('#cr-cradius').value = r.checkin_radius_ft || 300; $('#cr-cradius-v').textContent = $('#cr-cradius').value;
    $('#cr-public').checked = !!r.is_public;
    { const t = $('#cr-tell'); if (t) t.closest('label').hidden = true; }
    { const b = $('#cr-staging'); if (b) b.hidden = true; }   // an existing ride's staging areas are changed from the lobby   // followers hear about a ride once, when it is created
    setWhen(r.reminder_min != null);
    if (r.scheduled_at) { const d = new Date(r.scheduled_at); $('#cr-date').value = ymd(d); $('#cr-time').value = hm(d); $('#cr-checkin').value = r.checkin_at ? hm(new Date(r.checkin_at)) : ''; } else fillNow();
    crStops = (r.route_stops || []).filter((s) => s.lat != null).map((s) => ({ ...s })); renderStops();
    endCoords = r.end_lat != null ? [r.end_lat, r.end_lng] : null; endOpen = !endCoords; $('#cr-end').value = endCoords ? r.end_label || 'Ride end' : '';
    const m = r.reminder_min ?? 60, pre = $(`#cr-remind [data-m="${m}"]`);
    $$('#cr-remind button').forEach((x) => x.classList.toggle('on', pre ? x === pre : x.dataset.m === 'custom')); $('#cr-remind-wrap').hidden = !!pre; if (!pre) $('#cr-remind-min').value = m;
    $('#btn-cancel-ride').hidden = false; $('#cr-err').textContent = ''; placePaint();
    setStep(meetCoords ? 7 : 2);   // straight to the summary; tap a line there to change it
  }
  $('#btn-cancel-ride').onclick = async () => {
    if (S.ride && !isCreator()) return toast('Only the ride’s creator can cancel it.', 4000);
    if (!S.editing || !confirm('Cancel this ride for everyone?')) return;
    await sb.from('rides').update({ status: 'cancelled' }).eq('id', S.editing); await event('ride_updated', { text: 'Ride cancelled' });
    S.editing = null; leaveRide(); toast('Ride cancelled'); go('home');
  };
  $('#btn-create').onclick = async () => {
    const err = (t) => { $('#cr-err').textContent = t; if (t) toast(t, 3500); };
    err('');
    for (let n = 1; n <= 6; n++) { const r = cwReady(n); if (!r.ok) { setStep(n); return toast(r.why, 3500); } }   // every tile must be complete
    if (!sb || !S.user) return err('Sign in to save a ride.');
    const w = whenState(), name = $('#cr-name').value.trim() || 'Group Ride';
    const stops = crStops.filter((s) => s.lat != null).map((s) => ({ kind: s.kind || 'poi', label: (s.label || '').trim() || s.name || 'Stop', name: s.name || null, lat: s.lat, lng: s.lng }));
    const fields = { name, is_public: $('#cr-public').checked, radius_ft: +$('#cr-radius').value, checkin_radius_ft: +$('#cr-cradius').value, notes: $('#cr-notes').value.trim() || null,
      meeting_label: $('#cr-meet').value.trim() || null, meeting_lat: meetCoords?.[0] ?? null, meeting_lng: meetCoords?.[1] ?? null,
      scheduled_at: w.when.toISOString(), checkin_at: w.checkin ? w.checkin.toISOString() : null, reminder_min: w.later ? remindMin() : null,
      route_stops: stops, end_label: endCoords ? $('#cr-end').value.trim() || null : null, end_lat: endCoords?.[0] ?? null, end_lng: endCoords?.[1] ?? null };
    // one session at a time: a new ride opens its lobby, so a solo or group ride under way is settled BEFORE the ride is made
    if (!S.editing && sessionKind() !== 'lobby' && !(await endSessionFor(null, 'create this ride'))) return;
    const btn = $('#btn-create'), label = btn.textContent; btn.disabled = true; btn.textContent = 'Saving…';
    const done = () => { btn.disabled = false; btn.textContent = label; };
    try {
      if (S.editing) {
        const { data, error } = await sb.from('rides').update(fields).eq('id', S.editing).select().single();
        if (error) { done(); return err(saveMsg(error)); }
        S.ride = data; S.editing = null; await event('ride_updated', { text: 'Ride details updated' }); done(); toast('Ride updated'); return renderLobby();
      }
      const tl = teamLines(); if (tl) fields.notes = [fields.notes, tl].filter(Boolean).join('\n');
      try { if (window.Staging) Object.assign(fields, Staging.fields()); } catch (_) {}   // staging areas drawn in the wizard (js/staging.js)
      if ($('#cr-tell') && !$('#cr-tell').checked) fields.tell_followers = false;   // on by default (db/2026-11-18-ride-invites.sql)
      const { data, error } = await sb.from('rides').insert({ ...fields, code: code(6), spectator_code: code(7), host_id: S.user.id, status: 'scheduled', tz: Intl.DateTimeFormat().resolvedOptions().timeZone }).select().single();
      if (error || !data) { done(); return err(saveMsg(error)); }
      await createTeams(data.id);
      draftDrop(S.crDraft); S.crDraft = null; clearTimeout(S.draftT);
      fx('create'); await enterRide(data.id, true);
      // stay on the summary so the host can share right away
      done(); S.crwHold = true; go('create'); S.crwHold = false; crwSaved(true); setStep(7); toast('Ride saved', 2000);
    } catch (e) { console.warn('save ride', e); done(); err(saveMsg(e)); }
  };
  /* ---- AUTO-SAVE: a ride being set up is kept on the phone as it is filled in, so nothing is lost if the rider closes
     the wizard, the app is closed or the phone locks. It waits in MY RIDES as CONTINUE RIDE SETUP (in red), where it
     can be picked up at the tile it was left on, or deleted. Saving the ride for real takes it off the list. ---- */
  const DRAFTS = 'rideDrafts';
  const drafts = () => lsJSON(DRAFTS, []).filter((d) => d && d.id);
  const putDrafts = (a) => { try { localStorage.setItem(DRAFTS, JSON.stringify(a.slice(0, 10))); } catch (_) {} };
  function draftSnap() {
    const rb = $('#cr-remind .on');
    return { id: S.crDraft, at: Date.now(), step: crStep, name: $('#cr-name').value,
      meet: meetCoords ? { label: $('#cr-meet').value, lat: meetCoords[0], lng: meetCoords[1] } : null,
      end: endCoords ? { label: $('#cr-end').value, lat: endCoords[0], lng: endCoords[1] } : null, endOpen,
      stops: crStops.map((x) => ({ ...x })), teams: crTeams.map((t) => ({ ...t })),
      later: $('[data-when=later]').classList.contains('on'), date: $('#cr-date').value, time: $('#cr-time').value, checkin: $('#cr-checkin').value,
      remind: rb ? rb.dataset.m : '60', remindMin: $('#cr-remind-min').value, radius: $('#cr-radius').value, cradius: $('#cr-cradius').value,
      notes: $('#cr-notes').value, pub: $('#cr-public').checked, tell: $('#cr-tell') ? $('#cr-tell').checked : true };
  }
  const draftWorth = () => $('#cr-name').value.trim().length > 0 || !!meetCoords || crStops.length > 0;
  function draftSave() {
    clearTimeout(S.draftT); S.draftT = 0;
    const scr = $('.screen.active'); if (S.editing || S.crSaved || S.sim || !scr || scr.dataset.screen !== 'create' || !draftWorth()) return false;
    if (!S.crDraft) S.crDraft = 'd' + Date.now().toString(36);
    const a = drafts().filter((d) => d.id !== S.crDraft); a.unshift(draftSnap()); putDrafts(a); return true;
  }
  const draftSoon = () => { clearTimeout(S.draftT); S.draftT = setTimeout(draftSave, 500); };
  const draftDrop = (id) => { if (id) putDrafts(drafts().filter((d) => d.id !== id)); };
  { const sc = document.querySelector('[data-screen=create]'); if (sc) { sc.addEventListener('input', draftSoon); sc.addEventListener('change', draftSoon); sc.addEventListener('click', () => setTimeout(draftSoon, 50)); } }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') draftSave(); });
  window.addEventListener('pagehide', () => draftSave());
  function draftOpen(id) {
    const d = drafts().find((x) => x.id === id); if (!d) return toast('That ride setup is gone.');
    go('create'); S.crDraft = d.id;
    $('#cr-name').value = d.name || '';
    meetCoords = d.meet ? [d.meet.lat, d.meet.lng] : null; $('#cr-meet').value = d.meet ? d.meet.label || '' : '';
    endCoords = d.end ? [d.end.lat, d.end.lng] : null; endOpen = !!d.endOpen && !endCoords; $('#cr-end').value = d.end ? d.end.label || '' : '';
    crStops = (d.stops || []).map((x) => ({ ...x })); renderStops();
    crTeams = (d.teams || []).map((t) => ({ ...t })); renderTeams();
    $$('#cr-remind button').forEach((x) => x.classList.toggle('on', x.dataset.m === String(d.remind || '60'))); if (d.remindMin) $('#cr-remind-min').value = d.remindMin;
    setWhen(!!d.later);
    if (d.later) { $('#cr-date').value = d.date || ''; $('#cr-time').value = d.time || ''; $('#cr-checkin').value = d.checkin || '';
      if (d.date && d.time && new Date(d.date + 'T' + d.time) < Date.now()) { $('#cr-date').value = ''; $('#cr-time').value = ''; $('#cr-checkin').value = ''; } }   // the time it was set for has passed: pick again
    else fillNow();
    if (d.radius) { $('#cr-radius').value = d.radius; $('#cr-radius-v').textContent = d.radius; }
    if (d.cradius) { $('#cr-cradius').value = d.cradius; $('#cr-cradius-v').textContent = d.cradius; }
    $('#cr-notes').value = d.notes || ''; $('#cr-public').checked = !!d.pub; if ($('#cr-tell')) $('#cr-tell').checked = d.tell !== false;
    placePaint();
    let n = Math.max(1, Math.min(STEPS, +d.step || 1)); for (let k = 1; k < n; k++) if (!cwReady(k).ok) { n = k; break; }   // back to the first tile still missing something
    setStep(n); toast('Continuing your ride setup', 1800);
  }
  function draftDelete(id) { if (!confirm('Delete this ride setup?')) return false; draftDrop(id); if (S.crDraft === id) S.crDraft = null; toast('Ride setup deleted'); return true; }
  const saveMsg = (e) => { const m = String((e && e.message) || e || ''); return /failed to fetch|network|load failed/i.test(m) || navigator.onLine === false ? 'No connection. Your ride is not saved yet. Check your signal and tap Save again.' : 'Couldn’t save the ride' + (m ? ' (' + m + ')' : '') + '. Tap Save to try again.'; };

  /* ---- teams: call sign, color, lead and gate keeper (gate keeper = the rider who closes the gap at the back) ---- */
  const TEAM_COLORS = ['#e5322d', '#2f8cff', '#b6d64a', '#f2a81d', '#9b59ff'];
  /* Tile 6 fits the screen without scrolling: one thing is worked on at a time. A team being edited (or the radius /
     notes / public panel) takes the tile; the other teams are one line each (tap to edit); DONE goes back. */
  let teamOpen = -1;
  const sixView = () => { const t6 = document.querySelector('.crw-step[data-step="6"]'); if (!t6) return; const more = !$('#crw-more').hidden;
    t6.classList.toggle('cw-sub', more || teamOpen >= 0); t6.classList.toggle('cw-sub-more', more); t6.classList.toggle('cw-sub-team', !more && teamOpen >= 0);
    $('#crw-team-open').hidden = crTeams.length > 0; };
  function addTeam() { crTeams.push({ name: '', color: TEAM_COLORS[crTeams.length % TEAM_COLORS.length], lead: '', gate: '', leadMe: crTeams.length === 0 }); teamOpen = crTeams.length - 1; renderTeams(); }
  $('#crw-team-open').onclick = () => { addTeam(); };
  $('#crw-team-add').onclick = addTeam;
  function renderTeams() {
    if (teamOpen >= crTeams.length) teamOpen = -1;
    $('#crw-team-add').hidden = !crTeams.length || crTeams.length >= 8;
    $('#crw-teams').innerHTML = crTeams.map((t, i) => i !== teamOpen
      ? `<div class="crw-card crw-team crw-tmin" data-t="${i}" style="--tc:${t.color}"><button type="button" class="crw-tedit" data-topen aria-label="Edit ${esc(teamName(t, i))}"><i style="background:${t.color}"></i><b>${esc(teamName(t, i))}</b><small>${t.leadMe ? 'Lead: you' : t.lead.trim() ? 'Lead: ' + esc(t.lead.trim()) : 'No lead yet'}</small><span aria-hidden="true">✎</span></button><button type="button" class="crw-x" data-tx aria-label="Remove team">✕</button></div>`
      : `<div class="crw-card crw-team" data-t="${i}" style="--tc:${t.color}">
      <div class="crw-thead"><b>Team ${i + 1}</b><button type="button" class="crw-done" data-tdone>DONE</button><button type="button" class="crw-x" data-tx aria-label="Remove team">✕</button></div>
      <div class="crw-assign"><span>Lead</span><input data-tf="lead" value="${esc(t.leadMe ? '' : t.lead)}" placeholder="${t.leadMe ? 'You' : 'Assign lead'}"${t.leadMe ? ' disabled' : ''}><button type="button" class="crw-me${t.leadMe ? ' on' : ''}" data-tme>ME</button></div>
      <div class="crw-assign"><span>Gate keeper</span><input data-tf="gate" value="${esc(t.gate)}" placeholder="Assign gate keeper"></div>
      <span class="crw-lbl">Team call sign</span><input class="crw-in" data-tf="name" value="${esc(t.name)}" placeholder="Enter call sign" maxlength="20">
      <div class="crw-colors"><span class="crw-lbl">Team color</span>${TEAM_COLORS.map((c) => `<button type="button" class="crw-sw${c === t.color ? ' on' : ''}" data-tc="${c}" style="background:${c}" aria-label="Color"></button>`).join('')}</div>
    </div>`).join('');
    sixView();
  }
  $('#crw-teams').addEventListener('input', (e) => { const card = e.target.closest('[data-t]'); if (card && e.target.dataset.tf) crTeams[+card.dataset.t][e.target.dataset.tf] = e.target.value; });
  $('#crw-teams').addEventListener('click', (e) => {
    const card = e.target.closest('[data-t]'); if (!card) return; const k = +card.dataset.t, t = crTeams[k];
    if (e.target.closest('[data-tx]')) { crTeams.splice(k, 1); if (teamOpen === k) teamOpen = -1; else if (teamOpen > k) teamOpen--; renderTeams(); return; }
    if (e.target.closest('[data-tdone]')) { teamOpen = -1; renderTeams(); return; }
    if (e.target.closest('[data-topen]')) { teamOpen = k; renderTeams(); return; }
    if (e.target.closest('[data-tme]')) { t.leadMe = !t.leadMe; renderTeams(); return; }
    const sw = e.target.closest('[data-tc]'); if (sw) { t.color = sw.dataset.tc; renderTeams(); }
  });
  const teamName = (t, i) => (t.name || '').trim() || 'Team ' + (i + 1);
  function teamLines() {
    const L = crTeams.map((t, i) => { const bits = []; if (t.leadMe) bits.push('lead: ' + (S.profile?.display_name || 'host')); else if (t.lead.trim()) bits.push('lead: ' + t.lead.trim()); if (t.gate.trim()) bits.push('gate keeper: ' + t.gate.trim()); return bits.length ? `${teamName(t, i)}: ${bits.join(' · ')}` : ''; }).filter(Boolean);
    return L.length ? 'Teams\n' + L.join('\n') : '';
  }
  async function createTeams(rideId) {
    for (const [i, t] of crTeams.entries()) {
      try { await sb.from('subgroups').insert({ ride_id: rideId, name: teamName(t, i), color: t.color, code: code(4), leader_id: t.leadMe ? S.user.id : null }); } catch (_) {}
    }
  }

  /* ---- the route, on the real map above the sheet ---- */
  const PV = { marks: [], key: '', route: null, on: false, seq: 0 };
  const cwPts = () => {
    const pts = []; if (meetCoords) pts.push({ k: 's', lat: meetCoords[0], lng: meetCoords[1], label: $('#cr-meet').value || 'Start' });
    crStops.forEach((s, i) => s.lat != null && pts.push({ k: 'p', n: i + 1, lat: s.lat, lng: s.lng, label: s.label || 'Stop ' + (i + 1) }));
    if (endCoords) pts.push({ k: 'e', lat: endCoords[0], lng: endCoords[1], label: $('#cr-end').value || 'End' });
    return pts;
  };
  const loopOnly = (pts) => pts.length === 2 && pts[0].k === 's' && pts[1].k === 'e' && Geo.distanceMeters(pts[0].lat, pts[0].lng, pts[1].lat, pts[1].lng) < 30;
  // road route through the points (router), or straight lines when it cannot be reached
  async function planRoute(pts) {
    const key = pts.map((p) => p.lat.toFixed(5) + ',' + p.lng.toFixed(5)).join(';');
    if (PV.key === key && PV.route) return PV.route;
    PV.key = key; PV.route = null;
    if (pts.length < 2 || loopOnly(pts)) return null;
    let r = null;
    try {
      const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 8000);
      const j = await (await fetch('https://router.project-osrm.org/route/v1/driving/' + pts.map((p) => p.lng.toFixed(5) + ',' + p.lat.toFixed(5)).join(';') + '?overview=full&geometries=geojson', { signal: ctl.signal })).json(); clearTimeout(to);
      const g = j && j.routes && j.routes[0]; if (g && g.geometry && g.geometry.coordinates.length > 1) r = { coords: g.geometry.coordinates, distance: g.distance, duration: g.duration, road: true };
    } catch (_) {}
    if (!r) { let d = 0; for (let i = 1; i < pts.length; i++) d += Geo.distanceMeters(pts[i - 1].lat, pts[i - 1].lng, pts[i].lat, pts[i].lng); r = { coords: pts.map((p) => [p.lng, p.lat]), distance: d, duration: d / 13.4, road: false }; }
    if (PV.key === key) PV.route = r;
    return r;
  }
  const pvMap = () => (S.map && S.map.map && typeof maplibregl !== 'undefined' ? S.map.map : null);
  const pvVH = () => (window.UI2 && window.UI2.vh ? window.UI2.vh() : window.innerHeight);
  const pvPad = () => (window.UI2 && UI2.isSide && UI2.isSide()
    ? { top: 50, bottom: 50, left: 70, right: ($('#sheet') ? $('#sheet').offsetWidth : 380) + 70 }   // phone sideways: the tiles are a panel on the right
    : { top: 84, bottom: (window.UI2 && UI2.cover != null ? UI2.cover : Math.min(pvVH() * 0.6, ($('#sheet') ? $('#sheet').offsetHeight : pvVH() * 0.5))) + 24, left: 78, right: 82 });   // the map now ends at the menu: only what is still under it
  function pvLine(m, coords) {
    try {
      if (!m.getSource('cw-route')) {
        if (m.isStyleLoaded && !m.isStyleLoaded()) return false;
        m.addSource('cw-route', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
        m.addLayer({ id: 'cw-route-c', type: 'line', source: 'cw-route', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#0f1a00', 'line-width': 11, 'line-opacity': 0.55 } });
        m.addLayer({ id: 'cw-route', type: 'line', source: 'cw-route', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#b6d64a', 'line-width': 6.5 } });
      }
      m.getSource('cw-route').setData(coords && coords.length > 1 ? { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords } } : { type: 'FeatureCollection', features: [] });
      return true;
    } catch (_) { return false; }
  }
  // show what has been picked so far: pins for start, stops and end, the route between them, and the camera on all of it
  async function pvShow(step) {
    const m = pvMap(), seq = ++PV.seq; if (!m || $('.screen.active')?.dataset.screen !== 'create') return;
    const pts = cwPts(); PV.on = true; S.camFree = true;
    PV.marks.splice(0).forEach((x) => { try { x.remove(); } catch (_) {} });
    pts.forEach((p) => { if (p.k === 's' && S.crSaved && S.ride) return;   // once saved, the ride's own meet pin marks the start
      const el = document.createElement('div'); el.className = 'cw-mk cw-mk-' + p.k; el.innerHTML = `<b>${escH(String(p.label).split(',')[0].slice(0, 22))}</b><i>${p.k === 's' ? 'S' : p.k === 'e' ? 'E' : p.n}</i>`; PV.marks.push(new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat([p.lng, p.lat]).addTo(m)); });
    if (!pts.length) { pvLine(m, null); return; }
    // the visible map is the part above the sheet: one place is centred there, several are fitted into it
    // (no padding is left on the map itself: left-over padding makes the next fit fail without a word)
    const fit = (coords) => { try { const pad = pvPad(); m.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
      if (coords.length === 1 || coords.every((c) => Math.abs(c[0] - coords[0][0]) < 1e-5 && Math.abs(c[1] - coords[0][1]) < 1e-5)) return m.easeTo({ center: coords[0], zoom: 14.5, pitch: 0, bearing: 0, offset: [(pad.left - pad.right) / 2, (pad.top - pad.bottom) / 2], duration: 600 });
      const b = new maplibregl.LngLatBounds(); coords.forEach((c) => b.extend(c)); m.fitBounds(b, { padding: pad, maxZoom: 15.5, pitch: 0, bearing: 0, duration: 700 }); } catch (e) { console.warn('route preview', e); } };
    // the point just picked on its own tile; everything picked so far on the others
    const focus = step === 2 ? pts.filter((p) => p.k === 's') : step === 4 && endCoords ? pts : pts;
    fit(focus.map((p) => [p.lng, p.lat]));
    pvLine(m, PV.route && PV.key === pts.map((p) => p.lat.toFixed(5) + ',' + p.lng.toFixed(5)).join(';') ? PV.route.coords : null);
    if (pts.length < 2 || step === 2) return;
    const r = await planRoute(pts); if (seq !== PV.seq || !PV.on) return;
    if (!pvLine(m, r ? r.coords : null)) setTimeout(() => { if (seq === PV.seq && PV.on) pvLine(m, r ? r.coords : null); }, 600);
    if (r) fit(r.coords);
    if (crStep === 7) sumStats();
  }
  // leaving the wizard: the pins and the line go, the map follows the rider again
  function pvHide() {
    if (!PV.on) return; PV.on = false; PV.seq++;
    PV.marks.splice(0).forEach((x) => { try { x.remove(); } catch (_) {} });
    const m = pvMap(); if (m) { pvLine(m, null); try { m.setPadding({ top: 0, bottom: 0, left: 0, right: 0 }); } catch (_) {} }
    S.camFree = false; try { applyCam(true); } catch (_) {}
  }
  function sumStats() {
    const r = PV.route, pts = cwPts(), el = $('#crw-sum-dist'); if (!el) return;
    el.textContent = r ? fmtDist(r.distance).toUpperCase() + ' · ' + (r.duration < 3600 ? Math.max(1, Math.round(r.duration / 60)) + ' MIN' : (r.duration / 3600).toFixed(1) + ' HR') + (r.road ? '' : ' (STRAIGHT LINE)') : loopOnly(pts) ? 'LOOP FROM THE START' : endOpen ? 'END DECIDED LATER' : pts.length > 1 ? 'FINDING THE ROUTE…' : '—';
  }
  function renderSummary() {
    const name = $('#cr-name').value.trim() || 'Group Ride';
    $('#crw-sum-title').textContent = name; $('#crw-sum-name').textContent = name;
    $('#crw-sum-when').textContent = dtSummary().replace('\n', ' · ');
    const start = $('#cr-meet').value.trim(), end = $('#cr-end').value.trim();
    const R = [`<button type="button" data-to="2"><i class="s">S</i><span>${esc(start || 'Start not set')}</span></button>`,
      ...crStops.slice(0, crStops.length > 2 ? 1 : 2).map((s, i) => `<button type="button" data-to="3"><i class="p">${i + 1}</i><span>${kindIcon(s.kind)} ${esc(s.label || 'Stop')}</span></button>`),
      ...(crStops.length > 2 ? [`<button type="button" data-to="3" class="cw-more"><i class="p">+${crStops.length - 1}</i><span>${crStops.length - 1} more stops</span></button>`] : []),   // a long list is folded so the summary fits the screen
      `<button type="button" data-to="4"><i class="e">E</i><span>${endOpen ? 'End decided later' : esc(end || 'End not set')}</span></button>`];
    $('#crw-sum-route').innerHTML = R.join('');
    $('#crw-sum-teams').innerHTML = crTeams.length ? crTeams.map((t, i) => `<div><i style="background:${t.color}"></i>${esc(teamName(t, i))}</div>`).join('') : '<div class="dim">No teams. Everyone rides together.</div>';
    sumStats();
  }
  // summary share buttons: text, email, Facebook, X use the invite; Instagram shares the flyer image
  $$('[data-cshare]').forEach((b) => (b.onclick = async () => {
    if (!S.crSaved || !S.ride) return toast('Save the ride first');
    const k = b.dataset.cshare;
    if (k === 'email') { location.href = 'mailto:?subject=' + encodeURIComponent('Ride invite: ' + S.ride.name) + '&body=' + encodeURIComponent(eventText(S.ride)); return; }
    if (k === 'instagram') { toast('Pick Instagram in the share sheet', 2500); return shareFlyer(S.ride, false); }
    const src = document.querySelector(`[data-share="${k}"]`); if (src) src.click();
  }));

  /* ---------- join ---------- */
  // a public ride is joined by its id (its join code is never sent to people browsing)
  async function joinPublic(id) {
    if (!S.user || S.demo) return toast('Sign in to join rides');
    if (!(await endSessionFor(id, 'join this ride'))) return;
    const { data, error } = await sb.rpc('join_public', { p_ride: id });
    if (error || !data) return toast((error && error.message) || 'Could not join this ride');
    fx('done'); await enterRide(id, true);
  }
  async function joinCode(c) {
    if (!S.user || S.demo) return toast('Sign in to join rides');
    if (!(await endSessionFor(null, 'join this ride'))) return;
    const { data, error } = await sb.rpc('join_ride', { p_code: c });
    if (error) { $('#jn-err').textContent = error.message; return toast(error.message); }
    const id = typeof data === 'string' ? data : data?.id || data?.ride_id || data?.[0]?.id;
    if (!id) return ($('#jn-err').textContent = 'Ride not found');
    fx('join'); await enterRide(id, true); announceJoin(id);
  }
  // first time into a ride: post a note so the host (and their notifications) hear about it
  function announceJoin(id) {
    try { if (!S.ride || S.ride.id !== id || S.ride.host_id === S.user?.id || localStorage.getItem('joined:' + id)) return; localStorage.setItem('joined:' + id, '1'); event('message', { text: 'joined the ride 👋', joined: true }).then(() => {}, () => {}); } catch (err) { console.warn(err); }
  }
  // the JOIN WITH CODE button goes the same way as a link or an invite, so what is on is ended (or kept) BEFORE the server is asked
  $('#btn-join').onclick = () => { const c = $('#jn-code').value.trim().toUpperCase(); if (!c) return; $('#jn-err').textContent = ''; return joinCode(c); };

  /* nearby rides: near me / zip-place / tap map */
  const NR = { map: null, center: null, mode: 'me', miles: 25, circle: null };
  const segOn = (sel, b) => $$(sel + ' button').forEach((x) => x.classList.toggle('on', x === b));
  async function initNearby() {
    $('#jn-err').textContent = '';
    if (!NR.map) {
      try {
        NR.map = await OfflineMap.create('nr-map', { center: [-117.16, 32.72], zoom: 9 });
        NR.map.map.on('click', (e) => { if (NR.mode !== 'map') { segOn('#nr-mode', $('[data-nm=map]')); setNrMode('map'); } NR.center = { lat: e.lngLat.lat, lng: e.lngLat.lng, label: 'map point' }; searchNearby(); });
        NR.map.follow(false);
      } catch (_) { $('#nr-mapwrap').hidden = true; }
    } else setTimeout(() => NR.map.resize(), 60);
    if (NR.mode === 'me') nearMe(); else if (NR.center) searchNearby();
  }
  function setNrMode(m) { NR.mode = m; $('#nr-place-wrap').hidden = m !== 'place'; $('#nr-hint').hidden = m !== 'map'; }
  function nearMe() {
    $('#nr-status').textContent = 'Finding your location…';
    navigator.geolocation.getCurrentPosition((p) => { NR.center = { lat: p.coords.latitude, lng: p.coords.longitude, label: 'you' }; searchNearby(); },
      () => { $('#nr-status').textContent = 'Location blocked — use ZIP / PLACE or tap the map'; }, { timeout: 10000, maximumAge: 60000 });
  }
  $$('#nr-mode button').forEach((b) => (b.onclick = () => { segOn('#nr-mode', b); setNrMode(b.dataset.nm); if (b.dataset.nm === 'me') nearMe(); else if (b.dataset.nm === 'place') $('#nr-place').focus(); else $('#nr-status').textContent = 'Tap anywhere on the map'; }));
  $$('#nr-radius button').forEach((b) => (b.onclick = () => { segOn('#nr-radius', b); NR.miles = +b.dataset.r; if (NR.center) searchNearby(); }));
  const placeSearch = async () => {
    const q = $('#nr-place').value.trim(); if (!q) return;
    $('#nr-status').textContent = 'Searching ' + q + '…';
    try { const r = await OfflineMap.Areas.geocode(q); if (!r.length) return ($('#nr-status').textContent = 'Place not found'); NR.center = { lat: r[0].lat, lng: r[0].lng, label: r[0].name.split(',')[0] }; searchNearby(); }
    catch (_) { $('#nr-status').textContent = 'Search needs internet'; }
  };
  $('#nr-go').onclick = placeSearch; $('#nr-place').onkeydown = (e) => { if (e.key === 'Enter') placeSearch(); };
  async function searchNearby() {
    const c = NR.center; if (!c) return;
    if (NR.map) { NR.map.map.flyTo({ center: [c.lng, c.lat], zoom: NR.miles > 50 ? 7 : NR.miles > 25 ? 8 : 9, duration: 600 }); NR.map.setMeetingSpot(c.lat, c.lng, c.label === 'you' ? 'You' : 'Search'); }
    $('#nr-status').textContent = 'Looking for rides within ' + NR.miles + ' mi…';
    if (!sb) return ($('#nr-status').textContent = 'Offline');
    const { data, error } = await sb.rpc('rides_near', { p_lat: c.lat, p_lng: c.lng, p_km: NR.miles * 1.609 });
    if (error) return ($('#nr-status').textContent = error.message);
    const el = $('#nr-list'); el.innerHTML = '';
    $('#nr-status').textContent = data.length ? data.length + (data.length === 1 ? ' ride' : ' rides') + ' near ' + c.label : 'No public rides within ' + NR.miles + ' mi of ' + c.label;
    NR.map && NR.map.setMarkers(data.map((r) => ({ id: r.id, lat: r.meeting_lat, lng: r.meeting_lng, label: r.name.slice(0, 14), color: r.status === 'live' ? '#e5322d' : '#2f8cff' })));
    data.forEach((r) => {
      const d = document.createElement('div'); d.className = 'ride-item nr-item';
      const when = r.status === 'live' ? 'LIVE NOW' : r.scheduled_at ? whenText(r) : 'Soon';
      d.innerHTML = `<span><b>${esc(r.name)}</b><br><small class="dim">${esc(when)} · ${esc(r.meeting_label || '')}</small><br><small class="dim">${(r.km / 1.609).toFixed(1)} mi away · ${r.riders} riding</small></span>`;
      const b = document.createElement('button'); b.className = 'key small primary'; b.textContent = 'JOIN'; b.onclick = () => joinPublic(r.id); d.appendChild(b); el.appendChild(d);
    });
  }
  { const fb = $('#st-forget'); if (fb) fb.onclick = async () => { if (!S.user || S.demo || !sb) return toast('Sign in first'); if (!confirm('Delete your saved positions from past rides?')) return; const { data, error } = await sb.rpc('forget_my_locations'); toast(error ? 'Could not delete. Try again.' : 'Deleted ' + (data || 0) + ' saved position' + (data === 1 ? '' : 's'), 3000); }; }
  /* Signed out: how many public rides are around and what they are called. When, where and who are for signed-in riders
     (the database gives a signed-out visitor nothing more: rides_teaser in db/2026-11-21-security-phase1.sql). */
  { const wb = $('#w-near'), wl = $('#w-near-list'); if (wb && wl) wb.onclick = () => {
      const say = (h) => { wl.hidden = false; wl.innerHTML = h; };
      if (!sb) return say('Offline. Try again with a signal.'); if (!navigator.geolocation) return say('This phone can’t share its location.');
      say('Looking around you…');
      navigator.geolocation.getCurrentPosition(async (p) => {
        const { data, error } = await sb.rpc('rides_teaser', { p_lat: p.coords.latitude, p_lng: p.coords.longitude, p_km: 80 });
        if (error) return say('Couldn’t check right now. Try again.');
        const L = Array.isArray(data) ? data : [];
        say(L.length ? `<b>${L.length} public ride${L.length === 1 ? '' : 's'} within 50 miles</b><ul>${L.map((r) => `<li>${esc(r.name)}${r.status === 'live' ? ' <i>LIVE NOW</i>' : ''}</li>`).join('')}</ul><small>Log in or sign up to see when and where, and to join.</small>` : '<b>No public rides within 50 miles right now.</b><small>Log in or sign up to create one.</small>');
      }, () => say('Turn on location for this site to see rides near you.'), { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 });
    }; }
  $('#btn-scan') && ($('#btn-scan').onclick = () => toast('QR scan comes with the native wrap — type the code for now'));

  /* ---------- offline maps screen ---------- */
  const MP = { center: null, miles: 25, ctl: null };
  async function fillMaps() {
    $('#st-pmtiles').value = localStorage.getItem('pmtiles') || '';
    $('#mp-src').textContent = localStorage.getItem('pmtiles') ? 'Using your map server' : 'Using OpenFreeMap (free, worldwide)';
    if (!MP.center) mpNearMe(); else mpEstimate();
    renderAreas();
  }
  function mpNearMe() {
    $('#mp-center').textContent = 'locating…';
    navigator.geolocation.getCurrentPosition((p) => { MP.center = { lat: p.coords.latitude, lng: p.coords.longitude, name: 'Around me' }; $('#mp-center').textContent = 'AROUND YOU'; mpEstimate(); },
      () => { $('#mp-center').textContent = 'location blocked — search a place'; }, { timeout: 10000, maximumAge: 60000 });
  }
  function mpEstimate() { if (!MP.center) return; const e = OfflineMap.Areas.estimate(MP.center.lat, MP.center.lng, MP.miles); $('#mp-est').textContent = `≈ ${e.tiles.toLocaleString()} tiles · about ${e.mb} MB · detail to zoom ${e.maxz}`; }
  $$('#mp-mode button').forEach((b) => (b.onclick = () => { segOn('#mp-mode', b); const place = b.dataset.mm === 'place'; $('#mp-place-wrap').hidden = !place; $('#mp-results').innerHTML = ''; if (place) $('#mp-place').focus(); else mpNearMe(); }));
  $$('#mp-radius button').forEach((b) => (b.onclick = () => { segOn('#mp-radius', b); MP.miles = +b.dataset.r; mpEstimate(); }));
  const mpSearch = async () => {
    const q = $('#mp-place').value.trim(); if (!q) return; const el = $('#mp-results'); el.innerHTML = '<div class="dim">Searching…</div>';
    try {
      const r = await OfflineMap.Areas.geocode(q); el.innerHTML = r.length ? '' : '<div class="dim">Not found</div>';
      r.forEach((p) => { const b = document.createElement('button'); b.className = 'ride-item'; b.style.width = '100%'; b.style.textAlign = 'left'; b.textContent = p.name; b.onclick = () => { MP.center = { lat: p.lat, lng: p.lng, name: p.name.split(',')[0] }; $('#mp-center').textContent = MP.center.name.toUpperCase(); el.innerHTML = ''; mpEstimate(); }; el.appendChild(b); });
    } catch (_) { el.innerHTML = '<div class="dim">Search needs internet</div>'; }
  };
  $('#mp-go').onclick = mpSearch; $('#mp-place').onkeydown = (e) => { if (e.key === 'Enter') mpSearch(); };
  $('#btn-mp-dl').onclick = async () => {
    if (!MP.center) return toast('Pick an area first'); if (!navigator.onLine) return toast('Connect to Wi-Fi to download');
    const est = OfflineMap.Areas.estimate(MP.center.lat, MP.center.lng, MP.miles);
    if (est.mb > 150 && !confirm(`This area is about ${est.mb} MB. Download on Wi-Fi. Continue?`)) return;
    MP.ctl = new AbortController(); $('#btn-mp-dl').disabled = true; $('#btn-mp-stop').hidden = false; $('#mp-prog').textContent = 'Starting…';
    try {
      const area = await OfflineMap.Areas.download({ lat: MP.center.lat, lng: MP.center.lng, miles: MP.miles, name: MP.center.name + ' · ' + MP.miles + ' mi' },
        (d, t, bytes) => { $('#mp-bar').style.width = (100 * d / t) + '%'; $('#mp-prog').textContent = `${d.toLocaleString()} / ${t.toLocaleString()} tiles · ${(bytes / 1048576).toFixed(1)} MB`; }, MP.ctl.signal);
      toast('Saved: ' + area.name + ' — works offline now', 3500);
    } catch (e) { toast(e.name === 'AbortError' ? 'Download stopped' : 'Download failed: ' + e.message, 4000); }
    $('#btn-mp-dl').disabled = false; $('#btn-mp-stop').hidden = true; MP.ctl = null; renderAreas();
  };
  $('#btn-mp-back').onclick = () => { if (S.obReturn) { S.obReturn = false; go('onboard'); obStep(2); } else go('home'); };
  $('#btn-mp-stop').onclick = () => MP.ctl && MP.ctl.abort();
  async function renderAreas() {
    const el = $('#mp-areas'); let list = [];
    try { list = await OfflineMap.Areas.list(); } catch (_) {}
    el.innerHTML = list.length ? '' : '<div class="dim">None yet — pick an area above</div>';
    list.forEach((ar) => {
      const d = document.createElement('div'); d.className = 'ride-item';
      d.innerHTML = `<span><b>${esc(ar.name)}</b><br><small class="dim">${(ar.bytes / 1048576).toFixed(0)} MB · ${new Date(ar.created).toLocaleDateString()}</small></span>`;
      const b = document.createElement('button'); b.className = 'key small ghost'; b.textContent = 'DELETE'; b.onclick = async () => { if (!confirm('Delete ' + ar.name + '?')) return; await OfflineMap.Areas.remove(ar.id); renderAreas(); };
      d.appendChild(b); el.appendChild(d);
    });
    const u = await OfflineMap.Areas.usage(); $('#mp-usage').textContent = u ? '· ' + (u / 1048576).toFixed(0) + ' MB used' : '';
  }
  $('#btn-mp-src').onclick = () => { const v = $('#st-pmtiles').value.trim(); if (v) localStorage.setItem('pmtiles', v); else localStorage.removeItem('pmtiles'); localStorage.removeItem('ofm'); toast('Map source saved'); fillMaps(); };

  /* ---------- rides list ---------- */
  /* MY RIDES: ride setups not finished yet (CONTINUE RIDE SETUP, in red) first, then the rider's rides. A past ride
     (ended or cancelled) and a solo ride can be deleted from the list: for a group ride only this rider's copy goes
     (ride_members.hidden_at; the ride and everyone else's history stay). */
  const PAST = ['ended', 'cancelled'];
  const trashSvg = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>';
  function listRow(el, html, open, del, label, cls) {
    const d = document.createElement('div'); d.className = 'ride-row' + (cls ? ' ' + cls : '');
    const b = document.createElement('button'); b.type = 'button'; b.className = 'ride-item'; b.innerHTML = html; b.onclick = open; d.appendChild(b);
    if (del) { const x = document.createElement('button'); x.type = 'button'; x.className = 'ride-del'; x.innerHTML = trashSvg; x.setAttribute('aria-label', 'Delete ' + label); x.onclick = async (e) => { e.stopPropagation(); if (await del()) d.remove(); }; d.appendChild(x); }
    el.appendChild(d); return d;
  }
  function renderDrafts(el) {
    const ds = drafts(); if (!ds.length) return;
    ds.forEach((d) => listRow(el, `<span><em class="ride-tag">CONTINUE RIDE SETUP</em><b>${esc((d.name || '').trim() || 'Untitled ride')}</b><small class="dim">${esc(STEP_NAMES[Math.min(STEPS, d.step || 1)] || '')} · saved ${new Date(d.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</small></span>`,
      () => draftOpen(d.id), () => draftDelete(d.id), 'ride setup ' + ((d.name || '').trim() || 'untitled'), 'ride-draft'));
  }
  async function hideRide(r) {
    if (!confirm('Delete “' + (r.name || 'this ride') + '” from your rides?\n\nOther riders keep it.')) return false;
    const { error } = await sb.from('ride_members').update({ hidden_at: new Date().toISOString() }).eq('ride_id', r.id).eq('user_id', S.user.id);
    if (error) { toast('Could not delete the ride. Try again.', 3000); return false; }
    toast('Ride deleted from your rides'); return true;
  }
  async function loadRides() {
    const el0 = $('#rides-list'); el0.innerHTML = '';
    try { window.Invites && Invites.load(); } catch (_) {}   // rides from riders you follow sit above your own (js/invites.js)
    renderDrafts(el0);
    if (!S.user || S.demo) { renderSoloRides(el0); if (!el0.children.length) el0.innerHTML = '<div class="dim">no rides yet</div>'; return; }
    const { data } = await sb.from('ride_members').select('role, hidden_at, rides(id,name,status,code,created_at)').eq('user_id', S.user.id).is('hidden_at', null).order('joined_at', { ascending: false }).limit(30);
    const el = $('#rides-list');
    (data || []).forEach((m) => { const r = m.rides; if (!r || m.hidden_at) return; const past = PAST.includes(r.status);
      listRow(el, `<span><b>${esc(r.name)}</b><small class="dim">${r.code} · ${m.role}</small></span><span class="dim">${r.status.toUpperCase()}</span>`, () => enterRide(r.id, true), past ? () => hideRide(r) : null, r.name || 'ride'); });
    renderSoloRides(el);
    if (!el.children.length) el.innerHTML = '<div class="dim">no rides yet</div>';
  }

  /* ---------- ride loading & realtime ---------- */
  /* ONE SESSION AT A TIME. A rider is in one thing at once: a solo ride, or one group ride. Going into another ride
     (joining by code or link, a public ride, an invite, MY RIDES) or starting JUST RIDE first ends what is on:
       solo ride under way   asks, then ends it and saves it to the rider's rides (no stats screen in the way)
       group ride under way  a rider is asked and leaves it; the leader is told to end it first (STOP)
       a ride's lobby        (not started) just closed here; the rider stays signed up for it
     The server enforces the same for rides under way (join_ride / join_public, db/2026-11-26-one-ride-session.sql). */
  const sessionKind = () => (S.demo || S.sim ? null : S.solo && S.startedAt ? 'solo' : S.ride ? (S.ride.status === 'live' && S.startedAt ? 'live' : 'lobby') : null);
  function endSoloQuiet() {
    try { if (window.ProfileCard) ProfileCard.logRide({ meters: S.trip, name: 'Solo ride', solo: true, lead: false, track: S.track, secs: S.startedAt ? (Date.now() - S.startedAt) / 1000 : 0, avg: S.speedN ? S.speedSum / S.speedN : 0, gain: S.elev?.gain || 0 }); } catch (_) {}
    try { const mi = Geo.metersToMiles(S.trip); localStorage.setItem('odo', ((+localStorage.getItem('odo') || 0) + (S.units === 'kmh' ? S.trip / 1000 : mi)).toFixed(1)); } catch (_) {}
    try { if (window.Picks) Picks.rode(S.track.slice()); } catch (_) {}
    let r = null; try { r = saveSoloRide(); } catch (_) {}
    leaveRide(); S.solo = false; document.body.classList.remove('solo');
    toast('Solo ride ended and saved' + (S.trip ? ' · ' + fmtDist(S.trip) : '') + '.', 3000);
    return r;
  }
  // true when it is fine to go on to `targetId` (null: a solo ride); false when the rider said no, or must end their ride first
  async function endSessionFor(targetId, what) {
    const k = sessionKind(); if (!k) return true;
    if (k !== 'solo' && targetId && S.ride && S.ride.id === targetId) return true;   // the same ride: nothing to end
    const here = S.ride ? '“' + (S.ride.name || 'this ride') + '”' : '';
    if (k === 'solo') { if (!confirm('You are on a solo ride.\n\nEnd it (it is saved to your rides) and ' + what + '?')) return false; endSoloQuiet(); return true; }
    if (k === 'live') {
      if (S.ride.host_id === S.user?.id) { toast('You are leading ' + here + '. End it first (STOP), then ' + what + '.', 5000); return false; }
      if (!confirm('You are riding with ' + here + '.\n\nLeave it and ' + what + '?')) return false;
      await markLeft(); leaveRide(); return true;
    }
    leaveRide(); return true;   // a lobby: closed here, still signed up
  }
  async function enterRide(id, toLobby = false) {
    if (!(await endSessionFor(id, 'open this ride'))) return;
    S.fromSnap = false;
    let { data: ride, error } = await sb.from('rides').select('*').eq('id', id).single();
    // No signal: a ride under way that this phone was in opens from what it kept (rideSnap), so the plan, the roster and
    // the regroup points are still there. It catches up by itself when the signal is back.
    if ((error || !ride) && (netFail(error) || noSignal())) { const sn = lsJSON('rideSnap', {}); if (sn.ride && sn.ride.id === id) { ride = sn.ride; error = null; S.fromSnap = true; toast('No signal. Showing the ride as this phone last had it.', 5000); } }
    if (error || !ride) return toast('Could not open ride');
    S.ride = ride; S.launch = freshLaunch(); await loadMembers();
    // A rider who left can come back: opening the ride again (RESUME, MY RIDES, an invite) asks, and yes puts them back in.
    // (Left as it was, they would sit in the ride unseen: not shared, and not allowed to read the others' positions.)
    { const me = S.members.get(S.user?.id);
      if (me && me.status === 'left' && !S.demo && (ride.status === 'scheduled' || ride.status === 'live')) {
        const back = () => { S.ride = null; S.members.clear(); go('home'); };
        if (!confirm('You left “' + (ride.name || 'this ride') + '”.\n\nRejoin it?')) return back();
        const { error: e2 } = await sb.from('ride_members').update({ status: 'synced', left_at: null }).eq('ride_id', id).eq('user_id', S.user.id);
        if (e2) { toast('Could not rejoin. Check your signal and try again.', 4000); return back(); }
        me.status = 'synced'; me.left_at = null; S.leftRideId = null; toast('You’re back in the ride', 2500);
      } else if (me && me.status !== 'left' && S.leftRideId === id) S.leftRideId = null; }
    subscribe(); loadFeed();
    if (ride.status === 'ended' || ride.status === 'cancelled') return showEnd();
    if (ride.status === 'live' && !toLobby) startRideUI(); else if (ride.status === 'live') startRideUI(); else renderLobby();
  }
  async function loadMembers() {
    let { data, error: merr } = await sb.from('ride_members').select('*, profile:profiles(*)').eq('ride_id', S.ride.id);
    if ((!data || (S.fromSnap && !data.length)) && (S.fromSnap || netFail(merr) || noSignal())) { const sn = lsJSON('rideSnap', {}); if (sn.ride && sn.ride.id === S.ride.id && Array.isArray(sn.members)) data = sn.members; }   // no signal: the roster this phone kept
    else if (data && data.length && S.ride.status === 'live') { try { localStorage.setItem('rideSnap', JSON.stringify({ at: Date.now(), ride: S.ride, members: data })); } catch (_) {} }
    S.members.clear(); (data || []).forEach((m) => S.members.set(m.user_id, m));
    const { data: pos } = await sb.from('positions').select('*').eq('ride_id', S.ride.id);
    S.positions.clear(); (pos || []).forEach((p) => { if (!isHiddenPos(p)) S.positions.set(p.user_id, p); });
    const { data: gr } = await sb.from('subgroups').select('*').eq('ride_id', S.ride.id).order('created_at');
    S.groups.clear(); (gr || []).forEach((g) => { g.color = safeColor(g.color); S.groups.set(g.id, g); });
  }
  async function loadFeed() {
    const { data } = await sb.from('ride_events').select('*').eq('ride_id', S.ride.id).in('type', ['on_way', 'late', 'cancel', 'message', 'reminder', 'check_in', 'ride_updated']).order('created_at', { ascending: false }).limit(30);
    S.feed = data || []; renderFeed();
  }
  function subscribe() {
    if (S.channel) sb.removeChannel(S.channel);
    // the live link reads as the signed-in rider: hand it the current sign-in before joining (a stale one is refused)
    try { sb.auth.getSession().then(({ data }) => { const t = data && data.session && data.session.access_token; if (t && sb.realtime && sb.realtime.setAuth) sb.realtime.setAuth(t); }).catch(() => {}); } catch (_) {}
    const f = 'ride_id=eq.' + S.ride.id;
    S.channel = sb.channel('ride:' + S.ride.id)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'positions', filter: f }, (p) => { window.Overwatch && Overwatch.rx(); if (p.new?.user_id) { if (isHiddenPos(p.new)) S.positions.delete(p.new.user_id); else S.positions.set(p.new.user_id, Object.assign(p.new, { _rx: Date.now() })); } })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ride_members', filter: f }, async () => { await loadMembers(); const scr = $('.screen.active')?.dataset.screen; if (scr === 'lobby') renderLobby(); if (scr === 'groups') renderGroups(); renderRiders(); renderRollcall(); })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'rides', filter: 'id=eq.' + S.ride.id }, (p) => { window.Overwatch && Overwatch.rx(); rideRow(p.new); })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'ride_events', filter: f }, (p) => { window.Overwatch && Overwatch.rx(); if (window.Overwatch && !Overwatch.seenEvent(p.new)) return; onEvent(p.new); })
      .subscribe((st, err) => { $('#led-sync').classList.toggle('blue', st === 'SUBSCRIBED'); window.Overwatch && Overwatch.channel(st, err); });
  }
  // a changed ride row, from the live link or fetched by Overwatch while the link is down
  function rideRow(n) { if (!S.ride || !n || n.id !== S.ride.id) return; const was = S.ride.status; S.ride = n; syncDest(); if ($('.screen.active')?.dataset.screen === 'lobby') renderLobby(); if (n.status === 'cancelled') { toast('This ride was cancelled by the host', 5000); say('Ride cancelled'); } if (was !== 'live' && n.status === 'live') { fx('start'); startRideUI(); if (!(window.Waves && Waves.holding())) rideStartedCue(); } if (n.status === 'ended') showEnd(); }
  function onEvent(e) {
    const who = nameOf(e.user_id);
    if (e.type === 'sos') { S.sos = e; $('#led-sos').classList.add('bad'); const own911 = e.user_id === S.user?.id && e.payload?.call911; if (!own911) { const k = e.payload?.crash || e.payload?.kind === 'crash' ? 'rider_down' : e.payload?.kind === 'medical' ? 'medical' : 'sos'; cue(k, e.payload?.crash ? 'Possible crash. ' + who + ' may be down' : e.payload?.call911 ? 'Emergency. ' + who + ' is calling 9 1 1' : 'S O S from ' + who, { then: who }); showEmergency(e); } }
    if (e.type === 'sos_cleared') { S.sos = null; $('#led-sos').classList.remove('bad'); toast('SOS cleared'); if ($('.screen.active')?.dataset.screen === 'emergency') go('ride'); }
    if (e.type === 'roll_call') { S.rollcall = e; S.responses.clear(); if (e.user_id !== S.user?.id) { cue('roll_call', 'Roll call'); go('rollcall'); } renderRollcall(); }
    if (e.type === 'ride_ready') { S.launch.leaderReady = true; if (e.user_id !== S.user?.id) { say('Leader is ready'); toast('Leader is ready. Tap READY', 4000); if ($('.screen.active')?.dataset.screen !== 'ride') startRideUI(); } launchTick(); }
    if (e.type === 'rider_ready') { S.launch.ready.add(e.user_id); launchTick(); }
    if (e.type === 'countdown' && e.payload?.at) rollOut(e.payload.at, e.payload.waves);
    // a rider answers for themself; a team lead may check in a rider of their own team, a main leader anyone (payload.for)
    if (e.type === 'roll_call_response') { const f = e.payload?.for; S.responses.add(f && canCheckIn(e.user_id, f) ? f : e.user_id); renderRollcall(); }
    if (e.type === 'left_behind' && e.user_id !== S.user?.id) { const mtr = +e.payload?.meters || 0; S.behind.set(e.user_id, { t: Date.now(), m: mtr }); alertUI({ kind: 'behind', icon: '↩', title: firstOf(e.user_id).toUpperCase() + ' FELL BEHIND', sub: mtr ? fmtDist(mtr) + ' BEHIND THE LEADER' : 'OUTSIDE THE GROUP RADIUS', color: '#ffb020', uid: e.user_id, say: firstOf(e.user_id) + ' fell behind' }); renderRiders(); }
    if (e.type === 'rider_silent' && e.user_id !== S.user?.id) {   // from the ride manager: not heard from, away from the group
      const mine = S.members.get(S.user?.id), tell = isMainLead(S.user?.id) || (mine && (mine.role === 'sweep' || mine.role === 'subhost'));
      if (tell) { const rg = window.Regroup && Regroup.nextFor ? Regroup.nextFor(e.lat, e.lng) : null, t = 'No word from ' + firstOf(e.user_id) + ' for ' + (e.payload?.minutes || 5) + ' minutes.' + (rg ? ' Their phone sends them to ' + rg.label + '.' : '');
        toast(t, 8000); say(t); alertUI({ title: 'NO WORD FROM ' + firstOf(e.user_id).toUpperCase(), sub: 'LAST SEEN ' + (e.payload?.minutes || 5) + ' MIN AGO', uid: e.user_id, color: '#ffb020', icon: '📡' }); }
    }
    if (e.type === 'rejoined' && e.user_id !== S.user?.id) { S.behind.delete(e.user_id); toast(who + ' is back with the group'); alertUI({ clear: e.user_id }); renderRiders(); }
    if (e.type === 'stop') { cue('ride_paused', 'Group stop'); showAlert('GROUP STOP', 'warn'); }
    if (e.type === 'resume') { hideAlert(); toast('Rolling again'); cue('ride_resumed', 'Rolling again'); }
    if (['on_way', 'late', 'cancel', 'message', 'reminder', 'check_in', 'ride_updated'].includes(e.type)) {
      S.feed.unshift(e); renderFeed();
      // map-layer data (fuel range, no-signal spots) rides along as a message without text: keep it, but say nothing
      if (e.user_id !== S.user?.id && (e.type !== 'message' || e.payload?.text)) {
        const t = feedText(e); toast(t, 4000); notify(S.ride?.name || 'Ridanza', t);
        if (e.type === 'reminder') say('Reminder. ' + (e.payload?.text || 'Roll out soon'));
        else if (S.ride?.host_id === S.user?.id && e.type !== 'ride_updated') { if (e.payload?.joined) cue('new_rider', t, { then: firstOf(e.user_id) }); else say(t); }
      }
    }
  }
  function feedText(e) {
    const who = nameOf(e.user_id), p = e.payload || {};
    return { on_way: who + ' is on the way', late: who + ' is running late' + (p.minutes ? ' (' + p.minutes + ' min)' : ''), cancel: who + " can't make it", message: who + ': ' + (p.text || ''), reminder: '⏰ ' + (p.text || 'Roll out soon'), check_in: who + ' checked in', ride_updated: (p.text || 'Ride updated') }[e.type] || e.type;
  }
  function renderFeed() {
    const el = $('#lb-feed'); if (!el) return; $('#lb-feed-wrap').hidden = !S.feed.some((e) => e.type !== 'message' || e.payload?.text);
    el.innerHTML = S.feed.filter((e) => e.type !== 'message' || e.payload?.text).slice(0, 12).map((e) => `<div class="feed-row"><span>${esc(feedText(e))}</span><small>${new Date(e.created_at || Date.now()).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</small></div>`).join('');
  }
  function notify(title, body) {
    if (S.pushOn) return;
    try { if ('Notification' in window && Notification.permission === 'granted' && document.visibilityState !== 'visible') navigator.serviceWorker?.getRegistration().then((r) => r ? r.showNotification(title, { body, icon: 'icon-192.png', tag: 'vici-' + Date.now() }) : new Notification(title, { body })); } catch (_) {}
  }
  // sends at once and returns a promise. (The database call only goes out when something waits on it, so callers that
  // did not wait, such as falling behind, leader ready and the start countdown, were never actually reaching the group.)
  /* OUTBOX. With no signal, what a rider tells the group (an SOS, WAIT FOR ME and the other alerts, a message, a roll call
     answer, falling behind or back) is kept on the phone, in order, and sent the moment the signal is back, marked with
     when it really happened (payload.queued_at). Timed things (the countdown, READY) are not kept: late they would be wrong.
     Kept through a reload, for 3 hours at most. */
  const OUTBOX = 'rideOutbox', KEEP = ['sos', 'sos_cleared', 'message', 'left_behind', 'rejoined', 'roll_call_response', 'check_in', 'on_way', 'late', 'cancel', 'stop', 'resume', 'note', 'pit_stop'];
  const outbox = () => lsJSON(OUTBOX, []).filter((r) => r && Date.now() - (r.at || 0) < 3 * 3600e3);
  const keepOut = (row) => { try { const q = outbox(); q.push(Object.assign({}, row, { at: Date.now() })); localStorage.setItem(OUTBOX, JSON.stringify(q.slice(-40))); } catch (_) {}
    toast(row.type === 'sos' ? 'No signal. Your SOS goes to your riders the moment the signal is back. A call to 911 can still get through.' : 'No signal. Sent to your riders when the signal is back.', 5000); };
  let flushing = false;
  async function flushOutbox() {
    if (flushing || !sb || !S.user) return; let q = outbox(); if (!q.length) { localStorage.removeItem(OUTBOX); return; } flushing = true; let sent = 0;
    try { while (q.length) { const r = q[0], row = { ride_id: r.ride_id, user_id: r.user_id, type: r.type, payload: Object.assign({}, r.payload, { queued_at: new Date(r.at).toISOString() }), lat: r.lat, lng: r.lng };
        if (row.user_id !== S.user.id) { q.shift(); continue; }
        let res; try { res = await sb.from('ride_events').insert(row); } catch (error) { res = { error }; }
        if (res && res.error && netFail(res.error)) break;   // still no signal: try again later
        q.shift(); if (!res || !res.error) sent++; localStorage.setItem(OUTBOX, JSON.stringify(q)); }   // (refused for another reason, e.g. the ride is over: dropped)
    } finally { flushing = false; }
    if (!q.length) localStorage.removeItem(OUTBOX); if (sent) toast('Signal back: ' + sent + (sent === 1 ? ' alert' : ' alerts') + ' sent to your riders.', 3500);
  }
  window.addEventListener('online', () => setTimeout(flushOutbox, 1500)); setInterval(() => { if (lsJSON(OUTBOX, []).length && !noSignal()) flushOutbox(); }, 15000);
  const event = (type, payload = {}) => {
    const row = { ride_id: S.ride.id, user_id: S.user.id, type, payload, lat: S.me?.lat ?? null, lng: S.me?.lng ?? null }, keep = KEEP.includes(type) && !S.demo && !(type === 'message' && payload && !payload.text && !payload.alert);   // (an automatic status, e.g. fuel, is replaced by the next one: not kept)
    const out = (error) => { if (keep && netFail(error)) { keepOut(row); return { error: null, queued: true }; } return { error }; };
    try { if (keep && lsJSON(OUTBOX, []).length && navigator.onLine === false) { keepOut(row); return Promise.resolve({ error: null, queued: true }); }   // keep the order: behind what is already waiting
      return sb.from('ride_events').insert(row).then((r) => (r && r.error ? out(r.error) : r), out); } catch (error) { return Promise.resolve(out(error)); } };

  /* ---------- lobby ---------- */
  const fmtT = (d) => new Date(d).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  function renderLobby() {
    const r = S.ride; if ($('.screen.active')?.dataset.screen !== 'lobby') go('lobby');
    $('#lb-name').textContent = r.name.toUpperCase(); $('#lb-code').textContent = r.code; $('#lb-spec').textContent = r.spectator_code;
    $('#lb-meet').textContent = (r.meeting_label || (r.meeting_lat ? r.meeting_lat.toFixed(3) + ', ' + r.meeting_lng.toFixed(3) : '—')).toUpperCase();
    $('#lb-radius').textContent = r.radius_ft + ' FT'; $('#lb-status').textContent = r.status.toUpperCase(); $('#share-preview').textContent = eventText(r);
    $('#lb-when').textContent = r.scheduled_at ? new Date(r.scheduled_at).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }).toUpperCase() : 'NOW';
    $('#lb-row-checkin').hidden = !r.checkin_at; if (r.checkin_at) $('#lb-checkin').textContent = fmtT(r.checkin_at);
    $('#lb-row-rollout').hidden = !r.scheduled_at; if (r.scheduled_at) $('#lb-rollout').textContent = fmtT(r.scheduled_at);
    $('#lb-row-notes').hidden = !r.notes; $('#lb-notes').textContent = r.notes || '';
    const rt = routeText(r); $('#lb-row-route').hidden = !rt.length; $('#lb-route').textContent = rt.join('\n');
    $('#lb-row-end').hidden = !r.end_label && r.end_lat == null; $('#lb-end').textContent = r.end_label || 'End point set';
    const host = isMainLead(S.user?.id); $$('#lobby-keys-dummy, .host-only').forEach((b) => (b.hidden = !host)); $('#btn-start').hidden = !host;
    const me = S.members.get(S.user?.id); const rs = me?.rsvp || 'going';
    $('#lb-mystatus').textContent = RSVP_TXT[rs] + (me?.rsvp_note && rs === 'late' ? ' · ' + me.rsvp_note : ''); $('#lb-mystatus').style.color = RSVP_COL[rs];
    const el = $('#lb-members'); el.innerHTML = '';
    const list = [...S.members.values()].filter((m) => m.status !== 'left').sort((a, b) => (a.role === 'host' ? -1 : 0) - (b.role === 'host' ? -1 : 0));
    list.forEach((m) => el.appendChild(memberRow(m, false)));
    $('#lb-push').hidden = !!S.pushOn || S.demo;
    startLobbyGps(); checkReminder();
  }
  /* share my location in the lobby only close to ride time, or once I'm on the way */
  /* Who can see me. A rider is visible to the ride from the moment they join, wherever they are, and may switch that off.
     From check-in time (or roll-out time when there is no check-in; straight away when the ride has no set time, and
     always while it is live) sharing is required, unless the rider has cancelled. A cancelled rider is never shared. */
  const visFrom = (r) => { const t = r && (r.checkin_at || r.scheduled_at); return t ? new Date(t).getTime() : 0; };
  const myRsvp = () => S.members.get(S.user?.id)?.rsvp;
  const mustShare = () => !!S.ride && !!S.members.get(S.user?.id) && myRsvp() !== 'cancelled' && (S.ride.status === 'live' || Date.now() >= visFrom(S.ride));
  const hiddenByMe = () => !!S.ride && localStorage.getItem('hideLoc:' + S.ride.id) === '1' && !mustShare();
  function shouldShareLobby() {
    const r = S.ride, me = S.members.get(S.user?.id); if (!r || S.demo || !me) return false;
    if (me.rsvp === 'cancelled') return false;
    if (me.status === 'left' || S.leftRideId === r.id) return false;   // left this ride: nothing to share
    return !hiddenByMe();
  }
  // A hidden rider's row is overwritten with a marker (no real coordinates) so the last known spot disappears for everyone.
  const HIDDEN_ACC = -1, isHiddenPos = (p) => !p || p.accuracy_m === HIDDEN_ACC || p.lat == null;
  async function blankMyPos() { if (!S.ride || S.demo || !S.user) return; S.positions.delete(S.user.id); try { await posSend({ ride_id: S.ride.id, user_id: S.user.id, lat: 0, lng: 0, speed_mph: null, heading: null, accuracy_m: HIDDEN_ACC, recorded_at: new Date().toISOString() }); } catch (err) { console.warn(err); } }
  async function setVisible(on) {
    if (!S.ride) return false;
    if (!on && mustShare()) return false;
    localStorage.setItem('hideLoc:' + S.ride.id, on ? '0' : '1');
    if (on) { S.lastLobbyUp = 0; S.posBlank = null; syncShare(); } else { stopLobbyGps(); S.posBlank = S.ride.id; await blankMyPos(); }
    return true;
  }
  // keeps sharing in step with the rules above; called every second or so while in a ride
  function syncShare() {
    if (!S.ride || S.demo || !S.user) return;
    const share = shouldShareLobby();
    if (!S.tick) { if (share) startLobbyGps(); else stopLobbyGps(); }      // once the ride view is running it uploads by itself
    if (!share && S.posBlank !== S.ride.id) { S.posBlank = S.ride.id; blankMyPos(); }   // hidden or cancelled: wipe what others can see
    if (share && S.posBlank) { S.posBlank = null; S.lastLobbyUp = 0; S.lastUpsert = 0; }   // back on: send the real position at once
  }
  function startLobbyGps() {
    if (S.lobbyWatch != null || !shouldShareLobby()) return;
    S.lobbyWatch = navigator.geolocation.watchPosition(async (p) => {
      const c = p.coords; S.gpsT = Date.now(); S.me = { lat: c.latitude, lng: c.longitude, speed: c.speed || 0, heading: c.heading, acc: c.accuracy, t: Date.now() };
      if (S.ride && S.lobbyRideId !== S.ride.id) { S.lobbyRideId = S.ride.id; S.lastLobbyUp = 0; }   // a new ride shares at once: the 15 s spacing is per ride
      if (Date.now() - S.lastLobbyUp < 15000 || !S.ride || !sb || !S.user) return; S.lastLobbyUp = Date.now();
      await posSend({ ride_id: S.ride.id, user_id: S.user.id, lat: c.latitude, lng: c.longitude, accuracy_m: c.accuracy, battery: S.battery, recorded_at: new Date().toISOString() });
      autoCheckIn();
    }, () => {}, { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 });
  }
  function stopLobbyGps() { if (S.lobbyWatch != null) { navigator.geolocation.clearWatch(S.lobbyWatch); S.lobbyWatch = null; } }
  const distToMeet = (lat, lng) => (S.ride?.meeting_lat != null && lat != null) ? Geo.distanceMeters(lat, lng, S.ride.meeting_lat, S.ride.meeting_lng) : null;
  async function autoCheckIn() {
    const me = S.members.get(S.user?.id), r = S.ride; if (!me || !S.me || me.rsvp === 'checked_in' || me.rsvp === 'cancelled') return;
    const d = distToMeet(S.me.lat, S.me.lng); if (d == null || d > (r.checkin_radius_ft || 300) / 3.28084) return;
    await setRsvp('checked_in'); event('check_in'); toast('Checked in at the meeting spot ✔');
  }
  async function setRsvp(rsvp, note = null) {
    const me = S.members.get(S.user.id); if (me) { me.rsvp = rsvp; me.rsvp_note = note; }
    await sb.from('ride_members').update({ rsvp, rsvp_note: note, checked_in_at: rsvp === 'checked_in' ? new Date().toISOString() : null }).eq('ride_id', S.ride.id).eq('user_id', S.user.id);
    if ($('.screen.active')?.dataset.screen === 'lobby') renderLobby();
  }
  $$('[data-st]').forEach((b) => (b.onclick = async () => {
    if (S.demo) return toast('Demo mode');
    const k = b.dataset.st;
    if (k === 'on_way') { await setRsvp('on_way'); await event('on_way'); startLobbyGps(); toast('Host notified: on your way'); }
    if (k === 'late') { const m = prompt('About how many minutes late?', '15'); if (m === null) return; const min = parseInt(m) || null; await setRsvp('late', min ? min + ' min' : null); await event('late', { minutes: min }); startLobbyGps(); toast('Host notified: running late'); }
    if (k === 'cancel') { if (!confirm("Let the group know you can't make it?")) return; await setRsvp('cancelled'); await event('cancel'); stopLobbyGps(); toast('Host notified'); }
    if (k === 'message') { const t = prompt('Message to the group'); if (!t || !t.trim()) return; await event('message', { text: t.trim().slice(0, 240) }); toast('Sent'); }
  }));
  /* reminders: host can send now; everyone with the app open also gets one automatically */
  function reminderText(r) {
    const parts = ['Roll out ' + (r.scheduled_at ? fmtT(r.scheduled_at) : 'soon')]; if (r.checkin_at) parts.push('check in by ' + fmtT(r.checkin_at)); if (r.meeting_label) parts.push('at ' + r.meeting_label);
    return r.name + ': ' + parts.join(', ');
  }
  $('#btn-remind').onclick = async () => { await event('reminder', { text: reminderText(S.ride) }); toast('Reminder sent to all riders'); };
  function checkReminder() {
    const r = S.ride; if (!r || !r.scheduled_at || !r.reminder_min || S.remindedFor === r.id + r.scheduled_at) return;
    const at = new Date(r.scheduled_at) - r.reminder_min * 60e3, now = Date.now();
    if (now >= at && now < new Date(r.scheduled_at)) { S.remindedFor = r.id + r.scheduled_at; const t = reminderText(r); toast('⏰ ' + t, 6000); say('Reminder. ' + t); notify('Ride reminder', t); }
  }
  setInterval(() => { if (S.ride && S.ride.status === 'scheduled') checkReminder(); }, 30000);
  $('#btn-edit-ride').onclick = () => openEdit();
  $('#btn-lobby-rollcall').onclick = () => { fx('tap'); startRideUI(); };

  /* ---------- groups & sub-officers (host) ---------- */
  let grColor = GROUP_COLORS[0];
  $('#gr-colors').innerHTML = GROUP_COLORS.map((c, i) => `<button class="sw${i ? '' : ' on'}" data-c="${c}" style="background:${c}" aria-label="color ${i + 1}"></button>`).join('');
  $$('#gr-colors .sw').forEach((b) => (b.onclick = () => { grColor = b.dataset.c; $$('#gr-colors .sw').forEach((x) => x.classList.toggle('on', x === b)); }));
  $('#btn-groups').onclick = () => { go('groups'); renderGroups(); };
  $('#btn-gr-back').onclick = () => renderLobby();
  $('#btn-gr-add').onclick = async () => {
    const name = $('#gr-name').value.trim() || 'Group ' + String.fromCharCode(65 + S.groups.size);
    const { data, error } = await sb.from('subgroups').insert({ ride_id: S.ride.id, name, color: grColor, code: code(4) }).select().single();
    if (error) return toast(error.message); S.groups.set(data.id, data); $('#gr-name').value = ''; renderGroups();
  };
  function memberOpts(sel) { return [...S.members.values()].filter((m) => m.role !== 'spectator' && m.status !== 'left').map((m) => `<option value="${m.user_id}"${m.user_id === sel ? ' selected' : ''}>${esc(m.profile?.display_name || 'Rider')}</option>`).join(''); }
  function renderGroups() {
    const gl = $('#gr-list'); gl.innerHTML = S.groups.size ? '' : '<div class="dim">No groups yet. Add one above, then give it a leader (sub-officer) and riders.</div>';
    for (const g of S.groups.values()) {
      const d = document.createElement('div'); d.className = 'member';
      d.innerHTML = `<span class="gchip" style="background:${g.color}"></span><span class="name">${esc(g.name)}</span><small class="dim">LEADER</small><select data-lead="${g.id}"><option value="">—</option>${memberOpts(g.leader_id)}</select><button class="key small ghost" data-delg="${g.id}">✕</button>`;
      gl.appendChild(d);
    }
    $$('[data-lead]').forEach((s) => (s.onchange = async () => {
      const gid = s.dataset.lead, uid = s.value || null, prev = S.groups.get(gid).leader_id;
      await sb.from('subgroups').update({ leader_id: uid }).eq('id', gid); S.groups.get(gid).leader_id = uid;
      if (prev && prev !== uid) await sb.from('ride_members').update({ role: 'rider' }).eq('ride_id', S.ride.id).eq('user_id', prev).eq('role', 'subhost');
      if (uid) await sb.from('ride_members').update({ role: 'subhost', subgroup_id: gid }).eq('ride_id', S.ride.id).eq('user_id', uid);
      await loadMembers(); renderGroups(); toast(uid ? 'Sub-officer assigned' : 'Leader removed');
    }));
    // a team's leader goes back to rider with the team (db/r1/r1_06): only the creator makes someone a co-leader
    const refused = (error) => { if (!error) return false; toast(/creator/i.test(error.message || '') ? error.message : 'Could not change that: ' + (error.message || 'try again'), 4500); return true; };
    $$('[data-delg]').forEach((b) => (b.onclick = async () => { if (!confirm('Delete this group?')) return; const gid = b.dataset.delg;
      let r = await sb.from('ride_members').update({ subgroup_id: null, role: 'rider' }).eq('ride_id', S.ride.id).eq('subgroup_id', gid).eq('role', 'subhost');
      if (!refused(r.error)) r = await sb.from('ride_members').update({ subgroup_id: null }).eq('ride_id', S.ride.id).eq('subgroup_id', gid);
      if (!refused(r.error)) refused((await sb.from('subgroups').delete().eq('id', gid)).error);
      await loadMembers(); renderGroups(); }));
    const ml = $('#gr-members'); ml.innerHTML = '<div class="share-title">RIDERS</div>';
    for (const m of S.members.values()) {
      if (m.status === 'left' || m.role === 'host') continue;
      const d = document.createElement('div'); d.className = 'member'; const g = S.groups.get(m.subgroup_id);
      d.innerHTML = `<span class="av av-sm" data-card="${esc(m.user_id)}" role="button" tabindex="0" aria-label="Open ${esc(m.profile?.display_name || 'Rider')}’s profile" style="${avStyle(avOf(m))};box-shadow:0 0 0 2px ${g ? g.color : 'transparent'}"></span><span class="name">${esc(m.profile?.display_name || 'Rider')}</span>
        <select data-grp="${m.user_id}"><option value="">No group</option>${[...S.groups.values()].map((x) => `<option value="${x.id}"${x.id === m.subgroup_id ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
        <select data-role="${m.user_id}"${!isCreator() && m.role === 'subhost' ? ' disabled' : ''}>${['rider', 'subhost', 'medic', 'mechanic', 'sweep', 'spectator'].filter((r) => r !== 'subhost' || isCreator() || m.role === 'subhost').map((r) => `<option value="${r}"${r === m.role ? ' selected' : ''}>${r === 'subhost' ? (m.subgroup_id ? 'team leader' : 'co-leader') : r}</option>`).join('')}</select>`;   // co-leaders are named by the creator only
      ml.appendChild(d);
    }
    $$('[data-grp]').forEach((s) => (s.onchange = async () => { const m = S.members.get(s.dataset.grp), gid = s.value || null, upd = { subgroup_id: gid };
      if (m && m.role === 'subhost' && m.subgroup_id && !gid) upd.role = 'rider';   // a team leader with no team is a rider, not a co-leader
      const { error } = await sb.from('ride_members').update(upd).eq('ride_id', S.ride.id).eq('user_id', s.dataset.grp);
      if (refused(error)) { await loadMembers(); return renderGroups(); } if (m) Object.assign(m, upd); renderGroups(); }));
    $$('[data-role]').forEach((s) => (s.onchange = async () => { const { error } = await sb.from('ride_members').update({ role: s.value }).eq('ride_id', S.ride.id).eq('user_id', s.dataset.role);
      if (refused(error)) { await loadMembers(); return renderGroups(); } const m = S.members.get(s.dataset.role); if (m) m.role = s.value; }));
  }

  function memberRow(m) {
    const d = document.createElement('div'); d.className = 'member';
    const g = S.groups.get(m.subgroup_id), rs = m.rsvp || 'going', pos = S.positions.get(m.user_id);
    const dm = pos ? distToMeet(pos.lat, pos.lng) : null;
    const where = rs === 'checked_in' ? 'AT MEET' : dm != null ? fmtDist(dm) + ' away' : '';
    const role = m.role === 'subhost' ? (leadsTeam(m.user_id) ? 'TEAM LEADER' : 'CO-LEADER') : m.role.toUpperCase();
    d.innerHTML = `<span class="av av-sm" data-card="${esc(m.user_id)}" role="button" tabindex="0" aria-label="Open ${esc(m.profile?.display_name || 'Rider')}’s profile" style="${avStyle(avOf(m))};box-shadow:0 0 0 2px ${g ? g.color : 'transparent'}" title="${g ? esc(g.name) : ''}"></span><span class="name">${esc(m.profile?.display_name || 'Rider')}<br><small class="role" style="color:${ROLE_COLORS[m.role]}">${role}${g ? ' · ' + esc(g.name) : ''}</small></span><span class="st" style="text-align:right"><b style="color:${RSVP_COL[rs]}">${RSVP_TXT[rs]}</b><br><small class="dim">${where}</small>${seenLine(m.user_id)}</span>`;
    return d;
  }
  /* ---------- share event: text / social / print / calendar ---------- */
  function whenText(r) { return r.scheduled_at ? new Date(r.scheduled_at).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'Now'; }
  const joinUrl = (r) => 'https://ridanza-r1.vercel.app/i/' + r.code;
  const mapsUrl = (r) => r.meeting_lat ? `https://maps.google.com/?q=${r.meeting_lat},${r.meeting_lng}` : r.meeting_label ? 'https://maps.google.com/?q=' + encodeURIComponent(r.meeting_label) : '';
  function eventText(r) {
    const day = r.scheduled_at ? new Date(r.scheduled_at).toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }) : 'Today — riding now';
    const L = [`🏍️ You're invited to a Ride Out with the RIDANZA app!`, '', `▶ ${r.name.toUpperCase()}`, '', `📅 ${day}`];
    if (r.checkin_at) L.push(`⏱ Check-in  ${fmtT(r.checkin_at)}`);
    if (r.scheduled_at) L.push(`🏁 Roll out  ${fmtT(r.scheduled_at)}`);
    if (r.meeting_label || r.meeting_lat) { L.push('', `📍 ${r.meeting_label || 'Meeting spot'}`); if (mapsUrl(r)) L.push(mapsUrl(r)); }
    const rt = routeText(r); if (rt.length) L.push('', '🛣 Planned stops', ...rt);
    if (r.end_label || r.end_lat != null) L.push('', `🏁 Ends at ${r.end_label || 'end point'}`);
    if (r.notes) L.push('', `📝 ${r.notes}`);
    L.push('', `🔑 Ride code: ${r.code}`, '👉 Tap to join:', joinUrl(r));
    return L.join('\n');
  }
  function icsFile(r) {
    const ro = r.scheduled_at ? new Date(r.scheduled_at) : new Date(), s = r.checkin_at ? new Date(r.checkin_at) : ro, e = new Date(ro.getTime() + 3 * 3600e3);
    const alarm = r.reminder_min ? ['BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + ('Roll out at ' + fmtT(ro) + ' - ' + r.name).replace(/[,;]/g, ' '), 'TRIGGER;RELATED=START:-PT' + Math.max(0, r.reminder_min - Math.round((ro - s) / 60000)) + 'M', 'END:VALARM'] : [];
    const f = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const esc = (t) => String(t).replace(/[\\;,]/g, (c) => '\\' + c).replace(/\n/g, '\\n');
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Ridanza//Ride//EN', 'BEGIN:VEVENT', 'UID:' + r.id + '@viciniti', 'DTSTAMP:' + f(new Date()), 'DTSTART:' + f(s), 'DTEND:' + f(e),
      'SUMMARY:' + esc('Group ride: ' + r.name), 'LOCATION:' + esc(r.meeting_label || (r.meeting_lat ? r.meeting_lat + ',' + r.meeting_lng : '')), 'DESCRIPTION:' + esc(eventText(r)), 'URL:' + joinUrl(r), ...alarm, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  }
  function loadQR() { return window.qrcode ? Promise.resolve() : new Promise((ok, no) => { const s = document.createElement('script'); s.src = '/vendor/qrcode.js'; s.onload = ok; s.onerror = no; document.head.appendChild(s); }); }
  async function printFlyer(r) {
    let qr = '';
    try { await loadQR(); const q = qrcode(0, 'M'); q.addData(joinUrl(r)); q.make(); qr = q.createSvgTag({ cellSize: 6, margin: 2, scalable: true }); } catch (_) {}
    const esc = (t) => String(t ?? '').replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
    $('#print-flyer').innerHTML = `<div class="pf"><div class="pf-brand">YOU'RE INVITED · RIDANZA RIDE OUT</div><h1>${esc(r.name)}</h1>
      <div class="pf-row"><b>WHEN</b><span>${esc(whenText(r))}</span></div>${r.checkin_at ? `<div class="pf-row"><b>CHECK-IN</b><span>${esc(fmtT(r.checkin_at))}</span></div>` : ''}${r.scheduled_at ? `<div class="pf-row"><b>ROLL OUT</b><span>${esc(fmtT(r.scheduled_at))}</span></div>` : ''}${r.notes ? `<div class="pf-row"><b>NOTES</b><span>${esc(r.notes)}</span></div>` : ''}
      <div class="pf-row"><b>MEET</b><span>${esc(r.meeting_label || (r.meeting_lat ? r.meeting_lat.toFixed(5) + ', ' + r.meeting_lng.toFixed(5) : 'TBA'))}</span></div>
      ${mapsUrl(r) ? `<div class="pf-row"><b>MAP</b><span>${esc(mapsUrl(r))}</span></div>` : ''}
      <div class="pf-code"><small>RIDE CODE</small>${esc(r.code)}</div>
      ${qr ? `<div class="pf-qr">${qr}<small>SCAN TO JOIN</small></div>` : ''}
      <div class="pf-url">${esc(joinUrl(r))}</div><div class="pf-foot">Meet · Follow · Nobody left behind</div></div>`;
    setTimeout(() => window.print(), 150);
  }
  /* invite flyer: the invite artwork with this ride's details painted on it */
  let flyerP = null;
  const flyerImg = () => flyerP || (flyerP = Promise.all(Array.from({ length: 7 }, (_, i) => fetch('fx' + i + '.bin').then((r) => { if (!r.ok) throw new Error('flyer ' + i); return r.arrayBuffer(); })))
    .then((bs) => { const all = new Uint8Array(bs.reduce((a, b) => a + b.byteLength, 0)); let o = 0; bs.forEach((b) => { all.set(new Uint8Array(b), o); o += b.byteLength; });
      return new Promise((res, rej) => { const img = new Image(); img.onload = () => res(img); img.onerror = rej; img.src = URL.createObjectURL(new Blob([all], { type: 'image/jpeg' })); }); })
    .catch((e) => { flyerP = null; throw e; }));
  async function flyerBlob(r) {
    const img = await flyerImg(), W = 1152, H = 1728, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
    x.drawImage(img, 0, 0, W, H);
    const when = r.scheduled_at ? new Date(r.scheduled_at) : null;
    const date = when ? when.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) : 'Today';
    const time = when ? (r.checkin_at ? 'Check-in ' + fmtT(r.checkin_at) + '  ·  Roll out ' + fmtT(r.scheduled_at) : 'Roll out ' + fmtT(r.scheduled_at)) : 'Rolling now';
    const rows = [['RIDE TITLE:', r.name || 'Group Ride', 1270], ['DATE:', date, 1365], ['TIME:', time, 1460], ['LOCATION:', r.meeting_label || 'RIDANZA ride app', 1563]];
    x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.fillStyle = '#fff'; x.shadowColor = 'rgba(0,0,0,.85)'; x.shadowBlur = 8; x.shadowOffsetY = 2;
    for (const [lab, val, y] of rows) {
      let size = 54, lw = 0, vw = 0; const maxW = 840;
      for (;;) { x.font = `800 ${size}px "Exo 2", system-ui, sans-serif`; lw = x.measureText(lab + ' ').width; x.font = `500 ${size}px "Exo 2", system-ui, sans-serif`; vw = x.measureText(val).width; if (lw + vw <= maxW || size <= 26) break; size -= 2; }
      const start = W / 2 - (lw + vw) / 2; x.textAlign = 'left';
      x.font = `800 ${size}px "Exo 2", system-ui, sans-serif`; x.fillText(lab + ' ', start, y);
      x.font = `500 ${size}px "Exo 2", system-ui, sans-serif`; x.fillText(val, start + lw, y);
    }
    x.textAlign = 'center'; x.font = '700 30px "JetBrains Mono", ui-monospace, monospace'; x.fillStyle = '#ff3b2a'; x.fillText('RIDE CODE  ' + r.code, W / 2, 1648);
    x.font = '600 26px "Exo 2", system-ui, sans-serif'; x.fillStyle = 'rgba(255,255,255,.88)'; x.fillText(joinUrl(r).replace(/^https?:\/\//, ''), W / 2, 1690);
    return new Promise((res) => c.toBlob(res, 'image/jpeg', 0.86));
  }
  async function shareFlyer(r, withText) {
    toast('Building your flyer…', 1500);
    let blob; try { blob = await flyerBlob(r); } catch (_) { toast('Flyer image needs internet the first time'); return false; }
    const file = new File([blob], (r.name || 'ride').replace(/[^\w]+/g, '-') + '-invite.jpg', { type: 'image/jpeg' });
    // the picture can't be tapped, so the live invite link always travels with it (and is copied, for apps that drop the text)
    const link = joinUrl(r); try { await navigator.clipboard?.writeText(link); } catch (_) {}
    if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: 'Ride invite: ' + r.name, text: withText ? eventText(r) : 'Tap to join: ' + link }); return true; } catch (e) { if (e && e.name === 'AbortError') return true; } }
    const url = URL.createObjectURL(blob), a = document.createElement('a'); a.href = url; a.download = file.name; a.target = '_blank'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 20000);
    toast('Flyer saved — attach it to your invite'); return true;
  }
  $('#btn-share').onclick = () => { const s = $('#share-sheet'); s.hidden = !s.hidden; if (!s.hidden) s.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); };
  $$('[data-share]').forEach((b) => (b.onclick = async () => {
    const r = S.ride, t = eventText(r), enc = encodeURIComponent(t);
    switch (b.dataset.share) {
      case 'flyer': await shareFlyer(r, true); break;
      case 'text': { const a = document.createElement('a'); a.href = (/iPhone|iPad|iPod|Mac/.test(navigator.userAgent) ? 'sms:&body=' : 'sms:?body=') + enc; document.body.appendChild(a); a.click(); a.remove(); break; }
      case 'native': if (navigator.share) { if (!(await shareFlyer(r, true))) navigator.share({ title: 'You\'re invited to a Ride Out with RIDANZA', text: t }).catch(() => {}); } else { await navigator.clipboard?.writeText(t); toast('Copied — paste into any app'); } break;
      case 'print': printFlyer(r); break;
      case 'ics': { const url = URL.createObjectURL(new Blob([icsFile(r)], { type: 'text/calendar' })); const a = document.createElement('a'); a.href = url; a.download = r.name.replace(/[^\w]+/g, '-') + '.ics'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000); break; }
      case 'whatsapp': window.open('https://wa.me/?text=' + enc, '_blank'); break;
      case 'facebook': window.open('https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(joinUrl(r)) + '&quote=' + enc, '_blank'); break;
      case 'x': window.open('https://twitter.com/intent/tweet?text=' + enc, '_blank'); break;
      case 'copy': try { await navigator.clipboard.writeText(t); toast('Event info copied'); } catch (_) { toast('Copy not allowed here'); } break;
    }
  }));
  $('#btn-start').onclick = () => { fx('tap'); startRideUI(); };
  // leaving: the position is taken down first, while the server still counts this rider as a member, then the rider is marked as gone
  const markLeft = async () => { try { await Promise.race([blankMyPos(), new Promise((r) => setTimeout(r, 2500))]); } catch (_) {}   // (never more than a moment's wait on a bad signal)
    S.leftRideId = S.ride.id; await sb.from('ride_members').update({ status: 'left', left_at: new Date().toISOString() }).eq('ride_id', S.ride.id).eq('user_id', S.user.id); };
  $('#btn-leave-lobby').onclick = async () => { await markLeft(); leaveRide(); go('home'); };

  /* ---------- in-ride ---------- */
  async function startRideUI() {
    // remembered while a group ride is under way, so the app goes straight back into it when it is opened again (refreshHome)
    try { if (S.ride && !S.solo && !S.demo && !S.sim) { localStorage.setItem('liveRide', JSON.stringify({ id: S.ride.id, at: Date.now() })); if (S.members.size && !S.fromSnap) localStorage.setItem('rideSnap', JSON.stringify({ at: Date.now(), ride: S.ride, members: [...S.members.values()] })); } } catch (_) {}
    go('ride'); S.startedAt = S.startedAt || Date.now(); S.slog = []; S.slogT = 0; S.street = ''; S.trip = 0; S.top = 0; S.speedSum = 0; S.speedN = 0; S.lastPos = null; S.track = [];
    if (navigator.getBattery) navigator.getBattery().then((b) => { S.battery = b.level; b.addEventListener('levelchange', () => (S.battery = b.level)); }).catch(() => {});
    document.body.classList.toggle('solo', S.solo);
    applySkin(S.skin); setOverlay(S.overlay); menu(false);
    if (!S.tick) S.tick = setInterval(tick, 1000);
    if (!S.map) try {
      S.map = await OfflineMap.create('map', { center: S.ride?.meeting_lng ? [S.ride.meeting_lng, S.ride.meeting_lat] : [-117.16, 32.72], zoom: 13, onlineFallbackUrl: localStorage.getItem('pmtiles') || null });
      camInit();
      if (S.ride?.meeting_lat) S.map.setMeetingSpot(S.ride.meeting_lat, S.ride.meeting_lng, S.ride.meeting_label || 'MEET');
      if (S.ride?.route_geojson) { S.map.setRoute(S.ride.route_geojson); }

      if (localStorage.getItem('miniHud') === '1') setTimeout(() => setMini(true), 300);
      setHudTheme(S.hudTheme);
    } catch (e) { toast('Map unavailable: ' + e.message); }
    hudBoot();
    if ($('#st-wake').checked && 'wakeLock' in navigator) navigator.wakeLock.request('screen').then((w) => (S.wake = w)).catch(() => {});
    if (!S.demo && !S.watch) S.watch = navigator.geolocation.watchPosition(onGps, () => $('#led-gps').classList.remove('on'), { enableHighAccuracy: true, maximumAge: 500, timeout: 15000 });
  }
  /* SNAPPING TO THE ROUTE (map-matching, the simple kind). While navigating, a fix that lands within a few metres of the
     planned route is moved onto it, and the arrow takes the road's direction. Between buildings and under trees the
     phone's position wanders a few metres either side; the arrow no longer drifts off the road. A fix further away than
     that is left alone, so leaving the route is still noticed. Only what this phone shows and steers by is snapped: the
     position shared with the group, the trip distance and the ride log keep the real fix. */
  function snapToRoute(lat, lng, acc, hd, speed) {
    const rt = S.nav && S.nav.rt, cs = rt && !rt.direct && rt.geometry && rt.geometry.coordinates;
    if (!cs || cs.length < 2 || (S.target && S.target.kind === 'leader')) return null;
    const M = 111320, k = Math.cos(lat * Math.PI / 180) || 1; let best = null;
    for (let i = 0; i < cs.length - 1; i++) {
      const ax = (cs[i][0] - lng) * k * M, ay = (cs[i][1] - lat) * M, dx = (cs[i + 1][0] - cs[i][0]) * k * M, dy = (cs[i + 1][1] - cs[i][1]) * M, L = dx * dx + dy * dy;
      const t = L ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L)) : 0, px = ax + t * dx, py = ay + t * dy, d = Math.hypot(px, py);
      if (!best || d < best.d) best = { d, px, py, dx, dy };
    }
    if (!best || best.d > Math.min(30, Math.max(12, (acc || 15) * 0.8))) return null;
    const seg = (Math.atan2(best.dx, best.dy) * 180 / Math.PI + 360) % 360;
    // heading: riding along the route (within 70 degrees of it), the road's direction; otherwise the phone's own
    const h = speed > 2 && (hd == null || isNaN(hd) || Math.abs(((hd - seg + 540) % 360) - 180) < 70) ? seg : hd;
    return { lat: lat + best.py / M, lng: lng + best.px / (k * M), heading: h, d: best.d };
  }
  function onGps(p) {
    const c = p.coords; const prev = S.lastPos; const now = Date.now(); S.gpsT = now;
    // a much worse fix right after a good one is noise (buildings, tunnels); a jump no vehicle could make is a glitch
    if (prev && c.accuracy > 80 && prev.acc && c.accuracy > prev.acc * 2 && now - prev.t < 12000) return;
    // timed by when each fix was taken, not when it arrived (a fix can arrive late); a fix older than the one in hand is not news
    const ft = p.timestamp || now, fdt = prev ? (ft - (prev.ft || prev.t)) / 1000 : 1;
    if (prev && fdt <= 0) return;
    if (prev && fdt < 20 && Math.max(0, Geo.distanceMeters(prev.lat, prev.lng, c.latitude, c.longitude) - (prev.acc || 0) - (c.accuracy || 0)) / fdt > 95) return;   // a move within the two fixes' own error is not a jump (a rough start fix, then a precise one)
    if (now - (S.lpT || 0) > 5000) { S.lpT = now; try { localStorage.setItem('lastPos', JSON.stringify([+c.latitude.toFixed(5), +c.longitude.toFixed(5), now])); } catch (_) {} }
    let speed = c.speed; if ((speed == null || isNaN(speed)) && prev) { const d = Geo.distanceMeters(prev.lat, prev.lng, c.latitude, c.longitude); speed = d / Math.max(0.5, (now - prev.t) / 1000); }
    speed = Math.max(0, speed || 0);
    if (prev) { const d = Geo.distanceMeters(prev.lat, prev.lng, c.latitude, c.longitude); if (d < 300) S.trip += d; }
    let heading = c.heading; if ((heading == null || isNaN(heading)) && prev && speed > 1) heading = Geo.bearing(prev.lat, prev.lng, c.latitude, c.longitude);
    const raw = { lat: c.latitude, lng: c.longitude, speed, heading, acc: c.accuracy, alt: c.altitude, t: now, ft }, sn = snapToRoute(c.latitude, c.longitude, c.accuracy, heading, speed);
    S.me = sn ? Object.assign({}, raw, { lat: sn.lat, lng: sn.lng, heading: sn.heading, snapped: Math.round(sn.d * 10) / 10 }) : raw; S.lastPos = raw;   // (the jump checks above compare real fixes) if (S.track.length === 0 || now - S.track[S.track.length - 1][2] > 3000) S.track.push([c.longitude, c.latitude, now]);
    S.top = Math.max(S.top, speed); if (speed > 0.5) { S.speedSum += speed; S.speedN++; } if (c.altitude != null && (c.altitudeAccuracy == null || c.altitudeAccuracy < 20)) elevStep(c.altitude);
    $('#led-gps').classList.add('on'); S.map && S.map.setPosition(S.me.lat, S.me.lng, S.me.heading);
    navUpdate(); hudTape();
    if (sb && !S.demo && !S.solo && shouldShareLobby() && now - S.lastUpsert > 2000) { S.lastUpsert = now; posSend({ ride_id: S.ride.id, user_id: S.user.id, lat: c.latitude, lng: c.longitude, speed_mph: Geo.mpsToMph(speed), heading, accuracy_m: c.accuracy, battery: S.battery, recorded_at: new Date().toISOString() }).then(({ error }) => $('#led-sync').classList.toggle('blue', !error)); }
  }
  function baseLeaderId() {
    const me = S.members.get(S.user?.id); if (me?.subgroup_id) { for (const m of S.members.values()) if (m.subgroup_id === me.subgroup_id && m.role === 'subhost') return m.user_id; }
    return S.ride?.host_id;
  }
  /* WHO LEADS RIGHT NOW. Normally the ride's leader (your team's, in a team). When their phone has been quiet for two
     minutes during a ride under way (asleep, signed out, no signal, or they left), the next rider who IS being heard from
     stands in, the same on every phone: the ride's creator, then co-leaders, then the sweep, then the others in the order
     they joined. The leader takes it back the moment they are heard from again. Standing in is being the group's
     reference point (the radius, FOLLOW THE LEADER); what a rider may do to the ride is still down to creator and co-leader. */
  const HANDOVER_MS = 120e3;
  /* NO SIGNAL. A phone that loses its mobile signal often still says it is online (iPhones above all), so the phone's own
     flag is not enough: the link is also down when position uploads are failing (js/overwatch.js). It has to stay down
     for `ms` before this answers yes, so one failed upload does not flip the leader back and forth. */
  let downSince = 0;
  function noSignal(ms) {
    if (navigator.onLine === false) return true;   // the phone itself says so: no doubt about it
    const d = !!(window.Overwatch && Overwatch.linkDown && Overwatch.linkDown());
    if (!d) { downSince = 0; return false; } downSince = downSince || Date.now(); return Date.now() - downSince >= (ms || 0);
  }
  // a request that failed for want of a network (not "not found" or "not allowed"): the server never answered
  const netFail = (error) => !!error && (!error.code || /fetch|network|load failed|timeout/i.test(String(error.message || '')));
  function quietLead(id) {
    if (id === S.user?.id) return false; const m = S.members.get(id); if (!m || m.status === 'left') return true;
    const a = ageOf(id); if (a == null) { const st = Date.parse(S.ride?.started_at || '') || S.startedAt || Date.now(); return Date.now() - st > HANDOVER_MS; }   // never heard from since the ride began
    return a > HANDOVER_MS;
  }
  function leaderId() {
    const base = baseLeaderId(); if (!S.ride || S.demo || S.solo || S.ride.status !== 'live' || !base) return base;
    // The ride manager on the server decides for everyone (rides.acting_lead, once a minute: db/r1/r1_05_ride_manager.sql).
    // This phone follows it while it is online and the ride's own leader is its leader; with no signal it works it out
    // itself by the same rule, so the group still has a reference point.
    if (base === S.ride.host_id && 'acting_lead' in S.ride && !noSignal(30e3)) { const a = S.ride.acting_lead, m = a && S.members.get(a); return a && m && m.status !== 'left' ? a : base; }
    if (!quietLead(base)) return base;
    const rank = (m) => (m.user_id === S.ride.host_id ? 0 : isMainLead(m.user_id) ? 1 : m.role === 'sweep' ? 2 : 3);
    const c = [...S.members.values()].filter((m) => m.user_id !== base && m.status !== 'left' && m.role !== 'spectator' && !quietLead(m.user_id))
      .sort((a, b) => rank(a) - rank(b) || String(a.joined_at || '').localeCompare(String(b.joined_at || '')) || String(a.user_id).localeCompare(String(b.user_id)));
    return c.length ? c[0].user_id : base;
  }
  // said once on each phone when the lead changes hands
  function leadWatch(lead) {
    if (!S.ride || S.demo || S.solo || S.ride.status !== 'live') { S.actLead = undefined; return; }
    const was = S.actLead; S.actLead = lead; if (was === undefined || was === lead) return;
    const base = baseLeaderId(), me = S.user?.id;
    if (lead === base) { const t = lead === me ? 'You have the lead again.' : firstOf(lead) + ' is back in the lead.'; S.leadSaid = t; toast(t, 4000); say(t); }
    else { const t = lead === me ? 'You are leading for now. ' + firstOf(base) + '’s phone is quiet.' : firstOf(lead) + ' is leading for now. ' + firstOf(base) + '’s phone is quiet.'; S.leadSaid = t; toast(t, 6000); say(t); }
  }
  function tick() {
    try { applyCam(); renderVPanel(); renderTbt(); chatUpdate(); if (OV.poi) poiScan(false); } catch (e) { console.warn(e); }
    try { hudTick(); } catch (e) { console.warn(e); }
    try { miniTick(); } catch (e) { console.warn(e); }
    if (S.solo) return soloTick();
    if (!S.ride) return;
    const lead = leaderId(); const lp = S.positions.get(lead); const amLead = lead === S.user?.id; leadWatch(lead);
    // LOW BATTERY: the creator, co-leaders, team leaders and the sweep are told once per rider when a phone drops to 15%
    // (every position carries its battery). A phone about to die is a rider about to go quiet.
    { const mine = S.members.get(S.user?.id); if (!S.demo && (isMainLead(S.user?.id) || (mine && (mine.role === 'sweep' || mine.role === 'subhost')))) { S.lowBatt = S.lowBatt || new Set();
      for (const [id, m] of S.members) { if (id === S.user?.id || m.status === 'left' || S.lowBatt.has(id)) continue; const b = battOf(id); if (b != null && b <= 0.15) { S.lowBatt.add(id); const t = firstOf(id) + '’s phone battery is at ' + Math.round(b * 100) + '%.'; toast(t, 6000); say(t); } } } }
    let leadM = null; if (S.me && lp && !amLead) leadM = Geo.distanceMeters(S.me.lat, S.me.lng, lp.lat, lp.lng);
    let meetM = null; if (S.me && S.ride.meeting_lat) meetM = Geo.distanceMeters(S.me.lat, S.me.lng, S.ride.meeting_lat, S.ride.meeting_lng);
    // left-behind logic
    const radiusM = (S.ride.radius_ft || 200) / 3.28084;
    if (leadM != null && !S.demo && S.ride.status === 'live' && !isStale(lead)) {   // a leader whose phone has gone quiet is not a fair yardstick
      const ev = behindStep(S, leadM, radiusM, Date.now());
      if (ev === 'left') { catchUp(true); event('left_behind', { meters: Math.round(leadM) }); cue('out_of_formation', vline('out_of_formation', 'You’re out of formation. Close the gap.')); cue(pk('drifting', leadM), 'Falling behind'); setStatus(leadM > radiusM * 4 ? 'lost' : 'at_risk'); }
      if (ev === 'rejoined') { catchUp(false); event('rejoined'); hideAlert(); setStatus('synced'); cue('in_formation', vline('in_formation', 'You’re in formation. Good pace.')); }
      if (S.left) { showAlert('FALLING BEHIND · LEAD ' + fmtDist(leadM), 'warn'); if (leadM > radiusM * 4 && S.members.get(S.user.id)?.status !== 'lost') setStatus('lost'); }
    }
    $('#led-lead').className = 'led ' + (amLead ? 'on' : leadM == null ? '' : leadM > radiusM ? 'warn' : 'on');
    $('#led-batt').className = 'led ' + (S.battery == null ? '' : S.battery < 0.2 ? 'bad' : S.battery < 0.4 ? 'warn' : 'on');
    $('#led-sig').className = 'led ' + (!navigator.onLine ? 'bad' : $('#led-sync').classList.contains('blue') ? 'on' : 'warn');
    renderOverlay(lead);
    // riders & markers
    let synced = 0, total = 0; const marks = [];
    for (const m of S.members.values()) { if (m.status === 'left' || m.role === 'spectator') continue; total++; if (!['lost', 'missing', 'distress', 'critical'].includes(m.status)) synced++;
      const p = S.positions.get(m.user_id); if (p && m.user_id !== S.user?.id) { const quiet = isStale(m.user_id); marks.push({ id: m.user_id, lat: p.lat, lng: p.lng, label: (m.profile?.display_name || 'Rider').split(' ')[0] + (m.user_id === lead ? ' ★' : '') + pinTag(m.user_id), color: quiet ? '#8a8f9c' : m.user_id === lead ? '#b6d64a' : riderColor(m, p, lead), av: m.profile?.avatar ?? null, stale: quiet }); } }
    S.map && S.map.setMarkers(marks);
    try { lostCheck(); } catch (e) { console.warn(e); }
    $('#vf-meet').textContent = 'MEET ' + fmtDist(meetM);
    const lp2 = distParts(leadM); const st = { speed: fmtSpeed(S.me?.speed || 0), unit: unit(), leadStr: amLead ? 'LEAD' : fmtDist(leadM), leadNum: lp2[0], leadUnit: lp2[1], amLead, meetStr: fmtDist(meetM), meetFrac: meetM == null ? 0 : Math.max(0, 1 - meetM / 3200), riders: total, synced, headingStr: compass(S.me?.heading), clock: clock(), clockAmPm: ampm(), battery: S.battery,
      gps: !!S.me && Date.now() - S.me.t < 10000, sync: $('#led-sync').classList.contains('blue') || S.demo, trip: (S.units === 'kmh' ? S.trip / 1000 : Geo.metersToMiles(S.trip)).toFixed(1),
      odo: (+localStorage.getItem('odo') || 0) + (S.units === 'kmh' ? S.trip / 1000 : Geo.metersToMiles(S.trip)), top: fmtSpeed(S.top), avg: fmtSpeed(S.speedN ? S.speedSum / S.speedN : 0), sos: !!S.sos, left: S.left, riderName: (S.profile?.display_name || 'Rider'), rideName: (S.ride.name || '').toUpperCase().slice(0, 16) };
    S.skinObj && S.skinObj.update(S.skinEl, st);
    try { launchTick(); } catch (e) { console.warn(e); }
    if (S.sim) simStep(); else if (S.demo) demoStep();
  }
  // a rider whose phone goes quiet during the ride: tell the people running it once, and again when they are back
  function lostCheck() {
    const now = Date.now(); if (S.tickT && now - S.tickT > 5000) S.linkGrace = now + 20000; S.tickT = now;   // this phone was asleep: give everyone time to report in again
    if (!S.ride || S.solo || S.ride.status !== 'live') return;
    const linkOk = navigator.onLine && (!S.channel || S.channel.state === 'joined') && now > S.linkGrace;
    const runs = S.ride.host_id === S.user?.id || S.members.get(S.user?.id)?.role === 'subhost';
    for (const m of S.members.values()) {
      const id = m.user_id; if (id === S.user?.id || m.status === 'left' || m.role === 'spectator') continue;
      const a = ageOf(id);
      if (a != null && a < STALE_LIVE) S.seenLive.add(id);
      if (S.lost.has(id)) { if (a == null || a < STALE_LIVE) { S.lost.delete(id); if (a != null && runs) toast(nameOf(id) + ' is back online', 3500); } continue; }
      if (a != null && a > LOST_MS && linkOk && S.seenLive.has(id)) {   // only riders who were reporting earlier in this ride
        S.lost.add(id); if (!runs) continue;
        const p = S.positions.get(id), d = p && S.me ? Geo.distanceMeters(S.me.lat, S.me.lng, p.lat, p.lng) : null;
        alertUI({ kind: 'lost', icon: '📡', title: 'LOST CONTACT: ' + firstOf(id).toUpperCase(), sub: 'LAST SEEN ' + agoTxt(a).toUpperCase() + (d != null ? ' · ' + fmtDist(d) + ' FROM YOU' : ''), color: '#ffb020', uid: id, say: 'Lost contact with ' + firstOf(id) });
      }
    }
  }
  async function setStatus(status) { const m = S.members.get(S.user.id); if (m) m.status = status; await sb.from('ride_members').update({ status }).eq('ride_id', S.ride.id).eq('user_id', S.user.id); }
  function showAlert(t, cls) { const a = $('#alert'); a.textContent = t; a.className = 'alert ' + (cls || ''); a.hidden = false; }
  function hideAlert() { $('#alert').hidden = true; }
  const setFollowUI = (on) => { $('#vf-follow').classList.toggle('on', !!on); $('#mh-follow').classList.toggle('on', !!on); };
  const doFollow = (e) => { e && e.stopPropagation(); if (!S.map) return toast('Map is still loading'); S.ovFocus = null; $('#ov-focus').hidden = true; S.map.follow(true, S.me ? [S.me.lat, S.me.lng] : null); if (S.me) S.map.setPosition(S.me.lat, S.me.lng, S.me.heading, { trail: false }); setFollowUI(true); fx('tap'); };
  $('#vf-follow').onclick = doFollow; $('#mh-follow').onclick = doFollow;
  const set3D = (on) => { if (!S.map) return toast('Map is still loading'); try { S.map.chase(on); } catch (err) { return toast('3D view unavailable: ' + err.message); } if (S.me) S.map.setPosition(S.me.lat, S.me.lng, S.me.heading, { trail: false }); $('#vf-3d').classList.toggle('on', on); $('#mh-3d').classList.toggle('on', on); localStorage.setItem('chase', on ? '1' : '0'); };
  $('#vf-3d').onclick = (e) => { e.stopPropagation(); fx('tap'); set3D(!(S.map && S.map.isChase())); };
  $('#mh-3d').onclick = (e) => { e.stopPropagation(); fx('tap'); set3D(!(S.map && S.map.isChase())); };
  // after the map changes size (full map / mini HUD), re-aim the chase cam so 3D keeps its tilt
  const reaim = () => { if (!S.map) return; S.map.resize(); applyCam(true); };
  /* ---------- minimal HUD: map + distance bar + compact pill ---------- */
  const setMini = (on) => {
    document.body.classList.toggle('mini-hud', on); $('#mh').hidden = !on; localStorage.setItem('miniHud', on ? '1' : '0');
    if (on && document.body.classList.contains('full-map')) { document.body.classList.remove('full-map'); $('#fs-exit').hidden = true; }
    $('#mh-3d').classList.toggle('on', !!S.map?.isChase?.()); layoutOverlay(); setTimeout(reaim, 80); setTimeout(reaim, 400); try { miniTick(); } catch (_) {}
  };
  $('#btn-mini').onclick = (e) => { e.stopPropagation(); setMini(true); fx('tap'); };
  $('#vf-mini').onclick = (e) => { e.stopPropagation(); setMini(true); fx('tap'); };
  $('#mh-exit').onclick = (e) => { e.stopPropagation(); setMini(false); fx('tap'); };
  $('#mh-sos').onclick = (e) => { e.stopPropagation(); $('#btn-sos').click(); };
  $('#mh-menu').onclick = (e) => { e.stopPropagation(); $('#btn-menu').click(); };
  (function buildRose() {
    let g = '';
    for (let a = 0; a < 360; a += 5) { const r1 = a % 30 ? 47 : 43, rad = a * Math.PI / 180; g += `<line x1="${(Math.sin(rad) * r1).toFixed(1)}" y1="${(-Math.cos(rad) * r1).toFixed(1)}" x2="${(Math.sin(rad) * 51).toFixed(1)}" y2="${(-Math.cos(rad) * 51).toFixed(1)}" class="${a % 30 ? 't' : 'T'}"/>`; }
    g += '<path class="mh-arc" d="M0 -38 A38 38 0 0 1 0 38" />';
    [['N', 0], ['E', 90], ['S', 180], ['W', 270]].forEach(([l, a]) => { const rad = a * Math.PI / 180; g += `<text x="${(Math.sin(rad) * 30).toFixed(1)}" y="${(-Math.cos(rad) * 30 + 5).toFixed(1)}" class="${l === 'N' ? 'n' : ''}">${l}</text>`; });
    g += '<line x1="-22" y1="0" x2="22" y2="0" class="x"/><line x1="0" y1="-22" x2="0" y2="22" class="x"/>';
    $('#mh-rose').innerHTML = g;
  })();
  S.miniTotal = 0; S.miniKey = '';
  function miniTick() {
    if (!document.body.classList.contains('mini-hud')) return;
    const m = S.me, now = Date.now();
    $('#mh-spd').textContent = String(m ? fmtSpeed(m.speed || 0) : 0).padStart(3, '0'); $('#mh-unit').textContent = S.units === 'kmh' ? 'KM/H' : 'MPH';
    const hd = m?.heading; if (hd != null && !isNaN(hd)) { $('#mh-rose').setAttribute('transform', `rotate(${(-hd).toFixed(1)})`); $('#mh-hdg').textContent = String(Math.round(hd) % 360).padStart(3, '0') + '° ' + (cardOf(hd) || ''); }
    $('#mh-rec').hidden = !S.solo;
    // what the bar measures: a destination, else the leader, else (if I lead) the last rider in the group
    const T = S.target, I = S.navInfo; let kind = '', label = '', dist = null, tgt = null;
    if (T && I && T.kind !== 'leader') { kind = 'dest'; label = T.addr || T.label || 'DESTINATION'; dist = I.remaining; tgt = T; }
    else if (S.ride && !S.solo && m) {
      const lid = leaderId();
      if (lid && lid !== S.user?.id) { const lp = S.positions.get(lid); if (lp) { kind = 'lead'; label = 'LEADER · ' + nameOf(lid); dist = Geo.distanceMeters(m.lat, m.lng, lp.lat, lp.lng); tgt = lp; } }
      else { let fd = -1, far = null; for (const [id, p] of S.positions) { if (id === S.user?.id || p.lat == null) continue; const dd = Geo.distanceMeters(m.lat, m.lng, p.lat, p.lng); if (dd > fd) { fd = dd; far = p; } } if (far) { kind = 'group'; label = 'GROUP · LAST RIDER'; dist = fd; tgt = far; } }
    } else if (T && I) { kind = 'lead'; label = 'LEADER'; dist = I.remaining; tgt = T; }
    const key = kind + (T ? T.lat + ',' + T.lng : ''); if (key !== S.miniKey) { S.miniKey = key; S.miniTotal = 0; }
    const P = distParts(dist); $('#mh-dist').innerHTML = dist == null ? '—' : `${P[0]}<small>${String(P[1]).toUpperCase()}</small>`;
    const radM = (S.ride?.radius_ft || 200) / 3.28084; let frac = 0, near = false;
    if (dist != null) {
      if (kind === 'dest') { S.miniTotal = Math.max(S.miniTotal, dist); frac = S.miniTotal ? 1 - dist / S.miniTotal : 0; near = !!I?.arrived; }
      else { frac = Math.max(0, Math.min(1, 1 - dist / (radM * 6))); near = dist <= radM; }
    }
    $('#mh-fill').style.width = (frac * 100).toFixed(1) + '%';
    $('#mh').classList.toggle('near', near);
    $('#mh-lbl').textContent = dist == null ? (S.solo ? 'NO TARGET · MENU → NAVIGATE' : 'WAITING FOR LEADER POSITION') : kind === 'dest' ? 'TO DESTINATION' : kind === 'lead' ? (near ? 'WITH THE LEADER' : 'TO LEADER') : 'GROUP SPREAD';
    $('#mh-dest').textContent = dist == null ? (S.ride?.name || 'JUST RIDE').toUpperCase() : (kind === 'dest' ? 'DESTINATION: ' : '') + label.toUpperCase();
    if (kind === 'dest' && I) $('#mh-eta').textContent = I.arrived ? 'ARRIVED' : 'ETA ' + new Date(now + I.eta * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    else if (dist != null) { const sp = Math.max(m?.speed || 0, 4), s = Math.round(dist / sp); $('#mh-eta').textContent = 'GAP ' + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
    else { const t0 = (S.ride?.started_at ? new Date(S.ride.started_at).getTime() : S.startedAt) || now; $('#mh-eta').textContent = fmtElapsed(now - t0); }
    // mini map: heading-up, me low-center, path to the target
    const svg = $('#mh-mini'); let out = '<g class="g">';
    for (let k = -60; k <= 60; k += 20) out += `<line x1="${k - 40}" y1="-60" x2="${k + 40}" y2="60"/><line x1="-60" y1="${k + 30}" x2="60" y2="${k - 30}"/>`;
    out += '</g>';
    if (m && tgt && tgt.lat != null) {
      let pts = [[m.lng, m.lat], [tgt.lng, tgt.lat]];
      const C = kind === 'dest' && S.nav?.rt?.geometry?.coordinates; if (C && C.length > 1) { const st = Math.max(1, Math.floor(C.length / 60)); pts = [[m.lng, m.lat]]; for (let i = 0; i < C.length; i += st) pts.push(C[i]); pts.push(C[C.length - 1]); }
      const cl = Math.cos(m.lat * Math.PI / 180), rad = -(hd || 0) * Math.PI / 180, cs = Math.cos(rad), sn = Math.sin(rad);
      const xy = pts.map(([lo, la]) => { const x = (lo - m.lng) * 111320 * cl, y = (la - m.lat) * 110540; return [x * cs - y * sn, x * sn + y * cs]; });
      const ext = Math.max(150, ...xy.map(([x, y]) => Math.max(Math.abs(x), Math.abs(y > 0 ? y : y * 0.4))));
      const sc = 58 / ext, P2 = xy.map(([x, y]) => [Math.max(-46, Math.min(46, x * sc)), Math.max(-46, Math.min(46, 22 - y * sc))]);
      out += `<polyline class="r" points="${P2.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ')}"/>`;
      const e = P2[P2.length - 1]; out += `<circle class="t" cx="${e[0].toFixed(1)}" cy="${e[1].toFixed(1)}" r="4"/>`;
    }
    out += '<circle class="me-r" cx="0" cy="22" r="8"/><path class="me" d="M0 15 L5 27 L0 24 L-5 27Z"/>';
    svg.innerHTML = out;
  }
  /* fullscreen / picture-in-picture */
  /* ---------- ride shell: overlay, menu, full map, landscape ---------- */
  const setFS = (mode) => {
    if (mode === 'map' && document.body.classList.contains('mini-hud')) { document.body.classList.remove('mini-hud'); $('#mh').hidden = true; localStorage.setItem('miniHud', '0'); }
    document.body.classList.toggle('full-map', mode === 'map'); $('#fs-exit').hidden = mode !== 'map'; layoutOverlay();
    setTimeout(reaim, 80); setTimeout(reaim, 450);
    try { if (mode && document.documentElement.requestFullscreen && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {}); if (!mode && document.fullscreenElement) document.exitFullscreen().catch(() => {}); } catch (_) {}
  };
  $('#fs-map').onclick = (e) => { e.stopPropagation(); setFS(document.body.classList.contains('full-map') ? null : 'map'); };
  $('#fs-exit').onclick = () => setFS(null);
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && document.body.classList.contains('full-map')) setFS(null); });
  // landscape: one view fills the screen, tap ⇄ (or the gauges) to swap
  const landSwap = () => { document.body.classList.toggle('land-map'); setTimeout(layoutOverlay, 0); localStorage.setItem('landMap', document.body.classList.contains('land-map') ? '1' : '0'); setTimeout(() => S.map && S.map.resize(), 60); };
  if (localStorage.getItem('landMap') === '1') document.body.classList.add('land-map');
  $('#land-swap').onclick = (e) => { e.stopPropagation(); landSwap(); };
  $('#land-sos').onclick = () => $('#btn-sos').click();
  $('#land-menu').onclick = () => $('#btn-menu').click();
  $('#cluster-wrap').addEventListener('click', () => { if (matchMedia('(orientation: landscape)').matches) landSwap(); });
  matchMedia('(orientation: landscape)').addEventListener?.('change', () => setTimeout(() => { S.map && S.map.resize(); layoutOverlay(); }, 200));
  // overlay: riders panel + radius rings on the map
  S.overlay = localStorage.getItem('overlay') !== '0';
  const setOverlay = (on) => { S.overlay = on; localStorage.setItem('overlay', on ? '1' : '0'); $('#btn-overlay').classList.toggle('on', on); document.body.classList.toggle('hud-on', on); $('#hud').hidden = !on; layoutOverlay(); if (!on && S.map?.setCircles) S.map.setCircles([]); if (on) { try { hudTick(); } catch (_) {} } };
  // riders list only in split view; in full map the HUD takes the space
  const layoutOverlay = () => { document.body.classList.toggle('hud-full', document.body.classList.contains('full-map') || (document.body.classList.contains('land-map') && matchMedia('(orientation: landscape)').matches)); $('#map-ov').hidden = !S.overlay || S.solo || document.body.classList.contains('full-map') || (document.body.classList.contains('land-map') && matchMedia('(orientation: landscape)').matches); setTimeout(hudTape, 30); };
  $('#btn-overlay').onclick = () => { setOverlay(!S.overlay); if (S.overlay) Voice.sfx('scan'); else fx('tap'); };
  function renderOverlay(leadId) {
    if (!S.overlay || S.solo || !S.ride) return;
    const circles = [], radiusM = (S.ride.radius_ft || 200) / 3.28084, lp = S.positions.get(leadId) || (leadId === S.user?.id ? S.me : null);
    if (lp) circles.push({ id: 'lead', lat: lp.lat, lng: lp.lng, r: radiusM, color: '#b6d64a' });
    if (S.ride.meeting_lat != null && S.ride.status !== 'live') circles.push({ id: 'meet', lat: S.ride.meeting_lat, lng: S.ride.meeting_lng, r: (S.ride.checkin_radius_ft || 300) / 3.28084, color: '#2f8cff' });
    S.map?.setCircles && S.map.setCircles(OV.ring ? circles : []);
    const rows = []; let n = 0;
    // before roll out (roll call) the list measures everyone from the meeting spot; during the ride, from the leader
    const rollCall = S.ride.status !== 'live' && S.ride.meeting_lat != null, ref = rollCall ? { lat: S.ride.meeting_lat, lng: S.ride.meeting_lng } : lp, refR = rollCall ? (S.ride.checkin_radius_ft || 300) / 3.28084 : radiusM;
    const list = [];
    for (const m of S.members.values()) {
      if (m.status === 'left' || m.role === 'spectator') continue; n++;
      const p = m.user_id === S.user?.id ? S.me : S.positions.get(m.user_id); const d = p && ref ? Geo.distanceMeters(p.lat, p.lng, ref.lat, ref.lng) : null;
      list.push({ m, p, d });
    }
    if (rollCall) list.sort((a, b) => (a.d ?? 1e12) - (b.d ?? 1e12));
    for (const { m, p, d } of list) {
      const out = d != null && d > refR, g = S.groups.get(m.subgroup_id), here = rollCall && d != null && d <= refR;
      rows.push(`<div class="ov-row${out ? ' out' : ''}${here ? ' here' : ''}${p ? ' tap' : ''}" data-uid="${esc(m.user_id)}"><span class="av av-xs" style="${avStyle(avOf(m))};box-shadow:0 0 0 2px ${g ? g.color : 'transparent'}"></span><b>${esc((m.profile?.display_name || 'Rider').split(' ')[0])}${m.user_id === leadId ? ' ★' : ''}</b><small>${!rollCall && m.user_id === leadId ? 'LEAD' : d != null ? (here ? 'HERE' : fmtDist(d)) : '—'}</small></div>`);
    }
    $('#ov-title').firstChild.textContent = rollCall ? 'ROLL CALL · FROM MEET · ' : 'RIDERS · ';
    $('#ov-count').textContent = n; $('#ov-list').innerHTML = rows.join('');
    if (S.ovFocus) renderOvFocus(ref, refR, rollCall);
  }
  // tap a rider in the list: zoom the map to them and show their distance + speed
  S.ovFocus = null;
  function renderOvFocus(ref, refR, rollCall) {
    const box = $('#ov-focus'), id = S.ovFocus; if (!id) { box.hidden = true; return; }
    const m = S.members.get(id), p = id === S.user?.id ? S.me : S.positions.get(id); if (!m || !p) { box.hidden = true; return; }
    const d = ref ? Geo.distanceMeters(p.lat, p.lng, ref.lat, ref.lng) : null, mps = id === S.user?.id ? (S.me?.speed || 0) : (p.speed_mph != null ? p.speed_mph / 2.23694 : 0);
    const age = p.recorded_at ? Math.round((Date.now() - new Date(p.recorded_at)) / 1000) : null;
    box.hidden = false;
    box.innerHTML = `<div class="ovf-top"><span class="av av-s" style="${avStyle(avOf(m))}"></span><b>${esc(m.profile?.display_name || 'Rider')}</b><button class="ovf-x" aria-label="Back to my position">✕</button></div>
      <div class="ovf-row"><span>${rollCall ? 'FROM MEET' : 'FROM LEAD'}</span><b class="${d != null && d > refR ? 'out' : 'ok'}">${d != null ? fmtDist(d) : '—'}</b></div>
      <div class="ovf-row"><span>SPEED</span><b>${fmtSpeed(mps)} ${unit()}</b></div>
      <div class="ovf-row"><span>STATUS</span><b>${esc((m.status || 'going').toUpperCase())}${age != null ? ` · ${age < 60 ? age + 's' : Math.round(age / 60) + 'm'} ago` : ''}</b></div>`;
    box.querySelector('.ovf-x').onclick = (e) => { e.stopPropagation(); box.hidden = true; resumeCam(); };
  }
  $('#ov-list').addEventListener('click', (e) => {
    const row = e.target.closest('.ov-row.tap'); if (!row || !S.map?.map) return;
    const id = row.dataset.uid, p = id === S.user?.id ? S.me : S.positions.get(id); if (!p) return;
    S.ovFocus = id; S.map.follow(false); fx('tap');
    try { S.map.map.easeTo({ center: [p.lng, p.lat], zoom: Math.max(S.map.map.getZoom(), 16), pitch: 0, bearing: 0, duration: 700, padding: { top: 0 } }); } catch (_) {}
    renderOverlay(leaderId());
  });

  /* ---------- HUD: live map overlay, direction mapping, cyborg voice ---------- */
  Voice.voiceOn = () => $('#st-voice').checked; Voice.sfxOn = () => $('#st-sounds').checked;
  const syncVoiceKeys = () => { $('#mn-voice').classList.toggle('on', $('#st-voice').checked); $('#mn-sfx').classList.toggle('on', $('#st-sounds').checked); };
  ['st-voice', 'st-sounds', 'st-wake', 'st-fullscreen', 'st-terrain', 'st-ground', 'st-detail', 'st-saver', 'st-lite', 'st-diag', 'st-limit'].forEach((id) => { const el = $('#' + id), v = localStorage.getItem(id); if (v != null) el.checked = v === '1'; el.addEventListener('change', () => { localStorage.setItem(id, el.checked ? '1' : '0'); syncVoiceKeys(); }); });
  const flip = (id) => { const el = $('#' + id); el.checked = !el.checked; el.dispatchEvent(new Event('change')); return el.checked; };
  $('#mn-voice').onclick = () => { if (flip('st-voice')) { Voice.unlock(); if (window.Piper && Piper.sample) Piper.sample(); } };   // a sample of the chosen voice
  $('#mn-sfx').onclick = () => { if (flip('st-sounds')) Voice.sfx('lock'); };
  $('#mn-vtest').onclick = () => { Voice.unlock(); if (!$('#st-voice').checked) { toast('Turn VOICE on first'); return; } Voice.sfx('lock'); if (window.Piper && Piper.sample) Piper.sample(); };
  document.addEventListener('pointerdown', () => Voice.unlock(), { once: true });
  syncVoiceKeys();

  const HUD_T = ['clay', 'coast', 'marina', 'holo', 'infra', 'night', 'std', 'amber', 'nvg', 'day', 'cb'], HUD_N = { clay: 'WHITE 3D', coast: 'PASTEL COAST', marina: 'PINK ROUTE', holo: 'HOLO', infra: 'THERMAL', night: 'NIGHT OPS', std: 'STANDARD', amber: 'AMBER NIGHT', nvg: 'NIGHT VISION', day: 'DAYLIGHT HI-VIS', cb: 'COLOR-SAFE' };
  const HUD_HELP = { clay: 'White 3D model city on gray, with a lime route.', marina: 'Sand, deep blue sea, slate 3D buildings and asphalt roads, with a wide glowing pink route.', coast: 'Bright cyan water, cream land, see-through pale blue 3D buildings and soft yellow roads, with a pink route.', holo: 'Red hologram look.', infra: 'Thermal-style reds.', night: 'Warm low-glare night map.', std: 'Balanced blue map for most rides.', amber: 'Amber only: keeps your night vision after dark and on unlit back roads.', nvg: 'Green night-vision look: easy on the eyes in full darkness.', day: 'Light, high-contrast map for bright sun and glare on the screen.', cb: 'Blue/orange/yellow only: readable with red-green colorblindness.' };
  S.hudTheme = localStorage.getItem('hudTheme') || 'holo';
  function setHudTheme(t, announce) {
    if (!HUD_N[t]) t = 'holo'; S.hudTheme = t; localStorage.setItem('hudTheme', t);
    HUD_T.forEach((x) => document.body.classList.toggle('hud-' + x, x === t)); S.map?.setHud && S.map.setHud(t);
    $$('[data-hudt]').forEach((b) => b.classList.toggle('on', b.dataset.hudt === t)); const hh = $('#hud-help'); if (hh) hh.textContent = HUD_HELP[t] || '';
    if (announce) { Voice.sfx('scan'); toast('MAP · ' + HUD_N[t], 1200); }
  }
  $$('[data-hudt]').forEach((b) => (b.onclick = () => setHudTheme(b.dataset.hudt, true)));
  setHudTheme(S.hudTheme);

  // heading tape, 4px per degree, built once
  (function () { const C = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }; let h = '';
    for (let d = -360; d <= 720; d += 5) { const n = ((d % 360) + 360) % 360, x = (d + 360) * 4; h += `<i style="left:${x}px"${C[n] != null ? ' class="c"' : n % 15 === 0 ? ' class="b"' : ''}></i>`; if (C[n] != null) h += `<s style="left:${x}px">${C[n]}</s>`; else if (n % 30 === 0) h += `<s class="n" style="left:${x}px">${n}</s>`; }
    $('#tape-strip').innerHTML = h; })();
  const CARD = ['NORTH', 'NORTHEAST', 'EAST', 'SOUTHEAST', 'SOUTH', 'SOUTHWEST', 'WEST', 'NORTHWEST'];
  const cardOf = (h) => (h == null || isNaN(h)) ? null : CARD[Math.round(((h % 360) + 360) % 360 / 45) % 8];
  function hudTape() { const h = S.me?.heading; if (h == null || isNaN(h) || $('#hud').hidden) return; const w = $('.tape-win').clientWidth; $('#tape-strip').style.transform = `translateX(${(w / 2 - (((h % 360) + 360) % 360 + 360) * 4).toFixed(1)}px)`; $('#hud-card').textContent = cardOf(h); }
  const fmtElapsed = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return Math.floor(s / 3600) + ':' + String(Math.floor(s / 60) % 60).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
  const mmss = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
  const longDist = (m) => { if (m == null) return '—'; if (S.units === 'kmh') return m < 1000 ? Math.round(m).toLocaleString() + ' M' : (m / 1000).toFixed(2) + ' KM'; const ft = m * 3.28084; if (ft < 1320) { const f = Math.floor(ft), inch = Math.round((ft - f) * 12) % 12; return f.toLocaleString() + ' FT ' + inch + ' IN'; } return (m / 1609.344).toFixed(2) + ' MI'; };
  const shortDist = (m) => { if (m == null) return '—'; if (S.units === 'kmh') return m < 1000 ? Math.round(m) + ' M' : (m / 1000).toFixed(1) + ' KM'; const ft = m * 3.28084; return ft < 1000 ? Math.round(ft).toLocaleString() + ' FT' : (m / 1609.344).toFixed(1) + ' MI'; };

  function hudBoot() { $('#hud-log').innerHTML = ''; syncDest(true); if (!S.target && S.ride && S.ride.status !== 'live' && S.ride.meeting_lat != null) setTarget({ lat: S.ride.meeting_lat, lng: S.ride.meeting_lng, label: S.ride.meeting_label || 'MEET SPOT', kind: 'meet' }, { quiet: true }); say('Systems online.', { pre: 'boot' }); }
  function hudStreet() {
    if (!S.me) return; let st = S.navInfo && S.nav && !S.nav.rt.direct ? S.navInfo.street : '';
    if (!st && S.map?.streetAt) st = S.map.streetAt(S.me.lat, S.me.lng);
    if (st) { S.street = st; S.streetSeen = Date.now(); return; }
    if (Date.now() - (S.streetSeen || 0) > 60000) S.street = '';
    if (navigator.onLine && !S.demo && Date.now() - (S.streetRev || 0) > 45000) { S.streetRev = Date.now(); Nav.reverse(S.me.lat, S.me.lng).then((a) => { if (a.road) { S.street = a.road; S.streetSeen = Date.now(); } }).catch(() => {}); }
  }
  function hudTick() {
    if (!S.overlay || $('.screen.active')?.dataset.screen !== 'ride') return;
    const now = Date.now(), t0 = (S.ride?.started_at ? new Date(S.ride.started_at).getTime() : S.startedAt) || now, m = S.me;
    $('#hud-time').textContent = fmtElapsed(now - t0);
    if (now - (S.streetT || 0) > 3000) { S.streetT = now; hudStreet(); }
    const U = S.units === 'kmh' ? 'KMH' : 'MPH';
    if (m && now - (S.slogT || 0) >= 5000) { S.slogT = now; (S.slog = S.slog || []).unshift({ v: fmtSpeed(m.speed || 0), t: mmss(now - t0) }); if (S.slog.length > 40) S.slog.pop();
      $('#hud-log').innerHTML = S.slog.map((r) => `<div><b>${r.v}</b> ${U} <span>${r.t}</span></div>`).join(''); }
    const mps = m?.speed || 0, mph = Geo.mpsToMph(mps), kmh = mps * 3.6, cmh = Math.round(mps * 360000).toLocaleString();
    $('#hud-spd').textContent = S.units === 'kmh' ? `${Math.round(kmh)} KMH / ${mph.toFixed(1)} MPH / ${cmh} CM/H` : `${Math.round(mph)} MPH / ${kmh.toFixed(1)} KMH / ${cmh} CM/H`;
    $('#hud-ll').textContent = m ? `LAT ${Math.abs(m.lat).toFixed(4)}° ${m.lat >= 0 ? 'N' : 'S'}  LON ${Math.abs(m.lng).toFixed(4)}° ${m.lng >= 0 ? 'E' : 'W'}` : 'LAT —  LON —  NO GPS FIX';
    const T = S.target, I = S.navInfo, direct = !!(S.nav && S.nav.rt.direct), card = cardOf(m?.heading);
    if (T && I) {
      $('#hud-eta').textContent = `DIST TO TARGET: ${I.arrived ? 'ARRIVED' : Math.max(1, Math.round(I.eta / 60)) + ' MIN'}  |  ${longDist(I.remaining)}`;
      $('#hud-tgt').textContent = 'TARGET IDENTIFIED: ' + (T.kind === 'leader' ? 'LEADER · ' + nameOf(leaderId()).toUpperCase() : (T.addr || T.label || 'DESTINATION').toUpperCase());
      $('#hud-dist').textContent = shortDist(direct || I.arrived ? I.remaining : I.toNext);
    } else {
      $('#hud-eta').textContent = 'DIST TO TARGET: —';
      $('#hud-tgt').textContent = T ? 'TARGET IDENTIFIED: ' + (T.addr || T.label || '').toUpperCase() + ' · LOCKING' : 'TARGET: NONE · SET ONE IN MENU';
      $('#hud-dist').textContent = m?.alt != null ? (S.units === 'kmh' ? Math.round(m.alt) + ' M ALT' : Math.round(m.alt * 3.28084).toLocaleString() + ' FT ALT') : '—';
    }
    $('#hud-hdg').textContent = card ? `HEADING ${card} BOUND${S.street ? ' ON ' + S.street.toUpperCase() : ''}` : 'HEADING —  MOVE TO ACQUIRE';
    // next maneuver (road route) or a bearing pointer (direct / leader)
    const nx = $('#hud-next');
    if (T && I && !I.arrived) {
      nx.hidden = false;
      if (!direct) { $('#hud-arrow').textContent = Nav.arrow(I.step); $('#hud-arrow').style.transform = ''; $('#hud-ndist').textContent = shortDist(I.toNext); $('#hud-ntxt').textContent = Nav.instruction(I.step); }
      else { const b = Geo.bearing(m.lat, m.lng, T.lat, T.lng), rel = ((b - (m.heading || 0)) + 540) % 360 - 180; $('#hud-arrow').textContent = '↑'; $('#hud-arrow').style.transform = `rotate(${rel.toFixed(0)}deg)`; $('#hud-ndist').textContent = shortDist(I.remaining); $('#hud-ntxt').textContent = 'BEARING ' + Math.round(b) + '° ' + (cardOf(b) || '') + (T.kind === 'leader' ? ' · FOLLOW LEADER' : ' · DIRECT'); }
    } else nx.hidden = true;
    let total = 0, synced = 0; for (const x of S.members.values()) { if (x.status === 'left' || x.role === 'spectator') continue; total++; if (!['lost', 'missing', 'distress', 'critical'].includes(x.status)) synced++; }
    const alt = m?.alt != null ? (S.units === 'kmh' ? ' · ALT ' + Math.round(m.alt) + ' M' : ' · ALT ' + Math.round(m.alt * 3.28084).toLocaleString() + ' FT') : '';
    $('#hud-an').textContent = (!m ? 'ACQUIRING GPS' : !T ? 'SCANNING' : S.navBusy ? 'COMPUTING ROUTE' : direct ? 'DIRECT VECTOR' : 'ROUTE LOCK') + alt + (total ? ` · ${synced}/${total} SYNCED` : '');
    hudTape();
  }

  /* targets: meet spot, leader, or any searched place; the host's destination is shared with the group */
  S.target = null; S.nav = null; S.navInfo = null; S.navBusy = false; S.navLast = 0;
  async function setTarget(t, o = {}) {
    S.target = t; S.nav = null; S.navInfo = null; S.navLast = 0;
    if (!t) { S.map?.setTarget && S.map.setTarget(null); S.map?.setRoute && S.map.setRoute(S.ride?.route_geojson?.geometry || null); renderNavNote(); return; }
    S.map?.setTarget && S.map.setTarget(t.lat, t.lng, (t.kind === 'leader' ? 'LEADER' : (t.label || 'TARGET')).toUpperCase().slice(0, 24));
    if (t.kind !== 'leader' && !t.addr && navigator.onLine && !S.demo) Nav.reverse(t.lat, t.lng).then((a) => { if (S.target === t && a.label) t.addr = a.label; }).catch(() => {});
    if (!o.quiet) Voice.sfx('lock');
    renderNavNote();
    if (o.share && S.ride && !S.demo && !S.solo && isMainLead(S.user?.id)) shareDest(t);
    await navRoute(o.quiet ? null : 'acquired');
  }
  async function navRoute(why) {
    const t = S.target; if (!t || !S.me || S.navBusy) return; S.navBusy = true; S.navLast = Date.now();
    let rt = null;
    if (t.kind !== 'leader' && navigator.onLine) { try { rt = await Nav.route({ lat: S.me.lat, lng: S.me.lng }, t); } catch (e) { console.warn('route', e.message); if (why === 'acquired') toast('Road route unavailable — showing direct line', 3000); } }
    if (!rt) rt = Nav.direct(S.me, t);
    S.navBusy = false; if (S.target !== t) return;
    S.nav = Nav.Session(rt, S.units); S.map?.setRoute && S.map.setRoute(rt.geometry);
    const I = S.navInfo = S.nav.update(S.me.lat, S.me.lng, S.me.speed || 0);
    if (why === 'acquired') { const min = Math.max(1, Math.round(I.eta / 60)), eta = `${Nav.spoken(I.remaining, S.units)}. Arrival in ${min} minute${min === 1 ? '' : 's'}.`; cue(null, 'Target acquired. ' + eta, { cat: 'start_trip', catThen: eta }); if (!rt.direct && rt.steps[1] && rt.steps[1].type !== 'arrive') say(window.NavUI && NavUI.say ? NavUI.say(rt.steps[1], 'first') : 'First, ' + Nav.instruction(rt.steps[1]).toLowerCase() + '.'); }
    else if (why === 'reroute') cue(null, 'Route recalculated.', { pre: 'reroute', cat: 'reroute' });   // cat: an English voice pack's line for it (js/piper.js)
    renderNavNote();
  }
  /* CATCHING UP. A rider who falls behind (out of the leader's radius for 8 s; the leaders are told at the same moment by
     'left_behind', in the app and as a notification) gets directions to the leader (or the rider standing in for them) by
     road, following them as they move. Back with the group, the directions they had before come back. */
  function catchUp(on) {
    if (on) { if (S.catchUp || S.solo || S.demo || (S.target && S.target.kind === 'leader')) return; const lid = leaderId(), lp = posOf(lid); if (!lp || lid === S.user?.id) return;
      S.catchUp = { prev: S.target || null, lead: lid }; setTarget({ lat: lp.lat, lng: lp.lng, label: firstOf(lid).toUpperCase(), sub: 'CATCHING UP WITH THE GROUP', kind: 'catchup' }, { quiet: true });
      say('Directions to ' + firstOf(lid) + ' to catch up with the group.'); return; }
    const c = S.catchUp; S.catchUp = null; if (!c || !S.target || S.target.kind !== 'catchup') return;
    setTarget(c.prev, { quiet: true }); toast(c.prev ? 'Back with the group. Directions to ' + String(c.prev.label || 'your destination').toLowerCase().replace(/^\w/, (x) => x.toUpperCase()) + ' again.' : 'Back with the group.', 3500);
  }
  function navUpdate() {
    const T = S.target; if (!T || !S.me) return;
    // catching up: the target moves with the leader; the road route is worked out again when they have moved 250 m (20 s at most)
    if (T.kind === 'catchup') { const lid = leaderId(), lp = posOf(lid); if (lp && lid !== S.user?.id) { T.label = firstOf(lid).toUpperCase(); if (Geo.distanceMeters(lp.lat, lp.lng, T.lat, T.lng) > 250 && Date.now() - S.navLast > 20000 && !S.navBusy) { T.lat = lp.lat; T.lng = lp.lng; S.map?.setTarget && S.map.setTarget(lp.lat, lp.lng, T.label); navRoute(null); } } }
    if (T.kind === 'leader') { const lp = S.positions.get(leaderId()); if (lp) { T.lat = lp.lat; T.lng = lp.lng; S.map?.setTarget && S.map.setTarget(lp.lat, lp.lng, 'LEADER'); } if (!S.nav || Date.now() - S.navLast > 3000) { S.navLast = Date.now(); const rt = Nav.direct(S.me, T); S.nav = Nav.Session(rt, S.units); S.map?.setRoute && S.map.setRoute(rt.geometry); } }
    if (!S.nav) { if (!S.navBusy && Date.now() - S.navLast > 8000) navRoute(); return; }
    const I = S.navInfo = S.nav.update(S.me.lat, S.me.lng, S.me.speed || 0);
    // Standard voice: the recorded clips only cover the far call-out ("in 1000 feet, turn left"); "Prepare to turn" and
    // "Turn now" are spoken lines. cat: an English voice pack's own line for this maneuver, when a pack is on and a line fits.
    // The spoken line uses the banner's wording ("left turn on Olympic Parkway", js/navicon.js); js/nav.js decides WHEN to speak.
    // catThen: when a voice pack says the maneuver in its own words (which name no street), the street follows in the same voice
    if (I.prompt) { const line = window.NavUI && NavUI.say && I.phase ? NavUI.say(I.step, I.phase, Nav.spoken(I.toNext, S.units)) : I.prompt;
      // nav: what the call is for (Filipino and Español use their recorded call for that distance, then the street: name).
      // alt: the same call without its street, which every voice keeps on the phone for when the full line cannot be fetched.
      const U = window.NavUI, bare = U && U.say && I.phase ? U.say(Object.assign({}, I.step, { name: '' }), I.phase === 'far' ? 'prepare' : I.phase) : '';
      cue(I.phase === 'far' && window.Piper ? Piper.navKey(I.step, I.toNext) : null, line, { pre: 'turn', nav: { step: I.step, meters: I.toNext, phase: I.phase }, alt: bare && bare !== line ? bare : undefined, name: U && U.speakName ? U.speakName(I.step.name) || undefined : undefined,
        cat: window.Piper && Piper.packNav ? Piper.packNav(I.step, I.toNext, I.phase) : null, catThen: I.phase !== 'now' && U && U.tail ? U.tail(I.step) || undefined : undefined }); }
    navAhead();
    if (I.arrived && !T.reached && T.kind !== 'leader') { T.reached = true; arrivedAt(T); }
    if (!navigator.onLine || S.navBusy || T.kind === 'leader' || T.kind === 'sim') return;
    // off the route for three fixes running before a new route is fetched (one wild fix is not a wrong turn)
    S.offN = I.off ? (S.offN || 0) + 1 : 0;
    if (I.off && S.offN >= 3 && Date.now() - S.navLast > 15000) navRoute('reroute');
    else if (S.nav.rt.direct && Date.now() - S.navLast > 30000) navRoute();
  }
  // A voice with its own model makes street names on the server: fetch the next two maneuvers' lines ahead, so each plays
  // the moment it is due (and still plays if the signal drops between here and the turn).
  function navAhead() {
    const P = window.Piper, U = window.NavUI; if (!P || !P.prefetch || !P.model || !P.model() || !U || !U.say || !S.nav || !S.nav.rt || S.nav.rt.direct) return;
    const i = S.nav.i, key = (S.target ? S.target.lat + ',' + S.target.lng : '') + '|' + i + '|' + P.pack; if (S.navPreK === key) return; S.navPreK = key;
    const out = ['You have arrived at your destination.'], names = [];
    for (const st of [S.nav.rt.steps[i], S.nav.rt.steps[i + 1]]) {
      if (!st || st.type === 'arrive') continue;
      if (!P.english()) { names.push(U.speakName(st.name)); continue; }   // Filipino / Español: the street alone follows the recorded call
      out.push(U.tail(st));
      // the full sentences only where the pack has no line of its own for that moment
      if (!P.packCan || !P.packCan(P.packNav(st, 150, 'prepare'))) out.push(U.say(st, 'prepare'));
      if (!P.packCan || !P.packCan(P.packNav(st, 30, 'now'))) out.push(U.say(st, 'now'));
      if (!P.packCan || !P.packCan(P.packNav(st, 700, 'far'))) out.push(U.say(st, 'far', 'half a mile'), U.say(st, 'far', 'three quarters of a mile'));
    }
    P.prefetch(out.filter(Boolean)); if (names.length) P.prefetch(names.filter(Boolean), true);
  }
  // arrival: the line is spoken, the finish-line flags wave (js/search.js draws them), and a planned ride offers its next leg
  function arrivedAt(T) {
    cue(null, 'You have arrived at your destination.', { pre: 'arrive', cat: 'arrival' });   // cat: a voice pack's arrival line when one is on
    try { window.dispatchEvent(new CustomEvent('viciniti:arrived', { detail: { label: T.label || T.addr || '', kind: T.kind, lat: T.lat, lng: T.lng } })); } catch (_) {}
    tripNext(T);
  }
  /* ---------- the ride's planned trip: start, stops, finish, with distance, time and the road line ---------- */
  const TRIP = { key: '', val: null };
  function ridePts(r) {
    r = r || S.ride; const pts = []; if (!r) return pts;
    if (r.meeting_lat != null) pts.push({ k: 's', lat: r.meeting_lat, lng: r.meeting_lng, label: r.meeting_label || 'Meet spot' });
    (r.route_stops || []).forEach((s, i) => { if (s && s.lat != null) pts.push({ k: 'p', lat: s.lat, lng: s.lng, label: s.label || s.name || 'Stop ' + (i + 1) }); });
    if (r.end_lat != null) pts.push({ k: 'e', lat: r.end_lat, lng: r.end_lng, label: r.end_label || 'Finish' });
    return pts;
  }
  async function rideTrip() {
    if (!S.ride || S.solo) return null;
    const pts = ridePts(); if (pts.length < 2 || (pts.length === 2 && Geo.distanceMeters(pts[0].lat, pts[0].lng, pts[1].lat, pts[1].lng) < 30)) return null;
    const key = (S.ride.id || '') + '|' + pts.map((p) => p.lat.toFixed(5) + ',' + p.lng.toFixed(5)).join(';');
    if (TRIP.key === key && TRIP.val) return TRIP.val;
    let r = null;
    if (navigator.onLine !== false) { try {
      const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 8000);
      const j = await (await fetch('https://router.project-osrm.org/route/v1/driving/' + pts.map((p) => p.lng.toFixed(5) + ',' + p.lat.toFixed(5)).join(';') + '?overview=full&geometries=geojson', { signal: ctl.signal })).json(); clearTimeout(to);
      const g = j && j.routes && j.routes[0]; if (g && g.geometry && g.geometry.coordinates.length > 1) r = { coords: g.geometry.coordinates, distance: g.distance, duration: g.duration, road: true };
    } catch (_) {} }
    if (!r) { let d = 0; for (let i = 1; i < pts.length; i++) d += Geo.distanceMeters(pts[i - 1].lat, pts[i - 1].lng, pts[i].lat, pts[i].lng); r = { coords: pts.map((p) => [p.lng, p.lat]), distance: d, duration: d / 13.4, road: false }; }
    const v = { name: S.ride.name || 'Group Ride', pts, distance: r.distance, duration: r.duration, coords: r.coords, road: r.road };
    if (r.road) { TRIP.key = key; TRIP.val = v; }
    return v;
  }
  // Every navigation the rider starts shows the trip summary first (time, distance, arrival, the route on the map, and the
  // ride's plan). Nothing starts until START. Following the leader is a live line, not a trip, so it starts at once.
  function navTo(t, o) {
    if (!window.Search || !Search.preview || t.kind === 'leader') return setTarget(t, o);
    return Search.preview({ lat: t.lat, lng: t.lng, name: t.label || 'DESTINATION', sub: t.sub || '', t, o: o || {}, kicker: t.kind === 'meet' ? 'TRIP TO THE MEET SPOT' : t.kind === 'route' ? 'RIDE TRIP · NEXT LEG TO' : 'DIRECTIONS TO' });
  }
  // at roll-out: the whole ride on one card. With directions already running it is for reading only.
  function tripCard() {
    if (!S.ride || S.solo || (S.demo && !S.sim) || !window.Search || !Search.trip) return;   // the plain demo has no plan; a practice run does
    rideTrip().then((t) => { if (!t || !S.ride || S.ride.status !== 'live') return; S.tripAt = 0; Search.trip(t, { info: !!S.target || !!S.sim, next: t.pts[1] }); }).catch(() => {});
  }
  // reached a point of the plan: remember it and, after the flags, offer the next leg
  function tripNext(T) {
    if (!S.ride || S.solo || !T || T.kind !== 'route') return;
    const pts = ridePts(), i = pts.findIndex((p) => Math.abs(p.lat - T.lat) < 1e-5 && Math.abs(p.lng - T.lng) < 1e-5); if (i < 0) return;
    S.tripAt = i; const nx = pts[i + 1]; if (!nx) return;
    setTimeout(() => { if (S.ride && S.target === T && S.ride.status === 'live') navTo({ lat: nx.lat, lng: nx.lng, label: String(nx.label).toUpperCase(), kind: 'route' }); }, 6000);
  }
  function shareDest(t) {
    const g = { type: 'Feature', properties: { dest: { lat: t.lat, lng: t.lng, label: t.label || t.addr || 'Destination' } }, geometry: { type: 'LineString', coordinates: [] } };
    S.ride.route_geojson = g; sb.from('rides').update({ route_geojson: g }).eq('id', S.ride.id).then(({ error }) => { if (!error) { toast('Destination shared with your riders', 2500); event('ride_updated', { text: 'New destination: ' + g.properties.dest.label }); } });
  }
  function syncDest(initial) {
    const d = S.ride?.route_geojson?.properties?.dest;
    if (!d) { if (!initial && S.target?.kind === 'shared') setTarget(null); return; }
    if (S.target && S.target.kind !== 'meet' && Math.abs(S.target.lat - d.lat) < 1e-6 && Math.abs(S.target.lng - d.lng) < 1e-6) return;
    if (S.ride.host_id === S.user?.id && S.target && !initial) return;
    setTarget({ lat: d.lat, lng: d.lng, label: d.label, kind: 'shared' }, { quiet: !!initial });
    if (!initial) say('New target from ride lead.');
  }
  function renderNavNote() {
    const T = S.target, n = $('#nav-note'); if (!n) return;
    n.textContent = !T ? 'No target set.' : 'Target: ' + (T.kind === 'leader' ? 'your leader' : (T.label || T.addr || 'destination')) + (T.kind === 'shared' ? ' (from ride lead)' : '') + (S.ride && S.ride.host_id === S.user?.id && T.kind === 'search' ? ' · shared with riders' : '');
    $('#nav-clear').disabled = !T;
  }
  const navSearch = async () => {
    const q = $('#nav-q').value.trim(); if (!q) return; const box = $('#nav-res'); box.innerHTML = '<div class="dim">Searching…</div>';
    try { const res = await Nav.search(q, S.me); box.innerHTML = res.length ? '' : '<div class="dim">No places found. Try a street address or a business name.</div>';
      res.forEach((r) => { const b = document.createElement('button'); b.className = 'mn-hit'; b.innerHTML = `<b>${esc(r.short)}</b><small>${esc(r.name)}</small>`; b.onclick = () => { box.innerHTML = ''; $('#nav-q').value = ''; menu(false); navTo({ lat: r.lat, lng: r.lng, label: r.short, kind: 'search' }, { share: true }); S.map?.showBoth && S.map.showBoth(r.lat, r.lng); }; box.appendChild(b); });
    } catch (e) { box.innerHTML = '<div class="dim">Search needs a connection. Check your signal and try again.</div>'; }
  };
  // (the menu's own address search is gone: the map's search button does it)
  if ($('#nav-go')) $('#nav-go').onclick = navSearch;
  $('#nav-meet').onclick = () => { menu(false); navTo({ lat: S.ride.meeting_lat, lng: S.ride.meeting_lng, label: S.ride.meeting_label || 'MEET SPOT', kind: 'meet' }); };
  $('#nav-lead').onclick = () => { const lp = S.positions.get(leaderId()); if (!lp) { toast('Leader position not available yet'); return; } menu(false); setTarget({ lat: lp.lat, lng: lp.lng, label: 'LEADER', kind: 'leader' }); cue('following', 'Tracking leader.'); };
  $('#nav-clear').onclick = () => { const host = S.ride && isMainLead(S.user?.id) && S.ride.route_geojson?.properties?.dest; setTarget(null); if (host && !S.demo) { S.ride.route_geojson = null; sb.from('rides').update({ route_geojson: null }).eq('id', S.ride.id).then(() => {}, () => {}); } say('Target cleared.'); };
  // menu sheet
  const menu = (open) => { $('#menu-sheet').hidden = !open; $('#menu-bg').hidden = !open; };
  function renderNavRoute() {
    const w = $('#nav-route'), r = S.ride; if (!w) return; const pts = [];
    if (r) { (r.route_stops || []).forEach((s, i) => { if (s.lat != null) pts.push({ lat: s.lat, lng: s.lng, label: s.label || s.name || 'Stop ' + (i + 1), btn: `${i + 1} ${kindIcon(s.kind)} ${s.label || s.name || 'Stop'}` }); }); if (r.end_lat != null) pts.push({ lat: r.end_lat, lng: r.end_lng, label: r.end_label || 'RIDE END', btn: '🏁 ' + (r.end_label || 'RIDE END') }); }
    w.hidden = !pts.length; w.innerHTML = pts.length ? '<small>PLANNED ROUTE</small>' + pts.map((p, i) => `<button class="key small" data-rt="${i}">${escH(p.btn)}</button>`).join('') : '';
    w.querySelectorAll('[data-rt]').forEach((b) => (b.onclick = () => { const p = pts[+b.dataset.rt]; menu(false); navTo({ lat: p.lat, lng: p.lng, label: p.label.toUpperCase(), kind: 'route' }); }));
  }
  $('#btn-menu').onclick = () => { renderNavNote(); renderNavRoute(); $('#nav-meet').hidden = !S.ride || S.ride.meeting_lat == null; $('#nav-lead').hidden = !S.ride || S.solo || leaderId() === S.user?.id; $('#nav-sec').hidden = $('#nav-meet').hidden && $('#nav-lead').hidden && !S.target; /* nothing to pick and no target: no section */ $('#btn-stop').textContent = S.solo ? 'STOP & SAVE RIDE' : S.ride?.host_id === S.user?.id ? 'STOP / END RIDE' : 'LEAVE RIDE'; menu(true); fx('tap'); };
  $('#mn-close').onclick = $('#menu-bg').onclick = () => menu(false);
  $('#mn-settings').onclick = () => { menu(false); S.backTo = 'ride'; go('settings'); };
  $$('[data-back]').forEach((b) => (b.onclick = () => { const t = S.backTo; S.backTo = null; go(t && (S.ride || S.solo) ? t : 'home'); }));


  /* skins */
  function applySkin(id) {
    S.skinObj = SKINS.find((s) => s.id === id) || SKINS[0]; S.skin = S.skinObj.id; localStorage.setItem('skin', S.skin);
    $('#cluster').innerHTML = S.skinObj.build(); S.skinEl = $('#cluster svg'); $('#skin-name').textContent = S.skinObj.name;
    const i = SKINS.indexOf(S.skinObj); $('#skin-dial .dial-knob').style.transform = `rotate(${-135 + i * (270 / Math.max(1, SKINS.length - 1))}deg)`;
    $$('#st-skins button').forEach((b) => b.classList.toggle('on', b.dataset.s === S.skin));
  }
  $('#skin-dial').onclick = () => {
    const mapView = document.body.classList.contains('full-map') || (document.body.classList.contains('land-map') && matchMedia('(orientation: landscape)').matches);
    if (mapView) { const i = HUD_T.indexOf(S.hudTheme); setHudTheme(HUD_T[(i + 1) % HUD_T.length], true); $('#skin-dial .dial-knob').style.transform = `rotate(${-135 + ((i + 1) % HUD_T.length) * (270 / (HUD_T.length - 1))}deg)`; return; }
    const i = SKINS.findIndex((s) => s.id === S.skin); applySkin(SKINS[(i + 1) % SKINS.length].id);
  };
  function buildSkinButtons() { const el = $('#st-skins'); if (!el) return; el.innerHTML = '';   /* the CLUSTER SKIN picker was removed from Settings */ SKINS.forEach((s) => { const b = document.createElement('button'); b.textContent = s.name; b.dataset.s = s.id; b.classList.toggle('on', s.id === S.skin); b.onclick = () => applySkin(s.id); el.appendChild(b); }); }

  /* ride buttons */
  $('#btn-riders').onclick = () => { menu(false); if (S.solo) return toast('Solo ride — no group'); go('riders'); };
  $('#btn-rollcall').onclick = $('#btn-rollcall2').onclick = async () => { menu(false); if (S.solo) return toast('Solo ride — no group'); if (S.demo) { S.rollcall = { user_id: S.user.id }; S.responses.clear(); go('rollcall'); renderRollcall(); return; } await event('roll_call'); S.rollcall = { user_id: S.user.id }; S.responses.clear(); go('rollcall'); renderRollcall(); };
  /* Check-in is only allowed inside the roll call radius: the check-in radius round the meet spot before roll-out,
     the group radius round the leader once the ride is live. */
  function checkInGate() {
    const r = S.ride; if (!r) return { ok: false, msg: 'No ride to check in to.' };
    const live = r.status === 'live', atMeet = !live && r.meeting_lat != null, lid = leaderId();
    if (!atMeet && lid === S.user?.id) return { ok: true, what: 'leader' };            // the leader is the centre of the radius
    const ref = atMeet ? { lat: r.meeting_lat, lng: r.meeting_lng } : posOf(lid), R = atMeet ? checkInR() : (r.radius_ft || 200) / 3.28084, what = atMeet ? 'meet spot' : 'leader';
    if (!ref || ref.lat == null) return { ok: true, what };                              // nothing to measure against yet
    if (!S.me || S.me.lat == null) return { ok: false, what, R, ref, msg: 'Waiting for GPS. You can check in once your location is found.' };
    const d = Geo.distanceMeters(S.me.lat, S.me.lng, ref.lat, ref.lng);
    return d <= R ? { ok: true, d, R, ref, what } : { ok: false, d, R, ref, what, far: true, msg: `You’re ${fmtDist(d)} from the ${what}. Get within ${fmtDist(R)} to check in.` };
  }
  $('#btn-here').onclick = async () => { const gate = checkInGate(); if (!gate.ok) { fx('tap'); return toast(gate.msg, 4500); } S.responses.add(S.user.id); if (!S.demo) { await event('roll_call_response'); if (S.ride?.status !== 'live') { await setRsvp('checked_in'); await event('check_in'); } } renderRollcall(); toast('Checked in'); };
  $('#btn-stop').onclick = async () => { if (S.solo) { if (confirm('Stop recording and show stats?')) showEnd(); return; } menu(false); const colead = !isCreator() && isMainLead(S.user?.id);
    if (!isCreator() && !(colead && confirm('You are a co-leader of this ride.\n\nOK = end the ride or call a group stop\nCancel = just leave it yourself'))) { if (confirm('Leave this ride?')) { await markLeft(); fx('end'); leaveRide(); go('home'); } return; } if (confirm('End the ride for everyone?\n(Cancel = group stop only)')) { await sb.from('rides').update({ status: 'ended', ended_at: new Date().toISOString() }).eq('id', S.ride.id); showEnd(); } else { await event('stop'); showAlert('GROUP STOP', 'warn'); } };
  /* ROLL CALL BY TEAM. Riders are listed under their team, each team with its own count. A team's lead (and the main
     leaders) get a CHECK IN button on that team's riders and ALL HERE for the whole team; the main leaders see every
     team and its numbers at the top. A lead checks in only their own team; riders still answer for themselves. */
  // the ride's creator, or a CO-LEADER: a rider the creator made 'subhost' who leads no team (the server agrees: is_ride_host,
  // db/r1/r1_04_co_leaders_abandoned_rides.sql). A co-leader can start, end and edit the ride, run the countdown, share a
  // destination and manage teams; cancelling, the join codes and naming co-leaders stay with the creator.
  const isMainLead = (uid) => !!S.ride && (S.ride.host_id === uid || (S.members.get(uid)?.role === 'subhost' && S.members.get(uid)?.status !== 'left' && !leadsTeam(uid)));
  const isCreator = () => !!S.ride && S.ride.host_id === S.user?.id;
  const leadsTeam = (uid) => { for (const g of S.groups.values()) if (g.leader_id === uid) return g.id; const m = S.members.get(uid); return m && m.role === 'subhost' && m.subgroup_id ? m.subgroup_id : null; };
  const canCheckIn = (by, who) => { if (!S.members.has(who)) return false; if (by === who || isMainLead(by)) return true; const t = leadsTeam(by); return !!t && S.members.get(who)?.subgroup_id === t; };
  async function checkInFor(ids) {
    const me = S.user?.id; ids = ids.filter((u) => canCheckIn(me, u) && !S.responses.has(u)); if (!ids.length) return;
    ids.forEach((u) => S.responses.add(u)); renderRollcall(); fx('tap');
    if (!S.demo) for (const u of ids) await event('roll_call_response', u === me ? {} : { for: u });
  }
  function renderRollcall() {
    const el = $('#rc-list'); if (!el || !S.ride) return; el.innerHTML = ''; let n = 0, t = 0;
    const live = S.ride.status === 'live', radiusM = (S.ride.checkin_radius_ft || 300) / 3.28084, me = S.user?.id, main = isMainLead(me), myTeam = leadsTeam(me);
    const list = [...S.members.values()].filter((m) => m.status !== 'left' && m.role !== 'spectator' && (m.rsvp || 'going') !== 'cancelled');
    const isIn = (m) => { const pos = posOf(m.user_id), dm = pos ? distToMeet(pos.lat, pos.lng) : null; return (m.rsvp === 'checked_in') || (dm != null && dm <= radiusM) || S.responses.has(m.user_id); };
    // teams in the order they were made (a lead's own team first), then riders in no team
    const teams = [...S.groups.values()].map((g) => ({ g, rows: list.filter((m) => m.subgroup_id === g.id) })).filter((x) => x.rows.length);
    if (myTeam) teams.sort((a, b) => (b.g.id === myTeam) - (a.g.id === myTeam));
    const loose = list.filter((m) => !m.subgroup_id || !S.groups.has(m.subgroup_id));
    if (teams.length) teams.push({ g: null, rows: loose }); else teams.push({ g: null, rows: list, flat: true });
    // the main leaders' overview: every team and its numbers
    if (main && teams.length > 1) {
      const ov = document.createElement('div'); ov.className = 'rc-teams'; ov.id = 'rc-teams';
      ov.innerHTML = teams.filter((x) => x.rows.length).map((x) => { const inN = x.rows.filter(isIn).length, all = inN === x.rows.length; return `<span class="rc-chip${all ? ' ok' : ''}" style="--tc:${x.g ? esc(x.g.color) : 'var(--dim)'}"><i></i><b>${esc(x.g ? x.g.name : 'No team')}</b><em>${inN}/${x.rows.length}</em></span>`; }).join('');
      el.appendChild(ov);
    }
    teams.forEach((x) => {
      if (!x.rows.length) return;
      const can = main || (x.g && x.g.id === myTeam), inN = x.rows.filter(isIn).length;
      if (!x.flat) { const h = document.createElement('div'); h.className = 'rc-th'; h.style.setProperty('--tc', x.g ? x.g.color : 'var(--dim)');
        h.innerHTML = `<i></i><b>${esc(x.g ? x.g.name : 'No team')}</b><em>${inN}/${x.rows.length}</em>${can && inN < x.rows.length ? `<button type="button" class="rc-all" data-rcall="${x.g ? esc(x.g.id) : ''}">ALL HERE</button>` : ''}`; el.appendChild(h); }
      x.rows.forEach((m) => {
      t++; const pos = posOf(m.user_id), dm = pos ? distToMeet(pos.lat, pos.lng) : null;
      const inside = isIn(m); if (inside) n++;
      const g = S.groups.get(m.subgroup_id), d = document.createElement('div'); d.className = 'member';
      d.innerHTML = `<span class="av av-sm" data-card="${esc(m.user_id)}" role="button" tabindex="0" aria-label="Open ${esc(m.profile?.display_name || 'Rider')}’s profile" style="${avStyle(avOf(m))};box-shadow:0 0 0 2px ${g ? g.color : 'transparent'}"></span><span class="name">${esc(m.profile?.display_name || 'Rider')}<br><small class="dim">${RSVP_TXT[m.rsvp || 'going']}${m.rsvp_note ? ' · ' + esc(m.rsvp_note) : ''}</small></span><span class="st" style="text-align:right"><b class="badge ${inside ? 'in' : 'out'}">${inside ? 'IN' : 'OUT'}</b><br><small class="dim">${dm != null ? fmtDist(dm) : 'no location'}</small>${seenLine(m.user_id)}</span>`;
      if (can && !inside && m.user_id !== me) { const b = document.createElement('button'); b.type = 'button'; b.className = 'rc-in'; b.dataset.rcin = m.user_id; b.textContent = 'CHECK IN'; b.setAttribute('aria-label', 'Check in ' + (m.profile?.display_name || 'rider')); d.appendChild(b); }
      el.appendChild(d);
      });
    });
    el.onclick = (e) => { const b = e.target.closest('[data-rcin]'); if (b) { e.stopPropagation(); return checkInFor([b.dataset.rcin]); } const a = e.target.closest('[data-rcall]'); if (a) { e.stopPropagation(); const gid = a.dataset.rcall; checkInFor(list.filter((m) => (gid ? m.subgroup_id === gid : !m.subgroup_id || !S.groups.has(m.subgroup_id))).map((m) => m.user_id)); } };
    $('#rc-count').textContent = n + '/' + t;
    $('#rc-sub').textContent = n === t && t ? 'Everyone accounted for' : S.rollcall ? 'Called by ' + nameOf(S.rollcall.user_id) : 'Inside check-in radius (' + (S.ride.checkin_radius_ft || 300) + ' ft)';
    $('#btn-rc-call').hidden = !(S.ride.host_id === S.user?.id || S.members.get(S.user?.id)?.role === 'subhost');
    if (myTeam && !main) { const g = S.groups.get(myTeam), rows = list.filter((m) => m.subgroup_id === myTeam); $('#rc-sub').textContent = (g ? g.name : 'Your team') + ': ' + rows.filter(isIn).length + '/' + rows.length + ' here · you check in your team'; }
    try { window.Roster && Roster.paint({ teams, list, isIn, sub: $('#rc-sub').textContent }); } catch (e) { console.warn(e); }   // the roster on top: the roll-out clock, helmets, teams (js/roster.js)
  }
  $('#btn-rc-back').onclick = () => { if (S.ride?.status === 'live') go('ride'); else renderLobby(); };
  $('#btn-rc-call').onclick = async () => { if (S.demo) return; await event('roll_call'); S.rollcall = { user_id: S.user.id }; S.responses.clear(); renderRollcall(); toast('Roll call sent'); };
  setInterval(() => { const scr = $('.screen.active')?.dataset.screen; if (scr === 'rollcall') renderRollcall(); if (scr === 'riders') renderRiders(); }, 5000);
  function renderRiders() { const el = $('#rd-list'); if (!el) return; el.innerHTML = ''; let t = 0; for (const m of S.members.values()) { if (m.status === 'left') continue; t++; el.appendChild(memberRow(m, false)); } $('#rd-count').textContent = t + ' riders'; }

  /* SOS slider */
  $('#btn-sos').onclick = () => { if (window.Sos) return window.Sos.show(); if (S.solo) return go('emergency'); $('#sos-slider').hidden = false; };
  $('#sos-cancel').onclick = () => { $('#sos-slider').hidden = true; $('#sos-knob').style.left = '4px'; };
  (() => { const k = $('#sos-knob'); let x0 = null; k.addEventListener('pointerdown', (e) => { x0 = e.clientX; k.setPointerCapture(e.pointerId); });
    k.addEventListener('pointermove', (e) => { if (x0 == null) return; const w = k.parentElement.clientWidth - k.offsetWidth - 8; const dx = Math.max(0, Math.min(w, e.clientX - x0)); k.style.left = 4 + dx + 'px'; if (dx >= w - 4) { x0 = null; sendSOS(); } });
    k.addEventListener('pointerup', () => { x0 = null; k.style.left = '4px'; }); })();
  async function sendSOS(pl) {
    const payload = pl && pl.crash ? { crash: true, g: pl.g || null } : pl && pl.call911 ? { call911: true } : {};
    $('#sos-slider').hidden = true; $('#sos-knob').style.left = '4px'; $('#led-sos').classList.add('bad');
    const e = { ride_id: S.ride?.id, user_id: S.user?.id, type: 'sos', lat: S.me?.lat, lng: S.me?.lng, payload }; S.sos = e;
    navigator.vibrate && navigator.vibrate([200, 100, 200]);
    if (!(pl && pl.card)) showEmergency(e);      // a 911 call shows its own card (js/sos.js)
    // the riders are told (a solo ride has no one to tell; a practice run sends nothing)
    if (!S.demo && S.ride && !S.solo) { try { await event('sos', payload); await setStatus('distress'); } catch (er) { console.warn('sos', er); } }
    return e;
  }
  function showEmergency(e) {
    const m = S.members.get(e.user_id); const p = m?.profile || (e.user_id === S.user?.id ? S.profile : null);
    const ttl = $('[data-screen=emergency] .lcd-title'); if (ttl) ttl.textContent = e.payload?.crash ? 'CRASH ALERT' : e.payload?.call911 ? 'SOS · 911 CALLED' : 'SOS';
    go('emergency'); $('#em-who').textContent = (nameOf(e.user_id) + (e.user_id === S.user?.id ? ' (you)' : '')).toUpperCase();
    $('#em-dist').textContent = S.me && e.lat ? fmtDist(Geo.distanceMeters(S.me.lat, S.me.lng, e.lat, e.lng)) : '—';
    const em = (q) => { $('#em-contact').textContent = q?.emergency_contact_name ? q.emergency_contact_name + ' ' + (q.emergency_contact_phone || '') : '—'; $('#em-med').textContent = q?.medical_notes || '—'; };
    em(e.user_id === S.user?.id ? S.profile : null);
    // another rider's emergency details: given by the database only to the ride's leaders, or to the ride during that rider's SOS
    if (e.user_id !== S.user?.id && S.ride && !S.demo && sb) { const who = e.user_id; sb.rpc('sos_info', { p_ride: S.ride.id, p_user: who }).then(({ data }) => { if (data && S.sos && S.sos.user_id === who) em(data); }, () => {}); }
    else if (S.demo) em(p);
    $('#btn-navigate').onclick = () => e.lat && window.open(`https://maps.apple.com/?daddr=${e.lat},${e.lng}`, '_blank'); $('#btn-call911').onclick = () => (location.href = 'tel:911');
    $('#btn-sos-clear').hidden = !(e.user_id === S.user?.id || isMainLead(S.user?.id));
  }
  $('#btn-sos-clear').onclick = async () => { S.sos = null; $('#led-sos').classList.remove('bad'); if (!S.demo && S.ride && !S.solo) { try { await event('sos_cleared'); await setStatus('synced'); } catch (er) { console.warn('sos clear', er); } } go('ride'); };


  /* ---------- JUST RIDE (solo: record + stats, no group) ---------- */
  function soloTick() {
    const st = { speed: fmtSpeed(S.me?.speed || 0), unit: unit(), leadStr: '', leadNum: null, leadUnit: '', amLead: false, meetStr: '', meetFrac: 0, riders: 1, synced: 1, headingStr: compass(S.me?.heading), clock: clock(), clockAmPm: ampm(), battery: S.battery,
      gps: !!S.me && Date.now() - S.me.t < 10000, sync: true, trip: (S.units === 'kmh' ? S.trip / 1000 : Geo.metersToMiles(S.trip)).toFixed(1),
      odo: (+localStorage.getItem('odo') || 0) + (S.units === 'kmh' ? S.trip / 1000 : Geo.metersToMiles(S.trip)), top: fmtSpeed(S.top), avg: fmtSpeed(S.speedN ? S.speedSum / S.speedN : 0), sos: false, left: false, riderName: (S.profile?.display_name || 'Rider'), rideName: 'JUST RIDE', solo: true };
    const secs = (Date.now() - S.startedAt) / 1000; $('#vf-meet').textContent = Math.floor(secs / 3600) + ':' + String(Math.floor((secs % 3600) / 60)).padStart(2, '0') + ':' + String(Math.floor(secs % 60)).padStart(2, '0');
    S.skinObj && S.skinObj.update(S.skinEl, st);
  }
  $('#btn-just-ride').onclick = async () => { if (S.solo && S.startedAt) return startRideUI(); if (!(await endSessionFor(null, 'start a solo ride'))) return; S.solo = true; S.ride = null; S.members.clear(); S.positions.clear(); S.me = null; $('#led-sync').classList.add('blue'); fx('solo'); startRideUI(); toast('Recording — press STOP to finish'); };
  function saveSoloRide() {
    const secs = S.startedAt ? (Date.now() - S.startedAt) / 1000 : 0;
    const r = { id: Date.now(), at: new Date().toISOString(), meters: Math.round(S.trip), secs: Math.round(secs), topMps: S.top, avgMps: S.speedN ? S.speedSum / S.speedN : 0, track: S.track.map((p) => [+p[0].toFixed(5), +p[1].toFixed(5)]) };
    const all = lsJSON('soloRides', []); all.unshift(r); localStorage.setItem('soloRides', JSON.stringify(all.slice(0, 50))); return r;
  }
  function fmtSecs(secs) { return Math.floor(secs / 3600) + 'h ' + Math.floor((secs % 3600) / 60) + 'm'; }
  async function showSoloStats(r) {
    $('#en-title').textContent = 'RIDE COMPLETE'; $('#en-dist').textContent = fmtDist(r.meters); $('#en-time').textContent = fmtSecs(r.secs);
    $('#en-top').textContent = fmtSpeed(r.topMps) + ' ' + unit(); $('#en-avg').textContent = fmtSpeed(r.avgMps) + ' ' + unit(); $('#en-riders').textContent = 'SOLO';
    $('#en-date').textContent = new Date(r.at).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    $('#en-row-avg').hidden = false; $('#en-row-date').hidden = false; go('end');
    const wrap = $('#en-mapwrap'); wrap.hidden = !(r.track && r.track.length > 1);
    if (S.endMap) { S.endMap.remove(); S.endMap = null; }
    if (r.track && r.track.length > 1) try {
      S.endMap = await OfflineMap.create('en-map', { center: r.track[Math.floor(r.track.length / 2)], zoom: 12, onlineFallbackUrl: localStorage.getItem('pmtiles') || null });
      S.endMap.setRoute({ type: 'Feature', geometry: { type: 'LineString', coordinates: r.track } }); S.endMap.fitRoute();
    } catch (e) { wrap.hidden = true; }
  }
  function renderSoloRides(el) {
    const all = lsJSON('soloRides', []); if (!all.length) return;
    const h = document.createElement('div'); h.className = 'lcd-title'; h.textContent = 'SOLO RIDES'; el.appendChild(h);
    all.forEach((r) => { const day = new Date(r.at).toLocaleDateString([], { month: 'short', day: 'numeric' });
      listRow(el, `<span><b>${day}</b><small class="dim">${fmtDist(r.meters)} · ${fmtSecs(r.secs)} · top ${fmtSpeed(r.topMps)} ${unit()}</small></span><span class="dim">SOLO</span>`, () => showSoloStats(r),
        () => { if (!confirm('Delete your solo ride of ' + day + '?')) return false; localStorage.setItem('soloRides', JSON.stringify(lsJSON('soloRides', []).filter((x) => x.id !== r.id))); toast('Solo ride deleted'); return true; }, 'solo ride of ' + day); });
  }

  /* end */
  function showEnd() {
    fx('end'); if (S.startedAt) cue('ride_complete_' + (1 + Math.floor(Math.random() * 3)), 'Ride complete.');
    try { if (!S.sim && !S.demo && window.ProfileCard) ProfileCard.logRide({ meters: S.trip, name: S.solo ? 'Solo ride' : S.ride?.name, solo: S.solo, lead: !S.solo && leaderId() === S.user?.id, track: S.track,
      secs: S.startedAt ? (Date.now() - S.startedAt) / 1000 : 0, avg: S.speedN ? S.speedSum / S.speedN : 0, gain: S.elev?.gain || 0 }); } catch (_) {}
    try { if (!S.sim && !S.demo && window.Picks) Picks.rode(S.track.slice()); } catch (_) {}   // which picked roads this ride covered (js/picks.js)
    const mi = Geo.metersToMiles(S.trip); if (!S.sim) localStorage.setItem('odo', ((+localStorage.getItem('odo') || 0) + (S.units === 'kmh' ? S.trip / 1000 : mi)).toFixed(1));
    if (S.solo) { const r = saveSoloRide(); leaveRide(); S.solo = false; document.body.classList.remove('solo'); return showSoloStats(r); }
    $('#en-extra').hidden = true; $('#en-acts').hidden = true;
    $('#en-title').textContent = 'RIDE COMPLETE'; $('#en-row-avg').hidden = true; $('#en-row-date').hidden = true; $('#en-mapwrap').hidden = true;
    $('#en-dist').textContent = fmtDist(S.trip); const secs = S.startedAt ? (Date.now() - S.startedAt) / 1000 : 0; $('#en-time').textContent = Math.floor(secs / 3600) + 'h ' + Math.floor((secs % 3600) / 60) + 'm';
    $('#en-top').textContent = fmtSpeed(S.top) + ' ' + unit(); $('#en-riders').textContent = [...S.members.values()].filter((m) => m.role !== 'spectator').length;
    const st = rideStats(), aw = awardRide(st);
    leaveRide(); go('end'); renderRideSummary(st, aw);
  }
  function leaveRide() {
    // leaving a ride takes your last position with it, so nobody keeps a pin of where you were
    S.actLead = undefined; S.lowBatt = null; S.catchUp = null; try { localStorage.removeItem('rideSnap'); } catch (_) {}   // the roster kept for no-signal use goes with the ride
    try { localStorage.removeItem('liveRide'); } catch (_) {}   // left on purpose (ended, left, switched): do not go back in by itself
    try { if (S.ride && !S.demo && S.user && sb && S.leftRideId !== S.ride.id) blankMyPos(); } catch (_) {}   // (a rider who left took it down already)
    S.behind.clear(); S.lost.clear(); S.seenLive.clear(); S.left = false; S.farT = 0;
    stopLobbyGps(); S.startedAt = null; try { clearPois(); S.ro?.disconnect(); } catch (_) {} $('#chat').hidden = true; $('#chat-btn').hidden = true; $('#tbt').hidden = true; S.rcOpen = null; S.camFree = false; S.ovFocus = null; S.camFocus = null; clearInterval(S.launch?.cdTimer); S.launch = freshLaunch(); $('#launch').hidden = true; $('#cd').hidden = true; $('#sim-bar').hidden = true; if (S.sim) { S.sim = null; S.demo = false; } S.form = null; S.elev = null; S.feed = []; S.groups.clear(); S.rollcall = null; S.responses.clear();
    if (S.watch) { navigator.geolocation.clearWatch(S.watch); S.watch = null; } clearInterval(S.tick); S.tick = null; if (S.channel) { sb && sb.removeChannel(S.channel); S.channel = null; }
    document.body.classList.remove('full-map', 'riding', 'mini-hud'); $('#mh').hidden = true; $('#fs-exit').hidden = true; menu(false); S.target = null; S.nav = null; S.navInfo = null; if (S.map) { S.map.remove(); S.map = null; } S.wake && S.wake.release().catch(() => {}); S.ride = null; S.members.clear(); S.positions.clear(); S.startedAt = 0; S.left = false; S.sos = null; hideAlert();
  }

  /* ---------- profile ---------- */
  function fillProfile() { const p = S.profile || {}; S.pfAv = p.avatar ?? null; $('#pf-av').setAttribute('style', avStyle(S.pfAv)); avatarGrid($('#pf-avatars'), S.pfAv, (i) => { S.pfAv = i; $('#pf-av').setAttribute('style', avStyle(i)); }); updatePushUI(S.pushOn); $('#pf-name').value = p.display_name || ''; { let ph = ''; try { ph = localStorage.getItem('myPhone') || ''; } catch (_) {} $('#pf-phone').value = ph; } $('#pf-ecn').value = p.emergency_contact_name || ''; $('#pf-ecp').value = p.emergency_contact_phone || ''; $('#pf-med').value = p.medical_notes || ''; $$('#pf-vehicle button').forEach((b) => b.classList.toggle('on', b.dataset.v === (p.vehicle_class || 'motorbike'))); try { window.ProfileCard && ProfileCard.fill(); } catch (_) {} }
  $$('#pf-vehicle button').forEach((b) => (b.onclick = () => $$('#pf-vehicle button').forEach((x) => x.classList.toggle('on', x === b))));
  $('#btn-save-profile').onclick = async () => {
    const row = { id: S.user.id, display_name: $('#pf-name').value.trim() || 'Rider', vehicle_class: $('#pf-vehicle .on').dataset.v, emergency_contact_name: $('#pf-ecn').value.trim() || null, emergency_contact_phone: $('#pf-ecp').value.trim() || null, medical_notes: $('#pf-med').value.trim() || null, avatar: S.pfAv, onboarded: true, updated_at: new Date().toISOString() };
    try { localStorage.setItem('myPhone', $('#pf-phone').value.trim()); } catch (_) {}   // own number: kept on this phone only, for the 911 details
    // the card's own fields (username, bio, social links, cover: js/profile.js). They are saved with the profile; if the
    // database has no room for them yet (db/2026-11-16-profile-card.sql not run), they are kept with the rider's own account.
    const PC = window.ProfileCard, card = PC ? PC.fields() : null; if (PC && !card) return;
    const priv = await savePrivate(row);
    let { error } = await sb.from('profiles').upsert(card ? Object.assign({}, row, card) : row), kept = false;
    if (error && card && PC.missing(error)) { ({ error } = await sb.from('profiles').upsert(row)); kept = !error; }
    if (error && /profiles_handle_key|duplicate key/i.test(error.message || '')) error = { message: 'That username is taken. Try another.' };
    else if (error && /profiles_(handle|bio|cover|links)_ok/.test(error.message || '')) error = { message: 'Check your username, bio and social names, then save again.' };
    $('#pf-err').textContent = error ? error.message : '';
    if (!error) { if (card) PC.keepLocal(card); S.profile = Object.assign({}, S.profile, row, priv, card && !kept ? card : null); setTopAvatar(); fx('done'); toast('Profile saved'); const t = S.backTo; S.backTo = null; if (t && (S.ride || S.solo)) go(t); else if (PC) { PC.fill(); try { $('#sh-body').scrollTo({ top: 0, behavior: 'smooth' }); } catch (_) {} } else go('home'); }
  };

  /* ---------- settings ---------- */
  async function fillSettings() { $$('#st-units button').forEach((b) => b.classList.toggle('on', b.dataset.u === S.units)); }
  $$('#st-units button').forEach((b) => (b.onclick = () => { S.units = b.dataset.u; localStorage.setItem('units', S.units); $$('#st-units button').forEach((x) => x.classList.toggle('on', x === b)); }));

  /* ---------- demo mode (no account needed) ---------- */
  $('#btn-demo').onclick = () => {
    S.demo = true; S.user = { id: 'me' }; S.profile = { display_name: 'You', vehicle_class: 'motorbike', emergency_contact_name: 'Demo Contact', emergency_contact_phone: '555-0100' };
    const lat = 32.84, lng = -117.14;
    S.ride = { id: 'demo', name: 'Demo Canyon Run', code: 'DEMO', spectator_code: 'DEMO01', host_id: 'lead', status: 'live', radius_ft: 200, meeting_lat: lat + 0.01, meeting_lng: lng + 0.01, meeting_label: 'Coffee stop' };
    const mk = (id, name, role) => ({ user_id: id, role, status: 'synced', profile: { display_name: name } });
    S.members.clear(); [mk('me', 'You', 'rider'), mk('lead', 'Marcus', 'host'), mk('dee', 'Dee', 'medic'), mk('tony', 'Tony', 'sweep'), mk('kai', 'Kai', 'rider')].forEach((m) => S.members.set(m.user_id, m));
    S.demoT = 0; S.me = { lat, lng, speed: 0, heading: 45, t: Date.now() }; $('#led-gps').classList.add('on'); $('#led-sync').classList.add('blue');
    startRideUI();
  };
  function demoStep() {
    S.demoT++; const t = S.demoT; const sp = 15 + 10 * Math.sin(t / 9) + (t % 60 < 8 ? 0 : 6); // m/s
    const h = (45 + 20 * Math.sin(t / 25)) % 360; const dl = sp / 111320, dla = dl * Math.cos(h * Math.PI / 180), dln = dl * Math.sin(h * Math.PI / 180) / Math.cos(S.me.lat * Math.PI / 180);
    S.me = { lat: S.me.lat + dla, lng: S.me.lng + dln, speed: sp, heading: h, alt: 120 + 30 * Math.sin(t / 30), t: Date.now() }; S.trip += sp; S.top = Math.max(S.top, sp); S.speedSum += sp; S.speedN++;
    S.map && S.map.setPosition(S.me.lat, S.me.lng, h); navUpdate(); hudTape();
    const off = (k) => ({ lat: S.me.lat + dla * k * 4, lng: S.me.lng + dln * k * 4 });
    S.positions.set('lead', { user_id: 'lead', ...off(1.2 + Math.sin(t / 15)) }); S.positions.set('dee', { user_id: 'dee', ...off(0.5) }); S.positions.set('tony', { user_id: 'tony', ...off(-1.5) }); S.positions.set('kai', { user_id: 'kai', ...off(-4 - t / 40) });
    if (t === 45) { S.members.get('kai').status = 'at_risk'; showAlert('KAI LEFT BEHIND · 0.4 mi', 'warn'); say('Kai left behind'); } if (t === 70) { hideAlert(); S.members.get('kai').status = 'synced'; }
  }

  /* ---------- launch: roll call → READY → slide to start → 10 s countdown (real rides and simulation) ---------- */
  function freshLaunch() { return { leaderReady: false, ready: new Set(), checked: new Set(), cdAt: null, sliding: false, allChecked: false, cued: false }; }
  S.launch = freshLaunch();
  const amHost = () => !!S.ride && isMainLead(S.user?.id);   // the creator or a co-leader: either can get the ride rolling
  const preLive = () => !!S.ride && S.ride.status !== 'live' && S.ride.status !== 'ended' && S.ride.status !== 'cancelled';
  const riderList = () => [...S.members.values()].filter((m) => m.status !== 'left' && m.role !== 'spectator');
  const firstName = (m) => (m?.profile?.display_name || 'Rider').split(' ')[0];
  const posOf = (id) => (id === S.user?.id ? S.me : S.positions.get(id));
  const checkInR = () => (S.ride?.checkin_radius_ft || 300) / 3.28084;
  function rollRef() { if (S.ride?.meeting_lat != null) return { lat: S.ride.meeting_lat, lng: S.ride.meeting_lng }; return posOf(S.ride?.host_id) || null; }
  function isCheckedIn(id) { const p = posOf(id), ref = rollRef(); if (!p) return false; if (!ref) return true; return Geo.distanceMeters(p.lat, p.lng, ref.lat, ref.lng) <= checkInR(); }
  function riderColor(m, p, lead) {
    if (preLive()) return S.launch.checked.has(m.user_id) ? '#b6d64a' : '#8a8f9c';
    const lp = posOf(lead), R = (S.ride.radius_ft || 200) / 3.28084;
    if (p && lp && Geo.distanceMeters(p.lat, p.lng, lp.lat, lp.lng) > R) return '#ffb020';
    return S.groups.get(m.subgroup_id)?.color || ROLE_COLORS[m.role] || '#2aa7ff';
  }
  function launchTick() {
    const L = S.launch, box = $('#launch'); if (!S.ride || S.solo) { box.hidden = true; return; }
    if (L.cdAt || (window.Waves && Waves.holding())) return;
    if (!preLive()) return formationPill();
    const riders = riderList(); let n = 0;
    for (const m of riders) {
      const c = isCheckedIn(m.user_id); if (c) n++;
      if (c && !L.checked.has(m.user_id)) { L.checked.add(m.user_id); if (m.user_id !== S.user?.id) { toast('✓ ' + firstName(m) + ' checked in', 2200); fx('tap'); } }
    }
    const ref = rollRef(); if (!S.overlay && ref && OV.ring) S.map?.setCircles?.([{ lat: ref.lat, lng: ref.lng, r: checkInR(), color: '#2f8cff' }]);
    if (L.sliding) return;
    const all = riders.length > 0 && n === riders.length, host = amHost(), others = riders.filter((m) => m.user_id !== S.user?.id).length;
    let h = `<div class="ln-head"><b>ROLL CALL</b><span>${n}/${riders.length} CHECKED IN</span></div><div class="ln-bar"><i style="width:${riders.length ? Math.round(n / riders.length * 100) : 0}%"></i></div>`;
    if (host) {
      if (!L.leaderReady) h += `<button class="ln-btn${all ? ' go' : ''}" id="ln-ready" type="button">${all ? 'READY' : 'WAITING FOR RIDERS…'}</button>${all ? '' : '<button class="ln-link" id="ln-force" type="button">Ready anyway</button>'}`;
      else h += `<div class="ln-slide" id="ln-slide"><span>SLIDE TO START RIDE</span><b id="ln-knob">›››</b></div><small class="ln-sub">${Math.min(L.ready.size, others)}/${others} riders ready</small>`;
    } else {
      const me = L.ready.has(S.user?.id), can = L.leaderReady && !me;
      h += `<div class="ln-row"><button class="ln-btn alt" id="ln-rc" type="button">ROLL CALL</button><button class="ln-btn${can ? ' go' : ''}" id="ln-ready" type="button"${can ? '' : ' disabled'}>${me ? 'READY ✓' : 'READY'}</button></div><small class="ln-sub">${me ? 'Waiting for the leader to start the ride' : L.leaderReady ? 'The leader is ready. Tap READY.' : 'Waiting for the leader to call READY'}</small>`;
    }
    if (window.Waves) h += Waves.lobbyHtml();   // waves: which group I am in, and how full each one is
    box.classList.remove('live');
    if (box.dataset.h !== h) { box.dataset.h = h; box.innerHTML = h; bindLaunch(); }
    box.hidden = false;
  }
  function bindLaunch() {
    const r = $('#ln-ready'), f = $('#ln-force'), rc = $('#ln-rc'), sl = $('#ln-slide');
    if (rc) rc.onclick = () => { setOverlay(!S.overlay); fx('tap'); };
    if (f) f.onclick = () => { if (confirm('Not everyone has checked in. Ready anyway?')) leaderReady(); };
    if (r) r.onclick = () => (amHost() ? leaderReady() : riderReady());
    if (sl) bindSlider(sl);
  }
  function leaderReady() { S.launch.leaderReady = true; fx('tap'); say('Ready. Slide to start the ride.'); if (!S.demo) event('ride_ready'); launchTick(); }
  function riderReady() { S.launch.ready.add(S.user.id); fx('tap'); if (!S.demo) event('rider_ready'); launchTick(); }
  function bindSlider(el) {
    const k = el.querySelector('#ln-knob'); let x0 = null, dx = 0; const max = () => Math.max(1, el.clientWidth - k.offsetWidth - 8);
    k.addEventListener('pointerdown', (e) => { x0 = e.clientX - dx; S.launch.sliding = true; k.style.transition = ''; try { k.setPointerCapture(e.pointerId); } catch (_) {} });
    k.addEventListener('pointermove', (e) => { if (x0 == null) return; dx = Math.max(0, Math.min(max(), e.clientX - x0)); k.style.transform = `translateX(${dx}px)`; el.style.setProperty('--p', (dx / max()).toFixed(3)); });
    const up = () => { if (x0 == null) return; x0 = null; S.launch.sliding = false;
      if (dx >= max() * 0.9) { k.style.transform = `translateX(${max()}px)`; startCountdown(); }
      else { k.style.transition = 'transform .25s'; k.style.transform = ''; el.style.setProperty('--p', 0); }
      dx = 0; };
    k.addEventListener('pointerup', up); k.addEventListener('pointercancel', up);
  }
  function startCountdown() { const at = Date.now() + 10400, plan = window.Waves && !S.demo && !S.sim ? Waves.plan() : null; if (!S.demo) event('countdown', plan ? { at, waves: plan } : { at }); rollOut(at, plan); }
  // staggered roll-out (js/waves.js): wave 1 counts down now, a later wave holds until its turn
  function rollOut(at, plan) { if (window.Waves && plan && plan.order) Waves.rollOut(at, plan, runCountdown); else runCountdown(at); }
  function runCountdown(at) {
    const L = S.launch; if (L.cdAt === at) return; L.cdAt = at;
    if ($('.screen.active')?.dataset.screen !== 'ride') startRideUI();
    $('#launch').hidden = true; const cd = $('#cd'); cd.hidden = false; cd.classList.remove('go'); let last = null;
    clearInterval(L.cdTimer); L.cdTimer = setInterval(() => {
      const s = Math.ceil((at - Date.now()) / 1000);
      if (s !== last) { last = s;
        if (s > 0) { $('#cd-n').textContent = Math.min(10, s); $('#cd-sub').textContent = s > 3 ? 'ROLL OUT IN' : 'GET READY'; cd.classList.remove('tick'); void cd.offsetWidth; cd.classList.add('tick'); if (s <= 5 || s === 10) say(String(s), { ttl: 950 });   /* a number said late is wrong: it is dropped instead, so it never holds up RIDE STARTED */ fx('tap'); try { navigator.vibrate?.(40); } catch (_) {} }
        else { $('#cd-n').textContent = 'GO'; $('#cd-sub').textContent = 'STAY IN FORMATION'; cd.classList.add('go'); say('Go', { ttl: 2500 }); fx('start'); try { navigator.vibrate?.([120, 60, 120]); } catch (_) {} } }
      if (Date.now() > at + 1400) { clearInterval(L.cdTimer); cd.hidden = true; cd.classList.remove('go'); L.cdAt = null; goLive(); }
    }, 100);
  }
  // ride rolling: "ride started", then the group radius the riders have to keep
  function rideStartedCue() { if (S.launch.cued) return; S.launch.cued = true; setTimeout(tripCard, 2200); cue('ride_started', 'Ride started'); const ft = S.ride?.radius_ft || 200; cue(window.Piper ? Piper.keyFt('group_radius', ft) : null, 'Group radius ' + ft + ' feet'); }
  async function goLive() {   // no second ride-started call when realtime already made the ride live (rideStartedCue ran there)
    const was = S.ride.status; S.launch.allChecked = S.launch.checked.size >= riderList().length;
    S.ride.status = 'live'; S.startedAt = Date.now(); rideStartedCue(); S.trip = 0; S.top = 0; S.speedSum = 0; S.speedN = 0; S.track = []; S.elev = null; S.form = { n: 0, ok: 0 };
    try { S.map?.clearTrail?.(); } catch (_) {}
    if (S.sim) { S.sim.phase = 'ride'; S.sim.t = 0; }
    if (S.sim) simNav(); if (!amHost() && S.map) { S.camFree = false; S.ovFocus = null; setFollowUI(true); toast('Follow mode · stay inside the leader’s radius', 3500); }
    if (amHost() && !S.demo && was !== 'live') await sb.from('rides').update({ status: 'live', started_at: new Date().toISOString() }).eq('id', S.ride.id);
    launchTick();
  }
  // during the ride: who is inside the leader's radius, and the follower's own gap
  function formationPill() {
    const box = $('#launch'), lead = leaderId(), lp = posOf(lead), R = (S.ride.radius_ft || 200) / 3.28084;
    if (!S.overlay && lp && OV.ring) S.map?.setCircles?.([{ lat: lp.lat, lng: lp.lng, r: R, color: '#b6d64a' }]);
    const riders = riderList().filter((m) => m.user_id !== lead); let inN = 0;
    for (const m of riders) { const p = posOf(m.user_id); if (p && lp && Geo.distanceMeters(p.lat, p.lng, lp.lat, lp.lng) <= R) inN++; }
    S.form = S.form || { n: 0, ok: 0 }; const moving = (S.me?.speed || 0) > 1;
    let h;
    if (lead === S.user?.id) { if (moving && riders.length) { S.form.n += riders.length; S.form.ok += inN; } h = `<div class="ln-pill ${inN === riders.length ? 'ok' : 'warn'}"><b>FORMATION</b><span>${inN}/${riders.length} IN RADIUS</span></div>`; }
    else { const d = S.me && lp ? Geo.distanceMeters(S.me.lat, S.me.lng, lp.lat, lp.lng) : null, ok = d != null && d <= R; if (moving) { S.form.n++; if (ok) S.form.ok++; } h = `<div class="ln-pill ${ok ? 'ok' : 'warn'}"><b>${ok ? 'IN FORMATION' : 'CLOSE THE GAP'}</b><span>LEAD ${fmtDist(d)} · ${inN}/${riders.length} IN</span></div>`; }
    box.classList.add('live'); box.hidden = true;
  }
  function elevStep(a) { if (a == null || isNaN(a)) return; const E = S.elev || (S.elev = { gain: 0, ref: a }); if (a - E.ref > 3) { E.gain += a - E.ref; E.ref = a; } else if (E.ref - a > 3) E.ref = a; }

  /* ---------- simulation: 10 riders, roll call, ride in formation, pit stops, finish ---------- */
  const SIM_NAMES = ['Marcus', 'Dee', 'Tony', 'Kai', 'Rosa', 'Jett', 'Nina', 'Ace', 'Lena', 'Rico', 'Sky'];
  const offM = (lat, lng, n, e) => [lat + n / 110540, lng + e / (111320 * Math.cos(lat * Math.PI / 180))];
  function simPath(meet, stops, end) {
    let pts = [meet, ...stops, end].filter(Boolean), stopIdx = stops.map((_, i) => i + 1), gen = false;
    if (pts.length < 2 || (pts.length === 2 && Geo.distanceMeters(pts[0][0], pts[0][1], pts[1][0], pts[1][1]) < 300)) { // no route set: an 8 km loop with a pit stop
      pts = [meet, offM(meet[0], meet[1], 2600, 1800), offM(meet[0], meet[1], 1200, 4200), offM(meet[0], meet[1], -300, 2200), offM(meet[0], meet[1], 60, 60)]; stopIdx = [2]; gen = true;
    }
    const out = [], wp = [0];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], d = Geo.distanceMeters(a[0], a[1], b[0], b[1]), n = Math.max(10, Math.round(d / 35)), px = -(b[1] - a[1]), py = b[0] - a[0];
      for (let k = i === 1 ? 0 : 1; k <= n; k++) { const f = k / n, w = 0.07 * Math.sin(f * Math.PI * 3) * Math.sin(f * Math.PI); out.push([a[0] + (b[0] - a[0]) * f + w * px, a[1] + (b[1] - a[1]) * f + w * py]); }
      wp.push(out.length - 1);
    }
    const cum = [0]; for (let i = 1; i < out.length; i++) cum.push(cum[i - 1] + Geo.distanceMeters(out[i - 1][0], out[i - 1][1], out[i][0], out[i][1]));
    return { pts: out, cum, wp, stopS: stopIdx.map((i) => cum[wp[i]]), gen };
  }
  function pointAt(P, s) {
    const c = P.cum; let lo = 0, hi = c.length - 1; s = Math.max(0, Math.min(s, c[hi]));
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] <= s) lo = m; else hi = m; }
    const f = c[hi] > c[lo] ? (s - c[lo]) / (c[hi] - c[lo]) : 0, a = P.pts[lo], b = P.pts[hi];
    return { lat: a[0] + (b[0] - a[0]) * f, lng: a[1] + (b[1] - a[1]) * f, h: Geo.bearing(a[0], a[1], b[0], b[1]) };
  }
  const sideOff = (q, m) => { const r = (q.h + 90) * Math.PI / 180, o = offM(q.lat, q.lng, m * Math.cos(r), m * Math.sin(r)); return { lat: o[0], lng: o[1], h: q.h }; };
  const setSimPos = (id, q, v) => S.positions.set(id, { user_id: id, lat: q.lat, lng: q.lng, speed: v, heading: q.h });
  const simAlt = (s) => 150 + 60 * Math.sin(s / 1800) + 22 * Math.sin(s / 530);
  function simFromWizard() {
    const role = $('#cr-sim-role .on')?.dataset.r || 'leader';
    const stops = crStops.filter((s) => s.lat != null).map((s) => ({ label: (s.label || s.name || 'Pit stop').trim(), lat: s.lat, lng: s.lng }));
    simStart({ name: $('#cr-name').value.trim() || 'Group Ride', meet: meetCoords, meetLabel: $('#cr-meet').value.trim(), stops, end: endCoords, endLabel: $('#cr-end').value.trim(), role, radius_ft: +$('#cr-radius').value, checkin_radius_ft: +$('#cr-cradius').value });
  }
  async function simStart(o) {
    let meet = o.meet || (S.me ? [S.me.lat, S.me.lng] : null);
    if (!meet) meet = await new Promise((res) => { const fb = () => res([32.7157, -117.1611]); if (!navigator.geolocation) return fb(); navigator.geolocation.getCurrentPosition((p) => res([p.coords.latitude, p.coords.longitude]), fb, { timeout: 5000, maximumAge: 120000 }); });
    if (S.ride) leaveRide();
    const P = simPath(meet, o.stops.map((s) => [s.lat, s.lng]), o.end || null);
    if (!S.user) S.user = { id: 'me' };
    const me = S.user.id, leader = o.role === 'leader', leadId = leader ? me : 'sim-0';
    S.demo = true; S.solo = false;
    S.sim = { opts: o, role: o.role, P, s: 0, t: 0, mult: 1, phase: 'rollcall', pitUntil: 0, pitDone: new Set(), pits: 0, riders: [], mySlot: leader ? 0 : 3,
      stops: P.stopS.map((s, i) => ({ s, label: P.gen ? 'Gas & snacks' : o.stops[i]?.label || 'Pit stop' })), endLabel: o.endLabel || (o.end ? 'Final stop' : 'Back at the meet') };
    S.ride = { id: 'sim', name: o.name, code: 'SIM', spectator_code: 'SIM000', host_id: leadId, status: 'scheduled', radius_ft: o.radius_ft || 200, checkin_radius_ft: o.checkin_radius_ft || 300,
      meeting_lat: meet[0], meeting_lng: meet[1], meeting_label: o.meetLabel || 'MEET', route_stops: o.stops, end_label: o.endLabel || null, end_lat: o.end?.[0] ?? null, end_lng: o.end?.[1] ?? null,
      route_geojson: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: P.pts.map((p) => [p[1], p[0]]) } } };
    S.members.clear(); S.positions.clear(); S.groups.clear(); S.launch = freshLaunch(); S.startedAt = null;
    S.members.set(me, { user_id: me, role: leader ? 'host' : 'rider', status: 'synced', profile: { display_name: S.profile?.display_name || 'You', avatar: S.profile?.avatar ?? null } });
    const n = leader ? 10 : 11, cr = checkInR();
    for (let i = 0; i < n; i++) {
      const id = 'sim-' + i, isLead = id === leadId, eta = 3 + Math.random() * 27, sp = 6 + Math.random() * 5, brg = Math.random() * 360, d = isLead ? 0 : cr + eta * sp;
      const q = offM(meet[0], meet[1], d * Math.cos(brg * Math.PI / 180), d * Math.sin(brg * Math.PI / 180));
      S.members.set(id, { user_id: id, role: isLead ? 'host' : i === n - 1 ? 'sweep' : 'rider', status: 'synced', profile: { display_name: SIM_NAMES[i % SIM_NAMES.length], avatar: i % 12 } });
      S.positions.set(id, { user_id: id, lat: q[0], lng: q[1], speed: isLead ? 0 : sp, heading: (brg + 180) % 360 });
      S.sim.riders.push({ id, sp, slot: 0 });
    }
    let k = 0; for (const r of S.sim.riders) { if (r.id === leadId) continue; k++; if (!leader && k === S.sim.mySlot) k++; r.slot = k; }
    S.me = { lat: meet[0] + 0.00004, lng: meet[1] + 0.00004, speed: 0, heading: 0, alt: simAlt(0), t: Date.now() };
    $('#led-gps').classList.add('on'); $('#led-sync').classList.add('blue'); $('#sim-bar').hidden = false; $('#sim-speed').textContent = '×1';
    S.feed = []; await startRideUI();
    say('Simulation started. Riders are on the way.'); toast('SIMULATION · riders are 3 to 30 seconds out', 3500);
  }
  function simStep() {
    const Z = S.sim; if (!Z || !S.ride) return; const dt = Z.mult; Z.t += dt;
    const lead = S.ride.host_id, meet = [S.ride.meeting_lat, S.ride.meeting_lng];
    if (Z.phase === 'rollcall') {
      for (const r of Z.riders) {
        const p = S.positions.get(r.id); if (r.id === lead) { p.speed = 0; continue; }
        const stopAt = 6 + (r.slot % 5) * 7, d = Geo.distanceMeters(p.lat, p.lng, meet[0], meet[1]);
        if (d > stopAt) { const step = Math.min(d - stopAt, r.sp * dt), b = Geo.bearing(p.lat, p.lng, meet[0], meet[1]), q = offM(p.lat, p.lng, step * Math.cos(b * Math.PI / 180), step * Math.sin(b * Math.PI / 180)); Object.assign(p, { lat: q[0], lng: q[1], speed: r.sp, heading: b }); }
        else p.speed = 0;
      }
      const all = S.launch.checked.size >= riderList().length;
      if (lead !== S.user.id && all && !S.launch.leaderReady && Z.readyAt == null) Z.readyAt = Z.t + 3;
      if (Z.readyAt != null && Z.t >= Z.readyAt && !S.launch.leaderReady) { Z.readyAt = null; S.launch.leaderReady = true; say('Leader is ready'); toast(firstName(S.members.get(lead)) + ' is ready. Tap READY', 3500); }
      if (S.launch.leaderReady) for (const r of Z.riders) if (r.id !== lead && !S.launch.ready.has(r.id) && Math.random() < 0.45) S.launch.ready.add(r.id);
      if (lead !== S.user.id && S.launch.ready.has(S.user.id) && !Z.cdQueued) { Z.cdQueued = true; setTimeout(() => { if (S.sim === Z && !S.launch.cdAt) { toast(firstName(S.members.get(lead)) + ' started the ride', 2500); startCountdown(); } }, 2500); }
    } else if (Z.phase === 'ride') simRide(dt);
    simChatter(Z);
    S.me.t = Date.now(); S.map && S.map.setPosition(S.me.lat, S.me.lng, S.me.heading); navUpdate(); hudTape();
  }
  function simRide(dt) {
    const Z = S.sim, P = Z.P, lead = S.ride.host_id, total = P.cum[P.cum.length - 1], R = (S.ride.radius_ft || 200) / 3.28084;
    let v = 0;
    if (Z.pitUntil > Z.t) v = 0;
    else {
      if (Z.pitIdx != null) { Z.pitIdx = null; hideAlert(); toast('Rolling again'); cue('ride_resumed', 'Rolling again'); }
      const i = Z.stops.findIndex((x, j) => !Z.pitDone.has(j) && Z.s >= x.s - 2);
      if (i >= 0) { Z.pitDone.add(i); Z.pitIdx = i; Z.pitUntil = Z.t + 30; Z.pits++; showAlert('PIT STOP · ' + Z.stops[i].label.toUpperCase(), 'warn'); cue('ride_paused', 'Pit stop. ' + Z.stops[i].label); }
      else { v = 14 + 6 * Math.sin(Z.t / 23) + 3 * Math.sin(Z.t / 7); const next = Math.min(total, ...Z.stops.filter((x, j) => !Z.pitDone.has(j)).map((x) => x.s)), ahead = next - Z.s; if (ahead < 150) v = Math.max(3, v * ahead / 150); }
    }
    Z.s = Math.min(total, Z.s + v * dt);
    const L = pointAt(P, Z.s); setSimPos(lead, L, v);
    // one rider drifts back for a while so the formation warnings get exercised
    const strag = Z.riders.find((r) => r.slot === 7), lagT = Z.t - (Z.lagStart ?? (Z.lagStart = 70));
    const sp8 = Math.min(8, Math.max(3.5, (R * 0.85 - 6) / Math.max(1, Z.riders.length))); Z.sp8 = sp8;
    const lagFor = (r) => (r === strag && lagT > 0 ? (lagT < 40 ? lagT * 2.5 : Math.max(0, 100 - (lagT - 40) * 3)) : 0);
    for (const r of Z.riders) {
      if (r.id === lead) continue;
      const gap = 6 + r.slot * sp8 + lagFor(r); setSimPos(r.id, sideOff(pointAt(P, Z.s - gap), r.slot % 2 ? 1.8 : -1.8), v);
    }
    if (strag) { const out = 6 + strag.slot * sp8 + lagFor(strag) > R; if (out && !Z.stragOut) { Z.stragOut = true; const nm = firstName(S.members.get(strag.id)); if (lead === S.user.id) { showAlert(nm.toUpperCase() + ' OUTSIDE YOUR RADIUS', 'warn'); say(nm + ' is falling behind'); } } if (!out && Z.stragOut) { Z.stragOut = false; if (Z.pitIdx == null) hideAlert(); } }
    const mine = lead === S.user.id ? L : sideOff(pointAt(P, Z.s - (6 + Z.mySlot * sp8)), Z.mySlot % 2 ? 1.8 : -1.8);
    const prev = S.me, d = prev ? Geo.distanceMeters(prev.lat, prev.lng, mine.lat, mine.lng) : 0, alt = simAlt(Z.s);
    S.trip += d; S.top = Math.max(S.top, v); if (v > 0.5) { S.speedSum += v; S.speedN++; } elevStep(alt);
    S.me = { lat: mine.lat, lng: mine.lng, speed: v, heading: mine.h, alt, t: Date.now() }; S.track.push([mine.lng, mine.lat, Date.now()]);
    if (Z.s >= total - 0.5 && Z.phase === 'ride') { Z.phase = 'done'; hideAlert(); showAlert('FINAL STOP · ' + Z.endLabel.toUpperCase(), 'ok'); say('Everyone made it.'); setTimeout(() => { if (S.sim === Z) { S.ride.status = 'ended'; showEnd(); } }, 3000); }
  }
  $$('[data-sim]').forEach((b) => (b.onclick = (e) => {
    e.stopPropagation(); const Z = S.sim; if (!Z) return; const k = b.dataset.sim; fx('tap');
    if (k === 'exit') { if (!confirm('Exit the simulation?')) return; leaveRide(); go('home'); return; }
    if (k === 'speed') { Z.mult = Z.mult === 1 ? 5 : Z.mult === 5 ? 20 : 1; b.textContent = '×' + Z.mult; return; }
    if (k === 'rollcall') { simStart(Z.opts); return; }
    if (k === 'ride') {
      if (Z.phase !== 'rollcall') return toast('The ride is already rolling');
      const meet = [S.ride.meeting_lat, S.ride.meeting_lng];
      for (const r of Z.riders) { const p = S.positions.get(r.id); const q = offM(meet[0], meet[1], (r.slot % 4) * 5 - 8, (r.slot % 3) * 5 - 5); Object.assign(p, { lat: q[0], lng: q[1], speed: 0 }); S.launch.ready.add(r.id); }
      S.launch.leaderReady = true; S.launch.ready.add(S.user.id); launchTick(); startCountdown(); return;
    }
    if (Z.phase === 'rollcall' || S.launch.cdAt) return toast('Start the ride first (tap RIDE)');
    if (k === 'pit') { const j = Z.stops.findIndex((x, i) => !Z.pitDone.has(i)); if (j < 0) return toast('No pit stops left on this route'); Z.s = Math.max(Z.s, Z.stops[j].s - 160); Z.pitUntil = 0; toast('Heading into the pit stop'); return; }
    if (k === 'end') { Z.stops.forEach((_, i) => Z.pitDone.add(i)); Z.pitUntil = 0; Z.pitIdx = null; hideAlert(); Z.lagStart = -1e9; const total = Z.P.cum[Z.P.cum.length - 1]; Z.s = Math.max(Z.s, total - 260); toast('Rolling into the final stop'); }
  }));

  /* ---------- ride summary: stats, badges, rider points, save & share ---------- */
  const fmtElev = (m) => (S.units === 'kmh' ? Math.round(m) + ' m' : Math.round(m * 3.28084).toLocaleString() + ' ft');
  const fmtDur = (s) => Math.floor(s / 3600) + 'h ' + String(Math.floor((s % 3600) / 60)).padStart(2, '0') + 'm';
  function rideStats() {
    const secs = S.sim ? S.sim.t : S.startedAt ? (Date.now() - S.startedAt) / 1000 : 0;
    return { name: S.ride?.name || 'Group ride', meters: S.trip, secs, avg: S.speedN ? S.speedSum / S.speedN : 0, top: S.top, gain: S.elev?.gain || 0,
      score: S.form?.n ? Math.round(S.form.ok / S.form.n * 100) : 100, riders: riderList().length, lead: leaderId() === S.user?.id, pits: S.sim ? S.sim.pits : 0,
      allChecked: !!S.launch?.allChecked, sim: !!S.sim, at: Date.now(), track: (S.track || []).map((p) => [p[0], p[1]]) };
  }
  function awardRide(st) {
    const hist = lsJSON('rideHistory', []), mi = Geo.metersToMiles(st.meters), prevMax = hist.reduce((a, h) => Math.max(a, h.meters || 0), 0), b = [];
    if (!hist.length) b.push(['🏁', 'First Ride', 'Completed your first group ride']);
    else if (st.meters > prevMax) b.push(['📏', 'Longest Ride', 'Your longest ride yet']);
    if (st.score >= 90) b.push(['🛡️', 'Tight Formation', 'Formation score ' + st.score]);
    if (st.lead) b.push(['⭐', 'Pack Leader', 'Led the group']);
    if (st.allChecked) b.push(['✅', 'Full Roll Call', 'Everyone checked in']);
    if (st.pits) b.push(['⛽', 'Pit Stop Pro', st.pits + ' pit stop' + (st.pits > 1 ? 's' : '')]);
    if (st.riders >= 10) b.push(['👥', 'Big Pack', st.riders + ' riders']);
    if (st.gain >= 300) b.push(['⛰️', 'Climber', fmtElev(st.gain) + ' climbed']);
    if (st.secs >= 3600) b.push(['⏱️', 'Road Warrior', 'An hour in the saddle']);
    if (mi >= 100) b.push(['💯', 'Century', '100+ miles']); else if (mi >= 50) b.push(['🛣️', '50 Mile Club', '50+ miles']);
    const pts = Math.round(mi * 10) + b.length * 50 + st.score + (st.lead ? 25 : 0);
    let total = +localStorage.getItem('riderPoints') || 0;
    if (!st.sim) { total += pts; localStorage.setItem('riderPoints', total); hist.push({ at: st.at, meters: st.meters, score: st.score, name: st.name }); localStorage.setItem('rideHistory', JSON.stringify(hist.slice(-200))); }
    return { badges: b, pts, total };
  }
  function renderRideSummary(st, aw) {
    S.lastRide = { st, aw };
    $('#en-title').textContent = st.sim ? 'SIMULATION COMPLETE' : 'RIDE COMPLETE';
    $('#en-dist').textContent = fmtDist(st.meters); $('#en-time').textContent = fmtDur(st.secs); $('#en-top').textContent = fmtSpeed(st.top) + ' ' + unit();
    $('#en-avg').textContent = fmtSpeed(st.avg) + ' ' + unit(); $('#en-row-avg').hidden = false; $('#en-riders').textContent = st.riders;
    const sc = st.score >= 90 ? 'ok' : st.score >= 70 ? 'mid' : 'low';
    $('#en-extra').innerHTML = `<div class="en-grid"><div><small>ELEVATION</small><b>${fmtElev(st.gain)}</b></div><div><small>AVG SPEED</small><b>${fmtSpeed(st.avg)} ${unit()}</b></div><div class="en-score ${sc}"><small>FORMATION SAFETY</small><b>${st.score}</b></div></div>
      <div class="en-pts"><b>+${aw.pts.toLocaleString()}</b><span>RIDER POINTS</span><small>${st.sim ? 'Simulation · not added to your total' : 'Total ' + aw.total.toLocaleString()}</small></div>
      <div class="en-badges">${aw.badges.length ? aw.badges.map((x) => `<div class="en-badge"><i>${x[0]}</i><b>${esc(x[1])}</b><small>${esc(x[2])}</small></div>`).join('') : '<div class="dim">Ride again to start earning badges</div>'}</div>`;
    $('#en-extra').hidden = false; $('#en-acts').hidden = false;
    const wrap = $('#en-mapwrap'); wrap.hidden = !(st.track.length > 1);
    if (S.endMap) { try { S.endMap.remove(); } catch (_) {} S.endMap = null; }
    if (st.track.length > 1) OfflineMap.create('en-map', { center: st.track[Math.floor(st.track.length / 2)], zoom: 12, onlineFallbackUrl: localStorage.getItem('pmtiles') || null })
      .then((m) => { S.endMap = m; m.setRoute({ type: 'Feature', geometry: { type: 'LineString', coordinates: st.track } }); m.fitRoute(); }).catch(() => (wrap.hidden = true));
  }
  // a shareable summary card (route, stats, badges, points)
  function summaryCard(st, aw) {
    const W = 1080, H = 1350, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
    const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#0e1118'); bg.addColorStop(1, '#05070b'); g.fillStyle = bg; g.fillRect(0, 0, W, H);
    g.fillStyle = '#ef6a1c'; g.font = '800 34px "Exo 2",Arial'; g.fillText('RIDANZA · ' + (st.sim ? 'SIMULATED RIDE' : 'GROUP RIDE'), 70, 100);
    g.fillStyle = '#fff'; g.font = '800 72px "Exo 2",Arial'; g.fillText(st.name.slice(0, 22), 70, 185);
    g.fillStyle = '#9aa3b5'; g.font = '600 34px "Exo 2",Arial'; g.fillText(new Date(st.at).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) + ' · ' + st.riders + ' riders', 70, 238);
    // route
    const bx = 70, by = 280, bw = W - 140, bh = 430; g.fillStyle = '#121620'; g.beginPath(); g.roundRect ? g.roundRect(bx, by, bw, bh, 36) : g.rect(bx, by, bw, bh); g.fill();
    if (st.track.length > 1) {
      const cl = Math.cos(st.track[0][1] * Math.PI / 180), xs = st.track.map((p) => p[0] * cl), ys = st.track.map((p) => -p[1]);
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), sc = Math.min((bw - 120) / Math.max(x1 - x0, 1e-6), (bh - 120) / Math.max(y1 - y0, 1e-6));
      const ox = bx + (bw - (x1 - x0) * sc) / 2, oy = by + (bh - (y1 - y0) * sc) / 2, P = xs.map((x, i) => [ox + (x - x0) * sc, oy + (ys[i] - y0) * sc]);
      g.lineCap = g.lineJoin = 'round'; g.strokeStyle = 'rgba(255,122,30,.35)'; g.lineWidth = 26; g.beginPath(); P.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.stroke();
      g.strokeStyle = '#ff8a2a'; g.lineWidth = 9; g.stroke();
      g.fillStyle = '#b6d64a'; g.beginPath(); g.arc(P[0][0], P[0][1], 16, 0, 7); g.fill(); g.fillStyle = '#e5322d'; g.beginPath(); g.arc(P[P.length - 1][0], P[P.length - 1][1], 16, 0, 7); g.fill();
    }
    // stats
    const cells = [['DISTANCE', fmtDist(st.meters)], ['TIME', fmtDur(st.secs)], ['AVG SPEED', fmtSpeed(st.avg) + ' ' + unit()], ['ELEVATION', fmtElev(st.gain)], ['TOP SPEED', fmtSpeed(st.top) + ' ' + unit()], ['FORMATION', st.score + ' / 100']];
    cells.forEach(([k, v], i) => { const x = 70 + (i % 3) * 320, y = 790 + Math.floor(i / 3) * 140; g.fillStyle = '#9aa3b5'; g.font = '700 28px "Exo 2",Arial'; g.fillText(k, x, y); g.fillStyle = '#fff'; g.font = '800 52px "Exo 2",Arial'; g.fillText(v, x, y + 58); });
    g.fillStyle = '#ef6a1c'; g.font = '800 60px "Exo 2",Arial'; g.fillText('+' + aw.pts.toLocaleString() + ' RIDER POINTS', 70, 1110);
    g.font = '600 40px "Exo 2",Arial'; g.fillStyle = '#fff'; let x = 70; aw.badges.slice(0, 5).forEach((b) => { const t = b[0] + ' ' + b[1]; const w = g.measureText(t).width + 40; if (x + w > W - 60) return; g.fillStyle = 'rgba(255,255,255,.08)'; g.beginPath(); g.roundRect ? g.roundRect(x, 1150, w, 70, 35) : g.rect(x, 1150, w, 70); g.fill(); g.fillStyle = '#fff'; g.fillText(t, x + 20, 1200); x += w + 16; });
    g.fillStyle = '#5c6478'; g.font = '600 30px "Exo 2",Arial'; g.fillText('ridanza-r1.vercel.app · meet up, follow the leader, nobody left behind', 70, 1300);
    return new Promise((res) => c.toBlob(res, 'image/jpeg', 0.9));
  }
  const cardText = (st, aw) => `${st.name}: ${fmtDist(st.meters)} in ${fmtDur(st.secs)}, avg ${fmtSpeed(st.avg)} ${unit()}, ${fmtElev(st.gain)} climbed, formation ${st.score}/100. +${aw.pts} rider points${aw.badges.length ? ' · ' + aw.badges.map((b) => b[1]).join(', ') : ''}. #Ridanza`;
  $('#en-save').onclick = async () => {
    const R = S.lastRide; if (!R) return; fx('tap');
    const saved = lsJSON('savedRides', []); saved.unshift({ ...R.st, track: R.st.track.filter((_, i) => i % 3 === 0), pts: R.aw.pts, badges: R.aw.badges.map((b) => b[1]) }); localStorage.setItem('savedRides', JSON.stringify(saved.slice(0, 50)));
    const blob = await summaryCard(R.st, R.aw); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'viciniti-ride.jpg'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast('Ride summary saved');
  };
  $('#en-share').onclick = async () => {
    const R = S.lastRide; if (!R) return; fx('tap'); const text = cardText(R.st, R.aw);
    try {
      const blob = await summaryCard(R.st, R.aw), file = new File([blob], 'viciniti-ride.jpg', { type: 'image/jpeg' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) return await navigator.share({ files: [file], text, title: R.st.name });
      if (navigator.share) return await navigator.share({ text, title: R.st.name, url: 'https://ridanza-r1.vercel.app' });
      await navigator.clipboard.writeText(text); toast('Summary copied. Paste it into any app');
    } catch (err) { if (err?.name !== 'AbortError') toast('Could not share: ' + err.message); }
  };

  /* ---------- map camera: 3D follow · bird's eye · radius · radius + turn-by-turn ---------- */
  const CAMS = [['chase', '3D'], ['bird', 'BIRD'], ['radius', 'RADIUS'], ['tbt', 'TURNS']];
  const CAM_NAMES = { chase: '3D follow', bird: 'Bird’s-eye view', radius: 'Radius view', tbt: 'Radius view with turn-by-turn' };
  S.cam = CAMS.some((c) => c[0] === localStorage.getItem('cam')) ? localStorage.getItem('cam') : 'chase';
  const PAD0 = { top: 0, bottom: 0, left: 0, right: 0 };
  const camLabel = () => { const l = (CAMS.find((x) => x[0] === S.cam) || CAMS[0])[1]; $('#vf-3d').textContent = l; $('#mh-3d').textContent = l; };
  function camInit() {
    const m = S.map?.map; if (!m) return;
    S.map.onFollow = null; try { S.map.follow(false); } catch (_) {}
    S.camFree = false; setFollowUI(true); camLabel();
    // any finger on the map frees the camera until FOLLOW is tapped
    const free = (e) => { if (e && e.originalEvent) { S.camFree = true; setFollowUI(false); } };
    ['dragstart', 'rotatestart', 'pitchstart', 'zoomstart'].forEach((ev) => m.on(ev, free));
    // keep the canvas matched to its box so the map never looks stretched
    try { S.ro?.disconnect(); S.ro = new ResizeObserver(() => { try { S.map && S.map.resize(); } catch (_) {} }); S.ro.observe(m.getContainer()); } catch (_) {}
    applyOV(); setTimeout(() => { try { S.map.resize(); } catch (_) {} applyCam(true); }, 300);
  }
  // which way the camera looks in the aerial view: along the route ahead (about 350 m on) when there is one and the rider
  // is slow or stopped; otherwise the way the rider is heading
  function aheadBearing() {
    const hd = S.me.heading || 0; try {
      const c = S.nav && S.nav.rt && S.nav.rt.geometry && S.nav.rt.geometry.coordinates; if (!c || c.length < 2 || (S.me.speed || 0) > 4) return hd;
      let bi = 0, bd = Infinity; for (let i = 0; i < c.length; i++) { const d = Geo.distanceMeters(S.me.lat, S.me.lng, c[i][1], c[i][0]); if (d < bd) { bd = d; bi = i; } }
      if (bd > 150) return hd;
      let j = bi, run = 0; while (j < c.length - 1 && run < 350) { run += Geo.distanceMeters(c[j][1], c[j][0], c[j + 1][1], c[j + 1][0]); j++; }
      if (j === bi) return hd;
      const a = c[bi], b = c[j], y = Math.sin((b[0] - a[0]) * Math.PI / 180) * Math.cos(b[1] * Math.PI / 180), x = Math.cos(a[1] * Math.PI / 180) * Math.sin(b[1] * Math.PI / 180) - Math.sin(a[1] * Math.PI / 180) * Math.cos(b[1] * Math.PI / 180) * Math.cos((b[0] - a[0]) * Math.PI / 180);
      return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
    } catch (_) { return hd; } }
  function applyCam(force) {
    const m = S.map?.map; if (!m || !S.me || S.camFree) return;
    const h = m.getContainer().clientHeight || 400, d = force ? 600 : 950, lin = (x) => x;
    const foc = S.camFocus || S.ovFocus;
    if (foc) { const p = posOf(foc); if (p) m.easeTo({ center: [p.lng, p.lat], zoom: 17, pitch: 0, bearing: 0, padding: PAD0, duration: d, easing: lin }); return; }
    const mode = S.cam;
    // 3D buildings: with a tilted camera, but never in the SIMPLE view, over the satellite photo or in battery saver (those hide them;
    // showing them here on every GPS fix made them flash once a second). Only touched when it changes.
    try { if (m.getLayer('buildings-3d')) { const flat = (window.MapView && MapView.view !== '3d') || (window.Saver && Saver.save) || (window.Layers && Layers.on && Layers.on.sat), want = (mode === 'chase' || mode === 'aerial') && !flat ? 'visible' : 'none'; if ((m.getLayoutProperty('buildings-3d', 'visibility') || 'visible') !== want) m.setLayoutProperty('buildings-3d', 'visibility', want); } } catch (_) {}
    const me = [S.me.lng, S.me.lat], v = S.me.speed || 0;
    // AERIAL: high above and behind, looking far down the road ahead (the route runs up the screen into the distance)
    if (mode === 'aerial') { try { if (m.getMaxPitch() < 78) m.setMaxPitch(78); } catch (_) {} m.easeTo({ center: me, bearing: aheadBearing(), pitch: 74, zoom: v > 25 ? 15.3 : 15.9, padding: { top: Math.round(h * 0.6), bottom: 0, left: 0, right: 0 }, duration: d, easing: lin }); return; }
    if (mode === 'chase') m.easeTo({ center: me, bearing: S.me.heading || 0, pitch: 60, zoom: v > 25 ? 15.6 : v > 12 ? 16.3 : 17, padding: { top: Math.round(h * 0.42), bottom: 0, left: 0, right: 0 }, duration: d, easing: lin });
    else if (mode === 'bird') m.easeTo({ center: me, bearing: 0, pitch: 0, zoom: v > 25 ? 14.5 : 15.6, padding: PAD0, duration: d, easing: lin });
    else {
      // frame the leader's radius and everyone near it
      const lp = posOf(leaderId()) || S.me, R = (S.ride?.radius_ft || 200) / 3.28084, pts = [[lp.lng, lp.lat], me];
      for (const p of S.positions.values()) if (p && Geo.distanceMeters(p.lat, p.lng, lp.lat, lp.lng) < R * 4) pts.push([p.lng, p.lat]);
      const a = offM(lp.lat, lp.lng, R, R), b = offM(lp.lat, lp.lng, -R, -R); pts.push([a[1], a[0]], [b[1], b[0]]);
      const bb = pts.reduce((q, p) => [Math.min(q[0], p[0]), Math.min(q[1], p[1]), Math.max(q[2], p[0]), Math.max(q[3], p[1])], [180, 90, -180, -90]);
      const cam = m.cameraForBounds([[bb[0], bb[1]], [bb[2], bb[3]]], { padding: { top: mode === 'tbt' ? 110 : 40, bottom: 30, left: 30, right: 30 }, bearing: mode === 'tbt' ? (S.me.heading || 0) : 0 });
      if (cam) m.easeTo({ ...cam, zoom: Math.min(cam.zoom, 18.5), pitch: mode === 'tbt' ? 35 : 0, bearing: mode === 'tbt' ? (S.me.heading || 0) : 0, padding: PAD0, duration: d, easing: lin });
    }
  }
  function setCam(c) { S.cam = c; localStorage.setItem('cam', c); S.camFree = false; S.ovFocus = null; S.camFocus = null; S.rcOpen = null; camLabel(); setFollowUI(true); applyCam(true); renderTbt(); toast(CAM_NAMES[c], 1500); }
  const nextCam = (e) => { e && e.stopPropagation(); fx('tap'); if (!S.map) return toast('Map is still loading'); const i = CAMS.findIndex((x) => x[0] === S.cam); setCam(CAMS[(i + 1) % CAMS.length][0]); };
  function resumeCam(e) { e && e.stopPropagation && e.stopPropagation(); S.camFree = false; S.ovFocus = null; S.camFocus = null; S.rcOpen = null; $('#ov-focus').hidden = true; setFollowUI(true); applyCam(true); }
  $('#vf-3d').onclick = nextCam; $('#mh-3d').onclick = nextCam;
  $('#vf-follow').onclick = (e) => { fx('tap'); resumeCam(e); }; $('#mh-follow').onclick = (e) => { fx('tap'); resumeCam(e); };
  function renderTbt() {
    const el = $('#tbt'); if (S.cam !== 'tbt' || !S.ride) { el.hidden = true; return; }
    const I = S.navInfo;
    if (!I || !I.step) el.innerHTML = '<span class="tb-a">↑</span><div><b>FOLLOW THE LEADER</b><small>No route yet. Set a destination for turn-by-turn.</small></div>';
    else { let a = '↑', p = null; try { if (window.NavUI) { a = NavUI.icon(I.step); p = NavUI.parts(I.step, S.target?.label); } else a = Nav.arrow(I.step); } catch (_) {} el.innerHTML = `<span class="tb-a">${a}</span><div>${p && p.act ? `<small class="tb-act">${esc(p.act)}</small>` : ''}<b>${esc(p ? p.name : Nav.instruction(I.step))}</b><small>${fmtDist(I.toNext)}${I.street ? ' · on ' + esc(I.street) : ''} · ${fmtDist(I.remaining)} to go</small></div>`; }
    el.hidden = false;
  }
  // simulated rides get real turn-by-turn from the simulated route
  function simNav() {
    const Z = S.sim; if (!Z) return; const P = Z.P, pt = (i) => P.pts[Math.max(0, Math.min(P.pts.length - 1, i))], steps = [{ type: 'depart', mod: '', loc: [pt(0)[1], pt(0)[0]], name: '', dist: 0 }];
    for (let k = 1; k < P.wp.length - 1; k++) {
      const i = P.wp[k], a = pt(i - 3), b = pt(i), c = pt(i + 3), d = ((Geo.bearing(b[0], b[1], c[0], c[1]) - Geo.bearing(a[0], a[1], b[0], b[1])) + 540) % 360 - 180, ad = Math.abs(d), side = d < 0 ? 'left' : 'right';
      if (ad < 15) continue;
      const stop = Z.stops.find((s) => Math.abs(s.s - P.cum[i]) < 2);
      steps.push({ type: 'turn', mod: ad > 150 ? 'uturn' : ad > 110 ? 'sharp ' + side : ad > 40 ? side : 'slight ' + side, loc: [b[1], b[0]], name: stop ? stop.label : '', dist: 0 });
    }
    const L = pt(P.pts.length - 1); steps.push({ type: 'arrive', mod: '', loc: [L[1], L[0]], name: Z.endLabel, dist: 0 });
    const total = P.cum[P.cum.length - 1];
    S.target = { kind: 'sim', lat: L[0], lng: L[1], label: Z.endLabel };
    S.nav = Nav.Session({ geometry: { type: 'LineString', coordinates: P.pts.map((p) => [p[1], p[0]]) }, distance: total, duration: total / 14, steps }, S.units); S.navLast = Date.now();
    try { S.map?.setTarget && S.map.setTarget(L[0], L[1], Z.endLabel.toUpperCase().slice(0, 24)); } catch (_) {}
  }

  /* ---------- info panel (replaces the gauges). The dial cycles: 1 formation · 2 next stop & stats · 3 my view ---------- */
  S.view = [1, 2, 3].includes(+localStorage.getItem('view')) ? +localStorage.getItem('view') : 1;
  const V3 = Object.assign({ riders: true, radius: true, pos: true }, lsJSON('v3', {}));
  const rad = () => (S.ride?.radius_ft || 200) / 3.28084;
  // MAP dial: cycles the map colour themes
  $('#skin-dial').onclick = () => { const i = HUD_T.indexOf(S.hudTheme), n = (i + 1) % HUD_T.length; setHudTheme(HUD_T[n], true); $('#skin-dial .dial-knob').style.transform = `rotate(${-135 + n * (270 / (HUD_T.length - 1))}deg)`; $('#skin-name').textContent = (HUD_N[HUD_T[n]] || 'MAP').toUpperCase(); fx('tap'); };
  // info panel views: tap the panel header to switch
  $('.vp-head').onclick = () => { if (!S.ride || S.solo || preLive()) return; S.view = S.view % 3 + 1; localStorage.setItem('view', S.view); fx('tap'); renderVPanel(); };
  function radarSVG(c, R, pts) {
    const k = 54 / R, cl = Math.cos(c.lat * Math.PI / 180);
    let g = '<svg viewBox="-70 -70 140 140" class="radar"><circle r="54" class="rr"/><circle r="27" class="rr2"/><line x1="-66" y1="0" x2="66" y2="0" class="rx"/><line x1="0" y1="-66" x2="0" y2="66" class="rx"/>';
    for (const q of pts) {
      let x = (q.lng - c.lng) * 111320 * cl * k, y = -(q.lat - c.lat) * 110540 * k; const d = Math.hypot(x, y); if (d > 64) { x *= 64 / d; y *= 64 / d; }
      g += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${q.lead ? 7 : q.me ? 6 : 4.5}" fill="${q.color}"${q.me ? ' stroke="#fff" stroke-width="2"' : ''}/>`;
    }
    return g + '</svg>';
  }
  function formationData() {
    const lead = leaderId(), lp = posOf(lead), R = rad(); if (!lp) return null;
    const rows = [], pts = [];
    for (const m of riderList()) {
      const p = posOf(m.user_id); if (!p) continue;
      const d = Geo.distanceMeters(p.lat, p.lng, lp.lat, lp.lng), isLead = m.user_id === lead, out = !isLead && d > R;
      pts.push({ lat: p.lat, lng: p.lng, me: m.user_id === S.user?.id, lead: isLead, color: isLead ? '#b6d64a' : out ? '#ffb020' : '#2aa7ff' });
      if (!isLead) rows.push({ m, d, out });
    }
    return { lead, lp, R, rows, pts };
  }
  function vFormation() {
    const F = formationData(); if (!F) return '<div class="vp-empty">Waiting for the leader’s position…</div>';
    const inN = F.rows.filter((r) => !r.out).length, iLead = F.lead === S.user?.id, me = F.rows.find((r) => r.m.user_id === S.user?.id);
    let head;
    if (iLead) head = `<div class="vf-big ${inN === F.rows.length ? 'ok' : 'warn'}">${inN}/${F.rows.length}<small>RIDERS INSIDE YOUR RADIUS</small></div>`;
    else if (me) head = me.out ? `<div class="vf-big warn">OUT OF FORMATION<small>${fmtDist(me.d - F.R)} outside the radius · ${fmtDist(me.d)} to the leader</small></div>` : `<div class="vf-big ok">IN FORMATION<small>${fmtDist(me.d)} behind the leader · ${fmtDist(F.R - me.d)} to spare</small></div>`;
    else head = '<div class="vf-big">—</div>';
    const list = F.rows.slice().sort((a, b) => b.d - a.d).map((r) => `<div class="vr${r.out ? ' out' : ''}"><i style="background:${r.out ? '#ffb020' : '#2aa7ff'}"></i><b>${esc(firstName(r.m))}${r.m.user_id === S.user?.id ? ' (you)' : ''}</b><span>${r.out ? 'OUT +' + fmtDist(r.d - F.R) : 'IN'} · ${fmtDist(r.d)}</span></div>`).join('');
    return `<div class="vf-grid">${radarSVG(F.lp, F.R, F.pts)}<div>${head}<div class="vf-r">RADIUS ${fmtDist(F.R)}</div></div></div>${iLead ? `<div class="vlist">${list}</div>` : ''}`;
  }
  function nextSimDest() { const Z = S.sim; if (!Z) return null; const i = Z.stops.findIndex((x, j) => !Z.pitDone.has(j) && x.s > Z.s - 2); return i >= 0 ? Z.stops[i] : { label: Z.endLabel, s: Z.P.cum[Z.P.cum.length - 1] }; }
  function vNext() {
    const I = S.navInfo; let dest = S.target?.label || S.ride?.end_label || 'No destination set', dist = I ? I.remaining : null;
    if (S.sim && S.sim.phase === 'ride') { const n = nextSimDest(); if (n) { dest = n.label; dist = Math.max(0, n.s - S.sim.s); } }
    const secs = S.startedAt ? (S.sim ? S.sim.t : (Date.now() - S.startedAt) / 1000) : 0, avg = S.speedN ? S.speedSum / S.speedN : 0, pace = Math.max(S.me?.speed || 0, avg, 5);
    let turn = '';
    if (I && I.step && I.step.type !== 'arrive') { let a = '↑', p = null; try { if (window.NavUI) { a = NavUI.icon(I.step); p = NavUI.parts(I.step, S.target?.label); } else a = Nav.arrow(I.step); } catch (_) {} turn = `<div class="vn-turn"><b>${a}</b><span>${p && p.act ? `<small>${esc(p.act)}</small>` : ''}${esc(p ? p.name : Nav.instruction(I.step))}</span><em>${fmtDist(I.toNext)}</em></div>`; }
    return `<div class="vn-dest"><small>NEXT DESTINATION</small><b>${esc(dest)}</b><div><em>${dist != null ? fmtDist(dist) : '—'}</em>${dist != null ? `<span>ETA ${Math.max(1, Math.round(dist / pace / 60))} min</span>` : ''}</div></div>${turn}
      <div class="vn-stats"><div><small>DISTANCE</small><b>${fmtDist(S.trip || 0)}</b></div><div><small>TIME</small><b>${fmtDur(secs)}</b></div><div><small>SPEED</small><b>${fmtSpeed(S.me?.speed || 0)}</b></div><div><small>AVG</small><b>${fmtSpeed(avg)}</b></div><div><small>TOP</small><b>${fmtSpeed(S.top || 0)}</b></div><div><small>CLIMB</small><b>${fmtElev(S.elev?.gain || 0)}</b></div></div>`;
  }
  function vPos() {
    const lead = leaderId(), lp = posOf(lead), R = rad(); if (!lp || !S.me) return '';
    if (lead === S.user?.id) return `<div class="vp-pos"><b>YOU ARE LEADING</b><small>${Math.max(0, riderList().length - 1)} riders behind you</small></div>`;
    const d = Geo.distanceMeters(S.me.lat, S.me.lng, lp.lat, lp.lng);
    const rank = 1 + riderList().filter((m) => m.user_id !== lead && m.user_id !== S.user?.id).filter((m) => { const p = posOf(m.user_id); return p && Geo.distanceMeters(p.lat, p.lng, lp.lat, lp.lng) < d; }).length;
    return `<div class="vp-pos"><b>#${rank} BEHIND THE LEADER</b><div class="vp-bar"><i class="${d > R ? 'warn' : ''}" style="width:${Math.min(100, Math.round(d / R * 100))}%"></i></div><small>${fmtDist(d)} of your ${fmtDist(R)} radius used</small></div>`;
  }
  function vCustom() {
    const chips = [['riders', 'Riders'], ['radius', 'Radius'], ['pos', 'My position']].map(([k, l]) => `<button type="button" class="v3c${V3[k] ? ' on' : ''}" data-v3="${k}">${l}</button>`).join('');
    const F = V3.radius ? formationData() : null;
    return `<div class="v3-chips">${chips}</div>${V3.pos ? vPos() : ''}${F ? `<div class="vf-grid">${radarSVG(F.lp, F.R, F.pts)}<div class="vf-r">${F.rows.filter((r) => !r.out).length}/${F.rows.length} IN RADIUS<br>RADIUS ${fmtDist(F.R)}</div></div>` : ''}${V3.riders ? `<div class="rc-list">${riderRows(posOf(leaderId()))}</div>` : ''}${!V3.riders && !V3.radius && !V3.pos ? '<div class="vp-empty">Pick what to show above</div>' : ''}`;
  }
  // rider list used by roll call and "my view": tap a rider to zoom the map onto them and open their message board
  function riderRows(ref) {
    const live = !preLive();
    return riderList().map((m) => { const p = posOf(m.user_id); return { m, p, d: p && ref ? Geo.distanceMeters(p.lat, p.lng, ref.lat, ref.lng) : null }; })
      .sort((a, b) => (a.d ?? 1e9) - (b.d ?? 1e9)).map(({ m, p, d }) => {
        const id = m.user_id, open = S.rcOpen === id, here = !live && S.launch.checked.has(id), nm = m.profile?.display_name || 'Rider';
        const status = live ? (d != null ? fmtDist(d) : 'no signal') : here ? 'HERE' : d != null ? fmtDist(d) + ' out' : 'no signal';
        let h = `<div class="rc-row${open ? ' open' : ''}"><div class="rc-top" data-rc="${esc(id)}"><i style="background:${live ? (id === leaderId() ? '#b6d64a' : '#2aa7ff') : here ? '#b6d64a' : '#8a8f9c'}"></i><b>${esc(nm)}${id === S.user?.id ? ' (you)' : ''}${id === S.ride?.host_id ? ' ★' : ''}</b><span class="${here ? 'ok' : ''}">${status}</span><em>${open ? '▴' : '▾'}</em></div>`;
        if (open) {
          const msgs = (S.feed || []).filter((e) => e.type === 'message' && e.payload?.text && (e.user_id === id || (e.payload?.text || '').includes('@' + firstName(m)))).slice(0, 4);
          h += `<div class="rc-more"><div class="rc-stats"><div><small>DISTANCE</small><b>${d != null ? fmtDist(d) : '—'}</b></div><div><small>SPEED</small><b>${p ? fmtSpeed(p.speed || 0) + ' ' + unit() : '—'}</b></div><div><small>STATUS</small><b>${live ? (d != null && d <= rad() ? 'IN RADIUS' : 'OUTSIDE') : here ? 'CHECKED IN' : 'ON THE WAY'}</b></div></div>
            <div class="rc-msgs">${msgs.length ? msgs.map((e) => `<p><b>${e.user_id === S.user?.id ? 'You' : esc(firstName(S.members.get(e.user_id)))}:</b> ${esc(e.payload?.text || '')}</p>`).join('') : '<p class="dim">No messages yet</p>'}</div>
            ${id === S.user?.id ? '' : `<div class="rc-quick">${['Where are you?', 'We’re waiting at the meet', 'Ride safe 👍'].map((t) => `<button type="button" data-msg="${esc(id)}" data-t="${esc(t)}">${esc(t)}</button>`).join('')}<button type="button" data-msg="${esc(id)}" data-t="">✎</button></div>`}</div>`;
        }
        return h + '</div>';
      }).join('');
  }
  // the panel under the bar (roll call, ride stats…) is hidden while it has nothing in it
  function setVB(h) { const vb = $('#vbody'); if (vb.dataset.h !== h) { vb.dataset.h = h; vb.innerHTML = h; } }
  function renderVPanel() {
    if (!S.ride) return;
    if (S.solo) { $('#vp-title').textContent = 'RIDE STATS'; $('#vp-dots').innerHTML = ''; return setVB(vNext()); }
    if (preLive()) { $('#vp-title').textContent = 'ROLL CALL · TAP A RIDER'; $('#vp-dots').innerHTML = ''; return setVB(`<div class="rc-list">${riderRows(rollRef())}</div>`); }
    $('#vp-title').textContent = { 1: 'FORMATION', 2: 'NEXT STOP & STATS', 3: 'MY VIEW' }[S.view];
    $('#vp-dots').innerHTML = [1, 2, 3].map((i) => `<i class="${i === S.view ? 'on' : ''}"></i>`).join('') + '<em>TAP ⇄</em>';
    setVB(S.view === 1 ? vFormation() : S.view === 2 ? vNext() : vCustom());
  }
  $('#vbody').addEventListener('click', (e) => {
    const t = e.target.closest('[data-rc]');
    if (t) { const id = t.dataset.rc; fx('tap'); if (S.rcOpen === id) { resumeCam(); } else { S.rcOpen = id; S.camFocus = id; S.camFree = false; applyCam(true); } renderVPanel(); return; }
    const q = e.target.closest('[data-msg]');
    if (q) { const m = S.members.get(q.dataset.msg); let txt = q.dataset.t; if (!txt) { txt = prompt('Message to ' + firstName(m)); if (!txt || !txt.trim()) return; } sendMsg('@' + firstName(m) + ' ' + txt.trim()); renderVPanel(); return; }
    const c = e.target.closest('[data-v3]');
    if (c) { V3[c.dataset.v3] = !V3[c.dataset.v3]; localStorage.setItem('v3', JSON.stringify(V3)); renderVPanel(); }
  });

  /* ---------- ride chat (host): top-right bubble with unread count ---------- */
  function sendMsg(text) {
    text = text.slice(0, 240);
    if (S.demo) { (S.feed || (S.feed = [])).unshift({ id: 'l' + Date.now(), type: 'message', user_id: S.user.id, payload: { text }, created_at: new Date().toISOString() }); chatUpdate(true); toast('Sent'); return; }
    event('message', { text }).then(() => toast('Sent'));
  }
  const chatMsgs = () => (S.feed || []).filter((e) => e.type === 'message' && e.payload?.text).slice().reverse();
  function chatUpdate(force) {
    const on = !!S.ride && !S.solo && amHost(); $('#chat-btn').hidden = !on; if (!on) { $('#chat').hidden = true; return; }
    const msgs = chatMsgs(), open = !$('#chat').hidden;
    if (open) S.chatSeen = Date.now();
    const unread = msgs.filter((e) => e.user_id !== S.user?.id && new Date(e.created_at).getTime() > (S.chatSeen || 0)).length;
    $('#chat-n').hidden = !unread; $('#chat-n').textContent = unread > 9 ? '9+' : unread; $('#chat-btn').classList.toggle('new', unread > 0);
    if (open && (force || S.chatCount !== msgs.length)) {
      S.chatCount = msgs.length; const l = $('#chat-list');
      l.innerHTML = msgs.slice(-60).map((e) => { const me = e.user_id === S.user?.id; return `<div class="cm${me ? ' me' : ''}"><small>${me ? 'You' : esc(firstName(S.members.get(e.user_id)))} · ${new Date(e.created_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</small><p>${esc(e.payload?.text || '')}</p></div>`; }).join('') || '<div class="cm-empty">No messages yet. Riders’ messages show up here.</div>';
      l.scrollTop = l.scrollHeight;
    }
  }
  $('#chat-btn').onclick = (e) => { e.stopPropagation(); fx('tap'); $('#chat').hidden = false; S.chatSeen = Date.now(); chatUpdate(true); };
  $('#chat-x').onclick = (e) => { e.stopPropagation(); $('#chat').hidden = true; chatUpdate(); };
  const chatSend = () => { const i = $('#chat-text'), t = i.value.trim(); if (!t) return; i.value = ''; sendMsg(t); };
  $('#chat-send').onclick = chatSend; $('#chat-text').addEventListener('keydown', (e) => { if (e.key === 'Enter') chatSend(); });
  $('#chat').addEventListener('click', (e) => e.stopPropagation());
  // simulated riders talk now and then so the chat and message boards have something in them
  const SIM_SAY = { rollcall: ['On my way!', '2 min out', 'Here 👋', 'Grabbing gas first, 5 min', 'Which side of the lot?', 'Running a little late'], ride: ['Good pace 👍', 'Gas light just came on', 'Gravel on the next turn', 'Need a quick stop soon', 'Cop on the right shoulder', 'Loving this road'] };
  function simChatter(Z) {
    if (Date.now() - (Z.lastSay || 0) < 9000 || Math.random() > 0.25) return;
    const pool = SIM_SAY[Z.phase === 'ride' ? 'ride' : 'rollcall'], r = Z.riders[Math.floor(Math.random() * Z.riders.length)]; if (!pool || !r) return;
    Z.lastSay = Date.now();
    const e = { id: 's' + Date.now(), type: 'message', user_id: r.id, payload: { text: pool[Math.floor(Math.random() * pool.length)] }, created_at: new Date().toISOString() };
    (S.feed || (S.feed = [])).unshift(e); try { renderFeed(); } catch (_) {} chatUpdate();
  }

  /* ---------- map overlays + nearby places (OpenStreetMap) ---------- */
  const POI_TYPES = { fuel: ['⛽', 'Gas', 'nwr[amenity=fuel]'], food: ['🍔', 'Restaurants', 'nwr[amenity~"^(restaurant|fast_food)$"]'], market: ['🛒', 'Markets', 'nwr[shop~"^(supermarket|convenience|greengrocer)$"]'], coffee: ['☕', 'Coffee', 'nwr[amenity=cafe]'], moto: ['🏍️', 'Moto shops', 'nwr[shop=motorcycle]'] };
  const OV = Object.assign({ riders: false, ring: true, route: true, trail: false, poi: false, radiusMi: 3 }, lsJSON('ovCfg', {}));
  // The breadcrumb line behind the rider used to be on for everyone, and a phone that ever saved its overlay choices kept
  // it on. It is now off unless the rider has switched it on themself since (ovTrailAsk).
  if (!localStorage.getItem('ovTrailAsk')) OV.trail = false;
  OV.types = Object.assign({ fuel: true, food: true, market: true, coffee: false, moto: false }, OV.types || {});
  function saveOV() { localStorage.setItem('ovCfg', JSON.stringify(OV)); applyOV(); }
  function applyOV() {
    const m = S.map?.map;
    if (m) for (const [k, ids] of [['route', ['route-line', 'route-casing']], ['trail', ['trail-line']]]) for (const id of ids) try { if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', OV[k] ? 'visible' : 'none'); } catch (_) {}
    if (!OV.ring) try { S.map?.setCircles?.([]); } catch (_) {}
    if (!!S.overlay !== !!OV.riders) setOverlay(!!OV.riders);
    if (OV.poi) poiScan(true); else clearPois();
  }
  function renderOVSheet() {
    const t = (k, l, s) => `<label class="ovt"><span><b>${l}</b><small>${s}</small></span><input type="checkbox" data-ov="${k}"${OV[k] ? ' checked' : ''}></label>`;
    $('#ovsheet').innerHTML = `<div class="ovs-card"><div class="ovs-h"><b>MAP OVERLAYS</b><button type="button" id="ovs-x" aria-label="Close">✕</button></div>
      ${t('riders', 'Rider list', 'Names and distances on the map')}${t('ring', 'Radius rings', 'Leader radius and check-in circle')}${t('route', 'Route line', 'Highlighted route to the destination')}${t('trail', 'Breadcrumb trail', 'Where you have ridden')}${t('poi', 'Nearby places', 'Gas, food and more around you')}
      <div class="ovs-sub">PLACES TO SHOW</div><div class="ovs-chips">${Object.entries(POI_TYPES).map(([k, v]) => `<button type="button" class="${OV.types[k] ? 'on' : ''}" data-poi="${k}">${v[0]} ${v[1]}</button>`).join('')}</div>
      <div class="ovs-sub">SCAN RADIUS</div><div class="seg">${[1, 3, 5, 10].map((r) => `<button type="button" class="${OV.radiusMi === r ? 'on' : ''}" data-r="${r}">${r} MI</button>`).join('')}</div>
      <small class="ovs-note">Places come from OpenStreetMap and need a data connection. Tap a place on the map to navigate there.</small></div>`;
  }
  const openOV = () => { renderOVSheet(); $('#ovsheet').hidden = false; fx('tap'); };
  $('#btn-overlay').onclick = openOV; $('#set-ov').onclick = openOV;
  $('#ovsheet').addEventListener('click', (e) => {
    if (e.target.id === 'ovsheet' || e.target.id === 'ovs-x') { $('#ovsheet').hidden = true; return; }
    const c = e.target.closest('[data-poi]'); if (c) { OV.types[c.dataset.poi] = !OV.types[c.dataset.poi]; S.poiKey = null; saveOV(); renderOVSheet(); return; }
    const r = e.target.closest('[data-r]'); if (r) { OV.radiusMi = +r.dataset.r; S.poiKey = null; saveOV(); renderOVSheet(); }
  });
  $('#ovsheet').addEventListener('change', (e) => { const k = e.target.dataset.ov; if (k) { OV[k] = e.target.checked; if (k === 'trail') localStorage.setItem('ovTrailAsk', '1'); saveOV(); } });
  const poiMarks = [];
  function clearPois() { poiMarks.splice(0).forEach((m) => { try { m.remove(); } catch (_) {} }); S.poiKey = null; }
  const poiKind = (t) => t.amenity === 'fuel' ? 'fuel' : /^(restaurant|fast_food)$/.test(t.amenity || '') ? 'food' : t.amenity === 'cafe' ? 'coffee' : t.shop === 'motorcycle' ? 'moto' : 'market';
  async function poiScan(force) {
    const m = S.map?.map; if (!m || !OV.poi || !S.me || typeof maplibregl === 'undefined') return;
    const types = Object.keys(POI_TYPES).filter((k) => OV.types[k]); if (!types.length) return clearPois();
    const key = types.join(',') + '|' + OV.radiusMi, R = OV.radiusMi * 1609.344, moved = S.poiAt ? Geo.distanceMeters(S.me.lat, S.me.lng, S.poiAt.lat, S.poiAt.lng) : 1e9;
    if (S.poiBusy || (S.poiKey === key && moved < R / 3) || (!force && Date.now() - (S.poiTime || 0) < 60000)) return;
    S.poiBusy = true; S.poiTime = Date.now();
    // every source at once (js/search.js: Overpass and its mirrors, Nominatim, Photon); before, only the main Overpass
    // server was asked, and when it was busy (often) riders saw "Could not load nearby places" again and again
    const was = S.poiKey, at = { lat: S.me.lat, lng: S.me.lng };
    try {
      if (!window.Search || !Search.near) throw new Error('search not ready');
      let n = -1;
      const draw = (items) => { if (items.length === n) return; n = items.length; clearPois(); S.poiKey = key; S.poiAt = at; for (const it of items) {
        const lat = it.lat, lng = it.lng, k = POI_TYPES[it.cat] ? it.cat : 'market', nm = it.name || POI_TYPES[k][1], div = document.createElement('div');
        div.className = 'poi'; div.textContent = POI_TYPES[k][0]; div.title = nm;
        div.onclick = (ev) => { ev.stopPropagation(); const d = S.me ? Geo.distanceMeters(S.me.lat, S.me.lng, lat, lng) : 0; navTo({ kind: 'poi', lat, lng, label: nm }); };
        poiMarks.push(new maplibregl.Marker({ element: div }).setLngLat([lng, lat]).addTo(m));
      } };
      const items = await Search.near(types, at, R, draw); draw(items); S.poiFail = 0;
      if (force && was !== key) toast(items.length + ' places within ' + OV.radiusMi + ' mi');   // once per choice, not on every redraw
    } catch (err) {
      // every source failed (no signal, or all busy): keep what is on the map, try again in a minute, and say so once
      S.poiFail = (S.poiFail || 0) + 1;
      if (force && Date.now() - (S.poiSaid || 0) > 600000) { S.poiSaid = Date.now(); toast(navigator.onLine === false ? 'Nearby places need a connection. They will show when you have signal.' : 'Nearby places are slow to load. Trying again in a minute.', 3500); }
    } finally { S.poiBusy = false; }
  }

  const esc = (s) => String(s ?? '').replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
  const qs = new URLSearchParams(location.search);
  if (qs.get('join')) localStorage.setItem('pendingJoin', qs.get('join').toUpperCase().slice(0, 8));
  if (qs.get('ride')) S.openRide = qs.get('ride');
  if (qs.get('invites')) S.openInvites = true;
  const pm = location.pathname.match(/^\/i\/([A-Za-z0-9]{3,8})/); if (pm) { localStorage.setItem('pendingJoin', pm[1].toUpperCase()); history.replaceState(null, '', '/'); }
  if (qs.get('join') || qs.get('ride') || qs.get('invites')) history.replaceState(null, '', location.pathname + location.hash);
  /* PULL TO RELOAD (js/ui2.js): an app on the home screen has no reload button, and a reload is what got a stuck GPS
     going again. Before reloading: a solo ride is ended and saved; in a group ride the rider is asked, and the ride is
     opened again by itself after the reload; a ride being set up is kept. */
  function beforeReload() {
    const k = sessionKind();
    if (k === 'solo') { if (!confirm('Reload the app?\n\nYour solo ride ends and is saved to your rides.')) return false; endSoloQuiet(); }
    else if (k === 'live') { if (!confirm('Reload the app?\n\nYou stay in the ride: it opens again by itself.')) return false; }
    try { draftSave(); } catch (_) {}
    try { if (S.ride && !S.demo && !S.sim && !S.solo) localStorage.setItem('reloadResume', JSON.stringify({ id: S.ride.id, at: Date.now() })); else localStorage.removeItem('reloadResume'); } catch (_) {}
    return true;
  }
  try { const g = (f) => { try { return f(); } catch (_) { return null; } }; window.__V = { S, go, beforeReload, popBottom, snapToRoute: g(() => snapToRoute), voiceSaved: () => (S.user && S.user.user_metadata && S.user.user_metadata.voice) || null,
      // keep the chosen voice with the account (not for a practice run or signed out; never awaited inside an auth callback)
      saveVoice: (v) => { if (S.demo || !S.user || !sb || !sb.auth || !sb.auth.updateUser) return; setTimeout(() => { try { sb.auth.updateUser({ data: { voice: v } }).then(() => {}, () => {}); } catch (_) {} }, 0); }, applyCam: g(() => applyCam), camInit: g(() => camInit), setHudTheme: g(() => setHudTheme), HUD_T: g(() => HUD_T), HUD_N: g(() => HUD_N), HUD_HELP: g(() => HUD_HELP), openOV: g(() => openOV), menu: g(() => menu), get OV() { return g(() => OV); }, saveOV: g(() => saveOV), applyOV: g(() => applyOV), fx: g(() => fx), toast: g(() => toast), setFollowUI: g(() => setFollowUI), posOf: g(() => posOf), nameOf: g(() => nameOf), avOf: g(() => avOf), avStyle: g(() => avStyle), fmtDist: g(() => fmtDist), preLive: g(() => preLive), leaderId: g(() => leaderId), baseLeaderId: g(() => baseLeaderId), isCreator: g(() => isCreator), simStart: g(() => simStart), setTarget: g(() => setTarget), sb: g(() => sb), resubscribe: () => { try { if (S.ride && !S.demo && !S.solo && sb) subscribe(); } catch (e) { console.warn(e); } }, joinUrl: g(() => joinUrl), eventText: g(() => eventText), event: g(() => event), say: g(() => say), cue: g(() => cue), mustShare: g(() => mustShare), hiddenByMe: g(() => hiddenByMe), setVisible: g(() => setVisible), syncShare: g(() => syncShare), visFrom: g(() => visFrom), checkInGate: g(() => checkInGate), startRideUI: g(() => startRideUI), onEvent: g(() => onEvent), rideRow: g(() => rideRow), navTo: g(() => navTo), rideTrip: g(() => rideTrip), tripCard: g(() => tripCard), sendSOS: g(() => sendSOS), showEmergency: g(() => showEmergency), behindStep: g(() => behindStep), renderRiders: g(() => renderRiders), enterRide: g(() => enterRide), flushOutbox: g(() => flushOutbox), joinCode: g(() => joinCode), askJoin: g(() => askJoin), renderLobby: g(() => renderLobby), renderRollcall: g(() => renderRollcall), leadsTeam: g(() => leadsTeam), isMainLead: g(() => isMainLead), crTeams: () => crTeams, teamName: g(() => teamName), loadRides: g(() => loadRides), seen: { ageOf, isStale, agoTxt, battOf, battTxt, pinTag, seenLine } }; } catch (e) { console.warn('expose', e); }
  boot();
})();
;
