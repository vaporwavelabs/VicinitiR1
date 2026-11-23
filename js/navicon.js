/* ===== RIDANZA navigation arrows and instruction wording =====
   One place for how a maneuver LOOKS (a bold block arrow: thick stem, large solid head, drawn as you travel, bottom to top)
   and how it READS on screen: the action in small type, the street name in large type.

       LEFT TURN ON            <- NavUI.parts(step).act   (small)
       OLYMPIC PARKWAY         <- NavUI.parts(step).name  (large)

   With no street name the action itself is the large line ("LEFT TURN"). The spoken prompts are separate (js/nav.js).

   Arrow shapes follow the owner's set: straight, a bend (slight turn), a rounded elbow (turn), a fork (the branch you do not
   take is faded), a T (end of the road, the other way faded) and a side branch (ramps and exits, the road you leave faded).
   Sharp turns, U-turns, merges, roundabouts and the arrival pin are drawn to match. */
(function () {
  'use strict';
  if (window.NavUI) return;
  const SW = 9, HL = 15, HW = 13;                    // stem width, head length, head half-width (48 x 48 box)
  const f1 = (n) => +n.toFixed(1);
  // a solid arrowhead whose base sits at (bx, by), pointing along (ux, uy)
  const head = (bx, by, ux, uy, hw, hl) => { const l = hl || HL, w = hw || HW, tx = bx + ux * l, ty = by + uy * l, nx = -uy, ny = ux; return `<polygon points='${f1(tx)},${f1(ty)} ${f1(bx + nx * w)},${f1(by + ny * w)} ${f1(bx - nx * w)},${f1(by - ny * w)}'/>`; };
  const stem = (d) => `<path d='${d}' fill='none' stroke='currentColor' stroke-width='${SW}' stroke-linejoin='round'/>`;
  const dim = (s) => `<g opacity='.3'>${s}</g>`;
  const D = Math.SQRT1_2;
  const RIGHT = {
    // rounded elbow: up, then right
    turn: stem('M15 45V27Q15 19 23 19H32') + head(31, 19, 1, 0),
    // bend: up, then away to the upper right
    slight: stem('M17 45V30L29.4 17.6') + head(28.7, 18.3, D, -D),
    // hairpin: up, then back down to the right
    sharp: stem('M14 45V15L27.5 28.5') + head(26.8, 27.8, D, D, 11),
    // fork: the right branch is yours
    fork: dim(stem('M24 30L14.6 20.6') + head(15.3, 21.3, -D, -D, 11)) + stem('M24 45V30L33.4 20.6') + head(32.7, 21.3, D, -D, 11),
    // end of the road: right is yours
    tee: dim(stem('M24 23H15') + head(16, 23, -1, 0, 11, 13)) + stem('M24 45V28Q24 23 29 23H33') + head(32, 23, 1, 0, 11, 13),
    // ramp or exit: leave the road to the right
    ramp: dim(stem('M18 33V18') + head(18, 19, 0, -1, 10, 13)) + stem('M18 45V33L30.4 20.6') + head(29.7, 21.3, D, -D, 11),
    // merge: your lane joins the road on your right
    merge: dim(stem('M30 45V26')) + stem('M14 45V38Q14 30 30 25V19') + head(30, 20, 0, -1),
    // roundabout, leaving to the right
    round: `<circle cx='24' cy='27' r='8' fill='none' stroke='currentColor' stroke-width='6'/>` + stem('M24 45V37') + head(34, 27, 1, 0, 10, 12)
  };
  const BOTH = {
    straight: stem('M24 45V18') + head(24, 19, 0, -1),
    fork: stem('M24 45V30L14.6 20.6') + head(15.3, 21.3, -D, -D, 11) + stem('M24 30L33.4 20.6') + head(32.7, 21.3, D, -D, 11),
    // U-turn (to the left, as driven on the right)
    uturn: stem('M33 45V20A9.5 9.5 0 0 0 14 20V28') + head(14, 27, 0, 1),
    'round-up': `<circle cx='24' cy='29' r='7.500' fill='none' stroke='currentColor' stroke-width='6'/>` + stem('M24 45V39') + head(24, 19, 0, -1, 10, 14),
    arrive: `<path fill-rule='evenodd' d='M24 3C15 3 8.5 9.800 8.500 18.500C8.500 30 24 45 24 45C24 45 39.500 30 39.500 18.500C39.500 9.800 33 3 24 3ZM24 12.500A6 6 0 1 0 24 24.500A6 6 0 1 0 24 12.500Z'/>`
  };
  const N = window.NavUI = {};
  /* which drawing a step gets */
  N.key = (st) => {
    if (!st) return 'straight';
    const m = st.mod || '', side = /left/.test(m) ? 'left' : /right/.test(m) ? 'right' : '';
    switch (st.type) {
      case 'arrive': return 'arrive';
      case 'depart': return 'straight';
      case 'roundabout': case 'rotary': case 'roundabout turn': return 'round-' + (side || 'up');
      case 'fork': return side ? 'fork-' + side : 'fork';
      case 'merge': return side ? 'merge-' + side : 'straight';
      case 'on ramp': case 'off ramp': return side ? 'ramp-' + side : 'straight';
      case 'end of road': return side ? 'tee-' + side : 'straight';
    }
    if (m === 'uturn') return 'uturn';
    if (!side) return 'straight';
    return (/sharp/.test(m) ? 'sharp-' : /slight/.test(m) ? 'slight-' : 'turn-') + side;
  };
  N.KEYS = ['straight', 'slight-left', 'slight-right', 'turn-left', 'turn-right', 'sharp-left', 'sharp-right', 'uturn', 'fork', 'fork-left', 'fork-right', 'tee-left', 'tee-right', 'ramp-left', 'ramp-right', 'merge-left', 'merge-right', 'round-left', 'round-right', 'round-up', 'arrive'];
  /* the drawing, as an inline SVG that takes the text colour around it */
  N.svg = (k) => {
    let body = BOTH[k], flip = false;
    if (!body) { const m = /^(\w+)-(left|right)$/.exec(k || ''); body = m && RIGHT[m[1]]; flip = !!m && m[2] === 'left'; }
    if (!body) { body = BOTH.straight; k = 'straight'; }
    return `<svg class='nvi' data-k='${k}' viewBox='0 0 48 48' fill='currentColor' aria-hidden='true' focusable='false'>${flip ? `<g transform='matrix(-1 0 0 1 48 0)'>${body}</g>` : body}</svg>`;
  };
  N.icon = (st) => N.svg(N.key(st));
  /* the wording: { act, name }. name is the large line. */
  N.parts = (st, dest) => {
    if (!st) return { act: '', name: '' };
    const nm = String(st.name || '').toUpperCase().trim(), m = st.mod || '', side = /left/.test(m) ? 'LEFT' : /right/.test(m) ? 'RIGHT' : '';
    let act;
    switch (st.type) {
      case 'arrive': return { act: 'ARRIVE AT', name: String(dest || 'YOUR DESTINATION').toUpperCase() };
      case 'depart': act = 'HEAD OUT'; break;
      case 'merge': act = 'MERGE' + (side ? ' ' + side : ''); break;
      case 'on ramp': act = 'RAMP' + (side ? ' ' + side : ''); break;
      case 'off ramp': act = 'EXIT' + (st.exitNo ? ' ' + st.exitNo : '') + (side ? ' ' + side : ''); break;   // the exit's number, as on its sign
      case 'fork': act = 'KEEP ' + (side || 'STRAIGHT'); break;
      case 'roundabout': case 'rotary': case 'roundabout turn': act = 'ROUNDABOUT EXIT ' + (st.exit || 1); break;
      case 'continue': case 'new name': act = side ? 'KEEP ' + side : 'CONTINUE'; break;
      default: act = m === 'uturn' ? 'U-TURN' : !side ? 'CONTINUE' : /sharp/.test(m) ? 'SHARP ' + side : /slight/.test(m) ? 'SLIGHT ' + side : side + ' TURN';
    }
    return nm ? { act: act + (st.hw && /ramp|merge|fork/.test(st.type) ? ' TO' : ' ON'), name: nm } : { act: '', name: act };
  };
  N.text = (st, dest) => { const p = N.parts(st, dest); return (p.act ? p.act + ' ' : '') + p.name; };

  /* What the voice says, in the same words as the banner ("left turn on Olympic Parkway").
       far      "In half a mile, left turn on Olympic Parkway."
       prepare  "Prepare for a left turn on Olympic Parkway."      (500 feet out)
       now      "Left turn now."                                   (at the turn)
       first    "First, left turn on Olympic Parkway."             (when directions start)
     Maneuvers that are something you do rather than a turn read "Prepare to keep left on…", "Keep left now."
     Carrying on along a road has nothing to prepare for: "In 500 feet, continue on Main Street.", then "Continue on Main Street."
     The street name is spoken as written (not lower-cased), so "CA 125" and "I-805" are read as names. */
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  /* A street name as it should be SAID: map shorthand in full, so any voice reads it as a person would.
     "E Palomar St" -> "East Palomar Street", "Olympic Pkwy" -> "Olympic Parkway", "CA 125" -> "Highway 125",
     "I-805 N" -> "I 805 North". Where a road carries two names ("Main St; CA 94") the first is used. */
  const ROAD = { st: 'Street', ave: 'Avenue', av: 'Avenue', blvd: 'Boulevard', rd: 'Road', dr: 'Drive', pkwy: 'Parkway', pky: 'Parkway', hwy: 'Highway', ln: 'Lane', ct: 'Court', pl: 'Place', cir: 'Circle', ter: 'Terrace', fwy: 'Freeway', expy: 'Expressway', trl: 'Trail', sq: 'Square', cyn: 'Canyon', mt: 'Mount' };
  const WAY = { n: 'North', s: 'South', e: 'East', w: 'West', ne: 'Northeast', nw: 'Northwest', se: 'Southeast', sw: 'Southwest', nb: 'northbound', sb: 'southbound', eb: 'eastbound', wb: 'westbound' };
  N.speakName = (name) => {
    let t = String(name || '').split(/\s*[;/]\s*/)[0].replace(/\s+/g, ' ').trim(); if (!t) return '';
    t = t.replace(/\b(?:CA|SR|State Route|State Rte)[- ]?(\d+[A-Z]?)\b/g, 'Highway $1').replace(/\bI[- ](\d+)\b/g, 'I $1').replace(/\bUS[- ](\d+)\b/g, 'U S $1');
    const w = t.split(' ');
    return w.map((x, i) => { const k = x.replace(/\.$/, '').toLowerCase();
      if (ROAD[k] && i > 0 && /\.$|^[A-Z][a-z]+$/.test(x)) return ROAD[k];                         // "St" after a name is Street ("St John" at the start is not)
      if (WAY[k] && x === x.toUpperCase() && w.length > 1 && (i === 0 || i === w.length - 1)) return WAY[k];   // a lone compass letter at either end
      return x; }).join(' ');
  };
  // the street on its own, for after a recorded line that names no street: "On Olympic Parkway."
  // a numbered highway is said by its number and direction: "I 8 oh 5 North" (js/hwy.js)
  const said = (st) => (st && st.hw && window.Hwy ? Hwy.spoken(st.hw) : N.speakName(st ? st.name : ''));
  N.tail = (st) => { const nm = st && st.type !== 'arrive' ? said(st) : ''; return nm ? (st.hw && /ramp|merge|fork/.test(st.type) ? 'To ' : 'On ') + nm + '.' : ''; };
  N.say = (st, phase, dist) => {
    if (!st) return '';
    const nm = said(st), on = nm ? (st.hw && /ramp|merge|fork/.test(st.type) ? ' to ' : ' on ') + nm : '', m = st.mod || '', side = /left/.test(m) ? 'left' : /right/.test(m) ? 'right' : '';
    let plain, prep = '', now = '', cont = false;
    const verb = (v) => { plain = v + on; prep = 'Prepare to ' + v + on; now = cap(v) + ' now'; };
    const noun = (n, art) => { plain = n + on; prep = 'Prepare for ' + art + ' ' + n + on; now = cap(n) + ' now'; };
    switch (st.type) {
      case 'arrive': return 'Arrive at your destination.';
      case 'depart': plain = 'head out' + on; cont = true; break;
      case 'merge': verb('merge' + (side ? ' ' + side : '')); break;
      case 'on ramp': { const r = side ? 'the ' + side + ' ramp' : 'the ramp'; plain = 'take ' + r + on; prep = 'Prepare to take ' + r + on; now = 'Take ' + r + ' now'; break; }
      case 'off ramp': if (st.exitNo) { const x = 'exit ' + st.exitNo + (side ? ' on the ' + side : ''); plain = 'take ' + x + on; prep = 'Prepare to take ' + x + on; now = 'Take exit ' + st.exitNo + ' now'; } else verb('exit' + (side ? ' ' + side : '')); break;
      case 'fork': verb('keep ' + (side || 'straight')); break;
      case 'roundabout': case 'rotary': case 'roundabout turn': { const x = 'exit ' + (st.exit || 1); plain = 'roundabout, ' + x + on; prep = 'Prepare for the roundabout, ' + x + on; now = 'Roundabout, ' + x + ' now'; break; }
      case 'continue': case 'new name': if (side) verb('keep ' + side); else { plain = 'continue' + on; cont = true; } break;
      default:
        if (m === 'uturn') noun('U-turn', 'a');
        else if (!side) { plain = 'continue' + on; cont = true; }
        else noun(/sharp/.test(m) ? 'sharp ' + side : /slight/.test(m) ? 'slight ' + side : side + ' turn', 'a');
    }
    if (phase === 'now') return (cont ? cap(plain) : now) + '.';
    if (phase === 'prepare' && !cont) return prep + '.';
    if (phase === 'first') return 'First, ' + plain + '.';
    return (dist ? 'In ' + dist + ', ' + plain : cap(plain)) + '.';
  };
})();
