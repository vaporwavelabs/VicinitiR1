/* ===== RIDANZA voice: ONE Piper voice says everything =====
   The rider picks a voice in Settings and hears that voice and no other, in every part of the app, until they change it.
   Every voice is a Piper voice. The phone's own text-to-speech is never used (js/voice.js only makes the chimes).

     STANDARD   recorded lines in the rider's language, audio/<language>/viciniti_<key>.mp3 (64 per language, made by
                viciniti_piper_multilang.py). Each language is one Piper voice:
                  Filipino  id_ID-news_tts-medium    Español  es_ES-sharvard-medium (speaker 0)    English  en_US-lessac-medium
     GEN Z      audio/genz/   (en_US-kusal-medium)   } recorded lines of their own for turns, traffic, start and arrival,
     G-THANG    audio/gthang/ (en_US-norman-medium)  } picked by intensity with a no-repeat rotation

   A line the voice has no recording of (a street name, a rider's name, a number, any other announcement) is MADE in the
   same voice by the speech service (api/tts.py, the same voice models) and kept on the phone. So:
     - one queue and one player for every spoken line. An emergency (SOS, medical, rider down, the crash countdown) cuts
       off anything less urgent and is heard through MUTE and the VOICE switch;
     - a voice never plays another voice's recording. With Gen Z or G-Thang the Standard recordings are not used: their
       lines are said in the chosen voice. An emergency is said in the chosen voice too;
     - the lines every ride needs (emergencies, the countdown, turn calls without a street name, the usual
       announcements) are fetched ahead and kept in their own store, so they play at once and with no signal;
     - when a line cannot be made (no signal and never heard before) the rider hears the same thing in fewer words from
       that store ("Left turn now." without the street), or only the chime. Never a second voice.
       The single exception: an emergency before the chosen voice was ever saved on this phone plays the Standard
       emergency recording, because an emergency is never silent;
     - Filipino and Español read the app's English sentences only where a translation is known (TR below); the rest of
       those sentences are not spoken in these two languages (names always are).
   The choice (voice, language, intensity, mute) is kept on this phone and follows the rider's account to a new phone.
   Also watches the ride for what has no single call site in app.js: riders leaving, my role changing, battery levels,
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
  const LANGS = { spanish: 'ESPAÑOL', english: 'ENGLISH' };   // (Filipino was taken out 2026-11-23; a phone that had it goes to English)
  const STATIC = ['sos', 'medical', 'rider_down', 'traffic', 'hazard', 'roll_call', 'in_vicinity', 'new_rider', 'rider_left', 'spearhead', 'gatekeeper', 'following',
    'ride_started', 'ride_paused', 'ride_resumed', 'battery_50', 'battery_low', 'battery_20', 'battery_10', 'ride_complete_1', 'ride_complete_2', 'ride_complete_3'];
  const TEMPLATES = ['turn_left', 'turn_right', 'continue_straight', 'lead_distance', 'group_radius', 'drifting'];
  const FT = [100, 250, 300, 500, 1000, 1500, 2500];
  const KEYS = STATIC.concat(...TEMPLATES.map((b) => FT.map((d) => b + '_' + d + 'ft')));
  const CACHE = 'viciniti-audio-v4';
  // 4 = SOS / medical / rider down (cuts everything off, the crash countdown too), 3 = crash countdown (js/safety.js),
  // 2 = alert, 1 = everything else, 0 = can wait. 3 and up are emergencies: always heard, MUTE cannot stop them.
  const PRIO = { sos: 4, medical: 4, rider_down: 4, hazard: 2, traffic: 2, roll_call: 2, rider_left: 2, battery_20: 2, battery_10: 2, drifting: 2, out_of_formation: 2, wave_hold: 2, ride_complete_1: 0, ride_complete_2: 0, ride_complete_3: 0 };
  const NAV = /^(turn_left|turn_right|continue_straight|lead_distance)_/;
  const prioOf = (k) => (k ? PRIO[k] ?? PRIO[k.replace(/_\d+ft$/, '')] ?? 1 : 1);
  const EMERGENCY = 3;   // SOS, medical, rider down, crash countdown: always heard, even with MUTE on or the VOICE switch off
  const P = window.Piper = { LANGS, KEYS, FT, CACHE, lang: LANGS[lsGet('voiceLang')] ? lsGet('voiceLang') : 'english', /* Standard English unless the rider picked another language */ muted: lsGet('voiceMute') === '1', missing: new Set(), clips: new Map() };
  const url = (k, l) => new URL((P.PACKS && P.PACKS[l] && l !== 'standard' ? 'audio/' + l + '/' + k : 'audio/' + (l || P.lang) + '/viciniti_' + k) + '.mp3', location.href).href;
  /* WHO SPEAKS. Each voice is one Piper voice model; the speech service makes any line in it.
     model: the name api/tts.py knows it by. Standard has one per language (the voices its recordings were made with). */
  const STD_MODEL = { spanish: 'sharvard', english: 'lessac' };
  const TTS_AT = { norman: 'api/tts', kusal: 'api/tts', lessac: 'api/tts2', newstts: 'api/tts2', sharvard: 'api/tts3', carrie: 'api/tts3', luanne: 'api/tts4', yelena: 'api/tts4', ryan: 'api/tts5' };   // five models do not fit in one function
  // levels: a pack's intensities, mildest first (one level: no intensity picker). level: the default.
  // explicit: the pack has 18+ lines (intensity 'explicit', from audio/<id>/explicit.json), off until the rider confirms 18+.
  const PACKS = P.PACKS = {
    standard: { label: 'STANDARD', name: 'Standard', desc: 'Recorded lines in Español or English. The same voice says street and rider names.' },
    genz: { label: 'GEN Z (ENGLISH)', name: 'Gen Z', levels: ['mild', 'medium', 'brainrot'], level: 'medium', model: 'kusal', desc: 'One voice for everything, street names included.' },   // voice en_US-kusal-medium
    gthang: { label: 'G-THANG (ENGLISH)', name: 'G-Thang', levels: ['hard'], explicit: true, model: 'norman', desc: 'One voice for everything, street names included.' },   // voice en_US-norman-medium
    gthangf: { label: 'G-THANG · HER (ENGLISH)', name: 'G-Thang Her', levels: ['hard'], explicit: true, model: 'carrie', desc: 'The G-Thang lines in a woman’s voice. One voice for everything, street names included.' },   // voice en_US-hfc_female-medium
    // plain: an English voice with no recordings of its own; every line is made in that voice by the speech service
    carrie: { label: 'CARRIE (ENGLISH)', name: 'Carrie', plain: true, model: 'carrie', desc: 'Female, American: bright and crisp. One voice for everything.' },   // en_US-hfc_female-medium
    luanne: { label: 'LUANNE (ENGLISH)', name: 'Luanne', plain: true, model: 'luanne', desc: 'Female, Scottish: light and gentle. One voice for everything.' },   // en_GB-alba-medium
    // style 'tac': the app's lines are reworded as short tactical radio calls (tac(), below); emergencies stay plain
    pathfinder: { label: 'PATHFINDER (ENGLISH)', name: 'Pathfinder', plain: true, style: 'tac', model: 'ryan', desc: 'Male, American. Tactical radio brevity: short, direct movement calls.' },   // en_US-ryan-medium
    yelena: { label: 'YELENA (ENGLISH)', name: 'Yelena', plain: true, model: 'yelena', desc: 'Female, British: formal and clear. One voice for everything.' },   // en_GB-southern_english_female-low
  };
  P.pack = PACKS[lsGet('voicePack')] ? lsGet('voicePack') : 'standard';
  P.model = () => (PACKS[P.pack] && PACKS[P.pack].model) || STD_MODEL[P.lang] || 'lessac';
  P.english = () => P.pack !== 'standard' || P.lang === 'english';   // can this voice read the app's English sentences?
  P.voiceName = () => (P.pack === 'standard' ? LANGS[P.lang] : (PACKS[P.pack].name || P.pack).toUpperCase());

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
  // Filipino and Español have recorded calls for left, right and straight only: exits, ramps and forks to a side use them too
  const looseKey = (step, meters) => {
    if (!step || /uturn/.test(step.mod || '') || /roundabout|rotary|arrive|depart/.test(step.type || '')) return null;
    const m = step.mod || '', base = /left/.test(m) ? 'turn_left' : /right/.test(m) ? 'turn_right' : navBase(step);
    return base && P.key(base, meters);
  };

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
  /* lines with no recording, in the rider's language (made in the Standard voice of that language; a clip with the same
     key in audio/<language>/, e.g. viciniti_in_formation.mp3, is played instead once it exists) */
  const LINES = {
    in_formation: { filipino: 'Nasa formation ka. Maganda ang takbo mo.', spanish: 'Estás en formación. Buen ritmo.', english: 'You’re in formation. Good pace.' },
    out_of_formation: { filipino: 'Wala ka sa formation. Habulin mo ang grupo.', spanish: 'Estás fuera de formación. Alcanza al grupo.', english: 'You’re out of formation. Close the gap.' },
    wave_hold: { filipino: 'Umalis na ang unang grupo. Hintayin ang inyong turno.', spanish: 'La primera ola ya salió. Espera tu turno.', english: 'Wave one is rolling out. Wait for your turn.' }
  };
  // in the language the chosen VOICE speaks (Gen Z and G-Thang are English voices, whatever the rider's language)
  P.line = (k) => (LINES[k] && (LINES[k][P.english() ? 'english' : P.lang] || LINES[k].english)) || '';
  // what a recorded key says, in English: for a voice that has no recording of it, when the caller gave no line
  const KEY_LINE = { sos: 'S O S.', medical: 'Medical emergency.', rider_down: 'Possible crash. Rider down.', traffic: 'Traffic ahead.', hazard: 'Hazard ahead.', roll_call: 'Roll call.', in_vicinity: 'You are in the vicinity.',
    new_rider: 'A new rider joined.', rider_left: 'A rider left the ride.', spearhead: 'You are now a team lead.', gatekeeper: 'You are now the sweep.', following: 'Tracking leader.', ride_started: 'Ride started.', ride_paused: 'Group stop.',
    ride_resumed: 'Rolling again.', battery_50: 'Battery at fifty percent.', battery_low: 'Battery low.', battery_20: 'Battery at twenty percent.', battery_10: 'Battery at ten percent. Charge your phone.', ride_complete: 'Ride complete.' };
  const KEY_FT = { turn_left: (n) => 'In ' + n + ' feet, turn left.', turn_right: (n) => 'In ' + n + ' feet, turn right.', continue_straight: (n) => 'Continue straight for ' + n + ' feet.', lead_distance: (n) => 'Leader ' + n + ' feet ahead.',
    group_radius: (n) => 'Group radius ' + n + ' feet.', drifting: (n) => 'Falling behind. Leader ' + n + ' feet ahead.' };
  const keyLine = (k) => { if (!k) return ''; const b = k.replace(/^ride_complete_\d$/, 'ride_complete'); if (KEY_LINE[b]) return KEY_LINE[b]; const m = /^([a-z_]+)_(\d+)ft$/.exec(k); return m && KEY_FT[m[1]] ? KEY_FT[m[1]](m[2]) : ''; };
  const EMERG = { sos: KEY_LINE.sos, medical: KEY_LINE.medical, rider_down: KEY_LINE.rider_down };   // the short form every voice keeps on the phone

  /* TR: the app's English sentences in Filipino and Español, for the Standard voices of those languages.
     [filipino, spanish]. A sentence that is not here is not spoken in those two languages (it used to be read by the
     phone's English voice). Written by the assistant: a native speaker should read them over. */
  const cap1 = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  const TL1 = ['', 'isa', 'dalawa', 'tatlo', 'apat', 'lima', 'anim', 'pito', 'walo', 'siyam', 'sampu'], TL11 = ['labing-isa', 'labindalawa', 'labintatlo', 'labing-apat', 'labinlima', 'labing-anim', 'labimpito', 'labingwalo', 'labinsiyam'],
    TL10 = ['', '', 'dalawampu', 'tatlumpu', 'apatnapu', 'limampu', 'animnapu', 'pitumpu', 'walumpu', 'siyamnapu'], TLX = ['', 'unang', 'ikalawang', 'ikatlong', 'ikaapat na', 'ikalimang'];
  // a number in Filipino words (the voice would read digits in its own language), and joined to what it counts: "limang minuto", "apat na minuto"
  const tlNum = (n) => { n = Math.round(n); if (!(n >= 1 && n <= 99)) return ''; if (n <= 10) return TL1[n]; if (n < 20) return TL11[n - 11]; const u = n % 10; return TL10[Math.floor(n / 10)] + (u ? '’t ' + TL1[u] : ''); };
  const tlOf = (n, what) => { const w = tlNum(n); return w ? w + (/[aeiou]$/.test(w) ? 'ng ' : /n$/.test(w) ? 'g ' : ' na ') + what : ''; };
  const TR = {
    'You have arrived at your destination': ['Nakarating ka na sa iyong destinasyon.', 'Has llegado a tu destino.'], 'Arrive at your destination': ['Nakarating ka na sa iyong destinasyon.', 'Has llegado a tu destino.'],
    'Route recalculated': ['Binago ang ruta.', 'Ruta recalculada.'], 'Leader is ready': ['Handa na ang lider.', 'El líder está listo.'],
    'Ready. Slide to start the ride': ['Handa na. I-slide para simulan ang biyahe.', 'Listo. Desliza para iniciar el viaje.'], 'Go': ['Larga!', '¡Vamos!'],
    'Systems online': ['Handa na ang sistema.', 'Sistema listo.'], 'Voice online': ['Bukas na ang boses.', 'Voz activada.'], 'Target cleared': ['Inalis ang destinasyon.', 'Destino eliminado.'],
    'New target from ride lead': ['May bagong destinasyon mula sa lider.', 'Nuevo destino del líder.'], 'Ride cancelled': ['Kinansela ang biyahe.', 'Viaje cancelado.'], 'Everyone made it': ['Nakarating ang lahat.', 'Llegaron todos.'],
    'One minute to roll out': ['Isang minuto na lang bago umalis.', 'Un minuto para salir.'], 'Simulation started. Riders are on the way': ['Nagsimula na ang simulation. Paparating na ang mga rider.', 'Simulación iniciada. Los motociclistas vienen en camino.'],
    'Weak signal ahead. Live tracking may drop': ['Mahina ang signal sa unahan. Maaaring maputol ang live tracking.', 'Señal débil más adelante. El seguimiento en vivo puede cortarse.']
  };
  const TR_RULES = [
    [/^(\d{1,2})$/, (m) => [tlNum(+m[1]) ? cap1(tlNum(+m[1])) + '.' : '', m[1]]],   // the countdown
    [/^Target acquired\..*Arrival in (\d+) minutes?\.$/, (m) => ['Nakatakda na ang destinasyon.' + (tlOf(+m[1], 'minuto') ? ' Darating sa loob ng ' + tlOf(+m[1], 'minuto') + '.' : ''), 'Destino fijado. Llegada en ' + m[1] + (m[1] === '1' ? ' minuto.' : ' minutos.')]],
    [/^Crash detected\. (Opening your emergency card|Sending S O S) in (\d+) seconds\. Tap I am OK to cancel\.$/, (m) => { const card = /card/.test(m[1]), t = tlOf(+m[2], 'segundo');
      return ['May natukoy na banggaan. ' + (card ? 'Bubuksan ang iyong emergency card' : 'Magpapadala ng S O S') + (t ? ' sa loob ng ' + t : '') + '. Pindutin ang OK para kanselahin.',
        'Choque detectado. ' + (card ? 'Abriendo tu tarjeta de emergencia' : 'Enviando S O S') + ' en ' + m[2] + ' segundos. Toca OK para cancelar.']; }],
    [/^Reminder\. (.+)$/, (m) => ['Paalala. ' + m[1], 'Recordatorio. ' + m[1]]],
    [/^(.+) is falling behind$/, (m) => [m[1] + ' ay napag-iiwanan.', m[1] + ' se está quedando atrás.']],
    [/^(.+) needs gas$/, (m) => ['Kailangan ni ' + m[1] + ' ng gasolina.', m[1] + ' necesita gasolina.']],
    [/^(.+) is pulling over$/, (m) => ['Tumatabi si ' + m[1] + '.', m[1] + ' se está orillando.']],
    [/^(.+) reports a hazard ahead$/, (m) => ['Nag-ulat si ' + m[1] + ' ng panganib sa unahan.', m[1] + ' reporta un peligro adelante.']],
    [/^(.+) says slow down$/, (m) => ['Sabi ni ' + m[1] + ', magdahan-dahan.', m[1] + ' dice que bajen la velocidad.']],
    [/^(.+) says wait for me$/, (m) => ['Sabi ni ' + m[1] + ', hintayin ninyo ako.', m[1] + ' dice: espérenme.']],
    [/^(.+) is lost$/, (m) => ['Naliligaw si ' + m[1] + '.', m[1] + ' está perdido.']],
    [/^(.+) has a mechanical issue$/, (m) => ['May sira ang motor ni ' + m[1] + '.', m[1] + ' tiene una falla mecánica.']],
    [/^(.+) is all good$/, (m) => ['Ayos na si ' + m[1] + '.', m[1] + ' está bien.']],
    [/U-turn/, () => ['Mag-U-turn.', 'Da vuelta en U.']],
    [/[Rr]oundabout, exit (\d+)/, (m) => [TLX[+m[1]] ? 'Sa rotonda, lumabas sa ' + TLX[+m[1]] + ' labasan.' : 'Pumasok sa rotonda.', 'En la rotonda, toma la salida ' + m[1] + '.']]
  ];
  const OWN = {}; for (const k in LINES) for (const l in LINES[k]) (OWN[l] || (OWN[l] = new Set())).add(LINES[k][l]);
  // the sentence in the language of the Standard voice (as it is, for English); '' when it has no translation
  P.tr = (m, l = P.lang) => {
    m = String(m == null ? '' : m).trim(); if (!m || l === 'english') return m;
    if (OWN[l] && OWN[l].has(m)) return m;   // already in that language
    const i = l === 'filipino' ? 0 : 1, e = TR[m] || TR[m.replace(/[.!]$/, '')]; if (e) return e[i];
    for (const [re, f] of TR_RULES) { const x = re.exec(m); if (x) return f(x)[i] || ''; }
    return '';
  };
  const sayable = (m) => (P.english() ? String(m == null ? '' : m) : P.tr(m));   // what the chosen voice can say for an English sentence
  addEventListener('online', () => { P.missing.clear(); try { P.warmVoice(); } catch (_) {} });   // back in range: fetch what this voice still lacks

  /* ---------- the player ---------- */
  const el = new Audio(); el.preload = 'auto';
  const on0 = Vo && Vo.voiceOn;   // the app's VOICE switch (Settings)
  const voiceOn = () => { try { return on0 ? on0() : true; } catch (_) { return true; } };
  let cur = null, Q = [], gen = 0, stopClip = null;
  const recent = new Map();
  // a sound that is about to be played must not be thrown out of memory in the meantime (lines are fetched ahead while it waits)
  const held = new Map();
  const hold = (u) => held.set(u, (held.get(u) || 0) + 1), drop = (u) => { const n = (held.get(u) || 1) - 1; if (n > 0) held.set(u, n); else held.delete(u); };
  const free = (u) => { if (u && el.src !== u && !held.has(u)) URL.revokeObjectURL(u); };
  function playSrc(src) {
    return new Promise((res) => {
      let done = false; const fin = (ok) => { if (done) return; done = true; clearTimeout(t); el.onended = el.onerror = null; stopClip = null; res(ok); };
      const t = setTimeout(() => fin(true), 20000);
      el.muted = false; el.volume = 1;
      el.onended = () => fin(true); el.onerror = () => fin(false); stopClip = () => { try { el.pause(); } catch (_) {} fin(true); };
      el.src = src; try { el.currentTime = 0; } catch (_) {}
      const p = el.play(); if (p && p.catch) p.catch((e) => { console.info('[piper] playback blocked: ' + e.name); fin(false); });
    });
  }
  // a line made in the chosen voice (the speech service, or this phone's copy of it). true when it was heard.
  // o.alt: the same thing in fewer words, which every voice keeps on the phone (a turn without its street name)
  async function speak(line, o, crit, alive, ring) {
    if (!line) return false;
    const must = crit || /^(turn|arrive|reroute)$/.test(o.pre || '');
    let src = null; urgent++;
    try { src = await ttsGet(line, o.wait || (crit ? 1500 : must ? 3500 : 9000), o.model); if (!src && o.alt && alive()) { src = await ttsGet(o.alt, 600); if (src) line = o.alt; } }
    finally { urgent--; }
    if (!src) { console.info('[piper] not on this phone and it could not be fetched, so not said: ' + line); return false; }
    if (!alive()) return false;
    hold(src);
    try { if (ring) await ring(o.pre); if (!alive()) return false; P.said.push(P.pack + ': ' + line); if (P.said.length > 40) P.said.shift(); return await playSrc(src); }
    finally { drop(src); }
  }
  // what the chosen voice says for a cue that has no recording in this voice
  /* PATHFINDER: the same information, said as a clipped tactical radio call. Movement first, then the detail; no filler.
     Distances stay in the rider's own units (the banner on screen shows the same numbers). SOS, medical and rider down
     are never reworded. Anything not listed here is said as written. */
  const TAC = { 'roll call': 'Pathfinder to all elements. Roll call. Sound off.', 'ride started': 'All elements, Oscar Mike.', 'group stop': 'All elements, halt. Hold position.', 'rolling again': 'Halt lifted. Oscar Mike.',
    'tracking leader': 'Lead element acquired. Tracking.', 'leader is ready': 'Lead is set. Stand by to step off.', 'ready. slide to start the ride': 'All elements set. Slide to step off.', 'systems online': 'Pathfinder online. Comms check good.',
    'target cleared': 'Objective scrubbed.', 'new target from ride lead': 'New objective from lead. Route updating.', 'route recalculated': 'Rerouting. New azimuth set.', 'you have arrived at your destination': 'Objective reached. Mission complete.',
    'everyone made it': 'All elements accounted for.', 'ride cancelled': 'Mission scrubbed. Stand down.', 'go': 'Step off.', 'you’re in formation. good pace': 'In formation. Hold your spacing.', 'you’re out of formation. close the gap': 'Out of formation. Close it up.',
    'weak signal ahead. live tracking may drop': 'Comms dead space ahead. Tracking may drop.', 'wave one is rolling out. wait for your turn': 'First element stepping off. Hold for your turn.', 'target acquired': 'Objective set. Route locked.', 'simulation started. riders are on the way': 'Exercise started. Elements inbound.' };
  const TACRX = [
    [/^in ([^,]+), (.+?)(?: onto | on to | on )(.+)$/i, (m) => m[1] + '. ' + cap1(m[2]) + ', ' + m[3]], [/^in ([^,]+), (.+)$/i, (m) => m[1] + '. ' + cap1(m[2])],
    [/^(.+?) (?:onto|on to) (.+)$/i, (m) => cap1(m[1]) + ', ' + m[2]],
    [/^(.+) fell behind\.?$/i, (m) => m[1] + ' is falling back. Check your six.'], [/^(.+) is back with the group\.?$/i, (m) => m[1] + ' has rejoined the element.'],
    [/^(.+) joined the ride.*$/i, (m) => m[1] + ' is on station.'], [/^(.+) is on the way\.?$/i, (m) => m[1] + ' is Oscar Mike.'], [/^(.+) is running late(.*)$/i, (m) => m[1] + ' is delayed' + m[2]],
    [/^(.+) can(?:'|’)t make it\.?$/i, (m) => m[1] + ' is a no-go.'], [/^(.+) checked in\.?$/i, (m) => m[1] + ' checked in. Good copy.'],
    [/^reminder\. (.+)$/i, (m) => 'Be advised. ' + m[1]], [/^group is spread out\. ?(.*)$/i, (m) => ('Formation is strung out. ' + m[1]).trim()],
    [/^weather advisory\. (.+)$/i, (m) => 'Weather advisory. Break. ' + m[1]], [/^(.+) reported ahead\.?$/i, (m) => 'Be advised. ' + m[1] + ' ahead.'], [/^pit stop\. ?(.*)$/i, (m) => ('Halt at the rally point. ' + m[1]).trim()] ];
  function tac(line) {
    const t = String(line || '').trim(); if (!t) return t;
    const k = t.toLowerCase().replace(/[.!]+$/, ''); if (TAC[k]) return TAC[k];
    for (const [rx, f] of TACRX) { const m = rx.exec(t); if (m) { const r = f(m); return /[.!?]$/.test(r) ? r : r + '.'; } }
    return t;
  }
  P.tac = tac;
  // keep that voice's server awake while it is the chosen one (a sleeping one takes up to 6 s for its first line)
  setInterval(() => { try { if (!(PACKS[P.pack] && PACKS[P.pack].plain) || document.visibilityState !== 'visible' || navigator.onLine === false || P.muted) return; fetch(new URL((TTS_AT[P.model()] || 'api/tts') + '?v=' + P.model() + '&t=ok&w=' + Date.now(), location.href).href, { cache: 'no-store' }).then(() => {}, () => {}); } catch (_) {} }, 240000);
  const textFor = (it) => (P.english() ? it.m || keyLine(it.k) : P.tr(it.m));
  async function run(it, g) {
    const crit = it.prio >= EMERGENCY, alive = () => g === gen && (crit || !P.muted);
    const std = P.pack === 'standard', eng = P.english();
    let rang = false;   // the chime in front of a line sounds once, whichever way the line ends up being said
    const ring = async (pre) => { if (rang || !pre) return; rang = true; const d = Vo && Vo.sfx ? Vo.sfx(pre) : 0; if (d) await wait(d * 1000); };
    const rec = async (k, l, tag) => {   // play a recording; true when it was heard
      const src = k ? await clip(k, l) : null; if (!src || !alive()) return false;
      hold(src);
      try { await ring(it.o.pre); if (!alive()) return false; P.log.push(tag); if (P.log.length > 40) P.log.shift(); return await playSrc(src); }
      finally { drop(src); }
    };
    // 1. Gen Z / G-Thang: the pack's own recorded line for this, then the extra (a street) in the same voice
    if (it.k0 !== undefined && it.l !== 'english') {
      if (await rec(it.k, it.l, it.l + '/' + it.k)) { if (alive() && it.o.then) await speak(it.o.then, { wait: 2500 }, crit, alive); return; }
      if (!alive()) return;
      Object.assign(it, { k: it.k0, o: it.o0, l: 'english' });   // its clip could not be played: the plain line, in the same voice
    }
    const o = it.o, line = PACKS[P.pack] && PACKS[P.pack].style === 'tac' && !crit ? tac(textFor(it)) : textFor(it);
    // 2. Standard: its own recording of this line (the same voice as everything else it says), then the name that goes
    //    with it. English says a turn in the banner's words instead, street included, and keeps the recording for step 4.
    const inWords = std && eng && !!o.nav && !!line;
    if (std && it.k && !inWords) {
      if (await rec(it.k, P.lang, it.k)) { const extra = o.then || (!eng && o.name) || ''; if (alive() && extra) await speak(extra, { wait: 2500 }, crit, alive); return; }
      if (!alive()) return;
    }
    // 3. the line, made in the chosen voice
    if (await speak(line, { pre: o.pre, alt: o.alt }, crit, alive, ring)) return;
    if (!alive()) return;
    // 3b. a voice with no recordings (Carrie, Luanne, Yelena, Pathfinder) whose line did not come in time (its server was
    //     asleep, or the signal is weak): the line is still said, by the Standard English voice, rather than not at all
    if (PACKS[P.pack] && PACKS[P.pack].plain) {
      if (it.k && await rec(it.k, 'english', 'standard:' + it.k)) return;
      if (!alive()) return;
      if (await speak(textFor(it), { pre: o.pre, wait: 2500, model: 'lessac' }, crit, alive, ring)) return;
      if (!alive()) return;
    }
    // 4. it could not be made (no signal, and never heard on this phone)
    if (inWords && it.k && await rec(it.k, P.lang, it.k)) return;   // English Standard: the recorded call for this distance
    if (crit && it.k && !std && EMERG[it.k]) {
      // an emergency is never silent: the short form this voice keeps on the phone, then the name
      if (await speak(EMERG[it.k], { wait: 500 }, crit, alive)) { if (alive() && o.then) await speak(o.then, { wait: 1200 }, crit, alive); return; }
      if (!alive()) return;
      // this voice was never saved on this phone: the Standard emergency recording in the rider's language
      if (await rec(it.k, P.lang, 'standard:' + it.k)) return;
    }
    if (alive()) await ring(o.pre);   // nothing could be said: the chime alone (the screen shows the rest)
  }
  async function pump() {
    if (cur || !Q.length) return;
    const it = Q.shift(); if (it.ttl && Date.now() - it.at > it.ttl) return pump();
    cur = it; const g = ++gen;
    try { await run(it, g); } catch (e) { console.warn('[piper]', e); }
    if (g === gen) { cur = null; setTimeout(pump, 120); }
  }
  function cut() { gen++; const c = cur; cur = null; if (stopClip) stopClip(); return c; }
  // k: the Standard recording for this (or null), m: the line in English, said by a voice that has no recording of it,
  // o: { prio, ttl, pre (chime before it), then (a name said after a recording), urgent,
  //      cat / catThen (a pack's own line for this, and what follows it), preview,
  //      nav: { step, meters, phase } for a turn call, alt (the call without its street), name (the street alone) }
  P.cue = (k, m, o = {}) => {
    // Filipino and Español say a turn with their recorded call for the nearest distance ("now" uses the shortest), then the street
    if (o.nav && P.pack === 'standard' && !P.english()) k = looseKey(o.nav.step, o.nav.phase === 'now' ? 30 : o.nav.meters);
    if (!k && !m) return false;
    const prio = o.prio ?? (k ? prioOf(k) : o.urgent ? 2 : 1), ttl = o.ttl ?? ((k && NAV.test(k)) || o.nav || (o.cat && o.cat.cat) ? 8000 : prio >= 3 ? 0 : 60000);
    if (prio < EMERGENCY && (P.muted || !voiceOn())) return false;   // MUTE and the VOICE switch never silence an emergency
    // one line once, even when two parts of the app report the same thing (the three ride-complete takes count as one)
    // (per voice: the sample a rider hears after switching voice is a new line, not a repeat)
    const sig = k ? P.voiceName() + ':' + k.replace(/^ride_complete_\d$/, 'ride_complete') + '|' + (o.then || o.name || '') : '|' + m;
    // a sample is a tap on a button: always played, never treated as a repeat
    if (!o.preview && ((cur && cur.sig === sig) || Q.some((x) => x.sig === sig) || Date.now() - (recent.get(sig) || 0) < 4000)) return false;
    const now = Date.now(); if (recent.size > 50) for (const [s, t] of recent) if (now - t > 4000) recent.delete(s);
    recent.set(sig, now);
    if (k && /^drifting_/.test(k)) { W.driftFt = parseInt(k.split('_')[1], 10); W.driftT = Date.now(); }
    if (o.preview) { Q = Q.filter((x) => !x.o.preview); if (cur && cur.o.preview) cut(); }   // tapping through voices: only the newest sample plays
    const extra = prio < EMERGENCY && P.pack !== 'standard' && !PACKS[P.pack].plain;   // Gen Z / G-Thang may have a line of their own (never for an emergency: that is said plainly)
    const it = { k, m, o, prio, ttl, at: Date.now(), sig, l: extra ? 'english' : null };
    if (extra) packSwap(it);
    if (cur && prio > cur.prio) { const c = cut(); if (c && c.prio >= 2) Q.push(c); }   // a cut-off alert plays again afterwards; a cut-off nav prompt is gone
    Q.push(it); Q.sort((a, b) => b.prio - a.prio || a.at - b.at); if (Q.length > 6) Q.length = 6;
    pump(); return true;
  };
  P.play = (k, o) => P.cue(k, null, o);
  // every other line the app speaks goes through the same queue, in the same voice
  P.say = (m, o = {}) => { const crit = (o.prio || 0) >= EMERGENCY; if (!m || (P.muted && !crit)) return false; return P.cue(null, m, o); };
  P.stop = () => { Q = []; cut(); };
  // MUTE / VOICE off: drop everything except an emergency, which keeps playing
  P.quiet = () => { Q = Q.filter((x) => x.prio >= EMERGENCY); if (!cur || cur.prio < EMERGENCY) { cut(); pump(); } };
  P.busy = () => !!cur || Q.length > 0;
  P.queue = () => [cur, ...Q].filter(Boolean).map((x) => x.k || x.m);   // what is playing, then what waits (for tests and the console)
  P.el = el; P.log = [];   // keys of the recordings played, newest last ('gthang/turn_left_01'; a Standard one is its key)
  P.said = [];             // lines made in the chosen voice (not recordings), newest last ('gthang: Left turn now.')

  /* ---------- lines made in the chosen voice (api/tts.py), kept on the phone ---------- */
  // Two stores. CORE: the lines every ride needs in the voice chosen now (never trimmed, so an emergency or a turn call is
  // there with no signal). The other: everything else that was ever said (street names, rider names), newest 320.
  const TTS_CACHE = 'viciniti-tts-v1', TTS_CORE = 'viciniti-tts-core-v1', TTS_REV = 1, TTS_KEEP = 320, CORE_KEEP = 360;
  const ttsMem = new Map();   // voice|text -> Promise<blob: URL | null>
  const core = new Set();     // the texts that belong in the CORE store, for the voice chosen now
  const ttsText = (t) => String(t == null ? '' : t).replace(/\s+/g, ' ').trim().slice(0, 160);
  const ttsUrl = (md, t) => new URL((TTS_AT[md] || 'api/tts') + '?v=' + md + '&r=' + TTS_REV + '&t=' + encodeURIComponent(t), location.href).href;
  // the line as a response: this phone's copy, else from the service (and then kept)
  async function ttsStore(md, t) {
    const u = ttsUrl(md, t); let cc = null, cg = null;
    try { if (window.caches) { cc = await caches.open(TTS_CORE); cg = await caches.open(TTS_CACHE); } } catch (_) {}
    let r = (cc && await cc.match(u)) || (cg && await cg.match(u)); if (r) return r;
    if (navigator.onLine === false) return null;
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 12000);
    try { r = await fetch(u, { signal: ctl.signal }); } finally { clearTimeout(to); }
    if (!okAudio(r)) return null;
    const c = core.has(t) ? cc : cg;
    if (c) { try { await c.put(u, r.clone()); if (c === cg) { const ks = await c.keys(); if (ks.length > TTS_KEEP) for (const k of ks.slice(0, ks.length - TTS_KEEP + 40)) await c.delete(k); } } catch (_) {} }
    return r;
  }
  // the line as audio in the chosen voice; null when it cannot be had (ms: how long the caller will wait)
  function ttsGet(text, ms, model) {
    const md = model || P.model(), t = ttsText(text); if (!md || !t) return Promise.resolve(null);
    const key = md + '|' + t;
    if (!ttsMem.has(key)) {
      ttsMem.set(key, ttsStore(md, t).then((r) => (r ? r.blob() : null)).then((b) => { if (!b) ttsMem.delete(key); return b ? URL.createObjectURL(b) : null; }, () => { ttsMem.delete(key); return null; }));
      if (ttsMem.size > 90) { const [k0, p0] = ttsMem.entries().next().value; ttsMem.delete(k0); p0.then(free); }
    } else { const p = ttsMem.get(key); ttsMem.delete(key); ttsMem.set(key, p); }
    const p = ttsMem.get(key); return ms ? Promise.race([p, wait(ms).then(() => null)]) : p;
  }
  // fetch lines ahead of time so they play the instant they are needed (and with no signal later).
  // One at a time: a burst would make the host start several copies of the service at once (each takes seconds to load
  // the voice), and a line that is needed NOW would wait behind them. It also stands aside while such a line is fetched.
  let preQ = [], preN = 0, urgent = 0;
  function prePump() {
    if (urgent > 0) return void setTimeout(prePump, 400);
    while (preN < 1 && preQ.length) { const [md, t] = preQ.shift(); if (md !== P.model()) continue;   // the rider changed voice since
      preN++; ttsStore(md, t).then(() => {}, () => {}).then(() => { preN--; prePump(); }); }
  }
  // lines: English sentences (said as they are by an English voice, in translation by Filipino / Español, dropped when
  // there is none). raw: names, said as they are by any voice.
  P.prefetch = (lines, raw) => {
    const md = P.model(); if (!md || navigator.onLine === false) return 0; let n = 0;
    for (const x of lines || []) { const t = ttsText(raw ? x : sayable(x)); if (t && !ttsMem.has(md + '|' + t) && !preQ.some((q) => q[0] === md && q[1] === t)) { preQ.push([md, t]); n++; } }
    if (preQ.length > 260) preQ = preQ.slice(-260); prePump(); return n;
  };
  // what every ride needs at once: emergencies first, then the countdown, the turn calls without a street name, the
  // usual announcements. Other files add their own with Piper.keep (the crash countdown, js/safety.js).
  const CORE = [EMERG.sos, EMERG.rider_down, EMERG.medical, '3', '2', '1', 'Go', '5', '4', 'You have arrived at your destination.', 'Route recalculated.', 'Ready. Slide to start the ride.', 'Ride started', 'Systems online.',
    'Roll call', 'Leader is ready', 'Rolling again', 'Group stop', 'Ride complete.', 'Everyone made it.', 'Tracking leader.', 'Target cleared.', 'New target from ride lead.', 'One minute to roll out.', LINES.in_formation.english, LINES.out_of_formation.english,
    'Falling behind', 'Group radius 300 feet', 'Group radius 200 feet', '10', '9', '8', '7', '6', 'Battery low', 'Battery at twenty percent', 'Battery at ten percent. Charge your phone.', 'Weak signal ahead. Live tracking may drop.', 'Voice online.'];
  const kept = [];
  // every maneuver the banner can show, as "… now." and "Prepare …" without a street: what a turn falls back to with no signal
  function navCore() {
    const U = window.NavUI; if (!U || !U.say) return [];
    const st = [['turn', 'left'], ['turn', 'right'], ['turn', 'slight left'], ['turn', 'slight right'], ['turn', 'sharp left'], ['turn', 'sharp right'], ['turn', 'uturn'], ['fork', 'left'], ['fork', 'right'], ['off ramp', 'right'], ['off ramp', 'left'],
      ['on ramp', 'right'], ['on ramp', 'left'], ['on ramp', ''], ['merge', 'left'], ['merge', 'right'], ['merge', ''], ['continue', 'straight']].map(([type, mod]) => ({ type, mod, name: '' }));
    for (let x = 1; x <= 4; x++) st.push({ type: 'roundabout', mod: '', exit: x, name: '' });
    const out = []; for (const s of st) { try { out.push(U.say(s, 'now'), U.say(s, 'prepare')); } catch (_) {} } return out;
  }
  P.coreLines = () => { const out = new Set(); for (const x of [...CORE, ...kept, ...navCore()]) { const t = ttsText(sayable(x)); if (t) out.add(t); } return [...out]; };
  async function coreTidy(md) {   // other voices' lines go first when the store is full
    try { if (!window.caches) return; const c = await caches.open(TTS_CORE), ks = await c.keys(); let over = ks.length - CORE_KEEP;
      for (const k of ks) { if (over <= 0) break; if (new URL(k.url).searchParams.get('v') !== md) { await c.delete(k); over--; } } } catch (_) {}
  }
  let warmT = 0;
  P.warmVoice = () => {
    const md = P.model(), ls = P.coreLines(); core.clear(); ls.forEach((t) => core.add(t));
    clearTimeout(warmT); warmT = setTimeout(() => { if (P.model() !== md) return; P.prefetch(ls, true); coreTidy(md); }, 1500);
  };
  // lines another file needs kept on the phone in the chosen voice (English sentences)
  P.keep = (lines) => { for (const x of lines || []) if (x && !kept.includes(x)) kept.push(x); P.warmVoice(); };
  // fetch every core line now and say how it went (SAVE VOICES OFFLINE)
  P.saveLines = async (onp) => {
    const md = P.model(), ls = P.coreLines(); ls.forEach((t) => core.add(t)); let ok = 0, n = 0;
    for (const t of ls) { let r = null; try { r = await ttsStore(md, t); } catch (_) {} if (r) ok++; n++; onp && onp(n, ls.length, ok); if (P.model() !== md) break; }
    return { ok, total: ls.length };
  };
  P.ttsGet = ttsGet;

  /* ---------- the choice is kept: on this phone, and with the rider's account ---------- */
  // On this phone: localStorage (voicePack, voiceLang, voiceLevel.<pack>, voiceMute), so it is the same voice on every
  // screen, after a restart, after an update and after signing out and in. With the account (js/app.js saves it in the
  // rider's sign-in record): a new phone or a reinstall starts with the voice the rider last chose.
  // The 18+ switch and MUTE stay with the phone they were set on.
  P.prefs = () => { const level = {}; for (const id in PACKS) if ((PACKS[id].levels || []).length > 1) level[id] = P.levelOf(id); return { pack: P.pack, lang: P.lang, level, at: +lsGet('voiceAt', 0) || 0 }; };
  let stampT = 0, adopting = false;
  function stamp() { if (adopting) return; lsSet('voiceAt', String(Date.now())); clearTimeout(stampT); stampT = setTimeout(() => { try { V.saveVoice && V.saveVoice(P.prefs()); } catch (_) {} }, 1500); }
  // the choice saved with the account: taken when it is newer than the one on this phone
  P.adopt = (v) => {
    if (!v || typeof v !== 'object' || !(+v.at > (+lsGet('voiceAt', 0) || 0))) return false;
    adopting = true;
    try { if (v.level && typeof v.level === 'object') for (const id in v.level) if (PACKS[id] && (PACKS[id].levels || []).includes(v.level[id])) lsSet('voiceLevel.' + id, v.level[id]);
      if (LANGS[v.lang] && v.lang !== P.lang) P.setLang(v.lang); if (PACKS[v.pack] && v.pack !== P.pack) P.setPack(v.pack);
      lsSet('voiceAt', String(+v.at)); sync(); }
    finally { adopting = false; }
    return true;
  };

  /* ---------- settings: voice, language, mute ---------- */
  // MUTE counts as the voice being off for the rest of the app too
  if (Vo) Vo.voiceOn = () => !P.muted && voiceOn();
  // a new voice from here on: the old one stops mid-line (never an emergency), and nothing queued for it is fetched
  const newVoice = () => { Q = Q.filter((x) => x.prio >= EMERGENCY); if (cur && cur.prio < EMERGENCY) cut(); preQ = []; P.warmVoice(); stamp(); };
  P.setMuted = (v) => { P.muted = !!v; lsSet('voiceMute', P.muted ? '1' : '0'); if (P.muted) P.quiet(); sync(); stamp(); };
  P.setLang = (l) => { if (!LANGS[l]) return; const ch = l !== P.lang; P.lang = l; lsSet('voiceLang', l); P.missing.clear(); if (ch && P.pack === 'standard') newVoice(); else stamp(); sync(); warm(); };
  const ORDER = Object.keys(LANGS);
  // every voice a rider can pick, in the order the menu key steps through them
  const ALL = ORDER.map((l) => ['standard', l]).concat(Object.keys(PACKS).filter((id) => id !== 'standard').map((id) => [id]));
  function sync() {
    const on = (b, v) => { b.classList.toggle('on', v); b.setAttribute('aria-pressed', v ? 'true' : 'false'); };   // the seg buttons are toggle buttons for screen readers too
    $$('#st-vlang button').forEach((b) => on(b, b.dataset.l === P.lang));
    const m = $('#st-vmute'); if (m) m.checked = P.muted;
    const k = $('#mn-mute'); if (k) { k.classList.toggle('on', P.muted); k.textContent = P.muted ? 'MUTED' : 'MUTE'; }
    const l = $('#mn-vlang'); if (l) { l.textContent = P.voiceName(); l.setAttribute('aria-label', 'Voice: ' + P.voiceName() + '. Tap for the next voice'); }
    const std = P.pack === 'standard';
    $$('#st-vpack button').forEach((b) => on(b, b.dataset.p === P.pack));
    $$('#st-vlevel button').forEach((b) => on(b, b.dataset.g === P.level));
    // the language belongs to Standard (Gen Z and G-Thang are English voices): its picker shows only there
    const lg = $('#st-vlang'), lgr = lg && (lg.closest('label') || lg); if (lgr) lgr.hidden = !std;
    const sa = $('#st-vsave-all'); if (sa) sa.hidden = !std;
    const lr = $('#st-vlevel-row'); if (lr) lr.hidden = std || levels().length < 2;
    const pr = $('#st-vprev-row'); if (pr) pr.hidden = std;
  }
  const sample = () => P.cue('roll_call', 'Roll call', { prio: 2, preview: true });
  // a short sample of the chosen voice (the TEST and VOICE keys, and after picking one)
  P.sample = () => { unlock(); return P.pack === 'standard' ? sample() : P.packPreview(); };
  $$('#st-vlang button').forEach((b) => (b.onclick = () => { P.setLang(b.dataset.l); unlock(); sample(); }));
  const mk = $('#st-vmute'); if (mk) mk.addEventListener('change', () => P.setMuted(mk.checked));
  const mm = $('#mn-mute'); if (mm) mm.onclick = () => { P.setMuted(!P.muted); try { V.toast(P.muted ? 'VOICE MUTED' : 'VOICE ON', 1400); } catch (_) {} };
  const ml = $('#mn-vlang'); if (ml) ml.onclick = () => {
    const i = ALL.findIndex((v) => v[0] === P.pack && (v[0] !== 'standard' || v[1] === P.lang)), nx = ALL[(i + 1) % ALL.length];
    if (nx[1]) { if (P.pack !== 'standard') P.setPack('standard'); P.setLang(nx[1]); } else P.setPack(nx[0]);
    try { V.toast('VOICE · ' + P.voiceName(), 1400); } catch (_) {} P.sample();
  };
  const sv = $('#st-voice'); if (sv) sv.addEventListener('change', () => { if (!sv.checked) P.quiet(); });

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
  const isPk = (l) => l !== 'standard' && !!PACKS[l] && !PACKS[l].plain;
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
  async function showSaved() { try { if (PACKS[P.pack] && PACKS[P.pack].plain) return note(P.voiceName() + ': every line is made in this voice the first time it is needed (that needs a signal) and then kept on this phone. SOS, medical and rider down fall back to the Standard recordings with no signal.'); const pk = isPk(P.pack), tot = pk ? packFiles(P.pack).length : KEYS.length, n = Math.min(tot, await P.saved(pk ? P.pack : P.lang));
    note(P.voiceName() + ': ' + n + ' of ' + tot + ' recordings saved on this phone' + (n < tot ? '. The rest need a signal the first time.' : '.')); } catch (_) {} }
  function saveBtn(id, all) {
    const b = $(id); if (!b) return;
    b.onclick = async () => {
      if (!navigator.onLine) return note('Connect to the internet to save the voice.');
      b.disabled = true; const langs = isPk(P.pack) ? [P.pack] : all ? ORDER.slice() : [P.lang];   // a pack: its own recordings; Standard: this language, or all three
      try { const r = await P.precache(langs, (n, t) => note('Saving recordings… ' + n + ' / ' + t));
        // and the lines this voice has no recording of, which every ride needs (made in the same voice)
        const r2 = await P.saveLines((n, t) => note('Saving this voice’s other lines… ' + n + ' / ' + t));
        note(r.ok + ' of ' + r.total + ' recordings and ' + r2.ok + ' of ' + r2.total + ' other lines saved for offline' + (r.miss ? ' · ' + r.miss + ' recordings not on the site yet' : '') + '.'); }
      finally { b.disabled = false; }
    };
  }
  saveBtn('#st-vsave', false); saveBtn('#st-vsave-all', true);
  // the chosen voice's recordings are saved quietly in the background; the Standard emergency recordings in the rider's
  // language are also decoded ahead (Standard plays them at once; for a pack they are the last resort, see run())
  function warm() {
    // one background save at a time (language, pack and 18+ changes can each ask for one)
    const go = () => { const ls = isPk(P.pack) ? [P.pack] : [P.lang]; if (navigator.onLine) warmQ = warmQ.then(() => P.precache(ls)).then(showSaved, () => {}); else showSaved(); ['sos', 'medical', 'rider_down'].forEach((k) => clip(k)); };
    'requestIdleCallback' in window ? requestIdleCallback(go, { timeout: 8000 }) : setTimeout(go, 3000);
  }
  let warmQ = Promise.resolve();
  setTimeout(warm, 4000);

  /* ---------- Gen Z and G-Thang: recorded lines of their own ---------- */
  // A pack is one line in PACKS (top of this file) plus audio/<id>/manifest.json and its clips (made by
  // viciniti_piper_packs.py --pack-id <id>), and its voice model in the speech service.
  const isPack = (id) => id !== 'standard' && !!PACKS[id] && !PACKS[id].plain;   // a voice with pack recordings of its own
  const PS = {}, ps = P.ps = (id = P.pack) => PS[id] || (PS[id] = { man: null, p: null, hist: {}, used: {} });
  const levels = (id = P.pack) => (PACKS[id] && PACKS[id].levels) || ['normal'];
  P.levelOf = (id = P.pack) => { const v = lsGet('voiceLevel.' + id), L = levels(id); return L.includes(v) ? v : (PACKS[id] && PACKS[id].level) || L[0]; };
  P.packLoad = (id = P.pack) => { if (!isPack(id)) return Promise.resolve(null); const st = ps(id);
    return st.p || (st.p = fetch(new URL('audio/' + id + '/manifest.json', location.href).href).then((r) => (r.ok ? r.json() : null)).then((m) => (st.man = m && m.categories ? m : null)).catch(() => (st.p = null))); };
  P.explicitOn = (id = P.pack) => !!(PACKS[id] && PACKS[id].explicit) && lsGet('voiceExplicit.' + id) === '1';
  P.setExplicit = (v, id = P.pack) => { if (!(PACKS[id] && PACKS[id].explicit)) return; lsSet('voiceExplicit.' + id, v ? '1' : '0'); stamp();
    if (v && isPack(id)) warm();
    else { Q = Q.filter((x) => !x.explicit); if (cur && cur.explicit) { cut(); pump(); } }   // off: an 18+ line already queued or playing goes at once
    packUI(); sync(); };
  P.packTrip = () => { for (const id in PS) PS[id].used = {}; };   // a new trip: the first line of each kind is the mildest again
  // can this line be said for the real maneuver? Lines that name a direction, a distance or "now" / "soon" must match it.
  // skip: a line the app cannot back up (it names a traffic light, or offers a reroute the alert has no button for)
  const fits = (r, x) => !r.skip && (!r.dir || r.dir === x.dir) && r.dir !== 'both' &&
    (!r.ft || (x.ft != null && Math.abs(x.ft - r.ft) <= Math.max(75, r.ft * 0.3))) &&
    (r.when !== 'now' || (x.ft != null && x.ft <= 600)) && (r.when !== 'soon' || (x.ft != null && x.ft <= 2640));
  /* NO REPEATS. A log of the last 4 pack lines said (P.phrases, newest last), whatever their kind. A line is never
     picked while it is in the log, nor one that shares a sentence with a line in the log ("Keep it clean." twice in a
     row is a repeat too). When every fitting line is ruled out, the plain instruction is said instead (null).
     Among the lines left: one not heard lately in its own category first, and the mildest on the first use of a trip. */
  P.phrases = [];
  const sents = (t) => String(t || '').toLowerCase().replace(/[’']/g, '').split(/[.!?…]+/).map((x) => x.replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean);
  P.packPick = (cat, x = {}, id = P.pack) => {
    const st = ps(id), rows = st.man && st.man.categories[cat]; if (!rows) return null;
    // explicit lines: only with the 18+ switch on, and never the first line of its kind on a trip
    const L = levels(id), xo = P.explicitOn(id), lv = (r) => (r.explicit || r.intensity === 'explicit' ? L.length : r.intensity ? L.indexOf(r.intensity) : 0), max = L.indexOf(P.levelOf(id));
    const c = rows.filter((r) => ((r.explicit || r.intensity === 'explicit') ? xo : lv(r) >= 0 && lv(r) <= max) && fits(r, x)); if (!c.length) return null;
    const said = new Set(P.phrases.map((q) => q.text.toLowerCase())), saidS = new Set([].concat(...P.phrases.map((q) => sents(q.text))));
    let free = c.filter((r) => !said.has(String(r.text).toLowerCase()) && !sents(r.text).some((t) => saidS.has(t)));
    if (!free.length) free = c.filter((r) => !said.has(String(r.text).toLowerCase()));
    if (!free.length) return null;   // all of them were among the last 4: the plain line, in the same voice
    const h = st.hist[cat] || (st.hist[cat] = []);
    const fresh = free.filter((r) => !h.includes(r.file)); if (fresh.length) free = fresh;
    if (!st.used[cat]) { const lo = Math.min(...free.map(lv)); free = free.filter((r) => lv(r) === lo); }
    const r = free[Math.floor(Math.random() * free.length)];
    st.used[cat] = 1; h.push(r.file); if (h.length > 5) h.shift();
    P.phrases.push({ text: r.text, file: r.file, pack: id, cat, at: Date.now() }); if (P.phrases.length > 4) P.phrases.shift();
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
    const r = P.packPick(g.cat, g.x); if (!r) return;   // nothing fits: the plain line, in the same voice
    Object.assign(it, { k0: it.k, o0: it.o, k: r.file.replace(/\.mp3$/, ''), l: P.pack, text: r.text, explicit: !!(r.explicit || r.intensity === 'explicit'), o: Object.assign({}, it.o, { then: it.o.catThen }) });
  }
  P.setPack = (p) => { if (!PACKS[p]) return; const ch = p !== P.pack;
    P.pack = p; lsSet('voicePack', p); if (ch) newVoice(); else stamp(); if (isPack(p)) P.packLoad(p); warm(); packUI(); sync(); };
  P.setLevel = (g) => { if (!levels().includes(g)) return; lsSet('voiceLevel.' + P.pack, g); sync(); stamp(); };
  P.packPreview = async () => {
    if (!isPack(P.pack)) return sample(); unlock(); await P.packLoad(); ps().used.start_trip = 1;   // a random start_trip line, not only the mildest
    return P.cue(null, 'Voice pack ' + (PACKS[P.pack].name || P.pack), { cat: 'start_trip', prio: 2, preview: true }); };
  // Settings: one button per pack, the intensity picker for the chosen pack (hidden when it has one level), a preview
  function packUI() {
    const b = $('#st-vpack'); if (b && !b.dataset.built) { b.dataset.built = '1'; b.innerHTML = Object.keys(PACKS).map((id) => '<button type="button" data-p="' + id + '"><span class="vp-t">' + PACKS[id].label + '</span>' + (PACKS[id].desc ? '<small class="vp-d">' + PACKS[id].desc + '</small>' : '') + '</button>').join(''); }
    $$('#st-vpack button').forEach((x) => (x.onclick = () => { P.setPack(x.dataset.p); P.sample(); }));
    const L = levels(), g = $('#st-vlevel'); if (g && g.dataset.pack !== P.pack) { g.dataset.pack = P.pack; g.innerHTML = L.map((v) => '<button type="button" data-g="' + v + '">' + v.toUpperCase() + '</button>').join(''); $$('button', g).forEach((x) => (x.onclick = () => P.setLevel(x.dataset.g))); }
    const nm = (PACKS[P.pack].name || '').toUpperCase(), t = $('#st-vlevel-name'), pb = $('#st-vprev'); if (t) t.textContent = nm; if (pb) pb.textContent = 'PREVIEW ' + nm;
    // the 18+ switch (packs with explicit lines) and the EXPLICIT badge on the pack while it is on
    const xr = $('#st-vexplicit-row'), xc = $('#st-vexplicit'); if (xr) xr.hidden = !(PACKS[P.pack] && PACKS[P.pack].explicit); if (xc) xc.checked = P.explicitOn();
    const xn = $('#st-vexplicit-note'); if (xn && xr) xn.hidden = xr.hidden;   // its note goes with it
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
  try { if (V.voiceSaved) P.adopt(V.voiceSaved()); } catch (_) {}   // signed in before this file loaded: the account's choice, if newer

  /* ---------- ride watchers ---------- */
  const W = { rid: null, members: null, names: '', role: undefined, radius: null, batt: null, leadK: null, leadT: 0, target: null, driftFt: 0, driftT: 0, formT: 0 };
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
      const m1 = now.get(id); if ((!m1 || m1.status === 'left') && leads) P.cue('rider_left', first(id) + ' left the ride', { then: first(id) });
    }
    if (now.size) W.members = now;
    // the riders' names (and the emergency lines that carry them) are fetched ahead in the chosen voice
    if (now.size) { const nm = [...now.keys()].filter((id) => id !== me).map((id) => { try { return String(V.nameOf(id) || ''); } catch (_) { return ''; } }).filter((n) => n && n !== 'Rider').slice(0, 12), sg = P.model() + '|' + nm.join('|');
      if (sg !== W.names) { W.names = sg; P.prefetch(nm.concat(nm.map((n) => n.split(' ')[0])), true); if (P.english()) P.prefetch([].concat(...nm.map((n) => ['S O S from ' + n, 'Possible crash. ' + n + ' may be down']))); } }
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
