// Signing up from an invite link, end to end, as a new rider on a phone: open the link signed out, see the ride, create an
// account, go through setup, and land in the ride. At every step each field and button must be on screen and the
// topmost thing where a finger lands (H.tappable), and typing must reach the fields.
// Backend mocked (tests/_phone.js) plus the sign-up, ride preview and join calls.
const H = require('./_phone.js'); const path = require('path'); const SHOTS = path.join(__dirname, 'shots');
const results = []; const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail) : '')); };
const UID = '11111111-1111-4111-8111-111111111111', RIDE = '22222222-2222-4222-8222-222222222222';
const jwt = (x) => 'e30.' + Buffer.from(JSON.stringify(x)).toString('base64url') + '.sig';

async function run(label, o) {
  const st = { signup: [], joined: 0, profiles: [] };
  const before = async (ctx) => {
    const now = Math.floor(Date.now() / 1000), user = { id: UID, aud: 'authenticated', role: 'authenticated', email: 'new@example.com', app_metadata: {}, user_metadata: { display_name: 'Nina' }, identities: [{ id: 'x' }], created_at: new Date().toISOString() };
    const session = { access_token: jwt({ sub: UID, exp: now + 3600, role: 'authenticated' }), token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: 'r2', user };
    await ctx.route('**/auth/v1/signup**', (r) => { st.signup.push(Object.assign(JSON.parse(r.request().postData() || '{}'), { redirect: new URL(r.request().url()).searchParams.get('redirect_to') })); r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(o.confirm ? user : session) }); });
    await ctx.route('**/rest/v1/rpc/ride_preview**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ name: 'Kanto Boys Run', status: 'scheduled', scheduled_at: new Date(Date.now() + 86400e3).toISOString(), meeting_label: 'South Bay Expressway', meeting_lat: 32.64, meeting_lng: -116.97, host_name: 'Rico', riders: 6 }]) }));
    await ctx.route('**/rest/v1/rpc/join_ride**', (r) => { st.joined++; r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(RIDE) }); });
    // a new account has no profile yet
    st.priv = []; await ctx.route('**/rest/v1/profile_private**', (r) => { const q = r.request(); if (q.method() !== 'GET') st.priv.push(JSON.parse(q.postData() || 'null')); r.fulfill({ status: q.method() === 'GET' ? 200 : 201, contentType: 'application/json', body: q.method() === 'GET' ? 'null' : '[]' }); });
    await ctx.route('**/rest/v1/profiles**', (r) => { const q = r.request(); if (q.method() !== 'GET') { st.profiles.push(JSON.parse(q.postData() || 'null')); return r.fulfill({ status: 201, contentType: 'application/json', body: '[]' }); }
      const one = /vnd\.pgrst\.object/.test(q.headers()['accept'] || ''); const p = st.profiles.length ? Object.assign({ id: UID }, ...st.profiles.map((x) => (Array.isArray(x) ? x[0] : x))) : null; r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(one ? p : p ? [p] : []) }); });
    await ctx.route('**/rest/v1/rides**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(/vnd\.pgrst\.object/.test(r.request().headers()['accept'] || '') ? { id: RIDE, name: 'Kanto Boys Run', code: 'KNT1', host_id: '33333333-3333-4333-8333-333333333333', status: 'scheduled', radius_ft: 300, meeting_lat: 32.64, meeting_lng: -116.97, meeting_label: 'South Bay Expressway' } : []) }));
  };
  const { b, ctx, pg, errs } = await H.open({ h: o.h || 664, signedOut: true, path: o.path, before });
  const E = (f, a) => pg.evaluate(f, a);
  const scr = () => E(() => (window.UI2 && UI2.screen) || (document.querySelector('.screen.active') || {}).dataset?.screen);
  const visible = (sels) => E((ss) => ss.filter((s) => { const e = document.querySelector(s); return e && !e.hidden && e.offsetParent !== null; }), sels);
  const allTap = async (sels) => { const bad = []; for (const s of await visible(sels)) { const t = await H.tappable(pg, s); if (!t.ok) bad.push(s + ': ' + t.why); } return bad; };
  // type like a finger: tap the field, then the keyboard
  const type = async (sel, text) => { await pg.tap(sel); await pg.waitForTimeout(150); await pg.keyboard.type(text, { delay: 8 }); return E((s) => document.querySelector(s).value, sel); };

  await pg.waitForTimeout(1200);
  const inv = await E(() => ({ shown: !document.getElementById('w-invite').hidden, name: document.getElementById('w-inv-name').textContent, btn: document.getElementById('w-signup').textContent, pend: localStorage.getItem('pendingJoin'), url: location.pathname + location.search }));
  check(label + ': the invite link opens the sign-in screen with the ride (name, code) and a sign-up button for it', (await scr()) === 'login' && inv.shown && inv.name === 'Kanto Boys Run' && inv.btn === 'Sign Up to join this ride' && inv.pend === 'KNT1' && inv.url === '/', inv);
  let bad = await allTap(['#li-email', '#li-pass', '#btn-login', '#w-signup', '#li-forgot', '#btn-magic']);
  check(label + ': on that screen every field and button can be tapped', bad.length === 0, bad);
  await pg.screenshot({ path: path.join(SHOTS, 'invite-' + label + '-1.png') });
  await pg.tap('#w-signup'); await pg.waitForTimeout(700);
  bad = await allTap(['#su-name', '#su-email', '#su-pass', '#btn-signup']);
  check(label + ': SIGN UP opens the form; every field and the button can be tapped', (await scr()) === 'signup' && bad.length === 0, bad);
  const typed = [await type('#su-name', 'Nina'), await type('#su-email', 'new@example.com'), await type('#su-pass', 'secret12')];
  check(label + ': typing reaches all three fields', typed.join('|') === 'Nina|new@example.com|secret12', typed);
  await pg.screenshot({ path: path.join(SHOTS, 'invite-' + label + '-2.png') });
  bad = await allTap(['#btn-signup']);
  check(label + ': with the keyboard used, CREATE ACCOUNT is still reachable', bad.length === 0, bad);
  await pg.tap('#btn-signup'); await pg.waitForTimeout(3500);
  const su = st.signup[0] || {};
  check(label + ': the account is created with the name, and the confirmation link brings the rider back to this ride', su.email === 'new@example.com' && su.data && su.data.display_name === 'Nina' && /\/\?join=KNT1$/.test(su.redirect || ''), su);
  if (o.confirm) {
    const msg = await E(() => ({ scr: UI2.screen, msg: document.getElementById('su-err').textContent }));
    check(label + ': when the email must be confirmed first it says so on the same screen', msg.scr === 'signup' && /sent a confirmation link to new@example\.com/.test(msg.msg), msg);
    check(label + ': no page errors', errs.length === 0, errs); await b.close(); return;
  }
  // setup (onboarding): step 1
  let s1 = await E(() => ({ scr: UI2.screen, name: document.getElementById('ob-name').value, skip: document.getElementById('ob-skip').textContent }));
  check(label + ': signed up, setup opens with the name filled in and SKIP offering to join the ride', s1.scr === 'onboard' && s1.name === 'Nina' && s1.skip === 'SKIP SETUP — JOIN THE RIDE', s1);
  bad = await allTap(['#ob-name', '#ob-avatars button:nth-child(5)', '#ob-vehicle button[data-v="emoto"]', '#ob-ecn', '#ob-ecp', '#ob-next1', '#ob-skip']);
  check(label + ': step 1: name, avatars, vehicle, emergency contact, NEXT and SKIP can all be tapped', bad.length === 0, bad);
  await pg.tap('#ob-avatars button:nth-child(5)'); await pg.tap('#ob-vehicle button[data-v="emoto"]'); await type('#ob-ecn', 'Joy'); await type('#ob-ecp', '6195550100');
  await pg.screenshot({ path: path.join(SHOTS, 'invite-' + label + '-3.png') });
  await pg.tap('#ob-next1'); await pg.waitForTimeout(1200);
  const p1 = st.profiles.map((x) => (Array.isArray(x) ? x[0] : x)).find((x) => x && x.display_name);
  check(label + ': NEXT saves the profile (name, avatar, vehicle; the emergency contact goes to the rider’s private record, not the shared profile) and goes to step 2', !!p1 && p1.display_name === 'Nina' && p1.vehicle_class === 'emoto' && !('emergency_contact_name' in p1) && st.priv.some((x) => (Array.isArray(x) ? x[0] : x).emergency_contact_name === 'Joy') && p1.avatar === 4 && !(await E(() => document.getElementById('ob-2').hidden)), p1);
  bad = await allTap(['#ob-radius button[data-r="10"]', '#ob-dl', '#ob-other', '#ob-next2', '#ob-skip']);
  check(label + ': step 2 (maps): every button can be tapped; the area is the ride’s meet spot', bad.length === 0 && /SOUTH BAY EXPRESSWAY/.test(await E(() => document.getElementById('ob-map-area').textContent)), bad);
  await pg.tap('#ob-next2'); await pg.waitForTimeout(600);
  bad = await allTap(['#ob-push', '#ob-finish', '#ob-skip']);
  check(label + ': step 3 (alerts): TURN ON ALERTS, FINISH and SKIP can be tapped', bad.length === 0 && !(await E(() => document.getElementById('ob-3').hidden)), bad);
  await pg.screenshot({ path: path.join(SHOTS, 'invite-' + label + '-4.png') });
  await pg.tap('#ob-finish'); await pg.waitForTimeout(3500);
  const end = await E(() => ({ scr: UI2.screen, pend: localStorage.getItem('pendingJoin'), ride: __V.S.ride && __V.S.ride.id }));
  check(label + ': FINISH joins the ride from the invite and opens it', st.joined === 1 && end.pend === null && end.ride === RIDE && /lobby|ride/.test(end.scr), end);
  await pg.screenshot({ path: path.join(SHOTS, 'invite-' + label + '-5.png') });
  check(label + ': no page errors', errs.length === 0, errs);
  await b.close();
}

// An iPhone keyboard, imitated: the visible area shrinks to the part above the keyboard and slides down the page
// (headless Chromium has no keyboard). The screen must fit that area and the button must still be reachable and tappable.
async function keyboard() {
  const before = async (ctx) => { await ctx.route('**/rest/v1/rpc/ride_preview**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ name: 'Kanto Boys Run', status: 'scheduled', scheduled_at: new Date(Date.now() + 86400e3).toISOString(), checkin_at: new Date(Date.now() + 86000e3).toISOString(), meeting_label: 'South Bay Expressway', host_name: 'Rico', riders: 6 }]) }));
    await ctx.addInitScript(() => { const t = new EventTarget(); const vv = { height: innerHeight, width: innerWidth, offsetTop: 0, offsetLeft: 0, pageTop: 0, scale: 1, addEventListener: t.addEventListener.bind(t), removeEventListener: t.removeEventListener.bind(t), dispatchEvent: t.dispatchEvent.bind(t) };
      Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true }); window.__kb = (h, top) => { vv.height = h; vv.offsetTop = top; t.dispatchEvent(new Event('resize')); }; }); };
  const { b, pg, errs } = await H.open({ h: 664, signedOut: true, path: '/?join=KNT1', before });
  const E = (f, a) => pg.evaluate(f, a);
  await pg.waitForTimeout(1200); await pg.tap('#w-signup'); await pg.waitForTimeout(600);
  await pg.tap('#su-pass'); await E(() => window.__kb(330, 140)); await pg.waitForTimeout(500);
  const g = await E(() => { const sc = document.querySelector('#device>section.screen.active'), r = sc.getBoundingClientRect(), f = document.getElementById('su-pass').getBoundingClientRect(); return { top: Math.round(r.top), h: Math.round(r.height), kb: sc.classList.contains('u2-kb'), field: [Math.round(f.top), Math.round(f.bottom)] }; });
  check('keyboard up: the sign-up screen becomes the visible area above the keyboard, with the field being typed in inside it', g.kb && g.top === 140 && g.h === 330 && g.field[0] >= 140 && g.field[1] <= 470, g);
  await E(() => { const sc = document.querySelector('#device>section.screen.active'); sc.scrollTop = sc.scrollHeight; }); await pg.waitForTimeout(200);
  const bt = await E(() => { const e = document.getElementById('btn-signup'), r = e.getBoundingClientRect(), t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { top: Math.round(r.top), bottom: Math.round(r.bottom), hit: !!t && (t === e || e.contains(t)) }; });
  check('scrolled to the end inside it, CREATE ACCOUNT is above the keyboard and nothing covers it', bt.hit && bt.top >= 140 && bt.bottom <= 470, bt);
  await E(() => { document.activeElement.blur(); window.__kb(664, 0); }); await pg.waitForTimeout(700);
  const back = await E(() => { const sc = document.querySelector('#device>section.screen.active'); return { kb: sc.classList.contains('u2-kb'), top: sc.style.top, h: Math.round(sc.getBoundingClientRect().height) }; });
  check('keyboard down: the screen is the whole window again', !back.kb && back.top === '' && back.h === 664, back);
  check('no page errors (keyboard)', errs.length === 0, errs); await b.close();
}

(async () => {
  await keyboard();
  await run('link', { path: '/?join=KNT1' });                  // the flyer page at /i/CODE links here
  await run('query', { path: '/?join=knt1', h: 600 });          // the flyer's button (/?join=CODE), a shorter phone
  await run('confirm', { path: '/?join=KNT1', confirm: true });  // email confirmation switched on
  if (results.includes(false)) process.exit(1);
})().catch((e) => { console.log('FATAL', e.message.slice(0, 900)); process.exit(1); });
