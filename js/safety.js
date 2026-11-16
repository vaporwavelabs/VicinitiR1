/* Crash detection.
   While you ride, the phone's motion sensor is watched for a hard impact. An impact only counts when you were
   moving shortly before it and came to a stop right after it. Then a 30 second countdown runs with an alarm;
   unless you tap I'M OK, your group gets an SOS with your location (riding solo, your emergency card opens).
   A web app can only do this while it is open on screen. */
(function () {
  'use strict';
  const V = window.__V; if (!V) return;
  const S = V.S, $ = (q) => document.querySelector(q);
  const G = 9.80665;
  // tunable: impact size (in g), speed that counts as riding (m/s), and the stop that must follow
  const CFG = { g: 4, minSpeed: 6.7, lookback: 10000, settle: 10000, still: 1.5, stillFor: 6000, countdown: 30, mute: 60000 };
  const D = { on: false, armed: false, sensor: null, lastSample: 0, hist: [], impact: null, alarm: null, muteUntil: 0, state: 'off', peak: 0 };
  const get = (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } };
  const set = (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} };

  /* ---------- markup ---------- */
  const ov = document.createElement('div'); ov.id = 'cd-ov'; ov.hidden = true; ov.setAttribute('role', 'alertdialog'); ov.setAttribute('aria-label', 'Crash detected');
  ov.innerHTML = `<div class='cd-box'><small class='cd-k'>CRASH DETECTED?</small><b id='cd-n'>30</b><p id='cd-msg'>Sending SOS to your group</p>
<button type='button' id='cd-ok'>I’M OK</button><button type='button' id='cd-now'>SEND SOS NOW</button></div>`;
  document.body.appendChild(ov);
  const ask = document.createElement('div'); ask.id = 'cd-ask'; ask.hidden = true;
  ask.innerHTML = `<div class='cd-at'><b id='cd-aq'>Turn on crash detection?</b><small id='cd-as'>If your phone senses a crash, your group gets an SOS with your location unless you cancel within 30 seconds.</small></div>
<div class='cd-ab'><button type='button' id='cd-yes'>TURN ON</button><button type='button' id='cd-no'>NOT NOW</button></div>`;
  document.body.appendChild(ask);
  // the switch lives on the profile screen
  const pf = $('#pf-quick') || $('[data-screen=profile] .panel.form');   // with the always-visible switches (not the edit form)
  if (pf) {
    const row = document.createElement('div'); row.className = 'cd-row'; row.id = 'cd-row';
    row.innerHTML = `<div class='cd-rt'><b>CRASH DETECTION</b><small id='cd-note'></small></div><button type='button' id='cd-sw' role='switch' aria-checked='false' aria-label='Crash detection'><i></i></button>`;
    if (pf.id === 'pf-quick') pf.appendChild(row); else pf.insertBefore(row, $('#pf-err'));
  }

  /* ---------- state ---------- */
  const riding = () => !!S.tick && (S.solo || S.demo || (S.ride && S.ride.status === 'live'));
  const speedNow = () => { if (typeof X._speed === 'function') return X._speed(); const m = S.me; if (!m) return 0; return Date.now() - (m.t || 0) > 5000 ? 0 : (m.speed || 0); };   // no fresh fix = not moving
  const NOTE = {
    off: 'If your phone senses a crash while you ride, your group gets an SOS with your location unless you cancel within 30 seconds.',
    on: 'ON. Works while Viciniti is open on screen. Cancel a false alarm with I’M OK.',
    denied: 'Motion access was refused. Allow motion sensors (“Motion & Orientation” on iPhone) for this site in your browser settings, then switch this on again.',
    nosensor: 'This phone or browser gives no motion data, so crashes can’t be sensed here.',
    tap: 'Tap the switch once to re-arm (your phone asks again each time the app is opened).'
  };
  function paint() {
    const sw = $('#cd-sw'), on = D.on && (D.state === 'on' || D.state === 'tap');
    if (sw) { sw.setAttribute('aria-checked', D.on && D.state === 'on' ? 'true' : 'false'); sw.classList.toggle('warn', D.on && D.state !== 'on'); }
    const n = $('#cd-note'); if (n) n.textContent = NOTE[D.on ? D.state : 'off'] || NOTE.off;
    document.body.classList.toggle('cd-armed', !!on && D.state === 'on');
  }

  /* ---------- sensor ---------- */
  function onMotion(e) {
    let m = null; const a = e.acceleration, g = e.accelerationIncludingGravity;
    if (a && a.x != null) m = Math.hypot(a.x || 0, a.y || 0, a.z || 0) / G;
    else if (g && g.x != null) m = Math.abs(Math.hypot(g.x || 0, g.y || 0, g.z || 0) / G - 1);
    if (m == null || isNaN(m)) return;
    const now = Date.now(); D.lastSample = now; if (D.sensor !== true || D.state !== 'on') { D.sensor = true; if (D.on && D.state !== 'on') { D.state = 'on'; paint(); } }   // data is arriving, so it works, whatever the browser said
    if (m > D.peak) D.peak = m;
    if (m < CFG.g || D.impact || D.alarm || now < D.muteUntil || !riding() || S.sos) return;
    // only a hit while riding counts: a phone dropped at a standstill is ignored
    const top = D.hist.reduce((t, h) => (now - h[0] <= CFG.lookback ? Math.max(t, h[1]) : t), 0);
    if (top >= CFG.minSpeed) D.impact = { t: now, g: m, still0: 0 };
  }
  function listen() { if (D.armed) return; D.armed = true; window.addEventListener('devicemotion', onMotion); setTimeout(() => { if (D.on && D.sensor !== true && D.state === 'on') { D.sensor = false; D.state = 'nosensor'; paint(); } }, 4000); }
  function unlisten() { D.armed = false; window.removeEventListener('devicemotion', onMotion); D.impact = null; }
  // iPhones ask for motion access, and only from a tap; Android can have it blocked for the site (Permissions API)
  async function arm(fromTap) {
    const DM = window.DeviceMotionEvent;
    if (!DM) { D.state = 'nosensor'; paint(); return false; }
    if (typeof DM.requestPermission === 'function') {
      try { const r = await DM.requestPermission(); if (r !== 'granted') { D.state = 'denied'; listen(); paint(); return false; } }
      catch (_) { D.state = fromTap ? 'denied' : 'tap'; listen(); paint(); return false; }
    }
    // Android / Chrome: no prompt, but the site's motion permission can be blocked. Ask the Permissions API where it exists,
    // so a blocked sensor shows "refused" instead of ON (if data still arrives, onMotion flips it back to on)
    else if (navigator.permissions && navigator.permissions.query) {
      let st = null; try { st = await navigator.permissions.query({ name: 'accelerometer' }); } catch (_) {}
      if (st && !D.permWatch) { D.permWatch = true; st.onchange = () => { if (D.on) arm(false); }; }
      if (st && st.state === 'denied') { D.state = 'denied'; listen(); paint(); return false; }
    }
    D.state = D.sensor === false ? 'nosensor' : 'on'; listen(); paint(); return true;
  }
  async function enable(fromTap) { D.on = true; set('crashDetect', '1'); const ok = await arm(fromTap); paint(); return ok; }
  function disable() { D.on = false; set('crashDetect', '0'); D.state = 'off'; unlisten(); stopAlarm(); paint(); }

  /* ---------- the stop that must follow an impact ---------- */
  setInterval(() => {
    const now = Date.now(), sp = speedNow();
    D.hist.push([now, sp]); while (D.hist.length && now - D.hist[0][0] > 15000) D.hist.shift();
    const I = D.impact; if (!I || D.alarm) return;
    if (!riding()) { D.impact = null; return; }
    if (sp <= CFG.still) { I.still0 = I.still0 || now; if (now - I.still0 >= CFG.stillFor) { D.impact = null; alarm(I); } }
    else { I.still0 = 0; if (now - I.t > CFG.settle) D.impact = null; }   // still rolling well after the hit: a pothole, not a crash
  }, 400);

  /* ---------- alarm and countdown ---------- */
  let actx = null;
  function beep() {
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume();
      const t = actx.currentTime + 0.01;
      [[880, 0], [1320, 0.22]].forEach(([f, at]) => { const o = actx.createOscillator(), g = actx.createGain(); o.type = 'square'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t + at); g.gain.exponentialRampToValueAtTime(0.5, t + at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + at + 0.2); o.connect(g).connect(actx.destination); o.start(t + at); o.stop(t + at + 0.22); });
    } catch (_) {}
    try { navigator.vibrate && navigator.vibrate([350, 120, 350]); } catch (_) {}
  }
  // the crash warning, word for word. Both forms are kept on the phone in the rider's chosen voice (js/piper.js), so it is
  // said at once and with no signal.
  const crashLine = (solo) => 'Crash detected. ' + (solo ? 'Opening your emergency card' : 'Sending S O S') + ' in ' + CFG.countdown + ' seconds. Tap I am OK to cancel.';
  try { if (window.Piper && Piper.keep) Piper.keep([crashLine(false), crashLine(true)]); } catch (_) {}
  function alarm(I) {
    const solo = !!S.solo || !S.ride;
    D.alarm = { end: Date.now() + CFG.countdown * 1000, g: I.g, solo };
    $('#cd-msg').textContent = solo ? 'Opening your emergency card' : 'Sending SOS to your group';
    $('#cd-now').textContent = solo ? 'OPEN IT NOW' : 'SEND SOS NOW';
    $('#cd-n').textContent = CFG.countdown; ov.hidden = false; document.body.classList.add('cd-alarm');
    try { V.say(crashLine(solo), { prio: 3 }); } catch (_) {}   // an emergency: heard with MUTE or VOICE off (an SOS still cuts it off)
    beep();
    D.alarm.iv = setInterval(() => {
      if (!D.alarm) return; const left = Math.ceil((D.alarm.end - Date.now()) / 1000);
      $('#cd-n').textContent = Math.max(0, left); beep();
      if (left <= 0) fire();
    }, 1000);
  }
  function stopAlarm() { if (D.alarm) clearInterval(D.alarm.iv); D.alarm = null; ov.hidden = true; document.body.classList.remove('cd-alarm'); }
  function fire() {
    const A = D.alarm; if (!A) return; stopAlarm(); D.muteUntil = Date.now() + CFG.mute;
    const pl = { crash: true, g: +(+A.g).toFixed(1) };
    try {
      if (A.solo) V.showEmergency({ user_id: S.user && S.user.id, lat: S.me && S.me.lat, lng: S.me && S.me.lng, payload: pl });
      else V.sendSOS(pl);
    } catch (err) { console.warn(err); }
  }
  $('#cd-ok').onclick = () => { stopAlarm(); D.muteUntil = Date.now() + CFG.mute; try { V.toast('Cancelled. Glad you’re OK.', 3000); } catch (_) {} };
  $('#cd-now').onclick = () => fire();

  /* ---------- switch, and the one-time offer on a first ride ---------- */
  const sw = $('#cd-sw'); if (sw) sw.onclick = async () => { try { V.fx('tap'); } catch (_) {} if (D.on && D.state === 'on') disable(); else { await enable(true); if (D.state === 'on') { try { V.toast('Crash detection is on', 2500); } catch (_) {} } } };
  function offer(rearm) {
    $('#cd-aq').textContent = rearm ? 'Re-arm crash detection' : 'Turn on crash detection?';
    $('#cd-as').textContent = rearm ? 'Your phone asks for motion access each time the app is opened. One tap turns it back on.' : NOTE.off;
    $('#cd-yes').textContent = rearm ? 'RE-ARM' : 'TURN ON'; ask.hidden = false; document.body.classList.add('cd-asking');
    // not answered in 20 s: it steps aside (and is offered again on the next ride, three times at most)
    clearTimeout(askT); askT = setTimeout(() => { if (ask.hidden) return; hideAsk(); const n = (+get('crashAsked') || 0) + 1; set('crashAsked', String(n)); if (n >= 3 && get('crashDetect') == null) set('crashDetect', '0'); }, 20000);
  }
  let askT = 0;
  const hideAsk = () => { ask.hidden = true; document.body.classList.remove('cd-asking'); clearTimeout(askT); };
  $('#cd-yes').onclick = async () => { hideAsk(); await enable(true); try { V.toast(D.state === 'on' ? 'Crash detection is on' : NOTE[D.state], 4000); } catch (_) {} };
  $('#cd-no').onclick = () => { hideAsk(); if (get('crashDetect') == null) set('crashDetect', '0'); D.asked = true; };
  // real rides only (not the demo): offer once, a few seconds after rolling; re-arm quietly where the phone allows it
  let rollT = 0;
  setInterval(() => {
    if (!riding() || S.demo) { rollT = 0; if (!riding() && !ask.hidden) hideAsk(); return; }
    rollT = rollT || Date.now(); if (Date.now() - rollT < 6000 || D.alarm || D.asked) return;
    const pref = get('crashDetect');
    if (pref == null) { D.asked = true; offer(false); }
    else if (pref === '1' && D.state === 'tap') { D.asked = true; offer(true); }
  }, 2000);

  /* ---------- start ---------- */
  const X = (window.Safety = { cfg: CFG, state: D, enable, disable, offer, _speed: null, _fire: fire });
  if (get('crashDetect') === '1') { D.on = true; arm(false); }
  paint();
})();
