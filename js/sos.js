/* ===== RIDANZA SOS =====
   During a ride the black bar carries an SOS switch (where MENU was; the menu still opens by pulling the bar up or tapping it).
   Switching it on opens the SOS menu:
     - SLIDE TO CALL 911. The riders are alerted with your location, a card shows what to tell the dispatcher (your name,
       your phone number, your GPS position and nearest address), and the call is placed through the phone.
     - under it, things that are not an emergency: I'M LOST, WAIT FOR ME, MECHANICAL ISSUE (every rider gets a banner and
       hears it; riding alone they go to your emergency contact as a text with your location) and CALL EMERGENCY CONTACT.

   What a web app can and cannot do: it cannot hand data to a 911 centre by itself. The call goes through the phone, and
   the phone network gives the dispatcher your number and location. The card is there to read from, and the same details
   can be sent as a text to 911 where that service exists.

   In a practice run or the demo nothing real is sent and 911 is NOT dialled; the card says so and offers the real call. */
(function () {
  'use strict';
  const V = window.__V, U = window.UI2; if (!V || !U || window.Sos) return;
  const S = V.S, dev = document.getElementById('device'); if (!dev) return;
  const $ = (q, r) => (r || document).querySelector(q), $$ = (q, r) => Array.from((r || document).querySelectorAll(q));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const tap = () => { try { V.fx('tap'); } catch (_) {} };
  const toast = (t, ms) => { try { V.toast(t, ms); } catch (_) {} };

  const X = window.Sos = { open: false, carded: false, sent: [] };
  const meId = () => S.user && S.user.id;
  const prof = () => S.profile || {};
  const myName = () => (prof().display_name || 'Rider').trim();
  X.phone = () => { try { return (localStorage.getItem('myPhone') || '').trim(); } catch (_) { return ''; } };
  const inGroup = () => !!S.ride && !S.solo;
  const practice = () => !!S.demo;                       // demo ride or practice run
  const mine = () => !!(S.sos && S.sos.user_id === meId());
  const here = () => (S.me && S.me.lat != null ? S.me : null);
  const offline = () => navigator.onLine === false || !!(window.Overwatch && Overwatch.linkDown && Overwatch.linkDown());
  const coord = (p) => p.lat.toFixed(5) + ', ' + p.lng.toFixed(5);
  const mapUrl = (p) => 'https://maps.google.com/?q=' + p.lat.toFixed(5) + ',' + p.lng.toFixed(5);
  const acc = (p) => (p && p.acc ? ' (±' + Math.round(S.units === 'kmh' ? p.acc : p.acc * 3.281) + (S.units === 'kmh' ? ' m)' : ' ft)') : '');
  const WHO = { motorbike: 'Motorcycle rider', emoto: 'Electric motorcycle rider', ebike: 'E-bike rider', auto: 'Driver' };
  const what = () => (WHO[prof().vehicle_class] || 'Rider') + ' needs help';
  const IOS = /iPhone|iPad|iPod|Mac/.test(navigator.userAgent);
  const digits = (n) => String(n || '').replace(/[^\d+]/g, '');
  const sms = (to, body) => 'sms:' + to + (IOS ? '&body=' : '?body=') + encodeURIComponent(body);
  /* The one place that leaves the app for the phone or the messages app. Tests replace it; nothing else here dials. */
  X.out = (href) => { const a = document.createElement('a'); a.href = href; a.style.display = 'none'; document.body.appendChild(a); a.click(); a.remove(); };
  const leave = (href) => { X.sent.push(href); if (X.sent.length > 20) X.sent.shift(); try { X.out(href); } catch (e) { console.warn('sos out', e); } };

  /* nearest address for the card and the texts (looked up once per spot, when online) */
  const AD = { key: '', label: '' };
  function address() {
    const p = here(); if (!p || practice() || navigator.onLine === false || !window.Nav || !window.Nav.reverse) return;
    const key = p.lat.toFixed(3) + ',' + p.lng.toFixed(3); if (AD.key === key) return; AD.key = key;
    window.Nav.reverse(p.lat, p.lng).then((a) => { if (AD.key === key && a && a.label) { AD.label = [a.label, a.city].filter(Boolean).join(', '); paintCard(); } }).catch(() => {});
  }
  /* what the dispatcher needs, as text */
  X.details = () => {
    const p = here(), ph = X.phone();
    return ['911 EMERGENCY. ' + what() + '.', 'Name: ' + myName(), ph ? 'Callback: ' + ph : null, p ? 'GPS: ' + coord(p) + acc(p) : 'GPS: not available', AD.label ? 'Near: ' + AD.label : null, p ? 'Map: ' + mapUrl(p) : null].filter(Boolean).join('\n');
  };

  /* ---------- DOM ---------- */
  const LESS = {
    lost: { icon: '🧭', label: 'I’M LOST', text: 'I’m lost and need directions back' },
    wait: { icon: '✋', label: 'WAIT FOR ME', text: 'Please wait for me' },
    mech: { icon: '🔧', label: 'MECHANICAL ISSUE', text: 'I have a mechanical issue' }
  };
  const menu = document.createElement('div'); menu.id = 'sos-menu'; menu.hidden = true; menu.setAttribute('role', 'dialog'); menu.setAttribute('aria-label', 'SOS menu');
  menu.innerHTML = `<div class='so-card so-911'><b>EMERGENCY</b><small id='so-note'></small>
<div class='so-track' id='so-track'><div class='so-knob' id='so-knob'>911 ▶▶</div><span>SLIDE TO CALL 911</span></div></div>
<div class='so-card so-less'><small class='so-lbl' id='so-lbl'></small><div class='so-grid'>` +
    Object.entries(LESS).map(([k, a]) => `<button type='button' data-so='${k}'><i>${a.icon}</i><span>${a.label}</span></button>`).join('') +
    `<button type='button' data-so='contact'><i>📞</i><span>CALL EMERGENCY CONTACT</span></button></div></div>`;
  const card = document.createElement('div'); card.id = 'sos-card'; card.hidden = true; card.setAttribute('role', 'dialog'); card.setAttribute('aria-label', 'Emergency details');
  card.innerHTML = `<div class='sc-box'><b id='sc-title'></b><small id='sc-sub'></small>
<dl><div><dt>NAME</dt><dd id='sc-name'></dd></div><div><dt>PHONE</dt><dd id='sc-phone'></dd></div><div><dt>LOCATION</dt><dd id='sc-loc'></dd><dd class='sc-addr' id='sc-addr'></dd></div><div><dt>EMERGENCY</dt><dd id='sc-what'></dd></div></dl>
<button type='button' class='sc-red' id='sc-call'>CALL 911</button>
<button type='button' id='sc-text'>TEXT THESE DETAILS TO 911</button>
<button type='button' id='sc-ec'>TEXT MY EMERGENCY CONTACT</button>
<div class='sc-row'><button type='button' id='sc-back'>BACK TO THE RIDE</button><button type='button' id='sc-clear'>I’M OK · CLEAR SOS</button></div></div>`;
  dev.append(menu, card);

  /* ---------- the switch in the black bar (ui2.js draws it; it is redrawn whenever the bar is) ---------- */
  X.paint = () => {
    const sw = $('#u2-sosw'); if (!sw) return;
    const on = X.open || mine(); sw.setAttribute('aria-checked', on ? 'true' : 'false'); sw.classList.toggle('on', on); sw.classList.toggle('live', mine());
  };
  X.toggle = () => { if (X.open) return X.hide(); if (mine()) return showCard(); X.show(); };

  /* ---------- menu ---------- */
  X.show = () => {
    if (!(S.ride || S.solo)) return toast('SOS is available during a ride');
    try { if (U.setState) U.setState('peek'); } catch (_) {}   // the bar stays in view under the menu, with the switch on it
    const ec = prof().emergency_contact_name || '';
    $('#so-note').textContent = practice() ? 'Practice run: 911 will NOT be called.' : inGroup() ? (offline() ? 'No data signal: 911 can still be called. Your riders are alerted the moment the signal is back.' : 'Calls 911 from this phone and alerts your riders with your location.') : 'Calls 911 from this phone. Your name, number and GPS position are shown to read out.';
    $('#so-lbl').textContent = inGroup() ? 'NOT AN EMERGENCY · TELL YOUR RIDERS' : 'NOT AN EMERGENCY · TEXT YOUR EMERGENCY CONTACT';
    const cb = $('[data-so=contact] span', menu); cb.textContent = ec ? 'CALL ' + ec.toUpperCase().slice(0, 22) : 'CALL EMERGENCY CONTACT';
    knobHome(); X.open = true; menu.hidden = false; document.body.classList.add('sos-open'); X.paint(); address();
  };
  X.hide = () => { X.open = false; menu.hidden = true; document.body.classList.remove('sos-open'); knobHome(); X.paint(); };
  menu.addEventListener('click', (e) => { if (e.target === menu) { tap(); X.hide(); } });   // the dimmed map behind the cards

  /* slide to call 911: nothing happens until the knob reaches the far end */
  const knob = $('#so-knob'), track = $('#so-track'); let x0 = null;
  function knobHome() { x0 = null; knob.style.transform = ''; track.classList.remove('drag'); }
  const room = () => track.clientWidth - knob.offsetWidth - 10;
  knob.addEventListener('pointerdown', (e) => { x0 = e.clientX; track.classList.add('drag'); try { knob.setPointerCapture(e.pointerId); } catch (_) {} });
  knob.addEventListener('pointermove', (e) => { if (x0 == null) return; const w = room(), dx = Math.max(0, Math.min(w, e.clientX - x0)); knob.style.transform = 'translateX(' + dx + 'px)'; if (dx >= w - 4) { x0 = null; call911(); } });
  ['pointerup', 'pointercancel'].forEach((n) => knob.addEventListener(n, () => { if (x0 != null) knobHome(); }));

  async function call911() {
    const p = practice(); X.hide(); X.practice = p; showCard(true);
    if (!p) leave('tel:911');                                   // first, while the slide still counts as the rider's own action
    try { if (V.sendSOS) await V.sendSOS({ call911: true, card: true }); } catch (e) { console.warn('sos', e); }
    X.paint();
  }
  X.call911 = call911;

  /* not an emergency */
  function less(k) {
    const a = LESS[k]; if (!a) return; tap();
    if (inGroup() && window.Group && window.Group.alert) {
      if (window.Group.alert(k) === false) return toast('Couldn’t send. Try again.', 3000);
      X.hide(); return toast('SENT TO YOUR RIDERS: ' + a.label, 2800);
    }
    // riding alone: it goes to the emergency contact as a text, with the location
    const to = digits(prof().emergency_contact_phone); X.hide();
    if (!to) return toast('Riding solo: add an emergency contact in your profile to send this.', 4500);
    const p = here();
    leave(sms(to, 'This is ' + myName() + '. ' + a.text + '.' + (p ? ' My location: ' + mapUrl(p) + ' (' + coord(p) + ')' : '') + ' Sent from Ridanza.'));
  }
  function callContact() {
    tap(); const to = digits(prof().emergency_contact_phone); X.hide();
    if (!to) { toast('Add an emergency contact in your profile first.', 4000); try { S.backTo = 'ride'; V.go('profile'); window.ProfileCard && ProfileCard.to('pf-ecn'); } catch (_) {} return; }
    leave('tel:' + to);
  }
  $$('[data-so]', menu).forEach((b) => (b.onclick = () => (b.dataset.so === 'contact' ? callContact() : less(b.dataset.so))));

  /* ---------- the card: what to tell the dispatcher ---------- */
  let cardT = 0;
  function paintCard() {
    if (card.hidden) return;
    const p = here(), ph = X.phone(), pr = !!X.practice;
    $('#sc-title').textContent = pr ? 'PRACTICE RUN · 911 NOT CALLED' : 'CALLING 911';
    $('#sc-sub').textContent = pr ? 'In a real emergency this screen calls 911. Use the red button to call for real.' : 'Tell the dispatcher these details.' + (inGroup() ? (offline() ? ' No data signal: your riders are alerted the moment it is back. A text can still get through.' : ' Your riders have been alerted.') : '');
    $('#sc-name').textContent = myName();
    $('#sc-phone').innerHTML = ph ? esc(ph) : `<button type='button' id='sc-addph'>ADD YOUR NUMBER IN PROFILE</button>`;
    const ap = $('#sc-addph'); if (ap) ap.onclick = () => { hideCard(); try { S.backTo = 'ride'; V.go('profile'); window.ProfileCard && ProfileCard.to('pf-phone'); } catch (_) {} };
    $('#sc-loc').textContent = p ? coord(p) + acc(p) : 'Waiting for GPS…';
    $('#sc-addr').textContent = AD.label ? 'Near ' + AD.label : '';
    $('#sc-what').textContent = what();
    $('#sc-ec').hidden = !digits(prof().emergency_contact_phone);
    $('#sc-clear').hidden = !mine();
  }
  function showCard(fresh) { if (fresh) AD.key = ''; X.carded = true; card.hidden = false; document.body.classList.add('sos-card'); paintCard(); address(); clearInterval(cardT); cardT = setInterval(() => { paintCard(); address(); }, 1500); }
  function hideCard() { X.carded = false; card.hidden = true; document.body.classList.remove('sos-card'); clearInterval(cardT); X.paint(); }
  X.card = showCard; X.hideCard = hideCard;
  $('#sc-call').onclick = () => { tap(); leave('tel:911'); };
  $('#sc-text').onclick = () => { tap(); leave(sms('911', X.details())); };
  $('#sc-ec').onclick = () => { tap(); const p = here(); leave(sms(digits(prof().emergency_contact_phone), 'EMERGENCY. This is ' + myName() + '. I need help and I am calling 911.' + (p ? ' My location: ' + mapUrl(p) + ' (' + coord(p) + ')' : '') + ' Sent from Ridanza.')); };
  $('#sc-back').onclick = () => { tap(); hideCard(); };
  $('#sc-clear').onclick = () => { tap(); hideCard(); const b = document.getElementById('btn-sos-clear'); if (b) b.click(); setTimeout(X.paint, 300); };

  // the SOS ended somewhere else (cleared by the host, ride left): the card and the switch follow
  setInterval(() => { X.paint(); if (X.open && !(S.ride || S.solo)) X.hide(); if (X.carded && !X.practice && !mine() && !(S.ride || S.solo)) hideCard(); }, 1000);
})();
