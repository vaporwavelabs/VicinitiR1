/* ===== RIDANZA ride roster (the top of ROLL CALL) =====
   ROLL OUT     the time left until the ride rolls out, counting down (or how long it has been rolling)
   RIDE ROSTER  a helmet for every rider: in colour on the left when PRESENT (checked in, inside the check-in radius, or
                answered the roll call), grey on the right when ABSENT. A rider's helmet takes their team's colour; with
                no teams each rider gets their own colour. Tap a helmet for that rider's card.
   TEAMS        a button per team in its colour with present / total under it; tap it to jump to that team in the list.
   The helmets are drawn here (one shape, any colour). The list of riders under it is the roll call as before. */
(function () {
  'use strict';
  const V = window.__V; if (!V || !V.S || window.Roster) return;
  const S = V.S, d = document;
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const R = window.Roster = { MAX: 12 };
  const OWN = ['#e53935', '#1e63d6', '#28b8d8', '#3cb34a', '#f2c318', '#f57c1f', '#a05bd6', '#e0569a'];   // riders with no team: a colour each
  const GREY = ['#f2f2f2', '#b9bcc2', '#9a9da3', '#83868c', '#5f6268', '#4a4d52'];
  const safe = (c) => (/^#[0-9a-f]{3,8}$/i.test(String(c || '')) ? c : '#8a8f9c');
  // a full-face helmet, side on: shell in the given colour, dark visor, a highlight
  R.helmet = (color, dim) => `<svg class='ro-h${dim ? ' dim' : ''}' viewBox='0 0 48 44' aria-hidden='true' focusable='false'><path d='M6 26C6 12.500 15 4 26 4c10.500 0 17.500 7.500 17.500 17.500 0 4-.800 8-2.200 11.500-1 2.500-3.200 4-5.900 4H13c-4 0-7-3-7-7z' fill='${safe(color)}' stroke='rgba(0,0,0,.45)' stroke-width='1.500'/><path d='M19 20.500c0-2.500 2-4.500 4.500-4.500H41c1.200 2.600 1.900 5.500 1.900 8.500 0 1.200-.1 2.300-.3 3.500H24c-2.800 0-5-2.200-5-5z' fill='#14161a'/><path d='M22 19.500c.5-1.200 1.500-2 3-2h11' fill='none' stroke='rgba(255,255,255,.35)' stroke-width='1.300' stroke-linecap='round'/><path d='M11 13c3-4 8-6.500 14-6.500' fill='none' stroke='rgba(255,255,255,.5)' stroke-width='2' stroke-linecap='round'/><path d='M12 33h24' stroke='rgba(0,0,0,.3)' stroke-width='1.500' stroke-linecap='round'/></svg>`;
  const fmt = (ms) => { const s = Math.max(0, Math.round(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return h ? h + ':' + String(m).padStart(2, '0') + ':' + String(x).padStart(2, '0') : String(m).padStart(2, '0') + ':' + String(x).padStart(2, '0'); };
  // what the big clock says
  R.clock = () => {
    const r = S.ride; if (!r) return { k: 'ROLL OUT', t: '--:--' };
    if (r.status === 'live') return { k: 'ROLLING', t: fmt(Date.now() - (S.startedAt || Date.now())), live: true };
    const at = r.scheduled_at ? Date.parse(r.scheduled_at) : 0; if (!at) return { k: 'ROLL OUT', t: 'READY', ready: true };
    const left = at - Date.now(); if (left <= 0) return { k: 'ROLL OUT', t: 'NOW', ready: true };
    if (left > 24 * 3600e3) return { k: 'ROLL OUT', t: new Date(at).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }).toUpperCase(), far: true };
    return { k: 'ROLL OUT IN', t: fmt(left) };
  };
  /* x: { teams: [{ g, rows }], list, isIn } from the roll call (js/app.js) */
  R.paint = (x) => {
    const scr = d.querySelector('.screen[data-screen=rollcall]'), list = d.getElementById('rc-list'); if (!scr || !list || !x) return;
    let el = d.getElementById('rc-roster');
    if (!el) { el = d.createElement('div'); el.id = 'rc-roster'; el.className = 'panel'; scr.insertBefore(el, scr.firstElementChild); scr.classList.add('has-roster'); }   // first thing in the sheet; it replaces the old ROLL CALL box
    const colorOf = new Map(); let own = 0;
    for (const m of x.list) { const g = S.groups.get(m.subgroup_id); colorOf.set(m.user_id, g ? safe(g.color) : OWN[own++ % OWN.length]); }
    const here = x.list.filter(x.isIn), away = x.list.filter((m) => !x.isIn(m));
    const nameOf = (m) => (m.profile && m.profile.display_name) || 'Rider';
    const row = (ms, present) => { const show = ms.slice(0, R.MAX), more = ms.length - show.length;
      return show.map((m, i) => `<button type='button' class='ro-b' data-card='${esc(m.user_id)}' aria-label='${esc(nameOf(m))}, ${present ? 'present' : 'absent'}'>${R.helmet(present ? colorOf.get(m.user_id) : GREY[Math.min(GREY.length - 1, i)], !present)}</button>`).join('') + (more > 0 ? `<span class='ro-more'>+${more}</span>` : '') || `<span class='ro-none'>${present ? 'NOBODY YET' : 'NOBODY'}</span>`; };
    const teams = (x.teams || []).filter((t) => t.rows.length && !t.flat), c = R.clock();
    el.innerHTML = `<div class='ro-clock${c.live ? ' live' : ''}' role='timer' aria-live='off'><small id='ro-k'>${esc(c.k)}</small><b id='ro-t'>${esc(c.t)}</b></div>`
      + `<div class='ro-title'>RIDE ROSTER <span>${here.length} OF ${x.list.length} HERE</span>${x.sub ? `<em>${esc(x.sub)}</em>` : ''}</div>`
      + `<div class='ro-sides'><div class='ro-side'><small>PRESENT</small><div class='ro-row' id='ro-present'>${row(here, true)}</div></div><div class='ro-side'><small>ABSENT</small><div class='ro-row' id='ro-absent'>${row(away, false)}</div></div></div>`
      + (teams.length > 1 || (teams.length === 1 && teams[0].g) ? `<div class='ro-teams' id='ro-teams'>${teams.map((t, i) => { const inN = t.rows.filter(x.isIn).length; return `<button type='button' class='ro-team${inN === t.rows.length ? ' all' : ''}' data-team='${i}' style='--tc:${t.g ? safe(t.g.color) : '#5b6068'}' aria-label='${esc(t.g ? t.g.name : 'No team')}: ${inN} of ${t.rows.length} here'><b>${esc(t.g ? t.g.name : 'No team')}</b><em>${String(inN).padStart(2, '0')}/${String(t.rows.length).padStart(2, '0')}</em></button>`; }).join('')}</div>` : '');
    el.onclick = (e) => { const b = e.target.closest('.ro-team'); if (!b) return; const hs = list.querySelectorAll('.rc-th'), h = hs[+b.dataset.team]; if (h) h.scrollIntoView({ block: 'start', behavior: 'smooth' }); };
    R.n = { here: here.length, away: away.length, teams: teams.length };
  };
  // the clock ticks by itself between repaints
  setInterval(() => { const t = d.getElementById('ro-t'); if (!t || d.visibilityState !== 'visible' || !d.querySelector('.screen.active[data-screen=rollcall]')) return; const c = R.clock(); if (t.textContent !== c.t) t.textContent = c.t; const k = d.getElementById('ro-k'); if (k && k.textContent !== c.k) k.textContent = c.k; }, 1000);
})();
