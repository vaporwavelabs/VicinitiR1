/* Voice pack (js/piper.js): language, mute, priority queue, fallback to the spoken line, ride triggers and offline cache.
   `node tests/piper.js --check` only checks that every key in audio/manifest.json has a file in all three folders.
   The browser test plays the real clips in audio/ (short beeps made with ffmpeg stand in for any that are missing).
   English is served as "not uploaded" (404) so the fallback to the phone voice is still tested; the real English
   clips are covered by --check and by the decode check at the end. Waits poll for the result instead of sleeping a
   fixed time, since the real recordings run 1 to 5 seconds. */
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http'), { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..'), M = JSON.parse(fs.readFileSync(path.join(ROOT, 'audio/manifest.json'), 'utf8'));
const results = []; const ok = (name, pass, info) => { results.push(!!pass); console.log((pass ? 'PASS ' : 'FAIL ') + name + (info !== undefined ? ' ' + JSON.stringify(info) : '')); };

if (process.argv.includes('--check')) {
  ok('manifest has 64 keys', M.keys.length === 64 && M.count === 64);
  for (const l of Object.keys(M.languages)) { const miss = M.keys.filter((k) => !fs.existsSync(path.join(ROOT, 'audio', l, 'viciniti_' + k + '.mp3'))); ok(l + ' clips present', !miss.length, miss.length ? miss.length + ' missing, e.g. ' + miss.slice(0, 3).join(', ') : undefined); }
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
  const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webp: 'image/webp', jpg: 'image/jpeg', json: 'application/json', webmanifest: 'application/manifest+json', bin: 'application/octet-stream', mp3: 'audio/mpeg' };
  const srv = http.createServer((q, r) => {
    const p = decodeURIComponent(new URL(q.url, 'http://x').pathname);
    let f = path.join(ROOT, p === '/' ? 'index.html' : p);
    if (/^\/audio\/english\//.test(p)) { r.writeHead(404, { 'content-type': 'text/plain' }); return r.end('not found'); }   // a language not uploaded yet
    const m = p.match(/^\/audio\/(\w+)\/(viciniti_\w+\.mp3)$/); if (m && !fs.existsSync(f)) f = path.join(FIX, m[1], m[2]);
    if ((!f.startsWith(ROOT) && !f.startsWith(FIX)) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404, { 'content-type': 'text/plain' }); return r.end('not found'); }
    r.writeHead(200, { 'content-type': MIME[f.split('.').pop()] || 'application/octet-stream', 'cache-control': 'no-cache' }); r.end(fs.readFileSync(f));
  });
  const socks = new Set(); srv.on('connection', (c) => { socks.add(c); c.on('close', () => socks.delete(c)); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r)); const BASE = 'http://127.0.0.1:' + srv.address().port + '/';
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, geolocation: { latitude: 32.7157, longitude: -117.1611 }, permissions: ['geolocation'] });
  const pg = await ctx.newPage(); const errs = [];
  pg.on('pageerror', (e) => errs.push(e.message.slice(0, 200)));
  await pg.goto(BASE); await pg.waitForFunction(() => window.Piper && window.__V, null, { timeout: 20000 });
  // the speech engine is replaced by a recorder; the clips really play
  await pg.evaluate(() => { window.__said = []; Voice.speak = (m) => { if (Voice.voiceOn()) __said.push(m); }; localStorage.removeItem('voiceLang'); });
  const E = (f, a) => pg.evaluate(f, a), sleep = (ms) => pg.waitForTimeout(ms);
  const until = (f, ms = 10000, a) => pg.waitForFunction(f, a, { timeout: ms, polling: 100 }).then(() => true, () => false);   // poll until true (real clips run 1 to 5 s)

  ok('default language is Filipino', await E(() => Piper.lang) === 'filipino');
  ok('64 keys, same as audio/manifest.json', await E((k) => Piper.KEYS.length === 64 && JSON.stringify(Piper.KEYS) === JSON.stringify(k), M.keys));
  ok('settings: language buttons and mute', await E(() => document.querySelectorAll('#st-vlang button').length === 3 && !!document.querySelector('#st-vmute') && !!document.querySelector('#mn-mute') && !!document.querySelector('#mn-vlang')));
  ok('distance snaps to the nearest recording', await E(() => [Piper.keyFt('drifting', 90), Piper.keyFt('drifting', 280), Piper.keyFt('drifting', 760), Piper.keyFt('drifting', 2900), Piper.keyFt('drifting', 4000), Piper.key('lead_distance', 100)].join()) === 'drifting_100ft,drifting_300ft,drifting_1000ft,drifting_2500ft,,lead_distance_300ft');
  ok('nav steps map to turn clips', await E(() => [Piper.navKey({ type: 'turn', mod: 'left' }, 150), Piper.navKey({ type: 'turn', mod: 'slight right' }, 30), Piper.navKey({ type: 'continue', mod: 'straight' }, 450), Piper.navKey({ type: 'roundabout', mod: 'right' }, 100), Piper.navKey({ type: 'turn', mod: 'uturn' }, 100)].join()) === 'turn_left_500ft,turn_right_100ft,continue_straight_1500ft,,');

  // priority: a long turn prompt is cut off by an SOS; a second prompt waits behind the SOS and plays after it
  await E(() => Piper.play('turn_left_500ft')); await until(() => !Piper.el.paused && Piper.el.currentTime > 0, 4000);
  const q1 = await E(() => ({ q: Piper.queue(), playing: !Piper.el.paused && Piper.el.currentTime > 0 }));
  ok('nav clip playing', q1.q[0] === 'turn_left_500ft' && q1.playing, q1);
  await E(() => { Piper.cue('turn_right_300ft', 'In 300 feet, turn right.'); Piper.cue('sos', 'S O S from Kai', { then: 'Kai' }); }); await sleep(150);
  const q2 = await E(() => Piper.queue());
  ok('SOS cuts the nav prompt off, second prompt waits behind it', q2[0] === 'sos' && !q2.includes('turn_left_500ft') && q2[1] === 'turn_right_300ft', q2);
  await E(() => Piper.cue('turn_left_100ft', 'Turn left.')); await sleep(100);
  ok('a nav prompt never interrupts the SOS', (await E(() => Piper.queue()))[0] === 'sos');
  ok('name spoken after the SOS clip', await until(() => __said.includes('Kai'), 10000), await E(() => __said));
  ok('queue drains', await until(() => Piper.queue().length === 0, 15000), await E(() => Piper.queue()));

  // missing clip: the app's line is spoken instead
  await E(() => { __said.length = 0; Piper.setLang('english'); Piper.cue('hazard', 'Road hazard reported'); });
  ok('missing clip falls back to the spoken line', await until(() => __said.includes('Road hazard reported'), 5000), await E(() => __said));
  ok('language is kept on the phone', await E(() => localStorage.getItem('voiceLang')) === 'english');
  await E(() => Piper.setLang('spanish')); ok('spanish clips used', await E(() => Piper.has('ride_started')));

  // mute
  await E(() => Piper.setMuted(true));
  ok('mute: turn prompt is silent, speech engine off too, kept', await E(() => Piper.cue('turn_left_100ft', 'Turn left.') === false && !Piper.queue().length && Voice.voiceOn() === false && localStorage.getItem('voiceMute') === '1'));
  await E(() => { Piper.log.length = 0; __said.length = 0; Piper.cue('sos', 'S O S from Dee', { then: 'Dee' }); }); await sleep(250);
  ok('mute: SOS still plays', await E(() => Piper.queue()[0] === 'sos' && Piper.log.includes('sos') && !Piper.el.paused && Piper.el.volume === 1), await E(() => [Piper.queue(), Piper.log]));
  await E(() => Piper.setMuted(true)); await sleep(100);
  ok('mute again while the SOS plays: it keeps playing', await E(() => Piper.queue()[0] === 'sos' && !Piper.el.paused));
  ok('mute: name after the SOS is spoken too', await until(() => __said.includes('Dee'), 10000), await E(() => __said));
  // muted and the VOICE switch off: the app's own cue() still lets emergencies through, clip or phone voice
  await E(() => { const v = document.querySelector('#st-voice'); v.checked = false; v.dispatchEvent(new Event('change')); Piper.log.length = 0; __said.length = 0; __V.cue('turn_right_300ft', 'In 300 feet, turn right.'); __V.cue('medical', 'Medical emergency'); });
  ok('mute + voice off: medical clip plays, turn does not', await until(() => Piper.log.includes('medical'), 10000) && await E(() => !Piper.log.includes('turn_right_300ft') && !Piper.queue().includes('turn_right_300ft')), await E(() => [Piper.log, Piper.queue()]));
  await until(() => !Piper.busy(), 10000);
  await E(() => { Piper.setLang('english'); __said.length = 0; __V.cue('rider_down', 'Possible crash. Kai may be down', { then: 'Kai' }); __V.cue('hazard', 'Road hazard'); });
  ok('mute + voice off + no clip: rider down spoken by the phone voice, hazard is not', await until(() => __said.includes('Possible crash. Kai may be down'), 5000) && await E(() => !__said.includes('Road hazard')), await E(() => __said));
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
  await E(async () => { window.__busy = 0; window.__cancels = 0; Object.defineProperty(speechSynthesis, 'speaking', { configurable: true, get: () => Date.now() < __busy });
    speechSynthesis.cancel = () => { __cancels++; __busy = 0; }; Voice.speak = (m) => { if (Voice.voiceOn()) { __said.push(m); __busy = Date.now() + 3000; } };
    Object.assign(Safety.cfg, { stillFor: 1200, settle: 2500, countdown: 8, lookback: 4000 }); Safety._speed = () => window.__sp || 0; await Safety.enable(true); });
  await hit(0.2); await sleep(400);
  await E(() => { Piper.stop(); __said.length = 0; Piper.setMuted(true); const v = document.querySelector('#st-voice'); v.checked = false; v.dispatchEvent(new Event('change')); });
  const cdA = await crash(); await sleep(300);
  ok('crash countdown: spoken with MUTE on and VOICE off', cdA && await E((l) => __said.includes(l), LINE), await E(() => [__said, Safety.state.state]));
  await E(() => { document.getElementById('cd-ok').click(); Piper.stop(); Piper.setMuted(false); const v = document.querySelector('#st-voice'); v.checked = true; v.dispatchEvent(new Event('change')); __said.length = 0; }); await sleep(4300);
  const cdB = await crash(); await sleep(300);
  const c0 = await E(() => __cancels);
  await E(() => { document.querySelector('#mn-mute').click(); }); await sleep(300);
  ok('crash countdown: pressing MUTE mid-line does not stop it', cdB && await E((a) => [Piper.muted, Piper.queue()[0] === a[0], __cancels === a[1], speechSynthesis.speaking].every(Boolean), [LINE, c0]), await E(() => [Piper.muted, Piper.queue(), __cancels, __said]));
  await E(() => Piper.cue('sos', 'S O S from Kai', { then: 'Kai' })); await sleep(250);
  ok('an SOS still cuts the crash countdown off (the countdown line plays again after it)', await E((l) => Piper.queue()[0] === 'sos' && Piper.queue().includes(l) && __cancels > 0, LINE), await E(() => Piper.queue()));
  await E(() => { document.getElementById('cd-ok').click(); Safety.disable(); Piper.stop(); Piper.setMuted(false); delete speechSynthesis.speaking; delete speechSynthesis.cancel; Voice.speak = (m) => { if (Voice.voiceOn()) __said.push(m); }; });
  // no voice pack at all (js/piper.js missing): the app still runs and an SOS is still spoken with VOICE off
  { const c2 = await b.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } }); await c2.route('**/js/piper.js', (r) => r.fulfill({ status: 404, body: '' }));
    const p2 = await c2.newPage(), e2 = []; p2.on('pageerror', (e) => e2.push(e.message.slice(0, 200)));
    await p2.goto(BASE); await p2.waitForFunction(() => window.__V && window.Voice, null, { timeout: 20000 });
    const r2 = await p2.evaluate(() => { window.__said = []; Voice.speak = (m) => { if (Voice.voiceOn()) __said.push(m); }; const v = document.querySelector('#st-voice'); v.checked = false; v.dispatchEvent(new Event('change'));
      __V.cue('sos', 'S O S from Kai'); __V.cue('turn_left_100ft', 'Turn left.'); __V.cue(null, 'Hello'); return { said: __said, piper: !!window.Piper }; });
    ok('without js/piper.js: no errors, SOS spoken with VOICE off, the rest silent', !r2.piper && r2.said.join('|') === 'S O S from Kai' && !e2.length, { r2, e2 });
    await c2.close(); }
  // offline: the service worker serves saved clips with no network
  const ctl = await pg.evaluate(async () => { await navigator.serviceWorker.ready; return !!navigator.serviceWorker.controller; });
  if (!ctl) { await pg.reload(); await pg.waitForFunction(() => window.Piper && navigator.serviceWorker.controller, null, { timeout: 20000 }); }
  const pre = await E(() => Piper.precache(['filipino', 'english']));
  ok('save offline: Filipino saved, English skipped after one probe', pre.ok === 64 && pre.miss === 64, pre);
  // no signal: the site itself goes away (Playwright's offline switch does not reach service-worker fetches)
  await new Promise((r) => { srv.close(r); socks.forEach((c) => c.destroy()); });
  const off = await E(async () => { const r = await fetch('audio/filipino/viciniti_ride_paused.mp3'); const r2 = await fetch('audio/english/viciniti_sos.mp3'); Piper.clips.clear(); Piper.missing.clear(); Piper.setLang('filipino'); return [r.status, r.headers.get('content-type'), r2.status, await Piper.has('rider_left')]; });
  ok('offline: saved clip served, unsaved one is not a stand-in page', off[0] === 200 && /audio/.test(off[1]) && off[2] === 504 && off[3] === true, off);
  const rg = await E(async () => { const u = 'audio/filipino/viciniti_ride_paused.mp3', full = (await (await fetch(u)).arrayBuffer()).byteLength;
    const a = await fetch(u, { headers: { Range: 'bytes=0-1' } }), z = await fetch(u, { headers: { Range: 'bytes=' + (full + 5) + '-' } });
    const au = new Audio(u); const played = await au.play().then(() => new Promise((r) => { au.onended = () => r(true); setTimeout(() => r(false), 4000); }), () => false);
    return { s: a.status, cr: a.headers.get('content-range'), n: (await a.arrayBuffer()).byteLength, full, bad: z.status, played }; });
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
