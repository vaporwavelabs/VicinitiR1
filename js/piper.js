/* ===== VICINITI voice pack: recorded Piper announcements in Filipino, Spanish and English =====
   - Clips live at audio/<language>/viciniti_<key>.mp3 (made by viciniti_piper_multilang.py); audio/manifest.json lists all 64.
   - One player and one queue for every spoken line. An emergency (SOS, medical, rider down) cuts off anything less urgent;
     a turn prompt never cuts off an emergency: it waits behind it and is dropped once it is stale.
   - A clip that is missing (not uploaded yet, or offline and never saved) falls back to the app's spoken line.
   - The rider's language (Filipino by default) and the MUTE switch are kept on this phone.
   - Clips are saved with the Cache API so they still play with no signal; sw.js serves audio/ cache-first.
   - Optional English voice packs (Gen Z: audio/genz/, made by viciniti_piper_packs.py from audio/genz/pack.json): turn,
     countdown, straight, exit, traffic, reroute, start and arrival lines, picked by intensity with the pack's no-repeat rotation.
     A line that names a direction or a distance only plays when it matches the real maneuver. Every other event uses the
     standard English clips; SOS, medical, rider down and the crash countdown always use the standard voice in the
     rider's language.
   - Also watches the ride for what has no single call site in app.js: riders leaving, my role changing, battery levels,
     the distance to a leader I am following, and drifting further outside the group radius. */
(function () {
  'use strict';
  const V = window.__V; if (!V || !V.S || window.Piper) return;
  const S = V.S, Vo = window.Voice;
  const $ = (q, r) => (r || document).querySelector(q), $$ = (q, r) => Array.from((r || document).querySelectorAll(q));
  const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (_) { return d; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const D2R = Math.PI / 180;
  const dist = (a, b) => { const x = Math.sin((b.lat - a.lat) * D2R / 2) ** 2 + Math.cos(a.lat * D2R) * Math.cos(b.lat * D2R) * Math.sin((b.lng - a.lng) * D2R / 2) ** 2; return 12742000 * Math.asin(Math.min(1, Math.sqrt(x))); };
  const spoken = (m) => { try { return window.Nav ? Nav.spoken(m, S.units) : Math.round(m) + ' meters'; } catch (_) { return Math.round(m) + ' meters'; } };
  const first = (id) => { try { return String(V.nameOf(id) || 'Rider').split(' ')[0]; } catch (_) { return 'Rider'; } };

  /* ---------- the pack ---------- */
  const LANGS = { filipino: 'FILIPINO', spanish: 'ESPAÑOL', english: 'ENGLISH' };
  const STATIC = ['sos', 'medical', 'rider_down', 'traffic', 'hazard', 'roll_call', 'in_vicinity', 'new_rider', 'rider_left', 'spearhead', 'gatekeeper', 'following',
    'ride_started', 'ride_paused', 'ride_resumed', 'battery_50', 'battery_low', 'battery_20', 'battery_10', 'ride_complete_1', 'ride_complete_2', 'ride_complete_3'];
  const TEMPLATES = ['turn_left', 'turn_right', 'continue_straight', 'lead_distance', 'group_radius', 'drifting'];
  const FT = [100, 250, 300, 500, 1000, 1500, 2500];
  const KEYS = STATIC.concat(...TEMPLATES.map((b) => FT.map((d) => b + '_' + d + 'ft')));
  const CACHE = 'viciniti-audio-v3';
  // 4 = SOS / medical / rider down (cuts everything off, the crash countdown too), 3 = crash countdown (js/safety.js),
  // 2 = alert, 1 = everything else, 0 = can wait. 3 and up are emergencies: always heard, MUTE cannot stop them.
  const PRIO = { sos: 4, medical: 4, rider_down: 4, hazard: 2, traffic: 2, roll_call: 2, rider_left: 2, battery_20: 2, battery_10: 2, drifting: 2, out_of_formation: 2, wave_hold: 2, ride_complete_1: 0, ride_complete_2: 0, ride_complete_3: 0 };
  const NAV = /^(turn_left|turn_right|continue_straight|lead_distance)_/;
  const prioOf = (k) => (k ? PRIO[k] ?? PRIO[k.replace(/_\d+ft$/, '')] ?? 1 : 1);
  const EMERGENCY = 3;   // SOS, medical, rider down, crash countdown: always heard, even with MUTE on or the VOICE switch off
  const P = window.Piper = { LANGS, KEYS, FT, CACHE, lang: LANGS[lsGet('voiceLang')] ? lsGet('voiceLang') : 'filipino', muted: lsGet('voiceMute') === '1', missing: new Set(), clips: new Map() };
  const url = (k, l) => new URL((P.PACKS && P.PACKS[l] && l !== 'standard' ? 'audio/' + l + '/' + k : 'audio/' + (l || P.lang) + '/viciniti_' + k) + '.mp3', location.href).href;

  // live distance -> the nearest recorded distance; past the longest one (with some slack) there is no clip, the line is spoken
  P.snapFt = (ft) => { if (!(ft >= 0) || ft > FT[FT.length - 1] * 1.3) return null; let b = FT[0]; for (const d of FT) if (Math.abs(d - ft) < Math.abs(b - ft)) b = d; return b; };
  P.keyFt = (base, ft) => { const b = P.snapFt(ft); return b == null ? null : base + '_' + b + 'ft'; };
  P.key = (base, meters) => (meters == null ? null : P.keyFt(base, meters * 3.28084));
  // an OSRM step (from Nav.Session) -> turn_left / turn_right / continue_straight; roundabouts, ramps and U-turns stay spoken
  P.critical = (k, o) => ((o && o.prio) ?? (k ? prioOf(k) : 0)) >= EMERGENCY;
  const navBase = (step) => {
    if (!step || !['turn', 'end of road', 'fork', 'continue', 'new name', 'merge', 'notification'].includes(step.type)) return null;
    const m = step.mod || '';
    return /left/.test(m) ? 'turn_left' : /right/.test(m) ? 'turn_right' : (m === 'straight' || (!m && step.type !== 'end of road')) ? 'continue_straight' : null;
  };
  P.navKey = (step, meters) => { const base = navBase(step); return base && P.key(base, meters); };

  /* ---------- loading clips (Cache API first, then the network; a 404 is remembered until we are back online) ---------- */
  const okAudio = (r) => r && r.ok && !/text\/html/i.test(r.headers.get('content-type') || '');
  /* OLD RECORDINGS MUST NOT SURVIVE AN UPDATE.
     New recordings get a new cache name (CACHE here, AUDIO in sw.js). But the page and the offline worker do not change at
     the same instant: on the first load after an update this page is already new while the PREVIOUS worker still answers
     its requests, from its own cache of the old recordings. Those answers used to be saved under the new cache name (the
     background save runs a few seconds after start), so riders kept hearing the previous voice for good.
     Now nothing is kept unless the worker answering this page says it serves the same recordings (it replies with its
     cache name; an older worker does not answer). When the new worker takes over, whatever was loaded in the meantime is
     thrown away and loaded again through it. */
  const SWC = navigator.serviceWorker || null;
  let swGen = 0, freshP = null;
  const askWorker = () => new Promise((res) => {
    const w = SWC && SWC.controller; if (!w) return res(true);                    // no worker in between: requests go to the site itself
    let done = false; const fin = (v) => { if (!done) { done = true; res(v); } }, t = setTimeout(() => fin(false), 1500);
    try { const ch = new MessageChannel(); ch.port1.onmessage = (e) => { clearTimeout(t); fin(e.data === CACHE); }; w.postMessage({ viciniti: 'audio?' }, [ch.port2]); } catch (_) { clearTimeout(t); fin(false); }
  });
  const isFresh = P.fresh = () => freshP || (freshP = askWorker());
  if (SWC && SWC.addEventListener) SWC.addEventListener('controllerchange', () => {
    swGen++; freshP = null;
    // clips held in memory may be the old recordings: let go of them (never the one playing) and fetch again when needed
    for (const [id, p] of P.clips) { P.clips.delete(id); p.then((u) => { if (u && el.src !== u) URL.revokeObjectURL(u); }); }
    P.missing.clear();
    try { warm(); } catch (_) {}                                                   // and save the rider's voices again, through the new worker
  });
  async function fetchClip(u) {
    const g = swGen; let c = null; try { c = window.caches ? await caches.open(CACHE) : null; } catch (_) {}
    const hit = c && await c.match(u); if (hit) return hit;
    const r = await fetch(u); if (!okAudio(r)) throw new Error('HTTP ' + r.status);
    if (c && (await isFresh()) && g === swGen) { try { await c.put(u, r.clone()); } catch (_) {} }
    return r;
  }
  function clip(k, l) {
    l = l || P.lang; const id = l + '/' + k;
    if (P.missing.has(id)) return Promise.resolve(null);
    if (P.clips.has(id)) { const p = P.clips.get(id); P.clips.delete(id); P.clips.set(id, p); return p; }   // most recently used last
    P.clips.set(id, fetchClip(url(k, l)).then((r) => r.blob()).then((b) => URL.createObjectURL(b)).catch((e) => { P.missing.add(id); P.clips.delete(id); console.info('[piper] no clip for ' + id + ' (' + (e && e.message || e) + '), using the spoken line'); return null; }));
    trim(); return P.clips.get(id);
  }
  // decoded clips are kept in memory as blob: URLs. With the packs that is a few hundred clips, so keep the 48 used most
  // recently and free the rest (never an emergency clip, and never the one playing); a freed clip reloads from the cache
  const KEEP = 48, SOS_KEYS = /\/(sos|medical|rider_down)$/;
  function trim() {
    if (P.clips.size <= KEEP) return;
    for (const [id, p] of P.clips) {
      if (P.clips.size <= KEEP) break; if (SOS_KEYS.test(id)) continue;
      P.clips.delete(id); p.then((u) => { if (u && el.src !== u) URL.revokeObjectURL(u); else if (u) P.clips.set(id, Promise.resolve(u)); });
    }
  }
  P.has = (k, l) => clip(k, l).then((u) => !!u);
  /* lines with no recording yet, in the rider's language (spoken by the phone voice until a clip with the same key is
     added to audio/<language>/, e.g. viciniti_in_formation.mp3, which is then played instead) */
  const LINES = {
    in_formation: { filipino: 'Nasa formation ka. Maganda ang takbo mo.', spanish: 'Estás en formación. Buen ritmo.', english: 'You’re in formation. Good pace.' },
    out_of_formation: { filipino: 'Wala ka sa formation. Habulin mo ang grupo.', spanish: 'Estás fuera de formación. Alcanza al grupo.', english: 'You’re out of formation. Close the gap.' },
    wave_hold: { filipino: 'Umalis na ang unang grupo. Hintayin ang inyong turno.', spanish: 'La primera ola ya salió. Espera tu turno.', english: 'Wave one is rolling out. Wait for your turn.' }
  };
  P.line = (k) => (LINES[k] && (LINES[k][P.lang] || LINES[k].english)) || '';
  addEventListener('online', () => P.missing.clear());

  /* ---------- the player ---------- */
  const el = new Audio(); el.preload = 'auto';
  const on0 = Vo && Vo.voiceOn;   // the app's VOICE switch (Settings)
  const voiceOn = () => { try { return on0 ? on0() : true; } catch (_) { return true; } };
  const ttsBusy = () => 'speechSynthesis' in window && (speechSynthesis.speaking || speechSynthesis.pending);
  let force = false;   // an emergency line is being handed to the speech engine: let it through MUTE and the VOICE switch
  const tts = (m, o, crit) => { force = !!crit; try { Vo && Vo.speak(m, o || {}); } catch (_) {} finally { force = false; } };
  const hush = () => { try { 'speechSynthesis' in window && speechSynthesis.cancel(); } catch (_) {} };
  // wait for the speech engine to go quiet (it takes a moment to start, and can stall: never wait past `max`)
  async function ttsIdle(alive, max, lead = 0) {
    const end = Date.now() + max; if (lead) await wait(lead); let calm = 0;
    while (alive() && Date.now() < end) { if (ttsBusy()) calm = 0; else if (++calm >= 2) return; await wait(200); }
  }
  let cur = null, Q = [], gen = 0, stopClip = null;
  const recent = new Map();
  function playSrc(src, crit) {
    return new Promise((res) => {
      let done = false; const fin = (ok) => { if (done) return; done = true; clearTimeout(t); clearInterval(q); el.onended = el.onerror = null; stopClip = null; res(ok); };
      const t = setTimeout(() => fin(true), 20000);
      // an emergency clip is never talked over: lines the speech engine still had queued are cut as they start
      const q = crit ? setInterval(() => { if (ttsBusy()) hush(); }, 200) : 0;
      el.muted = false; el.volume = 1;
      el.onended = () => fin(true); el.onerror = () => fin(false); stopClip = () => { try { el.pause(); } catch (_) {} fin(true); };
      el.src = src; try { el.currentTime = 0; } catch (_) {}
      const p = el.play(); if (p && p.catch) p.catch((e) => { console.info('[piper] playback blocked: ' + e.name); fin(false); });
    });
  }
  /* ONE VOICE.
     The rider hears the voice they chose and no other, until they change it:
       - a pack with its own voice model (G-Thang, Gen Z): its recorded lines, and every other line (street names, rider
         names, numbers, the app's standard announcements) made in the SAME voice by api/tts.py and kept on the phone;
       - PHONE VOICE: the phone's own voice says everything;
       - STANDARD: the recorded lines in the rider's language, the phone voice for what has no recording (as before).
     So with a model voice or PHONE VOICE a standard recording is never played: it is a different voice. Its line is said
     in the chosen voice instead. The phone's voice only ever stands in for a model voice when a TURN cannot be made in it
     at all (no signal and never heard before), where silence would be worse.
     THE ONE EXCEPTION, on purpose: SOS, medical, rider down and the crash countdown. They always use the standard emergency
     recording in the rider's language (and the phone voice for the name), instantly, with no signal, through MUTE. An
     emergency never waits on a voice being fetched. */
  P.model = () => (P.PACKS && P.PACKS[P.pack] && P.PACKS[P.pack].model) || null;
  const phoneOnly = () => !!(P.PACKS && P.PACKS[P.pack] && P.PACKS[P.pack].phone);
  async function sayLine(line, o, crit, alive, it) {
    if (P.model() && !crit) {
      const must = !!(it && /^(turn|arrive|reroute)$/.test(it.o.pre || ''));
      urgent++; let src = null; try { src = await ttsGet(line, must ? 3500 : 9000); } finally { urgent--; } if (!alive()) return;
      if (src) {
        const pre = o.pre && Vo && Vo.sfx ? Vo.sfx(o.pre) : 0; if (pre) await wait(pre * 1000); if (!alive()) return;
        P.said.push(P.pack + ': ' + line); if (P.said.length > 40) P.said.shift();
        await playSrc(src, crit); return;
      }
      if (!must) { console.info('[piper] the chosen voice could not be reached for: ' + line); return; }   // quiet rather than a second voice
    }
    tts(line, o, crit); await ttsIdle(alive, 2000 + line.length * 110, 400);
  }
  async function run(it, g) {
    const crit = it.prio >= EMERGENCY, alive = () => g === gen && (crit || !P.muted), md = P.model();
    if (crit) hush(); else if (!md || ttsBusy()) await ttsIdle(alive, 15000);   // a line the app is already speaking finishes, unless this is an emergency
    if (!alive()) return;
    // a standard recording, while another voice is chosen: say its line in the chosen voice instead
    const own = !crit && (md || phoneOnly()) && it.k0 === undefined && !!it.m;
    let src = null;
    if (!own) { src = it.k ? await clip(it.k, it.l) : null; if (!alive()) return; }
    if (!src && it.k0 !== undefined && it.l !== 'english') {   // the pack's own clip is missing
      Object.assign(it, { k: it.k0, o: it.o0, l: 'english' });
      if (!md && !phoneOnly()) { src = it.k ? await clip(it.k, 'english') : null; if (!alive()) return; }   // (a pack with no voice model: the standard English one)
    }
    let played = false;
    if (src) {
      const pre = it.o.pre && Vo && Vo.sfx ? Vo.sfx(it.o.pre) : 0; if (pre) await wait(pre * 1000); if (!alive()) return;
      P.log.push((it.k0 !== undefined && it.l !== 'english' ? it.l + '/' : '') + it.k); if (P.log.length > 40) P.log.shift();
      played = await playSrc(src, crit);
    }
    const line = played ? it.o.then : it.m;   // after a clip, an optional extra (a name, a street); with no clip, the app's own line
    if (alive() && line) await sayLine(line, { pre: played ? undefined : it.o.pre, urgent: crit }, crit, alive, it);
  }
  async function pump() {
    if (cur || !Q.length) return;
    const it = Q.shift(); if (it.ttl && Date.now() - it.at > it.ttl) return pump();
    cur = it; const g = ++gen;
    try { await run(it, g); } catch (e) { console.warn('[piper]', e); }
    if (g === gen) { cur = null; setTimeout(pump, 120); }
  }
  function cut() { gen++; const c = cur; cur = null; if (stopClip) stopClip(); hush(); return c; }
  // k: clip key (or null for a spoken-only line), m: the line to speak when there is no clip,
  // o: { prio, ttl, pre (Voice sfx before the clip), then (spoken after the clip), urgent }
  P.cue = (k, m, o = {}) => {
    if (!k && !m) return false;
    const prio = o.prio ?? (k ? prioOf(k) : o.urgent ? 2 : 1), ttl = o.ttl ?? ((k && NAV.test(k)) || (o.cat && o.cat.cat) ? 8000 : prio >= 3 ? 0 : 60000);
    if (prio < EMERGENCY && (P.muted || !voiceOn())) return false;   // MUTE and the VOICE switch never silence an emergency
    // one clip once, even when two parts of the app report the same thing (the three ride-complete takes count as one)
    // (in the same language: the sample a rider hears after switching language is a new line, not a repeat)
    const sig = k ? P.lang + ':' + k.replace(/^ride_complete_\d$/, 'ride_complete') + '|' + (o.then || '') : '|' + m;
    // a language sample is a tap on a button: always played, never treated as a repeat
    if (!o.preview && ((cur && cur.sig === sig) || Q.some((x) => x.sig === sig) || Date.now() - (recent.get(sig) || 0) < 4000)) return false;
    const now = Date.now(); if (recent.size > 50) for (const [s, t] of recent) if (now - t > 4000) recent.delete(s);
    recent.set(sig, now);
    if (k && /^drifting_/.test(k)) { W.driftFt = parseInt(k.split('_')[1], 10); W.driftT = Date.now(); }
    if (o.preview) { Q = Q.filter((x) => !x.o.preview); if (cur && cur.o.preview) cut(); }   // tapping through languages: only the newest sample plays
    const extra = prio < EMERGENCY && P.pack !== 'standard';   // an English pack is on (an emergency: always standard, in the rider's language)
    const it = { k, m, o, prio, ttl, at: Date.now(), sig, l: extra ? 'english' : null };
    if (extra) packSwap(it);
    if (cur && prio > cur.prio) { const c = cut(); if (c && c.prio >= 2) Q.push(c); }   // a cut-off alert plays again afterwards; a cut-off nav prompt is gone
    Q.push(it); Q.sort((a, b) => b.prio - a.prio || a.at - b.at); if (Q.length > 6) Q.length = 6;
    pump(); return true;
  };
  P.play = (k, o) => P.cue(k, null, o);
  // every other line the app speaks: straight to the speech engine when nothing is queued, through the queue otherwise
  P.say = (m, o = {}) => { const crit = (o.prio || 0) >= EMERGENCY; if (!m || (P.muted && !crit)) return; if (P.model() || cur || Q.length || o.prio) return P.cue(null, m, o); tts(m, o, crit); };
  P.stop = () => { Q = []; cut(); };
  // MUTE / VOICE off: drop everything except an emergency, which keeps playing
  P.quiet = () => { Q = Q.filter((x) => x.prio >= EMERGENCY); if (!cur || cur.prio < EMERGENCY) { cut(); pump(); } };
  P.busy = () => !!cur || Q.length > 0;
  P.queue = () => [cur, ...Q].filter(Boolean).map((x) => x.k || x.m);   // what is playing, then what waits (for tests and the console)
  P.el = el; P.log = [];   // keys of the clips played, newest last
  P.said = [];             // lines made in the chosen voice (not recordings), newest last

  /* ---------- lines made in the chosen voice (api/tts.py), kept on the phone ---------- */
  const TTS_CACHE = 'viciniti-tts-v1', TTS_REV = 1, TTS_KEEP = 320;
  const ttsMem = new Map();   // voice|text -> Promise<blob: URL | null>
  const ttsText = (t) => String(t == null ? '' : t).replace(/\s+/g, ' ').trim().slice(0, 160);
  const ttsUrl = (md, t) => new URL('api/tts?v=' + md + '&r=' + TTS_REV + '&t=' + encodeURIComponent(t), location.href).href;
  async function ttsLoad(md, t) {
    const u = ttsUrl(md, t); let c = null; try { c = window.caches ? await caches.open(TTS_CACHE) : null; } catch (_) {}
    let r = c && await c.match(u);
    if (!r) {
      if (navigator.onLine === false) return null;
      const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 12000);
      try { r = await fetch(u, { signal: ctl.signal }); } finally { clearTimeout(to); }
      if (!okAudio(r)) return null;
      if (c) { try { await c.put(u, r.clone()); const ks = await c.keys(); if (ks.length > TTS_KEEP) for (const k of ks.slice(0, ks.length - TTS_KEEP + 40)) await c.delete(k); } catch (_) {} }
    }
    return URL.createObjectURL(await r.blob());
  }
  // the line as audio in the chosen model voice; null when it cannot be had (ms: how long the caller will wait)
  function ttsGet(text, ms) {
    const md = P.model(), t = ttsText(text); if (!md || !t) return Promise.resolve(null);
    const key = md + '|' + t;
    if (!ttsMem.has(key)) {
      ttsMem.set(key, ttsLoad(md, t).then((u) => { if (!u) ttsMem.delete(key); return u; }, () => { ttsMem.delete(key); return null; }));
      if (ttsMem.size > 90) { const [k0, p0] = ttsMem.entries().next().value; ttsMem.delete(k0); p0.then((u) => { if (u && el.src !== u) URL.revokeObjectURL(u); }); }
    } else { const p = ttsMem.get(key); ttsMem.delete(key); ttsMem.set(key, p); }
    const p = ttsMem.get(key); return ms ? Promise.race([p, wait(ms).then(() => null)]) : p;
  }
  // fetch lines ahead of time, a few at once, so they play the instant they are needed (and with no signal later)
  let preQ = [], preN = 0;
  // one line at a time: a burst would make the host start several copies of the service at once (each takes seconds to
  // load the voice), and a line that is needed NOW would wait behind them. It also stands aside while such a line is fetched.
  let urgent = 0;
  function prePump() { if (urgent > 0) return void setTimeout(prePump, 400); while (preN < 1 && preQ.length) { const t = preQ.shift(); preN++; ttsGet(t).then(() => {}, () => {}).then(() => { preN--; prePump(); }); } }
  P.prefetch = (lines) => { if (!P.model() || navigator.onLine === false) return 0; let n = 0; for (const x of lines || []) { const t = ttsText(x); if (t && !ttsMem.has(P.model() + '|' + t) && !preQ.includes(t)) { preQ.push(t); n++; } } if (preQ.length > 120) preQ = preQ.slice(-120); prePump(); return n; };
  // what every ride needs at once: the countdown, the turn calls with no street name, the standard announcements
  const WARM = ['3', '2', '1', 'Go', '5', '4', '10', 'Ready. Slide to start the ride.', 'Ride started', 'Systems online.', 'Left turn now.', 'Right turn now.', 'Keep left now.', 'Keep right now.', 'Slight left now.', 'Slight right now.',
    'Exit right now.', 'Exit left now.', 'Sharp left now.', 'Sharp right now.', 'U-turn now.', 'Merge left now.', 'Merge right now.', 'Prepare for a left turn.', 'Prepare for a right turn.', 'You have arrived at your destination.', 'Route recalculated.',
    'Roll call', 'Leader is ready', 'Rolling again', 'Group stop', 'Ride complete.', 'Everyone made it.', 'Tracking leader.', 'Target cleared.', 'One minute to roll out.', 'You’re in formation. Good pace.', 'You’re out of formation. Close the gap.',
    'Group radius 300 feet', 'Group radius 200 feet', '9', '8', '7', '6', 'Battery low', 'Weak signal ahead. Live tracking may drop.'];
  P.warmVoice = () => { if (P.model()) setTimeout(() => P.prefetch(WARM), 1500); };
  P.ttsGet = ttsGet;

  /* ---------- settings: language, mute ---------- */
  // MUTE silences the speech engine too; while an emergency plays, nothing else may start talking over it
  if (Vo) Vo.voiceOn = () => force || (!(cur && cur.prio >= EMERGENCY) && !P.muted && voiceOn());
  P.setMuted = (v) => { P.muted = !!v; lsSet('voiceMute', P.muted ? '1' : '0'); if (P.muted) P.quiet(); sync(); };
  P.setLang = (l) => { if (!LANGS[l]) return; P.lang = l; lsSet('voiceLang', l); P.missing.clear(); sync(); warm(); };
  const ORDER = Object.keys(LANGS);
  function sync() {
    const on = (b, v) => { b.classList.toggle('on', v); b.setAttribute('aria-pressed', v ? 'true' : 'false'); };   // the seg buttons are toggle buttons for screen readers too
    $$('#st-vlang button').forEach((b) => on(b, b.dataset.l === P.lang));
    const m = $('#st-vmute'); if (m) m.checked = P.muted;
    const k = $('#mn-mute'); if (k) { k.classList.toggle('on', P.muted); k.textContent = P.muted ? 'MUTED' : 'MUTE'; }
    const l = $('#mn-vlang'); if (l) l.textContent = LANGS[P.lang];
    if (!P.PACKS) return;
    $$('#st-vpack button').forEach((b) => on(b, b.dataset.p === P.pack));
    $$('#st-vlevel button').forEach((b) => on(b, b.dataset.g === P.level));
    const lr = $('#st-vlevel-row'); if (lr) lr.hidden = P.pack === 'standard' || levels().length < 2;
    const pr = $('#st-vprev-row'); if (pr) pr.hidden = P.pack === 'standard' || phoneOnly();
  }
  const sample = () => P.cue('roll_call', 'Voice pack ' + LANGS[P.lang].toLowerCase(), { prio: 2, preview: true });
  $$('#st-vlang button').forEach((b) => (b.onclick = () => { P.setLang(b.dataset.l); unlock(); sample(); }));
  const mk = $('#st-vmute'); if (mk) mk.addEventListener('change', () => P.setMuted(mk.checked));
  const mm = $('#mn-mute'); if (mm) mm.onclick = () => { P.setMuted(!P.muted); try { V.toast(P.muted ? 'VOICE MUTED' : 'VOICE ON', 1400); } catch (_) {} };
  const ml = $('#mn-vlang'); if (ml) ml.onclick = () => { P.setLang(ORDER[(ORDER.indexOf(P.lang) + 1) % ORDER.length]); unlock(); sample(); };
  const sv = $('#st-voice'); if (sv) sv.addEventListener('change', () => { if (!sv.checked) P.quiet(); });
  sync();

  // phones only let a page play sound after a tap: prime the player on the first one. A touch only counts as a
  // user gesture when it ends (touchend / click), not on pointerdown; if the browser still refuses, try again on the next tap.
  let unlocked = false, silent = null;
  const GESTURES = ['touchend', 'click', 'keydown'];
  const unlockDone = () => GESTURES.forEach((t) => document.removeEventListener(t, unlock, true));
  function unlock() {
    if (unlocked) return; unlocked = true;
    if (!el.paused) return unlockDone();   // already playing, so already allowed
    try { if (silent) { el.src = silent; const p = el.play(); return p && p.then(() => { el.pause(); unlockDone(); }, () => (unlocked = false)); }
      const n = 400, b = new ArrayBuffer(44 + n), d = new DataView(b), w = (o, s) => [...s].forEach((c, i) => d.setUint8(o + i, c.charCodeAt(0)));
      w(0, 'RIFF'); d.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true); d.setUint32(24, 8000, true); d.setUint32(28, 8000, true); d.setUint16(32, 1, true); d.setUint16(34, 8, true); w(36, 'data'); d.setUint32(40, n, true); for (let i = 0; i < n; i++) d.setUint8(44 + i, 128);
      silent = URL.createObjectURL(new Blob([b], { type: 'audio/wav' })); el.src = silent; const p = el.play(); p && p.then(() => { el.pause(); unlockDone(); }, () => (unlocked = false));
    } catch (_) { unlocked = false; }
  }
  GESTURES.forEach((t) => document.addEventListener(t, unlock, true));

  /* ---------- offline: save the pack in the Cache API ---------- */
  async function save(c, u) {
    // (never kept while the previous version's worker is still answering: see fetchClip)
    try { if (await c.match(u)) return true; const g = swGen; if (!(await isFresh())) return false; const r = await fetch(u, { cache: 'no-cache' }); if (!okAudio(r) || g !== swGen) return false; await c.put(u, r); return true; } catch (_) { return false; }
  }
  // a pack's clips worth saving: not the ones it never plays (skip), and the 18+ ones only while that switch is on
  const packFiles = (id) => { const m = P.ps(id).man, x = P.explicitOn(id); return m ? [].concat(...Object.values(m.categories).map((rs) => rs.filter((r) => !r.skip && (x || !(r.explicit || r.intensity === 'explicit'))).map((r) => r.file.replace(/\.mp3$/, '')))) : []; };
  const isPk = (l) => l !== 'standard' && !!(P.PACKS && P.PACKS[l]) && !P.PACKS[l].phone;
  P.precache = async (langs, onp) => {
    langs = langs || [P.lang];
    for (const l of langs) if (isPk(l)) await P.packLoad(l);
    const keysOf = (l) => (isPk(l) ? packFiles(l) : KEYS), total = langs.reduce((t, l) => t + keysOf(l).length, 0); let ok = 0, miss = 0, n = 0;
    if (!window.caches) return { ok, miss: total, total };
    const c = await caches.open(CACHE);
    for (const l of langs) {
      if (isPk(l)) {   // an English pack: its clip list comes from audio/<pack>/manifest.json
        const ks = keysOf(l);
        for (let i = 0; i < ks.length; i += 6) { const got = await Promise.all(ks.slice(i, i + 6).map((k) => save(c, url(k, l)))); got.forEach((g) => (g ? ok++ : miss++)); n += got.length; onp && onp(n, total, ok); }
        continue;
      }
      // one probe first: if this language is not on the site yet, do not ask for its other 63 files
      if (!(await save(c, url('sos', l)))) { miss += KEYS.length; n += KEYS.length; onp && onp(n, total, ok); continue; }
      ok++; n++;
      const rest = KEYS.filter((k) => k !== 'sos');
      for (let i = 0; i < rest.length; i += 6) {
        const got = await Promise.all(rest.slice(i, i + 6).map((k) => save(c, url(k, l))));
        got.forEach((g) => (g ? ok++ : miss++)); n += got.length; onp && onp(n, total, ok);
      }
    }
    return { ok, miss, total };
  };
  P.saved = async (l) => { if (!window.caches) return 0; const c = await caches.open(CACHE), ks = await c.keys(); const p = '/audio/' + (l || P.lang) + '/'; return ks.filter((r) => new URL(r.url).pathname.includes(p)).length; };
  const note = (t) => { const e = $('#st-vnote'); if (e) e.textContent = t; };
  async function showSaved() { try { const n = Math.min(KEYS.length, await P.saved()), zt0 = isPk(P.pack) ? packFiles(P.pack).length : 0, z = isPk(P.pack) ? Math.min(zt0, await P.saved(P.pack)) : -1, zt = isPk(P.pack) ? packFiles(P.pack).length : 0;
    note(LANGS[P.lang] + ': ' + n + ' of ' + KEYS.length + ' voice clips saved on this phone' + (z >= 0 ? ' · ' + P.PACKS[P.pack].label + ': ' + z + ' of ' + zt : '') + (n < KEYS.length || z < zt ? '. Missing clips are spoken by the phone voice.' : '.')); } catch (_) {} }
  function saveBtn(id, all) {
    const b = $(id); if (!b) return;
    b.onclick = async () => {
      if (!navigator.onLine) return note('Connect to the internet to save the voice clips.');
      b.disabled = true; let langs = all ? ORDER.slice() : [P.lang];
      if (isPk(P.pack)) { if (!langs.includes('english')) langs.push('english'); langs.push(P.pack); }   // an English pack: its clips, and the English ones it falls back to
      try { const r = await P.precache(langs, (n, t) => note('Saving voice clips… ' + n + ' / ' + t)); note(r.ok + ' of ' + r.total + ' clips saved for offline' + (r.miss ? ' · ' + r.miss + ' not on the site yet' : '') + '.'); }
      finally { b.disabled = false; }
    };
  }
  saveBtn('#st-vsave', false); saveBtn('#st-vsave-all', true);
  // the rider's language is saved quietly in the background; emergency clips are also decoded ahead so they start at once
  function warm() {
    // one background save at a time (language, pack and 18+ changes can each ask for one)
    const go = () => { const ls = isPk(P.pack) ? [...new Set([P.lang, 'english', P.pack])] : [P.lang]; if (navigator.onLine) warmQ = warmQ.then(() => P.precache(ls)).then(showSaved, () => {}); else showSaved(); ['sos', 'medical', 'rider_down'].forEach((k) => clip(k)); };
    'requestIdleCallback' in window ? requestIdleCallback(go, { timeout: 8000 }) : setTimeout(go, 3000);
  }
  let warmQ = Promise.resolve();
  setTimeout(warm, 4000);

  /* ---------- extra English voice packs (Gen Z; more drop in as data) ---------- */
  // A pack is one line here plus audio/<id>/manifest.json and its clips (made by viciniti_piper_packs.py --pack-id <id>).
  // levels: the pack's intensities, mildest first (one level: no intensity picker). level: the default.
  // explicit: the pack has 18+ lines (intensity 'explicit', from audio/<id>/explicit.json), off until the rider confirms 18+.
  const PACKS = P.PACKS = {
    // model: the pack's voice can say ANY line (api/tts.py), so it is the only voice heard. phone: the phone's own voice only.
    standard: { label: 'STANDARD', desc: 'Recorded lines in your language. Street names and numbers use the phone voice.' },
    phone: { label: 'PHONE VOICE', name: 'Phone voice', phone: true, desc: 'One voice: your phone’s own voice says everything. Works with no signal.' },
    genz: { label: 'GEN Z (ENGLISH)', name: 'Gen Z', levels: ['mild', 'medium', 'brainrot'], level: 'medium', model: 'kusal', desc: 'One voice for everything, street names included.' },   // voice en_US-kusal-medium
    gthang: { label: 'G-THANG (ENGLISH)', name: 'G-Thang', levels: ['hard'], explicit: true, model: 'norman', desc: 'One voice for everything, street names included.' },   // voice en_US-norman-medium
  };
  const isPack = (id) => id !== 'standard' && !!PACKS[id] && !PACKS[id].phone;   // a pack with recordings of its own
  const PS = {}, ps = P.ps = (id = P.pack) => PS[id] || (PS[id] = { man: null, p: null, hist: {}, used: {} });
  const levels = (id = P.pack) => (PACKS[id] && PACKS[id].levels) || ['normal'];
  P.pack = PACKS[lsGet('voicePack')] ? lsGet('voicePack') : 'standard';
  P.levelOf = (id = P.pack) => { const v = lsGet('voiceLevel.' + id), L = levels(id); return L.includes(v) ? v : (PACKS[id] && PACKS[id].level) || L[0]; };
  P.packLoad = (id = P.pack) => { if (!isPack(id)) return Promise.resolve(null); const st = ps(id);
    return st.p || (st.p = fetch(new URL('audio/' + id + '/manifest.json', location.href).href).then((r) => (r.ok ? r.json() : null)).then((m) => (st.man = m && m.categories ? m : null)).catch(() => (st.p = null))); };
  P.explicitOn = (id = P.pack) => !!(PACKS[id] && PACKS[id].explicit) && lsGet('voiceExplicit.' + id) === '1';
  P.setExplicit = (v, id = P.pack) => { if (!(PACKS[id] && PACKS[id].explicit)) return; lsSet('voiceExplicit.' + id, v ? '1' : '0');
    if (v && isPack(id)) warm();
    else { Q = Q.filter((x) => !x.explicit); if (cur && cur.explicit) { cut(); pump(); } }   // off: an 18+ line already queued or playing goes at once
    packUI(); sync(); };
  P.packTrip = () => { for (const id in PS) PS[id].used = {}; };   // a new trip: the first line of each kind is the mildest again
  // can this line be said for the real maneuver? Lines that name a direction, a distance or "now" / "soon" must match it.
  // skip: a line the app cannot back up (it names a traffic light, or offers a reroute the alert has no button for)
  const fits = (r, x) => !r.skip && (!r.dir || r.dir === x.dir) && r.dir !== 'both' &&
    (!r.ft || (x.ft != null && Math.abs(x.ft - r.ft) <= Math.max(75, r.ft * 0.3))) &&
    (r.when !== 'now' || (x.ft != null && x.ft <= 600)) && (r.when !== 'soon' || (x.ft != null && x.ft <= 2640));
  // the packs' rotation: filter by intensity and fit, never one of the last 3 of the category (the last 5 when it can),
  // start over when all were heard lately, and the mildest on the first use of a trip (random within the max after that)
  P.packPick = (cat, x = {}, id = P.pack) => {
    const st = ps(id), rows = st.man && st.man.categories[cat]; if (!rows) return null;
    // explicit lines: only with the 18+ switch on, and never the first line of its kind on a trip
    const L = levels(id), xo = P.explicitOn(id), lv = (r) => (r.explicit || r.intensity === 'explicit' ? L.length : r.intensity ? L.indexOf(r.intensity) : 0), max = L.indexOf(P.levelOf(id));
    const c = rows.filter((r) => ((r.explicit || r.intensity === 'explicit') ? xo : lv(r) >= 0 && lv(r) <= max) && fits(r, x)); if (!c.length) return null;
    const h = st.hist[cat] || (st.hist[cat] = []);
    let free = c.filter((r) => !h.slice(-3).includes(r.file));
    if (!free.length) { const last = h[h.length - 1]; h.length = 0; free = c.length > 1 ? c.filter((r) => r.file !== last) : c; }
    const fresh = free.filter((r) => !h.includes(r.file)); if (fresh.length) free = fresh;
    if (!st.used[cat]) { const lo = Math.min(...free.map(lv)); free = free.filter((r) => lv(r) === lo); }
    const r = free[Math.floor(Math.random() * free.length)];
    st.used[cat] = 1; h.push(r.file); if (h.length > 5) h.shift();
    return r;
  };
  // would the pack have a line of its own for this? (asks without touching the rotation)
  P.packCan = (g, id = P.pack) => { if (!g || !g.cat) return false; const st = ps(id), rows = st.man && st.man.categories[g.cat]; if (!rows) return false;
    const L = levels(id), xo = P.explicitOn(id), max = L.indexOf(P.levelOf(id)), lv = (r) => (r.intensity ? L.indexOf(r.intensity) : 0);
    return rows.some((r) => ((r.explicit || r.intensity === 'explicit') ? xo : lv(r) >= 0 && lv(r) <= max) && fits(r, g.x || {})); };
  // an OSRM step and the distance to it -> { cat, x } for a pack, or null (U-turns, roundabouts, forks, ramps on: standard)
  P.packNav = (step, meters, phase) => {
    if (!step || meters == null) return null;
    const m = step.mod || '', dir = /left/.test(m) ? 'left' : /right/.test(m) ? 'right' : null, ft = meters * 3.28084, x = { dir, ft };
    if (step.type === 'off ramp') return { cat: 'highway_exit', x };
    if (['turn', 'end of road'].includes(step.type) && dir && !/uturn/.test(m)) return { cat: (phase ? phase === 'now' : meters <= 45) ? 'turn_' + dir : 'countdown_to_turn', x };
    if (navBase(step) === 'continue_straight') return { cat: 'keep_straight', x };
    return null;
  };
  // app events with a pack category of their own (nav prompts, reroute, start and arrival pass o.cat from js/app.js)
  const CAT_OF = { traffic: () => 'traffic_alert', ride_started: () => (S.nav && S.target && S.target.kind !== 'leader' ? 'start_trip' : null) };
  function packSwap(it) {
    let g = it.o.cat || (it.k && CAT_OF[it.k] && CAT_OF[it.k]()); if (!g) return;
    if (typeof g === 'string') g = { cat: g, x: {} };
    if (g.cat === 'start_trip' && !it.o.preview) P.packTrip();
    const r = P.packPick(g.cat, g.x); if (!r) return;   // nothing fits: the standard English clip or line
    Object.assign(it, { k0: it.k, o0: it.o, k: r.file.replace(/\.mp3$/, ''), l: P.pack, text: r.text, explicit: !!(r.explicit || r.intensity === 'explicit'), o: Object.assign({}, it.o, { then: it.o.catThen }) });
  }
  P.setPack = (p) => { if (!PACKS[p]) return; if (p !== P.pack) { Q = []; if (cur && cur.prio < EMERGENCY) cut(); }   // the old voice stops mid-line: one voice from here on
    P.pack = p; lsSet('voicePack', p); if (isPack(p)) { P.packLoad(p); warm(); } P.warmVoice(); packUI(); sync(); };
  P.setLevel = (g) => { if (!levels().includes(g)) return; lsSet('voiceLevel.' + P.pack, g); sync(); };
  P.packPreview = async () => {
    if (phoneOnly()) { unlock(); return P.cue(null, 'Phone voice. I say everything, street names included.', { prio: 2, preview: true }); }
    if (!isPack(P.pack)) return false; unlock(); await P.packLoad(); ps().used.start_trip = 1;   // a random start_trip line, not only the mildest
    return P.cue(null, 'Voice pack ' + (PACKS[P.pack].name || P.pack), { cat: 'start_trip', prio: 2, preview: true }); };
  // Settings: one button per pack, the intensity picker for the chosen pack (hidden when it has one level), a preview
  function packUI() {
    const b = $('#st-vpack'); if (b && b.children.length !== Object.keys(PACKS).length) b.innerHTML = Object.keys(PACKS).map((id) => '<button type="button" data-p="' + id + '"><span class="vp-t">' + PACKS[id].label + '</span>' + (PACKS[id].desc ? '<small class="vp-d">' + PACKS[id].desc + '</small>' : '') + '</button>').join('');
    $$('#st-vpack button').forEach((x) => (x.onclick = () => { P.setPack(x.dataset.p); P.packPreview(); }));
    const L = levels(), g = $('#st-vlevel'); if (g && g.dataset.pack !== P.pack) { g.dataset.pack = P.pack; g.innerHTML = L.map((v) => '<button type="button" data-g="' + v + '">' + v.toUpperCase() + '</button>').join(''); $$('button', g).forEach((x) => (x.onclick = () => P.setLevel(x.dataset.g))); }
    const nm = (PACKS[P.pack].name || '').toUpperCase(), t = $('#st-vlevel-name'), pb = $('#st-vprev'); if (t) t.textContent = nm; if (pb) pb.textContent = 'PREVIEW ' + nm;
    // the 18+ switch (packs with explicit lines) and the EXPLICIT badge on the pack while it is on
    const xr = $('#st-vexplicit-row'), xc = $('#st-vexplicit'); if (xr) xr.hidden = !(PACKS[P.pack] && PACKS[P.pack].explicit); if (xc) xc.checked = P.explicitOn();
    $$('#st-vpack button').forEach((x) => { const on = P.explicitOn(x.dataset.p); let bd = $('.vx-badge', x);
      if (on && !bd) { bd = document.createElement('span'); bd.className = 'vx-badge'; bd.textContent = 'EXPLICIT'; x.appendChild(bd); } else if (!on && bd) bd.remove();
      x.setAttribute('aria-label', PACKS[x.dataset.p].label + (on ? ', explicit lyrics on' : '')); });
  }
  // EXPLICIT LYRICS (18+): turning it on asks first (in-app dialog); turning it off is instant
  const xov = $('#vx-ov'), xcb = $('#st-vexplicit');
  function xAsk() {
    if (!xov) return; xov.hidden = false; const no = $('#vx-no'); if (no) no.focus();
    const done = (yes) => { xov.hidden = true; document.removeEventListener('keydown', esc, true); if (yes) P.setExplicit(true); else packUI(); if (xcb) xcb.focus(); };
    const esc = (e) => { if (e.key === 'Escape') { e.preventDefault(); done(false); } else if (e.key === 'Tab') { const f = $$('button', xov), i = f.indexOf(document.activeElement); e.preventDefault(); f[(i + (e.shiftKey ? f.length - 1 : 1)) % f.length].focus(); } };
    document.addEventListener('keydown', esc, true);
    $('#vx-yes').onclick = () => done(true); $('#vx-no').onclick = () => done(false);
  }
  P.explicitAsk = xAsk;
  if (xcb) xcb.addEventListener('change', () => { if (xcb.checked) { xcb.checked = false; xAsk(); } else P.setExplicit(false); });
  Object.defineProperty(P, 'level', { get: () => P.levelOf(), enumerable: true });
  const pb = $('#st-vprev'); if (pb) pb.onclick = () => P.packPreview();
  if (isPack(P.pack)) P.packLoad();
  packUI(); sync(); P.warmVoice();

  /* ---------- ride watchers ---------- */
  const W = { rid: null, members: null, role: undefined, radius: null, batt: null, leadK: null, leadT: 0, target: null, driftFt: 0, driftT: 0, formT: 0 };
  P._w = W;
  const BATT = [[0.5, 'battery_50', 'Battery at fifty percent'], [0.3, 'battery_low', 'Battery low'], [0.2, 'battery_20', 'Battery at twenty percent'], [0.1, 'battery_10', 'Battery at ten percent. Charge your phone.']];
  function battery() {
    if (!S.tick || S.battery == null) { W.batt = null; return; }
    const b = S.battery; let hit = null;
    if (!W.batt) { W.batt = {}; for (const x of BATT) if (b <= x[0]) { W.batt[x[1]] = 1; hit = x; } if (hit && b > 0.2) hit = null; }   // already below a level when the ride opens: only the 20/10 % calls are worth hearing
    else for (const x of BATT) { if (b <= x[0] && !W.batt[x[1]]) { W.batt[x[1]] = 1; hit = x; } else if (b > x[0] + 0.05) W.batt[x[1]] = 0; }   // once per crossing; charging back up re-arms it
    if (hit) P.cue(hit[1], hit[2]);
  }
  function watch() {
    battery();
    const r = S.ride, me = S.user && S.user.id;
    if (!r || S.solo || !me) { W.rid = null; return; }
    if (W.rid !== r.id) { P.packTrip(); Object.assign(W, { rid: r.id, members: null, role: undefined, radius: r.radius_ft, leadK: null, target: null, driftFt: 0, formT: 0 }); }
    const mine = S.members.get(me);
    const leads = r.host_id === me || (mine && ['subhost', 'sweep'].includes(mine.role));
    // riders leaving: the leaders of the ride hear it (the same people who hear joins)
    const now = new Map(); for (const m of S.members.values()) now.set(m.user_id, { status: m.status, role: m.role });
    if (W.members && now.size) for (const [id, m0] of W.members) {
      if (id === me || m0.status === 'left' || m0.role === 'spectator') continue;
      const m1 = now.get(id); if ((!m1 || m1.status === 'left') && leads) P.cue('rider_left', first(id) + ' left the ride');
    }
    if (now.size) W.members = now;
    // my role was changed by the host: team lead (sub-officer) -> spearhead, sweep -> gatekeeper
    if (mine) {
      if (W.role !== undefined && mine.role !== W.role) { if (mine.role === 'subhost') P.cue('spearhead', 'You are now a team lead'); else if (mine.role === 'sweep') P.cue('gatekeeper', 'You are now the sweep'); }
      W.role = mine.role;
    }
    // the host changed the group radius during the ride
    if (r.status === 'live' && W.radius != null && r.radius_ft && r.radius_ft !== W.radius) P.cue(P.keyFt('group_radius', r.radius_ft), 'Group radius ' + r.radius_ft + ' feet');
    W.radius = r.radius_ft;
    // following the leader: the gap, when it changes (at most every 30 s)
    const T = S.target; if (T !== W.target) { W.target = T; W.leadK = null; W.leadT = 0; }
    if (T && T.kind === 'leader' && S.me) {
      const lp = V.posOf && V.posOf(V.leaderId()), d = lp && lp.lat != null ? dist(S.me, lp) : null, k = P.key('lead_distance', d), R = (r.radius_ft || 200) / 3.28084;
      if (d != null && d <= R && !S.left) { if (W.leadK !== 'form' && Date.now() - W.leadT > 30000) { W.leadK = 'form'; W.leadT = W.formT = Date.now(); P.cue('in_formation', P.line('in_formation')); } }
      else if (k && k !== W.leadK && Date.now() - W.leadT > 30000) { W.leadK = k; W.leadT = Date.now(); P.cue(k, 'Leader ' + spoken(d) + ' ahead.'); }
    }
    // riding in formation (inside the leader's radius, moving): a short reassurance every 10 minutes
    const lid = V.leaderId && V.leaderId();
    if (r.status === 'live' && S.me && lid && lid !== me && !(T && T.kind === 'leader')) {
      const lp = V.posOf && V.posOf(lid), d = lp && lp.lat != null ? dist(S.me, lp) : null, inF = d != null && d <= (r.radius_ft || 200) / 3.28084 && !S.left;
      if (!inF) W.formT = 0; else if (!W.formT) W.formT = Date.now(); else if ((S.me.speed || 0) > 2 && Date.now() - W.formT > 600000) { W.formT = Date.now(); P.cue('in_formation', P.line('in_formation')); }
    }
    // still drifting and the gap keeps growing: say the new distance (at most every 45 s)
    if (S.left && r.status === 'live' && S.me) {
      const lp = V.posOf && V.posOf(V.leaderId()), d = lp && lp.lat != null ? dist(S.me, lp) : null, k = P.key('drifting', d);
      if (k) { const ft = parseInt(k.split('_')[1], 10); if (ft > W.driftFt && Date.now() - W.driftT > 45000) P.cue(k, 'Still falling behind. Leader ' + spoken(d) + ' ahead.'); }
    } else W.driftFt = 0;
  }
  setInterval(() => { try { watch(); } catch (e) { console.warn('[piper] watch', e); } }, 1000);
})();
