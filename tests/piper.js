/* Voice pack (js/piper.js): language, mute, priority queue, fallback to the spoken line, ride triggers and offline cache.
   `node tests/piper.js --check` only checks that every key in audio/manifest.json has a file in all three folders.
   It also checks the Gen Z pack: audio/genz/manifest.json matches pack.json and every clip is there.
   The browser test always plays short beep clips made with ffmpeg in a temp folder (not the real clips in audio/), so the
   timing is the same on every machine: Filipino and Spanish have every clip, English has none (to test the fallback),
   and the Gen Z pack has every clip from audio/genz/manifest.json (keep_straight ones are 3 s long). */
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http'), { execFileSync } = require('child_process');
const ROOT = process.env.VICINITI_ROOT || path.join(__dirname, '..'), M = JSON.parse(fs.readFileSync(path.join(ROOT, 'audio/manifest.json'), 'utf8'));
const GZ = JSON.parse(fs.readFileSync(path.join(ROOT, 'audio/genz/manifest.json'), 'utf8')), GZP = JSON.parse(fs.readFileSync(path.join(ROOT, 'audio/genz/pack.json'), 'utf8')).navigation_voice;
const GZF = [].concat(...Object.values(GZ.categories).map((r) => r.map((x) => x.file)));
const PK = {}; for (const id of ['genz', 'gthang']) { const man = JSON.parse(fs.readFileSync(path.join(ROOT, 'audio', id, 'manifest.json'), 'utf8')); PK[id] = { man, rows: [].concat(...Object.values(man.categories)), pack: JSON.parse(fs.readFileSync(path.join(ROOT, 'audio', id, 'pack.json'), 'utf8')).navigation_voice }; }
const GTN = PK.gthang.rows.filter((r) => !r.skip && !r.explicit).length, GTX = PK.gthang.rows.filter((r) => !r.skip && r.explicit).length, GZN = PK.genz.rows.filter((r) => !r.skip).length;
const results = []; const ok = (name, pass, info) => { results.push(!!pass); console.log((pass ? 'PASS ' : 'FAIL ') + name + (info !== undefined ? ' ' + JSON.stringify(info) : '')); };

if (process.argv.includes('--check')) {
  ok('manifest has 64 keys', M.keys.length === 64 && M.count === 64);
  for (const l of Object.keys(M.languages)) { const miss = M.keys.filter((k) => !fs.existsSync(path.join(ROOT, 'audio', l, 'viciniti_' + k + '.mp3'))); ok(l + ' clips present', !miss.length, miss.length ? miss.length + ' missing, e.g. ' + miss.slice(0, 3).join(', ') : undefined); }
  for (const id of Object.keys(PK)) {
    const { man, rows, pack } = PK[id], xf = path.join(ROOT, 'audio', id, 'explicit.json'), X = fs.existsSync(xf) ? JSON.parse(fs.readFileSync(xf, 'utf8')).categories : {};
    const same = Object.keys(pack.categories).every((c) => JSON.stringify(pack.categories[c].variations.map((v) => [v.text, v.intensity])) === JSON.stringify((man.categories[c] || []).filter((x) => !x.explicit).map((x) => [x.text, x.intensity])));
    const sameX = Object.keys(X).every((c) => JSON.stringify(X[c].variations.map((v) => [v.text, v.intensity])) === JSON.stringify((man.categories[c] || []).filter((x) => x.explicit).map((x) => [x.text, x.intensity])));
    const nx = Object.values(X).reduce((t, c) => t + c.variations.length, 0);
    ok(id + ' manifest has every line of pack.json word for word' + (nx ? ', and the ' + nx + ' lines of explicit.json' : '') + ' (' + rows.length + ')', same && sameX && rows.length === man.count && Object.keys(man.categories).length === Object.keys(pack.categories).length);
    const gm = rows.filter((r) => !fs.existsSync(path.join(ROOT, 'audio', id, r.file))); ok(id + ' clips present', !gm.length, gm.length ? gm.length + ' missing, e.g. ' + gm.slice(0, 3).map((r) => r.file).join(', ') : undefined);
  }
  process.exit(results.includes(false) ? 1 : 0);
}

const { chromium } = require('playwright');
(async () => {
  // fixture clips: Filipino and Spanish get beeps (turn_left_500ft is 3 s long, the rest 0.4 s); English has none, to test the fallback
  const FIX = fs.mkdtempSync(path.join(os.tmpdir(), 'piper-'));
  for (const l of ['filipino', 'spanish']) {
    fs.mkdirSync(path.join(FIX, l));
    const short = path.join(FIX, l, '_short.mp3'), long = path.join(FIX, l, '_long.mp3');
    execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=frequency=' + (l === 'filipino' ? 660 : 880) + ':duration=0.4', '-q:a', '9', short]);
    execFileSync('ffmpeg', ['-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=3', '-q:a', '9', long]);
    for (const k of M.keys) fs.copyFileSync(k === 'turn_left_500ft' ? long : short, path.join(FIX, l, 'viciniti_' + k + '.mp3'));
  }
  for (const id of Object.keys(PK)) { fs.mkdirSync(path.join(FIX, id)); for (const r of PK[id].rows) fs.copyFileSync(path.join(FIX, 'filipino', /^keep_straight/.test(r.file) ? '_long.mp3' : '_short.mp3'), path.join(FIX, id, r.file)); }
  const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webp: 'image/webp', jpg: 'image/jpeg', json: 'application/json', webmanifest: 'application/manifest+json', bin: 'application/octet-stream', mp3: 'audio/mpeg' };
  const srv = http.createServer((q, r) => {
    const p = decodeURIComponent(new URL(q.url, 'http://x').pathname);
    let f = path.join(ROOT, p === '/' ? 'index.html' : p);
    // api/tts.py stand-in: a line "made in the chosen voice" is a quarter second of tone
    if (/^\/api\/tts[23]?$/.test(p)) { const sr = 22050, long = (new URL(q.url, 'http://x').searchParams.get('t') || '').length > 40, n = Math.round(sr * (long ? 3 : 0.25)), w = Buffer.alloc(44 + n * 2); w.write('RIFF', 0); w.writeUInt32LE(36 + n * 2, 4); w.write('WAVEfmt ', 8); w.writeUInt32LE(16, 16); w.writeUInt16LE(1, 20); w.writeUInt16LE(1, 22); w.writeUInt32LE(sr, 24); w.writeUInt32LE(sr * 2, 28); w.writeUInt16LE(2, 32); w.writeUInt16LE(16, 34); w.write('data', 36); w.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) w.writeInt16LE(Math.round(600 * Math.sin(i / 8)), 44 + i * 2); r.writeHead(200, { 'content-type': 'audio/wav' }); return r.end(w); }
    const m = p.match(/^\/audio\/(\w+)\/(\w+\.mp3)$/); if (m) f = path.join(FIX, m[1], m[2]);   // always the beeps, never the real clips
    if ((!f.startsWith(ROOT) && !f.startsWith(FIX)) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404, { 'content-type': 'text/plain' }); return r.end('not found'); }
    r.writeHead(200, { 'content-type': MIME[f.split('.').pop()] || 'application/octet-stream', 'cache-control': 'no-cache' }); r.end(fs.readFileSync(f));
  });
  const socks = new Set(); srv.on('connection', (c) => { socks.add(c); c.on('close', () => socks.delete(c)); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r)); const BASE = 'http://127.0.0.1:' + srv.address().port + '/';
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, geolocation: { latitude: 32.7157, longitude: -117.1611 }, permissions: ['geolocation'] });
  // as in tests/_phone.js: hill shading and auto full screen are off here (slow, or not possible, in a browser with no graphics chip)
  await ctx.addInitScript(() => { try { for (const k of ['st-terrain', 'st-fullscreen']) if (localStorage.getItem(k) == null) localStorage.setItem(k, '0'); } catch (_) {} });
  const pg = await ctx.newPage(); const errs = [];
  pg.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
  await pg.goto(BASE); await pg.waitForFunction(() => window.Piper && window.__V, null, { timeout: 20000 });
  // the speech engine is replaced by a recorder; the clips really play
  await pg.evaluate(() => { window.__said = []; if (window.speechSynthesis) speechSynthesis.speak = (u) => { __said.push(u && u.text); }; window.__made = () => Piper.said.map((x) => x.replace(/^[a-z]+: /, '')); localStorage.removeItem('voiceLang'); });
  const E = (f, a) => pg.evaluate(f, a), sleep = (ms) => pg.waitForTimeout(ms);
  const until = (f, ms = 10000, a) => pg.waitForFunction(f, a, { timeout: ms, polling: 100 }).then(() => true, () => false);   // poll until true (real clips run 1 to 5 s)

  ok('default language is English', await E(() => Piper.lang) === 'english');
  await E(() => Piper.setLang('filipino'));   // the checks below were written for Filipino recordings
  ok('64 keys, same as audio/manifest.json', await E((k) => Piper.KEYS.length === 64 && JSON.stringify(Piper.KEYS) === JSON.stringify(k), M.keys));
  ok('settings: language buttons and mute', await E(() => document.querySelectorAll('#st-vlang button').length === 3 && !!document.querySelector('#st-vmute') && !!document.querySelector('#mn-mute') && !!document.querySelector('#mn-vlang')));
  ok('distance snaps to the nearest recording', await E(() => [Piper.keyFt('drifting', 90), Piper.keyFt('drifting', 280), Piper.keyFt('drifting', 760), Piper.keyFt('drifting', 2900), Piper.keyFt('drifting', 4000), Piper.key('lead_distance', 100)].join()) === 'drifting_100ft,drifting_300ft,drifting_1000ft,drifting_2500ft,,lead_distance_300ft');
  ok('nav steps map to turn clips', await E(() => [Piper.navKey({ type: 'turn', mod: 'left' }, 150), Piper.navKey({ type: 'turn', mod: 'slight right' }, 30), Piper.navKey({ type: 'continue', mod: 'straight' }, 450), Piper.navKey({ type: 'roundabout', mod: 'right' }, 100), Piper.navKey({ type: 'turn', mod: 'uturn' }, 100)].join()) === 'turn_left_500ft,turn_right_100ft,continue_straight_1500ft,,');

  // priority: a long turn prompt is cut off by an SOS; a second prompt waits behind the SOS and plays after it
  await until(() => !Piper.busy(), 8000); await E(() => Piper.stop());
  await E(() => Piper.play('turn_left_500ft')); await until(() => !Piper.el.paused && Piper.el.currentTime > 0, 4000);
  const q1 = await E(() => ({ q: Piper.queue(), playing: !Piper.el.paused && Piper.el.currentTime > 0 }));
  ok('nav clip playing', q1.q[0] === 'turn_left_500ft' && q1.playing, q1);
  await E(() => { Piper.cue('turn_right_300ft', 'In 300 feet, turn right.'); Piper.cue('sos', 'S O S from Kai', { then: 'Kai' }); }); await sleep(150);
  const q2 = await E(() => Piper.queue());
  ok('SOS cuts the nav prompt off, second prompt waits behind it', q2[0] === 'sos' && !q2.includes('turn_left_500ft') && q2[1] === 'turn_right_300ft', q2);
  await E(() => Piper.cue('turn_left_100ft', 'Turn left.')); await sleep(100);
  ok('a nav prompt never interrupts the SOS', (await E(() => Piper.queue()))[0] === 'sos');
  ok('the name follows the SOS recording, made in the same voice', await until(() => __made().includes('Kai'), 10000), await E(() => Piper.said));
  ok('queue drains', await until(() => Piper.queue().length === 0, 15000), await E(() => Piper.queue()));

  // missing clip: the app's line is spoken instead
  await E(() => { __said.length = 0; Piper.setLang('english'); Piper.cue('hazard', 'Road hazard reported'); });
  ok('a missing recording: the line is made in the same voice', await until(() => __made().includes('Road hazard reported'), 5000) && await E(() => Piper.model() === 'lessac'), await E(() => Piper.said));
  ok('language is kept on the phone', await E(() => localStorage.getItem('voiceLang')) === 'english');
  await E(() => Piper.setLang('spanish')); ok('spanish clips used', await E(() => Piper.has('ride_started')));

  // mute
  await E(() => Piper.setMuted(true));
  ok('mute: turn prompt is silent, speech engine off too, kept', await E(() => Piper.cue('turn_left_100ft', 'Turn left.') === false && !Piper.queue().length && Voice.voiceOn() === false && localStorage.getItem('voiceMute') === '1'));
  await E(() => { Piper.log.length = 0; __said.length = 0; Piper.cue('sos', 'S O S from Dee', { then: 'Dee' }); }); await sleep(250);
  ok('mute: SOS still plays', await E(() => Piper.queue()[0] === 'sos' && Piper.log.includes('sos') && !Piper.el.paused && Piper.el.volume === 1), await E(() => [Piper.queue(), Piper.log]));
  await E(() => Piper.setMuted(true)); await sleep(100);
  ok('mute again while the SOS plays: it keeps playing', await E(() => Piper.queue()[0] === 'sos' && !Piper.el.paused));
  ok('mute: the name after the SOS is said too', await until(() => __made().includes('Dee'), 10000), await E(() => Piper.said));
  // muted and the VOICE switch off: the app's own cue() still lets emergencies through, clip or phone voice
  await E(() => { const v = document.querySelector('#st-voice'); v.checked = false; v.dispatchEvent(new Event('change')); Piper.log.length = 0; __said.length = 0; __V.cue('turn_right_300ft', 'In 300 feet, turn right.'); __V.cue('medical', 'Medical emergency'); });
  ok('mute + voice off: medical clip plays, turn does not', await until(() => Piper.log.includes('medical'), 10000) && await E(() => !Piper.log.includes('turn_right_300ft') && !Piper.queue().includes('turn_right_300ft')), await E(() => [Piper.log, Piper.queue()]));
  await until(() => !Piper.busy(), 10000);
  await E(() => { Piper.setLang('english'); Piper.said.length = 0; __V.cue('rider_down', 'Possible crash. Kai may be down', { then: 'Kai' }); __V.cue('hazard', 'Road hazard'); });
  ok('mute + voice off + no recording: rider down is still said (made in the same voice), hazard is not', await until(() => __made().includes('Possible crash. Kai may be down'), 5000) && await E(() => !__made().includes('Road hazard')), await E(() => Piper.said));
  await E(() => { const v = document.querySelector('#st-voice'); v.checked = true; v.dispatchEvent(new Event('change')); Piper.setLang('spanish'); });
  await until(() => !Piper.busy(), 10000); await E(() => Piper.setMuted(true));
  await E(() => document.querySelector('#mn-mute').click()); ok('menu MUTE key unmutes', await E(() => !Piper.muted && document.querySelector('#st-vmute').checked === false));
  await E(() => document.querySelector('#st-vlang [data-l="filipino"]').click()); ok('settings language button', await E(() => Piper.lang === 'filipino'));
  // tapping through the languages: each tap plays that language's sample at once, even the same clip a moment ago
  await until(() => !Piper.busy(), 10000);
  await E(() => { window.__srcs = []; Piper.log.length = 0; const o = Piper.el.play.bind(Piper.el); Piper.el.play = () => { __srcs.push(Piper.lang); return o(); }; document.querySelector('#st-vlang [data-l="spanish"]').click(); });
  await until(() => __srcs.includes('spanish'), 5000); await sleep(300);
  await E(() => document.querySelector('#st-vlang [data-l="filipino"]').click());
  const tl = await until(() => __srcs.includes('filipino'), 5000);
  ok('language samples: switching language plays the new sample straight away, the old one is cut', tl && await E(() => Piper.queue().length <= 1 && Piper.log.filter((k) => k === 'roll_call').length === 2), await E(() => [__srcs, Piper.log, Piper.queue()]));
  await E(() => { delete Piper.el.play; }); await until(() => !Piper.busy(), 10000);

  // battery: once per crossing, charging re-arms it
  await until(() => !Piper.busy(), 10000);
  await E(() => { __said.length = 0; __V.S.tick = __V.S.tick || 1; __V.S.battery = 0.8; }); await sleep(1300);
  await E(() => { __V.S.battery = 0.45; }); await sleep(1300);
  await E(() => { __V.S.battery = 0.44; }); await sleep(1300);
  await E(() => { __V.S.battery = 0.15; }); await sleep(1300);
  const bw = await E(() => Piper._w.batt);
  ok('battery thresholds fire once each', bw && bw.battery_50 === 1 && bw.battery_low === 1 && bw.battery_20 === 1 && !bw.battery_10, bw);
  await E(() => { if (__V.S.tick === 1) __V.S.tick = null; __V.S.battery = null; });

  // simulated group ride (the app's own simulator, nothing is written anywhere): leader readies, slides to start,
  // the countdown runs, then ride_started and group_radius_300ft are cued
  pg.on('dialog', (d) => d.accept());
  await E(() => { window.__cued = []; const c0 = Piper.cue; Piper.cue = (k, m, o) => { __cued.push(k || m); return c0(k, m, o); }; });
  await E(() => __V.simStart({ name: 'Piper test', meet: [32.7157, -117.1611], meetLabel: 'Meet', stops: [], end: [32.73, -117.15], endLabel: 'End', role: 'leader', radius_ft: 300, checkin_radius_ft: 300 }));
  await pg.waitForSelector('#ln-force, #ln-ready', { timeout: 30000 });
  await E(() => (document.querySelector('#ln-force') || document.querySelector('#ln-ready')).click());
  await pg.waitForSelector('#ln-knob', { timeout: 10000 });
  // the slider can sit below the fold on a small screen: drive its pointer handlers directly
  await E(() => { const k = document.querySelector('#ln-knob'), w = document.querySelector('#ln-slide').clientWidth, o = { bubbles: true, pointerId: 1, isPrimary: true };
    k.dispatchEvent(new PointerEvent('pointerdown', Object.assign({ clientX: 10 }, o))); k.dispatchEvent(new PointerEvent('pointermove', Object.assign({ clientX: 10 + w }, o))); k.dispatchEvent(new PointerEvent('pointerup', Object.assign({ clientX: 10 + w }, o))); });
  const started = await pg.waitForFunction(() => __cued.includes('ride_started') && __cued.includes('group_radius_300ft'), null, { timeout: 30000 }).then(() => true, () => false);
  ok('ride start -> ride_started then group_radius_300ft', started, await E(() => __cued));
  ok('ride start announced once', await E(() => __cued.filter((k) => k === 'ride_started').length === 1), await E(() => __cued));
  await pg.waitForFunction(() => Piper.log && Piper.log.includes('group_radius_300ft'), null, { timeout: 20000 }).catch(() => {});
  ok('both clips actually played', await E(() => Piper.log.includes('ride_started') && Piper.log.includes('group_radius_300ft')), await E(() => Piper.log));

  // crash countdown (js/safety.js) is an emergency: heard muted and with VOICE off, MUTE mid-countdown does not stop it, an SOS still cuts it off.
  // The speech engine is faked as busy for 3 s per line so "still playing" and "cut off" can be seen.
  const LINE = 'Crash detected. Sending S O S in 8 seconds. Tap I am OK to cancel.';
  const hit = (g) => E((g) => { const a = g * 9.80665; window.dispatchEvent(new DeviceMotionEvent('devicemotion', { acceleration: { x: a, y: 0, z: 0 }, accelerationIncludingGravity: { x: a, y: 0, z: 9.8 }, interval: 16 })); }, g);
  const crash = async () => { await E(() => { Safety.state.muteUntil = 0; window.__sp = 20; }); await sleep(1300); await hit(7); await E(() => (window.__sp = 0));
    return pg.waitForFunction(() => !document.getElementById('cd-ov').hidden, null, { timeout: 8000 }).then(() => true, () => false); };
  await E(async () => {
    Object.assign(Safety.cfg, { stillFor: 1200, settle: 2500, countdown: 8, lookback: 4000 }); Safety._speed = () => window.__sp || 0; await Safety.enable(true); });
  await hit(0.2); await sleep(400);
  await E(() => { Piper.stop(); Piper.said.length = 0; Piper.setMuted(true); const v = document.querySelector('#st-voice'); v.checked = false; v.dispatchEvent(new Event('change')); });
  const cdA = await crash();
  ok('crash countdown: said with MUTE on and VOICE off, in the language of the chosen voice', cdA && await until((l) => __made().includes(Piper.tr(l)) && Piper.tr(l).length > 20, 4000, LINE), await E(() => [Piper.said, Safety.state.state]));
  await E(() => { document.getElementById('cd-ok').click(); Piper.stop(); Piper.setMuted(false); const v = document.querySelector('#st-voice'); v.checked = true; v.dispatchEvent(new Event('change')); __said.length = 0; }); await sleep(4300);
  const cdB = await crash(); await sleep(300);
  await until(() => !Piper.el.paused, 3000);
  await E(() => { document.querySelector('#mn-mute').click(); }); await sleep(300);
  ok('crash countdown: pressing MUTE mid-line does not stop it', cdB && await E((l) => Piper.muted && Piper.queue()[0] === l && !Piper.el.paused, LINE), await E(() => [Piper.muted, Piper.queue(), Piper.el.paused]));
  await E(() => Piper.cue('sos', 'S O S from Kai', { then: 'Kai' })); await sleep(250);
  ok('an SOS still cuts the crash countdown off (the countdown line plays again after it)', await E((l) => Piper.queue()[0] === 'sos' && Piper.queue().includes(l), LINE), await E(() => Piper.queue()));
  await E(() => { document.getElementById('cd-ok').click(); Safety.disable(); Piper.stop(); Piper.setMuted(false); });
  // js/piper.js missing: the app still runs. Nothing is spoken: there is no other voice to fall back on (only the chimes)
  { const c2 = await b.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } }); await c2.route('**/js/piper.js', (r) => r.fulfill({ status: 404, body: '' }));
    const p2 = await c2.newPage(), e2 = []; p2.on('pageerror', (e) => e2.push(e.message.slice(0, 200)));
    await p2.goto(BASE); await p2.waitForFunction(() => window.__V && window.Voice, null, { timeout: 20000 });
    const r2 = await p2.evaluate(() => { window.__said = []; if (window.speechSynthesis) speechSynthesis.speak = (u) => { __said.push(u && u.text); }; const v = document.querySelector('#st-voice'); v.checked = false; v.dispatchEvent(new Event('change'));
      __V.cue('sos', 'S O S from Kai'); __V.cue('turn_left_100ft', 'Turn left.'); __V.cue(null, 'Hello'); return { said: __said, piper: !!window.Piper }; });
    ok('without js/piper.js: no errors, and the phone’s own voice does not step in', !r2.piper && r2.said.length === 0 && !e2.length, { r2, e2 });
    await c2.close(); }
  /* ---------- Gen Z English pack ---------- */
  await E(() => { Piper.stop(); Piper.setMuted(false); Piper.setLang('filipino'); const v = document.querySelector('#st-voice'); v.checked = true; v.dispatchEvent(new Event('change')); });
  ok('genz: default pack is standard, intensity medium, its settings hidden until picked', await E(() => Piper.pack === 'standard' && Piper.levelOf('genz') === 'medium' && document.querySelectorAll('#st-vpack button').length === Object.keys(Piper.PACKS).length && document.querySelector('#st-vlevel-row').hidden && document.querySelector('#st-vprev-row').hidden));
  await E(() => document.querySelector('#st-vpack [data-p="genz"]').click());
  await pg.waitForFunction(() => Piper.ps('genz').man, null, { timeout: 8000 }).catch(() => {});
  ok('genz: picking it loads the manifest (' + GZF.length + ' lines), shows its 3 intensities, keeps the language', await E((n) => Piper.pack === 'genz' && document.querySelectorAll('#st-vlevel button').length === 3 && localStorage.getItem('voicePack') === 'genz' && !document.querySelector('#st-vlevel-row').hidden && Piper.lang === 'filipino' &&
    [].concat(...Object.values(Piper.ps().man.categories)).length === n, GZF.length));
  await E(() => document.querySelector('#st-vlevel [data-g="brainrot"]').click());
  ok('genz: intensity kept on the phone', await E(() => Piper.level === 'brainrot' && localStorage.getItem('voiceLevel.genz') === 'brainrot' && document.querySelector('#st-vlevel [data-g="brainrot"]').classList.contains('on')));
  { const p3 = await ctx.newPage(); await p3.goto(BASE); await p3.waitForFunction(() => window.Piper, null, { timeout: 20000 });
    ok('genz: pack and intensity still set after a reload', await p3.evaluate(() => Piper.pack === 'genz' && Piper.level === 'brainrot' && document.querySelector('#st-vpack [data-p="genz"]').classList.contains('on'))); await p3.close(); }
  ok('genz: nav steps map to pack categories (U-turns, roundabouts, forks stay standard)', await E(() => {
    const c = (t, m, d) => { const g = Piper.packNav({ type: t, mod: m }, d); return g ? g.cat + (g.x.dir ? ':' + g.x.dir : '') : '-'; };
    return [c('turn', 'left', 20), c('turn', 'sharp right', 30), c('turn', 'left', 150), c('end of road', 'right', 300), c('turn', 'straight', 100), c('continue', '', 400), c('new name', 'straight', 100),
      c('off ramp', 'slight right', 500), c('off ramp', '', 500), c('roundabout', 'right', 100), c('turn', 'uturn', 50), c('fork', 'left', 100), c('on ramp', 'left', 100), c('depart', '', 10)].join();
  }) === 'turn_left:left,turn_right:right,countdown_to_turn:left,countdown_to_turn:right,keep_straight,keep_straight,keep_straight,highway_exit:right,highway_exit,-,-,-,-,-');
  // direction and distance safety: thousands of picks, never a line whose direction or stated distance contradicts the maneuver
  const safe = await E(() => {
    const bad = []; const M = { left: 'right', right: 'left' };
    for (const lvl of Piper.PACKS.genz.levels) { Piper.setLevel(lvl);
      for (let i = 0; i < 600; i++) {
        const dir = i % 2 ? 'left' : 'right', m = [10, 30, 60, 100, 150, 300, 700, 1200][i % 8], t = ['turn', 'end of road', 'off ramp', 'turn'][i % 4];
        const g = Piper.packNav({ type: t, mod: (i % 3 ? '' : 'slight ') + dir }, m), r = g && Piper.packPick(g.cat, g.x); if (!r) continue;
        if (r.dir === M[dir] || r.dir === 'both') bad.push([dir, m, r.text]);
        if (r.ft && Math.abs(r.ft - m * 3.28084) > Math.max(75, r.ft * 0.3)) bad.push([m, r.text]);
        if (r.when === 'now' && m * 3.28084 > 600) bad.push([m, r.text]);
        if (/^turn_(left|right)$/.test(g.cat) && g.cat !== 'turn_' + dir) bad.push([dir, g.cat]);
      }
      for (let i = 0; i < 100; i++) { const r = Piper.packPick('highway_exit', { dir: null, ft: 800 }); if (r && r.dir) bad.push(['exit straight', r.text]); }
    }
    return bad;
  });
  ok('genz: no line ever contradicts the turn or exit direction, or its distance', !safe.length, safe.slice(0, 5));
  ok('genz: a countdown line naming a distance plays only near it; far out a right turn has no fitting line (standard clip)', await E(() => { Piper.setLevel('brainrot'); const C = Piper.ps().man.categories.countdown_to_turn, seen = new Set();
    for (let i = 0; i < 300; i++) seen.add(Piper.packPick('countdown_to_turn', { dir: 'right', ft: 300 }).file);
    const farL = new Set(); for (let i = 0; i < 300; i++) farL.add(Piper.packPick('countdown_to_turn', { dir: 'left', ft: 3900 }).file);
    return seen.has('countdown_to_turn_03.mp3') && !seen.has('countdown_to_turn_02.mp3') && !seen.has('countdown_to_turn_10.mp3') && Piper.packPick('countdown_to_turn', { dir: 'right', ft: 3900 }) === null &&
      [...farL].every((f) => { const r = C.find((x) => x.file === f); return r.ft == null && r.when !== 'now'; }) && farL.has('countdown_to_turn_10.mp3'); }));
  const lv = await E(() => { const out = {}; for (const l of Piper.PACKS.genz.levels) { Piper.setLevel(l); const s = new Set(); for (const c of Object.keys(Piper.ps().man.categories)) for (let i = 0; i < 60; i++) { const r = Piper.packPick(c, { dir: 'left', ft: 400 }); if (r) s.add(r.intensity); } out[l] = [...s].sort().join(); } return out; });
  ok('genz: intensity filter (mild = mild only, medium = no brainrot, brainrot = all three)', lv.mild === 'mild' && lv.medium === 'medium,mild' && lv.brainrot === 'brainrot,medium,mild', lv);
  const rep = await E(() => { Piper.setLevel('brainrot'); const res = { firstMild: true, rep3: 0, nul: 0, hist: true, alt: true };
    for (const c of Object.keys(Piper.ps().man.categories)) { Piper.ps().hist = {}; Piper.packTrip(); const seq = [];
      for (let i = 0; i < 80; i++) { const r = Piper.packPick(c, { dir: c === 'turn_right' ? 'right' : 'left', ft: 1300 }); if (!r) { res.nul++; continue; } if (i === 0 && r.intensity !== 'mild' && !['pass_light', 'combo_lines'].includes(c)) res.firstMild = false; /* those two: every mild line names a light, so it is skipped */ seq.push(r.file); }
      const n = new Set(seq).size; seq.forEach((f, i) => { if (seq.slice(Math.max(0, i - (n > 3 ? 3 : 1)), i).includes(f)) res.rep3++; });   // fewer than 4 lines fit: the history resets, still never twice in a row
      if (Piper.ps().hist[c].length > 5) res.hist = false; }
    // only two lines fit (mild, right turn ~500 ft): history resets when both were heard lately, and they take turns
    Piper.setLevel('mild'); Piper.ps().hist = {}; const two = []; for (let i = 0; i < 12; i++) two.push(Piper.packPick('countdown_to_turn', { dir: 'right', ft: 480 }).file);
    res.alt = new Set(two).size === 2 && two.every((f, i) => !i || f !== two[i - 1]); res.two = two.slice(0, 4); return res; });
  ok('genz: anti-repetition (never one of the last 3, history of 5, first line of a trip is mild, reset when all heard)', rep.firstMild && !rep.rep3 && !rep.nul && rep.hist && rep.alt, rep);
  ok('genz: after the first line of a trip, louder lines show up too', await E(() => { Piper.setLevel('brainrot'); Piper.packTrip(); Piper.ps().hist = {}; const s = new Set(); for (let i = 0; i < 40; i++) s.add(Piper.packPick('start_trip').intensity); return s.size === 3; }));
  // playback through the app's own cue(): pack clips for nav, reroute, traffic; standard English for the rest
  const gzPlay = async (fn, re, ms = 6000) => { await E(() => { Piper.stop(); Piper.log.length = 0; __said.length = 0; }); await E(fn); return pg.waitForFunction((r) => Piper.log.some((k) => new RegExp(r).test(k)), re, { timeout: ms }).then(() => E(() => Piper.log.slice()), () => E(() => ({ log: Piper.log.slice(), q: Piper.queue(), said: __said.slice() }))); };
  await E(() => Piper.setLevel('medium'));
  let r1 = await gzPlay(() => __V.cue(Piper.navKey({ type: 'turn', mod: 'right' }, 90), 'In 300 feet, turn right.', { pre: 'turn', cat: Piper.packNav({ type: 'turn', mod: 'right' }, 90) }), '^genz/countdown_to_turn_');
  ok('genz: turn countdown plays a pack clip that fits a right turn at 300 ft', Array.isArray(r1) && await E((f) => { const r = Piper.ps().man.categories.countdown_to_turn.find((x) => 'genz/' + x.file.replace('.mp3', '') === f); return r && r.dir !== 'left' && (!r.ft || Math.abs(r.ft - 295) <= Math.max(75, r.ft * 0.3)); }, (r1 || []).find((k) => /^genz/.test(k))), r1);
  r1 = await gzPlay(() => __V.cue(null, 'Route recalculated.', { pre: 'reroute', cat: 'reroute' }), '^genz/reroute_'); ok('genz: reroute -> reroute line', Array.isArray(r1), r1);
  r1 = await gzPlay(() => __V.cue('traffic', 'Collision reported ahead'), '^genz/traffic_alert_'); ok('genz: traffic alert -> traffic_alert line', Array.isArray(r1), r1);
  r1 = await gzPlay(() => __V.cue(null, 'Target reached.', { pre: 'arrive', cat: 'arrival' }), '^genz/arrival_'); ok('genz: arrival -> arrival line', Array.isArray(r1), r1);
  r1 = await gzPlay(() => __V.cue(null, 'Target acquired. 2 miles. Arrival in 4 minutes.', { cat: 'start_trip', catThen: '2 miles. Arrival in 4 minutes.' }), '^genz/start_trip_');
  await sleep(1500); ok('genz: nav start -> start_trip line (mild first), then the distance and arrival time in the SAME voice (not the phone voice)', Array.isArray(r1) && await E(() => Piper.said.includes('genz: 2 miles. Arrival in 4 minutes.') && !__said.includes('2 miles. Arrival in 4 minutes.') && /^(start_trip_0[127])$/.test(Piper.log.find((k) => /^genz/.test(k)).slice(5))), await E(() => [Piper.log, Piper.said, __said]));
  // ONE VOICE: an event the pack has no line for is said in the pack's own voice (made by api/tts.py). No standard recording
  // (English or Filipino) is even asked for, and the phone voice stays quiet.
  await E(() => { Piper.stop(); __said.length = 0; Piper.said.length = 0; Piper.log.length = 0; Piper.missing.clear(); __V.cue('rider_left', 'Kai left the ride'); }); await sleep(1800);
  ok('genz: an event with no pack line is said in the same voice (no standard recording, no phone voice)', await E(() => Piper.said.includes('genz: Kai left the ride') && !Piper.missing.has('english/rider_left') && !Piper.missing.has('filipino/rider_left') && !Piper.log.includes('rider_left') && !__said.length), await E(() => [Piper.said, [...Piper.missing], Piper.log, __said]));
  // a pack clip that is missing: the app's line in the same voice (not the standard English clip, not the phone voice)
  await E(() => { for (const r of Piper.ps().man.categories.turn_left) Piper.missing.add('genz/' + r.file.replace('.mp3', '')); Piper.stop(); __said.length = 0; Piper.said.length = 0; __V.cue(Piper.navKey({ type: 'turn', mod: 'left' }, 20), 'Turn left.', { cat: Piper.packNav({ type: 'turn', mod: 'left' }, 20) }); }); await sleep(1800);
  ok('genz: missing pack clip -> the line in the same voice', await E(() => Piper.said.includes('genz: Turn left.') && !Piper.missing.has('english/turn_left_100ft') && !__said.includes('Turn left.')), await E(() => [Piper.said, __said]));
  await E(() => Piper.missing.clear());
  // SAFETY: an emergency never takes a pack line: it is said plainly in the chosen voice. MUTE and VOICE off still let it through, and it cuts a pack clip off
  r1 = await gzPlay(() => __V.cue(null, 'Stay straight.', { cat: { cat: 'keep_straight', x: {} } }), '^genz/keep_straight_'); await sleep(300);
  await E(() => { Piper.said.length = 0; Piper.cue('sos', 'S O S from Kai', { then: 'Kai', cat: 'start_trip' }); }); await sleep(250);
  ok('genz SAFETY: an SOS cuts a pack clip off and is said plainly in the chosen voice, even if handed a pack category', await E(() => Piper.queue()[0] === 'sos' && !Piper.log.some((k) => /^genz\/start_trip/.test(k))) && await until(() => Piper.said.includes('genz: S O S from Kai'), 4000) && await E(() => !Piper.log.includes('sos') && !__said.length), await E(() => [Piper.queue(), Piper.log, Piper.said]));
  await sleep(2500);
  await E(() => { Piper.stop(); Piper.setMuted(true); const v = document.querySelector('#st-voice'); v.checked = false; v.dispatchEvent(new Event('change')); Piper.log.length = 0; Piper.said.length = 0; Piper.setLang('spanish');
    __V.cue('medical', 'Medical emergency'); __V.cue('rider_down', 'Possible crash. Kai may be down'); __V.cue(null, 'Route recalculated.', { cat: 'reroute' }); __V.cue('traffic', 'Collision'); }); await sleep(2500);
  ok('genz SAFETY: muted + VOICE off: medical and rider down are said in the chosen voice, the pack lines and ordinary lines are not', await E(() => Piper.said.join() === 'genz: Medical emergency,genz: Possible crash. Kai may be down' && !Piper.log.length && !__said.length), await E(() => [Piper.said, Piper.log, Piper.queue()]));
  await E(() => { Piper.stop(); Piper.said.length = 0; __V.say('Crash detected. Sending S O S in 8 seconds. Tap I am OK to cancel.', { prio: 3 }); }); await sleep(600);
  ok('genz SAFETY: crash countdown still said with MUTE on and VOICE off', await E(() => __made().includes('Crash detected. Sending S O S in 8 seconds. Tap I am OK to cancel.')), await E(() => Piper.said));
  ok('genz SAFETY: emergencies are never in the pack, and the language setting is untouched', await E(() => !['sos', 'medical', 'rider_down', 'crash'].some((c) => Piper.ps().man.categories[c]) && Piper.lang === 'spanish' && Piper.pack === 'genz'));
  await E(() => { Piper.stop(); Piper.setMuted(false); const v = document.querySelector('#st-voice'); v.checked = true; v.dispatchEvent(new Event('change')); Piper.setLang('filipino'); });
  r1 = await gzPlay(() => document.querySelector('#st-vprev').click(), '^genz/start_trip_'); ok('genz: PREVIEW GEN Z plays a start_trip line', Array.isArray(r1), r1);
  const pv = await E(() => { const s = new Set(); for (let i = 0; i < 30; i++) { Piper.packTrip(); Piper.ps().used.start_trip = 1; s.add(Piper.packPick('start_trip').file); } return s.size; });
  ok('genz: the preview is a random line, not always the same one', pv > 3, pv);
  await E(() => { Piper.stop(); Piper.setPack('standard'); });
  r1 = await gzPlay(() => __V.cue(null, 'Route recalculated.', { cat: 'reroute' }), '^genz/', 1500);
  ok('standard pack: pack categories are ignored (the line is said in Filipino, in the Standard voice)', !Array.isArray(r1) && await E(() => __made().includes('Binago ang ruta.') && Piper.model() === 'newstts'), await E(() => Piper.said));
  ok('standard pack: nav prompt plays the standard clip in the rider language', Array.isArray(await gzPlay(() => __V.cue(Piper.navKey({ type: 'turn', mod: 'left' }, 150), 'In 500 feet, turn left.', { cat: Piper.packNav({ type: 'turn', mod: 'left' }, 150) }), '^turn_left_500ft$')));
  await E(() => { Piper.stop(); Piper.setPack('genz'); });
  /* ---------- G-Thang pack and its EXPLICIT LYRICS (18+) add-on ---------- */
  await E(() => { Piper.stop(); Piper.setMuted(false); Piper.setLang('filipino'); localStorage.removeItem('voiceExplicit.gthang'); });
  await E(() => document.querySelector('#st-vpack [data-p="gthang"]').click());
  await pg.waitForFunction(() => Piper.ps('gthang').man, null, { timeout: 8000 }).catch(() => {});
  ok('gthang: one level, so no intensity picker; the 18+ switch is shown, off', await E(() => Piper.pack === 'gthang' && Piper.level === 'hard' && document.querySelector('#st-vlevel-row').hidden && !document.querySelector('#st-vexplicit-row').hidden && !document.querySelector('#st-vexplicit').checked && !Piper.explicitOn() && !document.querySelector('#st-vpack .vx-badge')));
  const xs = await E(() => { const C = Piper.ps().man.categories, bad = []; for (const c of Object.keys(C)) for (let i = 0; i < 60; i++) { const r = Piper.packPick(c, { dir: c === 'turn_right' ? 'right' : 'left', ft: 1300 }); if (r && (r.explicit || r.intensity === 'explicit')) bad.push(r.file); } return bad; });
  ok('gthang: 18+ off: no explicit line ever picked', !xs.length, xs.slice(0, 3));
  // the switch asks first; cancel keeps it off
  await E(() => { const x = document.querySelector('#st-vexplicit'); x.checked = true; x.dispatchEvent(new Event('change')); });
  ok('gthang: turning 18+ on opens the warning (focus on CANCEL), still off until confirmed', await E(() => { const o = document.querySelector('#vx-ov'); return !o.hidden && o.getAttribute('role') === 'alertdialog' && /18/.test(o.textContent) && /explicit language/i.test(o.textContent) && /sexual and violent/i.test(o.textContent) && /nearby/i.test(o.textContent) && document.activeElement && document.activeElement.id === 'vx-no' && !Piper.explicitOn() && !document.querySelector('#st-vexplicit').checked; }));
  await pg.keyboard.press('Escape');
  ok('gthang: Escape / CANCEL keeps 18+ off', await E(() => document.querySelector('#vx-ov').hidden && !Piper.explicitOn() && localStorage.getItem('voiceExplicit.gthang') !== '1'));
  await E(() => { const x = document.querySelector('#st-vexplicit'); x.checked = true; x.dispatchEvent(new Event('change')); }); await E(() => document.querySelector('#vx-yes').click());
  ok("gthang: I'M 18+, TURN ON: on, kept on the phone, EXPLICIT badge on the pack", await E(() => Piper.explicitOn() && localStorage.getItem('voiceExplicit.gthang') === '1' && document.querySelector('#st-vexplicit').checked && document.querySelector('#vx-ov').hidden && /EXPLICIT/.test(document.querySelector('#st-vpack [data-p="gthang"]').textContent)));
  const xo = await E(() => { const seen = new Set(), bad = []; Piper.packTrip(); Piper.ps().hist = {};
    for (let i = 0; i < 400; i++) { const dir = i % 2 ? 'left' : 'right', c = ['turn_' + dir, 'keep_straight', 'reroute', 'arrival', 'start_trip', 'highway_exit', 'traffic_alert'][i % 7], r = Piper.packPick(c, { dir, ft: c === 'highway_exit' ? 300 : 100 });
      if (!r) continue; if (r.explicit) seen.add(r.file); if (r.dir && r.dir !== dir) bad.push(r.file); if (r.skip) bad.push(r.file); }
    return { n: seen.size, bad }; });
  ok('gthang: 18+ on: explicit lines join the rotation, still direction-correct, never a skipped line', xo.n >= 8 && !xo.bad.length, xo);
  ok('gthang: the first line of each kind on a trip is never an explicit one', await E(() => { let bad = 0; for (let i = 0; i < 40; i++) { Piper.packTrip(); Piper.ps().hist = {}; if (Piper.packPick('arrival').explicit) bad++; } return bad === 0; }));
  // SAFETY: emergencies never take a pack line, explicit or not
  await E(() => { Piper.stop(); Piper.log.length = 0; Piper.said.length = 0; Piper.setMuted(true); const v = document.querySelector('#st-voice'); v.checked = false; v.dispatchEvent(new Event('change'));
    __V.cue('sos', 'S O S from Kai', { then: 'Kai', cat: 'arrival' }); __V.cue('medical', 'Medical emergency', { cat: 'start_trip' }); __V.cue('rider_down', 'Possible crash', { cat: 'reroute' }); }); await sleep(3500);
  ok('gthang + 18+ SAFETY: SOS, medical, rider down are said plainly in the chosen voice (never a pack line, explicit or not), muted and VOICE off', await E(() => Piper.said.join() === 'gthang: S O S from Kai,gthang: Medical emergency,gthang: Possible crash' && !Piper.log.some((k) => /^gthang\//.test(k)) && !__said.length), await E(() => [Piper.said, Piper.log]));
  await E(() => { Piper.stop(); Piper.said.length = 0; __V.say('Crash detected. Sending S O S in 8 seconds. Tap I am OK to cancel.', { prio: 3, cat: 'arrival' }); }); await sleep(600);
  ok('gthang + 18+ SAFETY: crash countdown is the plain line in the chosen voice', await E(() => __made().includes('Crash detected. Sending S O S in 8 seconds. Tap I am OK to cancel.') && !Piper.log.some((k) => /^gthang\//.test(k))), await E(() => [Piper.said, Piper.log]));
  await E(() => { Piper.stop(); Piper.setMuted(false); const v = document.querySelector('#st-voice'); v.checked = true; v.dispatchEvent(new Event('change')); });
  // turning 18+ off is instant: no dialog, and a queued or playing explicit line goes
  await E(() => { Piper.stop(); const r = Piper.ps().man.categories.keep_straight.find((x) => x.explicit); window.__xr = r.file; const p0 = Piper.packPick; Piper.packPick = (c, x, id) => (c === 'keep_straight' ? r : p0(c, x, id));
    __V.cue(null, 'Stay straight.', { cat: { cat: 'keep_straight', x: {} } }); __V.cue(null, 'Route recalculated.', { cat: 'reroute' }); Piper.packPick = p0; }); await sleep(600);
  const xq = await E(() => Piper.queue());
  await E(() => { const x = document.querySelector('#st-vexplicit'); x.checked = false; x.dispatchEvent(new Event('change')); }); await sleep(200);
  ok('gthang: 18+ off is instant (no dialog), the explicit line playing stops, the badge goes', await E((q0) => q0[0] === window.__xr.replace('.mp3', '') && !Piper.explicitOn() && document.querySelector('#vx-ov').hidden && !Piper.queue().includes(q0[0]) && !document.querySelector('#st-vpack .vx-badge'), xq), [xq, await E(() => Piper.queue())]);
  r1 = await gzPlay(() => __V.cue('traffic', 'Collision reported ahead'), '^gthang/traffic_alert_');
  ok('gthang: traffic plays only a line that does not offer a reroute', Array.isArray(r1) && await E((f) => { const r = Piper.ps().man.categories.traffic_alert.find((x) => 'gthang/' + x.file.replace('.mp3', '') === f); return r && !r.skip && !r.explicit; }, (r1 || []).find((k) => /^gthang/.test(k))), r1);
  ok('packs: lines naming a traffic light, or offering a reroute, never play (no light data, no reroute button)', await E(() => { let bad = 0; for (const id of ['genz', 'gthang']) { const was = Piper.pack; Piper.pack = id; for (let i = 0; i < 200; i++) for (const c of ['turn_left', 'turn_right', 'traffic_alert']) { const r = Piper.packPick(c, { dir: c === 'turn_right' ? 'right' : 'left', ft: 50 }); if (r && (r.skip || /\blight\b|reroute|new route/i.test(r.text))) bad++; } Piper.pack = was; } return bad === 0; }));
  ok('packs: a right turn far out with no fitting countdown line falls back (standard English clip)', await E(() => { const was = Piper.pack; Piper.pack = 'genz'; const r = Piper.packPick('countdown_to_turn', { dir: 'right', ft: 3900 }); Piper.pack = was; return r === null; }));
  { const pz2 = await E(() => Piper.precache(['gthang'])); ok('save offline: G-Thang without the 18+ clips while that is off (' + GTN + ')', pz2.ok === GTN && !pz2.miss, pz2); }
  await E(() => Piper.setExplicit(true)); { const pz3 = await E(() => Piper.precache(['gthang'])); ok('save offline: with 18+ on, its clips too (' + (GTN + GTX) + ')', pz3.total === GTN + GTX && !pz3.miss, pz3); }
  await E(() => { Piper.setExplicit(false); Piper.stop(); Piper.setPack('genz'); });
  // memory: decoded clips are capped, emergency clips are kept
  ok('memory: decoded clips are capped at 48, SOS / medical / rider down kept', await E(async () => { const ks = Piper.ps('genz').man.categories; const all = [].concat(...Object.values(ks).map((r) => r.map((x) => x.file.replace('.mp3', ''))));
    for (const k of all.slice(0, 90)) await Piper.has(k, 'genz'); return Piper.clips.size <= 48 && Piper.clips.has('filipino/sos') && Piper.clips.has('filipino/medical'); }), await E(() => Piper.clips.size));
  ok('a11y: pack, intensity and language buttons say which one is on (aria-pressed)', await E(() => document.querySelector('#st-vpack [data-p="genz"]').getAttribute('aria-pressed') === 'true' && document.querySelector('#st-vpack [data-p="gthang"]').getAttribute('aria-pressed') === 'false' && document.querySelector('#st-vlang [data-l="filipino"]').getAttribute('aria-pressed') === 'true'));
  // offline: the service worker serves saved clips with no network
  const ctl = await pg.evaluate(async () => { await navigator.serviceWorker.ready; return !!navigator.serviceWorker.controller; });
  if (!ctl) { await pg.reload(); await pg.waitForFunction(() => window.Piper && navigator.serviceWorker.controller, null, { timeout: 20000 }); }
  const pre = await E(() => Piper.precache(['filipino', 'english']));
  ok('save offline: Filipino saved, English skipped after one probe', pre.ok === 64 && pre.miss === 64, pre);
  const pz = await E(() => Piper.precache(['genz']));
  ok('save offline: every Gen Z clip it can play saved (' + GZN + ', not the never-played ones)', pz.ok === GZN && !pz.miss, pz);
  // no signal: the site itself goes away (Playwright's offline switch does not reach service-worker fetches)
  await new Promise((r) => { srv.close(r); socks.forEach((c) => c.destroy()); });
  const off = await E(async () => { const r = await fetch('audio/filipino/viciniti_ride_paused.mp3'); const r2 = await fetch('audio/english/viciniti_sos.mp3'); const r3 = await fetch('audio/genz/arrival_03.mp3'); window.__gzOff = [r3.status, r3.headers.get('content-type')]; Piper.clips.clear(); Piper.missing.clear(); Piper.setLang('filipino'); return [r.status, r.headers.get('content-type'), r2.status, await Piper.has('rider_left')]; });
  ok('offline: saved clip served, unsaved one is not a stand-in page', off[0] === 200 && /audio/.test(off[1]) && off[2] === 504 && off[3] === true, off);
  const rg = await E(async () => { const u = 'audio/filipino/viciniti_ride_paused.mp3', full = (await (await fetch(u)).arrayBuffer()).byteLength;
    const a = await fetch(u, { headers: { Range: 'bytes=0-1' } }), z = await fetch(u, { headers: { Range: 'bytes=' + (full + 5) + '-' } });
    const au = new Audio(u); const played = await au.play().then(() => new Promise((r) => { au.onended = () => r(true); setTimeout(() => r(false), 4000); }), () => false);
    return { s: a.status, cr: a.headers.get('content-range'), n: (await a.arrayBuffer()).byteLength, full, bad: z.status, played }; });
  ok('offline: a saved Gen Z clip is served with no network', await E(() => window.__gzOff[0] === 200 && /audio/.test(window.__gzOff[1])), await E(() => window.__gzOff));
  ok('offline: a Range request gets a 206 slice of the saved clip (iOS), and an <audio> tag plays it', rg.s === 206 && rg.n === 2 && rg.cr === 'bytes 0-1/' + rg.full && rg.bad === 416 && rg.played, rg);
  ok('sw.js audio cache name matches Piper.CACHE', fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8').includes("AUDIO='" + (await E(() => Piper.CACHE)) + "'"));
  // every real clip in all three languages decodes in the browser's own audio engine (read straight from audio/)
  { const c3 = await b.newContext(); await c3.route('http://clips.test/**', (r) => { const p = new URL(r.request().url()).pathname, f = path.join(ROOT, p);
      if (p === '/') return r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>clips</title>' });
      if (!f.startsWith(path.join(ROOT, 'audio')) || !fs.existsSync(f)) return r.fulfill({ status: 404, body: '' }); r.fulfill({ status: 200, contentType: 'audio/mpeg', body: fs.readFileSync(f) }); });
    const p3 = await c3.newPage(); await p3.goto('http://clips.test/');
    const dc = await p3.evaluate(async (M) => { const ac = new OfflineAudioContext(1, 22050, 22050), out = { ok: 0, absent: 0, bad: [] };
      for (const l of Object.keys(M.languages)) for (const k of M.keys) {
        const r = await fetch('/audio/' + l + '/viciniti_' + k + '.mp3'); if (!r.ok) { out.absent++; continue; }
        try { const a = await ac.decodeAudioData(await r.arrayBuffer()); const d = a.getChannelData(0); let pk = 0; for (let i = 0; i < d.length; i += 4) pk = Math.max(pk, Math.abs(d[i]));
          if (a.duration < 0.5 || pk < 0.05) out.bad.push(l + '/' + k + ' ' + a.duration.toFixed(2) + 's peak ' + pk.toFixed(2)); else out.ok++; } catch (e) { out.bad.push(l + '/' + k + ' ' + e.message); } }
      return out; }, M);
    ok('every real clip decodes, is longer than half a second and is not silent' + (dc.absent ? ' (' + dc.absent + ' not uploaded yet)' : ''), dc.bad.length === 0 && dc.ok > 0, dc);
    await c3.close(); }
  ok('no page errors', errs.length === 0, errs);
  await b.close(); fs.rmSync(FIX, { recursive: true, force: true });
  if (results.includes(false)) process.exit(1);
})().catch((e) => { console.log('FATAL', e.message.slice(0, 700)); process.exit(1); });
