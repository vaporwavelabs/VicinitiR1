/* vid2template v0.4.5 depth-title stage (Arc owned). The motion lives in v2t-scenes.js (the "depth" scene kind); this
   file drives the thin progress line under the static card row (no JS, reduced motion or scenes off use the static
   layout; with JS the line follows the row's own horizontal scroll). Transform only; passive listener.
   v0.4.7 (t227u): exact title placement. A slide with data-tbox="l,r,t,b" (the reference wordmark's box: left, right,
   cap top and baseline as fractions of the PHOTO, desktop) and/or data-tboxm="l,r,t,b" (fractions of the scene
   container, phones <= 640 px) gets its title fitted into that box: the words are split into the lines whose shape
   is closest to the box, the font size makes the cap top of the first line meet the box top and the last baseline
   meet the box bottom, and (desktop) a horizontal scale makes the block, italic skew included, exactly as wide as the
   box. The photo's cover crop (object-position) is followed, so the box stays on the same pixels of the photo, and the
   subject's cut-out still overlaps the bottom of the letters as in the reference. Layout reads and writes happen only
   on load, font load and resize (never in a scroll frame). Without JS the CSS title size/position is used. */
(function (root) {
  "use strict";
  var LH = 0.88;  // line height of a fitted multi-line title (em)
  function nums(s) { var a = String(s || "").split(",").map(parseFloat); return a.length === 4 && a.every(function (v) { return isFinite(v); }) ? a : null; }
  // cover crop: where photo fraction (fx, fy) lands in a W x H container, for an iw x ih image at object-position px%, py%
  function cover(iw, ih, W, H, px, py) {
    var s = Math.max(W / iw, H / ih), dw = iw * s, dh = ih * s, ox = (W - dw) * px, oy = (H - dh) * py;
    return function (fx, fy) { return [ox + fx * dw, oy + fy * dh]; };
  }
  // the split of words into n lines (contiguous) with the narrowest widest line
  function splits(ws, n) {
    if (n <= 1) return [[ws.length]];
    var out = [];
    (function rec(start, left, acc) {
      if (left === 1) { out.push(acc.concat([ws.length])); return; }
      for (var e = start + 1; e <= ws.length - left + 1; e++) rec(e, left - 1, acc.concat([e]));
    })(0, n, []);
    return out;
  }
  // pure: choose lines and size. widths: word widths (em), space (em), cap (em), box {w, h} (px), tan (italic skew).
  // fit "box" (desktop): the cap top and last baseline meet the box (height exact); a horizontal scale (0.85-1.35) makes
  // the block as wide as the box; a block that would need less than 0.85 is made smaller instead (baseline kept).
  // fit "fit" (phones): the block fills the box width (no scale), at most the box height (v0.4.8: it is clipped to the
  // box, so it never grows past it; v0.4.7 allowed 1.15x).
  // The line split chosen keeps the box's height best, then fills most of its width.
  var SXMIN = 0.85, SXMAX = 1.35, HMAX = 1;
  function plan(widths, space, cap, box, tan, fit) {
    var best = null, n = widths.length;
    for (var L = 1; L <= Math.min(3, n); L++) {
      splits(widths, L).forEach(function (ends) {
        var w = 0, a = 0;
        ends.forEach(function (e) { var lw = 0; for (var i = a; i < e; i++) lw += widths[i] + (i > a ? space : 0); w = Math.max(w, lw); a = e; });
        var hEm = cap + (L - 1) * LH, fsH = box.h / hEm, fsW = box.w / (w + hEm * tan), fs, sx = 1;
        if (fit === "fit") fs = Math.min(fsW, HMAX * fsH);
        else { fs = fsH; sx = (box.w - box.h * tan) / (w * fs); if (sx > SXMAX) sx = SXMAX; if (sx < SXMIN) { fs *= sx / SXMIN; sx = SXMIN; } }
        // the box's height matters most (twice), then how much of its width the block fills
        var wf = Math.min(1, (sx * w * fs + hEm * fs * tan) / box.w), score = 2 * Math.abs(Math.log(fs / fsH)) - Math.log(Math.max(1e-3, wf));
        if (!best || score < best.score - 1e-9) best = { ends: ends, lines: L, fs: fs, sx: sx, score: score, wEm: w, hEm: hEm };
      });
    }
    return best;
  }
  // v0.4.8 pure: a manual font size fs (px): the fewest lines (at most 3) whose block, skew included, fits the box width;
  // if none does, the narrowest split. No horizontal scale.
  function planManual(widths, space, cap, box, tan, fs) {
    var best = null, n = widths.length;
    for (var L = 1; L <= Math.min(3, n); L++) {
      splits(widths, L).forEach(function (ends) {
        var w = 0, a = 0;
        ends.forEach(function (e) { var lw = 0; for (var i = a; i < e; i++) lw += widths[i] + (i > a ? space : 0); w = Math.max(w, lw); a = e; });
        var hEm = cap + (L - 1) * LH, vw = (w + hEm * tan) * fs, fits = vw <= box.w + 0.5;
        var score = fits ? L : 10 + vw / Math.max(1, box.w);
        if (!best || score < best.score - 1e-9) best = { ends: ends, lines: L, fs: fs, sx: 1, score: score, wEm: w, hEm: hEm, fits: fits };
      });
    }
    return best;
  }
  // v0.4.8 pure: where the block goes in the box. P = plan, st = {alignX, alignY, dx, dy} (titleStyle), W x H = the scene,
  // tan = skew. Returns the block centre x (cx) and the last baseline y (base), in scene pixels.
  function place(P, box, st, W, H, tan) {
    st = st || {};
    var vw = P.sx * (P.wEm + P.hEm * tan) * P.fs, hb = P.hEm * P.fs, cx, base;   // the skew sits inside the scaleX
    cx = st.alignX === "left" ? box.x0 + vw / 2 : st.alignX === "right" ? box.x1 - vw / 2 : (box.x0 + box.x1) / 2;
    base = st.alignY === "top" ? box.y0 + hb : st.alignY === "middle" ? (box.y0 + box.y1 + hb) / 2 : box.y1;
    return { cx: cx + (+st.dx || 0) * W / 100, base: base + (+st.dy || 0) * H / 100, vw: vw, hb: hb };
  }
  // v0.4.8 pure: the clip insets (top, right, bottom, left; px) of a .ds-tpos of width W and height ht, shown at top
  // `top` with translate tx and scaleX sx (origin 50% 0), so that only the box shows. pad = allowance (px) for the
  // overshoot of round letters (O, S, G) above the cap height and below the baseline.
  function clipInsets(box, W, ht, top, tx, sx, pad) {
    var lx = function (X) { return W / 2 + (X - W / 2 - tx) / sx; };
    return [box.y0 - top - pad, W - lx(box.x1) - pad / sx, ht - (box.y1 - top) - pad, lx(box.x0) - pad / sx];
  }
  var api = { cover: cover, plan: plan, planManual: planManual, place: place, clipInsets: clipInsets, splits: splits, LH: LH, SXMIN: SXMIN, SXMAX: SXMAX, HMAX: HMAX, OVER: 0.03 };
  if (typeof module === "object" && module && module.exports) { module.exports = api; return; }
  root.V2TDepth = api;

  var metr = {};
  function metrics(fam) {  // cap height and the font's line metrics (em) from the canvas
    if (metr[fam]) return metr[fam];
    var c = document.createElement("canvas").getContext("2d"); c.font = "100px " + fam;
    var m = c.measureText("H");
    var r = { cap: (m.actualBoundingBoxAscent || 72) / 100 };
    if (document.fonts && document.fonts.check && document.fonts.check("100px " + fam)) metr[fam] = r;
    return r;
  }
  function layout() {
    var mob = (root.innerWidth || 1024) <= 640;
    Array.prototype.forEach.call(document.querySelectorAll(".ds-slide[data-tbox],.ds-slide[data-tboxm]"), function (a) {
      var spec = nums(a.getAttribute(mob ? "data-tboxm" : "data-tbox")), tps = a.querySelectorAll(".ds-tpos");
      Array.prototype.forEach.call(tps, function (tp) {
        tp.classList.toggle("ds-boxed", !!spec);
        Array.prototype.forEach.call(tp.querySelectorAll(".ds-br"), function (b) { b.parentNode.replaceChild(document.createTextNode(" "), b); });
        if (!spec) { tp.style.fontSize = tp.style.top = tp.style.transform = ""; ["--ct", "--cr", "--cb", "--cl", "--ds-ta"].forEach(function (v) { tp.style.removeProperty(v); }); }
      });
      if (!spec || !tps.length) return;
      var W = a.clientWidth, H = a.clientHeight; if (!W || !H) return;
      var x0, x1, y0, y1;
      if (mob) { x0 = spec[0] * W; x1 = spec[1] * W; y0 = spec[2] * H; y1 = spec[3] * H; }
      else {
        var pl = a.querySelector(".ds-plate"), cs = pl && getComputedStyle(pl), iw = pl && (pl.naturalWidth || +pl.getAttribute("width")), ih = pl && (pl.naturalHeight || +pl.getAttribute("height"));
        if (!iw || !ih) return;
        var pos = (cs.objectPosition || "50% 50%").split(" "), px = parseFloat(pos[0]) / 100, py = parseFloat(pos[1] || pos[0]) / 100;
        var f = cover(iw, ih, W, H, isFinite(px) ? px : 0.5, isFinite(py) ? py : 0.5), p0 = f(spec[0], spec[2]), p1 = f(spec[1], spec[3]);
        x0 = p0[0]; y0 = p0[1]; x1 = p1[0]; y1 = p1[1];
      }
      var t0 = tps[0], ttl = t0.querySelector(".ds-t"), fam = getComputedStyle(ttl).fontFamily, M = metrics(fam);
      // v0.4.8: the scene's text style for this breakpoint (data-tst / data-tstm) and its skew (--ds-sk / --ds-skm)
      var st = {}; try { st = JSON.parse(a.getAttribute(mob ? "data-tstm" : "data-tst") || "{}") || {}; } catch (e) { st = {}; }
      var deg = a.closest("[data-ds-italic]") ? 11 : 0;
      if (a.hasAttribute("data-tsk")) {
        var cs2 = getComputedStyle(a), v = parseFloat((mob && cs2.getPropertyValue("--ds-skm")) || cs2.getPropertyValue("--ds-sk"));
        if (isFinite(v)) deg = v;
      }
      var italic = Math.tan(Math.abs(deg) * Math.PI / 180);
      Array.prototype.forEach.call(tps, function (tp) { tp.style.setProperty("--ds-ta", st.alignX === "left" ? "left" : st.alignX === "right" ? "right" : "center"); });
      // natural word widths at 100px (letter spacing included: it is in em)
      t0.style.fontSize = "100px"; t0.style.transform = "none";
      // (offsets, not client rects: the scene script's transforms and the italic skew must not count)
      var words = Array.prototype.slice.call(ttl.querySelectorAll(".ds-w")), widths = words.map(function (w) { return w.offsetWidth / 100; });
      var sp = 0.25;
      if (words.length > 1 && Math.abs(words[1].offsetTop - words[0].offsetTop) < 5) sp = Math.max(0, (words[1].offsetLeft - words[0].offsetLeft - words[0].offsetWidth) / 100);
      var B = { w: x1 - x0, h: y1 - y0 }, manual = isFinite(+st.size) && +st.size > 0;
      var P = manual ? planManual(widths, sp, M.cap, B, italic, st.unit === "vw" ? +st.size * (root.innerWidth || W) / 100 : +st.size)
        : plan(widths, sp, M.cap, B, italic, mob ? "fit" : "box");
      Array.prototype.forEach.call(tps, function (tp) {
        var ws = tp.querySelectorAll(".ds-w");
        P.ends.slice(0, -1).forEach(function (e) {   // a line break after word e-1 (replacing the space text node)
          var w = ws[e - 1], nx = w && w.nextSibling;
          if (nx && nx.nodeType === 3) { var br = document.createElement("br"); br.className = "ds-br"; nx.parentNode.replaceChild(br, nx); }
        });
        tp.style.fontSize = P.fs.toFixed(2) + "px"; tp.style.top = "0px"; tp.style.transform = "none";
      });
      // the last baseline, measured: a zero-height probe at the end of the title
      var probe = document.createElement("span"); probe.style.cssText = "display:inline-block;width:0;height:0;vertical-align:baseline";
      ttl.querySelector(".ds-tin").appendChild(probe);
      // offsets up to .ds-tpos (positioned wrappers on the way, e.g. the padded .ds-tw, count; transforms do not)
      var base = 0, e = probe;
      while (e && e !== t0) { base += e.offsetTop; e = e.offsetParent; }
      if (e !== t0) base = probe.getBoundingClientRect().top - t0.getBoundingClientRect().top;
      probe.parentNode.removeChild(probe);
      var box = { x0: x0, x1: x1, y0: y0, y1: y1 }, G = place(P, box, st, W, H, italic), bw = P.wEm * P.fs, top = G.base - base, tx = G.cx - W / 2;
      var ht = t0.offsetHeight, C = clipInsets(box, W, ht, top, tx, P.sx, api.OVER * P.fs);
      Array.prototype.forEach.call(tps, function (tp) {
        tp.style.top = top.toFixed(2) + "px";
        tp.style.transform = "translate3d(" + tx.toFixed(2) + "px,0,0)" + (Math.abs(P.sx - 1) > 0.001 ? " scaleX(" + P.sx.toFixed(4) + ")" : "");
        ["--ct", "--cr", "--cb", "--cl"].forEach(function (v, i) { tp.style.setProperty(v, C[i].toFixed(1) + "px"); });   // v0.4.8: clipped to the text area
      });
      a.setAttribute("data-tfit", [x0, x1, y0, y1].map(function (v) { return (v).toFixed(1); }).join(",") + "|" + P.lines + "|" + P.fs.toFixed(1) + "|" + P.sx.toFixed(3) + "|" + bw.toFixed(1) + "|" + (manual ? "manual" : "fit"));
    });
    if (root.V2TScenes && root.V2TScenes.remeasure) root.V2TScenes.remeasure();
  }
  api.layout = layout;
  var q = false;
  function later() { if (!q) { q = true; requestAnimationFrame(function () { q = false; layout(); }); } }
  function init() {
    var rows = document.querySelectorAll(".ds:not([data-sc]) .ds-cards");
    Array.prototype.forEach.call(rows, function (c) {
      var t = c.querySelector(".ds-track"), bar = c.querySelector(".ds-prog i");
      if (!t || !bar) return;
      var queued = false;
      function upd() {
        queued = false;
        var max = t.scrollWidth - t.clientWidth, f = max > 0 ? t.scrollLeft / max : 1, n = t.children.length || 1;
        bar.style.transform = "scaleX(" + (1 / n + (1 - 1 / n) * f).toFixed(3) + ")";
      }
      t.addEventListener("scroll", function () { if (!queued) { queued = true; requestAnimationFrame(upd); } }, { passive: true });
      upd();
    });
    if (document.querySelector(".ds-slide[data-tbox],.ds-slide[data-tboxm]")) {
      layout();
      root.addEventListener("resize", later);
      root.addEventListener("load", later);
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { metr = {}; later(); });
      Array.prototype.forEach.call(document.querySelectorAll(".ds-plate"), function (im) { if (!im.complete) im.addEventListener("load", later); });
    }
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})(typeof window !== "undefined" ? window : this);
