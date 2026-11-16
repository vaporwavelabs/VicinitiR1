/* ===== VICINITI ride circle (phone held sideways) =====
   With the phone on its side the black bar is gone and a round dial sits in the bottom right corner instead.
     TAP    the next view: SPEED (with the line you just rode), COMPASS, LEADER (an arrow to the leader and how far),
            RADIUS (the group's radius with the riders in it, the leader in orange). LEADER and RADIUS only in a group ride.
     SWIPE  (any direction) opens the menu as a side panel; HIDE closes it again.
   The time and distance left while navigating sit at the bottom centre of the screen on one line (#ls-eta).
   css/landscape.css places it; the view chosen is kept on the phone (orbMode). */
(function () {
  'use strict';
  const V = window.__V; if (!V || !V.S || window.Orb) return;
  const S = V.S, $ = (q) => document.querySelector(q);
  const dev = document.getElementById('device') || document.body;
  const D2R = Math.PI / 180;
  const dist = (a, b) => { const x = Math.sin((b.lat - a.lat) * D2R / 2) ** 2 + Math.cos(a.lat * D2R) * Math.cos(b.lat * D2R) * Math.sin((b.lng - a.lng) * D2R / 2) ** 2; return 12742000 * Math.asin(Math.min(1, Math.sqrt(x))); };
  const bearing = (a, b) => { const y = Math.sin((b.lng - a.lng) * D2R) * Math.cos(b.lat * D2R), x = Math.cos(a.lat * D2R) * Math.sin(b.lat * D2R) - Math.sin(a.lat * D2R) * Math.cos(b.lat * D2R) * Math.cos((b.lng - a.lng) * D2R); return (Math.atan2(y, x) / D2R + 360) % 360; };
  const km = () => S.units === 'kmh';
  const fmtD = (m) => (km() ? (m < 1000 ? Math.round(m) + ' M' : (m / 1000).toFixed(1) + ' KM') : (m < 300 ? Math.round(m * 3.28084) + ' FT' : (m / 1609.344).toFixed(1) + ' MI'));
  const CARD = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const O = window.Orb = { mode: (() => { try { return localStorage.getItem('orbMode') || 'speed'; } catch (_) { return 'speed'; } })(), heading: 0 };
  const el = document.createElement('div'); el.id = 'orb'; el.setAttribute('role', 'button'); el.tabIndex = 0;
  el.innerHTML = `<svg id='orb-svg' viewBox='-80 -80 160 160' aria-hidden='true'></svg><div id='orb-cap'></div>`;
  const eta = document.createElement('div'); eta.id = 'ls-eta'; eta.hidden = true; eta.setAttribute('aria-live', 'polite');
  dev.append(el, eta);
  const svg = $('#orb-svg'), cap = $('#orb-cap');

  const group = () => !!(S.ride && !S.solo);
  const modes = () => (group() ? ['speed', 'compass', 'leader', 'radius'] : ['speed', 'compass']);
  const NAMES = { speed: 'Speed', compass: 'Compass', leader: 'Leader', radius: 'Group radius' };
  function heading() { const h = S.me && S.me.heading; if (h != null && isFinite(h) && (S.me.speed || 0) > 0.8) O.heading = h; return O.heading; }

  /* ---------- drawing ---------- */
  // the dial: a ring of ticks and N E S W that turn with the rider (the top of the dial is the way you face)
  function rose(h, ring) {
    let s = `<circle r='76' fill='rgba(10,10,12,.88)'/><circle r='74' fill='none' stroke='${ring}' stroke-width='3'/>`;
    s += `<g transform='rotate(${(-h).toFixed(1)})'>`;
    for (let i = 0; i < 72; i++) { const a = i * 5, big = a % 30 === 0; s += `<line x1='0' y1='-68' x2='0' y2='${big ? -59 : -63}' stroke='#d8d8d8' stroke-width='${big ? 2 : 1}' transform='rotate(${a})'/>`; }
    s += '</g>';
    // the letters move round with the dial but stay upright
    ['N', 'E', 'S', 'W'].forEach((c, i) => { const a = (i * 90 - h) * D2R; s += `<text x='${(Math.sin(a) * 47).toFixed(1)}' y='${(-Math.cos(a) * 47).toFixed(1)}' text-anchor='middle' dominant-baseline='central' font-size='15' font-weight='800' fill='${c === 'N' ? '#ff7a1a' : '#fff'}'>${c}</text>`; });
    return s;
  }
  const arrow = (rot, col, sc = 1) => `<g transform='rotate(${rot.toFixed(1)}) scale(${sc})'><path d='M0 -30 L18 16 L0 7 L-18 16 Z' fill='${col}' stroke='#0b0b0b' stroke-width='2' stroke-linejoin='round'/></g>`;
  function trail(h) {   // the last few hundred metres ridden, heading up, scaled to the dial
    const t = S.track, me = S.me; if (!t || t.length < 2 || !me) return '';
    const pts = t.slice(-90).map((p) => ({ lng: p[0], lat: p[1] })), R = 400, out = [];
    for (const p of pts) { const d = dist(me, p); if (d > R * 1.2) continue; const b = (bearing(me, p) - h) * D2R, r = Math.min(56, d / R * 56); out.push((Math.sin(b) * r).toFixed(1) + ',' + (-Math.cos(b) * r).toFixed(1)); }
    return out.length > 1 ? `<polyline points='${out.join(' ')} 0,0' fill='none' stroke='#ff7a1a' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'/>` : '';
  }
  function draw() {
    const side = document.body.classList.contains('u2-side');
    if (!side) return;
    if (!modes().includes(O.mode)) O.mode = 'speed';
    const h = heading(), me = S.me, u = km() ? 'KM/H' : 'MPH', sp = me ? Math.round((me.speed || 0) * (km() ? 3.6 : 2.23694)) : null;
    let s = '', c = '';
    if (O.mode === 'speed') {
      s = rose(h, '#e5322d') + trail(h) + `<text x='0' y='4' text-anchor='middle' dominant-baseline='middle' font-size='38' font-weight='800' fill='#fff'>${sp == null ? '--' : sp}</text><text x='0' y='32' text-anchor='middle' font-size='12' font-weight='800' fill='#fff' letter-spacing='1.5'>${u}</text>`;
      c = '';
    } else if (O.mode === 'compass') {
      s = rose(h, '#fff') + `<circle r='34' fill='#1c1c1f' stroke='#2c2c30' stroke-width='6'/>` + arrow(0, '#ff7a1a', 1.05);
      c = `<b>${CARD[Math.round(h / 45) % 8]} ${Math.round(h)}°</b><small>${sp == null ? '--' : sp} ${u}</small>`;
    } else if (O.mode === 'leader') {
      const lid = V.leaderId && V.leaderId(), lp = lid && lid !== (S.user && S.user.id) && V.posOf ? V.posOf(lid) : null;
      if (me && lp && lp.lat != null) { const d = dist(me, lp), b = bearing(me, lp); s = rose(h, '#fff') + `<circle r='34' fill='#1c1c1f' stroke='#ff7a1a' stroke-width='2'/>` + arrow(b - h, '#ff7a1a', 1.05);
        let nm = 'LEADER'; try { nm = String(V.nameOf(lid) || 'Leader').split(' ')[0].toUpperCase(); } catch (_) {}
        c = `<b>${esc(fmtD(d))}</b><small>TO ${esc(nm)}</small>`; }
      else { s = rose(h, '#6b6b6b') + `<text x='0' y='4' text-anchor='middle' dominant-baseline='middle' font-size='13' font-weight='800' fill='#9a9a9a'>NO LEADER</text>`; c = `<small>${lid && lid === (S.user && S.user.id) ? 'YOU ARE LEADING' : 'LEADER NOT SEEN YET'}</small>`; }
    } else {
      const R = Math.max(30, ((S.ride && S.ride.radius_ft) || 300) / 3.28084), lid = V.leaderId && V.leaderId(), myId = S.user && S.user.id; let n = 0, dots = '';
      s = `<circle r='76' fill='rgba(10,10,12,.88)'/><circle r='74' fill='none' stroke='#fff' stroke-width='2'/><circle r='46' fill='none' stroke='#3a3a3f' stroke-width='1.5'/><circle r='23' fill='none' stroke='#3a3a3f' stroke-width='1.5'/>` +
        `<g transform='rotate(${(-h).toFixed(1)})'><text x='0' y='-63' text-anchor='middle' dominant-baseline='middle' font-size='12' font-weight='800' fill='#ff7a1a'>N</text></g>`;
      if (me && S.members) for (const m of S.members.values()) {
        if (!m || m.user_id === myId || m.status === 'left' || m.role === 'spectator') continue; const p = V.posOf ? V.posOf(m.user_id) : null; if (!p || p.lat == null) continue;
        const d = dist(me, p), b = (bearing(me, p) - h) * D2R, inR = d <= R, r = inR ? d / R * 66 : 70, x = Math.sin(b) * r, y = -Math.cos(b) * r, L = m.user_id === lid; if (inR) n++;
        dots += L ? `<circle cx='${x.toFixed(1)}' cy='${y.toFixed(1)}' r='7' fill='#ff7a1a' stroke='#fff' stroke-width='2'/>` : `<circle cx='${x.toFixed(1)}' cy='${y.toFixed(1)}' r='4.5' fill='${inR ? '#fff' : 'none'}' stroke='#fff' stroke-width='1.6'/>`;
      }
      s += dots + `<circle r='15' fill='#ff7a1a'/>` + arrow(0, '#fff', 0.38);
      c = `<b>${n} IN RADIUS</b><small>${esc(fmtD(R))} · LEADER IN ORANGE</small>`;
    }
    svg.innerHTML = s; cap.innerHTML = c; cap.hidden = !c;
    el.setAttribute('aria-label', NAMES[O.mode] + '. Tap for the next view, swipe for the menu.');
    el.dataset.mode = O.mode;
    // time and distance left, on one line at the bottom centre
    const E = window.Search && window.Search.eta; eta.hidden = !E; if (E) eta.textContent = (E.t + ' · ' + String(E.s || '').replace(/\s*·\s*/g, ' · ')).toUpperCase();
  }
  O.draw = draw;

  /* ---------- tap: next view; swipe: the menu ---------- */
  let g = null;
  el.addEventListener('pointerdown', (e) => { g = { x: e.clientX, y: e.clientY, moved: false }; try { el.setPointerCapture(e.pointerId); } catch (_) {} });
  el.addEventListener('pointermove', (e) => { if (!g || g.moved) return; if (Math.hypot(e.clientX - g.x, e.clientY - g.y) > 26) { g.moved = true; O.menu(); } });
  el.addEventListener('pointerup', () => { if (g && !g.moved) O.next(); g = null; });
  el.addEventListener('pointercancel', () => { g = null; });
  el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); O.next(); } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); O.menu(); } });
  O.next = () => { const ms = modes(), i = ms.indexOf(O.mode); O.mode = ms[(i + 1) % ms.length]; try { localStorage.setItem('orbMode', O.mode); } catch (_) {} try { V.fx && V.fx('tap'); } catch (_) {} draw(); };
  O.menu = () => { try { V.fx && V.fx('tap'); } catch (_) {} if (window.UI2 && UI2.setState) UI2.setState('open'); };
  setInterval(draw, 1000); draw();
})();
