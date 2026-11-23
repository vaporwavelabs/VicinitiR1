/* ===== RIDANZA ride roster (the top of ROLL CALL) =====
   ROLL OUT     the time left until the ride rolls out, counting down (or how long it has been rolling)
   RIDE ROSTER  a helmet for every rider: in colour on the left when PRESENT (checked in, inside the check-in radius, or
                answered the roll call), grey on the right when ABSENT. A rider's helmet is the one nearest their team's
                colour; with no teams the six colours are dealt out in turn. Tap a helmet for that rider's card.
   TEAMS        a button per team in its colour with present / total under it; tap it to jump to that team in the list.
   The helmets are the owner's artwork (helmets/*.png). The list of riders under it is the roll call as before. */
(function () {
  'use strict';
  const V = window.__V; if (!V || !V.S || window.Roster) return;
  const S = V.S, d = document;
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const R = window.Roster = { MAX: 12 };
  /* The helmets are the owner's artwork (cut from the roster design they supplied): six in colour for riders who are
     present, six from white to dark grey for riders who are absent. /helmets/<name>.png */
  const COLOURS = [['red', 0], ['orange', 28], ['yellow', 50], ['green', 120], ['cyan', 190], ['blue', 222]], ORDER = ['red', 'blue', 'cyan', 'green', 'yellow', 'orange'], GREYS = ['g1', 'g2', 'g3', 'g4', 'g5', 'g6'];
  const safe = (c) => (/^#[0-9a-f]{3,8}$/i.test(String(c || '')) ? c : '#8a8f9c');
  const hueOf = (hex) => { let h = String(hex || '').replace('#', ''); if (h.length === 3) h = h.split('').map((c) => c + c).join(''); const n = parseInt(h.slice(0, 6), 16); if (isNaN(n)) return null; const r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), dl = mx - mn; if (dl < 0.08) return null; let hu = mx === r ? ((g - b) / dl) % 6 : mx === g ? (b - r) / dl + 2 : (r - g) / dl + 4; return (hu * 60 + 360) % 360; };
  // the helmet nearest in colour to a team's colour (a purple team rides in blue, a pink one in red)
  R.nearest = (hex) => { const hu = hueOf(hex); if (hu == null) return null; let best = COLOURS[0], bd = 999; for (const c of COLOURS) { const dd = Math.min(Math.abs(hu - c[1]), 360 - Math.abs(hu - c[1])); if (dd < bd) { bd = dd; best = c; } } return best[0]; };
  R.helmet = (name, dim) => `<img class='ro-h${dim ? ' dim' : ''}' src='helmets/${name}.png' alt='' width='75' height='96' decoding='async'>`;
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
    for (const m of x.list) { const g = S.groups.get(m.subgroup_id); colorOf.set(m.user_id, (g && R.nearest(g.color)) || ORDER[own++ % ORDER.length]); }
    const here = x.list.filter(x.isIn), away = x.list.filter((m) => !x.isIn(m));
    const nameOf = (m) => (m.profile && m.profile.display_name) || 'Rider';
    const row = (ms, present) => { const show = ms.slice(0, R.MAX), more = ms.length - show.length;
      return show.map((m, i) => `<button type='button' class='ro-b' data-card='${esc(m.user_id)}' aria-label='${esc(nameOf(m))}, ${present ? 'present' : 'absent'}'>${R.helmet(present ? colorOf.get(m.user_id) : GREYS[i % GREYS.length], !present)}</button>`).join('') + (more > 0 ? `<span class='ro-more'>+${more}</span>` : '') || `<span class='ro-none'>${present ? 'NOBODY YET' : 'NOBODY'}</span>`; };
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
