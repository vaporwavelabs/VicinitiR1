// The profile card (js/profile.js): the rider's profile as a card with a colour cover, the picture in a white ring,
// social links, EDIT PROFILE / FOLLOW, the name with the verified mark, @username, bio and following / followers.
//   A. the database script (db/2026-11-16-profile-card.sql) NOT run yet, as on the live database today: the card works,
//      its new fields are kept with the rider's own account, FOLLOW and the counts stay hidden
//   B. the script in place: fields saved with the profile, another rider's card, follow / unfollow, the lists
// Phone-size touch screen, backend mocked (tests/_phone.js).
const H = require('./_phone.js'); const fs = require('fs'), path = require('path'); const SHOTS = path.join(__dirname, 'shots');
const results = []; const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail) : '')); };
const ROOT = process.env.VICINITI_ROOT || path.join(__dirname, '..');
const ME = '11111111-1111-4111-8111-111111111111', A = '00000000-0000-4000-8000-00000000000a', B = '00000000-0000-4000-8000-00000000000b', Z = '00000000-0000-4000-8000-00000000000f';
const GEO = () => { const r = (q) => { const e = document.querySelector(q); if (!e || getComputedStyle(e).display === 'none') return null; const x = e.getBoundingClientRect(); return [Math.round(x.left), Math.round(x.top), Math.round(x.width), Math.round(x.height)]; };
  const cs = (q, p) => { const e = document.querySelector(q); return e ? getComputedStyle(e)[p] : ''; };
  return { card: r('#pc-me'), cover: r('#pc-me .pc-cover'), av: r('#pc-me .pc-av'), act: r('#pc-me .pc-act'), cam: r('#pc-me .pc-cam'), soc: r('#pc-me .pc-soc'), name: r('#pc-me .pc-name'), stats: r('#pc-me .pc-stats'), form: r('[data-screen=profile] .panel.form'),
    bg: cs('#pc-me', 'backgroundColor'), coverBg: cs('#pc-me .pc-cover', 'backgroundColor'), ring: cs('#pc-me .pc-av', 'borderTopColor'), ringW: cs('#pc-me .pc-av', 'borderTopWidth'), round: cs('#pc-me .pc-av', 'borderRadius'), pillBg: cs('#pc-me .pc-act', 'backgroundColor'), pillR: parseFloat(cs('#pc-me .pc-act', 'borderRadius')),
    nameT: cs('#pc-me .pc-name', 'textTransform'), text: document.querySelector('#pc-me').innerText.replace(/\n+/g, ' | '), db: ProfileCard.db, vw: innerWidth }; };
const set = ([id, v]) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); };

(async () => {
  /* ---------- the database script ---------- */
  const sql = fs.readFileSync(path.join(ROOT, 'db', '2026-11-16-profile-card.sql'), 'utf8'), fn = sql.slice(sql.indexOf('function public.rider_card'), sql.indexOf('function public.rider_follows'));
  check('the database script is in the project: the card fields, the follows table with its rules, and the two functions the card reads',
    /add column if not exists handle/.test(sql) && /create table if not exists public\.follows/.test(sql) && /enable row level security/.test(sql) && /follower = \(select auth\.uid\(\)\) and public\.shares_ride\(followee\)/.test(sql) && /function public\.rider_card/.test(sql) && /function public\.rider_follows/.test(sql));
  check('a rider’s card never carries the emergency contact or the medical notes, and a rider cannot give themself the verified mark', !/emergency|medical/i.test(fn) && /new\.verified := old\.verified/.test(sql) && /revoke execute on function public\.rider_card\(uuid\) from public, anon/.test(sql));

  /* ================= A. the script not run yet ================= */
  let { b, ctx, pg, errs, db } = await H.open({ h: 844 }); let E = (f, a) => pg.evaluate(f, a);
  await pg.waitForTimeout(1200); await E(() => __V.go('profile')); await pg.waitForTimeout(1200);
  let g = await E(GEO);
  check('the profile opens on the card alone: a light card with a lime cover; the form is hidden until EDIT', g.card && g.cover && !g.form && g.bg === 'rgb(255, 255, 255)' && g.coverBg === 'rgb(174, 230, 7)' && g.card[2] >= g.vw - 40, { card: g.card, bg: g.bg, cover: g.coverBg });
  const edge = g.cover[1] + g.cover[3];
  check('the picture is a circle in a white ring, overlapping the lower edge of the cover on the left', g.av[1] < edge - 30 && g.av[1] + g.av[3] > edge + 30 && g.av[0] < g.vw / 3 && g.ring === 'rgb(255, 255, 255)' && parseFloat(g.ringW) >= 5 && Math.abs(g.av[2] - g.av[3]) <= 1 && /50%/.test(g.round), { av: g.av, edge });
  check('the camera sits on the cover beside the picture, the social links and the distance logged on the cover’s right, the black EDIT pill under the text on the left', g.cam[0] > g.av[0] + g.av[2] - 10 && g.cam[1] + g.cam[3] <= edge + 2 && g.soc[0] + g.soc[2] > g.vw * 0.7 && g.soc[1] + g.soc[3] <= edge + 2 && g.act[1] > g.name[1] && g.act[0] < g.vw / 3 && g.pillBg === 'rgb(11, 11, 11)' && g.pillR >= 20 && g.act[3] >= 44, { cam: g.cam, soc: g.soc, act: g.act });
  check('your own card says EDIT (you do not follow yourself); the name is written as you typed it, not in capitals', /^0 \| Miles Logged \| Tess .*\| Edit$/.test(g.text.replace(/ \| RIDE LOG.*?(\| Edit)$/, ' $1')) && g.nameT === 'none', g.text);
  // tapping EDIT shows the form and SAVE; CANCEL hides them again
  await E(() => document.getElementById('sh-body').scrollTo(0, 0)); await pg.tap('#pc-me [data-pc=edit]'); await pg.waitForTimeout(700);
  let em = await E(() => ({ form: getComputedStyle(document.querySelector('.pf-form')).display, save: getComputedStyle(document.getElementById('btn-save-profile')).display, pill: document.querySelector('#pc-me .pc-act').textContent, focus: document.activeElement && document.activeElement.id }));
  check('EDIT shows the form and SAVE (without opening the keyboard); the pill turns into CANCEL', em.form !== 'none' && em.save !== 'none' && em.pill === 'Cancel' && em.focus !== 'pf-name', em);
  check('until the database script is run there are no following / followers counts (they would be an invented zero)', g.db === false && !g.stats && !/Follow(ing|ers)/.test(g.text), { db: g.db, text: g.text });
  check('an empty card invites you to add a username and a bio, and shows the three social links greyed out', /Add a username/.test(g.text) && /Add a short bio/.test(g.text) && (await E(() => document.querySelectorAll('#pc-me .pc-soc button.off').length)) === 3);
  // the form fills the card as you type
  await E(set, ['pf-name', 'Tess Rider']); await E(set, ['pf-handle', '@TessRides']); await E(set, ['pf-bio', 'Canyon runs & coffee. <img src=x onerror=alert(1)>']);
  await E(set, ['pf-ig', 'https://www.instagram.com/tess.rides/?hl=en']); await E(set, ['pf-x', '@tessrides']);
  await E(() => document.querySelector('#pf-covers button[data-c="#2aa7ff"]').click()); await pg.waitForTimeout(200);
  const live = await E(() => ({ text: document.querySelector('#pc-me').innerText.replace(/\n+/g, ' | '), cover: getComputedStyle(document.querySelector('#pc-me .pc-cover')).backgroundColor, img: document.querySelectorAll('#pc-me .pc-bio img').length,
    links: [...document.querySelectorAll('#pc-me .pc-soc a')].map((a) => a.getAttribute('href') + ' ' + a.target + ' ' + a.rel), count: document.getElementById('pf-bio-n').textContent }));
  check('the card redraws as you type: name, @username in lower case, bio, cover colour', /Tess Rider \| @tessrides \| Canyon runs & coffee\./.test(live.text) && live.cover === 'rgb(42, 167, 255)' && /^\d+ \/ 160$/.test(live.count), live);
  check('what a rider types is shown as text, never run as code', live.img === 0 && /<img src=x onerror=alert\(1\)>/.test(live.text));
  check('social links are usernames only (a pasted address is trimmed to the name) and open the real site in a new tab', live.links.join('|') === 'https://instagram.com/tess.rides _blank noopener noreferrer|https://x.com/tessrides _blank noopener noreferrer', live.links);
  // a wrong username is refused before anything is sent
  await E(set, ['pf-handle', 'no spaces!']); const w0 = db.writes.length; await E(() => document.getElementById('btn-save-profile').click()); await pg.waitForTimeout(600);
  check('a username with spaces is refused with the reason, and nothing is saved', /Username: 3 to 20/.test(await E(() => document.getElementById('pf-err').textContent)) && db.writes.length === w0 && (await E(() => UI2.screen)) === 'profile');
  await E(set, ['pf-handle', 'tessrides']); await E(set, ['pf-fb', 'not a name!']); await E(() => document.getElementById('btn-save-profile').click()); await pg.waitForTimeout(500);
  check('a social name that is not a username is refused too', /Facebook: enter your username only/.test(await E(() => document.getElementById('pf-err').textContent)) && db.writes.length === w0);
  await E(set, ['pf-fb', '']); await E(set, ['pf-bio', 'Canyon runs and coffee.']); await E(() => document.getElementById('btn-save-profile').click()); await pg.waitForTimeout(2200);
  const sv = db.writes.filter((w) => w.t === 'profiles'), kept = db.auth.filter((x) => x && x.data && x.data.card).map((x) => x.data.card).pop();
  check('SAVE with no room in the database yet: the profile is still saved (name, picture, safety details), and the card’s fields are kept with your own account',
    sv.length === 2 && sv[0].refused && !sv[1].refused && sv[1].body.display_name === 'Tess Rider' && !('handle' in sv[1].body) && kept && kept.handle === 'tessrides' && kept.bio === 'Canyon runs and coffee.' && kept.cover === '#2aa7ff' && kept.links.instagram === 'tess.rides' && kept.links.x === 'tessrides', { writes: sv.map((w) => [!!w.refused, Object.keys(w.body).length]), kept });
  await pg.reload(); await pg.waitForFunction(() => window.ProfileCard && window.__V && __V.S.user, null, { timeout: 20000 }); await pg.waitForTimeout(900); await E(() => __V.go('profile')); await pg.waitForTimeout(1200);
  g = await E(GEO);
  check('after a restart your card still shows them', /@tessrides \| Canyon runs and coffee\./.test(g.text) && g.coverBg === 'rgb(42, 167, 255)' && (await E(() => document.getElementById('pf-handle').value)) === 'tessrides', g.text);
  // EDIT PROFILE takes you to the form
  await E(() => { ProfileCard.edit(false); document.getElementById('sh-body').scrollTo(0, 0); }); await pg.waitForTimeout(200);
  em = await E(() => ({ form: getComputedStyle(document.querySelector('.pf-form')).display, save: getComputedStyle(document.getElementById('btn-save-profile')).display }));
  check('CANCEL (and opening the profile again) hides the form and SAVE', em.form === 'none' && em.save === 'none', em);
  await pg.tap('#pc-me [data-pc=edit]'); await pg.waitForTimeout(900);
  const nm = await E(() => { const r = document.getElementById('pf-name').getBoundingClientRect(), s = document.getElementById('sh-body').getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), s: [Math.round(s.top), Math.round(s.bottom)] }; });
  check('EDIT PROFILE scrolls to the form (the name field is on screen)', nm.top >= nm.s[0] && nm.bottom <= nm.s[1], nm);
  // another rider's card with no database behind it: the picture and name, no FOLLOW
  await E(([a]) => { const S = __V.S, me = S.user.id; S.ride = { id: '22222222-2222-4222-8222-222222222222', name: 'Kanto Boys Run', code: 'KNT1', host_id: me, status: 'scheduled', radius_ft: 300 };
    S.members.clear(); S.members.set(me, { user_id: me, role: 'host', status: 'synced', rsvp: 'going', profile: { display_name: 'Tess Rider', avatar: 3 } }); S.members.set(a, { user_id: a, role: 'rider', status: 'synced', rsvp: 'going', profile: { display_name: 'Rico Santos', avatar: 7 } }); __V.go('riders'); }, [A]);
  await pg.waitForTimeout(900);
  const rows = await E(() => [...document.querySelectorAll('#rd-list [data-card]')].map((x) => x.dataset.card + '|' + x.getAttribute('role') + '|' + x.getAttribute('aria-label')));
  check('in the rider list every picture opens that rider’s card', rows.length === 2 && rows.some((r) => /a\|button\|Open Rico Santos’s profile$/.test(r)), rows);
  await pg.tap('#rd-list [data-card="' + A + '"]'); await pg.waitForTimeout(900);
  let pop = await E(() => { const o = document.getElementById('pc-ov'); return { open: !!o && !o.hidden, text: o ? o.innerText.replace(/\n+/g, ' | ') : '', follow: !!document.querySelector('#pc-pop [data-pc=follow]'), modal: o && o.getAttribute('aria-modal'), x: !!document.querySelector('#pc-pop .pc-x') }; });
  check('it opens over the screen with the rider’s name and a close button; with no database behind it there is no FOLLOW', pop.open && /Rico Santos/.test(pop.text) && !pop.follow && pop.modal === 'true' && pop.x, pop);
  await pg.tap('#pc-pop .pc-x'); await pg.waitForTimeout(300);
  check('✕ closes it', await E(() => document.getElementById('pc-ov').hidden));
  check('no page errors (script not run)', errs.length === 0, errs); await b.close();

  /* ================= B. the script in place ================= */
  ({ b, ctx, pg, errs, db } = await H.open({ h: 844, dpr: 2, card: { me: { handle: 'tessrides', bio: 'Weekend canyon runs out of Chula Vista.', links: { instagram: 'tess.rides', x: 'tessrides', facebook: 'tess.rides' }, cover: '#aee607', verified: true },
    riders: { [A]: { display_name: 'Rico Santos', avatar: 7, handle: 'rico.s', bio: 'Lead on Sunday rides.', links: { instagram: 'rico.s' }, cover: '#2aa7ff' }, [B]: { display_name: 'Kai', avatar: 14, handle: 'kai' }, [Z]: { display_name: 'Zed', avatar: 2, stranger: true } }, follows: [[B, ME], [A, ME]] } }));
  E = (f, a) => pg.evaluate(f, a);
  await pg.waitForTimeout(1200); await E(() => __V.go('profile')); await pg.waitForTimeout(1500);
  g = await E(GEO);
  check('with the script in place the card shows the verified mark, @username, bio and the real counts', g.db === true && /Tess \| @tessrides \| Weekend canyon runs out of Chula Vista\. \| Add your club or affiliation \| 0\s*Following \| 2\s*Followers/.test(g.text) && (await E(() => !!document.querySelector('#pc-me .pc-name svg[aria-label=Verified]'))), g.text);
  check('all three social links are on the cover', (await E(() => [...document.querySelectorAll('#pc-me .pc-soc a')].map((a) => a.getAttribute('href')).join())) === 'https://instagram.com/tess.rides,https://x.com/tessrides,https://facebook.com/tess.rides');
  check('large counts are shortened like the design: 500, 22.2K, 1.2M', (await E(() => [500, 22200, 999, 1000, 1234567].map(ProfileCard.fmt).join())) === '500,22.2K,999,1K,1.2M');
  fs.mkdirSync(SHOTS, { recursive: true }); await pg.screenshot({ path: path.join(SHOTS, 'profile-card.png') });
  // the lists
  await pg.tap('#pc-me [data-pc=followers]'); await pg.waitForTimeout(900);
  let li = await E(() => ({ open: !document.getElementById('pc-ov').hidden, title: (document.querySelector('#pc-pop h3') || {}).textContent, rows: [...document.querySelectorAll('#pc-pop li')].map((x) => x.innerText.replace(/\n+/g, ' | ')) }));
  check('tapping FOLLOWERS lists who follows you, newest first, each with a FOLLOW button', li.open && li.title === 'Followers' && li.rows.join(' ; ') === 'Rico Santos | @rico.s | Follow ; Kai | @kai | Follow', li);
  await pg.tap('#pc-pop li:first-child [data-pc=rowfollow]'); await pg.waitForTimeout(700);
  check('following back from the list: saved, and the button says FOLLOWING', db.follows.some((f) => f[0] === ME && f[1] === A) && (await E(() => document.querySelector('#pc-pop li:first-child [data-pc=rowfollow]').textContent)) === 'Following', db.follows);
  // from the list to that rider's card
  await pg.tap('#pc-pop li:first-child [data-pc=who]'); await pg.waitForTimeout(900);
  pop = await E(() => ({ text: document.getElementById('pc-pop').innerText.replace(/\n+/g, ' | '), cover: getComputedStyle(document.querySelector('#pc-pop .pc-cover')).backgroundColor, on: document.querySelector('#pc-pop [data-pc=follow]').getAttribute('aria-pressed') }));
  check('a rider’s card: their cover colour, name, @username, bio, counts, FOLLOWS YOU, and FOLLOWING on the pill', /^Rico Santos \| @rico\.s \| Follows you \| Lead on Sunday rides\. \| 1\s*Following \| 1\s*Followers \| Following$/.test(pop.text.replace(/^✕ \| /, '')) && pop.cover === 'rgb(42, 167, 255)' && pop.on === 'true', pop);
  await pg.screenshot({ path: path.join(SHOTS, 'profile-card-rider.png') });
  await pg.tap('#pc-pop [data-pc=follow]'); await pg.waitForTimeout(700);
  pop = await E(() => ({ btn: document.querySelector('#pc-pop [data-pc=follow]').textContent, text: document.getElementById('pc-pop').innerText.replace(/\n+/g, ' | ') }));
  check('tapping FOLLOWING unfollows: the pill goes back to FOLLOW and their followers drop by one', pop.btn === 'Follow' && /0\s*Followers/.test(pop.text) && !db.follows.some((f) => f[0] === ME && f[1] === A), pop);
  await pg.tap('#pc-pop [data-pc=follow]'); await pg.waitForTimeout(700);
  check('and FOLLOW follows again', (await E(() => document.querySelector('#pc-pop [data-pc=follow]').textContent)) === 'Following' && db.follows.some((f) => f[0] === ME && f[1] === A));
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(300);
  check('Escape closes the card', await E(() => document.getElementById('pc-ov').hidden));
  // someone you never shared a ride with
  await E((z) => ProfileCard.open(z), Z); await pg.waitForTimeout(900);
  pop = await E(() => ({ follow: !!document.querySelector('#pc-pop [data-pc=follow]'), stats: !!document.querySelector('#pc-pop .pc-stats') }));
  const forced = await E((z) => ProfileCard.follow(z, true), Z);
  check('a rider you never shared a ride with: no FOLLOW on their card, and the database refuses a follow that is forced', !pop.follow && forced === false && !db.follows.some((f) => f[1] === Z), { pop, forced });
  await E(() => ProfileCard.close());
  // your own picture in a list goes to your profile, not to a card over it
  await E(() => { __V.go('home'); ProfileCard.open(__V.S.user.id); }); await pg.waitForTimeout(700);
  check('your own picture opens your profile', (await E(() => UI2.screen)) === 'profile' && (await E(() => !document.getElementById('pc-ov') || document.getElementById('pc-ov').hidden)));
  // saving goes to the profile itself now
  await E(set, ['pf-bio', 'Sweep on the Kanto Boys rides.']); await E(set, ['pf-handle', 'kai']); const w1 = db.writes.length; await E(() => document.getElementById('btn-save-profile').click()); await pg.waitForTimeout(900);
  check('a username someone else has is refused in plain words', /That username is taken/.test(await E(() => document.getElementById('pf-err').textContent)) && (await E(() => UI2.screen)) === 'profile');
  await E(set, ['pf-handle', 'tess.rides']); await E(() => document.getElementById('btn-save-profile').click()); await pg.waitForTimeout(1500);
  const up = db.writes.filter((w) => w.t === 'profiles' && !w.refused).pop();
  check('SAVE writes the card’s fields with the profile (never the verified mark)', up && up.body.handle === 'tess.rides' && up.body.bio === 'Sweep on the Kanto Boys rides.' && up.body.cover === '#aee607' && up.body.links.instagram === 'tess.rides' && !('verified' in up.body) && db.cards[ME].handle === 'tess.rides', up && Object.keys(up.body));
  await E(() => __V.go('profile')); await pg.waitForTimeout(1200); g = await E(GEO);
  check('and the card shows the saved values, still verified', /Tess \| @tess\.rides \| Sweep on the Kanto Boys rides\./.test(g.text) && (await E(() => !!document.querySelector('#pc-me .pc-name svg[aria-label=Verified]'))), g.text);
  // phone on its side: the card fits the side panel
  await pg.setViewportSize({ width: 956, height: 370 }); await pg.waitForTimeout(1200);
  const side = await E(() => { const c = document.getElementById('pc-me').getBoundingClientRect(), s = document.getElementById('sh-body').getBoundingClientRect(), a = document.querySelector('#pc-me .pc-act').getBoundingClientRect(); return { card: [Math.round(c.left), Math.round(c.width)], body: [Math.round(s.left), Math.round(s.width)], pillIn: a.right <= c.right && a.left >= c.left, side: document.body.classList.contains('u2-side') }; });
  check('with the phone on its side the card fits inside the side panel', side.side && side.card[0] >= side.body[0] && side.card[0] + side.card[1] <= side.body[0] + side.body[1] + 1 && side.pillIn, side);
  check('no page errors (script in place)', errs.length === 0, errs); await b.close();

  /* ================= the carousel: distance logged, ride log, accolades ================= */
  ({ b, ctx, pg, errs, db } = await H.open({ h: 844, before: async (c) => { await c.addInitScript(() => { if (localStorage.getItem('t-seed')) return; localStorage.setItem('t-seed', '1');
    // rides from before the log existed: two solo rides (one with its line) and a group ride
    localStorage.setItem('soloRides', JSON.stringify([{ id: 1, at: '2026-10-12T15:00:00Z', meters: 80467, secs: 3600, track: [[-117, 32.6], [-116.99, 32.61], [-116.98, 32.63]] }, { id: 2, at: '2026-08-15T15:00:00Z', meters: 16093 }]));
    localStorage.setItem('rideHistory', JSON.stringify([{ at: +new Date('2026-09-28T15:00:00Z'), meters: 120701, name: 'Kanto Boys Run' }])); }); } }));
  E = (f, a) => pg.evaluate(f, a);
  await pg.waitForTimeout(1200); await E(() => __V.go('profile')); await pg.waitForTimeout(1200);
  let cz = await E(() => ({ miles: document.querySelector('#pc-me .pc-miles').innerText.replace(/\n+/g, ' '), dots: document.querySelectorAll('#pc-me .pc-dots button').length, pages: document.querySelectorAll('#pc-me .pc-page').length, tiles: [...document.querySelectorAll('#pc-me .pc-log figcaption')].map((x) => x.textContent), won: [...document.querySelectorAll('#pc-me .pc-acc .on figcaption')].map((x) => x.textContent), lines: document.querySelectorAll('#pc-me .pc-log .pc-tile polyline').length }));
  check('the cover shows the distance ridden in the app, counting rides from before (solo and group): 50 + 10 + 75 = 135 miles', cz.miles === '135 Miles Logged', cz.miles);
  check('the card is three pages with dots: about; ride log and accolades; one ride in detail', cz.pages === 3 && cz.dots === 3, cz);
  check('the ride log shows the rides newest first with their dates, and draws the line ridden where there is one', cz.tiles.join() === 'Oct 12,Sep 28,Aug 15' && cz.lines === 1, cz);
  check('accolades earned so far are lit: First Ride and 100 Miles', cz.won.join() === 'First Ride,100 Miles', cz.won);
  const sw = await E(() => { const box = document.querySelector('#pc-me .pc-pages'), p1 = box.children[0].offsetHeight, h1 = box.offsetHeight; return { p1, h1 }; });
  await E(() => document.querySelector('#pc-me [data-pc=dot][data-i="1"]').click()); await pg.waitForTimeout(900);
  const sw2 = await E(() => { const box = document.querySelector('#pc-me .pc-pages'), r = box.children[1].getBoundingClientRect(), c = document.getElementById('pc-me').getBoundingClientRect(); return { left: Math.round(r.left - c.left), h: box.offsetHeight, p2: box.children[1].offsetHeight, on: [...document.querySelectorAll('#pc-me .pc-dots button')].map((x) => x.classList.contains('on')).join() }; });
  check('tapping the second dot slides to the ride log; the card is as tall as the page showing', sw.h1 === sw.p1 && Math.abs(sw2.left) <= 2 && sw2.h === sw2.p2 && sw2.on === 'false,true,false', { sw, sw2 });
  // swiping with a finger
  await E(() => document.querySelector('#pc-me [data-pc=dot][data-i="0"]').click()); await pg.waitForTimeout(800);
  const bx = await E(() => { const r = document.querySelector('#pc-me .pc-pages').getBoundingClientRect(); return [r.left, r.top, r.width]; });
  const cdp = await ctx.newCDPSession(pg); await cdp.send('Input.synthesizeScrollGesture', { x: Math.round(bx[0] + bx[2] * 0.7), y: Math.round(bx[1] + 30), xDistance: -260, yDistance: 0, speed: 1200, gestureSourceType: 'mouse' }); await pg.waitForTimeout(1200);   // (synthetic touch scrolls nothing in headless Chromium; a sideways scroll gesture drives the same native scroller)
  check('a sideways scroll (a swipe on a phone) moves to the next page, and the dots follow', (await E(() => [...document.querySelectorAll('#pc-me .pc-dots button')].map((x) => x.classList.contains('on')).join())) === 'false,true,false');
  // page 3: one ride in detail
  await E(() => document.querySelector('#pc-me [data-pc=ride][data-i="0"]').click()); await pg.waitForTimeout(1000);
  let rd = await E(() => { const p = document.querySelector('#pc-me .pc-ride'), c = document.getElementById('pc-me').getBoundingClientRect(), r = p.getBoundingClientRect();
    return { left: Math.round(r.left - c.left), sub: p.querySelector('.pc-rsub').innerText.replace(/\n+/g, ' '), stats: [...p.querySelectorAll('.pc-rstats li')].map((x) => x.innerText.replace(/\n+/g, ' ')), map: !!p.querySelector('.pc-big polyline'), share: [...p.querySelectorAll('[data-pc=share]')].map((x) => x.dataset.s).join(), notesBg: getComputedStyle(p.querySelector('.pc-notes')).backgroundColor, dots: document.querySelectorAll('#pc-me .pc-dots button').length }; });
  check('tapping a ride opens page 3: its map, distance, duration, average speed and elevation (a dash where an older ride did not record it), notes, and six share buttons',
    rd.left === 0 && rd.dots === 3 && /^Solo ride · Oct 12/.test(rd.sub) && rd.stats.join(' ; ') === 'Distance 50.0 mi ; Duration 1h 0m ; Avg Speed — ; Elevation —' && rd.map && rd.share === 'facebook,x,linkedin,pinterest,youtube,tiktok' && rd.notesBg === 'rgb(255, 255, 255)', rd);
  await pg.tap('#pc-me .pc-notes'); await pg.keyboard.type('Fog on the ridge, cleared by noon.'); await E(() => document.activeElement.blur()); await pg.waitForTimeout(300);
  check('ride notes are kept with that ride', (await E(() => JSON.parse(localStorage.getItem('rideLog'))[0].note)) === 'Fog on the ridge, cleared by noon.');
  await E(() => document.querySelector('#pc-me [data-pc=rnext]').click()); await pg.waitForTimeout(900);
  check('the arrows step to an older ride', /^Kanto Boys Run · Sep 28/.test(await E(() => document.querySelector('#pc-me .pc-rsub').innerText)));
  const opened = []; await ctx.exposeFunction('__opened', (u) => opened.push(u)).catch(() => {}); await E(() => { window.open = (u) => { window.__opened(u); return {}; }; });
  for (const s2 of ['facebook', 'x', 'linkedin']) { await E((x) => document.querySelector('#pc-me [data-pc=share][data-s="' + x + '"]').click(), s2); await pg.waitForTimeout(200); }
  check('Facebook, X and LinkedIn open their share pages with the ride and the app link', opened.length === 3 && /^https:\/\/www\.facebook\.com\/sharer\/sharer\.php\?u=https%3A%2F%2Fviciniti\.vercel\.app/.test(opened[0]) && /^https:\/\/x\.com\/intent\/post\?text=Rode%2075\.0%20mi%20\(Kanto%20Boys%20Run\)/.test(opened[1]) && /linkedin\.com\/sharing\/share-offsite/.test(opened[2]), opened);
  const dl = pg.waitForEvent('download', { timeout: 8000 }).catch(() => null); await E(() => document.querySelector('#pc-me [data-pc=share][data-s="tiktok"]').click()); const d = await dl;
  check('TikTok (and YouTube, Pinterest) share a picture of the ride through the phone’s share sheet; where there is none, the picture is saved to post', !!d && d.suggestedFilename() === 'viciniti-ride.png', d && d.suggestedFilename());
  await E(() => document.querySelector('#pc-me [data-pc=dot][data-i="0"]').click()); await pg.waitForTimeout(700);
  // a solo ride ends: it is logged, the total goes up, and goes with the account
  await E(() => { const S = __V.S; S.solo = true; S.ride = null; S.trip = 32187; S.track = [[-117, 32.6, 1], [-117.01, 32.62, 2], [-117.03, 32.63, 3]]; S.startedAt = Date.now() - 1800e3; });
  await E(() => { window.confirm = () => true; document.getElementById('btn-stop').click(); }); await pg.waitForTimeout(1500);
  await E(() => __V.go('profile')); await pg.waitForTimeout(1500);
  cz = await E(() => ({ miles: document.querySelector('#pc-me .pc-miles').innerText.replace(/\n+/g, ' '), tiles: [...document.querySelectorAll('#pc-me .pc-log figcaption')].length, lines: document.querySelectorAll('#pc-me .pc-log .pc-tile polyline').length, newest: [...document.querySelectorAll('#pc-me .pc-rstats li')].map((x) => x.innerText.replace(/\n+/g, ' ')).join(' ; ') }));
  const st = db.auth.filter((x) => x && x.data && x.data.stats).map((x) => x.data.stats).pop();
  check('a ride that ends goes into the log: 155 miles now, the newest tile first with its line, and the totals go with the account', cz.miles === '155 Miles Logged' && cz.tiles === 4 && cz.lines === 2 && cz.newest === 'Distance 20.0 mi ; Duration 0h 30m ; Avg Speed — ; Elevation —' && st && Math.round(st.m) === 249448 && st.n === 4, { cz, st });
  check('no page errors (carousel)', errs.length === 0, errs); await b.close();

  /* ================= from A to B: what was typed before the script was run ================= */
  ({ b, ctx, pg, errs, db } = await H.open({ h: 844, card: { me: {}, riders: { [B]: { display_name: 'Kai', avatar: 14, handle: 'kai' } }, follows: [] }, meta: { card: { handle: 'tessrides', bio: 'Typed before the script was run.', links: { instagram: 'tess.rides' }, cover: '#2aa7ff' } } }));
  E = (f, a) => pg.evaluate(f, a);
  await pg.waitForTimeout(1200); await E(() => __V.go('profile')); await pg.waitForTimeout(1800);
  g = await E(GEO); const mv = db.writes.filter((w) => w.t === 'profiles' && w.m === 'PATCH');
  check('once the script is in place, the username, bio, links and cover a rider typed earlier (kept with their account) are shown and moved into their profile, once',
    /@tessrides \| Typed before the script was run\./.test(g.text) && g.coverBg === 'rgb(42, 167, 255)' && mv.length === 1 && mv[0].body.handle === 'tessrides' && mv[0].body.links.instagram === 'tess.rides' && db.cards[ME].bio === 'Typed before the script was run.', { text: g.text, moved: mv.map((w) => w.body) });
  await E(() => { __V.go('home'); __V.go('profile'); }); await pg.waitForTimeout(1500);
  check('it is not sent again the next time the profile opens', db.writes.filter((w) => w.t === 'profiles' && w.m === 'PATCH').length === 1 && errs.length === 0, errs);
  await b.close();

  if (results.includes(false)) process.exit(1);
})().catch((e) => { console.log('FATAL', e.message.slice(0, 900)); process.exit(1); });
