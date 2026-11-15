/* ===== Staggered roll-out for large group rides =====
   A big group leaving the meet spot all at once is how crashes and blocked lanes happen. When more riders are coming than
   one group holds (6 by default), the ride rolls out in waves:
   - As riders check in, the host's phone puts each one in the first wave that is not full yet (first come, first served).
     The first rider in a new wave becomes its sub-leader; the host leads wave 1. Riders already put in a group by hand
     are left where they are.
   - Waves fill one after the other, so the first wave to be complete is the first to roll out, then the next.
   - When the host slides to start, wave 1 gets the usual 10 s countdown. Every later wave sees a hold card
     (WAVE 2 OF 3 · ROLLS OUT IN 1:52 · LEADER DEE) and gets its own countdown when its turn comes, 2 minutes apart by default.
   - Riders who never checked in roll with the last wave.
   Only the host's phone writes (sub-groups and member rows, which the host may already change); everyone else reads. */
(function () {
  'use strict';
  const V = window.__V; if (!V || !V.S || window.Waves) return;
  const S = V.S, $ = (q, r) => (r || document).querySelector(q);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const sb = () => { try { return V.sb; } catch (_) { return null; } };
  const lsGet = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? d : v; } catch (_) { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} };
  const COLORS = ['#b6d64a', '#2f8cff', '#f2a81d', '#9b59ff', '#00c2c7', '#ff4fd8', '#e5322d', '#8a8f9c'];
  const WAVE_RE = /^WAVE (\d+)$/;
  const code = () => Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
  const meId = () => S.user && S.user.id;
  const amHost = () => !!S.ride && S.ride.host_id === meId();
  const preLive = () => !!S.ride && !['live', 'ended', 'cancelled'].includes(S.ride.status);
  const first = (id) => { try { return String(V.nameOf(id) || 'Rider').split(' ')[0]; } catch (_) { return 'Rider'; } };
  const say = (k, m) => { try { (V.cue || ((_, t) => V.say(t)))(k, m); } catch (_) {} };

  const W = window.Waves = { pending: new Set(), hold: null, busy: false };
  // the host's settings for this ride: riders per wave and minutes between waves
  W.cfg = () => Object.assign({ size: 6, gap: 2 }, S.ride ? lsGet('waves:' + S.ride.id, {}) : {});
  W.setCfg = (o) => { if (S.ride) lsSet('waves:' + S.ride.id, Object.assign(W.cfg(), o)); paintSet(); };

  const riders = () => [...S.members.values()].filter((m) => m.status !== 'left' && m.role !== 'spectator' && (m.rsvp || 'going') !== 'cancelled');
  const waves = () => [...S.groups.values()].filter((g) => WAVE_RE.test(g.name || '')).sort((a, b) => +WAVE_RE.exec(a.name)[1] - +WAVE_RE.exec(b.name)[1]);
  const inWave = (g) => [...S.members.values()].filter((m) => m.subgroup_id === g.id && m.status !== 'left');
  // waves are used once more riders are coming than one group holds
  W.active = () => !!S.ride && !S.solo && (waves().length > 1 || riders().length > W.cfg().size);

  /* ---------- the host's phone assigns riders as they check in ---------- */
  async function assign() {
    const db = sb(); if (!db || W.busy || !amHost() || !preLive() || S.demo || S.sim || !W.active()) return;
    W.busy = true;
    try {
      const size = Math.max(2, W.cfg().size), host = S.members.get(meId());
      // wave 1 is the host's own
      let list = waves();
      if (!list.length && host) {
        const { data, error } = await db.from('subgroups').insert({ ride_id: S.ride.id, name: 'WAVE 1', color: COLORS[0], code: code(), leader_id: meId() }).select().single();
        if (error || !data) return; S.groups.set(data.id, data); list = waves();
      }
      if (host && !host.subgroup_id && list[0]) { host.subgroup_id = list[0].id; await db.from('ride_members').update({ subgroup_id: list[0].id }).eq('ride_id', S.ride.id).eq('user_id', meId()); }
      // checked-in riders not in any group yet, first come first served
      const queue = riders().filter((m) => m.rsvp === 'checked_in' && !m.subgroup_id && m.user_id !== meId() && !W.pending.has(m.user_id))
        .sort((a, b) => (Date.parse(a.checked_in_at || '') || 0) - (Date.parse(b.checked_in_at || '') || 0));
      for (const m of queue) {
        let g = waves().find((x) => inWave(x).length < size), lead = false;
        if (!g) {
          const n = waves().length + 1;
          const { data, error } = await db.from('subgroups').insert({ ride_id: S.ride.id, name: 'WAVE ' + n, color: COLORS[(n - 1) % COLORS.length], code: code(), leader_id: m.user_id }).select().single();
          if (error || !data) break; S.groups.set(data.id, data); g = data; lead = true;
        }
        W.pending.add(m.user_id);
        const upd = lead ? { subgroup_id: g.id, role: 'subhost' } : { subgroup_id: g.id };
        const { error } = await db.from('ride_members').update(upd).eq('ride_id', S.ride.id).eq('user_id', m.user_id);
        W.pending.delete(m.user_id);
        if (error) break;
        Object.assign(m, upd);
        try { V.toast(first(m.user_id).toUpperCase() + ' → ' + g.name + (lead ? ' · LEADER' : ''), 2200); } catch (_) {}
      }
    } catch (e) { console.warn('[waves]', e); } finally { W.busy = false; }
  }
  W.assign = assign;
  setInterval(() => { try { assign(); } catch (_) {} }, 3000);

  /* ---------- the roll-out plan, sent with the start countdown ---------- */
  W.plan = () => { if (!W.active()) return null; const list = waves(); if (list.length < 2) return null; return { gap: Math.round(W.cfg().gap * 60000), order: list.map((g) => g.id) }; };
  // when my wave rolls out: wave k leaves (k-1) gaps after wave 1; riders in no wave (never checked in) go with the last one
  W.myIndex = (plan) => {
    if (!plan || !plan.order || !plan.order.length) return 0;
    const me = S.members.get(meId()); const i = me ? plan.order.indexOf(me.subgroup_id) : -1;
    if (i >= 0) return i;
    if (amHost() || (me && me.subgroup_id && S.groups.has(me.subgroup_id))) return 0;   // a hand-made group rolls with wave 1
    return plan.order.length - 1;
  };
  W.myTime = (at, plan) => at + W.myIndex(plan) * ((plan && plan.gap) || 0);

  /* ---------- a later wave waits: hold card, then its own countdown ---------- */
  const card = document.createElement('div'); card.id = 'wv-hold'; card.hidden = true; card.setAttribute('role', 'status');
  card.innerHTML = `<small id='wv-k'></small><b id='wv-t'></b><span id='wv-s'></span><em id='wv-l'></em>`;
  (document.getElementById('device') || document.body).appendChild(card);
  const mmss = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  // returns true when this phone holds (its countdown is started later); false when it rolls with wave 1
  W.rollOut = (at, plan, countdown) => {
    const idx = W.myIndex(plan), mine = W.myTime(at, plan);
    if (W.hold && W.hold.at === mine) return true;   // the same start heard twice (sent, then echoed back)
    clearInterval(W.hold && W.hold.iv); W.hold = null; card.hidden = true; document.body.classList.remove('wv-holding');
    if (!idx || mine - Date.now() < 11000) { countdown(mine); return idx > 0; }
    const total = plan.order.length, g = S.groups.get(plan.order[idx]), lead = g && g.leader_id;
    W.hold = { at: mine, idx, total };
    document.body.classList.add('wv-holding');
    $('#wv-k').textContent = 'WAVE ' + (idx + 1) + ' OF ' + total;
    $('#wv-l').textContent = lead ? (lead === meId() ? 'YOU LEAD THIS WAVE' : 'LEADER · ' + first(lead).toUpperCase()) : '';
    const mins = Math.max(1, Math.round((mine - Date.now()) / 60000));
    say('wave_hold', (window.Piper && Piper.line ? Piper.line('wave_hold') : '') || 'Wave one is rolling out. Your group rolls out in about ' + mins + (mins === 1 ? ' minute.' : ' minutes.'));
    let warned = false;
    const step = () => {
      const left = mine - Date.now();
      $('#wv-t').textContent = mmss(left); $('#wv-s').textContent = left > 60000 ? 'UNTIL YOUR GROUP ROLLS OUT · STAY AT THE MEET SPOT' : 'GET READY';
      card.hidden = false;
      if (!warned && left <= 60000) { warned = true; say(null, 'One minute to roll out.'); }
      if (left <= 10400) { clearInterval(W.hold.iv); W.hold = null; card.hidden = true; document.body.classList.remove('wv-holding'); countdown(mine); }
    };
    step(); W.hold.iv = setInterval(step, 250);
    return true;
  };
  W.holding = () => !!W.hold;

  /* ---------- what riders see in the lobby before the start ---------- */
  W.lobbyHtml = () => {
    if (!S.ride || !preLive() || S.demo || S.sim || !W.active()) return '';   // (a simulation rolls out together: no wave line there)
    const list = waves(), size = W.cfg().size, me = S.members.get(meId());
    if (!list.length) return `<div class='wv-line'><b>STAGGERED ROLL-OUT</b><span>Groups of ${size} form as riders check in</span></div>`;
    const mine = me && list.findIndex((g) => g.id === me.subgroup_id);
    const chips = list.map((g, i) => `<i class='${i === mine ? 'me' : ''}' style='--wc:${esc(g.color)}'>W${i + 1} · ${inWave(g).length}/${size}</i>`).join('');
    const head = mine != null && mine >= 0 ? `YOUR GROUP · WAVE ${mine + 1} OF ${list.length}` + (mine ? ` · ${mine * W.cfg().gap} MIN AFTER WAVE 1` : ' · ROLLS OUT FIRST') : amHost() ? `${list.length} WAVES · ${W.cfg().gap} MIN APART` : 'CHECK IN TO GET YOUR WAVE';
    return `<div class='wv-line'><b>${head}</b><span class='wv-chips'>${chips}</span></div>`;
  };

  /* ---------- host settings, on the groups screen ---------- */
  const set = document.createElement('div'); set.className = 'panel form'; set.id = 'wv-set';
  set.innerHTML = `<div class='wv-h'><b>STAGGERED ROLL-OUT</b><small>Riders are put in waves as they check in. Waves leave one after another.</small></div>
<div class='wv-row'><span>RIDERS PER WAVE</span><button type='button' data-wv='size' data-d='-1' aria-label='Fewer riders per wave'>−</button><em id='wv-size'></em><button type='button' data-wv='size' data-d='1' aria-label='More riders per wave'>+</button></div>
<div class='wv-row'><span>MINUTES BETWEEN WAVES</span><button type='button' data-wv='gap' data-d='-1' aria-label='Less time between waves'>−</button><em id='wv-gap'></em><button type='button' data-wv='gap' data-d='1' aria-label='More time between waves'>+</button></div>`;
  const grList = document.getElementById('gr-list'); if (grList) grList.parentNode.insertBefore(set, grList);
  function paintSet() { const c = W.cfg(); const a = $('#wv-size'), b = $('#wv-gap'); if (a) a.textContent = c.size; if (b) b.textContent = c.gap; set.hidden = !amHost(); }
  set.addEventListener('click', (e) => { const b = e.target.closest('[data-wv]'); if (!b) return; try { V.fx('tap'); } catch (_) {} const k = b.dataset.wv, c = W.cfg(), lim = k === 'size' ? [3, 12] : [1, 10]; W.setCfg({ [k]: Math.max(lim[0], Math.min(lim[1], c[k] + +b.dataset.d)) }); });
  setInterval(() => { if (document.querySelector('.screen.active[data-screen=groups]')) paintSet(); }, 1000);
  paintSet();
})();
