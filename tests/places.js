// Search: your places. HOME and WORK set from the search panel, a star on any result saves it, the places you head
// for are listed under RECENT; all of it kept on the phone and with the rider's account. Backend mocked (tests/_phone.js).
const H = require('./_phone.js');
const results = []; const check = (name, ok, detail) => { results.push(!!ok); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? '  ' + JSON.stringify(detail) : '')); };
(async () => {
  let { b, pg, errs, db } = await H.open({ h: 844 }); let E = (f, a) => pg.evaluate(f, a);
  const list = () => E(() => document.getElementById('sr-res').innerText.replace(/\n+/g, ' | '));
  await pg.waitForTimeout(1200); await pg.tap('#sr-btn'); await pg.waitForTimeout(600);
  check('opening search with nothing typed shows YOUR PLACES with HOME and WORK to set', (await list()) === 'YOUR PLACES | 🏠 | Set home | Tap to set | 💼 | Set work | Tap to set');
  await pg.tap('#sr-res [data-mi="0"]'); await pg.waitForTimeout(600);
  check('SET HOME searches an address in the same panel', (await E(() => document.getElementById('sr-pickh').textContent)) === 'SET HOME: SEARCH AN ADDRESS');
  await pg.keyboard.type('balboa'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(2500); await pg.tap('#sr-res .sr-row[data-i="0"]'); await pg.waitForTimeout(900);
  check('the address tapped becomes HOME, and the panel shows it', /🏠 \| Home \| El Prado, San Diego, California \| EDIT/.test(await list()) && (await E(() => Search.places().home.name)) === 'Balboa Park');
  await pg.keyboard.type('otay'); await pg.waitForTimeout(2500);
  await pg.tap('#sr-res [data-sv="0"]'); await pg.waitForTimeout(300);
  check('the star on a result saves it (and turns gold)', (await E(() => document.querySelector('#sr-res [data-sv="0"]').textContent)) === '★' && (await E(() => Search.places().saved.length)) === 1);
  await pg.tap('#sr-res [data-go="1"]'); await pg.waitForTimeout(1500); await pg.tap('#sm-cancel').catch(() => {}); await pg.waitForTimeout(500);
  await pg.tap('#sr-btn'); await pg.waitForTimeout(600);
  check('a place headed for is listed under RECENT, with a star to save it', /⭐ \| Otay Ranch Town Center .* RECENT \| 🕘 \| Otay Lakes County Park \| Wueste Road, San Diego, California \| ☆$/.test(await list()), await list());
  await pg.tap('#sr-res [data-mi="0"]'); await pg.waitForTimeout(1500);
  check('tapping HOME starts directions there', (await E(() => !document.getElementById('sr-sum').hidden && document.getElementById('sm-name').textContent)) === 'Balboa Park');
  await pg.tap('#sm-cancel').catch(() => {}); await pg.waitForTimeout(400); await pg.tap('#sr-btn'); await pg.waitForTimeout(500);
  await pg.tap('#sr-res [data-mdel="saved:0"]'); await pg.waitForTimeout(300);
  check('✕ removes a saved place', !/⭐/.test(await list()) && (await E(() => Search.places().saved.length)) === 0);
  const acct = db.auth.filter((x) => x && x.data && x.data.places).map((x) => x.data.places).pop();
  check('your places are kept with your account', acct && acct.home && acct.home.name === 'Balboa Park' && acct.recent.length === 2, acct && Object.keys(acct));
  await pg.reload(); await pg.waitForFunction(() => window.Search, null, { timeout: 20000 }); await pg.waitForTimeout(2500); await pg.tap('#sr-btn'); await pg.waitForTimeout(600);
  check('after a restart they are still there', /🏠 \| Home \| El Prado/.test(await list()) && /RECENT/.test(await list()));
  check('no page errors', errs.length === 0, errs); await b.close();
  // a new phone: the account has them
  ({ b, pg, errs, db } = await H.open({ h: 844, meta: { places: { home: { name: 'Casa', sub: '1 Main St', lat: 32.7, lng: -117.1 }, work: null, saved: [{ name: 'Shop', sub: 'Moto shop', lat: 32.71, lng: -117.12 }], recent: [], at: Date.now() - 1000 } } })); E = (f, a) => pg.evaluate(f, a);
  await pg.waitForTimeout(2000); await pg.tap('#sr-btn'); await pg.waitForTimeout(600);
  check('on a new phone your places come from your account', /🏠 \| Home \| 1 Main St .*⭐ \| Shop/.test(await list()), await list());
  check('no page errors (new phone)', errs.length === 0, errs); await b.close();
  if (results.includes(false)) process.exit(1);
})().catch((e) => { console.log('FATAL', e.message.slice(0, 900)); process.exit(1); });
