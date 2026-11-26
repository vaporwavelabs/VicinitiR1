const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, geolocation: { latitude: 32.7157, longitude: -117.1611 }, permissions: ['geolocation'], serviceWorkers: 'block' });
  await ctx.addInitScript(() => { try { if (localStorage.getItem('st-wake') == null) localStorage.setItem('st-wake', '0'); } catch (_) {} });   // the test browser refuses to keep the screen on, and the app says so in a pop-up
  // Serve the repo straight from disk so the test needs no web server.
  const fs = require('fs'), ROOT = path.join(__dirname, '..');
  const MIME = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', webp: 'image/webp', jpg: 'image/jpeg', webmanifest: 'application/manifest+json', bin: 'application/octet-stream' };
  await ctx.route('http://localhost:8080/**', (r) => {
    const p = new URL(r.request().url()).pathname, f = path.join(ROOT, p === '/' ? 'index.html' : p);
    if (!f.startsWith(ROOT) || !fs.existsSync(f)) return r.fulfill({ status: 404, body: 'not found' });
    r.fulfill({ status: 200, contentType: MIME[f.split('.').pop()] || 'application/octet-stream', body: fs.readFileSync(f) });
  });
  const pg = await ctx.newPage(); const errs = [];
  pg.on('pageerror', (e) => errs.push('PE ' + (e.stack || e.message).slice(0, 700)));
  const box = (s) => pg.evaluate((q) => { const e = document.querySelector(q); if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height), getComputedStyle(e).display === 'none' ? 'NONE' : 'ok']; }, s);
  const log = (k, o) => console.log(k, JSON.stringify(o));
  const scr = () => pg.evaluate(() => document.querySelector('.screen.active')?.dataset.screen);
  const txt = (q) => pg.evaluate((s) => document.querySelector(s).textContent, q);
  const results = []; const check = (name, ok, detail) => { results.push(ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail) : '')); };
  // Sign-up for an email that already has an account: the server says "ok" with no identities. Mocked so no real account is touched.
  await ctx.route('**/auth/v1/signup**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: '00000000-0000-0000-0000-000000000000', aud: 'authenticated', role: '', email: 'taken@example.com', identities: [], user_metadata: {} }) }));
  await pg.goto('http://localhost:8080/'); await pg.waitForTimeout(4000);
  // the landing screen is the log-in screen from the owner's mock-up
  const look = await pg.evaluate(() => { const q = (s) => document.querySelector(s), cs = (s) => getComputedStyle(q(s)), r = (s) => q(s).getBoundingClientRect();
    return { scr: document.querySelector('.screen.active').dataset.screen, mark: q('[data-screen=login] .au-mark').textContent, ph: [q('#li-email').placeholder, q('#li-pass').placeholder], rem: q('.au-rem').innerText.trim(), remOn: q('#li-rem').checked,
      forgot: q('#li-forgot').textContent, btn: q('#btn-login').textContent, btnBg: cs('#btn-login').backgroundColor, btnInk: cs('#btn-login').color, btnFont: parseFloat(cs('#btn-login').fontSize), fieldFont: parseFloat(cs('#li-email').fontSize),
      signup: q('#w-signup').textContent, bg: cs('[data-screen=login]').backgroundImage, demo: !!q('#btn-demo') && r('#btn-demo').height > 0, magic: q('#btn-magic').textContent,
      social: !!q('#w-google') || !!q('#w-facebook') || /google|facebook/i.test(q('[data-screen=login]').innerText), order: ['.au-mark', '#li-email', '#li-pass', '#li-rem', '#btn-login', '#w-signup'].map((s) => Math.round(r(s).top)),
      pad: Math.round(r('#li-email').left), loginBottom: Math.round(r('#btn-login').bottom) }; });
  check('the app opens on the log-in screen: RIDANZA, Email, Password, Remember me, Forgot password?, a lime Log In, Sign Up', look.scr === 'login' && look.mark === 'RIDANZA' && look.ph.join() === 'Email,Password' && look.rem === 'Remember me' && look.remOn && look.forgot === 'Forgot password?' && look.btn === 'Log In' && look.btnBg === 'rgb(182, 214, 74)' && look.btnInk === 'rgb(15, 26, 0)' && look.signup === 'Sign Up', look);
  check('in that order down the screen, on the topographic art, with readable type and side margins', look.order.every((y, i) => !i || y > look.order[i - 1]) && /login-bg\.webp/.test(look.bg) && look.fieldFont >= 16 && look.btnFont >= 17 && look.pad >= 20 && look.loginBottom < 844 * 0.75, look);
  check('email-link sign-in and the demo ride are still there; no Google or Facebook', look.demo && look.magic === 'Email me a sign-in link' && !look.social, look);
  await pg.screenshot({ path: path.join(__dirname, 'shots') + '/login-welcome.png' });
  await pg.click('#btn-login'); await pg.waitForTimeout(400);
  check('empty form: asks for the email, no request sent', /email/i.test(await txt('#li-err')), await txt('#li-err'));
  // the server's answer to a wrong password, mocked: nothing is sent to the real sign-in service (which now also asks for the bot check)
  await ctx.route('**/auth/v1/token**', (r) => r.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' }) }));
  await pg.fill('#li-email', 'nobody-test@example.com'); await pg.fill('#li-pass', 'wrong-password-123');
  await pg.keyboard.press('Enter'); await pg.waitForTimeout(4000);
  const wrong = await txt('#li-err');
  check('wrong password (Enter key submits): a clear message that points a first-timer to sign-up and a returning rider to the reset', /Wrong email or password/.test(wrong) && /New here\? Create an account/.test(wrong) && /Forgot password\?/.test(wrong) && (await scr()) === 'login' && (await txt('#btn-login')) === 'Log In', wrong);
  await pg.screenshot({ path: path.join(__dirname, 'shots') + '/login-wrong.png' });
  const nw = await pg.evaluate(() => { const b = document.getElementById('li-new'), r = b.getBoundingClientRect(), l = document.getElementById('btn-login').getBoundingClientRect(); return { shown: !b.hidden, txt: b.textContent, h: r.height, above: r.bottom <= l.top + 1, hint: (document.querySelector('.au-hint') || {}).textContent }; });
  check('after a failed log-in a big “New here? Create an account” button appears right above Log In; and the screen always says where first-timers go', nw.shown && nw.txt === 'New here? Create an account' && nw.h >= 48 && nw.above && /First time\? Tap Sign Up/.test(nw.hint), nw);
  await pg.click('#li-new'); await pg.waitForTimeout(700);
  const su0 = await pg.evaluate(() => ({ scr: document.querySelector('.screen.active').dataset.screen, email: document.getElementById('su-email').value }));
  check('…it opens Sign Up with the email already filled in', su0.scr === 'signup' && su0.email === 'nobody-test@example.com', su0);
  await pg.evaluate(() => __V.go('login')); await pg.waitForTimeout(400);
  check('…and it is not there on a fresh look at the log-in screen', await pg.evaluate(() => document.getElementById('li-new').hidden));
  await pg.click('#w-signup'); await pg.waitForTimeout(600);
  check('create-account screen opens', (await scr()) === 'signup');
  await pg.fill('#su-name', 'Test'); await pg.fill('#su-email', 'taken@example.com'); await pg.fill('#su-pass', '123');
  await pg.click('#btn-signup'); await pg.waitForTimeout(400);
  check('short password is caught before sending', /6 characters/.test(await txt('#su-err')), await txt('#su-err'));
  await pg.screenshot({ path: path.join(__dirname, 'shots') + '/login-signup.png' });
  await pg.fill('#su-pass', 'longenough1'); await pg.click('#btn-signup'); await pg.waitForTimeout(1500);
  const dup = { scr: await scr(), msg: await txt('#li-err'), email: await pg.inputValue('#li-email') };
  check('sign-up with an existing email: moved to sign-in, email filled in, told the account exists', dup.scr === 'login' && /already have an account/.test(dup.msg) && dup.email === 'taken@example.com', dup);
  await pg.screenshot({ path: path.join(__dirname, 'shots') + '/login-existing.png' });

  // ---------- forgot password ----------
  const recover = [];
  await ctx.route('**/auth/v1/recover**', (r) => { recover.push({ url: r.request().url(), body: r.request().postData() }); r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }); });
  await pg.fill('#li-email', 'rider@example.com'); await pg.click('#li-forgot'); await pg.waitForTimeout(400);
  const fp = await pg.evaluate(() => ({ scr: document.querySelector('.screen.active').dataset.screen, email: document.getElementById('fp-email').value, title: document.querySelector('[data-screen=forgot] .au-t').textContent, btn: document.getElementById('btn-forgot').textContent }));
  check('Forgot password? opens a reset screen with the email already filled in', fp.scr === 'forgot' && fp.email === 'rider@example.com' && fp.title === 'Reset your password' && fp.btn === 'Send reset link', fp);
  await pg.screenshot({ path: path.join(__dirname, 'shots') + '/login-forgot.png' });
  await pg.fill('#fp-email', ''); await pg.click('#btn-forgot'); await pg.waitForTimeout(300);
  check('no email: asks for it, nothing sent', /Enter the email/.test(await txt('#fp-err')) && recover.length === 0, await txt('#fp-err'));
  await pg.fill('#fp-email', 'rider@example.com'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(1500);
  const sent = { msg: await txt('#fp-err'), ok: await pg.evaluate(() => document.getElementById('fp-err').classList.contains('ok')), n: recover.length, to: recover[0] && decodeURIComponent((recover[0].url.match(/redirect_to=([^&]+)/) || [])[1] || ''), body: recover[0] && recover[0].body };
  check('Send reset link: the reset email is requested for that address, back to this app, and the rider is told a link is coming if that address has an account, and to sign up if it has not', sent.n === 1 && /rider@example\.com/.test(sent.body) && sent.to === 'http://localhost:8080/' && sent.ok && /If rider@example\.com has a Ridanza account, a reset link is on its way/.test(sent.msg) && /no account for that address yet: go back and tap Sign Up/.test(sent.msg), sent);
  await pg.click('[data-screen=forgot] [data-go=login]'); await pg.waitForTimeout(300);
  check('Back to Log In returns to the log-in screen', (await scr()) === 'login');
  // the link in that email, opened after it expired
  await pg.goto('http://localhost:8080/?from=email#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired'); await pg.waitForTimeout(3500);
  const exp = { scr: await scr(), msg: await txt('#li-err'), hash: await pg.evaluate(() => location.hash), search: await pg.evaluate(() => location.search) };
  check('an expired reset link: told it expired and how to get a new one, and the address is cleaned up', exp.scr === 'login' && /expired or was already used/.test(exp.msg) && exp.hash === '' && exp.search === '', exp);
  // a valid reset link signs the rider in for recovery: the new-password screen
  const np = await pg.evaluate(() => { __V.go('newpass'); const q = (s) => document.querySelector(s); return { title: q('[data-screen=newpass] .au-t').textContent, ph: [q('#np-pass').placeholder, q('#np-pass2').placeholder], btn: q('#btn-newpass').textContent }; });
  check('the new-password screen matches: New password, Confirm password, Save password', np.title === 'Set a new password' && np.ph.join() === 'New password,Confirm password' && np.btn === 'Save password', np);

  // ---------- pop-ups and riding solo ----------
  await pg.evaluate(() => __V.go('home')); await pg.waitForTimeout(3000);
  await pg.evaluate(() => document.getElementById('btn-just-ride').click()); await pg.waitForTimeout(700);   // the pop-up shows for 2.5 s
  const solo = await pg.evaluate(() => { const t = document.getElementById('toast'), r = t.getBoundingClientRect(), cs = getComputedStyle(t), rc = document.getElementById('rl-rc');
    return { toast: t.textContent, cx: Math.round(r.left + r.width / 2), cy: Math.round(r.top + r.height / 2), bottom: Math.round(r.bottom), sheetTop: Math.round(document.getElementById('sheet').getBoundingClientRect().top), x: !!t.querySelector('.t-x'), bg: cs.backgroundColor, ink: cs.color, radius: parseFloat(cs.borderTopLeftRadius), rcShown: !!rc && getComputedStyle(rc).display !== 'none', rail: Array.from(document.querySelectorAll('#rail button')).filter((x) => getComputedStyle(x).display !== 'none').length, solo: document.body.classList.contains('solo') }; });
  check('pop-up messages appear just above the menu tab, on a lime rounded square with dark text and an X', Math.abs(solo.cx - 195) <= 2 && solo.bottom <= solo.sheetTop && solo.sheetTop - solo.bottom < 30 && solo.x && solo.bg === 'rgb(182, 214, 74)' && solo.ink === 'rgb(15, 26, 0)' && solo.radius >= 12 && solo.radius < 30 && /Recording/.test(solo.toast), solo);
  check('riding solo: no roll-call radius button on the map', solo.solo && !solo.rcShown && solo.rail === 3, solo);
  await pg.screenshot({ path: path.join(__dirname, 'shots') + '/solo-toast.png' });
  check('no page errors', errs.length === 0, errs);
  await b.close();
  if (results.includes(false)) process.exit(1);
})().catch((e) => { console.log('FATAL', e.message.slice(0, 600)); process.exit(1); });
