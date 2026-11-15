// ONE VOICE: the rider hears the voice they chose and no other, street names included.
//   - G-Thang / Gen Z: the pack's recordings, and every other line made in the SAME voice by the speech service (api/tts.py)
//   - PHONE VOICE: the phone's own voice says everything
//   - the one exception: SOS, medical, rider down and the crash countdown keep the standard emergency recording
// Phone-size touch screen, backend mocked. The speech service is a stand-in that answers with a short tone and records
// what it was asked to say (tests/_phone.js); the real service is checked against the live site by tests/full.js.
const H = require('./_phone.js'); const fs = require('fs'), path = require('path');
const results = []; const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail) : '')); };
const ROOT = path.join(__dirname, '..');
const pick = (pack) => async (ctx) => { await ctx.addInitScript((p) => { try { localStorage.setItem('voicePack', p); localStorage.setItem('voiceLang', 'english'); localStorage.setItem('crashDetect', '0'); } catch (_) {} }, pack); };
// record who says what: a recording (which voice), a line made in the chosen voice, or the phone's own voice
const EARS = () => { window.__h = [];
  const lp = Piper.log.push.bind(Piper.log); Piper.log.push = (k) => { window.__h.push((/^(genz|gthang)\//.test(k) ? 'pack:' : 'standard:') + k); return lp(k); };
  const sp = Piper.said.push.bind(Piper.said); Piper.said.push = (k) => { window.__h.push('made:' + k); return sp(k); };
  Voice.speak = (t) => { window.__h.push('phone:' + String(t)); }; };
const RIDE = () => { const S = __V.S, me = S.user.id; S.demo = false; S.sim = null; S.solo = false;
  S.ride = { id: '22222222-2222-4222-8222-222222222222', name: 'Kanto Boys Run', code: 'KNT1', host_id: me, status: 'live', radius_ft: 300, meeting_lat: 32.6401, meeting_lng: -116.9716, meeting_label: 'South Bay Expressway' };
  S.members.clear(); S.members.set(me, { user_id: me, role: 'host', status: 'synced', profile: { display_name: 'Tess' } }); __V.startRideUI(); };

(async () => {
  /* ---------- the speech service is part of the site ---------- */
  const vj = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8')), fn = (vj.functions || {})['api/tts.py'] || {}, py = fs.readFileSync(path.join(ROOT, 'api', 'tts.py'), 'utf8');
  const size = (f) => { try { return fs.statSync(path.join(ROOT, 'api', '_tts', f)).size; } catch (_) { return 0; } };
  check('the speech service ships with the site: api/tts.py, the two voice models it speaks with, and its settings', /class handler\(BaseHTTPRequestHandler\)/.test(py) && /'norman'/.test(py) && /'kusal'/.test(py) && fn.includeFiles === 'api/_tts/**' && size('norman.onnx') > 5e7 && size('kusal.onnx') > 5e7 && size('norman.tokens.txt') > 100 && size('espeak-ng-data/en_dict') > 1e4 && /sherpa-onnx==/.test(fs.readFileSync(path.join(ROOT, 'requirements.txt'), 'utf8')), { fn, norman: size('norman.onnx'), kusal: size('kusal.onnx') });
  check('it only takes short plain text, and its answers can be kept for good by phones and the CDN', /MAX_CHARS = 160/.test(py) && /immutable/.test(py) && /unknown voice/.test(py));

  /* ================= G-THANG: one voice ================= */
  let { b, ctx, pg, errs, db } = await H.open({ before: pick('gthang') });
  const E = (f, a) => pg.evaluate(f, a);
  const heard = () => E(() => window.__h.slice()), clear = () => E(() => { window.__h.length = 0; Piper.stop(); });
  const until = async (re, ms = 9000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const h = await heard(); if (h.some((x) => re.test(x))) return h; await pg.waitForTimeout(150); } return heard(); };
  let nud = 0; const fixes = async (n) => { for (let i = 0; i < n; i++) { nud++; await ctx.setGeolocation({ latitude: 32.6401 + nud * 0.000004, longitude: -116.9716 }); await pg.waitForTimeout(700); } };
  await E(EARS); await E(RIDE); await pg.waitForTimeout(3500);
  const m0 = await E(() => ({ pack: Piper.pack, model: Piper.model() }));
  check('G-Thang is a voice with its own model (norman), so it can say anything', m0.pack === 'gthang' && m0.model === 'norman', m0);
  const warm = db.tts.map((x) => x.t);
  check('choosing it fetches what every ride needs ahead of time, in that voice: the countdown and the turn calls', ['3', '2', '1', 'Go', 'Left turn now.', 'Right turn now.', 'You have arrived at your destination.'].every((t) => warm.includes(t)) && db.tts.every((x) => x.v === 'norman'), warm.length + ' lines');

  await clear(); await E(() => __V.say('Target cleared.')); let h = await until(/Target cleared/);
  check('a plain app line ("Target cleared.") is said in the same voice, not by the phone', h.includes('made:gthang: Target cleared.') && !h.some((x) => /^phone:|^standard:/.test(x)), h);
  await clear(); await E(() => __V.cue('rider_left', 'Kai left the ride')); h = await until(/Kai left/);
  check('an announcement that has a STANDARD recording ("rider left") is not played in that other voice: its line is said in the chosen voice', h.includes('made:gthang: Kai left the ride') && !h.some((x) => /^phone:|^standard:/.test(x)), h);
  await clear(); await E(() => __V.cue('group_radius_300ft', 'Group radius 300 feet')); h = await until(/Group radius/);
  check('same for "Group radius 300 feet" (it used to play in the standard recorded voice)', h.includes('made:gthang: Group radius 300 feet') && !h.some((x) => /^phone:|^standard:/.test(x)), h);
  await clear(); await E(() => { __V.say('3'); __V.say('2'); __V.say('1'); __V.say('Go'); }); await pg.waitForTimeout(4500); h = await heard();
  check('the roll-out countdown is in the same voice, in order', h.join() === 'made:gthang: 3,made:gthang: 2,made:gthang: 1,made:gthang: Go', h);

  /* ---------- turns, with street names ---------- */
  const drive = async (seq, step, next) => { await E(([sq, st, nx]) => { const S = __V.S; let n = 0; S.target = { lat: 32.70, lng: -116.97, label: 'TEST', kind: 'search' }; S.navLast = Date.now(); S.navPreK = null;
    S.nav = { rt: { direct: false, steps: [st, nx || { type: 'arrive', mod: '', name: '' }] }, i: 0, update: () => Object.assign({ step: st, remaining: 5000, eta: 300, off: false, arrived: false, street: '' }, sq[n] ? sq[n++] : { prompt: null, phase: null, toNext: 20 }) }; }, [seq, step, next]); };
  const left = { type: 'turn', mod: 'left', name: 'Olympic Pkwy' };
  await clear(); db.tts.length = 0;
  await drive([{ prompt: null, phase: null, toNext: 900 }], left, { type: 'turn', mod: 'right', name: 'E Palomar St' }); await fixes(2); await pg.waitForTimeout(1200);
  const ahead = db.tts.map((x) => x.t);
  check('the street names of the next two turns are fetched ahead, said in full ("Olympic Pkwy" as "Olympic Parkway")', ahead.includes('On Olympic Parkway.') && ahead.includes('On East Palomar Street.'), ahead);
  await clear();
  await drive([{ prompt: 'x', phase: 'far', toNext: 300 }, { prompt: 'x', phase: 'prepare', toNext: 150 }, { prompt: 'x', phase: 'now', toNext: 35 }], left); await fixes(1);
  h = await until(/Olympic Parkway/, 9000); const far = h.slice();
  check('the early call-out is one voice: G-Thang’s own recorded line for the turn, then the street name in the same voice', far.length >= 2 && /^pack:gthang\/countdown_to_turn_/.test(far[0]) && far[1] === 'made:gthang: On Olympic Parkway.' && !far.some((x) => /^phone:|^standard:/.test(x)), far);
  await clear(); await fixes(1); h = await until(/Olympic Parkway/, 14000);   // the pack's own line runs a few seconds; the street follows it
  check('at 500 feet too: the pack’s line and the street, or the whole sentence, always in the one voice', h.length >= 1 && h.every((x) => /^pack:gthang\/|^made:gthang: /.test(x)) && h.some((x) => /Olympic Parkway/.test(x)), h);
  await clear(); await fixes(1); h = await until(/^pack:gthang\/turn_left_|Left turn now/, 9000);
  check('at the turn: G-Thang’s recorded "turn left" line (no street, there is no time for one)', h.length === 1 && /^pack:gthang\/turn_left_/.test(h[0]), h);
  // a maneuver the pack has no line for: the whole sentence in the same voice, street name included
  await clear(); await drive([{ prompt: 'x', phase: 'prepare', toNext: 150 }], { type: 'roundabout', mod: 'right', exit: 2, name: 'CA 125' }); await fixes(1); h = await until(/roundabout/i, 9000);
  check('a roundabout (the pack has no line for it) is said whole in the same voice: "…exit 2 on Highway 125."', h.length === 1 && h[0] === 'made:gthang: Prepare for the roundabout, exit 2 on Highway 125.', h);
  await E(() => __V.setTarget(null)); await pg.waitForTimeout(400);

  /* ---------- the one exception: emergencies ---------- */
  await clear(); await E(() => __V.cue('sos', 'S O S from Rico', { then: 'Rico' })); h = await until(/^standard:sos/, 9000); await pg.waitForTimeout(2500); h = await heard();
  check('an SOS keeps the standard emergency recording (instant, works with no signal), then the name; it never waits on a voice being fetched', h[0] === 'standard:sos' && h.includes('phone:Rico') && !h.some((x) => /^made:|^pack:/.test(x)), h);

  /* ---------- changing the voice changes all of it ---------- */
  await clear(); db.tts.length = 0; await E(() => Piper.setPack('phone')); await pg.waitForTimeout(300); await clear();
  await E(() => { __V.say('Leader is ready'); __V.cue('rider_left', 'Kai left the ride'); }); await pg.waitForTimeout(2500); h = await heard();
  check('PHONE VOICE: the phone’s own voice says everything; no recording plays and the speech service is not asked', h.includes('phone:Leader is ready') && h.includes('phone:Kai left the ride') && h.every((x) => /^phone:/.test(x)) && db.tts.length === 0, { h, asked: db.tts.length });
  await clear(); await drive([{ prompt: 'x', phase: 'prepare', toNext: 150 }], left); await fixes(1); h = await until(/Olympic/, 9000);
  check('and it says the street: "Prepare for a left turn on Olympic Parkway."', h.join() === 'phone:Prepare for a left turn on Olympic Parkway.', h);
  await E(() => __V.setTarget(null)); await pg.waitForTimeout(300);
  await clear(); await E(() => Piper.setPack('genz')); await pg.waitForTimeout(1200); await clear();
  await E(() => __V.say('Rolling again')); h = await until(/Rolling again/);
  check('switching to GEN Z switches the one voice (kusal): lines are now made in that voice', h.join() === 'made:genz: Rolling again' && (await E(() => Piper.model())) === 'kusal' && db.tts.some((x) => x.v === 'kusal'), h);
  await clear(); await E(() => Piper.setPack('standard')); await pg.waitForTimeout(300); await clear();
  await E(() => { __V.cue('rider_left', 'Kai left the ride'); }); h = await until(/rider_left|Kai left/, 6000);
  check('STANDARD is as before: the recorded line in the rider’s language', h.length === 1 && (h[0] === 'standard:rider_left' || h[0] === 'phone:Kai left the ride'), h);
  check('no page errors', errs.length === 0, errs); await b.close();

  /* ================= no signal: quiet rather than a second voice ================= */
  ({ b, ctx, pg, errs, db } = await H.open({ before: pick('gthang'), ttsDown: true }));
  await pg.evaluate(EARS); await pg.evaluate(RIDE); await pg.waitForTimeout(3000);
  await pg.evaluate(() => { window.__h.length = 0; Piper.stop(); __V.say('Target cleared.'); __V.cue('rider_left', 'Kai left the ride'); }); await pg.waitForTimeout(3500);
  const quiet = await pg.evaluate(() => window.__h.slice());
  check('when the chosen voice cannot be reached (no signal, line never heard before) an ordinary line stays unsaid: no other voice steps in', quiet.length === 0, quiet);
  await pg.evaluate(() => { window.__h.length = 0; const S = __V.S, st = { type: 'roundabout', mod: 'right', exit: 2, name: 'Elm Ave' }; let n = 0; S.target = { lat: 32.70, lng: -116.97, label: 'TEST', kind: 'search' }; S.navLast = Date.now();
    S.nav = { rt: { direct: false, steps: [st, { type: 'arrive' }] }, i: 0, update: () => Object.assign({ step: st, remaining: 5000, eta: 300, off: false, arrived: false, street: '' }, n++ ? { prompt: null, phase: null, toNext: 20 } : { prompt: 'x', phase: 'prepare', toNext: 150 }) }; });
  await ctx.setGeolocation({ latitude: 32.64013, longitude: -116.9716 }); await pg.waitForTimeout(5500);
  const turn = await pg.evaluate(() => window.__h.slice());
  check('except a turn, which is never dropped: with no way to make it in the chosen voice, the phone says it', turn.join() === 'phone:Prepare for the roundabout, exit 2 on Elm Avenue.', turn);
  check('no page errors (no signal)', errs.length === 0, errs); await b.close();

  if (results.includes(false)) process.exit(1);
})().catch((e) => { console.log('FATAL', e.message.slice(0, 900)); process.exit(1); });
