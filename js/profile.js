/* ===== VICINITI profile card =====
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
  const blank = (c) => !c || (!full(c.handle) && !full(c.bio) && !full(c.cover) && !Object.keys(cleanLinks(c.links)).length);
  function ownLocal() {
    // the copy kept with my account counts only while the profile itself holds none of these fields
    const p = S.profile || {}, m = blank(p) ? metaCard() : {}, pl = cleanLinks(p.links), ml = cleanLinks(m.links);
    return { id: meId(), own: true, display_name: p.display_name || 'Rider', avatar: p.avatar ?? null, handle: full(p.handle) ? p.handle : m.handle || null, bio: full(p.bio) ? p.bio : m.bio || null,
      links: Object.keys(pl).length ? pl : ml, cover: full(p.cover) ? p.cover : m.cover || null, verified: p.verified === true, followers: 0, following: 0 };
  }
  // The script is now in place and what I typed before it is still only with my account: move it into my profile, once,
  // so other riders see it. A username someone took in the meantime is left out (the rest still moves).
  let moved = false;
  async function moveIn(c) {
    if (moved || !c || blank(c)) return; moved = true;
    const row = { handle: c.handle || null, bio: c.bio || null, links: c.links || {}, cover: c.cover || null };
    try { let { error } = await sb().from('profiles').update(row).eq('id', meId());
      if (error && /profiles_handle_key|duplicate key/i.test(error.message || '')) { row.handle = null; ({ error } = await sb().from('profiles').update(row).eq('id', meId())); }
      if (!error) S.profile = Object.assign({}, S.profile, row); } catch (_) {}
  }
  function otherLocal(uid) {
    const m = S.members && S.members.get(uid), p = (m && m.profile) || {};
    return { id: uid, own: false, display_name: p.display_name || 'Rider', avatar: p.avatar ?? null, handle: p.handle || null, bio: p.bio || null, links: cleanLinks(p.links), cover: p.cover || null, verified: p.verified === true, followers: 0, following: 0 };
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
      if (own && blank(data) && !blank(base)) { for (const k of ['handle', 'bio', 'cover', 'links']) c[k] = base[k]; moveIn(c); }
      return c;
    } catch (_) { return base; }
  };

  /* ---------- drawing it ---------- */
  function html(c) {
    const cover = /^#[0-9a-f]{6}$/i.test(c.cover || '') ? c.cover : COVERS[0], ink = inkOn(cover), ls = c.links || {}, any = Object.keys(ls).length > 0;
    const soc = Object.keys(SITES).map((k) => (ls[k]
      ? '<a href="' + esc(SITES[k].url + encodeURIComponent(ls[k])) + '" target="_blank" rel="noopener noreferrer" aria-label="' + esc(SITES[k].name + ': ' + ls[k]) + '">' + ICON[k] + '</a>'
      : c.own && !any ? '<button type="button" class="off" data-pc="links" aria-label="Add your ' + esc(SITES[k].name) + '">' + ICON[k] + '</button>' : '')).join('');
    const init = esc((String(c.display_name || 'R').trim()[0] || 'R').toUpperCase());
    const act = c.own ? '<button type="button" class="pc-act" data-pc="edit">Edit profile</button>'
      : c.can_follow || c.i_follow ? '<button type="button" class="pc-act' + (c.i_follow ? ' on' : '') + '" data-pc="follow" aria-pressed="' + (c.i_follow ? 'true' : 'false') + '">' + (c.i_follow ? 'Following' : 'Follow') + '</button>' : '';
    const handle = c.handle ? '<span>@' + esc(c.handle) + '</span>' : c.own ? '<button type="button" data-pc="handle">Add a username</button>' : '';
    const bio = c.bio ? '<p class="pc-bio">' + esc(c.bio) + '</p>' : c.own ? '<p class="pc-bio empty"><button type="button" data-pc="bio">Add a short bio so riders know who you are.</button></p>' : '';
    const stat = (k, n, w) => (c.own && C.db === true ? '<button type="button" data-pc="' + k + '"><b>' + fmtN(n) + '</b>' + w + '</button>' : '<span><b>' + fmtN(n) + '</b>' + w + '</span>');
    // following only exists once the database script is in place; until then the counts would be an invented zero
    const stats = C.db === true ? '<div class="pc-stats">' + stat('following', c.following, 'Following') + stat('followers', c.followers, 'Followers') + '</div>' : '';
    return '<div class="pc-cover">' + (c.own ? '<button type="button" class="pc-cam" data-pc="photo" aria-label="Change your picture and cover colour">' + ICON.camera + '</button>' : '') + '<div class="pc-soc">' + soc + '</div></div>' +
      '<span class="av pc-av" style="' + esc(avStyle(c.avatar)) + (c.avatar == null ? ';background-color:#0b0b0b' : '') + '" aria-hidden="true">' + (c.avatar == null ? init : '') + '</span>' +
      '<div class="pc-body"><div class="pc-top">' + act + '</div>' +
      '<h2 class="pc-name"><span>' + esc(c.display_name || 'Rider') + '</span>' + (c.verified ? ICON.verified : '') + '</h2>' +
      '<div class="pc-handle">' + handle + (c.follows_me && !c.own ? '<span class="pc-fy">Follows you</span>' : '') + '</div>' + bio + stats + '</div>';
  }
  function draw(el, c) { if (!el) return; const cover = /^#[0-9a-f]{6}$/i.test(c.cover || '') ? c.cover : COVERS[0]; el.style.setProperty('--pc-cover', cover); el.style.setProperty('--pc-ink', inkOn(cover)); el.innerHTML = html(c); el._card = c; }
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
    const on = $('#pf-covers button.on');
    return { handle: handle || null, bio: bio || null, links, cover: on ? on.dataset.c : null, error };
  }
  function preview() {
    const el = mine(); if (!el) return; const r = read(), c = Object.assign({}, el._card || ownLocal());
    c.display_name = ($('#pf-name') && $('#pf-name').value.trim()) || 'Rider'; if (S.pfAv !== undefined) c.avatar = S.pfAv;
    c.handle = r.handle && HANDLE.test(r.handle) ? r.handle : null; c.bio = r.bio; c.links = r.links; c.cover = r.cover;
    draw(el, c); const n = $('#pf-bio-n'), b = $('#pf-bio'); if (n && b) n.textContent = b.value.length + ' / ' + BIO_MAX;
  }
  // called by js/app.js each time the PROFILE screen opens
  C.fill = () => {
    const el = mine(); if (!el) return; const c = ownLocal(); draw(el, c);
    const set = (id, v) => { const e = document.getElementById(id); if (e) e.value = v || ''; };
    set('pf-handle', c.handle); set('pf-bio', c.bio); for (const k in SITES) set(SITES[k].field, c.links[k]);
    const box = $('#pf-covers'); if (box && !box.dataset.built) { box.dataset.built = '1'; box.innerHTML = COVERS.map((h) => '<button type="button" data-c="' + h + '" style="background:' + h + '" aria-label="Cover colour ' + h + '"></button>').join('');
      $$('button', box).forEach((b) => (b.onclick = () => { $$('button', box).forEach((x) => x.classList.toggle('on', x === b)); preview(); })); }
    const cv = (c.cover || COVERS[0]).toLowerCase(); $$('#pf-covers button').forEach((b) => b.classList.toggle('on', b.dataset.c === cv));
    preview();
    // the counts and anything changed on another phone
    C.load(c.id).then((d) => { if (mine() && document.body.contains(el) && S.user && S.user.id === d.id) { el._card = d; preview(); } });
  };
  // for js/app.js when SAVE is tapped: the card's fields, or null when one of them is wrong (the reason is shown)
  C.fields = () => { const r = read(), err = $('#pf-err'); if (r.error) { if (err) { err.textContent = r.error; err.scrollIntoView({ block: 'center' }); } return null; } return { handle: r.handle, bio: r.bio, links: r.links, cover: r.cover }; };
  // the database has no room for them yet: keep them with my own account
  C.keepLocal = (f) => { try { if (S.user) { S.user.user_metadata = Object.assign({}, S.user.user_metadata, { card: f }); } const c = sb(); if (c && c.auth && c.auth.updateUser && !S.demo) setTimeout(() => { try { c.auth.updateUser({ data: { card: f } }).then(() => {}, () => {}); } catch (_) {} }, 0); } catch (_) {} };
  C.missing = missing;
  ['pf-name', 'pf-handle', 'pf-bio', 'pf-ig', 'pf-x', 'pf-fb'].forEach((id) => { const e = document.getElementById(id); if (e) e.addEventListener('input', preview); });
  const av = $('#pf-avatars'); if (av) av.addEventListener('click', () => setTimeout(preview, 0));
  // open the profile at one field (a flow that needs just that: the emergency contact, the rider's phone number)
  C.to = (id) => { setTimeout(() => toField(id), 520); };
  const toField = (id) => { const e = document.getElementById(id); if (!e) return; try { e.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (_) { e.scrollIntoView(); } if (e.focus && /INPUT|TEXTAREA/.test(e.tagName)) setTimeout(() => { try { e.focus({ preventScroll: true }); } catch (_) {} }, 350); };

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
      if (k === 'edit') return toField('pf-name');
      if (k === 'photo') return toField('pf-avatars');
      if (k === 'handle') return toField('pf-handle');
      if (k === 'bio') return toField('pf-bio');
      if (k === 'links') return toField('pf-ig');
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
  document.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.dataset && e.target.dataset.card) { e.preventDefault(); C.open(e.target.dataset.card); } });
  if ($('[data-screen=profile].active') || (window.UI2 && UI2.screen === 'profile')) { try { C.fill(); } catch (_) {} }
})();
