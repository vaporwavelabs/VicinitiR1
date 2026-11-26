/* vid2template v0.4.0 tile widgets (Arc owned). Video tiles: a click-to-load facade; nothing loads from YouTube or
   Vimeo until the visitor presses Play, and then only from youtube-nocookie.com / player.vimeo.com?dnt=1.
   Countdown tiles: update once a minute (no live-region chatter); without JS the target date is shown. */
(function () {
  "use strict";
  var mock = !!document.querySelector("[data-v2t-preview]");
  Array.prototype.forEach.call(document.querySelectorAll(".tw-video[data-id]"), function (box) {
    var btn = box.querySelector(".tw-play");
    if (!btn) return;
    btn.addEventListener("click", function () {
      var id = box.getAttribute("data-id"), prov = box.getAttribute("data-provider");
      if (!/^[A-Za-z0-9_-]{6,20}$/.test(id)) return;
      if (mock) { var n = box.querySelector(".tw-note"); if (n) n.textContent = "Preview: the video plays in the published site (loaded only after this click)."; return; }
      var f = document.createElement("iframe");
      f.className = "tw-frame";
      f.title = box.getAttribute("data-title") || "Video";
      f.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
      f.setAttribute("allowfullscreen", "");
      f.referrerPolicy = "strict-origin-when-cross-origin";
      f.src = prov === "vimeo" ? "https://player.vimeo.com/video/" + id + "?dnt=1&autoplay=1"
                               : "https://www.youtube-nocookie.com/embed/" + id + "?autoplay=1&rel=0";
      btn.replaceWith(f);
      f.focus();
    });
  });
  var counts = Array.prototype.slice.call(document.querySelectorAll(".tw-count[data-target]"));
  function tick() {
    var now = Date.now();
    counts.forEach(function (el) {
      var t = Date.parse(el.getAttribute("data-target"));
      var out = el.querySelector(".tw-left");
      if (!out || isNaN(t)) return;
      var ms = t - now;
      if (ms <= 0) { out.textContent = el.getAttribute("data-done") || "It's here!"; el.classList.add("is-done"); return; }
      var d = Math.floor(ms / 864e5), h = Math.floor(ms / 36e5) % 24, m = Math.floor(ms / 6e4) % 60;
      out.textContent = d + " days " + h + " h " + m + " min";
    });
  }
  if (counts.length) { tick(); setInterval(tick, 60000); }
})();
