/* RIDANZA v0.5.1 page extras (not from the generator). No libraries; transform/translate and opacity only.
   1. Docked call to action: once the phone tour's "Click here to be part of the ride" button has scrolled up past the
      top of the screen, the same button stays in a slim header bar (with the logo) while the topics scroll on. It
      leaves again when you scroll back up to it.
   2. Tile parallax (after ScrollCraft's smoothed scroll scrubbing): the feature tiles drift at different speeds as they
      cross the screen, eased toward the scroll position each frame. Desktop: each column moves as one at its own speed,
      so tiles never collide; phones (one column): a gentle per-tile drift, plus the icon moving further than its tile.
   Without JavaScript, or with reduced motion, nothing moves and the page reads the same. */
(function () {
  "use strict";
  var doc = document, html = doc.documentElement;
  var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  function ready(fn) { if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", fn); else fn(); }

  ready(function () {
    // ---- 1. docked call to action
    var cta = doc.querySelector(".pt-cta"), bar = null, docked = false;
    if (cta) {
      bar = doc.createElement("header");
      bar.className = "rz-dock";
      bar.setAttribute("aria-label", "RIDANZA");
      var logo = doc.createElement("a"); logo.className = "rz-logo"; logo.href = "#opening"; logo.textContent = "RIDANZA";
      var go = doc.createElement("a"); go.className = "rz-cta"; go.href = cta.getAttribute("href") || "#";
      go.innerHTML = '<span class="rz-long"></span><span class="rz-short">Join the ride</span>';
      go.firstChild.textContent = (cta.textContent || "").trim() || "Click here to be part of the ride";
      bar.appendChild(logo); bar.appendChild(go);
      bar.inert = true; bar.setAttribute("aria-hidden", "true");
      doc.body.appendChild(bar);
    }
    function dock(on) {
      if (!bar || on === docked) return;
      docked = on;
      html.classList.toggle("rz-docked", on);
      bar.inert = !on; if (on) bar.removeAttribute("aria-hidden"); else bar.setAttribute("aria-hidden", "true");
    }

    // ---- 2. tile parallax
    var grid = doc.querySelector("#features .tg-grid");
    var tiles = grid ? Array.prototype.slice.call(grid.querySelectorAll(".tg-tile")) : [];
    var T = tiles.map(function (el) { return { el: el, icon: el.querySelector(".tw-icon"), col: 0, cols: 1, cur: 0, curI: 0, top: 0, h: 0 }; });
    var SPEED = [-28, 22, -14, 30];   // px per screen of travel, by column (desktop)
    function measure() {
      var lefts = [];
      T.forEach(function (t) {
        t.el.style.translate = ""; if (t.icon) t.icon.style.translate = "";
        var r = t.el.getBoundingClientRect(); t.top = r.top + scrollY; t.h = r.height;
        var l = Math.round(r.left); if (lefts.indexOf(l) < 0) lefts.push(l); t.left = l;
      });
      lefts.sort(function (a, b) { return a - b; });
      T.forEach(function (t) { t.col = lefts.indexOf(t.left); t.cols = lefts.length; });
    }

    var raf = 0, vh = innerHeight;
    function frame() {
      raf = 0;
      if (cta) {   // docked once the button's bottom has gone above the bar
        var r = cta.getBoundingClientRect();
        dock(r.bottom < 72 && r.bottom !== 0);
      }
      if (reduce || !T.length) return;
      var mid = scrollY + vh / 2, again = false;
      T.forEach(function (t) {
        var d = (t.top + t.h / 2 - mid) / vh; if (d < -1.6 || d > 1.6) return;   // off screen: leave it
        d = Math.max(-1, Math.min(1, d));
        var target, ti;
        if (t.cols > 1) {   // a column moves as one: its offset follows the whole grid's position, not the tile's
          var g = grid.getBoundingClientRect(), gd = Math.max(-1, Math.min(1, (g.top + g.height / 2 - vh / 2) / vh));
          target = SPEED[t.col % SPEED.length] * gd; ti = -10 * d;
        } else { target = 14 * d; ti = -12 * d; }
        t.cur += (target - t.cur) * 0.18; t.curI += (ti - t.curI) * 0.18;   // smoothed (ScrollCraft-style lerp)
        if (Math.abs(target - t.cur) > 0.2 || Math.abs(ti - t.curI) > 0.2) again = true;
        t.el.style.translate = "0 " + t.cur.toFixed(1) + "px";
        if (t.icon) t.icon.style.translate = "0 " + t.curI.toFixed(1) + "px";
      });
      if (again) kick();
    }
    function kick() { if (!raf) raf = requestAnimationFrame(frame); }
    measure();
    addEventListener("scroll", kick, { passive: true });
    addEventListener("resize", function () { vh = innerHeight; measure(); kick(); });
    addEventListener("load", function () { measure(); kick(); });
    kick();
  });
})();
