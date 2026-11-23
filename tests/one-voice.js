// ONE VOICE: the rider hears the Piper voice they chose and no other, in every part of the app, until they change it.
//   - every voice is a Piper voice; the phone's own text-to-speech is never used (its styles and the PHONE VOICE pack are gone)
//   - G-Thang / Gen Z: the pack's recordings, and every other line made in the SAME voice by the speech service (api/tts.py)
//   - Standard: the recorded lines in the rider's language, and names (and, in English, every other line) in the same voice
//   - emergencies are said in the chosen voice too; with no signal a line falls back to fewer words in the same voice, or the chime
//   - the choice is kept on the phone and with the rider's account
// Phone-size touch screen, backend mocked. The speech service is a stand-in that answers with a short tone and records
// what it was asked to say (tests/_phone.js); the real service is checked against the live site by tests/full.js.
const H = require('./_phone.js'); const fs = require('fs'), path = require('path');
const results = []; const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail) : '')); };
const ROOT = process.env.VICINITI_ROOT || path.join(__dirname, '..');
const pick = (pack, lang = 'english') => async (ctx) => { await ctx.addInitScript(([p, l]) => { try { if (!localStorage.getItem('t-set')) { localStorage.setItem('t-set', '1'); if (p) localStorage.setItem('voicePack', p); if (l) localStorage.setItem('voiceLang', l); localStorage.setItem('crashDetect', '0'); } } catch (_) {} }, [pack, lang]); };
// record who says what: a recording (which voice), a line made in the chosen voice, the phone's own voice (must never happen), a chime
const EARS = () => { window.__h = []; window.__c = [];
  const lp = Piper.log.push.bind(Piper.log); Piper.log.push = (k) => { window.__h.push((/^(genz|gthang)\//.test(k) ? 'pack:' : /^standard:/.test(k) ? 'lastresort:' : 'standard:') + k.replace(/^standard:/, '')); return lp(k); };
  const sp = Piper.said.push.bind(Piper.said); Piper.said.push = (k) => { window.__h.push('made:' + k); return sp(k); };
  if (window.speechSynthesis) { try { speechSynthesis.speak = (u) => { window.__h.push('phone:' + (u && u.text)); }; } catch (_) {} try { Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: function (t) { window.__h.push('phone:' + t); this.text = t; } }); } catch (_) {} }
  const sf = Voice.sfx; Voice.sfx = (n) => { window.__c.push(n); return sf(n); }; };
const RIDE = () => { const S = __V.S, me = S.user.id; S.demo = false; S.sim = null; S.solo = false;
  S.ride = { id: '22222222-2222-4222-8222-222222222222', name: 'Kanto Boys Run', code: 'KNT1', host_id: me, status: 'live', radius_ft: 300, meeting_lat: 32.6401, meeting_lng: -116.9716, meeting_label: 'South Bay Expressway' };
  S.members.clear(); S.members.set(me, { user_id: me, role: 'host', status: 'synced', profile: { display_name: 'Tess' } }); __V.startRideUI(); };
const DRIVE = ([sq, st, nx]) => { const S = __V.S; let n = 0; S.target = { lat: 32.70, lng: -116.97, label: 'TEST', kind: 'search' }; S.navLast = Date.now(); S.navPreK = null;
  S.nav = { rt: { direct: false, steps: [st, nx || { type: 'arrive', mod: '', name: '' }] }, i: 0, update: () => Object.assign({ step: st, remaining: 5000, eta: 300, off: false, arrived: false, street: '' }, sq[n] ? sq[n++] : { prompt: null, phase: null, toNext: 20 }) }; };
const noPhone = (h) => !h.some((x) => /^phone:/.test(x));

(async () => {
  /* ---------- the speech service is part of the site: five Piper voices ---------- */
  const vj = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8')), fns = vj.functions || {}, py = fs.readFileSync(path.join(ROOT, 'api', 'tts.py'), 'utf8');
  const size = (f) => { try { return fs.statSync(path.join(ROOT, 'api', f)).size; } catch (_) { return 0; } };
  check('the speech service ships with the site: api/tts.py and the five voice models it speaks with (the voices every recording was made with)',
    /class handler\(BaseHTTPRequestHandler\)/.test(py) && ['norman', 'kusal', 'lessac', 'newstts', 'sharvard'].every((v) => new RegExp("'" + v + "': \\{").test(py)) && size('_tts/norman.onnx') > 5e7 && size('_tts/kusal.onnx') > 5e7 && size('_tts2/lessac.onnx') > 5e7 && size('_tts2/newstts.onnx') > 5e7 && size('_tts3/sharvard.onnx') > 5e7 &&
    size('_tts/espeak-ng-data/en_dict') > 1e4 && size('_tts/espeak-ng-data/es_dict') > 1e4 && size('_tts/espeak-ng-data/id_dict') > 1e4 && /sherpa-onnx==/.test(fs.readFileSync(path.join(ROOT, 'requirements.txt'), 'utf8')));
  const fnOk = (f, mine, others) => { const c = fns[f] || {}; return !!c.includeFiles && c.includeFiles.includes(mine) && others.every((x) => (c.excludeFiles || '').includes(x)); };
  check('five models do not fit in one function: three functions, each carrying its own models and leaving the others out', fnOk('api/tts.py', 'api/_tts/', ['api/_tts2/', 'api/_tts3/']) && fnOk('api/tts2.py', 'api/_tts2/', ['api/_tts/*.onnx', 'api/_tts3/']) && fnOk('api/tts3.py', 'api/_tts3/', ['api/_tts/*.onnx', 'api/_tts2/']) &&
    [['_tts', ['_tts/norman.onnx', '_tts/kusal.onnx']], ['_tts2', ['_tts2/lessac.onnx', '_tts2/newstts.onnx']], ['_tts3', ['_tts3/sharvard.onnx']]].every(([, fs2]) => fs2.reduce((t, f) => t + size(f), 0) < 200e6) && /tts\.py/.test(fs.readFileSync(path.join(ROOT, 'api', 'tts2.py'), 'utf8')) && /tts\.py/.test(fs.readFileSync(path.join(ROOT, 'api', 'tts3.py'), 'utf8')), Object.keys(fns));
  check('it only takes short plain text, and its answers can be kept for good by phones and the CDN', /MAX_CHARS = 160/.test(py) && /immutable/.test(py) && /unknown voice/.test(py));

  /* ---------- no phone voice is left in the app ---------- */
  const js = fs.readdirSync(path.join(ROOT, 'js')).filter((f) => f.endsWith('.js')), html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const uses = js.filter((f) => /speechSynthesis\s*\.|new SpeechSynthesisUtterance|speechSynthesis\.speak/.test(fs.readFileSync(path.join(ROOT, 'js', f), 'utf8')));
  check('nothing in the app can use the phone’s own voice: no file calls the phone’s speech engine, and the old voice-style files are gone', uses.length === 0 && !js.includes('voice-tts.js') && !js.includes('westcoast.js') && !/voice-tts|westcoast/.test(html + sw) && !/st-vstyle/.test(html), { uses });

  /* ================= G-THANG: one voice ================= */
  let { b, ctx, pg, errs, db } = await H.open({ before: pick('gthang') });
  let E = (f, a) => pg.evaluate(f, a);
  let heard = () => E(() => window.__h.slice()), clear = () => E(() => { window.__h.length = 0; window.__c.length = 0; Piper.stop(); });
  let until = async (re, ms = 9000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const h = await heard(); if (h.some((x) => re.test(x))) return h; await pg.waitForTimeout(150); } return heard(); };
  let nud = 0; let fixes = async (n) => { for (let i = 0; i < n; i++) { nud++; await ctx.setGeolocation({ latitude: 32.6401 + nud * 0.000004, longitude: -116.9716 }); await pg.waitForTimeout(700); } };
  const drive = (seq, step, next) => E(DRIVE, [seq, step, next]);
  await E(EARS); await E(RIDE); await pg.waitForTimeout(3500);
  const ui = await E(() => ({ packs: Object.keys(Piper.PACKS), btns: [...document.querySelectorAll('#st-vpack button')].map((x) => x.dataset.p), style: !!document.querySelector('#st-vstyle'), wc: !!document.querySelector('#st-wcv'), speakIsPiper: typeof Voice.speak === 'function' && !('style' in Voice) }));
  check('Settings offers Piper voices only: STANDARD, GEN Z, G-THANG, CARRIE, LUANNE, PATHFINDER, YELENA. No PHONE VOICE, no voice styles', ui.packs.join() === 'standard,genz,gthang,carrie,luanne,pathfinder,yelena' && ui.btns.join() === 'standard,genz,gthang,carrie,luanne,pathfinder,yelena' && !ui.style && !ui.wc && ui.speakIsPiper, ui);
  const m0 = await E(() => ({ pack: Piper.pack, model: Piper.model() }));
  check('G-Thang is the voice model "norman", so it can say anything', m0.pack === 'gthang' && m0.model === 'norman', m0);
  await pg.waitForFunction(() => true, null, { timeout: 1000 }); for (let i = 0; i < 40 && db.tts.length < 60; i++) await pg.waitForTimeout(300);
  const warm = db.tts.map((x) => x.t);
  check('choosing it fetches what every ride needs ahead of time, in that voice: emergencies first, the countdown, the turn calls, the crash warning',
    ['S O S.', 'Possible crash. Rider down.', 'Medical emergency.', '3', '2', '1', 'Go', 'Left turn now.', 'Right turn now.', 'Prepare for a left turn.', 'You have arrived at your destination.', 'Crash detected. Sending S O S in 30 seconds. Tap I am OK to cancel.'].every((t) => warm.includes(t)) && warm[0] === 'S O S.' && db.tts.every((x) => x.v === 'norman' && x.at === '/api/tts'), warm.length + ' lines');

  await clear(); await E(() => __V.say('Target cleared.')); let h = await until(/Target cleared/);
  check('a plain app line ("Target cleared.") is said in the chosen voice', h.join() === 'made:gthang: Target cleared.', h);
  await clear(); await E(() => __V.cue('rider_left', 'Kai left the ride')); h = await until(/Kai left/);
  check('an announcement that has a STANDARD recording ("rider left") is never played in that other voice: its line is said in the chosen voice', h.join() === 'made:gthang: Kai left the ride', h);
  await clear(); await E(() => Piper.play('roll_call')); h = await until(/Roll call/);
  check('even when the app gives only the recording’s key and no words, the chosen voice says it ("Roll call.")', h.join() === 'made:gthang: Roll call.', h);
  await clear(); await E(() => { __V.say('3'); __V.say('2'); __V.say('1'); __V.say('Go'); }); await pg.waitForTimeout(4500); h = await heard();
  check('the roll-out countdown is in the same voice, in order', h.join() === 'made:gthang: 3,made:gthang: 2,made:gthang: 1,made:gthang: Go', h);

  /* ---------- turns, with street names ---------- */
  const left = { type: 'turn', mod: 'left', name: 'Olympic Pkwy' };
  await clear(); db.tts.length = 0;
  await drive([{ prompt: null, phase: null, toNext: 900 }], left, { type: 'turn', mod: 'right', name: 'E Palomar St' }); await fixes(2); await pg.waitForTimeout(1200);
  const ahead = db.tts.map((x) => x.t);
  check('the street names of the next two turns are fetched ahead, said in full ("Olympic Pkwy" as "Olympic Parkway")', ahead.includes('On Olympic Parkway.') && ahead.includes('On East Palomar Street.'), ahead);
  await clear();
  await drive([{ prompt: 'x', phase: 'far', toNext: 300 }, { prompt: 'x', phase: 'prepare', toNext: 150 }, { prompt: 'x', phase: 'now', toNext: 35 }], left); await fixes(1);
  h = await until(/Olympic Parkway/, 9000); const far = h.slice();
  check('the early call-out is one voice: G-Thang’s own recorded line for the turn, then the street name in the same voice', far.length >= 2 && /^pack:gthang\/countdown_to_turn_/.test(far[0]) && far[1] === 'made:gthang: On Olympic Parkway.' && far.every((x) => /^pack:gthang\/|^made:gthang: /.test(x)), far);
  await clear(); await fixes(1); h = await until(/Olympic Parkway/, 14000);   // the pack's own line runs a few seconds; the street follows it
  check('at 500 feet too: the pack’s line and the street, or the whole sentence, always in the one voice', h.length >= 1 && h.every((x) => /^pack:gthang\/|^made:gthang: /.test(x)) && h.some((x) => /Olympic Parkway/.test(x)), h);
  await clear(); await fixes(1); h = await until(/^pack:gthang\/turn_left_|Left turn now/, 9000);
  check('at the turn: G-Thang’s recorded "turn left" line (no street, there is no time for one)', h.length === 1 && /^pack:gthang\/turn_left_/.test(h[0]), h);
  await clear(); await drive([{ prompt: 'x', phase: 'prepare', toNext: 150 }], { type: 'roundabout', mod: 'right', exit: 2, name: 'CA 125' }); await fixes(1); h = await until(/roundabout/i, 9000);
  check('a roundabout (the pack has no line for it) is said whole in the same voice: "…exit 2 on Highway 125."', h.length === 1 && h[0] === 'made:gthang: Prepare for the roundabout, exit 2 on Highway 125.', h);
  await E(() => __V.setTarget(null)); await pg.waitForTimeout(400);

  /* ---------- emergencies: the chosen voice too ---------- */
  await clear(); await E(() => __V.cue('sos', 'S O S from Rico', { then: 'Rico' })); h = await until(/S O S/, 9000); await pg.waitForTimeout(1200); h = await heard();
  check('an SOS is said in the chosen voice ("S O S from Rico"), not in the Standard recorded voice', h.join() === 'made:gthang: S O S from Rico', h);
  await clear(); await E(() => { Piper.setMuted(true); __V.say('Target cleared.'); __V.cue('rider_down', 'Possible crash. Rico may be down', { then: 'Rico' }); __V.say('Crash detected. Sending S O S in 30 seconds. Tap I am OK to cancel.', { prio: 3 }); }); await pg.waitForTimeout(3500); h = await heard();
  check('with MUTE on an ordinary line is not said, but rider down and the crash warning still are, in the chosen voice', h.includes('made:gthang: Possible crash. Rico may be down') && h.includes('made:gthang: Crash detected. Sending S O S in 30 seconds. Tap I am OK to cancel.') && !h.some((x) => /Target cleared/.test(x)) && h.every((x) => /^made:gthang: /.test(x)), h);
  await E(() => Piper.setMuted(false));

  /* ---------- changing the voice changes all of it ---------- */
  await clear(); db.tts.length = 0; await E(() => Piper.setPack('genz')); await pg.waitForTimeout(1200); await clear();
  await E(() => __V.say('Rolling again')); h = await until(/Rolling again/);
  check('switching to GEN Z switches the one voice (kusal): lines are now made in that voice', h.join() === 'made:genz: Rolling again' && (await E(() => Piper.model())) === 'kusal' && db.tts.length > 0 && db.tts.every((x) => x.v === 'kusal' && x.at === '/api/tts'), h);
  check('nothing was said by the phone’s own voice at any point, and no page errors', noPhone(await E(() => window.__all || window.__h)) && errs.length === 0, errs); await b.close();

  /* ================= STANDARD: the recorded voice says the names too ================= */
  ({ b, ctx, pg, errs, db } = await H.open({ before: pick('standard', 'english') })); E = (f, a) => pg.evaluate(f, a);
  heard = () => E(() => window.__h.slice()); clear = () => E(() => { window.__h.length = 0; window.__c.length = 0; Piper.stop(); });
  until = async (re, ms = 9000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const h2 = await heard(); if (h2.some((x) => re.test(x))) return h2; await pg.waitForTimeout(150); } return heard(); };
  nud = 0; fixes = async (n) => { for (let i = 0; i < n; i++) { nud++; await ctx.setGeolocation({ latitude: 32.6401 + nud * 0.000004, longitude: -116.9716 }); await pg.waitForTimeout(700); } };
  const drive2 = (seq, step, next) => E(DRIVE, [seq, step, next]);
  await E(EARS); await E(RIDE); await pg.waitForTimeout(3000);
  check('Standard English is the voice model its recordings were made with ("lessac"), served by the second function', (await E(() => Piper.model())) === 'lessac' && db.tts.length > 0 && db.tts.every((x) => x.v === 'lessac' && x.at === '/api/tts2'), db.tts.length);
  await clear(); await E(() => __V.cue('rider_left', 'Kai left the ride', { then: 'Kai' })); h = await until(/made:standard: Kai/, 9000);
  check('a recorded line plays, then the rider’s name in the SAME voice (it used to be the phone’s voice)', h.join() === 'standard:rider_left,made:standard: Kai', h);
  await clear(); await E(() => __V.say('Target cleared.')); h = await until(/Target cleared/);
  check('a line with no recording is made in the Standard voice', h.join() === 'made:standard: Target cleared.', h);
  await clear(); await drive2([{ prompt: 'x', phase: 'prepare', toNext: 150 }], left); await fixes(1); h = await until(/Olympic/, 9000);
  check('a turn is said in the banner’s words, street included: "Prepare for a left turn on Olympic Parkway."', h.join() === 'made:standard: Prepare for a left turn on Olympic Parkway.', h);
  await E(() => __V.setTarget(null)); await pg.waitForTimeout(300);
  await clear(); await E(() => __V.cue('sos', 'S O S from Rico', { then: 'Rico' })); h = await until(/made:standard: Rico/, 9000);
  check('an SOS: the recorded emergency line at once, then the name in the same voice', h.join() === 'standard:sos,made:standard: Rico', h);

  // Filipino: its own voice model, recorded turn calls plus the street, translations where there is one, silence (never English in another voice) where there is none
  await clear(); db.tts.length = 0; await E(() => Piper.setLang('filipino')); await pg.waitForTimeout(2500);
  const fil = await E(() => ({ model: Piper.model(), core: Piper.coreLines() }));
  check('Standard Filipino is the voice model its recordings were made with ("newstts"); what it keeps ready is in Filipino', fil.model === 'newstts' && db.tts.length > 0 && db.tts.every((x) => x.v === 'newstts' && x.at === '/api/tts2') && fil.core.includes('Tatlo.') && fil.core.includes('Nakarating ka na sa iyong destinasyon.') && !fil.core.some((t) => /Left turn|arrived/.test(t)), fil.core.length + ' lines');
  await clear(); await E(() => __V.say('Target cleared.')); h = await until(/destinasyon/);
  check('a line with a known translation is said in Filipino, in the same voice', h.join() === 'made:standard: Inalis ang destinasyon.', h);
  await clear(); await E(() => { __V.say('3'); __V.say('Go'); }); await pg.waitForTimeout(2500); h = await heard();
  check('the countdown is in Filipino words (the voice would read digits in its own language)', h.join() === 'made:standard: Tatlo.,made:standard: Larga!', h);
  await clear(); await E(() => __V.say('Kai left behind')); await pg.waitForTimeout(2500); h = await heard();
  check('an English sentence with no translation is not spoken at all: no other voice reads it', h.length === 0, h);
  await clear(); await drive2([{ prompt: 'x', phase: 'prepare', toNext: 150 }, { prompt: 'x', phase: 'now', toNext: 35 }], left); await fixes(1); h = await until(/Olympic/, 9000);
  check('a turn: the recorded Filipino call for that distance, then the street in the same voice', h.join() === 'standard:turn_left_500ft,made:standard: Olympic Parkway', h);
  await clear(); await fixes(1); h = await until(/turn_left_100ft/, 9000); await pg.waitForTimeout(1500); h = await heard();
  check('at the turn: the shortest recorded call, then the street', h[0] === 'standard:turn_left_100ft' && h.every((x) => /^standard:turn_left_100ft$|^made:standard: Olympic Parkway$/.test(x)), h);
  await clear(); await drive2([{ prompt: 'x', phase: 'prepare', toNext: 150 }], { type: 'off ramp', mod: 'slight right', name: 'Birch Rd' }); await fixes(1); h = await until(/Birch/, 9000);
  check('an exit to the right uses the recorded "right" call (there is no recorded exit line), then the street', h.join() === 'standard:turn_right_500ft,made:standard: Birch Road', h);
  await clear(); await drive2([{ prompt: 'x', phase: 'now', toNext: 30 }], { type: 'turn', mod: 'uturn', name: '' }); await fixes(1); h = await until(/U-turn/, 9000);
  check('a U-turn (no recording) is said from its translation', h.join() === 'made:standard: Mag-U-turn.', h);
  await E(() => __V.setTarget(null)); await pg.waitForTimeout(300);
  await clear(); db.tts.length = 0; await E(() => Piper.setLang('spanish')); await pg.waitForTimeout(2000); await clear();
  await E(() => { __V.say('Route recalculated.'); __V.cue('new_rider', 'Kai joined the ride', { then: 'Kai' }); }); h = await until(/made:standard: Kai/, 9000);
  check('Standard Español: its own voice model ("sharvard", the third function), translation and names in the same voice', (await E(() => Piper.model())) === 'sharvard' && db.tts.every((x) => x.v === 'sharvard' && x.at === '/api/tts3') && h.includes('made:standard: Ruta recalculada.') && h.includes('standard:new_rider') && h.includes('made:standard: Kai'), h);
  // PATHFINDER: the same lines as short tactical calls; an emergency is never reworded
  { const t = await E(() => ['Roll call', 'In 400 feet, turn right onto Olympic Parkway', 'Kai fell behind', 'Ride started', 'Unlisted line'].map((l) => Piper.tac(l)));
    check('PATHFINDER rewords lines as tactical radio calls (movement first, rider units kept); unknown lines are said as written', t.join(' | ') === 'Pathfinder to all elements. Roll call. Sound off. | 400 feet. Turn right, Olympic Parkway. | Kai is falling back. Check your six. | All elements, Oscar Mike. | Unlisted line', t); }
  // the menu key steps through every voice
  const cyc = []; for (let i = 0; i < 9; i++) { await E(() => document.getElementById('mn-vlang').click()); await pg.waitForTimeout(250); cyc.push(await E(() => Piper.voiceName() + '/' + Piper.model() + '/' + document.getElementById('mn-vlang').textContent)); }
  check('the voice key in the menu steps through all nine voices and shows which one is on', cyc.join() === 'ENGLISH/lessac/ENGLISH,GEN Z/kusal/GEN Z,G-THANG/norman/G-THANG,CARRIE/carrie/CARRIE,LUANNE/luanne/LUANNE,PATHFINDER/ryan/PATHFINDER,YELENA/yelena/YELENA,FILIPINO/newstts/FILIPINO,ESPAÑOL/sharvard/ESPAÑOL', cyc);
  const rows = await E(() => { Piper.setPack('gthang'); const r = (id) => { const e = document.getElementById(id), x = e && (e.closest('label') || e); return !!x && !x.hidden; }; const g = { lang: r('st-vlang'), all: !document.getElementById('st-vsave-all').hidden }; Piper.setPack('standard'); return { g, s: { lang: r('st-vlang'), all: !document.getElementById('st-vsave-all').hidden } }; });
  check('the language picker belongs to Standard: it shows there and not for Gen Z or G-Thang', !rows.g.lang && !rows.g.all && rows.s.lang && rows.s.all, rows);
  check('nothing was said by the phone’s own voice, and no page errors (Standard)', noPhone(await heard()) && errs.length === 0, errs); await b.close();

  /* ================= no signal: fewer words in the same voice, or the chime. Never a second voice ================= */
  ({ b, ctx, pg, errs, db } = await H.open({ before: pick('gthang') })); E = (f, a) => pg.evaluate(f, a);
  await E(EARS); await E(RIDE);
  for (let i = 0; i < 80; i++) { await pg.waitForTimeout(300); if (db.tts.length >= (await E(() => Piper.coreLines().length))) break; }
  await pg.waitForTimeout(1200);
  const kept = await E(async () => { const c = await caches.open('viciniti-tts-core-v1'), ks = await c.keys(); return { n: ks.length, core: Piper.coreLines().length, sos: ks.some((k) => /t=S%20O%20S\./.test(k.url)) }; });
  check('what every ride needs is kept on the phone in its own store (it is never pushed out by street names)', kept.n >= kept.core && kept.core > 60 && kept.sos, kept);
  await ctx.route('**/api/tts**', (r) => r.abort());   // the signal is gone
  await E(() => { window.__h.length = 0; window.__c.length = 0; Piper.stop(); __V.say('Meet at the taco shop'); }); await pg.waitForTimeout(2500);
  let q = await E(() => ({ h: window.__h.slice(), c: window.__c.slice() }));
  check('an ordinary line never heard before stays unsaid: no other voice steps in', q.h.length === 0, q);
  await E(() => { window.__h.length = 0; window.__c.length = 0; const S = __V.S, st = { type: 'roundabout', mod: 'right', exit: 2, name: 'Elm Ave' }; let n = 0; S.target = { lat: 32.70, lng: -116.97, label: 'TEST', kind: 'search' }; S.navLast = Date.now(); S.navPreK = 'x';
    S.nav = { rt: { direct: false, steps: [st, { type: 'arrive' }] }, i: 0, update: () => Object.assign({ step: st, remaining: 5000, eta: 300, off: false, arrived: false, street: '' }, n++ ? { prompt: null, phase: null, toNext: 20 } : { prompt: 'x', phase: 'prepare', toNext: 150 }) }; });
  await ctx.setGeolocation({ latitude: 32.64013, longitude: -116.9716 }); await pg.waitForTimeout(6000);
  q = await E(() => ({ h: window.__h.slice(), c: window.__c.slice() }));
  check('a turn whose street cannot be fetched is still called, in the same voice, without the street ("Prepare for the roundabout, exit 2.")', q.h.join() === 'made:gthang: Prepare for the roundabout, exit 2.' && q.c.includes('turn'), q);
  await E(() => { __V.setTarget(null); window.__h.length = 0; Piper.stop(); __V.cue('sos', 'S O S from Zed', { then: 'Zed' }); }); await pg.waitForTimeout(4500);
  q = await E(() => ({ h: window.__h.slice() }));
  check('an SOS for a rider whose name was never fetched: the short form this voice keeps on the phone ("S O S."), still the chosen voice', q.h.join() === 'made:gthang: S O S.', q);
  await E(() => { window.__h.length = 0; Piper.stop(); __V.say('Crash detected. Sending S O S in 30 seconds. Tap I am OK to cancel.', { prio: 3 }); }); await pg.waitForTimeout(2500);
  q = await E(() => ({ h: window.__h.slice() }));
  check('the crash warning is on the phone too', q.h.join() === 'made:gthang: Crash detected. Sending S O S in 30 seconds. Tap I am OK to cancel.', q);
  check('no page errors (no signal)', errs.length === 0 && noPhone(q.h), errs); await b.close();

  // the voice was never saved on this phone at all (first minute after installing, no signal): an emergency is still never silent
  ({ b, ctx, pg, errs, db } = await H.open({ before: pick('gthang'), ttsDown: true })); E = (f, a) => pg.evaluate(f, a);
  await E(EARS); await E(RIDE); await pg.waitForTimeout(3000);
  await E(() => { window.__h.length = 0; window.__c.length = 0; Piper.stop(); __V.cue(null, 'You have arrived at your destination.', { pre: 'arrive' }); }); await pg.waitForTimeout(5000);
  q = await E(() => ({ h: window.__h.slice(), c: window.__c.slice() }));
  check('nothing of this voice on the phone and no signal: the arrival is the chime alone', q.h.length === 0 && q.c.join() === 'arrive', q);
  await E(() => { window.__h.length = 0; Piper.stop(); __V.cue('sos', 'S O S from Rico', { then: 'Rico' }); }); await pg.waitForTimeout(6000);
  q = await E(() => ({ h: window.__h.slice() }));
  check('the single exception: an emergency then plays the Standard emergency recording rather than nothing (and still never the phone’s voice)', q.h.join() === 'lastresort:sos', q);
  check('no page errors (nothing saved)', errs.length === 0, errs); await b.close();

  /* ================= the choice is kept ================= */
  ({ b, ctx, pg, errs, db } = await H.open({ before: pick('', '') })); E = (f, a) => pg.evaluate(f, a);
  await pg.waitForTimeout(1500);
  const d0 = await E(() => ({ pack: Piper.pack, lang: Piper.lang, model: Piper.model() }));
  check('a rider who never chose gets Standard English, one voice (lessac)', d0.pack === 'standard' && d0.lang === 'english' && d0.model === 'lessac' && (await E(() => document.querySelector('#st-vlang button.on').dataset.l + '/' + document.getElementById('mn-vlang').textContent)) === 'english/ENGLISH', d0);
  await E(() => { Piper.setPack('gthang'); }); await pg.waitForTimeout(2600);
  const saved = db.auth.filter((x) => x && x.data && x.data.voice).map((x) => x.data.voice);
  check('choosing a voice saves it on the phone and with the rider’s account', (await E(() => localStorage.getItem('voicePack'))) === 'gthang' && saved.length >= 1 && saved[saved.length - 1].pack === 'gthang' && saved[saved.length - 1].at > 0, saved);
  await pg.reload(); await pg.waitForFunction(() => window.Piper && window.__V && __V.S.user, null, { timeout: 20000 }); await pg.waitForTimeout(800);
  const d1 = await E(() => { const seen = []; for (const s of ['home', 'settings', 'profile', 'rides']) { try { __V.go(s); } catch (_) {} seen.push(Piper.pack + '/' + Piper.model()); } return seen; });
  check('after a restart it is still that voice, on every screen', d1.every((x) => x === 'gthang/norman'), d1);
  await E(() => { localStorage.setItem('voicePack', 'phone'); }); await pg.reload(); await pg.waitForFunction(() => window.Piper, null, { timeout: 20000 });
  check('a phone that still has the removed PHONE VOICE saved goes to Standard (a Piper voice)', (await E(() => Piper.pack + '/' + Piper.model())) === 'standard/lessac');
  await b.close();
  // a new phone: nothing chosen here, the account remembers Gen Z at BRAINROT
  ({ b, ctx, pg, errs, db } = await H.open({ before: pick('', ''), meta: { voice: { pack: 'genz', lang: 'english', level: { genz: 'brainrot' }, at: Date.now() - 60000 } } })); E = (f, a) => pg.evaluate(f, a);
  await pg.waitForFunction(() => window.Piper && window.__V && __V.S.user, null, { timeout: 20000 }); await pg.waitForTimeout(1200);
  const d2 = await E(() => ({ pack: Piper.pack, model: Piper.model(), level: Piper.level, on: (document.querySelector('#st-vpack button.on') || {}).dataset && document.querySelector('#st-vpack button.on').dataset.p }));
  check('on a new phone the app starts with the voice saved with the account (Gen Z, BRAINROT)', d2.pack === 'genz' && d2.model === 'kusal' && d2.level === 'brainrot' && d2.on === 'genz' && db.auth.length === 0, d2);
  check('no page errors (kept choice)', errs.length === 0, errs); await b.close();

  if (results.includes(false)) process.exit(1);
})().catch((e) => { console.log('FATAL', e.message.slice(0, 900)); process.exit(1); });
