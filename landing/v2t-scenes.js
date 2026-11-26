/* vid2template v0.4.2 scene scroll, "pop-in tiles" (Arc owned; ART's site.js is not edited). Vanilla, no library.
   Sections marked data-sc are pinned scenes (CSS position:sticky) and the NATIVE scroll position scrubs a pure
   timeline p = 0..1 across each pin: nothing intercepts wheel, touch or keys (Page Down / Space / arrows scroll as
   usual), so the motion is exactly reversible. Only transform and opacity are written, from one requestAnimationFrame
   per scroll burst; section offsets are measured on load/resize (never inside the scroll frame) and a value is only
   written when it changed. Loaded in <head>: it sets html.sc-on (or html.sc-reduced) before the first paint.
   prefers-reduced-motion: a plain stacked page with simple fades. Without JS: everything is visible and stacked.
   The timeline maths below is pure and is unit-tested with node (tests/scenes_math.mjs). */
(function (root) {
  "use strict";
  // ------------------------------------------------------------------ timeline maths (pure)
  function clamp(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function seg(p, a, b) { return b <= a ? (p >= b ? 1 : 0) : clamp((p - a) / (b - a)); }
  function easeOut(t) { t = clamp(t); return 1 - (1 - t) * (1 - t) * (1 - t); }
  function easeIn(t) { t = clamp(t); return t * t * t; }
  // Damped spring from 0 to 1 over t = 0..1. strength 0 = critically damped (no overshoot), 1 = damping 0.5
  // (about 16% overshoot of the motion, i.e. scale 0.5 -> ~1.08 -> 1), 2 = damping 1/3 (bouncy). Ends at exactly 1.
  function springRaw(x, z, w) {
    if (z >= 1) return 1 - Math.exp(-w * x) * (1 + w * x);
    var wd = w * Math.sqrt(1 - z * z);
    return 1 - Math.exp(-z * w * x) * (Math.cos(wd * x) + (z * w / wd) * Math.sin(wd * x));
  }
  function spring(t, strength) {
    t = clamp(t);
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    var s = Math.max(0, Math.min(2, +strength || 0)), z = 1 / (1 + s), w = 6 / z;
    return springRaw(t, z, w) + (1 - springRaw(1, z, w)) * t * t * t;
  }
  // Windows (fractions of the pinned scroll). Hero: in 0.03-0.30, out 0.70-0.97 (exact reverse).
  // Tiles: heading in 0.03-0.20, tiles in 0.06-0.36 (left to right), hold, tiles out 0.64-0.86 (right to left), heading
  // out 0.84-0.97. With a lead photo the photo comes first (hero-like) and dims while the tiles are in.
  var W = {
    hero: { inA: 0.03, inB: 0.30, outA: 0.70, outB: 0.97 },
    tiles: { textIn: [0.03, 0.20], tilesIn: [0.06, 0.36], tilesOut: [0.64, 0.86], textOut: [0.84, 0.97] },
    lead: { leadIn: [0.02, 0.22], textIn: [0.08, 0.26], dimIn: [0.26, 0.34], tilesIn: [0.30, 0.56], tilesOut: [0.62, 0.80], dimOut: [0.78, 0.86], textOut: [0.84, 0.95], leadOut: [0.86, 0.98] },
    rise: 36, drop: 28, slide: 48, zoom: 0.12, dim: 0.38
  };
  // One tile: entrance then exit. style "pop" (default): fade, scale 0.5 -> 1 with the spring, rise; exit fade, scale ->
  // 0.5, drop (right to left). "grow" (v0.4.4, the reference's tile beat): each tile grows in place from a speck to full
  // size (ease-out, no overshoot), staggered left to right; exit: shrinks back, right to left, drifting a little left.
  // "slide": slides in from the right with the spring, staggered; exit: slides out to the left and fades, left first.
  function tileItem(p, i, n, inW, outW, stagger, strength, style, vw) {
    n = Math.max(1, n); stagger = Math.max(0, Math.min(0.5, +stagger || 0)); vw = vw || 1280;
    var w = (inW[1] - inW[0]) / (1 + stagger * (n - 1)), a = inW[0] + i * stagger * w;
    var t = seg(p, a, a + w);
    var wx = (outW[1] - outW[0]) / (1 + stagger * (n - 1)), j = style === "slide" ? i : n - 1 - i, b = outW[0] + j * stagger * wx;
    var u = seg(p, b, b + wx), e = easeIn(u);
    if (style === "grow") {
      var gg = easeOut(t);
      return { o: easeOut(seg(t, 0, 0.3)) * (1 - seg(u, 0.55, 1)), s: (0.04 + 0.96 * gg) * (1 - 0.96 * e), y: 0, x: -0.02 * vw * e };
    }
    if (style === "slide") {
      var gs = spring(t, Math.min(1, +strength || 0) * 0.6);
      return { o: easeOut(seg(t, 0, 0.4)) * (1 - u), s: 1, y: 0, x: 0.42 * vw * (1 - gs) - 0.28 * vw * e };
    }
    var g = spring(t, strength);
    return { o: easeOut(seg(t, 0, 0.55)) * (1 - u * u), s: (0.5 + 0.5 * g) * (1 - 0.5 * e), y: W.rise * (1 - g) + W.drop * e };
  }
  // q: 0 = hidden, 1 = fully in. Media zooms out from 1.12, the stage fades in, the text slides up a little later.
  function heroParts(q) {
    var t = easeOut(seg(q, 0.3, 1));
    return { stage: { o: easeOut(seg(q, 0, 0.7)) }, media: { o: 1, s: 1 + W.zoom * (1 - easeOut(q)) }, text: { o: t, y: W.slide * (1 - t) } };
  }
  function textPart(p, inW, outW) {
    var q = Math.min(seg(p, inW[0], inW[1]), 1 - seg(p, outW[0], outW[1])), t = easeOut(q);
    return { o: t, y: W.slide * (1 - t) };
  }
  // The whole scene at progress p (0..1). o = {kind: "hero"|"tiles", items, spring, stagger, first, last, lead, intro}
  // last: the scene before a released section (or the page end) has no exit; its pin releases and the page scrolls on.
  // first: the page opens on this scene, so its entrance is already done at p = 0 (or plays once, time-driven, as
  // intro 0..1 on load). Returns opacity/scale/translate values only.
  function sceneState(p, o) {
    if (o.kind === "tour") return tourState(p, o);
    if (o.kind === "depth") return depthState(p, o);
    p = clamp(p);
    var n = o.items || 0, out = { items: [] }, k, X = o.last ? 9 : 0, NO = [2, 3];
    if (o.kind === "hero") {
      var qi = o.first ? (o.intro == null ? 1 : clamp(o.intro)) : seg(p, W.hero.inA, W.hero.inB);
      // v0.4.4 tween mode: a later hero (the map) comes in over most of the move, crossfading over the scene before it,
      // so the eased move never shows it pop in (raw p may be negative here: its stage is visible from p > -0.6)
      if (o.tween && !o.first && o.pv != null && o.span) qi = seg(o.pv / o.span, -0.35, W.hero.inB);
      if (o.tween && !X) {  // v0.4.4 tween mode, the reference's hero exit (t215u): over the whole way to the next scene
        // the title grows to 3x and fades, the photo zooms in to 1.2 and darkens into the page (the stage fades)
        var hq = heroParts(qi), ue = seg(p, W.hero.outA, 1), tf = easeOut(seg(ue, 0.05, 0.7));
        out.stage = { o: hq.stage.o * (1 - seg(ue, 0.25, 1)) };
        out.media = { o: 1, s: hq.media.s + 0.2 * ue };
        out.text = { o: hq.text.o * (1 - tf), y: hq.text.y, s: 1 + 2 * seg(ue, 0, 0.75) };
        out.count = { o: hq.text.o * (1 - tf), y: hq.text.y };
        return out;
      }
      var hp = heroParts(Math.min(qi, 1 - seg(p, W.hero.outA + X, W.hero.outB + X)));
      out.stage = hp.stage; out.media = hp.media; out.text = hp.text;
      return out;
    }
    var L = o.lead ? W.lead : W.tiles;
    var tin = o.first && !o.lead ? [-1, -0.5] : L.textIn, iin = o.first && !o.lead ? [-1, -0.5] : L.tilesIn;
    out.text = textPart(p, tin, X ? NO : L.textOut);
    if (o.lead) {
      var lo = 1 - seg(p, L.leadOut[0] + X, L.leadOut[1] + X);
      var lq = o.first ? Math.min(o.intro == null ? 1 : clamp(o.intro), lo) : Math.min(seg(p, L.leadIn[0], L.leadIn[1]), lo);
      var dim = Math.min(seg(p, L.dimIn[0], L.dimIn[1]), 1 - seg(p, L.dimOut[0] + X, L.dimOut[1] + X));
      out.lead = { o: easeOut(lq) * (1 - (1 - W.dim) * dim), s: 1 + W.zoom * (1 - easeOut(lq)) };
    }
    // v0.4.4: in tween mode the grow exit spans the whole way to the next beat (the eased move then shows every tile leave)
    var OUT = X ? NO : (o.style === "grow" && o.tween ? [L.tilesOut[0], 0.97] : L.tilesOut);
    for (k = 0; k < n; k++) out.items.push(tileItem(p, k, n, iin, OUT, o.stagger, o.spring, o.style, o.vw));
    return out;
  }
  // ---- v0.4.4 phone feature tour ("tour" scenes): ONE persistent CSS-3D phone that moves around the page between
  // per-step poses (front right, side centre, back right, landscape top, front left). n steps share the pin; step k
  // owns [B_k, B_k+1] and holds at its middle H_k. Between two holds the phone follows a smooth curve through a middle
  // pose (a big turn passes the centre side-on, a change to or from landscape tumbles over its X axis), the screen
  // crossfades while the phone is edge-on, the old text drifts up and fades and the new text rises late. With a tile
  // scene before it, the phone comes out of that scene's last tile. Everything is a pure function of p.
  function easeInOut(t) { t = clamp(t); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function tourBounds(n, last) {
    var a = 0.07, b = last ? 0.985 : 0.9, out = [];
    for (var k = 0; k <= n; k++) out.push(a + (b - a) * k / n);
    return out;
  }
  function tourHolds(n, last) { var B = tourBounds(n, last), h = []; for (var k = 0; k < n; k++) h.push((B[k] + B[k + 1]) / 2); return h; }
  // x, y: centre of the phone in % of the viewport; h: its long edge in % of the viewport height; angles in degrees
  var POSES = {
    "front-right": { x: 68, y: 52, h: 62, rx: 4, ry: -20, rz: -4 },
    "back-right": { x: 70, y: 50, h: 66, rx: 8, ry: 200, rz: 10 },
    "side-centre": { x: 50, y: 50, h: 60, rx: 0, ry: 90, rz: 0 },
    "landscape-top": { x: 50, y: 36, h: 80, rx: 0, ry: 0, rz: 90 },
    "front-left": { x: 32, y: 52, h: 62, rx: 4, ry: 20, rz: 4 }
  };
  // phones (<= 640 px wide): a smaller range in the top half; the text sits below
  var POSES_M = {
    "front-right": { x: 56, y: 32, h: 50, rx: 4, ry: -14, rz: -3 },   // RIDANZA v0.5.1: bigger on phones
    "back-right": { x: 56, y: 32, h: 52, rx: 8, ry: 200, rz: 8 },
    "side-centre": { x: 50, y: 32, h: 48, rx: 0, ry: 90, rz: 0 },
    "landscape-top": { x: 50, y: 28, h: 46, rx: 0, ry: 0, rz: 90 },
    "front-left": { x: 44, y: 32, h: 50, rx: 4, ry: 14, rz: 3 }
  };
  var KEYS = ["x", "y", "h", "rx", "ry", "rz"];
  function pose(name, mobile) { var T = mobile ? POSES_M : POSES, b = T[name] || T["front-right"], o = {}; KEYS.forEach(function (k) { o[k] = b[k]; }); return o; }
  // Unwrap the turns so every move takes the short way round, and a flip after a flip keeps turning the same way.
  function unwrap(list) {
    var dir = 0, out = [];
    for (var k = 0; k < list.length; k++) {
      var P = {}; KEYS.forEach(function (key) { P[key] = list[k][key]; });
      if (k) {
        var A = out[k - 1], c = P.ry + 360 * Math.round((A.ry - P.ry) / 360), d = c - A.ry;
        if (Math.abs(d) > 90 && dir && (d > 0 ? 1 : -1) !== dir && Math.abs(c + 360 * dir - A.ry) <= 235) c += 360 * dir;
        if (Math.abs(c - A.ry) > 90) dir = c > A.ry ? 1 : -1;
        P.ry = c;
        P.rz = P.rz + 360 * Math.round((A.rz - P.rz) / 360);
      }
      out.push(P);
    }
    return out;
  }
  function viaPose(A, B, sign) {
    var M = {}; KEYS.forEach(function (k) { M[k] = (A[k] + B[k]) / 2; });
    var turn = Math.abs(B.ry - A.ry), moved = Math.abs(B.x - A.x) + Math.abs(B.y - A.y);
    if (turn >= 120) { M.x = 50 + (M.x - 50) * 0.15; M.h = Math.min(A.h, B.h) * 0.94; }          // through the centre, side-on
    else if (turn < 8 && moved < 4 && Math.abs(B.rz - A.rz) < 8) { M.ry += 26 * (sign || 1); M.y -= 2; }  // same pose: a small turn
    if (Math.abs(B.rz - A.rz) >= 45) M.rx += 26;                                                 // to/from landscape: a tumble
    return M;
  }
  // a quadratic curve that starts at A, passes M at u = 0.5 and ends at B (smooth, no corner at M)
  function pathPose(A, M, B, u) {
    var o = {}, v = 1 - u;
    KEYS.forEach(function (k) { var C = 2 * M[k] - (A[k] + B[k]) / 2; o[k] = v * v * A[k] + 2 * u * v * C + u * u * B[k]; });
    return o;
  }
  function phoneTf(P, vw, vh, ph) {
    var dx = (P.x - 50) / 100 * vw, dy = (P.y - 50) / 100 * vh, s = (P.h / 100 * vh) / (ph || 1);
    return "translate3d(" + dx.toFixed(1) + "px," + dy.toFixed(1) + "px,0) rotateX(" + P.rx.toFixed(2) + "deg) rotateY(" + P.ry.toFixed(2) + "deg) rotateZ(" +
      P.rz.toFixed(2) + "deg) scale(" + s.toFixed(4) + ")";
  }
  // keep the phone inside the page: a portrait phone at most 30% of the width (86% on phones), a landscape one 62% (92%)
  function fitPose(P, vw, vh, mobile) {
    var land = Math.abs(((P.rz % 180) + 180) % 180 - 90) < 30, cap = land ? (mobile ? 0.92 : 0.62) * vw : (mobile ? 0.86 : 0.30) * vw / 0.488;
    var hpx = Math.min(P.h / 100 * vh, cap), Q = {}; KEYS.forEach(function (k) { Q[k] = P[k]; }); Q.h = hpx / vh * 100;
    return Q;
  }
  // o: {steps n, poses [names], first, last, tween, pv (screens from the scene top, may be negative), span (screens),
  //     vw, vh, ph (phone height in px), mobile, from {x, y, h} (the tile it comes out of) | null, spring}
  function tourState(p, o) {
    var n = Math.max(1, o.steps || 1), H = tourHolds(n, o.last), k, out = { steps: [], screens: [] };
    var vw = o.vw || 1280, vh = o.vh || 800, span = o.span || 4, pv = o.pv == null ? p * span : o.pv, mob = !!o.mobile;
    p = clamp(p);
    var spr = o.spring == null ? 1 : o.spring;
    // continuous step index c (0 .. n-1); u: progress of the move between two steps (eased when the scroll scrubs)
    var c = 0;
    for (k = 0; k < n - 1; k++) if (p > H[k]) c = k + Math.min(1, (p - H[k]) / (H[k + 1] - H[k]));
    var ci = Math.min(n - 2, Math.floor(c)), cu = n > 1 ? c - Math.max(0, ci) : 0;
    if (!o.tween) cu = easeInOut(seg(cu, 0.12, 0.88));
    var cc = n > 1 ? Math.max(0, ci) + cu : 0;
    var names = o.poses || [], P = [];
    for (k = 0; k < n; k++) P.push(fitPose(pose(names[k], mob), vw, vh, mob));
    P = unwrap(P);
    // entrance (from the tile, or from below turning back to front) and exit (not the last scene)
    var preA = o.from ? -0.55 : 0, e = o.first ? 1 : seg(pv, preA, Math.max(preA + 0.2, H[0] * span));
    if (!o.tween) e = easeInOut(e);
    var ph;
    if (e < 1) {
      var F = o.from ? fitPose({ x: o.from.x, y: o.from.y, h: o.from.h, rx: 0, ry: 0, rz: 0 }, vw, vh, mob)
        : { x: P[0].x, y: P[0].y + 30, h: P[0].h * 0.9, rx: 10, ry: P[0].ry + 180, rz: P[0].rz - 10 };
      if (o.from) { F.ry = P[0].ry + 360 * Math.round(-P[0].ry / 360); }
      var M0 = viaPose(F, P[0], 1);
      if (o.from) { M0.x = (F.x + P[0].x) / 2 - 6; M0.y = Math.min(F.y, P[0].y) - 4; M0.ry = P[0].ry - 34; M0.rz = -8; }
      ph = pathPose(F, M0, P[0], e);
    } else if (n > 1 && c > 0) {
      var A = P[ci], Bp = P[ci + 1];
      ph = pathPose(A, viaPose(A, Bp, ci % 2 ? -1 : 1), Bp, cu);
    } else ph = P[0];
    var po = o.first ? 1 : easeOut(seg(e, 0, o.from ? 0.1 : 0.3));
    var Hl = H[n - 1], ex = o.last ? 0 : seg(p, Hl + (1 - Hl) * 0.2, 0.985);
    if (ex > 0) { var ee = easeInOut(ex); ph = { x: ph.x + 4 * ee, y: ph.y - 4 * ee, h: ph.h * (1 - 0.12 * ee), rx: ph.rx, ry: ph.ry - 80 * ee, rz: ph.rz }; po *= 1 - ee; }
    out.phone = { o: po, x: ph.x, y: ph.y, h: ph.h, rx: ph.rx, ry: ph.ry, rz: ph.rz, tf: phoneTf(ph, vw, vh, o.ph || 0.68 * vh) };
    out.spot = { o: po, x: (ph.x - 50) / 100 * vw, y: (ph.y - 50) / 100 * vh };
    // the stage is on as soon as the phone may show; the topo background and the counter fade in behind it
    var chrome = o.first ? 1 : o.from ? easeOut(seg(pv, preA + 0.25, Math.max(preA + 0.5, H[0] * span * 0.85)))
      : easeOut(seg(pv, -0.9, -0.05));   // RIDANZA v0.5.1: in while it scrolls in, so nothing goes dark between sections
    chrome *= 1 - (o.last ? 0 : seg(p, Hl + (1 - Hl) * 0.15, 0.97));
    out.stage = { o: pv >= (o.from ? preA : -1) || o.first ? 1 : 0 };
    out.chrome = { o: chrome };
    out.bg = { y: 70 - 140 * p, s: 1.18 };
    out.glow = { y: 40 - 90 * p, s: 1.12 };
    for (k = 0; k < n; k++) {
      var cs = o.tween ? c : cc;
      var tin = k === 0 ? (o.first ? 1 : seg(e, 0.45, 0.98)) : seg(cs - (k - 1), 0.6, 0.98);  // late: after the phone has passed the centre
      var tout = k === n - 1 ? (o.last ? 0 : ex) : seg(cs - k, 0, 0.42);
      var g = spring(tin, spr);
      out.steps.push({ o: easeOut(seg(tin, 0, 0.6)) * (1 - tout * (2 - tout)), y: 56 * (1 - g) - 36 * easeIn(tout), s: 1 });
      var fi = k === 0 ? 1 : seg(cs - (k - 1), 0.4, 0.6), fo = k === n - 1 ? 0 : seg(cs - k, 0.4, 0.6);
      out.screens.push({ o: Math.min(fi, 1 - fo) });
    }
    out.bar = { x: o.tween ? c : cc };
    out.active = Math.round(o.tween ? c : cc);
    out.c = c;
    return out;
  }
  // ---- v0.4.5 depth-title stage ("depth" scenes, after the owner's p6 reference): n scenes in a floating container share
  // the pin, plus (with a detail reveal) one beat for the reveal and one per extra card. Beat k holds at H_k; between two
  // holds the playhead c runs from k to k+1. Scene change (u = 0..1, the reference's T1/T2, ~1.5 s): the nav fades out,
  // the next scene's panel covers the old one from below (0-0.55, eased) while the old one drifts up (parallax) and its
  // title sinks behind the foreground (0-0.4; exit "zoom": grows and fades instead); the canvas colour crossfades;
  // the new title rises from behind the foreground (0.42-1) and the nav comes back. Reveal: the title shrinks to the
  // top left (to geometry measured by the page, o.T), the cut-out fades so the small title sits in front, the photo
  // zooms a little and darkens, the button fades, the paragraph rises, the cards slide in from the right staggered;
  // carousel beats move the cards one step. Pure function of p; percentages are of the element's own size.
  function depthBeats(n, reveal, cards) { return n + (reveal ? 1 + Math.min(3, Math.max(0, (cards || 0) - 2)) : 0); }
  function depthHolds(m, first, last) {
    var a = first ? 0 : 0.14, b = last ? 1 : 0.72, out = [];
    if (m <= 1) return [first ? 0 : last ? 0.5 : 0.36];
    for (var k = 0; k < m; k++) out.push(a + (b - a) * k / (m - 1));
    return out;
  }
  // pl (v0.4.7 natural mode): the share of each gap between two holds where the scene simply stays (half after one
  // hold, half before the next): a stretch of scroll, not a time, so nothing ever waits; 0 = straight through
  // v0.4.8 scroll presets: the curve of a scene change as a function of the scroll POSITION (pure; never of time)
  var EASES = { linear: function (t) { return t; }, smooth: function (t) { return t * t * (3 - 2 * t); },
    inout: function (t) { return t * t * t * (t * (6 * t - 15) + 10); }, out: function (t) { return 1 - (1 - t) * (1 - t) * (1 - t); } };
  function depthC(p, H, pl, ease) {
    var m = H.length, E = EASES[ease] || EASES.linear; pl = Math.max(0, Math.min(0.8, +pl || 0));
    if (p <= H[0]) return 0;
    if (p >= H[m - 1]) return m - 1;
    for (var k = 0; k < m - 1; k++) if (p < H[k + 1]) return k + E(seg((p - H[k]) / (H[k + 1] - H[k]), pl / 2, 1 - pl / 2));
    return m - 1;
  }
  function softC(t) { return 0.5 * t + 0.5 * easeInOut(t); }
  var easeOutC = function (t) { return easeOut(t); };
  function smoother(t) { t = clamp(t); return t * t * t * (t * (6 * t - 15) + 10); }   // v0.4.6: zero speed and acceleration at both ends
  function depthState(p, o) {
    var n = Math.max(1, o.slides || 1), reveal = !!o.reveal, ncards = o.cards || 0, m = depthBeats(n, reveal, ncards);
    var H = depthHolds(m, o.first, o.last), c = depthC(p, H, o.natural ? (o.plateau == null ? 0.3 : o.plateau) : 0, o.natural ? o.ease : null), out = { slides: [], cards: [], cols: [], btns: [], text: { o: 1 } }, k;
    // v0.4.6 smooth mode: every window eases in AND out (zero speed at both ends), so the motion's speed has no corner
    // anywhere (the playhead itself is already smooth in time); tween mode keeps the v0.4.5 curves
    var easeOut = o.smooth ? smoother : easeOutC, soft = o.smooth ? smoother : softC, lin = o.smooth ? smoother : function (x) { return x; };
    var u = function (j) { return clamp(c - (j - 1)); };   // progress of the move INTO slide j
    var rv = reveal ? clamp(c - (n - 1)) : 0, re = easeInOut(seg(rv, 0, 0.62)), q = reveal ? Math.max(0, c - n) : 0;
    if (o.smooth) q = Math.floor(q) + smoother(q - Math.floor(q));   // card steps ease in and out too (same value at every hold)
    // entrance (when the stage is not the page opener) and exit (when a scene follows)
    var ent = o.first ? 1 : easeOut(seg(p, 0, H[0] * 0.85 || 0.0001)), ex = o.last ? 0 : easeInOut(seg(p, H[m - 1] + 0.02, 0.985));
    out.stage = { o: o.first ? 1 - 0.5 * ex : Math.min(ent, 1 - 0.5 * ex) };   // RIDANZA v0.5.1: dim, never black
    out.box = { s: 1 - 0.05 * ex + (o.first ? 0 : 0.04 * (1 - ent)), y: -24 * ex };
    var intro = o.first ? easeOut(seg(o.intro == null ? 1 : o.intro, 0.12, 1)) : easeOut(seg(p, H[0] * 0.25, H[0] || 0.0001));
    for (k = 0; k < n; k++) {
      var uin = k === 0 ? 1 : u(k), uout = k < n - 1 ? u(k + 1) : 0;
      // the move already eases (tween) so the panel's own curve stays gentle: half linear, half ease-in-out
      var cov = k === 0 ? 1 : soft(seg(uin, 0, 0.6)), push = k < n - 1 ? soft(seg(uout, 0, 0.6)) : 0;
      var rise = k === 0 ? intro : easeOut(seg(uin, 0.45, 1)), sink = k < n - 1 ? soft(seg(uout, 0, 0.45)) : 0;
      var vis = (k === 0 || uin > 0) && !(k < n - 1 && uout >= 1);
      var zs = 1 + 0.08 * (1 - cov) + (k === n - 1 ? 0.06 * re : 0);
      var t = { y: 104 * (1 - rise), s: 1, o: 1 }, tw = { x: 0, y: 0, s: 1, o: 1 };
      if (o.exit === "zoom" && k < n - 1) { tw.s = 1 + 1.6 * easeIn(seg(uout, 0, 0.6)); tw.o = 1 - lin(seg(uout, 0.1, 0.6)); }
      else t.y += 104 * sink;
      if (k === n - 1 && reveal && o.T) { tw.x = o.T.dx * re; tw.y = o.T.dy * re; tw.s = 1 + (o.T.s - 1) * re; }
      // RIDANZA v0.5 scroll parallax (after ScrollCraft's scroll-scrubbed layers): r runs -1..1 with the raw scroll position
      // around this scene's hold, even where the scene itself rests, so the title layer and the photo always travel at
      // different speeds (CSS --ds-r). The last scene's drift fades out as the detail reveal takes the title away.
      var gap = m > 1 ? H[1] - H[0] : 1, r = Math.max(-1, Math.min(1, (p - H[Math.min(k, m - 1)]) / (gap || 1)));
      if (k === n - 1 && reveal && r > 0) r *= 1 - re;
      // RIDANZA v0.5.1: scenes blend: the next one fades in over the old one while settling from a slight zoom and a
      // short rise (no hard panel edge); the old one drifts up a little underneath
      var fade = k === 0 ? 1 : smoother(seg(uin, 0, 0.62));
      out.slides.push({ r: r, o: vis ? fade : 0, pan: { y: 16 * (1 - cov) - 12 * push }, zoom: { s: zs }, tw: tw, t: t,
        cut: { o: k === n - 1 && reveal ? 1 - lin(seg(rv, 0.05, 0.5)) : 1 }, scrim: { o: k === n - 1 ? 0.62 * re : 0 } });
      out.cols.push({ o: k === 0 ? 1 : easeInOut(seg(uin, 0.05, 0.6)) });
    }
    // buttons: runs of slides that share one button (o.runs = [[from, to], ...]); triangle weights sum to 1
    var runs = o.runs || [];
    for (k = 0; k < runs.length; k++) {
      var w = 0;
      for (var j = runs[k][0]; j <= runs[k][1]; j++) w += lin(Math.max(0, 1 - Math.abs(Math.min(c, n - 1) - j)));
      out.btns.push({ o: clamp(w) * (1 - lin(seg(rv, 0, 0.35))) });
    }
    var f = c < n - 1 ? c - Math.floor(c) : 0;
    out.nav = { o: f > 0 ? 1 - Math.min(lin(seg(f, 0, 0.12)), 1 - lin(seg(f, 0.55, 0.8))) : 1 };
    out.rail = { y: 100 * Math.min(c, n - 1), o: 1 - lin(seg(rv, 0, 0.4)) };
    out.dark = { o: 0.28 * re };
    out.para = { o: easeOut(seg(rv, 0.45, 0.9)), y: 26 * (1 - easeOut(seg(rv, 0.45, 0.9))) };
    for (k = 0; k < ncards; k++) {
      var cl = seg(rv, 0.42 + 0.1 * Math.min(k, 3), 0.9 + 0.035 * Math.min(k, 3)), ci = easeOut(cl);
      var stp = o.step || 36.5, at = stp * (k - q);   // a card that moves out past the first slot fades as it leaves (the reference)
      out.cards.push({ o: lin(seg(cl, 0, 0.55)) * (1 - lin(seg(-at, 0, stp * 0.7))), x: 60 * (1 - ci) - stp * q });
    }
    var steps = reveal ? Math.min(3, Math.max(0, ncards - 2)) : 0;
    out.prog = { o: easeOut(seg(rv, 0.6, 1)), s: (1 + Math.min(q, steps)) / (1 + steps) };
    out.c = c; out.beats = m;
    return out;
  }
  // ---- v0.4.4 "tween" mode (pure parts). The scroll position only picks the beat (a hold of a scene); a timed tween
  // with ease-in-out moves a playhead a (in beats) to it. A new target restarts the tween from the current position
  // AND speed (a cubic Hermite term), so a change of mind never snaps; a flick across several beats plays them all,
  // a little faster. Beats are hold ranges [lo, hi] in page pixels; the playhead maps back to a virtual scroll position.
  function pickBeat(beats, y, dir, idx, f) {
    var N = beats.length; f = f == null ? 0.2 : f;
    if (!N) return 0;
    idx = Math.max(0, Math.min(N - 1, idx | 0));
    while (idx < N - 1 && (y >= beats[idx + 1].lo || (dir > 0 && y > beats[idx].hi + f * (beats[idx + 1].lo - beats[idx].hi)))) idx++;
    while (idx > 0 && (y <= beats[idx - 1].hi || (dir < 0 && y < beats[idx].lo - f * (beats[idx].lo - beats[idx - 1].hi)))) idx--;
    return idx;
  }
  function nearestBeat(beats, y) {
    for (var k = 0; k < beats.length - 1; k++) if (y < (beats[k].hi + beats[k + 1].lo) / 2) return k;
    return Math.max(0, beats.length - 1);
  }
  function beatY(beats, a) {
    var N = beats.length; if (!N) return 0;
    if (a <= 0) return beats[0].lo;
    if (a >= N - 1) return beats[N - 1].lo;
    var k = Math.floor(a), f = a - k;
    return beats[k].hi + f * (beats[k + 1].lo - beats[k].hi);
  }
  // tw: {a0, m0 (beats per ms), a1, t0, D (ms)} -> {a, v, done}
  // the tween's ease: ease-in-out cubic = cubic-bezier(.65,0,.35,1) (the t215u brief): a slow start and a slow
  // settle around a 1.75-2 s move. easeInOut above is that curve; easeInOutD is its derivative (for retargeting).
  function easeInOutD(t) { t = clamp(t); return t < 0.5 ? 12 * t * t : 3 * Math.pow(-2 * t + 2, 2); }
  function easeTw(t) { return easeInOut(t); }
  function easeTwD(t) { return easeInOutD(t); }
  function tweenAt(tw, now) {
    var D = tw.D, t = D > 0 ? clamp((now - tw.t0) / D) : 1;
    if (t >= 1) return { a: tw.a1, v: 0, done: true };
    var E = easeTw(t), h10 = t * t * t - 2 * t * t + t, dh = 3 * t * t - 4 * t + 1;
    return { a: tw.a1 + (tw.a0 - tw.a1) * (1 - E) + tw.m0 * D * h10, v: ((tw.a1 - tw.a0) * easeTwD(t)) / D + tw.m0 * dh, done: false };
  }
  // how long a move from a0 to a1 takes: one beat = base ms; a shorter (reversed) move is shorter; several beats share
  function tweenMs(a0, a1, base) {
    var d = Math.abs(a1 - a0);
    return d <= 1 ? base * Math.max(0.45, d) : Math.min(base * 3, base * (1 + 0.55 * (d - 1)));
  }
  function retarget(tw, now, a1, base, a) {  // a new tween from the current position and speed (never snaps)
    var cur = tw ? tweenAt(tw, now) : { a: a, v: 0 };
    if (tw && cur.done) cur.v = 0;
    return { a0: cur.a, m0: cur.v, a1: a1, t0: now, D: tweenMs(cur.a, a1, base) };
  }
  // ---- v0.4.6 "smooth" mode (pure parts). The scroll position gives a TARGET playhead T (in beats) continuously: at a
  // hold it is that beat; across the gap between two holds it runs linearly from one beat to the next, with a short
  // rest (dwell) at each end. The shown playhead a follows T through two stages, both framerate-independent (fixed
  // 1/240 s sub-steps): (1) r chases T exponentially (time constant tau) but never faster than vmax beats/s (a long
  // flick raises the limit gently with the distance left), (2) a critically damped spring pulls a toward r
  // (natural frequency w, no overshoot). r has a continuous position, so a's acceleration is bounded and continuous:
  // speed ramps up and down gently, a burst of wheel/trackpad input or a jump of the scroll position never makes it
  // jump, and scrolling back plays the same motion in reverse. Nothing here touches the scroll itself.
  function smoothParams(sm) {  // sm: 0 (tight) .. 1 (soft); 0.5 = default (a scene change settles in about 1.5 s)
    sm = clamp(sm == null || isNaN(sm) ? 0.5 : +sm);
    return { tau: 0.06 + 0.3 * sm, w: 9 - 5 * sm, vmax: 1.6 - 0.8 * sm };
  }
  function beatAt(beats, y, dwell) {  // continuous target playhead for scroll position y
    var N = beats.length; dwell = dwell == null ? 0.3 : Math.max(0, Math.min(0.8, dwell));
    if (!N) return 0;
    for (var k = 0; k < N; k++) {
      if (y <= beats[k].hi) return k === 0 || y >= beats[k].lo ? k : k - 1 + seg((y - beats[k - 1].hi) / Math.max(1, beats[k].lo - beats[k - 1].hi), dwell / 2, 1 - dwell / 2);
    }
    return N - 1;
  }
  // one frame: st = {a, v, r} (mutated and returned, with rest = true once settled on T); dt in seconds
  function smoothStep(st, T, dt, P) {
    P = P || smoothParams(0.5);
    dt = Math.max(0, Math.min(0.1, +dt || 0));
    var n = Math.max(1, Math.ceil(dt * 240 - 1e-9)), h = dt / n, w = P.w;
    for (var i = 0; i < n && dt > 0; i++) {
      var e = T - st.r, cap = P.vmax * (1 + 0.5 * Math.max(0, Math.abs(e) - 1)), rate = e / P.tau;
      st.r += (rate > cap ? cap : rate < -cap ? -cap : rate) * h;
      st.v += (w * w * (st.r - st.a) - 2 * w * st.v) * h;   // semi-implicit Euler: stable for w * h << 1
      st.a += st.v * h;
    }
    st.rest = Math.abs(T - st.a) < 2e-4 && Math.abs(st.v) < 2e-3 && Math.abs(T - st.r) < 2e-4;
    if (st.rest) { st.a = st.r = T; st.v = 0; }
    return st;
  }
  var api = { clamp: clamp, seg: seg, easeOut: easeOut, easeIn: easeIn, spring: spring, tileItem: tileItem, heroParts: heroParts, sceneState: sceneState, W: W,
    tourState: tourState, tourBounds: tourBounds, tourHolds: tourHolds, easeInOut: easeInOut, POSES: POSES, POSES_M: POSES_M, pose: pose, unwrap: unwrap,
    viaPose: viaPose, pathPose: pathPose, fitPose: fitPose, pickBeat: pickBeat, nearestBeat: nearestBeat, beatY: beatY, tweenAt: tweenAt, tweenMs: tweenMs,
    retarget: retarget, sceneHolds: sceneHolds, easeTw: easeTw,
    depthState: depthState, depthHolds: depthHolds, depthBeats: depthBeats, depthC: depthC, EASES: EASES,  // v0.4.5
    smoothParams: smoothParams, smoothStep: smoothStep, beatAt: beatAt };  // v0.4.6
  if (typeof module === "object" && module && module.exports) module.exports = api;
  if (typeof document === "undefined") return;
  root.V2TScenes = api;

  // ------------------------------------------------------------------ the page
  var html = document.documentElement, mq = root.matchMedia ? root.matchMedia("(prefers-reduced-motion: reduce)") : null;
  function reduced() { return !!(mq && mq.matches); }
  html.classList.add(reduced() ? "sc-reduced" : "sc-on");
  var S = [], R = [], back = null, pill = null, pillN = null, vh = 0, vw = 0, queued = false, t0 = 0, introDone = false, io = null, lastActive = null;
  var INTRO_MS = 1300;
  // tween mode state: beats (hold ranges), the playhead a, the running tween, the beat the scroll picked, scroll direction
  var TW = { on: false, beats: [], a: 0, tw: null, idx: 0, lastY: 0, dir: 0, ready: false, runs: [], speed: 1,
    sm: null, st: { a: 0, v: 0, r: 0, rest: true }, t: 0, dwell: 0.3,  // v0.4.6 smooth mode: sm = smoothing (null = tween)
    nat: null, ny: null, nt: 0 };  // v0.4.7 natural mode: nat = visual lerp 0..1 (0 = none: the scenes ARE the scroll position)
  api.tweenState = TW;
  function q(el, sel) { return Array.prototype.slice.call(el.querySelectorAll(sel)); }
  function css(el, prop, v) { if (el.__sc === undefined) el.__sc = {}; if (el.__sc[prop] !== v) { el.__sc[prop] = v; el.style[prop] = v; } }
  function put(el, st, base) {
    if (!el || !st) return;
    css(el, "opacity", st.o == null ? "" : (st.o < 0.001 ? "0" : st.o > 0.999 ? "1" : st.o.toFixed(3)));
    if (st.s != null || st.y != null || st.x != null) {
      var s = st.s == null ? 1 : st.s, y = st.y == null ? 0 : st.y, x = st.x == null ? 0 : st.x;
      css(el, "transform", (base || "") + (Math.abs(y) < 0.05 && Math.abs(x) < 0.05 && Math.abs(s - 1) < 0.0005 ? (base ? "" : "none")
        : "translate3d(" + (Math.abs(x) < 0.05 ? "0" : x.toFixed(2) + "px") + "," + y.toFixed(2) + "px,0) scale(" + s.toFixed(4) + ")"));
    }
  }
  function pct(el, x, y, sc) {  // translate in % of the element's own size (+ scale)
    if (!el) return;
    css(el, "transform", Math.abs(x) < 0.01 && Math.abs(y) < 0.01 && Math.abs(sc - 1) < 0.0005 ? "none"
      : "translate3d(" + x.toFixed(2) + "%," + y.toFixed(2) + "%,0)" + (Math.abs(sc - 1) < 0.0005 ? "" : " scale(" + sc.toFixed(4) + ")"));
  }
  function op(el, o) { if (el) css(el, "opacity", o < 0.001 ? "0" : o > 0.999 ? "1" : o.toFixed(3)); }
  function cssv(el, prop, v) { if (el.__sc === undefined) el.__sc = {}; if (el.__sc[prop] !== v) { el.__sc[prop] = v; el.style.setProperty(prop, v); } }  // v0.4.8: a custom property
  function putDepth(s, st) {  // v0.4.5: write a depth-title stage (transform and opacity only)
    var D = s.ds, k;
    put(s.stage, st.stage);
    if (D.box) css(D.box, "transform", Math.abs(st.box.s - 1) < 0.0005 && Math.abs(st.box.y) < 0.05 ? "none" : "translate3d(0," + st.box.y.toFixed(1) + "px,0) scale(" + st.box.s.toFixed(4) + ")");
    for (k = 0; k < D.slides.length; k++) {
      var E2 = D.slides[k], v = st.slides[k];
      op(E2.a, v.o);
      if (!v.o) continue;
      pct(E2.pan, 0, v.pan.y, 1);
      cssv(E2.a, "--ds-r", (v.r || 0).toFixed(4));   // RIDANZA v0.5: scroll parallax (v2t-depth.css)
      pct(E2.plate, 0, 0, v.zoom.s); pct(E2.cut, 0, 0, v.zoom.s);
      for (var li = 0; li < E2.lays.length; li++) pct(E2.lays[li], 0, 0, v.zoom.s);   // v0.4.8: extra image layers move like the photo
      op(E2.cut, v.cut.o); op(E2.scrim, v.scrim.o);
      var twT = Math.abs(v.tw.x) < 0.05 && Math.abs(v.tw.y) < 0.05 && Math.abs(v.tw.s - 1) < 0.0005 ? "none"
        : "translate3d(" + v.tw.x.toFixed(1) + "px," + v.tw.y.toFixed(1) + "px,0) scale(" + v.tw.s.toFixed(4) + ")";
      // v0.4.8: the text area clips the title only while it rests in place (it may leave the area when it moves away)
      cssv(E2.a, "--ds-df", twT === "none" ? "0" : "1");
      if (E2.tw) { css(E2.tw, "transform", twT); op(E2.tw, v.tw.o); }
      if (E2.tw2) { css(E2.tw2, "transform", twT); op(E2.tw2, v.tw.o); }   // v0.4.6: the front letters move with the title
      pct(E2.t, 0, v.t.y, 1); pct(E2.t2, 0, v.t.y, 1);
    }
    for (k = 0; k < D.cols.length; k++) op(D.cols[k], st.cols[k].o);
    for (k = 0; k < D.btns.length; k++) op(D.btns[k], st.btns[k].o);
    op(D.nav, st.nav.o); op(D.dark, st.dark.o);
    if (D.rail) { pct(D.rail, 0, st.rail.y, 1); op(D.rail.parentNode, st.rail.o); }
    if (D.para) { op(D.para, st.para.o); css(D.para, "transform", st.para.y < 0.05 ? "none" : "translate3d(0," + st.para.y.toFixed(1) + "px,0)"); }
    for (k = 0; k < D.cards.length; k++) { op(D.cards[k], st.cards[k].o); css(D.cards[k], "transform", Math.abs(st.cards[k].x) < 0.01 ? "none" : "translate3d(" + st.cards[k].x.toFixed(2) + "cqw,0,0)"); }
    if (D.prog) { op(D.prog.parentNode, st.prog.o); css(D.prog, "transform", "scaleX(" + st.prog.s.toFixed(3) + ")"); }
  }
  function collect() {
    S = q(document, "[data-sc]").map(function (sec) {
      var d = sec.dataset;
      return { sec: sec, kind: d.sc, first: d.scFirst != null, last: d.scLast != null, n: d.scN, back: d.scBack || "",
        spring: parseFloat(d.scSpring), stagger: parseFloat(d.scStagger), tw: parseFloat(d.scTw) || 0, style: d.scStyle || "pop",
        stage: sec.querySelector("[data-sc-stage]"), media: q(sec, "[data-sc-media]"), text: q(sec, "[data-sc-text]"),
        lead: sec.querySelector("[data-sc-lead]"), items: q(sec, "[data-sc-i]"), top: 0, h: 0, live: null, near: null, vis: null,
        steps: q(sec, "[data-sc-step]"), screens: q(sec, "[data-sc-screen]"), nums: q(sec, "[data-sc-num]"),
        phone: sec.querySelector("[data-sc-phone]"), bg: sec.querySelector("[data-sc-bg]"), glow: sec.querySelector("[data-sc-glow]"),
        bar: sec.querySelector("[data-sc-bar]"), spot: sec.querySelector("[data-sc-spot]"), chrome: q(sec, "[data-sc-chrome]"),
        poses: q(sec, "[data-sc-step]").map(function (el) { return el.getAttribute("data-pose") || ""; }), from: null, ph: 0,
        ds: d.sc === "depth" ? depthEls(sec) : null };  // v0.4.5
    });
    R = q(document, "[data-sc-rel]").map(function (sec) { return { sec: sec, n: sec.getAttribute("data-sc-rel"), top: 0, h: 0 }; });
    back = document.querySelector(".sc-back"); pill = document.querySelector(".sc-pill"); pillN = pill && pill.querySelector("b");
    TW.on = S.some(function (s) { return s.tw > 0; });
    var smv = S.map(function (s) { return parseFloat(s.sec.getAttribute("data-sc-smooth")); }).filter(function (v) { return !isNaN(v); });
    if (!TW.smLive) TW.sm = smv.length ? smv[0] : null;   // v0.4.6 (dev mode may have set it live)
    // v0.4.7 natural mode (data-sc-natural = the light visual lerp, 0 = off): the native scroll position scrubs every
    // scene directly through position:sticky. No beats, no holds, no dwell, no spring, no scrollTo: nothing holds the page.
    var nv = S.map(function (s) { return parseFloat(s.sec.getAttribute("data-sc-natural")); }).filter(function (v) { return !isNaN(v); });
    if (!TW.natLive) TW.nat = nv.length ? nv[0] : null;
    if (!TW.feelLive) {   // v0.4.8 scroll presets: the depth curve and rest share (data-sc-ease / data-sc-hold)
      var es = S.map(function (s) { return s.sec.getAttribute("data-sc-ease"); }).filter(Boolean), hs = S.map(function (s) { return parseFloat(s.sec.getAttribute("data-sc-hold")); }).filter(function (v) { return !isNaN(v); });
      TW.ease = es.length ? es[0] : "linear"; TW.hold = hs.length ? hs[0] : 0.3;
    }
    if (TW.nat != null) { TW.on = false; TW.sm = null; }
    html.classList.toggle("sc-natural", TW.nat != null);
    html.classList.toggle("sc-smooth", TW.sm != null);
    html.classList.toggle("sc-tween", TW.on);
  }
  // v0.4.5: the elements of a depth-title stage
  function depthEls(sec) {
    var sl = q(sec, "[data-ds-slide]").map(function (a) {
      return { a: a, pan: a.querySelector("[data-ds-pan]"), plate: a.querySelector("[data-ds-plate]"), cut: a.querySelector("[data-ds-cut]"),
        tw: a.querySelector("[data-ds-tw]"), t: a.querySelector("[data-ds-t]"), scrim: a.querySelector("[data-ds-scrim]"),
        tw2: a.querySelector("[data-ds-tw2]"), t2: a.querySelector("[data-ds-t2]"), lays: q(a, "[data-ds-lay]") };  // v0.4.6: the front copy of the title
    });
    var btns = q(sec, "[data-ds-btn]"), cards = q(sec, "[data-ds-card]");
    return { slides: sl, box: sec.querySelector("[data-ds-box]"), nav: sec.querySelector("[data-ds-nav]"), rail: sec.querySelector("[data-ds-rail]"),
      cols: q(sec, "[data-ds-col]"), dark: sec.querySelector("[data-ds-dark]"), para: sec.querySelector("[data-ds-para]"), cards: cards,
      prog: sec.querySelector("[data-ds-prog]"), btns: btns, reveal: sec.hasAttribute("data-ds-reveal"), exit: sec.getAttribute("data-exit") || "sink",
      runs: btns.map(function (b) { var r = (b.getAttribute("data-ds-btn") || "0-0").split("-"); return [+r[0], +r[1]]; }), T: null, step: 36.5 };
  }
  // hold ranges of a scene, as fractions of its pinned scroll (the beats of tween mode)
  function sceneHolds(kind, o) {
    if (kind === "depth") return depthHolds(depthBeats(o.slides || 1, o.reveal, o.cards), o.first, o.last).map(function (h) { return [h, h]; });  // v0.4.5
    if (kind === "tour") {
      var H = tourHolds(o.steps || 1, o.last), out = H.map(function (h) { return [h, h]; });
      if (o.last) out[out.length - 1][1] = 1;
      return out;
    }
    if (kind === "hero") return [[o.first ? 0 : W.hero.inB, o.last ? 1 : W.hero.outA]];
    var L = o.lead ? W.lead : W.tiles;
    return [[o.first && !o.lead ? 0 : L.tilesIn[1], o.last ? 1 : L.tilesOut[0]]];
  }
  function offsetIn(el, stop) { var x = 0, y = 0; while (el && el !== stop) { x += el.offsetLeft; y += el.offsetTop; el = el.offsetParent; } return { x: x, y: y }; }
  function measure() {  // layout reads: only here (load, resize, content size changes), never in the scroll frame
    vh = root.innerHeight || 1; vw = root.innerWidth || 1;
    var y = root.scrollY || root.pageYOffset || 0;
    S.concat(R).forEach(function (s) { var r = s.sec.getBoundingClientRect(); s.top = r.top + y; s.h = r.height; });
    // the phone's own height, and the tile it comes out of (the last tile of a tile scene just before the tour)
    S.forEach(function (s, k) {
      if (s.kind !== "tour" || !s.phone) return;
      s.ph = s.phone.offsetHeight || 0.68 * vh;
      var prev = S[k - 1], t = prev && prev.kind === "tiles" && prev.items[prev.items.length - 1];
      s.from = null;
      if (t && prev.stage && TW.on) {
        var o = offsetIn(t, null), st = offsetIn(prev.stage, null);
        s.from = { x: (o.x - st.x + t.offsetWidth / 2) / vw * 100, y: (o.y - st.y + t.offsetHeight / 2) / vh * 100, h: t.offsetHeight / vh * 100 };
        if (!(s.from.h > 5)) s.from = null;
      }
    });
    // v0.4.5 depth stages: where the last title goes in the detail reveal (top left of the container), and the card step
    S.forEach(function (s) {
      var D = s.ds; if (!D || !D.box) return;
      var last = D.slides[D.slides.length - 1], W = D.box.offsetWidth || vw, Hh = D.box.offsetHeight || vh;
      D.step = parseFloat(getComputedStyle(D.box.querySelector(".ds-cards") || D.box).getPropertyValue("--ds-step")) || 36.5;
      D.T = null;
      if (D.reveal && last && last.tw) {
        var tw = last.tw, tp = tw.parentNode, o = offsetIn(tw, D.box), mob = vw <= 640;
        // v0.4.7: a title fitted into its reference box (.ds-boxed) is placed by its top and a translate + scaleX
        // (about its centre) on .ds-tpos instead of being centred with translateY(-50%)
        var boxed = tp.classList.contains("ds-boxed"), bX = 0, bS = 1;
        if (boxed) { var mt = /translate3d\(([-\d.]+)px/.exec(tp.style.transform || ""), ms = /scaleX\(([-\d.]+)\)/.exec(tp.style.transform || ""); bX = mt ? +mt[1] : 0; bS = ms ? +ms[1] : 1; }
        var tpo = offsetIn(tp, D.box), cx0 = tpo.x + tp.offsetWidth / 2, vx = boxed ? cx0 + bX + (o.x - cx0) * bS : o.x;
        var top = boxed ? o.y : o.y - tp.offsetHeight / 2, h = tw.offsetHeight || 1;   // .ds-tpos is centred with translateY(-50%)
        var fs = parseFloat(getComputedStyle(tw.firstElementChild || tw).fontSize) || h, lines = Math.max(1, Math.round(h / (fs * 1.02)));
        var padX = boxed ? 0.34 : 0.2, padY = boxed ? 0.16 : 0;
        if (boxed) lines = Math.max(1, Math.round((h - 2 * padY * fs) / (fs * 0.88)));
        // the reference: the title lands top left, cap height ~7% of the container (5% on phones), its top level with the cards
        var sc = Math.min(1, (mob ? 0.86 : 0.24) * W / ((tw.offsetWidth || W) * bS), Math.max(0.08, (mob ? 0.05 : 0.07) * Hh / (0.86 * fs)));   // and clear of the cards
        if (boxed) {   // v0.4.7: a fitted title can be on two or three lines: keep the whole block above the detail's copy
          var para = D.box.querySelector("[data-ds-para]"), ink = fs * (0.86 + (lines - 1) * 0.88);
          var room = para ? offsetIn(para, D.box).y - Hh * (mob ? 0.1 : 0.3) - 0.03 * Hh : 0;
          if (room > 0 && ink * sc > room) sc = Math.max(0.08, room / ink);
        }
        D.T = { dx: (W * 0.055 - vx - fs * padX * sc * bS) / bS, dy: Hh * (mob ? 0.1 : 0.3) - top - (fs * (0.07 + padY)) * sc, s: sc, lines: lines };
      }
    });
    // tween mode: beats in page pixels; scene runs (consecutive scenes) release like sticky at their ends
    TW.beats = []; TW.runs = [];
    if (TW.on) {
      S.forEach(function (s) {
        var span = Math.max(1, s.h - vh);
        sceneHolds(s.kind, { steps: s.steps.length, last: s.last, first: s.first, lead: !!s.lead,
          slides: s.ds && s.ds.slides.length, reveal: s.ds && s.ds.reveal, cards: s.ds && s.ds.cards.length }).forEach(function (h) {
          TW.beats.push({ lo: s.top + span * h[0], hi: s.top + span * h[1], s: s });
        });
        var run = TW.runs[TW.runs.length - 1];
        if (run && s.sec.hasAttribute("data-sc-follow")) { run.end = s.top + s.h - vh; run.list.push(s); }
        else TW.runs.push({ start: s.top, end: s.top + s.h - vh, list: [s] });
        s.run = TW.runs[TW.runs.length - 1];
      });
      TW.beats.sort(function (a, b) { return a.lo - b.lo; });
      TW.idx = nearestBeat(TW.beats, y); TW.a = TW.idx; TW.tw = null; TW.lastY = y; TW.ready = true;
      if (TW.sm != null) {  // v0.4.6: start settled on the scroll position (a reload mid-page, a resize)
        var T0 = beatAt(TW.beats, y, TW.dwell);
        if (!TW.started || TW.resetOnMeasure) { TW.st = { a: T0, v: 0, r: T0, rest: true }; TW.started = true; TW.resetOnMeasure = false; }
        TW.a = TW.st.a; TW.t = 0;
      }
    }
    kick();
  }
  function clear() {
    S.forEach(function (s) {
      [s.stage, s.lead, s.phone, s.phone && s.phone.parentNode, s.bg, s.glow, s.bar, s.spot].concat(s.media, s.text, s.items, s.steps, s.screens, s.nums, s.chrome).forEach(function (el) { if (el) { el.style.opacity = ""; el.style.transform = ""; el.__sc = undefined; } });
      if (s.ds) {  // v0.4.5
        var D = s.ds, els = [D.box, D.nav, D.rail, D.rail && D.rail.parentNode, D.dark, D.para, D.prog, D.prog && D.prog.parentNode].concat(D.cols, D.btns, D.cards);
        D.slides.forEach(function (x) { els.push(x.a, x.pan, x.plate, x.cut, x.tw, x.t, x.scrim, x.tw2, x.t2); });
        els.forEach(function (el) { if (el) { el.style.opacity = ""; el.style.transform = ""; el.__sc = undefined; } });
      }
      s.sec.classList.remove("sc-live", "sc-near", "sc-vis"); s.live = s.near = s.vis = null;
    });
  }
  function nowMs(now) { return (root.performance && performance.now ? performance.now() : now || 0); }
  function frame(now) {
    queued = false;
    if (!html.classList.contains("sc-on")) return;
    var y = root.scrollY || root.pageYOffset || 0, intro = 1, active = null, vy = y, again = false, t = nowMs(now);
    if (!introDone) { intro = clamp((t - t0) / INTRO_MS); if (intro >= 1) introDone = true; }
    if (TW.on && TW.beats.length && TW.sm != null) {  // v0.4.6 smooth mode: the playhead follows the scroll through the spring
      var Tg = beatAt(TW.beats, y, TW.dwell), dts = TW.t ? (t - TW.t) / 1000 : 1 / 60;
      TW.t = t;
      smoothStep(TW.st, Tg, dts, smoothParams(TW.sm));
      TW.a = Math.max(0, Math.min(TW.beats.length - 1, TW.st.a));
      if (TW.st.rest) TW.t = 0; else again = true;
      vy = beatY(TW.beats, TW.a);
    } else if (TW.nat != null) {  // v0.4.7 natural mode: the scroll position itself (a very light lerp at most: <= 80 ms)
      if (TW.nat > 0 && TW.ny != null && Math.abs(y - TW.ny) > 0.25) {
        var dtn = TW.nt ? Math.max(0, Math.min(0.1, (t - TW.nt) / 1000)) : 1 / 60;
        TW.ny += (y - TW.ny) * (1 - Math.exp(-dtn / (0.08 * clamp(TW.nat))));
        again = true;
      } else TW.ny = y;
      TW.nt = again ? t : 0;
      vy = TW.ny;
    } else if (TW.on && TW.beats.length) {  // tween mode: the scroll picks the beat; the playhead eases to it
      var dir = y > TW.lastY + 0.5 ? 1 : y < TW.lastY - 0.5 ? -1 : 0;
      TW.lastY = y; if (dir) TW.dir = dir;
      var idx = pickBeat(TW.beats, y, dir, TW.idx, 0.2);
      if (idx !== TW.idx || (TW.tw && TW.tw.a1 !== idx)) {
        TW.idx = idx;
        var lo = Math.min(TW.a, idx), gap = TW.beats[Math.min(TW.beats.length - 1, Math.floor(lo) + 1)] || TW.beats[idx];
        var base = (gap.s.tw || 1.8) * 1000 / (TW.speed || 1);
        TW.tw = retarget(TW.tw, t, idx, base, TW.a);
      }
      if (TW.tw) { var cur = tweenAt(TW.tw, t); TW.a = Math.max(0, Math.min(TW.beats.length - 1, cur.a)); if (cur.done) TW.tw = null; else again = true; }
      vy = beatY(TW.beats, TW.a);
    }
    var mid = vy + vh * 0.5;
    for (var k = 0; k < S.length; k++) {
      var s = S[k], span = Math.max(1, s.h - vh), p = (vy - s.top) / span;
      var near = vy + 2 * vh > s.top && vy < s.top + s.h + vh, live = (p > 0 && p < 1) || (s.first && p <= 0) || (s.last && p >= 1);
      if (s.kind === "tour" && s.from && p <= 0 && (vy - s.top) / vh > -0.55) live = true;
      if (!active && (p < 1 || (s.last && mid < s.top + s.h)) && (p >= 0 || (s.first && k === 0))) active = s;  // the pinned scene (overlaps resolve to it)
      if (near !== s.near) { s.near = near; s.sec.classList.toggle("sc-near", near); if (near && !s.dec) predecode(s); }
      if (live !== s.live) { s.live = live; s.sec.classList.toggle("sc-live", live); }
      if (TW.on && s.stage) {  // fixed stages: visible only around their scene; the run releases like sticky at its ends
        var vis = near && (live || (p > -0.6 && p < 1.02));
        if (vis !== s.vis) { s.vis = vis; s.sec.classList.toggle("sc-vis", vis); }
        var R0 = s.run || { start: s.top, end: s.top + s.h - vh }, ty = y < R0.start ? R0.start - y : y > R0.end ? R0.end - y : 0;
        css(s.stage, "transform", Math.abs(ty) < 0.5 ? "none" : "translate3d(0," + ty.toFixed(1) + "px,0)");
      }
      if (!near && s.done) continue;
      s.done = !near;
      var st = sceneState(p, { kind: s.kind, items: s.items.length, spring: isNaN(s.spring) ? 1 : s.spring, stagger: isNaN(s.stagger) ? 0.15 : s.stagger,
        first: s.first, last: s.last, lead: !!s.lead, intro: s.first ? intro : null, steps: s.steps.length, style: s.style, vw: vw, vh: vh,
        tween: TW.on, pv: (vy - s.top) / vh, span: span / vh, ph: s.ph, poses: s.poses, from: s.from, mobile: vw <= 640,
        slides: s.ds && s.ds.slides.length, reveal: s.ds && s.ds.reveal, cards: s.ds && s.ds.cards.length, runs: s.ds && s.ds.runs,
        T: s.ds && s.ds.T, step: s.ds && s.ds.step, exit: s.ds && s.ds.exit, smooth: TW.sm != null || TW.nat != null, natural: TW.nat != null,
        ease: TW.ease, plateau: TW.hold });
      if (s.kind === "depth") { putDepth(s, st); s.held = false; continue; }
      if (s.kind !== "tour") put(s.stage, st.stage);
      else css(s.stage, "opacity", st.stage.o > 0.5 ? "1" : "0");
      if (s.kind === "tour") {
        for (var j = 0; j < s.steps.length; j++) put(s.steps[j], st.steps[j]);
        for (j = 0; j < s.screens.length; j++) put(s.screens[j], st.screens[j]);
        for (j = 0; j < s.nums.length; j++) put(s.nums[j], st.screens[j]);
        put(s.bg, st.bg); put(s.glow, st.glow);
        s.chrome.forEach(function (el) { put(el, st.chrome); });
        if (s.phone) { css(s.phone.parentNode, "opacity", st.phone.o > 0.999 ? "1" : st.phone.o.toFixed(3)); css(s.phone, "transform", st.phone.tf); }  // opacity on the perspective wrapper keeps the 3D
        if (s.spot) { css(s.spot, "opacity", st.spot.o > 0.999 ? "1" : st.spot.o.toFixed(3)); css(s.spot, "transform", "translate3d(" + st.spot.x.toFixed(1) + "px," + st.spot.y.toFixed(1) + "px,0)"); }
        if (s.bar) css(s.bar, "transform", "translate3d(" + (st.bar.x * 100).toFixed(1) + "%,0,0)");
        for (j = 0; j < s.steps.length; j++) { var on = j === st.active; if (s.steps[j].__on !== on) { s.steps[j].__on = on; s.steps[j].classList.toggle("is-active", on); } }
      }
      s.media.forEach(function (el) { put(el, st.media); });
      s.text.forEach(function (el) { put(el, st.count && el.classList.contains("sc-count") ? st.count : st.text); });  // v0.4.4: the counter does not grow with the title
      put(s.lead, st.lead);
      for (var i = 0; i < s.items.length; i++) put(s.items[i], st.items[i]);
      // "v2t:scene-held" once each time the entrance has finished (a compare section sweeps its divider on it)
      var held = live && (st.steps ? st.phone.o > 0.999 && st.steps[0].o > 0.999 : st.stage ? st.stage.o > 0.999 && st.text.o > 0.999 : st.items.every(function (it) { return it.o > 0.999; }));
      if (held !== !!s.held) { s.held = held; if (held && typeof CustomEvent === "function") s.sec.dispatchEvent(new CustomEvent("v2t:scene-held")); }
    }
    var rel = null;
    if (TW.on && active && active.run && y > active.run.end + vh * 0.5) active = null;  // the run has scrolled away
    if (!active) for (var m = 0; m < R.length; m++) if (y + vh * 0.5 >= R[m].top && y + vh * 0.5 < R[m].top + R[m].h) rel = R[m];
    if (back) {
      var want = active && active.back ? active.back : "";
      if (want && back.textContent !== want) back.textContent = want;
      back.classList.toggle("is-on", !!want);
    }
    if (pill) {
      var n = active ? (active.kind === "depth" ? null : active.n) : rel ? rel.n : null;  // v0.4.5: the depth stage has its own nav
      if (n && pillN && pillN.textContent !== n) pillN.textContent = n;
      pill.classList.toggle("is-on", !!n);
      css(pill, "transform", "translate3d(0," + Math.max(0, 64 - y).toFixed(0) + "px,0)");  // below the site header at the very top
    }
    html.toggleAttribute("data-sc-moving", TW.nat != null ? again : TW.sm != null ? !TW.st.rest : !!TW.tw);
    if (active !== lastActive) lastActive = active;
    if (!introDone || again) kick();
  }
  // v0.4.4: a scene's images are fetched and decoded as it comes near, so a fixed stage never shows a blank frame while
  // a large photo decodes (lazy loading cannot see a clipped fixed stage). Only attributes and decode(); no styles.
  function predecode(s) {
    s.dec = true;
    q(s.sec, "img").forEach(function (im) { if (im.getAttribute("loading") === "lazy") im.setAttribute("loading", "eager"); if (im.decode) im.decode().catch(function () {}); });
  }
  function kick() { if (!queued) { queued = true; root.requestAnimationFrame(frame); } }
  // Keyboard users: focusing something inside a scene scrolls (natively, instantly) to that scene's hold, so the
  // focused element is never invisible (in tween mode the playhead then eases there). Nothing else is intercepted.
  function onFocus(e) {
    if (!html.classList.contains("sc-on") || TW.nat != null) return;   // v0.4.7 natural mode: never moves the page
    for (var k = 0; k < S.length; k++) {
      var s = S[k];
      if (s.sec.contains(e.target)) {
        var span = Math.max(1, s.h - vh), p = ((root.scrollY || 0) - s.top) / span, hold = s.kind === "hero" ? [0.32, 0.68] : s.lead ? [0.58, 0.6] : [0.38, 0.62];
        if (s.kind === "depth" && s.ds) {  // v0.4.5: the beat that shows the focused element (its scene, the button's run, the detail)
          var D = s.ds, Hd = depthHolds(depthBeats(D.slides.length, D.reveal, D.cards.length), s.first, s.last), bi = -1;
          for (var a = 0; a < D.slides.length; a++) if (D.slides[a].a.contains(e.target)) bi = a;
          for (a = 0; a < D.btns.length; a++) if (D.btns[a].contains(e.target)) { var cur = depthC(p, Hd); bi = Math.max(D.runs[a][0], Math.min(D.runs[a][1], Math.round(cur))); }
          if (D.box && D.box.querySelector("[data-ds-detail]") && D.box.querySelector("[data-ds-detail]").contains(e.target)) bi = D.slides.length;
          if (bi < 0) return;  // the nav: shown on every beat
          hold = [Hd[bi] - 0.002, Hd[bi] + 0.002];
        }
        if (s.kind === "tour") {  // the step that holds the focused element (e.g. the call-to-action button)
          var j = 0; for (var i = 0; i < s.steps.length; i++) if (s.steps[i].contains(e.target)) j = i;
          var H = tourHolds(s.steps.length, s.last); hold = [H[j] - 0.01, H[j] + 0.01];
        }
        if (p < hold[0] || p > hold[1]) root.scrollTo({ top: Math.round(s.top + span * (hold[0] + hold[1]) / 2), behavior: "instant" });  // v0.4.4: instant even under scroll-behavior:smooth
        return;
      }
    }
  }
  function fades() {  // reduced motion: tiles and headings fade in once as they enter the view (opacity only)
    if (io || !("IntersectionObserver" in root)) { q(document, "[data-sc-i],[data-sc-text]").forEach(function (el) { el.classList.add("sc-in"); }); return; }
    io = new IntersectionObserver(function (es) { es.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add("sc-in"); io.unobserve(en.target); } }); }, { rootMargin: "0px 0px -8% 0px" });
    q(document, "[data-sc-i],[data-sc-text]").forEach(function (el) { io.observe(el); });
  }
  // Released tile grids after the scenes (data-sc-pop) pop in once as they enter the view: a CSS transition on
  // opacity/transform, staggered. Hidden only under .sc-on (JS on, motion allowed), so they are visible without JS.
  function pops() {
    var els = q(document, "[data-sc-pop]");
    if (!els.length) return;
    if (!("IntersectionObserver" in root)) { els.forEach(function (el) { el.classList.add("sc-popped"); }); return; }
    var pio = new IntersectionObserver(function (es) { es.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add("sc-popped"); pio.unobserve(en.target); } }); }, { rootMargin: "0px 0px -12% 0px" });
    els.forEach(function (el) { pio.observe(el); });
  }
  // v0.4.6: hooks for the dev-mode panel (runtime/v2t-dev.js): re-read the page after it rebuilt a stage, and change
  // the smoothing live. Never used by a visitor's page otherwise.
  api.refresh = function () { clear(); collect(); if (!reduced()) measure(); };
  api.setSmoothing = function (v) { TW.sm = v == null ? null : clamp(+v); TW.smLive = true; html.classList.toggle("sc-smooth", TW.sm != null); kick(); };
  api.kick = function () { kick(); };
  // v0.4.7: every scene's hold positions in page pixels (any mode; tools and tests use it to find a scene). Read-only.
  api.holdYs = function () {
    var out = [];
    S.forEach(function (s) {
      var span = Math.max(1, s.h - vh);
      sceneHolds(s.kind, { steps: s.steps.length, last: s.last, first: s.first, lead: !!s.lead,
        slides: s.ds && s.ds.slides.length, reveal: s.ds && s.ds.reveal, cards: s.ds && s.ds.cards.length }).forEach(function (h) {
        out.push({ id: s.sec.getAttribute("data-block"), lo: s.top + span * h[0], hi: s.top + span * h[1] });
      });
    });
    return out.sort(function (a, b) { return a.lo - b.lo; });
  };
  api.remeasure = function () { if (html.classList.contains("sc-on")) measure(); };  // v0.4.7: after the depth titles were fitted (no clear: no flash)
  // v0.4.8 (dev mode): change the depth curve and rest share live ({ease, hold}); positional only, never moves the page
  api.setFeel = function (o) { o = o || {}; if (o.ease) TW.ease = EASES[o.ease] ? o.ease : "linear"; if (o.hold != null) TW.hold = Math.max(0, Math.min(0.6, +o.hold)); TW.feelLive = true; kick(); };
  api.feel = function () { return { ease: TW.ease, hold: TW.hold, lerp: TW.nat }; };
  api.setLerp = function (v) { TW.nat = v == null ? null : clamp(+v); TW.natLive = true; TW.ny = null; kick(); };  // v0.4.7 (dev mode)
  function mode() {
    if (reduced()) { html.classList.remove("sc-on"); html.classList.add("sc-reduced"); clear(); fades(); }
    else { html.classList.remove("sc-reduced"); html.classList.add("sc-on"); introDone = true; measure(); }
  }
  function init() {
    try {
      collect();
      t0 = root.performance && performance.now ? performance.now() : 0;
      if (reduced()) { fades(); }
      else {
        measure();
        q(document, "[data-sc] .tg-grid").forEach(function (g) { if (!g.hasAttribute("tabindex")) { g.setAttribute("tabindex", "0"); } });  // swipe row on phones: keyboard-scrollable
      }
      root.addEventListener("scroll", kick, { passive: true });
      root.addEventListener("resize", measure);
      root.addEventListener("load", measure);
      document.addEventListener("focusin", onFocus);
      pops();
      if ("ResizeObserver" in root) new ResizeObserver(function () { measure(); }).observe(document.body);
      if (mq && mq.addEventListener) mq.addEventListener("change", mode);
      html.classList.add("sc-ready");
    } catch (err) { html.classList.remove("sc-on"); clear(); throw err; }  // never leave content hidden
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})(typeof window !== "undefined" ? window : this);
