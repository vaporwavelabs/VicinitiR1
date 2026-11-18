/* Viciniti ride invites (db/2026-11-18-ride-invites.sql).
   When a rider you follow sets up a new ride, it is announced to you (a push notification, and a note in the app),
   and it waits at the top of MY RIDES until you answer GOING, MAYBE or CAN'T MAKE IT.
   GOING or MAYBE puts you on the ride with that answer; CAN'T MAKE IT takes you off it again. You can change your mind. */
(function () {
  'use strict';
  const V = () => window.__V || {};
  const $ = (q) => document.querySelector(q);
  const esc = (s) => String(s ?? '').replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
  const SEEN = 'viciniti-invites-seen';
  const ANS = [['going', 'GOING'], ['maybe', 'MAYBE'], ['no', 'CAN’T MAKE IT']];
  const I = { list: [], ok: false, uid: null, busy: false, at: 0 };

  const seen = () => { try { return JSON.parse(localStorage.getItem(SEEN) || '[]'); } catch (_) { return []; } };
  const keepSeen = (ids) => { try { localStorage.setItem(SEEN, JSON.stringify(ids.slice(-100))); } catch (_) {} };
  const onRides = () => (document.querySelector('.screen.active') || {}).dataset?.screen === 'rides';
  const open = () => I.list.filter((r) => !r.answer);

  function when(r) {
    if (r.status === 'live') return 'RIDING NOW';
    if (!r.scheduled_at) return 'NOW';
    const d = new Date(r.scheduled_at);
    return d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }) + ' · ' + d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }

  // ---- fetch the invites (after sign-in, every few minutes, when MY RIDES opens, when the app comes back) ----
  I.load = async function () {
    const v = V(), S = v.S, sb = v.sb;
    if (!S || !S.user || S.demo || !sb || !sb.rpc) { I.list = []; paint(); return; }
    if (I.busy) return; I.busy = true; I.at = Date.now();
    try {
      const { data, error } = await sb.rpc('my_invites');
      if (error) { I.ok = false; I.list = []; } else { I.ok = true; I.list = Array.isArray(data) ? data : []; announce(); }
    } catch (_) { I.ok = false; } finally { I.busy = false; }
    paint();
  };

  // a note for each new invite this phone has not shown yet (MY RIDES itself needs no note)
  function announce() {
    const was = seen(), fresh = open().filter((r) => !was.includes(r.ride_id));
    if (!fresh.length) return;
    keepSeen(was.concat(fresh.map((r) => r.ride_id)));
    if (onRides()) return;
    const v = V(), r = fresh[0], t = fresh.length > 1 ? fresh.length + ' new rides from riders you follow. Open MY RIDES to answer.'
      : '🏍️ ' + (r.host_name || 'A rider you follow') + ' set up a ride: ' + r.name + '. Open MY RIDES to answer.';
    try { v.toast && v.toast(t, 6000); } catch (_) {}
  }

  // ---- the list at the top of MY RIDES, and the count on the home MY RIDES button ----
  function paint() {
    const n = open().length, b = $('#h-rides-n');
    if (b) { b.textContent = n > 9 ? '9+' : String(n); b.hidden = !n; }
    const hb = $('#h-rides'); if (hb) hb.setAttribute('aria-label', 'My rides' + (n ? ', ' + n + ' new ride invite' + (n > 1 ? 's' : '') : ''));
    pill();
    const el = $('#rides-invites'); if (!el) return;
    if (!I.list.length) { el.hidden = true; el.innerHTML = ''; return; }
    const v = V(), av = (a) => { try { return v.avStyle ? v.avStyle(a) : ''; } catch (_) { return ''; } };
    el.hidden = false;
    el.innerHTML = '<h3 class="inv-h">RIDES FROM RIDERS YOU FOLLOW' + (n ? ' <span class="inv-n">' + n + ' NEW</span>' : '') + '</h3>' + I.list.map((r) => {
      const counts = [(r.going || 0) + ' going', r.maybe ? r.maybe + ' maybe' : ''].filter(Boolean).join(' · ');
      return `<div class="inv-card${r.answer ? ' answered' : ''}" data-ride="${esc(r.ride_id)}">
        <div class="inv-top"><span class="av av-sm" data-card="${esc(r.host_id)}" role="button" tabindex="0" aria-label="Open ${esc(r.host_name || 'Rider')}’s profile" style="${av(r.host_avatar)}"></span>
          <span class="inv-who"><small>${r.answer ? 'RIDE FROM' : 'NEW RIDE FROM'}</small><b>${esc(r.host_name || 'Rider')}</b></span>${r.answer ? '' : '<span class="inv-new">NEW</span>'}</div>
        <div class="inv-name">${esc(r.name)}</div>
        <div class="inv-meta"><span>📅 ${esc(when(r))}</span>${r.meeting_label ? `<span>📍 ${esc(r.meeting_label)}</span>` : ''}</div>
        ${r.notes ? `<div class="inv-notes">${esc(r.notes)}</div>` : ''}
        <div class="inv-count">${esc(counts)}</div>
        <div class="inv-ans" role="group" aria-label="Your answer for ${esc(r.name)}">${ANS.map(([a, t]) => `<button type="button" class="inv-a inv-${a}${r.answer === a ? ' on' : ''}" data-a="${a}" aria-pressed="${r.answer === a}">${t}</button>`).join('')}</div>
        ${r.answer === 'going' || r.answer === 'maybe' ? '<button type="button" class="inv-open">OPEN RIDE ›</button>' : ''}
      </div>`;
    }).join('');
  }

  // ---- on the map at home (the bar is pulled down there): a pill that opens MY RIDES while an invite waits ----
  let pl = null;
  function pill() {
    const n = open().length, b = document.body;
    const show = n > 0 && !onRides() && (document.querySelector('.screen.active') || {}).dataset?.screen === 'home' && !b.classList.contains('riding') && !b.classList.contains('ui2-auth');
    if (!pl) {
      if (!show) return;
      pl = document.createElement('button'); pl.type = 'button'; pl.id = 'inv-pill';
      pl.onclick = () => { try { V().go('rides'); } catch (_) {} };
      b.appendChild(pl);
    }
    pl.hidden = !show; if (!show) return;
    const r = open()[0], t = n > 1 ? n + ' NEW RIDES' : 'NEW RIDE · ' + (r.host_name || 'RIDER').toUpperCase();
    if (pl.dataset.t !== t) { pl.dataset.t = t; pl.innerHTML = '<span aria-hidden="true">🏍️</span><b>' + esc(t) + '</b><small>ANSWER ›</small>'; pl.setAttribute('aria-label', (n > 1 ? n + ' new rides from riders you follow' : 'New ride from ' + (r.host_name || 'a rider you follow') + ': ' + r.name) + '. Open My rides to answer'); }
  }

  // ---- answering ----
  const SAID = { going: 'You’re going 👍 The host can see it.', maybe: 'Marked as maybe 🤔', no: 'Got it. You can’t make this one.' };
  I.answer = async function (id, a) {
    const v = V(), S = v.S, sb = v.sb, r = I.list.find((x) => x.ride_id === id);
    if (!r || !sb || !S || !S.user) return;
    if (r.answer === a) return;
    const before = r.answer;
    const card = document.querySelector('.inv-card[data-ride="' + id + '"]'); if (card) card.classList.add('busy');
    let error = null;
    try { ({ error } = await sb.rpc('answer_invite', { p_ride: id, p_answer: a })); } catch (e) { error = e; }
    if (card) card.classList.remove('busy');
    if (error) { const m = String(error.message || error); try { v.toast(/over/i.test(m) ? 'This ride is over.' : /network|fetch/i.test(m) ? 'No connection. Try again.' : 'Couldn’t send your answer (' + m + ')', 4000); } catch (_) {} return; }
    if (before === 'going') r.going = Math.max(0, (r.going || 0) - 1); if (before === 'maybe') r.maybe = Math.max(0, (r.maybe || 0) - 1);
    r.answer = a; if (a === 'going') r.going = (r.going || 0) + 1; if (a === 'maybe') r.maybe = (r.maybe || 0) + 1;
    paint(); try { v.toast(SAID[a], 3000); } catch (_) {}
    // tell the ride (the host hears it). "Joined" is said once, here, so opening the ride later does not say it again.
    try {
      const msg = a === 'going' ? { type: 'message', payload: { text: 'I’m in 👍', joined: !before } } : a === 'maybe' ? { type: 'message', payload: { text: 'Maybe. I’ll try to make it 🤔' } } : before ? { type: 'cancel', payload: {} } : null;
      if (a !== 'no') localStorage.setItem('joined:' + id, '1');
      if (msg) sb.from('ride_events').insert({ ride_id: id, user_id: S.user.id, type: msg.type, payload: msg.payload }).then(() => {}, () => {});
    } catch (_) {}
    try { if (onRides() && v.loadRides) v.loadRides(); } catch (_) {}
  };

  document.addEventListener('click', (e) => {
    const t = e.target.closest ? e.target : null; if (!t) return;
    const b = t.closest('.inv-a'), o = t.closest('.inv-open'), c = t.closest('.inv-card');
    if (b && c) { e.preventDefault(); I.answer(c.dataset.ride, b.dataset.a); }
    else if (o && c) { e.preventDefault(); const v = V(); try { v.enterRide && v.enterRide(c.dataset.ride, true); } catch (_) {} }
  });

  // after sign-in, every 3 minutes, and when the app comes back to the screen
  setInterval(() => { const S = V().S, u = S && S.user ? S.user.id : null; if (u !== I.uid) { I.uid = u; if (u) setTimeout(I.load, 1500); else { I.list = []; paint(); } } pill(); }, 1000);
  setInterval(() => { if (I.uid && document.visibilityState === 'visible') I.load(); }, 180000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && I.uid && Date.now() - I.at > 60000) I.load(); });

  I.paint = paint; I.open = open;
  window.Invites = I;
})();
