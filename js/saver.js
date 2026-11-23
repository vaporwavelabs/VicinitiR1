/* ===== RIDANZA lighter map: at speed, and battery saver =====
   Drawing the map is what costs battery and heat (with the GPS). Two ways the app draws less:
   AT SPEED        riding at 40 mph or more for a few seconds, the map drops what cannot be read at that speed: the
                   extra detail layers (js/detail.js), the rising 3D ground, and it is drawn a little less finely on
                   very sharp screens. Back under 25 mph for a few seconds (a town, a stop) it all returns. Roads, the
                   route, riders, hazards, signs and labels are never touched. Settings › LIGHTER MAP AT SPEED (on).
   BATTERY SAVER   a plain map: no 3D buildings, no hill shading or sky, no extra detail, drawn at normal sharpness.
                   On with the Settings switch (BATTERY SAVER), and by itself when the phone says its battery is at
                   20% or less and it is not charging (Android; iPhones do not tell web apps their battery), until it
                   is charging or back over 25%.
   Other modules ask Saver.lite / Saver.save when they decide what to draw. Nothing here runs in the demo. */
(function () {
  'use strict';
  const V = window.__V; if (!V || !V.S || window.Saver) return;
  const S = V.S, d = document;
  const toast = (t, ms) => { try { V.toast(t, ms); } catch (_) {} };
  const ls = (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } };
  const R = window.Saver = { lite: false, save: false, auto: false, charging: null, ON_MPS: 17.9, OFF_MPS: 11.2, ON_MS: 5000, OFF_MS: 8000 };
  const chk = (id, def) => { const el = d.getElementById(id), v = ls(id); return el ? el.checked : v == null ? def : v === '1'; };
  const liteOn = () => chk('st-lite', true), saveOn = () => chk('st-saver', false);
  try { if (navigator.getBattery) navigator.getBattery().then((b) => { R.charging = b.charging; b.addEventListener('chargingchange', () => { R.charging = b.charging; }); }).catch(() => {}); } catch (_) {}

  let fastT = 0, slowT = 0;
  function decide() {
    const now = Date.now(), fake = !!(S.demo || S.sim);
    // at speed (a fresh GPS speed only)
    const me = S.me, sp = me && now - (me.t || 0) < 5000 ? me.speed || 0 : 0;
    let lite = R.lite;
    if (!liteOn() || fake) { lite = false; fastT = slowT = 0; }
    else if (!lite) { if (sp >= R.ON_MPS) { fastT = fastT || now; if (now - fastT >= R.ON_MS) lite = true; } else fastT = 0; slowT = 0; }
    else { if (sp < R.OFF_MPS) { slowT = slowT || now; if (now - slowT >= R.OFF_MS) lite = false; } else slowT = 0; fastT = 0; }
    // battery saver: the switch, or a low battery that is not charging
    const b = S.battery;
    if (b != null && !isNaN(b) && !fake) { if (!R.auto && b <= 0.2 && R.charging !== true) R.auto = true; else if (R.auto && (b > 0.25 || R.charging === true)) R.auto = false; }
    else R.auto = false;
    const save = saveOn() || R.auto;
    const changed = lite !== R.lite || save !== R.save, wasSave = R.save, wasAuto = R.saidAuto;
    R.lite = lite; R.save = save;
    if (save && R.auto && !saveOn() && !wasAuto) { R.saidAuto = true; toast('🔋 Battery at ' + Math.round(b * 100) + '%. Battery saver is on: a plain map until you charge.', 5000); }
    if (!R.auto) R.saidAuto = false;
    if (changed) { d.body.classList.toggle('sv-lite', lite); d.body.classList.toggle('sv-save', save); nudge(); if (wasSave && !save) buildings(true); }
    paint();
  }
  // the modules that draw the extras look at Saver when they apply
  function nudge() { try { window.Detail && Detail.apply && Detail.apply(); } catch (_) {} try { window.Terrain && Terrain.apply && Terrain.apply(); } catch (_) {} }

  // how finely the map is drawn: the screen's own sharpness normally; 2 at speed; 1.5 in battery saver
  function ratio(m) {
    const dpr = window.devicePixelRatio || 1, want = R.save ? Math.min(dpr, 1.5) : R.lite ? Math.min(dpr, 2) : dpr;
    try { if (m.setPixelRatio && m.getPixelRatio && Math.abs(m.getPixelRatio() - want) > 0.01) { m.setPixelRatio(want); R.ratio = want; } } catch (_) {}
  }
  // battery saver: no 3D buildings (the flat outlines stay); put back when it ends, if the view shows them
  function buildings(back) {
    const m = S.map && S.map.map; if (!m || !m.getLayer || !m.getLayer('buildings-3d')) return;
    try {
      if (R.save) { if (m.getLayoutProperty('buildings-3d', 'visibility') !== 'none') m.setLayoutProperty('buildings-3d', 'visibility', 'none'); }
      else if (back) { const sat = !!(window.Layers && Layers.on && Layers.on.sat), v3 = !window.MapView || MapView.view === '3d'; if (!sat && v3 && (S.cam === 'chase' || S.cam === 'aerial' || !S.cam)) m.setLayoutProperty('buildings-3d', 'visibility', 'visible'); }
    } catch (_) {}
  }
  function paint() {
    const el = d.getElementById('st-saver-note'); if (!el) return;
    const t = R.save ? (R.auto && !saveOn() ? 'ON NOW: BATTERY LOW' : 'ON NOW') : '';
    if (el.textContent !== t) el.textContent = t;
  }
  R.tick = () => { if (d.visibilityState !== 'visible') return; decide(); const m = S.map && S.map.map; if (m) { ratio(m); if (R.save) buildings(); } };
  setInterval(R.tick, 1500);
  d.addEventListener('change', (e) => { const id = e.target && e.target.id; if (id === 'st-saver' || id === 'st-lite') { setTimeout(() => { R.tick(); if (id === 'st-saver') toast(saveOn() ? '🔋 Battery saver on: a plain map.' : 'Battery saver off.', 2200); }, 60); } });
})();
