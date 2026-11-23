/* ===== RIDANZA highways: numbers, signs and exits =====
   Freeways are called by their number and direction, as on the road signs: "I-805 North", "US-101 South", "CA-94 East",
   not by a name few riders know ("Jacob Dekema Freeway"). The top bar shows the route's sign (drawn here, in code: an
   Interstate shield, a US route shield, a state route marker) with its direction banner, and the exit number of an
   exit ("EXIT 7B").
   Where it comes from: the route service gives each step the road's number (ref), what the signs say at a ramp
   (destinations: "I 805 South: Chula Vista") and the exit number (exits). The direction is read from the signs when
   they say it; otherwise it is worked out from which way the road runs there and the numbering rule (odd numbers run
   north-south, even numbers east-west; a three-digit Interstate follows its last two digits). State routes break that
   rule now and then, so a state route's direction with no sign text can be wrong. */
(function () {
  'use strict';
  if (window.Hwy) return;
  const H = window.Hwy = {}, D2R = Math.PI / 180;
  const DIRS = { n: 'North', s: 'South', e: 'East', w: 'West', north: 'North', south: 'South', east: 'East', west: 'West', northbound: 'North', southbound: 'South', eastbound: 'East', westbound: 'West' };
  const STATES = 'AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' ');
  // "I 805", "I-805 South", "US 101", "CA 94 East", "SR 125" -> { sys: 'I' | 'US' | 'ST', code, num, dir }
  H.parse = (ref) => {
    const t = String(ref || '').split(/\s*[;/]\s*/)[0].trim(); if (!t) return null;
    const m = /^(I|IH|Interstate|US|U\.S\.|SR|State Route|[A-Z]{2})[\s-]*(\d{1,3}[A-Z]?)(?:\s+(North|South|East|West|Northbound|Southbound|Eastbound|Westbound|N|S|E|W))?$/i.exec(t); if (!m) return null;
    let p = m[1].toUpperCase().replace(/\./g, ''), sys, code;
    if (p === 'I' || p === 'IH' || p === 'INTERSTATE') { sys = 'I'; code = 'I'; }
    else if (p === 'US') { sys = 'US'; code = 'US'; }
    else if (p === 'SR' || p === 'STATE ROUTE') { sys = 'ST'; code = 'SR'; }
    else if (STATES.includes(p)) { sys = 'ST'; code = p; }
    else return null;
    return { sys, code, num: m[2].toUpperCase(), dir: m[3] ? DIRS[m[3].toLowerCase()] : null };
  };
  // the direction the signs give for this road: "I 805 South: Chula Vista" -> South
  H.dirFromSigns = (dest, hw) => {
    for (const part of String(dest || '').split(/\s*[:;,]\s*/)) { const h = H.parse(part); if (h && h.dir && h.sys === hw.sys && h.num === hw.num) return h.dir; }
    return null;
  };
  // from which way the road runs (a compass bearing) and the numbering rule
  H.dirFromBearing = (hw, brg) => {
    if (brg == null || isNaN(brg)) return null;
    const n = parseInt(hw.num, 10), ns = (hw.sys === 'I' && n >= 100 ? n % 100 : n) % 2 === 1;
    return ns ? (brg > 270 || brg <= 90 ? 'North' : 'South') : (brg > 0 && brg <= 180 ? 'East' : 'West');
  };
  H.label = (hw) => (hw ? hw.code + '-' + hw.num + (hw.dir ? ' ' + hw.dir : '') : '');
  // how it is said: "I 8 0 5 North", "U S 1 0 1 South", "Highway 94 East"
  H.spoken = (hw) => { if (!hw) return ''; const digits = hw.num.length >= 3 ? hw.num.split('').join(' ').replace(/0/g, 'oh') : hw.num; return (hw.sys === 'I' ? 'I ' + digits : hw.sys === 'US' ? 'U S ' + digits : 'Highway ' + hw.num) + (hw.dir ? ' ' + hw.dir : ''); };

  const brgOf = (a, b) => (Math.atan2((b[0] - a[0]) * Math.cos(a[1] * D2R), b[1] - a[1]) / D2R + 360) % 360;
  const mBetween = (a, b) => Math.hypot((a[1] - b[1]) * 110540, (a[0] - b[0]) * 111320 * Math.cos(a[1] * D2R));
  // which way the route runs for the 500 m after a point
  function bearingAfter(cs, loc) {
    if (!cs || !loc) return null; let k = 0, best = 1e12;
    for (let i = 0; i < cs.length; i++) { const d = mBetween(cs[i], loc); if (d < best) { best = d; k = i; } }
    let j = k, run = 0; while (j < cs.length - 1 && run < 500) { run += mBetween(cs[j], cs[j + 1]); j++; }
    return j > k ? brgOf(cs[k], cs[j]) : null;
  }
  /* a route from the service: every step on a numbered highway is renamed to its number and direction (the road's own
     name is kept in step.road), and exits get their number (step.exitNo) */
  H.enrich = (rt) => {
    try {
      const cs = rt && rt.geometry && rt.geometry.coordinates;
      for (const st of (rt && rt.steps) || []) {
        const ramp = st.type === 'on ramp' || st.type === 'off ramp' || st.type === 'fork' || st.type === 'merge';
        const signRoad = String(st.dest || '').split(':')[0].split(/\s*[,;]\s*/)[0];
        let hw = H.parse(st.ref) || (ramp || !st.name ? H.parse(signRoad) : null);
        if (st.exits) st.exitNo = String(st.exits).split(/\s*[;,]\s*/)[0].trim().toUpperCase().slice(0, 6);
        if (hw) {
          hw.dir = hw.dir || H.dirFromSigns(st.dest, hw) || H.dirFromBearing(hw, bearingAfter(cs, st.loc));
          st.hw = hw; st.road = st.road || st.name || ''; st.name = H.label(hw);
        } else if (!st.name && st.dest) { const town = String(st.dest).split(':').pop().split(/\s*[,;]\s*/)[0].trim(); if (town) st.name = town; }   // an exit to a street: what the sign says
      }
    } catch (_) {}
    return rt;
  };

  /* ---------- the signs, drawn here ---------- */
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const numSize = (n) => (n.length <= 2 ? 30 : n.length === 3 ? 25 : 20);
  H.shield = (hw) => {
    if (!hw) return '';
    const n = esc(hw.num), fs = numSize(hw.num), font = "font-family='Overpass,Exo 2,Arial Narrow,Arial,sans-serif' font-weight='800' text-anchor='middle'";
    let body;
    if (hw.sys === 'I') body = `<path d='M30 59C12 51 4 36 4 20c0-6 1-10 3-14 7 3 15 3 23-1 8 4 16 4 23 1 2 4 3 8 3 14 0 16-8 31-26 39z' fill='#fff'/><path d='M30 56C14.500 48.500 7 35 7 20.500L7 20h46l0 .500C53 35 45.500 48.500 30 56z' fill='#003a8c'/><path d='M7.300 19C7.400 15 8 12 9 9.500c7 2.300 14 2 21-1.200 7 3.200 14 3.500 21 1.200 1 2.500 1.600 5.500 1.700 9.500z' fill='#b3172a'/><text x='30' y='16.500' font-size='6.500' fill='#fff' letter-spacing='.6' ${font}>INTERSTATE</text><text x='30' y='${fs > 24 ? 45 : 43}' font-size='${fs}' fill='#fff' ${font}>${n}</text>`;
    else if (hw.sys === 'US') body = `<path d='M30 58c-9-4-17-6-22-13 3-6 3-12 0-19 2-6 2-12 0-18 7 3 14 2 22-3 8 5 15 6 22 3-2 6-2 12 0 18-3 7-3 13 0 19-5 7-13 9-22 13z' fill='#fff' stroke='#111' stroke-width='2.500'/><text x='30' y='${fs > 24 ? 41 : 39}' font-size='${fs}' fill='#111' ${font}>${n}</text>`;
    else body = `<path d='M30 4c14 0 25 9 25 24 0 14-9 27-25 30C14 55 5 42 5 28 5 13 16 4 30 4z' fill='#00703c' stroke='#fff' stroke-width='2.500'/><text x='30' y='17' font-size='7' fill='#fff' letter-spacing='.5' ${font}>${esc(hw.code === 'SR' ? 'ROUTE' : hw.code)}</text><text x='30' y='${fs > 24 ? 43 : 41}' font-size='${fs}' fill='#fff' ${font}>${n}</text>`;
    return `<svg class='hw-sh hw-${hw.sys.toLowerCase()}' viewBox='0 0 60 62' aria-hidden='true' focusable='false'>${body}</svg>`;
  };
  // the sign as it stands by the road: the direction banner over the shield; and an exit's number tab
  H.sign = (st) => {
    if (!st) return '';
    // an exit to a numbered highway shows that highway's sign (its exit number is in the words beside it); an exit to a street shows the exit tab
    const hw = st.hw, ex = st.type === 'off ramp' && st.exitNo && !hw ? `<span class='hw-exit' aria-hidden='true'><small>EXIT</small><b>${esc(st.exitNo)}</b></span>` : '';
    const sh = hw ? `<span class='hw-sign' role='img' aria-label='${esc((hw.sys === 'I' ? 'Interstate ' : hw.sys === 'US' ? 'U.S. Route ' : 'State Route ') + hw.num + (hw.dir ? ' ' + hw.dir : ''))}'>${hw.dir ? `<i class='hw-dir hw-dir-${hw.sys.toLowerCase()}'>${hw.dir.toUpperCase()}</i>` : ''}${H.shield(hw)}</span>` : '';
    return ex + sh;
  };
})();
