/* vid2template site runtime: ScrollCraft-style frame scrub on canvas (no WebGL, no libs). */
(function () {
  "use strict";
  var data = JSON.parse(document.getElementById("v2t-data").textContent);
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function tierFor(seq) {
    var w = window.innerWidth, best = null;
    Object.keys(seq.tiers).forEach(function (k) {
      var t = seq.tiers[k];
      if (w >= t.minViewport && (!best || t.minViewport > best.t.minViewport)) best = { k: k, t: t };
    });
    return best;
  }
  function frameURL(t, i) {
    if (t.list) return t.list[i];
    return t.pattern.replace("%04d", ("000" + i).slice(-4));
  }

  function Scrub(section) {
    this.el = section;
    this.canvas = section.querySelector("canvas");
    this.ctx = this.canvas.getContext("2d");
    this.seq = data.sequences[section.getAttribute("data-seq")];
    var r = section.getAttribute("data-range").split(",");
    this.a = +r[0]; this.b = +r[1];
    this.steps = section.querySelectorAll(".step");
    this.cache = {}; this.tierKey = null; this.cur = -1;
    this.load();
  }
  Scrub.prototype.load = function () {
    var tt = tierFor(this.seq);
    if (!tt || tt.k === this.tierKey) return;
    this.tierKey = tt.k; this.tier = tt.t; this.cache = {}; this.cur = -1;
    var self = this, keys = [], rest = [];
    for (var i = this.a; i <= this.b; i++) (((i - this.a) % 5 === 0) ? keys : rest).push(i);
    var pending = keys.length;
    function get(i, done) {
      var img = new Image();
      img.decoding = "async";
      img.onload = img.onerror = function () { if (done) done(); if (i === self.want) self.draw(true); };
      img.src = frameURL(self.tier, i);
      self.cache[i] = img;
    }
    keys.forEach(function (i) { get(i, function () { if (--pending === 0) rest.forEach(function (j) { get(j); }); }); });
    if (!keys.length) rest.forEach(function (j) { get(j); });
  };
  Scrub.prototype.progress = function () {
    var r = this.el.getBoundingClientRect(), span = this.el.offsetHeight - window.innerHeight;
    if (span <= 0) return 0;
    return Math.min(1, Math.max(0, -r.top / span));
  };
  Scrub.prototype.visible = function () {
    var r = this.el.getBoundingClientRect();
    return r.bottom > -50 && r.top < window.innerHeight + 50;
  };
  Scrub.prototype.resize = function () {
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(this.canvas.clientWidth * dpr);
    this.canvas.height = Math.round(this.canvas.clientHeight * dpr);
    this.load(); this.cur = -1; this.draw(true);
  };
  Scrub.prototype.draw = function (force) {
    var p = this.progress();
    var i = this.a + Math.round(p * (this.b - this.a));
    this.want = i;
    if (this.steps.length) {
      var s = Math.min(this.steps.length - 1, Math.floor(p * this.steps.length * 0.999));
      for (var k = 0; k < this.steps.length; k++) this.steps[k].classList.toggle("on", k === s);
    }
    if (i === this.cur && !force) return;
    var img = this.cache[i], j = i;
    while ((!img || !img.complete || !img.naturalWidth) && j > this.a) { j--; img = this.cache[j]; }
    if (!img || !img.complete || !img.naturalWidth) return;
    var cw = this.canvas.width, ch = this.canvas.height;
    var sc = Math.max(cw / img.naturalWidth, ch / img.naturalHeight);
    var w = img.naturalWidth * sc, h = img.naturalHeight * sc;
    this.ctx.drawImage(img, (cw - w) / 2, (ch - h) / 2, w, h);
    this.cur = j === i ? i : -1;
  };

  var scrubs = [].map.call(document.querySelectorAll("section.scrub"), function (s) { return new Scrub(s); });
  var plx = [].slice.call(document.querySelectorAll("section.plx"));

  function frame() {
    ticking = false;
    scrubs.forEach(function (s) { if (s.visible()) s.draw(false); });
    plx.forEach(function (s) {
      var r = s.getBoundingClientRect(), span = s.offsetHeight - window.innerHeight;
      if (r.bottom < 0 || r.top > window.innerHeight) return;
      var p = span > 0 ? Math.min(1, Math.max(0, -r.top / span)) : 0;
      var layer = s.querySelector(".layer"), copy = s.querySelector(".copy");
      if (layer && !reduce) layer.style.transform = "translate3d(0," + ((p - 0.5) * -12) + "%,0) scale(1.08)";
      if (copy && !reduce) {
        var t = Math.min(1, Math.max(0, (window.innerHeight - r.top) / window.innerHeight));
        copy.style.opacity = String(Math.min(1, 0.2 + t));
        copy.style.transform = "translate3d(0," + ((1 - Math.min(1, t)) * 40 - p * 30) + "px,0)";
      }
    });
  }
  var ticking = false;
  function onScroll() { if (!ticking) { ticking = true; requestAnimationFrame(frame); } }
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", function () { scrubs.forEach(function (s) { s.resize(); }); onScroll(); });
  scrubs.forEach(function (s) { s.resize(); });
  frame();

  // carousels
  [].forEach.call(document.querySelectorAll("[data-carousel]"), function (c) {
    var track = c.querySelector(".track"), slides = track.children, dots = c.querySelectorAll(".dots span");
    function idx() {
      var best = 0, d = Infinity, left = track.getBoundingClientRect().left;
      for (var i = 0; i < slides.length; i++) {
        var x = Math.abs(slides[i].getBoundingClientRect().left - left);
        if (x < d) { d = x; best = i; }
      }
      return best;
    }
    function go(i) {
      i = (i + slides.length) % slides.length;
      track.scrollTo({ left: slides[i].offsetLeft - track.offsetLeft, behavior: reduce ? "auto" : "smooth" });
    }
    c.querySelector("[data-prev]").addEventListener("click", function () { go(idx() - 1); });
    c.querySelector("[data-next]").addEventListener("click", function () { go(idx() + 1); });
    track.addEventListener("scroll", function () {
      var k = idx();
      for (var i = 0; i < dots.length; i++) dots[i].classList.toggle("on", i === k);
    }, { passive: true });
    if (c.getAttribute("data-autoplay") === "true" && !reduce) setInterval(function () { go(idx() + 1); }, 5000);
  });

  // reveal on view
  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } });
    }, { rootMargin: "0px 0px -8% 0px" });
    [].forEach.call(document.querySelectorAll(".reveal"), function (el) { io.observe(el); });
  } else {
    [].forEach.call(document.querySelectorAll(".reveal"), function (el) { el.classList.add("in"); });
  }
})();
