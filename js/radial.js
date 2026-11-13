/* ===== VICINITI roll call: 3D radial view of riders converging on the meet-up =====
   A tilted compass disc centred on the meet spot (or on the leader once the ride is rolling).
   Each rider sits at their real bearing and distance from the centre; distance uses a
   square-root scale so riders close to the meet spread out instead of piling up. */
(function () {
  'use strict';
  const V = window.__V, U = window.UI2; if (!V || !U || window.Radial) return;
  const S = V.S, dev = document.getElementById('device'); if (!dev) return;
  const $ = (q, r) => (r || document).querySelector(q);
  const D2R = Math.PI / 180, FT = 3.28084, TILT = 62;
  const dist = (a, b) => { const x = Math.sin((b.lat - a.lat) * D2R / 2) ** 2 + Math.cos(a.lat * D2R) * Math.cos(b.lat * D2R) * Math.sin((b.lng - a.lng) * D2R / 2) ** 2; return 12742000 * Math.asin(Math.min(1, Math.sqrt(x))); };
  const brg = (a, b) => { const l1 = a.lat * D2R, l2 = b.lat * D2R, dn = (b.lng - a.lng) * D2R; return (Math.atan2(Math.sin(dn) * Math.cos(l2), Math.cos(l1) * Math.sin(l2) - Math.sin(l1) * Math.cos(l2) * Math.cos(dn)) / D2R + 360) % 360; };
  const CARD = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (m) => { try { return V.fmtDist(m).toUpperCase(); } catch (_) { return Math.round(m) + ' M'; } };
  const tap = () => { try { V.fx('tap'); } catch (_) {} };
  const C = { here: '#30d158', come: '#ff9f0a', sos: '#ff453a', me: '#0a84ff', idle: '#8e8e93' };

  const R = window.Radial = { on: false, map: false, headUp: !!U.headUp, sel: null, max: 0, rot: 0, hist: new Map(), anchors: new Map(), pins: new Map(), last: 0 };

  /* ---------- DOM ---------- */
  const SV = `viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'`;
  const el = document.createElement('div'); el.id = 'radial'; el.hidden = true;
  el.innerHTML = `<div class='rd-cap'><b id='rd-cap1'>ROLL CALL</b><small id='rd-cap2'></small></div>
<div class='rd-stage'><div class='rd-plane' id='rd-plane'><svg viewBox='-110 -110 220 220' aria-hidden='true'><g id='rd-static'></g><g id='rd-dyn'></g></svg><div id='rd-anchors'></div></div></div>
<div id='rd-pins'></div>
<button type='button' class='rd-btn rd-bl' id='rd-ori' aria-label='Rotate with my heading'><svg ${SV}><path d='M12 3l6.5 17L12 16.5 5.5 20z' fill='currentColor' stroke='none'/></svg></button>
<div class='rd-read'><b id='rd-big'>--</b><span id='rd-pill'></span></div>
<button type='button' class='rd-btn rd-br' id='rd-nav' aria-label='Navigate there'><svg ${SV}><circle cx='6' cy='18' r='2.2'/><circle cx='18' cy='6' r='2.2' fill='currentColor'/><path d='M8.2 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h6.8'/></svg></button>`;
  const tog = document.createElement('button'); tog.type = 'button'; tog.id = 'rd-toggle'; tog.hidden = true;
  const I_MAP = `<svg ${SV}><path d='M9 4 3 6.5v13.5L9 17.5l6 2.5 6-2.500V4l-6 2.500z'/><path d='M9 4v13.5M15 6.500V20'/></svg>`;
  const I_RAD = `<svg ${SV}><ellipse cx='12' cy='14' rx='9.5' ry='4.6'/><ellipse cx='12' cy='14' rx='4.6' ry='2.200'/><path d='M12 14V4'/><circle cx='12' cy='4' r='1.800' fill='currentColor'/></svg>`;
  dev.append(el, tog);
  const plane = $('#rd-plane'), gS = $('#rd-static'), gD = $('#rd-dyn'), aBox = $('#rd-anchors'), pBox = $('#rd-pins');

  /* ---------- static disc: rings, compass ticks, N/E/S/W ---------- */
  (function disc() {
    let h = `<defs><radialGradient id='rd-g'><stop offset='0' stop-color='#2a2a2a'/><stop offset='.55' stop-color='#151515'/><stop offset='1' stop-color='#050505'/></radialGradient></defs><circle r='106' fill='url(#rd-g)'/>`;
    for (let r = 8; r <= 96; r += 8) h += `<circle r='${r}' fill='none' stroke='#fff' stroke-opacity='${r % 32 === 0 ? 0.26 : 0.09}' stroke-width='${r % 32 === 0 ? 0.45 : 0.3}'/>`;
    for (let a = 0; a < 360; a += 5) { const maj = a % 30 === 0, r1 = maj ? 92.5 : 96.5; h += `<line x1='0' y1='-${r1}' x2='0' y2='-101' stroke='#fff' stroke-opacity='${maj ? 0.95 : 0.4}' stroke-width='${maj ? 0.9 : 0.4}' transform='rotate(${a})'/>`; }
    ['N', 'E', 'S', 'W'].forEach((c, i) => { h += `<text transform='rotate(${i * 90}) translate(0,-80)' text-anchor='middle' font-family='"Exo 2",sans-serif' font-weight='800' font-size='10' fill='${i ? '#fff' : C.sos}'>${c}</text>`; });
    h += `<path d='M-3.200 -103 L3.200 -103 L0 -108.500Z' fill='${C.sos}'/>`;
    gS.innerHTML = h;
  })();

  /* ---------- what the view is centred on ---------- */
  function ref() {
    const r = S.ride; if (!r || S.solo) return null;
    const meet = r.meeting_lat != null ? { lat: r.meeting_lat, lng: r.meeting_lng, label: String(r.meeting_label || 'MEET').toUpperCase(), R: (r.checkin_radius_ft || 300) / FT, meet: true } : null;
    if (meet && r.status !== 'live') return meet;
    let lid = null; try { lid = V.leaderId(); } catch (_) {}
    const lp = lid && V.posOf(lid);
    if (lp && lp.lat != null) return { lat: lp.lat, lng: lp.lng, label: 'LEAD', R: (r.radius_ft || 200) / FT, meet: false, id: lid };
    return meet;
  }
  const STEPS = [150, 300, 600, 1200, 2400, 4800, 9600, 19200, 38400, 76800, 160000, 320000];
  const pickMax = (far, refR) => { const need = Math.max(far * 1.08, refR * 3); return STEPS.find((s) => s >= need) || STEPS[STEPS.length - 1]; };
  const rOf = (d) => 0.93 * Math.sqrt(Math.min(d, R.max) / R.max);
  const xy = (d, b) => { const r = rOf(d) * 100; return [r * Math.sin(b * D2R), -r * Math.cos(b * D2R)]; };

  function riders(rf) {
    const out = [];
    for (const m of S.members.values()) {
      if (m.status === 'left' || m.role === 'spectator' || (m.rsvp || 'going') === 'cancelled') continue;
      const id = m.user_id, me = id === (S.user && S.user.id), p = V.posOf(id), has = !!(p && p.lat != null);
      if (rf.id === id) { out.push({ id, m, me, has: true, d: 0, b: 0, here: true, lead: true, p }); continue; }
      const d = has ? dist(rf, p) : null, b = has ? brg(rf, p) : 0;
      const checked = m.rsvp === 'checked_in' || S.responses.has(id) || !!(S.launch && S.launch.checked && S.launch.checked.has(id));
      out.push({ id, m, me, has, d, b, p, here: checked || (d != null && d <= rf.R), sos: !!(S.sos && S.sos.user_id === id) });
    }
    return out;
  }

  /* closing speed from our own samples, so it works even when a rider's phone sends no speed */
  function track(x, now) {
    let h = R.hist.get(x.id); if (!h) R.hist.set(x.id, (h = { pts: [], eta: null }));
    const l = h.pts[h.pts.length - 1];
    if (!l || now - l.t >= 2000) { h.pts.push({ t: now, d: x.d, lat: x.p.lat, lng: x.p.lng }); if (h.pts.length > 9) h.pts.shift(); }
    const a = h.pts[0], z = h.pts[h.pts.length - 1], dt = (z.t - a.t) / 1000;
    let v = dt >= 4 ? (a.d - z.d) / dt : null;
    if (v == null && x.p.speed > 1) v = x.p.speed;
    h.eta = v != null && v > 0.6 ? x.d / v : null; h.closing = v;
    return h;
  }
  const etaTxt = (s) => (s < 50 ? 'UNDER 1 MIN' : s < 5400 ? Math.round(s / 60) + ' MIN' : (s / 3600).toFixed(1) + ' HR');

  /* ---------- pins ---------- */
  function pin(id) {
    let p = R.pins.get(id); if (p) return p;
    const a = document.createElement('i'); a.className = 'rd-a'; aBox.appendChild(a); R.anchors.set(id, a);
    p = document.createElement('button'); p.type = 'button'; p.className = 'rd-pin'; p.dataset.id = id;
    p.innerHTML = `<em class='rd-name'></em><span class='rd-head'></span><s class='rd-stem'></s>`;
    p.onclick = (e) => { e.stopPropagation(); tap(); R.sel = R.sel === id ? null : id; update(true); };
    pBox.appendChild(p); R.pins.set(id, p); return p;
  }
  function drop(id) { const p = R.pins.get(id), a = R.anchors.get(id); if (p) p.remove(); if (a) a.remove(); R.pins.delete(id); R.anchors.delete(id); R.hist.delete(id); }
  function setPin(id, x, y, cls, color, head, name) {
    const p = pin(id), a = R.anchors.get(id);
    a.style.left = (50 + x / 2.2) + '%'; a.style.top = (50 + y / 2.2) + '%';
    if (p._c !== cls) { p.className = 'rd-pin ' + cls; p._c = cls; }
    p.style.setProperty('--c', color);
    if (p._h !== head) { p.querySelector('.rd-head').innerHTML = head; p._h = head; }
    if (p._n !== name) { p.querySelector('.rd-name').textContent = name; p._n = name; }
  }
  function headOf(x) {
    if (x.sos) return 'SOS';
    if (x.me) return 'YOU';
    let av = null; try { av = V.avOf(x.m); } catch (_) {}
    if (av != null && av >= 0) return `<span class='av' style='${V.avStyle(av)}'></span>`;
    const n = (x.m.profile && x.m.profile.display_name) || 'R';
    return esc(n.trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase());
  }

  /* ---------- redraw ---------- */
  function update(force) {
    const now = Date.now(); if (!force && now - R.last < 900) return; R.last = now;
    const rf = ref(); if (!rf) return;
    const list = riders(rf), located = list.filter((x) => x.has);
    const far = located.reduce((m, x) => Math.max(m, x.d), 0), want = pickMax(far, rf.R);
    // grow at once, shrink only when everyone is well inside the next ring down, so the scale doesn't flicker
    if (!R.max || want > R.max || far * 1.35 < want || R.refKey !== (rf.meet ? 'm' : 'l')) R.max = want;
    R.refKey = rf.meet ? 'm' : 'l';

    const me = list.find((x) => x.me), seen = new Set(['#ref']);
    let h = `<circle r='${(rOf(rf.R) * 100).toFixed(1)}' fill='${C.here}' fill-opacity='.16' stroke='${C.here}' stroke-opacity='.9' stroke-width='.6' stroke-dasharray='2 1.600'/>`;
    if (me && me.has && !me.here) {
      const a0 = (me.b - 20) * D2R, a1 = (me.b + 20) * D2R;
      h += `<path d='M0 0 L${(100 * Math.sin(a0)).toFixed(1)} ${(-100 * Math.cos(a0)).toFixed(1)} A100 100 0 0 1 ${(100 * Math.sin(a1)).toFixed(1)} ${(-100 * Math.cos(a1)).toFixed(1)}Z' fill='#fff' fill-opacity='.075'/>`;
      const [mx, my] = xy(me.d, me.b);
      h += `<line x1='0' y1='0' x2='${mx.toFixed(1)}' y2='${my.toFixed(1)}' stroke='${C.here}' stroke-width='1.100' stroke-dasharray='3 2.200' stroke-linecap='round'/>`;
    }
    setPin('#ref', 0, 0, 'ref' + (R.sel === '#ref' ? ' sel' : '') + (me && me.has && me.here ? ' quiet' : ''), '#fff', '', rf.label);

    let n = 0;
    for (const x of list) {
      if (x.here) n++;
      if (!x.has || x.lead) continue;
      seen.add(x.id);
      const hs = track(x, now), [px, py] = xy(x.d, x.b);
      // tail: where this rider has just come from
      if (hs.pts.length > 1 && !x.here) {
        const pts = hs.pts.map((q) => xy(dist(rf, q), brg(rf, q)).map((v) => v.toFixed(1)).join(',')).join(' ');
        h += `<polyline points='${pts}' fill='none' stroke='${x.sos ? C.sos : x.me ? C.me : C.come}' stroke-opacity='.55' stroke-width='.9' stroke-linecap='round'/>`;
      }
      const g = S.groups && S.groups.get(x.m.subgroup_id);
      const moving = hs.closing == null || hs.closing > 0.6 || (x.p.speed || 0) > 1;
      const color = x.sos ? C.sos : x.me ? C.me : x.here ? C.here : g && g.color ? g.color : moving ? C.come : C.idle;
      const cls = (x.sos ? 'sos' : x.here && !x.me ? 'dot' : 'come') + (x.me ? ' me' : '') + (R.sel === x.id ? ' sel' : '');
      setPin(x.id, px, py, cls, color, x.here && !x.me && !x.sos ? '' : headOf(x), x.me ? 'YOU' : String((x.m.profile && x.m.profile.display_name) || 'Rider').toUpperCase());
    }
    for (const id of [...R.pins.keys()]) if (!seen.has(id)) drop(id);
    if (R.sel && !seen.has(R.sel)) R.sel = null;
    gD.innerHTML = h;

    /* captions and read-out */
    const noGps = list.length - located.length;
    $('#rd-cap1').textContent = `ROLL CALL · ${n}/${list.length} ${rf.meet ? 'HERE' : 'IN RADIUS'}`;
    $('#rd-cap2').textContent = `OUTER RING ${fmt(R.max)}` + (noGps ? ` · ${noGps} NO GPS` : '');
    const big = $('#rd-big'), pill = $('#rd-pill'), sx = R.sel && R.sel !== '#ref' ? list.find((x) => x.id === R.sel) : null;
    if (sx) {
      const hs = R.hist.get(sx.id);
      big.textContent = sx.me ? 'YOU' : String((sx.m.profile && sx.m.profile.display_name) || 'Rider').toUpperCase(); big.className = 'rd-nm';
      pill.textContent = sx.sos ? `SOS · ${fmt(sx.d)} OUT` : sx.here ? (rf.meet ? 'AT THE MEET' : 'IN RADIUS') : fmt(sx.d) + (hs && hs.eta ? ' · ETA ' + etaTxt(hs.eta) : ' · STOPPED');
      pill.style.setProperty('--c', sx.sos ? C.sos : sx.here ? C.here : '#fff');
    } else if (me && me.has) {
      big.className = '';
      if (me.here || me.lead) { big.textContent = rf.meet ? 'AT MEET' : 'IN RADIUS'; pill.textContent = n === list.length ? 'EVERYONE IS HERE' : `WAITING ON ${list.length - n}`; pill.style.setProperty('--c', C.here); }
      else { const b = (me.b + 180) % 360; big.textContent = CARD[Math.round(b / 45) % 8] + Math.round(b) + '°'; pill.textContent = `${fmt(me.d)} TO ${rf.label}`; pill.style.setProperty('--c', '#fff'); }
    } else { big.className = ''; big.textContent = '--'; pill.textContent = 'WAITING FOR GPS'; pill.style.setProperty('--c', '#fff'); }

    const meId = S.user && S.user.id, navTo = rf.meet ? 'meet' : rf.id && rf.id !== meId ? 'lead' : null;
    $('#rd-nav').hidden = !navTo || !!(me && me.here); R.navTo = navTo;

    /* rotation: north-up, or turned so my direction of travel points away from me */
    const want2 = R.headUp && S.me ? -(S.me.heading || 0) : 0;
    R.rot += ((want2 - R.rot) % 360 + 540) % 360 - 180;
    layout();
    $('#rd-ori').classList.toggle('on', R.headUp);
  }
  function layout() {
    const w = el.clientWidth, hgt = el.clientHeight - 26; if (!w || hgt <= 0) return;
    const d = Math.max(180, Math.min(w * 0.8, (hgt - 150) * 2.1, 620));
    plane.style.width = plane.style.height = d + 'px';
    plane.style.transform = `translateY(${Math.round(Math.max(0, (hgt - 300) * 0.06))}px) rotateX(${TILT}deg) rotateZ(${R.rot.toFixed(1)}deg)`;
    el.classList.toggle('rd-tight', hgt < 250);
  }

  /* pins stand upright: read where each anchor on the tilted disc lands on screen, every frame */
  function place() {
    if (!R.on) return;
    const o = el.getBoundingClientRect();
    for (const [id, p] of R.pins) {
      const a = R.anchors.get(id).getBoundingClientRect(), x = a.left + a.width / 2 - o.left, y = a.top + a.height / 2 - o.top;
      const s = 0.8 + 0.4 * Math.max(0, Math.min(1, (y - o.height * 0.2) / (o.height * 0.55)));
      p.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,${p._c && p._c.startsWith('dot') ? '-50%' : '-100%'}) scale(${s.toFixed(3)})`;
      p.style.zIndex = String(10 + Math.round(y));
    }
    requestAnimationFrame(place);
  }

  /* ---------- show / hide ---------- */
  function show(v) {
    if (v === R.on) return; R.on = v; el.hidden = !v; document.body.classList.toggle('rd-on', v);
    if (v) { R.last = 0; update(true); requestAnimationFrame(place); } else { R.sel = null; }
  }
  function sync() {
    const a = $('.screen.active'), rc = !!a && a.dataset.screen === 'rollcall' && !!ref();
    if (!rc) R.map = false;
    document.body.classList.toggle('rd-rc', rc);
    tog.hidden = !rc; if (rc) { const want = R.map ? I_RAD : I_MAP; if (tog._i !== want) { tog.innerHTML = tog._i = want; tog.setAttribute('aria-label', R.map ? 'Show the radial view' : 'Show the map'); } }
    show(rc && !R.map); if (R.on) update();
  }
  tog.onclick = () => { tap(); R.map = !R.map; sync(); };
  el.addEventListener('click', () => { if (R.sel) { R.sel = null; update(true); } });
  $('#rd-ori').onclick = (e) => { e.stopPropagation(); tap(); R.headUp = !R.headUp; try { V.toast(R.headUp ? 'HEADING UP' : 'NORTH UP', 1000); } catch (_) {} update(true); };
  $('#rd-nav').onclick = (e) => {
    e.stopPropagation(); tap();
    const b = document.getElementById(R.navTo === 'meet' ? 'nav-meet' : 'nav-lead'); if (!b) return;
    b.click(); R.map = true; sync();
    try { V.toast(R.navTo === 'meet' ? 'ROUTE TO THE MEET SPOT' : 'ROUTE TO THE LEADER', 1600); } catch (_) {}
  };
  new MutationObserver(sync).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['class'] });
  window.addEventListener('resize', () => { if (R.on) layout(); });
  new MutationObserver(() => { if (R.on) layout(); }).observe(document.getElementById('sheet'), { attributes: true, attributeFilter: ['style'] });
  setInterval(sync, 500);
  sync();
})();
