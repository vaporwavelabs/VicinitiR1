/* ===== VICINITI roll call: 3D radial view of riders converging on the meet-up =====
   A tilted compass disc centred on the meet spot (or on the leader once the ride is rolling).
   Each rider sits at their real bearing and distance from the centre; distance uses a
   square-root scale so riders close to the meet spread out instead of piling up. */
(function () {
  'use strict';
  const V = window.__V, U = window.UI2; if (!V || !U || window.Radial) return;
  const S = V.S, dev = document.getElementById('device'); if (!dev) return;
  const $ = (q, r) => (r || document).querySelector(q);
  const D2R = Math.PI / 180, FT = 3.28084, TILT = 60;
  const dist = (a, b) => { const x = Math.sin((b.lat - a.lat) * D2R / 2) ** 2 + Math.cos(a.lat * D2R) * Math.cos(b.lat * D2R) * Math.sin((b.lng - a.lng) * D2R / 2) ** 2; return 12742000 * Math.asin(Math.min(1, Math.sqrt(x))); };
  const brg = (a, b) => { const l1 = a.lat * D2R, l2 = b.lat * D2R, dn = (b.lng - a.lng) * D2R; return (Math.atan2(Math.sin(dn) * Math.cos(l2), Math.cos(l1) * Math.sin(l2) - Math.sin(l1) * Math.cos(l2) * Math.cos(dn)) / D2R + 360) % 360; };
  const CARD = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (m) => { try { return V.fmtDist(m).toUpperCase(); } catch (_) { return Math.round(m) + ' M'; } };
  const tap = () => { try { V.fx('tap'); } catch (_) {} };
  const C = { here: '#b6d64a', come: '#f08a24', sos: '#ef4444', me: '#b6d64a', idle: '#8e8e93', north: '#f08a24' };

  const ROSE = 'u2-rose', ORBIT_DPS = 4.5, REDUCED = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const R = window.Radial = { on: false, map: false, sel: null, max: 0, rot: 0, hist: new Map(), anchors: new Map(), pins: new Map(), last: 0 };

  /* ---------- DOM ---------- */
  const SV = `viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'`;
  const el = document.createElement('div'); el.id = 'radial'; el.hidden = true;
  el.innerHTML = `<div class='rd-stage'><div class='rd-plane' id='rd-plane'><svg viewBox='-110 -110 220 220' aria-hidden='true'><g id='rd-static'></g><g id='rd-dyn'></g></svg><div id='rd-anchors'></div></div></div>
<div id='rd-pins'></div>
<button type='button' class='rd-read' id='rd-read'><b id='rd-big'>--</b><span id='rd-pill'></span></button>`;
  // countdown pill (top) and present / absent chips (above the sheet) stay up in both the disc and the plain-map view
  const cap = document.createElement('div'); cap.id = 'rd-cap'; cap.hidden = true; cap.innerHTML = `<b id='rd-cap1'></b><small id='rd-cap2'></small>`;
  const chips = document.createElement('div'); chips.id = 'rd-chips'; chips.hidden = true;
  chips.innerHTML = `<button type='button' id='rd-in'><b>0</b> PRESENT</button><button type='button' id='rd-out'><b>0</b> ABSENT</button>`;
  dev.append(el, cap, chips);
  const plane = $('#rd-plane'), gS = $('#rd-static'), gD = $('#rd-dyn'), aBox = $('#rd-anchors'), pBox = $('#rd-pins');

  /* ---------- static disc: rings, compass ticks, N/E/S/W ---------- */
  // The disc is see-through: only its lines are drawn, in an ink colour that follows the map look (dark on light maps, light on dark).
  (function disc() {
    let h = `<circle r='108' fill='currentColor' fill-opacity='.1' stroke='currentColor' stroke-opacity='.7' stroke-width='.45'/><circle r='98' fill='currentColor' fill-opacity='.07'/>`;
    for (let r = 8; r <= 88; r += 8) h += `<circle r='${r}' fill='none' stroke='currentColor' stroke-opacity='${r % 32 === 0 ? 0.62 : 0.42}' stroke-width='${r % 32 === 0 ? 0.5 : 0.36}'/>`;
    for (let a = 0; a < 360; a += 5) { const maj = a % 30 === 0, r1 = maj ? 90.5 : 93.5; h += `<line x1='0' y1='-${r1}' x2='0' y2='-98' stroke='currentColor' stroke-opacity='${maj ? 1 : 0.75}' stroke-width='${maj ? 0.95 : 0.5}' transform='rotate(${a})'/>`; }
    ['N', 'E', 'S', 'W'].forEach((c, i) => { h += `<text transform='rotate(${i * 90}) translate(0,-78)' text-anchor='middle' font-family='"Exo 2",sans-serif' font-weight='800' font-size='10' ${i ? `fill='currentColor'` : `style='fill:var(--rd-n)'`}>${c}</text>`; });
    h += `<path d='M-3.600 -106.500 L3.600 -106.500 L0 -100.500Z' style='fill:var(--rd-n)'/>`;
    gS.innerHTML = h;
  })();
  /* Radius colour: the complement of the map's own background (opposite hue), dark on a light map and bright on a dark
     one, so the radius always stands out. A grey map has no hue to oppose, so it gets deep blue (light) or yellow (dark). */
  const parseCol = (c) => { c = String(c || '').trim(); let m = c.match(/^#([0-9a-f]{6})$/i); if (m) { const n = parseInt(m[1], 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; } m = c.match(/^#([0-9a-f]{3})$/i); if (m) return m[1].split('').map((x) => parseInt(x + x, 16)); m = c.match(/rgba?\(([^)]+)\)/); return m ? m[1].split(',').slice(0, 3).map(Number) : null; };
  const hslHex = (h, s, l) => { const a = s * Math.min(l, 1 - l), f = (n) => { const k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); }; return '#' + f(0) + f(8) + f(4); };
  function tone() {
    const m = S.map && S.map.map; let bg = null; try { bg = m && m.getLayer('bg') ? parseCol(m.getPaintProperty('bg', 'background-color')) : null; } catch (_) {}
    const [rr, gg, bb] = (bg || [20, 22, 30]).map((v) => v / 255), mx = Math.max(rr, gg, bb), mn = Math.min(rr, gg, bb), l = (mx + mn) / 2, d = mx - mn, s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
    let h = 0; if (d) { h = mx === rr ? ((gg - bb) / d) % 6 : mx === gg ? (bb - rr) / d + 2 : (rr - gg) / d + 4; h = (h * 60 + 360) % 360; }
    const light = 0.2126 * rr + 0.7152 * gg + 0.0722 * bb > 0.45, hue = s < 0.12 ? (light ? 222 : 52) : (h + 180) % 360, c = hslHex(hue, light ? 0.92 : 0.96, light ? 0.33 : 0.63);
    // north stays orange unless the radius itself came out orange; then it switches to plain black or white
    return { c, light, hue, north: Math.abs(((hue - 30 + 540) % 360) - 180) < 40 ? (light ? '#111111' : '#ffffff') : C.north, key: c + (light ? 'L' : 'D') };
  }
  function applyTone() {
    const t = tone(); if (R.tone && R.tone.key === t.key) return R.tone; R.tone = t;
    const st = document.body.style; st.setProperty('--rd-ink', t.c); st.setProperty('--rd-glow', t.light ? '#ffffff' : '#000000'); st.setProperty('--rd-paper', t.light ? '#ffffff' : '#000000'); st.setProperty('--rd-n', t.north);
    document.body.classList.toggle('rd-light', t.light); return t;
  }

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
    // you are shown by your own profile icon, like every other rider; a plain person icon stands in until one is picked
    let av = null; try { av = V.avOf(x.m); } catch (_) {}
    if (x.me && (av == null || av < 0) && S.profile && S.profile.avatar != null) av = S.profile.avatar;
    if (av != null && av >= 0) return `<span class='av' style='${V.avStyle(av)}'></span>`;
    if (x.me) return `<svg viewBox='0 0 24 24' aria-hidden='true'><circle cx='12' cy='8.500' r='4.200' fill='currentColor'/><path d='M3.500 21.500c.600-4.800 4.200-7.300 8.500-7.300s7.900 2.500 8.500 7.300z' fill='currentColor'/></svg>`;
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
    let h = `<circle r='${(rOf(rf.R) * 100).toFixed(1)}' fill='currentColor' fill-opacity='.2' stroke='currentColor' stroke-opacity='.9' stroke-width='.6' stroke-dasharray='2 1.600'/>`;
    if (me && me.has && !me.here) {
      const a0 = (me.b - 20) * D2R, a1 = (me.b + 20) * D2R;
      h += `<path d='M0 0 L${(100 * Math.sin(a0)).toFixed(1)} ${(-100 * Math.cos(a0)).toFixed(1)} A100 100 0 0 1 ${(100 * Math.sin(a1)).toFixed(1)} ${(-100 * Math.cos(a1)).toFixed(1)}Z' fill='currentColor' fill-opacity='.07'/>`;
      const [mx, my] = xy(me.d, me.b);
      h += `<line x1='0' y1='0' x2='${mx.toFixed(1)}' y2='${my.toFixed(1)}' stroke='${C.here}' stroke-width='1.700' stroke-linecap='round' stroke-opacity='.85'/>`;
    }
    setPin('#ref', 0, 0, 'ref' + (R.sel === '#ref' ? ' sel' : '') + (me && me.has && me.here ? ' quiet' : ''), 'var(--rd-ink)', '', rf.label);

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
      const quiet = !x.me && !!(V.seen && V.seen.isStale(x.id)), tag = !x.me && V.seen ? V.seen.pinTag(x.id).toUpperCase() : '';
      const cls = (x.sos ? 'sos' : x.here && !x.me ? 'dot' : 'come') + (x.me ? ' me' : '') + (R.sel === x.id ? ' sel' : '') + (quiet ? ' stale' : tag ? ' lowb' : '');
      setPin(x.id, px, py, cls, color, x.here && !x.me && !x.sos ? '' : headOf(x), x.me ? 'YOU' : String((x.m.profile && x.m.profile.display_name) || 'Rider').toUpperCase() + tag);
    }
    for (const id of [...R.pins.keys()]) if (!seen.has(id)) drop(id);
    if (R.sel && !seen.has(R.sel)) R.sel = null;
    gD.innerHTML = h;

    /* captions and read-out */
    /* top pill: time until roll-out when one is set, otherwise the head count */
    const cd = S.launch && S.launch.cdAt ? S.launch.cdAt : rf.meet && S.ride.scheduled_at ? new Date(S.ride.scheduled_at).getTime() : null, left = cd ? cd - now : -1;
    if (left > 0) { const t = Math.floor(left / 1000), d = Math.floor(t / 86400), hh = Math.floor(t % 86400 / 3600), mm = Math.floor(t % 3600 / 60), ss = t % 60, p = (v) => String(v).padStart(2, '0');
      $('#rd-cap1').textContent = d ? d + 'D ' + p(hh) + 'H' : hh ? hh + ':' + p(mm) + ':' + p(ss) : p(mm) + ':' + p(ss); $('#rd-cap2').textContent = 'until Roll out'; }
    else { $('#rd-cap1').textContent = n + '/' + list.length; $('#rd-cap2').textContent = rf.meet ? 'at the meet spot' : 'inside the radius'; }
    $('#rd-in b').textContent = n; $('#rd-out b').textContent = list.length - n;
    R.count = { n, t: list.length };
    const big = $('#rd-big'), pill = $('#rd-pill'), sx = R.sel && R.sel !== '#ref' ? list.find((x) => x.id === R.sel) : null;
    if (sx) {
      const hs = R.hist.get(sx.id);
      big.textContent = sx.me ? 'YOU' : String((sx.m.profile && sx.m.profile.display_name) || 'Rider').toUpperCase(); big.className = 'rd-nm';
      pill.textContent = sx.sos ? `SOS · ${fmt(sx.d)} OUT` : sx.here ? (rf.meet ? 'AT THE MEET' : 'IN RADIUS') : fmt(sx.d) + (hs && hs.eta ? ' · ETA ' + etaTxt(hs.eta) : ' · STOPPED');
      if (!sx.me && !sx.sos && V.seen) { if (V.seen.isStale(sx.id)) pill.textContent = fmt(sx.d) + ' · LAST SEEN ' + V.seen.agoTxt(V.seen.ageOf(sx.id)).toUpperCase(); else if (V.seen.battOf(sx.id) != null) pill.textContent += ' · ' + V.seen.battTxt(sx.id); }
      pill.style.setProperty('--c', sx.sos ? C.sos : sx.here ? C.here : '');
    } else if (me && me.has) {
      big.className = '';
      if (me.here || me.lead) { big.textContent = rf.meet ? 'AT MEET' : 'IN RADIUS'; pill.textContent = n === list.length ? 'EVERYONE IS HERE' : `WAITING ON ${list.length - n}`; pill.style.setProperty('--c', C.here); }
      else { const b = (me.b + 180) % 360; big.textContent = CARD[Math.round(b / 45) % 8] + Math.round(b) + '°'; pill.textContent = `${fmt(me.d)} TO ${rf.label} ›`; pill.style.setProperty('--c', ''); }
    } else { big.className = ''; big.textContent = '--'; pill.textContent = 'WAITING FOR GPS'; pill.style.setProperty('--c', ''); }

    const meId = S.user && S.user.id, navTo = rf.meet ? 'meet' : rf.id && rf.id !== meId ? 'lead' : null;
    R.navTo = !sx && navTo && me && me.has && !me.here ? navTo : null;

    /* rotation: north-up, or turned so my direction of travel points away from me (the rail's compass button) */
    const want2 = U.headUp && S.me ? -(S.me.heading || 0) : 0;
    R.rot += ((want2 - R.rot) % 360 + 540) % 360 - 180;
    layout(); camSync(rf);
  }
  /* the live 3D map sits behind the disc: same centre, same tilt, same rotation */
  function camSync(rf) {
    const m = S.map && S.map.map; if (!m || !R.on) return;
    S.camFree = true; R.rf = rf; watchMap(m);
    if (R.moved) return;   // the rider has taken hold of the map: leave their view alone until they tap RECENTER
    const pr = $('.rd-stage', el).getBoundingClientRect(), mc = m.getContainer().getBoundingClientRect(); if (!pr.width || !mc.width) return;
    const off = [Math.round(pr.left + pr.width / 2 - (mc.left + mc.width / 2)), Math.round(pr.top + pr.height / 2 - (mc.top + mc.height / 2))];
    const span = Math.max(rf.R * 5, 420), d = plane.offsetWidth || 300, zoom = Math.max(12, Math.min(17.5, Math.log2(156543.03 * Math.cos(rf.lat * D2R) * d / span)));
    const bearing = ((-R.rot % 360) + 540) % 360 - 180, key = [rf.lat.toFixed(5), rf.lng.toFixed(5), bearing.toFixed(0), zoom.toFixed(1), off.join()].join('|');
    if (key === R.camKey) return; R.camKey = key; R.z0 = zoom;
    try { if (m.getLayer('buildings-3d')) m.setLayoutProperty('buildings-3d', 'visibility', 'visible'); } catch (_) {}
    const pad = { top: off[1] > 0 ? 2 * off[1] : 0, bottom: off[1] < 0 ? -2 * off[1] : 0, left: off[0] > 0 ? 2 * off[0] : 0, right: off[0] < 0 ? -2 * off[0] : 0 };
    try { m.easeTo({ center: [rf.lng, rf.lat], zoom, pitch: TILT, bearing: R.orbit ? m.getBearing() : bearing, padding: pad, duration: 800, u2raw: true }); } catch (_) {}
  }
  function layout() {
    const w = el.clientWidth, hgt = el.clientHeight - 26; if (!w || hgt <= 0) return;
    const d = Math.max(180, Math.min(w * 0.86, (hgt - 190) * 2.1, 620));
    plane.style.width = plane.style.height = d + 'px';
    if (!(S.map && S.map.map)) plane.style.transform = `rotateX(${TILT}deg) rotateZ(${R.rot.toFixed(1)}deg)`;
    // the read-out hangs just under the disc's near edge
    const st = $('.rd-stage', el).getBoundingClientRect(), top = Math.round(st.height / 2 + d * Math.cos(TILT * D2R) / 2 * 1.12 + 26); $('#rd-read').style.top = top + 'px';
    // no room between the disc and the chips (sheet pulled up): drop the read-out rather than overlap
    el.classList.toggle('rd-tight', top + 66 > hgt - 62);
  }

  /* pins stand upright: read where each anchor on the tilted disc lands on screen, every frame */
  /* The disc is pinned to the meet spot on the map, not to the screen: every frame it takes the map's position, tilt,
     turn and zoom, so dragging, rotating or zooming the map leaves the radius sitting where it belongs. */
  function watchMap(m) {
    if (m.__rdEv) return; m.__rdEv = 1;
    const grab = (e) => { if (R.on && e && e.originalEvent && !R.moved) { R.moved = true; document.body.classList.add('rd-moved'); } };
    ['dragstart', 'rotatestart', 'pitchstart', 'zoomstart'].forEach((n) => m.on(n, grab));
  }
  function recenter() { R.moved = false; document.body.classList.remove('rd-moved'); R.camKey = null; update(true); }
  function pinDisc() {
    const m = S.map && S.map.map, rf = R.rf; if (!m || !rf) return;
    const p = m.project([rf.lng, rf.lat]), mc = m.getContainer().getBoundingClientRect(), st = $('.rd-stage', el).getBoundingClientRect();
    const dx = p.x + mc.left - (st.left + st.width / 2), dy = p.y + mc.top - (st.top + st.height / 2), k = R.z0 != null ? Math.max(0.25, Math.min(4, Math.pow(2, m.getZoom() - R.z0))) : 1;
    plane.style.transform = `translate(${dx.toFixed(1)}px,${dy.toFixed(1)}px) rotateX(${m.getPitch().toFixed(1)}deg) rotateZ(${(-m.getBearing()).toFixed(1)}deg) scale(${k.toFixed(3)})`;
    $('#rd-read').style.transform = `translate(calc(-50% + ${dx.toFixed(0)}px),${(dy + (k - 1) * plane.offsetWidth * 0.28).toFixed(0)}px)`;
  }
  function place() {
    if (!R.on) return;
    // orbit: the map (and the disc pinned to it) turns slowly round the meet spot until the rider takes hold of the map
    if (R.orbit && !R.moved) { const m = S.map && S.map.map, now = performance.now(), dt = Math.min(0.1, (now - (R.ot || now)) / 1000); R.ot = now; try { if (m && !m.isEasing()) m.setBearing(m.getBearing() + ORBIT_DPS * dt); } catch (_) {} } else R.ot = 0;
    pinDisc();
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
  // the see-through disc would sit on top of the map's own radius ring, so that ring steps aside while the disc is up
  function mapRings(vis) { const m = S.map && S.map.map; if (!m) return; ['circles-fill', 'circles-line', ROSE + '-disc', ROSE + '-ring', ROSE + '-edge', ROSE + '-tick', ROSE + '-north', ROSE + '-lab'].forEach((id) => { try { if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', vis ? 'visible' : 'none'); } catch (_) {} }); }
  function show(v) {
    if (v === R.on) { if (v) mapRings(false); return; } R.on = v; mapRings(!v); el.hidden = !v; document.body.classList.toggle('rd-on', v); R.camKey = null;
    if (v) { applyTone(); R.last = 0; update(true); requestAnimationFrame(place); }
    else { R.sel = null; R.moved = false; document.body.classList.remove('rd-moved'); S.camFree = false; try { S.map.map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 }); } catch (_) {} try { V.applyCam(true); } catch (_) {} }
  }
  function sync() {
    const a = $('.screen.active'), rc = !!a && a.dataset.screen === 'rollcall' && !!ref();
    if (!rc) { R.map = false; R.orbit = false; }
    document.body.classList.toggle('rd-rc', rc); cap.hidden = chips.hidden = !rc;
    show(rc && !R.map); if (R.on) update(); else if (rc) counts();
  }
  // plain-map view of roll call still needs the pill and chips kept current
  function counts() { const rf = ref(); if (!rf) return; const l = riders(rf), n = l.filter((x) => x.here).length; $('#rd-in b').textContent = n; $('#rd-out b').textContent = l.length - n; if (!/until/.test($('#rd-cap2').textContent)) { $('#rd-cap1').textContent = n + '/' + l.length; $('#rd-cap2').textContent = rf.meet ? 'at the meet spot' : 'inside the radius'; } }
  /* the rail's cube button flips between the disc and the plain map; its compass button turns the disc */
  // roll call views, stepped by the rail's cube button: 3D radius → the same, orbiting the meet spot → plain map
  R.toggle = () => {
    if (R.map) { R.map = false; R.orbit = false; } else if (!R.orbit && !REDUCED) R.orbit = true; else { R.orbit = false; R.map = true; }
    R.moved = false; document.body.classList.remove('rd-moved'); R.camKey = null; sync();
    try { V.toast(R.map ? 'MAP VIEW' : R.orbit ? 'ORBIT VIEW' : '3D RADIUS', 1000); } catch (_) {}
  };
  R.showMap = () => { R.orbit = false; R.map = true; sync(); };
  R.refresh = () => { R.camKey = null; if (R.on) update(true); };
  // RECENTER, while the disc is up, brings the map back under the meet spot instead of following the rider
  document.addEventListener('click', (e) => { if (R.on && e.target && e.target.id === 'recenter') { e.stopImmediatePropagation(); e.preventDefault(); tap(); recenter(); } }, true);
  el.addEventListener('click', () => { if (R.sel) { R.sel = null; update(true); } });
  $('#rd-read').onclick = (e) => {
    e.stopPropagation(); if (!R.navTo) return; tap();
    const b = document.getElementById(R.navTo === 'meet' ? 'nav-meet' : 'nav-lead'); if (!b) return;
    const to = R.navTo; b.click(); R.showMap();
    try { V.toast(to === 'meet' ? 'ROUTE TO THE MEET SPOT' : 'ROUTE TO THE LEADER', 1600); } catch (_) {}
  };
  // either chip opens the roll call list in the sheet
  const openList = () => { tap(); if (U.state === 'peek') { if (U.setState) U.setState('open'); else { const g = document.getElementById('u2-go'); if (g) g.click(); } } };
  $('#rd-in').onclick = $('#rd-out').onclick = openList;
  new MutationObserver(sync).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['class'] });
  window.addEventListener('resize', () => { if (R.on) layout(); });
  new MutationObserver(() => { if (R.on) layout(); }).observe(document.getElementById('sheet'), { attributes: true, attributeFilter: ['style'] });
  /* ---------- 3D radius on the map ----------
     Every radius the app draws (group radius round the leader, check-in radius round the meet spot) also gets a compass
     dial painted on the ground: inner rings, tick marks and N/E/S/W. It is map geometry, so it tilts and turns with the map. */
  const EMPTY = { type: 'FeatureCollection', features: [] };
  function roseLayers(m) {
    if (m.getSource(ROSE)) return true;
    try {
      m.addSource(ROSE, { type: 'geojson', data: EMPTY });
      const before = m.getLayer('route-line') ? 'route-line' : undefined, k = (v) => ['==', ['get', 'k'], v];
      m.addLayer({ id: ROSE + '-disc', type: 'fill', source: ROSE, filter: k('disc'), paint: { 'fill-color': '#b6d64a', 'fill-opacity': 0.1 } }, before);
      m.addLayer({ id: ROSE + '-ring', type: 'line', source: ROSE, filter: k('ring'), paint: { 'line-color': '#111111', 'line-opacity': 0.28, 'line-width': 1 } }, before);
      m.addLayer({ id: ROSE + '-edge', type: 'line', source: ROSE, filter: k('edge'), paint: { 'line-color': ['get', 'color'], 'line-width': 3 } }, before);
      m.addLayer({ id: ROSE + '-tick', type: 'line', source: ROSE, filter: k('tick'), paint: { 'line-color': '#111111', 'line-opacity': 0.85, 'line-width': ['case', ['get', 'maj'], 2.2, 1] } }, before);
      m.addLayer({ id: ROSE + '-north', type: 'fill', source: ROSE, filter: k('north'), paint: { 'fill-color': C.north } }, before);
      m.addLayer({ id: ROSE + '-lab', type: 'symbol', source: ROSE, filter: k('lab'), minzoom: 13,
        layout: { 'text-field': ['get', 't'], 'text-font': ['Noto Sans Bold'], 'text-size': 14, 'text-rotate': ['get', 'rot'], 'text-pitch-alignment': 'map', 'text-rotation-alignment': 'map', 'text-allow-overlap': true, 'text-ignore-placement': true },
        paint: { 'text-color': ['case', ['==', ['get', 't'], 'N'], C.north, '#111111'], 'text-halo-color': '#ffffff', 'text-halo-width': 1.4 } });
      return true;
    } catch (e) { return false; }
  }
  function roseData(list) {
    const F = [], at = (c, d, b) => [c.lng + d * Math.sin(b * D2R) / (111320 * Math.cos(c.lat * D2R)), c.lat + d * Math.cos(b * D2R) / 110540];
    const loop = (c, d) => { const o = []; for (let a = 0; a <= 360; a += 5) o.push(at(c, d, a)); return o; };
    for (const c of list || []) {
      if (!c || c.lat == null || !(c.r > 0)) continue;
      F.push({ type: 'Feature', properties: { k: 'disc' }, geometry: { type: 'Polygon', coordinates: [loop(c, c.r)] } });
      F.push({ type: 'Feature', properties: { k: 'edge', color: c.color || '#b6d64a' }, geometry: { type: 'LineString', coordinates: loop(c, c.r) } });
      for (const f of [0.25, 0.5, 0.75]) F.push({ type: 'Feature', properties: { k: 'ring' }, geometry: { type: 'LineString', coordinates: loop(c, c.r * f) } });
      for (let a = 0; a < 360; a += 10) { const maj = a % 30 === 0; F.push({ type: 'Feature', properties: { k: 'tick', maj }, geometry: { type: 'LineString', coordinates: [at(c, c.r * (maj ? 0.9 : 0.95), a), at(c, c.r, a)] } }); }
      F.push({ type: 'Feature', properties: { k: 'north' }, geometry: { type: 'Polygon', coordinates: [[at(c, c.r * 1.02, -4), at(c, c.r * 1.02, 4), at(c, c.r * 1.12, 0), at(c, c.r * 1.02, -4)]] } });
      ['N', 'E', 'S', 'W'].forEach((t, i) => F.push({ type: 'Feature', properties: { k: 'lab', t, rot: i * 90 }, geometry: { type: 'Point', coordinates: at(c, c.r * 0.8, i * 90) } }));
    }
    return { type: 'FeatureCollection', features: F };
  }
  function roseInk(m) {
    const t = applyTone(), set = (id, p, v) => { try { if (m.getLayer(id)) m.setPaintProperty(id, p, v); } catch (_) {} };
    if (m.__roseInk === t.key + (m.getLayer(ROSE + '-ring') ? 'r' : '')) return; m.__roseInk = t.key + (m.getLayer(ROSE + '-ring') ? 'r' : '');
    set(ROSE + '-ring', 'line-color', t.c); set(ROSE + '-ring', 'line-opacity', 0.6); set(ROSE + '-tick', 'line-color', t.c); set(ROSE + '-edge', 'line-color', t.c);
    set(ROSE + '-disc', 'fill-color', t.c); set(ROSE + '-disc', 'fill-opacity', 0.12); set(ROSE + '-north', 'fill-color', t.north);
    set(ROSE + '-lab', 'text-color', ['case', ['==', ['get', 't'], 'N'], t.north, t.c]); set(ROSE + '-lab', 'text-halo-color', t.light ? '#ffffff' : '#000000');
    // the app's own radius ring (blue or green by default) follows, so nothing about the radius can blend into the map
    set('circles-line', 'line-color', t.c); set('circles-fill', 'fill-color', t.c);
  }
  /* The radius is paint on the ground. It used to be drawn over the roads and the 3D buildings, which made it read as a
     glass disc hovering above the map. It now sits under the buildings and the roads (and, with the satellite photo on,
     just above the photo), so buildings stand on it and roads run across it. */
  const GROUND = [ROSE + '-disc', ROSE + '-ring', ROSE + '-tick', ROSE + '-north', ROSE + '-edge', 'circles-fill', 'circles-line', ROSE + '-lab'];
  function ground(m) {
    try {
      const sat = !!m.getLayer('ly-sat'), have = GROUND.filter((id) => m.getLayer(id)), key = (sat ? 's' : 'g') + have.length; if (!have.length || m.__rdGround === key) return;
      let before = !sat && m.getLayer('buildings') ? 'buildings' : null;
      if (!before) { const ls = m.getStyle().layers, i = ls.findIndex((l) => /^road-/.test(l.id)); before = i >= 0 ? ls[i].id : null; }
      if (!before) return;
      have.forEach((id) => m.moveLayer(id, before)); m.__rdGround = key;
    } catch (_) {}
  }
  R.ground = ground;
  function drawRose(list) { const m = S.map && S.map.map; if (!m) return; R.circles = list || [];
    // once the dial exists it moves in the same instant as the radius ring (it used to wait for the map to finish loading tiles, so on the move it trailed behind the ring like a second disc)
    if (m.getSource(ROSE)) { try { m.getSource(ROSE).setData(roseData(R.circles)); } catch (_) {} return; }
    const go = () => { if (roseLayers(m)) { roseInk(m); ground(m); try { m.getSource(ROSE).setData(roseData(R.circles)); } catch (_) {} } }; if (m.isStyleLoaded && !m.isStyleLoaded()) m.once('idle', go); else go(); }
  function hookMap() {
    const M = S.map; if (!M || M.__rose || !M.setCircles) return; M.__rose = 1;
    const orig = M.setCircles.bind(M); M.setCircles = (l) => { orig(l); drawRose(l); };
  }
  setInterval(() => { hookMap(); const m = S.map && S.map.map; if (m && R.circles && R.circles.length && !m.getSource(ROSE)) drawRose(R.circles); if (m) { roseInk(m); ground(m); } else applyTone(); }, 1000);

  setInterval(sync, 500);
  sync();
})();
