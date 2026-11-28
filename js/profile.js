/* ===== RIDANZA profile card =====
   A rider's profile as a card (css/profile.css): colour cover, picture, social links, the pill (EDIT PROFILE on your own,
   FOLLOW on another rider's), name with the verified mark, @username, bio, following / followers.

   - YOUR OWN card is the top of the PROFILE screen; the form under it fills it in (username, bio, cover colour, social
     links, next to the name, picture and safety details that were already there). It redraws as you type.
   - ANOTHER RIDER'S card opens over the screen when you tap their picture in a rider list (data-card="<their id>").
   - FOLLOW: you can follow riders you have shared a ride with. Your own card lists who follows you and who you follow.

   Where it is kept: the profiles table (handle, bio, links, cover, verified) and the follows table, read through the
   rider_card / rider_follows functions, which never return the emergency contact or the medical notes
   (db/2026-11-16-profile-card.sql). UNTIL THAT SCRIPT IS RUN the card still works: your username, bio, links and cover
   are kept with your own account instead (only you see them), and FOLLOW and the counts stay hidden.
   Social links are stored as usernames only; the web address is built here, for these three sites and nothing else. */
(function () {
  'use strict';
  const V = window.__V; if (!V || !V.S || window.ProfileCard) return;
  const S = V.S;
  const $ = (q, r) => (r || document).querySelector(q), $$ = (q, r) => Array.from((r || document).querySelectorAll(q));
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toast = (m, ms) => { try { V.toast(m, ms || 2800); } catch (_) {} };
  const sb = () => { try { return V.sb || null; } catch (_) { return null; } };
  const meId = () => (S.user && S.user.id) || null;
  const isId = (id) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(id || ''));
  const C = window.ProfileCard = { db: null };   // db: is the database script in place? null = not asked yet

  const COVERS = ['#aee607', '#b6d64a', '#ffd23c', '#ff7a3c', '#2aa7ff', '#b06cff', '#0b0b0b'];
  const SITES = {
    instagram: { name: 'Instagram', url: 'https://instagram.com/', ok: /^[A-Za-z0-9._]{1,30}$/, field: 'pf-ig' },
    x: { name: 'X (Twitter)', url: 'https://x.com/', ok: /^[A-Za-z0-9_]{1,15}$/, field: 'pf-x' },
    facebook: { name: 'Facebook', url: 'https://facebook.com/', ok: /^[A-Za-z0-9.]{3,50}$/, field: 'pf-fb' }
  };
  const HANDLE = /^[a-z0-9_.]{3,20}$/, BIO_MAX = 160;
  const ICON = {
    instagram: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5.2"/><circle cx="12" cy="12" r="4.3"/><circle cx="17.4" cy="6.6" r="1.25" fill="currentColor" stroke="none"/></svg>',
    x: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M23.95 4.57a10 10 0 0 1-2.82.78 4.96 4.96 0 0 0 2.16-2.72c-.95.55-2 .96-3.13 1.18a4.92 4.92 0 0 0-8.38 4.48A13.94 13.94 0 0 1 1.64 3.16a4.82 4.82 0 0 0-.67 2.48c0 1.71.87 3.21 2.19 4.1a4.9 4.9 0 0 1-2.23-.62v.06a4.92 4.92 0 0 0 3.95 4.83 5 5 0 0 1-2.21.08 4.94 4.94 0 0 0 4.6 3.42 9.87 9.87 0 0 1-6.1 2.1c-.39 0-.78-.02-1.17-.07a14 14 0 0 0 7.56 2.21c9.05 0 14-7.5 14-13.98 0-.21 0-.42-.02-.63A9.94 9.94 0 0 0 24 4.59z"/></svg>',
    facebook: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13.6 22v-8.2h2.8l.45-3.3H13.6V8.4c0-.95.28-1.6 1.66-1.6h1.76V3.86c-.3-.04-1.36-.13-2.58-.13-2.56 0-4.3 1.56-4.3 4.42v2.35H7.2v3.3h2.94V22z"/></svg>',
    camera: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M9.1 4 7.7 6.2H5.2A2.7 2.7 0 0 0 2.5 8.9v8.4A2.7 2.7 0 0 0 5.2 20h13.6a2.7 2.7 0 0 0 2.7-2.7V8.9a2.7 2.7 0 0 0-2.7-2.7h-2.5L14.9 4zM12 8.6a4.4 4.4 0 1 1 0 8.8 4.4 4.4 0 0 1 0-8.8zm0 1.9a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zm5.6-2.1a.9.9 0 1 1 0 1.8.9.9 0 0 1 0-1.8z"/></svg>',
    verified: '<svg viewBox="0 0 24 24" role="img" aria-label="Verified"><path fill="#3b6cf6" d="m12 1.4 2.7 1.9 3.3-.2 1.2 3.1 2.9 1.6-.8 3.2.8 3.2-2.9 1.6-1.2 3.1-3.3-.2L12 20.6l-2.7-1.9-3.3.2-1.2-3.1-2.9-1.6.8-3.2-.8-3.2 2.9-1.6 1.2-3.1 3.3.2z" transform="translate(0 1)"/><path fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="m8.1 12.3 2.6 2.6 5.2-5.5"/></svg>'
  };
  const avStyle = (i) => { try { return V.avStyle ? V.avStyle(i) : ''; } catch (_) { return ''; } };
  // 22200 -> "22.2K"
  const fmtN = C.fmt = (n) => { n = Math.max(0, Math.round(+n || 0)); if (n < 1000) return String(n); if (n < 999950) return (n / 1000).toFixed(n < 99950 ? 1 : 0).replace(/\.0$/, '') + 'K'; return (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M'; };
  // dark writing on a light cover, light on a dark one
  const inkOn = (hex) => { const m = /^#([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return '#0b0b0b'; const n = parseInt(m[1], 16), l = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; return l < 0.45 ? '#ffffff' : '#0b0b0b'; };
  const cleanLinks = (l) => { const out = {}; for (const k in SITES) { const v = l && typeof l[k] === 'string' ? l[k].trim() : ''; if (v && SITES[k].ok.test(v)) out[k] = v; } return out; };

  /* ---------- the card's data ---------- */
  const metaCard = () => (S.user && S.user.user_metadata && S.user.user_metadata.card) || {};
  const full = (v) => v !== undefined && v !== null && v !== '';
  // my own card from what the app already holds (and, until the database script is run, from my account record)
  const blank = (c) => !c || (!full(c.handle) && !full(c.bio) && !full(c.cover) && !full(c.affiliation) && !Object.keys(cleanLinks(c.links)).length);
  function ownLocal() {
    // the copy kept with my account counts only while the profile itself holds none of these fields
    const p = S.profile || {}, m = blank(p) ? metaCard() : {}, pl = cleanLinks(p.links), ml = cleanLinks(m.links);
    return { id: meId(), own: true, display_name: p.display_name || 'Rider', avatar: p.avatar ?? null, handle: full(p.handle) ? p.handle : m.handle || null, bio: full(p.bio) ? p.bio : m.bio || null,
      links: Object.keys(pl).length ? pl : ml, cover: full(p.cover) ? p.cover : m.cover || null, affiliation: full(p.affiliation) ? p.affiliation : m.affiliation || null, verified: p.verified === true, followers: 0, following: 0 };
  }
  // The script is now in place and what I typed before it is still only with my account: move it into my profile, once,
  // so other riders see it. A username someone took in the meantime is left out (the rest still moves).
  let moved = false;
  async function moveIn(c) {
    if (moved || !c || blank(c)) return; moved = true;
    const row = { handle: c.handle || null, bio: c.bio || null, links: c.links || {}, cover: c.cover || null, affiliation: c.affiliation || null };
    try { let { error } = await sb().from('profiles').update(row).eq('id', meId());
      if (error && /profiles_handle_key|duplicate key/i.test(error.message || '')) { row.handle = null; ({ error } = await sb().from('profiles').update(row).eq('id', meId())); }
      if (!error) S.profile = Object.assign({}, S.profile, row); } catch (_) {}
  }
  function otherLocal(uid) {
    const m = S.members && S.members.get(uid), p = (m && m.profile) || {};
    return { id: uid, own: false, display_name: p.display_name || 'Rider', avatar: p.avatar ?? null, handle: p.handle || null, bio: p.bio || null, links: cleanLinks(p.links), cover: p.cover || null, affiliation: p.affiliation || null, verified: p.verified === true, followers: 0, following: 0 };
  }
  const missing = (e) => /PGRST202|PGRST204|42883|42P01|404/.test(String((e && (e.code || e.status)) || '')) || /could not find|does not exist|schema cache/i.test(String((e && e.message) || ''));
  C.load = async (uid) => {
    const own = uid === meId(), base = own ? ownLocal() : otherLocal(uid);
    if (S.demo || !sb() || !isId(uid) || C.db === false) return base;
    try {
      const { data, error } = await sb().rpc('rider_card', { p_id: uid });
      if (error) { if (missing(error)) C.db = false; return base; }
      C.db = true; if (!data) return base;
      const c = Object.assign({}, base, data, { own, links: cleanLinks(data.links) });
      // what I filled in before the script was run is still mine: shown, and moved into the profile
      if (own && blank(data) && !blank(base)) { for (const k of ['handle', 'bio', 'cover', 'links', 'affiliation']) c[k] = base[k]; moveIn(c); }
      return c;
    } catch (_) { return base; }
  };

  /* ---------- distance logged, the ride log, accolades ----------
     Every real ride that ends on this phone (group or solo; never a practice run) is added to rideLog: when, how far, its
     name, whether you led, and a thinned copy of the line you rode (kept for the newest 12, for the little maps).
     Rides from before this log existed (solo rides and group-ride history) are counted once, the first time.
     The totals also go with your account (user_metadata.stats), so a new phone starts from them; once the database
     script is run they go on your profile too, so other riders see your distance and accolades. */
  const lsJ = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (_) { return d; } };
  const lsS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} };
  const thin = (t) => { if (!Array.isArray(t) || t.length < 2) return null; const n = Math.min(32, t.length), out = []; for (let i = 0; i < n; i++) { const p = t[Math.round(i * (t.length - 1) / (n - 1))]; if (p && isFinite(p[0]) && isFinite(p[1])) out.push([+(+p[0]).toFixed(5), +(+p[1]).toFixed(5)]); } return out.length > 1 ? out : null; };
  function rideLog() {
    if (!localStorage.getItem('rideLogV')) {
      const out = [];
      for (const r of lsJ('soloRides', [])) if (r && r.meters > 0) out.push({ at: +new Date(r.at) || Date.now(), m: Math.round(r.meters), name: 'Solo ride', solo: 1, s: Math.round(r.secs || 0) || undefined, v: r.avgMps ? +(+r.avgMps).toFixed(2) : undefined, t: thin(r.track) });
      for (const h of lsJ('rideHistory', [])) if (h && h.meters > 0) out.push({ at: +new Date(h.at) || Date.now(), m: Math.round(h.meters), name: h.name || 'Group ride' });
      out.sort((a, b) => b.at - a.at); lsS('rideLog', out.slice(0, 200)); try { localStorage.setItem('rideLogV', '1'); } catch (_) {}
    }
    return lsJ('rideLog', []);
  }
  // my totals: this phone's log, or what my account says if that is more (a new phone, a cleared browser)
  C.stats = () => {
    const log = rideLog(), a = (S.user && S.user.user_metadata && S.user.user_metadata.stats) || {};
    const local = { m: log.reduce((t, r) => t + (r.m || 0), 0), n: log.length, l: log.filter((r) => r.lead).length, top: log.reduce((t, r) => Math.max(t, r.m || 0), 0) };
    return (+a.m || 0) > local.m ? { m: +a.m || 0, n: Math.max(+a.n || 0, local.n), l: Math.max(+a.l || 0, local.l), top: Math.max(+a.top || 0, local.top) } : local;
  };
  function syncStats() {
    const st = C.stats(), c = sb(); if (S.demo || !c || !S.user) return;
    S.user.user_metadata = Object.assign({}, S.user.user_metadata, { stats: st });
    setTimeout(() => { try { c.auth.updateUser({ data: { stats: st } }).then(() => {}, () => {}); } catch (_) {}
      try { c.from('profiles').update({ meters: Math.round(st.m), rides: st.n, led: st.l, longest: Math.round(st.top) }).eq('id', meId()).then(() => {}, () => {}); } catch (_) {} }, 0);
  }
  // js/app.js calls this when a ride ends
  C.logRide = (r) => {
    if (!r || !(r.meters > 30)) return;
    const log = rideLog(); log.unshift({ at: Date.now(), m: Math.round(r.meters), name: String(r.name || (r.solo ? 'Solo ride' : 'Group ride')).slice(0, 60), solo: r.solo ? 1 : 0, lead: r.lead ? 1 : 0, s: Math.round(r.secs || 0) || undefined, v: r.avg > 0 ? +(+r.avg).toFixed(2) : undefined, g: r.gain > 0 ? Math.round(r.gain) : undefined, t: thin(r.track) });
    log.forEach((x, i) => { if (i >= 12) delete x.t; }); lsS('rideLog', log.slice(0, 200)); syncStats();
  };
  // a note on one ride (kept on this phone, with the ride)
  C.note = (i, text) => { const log = rideLog(); if (!log[i]) return; const t = String(text || '').slice(0, 280).trim(); if (t) log[i].note = t; else delete log[i].note; lsS('rideLog', log); };
  C.sel = 0;   // which ride page 3 shows (the newest, until one is tapped on page 2)
  const MI = 1609.344, km = () => S.units === 'kmh';
  const distNum = (m) => { const v = km() ? m / 1000 : m / MI; return v < 10 ? (Math.round(v * 10) / 10).toString() : String(Math.round(v)); };
  // accolades: earned from the totals (gold), the next ones to earn shown greyed
  const ACC = [
    ['first', 'flag', 'First Ride', (s) => s.n >= 1], ['lead', 'star', 'Pack Leader', (s) => s.l >= 1], ['m100', 'trophy', () => (km() ? '160 km' : '100 Miles'), (s) => s.m >= 100 * MI],
    ['r10', 'medal', '10 Rides', (s) => s.n >= 10], ['century', 'road', 'Century Ride', (s) => s.top >= 100 * MI], ['m1000', 'trophy', () => (km() ? '1,600 km' : '1,000 Miles'), (s) => s.m >= 1000 * MI],
    ['r50', 'medal', '50 Rides', (s) => s.n >= 50], ['m5000', 'trophy', () => (km() ? '8,000 km' : '5,000 Miles'), (s) => s.m >= 5000 * MI]
  ];
  const GOLD = '#e8b437', GOLD_D = '#b07f1c', GOLD_L = '#ffdb72';
  const BADGE = {
    trophy: '<svg viewBox="0 0 64 64" aria-hidden="true"><path fill="' + GOLD_D + '" d="M14 14h-7v6c0 8 6 13 13 13v-5c-4 0-6-3-6-7zm36 0h7v6c0 8-6 13-13 13v-5c4 0 6-3 6-7z"/><path fill="' + GOLD + '" d="M16 8h32v14c0 10-7 17-16 17S16 32 16 22z"/><path fill="' + GOLD_L + '" d="M21 11h5v12c0 4 1 7 3 9-5-1-8-5-8-10z"/><path fill="' + GOLD_D + '" d="M28 38h8v8h-8z"/><path fill="' + GOLD + '" d="M20 46h24v6H20z"/><path fill="#6b4310" d="M16 52h32v6H16z"/></svg>',
    flag: '<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="29" fill="' + GOLD + '"/><circle cx="32" cy="32" r="23" fill="#4a4030"/><path fill="#e9e9e9" d="M24 18h4v32h-4z"/><path fill="#fff" d="M28 18h20v16H28z"/><path fill="#111" d="M28 18h5v4h-5zm10 0h5v4h-5zm-5 4h5v4h-5zm10 0h5v4h-5zm-15 4h5v4h-5zm10 0h5v4h-5zm-5 4h5v4h-5zm10 0h5v4h-5z"/></svg>',
    star: '<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="29" fill="' + GOLD_D + '"/><circle cx="32" cy="32" r="25" fill="' + GOLD + '"/><path fill="' + GOLD_L + '" d="m32 13 5.6 12 13 1.5-9.7 8.8 2.7 12.9L32 41.6 20.4 48.2l2.7-12.9-9.7-8.8 13-1.5z"/><path fill="' + GOLD_D + '" d="M32 41.6 20.4 48.2l2.7-12.9-9.7-8.8 13-1.5L32 13z" opacity=".35"/></svg>',
    medal: '<svg viewBox="0 0 64 64" aria-hidden="true"><path fill="#c0392b" d="M18 4h10l6 18h-10zm28 0H36l-6 18h10z"/><circle cx="32" cy="40" r="20" fill="' + GOLD_D + '"/><circle cx="32" cy="40" r="16" fill="' + GOLD + '"/><path fill="' + GOLD_L + '" d="m32 29 3.2 6.6 7.3.9-5.3 5 1.3 7.2L32 45.2l-6.5 3.5 1.3-7.2-5.3-5 7.3-.9z"/></svg>',
    road: '<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="29" fill="' + GOLD + '"/><circle cx="32" cy="32" r="23" fill="#3d3a33"/><path fill="#5d584d" d="M27 12h10l9 40H18z"/><path fill="' + GOLD_L + '" d="M31 16h2v6h-2zm0 10h2v7h-2zm-.5 11h3v8h-3z"/></svg>'
  };
  function accolades(s) {
    const all = ACC.map(([id, icon, name, ok]) => ({ id, icon, name: typeof name === 'function' ? name() : name, on: !!ok(s) }));
    const won = all.filter((a) => a.on), next = all.filter((a) => !a.on);
    return won.concat(next).slice(0, Math.max(3, Math.min(6, won.length + 2)));
  }
  // a ride's line as a little map tile
  function tile(t) {
    const bg = '<path d="M-4 40 C 14 30, 22 52, 40 44 S 62 30, 70 36" stroke="#3b4350" stroke-width="1.4" fill="none"/><path d="M18 -4 C 22 16, 10 30, 24 46 S 26 62, 30 70" stroke="#3b4350" stroke-width="1.4" fill="none"/><path d="M70 10 C 50 18, 52 28, 40 30" stroke="#3b4350" stroke-width="1.2" fill="none"/>';
    if (!t || t.length < 2) return '<svg viewBox="0 0 64 64" aria-hidden="true">' + bg + '<circle cx="32" cy="32" r="4" fill="#fff"/></svg>';
    const xs = t.map((p) => p[0]), ys = t.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const k = Math.cos(((y0 + y1) / 2) * Math.PI / 180) || 1, w = Math.max((x1 - x0) * k, 1e-6), h = Math.max(y1 - y0, 1e-6), sc = 44 / Math.max(w, h), ox = 32 - ((x0 + x1) / 2 - x0) * k * sc, oy = 32 + ((y0 + y1) / 2 - y0) * sc;
    const P = t.map((p) => [ox + (p[0] - x0) * k * sc, oy - (p[1] - y0) * sc].map((v) => v.toFixed(1)));
    return '<svg viewBox="0 0 64 64" aria-hidden="true">' + bg + '<polyline points="' + P.map((p) => p.join(',')).join(' ') + '" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<circle cx="' + P[0][0] + '" cy="' + P[0][1] + '" r="3.6" fill="#252b33" stroke="#fff" stroke-width="2"/></svg>';
  }
  const dateOf = (at) => { try { return new Date(at).toLocaleDateString('en-US', { month: 'short', day: '2-digit' }); } catch (_) { return ''; } };

  /* ---------- page 3: one ride ---------- */
  const fmtDist = (m) => (km() ? (m / 1000).toFixed(1) + ' km' : (m / MI).toFixed(1) + ' mi');
  const fmtDur = (s) => (s ? Math.floor(s / 3600) + 'h ' + Math.floor((s % 3600) / 60) + 'm' : '—');
  const fmtSpd = (v) => (v ? (km() ? (v * 3.6).toFixed(1) + ' km/h' : (v * 2.23694).toFixed(1) + ' mph') : '—');
  const fmtEl = (g) => (g ? (km() ? Math.round(g).toLocaleString('en-US') + ' m' : Math.round(g * 3.28084).toLocaleString('en-US') + ' ft') : '—');
  const SI = {
    dist: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="6" cy="19" r="2"/><circle cx="18" cy="5" r="2"/><path d="M8 19h7a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h7"/></svg>',
    time: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    speed: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 16a8 8 0 1 1 16 0"/><path d="m12 16 4-5"/></svg>',
    elev: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M2 20 9 8l4 6 3-4 6 10z"/></svg>'
  };
  // where to share: three sites take a link and text on the web; the rest go through the phone's own share sheet with a picture of the ride
  const SHARE = [
    ['facebook', 'Facebook', '#1877f2', '<path fill="#fff" d="M13.6 22v-8.2h2.8l.45-3.3H13.6V8.4c0-.95.28-1.6 1.66-1.6h1.76V3.86c-.3-.04-1.36-.13-2.58-.13-2.56 0-4.3 1.56-4.3 4.42v2.35H7.2v3.3h2.94V22z"/>'],
    ['x', 'X', '#000', '<path fill="#fff" d="M17.8 3h3.1l-6.8 7.8 8 10.2h-6.3l-4.9-6.4L5.3 21H2.2l7.3-8.3L1.9 3h6.4l4.4 5.9zm-1.1 16.2h1.7L7.4 4.7H5.6z"/>'],
    ['linkedin', 'LinkedIn', '#0a66c2', '<path fill="#fff" d="M6.9 8.8H3.6V20h3.3zM5.3 3.6a1.9 1.9 0 1 0 0 3.8 1.9 1.9 0 0 0 0-3.8zM20.4 13.6c0-3-1.6-4.9-4.3-4.9-1.5 0-2.5.8-2.9 1.6V8.8H10V20h3.3v-5.6c0-1.5.3-2.9 2.1-2.9s1.8 1.7 1.8 3V20h3.3z"/>'],
    ['pinterest', 'Pinterest', '#e60023', '<path fill="#fff" d="M12.3 2C6.8 2 4 5.9 4 9.2c0 2 .8 3.8 2.4 4.4.3.1.5 0 .6-.3l.2-.9c.1-.3 0-.4-.2-.7-.5-.6-.8-1.3-.8-2.4 0-3 2.3-5.8 5.9-5.8 3.2 0 5 2 5 4.6 0 3.5-1.5 6.4-3.8 6.4-1.3 0-2.2-1-1.9-2.3.4-1.5 1-3.1 1-4.2 0-1-.5-1.8-1.6-1.8-1.3 0-2.3 1.3-2.3 3.1 0 1.1.4 1.9.4 1.9l-1.5 6.4c-.4 1.9-.1 4.2 0 4.4l.2.1c.1-.2 1.4-1.8 1.9-3.4l.7-2.8c.4.7 1.4 1.3 2.5 1.3 3.3 0 5.6-3 5.6-7.1C19.9 4.8 17 2 12.3 2z"/>'],
    ['youtube', 'YouTube', '#ff0000', '<path fill="#fff" d="M9.8 15.5V8.5l6 3.5z"/>'],
    ['tiktok', 'TikTok', '#000', '<path fill="#25f4ee" d="M15.6 3c.3 2.3 1.6 3.7 3.9 3.9v2.6c-1.3.1-2.5-.3-3.9-1.1v5.1c0 6.5-7.1 8.5-10 3.8-1.9-3 .7-8.3 6.4-7.7v2.8c-.4.1-.9.2-1.3.3-1.3.4-2 1.2-1.8 2.6.4 2.8 5.5 3.6 5.1-1.8V3z" transform="translate(-.6 -.4)"/><path fill="#fe2c55" d="M15.6 3c.3 2.3 1.6 3.7 3.9 3.9v2.6c-1.3.1-2.5-.3-3.9-1.1v5.1c0 6.5-7.1 8.5-10 3.8-1.9-3 .7-8.3 6.4-7.7v2.8c-.4.1-.9.2-1.3.3-1.3.4-2 1.2-1.8 2.6.4 2.8 5.5 3.6 5.1-1.8V3z" transform="translate(.6 .4)"/><path fill="#fff" d="M15.6 3c.3 2.3 1.6 3.7 3.9 3.9v2.6c-1.3.1-2.5-.3-3.9-1.1v5.1c0 6.5-7.1 8.5-10 3.8-1.9-3 .7-8.3 6.4-7.7v2.8c-.4.1-.9.2-1.3.3-1.3.4-2 1.2-1.8 2.6.4 2.8 5.5 3.6 5.1-1.8V3z"/>']
  ];
  function ridePage(r, i, n) {
    const row = (ic, k, v) => '<li><span class="pc-si">' + SI[ic] + '</span><span>' + k + '</span><b>' + v + '</b></li>';
    return '<div class="pc-page pc-ride" data-p="2"><h3 class="pc-h">RIDE LOG</h3><p class="pc-rsub">' + esc(r.name || 'Ride') + ' · ' + esc(dateOf(r.at)) + (n > 1 ? '<span class="pc-rnav"><button type="button" data-pc="rprev" aria-label="Newer ride"' + (i <= 0 ? ' disabled' : '') + '>‹</button><button type="button" data-pc="rnext" aria-label="Older ride"' + (i >= n - 1 ? ' disabled' : '') + '>›</button></span>' : '') + '</p>' +
      '<div class="pc-rgrid"><div class="pc-tile pc-big">' + tile(r.t) + '</div><ul class="pc-rstats">' + row('dist', 'Distance', fmtDist(r.m || 0)) + row('time', 'Duration', fmtDur(r.s)) + row('speed', 'Avg Speed', fmtSpd(r.v)) + row('elev', 'Elevation', fmtEl(r.g)) + '</ul></div>' +
      '<textarea class="pc-notes" data-i="' + i + '" maxlength="280" rows="2" placeholder="Add ride notes…" aria-label="Ride notes">' + esc(r.note || '') + '</textarea>' +
      '<div class="pc-share"><span>Share on social media</span><div>' + SHARE.map(([id, name, bg, path]) => '<button type="button" data-pc="share" data-s="' + id + '" style="background:' + bg + '" aria-label="Share on ' + name + '"><svg viewBox="0 0 24 24" aria-hidden="true">' + (id === 'youtube' ? '<rect x="2" y="5" width="20" height="14" rx="4" fill="#ff0000"/>' : '') + path + '</svg></button>').join('') + '</div></div></div>';
  }
  // a picture of the ride for the share sheet: the cover colour, the line ridden, the numbers
  function rideImage(r, c) {
    return new Promise((res) => {
      try {
        const W = 1080, H = 1350, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
        const cover = /^#[0-9a-f]{6}$/i.test((c && c.cover) || '') ? c.cover : COVERS[0];
        g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H); g.fillStyle = cover; g.fillRect(0, 0, W, 300);
        g.fillStyle = inkOn(cover); g.font = '800 64px "Exo 2", sans-serif'; g.fillText(String((c && c.display_name) || 'Rider'), 70, 130);
        g.font = '600 38px "Exo 2", sans-serif'; g.fillText((r.name || 'Ride') + ' · ' + dateOf(r.at), 70, 200);
        g.fillStyle = '#252b33'; g.beginPath(); (g.roundRect ? g.roundRect(70, 360, 940, 600, 40) : g.rect(70, 360, 940, 600)); g.fill();
        const t = r.t; if (t && t.length > 1) {
          const xs = t.map((p) => p[0]), ys = t.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), k = Math.cos(((y0 + y1) / 2) * Math.PI / 180) || 1;
          const sc = Math.min(800 / Math.max((x1 - x0) * k, 1e-6), 480 / Math.max(y1 - y0, 1e-6)), cx = 540, cy = 660, mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
          const P = t.map((p) => [cx + (p[0] - mx) * k * sc, cy - (p[1] - my) * sc]);
          g.strokeStyle = '#fff'; g.lineWidth = 14; g.lineCap = g.lineJoin = 'round'; g.beginPath(); P.forEach((p, j) => (j ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.stroke();
          g.fillStyle = '#252b33'; g.beginPath(); g.arc(P[0][0], P[0][1], 16, 0, 7); g.fill(); g.lineWidth = 8; g.stroke();
        }
        const stats = [['Distance', fmtDist(r.m || 0)], ['Duration', fmtDur(r.s)], ['Avg speed', fmtSpd(r.v)], ['Elevation', fmtEl(r.g)]];
        stats.forEach(([k2, v], j) => { const x = 70 + (j % 2) * 480, y = 1050 + Math.floor(j / 2) * 120; g.fillStyle = '#7d7d7d'; g.font = '600 32px "Exo 2", sans-serif'; g.fillText(k2, x, y); g.fillStyle = '#0b0b0b'; g.font = '800 52px "Exo 2", sans-serif'; g.fillText(v, x, y + 58); });
        g.fillStyle = '#9a9a9a'; g.font = '600 30px "Exo 2", sans-serif'; g.fillText('Ridden with Ridanza · ridanza-r1.vercel.app', 70, 1310);
        cv.toBlob((b) => res(b), 'image/png');
      } catch (_) { res(null); }
    });
  }
  const APP = 'https://ridanza-r1.vercel.app/';
  C.share = async (site, r, c) => {
    const text = 'Rode ' + fmtDist(r.m || 0) + (r.s ? ' in ' + fmtDur(r.s) : '') + (r.name ? ' (' + r.name + ')' : '') + ' with Ridanza.';
    const open = (u) => { const w = window.open(u, '_blank', 'noopener,noreferrer'); if (!w) location.href = u; };
    if (site === 'facebook') return open('https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(APP) + '&quote=' + encodeURIComponent(text));
    if (site === 'x') return open('https://x.com/intent/post?text=' + encodeURIComponent(text) + '&url=' + encodeURIComponent(APP));
    if (site === 'linkedin') return open('https://www.linkedin.com/sharing/share-offsite/?url=' + encodeURIComponent(APP));
    // Pinterest, YouTube and TikTok post pictures and videos from the phone: the share sheet with the ride's picture
    const blob = await rideImage(r, c), file = blob && typeof File === 'function' ? new File([blob], 'viciniti-ride.png', { type: 'image/png' }) : null;
    try { if (file && navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], text, title: 'My ride' }); return 'sheet'; } } catch (e) { if (e && e.name === 'AbortError') return 'cancel'; }
    // no share sheet (a computer): save the picture, to post from the site
    if (blob) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'viciniti-ride.png'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); toast('Picture of your ride saved. Post it from ' + ({ pinterest: 'Pinterest', youtube: 'YouTube', tiktok: 'TikTok' }[site] || 'the app') + '.', 4200); return 'saved'; }
  };

  /* ---------- drawing it ---------- */
  function html(c) {
    const cover = /^#[0-9a-f]{6}$/i.test(c.cover || '') ? c.cover : COVERS[0], ink = inkOn(cover), ls = c.links || {}, any = Object.keys(ls).length > 0;
    const soc = Object.keys(SITES).map((k) => (ls[k]
      ? '<a href="' + esc(SITES[k].url + encodeURIComponent(ls[k])) + '" target="_blank" rel="noopener noreferrer" aria-label="' + esc(SITES[k].name + ': ' + ls[k]) + '">' + ICON[k] + '</a>'
      : c.own && !any ? '<button type="button" class="off" data-pc="links" aria-label="Add your ' + esc(SITES[k].name) + '">' + ICON[k] + '</button>' : '')).join('');
    const init = esc((String(c.display_name || 'R').trim()[0] || 'R').toUpperCase());
    const act = c.own ? (C.editing ? '<button type="button" class="pc-act on" data-pc="cancel">Cancel</button>' : '<button type="button" class="pc-act" data-pc="edit">Edit</button>')
      : c.can_follow || c.i_follow ? '<button type="button" class="pc-act' + (c.i_follow ? ' on' : '') + '" data-pc="follow" aria-pressed="' + (c.i_follow ? 'true' : 'false') + '">' + (c.i_follow ? 'Following' : 'Follow') + '</button>' : '';
    const handle = c.handle ? '<span>@' + esc(c.handle) + '</span>' : c.own ? '<button type="button" data-pc="handle">Add a username</button>' : '';
    const bio = c.bio ? '<p class="pc-bio">' + esc(c.bio) + '</p>' : c.own ? '<p class="pc-bio empty"><button type="button" data-pc="bio">Add a short bio so riders know who you are.</button></p>' : '';
    const stat = (k, n, w) => (c.own && C.db === true ? '<button type="button" data-pc="' + k + '"><b>' + fmtN(n) + '</b>' + w + '</button>' : '<span><b>' + fmtN(n) + '</b>' + w + '</span>');
    // following only exists once the database script is in place; until then the counts would be an invented zero
    const stats = C.db === true ? '<div class="pc-stats">' + stat('following', c.following, 'Following') + stat('followers', c.followers, 'Followers') + '</div>' : '';
    // distance logged: mine from the ride log; another rider's once the database script is in place
    const st = c.own ? C.stats() : c.meters != null ? { m: +c.meters || 0, n: +c.rides || 0, l: +c.led || 0, top: +c.longest || 0 } : null;
    const miles = st ? '<div class="pc-miles"><b>' + distNum(st.m) + '</b><small>' + (km() ? 'Km Logged' : 'Miles Logged') + '</small></div>' : '';
    const aff = c.affiliation ? '<p class="pc-aff">Affiliation: <span>' + esc(c.affiliation) + '</span>' + (c.verified ? ICON.verified : '') + '</p>' : c.own ? '<p class="pc-aff empty"><button type="button" data-pc="aff">Add your club or affiliation</button></p>' : '';
    const pages = ['<div class="pc-page" data-p="0"><h2 class="pc-name"><span>' + esc(c.display_name || 'Rider') + '</span>' + (c.verified ? ICON.verified : '') + '</h2>' +
      '<div class="pc-handle">' + handle + (c.follows_me && !c.own ? '<span class="pc-fy">Follows you</span>' : '') + '</div>' + bio + aff + stats + '</div>'];
    if (st) {
      const log = c.own ? rideLog().slice(0, 4) : null;
      const rl = c.own ? '<h3 class="pc-h">RIDE LOG</h3>' + (log.length ? '<div class="pc-log">' + log.map((r, i) => '<figure><button type="button" class="pc-tile" data-pc="ride" data-i="' + i + '" aria-label="Ride on ' + esc(dateOf(r.at)) + ': details">' + tile(r.t) + '</button><figcaption>' + esc(dateOf(r.at)) + '</figcaption></figure>').join('') + '</div>'
        : '<p class="pc-none">Your rides show here after your first ride.</p>') : '';
      const all = c.own ? rideLog() : [], one = all[Math.min(C.sel, all.length - 1)];
      if (one) pages.push(ridePage(one, Math.min(C.sel, all.length - 1), all.length));
      pages.splice(1, 0, '<div class="pc-page" data-p="1">' + rl + '<h3 class="pc-h">ACCOLADES</h3><div class="pc-acc">' + accolades(st).map((a) => '<figure class="' + (a.on ? 'on' : 'off') + '" title="' + esc(a.name + (a.on ? '' : ' (not yet)')) + '">' + BADGE[a.icon] + '<figcaption>' + esc(a.name) + '</figcaption></figure>').join('') + '</div></div>');
    }
    const dots = pages.length > 1 ? '<div class="pc-dots" role="tablist">' + pages.map((_, i) => '<button type="button" role="tab" data-pc="dot" data-i="' + i + '" aria-label="Page ' + (i + 1) + ' of ' + pages.length + '"' + (i === 0 ? ' class="on" aria-selected="true"' : ' aria-selected="false"') + '></button>').join('') + '</div>' : '';
    return '<div class="pc-cover">' + (c.own ? '<button type="button" class="pc-cam" data-pc="photo" aria-label="Change your picture and cover colour">' + ICON.camera + '</button>' : '') + '<div class="pc-right"><div class="pc-soc">' + soc + '</div>' + miles + '</div></div>' +
      '<span class="av pc-av" style="' + esc(avStyle(c.avatar)) + (c.avatar == null ? ';background-color:#0b0b0b' : '') + '" aria-hidden="true">' + (c.avatar == null ? init : '') + '</span>' +
      '<div class="pc-pages">' + pages.join('') + '</div><div class="pc-foot">' + act + '</div>' + dots;
  }
  // which page is showing follows the swipe (and the dots move the carousel)
  function pager(el) {
    const box = $('.pc-pages', el); if (!box || box._pg) return; box._pg = 1;
    const fit = () => { const pg = box.children[el._page || 0]; if (pg) box.style.height = pg.offsetHeight + 'px'; };
    box._fit = fit; requestAnimationFrame(fit);
    const mark = () => { const i = Math.round(box.scrollLeft / Math.max(1, box.clientWidth)); el._page = i; fit(); $$('.pc-dots button', el).forEach((b, j) => { b.classList.toggle('on', i === j); b.setAttribute('aria-selected', i === j ? 'true' : 'false'); }); };
    box.addEventListener('scroll', () => { clearTimeout(box._t); box._t = setTimeout(mark, 60); }, { passive: true });
  }
  C.page = (el, i) => { const box = $('.pc-pages', el); if (!box) return; el._page = i; box._fit && box._fit(); box.scrollTo({ left: i * box.clientWidth, behavior: 'smooth' }); };
  function draw(el, c) { if (!el) return; const cover = /^#[0-9a-f]{6}$/i.test(c.cover || '') ? c.cover : COVERS[0], pg = el._page || 0; el.style.setProperty('--pc-cover', cover); el.style.setProperty('--pc-ink', inkOn(cover)); el.innerHTML = html(c); el._card = c; pager(el);
    // a redraw (typing in the form) keeps the page that was showing
    if (pg) { const box = $('.pc-pages', el); if (box) { box.scrollLeft = pg * box.clientWidth; box._fit && box._fit(); $$('.pc-dots button', el).forEach((b, j) => b.classList.toggle('on', j === pg)); } } }
  C.html = html;

  /* ---------- my own card, on the PROFILE screen ---------- */
  const mine = () => $('#pc-me');
  // the form's values, as they would be saved; error: what is wrong, in words
  function read() {
    const g = (id) => { const e = document.getElementById(id); return e ? e.value.trim() : ''; };
    const handle = g('pf-handle').replace(/^@+/, '').toLowerCase(), bio = g('pf-bio').replace(/\s+\n/g, '\n').slice(0, BIO_MAX), links = {}; let error = '';
    if (handle && !HANDLE.test(handle)) error = 'Username: 3 to 20 letters, numbers, dots or underscores.';
    for (const k in SITES) {
      let v = g(SITES[k].field); if (!v) continue;
      // a pasted address or "@name" is taken as the name
      v = v.replace(/^https?:\/\/[^/]+\//i, '').replace(/^@+/, '').replace(/[/?#].*$/, '').trim();
      if (!SITES[k].ok.test(v)) { error = error || SITES[k].name + ': enter your username only.'; continue; }
      links[k] = v;
    }
    const on = $('#pf-covers button.on'), affiliation = g('pf-aff').replace(/\s+/g, ' ').slice(0, 60);
    return { handle: handle || null, bio: bio || null, links, cover: on ? on.dataset.c : null, affiliation: affiliation || null, error };
  }
  function preview() {
    const el = mine(); if (!el) return; const r = read(), c = Object.assign({}, el._card || ownLocal());
    c.display_name = ($('#pf-name') && $('#pf-name').value.trim()) || 'Rider'; if (S.pfAv !== undefined) c.avatar = S.pfAv;
    c.handle = r.handle && HANDLE.test(r.handle) ? r.handle : null; c.bio = r.bio; c.links = r.links; c.cover = r.cover; c.affiliation = r.affiliation;
    draw(el, c); const n = $('#pf-bio-n'), b = $('#pf-bio'); if (n && b) n.textContent = b.value.length + ' / ' + BIO_MAX;
  }
  // called by js/app.js each time the PROFILE screen opens
  C.fill = () => {
    const el = mine(); if (!el) return; const c = ownLocal(); C.edit(false, true); el._page = 0; C.sel = 0; draw(el, c);
    const set = (id, v) => { const e = document.getElementById(id); if (e) e.value = v || ''; };
    set('pf-handle', c.handle); set('pf-bio', c.bio); set('pf-aff', c.affiliation);
    if (C.stats().m > 0 && !(S.user && S.user.user_metadata && S.user.user_metadata.stats)) syncStats();   // the first time: my totals go with my account
    for (const k in SITES) set(SITES[k].field, c.links[k]);
    const box = $('#pf-covers'); if (box && !box.dataset.built) { box.dataset.built = '1'; box.innerHTML = COVERS.map((h) => '<button type="button" data-c="' + h + '" style="background:' + h + '" aria-label="Cover colour ' + h + '"></button>').join('');
      $$('button', box).forEach((b) => (b.onclick = () => { $$('button', box).forEach((x) => x.classList.toggle('on', x === b)); preview(); })); }
    const cv = (c.cover || COVERS[0]).toLowerCase(); $$('#pf-covers button').forEach((b) => b.classList.toggle('on', b.dataset.c === cv));
    preview();
    // the counts and anything changed on another phone
    C.load(c.id).then((d) => { if (mine() && document.body.contains(el) && S.user && S.user.id === d.id) { el._card = d; preview(); } });
  };
  // for js/app.js when SAVE is tapped: the card's fields, or null when one of them is wrong (the reason is shown)
  C.fields = () => { const r = read(), err = $('#pf-err'); if (r.error) { if (err) { err.textContent = r.error; err.scrollIntoView({ block: 'center' }); } return null; } return { handle: r.handle, bio: r.bio, links: r.links, cover: r.cover, affiliation: r.affiliation }; };
  // the database has no room for them yet: keep them with my own account
  C.keepLocal = (f) => { try { if (S.user) { S.user.user_metadata = Object.assign({}, S.user.user_metadata, { card: f }); } const c = sb(); if (c && c.auth && c.auth.updateUser && !S.demo) setTimeout(() => { try { c.auth.updateUser({ data: { card: f } }).then(() => {}, () => {}); } catch (_) {} }, 0); } catch (_) {} };
  C.missing = missing;
  ['pf-name', 'pf-handle', 'pf-bio', 'pf-aff', 'pf-ig', 'pf-x', 'pf-fb'].forEach((id) => { const e = document.getElementById(id); if (e) e.addEventListener('input', preview); });
  const av = $('#pf-avatars'); if (av) av.addEventListener('click', () => setTimeout(preview, 0));
  // open the profile at one field (a flow that needs just that: the emergency contact, the rider's phone number)
  C.to = (id) => { C.edit(true); setTimeout(() => toField(id, true), 520); };
  /* EDIT: the form under the card (and SAVE) show only while editing. CANCEL puts the saved values back.
     Opening the profile always starts on the card. */
  C.editing = false;
  C.edit = (on, quiet) => {
    on = !!on; const sec = $('[data-screen=profile]'); if (sec) sec.classList.toggle('pf-editing', on);
    if (C.editing === on) return; C.editing = on; if (quiet) return;
    if (!on) { C.fill(); return; }
    const el = mine(); if (el) draw(el, el._card || ownLocal());
  };
  const toField = (id, focus) => { const e = document.getElementById(id); if (!e) return; try { e.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (_) { e.scrollIntoView(); } if (focus && e.focus && /INPUT|TEXTAREA/.test(e.tagName)) setTimeout(() => { try { e.focus({ preventScroll: true }); } catch (_) {} }, 350); };

  /* ---------- another rider's card, and my lists: over the screen ---------- */
  let ov = null, lastFocus = null;
  function overlay() {
    if (ov) return ov;
    ov = document.createElement('div'); ov.id = 'pc-ov'; ov.className = 'pc-ov'; ov.hidden = true; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'Rider profile');
    ov.innerHTML = '<div class="pc" id="pc-pop"></div>'; document.body.appendChild(ov);
    ov.addEventListener('click', (e) => { if (e.target === ov) C.close(); });
    return ov;
  }
  const X = '<button type="button" class="pc-x" data-pc="close" aria-label="Close">✕</button>';
  function show() { const o = overlay(); if (o.hidden) { lastFocus = document.activeElement; o.hidden = false; document.body.classList.add('pc-open'); } const x = $('.pc-x', o); if (x) x.focus(); }
  C.close = () => { if (!ov || ov.hidden) return; ov.hidden = true; document.body.classList.remove('pc-open'); try { lastFocus && lastFocus.focus && lastFocus.focus(); } catch (_) {} };
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && ov && !ov.hidden) { e.preventDefault(); C.close(); } });
  C.open = async (uid) => {
    if (!uid) return; if (uid === meId()) { C.close(); try { V.go('profile'); } catch (_) {} return; }
    const pop = $('#pc-pop', overlay()); pop.className = 'pc'; draw(pop, otherLocal(uid)); pop.insertAdjacentHTML('afterbegin', X); show();
    const c = await C.load(uid); if (ov.hidden || (pop._card && pop._card.id !== uid)) return;
    draw(pop, c); pop.insertAdjacentHTML('afterbegin', X); const x = $('.pc-x', pop); if (x) x.focus();
  };
  C.list = async (kind) => {
    if (C.db !== true || !sb()) return; const followers = kind === 'followers';
    const pop = $('#pc-pop', overlay()); pop.className = 'pc'; pop._card = null; pop.style.removeProperty('--pc-cover');
    const frame = (inner) => { pop.innerHTML = X + '<div class="pc-list"><h3>' + (followers ? 'Followers' : 'Following') + '</h3>' + inner + '</div>'; };
    frame('<p class="pc-empty">Loading…</p>'); show();
    let rows = null; try { const { data, error } = await sb().rpc('rider_follows', { p_kind: followers ? 'followers' : 'following' }); if (!error && Array.isArray(data)) rows = data; } catch (_) {}
    if (ov.hidden) return;
    if (!rows) return frame('<p class="pc-empty">Could not load the list. Check your signal and try again.</p>');
    if (!rows.length) return frame('<p class="pc-empty">' + (followers ? 'Nobody follows you yet. Riders you share a ride with can follow you from your picture in the rider list.' : 'You are not following anyone yet. Tap a rider’s picture in a rider list to see their card and follow them.') + '</p>');
    frame('<ul>' + rows.map((r) => '<li><button type="button" class="pc-who" data-pc="who" data-id="' + esc(r.id) + '"><span class="av" style="' + esc(avStyle(r.avatar)) + '" aria-hidden="true">' + (r.avatar == null ? esc((String(r.display_name || 'R')[0] || 'R').toUpperCase()) : '') + '</span>' +
      '<span><b>' + esc(r.display_name || 'Rider') + (r.verified ? ICON.verified : '') + '</b>' + (r.handle ? '<small>@' + esc(r.handle) + '</small>' : '') + '</span></button>' +
      (r.can_follow || r.i_follow ? '<button type="button" class="pc-act' + (r.i_follow ? ' on' : '') + '" data-pc="rowfollow" data-id="' + esc(r.id) + '" aria-pressed="' + (r.i_follow ? 'true' : 'false') + '">' + (r.i_follow ? 'Following' : 'Follow') + '</button>' : '') + '</li>').join('') + '</ul>');
    const x = $('.pc-x', pop); if (x) x.focus();
  };

  /* ---------- follow / unfollow ---------- */
  C.follow = async (uid, on) => {
    const c = sb(), me = meId(); if (!c || !me || !isId(uid) || uid === me || S.demo) return false;
    try {
      const { error } = on ? await c.from('follows').insert({ follower: me, followee: uid }) : await c.from('follows').delete().eq('follower', me).eq('followee', uid);
      if (error && !(on && /23505|duplicate/i.test((error.code || '') + ' ' + (error.message || '')))) { toast(on ? 'Could not follow. You can follow riders you have shared a ride with.' : 'Could not unfollow. Try again.'); return false; }
      return true;
    } catch (_) { toast('No signal. Try again.'); return false; }
  };
  const setBtn = (b, on) => { b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); b.textContent = on ? 'Following' : 'Follow'; };

  /* ---------- taps ---------- */
  document.addEventListener('click', async (e) => {
    const t = e.target.closest ? e.target.closest('[data-pc]') : null;
    if (t) {
      const k = t.dataset.pc, card = t.closest('.pc'), c = card && card._card;
      if (k === 'close') return C.close();
      if (k === 'dot') return C.page(card, +t.dataset.i || 0);
      if (k === 'ride' || k === 'rprev' || k === 'rnext') { C.sel = k === 'ride' ? +t.dataset.i || 0 : Math.max(0, C.sel + (k === 'rnext' ? 1 : -1)); card._page = 2; draw(card, card._card || ownLocal()); return C.page(card, 2); }
      if (k === 'share') { const log = rideLog(), r = log[Math.min(C.sel, log.length - 1)]; if (r) C.share(t.dataset.s, r, card._card); return; }
      if (k === 'cancel') return C.edit(false);
      const f = { edit: 'pf-name', photo: 'pf-avatars', handle: 'pf-handle', bio: 'pf-bio', aff: 'pf-aff', links: 'pf-ig' }[k];
      if (f) { C.edit(true); return setTimeout(() => toField(f), 60); }
      if (k === 'following' || k === 'followers') return C.list(k);
      if (k === 'who') return C.open(t.dataset.id);
      if (k === 'follow' && c && !t.disabled) {
        const on = !c.i_follow; t.disabled = true; setBtn(t, on);   // shown at once, put back if it did not go through
        const ok = await C.follow(c.id, on); t.disabled = false;
        if (!ok) return setBtn(t, !on);
        c.i_follow = on; c.followers = Math.max(0, (+c.followers || 0) + (on ? 1 : -1)); if (card._card === c) { draw(card, c); card.insertAdjacentHTML('afterbegin', X); }
        try { V.fx && V.fx('tap'); } catch (_) {}
        return;
      }
      if (k === 'rowfollow' && !t.disabled) { const on = t.getAttribute('aria-pressed') !== 'true'; t.disabled = true; setBtn(t, on); const ok = await C.follow(t.dataset.id, on); t.disabled = false; if (!ok) setBtn(t, !on); return; }
      return;
    }
    // a rider's picture in a list opens their card
    const a = e.target.closest ? e.target.closest('[data-card]') : null;
    if (a && a.dataset.card) { e.preventDefault(); e.stopPropagation(); C.open(a.dataset.card); }
  });
  let noteT = 0; const noteSave = (e) => { const n = e.target; if (!n.classList || !n.classList.contains('pc-notes')) return; clearTimeout(noteT); noteT = setTimeout(() => C.note(+n.dataset.i || 0, n.value), e.type === 'input' ? 600 : 0); };
  document.addEventListener('input', noteSave); document.addEventListener('focusout', noteSave);
  document.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.dataset && e.target.dataset.card) { e.preventDefault(); C.open(e.target.dataset.card); } });
  if ($('[data-screen=profile].active') || (window.UI2 && UI2.screen === 'profile')) { try { C.fill(); } catch (_) {} }
})();
