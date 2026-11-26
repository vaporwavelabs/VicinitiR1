/* vid2template v0.4.4 phone feature tour (Arc owned). The scroll-scrubbed motion lives in v2t-scenes.js (the "tour"
   scene kind, pure maths + transform/opacity writes); this file only exposes the version and, outside scenes, does
   nothing: without a scene the tour is a plain stacked list of steps with still phones, so there is nothing to run. */
(function (root) {
  "use strict";
  if (typeof document === "undefined") return;
  root.V2TPhoneTour = { version: "0.4.4", scene: function () { return !!document.querySelector(".pt[data-sc]"); } };
})(typeof window !== "undefined" ? window : this);
