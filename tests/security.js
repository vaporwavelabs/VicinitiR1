const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const fs = require('fs'), ROOT = path.join(__dirname, '..');
  const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webp: 'image/webp', jpg: 'image/jpeg', json: 'application/json', mp3: 'audio/mpeg', webmanifest: 'application/manifest+json', bin: 'application/octet-stream' };
  const VJ = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
  const hdrFor = (p) => { const out = {}; for (const h of VJ.headers) { const re = new RegExp('^' + h.source.replace(/\(\.\*\)/g, '.*') + '$'); if (re.test(p)) h.headers.forEach((x) => (out[x.key] = x.value)); } return out; };
  const results = []; const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail) : '')); };
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const open = async () => {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, geolocation: { latitude: 32.7157, longitude: -117.1611 }, permissions: ['geolocation'], serviceWorkers: 'block' });
    // the site is served with the same response headers production uses (from vercel.json), so the content policy is really enforced here
    await ctx.route('http://localhost:8080/**', (r) => { const p = new URL(r.request().url()).pathname, f = path.join(ROOT, p === '/' ? 'index.html' : p); if (!f.startsWith(ROOT) || !fs.existsSync(f)) return r.fulfill({ status: 404, body: 'not found' }); r.fulfill({ status: 200, contentType: MIME[f.split('.').pop()] || 'application/octet-stream', headers: hdrFor(p), body: fs.readFileSync(f) }); });
    await ctx.route(/https:\/\/overpass(-api\.de|\.private\.coffee|\.kumi\.systems)\//, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ elements: [{ type: 'node', id: 1, lat: 32.718, lon: -117.16, tags: { amenity: 'fuel', name: '<img src=x onerror=window.__pwn=1>' } }] }) }));
    const pg = await ctx.newPage(); const errs = [], csp = [];
    await pg.addInitScript(() => { window.__csp = []; document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI)); });
    pg.on('pageerror', (e) => errs.push(e.message.slice(0, 200))); pg.on('console', (m) => { if (/Content Security Policy|Refused to/i.test(m.text())) csp.push(m.text().slice(0, 200)); });
    return { ctx, pg, errs, csp };
  };

  // ---- 1. the content security policy does not break the app ----
  let { ctx, pg, errs, csp } = await open();
  const resp = await pg.goto('http://localhost:8080/'); await pg.waitForTimeout(4000);
  const hd = resp.headers();
  check('the page is served with a content security policy that runs scripts from this site only (and the sign-in bot check), and the other protective headers', /script-src 'self' https:\/\/challenges\.cloudflare\.com;/.test(hd['content-security-policy'] || '') && !/unsafe-inline/.test((hd['content-security-policy'] || '').split('script-src')[1].split(';')[0]) && /frame-ancestors 'none'/.test(hd['content-security-policy']) && hd['x-content-type-options'] === 'nosniff' && hd['x-frame-options'] === 'DENY' && /geolocation=\(self\)/.test(hd['permissions-policy'] || ''), Object.keys(hd).filter((k) => /policy|x-/.test(k)));
  check('the sign-in, map and QR libraries are served from this site (no public CDN can change what runs; only the bot check comes from Cloudflare)', await pg.evaluate(() => { const ext = Array.from(document.scripts).map((x) => x.src).filter((u) => u && new URL(u).origin !== location.origin && new URL(u).origin !== 'https://challenges.cloudflare.com'); return !!window.supabase && ext.length === 0 && new URL(document.querySelector('script[src*="supabase"]').src).pathname === '/vendor/supabase.js'; }));
  { const crypto = require('crypto'), fs2 = require('fs'), pth = require('path'); check('…and the sign-in library file is the published one, byte for byte (sha384)', 'sha384-' + crypto.createHash('sha384').update(fs2.readFileSync(pth.join(__dirname, '..', 'vendor', 'supabase.js'))).digest('base64') === 'sha384-0w2KAL2YHP6wKOkUDzkCDGgVvfmHnj02DHeQ6XcHOgTfFsGyonKOpShMH1x6nk9o'); }
  await pg.evaluate(() => document.getElementById('btn-demo').click()); await pg.waitForTimeout(6500);
  await pg.click('#gc-btn'); await pg.waitForTimeout(400); await pg.fill('#gc-text', 'hi'); await pg.keyboard.press('Enter'); await pg.click('#gc-x');
  await pg.click('#sr-btn'); await pg.waitForTimeout(300); await pg.click('#sr-pan [data-k=gas]'); await pg.waitForTimeout(1500); await pg.click('#sr-x'); await pg.click('#sr-x').catch(() => {}); await pg.mouse.click(195, 600);
  await pg.click('#rl-rc'); await pg.waitForTimeout(3000); await pg.click('#rl-pov'); await pg.waitForTimeout(1200); await pg.click('#rl-rc'); await pg.waitForTimeout(1200);
  await pg.evaluate(() => document.querySelector('[data-share=flyer]').click()); await pg.waitForTimeout(1200); await pg.click('#fl-x');
  await pg.click('#rl-ov'); await pg.waitForTimeout(800);
  const live = await pg.evaluate(() => ({ ui2: !!window.UI2, canvas: document.querySelectorAll('#map canvas').length, markers: document.querySelectorAll('#map .maplibregl-marker').length, fonts: document.fonts.check('700 20px Doto'), csp: window.__csp }));
  check('under that policy the app still works: map, markers, chat, search, roll call, flyer maker, map looks', live.ui2 && live.canvas === 1 && live.markers >= 4 && live.csp.length === 0 && csp.length === 0 && errs.length === 0, { live, csp, errs });
  // the voice pack plays its clips from blob: URLs; the policy must let them through
  await pg.evaluate(() => { window.__csp.length = 0; Piper.stop(); Piper.log.length = 0; Piper.play('roll_call'); });
  const vp = await pg.waitForFunction(() => Piper.log.includes('roll_call') && !Piper.el.paused && Piper.el.currentTime > 0, null, { timeout: 8000 }).then(() => true, () => false);
  const vx = await pg.evaluate(() => ({ src: Piper.el.src.slice(0, 5), csp: window.__csp, err: Piper.el.error && Piper.el.error.code }));
  check('under that policy a voice clip still plays', vp && vx.src === 'blob:' && vx.csp.length === 0 && !vx.err, vx);
  await pg.evaluate(() => Piper.stop());
  check('the policy blocks an injected inline script', await pg.evaluate(() => { const s = document.createElement('script'); s.textContent = 'window.__inline = 1'; document.head.appendChild(s); return window.__inline === undefined; }));

  // ---- 2. hostile text from other riders and from place data cannot run code ----
  const evil = '<img/src=x/onerror=window.__pwn=1>';
  await pg.evaluate((evil) => { const S = __V.S; window.__pwn = undefined; window.__csp.length = 0;
    S.members.get('dee').profile.display_name = evil; S.members.get('tony').profile.display_name = '"><svg/onload=window.__pwn=1>';
    S.ride.name = evil; S.ride.meeting_label = evil;
    S.feed.unshift({ id: 'x1', type: 'message', user_id: 'dee', payload: { text: evil }, created_at: new Date().toISOString() }, { id: 'x2', type: 'message', user_id: 'tony', payload: { text: evil, alert: 'hazard' }, created_at: new Date().toISOString() });
    S.map.setMarkers([{ id: 'zz', lat: 32.84, lng: -117.14, label: evil, color: 'red;background:url(x)" onmouseover="window.__pwn=1' }]);
    S.map.setMeetingSpot(32.85, -117.15, evil); }, evil);
  await pg.waitForTimeout(2500);
  await pg.click('#gc-btn'); await pg.waitForTimeout(600);
  await pg.click('#sr-btn').catch(() => {}); await pg.evaluate(() => document.querySelector('#sr-pan [data-k=gas]').click()); await pg.waitForTimeout(1600);
  await pg.evaluate(() => { __V.go('riders'); }); await pg.waitForTimeout(900); await pg.evaluate(() => { __V.go('rollcall'); }); await pg.waitForTimeout(2500);
  await pg.evaluate(() => { document.querySelectorAll('#map .rider-mark').forEach((e) => e.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))); });
  const x = await pg.evaluate(() => ({ pwn: window.__pwn, injected: document.querySelectorAll('img[src="x"], svg[onload], [onmouseover], [onerror]').length, marker: (() => { const m = Array.from(document.querySelectorAll('#map .rider-mark')).find((e) => /img\/src/.test(e.textContent)); return m ? { text: m.textContent.slice(0, 40), colorOk: /138, 143, 156|#8a8f9c/.test(m.style.getPropertyValue('--rc') + m.innerHTML) } : null; })(), chat: Array.from(document.querySelectorAll('#gc-list .gc-m p')).some((p) => /<img\/src=x/.test(p.textContent)), banner: document.getElementById('gc-bw').textContent.slice(0, 30), place: Array.from(document.querySelectorAll('#sr-res .sr-row b')).map((e) => e.textContent.slice(0, 30)), csp: window.__csp }));
  check('a rider name, ride name, chat message, alert, marker label or place name containing HTML is shown as plain text and nothing runs', x.pwn === undefined && x.injected === 0 && x.marker && x.marker.text.includes('<img/src=x') && x.chat && x.csp.length === 0, x);
  const col = await pg.evaluate(() => { __V.S.map.setMarkers([{ id: 'zz9', lat: 32.84, lng: -117.14, label: 'Z', color: 'red;background:url(x)" onmouseover="window.__pwn=1' }]); const all = Array.from(document.querySelectorAll('#map .rider-mark')); const m = all[all.length - 1]; return { n: all.length, rc: m && m.style.getPropertyValue('--rc'), handlers: document.querySelectorAll('#map [onmouseover]').length, html: m && m.innerHTML.slice(0, 160) }; });
  check('a hostile colour value on a map marker is replaced with a safe one', col.rc === '#8a8f9c' && col.handlers === 0 && !/url\(x\)/.test(col.html), col);
  check('no page errors', errs.length === 0, errs); await ctx.close();

  // ---- 3. remember me ----
  ({ ctx, pg, errs, csp } = await open());
  const jwt = (o) => 'e30.' + Buffer.from(JSON.stringify(o)).toString('base64url') + '.sig', now = Math.floor(Date.now() / 1000);
  const session = { access_token: jwt({ sub: '11111111-1111-4111-8111-111111111111', exp: now + 3600, role: 'authenticated', email: 't@example.com' }), token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: 'r1', user: { id: '11111111-1111-4111-8111-111111111111', aud: 'authenticated', role: 'authenticated', email: 't@example.com', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() } };
  await ctx.route('**/auth/v1/token**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(session) }));
  await ctx.route('**/auth/v1/user**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(session.user) }));
  await ctx.route('**/auth/v1/logout**', (r) => r.fulfill({ status: 204, body: '' }));
  await ctx.route('**/rest/v1/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: /profiles/.test(r.request().url()) ? JSON.stringify({ id: session.user.id, display_name: 'Tess', onboarded: true }) : '[]' }));
  await ctx.route('**/realtime/**', (r) => r.abort());
  const KEY = 'sb-ylcklrqefdgrvophdacx-auth-token';
  const where = () => pg.evaluate((k) => ({ local: !!localStorage.getItem(k), session: !!sessionStorage.getItem(k), flag: localStorage.getItem('rememberMe'), email: localStorage.getItem('lastEmail'), scr: document.querySelector('.screen.active')?.dataset.screen }), KEY);
  const signIn = async (remember) => { await pg.goto('http://localhost:8080/'); await pg.waitForTimeout(3000); const box = await pg.$('#li-rem'); if ((await box.isChecked()) !== remember) await pg.click('.au-rem'); await pg.fill('#li-email', 't@example.com'); await pg.fill('#li-pass', 'pw123456'); await pg.click('#btn-login'); await pg.waitForTimeout(3500); };
  await pg.goto('http://localhost:8080/'); await pg.waitForTimeout(3000);
  const ui = await pg.evaluate(() => { const b = document.getElementById('li-rem'), l = b.closest('label'), r = l.getBoundingClientRect(), e = document.getElementById('li-err').getBoundingClientRect(), p = document.getElementById('li-pass').getBoundingClientRect(); return { checked: b.checked, text: l.innerText.trim(), below: r.top >= p.bottom, h: Math.round(r.height), visible: r.width > 100 }; });
  check('sign-in has a "Remember me" box, ticked by default, under the password', ui.checked && ui.text === 'Remember me' && ui.below && ui.visible, ui);
  await pg.screenshot({ path: path.join(__dirname, 'shots', 'remember-me.png') });
  await signIn(false); const off = await where();
  check('unticked: signed in, but the sign-in is kept only for this browser session and the email is not stored', off.session && !off.local && off.flag === '0' && off.email === null && off.scr === 'home', off);
  await pg.evaluate(() => document.getElementById('btn-signout').click()); await pg.waitForTimeout(1500);
  check('signing out clears it', (await pg.evaluate((k) => !localStorage.getItem(k) && !sessionStorage.getItem(k), KEY)));
  await signIn(true); const on = await where();
  check('ticked: the sign-in is kept on the phone and the email is remembered', on.local && !on.session && on.flag === '1' && on.email === 't@example.com' && on.scr === 'home', on);
  await pg.goto('http://localhost:8080/'); await pg.waitForTimeout(4000);
  check('reopening the app while remembered goes straight in, no sign-in screen', (await where()).scr === 'home');
  check('no page errors (sign-in)', errs.length === 0, errs); await ctx.close();

  await b.close();
  if (results.includes(false)) process.exit(1);
})().catch((e) => { console.log('FATAL', e.message.slice(0, 700)); process.exit(1); });
