/* ===== RIDANZA road signs, warning badges and place pins =====
   Drawn here as SVG in the styles the owner supplied (they are not copies of those pictures):
     Signs.svg(kind)        a road sign: yellow warning triangles, red prohibition rings, blue information squares.
                            Used as the map icons for everything about the road (hazard pins, closures, incidents,
                            fires, weather on the route) and inside the warning badges.
     Signs.addTo(map)       puts every sign on a MapLibre map as an image named 'sg-<kind>' (for 'icon-image')
     Signs.flash(kind, title, sub)   a yellow and navy warning badge that flashes on screen for a few seconds
     Signs.pin(cat)         a black map-marker pin with a white disc and a symbol (home, work, park, shop, cafe, gym,
                            hospital, airport, food, fuel, parking, lodging, charging, money, restroom, view, place)
   Nothing here talks to the network. */
(function () {
  'use strict';
  if (window.Signs) return;
  const Y = '#ffc72c', K = '#111418', R = '#e1251b', B = '#1f4fd1', W = '#ffffff';
  // shapes the pictograms sit in
  const tri = (inner) => `<path d='M32 4 L61 56 Q62 59 59 59 H5 Q2 59 3 56 Z' fill='${Y}' stroke='${K}' stroke-width='4' stroke-linejoin='round'/><g transform='translate(0 6)'>${inner}</g>`;
  const ring = (inner, slash = true) => `<circle cx='32' cy='32' r='27' fill='${W}' stroke='${R}' stroke-width='7'/>${inner}${slash ? `<path d='M13 13 L51 51' stroke='${R}' stroke-width='7'/>` : ''}`;
  const sq = (inner, bg = B) => `<rect x='5' y='5' width='54' height='54' rx='9' fill='${bg}' stroke='${W}' stroke-width='3'/>${inner}`;
  const car = (x, y, s = 1, c = K) => `<g transform='translate(${x} ${y}) scale(${s})'><path d='M-11 3 L-9 -4 Q-8 -7 -5 -7 H5 Q8 -7 9 -4 L11 3 Q12 4 12 6 V10 H-12 V6 Q-12 4 -11 3 Z' fill='${c}'/><rect x='-11' y='9' width='5' height='4' rx='1' fill='${c}'/><rect x='6' y='9' width='5' height='4' rx='1' fill='${c}'/><path d='M-7 2 L-6 -3 H6 L7 2 Z' fill='${Y}'/></g>`;
  const P = {
    slippery: tri(car(32, 26, 0.9) + `<path d='M22 44 q4 -4 0 -8 M32 46 q4 -5 0 -9 M42 44 q4 -4 0 -8' fill='none' stroke='${K}' stroke-width='2.6' stroke-linecap='round'/>`),
    crash: tri(car(25, 32, 0.75) + `<g transform='rotate(-24 40 36)'>${car(40, 36, 0.75)}</g><path d='M31 20 l2 5 m4 -6 l-1 5 m-9 -1 l3 4' stroke='${K}' stroke-width='2' stroke-linecap='round'/>`),
    flood: tri(`<path d='M14 38 q6 -14 18 -14 q-6 4 -2 10 q6 2 10 -3 q4 6 -2 11 Z' fill='${K}'/><path d='M12 46 q5 -4 10 0 t10 0 t10 0 t10 0' fill='none' stroke='${K}' stroke-width='3' stroke-linecap='round'/>`),
    ice: sq(`<g stroke='${W}' stroke-width='3.4' stroke-linecap='round'>${[0, 60, 120].map((a) => `<g transform='rotate(${a} 32 32)'><path d='M32 13 V51 M26 17 L32 23 L38 17 M26 47 L32 41 L38 47'/></g>`).join('')}</g>`),
    snow: `<path d='M32 5 L60 56 H4 Z' fill='${W}' stroke='${K}' stroke-width='4' stroke-linejoin='round'/><path d='M10 54 L25 30 L30 37 L37 24 L54 54 Z' fill='${K}'/><path d='M25 30 L22 36 L27 34 Z M37 24 L33 31 L38 30 L41 32 Z' fill='${W}'/>`,
    storm: tri(`<path d='M18 34 a7 7 0 0 1 4 -13 a10 10 0 0 1 19 -2 a7 7 0 0 1 4 15 Z' fill='${K}'/><path d='M33 33 L27 43 H32 L28 52 L39 39 H34 L37 33 Z' fill='${K}' stroke='${Y}' stroke-width='1.5'/>`),
    rain: tri(`<path d='M18 32 a7 7 0 0 1 4 -13 a10 10 0 0 1 19 -2 a7 7 0 0 1 4 15 Z' fill='${K}'/><path d='M22 38 l-2 6 M30 38 l-2 6 M38 38 l-2 6 M26 46 l-2 5 M34 46 l-2 5' stroke='${K}' stroke-width='2.8' stroke-linecap='round'/>`),
    wind: tri(`<path d='M14 26 H36 a5 5 0 1 0 -5 -5 M14 34 H44 a5 5 0 1 1 -5 5 M14 42 H30' fill='none' stroke='${K}' stroke-width='3.2' stroke-linecap='round'/>`),
    fog: tri(`<path d='M15 24 H49 M12 32 H52 M15 40 H49 M19 48 H45' stroke='${K}' stroke-width='3.4' stroke-linecap='round' stroke-dasharray='9 4'/>`),
    rocks: tri(`<path d='M44 52 V20 L24 52 Z' fill='${K}'/><circle cx='22' cy='26' r='3.4' fill='${K}'/><circle cx='26' cy='35' r='2.6' fill='${K}'/><circle cx='18' cy='38' r='2.2' fill='${K}'/><circle cx='30' cy='44' r='3' fill='${K}'/>`),
    closed: `<rect x='4' y='10' width='56' height='44' rx='6' fill='${R}' stroke='${W}' stroke-width='3'/><text x='32' y='29' text-anchor='middle' font-family='Arial,Helvetica,sans-serif' font-weight='900' font-size='12' fill='${W}'>ROAD</text><text x='32' y='44' text-anchor='middle' font-family='Arial,Helvetica,sans-serif' font-weight='900' font-size='12' fill='${W}'>CLOSED</text>`,
    noentry: ring(`<rect x='14' y='26' width='36' height='12' rx='2' fill='${K}'/><path d='M18 26 l8 12 M28 26 l8 12 M38 26 l8 12' stroke='${W}' stroke-width='3'/><path d='M18 38 V48 M46 38 V48' stroke='${K}' stroke-width='4'/>`),
    uneven: tri(`<path d='M12 46 H24 Q28 34 32 46 Q36 34 40 46 H52' fill='none' stroke='${K}' stroke-width='4' stroke-linecap='round' stroke-linejoin='round'/>`),
    pothole: tri(`<path d='M12 40 H22 Q32 54 42 40 H52' fill='none' stroke='${K}' stroke-width='4' stroke-linecap='round'/><path d='M32 18 V32 M27 27 L32 33 L37 27' fill='none' stroke='${K}' stroke-width='3.4' stroke-linecap='round' stroke-linejoin='round'/>`),
    gravel: tri(car(32, 25, 0.85) + [[18, 44], [24, 48], [31, 44], [38, 48], [45, 44], [21, 52], [35, 52], [44, 52]].map(([x, y]) => `<circle cx='${x}' cy='${y}' r='2.2' fill='${K}'/>`).join('')),
    animal: tri(`<path d='M16 44 L18 34 Q20 28 28 29 L40 29 Q44 28 45 24 L44 18 L48 21 L51 18 L50 26 Q52 30 47 32 L46 44 H43 L42 36 H26 L24 44 H21 L21 37 Z' fill='${K}'/>`),
    debris: tri(`<path d='M14 50 L22 40 L30 46 L36 36 L46 44 L50 50 Z' fill='${K}'/><circle cx='22' cy='32' r='3' fill='${K}'/><circle cx='40' cy='28' r='2.6' fill='${K}'/>`),
    oil: tri(`<path d='M32 18 Q24 30 24 36 a8 8 0 0 0 16 0 Q40 30 32 18 Z' fill='${K}'/><path d='M14 50 q6 -4 12 0 t12 0 t12 0' fill='none' stroke='${K}' stroke-width='3' stroke-linecap='round'/>`),
    fire: tri(`<path d='M32 16 Q40 26 38 32 Q42 30 42 24 Q50 34 46 44 Q42 52 32 52 Q20 52 18 42 Q16 34 24 28 Q24 34 28 34 Q24 24 32 16 Z' fill='${K}'/><path d='M32 34 Q36 40 35 44 Q34 48 32 48 Q28 48 28 44 Q28 40 32 34 Z' fill='${Y}'/>`),
    roadwork: tri(`<path d='M27 22 H37 L45 50 H19 Z' fill='${K}'/><path d='M25 31 H39 M23 40 H41' stroke='${Y}' stroke-width='4'/><rect x='14' y='49' width='36' height='4' rx='1' fill='${K}'/>`),
    detour: `<rect x='4' y='12' width='56' height='40' rx='6' fill='#f58220' stroke='${K}' stroke-width='3'/><path d='M14 40 H34 V26 M28 32 L34 24 L40 32' fill='none' stroke='${K}' stroke-width='4' stroke-linecap='round' stroke-linejoin='round'/><text x='45' y='45' text-anchor='middle' font-family='Arial,Helvetica,sans-serif' font-weight='900' font-size='8' fill='${K}'>DETOUR</text>`,
    traffic: tri(car(23, 34, 0.68) + car(41, 34, 0.68)),
    disabled: tri(car(32, 32, 1) + `<path d='M44 20 L46 30 M44 34 v1' stroke='${K}' stroke-width='3.4' stroke-linecap='round'/>`),
    hazard: tri(`<path d='M32 18 V38' stroke='${K}' stroke-width='6' stroke-linecap='round'/><circle cx='32' cy='47' r='3.6' fill='${K}'/>`),
    // bad air: smoke drifting over a road (Open-Meteo air quality, 2026-11-26)
    smoke: tri(`<path d='M18 46 H46' stroke='${K}' stroke-width='3' stroke-linecap='round'/><path d='M22 42 q-6 -6 0 -11 q6 -5 1 -11 M32 42 q-6 -6 0 -11 q6 -5 1 -11 M42 42 q-6 -6 0 -11 q6 -5 1 -11' fill='none' stroke='${K}' stroke-width='3' stroke-linecap='round'/>`),
    // cold air at riding speed: a thermometer low, with a snowflake
    cold: tri(`<rect x='27' y='16' width='8' height='22' rx='4' fill='none' stroke='${K}' stroke-width='2.6'/><circle cx='31' cy='42' r='6' fill='${K}'/><path d='M31 30 V40' stroke='${K}' stroke-width='3.4'/><g stroke='${K}' stroke-width='2' stroke-linecap='round'><path d='M44 22 V36 M38 29 H50 M40 25 L48 33 M48 25 L40 33'/></g>`),
    // chain controls (Caltrans): a tyre with chains across it
    chains: tri(`<circle cx='32' cy='33' r='13' fill='${K}'/><circle cx='32' cy='33' r='5' fill='${Y}'/><g stroke='${Y}' stroke-width='2.4' stroke-linecap='round'><path d='M21 26 L43 26 M19 33 L45 33 M21 40 L43 40'/></g>`),
    heat: tri(`<circle cx='32' cy='34' r='8' fill='${K}'/>${[0, 45, 90, 135, 180, 225, 270, 315].map((a) => `<path d='M32 18 V22' transform='rotate(${a} 32 34)' stroke='${K}' stroke-width='3' stroke-linecap='round'/>`).join('')}`),
    info: `<circle cx='32' cy='32' r='28' fill='${B}' stroke='${W}' stroke-width='3'/><path d='M32 14 V34' stroke='${W}' stroke-width='7' stroke-linecap='round'/><circle cx='32' cy='44' r='4' fill='${W}'/><path d='M14 52 q4 -3 9 0 t9 0 t9 0 t9 0' fill='none' stroke='${W}' stroke-width='2.6'/>`
  };
  const svg = (k) => `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'>${P[k] || P.hazard}</svg>`;
  // the words that go with each sign (badges, toasts and the map pop-up)
  const NAME = { slippery: 'SLIPPERY ROAD', crash: 'CRASH AHEAD', flood: 'FLOOD WARNING', ice: 'ICE AHEAD', snow: 'SNOW', storm: 'STORM WARNING', rain: 'HEAVY RAIN', wind: 'HIGH WIND', fog: 'FOG', rocks: 'FALLING ROCKS',
    closed: 'ROAD CLOSED', noentry: 'NO ENTRY', uneven: 'UNEVEN ROAD', pothole: 'POTHOLE', gravel: 'LOOSE GRAVEL', animal: 'ANIMAL ON THE ROAD', debris: 'DEBRIS AHEAD', oil: 'OIL ON THE ROAD', fire: 'FIRE', roadwork: 'ROAD WORK AHEAD',
    detour: 'DETOUR', traffic: 'TRAFFIC JAM', disabled: 'STALLED VEHICLE', hazard: 'ROAD HAZARD', heat: 'EXTREME HEAT', info: 'HAZARDOUS CONDITIONS', smoke: 'SMOKE · BAD AIR', cold: 'COLD AIR', chains: 'CHAIN CONTROLS' };
  const S = window.Signs = { kinds: Object.keys(P), svg, name: (k) => NAME[k] || 'ROAD HAZARD' };

  /* ---------- on the map ---------- */
  const PX = 64, imgs = {};
  let ready = null;
  function load() {
    if (ready) return ready;
    const dpr = Math.min(3, Math.max(1, window.devicePixelRatio || 1)), n = Math.round(PX * dpr);
    ready = Promise.all(S.kinds.map((k) => new Promise((res) => {
      const im = new Image(); im.onload = () => { try { const c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'); g.drawImage(im, 0, 0, n, n); imgs[k] = { data: g.getImageData(0, 0, n, n), dpr }; } catch (_) {} res(); };
      im.onerror = () => res(); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg(k));
    })));
    return ready;
  }
  const put = (m, k) => { const i = imgs[k]; if (!i) return; try { if (!m.hasImage('sg-' + k)) m.addImage('sg-' + k, { width: i.data.width, height: i.data.height, data: new Uint8Array(i.data.data.buffer) }, { pixelRatio: i.dpr * (PX / 32) }); } catch (_) {} };
  // every sign as 'sg-<kind>' (shown about 32 px across); a new map style loses them, so they are put back when asked for
  S.addTo = (m) => {
    if (!m) return Promise.resolve();
    if (!m.__sg) { m.__sg = 1; try { m.on('styleimagemissing', (e) => { const id = e && e.id; if (id && id.startsWith('sg-')) put(m, id.slice(3)); }); } catch (_) {} }
    return load().then(() => S.kinds.forEach((k) => put(m, k)));
  };
  S.ready = () => load();

  /* ---------- the warning badge ----------
     A passing warning (road hazards) flashes at the top and goes by itself; GOT IT puts it away sooner.
     One given { stay: true } (the weather advisories) is not missed and does not sit in the way:
       1. it shows in the MIDDLE of the screen, flashing, for a few seconds;
       2. then it shrinks to a small sign on the LEFT edge, which pulses until it is dealt with;
       3. a tap on that sign opens it in the middle again, with GOT IT: that acknowledges it and it is gone.
     Several can wait on the left at once. The follow-up comes from whoever raised it (the weather warns again, once,
     on nearing the stretch). */
  let box = null, dock = null, hideT = 0, dockT = 0, cur = null; const queue = [], docked = [];
  const CENTRE_MS = 6000, AGAIN_MS = 9000;
  function el() {
    if (box) return box;
    const host = document.getElementById('device') || document.body;
    box = document.createElement('div'); box.id = 'sg-warn'; box.setAttribute('role', 'alert'); box.hidden = true;
    box.innerHTML = `<i class='sg-stripe l'></i><span class='sg-ic'></span><span class='sg-tx'><b></b><small></small></span><button type='button' class='sg-x' aria-label='Close'></button><i class='sg-stripe r'></i>`;
    dock = document.createElement('div'); dock.id = 'sg-dock'; dock.setAttribute('aria-label', 'Warnings waiting'); dock.hidden = true;
    host.append(box, dock);
    box.querySelector('.sg-x').onclick = () => S.hide();
    dock.addEventListener('click', (e) => { const c = e.target.closest('[data-i]'); if (!c) return; const w = docked.splice(+c.dataset.i, 1)[0]; paintDock(); if (!w) return; if (cur) { if (cur.stay) toDock(cur); else S.hide(); } cur = w; show(w, AGAIN_MS); });
    return box;
  }
  function paintDock() {
    el(); dock.hidden = !docked.length;
    dock.innerHTML = docked.map((w, i) => `<button type='button' class='sg-chip' data-i='${i}' aria-label='${String(w.title || S.name(w.kind)).replace(/'/g, '&#39;')}. Open to acknowledge'>${svg(w.kind)}<i>!</i></button>`).join('');
  }
  function toDock(w) { clearTimeout(dockT); if (cur === w) cur = null; if (box) { box.hidden = true; box.classList.remove('sg-on', 'sg-center'); } if (!docked.includes(w)) { docked.push(w); if (docked.length > 4) { const old = docked.shift(); if (old && old.done) try { old.done(); } catch (_) {} } } paintDock(); next(); }
  function next() { if (queue.length) setTimeout(() => { if (!cur && queue.length) { cur = queue.shift(); show(cur); } }, 450); }
  function show(w, ms) {
    const b = el(); clearTimeout(hideT); clearTimeout(dockT);
    b.querySelector('.sg-ic').innerHTML = svg(w.kind); b.querySelector('b').textContent = String(w.title || S.name(w.kind)).toUpperCase(); b.querySelector('small').textContent = w.sub || '';
    b.dataset.kind = w.kind; b.dataset.stay = w.stay ? '1' : ''; b.classList.toggle('sg-center', !!w.stay); b.hidden = false; b.classList.remove('sg-on'); void b.offsetWidth; b.classList.add('sg-on');
    try { window.__V && __V.popBottom && __V.popBottom(); } catch (_) {}
    S.last = { kind: w.kind, title: b.querySelector('b').textContent, sub: w.sub || '', at: Date.now(), stay: w.stay };
    if (w.stay) dockT = setTimeout(() => { if (cur === w) toDock(w); }, ms || CENTRE_MS); else hideT = setTimeout(S.hide, w.ms);
  }
  // kind: a sign above; title/sub: the words (title defaults to the sign's name); ms: how long a passing one stays
  // o = { stay: true }: middle of the screen, then the left edge, until GOT IT; o.done() runs when it is acknowledged
  S.flash = (kind, title, sub, ms = 7000, o) => {
    const w = { kind, title, sub, ms, stay: !!(o && o.stay), done: o && o.done };
    if (cur && cur.stay) { if (w.stay) { queue.push(w); return; } toDock(cur); }   // a passing warning sends the one in the middle to the left edge
    cur = w; show(w);
  };
  // GOT IT (or a passing warning's time is up)
  S.hide = () => {
    clearTimeout(hideT); clearTimeout(dockT); const was = cur; cur = null;
    if (box) { box.hidden = true; box.classList.remove('sg-on', 'sg-center'); }
    if (was && was.done) { try { was.done(); } catch (_) {} }
    next();
  };
  S.waiting = () => queue.length; S.docked = () => docked.length;

  /* ---------- place pins (map markers) ---------- */
  const PI = {
    home: `<path d='M7 13 L16 6 L25 13 V25 H19 V18 H13 V25 H7 Z' fill='${K}'/>`,
    work: `<rect x='6' y='11' width='20' height='13' rx='2' fill='${K}'/><path d='M12 11 V8 H20 V11' fill='none' stroke='${K}' stroke-width='2.4'/><path d='M6 16 H26' stroke='${W}' stroke-width='1.6'/>`,
    park: `<circle cx='16' cy='12' r='7' fill='${K}'/><path d='M16 14 V26 M11 26 H21' stroke='${K}' stroke-width='2.6'/>`,
    view: `<path d='M5 24 L12 12 L16 18 L20 10 L27 24 Z' fill='${K}'/><circle cx='22' cy='8' r='2.4' fill='${K}'/>`,
    shop: `<path d='M6 11 L8 6 H24 L26 11 Z' fill='${K}'/><path d='M6 11 q2.5 3 5 0 q2.5 3 5 0 q2.5 3 5 0 q2.5 3 5 0' fill='${K}'/><rect x='8' y='14' width='16' height='11' fill='none' stroke='${K}' stroke-width='2.2'/><rect x='13' y='18' width='5' height='7' fill='${K}'/>`,
    cafe: `<path d='M7 13 H22 V18 a6 6 0 0 1 -6 6 H13 a6 6 0 0 1 -6 -6 Z' fill='${K}'/><path d='M22 15 h2 a2.5 2.5 0 0 1 0 5 h-2' fill='none' stroke='${K}' stroke-width='2'/><path d='M11 10 q1 -2 0 -4 M15 10 q1 -2 0 -4 M19 10 q1 -2 0 -4' stroke='${K}' stroke-width='1.6' fill='none'/><path d='M5 26 H25' stroke='${K}' stroke-width='2'/>`,
    gym: `<rect x='5' y='11' width='4' height='10' rx='1' fill='${K}'/><rect x='23' y='11' width='4' height='10' rx='1' fill='${K}'/><rect x='9' y='13' width='3' height='6' fill='${K}'/><rect x='20' y='13' width='3' height='6' fill='${K}'/><rect x='12' y='15' width='8' height='2' fill='${K}'/>`,
    hospital: `<path d='M13 6 H19 V13 H26 V19 H19 V26 H13 V19 H6 V13 H13 Z' fill='${K}'/>`,
    airport: `<path d='M16 4 q2 0 2 3 V13 L27 18 V21 L18 18 V24 L21 26 V28 L16 27 L11 28 V26 L14 24 V18 L5 21 V18 L14 13 V7 q0 -3 2 -3 Z' fill='${K}'/>`,
    food: `<path d='M10 6 V14 a2 2 0 0 0 4 0 V6 M12 14 V26' stroke='${K}' stroke-width='2' fill='none'/><path d='M21 6 Q17 10 18 16 H21 V26' stroke='${K}' stroke-width='2.4' fill='none'/>`,
    fuel: `<rect x='7' y='7' width='12' height='19' rx='2' fill='${K}'/><rect x='9.5' y='10' width='7' height='5' fill='${W}'/><path d='M19 13 h3 a2 2 0 0 1 2 2 V22 a2 2 0 0 0 4 0 V12 L25 9' fill='none' stroke='${K}' stroke-width='2'/>`,
    parking: `<rect x='6' y='6' width='20' height='20' rx='4' fill='${K}'/><path d='M13 22 V10 H17.5 a3.5 3.5 0 0 1 0 7 H13' fill='none' stroke='${W}' stroke-width='2.6'/>`,
    lodging: `<path d='M5 24 V9 M5 18 H27 V24 M27 18 V15 a3 3 0 0 0 -3 -3 H14 V18' fill='none' stroke='${K}' stroke-width='2.6'/><circle cx='10' cy='14' r='2.6' fill='${K}'/>`,
    charging: `<path d='M17 4 L9 18 H15 L13 28 L23 13 H17 L19 4 Z' fill='${K}'/>`,
    money: `<text x='16' y='23' text-anchor='middle' font-family='Arial,Helvetica,sans-serif' font-weight='900' font-size='18' fill='${K}'>$</text>`,
    restroom: `<circle cx='11' cy='8' r='2.6' fill='${K}'/><circle cx='21' cy='8' r='2.6' fill='${K}'/><path d='M8 12 H14 V20 H12 V26 H10 V20 H8 Z M18 12 H24 L26 21 H23 V26 H19 V21 H16 Z' fill='${K}'/>`,
    moto: `<circle cx='9' cy='21' r='4.4' fill='none' stroke='${K}' stroke-width='2.4'/><circle cx='24' cy='21' r='4.4' fill='none' stroke='${K}' stroke-width='2.4'/><path d='M9 21 L14 14 H20 L24 21 M18 14 L17 10 H21' fill='none' stroke='${K}' stroke-width='2.4' stroke-linejoin='round'/>`,
    saved: `<path d='M16 5 L19 12.5 L27 13 L21 18 L23 26 L16 21.5 L9 26 L11 18 L5 13 L13 12.5 Z' fill='${K}'/>`,
    place: `<circle cx='16' cy='16' r='5' fill='${K}'/>`
  };
  // the search's place kinds and other words, onto a pin symbol
  const CAT = { food: 'food', coffee: 'cafe', market: 'shop', moto: 'moto', rest: 'restroom', view: 'view', lodge: 'lodging', park: 'parking', charge: 'charging', med: 'hospital', atm: 'money', fuel: 'fuel', gym: 'gym', airport: 'airport', shop: 'shop', cafe: 'cafe', home: 'home', work: 'work', saved: 'saved', hospital: 'hospital', parking: 'parking', lodging: 'lodging', charging: 'charging', greenpark: 'park', school: 'place' };   /* greenpark: a park with trees ("park" here means parking, the search's kind) */
  S.pinCat = (k) => CAT[k] || (PI[k] ? k : 'place');
  S.pin = (cat) => { const c = S.pinCat(cat); return `<svg class='sg-pin' viewBox='0 0 40 52' aria-hidden='true'><path d='M20 51 C20 51 3 31 3 19 A17 17 0 0 1 37 19 C37 31 20 51 20 51 Z' fill='${K}' stroke='${W}' stroke-width='2'/><circle cx='20' cy='19' r='12.5' fill='${W}'/><g transform='translate(4 3)'>${PI[c]}</g></svg>`; };
  S.pinKinds = Object.keys(PI);
})();
