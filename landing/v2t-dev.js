/* vid2template v0.4.6 dev mode (Arc owned; v0.4.9: select, move, replace, edit text, text in front of / behind pictures). Only in an export whose page has scenes.devMode (the editor's "Put dev mode
   in the exported site"). Hidden until opened with ?dev=1 in the address or Shift+D; nothing changes for visitors.
   A floating panel edits the depth-title stage live: scroll distance per scene and smoothing, title letters in front of
   or behind the subject (click a title on the page, then click / shift-click letters), title size and position (drag
   the title), add (a pack photo or a local file) / duplicate / remove / reorder scenes, undo / redo (Ctrl/Cmd+Z,
   Ctrl/Cmd+Shift+Z), and save: browser storage (localStorage), a template.json download (the editor's "Open
   template.json" loads it) and a download of this page. No network: everything is on the page (#v2t-dev JSON).
   The model operations below are pure and unit-tested with node (tests/dev_core.mjs). */
(function (root) {
  "use strict";
  // ------------------------------------------------------------------ pure core
  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  function num(v, lo, hi, d) { return typeof v === "number" && isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; }
  // the longest word must fit the container width (render.py: fit)
  function fitTf(title, font) {
    var em = font === "anton" || font === "bebas-neue" ? 0.56 : 0.62;
    var w = String(title || "").split(/\s+/).reduce(function (m, x) { return Math.max(m, x.length); }, 0);
    return Math.round(Math.min(30, 90 / (em * Math.max(4, w))) * 10) / 10;
  }
  // valid front positions (inside the title, never a space), sorted
  function cleanFront(title, front) {
    var t = String(title || ""), seen = {}, out = [];
    (front || []).forEach(function (i) { if (typeof i === "number" && i % 1 === 0 && i >= 0 && i < t.length && !/\s/.test(t[i]) && !seen[i]) { seen[i] = 1; out.push(i); } });
    return out.sort(function (a, b) { return a - b; });
  }
  // put letters idx in front (on = true) or behind
  function setFront(sl, idx, on) {
    var f = cleanFront(sl.title, sl.front), set = {};
    f.forEach(function (i) { set[i] = 1; });
    (idx || []).forEach(function (i) { if (on) set[i] = 1; else delete set[i]; });
    var out = cleanFront(sl.title, Object.keys(set).map(Number));
    if (out.length) sl.front = out; else delete sl.front;
    return sl;
  }
  // letter selection: click = just that letter, shift-click = the range from the anchor (spaces skipped)
  function selectLetters(title, sel, i, shift) {
    var t = String(title || "");
    if (i < 0 || i >= t.length || /\s/.test(t[i])) return sel;
    if (!shift || sel.anchor == null) return { anchor: i, list: [i] };
    var a = Math.min(sel.anchor, i), b = Math.max(sel.anchor, i), list = [];
    for (var k = a; k <= b; k++) if (!/\s/.test(t[k])) list.push(k);
    return { anchor: sel.anchor, list: list };
  }
  function beats(b) {
    var d = b.detail || {}, reveal = !!(d.text || d.more || (d.cards && d.cards.length));
    return (b.slides || []).length + (reveal ? 1 + Math.min(3, Math.max(0, ((d.cards || []).length) - 2)) : 0);
  }
  // scroll length of the stage in vh (v2t/scenes.py: 90 per beat + 40, x distance / 100 in smooth mode)
  function stageLength(b, scenes) {
    var own = b.scene && typeof b.scene.length === "number" ? b.scene.length : null;
    var len = own != null ? own : 90 * beats(b) + 40;
    var smooth = scenes && (scenes.mode === "smooth" || scenes.mode === "natural");   // v0.4.7: natural scales the same way
    if (!smooth) return Math.round(num(len, 120, 600, 260));
    return Math.round(num(num(len, 120, 1200, 260) * num(scenes.distance, 50, 300, 100) / 100, 60, 1800, 260));
  }
  // a cut-out for a photo: one a scene already pairs with it, else an asset labelled "... (foreground cut-out)" whose
  // label matches the photo's "... (photo)" label; null when there is none
  function findCutout(tpl, sha) {
    var k, pg, b, s;
    for (pg = 0; pg < (tpl.pages || []).length; pg++) for (k = 0; k < tpl.pages[pg].blocks.length; k++) {
      b = tpl.pages[pg].blocks[k];
      if (b.type === "depth-stage") for (s = 0; s < b.slides.length; s++) if (b.slides[s].image === sha && b.slides[s].cutout) return b.slides[s].cutout;
    }
    var a = (tpl.assets || {})[sha], lab = a && a.label || "";
    if (/\(photo\)$/.test(lab)) {
      var want = lab.replace(/\(photo\)$/, "(foreground cut-out)");
      for (k in tpl.assets) if (tpl.assets[k].label === want) return k;
    }
    return null;
  }
  var MAX_SLIDES = 6;
  function addSlide(b, image, cutout, title) {
    if (b.slides.length >= MAX_SLIDES) return -1;
    var last = b.slides[b.slides.length - 1] || {};
    var sl = { title: title || "New scene", image: image, titleY: 40, titleSize: 13, label: last.label || "Get the app", href: last.href || "#get-the-app" };
    if (cutout) sl.cutout = cutout;
    if (last.canvas) sl.canvas = last.canvas;
    b.slides.push(sl);
    return b.slides.length - 1;
  }
  function duplicateSlide(b, k) {
    if (b.slides.length >= MAX_SLIDES || !b.slides[k]) return -1;
    b.slides.splice(k + 1, 0, clone(b.slides[k]));
    return k + 1;
  }
  function removeSlide(b, k) {   // never the last one
    if (b.slides.length <= 1 || !b.slides[k]) return false;
    b.slides.splice(k, 1);
    return true;
  }
  function moveSlide(b, k, d) {
    var j = k + d;
    if (!b.slides[k] || j < 0 || j >= b.slides.length) return k;
    var x = b.slides[k]; b.slides[k] = b.slides[j]; b.slides[j] = x;
    return j;
  }
  // undo / redo: snapshots (JSON strings) of the whole template
  function History(max) { this.past = []; this.future = []; this.max = max || 100; }
  History.prototype.commit = function (before) { this.past.push(before); if (this.past.length > this.max) this.past.shift(); this.future = []; };
  History.prototype.undo = function (cur) { if (!this.past.length) return null; this.future.push(cur); return this.past.pop(); };
  History.prototype.redo = function (cur) { if (!this.future.length) return null; this.past.push(cur); return this.future.pop(); };
  // a template.json that the editor can open: the uploaded photos (data URLs) ride along under devUploads, which the
  // editor turns into project images before it validates the template
  function exportTemplate(tpl, uploads) {
    var t = clone(tpl), used = {}, k;
    (JSON.stringify(t.pages) + JSON.stringify(t.devEdits || {})).replace(/[a-f0-9]{64}/g, function (m) { used[m] = 1; return m; });   // v0.4.9: + page edits
    var up = {};
    for (k in uploads || {}) if (used[k]) up[k] = uploads[k];
    if (Object.keys(up).length) t.devUploads = up;
    return t;
  }
  // ---- v0.4.8 (t230u): layers, text area, text style, scroll presets (pure; v2t/render.py and v2t/scenes.py agree)
  var LAYER_DEFAULT = [{ kind: "plate" }, { kind: "title" }, { kind: "cutout" }], MAX_IMAGE_LAYERS = 4;
  function layersOf(sl) {   // the slide's layers back to front (a copy); absent or broken = the default
    var L = sl && sl.layers, kinds = Array.isArray(L) ? L.map(function (x) { return x && x.kind; }) : [];
    var ok = Array.isArray(L) && ["plate", "title", "cutout"].every(function (k) { return kinds.filter(function (x) { return x === k; }).length === 1; })
      && kinds.every(function (k) { return /^(plate|title|cutout|image)$/.test(k); }) && kinds.filter(function (k) { return k === "image"; }).length <= MAX_IMAGE_LAYERS;
    return clone(ok ? L : LAYER_DEFAULT);
  }
  function layersOk(L, allowFront) {   // the title stays behind the cut-out unless allowFront
    var k = L.map(function (x) { return x.kind; });
    return allowFront === true || k.indexOf("title") < k.indexOf("cutout");
  }
  function putLayers(sl, L) {   // store; the plain default (nothing hidden, opaque) is left out of the template
    var plain = L.length === 3 && L.every(function (x, i) { return x.kind === LAYER_DEFAULT[i].kind && !x.hidden && (x.opacity == null || x.opacity >= 1); });
    if (plain) delete sl.layers; else sl.layers = L;
    return sl;
  }
  function moveLayer(sl, i, d, allowFront) {   // d = +1 toward the front, -1 toward the back; returns the new index or -1
    var L = layersOf(sl), j = i + d;
    if (!L[i] || j < 0 || j >= L.length) return -1;
    var x = L[i]; L[i] = L[j]; L[j] = x;
    if (!layersOk(L, allowFront)) return -1;
    putLayers(sl, L); return j;
  }
  function setLayer(sl, i, props) {   // {hidden: bool} and/or {opacity: 0..1}
    var L = layersOf(sl); if (!L[i]) return false;
    if ("hidden" in props) { if (props.hidden) L[i].hidden = true; else delete L[i].hidden; }
    if ("opacity" in props) { var o = num(+props.opacity, 0, 1, 1); if (o >= 1) delete L[i].opacity; else L[i].opacity = Math.round(o * 100) / 100; }
    putLayers(sl, L); return true;
  }
  function addLayer(sl, sha, at, name) {   // an extra image layer at index `at` (default: the front); returns its index or -1
    var L = layersOf(sl);
    if (L.filter(function (x) { return x.kind === "image"; }).length >= MAX_IMAGE_LAYERS || !/^[a-f0-9]{64}$/.test(String(sha))) return -1;
    var i = at == null ? L.length : Math.max(0, Math.min(L.length, at)), y = { kind: "image", image: sha };
    if (name) y.name = String(name).slice(0, 40);
    L.splice(i, 0, y); putLayers(sl, L); return i;
  }
  function removeLayer(sl, i) {   // extra image layers only
    var L = layersOf(sl); if (!L[i] || L[i].kind !== "image") return false;
    L.splice(i, 1); putLayers(sl, L); return true;
  }
  // text area: {l, r, t, b} fractions (desktop: of the photo, phones: of the scene), at least 2 % each way, inside 0..1
  function cleanBox(v) {
    if (!v || typeof v !== "object") return null;
    var a = [v.l, v.r, v.t, v.b].map(Number);
    if (!a.every(isFinite)) return null;
    var l = Math.max(0, Math.min(0.98, Math.min(a[0], a[1]))), r = Math.min(1, Math.max(l + 0.02, Math.max(a[0], a[1])));
    var t = Math.max(0, Math.min(0.98, Math.min(a[2], a[3]))), b = Math.min(1, Math.max(t + 0.02, Math.max(a[2], a[3])));
    var f = function (x) { return Math.round(x * 10000) / 10000; };
    return { l: f(l), r: f(r), t: f(t), b: f(b) };
  }
  function setBox(sl, mob, v) { var b = cleanBox(v); if (!b) return false; sl[mob ? "titleBoxMobile" : "titleBox"] = b; return true; }
  // text style (titleStyle / titleStyleMobile): the defaults, the ranges, set and reset one field
  var STYLE = { size: [1, 400], dx: [-50, 50], dy: [-50, 50], tracking: [-0.1, 0.5], skew: [-30, 30] };
  var STYLE_ENUM = { unit: ["px", "vw"], alignX: ["left", "center", "right"], alignY: ["top", "middle", "bottom"] };
  function setStyle(sl, mob, key, val) {
    var k = mob ? "titleStyleMobile" : "titleStyle", o = Object.assign({}, sl[k] || {});
    if (STYLE[key]) { if (typeof val !== "number" || !isFinite(val)) return false; o[key] = Math.round(num(val, STYLE[key][0], STYLE[key][1], 0) * 1000) / 1000; }
    else if (STYLE_ENUM[key]) { if (STYLE_ENUM[key].indexOf(val) < 0) return false; o[key] = val; }
    else return false;
    if (key === "size" && !o.unit) o.unit = "px";
    sl[k] = o; return true;
  }
  function resetStyle(sl, mob, key) {
    var k = mob ? "titleStyleMobile" : "titleStyle"; if (!sl[k]) return false;
    var o = Object.assign({}, sl[k]); delete o[key]; if (key === "size") delete o.unit;
    if (Object.keys(o).length) sl[k] = o; else delete sl[k];
    return true;
  }
  // scroll presets (v2t/scenes.py PRESETS): distance %, smoothing (the light visual lerp, 0 = none), ease and hold
  // (positional: how each depth scene change maps the scroll position). None of them moves or holds the page.
  var PRESETS = { natural: { distance: 100, smoothing: 0, ease: "linear", hold: 0.3 }, cinematic: { distance: 170, smoothing: 0, ease: "inout", hold: 0.35 },
    snappy: { distance: 65, smoothing: 0, ease: "out", hold: 0.2 }, gentle: { distance: 115, smoothing: 0.35, ease: "smooth", hold: 0.3 } };
  var EASES = ["linear", "smooth", "inout", "out"], FEEL = ["distance", "smoothing", "ease", "hold"];
  function feelOf(sc) { sc = sc || {}; return { distance: num(sc.distance, 50, 300, 100), smoothing: num(sc.smoothing, 0, 1, 0), ease: EASES.indexOf(sc.ease) >= 0 ? sc.ease : "linear", hold: num(sc.hold, 0, 0.6, 0.3) }; }
  function presetValues(sc, name) { if (PRESETS[name]) return PRESETS[name]; var c = (sc && sc.presets || []).filter(function (p) { return p.name === name; })[0]; return c ? feelOf(c) : null; }
  function presetOf(sc) {   // the preset whose values the settings have now (the named one first), else null
    var f = feelOf(sc), same = function (v) { return v && FEEL.every(function (k) { return v[k] === f[k]; }); };
    if (sc && sc.preset && same(presetValues(sc, sc.preset))) return sc.preset;
    var names = Object.keys(PRESETS).concat((sc && sc.presets || []).map(function (p) { return p.name; }));
    for (var i = 0; i < names.length; i++) if (same(presetValues(sc, names[i]))) return names[i];
    return null;
  }
  function applyPreset(sc, name) { var v = presetValues(sc, name); if (!v) return false; FEEL.forEach(function (k) { sc[k] = v[k]; }); sc.preset = name; return true; }
  function presetName(n) { n = String(n == null ? "" : n).replace(/\s+/g, " ").trim().slice(0, 40); return n; }
  function savePreset(sc, name) {   // the current settings as a user preset (replaces one with the same name); false for a built-in name
    name = presetName(name); if (!name || PRESETS[name.toLowerCase()]) return false;
    var list = (sc.presets || []).filter(function (p) { return p.name !== name; });
    if (list.length >= 12) return false;
    var f = feelOf(sc); list.push({ name: name, distance: f.distance, smoothing: f.smoothing, ease: f.ease, hold: f.hold });
    sc.presets = list; sc.preset = name; return true;
  }
  function renamePreset(sc, from, to) {
    to = presetName(to); if (!to || PRESETS[to.toLowerCase()] || !(sc.presets || []).some(function (p) { return p.name === from; })) return false;
    if (to !== from && sc.presets.some(function (p) { return p.name === to; })) return false;
    sc.presets.forEach(function (p) { if (p.name === from) p.name = to; });
    if (sc.preset === from) sc.preset = to; return true;
  }
  function deletePreset(sc, name) {
    if (!(sc.presets || []).some(function (p) { return p.name === name; })) return false;
    sc.presets = sc.presets.filter(function (p) { return p.name !== name; });
    if (!sc.presets.length) delete sc.presets;
    if (sc.preset === name) delete sc.preset; return true;
  }
  // ---- v0.4.9 (t237u): page edits (pure). template.devEdits = { "<key>": entry } where entry has any of
  //   d / m: [x, y]  move (px; desktop / phones <= 640 px), src: a new picture or video ("up:<sha>" = uploaded in dev mode,
  //   a web (http / https) or relative address, or an image/video data URL), text: new words ("\n" = line break),
  //   z: -1 behind / 1 in front of the pictures (zRef: the picture it was set against), order: a strip's new card order.
  // Keys: "<block id>|s<scene>.plate|cut|lay<n>|title" in the depth stage, else "<block id or page>|<child path>".
  var EDIT_MAX_PX = 4000, TEXT_MAX = 2000, EDITS_MAX = 500;
  function cleanSrc(s) {
    s = String(s == null ? "" : s).trim();
    if (/^up:[a-f0-9]{64}$/.test(s)) return s;
    if (s.length <= 2048 && /^https?:\/\/[^\s"'<>\\]+$/i.test(s)) return s;
    if (s.length <= 512 && /^(?!\/\/)(?![a-z][a-z0-9+.-]*:)[\w\-./%]+\.(webp|png|jpe?g|gif|avif|svg|mp4|webm)(\?[\w=&.-]*)?$/i.test(s)) return s;   // relative (no scheme)
    if (/^data:(image\/(png|jpeg|webp|gif|avif)|video\/(mp4|webm));base64,[A-Za-z0-9+\/=]+$/.test(s)) return s;
    return null;
  }
  function cleanText(t) {
    return String(t == null ? "" : t).replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f\u200b]/g, "").replace(/[ \t]+\n/g, "\n")
      .replace(/^\s+|\s+$/g, "").slice(0, TEXT_MAX);
  }
  function cleanXY(v) {
    return Array.isArray(v) && v.length === 2 && v.every(function (x) { return typeof x === "number" && isFinite(x); })
      ? v.map(function (x) { return Math.round(Math.max(-EDIT_MAX_PX, Math.min(EDIT_MAX_PX, x)) * 10) / 10; }) : null;
  }
  function cleanOrder(o) {   // a permutation of 0..n-1 (2..60 items); the identity = null (nothing to store)
    if (!Array.isArray(o) || o.length < 2 || o.length > 60) return null;
    var seen = {};
    for (var i = 0; i < o.length; i++) { if (typeof o[i] !== "number" || o[i] % 1 || o[i] < 0 || o[i] >= o.length || seen[o[i]]) return null; seen[o[i]] = 1; }
    return o.every(function (x, j) { return x === j; }) ? null : o.slice();
  }
  function editKeyOk(k) { return typeof k === "string" && k.length > 0 && k.length <= 200 && /^[\w\-:.|]+$/.test(k); }
  function cleanEdit(e) {
    if (!e || typeof e !== "object" || Array.isArray(e)) return null;
    var o = {}, v;
    ["d", "m"].forEach(function (b) { v = cleanXY(e[b]); if (v && (v[0] || v[1])) o[b] = v; });
    if (e.src != null) { v = cleanSrc(e.src); if (v) o.src = v; }
    if (typeof e.text === "string") o.text = cleanText(e.text);
    if (e.z === -1 || e.z === 1) { o.z = e.z; if (editKeyOk(e.zRef)) o.zRef = e.zRef; }
    v = cleanOrder(e.order); if (v) o.order = v;
    return Object.keys(o).length ? o : null;
  }
  function cleanEdits(E) {   // an imported / saved devEdits: unknown keys and fields dropped
    var out = {}, n = 0;
    if (!E || typeof E !== "object" || Array.isArray(E)) return out;
    Object.keys(E).forEach(function (k) { if (n >= EDITS_MAX || !editKeyOk(k)) return; var e = cleanEdit(E[k]); if (e) { out[k] = e; n++; } });
    return out;
  }
  function putEdit(t, key, fn) {   // fn(entry) changes a copy (false = no change); the clean result is stored, an empty one removed
    if (!editKeyOk(key)) return false;
    var E = t.devEdits || {}, e = clone(E[key] || {});
    if (fn(e) === false) return false;
    var c = cleanEdit(e);
    if (!c && !E[key]) return false;
    if (!E[key] && Object.keys(E).length >= EDITS_MAX) return false;
    if (c) E[key] = c; else delete E[key];
    if (Object.keys(E).length) t.devEdits = E; else delete t.devEdits;
    return true;
  }
  function setOffset(t, key, mob, x, y) { return putEdit(t, key, function (e) { e[mob ? "m" : "d"] = [x, y]; }); }
  function offsetOf(t, key, mob) { var e = (t.devEdits || {})[key], v = e && e[mob ? "m" : "d"]; return v ? v.slice() : [0, 0]; }
  function resetOffset(t, key) { return putEdit(t, key, function (e) { if (!e.d && !e.m) return false; delete e.d; delete e.m; }); }
  function setSrc(t, key, src) { var s = cleanSrc(src); if (!s) return false; return putEdit(t, key, function (e) { e.src = s; }); }
  function setText(t, key, text, orig) {   // the original words again = the edit is removed
    var s = cleanText(text);
    return putEdit(t, key, function (e) { if (orig != null && s === cleanText(orig)) delete e.text; else e.text = s; });
  }
  function zStep(z, how) {   // -1 behind the pictures, 0 the page's own order, 1 in front
    z = z === -1 || z === 1 ? z : 0;
    return how === "front" ? 1 : how === "back" ? -1 : how === "forward" ? Math.min(1, z + 1) : how === "backward" ? Math.max(-1, z - 1) : z;
  }
  function setZ(t, key, z, ref) { return putEdit(t, key, function (e) { if (z !== -1 && z !== 1) { delete e.z; delete e.zRef; } else { e.z = z; if (ref) e.zRef = ref; else delete e.zRef; } }); }
  function moveInOrder(order, n, from, to) {   // the strip's order (original indices, front to back) with one item moved; null = no move
    var o = Array.isArray(order) && order.length === n ? order.slice() : Array.apply(null, Array(n)).map(function (_, i) { return i; });
    if (!(from >= 0 && from < n && to >= 0 && to < n) || from === to) return null;
    o.splice(to, 0, o.splice(from, 1)[0]);
    return o;
  }
  function setOrder(t, key, order) { return putEdit(t, key, function (e) { e.order = order; }); }
  function stepTitle(sl, how, allowFront) {   // the depth title in its scene's layer stack; returns the new index or -1
    var L = layersOf(sl), j = L.map(function (x) { return x.kind; }).indexOf("title"), moved = false, d = how === "forward" || how === "front" ? 1 : -1;
    do { var r = moveLayer(sl, j, d, allowFront); if (r < 0) break; j = r; moved = true; } while (how === "front" || how === "back");
    return moved ? j : -1;
  }
  var core = { fitTf: fitTf, cleanFront: cleanFront, setFront: setFront, selectLetters: selectLetters, beats: beats, stageLength: stageLength,
    findCutout: findCutout, addSlide: addSlide, duplicateSlide: duplicateSlide, removeSlide: removeSlide, moveSlide: moveSlide,
    History: History, exportTemplate: exportTemplate, MAX_SLIDES: MAX_SLIDES,
    layersOf: layersOf, layersOk: layersOk, moveLayer: moveLayer, setLayer: setLayer, addLayer: addLayer, removeLayer: removeLayer, MAX_IMAGE_LAYERS: MAX_IMAGE_LAYERS,
    cleanBox: cleanBox, setBox: setBox, setStyle: setStyle, resetStyle: resetStyle, STYLE: STYLE,
    cleanSrc: cleanSrc, cleanText: cleanText, cleanEdit: cleanEdit, cleanEdits: cleanEdits, editKeyOk: editKeyOk, setOffset: setOffset, offsetOf: offsetOf,
    resetOffset: resetOffset, setSrc: setSrc, setText: setText, zStep: zStep, setZ: setZ, moveInOrder: moveInOrder, setOrder: setOrder, stepTitle: stepTitle,
    PRESETS: PRESETS, EASES: EASES, feelOf: feelOf, presetOf: presetOf, applyPreset: applyPreset, savePreset: savePreset, renamePreset: renamePreset, deletePreset: deletePreset };
  if (typeof module === "object" && module && module.exports) module.exports = core;
  if (typeof document === "undefined") return;
  root.V2TDev = core;

  // ------------------------------------------------------------------ the page
  var dataEl = document.getElementById("v2t-dev");
  if (!dataEl) return;
  var D;
  try { D = JSON.parse(dataEl.textContent); } catch (e) { return; }
  var html = document.documentElement, ORIG = JSON.stringify(D.template), KEY = "v2t-dev:" + (D.template.id || "site") + ":" + D.page;
  var M = clone(D.template), IMG = D.images || {}, UP = {}, H = new History(120), ui = null, sel = { k: 0, letters: { anchor: null, list: [] } };
  var drag = null, base = null;
  function page() { return M.pages[D.page]; }
  function block() { var bs = page().blocks; for (var i = 0; i < bs.length; i++) if (bs[i].type === "depth-stage" && !bs[i].hidden) return bs[i]; return null; }
  function secEl() { var b = block(); return b ? document.querySelector('.ds[data-block="' + cssEsc(b.id) + '"]') : null; }
  function cssEsc(s) { return String(s).replace(/["\\]/g, "\\$&"); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function src(sha) { return UP[sha] || (IMG[sha] && IMG[sha].src) || ""; }
  function asset(sha) { return M.assets[sha] || {}; }

  // ---- render the stage from the model (the same markup as v2t/render.py b_depth_stage)
  function letters(title, front, hl) {   // RIDANZA v0.5: hl = the index of the scene's lime letter (or -1)
    var fr = {}, i = 0; (front || []).forEach(function (x) { fr[x] = 1; });
    return String(title).split(" ").map(function (w) {
      var o = w ? '<span class="ds-w">' + w.split("").map(function (ch, j) { return '<span class="ds-l' + (fr[i + j] ? " is-f" : "") + (i + j === hl ? " is-hl" : "") + '" data-i="' + (i + j) + '">' + esc(ch) + "</span>"; }).join("") + "</span>" : "";
      i += w.length + 1; return o;
    }).join(" ");
  }
  function slideStyle(sl, font) {
    var s = "--fx:" + num(sl.focusX, 0, 100, 50) + "%;--fy:" + num(sl.focusY, 0, 100, 50) + "%;";
    if (sl.titleX != null) s += "--tx:" + num(sl.titleX, 10, 90, 50) + "%;";
    s += "--ty:" + num(sl.titleY, 10, 90, 40) + "%;";
    if (sl.titleYMobile != null) s += "--tym:" + num(sl.titleYMobile, 10, 90, 40) + "%;";
    s += "--ts:" + num(sl.titleSize, 4, 30, 16) + ";--tf:" + fitTf(sl.title, font);
    if (sl.canvas) s += ";--ds-canvas:" + sl.canvas;
    [["titleStyle", ""], ["titleStyleMobile", "m"]].forEach(function (p) {   // v0.4.8: letter spacing and skew (render.py ds_style_vars)
      var v = sl[p[0]] || {};
      if (typeof v.tracking === "number") s += ";--ds-ls" + p[1] + ":" + num(v.tracking, -0.1, 0.5, 0) + "em";
      if (typeof v.skew === "number") s += ";--ds-sk" + p[1] + ":" + num(v.skew, -30, 30, 0);
    });
    return s;
  }
  // v0.4.8: data-tst / data-tstm / data-tsk (render.py ds_style_attrs)
  function tstyle(v) {
    if (!v || typeof v !== "object") return null;
    var o = {}, n = function (x) { return typeof x === "number" && isFinite(x); };
    if (n(v.size) && v.size >= 1 && v.size <= 400) { o.size = Math.round(v.size * 100) / 100; o.unit = v.unit === "vw" ? "vw" : "px"; }
    if (v.alignX === "left" || v.alignX === "right") o.alignX = v.alignX;
    if (v.alignY === "top" || v.alignY === "middle") o.alignY = v.alignY;
    ["dx", "dy"].forEach(function (k) { if (n(v[k]) && v[k] !== 0) o[k] = Math.round(num(v[k], -50, 50, 0) * 100) / 100; });
    return Object.keys(o).length ? o : null;
  }
  function styleAttrs(sl) {
    var d = tstyle(sl.titleStyle), m = tstyle(sl.titleStyleMobile);
    var sk = [sl.titleStyle, sl.titleStyleMobile].some(function (v) { return v && typeof v.skew === "number"; });
    return (d ? " data-tst='" + JSON.stringify(d) + "'" : "") + (m ? " data-tstm='" + JSON.stringify(m) + "'" : "") + (sk ? " data-tsk" : "");
  }
  // v0.4.8: a layer's class and --lo (render.py lattr)
  function lcls(L, base) {
    var c = base + (L && L.hidden ? " ds-hid" : ""), o = L && L.opacity;
    return { cls: c + (typeof o === "number" && o < 1 ? " ds-lo" : ""), style: typeof o === "number" && o < 1 ? ' style="--lo:' + num(o, 0, 1, 1) + '"' : "" };
  }
  function img(sha, cls, extra, alt, style) {
    var a = asset(sha);
    return '<img class="' + cls + '"' + (style || "") + ' src="' + esc(src(sha)) + '" alt="' + (alt ? esc(a.alt || "") : "") + '"' + (a.width ? ' width="' + a.width + '" height="' + a.height + '"' : "") + ' decoding="async"' + (extra || "") + ">";
  }
  function hlOf(sl) { var t = String(sl && sl.title || ""), i = sl && sl.hl; return typeof i === "number" && i % 1 === 0 && i >= 0 && i < t.length && !/\s/.test(t[i]) ? i : -1; }   // RIDANZA v0.5
  function frontOf(sl) { var b = block(); return b && b.allowFront === true ? cleanFront(sl.title, sl.front) : []; }   // v0.4.7: behind unless the advanced switch is on
  function boxAttrs(sl) {  // v0.4.7: the reference title boxes (v2t/render.py ds_box_attrs)
    var f = function (v) { if (!v || typeof v !== "object") return null; var a = [v.l, v.r, v.t, v.b].map(Number); return a.every(function (x) { return isFinite(x) && x >= 0 && x <= 1; }) && a[0] < a[1] && a[2] < a[3] ? a.map(function (x) { return +x.toPrecision(4); }).join(",") : null; };
    var d = f(sl.titleBox), m = f(sl.titleBoxMobile);
    return (d ? ' data-tbox="' + d + '"' : "") + (m ? ' data-tboxm="' + m + '"' : "");
  }
  function unbox(k, domOnly) {  // v0.4.7: moving or resizing a title by hand leaves the reference box (manual placement from then on)
    var sl = block().slides[k]; if (!sl || !(sl.titleBox || sl.titleBoxMobile)) return;
    if (!domOnly) { delete sl.titleBox; delete sl.titleBoxMobile; }
    var a = secEl() && secEl().querySelector('.ds-slide[data-k="' + k + '"]');
    if (a) { a.removeAttribute("data-tbox"); a.removeAttribute("data-tboxm"); a.removeAttribute("data-tfit"); }
    if (root.V2TDepth) V2TDepth.layout();
  }
  function titleHtml(sl, k, first, sc, L) {
    var hx = first && k === 0 ? "h1" : "h2", c = lcls(L, "ds-tpos");
    var t = '<div class="' + c.cls + '"' + c.style + '><div class="ds-tw"' + (sc ? " data-ds-tw" : "") + '><' + hx + ' class="ds-t" aria-label="' + esc(sl.title) + '"><span class="ds-tin"' + (sc ? " data-ds-t" : "") + ">" + letters(sl.title, frontOf(sl), hlOf(sl)) + "</span></" + hx + "></div></div>";
    return t;
  }
  function fgHtml(sl, sc, L) {
    var c = lcls(L, "ds-tpos ds-fg");
    return '<div class="' + c.cls + '"' + c.style + ' aria-hidden="true"><div class="ds-tw"' + (sc ? " data-ds-tw2" : "") + '><div class="ds-t"><span class="ds-tin"' + (sc ? " data-ds-t2" : "") + ">" + letters(sl.title, frontOf(sl), hlOf(sl)) + "</span></div></div></div>";
  }
  function slideHtml(b, sl, k, first, sc) {
    // v0.4.8: the layers back to front (render.py b_depth_stage)
    var lays = layersOf(sl), lk = {};
    if (!layersOk(lays, b.allowFront)) { var ti = lays.map(function (x) { return x.kind; }).indexOf("title"), t0 = lays.splice(ti, 1)[0]; lays.splice(lays.map(function (x) { return x.kind; }).indexOf("cutout"), 0, t0); }
    lays.forEach(function (L) { if (L.kind !== "image") lk[L.kind] = L; });
    var cc = lcls(lk.cutout, "ds-cut");
    var cut = sl.cutout && src(sl.cutout) ? img(sl.cutout, cc.cls, ' aria-hidden="true"' + (sc ? " data-ds-cut" : ""), false, cc.style) + (frontOf(sl).length ? fgHtml(sl, sc, lk.title) : "") : "";
    var parts = lays.map(function (L) {
      if (L.kind === "plate") { var pc = lcls(L, "ds-plate"); return img(sl.image, pc.cls, sc ? " data-ds-plate" : "", true, pc.style) + '<span class="ds-scrim" aria-hidden="true"' + (sc ? " data-ds-scrim" : "") + "></span>"; }
      if (L.kind === "title") return titleHtml(sl, k, first, sc, L);
      if (L.kind === "cutout") return cut;
      if (!src(L.image)) return "";
      var ic = lcls(L, "ds-lay"); return img(L.image, ic.cls, ' aria-hidden="true"' + (sc ? " data-ds-lay" : ""), false, ic.style);
    }).join("");
    var pan = '<div class="ds-pan"' + (sc ? " data-ds-pan" : "") + ">" + parts + "</div>";
    var btn = sl.label ? '<p class="ds-act ds-own"><a class="ds-btn" href="' + esc(sl.href || "#") + '">' + esc(sl.label) + "</a></p>" : "";
    return '<article class="ds-slide" data-k="' + k + '" style="' + esc(slideStyle(sl, b.titleFont)) + '"' + boxAttrs(sl) + styleAttrs(sl) + (sc ? " data-ds-slide" : "") + ">" + pan + btn + "</article>";
  }
  function rebuild() {
    var sec = secEl(), b = block(); if (!sec || !b) return;
    var sc = sec.hasAttribute("data-sc"), first = page().blocks.filter(function (x) { return !x.hidden; })[0] === b;
    var slides = sec.querySelector(".ds-slides"), box = sec.querySelector(".ds-box"), canvas = sec.querySelector(".ds-canvas");
    slides.innerHTML = b.slides.map(function (sl, k) { return slideHtml(b, sl, k, first, sc); }).join("");
    // canvas colours
    Array.prototype.forEach.call(canvas.querySelectorAll(".ds-col"), function (x) { x.remove(); });
    var dark = canvas.querySelector(".ds-dark");
    b.slides.forEach(function (sl) { var i = document.createElement("i"); i.className = "ds-col"; i.style.background = sl.canvas || "var(--surface)"; if (sc) i.setAttribute("data-ds-col", ""); canvas.insertBefore(i, dark); });
    // shared buttons (runs of equal buttons) and the rail
    Array.prototype.forEach.call(box.querySelectorAll(".ds-run"), function (x) { x.remove(); });
    if (sc) {
      var runs = [];
      b.slides.forEach(function (sl, k) { var key = (sl.label || "") + "\n" + (sl.href || "#"); if (runs.length && runs[runs.length - 1].key === key) runs[runs.length - 1].z = k; else runs.push({ key: key, a: k, z: k, sl: sl }); });
      var html2 = runs.filter(function (r) { return r.sl.label; }).map(function (r) { return '<p class="ds-act ds-run" data-ds-btn="' + r.a + "-" + r.z + '"><a class="ds-btn" href="' + esc(r.sl.href || "#") + '">' + esc(r.sl.label) + "</a></p>"; }).join("");
      slides.insertAdjacentHTML("afterend", html2);
      var rail = box.querySelector(".ds-rail");
      if (rail) rail.style.setProperty("--ds-n", b.slides.length);
    }
    if (b.slides[0] && b.slides[0].canvas) sec.style.setProperty("--ds-c0", b.slides[0].canvas);
    var cards = box.querySelector(".ds-track"); if (cards) cards.setAttribute("aria-label", b.slides[b.slides.length - 1].title + ": cards");
    lengths();
    if (root.V2TDepth) V2TDepth.layout();   // v0.4.7: fit the titles into their boxes again
    if (root.V2TScenes && V2TScenes.refresh) V2TScenes.refresh();
    markSel();
    applyEdits();   // v0.4.9: page edits on the new scenes
  }
  // scroll lengths of every scene section for the current distance (smooth mode); the stage's own from its beats
  function lengths() {
    var ps = page().scenes || {}, b = block(), sec = secEl();
    if (!base) {   // the lengths as exported, at the exported distance
      base = { d: num((JSON.parse(ORIG).pages[D.page].scenes || {}).distance, 50, 300, 100), len: {} };
      Array.prototype.forEach.call(document.querySelectorAll("[data-sc]"), function (s) { base.len[s.getAttribute("data-block")] = parseFloat(s.style.getPropertyValue("--sc-len")) || 260; });
    }
    var d = num(ps.distance, 50, 300, 100);
    Array.prototype.forEach.call(document.querySelectorAll("[data-sc]"), function (s) {
      var id = s.getAttribute("data-block"), v = s === sec && b ? stageLength(b, ps) : Math.round(base.len[id] * d / base.d);
      s.style.setProperty("--sc-len", v);
    });
  }
  // ---- model changes (each one undoable)
  function change(fn, label) {
    var before = JSON.stringify(M);
    var r = fn();
    if (r === false) return false;
    if (JSON.stringify(M) === before) return false;
    H.commit(before); dirty(true); say(label);
    return true;
  }
  function apply(snap) {
    M = JSON.parse(snap);
    var b = block(); sel.k = Math.min(sel.k, b.slides.length - 1); sel.letters = { anchor: null, list: [] };
    setSm(num((page().scenes || {}).smoothing, 0, 1, natural() ? 0 : 0.5));
    setFeel();
    rebuild(); panel();
  }
  function undo() { var s = H.undo(JSON.stringify(M)); if (s) { apply(s); dirty(true); say("Undone"); } }
  function redo() { var s = H.redo(JSON.stringify(M)); if (s) { apply(s); dirty(true); say("Redone"); } }

  // ---- save
  var isDirty = false;
  function dirty(v) { isDirty = v; if (ui) ui.querySelector("[data-dv=save]").textContent = v ? "Save •" : "Saved"; }
  function save() {
    var rec = { savedAt: new Date().toISOString(), template: M, uploads: UP };
    try { localStorage.setItem(KEY, JSON.stringify(rec)); dirty(false); say("Saved in this browser (" + new Date().toLocaleTimeString() + ")."); }
    catch (e) {
      try { rec.uploads = {}; localStorage.setItem(KEY, JSON.stringify(rec)); dirty(false); say("Saved, but without the uploaded photo(s): too big for browser storage. Use Download template.json."); }
      catch (e2) { say("Could not save in this browser (" + (e2 && e2.name || "storage") + "). Use Download template.json."); }
    }
  }
  function download(name, text, type) {
    var a = document.createElement("a"), url = URL.createObjectURL(new Blob([text], { type: type }));
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }
  function downloadTemplate() { download("template.json", JSON.stringify(exportTemplate(M, UP), null, 2) + "\n", "application/json"); say("Downloaded template.json. Open it in the editor: Site → Open template.json."); }
  function downloadPage() {   // this page as it is now: the runtime's inline styles and the panel left out
    var all = document.querySelectorAll("*"), copy = document.documentElement.cloneNode(true), call = copy.querySelectorAll("*");
    for (var i = 0; i < all.length && i < call.length; i++) if (all[i].__sc) { call[i].style.removeProperty("opacity"); call[i].style.removeProperty("transform"); if (!call[i].getAttribute("style")) call[i].removeAttribute("style"); }
    Array.prototype.forEach.call(copy.querySelectorAll(".v2t-dev,.v2t-dv-sel,.v2t-dv-tbox"), function (x) { x.remove(); });
    Array.prototype.forEach.call(copy.querySelectorAll("[contenteditable]"), function (x) { x.removeAttribute("contenteditable"); x.classList.remove("v2t-dv-editing"); });
    copy.className = ""; copy.removeAttribute("data-sc-moving");
    var imgs = Object.assign({}, IMG); Object.keys(UP).forEach(function (k) { imgs[k] = { src: UP[k] }; });
    var data = copy.querySelector("#v2t-dev"); if (data) data.textContent = JSON.stringify({ page: D.page, template: M, images: imgs, fit: D.fit }).replace(/<\//g, "<\\/");
    download("index.html", "<!doctype html>\n" + copy.outerHTML + "\n", "text/html");
    say("Downloaded index.html. Put it in the site folder in place of the old one" + (Object.keys(UP).length ? " (uploaded photos are inside the page)." : "."));
  }
  function loadSaved() {
    var rec; try { rec = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { rec = null; }
    if (!rec || !rec.template || JSON.stringify(rec.template) === JSON.stringify(M)) return null;
    UP = rec.uploads || {};
    M = rec.template;
    return rec.savedAt;
  }
  function discard() {
    if (!confirm("Discard all dev changes (also the saved ones in this browser) and go back to the site as exported?")) return;
    try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
    H.commit(JSON.stringify(M)); M = JSON.parse(ORIG); UP = {}; apply(JSON.stringify(M)); dirty(false); say("Back to the site as exported (Undo brings your changes back).");
  }

  // ---- scenes
  function goTo(k) {
    var T = root.V2TScenes && V2TScenes.tweenState, sec = secEl(), b = block();
    var bs = T && T.beats ? T.beats.filter(function (x) { return x.s.sec === sec; }) : [];
    // v0.4.8: natural mode has no beats: the hold positions (V2TScenes.holdYs, read-only) find the scene. This is the
    // dev tool's own jump to a scene the user picked, never a scroll lock.
    if (!bs.length && root.V2TScenes && V2TScenes.holdYs && b) bs = V2TScenes.holdYs().filter(function (x) { return x.id === b.id; });
    if (bs[k]) { root.scrollTo({ top: Math.round((bs[k].lo + bs[k].hi) / 2), behavior: "instant" }); setTimeout(boxUi, 60); }
  }
  function pick(k) { sel.k = k; sel.letters = { anchor: null, list: [] }; panel(); markSel(); }
  function addFrom(sha) {
    var cut = findCutout(M, sha), b = block(), k;
    if (change(function () { k = addSlide(b, sha, cut, "New scene"); return k >= 0; }, cut ? "Added a scene (with its cut-out)." : "Added a scene. No cut-out exists for this photo, so the title sits in front of it; make one with a background remover and set it in the editor.")) {
      rebuild(); pick(k); goTo(k);
    } else if (b.slides.length >= MAX_SLIDES) say("A stage holds at most " + MAX_SLIDES + " scenes.");
  }
  function upload(file) {
    if (!file || !/^image\//.test(file.type)) { say("Choose an image file (JPG, PNG or WebP)."); return; }
    var fr = new FileReader();
    fr.onload = function () {
      var url = fr.result, im = new Image();
      im.onload = function () {
        var done = function (sha) {
          UP[sha] = url;
          M.assets[sha] = { kind: "image", ext: /png/.test(file.type) ? "png" : /webp/.test(file.type) ? "webp" : "jpg", width: im.naturalWidth, height: im.naturalHeight, label: String(file.name).slice(0, 120), alt: "" };
          addFrom(sha);
        };
        var bytes = new TextEncoder().encode(url);
        if (root.crypto && crypto.subtle) crypto.subtle.digest("SHA-256", bytes).then(function (h) { done(Array.prototype.map.call(new Uint8Array(h), function (x) { return ("0" + x.toString(16)).slice(-2); }).join("")); });
        else { var s = ""; for (var i = 0; i < 64; i++) s += "0123456789abcdef"[Math.floor(Math.random() * 16)]; done(s); }
      };
      im.src = url;
    };
    fr.readAsDataURL(file);
  }

  // ---- letters on the page: click a title to pick its scene, click / shift-click letters, drag to move the title
  function markSel() {
    var sec = secEl(); if (!sec) return;
    Array.prototype.forEach.call(sec.querySelectorAll(".ds-l.v2t-sel"), function (x) { x.classList.remove("v2t-sel"); });
    Array.prototype.forEach.call(sec.querySelectorAll(".ds-slide.v2t-pick"), function (x) { x.classList.remove("v2t-pick"); });
    var a = sec.querySelector('.ds-slide[data-k="' + sel.k + '"]'); if (!a) return;
    a.classList.add("v2t-pick");
    sel.letters.list.forEach(function (i) { Array.prototype.forEach.call(a.querySelectorAll('.ds-tpos:not(.ds-fg) .ds-l[data-i="' + i + '"]'), function (x) { x.classList.add("v2t-sel"); }); });
    boxUi();
  }
  // Scenes are stacked and cross-fade, so the page does not hit-test titles itself (pointer-events stay off and the page
  // scrolls and clicks as usual): pick the most visible scene whose title box holds the point, then the letter under it.
  function inside(el, x, y) { var r = el.getBoundingClientRect(); return r.width > 0 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; }
  function hitTitle(x, y) {
    var sec = secEl(); if (!sec) return null;
    var best = null, bo = 0.05;
    Array.prototype.forEach.call(sec.querySelectorAll(".ds-slide"), function (a) {
      var o = parseFloat(getComputedStyle(a).opacity); if (!(o > bo)) return;
      var tw = a.querySelector(".ds-tpos:not(.ds-fg) .ds-tw"); if (!tw || !inside(tw, x, y)) return;
      if (parseFloat(getComputedStyle(tw).opacity) < 0.05) return;
      best = { art: a, tw: tw }; bo = o;
    });
    if (!best) return null;
    best.l = null;
    Array.prototype.forEach.call(best.tw.querySelectorAll(".ds-l"), function (l) { if (!best.l && inside(l, x, y)) best.l = l; });
    return best;
  }
  function onDown(e) {
    if (!html.classList.contains("v2t-dev-on") || e.button !== 0 || SEL.on) return;   // v0.4.9: select mode has its own handlers
    if (e.target.closest && (e.target.closest(".v2t-dev") || e.target.closest(".v2t-dv-tbox"))) return;
    var hit = hitTitle(e.clientX, e.clientY); if (!hit) return;
    var art = hit.art, box = art.closest(".ds-box") || art;
    var k = +art.getAttribute("data-k"), r = box.getBoundingClientRect(), sl = block().slides[k];
    var l = hit.l;
    drag = { k: k, x: e.clientX, y: e.clientY, w: r.width, h: r.height, tx: num(sl.titleX, 10, 90, 50), ty: num(sl.titleY, 10, 90, 40), art: art, moved: false, li: l ? +l.getAttribute("data-i") : -1, shift: e.shiftKey, mob: innerWidth <= 640 };
    if (drag.mob) drag.ty = num(sl.titleYMobile, 10, 90, num(sl.titleY, 10, 90, 40) * 0.78);
    e.preventDefault();   // a pointer press on a title in dev mode only (never wheel or touch scrolling)
  }
  function onMove(e) {
    if (!drag) return;
    var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 5) return;
    drag.moved = true;
    drag.nx = Math.round(num(drag.tx + dx / drag.w * 100, 10, 90, 50) * 2) / 2; drag.ny = Math.round(num(drag.ty + dy / drag.h * 100, 10, 90, 40) * 2) / 2;
    unbox(drag.k, true);
    drag.art.style.setProperty("--tx", drag.nx + "%"); drag.art.style.setProperty(drag.mob ? "--tym" : "--ty", drag.ny + "%");
  }
  function onUp() {
    if (!drag) return;
    var d = drag; drag = null;
    if (d.moved) {
      change(function () { var sl = block().slides[d.k]; delete sl.titleBox; delete sl.titleBoxMobile; sl.titleX = d.nx; if (d.mob) sl.titleYMobile = d.ny; else sl.titleY = d.ny; }, "Moved the title" + (d.mob ? " (phones)" : "") + ".");
      rebuild(); sel.k = d.k; panel(); markSel(); return;
    }
    if (sel.k !== d.k) { sel.k = d.k; sel.letters = { anchor: null, list: [] }; }
    if (d.li >= 0) sel.letters = selectLetters(block().slides[d.k].title, sel.letters, d.li, d.shift);
    panel(); markSel();
  }

  // ---- v0.4.8 (t230u): the text area on the page (outline with a move area and 4 corner handles), layers, text style
  function mob() { return (root.innerWidth || 1024) <= 640; }
  function art(k) { var sec = secEl(); return sec && sec.querySelector('.ds-slide[data-k="' + k + '"]'); }
  // the current breakpoint's box (fractions) -> scene px, and back. Desktop boxes are fractions of the PHOTO through its
  // cover crop (v2t-depth.js cover), phones fractions of the scene.
  function geom(a) {
    var W = a.clientWidth, H = a.clientHeight, pl = a.querySelector(".ds-plate");
    if (mob()) return { W: W, H: H, to: function (fx, fy) { return [fx * W, fy * H]; }, from: function (x, y) { return [x / W, y / H]; } };
    var iw = pl && (pl.naturalWidth || +pl.getAttribute("width")), ih = pl && (pl.naturalHeight || +pl.getAttribute("height"));
    if (!iw || !ih) return null;
    var pos = (getComputedStyle(pl).objectPosition || "50% 50%").split(" "), px = parseFloat(pos[0]) / 100, py = parseFloat(pos[1] || pos[0]) / 100;
    px = isFinite(px) ? px : 0.5; py = isFinite(py) ? py : 0.5;
    var sc = Math.max(W / iw, H / ih), dw = iw * sc, dh = ih * sc, ox = (W - dw) * px, oy = (H - dh) * py;
    return { W: W, H: H, to: function (fx, fy) { return [ox + fx * dw, oy + fy * dh]; }, from: function (x, y) { return [(x - ox) / dw, (y - oy) / dh]; } };
  }
  function boxKey() { return mob() ? "titleBoxMobile" : "titleBox"; }
  function styleKey() { return mob() ? "titleStyleMobile" : "titleStyle"; }
  // the selected scene's attributes and CSS variables, written straight to its <article> (no rebuild), then refitted
  function liveSlide(k) {
    var a = art(k), b = block(), sl = b && b.slides[k]; if (!a || !sl) return;
    var tmp = document.createElement("div"); tmp.innerHTML = slideHtml(b, sl, k, false, false);
    var n = tmp.firstChild;
    ["style", "data-tbox", "data-tboxm", "data-tst", "data-tstm", "data-tsk"].forEach(function (at) {
      if (at === "style") {   // keep what the scene script wrote (opacity, --ds-df)
        var keep = a.__sc ? Object.keys(a.__sc).filter(function (q) { return a.__sc[q] !== ""; }).map(function (q) { return q + ":" + a.__sc[q]; }).join(";") : "";
        a.setAttribute("style", n.getAttribute("style") + (keep ? ";" + keep : "")); return;
      }
      if (n.hasAttribute(at)) a.setAttribute(at, n.getAttribute(at)); else a.removeAttribute(at);
    });
    if (root.V2TDepth) V2TDepth.layout();
    boxUi();
  }
  var bdrag = null;
  // the outline only shows while its scene is on screen: a read-only check each frame while dev mode is open (it never
  // listens to or changes the scroll)
  var tbLoop = 0;
  function tbTick() {
    var o = document.querySelector(".v2t-dv-tbox");
    if (!ui || !o) { tbLoop = 0; return; }
    var a = art(+o.getAttribute("data-k"));
    o.classList.toggle("v2t-dv-off", !a || +getComputedStyle(a).opacity < 0.5);
    tbLoop = (root.requestAnimationFrame || setTimeout)(tbTick);
  }
  function boxUi() {   // the outline of the selected scene's text area, in the stage box (above every scene)
    var sec = secEl(), old = document.querySelector(".v2t-dv-tbox");
    if (!ui || !sec || SEL.on) { if (old) old.remove(); return; }   // v0.4.9: in select mode the title's outline moves it
    var a = art(sel.k), host = sec.querySelector(".ds-box"), sl = block().slides[sel.k];
    var fit = a && (a.getAttribute("data-tfit") || "").split("|")[0].split(",").map(Number);
    if (!a || !host || !sl || !sl[boxKey()] || !fit || fit.length !== 4 || !fit.every(isFinite)) { if (old) old.remove(); return; }
    var ra = a.getBoundingClientRect(), rh = host.getBoundingClientRect(), sx = ra.width / (a.clientWidth || 1) || 1;
    var o = old || h("div", { class: "v2t-dv-tbox", "aria-hidden": "true", title: "Text area: drag to move, drag a corner to resize" },
      ["nw", "ne", "sw", "se"].map(function (c) { return h("i", { class: "v2t-dv-h v2t-dv-" + c, "data-h": c }); }).concat([h("b", {}, ["Text area"])]));
    o.style.left = (ra.left - rh.left + fit[0] * sx) + "px"; o.style.top = (ra.top - rh.top + fit[2] * sx) + "px";
    o.style.width = ((fit[1] - fit[0]) * sx) + "px"; o.style.height = ((fit[3] - fit[2]) * sx) + "px";
    o.setAttribute("data-k", sel.k);
    if (!tbLoop) tbLoop = (root.requestAnimationFrame || setTimeout)(tbTick);
    if (!old) {
      o.addEventListener("pointerdown", function (e) {
        if (e.button !== 0) return;
        var a2 = art(sel.k), g = a2 && geom(a2), sl2 = block().slides[sel.k], bx = sl2 && sl2[boxKey()]; if (!g || !bx) return;
        var p0 = g.to(bx.l, bx.t), p1 = g.to(bx.r, bx.b);
        bdrag = { k: sel.k, h: e.target.getAttribute("data-h") || "move", x: e.clientX, y: e.clientY, s: a2.getBoundingClientRect().width / (a2.clientWidth || 1) || 1,
          px: [p0[0], p1[0], p0[1], p1[1]], g: g, before: JSON.stringify(M), mob: mob() };
        o.setPointerCapture && o.setPointerCapture(e.pointerId);
        e.preventDefault(); e.stopPropagation();
      });
      o.addEventListener("pointermove", function (e) {
        if (!bdrag) return;
        var dx = (e.clientX - bdrag.x) / bdrag.s, dy = (e.clientY - bdrag.y) / bdrag.s, p = bdrag.px.slice(), hh = bdrag.h;
        if (hh === "move") { p[0] += dx; p[1] += dx; p[2] += dy; p[3] += dy; }
        else { if (/w/.test(hh)) p[0] += dx; if (/e/.test(hh)) p[1] += dx; if (/n/.test(hh)) p[2] += dy; if (/s/.test(hh)) p[3] += dy; }
        var f0 = bdrag.g.from(Math.min(p[0], p[1]), Math.min(p[2], p[3])), f1 = bdrag.g.from(Math.max(p[0], p[1]), Math.max(p[2], p[3]));
        setBox(block().slides[bdrag.k], bdrag.mob, { l: f0[0], r: f1[0], t: f0[1], b: f1[1] });
        liveSlide(bdrag.k);
      });
      var end = function () {
        if (!bdrag) return; var d = bdrag; bdrag = null;
        if (d.before !== JSON.stringify(M)) { H.commit(d.before); dirty(true); say("Changed the text area" + (d.mob ? " (phones)." : " (desktop).")); panel(); }
      };
      o.addEventListener("pointerup", end); o.addEventListener("pointercancel", end);
      host.appendChild(o);
    }
  }
  root.addEventListener("resize", function () { if (ui) { setTimeout(function () { boxUi(); panel(); }, 120); } });
  // read an image file: cb(sha, dataUrl, width, height, ext)
  function readImage(file, cb) {
    if (!file || !/^image\/(png|jpeg|jpg|webp)$/.test(file.type)) { say("Choose a PNG, JPG or WebP image."); return; }
    var fr = new FileReader();
    fr.onload = function () {
      var url = fr.result, im = new Image();
      im.onload = function () {
        var ext = /png/.test(file.type) ? "png" : /webp/.test(file.type) ? "webp" : "jpg";
        var bytes = new TextEncoder().encode(url);
        var done = function (sha) { UP[sha] = url; M.assets[sha] = { kind: "image", ext: ext, width: im.naturalWidth, height: im.naturalHeight, label: String(file.name).slice(0, 120), alt: "" }; cb(sha, url, im.naturalWidth, im.naturalHeight, ext); };
        if (root.crypto && crypto.subtle) crypto.subtle.digest("SHA-256", bytes).then(function (hb) { done(Array.prototype.map.call(new Uint8Array(hb), function (x) { return ("0" + x.toString(16)).slice(-2); }).join("")); });
        else { var r = ""; for (var i = 0; i < 64; i++) r += "0123456789abcdef"[Math.floor(Math.random() * 16)]; done(r); }
      };
      im.src = url;
    };
    fr.readAsDataURL(file);
  }
  function uploadLayer(file) {
    var k = sel.k;
    readImage(file, function (sha) {
      var i; if (change(function () { i = addLayer(block().slides[k], sha, null, String(file.name).replace(/\.[a-z0-9]+$/i, "").slice(0, 40)); return i >= 0; }, "Added an image layer (in front). Move it with the arrows."))
        { rebuild(); panel(); }
      else say("A scene holds at most " + MAX_IMAGE_LAYERS + " extra image layers.");
    });
  }
  function uploadCutout(file) {
    var k = sel.k, sl = block().slides[k], pa = asset(sl.image);
    readImage(file, function (sha, url, w, hh) {
      if (pa.width && pa.height && (w !== pa.width || hh !== pa.height)) {
        delete UP[sha]; if (!JSON.stringify(M.pages).includes(sha)) delete M.assets[sha];
        say("The cut-out must be the same size as the photo (" + pa.width + " × " + pa.height + " px); this one is " + w + " × " + hh + " px."); return;
      }
      if (change(function () { block().slides[k].cutout = sha; }, sl.cutout ? "Replaced the cut-out." : "Added a cut-out.")) { rebuild(); panel(); }
    });
  }
  function setFeel() {   // the preset's positional curve and rest share, live
    var f = feelOf(page().scenes || {});
    if (root.V2TScenes && V2TScenes.setFeel) V2TScenes.setFeel({ ease: f.ease, hold: f.hold });
  }

  // ---- the panel
  function say(msg) { var o = ui && ui.querySelector("[data-dv=msg]"); if (o) o.textContent = msg || ""; }
  function h(tag, attrs, kids) {
    var el = document.createElement(tag);
    for (var k in attrs || {}) { if (k === "on") for (var ev in attrs.on) el.addEventListener(ev, attrs.on[ev]); else if (attrs[k] != null && attrs[k] !== false) el.setAttribute(k, attrs[k] === true ? "" : attrs[k]); }
    (kids || []).forEach(function (c) { if (c != null) el.append(c.nodeType ? c : document.createTextNode(c)); });
    return el;
  }
  function slider(id, label, min, max, step, val, fmt, onInput, onChange) {
    var out = h("output", { for: id }, [fmt(val)]);
    var inp = h("input", { type: "range", id: id, min: min, max: max, step: step, value: val, on: { input: function () { out.textContent = fmt(+inp.value); onInput(+inp.value); }, change: function () { onChange(+inp.value); } } });
    return h("div", { class: "v2t-dv-f" }, [h("label", { for: id }, [label]), h("div", { class: "v2t-dv-row" }, [inp, out])]);
  }
  function natural() { return (page().scenes || {}).mode === "natural"; }   // v0.4.7
  function setSm(v) { if (natural()) V2TScenes.setLerp(v); else V2TScenes.setSmoothing(v); }
  function panel() {
    if (!ui) return;
    var body = ui.querySelector("[data-dv=body]"), b = block(), ps = page().scenes || {}, sl = b.slides[sel.k], msg = ui.querySelector("[data-dv=msg]").textContent;
    body.textContent = "";
    if (SEL.on) itemPanel(body);   // v0.4.9: the selected item first
    // scroll
    var sm = num(ps.smoothing, 0, 1, natural() ? 0 : 0.5), dist = num(ps.distance, 50, 300, 100), before = null;
    var named = function () { var sc = page().scenes, p = presetOf(sc); if (p) sc.preset = p; else delete sc.preset; };   // v0.4.8
    var liveSet = function (o) { if (before == null) before = JSON.stringify(M); page().scenes = Object.assign({}, page().scenes || {}, o); named(); };
    var commit = function (msg) { if (before != null && before !== JSON.stringify(M)) { H.commit(before); dirty(true); say(msg); panel(); } before = null; };
    var scroll = h("fieldset", {}, [h("legend", {}, ["Scroll"])]);
    if (natural()) {   // v0.4.8 (t230u): scroll presets
      var cur = presetOf(ps), customs = ps.presets || [];
      var opts = Object.keys(PRESETS).map(function (n) { return h("option", { value: n, selected: cur === n }, [n.charAt(0).toUpperCase() + n.slice(1) + (n === "natural" ? " (default)" : "")]); })
        .concat(customs.map(function (p) { return h("option", { value: "c:" + p.name, selected: cur === p.name }, [p.name + " (yours)"]); }));
      if (!cur) opts.push(h("option", { value: "", selected: true, disabled: true }, ["Custom (not saved as a preset)"]));
      var psel = h("select", { id: "v2t-dv-preset", on: { change: function () {
        var v = psel.value, nm = v.indexOf("c:") === 0 ? v.slice(2) : v;
        if (change(function () { page().scenes = Object.assign({}, page().scenes || {}); return applyPreset(page().scenes, nm); }, "Scroll preset: " + nm + ".")) { setSm(num(page().scenes.smoothing, 0, 1, 0)); setFeel(); lengths(); panel(); }
      } } }, opts);
      var isCustom = cur && !PRESETS[cur];
      scroll.append(h("div", { class: "v2t-dv-f" }, [h("label", { for: "v2t-dv-preset" }, ["Preset (speed and feel)"]), psel]),
        h("div", { class: "v2t-dv-row" }, [
          h("button", { type: "button", "data-dv": "psave", on: { click: function () {
            var nm = prompt("Name for this scroll preset:", isCustom ? cur : "My preset"); if (nm == null) return;
            if (!change(function () { page().scenes = Object.assign({}, page().scenes || {}); return savePreset(page().scenes, nm); }, "Saved the scroll preset \u201c" + String(nm).trim() + "\u201d.")) say("Choose another name (not natural, cinematic, snappy or gentle; at most 12 presets)."); else panel();
          } } }, ["Save as preset…"]),
          isCustom ? h("button", { type: "button", "data-dv": "pren", on: { click: function () {
            var nm = prompt("Rename the preset \u201c" + cur + "\u201d to:", cur); if (nm == null) return;
            if (!change(function () { return renamePreset(page().scenes, cur, nm); }, "Renamed the preset.")) say("That name is taken or not allowed."); else panel();
          } } }, ["Rename…"]) : null,
          isCustom ? h("button", { type: "button", "data-dv": "pdel", on: { click: function () {
            if (!confirm("Delete the preset \u201c" + cur + "\u201d? (The current settings stay; Undo brings it back.)")) return;
            if (change(function () { return deletePreset(page().scenes, cur); }, "Deleted the preset.")) panel();
          } } }, ["Delete"]) : null]));
    }
    scroll.append(
      slider("v2t-dv-dist", "Scroll distance per scene", 50, 300, 5, dist, function (v) { return v + " %"; },
        function (v) { liveSet({ distance: v }); lengths(); }, function () { commit("Changed the scroll distance per scene."); }),
      slider("v2t-dv-sm", natural() ? "Smoothing (0 = none: the page follows your scroll exactly)" : "Smoothing (0 tight, 1 soft)", 0, 1, 0.05, sm, function (v) { return v.toFixed(2); },
        function (v) { liveSet({ smoothing: v }); setSm(v); }, function () { commit("Changed the smoothing."); }));
    if (natural()) {
      var f = feelOf(ps);
      var esel = h("select", { id: "v2t-dv-ease", on: { change: function () { if (change(function () { page().scenes = Object.assign({}, page().scenes || {}, { ease: esel.value }); named(); }, "Scene change curve: " + esel.value + ".")) { setFeel(); panel(); } } } },
        [["linear", "Linear (even)"], ["smooth", "Smooth"], ["inout", "Gentle in and out"], ["out", "Quick start, soft landing"]].map(function (e) { return h("option", { value: e[0], selected: f.ease === e[0] }, [e[1]]); }));
      scroll.append(h("div", { class: "v2t-dv-f" }, [h("label", { for: "v2t-dv-ease" }, ["Scene change curve (follows the scroll position)"]), esel]),
        slider("v2t-dv-hold", "Rest on each scene (share of its scroll)", 0, 0.6, 0.05, f.hold, function (v) { return Math.round(v * 100) + " %"; },
          function (v) { liveSet({ hold: v }); setFeel(); }, function () { commit("Changed the rest on each scene."); }),
        h("p", { class: "v2t-dv-note" }, ["Presets never lock or snap the page: it always scrolls exactly as far as you scroll."]));
    }
    body.append(scroll);
    // scenes
    var list = h("ol", { class: "v2t-dv-list" });
    b.slides.forEach(function (x, k) {
      var btn = function (t, lab, fn, dis) { return h("button", { type: "button", "aria-label": lab, title: lab, disabled: !!dis, on: { click: fn } }, [t]); };
      list.append(h("li", { class: k === sel.k ? "is-sel" : "" }, [
        h("button", { type: "button", class: "v2t-dv-pick", "aria-pressed": k === sel.k ? "true" : "false", on: { click: function () { pick(k); goTo(k); } } }, [h("img", { src: src(x.image), alt: "" }), h("span", {}, [(k + 1) + ". " + x.title])]),
        h("span", { class: "v2t-dv-row" }, [
          btn("↑", "Move scene " + (k + 1) + " up", function () { var j; if (change(function () { j = moveSlide(block(), k, -1); }, "Moved scene " + (k + 1) + " up.")) { sel.k = j; rebuild(); panel(); } }, k === 0),
          btn("↓", "Move scene " + (k + 1) + " down", function () { var j; if (change(function () { j = moveSlide(block(), k, 1); }, "Moved scene " + (k + 1) + " down.")) { sel.k = j; rebuild(); panel(); } }, k === b.slides.length - 1),
          btn("Copy", "Copy: duplicate scene " + (k + 1), function () { var j; if (change(function () { j = duplicateSlide(block(), k); return j >= 0; }, "Duplicated scene " + (k + 1) + ".")) { rebuild(); pick(j); goTo(j); } else say("A stage holds at most " + MAX_SLIDES + " scenes."); }, b.slides.length >= MAX_SLIDES),
          btn("✕", "Remove scene " + (k + 1), function () {
            if (block().slides.length <= 1) { say("The last scene can't be removed."); return; }
            if (!confirm('Remove scene ' + (k + 1) + ' "' + x.title + '"? (Undo brings it back.)')) return;
            if (change(function () { return removeSlide(block(), k); }, "Removed scene " + (k + 1) + ".")) { sel.k = Math.min(sel.k, block().slides.length - 1); rebuild(); panel(); }
          }, b.slides.length <= 1)])]));
    });
    var pickWrap = h("div", { class: "v2t-dv-imgs", hidden: true });
    Object.keys(IMG).concat(Object.keys(UP).filter(function (k) { return !IMG[k]; })).forEach(function (sha) {
      var a = asset(sha); if (/cut-out|Card:|texture|App screen|layer|Topographic/i.test(a.label || "")) return;
      pickWrap.append(h("button", { type: "button", title: a.label || sha.slice(0, 8), "aria-label": "Add a scene with " + (a.label || "this photo"), on: { click: function () { pickWrap.hidden = true; addFrom(sha); } } }, [h("img", { src: src(sha), alt: "" })]));
    });
    var file = h("input", { type: "file", accept: "image/*", hidden: true, on: { change: function () { upload(file.files[0]); file.value = ""; } } });
    body.append(h("fieldset", {}, [h("legend", {}, ["Scenes (tiles)"]), list,
      h("div", { class: "v2t-dv-row" }, [
        h("button", { type: "button", disabled: b.slides.length >= MAX_SLIDES, on: { click: function () { pickWrap.hidden = !pickWrap.hidden; } } }, ["+ Add scene"]),
        h("button", { type: "button", disabled: b.slides.length >= MAX_SLIDES, on: { click: function () { file.click(); } } }, ["Upload photo…"]), file]),
      pickWrap]));
    // the selected scene: title, letters, size, position
    if (sl) {
      var tIn = h("input", { type: "text", id: "v2t-dv-title", maxlength: 40, value: sl.title, on: { change: function () {
        var v = tIn.value.replace(/\s+/g, " ").trim().slice(0, 40); if (!v) { tIn.value = sl.title; return; }
        if (change(function () { var s = block().slides[sel.k]; s.title = v; s.front = cleanFront(v, s.front); if (!s.front.length) delete s.front; if (hlOf(s) < 0) delete s.hl; }, "Changed the title.")) { sel.letters = { anchor: null, list: [] }; rebuild(); panel(); }
      } } });
      var fr = {}, adv = b.allowFront === true; frontOf(sl).forEach(function (i) { fr[i] = 1; });
      var lrow = h("div", { class: "v2t-dv-letters", role: "group", "aria-label": "Letters of the title" });
      sl.title.split("").forEach(function (ch, i) {
        if (/\s/.test(ch)) { lrow.append(h("span", { class: "v2t-dv-gap" }, [" "])); return; }
        var on = sel.letters.list.indexOf(i) >= 0;
        lrow.append(h("button", { type: "button", class: (fr[i] ? "is-f" : "") + (on ? " is-on" : ""), "aria-pressed": on ? "true" : "false",
          title: (fr[i] ? "In front of" : "Behind") + " the subject. Click to select, Shift+click for a range.",
          on: { click: function (e) { sel.letters = selectLetters(sl.title, sel.letters, i, e.shiftKey); panel(); markSel(); } } }, [ch]));
      });
      var setSel = function (on) {
        var list2 = sel.letters.list.length ? sel.letters.list : [];
        if (!list2.length) { say("Select letters first: click a letter here or on the title (Shift+click for a range)."); return; }
        if (change(function () { setFront(block().slides[sel.k], list2, on); }, (on ? "In front of" : "Behind") + " the subject: " + list2.map(function (i) { return sl.title[i]; }).join("") + ".")) { rebuild(); panel(); }
      };
      var ts = null;
      body.append(h("fieldset", {}, [h("legend", {}, ["Scene " + (sel.k + 1) + ": title"]),
        h("div", { class: "v2t-dv-f" }, [h("label", { for: "v2t-dv-title" }, ["Words"]), tIn]),
        h("p", { class: "v2t-dv-note" }, [adv ? "Letters (lime = in front of the subject). Click a letter, Shift+click for a range, or click the title on the page."
          : "Every letter sits behind the subject (between the photo and the cut-out)."]), lrow,
        h("div", { class: "v2t-dv-row" }, [
          adv ? h("button", { type: "button", on: { click: function () { setSel(true); } } }, ["Foreground"]) : null,
          adv ? h("button", { type: "button", on: { click: function () { setSel(false); } } }, ["Background"]) : null,
          h("button", { type: "button", title: "Make the selected letter this scene's lime letter (the lime letters spell RIDANZA)", on: { click: function () {
            var i0 = sel.letters.list.length === 1 ? sel.letters.list[0] : -1;
            if (i0 < 0) { say("Select one letter first, then press Lime letter."); return; }
            if (change(function () { var s2 = block().slides[sel.k]; if (s2.hl === i0) delete s2.hl; else s2.hl = i0; }, "Lime letter: " + sl.title[i0] + ".")) { rebuild(); panel(); }
          } } }, ["Lime letter"]),
          h("button", { type: "button", on: { click: function () { sel.letters = { anchor: null, list: sl.title.split("").map(function (c, i) { return /\s/.test(c) ? -1 : i; }).filter(function (i) { return i >= 0; }) }; panel(); markSel(); } } }, ["All"])]),
        slider("v2t-dv-ts", "Title size (% of the width)", 4, 30, 0.5, num(sl.titleSize, 4, 30, 16), function (v) { return v + ""; },
          function (v) { if (ts == null) ts = JSON.stringify(M); unbox(sel.k); block().slides[sel.k].titleSize = v; var a = secEl().querySelector('.ds-slide[data-k="' + sel.k + '"]'); if (a) a.style.setProperty("--ts", v); },
          function () { if (ts != null && ts !== JSON.stringify(M)) { H.commit(ts); dirty(true); say("Changed the title size."); rebuild(); } ts = null; }),
        slider("v2t-dv-tx", "Across (%)", 10, 90, 0.5, num(sl.titleX, 10, 90, 50), function (v) { return v + ""; },
          function (v) { if (ts == null) ts = JSON.stringify(M); unbox(sel.k); block().slides[sel.k].titleX = v; var a = secEl().querySelector('.ds-slide[data-k="' + sel.k + '"]'); if (a) a.style.setProperty("--tx", v + "%"); },
          function () { if (ts != null && ts !== JSON.stringify(M)) { H.commit(ts); dirty(true); say("Moved the title."); rebuild(); } ts = null; }),
        slider("v2t-dv-ty", "Height (% from the top)", 10, 90, 0.5, num(sl.titleY, 10, 90, 40), function (v) { return v + ""; },
          function (v) { if (ts == null) ts = JSON.stringify(M); unbox(sel.k); block().slides[sel.k].titleY = v; var a = secEl().querySelector('.ds-slide[data-k="' + sel.k + '"]'); if (a) a.style.setProperty("--ty", v + "%"); },
          function () { if (ts != null && ts !== JSON.stringify(M)) { H.commit(ts); dirty(true); say("Moved the title."); rebuild(); } ts = null; }),
        h("p", { class: "v2t-dv-note" }, ["Or drag the title on the page (on a phone-size window this moves the phone height)."]),
        sl.cutout ? null : h("p", { class: "v2t-dv-warn" }, ["This scene has no cut-out: the title sits in front of the photo."]),
        sl.titleBox || sl.titleBoxMobile ? h("p", { class: "v2t-dv-note" }, ["The title fills the reference box. Moving or resizing it switches this scene to manual placement."]) : null,
        // v0.4.7: letters in front of the subject only behind an explicit advanced switch (off)
        h("details", { class: "v2t-dv-adv" }, [h("summary", {}, ["Advanced"]), h("label", {}, [
          h("input", { type: "checkbox", id: "v2t-dv-front", checked: adv, on: { change: function (e) {
            var on = e.target.checked;
            if (change(function () { if (on) block().allowFront = true; else delete block().allowFront; }, on ? "Letters may now come in front of the subject." : "Every letter is behind the subject again.")) { rebuild(); panel(); }
          } } }), " Allow letters in front of the subject"])])]));
    }
    if (sl) { layersPanel(body, b, sl); areaPanel(body, sl); stylePanel(body, sl); }
    // save
    var imp = h("input", { type: "file", accept: "application/json,.json", hidden: true, "data-dv": "importfile", on: { change: function () { var f = imp.files[0]; imp.value = ""; importJson(f); } } });
    body.append(h("fieldset", {}, [h("legend", {}, ["Save"]),
      h("div", { class: "v2t-dv-row" }, [
        h("button", { type: "button", on: { click: save } }, ["Save in this browser"]),
        h("button", { type: "button", on: { click: downloadTemplate } }, ["Download template.json"])]),
      h("div", { class: "v2t-dv-row" }, [
        h("button", { type: "button", on: { click: downloadPage } }, ["Download this page (index.html)"]),
        h("button", { type: "button", on: { click: discard } }, ["Discard changes"])]),
      h("div", { class: "v2t-dv-row" }, [   // v0.4.9: open a downloaded template.json again (page edits and uploads included)
        h("button", { type: "button", "data-dv": "import", on: { click: function () { imp.click(); } } }, ["Open template.json…"]),
        h("button", { type: "button", "data-dv": "resetedits", disabled: !M.devEdits, on: { click: resetAllEdits } }, ["Reset all page edits"]), imp]),
      M.devEdits ? h("p", { class: "v2t-dv-note" }, [Object.keys(M.devEdits).length + " page edit(s): moves, replaced pictures, edited text, front / behind. They are in Save in this browser, both downloads and Open template.json."]) : null]));
    ui.querySelector("[data-dv=undo]").disabled = !H.past.length;
    ui.querySelector("[data-dv=redo]").disabled = !H.future.length;
    say(msg);
  }
  // v0.4.8 (t230u): the selected scene's layers, back to front
  function layersPanel(body, b, sl) {
    var L = layersOf(sl), k = sel.k, adv = b.allowFront === true, ob = null;
    var label = function (x) { return x.kind === "plate" ? "Photo (plate)" : x.kind === "title" ? "Title" : x.kind === "cutout" ? (sl.cutout ? "Cut-out (subject)" : "Cut-out (none yet)") : "Image: " + (x.name || (asset(x.image).label || "layer").slice(0, 24)); };
    var list = h("ol", { class: "v2t-dv-layers", "aria-label": "Layers, back to front" });
    L.forEach(function (x, i) {
      var nm = label(x), canUp = i < L.length - 1 && layersOk(swap(L, i, 1), adv), canDn = i > 0 && layersOk(swap(L, i, -1), adv);
      var vis = h("input", { type: "checkbox", "data-dv-l": "show", "aria-label": "Show " + nm, checked: !x.hidden, on: { change: function (e) {
        var on = e.target.checked; if (change(function () { return setLayer(block().slides[k], i, { hidden: !on }); }, (on ? "Showing: " : "Hidden: ") + nm + ".")) { rebuild(); panel(); } } } });
      var op = h("input", { type: "range", min: 0, max: 1, step: 0.05, value: x.opacity == null ? 1 : x.opacity, "data-dv-l": "opacity", "aria-label": "Opacity of " + nm, on: {
        input: function () { if (ob == null) ob = JSON.stringify(M); setLayer(block().slides[k], i, { opacity: +op.value }); liveLayers(k); },
        change: function () { if (ob != null && ob !== JSON.stringify(M)) { H.commit(ob); dirty(true); say("Opacity of " + nm + ": " + Math.round(op.value * 100) + " %."); } ob = null; rebuild(); panel(); } } });
      var mv = function (d) { var j; if (change(function () { j = moveLayer(block().slides[k], i, d, adv); return j >= 0; }, (d > 0 ? "Moved forward: " : "Moved back: ") + nm + ".")) { rebuild(); panel(); } };
      list.append(h("li", { "data-kind": x.kind }, [h("span", { class: "v2t-dv-lname" }, [(i + 1) + ". " + nm]),
        h("span", { class: "v2t-dv-row" }, [vis, op,
          h("button", { type: "button", "data-dv-l": "up", "aria-label": "Move " + nm + " forward", title: canUp ? "Forward" : x.kind === "title" && !adv ? "The title stays behind the cut-out (Advanced)" : "Forward", disabled: !canUp, on: { click: function () { mv(1); } } }, ["▲"]),
          h("button", { type: "button", "data-dv-l": "down", "aria-label": "Move " + nm + " back", title: "Back", disabled: !canDn, on: { click: function () { mv(-1); } } }, ["▼"]),
          x.kind === "image" ? h("button", { type: "button", "data-dv-l": "remove", "aria-label": "Remove " + nm, on: { click: function () { if (change(function () { return removeLayer(block().slides[k], i); }, "Removed " + nm + ".")) { rebuild(); panel(); } } } }, ["✕"]) : null])]));
    });
    var fl = h("input", { type: "file", accept: "image/png,image/jpeg,image/webp", hidden: true, "data-dv-l": "file", on: { change: function () { uploadLayer(fl.files[0]); fl.value = ""; } } });
    var fc = h("input", { type: "file", accept: "image/png,image/webp", hidden: true, "data-dv-l": "cutfile", on: { change: function () { uploadCutout(fc.files[0]); fc.value = ""; } } });
    body.append(h("fieldset", { "data-dv": "layers" }, [h("legend", {}, ["Scene " + (k + 1) + ": layers (back to front)"]), list,
      h("div", { class: "v2t-dv-row" }, [
        h("button", { type: "button", disabled: L.filter(function (x) { return x.kind === "image"; }).length >= MAX_IMAGE_LAYERS, on: { click: function () { fl.click(); } } }, ["+ Image layer…"]),
        h("button", { type: "button", on: { click: function () { fc.click(); } } }, [sl.cutout ? "Replace cut-out…" : "Upload cut-out…"]), fl, fc]),
      h("p", { class: "v2t-dv-note" }, [adv ? "Advanced is on: the title may also go in front of the cut-out." : "The title stays behind the cut-out. A cut-out is a transparent PNG the same size as the photo."])]));
  }
  function swap(L, i, d) { var c = L.slice(), j = i + d; var x = c[i]; c[i] = c[j]; c[j] = x; return c; }
  function liveLayers(k) {   // opacity while dragging the slider: the classes and --lo of the scene's layers, no rebuild
    var a = art(k), sl = block().slides[k]; if (!a) return;
    var L = layersOf(sl), els = { plate: a.querySelector(".ds-plate"), title: a.querySelector(".ds-tpos:not(.ds-fg)"), cutout: a.querySelector(".ds-cut") }, lays = a.querySelectorAll(".ds-lay"), li = 0;
    L.forEach(function (x) {
      var el = x.kind === "image" ? lays[li++] : els[x.kind]; if (!el) return;
      var o = x.opacity == null ? 1 : x.opacity;
      el.classList.toggle("ds-lo", o < 1); if (o < 1) el.style.setProperty("--lo", o); else el.style.removeProperty("--lo");
      if (x.kind === "title") { var fg = a.querySelector(".ds-fg"); if (fg) { fg.classList.toggle("ds-lo", o < 1); fg.style.setProperty("--lo", o); } }
    });
  }
  // v0.4.8: the text area of the selected scene for this window's breakpoint (outline on the page + numbers)
  function areaPanel(body, sl) {
    var m = mob(), key = boxKey(), bx = sl[key], k = sel.k;
    var fs = h("fieldset", { "data-dv": "area" }, [h("legend", {}, ["Scene " + (k + 1) + ": text area (" + (m ? "phones" : "desktop") + ")"])]);
    if (!bx) {
      fs.append(h("p", { class: "v2t-dv-note" }, ["No text area: the title uses the size and position sliders above."]),
        h("button", { type: "button", "data-dv": "addarea", on: { click: function () {
          if (change(function () { setBox(block().slides[k], m, m ? { l: 0.06, r: 0.94, t: 0.3, b: 0.5 } : { l: 0.2, r: 0.8, t: 0.3, b: 0.55 }); }, "Added a text area.")) { rebuild(); panel(); }
        } } }, ["Add a text area"]));
      body.append(fs); return;
    }
    var nb = function (id, lab, prop) {
      var inp = h("input", { type: "number", id: id, min: 0, max: 100, step: 0.1, value: Math.round(bx[prop] * 1000) / 10, on: { change: function () {
        var v = parseFloat(inp.value); if (!isFinite(v)) { panel(); return; }
        var nbx = Object.assign({}, bx); nbx[prop] = Math.max(0, Math.min(100, v)) / 100;
        if (change(function () { setBox(block().slides[k], m, nbx); }, "Text area " + lab.toLowerCase() + ": " + v + " %.")) { liveSlide(k); panel(); } else panel();
      } } });
      return h("div", { class: "v2t-dv-f v2t-dv-num" }, [h("label", { for: id }, [lab + " %"]), inp]);
    };
    fs.append(h("p", { class: "v2t-dv-note" }, [m ? "In % of the scene (phones, window ≤ 640 px)." : "In % of the photo (desktop; it follows the photo's crop)."
      + " Drag the outline on the page to move it, a corner to resize it. The title is fitted and clipped inside it."]),
      h("div", { class: "v2t-dv-grid" }, [nb("v2t-dv-bl", "Left", "l"), nb("v2t-dv-br", "Right", "r"), nb("v2t-dv-bt", "Top", "t"), nb("v2t-dv-bb", "Bottom", "b")]),
      h("button", { type: "button", "data-dv": "rmarea", on: { click: function () { if (change(function () { delete block().slides[k][key]; }, "Removed the text area (" + (m ? "phones" : "desktop") + ").")) { rebuild(); panel(); } } } }, ["Remove text area"]));
    body.append(fs);
  }
  // v0.4.8: text size and placement in the text area, for this window's breakpoint; each control resets to its default
  function stylePanel(body, sl) {
    var m = mob(), key = styleKey(), st = sl[key] || {}, k = sel.k, b0 = null;
    var fs = h("fieldset", { "data-dv": "style" }, [h("legend", {}, ["Scene " + (k + 1) + ": text size and placement (" + (m ? "phones" : "desktop") + ")"])]);
    if (!sl[boxKey()]) fs.append(h("p", { class: "v2t-dv-note" }, ["Size, alignment and offset apply inside a text area (add one above); letter spacing and slant apply always."]));
    var set = function (prop, v, live) {
      if (live) { if (b0 == null) b0 = JSON.stringify(M); setStyle(block().slides[k], m, prop, v); liveSlide(k); return; }
      if (change(function () { return setStyle(block().slides[k], m, prop, v); }, "Text " + prop + ": " + v + ".")) { liveSlide(k); panel(); }
    };
    var done = function (prop) { if (b0 != null && b0 !== JSON.stringify(M)) { H.commit(b0); dirty(true); say("Changed the text " + prop + "."); } b0 = null; panel(); };
    var reset = function (prop) { return h("button", { type: "button", class: "v2t-dv-reset", "data-reset": prop, "aria-label": "Reset " + prop + " to the default", disabled: !(prop in st) && !(prop === "size" && "unit" in st), on: { click: function () {
      if (change(function () { return resetStyle(block().slides[k], m, prop); }, "Reset the text " + prop + ".")) { liveSlide(k); panel(); } } } }, ["Reset"]); };
    // size: fit (default) or manual px / vw
    var mode = st.size ? (st.unit === "vw" ? "vw" : "px") : "fit";
    var msel = h("select", { id: "v2t-dv-szmode", on: { change: function () {
      var v = msel.value;
      if (v === "fit") { if (change(function () { return resetStyle(block().slides[k], m, "size"); }, "Text size: fit to the text area.")) { liveSlide(k); panel(); } return; }
      var a = art(k), fitpx = a && parseFloat((a.getAttribute("data-tfit") || "").split("|")[2]) || 100;
      var val = v === "vw" ? Math.round(fitpx / (root.innerWidth || 1440) * 1000) / 10 : Math.round(fitpx);
      if (change(function () { setStyle(block().slides[k], m, "size", st.size ? (v === "vw" ? val : val) : val); return setStyle(block().slides[k], m, "unit", v); }, "Text size: " + val + " " + v + ".")) { liveSlide(k); panel(); }
    } } }, [["fit", "Fit to the text area"], ["px", "Manual (px)"], ["vw", "Manual (% of the window width, vw)"]].map(function (o) { return h("option", { value: o[0], selected: mode === o[0] }, [o[1]]); }));
    fs.append(h("div", { class: "v2t-dv-f" }, [h("label", { for: "v2t-dv-szmode" }, ["Text size"]), h("div", { class: "v2t-dv-row" }, [msel, reset("size")])]));
    if (mode !== "fit") fs.append(slider("v2t-dv-sz", "Size (" + mode + ")", mode === "vw" ? 1 : 8, mode === "vw" ? 40 : 400, mode === "vw" ? 0.1 : 1, st.size, function (v) { return v + " " + mode; },
      function (v) { set("size", v, true); }, function () { done("size"); }));
    var en = function (id, lab, prop, opts, def) {
      var e = h("select", { id: id, on: { change: function () { set(prop, e.value); } } }, opts.map(function (o) { return h("option", { value: o[0], selected: (st[prop] || def) === o[0] }, [o[1]]); }));
      return h("div", { class: "v2t-dv-f" }, [h("label", { for: id }, [lab]), h("div", { class: "v2t-dv-row" }, [e, reset(prop)])]);
    };
    fs.append(en("v2t-dv-ax", "Align across", "alignX", [["left", "Left"], ["center", "Centre"], ["right", "Right"]], "center"),
      en("v2t-dv-ay", "Align up and down", "alignY", [["top", "Top"], ["middle", "Middle"], ["bottom", "Bottom (baseline on the edge)"]], "bottom"));
    var sl2 = function (id, lab, prop, lo, hi, step, def, fmt) {
      var r = slider(id, lab, lo, hi, step, prop in st ? st[prop] : def, fmt, function (v) { set(prop, v, true); }, function () { done(prop); });
      r.querySelector(".v2t-dv-row").append(reset(prop)); return r;
    };
    fs.append(sl2("v2t-dv-dx", "Offset across (% of the scene width)", "dx", -50, 50, 0.5, 0, function (v) { return v + " %"; }),
      sl2("v2t-dv-dy", "Offset up/down (% of the scene height)", "dy", -50, 50, 0.5, 0, function (v) { return v + " %"; }),
      sl2("v2t-dv-tr", "Letter spacing (em)", "tracking", -0.1, 0.5, 0.005, 0.005, function (v) { return (+v).toFixed(3); }),
      sl2("v2t-dv-sk", "Slant (degrees, + leans right)", "skew", -30, 30, 0.5, block().italic ? 11 : 0, function (v) { return v + "°"; }));
    body.append(fs);
  }
  // ---- v0.4.9 (t237u): select anything on the page (tap or click), move it (drag, arrow keys; cards in a strip are
  // reordered), replace a picture / video (upload or paste an address), edit text in place, and put text in front of or
  // behind the pictures. Everything goes to M.devEdits (undoable, saved, in the downloads); the depth titles use the
  // scene model (text area, title, layers). Hit-testing is geometric (the stage keeps pointer-events off), and a tap
  // never stops the page from scrolling: only a drag that starts on the selection outline is ours.
  var SEL = { on: false, cur: null, tap: null, last: null }, touched = [], idrag = null, editing = null, selLoop = 0, ovTap = null, ovTimer = 0;
  var TEXT_TAGS = /^(H[1-6]|P|LI|A|B|STRONG|EM|I|SPAN|FIGCAPTION|BUTTON|LABEL|SMALL|BLOCKQUOTE|DT|DD|TD|TH|CAPTION)$/;
  var PICK = "img,video,figure,[data-ds-card],[class*=card],[class*=tile],.ds-tw,h1,h2,h3,h4,h5,h6,p,li,a,b,strong,em,i,span,figcaption,button,label,small,blockquote,dt,dd,td,th,caption";
  function edits() { return M.devEdits || {}; }
  function inDev(el) { return !!(el && el.closest && el.closest(".v2t-dev,.v2t-dv-sel,.v2t-dv-tbox")); }
  function ownText(el) { for (var n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 3 && /\S/.test(n.nodeValue)) return true; return false; }
  function isCard(el) { return el.nodeName === "FIGURE" || el.hasAttribute("data-ds-card") || /(^|\s)[\w-]*(card|tile)(\s|$)/.test(el.className && el.className.baseVal == null ? el.className : ""); }
  function kindOf(el) {
    if (!el || el.nodeType !== 1 || el === document.body || inDev(el) || !document.body.contains(el)) return null;
    if (el.matches(".ds-tpos:not(.ds-fg) .ds-tw")) return "title";
    if (el.closest(".ds-tw,.ds-fg,script,style,noscript,template")) return null;
    if (/^(IMG|VIDEO)$/.test(el.nodeName)) return "media";
    if (isCard(el)) return "card";
    if (TEXT_TAGS.test(el.nodeName) && ownText(el)) return "text";
    return null;
  }
  function strip(el) {   // a card's strip (its parent) when it has 2+ cards
    var p = el.parentElement; if (!p || kindOf(el) !== "card") return null;
    return Array.prototype.filter.call(p.children, isCard).length >= 2 ? p : null;
  }
  // how visible an element is at (x, y): its opacity through its parents, 0 when hidden, clipped away or off the point
  function shownAt(el, x, y) {
    var r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return 0;
    if (x != null && !(x >= r.left && x <= r.right && y >= r.top && y <= r.bottom)) return 0;
    var cs = getComputedStyle(el); if (cs.visibility === "hidden") return 0;
    var o = 1;
    for (var n = el; n && n.nodeType === 1; n = n.parentElement) {
      var c = n === el ? cs : getComputedStyle(n);
      if (c.display === "none") return 0;
      o *= parseFloat(c.opacity); if (!(o >= 0.05)) return 0;
      if (n !== el && x != null && c.overflow !== "visible" && n !== document.body && n !== html) { var q = n.getBoundingClientRect(); if (!(x >= q.left && x <= q.right && y >= q.top && y <= q.bottom)) return 0; }
    }
    return o;
  }
  function candidates(x, y) {   // what is under the point, the smallest first
    var out = [];
    Array.prototype.forEach.call(document.body.querySelectorAll(PICK), function (el) {
      var k = kindOf(el); if (!k || !shownAt(el, x, y)) return;
      var r = el.getBoundingClientRect(); out.push({ el: el, k: k, a: r.width * r.height });
    });
    return out.sort(function (a, b) { return a.a - b.a; }).map(function (c) { return c.el; });
  }
  // ---- keys: a path that survives reloads (and reordering: data-v2t-oi keeps a child's original index)
  function oi(n) { var a = n.getAttribute("data-v2t-oi"); if (a != null) return +a; var i = 0; for (var s = n.previousElementSibling; s; s = s.previousElementSibling) i++; return i; }
  function pathOf(rootEl, el) { var p = []; for (var n = el; n && n !== rootEl; n = n.parentElement) p.unshift(oi(n)); return p.join("."); }
  function keyOf(el) {
    var sc = el.closest("[data-block]"), id = sc ? sc.getAttribute("data-block").replace(/[^\w\-:.]/g, "_") : "page", art = el.closest(".ds-slide[data-k]");
    if (art && sc && sc.contains(art)) {
      var k = "s" + art.getAttribute("data-k") + ".";
      if (el.matches(".ds-plate")) return id + "|" + k + "plate";
      if (el.matches(".ds-cut")) return id + "|" + k + "cut";
      if (el.matches(".ds-lay")) return id + "|" + k + "lay" + Array.prototype.indexOf.call(art.querySelectorAll(".ds-lay"), el);
      if (el.matches(".ds-tw")) return id + "|" + k + "title";
      return id + "|" + k + pathOf(art, el);
    }
    return id + "|" + pathOf(sc || document.body, el);
  }
  function byKey(key) {
    var i = key.indexOf("|"), id = key.slice(0, i), rest = key.slice(i + 1), rootEl;
    if (id === "page") rootEl = document.body;
    else rootEl = Array.prototype.filter.call(document.querySelectorAll("[data-block]"), function (s) { return s.getAttribute("data-block").replace(/[^\w\-:.]/g, "_") === id; })[0];
    if (!rootEl) return null;
    var m = /^s(\d+)\.(.*)$/.exec(rest);
    if (m && id !== "page") {
      var art2 = rootEl.querySelector('.ds-slide[data-k="' + m[1] + '"]'); if (!art2) return null;
      if (m[2] === "plate") return art2.querySelector(".ds-plate");
      if (m[2] === "cut") return art2.querySelector(".ds-cut");
      if (m[2] === "title") return art2.querySelector(".ds-tpos:not(.ds-fg) .ds-tw");
      var lm = /^lay(\d+)$/.exec(m[2]); if (lm) return art2.querySelectorAll(".ds-lay")[+lm[1]] || null;
      rootEl = art2; rest = m[2];
    }
    if (!rest) return null;
    var n = rootEl, parts = rest.split(".");
    for (var j = 0; j < parts.length && n; j++) {
      var want = +parts[j], f = null;
      for (var c = n.firstElementChild; c; c = c.nextElementSibling) if (oi(c) === want) { f = c; break; }
      n = f;
    }
    return n && n !== rootEl ? n : null;
  }
  // ---- applying the edits (every element we touch remembers what it had, so undo / reset put it back exactly)
  function remember(el) { if (!el.__v2t) { el.__v2t = { props: {} }; touched.push(el); } return el.__v2t; }
  function setP(el, prop, v) { var o = remember(el); if (!(prop in o.props)) o.props[prop] = [el.style.getPropertyValue(prop), el.style.getPropertyPriority(prop)]; el.style.setProperty(prop, v); }
  function srcOf(s) { return /^up:/.test(s) ? UP[s.slice(3)] || "" : s; }
  function textOf(el) {   // the words with line breaks (not innerText: that would bring the CSS upper-casing)
    var s = "";
    (function walk(n) {
      for (var c = n.firstChild; c; c = c.nextSibling) {
        if (c.nodeType === 3) s += c.nodeValue;
        else if (c.nodeName === "BR") s += "\n";
        else if (c.nodeType === 1) { if (/^(DIV|P)$/.test(c.nodeName) && s && !/\n$/.test(s)) s += "\n"; walk(c); }
      }
    })(el);
    return s;
  }
  function putText(el, t) { el.textContent = ""; String(t).split("\n").forEach(function (line, i) { if (i) el.appendChild(document.createElement("br")); el.appendChild(document.createTextNode(line)); }); }
  function origText(el) { var o = el.__v2t, d; if (o && o.html != null) { d = document.createElement("div"); d.innerHTML = o.html; return textOf(d); } return textOf(el); }
  function restoreAll() {
    var reord = false;
    touched.slice().reverse().forEach(function (el) {
      var o = el.__v2t; if (!o) return;
      if (o.order) { Array.prototype.slice.call(el.children).sort(function (a, b) { return oi(a) - oi(b); }).forEach(function (c) { el.appendChild(c); }); reord = true; }
      if (o.html != null) el.innerHTML = o.html;
      if (o.src != null) { el.setAttribute("src", o.src); if (o.srcset != null) el.setAttribute("srcset", o.srcset); if (el.load) try { el.load(); } catch (e) { /* ignore */ } }
      Object.keys(o.props).forEach(function (p) { var v = o.props[p]; if (v[0]) el.style.setProperty(p, v[0], v[1]); else el.style.removeProperty(p); });
      if (!el.getAttribute("style")) el.removeAttribute("style");
      delete el.__v2t;
    });
    touched = [];
    return reord;
  }
  function stackCtx(n, cs) {
    return (cs.position !== "static" && cs.zIndex !== "auto") || parseFloat(cs.opacity) < 1 || cs.transform !== "none" || cs.filter !== "none" || cs.isolation === "isolate"
      || /transform|opacity|filter/.test(cs.willChange) || cs.mixBlendMode !== "normal" || /paint|layout|strict|content/.test(cs.contain || "") || cs.clipPath !== "none"
      || (cs.translate && cs.translate !== "none") || (cs.scale && cs.scale !== "none") || cs.position === "fixed" || cs.position === "sticky" || !!n.__sc
      || (cs.zIndex !== "auto" && /flex|grid/.test(getComputedStyle(n.parentElement || n).display));
  }
  function zOnly(n, cs) {   // a stacking context only because of its z-index: flattening it (z-index: auto) changes nothing else
    return cs.position !== "static" && cs.zIndex !== "auto" && !n.__sc && parseFloat(cs.opacity) >= 1 && cs.transform === "none" && cs.filter === "none" && cs.isolation !== "isolate"
      && !/transform|opacity|filter/.test(cs.willChange) && cs.mixBlendMode === "normal" && cs.position !== "fixed" && cs.position !== "sticky" && !/paint|layout|strict|content/.test(cs.contain || "") && cs.clipPath === "none";
  }
  function common(a, b) { for (var n = a; n; n = n.parentElement) if (n.contains(b)) return n; return document.body; }
  // text behind (-1) or in front of (1) the pictures: the text's own branch gets a z-index inside the stacking context it
  // shares with the picture (z-index-only contexts on the way are flattened, the shared parent isolated), so "behind"
  // really is behind the picture and nothing outside that parent moves
  function applyZ(el, z, ref) {
    if (ref && (ref === el || el.contains(ref) || ref.contains(el))) ref = null;
    var nca = ref ? common(el, ref) : (el.closest("[data-block]") || document.body), chain = [], root = el;
    for (var n = el; n && n !== nca; n = n.parentElement) chain.push(n);
    for (var i = 1; i < chain.length; i++) { var cs = getComputedStyle(chain[i]); if (zOnly(chain[i], cs)) setP(chain[i], "z-index", "auto"); else if (stackCtx(chain[i], cs)) root = chain[i]; }
    if (getComputedStyle(root).position === "static" && !/flex|grid/.test(getComputedStyle(root.parentElement || root).display)) setP(root, "position", "relative");
    setP(root, "z-index", z < 0 ? "-1" : "60");
    if (!stackCtx(nca, getComputedStyle(nca)) && nca !== document.body) setP(nca, "isolation", "isolate");
    remember(el).zRoot = root;
  }
  function applyEdits() {
    var reord = restoreAll(), E = edits(), m = mob(), keys = Object.keys(E);
    keys.forEach(function (key) {   // strips first (keys use the original indices, so the order of work doesn't matter)
      var e = E[key], el = e.order && byKey(key); if (!el) return;
      var kids = Array.prototype.slice.call(el.children); if (kids.length !== e.order.length) return;
      kids.forEach(function (c, i) { if (!c.hasAttribute("data-v2t-oi")) c.setAttribute("data-v2t-oi", i); });
      remember(el).order = true;
      e.order.forEach(function (o) { var c = kids.filter(function (x) { return oi(x) === o; })[0]; if (c) el.appendChild(c); });
      reord = true;
    });
    keys.forEach(function (key) {
      var e = E[key], el = byKey(key); if (!el) return;
      var xy = e[m ? "m" : "d"]; if (xy) setP(el, "translate", xy[0] + "px " + xy[1] + "px");
      if (e.src && /^(IMG|VIDEO)$/.test(el.nodeName)) {
        var s = srcOf(e.src), o = remember(el);
        if (s) { if (o.src == null) { o.src = el.getAttribute("src") || ""; o.srcset = el.getAttribute("srcset"); } el.removeAttribute("srcset"); el.setAttribute("src", s); if (el.nodeName === "VIDEO") try { el.load(); } catch (er) { /* ignore */ } }
      }
      if (typeof e.text === "string" && kindOf(el) === "text") { var o2 = remember(el); if (o2.html == null) o2.html = el.innerHTML; putText(el, e.text); }
    });
    keys.forEach(function (key) { var e = edits()[key], el = e.z && byKey(key); if (el) applyZ(el, e.z, e.zRef ? byKey(e.zRef) : null); });
    if (reord && root.V2TScenes && V2TScenes.refresh) V2TScenes.refresh();
  }
  // ---- naming an item for the panel and the toolbar
  function nameOf(el, k) {
    if (!el) return "";
    if (k === "title") { var a = el.closest(".ds-slide"); return "Scene " + (+a.getAttribute("data-k") + 1) + " title"; }
    var key = keyOf(el), m = /\|s(\d+)\.(plate|cut|lay\d+)$/.exec(key);
    if (m) return (m[2] === "plate" ? "Photo" : m[2] === "cut" ? "Cut-out (riders)" : "Image layer") + ", scene " + (+m[1] + 1);
    if (k === "media") return (el.nodeName === "VIDEO" ? "Video" : "Picture") + (el.getAttribute("alt") ? ": " + el.getAttribute("alt").slice(0, 40) : "");
    var t = textOf(el).replace(/\s+/g, " ").trim();
    return (k === "card" ? "Card" : "Text") + (t ? ": \u201c" + t.slice(0, 34) + (t.length > 34 ? "\u2026" : "") + "\u201d" : "");
  }
  function mediaIn(el) { return /^(IMG|VIDEO)$/.test(el.nodeName) ? el : el.querySelector("img,video"); }
  function editable(c) { return !!c && (c.k === "title" || (c.k === "text" && !Array.prototype.some.call(c.el.children, function (x) { return x.nodeName !== "BR"; }))); }
  function decorative(el) { var a = el.parentElement && el.parentElement.closest('[aria-hidden="true"]'); return !!a; }
  // the pictures a text overlaps now (visible ones), the biggest overlap first
  function overlapping(el) {
    var r = el.getBoundingClientRect(), sc = el.closest("[data-block]") || document.body, out = [];
    Array.prototype.forEach.call(sc.querySelectorAll("img,video"), function (im) {
      if (el.contains(im) || decorative(im) || !shownAt(im)) return;
      var q = im.getBoundingClientRect(), w = Math.min(r.right, q.right) - Math.max(r.left, q.left), h = Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top);
      if (w > 1 && h > 1) out.push({ el: im, a: w * h });
    });
    return out.sort(function (a, b) { return b.a - a.a; }).map(function (x) { return x.el; });
  }
  // ---- selection
  function selectEl(el, quiet) {
    if (editing) endEdit(true);
    var k = el && kindOf(el);
    SEL.cur = k ? { el: el, k: k, key: keyOf(el) } : null;
    drawSel(); if (!quiet) panel();
    if (SEL.cur && !quiet) say("Selected: " + nameOf(el, k) + "." + (mob() ? " Drag the outline to move it; double-tap text to edit." : " Drag to move, arrow keys nudge (Shift = 10 px), double-click text to edit."));
  }
  function setSelect(on) {
    SEL.on = !!on; html.classList.toggle("v2t-dv-selecting", SEL.on);
    if (!SEL.on) selectEl(null, true);
    if (ui) {
      var b = ui.querySelector("[data-dv=select]"); if (b) b.setAttribute("aria-pressed", SEL.on ? "true" : "false");
      if (SEL.on && mob()) { ui.classList.add("is-min"); var mn = ui.querySelector("[data-dv=min]"); if (mn) mn.setAttribute("aria-expanded", "false"); }
    }
    boxUi(); panel(); markSel();
    say(SEL.on ? "Select items: tap or click anything on the page. Tap the same place again for what's underneath." : "");
  }
  function onSelDown(e) {
    if (!ui || !SEL.on || inDev(e.target) || (editing && editing.el.contains(e.target))) return;
    if (e.button !== 0 && e.pointerType === "mouse") return;
    SEL.tap = { x: e.clientX, y: e.clientY, t: Date.now() };
  }
  function onSelUp(e) {
    var t = SEL.tap; SEL.tap = null;
    if (!t || !SEL.on || !ui) return;
    if (Math.abs(e.clientX - t.x) + Math.abs(e.clientY - t.y) > 10 || Date.now() - t.t > 900) return;   // that was a scroll or a long press
    if (editing) { endEdit(true); return; }
    var list = candidates(e.clientX, e.clientY);
    if (!list.length) { selectEl(null); say("Nothing to select there."); return; }
    var near = SEL.last && Math.abs(SEL.last.x - e.clientX) + Math.abs(SEL.last.y - e.clientY) < 14 && Date.now() - SEL.last.t < 5000, i = 0;
    if (near && SEL.cur) { var j = list.indexOf(SEL.cur.el); if (j >= 0) i = (j + 1) % list.length; }
    SEL.last = { x: e.clientX, y: e.clientY, t: Date.now() };
    selectEl(list[i]);
  }
  function under() {   // the next item under the selection's centre
    var c = SEL.cur; if (!c) return;
    var r = c.el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, list = candidates(x, y);
    if (list.length < 2) { say("Nothing else is under it."); return; }
    var j = list.indexOf(c.el); selectEl(list[(j + 1) % list.length]);
  }
  function scaleOf(el) { var p = el.parentElement || el, r = p.getBoundingClientRect(); return (p.offsetWidth ? r.width / p.offsetWidth : 1) || 1; }
  // the outline with handles and the item toolbar (fixed, over the page; follows the item each frame, read-only)
  function tb(label, aria, fn, dis, k) { return h("button", { type: "button", "data-dv-t": k, "aria-label": aria, title: aria, disabled: !!dis, on: { click: function (e) { e.stopPropagation(); fn(); } } }, [label]); }
  function drawSel() {
    var o = document.querySelector(".v2t-dv-sel"), c = SEL.cur;
    if (!ui || !c) { if (o) o.remove(); if (selLoop) { (root.cancelAnimationFrame || clearTimeout)(selLoop); selLoop = 0; } return; }
    if (!o) {
      o = h("div", { class: "v2t-dv-sel", role: "group", "aria-label": "Selected item" }, ["nw", "ne", "sw", "se"].map(function (q) { return h("i", { class: "v2t-dv-h v2t-dv-" + q, "aria-hidden": "true" }); }));
      o.addEventListener("pointerdown", ovDown); o.addEventListener("pointermove", ovMove); o.addEventListener("pointerup", ovUp); o.addEventListener("pointercancel", ovCancel);
      o.addEventListener("dblclick", function (e) { e.preventDefault(); });
      document.body.appendChild(o);
    }
    var old = o.querySelector(".v2t-dv-tools"); if (old) old.remove();
    var st = strip(c.el), txt = c.k === "text" || c.k === "title", med = mediaIn(c.el);
    var tools = h("div", { class: "v2t-dv-tools", role: "toolbar", "aria-label": "Item tools" }, [
      h("b", { class: "v2t-dv-tname" }, [nameOf(c.el, c.k)]),
      editable(c) ? tb("Edit", "Edit the text (Enter saves, Shift+Enter new line, Esc cancels)", startEdit, false, "edit") : null,
      med && c.k !== "title" ? tb("Replace", "Replace the picture or video", function () { replaceAsk(); }, false, "replace") : null,
      st ? tb("\u25c0", "Move the card earlier in the strip", function () { reorderBy(-1); }, false, "earlier") : null,
      st ? tb("\u25b6", "Move the card later in the strip", function () { reorderBy(1); }, false, "later") : null,
      txt ? tb("\u2912", "Bring to front", function () { zDo("front"); }, false, "front") : null,
      txt ? tb("\u25b2", "Bring forward", function () { zDo("forward"); }, false, "forward") : null,
      txt ? tb("\u25bc", "Send backward", function () { zDo("backward"); }, false, "backward") : null,
      txt ? tb("\u2913", "Send to back", function () { zDo("back"); }, false, "back") : null,
      tb("\u21ba", "Reset position", resetPos, false, "reset"),
      tb("\u21e3", "Select what's underneath", under, false, "under"),
      tb("\u22ef", "More (the panel)", function () { ui.classList.remove("is-min"); var f = ui.querySelector("[data-dv=item]"); if (f && f.scrollIntoView) f.scrollIntoView({ block: "nearest" }); }, false, "more"),
      tb("\u2715", "Deselect", function () { selectEl(null); }, false, "close")]);
    tools.addEventListener("pointerdown", function (e) { e.stopPropagation(); });
    o.appendChild(tools);
    o.setAttribute("data-kind", c.k); o.setAttribute("data-key", c.key);
    selPlace();
    if (!selLoop) selLoop = (root.requestAnimationFrame || setTimeout)(selTick);
  }
  function selPlace() {
    var o = document.querySelector(".v2t-dv-sel"), c = SEL.cur; if (!o || !c) return;
    if (!document.body.contains(c.el)) { var n = byKey(c.key); if (n) c.el = n; else { selectEl(null); return; } }
    var r = c.el.getBoundingClientRect();
    o.style.left = r.left + "px"; o.style.top = r.top + "px"; o.style.width = Math.max(8, r.width) + "px"; o.style.height = Math.max(8, r.height) + "px";
    o.classList.toggle("v2t-dv-off", !shownAt(c.el) && !(idrag && idrag.moved));
    var t = o.querySelector(".v2t-dv-tools"); if (!t) return;
    var W = root.innerWidth || 1024, Hh = root.innerHeight || 800, tw = t.offsetWidth, lx = 0;
    if (r.left + tw > W - 6) lx = W - 6 - tw - r.left;
    if (r.left + lx < 6) lx = 6 - r.left;
    t.style.left = lx + "px";
    // above the item, else below, else inside its top edge: the first spot on screen and clear of the panel
    var pr = ui && ui.getBoundingClientRect(), spots = ["above", "below", "inside"], best = null;
    for (var i = 0; i < spots.length; i++) {
      t.classList.toggle("is-below", spots[i] === "below"); t.style.top = spots[i] === "inside" ? "6px" : ""; t.style.bottom = spots[i] === "inside" ? "auto" : "";
      var q = t.getBoundingClientRect(), onScreen = q.top >= 4 && q.bottom <= Hh - 4, clear = !pr || q.right < pr.left || q.left > pr.right || q.bottom < pr.top || q.top > pr.bottom;
      if (onScreen && clear) { best = null; break; }
      if (!best && onScreen) best = spots[i];
    }
    if (best && i === spots.length) { t.classList.toggle("is-below", best === "below"); t.style.top = best === "inside" ? "6px" : ""; t.style.bottom = best === "inside" ? "auto" : ""; }
  }
  function selTick() { selLoop = 0; if (!ui || !SEL.cur) return; selPlace(); selLoop = (root.requestAnimationFrame || setTimeout)(selTick); }
  // dragging the outline moves the item; a tap on it picks what's underneath, a double tap edits the text
  function ovDown(e) {
    if (editing || (e.pointerType === "mouse" && e.button !== 0) || e.target.closest(".v2t-dv-tools")) return;
    var c = SEL.cur; if (!c) return;
    var tpos = c.k === "title" ? c.el.closest(".ds-tpos") : null, a = tpos && tpos.closest(".ds-slide");
    idrag = { x: e.clientX, y: e.clientY, t: Date.now(), moved: false, c: c, s: c.k === "title" ? (a.getBoundingClientRect().width / (a.clientWidth || 1) || 1) : scaleOf(c.el),
      base: offsetOf(M, c.key, mob()), tpos: tpos, st: strip(c.el) };
    e.currentTarget.setPointerCapture && e.currentTarget.setPointerCapture(e.pointerId);
    e.preventDefault();
  }
  function ovMove(e) {
    var d = idrag; if (!d) return;
    var dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.moved && Math.abs(dx) + Math.abs(dy) < 6) return;
    d.moved = true; d.dx = dx / d.s; d.dy = dy / d.s;
    if (d.tpos) d.tpos.style.setProperty("translate", d.dx + "px " + d.dy + "px");
    else if (d.st) d.c.el.style.setProperty("translate", d.dx + "px " + (d.base[1]) + "px");
    else d.c.el.style.setProperty("translate", Math.round((d.base[0] + d.dx) * 10) / 10 + "px " + Math.round((d.base[1] + d.dy) * 10) / 10 + "px");
    d.c.el.classList.add("v2t-dv-dragging");
  }
  function ovCancel() { if (!idrag) return; var d = idrag; idrag = null; if (d.tpos) d.tpos.style.removeProperty("translate"); d.c.el.classList.remove("v2t-dv-dragging"); applyEdits(); }
  function ovUp(e) {
    var d = idrag; idrag = null; if (!d) return;
    d.c.el.classList.remove("v2t-dv-dragging");
    if (!d.moved) {   // a tap: double = edit, single = what's underneath (after a short wait, so a double tap can win)
      var now = Date.now();
      if (ovTap && now - ovTap.t < 360 && Math.abs(ovTap.x - e.clientX) + Math.abs(ovTap.y - e.clientY) < 20) { clearTimeout(ovTimer); ovTap = null; if (editable(SEL.cur)) startEdit(); return; }
      ovTap = { t: now, x: e.clientX, y: e.clientY };
      var x = e.clientX, y = e.clientY;
      clearTimeout(ovTimer);
      ovTimer = setTimeout(function () {
        ovTap = null; if (!SEL.cur || editing) return;
        var list = candidates(x, y), j = list.indexOf(SEL.cur.el);
        if (list.length > 1) selectEl(list[(j + 1) % list.length]);
      }, 380);
      return;
    }
    if (d.tpos) { d.tpos.style.removeProperty("translate"); moveTitleBy(d.c, d.dx, d.dy); return; }
    if (d.st) { dropInStrip(d.c, d.st); return; }
    var nx = Math.round((d.base[0] + d.dx) * 10) / 10, ny = Math.round((d.base[1] + d.dy) * 10) / 10;
    if (!change(function () { return setOffset(M, d.c.key, mob(), nx, ny); }, "Moved " + nameOf(d.c.el, d.c.k) + (mob() ? " (phones)." : " (desktop)."))) applyEdits();
    else { applyEdits(); panel(); }
  }
  // the depth title moves with its text area (or its position sliders when it has none): the user's placement model
  function moveTitleBy(c, dx, dy) {
    var a = c.el.closest(".ds-slide"), k = +a.getAttribute("data-k"), sl = block().slides[k], m = mob(), bx = sl[boxKey()], g = geom(a);
    var ok = change(function () {
      var s = block().slides[k];
      if (bx && g) {
        var p0 = g.to(bx.l, bx.t), p1 = g.to(bx.r, bx.b), f0 = g.from(p0[0] + dx, p0[1] + dy), f1 = g.from(p1[0] + dx, p1[1] + dy);
        var w = bx.r - bx.l, hh = bx.b - bx.t, l = Math.max(0, Math.min(1 - w, f0[0])), t = Math.max(0, Math.min(1 - hh, f0[1]));
        return setBox(s, m, { l: l, r: l + (f1[0] - f0[0]), t: t, b: t + (f1[1] - f0[1]) });
      }
      var r = a.getBoundingClientRect(), sx = r.width / (a.clientWidth || 1) || 1;
      s.titleX = Math.round(num(num(s.titleX, 10, 90, 50) + dx * sx / r.width * 100, 10, 90, 50) * 2) / 2;
      if (m) s.titleYMobile = Math.round(num(num(s.titleYMobile, 10, 90, num(s.titleY, 10, 90, 40) * 0.78) + dy * sx / r.height * 100, 10, 90, 40) * 2) / 2;
      else s.titleY = Math.round(num(num(s.titleY, 10, 90, 40) + dy * sx / r.height * 100, 10, 90, 40) * 2) / 2;
    }, "Moved the scene " + (k + 1) + " title" + (bx ? " (its text area" + (m ? ", phones)." : ", desktop).") : "."));
    if (ok) { if (bx) liveSlide(k); else rebuild(); panel(); }
  }
  function cardsOf(st) { return Array.prototype.filter.call(st.children, isCard); }
  function reorderTo(c, st, to) {
    var kids = Array.prototype.slice.call(st.children), n = kids.length, from = kids.indexOf(c.el), sk = keyOf(st);
    var cur = (edits()[sk] || {}).order, order = moveInOrder(cur && cur.length === n ? cur : kids.map(oi), n, from, to);
    if (!order) { applyEdits(); return false; }
    var ok = change(function () { return setOrder(M, sk, order); }, "Moved the card to place " + (to + 1) + " of " + n + ".");
    applyEdits(); if (ok) { drawSel(); panel(); }
    return ok;
  }
  function reorderBy(d) {
    var c = SEL.cur, st = c && strip(c.el); if (!st) return;
    var kids = Array.prototype.slice.call(st.children), i = kids.indexOf(c.el), j = i + d;
    while (j >= 0 && j < kids.length && !isCard(kids[j])) j += d;
    if (j < 0 || j >= kids.length) { say(d < 0 ? "It is already the first card." : "It is already the last card."); return; }
    reorderTo(c, st, j);
  }
  function dropInStrip(c, st) {   // where the dragged card's centre is among the others
    var r = c.el.getBoundingClientRect(), cards = cardsOf(st), kids = Array.prototype.slice.call(st.children);
    var rs = cards.map(function (x) { return x.getBoundingClientRect(); }), horiz = rs.length > 1 && Math.abs(rs[1].left - rs[0].left) >= Math.abs(rs[1].top - rs[0].top);
    var mid = horiz ? r.left + r.width / 2 : r.top + r.height / 2, before = 0;
    cards.forEach(function (x, i) { if (x !== c.el) { var q = rs[i]; if ((horiz ? q.left + q.width / 2 : q.top + q.height / 2) < mid) before++; } });
    var target = cards.filter(function (x) { return x !== c.el; })[before - 1], to = before === 0 ? kids.indexOf(cards.filter(function (x) { return x !== c.el; })[0]) : kids.indexOf(target);
    var from = kids.indexOf(c.el); if (before > 0 && to < from) to += 1; if (before === 0 && to > from) to -= 1;
    reorderTo(c, st, Math.max(0, Math.min(kids.length - 1, to)));
  }
  function nudge(dx, dy) {
    var c = SEL.cur; if (!c) return;
    if (c.k === "title") { var a = c.el.closest(".ds-slide"), s = a.getBoundingClientRect().width / (a.clientWidth || 1) || 1; moveTitleBy(c, dx / s, dy / s); return; }
    if (strip(c.el) && dx && !dy) { reorderBy(dx > 0 ? 1 : -1); return; }
    var b = offsetOf(M, c.key, mob());
    if (change(function () { return setOffset(M, c.key, mob(), b[0] + dx, b[1] + dy); }, "Nudged " + nameOf(c.el, c.k) + " to " + (b[0] + dx) + ", " + (b[1] + dy) + " px.")) { applyEdits(); panel(); }
  }
  function resetPos() {
    var c = SEL.cur; if (!c) return;
    if (c.k === "title") {
      var a = c.el.closest(".ds-slide"), k = +a.getAttribute("data-k"), ob = (JSON.parse(ORIG).pages[D.page].blocks.filter(function (x) { return x.id === block().id; })[0] || {}).slides || [], os = ob[k] || {};
      if (change(function () { var s = block().slides[k]; ["titleBox", "titleBoxMobile", "titleX", "titleY", "titleYMobile"].forEach(function (f) { if (os[f] != null) s[f] = clone(os[f]); else delete s[f]; }); }, "Scene " + (k + 1) + " title back to its exported place.")) { rebuild(); panel(); }
      else say("The title is at its exported place.");
      return;
    }
    var st = strip(c.el);
    var ok = change(function () { var r1 = resetOffset(M, c.key), r2 = st ? putEdit(M, keyOf(st), function (e) { if (!e.order) return false; delete e.order; }) : false; return r1 || r2; }, "Back to its place: " + nameOf(c.el, c.k) + ".");
    applyEdits(); if (ok) panel(); else say("It is already in its place.");
  }
  function resetItem() {
    var c = SEL.cur; if (!c) return;
    if (change(function () { var E = M.devEdits; if (!E || !E[c.key]) return false; delete E[c.key]; if (!Object.keys(E).length) delete M.devEdits; }, "Reset " + nameOf(c.el, c.k) + ".")) { applyEdits(); panel(); }
    else say("This item has no page edits.");
  }
  function resetAllEdits() {
    if (!M.devEdits) { say("There are no page edits."); return; }
    if (!confirm("Reset every page edit (moves, replaced pictures, edited text, front / behind)? Undo brings them back.")) return;
    if (change(function () { delete M.devEdits; }, "Reset all page edits.")) { applyEdits(); panel(); }
  }
  // ---- front / behind
  function zInfo(c) {
    if (!c) return "";
    if (c.k === "title") {
      var a = c.el.closest(".ds-slide"), sl = block().slides[+a.getAttribute("data-k")], L = layersOf(sl), i = L.map(function (x) { return x.kind; }).indexOf("title");
      var nm = function (x) { return x.kind === "plate" ? "the photo" : x.kind === "cutout" ? "the cut-out (riders)" : "image layer " + (x.name || ""); };
      var behind = L.slice(0, i).map(nm), front = L.slice(i + 1).map(nm);
      return "Layer " + (i + 1) + " of " + L.length + " (back to front). In front of: " + (behind.join(", ") || "nothing") + ". Behind: " + (front.join(", ") || "nothing") + ".";
    }
    var e = edits()[c.key] || {}, ov = overlapping(c.el), names = ov.slice(0, 3).map(function (x) { return nameOf(x, "media"); });
    var zr = c.el.__v2t && c.el.__v2t.zRoot, grp = zr && zr !== c.el && zr.contains(c.el) ? " It moves with the block it belongs to (" + nameOf(zr, "text").replace(/^Text: /, "") + "), which the page animates as one piece." : "";
    if (e.z === -1) return "Behind the pictures" + (names.length ? " (" + names.join("; ") + ")" : "") + "." + grp;
    if (e.z === 1) return "In front of the pictures" + (names.length ? " (" + names.join("; ") + ")" : "") + "." + grp;
    return "Page order" + (names.length ? ": in front of " + names.join("; ") : ": it overlaps no picture right now") + ".";
  }
  function zDo(how) {
    var c = SEL.cur; if (!c || (c.k !== "text" && c.k !== "title")) return;
    if (c.k === "title") {
      var a = c.el.closest(".ds-slide"), k = +a.getAttribute("data-k"), adv = block().allowFront === true, j;
      if (change(function () { j = stepTitle(block().slides[k], how, adv); return j >= 0; }, "Scene " + (k + 1) + " title: " + how + ".")) { rebuild(); panel(); say(zInfo(SEL.cur)); }
      else say((how === "front" || how === "forward") && !adv ? "The title stays behind the cut-out (riders). Advanced in the scene's title section allows letters in front." : "It can't go further " + (how === "front" || how === "forward" ? "forward." : "back."));
      return;
    }
    var e = edits()[c.key] || {}, z = zStep(e.z, how), ov = overlapping(c.el), ref = ov[0] ? keyOf(ov[0]) : e.zRef;
    if (z === (e.z || 0)) { say(z === 1 ? "It is already in front." : z === -1 ? "It is already behind." : "No change."); return; }
    if (change(function () { return setZ(M, c.key, z, z ? ref : null); }, (z === -1 ? "Behind the pictures: " : z === 1 ? "In front of the pictures: " : "Page order again: ") + nameOf(c.el, c.k) + ".")) { applyEdits(); panel(); say(zInfo(SEL.cur)); }
  }
  // ---- replace a picture / video
  var fileIn = null;
  function replaceAsk() {
    var c = SEL.cur, med = c && mediaIn(c.el); if (!med) return;
    if (!fileIn) { fileIn = h("input", { type: "file", hidden: true, "data-dv": "replfile", on: { change: function () { var f = fileIn.files[0]; fileIn.value = ""; replaceFile(f); } } }); ui.appendChild(fileIn); }
    fileIn.setAttribute("accept", med.nodeName === "VIDEO" ? "video/mp4,video/webm" : "image/png,image/jpeg,image/webp,image/gif,image/avif");
    var p = ui.querySelector("[data-dv=item]");
    ui.classList.remove("is-min");
    if (p && p.scrollIntoView) p.scrollIntoView({ block: "nearest" });
    say("Replace: Upload a file… or Paste an address… (in the panel).");
  }
  function foldOnPhone() { if (ui && mob()) { ui.classList.add("is-min"); var mn = ui.querySelector("[data-dv=min]"); if (mn) mn.setAttribute("aria-expanded", "false"); } }
  function replaceFile(file) {
    var c = SEL.cur, med = c && mediaIn(c.el); if (!med || !file) return;
    var vid = med.nodeName === "VIDEO";
    if (!(vid ? /^video\/(mp4|webm)$/ : /^image\/(png|jpeg|webp|gif|avif)$/).test(file.type)) { say(vid ? "Choose an MP4 or WebM video." : "Choose a PNG, JPG, WebP, GIF or AVIF picture."); return; }
    var fr = new FileReader();
    fr.onload = function () {
      var url = String(fr.result), key = keyOf(med);
      var done = function (sha) {
        UP[sha] = url;
        if (change(function () { return setSrc(M, key, "up:" + sha); }, "Replaced " + nameOf(med, "media") + " with " + String(file.name).slice(0, 60) + ".")) { applyEdits(); panel(); foldOnPhone(); }
        else applyEdits();
      };
      if (root.crypto && crypto.subtle) crypto.subtle.digest("SHA-256", new TextEncoder().encode(url)).then(function (hb) { done(Array.prototype.map.call(new Uint8Array(hb), function (x) { return ("0" + x.toString(16)).slice(-2); }).join("")); });
      else { var r = ""; for (var i = 0; i < 64; i++) r += "0123456789abcdef"[Math.floor(Math.random() * 16)]; done(r); }
    };
    fr.readAsDataURL(file);
  }
  function replaceUrl() {
    var c = SEL.cur, med = c && mediaIn(c.el); if (!med) return;
    var u = prompt("Paste the address of the new " + (med.nodeName === "VIDEO" ? "video" : "picture") + " (an https address, a path like img/new.webp, or a data: URL):", "");
    if (u == null) return;
    if (!cleanSrc(u)) { say("That address can't be used: it must be an https or http address, be a path to a picture / video file, or be an image data URL."); return; }
    var key = keyOf(med);
    if (change(function () { return setSrc(M, key, u); }, "Replaced " + nameOf(med, "media") + " with the pasted address.")) { applyEdits(); panel(); foldOnPhone(); }
  }
  // ---- edit text in place
  function startEdit() {
    var c = SEL.cur; if (!c) return;
    if (!editable(c)) { say(c.k === "text" ? "This text holds a link or other parts: select the part you want to change." : "Only text can be edited."); return; }
    if (editing) endEdit(true);
    var el = c.k === "title" ? c.el.querySelector(".ds-tin") : c.el, k = c.k === "title" ? +c.el.closest(".ds-slide").getAttribute("data-k") : -1;
    var before = c.k === "title" ? block().slides[k].title : textOf(el);
    editing = { el: el, c: c, k: k, before: before, html0: el.innerHTML, ps: ["pointer-events", "user-select", "-webkit-user-select", "cursor"].map(function (p) { return [p, el.style.getPropertyValue(p)]; }) };
    if (c.k === "title") el.textContent = before;
    try { el.contentEditable = "plaintext-only"; } catch (e) { el.contentEditable = "true"; }
    if (el.contentEditable !== "plaintext-only") el.contentEditable = "true";
    el.style.setProperty("pointer-events", "auto"); el.style.setProperty("user-select", "text"); el.style.setProperty("-webkit-user-select", "text"); el.style.setProperty("cursor", "text");
    el.classList.add("v2t-dv-editing");
    var o = document.querySelector(".v2t-dv-sel"); if (o) o.classList.add("is-editing");
    el.addEventListener("keydown", onEditKey); el.addEventListener("blur", onEditBlur);
    el.focus();
    var r = document.createRange(); r.selectNodeContents(el); var s = getSelection(); s.removeAllRanges(); s.addRange(r);
    say("Editing: type, Enter saves, Shift+Enter starts a new line, Esc cancels.");
  }
  function onEditBlur() { setTimeout(function () { if (editing && document.activeElement !== editing.el) endEdit(true); }, 0); }
  function onEditKey(e) {
    e.stopPropagation();
    if (e.key === "Escape") { e.preventDefault(); endEdit(false); return; }
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (!e.shiftKey || editing.c.k === "title") { endEdit(true); return; }
    var s = getSelection(); if (!s.rangeCount) return;
    var r = s.getRangeAt(0), br = document.createElement("br"); r.deleteContents(); r.insertNode(br);
    if (!br.nextSibling || (br.nextSibling.nodeType === 3 && !br.nextSibling.nodeValue)) br.parentNode.insertBefore(document.createTextNode("\u200b"), br.nextSibling);
    r.setStartAfter(br); r.collapse(true); s.removeAllRanges(); s.addRange(r);
  }
  function endEdit(commit) {
    var ed = editing; if (!ed) return; editing = null;
    var el = ed.el; el.removeEventListener("keydown", onEditKey); el.removeEventListener("blur", onEditBlur);
    var txt = cleanText(textOf(el));
    el.removeAttribute("contenteditable"); el.classList.remove("v2t-dv-editing");
    ed.ps.forEach(function (p) { if (p[1]) el.style.setProperty(p[0], p[1]); else el.style.removeProperty(p[0]); });
    if (!el.getAttribute("style")) el.removeAttribute("style");
    if (!el.getAttribute("class")) el.removeAttribute("class");
    var o = document.querySelector(".v2t-dv-sel"); if (o) o.classList.remove("is-editing");
    el.innerHTML = ed.html0;   // the model decides what shows
    if (ed.c.k === "title") {
      var v = txt.replace(/\s+/g, " ").trim().slice(0, 40), k = ed.k;
      if (commit && v && v !== ed.before && change(function () { var s = block().slides[k]; s.title = v; s.front = cleanFront(v, s.front); if (!s.front.length) delete s.front; if (hlOf(s) < 0) delete s.hl; }, "Changed the scene " + (k + 1) + " title.")) { sel.letters = { anchor: null, list: [] }; rebuild(); panel(); }
      else if (!commit) say("Edit cancelled.");
      return;
    }
    if (!commit) { say("Edit cancelled."); return; }
    var orig = origText(el);
    if (change(function () { return setText(M, ed.c.key, txt, orig); }, "Changed the text.")) { applyEdits(); panel(); } else applyEdits();
  }
  // ---- the "Selected item" part of the panel
  function itemPanel(body) {
    var c = SEL.cur, fs = h("fieldset", { "data-dv": "item" }, [h("legend", {}, ["Selected item"])]);
    if (!c) {
      fs.append(h("p", { class: "v2t-dv-note" }, [(mob() ? "Tap" : "Click") + " anything on the page: a picture, a card, a title or any text. " + (mob() ? "Tap" : "Click") + " the same place again to pick what's underneath. The page still scrolls as usual."]));
      body.append(fs); return;
    }
    var e = edits()[c.key] || {}, m = mob(), st = strip(c.el), med = mediaIn(c.el), xy = offsetOf(M, c.key, m);
    fs.append(h("p", { class: "v2t-dv-lname" }, [nameOf(c.el, c.k)]));
    if (c.k === "title") fs.append(h("p", { class: "v2t-dv-note" }, ["Drag the outline or use the arrow keys: the title moves with its text area (font, size and placement controls below stay as they are)."]));
    else if (st) fs.append(h("p", { class: "v2t-dv-note" }, ["A card in a strip: drag it past its neighbour or use \u25c0 \u25b6 to reorder."]),
      h("div", { class: "v2t-dv-row" }, [h("button", { type: "button", "data-dv-i": "earlier", on: { click: function () { reorderBy(-1); } } }, ["\u25c0 Earlier"]), h("button", { type: "button", "data-dv-i": "later", on: { click: function () { reorderBy(1); } } }, ["Later \u25b6"])]));
    if (c.k !== "title") {
      var nb = function (id, lab, i) {
        var inp = h("input", { type: "number", id: id, step: 1, value: xy[i], on: { change: function () {
          var v = parseFloat(inp.value); if (!isFinite(v)) { panel(); return; }
          var n2 = xy.slice(); n2[i] = v;
          if (change(function () { return setOffset(M, c.key, m, n2[0], n2[1]); }, "Moved " + nameOf(c.el, c.k) + " to " + n2[0] + ", " + n2[1] + " px.")) { applyEdits(); panel(); }
        } } });
        return h("div", { class: "v2t-dv-f v2t-dv-num" }, [h("label", { for: id }, [lab]), inp]);
      };
      fs.append(h("p", { class: "v2t-dv-note" }, ["Offset (" + (m ? "phones" : "desktop") + ", px). Drag the outline or use the arrow keys (Shift = 10 px)."]),
        h("div", { class: "v2t-dv-grid" }, [nb("v2t-dv-ix", "Across", 0), nb("v2t-dv-iy", "Down", 1)]));
    }
    fs.append(h("div", { class: "v2t-dv-row" }, [h("button", { type: "button", "data-dv-i": "reset", on: { click: resetPos } }, ["Reset position"]), h("button", { type: "button", "data-dv-i": "under", on: { click: under } }, ["Select underneath"])]));
    if (med && c.k !== "title") {
      var me = edits()[keyOf(med)] || {};
      fs.append(h("p", { class: "v2t-dv-note" }, ["Replace the " + (med.nodeName === "VIDEO" ? "video" : "picture") + (me.src ? " (replaced now)" : "") + ":"]),
        h("div", { class: "v2t-dv-row" }, [
          h("button", { type: "button", "data-dv-i": "upload", on: { click: function () { replaceAsk(); fileIn.click(); } } }, ["Upload a file\u2026"]),
          h("button", { type: "button", "data-dv-i": "url", on: { click: replaceUrl } }, ["Paste an address\u2026"])]));
    }
    if (c.k === "text" || c.k === "title") {
      fs.append(h("div", { class: "v2t-dv-row" }, [h("button", { type: "button", "data-dv-i": "edit", disabled: !editable(c), on: { click: startEdit } }, ["Edit text"])]),
        h("p", { class: "v2t-dv-note" }, [editable(c) ? "Or double-" + (mob() ? "tap" : "click") + " it. Enter saves, Shift+Enter starts a new line, Esc cancels." : "This text holds a link or other parts: select the part you want to change."]));
      var zr = h("div", { class: "v2t-dv-row", role: "group", "aria-label": "Front or behind the pictures" }, [
        h("button", { type: "button", "data-dv-i": "front", on: { click: function () { zDo("front"); } } }, ["Bring to front"]),
        h("button", { type: "button", "data-dv-i": "forward", on: { click: function () { zDo("forward"); } } }, ["Forward"]),
        h("button", { type: "button", "data-dv-i": "backward", on: { click: function () { zDo("backward"); } } }, ["Backward"]),
        h("button", { type: "button", "data-dv-i": "back", on: { click: function () { zDo("back"); } } }, ["Send to back"])]);
      fs.append(h("p", { class: "v2t-dv-note" }, ["Front or behind the pictures:"]), zr, h("p", { class: "v2t-dv-note", "data-dv-i": "zinfo" }, [zInfo(c)]));
    }
    fs.append(h("div", { class: "v2t-dv-row" }, [
      h("button", { type: "button", "data-dv-i": "resetitem", disabled: !e || !Object.keys(e).length, on: { click: resetItem } }, ["Reset this item"]),
      h("button", { type: "button", "data-dv-i": "resetall", disabled: !M.devEdits, on: { click: resetAllEdits } }, ["Reset all page edits"])]));
    body.append(fs);
  }
  // ---- open a template.json downloaded from dev mode (with its page edits and uploads)
  function importJson(file) {
    if (!file) return;
    file.text().then(function (s) {
      var t; try { t = JSON.parse(s); } catch (e) { say("That file is not a template.json."); return; }
      var pg = t && Array.isArray(t.pages) && t.pages[D.page];
      if (!pg || !t.assets || typeof t.assets !== "object" || !(pg.blocks || []).some(function (b) { return b && b.type === "depth-stage" && !b.hidden && Array.isArray(b.slides) && b.slides.length; })) { say("That template.json doesn't fit this page (no depth-title stage)."); return; }
      var ups = t.devUploads || {}; delete t.devUploads;
      if (t.devEdits) { var ce = cleanEdits(t.devEdits); if (Object.keys(ce).length) t.devEdits = ce; else delete t.devEdits; }
      var before = JSON.stringify(M);
      Object.keys(ups).forEach(function (k) { if (/^[a-f0-9]{64}$/.test(k) && typeof ups[k] === "string" && /^data:(image|video)\/[\w+.-]+;base64,/.test(ups[k])) UP[k] = ups[k]; });
      M = t; H.commit(before); selectEl(null, true); apply(JSON.stringify(M)); dirty(true);
      say("Opened " + String(file.name).slice(0, 60) + (M.devEdits ? " with " + Object.keys(M.devEdits).length + " page edit(s)." : ".") + " Save in this browser keeps it.");
    });
  }
  function open() {
    if (ui) return;
    html.classList.add("v2t-dev-on");
    try { sessionStorage.setItem("v2t-dev", "1"); } catch (e) { /* ignore */ }
    ui = h("aside", { class: "v2t-dev", "aria-label": "Dev mode" }, [
      h("div", { class: "v2t-dv-head" }, [h("b", {}, ["Dev mode"]),
        h("span", { class: "v2t-dv-row" }, [
          h("button", { type: "button", "data-dv": "select", "aria-pressed": "false", title: "Select items on the page: move, replace, edit text, front / behind", on: { click: function () { setSelect(!SEL.on); } } }, ["Select"]),
          h("button", { type: "button", "data-dv": "undo", title: "Undo (Ctrl/Cmd+Z)", on: { click: undo } }, ["Undo"]),
          h("button", { type: "button", "data-dv": "redo", title: "Redo (Ctrl/Cmd+Shift+Z)", on: { click: redo } }, ["Redo"]),
          h("button", { type: "button", "data-dv": "save", title: "Save in this browser", on: { click: save } }, ["Saved"]),
          h("button", { type: "button", "data-dv": "min", "aria-expanded": "true", title: "Fold the panel", on: { click: function (e) { var f = ui.classList.toggle("is-min"); e.currentTarget.setAttribute("aria-expanded", f ? "false" : "true"); } } }, ["–"]),
          h("button", { type: "button", "aria-label": "Close dev mode", title: "Close (Shift+D opens it again)", on: { click: close } }, ["✕"])])]),
      h("p", { class: "v2t-dv-msg", "data-dv": "msg", role: "status", "aria-live": "polite" }, []),
      h("div", { class: "v2t-dv-body", "data-dv": "body" }, [])]);
    document.body.appendChild(ui);
    var when = loadSaved();
    if (when) { apply(JSON.stringify(M)); say("Loaded your changes saved in this browser (" + new Date(when).toLocaleString() + "). Discard changes goes back to the export."); }
    else { panel(); markSel(); }
    dirty(false);
  }
  function close() {
    if (!ui) return;
    if (isDirty && !confirm("Close dev mode? Unsaved changes stay on this page until you reload.")) return;
    if (editing) endEdit(true);
    SEL.on = false; SEL.cur = null; html.classList.remove("v2t-dv-selecting");
    ui.remove(); ui = null; html.classList.remove("v2t-dev-on"); boxUi(); drawSel();
    try { sessionStorage.removeItem("v2t-dev"); } catch (e) { /* ignore */ }
    markSel();
  }
  document.addEventListener("keydown", function (e) {
    var ae = document.activeElement || {}, typing = (/INPUT|TEXTAREA|SELECT/.test(ae.tagName || "") && ae.type !== "range") || !!ae.isContentEditable;
    if (e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && (e.key === "D" || e.key === "d") && !typing) { if (ui) close(); else open(); return; }
    if (!ui || typing) return;
    if ((e.ctrlKey || e.metaKey) && (e.key === "z" || e.key === "Z")) { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
    else if ((e.ctrlKey || e.metaKey) && (e.key === "y" || e.key === "Y")) { e.preventDefault(); redo(); }
    else if (SEL.on && SEL.cur && !e.ctrlKey && !e.metaKey && !e.altKey && !(ae.closest && ae.closest(".v2t-dev,.v2t-dv-sel"))) {   // v0.4.9: nudge, edit, deselect
      var st = e.shiftKey ? 10 : 1, dd = { ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, -st], ArrowDown: [0, st] }[e.key];
      if (dd) { e.preventDefault(); nudge(dd[0], dd[1]); }
      else if (e.key === "Escape") { e.preventDefault(); selectEl(null); }
      else if (e.key === "Enter" && editable(SEL.cur)) { e.preventDefault(); startEdit(); }
    }
  });
  document.addEventListener("pointerdown", onDown);
  document.addEventListener("pointerdown", onSelDown, true);   // v0.4.9 select mode (never preventDefault: taps and scrolling stay native)
  document.addEventListener("pointerup", onSelUp, true);
  document.addEventListener("pointercancel", function () { SEL.tap = null; }, true);
  document.addEventListener("click", function (e) {   // in select mode a tap selects; links and buttons on the page don't fire
    if (ui && SEL.on && !inDev(e.target) && !(editing && editing.el.contains(e.target))) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  document.addEventListener("pointermove", onMove, { passive: true });
  document.addEventListener("pointerup", onUp);
  document.addEventListener("pointercancel", function () { drag = null; });
  root.addEventListener("beforeunload", function (e) { if (ui && isDirty) { e.preventDefault(); e.returnValue = ""; } });
  var want = /[?&]dev=1(&|$)/.test(location.search);
  try { want = want || sessionStorage.getItem("v2t-dev") === "1"; } catch (e) { /* ignore */ }
  function boot() {
    if (M.devEdits) { M.devEdits = cleanEdits(M.devEdits); if (!Object.keys(M.devEdits).length) delete M.devEdits; }
    if (M.devEdits) applyEdits();   // v0.4.9: a page downloaded from dev mode shows its edits (an export without edits: nothing happens)
    if (want) open();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
  root.V2TDev.ui = { open: open, close: close, undo: undo, redo: redo, save: save, model: function () { return M; }, history: H, exportJson: function () { return exportTemplate(M, UP); },
    select: setSelect, pick: function (el) { selectEl(el); }, selected: function () { return SEL.cur && { key: SEL.cur.key, kind: SEL.cur.k, el: SEL.cur.el }; }, keyOf: keyOf, byKey: byKey, candidates: candidates, zInfo: function () { return zInfo(SEL.cur); } };
})(typeof window !== "undefined" ? window : this);
